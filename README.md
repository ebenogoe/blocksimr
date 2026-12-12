<img src="man/figures/logo.png" align="right" width="140" alt="blocksimr logo">

# blocksimr

**Design, run and compare breeding programs in AlphaSimR without writing a line of R.**

Simulation is how breeders test a scheme before committing years of field work and budget to it.
[AlphaSimR](https://cran.r-project.org/package=AlphaSimR) is the standard tool for that work, but
it is an R package, so many students, breeders and researchers cannot use it unless they also learn
to program.

blocksimr removes that barrier. You assemble a breeding program from visual blocks: founders,
traits, crosses, selection, genomic prediction and breeding cycles. blocksimr generates the
equivalent AlphaSimR script, runs it, and plots the results within seconds. Every block is real
AlphaSimR code, and you can export the full script and run it without blocksimr. Beginners can
start without learning R, and experts are never locked in.

![blocksimr: a genomic versus phenotypic selection program, its generated R code and results](man/figures/main-window.png)

<table>
<tr>
<td align="center"><b>41</b><br>blocks mapped to AlphaSimR functions</td>
<td align="center"><b>16</b><br>genetic metrics tracked per cycle</td>
<td align="center"><b>7</b><br>ready-to-run breeding schemes</td>
<td align="center"><b>0</b><br>lines of R required</td>
</tr>
</table>

## Why it matters

- **Teaching.** Quantitative genetics and breeding courses can let students run selection
  experiments in a single class session: watch genetic variance turn into gain, see drift erode
  diversity in small populations, and see why genomic selection speeds up gain. The first session
  is spent on breeding concepts, not R syntax.
- **Breeding decisions.** Phenotypic or genomic selection? How many parents? How long should the
  cycle be? Breeders can build both schemes side by side, run them from the same founders, and
  compare gain, variance, accuracy and Ne on one plot.
- **Research.** Prototype a scheme in minutes, then hand the exported, commented script to a
  pipeline or a collaborator. The script is the exact record of what was simulated, so it can go
  straight into a methods section.

## Features

### Visual design, real code

Blocks cover founder genomes (`quickHaplo`, `runMacs`, `runMacs2`), simulation settings and traits
(additive, dominance, GxE, epistasis), SNP chips, separate sexes and pedigrees, crossing (random,
selfing, doubled haploids, hybrids), selection (individual, family, within-family, open
pollination, `selectCross`) and genomic prediction (RR-BLUP, EBVs). Blocks connect only where
the code would make sense: a number cannot go into a population input, for example. The **R
Code** tab shows the generated script as you build. **All arguments** reveals every AlphaSimR
option on the blocks, so the app grows with the user.

### AlphaSimR's documentation, built in

Select any block to see the function it calls, each argument with AlphaSimR's own help text, the
value you set, and the exact code the block writes.

<img src="man/figures/block-help.png" alt="Properties pane with AlphaSimR help for selectCross" width="720">

### Run, track and compare

**Run** executes the program in a separate R session, so the window stays responsive and
**Stop** interrupts long runs. A **track metrics** block records any of 16 metrics per cycle:
genetic mean and variance, additive and genic variance, phenotypic mean and variance,
heritability, mean EBV, prediction accuracy, expected heterozygosity, inbreeding, effective
population size, minor allele frequency, fixed sites and QTL, and population size. Earlier runs
can be overlaid to show exactly what one change did. The **Populations** pane summarises every
population in the program, like RStudio's Environment pane.

### Publication-ready figures

A full plot editor sets titles and subtitles, axis titles, metric names, typeface, text sizes in
points, grid lines, axis lines, boxes, ticks, axis ranges, log scales, colour palettes (including
colour-blind-safe Okabe-Ito and greyscale), line and point styles per series, and legend
placement. The preview shows the exact exported figure, sized in inches at the resolution you
choose (6.5 × 4 in at 300 dpi by default). Presets give a journal figure, a serif figure with
boxed axes, or slides in one click.

![The plot editor with a serif, greyscale journal preset](man/figures/plot-editor.png)

### Your own germplasm

Simulated founders are a start, but the most useful question is what happens to *your*
population. blocksimr works with [FounderForge](https://github.com/ebenogoe/FounderForge), which
imports real marker data (VCF, HapMap, numeric or PLINK), performs quality control, and saves an
AlphaSimR founder population. One block loads the run, together with the traits defined in
FounderForge, and the Properties pane confirms what it found. FounderForge opens from the
Founders palette.

![A breeding program built on founders from a FounderForge run](man/figures/founderforge.png)

### Export everything

The **Export** menu saves the R script, tracked metrics, population summaries and individual
records as CSV, the plot as PNG or SVG, all R objects as `.RData`, or everything in one `.zip`
with a README that describes each file.

<img src="man/figures/export-menu.png" alt="The Export menu" width="560">

### Learn by doing

The start page offers seven templates that run as they open: phenotypic recurrent selection,
genetic drift, genomic selection with RR-BLUP, phenotypic versus genomic selection,
doubled-haploid line development, and animal breeding with sires and dams. A guided tour
introduces the interface, and two hands-on lessons take a new user from an empty workspace to
comparing selection methods. **Recipe blocks** pack a whole step (population setup, cycles of
phenotypic or genomic selection, drift) into one block. Right-click → *Unpack* replaces a recipe
with the blocks it is made of, so users can open it up and see how it works.

![The start page](man/figures/start-page.png)

### Built for real work

- **Problem checks before running.** Missing traits, phenotypes that are never simulated,
  selection on EBVs before any have been predicted, empty inputs and similar problems are flagged on the block itself. Errors
  at run time are traced back to the block that caused them.
- **Reproducible by design.** With *same results every run*, the script sets a seed and runs
  AlphaSimR on one thread, so results are identical every run. Untick it for independent replicates.
- **Projects are plain text.** `.bsim` files are JSON (blocks, tracked metrics and plot format),
  small enough to email and suitable for version control.
- **Fast editing.** Select several blocks with Shift+drag, Shift+click or Ctrl+A, then move,
  copy, paste or delete them together. Undo and redo are in the toolbar and on Ctrl+Z / Ctrl+Y.
  The workspace is autosaved.
- **Local and private.** Everything runs in R on your computer. No data leaves the machine.

## Installation

blocksimr needs R (≥ 4.1) and a web browser; Microsoft Edge or Google Chrome gives an app-like window.

```r
# install.packages("remotes")
remotes::install_github("ebenogoe/blocksimr")
```

While the repository is private, `install_github()` needs a GitHub token with access to it
(`auth_token = gitcreds::gitcreds_get()$password`, or set `GITHUB_PAT`). To use your own marker
data, also install FounderForge with `remotes::install_github("ebenogoe/FounderForge")`.

## Getting started

```r
blocksimr::launch()
```

Pick a template on the start page and press **Run** (Ctrl+Enter). The tour and lessons are
under **Help**.

## Under the hood

blocksimr is an R package: a Shiny app with a [Blockly](https://github.com/google/blockly) editor
(the block library behind Scratch), a JavaScript code generator, and a persistent background R
session for simulation. Block definitions and the code generator are plain JavaScript, kept
separate from the R side, so the same editor can later ship as a standalone desktop application.
An automated test suite generates each template's R code and runs it. The package passes
`R CMD check`.

## Citation

If you publish results obtained with blocksimr, please cite AlphaSimR, which does the simulating:

> Gaynor RC, Gorjanc G, Hickey JM (2021). AlphaSimR: an R package for breeding program simulations.
> *G3 Genes|Genomes|Genetics* 11(2): jkaa017. <https://doi.org/10.1093/g3journal/jkaa017>

## Author

Ebenezer Ogoe, Department of Agronomy and Horticulture, University of Nebraska-Lincoln
(Rice Lab, Dr Brian Rice). Questions, ideas and bug reports are welcome on the
[issue tracker](https://github.com/ebenogoe/blocksimr/issues).

## Licence

GPL (≥ 3). Includes [Blockly](https://github.com/google/blockly) (Apache 2.0) and
[Lucide](https://lucide.dev) icons (ISC); plots use plotly.js (MIT) through the plotly R package.
