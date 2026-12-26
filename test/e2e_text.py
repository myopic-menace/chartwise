"""Selecting and copying words, and following links, in the pattern reader. Needs tools/preview.py running and
the PDFs drawn by tools/make-text-pattern.py: python3 test/e2e_text.py <folder with text.pdf and web.pdf> [shots folder] [words|links|turned]
Each part stands alone, so the three can run side by side; without a name all three run."""
import sys, os, json
from playwright.sync_api import sync_playwright
DIR = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; PART = sys.argv[3] if len(sys.argv) > 3 else None
fails = []
def check(c, m): print(('  ✓ ' if c else '  ✗ ') + m); (None if c else fails.append(m))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 412, 'height': 900}, device_scale_factor=2, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); cdp = ctx.new_cdp_session(pg)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None)
    pg.route('**/fix/*', lambda r: r.fulfill(path=os.path.join(DIR, r.request.url.split('/')[-1])))
    pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_timeout(600)
    pg.evaluate("""() => { window.__copied = []; Native.copyText = t => { __copied.push(t); return Promise.resolve(true); }; window.__opened = []; Native.openUrl = u => __opened.push(u); }""")
    wait = pg.wait_for_timeout
    def shot(n): OUT and pg.screenshot(path=f'{OUT}/{n}.png')
    def touch(kind, pts): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
    def open_pdf(name, n):
        pg.evaluate("""([f, id]) => { while (App.back()) ; const p = Model.newProject(id); const pt = Model.newPart('Leg'); pt.counters.push(Model.newCounter('simple')); p.parts.push(pt); App.S.projects.push(p);
          App.attachPdf(p, { url: '/fix/' + f, name: f }, 0); App.openPattern(p, pt); }""", [name, n])
        pg.wait_for_selector('.view:not(.leave) .pdfpage.ready', timeout=30000); wait(900)
    def spot(page, word, k=0, side=.5):   # the middle of a word on the screen, scrolled into view
        pg.evaluate("""([n, w, k]) => { const P = __pattern.pages()[n - 1], i = P.words.map((x, i) => x.s.includes(w) ? i : -1).filter(i => i >= 0)[k], s = document.querySelector('.view:not(.leave) .pdfscroll'); window.__w = P.words[i];
          const r = P.el.getBoundingClientRect(), R = s.getBoundingClientRect(), y = r.top + (__w.y0 + __w.y1) / 2 * r.height; if (y < R.top + 130 || y > R.bottom - 130) s.scrollTop += y - R.top - R.height / 2; }""", [page, word, k]); wait(300)
        return pg.evaluate("""([n, side]) => { const P = __pattern.pages()[n - 1], r = P.el.getBoundingClientRect(), t = ((App.S.projects[App.S.projects.length - 1].pdfs[0].rots || {})[n] || 0); let u = __w.x0 + (__w.x1 - __w.x0) * side, v = (__w.y0 + __w.y1) / 2;
          if (t === 270) [u, v] = [v, 1 - u]; else if (t === 180) [u, v] = [1 - u, 1 - v]; else if (t === 90) [u, v] = [1 - v, u]; return [r.left + u * r.width, r.top + v * r.height]; }""", [page, side])
    def hold(pt, then=(), ms=650):
        touch('touchStart', [pt]); wait(ms)
        for q in then: touch('touchMove', [q]); wait(30)
        touch('touchEnd', []); wait(250)
    def tap(pt): touch('touchStart', [pt]); touch('touchEnd', []); wait(500)
    def grip(which, to, steps=8, up=True, aim=True):
        g = pg.locator('.pgrip.' + which).bounding_box(); x, y = g['x'] + 22, g['y'] + 14; touch('touchStart', [(x, y)])
        if aim: to = (to[0] + x - g['x'] - (34 if which == 'from' else 10), to[1] + 14 + 3)   # the finger stays under the word it means
        for k in range(1, steps + 1): touch('touchMove', [(x + (to[0] - x) * k / steps, y + (to[1] - y) * k / steps)]); wait(25)
        if up: touch('touchEnd', []); wait(250)
    picked = lambda: pg.evaluate('__pattern.picked()')
    copied = lambda: pg.evaluate('__copied[__copied.length - 1]')
    bar = lambda t: (pg.click(f'.pickbar.on >> text={t}'), wait(250))
    toast = lambda: pg.evaluate("(document.querySelector('.toast') || {}).textContent")
    top = lambda: pg.evaluate("document.querySelector('.view:not(.leave) .pdfscroll').scrollTop")

    if PART in (None, 'words'):
        open_pdf('text.pdf', 'One'); shot('t0-hint')
        check('Hold on a word' in pg.locator('.pdfstage .hint').inner_text(), 'the first time, one line says how it works')
        pg.click('text=Got it'); wait(100)
        # words
        hold(spot(1, 'ribbing')); check(picked() == 'ribbing', f'holding a word selects it: {picked()}'); shot('t1-word')
        check(pg.locator('.pickbar.on').count() == 1, 'Copy shows')
        grip('to', spot(1, 'measures')); check(picked() == 'ribbing until the cuff measures', f'the end handle stretches it: {picked()}'); 
        grip('from', spot(1, 'careful')); check(picked() == 'careful not to twist. Work the ribbing until the cuff measures', f'the start handle goes up over a line, and wrapped lines run on: {picked()}'); shot('t2-stretch')
        q = spot(1, 'purl'); grip('from', q); check(picked() == 'measures two inches from the edge.\nRow 1: k2, p2 to the end of the round, slip marker and turn the work around once\nRow 2: purl', f'handles can cross, rows keep their own lines: {picked()!r}')
        bar('Copy'); check(copied().endswith('Row 2: purl') and picked() is None and toast() == 'Copied', 'Copy copies and puts the selection away')
        a, z = spot(1, 'Work'), spot(1, 'until'); hold(a, [(a[0] + 20, a[1]), z]); check(picked() == 'Work the ribbing until', f'keep holding and slide: {picked()}')
        pg.evaluate('Chartwise.back()'); wait(200); check(picked() is None and pg.locator('.view:not(.leave) .pattern').count() + pg.locator('.pattern:not(.leave)').count() > 0, 'back puts the selection away first')
        hold(spot(1, 'LEFT', 1)); grip('to', spot(1, 'four')); check(picked() == 'LEFT three four', f'columns stay apart: {picked()}')
        tap(spot(1, 'purl')); check(picked() is None, 'a tap elsewhere puts it away')
        # scrolling is still scrolling
        s0 = top(); x, y = 200, 600; touch('touchStart', [(x, y)])
        for k in range(10): y -= 25; touch('touchMove', [(x, y)]); wait(16)
        wait(700); touch('touchEnd', []); wait(500); check(top() > s0 + 100 and picked() is None, 'dragging the page scrolls and selects nothing')
    if PART in (None, 'links'):
        open_pdf('text.pdf', 'Links'); pg.locator('text=Got it').click() if pg.locator('text=Got it').count() else None
        # links
        tap(spot(1, 'thumb')); check('youtube.com/watch?v=THUMB123&t=42' in pg.locator('.sheet').inner_text(), 'tapping a link in the text shows its address'); shot('t3-link')
        pg.click('.sheet >> text=Copy link'); wait(400); check(copied() == 'https://www.youtube.com/watch?v=THUMB123&t=42' and toast() == 'Link copied', 'Copy link')
        x, y = spot(1, 'youtu.be/dQw'); tap((x, y + 7)); pg.click('.sheet:not(.closing) >> .menu-item >> nth=0'); wait(400); check(pg.evaluate('__opened') == ['https://youtu.be/dQw4w9WgXcQ'], 'Open, for an address only written as text, tapped a little beside it')
        tap(spot(1, 'videos/make')); check('example-knits.com/videos/make-one-right?part=2' in pg.locator('.sheet').inner_text(), 'an address that runs over the line is whole'); pg.evaluate('Chartwise.back()'); wait(400)
        tap(spot(1, 'help@')); pg.click('.sheet:not(.closing) >> text=Copy address'); wait(400); check(copied() == 'help@example-knits.com', 'mail addresses copy too')
        hold(spot(1, 'ravelry')); check(pg.locator('.pickbar button').count() == 3, 'a selected address also offers the link'); shot('t4-pick-link'); bar('Link'); pg.click('.sheet:not(.closing) >> text=Copy link'); wait(400); check(copied() == 'https://ravelry.com/designers/some-one', 'and it copies')
        tap(spot(1, 'purl')); wait(300); check(pg.locator('.sheet:not(.closing)').count() == 0, 'an ordinary word does nothing on a tap')
        # double tap on a link zooms and opens nothing; selection survives zoom
        q = spot(1, 'youtu.be/dQw'); wait(400); touch('touchStart', [q]); touch('touchEnd', []); wait(90); touch('touchStart', [q]); touch('touchEnd', []); wait(900)
        check(pg.evaluate('__pattern.zoom()') > 2 and pg.locator('.sheet:not(.closing)').count() == 0, 'a double tap on a link zooms instead')
        wait(500); hold(spot(1, 'https://youtu')); check(picked() == 'https://youtu.be/dQw4w9WgXcQ.', f'selecting while zoomed in: {picked()}'); shot('t5-zoomed')
        pg.evaluate('__pattern.setZoom(1, 100, 300)'); wait(900); check(picked() is not None and pg.locator('.pickbar.on').count() == 1, 'the selection stays through zooming')
        A, B = (150, 450), (250, 450); touch('touchStart', [A, B]); [(touch('touchMove', [(150 - k * 6, 450), (250 + k * 6, 450)]), wait(20)) for k in range(1, 9)]; wait(600); touch('touchEnd', []); wait(700)
        check(pg.evaluate('__pattern.zoom()') > 1.5 and picked() == 'https://youtu.be/dQw4w9WgXcQ.', 'pinching zooms and leaves the selection alone')
        pg.evaluate('__pattern.setZoom(1, 100, 300)'); wait(700)
        # mark up and clip
        pg.click('.ptools >> text=Mark up'); wait(200); check(picked() is None, 'Mark up puts the selection away')
        hold(spot(1, 'Harbor')); mk = pg.evaluate("App.S.projects.map(p => p.pdfs.map(d => d.marks)).pop()"); check(picked() is None and len(mk[0].get('1', [])) == 1, 'marking still marks and never selects')
        pg.click('.ptools >> text=Done'); pg.click('.ptools >> text=Clip a piece'); wait(150)
        a = spot(1, 'thumb'); hold(a, [(a[0] + 40, a[1] + 40), (a[0] + 150, a[1] + 120)]); wait(1500); check('Use this clipping for' in pg.locator('.sheet').last.inner_text(), 'clipping over a link clips'); pg.evaluate('Chartwise.back()'); wait(400); pg.click('.ptools >> text=Cancel'); wait(100)
    if PART in (None, 'turned'):
        open_pdf('text.pdf', 'Turned'); pg.locator('text=Got it').click() if pg.locator('text=Got it').count() else None
        # contents line jumps; turned pages; scan
        tap(spot(1, 'chart')); wait(1200); check('4 / 4' == pg.locator('.pagechip').last.inner_text(), 'a link inside the PDF goes to its page')
        hold(spot(4, 'Sideways')); grip('to', spot(4, 'one'), aim=False); check(picked() == 'Sideways up one', f'words printed sideways: {picked()}'); shot('t6-sideways'); pg.evaluate('Chartwise.back()')
        for turn in (270, 180, 90, 0):
            pg.click('[aria-label="Turn this page"]'); wait(1300)
            hold(spot(4, 'down')); grip('to', spot(4, 'four')); got = picked(); turn == 270 and shot('t7-turned')
            tapped = None; pg.evaluate('Chartwise.back()'); wait(100); tap(spot(4, 'SIDE')); tapped = pg.locator('.sheet:not(.closing)').count(); pg.evaluate('Chartwise.back()'); wait(400)
            check(got == 'down three four' and tapped == 1, f'page turned to {turn}: select and tap still land ({got}, {tapped})')
        pg.evaluate("document.querySelector('.view:not(.leave) .pdfscroll').scrollTop = __pattern.pages()[1].el.offsetTop - 8"); wait(1200)
        hold(spot(2, 'file')); check(picked() == 'file', 'a page the PDF turns by itself'); pg.evaluate('Chartwise.back()')
        pg.evaluate("document.querySelector('.view:not(.leave) .pdfscroll').scrollTop = __pattern.pages()[2].el.offsetTop - 8"); wait(1200)
        hold((200, 450)); check('is a picture' in (toast() or ''), f'a scan says so: {toast()}'); shot('t8-scan')
        # dragging a handle to the edge carries the page along
        pg.evaluate("document.querySelector('.view:not(.leave) .pdfscroll').scrollTop = 0; __pattern.setZoom(2.4, 0, 0)"); wait(900)
        hold(spot(1, 'Cast')); s0 = top(); sb = pg.locator('.pdfscroll').last.bounding_box(); grip('to', (200, sb['y'] + sb['height'] - 6), up=False); wait(900); touch('touchEnd', []); wait(200)
        check(top() > s0 + 100 and len(picked()) > 200, f'the page follows a handle at the edge ({top() - s0:.0f})')
        bar('Whole page'); bar('Copy'); check(copied().startswith('Harbor Mittens\n') and copied().endswith('RIGHT five six'), 'Whole page')
        # a PDF printed by a browser
        open_pdf('web.pdf', 'Two'); tap(spot(1, 'made')); check('vimeo.com/123456789' in pg.locator('.sheet').inner_text(), 'browser-made PDF: link'); pg.evaluate('Chartwise.back()'); wait(400)
        hold(spot(1, 'efficient')); grip('to', spot(1, 'difficult')); check(picked() == 'efficient knitter will find the first fifty stitches difficult:', f'and words with joined letters: {picked()}'); shot('t9-web')
        pg.click(".view:not(.leave) [aria-label=\"Back\"]"); wait(600)
    check(pg.evaluate("App.S.settings.readHint") is True and not errs, f'hint remembered, nothing logged {errs[:4]}')
    b.close()
print('text and links: %d failures' % len(fails)); sys.exit(1 if fails else 0)
