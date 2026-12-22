// La Vetrina as a river of dishes.
// One screen. All 24 dishes drift across it on their own, left to right, scattered at different heights, 5 or 6 on screen at once,
// and the river loops for ever: whatever leaves on the right comes round again on the left. Some dishes stand BEHIND the huge
// block-letter text, some in FRONT of it, each turning on the spot. The river keeps its pace when you point at a dish.
//
// Two WebGL canvases, one under the text and one over it, each drawn straight to the screen by its own renderer (the back dishes in one,
// the front dishes in the other), so nothing has to be copied every frame. A small governor lowers the picture quality by itself if a
// device cannot keep up.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DISHES, BASE3D, scaleU } from './vetrina-data.js';
import { rad, clamp, loadEntry, buildDish, addLights, cardModel, LOW } from './dish-core.js';

const BASE = BASE3D;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = x => x - Math.floor(x);

// One line of thought that stays for the whole river: a long line, ONE short word set huge in the middle, a long line.
const TEXT = ['Don’t forget to treat yourself to something good today'];   // one quiet line
const TEXT_NARROW = ['Don’t forget to treat yourself', 'to something good today'];   // two lines on a tall phone screen, so it stays readable

// The order the dishes ride in, and which layer each one rides on, from Tejas's picks. Front = the 14 he likes (all the cheesecakes and the
// croissant, the cannolo, the dark chocolate cake...). Back = the 10 he likes less; the yellow dome, babà, bread loaf, spaghetti and arancino
// are the very last five. Front and back alternate so the text always has dishes both over and under it.
const FRONT = new Set([
  'Velluto di Fragola', 'Velluto ai Mirtilli', 'Velluto di New York', 'Velluto allo Speculoos', 'Cornetto Dorato',
  'Il Gattopardo', 'Notte di Cioccolato', 'Festa di San Giuseppe', 'Tiramisù del Risveglio', 'Il Panino di Capri',
  'Stella di Verona', 'Limone d’Amalfi', 'Domenica a Firenze', 'Lasagna della Casa'
]);
const ORDER = [
  'Velluto di Fragola', 'Cornetto Dorato', 'Conchiglia di Napoli',
  'Velluto ai Mirtilli', 'Velluto di New York', 'Gioiello di Palermo',
  'Velluto allo Speculoos', 'Festa di San Giuseppe', 'Tartufo di Pizzo',
  'Tiramisù del Risveglio', 'Il Panino di Capri', 'Nuvola alla Crema',
  'Il Gattopardo', 'Stella di Verona', 'Focaccia dell’Alba',
  'Notte di Cioccolato', 'Limone d’Amalfi', 'Delizia di Sorrento',
  'Domenica a Firenze', 'Lasagna della Casa', 'Il Re di Napoli',
  'Pane del Cuore', 'Domenica a Napoli', 'Sole di Catania'
];

const root = document.getElementById('vetrina');
if (root) boot();

function boot() {
  const pin = root.querySelector('.river-pin');
  const quotesEl = root.querySelector('.river-quotes');
  const backCv = root.querySelector('.river-back');
  const frontCv = root.querySelector('.river-front');

  // every dish gets its own place in the scatter: height, size, depth (behind or in front of the text), lean
  const items = ORDER.map((nm, i) => {
    const d = DISHES.find(x => x.name === nm);
    const h1 = frac(Math.sin(i * 12.9898 + 1.3) * 43758.5453), h2 = frac(Math.sin(i * 78.233 + 4.1) * 24634.6345), h3 = frac(Math.sin(i * 39.346 + 2.7) * 52331.1237);
    return {
      d, i, slug: slugify(d.name), dish: null, rot: i * 1.7, hov: 0, sx: 0, sy: 0, sr: 0, show: false,
      yf: (frac(i * 0.382 + 0.17) - 0.5) * 0.8,           // height across the screen, -0.4 .. 0.4 of its height
      jx: (h1 - 0.5) * 0.05,                               // a little sideways shuffle
      front: FRONT.has(nm),                                // the ones he likes stand in front of the text, the rest behind it
      spin: 0.35 + h3 * 0.5, lean: (h2 - 0.5) * 0.4, ph: h3 * 6.28, dep: h1
    };
  });
  const N = items.length;
  // a small label that follows the dish you point at: its name and price
  const tip = document.createElement('div'); tip.className = 'river-tip'; tip.setAttribute('aria-hidden', 'true'); pin.appendChild(tip);
  let tipFor = null;
    const linkList = root.querySelector('#river-links');
  if (linkList) items.forEach(it => { const li = document.createElement('li'); li.innerHTML = '<a href="#/product/' + it.slug + '"></a>'; li.firstChild.textContent = it.d.name; linkList.appendChild(li); });

  /* ---------- the text ---------- */
  function buildQuote(lines) {
    const el = document.createElement('blockquote');
    el.className = 'river-q';
    const els = lines.map((txt, li) => {
      const ln = document.createElement('div');
      ln.className = 'ln ln' + li;
      const inner = document.createElement('span');
      inner.className = 'ln-in';
      [...txt].forEach((ch, k) => {
        const sp = document.createElement('span');
        sp.className = ch === ' ' ? 'l sp' : 'l';
        sp.textContent = ch;
        sp.style.setProperty('--k', k + li * 6);
        inner.appendChild(sp);
      });
      ln.appendChild(inner);
      el.appendChild(ln);
      return ln;
    });
    el.setAttribute('aria-label', lines.join(' '));
    el.setAttribute('data-pos', 'below');
    quotesEl.appendChild(el);
    return { el, lines: els, mid: lines.length >> 1 };
  }
  const quotes = [buildQuote(TEXT), buildQuote(TEXT_NARROW)];
  let txtHalf = 0;        // half the height of the text block in pixels: the dishes keep clear of it
  // the middle word is set far bigger than the rest; together they fill the width and never the whole height
  function fit() {
    const vw = pin.clientWidth, vh = pin.clientHeight, nar = vw / vh < 0.85;
    quotes.forEach((q, qi) => {
      const active = (qi === 1) === nar;
      q.el.style.display = active ? '' : 'none';
      if (!active) return;
      q.lines.forEach(l => { l.style.fontSize = '100px'; });
      // one size for every line, with real breathing room: padding left and right, and top and bottom
      const U = scaleU(), padX = clamp(vw * (nar ? 0.08 : 0.1), 20 * U, 170 * U), padY = Math.max(vh * 0.2, 96 * U);
      let sz = Math.min(...q.lines.map(l => 100 * (vw - 2 * padX) / Math.max(l.firstChild.scrollWidth, 1)));
      const tall = 1.08 * q.lines.length * sz, cap = vh - 2 * padY;
      if (tall > cap) sz *= cap / tall;
      sz = Math.min(sz, vh * (nar ? 0.034 : 0.044));      // the text is small, a quiet line in the middle; the dishes flow above and below it
      txtHalf = 0.58 * q.lines.length * sz;               // (one line pitch is about 1.16 em)
      q.lines.forEach(l => { l.style.fontSize = sz.toFixed(1) + 'px'; });
    });
  }
  if (document.fonts) { document.fonts.load('600 1em "Cormorant Garamond"').then(fit, () => {}); document.fonts.ready.then(fit); }

  /* ---------- WebGL: one renderer per layer, each drawing into its own canvas ---------- */
  const FOV = 24, CAM_Z = 14;
  let back = null, front = null, visW = 8, visH = 5, W = 1, H = 1, narrow = false, glOK = false, started = false;
  const Q = { scale: 1, skip: false };          // the governor: picture scale (1 = full) and "draw every other frame"
  function makeLayer(cv) {
    const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    addLights(scene);
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
    camera.position.set(0, 0, CAM_Z);
    camera.lookAt(0, 0, 0);
    cv.addEventListener('webglcontextlost', e => e.preventDefault());
    return { renderer, scene, camera, busy: false };
  }
  function initGL() {
    if (back) return glOK;
    try { back = makeLayer(backCv); front = makeLayer(frontCv); } catch (e) { back = front = null; return false; }
    glOK = true;
    resize();
    return true;
  }
  function sizeDish(it) {
    if (!it.dish) return;
    // every dish was built to look the same size (dish-core), so one number sizes them all; only the extremes are held back
    const wide = it.dish.radius * 2, tall = it.dish.height;
    const kw = visW * (narrow ? 0.3 : 0.19), kh = visH * (narrow ? 0.2 : 0.31);
    it.k = Math.min(kw / 1.2 * 1.1, 1.3 * Math.min(kw / wide, kh / tall)) * (it.front ? 1.05 : 0.95);
  }
  function resize() {
    W = pin.clientWidth; H = pin.clientHeight;
    narrow = W / H < 0.85;
    fit();
    if (!back) return;
    const pr = Math.max(0.5, Math.min(devicePixelRatio || 1, 1.5) * Q.scale);
    for (const L of [back, front]) {
      L.renderer.setPixelRatio(pr);
      L.renderer.setSize(W, H, false);
      L.camera.aspect = W / H;
      L.camera.updateProjectionMatrix();
    }
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2));
    visW = visH * (W / H);
    items.forEach(sizeDish);
  }

  /* ---------- loading: whatever is needed soonest first ---------- */
  let Ts = 0, loading = 0;
  // where a dish sits along the loop (0 = the right-hand end of the stack, negative = further left); wraps round the 24
  const slot = i => { const dlo = layout().dlo; return ((((Ts - i - dlo) % N) + N) % N) + dlo; };
  async function loadOne(it) {
    it.loading = true; loading++;
    try {
      const entry = await loadEntry(BASE, { model: cardModel(it.d), rot: it.d.rot });
      const dd = buildDish(entry, it.d, 1.2, 20);
      dd.root.visible = false;
      (it.front ? front : back).scene.add(dd.root);
      it.dish = dd;
      sizeDish(it);
    } catch (e) { it.failed = true; }
    loading--; it.loading = false;
    pump();
  }
  function pump() {
    if (!glOK) return;
    while (loading < (LOW ? 2 : 3)) {
      const want = items.filter(x => !x.dish && !x.loading && !x.failed)
        .sort((a, b) => Math.abs(slot(a.i) + 2.5) - Math.abs(slot(b.i) + 2.5))[0];
      if (!want) return;
      loadOne(want);
    }
  }
  function start() { if (started) return; started = true; if (initGL()) pump(); }

  /* ---------- pointer: hover and click on a dish (front ones win) ---------- */
  let px = -1e4, py = -1e4, hover = null;
  pin.addEventListener('pointermove', e => { const r = pin.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; }, { passive: true });
  pin.addEventListener('pointerleave', () => { px = py = -1e4; });
  pin.addEventListener('click', e => {
    const r = pin.getBoundingClientRect();
    const hit = pick(e.clientX - r.left, e.clientY - r.top);
    if (hit) location.hash = '#/product/' + hit.slug;
  });
  function pick(x, y) {
    let best = null, bd = 1e9;
    for (const it of items) {
      if (!it.show) continue;
      const d = Math.hypot(x - it.sx, y - it.sy) - (it.front ? 12 : 0);
      if (d < it.sr && d < bd) { best = it; bd = d; }
    }
    return best;
  }

  /* ---------- one frame ---------- */
  let prevT = 0, slow = 0;
  function layout() {
    const L = narrow ? { sp: 0.36, uR: 0.33 } : { sp: 0.19, uR: 0.4 };
    L.dlo = -((0.74 + L.uR) / L.sp) - 1;           // the far-left end of the loop: where a dish waits before it slides in
    return L;
  }
  function draw(L, isFront) {
    let any = false;
    for (const it of items) if (it.dish && it.front === isFront) { it.dish.root.visible = it.show; if (it.show) any = true; }
    if (!any && !L.busy) return;      // nothing here now and nothing left on the canvas to clear
    L.busy = any;
    L.renderer.render(L.scene, L.camera);
  }
  function frame(t) {
    const dt = clamp((t - prevT) / 1000, 0.001, 0.05); prevT = t;
    const L = layout();
    const speed = reduced ? 0 : 0.9;      // dishes per second; the river never slows down, even while you point at a dish
    const prev = Ts;
    Ts += speed * dt;
    const vel = (Ts - prev) / dt;

    hover = glOK ? pick(px, py) : null;
    slow += ((hover ? 1 : 0) - slow) * Math.min(1, dt * 4);
    pin.style.cursor = hover ? 'pointer' : '';

    if (glOK) {
      for (const it of items) {
        const dd = it.dish; if (!dd) continue;
        const u = L.uR + slot(it.i) * L.sp + it.jx + Math.sin(Ts * 0.17 + it.ph) * 0.03;  // where across the screen (0 = middle) this dish is; each drifts a little against the others
        const edge = 1 - smooth(0.44, 0.72, Math.abs(u));
        it.show = edge > 0.02;
        if (!it.show) { dd.root.visible = false; continue; }
        it.hov += ((hover === it ? 1 : 0) - it.hov) * Math.min(1, dt * 9);
        // two lanes, one above the text and one below it, dishes taking them in turn; a dish is kept inside its lane (shrunk if the lane is short)
        // so it can never touch the text, whatever the screen shape
        const s0 = it.k * edge * (1 + 0.1 * it.hov) * (0.88 + 0.24 * it.dep);         // some dishes sit nearer the camera (a touch bigger)
        const unit = (dd.height / 2 + 0.4 * dd.radius) * 1.1;          // half the dish's height at scale 1, with its lean and nod
        const lo = txtHalf / H * visH + 0.04 * visH, hi = Math.min(0.5 * visH * 0.97, lo + 0.34 * visH);   // the two rows stay close to the text: each lane is only about one dish tall
        const s = Math.max(0.0001, Math.min(s0, (hi - lo) / (2 * unit)));
        const ext = unit * s;
        const lane = reduced ? frac(it.i * 0.382 + 0.17) : 0.5 + 0.5 * Math.sin(Ts * (0.55 + 0.5 * it.dep) + it.ph);   // each dish swoops up and down across its lane as it travels
        const y = ((it.i & 1) ? -1 : 1) * (lo + ext + lane * Math.max(0, hi - lo - 2 * ext));
        dd.root.scale.setScalar(s);
        dd.root.position.set(u * visW, y, it.front ? 0.4 : -0.4);
        it.rot += dt * (reduced ? 0 : it.spin + Math.abs(vel) * 1.2 + it.hov * 1.2);
        dd.spin.rotation.y = it.rot;
        dd.tilt.rotation.z = it.lean;
        dd.tilt.rotation.x = reduced ? 0 : Math.sin(Ts * 0.45 + it.ph * 1.3) * 0.38;   // a slow nod, so you see the tops and undersides
        it.sx = (u + 0.5) * W; it.sy = (0.5 - y / visH) * H;
        it.sr = dd.radius * s * (W / visW) * 1.05;
      }
      if (hover !== tipFor) { tipFor = hover; if (hover) tip.textContent = hover.d.name + '  ·  $' + hover.d.price; tip.classList.toggle('on', !!hover); }
      if (hover) tip.style.transform = 'translate(' + Math.round(hover.sx) + 'px,' + Math.round(clamp(hover.sy + hover.sr + 10, 8, H - 40)) + 'px) translateX(-50%)';
      draw(back, false);
      draw(front, true);
    }
  }

  /* ---------- run only while the section is on screen ---------- */
  // The governor: every 1.5 s, if frames are taking longer than ~26 ms on average, the picture drops a size (down to 0.6x), and if it is
  // still too slow after that, the river is drawn every other frame. It only ever goes down (no flip-flopping). Add ?gov=0 to switch it off.
  const GOV = !location.search.includes('gov=0');
  let raf = 0, vis = false, lastRaf = 0, winT = 0, winN = 0, tick = 0;
  function govern(t) {
    if (lastRaf) { winT += Math.min(t - lastRaf, 250); winN++; }
    lastRaf = t;
    if (!GOV || winT < 1500) return;
    const avg = winT / winN; winT = winN = 0;
    if (avg > 26) {
      if (Q.scale > 0.65) { Q.scale = Math.max(0.6, Q.scale * 0.8); resize(); }
      else Q.skip = true;
    }
  }
  const loop = t => {
    raf = 0; if (!vis || document.hidden) return;
    raf = requestAnimationFrame(loop);
    govern(t);
    if (Q.skip && (++tick & 1)) return;
    frame(t);
  };
  const wake = () => { prevT = performance.now(); lastRaf = 0; winT = winN = 0; if (!raf) raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis && !raf) wake(); }).observe(root);
  // the dishes start loading a moment after the page itself has finished, so the first screen gets the whole connection
  const quiet = new Promise(res => {
    const go = () => (window.requestIdleCallback ? requestIdleCallback(res, { timeout: 1500 }) : setTimeout(res, 300));
    document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true });
  });
  // the dishes (several MB) are fetched when the section first comes into view, not while the visitor is still looking at the hero.
  // A visitor who lingers on a fast, unmetered connection gets them quietly prefetched after a few seconds.
  new IntersectionObserver(es => { if (es[0].isIntersecting) quiet.then(start); }, { rootMargin: '0px 0px -24px 0px' }).observe(root);   // (-24px: the river sits flush under the hero, and an edge that merely touches counts as visible)
  const net = navigator.connection || {};
  if (!net.saveData && (!net.effectiveType || net.effectiveType === '4g') && !LOW) quiet.then(() => setTimeout(start, 6000));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && vis && !raf) wake(); });
  new ResizeObserver(resize).observe(pin);
  new IntersectionObserver(es => { if (es[0].isIntersecting) quotes.forEach(q => q.el.setAttribute('data-pos', 'on')); }).observe(root);   // the letters rise in once
  fit();
}
