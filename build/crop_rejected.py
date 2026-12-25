"""Re-cuts of rejected problems by their page's layout (owner, 2026-12-18: "add rules for the 33 that got no new cut").

crop_problems.py cuts a problem from its number down to the next number. For some rejected problems that gives the
same cut every time, because the fault lies in the page's layout, not in the numbers:
  - a figure printed beside two problems (BdPhO 2025 regional multiple-choice pages: the figure of problem 3 starts
    beside the last line of problem 2), so the top or the foot of one problem's figure sits in the other's cut;
  - a figure printed above its own number (BdPhO 2018 regional sets: the graphs above "7.", a figure in its own frame
    between problem 2 and problem 3, which belongs to problem 3);
  - a problem's English half printed under its table row (BdMO 2023 regional Junior P07);
  - a line of the next problem printed just above its number (BdMO 2006 National Secondary P10, "f(x) = x if x >= 0");
  - a titled problem, an "Answer:" box or a "Rough Sheet" label under the last problem on a page.

This script takes each rejected problem that has no re-cut and no picture, finds its own number on the page of its
rejected cut (with none recorded: of its best-effort cut in review/loose.json, or of this script's own last re-cut), and
builds its region from the page's text lines and drawings (paths, pictures and form objects):
  1. its lines: from its number down to the next number, stopping at an "Answer:" / "Rough Sheet" label or a titled
     heading; a last line that sits much nearer the next number than this problem's own lines belongs to the next;
  2. its figures: a drawing whose middle lies in its band; a drawing in its own frame (or with no text between it and
     the number) above its number; never a drawing whose middle lies in another problem's band;
     a figure above it goes to the problem above when that one refers to a figure and has none of its own; a box
     around an "Answer:" label, a "Part B" heading and the page head (logos) are nobody's;
  3. the box holds its lines and figures; anything of another problem inside the box (a line, a figure, a figure's
     labels) is painted white, and the cut is refused if that would touch any of its own ink.
  4. a problem that runs onto the next page (no next number below it, and the next page does not start with the next
     number) is joined to its rest there (rest()): the rest starts below the next page's head (logos, which start at
     the very top of the page; the lines inside a logo's width and box; lines repeating the page before, such as a
     running head or the paper's title; a table's header row) and ends at the next number, an "Answer:" label or a
     heading, above the page footer, at the first blank band of more than 40 pt; the parts are stacked one above the
     other. It is refused when the next page prints the problem's number again, when the problem runs over more than
     two pages, or when nothing readable of it is there.
It is refused (no cut) when no text line starts beside its number (a number centred beside its row, the 2021
bilingual rows), when it has no text (a row left empty in the paper), and for every problem rejected for an answer
showing, forum markup, a misread layout or for not standing alone. A cut within 4 pt of a rejected cut is not offered.

A cut goes to the review tool's "Re-cuts of rejected problems" queue (build/review/recuts.json, marked
src = crop_rejected.py), never to the site; crop_problems.py keeps these entries. Run after crop_problems.py
--all-rejected. Usage: python crop_rejected.py [--dry] [--only id1,id2]
"""
import json, os, re, sys
import pypdfium2 as pdfium
from PIL import Image, ImageDraw
from pdf_lines import page_lines
from archive_names import real

HERE = os.path.dirname(os.path.abspath(__file__)); REV = os.path.join(HERE, 'review')
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SCALE = 2.4
OUT = os.path.join(REV, 'recuts'); QF = os.path.join(REV, 'recuts.json')
BN = str.maketrans('০১২৩৪৫৬৭৮৯', '0123456789')
NUM = re.compile(r'^\s*(?:Q\s*|Problem\s+)?([0-9০-৯]{1,2})\s*(?:[.)।:]|\s|$)')
STOP = re.compile(r'(?i)^\s*(answer\s*:?|rough\s+sheet|ans\s*:)\s*$|^\s*Part\s*[-–:]?\s*[A-D]\b')
# never cut again: an answer printed or showing, forum markup, a misread row layout, no problem printed. "the next answer
# box" (a blank box for writing in) is not an answer (BdPhO 2024 Set 1 B P02)
NEVER = re.compile(r'(?i)prints (worked )?answers|shows (the )?answer|answer (showing|as )|forum|markup|number centred|takes the next problem|no question|stand alone|shared setup')


def abspdf(p):
    p = p.replace('\\', '/')
    return p if re.match(r'^[A-Za-z]:/', p) else os.path.join(ROOT, p)


def drawings(pg, W, H):
    """Drawings as boxes (top-origin), page-wide frames apart: (figures, frames)."""
    figs, frames = [], []
    for ob in pg.get_objects(max_depth=4):
        # paths, pictures and form objects (BdPhO 2018 Set 2 C P03: the ball-and-stone figure is one form object)
        if ob.type not in (2, 3, 5): continue
        try: l, b, r, t = ob.get_pos() if hasattr(ob, "get_pos") else ob.get_bounds()
        except Exception: continue
        w, h = r - l, t - b
        # a page-size scan is not a figure; a wide, low picture is (BdMO 2006 National Primary P09: the folded papers)
        if h > H * 0.8 or (ob.type in (3, 5) and w > W * 0.6 and h > H * 0.3): continue
        if ob.type == 2 and w > W * 0.5:
            if h > 15: frames.append((l, H - t, r, H - b))
            continue
        if ob.type == 2 and (w < 1.5 or h < 1.5) and max(w, h) > 60: continue     # a rule or a frame's side
        if w < 3 and h < 3: continue
        figs.append([l, H - t, r, H - b])
    # one figure = drawings that touch or nearly touch
    figs.sort(key=lambda f: f[1]); merged = []
    for f in figs:
        for m in merged:
            if f[0] < m[2] + 5 and f[2] > m[0] - 5 and f[1] < m[3] + 5 and f[3] > m[1] - 5:
                m[0], m[1], m[2], m[3] = min(m[0], f[0]), min(m[1], f[1]), max(m[2], f[2]), max(m[3], f[3]); break
        else: merged.append(list(f))
    changed = True
    while changed:
        changed = False
        for i in range(len(merged)):
            for j in range(i + 1, len(merged)):
                a, b = merged[i], merged[j]
                if a[0] < b[2] + 5 and a[2] > b[0] - 5 and a[1] < b[3] + 5 and a[3] > b[1] - 5:
                    merged[i] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]; merged.pop(j); changed = True; break
            if changed: break
    big = [m for m in merged if m[2] - m[0] > 30 and m[3] - m[1] > 25]
    # a small piece near a figure (an axis, an arrow, a label's tick) is part of it (BdPhO 2025 Set 6 D P04: the
    # compass's lower axis, drawn apart from the rest)
    for m in merged:
        if m in big: continue
        near = [b for b in big if overlap(m, b, 15)]
        if near:
            b = near[0]; b[0], b[1], b[2], b[3] = min(b[0], m[0]), min(b[1], m[1]), max(b[2], m[2]), max(b[3], m[3])
    return [tuple(m) for m in big], frames


def inside(l, f, pad=3):
    return l[0] >= f[0] - pad and l[2] <= f[2] + pad and l[1] >= f[1] - pad and l[3] <= f[3] + pad


def overlap(a, b, pad=0):
    return a[0] < b[2] + pad and a[2] > b[0] - pad and a[1] < b[3] + pad and a[3] > b[1] - pad


def label(l):
    """A figure's label or axis caption: a few short words."""
    t = l[4].strip()
    return len(t.split()) <= 3 and not re.search(r'\w{6}', t) and not re.match(r'\(?[A-Ea-e]\)', t) and not NUM.match(t)


def infig(l, f):
    """A text line that is part of a figure: inside it, or a label just outside its drawn edge."""
    return inside(l, f) or (label(l) and overlap(l, f, 8))


def titled(l, W, below):
    t = l[4].strip()
    return (below and 1 <= len(t.split()) <= 6 and abs((l[0] + l[2]) / 2 - W / 2) < W * 0.08 and re.match(r'[A-Z]', t)
            and not re.search(r'[.?!:;,)\]=]\s*$', t) and all(w[:1].isupper() for w in t.split() if len(w) > 3)
            # a word, never an option (BdPhO 2024 Set 3 D P08: the option "C) m" in a maths font, near the page's middle)
            and re.search(r'[A-Za-z]{4}', t) and not re.match(r'\(?[A-Ea-e]\)', t))


def cut(pid, rec):
    """(image, box, page, note) or (None, reason)."""
    no = int(re.search(r'_P(\d+)$', pid).group(1))
    rb = rec['rejected_boxes'][-1]
    page, box0 = rb[0], rb[1]      # a rejected cut over two pages starts on its first page
    doc = pdfium.PdfDocument(real(abspdf(rec['pdf']))); pg = doc[page - 1]
    # a line is split at a wide gap: a figure's label printed on the text's row is not the text (BdPhO 2025 Set 4 D
    # P02: the square's corner label "M" at the end of the options line)
    W, H = pg.get_size(); lines = page_lines(pg, split_gap=18)[0]
    nums = []
    for i, l in enumerate(lines):
        m = NUM.match(l[4])
        if m: nums.append((int(m.group(1).translate(BN)), i, l))
    own = [n for n in nums if n[0] == no and abs(n[2][1] - box0[1]) < 40]
    if not own: return None, 'own number not found near the rejected cut'
    _, oi, ol = min(own, key=lambda n: abs(n[2][1] - box0[1]))
    if ol[3] - ol[1] > 40:
        # a number line merged with tall maths reports a top above its text (BdMO 2023 regional Junior P07, under the
        # table heading): it starts below any line it runs over
        top = max([ol[1]] + [l[3] + 1 for l in lines if l is not ol and l[1] < ol[1] + 2 and ol[1] < l[3] < ol[1] + 30])
        ol = (ol[0], top, ol[2], ol[3], ol[4]); lines[oi] = ol
    oy = ol[1]
    # the text starts beside its number (a number alone, centred beside its row, is another layout)
    if not (len(ol[4].strip()) > 4 or any(abs(l[1] - oy) < 6 and l[0] > ol[2] for l in lines if l is not ol)):
        return None, 'no text beside its number'
    # the next number is aligned with this one or has text beside it (BdMO 2009 National P08: a fraction's denominator
    # "9" under "x²", 24 pt to the right; a table's number column is aligned)
    beside = lambda n: len(n[2][4].strip()) > 4 or any(abs(l[1] - n[2][1]) < 6 and l[0] > n[2][2] for l in lines if l is not n[2])
    nx = [n for n in nums if n[0] == no + 1 and n[2][1] > oy + 5 and abs(n[2][0] - ol[0]) < 25
          and (abs(n[2][0] - ol[0]) < 12 or beside(n))]
    ny = min(n[2][1] for n in nx) if nx else None
    figs, frames = drawings(pg, W, H)
    # its lines; a line reaching below the top of the next number's line is the next problem's (BdMO 2006 National
    # Secondary P10: "f(x) = x if x >= 0", the first row of Q11's definition, printed above "Q11.")
    mine = [l for l in lines if l[1] >= oy - 2 and (ny is None or (l[1] < ny - 1 and l[3] <= ny + 1) or l is ol)
            and (ny is None or l[3] < ny + 30 or l is ol)]
    # a numerator or a tall sign starting just above the number's row, beside it, is that row's (BdMO 2010 National
    # Secondary P03: "|x²−1|" over "x − 2" on the first line); a long line there is the problem above's (BdPhO 2020
    # Set 6 A P03: option d. of problem 2)
    mine = sorted(mine + [l for l in lines if l not in mine and oy - 20 < l[1] < oy - 2 and l[3] > oy + 2 and l[0] > ol[0] + 40
                         and l[2] - l[0] < 120],
                  key=lambda l: (l[1], l[0]))
    # stop at an answer box label, a rough-sheet label or a titled heading
    stop_y = H
    for i, l in enumerate(mine):
        if STOP.match(l[4]) or titled(l, W, i < len(mine) - 1):
            stop_y = l[1]; mine = mine[:i]; break
    # the page foot (a page number, a date line) is nobody's
    # (a short line low on the page, set apart from the text above it; BdMO 2006 National Primary P10's last line
    # "original triangle to be 1m." runs on at the usual spacing and is kept)
    # (pieces of one footer row, a date and a school's name, are measured against the lines above that row)
    above = lambda l, ls: max([r[3] for r in ls if r[1] < l[1] - 5], default=0)
    mine = [l for l in mine if not (l[1] > H * 0.9 and len(l[4].split()) <= 8 and l[1] - above(l, mine) > 8)]
    if ny is None and page < len(doc):
        # the last problem on a page: it goes on over the page unless the next page's first line of text is numbered
        nl = [l for l in page_lines(doc[page])[0] if len(l[4].split()) >= 3 and l[1] < H * 0.9]
        m = NUM.match(nl[0][4]) if nl else None
        # ... and no drawing comes before that number (data or graphs of this problem; BdPhO 2020 Set 2 B P05);
        # otherwise its rest is joined from the top of the next page (rest() below)
        cont = (not m or int(m.group(1).translate(BN)) != no + 1
                or any(f[3] >= H * 0.1 and f[1] < nl[0][1] for f in drawings(doc[page], W, H)[0]))
    else: cont = False
    if stop_y < H: cont = False      # an "Answer:" label or a heading ended it on this page
    if not [l for l in mine if re.search(r'\w{3}', l[4]) and l is not ol] and len(ol[4].strip()) < 6: return None, 'no text'
    end = (ny - 1) if ny is not None else max(l[3] for l in mine) + 1
    # figures: own by their middle; above the number when nothing but its frame lies between; never another's
    def framed_alone(f):
        fr = [r for r in frames if inside(f, r, 2)]
        return fr and not any(inside(n[2], r, 2) for r in fr for n in nums)
    def framed_with_own(f):
        return any(inside(f, r, 2) and inside(ol, r, 2) for r in frames)
    prev_text = max([l[3] for l in lines if l[3] < oy - 2 and not any(infig(l, f) for f in figs) and re.search(r'\w{3}', l[4])], default=0)
    # the problem above: when it refers to a figure and has none in its own band, a figure between it and this number is
    # its figure (BdPhO 2023 Set 1 A P07: problem 6's juggler, in its own row above "7")
    pv = [n for n in nums if n[0] == no - 1 and n[2][1] < oy - 5 and abs(n[2][0] - ol[0]) < 25]
    pvy = max((n[2][1] for n in pv), default=None)
    def prev_wants(f):
        if pvy is None: return False
        txt = ' '.join(l[4] for l in lines if pvy - 2 <= l[1] < f[1])
        return (re.search(r'(?i)figure|diagram|shown|চিত্র|ছবি', txt)
                and not any(g is not f and pvy - 2 <= (g[1] + g[3]) / 2 < f[1] for g in figs))
    own_f, other_f = [], []
    # an answer box starts at its "Answer:" label (BdPhO 2024 Set 3 B P08: drawn merged with the options row above it),
    # and a box that holds an "Answer:" label is nobody's (BdPhO 2024 Set 4 B P04: problem 3's box above "4.")
    figs = [(f[0], max(f[1], stop_y - 4), f[2], f[3]) if f[1] < stop_y - 4 < f[3] else f for f in figs]
    for f in figs:
        if any(STOP.match(l[4]) and inside(l, f) for l in lines): other_f.append(f); continue
        if f[3] <= oy + 2 and prev_wants(f): other_f.append(f); continue
        mid = (f[1] + f[3]) / 2
        if f[3] < H * 0.1: other_f.append(f); continue      # the page head (logos) is nobody's
        if f[3] >= stop_y: other_f.append(f); continue      # the answer box around or under an "Answer:" label
        if oy - 2 <= mid < end and not (framed_alone(f) and ny is not None and f[1] > max([l[3] for l in mine] or [oy])):
            own_f.append(f)
        elif f[3] <= oy + 2 and f[1] >= prev_text - 2 and (framed_alone(f) or framed_with_own(f)
                                                            or not any(prev_text < l[1] < oy - 2 for l in lines if not infig(l, f) and not label(l))):
            own_f.append(f)
        else: other_f.append(f)
    # a label-like piece next to another problem's figure stays this problem's when it sits on a row of this problem's
    # text (BdPhO 2025 Set 4 D P15: option (E)'s value "(ρV)²/M − M", printed beside the top of problem 16's figure)
    near = lambda l: any(infig(l, f) for f in other_f)
    plain = [l for l in mine if not near(l)]
    mine = [l for l in mine if not near(l) or (not any(inside(l, f) for f in other_f)
                                                and any(r[1] < l[3] - 2 and r[3] > l[1] + 2 for r in plain))]
    # a last line much nearer the next number than this problem's own lines and figures belongs to the next
    if ny is not None and len(mine) > 1:
        last = mine[-1]; above = max([l[3] for l in mine[:-1]] + [f[3] for f in own_f if f[3] <= last[1] + 1])
        if last[1] - above > 15 and ny - last[3] < 12 and not any(infig(last, f) for f in own_f): mine = mine[:-1]
    if not mine: return None, 'no text'
    y0 = min([oy] + [l[1] for l in mine] + [f[1] for f in own_f]) - 3
    y1 = max([l[3] for l in mine] + [f[3] for f in own_f]) + 3
    x0 = max(0, min([l[0] for l in mine] + [f[0] for f in own_f]) - 6)
    x1 = min(W, max([l[2] for l in mine] + [f[2] for f in own_f]) + 6)
    bx = (x0, y0, x1, y1)
    if not rec.get('_nobox') and all(abs(a - b) <= 4 for a, b in zip(bx, box0)):
        return None, 'same as the rejected cut'
    for rbx in ([] if rec.get('_nobox') else rec['rejected_boxes']):
        if rbx[0] == page and rbx[1] and all(abs(a - b) <= 4 for a, b in zip(bx, rbx[1])): return None, 'same as a rejected cut'
    # everything of another problem inside the box is painted white; never over this problem's own ink
    ownink = mine + [tuple(f) + ('',) for f in own_f]
    # a label-like piece above its number on a row with another problem's text is that text's (BdPhO 2025 Set 4 D
    # P16: problem 15's last option "(ρV)²/M − M", printed beside the top of problem 16's figure)
    def ownlabel(l):
        if not any(infig(l, f) for f in own_f): return False
        if l[3] > oy - 2: return True
        return not any(r is not l and r[1] < l[3] - 2 and r[3] > l[1] + 2 and not any(infig(r, f) for f in own_f) for r in lines)
    foreign = [l for l in lines if overlap(l, bx) and l not in mine and not ownlabel(l)]
    foreign += [tuple(f) + ('',) for f in other_f if overlap(f, bx)]
    # another problem's text over this problem's text or figure, or its figure over this problem's figure: no cut.
    # Its figure's box may graze this problem's text by a few points (the box holds white margin): the text is kept
    for fb in foreign:
        if any(overlap(fb, o, -2) for o in ownink if fb[4] or not o[4]): return None, 'another problem\'s ink touches its own'
    img = pg.render(scale=SCALE, crop=(x0, H - y1, W - x1, y0)).to_pil().convert('RGB')
    px = lambda b: (int((b[0] - x0 - 1) * SCALE), int((b[1] - y0 - 1) * SCALE), int((b[2] - x0 + 1) * SCALE), int((b[3] - y0 + 1) * SCALE))
    if foreign:
        keep = img.copy(); d = ImageDraw.Draw(img)
        px = lambda b: (int((b[0] - x0 - 1) * SCALE), int((b[1] - y0 - 1) * SCALE), int((b[2] - x0 + 1) * SCALE), int((b[3] - y0 + 1) * SCALE))
        for fb in foreign: d.rectangle(px(fb), fill='white')
        for o in mine:
            if any(overlap(o, fb) for fb in foreign if not fb[4]): img.paste(keep.crop(px(o)), px(o)[:2])
    if any(f[1] < oy - 4 for f in own_f):
        # with a figure above its number, above the number only its own figures and their labels are kept (another problem's fraction bars and
        # small marks are drawings too small to be found as figures)
        keep = img.copy(); ImageDraw.Draw(img).rectangle((0, 0, img.width, int((oy - 2 - y0) * SCALE)), fill='white')
        for o in [tuple(f) + ('',) for f in own_f] + [l for l in lines if l[1] < oy - 2 and overlap(l, bx) and ownlabel(l)]:
            if o[1] < oy - 2:
                b = (max(0, int((o[0] - x0 - 2) * SCALE)), max(0, int((o[1] - y0 - 2) * SCALE)), int((o[2] - x0 + 2) * SCALE), int((min(o[3], oy - 2) - y0 + 2) * SCALE))
                img.paste(keep.crop(b), b[:2])
        d = ImageDraw.Draw(img)
        for fb in foreign:
            if fb[4] and fb[1] < oy - 2: d.rectangle(px(fb), fill='white')
        foreign = foreign or ['above']
    note = ('another problem\'s text or figure painted white inside the box' if foreign else '')
    p2 = box2 = None
    if cont:
        r2 = rest(doc, page, no, W, H)
        if r2[0] is None: doc.close(); return None, r2[1]
        img2, box2, note2 = r2; p2 = page + 1
        for rbx in ([] if rec.get('_nobox') else rec['rejected_boxes']):
            if rbx[0] == page and rbx[1] and rbx[2] == p2 and rbx[3] and all(abs(a - b) <= 4 for a, b in zip(bx + box2, list(rbx[1]) + list(rbx[3]))):
                doc.close(); return None, 'same as a rejected cut'
        # the two parts one under the other, each at its place across the page, a white gap between
        left = min(x0, box2[0]); gap = int(8 * SCALE)
        out = Image.new('RGB', (int((max(x1, box2[2]) - left) * SCALE) + 1, img.height + gap + img2.height), 'white')
        out.paste(img, (int((x0 - left) * SCALE), 0)); out.paste(img2, (int((box2[0] - left) * SCALE), img.height + gap))
        img = out; note = '; '.join(n for n in ('runs onto the next page: its rest joined below', note, note2) if n)
        box2 = [round(v) for v in box2]
    doc.close()
    return img, [round(v) for v in bx], page, note, p2, box2


def rest(doc, page, no, W, H):
    """The rest of problem `no` at the top of the page after `page`: (image, box, note) or (None, reason)."""
    pg = doc[page]; lines = page_lines(pg, split_gap=18)[0]; figs, _ = drawings(pg, W, H)
    # the page head: logos and the words printed with them are nobody's; so are lines in the page's upper part that repeat
    # a line of the page before (a paper's title, a running head: BdMO 2019 Dhaka Junior P07, BdMO 2026 regional P06) and
    # a table's header row ("নং সমস্যা উত্তর"); the rest starts below the lowest of them
    # (a logo starts at the very top; its box can reach well down beside the first line of the rest: BdPhO 2024 Set1 B,
    # whose logo box ends at 117 pt with option D) at 101 pt beside it)
    head = [f for f in figs if f[1] < H * 0.08 and f[3] < H * 0.2]
    seen = {re.sub(r'\s+', ' ', l[4]).strip() for l in page_lines(doc[page - 1], split_gap=18)[0]}
    # (only at the very top: down to the first line of text that is neither, nor printed with a logo, within its width;
    # a one-word piece there, with two more in its row, is a table's header cell, read garbled in some fonts: BdMO 2019
    # Dhaka, "িংা সমসযা উততি"; an option's "e." beside its formula is not: BdPhO 2021 National B P02)
    withlogo = lambda l: any(l[0] > f[0] - 10 and l[2] < f[2] + 10 and l[1] < f[3] for f in head)   # (starts inside its box: option D's "না)" just below it is not: BdPhO 2024 Set1 B P02)
    cell = lambda l: len(l[4].split()) <= 1 and sum(1 for r in lines if r is not l and abs(r[1] - l[1]) < 5 and len(r[4].split()) <= 1) >= 2
    start = 0
    for l in sorted(lines, key=lambda l: l[1]):
        if l[1] > H * 0.4: break
        if withlogo(l): continue
        t = re.sub(r'\s+', ' ', l[4]).strip()
        if ((t in seen and len(re.findall(r'\w', t)) >= 6) or cell(l)
                or re.fullmatch(r'(?i)(নং|সমস্যা|উত্তর|no\.?|problems?|answer|ক্রম)', t)):
            if not NUM.match(t): start = max(start, l[3]); continue
        break
    # (only drawings wholly above that line: a table's number cell that starts there and runs down beside the rest is
    # not the head, or the rest beside it is lost: BdMO 2019 Dhaka Junior P07)
    if start: head += [f for f in figs if f[3] < start + 3]
    body = [l for l in lines if l[1] > max(H * 0.03, start) and not withlogo(l)]
    nums = [(int(m.group(1).translate(BN)), l) for l in body for m in [NUM.match(l[4])] if m]
    nx = [l for n, l in nums if n == no + 1 and (len(l[4].strip()) > 4 or any(abs(r[1] - l[1]) < 14 and r[0] > l[2] for r in body if r is not l))]
    if any(n == no for n, _ in nums): return None, 'its number printed again on the next page'
    ny = min((l[1] for l in nx), default=None)
    part = sorted([l for l in body if ny is None or (l[1] < ny - 1 and l[3] <= ny + 1)], key=lambda l: (l[1], l[0]))
    stop = None
    for i, l in enumerate(part):
        if STOP.match(l[4]) or titled(l, W, i < len(part) - 1): stop = l[1]; part = part[:i]; break
    above = lambda l, ls: max([r[3] for r in ls if r[1] < l[1] - 5], default=0)
    part = [l for l in part if not (l[1] > H * 0.9 and len(l[4].split()) <= 8 and l[1] - above(l, part) > 8)]
    if ny is None and stop is None and page + 1 < len(doc): return None, 'runs over more than two pages'
    end = ny - 1 if ny is not None else (stop if stop is not None else H * 0.9)
    own = [f for f in figs if f[3] >= H * 0.1 and f not in head and f[1] > start and (f[1] + f[3]) / 2 < end
           and not (stop is not None and f[3] >= stop) and not any(STOP.match(l[4]) and inside(l, f) for l in lines)]
    # its rest is one block: it ends at the first blank band of more than 40 pt (BdPhO 2021 National B P02: the next
    # section, "Pressure and Volume of the bubble:", further down; BdPhO 2025 National A P05: "Problem-3: ...")
    items = sorted([(l[1], l[3]) for l in part] + [(f[1], f[3]) for f in own])
    if items:
        bottom = items[0][1]
        for a, b in items[1:]:
            if a - bottom > 40:
                part = [l for l in part if l[1] < a]; own = [f for f in own if f[1] < a]; break
            bottom = max(bottom, b)
    top = min([l[1] for l in part] + [f[1] for f in own], default=end)
    if not part and not own: return None, 'nothing of it on the next page'
    if not [l for l in part if re.search(r'\w{3}', l[4])] and not own: return None, 'nothing of it on the next page'
    y0 = top - 3; y1 = max([l[3] for l in part] + [f[3] for f in own]) + 3
    x0 = max(0, min([l[0] for l in part] + [f[0] for f in own]) - 6); x1 = min(W, max([l[2] for l in part] + [f[2] for f in own]) + 6)
    bx = (x0, y0, x1, y1)
    ink = part + [tuple(f) + ('',) for f in own]
    foreign = [l for l in lines if overlap(l, bx) and l not in part and not any(infig(l, f) for f in own)]
    foreign += [tuple(f) + ('',) for f in figs if f not in own and overlap(f, bx)]
    for fb in foreign:
        if any(overlap(fb, o, -2) for o in ink if fb[4] or not o[4]): return None, 'another problem\'s ink touches its rest'
    img = pg.render(scale=SCALE, crop=(x0, H - y1, W - x1, y0)).to_pil().convert('RGB')
    if foreign:
        d = ImageDraw.Draw(img)
        clean = img.copy()
        for fb in foreign: d.rectangle((int((fb[0] - x0 - 1) * SCALE), int((fb[1] - y0 - 1) * SCALE), int((fb[2] - x0 + 1) * SCALE), int((fb[3] - y0 + 1) * SCALE)), fill='white')
        # a logo's box is wider than its ink: its own lines beside it are put back (BdPhO 2024 Set1 B P02)
        for l in part:
            b = (max(0, int((l[0] - x0 - 1) * SCALE)), max(0, int((l[1] - y0 - 1) * SCALE)), int((l[2] - x0 + 1) * SCALE), int((l[3] - y0 + 1) * SCALE))
            img.paste(clean.crop(b), b[:2])
    return img, bx, ('another problem\'s text or figure painted white on the next page' if foreign else '')


def main():
    dry = '--dry' in sys.argv
    only = set(sys.argv[sys.argv.index('--only') + 1].split(',')) if '--only' in sys.argv else None
    rej = {l.split('\t')[0].strip(): l.split('\t', 1)[1].strip() for l in open(os.path.join(HERE, 'crops_rejected.txt'), encoding='utf-8')
           if l.strip() and not l.startswith('#')}
    R = json.load(open(os.path.join(REV, 'rejected.json'), encoding='utf-8'))
    crops = json.load(open(os.path.join(HERE, 'crops.json')))
    q = json.load(open(QF, encoding='utf-8')) if os.path.exists(QF) else {}
    mine_q = {k: v for k, v in q.items() if v.get('src') == 'crop_rejected.py'}
    q = {k: v for k, v in q.items() if v.get('src') != 'crop_rejected.py'}     # this script's own cuts are made again
    out = os.path.join(HERE, 'dry_crops_rejected') if dry else OUT; os.makedirs(out, exist_ok=True)
    made, why = {}, {}
    lf = os.path.join(REV, 'loose.json'); loose = json.load(open(lf, encoding='utf-8')) if os.path.exists(lf) else {}
    for pid, reason in sorted(rej.items()):
        if only and pid not in only: continue
        if pid in crops or pid in q or pid not in R: continue
        if NEVER.search(reason): why[pid] = 'rejected for an answer, forum markup or a misread layout'; continue
        rec = R[pid]
        if not rec.get('rejected_boxes'):
            # no rejected cut recorded: start from the owner's best-effort cut of it (crop_loose.py), which finds its page
            # (or from this script's own last cut: crop_loose.py leaves out problems already in the re-cut queue)
            lb = loose.get(pid) or mine_q.get(pid)
            if not lb or not lb.get('p') or not lb.get('box'): why[pid] = 'no recorded cut or page'; continue
            rec = dict(rec, rejected_boxes=[[lb['p'], lb['box'], None, None]], _nobox=True)
        r = cut(pid, rec)
        if r[0] is None: why[pid] = r[1]; continue
        img, bx, page, note, p2, box2 = r
        name = re.sub(r'[^A-Za-z0-9_-]', '_', pid) + '.webp'
        img.save(os.path.join(out, name), 'WEBP', quality=72, method=6)
        made[pid] = {'f': name, 'w': img.width, 'h': img.height, 'p': page, 'box': bx, 'pdf': R[pid]['pdf'], 'last': 0,
                     'why': 're-cut by the page layout; the earlier cut was rejected: ' + reason + ('; ' + note if note else ''),
                     'src': 'crop_rejected.py'}
        if p2: made[pid].update(p2=p2, box2=box2)
    for pid, v in made.items(): print('cut  ', pid, v['box'], v['why'][-70:])
    for pid, w in why.items(): print('none ', pid, '-', w)
    print('re-cuts by layout:', len(made), 'no cut:', len(why))
    if dry: json.dump(made, open(os.path.join(out, 'recuts.json'), 'w', encoding='utf-8'), indent=0, ensure_ascii=False)
    else:
        q.update(made); json.dump(q, open(QF, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
        for fn in os.listdir(OUT):
            if fn not in {v['f'] for v in q.values()}: os.remove(os.path.join(OUT, fn))


if __name__ == '__main__':
    main()
