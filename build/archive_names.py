"""Old and new names of the archive's papers (renamed to their codes on 2026-12-25; the folders did not change).

The site keeps using the OLD path everywhere: it is the key of learners' marks and sets, reports, corrections and
/papers/ addresses, it fixes the order of the papers, and the scripts read places, sets, 'solution', 'answer' and
'SECONDARY_bdmoforum' from it. The NEW path is used only to open the PDF in the archive.
  old(p)      any path of a paper -> its old path (relative or absolute; others are returned as they are)
  real(p)     any path of a paper -> where the PDF is in the archive now
  tag_rows(o) the rows of the archive's tag_index.csv, with source_file as the old path
The list is a copy of _maintenance/paper_codes_trial/rename_list.csv, kept in paper_codes/."""
import csv, os
ROOT = 'D:/Olympiad'
_list = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'paper_codes', 'rename_list.csv')
with open(_list, encoding='utf-8-sig') as _f:
    NEW = {r['old_path']: r['new_path'] for r in csv.DictReader(_f)}
OLD = {n: o for o, n in NEW.items()}

def _swap(p, table):
    q = str(p).replace('\\', '/')
    head = ROOT + '/' if q.startswith(ROOT + '/') else ''
    return head + table[q[len(head):]] if q[len(head):] in table else p

def old(p): return _swap(p, OLD)
def real(p): return _swap(p, NEW)

def tag_rows(o):
    with open(f'{ROOT}/_maintenance/data/{o}/tag_index.csv', encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            r['source_file'] = old(f'{o}/{r["source_file"]}')[len(o) + 1:]
            yield r
