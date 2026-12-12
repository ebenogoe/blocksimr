/* Workspace setup, project files, and the link between Blockly and the Shiny server. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const AUTOSAVE = 'blocksimr.autosave';
  const PREFS = 'blocksimr.prefs';
  const $ = (id) => document.getElementById(id);

  // ---- Preferences (per machine, not per project) ----
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; } })();
  const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
  BSR.advanced = !!prefs.advanced;
  $('bsr-advanced').checked = BSR.advanced;

  // ---- Workspace ----
  const ws = Blockly.inject('blocklyDiv', {
    toolbox: BSR.toolbox,
    theme: BSR.theme,
    renderer: 'zelos',
    media: 'bsr/blockly/media/',
    grid: { spacing: 24, length: 2, colour: '#dde0e3', snap: true },
    zoom: { controls: true, wheel: false, startScale: 0.8, maxScale: 2, minScale: 0.4, scaleSpeed: 1.15, pinch: true },
    move: { scrollbars: true, drag: true, wheel: true },
    trashcan: true,
    sounds: false,
    oneBasedIndex: true,
    plugins: { blockDragger: BSR.MultiDragger },
  });
  BSR.workspace = ws;
  BSR.initMultiSelect(ws);
  BSR.ff.init(ws);
  ws.addChangeListener(Blockly.Events.disableOrphans);

  const EMPTY = {
    blocks: { languageVersion: 0, blocks: [{ type: 'sim_start', x: 40, y: 40, fields: { SEED: 123 } }] },
  };
  const defaultSettings = () => ({ metrics: BSR.DEFAULT_TRACKED.slice(), plot: Object.assign({}, BSR.PLOT_DEFAULTS) });
  BSR.settings = defaultSettings();

  const state = (BSR.state = { fileName: null, fileHandle: null, dirty: false, loading: false, clean: '' });
  const snapshot = () => JSON.stringify({ ws: Blockly.serialization.workspaces.save(ws), settings: BSR.settings });
  function updateTitle() {
    document.title = (state.fileName || 'Untitled') + (state.dirty ? ' •' : '') + ' - blocksimr';
  }
  function markClean() { state.clean = snapshot(); state.dirty = false; updateTitle(); }
  BSR.projectBaseName = () => (state.fileName ? state.fileName.replace(/\.bsim$/, '') : 'breeding-scheme');

  function autosave() {
    try {
      localStorage.setItem(AUTOSAVE, JSON.stringify({ name: state.fileName, workspace: Blockly.serialization.workspaces.save(ws), settings: BSR.settings }));
    } catch (err) { /* storage unavailable */ }
  }

  function applySettings(s) {
    const d = defaultSettings();
    BSR.settings = {
      metrics: s && Array.isArray(s.metrics) && s.metrics.length ? s.metrics.filter((m) => BSR.METRICS.some((x) => x.id === m)) : d.metrics,
      plot: Object.assign(d.plot, (s && s.plot) || {}),
    };
    BSR.renderMetrics();
    BSR.syncPlotToolbar();
    BSR.drawPlot();
  }

  function loadWorkspace(json, name, settings) {
    state.loading = true;
    try {
      // Clear without undo/change events. disable()/enable() is a counter, so the
      // pair must match exactly or every later event is silently dropped.
      Blockly.Events.disable();
      try { ws.clear(); } finally { Blockly.Events.enable(); }
      Blockly.serialization.workspaces.load(json, ws);
    } finally {
      // Blockly fires the load's events on a zero-delay timer; ignore them too.
      setTimeout(() => { state.loading = false; }, 0);
    }
    applySettings(settings);
    BSR.refreshAdvanced(ws);
    state.fileName = name || null;
    markClean();
    refresh();
    autosave();
    // show the program's top-left corner (centering hides the start of wide programs)
    requestAnimationFrame(() => {
      if (!ws.getTopBlocks(false).length) return;
      const bb = ws.getBlocksBoundingBox();
      ws.scroll(-bb.left * ws.scale + 30, -bb.top * ws.scale + 30);
    });
    BSR.showProperties(null, lastProblems);
    setTimeout(() => { ws.clearUndo(); syncUndo(); }, 0); // a freshly opened project has nothing to undo
  }

  // ---- Undo / redo buttons: enabled when Blockly has something to undo or redo ----
  const undoBtn = $('bsr-undo');
  const redoBtn = $('bsr-redo');
  function syncUndo() {
    undoBtn.disabled = ws.getUndoStack().length === 0;
    redoBtn.disabled = ws.getRedoStack().length === 0;
  }
  undoBtn.addEventListener('click', () => { ws.undo(false); syncUndo(); });
  redoBtn.addEventListener('click', () => { ws.undo(true); syncUndo(); });
  ws.addChangeListener(syncUndo);

  BSR.newBlank = function () { state.fileHandle = null; loadWorkspace(EMPTY, null, null); };

  // ---- Live refresh: code pane, problems, properties ----
  let lastProblems = [];
  BSR.refresh = () => refresh();
  function refresh() {
    $('bsr-rcode').textContent = BSR.generate(ws, { full: false, tracked: BSR.settings.metrics }).code;
    lastProblems = BSR.validate(ws);
    BSR.showProblems(ws, lastProblems);
    const pb = $('bsr-problems');
    const nErr = lastProblems.filter((p) => p.level === 'error').length;
    if (lastProblems.length) {
      pb.style.display = '';
      pb.innerHTML = BSR.icon('warn') + '<span>' + lastProblems.length + ' problem' + (lastProblems.length > 1 ? 's' : '') + '</span>';
      pb.classList.toggle('has-errors', nErr > 0);
    } else {
      pb.style.display = 'none';
    }
  }
  BSR.problems = () => lastProblems;

  let problemCursor = 0;
  $('bsr-problems').addEventListener('click', () => {
    if (!lastProblems.length) return;
    const p = lastProblems[problemCursor % lastProblems.length];
    problemCursor++;
    const b = ws.getBlockById(p.id);
    if (!b) return;
    ws.centerOnBlock(p.id);
    b.select();
    BSR.selectTab('pane-top-properties');
    BSR.showProperties(b, lastProblems);
  });

  BSR.onSettingsChanged = function (opts) {
    if (!(opts && opts.plotOnly)) refresh();
    const dirty = snapshot() !== state.clean;
    if (dirty !== state.dirty) { state.dirty = dirty; updateTitle(); }
    autosave();
  };

  let timer = null;
  ws.addChangeListener((e) => {
    if (e.type === Blockly.Events.SELECTED) {
      if (e.newElementId) {
        BSR.showProperties(ws.getBlockById(e.newElementId), lastProblems);
      } else {
        // Blockly also deselects when focus leaves the workspace (e.g. clicking a
        // pane tab). Only clear Properties for clicks inside the workspace.
        setTimeout(() => {
          if ($('blocklyDiv').contains(document.activeElement)) BSR.showProperties(null, lastProblems);
        }, 0);
      }
      return;
    }
    const dragEnd = e.type === Blockly.Events.BLOCK_DRAG && !e.isStart;
    if ((e.isUiEvent && !dragEnd) || state.loading) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      // a change clears runtime errors shown on blocks
      ws.getAllBlocks(false).forEach((b) => { if (b.bsrRuntimeError) b.bsrRuntimeError = null; });
      refresh();
      const dirty = snapshot() !== state.clean;
      if (dirty !== state.dirty) { state.dirty = dirty; updateTitle(); }
      autosave();
      const sel = Blockly.getSelected && Blockly.getSelected();
      if (sel && sel.type) BSR.showProperties(sel, lastProblems);
      if (e.type === Blockly.Events.BLOCK_CREATE || e.type === Blockly.Events.BLOCK_DELETE) BSR.renderMetrics();
    }, 150);
  });

  // ---- All arguments toggle ----
  $('bsr-advanced').addEventListener('change', (e) => {
    BSR.advanced = e.target.checked;
    prefs.advanced = BSR.advanced;
    savePrefs();
    BSR.refreshAdvanced(ws);
    const tb = ws.getToolbox();
    if (tb && tb.getFlyout() && tb.getFlyout().isVisible()) tb.refreshSelection();
    const sel = Blockly.getSelected && Blockly.getSelected();
    if (sel && sel.type) BSR.showProperties(sel, lastProblems);
  });

  // ---- Files ----
  const hasFS = 'showSaveFilePicker' in window;
  const BSIM_TYPE = { description: 'blocksimr project', accept: { 'application/json': ['.bsim'] } };

  function projectJson() {
    return JSON.stringify({
      format: 'blocksimr', version: 1, title: BSR.projectBaseName(),
      settings: BSR.settings,
      workspace: Blockly.serialization.workspaces.save(ws),
    }, null, 1);
  }

  function download(text, name, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // Save text through the native save dialog when available (Edge/Chrome).
  BSR.saveText = async function (text, name, mime, type) {
    if (hasFS) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name, types: [type] });
        const w = await h.createWritable(); await w.write(text); await w.close();
        return h;
      } catch (e) {
        if (e.name !== 'AbortError') alert('Could not save: ' + e.message);
        return null;
      }
    }
    download(text, name, mime);
    return true;
  };

  async function saveProject(forceNew) {
    const text = projectJson();
    if (hasFS) {
      try {
        if (!state.fileHandle || forceNew) {
          state.fileHandle = await window.showSaveFilePicker({ suggestedName: state.fileName || 'breeding-scheme.bsim', types: [BSIM_TYPE] });
        }
        const w = await state.fileHandle.createWritable();
        await w.write(text);
        await w.close();
        state.fileName = state.fileHandle.name;
      } catch (e) {
        if (e.name !== 'AbortError') alert('Could not save: ' + e.message);
        return;
      }
    } else {
      download(text, state.fileName || 'breeding-scheme.bsim', 'application/json');
    }
    markClean();
    autosave();
  }

  BSR.openFromText = function (text, name, opts) {
    let doc;
    try { doc = JSON.parse(text); } catch (e) { alert('This file is not a blocksimr project.'); return false; }
    const wsJson = doc.workspace || doc;
    try { loadWorkspace(wsJson, name, doc.settings); } catch (e) { alert('Could not open project: ' + e.message); return false; }
    if (opts && opts.template) state.fileHandle = null;
    return true;
  };

  async function openProject() {
    if (state.dirty && !confirm('Discard unsaved changes to the current project?')) return;
    if ('showOpenFilePicker' in window) {
      try {
        const [h] = await window.showOpenFilePicker({ types: [BSIM_TYPE] });
        const file = await h.getFile();
        if (BSR.openFromText(await file.text(), file.name)) state.fileHandle = h;
      } catch (e) { if (e.name !== 'AbortError') alert('Could not open: ' + e.message); }
    } else {
      $('bsr-file').click();
    }
  }
  $('bsr-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) BSR.openFromText(await file.text(), file.name);
    e.target.value = '';
  });

  // Used by export.js
  BSR.scriptText = () => BSR.generate(ws, { full: true, tracked: BSR.settings.metrics }).code;
  BSR.projectJson = projectJson;

  $('bsr-new').addEventListener('click', () => BSR.showTemplates());
  $('bsr-open').addEventListener('click', openProject);
  $('bsr-save').addEventListener('click', () => saveProject(false));

  // ---- Help menu ----
  BSR.ui.menu($('bsr-help'), $('bsr-help-menu'));
  $('bsr-help-menu').addEventListener('click', (e) => {
    const it = e.target.closest('[data-action]');
    const act = it && it.dataset.action;
    if (!act) return;
    BSR.ui.closeMenus();
    if (act === 'tour') BSR.tour.start();
    else if (act === 'lessons') BSR.showLessons();
    else if (act === 'welcome') BSR.showWelcome();
    else if (act === 'keys') {
      BSR.ui.modal({ title: 'Keyboard shortcuts', buttons: [{ label: 'Close', primary: true }],
        body: '<table class="bsr-kv bsr-keys">' + [
          ['Ctrl+Enter', 'Run'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as…'], ['Ctrl+O', 'Open…'],
          ['Ctrl+N', 'New project from a template'], ['Ctrl+Z / Ctrl+Y', 'Undo / redo in the workspace'],
          ['Ctrl+C / Ctrl+V', 'Copy / paste blocks'], ['Delete', 'Delete the selected blocks'],
          ['Shift+drag', 'Select several blocks (on empty workspace)'], ['Shift+click', 'Add or remove a block from the selection'],
          ['Ctrl+A', 'Select all blocks'], ['Esc', 'Clear the selection'],
        ].map(([k, v]) => '<tr><th><kbd>' + k + '</kbd></th><td>' + v + '</td></tr>').join('') + '</table>' });
    } else if (act === 'about') BSR.showAbout();
  });

  // ---- Run / Stop ----
  const consoleEl = $('bsr-console');
  function consoleAppend(text, cls) {
    const atBottom = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 30;
    const span = document.createElement('span');
    if (cls) span.className = cls;
    span.textContent = text;
    consoleEl.appendChild(span);
    if (consoleEl.childNodes.length > 4000) consoleEl.removeChild(consoleEl.firstChild);
    if (atBottom) consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  function setRunState(st) {
    $('bsr-run').disabled = st !== 'idle' && st !== 'error';
    $('bsr-stop').disabled = st !== 'running';
  }
  setRunState('starting');

  function run() {
    if ($('bsr-run').disabled || !window.Shiny || !Shiny.setInputValue) return;
    refresh();
    const g = BSR.generate(ws, { full: true, trace: true, tracked: BSR.settings.metrics });
    const errors = lastProblems.filter((p) => p.level === 'error');
    if (g.warnings.includes('no-start') || errors.length) {
      BSR.selectTab('pane-top-console');
      consoleEl.textContent = '';
      if (g.warnings.includes('no-start')) {
        consoleAppend('Nothing to run: add a “when Run is clicked” block from the Start category and attach blocks below it.\n', 'bsr-err');
      } else {
        consoleAppend('Not run: fix ' + (errors.length === 1 ? 'this problem' : 'these ' + errors.length + ' problems') +
          ' first (the blocks show a warning icon; click the problem count in the top bar to go to each one):\n\n', 'bsr-err');
        errors.forEach((p, i) => consoleAppend('  ' + (i + 1) + '. ' + p.msg + '\n', 'bsr-err'));
      }
      return;
    }
    ws.getAllBlocks(false).forEach((b) => { if (b.bsrRuntimeError) { b.bsrRuntimeError = null; } });
    BSR.showProblems(ws, lastProblems);
    Shiny.setInputValue('bsr_run', { code: g.code, t: Date.now() }, { priority: 'event' });
  }
  $('bsr-run').addEventListener('click', run);
  $('bsr-stop').addEventListener('click', () => {
    if (window.Shiny) Shiny.setInputValue('bsr_stop', Date.now(), { priority: 'event' });
  });

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || BSR.ui.modalOpen() || (BSR.tour && BSR.tour.active)) return;
    const k = e.key.toLowerCase();
    if (e.key === 'Enter') { e.preventDefault(); run(); }
    else if (k === 's') { e.preventDefault(); saveProject(e.shiftKey); }
    else if (k === 'o') { e.preventDefault(); openProject(); }
    else if (k === 'n') { e.preventDefault(); BSR.showTemplates(); }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.dirty && state.fileName) { e.preventDefault(); e.returnValue = ''; }
  });

  // ---- Shiny messages ----
  function wireShiny() {
    Shiny.addCustomMessageHandler('bsr_status', (m) => {
      const el = $('bsr-status');
      el.textContent = m.text;
      el.dataset.state = m.state;
      setRunState(m.state === 'busy' ? (m.text.indexOf('Starting') === 0 ? 'starting' : 'running') : m.state);
      if (m.alphasimr) BSR.alphasimrVersion = m.alphasimr;
      if (m.app) BSR.appVersion = m.app;
    });
    Shiny.addCustomMessageHandler('bsr_console', (m) => {
      if (m.clear) consoleEl.textContent = '';
      if (m.text) consoleAppend(m.text, m.error ? 'bsr-err' : null);
    });
    Shiny.addCustomMessageHandler('bsr_tab', (m) => BSR.selectTab(m.id));
    Shiny.addCustomMessageHandler('bsr_results', (m) => {
      BSR.setRuns(m.runs || []);
      document.dispatchEvent(new CustomEvent('bsr:runfinished', { detail: { ok: m.ok } }));
    });
    Shiny.addCustomMessageHandler('bsr_error_block', (m) => {
      const b = m.id && ws.getBlockById(m.id);
      if (!b) return;
      b.bsrRuntimeError = m.message;
      b.setWarningText('⚠ Error when this block ran:\n' + m.message);
      b.warningText = '__runtime__'; // the next validation pass replaces it
      ws.centerOnBlock(m.id);
      b.select();
      BSR.showProperties(b, lastProblems);
    });
  }
  if (window.Shiny && Shiny.addCustomMessageHandler) wireShiny();
  else document.addEventListener('DOMContentLoaded', wireShiny);
  window.jQuery(document).on('shiny:connected', () => Shiny.setInputValue('bsr_ready', true));

  // ---- Start-up: helpers + docs, then restore the last session ----
  Promise.all([
    fetch('bsr/r/bsr_helpers.R').then((r) => r.text()).then((t) => { BSR.HELPERS = t; }),
    fetch('bsr/docs/alphasimr-docs.json').then((r) => r.json()).then((d) => { BSR.docs = d.docs; BSR.docsVersion = d.version; })
      .catch(() => { BSR.docs = {}; }),
  ]).finally(() => {
    const sel = Blockly.getSelected && Blockly.getSelected();
    BSR.showProperties(sel && sel.type ? sel : null, lastProblems);
  });

  (function restore() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUTOSAVE)); } catch (e) { saved = null; }
    try {
      if (saved && saved.workspace) { loadWorkspace(saved.workspace, saved.name, saved.settings); return; }
    } catch (e) { console.warn('Could not restore autosave', e); }
    loadWorkspace(EMPTY, null, null);
  })();
  BSR.renderMetrics();
  setTimeout(() => BSR.maybeWelcome(), 300);
})();
