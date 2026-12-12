/* Hands-on lessons. Unlike the tour (which only points at the screen), a lesson asks
 * the learner to do each step and moves on when it sees the step done. The panel is
 * docked in the workspace and never blocks it; a ring marks where to work. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;
  const $ = (id) => document.getElementById(id);

  // ---- helpers used by the steps -------------------------------------------------
  const ws = () => BSR.workspace;
  const live = (type) => ws().getBlocksByType(type, false)
    .filter((b) => b.isEnabled() && b.getRootBlock().type === 'sim_start');
  const blockEl = (type) => () => {
    const b = ws().getBlocksByType(type, false)[0];
    return b ? (b.pathObject && b.pathObject.svgPath) || b.getSvgRoot() : null;
  };
  const category = (name) => () => Array.from(document.querySelectorAll('.blocklyToolboxCategory, .blocklyTreeRow'))
    .find((el) => el.textContent.trim() === name) || null;
  const tab = (id) => () => BSR.selectTab(id);
  const numIn = (b, key) => {
    const t = b.getInputTargetBlock(key);
    return t && t.type === 'math_number' ? Number(t.getFieldValue('NUM')) : NaN;
  };

  BSR.LESSONS = [
    {
      id: 'first-program', level: 'Beginner', minutes: 5,
      title: 'Your first breeding program',
      description: 'Assemble a program from two recipe blocks, run it, unpack a recipe, change one parameter and compare the runs.',
      start: null, // empty project
      steps: [
        { title: 'The start block', target: blockEl('sim_start'),
          text: 'Every program begins with this block. Only blocks connected below it run when you press <b>Run</b>.' },
        { title: 'Set up a population', target: category('Recipes'),
          text: 'Open <b>Recipes</b> in the palette and drag <b>set up a crop population</b> into the workspace, attaching it below the start block.',
          check: () => { const s = live('sim_start')[0] || ws().getBlocksByType('sim_start', false)[0]; return !!(s && s.getNextBlock() && s.getNextBlock().type === 'recipe_setup'); } },
        { title: 'Add breeding cycles', target: category('Recipes'),
          text: 'Drag <b>phenotypic selection</b> from Recipes and attach it below the setup recipe. Each cycle selects the 10 plants with the highest phenotypes and intercrosses them.',
          check: () => live('recipe_ps_cycles').length > 0 },
        { title: 'Run it', target: () => $('bsr-run'), waitRun: 1,
          text: 'Press <b>Run</b> (Ctrl+Enter). The simulation runs in a separate R session; the Console reports each cycle.' },
        { title: 'Read the plot', target: () => $('pane-bottom'), before: tab('pane-bottom-plots'),
          text: 'Mean genetic value increases each cycle while genetic variance declines: selection converts genetic variance into genetic gain and depletes it.' },
        { title: 'Look inside a recipe', target: blockEl('recipe_ps_cycles'),
          text: 'A recipe is a group of standard blocks. Right-click the <b>phenotypic selection</b> recipe and choose <b>Unpack into blocks</b>, or select it and use the button in Properties.',
          check: () => !ws().getBlocksByType('recipe_ps_cycles', false).length && live('controls_repeat_ext').length > 0 },
        { title: 'Change one thing', target: blockEl('select_cross'),
          text: 'The recipe consists of a <b>repeat</b> loop containing a selection step. In <b>select best 10</b>, change 10 to <b>5</b> to increase selection intensity.',
          check: () => live('select_cross').some((b) => numIn(b, 'NIND') === 5) },
        { title: 'Compare the two runs', target: () => $('bsr-pm-opts'), before: tab('pane-bottom-plots'), waitRun: 2,
          text: 'In the Plots toolbar, open <b>Options</b> and tick <b>Show previous runs</b>. Press <b>Run</b> again: the dashed lines show the first run.',
          check: () => !!BSR.settings.plot.history },
        { title: 'Summary',
          text: 'You assembled, ran, unpacked and modified a breeding program. Higher selection intensity typically gives faster initial gain but depletes genetic variance sooner. The next lesson introduces genomic selection; templates are under <b>New…</b>.' },
      ],
    },
    {
      id: 'genomic', level: 'Intermediate', minutes: 5,
      title: 'From phenotypic to genomic selection',
      description: 'Add a SNP chip, replace phenotypic with genomic selection, track prediction accuracy and compare the outcome.',
      start: '00_quick_start.bsim',
      steps: [
        { title: 'The starting point', target: blockEl('recipe_setup'),
          text: 'This program selects on phenotype. Genomic selection predicts breeding values from marker genotypes, so the population first needs a SNP chip.' },
        { title: 'Add a SNP chip', target: blockEl('recipe_setup'),
          text: 'In <b>set up a crop population</b>, set <b>SNPs per chromosome</b> to <b>100</b>.',
          check: () => live('recipe_setup').some((b) => Number(b.getFieldValue('NSNP')) >= 50) },
        { title: 'Swap the selection method', target: category('Recipes'),
          text: 'Drag the <b>phenotypic selection</b> recipe to the bin, then drag <b>genomic selection</b> from Recipes and attach it below the setup recipe.',
          check: () => live('recipe_gs_cycles').length > 0 && !live('recipe_ps_cycles').length },
        { title: 'Track prediction accuracy', target: () => $('pane-top'), before: tab('pane-top-metrics'),
          text: 'In the <b>Metrics</b> tab, tick <b>Prediction accuracy</b>: the correlation between predicted and true breeding values.',
          check: () => BSR.settings.metrics.indexOf('accuracy') >= 0 },
        { title: 'Run it', target: () => $('bsr-run'), waitRun: 1,
          text: 'Press <b>Run</b>. Each cycle now trains an RR-BLUP model on the phenotyped plants and selects on genomic estimated breeding values.' },
        { title: 'Read the results', target: () => $('pane-bottom'), before: tab('pane-bottom-plots'),
          text: 'Prediction accuracy measures how well the markers predict breeding values. Heterozygosity (He) usually declines faster than under phenotypic selection, because relatives receive similar predictions and are co-selected.' },
        { title: 'Summary',
          text: 'Unpack the genomic selection recipe to see its four steps (train, predict, track, select). The template <b>Compare phenotypic and genomic selection</b> runs both schemes side by side.' },
      ],
    },
  ];

  // ---- runner ----------------------------------------------------------------------
  const L = (BSR.lesson = { active: null });
  let idx = 0;
  let runs = 0;          // finished runs since the lesson started
  let stepRuns = 0;      // runs at the moment the current step was shown
  let done = false;
  let timer = null;
  let els = null;

  function build() {
    const panel = document.createElement('div');
    panel.className = 'bsr-lesson';
    panel.setAttribute('role', 'complementary');
    panel.setAttribute('aria-live', 'polite');
    const ring = document.createElement('div');
    ring.className = 'bsr-lesson-ring';
    $('bsr-editor').appendChild(panel);
    document.body.appendChild(ring);
    panel.addEventListener('click', (e) => {
      const t = e.target.closest('[data-l]');
      if (!t) return;
      if (t.dataset.l === 'next') go(idx + 1);
      else if (t.dataset.l === 'back') go(idx - 1);
      else L.stop();
    });
    els = { panel, ring };
  }

  function isDone(st) {
    const ranEnough = !st.waitRun || runs - stepRuns >= 1 && runs >= (st.waitRun === 2 ? 2 : 1);
    return (!st.check || st.check()) && (!st.waitRun || ranEnough);
  }

  function render() {
    const lesson = L.active;
    const st = lesson.steps[idx];
    const last = idx === lesson.steps.length - 1;
    const needs = !!(st.check || st.waitRun);
    els.panel.innerHTML =
      '<div class="bsr-lesson-head"><span class="bsr-lesson-name">' + esc(lesson.title) + '</span>' +
      '<button type="button" class="bsr-x" data-l="close" title="Leave the lesson" aria-label="Leave the lesson">×</button></div>' +
      '<div class="bsr-lesson-bar"><span style="width:' + Math.round(100 * (idx + 1) / lesson.steps.length) + '%"></span></div>' +
      '<div class="bsr-lesson-step">Step ' + (idx + 1) + ' of ' + lesson.steps.length + '</div>' +
      '<div class="bsr-lesson-title">' + esc(st.title) + '</div>' +
      '<div class="bsr-lesson-text">' + st.text + '</div>' +
      (needs ? '<div class="bsr-lesson-status' + (done ? ' ok' : '') + '">' + (done ? '✓ Done' : 'Your turn…') + '</div>' : '') +
      '<div class="bsr-lesson-foot">' +
      (idx > 0 ? '<button type="button" class="bsr-btn bsr-outline" data-l="back">Back</button>' : '') +
      '<span class="bsr-spacer"></span>' +
      '<button type="button" class="bsr-btn ' + (needs && !done ? 'bsr-outline' : 'bsr-primary') + '" data-l="next">' +
      (last ? 'Finish' : needs && !done ? 'Skip' : 'Next') + '</button></div>';
  }

  function placeRing() {
    const st = L.active.steps[idx];
    const t = st.target && st.target();
    if (!t || done) { els.ring.style.display = 'none'; return; }
    const r = t.getBoundingClientRect();
    if (!r.width && !r.height) { els.ring.style.display = 'none'; return; }
    els.ring.style.display = '';
    els.ring.style.left = (r.left - 4) + 'px';
    els.ring.style.top = (r.top - 4) + 'px';
    els.ring.style.width = (r.width + 8) + 'px';
    els.ring.style.height = (r.height + 8) + 'px';
  }

  function tick() {
    if (!L.active) return;
    const st = L.active.steps[idx];
    const now = (st.check || st.waitRun) ? isDone(st) : false;
    if (now !== done) {
      done = now;
      render();
      // show the tick briefly, then move on by itself
      if (done) { const at = idx; setTimeout(() => { if (L.active && idx === at && done) go(idx + 1); }, 1200); }
    }
    placeRing();
  }

  function go(i) {
    const lesson = L.active;
    if (i < 0) i = 0;
    if (i >= lesson.steps.length) { L.stop(); return; }
    idx = i;
    stepRuns = runs;
    done = false;
    const st = lesson.steps[idx];
    if (st.before) st.before();
    done = (st.check || st.waitRun) ? isDone(st) : false;
    render();
    placeRing();
  }

  L.start = async function (id) {
    const lesson = BSR.LESSONS.find((x) => x.id === id);
    if (!lesson) return;
    if (BSR.tour && BSR.tour.active) BSR.tour.stop();
    if (BSR.state.dirty && !confirm('The lesson starts a new project. Discard unsaved changes to the current project?')) return;
    BSR.ui.closeModal();
    try { await BSR.loadTemplate(lesson.start || ''); } catch (e) { alert('Could not open the lesson project: ' + e.message); return; }
    if (!els) build();
    L.active = lesson;
    runs = 0;
    els.panel.style.display = '';
    clearInterval(timer);
    timer = setInterval(tick, 300);
    go(0);
  };

  L.stop = function () {
    L.active = null;
    clearInterval(timer);
    if (els) { els.panel.remove(); els.ring.remove(); els = null; }
  };

  document.addEventListener('bsr:runfinished', (e) => {
    if (L.active && e.detail && e.detail.ok) { runs++; tick(); }
  });

  // ---- lesson picker -------------------------------------------------------------------
  BSR.showLessons = function () {
    const body = document.createElement('div');
    body.innerHTML = '<p class="bsr-lead">Short lessons where you do each step yourself. The lesson panel sits in the corner of the workspace and moves on as soon as it sees a step done.</p>' +
      '<div class="bsr-tpl-list">' + BSR.LESSONS.map((l, i) =>
        '<button type="button" class="bsr-tpl" data-i="' + i + '">' +
        '<span class="bsr-tpl-head"><span class="bsr-tpl-title">' + esc(l.title) + '</span><span class="bsr-tag">' + esc(l.level) + '</span></span>' +
        '<span class="bsr-tpl-desc">' + esc(l.description) + '</span>' +
        '<span class="bsr-tpl-learn">About ' + l.minutes + ' minutes · ' + l.steps.length + ' steps</span></button>').join('') + '</div>';
    body.addEventListener('click', (e) => {
      const el = e.target.closest('.bsr-tpl');
      if (el) setTimeout(() => L.start(BSR.LESSONS[Number(el.dataset.i)].id), 0);
    });
    BSR.ui.modal({ title: 'Lessons', body: body, wide: true, buttons: [{ label: 'Cancel' }] });
  };
})();
