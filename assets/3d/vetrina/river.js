// La Vetrina as a river of dishes.
// One screen. All 24 dishes drift across it on their own, left to right, scattered at different heights, 5 or 6 on screen at once,
// and the river loops for ever: whatever leaves on the right comes round again on the left. Some dishes stand BEHIND the huge
// block-letter text, some in FRONT of it, each turning on the spot. The river keeps its pace when you point at a dish.
//
// One WebGL renderer draws the dishes twice (the back ones, then the front ones) and copies each picture into its own 2D canvas:
// one under the text, one over it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DISHES } from './vetrina-data.js?v=3';
import { rad, clamp, loadEntry, buildDish, addLights } from './dish-core.js?v=10';

const BASE = new URL('../', import.meta.url).href;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = x => x - Math.floor(x);

// One line of thought that stays for the whole river: a long line, ONE short word set huge in the middle, a long line.
const TEXT = ['Don’t forget to', 'treat yourself', 'to something', 'good today'];   // every line the same size, broken where the phrase breathes
const TEXT_NARROW = ['Don’t', 'forget to', 'treat', 'yourself', 'to something', 'good today'];   // the same words, broken up for a tall phone screen   // the same words, broken up for a tall phone screen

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
  const backCtx = backCv.getContext('2d'), frontCtx = frontCv.getContext('2d');

  // every dish gets its own place in the scatter: height, size, depth (behind or in front of the text), lean
  const items = ORDER.map((nm, i) => {
    const d = DISHES.find(x => x.name === nm);
    const h1 = frac(Math.sin(i * 12.9898 + 1.3) * 43758.5453), h2 = frac(Math.sin(i * 78.233 + 4.1) * 24634.6345), h3 = frac(Math.sin(i * 39.346 + 2.7) * 52331.1237);
    return {
      d, i, slug: slugify(d.name), dish: null, rot: i * 1.7, hov: 0, sx: 0, sy: 0, sr: 0, show: false,
      yf: (frac(i * 0.382 + 0.17) - 0.5) * 0.8,           // height across the screen, -0.4 .. 0.4 of its height
      jx: (h1 - 0.5) * 0.05,                               // a little sideways shuffle
      front: FRONT.has(nm),                                // the ones he likes stand in front of the text, the rest behind it
      spin: 0.35 + h3 * 0.5, lean: (h2 - 0.5) * 0.4, ph: h3 * 6.28
    };
  });
  const N = items.length;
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
  // the middle word is set far bigger than the rest; together they fill the width and never the whole height
  function fit() {
    const vw = pin.clientWidth, vh = pin.clientHeight, nar = vw / vh < 0.85;
    quotes.forEach((q, qi) => {
      const active = (qi === 1) === nar;
      q.el.style.display = active ? '' : 'none';
      if (!active) return;
      q.lines.forEach(l => { l.style.fontSize = '100px'; });
      // one size for every line, with real breathing room: padding left and right, and top and bottom
      const padX = clamp(vw * (nar ? 0.08 : 0.1), 20, 170), padY = Math.max(vh * 0.2, 96);
      let sz = Math.min(...q.lines.map(l => 100 * (vw - 2 * padX) / Math.max(l.firstChild.scrollWidth, 1)));
      const tall = 1.08 * q.lines.length * sz, cap = vh - 2 * padY;
      if (tall > cap) sz *= cap / tall;
      q.lines.forEach(l => { l.style.fontSize = sz.toFixed(1) + 'px'; });
    });
  }
  if (document.fonts) { document.fonts.load('1em "Bowlby One"').then(fit, () => {}); document.fonts.ready.then(fit); }

  /* ---------- WebGL (offscreen; the pictures are copied into the two canvases) ---------- */
  const FOV = 24, CAM_Z = 14;
  let renderer = null, scene, camera, visW = 8, visH = 5, W = 1, H = 1, narrow = false, glOK = false;
  function initGL() {
    if (renderer) return glOK;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return false; }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    addLights(scene);
    camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
    camera.position.set(0, 0, CAM_Z);
    camera.lookAt(0, 0, 0);
    renderer.domElement.addEventListener('webglcontextlost', e => e.preventDefault());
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
    if (!renderer) return;
    const pr = Math.min(devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    backCv.width = frontCv.width = renderer.domElement.width;
    backCv.height = frontCv.height = renderer.domElement.height;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2));
    visW = visH * camera.aspect;
    items.forEach(sizeDish);
  }

  /* ---------- loading: whatever is needed soonest first ---------- */
  let Ts = 0, loading = 0, started = false;
  // where a dish sits along the loop (0 = the right-hand end of the stack, negative = further left); wraps round the 24
  const slot = i => { const dlo = layout().dlo; return ((((Ts - i - dlo) % N) + N) % N) + dlo; };
  async function loadOne(it) {
    it.loading = true; loading++;
    try {
      const file = it.d.model.split('/').pop();
      const entry = await loadEntry(BASE, { model: 'lite/' + file, rot: it.d.rot });
      const dd = buildDish(entry, it.d, 1.2, 20);
      dd.root.visible = false;
      scene.add(dd.root);
      it.dish = dd;
      sizeDish(it);
    } catch (e) { it.failed = true; }
    loading--; it.loading = false;
    pump();
  }
  function pump() {
    if (!glOK) return;
    while (loading < 3) {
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
  function draw(front) {
    for (const it of items) if (it.dish) it.dish.root.visible = it.show && it.front === front;
    renderer.render(scene, camera);
    const ctx = front ? frontCtx : backCtx;
    ctx.clearRect(0, 0, frontCv.width, frontCv.height);
    ctx.drawImage(renderer.domElement, 0, 0);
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
        const u = L.uR + slot(it.i) * L.sp + it.jx;  // where across the screen (0 = middle) this dish is
        const edge = 1 - smooth(0.44, 0.72, Math.abs(u));
        it.show = edge > 0.02;
        if (!it.show) { dd.root.visible = false; continue; }
        const y = (it.yf * 0.66 - 0.02 + Math.sin(Ts * 0.6 + it.ph) * 0.025 + (reduced ? 0 : Math.sin(t * 0.0006 + it.ph) * 0.012)) * visH;
        it.hov += ((hover === it ? 1 : 0) - it.hov) * Math.min(1, dt * 9);
        const s = it.k * edge * (1 + 0.1 * it.hov);
        dd.root.scale.setScalar(s);
        dd.root.position.set(u * visW, y, it.front ? 0.4 : -0.4);
        it.rot += dt * (reduced ? 0 : it.spin + Math.abs(vel) * 1.2 + it.hov * 1.2);
        dd.spin.rotation.y = it.rot;
        dd.tilt.rotation.z = it.lean;
        it.sx = (u + 0.5) * W; it.sy = (0.5 - y / visH) * H;
        it.sr = dd.radius * s * (W / visW) * 1.05;
      }
      draw(false);
      draw(true);
    }
  }

  /* ---------- run only while the section is on screen ---------- */
  let raf = 0, vis = false;
  const loop = t => { raf = 0; if (!vis || document.hidden) return; frame(t); raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis && !raf) { prevT = performance.now(); raf = requestAnimationFrame(loop); } }).observe(root);
  new IntersectionObserver(es => { if (es[0].isIntersecting) start(); }, { rootMargin: '1600px 0px' }).observe(root);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && vis && !raf) { prevT = performance.now(); raf = requestAnimationFrame(loop); } });
  new ResizeObserver(resize).observe(pin);
  new IntersectionObserver(es => { if (es[0].isIntersecting) quotes.forEach(q => q.el.setAttribute('data-pos', 'on')); }).observe(root);   // the letters rise in once
  fit();
}
