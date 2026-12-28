"""The data of the "Olympiad archive: why problems have no picture" dashboard (a Claude artifact), counted afresh.

Run from build/ after a published run:  python -B dashboard_data.py
It writes three files to build/dashboard/ (not kept in git): no_picture.csv (one row per problem without a picture,
its status, the scripts' reason and, for cutter failures, a group), status_by_year.csv (every problem by competition,
year and status) and reason_meanings.csv (a plain-language meaning for every reason). Upload them to the dashboard
and point its three datasets at the new files.

Statuses are counted as review_tool.py's standing() counts them, so the totals match its dashboard and README
section 9. For a problem whose page is not known, it reads the paper (pypdfium2) to say why: no text layer, or on
how many pages the problem's number shows as a plain marker. It only reads the archive."""
import csv, json, os, re, sys, collections
import pypdfium2 as pdfium
HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE); sys.path.insert(0, HERE)
from archive_names import tag_rows, real, ROOT
from pdf_lines import page_lines

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'dashboard')
os.makedirs(OUT, exist_ok=True)
jl = lambda p: json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
crops = jl('crops.json'); fails = jl('crop_fails.json'); pages = jl('pages.json'); scan = jl('scan_fails.json')
rej = set(jl(os.path.join('review', 'rejected.json')))   # as review_tool.py's standing() counts them

GROUP = {}
for g, rs in {
    'Finding the problem': ['number not found on page', 'table row: no single row with its words', 'own text not inside',
                            'position number: no words to confirm it', 'no text layer', 'number centred in its row'],
    'Answer could show': ['answer may be visible', 'file prints answers', 'answer column, rule not found', 'answer line inside the problem',
                          'last on its page, in a file that prints answers', 'continues on next page: answer column'],
    'Page breaks': ['continues over two pages', 'continues on next page', 'starts on previous page', 'table row: starts on an earlier row or page',
                    'continuation: ink at top edge', 'continuation: ink at bottom edge', 'continuation: another number inside', 'continuation: implausible size'],
    'Another problem inside': ['another number follows', 'another number inside', 'next row number inside', 'section heading inside',
                               'table row: another problem inside', 'Bangla version above the number', 'forum markup inside'],
    'Edges and size': ['ink at top edge (no blank row above)', 'ink at top edge (after cut)', 'ink at bottom edge', 'figure cut by the edge (ink on both sides)',
                       'figure cut by the picture edge', 'last column figure runs past the table', 'text cut at the picture side', 'own line cut off',
                       'ends mid-sentence', 'figure mentioned, none inside', 'implausible size', 'no content'],
}.items():
    for r in rs: GROUP[r] = g

docs = {}
def doc(o, f):
    p = real(f'{ROOT}/{o}/{f}')
    if p not in docs: docs[p] = pdfium.PdfDocument(p)
    return docs[p]
def unknown_reason(o, r):
    """Why no page: no text layer at all, or on how many pages the number shows as a plain marker."""
    try: d = doc(o, r['source_file'])
    except Exception: return 'Number not printed as a plain marker'
    no = r['problem_no'].lstrip('0') or '0'
    mark = re.compile(r'^\s*(?:Q(?:uestion)?\.?\s*|Problem\s*|P\.?\s*)?0?' + re.escape(no) + r'\s*[.):\]]', re.I)
    text, hits = 0, 0
    for i in range(len(d)):
        ls = page_lines(d[i])[0]; text += sum(len(l[4].strip()) for l in ls)
        if any(mark.match(l[4]) for l in ls): hits += 1
    if text < 40: return 'Scanned page, number not read'
    if hits == 0: return 'Number not printed as a plain marker'
    if hits > 1: return 'Number printed on several pages'
    return 'Number on one page, not accepted by the page finder'

rows, by_year = [], collections.Counter()
for o in ('BdMO', 'BdPhO'):
    for r in tag_rows(o):
        pid = r['problem_id']; year = r['year/edition'] or 'unknown'
        if pid in crops: by_year[(o, year, 'Picture')] += 1; continue
        group = ''
        if pid in rej: st, why = 'Rejected by hand', 'Rejected after a person looked'
        elif 'ForumPost' in r['round'] or 'SECONDARY_bdmoforum' in r['source_file']: st, why = 'Not attempted', 'Forum transcription (raw markup)'
        elif r['text_status'] == 'unreadable': st, why = 'Not attempted', 'Archive marks it unreadable'
        elif r['round'].startswith('Sample') or re.search(r'solution|answer', r['source_file'], re.I): st, why = 'Answers in file', 'File prints the answers'
        elif pid in fails: st, why = 'Cutter failed', fails[pid][0]; group = GROUP.get(why, 'Other checks')
        elif 'pos' in pid.lower(): st, why = 'Not attempted', 'No plain problem number'
        elif pid in pages: st, why = 'Not attempted', 'Placed on a page, not cut yet'
        else: st, why = 'Page unknown', unknown_reason(o, r)
        by_year[(o, year, st)] += 1
        rows.append({'problem_id': pid, 'competition': o, 'year': year, 'file': f'{o}/{r["source_file"]}', 'status': st,
                     'reason': why, 'group': group, 'scanned_reason': scan.get(pid, '')})

with open(os.path.join(OUT, 'no_picture.csv'), 'w', encoding='utf-8', newline='') as f:
    w = csv.DictWriter(f, ['problem_id', 'competition', 'year', 'file', 'status', 'reason', 'group', 'scanned_reason']); w.writeheader(); w.writerows(rows)
with open(os.path.join(OUT, 'status_by_year.csv'), 'w', encoding='utf-8', newline='') as f:
    w = csv.writer(f); w.writerow(['competition', 'year', 'status', 'problems'])
    for (o, y, s), n in sorted(by_year.items()): w.writerow([o, y, s, n])
tot = collections.Counter(s for (_, _, s), n in by_year.items() for _ in range(n))
print('total', sum(by_year.values()), dict(tot))
print('cutter groups', collections.Counter(r['group'] for r in rows if r['group']).most_common())
print('unknown', collections.Counter(r['reason'] for r in rows if r['status'] == 'Page unknown').most_common())
print('not attempted', collections.Counter(r['reason'] for r in rows if r['status'] == 'Not attempted').most_common())
print('reasons without a group', sorted({r['reason'] for r in rows if r['group'] == 'Other checks'}))

# a plain-language meaning for every reason; a reason without one stops the script
M = [
 ('number not found on page', "The page is known, but the problem's printed number could not be found on it as a problem marker, and no table row matched its words."),
 ('table row: no single row with its words', "In a table paper, the problem's phrases matched no row, or more than one row."),
 ('file prints answers', "The page this problem is on prints an answer ('Ans: C') or a marking key, so no problem on that page gets a picture (checked per page since 14 December 2026)."),
 ('answer may be visible', "Coloured text, yellow or red marks, or an 'Ans:' line inside the cut may be a marked answer."),
 ('answer line inside the problem', "An answer line is printed inside the problem's own region, so any cut would show it."),
 ('answer column, rule not found', "The paper has an answer column, but the rule that separates it could not be found, so the answer can't be cut away safely."),
 ('continues on next page: answer column', "The problem goes on onto the next page, where the answer column could not be cut away safely."),
 ('last on its page, in a file that prints answers', "The file prints answers on some pages. A problem that runs to its page foot or over a page could take in an unnumbered next problem or a marked answer, so its crop waits for a person in the review queue."),
 ('starts on previous page', "The problem's first lines seem to sit at the foot of the previous page."),
 ('continues over two pages', "The problem runs over more than one page break; only one page break is joined."),
 ('continues on next page', "The problem goes on onto the next page and the join was not safe."),
 ('table row: starts on an earlier row or page', "In a table, the problem's row seems to begin on an earlier row or page."),
 ('another number inside', "Another problem's number appears inside the cut."),
 ('another number follows', "The next problem's number appears right below, inside the cut."),
 ('next row number inside', "In a table, the next row's number falls inside the cut."),
 ('Bangla version above the number', "The Bangla version is printed above the problem's number and there is no ruled table row around it, so where the problem starts is unclear. (Inside a ruled table the problem's row is cut since 14 December 2026.)"),
 ('section heading inside', "A section heading (such as Part B) falls inside the cut."),
 ('table row: another problem inside', "In a table row, a second problem shares the row."),
 ('forum markup inside', "Raw forum markup (LaTeX commands) appears in the cut."),
 ('ink at top edge (no blank row above)', "Ink touches the top edge: the cut may have sliced through a line."),
 ('ink at top edge (after cut)', "After cutting, ink still touches the top edge."),
 ('ink at bottom edge', "Ink touches the bottom edge: the last line or figure may be cut off."),
 ('figure cut by the edge (ink on both sides)', "A drawing crosses the cut's edge, with ink on both sides of it, so part of the figure would be lost."),
 ('figure cut by the picture edge', "A drawing runs past the edge of the picture."),
 ('last column figure runs past the table', "In a table paper, a figure in the last column reaches beyond the table, so the row's cut would lose part of it."),
 ('text cut at the picture side', "Text runs past the left or right side of the cut."),
 ('own line cut off', "The problem's own text line is cut through."),
 ('ends mid-sentence', "The cut ends in the middle of a sentence."),
 ('own text not inside', "The archive's words for this problem are not found inside the cut."),
 ('figure mentioned, none inside', "The text mentions a figure, but no drawing is inside the cut."),
 ('implausible size', "The cut is far too small or too large for one problem."),
 ('no content', "The cut holds nothing readable."),
 ('number centred in its row', "The number is centred in a tall row, so the row's start is unclear."),
 ('no text layer', "Scanned page: the scanned-table cutter could not confirm this row."),
 ('continuation: ink at top edge', "The part joined from the next page touches its top edge."),
 ('continuation: ink at bottom edge', "The part joined from the next page touches its bottom edge."),
 ('continuation: another number inside', "The part joined from the next page holds another problem's number."),
 ('continuation: implausible size', "The part joined from the next page has an implausible size."),
 ('position number: no words to confirm it', "The archive numbers the problem only by its position. Position N is tried as printed number N, but the problem's own words were too short or common to confirm that the cut is the right problem."),
 ('Scanned page, number not read', "Scanned paper (no text layer): the problem number in its table row could not be read or confirmed."),
 ('Number not printed as a plain marker', "The text layer exists, but the number is not printed as a plain problem marker (forum-style transcriptions, unusual labels, single stray problems)."),
 ('Number printed on several pages', "The number appears on several pages (files holding several categories) and no category heading could be read."),
 ('Number on one page, not accepted by the page finder', "The number appears on one page, but the page finder did not take it, for example because that page does not fit the problems around it."),
 ('Archive marks it unreadable', "The archive itself marks the problem's text as unreadable."),
 ('No plain problem number', "The archive gives the problem no plain number, only its position ('pos1', 'pos2'), and no page was found for it: most are in scanned papers whose pages must be read by OCR first, or in papers that print no problem numbers at all, such as BdMO 2020."),
 ('Placed on a page, not cut yet', "Its page is known, but the cutter has not tried it yet."),
 ('Forum transcription (raw markup)', "A forum transcription whose text shows raw markup; not cut on purpose."),
 ('File prints the answers', "A sample or solution file that prints the answers."),
 ('Rejected after a person looked', "A person looked at the picture on its page and rejected it; each run cuts it again."),
]
with open(os.path.join(OUT, 'reason_meanings.csv'), 'w', encoding='utf-8', newline='') as f:
    w = csv.writer(f); w.writerow(['reason', 'meaning']); w.writerows(M)
missing = sorted({r['reason'] for r in rows} - {r for r, _ in M})
if missing: sys.exit('reasons without a meaning, add them to M: ' + ', '.join(missing))
print('wrote', OUT)
