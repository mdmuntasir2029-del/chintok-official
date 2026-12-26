"""Build the website's data file from the archive at D:/Olympiad.

The archive is only READ. Nothing under D:/Olympiad is written, moved or deleted.
Output: ../site/data/archive.js  (window.ARCHIVE = {...})

Every number the site shows is either computed here from the archive's own files,
or computed in the browser from the rows written here. Run check_site.py after this.

Usage:  python build_data.py [--with-papers]
  --with-papers  also copy the paper PDFs into ../site/papers/ for self-hosting
                 (about 820 MB). Without it, "Open paper" links go to the official source.
"""
import csv, json, os, re, shutil, sys, urllib.parse
from collections import Counter, defaultdict
from datetime import date

csv.field_size_limit(10**9)
from archive_names import old, real, tag_rows
ROOT = 'D:/Olympiad'
MAINT = f'{ROOT}/_maintenance'
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.normpath(os.path.join(HERE, '..', 'site'))
WITH_PAPERS = '--with-papers' in sys.argv

def fail(msg):
    print('BUILD STOPPED:', msg); sys.exit(1)

# ---------------------------------------------------------------- labels
BDMO_CATS = ['Primary', 'Junior', 'Secondary', 'HigherSecondary']
BDPHO_CATS = ['A', 'B', 'C', 'D']
CAT_LABEL = {'Primary': 'Primary', 'Junior': 'Junior', 'Secondary': 'Secondary',
             'HigherSecondary': 'Higher Secondary', 'A': 'Category A', 'B': 'Category B',
             'C': 'Category C', 'D': 'Category D', 'all': 'All categories, one file',
             'SecHS': 'Secondary and Higher Secondary, one file', 'unk': 'Category not stated'}
# class ranges only where the archive states them (Syllabus_by_Category, README)
CAT_CLASSES = {'Primary': 'Classes 3 to 5', 'Junior': 'Classes 6 to 8', 'Secondary': 'Classes 9 and 10',
               'HigherSecondary': 'Classes 11 and 12', 'C': 'Classes 9 and 10, SSC candidates'}

TOPICS = {
    'BdMO': [('NumberTheory', 'Number theory'), ('Geometry', 'Geometry'), ('Algebra', 'Algebra'),
             ('Combinatorics', 'Combinatorics'), ('ArithmeticLogic', 'Arithmetic and logic')],
    'BdPhO': [('Mechanics', 'Mechanics'), ('ElectricityMagnetism', 'Electricity and magnetism'),
              ('Thermal', 'Thermal physics'), ('Optics', 'Optics'), ('ModernPhysics', 'Modern physics'),
              ('WavesSound', 'Waves and sound'), ('UnitsEstimation', 'Units and estimation'),
              ('ExperimentalData', 'Experimental and data analysis')],
}
SUBTOPICS = {
    'Algebra': [('equations', 'Equations'), ('inequalities', 'Inequalities'), ('polynomials', 'Polynomials'),
                ('functional_equations', 'Functional equations'), ('sequences_series', 'Sequences and series')],
    'NumberTheory': [('divisibility', 'Divisibility'), ('modular', 'Modular arithmetic'), ('primes', 'Primes'),
                     ('digits', 'Digits and bases'), ('diophantine', 'Integer equations (Diophantine)')],
    'Geometry': [('triangle', 'Triangles'), ('circle', 'Circles'), ('coordinates', 'Coordinate geometry'),
                 ('areas_lengths', 'Lengths, angles and areas'), ('transformations', 'Transformations')],
    'Combinatorics': [('counting', 'Counting'), ('probability', 'Probability'), ('pigeonhole', 'Pigeonhole principle'),
                      ('invariants', 'Invariants and colouring'), ('graphs', 'Graphs'), ('games', 'Games and processes')],
    'ArithmeticLogic': [('word_problems', 'Word problems'), ('puzzles', 'Puzzles')],
    'Mechanics': [('kinematics', 'Kinematics'), ('forces', 'Forces'), ('energy_momentum', 'Energy and momentum'),
                  ('circular_gravitation', 'Circular motion and gravitation'), ('rotation', 'Rotation'),
                  ('fluids', 'Fluids'), ('oscillations', 'Oscillations')],
}

ROUND_ORDER = ['National', 'Regional', 'Divisional', 'Selection', 'Preliminary', 'Sample', 'Several', 'Unstated']
ROUND_LABEL = {'National': 'National', 'Regional': 'Regional', 'Divisional': 'Divisional',
               'Selection': 'Selection', 'Preliminary': 'Preliminary', 'Sample': 'Sample questions',
               'Several': 'Several rounds, one file', 'Unstated': 'Round not stated'}

# Region names. Keys: the spellings found in the archive's file names, lower case, letters only.
# Values: one display name. Only unambiguous spelling variants of the same place are merged.
# Names that could not be matched to a place with certainty are shown as spelled at the source.
REGIONS = {
    'bagerhat': 'Bagerhat', 'barguna': 'Barguna', 'barisal': 'Barishal', 'barishal': 'Barishal',
    'bogra': 'Bogura', 'bogura': 'Bogura', 'chadpur': 'Chandpur', 'chandpur': 'Chandpur',
    'chattogram': 'Chattogram', 'chittagong': 'Chattogram', 'ctg': 'Chattogram',
    'comilla': 'Cumilla', 'cumilla': 'Cumilla', 'coxbazar': "Cox's Bazar", 'coxsbazar': "Cox's Bazar",
    'dhaka': 'Dhaka', 'dinajpur': 'Dinajpur', 'faridpur': 'Faridpur', 'feni': 'Feni',
    'gaibanda': 'Gaibandha', 'gaibandha': 'Gaibandha', 'gazipur': 'Gazipur', 'gopalganj': 'Gopalganj',
    'hobigong': 'Habiganj', 'jalkhati': 'Jhalokathi', 'jashore': 'Jashore', 'jassor': 'Jashore',
    'jessore': 'Jashore', 'jesssore': 'Jashore', 'jinaidha': 'Jhenaidah', 'khagrachari': 'Khagrachhari',
    'khagrachori': 'Khagrachhari', 'khulna': 'Khulna', 'kishorgonj': 'Kishoreganj', 'kushtia': 'Kushtia',
    'kustia': 'Kushtia', 'maymensing': 'Mymensingh', 'mymemsing': 'Mymensingh', 'mymensing': 'Mymensingh',
    'mymensingh': 'Mymensingh', 'moulvibazar': 'Moulvibazar', 'narasongdi': 'Narsingdi',
    'narsingdi': 'Narsingdi', 'narayanganj': 'Narayanganj', 'noakhali': 'Noakhali', 'pabna': 'Pabna',
    'panchagar': 'Panchagarh', 'panchogor': 'Panchagarh', 'rajbari': 'Rajbari', 'rajshahi': 'Rajshahi',
    'rangamati': 'Rangamati', 'rangpur': 'Rangpur', 'sariatpur': 'Shariatpur', 'sirajganj': 'Sirajganj',
    'sunamgong': 'Sunamganj', 'sylhet': 'Sylhet', 'tangail': 'Tangail', 'thakurgaon': 'Thakurgaon',
    # as spelled at the source; not merged with any other name
    'bagora': 'Bagora', 'noril': 'Noril',
}
AS_AT_SOURCE = {'Bagora', 'Noril'}
COMBINED_REGIONS = {  # split tokens that name two or three places
    'ChattogramCumilla': ['chattogram', 'cumilla'], 'KushtiaRajshahiRangpur': ['kushtia', 'rajshahi', 'rangpur'],
    'KhulnaSirajganj': ['khulna', 'sirajganj'], 'MymensinghBarishal': ['mymensingh', 'barishal'],
}
NOT_REGIONS = {'Isional', 'Olympiad', 'RegionUnlabelled'}  # parsing leftovers, not places

def join_names(names):
    return names[0] if len(names) == 1 else ', '.join(names[:-1]) + ' and ' + names[-1]

def region_from_tokens(text):
    """Find region names in a file name. Returns (display, number) e.g. ('Dhaka', '1')."""
    low = text.lower().replace("'", '')
    words = re.findall(r'[a-z]+|\d+', low)
    found = []
    for i, w in enumerate(words):
        key = w
        if w == 'cox' and i + 2 < len(words) and words[i + 1] == 's' and words[i + 2] == 'bazar': key = 'coxsbazar'
        if w == 'cox' and i + 1 < len(words) and words[i + 1] == 'bazar': key = 'coxbazar'
        if key in REGIONS and REGIONS[key] not in found:
            found.append(REGIONS[key])
    num = None
    m = re.search(r'dhaka[-_ ]?([12])(?!\d)', low)
    if m: num = m.group(1)
    return found, num

# ---------------------------------------------------------------- sources
src_rows = list(csv.DictReader(open(f'{MAINT}/sources_master.csv', encoding='utf-8-sig')))
for r in src_rows: r['file_path'] = old(r['file_path'])   # the site knows a paper by its old path
src_by_path = {r['file_path']: r for r in src_rows}
src_by_before = {r['file_path_before_cleanup']: r for r in src_rows if r['file_path_before_cleanup']}
post_rows = {}
for r in src_rows:
    m = re.search(r'matholympiad\.org\.bd/posts/([a-z0-9]+)/', r['urls'])
    if m and r['file_path'].endswith('post_original.html'):
        post_rows[m.group(1)] = r

def note_field(note, name):
    m = re.search(r'^' + re.escape(name) + r':\s*(.+)$', note, re.M)
    return m.group(1).strip() if m else None

def pick_urls(row):
    """(open_url, source_page_url) from a source row. open_url opens the file itself where possible."""
    note = row['full_note_text']
    urls = [u.strip() for u in row['urls'].split(' | ') if u.strip()]
    file_url = note_field(note, 'File URL')
    if file_url:  # BdPhO: full file URL with spaces
        page = note_field(note, 'Listing page')
        return urllib.parse.quote(file_url, safe=':/'), page
    view = next((u for u in urls if '/file/d/' in u), None)
    if view:
        return view.split('?')[0], 'https://matholympiad.org.bd/bdmo-questions'
    wb = [u for u in urls if 'web.archive.org' in u]
    if wb:
        return wb[0], (wb[-1] if len(wb) > 1 else None)
    if any('artofproblemsolving.com' in u for u in urls):
        pdf = next((u for u in urls if u.endswith('.pdf')), urls[0])
        page = next((u for u in urls if '/community/' in u), None)
        return pdf, page
    if any('mathbustle' in u for u in urls):
        pdf = next((u for u in urls if u.endswith('.pdf')), urls[-1])
        return pdf, next((u for u in urls if u.endswith('problems.php')), None)
    if urls:
        return urls[0], None
    # extracted from a zip in the official Drive: link the zip file
    m = re.search(r'^Extracted from archive:\s*(.+)$', note, re.M)
    if m:
        zpath = m.group(1).strip().replace('\\', '/')
        zrow = next((z for z in src_rows if z['file_path'].endswith('/' + zpath)), None)
        if zrow:
            u, pg = pick_urls(zrow)
            return u, pg
    return None, None

def zip_name(row):
    m = re.search(r'^Extracted from archive:\s*(.+)$', row['full_note_text'], re.M)
    return m.group(1).strip().replace('\\', '/').split('/')[-1] if m else None

# ---------------------------------------------------------------- the archive's own paper codes
CODES = os.path.join(HERE, 'paper_codes')   # copied from _maintenance/paper_codes_trial
code_rows = {r['file']: r for r in csv.DictReader(open(f'{CODES}/trial_codes.csv', encoding='utf-8-sig'))}
problem_codes = {r['archive_problem_id']: r['trial_code'] for r in csv.DictReader(open(f'{CODES}/trial_problem_codes.csv', encoding='utf-8-sig'))}
PLACES = json.load(open(f'{CODES}/trial_codes.json', encoding='utf-8'))['V']
CODE_ROUND = {'NAT': 'National', 'REG': 'Regional', 'DIV': 'Divisional', 'SEL': 'Selection', 'PRE': 'Preliminary',
              'SAM': 'Sample', 'ALL': 'Several', 'UNK': 'Unstated'}
CODE_CAT = {'P': 'Primary', 'J': 'Junior', 'S': 'Secondary', 'HS': 'HigherSecondary', 'ALL': 'all', 'SHS': 'SecHS', 'UNK': 'unk'}

def apply_code(p):
    r = code_rows.get(p['f'])
    if not r: fail(f'no code for {p["f"]}')
    if 'SET4X' not in r['trial_code']: p['code'] = r['trial_code']   # temporary code, not published
    p['r'] = CODE_ROUND[r['round']]
    p['c'] = CODE_CAT.get(r['category'], r['category'])
    if r['season'].isdigit():
        if p['y'] is not None and p['y'] != int(r['season']): fail(f'season differs from the folder: {p["f"]}')
        p['y'] = int(r['season'])
    m = re.fullmatch(r'([A-Z]{3})([12]?)', r['venue_or_set'])
    if m and m.group(1) in PLACES:
        name = PLACES[m.group(1)] + (' ' + m.group(2) if m.group(2) else '')
        if p.get('regions') != [name]:
            p['det'] = ' \u00b7 '.join([name] + [d for d in p['det'].split(' \u00b7 ') if d and d not in p['regions']])
            p['regions'] = [name]; p['asat'] = False
    if p['r'] not in ROUND_LABEL or p['c'] not in CAT_LABEL: fail(f'code label not known: {p["f"]}')
    return p

# ---------------------------------------------------------------- papers
papers = []
paper_index = {}

def add_paper(rel, olympiad):
    parts = rel.split('/')            # BdMO/Papers/<year>/<round>/<cat>/<file>
    fname = parts[-1]
    sub = parts[2:-1]
    row = src_by_path.get(rel)
    p = {'o': olympiad, 'f': rel, 'name': fname, 'size': os.path.getsize(real(f'{ROOT}/{rel}'))}

    if olympiad == 'BdMO':
        if sub[0] == '_Secondary':
            p.update(y=None, r='Unstated', c='all', group='secondary-undated')
        else:
            p['y'] = int(sub[0])
            rf = sub[1]
            p['r'] = rf if rf in ROUND_LABEL else ('Unstated' if rf == '_RoundUnlabelledAtSource' else None)
            cf = sub[2]
            p['c'] = cf if cf in BDMO_CATS else ('all' if cf.startswith('_CategoryUnlabelled') else
                                                ('SecHS' if cf.startswith('_Combined') else None))
        if p['r'] is None or p['c'] is None: fail(f'unknown folder in {rel}')
    else:
        if sub[0].startswith('_sample'):
            p.update(y=None, ed=None, r='Sample', c=sub[1].split('_')[1])
        else:
            m = re.match(r'(\d+)(st|nd|rd|th)_BdPhO_(\d{4})$', sub[0])
            if not m: fail(f'unknown BdPhO folder {rel}')
            p.update(ed=int(m.group(1)), y=int(m.group(3)), r=sub[1], c=sub[2].split('_')[1])
        if p['r'] not in ROUND_LABEL or p['c'] not in BDPHO_CATS: fail(f'unknown BdPhO labels {rel}')

    # --- provenance
    if fname.startswith('matholympiad_post_'):
        code = fname[len('matholympiad_post_'):-4]
        row = post_rows.get(code)
        p['kind'] = 'post'
    if row is None: fail(f'no source row for {rel}')
    st = row['source_type']
    if st == 'split copy':
        p['kind'] = 'split-secondary' if fname.startswith('SECONDARY_') else 'split'
        om = re.match(r'(.+?) pages (\d+)(?:-(\d+))?\s*$', row['split_origin'].strip())
        if not om: fail(f'bad split origin {rel}: {row["split_origin"]}')
        origin_before = om.group(1)
        p['pages'] = om.group(2) + ('-' + om.group(3) if om.group(3) else '')
        orow = src_by_before.get(origin_before)
        p['from'] = os.path.basename(origin_before)
        # round label follows the heading printed on the pages; flag it when the original's file name says another round
        named = [w for w in ('national', 'regional', 'divisional', 'selection', 'preliminary') if w in p['from'].lower() or (w == 'divisional' and '_div_' in p['from'].lower())]
        if named and p.get('r', '').lower() not in named:
            p['printedRound'] = 1
        if orow and orow['file_path'].startswith(olympiad + '/Papers/'):
            p['fromf'] = orow['file_path']
    elif p.get('kind') == 'post':
        pass
    elif fname.startswith('WAYBACK_'):
        p['kind'] = 'wayback'
    # provenance from the file prefix and folder: the source_type column marks some official
    # files 'secondary source' because their names contain the word "Secondary".
    elif fname.startswith('SECONDARY_') or '/_Secondary/' in rel or 'forum transcription' in st:
        p['kind'] = 'secondary'
    else:
        p['kind'] = 'official'
    p['url'], p['page'] = pick_urls(row)
    z = zip_name(row) if not row['urls'].strip() else None
    if not p['url'] and st == 'split copy' and orow:   # a split of a file that came from a zip
        p['url'], p['page'] = pick_urls(orow)
        z = zip_name(orow)
    if z: p['zip'] = z
    if not p['url']: fail(f'no URL for {rel}')

    # --- region / set / title details
    det = []
    if olympiad == 'BdMO':
        m = re.match(r'(?:SECONDARY_mathbustle__)?BdMO_\d{4}_[A-Za-z]+_(.+)_(Primary|Junior|Secondary|HigherSecondary)\.pdf$', fname)
        if m:
            tok = m.group(1)
            if tok in COMBINED_REGIONS:
                det.append(join_names([REGIONS[k] for k in COMBINED_REGIONS[tok]]))
            elif re.match(r'Set\d+$', tok):
                det.append('Set ' + tok[3:])
            elif re.match(r'Sample\d+$', tok):
                det.append('Sample set ' + tok[6:])
            elif re.match(r'Dhaka[12]$', tok):
                det.append('Dhaka ' + tok[-1])
            elif tok in NOT_REGIONS or tok.startswith('RegionUnlabelled'):
                pass
            else:
                key = re.sub(r'[^a-z]', '', tok.lower())
                if key not in REGIONS: fail(f'unmapped region token {tok} in {rel}')
                det.append(REGIONS[key])
        else:
            found, num = region_from_tokens(fname)
            if found:
                det.append(join_names(found) + (' ' + num if num and found == ['Dhaka'] else ''))
            ms = re.search(r'set[ _-]?0?(\d+)', fname, re.I)
            if ms: det.append('Set ' + ms.group(1))
            ms = re.search(r'sample(\d+)', fname, re.I)
            if ms: det.append('Sample set ' + ms.group(1))
        if 'aops' in fname.lower():
            det.append('AoPS collection ' + re.search(r'aops_(\d+)', fname).group(1))
        if 'mathbustle' in rel and not det:
            det.append('mathbustle copy')
        if 'bdmoforum' in fname and 'thread' in fname:
            det.append('Forum thread')
    else:
        title = note_field(row['full_note_text'], 'Title (as stated)') or ''
        ms = re.search(r'set[ _-]?(\d+)', title + ' ' + fname, re.I)
        if ms: det.append('Set ' + ms.group(1))
        if re.search(r'mcq', fname, re.I): det.append('Multiple choice')
        if re.search(r'solution', fname + ' ' + title, re.I): p['sol'] = 1
    p['det'] = ' · '.join(det)
    p['regions'] = [d for d in det if not d.startswith(('Set ', 'Sample set', 'AoPS', 'mathbustle', 'Forum', 'Multiple'))]
    p['asat'] = any(r in AS_AT_SOURCE for r in p['regions'])
    return p

for olympiad in ['BdMO', 'BdPhO']:
    base = f'{ROOT}/{olympiad}/Papers'
    for root, ds, fs in os.walk(base):
        ds.sort()
        rels = [os.path.relpath(os.path.join(root, f), ROOT).replace(os.sep, '/') for f in fs]
        for rel in sorted(old(x) for x in rels):   # old names, so the order of the papers stays the same
            f = rel.split('/')[-1]
            if f == 'INDEX.pdf' or not f.lower().endswith('.pdf'): continue
            if '/_rules_and_notices/' in rel: continue   # not question papers
            p = apply_code(add_paper(rel, olympiad))
            paper_index[rel] = len(papers)
            papers.append(p)

# damaged PDFs (Rokon, 2026-12-26): in the archive, but they do not open. The site shows a note in place of
# "Open paper" and "Save offline", and leaves them out of saving a list offline. The files themselves stay as
# they are. Matched on the full old path (another, working paper is also called 2011_bogra.pdf) and checked
# against the code. A value of 1 means no working copy; a code names the paper that is a working copy.
DAMAGED = {
    'BdMO/Papers/2005/Divisional/_CategoryUnlabelledAtSource_or_AllCategories/2005_div_barishal.pdf': ('BDMO/ALL/DIV/BAR/05', 1),
    'BdMO/Papers/2005/Divisional/_CategoryUnlabelledAtSource_or_AllCategories/2005_div_mymensingh.pdf': ('BDMO/ALL/DIV/MYM/05', 1),
    'BdMO/Papers/2005/National/Primary/2005_national_primary.pdf': ('BDMO/ALL/DIV/DHK/05', 1),
    'BdMO/Papers/2005/National/Junior/2005_national_junior.pdf': ('BDMO/J/NAT/05', 1),
    'BdMO/Papers/2011/_RoundUnlabelledAtSource/_CategoryUnlabelledAtSource_or_AllCategories/2011_rangpur.pdf': ('BDMO/ALL/REG/RNG/11', 1),
    'BdMO/Papers/2011/_RoundUnlabelledAtSource/_CategoryUnlabelledAtSource_or_AllCategories/2011_bogra.pdf': ('BDMO/ALL/REG/BOG/11/C3', 'BDMO/ALL/REG/BOG/11'),
}
for rel, (code, see) in DAMAGED.items():
    if rel not in paper_index: fail(f'damaged paper not found: {rel}')
    p = papers[paper_index[rel]]
    if p.get('code') != code: fail(f'damaged paper has code {p.get("code")}, expected {code}: {rel}')
    if see != 1 and sum(1 for q in papers if q.get('code') == see and q['f'] not in DAMAGED) != 1:
        fail(f'no single working copy with code {see} for {rel}')
    p['damaged'] = see

# notes on a paper's label (Rokon, 2026-12-26): the archive files two different BdPhO 2019 papers as Category C
# set 4. The one without a code holds other, easier problems, and Category A is the one with no set 4, so it may
# be Category A set 4. It stays where the archive files it, with a note; nothing is relabelled on a guess.
PAPER_NOTES = {
    'BdPhO/Papers/9th_BdPhO_2019/Regional/Category_C/1701778827_Regional round set-4.pdf':
        'Filed as Category C set 4, but its problems are not those of the other Category C set 4 and are easier. '
        'It may be Category A set 4, which is missing from the archive.',
    # bdpho.org lists this file as "Question set 7", but it is byte for byte the Set 8 file (1707912962, code .../C2)
    # (Rokon, 2026-12-27: note only; both rows and their problems stay, so the figures keep matching the archive)
    'BdPhO/Papers/8th_BdPhO_2018/Regional/Category_B/1707912930_Regional round Cat-B set-8.pdf':
        'bdpho.org lists this file as set 7, but it is set 8 again: the same file as Set 8 (BDPHO/B/REG/SET8/18/C2). '
        'The real set 7 is missing from the archive.',
}
for rel, note in PAPER_NOTES.items():
    if rel not in paper_index: fail(f'paper for a note not found: {rel}')
    papers[paper_index[rel]]['note'] = note

# ---------------------------------------------------------------- problems
valid_top = {o: {t for t, _ in TOPICS[o]} for o in TOPICS}
valid_tag = set()
for o in TOPICS:
    for t, _ in TOPICS[o]:
        valid_tag.add(t)
        for s, _ in SUBTOPICS.get(t, []): valid_tag.add(t + '/' + s)

def split_tags(s):
    return [t.strip() for t in s.split(';') if t.strip() and t.strip() != '-']

problems = []
problem_ids = []   # archive id of each row in problems, same order (staff-only, see the write step)
tagged_per_paper = Counter()
# pages found by find_pages.py (the problem's own words found on exactly one page of its PDF); the archive's page wins
_pj = os.path.join(HERE, 'pages.json')
found_pages = json.load(open(_pj)) if os.path.exists(_pj) else {}
# problem pictures cut from the original papers by crop_problems.py (only where the file exists)
_cj = os.path.join(HERE, 'crops.json')
crops = {k: v for k, v in (json.load(open(_cj)) if os.path.exists(_cj) else {}).items()
         if os.path.exists(os.path.join(SITE, 'crops', v['f']))}
page_source = Counter()
for olympiad in ['BdMO', 'BdPhO']:
    rows = list(tag_rows(olympiad))
    for r in rows:
        rel = f'{olympiad}/{r["source_file"]}'
        if rel not in paper_index: fail(f'tag row {r["problem_id"]} points at unknown paper {rel}')
        pi = paper_index[rel]
        prim, sec = split_tags(r['primary_tags']), split_tags(r['secondary_tags'])
        for t in prim + sec:
            if t not in valid_tag or t.split('/')[0] not in valid_top[olympiad]:
                fail(f'tag {t} in {r["problem_id"]} is not in the taxonomy')
        status = {'verbatim_text': 'v', 'rendered_page': 'r', 'pdf_only': 'p', 'unreadable': 'u'}[r['text_status']]
        if status != 'u' and not prim: fail(f'tagged row without primary tag {r["problem_id"]}')
        no = r['problem_no'].strip()
        if re.fullmatch(r'\d+', no): num, printed = int(no), 1
        elif re.fullmatch(r'pos\d+', no): num, printed = int(no[3:]), 0
        elif re.fullmatch(r'Problem-\d+', no): num, printed = int(no.split('-')[1]), 1
        else: fail(f'unknown problem number {no!r} in {r["problem_id"]}')
        cat = r['category']
        if cat not in (BDMO_CATS if olympiad == 'BdMO' else BDPHO_CATS): fail(f'bad category {cat}')
        dp = None
        m = re.search(r'=\s*([\d.]+)', r['difficulty_position'])
        if m: dp = float(m.group(1))
        page = int(r['page']) if r['page'].isdigit() else (found_pages.get(r['problem_id']) or (crops.get(r['problem_id']) or {}).get('p'))
        page_source['archive' if r['page'].isdigit() else ('found' if page else 'none')] += 1
        y = r['year/edition']
        yv = int(y) if y.isdigit() else None
        if papers[pi]['y'] is not None and yv is not None and yv != papers[pi]['y']:
            fail(f'year mismatch {r["problem_id"]}: {yv} vs paper {papers[pi]["y"]}')
        problems.append([pi, cat, num, printed, prim, sec,
                         {'high': 'h', 'medium': 'm', 'low': 'l', '-': ''}[r['tagger_confidence']],
                         status, dp, page,
                         1 if 'same as' in r['notes'].lower() else 0,
                         [crops[r['problem_id']]['f'], crops[r['problem_id']]['w'], crops[r['problem_id']]['h']] if r['problem_id'] in crops else 0,
                         '' if 'SET4X' in problem_codes[r['problem_id']] else problem_codes[r['problem_id']]])
        problem_ids.append(r['problem_id'])
        if status != 'u': tagged_per_paper[pi] += 1

for i, p in enumerate(papers):
    p['n'] = tagged_per_paper.get(i, 0)
copied = {p['fromf'] for p in papers if p.get('fromf')}
for p in papers:
    if p['f'] in copied: p['copies'] = 1   # its problems are tagged on its category copies

# ---------------------------------------------------------------- verify against the archive's own analysis
def stats(rows, olympiad):
    tagged = [r for r in rows if r[7] != 'u']
    n = len(tagged)
    uses, weighted, prim_n = Counter(), Counter(), Counter()
    for r in tagged:
        tops = {t.split('/')[0] for t in r[4] + r[5]}
        for t in tops: uses[t] += 1
        ptops = sorted({t.split('/')[0] for t in r[4]})
        for t in ptops:
            weighted[t] += 1 / len(ptops); prim_n[t] += 1
    return n, uses, weighted, prim_n

checks = []
def check_table(olympiad, table, sel):
    rows = [r for r in problems if papers[r[0]]['o'] == olympiad and sel(r)]
    n, uses, weighted, prim_n = stats(rows, olympiad)
    ref = [x for x in csv.DictReader(open(f'{MAINT}/data/{olympiad}/topic_frequency.csv', encoding='utf-8-sig'))
           if x['table'] == table and x['kind'] == 'topic']
    if not ref: fail(f'table {table} not in archive CSV')
    for x in ref:
        t = x['topic']
        ok = (int(x['group_n']) == n and int(x['count']) == uses[t] and int(x['extra1']) == prim_n[t]
              and abs(float(x['extra2']) - weighted[t] / n) < 0.00006)
        if not ok:
            fail(f'{table}/{t}: archive says n={x["group_n"]} count={x["count"]} prim={x["extra1"]} w={x["extra2"]}, '
                 f'site computes n={n} count={uses[t]} prim={prim_n[t]} w={weighted[t]/n:.4f}')
    checks.append(f'{table}: n={n}, {len(ref)} topics match')

check_table('BdMO', 'BdMO - all tagged (every appearance)', lambda r: True)
for c, lab in [('Primary', 'Primary'), ('Junior', 'Junior'), ('Secondary', 'Secondary'), ('HigherSecondary', 'Higher Secondary')]:
    check_table('BdMO', f'BdMO {lab} - all rounds', lambda r, c=c: r[1] == c)
check_table('BdPhO', 'BdPhO - all tagged', lambda r: True)
for c in BDPHO_CATS:
    check_table('BdPhO', f'BdPhO Category {c} - all rounds', lambda r, c=c: r[1] == c)

# ---------------------------------------------------------------- figures for the study plan
# Read as published in the archive's own analysis tables (topic_frequency.csv), not recomputed.
def table(olympiad, name, kind):
    rows = [x for x in csv.DictReader(open(f'{MAINT}/data/{olympiad}/topic_frequency.csv', encoding='utf-8-sig'))
            if x['table'] == name and x['kind'] == kind]
    if not rows: fail(f'missing archive table {name}')
    return rows

facts = {}
facts['late'] = {'n': int(table('BdMO', 'BdMO Sec + HS National - topics in late (harder) positions', 'late_vs_early')[0]['group_n']),
                 'rows': [{'t': x['topic'], 'late': float(x['share']), 'early': float(x['extra1'])}
                          for x in table('BdMO', 'BdMO Sec + HS National - topics in late (harder) positions', 'late_vs_early')]}
facts['periods'] = {}
for per in ['2006-2014', '2015-2024']:
    rows = table('BdMO', f'BdMO Sec + HS National, {per}', 'topic')
    facts['periods'][per] = {'n': int(rows[0]['group_n']), 'share': {x['topic']: float(x['share']) for x in rows}}
combo = table('BdMO', 'BdMO - most common topic combinations', 'combination')
facts['pair'] = {'name': combo[0]['topic'], 'count': int(combo[0]['count'])}
bycat = [x for x in csv.DictReader(open(f'{MAINT}/data/BdMO/topic_frequency_by_category.csv', encoding='utf-8-sig'))
         if x['table'] == 'combination' and x['topic'] == combo[0]['topic']]
facts['pair']['byCat'] = {x['category']: int(x['count']) for x in bycat}
if sum(facts['pair']['byCat'].values()) != facts['pair']['count']:
    fail('pair counts by category do not add up to the total')
facts['phoC'] = {}
for key, name in [('all', 'BdPhO Category C - all rounds'), ('national', 'BdPhO Category C - National'),
                  ('regional', 'BdPhO Category C - Regional (short questions, 2018-2026)')]:
    rows = table('BdPhO', name, 'topic')
    facts['phoC'][key] = {'n': int(rows[0]['group_n']), 'count': {x['topic']: int(x['count']) for x in rows},
                          'share': {x['topic']: float(x['share']) for x in rows}}

# ---------------------------------------------------------------- gaps (from the archive's Missing lists)
def clean_note(s):
    s = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', lambda m: m.group(1), s)   # markdown link -> its text
    return s.strip()

gaps = {}
for olympiad in ['BdMO', 'BdPhO']:
    out = []
    for x in csv.DictReader(open(f'{MAINT}/data/{olympiad}/missing.csv', encoding='utf-8-sig')):
        found = clean_note(x['found_elsewhere'])
        out.append({'y': x['year'], 'r': x['round'], 'c': x['category'], 's': x['status'],
                    'note': clean_note(x['note']), 'found': bool(found)})
    gaps[olympiad] = out

# The archive's Missing list was written before the 2026-12-24 label corrections. Corrected here until the archive's own
# list is; a row that no longer reads as expected stops the build, so this cannot hide a later correction.
def fix_gap(y, r, c, s, new):
    hit = [g for g in gaps['BdMO'] if (g['y'], g['r'], g['c'], g['s']) == (y, r, c, s)]
    if len(hit) != 1: fail(f'the Missing list has changed, check the gap corrections: {y} {r} {c}')
    if new is None: gaps['BdMO'].remove(hit[0])
    else: hit[0].update(new)
for _y, _c in [('2004', 'Primary'), ('2004', 'Junior'), ('2005', 'Secondary'), ('2005', 'Higher Secondary')]:
    fix_gap(_y, 'National?', _c, 'incomplete', None)          # the round is known now: National (the archive's owner)
fix_gap('2005', 'Divisional', 'all categories', 'incomplete', {'note': 'only in all-category files that are not split: Barishal, Dhaka, Mymensingh'})
fix_gap('2005', 'Divisional', 'some files', 'truncated', {'note': 'the three divisional files (Barishal, Dhaka, Mymensingh) are truncated at the source and do not open'})
fix_gap('2005', 'National', 'some files', 'truncated', {'c': 'Junior', 'note': 'the file is truncated at the source and does not open'})
gaps['BdMO'].insert(next(i for i, g in enumerate(gaps['BdMO']) if (g['y'], g['r']) == ('2005', 'National')),
                    {'y': '2005', 'r': 'National', 'c': 'Primary', 's': 'missing', 'note': '', 'found': False})
_un = 'round unlabelled at source'
fix_gap('2011', _un, 'all categories', 'incomplete', {'r': 'Regional', 'note': 'only in all-category files that are not split: Bogura, Rangpur'})
fix_gap('2011', _un, 'some files', 'truncated', {'r': 'Regional', 'note': 'the official Rangpur and Bogura files are truncated at the source (Bogura is covered by a mathbustle copy)'})

# ---------------------------------------------------------------- totals for the home page
def count(o, **kw):
    return sum(1 for p in papers if p['o'] == o and all(p.get(k) == v for k, v in kw.items()))
totals = {}
for o in ['BdMO', 'BdPhO']:
    rows = [r for r in problems if papers[r[0]]['o'] == o]
    ys = sorted({p['y'] for p in papers if p['o'] == o and p['y']})
    totals[o] = {
        'papers': count(o), 'split': sum(1 for p in papers if p['o'] == o and p['kind'].startswith('split')),
        'secondary': sum(1 for p in papers if p['o'] == o and p['kind'] in ('secondary', 'split-secondary', 'wayback')),
        'solutions': sum(1 for p in papers if p['o'] == o and p.get('sol')),
        'rows': len(rows), 'tagged': sum(1 for r in rows if r[7] != 'u'),
        'unreadable': sum(1 for r in rows if r[7] == 'u'),
        'firstYear': ys[0], 'lastYear': ys[-1], 'years': len(ys),
        'editions': sorted({p['ed'] for p in papers if p['o'] == o and p.get('ed')}),
        'bytes': sum(p['size'] for p in papers if p['o'] == o),
    }

# ---------------------------------------------------------------- write
local = WITH_PAPERS or os.path.isdir(os.path.join(SITE, 'papers'))
if WITH_PAPERS:
    for p in papers:
        dst = os.path.join(SITE, 'papers', p['f'])
        if not os.path.exists(dst) or os.path.getsize(dst) != p['size']:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(real(f'{ROOT}/{p["f"]}'), dst)   # copy only; the archive is never changed

out_papers = []
for p in papers:
    out_papers.append({k: v for k, v in p.items() if v not in (None, '', [], False) or k in ('n',)})

data = {
    'built': date.today().isoformat(),
    'local': bool(local),
    'cats': {'BdMO': BDMO_CATS, 'BdPhO': BDPHO_CATS},
    'catLabel': CAT_LABEL, 'catClasses': CAT_CLASSES,
    'topics': TOPICS, 'subtopics': SUBTOPICS,
    'rounds': ROUND_ORDER, 'roundLabel': ROUND_LABEL,
    'papers': out_papers,
    'problems': problems,
    'gaps': gaps, 'totals': totals, 'facts': facts,
}
# Staff-only details stay out of the public data file. The admin API serves them to signed-in staff
# (api/_data/staff_extras.json, deployed inside the function, never as a public file): the tagger's
# confidence per problem, and each problem's archive id (the key the admin panel's corrections use).
# Rows are matched by their index in `problems`, so both files must come from the same build.
# rowsig fingerprints the row order; the site uses the staff notes only when both files carry the same one,
# so a later archive.js from an unchanged archive keeps working with an older staff file
import hashlib
rowsig = hashlib.sha1(chr(10).join(problem_ids).encode('utf-8')).hexdigest()[:16]
data['rowsig'] = rowsig
staff = {'built': data['built'], 'rowsig': rowsig, 'problems': len(problems), 'conf': {}, 'ids': problem_ids}
for i, row in enumerate(problems):
    if row[6]: staff['conf'][str(i)] = row[6]
    row[6] = ''
API_DATA = os.path.normpath(os.path.join(SITE, '..', 'api', '_data'))
os.makedirs(API_DATA, exist_ok=True)
with open(os.path.join(API_DATA, 'staff_extras.json'), 'w', encoding='ascii') as f:
    json.dump(staff, f, ensure_ascii=True, separators=(',', ':'))

os.makedirs(os.path.join(SITE, 'data'), exist_ok=True)
js = 'window.ARCHIVE=' + json.dumps(data, ensure_ascii=True, separators=(',', ':')) + ';\n'
open(os.path.join(SITE, 'data', 'archive.js'), 'w', encoding='ascii').write(js)

print('papers:', len(papers), dict(Counter(p['o'] for p in papers)))
print('kinds:', dict(Counter((p['o'], p['kind']) for p in papers)))
print('damaged (no Open paper):', sum(1 for p in papers if p.get('damaged')))
print('problems:', len(problems), '| page known:', dict(page_source), '| pictures:', sum(1 for p in problems if p[11]))
for c in checks: print('  OK', c)
print('totals:', json.dumps(totals))
print('wrote', os.path.join(SITE, 'data', 'archive.js'), round(len(js) / 1024), 'KB', '(local papers)' if local else '(links to sources)')
