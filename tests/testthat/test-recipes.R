# Recipe blocks generate exactly what they unpack to, pass the checks, and run.
test_that("recipes match their unpacked blocks, validate cleanly and run", {
  out <- tempfile("bsr-rec-")
  dir.create(out)
  rep <- node_json("recipes.js", shQuote(out))
  expect_length(rep$programs, 2)
  for (p in rep$programs) {
    expect_true(p$same, info = p$name)
    expect_gt(p$nRecipes, 0)
    expect_equal(p$recipesLeft, 0)
    expect_length(p$problemsBefore, 0)
    expect_length(p$problemsAfter, 0)
    r <- run_script(readLines(p$out))
    expect_true(r$run$ok, info = paste(p$name, r$run$error))
    expect_gt(nrow(r$summary$results), 0)
    expect_true("pop" %in% r$summary$pops$name)
  }
  gs <- Filter(function(p) p$name == "genomic", rep$programs)[[1]]
  res <- run_script(readLines(gs$out))$summary$results
  acc <- res$value[res$stat == "accuracy"]
  expect_true(all(is.finite(acc)) && mean(acc) > 0)
})

test_that("without 'same results every run' there is no seed and no single-thread line", {
  rep <- node_json("recipes.js", shQuote(tempdir()))
  expect_false(grepl("set.seed(", rep$noSeed, fixed = TRUE))
  expect_false(grepl("nThreads", rep$noSeed, fixed = TRUE))
  expect_true(grepl("SP <- SimParam$new(founderPop)", rep$noSeed, fixed = TRUE))
})
