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
