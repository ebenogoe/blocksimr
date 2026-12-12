# Runs one of the Node scripts in tests/node and parses its JSON output.
node_json <- function(script, ...) {
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  node_dir <- file.path(root, "tests", "node")
  skip_if(Sys.which("node") == "", "node not available")
  skip_if_not(dir.exists(file.path(node_dir, "node_modules", "jsdom")),
              "run `npm install` in tests/node first")
  res <- system2("node", c(shQuote(file.path(node_dir, script)),
                           shQuote(file.path(root, "inst", "app", "www")), ...),
                 stdout = TRUE, stderr = TRUE)
  status <- attr(res, "status")
  if (!is.null(status) && status != 0) stop(paste(res, collapse = "\n"))
  # long JSON output can arrive split over several lines: join from where it starts
  first <- min(grep("^[[{]", res))
  jsonlite::fromJSON(paste(res[first:length(res)], collapse = ""), simplifyVector = FALSE)
}
