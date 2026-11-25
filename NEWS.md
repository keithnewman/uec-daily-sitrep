# uec.daily.sitrep v0.1.0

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
