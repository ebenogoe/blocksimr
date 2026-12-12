/* Selecting several blocks at once.
   Shift+drag on empty workspace draws a selection box (a plain drag still scrolls);
   Shift+click adds or removes a block; Ctrl+A selects everything. Dragging any
   selected block moves the whole selection; Delete, Ctrl+C, Ctrl+X, Ctrl+V and the
   context menu act on all of it. Each action is one undo step.

   A selection is a set of blocks. A block brings the blocks nested inside it, but
   not the blocks stacked below it, so a few blocks can be taken out of the middle
   of a stack: the stack closes up behind them. */
(function () {
  const sel = new Set();
  let ws = null;
  let pill = null;
  let clip = null;          // { units: [{ state, x, y }] } from our own copy
  let collapseOnUp = false; // a click (no drag) on a selected block selects just that block

  const alive = (b) => b && !b.isDeadOrDying() && b.workspace === ws;
  function prune() { sel.forEach((b) => { if (!alive(b)) sel.delete(b); }); }

  // Blocks nested in b's inputs (statement bodies, value inputs), not the stack below.
  function nested(b) {
    const next = b.getNextBlock();
    const out = [];
    b.getChildren(false).forEach((c) => { if (c !== next) c.getDescendants(false).forEach((d) => out.push(d)); });
    return out;
  }
  const real = (b) => !b.isInsertionMarker() && !b.isShadow();
  function add(b) { if (!real(b)) return; sel.add(b); nested(b).forEach((d) => { if (real(d)) sel.add(d); }); }
  const addAll = (b) => b.getDescendants(false).forEach((d) => { if (real(d)) sel.add(d); });
  function remove(b) { sel.delete(b); nested(b).forEach((d) => sel.delete(d)); }

  // A unit is a run of consecutive selected blocks whose parent is not selected:
  // the pieces that move, copy and delete together.
  function units() {
    prune();
    const out = [];
    sel.forEach((b) => {
      const p = b.getParent();
      if (p && sel.has(p)) return;
      let last = b;
      while (last.getNextBlock() && sel.has(last.getNextBlock())) last = last.getNextBlock();
      out.push({ first: b, last: last });
    });
    return out;
  }
  function members(u) {
    const all = new Set(u.first.getDescendants(false));
    const tail = u.last.getNextBlock();
    if (tail) tail.getDescendants(false).forEach((d) => all.delete(d));
    return all;
  }
  const unitOf = (block, us) => us.find((u) => members(u).has(block));
  // shadow blocks (the number slots) never count as movable or deletable themselves
  const movable = (u) => [...members(u)].every((b) => b.isShadow() || b.isMovable());
  const deletable = (u) => [...members(u)].every((b) => b.isShadow() || b.isDeletable());

  // Take a unit out of its stack and close the stack up behind it.
  function detach(u) {
    const tail = u.last.getNextBlock();
    const prev = u.first.previousConnection && u.first.previousConnection.targetConnection;
    if (tail) tail.unplug(false);
    u.first.unplug(false);
    if (tail && prev && !prev.targetBlock() && tail.previousConnection) prev.connect(tail.previousConnection);
  }

  // ---- painting --------------------------------------------------------------------
  function paint() {
    prune();
    if (!ws) return;
    ws.getAllBlocks(false).forEach((b) => {
      const root = b.getSvgRoot && b.getSvgRoot();
      if (root) root.classList.toggle('bsr-multi', sel.has(b));
    });
    const n = sel.size;
    pill.hidden = n === 0;
    if (n) {
      pill.innerHTML = '<b>' + n + ' block' + (n === 1 ? '' : 's') + ' selected</b>' +
        '<span>Drag to move</span><span><kbd>Delete</kbd></span><span><kbd>Ctrl+C</kbd></span><span><kbd>Esc</kbd> to clear</span>';
    }
  }
  function clear() { if (sel.size) { sel.clear(); paint(); } }
  BSR.clearBlockSelection = clear;

  // ---- dragging the selection --------------------------------------------------------
  class MultiDragger extends Blockly.dragging.Dragger {
    onDragStart(e) {
      this.others = [];
      const grabbed = this.draggable;
      const us = grabbed instanceof Blockly.BlockSvg && sel.has(grabbed) ? units() : [];
      const mine = us.length ? unitOf(grabbed, us) : null;
      if (!mine || !us.every(movable)) { clear(); return super.onDragStart(e); }
      collapseOnUp = false;
      const ownGroup = !Blockly.Events.getGroup();
      if (ownGroup) Blockly.Events.setGroup(true);  // one undo step for the whole move
      if (mine.last.getNextBlock() || mine.first !== grabbed) detach(mine);
      this.draggable = mine.first;
      this.startLoc = mine.first.getRelativeToSurfaceXY();
      us.forEach((u) => {
        if (u === mine) return;
        detach(u);
        u.first.bringToFront();
        this.others.push({ block: u.first, start: u.first.getRelativeToSurfaceXY(), deletable: deletable(u) });
      });
      return super.onDragStart(e);
    }
    onDrag(e, delta) {
      super.onDrag(e, delta);
      if (!this.others.length) return;
      const d = this.pixelsToWorkspaceUnits(delta);
      this.others.forEach((o) => o.block.translate(o.start.x + d.x, o.start.y + d.y));
    }
    onDragEnd(e) {
      if (!this.others.length) return super.onDragEnd(e);
      const pt = e instanceof PointerEvent ? new Blockly.utils.Coordinate(e.clientX, e.clientY) : null;
      const del = pt && this.wouldDeleteDraggable(pt, this.draggable);
      const revert = pt && this.shouldReturnToStart(pt, this.draggable);
      const group = Blockly.Events.getGroup();
      const primary = this.draggable;
      const start = this.startLoc;
      if (del || revert) {
        this.others.forEach((o) => { if (del && o.deletable) o.block.dispose(false); else o.block.moveTo(o.start); });
        super.onDragEnd(e);
      } else {
        super.onDragEnd(e);
        // Move the rest by exactly what the grabbed stack moved, in the same event
        // group so a single undo reverts the whole move. Blockly snaps the grabbed
        // stack to the grid on the next tick, so follow it again after that.
        const others = this.others;
        const follow = () => {
          if (!alive(primary)) return;
          const now = primary.getRelativeToSurfaceXY();
          Blockly.Events.setGroup(group || true);
          others.forEach((o) => {
            if (alive(o.block)) o.block.moveTo(new Blockly.utils.Coordinate(o.start.x + now.x - start.x, o.start.y + now.y - start.y));
          });
          Blockly.Events.setGroup(false);
        };
        follow();
        setTimeout(follow, 0);
      }
      setTimeout(paint, 0);
    }
    onDragRevert(e) {
      super.onDragRevert(e);
      (this.others || []).forEach((o) => o.block.moveTo(o.start));
      setTimeout(paint, 0);
    }
  }
  BSR.MultiDragger = MultiDragger;

  // ---- delete, copy, paste ---------------------------------------------------------
  function deleteSelection() {
    const us = units().filter(deletable);
    if (!us.length) return;
    Blockly.Events.setGroup(true);
    us.forEach((u) => { if (alive(u.first)) { detach(u); u.first.dispose(false); } });
    Blockly.Events.setGroup(false);
    clear();
  }
  function copySelection() {
    const us = units();
    if (!us.length) return false;
    clip = {
      units: us.map((u) => {
        const state = Blockly.serialization.blocks.save(u.first, { addCoordinates: false, addNextBlocks: true, saveIds: false });
        let s = state;
        let b = u.first;
        while (b !== u.last) { s = s.next.block; b = b.getNextBlock(); }
        delete s.next;
        const xy = u.first.getRelativeToSurfaceXY();
        return { state: state, x: xy.x, y: xy.y };
      }),
    };
    return true;
  }
  function paste(offset) {
    if (!clip) return;
    Blockly.Events.setGroup(true);
    sel.clear();
    clip.units.forEach((u) => {
      const st = Object.assign({}, u.state, { x: u.x + offset, y: u.y + offset });
      addAll(Blockly.serialization.blocks.append(st, ws, { recordUndo: true }));
    });
    Blockly.Events.setGroup(false);
    paint();
  }
  const duplicate = () => { if (copySelection()) { paste(32); clip.units.forEach((u) => { u.x += 32; u.y += 32; }); } };

  // ---- context menu: act on the selection when the clicked block is part of it -------
  const multiOn = (scope) => sel.size > 1 && scope.block && sel.has(scope.block);
  function wrapBuiltIn(id) {
    const item = Blockly.ContextMenuRegistry.registry.getItem(id);
    if (!item) return;
    const pre = item.preconditionFn;
    item.preconditionFn = (scope, e) => (multiOn(scope) ? 'hidden' : pre(scope, e));
  }

  // ---- set-up ------------------------------------------------------------------------
  BSR.initMultiSelect = function (workspace) {
    ws = workspace;
    const div = ws.getInjectionDiv();
    pill = document.createElement('div');
    pill.className = 'bsr-multi-pill';
    pill.hidden = true;
    div.appendChild(pill);

    const reg = Blockly.ContextMenuRegistry.registry;
    const BLOCK = Blockly.ContextMenuRegistry.ScopeType.BLOCK;
    reg.register({ id: 'bsr_multi_duplicate', scopeType: BLOCK, weight: -20,
      displayText: () => 'Duplicate ' + sel.size + ' selected blocks',
      preconditionFn: (s) => (multiOn(s) ? 'enabled' : 'hidden'), callback: duplicate });
    reg.register({ id: 'bsr_multi_delete', scopeType: BLOCK, weight: -19,
      displayText: () => 'Delete ' + sel.size + ' selected blocks',
      preconditionFn: (s) => (multiOn(s) ? (units().some(deletable) ? 'enabled' : 'disabled') : 'hidden'),
      callback: deleteSelection });
    ['blockDuplicate', 'blockDelete'].forEach(wrapBuiltIn);

    ws.addChangeListener((e) => {
      if (e.type === Blockly.Events.BLOCK_DELETE || e.type === Blockly.Events.FINISHED_LOADING) setTimeout(paint, 0);
    });

    const svg = ws.getParentSvg();
    const blockAt = (target) => {
      const g = target.closest && target.closest('.blocklyDraggable[data-id]');
      return g && !target.closest('.blocklyFlyout') ? ws.getBlockById(g.getAttribute('data-id')) : null;
    };
    const onBackground = (target) => !target.closest('.blocklyDraggable, .blocklyScrollbarHandle, .blocklyScrollbarBackground, .blocklyZoom, .blocklyTrash, .blocklyFlyout, .blocklyBubbleCanvas > *');

    svg.addEventListener('pointerdown', (e) => {
      const b = blockAt(e.target);
      if (b) {
        if (e.shiftKey && e.button === 0) {
          e.stopPropagation(); e.preventDefault();
          const root = b.isShadow() ? b.getParent() : b;
          if (sel.has(root)) remove(root); else add(root);
          paint();
          return;
        }
        if (!sel.has(b)) clear();
        else collapseOnUp = e.button === 0;
        return;
      }
      if (!onBackground(e.target)) return;
      if (!(e.shiftKey && e.button === 0)) { clear(); return; }
      // Shift+drag on the background: selection box
      e.stopPropagation(); e.preventDefault();
      const x0 = e.clientX;
      const y0 = e.clientY;
      const box = document.createElement('div');
      box.className = 'bsr-marquee';
      document.body.appendChild(box);
      const draw = (x1, y1) => {
        Object.assign(box.style, { left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px',
          width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
      };
      draw(x0, y0);
      const move = (ev) => draw(ev.clientX, ev.clientY);
      const up = (ev) => {
        document.removeEventListener('pointermove', move, true);
        document.removeEventListener('pointerup', up, true);
        box.remove();
        if (Math.abs(ev.clientX - x0) < 4 && Math.abs(ev.clientY - y0) < 4) return;
        const toWs = (x, y) => Blockly.utils.svgMath.screenToWsCoordinates(ws, new Blockly.utils.Coordinate(x, y));
        const a = toWs(Math.min(x0, ev.clientX), Math.min(y0, ev.clientY));
        const z = toWs(Math.max(x0, ev.clientX), Math.max(y0, ev.clientY));
        ws.getAllBlocks(false).forEach((blk) => {
          if (!real(blk)) return;
          const p = blk.getRelativeToSurfaceXY();
          if (p.x >= a.x && p.y >= a.y && p.x + blk.width <= z.x && p.y + blk.height <= z.y) add(blk);
        });
        paint();
      };
      document.addEventListener('pointermove', move, true);
      document.addEventListener('pointerup', up, true);
    }, true);

    document.addEventListener('pointerup', () => {
      if (collapseOnUp) { collapseOnUp = false; setTimeout(clear, 0); }
    }, true);

    // Keys act on the selection while it exists (window capture: before Blockly's own).
    window.addEventListener('keydown', (e) => {
      const t = document.activeElement;
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (typing || BSR.ui.modalOpen() || Blockly.WidgetDiv.isVisible() || Blockly.DropDownDiv.isVisible()) return;
      const inWs = !t || t === document.body || div.contains(t);
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (mod && key === 'a' && inWs) {
        stop();
        ws.getTopBlocks(false).forEach(addAll);
        paint();
        return;
      }
      if (mod && key === 'c' && !sel.size) { clip = null; return; } // Blockly copies one block
      if (mod && key === 'v' && clip && inWs) { stop(); paste(32); clip.units.forEach((u) => { u.x += 32; u.y += 32; }); return; }
      prune();
      if (!sel.size) return;
      if (e.key === 'Escape') { stop(); clear(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { stop(); deleteSelection(); }
      else if (mod && key === 'c') { stop(); copySelection(); }
      else if (mod && key === 'x') { stop(); if (copySelection()) deleteSelection(); }
    }, true);
  };
})();
