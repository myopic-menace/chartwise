"""Picture import, the page-and-box fallback, rotate, flat knitting and the back button. Needs tools/preview.py."""
import sys
from playwright.sync_api import sync_playwright
PDF = '/tmp/pdfin/p.pdf'; PNG = '/root/cw/fixtures/img-004.png'
fails = []
def check(c, m): print(('  ✓ ' if c else '  ✗ ') + m); (None if c else fails.append(m))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_timeout(500)
    # a picture of a chart goes straight to the check screen
    with pg.expect_file_chooser() as fc: pg.click('button:has-text("Import a chart")')
    fc.value.set_files(PNG)
    pg.wait_for_selector('text=40 stitches × 30 rows', timeout=30000); check(True, 'picture → 40 × 30')
    pg.fill('input[placeholder="Project name"]', 'Fish thumb'); pg.click('.savebar >> text=Save chart'); pg.wait_for_timeout(800)
    check(pg.locator('.knit').count() == 1, 'single chart opens straight into knitting')
    pg.click('.hint >> text=Got it'); pg.wait_for_timeout(200)
    # flat knitting: row 2 reads left to right
    pg.click('[aria-label="More"]'); pg.wait_for_timeout(300)
    pg.click('.sheet >> text=Flat'); pg.click('.scrim', position={'x': 200, 'y': 30}); pg.wait_for_timeout(200)
    pg.locator('.controls .btn.primary').click(); pg.wait_for_timeout(300)
    check('left to right' in pg.locator('.dirnote').inner_text(), 'flat row 2 reads left to right')
    # Android back: knit → part → home
    r1 = pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(300)
    check(r1 and pg.locator('.knit').count() == 0, 'back leaves the chart')
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(300)
    r3 = pg.evaluate('Chartwise.back()')
    check(r3 is False, 'back on home lets the app close')
    # page + loose box fallback, then rotate
    with pg.expect_file_chooser() as fc: pg.click('.nav .fab'); pg.wait_for_timeout(200); pg.click('text=Import a chart')
    fc.value.set_files(PDF)
    pg.wait_for_selector('text=Found 4 charts', timeout=60000)
    pg.click('text=Pick from a page instead'); pg.wait_for_timeout(1500)
    pg.locator('.pages button').nth(6).click(); pg.wait_for_timeout(1500)
    # pull the box out to cover most of the page
    cv = pg.locator('.review canvas').bounding_box()
    pg.mouse.move(cv['x'] + cv['width'] * .1, cv['y'] + cv['height'] * .15); pg.mouse.down(); pg.mouse.move(cv['x'] + 2, cv['y'] + cv['height'] * .08, steps=5); pg.mouse.up()
    pg.mouse.move(cv['x'] + cv['width'] * .9, cv['y'] + cv['height'] * .75); pg.mouse.down(); pg.mouse.move(cv['x'] + cv['width'] - 2, cv['y'] + cv['height'] * .8, steps=5); pg.mouse.up()
    pg.screenshot(path='/tmp/cw-shots/20-box.png')
    pg.click('text=Find the grid')
    pg.wait_for_selector('h1.hero', timeout=60000); pg.wait_for_timeout(500)
    t = pg.locator('h1.hero').inner_text(); print('   box result:', t)
    check(t in ('80 stitches × 80 rows', '81 stitches × 80 rows', '80 stitches × 81 rows'), 'grid found in the page box')
    pg.click('button:has-text("Rotate")'); pg.wait_for_selector('h1.hero', timeout=60000); pg.wait_for_timeout(300)
    print('   after rotate:', pg.locator('h1.hero').inner_text())
    pg.screenshot(path='/tmp/cw-shots/21-box-review.png')
    print('errors:', errs[:5]); 
    if errs: fails.append('errors')
    b.close()
print('more: %d failures' % len(fails)); sys.exit(1 if fails else 0)
