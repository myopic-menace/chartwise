/* Screens' shared parts for symbol charts: the list of symbols with their names, the yarns, one symbol's sheet,
   changing a square, and reading the pattern's key. Used when a chart is imported and from the chart's setup sheet. */
(function (root) {
  'use strict';
  var M = root.Model, Y = root.Symbols, h = UI.h, icon = UI.icon;
  var SymbolsUI = root.SymbolsUI = {};

  /* a one-line box that grows when the words need more lines */
  function nameBox(p, label, hint, typed) {
    var t = h('textarea.input.namebox', { rows: 1, value: p.name || '', placeholder: hint, 'aria-label': label, enterkeyhint: 'done',
      onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } },
      oninput: function () { if (/\n/.test(t.value)) t.value = t.value.replace(/\s*\n\s*/g, ' '); p.name = t.value; fit(); typed(); } });
    function fit() { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 2 + 'px'; }
    requestAnimationFrame(fit);
    return t;
  }
  /* a grid of the symbols the app can draw; pick(id) with a shape's id, 'plain', or 'chart' (as it looks in the chart) */
  function shapes(current, own, pick) {
    var paper = { hex: '#ffffff', sym: { blank: true } };
    function one(id, tile, label) { return h('button.shape' + (id === current ? '.on' : ''), { 'aria-label': label, 'aria-pressed': id === current ? 'true' : 'false', onclick: function () { pick(id, label); } }, tile); }
    return h('div.shapes', [
      own ? one('chart', UI.symbolTile(Object.assign({}, own, { draw: 'chart', hex: '#ffffff', noStitch: false }), 40), 'As in the chart') : null,
      one('plain', UI.symbolTile(paper, 40), 'Plain square'),
    ].concat(Y.SHAPES.map(function (s) { return one(s.id, UI.symbolTile({ hex: '#ffffff', sym: { g: s.id } }, 40), s.label); })));
  }

  /* everything about one symbol. o = {changed(), merge(k, into), show(k)} */
  SymbolsUI.edit = function (palette, k, o) {
    var p = palette[k];
    UI.sheet(function (close) {
      var tile = h('div'), yarns = h('div.chips'), draw = h('div');
      function redraw() {
        tile.innerHTML = ''; tile.appendChild(UI.symbolTile(p, 56));
        yarns.innerHTML = '';
        M.yarnsOf(palette.concat(p.noStitch ? [Object.assign({}, p, { noStitch: false })] : [])).forEach(function (y, i) {
          yarns.appendChild(h('button.chip' + (y.hex === p.hex ? '.on' : ''), { 'aria-pressed': y.hex === p.hex ? 'true' : 'false', onclick: function () { p.hex = y.hex; p.yarn = y.name; redraw(); o.changed(); } }, [h('i.dot', { style: { background: y.hex } }), y.name || 'Yarn ' + (i + 1)]));
        });
        yarns.appendChild(h('button.chip', { onclick: function () {
          UI.prompt('Name this yarn', '', 'Add', 'e.g. Pattern color').then(function (n) { if (n === null) return; p.hex = Y.freeHex(palette); p.yarn = n || 'Yarn ' + (M.yarnsOf(palette).length); redraw(); o.changed(); });
        } }, [icon('plus'), 'Another yarn']));
        draw.innerHTML = '';
        draw.appendChild(shapes(p.draw || (p.sym && p.sym.blank ? 'plain' : p.sym && p.sym.g) || 'chart', p.sym && p.sym.t && p.sym.t.length ? p : null, function (id, label) {
          p.draw = id; if (id !== 'chart') p.label = label;
          redraw(); o.changed();
        }));
      }
      redraw();
      return [
        h('div.row.symhead', [tile, h('div.grow', [h('h3', p.label || 'Symbol'), h('p.faint', (p.count || 0) + (p.count === 1 ? ' square' : ' squares'))])]),
        UI.field('What it means', nameBox(p, 'What it means', 'e.g. make 1 right', function () { o.changed(); })),
        h('div.field', [h('span', 'Knit with'), yarns]),
        h('div.field', [h('span', 'Draw it as'), draw]),
        UI.toggle('No stitch', !!p.noStitch, function (on) { p.noStitch = on; redraw(); o.changed(true); }, 'These squares are skipped while you knit'),
        o.show ? h('button.menu-item', { onclick: function () { close(); o.show(k); } }, [icon('target'), 'Show me where it is']) : null,
        o.merge && palette.length > 1 ? h('button.menu-item', { onclick: function () { close(); SymbolsUI.choose('Same symbol as…', palette, k, function (j) { o.merge(k, j); }); } }, [icon('swap'), h('div.grow', ['It\'s the same as another one', h('small', 'Puts both under one name')])]) : null,
        h('div.btns', [h('button.btn.primary', { onclick: close }, 'Done')]),
      ];
    }, { onclose: function () { if (o.closed) o.closed(); } });
  };

  /* pick one of the chart's symbols */
  SymbolsUI.choose = function (title, palette, not, run, extra) {
    UI.sheet(function (close) {
      return [h('h3', title), h('div.symgrid', palette.map(function (p, j) {
        if (j === not) return null;
        return h('button.symopt', { onclick: function () { close(); run(j); } }, [UI.symbolTile(p, 40), h('span', M.palLabel(p))]);
      }))].concat(extra ? extra(close) : []);
    });
  };

  /* change one square. o = {palette, k, title, symbols, set(k), add(entry) → index, edge(side)} */
  SymbolsUI.square = function (o) {
    UI.sheet(function (close) {
      function pick(j) { close(); if (j !== o.k) o.set(j); }
      var more = h('div');
      function another() {
        more.innerHTML = '';
        more.appendChild(h('div.field', [h('span', 'Which symbol is it?'), shapes('', null, function (id, label) {
          var hit = -1; o.palette.forEach(function (p, j) { var g = p.draw || (p.sym && p.sym.blank ? 'plain' : p.sym && p.sym.g); if (hit < 0 && g === id && !p.noStitch) hit = j; });
          if (hit >= 0) return pick(hit);
          var hex = Y.mainOf(o.palette).hex;
          pick(o.add({ hex: hex, srcs: [hex], name: '', yarn: Y.mainOf(o.palette).yarn || '', label: label, count: 0, noStitch: false, sym: id === 'plain' ? { blank: true } : { t: [Y.pack(Y.shapeInk(id))], g: id } }));
        })]));
      }
      return [h('h3', o.title), h('p.muted', 'What should this square be?'),
        h('div.symgrid', o.palette.map(function (p, j) {
          return h('button.symopt' + (j === o.k ? '.on' : ''), { 'aria-pressed': j === o.k ? 'true' : 'false', onclick: function () { pick(j); } }, [UI.symbolTile(p, 40), h('span', M.palLabel(p))]);
        })),
        o.symbols && o.palette.length < Y.MAXPAL ? h('button.menu-item', { onclick: function () { this.remove(); another(); } }, [icon('plus'), 'A symbol that isn\'t listed']) : null, more,
        o.edge ? h('div.field', [h('span', 'Outside the chart: no stitch'), h('div.btns.tight', [
          h('button.btn.small', { onclick: function () { close(); o.edge('left'); } }, 'From here left'),
          h('button.btn.small', { onclick: function () { close(); o.edge('right'); } }, 'From here right'),
        ])]) : null,
        h('div.btns', [h('button.btn', { onclick: close }, 'Leave it')]),
      ];
    });
  };
  /* the entry for squares that aren't stitches, added to the palette when there is none yet */
  SymbolsUI.outside = function (palette, symbols) {
    for (var i = 0; i < palette.length; i++) if (palette[i].noStitch && (!symbols || (palette[i].sym && palette[i].sym.blank))) return i;
    if (palette.length >= Y.MAXPAL) return -1;
    palette.push(symbols ? { hex: Y.mainOf(palette).hex, srcs: [Y.mainOf(palette).hex], name: '', yarn: '', label: 'Outside the chart', count: 0, noStitch: true, sym: { blank: true, out: true }, added: true }
      : { hex: '#c4c4c4', srcs: ['#c4c4c4'], name: 'No stitch', count: 0, noStitch: true, added: true });
    return palette.length - 1;
  };

  /* the list of symbols with a name for each. o = {changed(structure), merge, show, counts} */
  SymbolsUI.list = function (palette, o) {
    var card = h('div.card.glass.symlist');
    palette.forEach(function (p, k) {
      var tile = h('button.symbtn', { 'aria-label': 'More about ' + M.palLabel(p), onclick: function () { SymbolsUI.edit(palette, k, o); } }, UI.symbolTile(p, 44));
      var sub = [p.noStitch ? 'No stitch' : p.yarn, o.counts ? (p.count || 0) + (p.count === 1 ? ' square' : ' squares') : ''].filter(Boolean).join(' · ');
      card.appendChild(h('div.symrow', [tile,
        h('div.grow', [
          nameBox(p, 'Meaning of ' + (p.label || 'this symbol'), p.sym && p.sym.out ? 'Outside the chart' : 'What does it mean?', function () { o.changed(); }),
          sub ? h('div.symsub', sub) : null,
        ]),
        h('button.icon-btn', { 'aria-label': 'More', onclick: function () { SymbolsUI.edit(palette, k, o); } }, icon('more')),
      ]));
    });
    return card;
  };

  /* the yarns the symbols are knit with: changing a colour changes every symbol of that yarn */
  SymbolsUI.yarns = function (palette, changed) {
    var card = h('div.card.glass');
    M.yarnsOf(palette).forEach(function (y, i) {
      var hex = y.hex, sw = h('div.sw', { style: { background: hex } }, h('input', { type: 'color', value: hex, 'aria-label': 'Yarn colour', onchange: function () { changed(true); }, oninput: function (e) {
        var to = e.target.value;
        // two yarns can't share one exact colour, or they would become one yarn
        for (var n = parseInt(to.slice(1), 16); palette.some(function (p) { return p.hex === to && p.hex !== hex; });) { n = (n + 1) % 0x1000000; to = '#' + ('00000' + n.toString(16)).slice(-6); }
        palette.forEach(function (p) { if (p.hex === hex) p.hex = to; });
        hex = to; sw.style.background = to; changed();
      } }));
      card.appendChild(h('div.palrow', [sw, h('input.input.grow', { value: y.name, placeholder: i ? 'Yarn ' + (i + 1) : 'Main yarn', 'aria-label': 'Yarn name', oninput: function (e) { palette.forEach(function (p) { if (p.hex === hex && !p.noStitch) p.yarn = e.target.value; }); changed(); } })]));
    });
    return card;
  };

  /* Check what was read from a key she pointed at: a picture of each line beside a box for its words. cv = the key's picture */
  SymbolsUI.keySheet = function (palette, cv, boxes, done) {
    var m = Y.match(palette, boxes), used = {}; m.forEach(function (x) { boxes[x.box].pal = x.pal; used[x.box] = 1; });
    var list = boxes.slice().sort(function (a, b) { return (a.pal === undefined) - (b.pal === undefined) || a.y - b.y || a.x - b.x; });
    UI.sheet(function (close) {
      var some = list.some(function (b) { return b.text; });
      return [h('h3', 'Check the key'), h('p.muted', some ? 'These words were read beside each symbol. Fix any that are off.' : 'The words in this key are part of a picture, so type what each one says. Leave a line empty to skip it.')].concat(list.map(function (b) {
        var out = h('div.keycrop'), c = document.createElement('canvas');
        var stop = b.textBox ? b.textBox.x + b.textBox.w : Math.min(cv.width, b.x + b.w * 14), y0 = Math.max(0, b.y - b.h * 0.25), y1 = Math.min(cv.height, Math.max(b.y + b.h * 1.25, b.textBox ? b.textBox.y + b.textBox.h * 1.1 : 0)), x0 = Math.max(0, b.x - b.w * 0.2), w = Math.min(cv.width, stop + b.w * 0.2) - x0;
        c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(y1 - y0)); c.getContext('2d').drawImage(cv, x0, y0, w, y1 - y0, 0, 0, c.width, c.height);
        c.style.maxHeight = '64px'; out.appendChild(c);
        var tile = h('button.symbtn', { onclick: function () { SymbolsUI.choose('Which symbol is this?', palette, -1, function (j) { list.forEach(function (o) { if (o.pal === j) { o.pal = undefined; o.face(); } }); b.pal = j; b.face(); }); } });
        b.face = function () { tile.innerHTML = ''; tile.appendChild(b.pal === undefined ? h('span.unk', '?') : UI.symbolTile(palette[b.pal], 44)); tile.setAttribute('aria-label', b.pal === undefined ? 'Not in this chart. Pick a symbol' : M.palLabel(palette[b.pal])); };
        b.face();
        return h('div.keyrow', [out, h('div.row', [tile, h('input.input.grow', { value: b.text || '', placeholder: 'What does it mean?', 'aria-label': 'Meaning', oninput: function (e) { b.text = e.target.value; } })])]);
      })).concat([list.some(function (b) { return b.pal === undefined; }) ? h('p.faint', 'A question mark means that symbol wasn\'t found in your chart. Tap it to pick one yourself, or leave it.') : null,
        h('div.btns', [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.primary', { onclick: function () {
          var n = 0;
          list.forEach(function (b) { if (b.pal === undefined || !String(b.text || '').trim()) return; var t = Y.meaning(b.text), p = palette[b.pal]; p.name = t.name; if (t.yarn) p.yarn = t.yarn; if (t.noStitch) p.noStitch = true; n++; });
          Y.setYarns(palette); close(); done(n);
        } }, 'Use these')])]);
    });
  };
})(this);
