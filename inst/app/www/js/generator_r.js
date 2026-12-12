/* Blockly -> R (AlphaSimR) code generator, driven by BSR.SPEC.
 * Plain script: expects global `Blockly` and `BSR` (spec.js, blocks.js). */
(function () {
  'use strict';
  const BSR = (globalThis.BSR = globalThis.BSR || {});
  const R = new Blockly.CodeGenerator('R');
  BSR.R = R;

  R.ORDER_ATOMIC = 0;
  R.ORDER_FUNCTION_CALL = 1;
  R.ORDER_EXPONENT = 2;
  R.ORDER_UNARY = 3;
  R.ORDER_MULTIPLICATIVE = 5;
  R.ORDER_ADDITIVE = 6;
  R.ORDER_RELATIONAL = 8;
  R.ORDER_NOT = 9;
  R.ORDER_AND = 10;
  R.ORDER_OR = 11;
  R.ORDER_NONE = 99;
  R.INDENT = '  ';

  R.addReservedWords(
    'if,else,repeat,while,function,for,next,break,TRUE,FALSE,NULL,Inf,NaN,NA,NA_integer_,NA_real_,' +
    'NA_character_,in,SP,founderPop,founderforge_run,c,t,T,F,library,print,seq,seq_len,set.seed,mean,var,sum'
  );

  R.init = function (workspace) {
    Object.getPrototypeOf(this).init.call(this, workspace);
    if (!this.nameDB_) this.nameDB_ = new Blockly.Names(this.RESERVED_WORDS_);
    else this.nameDB_.reset();
    this.nameDB_.setVariableMap(workspace.getVariableMap());
    this.nameDB_.populateVariables(workspace);
    this.isInitialized = true;
  };

  // R names may not start with "_" or "." followed by a digit.
  R.varName = function (id) {
    let n = this.nameDB_.getName(id, Blockly.Names.NameType.VARIABLE);
    if (/^[_.]/.test(n)) n = 'v' + n;
    return n;
  };

  R.quote_ = function (s) {
    return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
  };

  // Follow the statement chain; in trace mode mark each statement with its block id
  // so a runtime error can be pointed at the block that caused it.
  R.trace = false;
  R.scrub_ = function (block, code, thisOnly) {
    const next = block.nextConnection && block.nextConnection.targetBlock();
    const nextCode = thisOnly ? '' : this.blockToCode(next);
    if (this.trace && !block.outputConnection && code) code = '.bsr_at(' + this.quote_(block.id) + ')\n' + code;
    return code + nextCode;
  };

  const POP_MISSING = 'stop("A population slot is empty")';
  const val = (block, key, fallback, order) =>
    R.valueToCode(block, key, order === undefined ? R.ORDER_NONE : order) || fallback;

  // R text for one spec argument.
  function argValue(block, key, a) {
    switch (a.kind) {
      case 'num': return val(block, key, String(a.def));
      case 'pop': return val(block, key, POP_MISSING);
      case 'model': return val(block, key, 'stop("The model slot is empty")');
      case 'any': return val(block, key, 'NULL');
      case 'raw': return a.value;
      case 'bool': return block.getFieldValue(key) === 'TRUE' ? 'TRUE' : 'FALSE';
      case 'numf': return String(Number(block.getFieldValue(key)));
      case 'choice': return a.raw ? block.getFieldValue(key) : R.quote_(block.getFieldValue(key));
      case 'text': return R.quote_(block.getFieldValue(key));
      default: throw new Error('Unknown kind ' + a.kind);
    }
  }
  const argCode = (block, key, a) => (a.pos || !a.r ? '' : a.r + ' = ') + argValue(block, key, a);

  BSR.callCode = function (block, s) {
    const parts = [];
    const main = Object.entries(s.args || {});
    // positional arguments (the population etc.) first, as in AlphaSimR's own docs
    for (const [key, a] of main) if (a.pos) parts.push(argCode(block, key, a));
    for (const [key, a] of main) if (!a.pos) parts.push(argCode(block, key, a));
    for (const [key, a] of Object.entries(s.adv || {})) {
      if (!BSR.isDefault(block, key, a)) parts.push(argCode(block, key, a));
    }
    return s.call + '(' + parts.join(', ') + ')';
  };

  // Generic generators for every spec block with a `call`.
  BSR.SPEC.forEach((s) => {
    if (!s.call) return;
    R.forBlock[s.type] = function (block) {
      const code = BSR.callCode(block, s);
      if (s.out !== undefined) return [code, R.ORDER_FUNCTION_CALL];
      return (s.assign ? s.assign + ' <- ' : '') + code + '\n';
    };
  });

  const F = R.forBlock;
  const f = (block, name) => block.getFieldValue(name);

  // ---- Custom spec blocks ----------------------------------------------------------
  // No seed unless "same results every run" is ticked: then each run is a new replicate.
  F.sim_start = (b) => (f(b, 'REPRO') === 'TRUE'
    ? 'set.seed(' + Math.round(Number(f(b, 'SEED')) || 0) + ')\n'
    : '# no seed: every run uses new random numbers\n');

  // Multi-threaded AlphaSimR is not reproducible under set.seed(), so the start
  // block's "reproducible" option pins it to one thread.
  const isRepro = (b) => {
    const root = b.getRootBlock();
    // blocks generated inside a recipe live in a temporary workspace: use the
    // program's start block, remembered by BSR.generate
    return root && root.type === 'sim_start' ? f(root, 'REPRO') === 'TRUE' : !!R.repro_;
  };
  const ONE_THREAD = 'SP$nThreads <- 1L  # one thread, so the same seed gives the same results\n';
  F.simparam_new = (b) => 'SP <- SimParam$new(founderPop)\n' + (isRepro(b) ? ONE_THREAD : '');

  // A founder population (and optionally SP) saved by FounderForge.
  F.founders_founderforge = (b) => {
    const d = BSR.ffInfo(b);
    const folder = f(b, 'FOLDER') || '';
    const run = (d && d.ok && d.path === folder ? d.run : folder).replace(/\\/g, '/');
    let code = '# founder population prepared with FounderForge\n' +
      'founderforge_run <- ' + R.quote_(run) + '\n' +
      'founderPop <- readRDS(file.path(founderforge_run, "founder_population", "founder_pop.rds"))\n';
    if (f(b, 'USESP') === 'TRUE' && !(d && d.ok && d.path === folder && !d.hasSP)) {
      code += 'SP <- readRDS(file.path(founderforge_run, "founder_population", "sim_param.rds"))  # traits from FounderForge\n' +
        (isRepro(b) ? ONE_THREAD : '');
    }
    return code;
  };

  F.set_vare = (b) => 'SP$setVarE(' + f(b, 'MODE') + ' = ' + val(b, 'VALUE', '0.5') + ')\n';

  // Series name for plots: the variable name when a variable is plugged in.
  function seriesName(b) {
    const p = b.getInputTargetBlock('POP');
    if (p && p.type === 'variables_get') return R.varName(f(p, 'VAR'));
    return p ? p.type.replace(/_/g, ' ') : 'pop';
  }
  F.track_metrics = (b) => '.bsr_track(' + val(b, 'POP', POP_MISSING) + ', ' + R.quote_(seriesName(b)) + ')\n';
  F.record_stat = (b) => '.bsr_record(' + R.quote_(f(b, 'STAT')) + ', ' + val(b, 'POP', POP_MISSING) + ', ' +
    R.quote_(seriesName(b)) + ')\n';
  F.measure_stat = (b) => [f(b, 'STAT') + '(' + val(b, 'POP', POP_MISSING) + ')', R.ORDER_FUNCTION_CALL];
  F.print_value = (b) => 'print(' + val(b, 'VALUE', 'NULL') + ')\n';
  F.r_code = (b) => (f(b, 'CODE') || '') + '\n';
  F.r_expr = (b) => ['(' + (f(b, 'CODE') || 'NULL') + ')', R.ORDER_ATOMIC];

  // ---- Built-in Blockly blocks -------------------------------------------------------
  F.math_number = (b) => {
    const n = Number(f(b, 'NUM'));
    return [String(n), n < 0 ? R.ORDER_UNARY : R.ORDER_ATOMIC];
  };
  F.text = (b) => [R.quote_(f(b, 'TEXT')), R.ORDER_ATOMIC];
  F.logic_boolean = (b) => [f(b, 'BOOL') === 'TRUE' ? 'TRUE' : 'FALSE', R.ORDER_ATOMIC];
  F.math_arithmetic = (b) => {
    const ops = {
      ADD: [' + ', R.ORDER_ADDITIVE], MINUS: [' - ', R.ORDER_ADDITIVE],
      MULTIPLY: [' * ', R.ORDER_MULTIPLICATIVE], DIVIDE: [' / ', R.ORDER_MULTIPLICATIVE],
      POWER: [' ^ ', R.ORDER_EXPONENT],
    };
    const [op, order] = ops[f(b, 'OP')];
    return [val(b, 'A', '0', order) + op + val(b, 'B', '0', order), order];
  };
  F.logic_compare = (b) => {
    const ops = { EQ: ' == ', NEQ: ' != ', LT: ' < ', LTE: ' <= ', GT: ' > ', GTE: ' >= ' };
    const o = R.ORDER_RELATIONAL;
    return [val(b, 'A', '0', o) + ops[f(b, 'OP')] + val(b, 'B', '0', o), o];
  };
  F.variables_get = (b) => [R.varName(f(b, 'VAR')), R.ORDER_ATOMIC];
  F.variables_set = (b) => R.varName(f(b, 'VAR')) + ' <- ' + val(b, 'VALUE', 'NULL') + '\n';
  F.math_change = (b) => {
    const n = R.varName(f(b, 'VAR'));
    return n + ' <- ' + n + ' + ' + val(b, 'DELTA', '1', R.ORDER_ADDITIVE) + '\n';
  };
  F.controls_repeat_ext = (b) => {
    const loopVar = R.nameDB_.getDistinctName('cycle', Blockly.Names.NameType.VARIABLE);
    return 'for (' + loopVar + ' in seq_len(' + val(b, 'TIMES', '0') + ')) {\n' + R.statementToCode(b, 'DO') + '}\n';
  };
  F.controls_for = (b) => {
    const n = R.varName(f(b, 'VAR'));
    return 'for (' + n + ' in seq(' + val(b, 'FROM', '1') + ', ' + val(b, 'TO', '10') + ', by = ' + val(b, 'BY', '1') +
      ')) {\n' + R.statementToCode(b, 'DO') + '}\n';
  };
  F.controls_if = (b) => {
    let n = 0;
    let code = '';
    do {
      code += (n === 0 ? 'if (' : ' else if (') + val(b, 'IF' + n, 'FALSE') + ') {\n' + R.statementToCode(b, 'DO' + n) + '}';
      n++;
    } while (b.getInput('IF' + n));
    if (b.getInput('ELSE')) code += ' else {\n' + R.statementToCode(b, 'ELSE') + '}';
    return code + '\n';
  };

  // ---- Whole program -------------------------------------------------------------------
  // BSR.HELPERS (text of r/bsr_helpers.R) is loaded by bridge.js or the Node test.
  BSR.DEFAULT_TRACKED = BSR.METRICS.filter((m) => m.def).map((m) => m.id);

  /**
   * Generate R for a workspace.
   *   full:    include the helper functions (Run / Export); otherwise a short note
   *   trace:   add .bsr_at("<block id>") markers (Run only, for error-to-block mapping)
   *   tracked: metric ids for "track metrics" blocks
   * Returns {code, warnings, nStart}.
   */
  BSR.generate = function (workspace, opts) {
    opts = opts || {};
    const warnings = [];
    R.init(workspace);
    R.trace = !!opts.trace;
    let body;
    let starts;
    try {
      starts = workspace.getTopBlocks(true).filter((blk) => blk.type === 'sim_start' && blk.isEnabled());
      if (!starts.length) {
        body = '# Add a "when Run is clicked" block (Start category) and attach blocks below it.\n';
        warnings.push('no-start');
      } else {
        if (starts.length > 1) warnings.push('multiple-start');
        R.repro_ = starts[0].getFieldValue('REPRO') === 'TRUE';
        body = R.blockToCode(starts[0]);
      }
    } finally {
      R.trace = false;
    }
    const usesHelpers = /\.bsr_(record|track)\(/.test(body);
    const tracked = (opts.tracked && opts.tracked.length ? opts.tracked : BSR.DEFAULT_TRACKED);
    let pre = '';
    if (usesHelpers) {
      if (opts.full) {
        pre = (BSR.HELPERS || '# (helpers not loaded)\n') + '\n';
      } else {
        pre = '# (helper functions for the track/record blocks are added on Run and Export)\n';
      }
      if (/\.bsr_track\(/.test(body)) {
        pre += '.bsr_tracked <- c(' + tracked.map((m) => R.quote_(m)).join(', ') + ')  # metrics for "track metrics"\n';
      }
      pre += '\n';
    }
    if (opts.trace) pre += '.bsr_at <- function(id) assign(".bsr_block", id, envir = globalenv())\n\n';
    const head = '# Generated by blocksimr\nlibrary(AlphaSimR)\n\n';
    return { code: head + pre + body, warnings: warnings, nStart: starts ? starts.length : 0 };
  };
})();
