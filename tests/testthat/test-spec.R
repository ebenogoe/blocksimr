test_that("every block argument is a real argument of the AlphaSimR function it calls", {
  spec <- node_json("spec_json.js")
  expect_gt(length(spec), 20)
  for (s in spec) {
    fn <- if (startsWith(s$call, "SP$")) {
      AlphaSimR::SimParam$public_methods[[sub("^SP\\$", "", s$call)]]
    } else {
      get(s$call, envir = asNamespace("AlphaSimR"))
    }
    expect_true(is.function(fn), info = s$call)
    if (is.primitive(fn)) next  # e.g. c(): arguments are positional, no names to check
    f <- names(formals(fn))
    for (a in unlist(s$args)) {
      expect_true(a %in% f || "..." %in% f, info = sprintf("%s (%s): %s", s$type, s$call, a))
    }
  }
})
