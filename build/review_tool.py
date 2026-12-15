"""Review problem pictures by eye, each beside its full page with the cut marked in red. Local only.

Two queues:
  pictures    every picture on the site (build/crops.json): OK or Wrong (cut off, wrong problem, shows an answer,
              hard to read, other)
  candidates  crops the cutter made but did not publish because a judgement-style check stopped them
              (build/review/candidates.json, written by crop_problems.py): Accept or Reject
  scans       rows of scanned table papers whose number could not be read, numbered by their position
              (build/review/scan_candidates.json, written by crop_scanned.py): Accept only when the number printed
              in the row is the one proposed
  held        held-back crops a reviewer accepted that were then found faulty on their page (build/review/hold.txt,
              with the fault): for the owner, Reject rejects; Accept publishes anyway only on the owner's
              go-ahead (apply_reviews.py --held), never when an answer shows
  recuts      problems a person rejected, cut again by crop_problems.py with a different box (build/review/recuts.json):
              Accept or Reject
  rejected    every rejected problem (build/crops_rejected.txt) on its page with the rejected box, where one is
              recorded (build/review/rejected.json), and the reason: to look at only
  loose       for the owner: best-effort cuts of problems the cutter refused or never tried (build/review/loose.json,
              written by crop_loose.py), answer-showing ones and forum transcriptions included. Accept publishes only on
              the owner's go-ahead (apply_reviews.py --loose, --loose-risky); Reject keeps it off the site
  tag-<b>     tag check packet <b> (tag_check.py packet <b>), tagged blind: only a code, the olympiad and the picture
              are shown, never the paper or the present tags. Answers go to tag_checks/<b>/answers.csv; when the
              last one is saved, the compare runs (tag_check.compare)
  tagrev-<b>  the packet's disagreements with the archive's tags: keep the archive's, use the picture's, or something
              else. Written to tag_checks/<b>/tag_corrections_<b>.csv, which is applied to the archive by hand

Decisions are saved as you go, one file per reviewer: build/review/decisions/<name>.csv. Several people can share
the work: each picks "part k of n" (the papers are split into n parts of about equal size). Nothing on the site
changes until apply_reviews.py is run.

Usage:  python review_tool.py [--port 8765]      then open http://127.0.0.1:8765
Keys:   J or Enter = OK / Accept    F = Wrong / Reject (then 1-5 for what is wrong)
        K = back    L = skip    Z = zoom the page in or out
Reads D:/Olympiad (the papers) only.
"""
import csv, hashlib, io, json, os, re, sys, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote
sys.dont_write_bytecode = True
import pypdfium2 as pdfium
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = 'D:/Olympiad'
SITE_CROPS = os.path.normpath(os.path.join(HERE, '..', 'site', 'crops'))
REV = os.path.join(HERE, 'review')
CAND_DIR = os.path.join(REV, 'candidates')
SCAN_DIR = os.path.join(REV, 'scan_candidates')
RECUT_DIR = os.path.join(REV, 'recuts')
LOOSE_DIR = os.path.join(REV, 'loose')
HOLD_P = os.path.join(REV, 'hold.txt')
REJ_P = os.path.join(REV, 'rejected.json')
MODES = {'pictures': (os.path.join(HERE, 'crops.json'), SITE_CROPS), 'candidates': (os.path.join(REV, 'candidates.json'), CAND_DIR),
         'scans': (os.path.join(REV, 'scan_candidates.json'), SCAN_DIR), 'held': (os.path.join(REV, 'candidates.json'), CAND_DIR),
         'recuts': (os.path.join(REV, 'recuts.json'), RECUT_DIR), 'loose': (os.path.join(REV, 'loose.json'), LOOSE_DIR),
         'rejected': (REJ_P, None)}
DECIDE = ('pictures', 'candidates', 'scans', 'held', 'recuts', 'loose')      # "rejected" is to look at only
DEC_DIR = os.path.join(REV, 'decisions')
CACHE = os.path.join(REV, 'cache')
SCALE = 1.6
for d in (DEC_DIR, CACHE): os.makedirs(d, exist_ok=True)
WEB = os.path.normpath(os.path.join(HERE, '..'))
TC = os.path.join(WEB, 'tag_checks')
PORT = int(sys.argv[sys.argv.index('--port') + 1]) if '--port' in sys.argv else 8765
FIELDS = ['time', 'reviewer', 'mode', 'problem_id', 'sig', 'decision', 'kind', 'note']
KINDS = ['cut off', 'wrong problem', 'shows the answer', 'hard to read', 'other']

def norm_pdf(p):
    p = p.replace('\\', '/')
    return p if p.startswith(ROOT) else ROOT + '/' + p.lstrip('/')

def sig(v):
    """What was looked at: a recut picture (other file, box or size) needs a new look."""
    return hashlib.sha1(json.dumps([v.get('f'), v.get('box'), v.get('box2'), v.get('w'), v.get('h')]).encode()).hexdigest()[:12]

def read_hold():
    """build/review/hold.txt: problem id, tab, the fault found on its page."""
    if not os.path.exists(HOLD_P): return {}
    return {l.split('\t')[0].strip(): l.split('\t', 1)[1].strip() for l in open(HOLD_P, encoding='utf-8') if '\t' in l and not l.startswith('#')}

def load(mode):
    path = MODES[mode][0]
    if not os.path.exists(path): return {}
    d = json.load(open(path, encoding='utf-8'))
    if mode == 'held':
        h = read_hold()
        d = {k: dict(v, why=f"{h[k]} (first held back because: {v.get('why')})") for k, v in d.items() if k in h}
    elif mode == 'rejected':
        rj = os.path.join(HERE, 'crops_rejected.txt')
        reason = {l.split('\t')[0].strip(): (l.split('\t', 1) + [''])[1].strip() for l in open(rj, encoding='utf-8') if l.strip() and not l.startswith('#')}
        d = {k: dict(d.get(k, {}), why=r, f='') for k, r in reason.items()}
    return d

def risk(v):
    """Rough order for 'riskiest first': no box to check against, joined over two pages, tall, the last on a page."""
    return (3 if 'box' not in v else 0) + (2 if 'p2' in v else 0) + (1 if v.get('h', 0) > 1100 else 0) + (1 if v.get('last') else 0)

def items(mode):
    out = []
    for pid, v in load(mode).items():
        out.append({'id': pid, 'f': v.get('f'), 'p': v.get('p'), 'p2': v.get('p2'), 'box': v.get('box'), 'box2': v.get('box2'),
                    'paper': os.path.relpath(norm_pdf(v['pdf']), ROOT).replace('\\', '/') if v.get('pdf') else '', 'sig': sig(v), 'risk': risk(v),
                    'why': v.get('why'), 'text': v.get('text'), 'from': v.get('from'), 'guess': v.get('guess'), 'group': v.get('group')})
    out.sort(key=lambda r: (r['paper'], r['id']))
    return out

def decisions():
    """Latest decision per (mode, problem), over every reviewer's file."""
    last = {}
    for fn in sorted(os.listdir(DEC_DIR)):
        if not fn.endswith('.csv'): continue
        for r in csv.DictReader(open(os.path.join(DEC_DIR, fn), encoding='utf-8')):
            k = (r['mode'], r['problem_id'])
            if k not in last or r['time'] >= last[k]['time']: last[k] = r
    return last

# ---- tag check packets (tag_checks/<b>/, not in git: key.csv links codes to problems and is never sent blind)
TC_ANS = ['code', 'olympiad', 'primary', 'secondary', 'note']
TC_DEC = ['time', 'reviewer', 'code', 'problem_id', 'decision', 'primary', 'secondary', 'note']
def tc_batches():
    return sorted(b for b in os.listdir(TC) if re.fullmatch(r'\d{2,3}', b) and os.path.exists(os.path.join(TC, b, 'key.csv'))) if os.path.isdir(TC) else []
def tc_csv(b, name): 
    f = os.path.join(TC, b, name)
    return list(csv.DictReader(open(f, encoding='utf-8'))) if os.path.exists(f) else []
def tc_tags(v): return [t.strip() for t in (v or '').split(';') if t.strip() and t.strip() != '-']
_tax = {}
def tc_tax():
    """{olympiad: [[topic, [subtopic, ...]], ...]} from the site data; and every valid tag with its olympiad."""
    p = os.path.join(WEB, 'site', 'data', 'archive.js'); m = os.path.getmtime(p)
    if _tax.get('m') != m:
        js = open(p, encoding='ascii').read(); A = json.loads(js[len('window.ARCHIVE='):].rstrip().rstrip(';'))
        t = {o: [[tp, [sb for sb, _ in A['subtopics'].get(tp, [])]] for tp, _ in tops] for o, tops in A['topics'].items()}
        valid = {}
        for o, tops in t.items():
            for tp, subs in tops: valid[tp] = o; valid.update({tp + '/' + sb: o for sb in subs})
        _tax.update(m=m, t=t, valid=valid)
    return _tax['t'], _tax['valid']
def tc_blind(b):
    """The packet's codes that still have a picture, with the answer given so far. No problem id."""
    crops = json.load(open(os.path.join(HERE, 'crops.json'))); ans = {a['code']: a for a in tc_csv(b, 'answers.csv')}
    by = {r['code']: r['reviewer'] for r in tc_csv(b, 'tagged_by.csv')}
    out = []
    for k in tc_csv(b, 'key.csv'):
        if k['problem_id'] not in crops: continue
        a = ans.get(k['code'], {})
        out.append({'code': k['code'], 'olympiad': k['problem_id'].split('_')[0], 'primary': tc_tags(a.get('primary')),
                    'secondary': tc_tags(a.get('secondary')), 'note': a.get('note', ''), 'done': bool(tc_tags(a.get('primary'))), 'by': by.get(k['code'], '')})
    return out
def tc_rev(b):
    f = os.path.join(TC, b, 'review.json')
    if not os.path.exists(f): return None
    last = {}
    for r in tc_csv(b, 'decisions.csv'): last[r['code']] = r
    items = json.load(open(f, encoding='utf-8'))['items']
    for it in items:
        d = last.get(it['code'])
        it['done'] = bool(d)
        if d: it['dec'] = {'decision': d['decision'], 'primary': tc_tags(d['primary']), 'secondary': tc_tags(d['secondary']), 'note': d['note'], 'by': d['reviewer']}
    return items
def tc_maybe_compare(b):
    """Once every picture of a blind packet is tagged, compare (once). Returns True when it ran."""
    if os.path.exists(os.path.join(TC, b, 'review.json')): return False
    its = tc_blind(b)
    if not its or not all(i['done'] for i in its): return False
    import tag_check
    tag_check.compare(b); return True
def tc_corrections(b):
    """tag_corrections_<b>.csv from the latest decision per problem: every change to make in the archive's tag files."""
    items = {i['code']: i for i in json.load(open(os.path.join(TC, b, 'review.json'), encoding='utf-8'))['items']}
    last = {}
    for r in tc_csv(b, 'decisions.csv'): last[r['code']] = r
    with open(os.path.join(TC, b, f'tag_corrections_{b}.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f); w.writerow(['problem_id', 'decision', 'old_primary', 'old_secondary', 'new_primary', 'new_secondary', 'reviewer', 'note'])
        for code, r in sorted(last.items(), key=lambda x: x[1]['problem_id']):
            if r['decision'] == 'keep' or code not in items: continue
            i = items[code]
            w.writerow([r['problem_id'], r['decision'], ';'.join(i['old_p']), ';'.join(i['old_s']), r['primary'], r['secondary'], r['reviewer'], r['note']])
def tc_queues():
    out = {}
    for b in tc_batches():
        try: tc_maybe_compare(b)
        except ValueError: pass
        rv = tc_rev(b)
        if rv is None: out['tag-' + b] = sum(1 for i in tc_blind(b) if not i['done'])
        else: out['tagrev-' + b] = sum(1 for i in rv if not i['done'])
    return out

lock = threading.Lock()
docs = {}
def page_png(pdf, p, boxes):
    """The full page with the given boxes (pt, top-origin) drawn in red."""
    key = hashlib.sha1(f'{pdf}|{p}|{SCALE}'.encode()).hexdigest()[:16]
    fn = os.path.join(CACHE, key + '.png')
    with lock:
        if not os.path.exists(fn):
            if pdf not in docs:
                if len(docs) > 30: [d.close() for d in docs.values()]; docs.clear()
                docs[pdf] = pdfium.PdfDocument(pdf)
            d = docs[pdf]
            if not 1 <= p <= len(d): return None
            d[p - 1].render(scale=SCALE).to_pil().convert('RGB').save(fn, 'PNG', optimize=False)
        im = Image.open(fn).convert('RGB')
    if boxes:
        dim = Image.new('RGB', im.size, (255, 255, 255)); mask = Image.new('L', im.size, 90)
        md = ImageDraw.Draw(mask)
        for b in boxes: md.rectangle([b[0] * SCALE, b[1] * SCALE, b[2] * SCALE, b[3] * SCALE], fill=0)
        im = Image.composite(dim, im, mask)          # outside the cut is faded, so the cut stands out
        dr = ImageDraw.Draw(im)
        for b in boxes: dr.rectangle([b[0] * SCALE - 2, b[1] * SCALE - 2, b[2] * SCALE + 2, b[3] * SCALE + 2], outline=(220, 0, 0), width=3)
    buf = io.BytesIO(); im.save(buf, 'PNG'); return buf.getvalue()

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype='application/json'):
        if isinstance(body, str): body = body.encode('utf-8')
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query); path = u.path
        if path == '/': return self.send(200, PAGE, 'text/html; charset=utf-8')
        if path == '/api/queues':
            # pictures not yet decided (or recut since) per queue: a queue with none left is resolved and the page
            # leaves it out of the list (owner, 2026-12-15); it shows again when a run fills it
            dec = decisions(); out = {}
            for mode in DECIDE:
                out[mode] = sum(1 for it in items(mode) if (mode, it['id']) not in dec or dec[(mode, it['id'])]['sig'] != it['sig'])
            out.update(tc_queues())
            return self.send(200, json.dumps(out))
        if path == '/api/tag/items':
            b = q.get('b', [''])[0]
            if b not in tc_batches(): return self.send(404, '{}')
            tax, _ = tc_tax()
            if q.get('kind', [''])[0] == 'rev':
                its = tc_rev(b)
                if its is None: return self.send(404, '{}')
            else: its = tc_blind(b)
            return self.send(200, json.dumps({'items': its, 'tax': tax}, ensure_ascii=False))
        m = re.fullmatch(r'/tagpic/(\d{2,3})/(T\d{4})\.webp', path)
        if m and m.group(1) in tc_batches():
            k = {r['code']: r['problem_id'] for r in tc_csv(m.group(1), 'key.csv')}.get(m.group(2))
            v = json.load(open(os.path.join(HERE, 'crops.json'))).get(k)
            fn = os.path.join(SITE_CROPS, v['f']) if v else ''
            if not v or not os.path.exists(fn): return self.send(404, '{}')
            return self.send(200, open(fn, 'rb').read(), 'image/webp')
        m = re.fullmatch(r'/tagpage/(\d{2,3})/(T\d{4})\.png', path)      # decide queue only: a picture taken down since
        if m and m.group(1) in tc_batches() and os.path.exists(os.path.join(TC, m.group(1), 'review.json')):
            k = {r['code']: r['problem_id'] for r in tc_csv(m.group(1), 'key.csv')}.get(m.group(2))
            v = load('rejected').get(k)
            if not v or not v.get('pdf') or not v.get('p'): return self.send(404, '{}')
            png = page_png(norm_pdf(v['pdf']), int(v['p']), [v['box']] if v.get('box') else [])
            return self.send(200, png, 'image/png') if png else self.send(404, '{}')
        if path == '/api/items':
            mode = q.get('mode', ['pictures'])[0]
            if mode not in MODES: return self.send(400, '{}')
            dec = {k[1]: v for k, v in decisions().items() if k[0] == mode}
            its = items(mode)
            for it in its:
                d = dec.get(it['id'])
                if d: it['dec'] = {'decision': d['decision'], 'kind': d['kind'], 'note': d['note'], 'by': d['reviewer'], 'stale': d['sig'] != it['sig']}
            return self.send(200, json.dumps({'items': its, 'kinds': KINDS}, ensure_ascii=False))
        m = re.fullmatch(r'/crop/(pictures|candidates|scans|held|recuts|loose)/([A-Za-z0-9_\-]+\.webp)', path)
        if m:
            fn = os.path.join(MODES[m.group(1)][1], m.group(2))
            if not os.path.exists(fn): return self.send(404, '{}')
            return self.send(200, open(fn, 'rb').read(), 'image/webp')
        m = re.fullmatch(r'/page/(pictures|candidates|scans|held|recuts|loose|rejected)/([^/]+)/([12])\.png', path)
        if m:
            v = load(m.group(1)).get(unquote(m.group(2)))
            if not v or not v.get('pdf'): return self.send(404, '{}')
            second = m.group(3) == '2'
            p = v.get('p2') if second else v.get('p')
            if not p: return self.send(404, '{}')
            b = v.get('box2') if second else v.get('box')
            png = page_png(norm_pdf(v['pdf']), int(p), [b] if b else [])
            return self.send(200, png, 'image/png') if png else self.send(404, '{}')
        return self.send(404, '{}')

    def tag_post(self, path, b, name):
        bt = str(b.get('b', ''))
        if not name or bt not in tc_batches(): return self.send(400, json.dumps({'error': 'reviewer and packet are needed'}))
        key = {r['code']: r['problem_id'] for r in tc_csv(bt, 'key.csv')}
        code = str(b.get('code', ''))
        if code not in key: return self.send(404, json.dumps({'error': 'no such code'}))
        _, valid = tc_tax(); ol = key[code].split('_')[0]
        prim = [str(t) for t in b.get('primary') or []]; sec = [str(t) for t in b.get('secondary') or []]
        note = re.sub(r'[\r\n\t]+', ' ', str(b.get('note', '')))[:300]
        now = time.strftime('%Y-%m-%dT%H:%M:%S')
        if path == '/api/tag/save':
            if not prim: return self.send(400, json.dumps({'error': 'pick at least one main tag'}))
            if any(valid.get(t) != ol for t in prim + sec): return self.send(400, json.dumps({'error': 'a tag is not in the ' + ol + ' topic list'}))
            if os.path.exists(os.path.join(TC, bt, 'review.json')): return self.send(409, json.dumps({'error': 'this packet is already compared'}))
            with lock:
                rows = tc_csv(bt, 'answers.csv'); have = {r['code'] for r in rows}
                rows += [{'code': c, 'olympiad': key[c].split('_')[0], 'primary': '', 'secondary': '', 'note': ''} for c in key if c not in have]
                for r in rows:
                    if r['code'] == code: r.update(primary=';'.join(prim), secondary=';'.join(sec), note=note)
                with open(os.path.join(TC, bt, 'answers.csv'), 'w', newline='', encoding='utf-8') as f:
                    w = csv.DictWriter(f, TC_ANS, extrasaction='ignore'); w.writeheader(); w.writerows(rows)
                lf = os.path.join(TC, bt, 'tagged_by.csv'); new = not os.path.exists(lf)
                with open(lf, 'a', newline='', encoding='utf-8') as f:
                    w = csv.writer(f)
                    if new: w.writerow(['time', 'reviewer', 'code'])
                    w.writerow([now, name, code])
                try: compared = tc_maybe_compare(bt)
                except ValueError as e: return self.send(200, json.dumps({'ok': True, 'error': str(e)}))
            return self.send(200, json.dumps({'ok': True, 'compared': compared}))
        # /api/tag/decide
        dec = b.get('decision')
        items = {i['code']: i for i in (tc_rev(bt) or [])}
        if code not in items or dec not in ('keep', 'new', 'other'): return self.send(400, json.dumps({'error': 'code and decision are needed'}))
        if dec == 'new': prim, sec = items[code]['new_p'], items[code]['new_s']
        elif dec == 'keep': prim, sec = items[code]['old_p'], items[code]['old_s']
        elif not prim or any(valid.get(t) != ol for t in prim + sec): return self.send(400, json.dumps({'error': 'pick main tags from the ' + ol + ' topic list'}))
        with lock:
            lf = os.path.join(TC, bt, 'decisions.csv'); new = not os.path.exists(lf)
            with open(lf, 'a', newline='', encoding='utf-8') as f:
                w = csv.DictWriter(f, TC_DEC)
                if new: w.writeheader()
                w.writerow({'time': now, 'reviewer': name, 'code': code, 'problem_id': key[code], 'decision': dec,
                            'primary': ';'.join(prim), 'secondary': ';'.join(sec), 'note': note})
            tc_corrections(bt)
        return self.send(200, json.dumps({'ok': True}))

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ('/api/decide', '/api/tag/save', '/api/tag/decide'): return self.send(404, '{}')
        if self.headers.get('Origin') not in (None, f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}'): return self.send(403, '{}')
        n = int(self.headers.get('Content-Length') or 0)
        if n > 4000: return self.send(413, '{}')
        try: b = json.loads(self.rfile.read(n))
        except ValueError: return self.send(400, '{}')
        name = re.sub(r'[^A-Za-z0-9_-]', '', str(b.get('reviewer', '')))[:30]
        if path != '/api/decide': return self.tag_post(path, b, name)
        if not name or b.get('mode') not in DECIDE or b.get('decision') not in ('ok', 'wrong', 'accept', 'reject'):
            return self.send(400, json.dumps({'error': 'reviewer, mode and decision are needed'}))
        v = load(b['mode']).get(b.get('problem_id'))
        if not v: return self.send(404, json.dumps({'error': 'no such picture'}))
        if b.get('sig') != sig(v): return self.send(409, json.dumps({'error': 'this picture changed since the page was loaded: reload'}))
        kind = b.get('kind') if b.get('kind') in KINDS else ''
        if b['decision'] in ('wrong',) and not kind: return self.send(400, json.dumps({'error': 'say what is wrong'}))
        row = {'time': time.strftime('%Y-%m-%dT%H:%M:%S'), 'reviewer': name, 'mode': b['mode'], 'problem_id': b['problem_id'],
               'sig': sig(v), 'decision': b['decision'], 'kind': kind, 'note': re.sub(r'[\r\n\t]+', ' ', str(b.get('note', '')))[:300]}
        fn = os.path.join(DEC_DIR, name + '.csv')
        with lock:
            new = not os.path.exists(fn)
            with open(fn, 'a', encoding='utf-8', newline='') as f:
                w = csv.DictWriter(f, FIELDS)
                if new: w.writeheader()
                w.writerow(row)
        return self.send(200, json.dumps({'ok': True}))

PAGE = r"""<!doctype html><html lang="en"><meta charset="utf-8"><title>Review</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--ink:#1d2433;--mute:#5b6475;--line:#d9dde5;--bg:#f6f7f9;--ok:#1f7a3f;--bad:#b42318;--acc:#1d4ed8}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,Segoe UI,sans-serif;color:var(--ink);background:var(--bg)}
header{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:2}
header label{font-size:13px;color:var(--mute)}select,input,button{font:inherit}input,select{padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:#fff}
#prog{flex:1;min-width:180px}#bar{height:6px;background:#e6e8ee;border-radius:3px;overflow:hidden}#bar i{display:block;height:100%;background:var(--ok);width:0}
#count{font-size:13px;color:var(--mute)}
main{display:grid;grid-template-columns:minmax(320px,44%) 1fr;gap:16px;padding:16px;align-items:start}
.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px}
#crop{max-width:100%;border:1px solid var(--line);display:block;background:#fff}
h1{font-size:16px;margin:0 0 4px;word-break:break-all}.meta{font-size:13px;color:var(--mute);margin:0 0 10px}
.ask{font-size:20px;margin:10px 0 4px}.ask b{font-size:26px;padding:0 8px;border:2px solid var(--ink);border-radius:6px}
.why{background:#fff4e5;border:1px solid #f5d5a5;border-radius:6px;padding:6px 8px;font-size:13px;margin:8px 0}
.rule{font-size:13px;color:var(--bad);margin:8px 0}
details{font-size:13px;margin-top:10px}details pre{white-space:pre-wrap;font:13px/1.4 system-ui;background:var(--bg);padding:8px;border-radius:6px;max-height:220px;overflow:auto}
.acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.acts button{padding:8px 14px;border-radius:8px;border:1px solid var(--line);background:#fff;cursor:pointer}
.acts kbd{background:transparent;color:inherit;border-color:currentColor;opacity:.8}
.acts .ok{background:var(--ok);border-color:var(--ok);color:#fff}.acts .bad{background:var(--bad);border-color:var(--bad);color:#fff}
.kinds{display:none;margin-top:10px;gap:6px;flex-wrap:wrap}.kinds.on{display:flex}.kinds button{padding:6px 10px;border-radius:6px;border:1px solid var(--bad);background:#fff;color:var(--bad);cursor:pointer}
.kinds input{flex-basis:100%}
.state{font-size:13px;margin-top:10px;min-height:1.4em}.state.ok{color:var(--ok)}.state.bad{color:var(--bad)}
#pages{overflow:auto;max-height:calc(100vh - 90px)}#pages img{display:block;max-width:100%;border:1px solid var(--line);margin-bottom:10px;background:#fff}
#pages.zoom img{max-width:none}
kbd{font:12px ui-monospace,monospace;border:1px solid var(--line);border-bottom-width:2px;border-radius:4px;padding:0 4px;background:#fff}
.keys{font-size:12px;color:var(--mute);margin-top:12px}
.empty{padding:40px;text-align:center;color:var(--mute)}
#pick{max-height:calc(100vh - 90px);overflow:auto}#tf{width:100%;margin-bottom:8px}
.chip{padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:#fff;cursor:pointer;font-size:13px;margin:2px;color:var(--ink)}
.chip.m{background:var(--ok);border-color:var(--ok);color:#fff}.chip.s{background:#e3ecff;border-color:var(--acc);color:var(--acc)}
.tg{padding:5px 0;border-bottom:1px solid var(--bg)}.tg .chip:first-child{font-weight:700}
.tt{border-collapse:collapse;width:100%;margin:10px 0;font-size:14px}.tt th,.tt td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
.maj{background:#fdeceb;color:var(--bad);font-size:12px;padding:2px 8px;border-radius:6px;font-weight:600}
</style>
<header>
 <label>Reviewer <input id="who" size="10" placeholder="your name" autocomplete="off"></label>
 <label>Queue <select id="mode"><option value="pictures">Site pictures</option><option value="candidates">Held-back crops</option><option value="scans">Scanned rows (check the number)</option><option value="held">Held for the owner (accepted, then found faulty)</option><option value="recuts">Re-cuts of rejected problems</option><option value="loose">For the owner: best-effort cuts</option><option value="rejected">Rejected (to look at only)</option></select></label>
 <label id="lpart">Part <select id="part"></select> of <select id="parts"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option></select></label>
 <label id="lshow">Show <select id="show"><option value="todo">Not yet reviewed</option><option value="all">All</option><option value="wrong">Marked wrong / rejected</option></select></label>
 <label id="lorder">Order <select id="order"><option value="paper">By paper</option><option value="risk">Riskiest first</option><option value="group">By group</option></select></label>
 <div id="prog"><div id="bar"><i></i></div><div id="count"></div></div>
</header>
<main id="main"><div class="empty">Loading…</div></main>
<script>
const $=s=>document.querySelector(s);let ALL=[],LIST=[],i=0,KINDS=[];
const st=JSON.parse(localStorage.getItem('rv')||'{}');
for(const k of ['who','mode','parts','show','order']) if(st[k]) $('#'+k).value=st[k];
function save(){const o={};for(const k of ['who','mode','parts','part','show','order']) o[k]=$('#'+k).value;localStorage.setItem('rv',JSON.stringify(o))}
const isTag=()=>$('#mode').value.startsWith('tag');
async function load(){
  for(const id of ['lpart','lshow','lorder']) $('#'+id).style.display=isTag()?'none':'';
  if(isTag()) return tagLoad();
  const r=await fetch('/api/items?mode='+$('#mode').value);const j=await r.json();ALL=j.items;KINDS=j.kinds;
  const n=+$('#parts').value;$('#part').innerHTML=Array.from({length:n},(_,k)=>`<option>${k+1}</option>`).join('');
  if(st.part&&+st.part<=n) $('#part').value=st.part; build(true);
}
function partOf(){ // split by paper into n parts of about equal size
  const n=+$('#parts').value,k=+$('#part').value;if(n===1) return ALL;
  const per=ALL.length/n,papers=[...new Set(ALL.map(x=>x.paper))];let acc=0;const take=new Set();
  const cnt={};ALL.forEach(x=>cnt[x.paper]=(cnt[x.paper]||0)+1);
  for(const p of papers){const part=Math.min(n,Math.floor(acc/per)+1);if(part===k) take.add(p);acc+=cnt[p]}
  return ALL.filter(x=>take.has(x.paper));
}
// The list always holds every picture of the part (or, with "Show: wrong", every one marked wrong), so Back (K) can
// return to any picture, also one marked in an earlier session. "To do" only decides where you start and makes
// Next/Skip pass over pictures already marked.
const todo=x=>$('#mode').value!=='rejected'&&(!x.dec||x.dec.stale);
function nextIdx(from){if($('#show').value!=='todo') return Math.min(LIST.length,from);let j=from;while(j<LIST.length&&!todo(LIST[j])) j++;return j}
function counts(){const mine=partOf(),done=mine.filter(x=>!todo(x)).length;
  if($('#mode').value==='rejected'){$('#bar i').style.width='0';$('#count').textContent=`${mine.length} rejected problems in this part (${mine.filter(x=>x.box).length} with the rejected cut recorded)`;return}
  $('#bar i').style.width=(mine.length?100*done/mine.length:0)+'%';
  $('#count').textContent=`${done} of ${mine.length} reviewed in this part · ${mine.length-done} to do`}
function build(reset){
  const mine=partOf(),show=$('#show').value;
  LIST=show==='wrong'?mine.filter(x=>!todo(x)&&(x.dec.decision==='wrong'||x.dec.decision==='reject')):mine.slice();
  if($('#order').value==='group') LIST.sort((a,b)=>(a.group||'').localeCompare(b.group||'')||a.paper.localeCompare(b.paper)||a.id.localeCompare(b.id));
  if($('#order').value==='risk') LIST.sort((a,b)=>b.risk-a.risk||a.paper.localeCompare(b.paper)||a.id.localeCompare(b.id));
  if(reset) i=nextIdx(0); i=Math.min(i,LIST.length);
  counts();show1();
}
function esc(s){return String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function show1(){
  const it=LIST[i],mode=$('#mode').value,cand=mode!=='pictures',scan=mode==='scans',rej=mode==='rejected';
  if(rej&&it){$('#main').innerHTML=`<div class="card"><h1>${esc(it.id)}</h1><p class="meta">${esc(it.paper)}${it.p?' · page '+it.p+(it.p2?' and '+it.p2:''):' · page not known'} · ${i+1} of ${LIST.length}</p>
   <div class="why">Rejected: <b>${esc(it.why)}</b></div>
   <div class="why">${it.box?'The red box on the page is the cut that was rejected. A better cut, when the cutter finds one, goes to “Re-cuts of rejected problems”.':'No cut is recorded for this problem (a picture handed over without a box, or one rejected before boxes were kept): only the page is shown, and it is not cut again.'}</div>
   <div class="acts"><button id="bback">Back <kbd>K</kbd></button><button id="bskip">Next <kbd>L</kbd></button></div>
   <div class="keys">This list is to look at only. <kbd>K</kbd> back · <kbd>L</kbd> next · <kbd>Z</kbd> zoom page</div></div>
   <div class="card" id="pages">${it.p?`<img id="pg1" src="/page/rejected/${encodeURIComponent(it.id)}/1.png" alt="page ${it.p}">${it.p2?`<img src="/page/rejected/${encodeURIComponent(it.id)}/2.png" alt="page ${it.p2}">`:''}`:'<div class="empty">No page recorded.</div>'}</div>`;
   $('#bback').onclick=()=>go(-1);$('#bskip').onclick=()=>go(1);
   if($('#pg1')) $('#pg1').onload=()=>{if(it.box){const im=$('#pg1'),s=im.clientWidth/im.naturalWidth*1.6;$('#pages').scrollTop=Math.max(0,it.box[1]*s-80)}};return}
  if(!it){$('#main').innerHTML=`<div class="empty">${LIST.length?'Nothing left to do here. <kbd>K</kbd> goes back to the last picture; c':'Nothing here. C'}hange “Show” or the part to see more.</div>`;return}
  const d=it.dec&&!it.dec.stale?it.dec:null;
  const pg=`/page/${mode}/${encodeURIComponent(it.id)}/`;
  $('#main').innerHTML=`<div class="card">
   <h1>${esc(it.id)}</h1><p class="meta">${esc(it.paper)} · page ${it.p}${it.p2?' and '+it.p2:''} · ${i+1} of ${LIST.length}${it.from?' · '+esc(it.from):''}</p>
   <img id="crop" src="/crop/${mode}/${it.f}" alt="the picture">
   ${mode==='held'?`<div class="rule">For the owner. A reviewer accepted this crop, then it was found faulty on its page. Reject rejects it. Accept publishes it anyway, but only once the owner gives the go-ahead, and never if the answer shows.</div>`:''}
   ${mode==='loose'?`<div class="rule">For the owner. The cutter refused this problem, or never tried it, so this is a best-effort cut that no check has passed. Accept publishes it as it is, but only once the owner runs apply_reviews.py --loose (and --loose-risky for one showing an answer or forum markup). Reject keeps it off the site.</div>`:''}
   ${mode==='recuts'?`<div class="rule">This problem was rejected before; this is a new cut with a different box. Accept only if the whole problem is here and nothing else.</div>`:''}
   ${scan?`<div class="ask">Is the number printed in this row <b>${esc(it.guess)}</b>?</div><div class="why">The scan's number could not be read, so the row was numbered by its place in the table (${esc(it.why)}). Accept only if the row's own printed number is ${esc(it.guess)}, the whole problem is there, and nothing of another problem or an answer is. The red box on the page is approximate: the scan was straightened before cutting.</div>`:cand?`<div class="why">${mode==='recuts'||mode==='loose'?'Here because':mode==='held'?'Held because':'Held back because'}: <b>${esc(it.why)}</b></div>`:''}
   ${it.box||scan?'':'<div class="why">This picture has no recorded box: compare it with the page by eye.</div>'}
   <div class="rule">${cand?'Reject':'Wrong'} if any answer is visible, or any part of another problem, or any of this problem is missing.</div>
   ${it.text?`<details><summary>The archive's text for this problem (machine-extracted, for checking only)</summary><pre>${esc(it.text)}</pre></details>`:''}
   <div class="acts"><button class="ok" id="bok">${cand?'Accept':'OK'} <kbd>J</kbd></button><button class="bad" id="bbad">${cand?'Reject':'Wrong'} <kbd>F</kbd></button>
     <button id="bback">Back <kbd>K</kbd></button><button id="bskip">Skip <kbd>L</kbd></button></div>
   <div class="kinds" id="kinds">${KINDS.map((k,n)=>`<button data-k="${esc(k)}">${n+1} ${esc(k)}</button>`).join('')}<input id="note" maxlength="300" placeholder="note (optional): type it, then click what is wrong"></div>
   <div class="state ${d?(d.decision==='ok'||d.decision==='accept'?'ok':'bad'):''}">${d?`Marked <b>${esc(d.decision)}</b>${d.kind?' ('+esc(d.kind)+')':''} by ${esc(d.by)}${d.note?': '+esc(d.note):''}`:(it.dec&&it.dec.stale?'Recut since it was last reviewed: needs a new look.':'')}</div>
   <div class="keys"><kbd>J</kbd>/<kbd>Enter</kbd> ${cand?'accept':'OK'} · <kbd>F</kbd> ${cand?'reject':'wrong'}, then <kbd>1</kbd>–<kbd>5</kbd> · <kbd>K</kbd> back · <kbd>L</kbd> skip · <kbd>Z</kbd> zoom page</div>
  </div>
  <div class="card" id="pages"><img id="pg1" src="${pg}1.png" alt="page ${it.p} with the cut marked">${it.p2?`<img src="${pg}2.png" alt="page ${it.p2} with the cut marked">`:''}</div>`;
  $('#pg1').onload=()=>{if(it.box){const im=$('#pg1'),s=im.clientWidth/im.naturalWidth*1.6;$('#pages').scrollTop=Math.max(0,it.box[1]*s-80)}};
  $('#bok').onclick=()=>decide(cand?'accept':'ok');$('#bbad').onclick=()=>$('#kinds').classList.add('on');
  $('#bback').onclick=()=>go(-1);$('#bskip').onclick=()=>go(1);
  document.querySelectorAll('#kinds button').forEach(b=>b.onclick=()=>decide(cand?'reject':'wrong',b.dataset.k));
  const nx=LIST[i+1];if(nx){new Image().src=`/page/${mode}/${encodeURIComponent(nx.id)}/1.png`;new Image().src=`/crop/${mode}/${nx.f}`}
}
function go(d){i=d>0?nextIdx(Math.min(LIST.length,i+1)):Math.max(0,i-1);show1()}   // LIST.length = the end screen
async function decide(decision,kind=''){
  const who=$('#who').value.trim();if(!who){alert('Type your name in “Reviewer” first.');$('#who').focus();return}
  const it=LIST[i],note=($('#note')||{}).value||'';if(!it) return;
  const r=await fetch('/api/decide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewer:who,mode:$('#mode').value,problem_id:it.id,sig:it.sig,decision,kind,note})});
  if(!r.ok){const j=await r.json().catch(()=>({}));alert(j.error||'Could not save ('+r.status+')');return}
  it.dec={decision,kind,note,by:who.replace(/[^A-Za-z0-9_-]/g,''),stale:false};
  i=nextIdx(i+1);counts();show1();
}
// ---- tag check packets
let TL=[],ti=0,TAX={},SEL={},TMODE='',B='';
async function tagLoad(){
  [TMODE,B]=$('#mode').value.split('-');
  const r=await fetch(`/api/tag/items?b=${B}&kind=${TMODE==='tag'?'tag':'rev'}`);
  if(!r.ok){$('#main').innerHTML='<div class="empty">This packet is not there any more: reload.</div>';return}
  const j=await r.json();TL=j.items;TAX=j.tax;ti=TL.findIndex(x=>!x.done);if(ti<0) ti=TL.length;tagShow();
}
function tagCounts(){const d=TL.filter(x=>x.done).length;$('#bar i').style.width=(TL.length?100*d/TL.length:0)+'%';
  $('#count').textContent=`${d} of ${TL.length} ${TMODE==='tag'?'tagged':'decided'} · ${TL.length-d} to do`}
const cls=t=>SEL[t]==='m'?' m':SEL[t]==='s'?' s':'';
const nice=t=>t.replace(/_/g,' ').replace('/',' › ');
const fmt=ts=>ts&&ts.length?ts.map(t=>esc(nice(t))).join(', '):'none';
function picker(ol){
  return `<input id="tf" placeholder="filter topics (or press /)" autocomplete="off">
   <div class="meta">Click a tag once for a <span class="chip m">main</span> tag, twice for a <span class="chip s">supporting</span> one, a third time to clear it.</div>`+
   (TAX[ol]||[]).map(([t,subs])=>`<div class="tg"><button class="chip${cls(t)}" data-t="${esc(t)}">${esc(t)}</button>${subs.map(x=>`<button class="chip${cls(t+'/'+x)}" data-t="${esc(t+'/'+x)}">${esc(x.replace(/_/g,' '))}</button>`).join('')}</div>`).join('');
}
const pickM=()=>Object.keys(SEL).filter(t=>SEL[t]==='m'),pickS=()=>Object.keys(SEL).filter(t=>SEL[t]==='s');
function selLine(){$('#sel').innerHTML=`Main: <b>${fmt(pickM())}</b> · Supporting: <b>${fmt(pickS())}</b>`}
function wirePicker(){
  document.querySelectorAll('#pick .chip[data-t]').forEach(b=>b.onclick=()=>{const t=b.dataset.t;
    if(!SEL[t]) SEL[t]='m'; else if(SEL[t]==='m') SEL[t]='s'; else delete SEL[t];
    b.className='chip'+cls(t);selLine()});
  $('#tf').oninput=()=>{const q=$('#tf').value.toLowerCase().trim().replace(/ +/g,'_');
    document.querySelectorAll('#pick .tg').forEach(g=>g.style.display=!q||[...g.querySelectorAll('[data-t]')].some(b=>b.dataset.t.toLowerCase().includes(q))?'':'none')};
  selLine();
}
function whoOk(){const who=$('#who').value.trim();if(!who){alert('Type your name in “Reviewer” first.');$('#who').focus()}return who}
async function tpost(url,body){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));if(!r.ok){alert(j.error||'Could not save ('+r.status+')');return null}return j}
function tgo(d){if(d>0){let j=ti+1;while(j<TL.length&&TL[j].done) j++;ti=Math.min(TL.length,j)}else ti=Math.max(0,ti-1);tagShow()}
function tskip(){ti=Math.min(TL.length,ti+1);tagShow()}
function tagShow(){
  tagCounts();const it=TL[ti];
  if(!it){$('#main').innerHTML=`<div class="empty">${TL.length?'All done here. <kbd>K</kbd> goes back.':'Nothing here.'}</div>`;return}
  SEL={};
  if(TMODE==='tag'){
    it.primary.forEach(t=>SEL[t]='m');it.secondary.forEach(t=>SEL[t]='s');
    $('#main').innerHTML=`<div class="card"><h1>${esc(it.code)} · ${esc(it.olympiad)}</h1><p class="meta">Tag check ${esc(B)}, tagged blind · ${ti+1} of ${TL.length}</p>
     <div class="why">Tag it from the picture alone: the main topic or topics the problem is about, and any supporting topic it also uses. Its paper and its present tags are hidden on purpose, so the two can be compared fairly afterwards.</div>
     <img id="crop" src="/tagpic/${B}/${it.code}.webp" alt="the problem">
     <div class="state" id="sel"></div>
     <input id="note" maxlength="300" style="width:100%" placeholder="note (optional): two problems in one picture, cut off, raw markup …" value="${esc(it.note)}">
     <div class="acts"><button class="ok" id="bsave">Save <kbd>Enter</kbd></button><button id="bback">Back <kbd>K</kbd></button><button id="bskip">Skip <kbd>L</kbd></button></div>
     <div class="state ok">${it.done?'Saved'+(it.by?' by '+esc(it.by):'')+'. Saving again replaces it.':''}</div>
     <div class="keys"><kbd>Enter</kbd> save · <kbd>K</kbd> back · <kbd>L</kbd> skip · <kbd>/</kbd> filter topics · <kbd>Esc</kbd> leave a text box</div></div>
     <div class="card" id="pick">${picker(it.olympiad)}</div>`;
    $('#bsave').onclick=tagSave;
  }else{
    const d=it.dec,ol=it.pid.split('_')[0];
    (d&&d.decision==='other'?[d.primary,d.secondary]:[it.new_p,it.new_s]).forEach((ts,n)=>ts.forEach(t=>SEL[t]=n?'s':'m'));
    $('#main').innerHTML=`<div class="card"><h1>${esc(it.pid)} ${it.major?'<span class="maj">different main topic</span>':''}</h1>
     <p class="meta">Tag check ${esc(B)} · ${esc(it.code)}, ${esc(it.group)} group · ${ti+1} of ${TL.length}</p>
     ${it.pic?`<img id="crop" src="/tagpic/${B}/${it.code}.webp" alt="the problem">`:`<div class="why">This picture was taken down after it was tagged; its page is shown instead, with the old cut in red.</div><img id="crop" src="/tagpage/${B}/${it.code}.png" alt="the problem's page">`}
     <table class="tt"><tr><th></th><th>Main</th><th>Supporting</th></tr><tr><td>Archive now</td><td>${fmt(it.old_p)}</td><td>${fmt(it.old_s)}</td></tr><tr><td>From the picture (blind)</td><td>${fmt(it.new_p)}</td><td>${fmt(it.new_s)}</td></tr></table>
     ${it.note?`<div class="why">Tagger's note: ${esc(it.note)}</div>`:''}
     <input id="note" maxlength="300" style="width:100%" placeholder="note (optional)" value="${esc(d?d.note:'')}">
     <div class="acts"><button class="ok" id="bkeep">Keep the archive's <kbd>1</kbd></button><button class="ok" id="bnew">Use the picture's <kbd>2</kbd></button><button id="bother">Something else <kbd>3</kbd></button><button id="bback">Back <kbd>K</kbd></button><button id="bskip">Skip <kbd>L</kbd></button></div>
     <div id="obox" style="display:none"><div class="state" id="sel"></div><div class="acts"><button class="ok" id="bosave">Save these tags <kbd>Enter</kbd></button></div></div>
     <div class="state ${d?'ok':''}">${d?`Decided: <b>${{keep:'keep the archive’s',new:'use the picture’s',other:'other'}[d.decision]}</b>${d.decision==='other'?' ('+fmt(d.primary)+(d.secondary.length?'; supporting '+fmt(d.secondary):'')+')':''} by ${esc(d.by)}`:''}</div>
     <div class="keys"><kbd>1</kbd> keep · <kbd>2</kbd> picture's · <kbd>3</kbd> something else, then pick the tags and <kbd>Enter</kbd> · <kbd>K</kbd> back · <kbd>L</kbd> skip</div></div>
     <div class="card" id="pick" style="display:none">${picker(ol)}</div>`;
    $('#bkeep').onclick=()=>revDecide('keep');$('#bnew').onclick=()=>revDecide('new');$('#bother').onclick=openOther;$('#bosave').onclick=()=>revDecide('other');
  }
  $('#bback').onclick=()=>tgo(-1);$('#bskip').onclick=tskip;wirePicker();
}
function openOther(){$('#obox').style.display='';$('#pick').style.display='';$('#tf').focus()}
async function tagSave(){const who=whoOk();if(!who) return;const it=TL[ti];
  if(!pickM().length){alert('Pick at least one main tag.');return}
  const j=await tpost('/api/tag/save',{reviewer:who,b:B,code:it.code,primary:pickM(),secondary:pickS(),note:$('#note').value});if(!j) return;
  Object.assign(it,{primary:pickM(),secondary:pickS(),note:$('#note').value,done:true,by:who});
  if(j.error) alert(j.error);
  if(j.compared){alert(`Packet ${B} is fully tagged and has been compared. Its disagreements are now in “Tag check ${B}: decide”.`);location.reload();return}
  tgo(1);
}
async function revDecide(decision){const who=whoOk();if(!who) return;const it=TL[ti];
  if(decision==='other'&&!pickM().length){alert('Pick at least one main tag.');return}
  const j=await tpost('/api/tag/decide',{reviewer:who,b:B,code:it.code,decision,primary:pickM(),secondary:pickS(),note:$('#note').value});if(!j) return;
  it.done=true;it.dec={decision,primary:decision==='other'?pickM():decision==='new'?it.new_p:it.old_p,secondary:decision==='other'?pickS():decision==='new'?it.new_s:it.old_s,note:$('#note').value,by:who};
  tgo(1);
}
function tagKey(e){
  const k=e.key.toLowerCase();
  if(e.target.tagName==='INPUT'){
    if(e.key==='Escape') e.target.blur();
    else if(e.key==='Enter'&&e.target.id==='tf'){e.preventDefault();e.target.blur()}
    else if(e.key==='Enter'){e.preventDefault();e.target.blur();if(TMODE==='tag') tagSave(); else if($('#obox')&&$('#obox').style.display!=='none') revDecide('other')}
    return}
  if(e.target.tagName==='SELECT') return;
  if(k==='k') tgo(-1); else if(k==='l') tskip();
  else if(k==='/'&&$('#tf')){e.preventDefault();$('#pick').style.display='';$('#tf').focus()}
  else if(k==='enter'){e.preventDefault();if(TMODE==='tag') tagSave(); else if($('#obox')&&$('#obox').style.display!=='none') revDecide('other')}
  else if(TMODE==='tagrev'&&TL[ti]){if(k==='1') revDecide('keep'); else if(k==='2') revDecide('new'); else if(k==='3') openOther()}
}
document.addEventListener('keydown',e=>{
  if(e.target.id==='who') return;
  if(isTag()) return tagKey(e);
  const typing=e.target.id==='note';const k=e.key.toLowerCase();
  if(!typing&&/^[1-5]$/.test(k)&&$('#kinds')&&$('#kinds').classList.contains('on')){e.preventDefault();decide($('#mode').value!=='pictures'?'reject':'wrong',KINDS[+k-1]);return}
  if(typing){if(e.key==='Escape') $('#kinds').classList.remove('on');return}
  if(e.target.tagName==='SELECT') return;
  if($('#mode').value==='rejected'&&(k==='j'||k==='f'||k==='enter')) return;
  if(k==='j'||k==='enter'){e.preventDefault();decide($('#mode').value!=='pictures'?'accept':'ok')}
  else if(k==='f'){e.preventDefault();$('#kinds').classList.add('on')}
  else if(k==='k') go(-1); else if(k==='l') go(1);
  else if(k==='z') $('#pages').classList.toggle('zoom');
  else if(e.key==='Escape'&&$('#kinds')) $('#kinds').classList.remove('on');
});
for(const k of ['mode','parts']) $('#'+k).onchange=()=>{save();load()};
for(const k of ['part','show','order']) $('#'+k).onchange=()=>{save();build(true)};
$('#who').onchange=save;
// queues with nothing left to review are resolved: leave them out of the list (site pictures and the
// look-only "Rejected" list always stay)
async function queues(){
  try{const q=await (await fetch('/api/queues')).json();
    for(const o of [...$('#mode').options]){if(o.value==='pictures'||o.value==='rejected') continue;
      if(!q[o.value]) o.remove(); else o.textContent+=` (${q[o.value]} to do)`}
    for(const [k,n] of Object.entries(q)){if(!k.startsWith('tag')||!n) continue;const [t,b]=k.split('-');
      $('#mode').add(new Option(`Tag check ${b}: ${t==='tag'?'tag blind':'decide'} (${n} to do)`,k))}
    if(st.mode&&[...$('#mode').options].some(o=>o.value===st.mode)) $('#mode').value=st.mode;
    if(![...$('#mode').options].some(o=>o.value===$('#mode').value)) $('#mode').value='pictures';
  }catch(e){}
  load();
}
queues();
</script></html>"""

if __name__ == '__main__':
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), H)
    print(f'Picture review: open http://127.0.0.1:{PORT}   (Ctrl+C to stop)')
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
