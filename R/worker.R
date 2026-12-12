# Functions that run INSIDE the background R session.
# callr resets their environment to .GlobalEnv before sending them, so they must be
# self-contained: base R only, or other packages through `::`.

# Run a generated script in the worker's global environment (AlphaSimR looks up
# `SP` there). The environment is cleared first so every run starts fresh.
worker_run <- function(code) {
  rm(list = ls(envir = globalenv(), all.names = TRUE), envir = globalenv())
  t0 <- Sys.time()
  res <- tryCatch({
    exprs <- parse(text = code, keep.source = FALSE)
    for (e in exprs) {
      out <- withVisible(eval(e, envir = globalenv()))
      if (out$visible) print(out$value)
    }
    list(ok = TRUE)
  }, error = function(e) {
    call <- conditionCall(e)
    # the generator marks statements with .bsr_at("<block id>") in Run mode
    block <- get0(".bsr_block", envir = globalenv(), inherits = FALSE)
    list(ok = FALSE,
         error = conditionMessage(e),
         # an error raised directly by a statement reports our own eval() as its call
         call = if (is.null(call) || identical(call[[1]], quote(eval))) "" else
           paste(deparse(call, nlines = 1L), collapse = ""),
         block = block)
  })
  res$secs <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  res
}

# Summarise what the script left behind: populations for the inspector and the
# rows written by the "record" block for the plots.
worker_summary <- function() {
  env <- globalenv()
  num1 <- function(f, x) {
    v <- tryCatch(f(x), error = function(e) NA_real_)
    if (is.matrix(v)) v <- diag(v)
    v <- suppressWarnings(as.numeric(v))
    if (length(v) == 0L) NA_real_ else signif(v[1L], 4)
  }
  rows <- list()
  other <- list()
  for (n in sort(ls(env))) {
    x <- get(n, envir = env)
    if (methods::is(x, "Pop")) {
      rows[[n]] <- data.frame(
        name = n, class = class(x)[1L], nInd = x@nInd, nTraits = x@nTraits,
        meanG = num1(AlphaSimR::meanG, x), varG = num1(AlphaSimR::varG, x),
        meanP = num1(AlphaSimR::meanP, x), varP = num1(AlphaSimR::varP, x),
        stringsAsFactors = FALSE)
    } else if (methods::is(x, "MapPop")) {
      rows[[n]] <- data.frame(
        name = n, class = class(x)[1L], nInd = x@nInd, nTraits = NA_integer_,
        meanG = NA_real_, varG = NA_real_, meanP = NA_real_, varP = NA_real_,
        stringsAsFactors = FALSE)
    } else if (!inherits(x, c("function", "R6")) && is.atomic(x) && length(x) <= 10L) {
      other[[n]] <- data.frame(name = n, class = class(x)[1L],
                               value = paste(format(x), collapse = ", "),
                               stringsAsFactors = FALSE)
    } else if (inherits(x, "SimParam")) {
      other[[n]] <- data.frame(name = n, class = "SimParam",
                               value = sprintf("%d trait(s), %d chromosome(s)", x$nTraits, x$nChr),
                               stringsAsFactors = FALSE)
    }
  }
  results <- if (exists(".bsr_results", envir = env, inherits = FALSE)) get(".bsr_results", envir = env) else NULL
  list(
    pops = if (length(rows)) do.call(rbind, unname(rows)) else NULL,
    other = if (length(other)) do.call(rbind, unname(other)) else NULL,
    results = results
  )
}

worker_init <- function() {
  # Generated scripts call AlphaSimR functions unqualified, as its vignettes do,
  # so the worker attaches AlphaSimR and the packages it depends on.
  for (p in c("methods", "R6", "AlphaSimR")) {
    if (!paste0("package:", p) %in% search()) {
      suppressPackageStartupMessages(attachNamespace(p))
    }
  }
  as.character(utils::packageVersion("AlphaSimR"))
}

#' Run a generated blocksimr script in a fresh R process
#'
#' Runs R code the same way the editor's Run button does: in a separate R
#' process, starting from an empty global environment, and then summarises what
#' the script left behind. Useful for checking an exported script outside the
#' app, or for running a saved simulation from your own code.
#'
#' @param code A character string (or vector of lines) of R code, such as an
#'   exported blocksimr script.
#' @return A list with two elements:
#'   \describe{
#'     \item{`run`}{`ok` (`TRUE` or `FALSE`), `secs`, and on failure `error`,
#'       `call` and `block` (the id of the block that failed).}
#'     \item{`summary`}{`pops`, a data frame with one row per `Pop` or `MapPop`
#'       (size and genetic summaries); `other`, other objects such as `SimParam`;
#'       and `results`, the rows recorded by "track metrics" blocks, or `NULL`.}
#'   }
#' @seealso [launch()]
#' @examples
#' \donttest{
#' code <- "
#' library(AlphaSimR)
#' founders <- quickHaplo(nInd = 50, nChr = 1, segSites = 50)
#' SP <- SimParam$new(founders)
#' SP$addTraitA(nQtlPerChr = 10)
#' SP$setVarE(h2 = 0.5)
#' pop <- newPop(founders)
#' pop <- selectCross(pop, nInd = 10, nCrosses = 50)
#' "
#' res <- run_script(code)
#' res$run$ok
#' res$summary$pops
#' }
#' @export
run_script <- function(code) {
  wr <- worker_run; ws <- worker_summary
  environment(wr) <- globalenv(); environment(ws) <- globalenv()
  callr::r(function(code, worker_run, worker_summary) {
    run <- worker_run(code)
    list(run = run, summary = worker_summary())
  }, args = list(code = paste(code, collapse = "\n"), worker_run = wr, worker_summary = ws))
}
