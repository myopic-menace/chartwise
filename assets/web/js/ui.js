/* Small UI toolkit: element builder, icons, sheets, toasts, rings, chart thumbnails. */
(function (root) {
  'use strict';
  var ICONS = {
    home: 'M4 11l8-7 8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z',
    yarn: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.2 6.6c4.4 1.2 8 5.6 8.9 12.8M9.4 4.4c4.2 2 7.3 6.2 8 12M4.4 10.2c3.4 1 6.2 4.4 6.7 9.6M18.6 16.6L22 20',
    sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
    plus: 'M12 5v14M5 12h14',
    back: 'M15 5l-7 7 7 7',
    more: 'M6 12h.01M12 12h.01M18 12h.01',
    undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    check: 'M5 12.5l4.5 4.5L19 7',
    chart: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16',
    tally: 'M6 5v14M10 5v14M14 5v14M18 5v14M3.5 15.5l17-7',
    clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
    ruler: 'M3.5 15.5l12-12 5 5-12 12zM7.5 11.5l2 2M10.5 8.5l2 2M13.5 5.5l2 2',
    needle: 'M4.5 19.5l14-14M16.5 3.5l4 4M4.5 19.5l-1 1',
    file: 'M6 3h8l5 5v13H6zM14 3v5h5',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01',
    trash: 'M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13',
    edit: 'M4 20h4L19 9l-4-4L4 16z',
    rotate: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15',
    zoomIn: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20M10.5 7.5v6M7.5 10.5h6',
    zoomOut: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20M7.5 10.5h6',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.8h.01',
    upload: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v6h14v-6',
    download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 14v6h14v-6',
    palette: 'M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.6-1.8-.3-1.4.6-2.4 2-2.4h1.9a3 3 0 0 0 3-3A8.4 8.4 0 0 0 12 3.5zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
    rows: 'M4 6h16M4 12h16M4 18h16',
    stitch: 'M7 5c0 4 10 4 10 0M7 12c0 4 10 4 10 0M7 19c0-4 10-4 10 0',
    star: 'M12 4l2.3 5 5.2.5-4 3.6 1.2 5.2L12 15.6l-4.7 2.7 1.2-5.2-4-3.6 5.2-.5z',
    moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
    swap: 'M7 7h12l-3-3M17 17H5l3 3',
    flag: 'M6 21V4M6 4h11l-2 4 2 4H6',
    play: 'M8 5.5v13l10.5-6.5z',
    pause: 'M8.5 5.5v13M15.5 5.5v13',
    camera: 'M4 8h3l1.5-2.5h7L17 8h3v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    stash: 'M4 9h16l-1.5 10h-13zM8 9l2-5M16 9l-2-5M9 13v3M12 13v3M15 13v3',
    pen: 'M4 20l1-4L16.5 4.5l3 3L8 19zM14.5 6.5l3 3',
    marker: 'M9 14l-3 5h5l1-2M9 14l7.5-9 3.5 3-8 8.5zM9 14l3.5 2.5',
    eraser: 'M8.5 19L4 14.5 13.5 5l6 6-8 8zM9 9.5l6 6M8.5 19H20',
    copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
    open: 'M14 4h6v6M20 4l-9 9M18 13.5V20H4V6h6.5',
    clip: 'M6 3v15h15M3 6h15v15M6 6l12 12',
    up: 'M12 19V5M6 11l6-6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6',
    type: 'M5 7V5h14v2M12 5v14M9 19h6',
    volume: 'M4 10v4h3.5l4.5 4V6L7.5 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
    note: 'M5 4h14v16H5zM8.5 9h7M8.5 13h7M8.5 17h4',
    target: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h.01',
  };
  function icon(name, cls) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONS[name] || '');
    if (name === 'more') p.setAttribute('stroke-width', '3');
    s.appendChild(p);
    return s;
  }

  /* h('div.card.glass', {onclick: f}, [children]) */
  function h(sel, attrs, kids) {
    if (Array.isArray(attrs) || typeof attrs === 'string' || typeof attrs === 'number' || attrs instanceof Node) { kids = attrs; attrs = null; }
    var parts = sel.split('.'), el = document.createElement(parts[0] || 'div');
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    if (kids === undefined || kids === null || kids === false) return;
    if (!Array.isArray(kids)) kids = [kids];
    kids.forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) return add(el, c);
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    });
  }

  function ring(frac, size, stroke, color) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
    size = size || 94; stroke = stroke || 3;
    var r = size / 2 - stroke, c = 2 * Math.PI * r;
    s.setAttribute('viewBox', '0 0 ' + size + ' ' + size); s.setAttribute('class', 'ring');
    var bg = document.createElementNS(ns, 'circle');
    bg.setAttribute('cx', size / 2); bg.setAttribute('cy', size / 2); bg.setAttribute('r', r);
    bg.setAttribute('fill', 'none'); bg.setAttribute('stroke', 'rgba(255,255,255,.08)'); bg.setAttribute('stroke-width', stroke);
    s.appendChild(bg);
    if (frac !== null && frac !== undefined) {
      var fg = document.createElementNS(ns, 'circle');
      fg.setAttribute('cx', size / 2); fg.setAttribute('cy', size / 2); fg.setAttribute('r', r);
      fg.setAttribute('fill', 'none'); fg.setAttribute('stroke', color || '#edb57e'); fg.setAttribute('stroke-width', stroke);
      fg.setAttribute('stroke-linecap', 'round');
      var target = (Math.max(0.001, Math.min(1, frac)) * c) + ' ' + c;
      fg.setAttribute('class', 'fg');
      // on a fresh screen the ring sweeps up to its value; on a redraw it just shows it
      if (root.UI.animIn) { fg.style.strokeDasharray = '0.001 ' + c; requestAnimationFrame(function () { requestAnimationFrame(function () { fg.style.strokeDasharray = target; }); }); }
      else fg.style.strokeDasharray = target;
      s.appendChild(fg);
    }
    return s;
  }
  function bar(frac, style) {
    var pc = Math.max(0, Math.min(1, frac || 0)) * 100 + '%', i = h('i');
    if (root.UI.animIn) { i.style.width = '0%'; requestAnimationFrame(function () { requestAnimationFrame(function () { i.style.width = pc; }); }); }
    else i.style.width = pc;
    return h('div.bar', { style: style || null }, i);
  }
  function bubble(opts) {
    return h('div.bubble', { onclick: opts.onclick }, [
      h('div.disc', [ring(opts.frac, opts.small ? 80 : 86, 3, opts.color), h('div', [opts.icon ? icon(opts.icon) : null, h('div.val', opts.value)])]),
      h('div.lbl', opts.label),
    ]);
  }

  /* ink that shows on a square of this colour */
  function inkOn(hex) { var c = Grid.hexToRgb(hex); return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 125 ? '#1b2030' : '#f7f2ea'; }
  var masks = {};
  function maskOf(t, ink) {
    var key = ink + t; if (masks[key]) return masks[key];
    var n = Symbols.S, k = Symbols.unpack(t), c = document.createElement('canvas'), rgb = Grid.hexToRgb(ink); c.width = c.height = n;
    var x = c.getContext('2d'), d = x.createImageData(n, n);
    for (var i = 0; i < n * n; i++) { d.data[i * 4] = rgb[0]; d.data[i * 4 + 1] = rgb[1]; d.data[i * 4 + 2] = rgb[2]; d.data[i * 4 + 3] = Math.round(Math.min(1, k[i] * 1.25) * 255); }
    x.putImageData(d, 0, 0);
    return masks[key] = c;
  }
  /* a kind's symbol in the square x, y, w, h: a crisp drawing when the app knows the shape, else its picture from the chart */
  function drawSymbol(x, pal, px, py, w, h) {
    // draw = the symbol she chose to see instead of the chart's own ('plain' = none)
    if (!pal || !pal.sym || pal.draw === 'plain' || (pal.sym.blank && !pal.draw)) return;
    var ink = inkOn(pal.hex), s = Math.min(w, h), ox = px + (w - s) / 2, oy = py + (h - s) / 2, sh = pal.draw !== 'chart' && Symbols.shape(pal.draw || pal.sym.g);
    if (!sh) { if (pal.sym.t && pal.sym.t[0]) { x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(maskOf(pal.sym.t[0], ink), px, py, w, h); x.restore(); } return; }
    x.save(); x.strokeStyle = x.fillStyle = ink; x.lineWidth = Math.max(1, s * 0.1); x.lineCap = x.lineJoin = 'round';
    function path(l) { x.beginPath(); for (var i = 0; i < l.length; i += 2) x[i ? 'lineTo' : 'moveTo'](ox + l[i] * s, oy + l[i + 1] * s); }
    (sh.lines || []).forEach(function (l) { path(l); x.stroke(); });
    if (sh.fill) { path(sh.fill); x.closePath(); x.fill(); }
    var r = sh.ring || sh.dot; if (r) { x.beginPath(); x.arc(ox + r[0] * s, oy + r[1] * s, r[2] * s, 0, Math.PI * 2); if (sh.dot) x.fill(); else x.stroke(); }
    x.restore();
  }
  /* a small picture of one kind of square (colour, symbol, or hatching for no stitch) */
  function symbolTile(pal, size) {
    var c = document.createElement('canvas'), d = 3; c.width = c.height = size * d; c.className = 'symtile' + (pal.noStitch ? ' ns' : ''); c.style.width = c.style.height = size + 'px';
    var x = c.getContext('2d'); x.scale(d, d);
    if (!pal.noStitch) { x.fillStyle = pal.hex; x.fillRect(0, 0, size, size); }
    drawSymbol(x, pal.noStitch ? Object.assign({}, pal, { hex: '#444444' }) : pal, 0, 0, size, size);
    return c;
  }
  /* one flat colour standing for a square when it's too small to show its symbol */
  function flatOf(pal) {
    if (!pal.sym || pal.draw === 'plain' || (pal.sym.blank && !pal.draw)) return pal.hex;
    var a = Grid.hexToRgb(pal.hex), b = Grid.hexToRgb(inkOn(pal.hex));
    return Grid.hex(a.map(function (v, i) { return v * 0.45 + b[i] * 0.55; }));
  }

  /* tiny clean rendering of a chart's cells */
  function chartThumb(ch, w, hgt) {
    var c = document.createElement('canvas'), g = ch.grid;
    var cell = Math.max(1, Math.floor(Math.min(w / g.cols, hgt / g.rows) * 2) / 2);
    c.width = Math.max(1, Math.round(g.cols * cell)); c.height = Math.max(1, Math.round(g.rows * cell));
    var x = c.getContext('2d');
    for (var r = 0; r < g.rows; r++) for (var col = 0; col < g.cols; col++) {
      var p = ch.palette[parseInt(ch.cells.charAt(r * g.cols + col), 36)];
      x.fillStyle = p ? (p.noStitch ? 'rgba(0,0,0,0)' : flatOf(p)) : '#000';
      x.fillRect(Math.floor(col * cell), Math.floor(r * cell), Math.ceil(cell), Math.ceil(cell));
    }
    // knitted rows are dimmed so the thumbnail shows progress too
    var done = Math.min(g.rows, ch.progress ? ch.progress.row : 0);
    if (done) { x.fillStyle = 'rgba(8,12,22,.55)'; x.fillRect(0, (g.rows - done) * cell, c.width, done * cell); }
    return c;
  }

  var sheetStack = [];
  function sheet(build, opts) {
    var scrim = h('div.scrim'), el = h('div.sheet', { role: 'dialog' }), closed = false;
    function close() {
      if (closed) return; closed = true;
      var i = sheetStack.indexOf(api); if (i >= 0) sheetStack.splice(i, 1);
      if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
      if (document.body.classList.contains('still')) { scrim.remove(); el.remove(); }
      else { scrim.classList.add('closing'); el.classList.add('closing'); setTimeout(function () { scrim.remove(); el.remove(); }, 230); }
      if (opts && opts.onclose) opts.onclose();
    }
    var api = { el: el, close: close };
    scrim.addEventListener('click', close);
    // the handle: drag it down to put the sheet away
    var grab = h('div.grab'), drag = null;
    grab.addEventListener('pointerdown', function (e) { drag = { y: e.clientY, dy: 0 }; grab.setPointerCapture(e.pointerId); el.style.transition = 'none'; });
    grab.addEventListener('pointermove', function (e) { if (!drag) return; drag.dy = Math.max(0, e.clientY - drag.y); el.style.transform = 'translateY(' + drag.dy + 'px)'; });
    function drop() {
      if (!drag) return;
      var dy = drag.dy; drag = null;
      if (dy > 80) return close();
      el.style.transition = 'transform .2s ease'; el.style.transform = '';
    }
    grab.addEventListener('pointerup', drop); grab.addEventListener('pointercancel', drop);
    el.appendChild(grab);
    add(el, build(close));
    document.body.appendChild(scrim); document.body.appendChild(el);
    sheetStack.push(api);
    return api;
  }
  function closeTopSheet() { var s = sheetStack[sheetStack.length - 1]; if (s) { s.close(); return true; } return false; }
  function menu(title, items) {
    return sheet(function (close) {
      return [title ? h('h3', title) : null].concat(items.filter(Boolean).map(function (it) {
        return h('button.menu-item' + (it.danger ? '.danger' : ''), { onclick: function () { close(); it.run(); } }, [
          it.icon ? icon(it.icon) : null, h('div.grow', [it.label, it.sub ? h('small', it.sub) : null]),
        ]);
      }));
    });
  }
  function confirm(title, message, ok, danger) {
    return new Promise(function (resolve) {
      var done = false;
      sheet(function (close) {
        return [h('h3', title), message ? h('p.muted', message) : null,
          h('div.btns', [
            h('button.btn', { onclick: function () { done = true; close(); resolve(false); } }, 'Cancel'),
            h('button.btn.primary' + (danger ? '.danger' : ''), { onclick: function () { done = true; close(); resolve(true); } }, ok || 'OK'),
          ])];
      }, { onclose: function () { if (!done) resolve(false); } });
    });
  }
  function prompt(title, value, ok, placeholder, numeric) {
    return new Promise(function (resolve) {
      var done = false, inp = h('input.input', { value: value === 0 ? '0' : (value || ''), placeholder: placeholder || '', enterkeyhint: 'done', type: numeric ? 'number' : 'text', inputmode: numeric ? 'numeric' : null });
      var s = sheet(function (close) {
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { done = true; close(); resolve(inp.value.trim()); } });
        return [h('h3', title), inp, h('div.btns', [
          h('button.btn', { onclick: function () { done = true; close(); resolve(null); } }, 'Cancel'),
          h('button.btn.primary', { onclick: function () { done = true; close(); resolve(inp.value.trim()); } }, ok || 'Save'),
        ])];
      }, { onclose: function () { if (!done) resolve(null); } });
      setTimeout(function () { inp.focus(); inp.select(); }, 250);
      return s;
    });
  }
  var toastTimer;
  /* toast(msg) or toast(msg, {label, run}) for one follow-up action such as Undo */
  function toast(msg, action) {
    var old = document.querySelector('.toast'); if (old) old.remove();
    var t = h('div.toast' + (action ? '.act' : ''), { role: 'status' }, [h('span', msg), action ? h('button', { onclick: function () { t.remove(); action.run(); } }, action.label) : null]);
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 260); }, action ? 5500 : 2400);
  }
  /* a small burst of stars from an element, for finishing something */
  function sparkle(el) {
    if (!el || document.body.classList.contains('still')) return;
    var r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (var i = 0; i < 14; i++) {
      var a = (i / 14) * Math.PI * 2 + Math.random() * 0.5, d = 50 + Math.random() * 70, sp = h('i.spark');
      sp.style.left = cx + 'px'; sp.style.top = cy + 'px';
      sp.style.setProperty('--dx', Math.cos(a) * d + 'px'); sp.style.setProperty('--dy', (Math.sin(a) * d - 24) + 'px');
      sp.style.animationDelay = Math.round(Math.random() * 90) + 'ms';
      document.body.appendChild(sp);
      setTimeout(sp.remove.bind(sp), 1200);
    }
  }
  /* tap once, or hold to keep going */
  function holdRepeat(btn, fn) {
    var t1 = 0, t2 = 0, held = false;
    function stop() { clearTimeout(t1); clearInterval(t2); }
    btn.addEventListener('pointerdown', function () { held = false; stop(); t1 = setTimeout(function () { held = true; t2 = setInterval(fn, 90); }, 420); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { btn.addEventListener(ev, stop); });
    btn.addEventListener('click', function () { if (!held) fn(); held = false; });
    return btn;
  }
  /* segmented control with a sliding pill */
  function seg(options, value, onchange) {
    var el = h('div.seg', { role: 'tablist' }), pill = h('div.pill');
    el.appendChild(pill);
    var btns = options.map(function (o) {
      var b = h('button', { role: 'tab', onclick: function () { if (o[0] !== value) { value = o[0]; place(); onchange(value); } } }, o[1]);
      el.appendChild(b); return b;
    });
    function place() {
      btns.forEach(function (b, i) { b.classList.toggle('on', options[i][0] === value); });
      var i = options.map(function (o) { return o[0]; }).indexOf(value), b = btns[i];
      if (b) { pill.style.left = b.offsetLeft + 'px'; pill.style.width = b.offsetWidth + 'px'; }
    }
    requestAnimationFrame(place); setTimeout(place, 60);
    if (window.ResizeObserver) new ResizeObserver(place).observe(el);   // text size or layout changes move the pill too
    el.set = function (v) { value = v; place(); };
    return el;
  }
  function toggle(label, on, onchange, sub) {
    var sw = h('div.switch' + (on ? '.on' : ''));
    return h('button.toggle', { role: 'switch', 'aria-checked': on ? 'true' : 'false', onclick: function () { on = !on; sw.classList.toggle('on', on); this.setAttribute('aria-checked', on); onchange(on); } }, [
      h('div', { style: { textAlign: 'left' } }, [label, sub ? h('div.sub', { style: { whiteSpace: 'normal' } }, sub) : null]), sw,
    ]);
  }
  function stepper(value, min, max, onchange) {
    var v = h('span.v', String(value));
    function set(n) { value = Math.max(min, Math.min(max, n)); v.textContent = value; onchange(value); }
    return h('div.stepper', [holdRepeat(h('button', { 'aria-label': 'less' }, '−'), function () { set(value - 1); }), v, holdRepeat(h('button', { 'aria-label': 'more' }, '+'), function () { set(value + 1); })]);
  }
  function field(label, input) { return h('label.field', [h('span', label), input]); }

  root.UI = { animIn: false, bar: bar, sparkle: sparkle, holdRepeat: holdRepeat, h: h, add: add, icon: icon, ring: ring, bubble: bubble, drawSymbol: drawSymbol, symbolTile: symbolTile, chartThumb: chartThumb, sheet: sheet, closeTopSheet: closeTopSheet, menu: menu, confirm: confirm, prompt: prompt, toast: toast, seg: seg, toggle: toggle, stepper: stepper, field: field, sheetCount: function () { return sheetStack.length; } };
})(this);
