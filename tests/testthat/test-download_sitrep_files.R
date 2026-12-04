mock_downloads <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(
    get_download_url = function(year_end) {
      ifelse(year_end == 2030L, NA_character_, paste0("https://example.org/", year_end, ".xlsx"))
    },
    # "Download" the real 2024-25 workbook shipped with the package.
    download_file = function(url, path, ...) {
      file.copy(sample_workbook(), path, overwrite = TRUE)
      invisible(path)
    },
    .env = env
  )
}

sample_workbook <- function() {
  system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx", package = "uec.daily.sitrep")
}

test_that("sitrep_file_path() names files by season", {
  expect_identical(sitrep_file_path(2026L, "d"), file.path("d", "uec_sitrep_2025-26.xlsx"))
  expect_identical(sitrep_file_path(2000L, "d"), file.path("d", "uec_sitrep_1999-00.xlsx"))
})

test_that("download_sitrep_files() returns season-named paths in order", {
  mock_downloads()
  dest <- file.path(withr::local_tempdir(), "nested", "raw")
  paths <- download_sitrep_files(c(2026, 2025), dest)
  expect_identical(
    basename(paths),
    c("uec_sitrep_2025-26.xlsx", "uec_sitrep_2024-25.xlsx")
  )
  expect_true(all(file.exists(paths)))
  expect_identical(unname(tools::md5sum(paths[[2]])), unname(tools::md5sum(sample_workbook())))
  expect_length(readxl::excel_sheets(paths[[2]]), 15L)
})

test_that("download_sitrep_files() gives NA and skips download for missing seasons", {
  mock_downloads()
  dest <- withr::local_tempdir()
  paths <- download_sitrep_files(c(2025, 2030), dest)
  expect_true(is.na(paths[[2]]))
  expect_identical(list.files(dest), "uec_sitrep_2024-25.xlsx")
})

test_that("download_sitrep_files() aborts on failure and leaves no partial file", {
  local_no_pause()
  testthat::local_mocked_bindings(
    get_download_url = function(year_end) "https://example.org/x.xlsx",
    download_file = function(url, path, ...) {
      writeLines("partial", path)
      stop("connection reset")
    }
  )
  dest <- withr::local_tempdir()
  expect_error(download_sitrep_files(2026, dest), "2026")
  expect_length(list.files(dest, all.files = TRUE, no.. = TRUE), 0L)
})

test_that("download_sitrep_files() uses the given URLs without looking them up", {
  mock_downloads()
  testthat::local_mocked_bindings(get_download_url = function(year_end) stop("not called"))
  dest <- withr::local_tempdir()
  paths <- download_sitrep_files(c(2025, 2030), dest, url = c("https://example.org/a.xlsx", NA))
  expect_true(file.exists(paths[[1]]))
  expect_true(is.na(paths[[2]]))
  expect_error(download_sitrep_files(2025, dest, url = c("a", "b")), "same length")
})

test_that("a download that isn't a workbook is retried, then aborts", {
  local_no_pause()
  calls <- 0L
  testthat::local_mocked_bindings(
    download_file = function(url, path, ...) {
      calls <<- calls + 1L
      writeLines("<html>Access denied</html>", path)
      invisible(path)
    }
  )
  dest <- withr::local_tempdir()
  expect_error(
    download_sitrep_files(2026, dest, url = "https://example.org/x.xlsx"),
    "isn't an Excel workbook"
  )
  expect_identical(calls, 3L)
  expect_length(list.files(dest, all.files = TRUE, no.. = TRUE), 0L)
})

test_that("a download that isn't a workbook once and then works is kept", {
  local_no_pause()
  calls <- 0L
  testthat::local_mocked_bindings(
    download_file = function(url, path, ...) {
      calls <<- calls + 1L
      if (calls == 1L) {
        writeLines("<html>Try later</html>", path)
      } else {
        file.copy(sample_workbook(), path, overwrite = TRUE)
      }
      invisible(path)
    }
  )
  dest <- withr::local_tempdir()
  path <- download_sitrep_files(2025, dest, url = "https://example.org/x.xlsx")
  expect_identical(calls, 2L)
  expect_identical(unname(tools::md5sum(path)), unname(tools::md5sum(sample_workbook())))
})

test_that("a failed download isn't retried again, as download_file() already retried it", {
  calls <- 0L
  testthat::local_mocked_bindings(
    download_file = function(url, path, ...) {
      calls <<- calls + 1L
      stop("connection reset")
    }
  )
  dest <- withr::local_tempdir()
  expect_error(download_sitrep_files(2025, dest, url = "https://example.org/x.xlsx"),
               "connection reset")
  expect_identical(calls, 1L)
})

test_that("download_sitrep_files() rejects bad input", {
  expect_error(download_sitrep_files("2026"), "whole numbers")
  expect_error(download_sitrep_files(2025.5), "whole numbers")
  expect_error(download_sitrep_files(NA_real_), "whole numbers")
})

# Opt-in only, to keep load on the NHS website down. To run it, set the environment variable
# UEC_NETWORK_TESTS to "true", then run this file's tests (filter "download_sitrep").
test_that("download_sitrep_files() downloads a real workbook", {
  skip_if(!identical(Sys.getenv("UEC_NETWORK_TESTS"), "true"), "Set UEC_NETWORK_TESTS=true to run")
  skip_if_offline()
  dest <- withr::local_tempdir()
  path <- download_sitrep_files(2025, dest)
  expect_true(file.exists(path))
  expect_gt(length(readxl::excel_sheets(path)), 0L)
})
