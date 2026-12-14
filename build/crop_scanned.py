"""Cut problems out of scanned papers (no text layer) whose problems sit one per row of a ruled table.

The 2007 and 2009 divisional papers, the 2010 regionals and some 2023 BdPhO regionals are scans: crop_problems.py cannot
read them, so their problems had no page and no picture. Their questions stand in a table: a number column, the problem,
and an empty answer column. This script reads the table from the picture alone:

1. Each page is rendered and straightened (the tilt that makes the row profile sharpest).
2. Table rules are the rows and columns that are dark almost all the way across the table. A horizontal rule must cross
   both the number column and the problem column, so a line drawn inside a problem is not taken for a rule.
3. The table must have exactly four vertical rules: left edge, after the number column, before the answer column, right
   edge. Otherwise the file is skipped.
4. Each row is a problem when its number cell has ink. A row with ink in its answer cell is the heading row (first row
   of a page's table); anywhere else the file is skipped, as an answer may be printed. A row with text but no number is
   the rest of the previous problem, allowed only as the first row of a later page; it is joined below that problem.
5. The numbered rows must be exactly as many as the archive's problems in the file, numbered 1..N in order, and agree
   with every page the archive records. Otherwise the whole file is skipped: nothing is guessed.

The picture is the row from the table's left edge to the answer column, rules included. No problem number is read, so
the count check is the safeguard; a person looks at the pictures on their pages before they are published.

Reads D:/Olympiad only. Writes ../site/crops/<problem_id>.webp and adds to build/crops.json (with --dry: ../dry_crops_scan/).
Its own earlier pictures are cut again each run; one that no longer passes is removed.
Usage: python crop_scanned.py [--dry]
"""
import csv, json, os, re, sys
from collections import Counter
import pypdfium2 as pdfium
from PIL import Image, ImageChops

ROOT = 'D:/Olympiad'
HERE = os.path.dirname(os.path.abspath(__file__))
SCALE = 2.0
EDGE = int(os.environ.get('SCAN_EDGE', 10 ** 9))
dry = '--dry' in sys.argv
OUT = os.path.join(HERE, '..', 'dry_crops_scan' if dry else 'site/crops')
os.makedirs(OUT, exist_ok=True)
# the scan queue (owner, 2026-12-14): rows whose number was not read, numbered by their position, for a person to check
# in review_tool.py ("Scanned rows"). Never published by this script.
SCANQ = os.path.join(OUT, 'scan_candidates') if dry else os.path.join(HERE, 'review', 'scan_candidates')
os.makedirs(SCANQ, exist_ok=True)

existing = json.load(open(os.path.join(HERE, 'crops.json')))
_rj = os.path.join(HERE, 'crops_rejected.txt')
rejected = {l.split('\t')[0].strip() for l in open(_rj, encoding='utf-8') if l.strip() and not l.startswith('#')}

rows_by_file, wanted = {}, set()
for o in ['BdMO', 'BdPhO']:
    for r in csv.DictReader(open(f'{ROOT}/_maintenance/data/{o}/tag_index.csv', encoding='utf-8-sig')):
        pdf = f'{ROOT}/{o}/{r["source_file"]}'
        rows_by_file.setdefault(pdf, []).append(r)
        if r['text_status'] == 'unreadable' or not r['problem_no'].isdigit(): continue
        if r['round'].startswith('Sample') or re.search(r'solution|answer', r['source_file'], re.I): continue
        if 'ForumPost' in r['round'] or 'SECONDARY_bdmoforum' in r['source_file']: continue
        if r['problem_id'] in rejected: continue
        if r['problem_id'] in existing and not existing[r['problem_id']].get('from', '').startswith('scanned table'): continue
        wanted.add(r['problem_id'])

def scanned(d):
    n = 0
    for i in range(len(d)):
        tp = d[i].get_textpage(); n += tp.count_chars(); tp.close()
    return n < 50 * len(d)

def profile(b, axis):
    """Mean ink (0..1) of each row (axis 0) or column (axis 1) of a binary picture with ink 255."""
    p = b.resize((1, b.height) if axis == 0 else (b.width, 1), Image.BOX)
    return [v / 255 for v in p.get_flattened_data()]

def thicken(b, dx, dy, r=3):
    """Ink spread by up to r pixels along x (dx=1) or y (dy=1): a rule left slightly tilted after straightening still
    lines up in one column or row."""
    out = b
    for k in range(-r, r + 1):
        if k: out = ImageChops.lighter(out, ImageChops.offset(b, k * dx, k * dy))
    return out

def straighten(gray):
    """The page turned by the angle (to 0.05 degree) that makes its row profile sharpest: table rules then lie flat."""
    small = gray.resize((gray.width // 2, gray.height // 2))
    b = small.point(lambda v: 255 if v < 200 else 0)
    def score(a):
        pr = profile(b.rotate(a, resample=Image.NEAREST, fillcolor=0), 0)
        return sum(v * v for v in pr)
    best = max((score(a / 10), a / 10) for a in range(-30, 31, 2))[1]
    best = max((score(round(best + a / 100, 2)), round(best + a / 100, 2)) for a in range(-20, 21, 5))[1]
    return gray.rotate(best, resample=Image.BICUBIC, fillcolor=255), best

def runs(pr, thr, merge=6):
    """Centres of runs of positions whose value is above thr (a rule a few pixels thick is one run)."""
    out, start = [], None
    for i, v in enumerate(pr + [0]):
        if v > thr and start is None: start = i
        if v <= thr and start is not None:
            if out and start - out[-1][1] <= merge: out[-1][1] = i - 1
            else: out.append([start, i - 1])
            start = None
    return out

def count_ink(b, box):
    x0, y0, x1, y1 = box
    if x1 - x0 < 4 or y1 - y0 < 4: return 0
    return b.crop(box).histogram()[255]

def cover(b, lo, hi, minrun=30):
    """For each pixel row of b (binary, ink 255): how much of [lo, hi) is covered by unbroken ink runs of at least minrun
    pixels (0..1). A table rule is one long run; text, even Bangla with its joining headline, breaks between words."""
    W, data, pat, out = b.width, b.tobytes(), re.compile(rb'\xff{%d,}' % minrun), []
    for y in range(b.height):
        row = data[y * W + lo: y * W + hi]
        out.append(sum(m.end() - m.start() for m in pat.finditer(row)) / max(1, hi - lo))
    return out

def read_page(pg, weak=False):
    """The straightened page and its table: (rgb, (left, numr, ansl, right), rows) with rows = [(y0, y1, kind)], kind 'head', 'num',
    'cont' or 'empty'; or (None, reason)."""
    rgb = pg.render(scale=SCALE).to_pil().convert('RGB')
    gray, angle = straighten(rgb.convert('L'))
    rgb = rgb.rotate(angle, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    b = gray.point(lambda v: 255 if v < 150 else 0)
    W, H = b.size
    lb = gray.point(lambda v: 255 if v < 200 else 0)      # rules are often faint grey in these scans
    # a rule is thin: ink on its line with none 6 pixels above or below (text, even the Bangla headline with its letters
    # hanging below, fails this); a dashed or faint rule still scores high
    thin = ImageChops.subtract(thicken(lb, 0, 1, 1), ImageChops.lighter(ImageChops.offset(lb, 0, 6), ImageChops.offset(lb, 0, -6)))
    thin = thicken(thin, 1, 0, 2)
    # weak: a second pass for a page whose row rules are faint dashes (2009 Kishorgonj): 40% instead of 70%. A false
    # rule through a problem leaves an unnumbered rest below it, and a row followed by one is never cut
    T = 0.4 if weak else 0.7
    wide = runs(profile(thin.crop((int(W * 0.1), 0, int(W * 0.9), H)), 0), T)
    if len(wide) < 2: return None, 'no table rules'
    # vertical rules: columns covered over 70% of the table's height (the page turned on its side). A line outside the
    # table (a footer rule, a line under the title) stretches that height: then try leaving out up to two of the
    # outermost wide lines at either end, widest table first, and take the first that has exactly four rules
    tv = thicken(thicken(lb, 1, 0, 3), 0, 1, 2)
    tries = sorted(((ta, tb) for ta in range(3) for tb in range(3) if len(wide) - ta - tb >= 2), key=lambda t: (t[0] + t[1], t))
    for ta, tb in tries:
        ty0, ty1 = wide[ta][0], wide[len(wide) - 1 - tb][1]
        bv = tv.crop((0, ty0, W, ty1 + 1)).transpose(Image.Transpose.TRANSPOSE)
        vr = runs(cover(bv, 0, bv.width, 40), 0.7)
        if (ta, tb) == (0, 0): first = len(vr)
        if len(vr) == 4: break
    if len(vr) != 4: return None, f'{first} vertical rules'
    left, numr, ansl, right = [(a + c) // 2 for a, c in vr]
    # horizontal rules: those wide rows that cover most of the left edge..answer column, and meet a vertical rule
    # (the page footer's line, below the table, meets none)
    vdata = thicken(lb, 1, 0, 3).tobytes()
    def spans(y):   # thin ink over 70% of the left edge..answer column, and across the empty answer column too
        return (profile(thin.crop((left, y, ansl, y + 1)), 0)[0] >= T and
                profile(thin.crop((ansl + 4, y, right - 4, y + 1)), 0)[0] >= T)
    def meets(y):
        def near(x, ys): return sum(1 for yy in ys if 0 <= yy < H and vdata[yy * W + x]) >= 6
        return any(near(x, range(max(0, y - 16), y - 5)) or near(x, range(y + 6, min(H, y + 17))) for x in (left, numr))
    hs = []
    for a, c in wide:
        y = (a + c) // 2
        if any(spans(yy) for yy in range(a, c + 1)) and meets(y): hs.append(y)
    if len(hs) < 2: return None, 'no rows'
    rows = []
    for y0, y1 in zip(hs, hs[1:]):
        if y1 - y0 < 14: continue
        m = 7
        n_ink = count_ink(b, (left + m, y0 + m, numr - m, y1 - m))
        p_ink = count_ink(b, (numr + m, y0 + m, ansl - m, y1 - m))
        a_ink = count_ink(b, (ansl + m, y0 + m, right - m, y1 - m))
        kind = 'head' if a_ink > 40 else ('num' if n_ink > 25 and p_ink > 60 else ('cont' if p_ink > 60 else 'empty'))
        # the left rule runs the row's full height (so the row is inside the table, not the instructions or footer)
        span = range(y0 + 4, y1 - 3)
        walled = sum(1 for yy in span if any(vdata[yy * W + x] for x in (left - 1, left, left + 1))) >= 0.9 * len(span)
        nb = b.crop((left + m, y0 + 3, numr - m, y1 - 3)).getbbox()
        # text that touches the row's top or bottom rule: a rule was found through the text (or a line is cut)
        edge = max(count_ink(b, (numr + m, y0 + 4, ansl - m, y0 + 8)), count_ink(b, (numr + m, y1 - 8, ansl - m, y1 - 4)))
        rows.append({'y0': y0, 'y1': y1, 'kind': kind, 'walled': walled, 'numtop': nb[1] if nb else None, 'a_ink': a_ink, 'edge': edge})
    # how far the table's left rule really reaches: rows not found at its top or bottom leave part of the page unread
    run, best, gap = None, (0, 0), 0
    for yy in range(H):
        on = any(vdata[yy * W + x] for x in (left - 1, left, left + 1))
        if on:
            if run is None: run = yy
            gap = 0
            if yy - run > best[1] - best[0]: best = (run, yy)
        elif run is not None:
            gap += 1
            if gap > 8: run, gap = None, 0
    for r in rows:
        r['top_gap'] = hs[0] - best[0] > 12
        r['bottom_gap'] = best[1] - hs[-1] > 12
    return (rgb, (left, numr, ansl, right), rows), None

def save(img, pid):
    name = re.sub(r'[^A-Za-z0-9_-]', '_', pid) + '.webp'
    img.save(os.path.join(OUT, name), 'WEBP', quality=72, method=6)
    return name

def number_image(rgb, box, h=44, bw=False):
    """The number cell's ink, cropped tight and set after the word "Number" (the recogniser skips a lone digit).
    h: the number's height in pixels; bw: pure black and white (a second try for a number the first did not read)."""
    from PIL import ImageDraw, ImageFont, ImageFilter
    c = rgb.crop(box).convert('L')
    bb = c.point(lambda v: 255 if v < 130 else 0).filter(ImageFilter.MaxFilter(3)).getbbox()
    if not bb: return None
    c = c.crop(bb); c = c.resize((max(1, int(c.width * h / c.height)), h), Image.LANCZOS)
    if bw: c = c.point(lambda v: 0 if v < 150 else 255)
    cv = Image.new('L', (c.width + 400, h + 116), 255)
    ImageDraw.Draw(cv).text((40, 50 + h - 44), 'Number', font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 40), fill=0)
    cv.paste(c, (230, 56))
    return cv

def read_numbers(images):
    """{key: number or None} for {key: picture}, read by Windows' recogniser (ocr_numbers.ps1) in one batch."""
    import subprocess, tempfile, shutil
    tmp = tempfile.mkdtemp(prefix='scan_numbers_')
    try:
        for k, im in images.items(): im.save(os.path.join(tmp, k + '.png'))
        out = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(HERE, 'ocr_numbers.ps1'), '-dir', tmp],
                             capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
    finally: shutil.rmtree(tmp, ignore_errors=True)
    got = {}
    for line in out.splitlines():
        if '\t' not in line: continue
        k, t = line.split('\t', 1)
        t = re.sub(r'^\s*Number\s*', '', t).strip()
        t = t.translate(str.maketrans('lI|!', '1111'))          # "l." and "I" are how a printed 1 is often read
        m = re.fullmatch(r'(\d{1,2})\s*[.):]?', t)
        got[k] = int(m.group(1)) if m else None
    return got

BN_DIGITS = '০১২৩৪৫৬৭৮৯'
def _bn_vec(b, TW=16, TH=20):
    """A glyph (binary, ink 255) as a TWxTH vector, mean removed, unit length (shape only, not size or weight)."""
    b = b.crop(b.getbbox()); w, h = b.size
    tw, th = max(w, int(h * TW / TH)), max(h, int(w * TH / TW))
    c = Image.new('L', (tw, th), 0); c.paste(b, ((tw - w) // 2, (th - h) // 2))
    v = list(c.resize((TW, TH), Image.BOX).get_flattened_data())
    m = sum(v) / len(v); v = [x - m for x in v]; n = sum(x * x for x in v) ** 0.5 or 1
    return [x / n for x in v]
_bn_templates = []
def _bn_load():
    from PIL import ImageDraw, ImageFont
    for f in ['kalpurush.ttf', 'Siyamrupali.ttf', 'Nirmala.ttf']:
        if not os.path.exists('C:/Windows/Fonts/' + f): continue
        font = ImageFont.truetype('C:/Windows/Fonts/' + f, 80)
        for dg in BN_DIGITS:
            im = Image.new('L', (140, 140), 0); ImageDraw.Draw(im).text((20, 10), dg, font=font, fill=255)
            if im.getbbox(): _bn_templates.append((dg, _bn_vec(im)))

def cell_lines(rgb, box):
    """The number cell's ink (binary, ink 255) split at blank pixel rows: [first line, ink pixels below it]."""
    b = rgb.crop(box).convert('L').crop((2, 1, box[2] - box[0] - 1, box[3] - box[1] - 1)).point(lambda v: 255 if v < 140 else 0)
    bb = b.getbbox()
    if not bb: return None, 0
    b = b.crop(bb)
    rows = [b.crop((0, y, b.width, y + 1)).getbbox() is not None for y in range(b.height)]
    if False not in rows: return b, 0
    k = rows.index(False)
    return b.crop((0, 0, b.width, k)), b.crop((0, k, b.width, b.height)).histogram()[255]

def read_bangla(line):
    """A number printed in Bangla digits (১২.): each glyph matched against the digits of the Bangla fonts installed
    with Windows. None unless every digit matches well (score above 0.6) and clearly better than any other digit."""
    if line is None: return None
    if not _bn_templates: _bn_load()
    W, H = line.size
    cols = [line.crop((x, 0, x + 1, H)).getbbox() is not None for x in range(W)] + [False]
    glyphs, s0 = [], None
    for x, c in enumerate(cols):
        if c and s0 is None: s0 = x
        if not c and s0 is not None: glyphs.append(line.crop((s0, 0, x, H)).crop(line.crop((s0, 0, x, H)).getbbox())); s0 = None
    if not glyphs: return None
    hmax = max(g.height for g in glyphs)
    out = ''
    for g in glyphs:
        if g.height <= 0.5 * hmax: continue            # the dot after the number
        v = _bn_vec(g)
        sc = sorted(((sum(a * b for a, b in zip(v, t)), dg) for dg, t in _bn_templates), reverse=True)
        second = next(x for x in sc if x[1] != sc[0][1])
        if sc[0][0] <= 0.6 or sc[0][0] - second[0] <= 0.08: return None
        out += sc[0][1]
    if not 1 <= len(out) <= 2: return None
    return int(out.translate(str.maketrans(BN_DIGITS, '0123456789')))

def confirm(nums):
    """Keep a number only when a neighbouring numbered row agrees (n - 1 just above or n + 1 just below)."""
    for j, r in enumerate(nums):
        r['trusted'] = r['n'] is not None and ((j > 0 and nums[j - 1]['n'] == r['n'] - 1) or (j + 1 < len(nums) and nums[j + 1]['n'] == r['n'] + 1))
    for r in nums:
        if not r['trusted']: r['n'] = None
    return sum(r['trusted'] for r in nums)

tally, result, why, scanq = Counter(), {}, {}, {}
def join(parts):
    """A row picture, with the rest of the problem from the next page below it."""
    if len(parts) == 1: return parts[0]
    img = Image.new('RGB', (max(p.width for p in parts), sum(p.height for p in parts)), 'white'); y = 0
    for p in parts: img.paste(p, (0, y)); y += p.height
    return img
files, cells, cells2 = [], {}, {}
for pdf, rows in sorted(rows_by_file.items()):
    if not any(r['problem_id'] in wanted for r in rows): continue
    try: d = pdfium.PdfDocument(pdf)
    except Exception: continue
    if not scanned(d): d.close(); continue
    def skip(reason, rows=rows):
        for r in rows:
            if r['problem_id'] in wanted and r['problem_id'] not in why: why[r['problem_id']] = reason; tally[reason] += 1
    seq, bad = [], None      # every table row of the file, in order
    for i in range(len(d)):
        got, err = read_page(d[i])
        if err == 'no rows':
            got2, err2 = read_page(d[i], weak=True)
            if not err2: got, err = got2, None
        if err: seq.append({'page': i + 1, 'kind': 'no table'}); continue
        rgb, (left, numr, x1, right), prow = got
        for j, r in enumerate(prow):
            r.update(page=i + 1, box=rgb.crop((left - 2, r['y0'] - 2, x1 + 2, r['y1'] + 3)),
                     pt=[round(v / SCALE, 1) for v in (left - 2, r['y0'] - 2, x1 + 2, r['y1'] + 3)])   # on the straightened page
            if r['kind'] == 'num':
                r['key'] = f'f{len(files)}_r{len(seq)}'
                cb = (left + 5, r['y0'] + 5, numr - 4, r['y1'] - 4)
                im = number_image(rgb, cb)
                if im is not None: cells[r['key']] = im; cells2[r['key']] = number_image(rgb, cb, 64, True)
                line, below = cell_lines(rgb, cb)
                r['bn'], r['below'] = read_bangla(line), below
            seq.append(r)
    d.close()
    files.append((pdf, rows, seq, skip))

read = read_numbers(cells)
read2 = read_numbers({k: v for k, v in cells2.items() if read.get(k) is None})
for k, v in read2.items():
    if v is not None: read[k] = v
for pdf, rows, seq, skip in files:
    # a number read counts only when a neighbouring numbered row agrees (n - 1 just above or n + 1 just below): one
    # misread then neither blocks the file nor names a row wrongly. Numbers are read twice, as English digits and as
    # Bangla digits (the 2010 regionals print ১., ২., ...); the file keeps the reading that confirms more rows, never a mix.
    nums = [r for r in seq if r['kind'] == 'num']
    for r in seq: r['n'] = r.get('bn') if r['kind'] == 'num' else None
    n_bn = confirm(nums); bn_ns = [r['n'] for r in nums]
    for r in seq: r['n'] = read.get(r.get('key')) if r['kind'] == 'num' else None
    n_en = confirm(nums)
    if n_bn > n_en:
        for r, v in zip(nums, bn_ns): r['n'] = v; r['trusted'] = v is not None
    # a number not read (or misread, as "1" for 11) between two confirmed rows: when the rows between are exactly as
    # many as the numbers missing, each takes its number in order. One unread row before a confirmed 2 is problem 1.
    tr = [j for j, r in enumerate(nums) if r['trusted']]
    for i, j in zip(tr, tr[1:]):
        if j - i > 1 and nums[j]['n'] - nums[i]['n'] == j - i:
            for k in range(i + 1, j): nums[k]['n'] = nums[i]['n'] + (k - i); nums[k]['filled'] = True
    if tr and tr[0] == 1 and nums[1]['n'] == 2: nums[0]['n'] = 1; nums[0]['filled'] = True
    # a file that holds several categories numbers each from 1 again, on a new page. Split it where a confirmed
    # number is lower than the one before; the parts are the categories in the order Primary, Junior, Secondary,
    # Higher Secondary. Four parts: each is its category. Fewer: only Primary (always first) and Higher Secondary
    # (always last) can be told. Rows outside the archive's category for this file are left out.
    tr = [r for r in nums if r['trusted']]
    starts = [tr[k]['page'] for k in range(1, len(tr)) if tr[k]['n'] < tr[k - 1]['n']]
    part_cat, lo, hi = None, 1, 10 ** 6
    if starts:
        cats = {x['category'] for x in rows if x['problem_id'] in wanted}
        order = ['Primary', 'Junior', 'Secondary', 'HigherSecondary']
        bounds = [1] + starts
        prevpage = {tr[k]['page'] for k in range(1, len(tr)) if tr[k]['n'] < tr[k - 1]['n'] and tr[k - 1]['page'] == tr[k]['page']}
        part = None
        if len(cats) == 1 and not prevpage and bounds == sorted(set(bounds)):
            c = cats.pop()
            if len(bounds) == 4: part = order.index(c)
            elif c == 'Primary': part = 0
            elif c == 'HigherSecondary': part = len(bounds) - 1
        if part is None: skip('numbers start again (several categories), category part not known'); continue
        part_cat = c
        lo, hi = bounds[part], (bounds[part + 1] if part + 1 < len(bounds) else 10 ** 6)
        for r in nums:
            if not lo <= r['page'] < hi: r['n'] = None
        # the part's first row, unread, just before its confirmed 2, is problem 1
        pn = [r for r in nums if lo <= r['page'] < hi]
        if len(pn) > 1 and pn[0]['n'] is None and pn[1]['n'] == 2 and pn[1]['trusted']: pn[0]['n'] = 1; pn[0]['filled'] = True
    ns =[r['n'] for r in seq if r['n'] is not None]
    if ns != sorted(set(ns)): skip('numbers read out of order or twice'); continue
    # the scan queue: the papers number their rows 1, 2, 3 ... in order. When the file (or its category part) has
    # exactly as many numbered rows as its last problem's number, and every number read or filled equals its row's
    # place, a row whose number was not read takes its place as number, if the archive has that problem. A rule the
    # reader missed (two problems in one row) leaves a row too few, so the count catches it; a guessed row must also
    # have a single line in its number cell (checked below). The archive's count is no guide (it can lack a problem,
    # as 2009 Sylhet Primary has no 7); its last number is. Only ever a candidate: a person checks the printed number.
    # (Trial 2026-12-14: placing rows from the reads on one side only gave 10 wrong rows in 48, all after a missed rule.)
    cats_f = {x['category'] for x in rows}
    cat = part_cat if starts else (next(iter(cats_f)) if len(cats_f) == 1 else None)
    if cat is not None:
        arch = {int(x['problem_no']) for x in rows if x['category'] == cat and x['problem_no'].isdigit()}
        pn = [r for r in nums if lo <= r['page'] < hi]
        nread = sum(r['n'] is not None for r in pn)
        if arch and len(pn) == max(arch) and nread >= 3 and all(r['n'] is None or r['n'] == j + 1 for j, r in enumerate(pn)):
            for j, r in enumerate(pn):
                if r['n'] is None and (j + 1) in arch: r['guess'] = j + 1; r['pos'] = (j + 1, len(pn))
        elif os.environ.get('SCANQ_DEBUG') and any(r['n'] is None for r in pn):
            print('no guess:', os.path.basename(pdf), cat, 'rows', len(pn), 'last no', max(arch, default=None), 'read', [r['n'] for r in pn])
    accepted, rowwhy, queued = {}, {}, {}
    arch_nos = {int(x['problem_no']) for x in rows if x['problem_no'].isdigit()}
    for k, r in enumerate(seq):
        n = r['n']; guessed = False
        if n is None and r.get('guess'): n = r['guess']; guessed = True
        if n is None: continue
        # a guessed row checks its neighbours by their guessed numbers too; a read row exactly as before
        nv = (lambda q: q['n'] if q.get('n') is not None else q.get('guess')) if guessed else (lambda q: q.get('n'))
        pre = 'number not read, and ' if guessed else ''
        if guessed and r.get('below', 0) > 30: rowwhy[n] = pre + 'number cell holds a second line'; continue
        if not r['walled']: rowwhy[n] = pre + 'left rule not along the whole row'; continue
        if r['numtop'] is None or r['numtop'] > 22: rowwhy[n] = pre + 'number not at the top of its cell'; continue
        if r['a_ink'] > 40: rowwhy[n] = pre + 'ink in the answer cell'; continue
        if r['edge'] > EDGE: rowwhy[n] = pre + 'text touches the row rule'; continue
        parts = [r['box']]
        # what follows on the same page: the next problem's row, or the end of the table
        nxt = next((q for q in seq[k + 1:] if q.get('kind') != 'empty' or q['page'] != r['page']), None)
        if nxt is not None and nxt['page'] == r['page']:
            if nxt['kind'] != 'num': rowwhy[n] = pre + 'next row unnumbered'; continue   # not sure where it ends
            # the next row's number, when read, must be n + 1 (else a row is missing, or two rows were merged)
            # (some papers skip a number, as 2007 Junior goes 3, 5: allowed when the archive has none of the numbers
            # skipped either, and the number cell holds nothing else)
            if nv(nxt) is not None and nv(nxt) != n + 1:
                skipped = set(range(n + 1, nv(nxt)))
                if not (nv(nxt) > n + 1 and skipped and not (skipped & arch_nos) and r.get('below', 0) <= 30):
                    rowwhy[n] = pre + 'next row is not the next number'; continue
            # a second line in the number cell may be the next problem's number (a rule between two rows missed):
            # allowed only when the next row is confirmed as n + 1 (the papers' stray marks also land there)
            if nv(nxt) is None and r.get('below', 0) > 30: rowwhy[n] = pre + 'number cell holds a second line'; continue
        elif nxt is not None:
            # last row of its page: the next page must start with the next number, or with the rest of this problem
            # and then the next number
            later = [q for q in seq[k + 1:] if q['page'] == nxt['page'] and q['kind'] not in ('empty', 'head')]
            if not later: rowwhy[n] = pre + 'next page has no rows'; continue
            if r.get('bottom_gap') or later[0].get('top_gap', True): rowwhy[n] = pre + 'page end or next page top not read'; continue
            # a heading row taller than one line may hold the rest of this problem (a missed rule below the heading)
            if any(q['kind'] == 'head' and q['y1'] - q['y0'] > 70 for q in seq[k + 1:] if q['page'] == nxt['page'] and q.get('y0', 0) < later[0].get('y0', 0)):
                rowwhy[n] = pre + 'next page heading row may hold the rest'; continue
            if later[0]['kind'] == 'cont' and later[0]['edge'] > EDGE: rowwhy[n] = pre + 'rest on the next page touches a rule'; continue
            if later[0]['kind'] == 'cont' and later[0]['walled'] and len(later) > 1 and nv(later[1]) == n + 1:
                parts.append(later[0]['box'])
            elif not (later[0]['kind'] == 'num' and nv(later[0]) == n + 1): rowwhy[n] = pre + 'next page does not go on with the next number'; continue
        if nxt is None and r.get('bottom_gap'): rowwhy[n] = pre + 'table end not read'; continue
        if guessed: queued[n] = (r['page'], parts, r['pos'], [r['pt']] + ([later[0]['pt']] if len(parts) > 1 else []),
                                 [r['page']] + ([later[0]['page']] if len(parts) > 1 else []))
        else: accepted[n] = (r['page'], parts, r.get('filled'))
    for n_ in [x for x, w in rowwhy.items() if w.startswith('number not read, and ')]:
        tally['(guessed row not queued: ' + rowwhy.pop(n_)[21:] + ')'] += 1   # its reason stays "number not read"
    for r in rows:
        if r['problem_id'] not in wanted: continue
        n = int(r['problem_no']) if r['problem_no'].isdigit() else None
        if n not in accepted:
            w = 'row: ' + rowwhy.get(n, 'number not read'); why[r['problem_id']] = w; tally[w] += 1
            if n in queued:
                page, parts, (pos, of), pts, pgs = queued[n]
                if r['page'].isdigit() and int(r['page']) != page: continue
                img = join(parts)
                if img.height > 1500 or img.height < 30: continue
                name = re.sub(r'[^A-Za-z0-9_-]', '_', r['problem_id']) + '.webp'
                img.save(os.path.join(SCANQ, name), 'WEBP', quality=72, method=6)
                e = {'f': name, 'w': img.width, 'h': img.height, 'p': pgs[0], 'box': pts[0], 'pdf': pdf, 'guess': n,
                     'why': f'number not read: taken as problem {n} from its place, row {pos} of the {of} numbered rows, where every number read matches its row'}
                if len(pgs) > 1: e.update(p2=pgs[1], box2=pts[1])
                scanq[r['problem_id']] = e; tally['queued for review (number by position)'] += 1
            continue
        page, parts, filled = accepted[n]
        if r['page'].isdigit() and int(r['page']) != page: why[r['problem_id']] = 'disagrees with recorded page'; tally['disagrees with recorded page'] += 1; continue
        img = join(parts)
        if img.height > 1500 or img.height < 30: tally['implausible size'] += 1; why[r['problem_id']] = 'implausible size'; continue
        name = save(img, r['problem_id'])
        result[r['problem_id']] = {'f': name, 'w': img.width, 'h': img.height, 'p': page, 'pdf': pdf,
                                   'from': 'scanned table 2026-12-12' + (' (joined over two pages)' if len(parts) > 1 else '') + (' (number from its neighbours)' if filled else '')}
        tally['cropped'] += 1
print(dict(tally))
# the scan queue is rebuilt whole each run; pictures no longer queued are removed
for fn in os.listdir(SCANQ):
    if fn.endswith('.webp') and fn not in {v['f'] for v in scanq.values()}: os.remove(os.path.join(SCANQ, fn))
json.dump(scanq, open(os.path.join(os.path.dirname(SCANQ), 'scan_candidates.json'), 'w', encoding='utf-8'), indent=0, sort_keys=True)
print('scan queue (number by position, for a person to check):', len(scanq))
json.dump(why, open(os.path.join(HERE, 'scan_fails.json'), 'w'), indent=0, sort_keys=True)
if dry: json.dump(result, open(os.path.join(OUT, 'dry.json'), 'w'), indent=0, sort_keys=True)
dropped = [k for k, v in existing.items() if v.get('from', '').startswith('scanned table') and k not in result]
print('earlier scanned pictures that fail now:', len(dropped), dropped[:20])
if not dry:
    c = json.load(open(os.path.join(HERE, 'crops.json')))
    for k in dropped:
        if os.path.exists(os.path.join(OUT, c[k]['f'])): os.remove(os.path.join(OUT, c[k]['f']))
        del c[k]
    c.update(result)
    json.dump(c, open(os.path.join(HERE, 'crops.json'), 'w'), indent=0, sort_keys=True)
print('pictures written:', len(result))
