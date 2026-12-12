<img src="man/figures/logo.png" align="right" width="140" alt="blocksimr logo">

# blocksimr

**A visual block editor for designing breeding-program simulations in AlphaSimR.**

blocksimr is a block-based editor for [AlphaSimR](https://cran.r-project.org/package=AlphaSimR).
A breeding program is composed from blocks for founders, traits, crosses, selection, genomic
prediction and loops over cycles. blocksimr generates the equivalent AlphaSimR script, runs it in a
background R session and plots the results. No R programming is required; the generated script is
shown in full and can be exported and run without blocksimr.

![The blocksimr start page](man/figures/start-page.png)

## Features

- **Blocks for AlphaSimR functions**: founders, simulation settings, traits, crossing, selection,
  genomic prediction and measurement. Every block shows AlphaSimR's own help for its arguments.
- **Recipe blocks** for whole steps (set up a population, cycles of phenotypic or genomic selection,
  random mating). Right-click → *Unpack* replaces a recipe with the blocks it is made of.
- **Your own founders**: a "founders from a FounderForge run" block loads marker data prepared with [FounderForge](https://github.com/ebenogoe/FounderForge) (VCF, HapMap, numeric or PLINK), with the traits defined there; FounderForge can be opened from the Founders palette.
- **Select several blocks** with Shift+drag (or Shift+click, Ctrl+A) to move, copy or delete them together.
- **Live R code**, and **Export** for a stand-alone script that runs with AlphaSimR alone.
- **Export results** of the last run: tracked metrics, population summaries and individual records (CSV), the plot (PNG or SVG), the R objects (.RData), or everything in one .zip with a README.
- **Tracked metrics** (genetic mean and variance, heritability, Ne, heterozygosity, prediction
  accuracy and more), plotted per cycle, with earlier runs kept for comparison.
- **Plot editor** for titles, axis labels, typeface and text sizes (pt), grid and axes, series colours
  and line styles, legend position, and the exported figure size (inches) and resolution (dpi).
- **Problem checks** before running, and run-time errors traced back to the block that caused them.
- **Templates, a guided tour and hands-on lessons** for first-time users.

## Installation

blocksimr needs R (≥ 4.1) and a web browser; Microsoft Edge or Google Chrome gives an app-like window.

```r
# install.packages("remotes")
remotes::install_github("ebenogoe/blocksimr")
```

While the repository is private, `install_github()` needs a GitHub token with access to it
(`auth_token = gitcreds::gitcreds_get()$password`, or set `GITHUB_PAT`).

## Getting started

```r
blocksimr::launch()
```

The start page offers templates, a two-minute tour and lessons. Press **Run** (Ctrl+Enter) to simulate.

## Reproducibility

With *same results every run* ticked on the start block, the script sets a random seed and runs
AlphaSimR on one thread, so every run gives identical numbers. Untick it for independent replicates.
Project files (`.bsim`) store blocks and settings as plain JSON; exported scripts are the exact record
of what was simulated.

## Citation

If you publish results obtained with blocksimr, please cite AlphaSimR:

> Gaynor RC, Gorjanc G, Hickey JM (2021). AlphaSimR: an R package for breeding program simulations.
> *G3 Genes|Genomes|Genetics* 11(2): jkaa017. <https://doi.org/10.1093/g3journal/jkaa017>

## Author

Ebenezer Ogoe, Department of Agronomy and Horticulture, University of Nebraska-Lincoln
(Rice Lab, Dr Brian Rice). blocksimr was built to make breeding simulations accessible to
people who do not write R.

## Licence

GPL (≥ 3). Includes [Blockly](https://github.com/google/blockly) (Apache 2.0) and
[Lucide](https://lucide.dev) icons (ISC); plots use plotly.js (MIT) through the plotly R package.
