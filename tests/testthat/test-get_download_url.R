# These tests make no requests to the NHS website. The season pages are saved copies in
# fixtures/ (refresh them by hand if the page layout changes), and the WordPress API is faked.

page_2021_22 <- "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2021-22/" #nolint: line_length_linter
page_2024_25 <- "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2024-25/" #nolint: line_length_linter

# An API file record, as the media endpoint returns it with _fields=date,source_url.
api_file <- function(name, date = "2026-12-03T08:51:16") {
  list(date = date,
       source_url = paste0("https://www.england.nhs.uk/statistics/wp-content/uploads/", name))
}

json_response <- function(x) {
  http_response(200L, as.character(jsonlite::toJSON(x, auto_unbox = TRUE)))
}

blocked_response <- function() {
  r <- http_response(202L)
  r$headers <- list(`x-amzn-waf-action` = "challenge")
  r
}

# Fakes the network: `api` gives the files on each page of the API's answer (a list of pages;
# later pages are past the end, which WordPress answers with 400) or a response to return;
# `pages` maps season page URLs to fixture files, or to a response; other pages are 404.
# Requests are recorded in `log`, an environment.
local_nhs <- function(api = list(list()), pages = list(), log = NULL, env = parent.frame()) {
  testthat::local_mocked_bindings(
    http_get = function(url, query = list(), ...) {
      if (!is.null(log)) log$requests <- c(log$requests, list(list(url = url, query = query)))
      if (url == wp_media_url()) {
        if (!is.null(api$status_code)) return(api)
        page <- query$page %||% 1L
        if (page > length(api)) return(http_response(400L, "{}"))
        return(json_response(api[[page]]))
      }
      target <- pages[[url]]
      if (is.null(target)) return(http_response(404L, "<html><body>Not found</body></html>"))
      if (is.list(target)) return(target)
      path <- test_path("fixtures", target)
      http_response(200L, readBin(path, "raw", file.size(path)))
    },
    stored_workbook_urls = function() {
      dplyr::tibble(season = character(), year_end = integer(), url = character(),
                    checked = as.Date(character()))
    },
    .env = env
  )
}

test_that("a stored link is used without any request", {
  testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) stop("no requests"))
  stored <- stored_workbook_urls()
  expect_identical(get_download_url(2025, current = 2027),
                   stored$url[stored$year_end == 2025])
})

test_that("the WordPress API finds the newest workbook uploaded in the season's window", {
  log <- new.env()
  local_nhs(api = list(list(
    api_file("2026/12/Flu-vaccinations-3-December-2026.xlsx"),
    api_file("2026/12/Web-FIle-Timeseries-UEC-Daily-SitRep-Acute-Web-File-20261203-29hpw.xlsx"),
    api_file("2026/11/Web-File-Timeseries-UEC-Daily-SitRep-older.xlsx", "2026-11-27T09:00:00")
  )), log = log)
  expect_identical(
    get_download_url(2027, current = 2027),
    "https://www.england.nhs.uk/statistics/wp-content/uploads/2026/12/Web-FIle-Timeseries-UEC-Daily-SitRep-Acute-Web-File-20261203-29hpw.xlsx" #nolint: line_length_linter
  )
  # One small request: the season's window, newest first, only the fields needed.
  expect_length(log$requests, 1L)
  q <- log$requests[[1]]$query
  expect_identical(q$after, "2026-11-01T00:00:00")
  expect_identical(q$before, "2027-11-01T00:00:00")
  expect_identical(q[c("orderby", "order", "per_page", "page")],
                   list(orderby = "date", order = "desc", per_page = 20L, page = 1L))
  expect_identical(q$`_fields`, "date,source_url")
})

test_that("the API is paged through until a workbook turns up", {
  log <- new.env()
  other <- rep(list(api_file("2026/03/Other-file.xlsx")), 20)
  local_nhs(api = list(other, list(api_file("2026/03/x-UEC-Daily-SitRep-2.xlsx"))), log = log)
  result <- get_download_url(2026, current = 2027)
  expect_match(result, "x-UEC-Daily-SitRep-2\\.xlsx$")
  expect_length(log$requests, 2L)
})

test_that("the season page is used when the API finds nothing", {
  log <- new.env()
  local_nhs(pages = stats::setNames(list("sitrep-page-2021-22.html"), page_2021_22), log = log)
  expect_identical(
    get_download_url(2022, current = 2027),
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2022/04/UEC-Daily-SitRep-Web-File-Timeseries.xlsx" #nolint: line_length_linter
  )
  expect_identical(purrr::map_chr(log$requests, "url"), c(wp_media_url(), page_2021_22))
})

test_that("the season page is used when the API isn't available", {
  local_no_pause()
  local_nhs(api = http_response(503L),
            pages = stats::setNames(list("sitrep-page-2024-25.html"), page_2024_25))
  expect_match(get_download_url(2025, current = 2027),
               "2025/04/Web-File-Timeseries-UEC-Daily-SitRep\\.xlsx$")
})

test_that("a past season with no link anywhere stops the pipeline with a clear error", {
  local_nhs(pages = stats::setNames(list(blocked_response()), page_2024_25))
  err <- expect_error(get_download_url(2025, current = 2027),
                      class = "uec_workbook_not_found")
  msg <- conditionMessage(err)
  expect_match(msg, "2024-25")
  expect_match(msg, "WordPress API: no workbook among the 0 files uploaded between 2024-11-01")
  expect_match(msg, "Season page: .*challenge")
  expect_match(msg, "workbook_urls.csv")
})

test_that("the current season is skipped only when shown to be unpublished", {
  # No workbook in its window, and the page is blocked: not published yet.
  local_nhs(pages = stats::setNames(list(blocked_response()), page_2024_25))
  expect_warning(result <- get_download_url(2025, current = 2025), "published yet")
  expect_identical(result, NA_character_)

  # The page doesn't exist: not published yet.
  local_nhs(api = http_response(503L))
  local_no_pause()
  expect_warning(result <- get_download_url(2030, current = 2030), "published yet")
  expect_identical(result, NA_character_)

  # The API stopped before the end of the window and the page is blocked: can't tell.
  other <- rep(list(api_file("2025/03/Other-file.xlsx")), 20)
  local_nhs(api = rep(list(other), 11),
            pages = stats::setNames(list(blocked_response()), page_2024_25))
  expect_error(get_download_url(2025, current = 2025), "newest 200 files",
               class = "uec_workbook_not_found")
})

test_that("a page with no workbook link means the current season isn't published", {
  local_nhs(pages = stats::setNames(
    list(http_response(200L, "<html><body><a href='report.pdf'>Report</a></body></html>")),
    page_2024_25
  ))
  expect_warning(result <- get_download_url(2025, current = 2025), "no workbook link")
  expect_identical(result, NA_character_)
})

test_that("get_download_url() handles a vector of years, keeping order", {
  local_nhs(pages = stats::setNames(
    list("sitrep-page-2021-22.html", "sitrep-page-2024-25.html"), c(page_2021_22, page_2024_25)
  ))
  expect_warning(result <- get_download_url(c(2022, 2030, 2025), current = 2030), "2029-30")
  expect_length(result, 3L)
  expect_match(result[[1]], "UEC-Daily-SitRep-Web-File-Timeseries\\.xlsx$")
  expect_true(is.na(result[[2]]))
  expect_match(result[[3]], "Web-File-Timeseries-UEC-Daily-SitRep\\.xlsx$")
})

test_that("upload windows run from 1 November to 1 November", {
  expect_identical(upload_window(2027),
                   c(after = as.Date("2026-11-01"), before = as.Date("2027-11-01")))
})

test_that("a 404 or 410 means missing, with no retry", {
  for (status in c(404L, 410L)) {
    calls <- 0L
    testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) {
      calls <<- calls + 1L
      http_response(status)
    })
    expect_null(fetch_page("https://example.org/"))
    expect_identical(calls, 1L)
  }
})

test_that("an empty page is retried, then aborts", {
  local_no_pause()
  calls <- 0L
  testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) {
    calls <<- calls + 1L
    http_response(200L, "\n\n")
  })
  expect_error(fetch_page("https://example.org/"), "no HTML in the response",
               class = "uec_fetch_error")
  expect_identical(calls, 3L)
})

test_that("a bot-protection challenge isn't retried", {
  calls <- 0L
  testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) {
    calls <<- calls + 1L
    blocked_response()
  })
  expect_error(fetch_page("https://example.org/"), "challenge", class = "uec_fetch_blocked")
  expect_identical(calls, 1L)
})

test_that("the stored workbook links are complete and well formed", {
  links <- stored_workbook_urls()
  expect_identical(anyDuplicated(links$year_end), 0L)
  expect_true(all(2022:2026 %in% links$year_end))
  expect_identical(links$season, season_label(links$year_end))
  expect_true(all(grepl(
    "^https://www\\.england\\.nhs\\.uk/statistics/wp-content/uploads/.*UEC-Daily-SitRep.*\\.xlsx$",
    links$url
  )))
  expect_false(anyNA(links$checked))
})

test_that("a failure httr2 has already retried isn't retried again, and aborts", {
  calls <- 0L
  testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) {
    calls <<- calls + 1L
    stop("Timeout")
  })
  expect_error(fetch_page("https://example.org/"), "request failed: Timeout",
               class = "uec_fetch_error")
  testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) {
    calls <<- calls + 1L
    http_response(403L)
  })
  expect_error(fetch_page("https://example.org/"), "HTTP 403", class = "uec_fetch_error")
  expect_identical(calls, 2L)
})

test_that("an unusable body is retried, with the wait growing each time", {
  waits <- numeric()
  testthat::local_mocked_bindings(pause = function(seconds) waits <<- c(waits, seconds))
  responses <- list(http_response(200L, ""), http_response(200L, "<!-- -->"),
                    http_response(200L, "<html><body><p>Hi</p></body></html>"))
  testthat::local_mocked_bindings(http_get = function(url, query = list(), ...) {
    r <- responses[[1]]
    responses <<- responses[-1]
    r
  })
  withr::local_options(uec.daily.sitrep.log_level = "warn")
  msgs <- testthat::capture_messages(page <- fetch_page("https://example.org/", wait = 2))
  expect_length(msgs, 2L)
  expect_match(msgs[[1]], "WARN.*Attempt 1 of 3 .*no HTML")
  expect_match(msgs[[2]], "Attempt 2 of 3 .*no HTML")
  expect_identical(rvest::html_text(rvest::html_element(page, "p")), "Hi")
  expect_identical(waits, c(2, 4))
})

test_that("display_url() shows the query string", {
  expect_identical(display_url("https://x/y", list(a = 1, b = "c")), "https://x/y?a=1&b=c")
  expect_identical(display_url("https://x/y"), "https://x/y")
})

test_that("get_site_url() returns correct URL for atomic year input", {
  expect_identical(
    get_site_url(2020),
    "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2019-20/" #nolint: line_length_linter
  )
})

test_that("get_site_url() returns correct URL for vector year input", {
  expect_identical(
    get_site_url(2021:2024),
    c(
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2020-21/", #nolint: line_length_linter
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2021-22/", #nolint: line_length_linter
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2022-23/", #nolint: line_length_linter
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2023-24/" #nolint: line_length_linter
    )
  )
})
