"""Apply the decisions made in review_tool.py (build/review/decisions/*.csv). The latest decision per picture counts.

  site picture marked Wrong   -> listed in crops_rejected.txt, its file and its crops.json entry removed; its box is
                                 recorded in review/rejected.json
  held-back crop Accepted     -> copied to ../site/crops and added to crops.json (it is now a site picture)
  held-back crop Rejected     -> listed in crops_rejected.txt (joins "Rejected by hand"), its box recorded
  scanned row Accepted        -> as a held-back crop; its entry says the number was checked by a person, so
                                 crop_scanned.py leaves it alone
  scanned row Rejected        -> as a held-back crop
  held for the owner          -> an accepted held-back crop found faulty when checked on its page (review/hold.txt).
                                 The reviewer's Accept is not applied; the owner's decision in the "Held for the owner"
                                 queue is: Reject rejects it; Accept publishes it anyway (and takes it off hold.txt) only when the owner
                                 runs this with --held, and never for one whose fault is an answer showing
  re-cut Accepted             -> a rejected problem cut again by crop_problems.py (review/recuts/): published, and
                                 taken off crops_rejected.txt and review/rejected.json
  re-cut Rejected             -> stays rejected; its box is added to review/rejected.json, so the same cut is not
                                 offered again
  site picture marked OK      -> nothing changes; the decision is kept as the record that it was looked at
  best-effort cut Accepted    -> (review/loose/, crop_loose.py: problems the cutter refused or never tried, for the owner)
                                 published only when the owner runs this with --loose; one whose group is "answer could
                                 show", "file prints the answers" or "forum transcription" only with --loose-risky
                                 (each of those breaks a hard rule, so the owner confirms them separately)
  best-effort cut Rejected    -> nothing changes: the decision is kept, and the problem stays off the site. For a problem
                                 already rejected ("rejected before"), the cut's box is recorded in review/rejected.json,
                                 so the same cut is not offered again; an accepted one, once published, leaves
                                 crops_rejected.txt
  sent paper decided          -> (review/sent_decisions.csv, see sent_papers.py) its status goes to
                                 review/sent_papers_status.json, to upload in the admin panel; an accepted paper is
                                 added to the archive by hand
  visitor report decided      -> (review/visitor_decisions.csv, see visitor_reports.py) "take the picture down": as a
                                 site picture marked Wrong; "change the tags": already in review/visitor_tag_corrections.csv,
                                 applied to the archive by hand; "not a fault": nothing. With --yes, each decided report's
                                 new status goes to review/visitor_reports_status.json, to upload in the admin panel
  tag check packets           -> only listed: how many are tagged blind or decided. The decisions are written to
                                 tag_checks/<b>/tag_corrections_<b>.csv by the tool, and applied to the archive by hand

A decision made on an older cut of a picture (recut since) is not applied. Without --yes this only prints what it
would do. Then run build_data.py --with-papers, verify_papers.py, check_site.py and make_single_file.py.

Usage: python apply_reviews.py [--yes] [--held] [--loose] [--loose-risky]
"""
import json, os, shutil, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from review_tool import LOOSE_DIR, DEC_DIR, REV, CAND_DIR, SCAN_DIR, RECUT_DIR, SITE_CROPS, HOLD_P, REJ_P, decisions, sig, read_hold

yes = '--yes' in sys.argv
held_ok = '--held' in sys.argv        # the owner's go-ahead to publish held crops accepted in review
loose_ok = '--loose' in sys.argv or '--loose-risky' in sys.argv     # the owner's go-ahead for accepted best-effort cuts
loose_risky = '--loose-risky' in sys.argv                          # ... including those showing answers or forum markup
crops_p = os.path.join(HERE, 'crops.json'); cand_p = os.path.join(REV, 'candidates.json'); rej_p = os.path.join(HERE, 'crops_rejected.txt')
crops = json.load(open(crops_p))
def jload(p): return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
cands = jload(cand_p)
scan_p = os.path.join(REV, 'scan_candidates.json'); scans = jload(scan_p)
recut_p = os.path.join(REV, 'recuts.json'); recuts = jload(recut_p)
loose_p = os.path.join(REV, 'loose.json'); loose = jload(loose_p)
RISKY = {'answer could show', 'file prints the answers', 'forum transcription'}
rej_rec = jload(REJ_P)
# tag check packets: decided in review_tool.py, never applied here (the archive's tags are corrected by hand)
from review_tool import tc_batches, tc_blind, tc_rev, TC
for _b in tc_batches():
    _rv = tc_rev(_b)
    if _rv is None: print(f'tag check {_b}: {sum(i["done"] for i in tc_blind(_b))} of {len(tc_blind(_b))} tagged blind')
    else: print(f'tag check {_b}: {sum(i["done"] for i in _rv)} of {len(_rv)} disagreements decided'
                + (f' -> {os.path.join(TC, _b, "tag_corrections_" + _b + ".csv")}, to apply to the archive by hand' if any(i["done"] for i in _rv) else ''))
QUEUE = {'candidates': (cands, CAND_DIR), 'held': (cands, CAND_DIR), 'scans': (scans, SCAN_DIR), 'recuts': (recuts, RECUT_DIR),
         'loose': (loose, LOOSE_DIR)}
rejected = {l.split('\t')[0].strip() for l in open(rej_p, encoding='utf-8') if l.strip() and not l.startswith('#')}
hold = read_hold()

dec = decisions()
wrong, accept, reject, held, stale, ok = [], [], [], [], 0, 0
loose_wait, loose_rej, loose_rec = [], 0, []
for (mode, pid), d in sorted(dec.items()):
    if mode not in ('pictures', 'candidates', 'held', 'scans', 'recuts', 'loose'): continue
    src = crops if mode == 'pictures' else QUEUE[mode][0]
    v = src.get(pid)
    if not v: continue                       # already applied, or no longer there
    if mode == 'held' and pid not in hold: continue
    if mode == 'held' and d['decision'] == 'accept':
        # Held crops have a hard fault; publishing one anyway is the owner's call, given on the command line
        # (--held). One showing its answer is never published (hard rule).
        if 'answer showing' in hold[pid] or not held_ok: held.append(pid); continue
    if mode == 'candidates' and pid in hold:
        if ('held', pid) not in dec and d['decision'] == 'accept': held.append(pid)
        if d['decision'] == 'accept' or ('held', pid) in dec: continue        # the owner's decision on it counts
    if d['sig'] != sig(v): stale += 1; continue
    if mode == 'loose':
        if d['decision'] == 'reject':
            loose_rej += 1
            if pid in rejected: loose_rec.append((pid, d))      # a rejected problem's best-effort cut: its box is recorded
            continue
        if not loose_ok or (v.get('group') in RISKY and not loose_risky): loose_wait.append(pid); continue
    if mode == 'pictures' and d['decision'] == 'wrong': wrong.append((pid, d))
    elif mode == 'pictures' and d['decision'] == 'ok': ok += 1
    elif d['decision'] == 'accept': accept.append((pid, d, mode))
    elif d['decision'] == 'reject': reject.append((pid, d, mode))

# papers sent by visitors: only their statuses, for the admin panel (accepted papers go into the archive by hand)
import sent_papers as SP
s_status = SP.for_apply()
if s_status:
    from collections import Counter
    c = Counter(v[0] for v in s_status.values())
    print('sent papers: ' + str(len(s_status)) + ' decided (' + ', '.join(f'{n} {k}' for k, n in sorted(c.items())) + ')')
# visitor reports: a take-down is a site picture marked wrong (unless a reviewer already marked it so)
import visitor_reports as VR
v_downs, v_status = VR.for_apply(crops)
_wrong_ids = {p for p, _ in wrong}
for pid, d in v_downs:
    if pid in _wrong_ids: continue
    wrong.append((pid, dict(d, kind=d['kind'] or 'other', note=('visitor report #' + d['report_id'] + (', ' + d['note'] if d['note'] else '')))))
    _wrong_ids.add(pid)
if v_status:
    print(f'visitor reports: {len(v_status)} decided ({len(v_downs)} pictures to take down; tag changes in {VR.CORR})')
print(f'site pictures: {ok} OK, {len(wrong)} wrong; queues: {len(accept)} accepted, {len(reject)} rejected, '
      f'{len(held)} accepted but held for the owner (review/hold.txt); {stale} decisions on older cuts skipped')
if loose_wait or loose_rej:
    print(f'best-effort cuts: {loose_rej} rejected (they stay off the site); {len(loose_wait)} accepted, waiting for the owner\'s go-ahead '
          f'(--loose; --loose-risky for answers and forum markup)')
    for pid in loose_wait: print('  waiting  ', pid, '-', loose[pid].get('group'))
for pid, d in wrong: print('  take down', pid, '-', d['kind'], d['note'])
for pid, d, m in accept: print('  publish  ', pid, '(' + m + ')')
for pid in held: print('  held     ', pid, '-', hold[pid])
for pid, d, m in reject: print('  reject   ', pid, '(' + m + ') -', QUEUE[m][0][pid].get('why'), d['kind'], d['note'])
if not yes:
    print('nothing changed: run again with --yes to apply'); sys.exit(0)

def why(d, extra=''):
    t = ', '.join(x for x in (extra, d['kind'], d['note']) if x)
    return f"{t} (review tool, {d['reviewer']}, {d['time'][:10]})"
def record(pid, v, reason):
    """Keep the rejected cut's box, so the Rejected view can show it and a re-cut must differ from it."""
    r = rej_rec.setdefault(pid, {'rejected_boxes': []})
    r.update({k: v[k] for k in ('pdf', 'p', 'box', 'p2', 'box2') if k in v}); r['reason'] = reason
    r['pdf'] = r.get('pdf', '').replace('\\', '/')
    if v.get('box'): r['rejected_boxes'].append([v.get('p'), v.get('box'), v.get('p2'), v.get('box2')])
WHAT = {'candidates': 'held-back crop rejected: ', 'held': 'held-back crop rejected by the owner: ', 'scans': 'scanned row rejected: ',
        'recuts': 're-cut rejected: '}
with open(rej_p, 'a', encoding='utf-8', newline='\n') as f:
    for pid, d in wrong:
        reason = why(d, 'site picture marked wrong')
        if pid not in rejected: f.write(f"{pid}\t{reason}\n")
        record(pid, crops[pid], reason)
        fn = os.path.join(SITE_CROPS, crops[pid]['f'])
        if os.path.exists(fn): os.remove(fn)
        del crops[pid]
    for pid, d, m in reject:
        q, qdir = QUEUE[m]
        reason = why(d, WHAT[m] + q[pid].get('why', ''))
        if pid not in rejected: f.write(f"{pid}\t{reason}\n")
        if m != 'scans': record(pid, q[pid], reason)       # a scan's box is approximate
        fn = os.path.join(qdir, q[pid]['f'])
        if os.path.exists(fn): os.remove(fn)
        del q[pid]
unrej = set()
for pid, d, m in accept:
    q, qdir = QUEUE[m]
    v = q.pop(pid)
    shutil.copyfile(os.path.join(qdir, v['f']), os.path.join(SITE_CROPS, v['f']))
    if os.path.exists(os.path.join(qdir, v['f'])): os.remove(os.path.join(qdir, v['f']))
    if m == 'scans':    # a scan's box is only approximate (the page was straightened): kept out of the entry
        e = {k: v[k] for k in ('f', 'w', 'h', 'p', 'pdf', 'p2') if k in v}
        e['from'] = f"scan row numbered by position, number checked in review by {d['reviewer']} {d['time'][:10]}"
    else:
        e = {k: v[k] for k in ('f', 'w', 'h', 'p', 'box', 'pdf', 'last', 'p2', 'box2') if k in v}
        e['from'] = {'candidates': f"held back ({v.get('why')}), accepted in review by {d['reviewer']} {d['time'][:10]}",
                     'held': f"held back ({v.get('why')}), found faulty ({hold.get(pid)}), published by the owner's decision ({d['reviewer']} {d['time'][:10]})",
                     'recuts': f"re-cut after a rejection, accepted in review by {d['reviewer']} {d['time'][:10]}",
                     'loose': f"best-effort cut ({v.get('why')}), approved by the owner in review ({d['reviewer']} {d['time'][:10]})"}[m]
    crops[pid] = e
    if m == 'recuts' or (m == 'loose' and pid in rejected): unrej.add(pid); rej_rec.pop(pid, None)
for pid, d in loose_rec:            # a rejected problem's best-effort cut, rejected too: not offered again
    v = loose.pop(pid)
    record(pid, v, rej_rec.get(pid, {}).get('reason') or why(d, 'best-effort re-cut rejected'))
    fn = os.path.join(LOOSE_DIR, v['f'])
    if os.path.exists(fn): os.remove(fn)
hold_out = {p for p in hold if p not in cands}          # decided (published or rejected): off the hold list
if hold_out and os.path.exists(HOLD_P):
    keep = [l for l in open(HOLD_P, encoding='utf-8') if l.split('\t')[0].strip() not in hold_out]
    open(HOLD_P, 'w', encoding='utf-8', newline='\n').writelines(keep)
if unrej:
    keep = [l for l in open(rej_p, encoding='utf-8') if l.split('\t')[0].strip() not in unrej]
    open(rej_p, 'w', encoding='utf-8', newline='\n').writelines(keep)
json.dump(crops, open(crops_p, 'w'), indent=0, sort_keys=True)
json.dump(cands, open(cand_p, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
for p, obj in ((scan_p, scans), (recut_p, recuts), (REJ_P, rej_rec), (loose_p, loose)):
    if os.path.exists(p) or obj: json.dump(obj, open(p, 'w', encoding='utf-8'), indent=0, sort_keys=True, ensure_ascii=False)
if v_status:
    VR.write_status(v_status)
    print(f'visitor reports: statuses written to {VR.STATUS}: upload it in the admin panel (Visitor reports, "Upload review results")')
if s_status:
    SP.write_status(s_status)
    print(f'sent papers: statuses written to {SP.STATUS}: upload it in the admin panel (Sent papers, "Upload review results"); add the accepted papers to the archive by hand')
print('applied. Now rebuild: build_data.py --with-papers, verify_papers.py, check_site.py, make_single_file.py')
