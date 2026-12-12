/* Pane tabs and draggable splitters. */
(function () {
  'use strict';
  const BSR = (globalThis.BSR = globalThis.BSR || {});
  const STORE = 'blocksimr.layout';

  function notifyResize() {
    if (BSR.workspace) Blockly.svgResize(BSR.workspace);
    window.dispatchEvent(new Event('resize'));
  }

  // ---- Tabs ----
  BSR.selectTab = function (panelId) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const box = panel.closest('.bsr-tabbed');
    box.querySelectorAll('.bsr-tab').forEach((t) => t.classList.toggle('active', t.dataset.target === panelId));
    box.querySelectorAll('.bsr-tabpanel').forEach((p) => {
      const on = p.id === panelId;
      if (p.classList.contains('active') !== on) {
        p.classList.toggle('active', on);
        // Tell Shiny that outputs inside became visible / hidden.
        if (window.jQuery) window.jQuery(p).trigger(on ? 'shown' : 'hidden');
      }
    });
    if (window.jQuery) window.setTimeout(() => window.dispatchEvent(new Event('resize')), 0);
  };
  document.querySelectorAll('.bsr-tab').forEach((t) =>
    t.addEventListener('click', () => BSR.selectTab(t.dataset.target)));

  // ---- Splitters ----
  const main = document.getElementById('bsr-main');
  const right = document.getElementById('bsr-right');
  const top = document.getElementById('bsr-pane-top');
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } })();
  if (saved.rightWidth) right.style.width = saved.rightWidth + 'px';
  if (saved.topFrac) top.style.flexBasis = (saved.topFrac * 100) + '%';

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        rightWidth: right.getBoundingClientRect().width,
        topFrac: top.getBoundingClientRect().height / right.getBoundingClientRect().height,
      }));
    } catch (e) { /* storage unavailable */ }
  }

  function drag(gutter, onMove) {
    gutter.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      gutter.setPointerCapture(e.pointerId);
      gutter.classList.add('dragging');
      document.body.classList.add('bsr-resizing');
      const move = (ev) => { onMove(ev); notifyResize(); };
      const up = () => {
        gutter.removeEventListener('pointermove', move);
        gutter.removeEventListener('pointerup', up);
        gutter.classList.remove('dragging');
        document.body.classList.remove('bsr-resizing');
        save();
        notifyResize();
      };
      gutter.addEventListener('pointermove', move);
      gutter.addEventListener('pointerup', up);
    });
  }

  drag(document.getElementById('bsr-gutter-v'), (e) => {
    const box = main.getBoundingClientRect();
    const w = Math.min(Math.max(box.right - e.clientX - 3, 260), box.width - 420);
    right.style.width = w + 'px';
  });
  drag(document.getElementById('bsr-gutter-h'), (e) => {
    const box = right.getBoundingClientRect();
    const frac = Math.min(Math.max((e.clientY - box.top - 3) / box.height, 0.12), 0.88);
    top.style.flexBasis = (frac * 100) + '%';
  });

  window.addEventListener('resize', () => { if (BSR.workspace) Blockly.svgResize(BSR.workspace); });
})();
