# Ferretti & Figlia — bakery site

Static site: one `index.html`, served as it is (GitHub Pages). The page's scripts are bundled by a small build step, so
**after changing anything in `assets/shop`, `assets/3d/vetrina/*.js` or `assets/app-entry.js`, run:**

    cd tools && npm install   # once
    npm run build             # bundles the scripts into assets/dist/ and points index.html at them

Other tools (all in `tools/`):
- `npm run models`  — rebuilds the compressed dish models in `assets/3d/m/{full,lite,mini}` from the originals in `assets/3d/NN-name/model/`.
- `python3 tools/bake-hero.py` — bakes the hero photo (colour grade + film grain) into `assets/hero-bg.webp` / `hero-bg-m.webp`.
- `tools/compare.html` — side-by-side look of the model sizes (`?d=tartufo`).
- Card placement of each dish is stored in `assets/3d/vetrina/card-layout.js` (how to regenerate: see the dev tool at the bottom of `card-dishes.js`).

How it stays fast: dish models are meshopt-compressed in three sizes (phones get `mini`), card pictures are only as big as the card,
the river draws straight to two canvases and lowers its own quality on slow devices, fonts are self-hosted, one hashed script.
Every pixel size in the CSS is `calc(Npx*var(--u))`; `--u` is 1 up to laptop size and steps up on big monitors and TVs (write new sizes the same way).
