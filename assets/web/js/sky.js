/* Night sky seen up through pine trees, drawn in code. One static layer plus a few twinkling stars. */
(function (root) {
  'use strict';
  var canvas, ctx, base, W, H, dpr, twinklers = [], raf = 0, last = 0, running = false, enabled = true, shot = null, seedV = 20261115;

  function rnd() { seedV = (seedV * 16807) % 2147483647; return (seedV - 1) / 2147483646; }
  function gauss() { var u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  function paint() {
    seedV = 20261115;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = Math.round(window.innerWidth * dpr); H = Math.round(window.innerHeight * dpr);
    canvas.width = W; canvas.height = H;
    base = document.createElement('canvas'); base.width = W; base.height = H;
    var g = base.getContext('2d');

    // sky: deep at the zenith, softer toward the treeline, a faint warm glow low in the sky
    var sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#070d1b'); sky.addColorStop(0.45, '#0e1a31'); sky.addColorStop(0.78, '#1c2945'); sky.addColorStop(1, '#2a2f48');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    var glow = g.createRadialGradient(W * 0.62, H * 1.05, 0, W * 0.62, H * 1.05, H * 0.75);
    glow.addColorStop(0, 'rgba(214,150,110,.22)'); glow.addColorStop(0.5, 'rgba(120,90,120,.08)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);

    // the Milky Way: a soft diagonal band with dust lanes
    var ax = -0.15 * W, ay = 0.18 * H, bx = 1.15 * W, by = 0.62 * H, dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy), nx = -dy / len, ny = dx / len;
    var span = Math.min(W, H) * 0.16;
    g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 70; i++) {
      var t = rnd(), off = gauss() * span * 0.55, x = ax + dx * t + nx * off, y = ay + dy * t + ny * off, r = span * (0.35 + rnd() * 0.7);
      var hue = rnd() < 0.5 ? '186,196,236' : '226,206,214';
      var rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(' + hue + ',' + (0.035 + rnd() * 0.03) + ')'); rg.addColorStop(1, 'rgba(' + hue + ',0)');
      g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    for (i = 0; i < 26; i++) {
      var t2 = 0.1 + rnd() * 0.8, o2 = gauss() * span * 0.25, x2 = ax + dx * t2 + nx * o2, y2 = ay + dy * t2 + ny * o2, r2 = span * (0.15 + rnd() * 0.35);
      var dg = g.createRadialGradient(x2, y2, 0, x2, y2, r2);
      dg.addColorStop(0, 'rgba(6,10,22,.32)'); dg.addColorStop(1, 'rgba(6,10,22,0)');
      g.fillStyle = dg; g.beginPath(); g.arc(x2, y2, r2, 0, Math.PI * 2); g.fill();
    }

    // stars: many faint ones (denser in the band), a few bright with halos
    var n = Math.round(W * H / (dpr * dpr) / 190);
    twinklers = [];
    for (i = 0; i < n; i++) {
      var sx, sy;
      if (rnd() < 0.45) { var tt = rnd(), oo = gauss() * span * 0.5; sx = ax + dx * tt + nx * oo; sy = ay + dy * tt + ny * oo; }
      else { sx = rnd() * W; sy = Math.pow(rnd(), 1.25) * H; }
      if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      var m = Math.pow(rnd(), 4.5), rad = (0.3 + m * 1.3) * dpr, a = 0.18 + m * 0.78;
      var c = rnd(), col = c < 0.15 ? '255,222,196' : c < 0.35 ? '200,218,255' : '246,244,240';
      g.fillStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')';
      g.beginPath(); g.arc(sx, sy, rad, 0, Math.PI * 2); g.fill();
      if (m > 0.72) {
        var hg = g.createRadialGradient(sx, sy, 0, sx, sy, rad * 4.5);
        hg.addColorStop(0, 'rgba(' + col + ',.16)'); hg.addColorStop(1, 'rgba(' + col + ',0)');
        g.fillStyle = hg; g.beginPath(); g.arc(sx, sy, rad * 4.5, 0, Math.PI * 2); g.fill();
      }
      if (m > 0.3 && twinklers.length < 46 && rnd() < 0.5) twinklers.push({ x: sx, y: sy, r: rad * 1.25, col: col, ph: rnd() * 6.28, sp: 0.6 + rnd() * 1.6 });
    }

    // pines, looking up: tall trunks rise from the bottom corners and lean in toward the sky.
    // Each tree is a trunk with whorls of drooping branches; needles fringe every branch so edges stay soft.
    function pine(bx, by, tx, ty, maxW, color) {
      var ddx = tx - bx, ddy = ty - by, l2 = Math.sqrt(ddx * ddx + ddy * ddy), ux = ddx / l2, uy = ddy / l2, px = -uy, py = ux;
      g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round';
      g.lineWidth = Math.max(1.5 * dpr, maxW * 0.05);
      g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      var whorls = Math.round(l2 / (maxW * 0.085)) + 10;
      for (var s = 0; s < whorls; s++) {
        var f = Math.pow((s + rnd() * 0.6) / whorls, 0.9);          // 0 tip … 1 base
        var cx = tx - ddx * f, cy = ty - ddy * f;
        for (var side = -1; side <= 1; side += 2) {
          if (rnd() < 0.12 && f > 0.15) continue;                    // gaps let the sky through
          var len = maxW * (0.18 + 0.82 * Math.pow(f, 0.75)) * (0.55 + rnd() * 0.6);
          var droop = 0.35 + rnd() * 0.45;                           // how far the branch sags toward the base
          var ex = cx + side * px * len - ux * len * droop, ey = cy + side * py * len - uy * len * droop;
          var mx = cx + side * px * len * 0.55 + ux * len * 0.08, my = cy + side * py * len * 0.55 + uy * len * 0.08;
          g.lineWidth = Math.max(1 * dpr, len * 0.05);
          g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
          // needle tufts along the branch
          var tufts = Math.max(5, Math.round(len / (1.8 * dpr)));
          g.lineWidth = Math.max(1, 1.15 * dpr);
          g.beginPath();
          for (var k = 1; k <= tufts; k++) {
            var t = k / tufts, it = 1 - t;
            var qx = it * it * cx + 2 * it * t * mx + t * t * ex, qy = it * it * cy + 2 * it * t * my + t * t * ey;
            var nl = (len * 0.2 + 2.5 * dpr) * (1 - t * 0.55) * (0.6 + rnd() * 0.8);
            // needles hang down (toward the base) on both sides of the branch
            var a1 = Math.atan2(-uy, -ux) + (rnd() - 0.5) * 1.1 + side * 0.5;
            var a2 = Math.atan2(-uy, -ux) + (rnd() - 0.5) * 1.1 - side * 0.9;
            g.moveTo(qx, qy); g.lineTo(qx + Math.cos(a1) * nl, qy + Math.sin(a1) * nl);
            g.moveTo(qx, qy); g.lineTo(qx + Math.cos(a2) * nl * 0.7, qy + Math.sin(a2) * nl * 0.7);
          }
          g.stroke();
        }
      }
      // a dense core so the middle of the tree reads solid
      g.beginPath(); g.moveTo(tx, ty);
      g.lineTo(bx + px * maxW * 0.22, by + py * maxW * 0.22); g.lineTo(bx - px * maxW * 0.22, by - py * maxW * 0.22);
      g.closePath(); g.fill();
    }
    var layers = [
      { color: '#172137', n: 8, hMin: 0.2, hMax: 0.36, w: 0.11, lean: 0.03, edge: 0.55 },
      { color: '#0d1528', n: 6, hMin: 0.34, hMax: 0.58, w: 0.15, lean: 0.07, edge: 0.36 },
      { color: '#04070e', n: 4, hMin: 0.62, hMax: 0.95, w: 0.22, lean: 0.14, edge: 0.2 },
    ];
    layers.forEach(function (ly, li) {
      for (var k = 0; k < ly.n; k++) {
        var left = k % 2 === 0, f = rnd();
        var bxp = left ? (-0.1 + f * ly.edge) * W : (1.1 - f * ly.edge) * W;
        var h = (ly.hMin + rnd() * (ly.hMax - ly.hMin)) * H * (1 - f * 0.3);
        var lean = (left ? 1 : -1) * ly.lean * W * (0.6 + rnd() * 0.8);
        pine(bxp, H * 1.03, bxp + lean, H - h, ly.w * Math.min(W, H * 0.6) * (0.75 + rnd() * 0.5), ly.color);
      }
      // haze between layers so distance reads
      var hz = g.createLinearGradient(0, H * 0.4, 0, H);
      hz.addColorStop(0, 'rgba(46,58,92,0)'); hz.addColorStop(1, 'rgba(46,58,92,' + (li < 2 ? 0.2 : 0) + ')');
      g.fillStyle = hz; g.fillRect(0, 0, W, H);
    });

    // vignette and film grain, so it reads as a photograph rather than a vector drawing
    var vg = g.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * 0.3, W / 2, H * 0.5, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.42)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    var tile = document.createElement('canvas'); tile.width = tile.height = 128;
    var tg = tile.getContext('2d'), id = tg.createImageData(128, 128);
    for (i = 0; i < id.data.length; i += 4) { var v = Math.floor(rnd() * 255); id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 13; }
    tg.putImageData(id, 0, 0);
    g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(0, 0, W, H);

    ctx.drawImage(base, 0, 0);
  }

  function star(w, s) {
    var a = 0.5 + 0.5 * Math.sin(s * w.sp + w.ph);
    a = Math.pow(a, 3) * 0.75;
    if (a < 0.03) return;
    ctx.fillStyle = 'rgba(' + w.col + ',' + a.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2); ctx.fill();
  }
  function frame(t) {
    raf = 0;
    if (!running && !shot) return;
    var s = t / 1000, i;
    if (shot) {
      // a shooting star: the whole sky is redrawn only for the second it lasts
      if (!shot.t0) shot.t0 = t;
      var k = (t - shot.t0) / shot.ms;
      ctx.drawImage(base, 0, 0);
      if (running) for (i = 0; i < twinklers.length; i++) star(twinklers[i], s);
      if (k >= 1) shot = null;
      else {
        var e = 1 - Math.pow(1 - k, 2), hx = shot.x + shot.dx * e, hy = shot.y + shot.dy * e;
        var tail = Math.min(1, k * 4) * 0.34, tx = hx - shot.dx * tail, ty = hy - shot.dy * tail, fade = k < 0.75 ? 1 : (1 - k) / 0.25;
        var g = ctx.createLinearGradient(tx, ty, hx, hy);
        g.addColorStop(0, 'rgba(255,240,220,0)'); g.addColorStop(1, 'rgba(255,244,228,' + (0.9 * fade).toFixed(3) + ')');
        ctx.strokeStyle = g; ctx.lineWidth = 1.6 * dpr; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
        var hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 7 * dpr);
        hg.addColorStop(0, 'rgba(255,246,232,' + fade.toFixed(3) + ')'); hg.addColorStop(1, 'rgba(255,220,180,0)');
        ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hx, hy, 7 * dpr, 0, Math.PI * 2); ctx.fill();
      }
      last = 0;
    } else if (t - last > 90) {
      // twinkle: only the few pixels around each twinkling star are touched, not the whole screen
      last = t;
      for (i = 0; i < twinklers.length; i++) {
        var w = twinklers[i], pad = Math.ceil(w.r + 2), x0 = Math.max(0, Math.floor(w.x - pad)), y0 = Math.max(0, Math.floor(w.y - pad)), sz = pad * 2 + 1;
        ctx.drawImage(base, x0, y0, sz, sz, x0, y0, sz, sz);
        star(w, s);
      }
    }
    if (running || shot) raf = requestAnimationFrame(frame);
  }

  var Sky = {
    motion: true,
    init: function (el) {
      canvas = el; ctx = canvas.getContext('2d');
      // the sky is painted after the first screen is up, then fades in over the plain gradient
      setTimeout(function () { paint(); canvas.classList.add('ready'); Sky.sync(); }, 40);
      var to, lw = window.innerWidth, lh = window.innerHeight;
      window.addEventListener('resize', function () {
        clearTimeout(to);
        to = setTimeout(function () { if (window.innerWidth !== lw || window.innerHeight !== lh) { lw = window.innerWidth; lh = window.innerHeight; paint(); } }, 150);
      });
      document.addEventListener('visibilitychange', function () { Sky.sync(); });
    },
    /* twinkle only when visible, allowed, and not hidden behind the chart */
    setEnabled: function (on) { enabled = on; Sky.sync(); },
    sync: function () {
      if (!base) return;
      var want = enabled && !document.hidden;
      if (want && !running) { running = true; if (!raf) raf = requestAnimationFrame(frame); }
      else if (!want && running) { running = false; if (!shot) { if (raf) cancelAnimationFrame(raf); raf = 0; ctx.drawImage(base, 0, 0); } }
    },
    /* one shooting star across the open sky, for finishing something */
    shoot: function () {
      if (!Sky.motion || !base || document.hidden || shot) return;
      var fromLeft = rnd() < 0.5, x = (fromLeft ? 0.22 + rnd() * 0.2 : 0.78 - rnd() * 0.2) * W, y = (0.06 + rnd() * 0.1) * H, len = Math.min(W, H) * (0.42 + rnd() * 0.15);
      var ang = (fromLeft ? 0.42 : Math.PI - 0.42) + (rnd() - 0.5) * 0.2;
      shot = { x: x, y: y, dx: Math.cos(ang) * len, dy: Math.sin(ang) * len, ms: 950, t0: 0 };
      if (!raf) raf = requestAnimationFrame(frame);
    },
  };
  root.Sky = Sky;
})(this);
