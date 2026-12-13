// Writes tests/testthat/fixtures/diagram_edge.bsim: a program that exercises the
// scheme diagram's harder cases (merge, nested loops, if/else, hybrid crosses,
// R code, a disabled block). Run once: node tests/node/make_diagram_fixture.js
'use strict';
const fs = require('fs');
const path = require('path');
const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
const get = (id) => ({ block: { type: 'variables_get', fields: { VAR: { id: id } } } });
const set = (id, value, extra) => Object.assign({ type: 'variables_set', fields: { VAR: { id: id } }, inputs: { VALUE: { block: value } } }, extra || {});
const chain = (list) => { for (let i = 0; i < list.length - 1; i++) list[i].next = { block: list[i + 1] }; return list[0]; };

const program = chain([
  { type: 'sim_start', x: 20, y: 20, fields: { REPRO: true, SEED: 1 } },
  { type: 'founders_quickhaplo', inputs: { NIND: num(60), NCHR: num(3), SEGSITES: num(50) } },
  { type: 'simparam_new' },
  { type: 'trait_add_ad', fields: { NAME: 'Yield' }, inputs: { NQTL: num(5), MEAN: num(0), VAR: num(1), MEANDD: num(0.3) } },
  { type: 'set_vare', fields: { MODE: 'h2' }, inputs: { VALUE: num(0.4) } },
  set('vA', { type: 'pop_new' }),
  set('vB', { type: 'pop_merge', inputs: {
    A: { block: { type: 'select_ind', fields: { USE: 'pheno' }, inputs: { NIND: num(10), POP: get('vA') } } },
    B: { block: { type: 'pop_random', inputs: { NIND: num(5), POP: get('vA') } } } } }),
  { type: 'controls_repeat_ext', inputs: { TIMES: num(3), DO: { block: chain([
    { type: 'controls_for', fields: { VAR: { id: 'vY' } }, inputs: { FROM: num(1), TO: num(2), BY: num(1), DO: { block:
      set('vB', { type: 'self_pop', inputs: { POP: get('vB'), NPROG: num(2) } }) } } },
    { type: 'controls_if', extraState: { hasElse: true }, inputs: {
      IF0: { block: { type: 'logic_boolean', fields: { BOOL: 'TRUE' } } },
      DO0: { block: set('vH', { type: 'hybrid_cross', inputs: { FEMALES: get('vA'), MALES: get('vB') } }) },
      ELSE: { block: set('vH', { type: 'rand_cross', inputs: { NCROSSES: num(30), POP: get('vB') } }) } } },
    { type: 'track_metrics', inputs: { POP: get('vH') } },
    set('vB', { type: 'select_cross', fields: { USE: 'gv' }, inputs: { NIND: num(5), POP: get('vH'), NCROSSES: num(40) } }),
  ]) } } },
  { type: 'r_code', fields: { CODE: 'print(nInd(B))' } },
  set('vC', { type: 'make_dh', inputs: { NDH: num(2), POP: get('vB') } }, { enabled: false }),
]);

const doc = {
  format: 'blocksimr', version: 1, title: 'diagram edge cases', settings: {},
  workspace: {
    blocks: { languageVersion: 0, blocks: [program] },
    variables: [{ name: 'A', id: 'vA' }, { name: 'B', id: 'vB' }, { name: 'H', id: 'vH' }, { name: 'C', id: 'vC' }, { name: 'year', id: 'vY' }],
  },
};
const out = path.join(__dirname, '..', 'testthat', 'fixtures', 'diagram_edge.bsim');
fs.writeFileSync(out, JSON.stringify(doc, null, 1) + '\n');
console.log(out);
