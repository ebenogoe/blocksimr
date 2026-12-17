# A persistent background R session that runs generated scripts without freezing
# the UI. Output is streamed through pipes; Stop sends an interrupt, and ends the
# session if the run has not stopped `grace` seconds later.

new_runner <- function(grace = 3) {
  rs <- NULL
  busy <- FALSE
  stop_at <- NULL  # when Stop was pressed
  alphasimr_version <- NA_character_

  start <- function() {
    opts <- callr::r_session_options(stdout = "|", stderr = "|")
    rs <<- callr::r_session$new(options = opts, wait = TRUE)
    alphasimr_version <<- tryCatch(rs$run(worker_init), error = function(e) NA_character_)
    busy <<- FALSE
    invisible(TRUE)
  }

  ensure <- function() {
    if (is.null(rs) || !rs$is_alive()) start()
  }

  run <- function(code) {
    ensure()
    if (busy) return(FALSE)
    rs$call(worker_run, list(code))
    busy <<- TRUE
    stop_at <<- NULL
    TRUE
  }

  # Returns new output since last poll and, once finished, the run result + summary.
  poll <- function() {
    if (is.null(rs)) return(list(out = "", done = FALSE))
    out <- paste0(rs$read_output(), rs$read_error())
    if (!busy) return(list(out = out, done = FALSE))
    if (!rs$is_alive()) {
      busy <<- FALSE
      return(list(out = out, done = TRUE,
                  result = list(ok = FALSE, error = "The R worker stopped unexpectedly and will be restarted."),
                  summary = NULL))
    }
    if (rs$poll_process(0) != "ready") {
      if (is.null(stop_at) || as.numeric(difftime(Sys.time(), stop_at, units = "secs")) < grace) {
        return(list(out = out, done = FALSE))
      }
      # Interrupts do not reach every run: some code ignores them, and so does R
      # when the program that started it does. The next run starts a new session.
      rs$kill()
      busy <<- FALSE
      return(list(out = out, done = TRUE, result = list(ok = FALSE, stopped = TRUE, error = "Stopped."),
                  summary = NULL))
    }
    msg <- rs$read()
    if (is.null(msg)) return(list(out = out, done = FALSE))
    busy <<- FALSE
    out <- paste0(out, rs$read_output(), rs$read_error())
    result <- if (!is.null(msg$error)) {
      interrupted <- inherits(msg$error, "callr_timeout_error") ||
        grepl("interrupt", conditionMessage(msg$error), ignore.case = TRUE)
      list(ok = FALSE, stopped = interrupted,
           error = if (interrupted) "Stopped." else conditionMessage(msg$error))
    } else {
      msg$result
    }
    summary <- tryCatch(rs$run(worker_summary), error = function(e) NULL)
    list(out = out, done = TRUE, result = result, summary = summary)
  }

  # Call a worker function on what the last run left behind (for exports).
  call_fn <- function(fn, args = list()) {
    if (is.null(rs) || !rs$is_alive()) stop("No results to export yet: run the simulation first.")
    if (busy) stop("A simulation is running. Export again when it has finished.")
    rs$run(fn, args)
  }

  stop_run <- function() {
    if (!is.null(rs) && busy) {
      if (is.null(stop_at)) stop_at <<- Sys.time()
      rs$interrupt()
    }
    invisible(TRUE)
  }

  close <- function() {
    if (!is.null(rs)) try(rs$close(), silent = TRUE)
    rs <<- NULL
    busy <<- FALSE
  }

  list(start = start, run = run, poll = poll, stop = stop_run, close = close, call = call_fn,
       is_busy = function() busy,
       version = function() alphasimr_version)
}
