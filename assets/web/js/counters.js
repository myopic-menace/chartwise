/* Row counters and nested repeat counters. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native;

  /* tally marks, in fives, drawn a little unevenly like a pen on paper */
  function tallies(n, cls) {
    var wrap = h('div.tallies' + (cls || '')), ns = 'http://www.w3.org/2000/svg', shown = Math.min(n, 300);
    for (var g = 0; g * 5 < shown; g++) {
      var k = Math.min(5, shown - g * 5), svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 30 28'); svg.setAttribute('class', 'tally');
      var d = '';
      for (var i = 0; i < Math.min(k, 4); i++) {
        var j = ((g * 7 + i * 13) % 5) - 2, x = 4 + i * 6;
        d += 'M' + (x + j * 0.3) + ' ' + (3 + (j & 1)) + 'L' + (x - j * 0.25) + ' ' + (25 - ((j + 2) & 1));
      }
      if (k === 5) d += 'M1 ' + (20 + (g % 3)) + 'L29 ' + (7 - (g % 2));
      var path = document.createElementNS(ns, 'path'); path.setAttribute('d', d);
      svg.appendChild(path); wrap.appendChild(svg);
    }
    if (n > shown) wrap.appendChild(h('span.more', '+' + (n - shown)));
    return wrap;
  }

  function card(c, p, pt, redrawAll) {
    var el = h('div.card.glass.counter'), plusBtn = null;
    function inc() {
      var ev = M.counterInc(c);
      if (ev !== 'full') after(ev);
    }
    function after(ev) {
      App.worked(p); App.touch(p);
      N.haptic(ev === 'step' ? 'tap' : 'success');
      if (ev === 'wrap') { var vv = M.counterView(c); UI.toast(c.levels[1].name + ' ' + vv.levels[1].current + ' of ' + (c.levels[1].size || '∞') + ' starts'); }
      draw('up');
      if (ev === 'complete') {
        UI.toast(c.name + ' complete'); UI.sparkle(plusBtn); Sky.shoot();
        el.classList.add('just-done'); setTimeout(function () { el.classList.remove('just-done'); }, 1500);
      }
    }
    function dec() { if (M.counterDec(c)) { N.haptic('tick'); App.touch(p); draw('down'); } }
    /* tap a number to type the count in directly */
    function setLevel(li) {
      var l = c.levels[li], multi = c.levels.length > 1, last = li === c.levels.length - 1;
      var shown = multi ? Math.min(l.done + 1, l.size || Infinity) : l.done;
      UI.prompt(multi ? 'Which ' + l.name.toLowerCase() + ' are you on?' : 'Set ' + c.name + ' to', shown, 'Set', '', true).then(function (val) {
        if (val === null || val === '') return;
        var n = parseInt(val, 10); if (isNaN(n)) return;
        M.counterSet(c, li, multi && !(last && l.size && n > l.size) ? n - 1 : n);
        App.touch(p); draw();
      });
    }
    /* the small − and + beside a level. On the row level they count like the big button, so finishing the last
       row of a repeat rolls over into the next repeat by itself; outer levels just move on their own. */
    function nudge(li, d) {
      if (li === 0 && c.levels.length > 1) return d > 0 ? inc() : dec();
      M.counterAdjust(c, li, d); App.touch(p); draw();
    }
    function classic(v, tick) {
      if (c.levels.length === 1) {
        var l = v.levels[0];
        el.appendChild(h('div.big', { role: 'button', 'aria-label': 'Set the count', onclick: function () { setLevel(0); } }, [h('span' + tick, { style: { display: 'inline-block' } }, String(l.done)), l.size ? h('small', ' / ' + l.size) : null]));
        el.appendChild(h('div.total', v.complete ? 'All ' + l.size + ' rows done' : l.size ? (l.size - l.done) + ' to go' : 'rows'));
        if (l.size) el.appendChild(UI.bar(l.done / l.size, { margin: '0 0 14px' }));
        return;
      }
      v.levels.slice().reverse().forEach(function (l, ri) {
        var li = v.levels.length - 1 - ri, inner = li === 0;
        el.appendChild(h('div.lv' + (inner ? '.inner' : ''), [
          h('div.t', { role: 'button', onclick: function () { setLevel(li); } }, [l.name + ' ', h('span' + (inner ? tick : ''), { style: { display: 'inline-block' } }, String(l.current)), h('small', ' of ' + (l.size || '∞'))]),
          h('button.mini', { 'aria-label': 'Less ' + l.name, onclick: function () { nudge(li, -1); } }, '−'),
          h('button.mini', { 'aria-label': 'More ' + l.name, onclick: function () { nudge(li, 1); } }, '+'),
        ]));
      });
      if (v.levels[0].label && !v.complete) el.appendChild(h('div.instr', v.levels[0].label));
      el.appendChild(h('div.total', v.complete ? 'All repeats done · ' + v.total + ' rows' : v.total + (v.goal ? ' of ' + v.goal : '') + ' rows knit'));
      if (v.goal) el.appendChild(UI.bar(v.total / v.goal, { margin: '0 0 14px' }));
    }
    /* rows side by side: a column for each row with its own tally marks and what's left. Tap a column to mark that row. */
    var colsEl = null;
    function columns(cols, v) {
      var next = c.rows ? M.nextRow(c) : v.complete ? -1 : v.levels[0].done;
      var wrap = h('div.cols' + (cols.length > 4 ? '.many' : ''));
      cols.forEach(function (r, i) {
        var done = r.size > 0 && r.done >= r.size, left = r.size - r.done;
        wrap.appendChild(h('div.col' + (done ? '.full' : '') + (i === next ? '.next' : ''), { role: 'button', 'aria-label': 'Mark ' + r.name, onclick: function (e) { e.stopPropagation(); markCol(i, next); } }, [
          h('div.chead', r.name),
          tallies(r.done, r.done > 25 ? '.small' : ''),
          h('button.cfoot', { 'aria-label': 'Set ' + r.name, onclick: function (e) { e.stopPropagation(); setCol(i); } },
            done ? '✓ ' + (r.size === 1 ? 'row done' : 'rows done') : r.size ? left + (left === 1 ? ' row left' : ' rows left') : r.done + (r.done === 1 ? ' row' : ' rows')),
        ]));
      });
      return wrap;
    }
    function markCol(i, next) {
      if (i === next) return inc();
      if (!c.rows) M.toRows(c);      // marking out of order needs its own count for each row
      if (!c.rows) return;
      var ev = M.rowMark(c, i);
      if (ev === 'full') { UI.toast(c.rows[i].name + ' is done'); return; }
      after(ev);
    }
    function setCol(i) {
      var r = (c.rows || M.counterColumns(c))[i];
      UI.prompt('How many times is ' + r.name + ' done?', r.done, 'Set', '', true).then(function (val) {
        var n = parseInt(val, 10); if (val === null || val === '' || isNaN(n) || n === r.done) return;
        M.toRows(c); M.rowSet(c, i, n); App.touch(p); draw();
      });
    }
    /* keep the row that's next in view when there are more columns than fit */
    function showNext(smooth) {
      requestAnimationFrame(function () {
        var n = colsEl && colsEl.querySelector('.next'); if (!n || colsEl.scrollWidth <= colsEl.clientWidth) return;
        var to = n.offsetLeft - colsEl.clientWidth / 2 + n.offsetWidth / 2;
        colsEl.scrollTo({ left: to, behavior: smooth && App.S.settings.motion ? 'smooth' : 'auto' });
      });
    }
    /* the same counter drawn as tally marks on a sticky note: tap the note to add a mark */
    function sticky(v) {
      var note = h('div.sticky' + (App.S.settings.noteColor === 'lavender' ? '.lavender' : ''), { role: 'button', 'aria-label': 'Add a tally mark', onclick: function () { if (!v.complete) inc(); } });
      if (cols) {
        note.appendChild(colsEl = columns(cols, v));
        if (v.levels[0].label && !v.complete) note.appendChild(h('div.sinstr', (cols[c.rows ? v.next : v.levels[0].done] || cols[0]).name + ': ' + v.levels[0].label));
      } else if (c.levels.length === 1) {
        var l = v.levels[0];
        note.appendChild(h('div.srow', [h('span.sname', l.name === 'Row' ? 'Rows' : l.name), h('span.scount', { onclick: function (e) { e.stopPropagation(); setLevel(0); } }, l.done + (l.size ? ' / ' + l.size : ''))]));
        note.appendChild(l.done ? tallies(l.done) : h('div.shint', 'Tap the note for each row'));
      } else {
        v.levels.slice().reverse().forEach(function (l, ri) {
          var li = v.levels.length - 1 - ri, inner = li === 0, marks = v.complete ? l.size : l.done;
          note.appendChild(h('div.srow' + (inner ? '' : '.outer'), [
            h('span.sname', inner ? l.name + 's this ' + v.levels[1].name.toLowerCase() : l.name + 's finished'),
            h('span.scount', { onclick: function (e) { e.stopPropagation(); setLevel(li); } }, marks + ' / ' + (l.size || '∞')),
            h('button.snudge', { 'aria-label': 'Less ' + l.name, onclick: function (e) { e.stopPropagation(); nudge(li, -1); } }, '−'),
            h('button.snudge', { 'aria-label': 'More ' + l.name, onclick: function (e) { e.stopPropagation(); nudge(li, 1); } }, '+'),
          ]));
          note.appendChild(marks ? tallies(marks, inner ? '' : '.small') : h('div.shint', inner ? 'Tap the note for each row' : 'None yet'));
        });
        if (v.levels[0].label && !v.complete) note.appendChild(h('div.sinstr', v.levels[0].label));
      }
      if (v.complete) note.appendChild(h('div.sdone', 'All done!'));
      if (!cols && M.canBeRows(c)) note.appendChild(h('button.slink', { onclick: function (e) { e.stopPropagation(); sideBySide(); } }, 'Show the rows side by side'));
      el.appendChild(note);
    }
    function sideBySide() { if (M.toRows(c)) { App.touch(p); App.save(); draw(); } }
    var cols = null;
    function draw(anim) {
      var at = colsEl ? colsEl.scrollLeft : 0; colsEl = null;
      var v = M.counterView(c), tick = anim ? '.tick-' + anim : '', note = App.S.settings.counterStyle === 'sticky';
      el.className = 'card glass counter' + (note ? ' noted' : '') + (v.complete ? ' complete' : '') + (el.classList.contains('just-done') ? ' just-done' : '');
      // columns: always for a counter made of rows, and for a repeat shown as tally marks
      cols = c.rows || (note ? M.counterColumns(c) : null);
      el.innerHTML = '';
      el.appendChild(h('div.head', [
        h('div.name', c.name),
        h('button.mini', { 'aria-label': 'Undo', onclick: function () { if (M.counterUndo(c)) { N.haptic('tick'); App.touch(p); draw(); } } }, icon('undo')),
        h('button.mini', { 'aria-label': 'Counter options', onclick: function () { menu(c, p, pt, redrawAll, draw, sideBySide); } }, icon('more')),
      ]));
      // a piece of the pattern clipped to this counter, so the instructions are in view while counting
      if (c.clip && c.clip.imgId) el.appendChild(h('img.clipimg', { src: N.imageUrl(c.clip.imgId), alt: 'Pattern clipping for ' + c.name, onclick: function () { App.lightbox(c.clip.imgId, c.name); } }));
      if (note) sticky(v);
      else if (cols) {
        el.appendChild(colsEl = columns(cols, v)); colsEl.classList.add('plain');
        if (v.levels[0].label) el.appendChild(h('div.instr', v.levels[0].name + ': ' + v.levels[0].label));
        if (v.goal) el.appendChild(UI.bar(v.total / v.goal, { margin: '6px 0 14px' }));
      } else classic(v, tick);
      if (colsEl) { colsEl.scrollLeft = at; showNext(!!anim); }
      plusBtn = h('button.btn.primary.plus', { disabled: v.complete ? true : null, style: v.complete ? { opacity: '.5' } : null, onclick: inc }, v.complete ? 'Complete' : v.rows ? v.levels[0].name + ' done' : c.levels.length > 1 ? 'Row done' : '+1 row');
      el.appendChild(h('div.actions', [
        h('button.icon-btn', { style: { background: 'rgba(255,255,255,.08)', width: '56px', height: '56px' }, 'aria-label': 'Minus one row', onclick: dec }, '−'),
        plusBtn,
      ]));
      if (!v.complete) el.appendChild(Pull.button(c, p, pt));
    }
    draw();
    el.dataset.counter = c.id;
    el.inc = inc; el.dec = dec; el.counter = c;
    return el;
  }

  function menu(c, p, pt, redrawAll, draw, sideBySide) {
    UI.menu(c.name, [
      { icon: 'edit', label: 'Edit counter', sub: 'Name, targets, repeats and row notes', run: function () { edit(c, p, redrawAll); } },
      M.canBeRows(c) ? { icon: 'tally', label: 'Rows side by side', sub: 'A column for each row, with its own target', run: sideBySide } : null,
      { icon: 'clip', label: c.clip ? 'Replace the pattern clipping' : 'Clip part of the pattern here', sub: 'Shows that piece of the PDF with this counter', run: function () { App.clipFromPattern(p, pt, c); } },
      c.clip ? { icon: 'trash', label: 'Remove the clipping', run: function () { var id = c.clip.imgId; c.clip = null; App.dropImage(id); App.touch(p); App.save(); draw(); } } : null,
      { icon: 'undo', label: 'Reset to zero', run: function () { M.counterReset(c); App.touch(p); draw(); UI.toast('Reset. Undo brings it back.'); } },
      { icon: 'trash', label: 'Delete counter', danger: true, run: function () {
        UI.confirm('Delete ' + c.name + '?', null, 'Delete', true).then(function (ok) {
          if (!ok) return;
          var id = c.clip && c.clip.imgId;
          pt.counters.splice(pt.counters.indexOf(c), 1); App.dropImage(id); App.touch(p); App.save(); redrawAll();
        });
      } },
    ]);
  }

  /* Editor: levels from the inside out. Level 1 = rows in one repeat (with optional instructions), level 2 = repeats, … */
  /* Editor for rows side by side: each row's name, how many times it's worked, and whether it repeats with the row before it */
  function editRows(c, p, redrawAll) {
    var work = M.clone(c);
    UI.sheet(function (close) {
      var body = h('div');
      function draw() {
        body.innerHTML = '';
        body.appendChild(UI.field('Counter name', h('input.input', { value: work.name, oninput: function (e) { work.name = e.target.value; } })));
        work.rows.forEach(function (r, i) {
          var chip = i ? h('button.chip' + (r.with ? '.on' : ''), { 'aria-pressed': r.with ? 'true' : 'false', onclick: function () { r.with = !r.with; chip.classList.toggle('on', r.with); chip.setAttribute('aria-pressed', r.with); } }, 'Repeats with the row above') : null;
          body.appendChild(h('div.card.glass.rowedit', { style: { background: 'rgba(6,10,20,.35)' } }, [
            h('div.row', [
              h('input.input.grow', { value: r.name, 'aria-label': 'Row name', oninput: function (e) { r.name = e.target.value; } }),
              UI.stepper(r.size, 0, 999, function (n) { r.size = n; }), h('span.faint', 'times'),
            ]),
            h('input.input', { value: r.label, placeholder: 'What to do (optional)', 'aria-label': 'What to do on ' + r.name, oninput: function (e) { r.label = e.target.value; } }),
            h('div.row', [chip, h('div.grow'), work.rows.length > 1 ? h('button.link', { onclick: function () { work.rows.splice(i, 1); if (work.rows[0]) work.rows[0].with = false; draw(); } }, 'Remove') : null]),
          ]));
        });
        body.appendChild(h('button.btn.small', { onclick: function () {
          var last = work.rows[work.rows.length - 1];
          work.rows.push({ name: M.nextName(last.name, work.rows.map(function (x) { return x.name; })), size: last.size, done: 0, label: '', with: true, fresh: true }); draw();
        } }, [icon('plus'), 'Add a row']));
      }
      draw();
      return [h('h3', 'Edit counter'), h('p.faint', { style: { fontSize: 'calc(14px * var(--fs))', margin: '0 4px 12px' } }, 'Rows that repeat together are worked in turn. 0 times means no limit.'), body, h('div.btns', [
        h('button.btn', { onclick: close }, 'Cancel'),
        h('button.btn.primary', { onclick: function () {
          var same = work.rows.length === c.rows.length && !work.rows.some(function (r) { return r.fresh; }), fixed = M.fixCounter(work);
          c.name = fixed.name; c.rows = fixed.rows;
          c.rows.forEach(function (r) { if (r.size) r.done = Math.min(r.done, r.size); });
          if (!same) c.history = [];     // undo steps belong to the old set of rows
          App.touch(p); App.save(); close(); redrawAll();
        } }, 'Save'),
      ])];
    });
  }

  function edit(c, p, redrawAll) {
    if (c.rows) return editRows(c, p, redrawAll);
    var work = M.clone(c);
    UI.sheet(function (close) {
      var body = h('div');
      function draw() {
        body.innerHTML = '';
        body.appendChild(UI.field('Counter name', h('input.input', { value: work.name, oninput: function (e) { work.name = e.target.value; } })));
        work.levels.forEach(function (l, i) {
          var inner = i === 0, last = i === work.levels.length - 1, drawLabels = null;
          var box = h('div.card.glass', { style: { background: 'rgba(6,10,20,.35)' } });
          box.appendChild(h('div.row', { style: { marginBottom: '10px' } }, [
            h('div.grow.faint', { style: { fontSize: '13px' } }, inner ? (work.levels.length > 1 ? 'Inside each repeat' : 'Counting') : 'Repeats of the level above'),
            work.levels.length > 1 && i > 0 ? h('button.link', { onclick: function () { work.levels.splice(i, 1); draw(); } }, 'Remove') : null,
          ]));
          box.appendChild(h('div.grid2', [
            UI.field('Called', h('input.input', { value: l.name, oninput: function (e) { l.name = e.target.value; } })),
            UI.field(inner && work.levels.length > 1 ? 'Rows per repeat' : last ? 'Target (0 = no limit)' : 'How many', h('input.input', { type: 'number', inputmode: 'numeric', value: l.size || '', placeholder: '0', oninput: function (e) { l.size = Math.max(0, parseInt(e.target.value, 10) || 0); if (drawLabels) drawLabels(); } })),
          ]));
          if (inner && work.levels.length > 1) {
            var lw = h('div', { style: { marginTop: '12px' } });
            drawLabels = function () {
              lw.innerHTML = '';
              lw.appendChild(h('div.faint', { style: { fontSize: '13px', margin: '0 4px 8px' } }, 'What to do on each row (optional)'));
              for (var r = 0; r < Math.min(l.size || 0, 40); r++) (function (r) {
                lw.appendChild(h('input.input', { style: { marginBottom: '6px' }, value: (l.labels && l.labels[r]) || '', placeholder: 'Row ' + (r + 1) + ' (e.g. k2, p2)', oninput: function (e) { l.labels = l.labels || []; l.labels[r] = e.target.value; } }));
              })(r);
            };
            drawLabels();
            box.appendChild(lw);
          }
          body.appendChild(box);
        });
        body.appendChild(h('button.btn.small', { onclick: function () { work.levels.push({ name: work.levels.length === 1 ? 'Repeat' : 'Section', size: 2, done: 0, labels: [] }); draw(); } }, [icon('plus'), work.levels.length === 1 ? 'Repeat these rows' : 'Add an outer repeat']));
      }
      draw();
      return [h('h3', 'Edit counter'), body, h('div.btns', [
        h('button.btn', { onclick: close }, 'Cancel'),
        h('button.btn.primary', { onclick: function () {
          var fixed = M.fixCounter(work);
          c.name = fixed.name || 'Counter';
          c.levels = fixed.levels.map(function (l, i, a) {
            if (l.size && i < a.length - 1) l.done = Math.min(l.done, l.size - 1);
            if (l.size && i === a.length - 1) l.done = Math.min(l.done, l.size);
            return l;
          });
          App.touch(p); App.save(); close(); redrawAll();
        } }, 'Save'),
      ])];
    });
  }

  root.Counters = { card: card, edit: edit };
})(this);
