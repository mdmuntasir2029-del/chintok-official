"""Independent audit of the kept crops: searches each crop's page region for printed answers and coloured text."""
import json, re, sys, ctypes
from collections import Counter
sys.dont_write_bytecode = True
import pypdfium2 as pdfium
from archive_names import real
c = json.load(open('crops.json')); bad = []; docs = {}
from PIL import Image
import os
def coloured(path):
    im = Image.open(path).convert('RGB'); sm = im.resize((max(1, im.width // 3), max(1, im.height // 3))); px = sm.tobytes(); n = 0
    for i in range(0, len(px), 3):
        r, g, b = px[i], px[i + 1], px[i + 2]
        if (r > 180 and g < 110 and b < 110) or (g > 140 and r < 100 and b < 120) or (r > 225 and g > 215 and b < 120): n += 1
    return n > 15
reviewed = {l.strip() for l in open('handover_reviewed_ok.txt', encoding='utf-8')} if os.path.exists('handover_reviewed_ok.txt') else set()
method = Counter()
for k, v in c.items():
    if 'box' not in v:   # handed-over pictures: no cut box recorded, so check the picture itself for coloured marks
        method['picture colour check (handover)'] += 1
        if k not in reviewed and coloured('../site/crops/' + v['f']): bad.append((k, 'coloured marks in picture'))
        continue
    method['page text and colour inside the cut'] += 1
    d = docs.setdefault(v['pdf'], pdfium.PdfDocument(real(v['pdf'])))
    for p, box in [(v['p'], v['box'])] + ([(v['p2'], v['box2'])] if 'p2' in v else []):   # a joined picture's part on the next page too
        pg = d[p - 1]; W, H = pg.get_size(); tp = pg.get_textpage()
        x0, y0, x1, y1 = box; t = tp.get_text_bounded(left=0, right=W, top=H - y0, bottom=H - y1)
        if re.search(r'(?i)\bans\w*\s*[:.=\-]+\s*\(?[a-e1-5]\b', t): bad.append((k, 'answer text'))
        R, G, B, A = (ctypes.c_uint() for _ in range(4))
        for i in range(tp.count_chars()):
            l, b, r, tt = tp.get_charbox(i)
            if r > l and y0 <= H - tt and H - b <= y1 and pdfium.raw.FPDFText_GetFillColor(tp.raw, i, R, G, B, A) and max(R.value, G.value, B.value) - min(R.value, G.value, B.value) > 70:
                # blue numbers and maths in the question (the 2006 divisional papers) are allowed; any other colour,
                # or blue on an option line ("(A)", "b)"), may mark the answer
                row = tp.get_text_bounded(left=x0, right=x1, top=tt + 1, bottom=b - 1)
                if B.value - max(R.value, G.value) > 60 and not re.search(r'(^|\s)\(?[A-Ea-e]\)|\([A-E]\)', row): continue
                bad.append((k, 'coloured text')); break
        tp.close()
print(dict(method)); print('audited', len(c), 'problems:', len(bad), bad[:8])
print(Counter(k.split('_')[0] + (' national' if '_National' in k else ' other') for k in c))
sys.exit(1 if bad else 0)
