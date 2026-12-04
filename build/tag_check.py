"""Tag check, run with every 10% batch of problem pictures.

Re-tags problems from their pictures WITHOUT seeing the current tags, then lets a person decide every
disagreement. Nothing is ever written to D:/Olympiad: the result is a corrections file to apply there by hand.

  python tag_check.py packet  <batch>   picks the problems and makes blind review sheets
  (the blind tagger fills tag_checks/<batch>/answers.csv from the sheets only)
  python tag_check.py compare <batch>   compares, writes review.html and a summary

Which problems: every problem whose picture was NEW in this batch and whose current tag is medium or low
confidence, plus a random 10% (at least 30) of the new high-confidence ones as a control. The control shows
how often the blind tagger disagrees with tags that are probably right, so the disagreements on doubtful
tags can be read against that.
"""
import csv, html, json, os, random, re, sys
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
    random.seed(f'tagcheck-doubtful-{batch}')
    if len(doubtful) > 240: doubtful = random.sample(doubtful, 240)   # one sitting's careful work; the rest wait for a later batch
    high = [k for k in new if rows[k]['tagger_confidence'] == 'high']
    random.seed(f'tagcheck-{batch}')
    control = random.sample(high, min(len(high), 60, max(30, len(high) // 10)))
    picked = doubtful + control; random.shuffle(picked)             # mixed, so the tagger cannot tell which is which
    key = [{'code': f'T{i + 1:04d}', 'problem_id': k, 'group': 'doubtful' if k in doubtful else 'control'} for i, k in enumerate(picked)]
    json.dump(new, open(os.path.join(out, 'covered.json'), 'w'))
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

def compare(batch):
    out = os.path.join(WEB, 'tag_checks', batch)
    valid, rows = taxonomy(), tag_rows()
    crops = json.load(open(os.path.join(HERE, 'crops.json')))
    key = {k['code']: k for k in csv.DictReader(open(os.path.join(out, 'key.csv'), encoding='utf-8'))}
    ans = {a['code']: a for a in csv.DictReader(open(os.path.join(out, 'answers.csv'), encoding='utf-8'))}
    errors, items, stat = [], [], Counter()
    for code, k in key.items():
        a = ans.get(code)
        if not a or not a['primary'].strip(): errors.append(f'{code}: no answer'); continue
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
            items.append(dict(code=code, pid=k['problem_id'], group=g, pic=crops[k['problem_id']]['f'],
                              old_p=old_p, old_s=old_s, new_p=new_p, new_s=new_s, note=a['note'], major=not same_top))
    if errors:
        print('Fix answers.csv first:'); [print('  -', e) for e in errors[:30]]; sys.exit(1)
    items.sort(key=lambda x: (not x['major'], x['pid']))
    summary = {g: {m: stat[g, m] for m in ['n', 'main topic agrees', 'main tags agree exactly']} for g in ['doubtful', 'control']}
    json.dump(summary, open(os.path.join(out, 'summary.json'), 'w'), indent=1)
    write_review(out, batch, items, summary)
    print(json.dumps(summary)); print(len(items), 'to review (', sum(i['major'] for i in items), 'with a different main topic ) ->', os.path.join(out, 'review.html'))

def write_review(out, batch, items, summary):
    e = html.escape
    fmt = lambda ts: ', '.join(ts) or 'none'
    cards = []
    for i in items:
        cards.append(f'''<article data-pid="{e(i['pid'])}" data-old="{e(';'.join(i['old_p']))}|{e(';'.join(i['old_s']))}" data-new="{e(';'.join(i['new_p']))}|{e(';'.join(i['new_s']))}">
<h2>{e(i['pid'])} {'<span class="maj">different main topic</span>' if i['major'] else ''}</h2>
<img src="../../site/crops/{e(i['pic'])}" alt="">
<table><tr><th></th><th>Main</th><th>Supporting</th></tr>
<tr><td>Archive now</td><td>{e(fmt(i['old_p']))}</td><td>{e(fmt(i['old_s']))}</td></tr>
<tr><td>From the picture</td><td>{e(fmt(i['new_p']))}</td><td>{e(fmt(i['new_s']))}</td></tr></table>
{f'<p class="note">Tagger note: {e(i["note"])}</p>' if i['note'] else ''}
<fieldset><legend>Your decision</legend>
<label><input type="radio" name="{e(i['code'])}" value="keep"> Keep the archive's tags</label>
<label><input type="radio" name="{e(i['code'])}" value="new"> Use the tags from the picture</label>
<label><input type="radio" name="{e(i['code'])}" value="other"> Something else: <input type="text" class="other" placeholder="Main tags; then | supporting"></label>
</fieldset></article>''')
    s = summary
    rate = lambda g: f"{s[g]['main topic agrees']} of {s[g]['n']}" if s[g]['n'] else 'none'
    page = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tag check {e(batch)}</title><style>
body{{font:16px/1.5 system-ui,sans-serif;margin:0;background:#f5f5f7;color:#1d1d1f}} main{{max-width:980px;margin:0 auto;padding:24px 16px 80px}}
article{{background:#fff;border-radius:16px;padding:18px;margin:16px 0}} img{{max-width:100%;border:1px solid #e5e5ea;border-radius:8px}}
h2{{font-size:17px;margin:0 0 10px}} .maj{{background:#fdeceb;color:#8a1f17;font-size:13px;padding:2px 8px;border-radius:6px;margin-left:8px}}
table{{border-collapse:collapse;margin:12px 0;width:100%}} td,th{{border-bottom:1px solid #e5e5ea;padding:6px 8px;text-align:left;vertical-align:top}}
fieldset{{border:0;padding:0;display:grid;gap:6px}} .other{{font:inherit;padding:4px 8px;min-width:280px}} .note{{color:#5e5e63}}
.bar{{position:sticky;top:0;background:#1d1d1f;color:#fff;padding:12px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}} button{{font:inherit;padding:8px 16px;border-radius:999px;border:0;background:#2997ff;color:#000;font-weight:600}}
</style></head><body><div class="bar"><strong>Tag check {e(batch)}</strong><span id="left"></span><button id="save">Save corrections file</button></div><main>
<p>Blind re-tagging from the pictures agreed on the main topic for <b>{rate('doubtful')}</b> doubtful problems and <b>{rate('control')}</b> control problems (tags that were already high confidence).
Below are only the problems where the tags differ. Decide each one by reading the picture; the saved file lists the changes to make in the archive's tag files.</p>
{''.join(cards) or '<p>No disagreements.</p>'}</main><script>
{{
const arts=[...document.querySelectorAll('article')];
const upd=()=>{{document.getElementById('left').textContent=arts.filter(a=>!a.querySelector('input:checked')).length+' of '+arts.length+' still to decide'}};
document.addEventListener('change',upd);upd();
document.getElementById('save').addEventListener('click',()=>{{
 const q=v=>'"'+String(v).replace(/"/g,'""')+'"';const lines=['problem_id,decision,old_primary,old_secondary,new_primary,new_secondary'];
 for(const a of arts){{const c=a.querySelector('input[type=radio]:checked');if(!c||c.value==='keep')continue;
  const [op,os]=a.dataset.old.split('|');let [np,ns]=a.dataset.new.split('|');
  if(c.value==='other'){{const t=a.querySelector('.other').value.split('|');np=(t[0]||'').trim();ns=(t[1]||'').trim();}}
  lines.push([a.dataset.pid,c.value,op,os,np,ns].map(q).join(','));}}
 const b=new Blob([lines.join('\\n')+'\\n'],{{type:'text/csv'}});const l=document.createElement('a');l.href=URL.createObjectURL(b);l.download='tag_corrections_{e(batch)}.csv';l.click();
}});
}}
</script></body></html>'''
    open(os.path.join(out, 'review.html'), 'w', encoding='utf-8').write(page)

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
    if len(sys.argv) != 3 or sys.argv[1] not in ('packet', 'compare'): print(__doc__); sys.exit(1)
    (packet if sys.argv[1] == 'packet' else compare)(sys.argv[2])
