# uec.daily.sitrep 0.2.1 (in development)

* The dashboard is now deployed to GitHub Pages with the gold Parquet files
  (module 8). `pipeline.yaml` runs three stages, each only if the one before
  passed: R CMD check (and the dashboard CI when its code changed), the data
  pipeline with every validation, then the dashboard build and deploy. It runs
  on the weekly schedule and on every push to `main`. The deployed data is the
  pipeline's cache for past seasons from the next run on.

* Accessibility fixes in the dashboard, found by a browser audit of every view
  (axe-core, keyboard, contrast, reflow, text spacing and 200% text; results in
  `ROADMAP.md`):
  - focus can no longer be hidden behind the sticky nav when tabbing backwards
    (WCAG 2.4.11);
  - the Area picker's button now stays inside the filter bar at narrow widths and
    with large text;
  - the text follows the browser's font size setting.
  The About page's accessibility statement now lists the remaining gaps: two
  chart palettes below 3:1 in the light theme (each with labels and a table),
  and no screen reader test yet.

# uec.daily.sitrep 0.2.0

* Gold tables now have total G&A beds (open, void, occupied) for 2021-22, which
  has no Total G&A sheet: `build_gold_season()` derives them as adult plus
  paediatric. `pipeline_version()` is now `"2"`, so every cached season rebuilds.
* Design for the client-side dashboard (module 6), the UEC Daily SitRep Explorer,
  agreed from a reviewed mockup and recorded in `ROADMAP.md`: layout, visual style,
  light and dark themes, season comparison, area picker and stack.
* New dashboard scaffold in `inst/dashboard/` (Vite, React, TypeScript, hyparquet
  and Observable Plot): the app shell with Settings and theme popovers, the
  Overview for England, every region and every trust (headline figures, a
  season-comparison chart with legend toggles, keyboard crosshair and table,
  and small multiples), and the About view. Row types are generated from the
  gold data dictionary.
* The dashboard's definitions for core and escalation beds, void beds, and A&E
  closures and diverts now follow NHS England's guidance on the daily situation
  report web form, which the workbooks don't include. Each definition links to
  the guidance it follows, from the About page and the (i) toggletips.
* Dashboard tests now run in CI against a small synthetic gold fixture, built
  with the package's own gold writers, covering the app, its components and
  accessibility (axe-core). The pipeline workflow runs them on the real gold
  files before uploading, and CI checks that the generated row types match the
  data dictionary.
* The dashboard's About page has an "On this page" list of its sections, which
  stays in view beside the text on wide screens and scrolls smoothly to a section
  (unless reduced motion is set).
* New A&E view: closures shown prominently, with every closure in any season
  listed, and diverts charted by season and listed by trust and day.
* The Beds view now shows long stays of 7, 14 and 21 days or more side by side,
  and unoccupied paediatric beds closed for RSV beside all those closed.
* New `find_gold_issues()` and gold table `validation_issues` list the figures
  that fail a soft data-quality check, and the dashboard shows a warning box
  when it is showing one. `write_gold_shared()` gains a required `issues`
  argument, and `pipeline_version()` is now `"3"`.
* The dashboard's remaining views are built: Beds by bed type (G&A, adult,
  paediatric, critical care, paediatric intensive care and neonatal; occupancy,
  open, occupied, spare and void beds; core and escalation beds; long stays),
  Illness (flu, D&V or norovirus, and RSV), and Regions and trusts (a sortable
  table and small multiples, comparing the regions or the trusts in one region).
  The Overview adds spare beds and a same-week comparison across seasons, and
  About adds the footnotes, a validation summary and an accessibility statement.
* The Regions and trusts view adds a chart comparing the ticked regions or
  trusts on one set of axes for a chosen season, with a colour-blind-safe
  palette and a label on every line.
* The Beds view shows what makes up the open beds on the latest day (occupied,
  void and free; core, escalation and other), open and occupied beds on one
  chart with an option to start the axis at zero, and length of stay as nested
  bands. Two categorical palettes, validated for colour blindness in both
  themes, are added to the design tokens.
* In a chart's table and CSV download, a previous season's date on a day it has
  no figure is now that season's own date, not the current season's.

# uec.daily.sitrep 0.1.0

* Create new initial package structure.
* Pull helper functions from my previous NHS Flu dashboard.
* Add new test for `get_site_url()`.
* Add renv lockfile.
* `get_download_url()` now accepts a vector of years, and returns `NA` with a
  warning for any year whose page or Excel file is not available.
* New `download_sitrep_files()` downloads the workbook for each season to
  `uec_sitrep_<yyyy>-<yy>.xlsx`, via a temporary file so failures leave no
  partial download. `inst/_targets.R` gains season-branched acquisition targets.
* New bronze layer: `read_sitrep_sheet()`, `read_sitrep_footnotes()` and
  `read_sitrep_workbook()` read a workbook as long-format text cells (with the
  workbook metadata on every row) and a separate footnotes table. `inst/_targets.R`
  gains `bronze_cells` and `bronze_footnotes` targets.
* Bronze fixes: footnotes that follow the trust rows without a blank row (2021-22,
  2022-23) are now split off the cell table, and the 2023-24 "Neonatal critical
  care" sheet now gets its metadata. Each sheet is read once instead of three times.
* New silver layer: `tidy_sitrep_cells()` turns bronze cells into typed, long-format
  trust and England tables, with metric names from `inst/extdata/metric_lookup.csv`.
  `build_trust_dim()`, `tidy_sitrep_footnotes()` and `sitrep_periods()` build the
  trust dimension (with mergers from `inst/extdata/trust_mergers.csv`), footnotes
  and workbook periods. `validate_silver()` runs pointblank checks: hard failures
  stop the pipeline; soft ones warn and go into a report. `inst/_targets.R` gains
  the silver targets.
* Silver validation writes an HTML report for review: `interrogate_silver()` runs the
  checks, `write_validation_report()` writes a self-contained page (summary of every
  check, failed ones first, plus pointblank's report per table with CSV extracts of
  failing rows) and `check_validation()` warns or stops. `validate_silver()` gains
  `report_file`. The pipeline writes `pipeline-data/reports/silver_validation.html`
  before any hard failure stops it.
* New gold layer: `build_gold_season()` turns one season of silver data into
  dashboard-shaped tables (`beds_daily`, `illness_daily`, `ae_daily`, `region_daily`,
  `england_daily`, `trust_seasons` and `footnotes`). The data dictionary is
  `gold_dictionary()`, built from `inst/extdata/gold_tables.csv`,
  `inst/extdata/gold_schema.csv` and the new `topic` column of `metric_lookup.csv`.
  `write_gold_season()`, `write_gold_shared()`, `write_gold_validation()` and
  `write_gold_manifest()` write one Parquet file per table per season, the
  cross-season `trusts`, `dictionary` and `validation` tables, and `manifest.json`
  (with checksums and row counts); `read_gold()` reads them back.
  `interrogate_gold()` checks the files as written, and works with
  `write_validation_report()` and `check_validation()`. `inst/_targets.R` gains the gold
  targets, writing to `pipeline-data/gold/`.
* Validation objects now record their `stage` (`"silver"` or `"gold"`).
* New `run_pipeline()` runs the pipeline shipped in the package, the same way locally
  and in GitHub Actions. Its output directory, cache and rebuild request reach
  `inst/_targets.R` through `pipeline_settings()`.
* New `plan_gold_seasons()` reuses past seasons' published gold files as a cache. A
  season is reused only when it is frozen (older than the current season and past 30
  April of the following year), listed in the cached `manifest.json` with the current
  `pipeline_version`, and every file matches its checksum; otherwise it is built from
  source. If the cache can't be read, every season is built, with a warning. Reused
  seasons are never downloaded, and gold validation still runs on their files.
* `write_gold_manifest()` keeps a reused season's original `built_at`.
* New `available_seasons()` and `gold_manifest_seasons()` pipeline helpers.
* New GitHub Actions workflow `pipeline.yaml` runs the pipeline every Thursday from
  November to April (and on demand, with an optional `rebuild_all`), and uploads the
  gold files and validation reports as artifacts.
