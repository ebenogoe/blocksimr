/* FounderForge integration: the "founders from a FounderForge run" block asks R what
   a run folder holds (founder population size, chromosomes, markers, saved traits),
   opens a native folder dialog, and starts FounderForge itself from the Founders
   palette. R side: R/founderforge.R. */
(function () {
  'use strict';
  const TYPE = 'founders_founderforge';
  const esc = (s) => BSR.ui.esc(s == null ? '' : String(s));
  const pending = {};
  let nonce = 0;
  let ws = null;
  const checked = new Map(); // block id -> folder already checked by R in this session

  function ask(input, payload) {
    return new Promise((resolve) => {
      const id = ++nonce;
      pending[id] = resolve;
      Shiny.setInputValue(input, Object.assign({ nonce: id }, payload), { priority: 'event' });
    });
  }

  // Keep what R found with the block (saved in the project), then re-check the program.
  function store(block, info) {
    if (!block || block.isDeadOrDying()) return;
    delete info.nonce;
    if (info.ok && info.run) checked.set(block.id, info.run);
    if (info.ok && info.run && block.getFieldValue('FOLDER') !== info.run) {
      info.path = info.run;
      block.data = JSON.stringify(info);
      block.setFieldValue(info.run, 'FOLDER'); // fires a change: re-validated there
    } else {
      info.path = block.getFieldValue('FOLDER');
      block.data = JSON.stringify(info);
    }
    BSR.refresh();
    const sel = Blockly.getSelected && Blockly.getSelected();
    if (sel === block) BSR.showProperties(block, BSR.problems());
  }

  const timers = {};
  function check(block) {
    const path = block.getFieldValue('FOLDER');
    if (!path || checked.get(block.id) === path) return;
    clearTimeout(timers[block.id]);
    timers[block.id] = setTimeout(async () => {
      const info = await ask('bsr_ff_check', { path: path });
      if (block.getFieldValue('FOLDER') === path) store(block, info);
    }, 250);
  }

  async function pick(block) {
    document.body.classList.add('bsr-busy');
    let info;
    try { info = await ask('bsr_ff_pick', { start: block.getFieldValue('FOLDER') || null }); }
    finally { document.body.classList.remove('bsr-busy'); }
    if (info.cancelled) return;
    if (info.noDialog) { typePath(block); return; }
    if (!info.ok) { BSR.ui.modal({ title: 'Not a FounderForge run', body: '<p>' + esc(info.error) + '</p>', buttons: [{ label: 'OK', primary: true }] }); return; }
    Blockly.Events.setGroup(true);
    store(block, info);
    Blockly.Events.setGroup(false);
  }

  function typePath(block) {
    const f = block.getField('FOLDER');
    f.typing = true;
    f.showEditor();
  }

  async function launch() {
    document.body.classList.add('bsr-busy');
    try {
      Shiny.setInputValue('bsr_ff_launch', Date.now(), { priority: 'event' });
      await new Promise((resolve) => { launch.done = resolve; });
    } finally { document.body.classList.remove('bsr-busy'); }
  }
  function launched(m) {
    if (launch.done) { launch.done(); launch.done = null; }
    if (m.ok) return;
    if (!m.installed) {
      BSR.ui.modal({
        title: 'FounderForge is not installed',
        body: '<p>FounderForge prepares your own marker data (VCF, HapMap, numeric or PLINK) as an AlphaSimR founder population: ' +
          'quality control, filtering and export, without code.</p><p>Install it once from R, then click <b>Open FounderForge…</b> again:</p>' +
          '<pre class="bsr-code bsr-snippet">remotes::install_github("ebenogoe/FounderForge")</pre>' +
          '<p class="bsr-muted bsr-small">Already have a FounderForge run folder? Use the “founders from a FounderForge run” block without installing it.</p>',
        buttons: [{ label: 'Close', primary: true }],
      });
    } else {
      BSR.ui.modal({ title: 'Could not start FounderForge', body: '<p>' + esc(m.error) + '</p>', buttons: [{ label: 'OK', primary: true }] });
    }
  }

  // ---- Properties pane: the folder, what it holds, and buttons ---------------------
  function summary(d) {
    const n = (x) => Number(x).toLocaleString();
    const parts = [n(d.nInd) + ' individuals', n(d.nChr) + ' chromosome' + (d.nChr === 1 ? '' : 's'),
      n(d.nLoci) + ' markers'];
    if (d.ploidy !== 2) parts.push('ploidy ' + d.ploidy);
    const traits = [].concat(d.traits || []);
    const tr = !d.hasSP ? 'no trait settings saved'
      : d.nTraits ? 'trait' + (d.nTraits === 1 ? '' : 's') + ': ' + traits.join(', ') + (d.varE ? ' (with heritability)' : '')
        : 'trait settings saved, no traits';
    return parts.join(' · ') + '<br>' + esc(tr);
  }
  function panel(block) {
    const path = block.getFieldValue('FOLDER');
    const d = BSR.ffInfo(block);
    const ok = d && d.ok && d.path === path;
    return '<div class="bsr-ff-box">' +
      '<div class="bsr-ff-label">Run folder</div>' +
      '<div class="bsr-ff-path">' + (path ? esc(path) : '<span class="bsr-muted">No folder chosen yet</span>') + '</div>' +
      (ok ? '<div class="bsr-ff-sum">' + summary(d) + '</div>' : '') +
      '<div class="bsr-ff-actions">' +
        '<button type="button" class="bsr-btn bsr-outline" data-ff="pick">' + BSR.icon('open') + 'Choose folder…</button>' +
        '<button type="button" class="bsr-btn bsr-link" data-ff="type">Type a path</button>' +
        '<span class="bsr-spacer"></span>' +
        '<button type="button" class="bsr-btn bsr-link" data-ff="launch">Open FounderForge…</button>' +
      '</div></div>';
  }
  function wirePanel(box, block) {
    box.querySelectorAll('[data-ff]').forEach((b) => b.addEventListener('click', () => {
      const act = b.dataset.ff;
      if (act === 'pick') pick(block);
      else if (act === 'type') typePath(block);
      else launch();
    }));
  }

  BSR.ff = {
    pick: pick,
    launch: launch,
    init: function (workspace) {
      ws = workspace;
      const spec = BSR.SPEC_BY_TYPE[TYPE];
      spec.panel = panel;
      spec.wirePanel = wirePanel;
      ws.registerButtonCallback('bsr_founderforge', () => launch());
      ws.addChangeListener((e) => {
        if (e.type === Blockly.Events.BLOCK_CREATE) {
          (e.ids || [e.blockId]).forEach((id) => { const b = ws.getBlockById(id); if (b && b.type === TYPE) check(b); });
        } else if (e.type === Blockly.Events.BLOCK_CHANGE && e.name === 'FOLDER') {
          const b = ws.getBlockById(e.blockId);
          if (b && b.type === TYPE) check(b);
        }
      });
      const wire = () => {
        Shiny.addCustomMessageHandler('bsr_ff_info', (m) => {
          const p = pending[m.nonce];
          if (p) { delete pending[m.nonce]; p(m); }
        });
        Shiny.addCustomMessageHandler('bsr_ff_launched', launched);
      };
      if (window.Shiny && Shiny.addCustomMessageHandler) wire();
      else document.addEventListener('DOMContentLoaded', wire);
    },
  };
})();
