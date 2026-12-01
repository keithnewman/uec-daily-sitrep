# uec.daily.sitrep 0.3.0

* The pipeline logs its progress (seasons planned, pages fetched, workbooks
  downloaded, rows in each layer, validation results and files written). Choose
  the level with the new `log_level` argument of `run_pipeline()`, the option
  `uec.daily.sitrep.log_level` or the environment variable `UEC_LOG_LEVEL`; see
  `pipeline_log_level()`. The manual pipeline workflow has a `log_level` input.
* `get_download_url()` retries failed requests, and treats a season as
  unpublished only when its page is missing (404 or 410) or has no workbook
  link. Any other failure, such as an empty response, is now an error, rather
  than a confusing one from rvest or a season silently left out.
* `download_sitrep_files()` retries failed downloads, rejects files that aren't
  Excel workbooks, and takes the workbook URLs in a new `url` argument, so the
  pipeline requests each NHS England page once less.
* The pipeline notices a new season on 1 December even with a persistent
  `targets` store.

# uec.daily.sitrep 0.2.1

* The dashboard and its data are now deployed to GitHub Pages, weekly and on
  every push to `main`, once the checks and data pipeline pass.
* Dashboard accessibility fixes: keyboard focus is no longer hidden behind the
  sticky nav, the Area picker fits narrow screens and large text, and text follows
  the browser's font size. The About page lists the remaining gaps.
* The dashboard's About page has an Acknowledgements section, and the README
  explains how to build one season to silver, run the pipeline and run the
  dashboard.

# uec.daily.sitrep 0.2.0

* New dashboard, the UEC Daily SitRep Explorer, with Overview, Beds, Illness,
  A&E, Regions and trusts, and About views, season comparisons, light and dark
  themes, and data-quality warnings.
* Gold tables now include total G&A beds for 2021-22, derived as adult plus
  paediatric.
* New `find_gold_issues()` and `validation_issues` table list the figures that
  fail a soft data-quality check. `write_gold_shared()` now requires an `issues`
  argument.
* `pipeline_version()` is now `"3"`, so every cached season rebuilds.
* Dashboard tests run in CI.

# uec.daily.sitrep 0.1.0

* Initial package.
* Download each season's workbook with `download_sitrep_files()`.
* Bronze, silver and gold data layers, validated with `pointblank` (with HTML
  reports) and exported as Parquet.
* `run_pipeline()` runs the whole pipeline, reusing past seasons' published files
  as a cache.
* A GitHub Actions workflow runs the pipeline weekly from November to April.
