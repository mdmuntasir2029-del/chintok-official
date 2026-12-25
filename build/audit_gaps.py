"""Audit of what the cuts leave out: printed letters that lie between one problem's box and the next box below it
on the same page (in neither picture), and letters just under the last box on a page before the next line that starts
with a number. Found in the 2023 regional papers, where the English half of a problem sat between two boxes.
Writes gap_flags.csv (problem id, kind, letters, the left-out text). Reads the archive's PDFs only."""
import json, re, sys, csv
sys.dont_write_bytecode = True
import pypdfium2 as pdfium
from archive_names import real

# optional: a trial's crops (dry_crops.json) laid over the site's, to check a recut before it is kept
c = json.load(open('crops.json'))
if len(sys.argv) > 1: c.update(json.load(open(sys.argv[1])))
OUT = sys.argv[2] if len(sys.argv) > 2 else 'gap_flags.csv'
NUM = re.compile(r'^\s*(\(?[0-9০-৯]{1,2}[.)।:]?|Q\s*\.?\s*[0-9]|প্রশ্ন|Problem)', re.I)
# wherever it stands on the line: a numbered start ("4. A ..."), a problem heading, a new part, or the answer space
NEXT = re.compile(r'^\s*(\(?[0-9০-৯]{1,2}[.)।]\s*($|[A-Zঀ-৿])|সমস|PART\b|Part\s+[A-Z]\b|ANSWER|Answer\s*:|Rough\s+Sheet)')

boxes = {}   # (pdf, page) -> [(id, box)]
for k, v in c.items():
    if 'box' not in v: continue
    boxes.setdefault((v['pdf'], v['p']), []).append((k, v['box']))
    if 'p2' in v: boxes.setdefault((v['pdf'], v['p2']), []).append((k, v['box2']))

def overlap(a, b): return min(a[2], b[2]) - max(a[0], b[0])

import os
# flags a person checked on the full page and found complete
reviewed = {l.strip() for l in open('gap_reviewed_ok.txt', encoding='utf-8') if l.strip() and not l.startswith('#')} if os.path.exists('gap_reviewed_ok.txt') else set()
flags = []; docs = {}
for (pdf, p), items in sorted(boxes.items()):
    d = docs.setdefault(pdf, pdfium.PdfDocument(real(pdf))); pg = d[p - 1]; W, H = pg.get_size(); tp = pg.get_textpage()
    chars = []
    for i in range(tp.count_chars()):
        l, b, r, t = tp.get_charbox(i)
        if r <= l: continue
        ch = tp.get_text_range(i, 1)
        if ch and ch.isalpha(): chars.append(((l + r) / 2, H - (t + b) / 2, ch))
    # text lines (for where a following problem starts)
    lines = []
    for j in range(tp.count_rects()):
        l, b, r, t = tp.get_rect(j); lines.append((l, H - t, r, H - b, tp.get_text_bounded(l, b, r, t)))
    for k, a in items:
        below = [bb for kk, bb in items if kk != k and bb[1] >= a[3] - 3 and overlap(a, bb) > 0.5 * min(a[2] - a[0], bb[2] - bb[0])]
        end = min([bb[1] for bb in below] + [H * 0.86]); kind = 'between boxes' if below else 'under last box'
        # what follows the cut up to the next line that starts with a number belongs to this problem
        for l0, top, r0, bot, s in sorted(lines, key=lambda z: z[1]):
            if top >= a[3] - 1 and top < end and (a[0] - 5 <= l0 < a[0] + 30 and NUM.match(s) or NEXT.match(s)): end = top; break
        got = [ch for x, y, ch in chars if a[0] - 2 <= x <= a[2] + 2 and a[3] + 1 < y < end - 1]
        if len(got) >= 4:
            txt = ' '.join(s.strip() for l0, top, r0, bot, s in sorted(lines, key=lambda z: z[1])
                           if a[3] + 1 < (top + bot) / 2 < end - 1 and overlap(a, (l0, 0, r0, 0)) > 0)
            if re.fullmatch(r'\s*(ANSWER|Answer|উত্তর)\s*:?\s*', txt): continue   # an empty answer line printed under the problem
            # a printed answer ("Ans: (d)", "Ans: B") is left out on purpose (crop_problems.py cuts above it)
            if re.fullmatch(r'(?i)\s*(ans|answer|correct answer)\s*[:.=\-]\s*\(?[A-Ea-e0-9]\)?\s*', txt): continue
            if k in reviewed: continue
            flags.append((k, kind, len(got), txt[:160]))
    tp.close()

with open(OUT, 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f); w.writerow(['problem_id', 'kind', 'letters', 'left_out_text']); w.writerows(flags)
from collections import Counter
print('boxed pages', len(boxes), 'flags', len(flags), dict(Counter(f[1] for f in flags)))
sys.exit(1 if flags else 0)
