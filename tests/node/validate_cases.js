// Small programs, each with a known mistake (or none), run through BSR.validate.
// Prints JSON [{name, expect, problems: [msg...]}] for tests/testthat/test-validate.R.
// Usage: node tests/node/validate_cases.js [www]
'use strict';
const { load } = require('./bsr_node.js');
const { Blockly, BSR } = load(process.argv[2]);

let vars = {};
const varId = (name) => (vars[name] = vars[name] || 'v_' + name);
const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
function blk(type, values) {
  const s = BSR.SPEC_BY_TYPE[type];
  const all = Object.assign({}, s.args, s.adv || {});
  const out = { type: type, fields: {}, inputs: {} };
  for (const [key, a] of Object.entries(all)) {
    const v = (values || {})[key];
    if (a.kind === 'num') out.inputs[key] = num(v === undefined ? a.def : v);
    else if (['pop', 'model', 'any'].includes(a.kind)) { if (v !== undefined) out.inputs[key] = { block: v }; }
    else if (a.kind !== 'raw' && v !== undefined) out.fields[key] = v;
  }
  return out;
}
const get = (n) => ({ type: 'variables_get', fields: { VAR: { id: varId(n) } } });
const set = (n, v) => ({ type: 'variables_set', fields: { VAR: { id: varId(n) } }, inputs: { VALUE: { block: v } } });
function chain(list) {
  for (let i = 0; i < list.length - 1; i++) list[i].next = { block: list[i + 1] };
  return list[0];
}
function problemsOf(program) {
  vars = {};
  const top = chain([blk('sim_start')].concat(program()));
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({
    blocks: { languageVersion: 0, blocks: [top] },
    variables: Object.keys(vars).map((n) => ({ name: n, id: vars[n] })),
  }, ws);
  const p = BSR.validate(ws);
  ws.dispose();
  return p.map((x) => x.level + ': ' + x.msg);
}

const recipe = (type, fields) => ({ type: type, fields: Object.assign({ VAR: { id: varId('pop'), name: 'pop' } }, fields || {}) });
const founders = () => blk('founders_quickhaplo', { NIND: 50, NCHR: 2, SEGSITES: 50 });
const cases = [
  { name: 'clean program', expect: '', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'), blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
    set('pop', blk('pop_new')),
    set('pop', blk('select_cross', { POP: get('pop') })),
  ] },
  { name: 'trait before simulation settings', expect: 'needs simulation settings', program: () => [
    founders(), blk('trait_add_a'), blk('simparam_new'),
  ] },
  { name: 'no founders', expect: 'needs founder genomes', program: () => [blk('simparam_new')] },
  { name: 'setup after the first population', expect: 'Setup steps must come before', program: () => [
    founders(), blk('simparam_new'), set('pop', blk('pop_new')), blk('trait_add_a'),
  ] },
  { name: 'selection on EBVs without predicting them', expect: 'no EBVs exist', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'), blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
    set('pop', blk('pop_new')),
    set('pop', blk('select_cross', { USE: 'ebv', POP: get('pop') })),
  ] },
  { name: 'selection on phenotypes without phenotypes', expect: 'phenotypes are not simulated', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'),
    set('pop', blk('pop_new')),
    set('pop', blk('select_cross', { POP: get('pop') })),
  ] },
  { name: 'empty population slot', expect: 'population slot is empty', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'), blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
    set('pop', blk('pop_new')),
    set('pop', blk('select_cross')),
  ] },
  { name: 'variable used before it is set', expect: 'has no value yet', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'), blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
    set('pop', blk('select_cross', { POP: get('pop') })),
  ] },
  { name: 'restrSegSites after a trait', expect: 'Reserve sites before', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'), blk('restr_seg_sites'),
  ] },
  { name: 'genomic selection recipe without a SNP chip', expect: 'needs a SNP chip', program: () => [
    recipe('recipe_setup', { NSNP: 0 }), recipe('recipe_gs_cycles'),
  ] },
  { name: 'recipes: setup with a chip, then genomic selection', expect: '', program: () => [
    recipe('recipe_setup', { NSNP: 50 }), recipe('recipe_gs_cycles'), recipe('recipe_drift'),
  ] },
  { name: 'selection recipe before the population exists', expect: 'does not exist yet', program: () => [
    founders(), blk('simparam_new'), blk('trait_add_a'), blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
    recipe('recipe_ps_cycles'),
  ] },
];

console.log(JSON.stringify(cases.map((c) => ({ name: c.name, expect: c.expect, problems: problemsOf(c.program) }))));
