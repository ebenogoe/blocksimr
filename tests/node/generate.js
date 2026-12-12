// Headless code generation: load each template (and test fixture) into a Blockly
// workspace, run the static checks, and write the generated R script.
// Usage: node tests/node/generate.js <www dir> <out dir> [extra .bsim files...]
// Prints a JSON report: [{file, out, warnings, problems, blocks}]
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./bsr_node.js');

const { Blockly, BSR, www } = load(process.argv[2]);
const out = path.resolve(process.argv[3] || path.join(__dirname, 'out'));
fs.mkdirSync(out, { recursive: true });

const tplDir = path.join(www, 'templates');
const files = fs.readdirSync(tplDir).filter((x) => x.endsWith('.bsim')).map((x) => path.join(tplDir, x))
  .concat(process.argv.slice(4).map((x) => path.resolve(x)));

const report = [];
for (const file of files) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(doc.workspace, ws);
  const tracked = doc.settings && doc.settings.metrics;
  const res = BSR.generate(ws, { full: true, tracked: tracked });
  const problems = BSR.validate(ws);
  const target = path.join(out, path.basename(file).replace(/\.bsim$/, '.R'));
  fs.writeFileSync(target, res.code);
  report.push({ file: path.basename(file), out: target, warnings: res.warnings, problems: problems,
    blocks: ws.getAllBlocks(false).length });
  ws.dispose();
}
console.log(JSON.stringify(report));
