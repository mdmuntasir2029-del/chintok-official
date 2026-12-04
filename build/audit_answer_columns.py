"""Flags any picture that still contains a narrow last table column (where table papers print answers)."""
import json, sys
from PIL import Image
c = json.load(open('crops.json')); flagged = []
for k, v in c.items():
    g = Image.open('../site/crops/' + v['f']).convert('L'); w, h = g.size
    if h < 20: continue
    cols = [x for x in range(w) if sum(g.crop((x, 0, x + 1, h)).histogram()[:150]) > h * 0.6]
    groups = []
    for x in cols:
        if groups and x - groups[-1][-1] <= 3: groups[-1].append(x)
        else: groups.append([x])
    rx = [gp[0] for gp in groups]
    # a narrow last column that holds any ink = possible printed answer
    if len(rx) >= 3 and w * 0.04 < rx[-1] - rx[-2] < w * 0.3:
        inner = g.crop((rx[-2] + 4, 2, rx[-1] - 3, h - 2))
        if sum(inner.histogram()[:150]) > 25: flagged.append(k)
print('pictures checked:', len(c), '| narrow last column with ink:', len(flagged)); print(flagged[:30])
json.dump(flagged, open('answer_column_flags.json', 'w'))
