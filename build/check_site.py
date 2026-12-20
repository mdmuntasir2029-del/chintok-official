"""Check the built site for garbled or broken text. Exit code 1 on any problem.

1. Source files (HTML, CSS, JS) and every string in data/archive.js: plain ASCII only, plus the one
   separator character U+00B7; and the archive's own garbled-text detector must find nothing.
2. The rendered page, for every view, in headless Chrome: the visible text must pass the same checks,
   and must not contain leftovers such as "undefined", "NaN" or "[object".
3. Screenshots of each view at laptop and phone width, light and dark, into ../shots/ for a visual check.

Usage: python check_site.py [--no-shots]
"""
import json, os, re, subprocess, sys, tempfile, html as htmlmod
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mojibake_detector import hits

SITE = os.path.normpath(os.path.join(HERE, '..', 'site'))
SHOTS = os.path.normpath(os.path.join(HERE, '..', 'shots'))
CHROME = next((c for c in [r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                           r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'] if os.path.exists(c)), None)
ALLOWED_NON_ASCII = {'\u00b7'}
VIEWS = ['home', 'papers', 'problems', 'topics', 'study-plan', 'about', 'faq', 'news', 'settings',
         'papers-bdpho', 'problems-bdmo-secondary-geometry', 'problems-bdpho-catc-2024', 'topics-bdpho',
         'problems-p100', 'problems-p257', 'problems-p1121', 'problems-bdmo-regdiv', 'papers-bdmo-2015',
         'problems-bdmo-secondary-combinatorics-numbertheory-only', 'problems-bdmo-geometry-algebra-numbertheory', 'problems-bdpho-catc-mechanics-electricitymagnetism']
problems = []

def check_text(where, text, detector=True):
    for i, ch in enumerate(text):
        if ord(ch) > 126 and ch not in ALLOWED_NON_ASCII and ch not in '\n\r\t':
            problems.append(f'{where}: non-ASCII character U+{ord(ch):04X} near "{text[max(0, i-30):i+30]}"')
            break
    if not detector: return
    for ln, line in hits(text):
        problems.append(f'{where}: garbled text (archive detector) line {ln}: {line[:120]}')

# 1. sources
for root, ds, fs in os.walk(SITE):
    if os.path.relpath(root, SITE).startswith('papers'): continue
    for f in fs:
        p = os.path.join(root, f)
        if f.endswith(('.html', '.css', '.js')):
            text = open(p, encoding='utf-8').read()
            if f == 'archive.js':
                data = json.loads(text[len('window.ARCHIVE='):].rstrip().rstrip(';'))
                strings = []
                def walk(x):
                    if isinstance(x, str): strings.append(x)
                    elif isinstance(x, dict):
                        for k, v in x.items(): strings.append(k); walk(v)
                    elif isinstance(x, list):
                        for v in x: walk(v)
                walk(data)
                for s in strings:
                    if s.startswith('http'): continue          # web addresses are not shown as text
                    check_text('archive.js value', s)
            else:   # code: the ASCII rule only; its visible text is checked once rendered
                check_text(os.path.relpath(p, SITE), text, detector=False)

# 2. rendered text
def visible_text(dom):
    dom = re.sub(r'(?is)<(script|style|svg)\b.*?</\1>', ' ', dom)
    dom = re.sub(r'(?is)<section class="view(?! on)[^"]*".*?</section>', ' ', dom)  # hidden views
    dom = re.sub(r'(?s)<[^>]+>', ' ', dom)
    return re.sub(r'[ \t]+', ' ', htmlmod.unescape(dom))

def dump(url):
    with tempfile.TemporaryDirectory() as prof:
        r = subprocess.run([CHROME, '--headless=new', '--disable-gpu', f'--user-data-dir={prof}', '--virtual-time-budget=4000',
                            '--allow-file-access-from-files', '--dump-dom', url], capture_output=True, timeout=120)
    return r.stdout.decode('utf-8', 'replace')

if not CHROME:
    problems.append('no Chrome or Edge found for the rendered check')
else:
    index = 'file:///' + os.path.join(SITE, 'index.html').replace(os.sep, '/')
    for v in VIEWS:
        dom = dump(index + '#' + v)
        if 'id="v-' not in dom:
            problems.append(f'#{v}: page did not render'); continue
        text = visible_text(dom)
        check_text(f'rendered #{v}', text)
        for bad in ['undefined', 'NaN', '[object', 'null ', 'Infinity']:
            if bad in text:
                i = text.index(bad)
                problems.append(f'rendered #{v}: contains "{bad}" near "{text[max(0, i-40):i+40].strip()}"')
        words = len(text.split())
        print(f'  rendered #{v}: {words} words checked')

    # 3. screenshots
    if '--no-shots' not in sys.argv:
        os.makedirs(SHOTS, exist_ok=True)
        src = open(os.path.join(SITE, 'index.html'), encoding='utf-8').read()
        temp = []
        for theme in ('light', 'dark'):   # forced themes; headless Chrome otherwise follows the system setting
            f = os.path.join(SITE, f'_{theme}_preview.html'); temp.append(f)
            open(f, 'w', encoding='utf-8').write(src.replace('<html lang="en">', f'<html lang="en" data-theme="{theme}">', 1))
        # headless Chrome will not make a window narrower than about 500px, so phones are shot through a 390px frame
        def shoot(url, out, w, h):
            with tempfile.TemporaryDirectory() as prof:
                subprocess.run([CHROME, '--headless=new', '--disable-gpu', f'--user-data-dir={prof}', '--hide-scrollbars',
                                '--virtual-time-budget=5000', '--allow-file-access-from-files', f'--window-size={w},{h}',
                                f'--screenshot={out}', url], capture_output=True, timeout=120)
        try:
            for v in ['home', 'papers', 'problems', 'topics', 'study-plan', 'about', 'faq']:
                for theme in ('light', 'dark'):
                    page = f'_{theme}_preview.html'
                    if theme == 'light' or v in ('home', 'topics'):
                        shoot('file:///' + os.path.join(SITE, page).replace(os.sep, '/') + '#' + v, os.path.join(SHOTS, f'{v}-{theme}-1280.png'), 1280, 2400)
                    if theme == 'light' or v == 'home':
                        frame = os.path.join(SITE, f'_phone_{v}_{theme}.html'); temp.append(frame)
                        open(frame, 'w', encoding='utf-8').write(f'<!DOCTYPE html><html><body style="margin:0;background:#888">'
                            f'<iframe src="{page}#{v}" width="390" height="3000" style="border:0;display:block"></iframe></body></html>')
                        shoot('file:///' + frame.replace(os.sep, '/'), os.path.join(SHOTS, f'{v}-{theme}-390.png'), 520, 3000)
        finally:
            for f in temp:
                if os.path.exists(f): os.remove(f)
        print('  screenshots in', SHOTS)

if problems:
    print('PROBLEMS FOUND:', len(problems))
    for p in problems[:60]: print('  -', p)
    sys.exit(1)
print('OK: no garbled, non-ASCII or leftover text found')
