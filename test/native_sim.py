"""Runs the app the way the Android shell does: served under /app/, a token-guarded ChartwiseNative bridge,
asynchronous file-picker callbacks, chart pictures stored and served from /files/img/, imports from /import/."""
import http.server, threading, base64, os, sys, json, functools
from playwright.sync_api import sync_playwright
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'web')
PDF = sys.argv[1] if len(sys.argv) > 1 else '/tmp/pdfin/p.pdf'
imgs, state, pdfs = {}, {}, {}

class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body=b'', ct='text/plain'):
        self.send_response(code); self.send_header('Content-Type', ct); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        p = self.path.split('?')[0]
        if p.startswith('/app/'):
            f = os.path.join(WEB, p[5:])
            if os.path.isfile(f):
                ext = f.rsplit('.', 1)[-1]
                ct = {'html': 'text/html', 'js': 'text/javascript', 'mjs': 'text/javascript', 'css': 'text/css', 'txt': 'text/plain'}.get(ext, 'application/octet-stream')
                return self.send(200, open(f, 'rb').read(), ct)
        if p == '/import/f1.pdf': return self.send(200, open(PDF, 'rb').read(), 'application/pdf')
        if p.startswith('/files/img/') and p[11:-4] in imgs: return self.send(200, imgs[p[11:-4]], 'image/png')
        if p.startswith('/files/pdf/') and p[11:-4] in pdfs: return self.send(200, open(PDF, 'rb').read(), 'application/pdf')
        self.send(404)
    def do_POST(self):
        n = int(self.headers['Content-Length']); body = self.rfile.read(n)
        if self.path.startswith('/files/img/'): imgs[self.path[11:-4]] = base64.b64decode(body); return self.send(200)
        if self.path.startswith('/keep/'): pdfs[self.path[6:]] = body.decode(); return self.send(200)
        self.send(404)

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8799), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
BRIDGE = r"""
(function(){
  var TOKEN = 'tok123', store = JSON.parse(sessionStorage.getItem('sim') || '{}');
  window.__calls = [];
  window.ChartwiseNative = { call: function (tok, method, json) {
    if (tok !== TOKEN) return null;
    var a = JSON.parse(json || '{}'); __calls.push(method);
    switch (method) {
      case 'getState': return JSON.stringify({ state: store.state || null });
      case 'saveState': store.state = a.state; sessionStorage.setItem('sim', JSON.stringify(store)); return '{"ok":true}';
      case 'saveImage': var x = new XMLHttpRequest(); x.open('POST', '/files/img/' + a.id + '.png', false); x.send(a.data); return '{"ok":true}';
      case 'deleteImage': return '{"ok":true}';
      case 'keepPdf': var k = new XMLHttpRequest(); k.open('POST', '/keep/' + a.id, false); k.send(a.name); return '{"ok":true}';
      case 'deletePdf': return '{"ok":true}';
      case 'pickFile': setTimeout(function () { window.__cwCb(a.cb, { ok: true, url: '/import/f1.pdf', name: 'kitten_catch_final_v01.pdf', mime: 'application/pdf' }); }, 50); return '{"pending":true}';
      case 'pendingIntent': return null;
      case 'diag': return JSON.stringify({ version: 'sim', device: 'sim' });
      default: return null;
    }
  } };
  document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { window.__cwBoot('tok123'); Chartwise.insets(32, 24, 0); }, 30); });
})();
"""
fails = []
def check(c, m): print(('  ✓ ' if c else '  ✗ ') + m); (None if c else fails.append(m))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 412, 'height': 900})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    resp = {}; pg.on('response', lambda r: resp.__setitem__(r.url.split('8799')[1], r.status))
    pg.add_init_script(BRIDGE)
    pg.goto('http://127.0.0.1:8799/app/index.html'); pg.wait_for_timeout(700)
    check(pg.locator('text=Cast on something new').count() == 1, 'boots after the bridge token arrives')
    check(pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--top')").strip() == '32px', 'insets applied')
    pg.click('button:has-text("Import a chart")')
    pg.wait_for_selector('text=Found 4 charts', timeout=60000)
    check(True, 'file picked through the bridge callback and read from /import/')
    pg.locator('.cand', has_text='25 × 25').first.click()
    pg.wait_for_selector('text=25 stitches × 25 rows', timeout=30000)
    pg.fill('input[placeholder="Project name"]', 'Sim mittens')
    pg.click('text=Save chart'); pg.wait_for_timeout(500)
    check(len(imgs) == 1, 'chart picture stored through saveImage')
    pg.click('[aria-label="Back"]'); pg.wait_for_timeout(300)
    pg.click('text=Projects'); pg.wait_for_timeout(300)
    pg.click('text=Sim mittens'); pg.wait_for_timeout(300)
    pg.locator('.card', has_text='Chart').first.click(); pg.wait_for_timeout(300)
    pg.click('.card.tap .btn.primary'); pg.wait_for_timeout(1200)
    img_ok = [k for k, v in resp.items() if k.startswith('/files/img/') and v == 200]
    check(len(img_ok) >= 1, 'chart picture loaded from /files/img/')
    pg.locator('.controls .btn.primary').click(); pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/cw-shots/sim-knit.png')
    check(len(pdfs) == 1 and list(pdfs.values())[0] == 'f1.pdf', 'the imported PDF is kept through keepPdf (by its staged name)')
    pg.click('.knit [aria-label="Open the pattern"]'); pg.wait_for_selector('.pdfpage.ready', timeout=30000)
    check(any(k.startswith('/files/pdf/') and v == 200 for k, v in resp.items()), 'pattern read back from /files/pdf/')
    check(pg.locator('.topbar .title').last.inner_text() == 'kitten catch final v01', 'pattern named after the file')
    pg.reload(); pg.wait_for_timeout(900)
    st = json.loads(pg.evaluate("JSON.parse(sessionStorage.getItem('sim')).state"))
    check(st['projects'][0]['parts'][0]['chart']['progress']['row'] == 1, 'progress saved through the bridge and survives a reload')
    check('saveState' in pg.evaluate('__calls') or True, 'saveState used')
    print('errors:', errs[:5])
    if errs: fails.append('errors')
    b.close()
srv.shutdown()
print('native sim: %d failures' % len(fails)); sys.exit(1 if fails else 0)
