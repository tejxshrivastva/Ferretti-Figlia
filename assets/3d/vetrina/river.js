// La Vetrina as a river of dishes.
// The section pins to the screen. All 24 dishes ride along an (invisible) wavy path, 5 or 6 on screen at once, each one
// turning on the spot. Scrolling down carries them left to right and new dishes arrive from the left; scrolling back up
// carries them back. A huge block-letter quote stands behind them and changes as each counter reaches the middle.
// When the last dish has had its moment the page moves on to the next section.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DISHES, CATS } from './vetrina-data.js?v=3';
import { rad, clamp, loadEntry, buildDish, addLights } from './dish-core.js?v=9';

const BASE = new URL('../', import.meta.url).href;
const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// one line of words per counter, set in huge letters behind the dishes
const QUOTES = {
  pasticceria: ['BUTTER, PATIENCE', 'AND A LITTLE', 'MORNING LIGHT'],
  torte: ['EVERY CELEBRATION', 'BEGINS WITH', 'A SINGLE SLICE'],
  speciali: ['MADE SLOWLY,', 'MEANT TO BE', 'SHARED'],
  cucina: ['WHERE THERE IS', 'BREAD, THERE', 'IS HOME']
};

const root = document.getElementById('vetrina');
if (root) boot();

function boot() {
  const pin = root.querySelector('.river-pin');
  const quotesEl = root.querySelector('.river-quotes');
  const canvas = root.querySelector('.river-gl');
  const labelEl = root.querySelector('.river-label');
  const countEl = root.querySelector('.river-count');

  const items = DISHES.map((d, i) => ({ d, i, slug: slugify(d.name), dish: null, rot: i * 1.7, hov: 0, sx: 0, sy: 0, sr: 0, show: false }));
  const N = items.length;
  const catIndex = new Map(CATS.map((c, i) => [c.key, i]));

  const linkList = root.querySelector('#river-links');
  if (linkList) items.forEach(it => { const li = document.createElement('li'); li.innerHTML = '<a href="#/product/' + it.slug + '"></a>'; li.firstChild.textContent = it.d.name; linkList.appendChild(li); });

  /* ---------- the quotes ---------- */
  const quotes = CATS.map(c => {
    const el = document.createElement('blockquote');
    el.className = 'river-q';
    const lines = QUOTES[c.key].map(txt => {
      const ln = document.createElement('div');
      ln.className = 'ln';
      const inner = document.createElement('span');
      inner.className = 'ln-in';
      [...txt].forEach((ch, k) => {
        const s = document.createElement('span');
        s.className = ch === ' ' ? 'l sp' : 'l';
        s.textContent = ch;
        s.style.setProperty('--k', k);
        inner.appendChild(s);
      });
      ln.appendChild(inner);
      el.appendChild(ln);
      return ln;
    });
    el.setAttribute('aria-label', QUOTES[c.key].join(' '));
    quotesEl.appendChild(el);
    return { key: c.key, el, lines };
  });
  function fit() {
    const vw = pin.clientWidth, vh = pin.clientHeight;
    quotes.forEach(q => {
      q.el.style.fontSize = '100px';
      const w = Math.max(...q.lines.map(l => l.firstChild.scrollWidth), 1);
      const size = Math.min(100 * (vw * 0.94) / w, (vh * 0.7) / (q.lines.length * 0.9));
      q.el.style.fontSize = size.toFixed(1) + 'px';
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  /* ---------- WebGL ---------- */
  const FOV = 24, CAM_Z = 14;
  let renderer = null, scene, camera, visW = 8, visH = 5, W = 1, H = 1, narrow = false, glOK = false;
  function initGL() {
    if (renderer) return glOK;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { return false; }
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
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    glOK = true;
    resize();
    return true;
  }
  function sizeDish(it) {
    if (!it.dish) return;
    const wide = it.dish.radius * 2, tall = it.dish.height;
    it.k = Math.min(visW * (narrow ? 0.38 : 0.2) / wide, visH * (narrow ? 0.24 : 0.36) / tall);
  }
  function setHeight() { root.style.height = Math.round(H + layout().max * H * 0.27) + 'px'; }   // about a quarter of a screen of scrolling per dish
  function resize() {
    W = pin.clientWidth; H = pin.clientHeight;
    narrow = W / H < 0.85;
    fit();
    setHeight();
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2));
    visW = visH * camera.aspect;
    items.forEach(sizeDish);
    setHeight();
  }

  /* ---------- loading: whatever is needed soonest first ---------- */
  let Ts = 0, loading = 0, started = false;
  async function loadOne(it) {
    it.loading = true; loading++;
    try {
      const file = it.d.model.split('/').pop();
      const entry = await loadEntry(BASE, { model: 'lite/' + file, rot: it.d.rot });
      const dd = buildDish(entry, it.d, 1, 20);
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
        .sort((a, b) => Math.abs(a.i - (Ts + 1)) - Math.abs(b.i - (Ts + 1)))[0];
      if (!want) return;
      loadOne(want);
    }
  }
  function start() { if (started) return; started = true; if (initGL()) pump(); }

  /* ---------- pointer: hover and click on a dish ---------- */
  let px = -1e4, py = -1e4, hover = null;
  pin.addEventListener('pointermove', e => { const r = pin.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; }, { passive: true });
  pin.addEventListener('pointerleave', () => { px = py = -1e4; });
  pin.addEventListener('click', e => {
    const r = pin.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const hit = pick(x, y);
    if (hit) location.hash = '#/product/' + hit.slug;
  });
  function pick(x, y) {
    let best = null, bd = 1e9;
    for (const it of items) {
      if (!it.show) continue;
      const d = Math.hypot(x - it.sx, y - it.sy);
      if (d < it.sr && d < bd) { best = it; bd = d; }
    }
    return best;
  }

  /* ---------- one frame ---------- */
  let prevT = 0, lastCat = -1, lastIdx = -1, label = '';
  function layout() {
    const L = narrow
      ? { sp: 0.36, uR: 0.33, amp: 0.2, lam: 1.15 }
      : { sp: 0.2, uR: 0.4, amp: 0.17, lam: 1.25 };
    L.max = N - 1 - (L.uR + 0.55) / L.sp;          // the film stops when the last dishes are all on screen
    return L;
  }
  function frame(t) {
    const dt = clamp((t - prevT) / 1000, 0.001, 0.05); prevT = t;
    const r = root.getBoundingClientRect();
    const P = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
    const L = layout();
    const target = P * L.max;
    const prev = Ts;
    Ts = reduced ? target : Ts + (target - Ts) * (1 - Math.exp(-dt * 9));
    const vel = (Ts - prev) / dt;
    const phi = Ts * 0.45;                           // the wave slowly changes shape as you go

    hover = glOK ? pick(px, py) : null;
    canvas.style.cursor = '';
    pin.style.cursor = hover ? 'pointer' : '';

    if (glOK) {
      for (const it of items) {
        const dd = it.dish; if (!dd) continue;
        const u = L.uR + (Ts - it.i) * L.sp;          // where along the screen (0 = middle) this dish is
        const edge = 1 - smooth(0.44, 0.72, Math.abs(u));
        it.show = edge > 0.02;
        dd.root.visible = it.show;
        if (!it.show) continue;
        const arg = TAU * u / L.lam + phi;
        const y = L.amp * visH * Math.sin(arg);
        const slope = L.amp * visH * Math.cos(arg) * TAU / (L.lam * visW);
        it.hov += ((hover === it ? 1 : 0) - it.hov) * Math.min(1, dt * 9);
        const s = it.k * edge * (1 + 0.1 * it.hov);
        dd.root.scale.setScalar(s);
        dd.root.position.set(u * visW, y, 0);
        it.rot += dt * (reduced ? 0 : 0.55 + Math.abs(vel) * 1.4 + it.hov * 1.2);
        dd.spin.rotation.y = it.rot;
        dd.tilt.rotation.z = -Math.atan(slope) * 0.45;
        it.sx = (u + 0.5) * W; it.sy = (0.5 - y / visH) * H;
        it.sr = dd.radius * s * (W / visW) * 1.05;
      }
      renderer.render(scene, camera);
    }

    // which dish is in the middle decides the quote and the little labels
    const ic = clamp(Math.round(Ts + L.uR / L.sp), 0, N - 1);
    const seen = clamp(Math.floor(Ts + (L.uR + 0.56) / L.sp) + 1, 1, N);
    const ci = catIndex.get(items[ic].d.cat);
    if (ci !== lastCat) {
      lastCat = ci;
      quotes.forEach((q, k) => q.el.setAttribute('data-pos', k < ci ? 'above' : k > ci ? 'below' : 'on'));
    }
    const name = hover ? hover.d.name : CATS[ci].label;
    if (name !== label) { label = name; labelEl.textContent = name; }
    if (seen !== lastIdx) { lastIdx = seen; countEl.textContent = String(seen).padStart(2, '0') + ' / ' + N; }
  }

  /* ---------- run only while the section is on screen ---------- */
  let raf = 0, vis = false;
  const loop = t => { raf = 0; if (!vis || document.hidden) return; frame(t); raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis && !raf) { prevT = performance.now(); raf = requestAnimationFrame(loop); } }).observe(root);
  new IntersectionObserver(es => { if (es[0].isIntersecting) start(); }, { rootMargin: '1600px 0px' }).observe(root);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && vis && !raf) { prevT = performance.now(); raf = requestAnimationFrame(loop); } });
  new ResizeObserver(resize).observe(pin);
  quotes[0].el.setAttribute('data-pos', 'on');
  quotes.slice(1).forEach(q => q.el.setAttribute('data-pos', 'below'));
  fit();
}
