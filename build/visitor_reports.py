"""Visitor reports in the review tool: the "Visitor reports" queue of review_tool.py, and what apply_reviews.py does
with its decisions. Kept apart from review_tool.py on purpose: this is the part that moves into the admin panel
when the review tool is merged into it (README section 16, "Merging the review tool into the admin panel").

The bridge, until then (no keys needed on this machine):
  1. Admin panel, Visitor reports: "Download for the review tool" saves the open reports as visitor_reports.json.
     Put it in build/review/ (not in git: visitors' own words).
  2. review_tool.py, queue "Visitor reports": each report beside its problem's picture and page. Decisions:
       take_down    the picture is faulty: apply_reviews.py --yes takes it down, as a site picture marked Wrong
       change       the topic tags are wrong: the new tags go to build/review/visitor_tag_corrections.csv
                    (the same columns as a tag check's tag_corrections_<b>.csv), applied to the archive by hand
       not_a_fault  nothing changes
     Saved to build/review/visitor_decisions.csv (latest row per report counts).
  3. apply_reviews.py --yes applies them and writes build/review/visitor_reports_status.json: each decided report's
     new status (fixed / not_a_fault). Admin panel, Visitor reports: "Upload review results" marks them there.

Reports name a problem by public facts only ("<paper file>#<category>#P<num>", or #pos<num>); the archive id is
found here from the archive's tag_index.csv (read only). Reads D:/Olympiad, never writes there.
"""
import csv, json, os, re, time
HERE = os.path.dirname(os.path.abspath(__file__))
REV = os.path.join(HERE, 'review')
from archive_names import old
MAINT = 'D:/Olympiad/_maintenance'
SRC = os.path.join(REV, 'visitor_reports.json')              # the admin panel's download
DEC = os.path.join(REV, 'visitor_decisions.csv')
CORR = os.path.join(REV, 'visitor_tag_corrections.csv')
STATUS = os.path.join(REV, 'visitor_reports_status.json')    # for the admin panel's upload

FIELDS = ['time', 'reviewer', 'report_id', 'problem_id', 'decision', 'kind', 'primary', 'secondary', 'note']
DECISIONS = ('take_down', 'change', 'not_a_fault')
KIND_LABEL = {'cut_off': 'Part of the problem is cut off or missing', 'wrong_problem': 'The picture shows a different problem',
              'shows_answer': 'The picture shows the answer', 'hard_to_read': 'The picture is hard to read',
              'wrong_topic': 'The topics are wrong', 'other': 'Something else'}
# the visitor's complaint as the review tool's "what is wrong" (review_tool.KINDS)
AS_KIND = {'cut_off': 'cut off', 'wrong_problem': 'wrong problem', 'shows_answer': 'shows the answer', 'hard_to_read': 'hard to read'}
REF = re.compile(r"^((?:BdMO|BdPhO)/[A-Za-z0-9 '+._/-]{1,200}\.pdf)#([A-Za-z]{1,20})#(P|pos)([0-9]{1,3})$")
PIC = re.compile(r'^[A-Za-z0-9_-]{1,160}\.webp$')
ID = re.compile(r'^[1-9][0-9]{0,17}$')

_idx = {}
def archive_index():
    """{problem ref: archive row} and {problem id: archive row}, from the archive's tag_index.csv (read only)."""
    paths = [f'{MAINT}/data/{o}/tag_index.csv' for o in ('BdMO', 'BdPhO')]
    m = tuple(os.path.getmtime(p) for p in paths if os.path.exists(p))
    if _idx.get('m') != m:
        by_ref, by_id = {}, {}
        for o, p in zip(('BdMO', 'BdPhO'), paths):
            if not os.path.exists(p): continue
            for r in csv.DictReader(open(p, encoding='utf-8-sig')):
                r['source_file'] = old(f'{o}/{r["source_file"]}')[len(o) + 1:]   # the site's key is the old path
                no = r['problem_no'].strip()
                if re.fullmatch(r'\d+', no): ref = 'P' + str(int(no))
                elif re.fullmatch(r'pos\d+', no): ref = 'pos' + str(int(no[3:]))
                elif re.fullmatch(r'Problem-\d+', no): ref = 'P' + str(int(no.split('-')[1]))
                else: continue
                row = {'id': r['problem_id'], 'olympiad': o, 'pdf': f'{o}/{r["source_file"]}', 'page': r['page'],
                       'primary': [t.strip() for t in r['primary_tags'].split(';') if t.strip() not in ('', '-')],
                       'secondary': [t.strip() for t in r['secondary_tags'].split(';') if t.strip() not in ('', '-')]}
                by_ref[f'{o}/{r["source_file"]}#{r["category"]}#{ref}'] = row
                by_id[r['problem_id']] = row
        _idx.update(m=m, ref=by_ref, id=by_id)
    return _idx['ref'], _idx['id']

def reports():
    """The downloaded reports, checked: a row that does not look like the admin panel's export is left out."""
    if not os.path.exists(SRC): return []
    try: d = json.load(open(SRC, encoding='utf-8'))
    except ValueError: return []
    out = []
    for r in d.get('rows', []) if isinstance(d, dict) else []:
        if not isinstance(r, dict) or not ID.match(str(r.get('id', ''))) or r.get('kind') not in KIND_LABEL: continue
        pic = r.get('picture') if isinstance(r.get('picture'), str) and PIC.match(r['picture']) else None
        ref = r.get('problem') if isinstance(r.get('problem'), str) and REF.match(r['problem']) else None
        if not pic and not ref: continue
        topics = [t for t in (r.get('topics') or []) if isinstance(t, str) and re.fullmatch(r'[A-Za-z]{2,40}(/[a-z_]{2,40})?', t)][:8]
        note = re.sub(r'[\r\n\t]+', ' ', str(r.get('note') or ''))[:500]
        out.append({'rid': str(r['id']), 'picture': pic, 'problem': ref, 'kind': r['kind'], 'topics': topics, 'note': note,
                    'created_at': str(r.get('created_at') or '')[:19]})
    return out

def latest():
    """Latest decision per report id."""
    last = {}
    if os.path.exists(DEC):
        for r in csv.DictReader(open(DEC, encoding='utf-8')):
            if r['report_id'] not in last or r['time'] >= last[r['report_id']]['time']: last[r['report_id']] = r
    return last

def items(crops):
    """The queue: each report with its problem found (archive id, paper, page, present tags, picture on the site)."""
    by_ref, by_id = archive_index()
    by_file = {v['f']: k for k, v in crops.items()}
    dec = latest(); out = []
    for r in reports():
        a = by_ref.get(r['problem']) if r['problem'] else None
        if not a and r['picture']:
            pid = by_file.get(r['picture']) or r['picture'][:-5]
            a = by_id.get(pid)
        pid = a['id'] if a else None
        c = crops.get(pid) if pid else None
        it = dict(r, label=KIND_LABEL[r['kind']], pid=pid, olympiad=a['olympiad'] if a else None, paper=a['pdf'] if a else '',
                  pic=c['f'] if c else None, p=(c or {}).get('p') or (int(a['page']) if a and a['page'].isdigit() else None),
                  p2=(c or {}).get('p2'), box=(c or {}).get('box'), box2=(c or {}).get('box2'),
                  primary=a['primary'] if a else [], secondary=a['secondary'] if a else [],
                  can_take_down=bool(c), stale_picture=bool(r['picture'] and c and c['f'] != r['picture']))
        d = dec.get(r['rid'])
        if d: it['dec'] = {'decision': d['decision'], 'primary': tags(d['primary']), 'secondary': tags(d['secondary']), 'note': d['note'], 'by': d['reviewer']}
        out.append(it)
    out.sort(key=lambda x: int(x['rid']))
    return out

def tags(v): return [t for t in (v or '').split(';') if t]

def todo(crops): return sum(1 for i in items(crops) if 'dec' not in i)

def decide(b, name, crops, valid):
    """Save one decision. Returns (http code, answer). valid: {tag: olympiad} (review_tool.tc_tax)."""
    rid = str(b.get('report_id', '')); dec = b.get('decision')
    it = next((i for i in items(crops) if i['rid'] == rid), None)
    if not it: return 404, {'error': 'no such report: download the reports again'}
    if dec not in DECISIONS: return 400, {'error': 'unknown decision'}
    if dec != 'not_a_fault' and not it['pid']: return 400, {'error': 'this problem was not found in the archive: only "not a fault" is possible'}
    if dec == 'take_down' and not it['can_take_down']: return 400, {'error': 'this problem has no picture on the site'}
    prim = [str(t) for t in b.get('primary') or []]; sec = [str(t) for t in b.get('secondary') or []]
    if dec == 'change':
        if not prim: return 400, {'error': 'pick at least one main tag'}
        if any(valid.get(t) != it['olympiad'] for t in prim + sec): return 400, {'error': 'a tag is not in the ' + it['olympiad'] + ' topic list'}
    else: prim, sec = [], []
    kind = AS_KIND.get(it['kind'], 'other') if dec == 'take_down' else ''
    row = {'time': time.strftime('%Y-%m-%dT%H:%M:%S'), 'reviewer': name, 'report_id': rid, 'problem_id': it['pid'] or '',
           'decision': dec, 'kind': kind, 'primary': ';'.join(prim), 'secondary': ';'.join(sec),
           'note': re.sub(r'[\r\n\t]+', ' ', str(b.get('note', '')))[:300]}
    new = not os.path.exists(DEC)
    with open(DEC, 'a', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, FIELDS)
        if new: w.writeheader()
        w.writerow(row)
    write_corrections()
    return 200, {'ok': True}

def write_corrections():
    """visitor_tag_corrections.csv: the latest "change" per problem, as a tag check's corrections file."""
    _, by_id = archive_index(); last = {}
    for d in latest().values():
        if d['problem_id'] and (d['problem_id'] not in last or d['time'] >= last[d['problem_id']]['time']): last[d['problem_id']] = d
    with open(CORR, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f); w.writerow(['problem_id', 'decision', 'old_primary', 'old_secondary', 'new_primary', 'new_secondary', 'reviewer', 'note'])
        for pid, d in sorted(last.items()):
            if d['decision'] != 'change': continue
            a = by_id.get(pid, {})
            w.writerow([pid, 'visitor report #' + d['report_id'], ';'.join(a.get('primary', [])), ';'.join(a.get('secondary', [])),
                        d['primary'], d['secondary'], d['reviewer'], d['note']])

def for_apply(crops):
    """For apply_reviews.py: (take-downs [(problem id, decision row)], {report id: status}) from the latest decisions.
    A take-down whose picture is already gone counts as fixed."""
    its = {i['rid']: i for i in items(crops)}
    downs, status = [], {}
    for rid, d in latest().items():
        if rid not in its: continue
        if d['decision'] == 'take_down':
            if d['problem_id'] in crops: downs.append((d['problem_id'], d))
            status[rid] = 'fixed'
        elif d['decision'] == 'change': status[rid] = 'fixed'
        else: status[rid] = 'not_a_fault'
    return downs, status

def write_status(status):
    json.dump({'made': time.strftime('%Y-%m-%dT%H:%M:%S'), 'items': [{'id': int(k), 'status': v} for k, v in sorted(status.items(), key=lambda x: int(x[0]))]},
              open(STATUS, 'w', encoding='utf-8'), indent=1)
