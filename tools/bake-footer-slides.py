"""Resizes the ten footer slideshow photos (no colour grade; the footer darkens them in CSS so the text stays readable).
Writes assets/footer/fN.webp (wide) and fN-m.webp (a portrait crop for phones).

  python3 tools/bake-footer-slides.py <folder with the 10 images, named 01.webp ... 10.webp>
"""
import sys, glob, os
from PIL import Image

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'footer')
os.makedirs(OUT, exist_ok=True)
FOCUS = [.45, .55, .50, .55, .50, .50, .30, .50, .50, .35]   # where the subject sits across the picture, for the phone crop
files = sorted(glob.glob(os.path.join(SRC, '*.webp')))
assert len(files) == len(FOCUS), f'expected {len(FOCUS)} images, found {len(files)}'
for n, (f, fx) in enumerate(zip(files, FOCUS), 1):
    im = Image.open(f).convert('RGB')
    w, h = im.size
    im.save(os.path.join(OUT, f'f{n}.webp'), 'WEBP', quality=72, method=6)
    cw = round(h * 9 / 16)
    x0 = max(0, min(w - cw, round(fx * w - cw / 2)))
    im.crop((x0, 0, x0 + cw, h)).resize((600, 1067), Image.LANCZOS).save(os.path.join(OUT, f'f{n}-m.webp'), 'WEBP', quality=66, method=6)
    print(n, os.path.getsize(os.path.join(OUT, f'f{n}.webp')) // 1024, 'KB', os.path.getsize(os.path.join(OUT, f'f{n}-m.webp')) // 1024, 'KB (phone)')
