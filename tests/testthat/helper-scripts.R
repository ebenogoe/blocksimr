# The scripts in fixtures/scripts are what the editor generates for each template.
# They are stored so that the programs can be run where Node is not installed;
# test-generator.R checks that they are up to date. To refresh them, run from the
# package root:
#   node tests/node/generate.js inst/app/www tests/testthat/fixtures/scripts
#   node tests/node/spec_json.js inst/app/www > tests/testthat/fixtures/spec.json
template_scripts <- function() {
  files <- list.files(test_path("fixtures", "scripts"), pattern = "[.]R$", full.names = TRUE)
  # keep the run short on CRAN: the quick start and one full program
  if (!identical(Sys.getenv("NOT_CRAN"), "true")) files <- utils::head(files, 2)
  files
}

template_metrics <- function(script) {
  bsim <- sub("[.]R$", ".bsim", basename(script))
  path <- system.file("app", "www", "templates", bsim, package = "blocksimr")
  jsonlite::fromJSON(path)$settings$metrics
}
