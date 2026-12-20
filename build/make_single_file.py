"""Make one self-contained HTML file (style, script and data inlined) from site/.
Output: ../site/Olympiad-Paper-Archive.html  (about 1.6 MB). It sits next to site/papers/ so its paper links
open the PDFs; on its own, without that folder, the pages work but the paper links do not."""
import base64, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(HERE, '..', 'site')
read = lambda p: open(os.path.join(SITE, p), encoding='utf-8').read()
html = read('index.html')
html = html.replace('<link rel="stylesheet" href="assets/site.css">', '<style>\n' + read('assets/site.css').replace('url("fonts/', 'url("assets/fonts/') + '\n</style>', 1)   # fonts stay files beside the page
# the logo is small, so it goes inside the page
for name in ('logo.png', 'logo-light.png'):   # white ink for the dark theme, red ink for the light theme
    logo = base64.b64encode(open(os.path.join(SITE, 'assets', name), 'rb').read()).decode()
    assert 'src="assets/' + name + '"' in html, 'the logo is no longer where this script looks for it'
    html = html.replace('src="assets/' + name + '"', 'src="data:image/png;base64,' + logo + '"')
# the tab icon too (the red logo on white, build/make_icons.py); favicon.ico is for the hosted site
fav = base64.b64encode(open(os.path.join(SITE, 'assets', 'favicon-32.png'), 'rb').read()).decode()
assert '<link rel="icon" href="favicon.ico" sizes="any">\n' in html, 'the tab icon is no longer where this script looks for it'
html = html.replace('<link rel="icon" href="favicon.ico" sizes="any">\n', '', 1).replace('href="assets/favicon-32.png"', 'href="data:image/png;base64,' + fav + '"', 1)
html = html.replace('<script src="data/archive.js" defer></script>', '<script>\n' + read('data/archive.js').replace('</', '<\\/') + '\n</script>', 1)
# the admin panel's content needs the live site's API, which a file opened from disk does not have
html = html.replace('<script src="assets/cms.js" defer></script>\n', '', 1)
# accounts need the server: the copy opened from disk leaves out learn.js, so it shows no locked tools
html = html.replace('<script src="assets/learn.js" defer></script>\n', '', 1)
html = html.replace('<script src="assets/app.js" defer></script>', '<script>\n' + read('assets/app.js') + '\n</script>', 1)
# (the share tags' full https:// addresses are meant for link previews and stay)
assert not re.search(r'(?:src|href)="(?:assets|data)/', html.split('<style>')[0]) and 'src="data/' not in html, 'an asset was not inlined'
out = os.path.normpath(os.path.join(SITE, 'Olympiad-Paper-Archive.html'))
open(out, 'w', encoding='utf-8').write(html)
print('wrote', out, round(len(html.encode('utf-8')) / 1024), 'KB')
