# CLAUDE.md: how to work on this project

Read [README.md](README.md) first. It is the single source of truth for what the project is and how it is built. This file holds the rules and the routine for Claude sessions, as the owner gave them.

## Hard rules

1. **Archive is read-only.**
   - Never edit, add or delete anything under `D:\Olympiad`, except this folder, `D:\Olympiad\Olympiad-Website`.
   - The archive's own folders (`BdMO`, `BdPhO`, `_maintenance`, the top-level PDFs) are strictly read-only.
   - Never import the archive's Python scripts in place, because that writes `__pycache__` there. Copy them.
2. **Never open `.env.local`** or any `.env*` file; they hold keys. Never commit keys.
3. **Never invent numbers.** Use only the archive's figures, or clearly labelled placeholders.
4. **No garbled text anywhere.** "Mostly clean is not good enough." `check_site.py` must pass.
5. **Never show machine-extracted problem text** on the site. Problems are pictures cut from the papers, plus links.
6. **No BdMO/BdPhO logos, nothing official-looking.** The site's own logo (`site/assets/logo.png` for the dark theme, `site/assets/logo-light.png` for the light theme, the owner's, 2026-12-14/15) is fine. The footer says the site is independent and not affiliated.
7. **Paper PDFs:** the organisers allowed them to be published (owner, 2026-12-05). They deploy with the site.
8. **Report honestly.** Never call a crop "complete" or a sample "clean" without having looked at it on its full page.
9. **Commit email:** commits must use the GitHub noreply address set in this repo's git config, or Vercel blocks the deploy ("couldn't find a Git account for the commit author").
10. **A paper's old file path (`p.f`) is its permanent key on the site** (handover, 2026-12-25). The archive's papers were renamed to their codes, but learners' marks and sets, corrections, reports, `/papers/` addresses, the papers' order and the scripts' rules all depend on the old path. Never replace `p.f` with a code or a new name; keep `site/papers` under the old names. Scripts that open the archive's papers go through `build/archive_names.py` (`old()`, `real()`, `tag_rows()`), matching on the full path. The codes are the archive's own, not official: the site must keep saying so. Don't publish the temporary `SET4X` code. Don't run `find_pages.py`.

## The routine for every run (owner's instruction, 2026-12-04)

### 1. Cropping, by the scripts only

From `build/`, run:
```
python crop_problems.py new
python crop_scanned.py            # scanned table papers; also fills the scan queue
python crop_scanned_numcol.py     # scanned table papers by the number column's blocks (where rows were not found)
python crop_scanned_numcol.py --loose   # the owner's best-effort queue: unreadable problems in scanned tables
python crop_rejected.py           # re-cuts of rejected problems by the page's layout, for the Re-cuts queue
python crop_loose.py              # the owner's best-effort queue: every problem still without a picture that can be cut
python audit_crops.py
python audit_foreign.py
python audit_gaps.py
python apply_reviews.py           # lists the reviewers' decisions; --yes applies them (owner's call);
                                  # --held, --loose, --loose-risky only when the owner says so
python tag_check.py packet <n>    # the next tag-check packet, for the review tool (section 2)
python build_data.py --with-papers
python make_static_list.py
python verify_papers.py
python check_site.py
python make_single_file.py
```

Look only at what the audits flag, plus a small random sample.
- **How to look:** judge each cut as a box on its full page, never the picture alone.
- **Faulty pictures:** add them to `build/crops_rejected.txt` (id, tab, reason), delete their file and their `crops.json` entry, then rebuild.
- **A new kind of defect:** add a rule for it to `crop_problems.py`, so the next run catches it unattended.
- **Held-back crops:** `crop_problems.py` keeps crops stopped only by a judgement-style check in `build/review/candidates/` for a person to accept or reject in `review_tool.py`. Never accept them yourself: the person decides. Check a sample of a new queue for hard-rule faults (an answer, another problem) and fix the rule if any slipped in. `crop_scanned.py` does the same for scanned rows whose number was not read (`build/review/scan_candidates/`, numbered by their place): look at every new one on its page, as a wrong place gives a wrong problem. Before `apply_reviews.py --yes`, look at every accepted crop as a box on its page: one with a hard fault (a figure printed elsewhere, a line cut off, an answer showing, other text inside) goes into `build/review/hold.txt` with its fault instead of being published; it shows in the tool's "Held for the owner" queue, and the owner decides. A reviewer's Accept there is applied only when the owner says so (`apply_reviews.py --yes --held`); one with an answer showing is never published.
- **Anything for a person to review or recheck goes into `review_tool.py`** (owner, 2026-12-14), never only into a text file or a report: add it as a queue or view there, with its reason shown, and wire its decisions through `apply_reviews.py`. A queue with nothing left to review is resolved and the tool leaves it out of its list (owner, 2026-12-15); it comes back when a run fills it.
- **Sent papers** ("Send us a paper" on the About page) are decided in the tool's "Sent papers" queue (owner, 2026-12-19: "in the tool, too"): the owner downloads them from the admin panel into `build/review/sent_papers.json` and uploads `sent_papers_status.json` after `apply_reviews.py --yes`. An accepted paper is added to the archive by the owner, by hand; never by Claude, as the archive is read-only. Their logic is in `sent_papers.py`.
- **Visitor reports** ("Report a mistake" on the site) are decided in the tool's "Visitor reports" queue: the owner downloads them from the admin panel into `build/review/visitor_reports.json` and uploads `visitor_reports_status.json` after `apply_reviews.py --yes`. Their logic is kept in `visitor_reports.py`, apart from the tool, for the planned merge into the admin panel (README section 16).
- **Corrections from the admin panel** (Milestone 2, 2026-12-23): its "Download corrections (CSV)" lists paper and problem corrections for the archive. Like tag corrections, the owner's son applies them to the archive by hand, never Claude. A problem whose picture was taken down there goes into `build/crops_rejected.txt` (id, tab, reason) at the next run, once someone has looked at it on its page.
- **Best-effort cuts for the owner** (owner, 2026-12-15: "for the questions that CAN be cut, whether reliably or not, do that and put it for review in a separate section"): `crop_loose.py` cuts every problem still without a picture that the cutter refused, the answer-showing ones, the unreadable ones and the forum transcriptions, as well as it can, into the tool's "For the owner: best-effort cuts" queue. They never count towards the 150, and nothing from it is published until the owner runs `apply_reviews.py --yes --loose`; one showing an answer or forum markup needs `--loose-risky`, and confirm with the owner before running that.
- **Rejected problems:** `crops_rejected.txt` lists them; `build/review/rejected.json` keeps each rejected cut's box (the tool's "Rejected" view shows them on their pages). Each run, `crop_problems.py` cuts again every rejected problem whose cut is recorded; a whole cut with a different box goes to the "Re-cuts of rejected problems" queue, never to the site. Look at every new re-cut on its page before a person sees it. To cut every rejected problem again (owner, 2026-12-18), run `crop_problems.py new --all-rejected --only <ids from crops_rejected.txt>`, then `crop_rejected.py` (layout re-cuts of those still without one), then `crop_loose.py`: the rest get a best-effort cut in the owner's queue.

- **A figure printed elsewhere is the setter's fault** (owner, 2026-12-15: "Keep it in the archive"): a problem whose figure lies outside its own region (on another page, above an earlier problem, or nowhere) is published without it. A figure inside its region must be in the picture, never cut by its edge. Problems rejected only for that reason are cut again like any other and leave `crops_rejected.txt` once cut whole. Answer-showing problems stay rejected ("avoid it for now"). Work the rest of the rejected list down with new script rules, run by run; the review tool's "Rejected" view stays.
- **Target: at least 150 new, perfectly cut pictures each run** (owner, 2026-12-15). Work through as many groups of not-yet-cut problems as it takes (cutter failures by reason, problems not attempted, pages not found), always by adding rules to the scripts, never by hand. "Perfect" means every hard rule still holds: look at every new picture as a box on its page before committing, and a wrong one means fixing the rule first. Crops waiting for a person (held-back, re-cuts, scan queue) don't count towards the 150.

### 2. Tag check

Every run, make a packet of the run's new pictures: `python tag_check.py packet <next batch number>`.
- **Packets go into `review_tool.py`** (owner, 2026-12-15), every new one too: a person tags it there, never Claude.
  - **"Tag check <b>: tag blind":** the tool shows only a code, the olympiad and the picture. The answers go to `tag_checks/<b>/answers.csv`.
  - **Compare:** when the last one is saved, the tool runs the compare itself.
  - **"Tag check <b>: decide":** this queue shows the disagreements. The decisions go to `tag_checks/<b>/tag_corrections_<b>.csv`. The owner's son applies that file to the archive by hand.
- **Blind means blind:** never send the tagger a problem id, a paper name or the present tags. Never open `key.csv`.
- **Leftovers:** doubtful problems over a packet's cap of 240 are not marked covered; they go into the next packet.
- **`apply_reviews.py`:** it lists each packet's progress.

### 3. Reporting (owner, 2026-12-15)

Every run report gives:
- **The whole archive's breakdown:** with a picture, cutter failed by reason, not attempted, page unknown, rejected by hand, answers in file. Every count comes from a fresh run (`no_picture.csv` style), never an estimate.
- **What waits in the review tool, and for whom:** re-cuts, held-back crops, the scan queue and held crops for the reviewer; best-effort cuts for the owner; tag-check packets.
- **The reviewer's restart:** a reminder to restart `review_tool.py` when its queues changed.

The numbers in the "behind the screen" artifact's "Where the problems stand" card, and the dashboard's datasets, are updated with each published run. For the dashboard ("Olympiad archive: why problems have no picture"), run `python -B dashboard_data.py` from `build/`, upload its three files from `build/dashboard/`, and point the dashboard's three datasets at them.

### 4. Commit and push

1. Commit the new pictures, scripts and site data on `main`, ending the message with the Co-Authored-By line.
2. Push `main`.
3. Bring `staging` level with `main` and push it:
   ```
   git switch staging
   git pull --ff-only
   git merge main
   git push origin staging
   git switch main
   ```
4. Never commit `tag_checks/`, `.env*` or `shots/`.
5. **After every commit, recheck and update all docs** (owner, 2026-12-15; again 2026-12-19: "from now on always update the docs after a commit").
   - **In the repository:** `README.md`, `CLAUDE.md`, `PRODUCT.md`, `DESIGN.md` and anything else that describes the project. Bring every number, script, queue, route, migration and step they mention in line with what the commit changed. Commit the doc changes on their own if the commit didn't include them.
   - **Outside the repository:** the "Chintok tech stack" artifact, the "behind the screen" artifact and the workflow Claude Doc.
   - **Another session's text** (`DESIGN.md`, their README hunks): fix it when the commit made it wrong. Raise a conflict in what the project promises (for example `PRODUCT.md`'s brand commitments) with the owner rather than editing it.

## Practical notes

- **Python on this machine:** Python 3.14. Run scripts with `python -B` (no `__pycache__`).
- **Encoding:** use `PYTHONIOENCODING=utf-8` when output holds Bangla.
- **Writing Python:** don't write it through a bash heredoc that contains backslashes. Use the file tools.
- **Bangla in the papers:** old Bijoy/Sutonny fonts extract as Latin gibberish (for example "¢" or "‡"). That is not forum markup.
- **The archive's handover:** `D:\Olympiad\_maintenance\handover_antigravity`. Take only its "clean" crops, through `merge_handover.py`.
- **Problem texts:** the archive's 1,024 pilot problems (BdMO 2019, BdPhO 2023) have no text in `md_sources`. The scripts fall back to `_maintenance/data/machine_text.jsonl`.
- **Leftover folder:** a stray empty `D:\Olympiad-Website` (outside the archive) is left over from before the move. The owner deletes it.
- **Staging-only parts (the study plan):** keep them between `/*staging-only*/` ... `/*end-staging-only*/` marks (`<!--staging-only-->` ... `<!--end-staging-only-->` in HTML). The production deploy deletes them (`deploy/strip_staging_only.mjs`, README section 11), so the live site's files never mention them. Hiding something in the browser alone is not enough: AI agents read the raw files.
- **The archive's documents in git:** `docs/archive` is a dated copy of the archive's PDFs and `_maintenance` data the README refers to (not deployed: `.vercelignore`). When the archive's documents change, copy them again (read only from the archive) and update the date in README section 1. Never copy `machine_text.jsonl`, `extracted_text/`, the per-problem Topics folders, or anything with keys.
