/* Chartwise grid detector: finds the stitch grid in a chart image and reads each cell's colour.
   Pure code (no DOM), runs in the browser and in Node tests.
   img = { width, height, data: RGBA bytes }   roi = { x, y, w, h } (optional, a loose box around the chart) */
(function (root) {
  'use strict';

  function px(img, x, y) {
    var i = (y * img.width + x) * 4, d = img.data;
    return [d[i], d[i + 1], d[i + 2]];
  }
  function cdiff(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); }
  function avg3(img, x, y, horiz) {
    var s = [0, 0, 0], n = 0;
    for (var o = -1; o <= 1; o++) {
      var xx = horiz ? x + o : x, yy = horiz ? y : y + o;
      if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
      var p = px(img, xx, yy); s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; n++;
    }
    return n ? [s[0] / n, s[1] / n, s[2] / n] : [0, 0, 0];
  }

  /* Sum of colour change between neighbouring pixels, per column (axis 'x') or per row (axis 'y'). */
  function profile(img, roi, axis) {
    var n = axis === 'x' ? roi.w - 1 : roi.h - 1, P = new Float64Array(Math.max(n, 0));
    var d = img.data, W = img.width;
    if (axis === 'x') {
      var ys = Math.max(1, Math.floor(roi.h / 400));
      for (var y = roi.y; y < roi.y + roi.h; y += ys) {
        var row = y * W * 4;
        for (var i = 0; i < n; i++) {
          var a = row + (roi.x + i) * 4, b = a + 4;
          P[i] += Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]);
        }
      }
    } else {
      var xs = Math.max(1, Math.floor(roi.w / 400));
      for (var j = 0; j < n; j++) {
        var r1 = (roi.y + j) * W * 4, r2 = r1 + W * 4, s = 0;
        for (var x = roi.x; x < roi.x + roi.w; x += xs) {
          var p = r1 + x * 4, q = r2 + x * 4;
          s += Math.abs(d[p] - d[q]) + Math.abs(d[p + 1] - d[q + 1]) + Math.abs(d[p + 2] - d[q + 2]);
        }
        P[j] = s;
      }
    }
    return P;
  }

  /* Most likely cell size (integer) from the autocorrelation of the profile: the smallest strong peak. */
  function roughPeriod(P, minP, maxP) {
    var n = P.length, m = 0, i;
    for (i = 0; i < n; i++) m += P[i];
    m /= n || 1;
    var v = 0;
    for (i = 0; i < n; i++) v += (P[i] - m) * (P[i] - m);
    if (v <= 0) return null;
    maxP = Math.min(maxP, Math.floor(n / 3));
    var A = new Float64Array(maxP + 2);
    for (var l = 1; l <= maxP + 1; l++) {
      var s = 0;
      for (i = 0; i + l < n; i++) s += (P[i] - m) * (P[i + l] - m);
      A[l] = s / v * n / (n - l);
    }
    var peaks = [], best = 0;
    for (l = minP; l <= maxP; l++) {
      if (A[l] >= A[l - 1] && A[l] >= A[l + 1] && A[l] > 0) {
        var lo = Infinity;
        for (var k = Math.floor(l / 2); k < l; k++) lo = Math.min(lo, A[k]);
        if (A[l] - lo > 0.08) { peaks.push(l); if (A[l] > best) best = A[l]; }
      }
    }
    for (i = 0; i < peaks.length; i++) if (A[peaks[i]] >= 0.55 * best) return { p: peaks[i], strength: A[peaks[i]] };
    return null;
  }

  /* Fractional cell size and offset: the comb that lines up best with the profile's peaks. */
  function comb(P, p0) {
    var n = P.length, best = { p: p0, off: 0, score: -1 }, mean = 0, i;
    for (i = 0; i < n; i++) mean += P[i];
    mean /= n || 1;
    for (var p = Math.max(3, p0 - 1.2); p <= p0 + 1.2; p += 0.01) {
      for (var off = 0; off < p; off += 0.25) {
        var s = 0, c = 0;
        for (var t = off; t < n - 1; t += p) {
          var a = Math.floor(t), v = Math.max(P[a], P[a + 1], a > 0 ? P[a - 1] * 0.7 : 0);
          s += v; c++;
        }
        if (c > 2) { s = s / c - mean; if (s > best.score) best = { p: p, off: off, score: s }; }
      }
    }
    return best;
  }

  /* Least-squares fit of the actual peaks near each tooth, so the grid stays aligned across the whole chart. */
  function refit(P, p, off, k0, k1) {
    var sx = 0, sy = 0, sxx = 0, sxy = 0, sw = 0, r = Math.max(1, Math.floor(p / 4));
    for (var k = k0; k <= k1; k++) {
      var t = Math.round(off + k * p), bi = -1, bv = 0;
      for (var x = t - r; x <= t + r; x++) if (x >= 0 && x < P.length && P[x] > bv) { bv = P[x]; bi = x; }
      if (bi < 0 || bv <= 0) continue;
      var w = bv;
      sw += w; sx += w * k; sy += w * (bi + 0.5); sxx += w * k * k; sxy += w * k * (bi + 0.5);
    }
    var den = sw * sxx - sx * sx;
    if (sw <= 0 || Math.abs(den) < 1e-9) return { p: p, off: off };
    var b = (sw * sxy - sx * sy) / den, a = (sy - b * sx) / sw;
    if (!(b > p * 0.9 && b < p * 1.1)) return { p: p, off: off };
    return { p: b, off: a };
  }

  /* Fraction of a boundary segment that looks like a cell edge (a grid line, or a colour change). */
  function edgeFrac(img, axis, pos, from, to, half) {
    var hits = 0, n = 0, T = 46;
    var step = Math.max(1, Math.floor((to - from) / 6));
    for (var s = Math.ceil(from + (to - from) * 0.2); s < to - (to - from) * 0.2; s += step) {
      var a, b, best = 0;
      if (axis === 'x') {
        if (pos - half < 0 || pos + half >= img.width) continue;
        a = avg3(img, Math.round(pos - half), s, false); b = avg3(img, Math.round(pos + half), s, false);
        for (var o = -1; o <= 1; o++) {
          var xx = Math.round(pos) + o; if (xx < 0 || xx >= img.width) continue;
          var c = px(img, xx, s); best = Math.max(best, Math.min(cdiff(c, a), cdiff(c, b)));
        }
      } else {
        if (pos - half < 0 || pos + half >= img.height) continue;
        a = avg3(img, s, Math.round(pos - half), true); b = avg3(img, s, Math.round(pos + half), true);
        for (var o2 = -1; o2 <= 1; o2++) {
          var yy = Math.round(pos) + o2; if (yy < 0 || yy >= img.height) continue;
          var c2 = px(img, s, yy); best = Math.max(best, Math.min(cdiff(c2, a), cdiff(c2, b)));
        }
      }
      n++;
      if (best > T * 0.6 || cdiff(a, b) > T) hits++;
    }
    return n ? hits / n : 0;
  }

  /* Longest run of strong boundaries, allowing a single weak one inside the run. */
  function longestRun(F, thr) {
    var best = [0, -1], s = -1, gap = 0, lastStrong = -1;
    for (var i = 0; i <= F.length; i++) {
      var strong = i < F.length && F[i] >= thr;
      if (strong) { if (s < 0) s = i; lastStrong = i; gap = 0; }
      else if (s >= 0) {
        gap++;
        if (gap > 2 || i === F.length) {
          if (lastStrong - s > best[1] - best[0]) best = [s, lastStrong];
          s = -1; gap = 0;
        }
      }
    }
    return best;
  }

  function clampRoi(img, roi) {
    if (!roi) return { x: 0, y: 0, w: img.width, h: img.height };
    var x = Math.max(0, Math.floor(roi.x)), y = Math.max(0, Math.floor(roi.y));
    return { x: x, y: y, w: Math.max(8, Math.min(img.width - x, Math.floor(roi.w))), h: Math.max(8, Math.min(img.height - y, Math.floor(roi.h))) };
  }

  function axisFit(img, roi, axis) {
    var P = profile(img, roi, axis), len = axis === 'x' ? roi.w : roi.h;
    var rp = roughPeriod(P, 4, Math.min(160, Math.floor(len / 4)));
    if (!rp) return null;
    var c = comb(P, rp.p);
    return { P: P, p: c.p, off: c.off, strength: rp.strength };
  }

  /* Main entry: returns {x0, y0, cw, ch, cols, rows, confidence} in image pixels, or null. */
  function detect(img, roi0) {
    var roi = clampRoi(img, roi0);
    var fx = axisFit(img, roi, 'x'), fy = axisFit(img, roi, 'y');
    if (!fx || !fy) return null;
    // boundary positions (image coordinates) across the whole box
    function teeth(f, base, len) {
      var t = [], k0 = Math.ceil(-f.off / f.p);
      for (var k = k0; f.off + k * f.p < len - 1; k++) t.push({ k: k, pos: base + f.off + k * f.p + 0.5 });
      return t;
    }
    var tx = teeth(fx, roi.x, roi.w), ty = teeth(fy, roi.y, roi.h);
    if (tx.length < 4 || ty.length < 4) return null;
    var Fx = tx.map(function (t) { return edgeFrac(img, 'x', t.pos, roi.y, roi.y + roi.h, fx.p / 2); });
    var Fy = ty.map(function (t) { return edgeFrac(img, 'y', t.pos, roi.x, roi.x + roi.w, fy.p / 2); });
    var mx = Math.max.apply(null, Fx), my = Math.max.apply(null, Fy);
    var rx = longestRun(Fx, Math.max(0.1, mx * 0.25)), ry = longestRun(Fy, Math.max(0.1, my * 0.25));
    // second pass: measure each boundary only over the grid's own extent (labels and margins no longer dilute it)
    if (rx[1] > rx[0] && ry[1] > ry[0]) {
      var yA = ty[ry[0]].pos, yB = ty[ry[1]].pos, xA = tx[rx[0]].pos, xB = tx[rx[1]].pos;
      Fx = tx.map(function (t) { return edgeFrac(img, 'x', t.pos, yA, yB, fx.p / 2); });
      Fy = ty.map(function (t) { return edgeFrac(img, 'y', t.pos, xA, xB, fy.p / 2); });
      mx = Math.max.apply(null, Fx); my = Math.max.apply(null, Fy);
      rx = longestRun(Fx, Math.max(0.1, mx * 0.25)); ry = longestRun(Fy, Math.max(0.1, my * 0.25));
    }
    if (rx[1] - rx[0] < 2 || ry[1] - ry[0] < 2) return null;
    var gx = refit(fx.P, fx.p, fx.off, tx[rx[0]].k, tx[rx[1]].k);
    var gy = refit(fy.P, fy.p, fy.off, ty[ry[0]].k, ty[ry[1]].k);
    var inner = 0, cnt = 0;
    for (var i = rx[0]; i <= rx[1]; i++) { inner += Fx[i]; cnt++; }
    for (i = ry[0]; i <= ry[1]; i++) { inner += Fy[i]; cnt++; }
    return {
      x0: roi.x + gx.off + tx[rx[0]].k * gx.p + 0.5,
      y0: roi.y + gy.off + ty[ry[0]].k * gy.p + 0.5,
      cw: gx.p, ch: gy.p,
      cols: rx[1] - rx[0], rows: ry[1] - ry[0],
      confidence: Math.max(0, Math.min(1, (inner / cnt) * Math.min(1, (fx.strength + fy.strength)))),
    };
  }

  /* ---------- colours ---------- */
  function lab(rgb) {
    function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    var r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
    var x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function dE(a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2])); }

  /* The dominant colour in the middle of each cell (ignores symbols, grid lines and JPEG fuzz). */
  function sampleCells(img, g) {
    var out = new Array(g.cols * g.rows);
    for (var r = 0; r < g.rows; r++) for (var c = 0; c < g.cols; c++) {
      var x0 = Math.round(g.x0 + (c + 0.22) * g.cw), x1 = Math.round(g.x0 + (c + 0.78) * g.cw);
      var y0 = Math.round(g.y0 + (r + 0.22) * g.ch), y1 = Math.round(g.y0 + (r + 0.78) * g.ch);
      var buckets = {}, bestK = null, bestN = 0;
      for (var y = Math.max(0, y0); y <= Math.min(img.height - 1, y1); y++) for (var x = Math.max(0, x0); x <= Math.min(img.width - 1, x1); x++) {
        var p = px(img, x, y), k = (p[0] >> 4) * 256 + (p[1] >> 4) * 16 + (p[2] >> 4);
        var bk = buckets[k] || (buckets[k] = [0, 0, 0, 0]);
        bk[0] += p[0]; bk[1] += p[1]; bk[2] += p[2]; bk[3]++;
        if (bk[3] > bestN) { bestN = bk[3]; bestK = k; }
      }
      var b = buckets[bestK];
      var col = b ? [b[0] / b[3], b[1] / b[3], b[2] / b[3]] : [255, 255, 255], tot = 0, ink = 0;
      for (var kk in buckets) { tot += buckets[kk][3]; var q = buckets[kk]; if (cdiff([q[0] / q[3], q[1] / q[3], q[2] / q[3]], col) > 120) ink += q[3]; }
      col.ink = tot ? ink / tot : 0;
      out[r * g.cols + c] = col;
    }
    return out;
  }

  var NAMES = [
    ['White', [250, 250, 248]], ['Cream', [240, 228, 200]], ['Light gray', [200, 200, 200]], ['Gray', [150, 150, 150]],
    ['Charcoal', [70, 70, 72]], ['Black', [20, 20, 22]], ['Red', [200, 40, 40]], ['Burgundy', [120, 30, 45]],
    ['Pink', [240, 160, 180]], ['Rose', [200, 110, 130]], ['Orange', [235, 130, 40]], ['Rust', [170, 80, 40]],
    ['Mustard', [210, 170, 50]], ['Yellow', [245, 215, 60]], ['Olive', [120, 120, 50]], ['Green', [60, 150, 70]],
    ['Forest', [35, 85, 50]], ['Sage', [150, 175, 140]], ['Mint', [170, 225, 195]], ['Teal', [30, 90, 100]],
    ['Aqua', [90, 190, 200]], ['Sky', [140, 190, 235]], ['Blue', [50, 90, 190]], ['Navy', [25, 35, 80]],
    ['Lavender', [180, 160, 220]], ['Purple', [110, 60, 150]], ['Plum', [90, 40, 80]], ['Brown', [110, 75, 50]],
    ['Tan', [195, 160, 120]], ['Oatmeal', [215, 200, 175]]
  ].map(function (n) { return [n[0], lab(n[1])]; });
  function colorName(rgb) {
    var L = lab(rgb), best = null, bd = Infinity;
    for (var i = 0; i < NAMES.length; i++) { var d = dE(L, NAMES[i][1]); if (d < bd) { bd = d; best = NAMES[i][0]; } }
    return best;
  }
  function hex(rgb) {
    return '#' + rgb.map(function (v) { var s = Math.round(Math.max(0, Math.min(255, v))).toString(16); return s.length < 2 ? '0' + s : s; }).join('');
  }

  /* Groups cell colours into the chart's palette. Returns {palette:[{hex,name,count,noStitch}], cells:[index per cell]}. */
  function cluster(colors, opts) {
    var T = (opts && opts.threshold) || 16;
    var labs = colors.map(lab), cl = [];
    var order = labs.map(function (_, i) { return i; });
    // seed from the most common exact-ish colours first
    var freq = {};
    colors.forEach(function (c) { var k = (c[0] >> 3) + ',' + (c[1] >> 3) + ',' + (c[2] >> 3); freq[k] = (freq[k] || 0) + 1; });
    order.sort(function (a, b) {
      var ka = (colors[a][0] >> 3) + ',' + (colors[a][1] >> 3) + ',' + (colors[a][2] >> 3), kb = (colors[b][0] >> 3) + ',' + (colors[b][1] >> 3) + ',' + (colors[b][2] >> 3);
      return freq[kb] - freq[ka];
    });
    order.forEach(function (i) {
      var best = -1, bd = Infinity;
      for (var j = 0; j < cl.length; j++) { var d = dE(labs[i], cl[j].lab); if (d < bd) { bd = d; best = j; } }
      if (best >= 0 && bd < T) {
        var c = cl[best]; c.n++;
        for (var t = 0; t < 3; t++) { c.sum[t] += colors[i][t]; c.lab[t] += (labs[i][t] - c.lab[t]) / c.n; }
      } else cl.push({ lab: labs[i].slice(), sum: colors[i].slice(), n: 1 });
    });
    function assign() {
      var idx = new Array(colors.length);
      cl.forEach(function (c) { c.m = 0; c.s2 = [0, 0, 0]; });
      for (var i = 0; i < labs.length; i++) {
        var best = 0, bd = Infinity;
        for (var j = 0; j < cl.length; j++) { var d = dE(labs[i], cl[j].lab); if (d < bd) { bd = d; best = j; } }
        idx[i] = best; cl[best].m++;
        for (var t = 0; t < 3; t++) cl[best].s2[t] += colors[i][t];
      }
      return idx;
    }
    var idx = assign();
    // merge near-duplicates and fold tiny specks into their nearest colour
    var changed = true, total = colors.length;
    while (changed && cl.length > 1) {
      changed = false;
      cl.forEach(function (c) { if (c.m) c.lab = lab([c.s2[0] / c.m, c.s2[1] / c.m, c.s2[2] / c.m]); });
      cl = cl.filter(function (c) { return c.m > 0; });
      outer: for (var a = 0; a < cl.length; a++) for (var b = 0; b < cl.length; b++) {
        if (a === b) continue;
        var d = dE(cl[a].lab, cl[b].lab), small = cl[a].m < Math.max(2, total * 0.004);
        if ((d < T * 1.1 && cl[a].m <= cl[b].m) || (small && d < 38 && cl[a].m <= cl[b].m)) { cl.splice(a, 1); changed = true; break outer; }
      }
      idx = assign();
    }
    // squares are saved as one character each (0-9, a-z): the rarest colours of a very busy picture join their nearest
    while (cl.length > 36) {
      var least = 0; cl.forEach(function (c, i) { if (c.m < cl[least].m) least = i; });
      cl.splice(least, 1); idx = assign();
    }
    // most common first
    var order2 = cl.map(function (_, i) { return i; }).sort(function (a, b) { return cl[b].m - cl[a].m; });
    var remap = {}; order2.forEach(function (o, i) { remap[o] = i; });
    var palette = order2.map(function (o) {
      var c = cl[o], rgb = [c.s2[0] / c.m, c.s2[1] / c.m, c.s2[2] / c.m], L = lab(rgb), chroma = Math.sqrt(L[1] * L[1] + L[2] * L[2]);
      return { hex: hex(rgb), srcs: [hex(rgb)], name: colorName(rgb), count: c.m, gray: chroma < 9 && L[0] > 40 && L[0] < 82 };
    });
    // a mid-gray in a chart with 3+ colours is almost always "no stitch"
    if (palette.length >= 3) palette.forEach(function (p) { p.noStitch = p.gray; });
    palette.forEach(function (p) { delete p.gray; if (!p.noStitch) p.noStitch = false; });
    return { palette: palette, cells: idx.map(function (i) { return remap[i]; }) };
  }

  /* Boxed number rows/columns along the edge (stitch or row numbers) look like grid cells: trim them.
     A label line has "ink" (digits) in most cells, all on the same background colour. */
  function trimLabels(img, g) {
    var Sy = typeof module !== 'undefined' && module.exports ? require('./symbols.js') : root.Symbols;
    for (var pass = 0; pass < 8; pass++) {
      var colors = sampleCells(img, g), changed = false, knitted = null;
      // an edge line full of symbols that also occur inside the chart is a row to knit, not a line of numbers
      function isKnitting(kind, idx) {
        var a = [];
        if (kind === 'row') for (var c = 0; c < g.cols; c++) a.push(idx * g.cols + c); else for (var r = 0; r < g.rows; r++) a.push(r * g.cols + idx);
        return (knitted || (knitted = Sy.interiorTest(img, g)))(a);
      }
      function isLabel(cells) {
        if (cells.length < 3) return false;
        var inked = 0, base = cells[0], same = true, inkSum = 0;
        for (var i = 0; i < cells.length; i++) {
          if (cells[i].ink > 0.04) inked++;
          inkSum += cells[i].ink;
          if (cdiff(cells[i], base) > 60) same = false;
        }
        return (same && inked / cells.length >= 0.7) || (inked / cells.length >= 0.85 && inkSum / cells.length > 0.2);
      }
      function line(kind, idx) {
        var a = [];
        if (kind === 'row') for (var c = 0; c < g.cols; c++) a.push(colors[idx * g.cols + c]);
        else for (var r = 0; r < g.rows; r++) a.push(colors[r * g.cols + idx]);
        return a;
      }
      // a margin line outside the grid has no cell edges running across it
      function empty(kind, idx) {
        var hit = 0, n = 0;
        if (kind === 'row') {
          var top = g.y0 + idx * g.ch;
          for (var c = 1; c < g.cols; c++) { n++; if (edgeFrac(img, 'x', g.x0 + c * g.cw, top, top + g.ch, g.cw / 2) > 0.8) hit++; }
        } else {
          var left = g.x0 + idx * g.cw;
          for (var r = 1; r < g.rows; r++) { n++; if (edgeFrac(img, 'y', g.y0 + r * g.ch, left, left + g.cw, g.ch / 2) > 0.8) hit++; }
        }
        return n > 0 && hit / n < 0.3;
      }
      function drop(kind, idx) { return empty(kind, idx) || (isLabel(line(kind, idx)) && !isKnitting(kind, idx)); }
      if (g.rows > 3 && drop('row', g.rows - 1)) { g.rows--; changed = true; }
      else if (g.rows > 3 && drop('row', 0)) { g.rows--; g.y0 += g.ch; changed = true; }
      else if (g.cols > 3 && drop('col', g.cols - 1)) { g.cols--; changed = true; }
      else if (g.cols > 3 && drop('col', 0)) { g.cols--; g.x0 += g.cw; changed = true; }
      if (!changed) return g;
    }
    return g;
  }

  /* Convenience: detect + read colours. */
  function analyze(img, roi, opts) {
    var g = detect(img, roi);
    if (!g) return null;
    trimLabels(img, g);
    var colors = sampleCells(img, g), cl = cluster(colors, opts);
    return { grid: g, palette: cl.palette, cells: cl.cells };
  }

  /* Re-read colours after the grid was adjusted by hand (keeps palette names when colours still match). */
  function reread(img, g, oldPalette, opts) {
    var colors = sampleCells(img, g), cl = cluster(colors, opts);
    if (oldPalette) cl.palette.forEach(function (p) {
      var L = lab(hexToRgb(p.hex)), best = null, bd = 20;
      oldPalette.forEach(function (o) { var d = dE(L, lab(hexToRgb(o.hex))); if (d < bd) { bd = d; best = o; } });
      if (best) { p.name = best.name; p.noStitch = best.noStitch; }
    });
    return { grid: g, palette: cl.palette, cells: cl.cells };
  }
  /* Re-read the cells of an adjusted grid against the colours already chosen: each cell goes to the palette
     entry whose detected shade (srcs) is nearest, so renames, recolours, merges and no-stitch flags survive. */
  function assign(img, g, palette) {
    var colors = sampleCells(img, g), refs = palette.map(function (p) { return (p.srcs && p.srcs.length ? p.srcs : [p.hex]).map(function (x) { return lab(hexToRgb(x)); }); });
    palette.forEach(function (p) { p.count = 0; });
    var cells = colors.map(function (c) {
      var L = lab(c), best = 0, bd = Infinity;
      for (var j = 0; j < refs.length; j++) for (var k = 0; k < refs[j].length; k++) { var d = dE(L, refs[j][k]); if (d < bd) { bd = d; best = j; } }
      palette[best].count++;
      return best;
    });
    return { grid: g, palette: palette, cells: cells };
  }
  function hexToRgb(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }

  var api = { detect: detect, assign: assign, trimLabels: trimLabels, sampleCells: sampleCells, cluster: cluster, analyze: analyze, reread: reread, colorName: colorName, hex: hex, hexToRgb: hexToRgb, lab: lab, dE: dE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Grid = api;
})(this);
