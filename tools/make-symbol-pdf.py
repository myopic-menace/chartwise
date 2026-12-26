#!/usr/bin/env python3
"""A made-up pattern for the browser test: text, a symbol chart drawn as a picture, more text, and a key with real words.
   python3 tools/make-symbol-pdf.py out.pdf [out-key.png]  (needs reportlab, Pillow, numpy)"""
import importlib.util, os, sys
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('charts', os.path.join(here, 'make-symbol-charts.py')); charts = importlib.util.module_from_spec(spec); spec.loader.exec_module(charts)
W, H = 595, 842
c = canvas.Canvas(sys.argv[1], pagesize=(W, H), invariant=1)
def text(y, lines):
    c.setFont('Helvetica', 11)
    for l in lines: c.drawString(60, y, l); y -= 16
text(760, ['A made-up yoke sweater', 'Knit from the top down in two colors.']); c.showPage()
g = charts.yoke(); im = charts.draw(g, 26, thick=24)
c.setFont('Helvetica-Bold', 14); c.drawString(60, 780, 'Yoke chart'); w = 475; c.drawImage(ImageReader(im), 60, 480, w, w * im.height / im.width); c.showPage()
text(760, ['Sleeves', 'Pick up 8 stitches at the underarm and knit 40 rounds.', 'Then bind off loosely.']); c.showPage()
c.setFont('Helvetica-Bold', 14); c.drawString(60, 780, 'Symbols')
y = 740; s = 15
def sym(k, x, y):
    c.setLineWidth(.7); c.setStrokeGray(0); c.rect(x, y, s, s); c.setLineWidth(1.3); P = lambda u, v: (x + u * s, y + s - v * s)
    def line(*p):
        for a, b in zip(p, p[1:]): c.line(*a, *b)
    def poly(*p):
        q = c.beginPath(); q.moveTo(*p[0]); [q.lineTo(*z) for z in p[1:]]; q.close(); c.drawPath(q, fill=1, stroke=0)
    if k == 'x': line(P(.2, .2), P(.8, .8)); line(P(.8, .2), P(.2, .8))
    elif k == '>': line(P(.28, .22), P(.74, .5), P(.28, .78))
    elif k == '<': line(P(.72, .22), P(.26, .5), P(.72, .78))
    elif k == 'R': poly(P(.2, .15), P(.82, .5), P(.2, .85))
    elif k == 'L': poly(P(.8, .15), P(.18, .5), P(.8, .85))
    elif k == '-': line(P(.25, .5), P(.75, .5))
    elif k == '=': line(P(.22, .38), P(.78, .38)); line(P(.22, .62), P(.78, .62))
    elif k == '/': line(P(.78, .18), P(.22, .82))
    elif k == '\\': line(P(.22, .18), P(.78, .82))
for k, words in charts.WORDS.items():
    sym(k, 60, y); c.setFont('Helvetica', 11); c.drawString(84, y + 4, '= ' + words); y -= 26
c.showPage(); c.save()
if len(sys.argv) > 2: charts.key()[0].save(sys.argv[2])
