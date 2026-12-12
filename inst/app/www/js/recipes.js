/* Recipe blocks: each one stands for a short program of ordinary blocks.
 * BSR.RECIPES[type](x) returns that program as Blockly JSON. The same JSON is used to
 * (1) generate the recipe's R code, through a temporary headless workspace, and
 * (2) Unpack: replace the recipe in the workspace with those blocks.
 * So a recipe always runs exactly what it unpacks to. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const R = BSR.R;

  const numShadow = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });

  // A spec block as JSON; values are numbers (number sockets), blocks (sockets) or field values.
  function blk(type, values) {
    values = values || {};
    const s = BSR.SPEC_BY_TYPE[type];
    const all = Object.assign({}, s.args, s.adv || {});
    const out = { type: type, fields: {}, inputs: {} };
    for (const [key, v] of Object.entries(values)) {
      const a = all[key];
      if (!a) throw new Error(type + ': unknown argument ' + key);
      if (a.kind === 'num') out.inputs[key] = typeof v === 'number' ? numShadow(v) : Object.assign({ block: v }, numShadow(a.def));
      else if (['pop', 'model', 'any'].includes(a.kind)) out.inputs[key] = { block: v };
      else out.fields[key] = v;
    }
    for (const [key, a] of Object.entries(s.args || {})) {
      if (a.kind === 'num' && !out.inputs[key]) out.inputs[key] = numShadow(a.def);
    }
    return out;
  }
  function chain(list) {
    list = list.filter(Boolean);
    for (let i = 0; i < list.length - 1; i++) list[i].next = { block: list[i + 1] };
    return list[0];
  }

  // Helpers handed to a recipe. `create`: make missing helper variables in the
  // workspace (Unpack); otherwise a missing variable is referred to by its name.
  function context(block, create) {
    const vm = block.workspace.getVariableMap();
    const ref = (name) => {
      let v = vm.getVariable(name, '');
      if (!v && create) v = vm.createVariable(name, '');
      return v ? { id: v.getId(), name: v.getName() } : { id: name, name: name };
    };
    const fieldVar = (key) => {
      const v = block.getField(key).getVariable();
      return v ? { id: v.getId(), name: v.getName() } : ref('pop');
    };
    const varRef = (x) => (typeof x === 'string' ? ref(x) : x);
    return {
      n: (key) => Number(block.getFieldValue(key)),
      on: (key) => block.getFieldValue(key) === 'TRUE',
      v: fieldVar,
      get: (x) => ({ type: 'variables_get', fields: { VAR: varRef(x) } }),
      set: (x, value) => ({ type: 'variables_set', fields: { VAR: varRef(x) }, inputs: { VALUE: { block: value } } }),
      blk: blk,
      repeat: (n, body) => ({ type: 'controls_repeat_ext', inputs: { TIMES: numShadow(n), DO: { block: chain(body) } } }),
    };
  }

  BSR.RECIPES = {
    recipe_setup: (x) => {
      const nQtl = x.n('NQTL');
      const nSnp = x.n('NSNP');
      return [
        x.blk('founders_quickhaplo', { NIND: x.n('NIND'), NCHR: x.n('NCHR'), SEGSITES: Math.max(100, 2 * (nQtl + nSnp)) }),
        x.blk('simparam_new'),
        nSnp > 0 && x.blk('restr_seg_sites', { NQTL: nQtl, NSNP: nSnp }),
        x.blk('trait_add_a', { NQTL: nQtl, MEAN: 0, VAR: 1 }),
        nSnp > 0 && x.blk('add_snp_chip', { NSNP: nSnp }),
        x.blk('set_vare', { MODE: 'h2', VALUE: x.n('H2') }),
        x.set(x.v('VAR'), x.blk('pop_new')),
      ];
    },
    recipe_ps_cycles: (x) => {
      const p = x.v('VAR');
      return [x.repeat(x.n('CYCLES'), [
        x.set(p, x.blk('select_cross', { NIND: x.n('NSEL'), USE: 'pheno', POP: x.get(p), NCROSSES: x.n('NCROSSES') })),
        x.on('TRACK') && x.blk('track_metrics', { POP: x.get(p) }),
      ])];
    },
    recipe_gs_cycles: (x) => {
      const p = x.v('VAR');
      return [x.repeat(x.n('CYCLES'), [
        x.set('model', x.blk('rrblup_model', { POP: x.get(p), USE: 'pheno' })),
        x.set(p, x.blk('set_ebv', { POP: x.get(p), MODEL: x.get('model') })),
        x.on('TRACK') && x.blk('track_metrics', { POP: x.get(p) }),
        x.set(p, x.blk('select_cross', { NIND: x.n('NSEL'), USE: 'ebv', POP: x.get(p), NCROSSES: x.n('NCROSSES') })),
      ])];
    },
    recipe_drift: (x) => {
      const p = x.v('VAR');
      return [x.repeat(x.n('GENS'), [
        x.set(p, x.blk('rand_cross', { NCROSSES: x.n('N'), POP: x.get(p) })),
        x.on('TRACK') && x.blk('track_metrics', { POP: x.get(p) }),
      ])];
    },
  };

  BSR.recipeJson = (block, create) => chain(BSR.RECIPES[block.type](context(block, create)));

  // R code: build the blocks in a throw-away headless workspace and generate them.
  // Tracing is switched off inside, so an error points at the recipe block itself.
  Object.keys(BSR.RECIPES).forEach((type) => {
    R.forBlock[type] = function (block) {
      const json = BSR.recipeJson(block, false);
      const tmp = new Blockly.Workspace();
      const trace = R.trace;
      R.trace = false;
      Blockly.Events.disable();
      let code;
      try {
        const top = Blockly.serialization.blocks.append(json, tmp, { recordUndo: false });
        code = R.blockToCode(top);
      } finally {
        Blockly.Events.enable();
        R.trace = trace;
        tmp.dispose();
      }
      const title = BSR.SPEC_BY_TYPE[type].title;
      return '# recipe: ' + title + '\n' + code;
    };
  });

  // Replace a recipe with the blocks it stands for, as one undoable step.
  BSR.unpackRecipe = function (block) {
    const ws = block.workspace;
    Blockly.Events.setGroup(true);
    try {
      const json = BSR.recipeJson(block, true);
      const prev = block.previousConnection && block.previousConnection.targetConnection;
      const xy = block.getRelativeToSurfaceXY();
      block.dispose(true); // heal the stack: the block below moves up for now
      // recordUndo: append() leaves block creation off the undo stack by default
      const first = Blockly.serialization.blocks.append(json, ws, { recordUndo: true });
      // connecting into the gap re-attaches the rest of the stack below the new blocks
      if (prev) prev.connect(first.previousConnection);
      else first.moveTo ? first.moveTo(xy) : first.moveBy(xy.x, xy.y);
      if (first.select) first.select();
      return first;
    } finally {
      Blockly.Events.setGroup(false);
    }
  };
})();
