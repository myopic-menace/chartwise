"""The counter in the pull-down screen, page side: picking it, what the shell is told, and presses made while the page
was closed, busy or cut off half way. The shell is simulated; Tally.java has its own test. Needs nothing but Playwright."""
import http.server, threading, functools, json, os
from playwright.sync_api import sync_playwright
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'web')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=WEB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/index.html'
# the shell's side, kept across page loads: saved state, last counter it was given, queue of presses
BRIDGE = r"""
(function(){
  var K = 'shell', T = 'tok';
  function get() { return JSON.parse(localStorage.getItem(K) || '{"queue":[],"allowed":true,"sets":0}'); }
  function put(o) { localStorage.setItem(K, JSON.stringify(o)); }
  window.shell = { get: get, put: put, press: function (key, seq, id) { var o = get(), c = o.counter; o.queue.push({ seq: seq, key: key, p: c.p, part: c.part, id: id || c.id }); put(o); } };
  window.ChartwiseNative = { call: function (tok, m, j) {
    var a = JSON.parse(j || '{}'), o = get();
    if (m === 'getState') return JSON.stringify({ state: o.state || null });
    if (m === 'saveState') { if (o.full) return '{"ok":false,"error":"disk full"}'; o.state = a.state; put(o); return '{"ok":true}'; }
    if (m === 'pull') { o.queue = o.queue.filter(function (x) { return x.seq > a.seq; }); o.counter = a.counter; o.lock = a.lock; o.sets++; put(o); return JSON.stringify({ allowed: o.allowed }); }
    if (m === 'pullQueue') return JSON.stringify({ presses: o.queue });
    if (m === 'pullAsk') { setTimeout(function () { __cwCb(a.cb, { ok: o.allowed }); }, 20); return '{"pending":true}'; }
    if (m === 'pendingIntent') return o.intent || null;
    if (m === 'diag') return '{"version":"sim","device":"sim"}';
    return null;
  } };
  document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { __cwBoot(T); }, 10); });
})();
"""
# saved by 1.3.1: a plain counter with a clipping and a repeat counter
OLD = {'v': 1, 'settings': {'units': 'in'}, 'last': {'p': 'proj1', 'part': 'part1'}, 'projects': [{'id': 'proj1', 'name': 'Mittens', 'status': 'planned', 'created': 1, 'parts': [
    {'id': 'part1', 'name': 'Cuff', 'counters': [
        {'id': 'c1', 'name': 'Ribbing', 'levels': [{'name': 'Row', 'size': 12, 'done': 4, 'labels': []}], 'history': [], 'clip': {'imgId': 'clip12', 'w': 10, 'h': 4}},
        {'id': 'c2', 'name': 'Cable', 'levels': [{'name': 'Row', 'size': 4, 'done': 3, 'labels': ['', 'k2', None]}, {'name': 'Repeat', 'size': 2, 'done': 1, 'labels': []}], 'history': []}]}]}]}
fails = []
def check(c, m): print(('  ✓ ' if c else '  ✗ ') + m); (None if c else fails.append(m))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM')); pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script(BRIDGE)
    shell = lambda: pg.evaluate('shell.get()')
    cs = lambda: pg.evaluate('App.S.projects[0].parts[0].counters.map(c => (c.rows || c.levels).map(l => l.done))')
    def load(): pg.goto(URL); pg.wait_for_timeout(350)
    def part(): pg.evaluate("App.go('part', {p: 'proj1', part: 'part1'})"); pg.wait_for_timeout(350)
    live = '.view:not(.leave) '
    pg.goto(URL); pg.evaluate('s => { localStorage.clear(); var o = shell.get(); o.state = JSON.stringify(s); shell.put(o); }', OLD)
    load(); part()
    check(cs() == [[4], [3, 1]] and shell()['counter'] is None, 'counts saved by 1.3.1 are kept, and nothing shows until a counter is picked')
    btn = pg.locator(live + '.pullbtn'); check(btn.count() == 2, 'every counter has the button')
    btn.nth(0).click(); pg.wait_for_timeout(300); s = shell()['counter']
    check(s and s['id'] == 'c1' and s['done'] == [4] and s['clip'] == 'clip12' and s['title'] == 'Cuff · Ribbing', 'picking one hands it over, with its clipping')
    check(btn.nth(0).inner_text() == 'Working on this' and btn.nth(1).inner_text() != 'Working on this', 'the picked counter is marked')
    pg.wait_for_timeout(2600); pg.screenshot(path='/tmp/pull-card.png')
    pg.locator(live + '.counter').nth(0).locator('.plus').click(); pg.wait_for_timeout(500)
    check(shell()['counter']['done'] == [5], 'a row counted in the app shows there too')
    pg.evaluate("shell.press('up', 100); Chartwise.pulled()"); pg.wait_for_timeout(200)
    check(cs()[0] == [6] and shell()['queue'] == [] and shell()['counter']['done'] == [6], 'a press is counted while the app is open')
    check('6' in pg.locator(live + '.counter').nth(0).locator('.big').inner_text(), 'and the screen shows it')
    pg.evaluate("Chartwise.pulled()"); check(cs()[0] == [6], 'asking again counts nothing twice')

    pg.evaluate("shell.press('up', 101); shell.press('up', 102); shell.press('down', 103); shell.press('up', 104)")
    load(); check(cs()[0] == [8] and shell()['queue'] == [], 'presses made while the app was closed are counted when it opens')
    check(pg.evaluate('App.S.projects[0].status') == 'active', 'and count as knitting')
    pg.evaluate("(function () { var o = shell.get(); o.queue.push({ seq: 103, key: 'up', p: 'proj1', part: 'part1', id: 'c1' }, { seq: 104, key: 'up', p: 'proj1', part: 'part1', id: 'c1' }); shell.put(o); })()")
    load(); check(cs()[0] == [8], 'cut off between saving and clearing the queue: nothing counts twice')
    pg.evaluate("(function () { shell.press('up', 105); var o = shell.get(); o.full = true; shell.put(o); Chartwise.pulled(); o = shell.get(); o.full = false; shell.put(o); })()")
    check(len(shell()['queue']) == 1, 'a save that fails leaves the press waiting')
    load(); check(cs()[0] == [9], 'and it counts once after that')
    part()
    pg.evaluate("Counters.edit(App.S.projects[0].parts[0].counters[0], App.S.projects[0], App.refresh); shell.press('up', 106); Chartwise.pulled()"); pg.wait_for_timeout(400)
    check(cs()[0] == [9], 'a press waits while the counter is being edited')
    pg.click('.sheet >> text=Save'); pg.wait_for_timeout(1300); check(cs()[0] == [10], 'and counts once the editor is closed')
    pg.evaluate("shell.press('up', 107); shell.press('up', 108); Chartwise.pulled()"); pg.wait_for_timeout(300)
    check(cs()[0] == [12] and shell()['counter'] is None, 'finished: it goes away')
    pg.locator(live + '.counter').nth(0).locator('[aria-label="Minus one row"]').click(); pg.wait_for_timeout(500)
    check((shell()['counter'] or {}).get('done') == [11], 'a row taken back brings it back')
    pg.locator(live + '.counter').nth(1).locator('.pullbtn').click(); pg.wait_for_timeout(300); s = shell()['counter']
    check(s['id'] == 'c2' and s['labels'] == ['', 'k2', ''] and pg.locator('.pullbtn.on').count() == 1, 'picking another counter swaps it')
    pg.evaluate("shell.press('up', 109, 'c1'); shell.press('up', 110); Chartwise.pulled()"); pg.wait_for_timeout(300)
    check(cs()[0] == [12] and cs()[1] == [0, 2] and shell()['counter'] is None, 'a press belongs to the counter it was made on')
    pg.evaluate("App.S.projects[0].parts[0].counters[1].levels[1].done = 0; App.save(); shell.press('off', 111); Chartwise.pulled()"); pg.wait_for_timeout(300)
    check(shell()['counter'] is None and pg.locator('.pullbtn.on').count() == 0, 'putting it away there takes the mark off here')
    pg.locator(live + '.counter').nth(1).locator('.pullbtn').click(); pg.wait_for_timeout(300)
    pg.locator('.pullbtn.on').click(); pg.wait_for_timeout(300); check(shell()['counter'] is None, 'and the same button stops it')
    pg.locator(live + '.counter').nth(1).locator('.pullbtn').click(); pg.wait_for_timeout(300)
    pg.evaluate("App.tab('home'); Chartwise.afterIntent({open: true})"); pg.wait_for_timeout(500)
    check(pg.evaluate("(function () { var r = document.querySelector('.view:not(.leave) [data-counter=\"c2\"]').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 100 })()"), 'tapping it opens the app at that counter')
    pg.evaluate("(function () { var o = shell.get(); o.intent = '{\"open\":true}'; shell.put(o); })()"); load(); pg.wait_for_timeout(300)
    check(pg.locator(live + '[data-counter="c2"]').count() == 1, 'also when the app was closed')
    pg.evaluate("(function () { var o = shell.get(); o.allowed = false; o.intent = null; shell.put(o); })()"); load()
    check(pg.evaluate('App.S.pull') is None, 'notifications switched off in the phone: the mark goes too')
    part(); pg.locator(live + '.pullbtn').first.click(); pg.wait_for_timeout(300)
    check(pg.evaluate('App.S.pull') is None and pg.locator('.toast >> text=Allow notifications').count() == 1, 'not allowed: it says so instead of pretending')
    pg.evaluate("(function () { var o = shell.get(); o.allowed = true; shell.put(o); })()"); pg.locator(live + '.pullbtn').first.click(); pg.wait_for_timeout(300)
    pg.evaluate("App.S.projects[0].parts[0].counters = []; App.save()"); check(shell()['counter'] is None and pg.evaluate('App.S.pull') is None, 'a deleted counter goes away')
    pg.evaluate("App.tab('settings')"); pg.wait_for_timeout(300); pg.locator('.toggle', has_text='lock screen').locator('.switch').click(timeout=3000); pg.wait_for_timeout(200)
    check(shell()['lock'] is True, 'the lock screen choice is passed on')
    check(not errs, 'no page errors ' + str(errs))
    b.close()
print('FAILED: ' + str(fails) if fails else 'pull: all passed'); raise SystemExit(1 if fails else 0)
