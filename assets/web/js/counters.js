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
      if (ev === 'full') return;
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
    /* the same counter drawn as tally marks on a sticky note: tap the note to add a mark */
    function sticky(v) {
      var note = h('div.sticky' + (App.S.settings.noteColor === 'lavender' ? '.lavender' : ''), { role: 'button', 'aria-label': 'Add a tally mark', onclick: function () { if (!v.complete) inc(); } });
      if (c.levels.length === 1) {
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
      el.appendChild(note);
    }
    function draw(anim) {
      var v = M.counterView(c), tick = anim ? '.tick-' + anim : '', note = App.S.settings.counterStyle === 'sticky';
      el.className = 'card glass counter' + (note ? ' noted' : '') + (v.complete ? ' complete' : '') + (el.classList.contains('just-done') ? ' just-done' : '');
      el.innerHTML = '';
      el.appendChild(h('div.head', [
        h('div.name', c.name),
        h('button.mini', { 'aria-label': 'Undo', onclick: function () { if (M.counterUndo(c)) { N.haptic('tick'); App.touch(p); draw(); } } }, icon('undo')),
        h('button.mini', { 'aria-label': 'Counter options', onclick: function () { menu(c, p, pt, redrawAll, draw); } }, icon('more')),
      ]));
      // a piece of the pattern clipped to this counter, so the instructions are in view while counting
      if (c.clip && c.clip.imgId) el.appendChild(h('img.clipimg', { src: N.imageUrl(c.clip.imgId), alt: 'Pattern clipping for ' + c.name, onclick: function () { App.lightbox(c.clip.imgId, c.name); } }));
      if (note) sticky(v); else classic(v, tick);
      plusBtn = h('button.btn.primary.plus', { disabled: v.complete ? true : null, style: v.complete ? { opacity: '.5' } : null, onclick: inc }, v.complete ? 'Complete' : c.levels.length > 1 ? 'Row done' : '+1 row');
      el.appendChild(h('div.actions', [
        h('button.icon-btn', { style: { background: 'rgba(255,255,255,.08)', width: '56px', height: '56px' }, 'aria-label': 'Minus one row', onclick: dec }, '−'),
        plusBtn,
      ]));
    }
    draw();
    el.inc = inc; el.dec = dec; el.counter = c;
    return el;
  }

  function menu(c, p, pt, redrawAll, draw) {
    UI.menu(c.name, [
      { icon: 'edit', label: 'Edit counter', sub: 'Name, targets, repeats and row notes', run: function () { edit(c, p, redrawAll); } },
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
  function edit(c, p, redrawAll) {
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
