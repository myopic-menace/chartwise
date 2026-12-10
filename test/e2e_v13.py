"""1.3: repeat roll-over, sticky-note counters, delete button, timer, planned knits, reset, finished page, stash,
pattern mark-up and clipping, floating-counter hooks. Needs tools/preview.py."""
import sys, json
from playwright.sync_api import sync_playwright
PDF = '/tmp/pdfin/p.pdf'; PHOTO = '/root/cw/fixtures/img-001.png'; OUT = '/tmp/cw-shots'
fails = []
def check(c, m): print(('  ✓ ' if c else '  ✗ ') + m); (None if c else fails.append(m))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 412, 'height': 900}, device_scale_factor=2); pg = ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    state = lambda: json.loads(pg.evaluate("(App.save(), localStorage.getItem('cw.state'))"))
    live = '.view:not(.leave) '
    pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_timeout(700)
    check(pg.locator('.nav .tabs button').count() == 4 and pg.locator('.nav >> text=Stash').count() == 1, 'Stash has its own tab')

    # a project from the PDF, with a counters part
    with pg.expect_file_chooser() as fc: pg.click('button:has-text("Import a chart")')
    fc.value.set_files(PDF)
    pg.wait_for_selector('text=Found 4 charts', timeout=60000); pg.wait_for_timeout(300)
    pg.locator('.cand', has_text='25 × 25').first.click(); pg.wait_for_selector('text=25 stitches × 25 rows', timeout=30000)
    pg.fill('input[placeholder="Project name"]', 'Kitten Catch'); pg.fill('input[placeholder="Part name (e.g. Hand)"]', 'Thumb')
    pg.click('.savebar >> text=Save chart'); pg.wait_for_timeout(500)
    pg.click('text=Done: open the project'); pg.wait_for_timeout(500)
    pg.click('text=Add a part'); pg.wait_for_timeout(350); pg.click('.sheet .chip:has-text("Cuff")'); pg.click('text=Counters only'); pg.wait_for_timeout(500)
    pg.click('text=Repeat counter'); pg.wait_for_timeout(350)
    pg.locator('.sheet input').nth(0).fill('Rib'); pg.click('.sheet >> text=Save'); pg.wait_for_timeout(400)
    rib = pg.locator(live + '.counter').nth(1)
    # the small + beside "Row" rolls over into the next repeat
    for i in range(4): rib.locator('[aria-label="More Row"]').click()
    pg.wait_for_timeout(200); t = rib.inner_text().replace('\n', ' ')
    check('Row 1 of 4' in t and 'Repeat 2 of 6' in t and '4 of 24 rows' in t, 'the small + on the row level rolls over into repeat 2: ' + t[:70])
    rib.locator('[aria-label="Less Row"]').click(); pg.wait_for_timeout(150); t = rib.inner_text().replace('\n', ' ')
    check('Row 4 of 4' in t and 'Repeat 1 of 6' in t, 'and the small − steps back across the repeat')
    # delete button reads "Delete"
    rib.locator('[aria-label="Counter options"]').click(); pg.wait_for_timeout(300); pg.click('.sheet >> text=Delete counter'); pg.wait_for_timeout(400)
    st = pg.evaluate("(function(){var b=[...document.querySelectorAll('.sheet:not(.closing) .btn')].pop(), c=getComputedStyle(b); return [b.textContent, c.color, c.backgroundColor]})()")
    check(st[0] == 'Delete' and st[1] != st[2] and st[1] == 'rgb(43, 13, 10)', 'the red delete button now reads Delete: ' + str(st))
    pg.screenshot(path=f'{OUT}/50-delete.png'); pg.click('.sheet:not(.closing) >> text=Cancel'); pg.wait_for_timeout(350)

    # timer
    chip = pg.locator(live + '.chip.timer'); chip.click(); pg.wait_for_timeout(2300)
    check('running' in chip.get_attribute('class') and chip.inner_text().strip() in ('0:01', '0:02', '0:03'), 'timer counts while it is on: ' + chip.inner_text().strip())
    chip.click(); pg.wait_for_timeout(200); ms = state()['projects'][0]['timeMs']
    check(2000 <= ms < 4000 and state()['projects'][0]['timer'] is None, f'stopping banks the time ({ms} ms)')
    pg.wait_for_timeout(1300); check(state()['projects'][0]['timeMs'] == ms, 'no time is added while the timer is off')

    # sticky-note counters
    pg.evaluate("App.S.settings.counterStyle = 'sticky'; App.refresh()"); pg.wait_for_timeout(300)
    rib = pg.locator(live + '.counter').nth(1)
    n0 = rib.locator('.tallies').first.locator('.tally').count()
    rib.locator('.sticky').click(position={'x': 150, 'y': 70}); pg.wait_for_timeout(250)
    t = rib.locator('.sticky').inner_text().replace('\n', ' ')
    check('Repeats finished' in t and '1 / 6' in t and 'Rows this repeat' in t and '0 / 4' in t, 'tapping the note finished the repeat: ' + t[:90])
    for i in range(3): rib.locator('.sticky').click(position={'x': 150, 'y': 70}); pg.wait_for_timeout(120)
    marks = rib.locator('.tallies:not(.small) .tally path').first.get_attribute('d').count('M')
    check(marks == 3, f'three rows show as three tally strokes ({marks})')
    pg.locator(live + '.counter').first.locator('.sticky').click(position={'x': 150, 'y': 60})
    for i in range(6): pg.locator(live + '.counter').first.locator('text=+1 row').click()
    pg.wait_for_timeout(200)
    groups = pg.locator(live + '.counter').first.locator('.tally'); d0 = groups.first.locator('path').get_attribute('d')
    check(groups.count() == 2 and d0.count('M') == 5, 'seven rows: a crossed group of five and two more')
    rib.scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/51-sticky.png')
    pg.evaluate("App.S.settings.counterStyle = 'classic'; App.refresh()"); pg.wait_for_timeout(250)

    # pattern: mark up
    pg.click(live + '[aria-label="Open the pattern"]'); pg.wait_for_selector('.pdfpage.ready', timeout=30000); pg.wait_for_timeout(900)
    pg.click('.ptools >> text=Mark up'); pg.wait_for_timeout(200)
    pgbox = pg.locator('.pdfpage').first.bounding_box()
    def drag(x0, y0, x1, y1):
        pg.mouse.move(pgbox['x'] + pgbox['width'] * x0, pgbox['y'] + pgbox['height'] * y0); pg.mouse.down()
        for k in range(1, 7): pg.mouse.move(pgbox['x'] + pgbox['width'] * (x0 + (x1 - x0) * k / 6), pgbox['y'] + pgbox['height'] * (y0 + (y1 - y0) * k / 6))
        pg.mouse.up(); pg.wait_for_timeout(120)
    drag(.2, .3, .7, .3)                                   # highlighter (the default)
    pg.click('[aria-label="Pen"]'); drag(.2, .4, .6, .45)
    marks = state()['projects'][0]['pdfs'][0]['marks']['1']
    check([m['t'] for m in marks] == ['hl', 'pen'] and abs(marks[0]['pts'][0] - .2) < .02 and abs(marks[0]['pts'][1] - .3) < .02, 'highlighter and pen strokes are saved on the page')
    check(pg.locator('.pdfpage').first.locator('polyline').count() == 2, 'both strokes are drawn')
    pg.screenshot(path=f'{OUT}/52-markup.png')
    pg.click('[aria-label="Eraser"]'); pg.mouse.click(pgbox['x'] + pgbox['width'] * .4, pgbox['y'] + pgbox['height'] * .425); pg.wait_for_timeout(150)
    check(len(state()['projects'][0]['pdfs'][0]['marks']['1']) == 1, 'the eraser removes the stroke it touches')
    pg.click('.ptools [aria-label="Undo"]'); pg.wait_for_timeout(150)
    check(len(state()['projects'][0]['pdfs'][0]['marks']['1']) == 2, 'undo brings it back')
    pg.click('[aria-label="Turn this page"]'); pg.wait_for_timeout(1300)
    pts = pg.locator('.pdfpage').first.locator('polyline.hl').get_attribute('points').split()[0].split(',')
    H = float(pg.locator('.pdfpage').first.locator('svg.marks').get_attribute('viewBox').split()[3])
    check(abs(float(pts[0]) / 1000 - .3) < .03 and abs(float(pts[1]) / H - .8) < .03, 'marks turn with the page')
    for i in range(3): pg.click('[aria-label="Turn this page"]'); pg.wait_for_timeout(700)
    pg.click('.ptools >> text=Done'); pg.wait_for_timeout(200)

    # clip a piece → a counter, then the project picture
    pg.click('.ptools >> text=Clip a piece'); pg.wait_for_timeout(200)
    pgbox = pg.locator('.pdfpage').first.bounding_box(); drag(.1, .25, .9, .5)
    pg.wait_for_selector('.sheet h3:has-text("Use this clipping for")', timeout=20000); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/53-clip-sheet.png')
    pg.locator('.sheet .menu-item', has_text='Rib').click(); pg.wait_for_timeout(500)
    cl = state()['projects'][0]['parts'][1]['counters'][1]['clip']
    check(cl and cl['w'] > 1000 and abs(cl['w'] / cl['h'] - (.8 * pgbox['width']) / (.25 * pgbox['height'])) < .15, 'clipping saved on the Rib counter: ' + json.dumps(cl))
    pg.click('.ptools >> text=Clip a piece'); pg.wait_for_timeout(200); drag(.3, .05, .7, .2)
    pg.wait_for_selector('.sheet h3:has-text("Use this clipping for")', timeout=20000); pg.wait_for_timeout(300)
    pg.locator('.sheet .menu-item', has_text='The project picture').click(); pg.wait_for_timeout(500)
    check(state()['projects'][0]['cover'], 'project picture set from a clipping')
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(500)
    pg.wait_for_timeout(300)
    check(pg.locator(live + '.counter .clipimg').count() == 1 and pg.evaluate("document.querySelector('.view:not(.leave) .counter .clipimg').naturalWidth") == 1600, 'the counter shows its clipping')
    pg.locator(live + '.counter .clipimg').scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/54-counter-clip.png')
    # from a counter's menu: clip straight to it
    pg.locator(live + '.counter').first.locator('[aria-label="Counter options"]').click(); pg.wait_for_timeout(300)
    pg.click('text=Clip part of the pattern here'); pg.wait_for_selector('.pdfpage.ready', timeout=30000); pg.wait_for_timeout(700)
    check('Drag a box' in pg.locator('.ptools').inner_text(), 'opens the pattern ready to clip')
    pgbox = pg.locator('.pdfpage').first.bounding_box(); drag(.1, .3, .8, .45); pg.wait_for_timeout(1500)
    check(pg.locator(live + '.counter .clipimg').count() == 2 and pg.locator('.pattern:not(.leave)').count() == 0, 'clipped and back on the counter')

    # floating counter hooks (the bubble itself is drawn by Android)
    info = pg.evaluate('Chartwise.floatInfo()'); check(info['ok'] and info['title'] == 'Cuff', 'bubble shows the part being counted: ' + json.dumps(info))
    i2 = pg.evaluate("Chartwise.floatKey('up')"); check(int(i2['big']) == int(info['big']) + 1, 'a tap on the bubble counts a row')
    pg.evaluate("Chartwise.floatKey('down')")

    # project page: picture, reset, finished page
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(450)
    pg.wait_for_timeout(300)
    check(pg.locator(live + '.coverpic').count() == 1 and pg.evaluate("document.querySelector('.view:not(.leave) .coverpic').naturalWidth") > 200, 'project shows the picture clipped from the pattern')
    pg.click(live + '[aria-label="More"]'); pg.wait_for_timeout(300); pg.click('text=Reset the pattern'); pg.wait_for_timeout(400)
    check('Are you sure?' in pg.locator('.sheet:not(.closing)').inner_text(), 'reset asks first')
    pg.click('.sheet:not(.closing) .btn.primary'); pg.wait_for_timeout(450)
    s = state()['projects'][0]
    check(s['parts'][1]['counters'][0]['levels'][0]['done'] == 0 and s['parts'][1]['counters'][1]['clip'] and s['timeMs'] == ms and len(s['pdfs'][0]['marks']['1']) == 2, 'reset clears the counts and keeps clippings, marks and time')
    pg.click(live + '.chip:has-text("Finished")'); pg.wait_for_timeout(500)
    check(pg.locator(live + '.seg button.on').inner_text() == 'Finished' and pg.locator(live + '.addphoto').count() == 1, 'marking it finished opens the finished page')
    with pg.expect_file_chooser() as fc: pg.click(live + '.addphoto')
    fc.value.set_files(PHOTO); pg.wait_for_timeout(900)
    pg.locator(live + '.stars.big button').nth(3).click(); pg.wait_for_timeout(150)
    pg.fill(live + 'textarea', 'Warm, fits well.'); pg.wait_for_timeout(100)
    f = state()['projects'][0]['finish']; check(f['photo'] and f['rating'] == 4 and f['note'] == 'Warm, fits well.', 'photo, four stars and a note saved')
    pg.screenshot(path=f'{OUT}/55-finished.png', full_page=True)
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(400)

    # Home: planned knits stay off it
    pg.evaluate("""(function(){ var a = Model.newProject('Planned cardigan'); a.status = 'planned'; App.S.projects.push(a); App.save(); App.refresh(); })()"""); pg.wait_for_timeout(300)
    while pg.evaluate('Chartwise.back()'): pg.wait_for_timeout(250)
    pg.click('.nav >> text=Home'); pg.wait_for_timeout(500)
    home = pg.locator(live).inner_text()
    check('Nothing on the needles' in home and '1 planned knit is waiting' in home and 'Planned cardigan' not in home, 'Home keeps planned knits off the page and points to them')
    pg.click(live + '>> text=See planned knits'); pg.wait_for_timeout(500)
    check('Planned cardigan' in pg.locator(live).inner_text() and pg.locator(live + '.filters .chip.on').inner_text().startswith('Planned'), 'they have their own list')
    pg.click(live + '.filters .chip:has-text("Finished")'); pg.wait_for_timeout(300)
    card = pg.locator(live + '.card.tap').first
    check(card.locator('.thumb.photo img').count() == 1 and card.locator('.stars button.on').count() == 4, 'finished card shows its photo and stars')
    pg.screenshot(path=f'{OUT}/56-finished-list.png')
    pg.evaluate("""(function(){ var a = Model.newProject('Socks'); var pt = Model.newPart('Leg'); pt.counters.push(Model.newCounter('simple')); a.parts.push(pt); App.S.projects.push(a); App.S.last = null; App.save(); })()""")
    pg.click('.nav >> text=Home'); pg.wait_for_timeout(500)
    check(pg.locator(live + 'h1.hero').inner_text() == 'Socks' and 'Planned cardigan' not in pg.locator(live).inner_text(), 'Home shows what is on the needles only')
    pg.click(live + '.bubble.timer'); pg.wait_for_timeout(1200)
    check('running' in pg.locator(live + '.bubble.timer').get_attribute('class') and 'Tap to stop' in pg.locator(live + '.bubble.timer').inner_text(), 'the Home circle starts the timer')
    pg.screenshot(path=f'{OUT}/57-home-timer.png'); pg.click(live + '.bubble.timer'); pg.wait_for_timeout(200)

    # stash
    pg.click('.nav >> text=Stash'); pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/58-stash-empty.png')
    pg.click(live + 'button:has-text("Add a yarn")'); pg.wait_for_timeout(500)
    pg.fill('input[placeholder="e.g. Shetland Spindrift"]', 'Spindrift'); pg.fill('input[placeholder="e.g. 107 Mogit"]', '107 Mogit'); pg.locator(live + '.field', has_text='Brand').locator('input').fill("Jamieson's")
    pg.locator(live + '.field', has_text='you have').locator('input').fill('230')
    with pg.expect_file_chooser() as fc: pg.click(live + '.addphoto')
    fc.value.set_files(PHOTO); pg.wait_for_timeout(900)
    pg.locator(live + '.stars.big button').nth(4).click(); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/59-yarn.png', full_page=True)
    pg.evaluate('Chartwise.back()'); pg.wait_for_timeout(450)
    y = state()['stash'][0]; check(y['name'] == 'Spindrift' and y['rating'] == 5 and y['photo'] and y['yards'] == '230', 'yarn saved with photo and rating')
    card = pg.locator(live + '.yarncard').first
    check('Spindrift' in card.inner_text() and card.locator('.stars button.on').count() == 5 and card.locator('img').count() == 1, 'stash card shows it')
    pg.screenshot(path=f'{OUT}/60-stash.png')
    # use it in a project
    pg.click('.nav >> text=Projects'); pg.wait_for_timeout(400); pg.click(live + '.filters .chip:has-text("Knitting")'); pg.wait_for_timeout(250)
    pg.click(live + '.card:has-text("Socks")'); pg.wait_for_timeout(450); pg.click(live + '.seg >> text=Info sheet'); pg.wait_for_timeout(250)
    pg.click(live + '>> text=From my stash'); pg.wait_for_timeout(350); pg.locator('.sheet .menu-item', has_text='Spindrift').click(); pg.wait_for_timeout(400)
    ys = [p_ for p_ in state()['projects'] if p_['name'] == 'Socks'][0]['info']['yarns']
    check(len(ys) == 1 and ys[0]['name'] == 'Spindrift' and ys[0]['haveYd'] == '230', 'a stash yarn can be pulled into a project')
    imgs = pg.evaluate("Model.imageIds(App.S).length"); check(imgs == 6, f'every picture is tracked for backups ({imgs})')
    print('errors:', errs[:6])
    if errs: fails.append('errors')
    b.close()
print('v1.3: %d failures' % len(fails)); sys.exit(1 if fails else 0)
