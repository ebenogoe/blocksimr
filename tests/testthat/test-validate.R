test_that("the static checks flag each known mistake and nothing else", {
  cases <- node_json("validate_cases.js")
  for (cs in cases) {
    msgs <- unlist(cs$problems)
    if (identical(cs$expect, "")) {
      expect_length(msgs, 0)
    } else {
      expect_true(any(grepl(cs$expect, msgs, fixed = TRUE)),
                  info = paste(cs$name, "->", paste(msgs, collapse = " | ")))
    }
  }
})
