# The scheme diagram (Diagram tab), built headless in Node for every template and an
# edge-case fixture: the right populations, steps, loops and "next cycle" arrows, a
# well-formed SVG, and no boxes drawn on top of each other.

diagram_report <- function() {
  out <- tempfile("bsr-diagram-")
  dir.create(out)
  fixture <- normalizePath(test_path("fixtures", "diagram_edge.bsim"), winslash = "/")
  rep <- node_json("diagram.js", shQuote(out), shQuote(fixture))
  stats::setNames(rep, vapply(rep, `[[`, "", "file"))
}

names_of <- function(r) vapply(r$pops, function(p) paste(unlist(p$names), collapse = ", "), "")

test_that("every template draws as a clean scheme", {
  rep <- diagram_report()
  tpl <- rep[grepl("^0", names(rep))]
  expect_gte(length(tpl), 7)
  for (r in tpl) {
    expect_null(r$empty)
    expect_true(r$wellFormed, info = r$file)
    expect_equal(r$overlaps, 0, info = r$file)
    expect_true(r$blocksExist, info = r$file)
    expect_true("Founder genomes" %in% names_of(r), info = r$file)
    expect_true(any(grepl("^Repeat \\d+ times$", unlist(r$frames))), info = r$file)
    expect_gte(r$feedback, 1)
  }
})

test_that("the diagram follows each program's populations", {
  rep <- diagram_report()
  ps_gs <- rep[["04_compare_ps_gs.bsim"]]
  expect_true("phenotypic, genomic" %in% names_of(ps_gs))  # one start, two arms
  expect_equal(ps_gs$feedback, 3)  # PS: select; GS: train and predict
  expect_true(any(grepl("train RR-BLUP", unlist(ps_gs$steps))))
  expect_true(any(grepl("SNP chip: 200 SNPs per chromosome", unlist(ps_gs$settings), fixed = TRUE)))

  dh <- rep[["05_inbred_lines_dh.bsim"]]
  sizes <- vapply(dh$pops, function(p) if (is.null(p$size)) NA_real_ else p$size, 0)
  expect_equal(sizes[names_of(dh) == "lines"], c(400, 400))  # 20 crosses x 20 DH
  expect_true(any(grepl("phenotype (4 replicates)", unlist(dh$steps), fixed = TRUE)))

  animal <- rep[["06_animal_breeding_sexes.bsim"]]
  expect_true(all(c("sires", "dams") %in% names_of(animal)))
  expect_true(any(grepl("crosses, female × male", unlist(animal$steps), fixed = TRUE)))
  expect_true(any(grepl("heritability h² = 0.3", unlist(animal$settings), fixed = TRUE)))

  # a recipe is drawn as the blocks it unpacks to
  quick <- rep[["00_quick_start.bsim"]]
  expect_true(any(grepl("select best 10 on phenotype", unlist(quick$steps), fixed = TRUE)))
})

test_that("merges, nested loops, if/else and disabled blocks are drawn correctly", {
  r <- diagram_report()[["diagram_edge.bsim"]]
  expect_true(r$wellFormed)
  expect_equal(r$overlaps, 0)
  expect_equal(unlist(r$frames), c("Repeat 3 times", "For year from 1 to 2", "If TRUE", "Otherwise"))
  expect_equal(r$feedback, 2)  # B back into "self": once per inner loop, once per outer
  expect_true("combine" %in% unlist(r$steps))
  # H set differently by the two branches continues as one box fed by both
  join <- Filter(function(p) identical(unlist(p$names), "H") && is.null(p$size), r$pops)
  expect_length(join, 1)
  expect_true(join[[1]]$tracked)
  # the disabled "make doubled haploids" block is left out
  expect_false(any(grepl("doubled haploids", unlist(r$steps))))
  expect_true(any(grepl("Trait with dominance (Yield)", unlist(r$settings), fixed = TRUE)))
})
