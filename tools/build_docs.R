# Extract AlphaSimR help (titles, descriptions, argument descriptions) from the
# installed package's Rd files into inst/app/www/docs/alphasimr-docs.json.
# The PDF reference manual is built from these same Rd files.
#
# Usage (from the package root):  Rscript tools/build_docs.R

out_file <- file.path("inst", "app", "www", "docs", "alphasimr-docs.json")
db <- tools::Rd_db("AlphaSimR")
version <- as.character(utils::packageVersion("AlphaSimR"))

tag <- function(x) { t <- attr(x, "Rd_tag"); if (is.null(t)) "" else t }

# Flatten an Rd fragment to plain text.
rd_text <- function(x) {
  t <- tag(x)
  if (is.character(x) && !is.list(x)) {
    if (t %in% c("COMMENT")) return("")
    return(paste(x, collapse = ""))
  }
  if (t %in% c("\\if", "\\out", "\\ifelse") ) {
    # \if{html}{...} wrappers only carry layout; \ifelse{fmt}{a}{b}: keep the text branch
    if (t == "\\ifelse" && length(x) >= 3) return(rd_text(x[[3]]))
    return("")
  }
  if (t %in% c("\\eqn", "\\deqn")) return(rd_text(if (length(x) >= 2) x[[2]] else x[[1]]))
  if (t == "\\item" && length(x) == 0) return("\n- ")
  if (t == "\\href" && length(x) >= 2) return(rd_text(x[[2]]))
  inner <- paste(vapply(x, rd_text, ""), collapse = "")
  if (t == "\\code") return(paste0("`", inner, "`"))
  inner
}
clean <- function(s) {
  s <- gsub("[ \t]*\n[ \t]*\n[\n \t]*", "\n\n", s)
  s <- gsub("[ \t]*\n(?!\n)[ \t]*", " ", s, perl = TRUE)
  s <- gsub("[ \t]+", " ", s)
  trimws(s)
}

find_tag <- function(x, name) Filter(function(e) tag(e) == name, x)

# \item{name}{description} pairs inside \arguments or \describe
item_pairs <- function(x) {
  res <- list()
  for (it in find_tag(x, "\\item")) {
    if (length(it) < 2) next
    nm <- clean(gsub("`", "", rd_text(it[[1]])))
    for (n in trimws(strsplit(nm, ",")[[1]])) res[[n]] <- clean(rd_text(it[[2]]))
  }
  res
}

docs <- list()
for (f in names(db)) {
  rd <- db[[f]]
  aliases <- unlist(lapply(find_tag(rd, "\\alias"), rd_text))
  title <- clean(rd_text(find_tag(rd, "\\title")[[1]]))
  desc <- if (length(find_tag(rd, "\\description"))) clean(rd_text(find_tag(rd, "\\description")[[1]])) else ""
  args <- if (length(find_tag(rd, "\\arguments"))) item_pairs(find_tag(rd, "\\arguments")[[1]]) else list()
  entry <- list(title = title, description = desc, args = args, rd = f)
  for (a in aliases) docs[[a]] <- entry

  # R6 class methods (SimParam): \section{Methods}{ \subsection{Method \code{name()}}{...} }
  for (sec in find_tag(rd, "\\section")) {
    if (!grepl("Methods", rd_text(sec[[1]]))) next
    for (sub in find_tag(sec[[2]], "\\subsection")) {
      head <- rd_text(sub[[1]])
      m <- regmatches(head, regexpr("[A-Za-z0-9_.]+(?=\\(\\))", head, perl = TRUE))
      if (!length(m)) next
      body <- sub[[2]]
      # description: text before the first nested subsection (Usage)
      parts <- character()
      margs <- list()
      for (el in body) {
        if (tag(el) == "\\subsection") {
          if (grepl("Arguments", rd_text(el[[1]]))) {
            for (d in Filter(function(e) tag(e) == "\\describe", el[[2]])) margs <- c(margs, item_pairs(d))
          }
          next
        }
        parts <- c(parts, rd_text(el))
      }
      key <- paste0(sub("\\.Rd$", "", f), "$", m)
      docs[[key]] <- list(title = paste0(m, "()"), description = clean(paste(parts, collapse = "")),
                          args = margs, rd = f)
    }
  }
}

dir.create(dirname(out_file), recursive = TRUE, showWarnings = FALSE)
jsonlite::write_json(list(package = "AlphaSimR", version = version, docs = docs), out_file,
                     auto_unbox = TRUE, pretty = FALSE)
cat(sprintf("Wrote %d help entries for AlphaSimR %s to %s (%.0f KB)\n",
            length(docs), version, out_file, file.size(out_file) / 1024))
