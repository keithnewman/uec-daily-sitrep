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
