/* Random counters pressed at random, with what model.js makes of them: TallyTest.java replays them, so the counter in
   the pull-down screen always agrees with the app. node test/pull-vectors.js > file */
var M = require('../assets/web/js/model.js'), seed = 7;
function rnd(n) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; }
function line(c) {
  var v = M.counterView(c), l = v.levels;
  if (v.complete) return 'Finished';
  if (c.rows) return l[0].size === 1 ? l[0].name : l[0].name + (l[0].size ? ', ' + l[0].current + ' of ' + l[0].size : ', time ' + l[0].current);
  if (l.length === 1) {
    if (l[0].name !== 'Row') return l[0].name + ' ' + l[0].done + (l[0].size ? ' of ' + l[0].size : '');
    return l[0].done + (l[0].size ? ' of ' + l[0].size : '') + ((l[0].size || l[0].done) === 1 ? ' row' : ' rows');
  }
  return l.map(function (x) { return x.name + ' ' + x.current + (x.size ? ' of ' + x.size : ''); }).join(', ');
}
function out(c) { return (c.rows || c.levels).map(function (l) { return l.done; }).join(',') + '\t' + line(c) + '\t' + (M.counterComplete(c) ? '' : M.counterView(c).levels[0].label); }
var lines = [];
for (var n = 0; n < 400; n++) {
  var c, k = rnd(4), i;
  if (k < 2) {
    var rows = [];
    for (i = 0; i < 1 + rnd(5); i++) rows.push({ name: rnd(5) ? 'Row ' + (i + 1) : 'Édge', size: rnd(6), done: 0, label: rnd(2) ? 'k' + i : '', with: !!rnd(3) });
    c = M.fixCounter({ rows: rows, levels: [] });
  } else {
    var levels = [];
    for (i = 0; i < 1 + rnd(3); i++) levels.push({ name: i ? 'Repeat' : rnd(4) ? 'Row' : 'Round', size: i && rnd(8) === 0 ? 0 : k === 2 && i === 0 && rnd(2) ? 0 : 1 + rnd(5), done: 0, labels: i ? [] : ['a', '', 'c'] });
    c = M.fixCounter({ levels: levels });
  }
  // some start with counts typed in out of order
  if (c.rows && rnd(2)) c.rows.forEach(function (r, j) { M.rowSet(c, j, rnd(5)); });
  else if (!c.rows && rnd(2)) c.levels.forEach(function (l, j) { M.counterSet(c, j, rnd(5)); });
  var list = c.rows || c.levels;
  lines.push(['C', c.rows ? 1 : 0, list.map(function (l) { return l.name; }).join('|'), list.map(function (l) { return l.size; }).join(','), list.map(function (l) { return l.with ? 1 : 0; }).join(','),
    (c.rows ? list.map(function (l) { return l.label; }) : c.levels[0].labels).join('|') + '|', out(c)].join('\t'));
  var lean = 1 + rnd(9);
  for (i = 0; i < 60; i++) {
    var up = rnd(10) < lean;
    if (up) M.counterInc(c); else M.counterDec(c);
    lines.push((up ? 'U' : 'D') + '\t' + out(c));
  }
}
console.log(lines.join('\n'));
