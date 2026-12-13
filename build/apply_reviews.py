"""Apply the decisions made in review_tool.py (build/review/decisions/*.csv). The latest decision per picture counts.

  site picture marked Wrong   -> listed in crops_rejected.txt, its file and its crops.json entry removed
  held-back crop Accepted     -> copied to ../site/crops and added to crops.json (it is now a site picture)
  held-back crop Rejected     -> listed in crops_rejected.txt (joins "Rejected by hand")
  site picture marked OK      -> nothing changes; the decision is kept as the record that it was looked at

A decision made on an older cut of a picture (recut since) is not applied. Without --yes this only prints what it
would do. Then run build_data.py --with-papers, verify_papers.py, check_site.py and make_single_file.py.

Usage: python apply_reviews.py [--yes]
"""
import csv, json, os, shutil, sys, time
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from review_tool import DEC_DIR, REV, CAND_DIR, SITE_CROPS, decisions, sig

yes = '--yes' in sys.argv
crops_p = os.path.join(HERE, 'crops.json'); cand_p = os.path.join(REV, 'candidates.json'); rej_p = os.path.join(HERE, 'crops_rejected.txt')
crops = json.load(open(crops_p))
cands = json.load(open(cand_p, encoding='utf-8')) if os.path.exists(cand_p) else {}
rejected = {l.split('\t')[0].strip() for l in open(rej_p, encoding='utf-8') if l.strip() and not l.startswith('#')}
today = time.strftime('%Y-%m-%d')

wrong, accept, reject, stale, ok = [], [], [], 0, 0
for (mode, pid), d in sorted(decisions().items()):
    src = crops if mode == 'pictures' else cands
    v = src.get(pid)
    if not v: continue                       # already applied, or no longer there
    if d['sig'] != sig(v): stale += 1; continue
    if mode == 'pictures' and d['decision'] == 'wrong': wrong.append((pid, d))
    elif mode == 'pictures' and d['decision'] == 'ok': ok += 1
    elif mode == 'candidates' and d['decision'] == 'accept': accept.append((pid, d))
    elif mode == 'candidates' and d['decision'] == 'reject': reject.append((pid, d))

print(f'site pictures: {ok} OK, {len(wrong)} wrong; held-back crops: {len(accept)} accepted, {len(reject)} rejected; {stale} decisions on older cuts skipped')
for pid, d in wrong: print('  take down', pid, '-', d['kind'], d['note'])
for pid, d in accept: print('  publish  ', pid)
for pid, d in reject: print('  reject   ', pid, '-', cands[pid].get('why'), d['kind'], d['note'])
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
    for pid, d in reject:
        if pid not in rejected: f.write(f"{pid}\t{why(d, 'held-back crop rejected: ' + cands[pid].get('why', ''))}\n")
        fn = os.path.join(CAND_DIR, cands[pid]['f'])
        if os.path.exists(fn): os.remove(fn)
        del cands[pid]
for pid, d in accept:
    v = cands.pop(pid)
    shutil.copyfile(os.path.join(CAND_DIR, v['f']), os.path.join(SITE_CROPS, v['f']))
    e = {k: v[k] for k in ('f', 'w', 'h', 'p', 'box', 'pdf', 'last', 'p2', 'box2') if k in v}
    e['from'] = f"held back ({v.get('why')}), accepted in review by {d['reviewer']} {d['time'][:10]}"
    crops[pid] = e
json.dump(crops, open(crops_p, 'w'), indent=0, sort_keys=True)
json.dump(cands, open(cand_p, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
print('applied. Now rebuild: build_data.py --with-papers, verify_papers.py, check_site.py, make_single_file.py')
