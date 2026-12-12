/* Builds Blockly block types from BSR.SPEC (spec.js).
 * Main arguments are always visible; advanced arguments sit on their own rows and
 * are shown when "All arguments" is on or when they differ from AlphaSimR's default. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  BSR.advanced = BSR.advanced || false;

  // A folder path: the block shows the folder's name, clicking opens a folder dialog
  // (founderforge.js), and the full path can still be typed when no dialog is available.
  class FolderField extends Blockly.FieldTextInput {
    getText_() {
      const v = (this.getValue() || '').replace(/[\\/]+$/, '');
      return v ? v.split(/[\\/]/).pop() : 'choose a folder\u2026';
    }
    showEditor_(e) {
      const b = this.getSourceBlock();
      if (!this.typing && BSR.ff && b && !b.isInFlyout) { BSR.ff.pick(b); return; }
      this.typing = false;
      super.showEditor_(e);
    }
  }
  BSR.FolderField = FolderField;

  function makeField(a) {
    switch (a.kind) {
      case 'choice': return new Blockly.FieldDropdown(a.opts);
      case 'bool': return new Blockly.FieldCheckbox(a.def ? 'TRUE' : 'FALSE');
      case 'text': return new Blockly.FieldTextInput(a.def || '');
      case 'folder': return new FolderField(a.def || '');
      case 'numf': return new Blockly.FieldNumber(a.def, a.min, a.max, a.precision);
      case 'var': return new Blockly.FieldVariable(a.def);
      default: throw new Error('Unknown field kind ' + a.kind);
    }
  }

  // Add one main argument to the block, with the label text that precedes it.
  function addMain(block, key, a, label) {
    const check = { num: 'Number', pop: 'Pop', model: 'Model', any: null }[a.kind];
    if (a.kind === 'raw') {
      if (label) block.appendDummyInput().appendField(label);
      return;
    }
    if (check !== undefined) {
      const inp = block.appendValueInput(key);
      if (check) inp.setCheck(check);
      if (label) inp.appendField(label);
      return;
    }
    const inp = block.appendDummyInput(key + '_IN');
    if (label) inp.appendField(label);
    const f = makeField(a);
    if (a.kind === 'choice' && a.def) f.setValue(a.def);
    inp.appendField(f, key);
  }

  BSR.isDefault = function (block, key, a) {
    const v = block.getFieldValue(key);
    switch (a.kind) {
      case 'bool': return (v === 'TRUE') === !!a.def;
      case 'numf': return Number(v) === Number(a.def);
      case 'text': case 'folder': return (v || '') === (a.def || '');
      default: return v === a.def;
    }
  };

  BSR.updateAdvanced = function (block) {
    const s = BSR.SPEC_BY_TYPE[block.type];
    if (!s) return;
    // main arguments that only apply when another field has a given value
    for (const [key, a] of Object.entries(s.args || {})) {
      if (!a.showIf) continue;
      const inp = block.getInput(key + '_IN') || block.getInput(key);
      const show = block.getFieldValue(a.showIf[0]) === a.showIf[1];
      if (inp && inp.isVisible() !== show) {
        inp.setVisible(show);
        if (block.rendered && block.queueRender) block.queueRender();
      }
    }
    if (!s.adv) return;
    let any = false;
    for (const [key, a] of Object.entries(s.adv)) {
      const show = BSR.advanced || !BSR.isDefault(block, key, a);
      const inp = block.getInput('ADV_' + key);
      if (inp && inp.isVisible() !== show) inp.setVisible(show);
      any = any || show;
    }
    const brk = block.getInput('ADV_BREAK');
    if (brk && brk.isVisible() !== any) brk.setVisible(any);
    if (block.rendered && block.queueRender) block.queueRender();
  };

  BSR.refreshAdvanced = function (workspace) {
    workspace.getAllBlocks(false).forEach((b) => BSR.updateAdvanced(b));
  };

  function defineFromSpec(s) {
    Blockly.Blocks[s.type] = {
      init: function () {
        const re = /%([A-Z0-9_]+)/g;
        let last = 0;
        let m;
        while ((m = re.exec(s.msg))) {
          const label = s.msg.slice(last, m.index).trim();
          last = re.lastIndex;
          const a = s.args[m[1]];
          if (!a) throw new Error(s.type + ': no argument ' + m[1]);
          addMain(this, m[1], a, label);
        }
        const tail = s.msg.slice(last).trim();
        if (tail) this.appendDummyInput('TAIL').appendField(tail);
        // Raw arguments not mentioned in the message still need no input.
        if (s.adv) {
          this.appendEndRowInput('ADV_BREAK');
          for (const [key, a] of Object.entries(s.adv)) {
            const inp = this.appendEndRowInput('ADV_' + key);
            inp.appendField(' ' + a.label);
            const f = makeField(a);
            if (a.kind === 'choice' && a.def) f.setValue(a.def);
            inp.appendField(f, key);
          }
        }
        // recipes read like a short form: one setting per row
        this.setInputsInline(!s.rows);
        if (s.out !== undefined) {
          this.setOutput(true, s.out);
        } else {
          if (!s.hat) this.setPreviousStatement(true);
          this.setNextStatement(true);
        }
        if (s.hat) this.hat = 'cap';
        this.setColour(BSR.colours[s.cat]);
        this.setTooltip(s.help || '');
        BSR.updateAdvanced(this);
      },
      customContextMenu: s.recipe ? function (options) {
        options.unshift({ text: 'Unpack into blocks', enabled: !this.isInFlyout,
          callback: () => BSR.unpackRecipe(this) });
      } : undefined,
      onchange: function (e) {
        if (e.type === Blockly.Events.BLOCK_CHANGE && e.blockId === this.id) BSR.updateAdvanced(this);
      },
    };
  }

  BSR.SPEC.forEach(defineFromSpec);
})();
