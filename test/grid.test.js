// Grid detector tests against the Kitten Catch chart images (fixtures/*.raw: 8-byte w/h header + RGBA)
const G = require('../assets/web/js/grid.js'), fs = require('fs'), path = require('path');
const FX = path.join(__dirname, 'fixtures');
let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.log('  ✗ ' + msg); } }
function load(name) { const b = fs.readFileSync(path.join(FX, name + '.raw')); return { width: b.readUInt32LE(0), height: b.readUInt32LE(4), data: b.subarray(8) }; }
function sig(r) { const g = r.grid; return `${g.cols}x${g.rows} cw ${g.cw.toFixed(2)} ch ${g.ch.toFixed(2)} @${g.x0.toFixed(1)},${g.y0.toFixed(1)} conf ${g.confidence.toFixed(2)} | ` + r.palette.map(p => p.name + '×' + p.count + (p.noStitch ? '(no st)' : '')).join(' '); }

const cases = [
  ['img-003', 25, 25, 'Thumb chart A'],
  ['img-004', 40, 30, 'Thumb chart B right'],
  ['img-005', 40, 31, 'Thumb chart B left'],
  ['img-006', 80, 80, 'Main chart'],
  ['half6', 80, 80, 'Main chart at half size'],
  ['s75', 80, 80, 'Main chart at 75%'],
];
for (const [f, cols, rows, label] of cases) {
  if (!fs.existsSync(path.join(FX, f + '.raw'))) { console.log('  (skip ' + f + ')'); continue; }
  const r = G.analyze(load(f));
  ok(r, label + ': detected');
  if (!r) continue;
  console.log('  ' + label.padEnd(24) + sig(r));
  ok(r.grid.cols === cols && r.grid.rows === rows, `${label}: ${cols}x${rows} (got ${r.grid.cols}x${r.grid.rows})`);
  ok(r.palette.length >= 3 && r.palette.slice(3).every(p => p.count < 0.001 * r.cells.length), label + ': 3 main colours (stray specks allowed)');
  ok(r.palette.filter(p => p.noStitch).length === 1 && /gray/i.test(r.palette.find(p => p.noStitch).name), label + ': gray marked no stitch');
}

// page rendered at 400 dpi (turned upright) and a loose box around the main chart (the "rough box" fallback)
if (fs.existsSync(path.join(FX, 'page7.raw'))) {
  const p = load('page7');
  const loose = G.analyze(p, { x: p.width * 0.08, y: p.height * 0.10, w: p.width * 0.74, h: p.height * 0.78 });
  ok(loose && loose.grid.cols === 80 && loose.grid.rows === 80, 'page 7 loose box → 80x80 ' + (loose ? sig(loose) : 'null'));
}

// photos and drawings are not charts
for (const f of ['img-001', 'img-002', 'img-008']) {
  if (!fs.existsSync(path.join(FX, f + '.raw'))) continue;
  const r = G.analyze(load(f));
  ok(!r || r.grid.confidence < 0.5 || r.grid.cols * r.grid.rows < 40, f + ' is not a chart');
}

// gridless synthetic chart: colour blocks only, no grid lines, white margin
(function () {
  const C = 40, R = 30, S = 12, M = 30, W = C * S + 2 * M, H = R * S + 2 * M, d = new Uint8ClampedArray(W * H * 4).fill(255);
  const pal = [[250, 250, 250], [180, 40, 60], [30, 60, 120]];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cells = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { let k = (Math.floor(c / 3) + Math.floor(r / 4)) % 3; if (rnd() < 0.3) k = Math.floor(rnd() * 3); if (c === 0 || c === C - 1 || r === 0 || r === R - 1) k = 1 + ((r + c) % 2); cells.push(k); }
  for (let y = 0; y < R * S; y++) for (let x = 0; x < C * S; x++) { const k = cells[Math.floor(y / S) * C + Math.floor(x / S)], i = ((y + M) * W + x + M) * 4; d[i] = pal[k][0]; d[i + 1] = pal[k][1]; d[i + 2] = pal[k][2]; }
  const r = G.analyze({ width: W, height: H, data: d });
  ok(r && r.grid.cols === C && r.grid.rows === R && Math.abs(r.grid.x0 - M) < 2 && Math.abs(r.grid.cw - S) < 0.2, 'gridless 40x30 ' + (r ? sig(r) : 'null'));
  if (r && r.grid.cols === C && r.grid.rows === R) {
    // every cell's colour index maps back to the original colour
    const map = {}; let wrong = 0;
    r.cells.forEach((k, i) => { if (map[k] === undefined) map[k] = cells[i]; else if (map[k] !== cells[i]) wrong++; });
    ok(wrong === 0, 'gridless cells read back exactly (' + wrong + ' wrong)');
  }
})();

// re-reading an adjusted grid keeps the chosen colours (names, recolours, merges)
if (fs.existsSync(path.join(FX, 'img-004.raw'))) {
  const img = load('img-004'), r = G.analyze(img);
  r.palette[0].name = 'Cream'; r.palette[0].hex = '#ff00ff';            // renamed and recoloured by hand
  const g2 = Object.assign({}, r.grid, { rows: r.grid.rows - 1, y0: r.grid.y0 + r.grid.ch });
  const a = G.assign(img, g2, r.palette);
  ok(a.palette.length === r.palette.length && a.palette[0].name === 'Cream' && a.palette[0].hex === '#ff00ff', 'assign keeps the palette');
  let same = 0; for (let i = 0; i < a.cells.length; i++) if (a.cells[i] === r.cells[i + r.grid.cols]) same++;
  ok(same === a.cells.length, 'assign reads the same cells as before (' + same + '/' + a.cells.length + ')');
  ok(a.palette.reduce((t, p) => t + p.count, 0) === a.cells.length, 'counts updated');
}

console.log(`grid: ${n - fails}/${n} passed`);
if (fails) process.exit(1);
