"""Merge the crops handed over in D:/Olympiad/_maintenance/handover_antigravity into the website's pictures.

Reads the handover (read only). Writes ../site/crops/<id>.webp and adds entries to crops.json.
- A problem that already has a website picture keeps it (the handover note says to prefer the website's cut).
- Forum transcriptions are skipped (the site shows no pictures from them: they carry raw markup).
- A crop with clearly coloured marks (red, green or highlighter yellow, how some papers mark answers) is held
  back for a person to look at; that also holds back some harmless coloured figures.
- Pictures are converted from 200 dpi PNG to the site's 144 dpi WebP. Nothing in them is changed.
"""
import csv, json, os, re, sys
from collections import Counter
from PIL import Image
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
HO = 'D:/Olympiad/_maintenance/handover_antigravity'
OUT = os.path.join(HERE, '..', 'site', 'crops')
crops = json.load(open(os.path.join(HERE, 'crops.json')))
held, tally = [], Counter()
# held-back crops a person has looked at and found free of answer marks (coloured figures, photos)
_rv = os.path.join(HERE, 'handover_reviewed_ok.txt')
_rj = os.path.join(HERE, 'crops_rejected.txt')
rejected = {l.split('\t')[0].strip() for l in open(_rj, encoding='utf-8') if l.strip() and not l.startswith('#')} if os.path.exists(_rj) else set()
reviewed = {l.strip() for l in open(_rv, encoding='utf-8') if l.strip()} if os.path.exists(_rv) else set()

def coloured(img):
    sm = img.convert('RGB').resize((max(1, img.width // 3), max(1, img.height // 3))); px = sm.tobytes(); n = 0
    for i in range(0, len(px), 3):
        r, g, b = px[i], px[i + 1], px[i + 2]
        if (r > 180 and g < 110 and b < 110) or (g > 140 and r < 100 and b < 120) or (r > 225 and g > 215 and b < 120): n += 1
    return n > 15

for r in csv.DictReader(open(os.path.join(HO, 'clean_crops_index.csv'), encoding='utf-8')):
    pid = r['problem_id']
    if pid in crops: tally['already on the site (kept the site\'s)'] += 1; continue
    if pid in rejected: tally['rejected by a person'] += 1; continue
    if 'ForumPost' in r['round'] or 'bdmoforum' in r['source_pdf']: tally['forum transcription (skipped)'] += 1; continue
    img = Image.open(os.path.join(HO, r['crop_file']))
    if coloured(img) and pid not in reviewed: held.append(pid); tally['held back: coloured marks'] += 1; continue
    img = img.convert('RGB'); img = img.resize((round(img.width * 0.72), round(img.height * 0.72)), Image.LANCZOS)
    name = re.sub(r'[^A-Za-z0-9_-]', '_', pid) + '.webp'
    img.save(os.path.join(OUT, name), 'WEBP', quality=72, method=6)
    crops[pid] = {'f': name, 'w': img.width, 'h': img.height, 'p': int(r['page']), 'pdf': 'D:/Olympiad/' + r['source_pdf'],
                  'from': 'handover 2026-12-04 (' + r['made_by'] + ')'}
    tally['merged'] += 1
json.dump(crops, open(os.path.join(HERE, 'crops.json'), 'w'), indent=0, sort_keys=True)
with open(os.path.join(HERE, 'handover_held_back.txt'), 'w', encoding='utf-8') as f: f.write('\n'.join(held) + '\n')
print(dict(tally)); print('pictures now:', len(crops))
