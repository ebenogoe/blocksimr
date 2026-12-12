// Builds the starter templates (inst/app/www/templates/*.bsim) from compact
// descriptions, using the block spec so input/field kinds are always right.
// Usage (package root, after `npm install` in tests/node):  node tools/build_templates.js
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('../tests/node/bsr_node.js');
const { Blockly, BSR, www } = load();

// ---- tiny DSL ------------------------------------------------------------------
let vars = {};
const varId = (name) => (vars[name] = vars[name] || 'v_' + name);
const numShadow = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });

function blk(type, values) {
  values = values || {};
  const s = BSR.SPEC_BY_TYPE[type];
  if (!s) throw new Error('Unknown block ' + type);
  const all = Object.assign({}, s.args, s.adv || {});
  const out = { type: type, fields: {}, inputs: {} };
  for (const key of Object.keys(values)) if (!all[key]) throw new Error(type + ': unknown argument ' + key);
  for (const [key, a] of Object.entries(all)) {
    const v = values[key];
    if (a.kind === 'num') {
      if (v === undefined) out.inputs[key] = numShadow(a.def);
      else if (typeof v === 'number') out.inputs[key] = numShadow(v);
      else out.inputs[key] = Object.assign({ block: v }, numShadow(a.def));
    } else if (['pop', 'model', 'any'].includes(a.kind)) {
      if (v !== undefined) out.inputs[key] = { block: v };
    } else if (a.kind !== 'raw' && v !== undefined) {
      out.fields[key] = a.kind === 'bool' ? !!v : v;
    }
  }
  return out;
}
const get = (name) => ({ type: 'variables_get', fields: { VAR: { id: varId(name) } } });
const set = (name, value) => ({ type: 'variables_set', fields: { VAR: { id: varId(name) } }, inputs: { VALUE: { block: value } } });
const track = (name) => blk('track_metrics', { POP: get(name) });
function chain(list) {
  const first = list[0];
  let cur = first;
  for (const b of list.slice(1)) { cur.next = { block: b }; cur = b; }
  return first;
}
const repeat = (n, body) => ({ type: 'controls_repeat_ext', inputs: Object.assign({ TIMES: numShadow(n) }, { DO: { block: chain(body) } }) });

function template(t) {
  vars = {};
  const top = chain([blk('sim_start', { SEED: t.seed || 2024 })].concat(t.program()));
  top.x = 40; top.y = 40;
  return {
    format: 'blocksimr', version: 1,
    title: t.title, description: t.description, level: t.level, order: t.order,
    learn: t.learn, illustration: t.illustration,
    settings: { metrics: t.metrics, plot: t.plot || {} },
    workspace: {
      blocks: { languageVersion: 0, blocks: [top] },
      variables: Object.keys(vars).map((n) => ({ name: n, id: vars[n] })),
    },
  };
}

// ---- the templates ---------------------------------------------------------------
const setup = (extra) => [
  blk('founders_quickhaplo', { NIND: 200, NCHR: 10, SEGSITES: 200 }),
  blk('simparam_new'),
].concat(extra || [
  blk('trait_add_a', { NQTL: 10, MEAN: 0, VAR: 1 }),
  blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
]);

const templates = [
  {
    file: '00_quick_start', order: 0, level: 'Beginner',
    illustration: { icon: 'blocks', accent: '#5E7D2A', repeat: '10 cycles', steps: [['blocks', 'set up'], ['select', 'select'], ['gain', 'genetic gain']] },
    title: 'Quick start: two recipe blocks',
    description: 'A whole breeding program in two blocks: set up a crop population, then 10 cycles of phenotypic selection. Right-click a recipe and choose Unpack to see the blocks it is made of.',
    learn: ['recipe blocks', 'Unpack', 'genetic gain'],
    metrics: ['meanG', 'varG', 'He'],
    program: () => [
      blk('recipe_setup', { VAR: { id: varId('pop') }, NIND: 100, NCHR: 10, NQTL: 10, H2: 0.5, NSNP: 0 }),
      blk('recipe_ps_cycles', { VAR: { id: varId('pop') }, CYCLES: 10, NSEL: 10, NCROSSES: 100, TRACK: true }),
    ],
  },
  {
    file: '01_phenotypic_selection', order: 1, level: 'Beginner',
    illustration: { icon: 'select', accent: '#C0504D', repeat: '10 cycles', steps: [['measure', 'phenotype'], ['select', 'keep best 10'], ['cross', 'cross']] },
    title: 'Phenotypic recurrent selection',
    description: 'Select the best 10 of 100 individuals on their phenotype, cross them, and repeat for 10 cycles.',
    learn: ['genetic gain', 'how selection uses up genetic variance'],
    metrics: ['meanG', 'varG', 'He'],
    program: () => [
      blk('founders_quickhaplo', { NIND: 100, NCHR: 10, SEGSITES: 100 }),
      blk('simparam_new'),
      blk('trait_add_a', { NQTL: 10, MEAN: 0, VAR: 1 }),
      blk('set_vare', { MODE: 'h2', VALUE: 0.5 }),
      set('pop', blk('pop_new')),
      track('pop'),
      repeat(10, [
        set('pop', blk('select_cross', { NIND: 10, USE: 'pheno', POP: get('pop'), NCROSSES: 100 })),
        track('pop'),
      ]),
    ],
  },
  {
    file: '02_genetic_drift', order: 2, level: 'Beginner',
    illustration: { icon: 'random', accent: '#3F7CAC', repeat: '20 generations', steps: [['random', 'random mating'], ['pop', 'N = 20 vs 200'], ['loss', 'diversity lost']] },
    title: 'Genetic drift: small vs large population',
    description: 'No selection at all: random mating in a population of 20 and one of 200 for 20 generations. Diversity drains away much faster in the small one.',
    learn: ['loss of heterozygosity', 'inbreeding', 'effective population size (Ne)'],
    metrics: ['He', 'F', 'Ne', 'fixedSites'],
    plot: { metrics: ['He', 'F', 'Ne'] },
    program: () => setup().concat([
      set('base', blk('pop_new')),
      set('small', blk('pop_random', { NIND: 20, POP: get('base') })),
      set('large', blk('pop_random', { NIND: 200, POP: get('base') })),
      track('small'), track('large'),
      repeat(20, [
        set('small', blk('rand_cross', { NCROSSES: 20, POP: get('small') })),
        set('large', blk('rand_cross', { NCROSSES: 200, POP: get('large') })),
        track('small'), track('large'),
      ]),
    ]),
  },
  {
    file: '03_genomic_selection', order: 3, level: 'Intermediate',
    illustration: { icon: 'dna', accent: '#2C8C99', repeat: '8 cycles', steps: [['dna', 'SNP genotypes'], ['predict', 'predict EBVs'], ['select', 'select on EBV']] },
    title: 'Genomic selection with RR-BLUP',
    description: 'Each cycle, train an RR-BLUP model on the phenotyped population, predict EBVs from SNP genotypes, and select on EBVs.',
    learn: ['SNP chips', 'training a genomic prediction model', 'prediction accuracy'],
    metrics: ['meanG', 'varG', 'accuracy', 'He'],
    program: () => [
      blk('founders_quickhaplo', { NIND: 200, NCHR: 10, SEGSITES: 300 }),
      blk('simparam_new'),
      blk('restr_seg_sites', { NQTL: 20, NSNP: 200 }),
      blk('trait_add_a', { NQTL: 20, MEAN: 0, VAR: 1 }),
      blk('add_snp_chip', { NSNP: 200 }),
      blk('set_vare', { MODE: 'h2', VALUE: 0.3 }),
      set('pop', blk('pop_new')),
      repeat(8, [
        set('model', blk('rrblup_model', { POP: get('pop'), USE: 'pheno' })),
        set('pop', blk('set_ebv', { POP: get('pop'), MODEL: get('model') })),
        track('pop'),
        set('pop', blk('select_cross', { NIND: 20, USE: 'ebv', POP: get('pop'), NCROSSES: 200 })),
      ]),
    ],
  },
  {
    file: '04_compare_ps_gs', order: 4, level: 'Intermediate',
    illustration: { icon: 'compare', accent: '#6C5B9E', repeat: '8 cycles', steps: [['measure', 'phenotypic'], ['compare', 'compare'], ['dna', 'genomic']] },
    title: 'Compare phenotypic and genomic selection',
    description: 'Two breeding programs start from the same population: one selects on phenotypes, the other on genomic EBVs. Both are tracked on the same plots.',
    learn: ['comparing schemes side by side', 'when genomic selection pays off'],
    metrics: ['meanG', 'varG', 'He'],
    program: () => [
      blk('founders_quickhaplo', { NIND: 200, NCHR: 10, SEGSITES: 300 }),
      blk('simparam_new'),
      blk('restr_seg_sites', { NQTL: 20, NSNP: 200 }),
      blk('trait_add_a', { NQTL: 20, MEAN: 0, VAR: 1 }),
      blk('add_snp_chip', { NSNP: 200 }),
      blk('set_vare', { MODE: 'h2', VALUE: 0.2 }),
      set('phenotypic', blk('pop_new')),
      set('genomic', get('phenotypic')),
      track('phenotypic'), track('genomic'),
      repeat(8, [
        set('phenotypic', blk('select_cross', { NIND: 20, USE: 'pheno', POP: get('phenotypic'), NCROSSES: 200 })),
        set('model', blk('rrblup_model', { POP: get('genomic'), USE: 'pheno' })),
        set('genomic', blk('set_ebv', { POP: get('genomic'), MODEL: get('model') })),
        set('genomic', blk('select_cross', { NIND: 20, USE: 'ebv', POP: get('genomic'), NCROSSES: 200 })),
        track('phenotypic'), track('genomic'),
      ]),
    ],
  },
  {
    file: '05_inbred_lines_dh', order: 5, level: 'Intermediate',
    illustration: { icon: 'lab', accent: '#D9822B', repeat: '6 cycles', steps: [['cross', 'cross parents'], ['lab', 'doubled haploids'], ['sprout', 'field trial']] },
    title: 'Inbred line development with doubled haploids',
    description: 'Cross inbred parents, make doubled-haploid lines from each F1, test the lines in a replicated trial, and recycle the best lines as new parents.',
    learn: ['doubled haploids', 'replicated phenotyping', 'advanced arguments (inbred founders)'],
    metrics: ['meanG', 'varG', 'He'],
    program: () => [
      blk('founders_quickhaplo', { NIND: 50, NCHR: 10, SEGSITES: 100, INBRED: true }),
      blk('simparam_new'),
      blk('trait_add_a', { NQTL: 10, MEAN: 0, VAR: 1 }),
      blk('set_vare', { MODE: 'h2', VALUE: 0.3 }),
      set('parents', blk('pop_new')),
      track('parents'),
      repeat(6, [
        set('f1', blk('rand_cross', { NCROSSES: 20, POP: get('parents') })),
        set('lines', blk('make_dh', { NDH: 20, POP: get('f1') })),
        set('lines', blk('pop_set_pheno', { POP: get('lines'), REPS: 4 })),
        set('parents', blk('select_ind', { NIND: 20, USE: 'pheno', POP: get('lines') })),
        track('parents'),
      ]),
    ],
  },
  {
    file: '06_animal_breeding_sexes', order: 6, level: 'Intermediate',
    illustration: { icon: 'animal', accent: '#8C6D4F', repeat: '10 generations', steps: [['male', 'best sires'], ['female', 'best dams'], ['animal', 'next generation']] },
    title: 'Animal breeding with sires and dams',
    description: 'Individuals are male or female. Each generation the best 10 males and best 50 females are mated; few sires keep Ne low.',
    learn: ['separate sexes', 'sex-specific selection', 'why few sires reduce Ne'],
    metrics: ['meanG', 'varG', 'Ne', 'F'],
    program: () => [
      blk('founders_quickhaplo', { NIND: 200, NCHR: 10, SEGSITES: 200 }),
      blk('simparam_new'),
      blk('set_sexes', { SEXES: 'yes_sys' }),
      blk('trait_add_a', { NQTL: 10, MEAN: 0, VAR: 1 }),
      blk('set_vare', { MODE: 'h2', VALUE: 0.3 }),
      set('pop', blk('pop_new')),
      track('pop'),
      repeat(10, [
        set('sires', blk('select_ind', { NIND: 10, USE: 'pheno', POP: get('pop'), SEX: 'M' })),
        set('dams', blk('select_ind', { NIND: 50, USE: 'pheno', POP: get('pop'), SEX: 'F' })),
        set('pop', blk('rand_cross2', { NCROSSES: 100, FEMALES: get('dams'), MALES: get('sires'), NPROG: 2 })),
        track('pop'),
      ]),
    ],
  },
];

const outDir = path.join(www, 'templates');
fs.mkdirSync(outDir, { recursive: true });
for (const old of fs.readdirSync(outDir)) if (old.endsWith('.bsim')) fs.unlinkSync(path.join(outDir, old));
for (const t of templates) {
  const doc = template(t);
  // round-trip through Blockly to make sure it loads
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(doc.workspace, ws);
  const problems = BSR.validate(ws);
  if (problems.length) throw new Error(t.file + ': ' + JSON.stringify(problems));
  ws.dispose();
  fs.writeFileSync(path.join(outDir, t.file + '.bsim'), JSON.stringify(doc, null, 1));
  console.log('wrote', t.file + '.bsim');
}
