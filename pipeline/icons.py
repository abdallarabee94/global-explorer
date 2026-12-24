"""Draws the app icon (a globe with a location point). Pillow only."""
from PIL import Image, ImageDraw
import sys, os
out = sys.argv[1]; S = 2048
g = Image.linear_gradient('L').resize((S * 2, S * 2)).rotate(45, resample=Image.BICUBIC).crop((S // 2, S // 2, S // 2 + S, S // 2 + S))
im = Image.composite(Image.new('RGB', (S, S), '#172350'), Image.new('RGB', (S, S), '#2d5fd8'), g); d = ImageDraw.Draw(im); c = S // 2; r = int(S * .30); w = S // 46; col = '#eef4ff'
d.ellipse([c-r, c-r, c+r, c+r], outline=col, width=w)
d.ellipse([c-r*.45, c-r, c+r*.45, c+r], outline=col, width=w); d.line([c, c-r, c, c+r], fill=col, width=w)
for k in (-.5, 0, .5):
    h = (1-k*k)**.5; d.line([c-r*h, c+r*k, c+r*h, c+r*k], fill=col, width=w)
px, py, q = c + r*.52, c - r*.42, S*.105
d.polygon([(px-q*.86, py+q*.5), (px+q*.86, py+q*.5), (px, py+q*2.1)], fill='#f8bf2c'); d.ellipse([px-q, py-q, px+q, py+q], fill='#f8bf2c'); d.ellipse([px-q*.42, py-q*.42, px+q*.42, py+q*.42], fill='#1d3680')
for n in (192, 512): im.resize((n, n), Image.LANCZOS).save(f'{out}/icon-{n}.png')
if len(sys.argv) > 2:
    for k, n in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
        os.makedirs(f'{sys.argv[2]}/mipmap-{k}', exist_ok=True); im.resize((n, n), Image.LANCZOS).save(f'{sys.argv[2]}/mipmap-{k}/icon.png')
