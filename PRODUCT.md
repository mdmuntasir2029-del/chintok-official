# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Audience the site must win first:** the BdMO organising committee. The family plans to donate the archive to them, so the site has to read as serious, careful work they would be glad to adopt.
- **Daily users:** Bangladeshi students (classes 3 to 12) practising for BdMO and BdPhO by recurring topic, many on low-cost phones, often on mobile data. Coaches and teachers use it to set practice.

## Product Purpose

A free archive of every BdMO and BdPhO past paper that could be found, with every readable problem cut from its paper as a picture and tagged by topic. Students find problems by topic, category and year, open the paper, and mark problems done. Success: a student can go from "I want recent Junior geometry" to working a problem in a few taps, and the committee sees a complete, trustworthy record.

## Positioning

The only place that holds the whole run of papers (BdMO 2004 to 2026, BdPhO 2012 to 2026) with each problem tagged by topic and linked to its source page, and with gaps stated honestly. Built by a student.

## Operating Context

- Problems are pictures cut from the papers (often Bangla and English together), never machine-extracted text.
- Papers are PDFs the organisers allowed to be published; they deploy with the site.
- Practice features, built 2026-12-18/19 behind a free account: solved/attempted/stuck marks with reminders, Saved and collections, custom worksheets, timed tests, share links, My progress with per-topic completion, and a welcome tour.
- The site installs as an app and keeps papers for offline reading ("Save offline").
- An admin panel (Supabase, connected 2026-12-19) lets staff change site settings and menus and see visitor reports and sent papers. Its Stats screen (since 2026-12-29) shows how the archive is used, papers opened per month first, counted as daily totals without cookies or anything that identifies a visitor.

## Capabilities and Constraints

- Static site (site/index.html, assets/site.css, assets/app.js, assets/learn.js, data/archive.js), hash routing, a service worker for offline use (site/sw.js), plus a single-file build (build/make_single_file.py). Vercel functions in api/ (admin, content, report, account, submit) talk to Supabase; the site still works, as built, when they are down.
- Keep every current page and feature: Home with the coverage grid, Papers, Problems (filters, presets, and with a free account solved/attempted/stuck marks, sets, worksheets and timed tests), Topics, Study plan (staging only: deleted from the live site's files at deploy), About, FAQ.
- Keep light and dark modes and the theme switch.
- Site text must stay ASCII; build/check_site.py rejects anything else.
- Never invent numbers; every figure comes from the archive.

## Brand Commitments

- Independent and not affiliated with BdMO or BdPhO: no logos, crests, seals or anything that looks official.
- Not childish or gamified: no mascots or badges. (A signed-in learner's practice streak is kept, owner, 2026-12-20.)
- Not a generic tech-startup look: no gradients, glow or the earlier purple accent.

## Evidence on Hand

- The archive's real figures (README section 2) and 11,385 tagged problems with pictures in site/crops.
- No testimonials, users or endorsements exist; none may be invented.

## Product Principles

1. The record comes first: real papers, real counts, gaps stated plainly.
2. Two taps from intent to a problem.
3. Readable on a cheap phone in sunlight before anything else.
4. Serious enough for the committee, plain enough for a class 6 student.

## Accessibility & Inclusion

High contrast and comfortable type size on low-cost Android phones; keyboard use and screen readers supported; reduced motion respected.
