# Maintainer notes (D:\Olympiad\_maintenance)

## STANDING RULE (from 2026-11-26)

User-facing deliverables in D:\Olympiad are **PDFs only**. No scripts, logs, CSVs, extracted text, zips or source-note files in the user-facing tree. All such things live in **D:\Olympiad\_maintenance** (this folder, hidden). Stay inside D:\Olympiad. Never delete original question papers, official solutions, split copies or the BdPhO rules notice; when unsure whether something is redundant, move it here instead of deleting it. `python scripts/check_links.py` reports any non-PDF file in the user tree.

## STANDING RULE: no garbled text (from 2026-11-27)

* No user-facing file we generate may contain garbled text. That means:
  * legacy-font (Bijoy-style) Bangla mojibake such as "K‡qKRb", "evwjKv" or "Zi½";
  * glyph-name dumps ("/bn_ka");
  * junk characters (control characters, unassigned Bengali code points, conversion-junk scripts).
* `scripts/mojibake.py` is the detector.
* `scripts/make_pdfs.py` checks every Markdown source first. It stops the build without writing any PDF if one hits.
* `scripts/scan_mojibake.py` scans the text, metadata, bookmarks and names of every generated PDF. It must report 0 hits.
* **Problem text** is cleaned for display only, by `scripts/tags/garble.py`:
  * legacy-font lines are dropped;
  * from mixed lines only the English runs are kept;
  * Bangla extracted from the papers is never shown (it is often mis-shaped);
  * if nothing readable is left, the page says "could not be extracted… see the original paper".
* The extracted text files and the tags are unchanged.
* The original question papers in Papers are the publishers' PDFs. They display correctly (checked on 5 old-font papers on 2026-11-27) and are never edited.

## Layout

| Path | What |
|---|---|
| `scripts/paths.py` | All paths in one place (OLY, MAINT, paper/text/data/md locations). |
| `scripts/tags/build_tags.py` | Tagging inputs (`scripts/tags/input`) -> `data/<olympiad>/tag_index.csv` + Markdown problem files in `md_sources/<olympiad>/Topics/`. |
| `scripts/analysis/topic_frequency.py` | -> `md_sources/<olympiad>/Analysis/topic_frequency.md`, `data/<olympiad>/topic_frequency.csv`. |
| `scripts/analysis/topic_frequency_by_category.py` | -> `md_sources/<olympiad>/Analysis/Topic_Frequency_<category>.md`, `Category_Comparison.md`, `data/<olympiad>/topic_frequency_by_category.csv`. |
| `scripts/make_lists.py` | -> `md_sources/<olympiad>/Missing.md`, `Unlabelled_Categories.md`, `data/<olympiad>/missing.csv`. Reads `logs/missing_search.csv` (papers found by the internet search) and `logs/missing_search_summary.md` (where I searched). |
| `scripts/step6_record.py` | One-off record of the 2026-11-27 internet-search finds: source notes and `sources_master.csv` rows. |
| `scripts/study/make_practice.py` | -> `md_sources/<olympiad>/Study/<topic>/practice.md`. `verify_examples.py` re-checks the worked examples in the notes. |
| `scripts/make_docs.py` | -> `md_sources/<olympiad>/Coverage.md`, `Sources.md` (from `sources_master.csv`), `Topics/README.md`. |
| `scripts/make_pdfs.py` | `md_sources/<path>.md` -> `D:\Olympiad\<path>.pdf` (Chrome via Playwright, Nirmala UI font for Bangla, relative links). Only overwrites PDFs it made before (`logs/generated_pdfs.txt`). |
| `scripts/check_links.py` | Checks links in the generated PDFs and Markdown sources, and the PDF-only rule. |
| `md_sources/` | Markdown sources of every user-facing PDF, at the same relative path. Hand-written ones (README, Scope_and_Caveats, PROJECT_SUMMARY, Study_Plan, Study notes/README, INDEX files, taxonomy) are edited here. |
| `md_archive/` | The Markdown files as they were before the cleanup (generated ones are now regenerated into md_sources). |
| `data/` | `tag_index.csv` and `topic_frequency.csv` per olympiad. |
| `extracted_text/` | Machine-extracted text of each paper (`<paper>.problems.md`), same tree as Papers. |
| `posts_html/` | Saved matholympiad.org.bd posts (HTML, their source notes and extracted text); their PDF renderings are in BdMO\Papers. |
| `source_notes/` | The original per-file `.source.txt` notes (moved here, unchanged). |
| `sources_master.csv` | One row per source note (1945): file path now and before the cleanup, source type, URLs, download date, labels and evidence, split origin, and the full note text. |
| `source_mirror/` | Exact mirror of the official BdMO Google Drive (including its 43 zip files, all verified byte-identical to extracted files). |
| `logs/` | `reorg_move_log.csv` (every file move, both reorganisations and this cleanup), coverage logs, split plan/log, download logs, API listings, cleanup log. |
| `combined_originals/`, `docs/`, `third_party/` | Pre-split combined files, the old method READMEs, the Kaggle note. |

## Rebuild (from D:\Olympiad\_maintenance\scripts; Python 3 with markdown, playwright, pypdf)

The packages are in `tools/pyenv` (installed 2026-12-25): run the scripts with `..\tools\pyenv\Scripts\python.exe`.

```
python tags/build_tags.py
python analysis/topic_frequency.py
python analysis/topic_frequency_by_category.py
python study/make_practice.py
python make_docs.py
python make_lists.py
python make_pdfs.py
python scan_mojibake.py
python check_links.py
```

## Tagging audits

* **2026-11-27:** 60 rows. See `logs/audit_tagging_2026-11-27.md`.
* **2026-11-28:** 200 rows. See `logs/audit_tagging_2026-11-28_wide.md`.
  * Corrections, scripts and backups of the input files from before the fixes are in `logs/tagging_2026-11-28/`.
  * OCR rows are generated by `gen_ocr3.py` (copy in that folder) from the v2 segmentation.
  * Do not hand-edit `tags/input/all_categories_ocr_2026-11-27.txt`.

## Paper names are codes (from 2026-12-25)

* The papers were renamed to their codes, for example `BDMO-S-REG-DHK-19.pdf`. Folders, problem IDs and contents did not change. The full list is `paper_codes_trial/rename_list.csv` (`old_path`, `new_path`, `code`, `sha256`).
* `BdPhO` 2019 Category C `1701778827` keeps its old name, because its code is temporary.
* The **old** names stay in use as fixed internal names: in `scripts/tags/input`, `extracted_text/`, `data/machine_text.jsonl`, `source_notes/`, the notes columns and the logs. `scripts/paths.py` translates them (`paperpath`, `oldwalk`, `newnames`). Do not rename those.
* A new paper needs no entry in `rename_list.csv`: name it by its code from the start.
* The website still expects the old names. Read `paper_codes_trial/FOR_THE_SITE_AGENT.md` before any site rebuild.
* Backup from before the renaming: `rename_backup_2026-12-25/`. Keep it until Rokon says it can go.
* The 2019 and 2023 picture pages in `md_sources` were not regenerated: `build_tags.py` now writes their picture markup a little differently.
