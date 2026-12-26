/* The pattern PDF, kept with the project and readable inside the app, with a small row tracker docked underneath
   so she can read the instructions and still see (and tick off) where she is. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native;
  var MAX_PAGE_PX = 12e6, BUDGET_PX = 30e6;

  function cleanName(n) { return String(n || 'Pattern').replace(/\.pdf$/i, '').replace(/^[0-9a-f]{6,}-/i, '').replace(/[_]+/g, ' ').trim() || 'Pattern'; }

  /* keep a picked PDF with the project */
  App.attachPdf = function (p, file, pages) {
    var id = M.uid();
    if (!N.keepPdf(file, id)) { UI.toast('The PDF couldn\'t be saved with the project'); return null; }
    var d = { id: id, name: cleanName(file.name), file: file.name || '', pages: pages || 0 };
    p.pdfs.push(d); App.touch(p); App.save();
    return d;
  };
  App.pickPdf = function (p) {
    return N.pickPdf().then(function (f) {
      if (!f || !f.ok) { if (f && f.error) UI.toast('Couldn\'t open that file: ' + f.error); return null; }
      if (!/pdf/i.test(f.mime || '') && !/\.pdf$/i.test(f.name || '')) { UI.toast('That isn\'t a PDF'); return null; }
      return App.attachPdf(p, f, 0);
    });
  };
  App.dropPdf = function (id) { if (id && !M.pdfInUse(App.S, id)) N.deletePdf(id); };
  /* open the project's pattern (the one read last), or offer to add it */
  App.openPattern = function (p, pt) {
    var d = p.pdfs.filter(function (x) { return x.id === p.pdfLast; })[0] || p.pdfs[0];
    if (d) return App.go('pattern', { p: p.id, pdf: d.id, part: pt ? pt.id : null });
    UI.sheet(function (close) {
      return [h('h3', 'Add the pattern PDF'), h('p.muted', 'Keep the pattern with this project so you can read it here, with your row tracker underneath. PDFs you import charts from are added automatically from now on.'),
        h('div.btns', [h('button.btn', { onclick: close }, 'Not now'), h('button.btn.primary', { onclick: function () {
          close();
          App.pickPdf(p).then(function (nd) { if (nd) App.go('pattern', { p: p.id, pdf: nd.id, part: pt ? pt.id : null }); });
        } }, 'Choose the PDF')])];
    });
  };

  /* from a counter: open the pattern ready to drag a box, and put that piece on the counter */
  App.clipFromPattern = function (p, pt, c) {
    var d = p.pdfs.filter(function (x) { return x.id === p.pdfLast; })[0] || p.pdfs[0];
    if (!d) return App.openPattern(p, pt);
    App.go('pattern', { p: p.id, pdf: d.id, part: pt.id, clipFor: c.id });
  };

  App.Screens.pattern = function (params, route) {
    var S = App.S, p = M.findProject(S, params.p), d = p && p.pdfs.filter(function (x) { return x.id === params.pdf; })[0];
    if (!d) { setTimeout(App.back); return h('div'); }
    p.pdfLast = d.id;
    var el = h('div.pattern'), alive = true, doc = null, pages = [], zoom = Math.max(1, Math.min(5, (d.pos && d.pos.zoom) || 1)), baseW = 0, io = null, dpr = Math.min(window.devicePixelRatio || 1, 3);

    /* ---- top ---- */
    var pageChip = h('button.chip.pagechip', { 'aria-label': 'Go to a page', onclick: pickPage }, '…');
    el.appendChild(h('div.topbar', [App.backBtn(), h('div.title', d.name), pageChip, App.moreBtn(menu)]));

    /* ---- tools: mark up the pattern, or clip a piece of it ---- */
    var mode = params.clipFor ? 'clip' : null, color = '#e23b3b', tools = h('div.ptools');
    el.appendChild(tools);

    /* ---- pages ---- */
    var pagesEl = h('div.pdfpages'), scroller = h('div.pdfscroll', pagesEl), status = h('div.loading', [h('div.spinner'), h('div.msg', 'Opening the pattern…')]);
    var stage = h('div.pdfstage', [scroller, status, h('div.zoomhint', [
      h('button', { 'aria-label': 'Zoom out', onclick: function () { setZoom(zoom / 1.4, scroller.clientWidth / 2, scroller.clientHeight / 2); } }, icon('zoomOut')),
      h('button', { 'aria-label': 'Zoom in', onclick: function () { setZoom(zoom * 1.4, scroller.clientWidth / 2, scroller.clientHeight / 2); } }, icon('zoomIn')),
      h('button', { 'aria-label': 'Fit the page width', onclick: function () { setZoom(1, scroller.clientWidth / 2, scroller.clientHeight / 2); } }, icon('fit')),
      h('button', { 'aria-label': 'Turn this page', onclick: turnPage }, icon('rotate')),
    ])]);
    /* charts are often printed sideways: any page can be turned, and stays turned */
    function turnPage() {
      if (!pages.length) return;
      var pg = pages[currentPage() - 1];
      d.rots = d.rots || {};
      d.rots[pg.n] = ((d.rots[pg.n] || 0) + 270) % 360;   // a quarter turn to the left each tap
      if (!d.rots[pg.n]) delete d.rots[pg.n];
      pg.z = 0; pg.turned = true; App.saveSoon();
      want(pg);   // (the marks are redrawn when the turned page reports its new shape)
    }
    el.appendChild(stage);

    function fail(msg) {
      if (!alive) return;
      status.innerHTML = '';
      UI.add(status, [h('div.msg', msg), h('button.btn.primary', { onclick: function () {
        N.pickPdf().then(function (f) {
          if (!f || !f.ok) return;
          if (N.keepPdf(f, d.id)) { d.file = f.name || d.file; App.save(); App.refresh(); } else UI.toast('The PDF couldn\'t be saved');
        });
      } }, 'Choose the PDF again')]);
    }
    function load() {
      var url = N.pdfUrl(d.id), lib;
      if (!url) return fail('This PDF isn\'t stored on the phone any more.');
      Importer.pdfjs().then(function (l) { lib = l; return fetch(url); }).then(function (r) {
        if (!r.ok) throw new Error('missing');
        return r.arrayBuffer();
      }).then(function (buf) {
        return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
      }).then(function (dc) {
        if (!alive) { dc.destroy(); return; }
        doc = dc;
        if (d.pages !== doc.numPages) { d.pages = doc.numPages; App.saveSoon(); }
        return doc.getPage(1).then(function (pg1) {
          if (!alive) return;
          var v = pg1.getViewport({ scale: 1 });
          build(v.width / v.height);
        });
      }).catch(function (e) {
        if (e && e.message !== 'missing') N.logError('pattern: ' + (e && e.stack || e));
        fail(e && e.message === 'missing' ? 'This PDF isn\'t stored on the phone any more.' : 'This PDF couldn\'t be opened.');
      });
    }
    function build(ratio) {
      status.remove();
      measure();
      io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) { var pg = pages[en.target._n - 1]; pg.visible = en.isIntersecting; if (pg.visible) want(pg); });
      }, { root: scroller, rootMargin: '500px 0px' });
      for (var n = 1; n <= doc.numPages; n++) {
        var w = h('div.pdfpage', { style: { aspectRatio: String(ratio) } }, h('span.num', String(n)));
        w._n = n;
        var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'marks'); svg.setAttribute('preserveAspectRatio', 'none');
        w.appendChild(svg);
        var pgo = { n: n, el: w, svg: svg, ratio: ratio, canvas: null, z: 0, px: 0, visible: false, busy: false };
        pages.push(pgo); drawMarks(pgo);
        pagesEl.appendChild(w); io.observe(w);
      }
      // back to where she was reading; the first time, the page her current chart came from
      var pos = d.pos || { page: startPage(), frac: 0 };
      requestAnimationFrame(function () {
        var pg = pages[Math.max(0, Math.min(pages.length - 1, (pos.page || 1) - 1))];
        scroller.scrollTop = pg.el.offsetTop + (pos.frac || 0) * pg.el.offsetHeight - 8;
        if (pos.fx) scroller.scrollLeft = pos.fx * pagesEl.offsetWidth;
        onScroll();
      });
    }
    function startPage() {
      var pt = trackPart;
      return pt && pt.chart && pt.chart.srcPdf === d.id && pt.chart.srcPage ? pt.chart.srcPage : 1;
    }
    function measure() { baseW = Math.max(120, scroller.clientWidth - 16); pagesEl.style.width = Math.round(baseW * zoom) + 'px'; }

    /* pages are drawn one at a time as they come into view, sharp for the current zoom; far-away ones are let go */
    var queue = [], drawing = false;
    function want(pg) {
      if (pg.busy || (pg.canvas && pg.z && zoom / pg.z < 1.3 && zoom / pg.z > 0.45)) return;
      if (queue.indexOf(pg) < 0) queue.push(pg);
      pump();
    }
    function pump() {
      if (drawing || !alive || !doc) return;
      var pg = queue.shift(); if (!pg) return;
      if (!pg.visible) return pump();
      drawing = true; pg.busy = true;
      var z = zoom;
      doc.getPage(pg.n).then(function (page) {
        var rot = ((page.rotate || 0) + ((d.rots && d.rots[pg.n]) || 0)) % 360;
        var v1 = page.getViewport({ scale: 1, rotation: rot });
        pg.el.style.aspectRatio = String(v1.width / v1.height);
        if (pg.ratio !== v1.width / v1.height) { pg.ratio = v1.width / v1.height; drawMarks(pg); }
        if (pg.turned) { pg.turned = false; drawMarks(pg); scroller.scrollTop = pg.el.offsetTop - 8; }
        var s = Math.min(baseW * z * dpr / v1.width, Math.sqrt(MAX_PAGE_PX / (v1.width * v1.height)));
        var vp = page.getViewport({ scale: s, rotation: rot }), c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        return page.render({ canvasContext: x, viewport: vp }).promise.then(function () {
          if (!alive) return;
          if (pg.canvas) pg.canvas.remove();
          pg.canvas = c; pg.z = z; pg.px = c.width * c.height;
          pg.el.insertBefore(c, pg.svg); pg.el.classList.add('ready');
          trim(pg);
        });
      }).catch(function () { }).then(function () {
        pg.busy = false; drawing = false;
        if (alive && pg.visible && Math.abs(zoom - z) / z > 0.3) want(pg);   // zoom moved on while drawing
        pump();
      });
    }
    function trim(keep) {
      var total = 0, cur = currentPage();
      pages.forEach(function (q) { total += q.px; });
      if (total <= BUDGET_PX) return;
      pages.filter(function (q) { return q.canvas && q !== keep && !q.visible; })
        .sort(function (a, b) { return Math.abs(b.n - cur) - Math.abs(a.n - cur); })
        .forEach(function (q) { if (total > BUDGET_PX) { total -= q.px; q.canvas.remove(); q.canvas = null; q.px = 0; q.z = 0; q.el.classList.remove('ready'); } });
    }

    /* ---- zoom: buttons, double-tap, pinch. The point under the fingers stays put. ---- */
    var sharpen = 0;
    function setZoom(z, cx, cy) {
      z = Math.max(1, Math.min(5, z));
      if (!baseW || Math.abs(z - zoom) < 0.001) return;
      var r = z / zoom, sx = scroller.scrollLeft + cx, sy = scroller.scrollTop + cy;
      zoom = z; pagesEl.style.width = Math.round(baseW * zoom) + 'px';
      scroller.scrollLeft = sx * r - cx; scroller.scrollTop = sy * r - cy;
      clearTimeout(sharpen);
      sharpen = setTimeout(function () { pages.forEach(function (q) { if (q.visible) want(q); }); savePos(); }, 260);
    }
    function rel(t) { var r = scroller.getBoundingClientRect(); return { x: t.clientX - r.left, y: t.clientY - r.top }; }
    var pinch = null, lastClick = 0, lastPt = null;
    scroller.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) { var a = rel(e.touches[0]), b = rel(e.touches[1]); pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: zoom, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; cancelStroke(); }
    }, { passive: true });
    scroller.addEventListener('touchmove', function (e) {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      var a = rel(e.touches[0]), b = rel(e.touches[1]);
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (mode) { scroller.scrollLeft -= mx - pinch.cx; scroller.scrollTop -= my - pinch.cy; }
      pinch.cx = mx; pinch.cy = my;
      setZoom(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, mx, my);
    }, { passive: false });
    scroller.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; }, { passive: true });
    scroller.addEventListener('touchcancel', function () { pinch = null; }, { passive: true });
    scroller.addEventListener('click', function (e) {
      if (mode) return;
      var now = Date.now(), q = rel(e);
      if (now - lastClick < 320 && lastPt && Math.hypot(q.x - lastPt.x, q.y - lastPt.y) < 40) { lastClick = 0; setZoom(zoom < 1.6 ? 2.4 : 1, q.x, q.y); }
      else { lastClick = now; lastPt = q; }
    });

    /* ---- marks: pen, highlighter and eraser. Points are kept as fractions of the unturned page, so they stay
       put through zooming and page turns. ---- */
    var NS = 'http://www.w3.org/2000/svg', undo = [], stroke = null;
    d.marks = d.marks || {};
    function rotOf(pg) { return (d.rots && d.rots[pg.n]) || 0; }
    function toPage(pg, x, y) { var r = rotOf(pg); return r === 90 ? [y, 1 - x] : r === 180 ? [1 - x, 1 - y] : r === 270 ? [1 - y, x] : [x, y]; }
    function toView(pg, u, v) { var r = rotOf(pg); return r === 90 ? [1 - v, u] : r === 180 ? [1 - u, 1 - v] : r === 270 ? [v, 1 - u] : [u, v]; }
    function pointsAttr(pg, pts, H) {
      var out = '';
      for (var i = 0; i < pts.length; i += 2) { var q = toView(pg, pts[i], pts[i + 1]); out += (q[0] * 1000).toFixed(1) + ',' + (q[1] * H).toFixed(1) + ' '; }
      return out;
    }
    function lineEl(pg, m, H) {
      var pl = document.createElementNS(NS, 'polyline');
      pl.setAttribute('points', pointsAttr(pg, m.pts, H));
      pl.setAttribute('class', m.t === 'hl' ? 'hl' : 'pen');
      pl.setAttribute('stroke', m.c); pl.setAttribute('stroke-width', m.t === 'hl' ? 20 : 3.4);
      return pl;
    }
    function drawMarks(pg) {
      var H = 1000 / pg.ratio, list = d.marks[pg.n] || [];
      pg.svg.setAttribute('viewBox', '0 0 1000 ' + H.toFixed(1));
      while (pg.svg.firstChild) pg.svg.removeChild(pg.svg.firstChild);
      list.forEach(function (m) { pg.svg.appendChild(lineEl(pg, m, H)); });
    }
    function saveMarks() { App.touch(p); App.saveSoon(); }
    function pageAt(e) { var w = e.target.closest ? e.target.closest('.pdfpage') : null; return w ? pages[w._n - 1] : null; }
    function frac(pg, e) { var r = pg.el.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; }
    function cancelStroke() {
      if (!stroke) return;
      if (stroke.el) stroke.el.remove();
      if (stroke.box) stroke.box.remove();
      stroke = null;
    }
    function eraseAt(pg, f) {
      var list = d.marks[pg.n] || [], uv = toPage(pg, f[0], f[1]), hit = -1, tol = 0.014;
      for (var i = list.length - 1; i >= 0 && hit < 0; i--) {
        var pts = list[i].pts, reach = tol + (list[i].t === 'hl' ? 0.01 : 0);
        for (var k = 0; k + 3 < pts.length || k === 0; k += 2) {
          var ax = pts[k], ay = pts[k + 1], bx = pts[k + 2] === undefined ? ax : pts[k + 2], by = pts[k + 3] === undefined ? ay : pts[k + 3];
          var dx = bx - ax, dy = by - ay, t = dx || dy ? Math.max(0, Math.min(1, ((uv[0] - ax) * dx + (uv[1] - ay) * dy) / (dx * dx + dy * dy))) : 0;
          if (Math.hypot(uv[0] - (ax + dx * t), uv[1] - (ay + dy * t)) < reach) { hit = i; break; }
          if (pts.length < 4) break;
        }
      }
      if (hit < 0) return;
      undo.push({ n: pg.n, op: 'del', at: hit, m: list[hit] });
      list.splice(hit, 1); drawMarks(pg); saveMarks(); drawTools();
    }
    pagesEl.addEventListener('pointerdown', function (e) {
      if (!mode || pinch || stroke) return;
      var pg = pageAt(e); if (!pg) return;
      var f = frac(pg, e);
      try { pagesEl.setPointerCapture(e.pointerId); } catch (x) { }
      if (mode === 'erase') { stroke = { id: e.pointerId, pg: pg, erase: true }; eraseAt(pg, f); return; }
      if (mode === 'clip') {
        var box = h('div.cliprect'); pg.el.appendChild(box);
        stroke = { id: e.pointerId, pg: pg, box: box, x0: f[0], y0: f[1], x1: f[0], y1: f[1] };
        return;
      }
      var m = { t: mode, c: color, pts: toPage(pg, f[0], f[1]) }, elx = lineEl(pg, m, 1000 / pg.ratio);
      pg.svg.appendChild(elx);
      stroke = { id: e.pointerId, pg: pg, m: m, el: elx, last: f };
    });
    pagesEl.addEventListener('pointermove', function (e) {
      if (!stroke || e.pointerId !== stroke.id) return;
      var pg = stroke.pg, f = frac(pg, e);
      if (stroke.erase) return eraseAt(pg, f);
      if (stroke.box) {
        stroke.x1 = f[0]; stroke.y1 = f[1];
        var s = stroke.box.style;
        s.left = Math.min(stroke.x0, f[0]) * 100 + '%'; s.top = Math.min(stroke.y0, f[1]) * 100 + '%';
        s.width = Math.abs(f[0] - stroke.x0) * 100 + '%'; s.height = Math.abs(f[1] - stroke.y0) * 100 + '%';
        return;
      }
      if (Math.hypot(f[0] - stroke.last[0], (f[1] - stroke.last[1]) / pg.ratio) < 0.003) return;   // skip points that barely moved
      stroke.last = f;
      var uv = toPage(pg, f[0], f[1]); stroke.m.pts.push(uv[0], uv[1]);
      stroke.el.setAttribute('points', pointsAttr(pg, stroke.m.pts, 1000 / pg.ratio));
    });
    function endStroke(e) {
      if (!stroke || e.pointerId !== stroke.id) return;
      var st = stroke; stroke = null;
      if (st.erase) return;
      if (st.box) {
        st.box.remove();
        var x = Math.min(st.x0, st.x1), y = Math.min(st.y0, st.y1), w = Math.abs(st.x1 - st.x0), hh = Math.abs(st.y1 - st.y0);
        if (e.type === 'pointerup' && w > 0.04 && hh > 0.02) makeClip(st.pg, { x: x, y: y, w: w, h: hh });
        return;
      }
      if (e.type !== 'pointerup') { st.el.remove(); return; }
      if (st.m.pts.length === 2) st.m.pts.push(st.m.pts[0] + 0.0005, st.m.pts[1]);   // a dot
      st.m.pts = st.m.pts.map(function (v) { return Math.round(v * 10000) / 10000; });
      (d.marks[st.pg.n] = d.marks[st.pg.n] || []).push(st.m);
      undo.push({ n: st.pg.n, op: 'add', m: st.m });
      saveMarks(); drawTools();
    }
    pagesEl.addEventListener('pointerup', endStroke);
    pagesEl.addEventListener('pointercancel', endStroke);
    function undoMark() {
      var u = undo.pop(); if (!u) return;
      var list = d.marks[u.n] = d.marks[u.n] || [];
      if (u.op === 'add') { var i = list.indexOf(u.m); if (i >= 0) list.splice(i, 1); } else list.splice(Math.min(u.at, list.length), 0, u.m);
      drawMarks(pages[u.n - 1]); saveMarks(); drawTools();
    }
    function setMode(m) { cancelStroke(); mode = m; scroller.classList.toggle('marking', !!m); drawTools(); }
    var INKS = ['#e23b3b', '#1f6fd6', '#161616', '#f2c400', '#3fbf6f', '#f07cc0'];
    function drawTools() {
      tools.innerHTML = '';
      if (!mode) {
        UI.add(tools, [
          h('button.chip', { onclick: function () { setMode('hl'); if (color === '#161616') color = '#f2c400'; drawTools(); } }, [icon('marker'), 'Mark up']),
          h('button.chip', { onclick: function () { setMode('clip'); } }, [icon('clip'), 'Clip a piece']),
        ]);
        return;
      }
      if (mode === 'clip') {
        UI.add(tools, [h('span.tip', params.clipFor ? 'Drag a box around the rows for this counter.' : 'Drag a box around the piece you want.'), h('button.chip.on', { onclick: function () { setMode(null); } }, 'Cancel')]);
        return;
      }
      function tool(m, ic, label) { return h('button.chip.tool' + (mode === m ? '.on' : ''), { 'aria-label': label, 'aria-pressed': mode === m ? 'true' : 'false', onclick: function () { setMode(m); } }, icon(ic)); }
      UI.add(tools, [
        tool('pen', 'pen', 'Pen'), tool('hl', 'marker', 'Highlighter'), tool('erase', 'eraser', 'Eraser'),
        h('div.inks', INKS.map(function (c) { return h('button' + (c === color ? '.on' : ''), { 'aria-label': 'Ink colour', style: { background: c }, onclick: function () { color = c; if (mode === 'erase') mode = 'pen'; drawTools(); } }); })),
        h('button.chip.tool', { 'aria-label': 'Undo', disabled: undo.length ? null : true, onclick: undoMark }, icon('undo')),
        h('button.chip.on', { onclick: function () { setMode(null); } }, 'Done'),
      ]);
    }
    scroller.classList.toggle('marking', !!mode);
    drawTools();

    /* ---- clipping: a piece of a page, drawn sharp, kept as a picture for a counter or for the project ---- */
    function makeClip(pg, r) {
      if (!doc) return;
      UI.toast('Clipping…');
      doc.getPage(pg.n).then(function (page) {
        var rot = ((page.rotate || 0) + rotOf(pg)) % 360, v1 = page.getViewport({ scale: 1, rotation: rot });
        var cw = r.w * v1.width, chh = r.h * v1.height, s = Math.min(1600 / cw, 1600 / chh, 6);
        var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(cw * s)); c.height = Math.max(1, Math.round(chh * s));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        var ox = r.x * v1.width * s, oy = r.y * v1.height * s;
        return page.render({ canvasContext: x, viewport: page.getViewport({ scale: s, rotation: rot }), transform: [1, 0, 0, 1, -ox, -oy] }).promise.then(function () {
          // her pen and highlighter marks come along
          var W = v1.width * s, H = v1.height * s;
          x.setTransform(1, 0, 0, 1, 0, 0); x.lineCap = 'round'; x.lineJoin = 'round';
          (d.marks[pg.n] || []).forEach(function (m) {
            x.beginPath();
            for (var i = 0; i < m.pts.length; i += 2) { var q = toView(pg, m.pts[i], m.pts[i + 1]); if (i) x.lineTo(q[0] * W - ox, q[1] * H - oy); else x.moveTo(q[0] * W - ox, q[1] * H - oy); }
            x.strokeStyle = m.c; x.lineWidth = (m.t === 'hl' ? 20 : 3.4) / 1000 * W;
            x.globalAlpha = m.t === 'hl' ? 0.38 : 1; x.globalCompositeOperation = m.t === 'hl' ? 'multiply' : 'source-over';
            x.stroke();
          });
          x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
          var id = M.uid();
          N.saveImage(id, c.toDataURL('image/png'));
          placeClip({ imgId: id, w: c.width, h: c.height, page: pg.n });
        });
      }).catch(function (e) { N.logError('clip: ' + (e && e.stack || e)); UI.toast('That piece couldn\'t be clipped'); });
    }
    function clipTo(c, clip, where) {
      var old = c.clip && c.clip.imgId; c.clip = clip; App.dropImage(old); App.touch(p); App.save();
      UI.toast('Clipped to ' + where);
    }
    function placeClip(clip) {
      var used = false;
      if (params.clipFor) {
        var hit = null;
        p.parts.forEach(function (pt) { pt.counters.forEach(function (c) { if (c.id === params.clipFor) hit = c; }); });
        if (hit) { clipTo(hit, clip, hit.name); delete route.params.clipFor; return App.back(); }
      }
      var items = [];
      p.parts.forEach(function (pt) { pt.counters.forEach(function (c) {
        items.push({ icon: 'tally', label: c.name, sub: pt.name + (c.clip ? ' · replaces its clipping' : ''), run: function () { used = true; clipTo(c, clip, c.name); setMode(null); drawDock(); } });
      }); });
      var home = trackPart || p.parts[0];
      items.push({ icon: 'plus', label: 'A new row counter', sub: home ? 'In ' + home.name : 'In a new part', run: function () {
        used = true;
        if (!home) { home = M.newPart('Pattern'); p.parts.push(home); }
        var c = M.newCounter('simple'), names = home.counters.map(function (k) { return k.name; });
        if (names.indexOf('Rows') >= 0) c.name = M.nextName('Rows', names);
        home.counters.push(c); clipTo(c, clip, c.name + ' in ' + home.name); setMode(null);
        if (!trackPart) { trackPart = home; } drawDock();
      } });
      items.push({ icon: 'image', label: 'The project picture', sub: 'Shown on the project and in your lists', run: function () {
        used = true; var old = p.cover; p.cover = clip.imgId; App.dropImage(old); App.touch(p); App.save(); UI.toast('Set as the project picture'); setMode(null);
      } });
      var sh = UI.sheet(function (close) {
        return [h('h3', 'Use this clipping for'), h('img.clippreview', { src: N.imageUrl(clip.imgId), alt: 'The clipping' })].concat(items.map(function (it) {
          return h('button.menu-item', { onclick: function () { used = true; close(); it.run(); } }, [icon(it.icon), h('div.grow', [it.label, it.sub ? h('small', it.sub) : null])]);
        }));
      }, { onclose: function () { if (!used) N.deleteImage(clip.imgId); } });
      return sh;
    }

    /* ---- where she is in the document ---- */
    function currentPage() {
      var mid = scroller.scrollTop + scroller.clientHeight * 0.4;
      for (var i = 0; i < pages.length; i++) if (pages[i].el.offsetTop + pages[i].el.offsetHeight > mid) return i + 1;
      return pages.length || 1;
    }
    var scrollRaf = 0, posTimer = 0;
    function onScroll() {
      scrollRaf = 0;
      if (!pages.length) return;
      pageChip.textContent = currentPage() + ' / ' + pages.length;
      clearTimeout(posTimer); posTimer = setTimeout(savePos, 400);
    }
    scroller.addEventListener('scroll', function () { if (!scrollRaf) scrollRaf = requestAnimationFrame(onScroll); }, { passive: true });
    function savePos() {
      if (!pages.length || !alive) return;
      var top = scroller.scrollTop + 8, i = 0;
      while (i < pages.length - 1 && pages[i].el.offsetTop + pages[i].el.offsetHeight <= top) i++;
      var pe = pages[i].el;
      d.pos = { page: i + 1, frac: Math.max(0, Math.min(1, (top - pe.offsetTop) / (pe.offsetHeight || 1))), zoom: Math.round(zoom * 100) / 100, fx: pagesEl.offsetWidth ? scroller.scrollLeft / pagesEl.offsetWidth : 0 };
      App.saveSoon();
    }
    function goPage(n) { var pg = pages[n - 1]; if (pg) scroller.scrollTo({ top: pg.el.offsetTop - 8, behavior: S.settings.motion ? 'smooth' : 'auto' }); }
    function pickPage() {
      if (!pages.length) return;
      var cur = currentPage();
      UI.sheet(function (close) {
        return [h('h3', 'Go to a page'), h('div.pagegrid', pages.map(function (pg) {
          return h('button.chip' + (pg.n === cur ? '.on' : ''), { onclick: function () { close(); goPage(pg.n); } }, String(pg.n));
        }))];
      });
    }
    function menu() {
      var others = p.pdfs.filter(function (x) { return x !== d; });
      UI.menu(d.name, others.map(function (o) {
        return { icon: 'file', label: 'Switch to ' + o.name, run: function () { App.go('pattern', { p: p.id, pdf: o.id, part: trackPart ? trackPart.id : null }, { replace: true, dir: 'swap' }); } };
      }).concat([
        { icon: 'edit', label: 'Rename', run: function () { UI.prompt('Rename', d.name, 'Save').then(function (n) { if (n) { d.name = n; App.save(); el.querySelector('.topbar .title').textContent = n; } }); } },
        { icon: 'plus', label: 'Add another PDF to this project', run: function () { App.pickPdf(p).then(function (nd) { if (nd) App.go('pattern', { p: p.id, pdf: nd.id, part: trackPart ? trackPart.id : null }, { replace: true, dir: 'swap' }); }); } },
        { icon: 'trash', label: 'Remove this PDF from the project', danger: true, run: function () {
          UI.confirm('Remove ' + d.name + '?', 'Charts you imported from it stay.', 'Remove', true).then(function (ok) {
            if (!ok) return;
            p.pdfs.splice(p.pdfs.indexOf(d), 1); App.dropPdf(d.id); App.save(); App.back();
          });
        } },
      ]));
    }

    /* ---- the tracker dock: her place in the part she is knitting, without leaving the pattern ---- */
    var trackPart = M.findPart(p, params.part) || (S.last && S.last.p === p.id ? M.findPart(p, S.last.part) : null)
      || p.parts.filter(function (x) { return !x.done && M.tracker(x); })[0] || p.parts[0] || null;
    var dock = h('div.dock.glass');
    el.appendChild(dock);
    function follow(pt) { trackPart = pt; route.params.part = pt.id; S.last = { p: p.id, part: pt.id }; App.saveSoon(); drawDock(); }
    function chooseTracked() {
      UI.menu('Keep track of', p.parts.map(function (x) {
        return { icon: x.chart ? 'chart' : 'tally', label: x.name, sub: M.partStatus(x), run: function () { follow(x); } };
      }).concat(trackPart ? [{ icon: 'up', label: trackPart.chart ? 'Open the ' + trackPart.name + ' chart' : 'Open ' + trackPart.name, run: openTracked }] : []));
    }
    function openTracked() {
      var pt = trackPart; if (!pt) return;
      var name = pt.chart ? 'knit' : 'part', prev = App.previousRoute();
      if (prev && prev.name === name && prev.params.part === pt.id) return App.back();   // she came from there: just go back
      App.go(name, { p: p.id, part: pt.id });
    }
    function inc() {
      var t = M.tracker(trackPart); if (!t) return;
      if (t.kind === 'chart') {
        if (M.chartDone(t.chart)) return;
        var ev = M.chartAdvance(t.chart, 'row');
        App.worked(p); App.touch(p); N.haptic('success');
        drawDock('up');
        if (ev === 'done') { UI.toast('Chart finished'); UI.sparkle(plus); Sky.shoot(); }
      } else {
        var c = t.counter, ce = M.counterInc(c);
        if (ce === 'full') return;
        App.worked(p); App.touch(p); N.haptic(ce === 'step' ? 'tap' : 'success');
        drawDock('up');
        if (ce === 'complete') { UI.toast(c.name + ' complete'); UI.sparkle(plus); Sky.shoot(); }
      }
    }
    function dec() {
      var t = M.tracker(trackPart); if (!t) return;
      var ok = t.kind === 'chart' ? M.chartBack(t.chart, 'row') : M.counterDec(t.counter);
      if (ok) { N.haptic('tick'); App.touch(p); drawDock('down'); }
    }
    var plus = null;
    function drawDock(anim) {
      dock.innerHTML = '';
      if (!trackPart) { dock.style.display = 'none'; return; }
      var t = M.tracker(trackPart), line, big, extra = null, done = false, tick = anim ? '.tick-' + anim : '';
      if (!t) { line = 'No chart or counter yet'; big = null; }
      else if (t.kind === 'chart') {
        var ch = t.chart; done = M.chartDone(ch);
        big = done ? '✓' : String(ch.progress.row + 1); line = done ? 'Chart finished' : 'Row of ' + ch.grid.rows + (ch.progress.st ? ' · st ' + ch.progress.st : '');
        if (!done && ch.notes && ch.notes[ch.progress.row]) extra = ch.notes[ch.progress.row];
      } else {
        var v = M.counterView(t.counter), l0 = v.levels[0]; done = v.complete;
        if (v.rows) { big = done ? '✓' : App.rowMark(l0.name); line = done ? t.counter.name + ' complete' : l0.name + ': ' + l0.done + (l0.size ? ' of ' + l0.size : '') + ' done'; }
        else if (v.levels.length === 1) { big = String(l0.done); line = t.counter.name + (l0.size ? ' of ' + l0.size : ''); }
        else { big = String(l0.current); line = l0.name + ' of ' + (l0.size || '∞') + ' · ' + v.levels.slice(1).map(function (l) { return l.name + ' ' + l.current + '/' + (l.size || '∞'); }).join(' · '); }
        if (l0.label && !done) extra = l0.label;
      }
      plus = t ? h('button.btn.primary', { 'aria-label': 'Row done', disabled: done ? true : null, style: done ? { opacity: '.5' } : null, onclick: inc }, [icon('check'), 'Row']) : h('button.btn.primary', { onclick: openTracked }, 'Open');
      dock.style.display = '';
      UI.add(dock, [
        h('div.dockrow', [
          big !== null ? h('div.big', h('span' + tick, { style: { display: 'inline-block' } }, big)) : null,
          h('button.who', { 'aria-label': 'Choose what to keep track of', onclick: chooseTracked }, [h('div.name', [trackPart.name, ' ', h('small', '▾')]), h('div.sub', line)]),
          t ? h('button.icon-btn', { 'aria-label': 'Back one row', onclick: dec }, '−') : null,
          plus,
        ]),
        extra ? h('div.docknote', extra) : null,
      ]);
    }
    drawDock();
    App.keys = { up: inc, down: dec }; App.redraw = drawDock;

    /* ---- lifecycle ---- */
    var ro = new ResizeObserver(function () { if (!pages.length) return; var w = baseW; measure(); if (baseW !== w) pages.forEach(function (q) { if (q.visible) want(q); }); });
    requestAnimationFrame(function () { ro.observe(scroller); load(); });
    if (S.settings.keepAwake) N.keepAwake(true);
    root.__pattern = { pages: function () { return pages; }, zoom: function () { return zoom; }, setZoom: setZoom };   // for tests
    return {
      el: el, dim: true,
      leave: function () {
        savePos(); alive = false;
        clearTimeout(sharpen); clearTimeout(posTimer); ro.disconnect(); if (io) io.disconnect();
        try { if (doc) doc.destroy().catch(function () { }); } catch (e) { }
        App.save(); if (S.settings.keepAwake) N.keepAwake(false);
      },
    };
  };
})(this);
