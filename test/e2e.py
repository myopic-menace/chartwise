"""End-to-end run in Chromium at phone size: import the Kitten Catch PDF, check the chart, knit a few rows,
use counters and the info sheet. Run tools/preview.py first. Screenshots go to /tmp/cw-shots."""
import os, sys, json
from playwright.sync_api import sync_playwright

PDF = sys.argv[1] if len(sys.argv) > 1 else '/tmp/pdfin/p.pdf'
URL = 'http://127.0.0.1:8765/index.html'
OUT = '/tmp/cw-shots'; os.makedirs(OUT, exist_ok=True)
errors, fails = [], []

def check(cond, msg):
    print(('  ✓ ' if cond else '  ✗ ') + msg)
    if not cond: fails.append(msg)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2, has_touch=True)
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(600)
    shot = lambda n: pg.screenshot(path=f'{OUT}/{n}.png')
    shot('01-home-empty')
    check(pg.locator('text=Cast on something new').count() == 1, 'empty home')

    # import from the home screen
    with pg.expect_file_chooser() as fc:
        pg.click('button:has-text("Import a chart")')
    fc.value.set_files(PDF)
    pg.wait_for_selector('text=/Found \\d+ charts?/', timeout=60000)
    pg.wait_for_timeout(400)
    shot('02-found')
    found = pg.locator('h1.hero').inner_text()
    check(found == 'Found 4 charts', 'found the 4 charts: ' + found)
    labels = pg.locator('.cand .t').all_inner_texts()
    print('   candidates:', labels)
    check('80 × 80 stitches' in labels, 'main chart is 80 × 80')

    # open the main chart
    pg.locator('.cand', has_text='80 × 80').first.click()
    pg.wait_for_selector('text=80 stitches × 80 rows', timeout=30000)
    pg.wait_for_timeout(500)
    shot('03-review')
    names = [pg.locator('.palrow .input').nth(i).input_value() for i in range(pg.locator('.palrow').count())]
    print('   colours:', names)
    check(len(names) >= 3, 'three colours found')
    # nudge the bottom edge out and back in
    pg.click('[aria-label="Move bottom edge out"]'); pg.wait_for_selector('text=80 stitches × 81 rows')
    pg.click('[aria-label="Move bottom edge in"]'); pg.wait_for_selector('text=80 stitches × 80 rows')
    check(True, 'edge nudges')
    # rename colours like a knitter would
    pg.locator('.palrow .input').nth(0).fill('White (CC)')
    pg.locator('.palrow .input').nth(1).fill('Brown (MC)')
    pg.fill('input[placeholder="Project name"]', 'Kitten Catch Mittens')
    pg.fill('input[placeholder="Part name (e.g. Hand)"]', 'Hand')
    pg.locator('.field', has_text='Chart name').locator('input').fill('Main chart')
    pg.screenshot(path=f'{OUT}/04-review-bottom.png', full_page=True)
    pg.click('text=Save chart')
    pg.wait_for_timeout(300)
    # four charts found, so it returns to the list to add more
    check(pg.locator('.cand.added').count() == 1, 'back on the list with the chart marked added')
    shot('05-list-added')

    # add the right thumb chart to the same project
    pg.locator('.cand', has_text='40 × 30').first.click()
    pg.wait_for_selector('text=40 stitches × 30 rows', timeout=30000)
    sel = pg.locator('select.input').first
    check('Kitten Catch Mittens' in sel.inner_text(), 'new project is offered as the destination')
    pg.fill('input[placeholder="Part name (e.g. Hand)"]', 'Thumb (right)')
    pg.click('text=Save chart')
    pg.wait_for_timeout(300)
    state = json.loads(pg.evaluate("localStorage.getItem('cw.state')"))
    proj = state['projects'][0]
    check(len(state['projects']) == 1 and [x['name'] for x in proj['parts']] == ['Hand', 'Thumb (right)'], 'one project with two chart parts')

    # go to the project and open the hand chart
    pg.click('[aria-label="Back"]'); pg.wait_for_timeout(300)
    pg.click('text=Projects'); pg.wait_for_timeout(300)
    pg.click('text=Kitten Catch Mittens'); pg.wait_for_timeout(300)
    shot('06-project')
    pg.click('.card >> text=Hand'); pg.wait_for_timeout(300)
    shot('07-part')
    pg.click('.card.tap .btn.primary'); pg.wait_for_timeout(800)
    check(pg.locator('.hint').count() == 1, 'first-time tips shown on the chart')
    pg.click('.hint >> text=Got it'); pg.wait_for_timeout(200)
    shot('08-knit-start')
    check(pg.locator('.stat .v').first.inner_text().replace('\n', '') == '1 / 80', 'starts on row 1')
    btn = pg.locator('.controls .btn.primary')
    check(btn.inner_text() == 'Finish row 1', 'row mode button')
    btn.click(); btn.click(); pg.wait_for_timeout(300)
    check(pg.locator('.stat .v').first.inner_text().replace('\n', '') == '3 / 80', 'two rows finished')
    pg.click('.seg >> text=Colours'); pg.wait_for_timeout(200)
    t = btn.inner_text(); print('   colour button:', t)
    check(t.startswith('Knit '), 'colour mode names the run')
    btn.click(); btn.click(); pg.wait_for_timeout(300)
    shot('09-knit-colours')
    st = pg.locator('.stat .v').nth(1).inner_text().replace('\n', '')
    print('   stitches:', st)
    check(not st.startswith('0 '), 'colour runs advance stitches')
    pg.click('.seg >> text=Stitch'); btn.click(); pg.wait_for_timeout(200)
    pg.click('[aria-label="Undo"]'); pg.wait_for_timeout(200)
    check(pg.locator('.stat .v').nth(1).inner_text().replace('\n', '') == st, 'undo restores the stitch count')
    # tap a stitch in the current row: the 6th from the right edge of the chart (col 74)
    box = pg.locator('.stage').bounding_box()
    vp = pg.evaluate("window.__knit.vp()"); g = pg.evaluate("window.__knit.g")
    row = 2; imgRow = g['rows'] - 1 - row; col = 74
    x = box['x'] + vp['tx'] + (g['x0'] + (col + .5) * g['cw']) * vp['s']; y = box['y'] + vp['ty'] + (g['y0'] + (imgRow + .5) * g['ch']) * vp['s']
    inside = box['x'] < x < box['x'] + box['width'] and box['y'] < y < box['y'] + box['height']
    check(inside, 'current row stitch is on screen at the default zoom')
    if inside:
        pg.mouse.click(x, y); pg.wait_for_timeout(600)
        check(pg.locator('.stat .v').nth(1).inner_text().replace('\n', '') == '6 / 80', 'tapping the 6th stitch marks 6 done: ' + pg.locator('.stat .v').nth(1).inner_text())
    pg.screenshot(path=f'{OUT}/10-knit-stitch.png')
    # zoom in and screenshot
    pg.click('[aria-label="Zoom in"]'); pg.wait_for_timeout(400)
    pg.click('[aria-label="Zoom in"]'); pg.wait_for_timeout(400)
    shot('11-knit-zoom')
    # chart setup: switch to clean grid view
    pg.click('[aria-label="More"]'); pg.wait_for_timeout(300)
    shot('12-setup')
    pg.click('text=Clean grid'); pg.wait_for_timeout(200)
    pg.click('.scrim', position={'x': 200, 'y': 40}); pg.wait_for_timeout(300)
    shot('13-knit-clean')

    # back to the part: counters
    pg.click('[aria-label="Back"]'); pg.wait_for_timeout(400)
    pg.click('text=Repeat counter'); pg.wait_for_timeout(300)
    pg.locator('.sheet input').nth(0).fill('Corrugated rib')
    pg.locator('.sheet input[placeholder="Row 1 (e.g. k2, p2)"]').fill('*K2 in MC, p2 in CC')
    pg.locator('.sheet input[placeholder="Row 2 (e.g. k2, p2)"]').fill('Knit the knits, purl the purls')
    pg.click('.sheet >> text=Save'); pg.wait_for_timeout(300)
    rd = pg.locator('.counter').last.locator('text=Row done')
    for i in range(5): rd.click()
    pg.wait_for_timeout(300)
    txt = pg.locator('.counter').last.inner_text()
    print('   counter:', txt.replace('\n', ' | '))
    check('Row 2' in txt and 'Repeat 2' in txt and 'Knit the knits' in txt, 'repeat counter: row 2 of repeat 2 with its note')
    pg.locator('.counter').last.scroll_into_view_if_needed()
    shot('14-counters')

    # info sheet
    pg.click('[aria-label="Back"]'); pg.wait_for_timeout(300)
    pg.click('.seg >> text=Info sheet'); pg.wait_for_timeout(300)
    pg.click('text=Add a yarn'); pg.wait_for_timeout(100)
    pg.fill('input[placeholder="Yarn (e.g. Shetland Spindrift)"]', 'Shetland Spindrift')
    pg.fill('input[placeholder="Colour (e.g. 107 Mogit)"]', '107 Mogit')
    pg.fill('input[placeholder="180"]', '180')
    pg.fill('input[placeholder="0"] >> nth=0', '100')
    pg.fill('input[placeholder="38"]', '38'); pg.fill('input[placeholder="40"]', '40')
    pg.click('text=Add a measurement'); pg.wait_for_timeout(100)
    pg.fill('input[placeholder="What (e.g. torso length)"]', 'Hand length')
    pg.fill('input[placeholder="16"]', '7')
    pg.wait_for_timeout(300)
    info = pg.locator('.view').inner_text()
    check('80 yd short' in info, 'yardage shortfall shown')
    check('≈ 70 rows' in info, 'length converted to rows at gauge (7 in × 10 rows/in)')
    pg.screenshot(path=f'{OUT}/15-info.png', full_page=True)

    # home shows where she left off
    pg.click('[aria-label="Back"]'); pg.wait_for_timeout(300)
    pg.click('text=Home'); pg.wait_for_timeout(500)
    shot('16-home')
    check(pg.locator('h1.hero').inner_text() == 'Kitten Catch Mittens', 'home shows the current project')

    # reload: everything persisted
    pg.reload(); pg.wait_for_timeout(800)
    state = json.loads(pg.evaluate("localStorage.getItem('cw.state')"))
    ch = state['projects'][0]['parts'][0]['chart']
    check(ch['progress']['row'] == 2 and len(ch['cells']) == 6400, 'progress and cells saved')
    b.close()

print('console errors:', errors[:10])
if errors: fails.append('console errors')
print('e2e: %d failures' % len(fails))
sys.exit(1 if fails else 0)
