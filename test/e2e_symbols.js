// Symbol charts and row columns in a real browser: node test/e2e_symbols.js [folder for screenshots]
// Needs Playwright, and python3 with reportlab, Pillow and numpy to make the pattern it reads.
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-')), shots = process.argv[2], PORT = 8799;
let n = 0, bad = 0;
function ok(v, what, got) { n++; if (!v) { bad++; console.log('FAIL ' + what + (got === undefined ? '' : '  got ' + JSON.stringify(got))); } }
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, a);
(async () => {
  execFileSync('python3', [path.join(root, 'tools/make-symbol-pdf.py'), dir + '/yoke.pdf', dir + '/key.png']);
  const srv = spawn('python3', [path.join(root, 'tools/preview.py'), String(PORT)], { stdio: 'ignore' });
  const browser = await chromium.launch(), errs = [];
  async function open(state) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, hasTouch: true }), p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => { if (m.type() === 'error' || /\[chartwise\]/.test(m.text())) errs.push(m.text()); });
    for (let i = 0; i < 30; i++) { try { await p.goto(`http://127.0.0.1:${PORT}/index.html`); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
    await p.evaluate(s => localStorage.setItem('cw.state', s), JSON.stringify(state)); await p.reload(); await p.waitForFunction(() => window.App && App.S && App.S.projects.length);
    return p;
  }
  const base = (parts, set) => ({ v: 1, settings: Object.assign({ motion: false, knitHint: true }, set), projects: [{ id: 'p1', name: 'Yoke sweater', status: 'active', created: 1, parts }], stash: [], last: null });
  const shot = async (p, name) => { if (shots) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(shots, name + '.png') }); } };
  const file = (p, f, mime) => p.evaluate(([b, m]) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: m })), [fs.readFileSync(path.join(dir, f)).toString('base64'), mime]);
  const imp = async (p, part) => { const u = await file(p, 'yoke.pdf', 'application/pdf'); await p.evaluate(([u, part]) => { App.go('part', { p: 'p1', part }); Importer.start({ p: 'p1', part }, { ok: true, url: u, name: 'yoke.pdf', mime: 'application/pdf' }); }, [u, part]); await p.waitForSelector('.symlist'); };
  const names = p => p.evaluate(() => [...document.querySelectorAll('.symrow')].map(r => r.querySelector('.namebox').value + '/' + r.querySelector('.symsub').textContent));
  const chart = (p, part) => p.evaluate(part => Model.findPart(App.S.projects[0], part).chart, part);

  /* ---- reading a pattern with its key ---- */
  let p = await open(base([{ id: 'a', name: 'Yoke' }, { id: 'b', name: 'Yoke again' }, { id: 'c', name: 'From a picture' }]));
  await imp(p, 'a');
  await p.waitForSelector('.keynote:has-text("Read 10 names from the key on page 4")');
  eq(await names(p), ['Knit/Main color · 968 squares', 'Knit/Pattern color · 272 squares', 'm1-L/Main color · 6 squares', 'm1-R/Main color · 6 squares', 'm1-L/Pattern color · 5 squares', 'm1-R/Pattern color · 5 squares',
    'Cast on 1 st with backwards loop method/Main color · 4 squares', 'Cast on 1 st with backwards loop method/Pattern color · 3 squares', 'knit2 together/Main color · 3 squares', 'SSK/Main color · 3 squares'], 'symbols, names and yarns read from the pattern');
  await shot(p, 'review');
  // a square changed by hand survives moving an edge, and can be undone
  await p.click('text=What was read');
  const cv = () => p.locator('.review canvas').boundingBox();
  await p.locator('.review canvas').click({ position: { x: 24 * 3 + 10, y: 24 * 5 + 10 } });
  await p.waitForSelector('text=Row 20, stitch 48'); await shot(p, 'square');
  await p.click('.symopt:has-text("SSK")');
  ok((await names(p)).includes('SSK/Main color · 4 squares'), 'square changed');
  await p.click('[aria-label="Move left edge in"]'); ok((await names(p)).includes('SSK/Main color · 4 squares'), 'kept when an edge moves');
  await p.click('[aria-label="Move left edge out"]'); eq((await names(p))[9], 'SSK/Main color · 4 squares', 'and moves back');
  // symbol -> colours -> symbols keeps everything
  await p.click('.field .seg >> text=Colours'); await p.waitForSelector('h2:has-text("Colours")');
  await p.click('.field .seg >> text=Symbols'); await p.waitForSelector('.symlist'); eq((await names(p))[9], 'SSK/Main color · 4 squares', 'switching to colours and back loses nothing');
  await p.click('text=Yes, skip them'); await p.waitForSelector('text=Look over the first and last rows');
  await p.click('.toast >> text=Undo'); ok(!(await names(p)).some(x => /No stitch/.test(x)), 'skipping the sides can be undone');
  await p.click('text=Yes, skip them');
  // one symbol's sheet: rename, show where it is
  await p.click('.symrow:nth-child(3) .symbtn'); await p.fill('.sheet .namebox', 'make 1 left'); await shot(p, 'symbol'); await p.click('text=Show me where it is');
  await p.waitForSelector('text=Showing make 1 left'); await shot(p, 'where'); await p.click('text=Show all');
  await p.click('.savebar button'); await p.waitForSelector('.knit');
  let ch = await chart(p, 'a');
  eq([ch.kind, ch.grid.cols, ch.grid.rows, ch.palette[2].name, ch.palette[1].yarn, ch.palette[1].hex === ch.palette[4].hex, ch.palette[1].hex !== ch.palette[0].hex, ch.cells.length], ['symbol', 51, 25, 'make 1 left', 'Pattern color', true, true, 1275], 'saved with its names and yarns');
  /* ---- knitting it ---- */
  await shot(p, 'knit-row');
  await p.click('.seg >> text=Symbols'); await p.click('.go .btn.primary'); ok(/Knit/.test(await p.textContent('.nowst .what')), 'the next stitch says what it is');
  await p.evaluate(() => { Model.chartSet(__knit.ch, 2, 0); }); await p.click('.seg >> text=Stitch');
  const first = await p.textContent('.nowst .what'); await shot(p, 'knit-stitch'); eq(first, 'm1-R', 'tag of the increase at the start of row 3');
  await p.click('.seg >> text=Colours'); ok(/^Knit \d+ (Main|Pattern) color$/.test(await p.textContent('.go .btn.primary')), 'runs by yarn', await p.textContent('.go .btn.primary'));
  await p.evaluate(() => { __knit.ch.view = 'clean'; App.refresh(); }); await shot(p, 'knit-clean');
  // the row being knit stays in sight when the line about the next stitch takes room from the chart
  const seen = () => p.evaluate(() => { const v = __knit.vp(), g = __knit.g, y = v.ty + (g.y0 + (g.rows - 1 - __knit.ch.progress.row) * g.ch) * v.s; return y >= 0 && y + g.ch * v.s <= document.querySelector('.stage').clientHeight; });
  await p.evaluate(() => { Model.chartSet(__knit.ch, 4, 0); App.S.settings.mode = 'stitch'; App.refresh(); }); await p.waitForTimeout(300); ok(await seen(), 'current row in sight on opening');
  await p.click('.controls .seg >> text=Row'); await p.waitForTimeout(200); await p.click('.controls .seg >> text=Stitch'); await p.waitForTimeout(200); ok(await seen(), 'and after switching');
  // the same pattern again: names come from the first chart, her own wording included
  await imp(p, 'b'); await p.waitForSelector('text=came from another chart in this project'); ok((await names(p)).some(x => /^make 1 left\/Main color/.test(x)), 'names carried over', await names(p));
  await p.click('.savebar button'); await p.waitForSelector('.knit');
  // adjusting a saved chart keeps names and place
  await p.evaluate(() => { const pr = App.S.projects[0], pt = Model.findPart(pr, 'a'); Model.chartSet(pt.chart, 7, 0); Importer.adjust(pr, pt); }); await p.waitForSelector('.symlist');
  ok((await names(p)).some(x => /^make 1 left/.test(x)), 'adjusting shows the names'); await p.click('text=Save changes'); await p.waitForTimeout(400);
  const again = await chart(p, 'a'); eq([again.progress.row, again.kind, again.cells === ch.cells, again.palette.map(x => x.name).join()], [7, 'symbol', true, ch.palette.map(x => x.name).join()], 'saved again just the same');
  await p.waitForTimeout(500); eq(await p.evaluate(() => JSON.parse(localStorage.getItem('cw.state')).projects[0].parts[0].chart.kind), 'symbol', 'kept after closing');

  /* ---- a chart and a key that are only pictures ---- */
  p = await open(base([{ id: 'c', name: 'From a picture' }]));
  const chartPng = await p.evaluate(async u => { const lib = await Importer.pdfjs(), d = await lib.getDocument({ data: await (await fetch(u)).arrayBuffer() }).promise, pg = await d.getPage(2), vp = pg.getViewport({ scale: 2.6 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; const o = document.createElement('canvas'); o.width = c.width; o.height = 1000; o.getContext('2d').drawImage(c, 0, -200); return o.toDataURL('image/png'); }, await file(p, 'yoke.pdf', 'application/pdf'));
  await p.evaluate(u => Importer.start({ p: 'p1', part: 'c' }, { ok: true, url: u, name: 'photo.png', mime: 'image/png' }), chartPng); await p.waitForSelector('.symlist');
  ok((await names(p)).length >= 9 && (await names(p)).every(x => x[0] === '/' || x === 'undefined'), 'nothing is guessed without a key', await names(p));
  ok(await p.locator('text=No key was found for').count(), 'and it says so');
  const keyUrl = await file(p, 'key.png', 'image/png'); await p.evaluate(u => { Native.pickImage = () => Promise.resolve({ ok: true, url: u, name: 'key.png', mime: 'image/png' }); }, keyUrl);
  await p.click('button:has-text("Point at the key")'); await p.click('text=In a picture'); await p.waitForSelector('text=Check the key'); await shot(p, 'key-picture');
  ok(await p.locator('.keyrow').count() >= 9, 'each line of the key', await p.locator('.keyrow').count());
  const xRow = p.locator('.keyrow', { has: p.locator('[aria-label="X"]') }); await xRow.locator('input').fill('CC: knit'); await p.click('text=Use these'); await p.waitForTimeout(400);
  ok((await names(p)).some(x => /^knit\/CC/.test(x)), 'typed words name the matching symbol', await names(p));

  /* ---- 1.3.1 projects ---- */
  const cells = Array.from({ length: 60 }, (_, i) => (i % 3 ? '0' : '1')).join('');
  const old = base([{ id: 'o', name: 'Mitten', counters: [{ id: 'k', name: 'Rep', levels: [{ name: 'Row', size: 4, done: 1, labels: ['a', 'b', 'c', 'd'] }, { name: 'Repeat', size: 6, done: 2 }], history: [] }, { id: 'k2', name: 'Rows', levels: [{ name: 'Row', size: 0, done: 17, labels: [] }], history: [] }],
    chart: { name: 'Main', imgId: 'zz', imgW: 100, imgH: 60, grid: { x0: 0, y0: 0, cw: 10, ch: 10, cols: 10, rows: 6 }, palette: [{ hex: '#ffffff', name: 'White', noStitch: false, srcs: ['#ffffff'] }, { hex: '#222222', name: 'Black', noStitch: false, srcs: ['#222222'] }], cells, opts: { flat: false, repeats: 1, ws1: false }, progress: { row: 2, st: 3 }, history: [], view: 'clean', notes: { 3: 'thumb' } } }], { counterStyle: 'sticky' });
  p = await open(old); await p.evaluate(() => App.go('knit', { p: 'p1', part: 'o' })); await p.waitForSelector('.knit');
  eq(await p.locator('.controls .seg button').allTextContents(), ['Row', 'Colours', 'Stitch'], 'colour charts knit as before'); eq(await p.locator('.nowst').isVisible(), false, 'no symbol line on them'); await shot(p, 'old-chart');
  await p.evaluate(() => App.go('part', { p: 'p1', part: 'o' })); await p.waitForSelector('.cols');
  eq(await p.locator('.cols .cfoot').allTextContents(), ['3 rows left', '4 rows left', '4 rows left', '4 rows left'], 'a saved repeat counter shows as columns'); await shot(p, 'old-counter');
  await p.click('.counter .btn.primary >> nth=0'); eq(await p.locator('.cols .cfoot').allTextContents(), ['3 rows left', '3 rows left', '4 rows left', '4 rows left'], 'big button marks the next row');
  eq((await p.evaluate(() => App.S.projects[0].parts[0].counters[0].rows)), null, 'and it is still the same kind of counter');
  await p.click('.cols .col:nth-child(4) .chead'); eq(await p.locator('.cols .cfoot').allTextContents(), ['3 rows left', '3 rows left', '4 rows left', '3 rows left'], 'tapping a column marks that row');
  await p.click('.counter [aria-label*="ndo"] >> nth=0'); eq(await p.locator('.cols .cfoot').allTextContents(), ['3 rows left', '3 rows left', '4 rows left', '4 rows left'], 'undo');
  const s = await p.evaluate(() => App.S.projects[0].parts[0]); eq([s.chart.cells === cells, s.chart.progress, s.chart.notes, s.chart.kind, s.counters[1].levels[0].done], [true, { row: 2, st: 3 }, { 3: 'thumb' }, 'color', 17], 'everything saved in 1.3.1 is as it was');

  // an old chart can be switched to symbols without losing her place
  await p.evaluate(u => { Native.imageUrl = () => u; const pr = App.S.projects[0], c = pr.parts[0].chart; Object.assign(c.grid, { x0: 30, y0: 30, cw: 26, ch: 26, cols: 10, rows: 6 }); Importer.adjust(pr, pr.parts[0]); }, await file(p, 'key.png', 'image/png'));
  await p.waitForSelector('.field .seg'); await p.click('.field .seg >> text=Symbols'); await p.waitForSelector('.symlist'); await p.click('text=Save changes'); await p.waitForTimeout(400);
  const sw = await chart(p, 'o'); eq([sw.kind, sw.progress.row, sw.grid.cols, sw.grid.rows, sw.notes], ['symbol', 2, 10, 6, { 3: 'thumb' }], 'switched from Adjust the grid');

  eq(errs, [], 'no errors in the browser');
  await browser.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`symbols in the browser: ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
