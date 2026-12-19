"""Papers sent by visitors ("Send us a paper" on the site's About page) in the review tool: the "Sent papers" queue of
review_tool.py, and what apply_reviews.py does with its decisions. Kept apart from review_tool.py, like
visitor_reports.py, for the planned merge of the tool into the admin panel (README section 16).

The bridge (no keys needed on this machine):
  1. Admin panel, Sent papers: "Download for the review tool" saves the open submissions as sent_papers.json, each with
     a link to its file that works for 7 days. Put it in build/review/ (not in git: senders' words and addresses).
  2. review_tool.py, queue "Sent papers": each submission with what the sender said and its file. Decisions:
       accepted    a paper the archive should have: it is added to the archive by hand, as any other paper
       duplicate   the archive has it already
       rejected    not a usable paper (wrong file, unreadable, not an olympiad paper)
     Saved to build/review/sent_decisions.csv (latest row per submission counts).
  3. apply_reviews.py writes build/review/sent_papers_status.json; admin panel, Sent papers: "Upload review results"
     marks them there, with the reviewer's note. Only submissions still New change.
Nothing here writes to the archive (D:/Olympiad); an accepted paper is copied into it by hand.
"""
import csv, json, os, re, time
HERE = os.path.dirname(os.path.abspath(__file__))
REV = os.path.join(HERE, 'review')
SRC = os.path.join(REV, 'sent_papers.json')            # the admin panel's download
DEC = os.path.join(REV, 'sent_decisions.csv')
STATUS = os.path.join(REV, 'sent_papers_status.json')  # for the admin panel's upload

FIELDS = ['time', 'reviewer', 'submission_id', 'decision', 'note']
DECISIONS = ('accepted', 'duplicate', 'rejected')
ID = re.compile(r'^[1-9][0-9]{0,17}$')
TEXT = {'olympiad': 10, 'year': 4, 'round': 60, 'category': 60, 'region': 80, 'gap': 200, 'note': 1000, 'source': 300,
        'contact': 200, 'file_name': 160, 'file_type': 40}
one_line = lambda v, n: re.sub(r'[\r\n\t]+', ' ', str(v or ''))[:n]


def submissions():
    """The downloaded submissions, checked: a row that does not look like the admin panel's export is left out."""
    if not os.path.exists(SRC): return []
    try: d = json.load(open(SRC, encoding='utf-8'))
    except ValueError: return []
    out = []
    for r in d.get('rows', []) if isinstance(d, dict) else []:
        if not isinstance(r, dict) or not ID.match(str(r.get('id', ''))): continue
        it = {k: one_line(r.get(k), n) for k, n in TEXT.items()}
        url = r.get('file_url') if isinstance(r.get('file_url'), str) and r['file_url'].startswith('https://') else ''
        size = r.get('file_size') if isinstance(r.get('file_size'), int) else 0
        it.update(sid=str(r['id']), file_url=url, file_size=size, uploaded=bool(r.get('uploaded')),
                  created_at=str(r.get('created_at') or '')[:19], exported=str(d.get('exported') or '')[:19])
        out.append(it)
    return out


def latest():
    last = {}
    if os.path.exists(DEC):
        for r in csv.DictReader(open(DEC, encoding='utf-8')):
            if r['submission_id'] not in last or r['time'] >= last[r['submission_id']]['time']: last[r['submission_id']] = r
    return last


def items():
    dec = latest(); out = []
    for s in submissions():
        d = dec.get(s['sid'])
        if d: s['dec'] = {'decision': d['decision'], 'note': d['note'], 'by': d['reviewer']}
        out.append(s)
    out.sort(key=lambda x: int(x['sid']))
    return out


def todo(): return sum(1 for i in items() if 'dec' not in i)


def decide(b, name):
    sid = str(b.get('submission_id', '')); dec = b.get('decision')
    if not any(i['sid'] == sid for i in submissions()): return 404, {'error': 'no such submission: download them again'}
    if dec not in DECISIONS: return 400, {'error': 'unknown decision'}
    row = {'time': time.strftime('%Y-%m-%dT%H:%M:%S'), 'reviewer': name, 'submission_id': sid, 'decision': dec,
           'note': one_line(b.get('note'), 300)}
    new = not os.path.exists(DEC)
    with open(DEC, 'a', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, FIELDS)
        if new: w.writeheader()
        w.writerow(row)
    return 200, {'ok': True}


def for_apply():
    """{submission id: (status, note)} from the latest decisions of submissions still in the download."""
    have = {s['sid'] for s in submissions()}
    return {sid: (d['decision'], d['note']) for sid, d in latest().items() if sid in have}


def write_status(status):
    json.dump({'made': time.strftime('%Y-%m-%dT%H:%M:%S'),
               'items': [{'id': int(k), 'status': v[0], 'note': v[1]} for k, v in sorted(status.items(), key=lambda x: int(x[0]))]},
              open(STATUS, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
