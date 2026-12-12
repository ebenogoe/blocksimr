# The "founders from a FounderForge run" block: reading a run folder, and a program
# built on one runs end to end.

fake_ff_run <- function(with_sp = TRUE) {
  run <- file.path(tempfile("ff-"), "FounderForge_run_20261211_120000")
  dir.create(file.path(run, "founder_population"), recursive = TRUE)
  callr::r(function(dir, with_sp) {
    library(AlphaSimR)
    fp <- quickHaplo(nInd = 60, nChr = 3, segSites = 80)
    saveRDS(fp, file.path(dir, "founder_pop.rds"))
    if (with_sp) {
      SP <- SimParam$new(fp)
      SP$addTraitA(10, name = "Yield")
      SP$setVarE(h2 = 0.4)
      saveRDS(SP, file.path(dir, "sim_param.rds"))
    }
  }, list(dir = file.path(run, "founder_population"), with_sp = with_sp))
  run
}

test_that("ff_run_info reads a run folder and explains bad ones", {
  run <- fake_ff_run()
  info <- ff_run_info(run)
  expect_true(info$ok)
  expect_equal(c(info$nInd, info$nChr, info$nLoci), c(60, 3, 240))
  expect_true(info$hasSP)
  expect_equal(info$traits, "Yield")
  expect_true(info$varE)
  # the founder_population folder or the .rds itself point to the same run
  expect_equal(ff_run_info(file.path(run, "founder_population"))$run, info$run)
  expect_equal(ff_run_info(file.path(run, "founder_population", "founder_pop.rds"))$run, info$run)
  expect_false(ff_run_info(dirname(run))$ok)
  expect_match(ff_run_info(file.path(run, "nope"))$error, "not found")
  expect_false(ff_run_info(fake_ff_run(with_sp = FALSE))$hasSP)
})

test_that("the folder dialog can be replaced, and cancelling returns NULL", {
  withr_opt <- options(blocksimr.choose_dir = function(start) NULL)
  on.exit(options(withr_opt))
  expect_null(ff_choose_dir())
})

test_that("a program on a FounderForge run validates and runs", {
  run <- fake_ff_run()
  info <- ff_run_info(run)
  www <- file.path(test_path("..", ".."), "inst", "app", "www")
  doc <- jsonlite::fromJSON(file.path(www, "templates", "01_phenotypic_selection.bsim"), simplifyVector = FALSE)
  start <- doc$workspace$blocks$blocks[[1]]
  # start -> quickHaplo -> SimParam -> trait -> varE -> rest: replace the first four
  rest <- start$`next`$block$`next`$block$`next`$block$`next`$block$`next`
  info$path <- info$run
  ff <- list(type = "founders_founderforge",
             fields = list(FOLDER = info$run, USESP = "TRUE"),
             data = as.character(jsonlite::toJSON(info, auto_unbox = TRUE)),
             `next` = rest)
  start$`next` <- list(block = ff)
  doc$workspace$blocks$blocks[[1]] <- start
  f <- tempfile(fileext = ".bsim")
  writeLines(jsonlite::toJSON(doc, auto_unbox = TRUE, null = "null"), f)

  out <- tempfile("bsr-gen-")
  dir.create(out)
  rep <- node_json("generate.js", shQuote(out), shQuote(f))
  mine <- Filter(function(x) x$file == basename(f), rep)[[1]]
  expect_length(mine$problems, 0)
  code <- readLines(mine$out)
  expect_true(any(grepl("founder_pop.rds", code, fixed = TRUE)))
  expect_true(any(grepl("sim_param.rds", code, fixed = TRUE)))
  expect_false(any(grepl("SimParam$new", code, fixed = TRUE)))
  r <- run_script(code)
  expect_true(r$run$ok, info = r$run$error)
  expect_equal(r$summary$pops$nInd[r$summary$pops$name == "founderPop"], 60)
  expect_gt(nrow(r$summary$results), 0)
})
