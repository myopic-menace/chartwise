/* Chartwise app: state, navigation and the main screens. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native;
  var App = root.App = { version: '1.4.0' };
  var S, saveTimer, stack = [], tab = 'home', appEl, navEl, current = null;

  /* ---------------- state ---------------- */
  App.load = function () {
    var raw = N.loadState(), s = null;
    try { s = raw ? JSON.parse(raw) : null; } catch (e) { N.logError('state parse: ' + e); }
    S = M.migrate(s);
    App.S = S;
  };
  App.save = function () { clearTimeout(saveTimer); saveTimer = null; try { var r = N.saveState(JSON.stringify(S)); if (!r || r.ok !== false) Pull.push(); } catch (e) { N.logError('save: ' + e); } };
  App.saveSoon = function () { clearTimeout(saveTimer); saveTimer = setTimeout(App.save, 350); };
  document.addEventListener('visibilitychange', function () { if (document.hidden && saveTimer) App.save(); });
  App.touch = function (p) { if (p) { p.updated = Date.now(); } App.saveSoon(); };

  /* time knitted: counts while she's using a part or chart, ignoring gaps longer than 5 minutes */
  var lastAct = 0, lastActP = null;
  App.activity = function (p) {
    var now = Date.now();
    // (knitting time is no longer estimated from taps: the timer she starts and stops counts it)
    lastAct = now; lastActP = p ? p.id : null;
  };
  /* actual knitting (a row counted, a stitch checked off): a planned or resting project becomes active again */
  App.worked = function (p) {
    App.activity(p);
    if (p && (p.status === 'planned' || p.status === 'paused')) p.status = 'active';
  };
  /* a chart picture can be shared by duplicated parts: delete the file only when nothing uses it any more */
  App.dropImage = function (imgId) {
    if (!imgId || M.imageInUse(S, imgId)) return;
    N.deleteImage(imgId); if (root.Knit) Knit.forget(imgId);
  };
  App.yardUnit = function () { return S.settings.units === 'cm' ? { name: 'Meters', lc: 'meters', ab: 'm' } : { name: 'Yards', lc: 'yards', ab: 'yd' }; };
  function showFocused(delay) {
    setTimeout(function () {
      var a = document.activeElement;
      if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'color') { try { a.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { } }
    }, delay);
  }
  document.addEventListener('focusin', function () { showFocused(350); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('.sheet')) e.target.blur(); });
  window.addEventListener('pagehide', function () { if (saveTimer) App.save(); });

  /* ---------------- navigation ---------------- */
  function liveView() { return appEl.querySelector('.view:not(.leave)'); }
  function keepScroll() { var v = liveView(); if (current && current.route && v) current.route.scroll = v.scrollTop; }
  App.go = function (name, params, opts) {
    keepScroll();
    if (opts && opts.replace) stack.pop();
    stack.push({ name: name, params: params || {} });
    render((opts && opts.dir) || 'fwd');
  };
  App.tab = function (name) {
    if (tab === name && stack.length === 1 && stack[0].name === name && current) {
      // tapping the tab you're on goes back to the top
      var v = liveView(); if (v) v.scrollTo({ top: 0, behavior: S.settings.motion ? 'smooth' : 'auto' });
      return;
    }
    tab = name; stack = [{ name: name, params: {} }]; render('tab');
  };
  App.back = function () {
    if (UI.closeTopSheet()) return true;
    if (current && current.onBack && current.onBack()) return true;
    if (stack.length > 1) { stack.pop(); render('back'); return true; }
    if (tab !== 'home') { tab = 'home'; stack = [{ name: 'home', params: {} }]; render('back'); return true; }
    return false;
  };
  App.refresh = function () { keepScroll(); render('same'); };
  /* drop screens off the top of the stack while test(route) holds; silent = don't draw (another go() follows) */
  App.popWhile = function (test, silent) {
    while (stack.length > 1 && test(stack[stack.length - 1])) stack.pop();
    if (!silent) render('back');
  };
  App.currentRoute = function () { return stack[stack.length - 1]; };
  App.previousRoute = function () { return stack[stack.length - 2] || null; };
  function placeTabPill() {
    var on = navEl.querySelector('.tabs button.on'), pill = navEl.querySelector('.tpill');
    if (on && pill) { pill.style.left = (on.offsetLeft + 4) + 'px'; pill.style.width = (on.offsetWidth - 8) + 'px'; }
  }
  function render(dir) {
    var r = stack[stack.length - 1], old = liveView();
    if (current && current.leave) current.leave();
    App.keys = null; App.redraw = null;
    UI.animIn = dir !== 'same';
    var scr = Screens[r.name] || Screens.home;
    var out = scr(r.params, r);
    UI.animIn = false;
    var view = out.el || out;
    view.classList.add('view');
    if (dir !== 'same') {
      view.classList.add('enter', dir);
      for (var i = 0; i < view.children.length && i < 14; i++) view.children[i].style.setProperty('--i', i);
    }
    if (old) {
      if (S.settings.motion && dir !== 'same') {
        old.classList.remove('enter', 'fwd', 'back', 'tab'); old.classList.add('leave', dir);
        setTimeout(function () { old.remove(); }, 210);
      } else old.remove();
    }
    appEl.appendChild(view);
    if ((dir === 'back' || dir === 'same') && r.scroll) view.scrollTop = r.scroll;
    current = { route: r, leave: out.leave, onBack: out.onBack };
    var navTabs = { home: 1, projects: 1, stash: 1, settings: 1 };
    navEl.classList.toggle('hidden', !navTabs[r.name]);
    navEl.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === tab); });
    placeTabPill();
    document.body.classList.toggle('dim', !!out.dim);
    document.body.classList.toggle('calm', !out.dim && r.name !== 'home');
    Sky.setEnabled(S.settings.motion && !out.dim);
    N.volumeKeys(!!(App.keys && S.settings.volumeKeys));
    // pictures and the PDF held for an import are let go once every import screen is closed
    if (root.Importer && !stack.some(function (x) { return Importer.isImportScreen(x.name); })) Importer.release();
  }
  root.Chartwise = {
    back: function () { return App.back(); },
    insets: function (t, b, kb) {
      var st = document.documentElement.style;
      st.setProperty('--top', Math.max(t, 12) + 'px'); st.setProperty('--bottom', b + 'px'); st.setProperty('--kb', kb + 'px');
      if (kb > 0) showFocused(60);
    },
    /* volume buttons: 'up' checks off, 'down' steps back (only sent while a chart or counter screen asked for them) */
    key: function (k) { if (!UI.sheetCount() && App.keys && App.keys[k]) App.keys[k](); },
    /* the floating bubble asks what to show, and reports taps on its − and + */
    floatInfo: function () { return App.trackInfo(); },
    floatKey: function (k) { return App.trackKey(k); },
    afterIntent: function (r) { if (r && r.open) Pull.open(); else if (r && r.ok) Importer.start(null, r); },
  };

  /* ---------------- shared bits ---------------- */
  function topbar(left, title, right) {
    return h('div.topbar', [left || h('div.icon-btn'), typeof title === 'string' ? h('div.title', title) : title, right || h('div.icon-btn')]);
  }
  function backBtn() { return h('button.icon-btn', { 'aria-label': 'Back', onclick: function () { App.back(); } }, icon('back')); }
  function moreBtn(fn) { return h('button.icon-btn', { 'aria-label': 'More', onclick: fn }, icon('more')); }
  /* pattern + more, for screens inside a project */
  function topRight(p, pt, more) {
    return h('div.row.tb', [h('button.icon-btn', { 'aria-label': 'Open the pattern', onclick: function () { App.openPattern(p, pt); } }, icon('file')), moreBtn(more)]);
  }
  /* a strip of chips to hop between the parts (or charts) of a project without going back */
  App.switcher = function (parts, current, sub, onpick) {
    var strip = h('div.switcher', { role: 'tablist' }), cur = null;
    parts.forEach(function (x) {
      var small = h('small', sub(x)), b = h('button.chip' + (x === current ? '.on' : ''), { role: 'tab', onclick: function () { if (x !== current) onpick(x); } }, [x.name, small]);
      if (x === current) { cur = b; strip.sub = small; }
      strip.appendChild(b);
    });
    requestAnimationFrame(function () { if (cur) strip.scrollLeft = cur.offsetLeft - strip.clientWidth / 2 + cur.offsetWidth / 2; });
    return strip;
  };
  App.topbar = topbar; App.backBtn = backBtn; App.moreBtn = moreBtn; App.topRight = topRight;
  function pct(f) { return f === null || f === undefined ? '–' : Math.round(f * 100); }
  function statusLabel(s) { return { active: 'Knitting', planned: 'Planned', paused: 'Resting', done: 'Finished' }[s] || 'Knitting'; }
  function projectThumb(p) {
    var pic = (p.status === 'done' && p.finish.photo) || p.cover || p.finish.photo;
    if (pic) return h('div.thumb.photo', h('img', { src: N.imageUrl(pic), alt: '' }));
    var chPart = p.parts.filter(function (pt) { return pt.chart; })[0];
    if (chPart) return h('div.thumb', UI.chartThumb(chPart.chart, 64, 64));
    var yarns = p.info.yarns.filter(function (y) { return y.hex; });
    if (yarns.length) return h('div.thumb', h('div.swatches', yarns.slice(0, 4).map(function (y) { return h('i', { style: { background: y.hex, width: '22px', height: '22px' } }); })));
    return h('div.thumb', icon('yarn'));
  }
  function ringMini(frac) {
    return h('div.ringwrap', [UI.ring(frac === null ? null : frac, 46, 2.5), frac === null ? '' : pct(frac) + '%']);
  }
  function projectCard(p) {
    var open = p.parts.filter(function (pt) { return !pt.done; })[0] || p.parts[0];
    return h('div.card.glass.tap', { onclick: function () { App.go('project', { id: p.id }); } }, h('div.row', [
      projectThumb(p),
      h('div.grow', [h('div.name', p.name), h('div.sub', p.status === 'done' ? 'Finished' + (M.timeSpent(p, Date.now()) >= 60000 ? ' · ' + M.fmtTime(M.timeSpent(p, Date.now())) : '') : open ? open.name + ' · ' + M.partStatus(open) : statusLabel(p.status)),
        p.status === 'done' && p.finish.rating ? App.stars(p.finish.rating, null, '.mini') : null]),
      p.status === 'done' ? h('div.ringwrap', icon('check')) : ringMini(M.projectFraction(p)),
    ]));
  }
  function lastWorked() {
    var l = S.last, p = l && M.findProject(S, l.p), pt = p && M.findPart(p, l.part);
    function onNeedles(x) { return x.status === 'active' || x.status === 'paused'; }
    if (p && onNeedles(p)) return { p: p, pt: pt };
    var open = S.projects.filter(onNeedles).sort(function (a, b) {
      return ((a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)) || (b.updated - a.updated);
    })[0];
    return open ? { p: open, pt: null } : null;
  }
  App.openPart = function (p, pt, intoChart) {
    S.last = { p: p.id, part: pt.id }; App.saveSoon();
    App.go('part', { p: p.id, part: pt.id });
    if (intoChart && pt.chart) App.go('knit', { p: p.id, part: pt.id });
  };

  /* ---------------- screens ---------------- */
  var Screens = App.Screens = {};

  Screens.home = function () {
    var v = h('div');
    v.appendChild(topbar(h('div.icon-btn'), h('div.wordmark', 'Chartwise'), h('div.icon-btn')));
    var lw = lastWorked();
    if (!S.projects.length) {
      v.appendChild(h('div.herobox', { style: { marginTop: '18vh' } }, [
        h('h1.hero', 'Cast on something new'),
        h('p.lede', 'Start a project, then bring in its chart from a PDF or a photo of the pattern.'),
        h('div.btns', [h('button.btn.primary', { onclick: newProject }, 'Start a project'), h('button.btn', { onclick: function () { Importer.start(null); } }, 'Import a chart')]),
      ]));
      return v;
    }
    if (lw) {
      var p = lw.p, pt = lw.pt || p.parts.filter(function (x) { return !x.done; })[0] || p.parts[0];
      var b = [];
      b.push(UI.bubble({ icon: 'star', value: pct(M.projectFraction(p)), label: 'Done %', frac: M.projectFraction(p) }));
      if (pt && pt.chart) {
        var ch = pt.chart;
        b.push(UI.bubble({ icon: 'rows', value: M.chartDone(ch) ? '✓' : String(ch.progress.row + 1), label: 'Row of ' + ch.grid.rows, frac: Math.min(1, ch.progress.row / ch.grid.rows) }));
      } else if (pt && pt.counters[0]) {
        var cv = M.counterView(pt.counters[0]);
        b.push(UI.bubble({ icon: 'tally', value: String(cv.total), label: 'Rows counted', frac: cv.goal ? cv.total / cv.goal : null }));
      }
      b.push(App.timerBubble(p));
      var yd = M.yardage(p);
      if (yd) b.push(UI.bubble({ icon: 'yarn', value: yd.short ? String(Math.round(yd.short)) : '✓', label: yd.short ? App.yardUnit().name + ' short' : 'Yarn ready', frac: yd.need ? Math.min(1, yd.have / yd.need) : null, color: yd.short ? '#e88f86' : '#9fd3b0' }));
      v.appendChild(h('div.bubbles', { style: { marginTop: '8px' } }, b));
      v.appendChild(h('div.herobox', { style: { marginTop: '9vh' } }, [
        h('div.kicker', 'Where you left off'),
        h('h1.hero', p.name),
        h('p.lede', pt ? pt.name + ' · ' + M.partStatus(pt) : 'Add a part to start tracking'),
        h('div.btns', [pt ? h('button.btn.primary', { onclick: function () { App.openPart(p, pt, !!pt.chart); } }, pt.chart ? 'Open the chart' : 'Keep knitting') : h('button.btn.primary', { onclick: function () { App.go('project', { id: p.id }); } }, 'Open project'),
          p.pdfs.length ? h('button.btn', { onclick: function () { App.openPattern(p, pt); } }, [icon('file'), 'Pattern']) : null]),
      ]));
    }
    if (!lw) {
      // nothing on the needles: everything is finished or still only planned
      var nPlan = S.projects.filter(function (x) { return x.status === 'planned'; }).length, nDone = S.projects.length - nPlan;
      v.appendChild(h('div.herobox', { style: { marginTop: '18vh' } }, [
        h('h1.hero', nPlan ? 'Nothing on the needles' : 'Everything is off the needles'),
        h('p.lede', nPlan ? nPlan + (nPlan === 1 ? ' planned knit is waiting.' : ' planned knits are waiting.') : nDone + (nDone === 1 ? ' finished project.' : ' finished projects.') + ' Ready for the next one?'),
        h('div.btns', [nPlan ? h('button.btn.primary', { onclick: function () { filter = 'planned'; App.tab('projects'); } }, 'See planned knits') : h('button.btn.primary', { onclick: newProject }, 'Start a project'),
          nPlan ? h('button.btn', { onclick: newProject }, 'Start a project') : h('button.btn', { onclick: function () { filter = 'done'; App.tab('projects'); } }, 'See finished')]),
      ]));
    }
    var others = S.projects.filter(function (x) { return (x.status === 'active' || x.status === 'paused') && (!lw || x !== lw.p); }).sort(function (a, b) { return b.updated - a.updated; });
    if (others.length) {
      v.appendChild(h('h2', 'Also on the needles'));
      others.forEach(function (x) { v.appendChild(projectCard(x)); });
    }
    return v;
  };

  var filter = 'active';
  Screens.projects = function () {
    var v = h('div');
    v.appendChild(topbar(h('div.icon-btn'), 'Projects', h('button.icon-btn', { 'aria-label': 'New project', onclick: newProject }, icon('plus'))));
    var counts = { active: 0, planned: 0, paused: 0, done: 0 };
    S.projects.forEach(function (p) { counts[p.status] = (counts[p.status] || 0) + 1; });
    var fl = h('div.filters');
    [['active', 'Knitting'], ['planned', 'Planned'], ['paused', 'Resting'], ['done', 'Finished'], ['all', 'All']].forEach(function (f) {
      var n = f[0] === 'all' ? S.projects.length : counts[f[0]];
      fl.appendChild(h('button.chip' + (filter === f[0] ? '.on' : ''), { onclick: function () { filter = f[0]; App.refresh(); } }, f[1] + (n ? ' ' + n : '')));
    });
    v.appendChild(fl);
    var list = S.projects.filter(function (p) { return filter === 'all' || p.status === filter; }).sort(function (a, b) { return b.updated - a.updated; });
    if (!list.length) v.appendChild(h('div.empty', [icon('yarn'), h('p.muted', filter === 'done' ? 'Finished projects land here.' : 'Nothing here yet.'), h('button.btn.small', { onclick: newProject }, 'Start a project')]));
    list.forEach(function (p) { v.appendChild(projectCard(p)); });
    return v;
  };

  function newProject() {
    UI.prompt('Name your project', '', 'Create', 'e.g. Kitten Catch mittens').then(function (name) {
      if (!name) return;
      var p = M.newProject(name);
      S.projects.push(p); App.touch(p); App.save();
      App.go('project', { id: p.id });
    });
  }
  App.newProject = newProject;

  /* ---------- project ---------- */
  var projTab = {};
  Screens.project = function (params) {
    var p = M.findProject(S, params.id);
    if (!p) { setTimeout(App.back); return h('div'); }
    var v = h('div');
    v.appendChild(topbar(backBtn(), '', moreBtn(function () { projectMenu(p); })));
    if (p.cover) v.appendChild(h('img.coverpic', { src: N.imageUrl(p.cover), alt: 'Picture from the pattern', onclick: function () { App.lightbox(p.cover, p.name); } }));
    v.appendChild(h('h1.hero.sm', { onclick: function () { rename(p); } }, p.name));
    var st = h('div.chips', { style: { justifyContent: 'center', margin: '0 0 18px' } });
    [['active', 'Knitting'], ['planned', 'Planned'], ['paused', 'Resting'], ['done', 'Finished']].forEach(function (o) {
      st.appendChild(h('button.chip' + (p.status === o[0] ? '.on' : ''), { onclick: function () {
        if (p.status === o[0]) return;
        p.status = o[0];
        if (o[0] === 'done') { p.finishedAt = Date.now(); M.timerStop(p, Date.now()); projTab[p.id] = 'done'; Sky.shoot(); }   // straight to the finished page
        else if (projTab[p.id] === 'done') projTab[p.id] = 'parts';
        App.touch(p); App.save(); App.refresh();
      } }, o[1]));
    });
    v.appendChild(st);
    var yd = M.yardage(p), u = M.perUnit(p.info.gauge, S.settings.units);
    v.appendChild(h('div.bubbles.small', { style: { justifyContent: 'center' } }, [
      UI.bubble({ small: true, value: pct(M.projectFraction(p)), label: 'Done %', frac: M.projectFraction(p) }),
      App.timerBubble(p, true),
      UI.bubble({ small: true, value: yd ? (yd.short ? String(Math.round(yd.short)) : '✓') : '–', label: yd && yd.short ? App.yardUnit().name + ' short' : 'Yarn', frac: yd && yd.need ? Math.min(1, yd.have / yd.need) : null, color: yd && yd.short ? '#e88f86' : '#9fd3b0' }),
      UI.bubble({ small: true, value: u.sts ? M.fmtNum(u.sts, 1) : '–', label: 'Sts per ' + S.settings.units }),
    ]));
    var tabs = [['parts', 'Parts'], ['info', 'Info sheet']].concat(p.status === 'done' ? [['done', 'Finished']] : []);
    var t = projTab[p.id] || (p.status === 'done' ? 'done' : 'parts'), body = h('div');
    if (t === 'done' && p.status !== 'done') t = 'parts';
    function tabBody(nv) { return nv === 'done' ? App.finishedTab(p) : nv === 'parts' ? partsList(p) : infoSheet(p); }
    v.appendChild(h('div', { style: { margin: '18px 0 14px' } }, UI.seg(tabs, t, function (nv) { projTab[p.id] = nv; body.innerHTML = ''; UI.add(body, tabBody(nv)); })));
    UI.add(body, tabBody(t));
    v.appendChild(body);
    return v;
  };
  function rename(obj, title) {
    UI.prompt(title || 'Rename', obj.name, 'Save').then(function (n) { if (n) { obj.name = n; App.saveSoon(); App.refresh(); } });
  }
  function projectMenu(p) {
    UI.menu(p.name, [
      { icon: 'edit', label: 'Rename', run: function () { rename(p); } },
      { icon: 'swap', label: 'Duplicate', sub: 'Copies parts and info with progress reset', run: function () {
        var c = M.fixProject(M.clone(p)); c.id = M.uid(); c.name = p.name + ' (copy)'; c.created = c.updated = Date.now(); c.timeMs = 0; c.status = 'planned';
        c.parts.forEach(M.resetPart);
        c.pdfs.forEach(function (d) { delete d.pos; });
        c.info.measurements.forEach(function (m) { m.current = ''; });
        S.projects.push(c); App.save(); App.go('project', { id: c.id }, { replace: true }); UI.toast('Duplicated');
      } },
      { icon: 'undo', label: 'Reset the pattern', sub: 'Back to the first row everywhere, to knit it again', run: function () { App.knitAgain(p); } },
      { icon: 'clock', label: 'Correct the knitting time', run: function () { App.editTime(p); } },
      p.cover ? { icon: 'image', label: 'Remove the pattern picture', run: function () { var id = p.cover; p.cover = null; App.dropImage(id); App.save(); App.refresh(); } } : null,
      { icon: 'trash', label: 'Delete project', danger: true, run: function () {
        UI.confirm('Delete ' + p.name + '?', 'Its parts, charts, counters and notes are removed. This can\'t be undone.', 'Delete', true).then(function (ok) {
          if (!ok) return;
          var ids = M.imageIds({ projects: [p], stash: [] }), pdfIds = p.pdfs.map(function (d) { return d.id; });
          S.projects.splice(S.projects.indexOf(p), 1);
          ids.forEach(App.dropImage); pdfIds.forEach(App.dropPdf);
          if (S.last && S.last.p === p.id) S.last = null;
          App.save(); App.back(); UI.toast('Project deleted');
        });
      } },
    ]);
  }
  function partsList(p) {
    var out = [];
    p.pdfs.forEach(function (d) {
      out.push(h('div.card.glass.tap.pdfcard', { onclick: function () { App.go('pattern', { p: p.id, pdf: d.id }); } }, h('div.row', [
        h('div.thumb', icon('file')),
        h('div.grow', [h('div.name', d.name), h('div.sub', 'Pattern' + (d.pages ? ' · ' + d.pages + (d.pages === 1 ? ' page' : ' pages') : ''))]),
        h('div.ringwrap', icon('back', 'fwd')),
      ])));
    });
    if (!p.parts.length) out.push(h('div.empty', [h('p.muted', 'Break the project into parts, like a body, sleeves or a yoke chart. Each part keeps its own chart, counters and measurements.')]));
    p.parts.forEach(function (pt) {
      var f = M.partFraction(pt);
      out.push(h('div.card.glass.tap', { onclick: function () { App.openPart(p, pt); } }, h('div.row', [
        pt.chart ? h('div.thumb', UI.chartThumb(pt.chart, 64, 64)) : h('div.thumb', icon(pt.counters.length ? 'tally' : 'note')),
        h('div.grow', [h('div.name', pt.name), h('div.sub', M.partStatus(pt))]),
        pt.done ? h('div.ringwrap', icon('check')) : ringMini(f),
      ])));
    });
    out.push(h('button.btn.block', { onclick: function () { addPart(p); } }, [icon('plus'), 'Add a part']));
    out.push(h('button.btn.block', { style: { marginTop: '10px' }, onclick: function () { App.pickPdf(p).then(function (d) { if (d) { App.refresh(); UI.toast('Pattern added'); } }); } }, [icon('file'), p.pdfs.length ? 'Add another pattern PDF' : 'Add the pattern PDF']));
    return out;
  }
  var PRESETS = ['Body', 'Yoke', 'Sleeve', 'Torso', 'Cuff', 'Hand', 'Thumb', 'Leg', 'Heel', 'Foot', 'Toe', 'Hat', 'Border'];
  function addPart(p, then) {
    var inp = h('input.input', { placeholder: 'Part name' });
    UI.sheet(function (close) {
      function create(kind) {
        var pt = M.newPart(inp.value.trim() || (kind === 'chart' ? 'Chart' : 'Part ' + (p.parts.length + 1)));
        if (kind === 'counter') pt.counters.push(M.newCounter('simple', 'Rows'));
        p.parts.push(pt); App.touch(p); App.save(); close();
        if (then) return then(pt);
        App.openPart(p, pt);
        if (kind === 'chart') Importer.start({ p: p.id, part: pt.id });
      }
      return [h('h3', 'Add a part'), inp,
        h('div.chips', { style: { margin: '12px 0 18px' } }, PRESETS.map(function (n) { return h('button.chip', { onclick: function () { inp.value = n; } }, n); })),
        h('button.menu-item', { onclick: function () { create('chart'); } }, [icon('chart'), h('div.grow', ['With a chart', h('small', 'Import it from a PDF or a picture next')])]),
        h('button.menu-item', { onclick: function () { create('counter'); } }, [icon('tally'), h('div.grow', ['Counters only', h('small', 'Rows, repeats and measurements, no chart')])]),
      ];
    });
  }
  App.addPart = addPart;

  /* ---------- info sheet ---------- */
  function bind(obj, key, onchange) {
    return function (e) { obj[key] = e.target.value; App.saveSoon(); if (onchange) onchange(); };
  }
  function text(obj, key, ph, type, onchange) { return h('input.input', { value: obj[key] || '', placeholder: ph || '', type: type || 'text', inputmode: type === 'number' ? 'decimal' : null, oninput: bind(obj, key, onchange) }); }
  function measurementList(list, gauge, title, onCount) {
    var wrap = h('div');
    function draw() {
      wrap.innerHTML = '';
      list.forEach(function (m) {
        var hint = h('div.sub', { style: { whiteSpace: 'normal' } });
        var count = onCount ? h('button.link', { style: { display: 'none' }, onclick: function () { var r = M.rowsFor(m.target, gauge, S.settings.units); if (r) onCount(m, r); } }, 'Count these rows') : null;
        function upd() {
          var rows = M.rowsFor(m.target, gauge, S.settings.units), cur = parseFloat(m.current), tg = parseFloat(m.target);
          hint.textContent = (rows ? '≈ ' + rows + ' rows at your gauge' : tg > 0 ? 'Add your gauge on the info sheet to see this in rows' : '') + (cur > 0 && tg > 0 ? ' · ' + Math.max(0, M.fmtNum(tg - cur, 1)) + ' ' + S.settings.units + ' to go' : '');
          bar.style.width = (cur > 0 && tg > 0 ? Math.min(100, cur / tg * 100) : 0) + '%';
          if (count) count.style.display = rows ? '' : 'none';
        }
        var bar = h('i');
        wrap.appendChild(h('div.card.glass', [
          h('div.row', [h('div.grow', text(m, 'label', 'What (e.g. torso length)')), h('button.icon-btn.del', { 'aria-label': 'Remove', onclick: function () { list.splice(list.indexOf(m), 1); App.saveSoon(); draw(); } }, icon('trash'))]),
          h('div.grid2', { style: { marginTop: '10px' } }, [UI.field('Target (' + S.settings.units + ')', text(m, 'target', '16', 'number', upd)), UI.field('Measured so far', text(m, 'current', '0', 'number', upd))]),
          h('div.bar', bar), hint, count,
        ]));
        upd();
      });
      wrap.appendChild(h('button.btn.small', { onclick: function () { list.push(M.newMeasurement()); App.saveSoon(); draw(); } }, [icon('ruler'), 'Add a measurement']));
    }
    draw();
    return [title ? h('h2', title) : null, wrap];
  }
  App.measurementList = measurementList;
  var WEIGHTS = ['', 'Lace', 'Fingering', 'Sport', 'DK', 'Worsted', 'Aran', 'Bulky', 'Super bulky'];
  function infoSheet(p) {
    var i = p.info, out = [];
    out.push(h('h2', 'Pattern'));
    out.push(h('div.card.glass', [
      UI.field('Pattern', text(i, 'pattern', 'Kitten Catch Mittens')),
      h('div.grid2', [UI.field('Designer', text(i, 'designer', 'Who wrote it')), UI.field('Size', text(i, 'size', 'e.g. Medium'))]),
      h('div', { style: { height: '12px' } }),
      UI.field('Where it\'s from', h('div.row', [h('div.grow', text(i, 'source', 'Link or book')), /^https?:\/\//.test(i.source) ? h('button.icon-btn', { 'aria-label': 'Open link', onclick: function () { N.openUrl(i.source); } }, icon('upload')) : null])),
    ]));

    // yarn
    var yWrap = h('div'), ydNote = h('div');
    function ydUpd() {
      var yd = M.yardage(p); ydNote.innerHTML = '';
      var ab = App.yardUnit().ab;
      if (yd) ydNote.appendChild(h('div.note' + (yd.short ? '.warn' : ''), yd.short ? 'You need ' + Math.round(yd.need) + ' ' + ab + ' and have ' + Math.round(yd.have) + ' ' + ab + ': about ' + Math.round(yd.short) + ' ' + ab + ' short.' : 'You have ' + Math.round(yd.have) + ' ' + ab + ' for the ' + Math.round(yd.need) + ' ' + ab + ' needed.'));
    }
    function drawYarns() {
      yWrap.innerHTML = '';
      i.yarns.forEach(function (y) {
        var ball = h('div.ball', { style: { background: y.hex } }, h('input', { type: 'color', value: y.hex, 'aria-label': 'Yarn colour', oninput: function (e) { y.hex = e.target.value; ball.style.background = y.hex; App.saveSoon(); } }));
        var wsel = h('select.input', { onchange: bind(y, 'weight') }, WEIGHTS.map(function (w) { var o = h('option', { value: w }, w || 'Weight'); if (w === y.weight) o.selected = true; return o; }));
        yWrap.appendChild(h('div.card.glass', [
          h('div.yarn', [ball, h('div.grow.stack', [
            h('div.row', [h('div.grow', text(y, 'name', 'Yarn (e.g. Shetland Spindrift)')), h('button.icon-btn.del', { 'aria-label': 'Remove yarn', onclick: function () { i.yarns.splice(i.yarns.indexOf(y), 1); App.saveSoon(); drawYarns(); ydUpd(); } }, icon('trash'))]),
            h('div.grid2', [text(y, 'colorway', 'Colour (e.g. 107 Mogit)'), text(y, 'role', 'Used as (MC, CC…)')]),
            h('div.grid2', [text(y, 'brand', 'Brand'), wsel]),
            h('div.grid2', [UI.field(App.yardUnit().name + ' needed', text(y, 'needYd', '180', 'number', ydUpd)), UI.field(App.yardUnit().name + ' you have', text(y, 'haveYd', '0', 'number', ydUpd))]),
            h('div.grid3', [text(y, 'fiber', 'Fibre'), text(y, 'skeins', 'Skeins'), text(y, 'dyeLot', 'Dye lot')]),
          ])]),
        ]));
      });
      yWrap.appendChild(h('div.btns', { style: { justifyContent: 'flex-start', margin: '0' } }, [
        h('button.btn.small', { onclick: function () { i.yarns.push(M.newYarn()); App.saveSoon(); drawYarns(); } }, [icon('yarn'), 'Add a yarn']),
        h('button.btn.small', { onclick: function () { App.yarnFromStash(p, function () { drawYarns(); ydUpd(); }); } }, [icon('plus'), 'From my stash']),
      ]));
    }
    drawYarns(); ydUpd();
    out.push(h('h2', 'Yarn'), ydNote, h('div', { style: { height: '10px' } }), yWrap);

    // needles
    var nWrap = h('div');
    function drawNeedles() {
      nWrap.innerHTML = '';
      i.needles.forEach(function (n) {
        nWrap.appendChild(h('div.card.glass', [
          h('div.row', [h('div.grow.grid2', [text(n, 'size', 'Size (2.5 mm / US 1.5)'), text(n, 'length', 'Length (80 cm)')]), h('button.icon-btn.del', { 'aria-label': 'Remove needle', onclick: function () { i.needles.splice(i.needles.indexOf(n), 1); App.saveSoon(); drawNeedles(); } }, icon('trash'))]),
          h('div.grid2', { style: { marginTop: '10px' } }, [text(n, 'type', 'Circular, DPNs…'), text(n, 'use', 'Used for (cuff, body…)')]),
        ]));
      });
      nWrap.appendChild(h('button.btn.small', { onclick: function () { i.needles.push(M.newNeedle()); App.saveSoon(); drawNeedles(); } }, [icon('needle'), 'Add needles']));
    }
    drawNeedles();
    out.push(h('h2', 'Needles'), nWrap);

    // gauge
    var g = i.gauge, unit = S.settings.units, per = unit === 'cm' ? '10' : '4';
    var gHint = h('div.sub', { style: { whiteSpace: 'normal', marginTop: '10px' } });
    function gUpd() { var u = M.perUnit(g, unit); gHint.textContent = u.sts && u.rows ? M.fmtNum(u.sts, 2) + ' stitches and ' + M.fmtNum(u.rows, 2) + ' rows per ' + unit + '.' : 'Used to turn lengths into rows below.'; }
    out.push(h('h2', 'Gauge'));
    out.push(h('div.card.glass', [h('div.grid3', [UI.field('Stitches', text(g, 'sts', '38', 'number', gUpd)), UI.field('Rows', text(g, 'rows', '40', 'number', gUpd)), UI.field('Over (' + unit + ')', text(g, 'per', per, 'number', gUpd))]), gHint]));
    gUpd();
    out.push(measurementList(i.measurements, g, 'Measurements'));
    out.push(h('h2', 'Notes'));
    out.push(h('textarea.input', { placeholder: 'Mods, reminders, who it\'s for…', oninput: bind(i, 'notes') }, i.notes));
    return out;
  }

  /* ---------- part ---------- */
  Screens.part = function (params) {
    var p = M.findProject(S, params.p), pt = M.findPart(p, params.part);
    if (!pt) { setTimeout(App.back); return h('div'); }
    var v = h('div.full'), idx = p.parts.indexOf(pt);
    v.addEventListener('click', function () { App.activity(p); }, true);
    function dropChart() { var id = pt.chart && pt.chart.imgId; pt.chart = null; App.dropImage(id); }
    function move(d) { p.parts.splice(idx, 1); p.parts.splice(idx + d, 0, pt); App.touch(p); App.refresh(); UI.toast(pt.name + ' moved ' + (d < 0 ? 'up' : 'down')); }
    v.appendChild(topbar(h('div.row.tb', [backBtn(), h('div.icon-btn')]), h('div.title', { onclick: function () { rename(pt, 'Rename part'); } }, pt.name), topRight(p, pt, function () {
      UI.menu(pt.name, [
        { icon: 'edit', label: 'Rename', run: function () { rename(pt, 'Rename part'); } },
        { icon: 'check', label: pt.done ? 'Mark as not finished' : 'Mark as finished', run: function () {
          pt.done = !pt.done; App.touch(p); App.refresh();
          if (pt.done) {
            Sky.shoot();
            if (p.status !== 'done' && p.parts.every(function (x) { return x.done; })) UI.toast('Every part is finished', { label: 'Finish project', run: function () { p.status = 'done'; App.touch(p); App.save(); UI.toast(p.name + ' is finished'); } });
          }
        } },
        { icon: 'swap', label: 'Duplicate part', sub: 'Same chart and counters, nothing ticked off: for the second sleeve, sock or mitten', run: function () {
          var c = M.resetPart(M.fixPart(M.clone(pt)));
          c.name = M.nextName(pt.name, p.parts.map(function (x) { return x.name; }));
          p.parts.splice(idx + 1, 0, c); App.touch(p); App.save(); App.back(); UI.toast('Added ' + c.name);
        } },
        idx > 0 ? { icon: 'up', label: 'Move up in the project', run: function () { move(-1); } } : null,
        idx < p.parts.length - 1 ? { icon: 'down', label: 'Move down in the project', run: function () { move(1); } } : null,
        pt.chart ? { icon: 'image', label: 'Replace the chart', run: function () { Importer.start({ p: p.id, part: pt.id }); } } : null,
        pt.chart ? { icon: 'trash', label: 'Remove the chart', danger: true, run: function () {
          UI.confirm('Remove this chart?', 'Counters and notes stay.', 'Remove', true).then(function (ok) { if (ok) { dropChart(); App.save(); App.refresh(); } });
        } } : null,
        { icon: 'trash', label: 'Delete part', danger: true, run: function () {
          UI.confirm('Delete ' + pt.name + '?', 'Its chart, counters and notes are removed.', 'Delete', true).then(function (ok) {
            if (!ok) return;
            var clipIds = pt.counters.map(function (k) { return k.clip && k.clip.imgId; });
            p.parts.splice(p.parts.indexOf(pt), 1); dropChart(); clipIds.forEach(App.dropImage);
            if (S.last && S.last.part === pt.id) S.last = null;
            App.save(); App.back();
          });
        } },
      ]);
    })));
    v.appendChild(h('div.center.faint', { style: { margin: '-6px 0 12px', fontSize: 'calc(14px * var(--fs))' } }, p.name + (pt.done ? ' · finished' : '')));
    v.appendChild(h('div.center', { style: { margin: '0 0 12px' } }, App.timerChip(p)));
    if (p.parts.length > 1) v.appendChild(App.switcher(p.parts, pt, function (x) { return M.partStatus(x); }, function (x) { S.last = { p: p.id, part: x.id }; App.go('part', { p: p.id, part: x.id }, { replace: true, dir: 'swap' }); }));
    if (pt.chart) {
      var ch = pt.chart, f = M.chartFraction(ch), tw = h('div', { style: { display: 'grid', placeItems: 'center', padding: '6px 0 12px' } }, UI.chartThumb(ch, 300, 220));
      tw.firstChild.style.maxWidth = '100%'; tw.firstChild.style.borderRadius = '10px'; tw.firstChild.style.imageRendering = 'pixelated';
      v.appendChild(h('div.card.glass.tap', { onclick: function () { App.go('knit', { p: p.id, part: pt.id }); } }, [
        tw,
        h('div.row', [h('div.grow', [h('div.name', ch.name || 'Chart'), h('div.sub', M.partStatus(pt) + ' · ' + Math.round(f * 100) + '%')]), h('button.btn.primary.small', M.chartDone(ch) ? 'Open' : ch.progress.row || ch.progress.st ? 'Continue' : 'Start')]),
        UI.bar(f),
      ]));
    } else {
      v.appendChild(h('div.card.glass.center', [h('p.muted', { style: { margin: '6px 0 14px' } }, 'Bring in a chart from a PDF or a picture and the app finds the grid for you.'), h('button.btn.primary', { onclick: function () { Importer.start({ p: p.id, part: pt.id }); } }, [icon('chart'), 'Import a chart'])]));
    }
    var cw = h('div'), cards = [];
    function drawCounters() {
      cw.innerHTML = ''; cards = [];
      pt.counters.forEach(function (c) { var el = Counters.card(c, p, pt, drawCounters); cards.push(el); cw.appendChild(el); });
      if (!pt.counters.length) cw.appendChild(h('p.muted', { style: { margin: '0 4px 8px' } }, 'Count plain rows, or rows inside a pattern repeat.'));
    }
    drawCounters();
    var cHead = h('h2', 'Counters');
    v.appendChild(cHead);
    v.appendChild(cw);
    v.appendChild(h('div.btns', { style: { justifyContent: 'flex-start' } }, [
      h('button.btn.small', { onclick: function () { var c = M.newCounter('simple'); if (pt.counters.length) c.name = M.nextName('Rows', pt.counters.map(function (x) { return x.name; })); pt.counters.push(c); App.touch(p); drawCounters(); } }, [icon('plus'), 'Row counter']),
      h('button.btn.small', { onclick: function () { var c = M.newCounter('repeat'); pt.counters.push(c); App.touch(p); drawCounters(); Counters.edit(c, p, drawCounters); } }, [icon('plus'), 'Repeat counter']),
      h('button.btn.small', { onclick: function () { var c = M.newCounter('rows'); pt.counters.push(c); App.touch(p); drawCounters(); Counters.edit(c, p, drawCounters); } }, [icon('plus'), 'Rows side by side']),
    ]));
    UI.add(v, measurementList(pt.measurements, p.info.gauge, 'Measurements', function (m, rows) {
      var c = M.fixCounter({ name: m.label || 'Rows', levels: [{ name: 'Row', size: rows, done: 0 }] });
      pt.counters.push(c); App.touch(p); drawCounters();
      UI.toast('Counter added: ' + rows + ' rows');
      try { cHead.scrollIntoView({ block: 'start', behavior: S.settings.motion ? 'smooth' : 'auto' }); } catch (e) { }
    }));
    v.appendChild(h('h2', 'Notes'));
    v.appendChild(h('textarea.input', { placeholder: 'Anything to remember for this part', oninput: bind(pt, 'notes') }, pt.notes));
    // volume buttons work the first counter that isn't finished
    function target() { for (var i = 0; i < cards.length; i++) if (!M.counterComplete(cards[i].counter)) return cards[i]; return cards[0]; }
    App.keys = { up: function () { var t = target(); if (t) t.inc(); }, down: function () { var t = target(); if (t) t.dec(); } };
    var wake = S.settings.keepAwake;
    if (wake) N.keepAwake(true);
    return { el: v, leave: function () { if (wake) N.keepAwake(false); } };
  };

  /* ---------- settings ---------- */
  Screens.settings = function () {
    var v = h('div'), st = S.settings;
    v.appendChild(topbar(h('div.icon-btn'), 'Settings', h('div.icon-btn')));
    v.appendChild(h('div.card.glass', [
      h('div.toggle', [h('div', 'Measurements in'), h('div', { style: { width: '150px' } }, UI.seg([['in', 'inches'], ['cm', 'cm']], st.units, function (u) { st.units = u; App.saveSoon(); }))]),
      h('div.setrow', [h('span', 'Text size'), UI.seg([[1, 'Normal'], [1.12, 'Large'], [1.25, 'Largest']], st.textSize || 1, function (z) { st.textSize = z; document.documentElement.style.setProperty('--fs', z); App.saveSoon(); setTimeout(placeTabPill, 50); })]),
      h('div.setrow', [h('span', 'Row counters look like'), UI.seg([['classic', 'A counter'], ['sticky', 'Tally marks on a note']], st.counterStyle || 'classic', function (z) { st.counterStyle = z; App.saveSoon(); })]),
      h('div.setrow', [h('span', 'Note paper'), UI.seg([['cream', 'Cream'], ['lavender', 'Lavender']], st.noteColor || 'cream', function (z) { st.noteColor = z; App.saveSoon(); })]),
      UI.toggle('Floating counter over other apps', !!st.floating, function (on) {
        st.floating = on; App.saveSoon();
        if (!App.setFloating(on, true)) UI.toast('Allow Chartwise to show over other apps, then come back');
      }, 'When you switch to another app, a small bubble keeps your current counter in reach'),
      UI.toggle('Row counter on the lock screen', !!st.pullLock, function (on) { st.pullLock = on; App.save(); }, 'Shows the counter you\'re working on there too, not only in the pull-down screen'),
      UI.toggle('Keep the screen on', st.keepAwake, function (on) { st.keepAwake = on; App.saveSoon(); }, 'While a chart or counters are open'),
      UI.toggle('Vibrate on taps', st.haptics, function (on) { st.haptics = on; N.hapticsOn = on; App.saveSoon(); }),
      UI.toggle('Volume buttons count rows', !!st.volumeKeys, function (on) { st.volumeKeys = on; App.saveSoon(); }, 'Up checks off, down steps back, while a chart or a counter is open'),
      UI.toggle('Twinkling stars', st.motion, function (on) { st.motion = on; Sky.motion = on; document.body.classList.toggle('still', !on); Sky.setEnabled(on); App.saveSoon(); }, 'Also turns off screen animations'),
      UI.toggle('Keep the current row in view', st.follow, function (on) { st.follow = on; App.saveSoon(); }, 'The chart scrolls along as you knit'),
      h('div.toggle', [h('div', [h('div', 'Float warning'), h('div.sub', 'Flag colour runs longer than this')]), UI.stepper(st.floatMax || 5, 2, 15, function (n) { st.floatMax = n; App.saveSoon(); })]),
    ]));
    v.appendChild(h('h2', 'Your data'));
    v.appendChild(h('div.card.glass', [
      h('button.menu-item', { onclick: backup }, [icon('download'), h('div.grow', ['Back up everything', h('small', 'Projects, charts and progress in one file. Pattern PDFs are not included.')])]),
      h('button.menu-item', { onclick: restore }, [icon('upload'), h('div.grow', ['Restore from a backup', h('small', 'Replaces what\'s in the app now')])]),
    ]));
    var d = N.diag();
    v.appendChild(h('h2', 'About'));
    v.appendChild(h('div.card.glass', [
      h('div.kv', [h('span', 'Version'), h('b', d.version || App.version)]),
      h('div.kv', [h('span', 'Projects'), h('b', String(S.projects.length))]),
      d.crash || d.errors ? h('div', [h('div.kv', [h('span', 'Problem report'), h('button.link', { onclick: function () { N.clearDiag(); App.refresh(); } }, 'Clear')]), h('div.crash', (d.crash || '') + '\n' + (d.errors || '').slice(-4000))]) : null,
    ]));
    return v;
  };
  function backup() {
    var imgs = {}, jobs = [];
    M.imageIds(S).forEach(function (id) {
      jobs.push(fetch(N.imageUrl(id)).then(function (r) { return r.blob(); }).then(function (b) {
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { imgs[id] = fr.result; res(); }; fr.readAsDataURL(b); });
      }).catch(function () { }));
    });
    UI.toast('Preparing backup…');
    Promise.all(jobs).then(function () {
      var d = new Date(), name = 'chartwise-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
      return N.exportBackup(JSON.stringify({ app: 'chartwise', v: 1, state: S, images: imgs }), name);
    }).then(function (r) { if (r && r.ok) UI.toast('Backup saved'); else if (r && !r.cancelled) UI.toast('Couldn\'t save the backup: ' + (r.error || '')); });
  }
  function restore() {
    UI.confirm('Restore a backup?', 'Everything in the app now is replaced by the backup.', 'Choose file').then(function (ok) {
      if (!ok) return;
      N.importBackup().then(function (r) {
        if (!r || !r.ok) { if (r && !r.cancelled) UI.toast('Couldn\'t read that file'); return; }
        var b; try { b = JSON.parse(r.data); } catch (e) { UI.toast('That isn\'t a Chartwise backup'); return; }
        if (!b || b.app !== 'chartwise' || !b.state) { UI.toast('That isn\'t a Chartwise backup'); return; }
        Object.keys(b.images || {}).forEach(function (id) { N.saveImage(id, b.images[id]); });
        Pull.take(); var seq = S.pullSeq; S = App.S = M.migrate(b.state); Pull.restored(seq); App.save(); document.documentElement.style.setProperty('--fs', S.settings.textSize || 1); tab = 'home'; stack = [{ name: 'home', params: {} }]; render('tab'); UI.toast('Backup restored');
      });
    });
  }

  /* ---------------- start ---------------- */
  App.start = function () {
    appEl = document.getElementById('app');
    App.load();
    Pull.take(); Pull.push();
    N.hapticsOn = S.settings.haptics;
    document.body.classList.toggle('still', !S.settings.motion);
    document.documentElement.style.setProperty('--fs', S.settings.textSize || 1);
    Sky.motion = S.settings.motion;
    Sky.init(document.getElementById('sky'));
    navEl = h('div.nav', [
      h('div.tabs.glass', [h('div.tpill')].concat([['home', 'home', 'Home'], ['projects', 'yarn', 'Projects'], ['stash', 'stash', 'Stash'], ['settings', 'sliders', 'Settings']].map(function (t) {
        var b = h('button', { onclick: function () { App.tab(t[0]); } }, [icon(t[1]), t[2]]); b.dataset.t = t[0]; return b;
      }))),
      h('button.fab.glass', { 'aria-label': 'New', onclick: function () {
        UI.menu('Start something', [
          { icon: 'yarn', label: 'New project', run: newProject },
          { icon: 'chart', label: 'Import a chart', sub: 'From a PDF or a picture of a pattern', run: function () { Importer.start(null); } },
        ]);
      } }, icon('plus')),
    ]);
    document.body.appendChild(navEl);
    tab = 'home'; stack = [{ name: 'home', params: {} }]; render('tab');
    if (S.settings.floating) App.setFloating(true, false);
    window.addEventListener('resize', placeTabPill);
    setTimeout(placeTabPill, 80);
    var pi = N.pendingIntent();
    if (pi && pi.ok) setTimeout(function () { Importer.start(null, pi); }, 300);
    else if (pi && pi.open) Pull.open();
  };
})(this);
