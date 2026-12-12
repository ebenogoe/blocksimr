# Generates R from every template with headless Blockly (Node + jsdom), then runs
# each script in a fresh R process.

generate_templates <- function() {
  out <- tempfile("bsr-gen-")
  dir.create(out)
  report <- node_json("generate.js", shQuote(out))
  list(dir = out, report = report)
}

test_that("every template is valid, runs, and records the metrics it asks for", {
  g <- generate_templates()
  expect_gte(length(g$report), 6)
  for (t in g$report) {
    expect_length(t$problems, 0)
    code <- readLines(t$out)
    expect_true(any(grepl("library(AlphaSimR)", code, fixed = TRUE)), info = t$file)
    r <- run_script(code)
    expect_true(r$run$ok, info = paste(t$file, r$run$error))
    expect_gt(nrow(r$summary$pops), 0)
    res <- r$summary$results
    expect_gt(nrow(res), 0)
    tracked <- jsonlite::fromJSON(file.path(test_path("..", ".."), "inst", "app", "www",
                                            "templates", t$file))$settings$metrics
    expect_setequal(unique(res$stat), tracked)
  }
})

test_that("the same seed gives identical results (reproducible mode)", {
  g <- generate_templates()
  code <- readLines(g$report[[1]]$out)
  expect_true(any(grepl("SP$nThreads <- 1L", code, fixed = TRUE)))
  a <- run_script(code)$summary$results
  b <- run_script(code)$summary$results
  expect_identical(a, b)
})
