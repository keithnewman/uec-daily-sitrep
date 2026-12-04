# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`uec.daily.sitrep` is an R package with three intended parts:

1. **Acquisition:** download each winter season's NHS England UEC Daily SitRep Excel workbook (2021-22 onwards).
2. **Processing:** a `targets` pipeline with bronze → silver → gold (medallion) layers, validated with `pointblank`. It exports gold tables as Parquet, and runs on a schedule in GitHub Actions.
3. **Dashboard:** a fully client-side React dashboard in `inst/dashboard/`, deployed to GitHub Pages together with the Parquet files.

The point of the project is to show what can be done with only free, open-source tools and static hosting. Do not introduce anything that needs a server, a database, a paid service or user accounts. The data is public, under the Open Government Licence; no auth is needed.

Current state: modules 0–5 are done (acquisition, bronze, silver and gold layers with Parquet export to `pipeline-data/gold/`, wired into `inst/_targets.R`, run by `run_pipeline()` and weekly by `.github/workflows/pipeline.yaml`); modules 6 (dashboard scaffold) and 7 (dashboard views) are built; module 8 is done: `pipeline.yaml` runs check (R CMD check, plus the dashboard CI when its code changed) → pipeline → build and deploy to GitHub Pages, on the schedule and on every push to `main`. Module 9 (hardening) is done (0.5.0): a published data dictionary page, lint and browser axe checks in the front-end CI, one-day glitch soft checks, and an issue opened when a run fails. What is still open is listed at the end of its `ROADMAP.md` section. The dashboard design was agreed in 0.2.0 from a reviewed mockup and is recorded in the Module 6 and 7 sections of `ROADMAP.md` (site name: UEC Daily SitRep Explorer). The gold schema is the data dictionary: `inst/extdata/gold_tables.csv`, `gold_schema.csv` and the `topic` column of `metric_lookup.csv`. Change those, not code, to add or move columns, and bump `pipeline_version()` when gold output changes. `ROADMAP.md` holds the module-by-module plan and the observed workbook layout. Read it before starting pipeline or dashboard work, and update it when a module's design changes.

## Commands

The project uses renv. `.Rprofile` sources `renv/activate.R`, so on first use run `renv::restore()`. `renv/settings.json` has `snapshot.type: explicit`, so a new dependency must go in `DESCRIPTION` before `renv::snapshot()` will record it. `snapshot.dev: true` records Suggests too (the test packages R CMD check needs), so there is one lockfile for pipeline and checks. CI restores from `renv.lock`, so anything missing there fails in Actions.

```r
devtools::load_all()                      # load the package for interactive work
devtools::test()                          # run all tests
devtools::test(filter = "get_year_end")   # run one test file (filter matches file name)
devtools::document()                      # regenerate man/ and NAMESPACE from roxygen
devtools::check()                         # full R CMD check (what CI runs)
lintr::lint_package()                     # lint (.lintr: line length 100)
```

From a shell, `Rscript -e 'devtools::test()'` works the same way. Roxygen uses markdown. Edit the `#'` comments, never `NAMESPACE` or `man/` directly.

The dashboard (`inst/dashboard/`) uses Node 22 (`.nvmrc`; on this machine via nvm in `~/.nvm`, so run `. ~/.nvm/nvm.sh && nvm use` first; the system Node is 18 and has no npm). Install dependencies with `npm ci`; add new ones with `npm install --before=<date two weeks ago> --save-exact`.

```sh
npm run data          # copy pipeline-data/gold/ into public/data/ (run the pipeline first)
npm run dev           # local dev server
npm run gen:types     # regenerate src/data/schema.gen.ts from inst/extdata/*.csv
npm run typecheck     # tsc
npm run lint          # ESLint: typescript-eslint (type-checked), React Hooks, jsx-a11y
npm test              # vitest: unit, component and app + axe-core tests (see Testing notes)
npm run test:e2e      # Playwright: axe-core (with contrast) and 320 px reflow in Chromium on a fixture build
                      #   (first time: npx playwright install chromium)
npm run fixture       # regenerate the synthetic gold fixture in test-fixtures/gold/ (needs R)
VITE_BASE=/uec-daily-sitrep/ npm run build   # static dist/ for GitHub Pages
```

After changing package code the pipeline uses, reinstall (`R CMD INSTALL .`); `targets` doesn't track package internals, so invalidate the affected targets (e.g. `targets::tar_invalidate(starts_with("gold"))`) before `run_pipeline()`.

## Source workbook layout (drives all parsing)

This was checked against the 2024-25 and 2025-26 files in `inst/extdata/`, and against 2021-22 to 2025-26 in the git-ignored `pipeline-data/raw/` (the tests that use those skip when it is empty). `ROADMAP.md` lists the per-season differences.

- There are 15 sheets per workbook (13 in 2021-22 and 2022-23, 17 from 2026-27, which also dropped the void-bed columns, renamed some labels and put a column counter beside the table on two sheets; see `ROADMAP.md`). Handle format changes with general rules (labels matched ignoring case, a lookup row per wording, cells outside the table dropped), not per-season branches. (Row numbers below count from the first non-blank row, as `readxl` does by default. The sheet's first Excel row is blank, so add 1 for the Excel row numbers that the bronze `row` column uses.) Rows 1–10 are metadata ("Period:", "Published:" and so on). Row 14 holds the Region / Code / Name headers. Two England aggregate rows come first, then trusts, then footnotes (sometimes under a "Notes:" row with no blank row before it). Find the header row and the Region/Code/Name columns by label, not by position. Missing values are `-`.
- Dates are Excel serial numbers. Single-metric sheets (A&E Closures/Diverts) have one column per day. The other sheets have repeating 2–3 column blocks per day: the date is in row 13 above the first column only, and the metric label is in row 14.
- **The row 11 variable codes are wrong on several sheets** (e.g. the Flu and RSV sheets say `Beds_Closed_Noro`). Derive metric names from sheet name + row 14 label instead, via `inst/extdata/metric_lookup.csv`.
- The footnotes describe trust mergers and data-quality incidents. Trust codes and names change between seasons; mergers are kept by hand in `inst/extdata/trust_mergers.csv`.
- A season's workbook starts in late November (e.g. 24 Nov 2025), before the 1 December boundary used by `get_year_end()`. Assign the season from the source file, not from the observation date.
- Each sample workbook is about 2.5 MB. Use them as offline test fixtures rather than adding more.

## Architecture

- `get_year_end()`: season logic. A season runs 1 Dec – 30 Nov and is identified by the year it ends (`2025-26` → `2026`). Everything is keyed by `year_end`.
- `get_site_url()` (internal) turns `year_end` into the NHS statistics page address. `get_download_url()` scrapes that page with rvest for links matching `UEC-Daily-SitRep.*\.xlsx$`. NHS file names vary between years; that regex is the fragile point.
- **The NHS statistics pages are blocked from GitHub-hosted runners**: CloudFront/AWS WAF answers with HTTP 202, an empty body and `x-amzn-waf-action: challenge` (tested 2026-12-01). The `.xlsx` files under `wp-content/uploads/` are not blocked. The WordPress REST API (`/statistics/wp-json/wp/v2/media`) is not blocked either, and the user considers it acceptable to use. `get_download_url()` tries, in order: the stored link in `inst/extdata/workbook_urls.csv` (finished seasons; the current season only if pinned), the API (files uploaded in the season's 1 Nov–1 Nov window, newest first, 20 per request, up to 200, first name matching `UEC-Daily-SitRep.*\.xlsx$`; the API's `search` misses recent files and recent workbooks aren't attached to their page, so neither is used), then the page. If all fail it aborts (class `uec_workbook_not_found`), except that the current season is skipped with a warning when shown to be unpublished. Keep requests to the API small. Don't try to get past the page challenge (e.g. by faking a browser).
- `inst/_targets.R` loads the *installed* package via `tar_option_set(packages = "uec.daily.sitrep")`, so it can only call exported functions; reinstall after code changes before running it. `run_pipeline()` runs it with `tar_make(script = system.file("_targets.R", ...))`, passing settings through the `UEC_DATA_DIR`, `UEC_CACHE`, `UEC_REBUILD_ALL` and `UEC_LOG_LEVEL` environment variables (read back by `pipeline_settings()` and `pipeline_log_level()`).
- Logging: `R/logging.R` has internal `log_debug()`, `log_info()`, `log_success()`, `log_warn()` and `log_error()` (cli-formatted, interpolated like `cli::cli_text()`). They report progress only; problems still raise `cli_warn()` / `cli_abort()` conditions, which `targets` records. Tests run with logging off (`tests/testthat/setup.R`), but messages are formatted anyway, so a broken one fails a test.
- Web requests to NHS England go through `R/http.R`. httr2 (`perform_get()`, used by `http_get()` and `download_file()`) retries network failures and transient statuses (`is_transient_status()`); `with_retries()` retries only a usable-looking answer that isn't (a 200 with no HTML/JSON, a download that isn't a zip). A bot challenge is never retried; `fetch()` aborts with class `uec_fetch_error`. In tests, mock `http_get()`, `download_file()` and `pause()`; `test-http.R` tests httr2's retries end to end against a local webfakes server (`http_test_app()` in `tests/testthat/helper-http.R`).
- Past seasons are restored from the previously published gold files by `plan_gold_seasons()` (`R/gold_cache.R`), because every Actions run starts with an empty `targets` store. A past season is frozen (reusable) 21 days after its `period_end`, because NHS England only revises figures for 14 days. Silver covers only the seasons built in a run; gold validation covers every season. Every season must build correctly with no cache.
- Keep pipeline logic in package functions under `R/`, so it is unit-testable. `_targets.R` should only wire targets together.
- Soft checks warn only and never change figures. They run in silver validation; `find_gold_issues()` repeats the occupied-over-open and trust-sum checks on gold and writes `validation_issues.parquet` for the dashboard's warning boxes. The one-day glitch checks (`R/one_day_glitches.R`, documented under "One-day glitches" in `?validate_silver`) are deliberately left out of `find_gold_issues()` for now, so they appear only in the validation reports. Their thresholds were tuned against every real season; re-check the flag count on the real data before changing one.
- When a run on `main` fails, the `alert` job in `pipeline.yaml` opens or comments on an issue labelled `pipeline-failure`, using `pipeline_failure_report()`, which names the likely cause from the stage of the failed target. Keep its target-to-stage list (`failure_stages()` in `R/failure_report.R`) in step with `inst/_targets.R`.

## Dashboard and deployment constraints

- GitHub Pages cannot fetch Actions artifacts at runtime, and release assets lack CORS headers. The Parquet files must be copied into the dashboard build and deployed with it in the Pages artifact.
- The dashboard source lives inside the R package (`inst/dashboard/`). Its `node_modules/`, `dist/` and generated data must be listed in `.Rbuildignore` (and `.gitignore`), or `R CMD check` breaks.
- **WCAG 2.2 AA compliance is a requirement for all dashboard work.** Every chart needs a text summary and a table alternative, and must not rely on colour alone. Use native or accessible headless form controls, with targets of at least 24×24 px. Announce filter results in a live region. The layout must reflow at 320 px. See the accessibility section of `ROADMAP.md` for the full list, and check new UI against it. `npm run lint` (jsx-a11y) and `npm run test:e2e` (axe-core in a browser) must pass; a jsx-a11y rule may be disabled on a line only with a comment saying why the pattern is accessible.
- The planned stack is Vite + React + TypeScript, with hyparquet for reading Parquet and Observable Plot for charts; see `ROADMAP.md` module 6. The user is new to React, so explain React-specific patterns when introducing them.
- The project is not affiliated with NHS England. The visual style borrows from the NHS palette (see "Visual style" in `ROADMAP.md` module 6) but must not imitate it: no NHS logo or wordmark, no solid NHS-blue header bar, no "NHS" in the site name, and an "Unofficial" disclaimer in the header.

## Testing notes

- testthat edition 3. `test-get_download_url.R` makes no requests to the NHS website, to keep load on it down. `http_get()` is mocked to return saved copies of the NHS pages in `tests/testthat/fixtures/` (2021-22 and 2024-25) and fake WordPress API answers. If the NHS page layout or file names change, these tests will not notice. Re-download the fixtures by hand (a couple of requests, not on every run).
- Internal functions such as `get_site_url()` are tested directly; testthat loads the package namespace.
- The browser checks (`inst/dashboard/e2e/`) build the site with the synthetic fixture into `dist-e2e/` and serve it under `/uec-daily-sitrep/`. Add a page state to `PAGES` in `e2e/a11y.spec.ts` when a view gains a state worth checking.
- Dashboard app tests (`App.fixture.test.tsx`) render the whole app against a small synthetic gold directory, `inst/dashboard/test-fixtures/gold/`, written by `test-fixtures/make-gold.R` through the real gold builders and writers, so they run in CI. `src/fixture.test.ts` fails when the fixture no longer matches the gold schema: after a change to the data dictionary CSVs, run `npm run gen:types` and `npm run fixture`. `App.test.tsx` repeats the key checks on the real `pipeline-data/gold/`; it skips when that is empty, except in `pipeline.yaml`, which sets `REQUIRE_GOLD` and runs the dashboard tests before uploading gold. Shared helpers are in `src/test/`.

## Conventions

- Long URLs stay on one line with `#nolint: line_length_linter`.
- Errors and warnings use `cli::cli_abort()` / `cli::cli_warn()`. Pick cli inline markup by meaning: `{.var}` for argument or variable names, `{.val}` for values, `{.fn}` for functions, `{.file}` / `{.path}` for files, `{.url}` for URLs, `{.pkg}` for packages, `{.code}` for code. See <https://cli.r-lib.org/reference/inline-markup.html> for the full list.
- CI (`.github/workflows/R-CMD-check.yaml`) runs R CMD check on macOS, Windows and Ubuntu, across R devel/release/oldrel-1. On pull requests it and `dashboard-test.yaml` run by themselves; on `main` `pipeline.yaml` calls them (`workflow_call`) as the first stage, and only deploys if they pass. Keep the dashboard path list in `dashboard-test.yaml` and the `changes` job of `pipeline.yaml` in step.
- `lint.yaml` runs `lintr::lint_package()` on pull requests and pushes to `main`, and fails on any lint. It runs by itself, not as a stage of `pipeline.yaml`. It installs only lintr (pinned; raise the pin on purpose), which works because `.lintr` turns off `object_usage_linter`: that linter can't see variables used in cli `{...}` strings, and R CMD check already reports undefined globals. Use `# nolint: <linter>.` on a line only when the code is right as written.
- Add a `NEWS.md` entry for user-visible changes.
