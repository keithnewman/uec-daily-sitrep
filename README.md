# uec.daily.sitrep

<!-- badges: start -->
[![R-CMD-check](https://github.com/keithnewman/uec-daily-sitrep/actions/workflows/R-CMD-check.yaml/badge.svg)](https://github.com/keithnewman/uec-daily-sitrep/actions/workflows/R-CMD-check.yaml)
<!-- badges: end -->

An open-source pipeline and public dashboard for NHS England's **Urgent and Emergency Care (UEC) Daily Situation Reports**: winter hospital bed availability and occupancy, including beds occupied by patients with flu, norovirus/diarrhoea and vomiting, and RSV, for every acute trust in England.

> **Status:** early development. The data pipeline works and runs weekly in GitHub Actions; the dashboard is being built. See [ROADMAP.md](ROADMAP.md).

## Why

Every winter, NHS England publishes daily UEC SitRep figures as an Excel workbook, updated weekly, on its [statistics website](https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/). The workbooks are hard to explore as published: wide sheets, one column per day, a separate file per season.

This project turns them into tidy, validated data and an interactive dashboard, **using only free, open-source tools and static hosting**:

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

In the dashboard you can filter by illness, bed type, NHS region and trust. In the spirit of meeting the requirements that a public body like NHS England has to meet, it is being built to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA.

## Installation

```r
# install.packages("pak")
pak::pak("keithnewman/uec-daily-sitrep")
```

## Usage

```r
library(uec.daily.sitrep)

# Which season is a date in? Seasons run 1 December – 30 November and are
# identified by the year they end in.
get_year_end(as.Date("2025-12-15"))
#> [1] 2026

# Find the Excel file for the 2024-25 season
get_download_url(2025)

# Run the whole pipeline: download, process and validate every season, writing
# Parquet files to pipeline-data/gold/ and validation reports to
# pipeline-data/reports/.
run_pipeline()

# Reuse the published files for past seasons, so only recent ones are rebuilt.
run_pipeline(cache = "https://keithnewman.github.io/uec-daily-sitrep/data")
```

`run_pipeline()` runs the installed package's pipeline, so reinstall the package (`devtools::install()`) after changing its code.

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

The dashboard lives in `inst/dashboard/` and is built with Vite, React and TypeScript. It needs Node 22 (see `.nvmrc`) and npm. Run all of these commands from `inst/dashboard/`:

```sh
cd inst/dashboard
. ~/.nvm/nvm.sh && nvm use   # or install Node 22 another way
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
| `npm test` | Run vitest: unit tests, component tests such as the area picker's keyboard and focus behaviour, and app and axe-core accessibility tests on the real gold files |

To run a single test file, or re-run on every save while you work:

```sh
npx vitest run src/components/AreaPicker.test.tsx   # one file
npx vitest                                          # watch mode
```

GitHub Actions runs the type check and these tests on every push or pull request that touches `inst/dashboard/` (`.github/workflows/dashboard-test.yaml`). There is no pipeline output in CI, so only the tests that don't need it run there.

The tests run in jsdom, which has no layout. The app and axe-core tests skip themselves when `pipeline-data/gold/` is empty. The area picker tests don't need it. They guard the causes of three browser bugs: a React dev-mode crash that froze the input, the list closing when the page scrolled on focus, and the arrow keys not scrolling the list. They can't prove the list scrolls in a real browser, so after changing `AreaPicker.tsx`, `src/dev-fixes.ts` or the `.combo-*` CSS, try the picker by hand with `npm run dev`. Tab into it on a short window, then press the down arrow past the end of the visible list.

`npm run data` needs `pipeline-data/gold/`, which the R pipeline creates. Re-run it after each pipeline run, because `public/data/` is a copy. Add new npm packages with `npm install --save-exact --before=<date two weeks ago> <package>`, which keeps versions pinned and avoids very recent releases.

## Data source and licence

The data is published by NHS England under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) (see NHS England's [terms and conditions](https://www.england.nhs.uk/terms-and-conditions/)). It contains public sector information licensed under the Open Government Licence v3.0.

The code in this repository is licensed under GPL (>= 3); see [LICENSE.md](LICENSE.md).

## Acknowledgements

My thanks to Andy McCann and the DS Team within NUCT at NHS ML who created the original inspiration for this app with their ['flu-tracker Shiny application](https://nhsml-nuct.shinyapps.io/NationalFlu/) ([source code](https://github.com/MLCSU/NationalFlu)).
