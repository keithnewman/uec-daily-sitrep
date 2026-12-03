# Logging is off in the tests, so the output stays readable. Log messages are still
# formatted (see log_message()), so a broken message fails here. Tests of the logging
# itself set the level locally.
withr::local_options(
  list(uec.daily.sitrep.log_level = "off"),
  .local_envir = testthat::teardown_env()
)
