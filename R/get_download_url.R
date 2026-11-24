get_download_url <- function(year_end) {
  get_site_url(year_end = year_end) |>
    rvest::read_html() |>
    rvest::html_elements("a") |>
    rvest::html_attrs() |>
    purrr::keep(~ stringr::str_detect(.x["href"], "UEC-Daily-SitRep.*\\.xlsx$")) |>
    purrr::list_c()
}

get_site_url <- function(year_end) {
  sprintf(
    "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-%d-%d/",  #nolint: line_length_linter
    year_end - 1L,
    year_end - 2000L
  )
}
