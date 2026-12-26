/* Chartwise symbol reader: many charts say what to do with symbols (X, arrows, triangles, slashes) instead of colours.
   This finds the symbol in each square, groups squares whose symbols look alike, and finds the pattern's own key
   (small boxes with a symbol, words beside them). It never guesses what a symbol means: meanings come from the key or
   from the knitter. Pure code (no DOM), runs in the browser and in Node tests. Works on the grid found by grid.js. */
(function (root) {
  'use strict';
  var G = typeof module !== 'undefined' && module.exports ? require('./grid.js') : root.Grid;
  var S = 20;                       // a symbol is kept as an S × S picture of ink, one letter (0-9a-z) per dot
  var MAXPAL = 34;                  // squares are saved as one character each, so a chart can't have more kinds than this

  function cdiff(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); }

  /* ---------- one square ---------- */
  /* the commonest colour between two corners, as {rgb, frac, near(fn)} */
  function modal(img, x0, y0, x1, y1) {
    var b = {}, best = null, n = 0, d = img.data, W = img.width;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var i = (y * W + x) * 4, k = (d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5), q = b[k] || (b[k] = [0, 0, 0, 0]);
      q[0] += d[i]; q[1] += d[i + 1]; q[2] += d[i + 2]; q[3]++; n++;
      if (!best || q[3] > best[3]) best = q;
    }
    return best ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]] : [255, 255, 255];
  }
  /* the box in pixels of the square at (left, top, w, h), pulled in a little to stay off the grid lines */
  function inner(img, x, y, w, h, inset) {
    return [Math.max(0, Math.round(x + w * inset)), Math.max(0, Math.round(y + h * inset)),
      Math.min(img.width - 1, Math.round(x + w * (1 - inset)) - 1), Math.min(img.height - 1, Math.round(y + h * (1 - inset)) - 1)];
  }
  /* {bg, ink: Float32Array(S*S) 0..1, strength} of one square; paper = the chart's usual background */
  function readSquare(img, x, y, w, h, paper) {
    var b = inner(img, x, y, w, h, 0.09), d = img.data, W = img.width, bw = b[2] - b[0] + 1, bh = b[3] - b[1] + 1;
    var out = { bg: [255, 255, 255], ink: new Float32Array(S * S), strength: 0, col: null };
    if (bw < 3 || bh < 3) return out;
    var bg = modal(img, b[0], b[1], b[2], b[3]), px, py, i, j;
    // a filled symbol can cover more than half of its square: what's left of the paper around it is the background
    if (paper && cdiff(bg, paper) > 200) {
      var s = [0, 0, 0, 0];
      for (py = b[1]; py <= b[3]; py++) for (px = b[0]; px <= b[2]; px++) {
        i = (py * W + px) * 4;
        if (Math.abs(d[i] - paper[0]) + Math.abs(d[i + 1] - paper[1]) + Math.abs(d[i + 2] - paper[2]) < 110) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; s[3]++; }
      }
      if (s[3] > bw * bh * 0.12) bg = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    }
    out.bg = bg;
    var raw = new Float32Array(S * S), cnt = new Float32Array(S * S), top = 0, tc = null;
    // small squares are read between the pixels so every dot of the S × S picture gets a value
    var nx = Math.max(S, bw), ny = Math.max(S, bh);
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var fx = b[0] + (i + 0.5) * bw / nx - 0.5, fy = b[1] + (j + 0.5) * bh / ny - 0.5;
      var ax = Math.max(b[0], Math.floor(fx)), ay = Math.max(b[1], Math.floor(fy)), cx = Math.min(b[2], ax + 1), cy = Math.min(b[3], ay + 1), u = Math.max(0, fx - ax), v = Math.max(0, fy - ay), dd = 0, rgb = [0, 0, 0];
      for (var t = 0; t < 3; t++) {
        var val = (d[(ay * W + ax) * 4 + t] * (1 - u) + d[(ay * W + cx) * 4 + t] * u) * (1 - v) + (d[(cy * W + ax) * 4 + t] * (1 - u) + d[(cy * W + cx) * 4 + t] * u) * v;
        rgb[t] = val; dd += Math.abs(val - bg[t]);
      }
      var k = Math.min(S - 1, Math.floor(j * S / ny)) * S + Math.min(S - 1, Math.floor(i * S / nx));
      raw[k] += dd; cnt[k]++;
      if (dd > top) { top = dd; tc = rgb; }
    }
    for (i = 0; i < S * S; i++) raw[i] = cnt[i] ? raw[i] / cnt[i] : 0;
    out.strength = top; out.col = tc;
    if (top < 60) return out;
    for (i = 0; i < S * S; i++) out.ink[i] = Math.max(0, Math.min(1, (raw[i] / top - 0.18) / 0.5));
    stripEdges(out.ink);
    return out;
  }
  /* a thick chart line (every tenth row, a marked round) can reach into the square: clear full lines along its sides */
  function stripEdges(k) {
    function cover(side, n) { var s = 0; for (var i = 0; i < S; i++) s += k[at(side, n, i)]; return s / S; }
    function at(side, n, i) { return side === 0 ? n * S + i : side === 1 ? (S - 1 - n) * S + i : side === 2 ? i * S + n : i * S + S - 1 - n; }
    for (var side = 0; side < 4; side++) {
      if (cover(side, 5) > 0.62) continue;          // a filled shape resting on this side, not a line
      var last = -1;
      for (var n = 0; n < 4; n++) if (cover(side, n) > 0.72) last = n;
      if (last < 0) continue;
      for (n = 0; n <= Math.min(4, last + 1); n++) for (var i = 0; i < S; i++) k[at(side, n, i)] = 0;
    }
  }
  function mass(k) { var s = 0; for (var i = 0; i < k.length; i++) s += k[i]; return s / k.length; }
  function blur(k) {
    var t = new Float32Array(S * S), o = new Float32Array(S * S), x, y, d;
    function g(a, x, y) { return x < 0 || y < 0 || x >= S || y >= S ? 0 : a[y * S + x]; }
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) t[y * S + x] = (g(k, x - 1, y) + 2 * g(k, x, y) + g(k, x + 1, y)) / 4;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) o[y * S + x] = (g(t, x, y - 1) + 2 * g(t, x, y) + g(t, x, y + 1)) / 4;
    return o;
  }
  /* how alike two ink pictures are, 0..1: shared ink over all ink, at the best small shift */
  function alike(a, b, reach) {
    var best = 0, ma = 0, mb = 0, i;
    for (i = 0; i < S * S; i++) { ma += a[i]; mb += b[i]; }
    if (!ma || !mb) return ma === mb ? 1 : 0;
    if (Math.min(ma, mb) / Math.max(ma, mb) < 0.3) return Math.min(ma, mb) / Math.max(ma, mb);
    reach = reach === undefined ? 2 : reach;
    for (var dy = -reach; dy <= reach; dy++) for (var dx = -reach; dx <= reach; dx++) {
      var lo = 0;
      for (var y = Math.max(0, -dy); y < Math.min(S, S - dy); y++) for (var x = Math.max(0, -dx); x < Math.min(S, S - dx); x++) {
        var p = a[y * S + x], q = b[(y + dy) * S + x + dx];
        lo += p < q ? p : q;
      }
      var v = lo / (ma + mb - lo);
      if (v > best) best = v;
    }
    return best;
  }
  /* alike for two centred symbols whose pen widths may differ: how much of each lies close to the other */
  function wide(k) {
    var o = new Float32Array(S * S);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var m = 0;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 4 && x + dx >= 0 && y + dy >= 0 && x + dx < S && y + dy < S) m = Math.max(m, k[(y + dy) * S + x + dx]);
      o[y * S + x] = m;
    }
    return o;
  }
  function likeness(a, b) {
    var wa = a.w || (a.w = wide(a)), wb = b.w || (b.w = wide(b)), ma = 0, mb = 0, sa = 0, sb = 0;
    for (var i = 0; i < S * S; i++) { ma += a[i]; mb += b[i]; sa += Math.min(a[i], wb[i]); sb += Math.min(b[i], wa[i]); }
    if (!ma || !mb) return 0;
    return 0.5 * Math.min(sa / ma, sb / mb) + 0.5 * Math.sqrt(alike(a, b, 1));
  }
  /* the same symbol centred and scaled to a common size, to compare squares drawn at different sizes (chart and key) */
  function centred(k) {
    var x0 = S, y0 = S, x1 = -1, y1 = -1, x, y;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) if (k[y * S + x] > 0.35) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    var o = new Float32Array(S * S); if (x1 < 0) return o;
    var size = Math.max(x1 - x0 + 1, y1 - y0 + 1), sc = size / (S * 0.8), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      var fx = (x - (S - 1) / 2) * sc + cx, fy = (y - (S - 1) / 2) * sc + cy, ax = Math.floor(fx), ay = Math.floor(fy), u = fx - ax, v = fy - ay;
      function g(xx, yy) { return xx < 0 || yy < 0 || xx >= S || yy >= S ? 0 : k[yy * S + xx]; }
      o[y * S + x] = (g(ax, ay) * (1 - u) + g(ax + 1, ay) * u) * (1 - v) + (g(ax, ay + 1) * (1 - u) + g(ax + 1, ay + 1) * u) * v;
    }
    return o;
  }
  function pack(k) { var s = ''; for (var i = 0; i < S * S; i++) s += Math.round(Math.max(0, Math.min(1, k[i])) * 35).toString(36); return s; }
  function unpack(s) { var k = new Float32Array(S * S); for (var i = 0; i < S * S; i++) k[i] = (parseInt(s.charAt(i), 36) || 0) / 35; return k; }

  /* ---------- the symbols the app can draw itself ----------
     lines: strokes; fill: a filled outline; dot / ring: circles. Coordinates 0..1, y down. Labels only describe the shape. */
  var SHAPES = [
    { id: 'x', label: 'X', lines: [[.18, .18, .82, .82], [.82, .18, .18, .82]] },
    { id: 'gt', label: 'Side arrow, right', lines: [[.25, .18, .78, .5, .25, .82]] },
    { id: 'lt', label: 'Side arrow, left', lines: [[.75, .18, .22, .5, .75, .82]] },
    { id: 'up', label: 'Arrow up', lines: [[.18, .75, .5, .22, .82, .75]] },
    { id: 'down', label: 'Arrow down', lines: [[.18, .25, .5, .78, .82, .25]] },
    { id: 'tr', label: 'Triangle, right', fill: [.2, .12, .85, .5, .2, .88], also: [{ fill: [.1, .2, .9, .5, .1, .8] }, { fill: [.32, .1, .74, .5, .32, .9] }] },
    { id: 'tl', label: 'Triangle, left', fill: [.8, .12, .15, .5, .8, .88], also: [{ fill: [.9, .2, .1, .5, .9, .8] }, { fill: [.68, .1, .26, .5, .68, .9] }] },
    { id: 'tu', label: 'Triangle up', fill: [.12, .82, .5, .16, .88, .82] },
    { id: 'td', label: 'Triangle down', fill: [.12, .18, .5, .84, .88, .18] },
    { id: 'cbr', label: 'Corner, lower right', fill: [.9, .1, .9, .9, .1, .9] },
    { id: 'cbl', label: 'Corner, lower left', fill: [.1, .1, .9, .9, .1, .9] },
    { id: 'ctr', label: 'Corner, upper right', fill: [.1, .1, .9, .1, .9, .9] },
    { id: 'ctl', label: 'Corner, upper left', fill: [.1, .1, .9, .1, .1, .9] },
    { id: 'dash', label: 'Dash', lines: [[.18, .5, .82, .5]] },
    { id: 'eq', label: 'Two dashes', lines: [[.18, .36, .82, .36], [.18, .64, .82, .64]] },
    { id: 'bar', label: 'Upright line', lines: [[.5, .14, .5, .86]] },
    { id: 'plus', label: 'Plus', lines: [[.5, .16, .5, .84], [.16, .5, .84, .5]] },
    { id: 'slash', label: 'Slash /', lines: [[.8, .16, .2, .84]], also: [{ lines: [[.66, .14, .34, .86]] }] },
    { id: 'back', label: 'Slash \\', lines: [[.2, .16, .8, .84]], also: [{ lines: [[.34, .14, .66, .86]] }] },
    { id: 'ring', label: 'Circle', ring: [.5, .5, .32] },
    { id: 'dot', label: 'Dot', dot: [.5, .5, .2] },
    { id: 'box', label: 'Filled square', fill: [.2, .2, .8, .2, .8, .8, .2, .8] },
  ];
  var byId = {}; SHAPES.forEach(function (s) { byId[s.id] = s; });
  function segDist(px, py, a, b, c, d) {
    var vx = c - a, vy = d - b, t = Math.max(0, Math.min(1, ((px - a) * vx + (py - b) * vy) / (vx * vx + vy * vy || 1)));
    return Math.sqrt((px - a - t * vx) * (px - a - t * vx) + (py - b - t * vy) * (py - b - t * vy));
  }
  function inPoly(p, x, y) {
    var c = false;
    for (var i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  }
  function raster(sh, half) {
    var o = new Float32Array(S * S), sub = 3;
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var n = 0;
      for (var v = 0; v < sub; v++) for (var u = 0; u < sub; u++) {
        var px = (x + (u + .5) / sub) / S, py = (y + (v + .5) / sub) / S, on = false;
        (sh.lines || []).forEach(function (l) { for (var i = 0; i + 3 < l.length; i += 2) if (segDist(px, py, l[i], l[i + 1], l[i + 2], l[i + 3]) < half) on = true; });
        if (sh.fill && inPoly(sh.fill, px, py)) on = true;
        if (sh.dot && Math.hypot(px - sh.dot[0], py - sh.dot[1]) < sh.dot[2]) on = true;
        if (sh.ring && Math.abs(Math.hypot(px - sh.ring[0], py - sh.ring[1]) - sh.ring[2]) < half) on = true;
        if (on) n++;
      }
      o[y * S + x] = n / (sub * sub);
    }
    return o;
  }
  var refs = null;
  function shapeRefs() {
    if (!refs) { refs = []; SHAPES.forEach(function (s) { [s].concat(s.also || []).forEach(function (v) { (v.fill || v.dot ? [.05] : [.04, .07, .11]).forEach(function (w) { refs.push({ id: s.id, k: blur(centred(raster(v, w))) }); }); }); }); }
    return refs;
  }
  /* which drawable shape a symbol is, or null when it isn't clearly one of them */
  function nameShape(k) {
    var c = blur(centred(k)), best = null, bv = 0, second = 0;
    shapeRefs().forEach(function (r) {
      var v = likeness(c, r.k);
      if (v > bv) { if (best !== r.id) second = bv; bv = v; best = r.id; } else if (v > second && r.id !== best) second = v;
    });
    return bv >= 0.8 && bv - second > 0.025 ? best : null;
  }
  function shapeInk(id) { return byId[id] ? raster(byId[id], .06) : null; }

  /* ---------- the whole chart ---------- */
  function readAll(img, g) {
    // the paper: the commonest colour over a spread of squares, taken from the light side when it's a tie
    var tones = {}, bestK = null, n = g.cols * g.rows, step = Math.max(1, Math.floor(n / 600));
    for (var i = 0; i < n; i += step) {
      var c0 = i % g.cols, r0 = Math.floor(i / g.cols), b = inner(img, g.x0 + c0 * g.cw, g.y0 + r0 * g.ch, g.cw, g.ch, 0.14);
      if (b[2] <= b[0] || b[3] <= b[1]) continue;
      var m = modal(img, b[0], b[1], b[2], b[3]), k = (m[0] >> 5) + ',' + (m[1] >> 5) + ',' + (m[2] >> 5), t = tones[k] || (tones[k] = [0, 0, 0, 0]);
      t[0] += m[0]; t[1] += m[1]; t[2] += m[2]; t[3]++;
      if (!bestK || t[3] > tones[bestK][3]) bestK = k;
    }
    var pp = bestK ? tones[bestK] : [255, 255, 255, 1], paper = [pp[0] / pp[3], pp[1] / pp[3], pp[2] / pp[3]], cells = new Array(n), strengths = [];
    for (i = 0; i < n; i++) {
      var q = readSquare(img, g.x0 + (i % g.cols) * g.cw, g.y0 + Math.floor(i / g.cols) * g.ch, g.cw, g.ch, paper);
      q.mass = mass(q.ink);
      if (q.mass > 0.03) strengths.push(q.strength);
      cells[i] = q;
    }
    // faint smudges and JPEG fuzz are not symbols: they must be a fair part as dark as the chart's real ones
    strengths.sort(function (a, b) { return a - b; });
    var typical = strengths.length ? strengths[Math.floor(strengths.length * 0.7)] : 0;
    cells.forEach(function (q) {
      q.blank = q.strength < Math.max(60, typical * 0.4) || q.mass < 0.022;
      q.b = q.blank ? null : blur(q.ink);
      q.ink = q.blank ? null : q.ink;
    });
    return { cells: cells, paper: paper };
  }
  /* squares with no lines around them lie outside the chart's outline */
  function linesAround(img, g, i) { return linesAt(img, g, i % g.cols, Math.floor(i / g.cols)); }
  function linesAt(img, g, c, r) {
    var x = g.x0 + c * g.cw, y = g.y0 + r * g.ch, n = 0, d = img.data, W = img.width;
    function line(horiz, pos, a, b, off) {
      var hits = 0, tot = 0, st = Math.max(1, (b - a) / 12);
      for (var s = a; s < b; s += st) {
        var best = 0, x2, y2, bx = Math.round(horiz ? s : pos + off), by = Math.round(horiz ? pos + off : s);
        if (bx < 0 || by < 0 || bx >= img.width || by >= img.height) continue;
        var ib = (by * W + bx) * 4;
        for (var o = -2; o <= 2; o++) {
          x2 = Math.round(horiz ? s : pos + o); y2 = Math.round(horiz ? pos + o : s);
          if (x2 < 0 || y2 < 0 || x2 >= img.width || y2 >= img.height) continue;
          var q = (y2 * W + x2) * 4;
          best = Math.max(best, Math.abs(d[q] - d[ib]) + Math.abs(d[q + 1] - d[ib + 1]) + Math.abs(d[q + 2] - d[ib + 2]));
        }
        tot++; if (best > 45) hits++;
      }
      return tot && hits / tot > 0.7;
    }
    var ix = g.cw * 0.25, iy = g.ch * 0.25;
    if (line(true, y, x + ix, x + g.cw - ix, iy)) n++;
    if (line(true, y + g.ch, x + ix, x + g.cw - ix, -iy)) n++;
    if (line(false, x, y + iy, y + g.ch - iy, ix)) n++;
    if (line(false, x + g.cw, y + iy, y + g.ch - iy, -ix)) n++;
    return n;
  }
  function hexOf(c) { return G.hex(c); }
  function bgClusters(cells) {
    return G.cluster(cells.map(function (q) { return q.bg; }), { threshold: 22 });
  }

  /* Reads a chart as symbols: {palette: [{hex, name, label, count, noStitch, srcs, sym}], cells}.
     sym = { blank: true } for a plain square, or { t: [ink pictures], g: drawable shape id or null }. */
  function analyze(img, g) {
    var all = readAll(img, g), cells = all.cells, groups = [], i, j;
    var inked = cells.map(function (q, n) { return n; }).filter(function (n) { return !cells[n].blank; });
    // sort squares into groups of look-alikes, then settle each on its group's average picture
    function near(b, list) { var bi = -1, bv = 0; for (var x = 0; x < list.length; x++) { var v = alike(b, list[x].avg); if (v > bv) { bv = v; bi = x; } } return { i: bi, v: bv }; }
    inked.forEach(function (n) {
      var q = cells[n], m = near(q.b, groups);
      if (m.v >= 0.62) { var gr = groups[m.i]; gr.n++; if (gr.n < 40) for (var t = 0; t < S * S; t++) gr.avg[t] += (q.b[t] - gr.avg[t]) / gr.n; }
      else if (groups.length < 90) groups.push({ avg: Float32Array.from(q.b), n: 1 });
    });
    for (var pass = 0; pass < 2; pass++) {
      groups.sort(function (a, b) { return b.n - a.n; });
      // groups that turned out alike become one; a stray or two joins what it most resembles
      for (i = groups.length - 1; i > 0; i--) {
        var m2 = near(groups[i].avg, groups.slice(0, i));
        var stray = groups[i].n <= Math.max(1, inked.length * 0.004);
        if (m2.v >= (stray ? 0.5 : 0.7)) { groups[m2.i].n += groups[i].n; groups.splice(i, 1); }
      }
      groups.forEach(function (x) { x.sum = new Float32Array(S * S); x.raw = new Float32Array(S * S); x.n = 0; });
      inked.forEach(function (n) {
        var m = near(cells[n].b, groups), gr = groups[m.i] || groups[0];
        cells[n].grp = m.i < 0 ? 0 : m.i; gr.n++;
        for (var t = 0; t < S * S; t++) { gr.sum[t] += cells[n].b[t]; gr.raw[t] += cells[n].ink[t]; }
      });
      // (indexes given above point into this list, so empty groups stay until the next round)
      groups.forEach(function (x) { if (x.n) for (var t = 0; t < S * S; t++) x.avg[t] = x.sum[t] / x.n; });
      if (pass === 0) groups = groups.filter(function (x) { return x.n; });
    }
    // squares also differ by the colour behind the symbol
    var bg = bgClusters(cells), kinds = {}, order = [];
    var gridded = 0, blanks = [];
    cells.forEach(function (q, n) { q.bgk = bg.cells[n]; if (q.blank && q.bgk === 0) blanks.push(n); });
    blanks.forEach(function (n) { cells[n].lines = linesAround(img, g, n); if (cells[n].lines >= 3) gridded++; });
    var outlined = blanks.length && gridded > blanks.length * 0.3 && gridded > 4;
    cells.forEach(function (q, n) {
      var out = q.blank && q.bgk === 0 && outlined && q.lines <= 2, k = (q.blank ? (out ? 'out' : 'blank') : 'g' + q.grp) + '/' + q.bgk;
      if (!kinds[k]) { kinds[k] = { key: k, n: 0, blank: q.blank, out: out, grp: q.grp, bgk: q.bgk }; order.push(kinds[k]); }
      kinds[k].n++; q.k = kinds[k];
    });
    // a symbol seen once or twice on an odd background is the same symbol on the usual one
    order.sort(function (a, b) { return b.n - a.n; });
    function into(small, big) { cells.forEach(function (q) { if (q.k === small) q.k = big; }); big.n += small.n; small.n = 0; }
    order.slice().reverse().forEach(function (k) {
      if (k.n > Math.max(2, cells.length * 0.003)) return;
      var same = order.filter(function (o) { return o !== k && o.n > k.n && o.blank === k.blank && !o.out && (k.blank || o.grp === k.grp); })[0];
      if (same && G.dE(G.lab(G.hexToRgb(bg.palette[k.bgk].hex)), G.lab(G.hexToRgb(bg.palette[same.bgk].hex))) < 40) into(k, same);
    });
    order = order.filter(function (k) { return k.n; }).sort(function (a, b) { return b.n - a.n; });
    while (order.length > MAXPAL) {
      var last = order.pop(), to = order.filter(function (o) { return o.blank === last.blank; });
      if (!last.blank) { var bv = -1, bo = null; to.forEach(function (o) { var v = alike(groups[last.grp].avg, groups[o.grp].avg); if (v > bv) { bv = v; bo = o; } }); to = [bo]; }
      into(last, to[0] || order[0]);
    }
    var palette = order.map(function (k) {
      var h = bg.palette[k.bgk].hex, p = { hex: h, srcs: [h], name: '', yarn: '', count: k.n, noStitch: !!k.out };
      if (k.blank) { p.sym = k.out ? { blank: true, out: true } : { blank: true }; p.label = k.out ? 'Outside the chart' : 'Plain square'; }
      else {
        var gr = groups[k.grp], raw = new Float32Array(S * S);
        for (var t = 0; t < S * S; t++) raw[t] = gr.raw[t] / (gr.n || 1);
        p.sym = { t: [pack(raw)], g: nameShape(raw) };
      }
      return p;
    });
    // two kinds given the same drawing would look alike on screen: the rarer one keeps its own picture from the chart
    var used = {};
    palette.forEach(function (p) { if (p.sym.g) { var u = p.sym.g + p.hex; if (used[u]) p.sym.g = null; else used[u] = 1; } });
    var nth = 0; palette.forEach(function (p) { if (!p.label) p.label = p.sym.g ? byId[p.sym.g].label : 'Symbol ' + (++nth); });
    return { grid: g, palette: palette, cells: cells.map(function (q) { return order.indexOf(q.k); }) };
  }

  /* A chart drawn as an outline (a yoke wedge, a thumb gore) has only a few squares in its outermost lines, which the grid
     finder can miss: step outwards while there are whole squares holding nothing, or a symbol the chart uses. */
  function grow(img, g, palette) {
    var o = { x0: g.x0, y0: g.y0, cw: g.cw, ch: g.ch, cols: g.cols, rows: g.rows, confidence: g.confidence }, known = [], paper = G.hexToRgb(palette[0].srcs[0]);
    palette.forEach(function (p) { ((p.sym && p.sym.t) || []).forEach(function (t) { known.push(blur(unpack(t))); }); });
    function good(c, r) {
      var x = o.x0 + c * o.cw, y = o.y0 + r * o.ch;
      if (x < -1 || y < -1 || x + o.cw > img.width + 1 || y + o.ch > img.height + 1 || linesAt(img, o, c, r) < 4) return 0;
      var q = readSquare(img, x, y, o.cw, o.ch, paper);
      if (q.strength < 60 || mass(q.ink) < 0.022) return 1;
      var b = blur(q.ink); return known.some(function (k) { return alike(b, k) >= 0.55; }) ? 1 : -1;
    }
    for (var n = 0, any = true; any && n < 200; n++) {
      any = false;
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (s) {
        var yes = 0, no = 0, len = s[0] ? o.rows : o.cols;
        for (var i = 0; i < len; i++) { var v = good(s[0] ? (s[0] < 0 ? -1 : o.cols) : i, s[1] ? (s[1] < 0 ? -1 : o.rows) : i); if (v > 0) yes++; if (v < 0) no++; }
        if (!yes || no > yes) return;
        any = true;
        if (s[0]) { o.cols++; if (s[0] < 0) o.x0 -= o.cw; } else { o.rows++; if (s[1] < 0) o.y0 -= o.ch; }
      });
    }
    return o.cols === g.cols && o.rows === g.rows ? null : o;
  }
  /* analyze, then once more over the missed outer squares when the chart is an open outline */
  function read(img, g) {
    var r = analyze(img, g);
    if (r.palette.some(function (p) { return p.sym.out; }) && looksSymbolic(r)) { var o = grow(img, g, r.palette); if (o) r = analyze(img, o); }
    return r;
  }

  /* Re-reads squares after the grid moved, against the kinds already chosen (names, yarns and merges stay). */
  function assign(img, g, palette) {
    var all = readAll(img, g), refsP = palette.map(function (p) {
      return { blank: !!(p.sym && (p.sym.blank || p.sym.withBlank)), out: !!(p.sym && p.sym.out), t: ((p.sym && p.sym.t) || []).map(function (s) { return blur(unpack(s)); }), bg: (p.srcs && p.srcs.length ? p.srcs : [p.hex]).map(function (h) { return G.lab(G.hexToRgb(h)); }) };
    });
    palette.forEach(function (p) { p.count = 0; });
    var hasOut = refsP.some(function (r) { return r.out; }), anyInk = refsP.some(function (r) { return r.t.length; }), anyBlank = refsP.some(function (r) { return r.blank; });
    var cells = all.cells.map(function (q, n) {
      var L = G.lab(q.bg), best = 0, bv = -Infinity, blank = q.blank && anyBlank || !anyInk, out = blank && hasOut && linesAround(img, g, n) <= 2;
      refsP.forEach(function (r, j) {
        var c = 200, v = 0;
        r.bg.forEach(function (b) { c = Math.min(c, G.dE(L, b)); });
        if (blank) { if (!r.blank) return; v = 1 + (r.out === out ? 1 : 0); }
        else { if (!r.t.length) return; r.t.forEach(function (t) { v = Math.max(v, q.b ? alike(q.b, t) : 0); }); }
        v -= c / 100;
        if (v > bv) { bv = v; best = j; }
      });
      palette[best].count++;
      return best;
    });
    return { grid: g, palette: palette, cells: cells };
  }

  /* Would reading this chart by colour lose its symbols? True when squares of one colour hold different symbols. */
  function looksSymbolic(res) {
    var n = res.cells.length, ink = 0, byBg = {};
    res.palette.forEach(function (p) {
      if (p.sym.out) return;
      if (!p.sym.blank) ink += p.count;
      if (p.count >= Math.max(2, n * 0.004)) byBg[p.srcs[0]] = (byBg[p.srcs[0]] || 0) + 1;
    });
    var mixed = Object.keys(byBg).some(function (k) { return byBg[k] >= 2; });
    // dozens of one-off marks are texture or photo grain, not a symbol chart
    var once = res.palette.filter(function (p) { return !p.sym.blank && p.count <= 2; }).length;
    return mixed && ink >= Math.max(4, n * 0.01) && once <= Math.max(6, res.palette.length * 0.6);
  }

  /* Do the inked squares of an edge line hold symbols that also occur inside the chart? Then it's knitting, not numbers. */
  function interiorTest(img, g) {
    var seen = null;
    return function (idx) {
      if (!seen) {
        var paper = readAll(img, { x0: g.x0, y0: g.y0, cw: g.cw, ch: g.ch, cols: g.cols, rows: Math.min(g.rows, 12) }).paper; seen = { paper: paper, list: [] };
        for (var r = 2; r < g.rows - 2; r++) for (var c = 2; c < g.cols - 2 && seen.list.length < 40; c++) {
          var q = readSquare(img, g.x0 + c * g.cw, g.y0 + r * g.ch, g.cw, g.ch, paper);
          if (q.strength < 60 || mass(q.ink) < 0.022) continue;
          var b = blur(q.ink), hit = null;
          for (var i = 0; i < seen.list.length && !hit; i++) if (alike(b, seen.list[i].b) >= 0.6) hit = seen.list[i];
          if (hit) hit.n++; else seen.list.push({ b: b, n: 1 });
        }
        seen.list = seen.list.filter(function (x) { return x.n >= 3; });
      }
      var ink = 0, known = 0;
      idx.forEach(function (n) {
        var q = readSquare(img, g.x0 + (n % g.cols) * g.cw, g.y0 + Math.floor(n / g.cols) * g.ch, g.cw, g.ch, seen.paper);
        if (q.strength < 60 || mass(q.ink) < 0.022) return;
        ink++; var b = blur(q.ink);
        if (seen.list.some(function (x) { return alike(b, x.b) >= 0.55; })) known++;
      });
      return ink > 0 && known / ink >= 0.6;
    };
  }

  /* ---------- the pattern's key ----------
     Finds small bordered boxes on a page: [{x, y, w, h, bg, blank, t}] in page pixels. maxBox = largest side to accept. */
  function findBoxes(img, maxBox, roi) {
    var W = img.width, H = img.height, d = img.data, dark = new Uint8Array(W * H), i, x, y, out = [];
    var rx0 = roi ? Math.max(0, Math.floor(roi.x)) : 0, ry0 = roi ? Math.max(0, Math.floor(roi.y)) : 0, rx1 = roi ? Math.min(W, Math.ceil(roi.x + roi.w)) : W, ry1 = roi ? Math.min(H, Math.ceil(roi.y + roi.h)) : H;
    var bgc = modal(img, rx0, ry0, rx1 - 1, ry1 - 1);
    for (y = ry0; y < ry1; y++) for (x = rx0; x < rx1; x++) { i = (y * W + x) * 4; if (Math.abs(d[i] - bgc[0]) + Math.abs(d[i + 1] - bgc[1]) + Math.abs(d[i + 2] - bgc[2]) > 130) dark[y * W + x] = 1; }
    var seen = new Uint8Array(W * H), stack = [];
    for (y = ry0; y < ry1; y++) for (x = rx0; x < rx1; x++) {
      var p0 = y * W + x;
      if (!dark[p0] || seen[p0]) continue;
      var ax = x, bx = x, ay = y, by = y, px = [];
      seen[p0] = 1; stack.push(p0);
      while (stack.length) {
        var q = stack.pop(), qx = q % W, qy = (q - qx) / W; px.push(q);
        if (qx < ax) ax = qx; if (qx > bx) bx = qx; if (qy < ay) ay = qy; if (qy > by) by = qy;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = qx + dx, ny = qy + dy, nq = ny * W + nx;
          if (nx < rx0 || ny < ry0 || nx >= rx1 || ny >= ry1 || !dark[nq] || seen[nq]) continue;
          seen[nq] = 1; stack.push(nq);
        }
      }
      var w = bx - ax + 1, h = by - ay + 1;
      if (w < 10 || h < 10) continue;
      // long straight runs in this piece are the box's sides (or a table's lines)
      var rowsN = new Uint32Array(h), colsN = new Uint32Array(w);
      px.forEach(function (q) { colsN[q % W - ax]++; rowsN[Math.floor(q / W) - ay]++; });
      function lines(a, full) { var l = [], s = -1; for (var n = 0; n <= a.length; n++) { var on = n < a.length && a[n] >= full; if (on && s < 0) s = n; if (!on && s >= 0) { l.push([s, n - 1]); s = -1; } } return l; }
      var hl = lines(rowsN, w * 0.88), vl = lines(colsN, h * 0.88);
      if (hl.length < 2 || vl.length < 2 || vl.length > 5) continue;
      for (var r = 0; r + 1 < hl.length; r++) for (var c = 0; c + 1 < vl.length; c++) {
        var bx0 = ax + vl[c][1] + 1, bx1 = ax + vl[c + 1][0], by0 = ay + hl[r][1] + 1, by1 = ay + hl[r + 1][0], bw = bx1 - bx0, bh = by1 - by0;
        if (bw < 8 || bh < 8 || bw > maxBox || bh > maxBox || bw / bh > 1.8 || bh / bw > 1.8) continue;
        out.push(readBox(img, bx0, by0, bw, bh, bgc));
      }
    }
    // letters such as O, D and B have boxy outlines too: a key's boxes share one size
    if (out.length > 2) { var sizes = out.map(function (o) { return o.h; }).sort(function (a, b) { return a - b; }), best = 0, bn = 0; sizes.forEach(function (s) { var n = sizes.filter(function (z) { return z >= s && z <= s * 1.3; }).length; if (n > bn || (n === bn && s > best)) { bn = n; best = s; } }); out = out.filter(function (o) { return o.h >= best * 0.95 && o.h <= best * 1.35; }); }
    return out.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
  }
  function readBox(img, x, y, w, h, paper) {
    var q = readSquare(img, x, y, w, h, paper);
    // the box's own sides were left out already, so the symbol may reach further out than in a chart square: compare() centres it
    var blank = q.strength < 60 || mass(q.ink) < 0.018;
    return { x: x, y: y, w: w, h: h, bg: hexOf(q.bg), blank: blank, t: blank ? null : pack(q.ink) };
  }
  /* key drawn without boxes: in a box she drew around it, the first mark on each line before a clear gap */
  function findMarks(img, roi) {
    var x0 = Math.max(0, Math.floor(roi.x)), y0 = Math.max(0, Math.floor(roi.y)), x1 = Math.min(img.width, Math.ceil(roi.x + roi.w)), y1 = Math.min(img.height, Math.ceil(roi.y + roi.h)), d = img.data, W = img.width;
    var bg = modal(img, x0, y0, x1 - 1, y1 - 1), rows = [], s = -1, out = [], y, x;
    function on(x, y) { var i = (y * W + x) * 4; return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 130; }
    for (y = y0; y <= y1; y++) {
      var any = false; if (y < y1) for (x = x0; x < x1 && !any; x++) any = on(x, y);
      if (any && s < 0) s = y; if (!any && s >= 0) { if (rows.length && s - rows[rows.length - 1][1] < 3) rows[rows.length - 1][1] = y; else rows.push([s, y]); s = -1; }
    }
    var hs = rows.map(function (r) { return r[1] - r[0]; }).sort(function (a, b) { return a - b; }), lh = hs[Math.floor(hs.length / 2)] || 10;
    rows.forEach(function (r) {
      if (r[1] - r[0] < lh * 0.4) return;
      var a = -1, b = -1, gap = 0;
      for (x = x0; x < x1; x++) {
        var hit = false; for (y = r[0]; y < r[1] && !hit; y++) hit = on(x, y);
        if (hit) { if (a < 0) a = x; b = x; gap = 0; } else if (a >= 0 && ++gap > lh * 0.45) break;
      }
      if (a < 0 || b - a > lh * 2) return;
      var side = Math.max(b - a + 1, r[1] - r[0]) * 1.3, cx = (a + b) / 2, cy = (r[0] + r[1]) / 2;
      out.push(readBox(img, cx - side / 2, cy - side / 2, side, side, bg));
    });
    return out;
  }
  /* puts words to boxes: items = [{s, x, y, w, h}] in the same pixels (y = top). Words on the box's line to its right,
     carried onto following lines that start in the same place, up to the next box. Sets box.text and box.textBox. */
  function wordsBeside(boxes, items) {
    items = items.filter(function (t) { return t.s && t.s.trim(); });
    boxes.forEach(function (b) {
      var cy = b.y + b.h / 2, right = b.x + b.w;
      // words stop where another box starts on the same line (a key in two columns)
      var stop = Infinity; boxes.forEach(function (o) { if (o !== b && o.x > right && Math.abs(o.y + o.h / 2 - cy) < b.h * 0.6) stop = Math.min(stop, o.x); });
      var below = Infinity; boxes.forEach(function (o) { if (o !== b && o.y > b.y + b.h * 0.5 && o.x < (stop === Infinity ? right + b.w * 60 : stop) && o.x + o.w > b.x - b.w) below = Math.min(below, o.y); });
      var line = items.filter(function (t) { return t.x + t.w * 0.5 > right && t.x > right - b.w * 0.3 && t.x < stop && t.y < cy + t.h * 0.3 && t.y + t.h > cy - t.h * 0.3; }).sort(function (p, q) { return p.x - q.x; });
      b.text = ''; if (!line.length || line[0].x - right > b.w * 8) return;
      var first = Math.min.apply(null, line.map(function (t) { return t.x; })), lh = line[0].h, base = line[0].y;
      function join(l) { var s = '', end = null; l.forEach(function (t) { if (end !== null && t.x - end > t.h * 0.12 && !/\s$/.test(s) && !/^\s/.test(t.s)) s += ' '; s += t.s; end = t.x + t.w; }); return s; }
      // a wide gap means the rest of the line belongs to something else
      for (var i = 1; i < line.length; i++) if (line[i].x - (line[i - 1].x + line[i - 1].w) > lh * 4) { line = line.slice(0, i); break; }
      var parts = [join(line)], all = line.slice(), cur = base;
      for (var guard = 0; guard < 3; guard++) {
        var next = items.filter(function (t) { return t.y > cur + lh * 0.5 && t.y < cur + lh * 1.75 && t.x >= first - lh * 0.6 && t.x < stop && t.y + t.h * 0.5 < below; });
        if (!next.length) break;
        var ny = Math.min.apply(null, next.map(function (t) { return t.y; })); next = next.filter(function (t) { return t.y < ny + lh * 0.5; }).sort(function (p, q) { return p.x - q.x; });
        if (Math.abs(next[0].x - first) > lh * 1.2 || Math.abs(next[0].h - lh) > lh * 0.25) break;
        // the last entry has no box under it to stop at: only carry on when the line above reads as unfinished
        if (below === Infinity && /[.!?:]\s*$/.test(parts[parts.length - 1])) break;
        parts.push(join(next)); all = all.concat(next); cur = ny;
      }
      b.text = parts.join(' ').replace(/\s+/g, ' ').trim();
      b.textBox = { x: first, y: base, w: Math.max.apply(null, all.map(function (t) { return t.x + t.w; })) - first, h: cur + lh - base };
    });
    return boxes;
  }

  /* "Pattern color: m1-R." → { yarn: 'Pattern color', name: 'm1-R' }. Only words that name a yarn are split off. */
  var YARN = /^\s*((?:[^\s:]+\s+){0,3}?(?:colou?rs?|farve|farge|färg|farbe|couleur|kleur|yarn|garn|strand)(?:\s+(?:[a-h]|\d{1,2}))?|(?:MC|BC|CC|PC|DC)\s?\d?|[A-Za-zÆØÅæøåÄÖÜäöüß]+(?:farve|farge|färg|farbe))\s*(?:[:;,]|\s[-–—]\s|\s?[–—]\s?)\s*(\S.*)$/i;
  function meaning(text) {
    var t = String(text || '').replace(/^[\s=:–—-]+/, '').replace(/\s+/g, ' ').trim(), m = YARN.exec(t), yarn = '';
    if (m) { yarn = m[1].trim(); t = m[2]; }
    t = t.replace(/\s*[.;,]\s*$/, '').trim();
    return { yarn: yarn, name: t, noStitch: /^(no stitch|no st\b|not a stitch|ingen maske|ikke en maske|keine masche|ingen maska|grey ?= ?no)/i.test(t) };
  }

  /* how alike a key box and a kind of square are, 0..1 */
  function compare(pal, box) {
    var c = 200; (pal.srcs || [pal.hex]).forEach(function (h) { c = Math.min(c, G.dE(G.lab(G.hexToRgb(h)), G.lab(G.hexToRgb(box.bg)))); });
    var tint = Math.max(0, 1 - c / 90);
    if (pal.sym.out) return 0;
    if (!!pal.sym.blank !== !!box.blank) return 0;
    if (box.blank) return c < 28 ? tint : 0;
    var k = unpack(box.t), bk = blur(centred(k)), v = 0;
    pal.sym.t.forEach(function (t) { var a = unpack(t); v = Math.max(v, likeness(blur(centred(a)), bk)); });
    // the drawn shape it was recognised as helps when print sizes differ a lot
    if (pal.sym.g) { var g = box.g === undefined ? (box.g = nameShape(k)) : box.g; if (g) v = g === pal.sym.g ? Math.max(v, 0.85) : v * 0.75; }
    return v * (0.5 + 0.5 * tint);
  }
  /* best pairing of a chart's symbols with a key's boxes: [{pal: index, box: index, v}] */
  function match(palette, boxes) {
    var all = [], usedP = {}, usedB = {}, out = [];
    palette.forEach(function (p, i) { if (!p.sym) return; boxes.forEach(function (b, j) { var v = compare(p, b); if (v >= 0.76) all.push({ pal: i, box: j, v: v }); }); });
    all.sort(function (a, b) { return b.v - a.v; });
    all.forEach(function (m) { if (usedP[m.pal] || usedB[m.box]) return; usedP[m.pal] = usedB[m.box] = 1; out.push(m); });
    return out;
  }
  /* how alike two kinds are, for carrying names over from another chart of the same pattern */
  function samePal(a, b) {
    if (!a.sym || !b.sym || !!a.sym.out !== !!b.sym.out) return 0;
    if (a.sym.blank || b.sym.blank) return compare(a, { bg: (b.srcs || [b.hex])[0], blank: !!b.sym.blank });
    return Math.max.apply(null, b.sym.t.map(function (t) { return compare(a, { bg: (b.srcs || [b.hex])[0], blank: false, t: t }); }));
  }

  /* ---------- names and yarns ---------- */
  var YARN_HEX = ['#8fa9d6', '#d99a8c', '#9cc29b', '#d9bd78', '#b79ad0', '#7fbfc4', '#c9a184'];
  function mainOf(palette) { return palette.filter(function (p) { return !p.noStitch && p.sym && p.sym.blank && !p.sym.out; })[0] || palette.filter(function (p) { return !p.noStitch; })[0] || palette[0]; }
  /* a colour no yarn in the chart has yet, for showing one more */
  function freeHex(palette) {
    var used = palette.map(function (p) { return p.hex; });
    for (var i = 0; i < YARN_HEX.length; i++) if (used.indexOf(YARN_HEX[i]) < 0) return YARN_HEX[i];
    for (var n = 0; ; n++) { var h = '#' + (0x9a8fb0 + n * 0x0b0705).toString(16).slice(-6); if (used.indexOf(h) < 0) return h; }
  }
  /* symbols knit with the same yarn share one colour, so runs and floats can be counted by yarn */
  function setYarns(palette) {
    var main = mainOf(palette), mine = (main.yarn || '').toLowerCase(), by = {};
    palette.forEach(function (p) {
      var y = (p.yarn || '').toLowerCase(); if (!y || p.noStitch) return;
      if (y === mine) { p.hex = main.hex; return; }
      if (!by[y]) by[y] = p.hex !== main.hex ? p.hex : freeHex(palette);
      p.hex = by[y];
    });
  }
  /* writes names found in a key or another chart: pairs = [{pal: index, yarn, name, noStitch}]. Names already there stay. */
  function fill(palette, pairs) {
    var n = 0;
    pairs.forEach(function (m) {
      var p = palette[m.pal]; if (p.name || (!m.name && !m.yarn)) return;
      p.name = m.name || ''; if (!p.yarn) p.yarn = m.yarn || ''; if (m.noStitch) p.noStitch = true; n++;
    });
    if (n) setYarns(palette);
    return n;
  }
  /* names already given in another chart of the same pattern: pairs for fill() */
  function carry(palette, other) {
    var out = [];
    palette.forEach(function (p, i) {
      var best = null, bv = 0.76;
      other.forEach(function (o) { if (!o.name) return; var v = samePal(p, o); if (v >= bv) { bv = v; best = o; } });
      if (best) out.push({ pal: i, yarn: best.yarn || '', name: best.name, noStitch: !!best.noStitch });
    });
    return out;
  }
  /* Plain squares that lie outside an outline whose empty squares are ruled like the rest. An edge only counts as outside
     where rows both above and below reach at least as far in, so plain stitches inside the shape are left alone. */
  function sides(cells, cols, rows, palette) {
    var out = [];
    function plain(k) { var p = palette[k]; return p && ((p.sym && p.sym.blank) || p.noStitch); }
    [false, true].forEach(function (right) {
      var first = [], r, c, up = [], down = [], m;
      for (r = 0; r < rows; r++) { c = 0; while (c < cols && plain(cells[r * cols + (right ? cols - 1 - c : c)])) c++; first.push(c); }
      // a row of nothing but plain squares says nothing about the edge: it follows the rows around it
      function reach(m, r) { return first[r] < cols && (m === null || first[r] < m) ? first[r] : m; }
      for (m = null, r = 0; r < rows; r++) up[r] = m = reach(m, r);
      for (m = null, r = rows - 1; r >= 0; r--) down[r] = m = reach(m, r);
      for (r = 0; r < rows; r++) for (c = 0; c < (first[r] < cols ? Math.max(up[r], down[r]) : Math.min(up[r] || 0, down[r] || 0)); c++) {
        var i = r * cols + (right ? cols - 1 - c : c); if (!palette[cells[i]].noStitch && out.indexOf(i) < 0) out.push(i);
      }
    });
    return out;
  }

  var api = { mainOf: mainOf, freeHex: freeHex, setYarns: setYarns, fill: fill, carry: carry, sides: sides, S: S, MAXPAL: MAXPAL, SHAPES: SHAPES, shape: function (id) { return byId[id] || null; }, analyze: analyze, read: read, assign: assign, looksSymbolic: looksSymbolic, interiorTest: interiorTest,
    findBoxes: findBoxes, findMarks: findMarks, wordsBeside: wordsBeside, meaning: meaning, match: match, samePal: samePal, pack: pack, unpack: unpack, nameShape: nameShape, compare: compare, shapeInk: shapeInk };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Symbols = api;
})(this);
