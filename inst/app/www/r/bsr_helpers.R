# ---- blocksimr helpers -------------------------------------------------------
# Used by the "track metrics" and "record" blocks. They keep a tidy results table
# (.bsr_results) with one row per metric, series, step and trait.

.bsr_results <- data.frame(stat = character(), series = character(), step = integer(),
                           trait = integer(), value = numeric())
.bsr_state <- new.env()  # per-series memory: step counters, heterozygosity history

# Allele frequencies at all segregating sites
.bsr_freq <- function(pop) colMeans(pullSegSiteGeno(pop)) / pop@ploidy

# Expected heterozygosity (gene diversity), averaged over segregating sites
.bsr_he <- function(pop) { p <- .bsr_freq(pop); mean(2 * p * (1 - p)) }

.bsr_permat <- function(x) if (is.matrix(x)) diag(x) else x

# One metric for one population. Per-trait metrics return one value per trait.
.bsr_metric <- function(name, pop, series = "pop") {
  key <- paste0("he.", series)
  switch(name,
    meanG = meanG(pop),
    varG = .bsr_permat(varG(pop)),
    varA = .bsr_permat(varA(pop)),
    genicVarA = genicVarA(pop),
    meanP = meanP(pop),
    varP = .bsr_permat(varP(pop)),
    h2 = .bsr_permat(varA(pop)) / .bsr_permat(varP(pop)),
    meanEBV = if (ncol(pop@ebv)) meanEBV(pop) else NA_real_,
    accuracy = if (ncol(pop@ebv)) {
      vapply(seq_len(min(ncol(pop@gv), ncol(pop@ebv))), function(i)
        suppressWarnings(stats::cor(pop@gv[, i], pop@ebv[, i])), numeric(1))
    } else NA_real_,
    nInd = nInd(pop),
    He = .bsr_he(pop),
    MAF = { p <- .bsr_freq(pop); mean(pmin(p, 1 - p)) },
    fixedSites = { p <- .bsr_freq(pop); mean(p == 0 | p == 1) },
    fixedQTL = vapply(seq_len(pop@nTraits), function(i) {
      p <- colMeans(pullQtlGeno(pop, trait = i)) / pop@ploidy
      mean(p == 0 | p == 1)
    }, numeric(1)),
    F = {
      # inbreeding relative to the first time this series was measured: 1 - He / He0
      he <- .bsr_he(pop)
      key0 <- paste0("he0.", series)
      if (is.null(.bsr_state[[key0]])) .bsr_state[[key0]] <- he
      1 - he / .bsr_state[[key0]]
    },
    Ne = {
      # drift-based effective size from the loss of heterozygosity since the previous
      # measurement: dF = 1 - He_t / He_(t-1), Ne = 1 / (2 dF). One measurement per
      # generation is assumed; NA for the first measurement or when He does not fall.
      he <- .bsr_he(pop)
      prev <- .bsr_state[[key]]
      .bsr_state[[key]] <- he
      if (is.null(prev) || prev <= 0) NA_real_ else {
        dF <- 1 - he / prev
        if (dF > 0) 1 / (2 * dF) else NA_real_
      }
    },
    stop("Unknown metric: ", name)
  )
}

.bsr_add <- function(stat, series, step, value) {
  value <- as.numeric(value)
  if (!length(value)) value <- NA_real_
  .bsr_results <<- rbind(.bsr_results, data.frame(
    stat = stat, series = series, step = step, trait = seq_along(value), value = value))
  value
}

# "record <metric> of <pop> for plot": its own step counter per metric and series
.bsr_record <- function(stat, pop, series) {
  k <- paste0("step.", stat, ".", series)
  step <- (if (is.null(.bsr_state[[k]])) 0L else .bsr_state[[k]]) + 1L
  .bsr_state[[k]] <- step
  v <- .bsr_add(stat, series, step, .bsr_metric(stat, pop, series))
  cat(sprintf("%s of %s, step %d: %s\n", stat, series, step, paste(format(v, digits = 4), collapse = ", ")))
  invisible(v)
}

# "track metrics of <pop>": every metric chosen in .bsr_tracked, one step per call
.bsr_track <- function(pop, series) {
  k <- paste0("track.", series)
  step <- (if (is.null(.bsr_state[[k]])) 0L else .bsr_state[[k]]) + 1L
  .bsr_state[[k]] <- step
  shown <- character()
  for (m in .bsr_tracked) {
    v <- .bsr_add(m, series, step, .bsr_metric(m, pop, series))
    shown <- c(shown, sprintf("%s=%s", m, paste(format(v, digits = 4), collapse = "/")))
  }
  cat(sprintf("[%s %d] %s\n", series, step, paste(shown, collapse = "  ")))
  invisible(NULL)
}
# ---- end of blocksimr helpers ---------------------------------------------------
