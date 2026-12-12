// For programs built from recipe blocks: generate R, unpack every recipe, generate
// again, and report both (comment lines aside they must be identical) plus the
// validation problems before and after. Writes each program's full script to <out>.
// Usage: node tests/node/recipes.js <www> <out>
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./bsr_node.js');
const { Blockly, BSR } = load(process.argv[2]);
const outDir = process.argv[3];

const programs = {
  ps_and_drift: [
    { type: 'recipe_setup', fields: { NIND: 60, NCHR: 5, NQTL: 10, H2: 0.4, NSNP: 0 } },
    { type: 'recipe_ps_cycles', fields: { CYCLES: 5, NSEL: 10, NCROSSES: 60 } },
    { type: 'recipe_drift', fields: { GENS: 5, N: 30 } },
  ],
  genomic: [
    { type: 'recipe_setup', fields: { NIND: 100, NCHR: 5, NQTL: 10, H2: 0.3, NSNP: 50 } },
    { type: 'recipe_gs_cycles', fields: { CYCLES: 3, NSEL: 10, NCROSSES: 100 } },
  ],
};

const strip = (code) => code.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const report = [];
for (const [name, list] of Object.entries(programs)) {
  const ws = new Blockly.Workspace();
  const pop = ws.getVariableMap().createVariable('pop', '');
  const blocks = list.map((b) => {
    const f = Object.assign({ VAR: { id: pop.getId() } }, b.fields);
    return { type: b.type, fields: f };
  });
  for (let i = 0; i < blocks.length - 1; i++) blocks[i].next = { block: blocks[i + 1] };
  Blockly.serialization.blocks.append({ type: 'sim_start', fields: { SEED: 7, REPRO: true }, next: { block: blocks[0] } }, ws);

  const before = BSR.generate(ws, { full: true, tracked: ['meanG', 'varG', 'He', 'accuracy'] }).code;
  const problemsBefore = BSR.validate(ws).map((p) => p.msg);
  let recipes = ws.getAllBlocks(true).filter((b) => BSR.RECIPES[b.type]);
  const nRecipes = recipes.length;
  recipes.forEach((b) => BSR.unpackRecipe(b));
  const after = BSR.generate(ws, { full: true, tracked: ['meanG', 'varG', 'He', 'accuracy'] }).code;
  const problemsAfter = BSR.validate(ws).map((p) => p.msg);
  const out = path.join(outDir, name + '.R');
  fs.writeFileSync(out, before);
  report.push({
    name: name, out: out, nRecipes: nRecipes,
    recipesLeft: ws.getAllBlocks(false).filter((b) => BSR.RECIPES[b.type]).length,
    same: strip(before) === strip(after),
    problemsBefore: problemsBefore, problemsAfter: problemsAfter,
    before: before, after: after,
  });
}
// "same results every run" unticked: no seed and no single-thread line
const ws = new Blockly.Workspace();
const pop = ws.getVariableMap().createVariable('pop', '');
Blockly.serialization.blocks.append({ type: 'sim_start', fields: { SEED: 7, REPRO: false },
  next: { block: { type: 'recipe_setup', fields: { VAR: { id: pop.getId() } } } } }, ws);
const noSeed = BSR.generate(ws, {}).code;
console.log(JSON.stringify({ programs: report, noSeed: noSeed }));
