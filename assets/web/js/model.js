/* Chartwise data model and knitting logic. Pure code (no DOM): runs in the app and in Node tests. */
(function (root) {
  'use strict';
  var M = {};

  M.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------------- state ---------------- */
  M.emptyState = function () {
    return {
      v: 1,
      settings: { units: 'in', keepAwake: true, haptics: true, motion: true, mode: 'row', follow: true, textSize: 1, volumeKeys: false, floatMax: 5, counterStyle: 'classic', floating: false },
      stash: [],
      projects: [],
      last: null,
    };
  };

  M.migrate = function (s) {
    if (!s || typeof s !== 'object') return M.emptyState();
    var e = M.emptyState();
    s.settings = Object.assign(e.settings, s.settings || {});
    s.projects = (s.projects || []).map(M.fixProject);
    s.stash = (s.stash || []).map(M.fixStashYarn);
    if (!s.v) s.v = 1;
    return s;
  };

  M.newProject = function (name) {
    return M.fixProject({ id: M.uid(), name: name || 'New project', status: 'active', created: Date.now() });
  };
  M.fixProject = function (p) {
    p.updated = p.updated || p.created || Date.now();
    p.status = p.status || 'active';
    p.timeMs = p.timeMs || 0;
    var i = p.info = p.info || {};
    i.pattern = i.pattern || ''; i.designer = i.designer || ''; i.source = i.source || ''; i.size = i.size || ''; i.notes = i.notes || '';
    i.yarns = i.yarns || []; i.needles = i.needles || [];
    i.gauge = Object.assign({ sts: '', rows: '', per: '' }, i.gauge || {});
    i.measurements = i.measurements || [];
    p.parts = (p.parts || []).map(M.fixPart);
    p.pdfs = p.pdfs || [];
    p.cover = p.cover || null;                 // picture clipped from the pattern (image id)
    p.timer = p.timer || null;                 // {start: ms} while the knitting timer runs
    p.finish = Object.assign({ photo: null, rating: 0, note: '' }, p.finish || {});   // pattern PDFs kept with the project: {id, name, pages, pos}
    return p;
  };
  M.newPart = function (name) { return M.fixPart({ id: M.uid(), name: name || 'New part', created: Date.now() }); };
  M.fixPart = function (pt) {
    pt.notes = pt.notes || '';
    pt.measurements = pt.measurements || [];
    pt.counters = (pt.counters || []).map(M.fixCounter);
    pt.chart = pt.chart ? M.fixChart(pt.chart) : null;
    return pt;
  };
  M.newYarn = function () { return { id: M.uid(), brand: '', name: '', colorway: '', hex: '#c9b8a6', weight: '', fiber: '', needYd: '', haveYd: '', skeins: '', dyeLot: '', role: '' }; };
  M.newNeedle = function () { return { id: M.uid(), size: '', length: '', type: '', use: '' }; };
  M.newMeasurement = function () { return { id: M.uid(), label: '', target: '', current: '' }; };

  M.findProject = function (s, id) { for (var i = 0; i < s.projects.length; i++) if (s.projects[i].id === id) return s.projects[i]; return null; };
  M.findPart = function (p, id) { if (!p) return null; for (var i = 0; i < p.parts.length; i++) if (p.parts[i].id === id) return p.parts[i]; return null; };

  /* ---------------- counters ----------------
     A counter is a stack of levels, innermost first. levels[0] counts rows; an outer level counts
     how many times the level inside it has been completed (a repeat). Inner levels wrap; the
     outermost level stops at its target. Each level stores how many it has finished ("done"). */
  M.newCounter = function (kind, name) {
    if (kind === 'rows') return M.fixCounter({ id: M.uid(), name: name || 'Rows', levels: [{ name: 'Row', size: 0, done: 0 }], rows: [1, 2, 3, 4].map(function (n) { return { name: 'Row ' + n, size: 5, with: n > 1 }; }) });
    if (kind === 'repeat') return M.fixCounter({ id: M.uid(), name: name || 'Pattern repeat', levels: [{ name: 'Row', size: 4, done: 0, labels: [] }, { name: 'Repeat', size: 6, done: 0 }] });
    return M.fixCounter({ id: M.uid(), name: name || 'Rows', levels: [{ name: 'Row', size: 0, done: 0, labels: [] }] });
  };
  M.fixCounter = function (c) {
    c.id = c.id || M.uid();
    c.name = c.name || 'Rows';
    c.levels = (c.levels && c.levels.length ? c.levels : [{ name: 'Row', size: 0, done: 0 }]).map(function (l) {
      return { name: l.name || 'Row', size: Math.max(0, parseInt(l.size, 10) || 0), done: Math.max(0, parseInt(l.done, 10) || 0), labels: l.labels || [] };
    });
    // rows side by side: every row has its own marks and target; with = it repeats together with the row before it
    c.rows = c.rows && c.rows.length ? c.rows.map(function (r, i) {
      return { name: r.name || 'Row ' + (i + 1), size: Math.max(0, parseInt(r.size, 10) || 0), done: Math.max(0, parseInt(r.done, 10) || 0), label: r.label || '', with: i > 0 && !!r.with };
    }) : null;
    c.history = c.history || [];
    c.clip = c.clip || null;                   // a piece of the pattern shown with the counter: {imgId, w, h}
    return c;
  };
  /* ---- rows side by side ---- */
  function rowDone(r) { return r.size > 0 && r.done >= r.size; }
  function blocks(c) { var b = []; c.rows.forEach(function (r, i) { if (i && r.with) b[b.length - 1].push(i); else b.push([i]); }); return b; }
  /* the row to knit next: the first group with something left, and in it the row that is furthest behind */
  M.nextRow = function (c) {
    var bs = blocks(c);
    for (var b = 0; b < bs.length; b++) {
      var best = -1;
      bs[b].forEach(function (i) { if (!rowDone(c.rows[i]) && (best < 0 || c.rows[i].done < c.rows[best].done)) best = i; });
      if (best >= 0) return best;
    }
    return -1;
  };
  /* the row marked last when the marks were made in order */
  function lastRow(c) {
    var bs = blocks(c);
    for (var b = bs.length - 1; b >= 0; b--) {
      var best = -1;
      bs[b].forEach(function (i) { if (c.rows[i].done > 0 && (best < 0 || c.rows[i].done >= c.rows[best].done)) best = i; });
      if (best >= 0) return best;
    }
    return -1;
  }
  M.rowMark = function (c, i) {
    if (!c.rows[i] || rowDone(c.rows[i])) return 'full';
    snap(c); c.rows[i].done++;
    return M.counterComplete(c) ? 'complete' : rowDone(c.rows[i]) ? 'row' : 'step';
  };
  M.rowSet = function (c, i, n) { snap(c); var r = c.rows[i]; r.done = Math.max(0, Math.min(r.size || Infinity, parseInt(n, 10) || 0)); };
  /* columns to show for a counter: its own rows, or the rows of a plain repeat (4 rows × 6 repeats = 4 columns of 6). null = no columns */
  M.counterColumns = function (c) {
    if (c.rows) return c.rows;
    if (c.levels.length !== 2 || !c.levels[0].size || c.levels[0].size > 60) return null;
    return asRows(c, c.levels.map(function (l) { return l.done; }));
  };
  function numbered(c) { var seen = {}; return c.levels.length > 2 && c.levels.every(function (l) { var ok = /\d/.test(l.name) && !seen[l.name]; seen[l.name] = 1; return ok; }); }
  function asRows(c, done) {
    if (numbered(c)) {     // each level was used as a row of its own ("Row 1", "Row 2", …)
      var full = done[done.length - 1] >= c.levels[c.levels.length - 1].size && c.levels[c.levels.length - 1].size > 0;
      return c.levels.map(function (l, i) { return { name: l.name, size: l.size, done: full ? l.size : done[i], label: (l.labels && l.labels[0]) || '', with: i > 0 && c.levels[i - 1].size === l.size }; });
    }
    var n = c.levels[0].size, total = 0, mul = 1, size = 1;
    c.levels.forEach(function (l, i) { total += done[i] * mul; mul *= l.size || 1; if (i) size *= l.size; });
    var out = [];
    for (var i = 0; i < n; i++) out.push({ name: c.levels[0].name + ' ' + (i + 1), size: size, done: Math.floor(total / n) + (i < total % n ? 1 : 0), label: (c.levels[0].labels && c.levels[0].labels[i]) || '', with: i > 0 });
    return out;
  }
  M.canBeRows = function (c) { return !c.rows && c.levels.length > 1 && c.levels[0].size > 0 && c.levels[0].size <= 60; };
  /* turns a repeat counter into rows side by side, with everything counted so far (and its undo steps) carried over */
  M.toRows = function (c) {
    if (!M.canBeRows(c)) return false;
    var hist = c.history.map(function (h) { return h.length === c.levels.length ? asRows(c, h).map(function (r) { return r.done; }) : null; }).filter(Boolean);
    c.rows = asRows(c, c.levels.map(function (l) { return l.done; }));
    c.history = hist;
    return true;
  };
  function top(c) { return c.levels[c.levels.length - 1]; }
  M.counterComplete = function (c) { if (c.rows) return c.rows.every(rowDone); var t = top(c); return t.size > 0 && t.done >= t.size; };
  M.counterTotal = function (c) {
    if (c.rows) return c.rows.reduce(function (a, r) { return a + r.done; }, 0);
    var t = 0, mul = 1;
    for (var i = 0; i < c.levels.length; i++) { t += c.levels[i].done * mul; mul *= (c.levels[i].size || 1); }
    return t;
  };
  /* total rows when every level is finished (null if open-ended) */
  M.counterGoal = function (c) {
    if (c.rows) return c.rows.every(function (r) { return r.size; }) ? c.rows.reduce(function (a, r) { return a + r.size; }, 0) : null;
    var g = 1;
    for (var i = 0; i < c.levels.length; i++) { if (!c.levels[i].size) return null; g *= c.levels[i].size; }
    return g;
  };
  function snap(c) { c.history.push((c.rows || c.levels).map(function (l) { return l.done; })); if (c.history.length > 200) c.history.shift(); }
  /* +1 on the innermost level, carrying into outer levels. Returns what happened: 'step' | 'wrap' | 'complete' | 'full' */
  M.counterInc = function (c) {
    if (M.counterComplete(c)) return 'full';
    if (c.rows) return M.rowMark(c, M.nextRow(c));
    snap(c);
    var ev = 'step';
    for (var i = 0; i < c.levels.length; i++) {
      var l = c.levels[i], last = i === c.levels.length - 1;
      l.done++;
      if (last) { if (l.size && l.done >= l.size) { l.done = l.size; ev = 'complete'; } break; }
      if (l.size && l.done >= l.size) { l.done = 0; ev = 'wrap'; continue; }
      break;
    }
    if (ev === 'wrap' && M.counterComplete(c)) ev = 'complete';
    return ev;
  };
  M.counterDec = function (c) {
    if (M.counterTotal(c) === 0) return false;
    snap(c);
    if (c.rows) { c.rows[lastRow(c)].done--; return true; }
    for (var i = 0; i < c.levels.length; i++) {
      var l = c.levels[i];
      if (l.done > 0) {
        l.done--;
        for (var j = 0; j < i; j++) c.levels[j].done = Math.max(0, (c.levels[j].size || 1) - 1);
        return true;
      }
    }
    return false;
  };
  /* change one level by itself (its own +/−), no carrying */
  M.counterAdjust = function (c, li, d) {
    var l = c.levels[li]; if (!l) return;
    snap(c);
    var max = li === c.levels.length - 1 ? (l.size || Infinity) : (l.size ? l.size - 1 : Infinity);
    l.done = Math.max(0, Math.min(max, l.done + d));
  };
  /* set one level to an exact count (same limits as its own +/−) */
  M.counterSet = function (c, li, n) {
    var l = c.levels[li]; if (!l) return;
    snap(c);
    var max = li === c.levels.length - 1 ? (l.size || Infinity) : (l.size ? l.size - 1 : Infinity);
    l.done = Math.max(0, Math.min(max, parseInt(n, 10) || 0));
  };
  M.counterUndo = function (c) {
    var h = c.history.pop(); if (!h) return false;
    var into = c.rows || c.levels;
    h.forEach(function (d, i) { if (into[i]) into[i].done = d; });
    return true;
  };
  M.counterReset = function (c) { snap(c); (c.rows || c.levels).forEach(function (l) { l.done = 0; }); };
  /* what to show: for each level "Row 3 of 4" (the one being worked), plus the instruction for that row */
  M.counterView = function (c) {
    var complete = M.counterComplete(c);
    if (c.rows) {
      var nx = M.nextRow(c), r = c.rows[nx < 0 ? c.rows.length - 1 : nx];
      return { complete: complete, total: M.counterTotal(c), goal: M.counterGoal(c), rows: c.rows, next: nx,
        levels: [{ name: r.name, size: r.size, done: r.done, current: complete ? r.size : r.done + 1, label: complete ? '' : r.label }] };
    }
    return {
      complete: complete,
      total: M.counterTotal(c),
      goal: M.counterGoal(c),
      levels: c.levels.map(function (l, i) {
        var last = i === c.levels.length - 1;
        var current = complete ? l.size : Math.min(l.done + 1, l.size || Infinity);
        if (last && l.size === 0) current = l.done; // open-ended single counter shows the count itself
        return { name: l.name, size: l.size, done: l.done, current: current, label: i === 0 && l.labels && l.labels[l.done] ? l.labels[l.done] : '' };
      }),
    };
  };

  /* ---------------- charts ---------------- */
  M.fixChart = function (ch) {
    ch.opts = Object.assign({ flat: false, repeats: 1, ws1: false }, ch.opts || {});
    ch.progress = Object.assign({ row: 0, st: 0 }, ch.progress || {});
    ch.history = ch.history || [];
    ch.view = ch.view || 'original';
    ch.kind = ch.kind || 'color';   // 'color' or 'symbol' (squares hold symbols; see symbols.js)
    ch.marks = ch.marks || {};
    ch.notes = ch.notes || {};   // row index → reminder text
    return ch;
  };
  M.encodeCells = function (arr) { return arr.map(function (k) { return k.toString(36); }).join(''); };
  M.cellAt = function (ch, col, imgRow) { return parseInt(ch.cells.charAt(imgRow * ch.grid.cols + col), 36); };

  /* Reading order for chart row r (0 = row 1 at the bottom). In the round every row goes right to left;
     flat, right-side rows go right to left and wrong-side rows left to right. */
  M.rowDir = function (ch, r) {
    if (!ch.opts.flat) return 'rtl';
    var rs = (r % 2 === 0) !== !!ch.opts.ws1;
    return rs ? 'rtl' : 'ltr';
  };
  /* The stitches of a row in knitting order, over all repeats; "no stitch" cells are skipped. */
  M.rowStitches = function (ch, r) {
    var g = ch.grid, C = g.cols, imgRow = g.rows - 1 - r, out = [], reps = Math.max(1, ch.opts.repeats | 0);
    if (r < 0 || r >= g.rows) return out;
    var rtl = M.rowDir(ch, r) === 'rtl';
    for (var rep = 0; rep < reps; rep++) {
      for (var i = 0; i < C; i++) {
        var col = rtl ? C - 1 - i : i, k = M.cellAt(ch, col, imgRow), p = ch.palette[k];
        if (!p || p.noStitch) continue;
        out.push({ col: col, rep: rep, color: k });
      }
    }
    return out;
  };
  M.isSymbols = function (ch) { return ch.kind === 'symbol'; };
  /* what a kind of square is called: her words, else what it looks like */
  M.palLabel = function (p) { return p ? p.name || p.label || 'Unnamed' : ''; };
  /* the yarns of a symbol chart, told apart by their colour: [{hex, name, count}] */
  M.yarnsOf = function (palette) {
    var out = [];
    palette.forEach(function (p) {
      if (p.noStitch) return;
      var y = out.filter(function (o) { return o.hex === p.hex; })[0];
      if (!y) out.push(y = { hex: p.hex, name: '', count: 0 });
      y.name = y.name || p.yarn || ''; y.count += p.count || 0;
    });
    return out;
  };
  /* by yarn, stitches of one yarn count as one run even when their symbols differ */
  M.byYarn = function (ch, mode) { return mode === 'yarn' && M.isSymbols(ch); };
  /* Consecutive stitches of one colour: [{color, count, start, end}] (end exclusive, in stitch positions). */
  M.rowRuns = function (ch, r, mode) {
    var yarn = M.byYarn(ch, mode);
    var st = M.rowStitches(ch, r), runs = [];
    for (var i = 0; i < st.length; i++) {
      var last = runs[runs.length - 1];
      if (last && (last.color === st[i].color || (yarn && ch.palette[last.color].hex === ch.palette[st[i].color].hex))) { last.count++; last.end++; }
      else runs.push({ color: st[i].color, count: 1, start: i, end: i + 1 });
    }
    return runs;
  };
  M.rowLength = function (ch, r) { return M.rowStitches(ch, r).length; };
  M.totalStitches = function (ch) { var t = 0; for (var r = 0; r < ch.grid.rows; r++) t += M.rowLength(ch, r); return t; };
  M.doneStitches = function (ch) {
    var t = 0, p = ch.progress;
    for (var r = 0; r < Math.min(p.row, ch.grid.rows); r++) t += M.rowLength(ch, r);
    if (p.row < ch.grid.rows) t += p.st;
    return t;
  };
  M.chartFraction = function (ch) { var t = M.totalStitches(ch); return t ? M.doneStitches(ch) / t : 0; };
  M.chartDone = function (ch) { return ch.progress.row >= ch.grid.rows; };

  function push(ch) { ch.history.push({ row: ch.progress.row, st: ch.progress.st }); if (ch.history.length > 300) ch.history.shift(); }
  /* moves forward past finished rows (rows with nothing to knit are skipped too) */
  function settle(ch) {
    var p = ch.progress;
    while (p.row < ch.grid.rows && p.st >= M.rowLength(ch, p.row)) { p.row++; p.st = 0; }
    if (p.row >= ch.grid.rows) { p.row = ch.grid.rows; p.st = 0; }
  }
  M.chartAdvance = function (ch, mode) {
    if (M.chartDone(ch)) return 'done';
    push(ch);
    var p = ch.progress, row = p.row, len = M.rowLength(ch, p.row);
    if (mode === 'stitch') p.st = Math.min(len, p.st + 1);
    else if (mode === 'run' || mode === 'yarn') {
      var runs = M.rowRuns(ch, p.row, mode);
      for (var i = 0; i < runs.length; i++) if (runs[i].end > p.st) { p.st = runs[i].end; break; }
    } else p.st = len;
    settle(ch);
    return M.chartDone(ch) ? 'done' : p.row !== row ? 'row' : 'step';
  };
  M.chartBack = function (ch, mode) {
    var p = ch.progress;
    if (p.row === 0 && p.st === 0) return false;
    push(ch);
    if (p.st === 0) {
      // step back into the previous row with something to knit
      do { p.row--; } while (p.row > 0 && M.rowLength(ch, p.row) === 0);
      p.st = mode === 'row' ? 0 : M.rowLength(ch, p.row);
      if (mode === 'row') return true;
    }
    if (mode === 'stitch') p.st = Math.max(0, p.st - 1);
    else if (mode === 'run' || mode === 'yarn') {
      var runs = M.rowRuns(ch, p.row, mode), target = 0;
      for (var i = 0; i < runs.length; i++) if (runs[i].end < p.st) target = runs[i].end;
      p.st = target;
    } else p.st = 0;
    return true;
  };
  M.chartSet = function (ch, row, st) {
    push(ch);
    ch.progress.row = Math.max(0, Math.min(ch.grid.rows, row));
    ch.progress.st = Math.max(0, Math.min(st || 0, ch.progress.row < ch.grid.rows ? M.rowLength(ch, ch.progress.row) : 0));
    settle(ch);
  };
  M.chartUndo = function (ch) { var h = ch.history.pop(); if (!h) return false; ch.progress.row = h.row; ch.progress.st = h.st; return true; };
  /* position of a stitch (col, rep) of row r in knitting order, or -1 */
  M.stitchIndex = function (ch, r, col, rep) {
    var st = M.rowStitches(ch, r);
    for (var i = 0; i < st.length; i++) if (st[i].col === col && st[i].rep === (rep || 0)) return i;
    return -1;
  };
  /* the run being worked and what comes after it */
  M.currentRun = function (ch, mode) {
    var p = ch.progress; if (M.chartDone(ch)) return null;
    var runs = M.rowRuns(ch, p.row, mode);
    for (var i = 0; i < runs.length; i++) if (runs[i].end > p.st) return { index: i, run: runs[i], left: runs[i].end - p.st, next: runs[i + 1] || null, runs: runs };
    return null;
  };
  /* longest stretch of one colour in a row (floats), counting across the repeat seam */
  M.longestFloat = function (ch, r) {
    var runs = M.rowRuns(ch, r, 'yarn'), best = 0;
    runs.forEach(function (x) { best = Math.max(best, x.count); });
    return best;
  };

  /* ---------------- gauge and length ---------------- */
  /* gauge: sts and rows per `per` units (4 in or 10 cm by default) */
  M.perUnit = function (gauge, units) {
    var per = parseFloat(gauge.per) || (units === 'cm' ? 10 : 4);
    var s = parseFloat(gauge.sts), r = parseFloat(gauge.rows);
    return { sts: s > 0 ? s / per : null, rows: r > 0 ? r / per : null };
  };
  M.rowsFor = function (len, gauge, units) { var u = M.perUnit(gauge, units), l = parseFloat(len); return u.rows && l > 0 ? Math.round(l * u.rows) : null; };
  M.lengthFor = function (rows, gauge, units) { var u = M.perUnit(gauge, units); return u.rows && rows > 0 ? rows / u.rows : null; };

  /* yardage across all yarns: {need, have, short} */
  M.yardage = function (p) {
    var need = 0, have = 0, any = false;
    p.info.yarns.forEach(function (y) {
      var n = parseFloat(y.needYd), h = parseFloat(y.haveYd);
      if (n > 0) { need += n; any = true; }
      if (h > 0) have += h;
    });
    return any ? { need: need, have: have, short: Math.max(0, need - have) } : null;
  };

  /* ---------------- progress roll-ups ---------------- */
  M.partFraction = function (pt) {
    var fs = [];
    if (pt.chart) fs.push(M.chartFraction(pt.chart));
    pt.counters.forEach(function (c) { var g = M.counterGoal(c); if (g) fs.push(Math.min(1, M.counterTotal(c) / g)); });
    if (pt.done) return 1;
    if (!fs.length) return null;
    return fs.reduce(function (a, b) { return a + b; }, 0) / fs.length;
  };
  M.projectFraction = function (p) {
    if (p.status === 'done') return 1;
    var fs = p.parts.map(M.partFraction).filter(function (f) { return f !== null; });
    if (!fs.length) return null;
    return fs.reduce(function (a, b) { return a + b; }, 0) / fs.length;
  };

  /* one line about where she left off */
  M.partStatus = function (pt) {
    if (pt.done) return 'Finished';
    if (pt.chart) {
      var ch = pt.chart;
      if (M.chartDone(ch)) return 'Chart finished';
      return 'Row ' + (ch.progress.row + 1) + ' of ' + ch.grid.rows + (ch.progress.st ? ' · st ' + ch.progress.st : '');
    }
    if (pt.counters.length) {
      var c = pt.counters[0], v = M.counterView(c);
      if (v.complete) return c.name + ' complete';
      if (v.rows) return v.levels[0].name + ' next · ' + v.total + (v.goal ? ' of ' + v.goal : '') + ' rows';
      if (c.levels.length === 1) return c.name + ': ' + v.levels[0].done + (c.levels[0].size ? ' of ' + c.levels[0].size : '');
      return v.levels.map(function (l) { return l.name + ' ' + l.current + '/' + l.size; }).join(' · ');
    }
    return 'No chart or counter yet';
  };

  /* a copy of a part ready to be knit again: same chart, counters and targets, nothing ticked off */
  /* nothing ticked off any more: same chart, counters, targets and notes */
  M.clearProgress = function (pt) {
    pt.done = false;
    pt.counters.forEach(function (k) { k.history = []; k.levels.concat(k.rows || []).forEach(function (l) { l.done = 0; }); });
    pt.measurements.forEach(function (m) { m.current = ''; });
    if (pt.chart) { pt.chart.progress = { row: 0, st: 0 }; pt.chart.history = []; delete pt.chart.vp; }
    return pt;
  };
  M.resetPart = function (pt) {
    M.clearProgress(pt);
    pt.id = M.uid();
    pt.counters.forEach(function (k) { k.id = M.uid(); });
    pt.measurements.forEach(function (m) { m.id = M.uid(); });
    return pt;
  };
  /* knit the whole pattern again: every part back to the start (time, notes, pictures and the info sheet stay) */
  M.resetProject = function (p) {
    p.parts.forEach(M.clearProgress);
    p.info.measurements.forEach(function (m) { m.current = ''; });
    if (p.status === 'done') p.status = 'active';
    return p;
  };

  /* ---- the knitting timer: on only while she says so ---- */
  M.timerRunning = function (p) { return !!(p.timer && p.timer.start); };
  M.timeSpent = function (p, now) { return (p.timeMs || 0) + (M.timerRunning(p) ? Math.max(0, now - p.timer.start) : 0); };
  M.timerStop = function (p, now) { if (M.timerRunning(p)) { p.timeMs = M.timeSpent(p, now); p.timer = null; return true; } return false; };
  /* one timer at a time: starting it for a project stops any other */
  M.timerStart = function (s, p, now) {
    s.projects.forEach(function (x) { if (x !== p) M.timerStop(x, now); });
    if (!M.timerRunning(p)) p.timer = { start: now };
  };
  M.fmtClock = function (ms) {
    var t = Math.floor(ms / 1000), hh = Math.floor(t / 3600), mm = Math.floor(t / 60) % 60, ss = t % 60;
    function z(n) { return (n < 10 ? '0' : '') + n; }
    return hh ? hh + ':' + z(mm) + ':' + z(ss) : mm + ':' + z(ss);
  };

  /* ---- yarn stash ---- */
  M.newStashYarn = function () { return M.fixStashYarn({ id: M.uid(), created: Date.now() }); };
  M.fixStashYarn = function (y) {
    ['name', 'brand', 'colorway', 'weight', 'fiber', 'yards', 'skeins', 'notes'].forEach(function (k) { y[k] = y[k] || ''; });
    y.hex = y.hex || '#c9b8a6'; y.photo = y.photo || null; y.rating = y.rating || 0;
    y.state = y.state || 'have';             // have | want | used
    return y;
  };
  /* every stored picture something still points at */
  M.imageIds = function (s) {
    var ids = {};
    s.projects.forEach(function (p) {
      if (p.cover) ids[p.cover] = 1;
      if (p.finish && p.finish.photo) ids[p.finish.photo] = 1;
      p.parts.forEach(function (pt) {
        if (pt.chart && pt.chart.imgId) ids[pt.chart.imgId] = 1;
        pt.counters.forEach(function (c) { if (c.clip && c.clip.imgId) ids[c.clip.imgId] = 1; });
      });
    });
    (s.stash || []).forEach(function (y) { if (y.photo) ids[y.photo] = 1; });
    return Object.keys(ids);
  };
  /* "Sleeve" → "Sleeve 2" → "Sleeve 3", skipping names already used */
  M.nextName = function (name, taken) {
    var m = /^(.*?)(?:\s+(\d+))?$/.exec(name), base = m[1], n = m[2] ? parseInt(m[2], 10) : 1, out;
    do { n++; out = base + ' ' + n; } while (taken.indexOf(out) >= 0);
    return out;
  };
  M.pdfInUse = function (s, id) {
    return s.projects.some(function (p) { return p.pdfs.some(function (d) { return d.id === id; }); });
  };
  /* parts of a project that have a chart, in order */
  M.chartParts = function (p) { return p.parts.filter(function (pt) { return !!pt.chart; }); };
  /* what the row tracker beside the pattern follows for a part: its chart, else its first unfinished counter */
  M.tracker = function (pt) {
    if (!pt) return null;
    if (pt.chart) return { kind: 'chart', chart: pt.chart };
    for (var i = 0; i < pt.counters.length; i++) if (!M.counterComplete(pt.counters[i])) return { kind: 'counter', counter: pt.counters[i] };
    return pt.counters.length ? { kind: 'counter', counter: pt.counters[0] } : null;
  };
  M.imageInUse = function (s, imgId) { return M.imageIds(s).indexOf(imgId) >= 0; };

  M.fmtTime = function (ms) {
    var m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    if (h) return h + 'h ' + (m % 60) + 'm';
    return m + 'm';
  };
  M.fmtNum = function (n, d) { if (n === null || n === undefined || isNaN(n)) return ''; var f = Math.pow(10, d || 0); return String(Math.round(n * f) / f); };

  M.clone = clone;
  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.Model = M;
})(this);
