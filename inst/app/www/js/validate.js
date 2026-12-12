/* Static checks: walk the program in execution order and flag blocks that would
 * fail in AlphaSimR (or give meaningless results) before the user presses Run.
 * Returns problems as [{id, level: 'error'|'warning', msg}]. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;

  const NEED_MSG = {
    founders: 'needs founder genomes first: add a block from Founders above it.',
    SP: 'needs simulation settings first: add “new simulation settings (SP) from founders” above it.',
    trait: 'needs a trait first: add a trait block (Setup) above it.',
    snp: 'needs a SNP chip: add “add SNP chip” in the setup part (before the first population), or set “SNPs per chromosome” above 0 in the setup recipe.',
  };
  const USE_NEEDS = {
    pheno: ['pheno', 'Selecting on phenotypes, but phenotypes are not simulated: add “set phenotyping noise” to the setup, or phenotype the population first.'],
    ebv: ['ebv', 'Selecting on EBVs, but no EBVs exist yet: use “predict EBVs” (Genomic prediction) on this population first.'],
  };

  BSR.validate = function (workspace) {
    const problems = [];
    const start = workspace.getTopBlocks(true).find((b) => b.type === 'sim_start' && b.isEnabled());
    if (!start) return problems;

    const have = new Set();
    const vars = new Set();
    let popMade = false;
    let opaque = false; // after free R code we can no longer reason about state

    const add = (block, level, msg) => { if (!opaque) problems.push({ id: block.id, level: level, msg: msg }); };

    function check(b) {
      const s = BSR.SPEC_BY_TYPE[b.type];
      if (b.type === 'variables_get') {
        const v = b.getField('VAR').getVariable();
        if (v && !vars.has(v.getId())) add(b, 'error', 'The variable “' + v.getName() + '” has no value yet at this point: set it earlier.');
        return;
      }
      if (b.type === 'variables_set') {
        const v = b.getField('VAR').getVariable();
        if (v) vars.add(v.getId());
        return;
      }
      if (b.type === 'controls_for') {
        const v = b.getField('VAR').getVariable();
        if (v) vars.add(v.getId());
        return;
      }
      if (!s) return;
      if (s.opaque) { opaque = true; return; }
      for (const [key, a] of Object.entries(s.args || {})) {
        if (a.kind === 'var' && a.reads) {
          const v = b.getField(key).getVariable();
          if (v && !vars.has(v.getId())) {
            add(b, 'error', 'The population \u201c' + v.getName() + '\u201d does not exist yet at this point: create it earlier (for example with the \u201cset up a crop population\u201d recipe).');
          }
        }
        if ((a.kind === 'pop' || a.kind === 'model') && !b.getInputTargetBlock(key)) {
          add(b, 'error', a.kind === 'pop'
            ? 'A population slot is empty: drag a population variable (Variables) into it.'
            : 'The model slot is empty: plug in the variable that holds a trained model (Genomic prediction).');
        }
      }
      for (const r of s.req || []) if (!have.has(r)) add(b, 'error', 'This block ' + NEED_MSG[r]);
      if (s.setup && popMade) {
        add(b, 'error', 'Setup steps must come before the first population is created (AlphaSimR refuses to change settings of a running simulation). Move this block up.');
      }
      if (b.type === 'restr_seg_sites' && (have.has('trait') || have.has('snp'))) {
        add(b, 'error', 'Reserve sites before adding traits or SNP chips: move this block above them.');
      }
      if (b.type === 'set_vare' && !have.has('trait')) return;
      if (s.selection && b.getField('USE')) {
        const need = USE_NEEDS[b.getFieldValue('USE')];
        if (need && !have.has(need[0])) add(b, need[0] === 'pheno' ? 'error' : 'error', need[1]);
        if (!have.has('trait')) add(b, 'error', 'This block ' + NEED_MSG.trait);
      }
      if (b.getField('SEX') && b.getFieldValue('SEX') !== 'B' && !have.has('sexes')) {
        add(b, 'error', 'Selecting by sex, but individuals have no sexes: add “individuals have separate sexes” to the setup.');
      }
      if (b.type === 'rand_cross2' && !have.has('sexes') && b.getFieldValue('IGNSEX') !== 'TRUE') {
        add(b, 'warning', 'Females × males crossing without sexes: tick “ignore sexes” (All arguments) or add sexes in the setup.');
      }
      if ((b.type === 'track_metrics' || b.type === 'record_stat') && !have.has('trait')) {
        add(b, 'warning', 'No trait is defined, so genetic metrics will be empty.');
      }
      if (s.check) s.check(b, (level, msg) => add(b, level, msg), have);
      if (b.type === 'simparam_new' && have.has('ffSP')) {
        add(b, 'warning', 'This replaces the trait settings loaded from the FounderForge run, so its traits are lost. Remove this block, or untick \u201cuse its trait settings\u201d on the founders block.');
      }
      const sets = typeof s.sets === 'function' ? s.sets(b) : s.sets || [];
      for (const x of sets) have.add(x);
      if (sets.indexOf('pop') >= 0) popMade = true;
      for (const [key, a] of Object.entries(s.args || {})) {
        if (a.kind === 'var' && a.writes && b.getField(key).getVariable()) vars.add(b.getField(key).getVariable().getId());
      }
    }

    // Execution order: a statement's value inputs run first, then the statement,
    // then its nested statements (loop bodies), then the next statement.
    function visitValue(b) {
      if (!b || !b.isEnabled()) return;
      for (const inp of b.inputList) {
        if (inp.type === Blockly.inputs.inputTypes.VALUE && inp.connection && inp.connection.targetBlock()) {
          visitValue(inp.connection.targetBlock());
        }
      }
      check(b);
    }
    function visitStatements(b) {
      for (; b; b = b.getNextBlock()) {
        if (!b.isEnabled()) continue;
        for (const inp of b.inputList) {
          if (inp.type === Blockly.inputs.inputTypes.VALUE && inp.connection && inp.connection.targetBlock()) {
            visitValue(inp.connection.targetBlock());
          }
        }
        check(b);
        for (const inp of b.inputList) {
          if (inp.type === Blockly.inputs.inputTypes.STATEMENT && inp.connection) visitStatements(inp.connection.targetBlock());
        }
      }
    }
    visitStatements(start);
    return problems;
  };

  // Show problems as warning icons on the blocks (rendered workspaces only).
  BSR.showProblems = function (workspace, problems) {
    const byId = {};
    problems.forEach((p) => { (byId[p.id] = byId[p.id] || []).push(p); });
    workspace.getAllBlocks(false).forEach((b) => {
      const ps = byId[b.id];
      const text = ps ? ps.map((p) => (p.level === 'error' ? '⚠ ' : '') + p.msg).join('\n\n') : null;
      if ((b.warningText || null) !== text) {
        b.setWarningText(text);
        b.warningText = text;
      }
    });
  };
})();
