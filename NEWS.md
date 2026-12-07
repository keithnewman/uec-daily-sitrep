# uec.daily.sitrep (development version)

* Dashboard summaries no longer call the season's highest figure its peak,
  which can only be judged once a season is over (some seasons have two).
  They say "The highest figure so far this season was …", or "That is the
  highest so far this season" when the latest figure is the highest. The
  Regions table's column is now "Highest so far" (#13).
* Year-earlier figures and text in the dashboard always compare the same day
  of the week, whatever the chart alignment setting, because daily figures
  have a weekly pattern. The day used is the one nearest the same date a year
  earlier (364 days back, so 1 or 2 days later in the calendar). This applies
  to the chart summaries, the headline figures, the Regions table and the
  same-week table. Chart summaries now open with the day of the week, for
  example "On Sunday, 29 Nov 2026, …". The Overview's dates are labelled with
  their ISO week (Monday to Sunday), for reference only (#12).
* The dashboard's About page has a new section, "Comparing with earlier
  seasons", explaining why year-earlier comparisons use the same day of the
  week and what the ISO week numbers mean. The year-earlier notes on the
  Overview, the Regions table and the same-week table link to it.
* Dashboard charts now line previous seasons up by day of the week by
  default, so a Monday sits above a Monday. `align=0` in the address, or
  unticking the setting, lines them up by calendar date; old links with
  `align=1` still work (#12).

# uec.daily.sitrep 0.5.0

* New soft data-quality checks for one-day glitches: a trust's figure that
  drops to zero, or jumps up or down, for a single day while the days either
  side agree (for example 0 patients staying 7 days or more between about 500
  either side). They warn in silver validation and are listed in the
  validation report and the published validation summary. Figures are never
  changed, and the dashboard doesn't show warnings for them for now. The rule
  is described under "One-day glitches" in `?validate_silver`.
  `pipeline_version()` is now 5, so every season is rebuilt once.
* The gold layer also writes `tables.parquet`, the name, layout and
  description of each table, so the published data dictionary
  (`dictionary.parquet` and `tables.parquet`) covers tables as well as
  columns.
* The dashboard has a new "Data files and dictionary" page (`dictionary/`),
  built from the published dictionary. For each table it gives the
  description, a download link for every Parquet file, and the type, key and
  description of every column. The dictionary can be downloaded as CSV.
* New `pipeline_failure_report()` explains a failed run from its `targets`
  store: which stage failed and what that most likely means, such as a change
  to the workbook layout. When a run on `main` fails, the pipeline workflow
  opens a GitHub issue (label `pipeline-failure`) with this summary, and closes
  it when a later run deploys.
* The dashboard's CI now also runs ESLint (with the jsx-a11y accessibility
  rules) and checks every view in a real browser with axe-core, in both
  themes and including colour contrast, plus reflow at 320 px. Any violation
  fails the build.
* A new `lint.yaml` workflow runs lintr on the R code for every pull request
  and push to `main`, and fails on any lint. `object_usage_linter` is turned
  off in `.lintr`, because it can't see variables used in cli messages.
* Dashboard fixes found by the new lint rules: a chart now redraws if its
  zero baseline setting changes, and loading state is no longer reset inside
  effects.

# uec.daily.sitrep 0.4.1

* Each dashboard view now has its own path, with the other settings in the
  query string after it: `beds/?place=RH8&beds=cc` instead of
  `?view=beds&place=RH8&beds=cc`. The Overview stays at the site root. The
  build writes a copy of `index.html` for each view, so GitHub Pages serves
  these paths directly. Old `?view=` links still work, and are rewritten in the
  new form when they open.

# uec.daily.sitrep 0.4.0

* The 2026-27 workbooks are read alongside the earlier ones. Their layout
  changed: two new sheets, no void-bed columns on the G&A sheets, renamed
  labels, and a column counter beside the table on some sheets. Silver now
  matches metric labels ignoring case, `metric_lookup.csv` can list several
  wordings of a metric, and cells outside both the table's columns and its
  rows are dropped (a stray value inside either is still an error).
* New metrics: `covid_beds_occupied` (beds occupied by confirmed COVID-19
  patients, in `illness_daily`) and `staff_absences` (staff absent through
  sickness or self-isolation, in a new `staff_daily` table, topic `staff`),
  both published from 2026-27. Both are summed in `region_daily` and published
  in `england_daily`.
* The dashboard's Illness view shows beds occupied by COVID-19, and a new Staff
  view shows staff absences. Void-bed charts note that NHS England published
  them from 2022-23 to 2025-26 only.
* On screens narrower than 52em (832px at the default text size), the
  dashboard's view links collapse behind a Menu button, so the sticky nav stays
  one row high.
* The dashboard's data-quality warning box is now collapsed by default, showing
  one summary line (with the number of figures that failed a check); open it to
  see the full list.
* `pipeline_version()` is now `"4"`, so every cached season rebuilds.
* Web requests (pages, the WordPress API, workbooks and the gold cache) are
  retried by httr2: network failures and transient statuses (408, 429, 500,
  502, 503, 504) up to three tries, waiting 5s then 10s. Other statuses, such
  as 403, are no longer retried. A response that arrives but can't be used (an
  empty page, or a download that isn't a workbook) is still retried as before.
  Downloads now use httr2 rather than `download.file()`, with a 10-minute
  timeout.

# uec.daily.sitrep 0.3.1

* NHS England's statistics pages answer requests from GitHub Actions with a
  bot-protection challenge (HTTP 202), so the pipeline couldn't find any
  workbook there. `get_download_url()` now looks for each season's link in
  this order: the stored link in `inst/extdata/workbook_urls.csv` (see
  `stored_workbook_urls()`), the statistics site's WordPress API (newest
  uploads in the season's window, which the runners can reach), then the
  season's page. If all fail, it is an error that names what each step
  found, so the pipeline stops rather than leaving a season out. Only the
  current season is skipped, with a warning, before its first workbook is
  published. It has a new `current` argument.
* Web requests use httr2 (now a dependency). A failed request is retried
  twice; a bot-protection challenge isn't retried.
* `available_seasons()` takes the workbook URLs in a new `url` argument, so the
  pipeline looks each season up once per run.
* A past season is now reused from the cache three weeks after the end of its
  data (NHS England only revises figures for 14 days), instead of from the
  following 30 April.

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
