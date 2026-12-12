wait_done <- function(runner, timeout = 60) {
  out <- ""
  t0 <- Sys.time()
  repeat {
    p <- runner$poll()
    out <- paste0(out, p$out)
    if (isTRUE(p$done)) { p$all_out <- out; return(p) }
    if (as.numeric(difftime(Sys.time(), t0, units = "secs")) > timeout) stop("runner timed out")
    Sys.sleep(0.05)
  }
}

test_that("runner streams output, reports errors, stops, and recovers", {
  runner <- new_runner()
  on.exit(runner$close())
  runner$start()
  expect_false(is.na(runner$version()))

  # normal run with output and a population left behind
  expect_true(runner$run(paste(
    "founderPop <- quickHaplo(nInd = 20, nChr = 1, segSites = 20)",
    "SP <- SimParam$new(founderPop); SP$addTraitA(5); SP$setVarE(h2 = 0.5)",
    "pop <- newPop(founderPop)",
    "cat('hello from worker\\n')", sep = "\n")))
  expect_false(runner$run("1"))            # busy: second run refused
  p <- wait_done(runner)
  expect_true(p$result$ok)
  expect_match(p$all_out, "hello from worker")
  expect_true("pop" %in% p$summary$pops$name)

  # error is reported, not fatal
  runner$run("stop('deliberate failure')")
  p <- wait_done(runner)
  expect_false(p$result$ok)
  expect_match(p$result$error, "deliberate failure")

  # environment is cleared between runs
  runner$run("x <- 1")
  p <- wait_done(runner)
  expect_false("pop" %in% p$summary$pops$name)

  # stop interrupts a long run, and the worker keeps working afterwards
  runner$run("Sys.sleep(30)")
  Sys.sleep(1)
  runner$stop()
  p <- wait_done(runner, timeout = 15)
  expect_false(p$result$ok)
  expect_true(isTRUE(p$result$stopped))
  runner$run("cat('alive\\n')")
  p <- wait_done(runner)
  expect_true(p$result$ok)
  expect_match(p$all_out, "alive")
})
