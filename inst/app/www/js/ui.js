/* Small UI helpers: modal dialogs and dropdown menus. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const ui = (BSR.ui = {});

  ui.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---- Modal dialog ------------------------------------------------------------
  // ui.modal({title, body (HTML string or element), buttons: [{label, primary, action}], wide, onClose})
  let current = null;
  ui.modal = function (opts) {
    ui.closeModal();
    const root = document.getElementById('bsr-modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'bsr-backdrop';
    const dlg = document.createElement('div');
    dlg.className = 'bsr-dialog' + (opts.wide ? ' wide' : '') + (opts.cls ? ' ' + opts.cls : '');
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.innerHTML = '<div class="bsr-dialog-head"><span class="bsr-dialog-title"></span>' +
      '<button type="button" class="bsr-x" title="Close" aria-label="Close">×</button></div>' +
      '<div class="bsr-dialog-body"></div><div class="bsr-dialog-foot"></div>';
    dlg.querySelector('.bsr-dialog-title').textContent = opts.title || '';
    const body = dlg.querySelector('.bsr-dialog-body');
    if (typeof opts.body === 'string') body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
    const foot = dlg.querySelector('.bsr-dialog-foot');
    (opts.buttons || []).forEach((b) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'bsr-btn ' + (b.primary ? 'bsr-primary' : 'bsr-outline');
      el.textContent = b.label;
      el.addEventListener('click', () => { if (b.action) b.action(); if (b.close !== false) ui.closeModal(); });
      foot.appendChild(el);
    });
    if (!foot.children.length) foot.remove();
    dlg.querySelector('.bsr-x').addEventListener('click', () => ui.closeModal());
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) ui.closeModal(); });
    backdrop.appendChild(dlg);
    root.appendChild(backdrop);
    current = { el: backdrop, onClose: opts.onClose };
    // focus the main button; without one, the dialog itself (keyboard users can Tab on)
    const primary = dlg.querySelector('.bsr-primary');
    if (primary) primary.focus();
    else { dlg.tabIndex = -1; dlg.style.outline = 'none'; dlg.focus(); }
    return dlg;
  };
  ui.closeModal = function () {
    if (!current) return;
    const c = current;
    current = null;
    c.el.remove();
    if (c.onClose) c.onClose();
  };
  ui.modalOpen = () => !!current;

  // ---- Dropdown menus -------------------------------------------------------------
  // ui.menu(button, panel): toggles `panel` below `button`; closes on outside click / Esc.
  const openMenus = new Set();
  ui.menu = function (button, panel, onOpen) {
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = panel.classList.contains('open');
      ui.closeMenus();
      if (!open) {
        if (onOpen) onOpen();
        panel.classList.add('open');
        button.classList.add('pressed');
        place(button, panel);
        openMenus.add([button, panel]);
      }
    });
    panel.addEventListener('click', (e) => e.stopPropagation());
  };
  // Menus are positioned against the window, not their pane, so a pane's overflow
  // never clips them or scrolls sideways; they flip to stay on screen.
  function place(button, panel) {
    const r = button.getBoundingClientRect();
    panel.style.position = 'fixed';
    panel.style.right = 'auto';
    panel.style.left = '0px';
    panel.style.top = '0px';
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    let x = r.left;
    if (x + w > window.innerWidth - 6) x = Math.max(6, r.right - w);
    let y = r.bottom + 2;
    if (y + h > window.innerHeight - 6 && r.top - h - 2 > 6) y = r.top - h - 2;
    panel.style.left = Math.round(x) + 'px';
    panel.style.top = Math.round(y) + 'px';
  }
  window.addEventListener('resize', () => ui.closeMenus());
  ui.closeMenus = function () {
    openMenus.forEach(([b, p]) => { p.classList.remove('open'); b.classList.remove('pressed'); });
    openMenus.clear();
  };
  document.addEventListener('click', () => ui.closeMenus());
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (openMenus.size) { ui.closeMenus(); return; }
    if (current && !(BSR.tour && BSR.tour.active)) ui.closeModal();
  });
})();
