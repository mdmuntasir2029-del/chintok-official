"""Work out which page of its paper each problem is on, so "Open paper" can jump there.

Method: take English phrases from the problem's machine-extracted text (the archive's per-problem notes),
extract each page of the paper's PDF with pdftotext, and accept a page only if the phrases are found on
exactly one page. Nothing is guessed: ambiguous or unmatched problems keep no page.
Reads D:/Olympiad only (papers, tag index, notes). Writes build/pages.json.

Usage: python find_pages.py [--test]   (--test: also score the method on pages the archive already records)
"""
import csv, json, os, re, subprocess, sys
from collections import Counter
csv.field_size_limit(10**9)
ROOT = 'D:/Olympiad'
MD = f'{ROOT}/_maintenance/md_sources'
HERE = os.path.dirname(os.path.abspath(__file__))
PDFTOTEXT = 'C:/Program Files/Git/mingw64/bin/pdftotext.exe'
if not os.path.exists(PDFTOTEXT): PDFTOTEXT = 'pdftotext'

def letters(s):
    return re.sub(r'[^a-z]', '', s.lower())

CLEAN = re.compile(r"^[A-Za-z]+[,.;:?']?$")
def phrases(text):
    """Up to 3 distinctive letter runs (26 letters) from runs of consecutive clean English words.
    Short words are kept ("is", "of") because the PDF's text keeps them; words with a capital inside
    a lower-case word (legacy-font Bangla such as "Hhw", "avZzi") break a run."""
    out = []
    for line in text.split('\n'):
        run = []
        for tok in line.split() + ['|']:
            if CLEAN.match(tok) and not re.search(r'[a-z][A-Z]', tok):
                run.append(tok); continue
            s = letters(' '.join(run))
            if len(run) >= 4 and len(s) >= 26: out.append(s[:26])
            run = []
            if len(out) == 3: return out
    return out

def body_of(md):
    return md.split('```text', 1)[1].split('```', 1)[0] if '```text' in md else ''

# problem text by id (each problem once)
texts = {}
for o in ['BdMO', 'BdPhO']:
    for root, ds, fs in os.walk(f'{MD}/{o}/Topics'):
        if 'by_topic' not in root: continue
        for f in fs:
            if f.endswith('.md'):
                md = open(os.path.join(root, f), encoding='utf-8').read()
                pid = md.split('\n', 1)[0].lstrip('# ').strip()
                if pid not in texts: texts[pid] = body_of(md)

rows = []
for o in ['BdMO', 'BdPhO']:
    for r in csv.DictReader(open(f'{ROOT}/_maintenance/data/{o}/tag_index.csv', encoding='utf-8-sig')):
        rows.append((r['problem_id'], f'{ROOT}/{o}/{r["source_file"]}', r['page']))

page_cache, raw_cache = {}, {}
def pages_of(pdf):
    if pdf not in page_cache:
        try:
            out = subprocess.run([PDFTOTEXT, '-q', '-enc', 'UTF-8', pdf, '-'], capture_output=True, timeout=60).stdout.decode('utf-8', 'replace')
        except Exception:
            out = ''
        raw_cache[pdf] = out.split('\f')
        page_cache[pdf] = [letters(p) for p in raw_cache[pdf]]
    return page_cache[pdf]

def number_on(pdf, page, no):
    """Is the problem's own number printed at the start of a line on this page (1-based)?"""
    raw = raw_cache[pdf]
    if not (1 <= page <= len(raw)) or no is None: return False
    return bool(re.search(r'(?m)^\s*(?:Q\.?\s*|Problem\s*)?' + str(no) + r'\s*[.):]', raw[page - 1]))

def locate(pid, pdf):
    ph = phrases(texts.get(pid, ''))
    if not ph: return None, 'no English phrase'
    pages = pages_of(pdf)
    m = re.search(r'_P(\d+)$', pid)
    no = int(m.group(1)) if m else None
    hits = Counter()
    for p in ph:
        found = [i + 1 for i, pg in enumerate(pages) if p in pg]
        if len(found) == 1: hits[found[0]] += 1
        elif len(found) > 1: return None, 'phrase on several pages'
    if not hits: return None, 'not found in PDF text'
    if len(hits) > 1: return None, 'phrases disagree'
    page = next(iter(hits))
    # the problem may start at the foot of the previous page: jump to where it starts
    if not number_on(pdf, page, no) and number_on(pdf, page - 1, no): page -= 1
    return page, 'found'

result, tally, test = {}, Counter(), Counter()
for pid, pdf, known in rows:
    page, why = locate(pid, pdf)
    tally[why] += 1
    if page is None: continue
    if known.isdigit():
        test['agree' if int(known) == page else 'disagree'] += 1
        continue                       # the archive's own page wins
    result[pid] = page
json.dump(result, open(os.path.join(HERE, 'pages.json'), 'w'), indent=0, sort_keys=True)
print('outcome per problem:', dict(tally))
print('new pages found:', len(result))
print('test on pages the archive records:', dict(test))
