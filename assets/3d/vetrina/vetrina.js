// La Vetrina: one dish at a time, big, turning on its own (no plate), with the previous and next dish
// peeking in from either side. Every few seconds the ring travels on (the dishes swing round in 3D, spinning),
// and four thin textbook-style label lines point at the food with little facts.
// The dish list and counter tabs live on the left.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATS, DISHES, FEATURED } from './vetrina-data.js?v=3';
import { NOTES } from './vetrina-notes.js?v=1';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights } from './dish-core.js?v=2';

const root = document.getElementById('vetrina');
if (root) init();

function init() {
  const BASE = new URL('../', import.meta.url).href; // the 3d/ folder
  const N = DISHES.length;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = s => root.querySelector(s);
  const stage = $('[data-vt-stage]');
  const tabsEl = $('[data-vt-tabs]');
  const listEl = $('[data-vt-list]');
  const nameEl = $('[data-vt-name]');
  const numEl = $('[data-vt-num]');
  const countEl = $('[data-vt-count]');
  const statusEl = $('[data-vt-status]');
  const hintEl = $('[data-vt-hint]');
  const openEl = $('[data-vt-open]');
  const linesEl = $('[data-vt-lines]');
  const callsEl = $('[data-vt-calls]');
  const tickEl = $('[data-vt-tick]');
  const playEl = $('[data-vt-play]');

  const DWELL = 5500;       // how long one dish stays in front
  const HOLD_AFTER = 9000;  // after you pick something, wait before auto-play resumes
  const TARGET = 2.7;       // the dish's longest side, in world units
    const STEP = 0.55;        // how far round the ring one place is (radians)
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  DISHES.forEach(d => { d.slug = slugify(d.name); });
  const wrap = a => ((a % N) + N) % N;
  const diff = (m, c) => { let x = wrap(m - c); if (x > N / 2) x -= N; return x; };
  const catIdx = key => DISHES.map((d, i) => d.cat === key ? i : -1).filter(i => i >= 0);
  const catOf = i => CATS.find(c => c.key === DISHES[i].cat);
  // two balanced lines for the giant name
  const splitName = s => {
    const w = s.split(' ');
    if (w.length < 2) return [s];
    let best = 1, bd = 1e9;
    for (let k = 1; k < w.length; k++) { const a = w.slice(0, k).join(' ').length, b = w.slice(k).join(' ').length; if (Math.abs(a - b) < bd) { bd = Math.abs(a - b); best = k; } }
    return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
  };

  /* ---------------- The left panel ---------------- */
  tabsEl.innerHTML = CATS.map(c => '<button type="button" class="vt-tab" data-cat="' + c.key + '" aria-pressed="false">' + esc(c.label) + '<sup>' + catIdx(c.key).length + '</sup></button>').join('');
  tickEl.innerHTML = '<div class="vt-tick-in">' + [0, 1].map(() => '<span>' + DISHES.map(d => esc(d.dish).toUpperCase()).join(' <i>✦</i> ') + ' <i>✦</i> </span>').join('') + '</div>';

  let cur = FEATURED >= 0 ? FEATURED : 0;
  let catKey = '';
  let activeSince = performance.now();
  let lastInteract = -1e9;
  let hovering = false;
  let paused = false;
  let items = [];

  function buildList(key) {
    catKey = key;
    listEl.innerHTML = catIdx(key).map(i => '<li><button type="button" class="vt-item" data-i="' + i + '" aria-current="false"><span class="no">' + pad(i + 1) + '</span><span class="nm">' + esc(DISHES[i].name) + '</span><span class="it">' + esc(DISHES[i].dish) + '</span><span class="go" aria-hidden="true">→</span></button></li>').join('');
    items = [...listEl.querySelectorAll('.vt-item')];
    tabsEl.querySelectorAll('.vt-tab').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === key));
    listEl.classList.remove('is-in'); void listEl.offsetWidth; listEl.classList.add('is-in');
  }
  function markActive() {
    if (DISHES[cur].cat !== catKey) buildList(DISHES[cur].cat);
    items.forEach(b => {
      const on = +b.dataset.i === cur;
      b.setAttribute('aria-current', on);
      if (!on) b.style.removeProperty('--p');
    });
    countEl.innerHTML = '<b>' + pad(cur + 1) + '</b> / ' + N;
  }

  const d0 = DISHES[cur];
  function setHead() {
    const d = DISHES[cur];
    const lines = splitName(d.name);
    nameEl.innerHTML = lines.map(l => '<span>' + esc(l) + '</span>').join('');
    const longest = Math.max(...lines.map(l => l.length));
    nameEl.dataset.chars = longest;
    numEl.textContent = pad(cur + 1);
    openEl.href = '#/product/' + d.slug;
    openEl.querySelector('span').textContent = d.dish;
    fitName();
    stage.classList.remove('is-swap'); void stage.offsetWidth; stage.classList.add('is-swap');
  }
  function fitName() {
    const w = stage.clientWidth || 800;
    const chars = +nameEl.dataset.chars || 10;
    nameEl.style.fontSize = Math.round(clamp(w * 0.94 / (chars * 0.5), 40, w * 0.26)) + 'px';
  }

  /* ---------------- 3D ---------------- */
  let started = false, ready = false, visible = false, raf = 0;
  let renderer, scene, camera, blobMat, blobGeo, lemon;
  const view = { d: 10, elev: rad(9), pw: 500, cx: 0, cy: 0, w: 1, h: 1 };
  const inst = new Map();   // dish index -> instance on the ring
  let statusTimer = 0, token = 0, hintGone = false;
  const drag = { down: false, on: false, id: 0, x0: 0, y0: 0, x: 0, t: 0, t0: 0, vel: 0, sv: null };

  function setStatus(t) { statusEl.textContent = t || ''; statusEl.classList.toggle('is-on', !!t); }

  function layout() {
    if (!renderer) return;
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(rad(camera.fov / 2));
    const wide = w >= 700;
    // the dish should be BIG: most of the stage
    const pw = wide ? Math.min(0.6 * w, 0.76 * h) : Math.min(0.8 * w, 0.6 * h);
    view.pw = pw; view.w = w; view.h = h;
    view.d = clamp(TARGET / ((pw / w) * 2 * tanH * camera.aspect), 3, 40);
    const raise = Math.round(h * (wide ? 0.05 : 0.03));
    camera.setViewOffset(w, h, 0, raise, w, h);
    camera.updateProjectionMatrix();
    view.cx = w / 2; view.cy = h / 2 - raise;
    if (scene.fog) { scene.fog.near = view.d - 0.1; scene.fog.far = view.d + 1.9; }
    fitName();
    placeCalls();
    kick();
  }

  // Where one place on the ring sits (o = places away from the front)
  function ringPose(o) {
    const w = view.w, wide = w >= 700;
    const upx = TARGET / view.pw;                       // world units per screen pixel at the front
    const x1 = (wide ? 0.62 : 0.74) * w * upx;          // how far the next dish sits to the side
    const Rr = x1 / Math.sin(STEP);
    const th = clamp(o, -3, 3) * STEP;
    return { x: Rr * Math.sin(th), z: -Rr * (1 - Math.cos(th)), s: 1 - 0.13 * Math.min(Math.abs(o), 1.6) };
  }

  function makeInst(i, entry, startO) {
    const d = DISHES[i];
    const dd = buildDish(entry, d, TARGET, 12);
    const blob = new THREE.Mesh(blobGeo, blobMat.clone());
    blob.rotation.x = -Math.PI / 2;
    blob.renderOrder = 1;
    scene.add(dd.root, blob);
    dd.ground = -(dd.height / 2) - 0.34;
    return Object.assign(dd, { i, blob, o: startO, to: startO, user: Math.random() * 6, spinV: 0, leaving: false, born: performance.now(), wasFront: false, phase: Math.random() * 6 });
  }
  function dropInst(sv) { scene.remove(sv.root, sv.blob); sv.blob.material.dispose(); inst.delete(sv.i); }

  function targetIdx() { return [wrap(cur - 1), cur, wrap(cur + 1)]; }

  function ensure(i, startO) {
    if (inst.has(i) || inst.get(-1 - i)) return;
    inst.set(-1 - i, true); // "loading" marker
    loadEntry(BASE, DISHES[i]).then(entry => {
      inst.delete(-1 - i);
      if (!started || inst.has(i)) return;
      if (!targetIdx().includes(i)) return; // user moved on while it loaded
      const o = diff(i, cur) === 0 && startO === undefined ? 0 : startO;
      const sv = makeInst(i, entry, o === undefined ? diff(i, cur) : o);
      sv.to = diff(i, cur);
      inst.set(i, sv);
      kick();
      if (i === cur) { setStatus(''); showCallsSoon(0); }
    }).catch(() => { inst.delete(-1 - i); if (i === cur) setStatus('This one is still in the oven'); });
  }

  function select(j, byUser) {
    j = wrap(j);
    if (byUser) lastInteract = performance.now();
    if (j === cur) return;
    const old = cur, dir = diff(j, old) >= 0 ? 1 : -1;
    cur = j;
    activeSince = performance.now();
    markActive(); setHead();
    hideCalls();
    inst.forEach(sv => {
      if (!sv.root) return;
      const to = diff(sv.i, cur);
      if (Math.abs(to) > 1) { sv.to = Math.sign(to || dir) * 2.7; sv.leaving = true; }
      else { sv.to = to; sv.leaving = false; }
    });
    targetIdx().forEach(i => ensure(i, dir * 2.7));
    if (!inst.has(cur)) { clearTimeout(statusTimer); statusTimer = setTimeout(() => { if (!inst.has(cur)) setStatus('Plating'); }, 350); }
    showCallsSoon(1000);
    prefetch();
    kick();
  }
  function prefetch() {
    [wrap(cur + 2), wrap(cur - 2)].forEach(i => loadEntry(BASE, DISHES[i]).catch(() => {}));
  }

  /* ---------------- The label lines ---------------- */
  const SVGNS = 'http://www.w3.org/2000/svg';
  // anchors on the food, as a fraction of the dish's radius from its centre (x, y)
  const ANCH = [[-0.34, -0.30], [0.36, -0.28], [-0.38, 0.28], [0.34, 0.34]];
  const TIGHT = [[-0.2, -0.16], [0.2, -0.14], [-0.18, 0.16], [0.2, 0.18]];
  const ANCH_FIX = { 'Il Gattopardo': TIGHT, 'Cornetto Dorato': TIGHT, 'Il Panino di Capri': TIGHT, 'Pane del Cuore': [[-0.34, -0.2], [0.34, -0.2], [-0.3, 0.2], [0.3, 0.2]] };
  let callTimer = 0, shown = -1;
  function hideCalls() { clearTimeout(callTimer); callsEl.classList.remove('on'); linesEl.classList.remove('on'); shown = -1; }
  function showCallsSoon(ms) { clearTimeout(callTimer); callTimer = setTimeout(showCalls, ms); }
  function showCalls() {
    const sv = inst.get(cur);
    if (!sv || Math.abs(sv.o) > 0.05) { callTimer = setTimeout(showCalls, 250); return; }
    shown = cur;
    const notes = NOTES[DISHES[cur].name] || [];
    callsEl.innerHTML = notes.map((n, k) => '<div class="vt-call vt-c' + k + '"><span class="n">' + pad(k + 1) + '</span><b>' + esc(n[0]) + '</b><span class="d">' + esc(n[1]) + '</span></div>').join('');
    linesEl.innerHTML = notes.map((n, k) => '<g class="vt-ln vt-c' + k + '"><line/><circle class="ring" r="10"/><circle class="dot" r="4.5"/></g>').join('');
    placeCalls();
    void callsEl.offsetWidth;
    callsEl.classList.add('on'); linesEl.classList.add('on');
  }
  function placeCalls() {
    if (shown < 0) return;
    const w = view.w, h = view.h, R = view.pw / 2;
    const wide = w >= 700;
    const bw = wide ? clamp(w * 0.2, 150, 235) : clamp(w * 0.37, 118, 150);
    const sidePad = wide ? w * 0.03 : 10;
    const blockH = wide ? 86 : 74;
    const topY = wide ? h * 0.045 : 8;
    const botY = h - (wide ? 114 : 112) - blockH;
    const uy = wide ? 29 : 24; // where the leader underline sits inside a label
    const fix = ANCH_FIX[DISHES[shown].name] || ANCH;
    linesEl.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const spots = [
      { left: sidePad, top: topY, r: false },
      { left: w - sidePad - bw, top: topY, r: true },
      { left: sidePad, top: botY, r: false },
      { left: w - sidePad - bw, top: botY, r: true }
    ];
    spots.forEach((s, k) => {
      const el = callsEl.querySelector('.vt-c' + k), g = linesEl.querySelector('.vt-c' + k);
      if (!el || !g) return;
      el.style.left = s.left + 'px'; el.style.top = s.top + 'px'; el.style.width = bw + 'px';
      el.classList.toggle('is-r', s.r);
      const ax = view.cx + fix[k][0] * R, ay = view.cy + fix[k][1] * R;
      const ex = s.r ? s.left : s.left + bw, ey = s.top + uy;
      const ln = g.querySelector('line');
      ln.setAttribute('x1', ex); ln.setAttribute('y1', ey); ln.setAttribute('x2', ax); ln.setAttribute('y2', ay);
      g.style.setProperty('--len', Math.hypot(ax - ex, ay - ey).toFixed(1));
      g.querySelectorAll('circle').forEach(c => { c.setAttribute('cx', ax); c.setAttribute('cy', ay); });
    });
  }

  /* ---------------- Per-frame ---------------- */
  const tmp = new THREE.Vector3();
  function pose(sv, now, dt) {
    sv.o += (sv.to - sv.o) * Math.min(1, dt * (reduced ? 40 : 4.2));
    if (Math.abs(sv.to - sv.o) < 0.0008) sv.o = sv.to;
    const o = sv.o, act = clamp(1 - Math.abs(o), 0, 1);
    const p = ringPose(o);
    const bob = reduced ? 0 : Math.sin(now / 1100 + sv.phase) * 0.07 * (0.4 + 0.6 * act);
    const born = clamp((now - sv.born) / 900, 0, 1), e = 1 - Math.pow(1 - born, 3);
    sv.root.visible = Math.abs(o) < 2.65;
    sv.root.position.set(p.x, bob + (1 - e) * 0.9, p.z);
    sv.root.scale.setScalar(Math.max(0.001, p.s * (0.8 + 0.2 * e)));
    // swirl: the dish turns as it travels round the ring, and a burst of spin when it arrives in front
    if (act > 0.6 && !sv.wasFront) { sv.wasFront = true; sv.spinV = reduced ? 0 : 6.5; }
    if (act < 0.3) sv.wasFront = false;
    if (!(drag.on && drag.sv === sv)) {
      sv.user += sv.spinV * dt;
      sv.spinV *= Math.pow(0.1, dt);
      if (!reduced) sv.user += (0.3 + 0.55 * act) * dt;
    }
    sv.spin.rotation.y = sv.user - o * 1.15;
    const bs = sv.radius * 2.2 * p.s * (0.6 + 0.4 * e);
    sv.blob.position.set(p.x, sv.ground * p.s, p.z);
    sv.blob.scale.set(bs, bs, 1);
    sv.blob.material.opacity = clamp((0.45 + 0.55 * act) * e * (1 - Math.max(0, Math.abs(o) - 1.6)), 0, 1);
    sv.cx = p.x; sv.cy = bob; sv.cz = p.z; sv.cr = TARGET * 0.5 * p.s;
  }

  let lastT = 0;
  function frame(t) {
    raf = 0;
    if (!visible) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    const now = performance.now();
    if (ready) {
      const idle = now - lastInteract;
      const auto = !reduced && !paused && idle > HOLD_AFTER && !hovering && !drag.down && inst.has(cur) && Math.abs(inst.get(cur).o) < 0.08;
      const btn = items.find(b => +b.dataset.i === cur);
      if (auto) {
        const frac = (now - activeSince) / DWELL;
        if (btn) btn.style.setProperty('--p', Math.min(1, frac).toFixed(3));
        if (frac >= 1) select(cur + 1, false);
      } else {
        activeSince = now - (btn ? parseFloat(btn.style.getPropertyValue('--p') || 0) * DWELL : 0);
      }
      inst.forEach((sv, key) => {
        if (key < 0 || !sv.root) return;
        pose(sv, now, dt);
        if (sv.leaving && Math.abs(sv.o) > 2.6) dropInst(sv);
      });
    }
    camera.position.set(0, view.d * Math.sin(view.elev), view.d * Math.cos(view.elev));
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  function kick() { if (!raf && visible && renderer) { lastT = 0; raf = requestAnimationFrame(frame); } }

  /* ---------------- Pointer ---------------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), sph = new THREE.Sphere();
  function pick(e) {
    const r = stage.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null, bd = Infinity;
    inst.forEach((sv, key) => {
      if (key < 0 || !sv.root || !sv.root.visible) return;
      sph.center.set(sv.cx, sv.cy, sv.cz); sph.radius = sv.cr;
      if (ray.ray.intersectSphere(sph, tmp)) {
        const dd = tmp.distanceTo(ray.ray.origin);
        if (dd < bd) { bd = dd; best = sv; }
      }
    });
    return best;
  }
  function bindPointer() {
    stage.addEventListener('pointerdown', e => {
      if (e.target.closest('a,button')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const now = performance.now();
      drag.down = true; drag.id = e.pointerId; drag.x0 = drag.x = e.clientX; drag.y0 = e.clientY; drag.t = drag.t0 = now; drag.vel = 0;
      const sv = pick(e);
      drag.sv = sv && sv.i === cur ? sv : null;
      drag.on = !!drag.sv;
      if (drag.sv) drag.sv.spinV = 0;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      stage.classList.add('is-dragging');
      lastInteract = now;
      if (!hintGone) { hintGone = true; hintEl.classList.add('is-gone'); }
    });
    stage.addEventListener('pointermove', e => {
      if (!drag.down) {
        if (e.pointerType === 'mouse' && ready) stage.classList.toggle('is-link', !!pick(e));
        return;
      }
      if (e.pointerId !== drag.id) return;
      const now = performance.now();
      const dx = e.clientX - drag.x;
      drag.x = e.clientX;
      if (drag.on && drag.sv) {
        const dt = Math.max(8, now - drag.t) / 1000;
        drag.sv.user += dx * 0.0085;
        drag.vel = drag.vel * 0.55 + (dx * 0.0085 / dt) * 0.45;
      }
      drag.t = now; lastInteract = now;
      kick();
    });
    const end = (e, up) => {
      if (!drag.down || (e && e.pointerId !== drag.id)) return;
      const now = performance.now();
      drag.down = false;
      stage.classList.remove('is-dragging');
      const moved = Math.hypot(drag.x - drag.x0, (e ? e.clientY : drag.y0) - drag.y0);
      const tap = up && moved < 7 && now - drag.t0 < 500;
      if (tap) {
        const sv = pick(e);
        if (sv) { if (sv.i === cur) location.hash = '#/product/' + DISHES[sv.i].slug; else select(sv.i, true); }
      } else if (up && !drag.on && Math.abs(drag.x - drag.x0) > 60) {
        select(cur + (drag.x < drag.x0 ? 1 : -1), true); // swipe the ring
      } else if (drag.on && drag.sv) {
        drag.sv.spinV = now - drag.t > 90 ? 0 : drag.vel;
      }
      drag.on = false; drag.sv = null; lastInteract = now;
    };
    stage.addEventListener('pointerup', e => end(e, true));
    stage.addEventListener('pointercancel', e => end(e, false));
    stage.addEventListener('lostpointercapture', e => end(e, false));
    stage.addEventListener('pointerleave', () => stage.classList.remove('is-link'));
  }

  /* ---------------- Left panel events ---------------- */
  listEl.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) select(+b.dataset.i, true); });
  tabsEl.addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) select(catIdx(b.dataset.cat)[0], true); });
  root.querySelector('[data-vt-prev]').addEventListener('click', () => select(cur - 1, true));
  root.querySelector('[data-vt-next]').addEventListener('click', () => select(cur + 1, true));
  playEl.addEventListener('click', () => { paused = !paused; playEl.setAttribute('aria-pressed', paused); playEl.classList.toggle('is-paused', paused); lastInteract = -1e9; });
  const side = $('.vt-side');
  side.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hovering = true; });
  side.addEventListener('pointerleave', () => { hovering = false; activeSince = Math.max(activeSince, performance.now() - DWELL * 0.4); });

  async function start() {
    if (started) return;
    started = true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (err) {
      const p = document.createElement('p');
      p.className = 'vt-fallback';
      p.textContent = 'The 3D counter needs WebGL, which this browser has switched off.';
      stage.appendChild(p);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    stage.prepend(renderer.domElement);
    scene = new THREE.Scene();
    lemon = new THREE.Color(getComputedStyle(root).getPropertyValue('--vt-bg').trim() || '#faffc7');
    scene.fog = new THREE.Fog(lemon, 8, 12);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    camera = new THREE.PerspectiveCamera(28, 1, 0.1, 120);
    addLights(scene);
    blobMat = blobMaterial();
    blobGeo = new THREE.PlaneGeometry(1, 1);
    layout();
    new ResizeObserver(layout).observe(stage);
    bindPointer();
    ready = true;
    setStatus('Plating');
    targetIdx().forEach(i => ensure(i, i === cur ? 0 : (i === wrap(cur + 1) ? 2.7 : -2.7)));
    // the neighbours settle in from the sides on first load
    setTimeout(() => inst.forEach(sv => { if (sv.root) sv.to = diff(sv.i, cur); }), 0);
    kick();
    prefetch();
  }

  markActive(); setHead();
  const go = () => new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) { if (!started) start(); else { activeSince = performance.now(); kick(); } }
  }, { rootMargin: '200px 0px' }).observe(root);
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', () => setTimeout(go, 150), { once: true });

  // Debug/verification handle (harmless in production)
  window.__vetrina = { select: i => select(i, true), get state() { return { cur, catKey, inst: [...inst.keys()].filter(k => k >= 0), os: [...inst.entries()].filter(([k]) => k >= 0).map(([k, v]) => [k, +v.o.toFixed(2)]), pw: view.pw, d: view.d }; } };
}
