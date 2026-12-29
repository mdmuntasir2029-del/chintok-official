"""Write site/list.html: every paper as a plain list of links, that needs no JavaScript.

For phones and browsers where the main page cannot run (JavaScript off, very old or slow devices). Its one
small script only counts, for the Stats screen, the page's views and which paper is opened (api/hit.js, as the
main site does: no cookie, nothing about the visitor); without it the page works the same. It is
made from site/data/archive.js, so run it after build_data.py. Each paper links to its PDF in site/papers/
when the site carries the papers (as the live site does), otherwise to where it was published.

Usage: python -B make_static_list.py
"""
import html, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.normpath(os.path.join(HERE, '..', 'site'))

text = open(os.path.join(SITE, 'data', 'archive.js'), encoding='utf-8').read()
A = json.loads(text[text.index('{'):text.rindex('}') + 1])
esc = lambda s: html.escape(str(s), quote=True)
from urllib.parse import quote

# the counting script (see above). It sends nothing from a copy opened from disk, a local preview, or a browser
# that asks not to be tracked, and a failure is ignored.
COUNT_JS = r'''<script>(function(){try{
if(!/^https?:$/.test(location.protocol)||/^(localhost|127\.0\.0\.1)$/.test(location.hostname)||navigator.doNotTrack==='1'||navigator.globalPrivacyControl||!navigator.sendBeacon)return;
var send=function(b){try{navigator.sendBeacon('/api/hit',JSON.stringify(b));}catch(e){}};
send({page:'list'});
var paper=function(e){var a=e.target.closest&&e.target.closest('a[href^="papers/"]');if(a&&(e.type==='click'||e.button===1))send({event:'paper_opened',key:decodeURIComponent(a.getAttribute('href').slice(7).split('#')[0])});};
document.addEventListener('click',paper);document.addEventListener('auxclick',paper);
}catch(e){}})();</script>'''

def ordinal(n):
    v = n % 100
    return f'{n}' + ('th' if 10 <= v <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th'))

def cat_label(c): return A['catLabel'].get(c, c)
def round_label(r): return A['roundLabel'].get(r, r)
def href(p):
    return 'papers/' + '/'.join(quote(part) for part in p['f'].split('/')) if A.get('local') else p['url']
def mb(n): return f'{n / 1048576:.1f} MB' if n >= 104858 else f'{max(1, round(n / 1024))} KB'

sections = []
for o, title in (('BdMO', 'BdMO, mathematics'), ('BdPhO', 'BdPhO, physics')):
    papers = [p for p in A['papers'] if p['o'] == o]
    order = {r: i for i, r in enumerate(A['rounds'])}
    cats = A['cats'][o]
    papers.sort(key=lambda p: (-(p.get('y') or 0), order.get(p['r'], 99), p.get('det') or '',
                               cats.index(p['c']) if p['c'] in cats else 9, p['name']))
    years, cur = [], None
    for p in papers:
        k = p.get('y') or 'Year not stated'
        if k != cur: years.append((k, [])); cur = k
        years[-1][1].append(p)
    body = [f'<h2 id="{o.lower()}">{esc(title)}: {len(papers):,} papers</h2>']
    for y, ps in years:
        extra = f' ({ordinal(ps[0]["ed"])} BdPhO)' if o == 'BdPhO' and ps[0].get('ed') else ''
        body.append(f'<h3>{esc(y)}{esc(extra)}</h3><ul>')
        for p in ps:
            line = round_label(p['r']) + (', ' + p['det'] if p.get('det') else '') + ', ' + cat_label(p['c'])
            size = f' <small>({mb(p["size"])})</small>' if p.get('size') and A.get('local') else ''
            code = f' <code>{esc(p["code"])}</code>' if p.get('code') else ''   # the archive's own code (2026-12-25)
            if p.get('damaged'):   # a damaged PDF: no link to it, a note instead (build_data.py's DAMAGED)
                w = next((q for q in A['papers'] if q.get('code') == p['damaged'] and not q.get('damaged')), None) if isinstance(p['damaged'], str) else None
                note = (f'This copy is damaged. <a href="{esc(href(w))}">A working copy</a> is available.' if w
                        else 'This file is damaged and does not open. We are looking for a working copy.')
                body.append(f'<li>{esc(line)}{code} <a href="{esc(p["url"])}">Source</a><br><span class="damaged">{note}</span></li>')
                continue
            note = f'<br><span class="pnote">Note: {esc(p["note"])}</span>' if p.get('note') else ''   # build_data.py's PAPER_NOTES
            body.append(f'<li><a href="{esc(href(p))}">{esc(line)}</a>{code}{size}{note}</li>')
        body.append('</ul>')
    sections.append('\n'.join(body))

page = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>All papers, simple list - Olympiad Paper Archive</title>
<link rel="icon" href="favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="assets/favicon-32.png">
<meta name="description" content="Every BdMO and BdPhO past paper in the archive as a plain list of links, for any browser.">
<style>
body {{ margin: 0 auto; max-width: 760px; padding: 16px; font: 17px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #111a3a; background: #fff; }}
a {{ color: #1b2f6b; }}
h1 {{ font-size: 28px; line-height: 1.15; margin: 8px 0; }}
h2 {{ font-size: 22px; margin: 28px 0 4px; border-bottom: 2px solid #1b2f6b; }}
h3 {{ font-size: 18px; margin: 18px 0 4px; }}
ul {{ margin: 0; padding-left: 20px; }}
li {{ margin: 6px 0; }}
small {{ color: #46527a; }}
code {{ font: 14px ui-monospace, Consolas, monospace; color: #46527a; }}
.note {{ background: #fff4d6; color: #6b4a00; padding: 10px 12px; }}
.damaged {{ display: inline-block; margin-top: 2px; padding-left: 8px; border-left: 2px solid #c8323c; font-size: 15px; }}
.pnote {{ display: inline-block; margin-top: 2px; padding-left: 8px; border-left: 2px solid #b07d00; font-size: 15px; }}
</style>
</head>
<body>
<h1>All papers, simple list</h1>
<p>Every paper in the Olympiad Paper Archive, newest first. This page works in any browser, with or without JavaScript. For problems by topic and the topic charts, open the <a href="./">full site</a>.</p>
<p>Jump to <a href="#bdmo">BdMO</a> or <a href="#bdpho">BdPhO</a>. Last updated {esc(A['built'])}.</p>
<p><small>The codes beside each paper, such as BDMO/S/REG/DHK/19, are this archive's own, made for finding papers and problems. They are not official BdMO or BdPhO codes.</small></p>
<p class="note">Independent archive, not an official site. It is not run by, endorsed by or affiliated with BdMO, BdPhO or their organising committees.</p>
{chr(10).join(sections)}
{COUNT_JS}
</body>
</html>
'''
out = os.path.join(SITE, 'list.html')
open(out, 'w', encoding='utf-8', newline='\n').write(page)
print('wrote', out, len(A['papers']), 'papers')
