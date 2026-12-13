app_ui <- function(www) {
  tags <- shiny::tags
  templates <- list_templates(www)
  v <- asset_stamp(www)  # cache-buster: changes whenever an app file changes

  btn <- function(id, label, title, cls = "bsr-btn", icon = NULL, ...) {
    tags$button(id = id, type = "button", class = cls, title = title, `data-icon` = icon, label, ...)
  }
  item <- function(action, icon, label, hint = NULL) {
    tags$button(type = "button", role = "menuitem", `data-action` = action, `data-icon` = icon, label,
                if (!is.null(hint)) tags$span(class = "bsr-menu-hint", hint))
  }

  # A pane with a flat tab strip (RStudio-style). `tabs` is a named list of contents.
  pane <- function(id, tabs) {
    ids <- paste0(id, "-", gsub("[^a-z]", "", tolower(names(tabs))))
    tags$div(class = "bsr-tabbed", id = id,
      tags$div(class = "bsr-tabstrip", role = "tablist",
        lapply(seq_along(tabs), function(i)
          tags$button(type = "button", role = "tab", id = paste0(ids[i], "-tab"),
                      class = if (i == 1) "bsr-tab active" else "bsr-tab",
                      `data-target` = ids[i], title = names(tabs)[i], names(tabs)[i]))),
      tags$div(class = "bsr-tabbody",
        lapply(seq_along(tabs), function(i)
          tags$div(id = ids[i], role = "tabpanel",
                   class = if (i == 1) "bsr-tabpanel active" else "bsr-tabpanel",
                   tabs[[i]])))
    )
  }

  topbar <- tags$header(
    id = "bsr-topbar",
    tags$div(class = "bsr-brand",
      tags$img(src = "bsr/img/mark.svg", alt = "", width = 20, height = 23),
      tags$b("blocksimr"), tags$span("AlphaSimR block editor")),
    tags$div(class = "bsr-sep"),
    btn("bsr-new", "New\u2026", "New project from a template (Ctrl+N)", icon = "new"),
    btn("bsr-open", "Open\u2026", "Open a .bsim project file (Ctrl+O)", icon = "open"),
    btn("bsr-save", "Save", "Save the project (Ctrl+S; Ctrl+Shift+S: save as)", icon = "save"),
    tags$div(class = "bsr-menu-wrap",
      btn("bsr-export", "Export", "Save the R script, results, plots or R objects", icon = "export",
          `aria-haspopup` = "true"),
      tags$div(id = "bsr-export-menu", class = "bsr-menu", role = "menu",
        item("script", "export", "R script", ".R"),
        item("diagram-svg", "diagram", "Scheme diagram", ".svg"),
        item("diagram-png", "diagram", "Scheme diagram", ".png"),
        tags$div(class = "bsr-menu-label", "From the last run"),
        item("metrics", "csv", "Tracked metrics", ".csv"),
        item("pops", "pop", "Population summary", ".csv"),
        item("individuals", "csv", "Individual records", ".csv"),
        item("plot-png", "plotfile", "Current plot", ".png"),
        item("plot-svg", "plotfile", "Current plot", ".svg"),
        item("objects", "rdata", "R objects", ".RData"),
        tags$div(class = "bsr-menu-sep"),
        item("bundle", "zip", "Everything", ".zip"))),
    tags$div(class = "bsr-sep"),
    btn("bsr-undo", NULL, "Undo (Ctrl+Z)", "bsr-btn bsr-icon-btn", icon = "undo", `aria-label` = "Undo", disabled = NA),
    btn("bsr-redo", NULL, "Redo (Ctrl+Y)", "bsr-btn bsr-icon-btn", icon = "redo", `aria-label` = "Redo", disabled = NA),
    tags$div(class = "bsr-sep"),
    tags$label(class = "bsr-check", title = "Show every AlphaSimR argument on the blocks, not only the essential ones",
      tags$input(type = "checkbox", id = "bsr-advanced"), "All arguments"),
    tags$input(id = "bsr-file", type = "file", accept = ".bsim,.json", style = "display:none"),
    tags$div(class = "bsr-spacer"),
    btn("bsr-problems", "", "Show the next problem", "bsr-btn bsr-problems", style = "display:none"),
    tags$span(id = "bsr-status", class = "bsr-status", `data-state` = "busy", "Starting R\u2026"),
    tags$div(class = "bsr-menu-wrap",
      btn("bsr-help", "Help", "Start page, tour, lessons and shortcuts", "bsr-btn", icon = "help", `aria-haspopup` = "true"),
      tags$div(id = "bsr-help-menu", class = "bsr-menu", role = "menu",
        item("welcome", "home", "Start page"),
        item("tour", "tour", "Take the guided tour"),
        item("lessons", "lesson", "Lessons\u2026"),
        item("keys", "keys", "Keyboard shortcuts"),
        tags$div(class = "bsr-menu-sep"),
        item("about", "about", "About blocksimr"))),
    btn("bsr-stop", "Stop", "Stop the running simulation", "bsr-btn bsr-stop", icon = "stop"),
    btn("bsr-run", "Run", "Run the simulation (Ctrl+Enter)", "bsr-btn bsr-run", icon = "run")
  )

  top <- pane("pane-top", list(
    "Properties" = tags$div(id = "bsr-props", class = "bsr-scroll bsr-props"),
    "Metrics" = tags$div(id = "bsr-metrics", class = "bsr-scroll bsr-props"),
    "R Code" = tags$pre(id = "bsr-rcode", class = "bsr-scroll bsr-code"),
    "Diagram" = tags$div(id = "bsr-diagram", class = "bsr-fill bsr-diagram"),
    "Console" = tags$pre(id = "bsr-console", class = "bsr-scroll bsr-code bsr-console")
  ))

  bottom <- pane("pane-bottom", list(
    "Plots" = tags$div(class = "bsr-fill bsr-plotwrap",
                       tags$div(id = "bsr-plotbar", class = "bsr-toolbar"),
                       tags$div(id = "bsr-plot-empty", class = "bsr-empty",
                         "No results yet. Add a \u201ctrack metrics\u201d block (Measure) inside the loop and press Run."),
                       tags$div(id = "bsr-plot")),
    "Populations" = tags$div(class = "bsr-scroll bsr-tables",
                             shiny::tableOutput("pops_table"),
                             shiny::tableOutput("other_table"))
  ))

  bslib::page(
    title = "blocksimr",
    theme = bslib::bs_theme(version = 5, primary = "#2E7D32"),
    tags$head(tags$link(rel = "stylesheet", href = paste0("bsr/css/app.css?v=", v)),
              tags$link(rel = "icon", type = "image/png", href = "bsr/img/favicon.png")),
    tags$div(id = "bsr-app",
      topbar,
      tags$div(id = "bsr-main",
        tags$div(id = "bsr-editor", class = "bsr-box", tags$div(id = "blocklyDiv")),
        tags$div(id = "bsr-gutter-v", class = "bsr-gutter bsr-gutter-v", title = "Drag to resize"),
        tags$div(id = "bsr-right",
          tags$div(id = "bsr-pane-top", class = "bsr-box", top),
          tags$div(id = "bsr-gutter-h", class = "bsr-gutter bsr-gutter-h", title = "Drag to resize"),
          tags$div(id = "bsr-pane-bottom", class = "bsr-box", bottom)
        )
      )
    ),
    tags$div(id = "bsr-modal-root"),
    tags$script(id = "bsr-info", type = "application/json",
                shiny::HTML(jsonlite::toJSON(app_info(), auto_unbox = TRUE))),
    tags$script(id = "bsr-templates", type = "application/json",
                shiny::HTML(jsonlite::toJSON(templates, auto_unbox = TRUE))),
    tags$script(src = "bsr/blockly/blockly_compressed.js"),
    tags$script(src = "bsr/blockly/blocks_compressed.js"),
    tags$script(src = "bsr/blockly/msg/en.js"),
    tags$script(src = "bsrplotly/plotly-latest.min.js"),
    lapply(c("spec", "icons", "blocks", "generator_r", "recipes", "validate", "toolbox", "layout", "ui",
             "metrics", "plots", "plotedit", "props", "diagram", "templates", "tour", "lessons", "multiselect", "founderforge", "bridge", "export"),
           function(f) tags$script(src = sprintf("bsr/js/%s.js?v=%s", f, v)))
  )
}

# Versions and machine facts shown on the start page and in About.
app_info <- function() {
  ver <- function(p) tryCatch(as.character(utils::packageVersion(p)), error = function(e) "")
  list(app = ver("blocksimr"), alphasimr = ver("AlphaSimR"), shiny = ver("shiny"),
       plotly = ver("plotly"), r = paste(R.version$major, R.version$minor, sep = "."),
       cores = tryCatch(parallel::detectCores(logical = TRUE), error = function(e) NA),
       platform = utils::sessionInfo()$running %||% R.version$platform)
}

asset_stamp <- function(www) {
  files <- list.files(file.path(www, c("js", "css")), full.names = TRUE)
  info <- file.info(files)
  sprintf("%s-%x", utils::packageVersion("blocksimr"),
          as.integer(sum(as.numeric(info$mtime) %% 1e6) + sum(info$size)) %% .Machine$integer.max)
}

list_templates <- function(www) {
  files <- list.files(file.path(www, "templates"), pattern = "\\.bsim$", full.names = TRUE)
  rows <- lapply(files, function(f) {
    x <- tryCatch(jsonlite::read_json(f), error = function(e) NULL)
    if (is.null(x)) return(NULL)
    list(file = basename(f), title = x$title %||% basename(f), description = x$description %||% "",
         level = x$level %||% "", order = x$order %||% 99, learn = unlist(x$learn),
         illustration = x$illustration)
  })
  rows <- Filter(Negate(is.null), rows)
  rows[order(vapply(rows, function(r) as.numeric(r$order), 0))]
}

`%||%` <- function(a, b) if (is.null(a)) b else a
