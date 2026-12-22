"""Bakes the hero photo: the colour grade the page used to apply with a CSS filter, plus real film grain, into one WebP.
The browser then paints one plain image instead of running a filter and a blend layer over a full-screen photo.
(The dark gradient over it stays in CSS, so its strength is still a one-line change.)

    python3 tools/bake-hero.py            # reads assets/hero-bg-berries.jpg, writes assets/hero-bg.webp
Change SAT / CON / BRI / GRAIN below and run it again.
"""
import numpy as np, cv2, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'assets', 'hero-bg-berries.jpg')
OUT = os.path.join(HERE, '..', 'assets', 'hero-bg.webp')
SAT, CON, BRI = 1.22, 1.03, 0.98     # the CSS filter that used to run in the browser: saturate / contrast / brightness
GRAIN = 0.045                        # grain strength (1.0 = full white); 0.03 subtle .. 0.07 heavy
SCALE = 1.25                         # a little more resolution than the photo has, so the grain is crisp at normal screen sizes

im = Image.open(SRC).convert('RGB')
im = im.resize((round(im.width * SCALE), round(im.height * SCALE)), Image.LANCZOS)
a = np.asarray(im).astype(np.float32) / 255

s = SAT   # CSS saturate()
m = np.array([[.213 + .787 * s, .715 - .715 * s, .072 - .072 * s],
              [.213 - .213 * s, .715 + .285 * s, .072 - .072 * s],
              [.213 - .213 * s, .715 - .715 * s, .072 + .928 * s]], np.float32)
a = np.clip(a @ m.T, 0, 1)
a = np.clip((a - .5) * CON + .5, 0, 1) * BRI

rng = np.random.default_rng(11)
def noise(sig):
    n = cv2.GaussianBlur(rng.normal(0, 1, a.shape[:2]).astype(np.float32), (0, 0), sig)
    return n / n.std()
lum = noise(.65)                                   # grey grain, ~1.5 px specks
chroma = [noise(.8) for _ in range(3)]             # a touch of colour in it, like film
L = a.mean(axis=2)
w = (1 - 0.65 * (2 * L - 1) ** 2)[..., None]       # strongest in the midtones, quieter in the darkest and brightest bits
g = (lum[..., None] * 0.85 + np.stack(chroma, -1) * 0.25) * GRAIN * w
a = np.clip(a + g, 0, 1)

full = Image.fromarray((a * 255 + .5).astype(np.uint8))
full.save(OUT, 'WEBP', quality=80, method=6)
print(OUT, os.path.getsize(OUT) // 1024, 'KB', full.size)
# phones show only the middle strip of the photo (the page crops it to a tall screen), so they get just that strip
w = 560; x0 = (full.width - w) // 2
OUT_M = os.path.join(HERE, '..', 'assets', 'hero-bg-m.webp')
full.crop((x0, 0, x0 + w, full.height)).save(OUT_M, 'WEBP', quality=80, method=6)
print(OUT_M, os.path.getsize(OUT_M) // 1024, 'KB')
