#' Find URL for the Excel data file
#'
#' @description
#' Finds the link to each season's UEC Daily SitRep Excel workbook on the NHS
#' England statistics website.
#'
#' @details
#' Each season's link is looked for in this order, stopping at the first that
#' gives one:
#'
#' 1. **The stored link** in `inst/extdata/workbook_urls.csv` (see
#'    [stored_workbook_urls()]). It needs no request. Finished seasons are kept
#'    there; the current season normally isn't, so that each week's new
#'    workbook is found, but a row can be added to pin it to a given file.
#' 2. **The WordPress REST API** of the statistics site, which lists uploaded
#'    files. A season's workbooks are uploaded between 1 November of its first
#'    year and 1 November of its second, so the files uploaded in that window
#'    are listed newest first, 20 at a time and up to 200 in all, and the first
#'    whose name matches `UEC-Daily-SitRep.*\.xlsx$` is used. (The API's search
#'    doesn't find recent files, and they aren't always attached to the
#'    season's page, so neither is used.)
#' 3. **The season's page**, which is searched for a link matching the same
#'    pattern. NHS England's CDN answers requests for its pages from
#'    GitHub-hosted runners with a bot-protection challenge, so this only works
#'    from other machines.
#'
#' A failed request is tried twice more, after 5 and then 10 seconds, except a
#' bot-protection challenge, which isn't retried.
#'
#' If none of these gives a link, the current season (`current`) is skipped
#' with a warning when the API or the page shows that no workbook has been
#' published for it yet (no matching upload in its window, or a page that
#' doesn't exist or has no workbook link). Otherwise, and always for a past
#' season, it is an error, so that the pipeline fails rather than leaving a
#' season out.
#'
#' @param year_end The end year for a data reporting period. For example,
#'   the 2022-23 period has a `year_end` value of 2023. A vector of year end
#'   values can be provided, and each of those pages will be searched to find
#'   the Excel data file for that year.
#' @param current The current season's end year. Only this season can be
#'   skipped as not yet published.
#' @return A character vector of URLs for the Excel data sheets containing UEC
#'   Daily SitRep data, with one element per `year_end`. An element is `NA`
#'   only for the current season, when its workbook isn't published yet.
#' @export
get_download_url <- function(year_end, current = get_year_end(Sys.Date())) {
  if (length(year_end) > 0L) {
    log_info("Looking up the workbook link{?s} for {length(year_end)} season{?s}.")
  }
  purrr::map_chr(year_end, \(y) get_one_download_url(y, current))
}

get_one_download_url <- function(year_end, current) {
  season <- season_label(year_end)

  stored <- stored_workbook_url(year_end)
  if (!is.na(stored$url)) {
    log_info("Using the stored link for {season} (checked {stored$checked}): {.url {stored$url}}.")
    return(stored$url)
  }
  log_debug("No stored link for {season}.")
  failures <- character()
  unpublished <- FALSE

  api <- tryCatch(find_workbook_wp_api(year_end), uec_fetch_error = identity)
  if (inherits(api, "uec_fetch_error")) {
    failures[["WordPress API"]] <- cli::ansi_strip(conditionMessage(api))
  } else if (!is.na(api$url)) {
    log_info(
      "Found the {season} workbook with the WordPress API (uploaded {api$date}): {.url {api$url}}."
    )
    return(api$url)
  } else {
    window <- upload_window(year_end)
    failures[["WordPress API"]] <- sprintf(
      "no workbook among the %s%d file%s uploaded between %s and %s",
      if (api$exhausted) "" else "newest ", api$searched, if (api$searched == 1L) "" else "s",
      window[["after"]], window[["before"]] - 1L
    )
    unpublished <- api$exhausted
  }
  log_info("Can't find the {season} workbook with the WordPress API: {failures[[1]]}.")

  url <- get_site_url(year_end = year_end)
  log_debug("Looking for the {season} workbook on {.url {url}}.")
  page <- tryCatch(fetch_page(url), uec_fetch_error = identity)
  if (inherits(page, "uec_fetch_error")) {
    failures[["Season page"]] <- cli::ansi_strip(conditionMessage(page))
  } else if (is.null(page)) {
    failures[["Season page"]] <- paste("the page doesn't exist:", url)
    unpublished <- TRUE
  } else {
    links <- find_xlsx_links(page)
    if (length(links) > 0L) {
      log_info("Found the {season} workbook on its page: {.url {links[[1L]]}}.")
      return(links[[1L]])
    }
    failures[["Season page"]] <- paste("the page has no workbook link:", url)
    unpublished <- TRUE
  }

  details <- stats::setNames(
    cli_escape(paste0(names(failures), ": ", failures)),
    rep("x", length(failures))
  )
  if (identical(as.integer(year_end), as.integer(current)) && unpublished) {
    cli::cli_warn(c(
      "No workbook is published yet for the current season {.val {season}}, so it is skipped.",
      details
    ))
    return(NA_character_)
  }
  cli::cli_abort(
    c(
      "Can't find the workbook for season {.val {season}}.",
      details,
      "i" = paste(
        "Find the workbook link on the season's page and add it to",
        "{.file inst/extdata/workbook_urls.csv}, then run the pipeline again."
      )
    ),
    class = "uec_workbook_not_found"
  )
}

# The WordPress REST API's list of uploaded files.
wp_media_url <- function() {
  "https://www.england.nhs.uk/statistics/wp-json/wp/v2/media"
}

# A season's workbooks are uploaded from about late November of its first year to April of its
# second, and the next season's from late November, so 1 November separates them.
upload_window <- function(year_end) {
  year_end <- as.integer(year_end)
  c(
    after = as.Date(sprintf("%d-11-01", year_end - 1L)),
    before = as.Date(sprintf("%d-11-01", year_end))
  )
}

# Pages through the files uploaded in the season's window, newest first, until one is a
# workbook. Only the upload date and link of each file are returned, to keep the responses
# small. Returns list(url, date, searched, exhausted): `url` is NA if no workbook was found,
# and then `exhausted` says whether every file in the window was looked at (so there is
# none), rather than stopping after `max_pages`.
find_workbook_wp_api <- function(year_end, per_page = 20L, max_pages = 10L) {
  window <- upload_window(year_end)
  searched <- 0L
  for (page in seq_len(max_pages)) {
    query <- list(
      after = paste0(window[["after"]], "T00:00:00"),
      before = paste0(window[["before"]], "T00:00:00"),
      media_type = "application",
      orderby = "date",
      order = "desc",
      per_page = per_page,
      page = page,
      `_fields` = "date,source_url"
    )
    # WordPress answers 400 for a page past the last; its totals can't be used to avoid that,
    # because they ignore the media_type filter.
    res <- fetch(wp_media_url(), query = query, parse = parse_json, what = "JSON",
                 missing = c(400L, 404L, 410L))
    if (is.null(res)) {
      if (page == 1L) {
        cli::cli_abort("The WordPress API isn't available at {.url {wp_media_url()}}.",
                       class = "uec_fetch_error")
      }
      return(list(url = NA_character_, date = NA_character_, searched = searched,
                  exhausted = TRUE))
    }
    files <- res$value
    if (!is.list(files)) {
      cli::cli_abort("The WordPress API didn't return a list of files.", class = "uec_fetch_error")
    }
    searched <- searched + length(files)
    urls <- purrr::map_chr(files, \(f) f$source_url %||% NA_character_)
    hit <- which(stringr::str_detect(urls, workbook_pattern()))
    if (length(hit) > 0L) {
      f <- files[[hit[[1L]]]]
      return(list(url = f$source_url, date = substr(f$date %||% "", 1L, 10L),
                  searched = searched, exhausted = FALSE))
    }
    log_debug("No workbook among the {searched} newest file{?s} in the window.")
    if (length(files) < per_page) {
      return(list(url = NA_character_, date = NA_character_, searched = searched,
                  exhausted = TRUE))
    }
  }
  list(url = NA_character_, date = NA_character_, searched = searched, exhausted = FALSE)
}

workbook_pattern <- function() {
  "UEC-Daily-SitRep.*\\.xlsx$"
}

# Pure parsing step, separated from the web request so it can be tested
# against a saved/inline HTML document without hitting the NHS website.
find_xlsx_links <- function(page) {
  page |>
    rvest::html_elements("a") |>
    rvest::html_attrs() |>
    purrr::keep(~ stringr::str_detect(.x["href"], workbook_pattern())) |>
    purrr::list_c()
}

get_site_url <- function(year_end) {
  sprintf(
    "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-%d-%d/",  #nolint: line_length_linter
    year_end - 1L,
    year_end %% 100L
  )
}

# Text for a cli message, with braces escaped so cli doesn't interpolate them.
cli_escape <- function(x) {
  gsub("}", "}}", gsub("{", "{{", x, fixed = TRUE), fixed = TRUE)
}

#' Stored workbook links
#'
#' @description
#' The workbook links that [get_download_url()] uses before asking NHS England,
#' kept in `inst/extdata/workbook_urls.csv` with columns `season` (e.g.
#' `2025-26`), `year_end` (`2026`), `url` and `checked` (the date the link was
#' last confirmed, `YYYY-MM-DD`).
#'
#' Add a row for a season once it has finished: NHS England only revises data
#' for 14 days, so three weeks after a season's last workbook, its link won't
#' change. A stored link is used without any request, so it saves load on the
#' NHS England website and keeps working if the lookups stop working. Leave the
#' current season out, so that each week's new workbook is found; add a row for
#' it only to pin it to a particular file. Reinstall the package after editing
#' the file.
#'
#' @return A data frame with columns `season`, `year_end`, `url` and `checked`.
#' @export
#' @examples
#' stored_workbook_urls()
stored_workbook_urls <- function() {
  out <- read_extdata_csv("workbook_urls.csv")
  out$year_end <- as.integer(out$year_end)
  out$checked <- as.Date(out$checked)
  out
}

stored_workbook_url <- function(year_end) {
  links <- stored_workbook_urls()
  i <- match(as.integer(year_end), links$year_end)
  list(url = links$url[i], checked = links$checked[i])
}
