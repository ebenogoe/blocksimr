/* Scheme diagram: the breeding program drawn as a scheme figure.
 *
 * BSR.schemeModel(ws)        reads the program: populations, the steps between them,
 *                            loops, and the setup (traits, phenotyping, SNP chip)
 * BSR.schemeLayout(model, m) places it (layered, top to bottom)
 * BSR.schemeSvg(model, lay)  draws it as one self-contained SVG (inline styles, so an
 *                            exported file looks exactly like the pane)
 * The three are plain functions, also used by the Node tests. The Diagram tab keeps
 * the drawing in step with the blocks and selects the block behind a clicked box.
 *
 * Populations are boxes; each step (cross, select, phenotype, ...) is a small tag
 * between them, coloured like its block category. A loop is a frame, and a dashed
 * arrow carries what the loop produces back to where the next cycle starts.
 */
(function () {
  'use strict';
  const BSR = (globalThis.BSR = globalThis.BSR || {});

  const USE = { pheno: 'phenotype', gv: 'genetic value', bv: 'breeding value', ebv: 'EBV', rand: 'random' };
  const fmt = (n) => (n == null || !isFinite(n) ? null
    : Number.isInteger(n) ? n.toLocaleString('en-US') : String(Number(n.toPrecision(4))));
  const mul = (a, b) => (a == null || b == null ? null : a * b);
  const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  // ---------------------------------------------------------------- model
  BSR.schemeModel = function (ws) {
    const M = { nodes: [], edges: [], frames: [], settings: [], notes: [], empty: null };
    const byId = {};
    const start = ws.getTopBlocks(true).find((b) => b.type === 'sim_start' && b.isEnabled());
    if (!start) { M.empty = 'no-start'; return M; }
    const R = BSR.R;
    try { if (R) R.init(ws); } catch (e) { /* only used for non-numeric labels */ }

    const env = new Map(); // variable name -> node id holding its current value
    const stack = []; // open frames: {frame, loop, env0, reads}
    let founders = null;
    let owner = null; // inside a recipe: every box selects the recipe block
    let floor = 0;
    let maxLayer = -1;
    const own = (b) => owner || b.id;
    const size = (id) => (id && byId[id] ? byId[id].size : null);

    function addNode(props, inputs) {
      inputs = (inputs || []).filter((i) => i && i.from);
      const n = Object.assign({ id: 'n' + M.nodes.length, frames: stack.map((s) => s.frame.id) }, props);
      let layer = floor;
      inputs.forEach((i) => { layer = Math.max(layer, byId[i.from].layer + 1); });
      n.layer = layer;
      maxLayer = Math.max(maxLayer, layer);
      stack.forEach((s) => { s.frame.maxLayer = Math.max(s.frame.maxLayer, layer); });
      M.nodes.push(n);
      byId[n.id] = n;
      inputs.forEach((i) => M.edges.push({ from: i.from, to: n.id, label: i.label || null, style: i.style || null }));
      return n;
    }
    const addName = (id, v) => { const n = byId[id]; if (!n.names.includes(v)) n.names.push(v); };

    const varName = (b) => { const f = b.getField('VAR'); return f ? f.getText() : '?'; };
    // a number argument as text: the number, or the R code plugged into it
    function num(b, key) {
      const s = BSR.SPEC_BY_TYPE[b.type];
      const a = s && ((s.args && s.args[key]) || (s.adv && s.adv[key]));
      if (a && a.kind === 'numf') { const v = b.getFieldValue(key); return v == null ? a.def : Number(v); }
      const t = b.getInputTargetBlock(key);
      if (t && t.type === 'math_number') return Number(t.getFieldValue('NUM'));
      return null;
    }
    function numText(b, key) {
      const v = num(b, key);
      if (v != null) return fmt(v);
      try { return (R && R.valueToCode(b, key, R.ORDER_NONE)) || '?'; } catch (e) { return '?'; }
    }
    const useOf = (b) => USE[b.getFieldValue('USE')] || b.getFieldValue('USE');
    const best = (b) => (b.getFieldValue('TOP') === 'FALSE' ? 'lowest ' : 'best ');

    function foundersNode(b) {
      const t = b ? b.type : null;
      const sub = [];
      let n = null;
      if (t === 'founders_founderforge') {
        const d = BSR.ffInfo ? BSR.ffInfo(b) : null;
        const folder = (b.getFieldValue('FOLDER') || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop();
        sub.push('FounderForge' + (folder ? ': ' + short(folder, 30) : ''));
        if (d && d.ok) {
          n = d.nInd;
          sub.push(fmt(d.nInd) + ' individuals, ' + fmt(d.nChr) + ' chromosome' + (d.nChr === 1 ? '' : 's'));
          const traits = [].concat(d.traits || []);
          if (b.getFieldValue('USESP') === 'TRUE' && d.hasSP && traits.length) {
            M.settings.push({ text: 'Traits from FounderForge: ' + traits.join(', ') + (d.varE ? ', with heritability' : ''), block: own(b) });
          }
        }
      } else if (b) {
        n = num(b, 'NIND');
        const how = { founders_quickhaplo: 'random haplotypes', founders_runmacs: 'MaCS, ' + String(b.getFieldValue('SPECIES') || '').toLowerCase(),
          founders_runmacs2: 'MaCS, Ne ' + numText(b, 'NE') }[t];
        sub.push(numText(b, 'NIND') + ' individuals, ' + numText(b, 'NCHR') + ' chromosomes');
        if (how) sub.push(how);
      } else {
        sub.push('not created yet');
      }
      return addNode({ kind: 'founders', names: ['Founder genomes'], sub: sub, size: n, block: b ? own(b) : null });
    }

    // The population or model in socket `key`; variables read are noted in `reads`
    // so a loop can draw "next cycle" arrows to the step that reads them.
    function input(b, key, reads) {
      const t = b.getInputTargetBlock(key);
      if (!t) return null;
      if (t.type === 'variables_get') {
        const v = varName(t);
        let id = env.get(v);
        if (!id) { id = addNode({ kind: 'pop', names: [v], sub: ['not set yet'], block: own(t) }).id; env.set(v, id); }
        reads.push({ v: v, id: id });
        return id;
      }
      return value(t);
    }

    // What each population block does, as the text of its step.
    const OPS = {
      pop_new: (b) => {
        if (!founders) founders = foundersNode(null).id;
        return { lines: ['new population'], inputs: [{ from: founders }], size: size(founders) };
      },
      pop_set_pheno: (b, inp) => {
        const p = inp('POP');
        const r = num(b, 'REPS');
        return { lines: ['phenotype' + (r !== 1 ? ' (' + numText(b, 'REPS') + ' replicates)' : '')], inputs: [{ from: p }], size: size(p) };
      },
      pop_random: (b, inp) => ({ lines: ['random ' + numText(b, 'NIND')], inputs: [{ from: inp('POP') }], size: num(b, 'NIND') }),
      pop_merge: (b, inp) => {
        const a = inp('A');
        const c = inp('B');
        const sa = size(a);
        const sb = size(c);
        return { lines: ['combine'], inputs: [{ from: a }, { from: c }], size: sa == null || sb == null ? null : sa + sb };
      },
      rand_cross: (b, inp) => {
        const np = num(b, 'NPROG');
        return { lines: [numText(b, 'NCROSSES') + ' random crosses'].concat(np > 1 ? [np + ' progeny per cross'] : []),
          inputs: [{ from: inp('POP') }], size: mul(num(b, 'NCROSSES'), np) };
      },
      rand_cross2: (b, inp) => {
        const np = num(b, 'NPROG');
        return { lines: [numText(b, 'NCROSSES') + ' crosses, female × male'].concat(np > 1 ? [np + ' progeny per cross'] : []),
          inputs: [{ from: inp('FEMALES'), label: 'females' }, { from: inp('MALES'), label: 'males' }], size: mul(num(b, 'NCROSSES'), np) };
      },
      self_pop: (b, inp) => {
        const p = inp('POP');
        const np = num(b, 'NPROG');
        return { lines: ['self'].concat(np !== 1 ? [numText(b, 'NPROG') + ' progeny each'] : []), inputs: [{ from: p }], size: mul(size(p), np) };
      },
      make_dh: (b, inp) => {
        const p = inp('POP');
        const n = num(b, 'NDH');
        return { lines: [n === 1 ? 'doubled haploids' : numText(b, 'NDH') + ' doubled haploids each'], inputs: [{ from: p }], size: mul(size(p), n) };
      },
      hybrid_cross: (b, inp) => {
        const f = inp('FEMALES');
        const m = inp('MALES');
        return { lines: ['all female × male crosses'], inputs: [{ from: f, label: 'females' }, { from: m, label: 'males' }], size: mul(size(f), size(m)) };
      },
      select_ind: (b, inp) => {
        const sex = { F: ' females', M: ' males' }[b.getFieldValue('SEX')] || '';
        const lines = b.getFieldValue('USE') === 'rand' ? ['random ' + numText(b, 'NIND') + sex]
          : ['select ' + best(b) + numText(b, 'NIND') + sex, 'on ' + useOf(b)];
        return { lines: lines, inputs: [{ from: inp('POP') }], size: num(b, 'NIND') };
      },
      select_cross: (b, inp) => {
        const np = num(b, 'NPROG');
        return { lines: ['select ' + best(b) + numText(b, 'NIND') + ' on ' + useOf(b), numText(b, 'NCROSSES') + ' random crosses'],
          inputs: [{ from: inp('POP') }], size: mul(num(b, 'NCROSSES'), np) };
      },
      select_fam: (b, inp) => ({ lines: ['select ' + best(b) + numText(b, 'NFAM') + ' families', 'on ' + useOf(b)], inputs: [{ from: inp('POP') }], size: null }),
      select_within_fam: (b, inp) => ({ lines: ['select ' + best(b) + numText(b, 'NIND') + ' per family', 'on ' + useOf(b)], inputs: [{ from: inp('POP') }], size: null }),
      select_op: (b, inp) => ({ lines: ['select ' + best(b) + numText(b, 'NIND') + ' on ' + useOf(b), numText(b, 'NSEEDS') + ' open-pollinated seeds each'],
        inputs: [{ from: inp('POP') }], size: mul(num(b, 'NIND'), num(b, 'NSEEDS')) }),
      rrblup_model: (b, inp) => ({ lines: ['train RR-BLUP', 'on ' + useOf(b)], inputs: [{ from: inp('POP') }], size: null, model: true }),
      set_ebv: (b, inp) => {
        const p = inp('POP');
        return { lines: ['predict EBVs'], inputs: [{ from: p }, { from: inp('MODEL'), style: 'model' }], size: size(p) };
      },
    };

    // A value block: returns the id of the node that holds its result (a step,
    // or a population when the value is a variable), or null for non-populations.
    function value(b) {
      if (!b) return null;
      if (b.type === 'variables_get') return env.get(varName(b)) || null;
      if (b.type === 'r_expr') {
        return addNode({ kind: 'pop', names: [], sub: ['R: ' + short(b.getFieldValue('CODE') || '', 28)], block: own(b) }).id;
      }
      const f = OPS[b.type];
      if (!f) return null;
      const reads = [];
      const d = f(b, (key) => input(b, key, reads));
      const s = BSR.SPEC_BY_TYPE[b.type];
      const n = addNode({ kind: 'op', lines: d.lines, cat: s ? s.cat : 'populations', size: d.size, model: !!d.model, block: own(b) }, d.inputs);
      // a loop redraws its "next cycle" arrows into steps that read a value from before the loop
      reads.forEach((r) => stack.forEach((s2) => {
        if (s2.loop && s2.env0.get(r.v) === r.id) s2.reads.push({ v: r.v, id: r.id, to: n.id });
      }));
      return n.id;
    }

    function frame(b, kind, label, body) {
      const parent = stack.length ? stack[stack.length - 1].frame.id : null;
      const f = { id: 'f' + M.frames.length, kind: kind, label: label, block: own(b), parent: parent,
        minLayer: maxLayer + 1, maxLayer: -1 };
      M.frames.push(f);
      floor = maxLayer + 1;
      const s = { frame: f, loop: kind === 'loop', env0: new Map(env), reads: [] };
      stack.push(s);
      body();
      stack.pop();
      if (s.loop) {
        s.reads.forEach((r) => {
          const now = env.get(r.v);
          if (!now || now === r.id) return;
          if (M.edges.some((e) => e.kind === 'feedback' && e.from === now && e.to === r.to)) return;
          M.edges.push({ from: now, to: r.to, kind: 'feedback', frame: f.id });
        });
      }
      floor = maxLayer + 1;
    }

    const setting = (b, text) => M.settings.push({ text: text, block: own(b) });
    const traitName = (b) => { const v = b.getFieldValue('NAME'); return v ? ' (' + v + ')' : ''; };

    function stmt(b) {
      const t = b.type;
      const s = BSR.SPEC_BY_TYPE[t];
      if (s && s.recipe && BSR.recipeJson) { recipe(b); return; }
      switch (t) {
        case 'founders_quickhaplo': case 'founders_runmacs': case 'founders_runmacs2': case 'founders_founderforge':
          founders = foundersNode(b).id;
          return;
        case 'trait_add_a': setting(b, 'Additive trait' + traitName(b) + ': ' + numText(b, 'NQTL') + ' QTL per chromosome'); return;
        case 'trait_add_ad': setting(b, 'Trait with dominance' + traitName(b) + ': ' + numText(b, 'NQTL') + ' QTL per chromosome'); return;
        case 'trait_add_ag': setting(b, 'Trait with G×E' + traitName(b) + ': ' + numText(b, 'NQTL') + ' QTL per chromosome'); return;
        case 'trait_add_ae': setting(b, 'Trait with epistasis' + traitName(b) + ': ' + numText(b, 'NQTL') + ' QTL per chromosome'); return;
        case 'set_vare': {
          const mode = { h2: 'heritability h²', H2: 'broad-sense H²', varE: 'error variance' }[b.getFieldValue('MODE')];
          setting(b, 'Phenotyping: ' + mode + ' = ' + numText(b, 'VALUE'));
          return;
        }
        case 'add_snp_chip': setting(b, 'SNP chip: ' + numText(b, 'NSNP') + ' SNPs per chromosome'); return;
        case 'set_sexes': if (b.getFieldValue('SEXES') !== 'no') setting(b, 'Separate sexes'); return;
        case 'variables_set': {
          const v = varName(b);
          const vb = b.getInputTargetBlock('VALUE');
          if (!vb) return;
          const out = value(vb);
          if (!out) return;
          const o = byId[out];
          if (o.kind === 'op') {
            const r = addNode({ kind: o.model ? 'model' : 'pop', names: [v], size: o.size, block: own(b) }, [{ from: out }]);
            env.set(v, r.id);
          } else {
            addName(out, v);
            env.set(v, out);
          }
          return;
        }
        case 'track_metrics': case 'record_stat': {
          const p = b.getInputTargetBlock('POP');
          const id = p && p.type === 'variables_get' ? env.get(varName(p)) : null;
          if (id) byId[id].tracked = true;
          return;
        }
        case 'controls_repeat_ext':
          frame(b, 'loop', 'Repeat ' + numText(b, 'TIMES') + ' times', () => walk(b.getInputTargetBlock('DO')));
          return;
        case 'controls_for': {
          const by = numText(b, 'BY');
          frame(b, 'loop', 'For ' + varName(b) + ' from ' + numText(b, 'FROM') + ' to ' + numText(b, 'TO') + (by !== '1' ? ' by ' + by : ''),
            () => walk(b.getInputTargetBlock('DO')));
          return;
        }
        case 'controls_if': {
          const before = new Map(env);
          const results = []; // env at the end of each branch
          const branch = (label, input) => {
            env.clear();
            before.forEach((v, k) => env.set(k, v));
            frame(b, 'if', label, () => walk(b.getInputTargetBlock(input)));
            results.push(new Map(env));
          };
          let n = 0;
          do {
            let cond = '?';
            try { cond = (R && R.valueToCode(b, 'IF' + n, R.ORDER_NONE)) || 'FALSE'; } catch (e) { /* keep ? */ }
            branch((n ? 'Else if ' : 'If ') + short(cond, 40), 'DO' + n);
            n++;
          } while (b.getInput('IF' + n));
          const hasElse = !!b.getInput('ELSE');
          if (hasElse) branch('Otherwise', 'ELSE');
          // a variable set differently by the branches continues as "one of them"
          env.clear();
          before.forEach((v, k) => env.set(k, v));
          const names = new Set();
          results.forEach((r) => r.forEach((v, k) => { if (before.get(k) !== v) names.add(k); }));
          names.forEach((k) => {
            const vals = results.map((r) => r.get(k));
            if (!hasElse) vals.push(before.get(k));
            const distinct = [...new Set(vals.filter(Boolean))];
            if (distinct.length === 1) { env.set(k, distinct[0]); return; }
            const j = addNode({ kind: 'pop', names: [k], sub: ['from whichever branch ran'], block: own(b),
              size: distinct.every((id) => size(id) === size(distinct[0])) ? size(distinct[0]) : null },
            distinct.map((id) => ({ from: id, style: 'join' })));
            env.set(k, j.id);
          });
          return;
        }
        case 'r_code':
          if (!M.notes.includes('rcode')) M.notes.push('rcode');
          return;
        default:
      }
    }

    // A recipe is drawn as the blocks it unpacks to; every box selects the recipe.
    function recipe(b) {
      const tmp = new Blockly.Workspace();
      const prev = owner;
      Blockly.Events.disable();
      try {
        const top = Blockly.serialization.blocks.append(BSR.recipeJson(b, false), tmp, { recordUndo: false });
        owner = owner || b.id;
        walk(top);
      } finally {
        owner = prev;
        Blockly.Events.enable();
        tmp.dispose();
      }
    }

    function walk(b) {
      for (; b; b = b.getNextBlock()) if (b.isEnabled()) stmt(b);
    }
    walk(start.getNextBlock());

    M.frames = M.frames.filter((f) => M.nodes.some((n) => n.frames.includes(f.id)));
    if (!M.nodes.length) M.empty = 'no-pops';
    return M;
  };

  // ---------------------------------------------------------------- layout
  const FONT = '"Segoe UI", Helvetica, Arial, sans-serif';
  const T = { title: 12, text: 10.5, label: 10 }; // px
  const LINE = { title: 15, text: 13 };
  const C = {
    text: '#1f2328', muted: '#5b6570', border: '#3d4650', edge: '#57606a', feedback: '#6a737d',
    frame: '#9aa4ae', frameFill: '#f6f8fa', frameFill2: '#eef1f4', card: '#f6f8fa', cardLine: '#d0d7de',
  };
  const tint = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = (s) => Math.round(((n >> s) & 255) * (1 - k) + 255 * k);
    return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
  };
  const colour = (cat) => (BSR.colours && BSR.colours[cat]) || '#6b7f8e';

  // Text width: canvas in the browser, an estimate in Node.
  let ctx = null;
  BSR.schemeMeasure = function (text, px, bold) {
    if (typeof document !== 'undefined' && document.createElement) {
      if (!ctx) { try { ctx = document.createElement('canvas').getContext('2d'); } catch (e) { ctx = null; } }
      if (ctx && ctx.measureText) {
        ctx.font = (bold ? '600 ' : '') + px + 'px ' + FONT;
        const w = ctx.measureText(text).width;
        if (w) return w;
      }
    }
    return text.length * px * (bold ? 0.6 : 0.54);
  };

  function nodeText(n) {
    if (n.kind === 'op') return { title: null, lines: n.lines };
    const title = n.names.length ? n.names.join(', ') : 'population';
    const lines = (n.sub || []).slice();
    if (n.kind === 'model') lines.unshift('genomic prediction model');
    else if (n.size != null && n.kind === 'pop') lines.unshift('n = ' + fmt(n.size));
    return { title: title, lines: lines };
  }

  BSR.schemeLayout = function (M, measure) {
    measure = measure || BSR.schemeMeasure;
    const L = { items: {}, layers: [], frames: {}, edges: [], width: 0, height: 0 };
    const items = L.items;
    const PADX = { op: 7, box: 10 };
    const GAP = 16;
    const VGAP = 20;

    // sizes
    M.nodes.forEach((n) => {
      const t = nodeText(n);
      let w = 0;
      let h = 0;
      if (n.kind === 'op') {
        t.lines.forEach((s) => { w = Math.max(w, measure(s, T.text, false)); });
        w += 2 * PADX.op;
        h = t.lines.length * LINE.text + 8;
      } else {
        w = measure(t.title, T.title, true) + (n.tracked ? 16 : 0);
        t.lines.forEach((s) => { w = Math.max(w, measure(s, T.text, false)); });
        w = Math.max(w + 2 * PADX.box, 70);
        h = LINE.title + t.lines.length * LINE.text + 12;
      }
      items[n.id] = { id: n.id, node: n, w: Math.ceil(w), h: h, layer: n.layer, text: t, preds: [], succs: [] };
    });

    // forward edges, with a dummy point on every layer a long edge passes
    let nd = 0;
    M.edges.forEach((e) => {
      if (e.kind === 'feedback') return;
      const s = items[e.from];
      const t = items[e.to];
      const chain = [s];
      for (let l = s.layer + 1; l < t.layer; l++) {
        const d = { id: 'd' + (nd++), dummy: true, w: 0, h: 0, layer: l, preds: [], succs: [] };
        items[d.id] = d;
        chain.push(d);
      }
      chain.push(t);
      for (let i = 0; i < chain.length - 1; i++) { chain[i].succs.push(chain[i + 1]); chain[i + 1].preds.push(chain[i]); }
      L.edges.push({ edge: e, chain: chain });
    });

    // layers in creation order, then barycentre sweeps to reduce crossings
    const nLayers = Object.values(items).reduce((m, it) => Math.max(m, it.layer + 1), 0);
    for (let l = 0; l < nLayers; l++) L.layers.push([]);
    Object.values(items).forEach((it) => L.layers[it.layer].push(it));
    const pos = () => L.layers.forEach((layer) => layer.forEach((it, i) => { it.pos = i; }));
    pos();
    const bary = (it, nb) => (nb.length ? nb.reduce((s, x) => s + x.pos, 0) / nb.length : it.pos);
    for (let iter = 0; iter < 6; iter++) {
      const down = iter % 2 === 0;
      for (let k = 1; k < nLayers; k++) {
        const l = down ? k : nLayers - 1 - k;
        const layer = L.layers[l];
        const key = layer.map((it) => ({ it: it, b: bary(it, down ? it.preds : it.succs) }));
        key.sort((a, b) => a.b - b.b || a.it.pos - b.it.pos);
        L.layers[l] = key.map((k2) => k2.it);
        L.layers[l].forEach((it, i) => { it.pos = i; });
      }
    }

    // x: each layer pulled towards its neighbours, keeping order and spacing
    // (isotonic regression on the desired centres = the best placement in order)
    L.layers.forEach((layer) => {
      let x = 0;
      layer.forEach((it) => { it.cx = x + it.w / 2; x += it.w + GAP; });
    });
    const sep = (a, b) => (a.w + b.w) / 2 + (a.dummy || b.dummy ? GAP / 2 : GAP);
    function place(layer, want) {
      const off = [0];
      for (let i = 1; i < layer.length; i++) off.push(off[i - 1] + sep(layer[i - 1], layer[i]));
      const blocks = [];
      layer.forEach((it, i) => {
        blocks.push({ sum: want[i] - off[i], n: 1, first: i });
        while (blocks.length > 1) {
          const a = blocks[blocks.length - 2];
          const b = blocks[blocks.length - 1];
          if (a.sum / a.n <= b.sum / b.n) break;
          a.sum += b.sum; a.n += b.n;
          blocks.pop();
        }
      });
      blocks.forEach((bl) => {
        const z = bl.sum / bl.n;
        for (let i = bl.first; i < bl.first + bl.n; i++) layer[i].cx = z + off[i];
      });
    }
    for (let iter = 0; iter < 8; iter++) {
      const down = iter % 2 === 0;
      for (let k = 0; k < nLayers; k++) {
        const l = down ? k : nLayers - 1 - k;
        const layer = L.layers[l];
        const want = layer.map((it) => {
          const nb = (down ? it.preds : it.succs).concat(iter > 3 ? (down ? it.succs : it.preds) : []);
          return nb.length ? nb.reduce((s, x) => s + x.cx, 0) / nb.length : it.cx;
        });
        place(layer, want);
      }
    }

    // y: layer by layer, leaving room for frame titles and padding
    const starts = {};
    const ends = {};
    M.frames.forEach((f) => {
      const ls = M.nodes.filter((n) => n.frames.includes(f.id)).map((n) => n.layer);
      f.lo = Math.min.apply(null, ls);
      f.hi = Math.max.apply(null, ls);
      starts[f.lo] = (starts[f.lo] || 0) + 1;
      ends[f.hi] = (ends[f.hi] || 0) + 1;
    });
    const FTOP = 26;
    const FBOT = 12;
    let y = 0;
    L.layerY = [];
    L.layers.forEach((layer, l) => {
      if (l > 0) y += VGAP;
      y += (starts[l] || 0) * FTOP + (l > 0 ? (ends[l - 1] || 0) * FBOT : 0);
      const h = Math.max(10, ...layer.map((it) => it.h));
      layer.forEach((it) => { it.y = y + (h - it.h) / 2; it.x = it.cx - it.w / 2; });
      L.layerY.push(y);
      y += h;
    });
    y += (ends[nLayers - 1] || 0) * FBOT;

    // frames, innermost first: members plus inner frames, plus "next cycle" lanes
    const depth = (f) => { let d = 0; let p = f.parent; while (p) { d++; p = M.frames.find((g) => g.id === p); p = p && p.parent; } return d; };
    const order = M.frames.slice().sort((a, b) => depth(b) - depth(a));
    const PAD = 12;
    const LANE = 12;
    order.forEach((f) => {
      let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
      const grow = (a, b, c, d) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, c); y1 = Math.max(y1, d); };
      M.nodes.forEach((n) => {
        if (n.frames[n.frames.length - 1] !== f.id) return;
        const it = items[n.id];
        grow(it.x, it.x + it.w, it.y, it.y + it.h);
      });
      M.frames.forEach((g) => { if (g.parent === f.id && L.frames[g.id]) { const b = L.frames[g.id]; grow(b.x0, b.x1, b.y0, b.y1); } });
      // the frame's layers bound it vertically, so frame titles never collide
      const top = L.layerY[f.lo] - FTOP + 4;
      const fb = { x0: x0 - PAD, x1: x1 + PAD, y0: Math.min(y0 - 22, top), y1: y1 + PAD - 2, left: [], right: [] };
      const mid = (x0 + x1) / 2;
      M.edges.forEach((e) => {
        if (e.kind !== 'feedback' || e.frame !== f.id) return;
        const s = items[e.from];
        const t = items[e.to];
        const side = (s.cx + t.cx) / 2 < mid - 1 ? 'left' : 'right';
        fb[side].push(e);
      });
      fb.left.forEach((e, k) => { e.side = 'left'; e.lane = x0 - PAD + 2 - LANE * k; });
      fb.right.forEach((e, k) => { e.side = 'right'; e.lane = x1 + PAD - 2 + LANE * k; });
      fb.x0 -= fb.left.length ? LANE * fb.left.length : 0;
      fb.x1 += fb.right.length ? LANE * fb.right.length : 0;
      L.frames[f.id] = fb;
    });

    // the setup card above everything
    const card = { lines: M.settings.map((s) => s.text), x: 0, y: 0, w: 0, h: 0 };
    if (card.lines.length) {
      card.w = Math.ceil(Math.max(measure('Setup', T.text, true), ...card.lines.map((s) => measure(s, T.text, false)))) + 20;
      card.h = 22 + card.lines.length * LINE.text + 6;
    }
    L.card = card;

    // shift everything to a margin and measure the canvas
    let minX = Infinity; let maxX = -Infinity;
    Object.values(items).forEach((it) => { minX = Math.min(minX, it.x); maxX = Math.max(maxX, it.x + it.w); });
    Object.values(L.frames).forEach((b) => { minX = Math.min(minX, b.x0); maxX = Math.max(maxX, b.x1); });
    let minY = 0;
    Object.values(L.frames).forEach((b) => { minY = Math.min(minY, b.y0); });
    const M0 = 14;
    const dx = M0 - minX;
    const dy = M0 - minY + (card.h ? card.h + 18 : 0);
    Object.values(items).forEach((it) => { it.x += dx; it.cx += dx; it.y += dy; });
    Object.values(L.frames).forEach((b) => { b.x0 += dx; b.x1 += dx; b.y0 += dy; b.y1 += dy; });
    M.edges.forEach((e) => { if (e.lane != null) e.lane += dx; });
    card.x = M0;
    card.y = M0;
    L.width = Math.ceil(Math.max(maxX - minX + 2 * M0, card.w + 2 * M0));
    L.height = Math.ceil(Math.max(...Object.values(items).map((it) => it.y + it.h), ...Object.values(L.frames).map((b) => b.y1), card.y + card.h) + M0);
    return L;
  };

  // ---------------------------------------------------------------- SVG
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r1 = (v) => Math.round(v * 10) / 10;

  // Smooth path through points, vertical at both ends of every segment.
  function curve(pts) {
    let d = 'M' + r1(pts[0][0]) + ',' + r1(pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const k = (y1 - y0) / 2;
      d += ' C' + r1(x0) + ',' + r1(y0 + k) + ' ' + r1(x1) + ',' + r1(y1 - k) + ' ' + r1(x1) + ',' + r1(y1);
    }
    return d;
  }

  BSR.schemeSvg = function (M, L, opts) {
    opts = opts || {};
    const live = !opts.forExport; // data attributes and tooltips only in the pane
    const at = (n) => (live && n.block ? ' data-block="' + esc(n.block) + '"' : '');
    const out = [];
    const font = ' font-family="' + esc(FONT) + '"';
    out.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + L.width + '" height="' + L.height + '" viewBox="0 0 ' + L.width + ' ' + L.height + '"' + font + '>');
    out.push('<defs>' +
      '<marker id="bsr-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L7.5,4 L0,7.5 z" fill="' + C.edge + '"/></marker>' +
      '<marker id="bsr-arr-fb" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L7.5,4 L0,7.5 z" fill="' + C.feedback + '"/></marker>' +
      '<marker id="bsr-arr-model" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L7.5,4 L0,7.5 z" fill="' + colour('prediction') + '"/></marker>' +
      '</defs>');
    out.push('<rect width="100%" height="100%" fill="#ffffff"/>');

    // setup card
    if (L.card.lines.length) {
      const c = L.card;
      out.push('<g class="bsr-dg-card"><rect x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '" rx="4" fill="' + C.card + '" stroke="' + C.cardLine + '"/>');
      out.push('<text x="' + (c.x + 10) + '" y="' + (c.y + 15) + '" font-size="' + T.text + '" font-weight="600" fill="' + C.text + '">Setup</text>');
      M.settings.forEach((s, i) => {
        out.push('<text x="' + (c.x + 10) + '" y="' + (c.y + 22 + (i + 1) * LINE.text - 2) + '" font-size="' + T.text + '" fill="' + C.muted + '"' +
          (live ? ' class="bsr-dg-hit" data-block="' + esc(s.block) + '"' : '') + '>' + esc(s.text) + '</text>');
      });
      out.push('</g>');
    }

    // frames, outermost first
    const depth = (f) => { let d = 0; let p = f.parent; while (p) { d++; const g = M.frames.find((x) => x.id === p); p = g && g.parent; } return d; };
    M.frames.slice().sort((a, b) => depth(a) - depth(b)).forEach((f) => {
      const b = L.frames[f.id];
      const dash = f.kind === 'loop' ? '5 3' : '2 3';
      out.push('<g class="bsr-dg-frame"' + at(f) + '><rect x="' + r1(b.x0) + '" y="' + r1(b.y0) + '" width="' + r1(b.x1 - b.x0) + '" height="' + r1(b.y1 - b.y0) +
        '" rx="7" fill="' + (depth(f) % 2 ? C.frameFill2 : C.frameFill) + '" stroke="' + C.frame + '" stroke-dasharray="' + dash + '"/>');
      out.push('<text x="' + r1(b.x0 + 9) + '" y="' + r1(b.y0 + 15) + '" font-size="' + T.label + '" font-weight="600" fill="#4b5560" stroke="' + (depth(f) % 2 ? C.frameFill2 : C.frameFill) + '" stroke-width="4" paint-order="stroke">' + esc(f.label) + '</text></g>');
    });

    // edges
    L.edges.forEach(({ edge, chain }) => {
      const s = chain[0];
      const t = chain[chain.length - 1];
      // spread several arrows over the top of a step that takes more than one input
      const ins = L.edges.filter((x) => x.chain[x.chain.length - 1] === t);
      const outs = L.edges.filter((x) => x.chain[0] === s);
      const port = (list, it, self) => {
        if (list.length < 2) return it.cx;
        const sorted = list.slice().sort((a, b) => a.chain[1].cx - b.chain[1].cx);
        const span = Math.min(it.w * 0.6, 24 * (list.length - 1));
        return it.cx - span / 2 + (span * sorted.indexOf(self)) / (list.length - 1);
      };
      const insSorted = ins.slice().sort((a, b) => a.chain[a.chain.length - 2].cx - b.chain[b.chain.length - 2].cx);
      const tx = ins.length < 2 ? t.cx : (() => {
        const span = Math.min(t.w * 0.6, 24 * (ins.length - 1));
        return t.cx - span / 2 + (span * insSorted.indexOf(ins.find((x) => x.edge === edge))) / (ins.length - 1);
      })();
      const sx = port(outs, s, outs.find((x) => x.edge === edge));
      const pts = [[sx, s.y + s.h]].concat(chain.slice(1, -1).map((d) => [d.cx, d.y])).concat([[tx, t.y - 1.5]]);
      const st = { model: [colour('prediction'), '4 3', 'bsr-arr-model'], join: [C.feedback, '2 3', 'bsr-arr-fb'] }[edge.style] || [C.edge, null, 'bsr-arr'];
      out.push('<path d="' + curve(pts) + '" fill="none" stroke="' + st[0] + '" stroke-width="1.2"' +
        (st[1] ? ' stroke-dasharray="' + st[1] + '"' : '') + ' marker-end="url(#' + st[2] + ')"/>');
      if (edge.label) {
        // at the arrow's end, on the outer side of it, so each label is clearly its own
        const k = insSorted.findIndex((x) => x.edge === edge);
        const left = ins.length > 1 ? k < (ins.length - 1) / 2 : pts[pts.length - 2][0] <= tx;
        out.push('<text x="' + r1(tx + (left ? -5 : 5)) + '" y="' + r1(t.y - 5) + '" font-size="' + T.label + '" font-style="italic" fill="' + C.muted +
          '" text-anchor="' + (left ? 'end' : 'start') + '" stroke="#ffffff" stroke-width="3" paint-order="stroke">' + esc(edge.label) + '</text>');
      }
    });

    // "next cycle" arrows: out of the side of the result, along the frame, into the step
    const labelled = {};
    M.edges.forEach((e) => {
      if (e.kind !== 'feedback') return;
      const s = L.items[e.from];
      const t = L.items[e.to];
      const right = e.side === 'right';
      const sx = right ? s.x + s.w : s.x;
      const tx = right ? t.x + t.w + 1.5 : t.x - 1.5;
      const sy = s.y + s.h / 2;
      const ty = t.y + t.h / 2;
      const r = 6;
      const dir = right ? 1 : -1;
      const d = 'M' + r1(sx) + ',' + r1(sy) + ' H' + r1(e.lane - dir * r) + ' Q' + r1(e.lane) + ',' + r1(sy) + ' ' + r1(e.lane) + ',' + r1(sy - r) +
        ' V' + r1(ty + r) + ' Q' + r1(e.lane) + ',' + r1(ty) + ' ' + r1(e.lane - dir * r) + ',' + r1(ty) + ' H' + r1(tx);
      out.push('<path d="' + d + '" fill="none" stroke="' + C.feedback + '" stroke-width="1.2" stroke-dasharray="5 3" marker-end="url(#bsr-arr-fb)"/>');
      const key = e.frame + e.side;
      const outer = M.edges.filter((x) => x.kind === 'feedback' && x.frame === e.frame && x.side === e.side)
        .reduce((a, x) => (right ? (x.lane > a.lane ? x : a) : (x.lane < a.lane ? x : a)), e);
      if (!labelled[key] && outer === e && sy - ty > 60) {
        labelled[key] = true;
        const mx = e.lane + dir * 4;
        const my = (sy + ty) / 2;
        out.push('<text x="' + r1(mx) + '" y="' + r1(my) + '" font-size="' + (T.label - 1) + '" fill="' + C.feedback + '" text-anchor="middle"' +
          ' transform="rotate(' + (right ? 90 : -90) + ' ' + r1(mx) + ' ' + r1(my) + ')">next cycle</text>');
      }
    });

    // boxes
    M.nodes.forEach((n) => {
      const it = L.items[n.id];
      const t = it.text;
      const x = r1(it.x);
      const y = r1(it.y);
      if (n.kind === 'op') {
        const col = colour(n.cat);
        out.push('<g class="bsr-dg-node bsr-dg-op"' + at(n) + '>' + (live ? '<title>' + esc(t.lines.join(', ')) + '</title>' : '') +
          '<rect x="' + x + '" y="' + y + '" width="' + it.w + '" height="' + it.h + '" rx="3" fill="' + tint(col, 0.86) + '" stroke="' + col + '"/>');
        t.lines.forEach((s, i) => {
          out.push('<text x="' + r1(it.cx) + '" y="' + r1(it.y + 4 + (i + 1) * LINE.text - 3) + '" font-size="' + T.text + '" text-anchor="middle" fill="' + C.text + '">' + esc(s) + '</text>');
        });
        out.push('</g>');
        return;
      }
      const look = {
        founders: { stroke: colour('founders'), fill: '#f8f4f0', rx: 4 },
        model: { stroke: colour('prediction'), fill: '#eef7f8', rx: Math.min(14, it.h / 2) },
        pop: { stroke: C.border, fill: '#ffffff', rx: 4 },
      }[n.kind];
      out.push('<g class="bsr-dg-node"' + at(n) + '>' + (live ? '<title>' + esc([t.title].concat(t.lines).join('\n') + (n.tracked ? '\nmetrics tracked' : '')) + '</title>' : '') +
        '<rect x="' + x + '" y="' + y + '" width="' + it.w + '" height="' + it.h + '" rx="' + r1(look.rx) + '" fill="' + look.fill + '" stroke="' + look.stroke + '" stroke-width="1.3"/>');
      const tw = it.w - (n.tracked ? 16 : 0);
      out.push('<text x="' + r1(it.x + tw / 2) + '" y="' + r1(it.y + 6 + LINE.title - 3) + '" font-size="' + T.title + '" font-weight="600" text-anchor="middle" fill="' + C.text + '">' + esc(t.title) + '</text>');
      t.lines.forEach((s, i) => {
        out.push('<text x="' + r1(it.cx) + '" y="' + r1(it.y + 6 + LINE.title + (i + 1) * LINE.text - 3) + '" font-size="' + T.text + '" text-anchor="middle" fill="' + C.muted + '">' + esc(s) + '</text>');
      });
      if (n.tracked) {
        // three small bars: metrics are tracked for this population
        const gx = it.x + it.w - 17;
        const gy = it.y + 6;
        const bar = (dx, h) => '<rect x="' + r1(gx + dx) + '" y="' + r1(gy + 10 - h) + '" width="2.4" height="' + h + '" fill="' + colour('measure') + '"/>';
        out.push(bar(0, 4) + bar(3.6, 7) + bar(7.2, 10));
      }
      out.push('</g>');
    });
    out.push('</svg>');
    return out.join('\n');
  };

  // ---------------------------------------------------------------- pane
  if (typeof document === 'undefined' || !document.getElementById('bsr-diagram')) return;
  const $ = (id) => document.getElementById(id);
  const root = $('bsr-diagram');
  root.innerHTML =
    '<div class="bsr-toolbar" id="bsr-dg-bar">' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-dg-fit" title="Fit the diagram to the pane" aria-label="Fit">' + BSR.icon('fit') + '<span class="bsr-tb-label">Fit</span></button>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-dg-out" title="Zoom out" aria-label="Zoom out">' + BSR.icon('zoomout') + '</button>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-dg-in" title="Zoom in" aria-label="Zoom in">' + BSR.icon('zoomin') + '</button>' +
    '<span class="bsr-dg-zoom" id="bsr-dg-zoom"></span>' +
    '<span class="bsr-spacer"></span>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-dg-svg" title="Save the diagram as an SVG image" aria-label="Save as SVG">' + BSR.icon('plotfile') + '<span class="bsr-tb-label">SVG</span></button>' +
    '<button type="button" class="bsr-btn bsr-tb" id="bsr-dg-png" title="Save the diagram as a PNG image" aria-label="Save as PNG">' + BSR.icon('image') + '<span class="bsr-tb-label">PNG</span></button>' +
    '</div>' +
    '<div class="bsr-dg-view" id="bsr-dg-view"></div>' +
    '<div class="bsr-dg-note" id="bsr-dg-note"></div>';
  const view = $('bsr-dg-view');
  const panel = root.closest('.bsr-tabpanel');
  let zoom = null; // null = fit to the pane
  let current = null; // {model, layout}
  let dirty = true;

  const visible = () => panel && panel.classList.contains('active');

  function scaleFor(L) {
    if (zoom != null) return zoom;
    const w = view.clientWidth - 8;
    const h = view.clientHeight - 8;
    if (w <= 0 || h <= 0) return 1;
    // fit the width; shrink to the height too, but not below a readable size
    // (a tall scheme scrolls instead)
    let s = Math.min(1.25, w / L.width);
    if (L.height * s > h) s = Math.max(h / L.height, Math.min(s, 0.85));
    return s;
  }
  function applyZoom() {
    const svg = view.querySelector('svg');
    if (!svg || !current) return;
    const s = scaleFor(current.layout);
    svg.setAttribute('width', Math.round(current.layout.width * s));
    svg.setAttribute('height', Math.round(current.layout.height * s));
    $('bsr-dg-zoom').textContent = Math.round(s * 100) + '%';
  }

  function render() {
    dirty = false;
    const ws = BSR.workspace;
    if (!ws) return;
    let M;
    try { M = BSR.schemeModel(ws); } catch (e) { M = { empty: 'error', error: e.message, nodes: [], edges: [], frames: [], settings: [], notes: [] }; }
    const note = $('bsr-dg-note');
    if (M.empty) {
      current = null;
      view.innerHTML = '<div class="bsr-empty">' + ({
        'no-start': 'Add a “when Run is clicked” block (Start) and attach blocks below it: the diagram of the breeding scheme appears here.',
        'no-pops': 'The diagram shows populations and the steps between them once blocks create them.',
        error: 'The diagram could not be drawn: ' + BSR.ui.esc(M.error || ''),
      }[M.empty]) + '</div>';
      note.textContent = '';
      $('bsr-dg-zoom').textContent = '';
      return;
    }
    const L = BSR.schemeLayout(M);
    current = { model: M, layout: L };
    view.innerHTML = BSR.schemeSvg(M, L);
    note.textContent = M.notes.includes('rcode') ? 'Lines typed in “R:” blocks are not shown.' : '';
    applyZoom();
    highlight();
  }
  function refresh() { dirty = true; if (visible()) render(); }
  BSR.diagram = { refresh: refresh, render: () => render(), current: () => current };

  function highlight() {
    const sel = Blockly.getSelected && Blockly.getSelected();
    const id = sel && sel.id;
    view.querySelectorAll('[data-block]').forEach((el) => el.classList.toggle('bsr-dg-sel', !!id && el.getAttribute('data-block') === id));
  }

  // clicking a box selects its block (and brings it into view)
  view.addEventListener('click', (e) => {
    const el = e.target.closest('[data-block]');
    const ws = BSR.workspace;
    if (!el || !ws) return;
    const b = ws.getBlockById(el.getAttribute('data-block'));
    if (!b) return;
    ws.centerOnBlock(b.id);
    // Blockly 12+ selects through focus; select() alone does not stick
    try { Blockly.getFocusManager().focusNode(b); } catch (err) { b.select(); }
    highlight();
  });

  $('bsr-dg-fit').addEventListener('click', () => { zoom = null; applyZoom(); });
  const step = (k) => {
    if (!current) return;
    const s = scaleFor(current.layout);
    zoom = Math.min(3, Math.max(0.25, Math.round(s * k * 20) / 20));
    applyZoom();
  };
  $('bsr-dg-in').addEventListener('click', () => step(1.2));
  $('bsr-dg-out').addEventListener('click', () => step(1 / 1.2));
  view.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    step(e.deltaY < 0 ? 1.1 : 1 / 1.1);
  }, { passive: false });
  $('bsr-dg-svg').addEventListener('click', () => BSR.runExport('diagram-svg'));
  $('bsr-dg-png').addEventListener('click', () => BSR.runExport('diagram-png'));

  // the figure for export, drawn fresh: no selection, no tooltips
  BSR.diagramBlob = async function (format) {
    if (dirty || !current) render();
    if (!current) {
      const M = BSR.schemeModel(BSR.workspace);
      if (M.empty) throw new Error('There is no breeding scheme to draw yet');
    }
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n' + BSR.schemeSvg(current.model, current.layout, { forExport: true });
    if (format === 'svg') return new Blob([svg], { type: 'image/svg+xml' });
    const scale = 3; // about 300 dpi at the drawn size
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('Could not draw the diagram')); img.src = url; });
      const cv = document.createElement('canvas');
      cv.width = Math.round(current.layout.width * scale);
      cv.height = Math.round(current.layout.height * scale);
      const g = cv.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  BSR.hasDiagram = () => {
    try { return !!BSR.workspace && !BSR.schemeModel(BSR.workspace).empty; } catch (e) { return false; }
  };

  if (window.jQuery && panel) window.jQuery(panel).on('shown', () => { if (dirty) render(); else applyZoom(); });
  window.addEventListener('resize', () => { if (visible() && current && zoom == null) applyZoom(); });

  // keep in step with the workspace (bridge.js creates it after this file loads)
  function attach() {
    const ws = BSR.workspace;
    if (!ws) { setTimeout(attach, 200); return; }
    let timer = null;
    ws.addChangeListener((e) => {
      if (e.type === Blockly.Events.SELECTED) { highlight(); return; }
      const dragEnd = e.type === Blockly.Events.BLOCK_DRAG && !e.isStart;
      if (e.isUiEvent && !dragEnd) return;
      clearTimeout(timer);
      timer = setTimeout(refresh, 200);
    });
    refresh();
  }
  attach();
})();
