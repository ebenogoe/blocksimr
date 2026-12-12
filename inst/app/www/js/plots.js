/* Plots pane: draws tracked metrics with plotly.js and lets the user customise the
 * plot. Settings live in BSR.settings.plot and are saved with the project. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;
  const PALETTE = ['#1f6fb2', '#c2410c', '#2e7d32', '#7b3fa0', '#b8860b', '#0f8a8a', '#a3324d', '#5d6d7e'];

  BSR.runs = [];
  BSR.PLOT_DEFAULTS = { metrics: null, series: null, layout: 'panels', sharedY: false, points: true,
    history: false, allTraits: true, title: '', xlab: 'Cycle' };

  const bar = document.getElementById('bsr-plotbar');
  const plotEl = document.getElementById('bsr-plot');
  const emptyEl = document.getElementById('bsr-plot-empty');

  bar.innerHTML =
    '<div class="bsr-menu-wrap"><button type="button" class="bsr-btn bsr-tb" id="bsr-pm-metrics" title="Choose the metrics to plot">' + BSR.icon('metrics') + 'Metrics' + BSR.icon('caret', 'bsr-caret') + '</button>' +
    '<div class="bsr-menu bsr-checklist" id="bsr-pm-metrics-menu"></div></div>' +
    '<div class="bsr-menu-wrap"><button type="button" class="bsr-btn bsr-tb" id="bsr-pm-series" title="Choose the populations to plot">' + BSR.icon('series') + 'Series' + BSR.icon('caret', 'bsr-caret') + '</button>' +
    '<div class="bsr-menu bsr-checklist" id="bsr-pm-series-menu"></div></div>' +
    '<div class="bsr-seg" role="group" aria-label="Layout">' +
    '<button type="button" class="bsr-btn bsr-tb" data-layout="panels" title="One panel per metric">' + BSR.icon('panels') + 'Panels</button>' +
    '<button type="button" class="bsr-btn bsr-tb" data-layout="single" title="All metrics on one chart">' + BSR.icon('single') + 'One chart</button></div>' +
    '<div class="bsr-menu-wrap"><button type="button" class="bsr-btn bsr-tb" id="bsr-pm-opts" title="Plot options">' + BSR.icon('options') + 'Options' + BSR.icon('caret', 'bsr-caret') + '</button>' +
    '<div class="bsr-menu bsr-form" id="bsr-pm-opts-menu">' +
    '<label class="bsr-check"><input type="checkbox" data-opt="points"> Show points</label>' +
    '<label class="bsr-check"><input type="checkbox" data-opt="sharedY"> Same y-axis range in all panels</label>' +
    '<label class="bsr-check"><input type="checkbox" data-opt="allTraits"> Show every trait (multi-trait runs)</label>' +
    '<label class="bsr-check"><input type="checkbox" data-opt="history"> Show previous runs (dashed) for comparison</label>' +
    '<label class="bsr-field">Title<input type="text" data-opt="title" placeholder="(none)"></label>' +
    '<label class="bsr-field">X-axis label<input type="text" data-opt="xlab"></label>' +
    '<div class="bsr-row"><button type="button" class="bsr-btn bsr-outline" id="bsr-pm-clear">Clear run history</button></div>' +
    '</div></div>' +
    '<span class="bsr-spacer"></span>' +
    '<span class="bsr-runlabel" id="bsr-runlabel"></span>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-pm-png" title="Save the plot as a PNG image">' + BSR.icon('image') + 'PNG</button>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-pm-csv" title="Save the plotted numbers as CSV">' + BSR.icon('table') + 'CSV</button>';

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

  BSR.drawPlot = function () {
    if (!window.Plotly) return;
    const data = selectedRows();
    const has = BSR.runs.length > 0;
    emptyEl.style.display = data.length ? 'none' : '';
    if (has && !data.length) emptyEl.textContent = 'Nothing selected: choose metrics and series in the toolbar.';
    else if (!has) emptyEl.textContent = 'No results yet. Add a “track metrics” block (Measure) inside your loop and press Run.';
    if (!data.length) { Plotly.purge(plotEl); return; }

    const set = S();
    const order = BSR.METRICS.map((m) => m.id);
    const stats = uniq(data.map((x) => x.stat)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const seriesAll = available().series;
    const multiTrait = uniq(data.map((x) => x.trait)).length > 1;
    const panels = set.layout === 'panels' ? stats : ['all'];
    const n = panels.length;
    // fewest columns that still leave each panel ~100px tall, within the width
    const width = plotEl.clientWidth || 600;
    const height = plotEl.clientHeight || 400;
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
      const si = seriesAll.indexOf(x.series);
      let name = x.series;
      if (set.layout !== 'panels' && stats.length > 1) name = BSR.metricLabel(x.stat) + ' · ' + name;
      if (multiTrait) name += ' · trait ' + x.trait;
      if (!x.isCurrent) name += ' · ' + x.run.label;
      const legendKey = name;
      const showlegend = !shownInLegend[legendKey];
      shownInLegend[legendKey] = true;
      g.rows.sort((a, b) => a.step - b.step);
      const dashes = ['solid', 'dot', 'dash', 'dashdot'];
      return {
        type: 'scatter', mode: set.points ? 'lines+markers' : 'lines',
        x: g.rows.map((r) => r.step), y: g.rows.map((r) => r.value),
        name: name, legendgroup: legendKey, showlegend: showlegend,
        xaxis: 'x' + ax, yaxis: 'y' + ax,
        line: { color: PALETTE[si % PALETTE.length], width: x.isCurrent ? 2 : 1.5,
          dash: x.isCurrent ? (multiTrait ? dashes[(x.trait - 1) % 4] : 'solid') : 'dot' },
        marker: { size: 5 }, opacity: x.isCurrent ? 1 : 0.55,
        connectgaps: false,
        hovertemplate: '%{y:.4g}<extra>' + esc(name) + ' · ' + esc(BSR.metricLabel(x.stat)) + '</extra>',
      };
    });

    // cycles are whole numbers: no 1.5 ticks on short runs
    const maxStep = Math.max.apply(null, data.map((x) => x.step));
    const xTicks = maxStep <= 12 ? { dtick: 1, tick0: 0 } : { tickformat: 'd' };
    const axisStyle = { gridcolor: '#e6e8eb', zerolinecolor: '#c8ccd1', linecolor: '#c8ccd1', ticks: 'outside', tickcolor: '#c8ccd1' };
    const layout = {
      margin: { l: 56, r: 14, t: (set.title ? 44 : 22) + (n > 1 ? 4 : 0), b: 44 },
      font: { family: '"Segoe UI", system-ui, sans-serif', size: 12, color: '#24292e' },
      paper_bgcolor: '#fff', plot_bgcolor: '#fff',
      showlegend: true, legend: { orientation: 'h', y: -0.12, yanchor: 'top', x: 0 },
      hovermode: 'closest',
      annotations: [],
    };
    if (set.title) layout.title = { text: esc(set.title), x: 0.01, xanchor: 'left', font: { size: 14 } };
    if (n > 1) layout.grid = { rows: nrows, columns: cols, pattern: 'independent', xgap: 0.12, ygap: 0.28 };
    panels.forEach((p, i) => {
      const ax = i === 0 ? '' : String(i + 1);
      const onBottomRow = Math.floor(i / cols) === nrows - 1 || i + cols >= n;
      // all panels share the cycle axis: only the bottom row repeats its numbers
      layout['xaxis' + ax] = Object.assign({ title: onBottomRow ? { text: esc(set.xlab || ''), standoff: 4 } : undefined,
        showticklabels: onBottomRow || n === 1 }, axisStyle, xTicks, i > 0 ? { matches: 'x' } : {});
      layout['yaxis' + ax] = Object.assign({}, axisStyle,
        set.sharedY && i > 0 ? { matches: 'y' } : {},
        n === 1 && p !== 'all' ? { title: { text: esc(BSR.metricLabel(p)) } } : {});
      if (n > 1) {
        layout.annotations.push({ text: '<b>' + esc(BSR.metricLabel(p)) + '</b>', showarrow: false,
          xref: 'x' + ax + ' domain', yref: 'y' + ax + ' domain', x: 0, y: 1.02, xanchor: 'left', yanchor: 'bottom',
          font: { size: 12 } });
      }
    });
    if (n === 1 && panels[0] === 'all' && stats.length === 1) layout.yaxis.title = { text: esc(BSR.metricLabel(stats[0])) };

    Plotly.react(plotEl, traces, layout, {
      displaylogo: false, responsive: true,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'toImage', 'autoScale2d'],
    });
  };

  // ---- export ----------------------------------------------------------------------
  $('bsr-pm-png').addEventListener('click', () => {
    if (!plotEl.data || !plotEl.data.length) return;
    Plotly.downloadImage(plotEl, { format: 'png', width: Math.max(plotEl.clientWidth, 900),
      height: Math.max(plotEl.clientHeight, 560), scale: 2, filename: BSR.projectBaseName() + '-plot' });
  });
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
