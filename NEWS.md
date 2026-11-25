# uec.daily.sitrep v0.0.0.9000

* Create new initial package structure.
* Pull helper functions from my previous NHS Flu dashboard.
* Add new test for `get_site_url()`.
* Add renv lockfile.
* `get_download_url()` now accepts a vector of years, and returns `NA` with a
  warning for any year whose page or Excel file is not available.