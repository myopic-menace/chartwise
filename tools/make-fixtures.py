#!/usr/bin/env python3
"""Rebuilds test/fixtures/*.raw from the Kitten Catch Mittens PDF: python3 tools/make-fixtures.py kitten_catch.pdf
Needs poppler-utils (pdfimages, pdftoppm) and Pillow."""
import sys, os, subprocess, struct, glob, tempfile
from PIL import Image
pdf = sys.argv[1]; out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test', 'fixtures'); os.makedirs(out, exist_ok=True)
t = tempfile.mkdtemp()
subprocess.run(['pdfimages', '-png', pdf, t + '/img'], check=True)
subprocess.run(['pdftoppm', '-f', '7', '-l', '7', '-r', '400', '-png', pdf, t + '/p7'], check=True)
def dump(im, name):
    im = im.convert('RGBA'); w, h = im.size
    open(os.path.join(out, name + '.raw'), 'wb').write(struct.pack('<II', w, h) + im.tobytes())
for n in ['001', '002', '003', '004', '005', '006', '008']: dump(Image.open(f'{t}/img-{n}.png'), 'img-' + n)
m = Image.open(f'{t}/img-006.png'); dump(m.resize((600, 483), Image.LANCZOS), 'half6'); dump(m.resize((900, 725), Image.BILINEAR), 's75')
dump(Image.open(glob.glob(t + '/p7*.png')[0]).rotate(90, expand=True), 'page7')
print('fixtures written to', out)
