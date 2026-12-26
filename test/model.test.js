const M = require('../assets/web/js/model.js');
let fails = 0, n = 0;
function eq(a, b, msg) { n++; const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) { fails++; console.log('  ✗ ' + msg + ': got ' + A + ' want ' + B); } }

// ---- simple counter
let c = M.newCounter('simple');
for (let i = 0; i < 11; i++) M.counterInc(c);
eq(M.counterView(c).levels[0].current, 11, 'open counter shows its count');
c.levels[0].size = 12;
eq(M.counterInc(c), 'complete', 'reaching the target completes');
eq(M.counterInc(c), 'full', 'no counting past the target');
eq(M.counterTotal(c), 12, 'total 12');
M.counterUndo(c); eq(M.counterTotal(c), 11, 'undo');
M.counterDec(c); eq(M.counterTotal(c), 10, 'minus one');

// ---- repeat counter: 4 rows × 6 repeats
c = M.newCounter('repeat');
c.levels[0].labels = ['k2, p2', 'knit', 'p2, k2', 'knit'];
let v = M.counterView(c);
eq([v.levels[0].current, v.levels[1].current, v.levels[0].label], [1, 1, 'k2, p2'], 'starts on row 1 of repeat 1');
for (let i = 0; i < 5; i++) M.counterInc(c);
v = M.counterView(c);
eq([v.levels[0].current, v.levels[1].current, v.total, v.levels[0].label], [2, 2, 5, 'knit'], 'after 5 rows: row 2 of repeat 2');
eq(M.counterInc(c), 'step', 'step');
M.counterInc(c); eq(M.counterInc(c), 'wrap', 'finishing row 4 wraps to the next repeat');
for (let i = 0; i < 15; i++) M.counterInc(c);
eq(M.counterInc(c), 'complete', 'the 24th row completes all repeats');
v = M.counterView(c);
eq([v.complete, v.total, v.goal, v.levels[1].current], [true, 24, 24, 6], 'complete state');
M.counterDec(c); v = M.counterView(c);
eq([v.complete, v.total, v.levels[0].current, v.levels[1].current], [false, 23, 4, 6], 'minus from complete goes back to row 4 of repeat 6');
M.counterReset(c); eq(M.counterTotal(c), 0, 'reset');
M.counterUndo(c); eq(M.counterTotal(c), 23, 'undo reset');
// three levels: 2 rows × 3 repeats × 2 sections
c = M.fixCounter({ id: 'x', name: 'n', levels: [{ name: 'Row', size: 2 }, { name: 'Repeat', size: 3 }, { name: 'Section', size: 2 }] });
for (let i = 0; i < 7; i++) M.counterInc(c);
v = M.counterView(c);
eq(v.levels.map(l => l.current), [2, 1, 2], 'three levels carry');
M.counterAdjust(c, 1, +1); eq(M.counterView(c).levels.map(l => l.current), [2, 2, 2], 'adjust one level alone');

// ---- chart logic on a tiny chart
// image rows top→bottom; 0 = A, 1 = B, 2 = no stitch
const ch = M.fixChart({
  grid: { cols: 4, rows: 3 },
  palette: [{ hex: '#000', name: 'A' }, { hex: '#fff', name: 'B' }, { hex: '#999', name: 'Gray', noStitch: true }],
  cells: M.encodeCells([2, 0, 0, 2,   // row 3 (top)
                        0, 0, 1, 1,   // row 2
                        1, 0, 0, 0]), // row 1 (bottom)
});
eq(M.rowStitches(ch, 0).map(s => s.col), [3, 2, 1, 0], 'row 1 reads right to left');
eq(M.rowRuns(ch, 0).map(r => [ch.palette[r.color].name, r.count]), [['A', 3], ['B', 1]], 'row 1 runs');
eq(M.rowLength(ch, 2), 2, 'no-stitch cells skipped');
eq(M.totalStitches(ch), 10, 'total stitches');
ch.opts.flat = true;
eq(M.rowStitches(ch, 1).map(s => s.col), [0, 1, 2, 3], 'flat: row 2 (WS) reads left to right');
eq(M.rowRuns(ch, 1).map(r => r.count), [2, 2], 'row 2 runs');
ch.opts.flat = false;
ch.opts.repeats = 2;
eq(M.rowRuns(ch, 0).map(r => r.count), [3, 1, 3, 1], 'two repeats: A3 B1 A3 B1');
ch.opts.repeats = 1;
// row mode
eq(M.chartAdvance(ch, 'row'), 'row', 'row done'); eq(ch.progress, { row: 1, st: 0 }, 'on row 2');
// run mode
eq(M.chartAdvance(ch, 'run'), 'step', 'first run'); eq(ch.progress.st, 2, 'after B? runs of row 2 (rtl: B,B,A,A)');
eq(M.currentRun(ch).left, 2, '2 left in run');
eq(M.chartAdvance(ch, 'run'), 'row', 'last run finishes the row');
// stitch mode
M.chartAdvance(ch, 'stitch'); eq(ch.progress, { row: 2, st: 1 }, 'stitch');
eq(M.chartAdvance(ch, 'stitch'), 'done', 'chart finished');
eq(M.chartDone(ch), true, 'done');
eq(Math.round(M.chartFraction(ch) * 100), 100, '100%');
M.chartUndo(ch); eq(ch.progress, { row: 2, st: 1 }, 'undo');
M.chartBack(ch, 'stitch'); eq(ch.progress, { row: 2, st: 0 }, 'back a stitch');
M.chartBack(ch, 'stitch'); eq(ch.progress, { row: 1, st: 3 }, 'back into the previous row');
M.chartBack(ch, 'run'); eq(ch.progress, { row: 1, st: 2 }, 'back a run');
M.chartBack(ch, 'row'); eq(ch.progress, { row: 1, st: 0 }, 'back to row start');
M.chartBack(ch, 'row'); eq(ch.progress, { row: 0, st: 0 }, 'back a row');
M.chartSet(ch, 1, 3); eq(ch.progress, { row: 1, st: 3 }, 'tap to set');
eq(M.stitchIndex(ch, 1, 0), 3, 'stitch index of col 0 in row 2');
// rows that are entirely "no stitch" are skipped
const ch2 = M.fixChart({ grid: { cols: 2, rows: 3 }, palette: [{ name: 'A' }, { name: 'G', noStitch: true }], cells: M.encodeCells([0, 0, 1, 1, 0, 0]) });
M.chartAdvance(ch2, 'row'); eq(ch2.progress.row, 2, 'empty row skipped');

// ---- gauge
const g = { sts: 28, rows: 36, per: 4 };
eq(M.rowsFor(16, g, 'in'), 144, '16 in at 36 rows/4 in = 144 rows');
eq(M.fmtNum(M.lengthFor(90, g, 'in'), 1), '10', '90 rows = 10 in');
eq(M.rowsFor(40, { sts: 22, rows: 30 }, 'cm'), 120, 'cm default per 10 cm');

// ---- project roll-up
const p = M.newProject('Sweater');
const pt = M.newPart('Torso'); pt.counters.push(M.fixCounter({ levels: [{ name: 'Row', size: 10, done: 5 }] })); p.parts.push(pt);
p.parts.push(M.newPart('Notes only'));
eq(M.projectFraction(p), 0.5, 'project progress from counters');
p.info.yarns.push(Object.assign(M.newYarn(), { needYd: '900', haveYd: '700' }));
eq(M.yardage(p), { need: 900, have: 700, short: 200 }, 'yardage shortfall');
eq(M.partStatus(pt), 'Rows: 5 of 10', 'status line');
const s = M.migrate({ projects: [{ id: 'a', name: 'old' }] });
eq([s.settings.units, s.projects[0].parts.length, s.projects[0].info.yarns.length], ['in', 0, 0], 'migrate fills defaults');

// ---- 1.1: set a count, duplicate a part, shared chart pictures
c = M.newCounter('simple'); c.levels[0].size = 20;
M.counterSet(c, 0, 37); eq(M.counterTotal(c), 20, 'typed count is capped at the target');
M.counterSet(c, 0, 12); eq(M.counterTotal(c), 12, 'typed count');
M.counterUndo(c); eq(M.counterTotal(c), 20, 'typing a count can be undone');
c = M.newCounter('repeat'); M.counterSet(c, 0, 9); eq(c.levels[0].done, 3, 'inner level stays inside the repeat');
const src = M.newPart('Sleeve');
src.counters.push(M.fixCounter({ name: 'Cuff', levels: [{ name: 'Row', size: 10, done: 7 }] }));
src.measurements.push(Object.assign(M.newMeasurement(), { label: 'Length', target: '18', current: '5' }));
src.chart = M.fixChart({ imgId: 'img1', grid: { cols: 2, rows: 2 }, palette: [{ name: 'A' }], cells: '0000', progress: { row: 1, st: 1 }, vp: { s: 2 } });
src.done = true;
const dup = M.resetPart(M.fixPart(M.clone(src)));
eq([dup.id !== src.id, dup.done, dup.counters[0].levels[0].done, dup.counters[0].levels[0].size, dup.measurements[0].current, dup.measurements[0].target, dup.chart.progress, dup.chart.vp === undefined, dup.chart.imgId],
   [true, false, 0, 10, '', '18', { row: 0, st: 0 }, true, 'img1'], 'duplicate part keeps the plan and clears progress');
eq([M.nextName('Sleeve', ['Sleeve']), M.nextName('Sleeve 2', ['Sleeve', 'Sleeve 2', 'Sleeve 3']), M.nextName('Thumb (right)', [])], ['Sleeve 2', 'Sleeve 4', 'Thumb (right) 2'], 'names for duplicates');
const st2 = M.emptyState(); const pr = M.newProject('x'); pr.parts.push(src, dup); st2.projects.push(pr);
eq(M.imageInUse(st2, 'img1'), true, 'picture shared by two parts is in use');
pr.parts.pop(); eq(M.imageInUse(st2, 'img1'), true, 'still used by the original'); pr.parts.pop(); eq(M.imageInUse(st2, 'img1'), false, 'free once no chart uses it');
eq(M.migrate({ settings: { units: 'cm' }, projects: [{ id: 'a', name: 'old', parts: [{ id: 'p', name: 'pt', chart: { grid: { cols: 1, rows: 1 }, palette: [{ name: 'A', hex: '#000' }], cells: '0' } }] }] }).projects[0].parts[0].chart.notes, {}, '1.0 charts gain an empty notes list');

// ---- 1.3: timer, reset, stash, pictures
const ts = M.emptyState(), pa = M.newProject('a'), pb = M.newProject('b'); ts.projects.push(pa, pb);
M.timerStart(ts, pa, 1000); eq([M.timerRunning(pa), M.timeSpent(pa, 61000)], [true, 60000], 'timer counts from when it was started');
M.timerStart(ts, pb, 61000); eq([M.timerRunning(pa), pa.timeMs, M.timerRunning(pb)], [false, 60000, true], 'starting another project stops the first and banks its time');
M.timerStop(pb, 91000); eq([pb.timeMs, M.timerRunning(pb), M.timerStop(pb, 99999)], [30000, false, false], 'stop banks the time; stopping twice does nothing');
eq([M.fmtClock(59000), M.fmtClock(3723000)], ['0:59', '1:02:03'], 'clock format');
const rp = M.newProject('again'); rp.status = 'done'; rp.timeMs = 5000; rp.finish.rating = 4;
const rpt = M.newPart('Hand'); rpt.done = true; rpt.counters.push(M.fixCounter({ id: 'keep', levels: [{ name: 'Row', size: 10, done: 7 }], clip: { imgId: 'clip1' } }));
rpt.chart = M.fixChart({ imgId: 'img9', grid: { cols: 2, rows: 2 }, palette: [{ name: 'A' }], cells: '0000', progress: { row: 2, st: 0 }, notes: { 1: 'x' } }); rp.parts.push(rpt);
M.resetProject(rp);
eq([rp.status, rp.timeMs, rp.finish.rating, rpt.done, rpt.counters[0].id, rpt.counters[0].levels[0].done, rpt.chart.progress, rpt.chart.notes[1], rpt.id === rp.parts[0].id],
   ['active', 5000, 4, false, 'keep', 0, { row: 0, st: 0 }, 'x', true], 'reset: progress cleared, everything else kept');
rp.cover = 'cov1'; rp.finish.photo = 'fin1'; ts.projects.push(rp); ts.stash.push(Object.assign(M.newStashYarn(), { photo: 'yarn1' }));
eq(M.imageIds(ts).sort(), ['clip1', 'cov1', 'fin1', 'img9', 'yarn1'], 'every kind of picture is tracked');
eq([M.imageInUse(ts, 'clip1'), M.imageInUse(ts, 'nope')], [true, false], 'in-use check covers clips');
const ms = M.migrate({ projects: [{ id: 'o', name: 'old' }] });
eq([ms.stash, ms.projects[0].finish, ms.projects[0].timer, ms.settings.counterStyle], [[], { photo: null, rating: 0, note: '' }, null, 'classic'], 'older data gains the new fields');

// ---- rows side by side (1.4)
c = M.fixCounter({ name: 'Heel', rows: [{ name: 'Row 1', size: 1 }, { name: 'Row 2', size: 1 }, { name: 'Row 3', size: 2 }, { name: 'Row 4', size: 2, with: true }] });
let seq = [];
while (!M.counterComplete(c)) { seq.push(M.nextRow(c) + 1); M.counterInc(c); }
eq(seq, [1, 2, 3, 4, 3, 4], 'rows 1 and 2 once, then 3 and 4 in turn');
eq(M.counterInc(c), 'full', 'nothing past the end');
eq([M.counterTotal(c), M.counterGoal(c)], [6, 6], 'totals');
for (let i = 0; i < 6; i++) { M.counterDec(c); seq.pop(); eq(M.nextRow(c) + 1, [1, 2, 3, 4, 3, 4][seq.length], 'minus goes back in order'); }
eq(M.rowMark(c, 3), 'step', 'any row can be marked'); eq(c.rows.map(r => r.done), [0, 0, 0, 1], 'only that row');
M.counterUndo(c); eq(c.rows.map(r => r.done), [0, 0, 0, 0], 'undo a mark');
// his drawing: row 1 done five times, rows 2 and 3 four times each
c = M.newCounter('rows'); c.rows.pop(); for (let i = 0; i < 13; i++) M.counterInc(c);
eq(c.rows.map(r => r.done), [5, 4, 4], 'three rows in turn'); eq(M.partStatus({ counters: [c] }), 'Row 2 next · 13 of 15 rows', 'status line');
// a saved repeat counter becomes columns with every count, target, note and undo step kept
c = M.newCounter('repeat'); c.levels[0].labels = ['a', 'b', 'c', 'd'];
for (let i = 0; i < 9; i++) M.counterInc(c);
const oldC = M.clone(c), colsBefore = M.counterColumns(c).map(r => r.done);
eq(colsBefore, [3, 2, 2, 2], 'columns of a repeat counter'); eq(c, oldC, 'showing columns changes nothing');
M.toRows(c); eq([c.rows.map(r => r.done), c.rows.map(r => r.size), c.rows[1].label, M.counterTotal(c), M.counterGoal(c)], [[3, 2, 2, 2], [6, 6, 6, 6], 'b', 9, 24], 'counts carried over');
eq(M.nextRow(c), 1, 'same next row'); for (let i = 0; i < 9; i++) M.counterUndo(c); eq(M.counterTotal(c), 0, 'old undo steps still work');
// complete repeat counter, and levels used as rows
c = M.newCounter('repeat'); for (let i = 0; i < 24; i++) M.counterInc(c); eq(M.counterColumns(c).map(r => r.done), [6, 6, 6, 6], 'finished repeat: full columns');
c = M.fixCounter({ levels: [{ name: 'Row 1', size: 1 }, { name: 'Row 2', size: 1 }, { name: 'Row 3', size: 2 }, { name: 'Row 4', size: 2 }] });
eq(M.counterColumns(c), null, 'left as it was until she asks'); for (let i = 0; i < 4; i++) M.counterInc(c); eq(M.counterComplete(c), true, 'nested counter done');
M.toRows(c); eq([c.rows.map(r => r.size), c.rows.map(r => r.done), M.counterComplete(c)], [[1, 1, 2, 2], [1, 1, 2, 2], true], 'levels named as rows become those rows');
// ---- symbol charts
const sy = (sym, name, hex) => ({ hex: hex || '#ffffff', name: name || '', label: 'L', yarn: '', noStitch: false, sym });
let ys = M.fixChart({ kind: 'symbol', grid: { cols: 6, rows: 1 }, palette: [sy({ blank: true }, 'knit'), sy({ t: [], g: 'x' }, 'knit CC', '#5b76b8'), sy({ t: [], g: 'gt' }, 'm1-R'), Object.assign(sy({ blank: true, out: true }), { noStitch: true })], cells: '320011' });
eq(M.rowRuns(ys, 0).map(r => [r.color, r.count]), [[1, 2], [0, 2], [2, 1]], 'runs by symbol');
eq(M.rowRuns(ys, 0, 'yarn').map(r => r.count), [2, 3], 'runs by yarn join symbols of one yarn');
M.chartAdvance(ys, 'yarn'); eq(ys.progress.st, 2, 'one yarn run'); M.chartAdvance(ys, 'run'); eq(ys.progress.st, 4, 'one symbol run'); M.chartBack(ys, 'yarn'); eq(ys.progress.st, 2, 'back to the start of the yarn run');
eq(M.palLabel(ys.palette[3]), 'L', 'unnamed symbols go by their shape');
eq(M.fixChart({ grid: {}, palette: [], cells: '' }).kind, 'color', 'older charts stay colour charts');

console.log(`model: ${n - fails}/${n} passed`);
if (fails) process.exit(1);
