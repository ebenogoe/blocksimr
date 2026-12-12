# Founder populations prepared with FounderForge (github.com/ebenogoe/FounderForge).
# FounderForge saves each run as a folder:
#   FounderForge_run_<time>/founder_population/founder_pop.rds   (AlphaSimR MapPop)
#   FounderForge_run_<time>/founder_population/sim_param.rds     (SimParam, if traits were defined)
# The "founders from a FounderForge run" block reads these; this file checks a folder,
# opens a folder dialog, and starts FounderForge itself when it is installed.

# Accept the run folder, its founder_population folder, or founder_pop.rds itself.
ff_run_dir <- function(path) {
  path <- sub("[/\\\\]+$", "", path.expand(trimws(path)))
  if (grepl("\\.rds$", path, ignore.case = TRUE)) path <- dirname(path)
  if (tolower(basename(path)) == "founder_population") path <- dirname(path)
  path
}

# What is in a FounderForge run folder: a list the block shows and validates with.
ff_run_info <- function(path) {
  if (is.null(path) || !nzchar(trimws(path))) return(list(ok = FALSE, error = "No folder chosen."))
  run <- ff_run_dir(path)
  fp <- file.path(run, "founder_population", "founder_pop.rds")
  if (!dir.exists(run)) return(list(ok = FALSE, error = paste("Folder not found:", run)))
  if (!file.exists(fp)) {
    return(list(ok = FALSE, error = paste0("Not a FounderForge run: there is no founder_population/founder_pop.rds in ",
                                           basename(run), ". Choose the FounderForge_run_... folder FounderForge wrote.")))
  }
  pop <- tryCatch(readRDS(fp), error = function(e) e)
  if (inherits(pop, "error")) return(list(ok = FALSE, error = paste("Could not read founder_pop.rds:", conditionMessage(pop))))
  if (!methods::is(pop, "MapPop")) return(list(ok = FALSE, error = "founder_pop.rds does not hold an AlphaSimR founder population (MapPop)."))
  info <- list(ok = TRUE, run = gsub("\\\\", "/", normalizePath(run, mustWork = TRUE)), name = basename(run),
               nInd = pop@nInd, nChr = pop@nChr, nLoci = sum(pop@nLoci), ploidy = pop@ploidy,
               hasSP = FALSE, nTraits = 0L, traits = character(), varE = FALSE)
  sp_file <- file.path(run, "founder_population", "sim_param.rds")
  if (file.exists(sp_file)) {
    sp <- tryCatch(readRDS(sp_file), error = function(e) NULL)
    if (inherits(sp, "SimParam")) {
      info$hasSP <- TRUE
      info$nTraits <- as.integer(sp$nTraits)
      info$traits <- as.character(sp$traitNames)
      info$varE <- length(sp$varE) > 0 && any(!is.na(sp$varE))
    }
  }
  info
}

# A native folder dialog. Returns the chosen path, or NULL when cancelled.
ff_choose_dir <- function(start = "") {
  pick <- getOption("blocksimr.choose_dir")  # tests replace the dialog
  if (is.function(pick)) return(pick(start))
  start <- if (nzchar(start) && dir.exists(start)) start else path.expand("~")
  caption <- "Choose a FounderForge run folder (FounderForge_run_...)"
  if (.Platform$OS.type == "windows") {
    res <- utils::choose.dir(default = start, caption = caption)
    return(if (is.na(res)) NULL else res)
  }
  if (requireNamespace("tcltk", quietly = TRUE) && capabilities("tcltk")) {
    res <- tcltk::tclvalue(tcltk::tkchooseDirectory(initialdir = start, title = caption))
    return(if (nzchar(res)) res else NULL)
  }
  stop("No folder dialog is available here: type or paste the folder path instead.")
}

# Start FounderForge in its own background R session (once) and open its window.
ff_state <- new.env(parent = emptyenv())

ff_launch <- function() {
  if (!requireNamespace("FounderForge", quietly = TRUE)) return(list(ok = FALSE, installed = FALSE))
  edge <- find_edge()
  open_url <- function(url) {
    if (!is.null(edge)) system2(edge, c(paste0("--app=", url), "--new-window"), wait = FALSE)
    else utils::browseURL(url)
  }
  if (!is.null(ff_state$proc) && ff_state$proc$is_alive()) {
    open_url(ff_state$url)
    return(list(ok = TRUE, installed = TRUE, reused = TRUE))
  }
  port <- free_port()
  ff_state$url <- sprintf("http://127.0.0.1:%d", port)
  # run_app() returns a Shiny app object (golem); runApp() serves it
  ff_state$proc <- callr::r_bg(function(port) {
    shiny::runApp(FounderForge::run_app(), port = port, host = "127.0.0.1", launch.browser = FALSE)
  }, args = list(port = port), supervise = TRUE)
  # wait until it answers, then open the window
  for (i in 1:100) {
    up <- tryCatch({ con <- socketConnection("127.0.0.1", port, open = "r+", timeout = 1); close(con); TRUE },
                   error = function(e) FALSE, warning = function(w) FALSE)
    if (up) break
    if (!ff_state$proc$is_alive()) return(list(ok = FALSE, installed = TRUE, error = "FounderForge stopped while starting."))
    Sys.sleep(0.1)
  }
  open_url(ff_state$url)
  list(ok = TRUE, installed = TRUE, reused = FALSE)
}

free_port <- function() {
  for (p in sample(20000:39999, 30)) {
    ok <- tryCatch({ s <- serverSocket(p); close(s); TRUE }, error = function(e) FALSE, warning = function(w) FALSE)
    if (ok) return(p)
  }
  stop("No free port found for FounderForge.")
}
