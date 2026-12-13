// Loads Blockly + the blocksimr browser modules into Node (headless) for tests and
// build scripts. Requires `npm install` in tests/node (jsdom).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(www) {
  www = path.resolve(www || path.join(__dirname, '..', '..', 'inst', 'app', 'www'));
  const Blockly = require(path.join(www, 'blockly', 'blockly_compressed.js'));
  globalThis.Blockly = Blockly;
  const { JSDOM } = require('jsdom');
  const { window } = new JSDOM('');
  Blockly.utils.xml.injectDependencies({
    document: window.document, DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer,
  });
  require(path.join(www, 'blockly', 'blocks_compressed.js'));
  Blockly.setLocale(require(path.join(www, 'blockly', 'msg', 'en.js')));
  for (const f of ['spec.js', 'blocks.js', 'generator_r.js', 'recipes.js', 'validate.js', 'diagram.js']) {
    vm.runInThisContext(fs.readFileSync(path.join(www, 'js', f), 'utf8'), { filename: f });
  }
  const BSR = globalThis.BSR;
  BSR.HELPERS = fs.readFileSync(path.join(www, 'r', 'bsr_helpers.R'), 'utf8');
  return { Blockly, BSR, www };
}

module.exports = { load };
