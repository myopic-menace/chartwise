/* The row counter in the phone's pull-down screen. "I'm working on this" on a counter picks it, one at a time
   (state.pull = {p, part, id}); the Android shell shows it and keeps every press in a queue until it is counted here. */
(function (root) {
  'use strict';
  var M = root.Model, h = UI.h, icon = UI.icon, N = root.Native;
  var sent, stale = false, again = null;

  function find(at) {
    var p = at && M.findProject(App.S, at.p), pt = p && M.findPart(p, at.part);
    var c = pt && pt.counters.filter(function (x) { return x.id === at.id; })[0];
    return c ? { p: p, pt: pt, c: c } : null;
  }
  /* what the shell needs to show the counter and to count on by itself while the app is closed */
  function copy(g) {
    var c = g.c, list = c.rows || c.levels;
    function all(k) { return list.map(function (l) { return l[k]; }); }
    return {
      p: g.p.id, part: g.pt.id, id: c.id, title: g.pt.name + ' · ' + c.name, rows: !!c.rows,
      names: all('name'), size: all('size'), done: all('done'),
      with: list.map(function (l) { return l.with ? 1 : 0; }),
      labels: c.rows ? all('label') : c.levels[0].labels.map(function (x) { return x || ''; }),
      clip: (c.clip && c.clip.imgId) || '',
    };
  }
  /* called after every save: tells the shell what is counted now. A finished counter isn't shown; taking a row back brings it back. */
  function push() {
    var S = App.S, g = find(S.pull);
    if (S.pull && !g) S.pull = null;       // the counter was deleted
    var show = g && !M.counterComplete(g.c) && !g.pt.done && g.p.status !== 'done';
    var o = { seq: S.pullSeq || 0, counter: show ? copy(g) : null, lock: !!S.settings.pullLock }, j = JSON.stringify(o);
    if (j === sent) return;
    sent = j;
    if (N.pull(o).allowed === false && S.pull) stop();     // notifications were turned off in the phone's settings
  }
  function stop() { App.S.pull = null; App.save(); redraw(); }

  /* counts the presses made in the pull-down screen. pullSeq is saved together with the counts, so none is counted twice. */
  function take() {
    var S = App.S, list = N.pullQueue().filter(function (x) { return x.seq > (S.pullSeq || 0); });
    if (!list.length) return;
    // an open sheet may be editing this counter: the presses wait until it's closed
    if (UI.sheetCount()) { clearTimeout(again); again = setTimeout(take, 700); return; }
    list.forEach(function (x) {
      var g = find(x);
      S.pullSeq = x.seq;
      if (x.key === 'off') { if (S.pull && S.pull.id === x.id) S.pull = null; return; }
      if (!g) return;
      if (x.key === 'up') { M.counterInc(g.c); App.worked(g.p); } else M.counterDec(g.c);
      g.p.updated = Date.now();
    });
    App.save();
    redraw();
  }
  /* show the new count where the screen has it, but not while something is being typed or the app is out of sight */
  function redraw() {
    var r = App.currentRoute(), a = document.activeElement;
    stale = false;
    if (!r || document.hidden || UI.sheetCount() || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) { stale = true; clearTimeout(again); again = setTimeout(function () { if (stale && !document.hidden) redraw(); }, 700); return; }
    if (App.redraw) App.redraw();
    else if (/^(home|projects|project|part)$/.test(r.name)) App.refresh();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !App.S) return;
    take();
    sent = null; push();                  // e.g. notifications were switched off or on meanwhile
    if (stale) redraw();
  });

  function pick(g) {
    N.pullAsk().then(function (r) {
      if (!r || !r.ok) { UI.toast('Allow notifications for Chartwise first', { label: 'Settings', run: N.pullSettings }); return; }
      App.S.pull = { p: g.p.id, part: g.pt.id, id: g.c.id };
      App.save();
      if (App.S.pull) UI.toast('Pull down from the top of your phone to count here');
      redraw();
    });
  }
  /* the button on each counter: pick it, or put it away again */
  function button(c, p, pt) {
    var on = App.S.pull && App.S.pull.id === c.id;
    return h('button.btn.small.pullbtn' + (on ? '.on' : ''), { 'aria-pressed': on ? 'true' : 'false', onclick: function () { if (on) stop(); else pick({ p: p, pt: pt, c: c }); } },
      on ? [icon('check'), 'Working on this'] : "I'm working on this");
  }
  /* the notification was tapped: go to its counter */
  function open() {
    var g = find(App.S.pull); if (!g) return;
    while (UI.sheetCount()) UI.closeTopSheet();
    var r = App.currentRoute();
    if (r.name !== 'part' || r.params.part !== g.pt.id) App.openPart(g.p, g.pt);
    requestAnimationFrame(function () {
      var el = document.querySelector('.view:not(.leave) [data-counter="' + g.c.id + '"]');
      if (el) el.scrollIntoView({ block: 'center' });
    });
  }
  /* a backup replaces everything: presses already counted stay counted, and nothing is shown until it's picked again */
  function restored(before) { App.S.pullSeq = Math.max(before || 0, App.S.pullSeq || 0); App.S.pull = null; }

  root.Pull = { push: push, take: take, button: button, open: open, restored: restored };
  root.Chartwise.pulled = take;
})(this);
