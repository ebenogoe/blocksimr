/* Plots pane: draws tracked metrics with plotly.js and lets the user customise the
 * plot. Settings live in BSR.settings.plot and are saved with the project. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;
  const PALETTE = ['#1f6fb2', '#c2410c', '#2e7d32', '#7b3fa0', '#b8860b', '#0f8a8a', '#a3324d', '#5d6d7e'];

  BSR.runs = [];
  BSR.PLOT_DEFAULTS = { metrics: null, series: null, layout: 'panels', sharedY: false, points: true,
    history: false, allTraits: true, title: '', xlab: 'Cycle', style: {} };

  const bar = document.getElementById('bsr-plotbar');
  const plotEl = document.getElementById('bsr-plot');
  const emptyEl = document.getElementById('bsr-plot-empty');

  bar.innerHTML =
    '<div class="bsr-menu-wrap"><button type="button" class="bsr-btn bsr-tb" id="bsr-pm-metrics" title="Choose the metrics to plot">' + BSR.icon('metrics') + '<span class="bsr-tb-label">Metrics</span>' + BSR.icon('caret', 'bsr-caret') + '</button>' +
    '<div class="bsr-menu bsr-checklist" id="bsr-pm-metrics-menu"></div></div>' +
    '<div class="bsr-menu-wrap"><button type="button" class="bsr-btn bsr-tb" id="bsr-pm-series" title="Choose the populations to plot">' + BSR.icon('series') + '<span class="bsr-tb-label">Series</span>' + BSR.icon('caret', 'bsr-caret') + '</button>' +
    '<div class="bsr-menu bsr-checklist" id="bsr-pm-series-menu"></div></div>' +
    '<div class="bsr-seg" role="group" aria-label="Layout">' +
    '<button type="button" class="bsr-btn bsr-tb" data-layout="panels" title="One panel per metric">' + BSR.icon('panels') + '<span class="bsr-tb-label">Panels</span></button>' +
    '<button type="button" class="bsr-btn bsr-tb" data-layout="single" title="All metrics on one chart">' + BSR.icon('single') + '<span class="bsr-tb-label">One chart</span></button></div>' +
    '<div class="bsr-menu-wrap"><button type="button" class="bsr-btn bsr-tb" id="bsr-pm-opts" title="Plot options">' + BSR.icon('options') + '<span class="bsr-tb-label">Options</span>' + BSR.icon('caret', 'bsr-caret') + '</button>' +
    '<div class="bsr-menu bsr-form" id="bsr-pm-opts-menu">' +
    '<label class="bsr-check"><input type="checkbox" data-opt="points"> Show points</label>' +
    '<label class="bsr-check"><input type="checkbox" data-opt="sharedY"> Same y-axis range in all panels</label>' +
    '<label class="bsr-check"><input type="checkbox" data-opt="allTraits"> Show every trait (multi-trait runs)</label>' +
    '<label class="bsr-check"><input type="checkbox" data-opt="history"> Show previous runs (dashed) for comparison</label>' +
    '<div class="bsr-row"><button type="button" class="bsr-btn bsr-outline" id="bsr-pm-clear">Clear run history</button></div>' +
    '</div></div>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-pm-format" title="Edit titles, labels, fonts, axes, colours and figure size">' + BSR.icon('format') + '<span class="bsr-tb-label">Format…</span></button>' +
    '<span class="bsr-spacer"></span>' +
    '<span class="bsr-runlabel" id="bsr-runlabel"></span>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-pm-png" title="Save the plot as a PNG image">' + BSR.icon('image') + '<span class="bsr-tb-label">PNG</span></button>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-pm-csv" title="Save the plotted numbers as CSV">' + BSR.icon('table') + '<span class="bsr-tb-label">CSV</span></button>';

  bar.querySelectorAll('button[title]').forEach((btn) => btn.setAttribute('aria-label', btn.title));

  const S = () => (BSR.settings && BSR.settings.plot) || BSR.PLOT_DEFAULTS;
  const $ = (id) => document.getElementById(id);

  // ---- data helpers ----------------------------------------------------------------
  function rows(run) {
    const r = run.results || {};
    const n = (r.stat || []).length;
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({ stat: r.stat[i], series: r.series[i], step: r.step[i], trait: r.trait[i],
        value: r.value[i] == null ? null : r.value[i] });
    }
    return out;
  }
  const uniq = (xs) => xs.filter((x, i) => xs.indexOf(x) === i);
  const current = () => BSR.runs.length ? BSR.runs[BSR.runs.length - 1] : null;

  function available() {
    const all = [];
    BSR.runs.forEach((r) => rows(r).forEach((x) => all.push(x)));
    const order = BSR.METRICS.map((m) => m.id);
    const stats = uniq(all.map((x) => x.stat)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return { stats: stats, series: uniq(all.map((x) => x.series)) };
  }

  // ---- toolbar ----------------------------------------------------------------------
  function checklist(menu, items, selected, key) {
    menu.innerHTML = items.length ? items.map((it) =>
      '<label class="bsr-check"><input type="checkbox" value="' + esc(it.id) + '"' +
      (!selected || selected.indexOf(it.id) >= 0 ? ' checked' : '') + '> ' + esc(it.label) + '</label>').join('') +
      '<div class="bsr-row"><button type="button" class="bsr-btn bsr-outline" data-all="1">All</button>' +
      '<button type="button" class="bsr-btn bsr-outline" data-all="0">None</button></div>'
      : '<div class="bsr-muted">Nothing to choose yet.</div>';
    menu.onchange = () => {
      const ids = Array.from(menu.querySelectorAll('input:checked')).map((x) => x.value);
      S()[key] = ids.length === items.length ? null : ids;
      changed();
    };
    menu.onclick = (e) => {
      if (!e.target.dataset.all) return;
      S()[key] = e.target.dataset.all === '1' ? null : [];
      syncToolbar();
      changed();
    };
  }

  function syncToolbar() {
    const av = available();
    checklist($('bsr-pm-metrics-menu'), av.stats.map((s) => ({ id: s, label: BSR.metricLabel(s) })), S().metrics, 'metrics');
    checklist($('bsr-pm-series-menu'), av.series.map((s) => ({ id: s, label: s })), S().series, 'series');
    bar.querySelectorAll('[data-layout]').forEach((b) => b.classList.toggle('pressed', b.dataset.layout === S().layout));
    bar.querySelectorAll('#bsr-pm-opts-menu [data-opt]').forEach((el) => {
      const v = S()[el.dataset.opt];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v || '';
    });
    const cur = current();
    const rl = $('bsr-runlabel');
    rl.textContent = cur ? cur.label + (BSR.runs.length > 1 ? ' · ' + BSR.runs.length + ' runs kept' : '') : '';
    rl.title = rl.textContent;
  }

  BSR.ui.menu($('bsr-pm-metrics'), $('bsr-pm-metrics-menu'));
  BSR.ui.menu($('bsr-pm-series'), $('bsr-pm-series-menu'));
  BSR.ui.menu($('bsr-pm-opts'), $('bsr-pm-opts-menu'));
  bar.querySelectorAll('[data-layout]').forEach((b) => b.addEventListener('click', () => {
    S().layout = b.dataset.layout;
    syncToolbar();
    changed();
  }));
  $('bsr-pm-opts-menu').addEventListener('input', (e) => {
    const k = e.target.dataset.opt;
    if (!k) return;
    S()[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    changed();
  });
  $('bsr-pm-clear').addEventListener('click', () => {
    if (BSR.runs.length > 1) BSR.runs = BSR.runs.slice(-1);
    if (window.Shiny) Shiny.setInputValue('bsr_clear_history', Date.now(), { priority: 'event' });
    BSR.ui.closeMenus();
    syncToolbar();
    BSR.drawPlot();
  });

  function changed() {
    BSR.drawPlot();
    BSR.onSettingsChanged({ plotOnly: true });
  }

  // ---- drawing --------------------------------------------------------------------
  function selectedRows() {
    const set = S();
    const out = [];
    const runs = set.history ? BSR.runs : BSR.runs.slice(-1);
    runs.forEach((run, ri) => {
      const isCurrent = run === current();
      rows(run).forEach((x) => {
        if (set.metrics && set.metrics.indexOf(x.stat) < 0) return;
        if (set.series && set.series.indexOf(x.series) < 0) return;
        if (!set.allTraits && x.trait !== 1) return;
        out.push(Object.assign({ run: run, isCurrent: isCurrent, runIndex: ri }, x));
      });
    });
    return out;
  }

  // ---- figure ---------------------------------------------------------------------
  // Style settings (BSR.settings.plot.style) are in print units: text sizes and line
  // widths in points, the exported figure in inches at a chosen dpi. One CSS pixel is
  // 1/96 inch, so the pane, the editor preview and the exported file all agree.
  BSR.STYLE_DEFAULTS = {
    font: 'Segoe UI', color: '#24292e', titleSize: 10.5, axisSize: 9, tickSize: 8.5, panelSize: 9,
    legendSize: 8.5, panelBold: true, titleAlign: 'left', subtitle: '', ylab: '', labels: {},
    panelTitle: 'above', grid: 'both', gridColor: '#e6e8eb', gridDash: 'solid', axisLine: true,
    axisColor: '#c8ccd1', box: false, ticks: 'outside', yZero: false, logY: false,
    xMin: null, xMax: null, yMin: null, yMax: null, bg: '#ffffff',
    palette: 'default', series: {}, lineWidth: 1.5, markerSize: 4, symbol: 'circle',
    legend: 'bottom', widthIn: 6.5, heightIn: 4, dpi: 300,
  };
  BSR.PALETTES = {
    default: { label: 'blocksimr', colors: PALETTE },
    okabe: { label: 'Okabe-Ito (colour-blind safe)', colors: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000', '#F0E442'] },
    tableau: { label: 'Tableau 10', colors: ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC'] },
    viridis: { label: 'Viridis', colors: ['#440154', '#3B528B', '#21908C', '#5DC963', '#B5DE2B', '#FDE725'] },
    grey: { label: 'Greyscale (line styles differ)', colors: ['#000000', '#4d4d4d', '#808080', '#a6a6a6'] },
  };
  BSR.FONTS = ['Segoe UI', 'Arial', 'Helvetica', 'Calibri', 'Times New Roman', 'Georgia', 'Cambria',
    'Palatino Linotype', 'Garamond', 'Courier New', 'Consolas'];
  const SERIF = ['Times New Roman', 'Georgia', 'Cambria', 'Palatino Linotype', 'Garamond'];
  const DASHES = ['solid', 'dash', 'dot', 'dashdot'];
  const PX = 96 / 72; // points -> CSS pixels

  BSR.plotStyle = function (set) {
    const st = Object.assign({}, BSR.STYLE_DEFAULTS, (set || S()).style || {});
    st.labels = Object.assign({}, (set || S()).style && (set || S()).style.labels);
    st.series = Object.assign({}, (set || S()).style && (set || S()).style.series);
    return st;
  };
  const fontStack = (f) => '"' + f + '", ' + (SERIF.indexOf(f) >= 0 ? 'serif' : /Courier|Consolas/.test(f) ? 'monospace' : 'Arial, sans-serif');
  const num = (v) => v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v);
  BSR.plotLabel = (stat, st) => (st.labels[stat] || '').trim() || BSR.metricLabel(stat);
  // colour and line style of a series: user choice, else the palette in order
  BSR.seriesLook = function (name, index, st) {
    const pal = (BSR.PALETTES[st.palette] || BSR.PALETTES.default).colors;
    const own = st.series[name] || {};
    return {
      color: own.color || pal[index % pal.length],
      dash: own.dash || (st.palette === 'grey' ? DASHES[Math.floor(index / pal.length + index) % DASHES.length] : 'solid'),
      symbol: own.symbol || st.symbol,
      width: num(own.width) || st.lineWidth,
    };
  };

  // opts: {width, height (CSS px), set (plot settings), rows (optional data), forExport}
  BSR.plotFigure = function (opts) {
    const set = opts.set || S();
    const st = BSR.plotStyle(set);
    const data = opts.rows || selectedRows();
    if (!data.length) return null;
    const order = BSR.METRICS.map((m) => m.id);
    const stats = uniq(data.map((x) => x.stat)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const seriesAll = opts.rows ? uniq(data.map((x) => x.series)) : available().series;
    const multiTrait = uniq(data.map((x) => x.trait)).length > 1;
    const panels = set.layout === 'panels' ? stats : ['all'];
    const n = panels.length;
    // fewest columns that still leave each panel ~100px tall, within the width
    const width = opts.width || 600;
    const height = opts.height || 400;
    const maxCols = Math.max(1, Math.min(n, Math.floor(width / 230)));
    let cols = 1;
    while (cols < maxCols && (height - 90) / Math.ceil(n / cols) < 100) cols++;
    const nrows = Math.ceil(n / cols);

    // one trace per panel x series x trait x run
    const groups = {};
    data.forEach((x) => {
      const panel = set.layout === 'panels' ? x.stat : 'all';
      const key = [panel, x.stat, x.series, x.trait, x.run.id].join('|');
      (groups[key] = groups[key] || { panel: panel, rows: [], x: x }).rows.push(x);
    });
    const shownInLegend = {};
    const traces = Object.values(groups).map((g) => {
      const x = g.x;
      const pi = panels.indexOf(g.panel);
      const ax = pi === 0 ? '' : String(pi + 1);
      const look = BSR.seriesLook(x.series, seriesAll.indexOf(x.series), st);
      let name = x.series;
      if (set.layout !== 'panels' && stats.length > 1) name = BSR.plotLabel(x.stat, st) + ' · ' + name;
      if (multiTrait) name += ' · trait ' + x.trait;
      if (!x.isCurrent) name += ' · ' + x.run.label;
      const showlegend = !shownInLegend[name];
      shownInLegend[name] = true;
      g.rows.sort((a, b) => a.step - b.step);
      let dash = look.dash;
      if (!x.isCurrent) dash = 'dot';
      else if (multiTrait && !(st.series[x.series] || {}).dash) dash = DASHES[(x.trait - 1) % DASHES.length];
      return {
        type: 'scatter', mode: set.points ? 'lines+markers' : 'lines',
        x: g.rows.map((r) => r.step), y: g.rows.map((r) => r.value),
        name: name, legendgroup: name, showlegend: showlegend,
        xaxis: 'x' + ax, yaxis: 'y' + ax,
        line: { color: look.color, width: (x.isCurrent ? look.width : look.width * 0.75) * PX, dash: dash },
        marker: { size: st.markerSize * PX, symbol: look.symbol, color: look.color },
        opacity: x.isCurrent ? 1 : 0.55,
        connectgaps: false,
        hovertemplate: '%{y:.4g}<extra>' + esc(name) + ' · ' + esc(BSR.plotLabel(x.stat, st)) + '</extra>',
      };
    });

    // cycles are whole numbers: no 1.5 ticks on short runs
    const maxStep = Math.max.apply(null, data.map((x) => x.step));
    const xTicks = maxStep <= 12 ? { dtick: 1, tick0: 0 } : { tickformat: 'd' };
    const font = { family: fontStack(st.font), size: st.tickSize * PX, color: st.color };
    const axisStyle = {
      showgrid: false, zeroline: false, automargin: true,
      showline: !!st.axisLine, linecolor: st.axisColor, linewidth: 1, mirror: st.box ? true : false,
      ticks: st.ticks, tickcolor: st.axisColor, ticklen: 4,
      tickfont: { size: st.tickSize * PX }, gridcolor: st.gridColor, griddash: st.gridDash,
      title: { font: { size: st.axisSize * PX } },
    };
    const xGrid = st.grid === 'both' || st.grid === 'x';
    const yGrid = st.grid === 'both' || st.grid === 'y';
    const title = (set.title || '').trim();
    const sub = (st.subtitle || '').trim();
    const legend = {
      bottom: { orientation: 'h', x: 0, xanchor: 'left', y: -0.14, yanchor: 'top' },
      top: { orientation: 'h', x: 0, xanchor: 'left', y: 1.02, yanchor: 'bottom' },
      right: { orientation: 'v', x: 1.02, xanchor: 'left', y: 1, yanchor: 'top' },
      inside: { orientation: 'v', x: 0.01, xanchor: 'left', y: 0.99, yanchor: 'top', bgcolor: 'rgba(255,255,255,0.85)',
        bordercolor: st.axisColor, borderwidth: 1 },
    }[st.legend];
    const layout = {
      width: opts.forExport ? width : undefined, height: opts.forExport ? height : undefined,
      // room for the title (and subtitle), then for the panel titles above the top row
      margin: { l: 10, r: 14, b: 10, pad: 0,
        t: (title ? 12 + st.titleSize * PX * (sub ? 2.3 : 1.25) : 4) + (n > 1 && st.panelTitle === 'above' ? st.panelSize * PX + 12 : 10) },
      font: font,
      paper_bgcolor: st.bg, plot_bgcolor: st.bg,
      showlegend: !!legend, legend: Object.assign({ font: { size: st.legendSize * PX } }, legend || {}),
      hovermode: 'closest',
      annotations: [],
    };
    if (st.legend === 'bottom') {
      // place the legend a fixed number of pixels below the tick labels and the x
      // title (a fraction of the height alone overlaps them in a short pane), and
      // reserve the margin for it so plotly does not resize the plot around it
      const below = 4 + st.tickSize * PX * 1.3 + 4 + ((set.xlab || '').trim() ? st.axisSize * PX * 1.3 + 4 : 0) + 2;
      layout.margin.b = 10 + below + st.legendSize * PX * 1.6;
      const plotH = Math.max(60, height - layout.margin.t - layout.margin.b);
      layout.legend.y = -below / plotH;
    }
    if (title) {
      layout.title = { text: esc(title) + (sub ? '<br><span style="font-size:' + (st.titleSize * PX * 0.8).toFixed(1) + 'px;font-weight:normal">' + esc(sub) + '</span>' : ''),
        x: st.titleAlign === 'center' ? 0.5 : 0.01, xanchor: st.titleAlign === 'center' ? 'center' : 'left',
        // plotly 2.11 places a two-line title about 0.7 font sizes too high when anchored at the top
        y: 1 - (8 + (sub ? 0.7 * st.titleSize * PX : 0)) / height, yanchor: 'top', yref: 'container', font: { size: st.titleSize * PX } };
    }
    if (n > 1) layout.grid = { rows: nrows, columns: cols, pattern: 'independent', xgap: 0.12, ygap: st.panelTitle === 'above' ? 0.3 : 0.22 };
    const xRange = num(st.xMin) !== null || num(st.xMax) !== null ? { range: [num(st.xMin), num(st.xMax)], autorange: false } : {};
    const yRange = num(st.yMin) !== null && num(st.yMax) !== null && !st.logY ? { range: [num(st.yMin), num(st.yMax)], autorange: false } : {};
    const yTitle = (p) => {
      if (n === 1) return (st.ylab || '').trim() || (p !== 'all' ? BSR.plotLabel(p, st) : stats.length === 1 ? BSR.plotLabel(stats[0], st) : '');
      return st.panelTitle === 'axis' ? BSR.plotLabel(p, st) : '';
    };
    panels.forEach((p, i) => {
      const ax = i === 0 ? '' : String(i + 1);
      const onBottomRow = Math.floor(i / cols) === nrows - 1 || i + cols >= n;
      // all panels share the cycle axis: only the bottom row repeats its numbers
      layout['xaxis' + ax] = Object.assign({}, axisStyle, xTicks, xRange, { showgrid: xGrid,
        title: { text: onBottomRow ? esc(set.xlab || '') : '', standoff: 4, font: { size: st.axisSize * PX } },
        showticklabels: onBottomRow || n === 1 }, i > 0 ? { matches: 'x' } : {});
      layout['yaxis' + ax] = Object.assign({}, axisStyle, yRange, { showgrid: yGrid,
        title: { text: esc(yTitle(p)), font: { size: st.axisSize * PX } },
        rangemode: st.yZero ? 'tozero' : 'normal', type: st.logY ? 'log' : 'linear' },
        set.sharedY && i > 0 ? { matches: 'y' } : {});
      if (n > 1 && st.panelTitle === 'above') {
        const t = esc(BSR.plotLabel(p, st));
        layout.annotations.push({ text: st.panelBold ? '<b>' + t + '</b>' : t, showarrow: false,
          xref: 'x' + ax + ' domain', yref: 'y' + ax + ' domain', x: 0, y: 1.02, xanchor: 'left', yanchor: 'bottom',
          font: { size: st.panelSize * PX } });
      }
    });
    return { data: traces, layout: layout };
  };

  // the exported figure: the size, dpi and fonts set in the plot editor
  BSR.plotExportSize = function (set) {
    const st = BSR.plotStyle(set);
    const w = Math.round((num(st.widthIn) || 6.5) * 96);
    const h = Math.round((num(st.heightIn) || 4) * 96);
    return { width: w, height: h, scale: Math.max(1, (num(st.dpi) || 300) / 96), dpi: num(st.dpi) || 300 };
  };
  BSR.plotImage = async function (format) {
    const sz = BSR.plotExportSize();
    const fig = BSR.plotFigure({ width: sz.width, height: sz.height, forExport: true });
    if (!fig) return null;
    return Plotly.toImage(fig, { format: format, width: sz.width, height: sz.height, scale: format === 'png' ? sz.scale : 1 });
  };

  BSR.drawPlot = function () {
    if (!window.Plotly) return;
    const has = BSR.runs.length > 0;
    const fig = BSR.plotFigure({ width: plotEl.clientWidth || 600, height: plotEl.clientHeight || 400 });
    emptyEl.style.display = fig ? 'none' : '';
    if (has && !fig) emptyEl.textContent = 'Nothing selected: choose metrics and series in the toolbar.';
    else if (!has) emptyEl.textContent = 'No results yet. Add a “track metrics” block (Measure) inside the loop and press Run.';
    if (!fig) { Plotly.purge(plotEl); return; }
    Plotly.react(plotEl, fig.data, fig.layout, {
      displaylogo: false, responsive: true,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'toImage', 'autoScale2d'],
    });
  };
  BSR.plotSelectedRows = selectedRows;
  BSR.plotAvailable = available;

  // ---- export ----------------------------------------------------------------------
  $('bsr-pm-png').addEventListener('click', () => {
    if (!plotEl.data || !plotEl.data.length) return;
    BSR.runExport('plot-png');
  });
  $('bsr-pm-format').addEventListener('click', () => BSR.showPlotEditor());
  $('bsr-pm-csv').addEventListener('click', () => {
    const data = selectedRows();
    if (!data.length) return;
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const lines = ['run,series,metric,trait,step,value'].concat(data.map((x) =>
      [q(x.run.label), q(x.series), q(x.stat), x.trait, x.step, x.value == null ? 'NA' : x.value].join(',')));
    BSR.saveText(lines.join('\n') + '\n', BSR.projectBaseName() + '-results.csv', 'text/csv',
      { description: 'CSV file', accept: { 'text/csv': ['.csv'] } });
  });

  // ---- entry points ------------------------------------------------------------------
  BSR.setRuns = function (runs) {
    BSR.runs = runs || [];
    syncToolbar();
    BSR.drawPlot();
  };
  BSR.syncPlotToolbar = syncToolbar;
  // Redraw on resize: the panel grid (1-3 columns) depends on the pane width.
  let resizeTimer = null;
  let lastSize = '';
  new ResizeObserver(() => {
    const size = plotEl.clientWidth + 'x' + plotEl.clientHeight;
    if (size === lastSize || !plotEl.offsetParent) return; // hidden tab: redraw when shown
    lastSize = size;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => BSR.drawPlot(), 120);
  }).observe(plotEl);
  // first sync happens when bridge.js applies the project settings
})();
