#' Build the blocksimr Shiny app object
#'
#' Returns the block editor as a Shiny app object without starting it. Use this
#' to serve the editor yourself, for example with [shiny::runApp()] on a chosen
#' host, or to deploy it to Shiny Server. Most users want [launch()] instead.
#'
#' @return A `shiny.appobj`.
#' @seealso [launch()]
#' @examples
#' app <- blocksimr_app()
#' class(app)
#' \dontrun{
#' shiny::runApp(app, port = 8790)
#' }
#' @export
blocksimr_app <- function() {
  www <- system.file("app", "www", package = "blocksimr")
  if (!nzchar(www)) stop("Cannot find the app files (inst/app/www). Is blocksimr installed?")
  shiny::addResourcePath("bsr", www)
  # plotly.js ships with the plotly R package: no CDN needed.
  shiny::addResourcePath("bsrplotly", system.file("htmlwidgets", "lib", "plotlyjs", package = "plotly"))
  shiny::shinyApp(ui = function(req) app_ui(www), server = app_server)
}

#' Launch the block editor
#'
#' Opens the editor in its own window (Microsoft Edge in app mode on Windows, so
#' there are no browser tabs or address bar). Falls back to the default browser.
#'
#' Simulations run in a separate background R session, so the editor stays
#' responsive and a running simulation can be stopped. On Windows, closing the
#' editor window also stops the app.
#'
#' @param port Port to serve on. `NULL` picks a free one.
#' @param browser `TRUE` for an app window, `FALSE` to only serve (e.g. for testing).
#' @return Called for its side effect; does not return until the app is stopped.
#' @seealso [blocksimr_app()], [run_script()]
#' @examples
#' if (interactive()) {
#'   launch()
#' }
#' @export
launch <- function(port = NULL, browser = TRUE) {
  app <- blocksimr_app()
  opener <- FALSE
  if (isTRUE(browser)) {
    edge <- find_edge()
    opener <- if (!is.null(edge)) {
      options(blocksimr.stop_on_close = TRUE)
      function(url) system2(edge, c(paste0("--app=", url), "--new-window"), wait = FALSE)
    } else {
      TRUE
    }
  }
  shiny::runApp(app, port = port, launch.browser = opener)
}

find_edge <- function() {
  if (.Platform$OS.type != "windows") return(NULL)
  cands <- c(
    file.path(Sys.getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
    file.path(Sys.getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
    file.path(Sys.getenv("LOCALAPPDATA"), "Microsoft", "Edge", "Application", "msedge.exe")
  )
  hit <- cands[file.exists(cands)]
  if (length(hit)) hit[1L] else NULL
}

# plotly is used only for the plotly.js files it ships (see blocksimr_app()), which
# R CMD check cannot see; this reference tells it the import is intended.
ignore_unused_imports <- function() plotly::plot_ly
