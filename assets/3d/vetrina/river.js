// La Vetrina as a floating cloud of dishes.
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
      front: false,                                        // set by layoutCloud: dishes nearer than the middle plane draw on the front canvas
      spin: 0.35 + h3 * 0.5, lean: (h2 - 0.5) * 0.4, ph: h3 * 6.28, dep: h1
    };
  });
  const N = items.length;
  let MAXV = reduced ? N : Math.max(8, Math.round(N * 0.66));   // how many dishes are on screen at once; the rest wait their turn (set again by layoutCloud for the screen)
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
      sz = Math.min(sz, vh * (nar ? 0.034 : vh < 560 ? 0.062 : 0.044));      // the text is small, a quiet line in the middle; the dishes flow above and below it
      txtHalf = 0.58 * q.lines.length * sz;               // (one line pitch is about 1.16 em)
      q.lines.forEach(l => { l.style.fontSize = sz.toFixed(1) + 'px'; });
    });
  }
  if (document.fonts) { const refit = () => { fit(); if (W > 50) layoutCloud(); }; document.fonts.load('600 1em "Cormorant Garamond"').then(refit, () => {}); document.fonts.ready.then(refit); }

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
    const kw = narrow ? Math.min(visW * 0.27, visH * 0.14) : visW * 0.19, kh = visH * (narrow ? 0.15 : 0.31);
    it.k = Math.min(kw / 1.2 * 1.1, 1.3 * Math.min(kw / wide, kh / tall)) * 0.74;
  }
  function resize() {
    W = pin.clientWidth; H = pin.clientHeight;
    narrow = W / H < 0.85;
    fit();
    layoutCloud();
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
        .sort((a, b) => (a.prio ?? a.i) - (b.prio ?? b.i))[0];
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
  /* ---------- the cloud: each dish has a fixed spot on the screen and its own depth ---------- */
  // Spots are found by a simple search: scatter candidates, keep those clear of the text and of each other. Positions are in pixels from the middle
  // of the screen; the depth (z) decides the dish's size through perspective, and whether it draws on the back or the front canvas.
  function layoutCloud() {
    const q = quotes.find(x => x.el.style.display !== 'none') || quotes[0];
    const inEl = q && q.lines[0] && q.lines[0].firstChild;
    const tw = inEl ? Math.max(...q.lines.map(l => l.firstChild.getBoundingClientRect().width)) : W * 0.6;
    const hw = tw / 2 + 0.02 * W, hh = Math.max(txtHalf, 10) + 0.02 * H;
    const structured = narrow || H < 560;                 // phones (upright or on their side): an even, mirrored honeycomb; bigger screens: the loose scatter
    const placed = [];
    if (structured) {
      // A hexagonal lattice of spots above and below the text, the same above and below (so the whole thing is symmetric), and never over the words.
      // The spacing comes from how wide a dish can get on this screen, so the dishes never touch each other or the edges.
      const Dmax = (narrow ? Math.min(0.21 * W, 0.112 * H) : 0.19 * W) * 0.98;       // phones: smaller dishes, so many more fit on one screen           // the widest a dish gets, in pixels
      const R = Dmax / 2, safe = 8;
      const cols = Math.max(2, Math.floor((W - 2 * safe - Dmax) / (Dmax * (narrow ? 1.14 : 1.18))) + 1);
      const sx = (W - 2 * safe - Dmax) / (cols - 1), dy = sx * 0.72;
      const y0 = hh + R + 10, yMax = H / 2 - R * 0.8;
      const rows = Math.max(1, Math.floor((yMax - y0) / dy) + 1);
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const n = r % 2 === 0 ? cols : cols - 1;
        for (let c = 0; c < n; c++) {
          const x = (c - (n - 1) / 2) * sx;
          const y = y0 + r * dy;
          const z = ((r + c) % 2 === 0 ? -0.9 : 0.7);        // depth alternates, so the cloud still has some parallax
          const f = 14 / (14 - z);
          for (const sgn of [-1, 1]) grid.push({ x, y: sgn * y, z, f, r: R * f });
        }
      }
      // order the spots so that any first handful is spread over the whole screen (the first dishes to appear take them in this order)
      const order = [grid.reduce((bi, g, i) => (Math.hypot(g.x, g.y) < Math.hypot(grid[bi].x, grid[bi].y) ? i : bi), 0)];
      const left = new Set(grid.keys()); left.delete(order[0]);
      while (left.size) {
        let best = -1, bd = -1;
        for (const i of left) { let d = 1e9; for (const j of order) d = Math.min(d, Math.hypot(grid[i].x - grid[j].x, grid[i].y - grid[j].y)); if (d > bd + 1e-6) { bd = d; best = i; } }
        order.push(best); left.delete(best);
      }
      for (const i of order) placed.push(grid[i]);
      spots = placed;
      MAXV = reduced ? spots.length : Math.max(6, Math.round(spots.length * (narrow ? 0.9 : 0.62)));   // phones: nearly every spot holds a dish at a time
    } else {
      const R0 = 0.135 * H;                                // a dish's rough on-screen radius at the middle depth
      const rnd = i => frac(Math.sin(i * 127.1 + 311.7) * 43758.5453);
      for (let n = 0; n < N; n++) {
        // best-candidate scatter: try a batch of spots (outside the text) and keep the one farthest from the dishes already placed, so they spread evenly
        let c = null, bd = -1;
        for (let j = 0; j < 90; j++) {
          const k = n * 131 + j * 17 + 5;
          const z = (rnd(k * 3 + 1) - 0.62) * 7.5;            // about -4.7 .. +2.8 world units from the middle plane
          const f = 14 / (14 - z);                              // perspective: nearer is bigger
          const r = R0 * f * (0.8 + 0.4 * items[n].dep);
          const x = (rnd(k * 5 + 2) - 0.5) * 2 * Math.max(0, W / 2 - r * 0.85), y = (rnd(k * 7 + 3) - 0.5) * 2 * Math.max(0, H / 2 - r * 0.55 - 36);
          if (Math.abs(x) < hw + r && Math.abs(y) < hh + r) continue;                  // never over the text
          let d = 1e9;
          for (const p of placed) d = Math.min(d, Math.hypot(p.x - x, p.y - y) / (p.r + r));
          if (d > bd) { bd = d; c = { x, y, z, f, r }; }
        }
        if (!c) c = { x: ((n % 6) - 2.5) * W / 6, y: (n < 12 ? -1 : 1) * (hh + R0 * 1.3 + (n % 3) * R0 * 0.6), z: 0, f: 1, r: R0 };   // only on a screen with no room at all
        placed.push(c);
      }
      spots = placed;
      MAXV = reduced ? N : Math.max(8, Math.round(N * 0.66));
    }
    for (let n = 0; n < N; n++) items[n].prio = n < spots.length ? Math.hypot(spots[n].x / W, spots[n].y / H) : 9;
    for (const it of items) {
      if (it.slot === undefined) it.slot = it.i < MAXV && it.i < spots.length ? it.i : -1;
      if (it.slot >= spots.length) { it.slot = -1; if (it.st !== undefined) { it.st = 0; it.next = 0; } }       // the screen has fewer spots now (it was turned or resized)
      if (it.slot >= 0) applySpot(it, it.slot);
    }
  }
  // a dish takes a spot: its place on the screen and its depth (which also decides whether it draws behind or in front of the text)
  let spots = [];
  function applySpot(it, s) {
    const c = spots[s];
    it.slot = s; it.cx = c.x; it.cy = c.y; it.cz = c.z; it.cf = c.f;
    const wantFront = c.z > -0.6;
    if (it.dish && wantFront !== it.front) (wantFront ? front : back).scene.add(it.dish.root);
    it.front = wantFront;
  }
  // a dish that is about to appear takes the free spot that sits farthest from the dishes already on screen (with a little chance in it), so the gaps fill in
  function pickSlot(it) {
    const taken = items.filter(x => x.slot >= 0);
    let best = -1, bs = -1;
    for (let s = 0; s < spots.length; s++) {
      if (taken.some(x => x.slot === s)) continue;
      let d = 1e9;
      for (const x of taken) d = Math.min(d, Math.hypot(spots[s].x - spots[x.slot].x, spots[s].y - spots[x.slot].y) / (spots[s].r + spots[x.slot].r));
      d *= 0.75 + 0.5 * Math.random();
      if (s === it.lastSlot) d *= 0.5;                       // not straight back to the spot it just left
      if (d > bs) { bs = d; best = s; }
    }
    return best;
  }

  function draw(L, isFront) {
    let any = false;
    for (const it of items) if (it.dish && it.front === isFront) { it.dish.root.visible = it.show; if (it.show) any = true; }
    if (!any && !L.busy) return;      // nothing here now and nothing left on the canvas to clear
    L.busy = any;
    L.renderer.render(L.scene, L.camera);
  }
  let tmx = 0, tmy = 0;
  const vec = new THREE.Vector3();
  const tanH = Math.tan(rad(FOV / 2));
  function frame(t) {
    const dt = clamp((t - prevT) / 1000, 0.001, 0.05); prevT = t;
    if (!reduced) Ts += dt;                                  // float time, in seconds

    // the pointer steers the camera a little: through perspective, near dishes shift more than far ones (parallax)
    const nx = px > -1e3 ? clamp(px / W - 0.5, -0.5, 0.5) : 0, ny = py > -1e3 ? clamp(py / H - 0.5, -0.5, 0.5) : 0;
    tmx += (nx - tmx) * Math.min(1, dt * 2.2); tmy += (ny - tmy) * Math.min(1, dt * 2.2);
    // scrolling: arriving from the hero the cloud is far away and drifts in; leaving, it simply scrolls away with the page
    const vhh = window.innerHeight || H, top = root.getBoundingClientRect().top / vhh;
    const enter = clamp(top, 0, 1), exit = clamp(-top, 0, 1);
    const camZ = CAM_Z + 8 * enter * enter;           // (nothing on the way out: no zoom, so the section hands over to the next one as if it were the same page)
    const camYv = -tmy * 1.1;
    for (const L of [back, front]) if (L) {
      L.camera.position.set(tmx * 1.7, camYv, camZ);
      L.camera.lookAt(0, 0, 0);
      L.camera.updateMatrixWorld();
    }

    hover = glOK ? pick(px, py) : null;
    pin.style.cursor = hover ? 'pointer' : '';

    if (glOK) {
      const ppx = W / visW, ppy = H / visH;                  // pixels per world unit on the middle plane
      // Dishes come and go: each pops in, stays a while (longer while you point at it), pops out, and after a short gap another takes a free spot.
      let alive = 0;
      for (const it of items) if (it.st === 1 || it.st === 2) alive++;
      for (const it of items) {
        const dd = it.dish; if (!dd || it.cx === undefined) continue;
        if (it.st === undefined) {
          if (it.i < MAXV) { it.st = 1; it.birth = t + it.i * 45; it.death = reduced ? Infinity : it.birth + 5000 + Math.random() * 7000; alive++; }
          else { it.st = 0; it.slot = -1; it.next = t + 1400 + (it.i - MAXV) * 650; }
        }
        if (it.st === 0) {
          if (t < it.next || alive >= MAXV) { it.show = false; dd.root.visible = false; continue; }
          const sl = pickSlot(it);
          if (sl < 0) { it.show = false; dd.root.visible = false; continue; }
          applySpot(it, sl); it.st = 1; it.birth = t; it.death = t + 5500 + Math.random() * 6500; it.rot += 1.2; alive++;
        }
        if (it.st === 1) {
          if (hover === it) it.death = Math.max(it.death, t + 2500);
          if (t >= it.death) { it.st = 2; it.outT = t; }
        }
        let out = 1;
        if (it.st === 2) {
          const o = clamp((t - it.outT) / 520, 0, 1);
          out = (1 - o) * (1 - o);
          if (o >= 1) { it.lastSlot = it.slot; it.slot = -1; it.st = 0; it.next = t + 900 + Math.random() * 2300; alive--; it.show = false; dd.root.visible = false; it.hov = 0; continue; }
        }
        const k = clamp((t - it.birth) / 1000, 0, 1);
        const c1 = 1.70158, c3 = c1 + 1, pop = (1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)) * out;     // each dish pops in with a little overshoot, and shrinks away on the way out
        it.show = k > 0.004 && out > 0.004;
        if (!it.show) { dd.root.visible = false; continue; }
        it.hov += ((hover === it ? 1 : 0) - it.hov) * Math.min(1, dt * 9);
        const f = 14 / (14 - it.cz);                           // perspective at its depth
        const bob = reduced ? 0 : 1;
        const wx = it.cx / ppx / f + bob * Math.sin(Ts * 0.42 + it.ph) * 0.13;
        const wy = -it.cy / ppy / f + bob * Math.sin(Ts * 0.57 + it.ph * 1.7) * 0.17;
        const s = it.k * (0.88 + 0.24 * it.dep) * (1 + 0.14 * it.hov) * Math.max(pop, 0.0001);
        dd.root.scale.setScalar(s);
        dd.root.position.set(wx, wy, it.cz);
        it.rot += dt * (reduced ? 0 : it.spin * 0.55 + it.hov * 1.6);
        dd.spin.rotation.y = it.rot;
        dd.tilt.rotation.z = it.lean * 0.5;
        // The underside of some models is bare or ugly, so we never show it: every dish leans its TOP towards the camera by more than the angle the camera
        // looks up at it (dishes high on the screen are seen from below, so they lean further), and the spin turns around that leaning axis.
        const elev = Math.atan2(wy - camYv, Math.max(1, camZ - it.cz));
        dd.tilt.rotation.x = clamp(elev + 0.48, 0.34, 1.0) + (reduced ? 0 : Math.sin(Ts * 0.4 + it.ph * 1.3) * 0.05);
        vec.set(wx, wy, it.cz).project(front ? front.camera : back.camera);
        it.sx = (vec.x * 0.5 + 0.5) * W; it.sy = (0.5 - vec.y * 0.5) * H;
        it.sr = dd.radius * s * H / (2 * Math.max(0.5, camZ - it.cz) * tanH) * 1.05;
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
