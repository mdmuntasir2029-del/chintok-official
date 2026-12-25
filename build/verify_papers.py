"""Check that every paper link on the site opens a real PDF, identical to the archive's file.
Reads D:/Olympiad only. Exit code 1 on any problem."""
import hashlib, json, os, sys
from archive_names import real
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.normpath(os.path.join(HERE, '..', 'site'))
js = open(os.path.join(SITE, 'data', 'archive.js'), encoding='ascii').read()
data = json.loads(js[len('window.ARCHIVE='):].rstrip().rstrip(';'))
if not data['local']:
    print('The site is in link-to-source mode; run build_data.py --with-papers first.'); sys.exit(1)

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()

bad = []
for p in data['papers']:
    site_copy = os.path.join(SITE, 'papers', p['f'])
    original = real('D:/Olympiad/' + p['f'])
    if not os.path.isfile(site_copy): bad.append('missing: ' + p['f']); continue
    with open(site_copy, 'rb') as f:
        if f.read(5) != b'%PDF-': bad.append('not a PDF: ' + p['f']); continue
    if sha(site_copy) != sha(original): bad.append('differs from the archive: ' + p['f'])
print(f'{len(data["papers"])} paper links checked, {len(bad)} problems')
for b in bad[:20]: print('  -', b)
sys.exit(1 if bad else 0)
