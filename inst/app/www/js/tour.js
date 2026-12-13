/* Guided tour: highlights one part of the screen at a time with a short explanation.
 * Esc leaves the tour; Enter / Right arrow go forward, Left arrow goes back. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;
  const $ = (id) => document.getElementById(id);

  const blockEl = (type, whole) => {
    const ws = BSR.workspace;
    const b = ws && ws.getBlocksByType(type, true)[0];
    // the block's own outline: getSvgRoot() would include every block attached below it
    if (!b) return null;
    return (!whole && b.pathObject && b.pathObject.svgPath) || b.getSvgRoot();
  };
  const tabFirst = (id) => () => BSR.selectTab(id);

  const STEPS = [
    { title: 'Welcome', text: 'This tour introduces each part of the interface. The open example is a 10-cycle phenotypic selection program. Use <b>Next</b> or the arrow keys; <b>Esc</b> ends the tour.' },
    { target: () => document.querySelector('.blocklyToolboxDiv, .blocklyToolbox'), title: 'Block palette',
      text: 'Blocks are grouped by function: founder genomes, simulation setup, populations, crossing, selection, genomic prediction and measurement. Select a category and drag a block into the workspace.' },
    { target: () => $('bsr-editor'), title: 'Workspace', pad: -2,
      text: 'The breeding program is assembled here. Statement blocks connect vertically and run from top to bottom. Value blocks (populations, numbers) fill the inputs of other blocks.' },
    { target: () => blockEl('sim_start'), title: 'The start block', ensureVisible: 'sim_start',
      text: 'Only blocks connected below this block are run. With \u201csame results every run\u201d ticked, the seed fixes the random number stream, so results are reproducible. Untick it to draw an independent replicate on each run.' },
    { target: () => blockEl('controls_repeat_ext', true), title: 'Breeding cycles', ensureVisible: 'controls_repeat_ext',
      text: 'The <b>repeat</b> block runs its contents once per cycle. Here each cycle selects the 10 individuals with the highest phenotypes, intercrosses them and records the new population.' },
    { target: () => $('pane-top'), before: tabFirst('pane-top-properties'), title: 'Properties',
      text: 'Selecting a block shows the AlphaSimR function it calls, the AlphaSimR documentation for each argument, any problems with the block, and the R code it generates.' },
    { target: () => $('bsr-advanced').parentElement, title: 'All arguments',
      text: 'Blocks show the essential arguments only. Tick <b>All arguments</b> to show every AlphaSimR argument, such as the trait used for selection or the number of progeny per cross.' },
    { target: () => $('pane-top'), before: tabFirst('pane-top-metrics'), title: 'What to measure',
      text: 'The <b>Metrics</b> tab sets what each <b>track metrics</b> block records: mean and variance of genetic values, heritability, prediction accuracy, heterozygosity, inbreeding, effective population size (Ne), minor allele frequency and others.' },
    { target: () => $('bsr-run'), title: 'Run the simulation', waitRun: true,
      text: 'Press <b>Run</b> (Ctrl+Enter). The script runs in a separate R session, so the interface remains responsive; <b>Stop</b> interrupts the run.' },
    { target: () => $('pane-top'), before: tabFirst('pane-top-console'), title: 'Console',
      text: 'Output from the simulation appears here, one line per tracked step. On an error, the message is shown here and the block that produced it is selected.' },
    { target: () => $('pane-bottom'), before: tabFirst('pane-bottom-plots'), title: 'Plots',
      text: 'Each tracked metric is drawn in its own panel. The toolbar selects metrics and series and switches to a single chart; <b>Options</b> overlays earlier runs for comparison, and <b>Format…</b> sets titles, axis labels, fonts, colours and the size of the exported figure.' },
    { target: () => $('pane-bottom'), before: tabFirst('pane-bottom-populations'), title: 'Populations',
      text: 'After a run, each population is listed with its size and summary statistics, similar to the Environment pane in RStudio.' },
    { target: () => $('pane-top'), before: tabFirst('pane-top-rcode'), title: 'The R code',
      text: 'The program as a standard AlphaSimR script. <b>Export</b> saves it together with the results, plots and R objects of the last run. The script runs in R without blocksimr.' },
    { target: () => $('pane-top'), before: tabFirst('pane-top-diagram'), title: 'Scheme diagram',
      text: 'The same program drawn as a breeding scheme: populations as boxes, the steps between them, loops as frames, and dashed arrows to where each new cycle starts. Click a box to select its block; the diagram can be saved as SVG or PNG.' },
    { target: () => $('bsr-new'), title: 'Templates',
      text: '<b>New…</b> opens a template: genetic drift, genomic selection, phenotypic versus genomic selection, doubled-haploid line development, and animal breeding with separate sexes.' },
    { target: () => $('bsr-help'), title: 'End of tour',
      text: 'Lessons, and this tour, are under <b>Help</b>. The workspace is autosaved in this window; <b>Save</b> writes a project file.' },
  ];

  const tour = (BSR.tour = { active: false });
  let idx = 0;
  let els = null;
  let runListener = null;

  function build() {
    const block = document.createElement('div');
    block.className = 'bsr-tour-block';
    const spot = document.createElement('div');
    spot.className = 'bsr-tour-spot';
    const pop = document.createElement('div');
    pop.className = 'bsr-tour-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-live', 'polite');
    document.body.append(block, spot, pop);
    els = { block, spot, pop };
  }

  function place() {
    if (!els) return;
    const st = STEPS[idx];
    const t = st.target ? st.target() : null;
    const pop = els.pop;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!t) {
      els.spot.style.cssText = 'left:' + vw / 2 + 'px;top:' + vh / 2 + 'px;width:0;height:0';
      pop.style.left = Math.round((vw - pop.offsetWidth) / 2) + 'px';
      pop.style.top = Math.round((vh - pop.offsetHeight) / 2.4) + 'px';
      return;
    }
    const r = t.getBoundingClientRect();
    const pad = st.pad === undefined ? 6 : st.pad;
    const box = { left: Math.max(2, r.left - pad), top: Math.max(2, r.top - pad),
      right: Math.min(vw - 2, r.right + pad), bottom: Math.min(vh - 2, r.bottom + pad) };
    els.spot.style.cssText = 'left:' + box.left + 'px;top:' + box.top + 'px;width:' + (box.right - box.left) +
      'px;height:' + (box.bottom - box.top) + 'px';
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const gap = 12;
    const fits = {
      right: box.right + gap + pw <= vw - 8, left: box.left - gap - pw >= 8,
      below: box.bottom + gap + ph <= vh - 8, above: box.top - gap - ph >= 8,
    };
    let x;
    let y;
    if (fits.right) { x = box.right + gap; y = box.top; }
    else if (fits.left) { x = box.left - gap - pw; y = box.top; }
    else if (fits.below) { x = box.left; y = box.bottom + gap; }
    else if (fits.above) { x = box.left; y = box.top - gap - ph; }
    else { x = box.left + 16; y = box.top + 16; } // large targets: inside, top-left
    x = Math.min(Math.max(8, x), vw - pw - 8);
    y = Math.min(Math.max(8, y), vh - ph - 8);
    pop.style.left = Math.round(x) + 'px';
    pop.style.top = Math.round(y) + 'px';
  }

  function render() {
    const st = STEPS[idx];
    if (st.before) st.before();
    if (st.ensureVisible && BSR.workspace) {
      const b = BSR.workspace.getBlocksByType(st.ensureVisible, true)[0];
      const ed = $('bsr-editor').getBoundingClientRect();
      if (b) {
        const r = b.getSvgRoot().getBoundingClientRect();
        if (r.top < ed.top || r.bottom > ed.bottom || r.left < ed.left || r.right > ed.right) BSR.workspace.centerOnBlock(b.id);
      }
    }
    // skip steps whose target is missing (e.g. no loop in the current project)
    if (st.target && !st.target()) { idx += 1; if (idx >= STEPS.length) return tour.stop(); return render(); }

    const waiting = st.waitRun && !$('bsr-run').disabled;
    els.block.classList.toggle('pass', !!st.waitRun);
    els.pop.innerHTML =
      '<div class="bsr-tour-step">' + (idx + 1) + ' of ' + STEPS.length + '</div>' +
      '<div class="bsr-tour-title">' + esc(st.title) + '</div>' +
      '<div class="bsr-tour-text">' + st.text + '</div>' +
      (waiting ? '<div class="bsr-tour-wait">Waiting for you to press Run…</div>' : '') +
      '<div class="bsr-tour-foot">' +
      '<button type="button" class="bsr-btn bsr-link" data-t="end">' + (idx === STEPS.length - 1 ? '' : 'Leave tour') + '</button>' +
      '<span class="bsr-spacer"></span>' +
      (idx > 0 ? '<button type="button" class="bsr-btn bsr-outline" data-t="back">Back</button>' : '') +
      '<button type="button" class="bsr-btn bsr-primary" data-t="next">' +
      (idx === STEPS.length - 1 ? 'Finish' : waiting ? 'Skip' : 'Next') + '</button></div>';
    els.pop.querySelector('[data-t=end]').style.visibility = idx === STEPS.length - 1 ? 'hidden' : '';
    if (runListener) { document.removeEventListener('bsr:runfinished', runListener); runListener = null; }
    if (st.waitRun) {
      runListener = () => setTimeout(() => tour.go(idx + 1), 400);
      document.addEventListener('bsr:runfinished', runListener, { once: true });
    }
    requestAnimationFrame(place);
    const next = els.pop.querySelector('[data-t=next]');
    if (next) next.focus();
  }

  tour.go = function (i) {
    if (!tour.active) return;
    if (i < 0) i = 0;
    if (i >= STEPS.length) { tour.stop(); return; }
    // going back over a skipped step should not loop forward again
    idx = i;
    render();
  };

  tour.start = async function (opts) {
    opts = opts || {};
    BSR.ui.closeModal();
    BSR.ui.closeMenus();
    const ws = BSR.workspace;
    const needsExample = !ws.getBlocksByType('controls_repeat_ext', false).length;
    if (opts.loadExample || needsExample) {
      if (needsExample && BSR.state.dirty && !opts.loadExample &&
          !confirm('The tour opens an example project. Discard unsaved changes to the current project?')) return;
      if (needsExample || opts.loadExample) {
        try { await BSR.loadTemplate('01_phenotypic_selection.bsim'); } catch (e) { /* tour still works */ }
      }
    }
    if (!els) build();
    tour.active = true;
    document.body.classList.add('bsr-touring');
    els.pop.addEventListener('click', onClick);
    idx = 0;
    render();
  };

  tour.stop = function () {
    tour.active = false;
    document.body.classList.remove('bsr-touring');
    if (runListener) { document.removeEventListener('bsr:runfinished', runListener); runListener = null; }
    if (els) { els.block.remove(); els.spot.remove(); els.pop.remove(); els = null; }
  };

  function onClick(e) {
    const t = e.target.closest('[data-t]');
    if (!t) return;
    if (t.dataset.t === 'next') tour.go(idx + 1);
    else if (t.dataset.t === 'back') tour.go(idx - 1);
    else tour.stop();
  }

  document.addEventListener('keydown', (e) => {
    if (!tour.active) return;
    if (e.key === 'Escape') { e.preventDefault(); tour.stop(); }
    else if (e.key === 'ArrowRight' || (e.key === 'Enter' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); tour.go(idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); tour.go(idx - 1); }
  }, true);
  window.addEventListener('resize', () => { if (tour.active) place(); });
})();
