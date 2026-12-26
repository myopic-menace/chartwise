/* The knitting screen: the chart with the current row lit like a lantern, colour runs, and check-off controls. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native;
  var imgCache = {};

  function loadImage(ch) {
    if (!ch.imgId) return Promise.resolve(null);
    if (imgCache[ch.imgId]) return Promise.resolve(imgCache[ch.imgId]);
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () { imgCache[ch.imgId] = im; res(im); };
      im.onerror = function () { res(null); };
      im.src = N.imageUrl(ch.imgId);
    });
  }
  root.Knit = { forget: function (id) { delete imgCache[id]; } };

  App.Screens.knit = function (params) {
    var S = App.S, p = M.findProject(S, params.p), pt = M.findPart(p, params.part), ch = pt && pt.chart;
    if (!ch) { setTimeout(App.back); return h('div'); }
    var g = ch.grid, symbols = M.isSymbols(ch), mode = S.settings.mode || 'row';
    function twoYarns() { return symbols && M.yarnsOf(ch.palette).length > 1; }
    if (mode === 'yarn' && !twoYarns()) mode = 'run';
    var el = h('div.knit');
    S.last = { p: p.id, part: pt.id };
    ch.notes = ch.notes || {};

    /* ---- top ---- */
    el.appendChild(App.topbar(h('div.row.tb', [App.backBtn(), h('div.icon-btn')]), h('div.title', ch.name || pt.name), App.topRight(p, pt, function () { setup(); })));
    // more than one chart in the project: hop between them here, each keeps its own place
    var charts = M.chartParts(p), strip = null;
    function chartSub(x) { return M.chartDone(x.chart) ? 'done' : 'row ' + (x.chart.progress.row + 1); }
    if (charts.length > 1) {
      strip = App.switcher(charts, pt, chartSub, function (x) { App.go('knit', { p: p.id, part: x.id }, { replace: true, dir: 'swap' }); });
      el.appendChild(strip);
    }
    var stats = h('div.stats');
    el.appendChild(stats);
    el.appendChild(h('div.center', { style: { margin: '-2px 0 8px' } }, App.timerChip(p, '.slim')));

    /* ---- stage ---- */
    var canvas = h('canvas'), stage = h('div.stage', [canvas, h('div.zoomhint', [
      h('button', { 'aria-label': 'Zoom out', onclick: function () { zoomAtRow(1 / 1.5); } }, icon('zoomOut')),
      h('button', { 'aria-label': 'Zoom in', onclick: function () { zoomAtRow(1.5); } }, icon('zoomIn')),
      h('button', { 'aria-label': 'Fit the whole row', onclick: function () { fit(true); } }, icon('fit')),
    ])]);
    el.appendChild(stage);
    if (!S.settings.knitHint) {
      var hint = h('div.hint', [
        h('ul', [h('li', 'Tap a stitch in the glowing row to check off up to it.'), h('li', 'Hold any row to jump there or leave yourself a note.'), h('li', 'Pinch or double-tap to zoom, drag to move around.')]),
        h('button.btn.small.primary', { onclick: function () { S.settings.knitHint = true; App.saveSoon(); hint.remove(); } }, 'Got it'),
      ]);
      stage.appendChild(hint);
    }
    var noteEl = h('div.rownote', { style: { display: 'none' } }), dirnote = h('div.dirnote'), runsEl = h('div.runs');
    var nowEl = h('div.nowst', { style: { display: 'none' } });
    el.appendChild(noteEl);
    el.appendChild(nowEl);
    el.appendChild(runsEl);
    el.appendChild(dirnote);

    /* ---- controls ---- */
    var primary = h('button.btn.primary'), controls = h('div.controls');
    var segEl = UI.seg([['row', 'Row'], ['run', symbols ? 'Symbols' : 'Colours'], twoYarns() ? ['yarn', 'Colours'] : null, ['stitch', 'Stitch']].filter(Boolean), mode, function (m) { mode = m; S.settings.mode = m; App.saveSoon(); update(); draw(); });
    controls.appendChild(segEl);
    function stepBack() { if (M.chartBack(ch, mode)) { N.haptic('tick'); changed(); } }
    function advance() {
      if (M.chartDone(ch)) return;
      var ev = M.chartAdvance(ch, mode);
      App.worked(p);
      N.haptic(ev === 'row' || ev === 'done' ? 'success' : 'tap');
      changed();
      if (ev === 'done') finished();
    }
    function finished() { UI.toast('Chart finished'); UI.sparkle(primary); Sky.shoot(); }
    controls.appendChild(h('div.go', [
      h('button.icon-btn', { 'aria-label': 'Step back', onclick: stepBack }, icon('back')),
      primary,
      h('button.icon-btn', { 'aria-label': 'Undo', onclick: function () { if (M.chartUndo(ch)) { N.haptic('tick'); changed(); UI.toast('Undone'); } } }, icon('undo')),
    ]));
    el.appendChild(controls);
    primary.addEventListener('click', function () { if (M.chartDone(ch)) App.back(); else advance(); });
    App.keys = { up: advance, down: stepBack };

    /* ---- view transform: world = chart image pixels ---- */
    var img = null, W = 0, H = 0, dpr = 1, vp = ch.vp || null, anim = 0;
    function stageSize() {
      var r = stage.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 3);
      W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    function gridW() { return g.cols * g.cw; }
    function fitScale() { var pad = 14; return Math.min((W - pad * 2) / gridW(), (H - pad * 2) / (g.rows * g.ch) * 4); }
    /* whole row across the screen */
    function fit(animate) {
      var s = fitScale(), target = { s: s, tx: clampX(0, s), ty: 0 };
      target.ty = rowCenterTy(s);
      if (animate) animateTo(target); else { vp = target; draw(); }
    }
    /* the point the chart should stay centred on: the next stitch (or the start of the row) */
    function anchor() {
      var r = Math.min(ch.progress.row, g.rows - 1), st = M.rowStitches(ch, r), n = st[Math.min(ch.progress.st, st.length - 1)];
      var col = n ? n.col : (M.rowDir(ch, r) === 'rtl' ? g.cols - 1 : 0);
      return { wx: g.x0 + (col + 0.5) * g.cw, wy: g.y0 + (g.rows - 1 - r + 0.5) * g.ch };
    }
    /* centre on where she is at scale s (first open: stitches about 18 px so they are easy to read and tap) */
    function centre(s) {
      vp = { s: s, tx: 0, ty: rowCenterTy(s) };
      vp.tx = clampX(W / 2 - anchor().wx * s, s);
      draw();
    }
    function rowCenterTy(s) {
      var r = Math.min(ch.progress.row, g.rows - 1), imgRow = g.rows - 1 - r, cy = g.y0 + (imgRow + 0.5) * g.ch;
      var t = H * 0.56 - cy * s;
      var top = 14 - g.y0 * s, bottom = H - 14 - (g.y0 + g.rows * g.ch) * s;
      if (g.rows * g.ch * s < H - 28) return (H - g.rows * g.ch * s) / 2 - g.y0 * s;
      return Math.max(bottom, Math.min(top, t));
    }
    function follow() {
      if (!S.settings.follow || !vp) return;
      var r = Math.min(ch.progress.row, g.rows - 1), imgRow = g.rows - 1 - r, y = vp.ty + (g.y0 + imgRow * g.ch) * vp.s, hh = g.ch * vp.s;
      var target = { s: vp.s, tx: vp.tx, ty: rowCenterTy(vp.s) };
      // horizontally, keep the next stitch in view when zoomed in
      var nxt = M.rowStitches(ch, ch.progress.row)[ch.progress.st];
      if (nxt && gridW() * vp.s > W) {
        var x = vp.tx + (g.x0 + (nxt.col + 0.5) * g.cw) * vp.s;
        if (x < W * 0.15 || x > W * 0.85) target.tx = vp.tx + (W * 0.5 - x);
        target.tx = clampX(target.tx, vp.s);
      }
      if (y < H * 0.2 || y + hh > H * 0.85 || Math.abs(target.tx - vp.tx) > 1) animateTo(target);
    }
    function clampX(tx, s) {
      var gw = gridW() * s;
      if (gw <= W - 20) return (W - gw) / 2 - g.x0 * s;
      return Math.min(40 - g.x0 * s, Math.max(W - 40 - (g.x0 * s + gw), tx));
    }
    function animateTo(t) {
      cancelAnimationFrame(anim);
      if (!S.settings.motion || !vp) { vp = t; draw(); return; }
      var from = { s: vp.s, tx: vp.tx, ty: vp.ty }, t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, (now - t0) / 260), e = 1 - Math.pow(1 - k, 3);
        vp = { s: from.s + (t.s - from.s) * e, tx: from.tx + (t.tx - from.tx) * e, ty: from.ty + (t.ty - from.ty) * e };
        draw();
        if (k < 1) anim = requestAnimationFrame(step);
      })(t0);
    }
    function zoomAtRow(f) {
      if (!vp) return;
      var a = anchor(), x = vp.tx + a.wx * vp.s, y = vp.ty + a.wy * vp.s;
      zoomBy(f, Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y)), true);
    }
    function zoomBy(f, cx, cy, recenter) {
      if (!vp) return;
      cx = cx === undefined ? W / 2 : cx; cy = cy === undefined ? H / 2 : cy;
      var s = Math.max(0.05, Math.min(vp.s * f, 60 / Math.min(g.cw, g.ch) * 2));
      var wx = (cx - vp.tx) / vp.s, wy = (cy - vp.ty) / vp.s;
      var t = { s: s, tx: cx - wx * s, ty: cy - wy * s };
      if (recenter) { t.ty = rowCenterTy(s); t.tx = clampX(W / 2 - wx * s, s); }
      animateTo(t);
    }

    /* ---- the clean grid is painted once into a small picture, then just stretched: fast even for huge charts ---- */
    var cleanCv = null;
    function cleanPicture() {
      if (cleanCv) return cleanCv;
      var cs = Math.max(1, Math.min(symbols ? 40 : 10, Math.floor(4096 / Math.max(g.cols, g.rows))));
      cleanCv = document.createElement('canvas'); cleanCv.width = g.cols * cs; cleanCv.height = g.rows * cs;
      var x = cleanCv.getContext('2d');
      for (var r = 0; r < g.rows; r++) for (var c = 0; c < g.cols; c++) {
        var pal = ch.palette[M.cellAt(ch, c, r)];
        if (!pal) continue;
        x.fillStyle = pal.noStitch ? 'rgba(255,255,255,.04)' : pal.hex;
        x.fillRect(c * cs, r * cs, cs, cs);
        if (symbols && !pal.noStitch) UI.drawSymbol(x, pal, c * cs, r * cs, cs, cs);
      }
      return cleanCv;
    }

    /* ---- the lantern glides from row to row ---- */
    var lanRow = Math.min(ch.progress.row, g.rows - 1), lanAnim = 0;
    function glideLantern() {
      var to = Math.min(ch.progress.row, g.rows - 1), from = lanRow;
      cancelAnimationFrame(lanAnim);
      if (!S.settings.motion || from === to || Math.abs(to - from) > 6) { lanRow = to; return; }
      var t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, (now - t0) / 240), e = 1 - Math.pow(1 - k, 3);
        lanRow = from + (to - from) * e;
        draw();
        if (k < 1) lanAnim = requestAnimationFrame(step);
      })(t0);
    }

    /* ---- drawing ---- */
    var raf = 0;
    function draw() { if (!raf) raf = requestAnimationFrame(paint); }
    function paint() {
      raf = 0;
      if (!vp || !W) return;
      var x = canvas.getContext('2d'), c, r, i;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, W, H);
      x.save();
      x.translate(vp.tx, vp.ty); x.scale(vp.s, vp.s);
      var cpx = Math.min(g.cw, g.ch) * vp.s, lw = 1 / vp.s, gx0 = g.x0, gw = gridW(), gh = g.rows * g.ch;
      // the part of the grid that is on screen
      var c0 = Math.max(0, Math.floor((-vp.tx / vp.s - g.x0) / g.cw)), c1 = Math.min(g.cols, Math.ceil(((W - vp.tx) / vp.s - g.x0) / g.cw));
      var r0 = Math.max(0, Math.floor((-vp.ty / vp.s - g.y0) / g.ch)), r1 = Math.min(g.rows, Math.ceil(((H - vp.ty) / vp.s - g.y0) / g.ch));
      if (ch.view === 'original' && img) {
        x.imageSmoothingEnabled = vp.s < 2; x.imageSmoothingQuality = 'high';
        x.drawImage(img, 0, 0);
      } else {
        x.imageSmoothingEnabled = symbols; x.imageSmoothingQuality = 'high';
        x.drawImage(cleanPicture(), g.x0, g.y0, gw, gh);
        if (cpx > 5 && c1 > c0 && r1 > r0) {
          x.strokeStyle = 'rgba(20,26,40,.45)'; x.lineWidth = lw; x.beginPath();
          for (c = c0; c <= c1; c++) { x.moveTo(g.x0 + c * g.cw, g.y0 + r0 * g.ch); x.lineTo(g.x0 + c * g.cw, g.y0 + r1 * g.ch); }
          for (r = r0; r <= r1; r++) { x.moveTo(g.x0 + c0 * g.cw, g.y0 + r * g.ch); x.lineTo(g.x0 + c1 * g.cw, g.y0 + r * g.ch); }
          x.stroke();
          // heavier lines every 10 stitches and rows, counted from the bottom right like a printed chart
          x.strokeStyle = 'rgba(20,26,40,.8)'; x.lineWidth = 2 * lw; x.beginPath();
          for (c = g.cols; c >= 0; c -= 10) if (c >= c0 && c <= c1) { x.moveTo(g.x0 + c * g.cw, g.y0 + r0 * g.ch); x.lineTo(g.x0 + c * g.cw, g.y0 + r1 * g.ch); }
          for (r = g.rows; r >= 0; r -= 10) if (r >= r0 && r <= r1) { x.moveTo(g.x0 + c0 * g.cw, g.y0 + r * g.ch); x.lineTo(g.x0 + c1 * g.cw, g.y0 + r * g.ch); }
          x.stroke();
        }
        // row numbers beside the chart
        if (g.ch * vp.s > 9) {
          x.fillStyle = 'rgba(242,234,223,.7)'; x.font = (Math.min(g.ch * 0.7, 11 / vp.s)) + 'px sans-serif'; x.textBaseline = 'middle';
          for (r = r0; r < r1; r++) { var rn = g.rows - r; if (rn % 5 === 0 || rn === 1 || rn === ch.progress.row + 1) x.fillText(String(rn), g.x0 + gw + 4 * lw, g.y0 + (r + 0.5) * g.ch); }
        }
      }
      var cur = ch.progress.row, done = M.chartDone(ch);
      // finished rows sink into the dark; rows still to come are slightly dimmed
      if (cur > 0) {
        var yTop = g.y0 + (g.rows - Math.min(cur, g.rows)) * g.ch;
        x.fillStyle = 'rgba(5,8,16,.64)'; x.fillRect(gx0, yTop, gw, Math.min(cur, g.rows) * g.ch);
      }
      // rows with a note carry a small amber dot at the left edge
      for (var key in ch.notes) {
        var nr = parseInt(key, 10), nImg = g.rows - 1 - nr;
        if (!ch.notes[key] || nImg < r0 - 1 || nImg > r1) continue;
        var away = !done && nr === cur && M.rowDir(ch, cur) === 'ltr' ? 26 : 9;   // clear of the direction arrow
        x.fillStyle = '#edb57e'; x.beginPath(); x.arc(gx0 - away * lw, g.y0 + (nImg + 0.5) * g.ch, Math.min(4.5 * lw, g.ch * 0.42), 0, Math.PI * 2); x.fill();
      }
      if (!done) {
        var imgRow = g.rows - 1 - cur, ry = g.y0 + imgRow * g.ch;
        if (imgRow > 0) { x.fillStyle = 'rgba(5,8,16,.22)'; x.fillRect(gx0, g.y0, gw, imgRow * g.ch); }
        var st = M.rowStitches(ch, cur), at = ch.progress.st, curRep = st[at] ? st[at].rep : 0;
        // stitches already worked in this row (in this repeat)
        x.fillStyle = 'rgba(5,8,16,.6)';
        for (i = 0; i < at; i++) if (st[i].rep === curRep) x.fillRect(g.x0 + st[i].col * g.cw, ry, g.cw, g.ch);
        // the current colour run
        var cr = M.currentRun(ch, mode);
        if (cr && mode !== 'row') {
          x.fillStyle = 'rgba(237,181,126,.95)';
          for (i = Math.max(at, cr.run.start); i < cr.run.end; i++) if (st[i].rep === curRep) x.fillRect(g.x0 + st[i].col * g.cw + g.cw * 0.12, ry + g.ch + 1.5 * lw, g.cw * 0.76, Math.max(2.5 * lw, g.ch * 0.14));
        }
        // the lantern: a warm glow around the current row (it glides when the row changes)
        var ly = g.y0 + (g.rows - 1 - lanRow) * g.ch;
        x.save();
        x.shadowColor = 'rgba(237,181,126,.85)'; x.shadowBlur = 14;
        x.strokeStyle = '#edb57e'; x.lineWidth = Math.max(2 * lw, g.ch * 0.08);
        x.strokeRect(gx0 - x.lineWidth / 2, ly - x.lineWidth / 2, gw + x.lineWidth, g.ch + x.lineWidth);
        x.restore();
        // the next stitch
        if (st[at] && mode !== 'row') {
          x.strokeStyle = '#fff6ea'; x.lineWidth = Math.max(1.5 * lw, g.cw * 0.09);
          x.strokeRect(g.x0 + st[at].col * g.cw + x.lineWidth / 2, ry + x.lineWidth / 2, g.cw - x.lineWidth, g.ch - x.lineWidth);
        }
        // knitting direction
        var rtl = M.rowDir(ch, cur) === 'rtl', ay = ly + g.ch / 2, ax = rtl ? gx0 + gw + 6 * lw : gx0 - 6 * lw, sz = Math.min(g.ch * 0.7, 14 * lw);
        x.fillStyle = '#edb57e'; x.beginPath();
        if (rtl) { x.moveTo(ax + sz, ay - sz / 2); x.lineTo(ax, ay); x.lineTo(ax + sz, ay + sz / 2); }
        else { x.moveTo(ax - sz, ay - sz / 2); x.lineTo(ax, ay); x.lineTo(ax - sz, ay + sz / 2); }
        x.fill();
      }
      x.restore();
    }

    /* ---- text around the chart ---- */
    var statEls = null, lastRow = -1, runKey = '', chips = [];
    function update() {
      var done = M.chartDone(ch), row = ch.progress.row, len = done ? 0 : M.rowLength(ch, row);
      var st = done ? [] : M.rowStitches(ch, row), reps = Math.max(1, ch.opts.repeats | 0);
      if (!statEls) {
        statEls = [0, 1, 2].map(function () { var v = h('div.v'), l = h('div.l'); stats.appendChild(h('div.stat.glass', [v, l])); return { v: v, l: l }; });
      }
      function stat(i, v, l) { statEls[i].v.innerHTML = ''; UI.add(statEls[i].v, v); statEls[i].l.textContent = l; }
      stat(0, done ? ['✓'] : [String(row + 1), h('small', ' / ' + g.rows)], 'Row');
      stat(1, done ? ['–'] : [String(ch.progress.st), h('small', ' / ' + len)], reps > 1 && st[ch.progress.st] ? 'Stitch · rep ' + (st[ch.progress.st].rep + 1) + '/' + reps : 'Stitches');
      stat(2, [String(Math.floor(M.chartFraction(ch) * 100)), h('small', '%')], 'Chart done');
      if (strip && strip.sub) strip.sub.textContent = chartSub(pt);
      if (lastRow >= 0 && lastRow !== row) { var bv = statEls[0].v; bv.classList.remove('bump'); void bv.offsetWidth; bv.classList.add('bump'); }
      lastRow = row;

      var note = !done && ch.notes[row];
      noteEl.style.display = note ? '' : 'none';
      if (note) { noteEl.innerHTML = ''; UI.add(noteEl, [icon('flag'), h('span', note)]); }

      dirnote.innerHTML = '';
      nowEl.style.display = 'none';
      if (done) {
        runsEl.innerHTML = ''; runKey = ''; chips = [];
        runsEl.appendChild(h('div.finished.grow', 'Every row is knit. Well done.'));
        primary.textContent = 'Back to ' + pt.name;
        return;
      }
      var runs = M.rowRuns(ch, row, mode), cr = M.currentRun(ch, mode), byYarn = M.byYarn(ch, mode), fmax = S.settings.floatMax || 5, longest = 0, curEl = null;
      // the chips for a row are built once; while she works along the row they only change state, so they can animate
      var key = row + '|' + runs.length + '|' + reps + '|' + (ch.opts.flat ? 1 : 0) + '|' + (ch.opts.ws1 ? 1 : 0) + '|' + fmax + '|' + mode.charAt(0) + '|' + ch.palette.map(function (q) { return q.hex + q.name + (q.noStitch ? 'n' : '') + (q.yarn || '') + (q.draw || ''); }).join(',');
      if (key !== runKey) {
        runKey = key; runsEl.innerHTML = '';
        chips = runs.map(function (rn) {
          var pal = ch.palette[rn.color], left = h('span.left');
          var tag = byYarn ? yarnName(pal) : symbols ? M.palLabel(pal) : pal.name;
          var chip = h('button.run' + (rn.count > fmax && (!symbols || byYarn) ? '.float' : ''), { 'aria-label': rn.count + ' ' + tag,
            onclick: function () { M.chartSet(ch, row, rn.end); N.haptic('tap'); App.worked(p); changed(); if (M.chartDone(ch)) finished(); } },
            [symbols && !byYarn ? UI.symbolTile(pal, 28) : h('i', { style: { background: pal.hex } }), String(rn.count), symbols && !byYarn && pal.name ? h('span.tag', pal.name) : null, left]);
          runsEl.appendChild(chip);
          return { el: chip, left: left };
        });
      }
      runs.forEach(function (rn, i) {
        var isCur = cr && cr.index === i, c = chips[i];
        if (!symbols) longest = Math.max(longest, rn.count);
        c.el.classList.toggle('done', rn.end <= ch.progress.st);
        c.el.classList.toggle('cur', !!isCur);
        c.left.textContent = isCur && cr.left !== rn.count ? cr.left + ' left' : '';
        if (isCur) curEl = c.el;
      });
      if (twoYarns()) longest = M.longestFloat(ch, row);
      // what the next stitch is, in her words
      if (symbols && cr && (mode !== 'row' || ch.progress.st > 0)) {
        var np = ch.palette[st[ch.progress.st].color], sr = mode === 'run' ? cr : M.currentRun(ch, 'run'), nx = sr.next && ch.palette[sr.next.color];
        nowEl.innerHTML = ''; nowEl.style.display = '';
        UI.add(nowEl, [UI.symbolTile(np, 40), h('div.grow', [h('div.what', M.palLabel(np)), h('div.sub', [np.yarn, sr.left > 1 ? sr.left + ' in a row' : ''].filter(Boolean).join(' · '))]),
          nx ? h('div.then', [h('span', 'then ' + (sr.next.count > 1 ? sr.next.count + ' ' : '')), UI.symbolTile(nx, 24)]) : null]);
      }
      if (curEl) requestAnimationFrame(function () { runsEl.scrollTo({ left: curEl.offsetLeft - runsEl.clientWidth / 2 + curEl.offsetWidth / 2, behavior: S.settings.motion ? 'smooth' : 'auto' }); });
      var rtl = M.rowDir(ch, row) === 'rtl';
      dirnote.appendChild(h('span', rtl ? '← Knit right to left' : 'Knit left to right →'));
      if (longest > fmax) dirnote.appendChild(h('span.warn', 'Float of ' + longest + ' sts: catch it'));
      else dirnote.appendChild(h('span', symbols && !byYarn ? (runs.length === 1 ? 'One symbol all the way' : 'Changes ' + (runs.length - 1) + (runs.length === 2 ? ' time' : ' times')) : runs.length === 1 ? 'One colour' : runs.length + ' colour runs'));
      if (mode === 'row') primary.textContent = 'Finish row ' + (row + 1);
      else if (mode === 'run' && cr && symbols) primary.textContent = (cr.left > 1 ? cr.left + ' × ' : '') + M.palLabel(ch.palette[cr.run.color]);
      else if (mode === 'yarn' && cr) primary.textContent = 'Knit ' + cr.left + ' ' + yarnName(ch.palette[cr.run.color]);
      else if (mode === 'run' && cr) primary.textContent = 'Knit ' + cr.left + ' ' + ch.palette[cr.run.color].name;
      else primary.textContent = '+1 stitch';
    }
    function yarnName(pal) { var ys = M.yarnsOf(ch.palette); for (var i = 0; i < ys.length; i++) if (ys[i].hex === pal.hex) return ys[i].name || (i ? 'Yarn ' + (i + 1) : 'Main yarn'); return ''; }
    // after a change to which cells count as stitches, keep her place inside the row's new length
    function reflow() { cleanCv = null; M.chartSet(ch, ch.progress.row, ch.progress.st); ch.history.pop(); changed(); }
    /* a square the app read wrong, fixed from here */
    function fixSquare(cell) {
      var at = cell.imgRow * g.cols + cell.col, before = ch.cells, place = Object.assign({}, ch.progress), had = ch.palette.length;
      function put(from, to, k) {
        if (k < 0) return;
        ch.cells = ch.cells.slice(0, from) + new Array(to - from + 2).join(k.toString(36)) + ch.cells.slice(to + 1);
        reflow();
        UI.toast('Square changed', { label: 'Undo', run: function () { ch.cells = before; ch.palette.length = had; ch.progress = place; cleanCv = null; changed(); } });
      }
      SymbolsUI.square({ palette: ch.palette, k: M.cellAt(ch, cell.col, cell.imgRow), symbols: symbols, title: 'Row ' + (cell.row + 1) + ', stitch ' + (g.cols - cell.col),
        set: function (k) { put(at, at, k); },
        add: function (pal) { ch.palette.push(pal); return ch.palette.length - 1; },
        edge: function (side) { var r0 = cell.imgRow * g.cols, k = SymbolsUI.outside(ch.palette, symbols); if (side === 'left') put(r0, at, k); else put(at, r0 + g.cols - 1, k); } });
    }
    function changed() { App.touch(p); update(); glideLantern(); draw(); follow(); }

    /* ---- gestures: drag to pan, pinch to zoom, tap a stitch, hold a row to jump ---- */
    var ptrs = {}, gest = null, lastTap = 0, holdTimer = 0;
    function local(e) { var r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.zoomhint') || e.target.closest('.hint')) return;
      stage.setPointerCapture(e.pointerId);
      ptrs[e.pointerId] = local(e);
      var ids = Object.keys(ptrs);
      if (ids.length === 1) {
        var pt0 = ptrs[ids[0]];
        gest = { kind: 'pan', start: pt0, vp: Object.assign({}, vp), t: Date.now(), moved: false };
        clearTimeout(holdTimer);
        holdTimer = setTimeout(function () { if (gest && !gest.moved && gest.kind === 'pan') { var cell = hit(pt0); if (cell) { gest.kind = 'held'; N.haptic('tap'); rowMenu(cell); } } }, 520);
      } else if (ids.length === 2) {
        clearTimeout(holdTimer);
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        gest = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, vp: Object.assign({}, vp), moved: true };
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!ptrs[e.pointerId] || !gest) return;
      ptrs[e.pointerId] = local(e);
      var ids = Object.keys(ptrs);
      if (gest.kind === 'pan' && ids.length === 1) {
        var q = ptrs[ids[0]], dx = q.x - gest.start.x, dy = q.y - gest.start.y;
        if (!gest.moved && Math.hypot(dx, dy) < 8) return;
        gest.moved = true; clearTimeout(holdTimer); cancelAnimationFrame(anim);
        vp = { s: gest.vp.s, tx: gest.vp.tx + dx, ty: gest.vp.ty + dy }; draw();
      } else if (gest.kind === 'pinch' && ids.length >= 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        var s = Math.max(0.05, Math.min(gest.vp.s * d / gest.d, 120 / Math.min(g.cw, g.ch)));
        var wx = (gest.c.x - gest.vp.tx) / gest.vp.s, wy = (gest.c.y - gest.vp.ty) / gest.vp.s;
        cancelAnimationFrame(anim);
        vp = { s: s, tx: c.x - wx * s, ty: c.y - wy * s }; draw();
      }
    });
    function end(e) {
      if (!ptrs[e.pointerId]) return;
      var q = ptrs[e.pointerId];
      delete ptrs[e.pointerId];
      clearTimeout(holdTimer);
      if (!gest) return;
      if (Object.keys(ptrs).length) { if (gest.kind === 'pinch') { var id = Object.keys(ptrs)[0]; gest = { kind: 'pan', start: ptrs[id], vp: Object.assign({}, vp), moved: true }; } return; }
      if (e.type === 'pointerup' && gest.kind === 'pan' && !gest.moved && Date.now() - gest.t < 500) {
        var now = Date.now(), cell = hit(q);
        if (cell && cell.row === ch.progress.row && !M.chartDone(ch)) { lastTap = 0; tapStitch(cell); }   // no waiting: checking off stitches should feel instant
        else if (now - lastTap < 300) { lastTap = 0; zoomBy(vp.s * Math.min(g.cw, g.ch) < 26 ? 2.2 : 1 / 2.2, q.x, q.y); }
        else { lastTap = now; setTimeout(function () { if (lastTap === now) { lastTap = 0; if (cell) rowMenu(cell); } }, 290); }
      }
      if (vp) { ch.vp = vp; App.saveSoon(); }
      gest = null;
    }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('wheel', function (e) { e.preventDefault(); var q = local(e); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, q.x, q.y); }, { passive: false });

    function hit(q) {
      if (!vp) return null;
      var wx = (q.x - vp.tx) / vp.s, wy = (q.y - vp.ty) / vp.s, c = Math.floor((wx - g.x0) / g.cw), r = Math.floor((wy - g.y0) / g.ch);
      if (c < 0 || c >= g.cols || r < 0 || r >= g.rows) return null;
      return { col: c, imgRow: r, row: g.rows - 1 - r };
    }
    function tapStitch(cell) {
      var st = M.rowStitches(ch, cell.row), at = ch.progress.st, rep = st[at] ? st[at].rep : (st.length ? st[st.length - 1].rep : 0);
      var idx = M.stitchIndex(ch, cell.row, cell.col, rep);
      if (idx < 0) return;
      // tapping the next stitch or beyond marks up to it; tapping a worked one un-marks back to it
      M.chartSet(ch, cell.row, idx + 1 > at ? idx + 1 : idx);
      N.haptic('tap'); App.worked(p); changed();
      if (M.chartDone(ch)) finished();
    }
    function rowMenu(cell) {
      var row = cell.row, has = ch.notes[row], here = row === ch.progress.row;
      UI.menu('Row ' + (row + 1), [
        here && !ch.progress.st ? null : { icon: 'rows', label: here ? 'Start this row over' : 'Start row ' + (row + 1) + ' here', sub: here ? null : row < ch.progress.row ? 'Rows above it are unmarked' : 'Rows below it are marked as knit', run: function () { M.chartSet(ch, row, 0); N.haptic('success'); changed(); } },
        { icon: 'flag', label: has ? 'Edit the note' : 'Add a note to this row', sub: has || 'A reminder that shows up when you reach it', run: function () {
          UI.prompt('Note for row ' + (row + 1), has || '', 'Save', 'e.g. place thumb stitches on waste yarn').then(function (t) {
            if (t === null) return;
            if (t) ch.notes[row] = t; else delete ch.notes[row];
            App.touch(p); update(); draw();
          });
        } },
        { icon: 'edit', label: 'Change this square', sub: 'If the app read stitch ' + (g.cols - cell.col) + ' wrong', run: function () { fixSquare(cell); } },
        has ? { icon: 'trash', label: 'Remove the note', danger: true, run: function () { delete ch.notes[row]; App.touch(p); update(); draw(); } } : null,
      ]);
    }

    /* ---- chart setup sheet ---- */
    function setup() {
      UI.sheet(function (close) {
        var body = [];
        body.push(h('h3', 'Chart setup'));
        body.push(UI.field('Name', h('input.input', { value: ch.name || '', placeholder: 'Main chart', oninput: function (e) { ch.name = e.target.value; el.querySelector('.topbar .title').textContent = ch.name || pt.name; App.saveSoon(); } })));
        body.push(h('div.field', [h('span', 'How it\'s knit'), UI.seg([['round', 'In the round'], ['flat', 'Flat']], ch.opts.flat ? 'flat' : 'round', function (v) { ch.opts.flat = v === 'flat'; reflow(); })]));
        body.push(UI.toggle('Row 1 is a wrong-side row', !!ch.opts.ws1, function (on) { ch.opts.ws1 = on; reflow(); }, 'Only matters when knitting flat'));
        body.push(h('div.toggle', [h('div', [h('div', 'Repeats around'), h('div.sub', 'How many times the chart goes across a row')]), UI.stepper(Math.max(1, ch.opts.repeats | 0), 1, 40, function (n) { ch.opts.repeats = n; reflow(); })]));
        body.push(h('div.field', { style: { marginTop: '10px' } }, [h('span', 'Show the chart as'), UI.seg([['original', 'The original'], ['clean', 'Clean grid']], ch.view, function (v) { ch.view = v; App.saveSoon(); draw(); })]));
        if (symbols) {
          var syms = h('div'), yarns = h('div');
          var o = { changed: function (structure) { if (structure) reflow(); else { cleanCv = null; App.touch(p); App.saveSoon(); update(); draw(); } }, closed: fillSyms };
          fillSyms();
          body.push(h('h3', { style: { fontSize: 'calc(20px * var(--fs))', marginTop: '22px' } }, 'Symbols'), syms, h('h3', { style: { fontSize: 'calc(20px * var(--fs))', marginTop: '22px' } }, 'Yarns'), yarns);
        }
        function fillSyms() { syms.innerHTML = ''; yarns.innerHTML = ''; syms.appendChild(SymbolsUI.list(ch.palette, o)); yarns.appendChild(SymbolsUI.yarns(ch.palette, function (picked) { o.changed(); if (picked) fillSyms(); })); }
        if (!symbols) body.push(h('h3', { style: { fontSize: 'calc(20px * var(--fs))', marginTop: '22px' } }, 'Colours'));
        if (!symbols) ch.palette.forEach(function (pal) {
          var sw = h('div.sw' + (pal.noStitch ? '.ns' : ''), { style: { background: pal.hex } }, h('input', { type: 'color', value: pal.hex, 'aria-label': 'Colour', oninput: function (e) { pal.hex = e.target.value; sw.style.background = pal.hex; cleanCv = null; App.saveSoon(); update(); draw(); } }));
          body.push(h('div.palrow', [sw, h('input.input.grow', { value: pal.name, 'aria-label': 'Colour name', oninput: function (e) { pal.name = e.target.value; App.saveSoon(); update(); } }),
            h('button.chip' + (pal.noStitch ? '.on' : ''), { onclick: function () { pal.noStitch = !pal.noStitch; this.classList.toggle('on', pal.noStitch); sw.classList.toggle('ns', pal.noStitch); reflow(); } }, 'No stitch')]));
        });
        body.push(h('div', { style: { height: '14px' } }));
        body.push(h('button.menu-item', { onclick: function () { close(); Importer.adjust(p, pt); } }, [icon('chart'), h('div.grow', ['Adjust the grid', h('small', 'Fix the edges or stitch count, or switch between colours and symbols')])]));
        body.push(h('button.menu-item', { onclick: function () { close(); UI.confirm('Start the chart over?', 'All rows are unmarked. Undo brings it back.', 'Start over').then(function (ok) { if (ok) { M.chartSet(ch, 0, 0); changed(); } }); } }, [icon('undo'), 'Start over']));
        return body;
      });
    }

    /* ---- lifecycle ---- */
    function comfy() { return Math.max(fitScale(), 18 / g.cw); }
    var ro = new ResizeObserver(function () {
      stageSize();
      if (!W) return;
      if (!vp) centre(comfy()); else { vp.tx = clampX(vp.tx, vp.s); draw(); follow(); }   // the line under the chart may just have appeared: keep her row in view
    });
    requestAnimationFrame(function () {
      update();        // first, because the lines under the chart decide how tall it is
      stageSize();
      ro.observe(stage);
      // a new chart opens at a comfortable size; one she has used before opens at her zoom, back on her row
      if (W) centre(vp ? vp.s : comfy());
      loadImage(ch).then(function (im) { img = im; if (!im && ch.view === 'original') ch.view = 'clean'; draw(); });
    });
    if (S.settings.keepAwake) N.keepAwake(true);
    root.__knit = { vp: function () { return vp; }, g: g, ch: ch };   // for tests
    return {
      el: el, dim: true,
      leave: function () { ro.disconnect(); cancelAnimationFrame(anim); cancelAnimationFrame(lanAnim); clearTimeout(holdTimer); if (vp) ch.vp = vp; App.save(); if (S.settings.keepAwake) N.keepAwake(false); },
    };
  };
})(this);
