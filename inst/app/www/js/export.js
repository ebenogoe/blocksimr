/* Export menu: the R script, results of the last run (CSV), the plot (PNG/SVG),
   the R objects (.RData), or all of it in one .zip with a README. */
(function () {
  const $ = (id) => document.getElementById(id);
  const TYPES = {
    R: { mime: 'text/plain', type: { description: 'R script', accept: { 'text/plain': ['.R'] } } },
    csv: { mime: 'text/csv', type: { description: 'CSV file', accept: { 'text/csv': ['.csv'] } } },
    png: { mime: 'image/png', type: { description: 'PNG image', accept: { 'image/png': ['.png'] } } },
    svg: { mime: 'image/svg+xml', type: { description: 'SVG image', accept: { 'image/svg+xml': ['.svg'] } } },
    RData: { mime: 'application/octet-stream', type: { description: 'R data file', accept: { 'application/octet-stream': ['.RData'] } } },
    zip: { mime: 'application/zip', type: { description: 'Zip archive', accept: { 'application/zip': ['.zip'] } } },
  };
  // Ask where to save first (the browser allows the dialog only right after a click),
  // then produce the data, which may need a round trip to R.
  async function save(name, ext, produce) {
    const t = TYPES[ext];
    if (!('showSaveFilePicker' in window)) { BSR.saveText(await produce(), name, t.mime, t.type); return; }
    let h;
    try {
      h = await window.showSaveFilePicker({ suggestedName: name, types: [t.type] });
    } catch (e) {
      if (e.name === 'AbortError') return;
      throw e;
    }
    document.body.classList.add('bsr-exporting');
    const data = await produce();
    const w = await h.createWritable();
    await w.write(data);
    await w.close();
  }
  const base = () => BSR.projectBaseName();

  // ---- data from the R session ---------------------------------------------------
  BSR.lastRunData = { pops: 0 };
  const pending = {};
  let nonce = 0;
  function request(kind) {
    return new Promise((resolve, reject) => {
      const id = ++nonce;
      pending[id] = { resolve, reject };
      Shiny.setInputValue('bsr_export_req', { kind: kind, nonce: id }, { priority: 'event' });
    });
  }
  function wire() {
    Shiny.addCustomMessageHandler('bsr_export_data', (m) => {
      const p = pending[m.nonce];
      if (!p) return;
      delete pending[m.nonce];
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(m);
    });
    Shiny.addCustomMessageHandler('bsr_data', (m) => { BSR.lastRunData = m; });
  }
  if (window.Shiny && Shiny.addCustomMessageHandler) wire();
  else document.addEventListener('DOMContentLoaded', wire);

  const b64bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  // ---- pieces ---------------------------------------------------------------------
  function metricsCsv() {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const lines = ['run,series,metric,trait,step,value'];
    (BSR.runs || []).forEach((run) => {
      const r = run.results || {};
      for (let i = 0; i < (r.stat || []).length; i++) {
        lines.push([q(run.label), q(r.series[i]), q(r.stat[i]), r.trait[i], r.step[i],
          r.value[i] == null ? 'NA' : r.value[i]].join(','));
      }
    });
    return lines.length > 1 ? lines.join('\n') + '\n' : null;
  }

  const plotEl = () => $('bsr-plot');
  const hasPlot = () => { const p = plotEl(); return !!(window.Plotly && p && p.data && p.data.length); };
  // the figure as set up in the plot editor (size in inches, dpi, fonts)
  async function plotBlob(format) {
    return (await fetch(await BSR.plotImage(format))).blob();
  }

  // ---- zip (stored, no compression: CSV and RData are small next to the effort) ------
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  // files: [{ name, data: Uint8Array }] -> Blob
  BSR.zip = function (files) {
    const enc = new TextEncoder();
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [];
    const central = [];
    let offset = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const n = f.data.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
      h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(h.buffer, name, f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, time, true);
      c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, n, true);
      c.setUint32(24, n, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(c.buffer, name);
      offset += 30 + name.length + n;
    });
    const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [e.buffer]), { type: 'application/zip' });
  };

  function readme(name, have) {
    const info = BSR.info || {};
    const row = (file, text) => {
      const pad = '                          '.slice(file.length);
      return '  ' + file + pad + text.join('\n  ' + '                          ') + '\n';
    };
    let s = 'blocksimr export: ' + name + '\n' +
      'Created ' + new Date().toLocaleString() + ' with blocksimr ' + (info.app || '') +
      ', AlphaSimR ' + (info.alphasimr || BSR.alphasimrVersion || '') + ', R ' + (info.r || '') + '.\n\nFiles\n\n';
    s += row(name + '.R', ['The AlphaSimR script generated from the blocks. It runs in any',
      'R session with AlphaSimR installed: Rscript ' + name + '.R']);
    s += row(name + '.bsim', ['The block project. Open it in blocksimr with Open.']);
    if (have.diagram) s += row('diagram.svg, diagram.png', ['The breeding scheme drawn from the blocks (Diagram tab).']);
    if (have.metrics) s += row('tracked-metrics.csv', ['Every value recorded by "track metrics" blocks, one row per',
      'run, series, metric, trait and step (all runs of this session).']);
    if (have.pops) s += row('population-summary.csv', ['One row per population at the end of the last run.']);
    if (have.individuals) s += row('individual-records.csv', ['One row per individual in every population at the end of the',
      'last run: id, parents, sex, and the genetic value (gv_),',
      'phenotype (pheno_) and estimated breeding value (ebv_) of',
      'each trait.']);
    if (have.plot) s += row('plot.png, plot.svg', ['The plot as shown in the Plots pane.']);
    if (have.objects) s += row('objects.RData', ['The R objects left by the last run: SP, every population and',
      'the tracked metrics (tracked_metrics). To use them in R:',
      '  library(AlphaSimR)', '  load("objects.RData")']);
    if (!have.pops && !have.metrics) s += '\nNo results are included: run the simulation, then export again.\n';
    s += '\nResults depend on random numbers. If "same results every run" is ticked on the\n' +
      'start block, running the script again gives the same numbers.\n';
    return s.replace(/\n/g, '\r\n');
  }

  async function bundle() {
    const name = base();
    const enc = new TextEncoder();
    const files = [];
    const have = {};
    const add = (file, data) => files.push({ name: name + '/' + file, data: typeof data === 'string' ? enc.encode(data) : data });
    add(name + '.R', BSR.scriptText());
    add(name + '.bsim', BSR.projectJson());
    const m = metricsCsv();
    if (m) { add('tracked-metrics.csv', m); have.metrics = true; }
    if (BSR.lastRunData.pops > 0) {
      for (const [kind, file] of [['pops', 'population-summary.csv'], ['individuals', 'individual-records.csv'], ['objects', 'objects.RData']]) {
        try {
          const r = await request(kind);
          add(file, r.b64 ? b64bytes(r.b64) : r.text);
          have[kind] = true;
        } catch (e) { /* not available: leave it out, the README says what is there */ }
      }
    }
    if (BSR.hasDiagram && BSR.hasDiagram()) {
      try {
        add('diagram.svg', new Uint8Array(await (await BSR.diagramBlob('svg')).arrayBuffer()));
        add('diagram.png', new Uint8Array(await (await BSR.diagramBlob('png')).arrayBuffer()));
        have.diagram = true;
      } catch (e) { /* leave the diagram out */ }
    }
    if (hasPlot()) {
      try {
        add('plot.png', new Uint8Array(await (await plotBlob('png')).arrayBuffer()));
        add('plot.svg', new Uint8Array(await (await plotBlob('svg')).arrayBuffer()));
        have.plot = true;
      } catch (e) { /* leave the plot out */ }
    }
    files.splice(2, 0, { name: name + '/README.txt', data: enc.encode(readme(name, have)) });
    return BSR.zip(files);
  }

  // ---- menu -----------------------------------------------------------------------
  const ACTIONS = {
    script: () => save(base() + '.R', 'R', () => BSR.scriptText()),
    metrics: () => save(base() + '-tracked-metrics.csv', 'csv', () => metricsCsv()),
    pops: () => save(base() + '-population-summary.csv', 'csv', async () => (await request('pops')).text),
    individuals: () => save(base() + '-individual-records.csv', 'csv', async () => (await request('individuals')).text),
    'plot-png': () => save(base() + '-plot.png', 'png', () => plotBlob('png')),
    'plot-svg': () => save(base() + '-plot.svg', 'svg', () => plotBlob('svg')),
    'diagram-svg': () => save(base() + '-diagram.svg', 'svg', () => BSR.diagramBlob('svg')),
    'diagram-png': () => save(base() + '-diagram.png', 'png', () => BSR.diagramBlob('png')),
    objects: () => save(base() + '.RData', 'RData', async () => b64bytes((await request('objects')).b64)),
    bundle: () => save(base() + '.zip', 'zip', bundle),
  };
  const NEEDS = {
    metrics: () => (BSR.runs || []).length > 0 || 'Add a "track metrics" block and run the simulation first',
    pops: () => BSR.lastRunData.pops > 0 || 'Run the simulation first',
    individuals: () => BSR.lastRunData.pops > 0 || 'Run the simulation first',
    objects: () => BSR.lastRunData.pops > 0 || 'Run the simulation first',
    'plot-png': () => hasPlot() || 'No plot yet',
    'plot-svg': () => hasPlot() || 'No plot yet',
    'diagram-svg': () => (BSR.hasDiagram && BSR.hasDiagram()) || 'No breeding scheme to draw yet',
    'diagram-png': () => (BSR.hasDiagram && BSR.hasDiagram()) || 'No breeding scheme to draw yet',
  };

  const menu = $('bsr-export-menu');
  BSR.ui.menu($('bsr-export'), menu, () => {
    menu.querySelectorAll('[data-action]').forEach((b) => {
      const ok = NEEDS[b.dataset.action] ? NEEDS[b.dataset.action]() : true;
      b.disabled = ok !== true;
      b.title = ok === true ? '' : ok;
    });
  });
  BSR.runExport = async function (action) {
    try {
      await ACTIONS[action]();
    } catch (err) {
      alert('Could not export: ' + err.message);
    } finally {
      document.body.classList.remove('bsr-exporting');
    }
  };
  menu.addEventListener('click', (e) => {
    const it = e.target.closest('[data-action]');
    if (!it || it.disabled) return;
    BSR.ui.closeMenus();
    BSR.runExport(it.dataset.action);
  });
})();
