"""Best-effort cuts for the owner to approve (owner, 2026-12-15): "for the questions that CAN be cut, whether reliably
or not, do that and put it for review in a separate section in the review tool for me to approve. same goes for the
answer showing ones ... attempt the 150 unreadable problems too. attempt the 70 forum transcriptions too".

Which problems: every problem without a picture that the cutter refused (crop_fails.json, answer-showing refusals
included), the problems in files that print their answers, the problems the archive marks unreadable, and the forum
transcriptions. Never ones already on the site.

Rejected problems (owner, 2026-12-18: "re-crop all the rejected pictures and put it up for review"): a problem a person
rejected that crop_problems.py could not cut again (no re-cut in review/recuts.json) is cut here by its number or its
words, and offered only when the cut differs from every rejected one (review/rejected.json: same page, top and bottom
within 4 pt counts as the same). Its group is "rejected before" (or the answer/forum group its reason falls in).
Accepted and published, it leaves crops_rejected.txt; rejected, its box is recorded, so it is not offered again.

How each is cut, in this order:
  - the cutter's own cut, where its refusal recorded one (crop_fails.json: top, end, and the next page's part);
  - by number: the line that starts with the problem's number on its page, down to the next number below it (or the
    page's last text line), plus the top of the next page up to its first number when the refusal says the problem
    runs on (or the end of the previous page when it starts there);
  - by words: the first and last lines holding the problem's own English phrases (from the archive's text).
The picture is trimmed to its ink left and right. Nothing here checks the result: that is the owner's job, in
review_tool.py's "For the owner: best-effort cuts" queue. An accepted cut is published only when the owner runs
apply_reviews.py --yes --loose; one showing an answer, or a forum transcription's raw markup, only with --loose-risky.

Writes build/review/loose/<id>.webp and build/review/loose.json; the reasons a problem got no cut at all are listed
in build/review/loose_fails.json. Reads D:/Olympiad only.

Problems the archive marks unreadable in scanned table papers have no text to find them by: they are cut by
crop_scanned_numcol.py --loose (run it first), and taken from build/review/loose_numcol/.

Usage: python crop_scanned_numcol.py --loose; python crop_loose.py
"""
import sys, os, re, json, csv
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_argv = sys.argv; sys.argv = ['crop_problems.py', 'new', '--dry']
_src = open(os.path.join(HERE, 'crop_problems.py'), encoding='utf-8').read()
_src = _src[:_src.index('for pid, pdf, page, no in jobs:')]
_cwd = os.getcwd(); os.chdir(HERE)
__file__ = os.path.join(HERE, 'crop_problems.py')
exec(compile(_src, 'crop_problems', 'exec'))
sys.argv = _argv
from PIL import Image

LOOSE_DIR = os.path.join(HERE, 'review', 'loose'); os.makedirs(LOOSE_DIR, exist_ok=True)
LOOSE_P = os.path.join(HERE, 'review', 'loose.json')
crops = json.load(open(os.path.join(HERE, 'crops.json')))
fails = json.load(open(os.path.join(HERE, 'crop_fails.json')))
rej_why = {l.split('\t')[0].strip(): (l.split('\t', 1) + [''])[1].strip() for l in open(os.path.join(HERE, 'crops_rejected.txt'), encoding='utf-8') if l.strip() and not l.startswith('#')}
rej = set(rej_why)
_rq_p = os.path.join(HERE, 'review', 'recuts.json')
recut_q = json.load(open(_rq_p, encoding='utf-8')) if os.path.exists(_rq_p) else {}
_rr_p = os.path.join(HERE, 'review', 'rejected.json')
rej_boxes = {k: v.get('rejected_boxes', []) for k, v in (json.load(open(_rr_p, encoding='utf-8')) if os.path.exists(_rr_p) else {}).items()}
def same_as_rejected(pid, page, box):
    """The cut is one a person already rejected: same page, top and bottom within 4 pt."""
    return any(rb and rb[0] == page and rb[1] and abs(rb[1][1] - box[1]) <= 4 and abs(rb[1][3] - box[3]) <= 4 for rb in rej_boxes.get(pid, []))

ANSWERY = re.compile(r'(?i)answer|prints answers')
def group_of(reason, r, rejected=False):
    if rejected:
        if 'ForumPost' in r['round'] or 'SECONDARY_bdmoforum' in r['source_file'] or re.search(r'(?i)forum|markup', reason or ''): return 'forum transcription'
        if reason and ANSWERY.search(reason): return 'answer could show'
        return 'rejected before'
    if 'ForumPost' in r['round'] or 'SECONDARY_bdmoforum' in r['source_file']: return 'forum transcription'
    if r['text_status'] == 'unreadable': return 'archive marks it unreadable'
    if r['round'].startswith('Sample') or re.search(r'solution|answer', r['source_file'], re.I): return 'file prints the answers'
    if reason and ANSWERY.search(reason): return 'answer could show'
    return 'cutter refused'
RISKY = {'forum transcription', 'file prints the answers', 'answer could show'}

def abspdf(p):
    p = p.replace('\\', '/')
    return p if p.startswith(ROOT) else ROOT + '/' + p.lstrip('/')

def body(lines, H):
    return [l for l in lines if H * 0.03 < l[1] < H * 0.95 and l[4].strip() and not is_footer(l, H, lines)]

NEXT_FOUND = set()      # (pdf, page, number) whose next number lies on the same page
def by_number(pdf, page, no):
    """(top, end) from the line starting with the number to the next numbered line below it."""
    lines, (W, H) = lines_of(pdf, page)
    if not lines: return None
    ms = sorted(markers(lines, H))
    own = [m for m in ms if m[1] == no]
    if not own: return None
    y = own[0][0]
    nxt = [m for m in ms if m[0] > y + 4 and m[1] != no]
    # the next number glued to its text ("5একটি ...") is no marker, but still where this problem ends
    _bn = str(no + 1).translate(str.maketrans('0123456789', '০১২৩৪৫৬৭৮৯'))
    glued = sorted(l[1] for l in lines if l[1] > y + 4 and re.match(rf'^\s*(?:{no + 1}|{_bn})(?![0-9০-৯.,])', l[4]) and not is_footer(l, H, lines))
    if glued and (not nxt or glued[0] < nxt[0][0]): nxt = [(glued[0], no + 1, None)]
    NEXT_FOUND.add((pdf, page, no)) if nxt else NEXT_FOUND.discard((pdf, page, no))
    if nxt: end = nxt[0][0] - 2
    else:
        end = content_end(lines, H, y)
        if end is None: return None
        end += 4
    return (y - 4, end)

def by_words(pdf, page, pid):
    ph = [p for p in phrases(texts.get(pid, '')) if common_ph[p] < 25]
    if not ph: return None
    lines, (W, H) = lines_of(pdf, page)
    bl = sorted(body(lines, H), key=lambda l: l[1])
    hit = []
    for i, l in enumerate(bl):
        win = letters(' '.join(x[4] for x in bl[max(0, i - 1):i + 2]))
        if any(p in win for p in ph): hit.append(l)
    if not hit: return None
    top, end = hit[0][1], hit[-1][3]
    if end - top > H * 0.8: return None              # matched all over the page: not one problem
    # grow through closely spaced lines (the Bangla version, a table under the text), up to a numbered line, which is
    # taken in above and left out below; not when that would take most of the page (text with no breaks)
    mk = {round(m[0], 1) for m in markers(lines, H)}
    t2, e2 = top, end
    for l in sorted((l for l in bl if l[3] <= top + 1), key=lambda l: -l[1]):
        if t2 - l[3] > max(6, (l[3] - l[1]) * 0.9): break
        t2 = l[1]
        if round(l[1], 1) in mk: break
    for l in sorted((l for l in bl if l[1] >= end - 1), key=lambda l: l[1]):
        if round(l[1], 1) in mk or l[1] - e2 > max(6, (l[3] - l[1]) * 0.9): break
        e2 = max(e2, l[3])
    if e2 - t2 <= max(2 * (end - top), 160) and e2 - t2 < H * 0.6: top, end = t2, e2
    else:
        # the line with the number usually sits just above the first matched English line
        above = [m for m in markers(lines, H) if m[0] < top and top - m[0] < 80]
        if above: top = above[-1][0]
    return (top - 4, end + 4)

def lead_part(pdf, page):
    """The top of a page down to its first number: the rest of a problem carried over."""
    lines, (W, H) = lines_of(pdf, page)
    if not lines: return None
    ms = sorted(markers(lines, H))
    first = ms[0][0] if ms else H * 0.93
    ll = lead_lines(pdf, page, H, lines, until=first)
    if not ll: return None
    return (min(l[1] for l in ll) - 4, min(first - 2, max(l[3] for l in ll) + 4))

def render(pdf, page, top, end):
    d = doc(pdf); pg = d[page - 1]; W, H = pg.get_size()
    top = max(0, top); end = min(H, end)
    if end - top < 6: return None, None
    im = pg.render(scale=SCALE, crop=(0, H - end, 0, top)).to_pil().convert('RGB')
    g = im.convert('L').point(lambda v: 255 if v < 200 else 0)
    bb = g.getbbox()
    if not bb: return None, None
    x0 = max(0, bb[0] - 12); x1 = min(im.width, bb[2] + 12)
    return im.crop((x0, 0, x1, im.height)), [round(x0 / SCALE, 1), round(top, 1), round(x1 / SCALE, 1), round(end, 1)]

def stack(a, b):
    w = max(a.width, b.width)
    out = Image.new('RGB', (w, a.height + 12 + b.height), 'white')
    out.paste(a, (0, 0)); out.paste(b, (0, a.height + 12))
    for x in range(w): out.putpixel((x, a.height + 6), (200, 200, 200))
    return out

# unreadable problems in scanned table papers: run crop_scanned_numcol.py --loose first
NUMC_DIR = os.path.join(HERE, 'review', 'loose_numcol')
numc = json.load(open(os.path.join(NUMC_DIR, 'dry.json'), encoding='utf-8')) if os.path.exists(os.path.join(NUMC_DIR, 'dry.json')) else {}
import shutil
rows = {}
for o in ['BdMO', 'BdPhO']:
    for r in csv.DictReader(open(f'{ROOT}/_maintenance/data/{o}/tag_index.csv', encoding='utf-8-sig')):
        rows[r['problem_id']] = r

out, nocut = {}, {}
old = json.load(open(LOOSE_P, encoding='utf-8')) if os.path.exists(LOOSE_P) else {}
for pid, r in rows.items():
    if pid in crops or pid in recut_q: continue
    was_rej = pid in rej
    reason, ctx = (fails.get(pid) or [None, None]) if not was_rej else ('rejected before: ' + rej_why[pid], {})
    ctx = ctx or {}
    g = group_of(reason, r, was_rej)
    if pid not in fails and g == 'cutter refused': continue      # not attempted for another reason (page unknown, "posN")
    if pid in numc and not was_rej:          # a scanned table row, cut by crop_scanned_numcol.py --loose
        v = dict(numc[pid]); v.pop('from', None)
        shutil.copyfile(os.path.join(NUMC_DIR, v['f']), os.path.join(LOOSE_DIR, v['f']))
        v.update(group=g, how='by the scanned number column', why=f"{g}: the archive marks its text unreadable; cut by the scanned table's number column")
        out[pid] = v; continue
    pdf = abspdf(ctx.get('pdf') or f"{pid.split('_')[0]}/{r['source_file']}")
    if not os.path.exists(pdf): nocut[pid] = 'file not found'; continue
    page = ctx.get('page') or (int(r['page']) if r['page'].isdigit() else None) or found_pages.get(pid) or guessed.get(pid)
    if not page:
        # a short file: the one page whose numbers include this one's (or, failing that, whose text holds its words)
        no_ = int(r['problem_no']) if r['problem_no'].isdigit() else None
        n_pg = len(doc(pdf))
        if n_pg <= 12:
            hits = [q for q in range(1, n_pg + 1) if no_ and by_number(pdf, q, no_)]
            if len(hits) != 1: hits = [q for q in range(1, n_pg + 1) if by_words(pdf, q, pid)]
            if len(hits) == 1: page = hits[0]
    if not page: nocut[pid] = 'page not known'; continue
    no = ctx.get('no') or (int(r['problem_no']) if r['problem_no'].isdigit() else None)
    parts, how = [], ''
    if ctx.get('top') is not None and ctx.get('end') is not None and ctx['end'] - ctx['top'] > 6:
        parts.append((page, ctx['top'], ctx['end'])); how = "the cutter's own cut"
        if ctx.get('p2') and ctx.get('top2') is not None and ctx.get('end2') is not None: parts.append((ctx['p2'], ctx['top2'], ctx['end2']))
    else:
        te = by_number(pdf, page, no) if no else None
        how = 'by its number'
        if not te: te = by_words(pdf, page, pid); how = 'by its own words'
        if not te: nocut[pid] = 'neither its number nor its words found on page %d' % page; continue
        if reason and 'starts on previous page' in reason and page > 1:
            pl, (pw, pH) = lines_of(pdf, page - 1)
            prev = by_number(pdf, page - 1, no) if no else None
            if prev: parts.append((page - 1, prev[0], prev[1]))
            lp = lead_part(pdf, page)
            if lp: parts.append((page, lp[0], lp[1]))
            if not parts: parts.append((page, te[0], te[1]))
        else:
            parts.append((page, te[0], te[1]))
            # it runs on only when no later number follows it on its page
            ends_here = how == 'by its number' and (pdf, page, no) in NEXT_FOUND
            if reason and re.search(r'continues (on next page|over two pages)', reason) and page < len(doc(pdf)) and not ends_here:
                lp = lead_part(pdf, page + 1)
                if lp: parts.append((page + 1, lp[0], lp[1]))
    ims = []
    for (p, t, e) in parts[:2]:
        im, box = render(pdf, p, t, e)
        if im is not None: ims.append((p, im, box))
    if not ims: nocut[pid] = 'nothing printed in the cut'; continue
    img = ims[0][1] if len(ims) == 1 else stack(ims[0][1], ims[1][1])
    if img.height > 2400 or img.height < 16: nocut[pid] = f'cut of implausible size ({img.height} px)'; continue
    if was_rej and same_as_rejected(pid, ims[0][0], ims[0][2]): nocut[pid] = 'rejected before, and this cut is the rejected one'; continue
    f = pid + '.webp'
    img.save(os.path.join(LOOSE_DIR, f), 'WEBP', quality=80, method=6)
    e = {'pdf': pdf, 'p': ims[0][0], 'box': ims[0][2], 'f': f, 'w': img.width, 'h': img.height, 'group': g, 'how': how,
         'why': f"{reason}; cut {how}" if was_rej else f"{g}: {reason or ('the archive marks its text unreadable' if g == 'archive marks it unreadable' else 'raw forum markup' if g == 'forum transcription' else 'the file prints the answers')}; cut {how}"}
    if len(ims) == 2: e.update(p2=ims[1][0], box2=ims[1][2])
    out[pid] = e

for k in set(old) - set(out):
    fn = os.path.join(LOOSE_DIR, old[k]['f'])
    if os.path.exists(fn): os.remove(fn)
json.dump(out, open(LOOSE_P, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
json.dump(nocut, open(os.path.join(HERE, 'review', 'loose_fails.json'), 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
from collections import Counter
print('best-effort cuts:', len(out), dict(Counter(v['group'] for v in out.values())))
print('  by:', dict(Counter(v['how'] for v in out.values())))
print('no cut:', len(nocut), dict(Counter(re.sub(r'\d+', 'N', v) for v in nocut.values())))
os.chdir(_cwd)
