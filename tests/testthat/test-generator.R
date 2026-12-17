# The R that the blocks generate. The stored scripts are run in a fresh R process;
# with Node available, they are also compared with what the blocks generate now.

test_that("every template runs and records the metrics it asks for", {
  files <- template_scripts()
  expect_gte(length(files), 2)
  for (f in files) {
    code <- readLines(f)
    expect_true(any(grepl("library(AlphaSimR)", code, fixed = TRUE)), info = basename(f))
    r <- run_script(code)
    expect_true(r$run$ok, info = paste(basename(f), r$run$error))
    expect_gt(nrow(r$summary$pops), 0)
    expect_gt(nrow(r$summary$results), 0)
    expect_setequal(unique(r$summary$results$stat), template_metrics(f))
  }
})

test_that("the same seed gives identical results (reproducible mode)", {
  code <- readLines(template_scripts()[1])
  expect_true(any(grepl("SP$nThreads <- 1L", code, fixed = TRUE)))
  a <- run_script(code)$summary$results
  b <- run_script(code)$summary$results
  expect_identical(a, b)
})

test_that("every template is valid and generates its stored script", {
  out <- tempfile("bsr-gen-")
  dir.create(out)
  on.exit(unlink(out, recursive = TRUE))
  report <- node_json("generate.js", shQuote(out))
  stored <- list.files(test_path("fixtures", "scripts"), pattern = "[.]R$")
  expect_setequal(vapply(report, function(t) basename(t$out), ""), stored)
  for (t in report) {
    expect_length(t$problems, 0)
    expect_identical(readLines(t$out),
                     readLines(test_path("fixtures", "scripts", basename(t$out))),
                     info = paste(t$file, "changed: refresh the fixtures, see helper-scripts.R"))
  }
})
