"""Tag check, run with every 10% batch of problem pictures.

Re-tags problems from their pictures WITHOUT seeing the current tags, then lets a person decide every
disagreement. Nothing is ever written to D:/Olympiad: the result is a corrections file to apply there by hand.

  python tag_check.py packet  <batch>   picks the problems and makes the packet
  then, in review_tool.py, "Tag check <batch>: tag blind": a person tags each picture, seeing only a code and the
  olympiad (answers go to tag_checks/<batch>/answers.csv). When the last one is saved the tool runs the compare,
  and the disagreements appear as "Tag check <batch>: decide"; the decisions are written to
  tag_checks/<batch>/tag_corrections_<batch>.csv, to apply to the archive by hand.
  python tag_check.py compare <batch>   the compare by hand: writes review.json and summary.json
  python tag_check.py retag <src> <batch>   the problems of packet <src> again, new codes, for a person to tag blind

Which problems: every problem whose picture was NEW in this batch and whose current tag is medium or low
confidence, plus a random 10% (at least 30) of the new high-confidence ones as a control. The control shows
how often the blind tagger disagrees with tags that are probably right, so the disagreements on doubtful
tags can be read against that.
"""
import csv, json, os, random, re, sys
from collections import Counter
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.normpath(os.path.join(HERE, '..'))
CROPS = os.path.join(WEB, 'site', 'crops')
ROOT = 'D:/Olympiad'
csv.field_size_limit(10**9)

def taxonomy():
    js = open(os.path.join(WEB, 'site', 'data', 'archive.js'), encoding='ascii').read()
    A = json.loads(js[len('window.ARCHIVE='):].rstrip().rstrip(';'))
    valid = {}
    for o, tops in A['topics'].items():
        for t, _ in tops:
            valid[t] = o
            for s, _ in A['subtopics'].get(t, []): valid[t + '/' + s] = o
    return valid

def tag_rows():
    rows = {}
    for o in ['BdMO', 'BdPhO']:
        for r in csv.DictReader(open(f'{ROOT}/_maintenance/data/{o}/tag_index.csv', encoding='utf-8-sig')):
            rows[r['problem_id']] = r
    return rows

def tags(s): return [t.strip() for t in s.split(';') if t.strip() and t.strip() != '-']

def packet(batch):
    from PIL import Image, ImageDraw
    out = os.path.join(WEB, 'tag_checks', batch); os.makedirs(os.path.join(out, 'sheets'), exist_ok=True)
    crops = json.load(open(os.path.join(HERE, 'crops.json')))
    # the batch = pictures not in any earlier batch (each batch records what it covered)
    done = set()
    for b in os.listdir(os.path.join(WEB, 'tag_checks')):
        f = os.path.join(WEB, 'tag_checks', b, 'covered.json')
        if b != batch and os.path.exists(f): done |= set(json.load(open(f)))
    new = sorted(k for k in crops if k not in done)
    rows = tag_rows()
    doubtful = [k for k in new if rows[k]['tagger_confidence'] in ('medium', 'low')]
    all_doubtful = doubtful
    random.seed(f'tagcheck-doubtful-{batch}')
    if len(doubtful) > 240: doubtful = random.sample(doubtful, 240)   # one sitting's careful work; the rest wait for a later batch
    high = [k for k in new if rows[k]['tagger_confidence'] == 'high']
    random.seed(f'tagcheck-{batch}')
    control = random.sample(high, min(len(high), 60, max(30, len(high) // 10)))
    picked = doubtful + control; random.shuffle(picked)             # mixed, so the tagger cannot tell which is which
    key = [{'code': f'T{i + 1:04d}', 'problem_id': k, 'group': 'doubtful' if k in doubtful else 'control'} for i, k in enumerate(picked)]
    # covered: every new picture except the doubtful ones over the cap, which go into the next packet
    json.dump(sorted(set(new) - (set(all_doubtful) - set(doubtful))), open(os.path.join(out, 'covered.json'), 'w'))
    with open(os.path.join(out, 'key.csv'), 'w', newline='', encoding='utf-8') as f:    # NOT shown to the tagger
        w = csv.DictWriter(f, ['code', 'problem_id', 'group']); w.writeheader(); w.writerows(key)
    if not os.path.exists(os.path.join(out, 'answers.csv')):
        with open(os.path.join(out, 'answers.csv'), 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f); w.writerow(['code', 'olympiad', 'primary', 'secondary', 'note'])
            for k in key: w.writerow([k['code'], k['problem_id'].split('_')[0], '', '', ''])
    W = 900; per = 6
    for s in range(0, len(key), per):
        tiles = []
        for k in key[s:s + per]:
            im = Image.open(os.path.join(CROPS, crops[k['problem_id']]['f'])).convert('RGB')
            im = im.resize((W, max(1, int(im.height * W / im.width))))
            lab = Image.new('RGB', (W, 26), (255, 230, 120))
            ImageDraw.Draw(lab).text((8, 7), k['code'] + '   ' + k['problem_id'].split('_')[0], fill=(0, 0, 0))   # olympiad only
            tiles += [lab, im, Image.new('RGB', (W, 12), (110, 110, 110))]
        sheet = Image.new('RGB', (W, sum(t.height for t in tiles)), 'white'); y = 0
        for t in tiles: sheet.paste(t, (0, y)); y += t.height
        sheet.save(os.path.join(out, 'sheets', f'sheet_{s // per + 1:03d}.png'))
    print(f'batch {batch}: {len(new)} new pictures, {len(doubtful)} doubtful + {len(control)} control = {len(key)} to tag blind')
    print('sheets:', os.path.join(out, 'sheets'), '| fill:', os.path.join(out, 'answers.csv'))

def retag(src, batch):
    """A new packet with the same problems as packet <src>, for a person to tag blind again (owner, 2026-12-23:
    packet 01 was tagged blind by a Claude session on 2026-12-04, before the rule that a person tags every packet).
    Fresh codes in a new order, so nothing carries over from the earlier round; the doubtful/control groups are kept.
    Problems whose picture has been taken down since are left out. It covers no pictures of its own (no covered.json),
    so later packets are picked as before. The tool shows it as "Tag check <batch>: tag blind"."""
    out = os.path.join(WEB, 'tag_checks', batch)
    if os.path.exists(os.path.join(out, 'key.csv')): sys.exit(f'packet {batch} exists already')
    crops = json.load(open(os.path.join(HERE, 'crops.json')))
    old = [k for k in csv.DictReader(open(os.path.join(WEB, 'tag_checks', src, 'key.csv'), encoding='utf-8')) if k['problem_id'] in crops]
    random.seed(f'tagcheck-retag-{src}-{batch}'); random.shuffle(old)
    key = [{'code': f'T{i + 1:04d}', 'problem_id': k['problem_id'], 'group': k['group']} for i, k in enumerate(old)]
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'key.csv'), 'w', newline='', encoding='utf-8') as f:    # NOT shown to the tagger
        w = csv.DictWriter(f, ['code', 'problem_id', 'group']); w.writeheader(); w.writerows(key)
    with open(os.path.join(out, 'answers.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f); w.writerow(['code', 'olympiad', 'primary', 'secondary', 'note'])
        for k in key: w.writerow([k['code'], k['problem_id'].split('_')[0], '', '', ''])
    open(os.path.join(out, 'retag_of.txt'), 'w').write(src + '\n')
    print(f'packet {batch}: the {len(key)} problems of packet {src} still with a picture, to tag blind again')

def compare(batch):
    """Compares the blind answers with the archive's tags; writes summary.json and review.json (the disagreements,
    decided in review_tool.py's "Tag check <batch>: decide" queue). Raises ValueError when answers.csv needs fixing."""
    out = os.path.join(WEB, 'tag_checks', batch)
    valid, rows = taxonomy(), tag_rows()
    crops = json.load(open(os.path.join(HERE, 'crops.json')))
    key = {k['code']: k for k in csv.DictReader(open(os.path.join(out, 'key.csv'), encoding='utf-8'))}
    ans = {a['code']: a for a in csv.DictReader(open(os.path.join(out, 'answers.csv'), encoding='utf-8'))}
    errors, items, stat = [], [], Counter()
    for code, k in key.items():
        a = ans.get(code)
        if not a or not a['primary'].strip():
            if k['problem_id'] not in crops: continue          # picture taken down before it was tagged: left out
            errors.append(f'{code}: no answer'); continue
        new_p, new_s = tags(a['primary']), tags(a['secondary'])
        bad = [t for t in new_p + new_s if valid.get(t) != k['problem_id'].split('_')[0]]
        if bad: errors.append(f'{code}: not in the taxonomy for this olympiad: {bad}'); continue
        r = rows[k['problem_id']]; old_p, old_s = tags(r['primary_tags']), tags(r['secondary_tags'])
        top = lambda ts: {t.split('/')[0] for t in ts}
        g = k['group']; stat[g, 'n'] += 1
        same_top = top(old_p) == top(new_p)
        if same_top: stat[g, 'main topic agrees'] += 1
        if set(old_p) == set(new_p): stat[g, 'main tags agree exactly'] += 1
        if not same_top or set(old_p) != set(new_p) or set(old_s) != set(new_s):
            items.append(dict(code=code, pid=k['problem_id'], group=g, pic=(crops.get(k['problem_id']) or {}).get('f'),
                              old_p=old_p, old_s=old_s, new_p=new_p, new_s=new_s, note=a['note'], major=not same_top))
    if errors: raise ValueError('Fix answers.csv first:\n' + '\n'.join('  - ' + e for e in errors[:30]))
    items.sort(key=lambda x: (not x['major'], x['pid']))
    summary = {g: {m: stat[g, m] for m in ['n', 'main topic agrees', 'main tags agree exactly']} for g in ['doubtful', 'control']}
    json.dump(summary, open(os.path.join(out, 'summary.json'), 'w'), indent=1)
    json.dump({'summary': summary, 'items': items}, open(os.path.join(out, 'review.json'), 'w', encoding='utf-8'), indent=0, ensure_ascii=False)
    return summary, items

if __name__ == '__main__':
    if len(sys.argv) >= 4 and sys.argv[1] == 'answer':      # python tag_check.py answer <batch> "T0001=Tag;Tag|Sec ; T0002=..."
        out = os.path.join(WEB, 'tag_checks', sys.argv[2]); f = os.path.join(out, 'answers.csv')
        rows = list(csv.DictReader(open(f, encoding='utf-8'))); by = {r['code']: r for r in rows}; n = 0
        for item in ' '.join(sys.argv[3:]).split(' ; '):
            if '=' not in item: continue
            code, val = item.split('=', 1); prim, _, sec = val.partition('|')
            by[code.strip()]['primary'] = prim.strip(); by[code.strip()]['secondary'] = sec.strip(); n += 1
        with open(f, 'w', newline='', encoding='utf-8') as fh:
            w = csv.DictWriter(fh, ['code', 'olympiad', 'primary', 'secondary', 'note']); w.writeheader(); w.writerows(rows)
        print(n, 'answers saved;', sum(1 for r in rows if r['primary']), 'of', len(rows), 'done'); sys.exit(0)
    if len(sys.argv) == 4 and sys.argv[1] == 'retag': retag(sys.argv[2], sys.argv[3]); sys.exit(0)
    if len(sys.argv) != 3 or sys.argv[1] not in ('packet', 'compare'): print(__doc__); sys.exit(1)
    if sys.argv[1] == 'packet': packet(sys.argv[2])
    else:
        try: summary, items = compare(sys.argv[2])
        except ValueError as e: print(e); sys.exit(1)
        print(json.dumps(summary)); print(len(items), 'to decide (', sum(i['major'] for i in items), 'with a different main topic ) in review_tool.py')
