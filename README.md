# IITB Course Archive

Generated from ASC on 2026-07-09 for academic year 2026-2027, semester 1
Autumn.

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

- `outputs/asc_course_grades_2026_1.json` - full nested dataset.
- `outputs/running_courses_2026_1.csv` - distinct running courses, aggregated
  across current divisions/instances.
- `outputs/running_course_instances_2026_1.csv` - raw ASC running-course rows,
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

The reusable extractor is at `scripts/asc_extract.py`. It expects a logged-in
ASC `JSESSIONID` via `ASC_JSESSIONID` or `--session-cookie`.

The UI data bundle is generated with:

```bash
npm run prepare:data
```
