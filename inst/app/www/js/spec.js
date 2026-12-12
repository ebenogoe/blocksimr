/* blocksimr block specification.
 *
 * Every block is described once here; blocks.js builds the Blockly blocks from it,
 * generator_r.js writes R from it, validate.js checks it, and the Properties pane
 * shows AlphaSimR's own help for `doc` (a key into docs/alphasimr-docs.json).
 *
 * msg     label text with %KEY placeholders for the main arguments (always shown)
 * args    main arguments, in the order they are written to R
 * adv     advanced arguments: shown when "All arguments" is on, or when not at their
 *         R default; written to R only when they differ from `def` (= R's default)
 * kinds   num (number socket, default `def`) | pop | model | any (sockets)
 *         numf (number field) | choice (dropdown, `opts`) | bool (checkbox) | text
 *         raw (fixed R text `value`, not shown)
 * pos     write the argument positionally (no `name =`)
 * call    R function; `assign` makes a statement `assign <- call(...)`
 * out     output type for value blocks ('Pop', 'Model', 'Number', null = any)
 * req     what must exist before this block runs: founders | SP | trait | snp
 * sets    what this block provides afterwards
 * setup   SimParam setup step: must come before the first population is made
 *
 * Plain script: defines globalThis.BSR.SPEC; loaded in the browser and in Node.
 */
(function () {
  'use strict';
  const BSR = (globalThis.BSR = globalThis.BSR || {});

  BSR.colours = {
    start: '#D9A11E', recipes: '#5E7D2A', founders: '#8C6D4F', setup: '#3F7CAC', populations: '#2E9E6B',
    crossing: '#D9822B', selection: '#C0504D', prediction: '#2C8C99', measure: '#6C5B9E',
    control: '#4C8FA0', math: '#6B7F8E', variables: '#B5577A', advanced: '#5F6B73',
  };

  const USE = [['phenotype', 'pheno'], ['genetic value', 'gv'], ['breeding value', 'bv'],
    ['estimated breeding value (EBV)', 'ebv'], ['random', 'rand']];
  const SEX = [['either sex', 'B'], ['females', 'F'], ['males', 'M']];
  const FAM = [['full-sib', 'B'], ['half-sib (female)', 'F'], ['half-sib (male)', 'M']];

  // Metrics for "track metrics", "record" and the Metrics tab (computed in bsr_helpers.R).
  BSR.METRICS = [
    { id: 'meanG', label: 'Mean genetic value', group: 'Genetic', trait: true, def: true,
      desc: 'Average true genetic value. Its rise over cycles is the genetic gain.' },
    { id: 'varG', label: 'Genetic variance', group: 'Genetic', trait: true, def: true,
      desc: 'Variance of true genetic values. Selection and drift use it up.' },
    { id: 'varA', label: 'Additive genetic variance', group: 'Genetic', trait: true,
      desc: 'The part of genetic variance that responds to selection.' },
    { id: 'genicVarA', label: 'Genic additive variance', group: 'Genetic', trait: true,
      desc: 'Additive variance ignoring linkage disequilibrium (from allele frequencies only).' },
    { id: 'meanP', label: 'Mean phenotype', group: 'Phenotype', trait: true,
      desc: 'Average phenotype (genetic value plus environmental noise).' },
    { id: 'varP', label: 'Phenotypic variance', group: 'Phenotype', trait: true,
      desc: 'Variance of phenotypes.' },
    { id: 'h2', label: 'Heritability (varA / varP)', group: 'Phenotype', trait: true,
      desc: 'Narrow-sense heritability realised in this population.' },
    { id: 'meanEBV', label: 'Mean EBV', group: 'Prediction', trait: true,
      desc: 'Average estimated breeding value (needs a "predict EBVs" block).' },
    { id: 'accuracy', label: 'Prediction accuracy', group: 'Prediction', trait: true,
      desc: 'Correlation between true genetic values and EBVs (needs EBVs).' },
    { id: 'He', label: 'Expected heterozygosity (He)', group: 'Diversity',
      desc: 'Gene diversity 2p(1−p), averaged over all segregating sites.' },
    { id: 'F', label: 'Inbreeding (loss of He)', group: 'Diversity',
      desc: '1 − He / He at the first measurement of this series.' },
    { id: 'Ne', label: 'Effective population size (Ne)', group: 'Diversity', def: true,
      desc: 'Drift-based estimate from the loss of He between two measurements: Ne = 1 / (2ΔF). Assumes one measurement per generation; noisy for large Ne.' },
    { id: 'MAF', label: 'Mean minor allele frequency', group: 'Diversity',
      desc: 'Average minor allele frequency over segregating sites.' },
    { id: 'fixedSites', label: 'Fixed sites (fraction)', group: 'Diversity',
      desc: 'Share of the original segregating sites that are now fixed.' },
    { id: 'fixedQTL', label: 'Fixed QTL (fraction)', group: 'Diversity', trait: true,
      desc: 'Share of each trait’s QTL that are now fixed: variation that is gone for good.' },
    { id: 'nInd', label: 'Number of individuals', group: 'Population',
      desc: 'Population size.' },
  ];
  // What a FounderForge run folder holds, as last checked by R (founderforge.js).
  BSR.ffInfo = (b) => { try { return b.data ? JSON.parse(b.data) : null; } catch (e) { return null; } };

  BSR.metricLabel = (id) => (BSR.METRICS.find((m) => m.id === id) || { label: id }).label;
  const METRIC_OPTS = BSR.METRICS.map((m) => [m.label.charAt(0).toLowerCase() + m.label.slice(1), m.id]);
  const DIRECT_STATS = [['mean genetic value', 'meanG'], ['genetic variance', 'varG'], ['additive variance', 'varA'],
    ['mean phenotype', 'meanP'], ['phenotypic variance', 'varP'], ['mean EBV', 'meanEBV'], ['number of individuals', 'nInd']];

  const num = (r, def, extra) => Object.assign({ r: r, kind: 'num', def: def }, extra || {});
  const numf = (r, def, label, extra) => Object.assign({ r: r, kind: 'numf', def: def, label: label }, extra || {});
  const bool = (r, def, label) => ({ r: r, kind: 'bool', def: def, label: label });
  const choice = (r, opts, def, label) => ({ r: r, kind: 'choice', opts: opts, def: def, label: label });
  const pop = (r) => ({ r: r || 'pop', kind: 'pop', pos: true });
  const RN = (def, extra) => Object.assign({ kind: 'numf', def: def, min: 1, precision: 1 }, extra || {});

  const TRAIT_ADV = { TRAIT: numf('trait', 1, 'trait number', { min: 1, precision: 1 }),
    TOP: bool('selectTop', true, 'select highest values') };

  BSR.SPEC = [
    // ---------------------------------------------------------------- Start
    { type: 'sim_start', cat: 'start', hat: true,
      msg: '▶ when Run is clicked  same results every run %REPRO seed %SEED',
      args: { REPRO: { kind: 'bool', def: true },
        SEED: { kind: 'numf', def: 123, min: 0, precision: 1, showIf: ['REPRO', 'TRUE'] } },
      doc: null,
      help: 'Everything attached below this block runs when you press Run. Untick “same results every run” and every run uses new random numbers, like a new experiment, and AlphaSimR can use all CPU threads (faster on large simulations). Ticked, the seed fixes the random numbers: the same program always gives exactly the same results, and a different seed gives a different replicate (AlphaSimR then uses one CPU thread).' },

    // ---------------------------------------------------------------- Recipes
    // Beginner blocks that stand for several low-level blocks (recipes.js expands them;
    // right-click > Unpack replaces a recipe with those blocks). Fields, not sockets,
    // so the expansion can use plain numbers.
    { type: 'recipe_setup', cat: 'recipes', title: 'set up a crop population', recipe: true, rows: true, setup: true,
      msg: 'set up a crop population named %VAR founder individuals %NIND chromosomes %NCHR ' +
        'QTL per chromosome %NQTL heritability h² %H2 SNPs per chromosome (0 = no chip) %NSNP',
      args: { VAR: { kind: 'var', def: 'pop', writes: true }, NIND: RN(100), NCHR: RN(10), NQTL: RN(10),
        H2: { kind: 'numf', def: 0.5, min: 0.01, max: 1, precision: 0.01 }, NSNP: RN(0, { min: 0 }) },
      sets: (b) => ['founders', 'SP', 'trait', 'pheno', 'pop'].concat(Number(b.getFieldValue('NSNP')) > 0 ? ['snp'] : []),
      help: 'Everything a simple crop simulation needs before breeding starts: founder genomes, simulation settings, one additive trait with the heritability you choose, optionally a SNP chip for genomic selection, and a first population.' },
    { type: 'recipe_ps_cycles', cat: 'recipes', title: 'cycles of phenotypic selection', recipe: true, rows: true,
      msg: 'phenotypic selection on %VAR cycles %CYCLES keep the best %NSEL crosses per cycle %NCROSSES track metrics %TRACK',
      args: { VAR: { kind: 'var', def: 'pop', reads: true, writes: true }, CYCLES: RN(10), NSEL: RN(10), NCROSSES: RN(100),
        TRACK: { kind: 'bool', def: true } },
      req: ['SP', 'trait', 'pheno'],
      help: 'Recurrent phenotypic selection: each cycle keeps the individuals with the best phenotypes and makes random crosses among them to form the next population.' },
    { type: 'recipe_gs_cycles', cat: 'recipes', title: 'cycles of genomic selection', recipe: true, rows: true,
      msg: 'genomic selection on %VAR cycles %CYCLES keep the best %NSEL crosses per cycle %NCROSSES track metrics %TRACK',
      args: { VAR: { kind: 'var', def: 'pop', reads: true, writes: true }, CYCLES: RN(8), NSEL: RN(20), NCROSSES: RN(200),
        TRACK: { kind: 'bool', def: true } },
      req: ['SP', 'trait', 'pheno', 'snp'],
      help: 'Recurrent genomic selection: each cycle trains an RR-BLUP model on the phenotyped population, predicts EBVs from SNP genotypes, keeps the best on EBV and crosses them. Needs a SNP chip (set SNPs per chromosome above 0 in the setup recipe).' },
    { type: 'recipe_drift', cat: 'recipes', title: 'generations of random mating (drift)', recipe: true, rows: true,
      msg: 'random mating in %VAR generations %GENS population size %N track metrics %TRACK',
      args: { VAR: { kind: 'var', def: 'pop', reads: true, writes: true }, GENS: RN(20), N: RN(50),
        TRACK: { kind: 'bool', def: true } },
      req: ['SP'],
      help: 'Genetic drift with no selection: each generation the population mates at random. Small populations lose genetic diversity faster.' },

    // ---------------------------------------------------------------- Founders
    { type: 'founders_quickhaplo', cat: 'founders', call: 'quickHaplo', assign: 'founderPop', doc: 'quickHaplo',
      msg: 'quick founder genomes: %NIND individuals %NCHR chromosomes %SEGSITES sites per chromosome',
      args: { NIND: num('nInd', 100), NCHR: num('nChr', 10), SEGSITES: num('segSites', 100) },
      adv: { INBRED: bool('inbred', false, 'inbred founders'), GENLEN: numf('genLen', 1, 'chromosome length (Morgans)'),
        PLOIDY: numf('ploidy', 2, 'ploidy', { min: 1, precision: 1 }) },
      sets: ['founders'],
      help: 'Makes founder genomes quickly from random haplotypes. Good for teaching and testing; there is no realistic population history (no LD structure).' },
    { type: 'founders_runmacs', cat: 'founders', call: 'runMacs', assign: 'founderPop', doc: 'runMacs',
      msg: 'simulate founder genomes (MaCS): %NIND individuals %NCHR chromosomes %SEGSITES sites per chromosome, species %SPECIES',
      args: { NIND: num('nInd', 100), NCHR: num('nChr', 10), SEGSITES: num('segSites', 1000),
        SPECIES: choice('species', [['generic', 'GENERIC'], ['maize', 'MAIZE'], ['wheat', 'WHEAT'], ['cattle', 'CATTLE']], 'GENERIC') },
      adv: { INBRED: bool('inbred', false, 'inbred founders'), PLOIDY: numf('ploidy', 2, 'ploidy', { min: 1, precision: 1 }) },
      sets: ['founders'],
      help: 'Simulates founder genomes with the coalescent simulator MaCS using a demographic history for the species. Slower, but with realistic linkage disequilibrium.' },
    { type: 'founders_runmacs2', cat: 'founders', call: 'runMacs2', assign: 'founderPop', doc: 'runMacs2',
      msg: 'simulate founder genomes (MaCS, custom history): %NIND individuals %NCHR chromosomes %SEGSITES sites per chromosome, Ne %NE',
      args: { NIND: num('nInd', 100), NCHR: num('nChr', 10), SEGSITES: num('segSites', 1000), NE: num('Ne', 100) },
      adv: { INBRED: bool('inbred', false, 'inbred founders'), BP: numf('bp', 1e8, 'chromosome length (bp)'),
        GENLEN: numf('genLen', 1, 'chromosome length (Morgans)'), MUT: numf('mutRate', 2.5e-8, 'mutation rate') },
      sets: ['founders'],
      help: 'Like the MaCS block, but you set the effective population size of the founder population yourself.' },

    { type: 'founders_founderforge', cat: 'founders', title: 'Founders from a FounderForge run',
      msg: 'founders from a FounderForge run %FOLDER use its trait settings %USESP',
      args: { FOLDER: { kind: 'folder', def: '' }, USESP: { kind: 'bool', def: true } },
      // What the run holds (founderforge.js asks R and stores it in block.data) decides
      // what this block provides; unknown yet: assume the settings are there.
      sets: (b) => {
        const d = BSR.ffInfo(b);
        const out = ['founders'];
        if (b.getFieldValue('USESP') === 'TRUE' && (!d || !d.ok || d.hasSP)) {
          out.push('SP', 'ffSP');
          if (d && d.ok && d.nTraits > 0) out.push('trait');
          if (d && d.ok && d.varE) out.push('pheno');
        }
        return out;
      },
      check: (b, add) => {
        const path = b.getFieldValue('FOLDER');
        const d = BSR.ffInfo(b);
        if (!path) { add('error', 'Choose the FounderForge run folder: click the folder on the block.'); return; }
        if (d && d.path === path && !d.ok) add('error', d.error);
        else if (d && d.ok && b.getFieldValue('USESP') === 'TRUE' && !d.hasSP) {
          add('warning', 'This run has no saved trait settings (no traits were defined in FounderForge): untick \u201cuse its trait settings\u201d and add \u201cnew simulation settings (SP) from founders\u201d below.');
        }
      },
      help: 'Uses your own marker data as the founder population. Prepare it in FounderForge (VCF, HapMap, numeric or PLINK files, with quality control and filtering), then choose the run folder FounderForge wrote. With \u201cuse its trait settings\u201d ticked, the traits you defined in FounderForge are loaded too, so the \u201cnew simulation settings\u201d block is not needed. Later blocks must fit your data: a SNP chip, for example, cannot have more markers per chromosome than the data has.' },

    // ---------------------------------------------------------------- Setup
    { type: 'simparam_new', cat: 'setup', doc: 'SimParam$new',
      msg: 'new simulation settings (SP) from founders', args: {},
      req: ['founders'], sets: ['SP'],
      help: 'Creates the simulation settings object (SP) from the founder genomes. Traits, phenotyping noise, SNP chips and sexes are then added to SP. Must come before the first population is made.' },
    { type: 'restr_seg_sites', cat: 'setup', call: 'SP$restrSegSites', doc: 'SimParam$restrSegSites',
      msg: 'reserve sites: %NQTL for QTL and %NSNP for SNPs per chromosome',
      args: { NQTL: num('minQtlPerChr', 10), NSNP: num('minSnpPerChr', 100) },
      adv: { OVERLAP: bool('overlap', false, 'QTL and SNPs may overlap') },
      req: ['SP'], setup: true, sets: ['restr'],
      help: 'Keeps QTL and SNP-chip sites apart so a SNP chip does not genotype the causal variants directly. Put it before adding traits and SNP chips.' },
    { type: 'trait_add_a', cat: 'setup', call: 'SP$addTraitA', doc: 'SimParam$addTraitA',
      msg: 'add additive trait: %NQTL QTL per chromosome, mean %MEAN genetic variance %VAR',
      args: { NQTL: num('nQtlPerChr', 10), MEAN: num('mean', 0), VAR: num('var', 1) },
      adv: { NAME: { r: 'name', kind: 'text', def: '', label: 'trait name' },
        GAMMA: bool('gamma', false, 'gamma-distributed effects'), SHAPE: numf('shape', 1, 'gamma shape') },
      req: ['SP'], setup: true, sets: ['trait'],
      help: 'Adds a trait controlled by additive QTL. Mean and variance are the genetic mean and genetic variance in the founder population.' },
    { type: 'trait_add_ad', cat: 'setup', call: 'SP$addTraitAD', doc: 'SimParam$addTraitAD',
      msg: 'add trait with dominance: %NQTL QTL per chromosome, mean %MEAN genetic variance %VAR mean dominance degree %MEANDD',
      args: { NQTL: num('nQtlPerChr', 10), MEAN: num('mean', 0), VAR: num('var', 1), MEANDD: num('meanDD', 0.2) },
      adv: { VARDD: numf('varDD', 0, 'dominance degree variance'), NAME: { r: 'name', kind: 'text', def: '', label: 'trait name' } },
      req: ['SP'], setup: true, sets: ['trait'],
      help: 'Adds a trait with additive and dominance effects. A positive mean dominance degree gives heterosis and inbreeding depression.' },
    { type: 'trait_add_ag', cat: 'setup', call: 'SP$addTraitAG', doc: 'SimParam$addTraitAG',
      msg: 'add trait with G×E: %NQTL QTL per chromosome, mean %MEAN genetic variance %VAR G×E variance %VARGXE',
      args: { NQTL: num('nQtlPerChr', 10), MEAN: num('mean', 0), VAR: num('var', 1), VARGXE: num('varGxE', 0.5) },
      adv: { VARENV: numf('varEnv', 0, 'environmental effect variance'), NAME: { r: 'name', kind: 'text', def: '', label: 'trait name' } },
      req: ['SP'], setup: true, sets: ['trait'],
      help: 'Adds a trait whose genetic values change between environments (genotype-by-environment interaction).' },
    { type: 'trait_add_ae', cat: 'setup', call: 'SP$addTraitAE', doc: 'SimParam$addTraitAE',
      msg: 'add trait with epistasis: %NQTL QTL per chromosome, mean %MEAN genetic variance %VAR epistasis share %RELAA',
      args: { NQTL: num('nQtlPerChr', 10), MEAN: num('mean', 0), VAR: num('var', 1), RELAA: num('relAA', 0.2) },
      adv: { NAME: { r: 'name', kind: 'text', def: '', label: 'trait name' } },
      req: ['SP'], setup: true, sets: ['trait'],
      help: 'Adds a trait with additive and additive-by-additive (epistatic) effects.' },
    { type: 'set_vare', cat: 'setup', doc: 'SimParam$setVarE',
      msg: 'set phenotyping noise by %MODE = %VALUE',
      args: { MODE: { kind: 'choice', opts: [['heritability h²', 'h2'], ['broad-sense H²', 'H2'], ['error variance', 'varE']], def: 'h2' },
        VALUE: num(null, 0.5) },
      req: ['SP', 'trait'], sets: ['pheno'],
      help: 'Sets how much environmental noise is added whenever individuals are phenotyped, as narrow-sense heritability (h²), broad-sense heritability (H²) or error variance. New populations then get phenotypes automatically.' },
    { type: 'add_snp_chip', cat: 'setup', call: 'SP$addSnpChip', doc: 'SimParam$addSnpChip',
      msg: 'add SNP chip with %NSNP SNPs per chromosome',
      args: { NSNP: num('nSnpPerChr', 100) },
      adv: { NAME: { r: 'name', kind: 'text', def: '', label: 'chip name' } },
      req: ['SP'], setup: true, sets: ['snp'],
      help: 'Adds a SNP chip: the markers used for genomic prediction (RR-BLUP).' },
    { type: 'set_sexes', cat: 'setup', call: 'SP$setSexes', doc: 'SimParam$setSexes',
      msg: 'individuals have %SEXES',
      args: { SEXES: choice('sexes', [['separate sexes, alternating', 'yes_sys'], ['separate sexes, random', 'yes_rand'], ['no sexes', 'no']], 'yes_sys') },
      req: ['SP'], setup: true, sets: ['sexes'],
      help: 'Gives individuals a sex, as in animals or dioecious plants. With separate sexes, crosses are always female × male. “Alternating” gives exactly half of each.' },
    { type: 'set_track_ped', cat: 'setup', call: 'SP$setTrackPed', doc: 'SimParam$setTrackPed',
      msg: 'keep full pedigree %ON',
      args: { ON: { r: 'isTrackPed', kind: 'bool', def: true, pos: true } },
      req: ['SP'], setup: true,
      help: 'Records the pedigree of every individual in SP, so it can be inspected or used later.' },

    // ---------------------------------------------------------------- Populations
    { type: 'pop_new', cat: 'populations', call: 'newPop', doc: 'newPop', out: 'Pop',
      msg: 'new population from founders',
      args: { RAW: { kind: 'raw', value: 'founderPop', pos: true } },
      req: ['founders', 'SP'], sets: ['pop'],
      help: 'Turns the founder genomes into a population of individuals with genetic values (and phenotypes, if phenotyping noise is set).' },
    { type: 'pop_set_pheno', cat: 'populations', call: 'setPheno', doc: 'setPheno', out: 'Pop',
      msg: 'phenotype %POP in %REPS replicates',
      args: { POP: pop(), REPS: num('reps', 1) },
      req: ['SP', 'trait'], sets: ['pheno'],
      help: 'Re-phenotypes a population, e.g. in a replicated yield trial. More replicates mean less noise.' },
    { type: 'pop_random', cat: 'populations', call: 'selectInd', doc: 'selectInd', out: 'Pop',
      msg: 'random %NIND individuals from %POP',
      args: { POP: pop(), NIND: num('nInd', 10), USE: { r: 'use', kind: 'raw', value: '"rand"' } },
      help: 'Picks individuals at random, without selection.' },
    { type: 'pop_merge', cat: 'populations', call: 'c', doc: 'c-method', out: 'Pop',
      msg: 'combine %A and %B',
      args: { A: pop('a'), B: pop('b') },
      help: 'Joins two populations into one.' },

    // ---------------------------------------------------------------- Crossing
    { type: 'rand_cross', cat: 'crossing', call: 'randCross', doc: 'randCross', out: 'Pop',
      msg: 'make %NCROSSES random crosses within %POP',
      args: { NCROSSES: num('nCrosses', 100), POP: pop() },
      adv: { NPROG: numf('nProgeny', 1, 'progeny per cross', { min: 1, precision: 1 }),
        BALANCE: bool('balance', true, 'balance crosses per parent'), IGNSEX: bool('ignoreSexes', false, 'ignore sexes') },
      req: ['SP'],
      help: 'Makes random crosses between individuals of a population (random mating).' },
    { type: 'rand_cross2', cat: 'crossing', call: 'randCross2', doc: 'randCross2', out: 'Pop',
      msg: 'make %NCROSSES random crosses of females %FEMALES × males %MALES',
      args: { NCROSSES: num('nCrosses', 100), FEMALES: pop('females'), MALES: pop('males') },
      adv: { NPROG: numf('nProgeny', 1, 'progeny per cross', { min: 1, precision: 1 }),
        IGNSEX: bool('ignoreSexes', false, 'ignore sexes') },
      req: ['SP'],
      help: 'Crosses individuals from one population (as females) with another (as males), e.g. selected sires × selected dams.' },
    { type: 'self_pop', cat: 'crossing', call: 'self', doc: 'self', out: 'Pop',
      msg: 'self %POP with %NPROG progeny each',
      args: { POP: pop(), NPROG: num('nProgeny', 1) },
      adv: { KEEP: bool('keepParents', true, 'record parents in pedigree') },
      req: ['SP'],
      help: 'Self-pollinates every individual. Repeating it drives lines towards homozygosity.' },
    { type: 'make_dh', cat: 'crossing', call: 'makeDH', doc: 'makeDH', out: 'Pop',
      msg: 'make %NDH doubled haploids from each of %POP',
      args: { NDH: num('nDH', 1), POP: pop() },
      adv: { KEEP: bool('keepParents', true, 'record parents in pedigree') },
      req: ['SP'],
      help: 'Makes doubled-haploid lines, which are completely inbred in one generation.' },
    { type: 'hybrid_cross', cat: 'crossing', call: 'hybridCross', doc: 'hybridCross', out: 'Pop',
      msg: 'cross every one of %FEMALES with every one of %MALES',
      args: { FEMALES: pop('females'), MALES: pop('males') },
      req: ['SP'],
      help: 'Makes all crosses between two populations (a testcross / factorial design), e.g. lines × testers in hybrid breeding.' },

    // ---------------------------------------------------------------- Selection
    { type: 'select_ind', cat: 'selection', call: 'selectInd', doc: 'selectInd', out: 'Pop',
      msg: 'select best %NIND by %USE from %POP',
      args: { NIND: num('nInd', 10), USE: choice('use', USE, 'pheno'), POP: pop() },
      adv: Object.assign({ SEX: choice('sex', SEX, 'B', 'only') }, TRAIT_ADV),
      req: ['SP'], selection: true,
      help: 'Keeps the best individuals of a population, ranked by the chosen criterion.' },
    { type: 'select_cross', cat: 'selection', call: 'selectCross', doc: 'selectCross', out: 'Pop',
      msg: 'select best %NIND by %USE from %POP and make %NCROSSES random crosses',
      args: { NIND: num('nInd', 10), USE: choice('use', USE, 'pheno'), POP: pop(), NCROSSES: num('nCrosses', 100) },
      adv: Object.assign({ NPROG: numf('nProgeny', 1, 'progeny per cross', { min: 1, precision: 1 }) }, TRAIT_ADV),
      req: ['SP'], selection: true,
      help: 'Selects the best individuals and makes random crosses among them in one step: the core of recurrent selection.' },
    { type: 'select_fam', cat: 'selection', call: 'selectFam', doc: 'selectFam', out: 'Pop',
      msg: 'select best %NFAM families by %USE from %POP',
      args: { NFAM: num('nFam', 5), USE: choice('use', USE, 'pheno'), POP: pop() },
      adv: Object.assign({ FAMTYPE: choice('famType', FAM, 'B', 'family type') }, TRAIT_ADV),
      req: ['SP'], selection: true,
      help: 'Ranks families by their average and keeps all members of the best families.' },
    { type: 'select_within_fam', cat: 'selection', call: 'selectWithinFam', doc: 'selectWithinFam', out: 'Pop',
      msg: 'select best %NIND within each family by %USE from %POP',
      args: { NIND: num('nInd', 1), USE: choice('use', USE, 'pheno'), POP: pop() },
      adv: Object.assign({ FAMTYPE: choice('famType', FAM, 'B', 'family type') }, TRAIT_ADV),
      req: ['SP'], selection: true,
      help: 'Keeps the best individuals inside every family, which preserves more diversity than selecting across families.' },
    { type: 'select_op', cat: 'selection', call: 'selectOP', doc: 'selectOP', out: 'Pop',
      msg: 'select best %NIND by %USE from %POP and harvest %NSEEDS open-pollinated seeds each',
      args: { NIND: num('nInd', 10), USE: choice('use', USE, 'pheno'), POP: pop(), NSEEDS: num('nSeeds', 10) },
      adv: Object.assign({ PSELF: numf('probSelf', 0, 'selfing probability', { min: 0, max: 1 }) }, TRAIT_ADV),
      req: ['SP'], selection: true,
      help: 'Selects mothers and collects open-pollinated seed from them; pollen comes from the whole population (half-sib families).' },

    // ---------------------------------------------------------------- Genomic prediction
    { type: 'rrblup_model', cat: 'prediction', call: 'RRBLUP', doc: 'RRBLUP', out: 'Model',
      msg: 'train RR-BLUP model on %POP using %USE',
      args: { POP: pop(), USE: choice('use', USE.slice(0, 3), 'pheno') },
      adv: { TRAITS: numf('traits', 1, 'trait number', { min: 1, precision: 1 }), CHIP: numf('snpChip', 1, 'SNP chip number', { min: 1, precision: 1 }) },
      req: ['SP', 'snp'], selection: true,
      help: 'Fits a genomic prediction model (ridge-regression BLUP of SNP effects) on a training population. Store it in a variable, then use “predict EBVs”.' },
    { type: 'set_ebv', cat: 'prediction', call: 'setEBV', doc: 'setEBV', out: 'Pop',
      msg: 'predict EBVs for %POP with model %MODEL',
      args: { POP: pop(), MODEL: { r: 'solution', kind: 'model', pos: true } },
      req: ['SP', 'snp'], sets: ['ebv'],
      help: 'Uses a trained model to estimate breeding values (EBVs) from genotypes. Then select “by estimated breeding value”.' },

    // ---------------------------------------------------------------- Measure
    { type: 'track_metrics', cat: 'measure', doc: null,
      msg: 'track metrics of %POP', args: { POP: pop() },
      req: ['SP'],
      help: 'Records every metric ticked in the Metrics tab (top right) for this population. Put it inside your loop: each time it runs adds one step to the plots.' },
    { type: 'record_stat', cat: 'measure', doc: null,
      msg: 'record %STAT of %POP for plot',
      args: { STAT: { kind: 'choice', opts: METRIC_OPTS, def: 'meanG' }, POP: pop() },
      req: ['SP'],
      help: 'Records one metric, whatever is ticked in the Metrics tab. Each run of the block adds a step to the plot.' },
    { type: 'measure_stat', cat: 'measure', doc: null, out: 'Number',
      msg: '%STAT of %POP',
      args: { STAT: { kind: 'choice', opts: DIRECT_STATS, def: 'meanG' }, POP: pop() },
      help: 'A summary statistic of a population, to print or use in a calculation.' },
    { type: 'print_value', cat: 'measure', doc: null,
      msg: 'print %VALUE', args: { VALUE: { kind: 'any' } },
      help: 'Prints a value in the Console pane.' },

    // ---------------------------------------------------------------- Advanced
    { type: 'r_code', cat: 'advanced', doc: null,
      msg: 'R: %CODE', args: { CODE: { kind: 'text', def: 'print(SP$nTraits)', wide: true } },
      opaque: true,
      help: 'Runs one line of R code you type, for anything no block offers yet. blocksimr cannot check what this code does, so it skips its checks after this block.' },
    { type: 'r_expr', cat: 'advanced', doc: null, out: null,
      msg: 'R value: %CODE', args: { CODE: { kind: 'text', def: 'founderPop', wide: true } },
      opaque: true,
      help: 'An R expression used as a value, e.g. a population built with your own code.' },
  ];

  BSR.SPEC_BY_TYPE = {};
  BSR.SPEC.forEach((s) => { BSR.SPEC_BY_TYPE[s.type] = s; });
})();
