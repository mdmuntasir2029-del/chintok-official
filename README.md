# Olympiad Paper Archive

A free archive of past papers from the **Bangladesh Mathematical Olympiad (BdMO)** and the **Bangladesh Physics Olympiad (BdPhO)**:
- every paper as published;
- every readable problem tagged by topic;
- how often each topic comes up;
- a study plan;
- a public website.

A 15-year-old student built it, and the family plans to donate it to the BdMO organising committee. It is **independent and not affiliated** with BdMO or BdPhO. It carries no logos and nothing that suggests it is official.

This README is the single source of truth for the project: the archive, the website, how both are built and checked, and their limits. Rules for Claude sessions working on it are in [CLAUDE.md](CLAUDE.md).

**Contents**
1. [The two parts](#1-the-two-parts)
2. [What the archive holds](#2-what-the-archive-holds)
3. [Scope and sources](#3-scope-and-sources)
4. [Coverage gaps](#4-coverage-gaps)
5. [Topic tags and how accurate they are](#5-topic-tags-and-how-accurate-they-are)
6. [Key findings](#6-key-findings)
7. [Study material](#7-study-material)
8. [The website](#8-the-website)
9. [Problem pictures (crops)](#9-problem-pictures-crops)
10. [Tag check](#10-tag-check)
11. [Building and checking](#11-building-and-checking)
12. [The archive's maintenance folder](#12-the-archives-maintenance-folder)
13. [Rules that never change](#13-rules-that-never-change)
14. [Caveats](#14-caveats)
15. [Open items](#15-open-items)

---

## 1. The two parts

| Part | Where | What |
|---|---|---|
| **The archive** | `D:\Olympiad` (a copy of its documents is in [docs/archive](docs/archive)) | The papers, topic PDFs, analysis and study material, all as PDFs. Its build scripts and data live in the hidden `D:\Olympiad\_maintenance`. |
| **The website** | `D:\Olympiad\Olympiad-Website` (this repository) | A static site built from the archive. It reads the archive and never writes to it. |

The archive is the authority. The website only presents it and checks that its figures match the archive's own.

**The archive's documents in this repository:** [docs/archive](docs/archive) is a copy of the documents this README refers to, at the same paths as in `D:\Olympiad`, so a visitor can open them. It is not deployed to the website (`.vercelignore`). It holds:
- the top-level PDFs: [README.pdf](docs/archive/README.pdf), [Study_Plan.pdf](docs/archive/Study_Plan.pdf), [PROJECT_SUMMARY.pdf](docs/archive/PROJECT_SUMMARY.pdf), [Scope_and_Caveats.pdf](docs/archive/Scope_and_Caveats.pdf);
- per olympiad ([BdMO](docs/archive/BdMO), [BdPhO](docs/archive/BdPhO)): `Coverage.pdf`, `Missing.pdf`, `Sources.pdf`, `Unlabelled_Categories.pdf`, `Year_Gap_List.pdf`, the `Analysis` and `Study` folders, and the `Topics` guides (`README.pdf`, `taxonomy.pdf`, `Tag_Definitions.pdf`, `Tags_Needing_Review.pdf`);
- from `_maintenance`: [MAINTAINER_NOTES.md](docs/archive/_maintenance/MAINTAINER_NOTES.md), [sources_master.csv](docs/archive/_maintenance/sources_master.csv) and the [data](docs/archive/_maintenance/data) CSVs (tag index, topic frequency, missing papers, year gaps, changed ids).

Left out on purpose:
- the papers themselves: the website already carries them in [site/papers](site/papers);
- the one-PDF-per-problem `Topics` folders: about 12,800 files, 720 MB, all made from the papers;
- `machine_text.jsonl` and `extracted_text/`, which hold garbled machine text;
- the saved forum pages and the Google Drive mirror, which are third-party copies;
- the archive's scripts, logs and crops.

The copy is dated 2026-12-05. The archive in `D:\Olympiad` stays the authority.

## 2. What the archive holds

Figures as the website reads them from the archive's tag index (December 2026):

| | BdMO | BdPhO |
|---|---|---|
| Question papers (PDF) | 1,164 (incl. 829 split copies and 30 from secondary sources) | 243 (incl. 28 official solutions and 4 sample sets) |
| Problems in the tag index | 9,434 | 2,101 |
| Tagged by topic | 9,286 | 2,099 |
| Unreadable (not tagged) | 148 | 2 |
| Years | 2004-2026 | 2nd-16th edition, 2012-2026 |
| Categories | Primary, Junior, Secondary, Higher Secondary | A, B, C, D |

The archive's own PROJECT_SUMMARY (dated 2026-11-28) gives slightly different figures (9,235 tagged; 245 BdPhO PDFs). Both differences have reasons:
- **Tagged problems:** 53 more problems were tagged after that date.
- **BdPhO PDFs:** 2 of the 245 are rules notices, not question papers.

**Archive layout** (`D:\Olympiad`, every user-facing file is a PDF):

| Folder or file | What is inside |
|---|---|
| [`README.pdf`](docs/archive/README.pdf) | Start here: what to open first. |
| [`Study_Plan.pdf`](docs/archive/Study_Plan.pdf) | A 12-week plan using both olympiads (a suggestion, not an official guideline). |
| [`PROJECT_SUMMARY.pdf`](docs/archive/PROJECT_SUMMARY.pdf), [`Scope_and_Caveats.pdf`](docs/archive/Scope_and_Caveats.pdf) | Main numbers and findings; what the archive covers and its limits. Their content is merged into this README. |
| `<Olympiad>/Papers` | The question papers by year (BdPhO: edition), round and category, as downloaded, plus split copies, i.e. one category or region cut out of a combined paper (e.g. `BdMO_2015_Regional_Ctg_Secondary.pdf`). Folders starting with `_` hold papers whose round or category is not stated at source. Category folders with split copies have an `INDEX.pdf`. |
| `<Olympiad>/Topics` | Every tagged problem, one PDF each, by category, then by topic (`by_topic`) and by pairs of topics (`by_combination`). Each links to its original paper. The topic list is `taxonomy.pdf`. |
| `<Olympiad>/Analysis` | `topic_frequency.pdf` (all categories), one `Topic_Frequency_<category>.pdf` per category, `Category_Comparison.pdf`. |
| `<Olympiad>/Study` | Per main topic: `notes.pdf` (key ideas, original worked examples) and `practice.pdf` (real past problems, easiest first). `Syllabus_by_Category.pdf`. |
| `<Olympiad>/Coverage.pdf`, `Missing.pdf`, `Unlabelled_Categories.pdf`, `Sources.pdf` | Which years, rounds and categories exist; what is missing and where it was searched for; what is unlabelled at source; where every paper came from (address and date). |
| `_maintenance` (hidden) | Scripts, data, logs and source notes. See [section 12](#12-the-archives-maintenance-folder). |

## 3. Scope and sources

- **The rule used throughout:** problems are never invented, rewritten or paraphrased. Every paper is the file as downloaded, or a page-for-page split copy of it. Year, round and category labels are used only when the source states them or they are printed on the paper. Otherwise the folder or file says "unlabelled at source", "RoundUnlabelled" or "RegionUnlabelled".
- **BdMO, official:** matholympiad.org.bd: its questions page and the official Google Drive folder it links to (all 243 files), plus 9 question posts on the site (National 2020 and 2021).
- **BdPhO, official:** bdpho.org past papers (239 files, 28 of them official solutions) and 4 sample-question PDFs.
- **Secondary sources (BdMO only, used only to fill gaps):**
  - files marked `SECONDARY_`: 9 AoPS printable PDFs, 4 mathbustle PDFs, and four finds of 2026-11-27 (one PDF attachment and three problem-set threads from the old BdMO forum, read through the Internet Archive);
  - files marked `WAYBACK_`: the 2013 National papers (all four categories), posted on that forum by its "BdMO" account.
- **Not used:** Kaggle and the AoPS collection pages (bot checks, not bypassed), Facebook (sign-in required), Cheenta (same BdPhO papers as bdpho.org).
- **Split copies** were cut at the category and region headings, checked on the rendered pages. Where a new section starts part-way down a page (the 2020 "Full Problemset"), that page is in both copies.
- **Round labels** on split copies follow the heading printed on the paper (বিভাগীয় = Divisional, আঞ্চলিক = Regional), which sometimes differs from the source's file name. Example: the 2007 and 2009 files named "regional" print বিভাগীয়.
- **One oddity:** the 2008 "Sylhet" paper's heading names Bogura, while its footer names a venue in Sylhet. The copy keeps the name Sylhet.
- **Class ranges:** BdMO Secondary is classes 9-10. BdPhO Category C is classes 9-10 (SSC candidates), per bdpho.org's notice for the 17th BdPhO (2027), kept in `BdPhO/Papers/_rules_and_notices`.

## 4. Coverage gaps

- **BdMO National:**
  - no paper at all for 2017 or 2025 (the official Drive has no 2025 folder, and none was found anywhere);
  - 2011, 2015 and 2016 are covered only partly, by secondary copies or forum transcriptions;
  - 2013 is complete from the forum archive.
- **Truncated at source:** six BdMO PDFs don't open (four from 2005, 2011 Rangpur, 2011 Bogra). Bogra is covered by a mathbustle copy.
- **BdPhO:**
  - the 1st edition has no papers, and there's no 16th (2026) national paper;
  - national papers are missing for some categories in the 4th-6th and 8th-10th editions;
  - regional papers start at the 8th edition, and selection rounds exist only for the 11th-13th.
- **Full lists:** `BdMO/Missing`, `BdPhO/Missing`, `BdMO/Unlabelled_Categories`, and the Coverage PDFs.

## 5. Topic tags and how accurate they are

- **How tags were made:** every tag was assigned by reading the problem, one decision per distinct problem text. No keyword rule decided any tag. Tags read from short stems, or from page images ("rendered_page"), are marked medium confidence.
- **Taxonomy:**
  - BdMO: NumberTheory, Geometry, Algebra, Combinatorics, ArithmeticLogic.
  - BdPhO: Mechanics, Thermal, WavesSound, Optics, ElectricityMagnetism, ModernPhysics, UnitsEstimation, ExperimentalData.
  - Each has subtopics (`taxonomy.pdf`). A problem has one main tag and may have a second.
- **First audit (2026-11-27):** 60 rows.
- **Wider audit (2026-11-28):** 200 random rows, 25 in each of 8 groups, each checked against the paper:
  - main topic wrong: 0-12% per group, before fixes;
  - BdMO Secondary was highest, at 3 of 25, so all 1,599 Secondary problems were read again: about 1.3% needed a different topic, and a fresh 25-row check then found 0 errors;
  - subtopic wrong: 0-8% per group;
  - problem or number wrong: 0-4% for papers with a text layer, but 24% for problems read by OCR from page images.
- **Error ranges are rough:** with 25 rows per group, each error rate is only roughly known. The 95% range for 0 errors out of 25 is 0-13%, so treat small differences between topic shares as noise.
- **Fixed along the way:**
  - in 16 of the 2012 all-category papers, the problem text came from another section (the tags were right);
  - four BdPhO papers number their options like their questions;
  - some Bangla-numbered papers had problem 1 starting at the date line.
- **Rescued from "unreadable":** 991 problems had English or maths in the same paper and were tagged on 2026-11-27, at medium confidence where fragmentary. A 25-row check found no clear errors.
- **"posN" numbers:** in papers numbered in Bangla numerals and read by OCR, "posN" means the N-th problem the English OCR could read, not the printed number. Use the linked paper.
- **Ongoing checks:** each batch of pictures gets a blind tag check ([section 10](#10-tag-check)).

## 6. Key findings

From the archive's PROJECT_SUMMARY (2026-11-28; shares of tagged problems that use each topic). The website shows the current figures, which the build checks against the archive's `topic_frequency.csv`.

- **BdMO Secondary (2,320 problems):** Number Theory 32%, Geometry 29%, Algebra 19%, Combinatorics 17%, arithmetic/logic 7%. Geometry is the most common topic among the late, harder problems in every category except Primary.
- **BdPhO Category C (567 problems):** Mechanics 46%, Electricity & Magnetism 24%, Thermal 11%, Modern Physics 10%, Optics 7%.
- **Across categories:**
  - BdMO: arithmetic/logic falls from 28% (Primary) to 7-8% (Secondary, Higher Secondary), while Algebra and Combinatorics grow.
  - BdPhO: Mechanics falls from 62% (A) to 42% (D), while Modern Physics grows from 1% to 14%.

Topic shares describe past papers, not future exams.

## 7. Study material

- **`Study_Plan.pdf`:** 12 weeks, with 60% on your own category, 25% on the category above and 15% on the one below.
- **Topic folders:** 10 of them, each with notes and practice lists of real past problems, easiest first, each showing its category.
- **Worked examples:** the notes hold 43 original examples, written for this guide and labelled as such. Their numbers were checked by a script; they are not archive problems.
- **What each category needs:** `BdMO/Study/Syllabus_by_Category`, `BdPhO/Study/Syllabus_by_Category`.
- The study plan is a suggestion, not an official guideline.

## 8. The website

A static site: plain HTML, CSS and JavaScript, no build tools. Visual style follows the apple-design skill. An admin panel (section 16) adds a small API next to it; the site works without it and falls back to the page as built.

**Pages** (plain `#name` addresses): home, papers (by year, round, category), problems (filter by topic, several topics at once, "all" or "exactly these", common combinations), topics (frequency charts), study plan, about (with "Send us a paper"), FAQ, settings and help; with an account, also my progress, similar problems, saved problems, worksheet, timed test and shared sets.

**Navigation (2026-12-17):** the header holds the logo, Papers, Problems (with its menu, see "Accounts" below; renamed from "Problems by topic" on 2026-12-19) and Topic frequency, the theme button and the account button; on phones it is one row ("Problems", "Topics", the name left to the logo's label) that fits without scrolling from 320px up (2026-12-20: under 520px "Sign in" is a person icon, under 390px the theme switch is only in Settings and help), and since 2026-12-18 it slides away while scrolling down and comes back on any scroll up (never near the top, while the menu is open or while focus is in it; the Problems count bar moves up with it). About, FAQ, Settings and help (and the study plan on staging) are in the ☰ menu in the margin square and in the footer.

**Search:** a word of one or two letters matches whole words only ("Category C" finds the Category C papers, not every paper with a "c" in it). When a paper search finds three papers or fewer, the list offers the same words as a problem search: the topics, subtopics, category, round and years in it become the Problems view's filters, and the rest searches paper names ("geometry": no paper, 2,326 problems).

**Years with no papers:** a year the archive lists as missing altogether (`missing.csv`: BdMO 2025, no paper found in the official sources) is striped in the home page's year grid, with a line in its key, instead of plain grey.

**Accounts (2026-12-18):** a free account (the "Sign in" button at the right of the header, `#account-signup` / `#account-signin`) unlocks the practice tools, all in `site/assets/learn.js`. Without one they are still shown, dimmed with a lock, and pressing one opens the sign-up page. Reporting a mistake, suggesting a topic and sending a paper never need an account.
- **On each problem:** Solved, Attempted or Stuck (replacing the old browser-only "Mark done"; those marks become "solved" at sign-up), "Remind me in" 3, 7 or 21 days for attempted or stuck ones, "Save" (to Saved), and "Similar problems" (`#similar-<id>`: same subtopic, then the same mix of topics, then the same main topic and category).
- **The Problems menu** (2026-12-19): pointing at Problems in the header (on a touch screen, the first tap; the second tap goes to the page) opens a menu of All problems, **Custom worksheet** (`#worksheet`) and **Timed test** (`#test`). The two are pages of their own, each with the full Problems filters (with their own state, drawn by the same `renderProbFilters`): a worksheet of 5, 10 or 15 problems at random from the filters (problems with a picture and unsolved ones first; "New problems, same filters" draws again), and a test of 5 problems in 30 minutes or 10 in 60 (the clock survives a reload). Signed out, the two menu items show a lock and open the sign-up page.
- **My marks as a filter** (2026-12-19): a row of chips in the Problems filters (so on Custom worksheet and Timed test too; inside "More filters" since 2026-12-20, which counts it as on and opens by itself when a count on My progress is followed, and the tour opens it for its step): All, Not marked, Solved, Attempted, Stuck, each with its count among the other filters' problems (kept up to date as problems are marked). Signed out, Solved, Attempted and Stuck show locked. Every other list of problems (Saved, collections, a worksheet, a shared set, Similar problems) has the same chips over it, which show or hide its cards.
- **Share this view** sits beside the Problems filters (at the right of the olympiad switch): it copies the page's address, with every filter in it.
- **Sets:** "Saved" (`#myset`, up to 60 problems saved with "Save"), worksheets and collections (named sets kept under My progress, `#collection-<n>`; "Add to my collections" on any set) print as a clean sheet of the pictures and can be sent to a class as a link (`#set-<id>`), which anyone can open without an account.
- **My progress** (`#me`): the streak (a day counts when a problem is marked or a test taken), a problem of the day for each category (since 2026-12-20: eight a day, one for each BdMO and BdPhO category, listed by olympiad; a new one each day by the device's date, and a tab left open past midnight switches to it; the same for everyone on a date, from problems with a picture; it opens in a popup with its card, and Similar problems from there), reminders due, per-topic completion bars ("Geometry: 14 of 62 solved"), Saved and the collections, past tests and the account's details (folded away under "Account" since 2026-12-20, when the page was eased: smaller section headings with room between them, Marked as three numbers, slimmer bars). Staff in their learner account get an "Admin panel" button at the top. The home page shows the streak and problem of the day too. A returning learner's account button shows at once: a small inline script in `index.html` reads the saved sign-in before the data file loads, so "Sign in" no longer flashes first.
- **Welcome tour** (2026-12-19): right after a new account is made, a 12-step tour walks the real pages, dimming all but one feature at a time with a card beside it: marks, reminders, Save, Similar problems, the My marks filter, Share this view, the Problems menu (worksheet and timed test), the home page's streak and problems of the day, My progress and its topic bars, and the account button. Back, Next, the arrow keys, Skip and Esc work; it marks or saves nothing. "Take the tour" on My progress runs it again.
- **Storage:** a learner's progress is one JSON document, kept in the browser and saved to the account (`/api/account/data`) a moment after each change, so it works offline and on every device. The account side is in section 16 ("Learner accounts"); until Supabase is connected, signing up says accounts are not switched on yet.

**Look:** the site is drawn as a white ruled exercise book (khata) and opens in the light theme for everyone, whatever the device's dark-mode setting. The moon/sun button at the right of the navigation bar switches to dark and remembers the choice in the browser (`localStorage`, key `theme-v2`); a small script in the page head applies it before the page draws.

| Path | What |
|---|---|
| `site/` | The website. Deployable to any static host; this repository deploys it with Vercel. |
| `site/papers/` | The paper PDFs, copied byte-for-byte from the archive (about 780 MB). |
| `site/crops/` | Problem pictures (WebP), see [section 9](#9-problem-pictures-crops). |
| `site/data/archive.js` | All data the site shows, generated. Never edit by hand. |
| `site/Olympiad-Paper-Archive.html` | Single-file copy of the site. |
| `site/list.html` | Every paper as a plain list of links, no JavaScript (for old or slow devices; the page's `<noscript>` and footer link to it). Made by `make_static_list.py`. |
| `site/assets/learn.js` | Accounts and the practice tools that need one (marks, reminders, sets, worksheets, tests, sharing, My progress, the sign-up page). Loads before `app.js`, which hands it the data (`LEARN.init`). |
| `site/favicon.ico`, `site/assets/favicon-32.png`, `site/assets/og-image.png` | The tab icon (16, 32 and 48 px) and the link-preview image (1200 x 630): the red Chintok logo on white (owner, 2026-12-20). Made by `make_icons.py`. `index.html` carries the share tags itself (`og:*`, `twitter:card`), so a shared link shows the logo even when Global settings has no share image. |
| `site/sw.js`, `site/manifest.webmanifest` | Installable app and offline use: the page and pictures are kept after a visit; papers only when the reader presses "Save offline" (Papers page, or all papers in a list at once; Settings and help lists and removes them). |
| `build/` | The scripts (below). Kept in git, not deployed (`.vercelignore`). |
| `tag_checks/` | Tag-check packets. Never in git or deployed: the key links codes to problems. |
| `shots/` | Screenshots from the last check (not in git). |

**What the site does not do:**
- **Problem text:** it shows no machine-extracted problem text. Even after strict filtering, roughly a quarter of the extracted texts had wrong or missing maths (flattened powers, lost fractions, neighbouring problems slipping in), and old-font Bangla is often garbled. Problems are shown as pictures cut from the original paper where that can be done safely, and always link to the paper at the right page.
- **Class ranges:** it states them only where the archive does (all four BdMO categories, and BdPhO Category C).

**Paper links:** every "Open" link opens the PDF itself from `site/papers/`, at the problem's page where known, and each paper row also links to where it was first published. Without `site/papers/`, links fall back to the original source (on Google Drive that's a viewer page, not the PDF). The organisers allowed the copies to be published (2026-12-05). To keep them off Vercel anyway, add `site/papers` to `.vercelignore`.

**Pages:** `find_pages.py` finds each problem's page from English phrases in its machine text. It keeps a page only when the match is unique, and it agreed with the archive's recorded page 345 times out of 348. The archive's own page always wins where one exists.

## 9. Problem pictures (crops)

**Current state (2026-12-15):** 9,762 pictures, 84.6% of the 11,535 problems. Earlier runs added the BdMO and BdPhO nationals, most BdPhO papers and the BdMO regionals, plus 843 clean crops handed over from the archive's own pipeline. On 2026-12-05 the table-rule fix (below) added 182 problems that sit in table rows, table-row matching added 540, mostly from the 2012 regional papers, the sharper next-page test (below) added 79, ignoring page footers when looking for problem numbers added 284, and joining problems that run onto the next page, plus reading a "Problem 5" heading that stands alone on its line (the BdMO 2026 regional papers), added 288, and starting table-row problems at their row's top rule added 437. The page finder (below) then added 849 problems whose page the archive doesn't record. Allowing blue question text (below) added 193, mostly the 2006 divisional papers, and starting merged lines at the number's own glyph added 53 from the 2022-23 papers, then 184 more once the cut-off and other-number checks also used glyph positions on those pages. On 2026-12-06 reading "(3)" numbers and finding unreadable numbers by the problem's words (below) added 53 from the 2012 and 2014 nationals, and a sharper top cut and footer test added 14 more. Ending table rows at the next row's rule, checking merged lines by glyph wherever they occur, and reaching text below 93% of the page added 155. A narrower "figure needed" test added 54, and counting a joined problem's next-page text as its own added 20. Counting answer colour only on text lines, and ignoring a highlighted problem number, added 50 (the 2008 Mymensingh papers and BdPhO regionals with coloured drawings). Leaving the page footer out of the cut-off check for the last problem on a page added 52 from the 2022-23 papers. A narrower figure-reference test added 31; three published pictures whose figure beside the text was cut off were removed, and the check that keeps a figure in a cut-off last column (broken since it was written) was fixed. A figure in the answer column now keeps the column in the picture (owner, 2026-12-06), which brought those three back whole. Reading merged lines in the own-text check and ignoring phrases shared by many problems (a paper's instructions copied into the archive text) added 54. A new bottom-edge test found 69 published pictures whose last line or figure was cut by the picture's bottom edge; they were taken down and cut again, 35 came back whole, 34 have no picture for now. On 2026-12-12 a cut lying on a table row's own bottom rule was accepted (descenders and rule stubs just above it are not a cut), which brought back 24 of them. Reading each category's heading in files that hold all categories (below) then placed 378 more problems on their pages, and 341 of them were cut, mostly from the 2006-2019 regional and divisional papers. A cutter for scanned table papers (below) added 478 more, and reading the category pages of files whose headings can't be read added 103, from the 2012 regional papers. On 2026-12-13 reading Bangla digits in scanned papers and filling single unread numbers added 108, and filling category pages between headings added 22, from the 2011 all-category files. A later run the same day added 66: 46 from taking a problem's page from its two neighbours and counting table rows from them (below), mostly the 2012 regional papers, and 20 scanned pictures from files that number each category from 1 (2007 Barishal Higher Secondary, 2010 Gaibandha Secondary). A third run that day (the picture review below) cut 177 published pictures again with the current cutter and took 3 down, leaving 9,223. On 2026-12-14 the sharper footer test (below) added 8 and completed 2, giving 9,231. A second run that day cut bilingual table rows whose Bangla version sits above the number (below) and added 38, giving 9,269. Then the 28 rows of the scan queue (below), checked and accepted by a reviewer, were published, giving 9,297. A reviewer then decided the 196 held-back crops: 155 accepted, 41 rejected. Checked as boxes on their pages, 16 of the 155 had a hard fault (a figure printed elsewhere and left out, a last line cut off, an answer printed in bold, another heading inside); they are held in `build/review/hold.txt` for the owner, and the other 139 were published. One site picture the reviewer marked wrong (BdMO 2006 National Secondary P10, which held the first line of P11) was taken down, giving 9,435. The sharper footer test (below) then cut 9 more problems whole, giving 9,444, and made new cuts of 33 rejected problems (19 of the 42 just rejected, 14 rejected earlier), which wait in the review tool's "Re-cuts" queue. A reviewer then accepted all 33 re-cuts (published), rejected 5 of the 15 held crops, and marked 5 site pictures wrong (BdMO 2008 Khulna Primary P06, missing its last line; 2009 National Higher Secondary and Secondary P02, cut through the fraction at the bottom; 2010 National Secondary P02 and P03, cut through P3's fraction); all 5 were confirmed on their pages and taken down, giving 9,472. Two of them were cut again whole and wait in the Re-cuts queue. The reviewer also accepted the other 10 held crops; those stay held until the owner decides (`apply_reviews.py --held`), and the 2 with the answer printed in bold can never be published. The next run (owner's target from then on: at least 150 new pictures a run) added 90, giving 9,562: a printed answer line ("Ans: (d)") that stands alone under a problem is now cut off above it instead of refusing the problem (16, BdPhO 2021-22), a tick mark on an option counts as a visible answer, the Bijoy-font footer ("12 ... 2006 | 3") is recognised, a number that starts a wrapped line or a ratio such as "3:2" is no longer read as a problem number, other numbers count only in a table's number column, the previous page's matching number counts only when no later number follows it, a next number in the same style and column is accepted even when the page has other numbered lines, and a problem whose rest sits in an unnumbered row at the top of the next page's table is refused (2009 Dhaka Secondary P06). Every one of the 90 was checked as a box on its page; a check over the published pictures found none affected by the stricter rules. `audit_gaps.py` no longer flags a lone answer line left under a cut. The next run published the 2 re-cuts and added 152, giving 9,716 (84.2%). 27 came from a table-row rule: a problem whose row has no number of its own is taken from the previous page's last numbered row when that row's number is the one wanted (2011-2019 regional papers); and a page-footer rule no longer takes a problem's last line ending in a number for the footer when a lettered line follows it. 125 came from a new cutter for scanned table papers, `crop_scanned_numcol.py` (below), mostly the 2007 and 2009 divisional papers. Every one of the 152 was checked as a box on its page. The owner then had the review tool's open sections resolved: the 10 crops held for the owner were rejected (each leaves out a figure or shows an answer, so none could be published as cut), the reviewer's accepted held-back crop (BdPhO 2021 Regional C P04) was published after a check on its page, and the site picture the reviewer marked too large (BdMO 2013 Jessore Junior P10) was taken down. The tool now leaves out queues with nothing left to review. The third run on 2026-12-15 added 26 and took 25 down, giving 9,717 (84.2%). The owner ruled that a figure printed outside a problem's own region (on another page, above an earlier problem, or nowhere) is the setter's fault: such problems are published without it, and 9 rejected only for that reason came back. A new check (`figure_cut_ink` in `crop_problems.py`) refuses any cut whose top or bottom edge passes through a figure, confirmed by ink on both sides of the edge, including the edge of a neighbour's figure inside the picture; run over the published pictures it found 20 such faults, and 5 more were found by eye on the same sheets (BdMO 2017 Regional Primary P09, BdPhO 2018, 2020, 2024 and 2025 regional sets). All 25 were checked on their pages, taken down and added to the rejected list, so each run cuts them again. Other new rules: a figure label cut by the edge, a titled unnumbered problem below the last one on a page ("Induction in a Circular Loop"), a next number glued to its text ("8 4 ..."), text sliced at the picture's side, and a kept answer column that holds any text in a file whose table has an answer column (2008 Faridpur Higher Secondary P09 showed "√3/2 m"; the merged heading "নং সমস্যা উত্তর" is now read). A rejected problem whose rows were misread (2021 bilingual rows) is no longer cut again, and a re-cut within 4 pt of its rejected box counts as the same cut. The 2010 regional scans numbered by position ("pos1" …) can't be mapped to printed numbers: the archive lists fewer rows than the papers print. Every one of the 26 and the 14 re-cuts now in the review tool was checked as a box on its page. A reviewer then accepted all 14 re-cuts (published) and one held-back crop, and marked 5 site pictures wrong (three with a large blank band under the problem, one with P8's last line at the top, one holding the next titled problem); all 5 were confirmed on their pages and taken down, giving 9,727. The fourth run worked the rejected list: when a picture's top or bottom edge cuts a figure or slices a text line, the cutter now moves that edge instead of refusing (`fit_figures`, `fit_lines`): a neighbour's figure or line is left out if nothing of the problem is lost, the problem's own figure, label or last line is taken in whole if no other text comes with it, and the picture is rendered again from the page. That made whole cuts of 16 rejected problems (BdMO 2013 and 2024 regional, BdPhO 2018 and 2024 regional sets, 2008 Mymensingh Primary P05), which wait in the review tool's Re-cuts queue. A problem in a file with an answer column may now be joined to its rest on the next page when that column is empty in its band, checked by ink as well as by text (an answer drawn as a figure, "√3/2 m", counts); that added 2, giving 9,729. A rejected problem whose re-cut a person rejected again for a cut figure stays rejected, and the re-cut queue keeps only problems still being cut again. The fifth run added 14, giving 9,743 (84.5%): outside a table row, a number indented at least 10 pt right of the problem's own number (and left of the page's middle) is a list item or an answer option of that problem ("1. 2U  2. U/2", "1. Haloom has ..."), not another problem, unless the problem runs onto the next page (2022 National Higher Secondary P04 lost a line that way, so it is refused). Every one of the 14 was checked as a box on its page. The owner then asked for a best-effort cut of every problem that can be cut at all, for the owner to approve (below). A reviewer then accepted all 17 re-cuts and both held-back crops (each had been checked as a box on its page first); they were published, giving 9,762 (84.6%), and the 17 re-cut problems left the rejected list. On 2026-12-18, with every site picture reviewed, the 20 the reviewer marked wrong were taken down, giving 9,742 (84.5%), and every rejected problem was cut again (`crop_problems.py new --all-rejected`, owner: "re-crop all the rejected pictures and put it up for review"). Looking at the first re-cuts on their pages found 10 of 18 faulty, so the re-cut step got hard rules of its own: in bilingual rows the cut ends at the English row when a row below it holds text (the BdPhO 2018 Sets 5 and 6 print the answer there); a line the bottom edge cuts through, such as a fraction's denominator over the row's rule, is taken in whole; ink above the row's top rule is left out; a joined next-page part with ink in the answer column is refused (the Bijoy-font heading "DËi" is now read as the answer column); a cut whose ruled cell starts higher with ink in between (a figure above the text in the same cell) is refused; a cut must move the edge a person faulted ("at the very bottom") and must take the next page in when a person said it continues there. Problems whose answer shows in the problem itself (a bold option) and misread 2021 bilingual rows are not cut again. That left 16 re-cuts, each checked as a box on its page, in the review tool's Re-cuts queue; the other rejected problems got a best-effort cut, labelled "rejected before" with the earlier reason, in the owner's queue (63 of them; 33 got none because the only cut found is the rejected one). A reviewer then accepted 11 of the 16 re-cuts (published, giving 9,753, 84.6%) and rejected the 5 BdPhO 2018 ones that end at the English row; those stay rejected with their boxes recorded. A problem that runs onto the next page in a file with an answer column is now cut at the column's left rule on both pages, instead of being refused when the next page's column holds its answer; that added 2008 Faridpur Higher Secondary P09 and re-cut BdMO 2006 Rangamati Higher Secondary P08, which a reviewer accepted, giving 9,755 (84.6%).

**Scanned papers by the number column** (`crop_scanned_numcol.py`, 2026-12-15): where `crop_scanned.py` cannot confirm a table's rows, this cutter reads the blocks of ink in the number column, each one a printed number (English or Bangla digits, whichever reads more of the file in sequence). A number counts only when a neighbour agrees (n - 1 before or n + 1 after, or n - 2 / n + 2 across one unread block), and a single unread block between two agreeing numbers is filled. A problem is cut from blank rows (or the table's rule across both columns) just above its number to those above the next number; the last problem on a page is joined to its rest under the next page's heading only when that heading is found and the page is printed at the same size. A file with ink in any answer cell is not cut at all. Its refusals are in `build/numcol_fails.json`.

**How `crop_problems.py` cuts a picture:**
- It finds the line that starts with the problem's printed number and the next number below it, at the left margin, in the same numbering style. Since 2026-12-05 footer lines are never taken for numbers: many regional papers print the date and venue at the foot, starting with the day ("12 January 2017, ..." in Bangla), which used to read as problem 12 and block the problem above it. A labelled number may stand alone on its line ("Problem 5"), and a decimal such as "1.3m/s" is never a number.
- **Problems that run onto the next page** (since 2026-12-05) get one picture: this page's part, a faint grey line, then the next page's part. The next page's part is:
  - in a ruled table, the unnumbered rows above the first numbered row (a carried-over row's number cell is empty to its edges; a header's "নং" is not);
  - otherwise the lines from below the page header (lines repeated at the top of other pages, or anywhere on the page before) down to the next problem's number, a section heading, an "Answer:" line or the footer.
  It is not joined, and the problem is cut on its own page, when the next page opens with problem 1 (a new paper) or a paper's heading block ("Category", "Time:", "সময়:"), or when the problem ends with its marks ("(10 marks)"). It gets no picture if the rest runs past that page too, or if the next page's part has another number, ink at its cut edges, coloured text, an answer or forum markup. `crops.json` records the second part as `p2` and `box2`, and both audits check it.
- A lone full-width rule far below the text (a footer's rule) is trimmed off the bottom.
- Both cuts land on fully blank rows. Since 2026-12-05, a row counts as blank when the only ink in it belongs to a table's vertical rules (columns inked from top to bottom of the strip), so problems inside table rows can be cut too. It renders at 144 dpi with pypdfium2, saves WebP with Pillow, and trims blank sides.
- **Table-row matching** (since 2026-12-05), when the number can't be read as text (the 2012 papers print it in a font that extracts as control characters):
  - the table's rows are found from its drawn rules (one unbroken stroke; a Bangla headline breaks between words);
  - the problem's row is the only one holding its own English phrases;
  - the cut takes the row with both its rules;
  - the row is skipped if its number cell is empty (it carries on from an earlier row or page), if another problem's phrases are inside, or if it is the page's last row and the next page starts with an unnumbered row.
- **A problem in a table row** (since 2026-12-05): when a rule (one unbroken stroke over a third of the page width) lies within 14 pt above the number, the picture starts at that rule, as the row's top border, instead of looking for a blank row above (there is none between rows). The bottom cut prefers a row with no ink at all apart from the table's vertical rules, so the tip of the next row's number never shows.
- A narrow last table column is treated as an answer column and cut off, unless it holds a figure.
- **The page finder** (since 2026-12-05), for problems whose page the archive doesn't record: in each file the archive lists problems in paper order, so their pages can only go up. The finder lists the pages where each missing problem's number is printed as a problem number. It then picks the order-keeping chain of pages that agrees with every recorded page and places as many problems as possible. A page is taken only if it is the single best one for that problem and the best chain gets worse without it; otherwise the problem stays without a page. The cut itself then runs as usual. Files that hold all categories number each category from 1, so a number stands on several pages; since 2026-12-12 the finder reads each category's heading ("Category – Junior", or the class range such as (৬ষ্ঠ-৮ম শ্রেণী), whose digits extract well even where the Bangla words do not) and looks for a problem only on its own category's pages. A page belongs to the last heading before it; a page without text (a scanned page whose heading is lost) or numbering that goes back without a heading leaves the following pages without a category, so their problems keep no page. All 303 headings in the files that gained pictures were checked by eye and were read correctly. In a sample of the new pictures, the archive's own text matched what the pictures show, including the 2006 divisional files that hold all categories. Since the second 2026-12-13 run, a problem the finder leaves without a page takes its neighbours' page when the nearest placed problems before and after it are both on that one page (57 problems). In a table where none of a problem's phrases picks out its row (an unnumbered or unreadable number cell), the row is counted from its placed neighbours instead, but only when each neighbour's phrases hit exactly one row, the rows between them are all numbered and their count equals the gap in problem numbers. All 46 pictures this added were looked at as boxes on their pages and each holds its printed number's row.
- **Blue question text** (since 2026-12-05): coloured text counts as a possible marked answer, except when every coloured character is blue and none is on an option line ("(A)", "b)"). The 2006 divisional papers print numbers and maths in blue throughout the question; red, green or highlighted options still stop the picture. `audit_crops.py` applies the same exception, written separately.
- **Merged number lines** (2022-23 papers, since 2026-12-05): when the PDF runs several rows into one tall line, the line's top can sit on the previous problem's last line. The cut then starts at the number's own glyph box (4 pt above it), and ends at the next number's glyph when that line is merged too. Wherever one of the problem's lines is merged, the "own line cut off" check asks the glyphs whether any letter of the problem lies below the cut, and the "another number inside" check places each number by its glyph.
- **Numbers in brackets or an unreadable font** (since 2026-12-06): "(3)" at the left margin is a problem number (the 2014 nationals). A number in a font that extracts as control characters (".", the 2012 nationals) is a number that can't be read; when the problem's own number isn't on the page, the unreadable number whose text holds the problem's own English words, and no other problem's, is taken, and no other unreadable number may sit inside its picture.
- **The top cut below an overlapping line** (since 2026-12-06): a line that starts above the problem's number and ends up to 8 pt below its top (a tall number line overlapping the previous problem's last line) stays outside the picture.
- **Footer in an unreadable font** (since 2026-12-06): a line in the bottom 12% of the page with no English word that ends in a page number is a footer (date and venue).
- **A carried-over table row that can't be found** (since 2026-12-06): when the next page carries text over but its table row can't be located, the problem gets no picture instead of a picture of its first page only.
- **Table rows end at the next row's rule** (since 2026-12-06): when a rule lies within 14 pt above the next number, the picture ends at that rule (text can run right down to it, leaving no blank row), and lines below it are not this problem's.
- **Text low on the page** (since 2026-12-06): the last problem on a page reaches down to its last line that isn't a footer, even below 93% of the page height (options near the page foot).
- **When a figure is needed** (since 2026-12-06): a picture must hold a drawing only when the text points at a figure ("in the figure", "the following diagram", "as shown", "Figure 1", চিত্র, ছবিতে); "draw a figure / the circuit diagram / appropriate graphs" asks the student to draw, and "circuit", "graph" or a photo (ছবি) alone point at nothing. Narrowed later the same day: "the image" (optics), "the circuit", "the graph of y", "shown in his watch / in the table", and Bangla words that only contain চিত (পরিচিত, উচিত) point at nothing; "following are the graphs" does.
- **Nothing cut at the bottom edge** (since 2026-12-06): four or more short dark runs along one of the picture's last three pixel rows are glyphs or a figure cut in half (a rule or a box edge is one long run): no picture. A cut with a table rule within 3 pt below it is the row's end and passes (since 2026-12-12). Merged lines in the 2022-23 papers had hidden such cuts from the text checks.
- **Own text on merged lines, shared phrases ignored** (since 2026-12-06): a merged line (over 40 pt tall) counts toward the problem's own text if it starts inside the picture. A phrase found in 25 or more problems' archive texts (a paper's instructions box copied in, or a generic opener) identifies none of them and is skipped; a problem reused across regional papers appears in at most 19.
- **A figure in the answer column** (owner, 2026-12-06): when a drawing or image sits in the narrow last column, the picture keeps that column instead of cutting it away, so the figure stays whole. Only when the column holds nothing but the figure and its own labels: any other text there may be a printed answer, and then the problem gets no picture. A drawn box spanning the whole column (a table cell) and a scanned page's full image are not figures. (Before this, the figure check had never run: it called a function this pypdfium2 version lacks.)
- **A last line ending in a colon** (since 2026-12-06): a problem that is last on its page and whose picture ends with ":" ("The scores are:") carries on, so without a join it gets no picture.
- **The footer is not a cut-off line** (since 2026-12-06): on pages with merged lines, the check for letters below the picture stops at the page footer (school name, date) when the problem is the last on its page.
- **Answer colour only on text** (since 2026-12-06): red or yellow counts as a marked answer only where it lies on a line of text (a red or highlighted option); red lines, dots or liquid in a drawing do not. A single small yellow patch at the picture's top left is a highlighted problem number (the 2008 Mymensingh papers), not an answer. The separate coloured-text check still applies, and a joined next-page part keeps the whole-picture colour test.
- **Own text across a join** (since 2026-12-06): when a problem is joined to the next page, the words on that page (often its English half) count as its own text in the check that the picture holds the problem's own words.
- **Numbers near the page foot are not footers** (since 2026-12-14): a year counts as a date only when it stands alone ("200520042003" holds "2005" but is a number), a line of separate small digits ("2 2 2", superscripts extracted on their own) is not a page number, and a line with six digits in a row is not a date. Found through the review queue: BdMO 2006 divisional Secondary problem 9 lost its expression line as a "footer". A trial over the whole archive showed 13 pages where a line's reading changed. It added 8 pictures (2006 Bogra, Comilla, Dhaka and Faridpur Secondary problem 9, 2008 Comilla Higher Secondary problem 10, 2008 Bogra Secondary problem 5, BdPhO 2025 Set 1 Cat-D problem 12, BdPhO 2026 Set 4 Cat-D problem 14) and completed 2 site pictures that had lost their last line (2006 Khulna Secondary problem 9, BdPhO 2025 Set 1 Cat-C problem 4, whose options were missing). All 10 were looked at on their pages; the other boxes on those pages moved by 1-3 pt at most.
- **Text at the page foot is the problem's, not a footer** (since 2026-12-14; 19 of 42 crops a reviewer rejected as cut off): a line ending in "?", a sentence of five or more English words with no month name, any line of nine or more English words, a short number standing level with a line of text (the denominator of N/24 extracted on its own), and a line with an English sentence below it (a footer is the last text on its page) are never footers. Before, such lines ("What will be the 2019th letter?", a Bangla line holding "2026") were taken for the date and venue, and the cut stopped above them.
- **Bilingual table rows** (since 2026-12-14): in the BdMO 2021 national, regional and selection papers each problem is one ruled table row, the Bangla version above the English and the number centred in its cell, so the Bangla stands above the number's line. In the 2015-2018 regional papers the first problem sits under the table's Bangla heading row, which looks the same to the cutter. These problems used to fail as "Bangla version above the number". In a ruled table the problem is now the one row that holds its number's line, if that row is numbered, its number lies in the number column, no other number and no other problem's words are inside it, and, as the page's last row, the next page does not go on with an unnumbered row. Otherwise it fails as before. This added 38 pictures (24 from 2021, 14 from the 2014-2018 regionals); all 38 were looked at on their pages and each is exactly its own row. 10 problems still fail this way (no ruled table around them). `audit_gaps.py` flagged 7 of them because the next row's Bangla, which stands above that row's number, lies under the cut; they were checked on their pages and listed in `gap_reviewed_ok.txt`.
- **Position numbers** (since 2026-12-14): a problem the archive numbers only by its position ("pos3") is tried as printed number 3 when its file's positions run 1, 2, 3 … in order and the archive's text for it is readable, and it is cut only when its own words are inside. So far this cuts none: 37 such problems have a page, 21 have no words to confirm the number, 10 are in files that print answers, the rest run across pages. Most position-numbered problems still have no page, and the 2020 regional and preliminary papers print no problem numbers at all (problems simply follow one another in two language columns), so they need a different way of finding them.
- **A second part that ends at an answer line** (since 2026-12-05): a joined problem's next-page part stops at an "Answer:" line or a "Rough Sheet" label, so it never takes the empty answer space.

**When it makes no picture** (the problem keeps its "Open paper" link):
- the paper is scanned (no text layer), or a number can't be found;
- the problem starts on the page before or runs onto the next page. Since 2026-12-05 the next page counts as carrying it on only if, before its first problem number (the next one, or a new section's problem 1), it holds:
  - text that isn't boilerplate. Boilerplate is the paper's title, instructions and table header (lines that recur at the top of other pages) or an empty "Answer:" line, and a section heading ("Part B", "Category …") ends the search, unless a sub-part such as "b)" follows it (BdPhO prints "Part B" for part (b) of one problem);
  - or a drawing below the header that isn't a logo (not in the top 13% of the page, not repeated in place on other pages): a figure carried over;
- there's no blank row to cut along;
- the problem's own English text isn't inside the cut;
- a figure is mentioned but none is inside;
- the page prints answers ("Ans: C", "(Ans) (MEDIUM, EM)"; per file until 2026-12-14), or coloured text or marks are inside;
- since 2026-12-04, any of these is inside: a section heading ("Part B", "Long Questions"), forum markup, the next table row's Bangla number;
- since 2026-12-04, a picture at the page foot ends mid-sentence;
- since 2026-12-05, another problem's number is anywhere inside, or the problem's own number line is over 40 pt tall (the PDF's text runs several rows into one line, as in many 2022-23 regional papers, so the start can't be trusted);
- since 2026-12-05, the problem's start is above its number: Bangla lines sit just above the number's line with nothing between, or a bare number stands alone with text just above and no rule between (the BdMO 2021 bilingual papers print the Bangla first and centre the number in the row);
- since 2026-12-05, a line inside starts with the next problem's bare number and a word ("4 The distance …", the scanned BdPhO 2023 regional papers);
- the problem is listed in `build/crops_rejected.txt`.

**Scanned papers (`crop_scanned.py`, 2026-12-12):** many divisional and BdPhO regional papers are scans with no text layer, so `crop_problems.py` cannot read where a problem is. Most of them print the problems in a ruled table. `crop_scanned.py` straightens each page, finds the table's four vertical rules (left edge, number column, answer column, right edge) and the horizontal rules between rows, and reads each row's number twice: with Windows' built-in OCR (`ocr_numbers.ps1`, English digits) and, for papers that print Bangla digits (the 2010 regionals), by matching each digit against the digits of the Bangla fonts installed with Windows (Kalpurush, Siyam Rupali, Nirmala UI). Each file keeps whichever reading confirms more rows, never a mix. It writes a picture only when all of these hold:
- the number is read and a neighbouring row confirms it (n-1 above or n+1 below);
- the row is walled by the left rule from top to bottom, and the number sits at its top;
- the answer column is empty;
- the next row on the page is a numbered row, and its number, when read, is n+1. A jump is allowed only when the archive also lacks every number skipped (the 2007 Junior paper goes 3, 5) and the number cell holds nothing else;
- a number cell that holds a second line (the next problem's number, when a rule between two rows was missed) passes only when the next row is confirmed as n+1;
- a row that ends a page continues cleanly: the next page starts with row n+1, or with an unnumbered walled row followed by n+1 (the two parts are joined into one picture);
- a page whose header area or table top cannot be read stops the file.

A row whose number was not read, between two confirmed rows, takes its number in order when the rows between are exactly as many as the numbers missing; one unread row before a confirmed 2 is problem 1 (these pictures are marked "number from its neighbours"). A line outside the table (a footer rule) can stretch the table's height so that no vertical rule covers 70% of it; up to two outermost lines at either end are then left out, widest table first. Files whose numbers read out of order or twice are skipped whole. It re-cuts only its own earlier pictures (`from` starts with "scanned table") and leaves every other picture alone. Its reasons go to `build/scan_fails.json` (not in git); `python crop_scanned.py --dry` writes trial pictures to `dry_crops_scan/` (not in git). On its first run it cut 478 problems. All 14 joined pictures and over 270 others were looked at on their pages; three early faults (a false rule through the text, and two lost next-page parts) led to the rule-must-span-the-answer-column test and the page-top and page-bottom checks above. On 2026-12-13 the Bangla digit reader, number filling and the footer-line retry added 108 (52 from the 2009 divisionals, 29 from 2007, 27 from the 2010 regionals); all 108 were looked at, and each shows the number its problem has in the archive. Later that day: in a file that numbers each category from 1 (the numbers start again on a later page), the restarts split the file into category parts; with four parts the problem's category picks its part, otherwise only Primary (first part) and Higher Secondary (last part) are placed, and anything else is skipped as "category part not known" (2009 Dinajpur). A page where no table rows are found at all is read again with fainter rules accepted (40% instead of 70% of the table height). This added 20 (2007 Barishal Higher Secondary, 2010 Gaibandha Secondary); all 20 were looked at, each printed number matched and each came from its category's pages, and none of the earlier scanned pictures changed.

**Files whose category headings can't be read (2026-12-12):** in the 2012 all-category regional files and the 2011 Bogra file, the Bangla headings extract as unreadable text. When exactly four pages carry "Registration" near their top and the first is page 1, they are taken as the starts of Primary, Junior, Secondary and Higher Secondary, in that order. Where no heading or marker can be read at all, a problem's English phrases pick the page within its category. This placed 103 more problems; all 103 were looked at as boxes on their pages, and the category printed on each page matched. On 2026-12-13: the four "Registration" pages are also used when only some headings can be read, provided every readable heading agrees with them (2011 Comilla's Secondary page has no heading); the Bangla heading may sit up to half way down the page; "একাদশ" is also read as it extracts in 2011 ("এক্াদশ"); and pages left between two headings are filled: with the first heading's category when the next heading is the following category and no page in between starts again at problems 1 and 2, or with the missing category from the one page that starts again, when exactly one category is skipped. This placed 23 more (the 2011 Comilla, Sylhet, Barishal and Dhaka files, 2015 Sariatpur, 2008 Rangpur); all 22 cut were looked at as boxes on their pages.

**Checks after each run:**
- `audit_crops.py` checks for answers and colour.
- `audit_foreign.py` lists pictures that may hold more than their problem. Its "foreign text" test compares English lines with the archive's text for the problem; since 2026-12-13 a problem whose archive record says "No usable text layer" has no text to compare with and is not judged (before, the record's own heading words stood in for it and raised 18 false flags).
- `audit_gaps.py` (since 2026-12-13) lists printed letters that lie in no picture: between one problem's box and the next box below it on the same page, or under the last box on a page before the next numbered line. It writes `gap_flags.csv` and fails while any flag is unchecked. Flags a person checked and found complete go in `gap_reviewed_ok.txt`; the 58 there are old Bijoy-font pages (2011-12) and OCR text layers, whose text positions don't match the print. `python audit_gaps.py ../dry_crops/dry_crops.json out.csv` checks a trial run's boxes before they are kept.
- Someone looks at its flags and a small sample. **Judge a cut as a box on its full page, never the picture alone:** a cut that lost a line still looks tidy.

**Picture review of 2026-12-13:** a random sample of 300 published pictures (seed 20261213, 58 of them handover crops) was looked at, each as a box on its page, together with all 98 `audit_foreign.py` flags.
- The 98 flags were all false alarms: digits inside the problem text ("17 November", "8 points"), 2023 selection texts with run-together words, and BdPhO 2023 OCR and 2019 records that hold only an image.
- 6 of the 300 were faulty (2%; with 95% confidence the true share is below about 4.3%). Four were 2023 regional bilingual table papers ("RegionUnlabelled") whose picture stopped before the English half, one also lost an expression after the English sentence, and one BdPhO 2021 National Cat-A problem 5 ran onto the next page and stopped mid-sentence.
- The cause of the 2023 faults: pictures cut by an older version of the cutter. `audit_gaps.py` was written for this kind of fault and flagged 144 pictures; the whole 2023 regional set (565) was then cut again as a trial with `crop_problems.py all --dry --only BdMO_2023_Regional`, and every picture whose box moved by more than 3 pt was looked at on its page.
- Result: 177 pictures replaced by complete new cuts (161 from the 2023 regionals, 16 from 2022, 2024, 2006 and BdPhO 2023 papers); 3 taken down (2023 Region 02 and 03 Junior problem 7, whose English half lies outside the table row the cut takes, and BdPhO 2021 National Cat-A problem 5); 44 others that no longer cut were looked at and kept, as they are complete.
- `crop_problems.py --only <ids>` (comma-separated, matching part of the id) runs the cutter on chosen problems and prints how each was cut; with `--dry` it now writes its failure list to `dry_crops/` and leaves `build/crop_fails.json` alone.

**The review tool (`review_tool.py`, since 2026-12-14).** A local page for looking at pictures one by one, each beside its full page with the cut marked in red (the rest of the page faded). Run `python review_tool.py` in `build/` and open http://127.0.0.1:8765. Restart it after a run to see new queues. A queue with nothing left to review is left out of the list (owner, 2026-12-15) and comes back when a run fills it; "Site pictures" and "Rejected" always show. The queues:
- **Site pictures:** every picture on the site. Press J (or Enter) for OK, F for Wrong, then 1-5 for what is wrong (cut off, wrong problem, shows the answer, hard to read, other), with an optional note. K goes back, L skips, Z zooms the page. "Riskiest first" puts the handover crops (no box to check against), joined pictures and tall ones first.
- **Held-back crops:** crops the cutter made but did not publish (see "The review queue" below). J accepts, F rejects. The archive's own text for the problem can be opened beside it, for checking only; it is machine-extracted and never shown on the site.
- **Scanned rows (check the number):** rows of scanned table papers whose number could not be read (see "The scan queue" below). The tool asks "Is the number printed in this row N?"; J accepts only when the row's own printed number is N and the whole problem, and nothing else, is in the picture.
- **Held for the owner (accepted, then found faulty):** held-back crops a reviewer accepted that were then found, on their page, to have a hard fault (a figure printed elsewhere and left out, a line cut off, an answer showing), listed with the fault in `build/review/hold.txt`. A reviewer's Accept of such a crop is not applied; here the owner decides: Reject rejects it; Accept publishes it anyway (and takes it off the list) only when the owner runs `apply_reviews.py --yes --held`, and never for a crop whose fault is an answer showing.
- **Re-cuts of rejected problems:** each run `crop_problems.py` cuts again every rejected problem whose rejected cut is recorded in `build/review/rejected.json`. A cut that passes every check and has a different box comes here (`build/review/recuts/`, not in git), never to the site. Accept publishes it and takes it off `crops_rejected.txt`; Reject keeps it rejected and records its box, so the same cut is not offered again. `crop_problems.py new --all-rejected --only <ids>` cuts every rejected problem again, those with no recorded cut too, and replaces the whole queue; re-cuts pass extra hard rules (an answer row or column left out, a cut line taken in whole, the edge a person faulted moved). Answer-showing problems and misread row layouts are never re-cut.
- **For the owner: best-effort cuts** (since 2026-12-15): `crop_loose.py`'s cuts of every problem still without a picture that can be cut at all, answer-showing ones, unreadable ones and forum transcriptions included (see "Best-effort cuts for the owner" above). Each shows its group and why the cutter refused it; "Order: By group" takes one group at a time. Accept publishes it only when the owner runs `apply_reviews.py --yes --loose` (`--loose-risky` too for one showing an answer or forum markup); Reject keeps it off the site and changes nothing else.
- **Tag check NN: tag blind / decide** (since 2026-12-15): the tag-check packets ([section 10](#10-tag-check)). Blind tagging shows only a code, the olympiad and the picture, with the olympiad's topics to click (once for a main tag, twice for a supporting one). When the last one is saved the tool runs the compare, and "decide" then shows each disagreement: keep the archive's tags (1), use the picture's (2), or pick others (3). The decisions are written to `tag_checks/NN/tag_corrections_NN.csv`.
- **Sent papers** (since 2026-12-19): papers visitors sent with "Send us a paper" (About page). Download them in the admin panel (Sent papers, "Download for the review tool") and save the file as `build/review/sent_papers.json` (not in git: senders' words and addresses). Each shows what the sender said (the missing paper it fills, year, round, category, region, source, email, note) and a link to the file that works for 7 days from the download. Accept (1), duplicate (2) or reject (3), with an optional note. Decisions go to `build/review/sent_decisions.csv`; `apply_reviews.py --yes` writes `build/review/sent_papers_status.json`; upload it in the admin panel ("Upload review results") to mark them there, with the note. An accepted paper is added to the archive by hand. The logic is in `sent_papers.py`, kept apart like `visitor_reports.py`.
- **Visitor reports** (since 2026-12-15): the reports sent with "Report a mistake" on the site. Download them in the admin panel (Visitor reports, "Download for the review tool") and save the file as `build/review/visitor_reports.json` (not in git: visitors' own words). Each report shows the visitor's complaint, note and suggested topics, the problem's picture and present tags, and its page with the cut marked. The tool matches the report's problem name to the archive's row. Take the picture down (1), change the tags (2, then pick them as in the tag check), or not a fault (3). Decisions go to `build/review/visitor_decisions.csv`; tag changes are also written to `build/review/visitor_tag_corrections.csv` (the columns of a tag check's corrections file), applied to the archive by hand. `apply_reviews.py --yes` takes the pictures down, like a site picture marked Wrong, and writes `build/review/visitor_reports_status.json`; upload it in the admin panel ("Upload review results") to mark those reports Fixed or Not a fault.
- **Rejected (to look at only):** every problem in `crops_rejected.txt` with its reason, on its page with the rejected cut drawn where one is recorded (60 of the 117 on 2026-12-14; the others were handover pictures with no box, or were rejected before boxes were kept, and are not cut again).

The list always holds every picture of the chosen part, so K (Back) returns to any picture, also one marked in an earlier session, and its decision can be changed (the latest decision counts). "Not yet reviewed" only decides where the list starts and lets J, F and L pass over pictures already marked. (Until 2026-12-14 a marked picture left the list, so Back could not reach it.)

Each reviewer types a name; decisions are saved at once to `build/review/decisions/<name>.csv` (kept in git, as the record of what was looked at). Each queue shows all its items; the tool no longer splits them into parts (owner, 2026-12-15). A picture that is cut again later needs a new look, and the tool shows it as not reviewed. Nothing on the site changes until `python apply_reviews.py` is run (an accepted crop listed in `build/review/hold.txt`, found faulty when checked on its page, is skipped and stays in the queue): without `--yes` it only lists what it would do; with `--yes` a site picture marked Wrong goes into `crops_rejected.txt` and is taken down, an accepted held-back crop is published (its `crops.json` entry says who accepted it), and a rejected one goes into `crops_rejected.txt`; scanned rows the same way (an accepted one's entry says its number was checked in review, so `crop_scanned.py` leaves it alone). Then rebuild as usual. Looking at every one of the 9,223 pictures takes about 4-5 seconds each, so 10-13 hours in all, or 4-5 hours each for three people.

**The scan queue (since 2026-12-14).** In scanned table papers 282 problems have no picture because their row's number could not be read. The papers number their rows 1, 2, 3 … in order, so `crop_scanned.py` now proposes a row's number from its place, but only in a file (or category part) that has exactly as many numbered rows as its last problem's number, and where every number that was read equals its row's place (at least three read). A guessed row must also pass every row check (left rule along the row, empty answer cell, the next row or page goes on properly) and have a single line in its number cell. It is never published by the script: it goes to `build/review/scan_candidates/` and `scan_candidates.json` (not in git, rebuilt each run) for a person to check the printed number in `review_tool.py`. Its reason in `scan_fails.json` stays "number not read" until then. A first trial that also placed the table's first and last rows from the numbers read on one side only proposed 48 rows; 10 were wrong (a rule the reader missed puts two problems in one row, and every row after it shifts: 2007 Faridpur and Sylhet Secondary, 2009 Khulna Junior, Kishorgonj Primary and Secondary). The strict count rule above catches that, as a missed rule leaves the table a row short: it proposes 28, and all 28 were looked at on their pages; each row's printed number is the one proposed and each holds its whole problem and nothing else. A reviewer (Muntasir) then checked all 28 in `review_tool.py` and accepted them; they were published with `apply_reviews.py --yes` on 2026-12-14, and the queue is empty until the reader finds more rows. Most of the other 254 are in tables the reader found only in part (2009 Junior papers: 5 of 12 rows), in papers that print no numbers at all (2010 Comilla and Mymensingh, 2005 Secondary), or in tables with a missed rule.

**The review queue (since 2026-12-14, the archive handover plan's step 1).** A crop stopped only by a judgement-style check is no longer thrown away: the cutter finishes it, still runs every hard check on it, and keeps it in `build/review/candidates/` with `build/review/candidates.json` (neither in git; each run of `crop_problems.py` rebuilds the entries for the problems it looked at). The judgement-style checks are: ink at the top or bottom edge, an implausible size (8-820 pt is kept; outside that it is no crop at all), a figure mentioned but none inside, a mid-sentence end, an own line cut off, and (below) a last-on-page problem in a file that prints answers. A crop that also hits a hard rule is not kept: any printed answer or colour, another problem's number or the next row's number, a section heading, forum markup, the problem's own words missing, an answer column that can't be cut away. Its reason in `crop_fails.json` stays the first one it hit, so the counts compare with earlier runs. The first queue held 200 crops; after the footer fix (above) 194 remain: figure mentioned 44, implausible size 40, ink at the top edge 58, mid-sentence end 27, ink at the bottom edge 14, own line cut off 7, last on its page in a file that prints answers 4. A sample of 36 was looked at on its pages: none showed an answer or another problem's number; about half were whole and half clearly cut badly. One had a figure label of the next problem ("+2q") at its foot, which no rule can see: reviewers must reject such a crop.

**Answers checked per page (since 2026-12-14, the handover plan's step 2).** The BdPhO 2021-23 regional and selection files print "Ans:" under some problems only, and before this none of their 134 problems got a picture. A page that prints no answer is now eligible. A trial cut 5; looked at on their pages, 2 were wrong: BdPhO 2022 Regional Cat-A problem 4 has its answer highlighted in yellow (too small for the usual colour test), and BdPhO 2018 Set 6 Cat-B problem 9 took in the unnumbered problem after it. So in a file that prints answers anywhere: any colour on a text line now counts as a marked answer, and a problem that runs to its page foot or over a page is never cut unattended; it goes to the review queue instead. The result for the 21 newly eligible problems: no new picture, 4 crops in the review queue, 15 stopped as "answer may be visible" and 2 as running across pages; "file prints answers" fell from 134 to 113.

**Taken down on 2026-12-04:** 44 pictures, listed with reasons in `crops_rejected.txt`:
- printed answers in three BdPhO 2018 regional files (Cat-B sets 5 and 6, Cat-C set 5);
- a "Part B" heading or the next long problem;
- the next rows of table papers;
- a forum transcription (BdMO 2008 National problem 10);
- table rows cut at a page break;
- a clipped line;
- problems that need a setup printed before them.

**Taken down on 2026-12-05:** 14 more pictures from the 2022-23 regional papers, where merged text lines had pulled in the end of the previous problem or cut off a last line. All 22 site pictures with that pattern were looked at on their pages; the other 8 were fine.

**Taken down on 2026-12-05 (second run):** BdMO 2021 Regional Higher Secondary problem 6, an earlier picture that also held the next problem's Bangla; the other 11 pictures from those 2021 files were looked at line by line and are fine (two show only the English version). Four new cuts were rejected by hand: three from the 2021 bilingual papers whose number sits beside a figure, and BdPhO 2023 Regional Set 1 Cat-A problem 7, which also held problem 8.

**Where the 11,535 problems stand (2026-12-15, after the fifth run and its review):** 9,762 with a picture; 643 the cutter tried and failed (answer could show 171, number not found 170, runs across pages 120, cut may be incomplete 83, other text inside 75, scanned page with the row not confirmed 24); 294 whose page is still unknown (172 in scanned papers whose number was not read, among them the 2010 Comilla and Mymensingh papers, which print no problem numbers, the 2005 Secondary paper, which is not a table, and 12 in 2009 Dinajpur, whose category parts can't be told apart; 108 whose number is not printed as a plain marker, such as the 2013 AoPS transcription and the 2021 selection papers; 11 printed on several pages with no readable category heading; 3 others); 80 in files with printed answers; 89 rejected by hand; 667 not attempted: 447 numbered only by position ("pos1", "pos2" …) and still without a page, most of them in scanned papers, and the rest in papers with text, mostly the BdMO 2020 papers, which print no problem numbers at all; 150 the archive marks unreadable, 70 forum transcriptions (they show raw markup).

**Best-effort cuts for the owner** (`crop_loose.py`, owner, 2026-12-15): every problem still without a picture that the cutter refused, that sits in a file printing its answers, that the archive marks unreadable, or that is a forum transcription, is cut as well as it can be, for the owner to approve in the review tool's "For the owner: best-effort cuts" queue. The cut is the cutter's own refused cut where one was recorded; otherwise the line starting with the problem's number down to the next number (a number glued to its text counts), or the lines holding its own English phrases, grown through closely spaced lines; the next page's top is added when the refusal says the problem runs on. Unreadable problems in scanned tables are cut by `crop_scanned_numcol.py --loose`, with all its usual checks. No check is applied to the result. First run: 792 cuts (387 the cutter refused, 179 with an answer that could show, 102 of the 150 unreadable, 80 in files printing answers, 44 of the 70 forum transcriptions); 148 got none (`build/review/loose_fails.json`: page not known, or neither number nor words found). An accepted cut is published only by `apply_reviews.py --yes --loose`, and one showing an answer or forum markup only with `--loose-risky`; a rejected one stays off the site. Since 2026-12-18 rejected problems with no re-cut in the reviewer's queue are cut here too (group "rejected before", or "answer could show" / "forum transcription" by their reason), unless the cut found is the rejected one; accepting one takes it off `crops_rejected.txt`, rejecting it records its box.

**Why problems still have no picture:** `crop_problems.py` writes `build/crop_fails.json` (not in git): the reason for each problem it couldn't cut, with the file, page and cut position. `python crop_problems.py new --dry` is a trial run: pictures go to `dry_crops/` (not in git) and nothing on the site changes.

**Handover from the archive:** `merge_handover.py` adds the "clean" crops from `D:\Olympiad\_maintenance\handover_antigravity` (read only), converting 200 dpi PNG to the site's 144 dpi WebP.
- Problems that already have a site picture keep it, and forum transcriptions are skipped.
- Crops with coloured marks are held back (`handover_held_back.txt`) until a person has looked. The ones found fine are listed in `handover_reviewed_ok.txt`.
- The archive's own pipeline also made whole-page and page-bottom fallbacks. The site never takes those.

## 10. Tag check

Every batch of pictures gets a blind re-tagging, to catch wrong archive tags.

```
python tag_check.py packet 04     # make the packet; it appears in review_tool.py as "Tag check 04: tag blind"
```

- **Where the tagging happens:** in `review_tool.py` (owner, 2026-12-15), for every packet.
  - **Blind tagging:** a person tags each picture, seeing only a code, the olympiad and the picture, and picks main and supporting tags from the olympiad's topic list. The answers go to `tag_checks/<b>/answers.csv`.
  - **Compare:** when the last one is saved, the tool runs the compare (`tag_check.py compare <b>` does the same by hand). The disagreements then appear as "Tag check <b>: decide".
  - **Decide:** keep the archive's tags, use the picture's, or pick others. The tool writes `tag_checks/<b>/tag_corrections_<b>.csv`, which is applied to the archive's tag files by hand.
- **Who is re-tagged:** the batch's problems whose archive tag is medium or low confidence (capped at 240), plus a random control group of high-confidence ones (about 10%, at least 30, at most 60), mixed together.
- **Why a control group:** it shows how often blind tagging disagrees with tags that are probably right.
- **Blind:** the sheets never show the current tags, category or source. `key.csv` links codes to problems; it stays closed until the compare.
- **After the corrections:** apply them to the archive's tag files by hand and rebuild. The site's topic figures must still match the archive's `topic_frequency.csv`.
- **Doubtful problems over the cap** (240 a packet) are not marked covered: they go into the next packet.
- **Packets so far:**
  - 01 (266: 166 doubtful, 100 control): tagged and compared. The control's main topic agreed 94 times out of 100; the doubtful ones agreed 135 out of 166. Its 121 disagreements wait in the review tool.
  - 02 (300, the handed-over crops), 03 (300, the 2026-12-04 run; 297 still with a picture) and 04 (300 of the 5,197 pictures added since, 2026-12-15): in the review tool, waiting to be tagged blind.
- **A cheaper way to tag:** an API tagging script is proposed but not decided.

## 11. Building and checking

**Install once:**
- Python 3.10 or newer;
- `python -m pip install -r build\requirements.txt` (pypdfium2, Pillow);
- Chrome or Edge (for `check_site.py`);
- Git;
- the archive at `D:\Olympiad`.

**A run** (from `D:\Olympiad\Olympiad-Website\build`):
```
python crop_problems.py new       # cut problems that have no picture yet (keeps existing ones)
python crop_scanned.py            # scanned table papers with no text layer (Windows only, uses its built-in OCR)
python crop_scanned_numcol.py     # scanned table papers, by the blocks in their number column
python audit_crops.py             # no picture may show a printed answer or coloured text
python audit_foreign.py           # suspects -> foreign_flags.csv: look at each, reject faulty ones
python audit_gaps.py              # printed text left out of every picture -> gap_flags.csv: look at each
python crop_scanned_numcol.py --loose   # best-effort cuts of unreadable problems in scanned tables (owner's queue)
python crop_loose.py              # best-effort cuts of every other problem still without a picture (owner's queue)
python tag_check.py packet <n>    # the next tag-check packet, for the review tool
python review_tool.py             # people review everything waiting there (http://127.0.0.1:8765)
python apply_reviews.py --yes     # then apply what the reviewers decided (without --yes it only lists it);
                                  # --held, --loose, --loose-risky only on the owner's go-ahead
python build_data.py --with-papers
python make_static_list.py        # site/list.html, the no-JavaScript list of papers
python verify_papers.py           # every link opens a real PDF, identical to the archive's
python check_site.py              # no garbled or non-ASCII text on any page; screenshots
python make_single_file.py
```
Then: tag check ([section 10](#10-tag-check)), commit, push `main`, and bring `staging` level with `main`.

**A full rebuild after the archive changes:**
1. Run `python find_pages.py` (about 1.5 minutes).
2. Delete `site/crops` and `build/crops.json`.
3. Run `python crop_problems.py all` (about 6 minutes), then the rest of the run above.

| Script | What it does |
|---|---|
| `find_pages.py` | Which page of its PDF each problem is on (`pages.json`). |
| `crop_problems.py` | Cuts problem pictures (`site/crops`, `crops.json`). Scopes: `national`, `all`, `new`. |
| `crop_scanned.py`, `crop_scanned_numcol.py` | Cut scanned table papers (OCR of the row numbers; the number column's blocks). `--loose`: unreadable problems, for the owner's queue. |
| `crop_loose.py` | Best-effort cuts of every problem still without a picture, for the owner to approve (`review/loose/`). |
| `pdf_lines.py` | Text lines with positions from a PDF page (used by the cutter and audits). |
| `merge_handover.py` | Merges clean crops handed over by the archive. |
| `audit_crops.py`, `audit_answer_columns.py`, `audit_foreign.py`, `audit_gaps.py` | Checks on the pictures. |
| `build_data.py` | Writes `site/data/archive.js`; `--with-papers` copies the PDFs. |
| `verify_papers.py` | Every paper link opens a real PDF, byte-identical to the archive's. |
| `check_site.py` | Garbled, non-ASCII or leftover text, in source and rendered pages; screenshots. |
| `mojibake_detector.py` | The archive's garbled-text detector, copied unchanged. |
| `make_single_file.py` | The single-file copy of the site. |
| `make_static_list.py` | `site/list.html`: every paper as plain links, for browsers without JavaScript. |
| `make_icons.py` | The tab icon and the link-preview image from `site/assets/logo-light.png` (the red logo): its ink is enlarged smoothly and its edges drawn sharp again, so it never looks stretched. Run it again only when the logo changes. |
| `tag_check.py` | Makes tag-check packets; the compare (run by the review tool when a packet is fully tagged). |
| `review_tool.py` | Local page where people review everything: site pictures, held-back crops, scanned rows, re-cuts, best-effort cuts, visitor reports, tag-check packets; saves decisions to `review/decisions/`, `review/visitor_decisions.csv` and `tag_checks/`. |
| `sent_papers.py` | The "Sent papers" queue's logic, for `review_tool.py` and `apply_reviews.py`: reads the admin panel's download, saves decisions, writes the statuses for the admin panel. |
| `visitor_reports.py` | The "Visitor reports" queue's logic, for `review_tool.py` and `apply_reviews.py`: finds each report's problem in the archive, saves decisions, writes the tag corrections and the statuses for the admin panel. Kept apart for the merge into the admin panel (section 16). |
| `apply_reviews.py` | Applies the reviewers' decisions (take down, publish, reject) and lists the tag-check packets' progress. |

**`build_data.py` stops without writing anything if:**
- a tag is not in the taxonomy;
- a problem points at a missing paper;
- a region name has no mapping;
- the site's topic figures differ from the archive's `topic_frequency.csv`.

**`check_site.py`** fails on any garbled or non-ASCII visible text (the middle dot is the one allowed extra).

**Git:** the repository is `github.com/mdmuntasir2029-del/chintok-official` (renamed from `oly-maestro` on 2026-12-15; GitHub redirects the old name), with branches `main` and `staging`. Vercel deploys from it to chintok.vercel.app; the Vercel project itself is still named `oly-maestro`, and the old address oly-maestro.vercel.app redirects to the new one.

## 12. The archive's maintenance folder

`D:\Olympiad\_maintenance` holds everything behind the archive's PDFs. The website reads parts of it and never writes there.

| Path | What |
|---|---|
| [`MAINTAINER_NOTES.md`](docs/archive/_maintenance/MAINTAINER_NOTES.md) | The archive's own build notes and standing rules. |
| `scripts/` | Archive build: `tags/build_tags.py` (tag index and problem files), `analysis/topic_frequency*.py`, `study/make_practice.py`, `make_docs.py`, `make_lists.py`, `make_pdfs.py` (Markdown to PDF via Chrome), `scan_mojibake.py` (must report 0 hits), `check_links.py`, `crops/` (the archive's own crop pipeline). |
| [`data/<olympiad>/tag_index.csv`, `topic_frequency.csv`](docs/archive/_maintenance/data) | The tag index (problem ids, tags, confidence, pages) and topic counts. The website reads both. |
| `data/machine_text.jsonl` | Machine-extracted text of every problem: for search and page finding only, never for display (about 30% has errors). |
| [`data/ids_changed_since_2026-11-28.csv`](docs/archive/_maintenance/data/ids_changed_since_2026-11-28.csv) | 92 renumbered and 53 newly tagged problem ids. |
| `md_sources/` | Markdown sources of every user-facing PDF. |
| `extracted_text/`, `posts_html/`, `source_notes/`, `sources_master.csv` | Extracted text per paper, saved forum posts, per-file source notes, and one row per source (1,945). |
| `source_mirror/` | Exact mirror of the official BdMO Google Drive. |
| `crops/` | The archive pipeline's 8,418 pictures, including whole-page and page-bottom fallbacks. Not used by the site except through a handover. |
| `handover_antigravity/` | 928 clean crops handed to the website on 2026-12-04, with an index, the not-done list and `HANDOVER.md`. |
| `logs/` | Audits, run logs, move logs, the answer log (`crops_answers.csv`). |

The archive's rebuild runs from `_maintenance/scripts` (Python 3 with markdown, playwright and pypdf), in this order:
1. `tags/build_tags.py`
2. `analysis/topic_frequency.py`
3. `analysis/topic_frequency_by_category.py`
4. `study/make_practice.py`
5. `make_docs.py`
6. `make_lists.py`
7. `make_pdfs.py`
8. `scan_mojibake.py`
9. `check_links.py`

## 13. Rules that never change

1. **The archive is read-only for the website.** Nothing under `D:\Olympiad` is edited, added or deleted, except this folder `D:\Olympiad\Olympiad-Website`.
2. **Original papers are never edited, moved or deleted.** In the archive itself, nothing is deleted at all: old files move into `_maintenance`.
3. **Never invent numbers.** Use only the archive's figures, or clearly labelled placeholders.
4. **No garbled text anywhere.** "Mostly clean" is not good enough.
5. **No logos and nothing official-looking.** The footer says the site is independent and not affiliated.
6. **Never invent or guess problems, years, rounds or categories.** Where the source doesn't say, write "unlabelled at source".
7. **No keys in git or in conversations:** `.env*` files stay out.

## 14. Caveats

- Topic shares describe past tagged papers, not future exams.
- Problems with no readable text (legacy-font Bangla, or images) are counted as unreadable, not guessed.
- BdPhO Category D exists only from 2023, so its sample is small.
- In the archive's Topics PDFs, problem text is machine-extracted, with old-font Bangla dropped. A line of the next problem can slip in. The original paper is always the authority.
- Problem pictures are checked by samples and automated rules, not one by one, until the review tool's queue of site pictures has been worked through.
- Problem numbers read by OCR are less reliable than those from a text layer (see "posN" above).

## 15. Open items

- **Tag check:** in the review tool: decide packet 01's disagreements, and tag packets 02, 03 and 04 blind.
- **API tagging script:** decide whether to use it.
- **Crops:** 1,773 problems have no picture yet. 791 of them have a best-effort cut waiting for the owner; most of the rest are numbered only by their position in the file (447) or have no known page (294). The cutter's remaining refusals are mostly correct; what is left needs a rule per layout.
- **Review queue:** everything waiting for a person is in `review_tool.py`. On 2026-12-15, after the fifth run's queues were applied: 791 best-effort cuts for the owner (`--loose`; the 302 showing an answer, in files printing answers, or forum transcriptions need `--loose-risky` and the owner's confirmation), and the tag-check packets. The rejected problems can be looked at there too ("Rejected").
- **A missed defect:** BdMO 2006 National Secondary P10 held the first line of P11, a formula printed above P11's number line. The cutter has no rule for a next problem's line that starts above its number; a person found it. Worth a rule before the next cutting change.
- **Admin panel:** Supabase is connected (2026-12-19): migrations `0001` to `0009` have run (`0005` to `0009` from the Supabase CLI, `supabase db query --remote -f`; `0009`, run 2026-12-23, adds all-time visit totals and counts staff apart; `0006`, run 2026-12-20, stops learner sign-ups from showing under Users as inactive Authors (Supabase writes the learner mark after making the user, so `handle_new_user()` gave each one a staff profile; 0006 removes a never-activated profile once the mark arrives, and the ones already made) and keeps staff members' own learner accounts out of the Stats figures; `0002` and `0003` were missed at first, which showed as "Could not find the table 'public.picture_reports' in the schema cache" under Visitor reports), learner email goes out through the owner's Brevo SMTP, and sign-up works since commit ef25b3e. Next: build Milestones 2 and 3. The full list is below.

### Once the admin panel is set up (2026-12-15)

**Connect it** (the one-time setup in section 16; steps 1 to 5 done 2026-12-19, `REPORT_SALT` not confirmed):
1. Run `0001_cms_foundation.sql`, then `0002_picture_reports.sql`, `0003_topic_reports.sql`, `0004_learners.sql`, (since 2026-12-19, for the Stats screen) `0005_stats.sql`, (since 2026-12-20) `0006_staff_learners.sql` and `0007_account_controls.sql`, (Milestone 2, run 2026-12-20) `0008_media.sql`, and (run 2026-12-23, for all-time totals and staff counted apart) `0009_visit_totals.sql`.
2. Turn off sign-ups and set the Site URL and redirect URL. Add the staging address as a redirect URL too if the admin panel will be used there.
3. Add the owner as a user and make them Super Admin.
4. Set the three `SUPABASE_*` variables in Vercel (Production and Preview), **and `REPORT_SALT`** (any long random text). Without it, `api/report.js` salts the hashed sender addresses with the Supabase URL, which is not secret. Redeploy.
5. Sign in at `/admin/`, set up the authenticator app, and invite the other staff.

**Check that it works:**
6. A test "Report a mistake" from the live site, one about the picture and one choosing "The topics are wrong", is saved (not "not switched on yet") and shows under Visitor reports.
7. Signed-in staff see the "Admin only" notes on problem cards; a private window does not.
8. A small settings change, such as the title, is live within about 5 seconds.

**Change on the site:**
9. **Header menu:** a header menu set in the admin panel replaces the header's Papers, Problems and Topic frequency links (`cms.js`). Either add them to that menu, or change `cms.js` so the header links stay fixed. The ☰ menu in the margin square (About, FAQ, Settings and help) is not affected.
10. **Footer menu:** once one exists, the built-in "About, FAQ and Settings and help" line is hidden. The footer menu must include all three.
11. **Contact email:** the admin panel's contact setting shows in the footer, but the About page and the Settings form (`CONTACT` in `app.js`) have the address written in. Keep the three the same, or make the pages read the setting.
12. **Settings form:** it opens the visitor's email app. Add a messages table and an endpoint, like picture reports, so messages arrive in the admin panel, with security reports visible to the Super Admin only. It fits the Hobby plan (6 of 12 functions used).
13. **Visitor reports through `review_tool.py`:** built (2026-12-15), working by download and upload ("Visitor reports" in section 9). Once real reports arrive, try the round trip once: download, decide in the tool, `apply_reviews.py --yes`, upload the results. Later, merge the review tool into the admin panel, as planned in section 16 ("Merging the review tool into the admin panel").
14. **Learner accounts and sent papers** (migration `0004`): the Magic Link template and custom SMTP (Brevo) are set up, and sign-up, sign-in and saving progress work on the live site (2026-12-19). Still to try once: a sent paper with a file. Sent papers are decided in `review_tool.py` ("Sent papers": download from the admin panel, decide, `apply_reviews.py --yes`, upload the results), or by hand in the admin panel. The files stay in the private bucket; the tool only links to them.
15. **Favicon and share image:** done in the site itself (2026-12-20): the red logo on white, made by `make_icons.py`. A favicon or share image set in Global settings still takes their place.

**Still to build:**
16. Milestone 2: the media library, news posts with the text editor (2026-12-20; migration `0008_media.sql` run on live the same day) and page sections (2026-12-23, no migration) are built. Still to build: paper and problem corrections (stored as overrides; the archive is never changed).
17. Milestone 3: draft preview polish, a scheduled-publishing screen, and a final run-through with the owner.

**Ongoing:**
18. `build_data.py` rewrites `api/_data/staff_extras.json` on every build. Commit it with `archive.js`: if the two come from different builds, the admin notes switch themselves off.
19. On Supabase's free plan, a project with no activity for about a week can be paused. If the admin panel stops working, check that first.

## 16. Admin panel (CMS)

Built from the owner's PRD ("OLY Maestro Admin Panel & Content Management System"). The static site stays as it is; the admin panel sits beside it.

| Path | What |
|---|---|
| `site/admin/` | The admin app at `/admin/` (`/admin` without the slash redirects there; plain HTML/JS, no inline scripts, strict Content-Security-Policy from `vercel.json`). |
| `api/admin.js` | Every `/api/admin/...` route in one Vercel function (`vercel.json` rewrites the path to `?r=`). |
| `api/report.js` | A visitor's "Report a mistake" (the link under every problem on the public site): the picture is wrong, or the topic tags are. Checks the values, refuses other sites, drops bot posts (a hidden field), and stores the report through `report_problem()` (migration 0003), which limits each sender (a salted hash of the address) to 10 an hour and one report of each sort (picture or topics) per problem a day, and all senders to 500 a day. |
| `api/account.js` | Learner accounts (`/api/account/...`, rewritten to `?r=`): sign up, sign in, an 8-digit code by email, sign out, profile, delete, saving a learner's progress, and share links. Not staff accounts: see "Learner accounts" below. |
| `api/submit.js` | "Send us a paper": anyone may send the file of a missing or unknown paper (the form under About). Stores it through `submit_paper()` (migration 0004; 5 an hour per sender, 100 a day in all) and hands back a signed upload link into a private bucket; staff decide them under **Sent papers**. |
| `api/hit.js` | One page view from the public site (`navigator.sendBeacon` in `app.js`, once per page opened), for the Stats screen. No cookie; only the page's name is sent. The visitor is counted once a day by a hash of address and browser salted with the day (`REPORT_SALT`), so nobody can be followed across days. Bots, local copies and browsers asking not to be tracked (Do Not Track, Global Privacy Control) are not counted. Staff are counted apart (since 2026-12-23): a view is staff when the request carries the admin panel's session cookies (`om_at`, `om_rt`, `om_staff`) or a staff member's own learner session (`ol_at` with `staff_of`); the cookies are only read. That is a label for the figures, not a security check. Stored through `record_visit()` (migrations `0005`, `0009`); before 0009 is run, staff views are left out as before. |
| `api/content.js` | Published content for the public site, edge-cached 5 seconds, so a publish is live within about 5 seconds. `?preview=1` gives staff the drafts. |
| `api/_lib/` | Cookies and CSRF checks, Supabase clients, sessions, validation, and the news-post HTML cleaner (`html.js`). |
| `api/_data/staff_extras.json` | Written by `build_data.py`: tag confidence and archive ids per problem. Served only to signed-in staff. |
| `middleware.js` | For search engines and link-preview bots only: writes the admin-set title, description, share image and favicon into `/`, in place of `index.html`'s own share tags (never beside them). People's requests pass straight through. |
| `site/assets/cms.js` | Public side: applies published menus, settings and custom scripts, and shows admin-only notes to signed-in staff. The page never waits for it: it is drawn as built at once, and what the API sends (within about 1.5 s) is applied after. While no database is connected, `/api/content` answers `{ off: true }`, cached for 5 minutes, not an error. |
| `supabase/migrations/` | The database: roles, row-level security, guard triggers, revisions, audit log. |
| `tests/cms/` | `npm test`: permission tests against real Postgres (PGlite) plus API checks. `node tests/cms/mock-server.mjs` previews the site and admin with a pretend API. |

**Who may do what** is enforced in Postgres, not only in the API: Super Admin (everything, users, custom scripts; must use MFA), Editor (all content, publish, menus, settings except scripts), Author (own drafts, send for review; no settings, menus or publishing). New sign-ups are inactive until a Super Admin activates them. Every change, publish, role change and sign-in lands in `audit_log` through triggers; it cannot be edited.

**Topic tags on cards** (2026-12-19): each tag carries its main topic's colour, and a subtopic always names its main topic too ("Geometry: Lengths, angles and areas"), on the cards, the report form, the problem of the day and Similar problems. Supporting topics are the outlined tags.

**Admin-only notes on the public site:** tag confidence, "Late in the paper", how a problem was read, and archive ids show on problem cards only for signed-in staff (marked "Admin only"). They are not in `archive.js`. Facts useful to visitors sit behind an info sign.

**Visitor reports:** every problem with a picture or topic tags has a quiet "Report a mistake" link at the end of its row of buttons (not in the copy opened from disk; since 2026-12-20 it is also the way to suggest other topics, as the separate "Suggest a different topic" chip was removed). It opens a short form in the card: what is wrong (part cut off or missing, the picture shows a different problem, shows the answer, is hard to read; the topics are wrong; something else) and an optional note of up to 500 characters. Only the choices that apply are offered: picture complaints need a picture, "the topics are wrong" needs tags. Choosing "the topics are wrong" shows the current tags and optional boxes for the topics it should have. A report names its problem by public facts only, `<paper file>#<category>#P<number>` (or `#pos<number>` when the number could not be read), never by the staff-only archive id. Staff see the reports under **Visitor reports** in the admin panel, with the picture, the problem, the suggested topics and the note; only the status (New, Fixed, Not a fault) can be changed. They are decided in `review_tool.py`: "Download for the review tool" saves the open reports (without the address hashes) for its "Visitor reports" queue, and "Upload review results" marks the reports decided there (the file `apply_reviews.py --yes` writes; only reports still New change). A report dealt with some other way can be marked by hand. Until Supabase is connected, sending a report says "Reporting is not switched on yet".

**Learner accounts** (migration `0004_learners.sql`, `api/account.js`): free accounts for visitors, which unlock the practice tools on the site (marks, reminders, streaks, sets, worksheets, timed tests, sharing). They are separate from staff:
- The API creates them with the service key and marks them `app_metadata.kind = 'learner'` (which a user cannot change). `handle_new_user()` gives them no staff profile (Supabase writes the mark just after making the user, so until migration 0006 each got an inactive Author profile; 0006's `learner_no_profile` trigger removes it), so they can never reach the admin panel, and the "Allow new users to sign up" switch can stay off.
- Every sign-in, the first included, is confirmed by an 8-digit code sent by email (Email OTP Length 8 in Supabase; `signInWithOtp` with `shouldCreateUser: false`, then `verifyOtp`). A code lasts 15 minutes (owner, 2026-12-19): each send is noted in `login_attempts` (`sent:<email>`), and verify refuses a code whose last send is older. Supabase refuses a code to an unconfirmed address while its own sign-ups are off ("Signups not allowed for this instance"), so the API makes learners already confirmed and keeps whether the code was entered in `app_metadata.verified` (false until the first code; until then the same address can sign up again with new details). The session lives in httpOnly cookies on `/api` only. Sign-up and sign-in are rate-limited per address through `login_attempts`.
- **Staff members have a learner account too** (owner, 2026-12-20: "so that they can easily view the site as a normal user"). It is a separate account, never the staff login itself: learners sign in with an emailed code, which would otherwise open a staff account without its password and two-step sign-in. "View as learner" in the admin panel's header is a plain link to `/#account-staff`, which opens it in a new tab (until 2026-12-20 it redirected a blank tab after the call, which never reached the site); "Continue as a learner" on the site's sign-in page (shown while the staff hint cookie is set) does the same. Both call `POST /api/admin/learner/open`. That route needs a staff session (a Super Admin's with two-step sign-in), makes the account on first use (`staff-<staff id>@learner.chintok.invalid`, `app_metadata.kind = 'learner'` and `staff_of = <staff id>`, the staff address shown as its email) and signs this browser in to it with a new random password nobody sees (once per click: the page leaves `#account-staff` before it redraws); the audit log notes it. My progress then shows an "Admin panel" button to go back. It has no staff profile and no staff rights, like any learner, and `admin_stats()` leaves it out of the learner figures (migration `0006_staff_learners.sql`). A staff email typed into the learner sign-in form is told to use the admin panel.
- **Sign-in controls** (owner, 2026-12-20): under **Users**, a Super Admin who has finished two-step sign-in can, for any staff or learner account but their own: **ban** it for 1, 7 or 30 days (it lifts by itself), **disable** it until turned back on, **unban** or **enable** it early, and **set its password** (no email is sent; tell them yourself). These use Supabase's own ban (`ban_duration`; `app_metadata.blocked` says banned or disabled), so the person cannot sign in or renew a session, and each also ends every session of theirs through `end_user_sessions()` (migration `0007_account_controls.sql`, service key only) and is written to the audit log. Tokens already handed out last at most an hour. **Deactivate** (staff only) still takes away staff access alone. The **Learners** list below the staff shows every learner account, newest first, with a search by email or name (`GET /api/admin/learners`, the 200 newest that match). A blocked person is told so at sign-in, on the site and in the admin panel. Deactivating staff now really ends their sessions: it used to call `auth.admin.signOut` with a user id, which needs a session token and so did nothing.
- A learner's progress is one JSON document (`learner_data`, at most 600 kB, row-level security: own row only; staff cannot read it). Share links live in `shared_sets` (up to 60 problems or a filtered view, 200 per learner), opened by anyone through `get_shared_set()`.

**Stats** (2026-12-19, migration `0005_stats.sql`, `GET /api/admin/stats`): a "Stats" screen for all staff: learner accounts (confirmed ones; unconfirmed sign-ups counted apart), new in 7 days, practised in 7 and 30 days (progress saved), new accounts per day for 30 days, page views and visits (one visitor on one day) for 7 and 30 days and (since 2026-12-23, migration `0009_visit_totals.sql`) all time since counting began, the same figures for staff apart from visitors' (visits before 0009 count as visitors), visitors' visits per day, the most opened pages, visitor reports and sent papers by status, shared sets and staff by role. `admin_stats()` reads `auth.users`, so it runs as its owner and refuses anyone who is not active staff. Visits are kept as daily totals per page (`site_visits`) and daily visitor hashes (`visit_uniques`, deleted after 35 days); a visitor counts at most 500 views a day. `visit_days` (0009) keeps each day's number of visitors for good, so the all-time visits outlast the 35-day clear-out; every count carries a `staff` flag. Days are Bangladesh days. Counting starts when 0005 is run.

**Media library** (Milestone 2, migration `0008_media.sql`, 2026-12-20): a **Media** screen for all staff, for the pictures that posts and page sections use. PNG, JPEG, WebP or GIF, up to 5 MB each (no SVG: it can carry script). Each file goes from the browser straight into the public `media` bucket through a one-time signed link (`POST media/upload`, then `POST media/done` checks it arrived), so the function never carries it; the admin panel's Content-Security-Policy allows `https://*.supabase.co` for that upload. The `media` table keeps the name, type, size, pixel size and a description (alt text, the only thing that can change after upload: `media_guard()`); staff only by row-level security. Authors may delete only their own pictures, Editors and Super Admins any. Uploads, description changes and deletes are in the audit log. A file is public to anyone with its address, but the bucket cannot be listed. The editor's "Picture" button, and a post's cover picture, open the same library as a dialog.

**News posts** (Milestone 2, 2026-12-20; no migration of their own: they are `post` rows in `entries`, kind `post`, key = the address): a **News** screen for all staff lists the posts, newest first, and opens a post in its editor: title, address (`#news-<address>`, filled in from the title until changed by hand; lower-case words and single hyphens, unique), an optional summary, the body, and an optional cover picture from Media. The body is written in a small text editor (`contenteditable`, in `site/admin/admin.js`): paragraph, heading, subheading, bold, italic, bulleted and numbered lists, quote, link (a web address or a page of the site such as `#papers`; Ctrl+K), picture from Media, clear formatting. Pasted text keeps only that formatting. The server decides what is stored (`api/_lib/html.js`, `cleanPostHtml`): it rebuilds the HTML from an allowlist (`p h2 h3 ul ol li blockquote strong em a br img`, `href` and `src` only as `http(s)` addresses, site paths or `#pages`, `alt`), closes every tag, and refuses words the site cannot show (plain ASCII; curly quotes and long dashes are made plain, as everywhere). Posts follow the same workflow as the rest: save a draft, send for review (Authors), publish, schedule or unpublish (Editors and Super Admins), saved versions with restore. **On the site** (`#news`, `renderNews` in `app.js`): the list (date, title, summary, cover) and each post on its own page, from `/api/content`'s `posts`; the browser cleans the HTML again (`cleanPost`) before showing it. "News" appears in the footer only once a post is published, and a header or footer menu link can point at it (Menus: page "News"). Staff see drafts with "Preview" (`/?preview=1#news-<address>`).

**Page sections** (Milestone 2, 2026-12-23; no migration: `section` rows in `entries`, key = the section's name): a **Page sections** screen for Editors and Super Admins lists a fixed set of blocks of the public pages, by page (`SECTIONS` in `api/_lib/validate.js`; each is a block marked `data-section="<key>"` in `site/index.html`). Each can be **Shown**, **Hidden** or **Shown only between dates** (a start, an end or both, in the browser's time); that takes effect within a few seconds, through the `visibility` action and `site_content()`'s `hidden_sections`. Two prose blocks (home "Made by a student", About "Using the papers") can be reworded (a heading and paragraphs of plain text); the wording goes live when published, with saved versions, and "Back to the built-in wording" unpublishes it. The **notice bar** is a short line with an optional link at the top of every page, off until written and published; visitors can close it, and it comes back when its text changes. On the site `cms.js` (`sections()`) hides blocks with the class `cms-off` (not the `hidden` attribute, so the site's own scripts cannot show them again), puts in the new wording, and draws the notice bar; in a staff preview (`/?preview=1`) hidden blocks stay, dimmed with a red "Hidden from visitors" label. The independence notice is not on the list and can never be hidden. `tests/cms/sections.test.mjs` checks the list against `index.html`: every block marked once, the built-in wording unchanged, the independence notice outside every block. **When a marked block's wording changes in `index.html`, change its `text` in `SECTIONS` too** (the test fails otherwise).

**Sent papers** (migration `0004`, `api/submit.js`): anyone can send a paper the archive is missing, or one it does not list, from the form at the foot of the About page (no account needed). Files (PDF, JPEG or PNG, up to 25 MB) go straight from the browser into the private `paper-submissions` bucket through a signed upload link; the function never carries the file. Staff see them under **Sent papers** in the admin panel, download the file through a one-hour link, and mark each New, Accepted, Duplicate or Rejected with a note. They are decided in `review_tool.py` ("Sent papers" in section 9): "Download for the review tool" saves the open ones, each with a 7-day link to its file (`GET submissions/export`), and "Upload review results" marks the ones decided there (`POST submissions/status-bulk`; only submissions still New change). Only the status and note can change; every change is in the audit log. An accepted paper is added to the archive by hand, as any other paper (the archive itself stays read-only to the site).

### Merging the review tool into the admin panel

The review tool stays a local page for now. This is the plan for moving it into the admin panel, and what is already arranged for it.

**Arranged (2026-12-15):**
- **Visitor reports come first.** They already live in the database. The queue's logic is in its own module, `build/visitor_reports.py`, with no web-server or page code: `items()` (each report with its problem found), `decide()` (checks and saves one decision) and `for_apply()` (what `apply_reviews.py` does). The admin API copies these three. Their decisions are `take_down`, `change` and `not_a_fault`, which map onto the reports' statuses (Fixed, Fixed, Not a fault).
- **A bridge in both directions.** `GET reports/export` and `POST reports/status-bulk` in `api/admin.js` carry the reports to the tool and the results back. After the merge they are no longer needed.
- **Fixed decision formats.** Every queue saves one row per decision with set columns: `build/review/decisions/<name>.csv` (time, reviewer, mode, problem_id, sig, decision, kind, note), `visitor_decisions.csv`, and the tag check's `answers.csv` and `decisions.csv`. A database table with the same columns can take their place, and `apply_reviews.py` can read an export of it unchanged.
- **Public names only.** A visitor report names its problem by its paper, category and number. Only the staff side turns that into the archive id.

**Still to do, in this order:**
1. **A `review_decisions` table** (a migration, staff-only by row-level security, written through `api/admin.js` as the Hobby plan allows 12 functions and 6 are used): the columns above, with the reviewer as a staff user. The admin panel's "Visitor reports" view gets the tool's three decisions and the tag picker. `apply_reviews.py` reads a downloaded export, so no keys are needed on the machine that runs it.
2. **Pages without rendering on the server:** the tool draws pages with pypdfium2. In the panel, show the paper PDF (already public) with pdf.js and draw the box from the queue's coordinates over it. Nothing needs uploading.
3. **The picture queues** (held-back crops, scanned rows, re-cuts, best-effort cuts, held for the owner): their crops can show answers or other problems, so they must never be public files. They go to a private Supabase Storage bucket, read through short-lived signed links, and the queue lists (`candidates.json` and the others) go to a staff-only table, uploaded by the build.
4. **Applying stays local.** `apply_reviews.py` moves files, edits `crops.json` and rebuilds the site, which a Vercel function cannot do. The panel decides and the local run applies; the owner's flags (`--held`, `--loose`, `--loose-risky`) stay on the command line.
5. **Tag checks last:** blind tagging must never show the tagger the problem id, the paper or the present tags. The packet's `key.csv` stays on the server side in a staff-only table that only the compare step reads, never sent to the page.

**Archive figures stay computed.** Paper and problem corrections (Milestone 2-3) are stored as overrides in the database and laid over the build data; the archive itself is never changed. They can be exported as a corrections CSV for the archive.

### One-time setup (owner)

1. Create a Supabase project (free tier). In **SQL editor**, run `supabase/migrations/0001_cms_foundation.sql`, then `0002_picture_reports.sql`, `0003_topic_reports.sql`, `0004_learners.sql`, `0005_stats.sql`, `0006_staff_learners.sql`, `0007_account_controls.sql`, `0008_media.sql` and `0009_visit_totals.sql`.
2. **Authentication > Providers > Email:** turn **off** "Allow new users to sign up". **Authentication > URL configuration:** Site URL `https://chintok.vercel.app/admin/`, and add the same as a redirect URL. MFA (TOTP) is on by default.
3. **Authentication > Users > Add user** with your email and a password, then in SQL editor:
   `update public.profiles set role = 'super_admin', active = true where email = 'YOU@EXAMPLE.ORG';`
4. **Vercel > Project > Settings > Environment Variables** (Production and Preview): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Supabase > Project Settings > API). Redeploy.
5. Open `/admin/`, sign in, scan the QR code with an authenticator app. Invite others from **Users**.
6. **For learner accounts:** the Magic Link email (subject and body) is kept in git: `supabase/templates/magic_link.html`, declared in `supabase/config.toml`. After a change, preview with `npx supabase config diff --remote=<project ref>` and push with `npx supabase config push --remote=<project ref>` (pushed 2026-12-19); only what the file declares is changed. Otherwise, in **Authentication > Email Templates > Magic Link**, put the code in the message (for example `Your Chintok code is {{ .Token }}. It works for 15 minutes.`), since the site asks for the code, not a link. In **Authentication > Providers > Email**, set **Email OTP Expiration** to `900` seconds (15 minutes; the default is an hour). `api/account.js` also refuses a code more than 15 minutes after it was sent, so the limit holds even before this is set. Supabase's built-in email sends only a few messages an hour: set up custom SMTP (**Project Settings > Authentication > SMTP**) before accounts are announced.

### Milestones

- **1, done:** sign-in with MFA for Super Admins, httpOnly cookie sessions with idle timeout and sign-out everywhere, rate-limited sign-in, roles, audit trail, dashboard, global settings and SEO, header and footer menus with link checking, revisions with restore, scheduling, visibility toggles (in the database), admin-only notes. The Global settings screen says under each field where it shows on the site (several only in the browser tab, search results or link previews), says at the top whether the form is live, and saves with "Save and publish" or "Save as draft only". A Stats screen (2026-12-19) shows learner accounts, visits and what visitors send in (see "Stats" above). On phones (2026-12-20) every screen fits the width: the tables of visitor reports, sent papers and the audit log stack, one card per row.
- **2, in progress:** done: the media library and news posts (list and detail pages, the text editor), 2026-12-20; page sections (show, hide, show between dates, reworded blocks, the notice bar), 2026-12-23. Next: paper and problem corrections.
- **3:** draft preview polish, scheduled publishing UI, end-to-end acceptance with the owner.

Hobby-plan limits: 6 functions (limit 12: admin, content, report, account, submit, hit), middleware runs on `/` only.

