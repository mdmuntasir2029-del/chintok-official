"""Scanned table papers whose rows are not ruled apart: cut each problem from its number to the next number.

crop_scanned.py cuts a scanned paper's table row by row, at the horizontal rules. Many 2007-2010 scans have faint,
dashed or missing rules between problems (2009 Kishorgonj Junior: 2 rows found for 12 problems), so their problems
stay uncut. This script reads the same tables (crop_scanned.read_page: straightened page, the four vertical rules) but
finds the problems by their printed numbers instead of by the rules:

1. In the number column, each block of ink (blank pixel rows above and below) is one printed number. Each is read by
   Windows' recogniser as English digits, and matched against the Bangla digits; a file keeps the reading that
   confirms more numbers, never a mix (as crop_scanned.py).
2. A problem n is cut only when its block reads n, the block before it in the file reads n - 1 (or it is the file's
   first block and n is 1), and the block after it reads n + 1 (or it is the file's last block and n is the archive's
   last problem). So no unread or extra block lies on either side: nothing is guessed. The file's numbers must rise
   1, 2, 3 ... without starting again (files holding several categories are left to crop_scanned.py).
3. The picture runs from the blank pixel rows just above its number to the blank rows just above the next number, from
   the table's left edge to the answer column. The answer column must be empty over that height.
4. The last problem on a page ends at the table's bottom rule, and only when the next page's table opens with the next
   number and nothing above it (no part of this problem carried over).

A person sees every new picture on its page before it is committed (CLAUDE.md). Problems that already have a picture,
rejected ones, and those the archive marks unreadable are left alone.
Reads D:/Olympiad only. Writes ../site/crops/<problem_id>.webp and adds to build/crops.json (with --dry: ../dry_crops_numcol/).
With --loose (for crop_loose.py): cuts, with the same checks, only the problems the archive marks unreadable, into
build/review/loose_numcol/ (dry.json lists them) for the owner's best-effort queue; never the site.
Usage: python crop_scanned_numcol.py [--dry] [--loose] [--only id-substring,...]
"""
import json, os, re, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
loose = '--loose' in sys.argv
dry = '--dry' in sys.argv or loose
only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
OUT = os.path.join(HERE, 'review', 'loose_numcol') if loose else os.path.join(HERE, '..', 'dry_crops_numcol' if dry else 'site/crops')
os.makedirs(OUT, exist_ok=True)

# crop_scanned.py's readers (read_page, number_image, read_numbers, cell_lines, read_bangla, scanned, count_ink) and its
# list of wanted problems, loaded without running its cutting (its --dry output folder is only created, not written)
_src_path = os.path.join(HERE, 'crop_scanned.py')
_src = open(_src_path, encoding='utf-8').read()
_src = _src[:_src.index('tally, result, why, scanq = Counter()')]
_argv = sys.argv; sys.argv = ['crop_scanned.py', '--dry']
cs = {'__name__': 'crop_scanned_lib', '__file__': _src_path}
exec(compile(_src, _src_path, 'exec'), cs)
sys.argv = _argv
from PIL import Image
from archive_names import real
pdfium, SCALE = cs['pdfium'], cs['SCALE']
existing = json.load(open(os.path.join(HERE, 'crops.json'), encoding='utf-8'))
wanted = {p for p in cs['wanted'] if p not in existing}
if loose:
    _rj = {l.split('\t')[0].strip() for l in open(os.path.join(HERE, 'crops_rejected.txt'), encoding='utf-8') if l.strip() and not l.startswith('#')}
    wanted = {r['problem_id'] for rs in cs['rows_by_file'].values() for r in rs if r['text_status'] == 'unreadable'
              and r['problem_no'].isdigit() and r['problem_id'] not in existing and r['problem_id'] not in _rj}
if only: wanted = {p for p in wanted if any(o in p for o in only)}
FROM = 'scanned number column 2026-12-15'

def blocks(b, x0, x1, y0, y1):
    """Ink blocks in b (binary, ink 255) between x0..x1 and y0..y1: [(top, bottom)], split at 4 blank pixel rows.
    A thin row of ink across most of the column (a dashed rule) is not ink here."""
    w = x1 - x0; ink = []
    for y in range(y0, y1):
        n = b.crop((x0, y, x1, y + 1)).histogram()[255]
        ink.append(n)
    rows = [0 < n and not (n > 0.6 * w) for n in ink]
    # a rule is thin: drop a full-width row, and a row whose neighbours both are rule rows or blank
    out, s, gap = [], None, 0
    for i, on in enumerate(rows + [False] * 5):
        if on:
            if s is None: s = i
            gap = 0; e = i
        elif s is not None:
            gap += 1
            if gap >= 4: out.append((y0 + s, y0 + e + 1)); s = None
    # keep blocks tall and inky enough to be a number (stray dots and rule stubs are not)
    return [(a, c) for a, c in out if c - a >= 10 and sum(ink[a - y0:c - y0]) >= 40]

def blank_above(b, x0, x1, y, lo, need=3, tol=2, num=None):
    """The lowest y' in (lo, y] where `need` pixel rows in a row are blank (ink <= tol) or a thin rule (ink across
    most of the width, little ink 3 pixels above and below), searching upward; else None. A problem's first line is
    printed level with its number, so callers search only a little above the number (a gap between two lines of the
    previous problem, further up, is no cut)."""
    w = x1 - x0
    def ink(yy): return b.crop((x0, yy, x1, yy + 1)).histogram()[255]
    def ok(yy):
        n = ink(yy)
        if n <= tol: return True
        return n > 0.6 * w and ink(yy - 3) < 0.15 * w and ink(yy + 3) < 0.15 * w
    # num = (x0, x1) of the number column: a row inked across most of both columns is the table's rule between two
    # rows (a dashed or doubled rule that text touches, so no blank rows show); a line of text never fills the
    # number column (2026-12-15)
    def table_rule(yy):
        return ink(yy) > 0.45 * w and max(b.crop((num[0], v, num[1], v + 1)).histogram()[255] for v in (yy - 1, yy, yy + 1)) > 0.45 * (num[1] - num[0])
    run = 0
    for yy in range(y, lo, -1):
        if num and table_rule(yy): return yy
        if ok(yy):
            run += 1
            if run >= need: return yy + need // 2
        else: run = 0
    return None

def read_cols(pg):
    """For a page whose rows crop_scanned.read_page could not find ('no rows'): its first steps only, the straightened
    page, the table's four vertical rules and its top rule. Returns (rgb, (left, numr, ansl, right), top) or None."""
    from PIL import ImageChops
    rgb = pg.render(scale=SCALE).to_pil().convert('RGB')
    gray, angle = cs['straighten'](rgb.convert('L'))
    rgb = rgb.rotate(angle, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    W, H = gray.size
    lb = gray.point(lambda v: 255 if v < 200 else 0)
    thin = ImageChops.subtract(cs['thicken'](lb, 0, 1, 1), ImageChops.lighter(ImageChops.offset(lb, 0, 6), ImageChops.offset(lb, 0, -6)))
    thin = cs['thicken'](thin, 1, 0, 2)
    wide = cs['runs'](cs['profile'](thin.crop((int(W * 0.1), 0, int(W * 0.9), H)), 0), 0.4)
    if len(wide) < 2: return None
    tv = cs['thicken'](cs['thicken'](lb, 1, 0, 3), 0, 1, 2)
    for ta in range(3):
        for tb in range(3):
            if len(wide) - ta - tb < 2: continue
            ty0, ty1 = wide[ta][0], wide[len(wide) - 1 - tb][1]
            bv = tv.crop((0, ty0, W, ty1 + 1)).transpose(Image.Transpose.TRANSPOSE)
            vr = cs['runs'](cs['cover'](bv, 0, bv.width, 40), 0.7)
            if len(vr) == 4: return rgb, tuple((a + c) // 2 for a, c in vr), (wide[ta][0] + wide[ta][1]) // 2
    return None

tally, result, why = Counter(), {}, {}
files, cells, cells2 = [], {}, {}
for pdf, rows in sorted(cs['rows_by_file'].items()):
    if not any(r['problem_id'] in wanted for r in rows): continue
    try: d = pdfium.PdfDocument(real(pdf))
    except Exception: continue
    if not cs['scanned'](d): d.close(); continue
    pages = []
    for i in range(len(d)):
        got, err = cs['read_page'](d[i])
        if err == 'no rows':
            got2, err2 = cs['read_page'](d[i], weak=True)
            if not err2: got, err = got2, None
        if err == 'no rows':
            rc = read_cols(d[i])
            if rc: got, err = (rc[0], rc[1], [{'y0': rc[2], 'y1': rc[2], 'kind': 'rule'}]), None
        if err: pages.append(None); continue
        rgb, (left, numr, ansl, right), prow = got
        b = rgb.convert('L').point(lambda v: 255 if v < 150 else 0)
        # the heading row ("নং | সমস্যা | উত্তর") is the table's first row; a later row with ink in its answer cell is a
        # problem whose figure reaches into that column (the answer check below refuses it)
        body_top = (prow[0]['y1'] if prow[0]['kind'] == 'head' and prow[0]['y1'] - prow[0]['y0'] < 90 else prow[0]['y0']) + 4
        # the table's foot: where its left rule ends (the rows found can stop early when the rules between problems
        # are faint), but never above the last rule found
        g = rgb.convert('L'); W_, H_ = g.size; gd = g.tobytes()
        run, best, gap = None, (0, 0), 0
        for yy in range(H_):
            if any(gd[yy * W_ + x] < 200 for x in (left - 1, left, left + 1)):
                if run is None: run = yy
                gap = 0
                if yy - run > best[1] - best[0]: best = (run, yy)
            elif run is not None:
                gap += 1
                if gap > 8: run, gap = None, 0
        body_bot = max(prow[-1]['y1'], best[1]) - 4
        segs = []
        for a, c in blocks(b, left + 6, numr - 5, body_top, body_bot):
            key = f'f{len(files)}_p{i + 1}_y{a}'
            box = (left + 5, a - 3, numr - 4, c + 3)
            im = cs['number_image'](rgb, box)
            if im is not None: cells[key] = im; cells2[key] = cs['number_image'](rgb, box, 64, True)
            line, below = cs['cell_lines'](rgb, box)
            segs.append({'key': key, 'page': i + 1, 'y0': a, 'y1': c, 'bn': cs['read_bangla'](line), 'below': below})
        pages.append({'rgb': rgb, 'b': b, 'cols': (left, numr, ansl, right), 'top': body_top, 'bot': body_bot, 'ttop': prow[0]['y0'],
                      'head': prow[0]['kind'] == 'head' and prow[0]['y1'] - prow[0]['y0'] < 90,
                      'bottom_gap': prow[-1].get('bottom_gap'), 'segs': segs})
    d.close()
    files.append((pdf, rows, pages))

read = cs['read_numbers'](cells)
read2 = cs['read_numbers']({k: v for k, v in cells2.items() if read.get(k) is None})
for k, v in read2.items():
    if v is not None: read[k] = v

import os as _o
if _o.environ.get('NUMCOL_DEBUG'):
    for pdf, rows, pages in files:
        print(_o.path.basename(pdf), [None if p is None else [(s['y0'], s['y1'], read.get(s['key']), s['bn']) for s in p['segs']] for p in pages])
def ans_ink(b, ansl, right, top, bot):
    ac = b.crop((ansl + 7, top, right - 7, bot)); aw, ah = ac.size; px = ac.load()
    rowk = [sum(1 for x in range(aw) if px[x, y]) for y in range(ah)]
    colk = [sum(1 for y in range(ah) if px[x, y]) for x in range(aw)]
    return sum(1 for y in range(ah) if rowk[y] <= 0.3 * aw for x in range(aw) if px[x, y] and colk[x] <= 0.5 * ah)

def note(pid, reason):
    why[pid] = reason; tally[reason] += 1

for pdf, rows, pages in files:
    mine = [r for r in rows if r['problem_id'] in wanted]
    cats = {r['category'] for r in rows}
    if len(cats) != 1:
        for r in mine: note(r['problem_id'], 'several categories in the file')
        continue
    # an unread block right under a table's top rule is its heading's "নং" (the rule below the heading not found)
    for p in pages:
        if p and p['segs'] and read.get(p['segs'][0]['key']) is None and p['segs'][0]['bn'] is None and p['segs'][0]['y0'] - p['ttop'] < 60:
            p['top'] = p['segs'][0]['y1'] + 4; p['segs'] = p['segs'][1:]; p['head'] = True
    segs = [s for p in pages if p for s in p['segs']]
    # English or Bangla digits, whichever reads more of the file's numbers in sequence
    def seq_ok(ns): return sum(1 for j in range(len(ns)) if ns[j] is not None and ((j > 0 and ns[j - 1] == ns[j] - 1) or (j + 1 < len(ns) and ns[j + 1] == ns[j] + 1)))
    en = [read.get(s['key']) for s in segs]; bn = [s['bn'] for s in segs]
    ns = bn if seq_ok(bn) > seq_ok(en) else en
    # a number counts only when a neighbouring block agrees (n - 1 just before or n + 1 just after): a misread
    # ("1" for 12) then names no block
    # (or, across one unread block, n - 2 two blocks before or n + 2 two blocks after: 8, ?, 10, ?, 12)
    def agrees(j, n):
        for dd in (-2, -1, 1, 2):
            if 0 <= j + dd < len(ns) and ns[j + dd] == n + dd and (abs(dd) == 1 or ns[j + dd // 2] is None): return True
        return False
    ns = [n if n is not None and agrees(j, n) else None for j, n in enumerate(ns)]
    # a single unread number between n - 1 and n + 1 is n; an unread first number before a 2 is 1 (as crop_scanned.py)
    ns = list(ns); filled = set()
    for j in range(len(ns)):
        if ns[j] is None and j + 1 < len(ns) and ns[j + 1] is not None and ((j > 0 and ns[j - 1] == ns[j + 1] - 2) or (j == 0 and ns[j + 1] == 2)):
            ns[j] = ns[j + 1] - 1; filled.add(j)
    known = [n for n in ns if n is not None]
    if known != sorted(set(known)):
        for r in mine: note(r['problem_id'], 'numbers read out of order or twice')
        continue
    arch = {int(r['problem_no']): r for r in rows if r['problem_no'].isdigit()}
    last_no = max(arch) if arch else None
    for k, s in enumerate(segs):
        n = ns[k]
        if n is None or n not in arch or arch[n]['problem_id'] not in wanted: continue
        pid = arch[n]['problem_id']
        if not ((k == 0 and n == 1) or (k > 0 and ns[k - 1] == n - 1)): note(pid, 'number before it not read as n - 1'); continue
        # a filled number's neighbours must be read, not filled themselves
        if k in filled and ((k > 0 and k - 1 in filled) or k + 1 in filled): note(pid, 'two numbers in a row not read'); continue
        if not ((k + 1 < len(segs) and ns[k + 1] == n + 1) or (k + 1 == len(segs) and n == last_no)): note(pid, 'number after it not read as n + 1'); continue
        if s['below'] > 30: note(pid, 'number cell holds a second line'); continue
        pg = pages[s['page'] - 1]; b = pg['b']; left, numr, ansl, right = pg['cols']; part2 = None
        px0, px1 = numr + 6, ansl - 6
        # top: blank rows just above the number (its first line may stand a little higher than the number)
        top = blank_above(b, px0, px1, s['y0'] - 1, max(pg['top'] - 6, s['y0'] - 16), num=(left + 6, numr - 5))
        if top is None:
            if s['y0'] - pg['top'] < 30: top = pg['top'] - 3
            else: note(pid, 'no blank row above its number'); continue
        nx = segs[k + 1] if k + 1 < len(segs) else None
        if nx is not None and nx['page'] == s['page']:
            bot = blank_above(b, px0, px1, nx['y0'] - 1, nx['y0'] - 16, num=(left + 6, numr - 5))
            if bot is None or bot <= s['y1']: note(pid, 'no blank row above the next number'); continue
        else:
            # last on its page: to the table's bottom rule, if the next page opens with the next number
            bot = pg['bot'] + 3
            if nx is not None:
                np_ = pages[nx['page'] - 1]
                if nx['page'] != s['page'] + 1: note(pid, 'next number not on the next page'); continue
                if np_['segs'][0] is not nx: note(pid, 'next page does not open with the next number'); continue
                nb = np_['b']; nl, nr_, na, _ = np_['cols']
                # between the next page's top rule and its first number: only the heading line ("সমস্যা"). A second
                # line of text there is this problem carried over (its row can merge with the heading row)
                # (the heading is one short word in the middle of the column; a carried-over line starts at its left
                # edge, and can stand so close under the heading that the two read as one block)
                _lead = sum(n_ for n_ in (nb.crop((nr_ + 6, yy, nr_ + 60, yy + 1)).histogram()[255] for yy in range(np_['ttop'] + 3, max(np_['ttop'] + 3, nx['y0'] - 6))) if n_ < 40)
                if len(blocks(nb, nr_ + 6, na - 6, np_['ttop'] + 3, nx['y0'] - 6)) > 1 or np_['ttop'] + 3 >= nx['y0'] - 6 or _lead > 30:
                    # carried over: join the rest, from under the next page's heading to the blank rows above the next
                    # number, only when that heading was found (else its text could be taken for the rest)
                    if not np_['head']: note(pid, 'continues on the next page, heading not found'); continue
                    top2 = np_['top'] - 3
                    # the cut under the heading must be a blank or ruled row
                    if blank_above(nb, nr_ + 6, na - 6, top2 + 2, top2 - 6) is None: note(pid, 'continues on the next page, heading not clear of the rest'); continue
                    bot2 = blank_above(nb, nr_ + 6, na - 6, nx['y0'] - 1, nx['y0'] - 16, num=(nl + 6, nr_ - 5))
                    if bot2 is None or bot2 <= top2 + 10 or not blocks(nb, nr_ + 6, na - 6, top2, bot2): note(pid, 'continues on the next page, rest not found'); continue
                    if ans_ink(nb, na, np_['cols'][3], top2, bot2) > 120: note(pid, 'ink in the answer cell'); continue
                    # the two pages must be printed at the same size (a smaller next page makes a picture in two scales)
                    if abs((na - nr_) / (ansl - numr) - 1) > 0.15: note(pid, 'continues on a page printed at another size'); continue
                    part2 = (np_, top2, bot2)
            else:
                # the file's last problem: nothing may follow it on a later page's table
                if any(p for p in pages[s['page']:] if p and p['segs']): note(pid, 'numbers follow on a later page'); continue
        # the answer cell's ink, leaving out rows of a rule crossing it (ink over most of the cell's width)
        # and columns of a rule running down it; then scan specks stay well under a printed answer ("100", "(c)")
        if ans_ink(b, ansl, right, top, bot) > 120:
            note(pid, 'ink in the answer cell')
            if dry: os.makedirs(os.path.join(OUT, 'fail_ans'), exist_ok=True); pg['rgb'].crop((left - 2, top, right + 2, bot)).save(os.path.join(OUT, 'fail_ans', pid + '.png'))
            continue
        if b.crop((px0, top, px1, bot)).histogram()[255] < 300: note(pid, 'no content'); continue
        if not 30 <= bot - top <= 1400: note(pid, 'implausible size'); continue
        rp = arch[n]['page']
        if rp.isdigit() and int(rp) != s['page']: note(pid, 'disagrees with recorded page'); continue
        img = pg['rgb'].crop((left - 2, top, ansl + 2, bot))
        if part2:
            np_, top2, bot2 = part2; l2, _, a2, _ = np_['cols']
            im2 = np_['rgb'].crop((l2 - 2, top2, a2 + 2, bot2))
            j = Image.new('RGB', (max(img.width, im2.width), img.height + im2.height), 'white'); j.paste(img, (0, 0)); j.paste(im2, (0, img.height)); img = j
        name = re.sub(r'[^A-Za-z0-9_-]', '_', pid) + '.webp'
        img.save(os.path.join(OUT, name), 'WEBP', quality=72, method=6)
        result[pid] = {'f': name, 'w': img.width, 'h': img.height, 'p': s['page'], 'pdf': pdf, 'from': FROM,
                       'box': [round(v / SCALE, 1) for v in (left - 2, top, ansl + 2, bot)]}
        if part2: result[pid].update(p2=s['page'] + 1, box2=[round(v / SCALE, 1) for v in (l2 - 2, top2, a2 + 2, bot2)])
        tally['cropped'] += 1
    # a file with an answer printed in any problem's answer cell prints its answers: none of its problems is cut
    if any(why.get(r['problem_id']) == 'ink in the answer cell' for r in rows):
        for r in rows:
            if r['problem_id'] in result:
                os.remove(os.path.join(OUT, result.pop(r['problem_id'])['f'])); tally['cropped'] -= 1
                note(r['problem_id'], 'file prints answers')
    for r in mine:
        if r['problem_id'] not in result and r['problem_id'] not in why: note(r['problem_id'], 'number not found in the number column')

print(dict(tally))
json.dump(why, open(os.path.join(OUT if dry else HERE, 'numcol_fails.json'), 'w'), indent=0, sort_keys=True)
if dry: json.dump(result, open(os.path.join(OUT, 'dry.json'), 'w'), indent=0, sort_keys=True)
else:
    c = json.load(open(os.path.join(HERE, 'crops.json'), encoding='utf-8'))
    c.update(result)
    json.dump(c, open(os.path.join(HERE, 'crops.json'), 'w'), indent=0, sort_keys=True)
print('pictures written:', len(result))
