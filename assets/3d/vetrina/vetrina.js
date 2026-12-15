// La Vetrina: one dish at a time, very big and turning on its own (no plate), with the previous and next dish
// standing smaller on either side with a clear gap. Every few seconds the ring turns and the next dish comes forward.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATS, DISHES, FEATURED } from './vetrina-data.js?v=3';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights } from './dish-core.js?v=11';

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
  const countEl = $('[data-vt-count]');
  const capEl = $('[data-vt-cap]');
  const statusEl = $('[data-vt-status]');

  const DWELL = 3500;       // how long one dish stays in front
  const HOLD_AFTER = 7000;  // after you pick something, wait before auto-play resumes
  const TARGET = 2.7;       // the dish's longest side, in world units
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  DISHES.forEach(d => { d.slug = slugify(d.name); });
  const wrap = a => ((a % N) + N) % N;
  const diff = (m, c) => { let x = wrap(m - c); if (x > N / 2) x -= N; return x; };
  const catIdx = key => DISHES.map((d, i) => d.cat === key ? i : -1).filter(i => i >= 0);
  
  /* ---------------- The left panel ---------------- */
  tabsEl.innerHTML = CATS.map(c => '<button type="button" class="vt-tab" data-cat="' + c.key + '" aria-pressed="false">' + esc(c.label) + '</button>').join('');

  let cur = FEATURED >= 0 ? FEATURED : 0;
  let catKey = '';
  let activeSince = performance.now();
  let lastInteract = -1e9;
  let hovering = false;
  let items = [];

  function buildList(key) {
    catKey = key;
    listEl.innerHTML = catIdx(key).map(i => '<li><button type="button" class="vt-item" data-i="' + i + '" aria-current="false"><span class="no">' + pad(i + 1) + '</span><span class="nm">' + esc(DISHES[i].name) + '</span></button></li>').join('');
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
  function setCaption() {
    const d = DISHES[cur];
    capEl.href = '#/product/' + d.slug;
    capEl.innerHTML = '<b>' + esc(d.name) + '</b><span>' + esc(d.dish) + '</span>';
    capEl.classList.remove('is-swap'); void capEl.offsetWidth; capEl.classList.add('is-swap');
  }

  /* ---------------- 3D ---------------- */
  let started = false, ready = false, visible = false, raf = 0;
  let renderer, scene, camera, blobMat, blobGeo, lemon;
  const view = { d: 10, elev: rad(9), pw: 500, cx: 0, cy: 0, w: 1, h: 1 };
  const inst = new Map();   // dish index -> instance on the ring
  let statusTimer = 0;
  const drag = { down: false, on: false, id: 0, x0: 0, y0: 0, x: 0, t: 0, t0: 0, vel: 0, sv: null };

  function setStatus(t) { statusEl.textContent = t || ''; statusEl.classList.toggle('is-on', !!t); }

  function layout() {
    if (!renderer) return;
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(rad(camera.fov / 2));
    const wide = w >= 700;
    // the dish should be BIG, but it and its shadow must sit fully inside the stage (never cut by an edge)
    const pw = wide ? Math.min(0.44 * w, 0.7 * h) : Math.min(0.54 * w, 0.5 * h);
    view.pw = pw; view.w = w; view.h = h;
    view.d = clamp(TARGET / ((pw / w) * 2 * tanH * camera.aspect), 3, 40);
    const raise = Math.round(h * (wide ? 0.02 : 0.0));
    camera.setViewOffset(w, h, 0, raise, w, h);
    camera.updateProjectionMatrix();
    view.cx = w / 2; view.cy = h / 2 - raise;
    if (scene.fog) { scene.fog.near = view.d + 0.3; scene.fog.far = view.d + 3.6; }   // only a light haze on the side dishes
    kick();
  }

  // Where one place on the ring sits (o = places away from the front). The front dish is big; the dishes beside it
  // are smaller and stand a clear gap away, never touching the front one however it turns.
  function ringPose(o) {
    const w = view.w, wide = w >= 700;
    const upx = TARGET / view.pw;                              // world units per screen pixel at the front
    const S = wide ? [1, 0.4, 0.28, 0.2] : [1, 0.34, 0.25, 0.18];
    const gap = wide ? clamp(w * 0.035, 24, 44) : 10;          // empty space between neighbours, in pixels
    const reach = k => view.pw * 0.56 * S[k];                  // half the width a dish can take up while it turns
    const X = [0];
    X[1] = reach(0) + gap + reach(1);
    X[2] = X[1] + reach(1) + gap * 0.8 + reach(2);
    X[3] = X[2] + reach(2) + gap * 0.8 + reach(3);
    const a = clamp(Math.abs(o), 0, 3), k = Math.min(2, Math.floor(a)), f = a - k;
    const mix = (A, B) => A + (B - A) * f;
    return { x: Math.sign(o) * mix(X[k], X[k + 1]) * upx, z: -0.55 * Math.min(a, 2.2), s: mix(S[k], S[k + 1]) };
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
      const sv = makeInst(i, entry, startO);
      sv.to = diff(i, cur);
      inst.set(i, sv);
      kick();
      if (i === cur) setStatus('');
    }).catch(() => { inst.delete(-1 - i); if (i === cur) setStatus('This one is still in the oven'); });
  }

  function select(j, byUser) {
    j = wrap(j);
    if (byUser) lastInteract = performance.now();
    if (j === cur) return;
    const old = cur, dir = diff(j, old) >= 0 ? 1 : -1;
    cur = j;
    activeSince = performance.now();
    markActive(); setCaption();
    inst.forEach((sv, key) => {
      if (key < 0 || !sv.root) return;
      const to = diff(sv.i, cur);
      if (Math.abs(to) > 1) { sv.to = Math.sign(to || dir) * 2.7; sv.leaving = true; }
      else { sv.to = to; sv.leaving = false; }
    });
    targetIdx().forEach(i => ensure(i, dir * 2.7));
    if (!inst.has(cur)) { clearTimeout(statusTimer); statusTimer = setTimeout(() => { if (!inst.has(cur)) setStatus('Plating'); }, 350); }
    prefetch();
    kick();
  }
  function prefetch() {
    [wrap(cur + 2), wrap(cur - 2)].forEach(i => loadEntry(BASE, DISHES[i]).catch(() => {}));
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
    // a burst of spin when it arrives in front, then a steady turn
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
      const auto = !reduced && idle > HOLD_AFTER && !hovering && !drag.down && inst.has(cur) && Math.abs(inst.get(cur).o) < 0.08;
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
        select(cur + (drag.x < drag.x0 ? 1 : -1), true); // swipe to the next / previous dish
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
  // the dish that is already in front opens its page; any other jumps to it
  listEl.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const i = +b.dataset.i;
    if (i === cur) location.hash = '#/product/' + DISHES[i].slug; else select(i, true);
  });
  tabsEl.addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) select(catIdx(b.dataset.cat)[0], true); });
  root.querySelector('[data-vt-prev]').addEventListener('click', () => select(cur - 1, true));
  root.querySelector('[data-vt-next]').addEventListener('click', () => select(cur + 1, true));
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
    setTimeout(() => inst.forEach(sv => { if (sv.root) sv.to = diff(sv.i, cur); }), 0);
    kick();
    prefetch();
  }

  markActive(); setCaption();
  const go = () => new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) { if (!started) start(); else { activeSince = performance.now(); kick(); } }
  }, { rootMargin: '200px 0px' }).observe(root);
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', () => setTimeout(go, 150), { once: true });

  // Debug/verification handle (harmless in production)
  window.__vetrina = { select: i => select(i, true), get state() { return { cur, catKey, inst: [...inst.keys()].filter(k => k >= 0), pw: view.pw, d: view.d }; } };
}
