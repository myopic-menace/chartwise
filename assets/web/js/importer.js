/* Importing charts: finds chart images inside a PDF (or reads a picture), detects the grid and colours,
   lets her check and adjust, then saves the chart to a part. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native, G = root.Grid;
  var MAXDIM = 2400, job = null, pdfjs = null;
  var IMPORT_SCREENS = { importList: 1, review: 1, pagePick: 1 };

  function loadPdfjs() {
    if (pdfjs) return Promise.resolve(pdfjs);
    var base = document.baseURI;
    return import(new URL('vendor/pdf.min.mjs', base).href).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', base).href;
      pdfjs = lib; return lib;
    });
  }
  function canvasOf(w, hh) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); return c; }
  function capped(src, w, hh) {
    var s = Math.min(1, MAXDIM / Math.max(w, hh)), c = canvasOf(w * s, hh * s), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function pixels(cv, maxDim) {
    var s = maxDim ? Math.min(1, maxDim / Math.max(cv.width, cv.height)) : 1, c = cv;
    if (s < 1) { c = canvasOf(cv.width * s, cv.height * s); var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, c.width, c.height); }
    var d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
    return { img: { width: d.width, height: d.height, data: d.data }, scale: s };
  }
  function scaleGrid(g, s) { return { x0: g.x0 / s, y0: g.y0 / s, cw: g.cw / s, ch: g.ch / s, cols: g.cols, rows: g.rows, confidence: g.confidence }; }
  /* full analysis at full resolution */
  function analyze(cv, roi) {
    var px = pixels(cv);
    var r = G.analyze(px.img, roi);
    return r;
  }
  function quickScore(cv) {
    var px = pixels(cv, 900), g = G.detect(px.img);
    if (g) G.trimLabels(px.img, g);
    return g ? scaleGrid(g, px.scale) : null;
  }
  /* pdf.js image object → canvas */
  function imgObjToCanvas(o) {
    if (!o || !o.width || !o.height) return null;
    var c = canvasOf(o.width, o.height), x = c.getContext('2d');
    if (o.bitmap) { x.drawImage(o.bitmap, 0, 0); return c; }
    if (!o.data) return null;
    var id = x.createImageData(o.width, o.height), out = id.data, src = o.data, n = o.width * o.height, i;
    if (o.kind === 3) out.set(src.subarray ? src.subarray(0, n * 4) : src);
    else if (o.kind === 2) for (i = 0; i < n; i++) { out[i * 4] = src[i * 3]; out[i * 4 + 1] = src[i * 3 + 1]; out[i * 4 + 2] = src[i * 3 + 2]; out[i * 4 + 3] = 255; }
    else if (o.kind === 1) {
      var rowBytes = (o.width + 7) >> 3;
      for (var y = 0; y < o.height; y++) for (var xx = 0; xx < o.width; xx++) {
        var bit = (src[y * rowBytes + (xx >> 3)] >> (7 - (xx & 7))) & 1, v = bit ? 255 : 0, k = (y * o.width + xx) * 4;
        out[k] = out[k + 1] = out[k + 2] = v; out[k + 3] = 255;
      }
    } else return null;
    x.putImageData(id, 0, 0);
    return c;
  }
  function getObj(page, id) {
    var store = id.indexOf('g_') === 0 ? page.commonObjs : page.objs;
    return new Promise(function (res) {
      var done = false;
      try { store.get(id, function (o) { done = true; res(o); }); } catch (e) { res(null); }
      setTimeout(function () { if (!done) res(null); }, 8000);
    });
  }

  /* ---------------- start ---------------- */
  var Importer = root.Importer = {};
  Importer.pdfjs = loadPdfjs;
  Importer.isImportScreen = function (name) { return !!IMPORT_SCREENS[name]; };
  /* free the pictures and the open PDF once the import screens are closed */
  Importer.release = function () {
    if (!job) return;
    var j = job; job = null;
    try { if (j.doc && j.doc.destroy) j.doc.destroy().catch(function () { }); } catch (e) { }
    j.cands = []; j.pages = [];
  };
  Importer.start = function (dest, file) {
    var pick = file ? Promise.resolve(file) : N.pickPattern();
    pick.then(function (f) {
      if (!f || !f.ok) { if (f && f.error) UI.toast('Couldn\'t open that file: ' + f.error); return; }
      App.popWhile(function (r) { return IMPORT_SCREENS[r.name]; }, true);   // a second import replaces one already open
      Importer.release();
      job = { dest: dest, file: f, cands: [], pages: [], status: 'Opening ' + (f.name || 'the file') + '…', added: {} };
      App.go('importList', {});
      read(job);
    });
  };
  /* re-open the review for a chart already in a part */
  Importer.adjust = function (p, pt) {
    var ch = pt.chart, im = new Image();
    im.onload = function () {
      var cv = canvasOf(im.naturalWidth, im.naturalHeight); cv.getContext('2d').drawImage(im, 0, 0);
      Importer.release();
      job = { dest: { p: p.id, part: pt.id }, adjusting: true, cands: [], pages: [], added: {} };
      var cand = { cv: cv, label: ch.name || 'Chart', grid: Object.assign({}, ch.grid), palette: M.clone(ch.palette), name: ch.name, opts: M.clone(ch.opts) };
      cand.cells = decode(ch.cells);
      job.cands.push(cand);
      App.go('review', { i: 0 });
    };
    im.onerror = function () { UI.toast('The chart picture is missing; import it again.'); };
    im.src = N.imageUrl(ch.imgId);
  };
  function decode(s) { var a = []; for (var i = 0; i < s.length; i++) a.push(parseInt(s.charAt(i), 36)); return a; }

  function isPdf(f) { return /pdf/i.test(f.mime || '') || /\.pdf$/i.test(f.name || ''); }
  function read(j) {
    if (isPdf(j.file)) return readPdf(j);
    var im = new Image();
    im.onload = function () {
      if (job !== j) return;
      var cv = capped(im, im.naturalWidth, im.naturalHeight);
      var cand = { cv: cv, label: j.file.name || 'Picture', fromPicture: true };
      j.cands.push(cand); j.status = null;
      App.go('review', { i: 0 }, { replace: true });
    };
    im.onerror = function () { if (job !== j) return; j.status = null; j.error = 'That file couldn\'t be read as a PDF or a picture.'; refreshIf('importList'); };
    im.src = j.file.url;
  }
  var CANCELLED = {};
  /* while scanning, only the status line and bar change: the screen isn't rebuilt for every page */
  function updateStatus(j) {
    var t = document.querySelector('.view:not(.leave) .loading .msg'), b = document.querySelector('.view:not(.leave) .loading .bar i');
    if (!t) return refreshIf('importList');
    t.textContent = j.status; if (b) b.style.width = Math.round((j.progress || 0) * 100) + '%';
  }
  function refreshIf(name) { var r = App.currentRoute && App.currentRoute(); if (r && r.name === name) App.refresh(); }

  function readPdf(j) {
    var lib;
    loadPdfjs().then(function (l) {
      lib = l;
      return fetch(j.file.url).then(function (r) { if (!r.ok) throw new Error('read ' + r.status); return r.arrayBuffer(); });
    }).then(function (buf) {
      return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    }).then(function (doc) {
      j.doc = doc; j.numPages = doc.numPages;
      var seen = {}, chain = Promise.resolve();
      for (var n = 1; n <= doc.numPages; n++) (function (n) {
        chain = chain.then(function () {
          if (job !== j) throw CANCELLED;
          j.status = 'Looking for charts on page ' + n + ' of ' + doc.numPages + '…'; j.progress = (n - 1) / doc.numPages; updateStatus(j);
          return doc.getPage(n).then(function (page) {
            j.pages[n - 1] = { n: n, page: page };
            return page.getOperatorList().then(function (ol) {
              var ids = [], OPS = lib.OPS;
              for (var i = 0; i < ol.fnArray.length; i++) {
                var fn = ol.fnArray[i];
                if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) { var id = ol.argsArray[i][0]; if (!seen[id]) { seen[id] = 1; ids.push(id); } }
                else if (fn === OPS.paintInlineImageXObject) ids.push(ol.argsArray[i][0]);
              }
              var c2 = Promise.resolve();
              ids.forEach(function (id) {
                c2 = c2.then(function () { return typeof id === 'string' ? getObj(page, id) : id; }).then(function (o) {
                  if (job !== j || !o || o.width < 120 || o.height < 80) return;
                  var cv = imgObjToCanvas(o); if (!cv) return;
                  cv = capped(cv, cv.width, cv.height);
                  var g = quickScore(cv);
                  j.cands.push({ cv: cv, page: n, label: 'Page ' + n, quick: g, chart: !!(g && g.confidence >= 0.5 && g.cols >= 6 && g.rows >= 4) });
                });
              });
              return c2;
            });
          });
        });
      })(n);
      return chain;
    }).then(function () {
      if (job !== j) return;
      j.status = null;
      j.cands.sort(function (a, b) { return (b.chart - a.chart) || (a.page - b.page); });
      var charts = j.cands.filter(function (c) { return c.chart; });
      refreshIf('importList');
      if (charts.length === 1 && j.dest) App.go('review', { i: j.cands.indexOf(charts[0]) });
    }).catch(function (e) {
      if (e === CANCELLED || job !== j) return;
      N.logError('pdf: ' + (e && e.stack || e));
      j.status = null;
      j.error = 'This PDF couldn\'t be opened' + (e && /password/i.test(e.message || '') ? ' because it\'s password protected.' : '.');
      refreshIf('importList');
    });
  }

  /* ---------------- screens ---------------- */
  App.Screens.importList = function () {
    var v = h('div.full');
    v.appendChild(App.topbar(App.backBtn(), 'Import a chart'));
    if (!job) return v;
    if (job.status) { v.appendChild(h('div.loading', [h('div.spinner'), h('div.msg', job.status), h('div.bar', { style: { width: '60%' } }, h('i', { style: { width: Math.round((job.progress || 0) * 100) + '%' } }))])); return v; }
    if (job.error) {
      v.appendChild(h('div.herobox', { style: { marginTop: '12vh' } }, [h('h1.hero.sm', 'That didn\'t open'), h('p.lede', job.error),
        h('div.btns', [h('button.btn.primary', { onclick: function () { var d = job.dest; App.back(); Importer.start(d); } }, 'Choose another file')])]));
      return v;
    }
    var charts = job.cands.filter(function (c) { return c.chart; }), others = job.cands.filter(function (c) { return !c.chart; });
    v.appendChild(h('h1.hero.sm', charts.length ? (charts.length === 1 ? 'Found 1 chart' : 'Found ' + charts.length + ' charts') : 'No charts found yet'));
    v.appendChild(h('p.lede', charts.length ? 'Tap one to check it and save it. You can come back for the others.' : 'Pick the page with the chart and draw a loose box around it.'));
    function grid(list) {
      return h('div.cands', list.map(function (c) {
        var i = job.cands.indexOf(c), url = c.thumb || (c.thumb = thumbUrl(c.cv));
        return h('button.cand.glass' + (job.added[i] ? '.added' : ''), { onclick: function () { App.go('review', { i: i }); } }, [
          h('div.im', { style: { backgroundImage: 'url(' + url + ')' } }),
          h('div.t', c.quick ? c.quick.cols + ' × ' + c.quick.rows + ' stitches' : 'Picture'),
          h('div.s', c.label),
        ]);
      }));
    }
    if (charts.length) v.appendChild(grid(charts));
    var nAdded = Object.keys(job.added).length;
    if (nAdded && job.lastProject) v.appendChild(h('div.btns', [h('button.btn.primary', { onclick: function () {
      var id = job.lastProject;
      App.popWhile(function (r) { return IMPORT_SCREENS[r.name]; }, true);
      App.go('project', { id: id });
    } }, nAdded === 1 ? 'Done: open the project' : 'Done: open the project (' + nAdded + ' charts)')]));
    if (job.pages.length) v.appendChild(h('div.btns', [h('button.btn', { onclick: function () { App.go('pagePick', {}); } }, [icon('file'), 'Pick from a page instead'])]));
    if (others.length) { v.appendChild(h('h2', 'Other pictures in the PDF')); v.appendChild(grid(others)); }
    return v;
  };
  function thumbUrl(cv) { var s = Math.min(1, 360 / Math.max(cv.width, cv.height)), t = canvasOf(cv.width * s, cv.height * s); t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', 0.85); }

  /* page picker + loose box, for charts drawn straight onto the page */
  App.Screens.pagePick = function (params) {
    var v = h('div.full');
    v.appendChild(App.topbar(App.backBtn(), params.n ? 'Page ' + params.n : 'Pick a page'));
    if (!job || !job.doc) return v;
    if (!params.n) {
      var grid = h('div.pages');
      job.pages.forEach(function (pg) {
        var im = h('img', { alt: 'Page ' + pg.n });
        renderPage(pg.page, 220).then(function (c) { im.src = c.toDataURL('image/jpeg', 0.8); }).catch(function () { });
        grid.appendChild(h('button', { onclick: function () { App.go('pagePick', { n: pg.n }); } }, [im, h('span', String(pg.n))]));
      });
      v.appendChild(h('p.lede', 'Which page is the chart on?'));
      v.appendChild(grid);
      return v;
    }
    var pg = job.pages[params.n - 1], wrap = h('div.review'), cv = h('canvas'), box = { x: 0.1, y: 0.15, w: 0.8, h: 0.6 };
    wrap.appendChild(cv);
    v.appendChild(h('p.lede', 'Drag the corners so the box loosely covers the chart. It doesn\'t need to be exact.'));
    v.appendChild(wrap);
    var page = null;
    renderPage(pg.page, 1100).then(function (c) { page = c; cv.width = c.width; cv.height = c.height; drawBox(); }).catch(function () { });
    function drawBox() {
      if (!page) return;
      var x = cv.getContext('2d'); x.drawImage(page, 0, 0);
      var W = cv.width, H = cv.height;
      x.fillStyle = 'rgba(8,12,24,.45)';
      x.fillRect(0, 0, W, box.y * H); x.fillRect(0, (box.y + box.h) * H, W, H); x.fillRect(0, box.y * H, box.x * W, box.h * H); x.fillRect((box.x + box.w) * W, box.y * H, W, box.h * H);
      x.strokeStyle = '#edb57e'; x.lineWidth = 4; x.strokeRect(box.x * W, box.y * H, box.w * W, box.h * H);
      x.fillStyle = '#edb57e';
      [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]].forEach(function (p) { x.beginPath(); x.arc(p[0] * W, p[1] * H, 16, 0, 7); x.fill(); });
    }
    var drag = null;
    wrap.addEventListener('pointerdown', function (e) {
      var r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      var corners = [['tl', box.x, box.y], ['tr', box.x + box.w, box.y], ['bl', box.x, box.y + box.h], ['br', box.x + box.w, box.y + box.h]], best = null, bd = 0.09;
      corners.forEach(function (c) { var d = Math.hypot(c[1] - px, (c[2] - py) * r.height / r.width); if (d < bd) { bd = d; best = c[0]; } });
      if (!best && px > box.x && px < box.x + box.w && py > box.y && py < box.y + box.h) best = 'move';
      if (!best) return;
      drag = { k: best, px: px, py: py, box: Object.assign({}, box) };
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, b = drag.box, dx = px - drag.px, dy = py - drag.py;
      var L = b.x, T = b.y, R = b.x + b.w, B = b.y + b.h;
      if (drag.k === 'move') { L += dx; R += dx; T += dy; B += dy; }
      if (drag.k[0] === 't') T += dy; if (drag.k[0] === 'b') B += dy;
      if (drag.k[1] === 'l') L += dx; if (drag.k[1] === 'r') R += dx;
      L = Math.max(0, Math.min(L, R - 0.05)); T = Math.max(0, Math.min(T, B - 0.05)); R = Math.min(1, Math.max(R, L + 0.05)); B = Math.min(1, Math.max(B, T + 0.05));
      box = { x: L, y: T, w: R - L, h: B - T }; drawBox();
    });
    wrap.addEventListener('pointerup', function () { drag = null; });
    var go = h('button.btn.primary.block', { style: { marginTop: '16px' }, onclick: function () {
      go.disabled = true; go.textContent = 'Finding the grid…';
      var vp1 = pg.page.getViewport({ scale: 1 }), roi = { x: box.x * vp1.width, y: box.y * vp1.height, w: box.w * vp1.width, h: box.h * vp1.height };
      var s = Math.min(MAXDIM / Math.max(roi.w, roi.h), 8);
      var c = canvasOf(roi.w * s, roi.h * s), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      pg.page.render({ canvasContext: x, viewport: pg.page.getViewport({ scale: s }), transform: [1, 0, 0, 1, -roi.x * s, -roi.y * s] }).promise.then(function () {
        job.cands.push({ cv: c, page: pg.n, label: 'Page ' + pg.n + ' (box)', chart: false, fromBox: true });
        App.go('review', { i: job.cands.length - 1 }, { replace: true });
      });
    } }, 'Find the grid');
    v.appendChild(go);
    return v;
  };
  function renderPage(page, width) {
    var vp1 = page.getViewport({ scale: 1 }), s = width / vp1.width, c = canvasOf(vp1.width * s, vp1.height * s), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    return page.render({ canvasContext: x, viewport: page.getViewport({ scale: s }) }).promise.then(function () { return c; });
  }

  /* ---------------- review ---------------- */
  App.Screens.review = function (params) {
    var v = h('div.full'), c = job && job.cands[params.i];
    v.appendChild(App.topbar(App.backBtn(), job && job.adjusting ? 'Adjust the grid' : 'Check the chart'));
    if (!c) return v;
    var busy = h('div.loading', [h('div.spinner'), 'Finding the stitches…']);
    var content = h('div');
    v.appendChild(content);
    if (!c.grid) {
      content.appendChild(busy);
      setTimeout(function () {
        var r = analyze(c.cv);
        if (r) { c.grid = r.grid; c.palette = r.palette; c.cells = r.cells; }
        c.analyzed = true;
        build();
      }, 30);
    } else setTimeout(build, 0);

    function reread() {
      var px = pixels(c.cv), r = G.assign(px.img, c.grid, c.palette);
      c.cells = r.cells;
    }
    function build() {
      content.innerHTML = '';
      var wrap = h('div.review'), cv = h('canvas');
      wrap.appendChild(cv);
      var scroller = h('div', { style: { overflowX: 'auto', borderRadius: '18px' } }, wrap);
      var head = h('div');
      content.appendChild(head);
      content.appendChild(scroller);
      function drawOverlay() {
        var W = c.cv.width, H = c.cv.height, need = c.grid ? c.grid.cols * 9 : 0, cssW = Math.max(scroller.clientWidth || 360, Math.min(need, 2400));
        wrap.style.width = cssW + 'px';
        var s = Math.min(1, (cssW * 2) / W);
        cv.width = Math.round(W * s); cv.height = Math.round(H * s);
        var x = cv.getContext('2d'); x.imageSmoothingQuality = 'high';
        x.drawImage(c.cv, 0, 0, cv.width, cv.height);
        if (!c.grid) return;
        var g = c.grid;
        x.save(); x.scale(s, s);
        var cellPx = Math.min(g.cw, g.ch) * s, step = cellPx > 7 ? 1 : 5;
        x.strokeStyle = 'rgba(214,90,170,.75)'; x.lineWidth = 1 / s; x.beginPath();
        for (var i = 0; i <= g.cols; i += step) { x.moveTo(g.x0 + i * g.cw, g.y0); x.lineTo(g.x0 + i * g.cw, g.y0 + g.rows * g.ch); }
        for (i = 0; i <= g.rows; i += step) { x.moveTo(g.x0, g.y0 + i * g.ch); x.lineTo(g.x0 + g.cols * g.cw, g.y0 + i * g.ch); }
        x.stroke();
        x.strokeStyle = '#d24fa0'; x.lineWidth = 3 / s; x.strokeRect(g.x0, g.y0, g.cols * g.cw, g.rows * g.ch);
        // cells marked "no stitch" get a light hatch so she can see what will be skipped
        x.fillStyle = 'rgba(210,79,160,.18)';
        for (var r = 0; r < g.rows; r++) for (var col = 0; col < g.cols; col++) {
          var p = c.palette[c.cells[r * g.cols + col]];
          if (p && p.noStitch) x.fillRect(g.x0 + col * g.cw, g.y0 + r * g.ch, g.cw, g.ch);
        }
        x.restore();
      }
      if (!c.grid) {
        head.appendChild(h('div.note.warn', { style: { marginBottom: '12px' } }, 'No stitch grid found in this picture. If it is a chart, try "Draw a box" below, or rotate it.'));
      } else {
        head.appendChild(h('h1.hero.sm', { style: { marginTop: '4px' } }, c.grid.cols + ' stitches × ' + c.grid.rows + ' rows'));
        head.appendChild(h('p.lede', { style: { marginBottom: '14px' } }, 'The pink grid should sit exactly on the chart\'s squares. Nudge an edge if it\'s off by a row or stitch.'));
      }
      requestAnimationFrame(drawOverlay);

      var tools = h('div.btns', [
        h('button.btn.small', { onclick: function () { rotate(); } }, [icon('rotate'), 'Rotate']),
        h('button.btn.small', { onclick: function () { boxMode(); } }, [icon('fit'), 'Draw a box']),
      ]);
      content.appendChild(tools);
      if (!c.grid) return;

      // edges and counts
      function nudge(side, d) {
        var g = c.grid;
        if (side === 'top') { if (d > 0 || g.rows > 2) { g.y0 -= d * g.ch; g.rows += d; } }
        if (side === 'bottom') { if (d > 0 || g.rows > 2) g.rows += d; }
        if (side === 'left') { if (d > 0 || g.cols > 2) { g.x0 -= d * g.cw; g.cols += d; } }
        if (side === 'right') { if (d > 0 || g.cols > 2) g.cols += d; }
        reread(); build();
      }
      content.appendChild(h('div.nudges', ['top', 'bottom', 'left', 'right'].map(function (sd) {
        return h('div.nudge', [h('div.l', sd[0].toUpperCase() + sd.slice(1) + ' edge'), h('div.b', [
          h('button', { 'aria-label': 'Move ' + sd + ' edge in', onclick: function () { nudge(sd, -1); } }, '−'),
          h('button', { 'aria-label': 'Move ' + sd + ' edge out', onclick: function () { nudge(sd, 1); } }, '+'),
        ])]);
      })));
      var colsIn = h('input.input', { type: 'number', inputmode: 'numeric', value: c.grid.cols }), rowsIn = h('input.input', { type: 'number', inputmode: 'numeric', value: c.grid.rows });
      function recount() {
        var g = c.grid, nc = parseInt(colsIn.value, 10), nr = parseInt(rowsIn.value, 10);
        if (nc >= 2 && nc <= 500 && nc !== g.cols) { g.cw = g.cw * g.cols / nc; g.cols = nc; }
        if (nr >= 2 && nr <= 800 && nr !== g.rows) { g.ch = g.ch * g.rows / nr; g.rows = nr; }
        reread(); build();
      }
      colsIn.addEventListener('change', recount); rowsIn.addEventListener('change', recount);
      content.appendChild(h('div.grid2', { style: { marginTop: '12px' } }, [UI.field('Stitches across', colsIn), UI.field('Rows', rowsIn)]));

      // colours
      content.appendChild(h('h2', 'Colours'));
      var pw = h('div.card.glass');
      c.palette.forEach(function (pal, k) {
        var sw = h('div.sw' + (pal.noStitch ? '.ns' : ''), { style: { background: pal.hex } }, h('input', { type: 'color', value: pal.hex, 'aria-label': 'Colour', oninput: function (e) { pal.hex = e.target.value; sw.style.background = pal.hex; } }));
        pw.appendChild(h('div.palrow', [sw,
          h('input.input.grow', { value: pal.name, 'aria-label': 'Colour name', oninput: function (e) { pal.name = e.target.value; } }),
          h('div.cnt', pal.count + ' sts'),
          h('button.chip' + (pal.noStitch ? '.on' : ''), { onclick: function () { pal.noStitch = !pal.noStitch; build(); } }, 'No stitch'),
          c.palette.length > 1 ? h('button.mini.icon-btn', { style: { width: '34px', height: '34px' }, 'aria-label': 'Merge colour', onclick: function () { merge(k); } }, icon('swap')) : null,
        ]));
      });
      content.appendChild(pw);
      content.appendChild(h('p.faint', { style: { fontSize: '13px', margin: '0 4px' } }, 'Rename colours to match your yarn (MC, CC, or the colour name). Gray "no stitch" squares are skipped.'));

      // setup
      c.opts = c.opts || { flat: false, repeats: 1 };
      content.appendChild(h('h2', 'How it\'s knit'));
      content.appendChild(h('div.card.glass', [
        UI.field('Chart name', h('input.input', { value: c.name || '', placeholder: c.label.indexOf('Page') === 0 ? 'Main chart' : c.label, oninput: function (e) { c.name = e.target.value; } })),
        UI.seg([['round', 'In the round'], ['flat', 'Flat']], c.opts.flat ? 'flat' : 'round', function (val) { c.opts.flat = val === 'flat'; }),
        h('div.toggle', [h('div', [h('div', 'Repeats around'), h('div.sub', 'Times the chart repeats across a row')]), UI.stepper(Math.max(1, c.opts.repeats | 0), 1, 40, function (n) { c.opts.repeats = n; })]),
      ]));

      // where it goes
      content.appendChild(destination());
      // the save button stays in reach however far down the colours and options go
      content.appendChild(h('div.savebar', h('button.btn.primary.block', { onclick: save }, job.adjusting ? 'Save changes' : 'Save chart')));
    }
    function merge(k) {
      UI.menu('Merge ' + c.palette[k].name + ' into…', c.palette.map(function (p, j) {
        if (j === k) return null;
        return { label: p.name, sub: p.count + ' sts', run: function () {
          c.cells = c.cells.map(function (x) { return x === k ? j : x > k ? x - 1 : x; });
          var a = c.palette[j], b = c.palette[k];
          a.count += b.count; a.srcs = (a.srcs || [a.hex]).concat(b.srcs || [b.hex]);
          c.palette.splice(k, 1); build();
        } };
      }));
    }
    function rotate() {
      var o = c.cv, r = canvasOf(o.height, o.width), x = r.getContext('2d');
      x.translate(r.width, 0); x.rotate(Math.PI / 2); x.drawImage(o, 0, 0);
      c.cv = r; c.thumb = null;
      content.innerHTML = ''; content.appendChild(busy);
      setTimeout(function () { var res = analyze(c.cv); c.grid = res && res.grid; c.palette = res && res.palette; c.cells = res && res.cells; build(); }, 30);
    }
    function boxMode() {
      content.innerHTML = '';
      var wrap = h('div.review'), cv = h('canvas'), box = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
      wrap.appendChild(cv);
      content.appendChild(h('p.lede', 'Drag the corners so the box loosely covers just the chart.'));
      content.appendChild(wrap);
      var s = Math.min(1, 1400 / Math.max(c.cv.width, c.cv.height));
      cv.width = Math.round(c.cv.width * s); cv.height = Math.round(c.cv.height * s);
      function draw() {
        var x = cv.getContext('2d'), W = cv.width, H = cv.height;
        x.drawImage(c.cv, 0, 0, W, H);
        x.fillStyle = 'rgba(8,12,24,.45)';
        x.fillRect(0, 0, W, box.y * H); x.fillRect(0, (box.y + box.h) * H, W, H); x.fillRect(0, box.y * H, box.x * W, box.h * H); x.fillRect((box.x + box.w) * W, box.y * H, W, box.h * H);
        x.strokeStyle = '#edb57e'; x.lineWidth = 4; x.strokeRect(box.x * W, box.y * H, box.w * W, box.h * H);
        x.fillStyle = '#edb57e';
        [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]].forEach(function (p) { x.beginPath(); x.arc(p[0] * W, p[1] * H, 14, 0, 7); x.fill(); });
      }
      draw();
      var drag = null;
      wrap.addEventListener('pointerdown', function (e) {
        var r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, best = null, bd = 0.1;
        [['tl', box.x, box.y], ['tr', box.x + box.w, box.y], ['bl', box.x, box.y + box.h], ['br', box.x + box.w, box.y + box.h]].forEach(function (q) { var d = Math.hypot(q[1] - px, (q[2] - py) * r.height / r.width); if (d < bd) { bd = d; best = q[0]; } });
        if (!best && px > box.x && px < box.x + box.w && py > box.y && py < box.y + box.h) best = 'move';
        if (!best) return;
        drag = { k: best, px: px, py: py, box: Object.assign({}, box) }; wrap.setPointerCapture(e.pointerId);
      });
      wrap.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, b = drag.box, dx = px - drag.px, dy = py - drag.py;
        var L = b.x, T = b.y, R = b.x + b.w, B = b.y + b.h;
        if (drag.k === 'move') { L += dx; R += dx; T += dy; B += dy; }
        if (drag.k[0] === 't') T += dy; if (drag.k[0] === 'b') B += dy;
        if (drag.k[1] === 'l') L += dx; if (drag.k[1] === 'r') R += dx;
        L = Math.max(0, Math.min(L, R - 0.05)); T = Math.max(0, Math.min(T, B - 0.05)); R = Math.min(1, Math.max(R, L + 0.05)); B = Math.min(1, Math.max(B, T + 0.05));
        box = { x: L, y: T, w: R - L, h: B - T }; draw();
      });
      wrap.addEventListener('pointerup', function () { drag = null; });
      content.appendChild(h('div.btns', [
        h('button.btn', { onclick: build }, 'Cancel'),
        h('button.btn.primary', { onclick: function () {
          var roi = { x: box.x * c.cv.width, y: box.y * c.cv.height, w: box.w * c.cv.width, h: box.h * c.cv.height };
          content.innerHTML = ''; content.appendChild(busy);
          setTimeout(function () {
            var res = analyze(c.cv, roi);
            if (res) { c.grid = res.grid; c.palette = res.palette; c.cells = res.cells; } else UI.toast('Still no grid in that box');
            build();
          }, 30);
        } }, 'Find the grid'),
      ]));
    }
    function destination() {
      var S = App.S, d = job.dest, wrap = h('div');
      if (d) {
        var p = M.findProject(S, d.p), pt = M.findPart(p, d.part);
        if (p && pt) { wrap.appendChild(h('p.faint.center', { style: { fontSize: '14px', marginTop: '16px' } }, 'Saving to ' + p.name + ' › ' + pt.name + (pt.chart && !job.adjusting ? ' (replaces its chart)' : ''))); return wrap; }
      }
      wrap.appendChild(h('h2', 'Save it to'));
      var projSel = h('select.input', [h('option', { value: '' }, 'A new project')].concat(S.projects.filter(function (p) { return p.status !== 'done'; }).map(function (p) { var o = h('option', { value: p.id }, p.name); if (job.lastProject === p.id) o.selected = true; return o; })));
      var newName = h('input.input', { placeholder: 'Project name', value: job.newProjectName || (job.file && job.file.name ? job.file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ') : '') });
      var partName = h('input.input', { placeholder: 'Part name (e.g. Hand)', value: c.partName || '' });
      partName.addEventListener('input', function () { c.partName = partName.value; });
      newName.addEventListener('input', function () { job.newProjectName = newName.value; });
      function vis() { newName.style.display = projSel.value ? 'none' : ''; if (job) job.lastProject = projSel.value || null; }
      projSel.addEventListener('change', vis);
      wrap.appendChild(h('div.card.glass.stack', [projSel, newName, partName]));
      requestAnimationFrame(vis);
      return wrap;
    }
    function save() {
      var S = App.S, g = c.grid, p, pt;
      if (job.dest) { p = M.findProject(S, job.dest.p); pt = M.findPart(p, job.dest.part); }
      if (!pt) {
        if (job.lastProject) p = M.findProject(S, job.lastProject);
        if (!p) {
          p = M.newProject(job.newProjectName || (job.file && job.file.name ? job.file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ') : 'New project'));
          S.projects.push(p); job.lastProject = p.id;
        }
        pt = M.newPart(c.partName || c.name || 'Chart');
        p.parts.push(pt);
      }
      // store the picture (already capped in size) and the chart
      // the PDF the chart came from stays with the project, so the pattern can be read in the app
      var srcPdf = null;
      if (job.file && isPdf(job.file) && !job.adjusting) {
        srcPdf = p.pdfs.filter(function (x) { return x.file === (job.file.name || ''); })[0] || App.attachPdf(p, job.file, job.numPages);
      }
      var old = pt.chart, imgId = M.uid();
      N.saveImage(imgId, c.cv.toDataURL('image/png'));
      var ch = M.fixChart({
        name: c.name || (old && old.name) || '', imgId: imgId, imgW: c.cv.width, imgH: c.cv.height,
        grid: { x0: g.x0, y0: g.y0, cw: g.cw, ch: g.ch, cols: g.cols, rows: g.rows },
        palette: c.palette.map(function (x) { return { hex: x.hex, name: x.name, noStitch: !!x.noStitch, srcs: x.srcs || [x.hex] }; }),
        cells: M.encodeCells(c.cells), opts: Object.assign({ flat: false, repeats: 1, ws1: false }, c.opts || {}),
        view: old ? old.view : 'original',
      });
      if (srcPdf && c.page) { ch.srcPdf = srcPdf.id; ch.srcPage = c.page; }
      else if (old && old.srcPdf) { ch.srcPdf = old.srcPdf; ch.srcPage = old.srcPage; }
      if (job.adjusting && old) { ch.progress = { row: Math.min(old.progress.row, g.rows), st: 0 }; ch.history = []; ch.notes = old.notes || {}; ch.vp = old.vp; }
      pt.chart = ch;
      if (old) App.dropImage(old.imgId);
      job.lastProject = p.id;
      App.touch(p); App.save();
      job.added[job.cands.indexOf(c)] = true;
      var charts = job.cands.filter(function (x) { return x.chart; });
      UI.toast(job.adjusting ? 'Grid updated' : 'Chart saved to ' + p.name);
      if (job.adjusting) App.popWhile(function (r) { return IMPORT_SCREENS[r.name]; });
      else if (job.dest) { App.popWhile(function (r) { return IMPORT_SCREENS[r.name]; }, true); App.go('knit', { p: p.id, part: pt.id }); }
      else if (charts.length <= 1) { App.popWhile(function (r) { return IMPORT_SCREENS[r.name]; }, true); App.openPart(p, pt, true); }
      else App.back();
    }
    return v;
  };
})(this);
