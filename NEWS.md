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
