"""1.1 additions: typing a count, duplicate part, row notes, volume keys, text size, scroll memory,
sheet dismissal, finished-everything home, colour merge surviving a nudge, import 'Done'. Needs tools/preview.py."""
import sys, json
from playwright.sync_api import sync_playwright
PDF = '/tmp/pdfin/p.pdf'; PNG = '/root/cw/fixtures/img-004.png'; OUT = '/tmp/cw-shots'
fails = []
def check(c, m): print(('  ✓ ' if c else '  ✗ ') + m); (None if c else fails.append(m))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    state = lambda: json.loads(pg.evaluate("(App.save(), localStorage.getItem('cw.state'))"))
    pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_timeout(700)
    check(pg.evaluate("document.getElementById('sky').classList.contains('ready')"), 'sky painted after first screen')

    # project with a counters-only part
    pg.click('button:has-text("Start a project")'); pg.wait_for_timeout(350)
    pg.fill('.sheet input', 'Sweater'); pg.click('.sheet >> text=Create'); pg.wait_for_timeout(450)
    pg.click('text=Add a part'); pg.wait_for_timeout(350)
    pg.click('.sheet .chip:has-text("Sleeve")'); pg.click('text=Counters only'); pg.wait_for_timeout(500)
    check(pg.locator('.topbar .title').inner_text() == 'Sleeve', 'part created')
    # type the count straight in
    pg.click('.counter .big'); pg.wait_for_timeout(350)
    pg.fill('.sheet input', '37'); pg.click('.sheet .btn.primary'); pg.wait_for_timeout(400)
    check(pg.locator('.counter .big').inner_text().strip() == '37', 'tap the number to type a count')
    # volume keys drive the counter
    pg.evaluate("Chartwise.key('up'); Chartwise.key('up'); Chartwise.key('down')"); pg.wait_for_timeout(200)
    check(pg.locator('.counter .big').inner_text().strip() == '38', 'volume keys: up, up, down → 38')
    # target + completion sparkle
    pg.click('[aria-label="Counter options"]'); pg.wait_for_timeout(300); pg.click('text=Edit counter'); pg.wait_for_timeout(350)
    pg.locator('.sheet input[type=number]').first.fill('40'); pg.click('.sheet >> text=Save'); pg.wait_for_timeout(400)
    pg.click('text=+1 row'); pg.click('text=+1 row'); pg.wait_for_timeout(120)
    check(pg.locator('.spark').count() > 0, 'finishing a counter sets off the stars')
    pg.screenshot(path=f'{OUT}/30-counter-done.png')
    check('All 40 rows done' in pg.locator('.counter').inner_text(), 'counter complete')
    # measurement → counter
    pg.click('text=Add a measurement'); pg.wait_for_timeout(150)
    pg.fill('input[placeholder="What (e.g. torso length)"]', 'Sleeve length'); pg.fill('input[placeholder="16"]', '18'); pg.wait_for_timeout(150)
    check('Add your gauge' in pg.locator('.view').inner_text(), 'no gauge yet → says where to add it')
    pg.evaluate("App.S.projects[0].info.gauge = {sts:'20', rows:'28', per:'4'}; App.refresh()"); pg.wait_for_timeout(300)
    pg.click('text=Count these rows'); pg.wait_for_timeout(500)
    check('Sleeve length' in pg.locator('.counter').nth(1).inner_text() and '/ 126' in pg.locator('.counter').nth(1).inner_text(), '18 in at 28 rows/4 in → counter of 126 rows')
    # duplicate the part
    pg.wait_for_timeout(2600)
    pg.click('[aria-label="More"]'); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/31-part-menu.png')
    pg.click('text=Duplicate part'); pg.wait_for_timeout(500)
    st = state(); parts = st['projects'][0]['parts']
    check([x['name'] for x in parts] == ['Sleeve', 'Sleeve 2'] and parts[1]['counters'][0]['levels'][0]['done'] == 0 and parts[1]['counters'][0]['levels'][0]['size'] == 40, 'duplicate part: Sleeve 2 with counters reset, targets kept')
    # sheet: drag the handle down to dismiss
    pg.click('[aria-label="More"]'); pg.wait_for_timeout(350)
    g = pg.locator('.sheet .grab').bounding_box()
    pg.mouse.move(g['x'] + g['width'] / 2, g['y'] + 10); pg.mouse.down(); pg.mouse.move(g['x'] + g['width'] / 2, g['y'] + 160, steps=6); pg.mouse.up(); pg.wait_for_timeout(450)
    check(pg.locator('.sheet').count() == 0, 'drag the handle down to close a sheet')
    # status → home when everything is finished
    pg.click('.chip:has-text("Finished")'); pg.wait_for_timeout(300)
    pg.click('[aria-label="Back"]'); pg.wait_for_timeout(350)
    check(pg.locator('h1.hero').inner_text() == 'Everything is off the needles', 'home when every project is finished')
    pg.screenshot(path=f'{OUT}/32-home-finished.png')

    # settings: text size
    pg.click('.nav >> text=Settings'); pg.wait_for_timeout(500)
    before = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.toggle')).fontSize)")
    pg.click('.seg >> text=Largest'); pg.wait_for_timeout(200)
    after = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.card .sub')).fontSize)")
    check(abs(after - 15 * 1.25) < 0.1, f'text size setting scales text ({after}px)')
    pg.screenshot(path=f'{OUT}/33-settings-large.png', full_page=False)
    pg.click('.seg >> text=Normal'); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/34-settings.png')
    pg.click('.toggle:has-text("Volume buttons")'); pg.wait_for_timeout(100)
    check(state()['settings']['volumeKeys'] is True, 'volume-button setting saved')

    # import a picture into a new project, merge two colours, nudge, colours survive
    with pg.expect_file_chooser() as fc: pg.click('.nav .fab'); pg.wait_for_timeout(300); pg.click('text=Import a chart')
    fc.value.set_files(PNG)
    pg.wait_for_selector('text=40 stitches × 30 rows', timeout=30000); pg.wait_for_timeout(300)
    pg.locator('.palrow .input').nth(0).fill('Cream'); pg.locator('.palrow .input').nth(1).fill('Storm')
    n0 = pg.locator('.palrow').count()
    pg.click('[aria-label="Move top edge out"]'); pg.wait_for_selector('text=40 stitches × 31 rows')
    names = [pg.locator('.palrow .input').nth(i).input_value() for i in range(pg.locator('.palrow').count())]
    check(names[:2] == ['Cream', 'Storm'] and len(names) == n0, 'renamed colours survive an edge nudge: ' + str(names))
    pg.click('[aria-label="Move top edge in"]'); pg.wait_for_selector('text=40 stitches × 30 rows')
    box = pg.locator('.savebar').bounding_box()
    check(box and box['y'] + box['height'] <= 900, 'save button stays on screen while the page is at the top')
    pg.screenshot(path=f'{OUT}/35-review-savebar.png')
    pg.fill('input[placeholder="Project name"]', 'Mittens'); pg.click('.savebar >> text=Save chart'); pg.wait_for_timeout(900)
    check(pg.locator('.knit').count() == 1 and pg.locator('.hint').count() == 1, 'opens the chart with first-time tips')
    pg.screenshot(path=f'{OUT}/36-knit-hint.png')
    pg.click('.hint >> text=Got it'); pg.wait_for_timeout(200)
    # row note on row 3: hold the row
    vp = pg.evaluate("window.__knit.vp()"); g = pg.evaluate("window.__knit.g"); sb = pg.locator('.stage').bounding_box()
    def cell(col, row): return (sb['x'] + vp['tx'] + (g['x0'] + (col + .5) * g['cw']) * vp['s'], sb['y'] + vp['ty'] + (g['y0'] + (g['rows'] - 1 - row + .5) * g['ch']) * vp['s'])
    x, y = cell(36, 2); pg.mouse.move(x, y); pg.mouse.down(); pg.wait_for_timeout(700); pg.mouse.up(); pg.wait_for_timeout(350)
    check(pg.locator('.sheet h3').inner_text() == 'Row 3', 'holding a row opens its menu')
    pg.click('text=Add a note to this row'); pg.wait_for_timeout(450)
    pg.fill('.sheet input', 'Thumb stitches on waste yarn'); pg.click('.sheet >> text=Save'); pg.wait_for_timeout(350)
    btn = pg.locator('.controls .btn.primary'); btn.click(); btn.click(); pg.wait_for_timeout(500)
    check(pg.locator('.rownote').is_visible() and 'waste yarn' in pg.locator('.rownote').inner_text(), 'the note appears on reaching row 3')
    pg.screenshot(path=f'{OUT}/37-knit-note.png')
    # instant stitch tap, volume keys on the chart
    vp = pg.evaluate("window.__knit.vp()")
    x, y = cell(36, 2); pg.mouse.click(x, y); pg.wait_for_timeout(60)
    stv = pg.locator('.stat .v').nth(1).inner_text().replace('\n', '')
    check(not stv.startswith('0 '), 'a tap in the glowing row registers at once: ' + stv)
    pg.evaluate("Chartwise.key('up')"); pg.wait_for_timeout(300)
    check(pg.locator('.stat .v').first.inner_text().replace('\n', '') == '4 / 30', 'volume up finishes the row')
    # leave and come back: same zoom, centred on the row
    s1 = pg.evaluate("window.__knit.vp().s")
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(400)
    print('   after back:', pg.locator('.view').first.inner_text()[:120].replace('\n', ' | '), errs)
    check('Continue' in pg.locator('.card.tap').first.inner_text(), 'part card offers Continue')
    pg.click('.card.tap .btn.primary'); pg.wait_for_timeout(700)
    check(abs(pg.evaluate("window.__knit.vp().s") - s1) < 1e-6, 'chart reopens at the same zoom')
    # finish the whole chart → stars
    pg.evaluate("for (var i = 0; i < 40; i++) Chartwise.key('up')"); pg.wait_for_timeout(150)
    check(pg.locator('.spark').count() > 0 and 'Every row is knit' in pg.locator('.runs').inner_text(), 'finishing the chart celebrates')
    pg.screenshot(path=f'{OUT}/38-knit-done.png')
    pg.wait_for_timeout(1200)

    # multi-chart import: Done button goes to the project
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(300); pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(300)
    while pg.evaluate('Chartwise.back()'): pg.wait_for_timeout(250)
    pg.wait_for_timeout(300)
    with pg.expect_file_chooser() as fc: pg.click('.nav .fab'); pg.wait_for_timeout(300); pg.click('text=Import a chart')
    fc.value.set_files(PDF)
    pg.wait_for_selector('text=Found 4 charts', timeout=60000); pg.wait_for_timeout(400)
    pg.screenshot(path=f'{OUT}/39-found.png')
    pg.locator('.cand', has_text='25 × 25').first.click(); pg.wait_for_selector('text=25 stitches × 25 rows', timeout=30000)
    pg.fill('input[placeholder="Project name"]', 'Kitten Catch'); pg.click('.savebar >> text=Save chart'); pg.wait_for_timeout(500)
    pg.click('text=Done: open the project'); pg.wait_for_timeout(500)
    check(pg.locator('h1.hero').inner_text() == 'Kitten Catch', 'Done opens the project')
    check(pg.evaluate('Chartwise.back()') and pg.locator('.cand').count() == 0, 'import screens are gone from the back stack')
    # scroll memory: a redraw and a round trip both keep the place
    pg.click('.nav >> text=Projects'); pg.wait_for_timeout(400); pg.click('.chip:has-text("All")'); pg.wait_for_timeout(200)
    pg.click('.card:has-text("Kitten Catch")'); pg.wait_for_timeout(450)
    pg.click('.seg >> text=Info sheet'); pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('.view:not(.leave)').scrollTop = 300"); pg.wait_for_timeout(100)
    pg.evaluate("[...document.querySelectorAll('.chip')].find(c => c.textContent === 'Resting').click()"); pg.wait_for_timeout(250)
    check(abs(pg.evaluate("document.querySelector('.view:not(.leave)').scrollTop") - 300) < 5, 'a redraw keeps the scroll position')
    pg.evaluate("document.querySelector('.view:not(.leave)').scrollTop = 0"); pg.click('.seg >> text=Parts'); pg.wait_for_timeout(200)
    pg.click('.nav >> text=Settings') if False else None
    while pg.evaluate('Chartwise.back()'): pg.wait_for_timeout(300)
    pg.click('.nav >> text=Settings'); pg.wait_for_timeout(400)
    # reduced motion: no leave animation left behind
    pg.click('.toggle:has-text("Twinkling")'); pg.wait_for_timeout(100)
    pg.click('.nav >> text=Projects'); pg.wait_for_timeout(50)
    check(pg.locator('.view').count() == 1, 'with motion off screens swap instantly')
    print('errors:', errs[:6])
    if errs: fails.append('errors')
    b.close()
print('v1.1: %d failures' % len(fails)); sys.exit(1 if fails else 0)
