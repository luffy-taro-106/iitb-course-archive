# IITB Course Archive

Generated from ASC on 2026-12-11 for academic year 2026-2027, semester 2
Spring. Historical grade statistics include Autumn 2026-27 (semester 1).

## Web App

This repository includes a static React/Vite app for browsing departments,
running courses, historical offerings, instructors, aggregate grades, and
section-wise grade distributions.

Local commands:

```bash
npm install
npm run build
npm run dev
```

## Main Outputs

- `outputs/asc_course_grades_2026_2.json` - full nested dataset.
- `outputs/running_courses_2026_2.csv` - distinct running courses, aggregated
  across current divisions/instances.
- `outputs/running_course_instances_2026_2.csv` - raw ASC running-course rows,
  including multiple current divisions/sections.
- `outputs/historical_offerings_with_grade_aggregates.csv` - one row per
  running course and historical year/semester, with aggregate grade counts.
- `outputs/grade_sections.csv` - one row per grading section, e.g. D1/D2/D3/D4.
- `outputs/grade_counts_long.csv` - normalized long-form grade counts.
- `outputs/extraction_summary.json` - extraction counts and status summary.
- `public/data/ui-data.json` - compact app data derived from the full dataset.

## Notes

- `not_offered` in grading outputs means ASC returned its own "NOT offered in
  this semester" message for that course/year/semester.
- Multi-section grading pages are preserved section-wise and also aggregated at
  the historical-offering level.
- Cached HTML pages are under `cache/html/` so the extraction can be regenerated
  without re-querying every grading page.

## Script

The reusable extractor is at `scripts/asc_extract.py`. It needs a logged-in ASC
session, either as a `JSESSIONID` (`ASC_JSESSIONID` or `--session-cookie`) or
through a browser bridge. ASC marks the cookie HttpOnly, so the bridge is usually
easier: the script serves fetch jobs on `127.0.0.1`, and a small loop, which the
script prints at startup, runs in the DevTools console of a logged-in
`asc.iitb.ac.in` tab and performs them with the browser's session.

Refreshing for a new semester (the Spring 2026-27 run):

```bash
python3 scripts/asc_extract.py --year 2026 --semester 2 \
  --browser-bridge-port 8765 --workers 4 \
  --reuse-grading previous/grading_by_key.json --reuse-before 2026-1 \
  --extra-grade-semester 2026-1
```

- `--reuse-grading` / `--reuse-before` keep already-final grade pages from older
  semesters instead of refetching them.
- `--extra-grade-semester` queries the just-finished semester for every running
  course, even where the syllabus offering list doesn't show it yet.

The UI data bundle is generated with:

```bash
npm run prepare:data
```
