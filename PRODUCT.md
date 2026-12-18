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

The only place that holds the whole run of papers (BdMO 2004 to 2026, BdPhO 2012 to 2026) with each problem tagged by topic and linked to its source page, and with gaps stated honestly. Built by a 15-year-old student.

## Operating Context

- Problems are pictures cut from the papers (often Bangla and English together), never machine-extracted text.
- Papers are PDFs the organisers allowed to be published; they deploy with the site.
- Planned: practice features such as custom mock tests and topic-based mock tests, in the spirit of other practice sites. The design must leave room for them.
- An admin panel (Supabase) lets staff change site settings.

## Capabilities and Constraints

- Static site (site/index.html, assets/site.css, assets/app.js, data/archive.js), hash routing, plus a single-file build (build/make_single_file.py).
- Keep every current page and feature: Home with the coverage grid, Papers, Problems (filters, presets, and with a free account solved/attempted/stuck marks, sets, worksheets and timed tests), Topics, Study plan, About, FAQ.
- Keep light and dark modes and the theme switch.
- Site text must stay ASCII; build/check_site.py rejects anything else.
- Never invent numbers; every figure comes from the archive.

## Brand Commitments

- Independent and not affiliated with BdMO or BdPhO: no logos, crests, seals or anything that looks official.
- Not childish or gamified: no mascots, badges or streaks.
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
