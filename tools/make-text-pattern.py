#!/usr/bin/env python3
"""Draws the made-up pattern PDFs that test/e2e_text.py reads: python3 tools/make-text-pattern.py <folder>
Needs reportlab, Pillow and Playwright. text.pdf holds the awkward cases, web.pdf is one printed by a browser."""
import sys, os
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
W, H = 612, 792
c = canvas.Canvas(os.path.join(out, 'text.pdf'), pagesize=(W, H))
def lines(x, y, ls, size=11, font='Helvetica'):
    c.setFont(font, size)
    for l in ls: c.drawString(x, y, l); y -= size * 1.35
    return y
# 1: running text, rows, every kind of address
lines(60, 730, ['Harbor Mittens'], 22, 'Times-Bold')
lines(60, 690, ['Cast on with the long tail method and join to work in the round, being careful', 'not to twist. Work the ribbing until the cuff measures two inches from the edge.'])
lines(60, 640, ['Row 1: k2, p2 to the end of the round, slip marker and turn the work around once', 'Row 2: purl all stitches', '(3 stitches left)'])
c.setFont('Helvetica', 11); c.drawString(60, 570, 'Watch the thumb video here for help.')
x0 = 60 + c.stringWidth('Watch the ', 'Helvetica', 11); x1 = x0 + c.stringWidth('thumb video', 'Helvetica', 11)
c.linkURL('https://www.youtube.com/watch?v=THUMB123&t=42', (x0, 567, x1, 580))
c.drawString(60, 540, 'Long tail cast on: https://youtu.be/dQw4w9WgXcQ.')
c.drawString(60, 510, 'More help on (www.example-knits.com/help) and ravelry.com/designers/some-one, or')
c.drawString(60, 480, 'For the increases, see the slow video that is kept at https://www.example-knits.com/')
c.drawString(60, 465, 'videos/make-one-right?part=2 before you begin the thumb.')
c.drawString(60, 435, 'Questions? Write to help@example-knits.com, k2tog.Then rest, sl.st/k1, approx.10')
c.drawString(60, 405, 'The chart is on page 4.'); c.linkAbsolute('', 'chart', (60, 402, 170, 416))
lines(60, 350, ['LEFT one two', 'LEFT three four', 'LEFT five six']); lines(330, 350, ['RIGHT one two', 'RIGHT three four', 'RIGHT five six'])
c.showPage()
# 2: a page the PDF itself turns
c.setPageRotation(90); lines(80, 600, ['Turned by the file itself', 'https://youtu.be/TURNED22 is here']); c.showPage(); c.setPageRotation(0)
# 3: a scan
im = Image.new('RGB', (1224, 1584), '#f4efe6'); d = ImageDraw.Draw(im); d.text((200, 300), 'https://youtu.be/scanned', fill='#222', font_size=48)
c.drawImage(ImageReader(im), 0, 0, W, H); c.showPage()
# 4: words printed sideways, both ways
c.bookmarkPage('chart'); c.saveState(); c.translate(200, 300); c.rotate(90); lines(0, 0, ['Sideways up one two', 'https://youtu.be/SIDE4444']); c.restoreState()
c.saveState(); c.translate(400, 600); c.rotate(-90); lines(0, 0, ['Sideways down three four', 'next line five']); c.restoreState(); c.showPage()
c.save()
html = '''<body style="font:15px/1.5 Georgia,serif;width:520px"><h1>Fjord Yoke Sweater</h1>
<p>The efficient knitter will find the first fifty stitches difficult: <a href="https://vimeo.com/123456789">see how the increases are made in this fairly long video link</a> and then carry on with the yoke, keeping the floats loose.</p>
<ul><li>Rnd 1: knit.</li><li>Rnd 2: *k1, m1R* around.</li></ul>
<div style="columns:2"><p>First column talks about the sleeves and says to visit https://www.youtube.com/playlist?list=PLabcdefghijklmnop for help.</p><p style="break-before:column">Second column is about the hem, worked flat.</p></div></body>'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); g.set_content(html); g.pdf(path=os.path.join(out, 'web.pdf'), format='Letter'); b.close()
