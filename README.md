# Olympiad Paper Archive: website

An independent, unofficial website for the BdMO and BdPhO past-paper archive in `D:\Olympiad`.
It is a static site: plain HTML, CSS and JavaScript, with no server code and no build tools to install.

## Folders

| Path | What |
|---|---|
| `site/` | The website. Upload this folder to any static host (GitHub Pages, Netlify, a university web server). |
| `site/papers/` | The paper PDFs, copied unchanged from the archive. |
| `site/data/archive.js` | All the data the site shows, generated from the archive. Do not edit by hand. |
| `build/build_data.py` | Reads `D:\Olympiad` (read-only) and writes `site/data/archive.js`. |
| `build/check_site.py` | Checks for garbled text, non-ASCII characters and leftovers, on the source files and on every rendered page; takes screenshots. |
| `build/mojibake_detector.py` | The archive's own garbled-text detector, copied unchanged. |
| `shots/` | Screenshots from the last check. |

## Rebuild after the archive changes

```
cd D:\Olympiad\Olympiad-Website\build
python find_pages.py              # which page each problem is on (about 1.5 minutes)
python crop_problems.py all       # pictures of problems cut from the papers (about 6 minutes; delete site/crops and crops.json first)
python audit_crops.py             # no picture may show a printed answer or coloured text
python audit_foreign.py           # lists pictures that may hold more than their problem (foreign_flags.csv): look at each
python build_data.py --with-papers
python verify_papers.py
python check_site.py
python make_single_file.py
```

## Pictures handed over from the archive (2026-12-04)

`python merge_handover.py` adds the clean crops from `D:\Olympiad\_maintenance\handover_antigravity` (read only).
- **Not taken:** problems that already have a website picture keep it, and forum transcriptions are skipped.
- **Coloured marks:** crops with coloured marks are held back (`handover_held_back.txt`) until a person has looked at them. The ones found free of answer marks are listed in `handover_reviewed_ok.txt` and then merged.
- **Pages:** the handed-over page also fills in "Open paper" where the site didn't know the page.
- **Result:** 843 merged on 2026-12-04, bringing the total to 2,013 pictures.

## Pictures taken down (2026-12-04)

Tag check 01 and `audit_foreign.py` found pictures that held more than their own problem. 44 were removed and listed, with the reason, in `build/crops_rejected.txt`; `crop_problems.py` and `merge_handover.py` never cut or merge those again. Those problems keep their "Open paper" link.
- **Answers printed:** three BdPhO 2018 regional files (Cat-B sets 5 and 6, Cat-C set 5) print worked answers with "(Ans) (MEDIUM, EM)". The cutter now treats such files as answer files.
- **Extra content:** a "Part B" heading or the next long problem below the last question; the next row(s) of a table paper; a forum transcription (BdMO 2008 National problem 10).
- **Cut short:** table rows that carry on onto the next page; one clipped top line.
- **Not standalone:** problems that need a setup printed before them.

The cutter now refuses, by itself, a picture with a section heading, forum markup or the next row's Bangla number inside, or one that ends mid-sentence at the page foot. A run therefore needs only a small sample checked by eye.

## Tag check, with every 10% batch of pictures

```
python tag_check.py packet 02     # the batch's doubtful tags plus a random 10% control, tags hidden, as sheets
                                  # then tag tag_checks/02/sheets blind into tag_checks/02/answers.csv
python tag_check.py compare 02    # writes tag_checks/02/review.html: decide each disagreement, then "Save corrections file"
```

- **Who is re-tagged:** the batch's new pictures whose archive tag is medium or low confidence, plus a random 10% (at least 30) of the high-confidence ones as a control. They are mixed, so the tagger can't tell which is which. The control shows how often blind tagging disagrees with tags that are probably right.
- **What the tagger sees:** the sheets show only a code and the olympiad, never the current tags, category or source. `key.csv` links the codes to problems; keep it closed while tagging.
- **The output** is `tag_corrections_<batch>.csv`, the changes a person chose. Apply them to the archive's tag files by hand, then rebuild. The site's topic figures must keep matching the archive's own `topic_frequency.csv`.
- **Never published:** `tag_checks/` is in `.gitignore` and `.vercelignore`.

`find_pages.py` takes English phrases from each problem's machine-extracted text and finds the one page of its PDF that contains them. It moves back a page when the problem's number is printed at the foot of the page before. It keeps a page only when the match is unique. On the problems whose page the archive already records, it agreed 345 times out of 348; in the 3 others, the problem's words were on the page it found. The archive's own page always wins where one exists.

`crop_problems.py` cuts each problem out of its original paper as a picture (`site/crops/`), from the line that starts with the problem's number to just above the next one. It skips any problem where that can't be done with confidence: scanned papers, numbers it can't find, problems that run onto the next page, and forum transcriptions. Where the problem has English text, the crop must contain it. It also skips problems that mention a figure not inside the cut, files that print answers, and any cut without a blank row beside the next problem. Those problems keep their "Open paper" link. The pictures are checked by samples, not one by one: view each cut as a box on its full page, because a cut that lost a line still looks tidy on its own.

Problem statements are never retyped or shown as extracted text. Even after strict filtering, roughly a quarter or more of the archive's extracted texts still had wrong or missing maths (flattened powers, lost fractions, neighbouring problems slipping in). Each problem links to its original paper at its page instead.

`build_data.py` never writes inside `D:\Olympiad`. It stops without writing anything if:
- a tag is not in the taxonomy;
- a problem points at a paper that does not exist;
- a region name has no mapping;
- the site's topic figures differ from the archive's own `topic_frequency.csv`.

`check_site.py` exits with an error if any visible text is garbled or not plain ASCII (the one allowed extra character is the middle dot). It needs Chrome or Edge.

## Paper files

The site serves the PDFs itself. Every "Open" link opens the PDF directly from `site/papers/`, including each category copy, at the right page where the page is known. Each paper row also links to where the paper was first published.

- **Build:** `python build_data.py --with-papers` copies the PDFs (about 780 MB) from the archive into `site/papers/`. Without the flag, and with no `site/papers/` folder, the links fall back to where each paper was published; on Google Drive that is a viewer page, not the PDF.
- **Verify:** `python verify_papers.py` checks that every link opens a real PDF, byte-identical to the archive's file.
- **Permission:** ask the organisers before putting the copies online.

## What the site does not do

- **Problem statements.** It does not reproduce them. The archive's machine-extracted text is often garbled (old-font Bangla especially), so every problem links to its original paper instead.
- **Class ranges.** It states them only where the archive states them: all four BdMO categories, and BdPhO Category C.
- **Contact address.** The About page has a clearly marked placeholder for it. Fill it in before publishing.
