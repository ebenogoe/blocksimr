// Prints the block spec's AlphaSimR calls and argument names as JSON, for
// tests/testthat/test-spec.R. Usage: node tests/node/spec_json.js [www]
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const www = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'inst', 'app', 'www'));
vm.runInThisContext(fs.readFileSync(path.join(www, 'js', 'spec.js'), 'utf8'), { filename: 'spec.js' });
const out = globalThis.BSR.SPEC.filter((s) => s.call).map((s) => ({
  type: s.type,
  call: s.call,
  args: Object.values(Object.assign({}, s.args, s.adv || {})).filter((a) => a.r).map((a) => a.r),
}));
console.log(JSON.stringify(out));
