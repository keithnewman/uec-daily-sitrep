# uec.daily.sitrep

<!-- badges: start -->
[![Pipeline](https://github.com/keithnewman/uec-daily-sitrep/actions/workflows/pipeline.yaml/badge.svg)](https://github.com/keithnewman/uec-daily-sitrep/actions/workflows/pipeline.yaml)
<!-- badges: end -->

An open-source pipeline and public dashboard for NHS England's **Urgent and Emergency Care (UEC) Daily Situation Reports**: winter hospital bed availability and occupancy, including beds occupied by patients with flu, norovirus/diarrhoea and vomiting, and RSV, for every acute trust in England.

> **Status:** in development. The data pipeline and the dashboard (UEC Daily SitRep Explorer) are built;

> [!NOTE]
> This is an independent project. It is not produced, endorsed or checked by NHS England.

## Why

Every winter, NHS England publishes daily UEC SitRep figures as an Excel workbook, updated weekly, on its [statistics website](https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/).

This project extracts the content into tidy, validated data and an interactive dashboard, **using only free, open-source tools and static hosting**:

- data processing runs on a schedule in **GitHub Actions**, not on a server;
- the dashboard runs **entirely in the browser** and is hosted on **GitHub Pages**;
- no licensed server products, databases or user accounts are needed.

It follows on from the [flu.dashboard](https://github.com/jumpingrivers/flu.dashboard) project, which showed a similar dashboard on Posit Connect, but only for beds occupied by confirmed cases of Flu. This version shows the same kind of result for more illnesses can be achieved with free static hosting alone.

## How it works

```
NHS England website ──► GitHub Actions (weekly, during winter)
                          │
                          ├─ 1. Download each season's workbook (2021-22 onwards)
                          ├─ 2. {targets} pipeline, medallion-style:
                          │       bronze  raw cells, as published
                          │       silver  tidy, typed, validated with {pointblank}
                          │       gold    dashboard-ready summaries
                          └─ 3. Export gold tables as Parquet
                                   │
                                   ▼
                      React dashboard (inst/dashboard/), built and
                      deployed to GitHub Pages with the Parquet files
```

The dashboard has views for beds, illness, A&E, and NHS regions and trusts, and compares winter seasons. Its Data page lists every Parquet file it uses, with a data dictionary describing each column, so the data can be downloaded and reused. In the spirit of meeting the requirements that a public body like NHS England has to meet, it is being built to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA where possible, although this won't be formally audited.

## Installation

```r
# install.packages("pak")
pak::pak("keithnewman/uec-daily-sitrep")
```

## Usage

### Pull and clean one season

A season runs from 1 December to 30 November and is identified by the year it ends in, so `2026` is 2025-26. This downloads that season's workbook, reads it (bronze) and tidies it (silver):

```r
library(uec.daily.sitrep)

silver <- 2026 |>
  download_sitrep_files(dest = "pipeline-data/raw") |>
  read_sitrep_workbook(year_end = 2026) |> # bronze: cells and footnotes, as published
  getElement("cells") |>
  tidy_sitrep_cells()                      # silver: typed, long-format tables

silver$trust    # one row per trust, day and metric
silver$england  # the England aggregate rows
```

The silver tables are not validated at this point; the pipeline does that with `validate_silver()`.

### Run the pipeline

The pipeline downloads, processes and validates every season from 2021-22, writing Parquet files to `pipeline-data/gold/` and validation reports to `pipeline-data/reports/`, under the working directory.

```r
library(uec.daily.sitrep)

run_pipeline()

# Or reuse the published files for past seasons, so only recent ones are rebuilt
run_pipeline(cache = "https://keithnewman.github.io/uec-daily-sitrep/data")

# Rebuild every season from source, e.g. after NHS England republishes one
run_pipeline(rebuild_all = TRUE)

# Log every step, including each web request
run_pipeline(log_level = "debug")
```

The pipeline logs its progress at five levels: `debug`, `info` (the default), `success`, `warn` and `error`. `off` turns logging off. Set the level with `run_pipeline(log_level = )`, the option `uec.daily.sitrep.log_level` or the environment variable `UEC_LOG_LEVEL`. In GitHub Actions, choose it when starting the pipeline workflow by hand; a re-run with debug logging turned on also logs at `debug`.

### How the pipeline finds each workbook

Past seasons whose data can no longer change (three weeks after the end of their data, since NHS England only revises figures for 14 days) are reused from the published gold files. Every other season's workbook link is looked for in this order:

1. The stored link in [`inst/extdata/workbook_urls.csv`](inst/extdata/workbook_urls.csv). No request is made.
2. NHS England's WordPress API, which lists the files uploaded to the statistics site.
3. The season's page. NHS England's site answers requests for its pages from GitHub Actions with a bot-protection challenge, so this step only works from other machines.

If none of them finds the workbook, the pipeline fails with a message saying what each step found, and nothing is deployed. The exception is the current season before its first workbook is published, which is skipped with a warning.

### When a run fails

A failed run leaves the last good deployment in place. When a run on `main` fails at the pipeline or deploy stage, or a scheduled run fails at any stage, the workflow opens a GitHub issue labelled `pipeline-failure`. It says which stage failed and what that most likely means, for example that NHS England has changed the workbook layout, with the error messages (from `pipeline_failure_report()`). Later failures add a comment to the open issue, and the next run that deploys closes it. The `validation-reports` artifact of each run has the full validation reports.

Keep `workbook_urls.csv` up to date by adding a row (`season`, `year_end`, `url`, `checked`) for each season once it has finished. Leave the current season out, so that each week's new workbook is found; add a row for it only to pin it to a particular file. Reinstall the package after editing the file.

`run_pipeline()` runs the installed package's pipeline, so reinstall the package (`devtools::install()`) after changing its code.

### Run the dashboard

The dashboard is run from a clone of this repository, not from the installed R package. It needs Node 22 and npm. First run the pipeline from the repository root, as above, then in a shell:

```sh
cd inst/dashboard
npm ci          # first time only: install dependencies
npm run data    # copy pipeline-data/gold/ into the dashboard
npm run dev     # then open the address shown, usually http://localhost:5173
```

### Other helpers

```r
# Which season is a date in?
get_year_end(as.Date("2025-12-15"))
#> [1] 2026

# Find the Excel file for the 2024-25 season
get_download_url(2025)
```

## Development

This project uses [renv](https://rstudio.github.io/renv/). After cloning, open the project in R and run:

```r
renv::restore()
devtools::test()
devtools::check()
lintr::lint_package()
```

Two sample workbooks (2024-25 and 2025-26) are included in `inst/extdata/` for offline development and testing.

### Dashboard

The dashboard lives in `inst/dashboard/` and is built with Vite, React and TypeScript. It needs Node 22 (see `inst/dashboard/.nvmrc`; with [nvm](https://github.com/nvm-sh/nvm), run `nvm use` in that folder) and npm. Run all of these commands from `inst/dashboard/`:

```sh
cd inst/dashboard
nvm use                      # or install Node 22 another way
npm ci                       # first time only: install dependencies from package-lock.json
npm run data                 # copy pipeline-data/gold/ into public/data/ (run the pipeline first)
npm run dev                  # development server, usually at http://localhost:5173
```

`npm run dev` reloads the page as you edit files in `src/`. To check the production build locally:

```sh
VITE_BASE=/uec-daily-sitrep/ npm run build     # static site in dist/, for GitHub Pages
VITE_BASE=/uec-daily-sitrep/ npm run preview   # serves dist/ at http://localhost:4173/uec-daily-sitrep/
```

Use the same `VITE_BASE` for `build` and `preview`. A build made for `/uec-daily-sitrep/` loads its scripts and styles from that path, so previewing it at `/` shows a blank page.

Other useful commands:

| Command | What it does |
|---|---|
| `npm run gen:types` | Regenerate `src/data/schema.gen.ts` from `inst/extdata/*.csv` |
| `npm run typecheck` | Run `tsc` without emitting files |
| `npm run lint` | Run ESLint, with the TypeScript, React Hooks and jsx-a11y (accessibility) rules |
| `npm test` | Run vitest: unit tests, component tests such as the area picker's keyboard and focus behaviour, and app and axe-core accessibility tests |
| `npm run test:e2e` | Build the site with the synthetic test data and check every view in Chromium with Playwright: axe-core in both themes (including colour contrast) and reflow at 320 px. Run `npx playwright install chromium` once first |
| `npm run fixture` | Regenerate the synthetic test data in `test-fixtures/gold/` (needs R). Do this, after `npm run gen:types`, when the data dictionary CSVs change |

To run a single test file, or re-run on every save while you work:

```sh
npx vitest run src/components/AreaPicker.test.tsx   # one file
npx vitest                                          # watch mode
```

GitHub Actions runs the type check, lint, these tests and the browser checks on every push or pull request that touches the dashboard code (`.github/workflows/dashboard-test.yaml`, called by `pipeline.yaml` on `main`). Any accessibility violation axe-core finds fails the run.

The tests run in jsdom, which has no layout. The app and axe-core tests run on the synthetic data in `test-fixtures/gold/`. Some are repeated on the real files, and skip when `pipeline-data/gold/` is empty. The area picker tests guard the causes of three browser bugs: a React dev-mode crash that froze the input, the list closing when the page scrolled on focus, and the arrow keys not scrolling the list. They can't prove the list scrolls in a real browser, so after changing `AreaPicker.tsx`, `src/dev-fixes.ts` or the `.combo-*` CSS, try the picker by hand with `npm run dev`. Tab into it on a short window, then press the down arrow past the end of the visible list.

`npm run data` needs `pipeline-data/gold/`, which the R pipeline creates. Re-run it after each pipeline run, because `public/data/` is a copy. Add new npm packages with `npm install --save-exact --before=<date two weeks ago> <package>`, which keeps versions pinned and avoids very recent releases.

## Data source and licence

The data is published by NHS England under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) (see NHS England's [terms and conditions](https://www.england.nhs.uk/terms-and-conditions/)). It contains public sector information licensed under the Open Government Licence v3.0.

The code in this repository is licensed under GPL (>= 3); see [LICENSE.md](LICENSE.md).

## Acknowledgements

My thanks to Andy McCann and the DS Team within NUCT at NHS ML who created the original inspiration for this app with their ['flu-tracker' Shiny application](https://nhsml-nuct.shinyapps.io/NationalFlu/) ([source code](https://github.com/MLCSU/NationalFlu)).
