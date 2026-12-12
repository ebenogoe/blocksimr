/* Properties pane: what the selected block does, the AlphaSimR function it calls,
 * AlphaSimR's own help for each argument (from the package's Rd files), any
 * problems found, and the R code the block writes. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;
  BSR.docs = null; // filled by bridge.js from docs/alphasimr-docs.json

  const BUILTIN_HELP = {
    controls_repeat_ext: ['repeat', 'Runs the blocks inside it the given number of times, for example once per breeding cycle.'],
    controls_for: ['count with', 'Runs the blocks inside it once for each number in the range, with the variable holding the current number.'],
    controls_if: ['if', 'Runs the blocks inside only when the condition is true.'],
    variables_set: ['set variable', 'Stores a value (usually a population) under a name, so later blocks can use it.'],
    variables_get: ['variable', 'The value stored under this name.'],
    math_change: ['change variable', 'Adds a number to a numeric variable.'],
    math_number: ['number', 'A number.'],
    math_arithmetic: ['arithmetic', 'Adds, subtracts, multiplies, divides or raises to a power.'],
    logic_compare: ['compare', 'Compares two values.'],
    logic_boolean: ['true / false', 'A logical value.'],
    text: ['text', 'A piece of text.'],
  };

  function docFor(s) {
    if (!s || !s.doc || !BSR.docs) return null;
    return BSR.docs[s.doc] || null;
  }

  function fieldDisplay(block, key, a) {
    if (a.kind === 'bool') return block.getFieldValue(key) === 'TRUE' ? 'yes' : 'no';
    if (a.kind === 'choice') {
      const f = block.getField(key);
      return f ? f.getText() : '';
    }
    if (a.kind === 'num' || a.kind === 'pop' || a.kind === 'model' || a.kind === 'any') {
      const t = block.getInputTargetBlock(key);
      if (!t) return a.kind === 'num' ? String(a.def) + ' (empty)' : '(empty)';
      if (t.type === 'math_number') return t.getFieldValue('NUM');
      if (t.type === 'variables_get') return t.getField('VAR').getText();
      return '‹' + t.type.replace(/_/g, ' ') + '›';
    }
    if (a.kind === 'raw') return a.value;
    if (a.kind === 'var') return block.getField(key).getText();
    return block.getFieldValue(key);
  }

  BSR.showProperties = function (block, problems) {
    const box = document.getElementById('bsr-props');
    if (!block || block.isDeadOrDying && block.isDeadOrDying()) {
      box.innerHTML = '<p class="bsr-muted">Select a block to see what it does, AlphaSimR’s help for its arguments, and the R code it writes.</p>' +
        (problems && problems.length ? '<p>' + problems.length + ' problem' + (problems.length > 1 ? 's' : '') +
          ' found: blocks with a problem show a warning icon. Click <b>' + esc(document.getElementById('bsr-problems').textContent) +
          '</b> in the top bar to go to the next one.</p>' : '');
      return;
    }
    const s = BSR.SPEC_BY_TYPE[block.type];
    const d = docFor(s);
    const builtin = BUILTIN_HELP[block.type];
    let html = '';

    const title = d ? d.title : builtin ? builtin[0]
      : s && s.recipe ? 'Recipe: ' + s.title
      : s && s.title ? s.title
      : block.type === 'sim_start' ? 'When Run is clicked' : block.type.replace(/_/g, ' ');
    html += '<div class="bsr-prop-title">' + esc(title) + '</div>';
    const fn = s && s.call ? s.call + '()' : s && s.doc ? s.doc + '()' : null;
    if (fn) html += '<div class="bsr-prop-fn"><code>' + esc(fn.replace(/^SP\$/, 'SP$')) + '</code></div>';
    const help = s ? s.help : builtin ? builtin[1] : '';
    if (help) html += '<p>' + esc(help) + '</p>';
    if (s && s.panel) html += s.panel(block);
    if (s && s.recipe) {
      html += '<div class="bsr-recipe-box"><button type="button" class="bsr-btn bsr-outline" data-unpack="1">Unpack into blocks</button>' +
        '<span class="bsr-muted bsr-small">This is a recipe: it stands for several ordinary blocks. Unpack replaces it with them, ' +
        'so you can see and change every step (Ctrl+Z puts the recipe back).</span></div>';
    }

    (problems || []).filter((p) => p.id === block.id).forEach((p) => {
      html += '<div class="bsr-alert ' + (p.level === 'error' ? 'error' : 'warn') + '">' + esc(p.msg) + '</div>';
    });
    if (block.bsrRuntimeError) html += '<div class="bsr-alert error"><b>Error when this block ran:</b> ' + esc(block.bsrRuntimeError) + '</div>';

    // Arguments: value in the block + AlphaSimR's description
    if (s) {
      const entries = Object.entries(s.args || {}).filter(([, a]) => a.r && a.kind !== 'raw')
        .map(([k, a]) => [k, a, false])
        .concat(Object.entries(s.adv || {}).map(([k, a]) => [k, a, true]));
      if (entries.length) {
        html += '<table class="bsr-args"><thead><tr><th>Argument</th><th>Value</th><th>AlphaSimR help</th></tr></thead><tbody>';
        entries.forEach(([key, a, adv]) => {
          const argDoc = d && d.args ? d.args[a.r] : '';
          const hidden = adv && !BSR.isDefault(block, key, a) ? '' : adv ? ' <span class="bsr-tag">default</span>' : '';
          html += '<tr' + (adv ? ' class="adv"' : '') + '><td><code>' + esc(a.r) + '</code>' +
            (adv ? '<div class="bsr-tag">advanced</div>' : '') + '</td><td>' + esc(fieldDisplay(block, key, a)) + hidden +
            '</td><td>' + esc(argDoc || '') + '</td></tr>';
        });
        html += '</tbody></table>';
        if (s.adv && !BSR.advanced) html += '<p class="bsr-muted bsr-small">Advanced arguments are edited on the block when <b>All arguments</b> is ticked in the top bar.</p>';
      }
    }

    // Generated R for this block alone
    try {
      BSR.generate(BSR.workspace, { tracked: BSR.settings.metrics }); // sets program-wide state
      BSR.R.init(BSR.workspace); // fresh names, so the loop variable reads "cycle", not "cycle2"
      let code = BSR.R.blockToCode(block, true);
      if (Array.isArray(code)) code = code[0];
      html += '<div class="bsr-subhead">R code from this block</div><pre class="bsr-code bsr-snippet">' +
        esc((code || '').trim() || '(nothing)') + '</pre>';
    } catch (e) { /* incomplete block */ }

    if (d && d.description) {
      html += '<details class="bsr-details"><summary>AlphaSimR reference: ' + esc(d.title) + '</summary><p>' +
        esc(d.description) + '</p><p class="bsr-muted bsr-small">From the AlphaSimR ' + esc(BSR.docsVersion || '') +
        ' help page <code>' + esc((d.rd || '').replace(/\.Rd$/, '')) + '</code>.</p></details>';
    }
    box.innerHTML = html;
    if (s && s.wirePanel) s.wirePanel(box, block);
    const up = box.querySelector('[data-unpack]');
    if (up) up.addEventListener('click', () => BSR.unpackRecipe(block));
  };
})();
