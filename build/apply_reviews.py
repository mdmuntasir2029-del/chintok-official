"""Apply the decisions made in review_tool.py (build/review/decisions/*.csv). The latest decision per picture counts.

  site picture marked Wrong   -> listed in crops_rejected.txt, its file and its crops.json entry removed
  held-back crop Accepted     -> copied to ../site/crops and added to crops.json (it is now a site picture)
  held-back crop Rejected     -> listed in crops_rejected.txt (joins "Rejected by hand")
  scanned row Accepted        -> as a held-back crop; its entry says the number was checked by a person, so
                                 crop_scanned.py leaves it alone
  scanned row Rejected        -> as a held-back crop
  site picture marked OK      -> nothing changes; the decision is kept as the record that it was looked at

A decision made on an older cut of a picture (recut since) is not applied. An accepted crop listed in
review/hold.txt (id, tab, reason) is not published: it was found faulty when checked on its page (a line or figure
cut off, an answer showing) and waits for the owner. Without --yes this only prints what it
would do. Then run build_data.py --with-papers, verify_papers.py, check_site.py and make_single_file.py.

Usage: python apply_reviews.py [--yes]
"""
import csv, json, os, shutil, sys, time
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from review_tool import DEC_DIR, REV, CAND_DIR, SCAN_DIR, SITE_CROPS, decisions, sig

yes = '--yes' in sys.argv
crops_p = os.path.join(HERE, 'crops.json'); cand_p = os.path.join(REV, 'candidates.json'); rej_p = os.path.join(HERE, 'crops_rejected.txt')
crops = json.load(open(crops_p))
cands = json.load(open(cand_p, encoding='utf-8')) if os.path.exists(cand_p) else {}
scan_p = os.path.join(REV, 'scan_candidates.json')
scans = json.load(open(scan_p, encoding='utf-8')) if os.path.exists(scan_p) else {}
QUEUE = {'candidates': (cands, CAND_DIR), 'scans': (scans, SCAN_DIR)}
rejected = {l.split('\t')[0].strip() for l in open(rej_p, encoding='utf-8') if l.strip() and not l.startswith('#')}
today = time.strftime('%Y-%m-%d')
hold_p = os.path.join(REV, 'hold.txt')
hold = {l.split('\t')[0].strip(): l.split('\t', 1)[1].strip() for l in open(hold_p, encoding='utf-8')
        if '\t' in l and not l.startswith('#')} if os.path.exists(hold_p) else {}

wrong, accept, reject, held, stale, ok = [], [], [], [], 0, 0
for (mode, pid), d in sorted(decisions().items()):
    if mode not in ('pictures', 'candidates', 'scans'): continue
    src = crops if mode == 'pictures' else QUEUE[mode][0]
    v = src.get(pid)
    if not v: continue                       # already applied, or no longer there
    if d['sig'] != sig(v): stale += 1; continue
    if mode == 'pictures' and d['decision'] == 'wrong': wrong.append((pid, d))
    elif mode == 'pictures' and d['decision'] == 'ok': ok += 1
    elif d['decision'] == 'accept' and pid in hold: held.append(pid)
    elif d['decision'] == 'accept': accept.append((pid, d, mode))
    elif d['decision'] == 'reject': reject.append((pid, d, mode))

print(f'site pictures: {ok} OK, {len(wrong)} wrong; held-back crops and scanned rows: {len(accept)} accepted, {len(reject)} rejected, {len(held)} accepted but held (review/hold.txt); {stale} decisions on older cuts skipped')
for pid, d in wrong: print('  take down', pid, '-', d['kind'], d['note'])
for pid, d, m in accept: print('  publish  ', pid, '(' + m + ')')
for pid in held: print('  held     ', pid, '-', hold[pid])
for pid, d, m in reject: print('  reject   ', pid, '(' + m + ') -', QUEUE[m][0][pid].get('why'), d['kind'], d['note'])
if not yes:
    print('nothing changed: run again with --yes to apply'); sys.exit(0)

def why(d, extra=''):
    t = ', '.join(x for x in (extra, d['kind'], d['note']) if x)
    return f"{t} (review tool, {d['reviewer']}, {d['time'][:10]})"
with open(rej_p, 'a', encoding='utf-8', newline='\n') as f:
    for pid, d in wrong:
        if pid not in rejected: f.write(f"{pid}\t{why(d, 'site picture marked wrong')}\n")
        fn = os.path.join(SITE_CROPS, crops[pid]['f'])
        if os.path.exists(fn): os.remove(fn)
        del crops[pid]
    for pid, d, m in reject:
        q, qdir = QUEUE[m]
        what = 'held-back crop rejected: ' if m == 'candidates' else 'scanned row rejected: '
        if pid not in rejected: f.write(f"{pid}\t{why(d, what + q[pid].get('why', ''))}\n")
        fn = os.path.join(qdir, q[pid]['f'])
        if os.path.exists(fn): os.remove(fn)
        del q[pid]
for pid, d, m in accept:
    q, qdir = QUEUE[m]
    v = q.pop(pid)
    shutil.copyfile(os.path.join(qdir, v['f']), os.path.join(SITE_CROPS, v['f']))
    if m == 'candidates':
        e = {k: v[k] for k in ('f', 'w', 'h', 'p', 'box', 'pdf', 'last', 'p2', 'box2') if k in v}
        e['from'] = f"held back ({v.get('why')}), accepted in review by {d['reviewer']} {d['time'][:10]}"
    else:   # a scan's box is only approximate (the page was straightened): kept out of the entry
        e = {k: v[k] for k in ('f', 'w', 'h', 'p', 'pdf', 'p2') if k in v}
        e['from'] = f"scan row numbered by position, number checked in review by {d['reviewer']} {d['time'][:10]}"
    crops[pid] = e
json.dump(crops, open(crops_p, 'w'), indent=0, sort_keys=True)
json.dump(cands, open(cand_p, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
if os.path.exists(scan_p) or scans: json.dump(scans, open(scan_p, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
print('applied. Now rebuild: build_data.py --with-papers, verify_papers.py, check_site.py, make_single_file.py')
