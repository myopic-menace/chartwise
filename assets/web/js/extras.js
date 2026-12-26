/* 1.3 additions: knitting timer, photos and star ratings, the finished page, the yarn stash, and the floating counter. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native;

  /* ---------------- knitting timer: runs only while she has switched it on ---------------- */
  function timeText(p) { var now = Date.now(); return M.timerRunning(p) ? M.fmtClock(M.timeSpent(p, now)) : M.fmtTime(M.timeSpent(p, now)); }
  App.timerToggle = function (p) {
    var now = Date.now();
    if (M.timerRunning(p)) { M.timerStop(p, now); UI.toast('Timer stopped at ' + M.fmtTime(p.timeMs)); }
    else { M.timerStart(App.S, p, now); UI.toast('Timer running'); }
    N.haptic('tap'); App.touch(p); App.save();
    syncTimers();
  };
  /* every timer readout on screen carries data-timer=<project id>; one ticker keeps them all current */
  function syncTimers() {
    var els = document.querySelectorAll('[data-timer]');
    for (var i = 0; i < els.length; i++) {
      var p = M.findProject(App.S, els[i].getAttribute('data-timer')); if (!p) continue;
      var run = M.timerRunning(p), holder = els[i].closest('.timer') || els[i];
      els[i].textContent = timeText(p);
      holder.classList.toggle('running', run);
      holder.setAttribute('aria-pressed', run ? 'true' : 'false');
    }
  }
  setInterval(function () { if (!document.hidden) syncTimers(); }, 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) syncTimers(); });
  function readout(p, tag) { var e = h(tag || 'span', timeText(p)); e.setAttribute('data-timer', p.id); return e; }
  /* a stat circle that starts and stops the timer */
  App.timerBubble = function (p, small) {
    var run = M.timerRunning(p);
    var b = h('button.bubble.timer' + (run ? '.running' : ''), { 'aria-label': 'Knitting timer', 'aria-pressed': run ? 'true' : 'false', onclick: function () { App.timerToggle(p); } }, [
      h('div.disc', [UI.ring(null, small ? 80 : 86, 3), h('div', [small ? null : h('span.pp', [icon('play', 'ic-play'), icon('pause', 'ic-pause')]), readout(p, 'div.val')])]),
      h('div.lbl', [h('span.when-off', small ? 'Start timer' : 'Start timer'), h('span.when-on', 'Tap to stop')]),
    ]);
    return b;
  };
  /* a compact pill for the part screen and the chart screen */
  App.timerChip = function (p, cls) {
    var run = M.timerRunning(p);
    return h('button.chip.timer' + (cls || '') + (run ? '.running' : ''), { 'aria-label': 'Knitting timer', 'aria-pressed': run ? 'true' : 'false', onclick: function (e) { e.stopPropagation(); App.timerToggle(p); } },
      [h('span.pp', [icon('play', 'ic-play'), icon('pause', 'ic-pause')]), readout(p)]);
  };
  App.editTime = function (p) {
    M.timerStop(p, Date.now());
    UI.prompt('Knitting time, in minutes', Math.round((p.timeMs || 0) / 60000), 'Save', '', true).then(function (v) {
      if (v === null || v === '') return;
      var n = parseInt(v, 10); if (isNaN(n) || n < 0) return;
      p.timeMs = n * 60000; App.touch(p); App.save(); App.refresh();
    });
  };

  /* ---------------- photos ---------------- */
  /* pick a picture from the phone, shrink it to a sensible size and keep it with the app's data */
  App.pickPhoto = function (maxDim) {
    return N.pickImage().then(function (f) {
      if (!f || !f.ok) { if (f && f.error) UI.toast('Couldn\'t open that picture: ' + f.error); return null; }
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () {
          var s = Math.min(1, (maxDim || 1280) / Math.max(im.naturalWidth, im.naturalHeight));
          var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s));
          var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
          var id = M.uid();
          N.saveImage(id, c.toDataURL('image/png'));
          res({ id: id, w: c.width, h: c.height });
        };
        im.onerror = function () { UI.toast('That file isn\'t a picture the app can read'); res(null); };
        im.src = f.url;
      });
    });
  };
  /* look at a picture large; tap to zoom in and scroll around */
  App.lightbox = function (imgId, title) {
    UI.sheet(function () {
      var im = h('img', { src: N.imageUrl(imgId), alt: title || 'Picture' }), box = h('div.lightbox', im), big = false;
      im.addEventListener('click', function () { big = !big; im.style.width = big ? '240%' : '100%'; if (big) { box.scrollLeft = box.clientWidth * 0.7; } });
      return [title ? h('h3', title) : null, box, h('p.faint', { style: { fontSize: 'calc(13px * var(--fs))', margin: '8px 2px 0' } }, 'Tap the picture to zoom.')];
    });
  };
  App.stars = function (value, onchange, cls) {
    var row = h('div.stars' + (cls || ''), { role: 'radiogroup', 'aria-label': 'Rating' });
    function draw() {
      row.innerHTML = '';
      for (var i = 1; i <= 5; i++) (function (i) {
        row.appendChild(h('button' + (i <= value ? '.on' : ''), { role: 'radio', 'aria-checked': i === value ? 'true' : 'false', 'aria-label': i + (i === 1 ? ' star' : ' stars'), onclick: onchange ? function (e) {
          e.stopPropagation(); value = value === i ? 0 : i; N.haptic('tap'); draw(); onchange(value);   // tapping the same star again clears the rating
        } : null, disabled: onchange ? null : true }, icon('star')));
      })(i);
    }
    draw();
    return row;
  };
  /* a picture slot: shows the photo, or an invitation to add one */
  App.photoSlot = function (imgId, label, onset, cls) {
    var wrap = h('div.photoslot' + (cls || ''));
    function pick() { App.pickPhoto().then(function (r) { if (r) onset(r.id); }); }
    if (imgId) {
      wrap.appendChild(h('img', { src: N.imageUrl(imgId), alt: label, onclick: function () { App.lightbox(imgId, null); } }));
      wrap.appendChild(h('div.photobtns', [
        h('button.btn.small', { onclick: pick }, [icon('image'), 'Change']),
        h('button.btn.small', { onclick: function () { onset(null); } }, [icon('trash'), 'Remove']),
      ]));
    } else wrap.appendChild(h('button.addphoto', { onclick: pick }, [icon('camera'), h('span', label)]));
    return wrap;
  };

  /* ---------------- finished page ---------------- */
  App.finishedTab = function (p) {
    var f = p.finish, out = [];
    out.push(App.photoSlot(f.photo, 'Add a photo of the finished piece', function (id) { var old = f.photo; f.photo = id; App.dropImage(old); App.touch(p); App.save(); App.refresh(); }));
    out.push(h('div.card.glass.center', [
      h('div.muted', { style: { marginBottom: '8px' } }, f.rating ? 'Your rating' : 'How did it turn out?'),
      App.stars(f.rating, function (v) { f.rating = v; App.touch(p); }, '.big'),
    ]));
    out.push(h('div.card.glass', [
      h('div.kv', [h('span', 'Knitting time'), h('b', M.fmtTime(M.timeSpent(p, Date.now())))]),
      p.finishedAt ? h('div.kv', [h('span', 'Finished'), h('b', new Date(p.finishedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }))]) : null,
      p.info.pattern ? h('div.kv', [h('span', 'Pattern'), h('b', p.info.pattern)]) : null,
    ]));
    out.push(h('h2', 'Notes'));
    out.push(h('textarea.input', { placeholder: 'How it fits, what you\'d change next time, who it was for…', oninput: function (e) { f.note = e.target.value; App.saveSoon(); } }, f.note));
    out.push(h('button.btn.block', { style: { marginTop: '16px' }, onclick: function () { App.knitAgain(p); } }, [icon('undo'), 'Knit this pattern again']));
    return out;
  };
  App.knitAgain = function (p) {
    UI.confirm('Reset ' + p.name + '?', 'Are you sure? Every chart goes back to row 1 and every counter to zero, so you can knit the pattern again. Your notes, pattern, pictures, rating and knitting time stay.', 'Reset the pattern').then(function (ok) {
      if (!ok) return;
      M.timerStop(p, Date.now());
      M.resetProject(p); App.touch(p); App.save(); App.refresh(); UI.toast('Reset: ready to knit again');
    });
  };

  /* ---------------- yarn stash ---------------- */
  var stashFilter = 'all', STATES = [['have', 'In stash'], ['want', 'Wish list'], ['used', 'Used up']];
  function yarnTitle(y) { return y.name || y.colorway || 'Unnamed yarn'; }
  function newYarn() {
    var y = M.newStashYarn(); if (stashFilter === 'want') y.state = 'want';
    App.S.stash.push(y); App.save(); App.go('yarn', { id: y.id, fresh: true });
  }
  App.Screens.stash = function () {
    var S = App.S, v = h('div');
    v.appendChild(App.topbar(h('div.icon-btn'), 'Yarn stash', h('button.icon-btn', { 'aria-label': 'Add a yarn', onclick: newYarn }, icon('plus'))));
    var fl = h('div.filters'), counts = { have: 0, want: 0, used: 0 };
    S.stash.forEach(function (y) { counts[y.state]++; });
    [['all', 'All']].concat(STATES).forEach(function (f) {
      var n = f[0] === 'all' ? S.stash.length : counts[f[0]];
      fl.appendChild(h('button.chip' + (stashFilter === f[0] ? '.on' : ''), { onclick: function () { stashFilter = f[0]; App.refresh(); } }, f[1] + (n ? ' ' + n : '')));
    });
    v.appendChild(fl);
    var list = S.stash.filter(function (y) { return stashFilter === 'all' || y.state === stashFilter; }).sort(function (a, b) { return (b.created || 0) - (a.created || 0); });
    if (!list.length) {
      v.appendChild(h('div.herobox', { style: { marginTop: '10vh' } }, [
        h('h1.hero.sm', S.stash.length ? 'Nothing here yet' : 'Your yarn, all in one place'),
        h('p.lede', 'Keep a photo, the details and a rating for the yarns you own, have used, or want to try.'),
        h('div.btns', [h('button.btn.primary', { onclick: newYarn }, 'Add a yarn')]),
      ]));
      return v;
    }
    var ab = App.yardUnit().ab;
    list.forEach(function (y) {
      var bits = [y.brand, y.name && y.colorway ? y.colorway : '', y.weight].filter(Boolean).join(' · ');
      v.appendChild(h('div.card.glass.tap.yarncard', { onclick: function () { App.go('yarn', { id: y.id }); } }, h('div.row', [
        y.photo ? h('div.thumb.photo', h('img', { src: N.imageUrl(y.photo), alt: '' })) : h('div.thumb', h('div.ball', { style: { background: y.hex } })),
        h('div.grow', [h('div.name', yarnTitle(y)), bits ? h('div.sub', bits) : null,
          h('div.row', { style: { gap: '10px', marginTop: '6px' } }, [y.rating ? App.stars(y.rating, null, '.mini') : null, h('span.sub', { style: { margin: 0 } }, [y.yards ? y.yards + ' ' + ab : '', y.state !== 'have' ? (y.state === 'want' ? 'Wish list' : 'Used up') : ''].filter(Boolean).join(' · '))])]),
      ])));
    });
    v.appendChild(h('button.btn.block', { style: { marginTop: '6px' }, onclick: newYarn }, [icon('plus'), 'Add a yarn']));
    return v;
  };
  var WEIGHTS = ['', 'Lace', 'Fingering', 'Sport', 'DK', 'Worsted', 'Aran', 'Bulky', 'Super bulky'];
  App.Screens.yarn = function (params) {
    var S = App.S, y = S.stash.filter(function (x) { return x.id === params.id; })[0];
    if (!y) { setTimeout(App.back); return h('div'); }
    var v = h('div.full');
    function set(k) { return function (e) { y[k] = e.target.value; App.saveSoon(); }; }
    function field(k, label, ph, type) { return UI.field(label, h('input.input', { value: y[k], placeholder: ph || '', type: type || 'text', inputmode: type === 'number' ? 'decimal' : null, oninput: set(k) })); }
    v.appendChild(App.topbar(App.backBtn(), 'Yarn', App.moreBtn(function () {
      UI.menu(yarnTitle(y), [
        { icon: 'plus', label: 'Use it in a project', sub: 'Adds it to that project\'s info sheet', run: function () { App.yarnToProject(y); } },
        { icon: 'trash', label: 'Delete this yarn', danger: true, run: function () {
          UI.confirm('Delete ' + yarnTitle(y) + '?', 'It is removed from your stash. Projects that use it keep their own copy.', 'Delete', true).then(function (ok) {
            if (!ok) return;
            var ph = y.photo; S.stash.splice(S.stash.indexOf(y), 1); App.dropImage(ph); App.save(); App.back();
          });
        } },
      ]);
    })));
    v.appendChild(App.photoSlot(y.photo, 'Add a photo of the yarn', function (id) { var old = y.photo; y.photo = id; App.dropImage(old); App.save(); App.refresh(); }));
    v.appendChild(h('div.card.glass.center', [App.stars(y.rating, function (r) { y.rating = r; App.saveSoon(); }, '.big'),
      h('div', { style: { marginTop: '14px' } }, UI.seg(STATES, y.state, function (s) { y.state = s; App.saveSoon(); }))]));
    var ball = h('div.ball', { style: { background: y.hex } }, h('input', { type: 'color', value: y.hex, 'aria-label': 'Yarn colour', oninput: function (e) { y.hex = e.target.value; ball.style.background = y.hex; App.saveSoon(); } }));
    var wsel = h('select.input', { onchange: set('weight') }, WEIGHTS.map(function (w) { var o = h('option', { value: w }, w || 'Weight'); if (w === y.weight) o.selected = true; return o; }));
    v.appendChild(h('div.card.glass.stack', [
      field('name', 'Yarn', 'e.g. Shetland Spindrift'),
      h('div.yarn', [ball, h('div.grow', field('colorway', 'Colour', 'e.g. 107 Mogit'))]),
      h('div.grid2', [field('brand', 'Brand', 'Jamieson\'s'), UI.field('Weight', wsel)]),
      h('div.grid2', [field('yards', App.yardUnit().name + ' you have', '0', 'number'), field('skeins', 'Skeins', '0', 'number')]),
      field('fiber', 'Fibre', 'e.g. 100% wool'),
    ]));
    v.appendChild(h('h2', 'Notes'));
    v.appendChild(h('textarea.input', { placeholder: 'How it knits up, where you bought it, what it\'s meant for…', oninput: set('notes') }, y.notes));
    return v;
  };
  function copyToProject(y, p) {
    p.info.yarns.push(Object.assign(M.newYarn(), { name: y.name, brand: y.brand, colorway: y.colorway, hex: y.hex, weight: y.weight, fiber: y.fiber, haveYd: y.yards, skeins: y.skeins }));
    App.touch(p); App.save();
  }
  App.yarnToProject = function (y) {
    var ps = App.S.projects.filter(function (p) { return p.status !== 'done'; });
    if (!ps.length) return UI.toast('Start a project first');
    UI.menu('Use ' + yarnTitle(y) + ' in…', ps.map(function (p) { return { icon: 'yarn', label: p.name, run: function () { copyToProject(y, p); UI.toast('Added to ' + p.name); } }; }));
  };
  /* from a project's info sheet: pick a yarn out of the stash */
  App.yarnFromStash = function (p, done) {
    var list = App.S.stash.filter(function (y) { return y.state !== 'used'; });
    if (!list.length) return UI.toast('Your stash is empty: add yarns in the Stash tab');
    UI.menu('From your stash', list.map(function (y) {
      return { icon: 'yarn', label: yarnTitle(y), sub: [y.brand, y.weight, y.yards ? y.yards + ' ' + App.yardUnit().ab : ''].filter(Boolean).join(' · '), run: function () { copyToProject(y, p); done(); } };
    }));
  };

  /* ---------------- floating counter (a small bubble over other apps; the Android shell draws it) ---------------- */
  function trackTarget() {
    var S = App.S, l = S.last, p = l && M.findProject(S, l.p), pt = p && M.findPart(p, l.part);
    if (!pt || !M.tracker(pt)) {
      p = S.projects.filter(function (x) { return x.status === 'active' && x.parts.some(function (q) { return !q.done && M.tracker(q); }); })[0];
      pt = p && p.parts.filter(function (q) { return !q.done && M.tracker(q); })[0];
    }
    return pt ? { p: p, pt: pt, t: M.tracker(pt) } : null;
  }
  /* a row's name short enough for a big number: "Row 3" → 3 */
  function rowMark(name) { var m = /\d+/.exec(name); return m ? m[0] : name.slice(0, 3); }
  App.rowMark = rowMark;
  App.trackInfo = function () {
    var g = trackTarget(); if (!g) return { ok: false, title: 'Chartwise', big: '–', sub: 'Open a counter first' };
    var t = g.t, big, sub;
    if (t.kind === 'chart') { var ch = t.chart, d = M.chartDone(ch); big = d ? '✓' : String(ch.progress.row + 1); sub = d ? 'Chart finished' : 'Row of ' + ch.grid.rows; }
    else {
      var v = M.counterView(t.counter), l0 = v.levels[0];
      if (v.rows) { big = v.complete ? '✓' : rowMark(l0.name); sub = v.complete ? t.counter.name + ' complete' : l0.done + (l0.size ? ' of ' + l0.size : '') + ' · ' + t.counter.name; }
      else if (v.levels.length === 1) { big = String(l0.done); sub = t.counter.name + (l0.size ? ' of ' + l0.size : ''); }
      else { big = String(l0.current); sub = 'of ' + (l0.size || '∞') + ' · ' + v.levels.slice(1).map(function (l) { return l.name + ' ' + l.current + '/' + (l.size || '∞'); }).join(' · '); }
    }
    return { ok: true, title: g.pt.name, big: big, sub: sub };
  };
  var floatUsed = false;
  App.trackKey = function (k) {
    var g = trackTarget(); if (!g) return App.trackInfo();
    var t = g.t;
    if (t.kind === 'chart') { if (k === 'up') { if (!M.chartDone(t.chart)) M.chartAdvance(t.chart, 'row'); } else M.chartBack(t.chart, 'row'); }
    else if (k === 'up') M.counterInc(t.counter); else M.counterDec(t.counter);
    if (k === 'up') App.worked(g.p);
    App.touch(g.p); App.save(); floatUsed = true;
    return App.trackInfo();
  };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (floatUsed) { floatUsed = false; App.refresh(); }
    if (App.S && App.S.settings.floating) App.setFloating(true, false);   // e.g. just back from granting the permission
  });
  /* turn the bubble on or off; ask = may open the phone's permission page */
  App.setFloating = function (on, ask) {
    var r = N.floating(on, ask);
    if (on && r && r.needPermission) return false;
    return true;
  };
})(this);
