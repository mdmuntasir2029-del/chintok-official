r"""Find website pictures that hold more than their own problem.

Blind tagging (tag check 01) found pictures that also show the next section or problem: a "Part B" heading,
an untitled long problem below the last MCQ, or a forum transcription's "Problem 10:" with raw markup.
For every picture cut by crop_problems.py (it records its box), this reads the text lines inside the box
and flags a line below the problem's own first line that is:
  heading  - a section heading ("Part B", "Long Questions", "Section 2", "Problem: <title>")
  next number - a line starting with the next problem's number (also bare, as in table rows)
  number   - a problem label with another number ("Problem 10", "Q10", "Question 3")
  markup   - forum markup (backslash commands such as \BAD)
  foreign  - a run of English text whose words are not in the problem's own machine text (only where that
             text is long enough to judge)
Writes foreign_flags.csv (problem_id, kind, line). Reads D:/Olympiad only.
Handover pictures have no recorded box and are not checked here.
"""
import csv, json, os, re, sys
from collections import Counter
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pypdfium2 as pdfium
from pdf_lines import page_lines
from archive_names import real

ROOT = 'D:/Olympiad'
HEAD = re.compile(r'^\s*(Part|Section|Group)\s*[-:]?\s*([A-H]|[0-9]{1,2}|I{1,3}|IV|V)\b|\b(Long|Short)\s+(MCQ\s+)?Questions?\b|^\s*Problem\s*:', re.I)
NUM = re.compile(r'^\s*(?:Problem|Prob\.?|Question|Q\.?)\s*([0-9]{1,2})\b')
MARKUP = re.compile(r'\\[A-Za-z]{2,}|\$\$|\[(?:math|tex)\]', re.I)   # not the cent sign: old-font Bangla uses it
# old Bangla fonts (Bijoy/Sutonny) put Bangla letters on Latin-1 and typographic code points: not English text
OLDFONT = re.compile('[\u00a1-\u00ff\u0152\u0153\u0160\u0161\u0178\u0192\u02c6\u02dc\u2013-\u2030\u2122\u2212]')
BN = str.maketrans('০১২৩৪৫৬৭৮৯', '0123456789')
NEXT = re.compile(r'^\s*(?:Problem|Prob\.?|Question|Q\.?|সমস্যা|প্রশ্ন)?\s*([0-9০-৯]{1,2})(?:\s*[.):।]|\s|$)')
WORD = re.compile(r'[A-Za-z]{4,}')

texts = {}
for o in ['BdMO', 'BdPhO']:
    for root, ds, fs in os.walk(f'{ROOT}/_maintenance/md_sources/{o}/Topics'):
        if 'by_topic' not in root: continue
        for f in fs:
            if f.endswith('.md'):
                md = open(os.path.join(root, f), encoding='utf-8').read()
                pid = md.split('\n', 1)[0].lstrip('# ').strip()
                # no text in the archive: its metadata words alone must not stand in for the problem's own words
                if 'No usable text layer' in md: md = ''
                if pid not in texts: texts[pid] = md
mt = os.path.join(ROOT, '_maintenance', 'data', 'machine_text.jsonl')
if os.path.exists(mt):
    for ln in open(mt, encoding='utf-8'):
        try: o = json.loads(ln)
        except ValueError: continue
        if o.get('problem_id') and o.get('text'): texts[o['problem_id']] = texts.get(o['problem_id'], '') + '\n' + o['text']

crops = json.load(open(os.path.join(HERE, 'crops.json')))
docs = {}
def doc(p):
    if p not in docs: docs[p] = pdfium.PdfDocument(real(p))
    return docs[p]

flags, tally = [], Counter()
for pid, c in sorted(crops.items()):
    if 'box' not in c: tally['no box (handover)'] += 1; continue
    no = int(re.search(r'_P(\d+)$', pid).group(1)) if re.search(r'_P(\d+)$', pid) else None
    x0, top, x1, bot = c['box']
    lines = [l for l in page_lines(doc(c['pdf'])[c['p'] - 1])[0] if l[1] >= top - 1 and l[3] <= bot + 1]
    lines.sort(key=lambda l: l[1])
    if not lines: continue
    lines1 = list(lines)
    if 'p2' in c:   # a joined picture: its part on the next page is checked line by line too
        _, t2, _, b2 = c['box2']
        lines += sorted((l for l in page_lines(doc(c['pdf'])[c['p2'] - 1])[0] if l[1] >= t2 - 1 and l[3] <= b2 + 1), key=lambda l: l[1])
    first_y = lines[0][3]
    own = {w.lower() for w in WORD.findall(texts.get(pid, ''))}
    hit = None
    for l in lines:
        t = l[4].strip()
        if MARKUP.search(t): hit = ('markup', t); break
        if l is lines[0] or (l in lines1 and l[1] < first_y - 1): continue
        nn = NEXT.match(t)
        if nn and no is not None and int(nn.group(1).translate(BN)) == no + 1: hit = ('next number', t); break
        if HEAD.search(t): hit = ('heading', t); break
        m = NUM.match(t)
        if m and no is not None and int(m.group(1)) != no: hit = ('number', t); break
        ws = [w.lower() for w in WORD.findall(t)]
        if len(own) >= 15 and len(ws) >= 5 and not OLDFONT.search(t) and sum(w in own for w in ws) / len(ws) < 0.25: hit = ('foreign', t); break
    if hit:
        flags.append((pid, hit[0], hit[1][:160].encode('utf-8', 'replace').decode('utf-8'))); tally[hit[0]] += 1
    else: tally['clean'] += 1

with open(os.path.join(HERE, 'foreign_flags.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f); w.writerow(['problem_id', 'kind', 'line']); w.writerows(flags)
print(dict(tally))
