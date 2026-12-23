"""Cut each problem out of its original paper as an image (what was printed, nothing retyped).

For each tagged problem with a printed number and a known page:
  start = the first line on that page that begins with the problem's number
          (ASCII or Bangla digits, optionally after "Problem", "Q" or the Bangla word for problem);
  end   = just above the next problem's number on the same page, or the end of the page's content.
A crop is made only if all checks pass, otherwise the problem keeps its "Open paper" link:
  - the page has a text layer (scanned papers are skipped);
  - the problem's number is found on the page, and the next number is found below it or the problem
    is the last one on the page AND the next page does not continue it;
  - where the problem has English phrases (from find_pages.py), at least one lies inside the crop;
  - the crop is between 18 and 700 points tall.
Reads D:/Olympiad only. Writes ../site/crops/<problem_id>.webp and build/crops.json.

Usage: python crop_problems.py [national|all] [--limit N]
"""
import csv, json, os, re, sys
from collections import Counter
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pypdfium2 as pdfium
from PIL import Image, ImageDraw, ImageOps
from pdf_lines import page_lines
csv.field_size_limit(10**9)

ROOT = 'D:/Olympiad'
SITE = os.path.normpath(os.path.join(HERE, '..', 'site'))
OUT = os.path.join(SITE, 'crops')
SCALE = 2.0                      # 144 dpi: sharp on phones, small files
BN = str.maketrans('\u09e6\u09e7\u09e8\u09e9\u09ea\u09eb\u09ec\u09ed\u09ee\u09ef', '0123456789')
MARK = re.compile(r'^(?:(?:Problem|Prob\.?|Q\.?|Question|\u09b8\u09ae\u09b8\u09cd\u09af\u09be|\u09b8\u09ae\u09b8\u09be|\u09aa\u09cd\u09b0\u09b6\u09cd\u09a8)\s*)?([0-9\u09e6-\u09ef]{1,2})(\s*(?:[)\u0964]|:(?!\d)|\.(?!\d))|\s+(?=\S)|\s*$)')   # "Problem 5" may stand alone on its line; "1.3m/s" is no number

scope = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else 'national'
limit = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
# --dry: a trial run. Pictures go to ../dry_crops (not the site), crops.json is left alone.
dry = '--dry' in sys.argv
DRY_OUT = os.path.join(HERE, '..', 'dry_crops')
if dry: os.makedirs(DRY_OUT, exist_ok=True)

def letters(s): return re.sub(r'[^a-z]', '', s.lower())

# English phrases per problem, reused from the page finder
exec(open(os.path.join(HERE, 'find_pages.py'), encoding='utf-8').read().split('rows = []')[0].split('# problem text by id')[0])
texts = {}
for o in ['BdMO', 'BdPhO']:
    for root, ds, fs in os.walk(f'{ROOT}/_maintenance/md_sources/{o}/Topics'):
        if 'by_topic' not in root: continue
        for f in fs:
            if f.endswith('.md'):
                md = open(os.path.join(root, f), encoding='utf-8').read()
                pid = md.split('\n', 1)[0].lstrip('# ').strip()
                if pid not in texts: texts[pid] = body_of(md)
# the archive removed the text block from 1,024 pilot problems (handover note, section 7): take their text from machine_text.jsonl
_mt = f'{ROOT}/_maintenance/data/machine_text.jsonl'
if os.path.exists(_mt):
    for _ln in open(_mt, encoding='utf-8'):
        try: _o = json.loads(_ln)
        except ValueError: continue
        if _o.get('problem_id') and _o.get('text') and not texts.get(_o['problem_id'], '').strip(): texts[_o['problem_id']] = _o['text']
found_pages = json.load(open(os.path.join(HERE, 'pages.json')))

jobs = []; tally0 = Counter(); siblings = {}
# pictures a person found faulty (crops_rejected.txt: problem id, tab, reason): not cut again
_rj = os.path.join(HERE, 'crops_rejected.txt')
rejected = {l.split('\t')[0].strip() for l in open(_rj, encoding='utf-8') if l.strip() and not l.startswith('#')} if os.path.exists(_rj) else set()
# re-cuts (2026-12-14): a rejected problem whose rejected cut is recorded (review/rejected.json) is cut again each run;
# a cut that passes every check and differs from every rejected one goes to review/recuts/ for a person, never to the site
_rjj = os.path.join(HERE, 'review', 'rejected.json')
rej_rec = json.load(open(_rjj, encoding='utf-8')) if os.path.exists(_rjj) else {}
recut_ids = {k for k in rejected if rej_rec.get(k, {}).get('rejected_boxes')}
# owner, 2026-12-15: "if a figure is missing, that's the question setter's fault. Keep it in the archive." A problem
# rejected only because its figure, printed elsewhere, was not in its picture (the cutter's "figure mentioned, none
# inside", and no answer showing) is cut again like any other problem; a whole cut is published and its line leaves
# crops_rejected.txt (see the end of this script)
_rj_why = {l.split('\t')[0].strip(): (l.split('\t', 1) + [''])[1] for l in open(_rj, encoding='utf-8') if l.strip() and not l.startswith('#')} if os.path.exists(_rj) else {}
fig_rej = {k for k, w in _rj_why.items() if 'figure mentioned, none inside' in w and 'answer' not in w.lower() and 'figure cut' not in w}   # a person also found the figure cut: stays rejected
rejected -= fig_rej; recut_ids -= fig_rej
# rejected problems with no recorded cut (rejected before cuts were kept) are cut again too, and a whole cut goes to the
# re-cut queue for a person like any other re-cut (owner, 2026-12-15: work the rejected list down by script). Not those
# rejected for an answer showing or printed in the file ("avoid it for now"), nor forum transcriptions
recut_ids |= {k for k, w in _rj_why.items() if k in rejected and not re.search(r'(?i)answer|forum|markup', w)}
# a rejection for a misread row layout (the number centred beside a figure, the next problem's text taken in; 2021
# bilingual rows) is not fixed by cutting again: the same reading gives the same wrong rows
# nor is one whose answer shows in the problem itself (a bold option, BdPhO 2020 Set 1 C P08): no cut leaves it out
recut_ids -= {k for k, w in _rj_why.items() if re.search(r'(?i)number centred|takes the next problem|shows (the )?answer|answer showing', w)}
# --all-rejected (owner, 2026-12-18: "re-crop all the rejected pictures and put it up for review"): every rejected
# problem is cut again, those rejected for an answer showing or a misread row layout too. A whole cut still goes only to
# the re-cut queue for a person (and must differ from every rejected cut), never to the site
# (a misread row layout stays out: cutting again reads the same wrong rows; crop_loose.py tries those its own way)
# (nor one whose answer shows in the problem itself, a bold option: no cut leaves it out; BdPhO 2020 Set 1 C P08)
if '--all-rejected' in sys.argv: recut_ids |= {k for k in rejected if not re.search(r'(?i)number centred|takes the next problem|shows (the )?answer|answer showing', _rj_why.get(k, ''))}
existing = json.load(open(os.path.join(HERE, 'crops.json'))) if os.path.exists(os.path.join(HERE, 'crops.json')) else {}
cat_of = {}
rows_by_file = {}   # every problem of a file, in the archive's order: (problem_id, number or None, known page or None)
cand_rows = []
pos_ids = set()      # problems numbered by position ("posN") in the archive
for o in ['BdMO', 'BdPhO']:
    for r in csv.DictReader(open(f'{ROOT}/_maintenance/data/{o}/tag_index.csv', encoding='utf-8-sig')):
        _pdf = f'{ROOT}/{o}/{r["source_file"]}'
        siblings.setdefault(_pdf, []).append(r['problem_id'])
        _pg = int(r['page']) if r['page'].isdigit() else found_pages.get(r['problem_id'])
        # "posN" (since 2026-12-14): the archive numbered these problems by their position in the file, not by the printed
        # number. When a file's positions run 1..n, position N is taken as printed number N, but only for problems whose
        # own words then confirm the cut (see `pos_ids` below)
        _no = r['problem_no']
        if re.fullmatch(r'pos\d{1,2}', _no) and r['text_status'] != 'unreadable': _no = _no[3:]; pos_ids.add(r['problem_id'])
        rows_by_file.setdefault(_pdf, []).append([r['problem_id'], int(_no) if _no.isdigit() else None, _pg])
        cat_of[r['problem_id']] = r['category']
        if r['text_status'] == 'unreadable' or not _no.isdigit(): continue
        if r['round'].startswith('Sample') or re.search(r'solution|answer', r['source_file'], re.I): tally0['answers in file'] += 1; continue
        if scope == 'national' and not r['round'].startswith('National'): continue
        if 'ForumPost' in r['round'] or 'SECONDARY_bdmoforum' in r['source_file']: continue   # forum transcriptions show raw markup
        if scope == 'new' and r['problem_id'] in existing: continue
        if r['problem_id'] in rejected and r['problem_id'] not in recut_ids: tally0['rejected by a person'] += 1; continue
        cand_rows.append((r['problem_id'], _pdf, _pg, int(_no)))

# position numbers count only in files whose positions run 1, 2, 3 ... in the archive's order with none missing
_posbad = {f for f, rs in rows_by_file.items() if any(x[0] in pos_ids for x in rs)
           and [x[1] for x in rs if x[0] in pos_ids] != list(range(1, 1 + sum(1 for x in rs if x[0] in pos_ids)))}
cand_rows = [c for c in cand_rows if not (c[0] in pos_ids and c[1] in _posbad)]
for f in _posbad:
    for x in rows_by_file[f]:
        if x[0] in pos_ids: x[1] = None

docs, lines_cache = {}, {}
def doc(pdf):
    if pdf not in docs:
        if len(docs) > 40: [d.close() for d in docs.values()]; docs.clear(); lines_cache.clear()
        docs[pdf] = pdfium.PdfDocument(pdf)
    return docs[pdf]
def lines_of(pdf, page):
    k = (pdf, page)
    if k not in lines_cache:
        d = doc(pdf)
        lines_cache[k] = page_lines(d[page - 1]) if 1 <= page <= len(d) else ([], (0, 0))
    return lines_cache[k]

def markers(lines, H):
    """[(y0, number, line_index)] for lines that start with a problem number, outside header/footer bands."""
    body_x = sorted(l[0] for l in lines)[len(lines) // 2] if lines else 0
    left = sorted(l[0] for l in lines)[len(lines) // 10] if lines else 0   # the page's left margin column
    out = []
    for i, (x0, y0, x1, y1, s) in enumerate(lines):
        if is_footer(lines[i], H): continue        # the footer's date ("১২ জানুয়ারি ২০১৭, venue") starts with a number too
        m = MARK.match(s)
        if not m and x0 <= left + 6:
            # "(3) ..." at the left margin (the 2014 national papers)
            mp = re.match(r'^\(([0-9]{1,2})\)', s)
            if mp: out.append((y0, int(mp.group(1)), i)); continue
            # a number in a font that extracts as control characters ("\x01. ...", the 2012 national papers): number unknown
            if re.match(r"^[\x01-\x1f]{1,3}\s*\.\s", s): out.append((y0, None, i)); continue
        if not m:
            # a Bangla label spelt another way: up to 10 characters, then a Bangla number and ":" or "."
            mb = re.match(r'^\S{1,10}\s*([০-৯]{1,2})\s*[:.।]', s)
            if mb: out.append((y0, int(mb.group(1).translate(BN)), i)); continue
            # the Bangla word for "problem" with a number the font made unreadable ("{", "}"): number unknown
            if re.match(r'^সমস\S{0,3}া\s*\S{1,2}\s*:', s): out.append((y0, None, i))
            continue
        punct = m.group(2).strip() != ''
        # a wrapped line that happens to start with a number ("10), then her average mark ...", after "if she scores
        # 10(out of"): indented into the text column, right under a line at the same indent that ends mid-sentence
        _pv = [o for o in lines if o[3] <= y0 + 2 and y0 - o[3] < 8 and abs(o[0] - x0) <= 4]
        if x0 > left + 20 and _pv and not re.search(r'[.?!:;।|]\s*$', max(_pv, key=lambda o: o[3])[4]): continue
        labelled = not s[0].isdigit() and not ('\u09e6' <= s[0] <= '\u09ef')
        # a bare "7 ..." counts only when it hangs clearly left of the text, at the page's left margin
        if not (punct or labelled or (x0 < body_x - 12 and x0 <= left + 6)): continue
        out.append((y0, int(m.group(1).translate(BN)), i))
    return out

def style(t):
    """How a label is written: 'P' Problem N, 'Q' QN, 'B' the Bangla word, 'n' a number with . ) or :, 'x' a bare number."""
    if re.match(r'Prob', t): return 'P'
    if re.match(r'Q', t): return 'Q'
    if re.match(r'[ঀ-৥]', t): return 'B'
    return 'n' if re.match(r'[0-9০-৯]{1,2}\s*[.):।]', t) else 'x'

def same_kind(lines, a, b):
    """Could marker b label a problem in the same series as marker a? A list item inside a problem is not one."""
    la, lb = lines[a[2]], lines[b[2]]; sa, sb = style(la[4]), style(lb[4])
    if (sa == 'x') != (sb == 'x'): return False          # a hanging bare number pairs only with another one
    if sa in 'PB' and sb in 'PB': return True
    return sa == sb and abs(la[0] - lb[0]) <= 8

FIG = re.compile(r'figure|diagram|picture|graph|shown|drawing|sketch|image|circuit|চিত্র|িচত|ছবি|ছিব|wPÎ|Qwe', re.I)
# a figure is needed only where the text points at one; "draw a figure / the circuit diagram / graphs" asks the student
# to draw, and "circuit", "graph" or "picture" (a photo) alone point at nothing (since 2026-12-06)
# "the image" (optics), "the circuit", "the graph of y", "shown in his watch / in the table" and Bangla words that merely
# contain চিত (পরিচিত, উচিত, নির্বাচিত) point at nothing (since 2026-12-06)
FIGREF = re.compile(r'\b(following|given|adjoining|above|below|accompanying|attached|shown)\s+(figure|diagram|picture|graph|circuit|drawing|image|sketch)s?\b'
                    r'|\b(in|the|this|that)\s+(figure|diagram|picture|drawing|sketch)s?\b|\b(figure|diagram|picture|graph|circuit)s?\s+(below|above)\b'
                    r'|\bshown\s+(in\s+)?(the\s+)?(figure|diagram|picture|graph)|\bshown\s+(below|above|here)\b'
                    r'|\bfollowing\s+(are|is)\s+(the\s+|a\s+)?(figure|diagram|picture|graph|circuit|drawing)s?\b'
                    r'|\bfig\.|\bfig(ure)?\.?\s*\(?\d|চিত্র|(?<![ঀ-৿])িচ(ত|ে|\s|$)|ছবিতে|ছিবেত|ছবির|wPÎ|Qwe', re.I)
DRAWASK = re.compile(r'\b(draw|sketch|plot)\s+(an?|the|appropriate|its|their|a\s+neat)?\s*(\w+\s+)?(figure|diagram|graph|circuit|picture)s?\b|আঁক|অাঁক', re.I)
def figure_needed(t): return bool(FIGREF.search(DRAWASK.sub(' ', t)))
def number_glyph_top(pg, H, line):
    """Top and bottom of the first digit at the start of an extracted line, from the glyph boxes (None if not found).
    A line the PDF ran together with the rows below it is tall; its first digit still shows where the problem starts."""
    tp = pg.get_textpage(); x0, y0, y1 = line[0], line[1], line[3]; best = None
    for i in range(tp.count_chars()):
        l, b, r, t = tp.get_charbox(i)
        if r <= l or abs(l - x0) > 4 or not (y0 - 1 <= H - t <= y1): continue
        ch = tp.get_text_range(i, 1)
        if ch and (ch.isdigit() or '০' <= ch <= '৯') and (best is None or H - t < best[0]): best = (H - t, H - b)
    tp.close(); return best

def rule_above(pg, H, y, reach=14):
    """y of the lowest table rule (one unbroken stroke over a third of the page width) within `reach` pt above y, or None."""
    y0 = max(0, y - reach)
    im = pg.render(scale=SCALE, crop=(0, H - (y + 1), 0, y0)).to_pil().convert('L')
    w, h = im.size; px = im.tobytes(); hit = None
    for r in range(h):
        best = run = 0
        for v in px[r * w:(r + 1) * w]:
            run = run + 1 if v < 200 else 0; best = max(best, run)
        if best > 0.35 * w: hit = r
    return None if hit is None else y0 + hit / SCALE

def letters_below(pg, H, start, limit, bottom):
    """Letter glyphs of a problem (from its start down to the next number at `limit`) that lie below the cut."""
    tp = pg.get_textpage(); n = 0
    for i in range(tp.count_chars()):
        l, b, r, t = tp.get_charbox(i)
        if r <= l or H - t < start - 1 or (2 * H - t - b) / 2 >= limit - 2 or H - b <= bottom + 3: continue
        ch = tp.get_text_range(i, 1)
        if ch and ch.isalpha(): n += 1
    tp.close(); return n

def has_drawing(pg, H, top, end):
    for ob in pg.get_objects(max_depth=4):
        if ob.type not in (2, 3): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
        except Exception: continue
        if H - t >= top - 4 and H - b <= end + 4 and (r - l) > 25 and (t - b) > 18: return True
    return False

def fig_boxes(pg, H, top, end):
    """[(x0, y0, x1, y1)] (top-origin) of drawings that lie wholly between top and end and are figure-sized (as
    has_drawing), not full-page scan images."""
    out = []
    for ob in pg.get_objects(max_depth=4):
        if ob.type not in (2, 3): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
        except Exception: continue
        if H - t >= top - 4 and H - b <= end + 4 and (r - l) > 25 and (t - b) > 18 and (t - b) < H * 0.8: out.append((l, H - t, r, H - b))
    return out

def drawing_across(pg, H, top, bot, x0=None, x1=None):
    """A drawing (path or image, larger than a rule's speck) that lies partly inside top..bot and partly outside: a
    figure the picture's edge cuts through. Thin rules (under 3 pt tall) and full-page scan images are not figures."""
    for ob in pg.get_objects(max_depth=4):
        if ob.type not in (2, 3): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
        except Exception: continue
        y0, y1 = H - t, H - b
        if (t - b) < 3 or (r - l) < 8 or (y1 - y0) > H * 0.8: continue
        if (y0 < top - 2 < y1 - 2 and y1 > top + 2) or (y0 + 2 < bot + 2 < y1 and y0 < bot - 2): return True
    return False

def figure_cut_ink(pg, box):
    """A figure the picture's top or bottom edge cuts through, confirmed by ink: a drawing (not a rule, not a page-wide
    or half-page-tall object, not touching the page's edges) that reaches 8 pt past the edge on both sides, with ink in
    the strips just inside and just outside the edge over its width. Straight lines that run on through the edge (table
    frames, a figure's vertical side alone) are left out. This finds both a figure of this problem cut in half and the
    top or foot of the next or previous problem's figure inside the picture (BdPhO 2018 Set 2 A P01, 2025 Set 4 D P02,
    BdMO 2017 Regional Primary P09; owner's audit, 2026-12-15)."""
    W, H = pg.get_size()
    bx0, top, bx1, bot = box
    im = None
    for ob in pg.get_objects(max_depth=4):
        if ob.type not in (2, 3): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
        except Exception: continue
        y0, y1 = H - t, H - b
        if (t - b) < 3 or (r - l) < 8 or (y1 - y0) > H * 0.5 or (r - l) > W * 0.6: continue
        if r < bx0 + 2 or l > bx1 - 2 or l < 5 or r > W - 5 or y1 > H - 5 or y0 < 5: continue
        # a raster image mostly inside the picture whose ink goes on past an edge, by any amount: its foot or head is
        # cut (BdMO 2024 Regional Primary P04: the labels "A" and "C" under the triangle, cut 3 pt above the row rule)
        if ob.type == 3 and (y1 - y0) > 20 and (r - l) <= W * 0.6:
            for e, a, c in ((bot, bot + 1, min(y1, bot + 8)), (top, max(y0, top - 8), top - 1)):
                _in = min(y1, bot) - max(y0, top)
                if c - a < 1.5 or _in < (y1 - y0) * 0.5: continue
                if im is None: im = pg.render(scale=2.0).to_pil().convert('L')
                xa, xb = int(max(l, bx0) * 2) + 1, int(min(r, bx1) * 2) - 1
                if xb - xa < 4: continue
                # the first 1.5 pt past the edge (3 pixel rows), leaving out a rule across the image (a table's row line
                # under it): ink there runs straight across the edge
                ys = range(0, 3) if e == bot else range(int(c * 2) - int(a * 2) - 3, int(c * 2) - int(a * 2))
                px = im.crop((xa, int(a * 2), xb, int(c * 2))).load(); _w = xb - xa
                rows = [y for y in ys if 0 <= y < int(c * 2) - int(a * 2) and sum(1 for x in range(_w) if px[x, y] < 140) < _w * 0.5]
                if sum(1 for x in range(_w) if any(px[x, y] < 140 for y in rows)) >= 5: return True
        for e in (top, bot):
            if not (y0 < e - 8 and y1 > e + 8): continue
            if im is None: im = pg.render(scale=2.0).to_pil().convert('L')
            xa, xb = int(max(l, bx0) * 2) + 1, int(min(r, bx1) * 2) - 1
            if xb - xa < 4: continue
            def cols(a, c):
                px = im.crop((xa, int(a * 2), xb, int(c * 2))).load(); h = int(c * 2) - int(a * 2)
                out = {}
                for x in range(xb - xa):
                    n = sum(1 for y in range(h) if px[x, y] < 140)
                    if n: out[x] = n
                return out, h
            ci, hi = cols(*((e - 7, e - 1) if e == bot else (e + 1, e + 7)))
            co, ho = cols(*((e + 1, e + 7) if e == bot else (e - 7, e - 1)))
            through = {x for x in co if co[x] >= ho - 1 and ci.get(x, 0) >= hi - 1}
            near = lambda x: x in through or x - 1 in through or x + 1 in through
            _i, _o = sum(1 for x in ci if not near(x)), sum(1 for x in co if not near(x))
            # a raster image with 25 pt or more on each side of the edge is never a table frame: its straight lines
            # through the edge count too (a tile grid, BdMO 2013 National Primary P06); a thinner sliver (a frame line
            # of the next cell) or a blank margin past the edge with no ink there does not
            if ob.type == 3 and min(e - y0, y1 - e) >= 25: _i, _o = max(_i, len(ci)), max(_o, len(co))
            if _i >= 3 and _o >= 3: return True
    return False

def fit_figures(pg, box, lines, own):
    """A box whose top or bottom edge cuts a figure, moved to fit it: a figure mostly outside the box (a neighbour's)
    is left out by moving the edge past it, provided none of this problem's own lines (own) is lost; a figure mostly
    inside (this problem's own) is taken in whole, provided no other text line comes in with it (only its own labels,
    inside its bounds). Returns the new (top, bottom), or None when no such move gives a box that figure_cut_ink
    passes (2026-12-15: rejected problems with a cut figure or a neighbour's figure inside)."""
    W, H = pg.get_size()
    bx0, top, bx1, bot = box
    objs = []
    for ob in pg.get_objects(max_depth=4):
        if ob.type not in (2, 3): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
        except Exception: continue
        if (t - b) < 3 or (r - l) < 8 or (t - b) > H * 0.5 or (r - l) > W * 0.6 or r < bx0 + 2 or l > bx1 - 2: continue
        objs.append((l, H - t, r, H - b))
    o_top = min((l[1] for l in own), default=None); o_bot = max((l[3] for l in own), default=None)
    def foreign(a, c, f):
        # a text line between a and c (top-origin) in the box's width, not inside figure f's bounds
        return any(l[3] > a + 1 and l[1] < c - 1 and l[2] > bx0 and l[0] < bx1 and re.search(r'\w', l[4])
                   and not (l[0] >= f[0] - 4 and l[2] <= f[2] + 4 and l[1] >= f[1] - 4 and l[3] <= f[3] + 4) for l in lines)
    for _ in range(4):
        if not figure_cut_ink(pg, [bx0, top, bx1, bot]): return top, bot
        moved = False
        for f in sorted(objs, key=lambda f: -(f[3] - f[1])):
            l, y0, r, y1 = f
            if y0 < top - 1 < y1 - 1:                        # across the top edge
                out_part, in_part = top - y0, y1 - top
                if out_part >= in_part and (o_top is None or y1 + 1.5 <= o_top): top = y1 + 1.5; moved = True; break
                if in_part > out_part and not foreign(y0 - 3, top, f): top = y0 - 3; moved = True; break
            if y0 + 1 < bot < y1 + 1:                        # across the bottom edge
                out_part, in_part = y1 - bot, bot - y0
                if out_part >= in_part and (o_bot is None or y0 - 1.5 >= o_bot): bot = y0 - 1.5; moved = True; break
                if in_part > out_part and not foreign(bot, y1 + 3, f): bot = y1 + 3; moved = True; break
        if not moved: return None
    return (top, bot) if not figure_cut_ink(pg, [bx0, top, bx1, bot]) else None

def fit_lines(pg, box, lines, start, limit):
    """A box whose top or bottom edge slices a text line (1.5 pt or more on both sides), moved to fit it: this
    problem's own line (at or below its number's line, above the next problem's start: start, limit) or a label of a
    figure mostly inside the box is taken in whole; a neighbour's line is left out, if nothing of this problem is lost.
    No other text may come in with it. Returns the new (top, bottom); unchanged when nothing is sliced, None when it
    can't be fitted (2026-12-15: rejected crops with "ink at top edge", a last line cut off)."""
    W, H = pg.get_size()
    bx0, top, bx1, bot = box
    figs = []
    for ob in pg.get_objects(max_depth=4):
        if ob.type not in (2, 3): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
        except Exception: continue
        if (t - b) > 12 and (r - l) > 12 and (t - b) < H * 0.5 and (r - l) < W * 0.6: figs.append((l - 15, H - t - 15, r + 15, H - b + 15))
    inb = [l for l in lines if l[2] > bx0 + 2 and l[0] < bx1 - 2 and re.search(r'\w', l[4]) and l[3] - l[1] < 30]
    def label(l):
        return len(l[4].strip()) <= 8 and any(f[0] <= l[0] and l[2] <= f[2] and f[1] <= l[1] and l[3] <= f[3] and
                                              min(f[3], bot) - max(f[1], top) > (f[3] - f[1]) * 0.5 for f in figs)
    for _ in range(4):
        cut_t = [l for l in inb if l[1] < top - 1.5 and l[3] > top + 1.5]
        cut_b = [l for l in inb if l[1] < bot - 1.5 and l[3] > bot + 1.5]
        if not cut_t and not cut_b: return top, bot
        if cut_t:
            l = min(cut_t, key=lambda l: l[1])
            if (l[1] >= start - 3 or label(l)) and not any(o[3] > l[1] - 2 + 1 and o[1] < top - 1 and o not in cut_t for o in inb): top = l[1] - 2
            elif max(o[3] for o in cut_t) + 1 <= start: top = max(o[3] for o in cut_t) + 1
            else: return None
        if cut_b:
            l = max(cut_b, key=lambda l: l[3])
            if ((l[1] + l[3]) / 2 < limit - 2 or label(l)) and not any(o[1] < l[3] + 2 - 1 and o[3] > bot + 1 and o not in cut_b for o in inb): bot = l[3] + 2
            else: return None
    return None

def column_ink(pg, xa, xb, ya, yb):
    """Ink inside the region (top-origin), leaving out rule lines: pixel columns or rows dark along most of the region."""
    W, H = pg.get_size()
    if xb - xa < 4 or yb - ya < 4: return False
    im = pg.render(scale=2.0, crop=(xa, H - yb, W - xb, ya)).to_pil().convert('L')
    w, h = im.size; px = im.load()
    dark = [[px[x, y] < 140 for x in range(w)] for y in range(h)]
    rows = {y for y in range(h) if sum(dark[y]) > w * 0.6}
    cols = {x for x in range(w) if sum(dark[y][x] for y in range(h)) > h * 0.6}
    near = lambda x: x in cols or x - 1 in cols or x + 1 in cols or x - 2 in cols or x + 2 in cols
    n = sum(1 for y in range(h) if y not in rows and y - 1 not in rows and y + 1 not in rows for x in range(w) if dark[y][x] and not near(x))
    return n > 12

MONTHS = re.compile(r'(?i)\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b')
def is_footer(l, H, lines=None):
    """A lone page number, or a low line that carries a year and is set apart by position (date and venue)."""
    if l[1] < H * 0.86: return False
    # the 2006 divisional papers' footer in the old Bijoy font: "3 †dªe“qvwi, 2006| e¸ov wRjv ¯‹zj, e¸ov| 7" (day, month,
    # year, venue, then "| page number"): its words are font gibberish, so the tests below can't read it (2026-12-15)
    if l[1] > H * 0.92 and re.match(r'^\s*\d{1,2}\s', l[4]) and re.search(r'(?<!\d)(19|20)\d\d(?!\d)', l[4]) and re.search(r'\|\s*\d{1,3}\s*$', l[4]): return True
    # not footers (2026-12-14, held-back crops a reviewer rejected as cut off): a question ("... the 2019th letter?"),
    # a sentence of English words with no month name, and a number standing level with a line of text (the
    # denominator of N/24 extracted as its own line) all belong to the problem
    if re.search(r'\?\s*$', l[4]): return False
    # maths is never a footer: "g(k) = gcd(k, 2026)" holds a year, "√x + y = 7" ends in a number (BdMO 2026 Sylhet
    # Higher Secondary and Junior P05, their last lines dropped as footers; 2026-12-15)
    if re.search(r'[=+<>≤≥√∑]', l[4]): return False
    if len(re.findall(r'[A-Za-z]{2,}', l[4])) >= 5 and not MONTHS.search(l[4]): return False
    if len(re.findall(r'[A-Za-z]{2,}', l[4])) >= 9: return False      # a date and venue line is shorter than a sentence
    if lines is not None and any(o is not l and o[1] < l[3] - 1 and o[3] > l[1] + 1 and len(re.findall(r'[^\W\d_]', o[4])) >= 3
                                 and not re.search(r'(?<![0-9০-৯])(20[0-2][0-9]|২০[০-২][০-৯])(?![0-9০-৯])', o[4]) for o in lines): return False
    # a footer is the last text on its page: an English sentence below (the problem's English half under a Bangla line
    # that holds "2026") means this line is the problem's own
    if lines is not None and any(o[1] > l[3] - 1 and len(re.findall(r'[A-Za-z]{2,}', o[4])) >= 4 and not MONTHS.search(o[4])
                                 and not re.search(r'(?<![0-9০-৯])(20[0-2][0-9]|২০[০-২][০-৯])(?![0-9০-৯])', o[4]) for o in lines): return False
    # not footers (2026-12-14, BdMO 2006 divisional P09, whose last line was dropped as one):
    # a line of separate small digits ("2 2 2") is a row of superscripts extracted on their own, not a page number;
    # a line holding six digits in a row ("200520042003 - ...") is a number, not a date
    if re.fullmatch(r'\s*([0-9০-৯]\s+){2,}[0-9০-৯]\s*', l[4]): return False
    # date and venue in an unreadable font, then the page number. Not when a line of words follows: a problem's last
    # line can end in a number too ("... চকলেট গুলো 6", 2013 Mymensingh Junior P06, the footer right under it, 2026-12-15)
    if (l[1] > H * 0.88 and not re.search(r'[A-Za-z]{3}', l[4]) and re.search(r'\s[0-9]{1,2}\s*$', l[4]) and not re.search(r'[0-9]{6}', l[4])
            and len(re.findall(r'[^\W\d_]', l[4])) >= 4
            and not (lines is not None and any(o[1] > l[3] - 1 and len(re.findall(r'[^\W\d_]', o[4])) >= 3 for o in lines))): return True
    # a year must stand alone: "200520042003" holds "2005"
    return bool(re.fullmatch(r'[\s\-/.|0-9০-৯]{1,8}', l[4]) or re.search(r'(?<![0-9০-৯])(20[0-2][0-9]|২০[০-২][০-৯])(?![0-9০-৯])', l[4]) and l[1] > H * 0.88)

head_cache = {}
def top_repeats(pdf):
    """Texts of lines in the top 35% of a page that recur in the top 35% of another page: the paper's title, logos'
    captions, instructions and table header, repeated on every page or every category's first page."""
    if pdf not in head_cache:
        seen = Counter()
        for q in range(1, len(doc(pdf)) + 1):
            ls, (w, h) = lines_of(pdf, q)
            seen.update({re.sub(r'\s+', '', l[4]) for l in ls if l[1] < h * 0.35 and l[4].strip()})
        head_cache[pdf] = {t for t, c in seen.items() if c >= 2}
    return head_cache[pdf]

LEAD_SKIP = re.compile(r'^\s*(Answer|ANSWER|উত্তর)\s*[:ঃ]?\s*$|^\s*(নং|নং\.|ক্রম)\s+(সমস্যা|প্রশ্ন)')
NEW_PART = re.compile(r'Category|ক্যাটাগরি|শ্রেণি|Class\s*[:(]|^\s*সম(য়|য়)\s*[:ঃ]|^\s*Time\s*:', re.I)   # a new paper's heading block
MARKS_END = re.compile(r'\(\s*[\d০-৯]+\s*(marks?|মার্ক|নম্বর)\s*\)\s*$', re.I)
SUBPART = re.compile(r'^\s*\(?([b-h]|ii|iii|iv|v|vi)\)\s')
def lead_lines(pdf, page, H2, nl, until=None):
    """Lines at the top of a page that come before its first problem number (at y `until`) and belong to no new
    section: a problem carried over from the page before. Boilerplate is skipped; a section heading ends the search,
    unless a sub-part ("b) ...") follows it (BdPhO prints "Part B" for part (b) of one problem).
    A drawing below the page header and above the first number counts too: a figure carried over."""
    reps = top_repeats(pdf); out = []; hdr = H2 * 0.04; stop = H2 * 0.93 if until is None else until
    ls = [l for l in sorted(nl, key=lambda l: l[1]) if hdr < l[1] < min(H2 * 0.93, stop - 4) and not re.fullmatch(r'[\d\s\-/.|০-৯]+', l[4])]
    # a table header repeated from the page before (it may sit lower there, under the title block)
    prevt = {re.sub(r'\s+', '', q[4]) for q in lines_of(pdf, page - 1)[0]} if page > 1 else set()
    for i, l in enumerate(ls):
        nt = re.sub(r'\s+', '', l[4])
        if l[1] < H2 * 0.35 and (nt in reps or (len(nt) >= 4 and nt in prevt)): hdr = max(hdr, l[3]); continue
        if LEAD_SKIP.search(l[4]): continue
        if HEAD.search(l[4]) or (NEW_PART.search(l[4]) and l[1] < H2 * 0.35):
            if i + 1 < len(ls) and SUBPART.match(ls[i + 1][4]): out.append(l); continue
            stop = min(stop, l[1]); break
        out.append(l)
    if not out and stop - hdr > 30:
        for bx in drawings(pdf, page):
            if bx not in repeated_drawings(pdf) and bx[1] >= max(hdr, H2 * 0.13) and bx[3] <= stop: out.append((0, bx[1], 0, bx[1], '[figure]')); break
    return out

draw_cache = {}
def drawings(pdf, page):
    """Boxes (left, top, right, bottom in pt, top-origin, rounded) of the drawings and images on a page."""
    k = (pdf, page)
    if k not in draw_cache:
        pg = doc(pdf)[page - 1]; H = pg.get_size()[1]; out = set()
        for ob in pg.get_objects(max_depth=4):
            if ob.type not in (2, 3): continue
            try: l, b, r, t = ob.get_pos() if hasattr(ob, 'get_pos') else ob.get_bounds()
            except Exception: continue
            if (r - l) > 25 and (t - b) > 18: out.add((round(l / 4) * 4, round((H - t) / 4) * 4, round(r / 4) * 4, round((H - b) / 4) * 4))
        draw_cache[k] = out
    return draw_cache[k]

rep_draw_cache = {}
def repeated_drawings(pdf):
    """Drawings found in the same place on two or more pages: logos, frames, page borders."""
    if pdf not in rep_draw_cache:
        c = Counter(bx for q in range(1, len(doc(pdf)) + 1) for bx in drawings(pdf, q))
        rep_draw_cache[pdf] = {bx for bx, n in c.items() if n >= 2}
    return rep_draw_cache[pdf]

def rule_cols(g, frac=0.85):
    """Columns dark (<170) in at least `frac` of a strip's rows: a table's vertical rules, widened by 2 px each side."""
    w, h = g.size; px = g.tobytes(); cols = set()
    if h < 6: return cols
    for x in range(w):
        if sum(1 for y in range(h) if px[y * w + x] < 170) >= frac * h: cols.update(range(x - 2, x + 3))
    return cols

def dark_in_row(g, y, skip=()):
    w = g.size[0]; row = g.tobytes()[y * w:(y + 1) * w]
    return sum(1 for x, v in enumerate(row) if v < 170 and x not in skip)

def cut_at_bottom(im):
    """Glyphs cut by the picture's bottom edge: four or more short dark runs along one of its last three rows."""
    g = im.convert('L'); w, h = g.size; px = g.load()
    # a table's vertical rules cross every row: columns dark down most of the picture's lower half are not glyphs
    cols = {x for x in range(w) if sum(1 for y in range(h // 2, h) if px[x, y] < 130) > (h - h // 2) * 0.7}
    for y in (h - 1, h - 2, h - 3):
        if y < 0: break
        runs, n = [], 0
        for x in range(w):
            if px[x, y] < 130 and x not in cols: n += 1
            elif n: runs.append(n); n = 0
        if n: runs.append(n)
        if any(r > 0.6 * w for r in runs): return False
        if sum(1 for r in runs if 2 <= r <= 8) >= 4: return True
    return False

def blank_rows(g, a=0, b=None, rules=False, limit=8):
    """Rows of a greyscale image with at most 8 dark pixels: blank apart from thin vertical rules (boxed papers).
    rules=True ignores the columns of a table's vertical rules altogether (they run through every row of a table)."""
    w, h = g.size; b = h if b is None else min(b, h); out = []
    skip = rule_cols(g) if rules else ()
    for y in range(max(0, a), b):
        if (dark_in_row(g, y, skip) if rules else sum(g.crop((0, y, w, y + 1)).histogram()[:170])) <= limit: out.append(y)
    return out


table_cache = {}
def table_rows(pdf, page):
    """A ruled table on the page, from its drawn lines: rows between consecutive horizontal rules (pt) and the
    number column (left x, right x in pt) when the first column is narrow. None if there is no such table.
    Used when a paper's numbers can't be read as text (old fonts): the problem's row is found by its English words."""
    k = (pdf, page)
    if k in table_cache: return table_cache[k]
    out = None
    d = doc(pdf)
    if 1 <= page <= len(d):
        g = d[page - 1].render(scale=SCALE).to_pil().convert('L'); w, h = g.size
        def longest_run(y):
            best = run = 0
            for v in g.crop((0, y, w, y + 1)).tobytes():
                run = run + 1 if v < 200 else 0; best = max(best, run)
            return best
        # a rule is one unbroken dark stroke; a Bangla line's headline (matra) is dark across words but breaks between them
        ys = [y for y in range(h) if sum(g.crop((0, y, w, y + 1)).histogram()[:200]) > 0.4 * w and longest_run(y) > 0.4 * w]   # some rules are grey
        rules = []
        for y in ys:
            if rules and y - rules[-1][-1] <= 2: rules[-1].append(y)
            else: rules.append([y])
        rules = [(r[0] + r[-1]) / 2 for r in rules]
        if len(rules) >= 3:
            band = g.crop((0, int(rules[0]), w, int(rules[-1]) + 1)); bw, bh = band.size; px = band.tobytes()
            xs = []
            for x in range(bw):
                if sum(1 for y in range(0, bh, 2) if px[y * bw + x] < 150) >= 0.85 * (bh / 2):
                    if xs and x - xs[-1][-1] <= 2: xs[-1].append(x)
                    else: xs.append([x])
            xs = [(c[0] + c[-1]) / 2 for c in xs]
            if len(xs) >= 3 and (xs[1] - xs[0]) / SCALE < 60:
                rows = [(a / SCALE, b / SCALE) for a, b in zip(rules, rules[1:]) if (b - a) / SCALE > 10]
                cell = lambda r: sum(g.crop((int(xs[0] + 4), int(r[0] * SCALE + 4), int(xs[1] - 4), int(r[1] * SCALE - 4))).histogram()[:150])
                out = {'rows': rows, 'numbered': [cell(r) > 12 for r in rows], 'numcol': (xs[0] / SCALE, xs[1] / SCALE)}
    table_cache[k] = out
    return out

ANSWER_HEAD = re.compile(r'^\s*(উ\S{0,4}র|Answer|Ans\.?|DËi)\s*$', re.I)   # DËi: উত্তর in a Bijoy font
anscol_cache = {}
def answer_column_x(lines, W):
    """x of an answer-column heading ("উত্তর" or "Answer") on the right of the page, or None."""
    xs = [l[0] for l in lines if l[0] > W * 0.55 and len(l[4]) <= 10 and ANSWER_HEAD.match(l[4])]
    # a table heading read as one line, "নং সমস্যা উত্তর" (the 2008 divisional papers): its last word heads the column;
    # its x is not known, so the line's right end stands for it
    xs += [l[2] - 30 for l in lines if l[2] > W * 0.6 and len(l[4]) <= 40 and re.match(r'^\s*(নং|No\.?|bs)\s', l[4])
           and ANSWER_HEAD.match(l[4].split()[-1])]
    return min(xs) if xs else None

def content_end(lines, H, after_y):
    ys = [l[3] for l in lines if l[1] >= after_y - 1 and l[1] < H * 0.93 and not re.fullmatch(r'[\d\s\-/.|]+', l[4])]
    return max(ys) if ys else None

ANS = re.compile(r'(?i)\b(ans|answer|correct answer)\s*[:.=\-]+\s*\(?([a-e]|[1-5])\b')
HEAD = re.compile(r'^\s*(Part|Section|Group)\s*[-:]?\s*([A-H]|[0-9]{1,2}|I{1,3}|IV|V)\b|\b(Long|Short)\s+(MCQ\s+)?Questions?\b|^\s*Problem\s*:', re.I)
MARKUP = re.compile(r'\\[A-Za-z]{2,}|\$\$|\[(?:math|tex)\]', re.I)      # forum transcriptions (\BAD, $$); not the cent sign, old fonts use it
ROWNO = re.compile(r'^\s*([\u09e6-\u09ef]{1,2})(?:\s|[.)\u0964]|$)')   # a table row's bare Bangla number (a bare ASCII digit is usually a denominator)
# solution copies that print a marking key such as "(Ans) (MEDIUM, EM)" (BdPhO 2018 regional sets; found by tag check 01)
BNCH = re.compile('(?:[ঀ-৿][^ঀ-৿]{0,2}){3}')   # Unicode Bangla text (some files put marks between letters)
SOLN = re.compile(r'\(Ans\)|\((?:EASY|MEDIUM|HARD)\s*[,)]')
ans_cache = {}
# a line that is only a printed answer, "Ans : (c)", "Answer: 4 kg" (BdPhO 2021-23 selection and regional papers)
TICK = re.compile('[\u2713\u2714\u2705\u2611\u2612\u2717\u2718\u274c\u274e]')
ANSLINE = re.compile(r'(?i)^\s*(ans|answer|correct answer)\s*[:.=\-]')
def ans_lines_only(pdf, page):
    """True if every answer the page prints is a short line of its own starting "Ans"/"Answer" (no "(Ans)" marks,
    no answer inside a sentence): then a problem can be cut ending above its answer line (added 2026-12-15)."""
    lines, _ = lines_of(pdf, page)
    return all(ANSLINE.match(l[4]) and len(l[4].strip()) <= 40 for l in lines if ANS.search(l[4]) or SOLN.search(l[4]))

def has_answers(pdf, page=None):
    """Does this page print an answer ("Ans: C", a marking key)? Then none of its problems gets a picture.
    Checked per page since 2026-12-14 (handover plan, step 2): the BdPhO 2021-23 files print "Ans:" under some
    problems only, so their pages without any answer are eligible again. page=None asks about the whole file."""
    if pdf not in ans_cache:
        d = doc(pdf); ans_cache[pdf] = set()
        for i in range(len(d)):
            tp = d[i].get_textpage(); t = tp.get_text_range(); tp.close()
            if any(ANS.search(ln) or SOLN.search(ln) for ln in t.splitlines()): ans_cache[pdf].add(i + 1)
    return bool(ans_cache[pdf]) if page is None else page in ans_cache[pdf]

def coloured_text(page, H, top, end):
    """Number of clearly coloured characters inside the cut: how these files mark the right option."""
    import ctypes
    tp = page.get_textpage(); n = 0; R, G, B, A_ = (ctypes.c_uint() for _ in range(4))
    for i in range(tp.count_chars()):
        l, b, r, t = tp.get_charbox(i)
        if r <= l or not (top - 2 <= H - t and H - b <= end + 2): continue
        if pdfium.raw.FPDFText_GetFillColor(tp.raw, i, R, G, B, A_) and max(R.value, G.value, B.value) - min(R.value, G.value, B.value) > 70: n += 1
    tp.close(); return n

OPTION = re.compile(r'(^|\s)\(?[A-Ea-e]\)|\([A-E]\)')
def blue_stem_only(page, H, top, end, lines):
    """True if every coloured character inside the cut is blue and none is on an option line. The 2006 divisional
    papers print numbers and maths in blue throughout the question; a marked answer is a coloured option
    (red, green or highlighted), so any colour on an option line, or any colour but blue, still counts."""
    import ctypes
    tp = page.get_textpage(); R, G, B, A_ = (ctypes.c_uint() for _ in range(4)); ok = True; seen = 0
    opt = [(l[1], l[3]) for l in lines if top - 1 <= l[1] and l[3] <= end + 1 and OPTION.search(l[4])]
    for i in range(tp.count_chars()):
        l, b, r, t = tp.get_charbox(i)
        if r <= l or not (top - 2 <= H - t and H - b <= end + 2): continue
        if not pdfium.raw.FPDFText_GetFillColor(tp.raw, i, R, G, B, A_): continue
        rv, gv, bv = R.value, G.value, B.value
        if max(rv, gv, bv) - min(rv, gv, bv) <= 70: continue
        seen += 1; ym = H - (t + b) / 2
        if not (bv - max(rv, gv) > 60) or any(y0 - 1 <= ym <= y1 + 1 for y0, y1 in opt): ok = False; break
    tp.close(); return ok and seen > 0

# page finder (since 2026-12-05): a problem whose page is unknown is looked for by its printed number. The page must lie
# between the pages of the problems listed before and after it in the same file (the archive keeps the paper's order),
# and inside that window the number must stand on exactly one page; otherwise the problem keeps no page.
guessed = {}
between = {}      # pages taken from both neighbours (subset of guessed)
# a file holding several categories (Primary, Junior, ...) numbers each from 1, so a number stands on several pages. Each
# category starts on a page whose heading names it ("Category – Junior", or its class range "(৬ষ্ঠ-৮ম শ্রেণী)", whose
# digits extract well even where the Bangla words do not); later pages belong to it until the next heading, or until the
# numbering goes back on a page without one, or a page has no text (a heading that could not be read: no category).
_HEAD = re.compile(r'Category|Registration|^\S{0,4}ক\S{0,4}টা\S{0,2}গ|^ক্ািাগ')
def page_category(lines, H):
    for l in lines:
        # the Bangla heading sits lower on some 2011 pages (Barishal p6: 39% down); the English one stays in the top 30%
        if l[1] > H * 0.5: break
        s = l[4]
        if not _HEAD.search(s): continue
        m = re.search(r'Category\s*[–-]\s*(Higher|Secondary|Junior|Primary)', s)
        if m and l[1] <= H * 0.3: return {'Higher': 'HigherSecondary'}.get(m.group(1), m.group(1))
        # "একাদশ" also comes out as "এক্াদশ" (2011 files)
        m = re.search(r'\(\s*(এক্?াদ|[৩৬৯]|১১)', s)
        if m: return {'৩': 'Primary', '৬': 'Junior', '৯': 'Secondary'}.get(m.group(1), 'HigherSecondary')
    return None
def _sections(pdf, n):
    cats, cur, last, heads, ones = {}, None, 0, {}, set()
    for q in range(1, n + 1):
        ls, (w, h) = lines_of(pdf, q)
        c = page_category(ls, h)
        nums = [m[1] for m in markers(ls, h) if m[1] is not None]
        if c: heads[q] = c
        if 1 in nums and 2 in nums: ones.add(q)      # numbering starts again here (a lone "1" can be maths)
        if c: cur = c
        # a page without text (a scanned page: its heading is lost), or numbering that goes back without a heading
        elif len(ls) < 5 or (nums and min(nums) < last): cur = None
        if nums or len(ls) < 5: last = max(nums, default=0)
        cats[q] = cur
    # pages left without a category between two headings (a false reset, e.g. "১৫ মিনিট" read as problem 15, or a
    # category page whose heading is missing). Headings sit on each category's first page, in the order P, J, S, HS:
    # - next heading is the following category, and no page between starts again at problem 1: the pages are the first's;
    # - next heading skips exactly one category, and exactly one page between starts again at problem 1: the missing
    #   category begins on that page.
    order = ['Primary', 'Junior', 'Secondary', 'HigherSecondary']
    hp = sorted(heads)
    for a, b in zip(hp, hp[1:]):
        gap = [q for q in range(a + 1, b) if cats[q] is None]
        if not gap or heads[a] not in order or heads[b] not in order: continue
        ia, ib = order.index(heads[a]), order.index(heads[b])
        r = [q for q in range(a + 1, b) if q in ones]
        if ib == ia + 1 and not r:
            for q in gap: cats[q] = heads[a]
        elif ib == ia + 2 and len(r) == 1 and all(cats[q] in (None, heads[a]) for q in range(a + 1, b)):
            for q in range(a + 1, b): cats[q] = heads[a] if q < r[0] else order[ia + 1]
    # each category's first page carries the English "Registration No" field. Exactly four such pages, the first on
    # page 1: they begin Primary, Junior, Secondary and Higher Secondary in that order, the order of every all-category
    # file whose headings can be read. Used when headings are unreadable (the 2012 papers' Bangla font), or some are
    # missing (2011 Comilla's Secondary page has none), and only if every heading that can be read agrees.
    starts = [q for q in range(1, n + 1) if any('Registration' in l[4] for l in lines_of(pdf, q)[0] if l[1] < lines_of(pdf, q)[1][1] * 0.55)]
    if len(starts) == 4 and starts[0] == 1:
        order = ['Primary', 'Junior', 'Secondary', 'HigherSecondary']
        reg = {q: order[sum(1 for s0 in starts if s0 <= q) - 1] for q in range(1, n + 1)}
        heads = {q: page_category(lines_of(pdf, q)[0], lines_of(pdf, q)[1][1]) for q in range(1, n + 1)}
        if all(reg[q] == c for q, c in heads.items() if c): return reg
    if len({c for c in cats.values() if c}) >= 2: return cats
    return {}
def _marker_pages(pdf):
    out = {}
    try: n = len(doc(pdf))
    except Exception: return out, 0
    for q in range(1, n + 1):
        ls, (w, h) = lines_of(pdf, q)
        for m in markers(ls, h):
            if m[1] is not None: out.setdefault(m[1], set()).add(q)
    return out, n
_need = {pdf for pid, pdf, pg, no in cand_rows if not pg}
for pdf in _need:
    mp, npages = _marker_pages(pdf)
    if not npages: continue
    # pages must not go down along the archive's order of the file. Of all such page choices, the best ones place the
    # most problems (a known page weighs far more than a found one). A problem gets a page only when every best choice
    # gives it that same page; a page that would push its neighbours out of order is never taken.
    rows = rows_by_file[pdf]; n = len(rows); P = npages + 1
    cands = [({r[2]} if r[2] else (set(mp.get(r[1], ())) if r[1] is not None else set())) for r in rows]
    secs = _sections(pdf, npages)
    if secs:
        for i, r in enumerate(rows):
            if not r[2] and cat_of.get(r[0]) in secs.values():
                cands[i] = {q for q in cands[i] if secs.get(q) == cat_of[r[0]]}
                if not cands[i]:
                    # the number is not readable on any page: look for the problem's English words on its category's pages
                    ph = phrases(texts.get(r[0], ''))
                    if ph: cands[i] = {q for q in secs if secs[q] == cat_of[r[0]] and any(p_ in letters(' '.join(l[4] for l in lines_of(pdf, q)[0])) for p_ in ph)}
    w = [1000 if r[2] else 1 for r in rows]
    NEG = -10 ** 9
    f = [[NEG] * P for _ in range(n)]; M = [0] * P
    for i in range(n):
        pm = 0; pref = [0] * P
        for q in range(P): pm = max(pm, M[q]); pref[q] = pm
        for q in cands[i]:
            if 1 <= q < P: f[i][q] = w[i] + pref[q]
        for q in cands[i]:
            if 1 <= q < P: M[q] = max(M[q], f[i][q])
    b = [[NEG] * P for _ in range(n)]; M = [0] * P
    for i in range(n - 1, -1, -1):
        sm = 0; suf = [0] * P
        for q in range(P - 1, -1, -1): sm = max(sm, M[q]); suf[q] = sm
        for q in cands[i]:
            if 1 <= q < P: b[i][q] = w[i] + suf[q]
        for q in cands[i]:
            if 1 <= q < P: M[q] = max(M[q], b[i][q])
    T = max((max(r) for r in f), default=0)
    # PF[i][q]: best chain over rows before i ending on a page <= q; SB[i][q]: best over rows after i starting on a page >= q
    PF = [[0] * P for _ in range(n + 1)]
    for i in range(n):
        PF[i + 1] = PF[i][:]
        for q in cands[i]:
            if 1 <= q < P:
                for q2 in range(q, P): PF[i + 1][q2] = max(PF[i + 1][q2], f[i][q])
    SB = [[0] * (P + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        SB[i] = SB[i + 1][:]
        for q in cands[i]:
            if 1 <= q < P:
                for q2 in range(1, q + 1): SB[i][q2] = max(SB[i][q2], b[i][q])
    for i, (pid, no, pg) in enumerate(rows):
        if pg or no is None: continue
        best = [q for q in cands[i] if 1 <= q < P and f[i][q] + b[i][q] - w[i] == T]
        if len(best) != 1: continue
        # placed in some best choice; it must be placed in every one: leaving it out has to cost the best total
        without = max(PF[i][q] + SB[i + 1][q] for q in range(1, P)) if P > 1 else 0
        if without < T:
            rows[i][2] = best[0]; guessed[pid] = best[0]
    # a problem still without a page whose nearest placed neighbours before and after it (in the archive's order of the
    # file) lie on the same page is on that page too (2012 regionals: the number is unreadable junk, the words were not
    # found). The cutter still has to find its own words in a row of that page.
    for i, (pid, no, pg) in enumerate(rows):
        if pg or no is None: continue
        before = next((rows[j][2] for j in range(i - 1, -1, -1) if rows[j][2]), None)
        after = next((rows[j][2] for j in range(i + 1, n) if rows[j][2]), None)
        if before and before == after:
            rows[i][2] = before; guessed[pid] = before; between[pid] = before
for pid, pdf, pg, no in cand_rows:
    page = pg or guessed.get(pid)
    if not page: tally0['page unknown'] += 1; continue
    if pid in between: tally0['page from both neighbours'] += 1
    elif pid in guessed: tally0['page found by number'] += 1
    jobs.append((pid, pdf, page, no))
if limit: jobs = jobs[:limit]
# --only <text>: a trial on the problems whose id contains the text (with --dry); prints how each was cut
only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
if only: jobs = [j for j in jobs if any(o in j[0] for o in only.split(','))]   # several, comma-separated
os.makedirs(OUT, exist_ok=True)
class Tally(Counter):
    """A Counter that also remembers, per problem, the last reason it was counted for."""
    cur = None; ctx = {}
    def __init__(self, *a, **k):
        super().__init__(*a, **k); self.why = {}
    def __setitem__(self, key, val):
        if self.cur is not None and key != 'cropped': self.why[self.cur] = [key, dict(self.ctx)]
        super().__setitem__(key, val)
result, tally = {}, Tally()
# crops kept for review (see `soft` below): build/review/candidates/, listed in build/review/candidates.json
CAND_OUT = os.path.join(DRY_OUT if dry else os.path.join(HERE, 'review'), 'candidates'); os.makedirs(CAND_OUT, exist_ok=True)
candidates = {}
RECUT_OUT = os.path.join(DRY_OUT if dry else os.path.join(HERE, 'review'), 'recuts'); os.makedirs(RECUT_OUT, exist_ok=True)
recuts = {}
# how many problems' archive texts carry each phrase: a paper's instructions box copied into the archive text
# ("... have to be written on the specified ...") is in 25 to 87 of them, generic openers in 28-31; a problem reused
# across regional papers is in at most 19 (2026-12-06). Phrases in 25 or more identify no problem.
from collections import Counter as _Counter
common_ph = _Counter(p for t in texts.values() for p in set(phrases(t)))
_from_prev = set()    # problems cut again from the previous page (see 'table row: starts on an earlier row or page')
for pid, pdf, page, no in jobs:
    tally.cur = pid; tally.ctx = {'pdf': os.path.relpath(pdf, ROOT), 'page': page, 'no': no}
    lines, (W, H) = lines_of(pdf, page)
    _pg_ans = has_answers(pdf, page)
    if _pg_ans and not ans_lines_only(pdf, page): tally['file prints answers'] += 1; continue
    soft = None    # a judgement-style rejection: the crop is still finished and kept for a person to review (see below)
    if len(lines) < 3: tally['no text layer'] += 1; continue
    ms = markers(lines, H)
    mine = [m for m in ms if m[1] == no]
    trow = None; _ol = None; cont = None; ruled_top = False; _merged_pg = False; _ruled_end = None
    # bilingual table rows (BdMO 2021; 2015 regionals' first row under a Bangla heading): the Bangla version sits above
    # the number's line. In a ruled table the problem is then the one row that holds its number (added 2026-12-14)
    _bvrow = None
    if mine and lines[mine[0][2]][3] - lines[mine[0][2]][1] <= 40:
        _ol0 = lines[mine[0][2]]; _own0 = mine[0][0]
        _abv0 = [l for l in lines if l[3] <= _own0 + 1 and l[1] < _own0 - 2 and _own0 - l[3] < 14]
        if _abv0 and not BNCH.search(_ol0[4]) and BNCH.search(max(_abv0, key=lambda l: l[3])[4]) and not any(m[0] < _own0 - 2 and m[0] >= max(_abv0, key=lambda l: l[3])[1] - 1 for m in ms):
            tb = table_rows(pdf, page)
            _rr = [k for k, r in enumerate(tb['rows']) if r[0] - 1 <= _ol0[1] and _ol0[3] <= r[1] + 1] if tb else []
            _why = None
            if len(_rr) != 1: _why = 'Bangla version above the number'
            else:
                k = _rr[0]; r = tb['rows'][k]; c0, c1 = tb['numcol']
                _rt = letters(' '.join(l[4] for l in lines if l[1] >= r[0] - 1 and l[3] <= r[1] + 1))
                _oth = {q for s in siblings.get(pdf, []) if s != pid for q in phrases(texts.get(s, ''))} - set(phrases(texts.get(pid, '')))
                if not tb['numbered'][k] or not (c0 - 2 <= _ol0[0] <= c1): _why = 'Bangla version above the number'
                elif any(m is not mine[0] and r[0] - 1 <= m[0] <= r[1] for m in ms): _why = 'another number inside'
                elif any(q in _rt for q in _oth): _why = 'table row: another problem inside'
                elif k == len(tb['rows']) - 1:
                    tn = table_rows(pdf, page + 1)
                    if tn and tn['rows'] and not tn['numbered'][0]: _why = 'continues on next page'
            if _why: tally[_why] += 1; continue
            _bvrow = r
    if _bvrow:
        trow = _bvrow; top = start = own = _bvrow[0] - 1.0; end = _bvrow[1] + 1.0; nxt = []
        tally.ctx.update(start=round(start, 1), top=round(top, 1), end=round(end, 1), table_row=True, bangla_row=True)
    elif not mine:
        # numbers not readable as text, outside tables: the unreadable number whose text holds this problem's own English
        # words, and no other problem's, is its number
        _ph = phrases(texts.get(pid, '')); _unk = [m for m in ms if m[1] is None]
        if _ph and _unk:
            def _seg(m):
                ny = min([x[0] for x in ms if x[0] > m[0] + 4], default=H)
                return letters(' '.join(l[4] for l in lines if m[0] - 1 <= l[1] < ny - 1))
            _oth = {q for s_ in siblings.get(pdf, []) if s_ != pid for q in phrases(texts.get(s_, ''))} - set(_ph)
            _hit = [m for m in _unk if any(q in _seg(m) for q in _ph)]
            if len(_hit) == 1 and not any(q in _seg(_hit[0]) for q in _oth): mine = _hit; tally.ctx['by_words'] = True
    # the archive can record the page a problem ends on: when its number is not on that page but is the last number on
    # the page before, it starts there and runs onto the recorded page (BdMO 2026 regionals, "Problem 5" at a page foot;
    # 2026-12-15). Cut again from the earlier page, once
    if not _bvrow and not mine and page > 1 and pid not in _from_prev:
        _pl, (_pW, _pH) = lines_of(pdf, page - 1)
        _pm = [m for m in markers(_pl, _pH) if m[1] is not None] if _pl else []
        if _pm and max(_pm)[1] == no:
            _from_prev.add(pid); jobs.append((pid, pdf, page - 1, no)); continue
    if _bvrow: pass      # its row is already set above
    elif not mine:
        # numbers not readable as text: in a ruled table, the problem's row is the one holding its own English words
        tb = table_rows(pdf, page); ph0 = phrases(texts.get(pid, ''))
        if not tb: tally['number not found on page'] += 1; continue
        row_text = lambda r: letters(' '.join(l[4] for l in lines if l[1] >= r[0] - 1 and l[3] <= r[1] + 1))
        hits = [n for n, r in enumerate(tb['rows']) if any(q in row_text(r) for q in ph0)] if ph0 else []
        if not hits:
            # its words are too short to match (2012 regionals): count rows from the problems just before and after it
            # on this page, each found by its own words. Only when the rows between them are exactly as many as the
            # numbers between them, and every one is a numbered row
            _no = {x[0]: x[1] for x in rows_by_file.get(pdf, [])}
            _anc = {}
            for s_ in siblings.get(pdf, []):
                ps_ = phrases(texts.get(s_, ''))
                if s_ == pid or not ps_ or _no.get(s_) is None: continue
                h_ = [k for k, r in enumerate(tb['rows']) if any(q in row_text(r) for q in ps_)]
                if len(h_) == 1: _anc[_no[s_]] = h_[0]
            _pv = max((k for k in _anc if k < no), default=None); _nx = min((k for k in _anc if k > no), default=None)
            if (_pv is not None and _nx is not None and _anc[_nx] - _anc[_pv] == _nx - _pv
                    and all(tb['numbered'][k] for k in range(_anc[_pv], _anc[_nx] + 1))):
                hits = [_anc[_pv] + (no - _pv)]; tally.ctx['row_by_count'] = True
            elif not ph0: tally['number not found on page'] += 1; continue
        if len(hits) != 1: tally['table row: no single row with its words'] += 1; continue
        n = hits[0]; r = tb['rows'][n]
        if not tb['numbered'][n]:
            # its words are in the first row of this page's table, with an empty number cell: the problem starts in
            # the previous page's last row (its number there) and is carried over. Cut it again from that page, where
            # the join onto the next page's carried-over rows does the rest (2011-2019 regionals, 2026-12-15)
            _pl, (_pW, _pH) = lines_of(pdf, page - 1) if page > 1 else ([], (0, 0))
            _pm = [m for m in markers(_pl, _pH) if m[1] is not None] if _pl else []
            # no problem number above the row on this page (the header's "নং" cell reads as numbered), and this
            # problem's number is the previous page's last one
            if (_pm and pid not in _from_prev and not any(m[0] < r[0] for m in ms if m[1] is not None)
                    and max(_pm)[1] == no):
                _from_prev.add(pid); jobs.append((pid, pdf, page - 1, no)); continue
            tally['table row: starts on an earlier row or page'] += 1; continue
        others = {q for s in siblings.get(pdf, []) if s != pid for q in phrases(texts.get(s, ''))} - set(ph0)
        if any(q in row_text(r) for q in others): tally['table row: another problem inside'] += 1; continue
        if n == len(tb['rows']) - 1:
            # the page's last row may carry on: the next page's first row then has an empty number cell
            tn = table_rows(pdf, page + 1)
            if tn and tn['rows'] and not tn['numbered'][0]: tally['continues on next page'] += 1; continue
        # the picture takes the row with its two rules (text sits right under the top rule in these papers)
        trow = r; top = start = own = r[0] - 1.0; end = r[1] + 1.0; nxt = []
        tally.ctx.update(start=round(start, 1), top=round(top, 1), end=round(end, 1), table_row=True)
    else:
        own = mine[0][0]
        _ol = lines[mine[0][2]]
        if _ol[3] - _ol[1] > 40:
            # extraction ran several rows into one line (2022-23 papers), and its top can sit above the number, on the
            # previous problem's last line. The number's own glyph box shows where the problem starts
            _ng = number_glyph_top(doc(pdf)[page - 1], H, _ol)
            tally.ctx['glyph'] = _ng and round(_ng[0], 1)
            if not _ng: tally['own line merged with others'] += 1; continue
            own = _ng[0] - 4          # the glyph box is tight; a text line's top sits a few points above it
            _merged_pg = True
        start = own
        # bilingual rows (BdMO 2021): the Bangla version sits above the number's line, the English beside it.
        # The problem then starts above its number, which this cutter does not handle: fail rather than cut half of it
        _abv = [l for l in lines if l[3] <= own + 1 and l[1] < own - 2 and own - l[3] < 14]
        if _abv and not BNCH.search(_ol[4]) and BNCH.search(max(_abv, key=lambda l: l[3])[4]) and not any(m[0] < own - 2 and m[0] >= max(_abv, key=lambda l: l[3])[1] - 1 for m in ms):
            tally['Bangla version above the number'] += 1; continue
        # a Bangla label with an unreadable number just above "Problem N" (nothing numbered between) is this problem's start
        before = [m for m in ms if m[0] < own - 1]
        if mine[0][1] is not None and before and before[-1][1] is None and own - before[-1][0] < 160: start = before[-1][0]
        if page > 1 and start == own:                       # does the problem already begin on the page before?
            pl, (pw, pH) = lines_of(pdf, page - 1)
            # only when that number is the last on its page: one followed by a later number there ended on that page
            # (files that hold every category: the Junior part's "1." to "4." on the page before; added 2026-12-15)
            _pm = markers(pl, pH)
            if any((m[1] == no or m[1] is None) and m[0] > pH * 0.4 and not any(q[0] > m[0] + 4 and q[1] is not None and q[1] > (m[1] or 0) for q in _pm) for m in _pm):
                tally['starts on previous page'] += 1; continue
        nxt = [m for m in ms if m[0] > own + 4 and (m[1] == no + 1 or m[1] is None) and same_kind(lines, mine[0], m)]
        if not nxt:
            # the very next number, written the same way, may sit a little further off the column than a list item could
            # (2008 Comilla and Faridpur divisional: "6." and "7." 10 pt apart; added 2026-12-15)
            nxt = [m for m in ms if m[0] > own + 4 and m[1] == no + 1 and style(lines[m[2]][4]) == style(lines[mine[0][2]][4]) != 'x'
                   and abs(lines[m[2]][0] - lines[mine[0][2]][0]) <= 16]
        if nxt:
            # up to the next number's line (figures included); text that dips lower may go to its middle, no further
            ny0 = nxt[0][0]; nl_ = lines[nxt[0][2]]; nmid = (nl_[1] + nl_[3]) / 2
            if nl_[3] - nl_[1] > 40:      # the next number's line is merged too: its own glyph marks where this problem ends
                _merged_pg = True
                _g2 = number_glyph_top(doc(pdf)[page - 1], H, nl_)
                if not _g2: tally['own line merged with others'] += 1; continue
                ny0 = _g2[0] - 4; nmid = ny0 + 6
            above = [l[3] for l in lines if l[1] >= start - 1 and l[1] < ny0 - 1]
            end = max(ny0 - 1, min(max(above, default=ny0) + 4, nmid))
            # a table: the next row's top rule, just above its number, is where this problem ends (the next row's text
            # can start a little above its number, so the number's line is no border there)
            _rb = rule_above(doc(pdf)[page - 1], H, ny0 + 2)
            if _rb is not None and _rb > start + 10: end = _rb - 0.5; _ruled_end = _rb
        else:
            later = [m for m in ms if m[0] > own + 4 and m[1] != no and same_kind(lines, mine[0], m)]
            if later: tally['another number follows'] += 1; continue
            # last on this page: make sure the next page does not continue it
            nl, (W2, H2) = lines_of(pdf, page + 1)
            if nl:
                nm = markers(nl, H2)
                # the next problem, or a new section's problem 1
                first_marker = min((m[0] for m in nm if m[1] in (no + 1, None, 1) and (style(nl[m[2]][4]) == style(lines[mine[0][2]][4]) or style(nl[m[2]][4]) in 'PB')), default=None)
                body = lead_lines(pdf, page + 1, H2, nl, first_marker)
                # not carried over: the next page opens with problem 1 (a new paper), or this problem ends with its marks
                fm_no = next((m[1] for m in nm if m[0] == first_marker), None)
                own_last = max((l for l in lines if l[1] >= start - 1 and l[1] < H * 0.93 and not is_footer(l, H, lines)), key=lambda l: l[1], default=None)
                if (fm_no == 1 and no != 1) or (own_last and MARKS_END.search(own_last[4])): body = []
                elif not body:
                    # nothing read as carried over, but the next page's table opens with an unnumbered row holding text
                    # above its first number: the rest of this problem (2009 Dhaka divisional P6, whose series is on the
                    # next page; the line repeats in the file's other categories, so it read as boilerplate). No picture
                    _tn = table_rows(pdf, page + 1); _carried = False
                    if _tn:
                        _c0, _c1 = _tn['numcol']
                        for _r, _n in zip(_tn['rows'], _tn['numbered']):
                            if first_marker is not None and _r[0] >= first_marker - 2: break
                            _cg = doc(pdf)[page].render(scale=SCALE, crop=(_c0 + 2.5, H2 - (_r[1] - 1.5), W2 - (_c1 - 2.5), _r[0] + 1.5)).to_pil().convert('L')
                            if _n or sum(_cg.histogram()[:150]) > 6: continue      # a numbered row or the header ("নং")
                            if any(l[1] >= _r[0] - 1 and l[3] <= _r[1] + 1 and re.search(r'\w', l[4]) for l in nl): _carried = True; break
                    if _carried: tally['continues on next page'] += 1; continue
                if body and (first_marker is None or body[0][1] < first_marker - 4):
                    # the rest is joined below this page's part; it must end on that page, before the next problem.
                    # in a ruled table, the carried-over part is the unnumbered rows above the first number
                    # (a header row extracts as unreadable glyphs, so the rows decide, not the text)
                    tb2 = table_rows(pdf, page + 1); rows2 = None
                    if tb2:
                        cr = []
                        for r, n in zip(tb2['rows'], tb2['numbered']):
                            if r[0] >= (first_marker if first_marker is not None else H2) - 2: break
                            # a carried-over row's number cell is empty to its edges (a header's "নং" can sit near them)
                            if not n:
                                c0, c1 = tb2['numcol']
                                cg = doc(pdf)[page].render(scale=SCALE, crop=(c0 + 2.5, H2 - (r[1] - 1.5), W2 - (c1 - 2.5), r[0] + 1.5)).to_pil().convert('L')
                                n = sum(cg.histogram()[:150]) > 6
                            if n:
                                if cr: break
                                continue
                            cr.append(r)
                        if cr: rows2 = (cr[0][0] - 1.0, cr[-1][1] + 1.0)
                if body and (first_marker is None or body[0][1] < first_marker - 4) and tb2 and not rows2:
                    # the next page carries text over, but its table row could not be found: no join, so no picture
                    tally['continues on next page'] += 1; continue
                if body and (first_marker is None or body[0][1] < first_marker - 4) and not (tb2 and not rows2):
                    if first_marker is None and body[-1][3] > H2 * 0.8: tally['continues over two pages'] += 1; continue
                    cont = {'nl': nl, 'W2': W2, 'H2': H2, 'body': body, 'fm': first_marker, 'rows2': rows2}
            if content_end(lines, H, start) is None: tally['no content'] += 1; continue
            end = H * 0.93                      # to the foot of the content area; blank space is trimmed below
            # text printed lower than that (options near the page foot) still belongs to the problem, footers excepted
            _low = [l[3] for l in lines if l[1] > start + 4 and l[1] < H - 12 and not is_footer(l, H, lines)]
            if _low and max(_low) + 2 > end: end = min(H - 6, max(_low) + 2)
            # stop above a footer only when it is unmistakable (losing a line of the question is far worse than keeping a footer)
            foot = [l[1] for l in lines if l[1] > start + 4 and is_footer(l, H, lines)]
            if foot: end = min(end, min(foot) - 2)
        # lines above the start, including one that overlaps a tall number line by a few points (the previous problem's last line)
        prev = [l[3] for l in lines if l[3] <= start + 8 and l[1] < start - 2]
        top = max(start - 6, (max(prev) + 0.5) if prev else 0)
        tally.ctx.update(start=round(start, 1), top=round(top, 1), end=round(end, 1))
        # a table row: its top rule lies just above the number. The picture then starts at that rule, as a border
        _y0 = max(0, start - 14)
        _rs = doc(pdf)[page - 1].render(scale=SCALE, crop=(0, H - (start + 1), 0, _y0)).to_pil().convert('L')
        _rw, _rh = _rs.size; _rp = _rs.tobytes()
        def _run(y):
            best = run = 0
            for v in _rp[y * _rw:(y + 1) * _rw]:
                run = run + 1 if v < 200 else 0; best = max(best, run)
            return best
        _rules = [y for y in range(_rh) if _run(y) > 0.35 * _rw]
        if _rules:
            top = _y0 + _rules[-1] / SCALE - 0.6; ruled_top = True; tally.ctx['ruled'] = round(top, 1)
        # a bare number alone on its line, text just above and no rule between: the number is centred in a row
        # that begins above it (BdMO 2021 bilingual rows). Under a rule, the text above is the previous row's
        elif _abv and re.fullmatch(r'\s*[0-9০-৯]{1,2}\s*', _ol[4]): tally['number centred in its row'] += 1; continue
        # if ink touches the top, step up to the nearest blank row, staying below the previous problem's text
        _t = doc(pdf)[page - 1].render(scale=SCALE, crop=(0, H - (top + 3), 0, max(0, top - 12))).to_pil().convert('L')
        _top_ink = sum(_t.crop((0, _t.height - int(3 * SCALE), _t.width, _t.height - int(3 * SCALE) + 2)).histogram()[:170]) > 8 if _t.height > 8 and not ruled_top else False
        if _top_ink:
            floor_y = (max(prev) + 0.5) if prev else 0
            cand = [y for y in blank_rows(_t, rules=True) if (max(0, top - 12) + y / SCALE) >= floor_y]
            if not cand: soft = 'ink at top edge (no blank row above)'
            else:
                top = max(0, top - 12) + max(cand) / SCALE
                tally.ctx['top2'] = round(top, 1)
    _ans_end = None
    if _pg_ans:
        # the page prints each answer on a line of its own after the options: end the cut above the problem's answer
        # line. Only when nothing but answer lines lies between it and the problem's end (added 2026-12-15)
        _al = [l for l in lines if l[1] >= top - 1 and l[3] <= end + 2 and ANSLINE.match(l[4])]
        if _al:
            _a0 = min(l[1] for l in _al)
            if any(l[1] >= _a0 - 1 and l[3] <= end + 2 and not ANSLINE.match(l[4]) for l in lines):
                tally['answer line inside the problem'] += 1; continue
            if any(l[1] < _a0 - 1 < l[3] for l in lines): tally['answer line inside the problem'] += 1; continue
            end = _ans_end = _a0 - 2; tally.ctx['ans_trim'] = round(end, 1)
        elif not nxt: tally['file prints answers'] += 1; continue   # its answer may be on the next page
    # a size outside 18-700 pt is suspicious, not impossible: a person may judge it (a whole-page problem is 700-800 pt)
    if not 18 <= end - top <= 700:
        if 8 <= end - top <= 820: soft = soft or 'implausible size'
        else: tally[soft or 'implausible size'] += 1; continue
    # a merged line (taller than 40 pt) reports a bottom far below its text: it counts if it starts inside
    inside = letters(' '.join(l[4] for l in lines if l[1] >= top - 1 and (l[3] <= end + 1 or (l[3] - l[1] > 40 and l[1] <= end - 4))))
    if cont:   # a joined problem's next-page part holds its own text too (often the English half)
        inside += letters(' '.join(l[4] for l in cont['body']))
    # phrases shared by many problems (a paper's instructions box copied into the archive text) identify none of them
    ph = [p for p in phrases(texts.get(pid, '')) if common_ph[p] < 25]
    # a position number is only a guess at the printed number: the problem's own words must confirm it
    if pid in pos_ids and not ph: tally[soft or 'position number: no words to confirm it'] += 1; continue
    if ph and not any(p in inside for p in ph): tally[soft or 'own text not inside'] += 1; continue
    x0, x1 = 0, W                       # full width, so figures beside the text are kept; blank sides are trimmed below
    img = doc(pdf)[page - 1].render(scale=SCALE, crop=(x0, H - end, W - x1, top)).to_pil().convert('RGB')
    if nxt and _ans_end is not None:
        # ends above its answer line: the picture's bottom rows must be blank (nothing of the answer line shows)
        _gb = img.convert('L')
        if sum(_gb.crop((0, max(0, _gb.height - 3), _gb.width, _gb.height)).histogram()[:170]) > 4:
            tally[soft or 'answer line inside the problem'] += 1; continue
    elif nxt:
        # cut only along a fully blank row right beside the next number; nothing is ever discarded to make a cut fit
        lo, hi = max(ny0 - 14, own + 8), nmid
        img = doc(pdf)[page - 1].render(scale=SCALE, crop=(x0, H - hi, W - x1, top)).to_pil().convert('RGB')
        g = img.convert('L'); gw, gh = g.size
        blank = blank_rows(g, max(1, int((lo - top) * SCALE)))
        if _ruled_end is not None and (_ruled_end - top) * SCALE < gh:
            # a table row: its bottom border is the next row's rule (text can run right down to it, leaving no blank row)
            blank = [int((_ruled_end - top) * SCALE)]
        if not blank: tally[soft or 'no blank row to cut along'] += 1; continue
        # prefer a row with no ink at all beside the table's rules: the tip of the next number ("9") must not show
        strict = blank_rows(g, max(1, int((lo - top) * SCALE)), rules=True, limit=0) if _ruled_end is None else blank
        img = img.crop((0, 0, gw, min(strict or blank, key=lambda y: abs(y - (ny0 - top) * SCALE)) + 1))
    # trim blank space at the bottom (keeps figures, which are not text)
    ink = ImageOps.invert(img.convert('L')).point(lambda v: 255 if v > 40 else 0).getbbox()
    if not ink: tally[soft or 'blank'] += 1; continue
    img = img.crop((0, 0, img.width, min(img.height, ink[3] + 14)))
    # a footer's rule (one full-width line, far below the text) is not part of the problem
    _g = img.convert('L'); _w, _h = _g.size; _px = _g.tobytes()
    _rows = [y for y in range(_h) if any(v < 200 for v in _px[y * _w:(y + 1) * _w])]
    if len(_rows) > 4:
        _band = [y for y in _rows if y >= _rows[-1] - 3]
        _above = [y for y in _rows if y < _band[0]]
        if _above and _band[0] - _above[-1] > 16 and all(sum(1 for v in _px[y * _w:(y + 1) * _w] if v < 200) > 0.6 * _w for y in _band):
            img = img.crop((0, 0, _w, min(_h, _above[-1] + 14)))
    # a table whose last column is narrow is an answer column (headed "উত্তর"/"Answer", sometimes in an old font
    # that can't be read): the picture stops at that column's left rule. A readable heading with no rule = no picture.
    if pdf not in anscol_cache:
        xs = [answer_column_x(lines_of(pdf, q)[0], lines_of(pdf, q)[1][0]) for q in range(1, len(doc(pdf)) + 1)]
        xs = [x for x in xs if x is not None]
        anscol_cache[pdf] = min(xs) if xs else None
    gcol = img.convert('L'); cw, ch = gcol.size; _colcut = None
    rules = [cx for cx in range(cw) if ch > 20 and sum(gcol.crop((cx, 0, cx + 1, ch)).histogram()[:150]) > ch * 0.6]
    groups = []
    for cx in rules:
        if groups and cx - groups[-1][-1] <= 3: groups[-1].append(cx)
        else: groups.append([cx])
    rx = [g[0] for g in groups]
    if len(rx) >= 3 and (rx[-1] - rx[-2]) < cw * 0.3 and (rx[-1] - rx[-2]) > cw * 0.04:
        # the column cut off must hold no drawing or image: a figure in a narrow last column is not an answer
        cx0, cx1 = x0 + rx[-2] / SCALE, x0 + rx[-1] / SCALE; pgo = doc(pdf)[page - 1]; figs = []
        _pb = top + img.height / SCALE
        for ob in pgo.get_objects(max_depth=4):
            if ob.type not in (2, 3): continue
            try: l, b, r, t = ob.get_pos() if hasattr(ob, "get_pos") else ob.get_bounds()
            except Exception: continue
            # any part of a figure-sized drawing in the column, within the picture's height
            if not (r > cx0 + 2 and l < cx1 + 2 and H - b > top and H - t < _pb and (r - l) > 12 and (t - b) > 12): continue
            # not a table's frame or cell (a drawn box spanning the whole column), nor a scanned page's full image
            if ob.type == 2 and l <= cx0 + 3 and r >= cx1 - 3: continue
            if ob.type == 3 and (r - l) > W * 0.6: continue
            figs.append((l, H - t, r, H - b))
        if figs:
            # a figure in the last column belongs to the problem: keep the column (owner, 2026-12-06), but only when the
            # column holds nothing else - other text there may be a printed answer
            fx0, fy0 = min(f[0] for f in figs) - 3, min(f[1] for f in figs) - 3
            fx1, fy1 = max(f[2] for f in figs) + 3, max(f[3] for f in figs) + 3
            if fx1 > cx1 + 4: tally[soft or 'last column figure runs past the table'] += 1; continue
            other = [l for l in lines if l[0] >= cx0 - 2 and l[1] >= top - 1 and l[3] <= _pb + 1 and re.search(r'\w', l[4])
                     and not (l[0] >= fx0 and l[2] <= fx1 and l[1] >= fy0 and l[3] <= fy1)]
            if other: tally[soft or 'last column holds a figure and text'] += 1; continue
            # other rows' cells in that column hold text (a printed "3"): the column holds answers, and its "figure"
            # is a typeset answer (2008 Faridpur Higher Secondary P09, "√3/2 m"; 2026-12-15)
            if any(l[0] >= cx0 - 2 and l[2] <= cx1 + 4 and (l[3] < top - 1 or l[1] > _pb + 1) and re.search(r'\w', l[4])
                   and not re.search(r'(?i)উত্তর|answer|ans\b', l[4]) and not is_footer(l, H, lines) for l in lines):
                tally['answer column holds answers'] += 1; continue
            # in a file whose table has an answer column (its heading read on some page), any text in the kept column
            # is a typeset answer whose root sign and fraction bar are drawings ("√3/2 m"), not a figure's labels
            if anscol_cache[pdf] is not None and any(l[0] >= cx0 - 2 and l[2] <= cx1 + 4 and l[1] >= top - 1 and l[3] <= _pb + 1
                                                     and re.search(r'\w', l[4]) for l in lines):
                tally['answer column holds answers'] += 1; continue
            tally.ctx['kept_answer_column'] = True
        else:
            img = img.crop((0, 0, rx[-2], img.height)); _colcut = rx[-2]
    elif anscol_cache[pdf] is not None:
        tally[soft or 'answer column, rule not found'] += 1; continue
    # the source marks the answer on some files (red or highlighted option, "Ans: C"): no picture for those
    sm = img.resize((max(1, img.width // 2), max(1, img.height // 2))); pxs = sm.tobytes()
    yellow = red = 0; _yx = []; _sw = sm.width
    # only colour on a text line counts (a marked or highlighted option); red lines, dots or liquid in a drawing do not
    _tm = Image.new('L', sm.size, 0); _td = ImageDraw.Draw(_tm); _u = SCALE / 2
    for l in lines:
        if l[3] >= top and l[1] <= top + img.height / SCALE:
            _td.rectangle(((l[0] - x0 - 1) * _u, (l[1] - top - 1) * _u, (l[2] - x0 + 1) * _u, (l[3] - top + 1) * _u), fill=255)
    _tmb = _tm.tobytes()
    for i in range(0, len(pxs), 3):
        if not _tmb[i // 3]: continue
        r_, g_, b_ = pxs[i], pxs[i + 1], pxs[i + 2]
        if r_ > 225 and g_ > 215 and b_ < 120: yellow += 1; _yx.append(i // 3)
        elif r_ > 190 and g_ < 110 and b_ < 110: red += 1
    if _yx:
        # a highlighted problem number (2008 Mymensingh): all yellow in one small patch at the picture's top left
        _xs = [k % _sw for k in _yx]; _ys = [k // _sw for k in _yx]; _u = SCALE / 2
        if max(_xs) < _sw * 0.25 and min(_ys) < 12 * _u and max(_ys) - min(_ys) < 20 * _u and max(_xs) - min(_xs) < 30 * _u:
            yellow = 0; tally.ctx['number_highlight'] = True
    _ct = coloured_text(doc(pdf)[page - 1], H, top, min(end, top + img.height / SCALE))
    _ans = bool(re.search(r'\bAns(wer)?\s*[:.=-]\s*\(?[A-Ea-e0-9]\b', ' '.join(l[4] for l in lines if l[1] >= start - 1 and l[3] <= end + 2)))
    # a tick printed after the right option (BdPhO 2023 selection papers: "b. 340 m/s✅") is an answer shown (2026-12-15)
    if any(TICK.search(l[4]) for l in lines if l[3] >= top - 1 and l[1] <= end + 2): _ans = True
    # a file that prints answers on some pages also marks them in other ways (a small yellow highlight on one option,
    # BdPhO 2022 Regional A P04; sample of 2026-12-14): there, any colour on a text line counts
    _strict = has_answers(pdf)
    if _strict and (yellow > 3 or red > 3): yellow = max(yellow, 61)   # counts as a marked answer below
    if _ct and not _strict and not (yellow > 60 or red > 25 or _ans) and blue_stem_only(doc(pdf)[page - 1], H, top, min(end, top + img.height / SCALE), lines):
        _ct = 0; tally.ctx['blue_stem'] = True   # blue numbers and maths in the question, not a marked option
    if _ct or yellow > 60 or red > 25 or _ans:
        tally.ctx.update(coloured_chars=_ct, yellow=yellow, red=red, ans_text=_ans)
        tally[soft or 'answer may be visible'] += 1; continue
    # in a file with an answer column, a picture that still spans the column (a figure kept it) must show no ink in it
    if anscol_cache[pdf] is not None:
        _ax = min([x for x in (answer_column_x(lines, W),) if x is not None] or [anscol_cache[pdf]])
        if x0 + img.width / SCALE > _ax + 8 and column_ink(doc(pdf)[page - 1], _ax + 3, x0 + img.width / SCALE - 3, top + 2, top + img.height / SCALE - 2):
            tally['answer column holds answers'] += 1; continue
    h1 = img.height                      # this page's part, in pixels (the next page's part may be joined below)
    if cont:
        p2 = page + 1; nl2, W2, H2, body, fm = cont['nl'], cont['W2'], cont['H2'], cont['body'], cont['fm']
        if has_answers(pdf, p2): tally[soft or 'file prints answers'] += 1; continue
        b0 = body[0][1]
        if cont['rows2']: t2, e2 = cont['rows2']
        else:
            t2 = max(b0 - 6, max((l[3] + 0.5 for l in nl2 if l[3] <= b0 + 1 and l[1] < b0 - 2), default=0))
            stops = [l[1] for l in nl2 if l[1] > body[-1][1] + 1 and (is_footer(l, H2, nl2) or LEAD_SKIP.search(l[4]) or HEAD.search(l[4]) or (NEW_PART.search(l[4]) and l[1] < H2 * 0.35))]
            # an answer line or the rough-sheet label ends the problem, even where the skipped boilerplate ran past it
            stops += [l[1] for l in nl2 if l[1] > body[0][1] + 1 and (LEAD_SKIP.search(l[4]) or re.match(r'\s*Rough\s+Sheet\s*$', l[4], re.I))]
            e2 = min([H2 * 0.93] + stops + ([fm] if fm is not None else [])) - 1
            # a figure at the top of the next page, between the page head and the rest of the problem, is this
            # problem's: the rest starts at the figure's top when nothing but the figure's own labels (short lines
            # inside its frame) lies between them (BdPhO 2016 National C P03, 2020 Set 6 B P03; 2026-12-15)
            _figs = fig_boxes(doc(pdf)[p2 - 1], H2, H2 * 0.04, b0 + 2)
            if _figs:
                _ft = min(f[1] for f in _figs)
                def _in_fig(l): return any(f[0] - 30 <= l[0] and l[2] <= f[2] + 30 and f[1] - 14 <= l[1] and l[3] <= f[3] + 14 for f in _figs)
                if _ft < t2 and all(_in_fig(l) and len(l[4].split()) <= 4 for l in nl2 if l[1] >= _ft - 1 and l[3] <= b0 - 1):
                    t2 = _ft - 4; tally.ctx['fig2_top'] = round(_ft, 1)
        tally.ctx.update(p2=p2, top2=round(t2, 1), end2=round(e2, 1))
        if not 10 <= e2 - t2 <= 700: tally[soft or 'continuation: implausible size'] += 1; continue
        if any(m[1] not in (no, None) and t2 - 1 <= m[0] <= e2 - 1 for m in markers(nl2, H2)): tally[soft or 'continuation: another number inside'] += 1; continue
        # in a file with an answer column, the rest on the next page may be joined only when that column holds nothing in
        # its band (no printed answer); the column's x is its heading's on either page (2008 divisional papers, 2026-12-15)
        if anscol_cache[pdf] is not None:
            _ax = min([x for x in (answer_column_x(nl2, W2), answer_column_x(lines, W)) if x is not None] or [anscol_cache[pdf]])
            # ... unless this page's part was cut at the column's left rule and the next page's part can be cut at the
            # same rule (BdMO 2006 Rangamati Higher Secondary P08: its answer "28" sits in the column on the next page)
            if _colcut is None and (any(l[0] >= _ax - 10 and l[3] > t2 + 1 and l[1] < e2 - 1 and re.search(r'\w', l[4]) for l in nl2)
                                    or column_ink(doc(pdf)[p2 - 1], _ax + 3, W2 - 20, t2 + 2, e2 - 2)):
                tally[soft or 'continues on next page: answer column'] += 1; continue
        img2 = doc(pdf)[p2 - 1].render(scale=SCALE, crop=(0, H2 - e2, 0, t2)).to_pil().convert('RGB')
        if _colcut is not None:
            # the next page's part stops at the same rule; no rule there (another table layout) = no picture
            _g2 = img2.convert('L')
            if not any(sum(_g2.crop((cx, 0, cx + 1, _g2.height)).histogram()[:150]) > _g2.height * 0.6
                       for cx in range(max(0, _colcut - 3), min(_g2.width, _colcut + 4))):
                tally[soft or 'continues on next page: answer column'] += 1; continue
            img2 = img2.crop((0, 0, _colcut, img2.height)); tally.ctx['next_part_cut_at_answer_column'] = 1
        g2 = img2.convert('L').tobytes(); w2 = img2.width
        edge = lambda y: sum(1 for v in g2[y * w2:(y + 1) * w2] if v < 130)
        if img2.height < 8: tally[soft or 'continuation: blank'] += 1; continue
        if not cont['rows2'] and edge(0) + edge(1) > 16: tally[soft or 'continuation: ink at top edge'] += 1; continue
        if not cont['rows2'] and edge(img2.height - 1) + edge(img2.height - 2) > 16: tally[soft or 'continuation: ink at bottom edge'] += 1; continue
        ink2 = ImageOps.invert(img2.convert('L')).point(lambda v: 255 if v > 40 else 0).getbbox()
        if not ink2: tally[soft or 'continuation: blank'] += 1; continue
        img2 = img2.crop((0, 0, img2.width, min(img2.height, ink2[3] + 14)))
        sm = img2.resize((max(1, img2.width // 2), max(1, img2.height // 2))); pxs = sm.tobytes(); yellow = red = 0
        for i in range(0, len(pxs), 3):
            r_, g_, b_ = pxs[i], pxs[i + 1], pxs[i + 2]
            if r_ > 225 and g_ > 215 and b_ < 120: yellow += 1
            elif r_ > 190 and g_ < 110 and b_ < 110: red += 1
        txt2 = ' '.join(l[4] for l in nl2 if l[1] >= t2 - 1 and l[3] <= e2 + 1)
        if coloured_text(doc(pdf)[p2 - 1], H2, t2, e2) or yellow > (3 if _strict else 60) or red > (3 if _strict else 25) or re.search(r'Ans(wer)?\s*[:.=-]\s*\(?[A-Ea-e0-9]', txt2) or TICK.search(txt2): tally[soft or 'answer may be visible'] += 1; continue
        if MARKUP.search(txt2): tally[soft or 'forum markup inside'] += 1; continue
        # join: the next page's part under this one, with a faint line where the page turns
        gap = int(10 * SCALE); jw = max(img.width, img2.width)
        joined = Image.new('RGB', (jw, img.height + gap + img2.height), 'white')
        joined.paste(img, (0, 0)); joined.paste(img2, (0, img.height + gap))
        ImageDraw.Draw(joined).line((0, img.height + gap // 2, jw, img.height + gap // 2), fill=(228, 228, 228), width=1)
        img = joined
    # trim blank sides by ink
    bb = ImageOps.invert(img.convert('L')).point(lambda v: 255 if v > 40 else 0).getbbox()
    lx, rx = max(0, bb[0] - 24), min(img.width, bb[2] + 24)
    img = img.crop((lx, 0, rx, img.height)); x0 = lx / SCALE
    # the bottom edge must not run through text or a figure: several short dark runs along one of the last rows are
    # glyphs cut in half (a rule or a box edge is one long run); merged lines can hide a cut last line from the text
    # checks (2026-12-06: 65 published pictures were cut this way)
    # a cut lying on a table row's bottom rule is the row's end: descenders and rule stubs just above it are not a cut
    if cut_at_bottom(img.crop((0, 0, img.width, h1))) and rule_above(doc(pdf)[page - 1], H, top + h1 / SCALE + 3, reach=4) is None:
        tally.ctx.update(pic_bottom=round(top + h1 / SCALE, 1)); soft = soft or 'ink at bottom edge'
    # completeness: nothing cut at the top, and every text line of this problem is inside the picture
    gg = img.convert('L')
    _rc = rule_cols(gg.crop((0, 0, gg.width, min(24, gg.height))))     # a table's vertical rules may run through the top
    if not trow and not ruled_top and sum(1 for y in (0, 1) for x, v in enumerate(gg.tobytes()[y * gg.width:(y + 1) * gg.width]) if v < 130 and x not in _rc) > 16: soft = soft or 'ink at top edge (after cut)'
    limit_y = (ny0 if nxt else (end if trow else H)) if _merged_pg else (nxt[0][0] if nxt else (end if trow else H))
    if _ruled_end is not None: limit_y = min(limit_y, _ruled_end)   # nothing below the next row's rule is this problem's
    if _ans_end is not None: limit_y = min(limit_y, _ans_end + 2)  # its printed answer line, and below, is not shown
    mine_lines = [l for l in lines if l[1] >= start - 1 and (l[1] + l[3]) / 2 < limit_y - 2 and len(re.findall(r'[^\W\d_]', l[4])) >= 2 and (nxt or not is_footer(l, H, lines))]
    if mine_lines and any(l[3] - l[1] > 40 for l in mine_lines):
        # merged lines report bottoms far below their text: ask the glyphs whether any of this problem lies below the cut
        # the last problem on a page: its letters end above the footer (school name, date), which is not its text
        _lim = limit_y if nxt else min([limit_y] + [l[1] for l in lines if is_footer(l, H, lines) and l[1] > start])
        if letters_below(doc(pdf)[page - 1], H, start, _lim, top + h1 / SCALE): soft = soft or 'own line cut off'
    elif mine_lines and top + h1 / SCALE < max(l[3] for l in mine_lines) - 4:
        _lo = max(mine_lines, key=lambda l: l[3])
        tally.ctx.update(pic_bottom=round(top + h1 / SCALE, 1), lost_line=[round(_lo[1], 1), round(_lo[3], 1), _lo[4][:60]], limit=round(limit_y, 1))
        soft = soft or 'own line cut off'
    whole = ' '.join(l[4] for l in mine_lines) + ' ' + texts.get(pid, '')
    # a figure mentioned but none in the problem's own region (to the next problem): it is printed elsewhere, and the
    # picture goes out without it (owner, 2026-12-15: the setter's layout, not a cutting fault). A drawing crossing the
    # picture's top or bottom edge is a figure cut in half: that still stops the cut
    _nofig = figure_needed(whole) and not has_drawing(doc(pdf)[page - 1], H, top, end) and not (cont and has_drawing(doc(pdf)[p2 - 1], H2, t2, e2))
    if _nofig and drawing_across(doc(pdf)[page - 1], H, top, top + h1 / SCALE): soft = soft or 'figure cut by the picture edge'
    # a joined problem's figure printed at the top of the next page, above its rest, is in its own region: left out,
    # that is a cutting fault (BdPhO 2016 National C P03, 2020 Set 6 B P03), not the setter's layout
    if _nofig and cont and has_drawing(doc(pdf)[p2 - 1], H2, H2 * 0.04, t2): soft = soft or 'figure above the next-page part left out'
    # no text line of the page may run across the picture's left or right edge (a side cut through the text or a
    # table, BdPhO 2013 National C P06)
    _bx0, _bx1 = x0, x0 + img.width / SCALE
    # a figure printed beside the problem's text, level with it but outside the picture's sides, is left out: on pages
    # without a table (whose cell frames are drawings too), that stops the cut (BdMO 2013 National Primary P06's
    # "sample picture" grid; 2026-12-15)
    if trow is None and not table_rows(pdf, page) and any(f[1] < top + h1 / SCALE - 4 and f[3] > top + 4 and (f[0] >= _bx1 - 2 or f[2] <= _bx0 + 2)
                                                         for f in fig_boxes(doc(pdf)[page - 1], H, 0, H)):
        soft = soft or 'figure beside the picture left out'
    if any(l[1] >= top - 1 and (l[1] + l[3]) / 2 < top + h1 / SCALE and len(re.findall(r'[^\W\d_]', l[4])) >= 2
           and ((l[0] < _bx0 - 3 and l[2] > _bx0 + 3) or (l[0] < _bx1 - 3 and l[2] > _bx1 + 3)) for l in lines):
        tally['text cut at the picture side'] += 1; continue    # a hard fault, not a judgement: no person sees it
    # nothing but this problem (rules from tag check 01): no section heading, forum markup or next table row inside,
    # and a picture that ends at the page foot must not stop mid-sentence (a table row carried onto the next page)
    pic = sorted((l for l in lines if l[1] >= top - 1 and l[3] <= top + h1 / SCALE + 1), key=lambda l: l[1])
    rest = [l[4].strip() for l in pic[1:] if l[1] > own + 2]
    if any(HEAD.search(t) for t in rest): tally[soft or 'section heading inside'] += 1; continue
    if any(MARKUP.search(l[4]) for l in pic): tally[soft or 'forum markup inside'] += 1; continue
    if any((m := ROWNO.match(t)) and int(m.group(1).translate(BN)) == no + 1 for t in rest): tally[soft or 'next row number inside'] += 1; continue
    # a bare margin number before a capitalised word ("4 The distance ...", scanned BdPhO 2023 papers) is the next problem
    if any((m := re.match(r'(\d{1,2})\s+(?:[A-Z][a-z]|[অ-হ]|\d+\s+[অ-হ])', t)) and int(m.group(1)) == no + 1 for t in rest): tally[soft or 'next row number inside'] += 1; continue
    # any other problem's number inside the picture, above or below its own (a row label read as "unreadable" can pull the top up)
    _bot = top + h1 / SCALE
    # in a numbered table row, only the number column holds problem numbers: digits in the problem's own figure or text
    # column ("2 3 / 6 5 4" of a number triangle, a magic square's "20 a 22") are its content (added 2026-12-15)
    if trow is not None and tally.ctx.get('table_row'):
        _nc0, _nc1 = tb['numcol']
        ms = [m for m in ms if m[1] is None or _nc0 - 3 <= lines[m[2]][0] <= _nc1 + 1]
    # outside a table row: a number indented clearly right of this problem's own number (and left of the page's middle,
    # so not a second column) is a list item or option of this problem ("1. 2U  2. U/2", "1. Haloom has ..."), not
    # another problem (added 2026-12-15)
    if trow is None and _ol is not None and not cont:
        _ox = _ol[0]
        ms = [m for m in ms if m[1] is None or m[0] <= own + 2 or not (_ox + 10 <= lines[m[2]][0] < W / 2 - 10)]
    if _merged_pg:
        # merged lines start above their number: place each number by its own glyph
        def _ny(l):
            if l[3] - l[1] <= 40: return l[1]
            g = number_glyph_top(doc(pdf)[page - 1], H, l); return g[0] - 4 if g else l[1]
        if any(m[1] not in (no, None) and top - 1 <= _ny(lines[m[2]]) <= _bot - 2 for m in ms) or any((m := ROWNO.match(l[4].strip())) and int(m.group(1).translate(BN)) != no and _ny(l) < own - 2 for l in pic): tally[soft or 'another number inside'] += 1; continue
    elif any(m[1] not in (no, None) and top - 1 <= m[0] <= _bot - 2 for m in ms) or any((m := ROWNO.match(l[4].strip())) and int(m.group(1).translate(BN)) != no and l[1] < own - 2 for l in pic): tally[soft or 'another number inside'] += 1; continue
    # a problem found by its words: no other unreadable number may sit inside its picture
    if tally.ctx.get('by_words') and any(m[1] is None and m[0] > own + 2 and m[0] <= _bot - 2 for m in ms): tally[soft or 'another number inside'] += 1; continue
    if not nxt and not cont and pic and re.search(r':\s*$', pic[-1][4]):
        soft = soft or 'ends mid-sentence'   # "The scores are:" - what follows is on the next page
    if not nxt and not cont:
        # only near the page foot, where a carried-over row is cut; option lines ("(A) ... (E) ...") have no full stop by design
        last_t = pic[-1][4].strip() if pic else ''
        if pic and pic[-1][3] > H * 0.85 and not re.match(r'\(?[A-Ea-e]\)', last_t) and len(re.findall(r'[A-Za-z]{2,}', last_t)) >= 6 and not re.search(r'[.?!:;)\]]\s*$', last_t): soft = soft or 'ends mid-sentence'
    # in a file that prints answers, only a problem that ends at the next one's number is cut unattended: one that runs
    # to the page foot or over a page took in the next, unnumbered problem (BdPhO 2018 Set 6 B P09, "Tuning a Harp")
    if _strict and (not nxt or cont): soft = soft or 'last on its page, in a file that prints answers'
    # a figure cut by the picture's top or bottom edge: first move the edge to fit it (leave a neighbour's figure out,
    # take this problem's own in whole), then render the picture again from the page with the new edges
    _fit = None
    if not cont:
        _bb = [x0, top, x0 + img.width / SCALE, top + h1 / SCALE]
        _fl = fit_lines(doc(pdf)[page - 1], _bb, lines, start, limit_y)
        if _fl and (abs(_fl[0] - _bb[1]) > 0.5 or abs(_fl[1] - _bb[3]) > 0.5): _fit = _fl; _bb = [_bb[0], _fl[0], _bb[2], _fl[1]]
        if figure_cut_ink(doc(pdf)[page - 1], _bb):
            _ff = fit_figures(doc(pdf)[page - 1], _bb, lines, [l for l in mine_lines if l[1] >= _bb[1] - 1])
            if _ff: _fit = _ff
        if _fit:
            _w = img.width / SCALE
            top = _fit[0]
            img = doc(pdf)[page - 1].render(scale=SCALE, crop=(x0, H - _fit[1], W - (x0 + _w), top)).to_pil().convert('RGB')
            h1 = img.height; tally.ctx['figure_fit'] = [round(_fit[0], 1), round(_fit[1], 1)]
            # the edge checks above judged the old edges: judge the new ones again (ink in the two outer pixel rows that
            # is not a rule across the picture, and no own line below the new bottom)
            if soft in ('ink at top edge (no blank row above)', 'ink at top edge (after cut)', 'ink at bottom edge', 'own line cut off'):
                _g = img.convert('L'); _gw, _gh = _g.size; _gb = _g.tobytes()
                def _ink(y):
                    n = sum(1 for v in _gb[y * _gw:(y + 1) * _gw] if v < 130)
                    return 0 if n > _gw * 0.6 else n
                if max(_ink(y) for y in (0, 1, _gh - 2, _gh - 1)) <= 16 and not any(l[3] > _fit[1] + 1.5 for l in mine_lines if l[1] < _fit[1]):
                    soft = None
    if figure_cut_ink(doc(pdf)[page - 1], [x0, top, x0 + img.width / SCALE, top + h1 / SCALE]) or (
            cont and figure_cut_ink(doc(pdf)[p2 - 1], [x0, t2, x0 + img.width / SCALE, t2 + (img.height - h1 - gap) / SCALE])):
        tally['figure cut by the edge (ink on both sides)'] += 1; continue
    # a figure's label (a short line, set in the picture's width) that the top or bottom edge cuts through, 3 pt or more
    # on both sides (BdMO 2024 Regional Primary P04: "A" and "C" at the foot of the triangle)
    _pt, _pb = top, top + h1 / SCALE
    if any(l[3] - l[1] < 20 and l[2] > x0 + 2 and l[0] < x0 + img.width / SCALE - 2 and re.search(r'\w', l[4])
           and any(l[1] < e - 3 and l[3] > e + 3 for e in (_pt, _pb)) for l in lines):
        tally['a label cut by the picture edge'] += 1; continue
    # the last problem on a page that runs into a titled, unnumbered problem ("Induction in a Circular Loop", a short
    # centred heading with text below it; BdPhO 2018 Set 6 C P09): the title starts another problem
    if not nxt:
        _PW = doc(pdf)[page - 1].get_size()[0]
        _tl = [i for i, l in enumerate(pic) if l[1] > own + 20 and i < len(pic) - 1 and 1 <= len(l[4].split()) <= 6
               and abs((l[0] + l[2]) / 2 - _PW / 2) < _PW * 0.06 and re.match(r'[A-Z]', l[4].strip())
               and not re.search(r'[.?!:;,)\]=]\s*$', l[4].strip()) and sum(w[:1].isupper() for w in l[4].split() if len(w) > 3) >= 2]
        if _tl: tally['a titled problem inside'] += 1; continue
    name = re.sub(r'[^A-Za-z0-9_-]', '_', pid) + '.webp'
    _box = [round(x0), round(top), round(x0 + img.width / SCALE), round(top + h1 / SCALE)]
    if pid in recut_ids:
        # hard rules for re-cuts (2026-12-18, from looking at --all-rejected's first re-cuts on their pages)
        _pgx = doc(pdf)[page - 1]; _wpt = img.width / SCALE
        _top, _bot = top, top + h1 / SCALE
        if not cont:
            # (1) bilingual rows, Bangla then English, then a row some files use for the answer (BdPhO 2018 regional
            # Sets 5 and 6: "Last one", "Zeroth law ... 33.33"): the problem ends with its English row
            _en = [l for l in lines if re.match(r'English\b', l[4].strip()) and _top - 1 <= l[1] <= _bot]
            _tr = table_rows(pdf, page) if _en else None
            _row = next((r for r in _tr['rows'] if r[0] - 1 <= _en[0][1] <= r[1] + 1), None) if _tr else None
            if _row and any(l[1] > _row[1] + 1 and l[3] < _bot + 1 and l[0] > _en[0][0] + 20 for l in lines):
                _bot = _row[1] + 1.5; tally.ctx['answer_row_left_out'] = 1
            # (2) a line the bottom edge cuts through (a fraction's denominator printed over the row's rule; BdMO 2024
            # Narayanganj Junior P04, Narsingdi Junior P08): taken in whole, unless another line starts in the way
            _cut = [l for l in lines if l[1] < _bot - 1 and l[3] > _bot + 0.5 and l[2] > x0 and l[0] < x0 + _wpt]
            if _cut:
                _nb = max(l[3] for l in _cut) + 1.5
                if not any(_bot < l[1] < _nb for l in lines if l not in _cut): _bot = _nb; tally.ctx['bottom_line_taken_in'] = 1
            if (_top, _bot) != (top, top + h1 / SCALE):
                img = _pgx.render(scale=SCALE, crop=(x0, H - _bot, W - (x0 + _wpt), _top)).to_pil().convert('RGB'); h1 = img.height
            # (3) ink above the row's top rule is the problem above (BdMO 2018 Regional Set 1 Primary P02: the foot of
            # problem 1's fraction): the picture starts at the rule
            _g = img.convert('L'); _gw = _g.size[0]; _gb = _g.tobytes()
            _dk = [sum(1 for v in _gb[y * _gw:(y + 1) * _gw] if v < 130) for y in range(min(h1, 24))]
            _r = next((y for y, n in enumerate(_dk) if n > _gw * 0.6), None)
            if _r and any(2 < n <= _gw * 0.6 for n in _dk[:_r]):
                img = img.crop((0, _r, _gw, h1)); _top += _r / SCALE; h1 = img.height; tally.ctx['ink_above_rule_left_out'] = 1
            top = _top
            # (6) the top edge inside a ruled cell that starts higher, with ink between the cell's rule and the edge
            # (BdPhO 2018 Set 4 A P03: its figure above its text, in the same cell): the cut leaves its own part out
            _s = _pgx.render(scale=SCALE, crop=(x0, H - _top, W - (x0 + _wpt), max(0, _top - 300))).to_pil().convert('L')
            _sw, _sh = _s.size; _sb = _s.tobytes()
            _sr = [sum(1 for v in _sb[y * _sw:(y + 1) * _sw] if v < 130) for y in range(_sh)]
            _ry = next((y for y in range(_sh - 1, -1, -1) if _sr[y] > _sw * 0.6), None)
            if _ry is not None and _sh - _ry > 6 * SCALE:
                _sg = range(_ry + 2, _sh)
                _vc = [x for x in range(_sw) if all(_sb[y * _sw + x] < 160 for y in _sg)]
                if _vc and min(_vc) < _sw * 0.15 and max(_vc) > _sw * 0.85 and sum(_sr[y] for y in _sg) - len(_vc) * len(_sg) > 50:
                    tally['re-cut: its ruled cell starts higher, with ink above the cut'] += 1; continue
        else:
            # (4) a problem continued on the next page, in a file with an answer column: text in that column of the
            # continued part is an answer (BdMO 2006 Rangamati HigherSecondary P08: "28")
            # (lines run across the table's columns in some files, so the column's ink is counted, its rules left out)
            _ax = answer_column_x(lines, W) or answer_column_x(lines_of(pdf, p2)[0], W)
            if _ax:
                _c = img.convert('L').crop((min(img.width, max(0, int((_ax + 4 - x0) * SCALE))), h1 + gap, img.width, img.height))
                _cw, _ch = _c.size; _cb = _c.tobytes()
                _dark = [[_cb[y * _cw + x] < 130 for x in range(_cw)] for y in range(_ch)] if _cw > 4 and _ch > 4 else []
                _rr = {y for y in range(len(_dark)) if sum(_dark[y]) > _cw * 0.6}
                _rc = {x for x in range(_cw) if sum(_dark[y][x] for y in range(len(_dark))) > _ch * 0.6} if _dark else set()
                if sum(1 for y in range(len(_dark)) if y not in _rr for x in range(_cw) if x not in _rc and _dark[y][x]) > 20:
                    tally['re-cut: answer column text in the continued part'] += 1; continue
        _box = [round(x0), round(top), round(x0 + img.width / SCALE), round(top + h1 / SCALE)]
        # (5) a person said where the rejected cut went wrong ("another problem at the very bottom"): a re-cut must have
        # moved that edge inwards (BdMO 2006 National Secondary P10: the same "f(x) = x" line at the foot again)
        _rw = (rej_rec.get(pid, {}).get('reason') or '') + ' ' + _rj_why.get(pid, '')
        _rbs = [rb[1] for rb in rej_rec.get(pid, {}).get('rejected_boxes', []) if rb[0] == page and rb[1]]
        if _rbs and re.search(r'(?i)\b(at|to) the (very )?bottom|below it|bottom edge', _rw) and any(_box[3] > rb[3] - 4 for rb in _rbs) or \
           _rbs and re.search(r'(?i)\b(at|to) the (very )?top|above it|top edge', _rw) and any(_box[1] < rb[1] + 4 for rb in _rbs):
            tally['re-cut: the edge a person faulted did not move'] += 1; continue
        if not cont and re.search(r'(?i)continues on the next page', _rw): tally['re-cut: still stops at the page foot'] += 1; continue
        # a re-cut of a rejected problem: only a whole cut, unlike every rejected one, goes to a person
        def _same(rb): return rb[0] == page and rb[1] and all(abs(a - b) <= 4 for a, b in zip(rb[1], _box))   # 4 pt: a 3 pt shift of one edge changes nothing (BdPhO 2018 Set 2 C P04)
        if soft or any(_same(rb) for rb in rej_rec.get(pid, {}).get('rejected_boxes', [])): tally['re-cut: no better than the rejected cut'] += 1; continue
        img.save(os.path.join(RECUT_OUT, name), 'WEBP', quality=72, method=6)
        recuts[pid] = {'f': name, 'w': img.width, 'h': img.height, 'p': page, 'box': _box, 'pdf': pdf, 'last': 0 if nxt else 1,
                       'why': 're-cut; the earlier cut was rejected: ' + rej_rec.get(pid, {}).get('reason') or _rj_why.get(pid, '').strip(), 'text': (texts.get(pid) or '')[:900]}
        if cont: recuts[pid].update(p2=p2, box2=[round(x0), round(t2), round(x0 + img.width / SCALE), round(t2 + (img.height - h1 - gap) / SCALE)])
        tally['re-cut, for review'] += 1; continue
    if soft:
        # handover plan, step 1 (2026-12-14): a crop stopped only by a judgement-style check (edge ink, size, a figure
        # mentioned, mid-sentence end, a line cut off) passed every hard rule above (answers, other numbers, headings).
        # It is kept for a person to accept or reject in review_tool.py; it is not published by this script.
        img.save(os.path.join(CAND_OUT, name), 'WEBP', quality=72, method=6)
        candidates[pid] = {'f': name, 'w': img.width, 'h': img.height, 'p': page, 'box': _box, 'pdf': pdf, 'last': 0 if nxt else 1,
                           'why': soft, 'text': (texts.get(pid) or '')[:900]}
        if cont: candidates[pid].update(p2=p2, box2=[round(x0), round(t2), round(x0 + img.width / SCALE), round(t2 + (img.height - h1 - gap) / SCALE)])
        tally[soft] += 1; continue
    if dry: img.save(os.path.join(DRY_OUT, name), 'WEBP', quality=72, method=6)
    else: img.save(os.path.join(OUT, name), 'WEBP', quality=72, method=6)
    result[pid] = {'f': name, 'w': img.width, 'h': img.height, 'p': page, 'box': _box, 'pdf': pdf, 'last': 0 if nxt else 1}
    if _nofig: result[pid]['nofig'] = 1      # its figure is printed elsewhere in the paper, not in this picture
    if cont: result[pid].update(p2=p2, box2=[round(x0), round(t2), round(x0 + img.width / SCALE), round(t2 + (img.height - h1 - gap) / SCALE)])
    tally['cropped'] += 1
    if only: print(pid, 'cut', result[pid]['box'], tally.ctx)

for d in docs.values(): d.close()
for k in recut_ids: tally.why.pop(k, None)          # still rejected by a person, whatever the re-cut did
_cf_p = os.path.join(DRY_OUT if dry else HERE, 'crop_fails.json')
if only and not dry and os.path.exists(_cf_p):
    # a run on some problems only (--only) updates their reasons and keeps every other problem's (crop_loose.py reads them)
    _cf = json.load(open(_cf_p))
    for pid, *_ in jobs: _cf.pop(pid, None)
    for pid in recut_ids: _cf.pop(pid, None)
    _cf.update(tally.why); tally.why = _cf
json.dump(tally.why, open(_cf_p, 'w'), indent=0, sort_keys=True)
# the re-cut queue, like the review queue: this run's re-cuts replace the old ones of every problem it looked at
_rq_p = os.path.join(os.path.dirname(RECUT_OUT), 'recuts.json')
_rq = json.load(open(_rq_p, encoding='utf-8')) if os.path.exists(_rq_p) else {}
# crop_rejected.py's layout cuts (src) are made again by that script, not here: they stay unless this run cut the problem
_lay = {k: v for k, v in _rq.items() if v.get('src') == 'crop_rejected.py'}
for pid, *_ in jobs: _rq.pop(pid, None)
if '--all-rejected' in sys.argv:
    for pid in rejected: _rq.pop(pid, None)   # this run looked again at every rejected problem, the ones it now leaves out too
for k, v in _lay.items(): _rq.setdefault(k, v)
# kept while the problem is still rejected: a re-cut made by --all-rejected stays queued after a normal run
_rq.update(recuts); _rq = {k: v for k, v in _rq.items() if k in rejected}
json.dump(_rq, open(_rq_p, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
for fn in os.listdir(RECUT_OUT):
    if fn not in {v['f'] for v in _rq.values()}: os.remove(os.path.join(RECUT_OUT, fn))
print('re-cuts of rejected problems for review:', len(recuts), '(queue now', len(_rq), ')')   # why each problem got no picture
# the review queue: this run's candidates replace the old ones for every problem this run looked at
_cj = os.path.join(os.path.dirname(CAND_OUT), 'candidates.json')
_cq = json.load(open(_cj, encoding='utf-8')) if os.path.exists(_cj) else {}
for pid, *_ in jobs: _cq.pop(pid, None)
_cq.update(candidates)
_cq = {k: v for k, v in _cq.items() if k not in result and k not in rejected}
json.dump(_cq, open(_cj, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
print('kept for review:', len(candidates), '(queue now', len(_cq), ')')
if dry:
    json.dump(result, open(os.path.join(DRY_OUT, 'dry_crops.json'), 'w'), indent=0, sort_keys=True)
else:
    old = json.load(open(os.path.join(HERE, 'crops.json'))) if os.path.exists(os.path.join(HERE, 'crops.json')) else {}
    old.update(result)
    json.dump(old, open(os.path.join(HERE, 'crops.json'), 'w'), indent=0, sort_keys=True)
    # a problem rejected only for a figure printed elsewhere, now cut whole: off the rejected list (owner, 2026-12-15)
    _back = fig_rej & set(result)
    if _back:
        _keep = [l for l in open(_rj, encoding='utf-8') if l.split('\t')[0].strip() not in _back]
        open(_rj, 'w', encoding='utf-8', newline='').writelines(_keep)
        print('back from the rejected list (figure printed elsewhere):', len(_back))
if only: [print(k, v) for k, v in tally.why.items()]
print('problems considered:', len(jobs)); print(dict(tally), dict(tally0))
size = sum(os.path.getsize(os.path.join(DRY_OUT if dry else OUT, v['f'])) for v in result.values())
print('crops written:', len(result), 'total', round(size / 1e6, 1), 'MB')
