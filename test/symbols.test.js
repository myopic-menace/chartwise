// Symbol reader tests on made-up charts (tools/make-symbol-charts.py draws them into test/symbol-charts)
const G = require('../assets/web/js/grid.js'), Y = require('../assets/web/js/symbols.js'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const DIR = path.join(__dirname, 'symbol-charts'), truth = JSON.parse(fs.readFileSync(path.join(DIR, 'truth.json')));
let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.log('  ✗ ' + msg); } }
function load(name) { const b = zlib.gunzipSync(fs.readFileSync(path.join(DIR, name + '.raw.gz'))); return { width: b.readUInt32LE(0), height: b.readUInt32LE(4), data: b.subarray(8) }; }
const SHAPE = { x: 'x', '>': 'gt', '<': 'lt', R: 'tr', L: 'tl', '-': 'dash', '=': 'eq', '/': 'slash', '\\': 'back' };
const read = {};
for (const name of ['yoke', 'yoke-open', 'yoke-font', 'yoke-small', 'yoke-photo', 'numbers']) {
  const img = load(name), t = truth[name].rows, t0 = Date.now(), byColour = G.analyze(img);
  ok(byColour, name + ': grid found'); if (!byColour) continue;
  const r = Y.read(img, byColour.grid), g = r.grid;
  ok(g.cols === t[0].length && g.rows === t.length, `${name}: grid ${t[0].length}x${t.length} (got ${g.cols}x${g.rows})`); read[name] = { img, g, r };
  ok(Y.looksSymbolic(r), name + ': recognised as a symbol chart');
  // every kind found stands for exactly one printed symbol, and every printed symbol has a kind
  const want = t.join('').split('').map(k => k === '.' && !truth[name].open ? ' ' : k), votes = {};
  want.forEach((k, i) => { const v = votes[r.cells[i]] = votes[r.cells[i]] || {}; v[k] = (v[k] || 0) + 1; });
  const means = {}; Object.keys(votes).forEach(p => means[p] = Object.keys(votes[p]).sort((a, b) => votes[p][b] - votes[p][a])[0]);
  const wrong = want.filter((k, i) => means[r.cells[i]] !== k).length, kinds = new Set(want);
  ok(wrong === 0, `${name}: ${wrong} of ${want.length} squares misread`);
  ok(r.palette.length === kinds.size, `${name}: ${kinds.size} kinds (got ${r.palette.length})`);
  r.palette.forEach((p, i) => { const k = means[i]; if (SHAPE[k]) ok(p.sym.g === SHAPE[k], `${name}: "${k}" drawn as ${SHAPE[k]} (got ${p.sym.g})`); ok(p.name === '', 'no meaning is guessed'); });
  console.log('  ' + name.padEnd(12) + (Date.now() - t0 + ' ms').padEnd(9) + r.palette.map(p => (p.sym.blank ? (p.sym.out ? 'outside' : 'plain') : p.sym.g || '?') + '×' + p.count).join(' '));
}
// moving an edge keeps the kinds and reads the same squares
if (read.yoke) {
  const { img, g, r } = read.yoke, before = r.cells.slice();
  const a = Y.assign(img, Object.assign({}, g, { rows: g.rows - 1, y0: g.y0 + g.ch }), r.palette);
  const same = a.cells.filter((k, i) => k === before[i + g.cols]).length;
  ok(same === a.cells.length, `re-read after a nudge: ${same}/${a.cells.length} the same`);
}
// the key: ten boxes, their words, and each meaning on the right symbol, across different print sizes
for (const name of ['key', 'key-bare']) {
  const img = load(name), boxes = name === 'key' ? Y.findBoxes(img, 60) : Y.findMarks(img, { x: 60, y: 70, w: 700, h: 500 });
  Y.wordsBeside(boxes, truth[name].items);
  const useful = boxes.filter(b => b.text);
  ok(useful.length === (name === 'key' ? 10 : 9), `${name}: entries found (${useful.length})`);
  for (const chart of ['yoke', 'yoke-font', 'yoke-small', 'yoke-photo']) {
    if (!read[chart]) continue;
    const pal = read[chart].r.palette, m = Y.match(pal, useful), got = {};
    m.forEach(x => got[pal[x.pal].sym.blank ? ' ' : pal[x.pal].sym.g] = Y.meaning(useful[x.box].text));
    const WANT = { x: ['Pattern color', 'Knit'], gt: ['Main color', 'm1-R'], tr: ['Pattern color', 'm1-R'], lt: ['Main color', 'm1-L'], tl: ['Pattern color', 'm1-L'], dash: ['Main color', 'Cast on 1 st with backwards loop method'], eq: ['Pattern color', 'Cast on 1 st with backwards loop method'], slash: ['Main color', 'knit2 together'], back: ['Main color', 'SSK'] };
    if (name === 'key') WANT[' '] = ['Main color', 'Knit'];
    Object.keys(WANT).forEach(k => ok(got[k] && got[k].yarn === WANT[k][0] && got[k].name === WANT[k][1], `${name} → ${chart}: ${k} = ${JSON.stringify(got[k])}`));
  }
}
// words from other keys
const M = (s, yarn, name) => { const r = Y.meaning(s); ok(r.yarn === yarn && r.name === name, `"${s}" → ${JSON.stringify(r)}`); };
M('Knit', '', 'Knit'); M('MC: k2tog.', 'MC', 'k2tog'); M('Bundfarve: ret', 'Bundfarve', 'ret'); M('Color A - knit', 'Color A', 'knit'); M('= purl', '', 'purl'); M('Right side: knit. Wrong side: purl.', '', 'Right side: knit. Wrong side: purl');
ok(Y.meaning('No stitch').noStitch && !Y.meaning('Knit 1 stitch').noStitch, 'no stitch is recognised');
// a colour chart stays a colour chart
(function () {
  const C = 30, R = 24, S = 14, W = C * S, H = R * S, d = new Uint8ClampedArray(W * H * 4).fill(255), pal = [[245, 240, 230], [40, 60, 120], [180, 50, 60]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = Math.floor(x / S), r = Math.floor(y / S), k = (c * r + (c >> 1)) % 3, line = x % S === 0 || y % S === 0, i = (y * W + x) * 4; for (let t = 0; t < 3; t++) d[i + t] = line ? 90 : pal[k][t]; }
  const img = { width: W, height: H, data: d }, g = G.analyze(img); ok(g && !Y.looksSymbolic(Y.analyze(img, g.grid)), 'plain colour chart is not read as symbols');
})();
// names, yarns and the empty sides
(function () {
  const e = (sym, name) => ({ hex: '#ffffff', srcs: ['#ffffff'], name: name || '', yarn: '', count: 1, noStitch: false, sym }), x = { t: [Y.pack(Y.shapeInk('x'))], g: 'x' }, gt = { t: [Y.pack(Y.shapeInk('gt'))], g: 'gt' };
  const p = [e({ blank: true }), e(x), e(gt, 'mine')];
  ok(Y.fill(p, [{ pal: 0, yarn: 'MC', name: 'knit' }, { pal: 1, yarn: 'CC', name: 'knit' }, { pal: 2, yarn: 'CC', name: 'm1' }]) === 2, 'only empty names are filled');
  ok(p[2].name === 'mine' && p[0].hex === '#ffffff' && p[1].hex !== '#ffffff', 'her own name stays, the second yarn gets its own colour');
  const q = [e(gt), e(x), e({ blank: true })]; Y.fill(q, Y.carry(q, p)); ok(q.map(o => o.name).join() === 'mine,knit,knit' && q[1].hex !== q[2].hex, 'names carry over to another chart by shape');
  const g = ['x...x...x', '.x.....x.', '.........', '...x.x...'], cells = g.join('').split('').map(k => k === 'x' ? 1 : 0), s = Y.sides(cells, 9, 4, p);
  ok(s.length === 8 && s.every(i => cells[i] === 0) && !s.includes(20), 'empty squares at the sides, not the ones inside', s);
})();
console.log(`symbols: ${n - fails}/${n} passed`);
if (fails) process.exit(1);
