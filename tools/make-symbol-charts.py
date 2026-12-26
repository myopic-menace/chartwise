#!/usr/bin/env python3
"""Draws made-up symbol charts, the way knitting patterns print them, for test/symbols.test.js:
python3 tools/make-symbol-charts.py   (needs Pillow and numpy). Writes test/symbol-charts/*.raw.gz and truth.json."""
import gzip, io, json, os, random, struct
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test', 'symbol-charts'); os.makedirs(OUT, exist_ok=True)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
KINDS = ['x', '>', '<', 'R', 'L', '-', '=', '/', '\\']      # R and L are solid triangles
WORDS = {'x': 'Pattern color: Knit.', ' ': 'Main color: Knit.', '>': 'Main color: m1-R.', 'R': 'Pattern color: m1-R.', '<': 'Main color: m1-L.', 'L': 'Pattern color: m1-L.',
         '-': 'Main color: Cast on 1 st with backwards loop method.', '=': 'Pattern color: Cast on 1 st with backwards loop method.', '/': 'Main color: knit2 together.', '\\': 'Main color: SSK.'}
SS = 4
def mark(d, k, x, y, s, w, font=None):
    """draws symbol k in the square at x, y with side s (already scaled up)"""
    def P(u, v): return (x + u * s, y + v * s)
    if font and k not in 'RL ':
        d.text(P(.5, .5), k.upper() if k == 'x' else k, fill=(0, 0, 0), font=ImageFont.truetype(FONT, int(s * .82)), anchor='mm'); return
    if k == 'x': d.line([P(.2, .2), P(.8, .8)], fill=0, width=w); d.line([P(.8, .2), P(.2, .8)], fill=0, width=w)
    elif k == '>': d.line([P(.28, .22), P(.74, .5), P(.28, .78)], fill=0, width=w, joint='curve')
    elif k == '<': d.line([P(.72, .22), P(.26, .5), P(.72, .78)], fill=0, width=w, joint='curve')
    elif k == 'R': d.polygon([P(.2, .15), P(.82, .5), P(.2, .85)], fill=0)
    elif k == 'L': d.polygon([P(.8, .15), P(.18, .5), P(.8, .85)], fill=0)
    elif k == '-': d.line([P(.25, .5), P(.75, .5)], fill=0, width=w)
    elif k == '=': d.line([P(.22, .38), P(.78, .38)], fill=0, width=w); d.line([P(.22, .62), P(.78, .62)], fill=0, width=w)
    elif k == '/': d.line([P(.78, .18), P(.22, .82)], fill=0, width=w)
    elif k == '\\': d.line([P(.22, .18), P(.78, .82)], fill=0, width=w)
def yoke(cols=51, rows=25, seed=3):
    """a yoke wedge: increases along slanted edges, a small all-over pattern inside, empty squares outside"""
    rnd = random.Random(seed); g = [[None] * cols for _ in range(rows)]; mid = cols // 2
    for r in range(rows):
        half = 9 + int((mid - 9) * (rows - 1 - r) / (rows - 1)); up = r % 2 == 0 and r not in (0, rows - 1)
        for c in range(cols):
            if abs(c - mid) > half: continue
            k = 'x' if (c + r) % 4 == 0 or (c - r) % 6 == 0 else ' '
            if up and c == mid - half: k = 'L' if r % 4 == 0 else '<'
            if up and c == mid + half: k = 'R' if r % 4 == 0 else '>'
            g[r][c] = k
    for c in range(mid - 3, mid + 4): g[4][c] = '=' if c % 2 else '-'
    g[10][mid - 5] = '/'; g[10][mid + 5] = '\\'; g[14][mid - 7] = '/'; g[14][mid + 7] = '\\'; g[18][mid - 6] = '/'; g[18][mid + 6] = '\\'
    return g
def draw(g, cell, lines_outside=True, font=None, thick=None, numbers=False, w=None, tint=None, margin=30):
    rows, cols = len(g), len(g[0]); S = cell * SS; m = margin * SS
    im = Image.new('RGB', (int(cols * S) + 2 * m, int(rows * S) + 2 * m), (255, 255, 255)); d = ImageDraw.Draw(im); lw = max(SS, int(S * .035)); w = w or max(SS, int(S * .09))
    for r in range(rows):
        for c in range(cols):
            x, y, k = m + c * S, m + r * S, g[r][c]
            if k is None and not lines_outside: continue
            d.rectangle([x, y, x + S, y + S], fill=(tint or {}).get(k, (255, 255, 255)), outline=(70, 70, 70), width=lw)
            if k: mark(d, k, x, y, S, w, font)
    if thick is not None: d.line([(m, m + thick * S), (m + cols * S, m + thick * S)], fill=0, width=int(S * .16))
    if numbers:
        f = ImageFont.truetype(FONT, int(S * .55))
        for c in range(cols): d.text((m + (c + .5) * S, m + (rows + .5) * S), str(cols - c), fill=0, font=f, anchor='mm')
        for r in range(rows): d.text((m + (cols + .6) * S, m + (r + .5) * S), str(rows - r), fill=0, font=f, anchor='mm')
    return im.resize((im.width // SS, im.height // SS), Image.LANCZOS)
def rough(im, noise=6, quality=45, blur=.7, shade=True):
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(blur))).astype(np.int16); h, w = a.shape[:2]
    if shade: a = (a * (0.72 + 0.25 * np.linspace(0, 1, w))[None, :, None]).astype(np.int16)
    a = np.clip(a + np.random.default_rng(1).integers(-noise, noise + 1, a.shape), 0, 255).astype(np.uint8)
    b = io.BytesIO(); Image.fromarray(a).save(b, 'JPEG', quality=quality); return Image.open(b).convert('RGB')
def key(cell=26, boxed=True):
    im = Image.new('RGB', (900 * SS, 620 * SS), (255, 255, 255)); d = ImageDraw.Draw(im); items = []; S = cell * SS; f = ImageFont.truetype(FONT, 15 * SS)
    def text(x, y, s): d.text((x * SS, y * SS), s, fill=0, font=f); items.append({'s': s, 'x': x, 'y': y, 'w': d.textlength(s, font=f) / SS, 'h': 15})
    text(80, 30, 'Chart symbols. BODY: Decoded QUOTE.'); y = 80
    for k in [' ', 'x', '>', 'R', '<', 'L', '-', '=', '/', '\\']:
        if boxed: d.rectangle([80 * SS, y * SS, 80 * SS + S, y * SS + S], outline=0, width=SS)
        if k != ' ' or boxed:
            mark(d, k, 80 * SS, y * SS, S, max(SS, int(S * .08)))
            words = WORDS[k]
            if k == '=': text(125, y + 4, 'Pattern color: Cast on 1 st with'); text(125, y + 22, 'backwards loop method.')
            else: text(125, y + 4, words)
        y += 46
    text(80, y + 10, 'Work the chart from right to left.')
    return im.resize((900, 620), Image.LANCZOS), items
truth = {}
def save(name, im, g=None, **more):
    a = im.convert('RGBA')
    with open(os.path.join(OUT, name + '.raw.gz'), 'wb') as f: f.write(gzip.compress(struct.pack('<II', *a.size) + a.tobytes(), 9, mtime=0))
    truth[name] = dict(more, **({'rows': [''.join('.' if k is None else k for k in r) for r in g]} if g else {}))
if __name__ == '__main__':
    g = yoke(); f = yoke(38, 21, 5)
    save('yoke', draw(g, 24, thick=21), g)
    save('yoke-open', draw(g, 22, lines_outside=False), g, open=True)
    save('yoke-font', draw(g, 20, font=True), g)
    save('yoke-small', draw(g, 13), g)
    save('yoke-photo', rough(draw(f, 23, thick=17)), f)
    # symbols on coloured squares, with numbers in the margin and a full row of X's at the bottom
    t = [['x' if (r == 19 or (r + c) % 3 == 0) else ' ' for c in range(24)] for r in range(20)]
    save('numbers', draw(t, 22, numbers=True), t)
    im, items = key(); save('key', im, items=items)
    im, items = key(boxed=False); save('key-bare', im, items=items)
    json.dump(truth, open(os.path.join(OUT, 'truth.json'), 'w'))
    print({n: os.path.getsize(os.path.join(OUT, n)) for n in sorted(os.listdir(OUT))})
