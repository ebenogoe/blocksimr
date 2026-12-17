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
#' if (interactive()) {
#'   shiny::runApp(app, port = 8790)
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
#' Opens the editor in your default web browser. If that browser is Google
#' Chrome, Microsoft Edge or another Chromium browser, the editor gets a window of
#' its own, with no tabs or address bar. Other browsers (Firefox, Safari) open it
#' in a new tab. On Windows, if the default browser cannot be found, Edge is used.
#' If no browser can be opened on this computer (for example on RStudio Server),
#' the editor opens wherever R would normally show a Shiny app, such as RStudio's
#' viewer.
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
  old <- options(blocksimr.stop_on_close = getOption("blocksimr.stop_on_close"))
  on.exit(options(old), add = TRUE)
  opener <- FALSE
  if (isTRUE(browser)) {
    opener <- function(url) {
      # closing an app window ends the session: stop the app with it. A browser
      # tab is left alone, since a reload also ends the session.
      if (open_window(url)) options(blocksimr.stop_on_close = TRUE)
    }
  }
  shiny::runApp(app, port = port, launch.browser = opener)
}

# Open url in the user's default browser, as an app window (no tabs or address
# bar) when that browser is Chromium-based. RStudio's viewer is the last resort:
# used only when no browser can be opened on this machine (no browser installed,
# no desktop, or RStudio Server, where the browser is on another computer).
# Returns TRUE if an app window was opened.
open_window <- function(url) {
  if (!local_desktop()) return(open_fallback(url))
  app <- tryCatch(app_window(url), error = function(e) NULL)
  if (!is.null(app)) {
    status <- tryCatch(system2(app$cmd, app$args, wait = FALSE, stdout = FALSE, stderr = FALSE),
                       error = function(e) 1L)
    if (identical(as.integer(status), 0L)) return(TRUE)
  }
  if (!open_default(url)) open_fallback(url)
  FALSE
}

# Open url in a tab of the default browser. FALSE if that is not possible.
open_default <- function(url) {
  opened <- tryCatch({
    if (.Platform$OS.type == "windows") {
      get("shell.exec", envir = baseenv())(url) # Windows only: not in base elsewhere
      TRUE
    } else if (Sys.info()[["sysname"]] == "Darwin") {
      identical(as.integer(system2("open", shQuote(url), stdout = FALSE, stderr = FALSE)), 0L)
    } else if (nzchar(Sys.which("xdg-open"))) {
      system2("xdg-open", shQuote(url), wait = FALSE, stdout = FALSE, stderr = FALSE)
      TRUE
    } else {
      FALSE
    }
  }, error = function(e) FALSE, warning = function(w) FALSE)
  isTRUE(opened)
}

# Whether a browser on this computer can show the editor: not on RStudio Server
# (or Posit Workbench), and on Linux only with a graphical desktop.
local_desktop <- function() {
  if (identical(Sys.getenv("RSTUDIO_PROGRAM_MODE"), "server")) return(FALSE)
  if (.Platform$OS.type == "windows" || Sys.info()[["sysname"]] == "Darwin") return(TRUE)
  nzchar(Sys.getenv("DISPLAY")) || nzchar(Sys.getenv("WAYLAND_DISPLAY"))
}

# Last resort: whatever R would normally use, which in RStudio is its viewer.
open_fallback <- function(url) {
  viewer <- getOption("shiny.launch.browser")
  if (is.function(viewer)) viewer(url) else utils::browseURL(url)
  FALSE
}

# The command that opens url as an app window in the user's default browser, as
# list(cmd, args), or NULL when the default browser is not Chromium-based.
app_window <- function(url) {
  flags <- c(paste0("--app=", url), "--new-window")
  if (.Platform$OS.type == "windows") {
    exe <- chromium_browser()
    return(if (is.null(exe)) NULL else list(cmd = exe, args = flags))
  }
  if (Sys.info()[["sysname"]] == "Darwin") {
    id <- default_browser_mac()
    chromium <- c("com.google.chrome", "com.microsoft.edgemac", "com.brave.browser",
                  "com.vivaldi.vivaldi", "org.chromium.chromium")
    if (is.null(id) || !(tolower(id) %in% chromium)) return(NULL)
    return(list(cmd = "open", args = c("-n", "-b", id, "--args", shQuote(flags))))
  }
  exe <- default_browser_linux()
  if (is.null(exe)) NULL else list(cmd = exe, args = shQuote(flags))
}

# Windows: path of the default browser if it is Chromium-based, or NULL. If
# Windows cannot say which browser is the default, Edge (part of Windows) is used.
chromium_browser <- function() {
  default <- default_browser_windows()
  if (!is.null(default)) {
    chromium <- c("chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe", "chromium.exe")
    return(if (tolower(basename(default)) %in% chromium) default else NULL)
  }
  find_edge()
}

# macOS: bundle id of the app that opens https links, or NULL (Safari, the
# system default, has no entry).
default_browser_mac <- function() {
  out <- suppressWarnings(system2("defaults", c("read",
    "com.apple.LaunchServices/com.apple.launchservices.secure", "LSHandlers"),
    stdout = TRUE, stderr = FALSE))
  mac_https_handler(out)
}

# Parse `defaults read ... LSHandlers` output. Splitting at "}" keeps each
# handler's keys together: the nested LSHandlerPreferredVersions dictionary sorts
# before them and closes first.
mac_https_handler <- function(out) {
  entries <- strsplit(paste(out, collapse = " "), "}", fixed = TRUE)[[1]]
  hit <- grep("LSHandlerURLScheme = https;", entries, fixed = TRUE, value = TRUE)
  if (!length(hit)) return(NULL)
  id <- regmatches(hit[1], regexec('LSHandlerRoleAll = "?([^";]+)"?;', hit[1]))[[1]][2]
  if (is.na(id)) NULL else id
}

# Linux: executable of the default browser if it is Chromium-based, or NULL.
default_browser_linux <- function() {
  if (!nzchar(Sys.which("xdg-settings"))) return(NULL)
  desk <- suppressWarnings(system2("xdg-settings", c("get", "default-web-browser"),
                                   stdout = TRUE, stderr = FALSE))
  desk <- sub("\\.desktop$", "", trimws(desk[1]))
  if (is.na(desk) || !grepl("chrom|edge|brave|vivaldi", desk, ignore.case = TRUE)) return(NULL)
  cands <- c(desk, "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
             "microsoft-edge", "microsoft-edge-stable", "brave-browser", "vivaldi-stable")
  paths <- Sys.which(cands)
  paths <- paths[nzchar(paths)]
  if (length(paths)) unname(paths[1]) else NULL
}

# The program Windows opens https links with, or NULL if it cannot be read.
default_browser_windows <- function() {
  tryCatch({
    prog <- utils::readRegistry(
      "Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice",
      hive = "HCU")$ProgId
    cmd <- utils::readRegistry(paste0(prog, "\\shell\\open\\command"), hive = "HCR")[["(Default)"]]
    exe <- sub('^"([^"]+)".*$', "\\1", cmd)
    if (identical(exe, cmd)) exe <- sub("\\s.*$", "", cmd)
    if (file.exists(exe)) exe else NULL
  }, error = function(e) NULL)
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
