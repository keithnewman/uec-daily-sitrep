#' Find URL for the Excel data file
#'
#' @description
#' Searches the webpage to find the location of the Excel spreadsheet
#' containing the UEC Daily SitRep data.
#'
#' @details
#' For each reporting period, there is an Excel spreadsheet containing daily
#' figures. The filename of the Excel spreadsheet is not always the same, and
#' from a particular year the filename has a different format, however the
#' file name always contains the string "UEC-Daily-SitRep" and is in .xlsx
#' format, so we search the page for a hyperlink matching this format. There
#' is no guarantee that this will continue to remain consistent going into the
#' future.
#'
#' A failed request is tried twice more, after 5 and then 10 seconds. A
#' season counts as unpublished only when its page doesn't exist (HTTP 404 or
#' 410), or loads but has no link to the workbook. Any other failure, such as
#' a network error, a server error or an empty response, is an error, so that
#' a temporary fault can't make the pipeline skip a season.
#'
#' @param year_end The end year for a data reporting period. For example,
#'   the 2022-23 period has a `year_end` value of 2023. A vector of year end
#'   values can be provided, and each of those pages will be searched to find
#'   the Excel data file for that year.
#' @return A character vector of URLs for the Excel data sheets containing UEC
#'   Daily SitRep data, with one element per `year_end`. If the webpage or the
#'   Excel file does not (yet) exist for a year, that element is `NA` and a
#'   warning is raised for that year.
#' @export
get_download_url <- function(year_end) {
  purrr::map_chr(year_end, get_one_download_url)
}

get_one_download_url <- function(year_end) {
  url <- get_site_url(year_end = year_end)
  season <- season_label(year_end)
  log_debug("Looking for the {season} workbook on {.url {url}}.")
  page <- fetch_page(url)
  if (is.null(page)) {
    cli::cli_warn(
      "No SitRep page found for {.var year_end} {.val {year_end}} at {.url {url}}."
    )
    return(NA_character_)
  }
  links <- find_xlsx_links(page)
  if (length(links) == 0L) {
    cli::cli_warn(
      "No Excel file found for {.var year_end} {.val {year_end}} at {.url {url}}."
    )
    return(NA_character_)
  }
  if (length(links) > 1L) {
    log_debug("{length(links)} workbook links on the {season} page; using the first.")
  }
  log_info("Found the {season} workbook: {.url {links[[1L]]}}.")
  links[[1L]]
}

# Pure parsing step, separated from the web request so it can be tested
# against a saved/inline HTML document without hitting the NHS website.
find_xlsx_links <- function(page) {
  page |>
    rvest::html_elements("a") |>
    rvest::html_attrs() |>
    purrr::keep(~ stringr::str_detect(.x["href"], "UEC-Daily-SitRep.*\\.xlsx$")) |>
    purrr::list_c()
}

get_site_url <- function(year_end) {
  sprintf(
    "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-%d-%d/",  #nolint: line_length_linter
    year_end - 1L,
    year_end %% 100L
  )
}
