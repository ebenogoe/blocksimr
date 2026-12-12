# The metric helpers that generated scripts use: under pure drift the Ne estimate
# from the loss of heterozygosity should be close to the real population size.
test_that("Ne from heterozygosity loss is close to the true size under drift", {
  helpers <- readLines(system.file("app", "www", "r", "bsr_helpers.R", package = "blocksimr"))
  code <- c(
    "library(AlphaSimR)", "set.seed(11)",
    "founderPop <- quickHaplo(nInd = 60, nChr = 10, segSites = 400)",
    "SP <- SimParam$new(founderPop)", "SP$nThreads <- 1L", "SP$addTraitA(10)",
    helpers,
    ".bsr_tracked <- c('meanG', 'He', 'Ne', 'MAF')",
    "pop <- newPop(founderPop)",
    "for (i in 1:30) { pop <- randCross(pop, nCrosses = 60); .bsr_track(pop, 'drift') }"
  )
  r <- run_script(code)
  expect_true(r$run$ok, info = r$run$error)
  res <- r$summary$results
  ne <- res$value[res$stat == "Ne"]
  he <- res$value[res$stat == "He"]
  expect_equal(sum(res$stat == "He"), 30)
  expect_true(all(diff(he) < 0.02))          # heterozygosity only drifts down
  expect_gt(median(ne, na.rm = TRUE), 60 / 3)
  expect_lt(median(ne, na.rm = TRUE), 60 * 3)
})
