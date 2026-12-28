---
name: Olympiad Archive (The Khata)
description: A free BdMO and BdPhO past-paper archive drawn as a Bangladeshi exercise book, white page, ballpoint-navy ink, grey ruled lines and a red margin line like a real khata.
colors:
  ink-navy: "#1b2f6b"
  page-white: "#ffffff"
  ruling-tint: "#f3f6fc"
  ruling-soft: "#e6ecf8"
  hairline: "#e1e8f5"
  ruling-blue: "#c3cfe6"
  page-rule: "#a3a8b3"
  text-ink: "#111a3a"
  text-soft: "#46527a"
  margin-red: "#c8323c"
  margin-red-soft: "#fbeaeb"
  pho-ember: "#9a3412"
  warn-paper: "#fff4d6"
  warn-ink: "#6b4a00"
  topic-sky: "#3aa0c8"
  topic-orange: "#f08a24"
  topic-green: "#6aa84f"
  topic-straw: "#e9c46a"
  topic-rose: "#e07a9f"
  topic-other: "#5f6b8a"
  night-page: "#000000"
  night-card: "#121b33"
  night-shell: "#142250"
  night-ink: "#eef2fb"
  night-text-soft: "#aab6d6"
  night-ruling: "#34426b"
  night-page-rule: "#222c45"
  night-hairline: "#222e50"
  night-navy: "#c9d6ff"
  night-red: "#f06a70"
typography:
  display:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "clamp(38px, 6vw, 72px)"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "clamp(32px, 4.6vw, 52px)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "clamp(25px, 3vw, 34px)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  subtitle:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.5
  caption:
    fontFamily: "Hind Siliguri, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.45
rounded:
  hairline: "2px"
  base: "4px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "18px"
  lg: "28px"
  gutter: "20px"
  margin-x: "34px"
  content-x: "68px"
components:
  button-primary:
    backgroundColor: "{colors.ink-navy}"
    textColor: "{colors.page-white}"
    rounded: "{rounded.base}"
    padding: "0 20px"
    height: "44px"
  button-ghost:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.base}"
    padding: "0 20px"
    height: "44px"
  chip:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.text-ink}"
    rounded: "{rounded.base}"
    padding: "0 14px"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.ink-navy}"
    textColor: "{colors.page-white}"
    rounded: "{rounded.base}"
  input:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.text-ink}"
    rounded: "{rounded.base}"
    padding: "0 14px"
    height: "44px"
  nav-shell:
    backgroundColor: "{colors.ink-navy}"
    textColor: "{colors.page-white}"
    height: "56px"
  nav-tab-current:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.text-ink}"
    padding: "0 13px"
    height: "44px"
  done-button-marked:
    backgroundColor: "{colors.margin-red-soft}"
    textColor: "{colors.margin-red}"
    rounded: "{rounded.base}"
    padding: "0 14px"
    height: "36px"
  note-warn:
    backgroundColor: "{colors.warn-paper}"
    textColor: "{colors.warn-ink}"
    rounded: "{rounded.base}"
    padding: "14px 18px"
---

# Design System: Olympiad Archive (The Khata)

Recorded from the built site (`site/assets/site.css`, `site/assets/app.js`). The build is the source of truth; where the earlier brief described an Apple-style system font, an indigo accent and a dark home stage, that is the look this system replaced and none of it is in the stylesheet.

## Overview

**Creative North Star: "The Khata"**

The site is a Bangladeshi exercise book. The page is white, the ink is ballpoint navy, the guide lines are ruling blue, and the page itself is ruled like a real khata: a 1px grey line every 28px (page-rule, night-page-rule in dark) across the whole screen. Like a real khata it has margin lines (put back on 2026-12-08, commit 03fa1df, after being removed on 2026-12-06): a 2px rose-red line (#e58c93, `--mrule`; white in dark mode) runs down the left at 64px (48px under 760px) and along the foot of the header, and the two meet in the margin square. The left gutter outside it holds the done ticks. A study tool that is marked the way a teacher marks a student's work: the red tick hangs in the margin beside every problem you have finished. It reads as careful, plain and serious, built for a committee to adopt and for a class 6 student to use on a cheap phone in sunlight.

Density is moderate and ruled: content sits in one column to the right of an empty left gutter, separated by hairlines rather than boxes. Panels are a navy rule on top with no frame. Everything is flat. There are no gradients in the chrome, no glass and (apart from two overlays noted below) no shadows. Depth is made of rules, tints and the navy shell.

The system rejects the white-SaaS-page-with-one-purple-or-blue-accent default, dark product-page heroes, soft rounded cards, mascots and badges, and anything that looks like an official BdMO or BdPhO mark (PRODUCT.md brand commitments).

**Key Characteristics:**
- Ruled paper under every view, fixed to the screen (a position: fixed body::before layer, 28px pitch): only the content scrolls over it. Sticky bars paint the same --paper with background-attachment: fixed so the lines run on behind them. Inputs, chips and pictures sit on it as solid white. Bands are never tinted, so the ruling runs unbroken.
- The margin lines (left and top, `--mrule`) are the one decorative red. Otherwise red appears only in ticks, focus rings and the done state.
- Navy is the only action colour: shell, buttons, outlines, selected states.
- 4px corners, 1.5px outlines, hairline ruled rows.
- Hind Siliguri throughout, self-hosted, Bangla-capable.
- Light and dark themes with the same red rule; dark is a black page (#000000 since 2026-12-12) with paper-white text.
- Topic colours are a fixed five-colour pencil-box legend plus a grey for the rest.

## Colors

A white page with ballpoint navy and ruling-blue tints, and exactly one warm voice, the tick red.

### Primary
- **Ballpoint Navy** (#1b2f6b): the top bar, footer, buttons, control outlines, selected chips, panel top rules, links. In dark mode this role becomes Night Navy (#c9d6ff) on the black page, with the shell at #142250.

### Secondary
- **Margin Red** (#c8323c): done ticks, the current-tab foot rule, the focus ring and caret, the done button when marked (on Margin Red Wash #fbeaeb), row chevrons. Dark mode: #f06a70 on #3a1820.

### Tertiary
- **Pencil-box topic colours:** Sky (#3aa0c8), Orange (#f08a24), Green (#6aa84f), Straw (#e9c46a), Rose (#e07a9f), and Slate (#5f6b8a) for "other". `app.js` maps the first five topics to `var(--s1)` to `var(--s5)` and the remainder to `var(--so)`. They are kept clear of the red and the navy. Dark mode lifts each one slightly. Ink on each is chosen per swatch in `app.js`.
- **Phys ember** (#9a3412, dark #ffa36e): the BdPhO olympiad marker; BdMO uses navy (`--mo`).

### Neutral
- **Page White** (#ffffff): page and cards; dark Night Page (#000000, pitch black since 2026-12-12; navy-black #0d1426 before) with Night Card (#121b33).
- **Ruling Tint** (#f3f6fc): alternate bands, empty coverage cells; **Ruling Soft** (#e6ecf8) hover and preset chips.
- **Hairline** (#e1e8f5) and **Ruling Blue** (#c3cfe6): row dividers and control borders. The dark pair is #222e50 and #34426b.
- **Text Ink** (#111a3a) and **Text Soft** (#46527a): body and secondary text; dark #eef2fb and #aab6d6.
- **Coverage ramp** (`--q1` to `--q5`; light #bfd0f2 to #1b2f6b, dark #22305c to #b9cbff, so in dark the brightest square holds the most): the home coverage grid, five navy shades on its own panel (`--panel`, #f5f6f9 / #12141c). Gaps are plain hue-less squares (`--qnone`, #e7e7ea / #1c1f2b), never a shade of the ramp.
- **Warn Paper** (#fff4d6 on #6b4a00): staff and caution notes.

### Named Rules
**The Red Pen Rule.** Red is reserved for the tick, the current tab foot and focus. Never use red as a fill, a button, a status or decoration.

**The Navy Acts Rule.** Anything the visitor can press or has selected is navy. Colour that is not navy or red is data (topic colours, coverage shades) and never an action.

**The Honest Gap Rule.** A year or paper that does not exist is a plain grey square with no navy in it, never a faint shade of the ramp.

## Typography

**Display, Body and Label Font:** Hind Siliguri (400, 500, 600, 700, latin subset, self-hosted woff2, OFL) with `system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif` as fallback.

**Character:** a plain humanist workhorse that sets Bangla and Latin together at one weight and colour, so mixed-language problem titles never look stitched. Hierarchy comes from weight and size, not from a second family.

### Hierarchy
- **Display** (700, clamp(38px, 6vw, 72px), 1.04, -0.02em): home headline only, max 13em.
- **Title** (700, clamp(32px, 4.6vw, 52px), 1.08): page titles.
- **Headline** (700, clamp(25px, 3vw, 34px), 1.15): section heads (`.h2`).
- **Subtitle** (600, 21px, 1.25): panel and reader headings (`.h3`, `.who`).
- **Body** (400, 17px, 1.55): all running text, prose capped at 42em, notes at 72ch.
- **Lede** (400, clamp(18px, 2vw, 21px), 1.5, Text Soft): the line under a title, max 40em.
- **Label** (500 to 600, 15px): nav, chips, buttons (16px), table and filter labels (14px).
- **Caption** (13px to 14px): counts, flags, year numbers on the grid.
- **Numerals:** problem numbers 30px 700; counts and years use tabular numerals.

### Named Rules
**The One Face Rule.** Hind Siliguri carries every role. No second family, no monospace, no all-caps labels.

**The Readable Floor Rule.** Body is 17px and nothing meant to be read goes below 13px.

## Layout

One column to the right of an empty left gutter. `main .wrap` pads content 68px (40px on phones); done ticks hang in that gutter, left of the margin line. Content width is a 1180px wrap with 20px side gutters, honouring safe-area insets. Home sets the headline and search on the left with the coverage grid beside or below. Bands alternate page white and Ruling Tint with hairline top and bottom. Section padding is `clamp(36px, 5.5vw, 72px)`. Grids use 24px gaps; the 2-up split divides with a 1px ruling line and collapses at 720px, 3-up at 900px.

Breakpoints as built: 380, 420, 480, 520, 600, 640, 720, 760 and 900px. Under 760px the nav wraps its links to a second scrolling row with edge fades, the toolbar stops being sticky, the coverage grid scrolls sideways (min 900px, sticky row labels) and filter chip rows become one scrolling line. Touch targets are at least 44px (`pointer: coarse`).

Spacing rhythm is loose and ruled: 6, 10, 14, 18, 24, 28px steps, rows 14 to 22px of vertical padding between hairlines.

## Elevation & Depth

Flat. Depth is carried by rules (navy top rule on panels, 1.5px navy under year and result headings), tints (alternate bands) and the dark navy shell. There are no card shadows.

### Shadow Vocabulary
- **Focus ring on grid cell** (`0 0 0 2px var(--bg), 0 0 0 4px var(--red)`): hover and focus on a coverage cell.
- **Picture hairline** (`0 0 0 1px var(--line)`): the printed problem image edge.

### Named Rules
**The Flat Page Rule.** A page does not float. Overlays that must (tooltip, staff bar) are the only places a soft shadow appears; do not extend that to cards or panels.

## Shapes

Square-ish: 4px on buttons, chips, inputs, notes, segmented control; 2px on grid cells, badges, tags, picture frames, legend swatches. Outlines are 1.5px (navy for actions, Ruling Blue for resting fields); dividers are 1px hairlines. The coverage swatches and tags use small squares, never circles; the only round element is the 32px info button. The tick is a drawn check mark, 24px (16px on phones).

## Components

### Buttons
- **Shape:** 4px corners, 1.5px navy border, 44px high (36px small).
- **Primary:** Ballpoint Navy fill, white text, 600 weight, 16px, 20px side padding.
- **Ghost:** page-white fill, navy text; **Line:** transparent. Hover tints to Ruling Soft.
- **Press:** moves 1px down in 60ms; hover fades background in 160ms.

### Chips and segmented control
- **Chip:** white, 1.5px Ruling Blue border, 44px high, 4px corners; hover darkens the border to navy. **Selected:** navy fill, white text, swatch gets a white ring.
- **Preset chips:** Ruling Soft fill with navy text.
- **Segmented:** navy outline, a navy thumb slides under the labels (280ms ease-out).

### Cards and rows
- **No boxes.** Olympiad panels (`.tile`) are a 2px navy top rule and nothing else. Paper lists are rows with 1px hairline dividers under a year heading with a 1.5px navy rule.
- **Topic chart cards** are the one bordered card: white, 1.5px Ruling Blue border, 4px corners, 22px padding, navy border when selected.

### Inputs
- 44px, 1.5px Ruling Blue border, 4px corners, white fill; hover navy border; focus shows a 2px red outline offset 1px. The home search is a 54px field joined to a navy button. Caret is red.

### Navigation
- The header is the page's top margin: plain paper, its foot the red top-margin line. Left to right: the logo and name (home), Papers, Problems (renamed from "Problems by topic" on 2026-12-19; on hover or a first tap it opens a menu of All problems, Custom worksheet and Timed test), Topic frequency, the theme toggle, each 44px, and the account button (a navy-outlined "Sign in", or a round navy initial once signed in, with a red count of reminders due). The current page is navy 700 with a 3px navy rule along its foot. On phones it stays one row (2026-12-17): the logo alone, "Papers", "Problems", "Topics" and the toggle. Since 2026-12-20 the row fits without scrolling at every width from 320px up: "Topic frequency" is shortened to "Topics" up to 860px; under 520px "Sign in" becomes a 44px drawn person icon (its words kept for screen readers) and the links tighten; under 390px the logo shrinks to 24px and the theme button leaves the header (the same switch is in Settings and help, in the margin-square menu; since 2026-12-23 Settings shows its Appearance block only at those widths, so the switch is never on screen twice). Since 2026-12-18 the phone header slides up out of view (220ms) while reading down the page and slides back on any scroll up; it stays while the page menu is open or focus is inside it, and moves instantly with reduced motion. Bars that stick under it (the Problems count bar) move to the top with it.
- **The margin square** (where the top and left margin lines meet) is the menu of the other pages: About, FAQ, Settings and help, Study plan (staging only; the live build deletes it, see README section 11); the footer links the first three too. It opens on hover (180ms grace on leaving), click, tap, or Enter/Space/arrow keys; the list drops below the square with a 1.5px navy border. Its lines turn navy and thicker while one of its pages is open (owner, 2026-12-14).
- **News** (`#news`, 2026-12-20): a plain list in a 46em column, one row per post between hairlines: the date small and muted, the title in navy at 20px, the summary in ink2, and the cover (if any) as a 4:3 thumbnail on the left (132px; 88px on phones). A post's own page is a 42em reading column: a quiet "All news" link, the title in the page-title style, the date, the cover full width with 8px corners, then the body at 18px / 1.65 (17px on phones) with navy links, h2 24px and h3 20px, quotes with a 3px rule on the left, pictures as blocks. No cards and no badges: news reads like a page of the khata. The footer's "News" link shows only once a post is published.
- **The notice bar** (admin panel, Page sections, 2026-12-23): one line under the header on every page, on the soft accent tint (`--accent-soft`) with a hairline below, text at 15px aligned with the page's content column, an optional bold navy link, and a quiet 36px close button. It is the only announcement surface: no pop-ups, no coloured banners. **Hidden sections in a staff preview** keep their place, dimmed to 45%, outlined with a dashed red line and labelled "Hidden from visitors" in a small red pill.
- **The staff bar** (signed-in staff, bottom left): on the warning tint while viewing the live site. In a **draft preview** (Milestone 3, 2026-12-25) it turns to the solid accent (navy in the light theme, pale blue with dark ink in the dark one), so a preview is never mistaken for the live site, and carries "See the live site" beside "Admin panel".
- **Practice pages** (2026-12-23): Custom worksheet and Timed test lead with their action bar (a 2px navy top rule, the match count, then the size control and "Make the worksheet", or the two test buttons); the Problems filters fold under "Change what you get" below it. A running test shows its clock in a time box (navy 1.5px outline, 4px corners, card fill), as printed on an exam paper. My progress has no boxed cards: Streak, Problems of the day and Marked are open sections, each under a 2px navy top rule. On My progress the header's account initials get a navy ring as the current page.
- **Account page** (`#account-signup`, `#account-signin`, 2026-12-23): on the ruled page right of the margin like every view, no tinted band. A quiet "Back" link, then the form (page title, lede, fields up to 460px), and beside it on wide screens (below it under 820px, after a hairline) "What a free account gives you" at 20px with a still list of the tools, each with a small navy square, and a muted line on what works without an account. Nothing on it moves.
- **Corrections** (admin panel, 2026-12-23): a correction shows as one quiet line, "Correction:" in ink then the note in ink2, under the picture of a problem card (15px, with a 2px red rule on its left, the margin-line red) and as an extra muted line in a paper row. A picture taken down reads "The picture of this problem was taken down to be fixed." in the usual no-picture line.

### Problem card (signature)
- A ruled column up to 860px: problem number (30px 700) with the source line beside it on one line, the category at the right (left out when the list is already filtered to that category; on phones on its own left-aligned line, since 2026-12-20), topic tags (2px squares of topic colour), then the cut-out picture on a white ground in both themes with a 1px hairline. Tall pictures clamp at 360px with a white fade and a "show more" button. Every picture has an Enlarge button at its bottom right (36px, 44px on touch screens; white with a navy outline). It never covers the problem: with a mouse it shows on hover or focus, and on a touch screen a short picture gets a 50px white strip at its foot to hold it. Pressing it or the picture opens the picture viewer (2026-12-23): a dialog with a navy outline and the usual scrim, the problem name, "Fit to screen" and a close button in a bar at the top, and the picture on white below at its actual size (scrolls both ways; fitted at first when it fits). Under 600px the viewer fills the screen. A modified click on the picture still opens it in a new tab. At the foot (2026-12-18, replacing the old "Mark done" button): a joined three-part control, Solved / Attempted / Stuck (34px, 44px on touch screens; pressed Solved is red with white text, Attempted the 4th navy shade with dark text, Stuck navy), "Try again in" (named "Remind me in" until 2026-12-23) for attempted or stuck ones, Save (Saved once pressed), Similar problems and a quiet "Report a mistake" link. Since 2026-12-20 all of these sit in **one action row** after the tags: Open at page N, the marks, Save, Similar, and "Report a mistake" pushed to the right end; on phones Open and Save come first, the marks fill the next row evenly, then Similar and the report link. The tags row holds only the tags (the "Suggest a different topic" chip went: the report form's "the topics are wrong" does that job). A solved problem gets the **red tick in the left margin** beside the card. Signed out (since 2026-12-23), one quiet line, a lock and "Sign up free to mark this problem" in ink2 with a hairline underline, takes the place of the marks, Save and Similar; the locks stay in the Problems menu. Every picture keeps its printed problem number, and the card keeps its own "Problem 1" heading too: the number is not in every picture (table rows, scans, problems listed by position), and the heading is what lists, links and screen readers go by.

### Paper rows and filters
- A paper row is its name and category, a notes line only when there is a note, and on the right the problem count, a small "Source" link (where it was first published), Open paper and Save offline (2026-12-20; the source link used to take its own line on every row). Since the second easing (2026-12-20) the name itself opens the paper (ink, navy underline on hover), Open paper is an outlined button (no longer solid navy, so a year's rows don't make a column of heavy buttons; it is out of the Tab order, the name being the same link), and Save offline is borderless until saved or hovered. On phones a row is two lines: the name (underlined in the hairline colour, the only way to open the paper there; the Open button is hidden), then the problem count, Source and Save offline. The paper filters on phones: the olympiad switch with Clear at its right, search across, then the five lists folded under "Filters" (a chevron summary like More filters; open while any list is set, counting them) in a two-column grid: years and rounds, categories across, regions and sources. Wider screens show the lists in the row as before.
- On Problems, the top of the filters is three chip rows (Start here, Category, Topic); My marks sits inside More filters (2026-12-20). A problem without a picture shows a one-line note with a 2px rule at its left, not a dashed box. The category key (which classes each category is) sits behind an info sign beside the "Category" label instead of a line under the chips.

### Home hero
- Under the search: "Browse problems by topic", then a row "Or start with" and three ready-made selections as preset chips (Ruling Soft fill, navy text, the years in small type), the same chips as Problems' "Start here" (2026-12-20). Signed out, the practice block is one compact row (h3 and a sign-up button) on a tight band.

### Coverage grid
- A solid panel (14px corners, 1px hairline) that the ruling stops at, after an activity-heatmap reference the owner gave (2026-12-12). Cells 32px tall (34px on phones), 6px corners, 6px gaps, row labels right-aligned against the grid, five navy shades by problem count, plain grey squares for gaps, a red ring on hover and focus, a staggered 480ms reveal.

### Dialogs
- The site's own dialog (`.askdlg`, `LEARN.ask` on the public site, `askDlg` in the admin panel, 2026-12-24) replaces the browser's alert, confirm and prompt everywhere: 460px wide at most, the page's paper colour with a 1.5px line border and the popup shadow, a title (h3), a muted line of text or one input, and the buttons at the right: Cancel as a ghost button, the action as navy (a red ghost for deletes). The backdrop is the scrim; Esc or a click outside cancels.
- A click on the backdrop closes a dialog only when the press and the release are both outside its box (`backdrop()` in `learn.js` and `admin.js`), so dragging a text selection out of the box never closes it (owner, 2026-12-24).

### Notes
- Ruling Tint box with hairline border, 4px corners; the warning variant is Warn Paper with Warn Ink text and no border.

## Do's and Don'ts

### Do:
- **Do** hang the red tick in the left gutter for done problems, and keep the two margin lines (left and top) as the only drawn rules in red.
- **Do** make every interactive control navy with a 1.5px outline, 44px minimum height and a 4px corner.
- **Do** separate content with 1px hairlines and navy top rules instead of boxes and shadows.
- **Do** keep the problem picture on white in dark mode, as the paper is printed.
- **Do** show missing years and papers as dashed empty cells and say so in words.
- **Do** keep all text ASCII and every figure drawn from the archive.
- **Do** respect `prefers-reduced-motion`, `prefers-contrast` and `forced-colors` as the stylesheet does.

### Don't:
- **Don't** use red for anything other than tick, current-tab foot, focus and the marked-done state.
- **Don't** add gradients, glow, glass, blur or purple and indigo accents to chrome or panels.
- **Don't** add a second typeface, all-caps labels or decorative eyebrow lines above headings.
- **Don't** add logos, crests, seals, mascots or badges; the site is not affiliated with BdMO or BdPhO.
- **Don't** round corners beyond 4px or wrap panels in cards.
- **Don't** invent counts, testimonials or endorsements.

### Not canonized (defects the build carries)
- The staff bar and tooltip carry soft drop shadows (`0 6px 18px`), against the flat rule; they are overlay exceptions, not a pattern to copy.
- `.pic.tall::after` and the mobile nav/chip edge fades use linear gradients and masks as scroll and clip affordances; not a licence for gradients elsewhere.
- `app.js` `inkOn()` still returns `#1d1d1f` as a topic-swatch ink, a leftover from the earlier palette; Text Ink (#111a3a) is the system value.
