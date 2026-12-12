/* Start page, New project dialog (templates with previews) and About. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;
  const icon = BSR.icon;
  const SHOW = 'blocksimr.startPage';     // '0': do not open the start page at startup

  const json = (id) => { try { return JSON.parse(document.getElementById(id).textContent || 'null'); } catch (e) { return null; } };
  BSR.templates = json('bsr-templates');
  if (!Array.isArray(BSR.templates)) BSR.templates = [];
  BSR.info = json('bsr-info') || {};
  BSR.appVersion = BSR.appVersion || BSR.info.app;
  BSR.alphasimrVersion = BSR.alphasimrVersion || BSR.info.alphasimr;

  const EMPTY = { file: '', title: 'Empty project', level: '', learn: [],
    description: 'Only the start block. Build your own scheme from the palette.' };

  BSR.loadTemplate = async function (file) {
    if (!file) { BSR.newBlank(); return true; }
    const res = await fetch('bsr/templates/' + encodeURIComponent(file));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return BSR.openFromText(await res.text(), null, { template: true });
  };

  // ---- Template cards ----
  // Each template file carries illustration: {icon, accent, repeat, steps: [[icon, caption], ...]}.
  // The card shows one icon for what the template is about and the steps as a quiet line of text.
  const BLANK = { icon: 'plus', accent: '#6B7F8E', steps: [['', 'start block only'], ['', 'add your own steps']] };
  function card(t, i) {
    const il = t.illustration || BLANK;
    const flow = (il.steps || []).map((st) => '<span>' + esc(st[1]) + '</span>')
      .join('<span class="bsr-flow-sep" aria-hidden="true">' + icon('next') + '</span>');
    const learn = t.learn && t.learn.length ? ' title="Covers: ' + esc([].concat(t.learn).join(', ')) + '"' : '';
    return '<button type="button" class="bsr-tpl" role="option" data-i="' + i + '" style="--acc:' + esc(il.accent) + '"' + learn + '>' +
      '<span class="bsr-tpl-top">' +
        '<span class="bsr-tpl-icon">' + icon(il.icon || 'blocks') + '</span>' +
        '<span class="bsr-tpl-titles"><span class="bsr-tpl-title">' +
          esc(t.title).replace(/(\S+-\S+)/g, '<span class="bsr-nowrap">$1</span>') + '</span>' +
        (t.level ? '<span class="bsr-tpl-level">' + esc(t.level) + '</span>' : '') + '</span>' +
        (il.repeat ? '<span class="bsr-tpl-rep">' + icon('repeat') + esc(il.repeat) + '</span>' : '') +
      '</span>' +
      '<span class="bsr-tpl-desc">' + esc(t.description) + '</span>' +
      '<span class="bsr-tpl-flow">' + flow + '</span>' +
      '</button>';
  }
  function cardsHtml(items) {
    return '<div class="bsr-tpl-list" role="listbox">' + items.map(card).join('') + '</div>';
  }

  function bindCards(root, items, after) {
    root.addEventListener('click', async (e) => {
      const el = e.target.closest('.bsr-tpl');
      if (!el) return;
      const t = items[Number(el.dataset.i)];
      if (BSR.state.dirty && !confirm('Discard unsaved changes to the current project?')) return;
      BSR.ui.closeModal();
      try { await BSR.loadTemplate(t.file); } catch (err) { alert('Could not open the template: ' + err.message); }
      if (after) after(t);
    });
  }

  BSR.showTemplates = function (opts) {
    opts = opts || {};
    const items = [EMPTY].concat(BSR.templates);
    const body = document.createElement('div');
    body.className = 'bsr-templates';
    body.innerHTML = '<p class="bsr-lead">Start from a ready-made breeding scheme and change it, or start empty. ' +
      'Every template runs as it is: open one and press <b>Run</b>.</p>' + cardsHtml(items);
    bindCards(body, items, opts.after);
    BSR.ui.modal({ title: 'New project', body: body, wide: true, buttons: [{ label: 'Cancel' }] });
  };

  // ---- Start page ----
  BSR.showWelcome = function () {
    const items = BSR.templates.slice();
    const i = BSR.info;
    const body = document.createElement('div');
    body.className = 'bsr-start';
    const act = (go, ic, label, note) => '<button type="button" class="bsr-start-act" data-go="' + go + '">' + icon(ic) +
      '<span>' + label + (note ? '<small>' + note + '</small>' : '') + '</span></button>';
    body.innerHTML =
      '<aside class="bsr-start-side">' +
        '<img class="bsr-start-logo" src="bsr/img/logo.svg" alt="blocksimr logo" width="104" height="120">' +
        '<p class="bsr-start-tagline">Build breeding-program simulations by snapping blocks together. ' +
        'Behind every block is real AlphaSimR code, and that code is always one tab away.</p>' +
        '<div class="bsr-start-group">Start</div>' +
        act('blank', 'new', 'New empty project') +
        act('open', 'open', 'Open a project…') +
        '<div class="bsr-start-group">Learn</div>' +
        act('tour', 'tour', 'Take the guided tour', 'Two minutes around the screen') +
        act('lessons', 'lesson', 'Lessons', 'Build and run a program yourself') +
        '<div class="bsr-start-foot">' +
          '<label class="bsr-check"><input type="checkbox" id="bsr-start-show"> Show this page at startup</label>' +
          '<div class="bsr-start-ver">blocksimr ' + esc(i.app || '') + ' · AlphaSimR ' + esc(i.alphasimr || '') + ' · R ' + esc(i.r || '') + '</div>' +
        '</div>' +
      '</aside>' +
      '<section class="bsr-start-main">' +
        '<div class="bsr-start-head">Start from a template</div>' +
        '<p class="bsr-start-sub">Every template runs as it is: open one, press Run, then change it.</p>' +
        cardsHtml(items) +
      '</section>';
    const show = body.querySelector('#bsr-start-show');
    show.checked = localStorage.getItem(SHOW) !== '0';
    show.addEventListener('change', () => localStorage.setItem(SHOW, show.checked ? '1' : '0'));
    body.querySelector('.bsr-start-side').addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (!b) return;
      BSR.ui.closeModal();
      const go = b.dataset.go;
      setTimeout(() => {
        if (go === 'blank') { if (!BSR.state.dirty || confirm('Discard unsaved changes to the current project?')) BSR.newBlank(); }
        else if (go === 'open') document.getElementById('bsr-open').click();
        else if (go === 'tour') BSR.tour.start({ loadExample: true });
        else if (go === 'lessons') BSR.showLessons();
      }, 0);
    });
    bindCards(body.querySelector('.bsr-start-main'), items);
    BSR.ui.modal({ title: 'Start page', body: body, wide: true, cls: 'bsr-start-dlg' });
  };

  BSR.maybeWelcome = function () {
    if (localStorage.getItem(SHOW) !== '0') BSR.showWelcome();
  };

  // ---- About ----
  const REPO = 'https://github.com/ebenogoe/blocksimr';
  BSR.showAbout = function () {
    const i = BSR.info;
    const ext = (href, label) => '<a href="' + href + '" target="_blank" rel="noopener">' + esc(label) + icon('link') + '</a>';
    const row = (k, v) => '<tr><th>' + k + '</th><td>' + v + '</td></tr>';
    const plotlyJs = window.Plotly && Plotly.version ? Plotly.version : '';
    const body =
      '<div class="bsr-about">' +
      '<header class="bsr-about-head">' +
        '<img src="bsr/img/logo.svg" alt="" width="62" height="72">' +
        '<div><div class="bsr-about-name">blocksimr <span>' + esc(i.app || '') + '</span></div>' +
        '<div class="bsr-about-sub">A block editor for breeding-program simulations with AlphaSimR</div></div>' +
      '</header>' +

      '<h4>Author</h4>' +
      '<p><b>Ebenezer Ogoe</b><br>PhD student, Department of Agronomy and Horticulture, University of Nebraska-Lincoln<br>' +
      'Rice Lab (Dr Brian Rice)</p>' +
      '<p>blocksimr was built to make breeding simulations accessible to students, breeders and researchers ' +
      'who do not write R: you design the program with blocks, and the app writes and runs the AlphaSimR code.</p>' +
      '<p class="bsr-about-links">' + ext(REPO, 'Source code on GitHub') + ext(REPO + '/issues', 'Report a problem or suggest a feature') + '</p>' +

      '<h4>How it works</h4>' +
      '<ul class="bsr-about-list">' +
        '<li>Blocks are translated into an ordinary AlphaSimR script (the <b>R Code</b> tab). <b>Run</b> executes it in a separate ' +
        'R session on this computer. Nothing is sent over the internet.</li>' +
        '<li>Each run starts from a clean session, so results depend only on the blocks. <b>Stop</b> interrupts a run; ' +
        'the last 10 runs stay in this window for comparison and are lost when you close it.</li>' +
        '<li><b>Same results every run</b> (on the start block) sets a random seed and runs AlphaSimR on one CPU thread, ' +
        'which reproducibility needs. Untick it for independent replicates; AlphaSimR then uses all ' +
        (i.cores ? esc(i.cores) + ' ' : '') + 'threads, which is faster for large simulations.</li>' +
        '<li>Project files (<code>.bsim</code>) are plain-text JSON with your blocks, tracked metrics and plot settings. ' +
        'They do not contain results: open the project and run it again.</li>' +
        '<li><b>Export</b> saves the R script, the results as CSV, the plot, the R objects (.RData) or all of it in one .zip. The R script runs in any R session with AlphaSimR installed ' +
        '(the small metric-tracking helpers are included). Keep it with your results as the exact record of what was simulated.</li>' +
        '<li>Populations live in memory. Thousands of individuals with dense SNP chips over many cycles can need several GB of RAM ' +
        'and minutes per run; start small and scale up.</li>' +
      '</ul>' +

      '<h4>Citing</h4>' +
      '<p>If you publish results, cite AlphaSimR, which does the simulating:</p>' +
      '<p class="bsr-cite">Gaynor RC, Gorjanc G, Hickey JM (2021). AlphaSimR: an R package for breeding program simulations. ' +
      '<i>G3 Genes|Genomes|Genetics</i> 11(2): jkaa017. ' + ext('https://doi.org/10.1093/g3journal/jkaa017', 'doi:10.1093/g3journal/jkaa017') + '</p>' +

      '<h4>Versions</h4>' +
      '<table class="bsr-kv">' +
        row('blocksimr', esc(i.app || '')) + row('AlphaSimR', esc(i.alphasimr || '')) +
        row('R', esc(i.r || '') + (i.platform ? ' <span class="bsr-muted">(' + esc(i.platform) + ')</span>' : '')) +
        row('CPU threads', esc(i.cores || '')) +
        row('Blockly', esc(Blockly.VERSION || '')) + row('plotly.js', esc(plotlyJs)) + row('shiny', esc(i.shiny || '')) +
      '</table>' +

      '<h4>Licence</h4>' +
      '<p>blocksimr is free software under the GNU GPL, version 3 or later. It includes Blockly (Apache 2.0), ' +
      'plotly.js (MIT) and Lucide icons (ISC); their licence texts ship with the package.</p>' +
      '</div>';
    BSR.ui.modal({ title: 'About blocksimr', body: body, wide: true, buttons: [{ label: 'Close', primary: true }] });
  };
})();
