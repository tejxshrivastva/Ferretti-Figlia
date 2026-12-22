"""Bakes the hero slideshow photos: a gentle colour grade (a touch more saturation and contrast, a hair darker) once into the files,
so the browser does no filtering at runtime. Writes assets/hero/hN.webp (wide) and hN-m.webp (a portrait crop for phones).

  python3 tools/bake-hero-slides.py <folder with the 10 source images, in order>
"""
import sys, glob, os
from PIL import Image, ImageEnhance

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'hero')
os.makedirs(OUT, exist_ok=True)
# where the face(s) sit across the picture (0 = left edge, 1 = right edge), so the phone crop keeps them
FOCUS = [.52, .38, .55, .70, .66, .60, .62, .30, .30, .50]
SAT, CON, BRI = 1.12, 1.04, .97

files = sorted(glob.glob(os.path.join(SRC, '*.webp')))
assert len(files) == len(FOCUS), f'expected {len(FOCUS)} images, found {len(files)}'
for n, (f, fx) in enumerate(zip(files, FOCUS), 1):
    im = Image.open(f).convert('RGB')
    im = ImageEnhance.Color(im).enhance(SAT)
    im = ImageEnhance.Contrast(im).enhance(CON)
    im = ImageEnhance.Brightness(im).enhance(BRI)
    w, h = im.size
    im.save(os.path.join(OUT, f'h{n}.webp'), 'WEBP', quality=80, method=6)
    cw = round(h * 9 / 16)
    x0 = max(0, min(w - cw, round(fx * w - cw / 2)))
    m = im.crop((x0, 0, x0 + cw, h)).resize((600, 1067), Image.LANCZOS)
    m.save(os.path.join(OUT, f'h{n}-m.webp'), 'WEBP', quality=68, method=6)
    print(n, os.path.basename(f), os.path.getsize(os.path.join(OUT, f'h{n}.webp')) // 1024, 'KB', os.path.getsize(os.path.join(OUT, f'h{n}-m.webp')) // 1024, 'KB (phone)')
