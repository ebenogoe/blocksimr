/* Plot editor: titles, axis labels, fonts and text sizes, grid and axes, series colours
 * and line styles, legend, and the size of the exported figure. Edits a copy of the plot
 * settings and previews the figure at its export size; Apply keeps the changes. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;

  const PRESETS = {
    journal: { label: 'Journal figure', style: { font: 'Arial', color: '#000000', titleSize: 10, axisSize: 9, tickSize: 8,
      panelSize: 9, legendSize: 8, grid: 'none', axisColor: '#000000', axisLine: true, box: false, ticks: 'outside',
      palette: 'okabe', lineWidth: 1, markerSize: 3.5, legend: 'right', widthIn: 6.5, heightIn: 4, dpi: 300 } },
    serif: { label: 'Serif, boxed axes', style: { font: 'Times New Roman', color: '#000000', titleSize: 11, axisSize: 10,
      tickSize: 9, panelSize: 10, legendSize: 9, grid: 'none', axisColor: '#000000', box: true, ticks: 'inside',
      palette: 'grey', lineWidth: 1, markerSize: 3.5, legend: 'inside', panelBold: false } },
    slides: { label: 'Slides (large text)', style: { font: 'Calibri', titleSize: 20, axisSize: 16, tickSize: 14, panelSize: 16,
      legendSize: 14, lineWidth: 2.5, markerSize: 6, widthIn: 10, heightIn: 5.6, dpi: 150 } },
  };
  const DASH_OPTS = [['', 'auto'], ['solid', 'solid'], ['dash', 'dashed'], ['dot', 'dotted'], ['dashdot', 'dash-dot']];
  const SYMBOLS = [['circle', 'circle'], ['square', 'square'], ['diamond', 'diamond'], ['triangle-up', 'triangle'],
    ['cross', 'cross'], ['x', 'x'], ['circle-open', 'open circle'], ['square-open', 'open square']];

  // ---- small form builders (data-k is a path into the working copy) ----------------
  const field = (label, ctl, cls) => '<label class="bsr-pe-f' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span>' + ctl + '</label>';
  const text = (k, label, ph) => field(label, '<input type="text" data-k="' + k + '" placeholder="' + esc(ph || '') + '">', 'wide');
  const number = (k, label, step, min, max, ph) => field(label, '<input type="number" data-k="' + k + '" step="' + step + '"' +
    (min != null ? ' min="' + min + '"' : '') + (max != null ? ' max="' + max + '"' : '') + ' placeholder="' + esc(ph || '') + '">');
  const select = (k, label, opts) => field(label, '<select data-k="' + k + '">' +
    opts.map((o) => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('') + '</select>');
  const color = (k, label) => field(label, '<input type="color" data-k="' + k + '">');
  const check = (k, label) => '<label class="bsr-check bsr-pe-c"><input type="checkbox" data-k="' + k + '"> ' + label + '</label>';
  const group = (title, inner) => '<fieldset class="bsr-pe-g"><legend>' + title + '</legend><div class="bsr-pe-grid">' + inner + '</div></fieldset>';

  const getPath = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
  function setPath(o, k, v) {
    const ps = k.split('.');
    let a = o;
    ps.slice(0, -1).forEach((p) => { if (a[p] == null || typeof a[p] !== 'object') a[p] = {}; a = a[p]; });
    if (v === null || v === undefined || v === '') delete a[ps[ps.length - 1]]; else a[ps[ps.length - 1]] = v;
  }

  // demo data so the editor is useful before the first run
  function sampleRows() {
    const run = { id: 'sample', label: 'example' };
    const out = [];
    [['pop', 0], ['pop B', 0.4]].forEach(([s, off]) => {
      for (let c = 0; c <= 10; c++) {
        out.push({ stat: 'meanG', series: s, step: c, trait: 1, value: c * (0.42 - off * 0.3) + Math.sin(c + off * 5) * 0.08, run: run, isCurrent: true });
        out.push({ stat: 'varG', series: s, step: c, trait: 1, value: 1.02 * Math.exp(-c * (0.11 + off * 0.1)), run: run, isCurrent: true });
      }
    });
    return out;
  }

  BSR.showPlotEditor = function () {
    const orig = BSR.settings.plot;
    const w = JSON.parse(JSON.stringify(orig));
    w.style = w.style || {};
    const realRows = BSR.plotSelectedRows();
    const rows = realRows.length ? null : sampleRows();
    const stats = (() => {
      const r = realRows.length ? realRows : rows;
      const order = BSR.METRICS.map((m) => m.id);
      return r.map((x) => x.stat).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    })();
    const series = realRows.length ? BSR.plotAvailable().series : ['pop', 'pop B'];
    const pt = (k, label) => number('style.' + k, label + ' (pt)', 0.5, 4, 48);

    const body = document.createElement('div');
    body.className = 'bsr-pe';
    const tabs = [
      ['labels', 'Labels', group('Titles', text('title', 'Plot title', '(none)') + text('style.subtitle', 'Subtitle', '(none)') +
          select('style.titleAlign', 'Title position', [['left', 'left'], ['center', 'centred']])) +
        group('Axis titles', text('xlab', 'X-axis title') + text('style.ylab', 'Y-axis title (one chart)', 'metric name') +
          select('style.panelTitle', 'Metric names in panels', [['above', 'above each panel'], ['axis', 'as y-axis titles']])) +
        group('Metric names', stats.map((s) => text('style.labels.' + s, esc(s), BSR.metricLabel(s))).join('') ||
          '<p class="bsr-muted">Run the program to rename its metrics.</p>')],
      ['text', 'Text', group('Font', select('style.font', 'Typeface', BSR.FONTS.map((f) => [f, f])) + color('style.color', 'Text colour')) +
        group('Sizes', pt('titleSize', 'Plot title') + pt('axisSize', 'Axis titles') + pt('tickSize', 'Tick labels') +
          pt('panelSize', 'Panel titles') + pt('legendSize', 'Legend') + check('style.panelBold', 'Bold panel titles'))],
      ['axes', 'Axes', group('Grid', select('style.grid', 'Grid lines', [['both', 'horizontal and vertical'], ['y', 'horizontal only'],
          ['x', 'vertical only'], ['none', 'none']]) + color('style.gridColor', 'Grid colour') +
          select('style.gridDash', 'Grid line style', [['solid', 'solid'], ['dot', 'dotted'], ['dash', 'dashed']])) +
        group('Axis lines and ticks', check('style.axisLine', 'Axis lines') + check('style.box', 'Box around each panel') +
          color('style.axisColor', 'Line and tick colour') + select('style.ticks', 'Tick marks', [['outside', 'outside'], ['inside', 'inside'], ['', 'none']])) +
        group('Ranges', number('style.xMin', 'X from', 1, null, null, 'auto') + number('style.xMax', 'X to', 1, null, null, 'auto') +
          number('style.yMin', 'Y from', 'any', null, null, 'auto') + number('style.yMax', 'Y to', 'any', null, null, 'auto') +
          check('style.yZero', 'Y axis includes zero') + check('style.logY', 'Logarithmic y axis') + check('sharedY', 'Same y range in all panels'))],
      ['lines', 'Lines', group('Lines and points', select('style.palette', 'Colour palette', Object.keys(BSR.PALETTES).map((k) => [k, BSR.PALETTES[k].label])) +
          number('style.lineWidth', 'Line width (pt)', 0.25, 0.25, 8) + check('points', 'Show points') +
          number('style.markerSize', 'Point size (pt)', 0.5, 1, 16) + select('style.symbol', 'Point shape', SYMBOLS)) +
        '<fieldset class="bsr-pe-g"><legend>Series</legend><table class="bsr-pe-series"><thead><tr><th>Series</th><th>Colour</th><th>Line</th><th>Point</th><th>pt</th><th></th></tr></thead><tbody>' +
        series.map((s, i) => '<tr data-series="' + esc(s) + '" data-i="' + i + '"><td>' + esc(s) + '</td>' +
          '<td><input type="color" data-s="color"></td>' +
          '<td><select data-s="dash">' + DASH_OPTS.map((o) => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></td>' +
          '<td><select data-s="symbol"><option value="">auto</option>' + SYMBOLS.map((o) => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></td>' +
          '<td><input type="number" data-s="width" step="0.25" min="0.25" max="8" placeholder="auto"></td>' +
          '<td><button type="button" class="bsr-btn bsr-outline bsr-pe-auto" title="Back to the palette colour and default line">Reset</button></td></tr>').join('') +
        '</tbody></table></fieldset>'],
      ['figure', 'Figure', group('Legend', select('style.legend', 'Position', [['bottom', 'below the plot'], ['right', 'right of the plot'],
          ['top', 'above the plot'], ['inside', 'inside, top left'], ['none', 'hidden']]) + color('style.bg', 'Background')) +
        group('Exported figure (PNG, SVG, zip)', number('style.widthIn', 'Width (in)', 0.1, 1, 30) + number('style.heightIn', 'Height (in)', 0.1, 1, 30) +
          number('style.dpi', 'PNG resolution (dpi)', 50, 72, 1200) + '<p class="bsr-pe-px" id="bsr-pe-px"></p>')],
    ];
    body.innerHTML =
      '<div class="bsr-pe-left">' +
        '<div class="bsr-pe-top"><div class="bsr-pe-tabs" role="tablist">' + tabs.map((t, i) =>
          '<button type="button" role="tab" data-tab="' + t[0] + '"' + (i === 0 ? ' class="on"' : '') + '>' + t[1] + '</button>').join('') + '</div>' +
          '<select class="bsr-pe-preset" title="Apply a set of style choices"><option value="">Preset…</option>' +
          Object.keys(PRESETS).map((k) => '<option value="' + k + '">' + esc(PRESETS[k].label) + '</option>').join('') +
          '<option value="default">blocksimr default</option></select></div>' +
        tabs.map((t, i) => '<div class="bsr-pe-page" data-page="' + t[0] + '"' + (i ? ' hidden' : '') + '>' + t[2] + '</div>').join('') +
      '</div>' +
      '<div class="bsr-pe-right"><div class="bsr-pe-cap" id="bsr-pe-cap"></div><div class="bsr-pe-stage"><div class="bsr-pe-paper" id="bsr-pe-prev"></div></div></div>';

    function fill() {
      const st = BSR.plotStyle(w);
      body.querySelectorAll('[data-k]').forEach((el) => {
        const k = el.dataset.k;
        let v = getPath(w, k);
        if (v === undefined && k.indexOf('style.') === 0 && k.indexOf('style.labels.') < 0) v = st[k.slice(6)];
        if (el.type === 'checkbox') el.checked = !!v;
        else el.value = v == null ? '' : v;
      });
      body.querySelectorAll('tr[data-series]').forEach((tr) => {
        const look = BSR.seriesLook(tr.dataset.series, Number(tr.dataset.i), st);
        const own = st.series[tr.dataset.series] || {};
        tr.querySelector('[data-s=color]').value = look.color;
        tr.querySelector('[data-s=dash]').value = own.dash || '';
        tr.querySelector('[data-s=symbol]').value = own.symbol || '';
        tr.querySelector('[data-s=width]').value = own.width || '';
      });
    }

    let raf = 0;
    function preview() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const prev = body.querySelector('#bsr-pe-prev');
        if (!prev) return;
        const sz = BSR.plotExportSize(w);
        const fig = BSR.plotFigure({ width: sz.width, height: sz.height, set: w, rows: rows, forExport: true });
        const stage = body.querySelector('.bsr-pe-stage');
        const k = Math.min(1, (stage.clientWidth - 16) / sz.width, (stage.clientHeight - 16) / sz.height);
        prev.style.width = sz.width + 'px';
        prev.style.height = sz.height + 'px';
        prev.style.transform = 'scale(' + k + ')';
        if (fig) Plotly.react(prev, fig.data, fig.layout, { staticPlot: true });
        body.querySelector('#bsr-pe-cap').textContent = (rows ? 'Example data (no run yet). ' : '') +
          'Preview of the exported figure, ' + BSR.plotStyle(w).widthIn + ' × ' + BSR.plotStyle(w).heightIn + ' in' + (k < 1 ? ', shown at ' + Math.round(k * 100) + '%' : '');
        body.querySelector('#bsr-pe-px').textContent = 'PNG: ' + Math.round(sz.width * sz.scale) + ' × ' + Math.round(sz.height * sz.scale) +
          ' pixels. Text sizes are in points at this size.';
      });
    }

    body.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.k) {
        let v = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'number') v = v === '' ? null : Number(v);
        setPath(w, el.dataset.k, v);
      } else if (el.dataset.s) {
        const name = el.closest('tr').dataset.series;
        w.style.series = w.style.series || {};
        const own = Object.assign({}, w.style.series[name]);
        const v = el.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value;
        if (v === null || v === '') delete own[el.dataset.s]; else own[el.dataset.s] = v;
        if (Object.keys(own).length) w.style.series[name] = own; else delete w.style.series[name];
      } else return;
      preview();
    });
    body.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) {
        body.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b === tab));
        body.querySelectorAll('[data-page]').forEach((p) => { p.hidden = p.dataset.page !== tab.dataset.tab; });
        return;
      }
      const auto = e.target.closest('.bsr-pe-auto');
      if (auto) {
        if (w.style.series) delete w.style.series[auto.closest('tr').dataset.series];
        fill();
        preview();
      }
    });
    body.querySelector('.bsr-pe-preset').addEventListener('change', (e) => {
      const p = e.target.value;
      e.target.value = '';
      if (!p) return;
      // a preset changes the look, never the words: titles, labels and colours chosen per series stay
      const keep = { subtitle: w.style.subtitle, ylab: w.style.ylab, labels: w.style.labels, series: w.style.series,
        titleAlign: w.style.titleAlign, panelTitle: w.style.panelTitle };
      w.style = Object.assign({}, p === 'default' ? {} : PRESETS[p].style, keep);
      Object.keys(w.style).forEach((k) => w.style[k] === undefined && delete w.style[k]);
      fill();
      preview();
    });

    BSR.ui.modal({
      title: 'Format plot', body: body, cls: 'bsr-pe-dlg',
      buttons: [
        { label: 'Reset all', close: false, action: () => {
          if (!confirm('Reset every format setting (titles, labels, fonts, colours, size) to the defaults?')) return;
          w.style = {};
          w.title = '';
          w.xlab = 'Cycle';
          w.points = true;
          fill();
          preview();
        } },
        { label: 'Cancel' },
        { label: 'Apply', primary: true, action: () => {
          ['title', 'xlab', 'points', 'sharedY', 'style'].forEach((k) => { orig[k] = w[k]; });
          BSR.syncPlotToolbar();
          BSR.drawPlot();
          BSR.onSettingsChanged({ plotOnly: true });
        } },
      ],
    });
    fill();
    preview();
  };
})();
