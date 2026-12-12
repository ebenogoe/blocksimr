/* Toolbox (left palette), built from the block spec, and the Blockly theme. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const C = BSR.colours;

  const n = (v) => ({ shadow: { type: 'math_number', fields: { NUM: v } } });

  // A palette entry for a spec block: number sockets get a shadow with the default.
  function entry(type) {
    const s = BSR.SPEC_BY_TYPE[type];
    const b = { kind: 'block', type: type };
    const inputs = {};
    for (const [key, a] of Object.entries(s.args || {})) if (a.kind === 'num') inputs[key] = n(a.def);
    if (Object.keys(inputs).length) b.inputs = inputs;
    return b;
  }
  const label = (text) => ({ kind: 'label', text: text });
  const cat = (name, key, items) => ({ kind: 'category', name: name, colour: C[key], contents: items });
  const ofCat = (key) => BSR.SPEC.filter((s) => s.cat === key).map((s) => entry(s.type));

  BSR.toolbox = {
    kind: 'categoryToolbox',
    contents: [
      cat('Start', 'start', ofCat('start')),
      cat('Recipes', 'recipes', [label('Ready-made steps. Right-click one \u2192 Unpack to see its blocks.')].concat(ofCat('recipes'))),
      cat('Founders', 'founders', [
        label('Simulated founder genomes'),
        entry('founders_quickhaplo'), entry('founders_runmacs'), entry('founders_runmacs2'),
        label('Your own marker data, prepared in FounderForge'),
        { kind: 'button', text: 'Open FounderForge\u2026', callbackKey: 'bsr_founderforge' },
        entry('founders_founderforge'),
      ]),
      cat('Setup', 'setup', [
        entry('simparam_new'),
        label('Traits'), entry('trait_add_a'), entry('trait_add_ad'), entry('trait_add_ag'), entry('trait_add_ae'),
        label('Phenotypes, markers, sexes'), entry('set_vare'), entry('add_snp_chip'), entry('restr_seg_sites'),
        entry('set_sexes'), entry('set_track_ped'),
      ]),
      cat('Populations', 'populations', ofCat('populations')),
      cat('Crossing', 'crossing', ofCat('crossing')),
      cat('Selection', 'selection', ofCat('selection')),
      cat('Genomic prediction', 'prediction', ofCat('prediction')),
      cat('Measure', 'measure', ofCat('measure')),
      { kind: 'sep' },
      cat('Loops & logic', 'control', [
        { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: n(10) } },
        { kind: 'block', type: 'controls_for', inputs: { FROM: n(1), TO: n(10), BY: n(1) } },
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'logic_compare' },
        { kind: 'block', type: 'logic_boolean' },
      ]),
      cat('Math', 'math', [
        { kind: 'block', type: 'math_number' },
        { kind: 'block', type: 'math_arithmetic', inputs: { A: n(1), B: n(1) } },
        { kind: 'block', type: 'text' },
      ]),
      { kind: 'category', name: 'Variables', colour: C.variables, custom: 'VARIABLE' },
      cat('Advanced', 'advanced', ofCat('advanced')),
    ],
  };

  BSR.theme = Blockly.Theme.defineTheme('blocksimr', {
    base: Blockly.Themes.Classic,
    blockStyles: {
      loop_blocks: { colourPrimary: C.control },
      logic_blocks: { colourPrimary: C.control },
      math_blocks: { colourPrimary: C.math },
      text_blocks: { colourPrimary: C.math },
      variable_blocks: { colourPrimary: C.variables },
      variable_dynamic_blocks: { colourPrimary: C.variables },
    },
    categoryStyles: {},
    componentStyles: {
      workspaceBackgroundColour: '#ffffff',
      toolboxBackgroundColour: '#f6f7f8',
      toolboxForegroundColour: '#2b2f33',
      flyoutBackgroundColour: '#eef0f2',
      flyoutForegroundColour: '#4a5157',
      flyoutOpacity: 1,
      scrollbarColour: '#c4c8cc',
      scrollbarOpacity: 0.8,
      insertionMarkerColour: '#000000',
      insertionMarkerOpacity: 0.2,
    },
    fontStyle: { family: '"Segoe UI", system-ui, sans-serif', weight: '500', size: 11 },
    startHats: false,
  });
})();
