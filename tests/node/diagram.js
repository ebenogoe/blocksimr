// Scheme diagrams: build the model, layout and SVG for each template (and test
// fixtures), write the SVGs, and print a JSON summary per file.
// Usage: node tests/node/diagram.js <www dir> <out dir> [extra .bsim files...]
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./bsr_node.js');

const { Blockly, BSR, www } = load(process.argv[2]);
const out = path.resolve(process.argv[3] || path.join(__dirname, 'out'));
fs.mkdirSync(out, { recursive: true });
const { JSDOM } = require('jsdom');
const parser = new (new JSDOM('')).window.DOMParser();

const tplDir = path.join(www, 'templates');
const files = fs.readdirSync(tplDir).filter((x) => x.endsWith('.bsim')).map((x) => path.join(tplDir, x))
  .concat(process.argv.slice(4).map((x) => path.resolve(x)));

const report = [];
for (const file of files) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(doc.workspace, ws);
  const M = BSR.schemeModel(ws);
  const rep = { file: path.basename(file), empty: M.empty };
  if (!M.empty) {
    const L = BSR.schemeLayout(M);
    const svg = BSR.schemeSvg(M, L, { forExport: true });
    const target = path.join(out, path.basename(file).replace(/\.bsim$/, '.svg'));
    fs.writeFileSync(target, svg);
    const xml = parser.parseFromString(svg, 'image/svg+xml');
    // boxes that overlap each other would make the figure unreadable
    const boxes = M.nodes.map((n) => L.items[n.id]);
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]; const b = boxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps++;
    }
    Object.assign(rep, {
      svg: target,
      wellFormed: !xml.getElementsByTagName('parsererror').length,
      width: L.width, height: L.height, overlaps: overlaps,
      pops: M.nodes.filter((n) => n.kind !== 'op').map((n) => ({ kind: n.kind, names: n.names, size: n.size == null ? null : n.size, tracked: !!n.tracked, frames: n.frames.length })),
      steps: M.nodes.filter((n) => n.kind === 'op').map((n) => n.lines.join(' / ')),
      frames: M.frames.map((f) => f.label),
      feedback: M.edges.filter((e) => e.kind === 'feedback').length,
      settings: M.settings.map((s) => s.text),
      blocksExist: M.nodes.every((n) => !n.block || !!ws.getBlockById(n.block)),
    });
  }
  report.push(rep);
  ws.dispose();
}
console.log(JSON.stringify(report));
