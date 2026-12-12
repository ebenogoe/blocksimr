app_server <- function(input, output, session) {
  runner <- new_runner()
  last <- shiny::reactiveVal(NULL)       # list(result, summary) of the last finished run
  running <- shiny::reactiveVal(FALSE)
  runs <- list()                          # recent runs with results, newest last
  run_count <- 0L
  max_runs <- 10L
  app_version <- as.character(utils::packageVersion("blocksimr"))

  send_status <- function(text, state) {
    session$sendCustomMessage("bsr_status", list(text = text, state = state,
      alphasimr = runner$version(), app = app_version))
  }
  send_runs <- function(ok = TRUE) {
    session$sendCustomMessage("bsr_results", list(ok = ok, runs = unname(runs)))
  }

  # Start the worker after the page is up, so the window appears immediately.
  shiny::observeEvent(input$bsr_ready, {
    send_status("Starting R\u2026", "busy")
    ok <- tryCatch({ runner$start(); TRUE }, error = function(e) {
      send_status(paste("R worker failed:", conditionMessage(e)), "error"); FALSE
    })
    if (ok) send_status(sprintf("Ready \u00b7 AlphaSimR %s", runner$version()), "idle")
  }, once = TRUE)

  session$onSessionEnded(function() {
    runner$close()
    if (isTRUE(getOption("blocksimr.stop_on_close"))) shiny::stopApp()
  })

  shiny::observeEvent(input$bsr_run, {
    code <- input$bsr_run$code
    if (is.null(code) || !nzchar(code)) return()
    if (runner$is_busy()) return()
    session$sendCustomMessage("bsr_console", list(clear = TRUE,
      text = sprintf("> Run started %s\n", format(Sys.time(), "%H:%M:%S"))))
    if (isTRUE(runner$run(code))) {
      running(TRUE)
      send_status("Running\u2026", "busy")
      session$sendCustomMessage("bsr_tab", list(id = "pane-top-console"))
    }
  })

  shiny::observeEvent(input$bsr_stop, {
    runner$stop()
    send_status("Stopping\u2026", "busy")
  })

  shiny::observeEvent(input$bsr_clear_history, {
    if (length(runs) > 1) runs <<- utils::tail(runs, 1)
  })

  # Poll the worker while a run is in progress: stream output, pick up the result.
  shiny::observe({
    if (!running()) return()
    shiny::invalidateLater(150)
    p <- runner$poll()
    if (nzchar(p$out)) session$sendCustomMessage("bsr_console", list(text = gsub("\r", "", p$out, fixed = TRUE)))
    if (!isTRUE(p$done)) return()

    running(FALSE)
    res <- p$result
    if (isTRUE(res$ok)) {
      msg <- sprintf("\n> Finished in %.1f s\n", res$secs)
      send_status(sprintf("Finished in %.1f s", res$secs), "idle")
    } else if (isTRUE(res$stopped)) {
      msg <- "\n> Stopped.\n"
      send_status("Stopped", "idle")
    } else {
      where <- if (!is.null(res$call) && nzchar(res$call)) paste0(" in ", res$call) else ""
      msg <- sprintf("\n> Error%s:\n  %s\n", where, res$error)
      send_status("Error - see Console", "error")
      if (!is.null(res$block)) {
        session$sendCustomMessage("bsr_error_block", list(id = res$block, message = res$error))
      }
    }
    session$sendCustomMessage("bsr_console", list(text = msg, error = !isTRUE(res$ok)))
    last(list(result = res, summary = p$summary))

    results <- p$summary$results
    if (!is.null(results) && nrow(results) > 0) {
      run_count <<- run_count + 1L
      runs[[length(runs) + 1L]] <<- list(
        id = run_count,
        label = sprintf("Run %d (%s)%s", run_count, format(Sys.time(), "%H:%M"),
                        if (isTRUE(res$ok)) "" else " - incomplete"),
        results = results)
      if (length(runs) > max_runs) runs <<- utils::tail(runs, max_runs)
      session$sendCustomMessage("bsr_tab", list(id = "pane-bottom-plots"))
    }
    send_runs(isTRUE(res$ok))
  })

  output$pops_table <- shiny::renderTable({
    shiny::req(last()$summary$pops)
  }, striped = TRUE, hover = TRUE, digits = 4, na = "")

  output$other_table <- shiny::renderTable({
    shiny::req(last()$summary$other)
  }, striped = TRUE, hover = TRUE, na = "")
}
