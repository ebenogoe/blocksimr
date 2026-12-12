#' blocksimr: block-based editor for AlphaSimR breeding simulations
#'
#' Build 'AlphaSimR' breeding program simulations by snapping blocks together.
#' Every block stands for real 'AlphaSimR' code: the editor shows the generated
#' R script as you build, runs it in a background R session, and plots the
#' tracked metrics. The script can be exported and run without blocksimr.
#'
#' Start the editor with [launch()]. Projects are saved as `.bsim` files, and
#' an exported script can be checked from R with [run_script()].
#'
#' @keywords internal
"_PACKAGE"
