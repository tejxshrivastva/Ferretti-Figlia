// Dish viewer for the product pages: the dish alone, floating over a soft shadow and slowly turning,
// drawn straight onto the page (transparent canvas, no box, no plate).
// Drag to turn it, and to pull it around: it follows the pointer with rubber-band resistance and springs back to its place when let go.
// Idle: it keeps turning on its own.
//
//   const v = createDishViewer(el, dish, { base, onStatus, onInteract });
//   v.dispose();   // frees the WebGL context
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights, pdpModel, LOW } from './dish-core.js';
import { scaleU } from './vetrina-data.js';

const TARGET = 2.7;   // how big every dish LOOKS, in world units: same silhouette area for all (see dish-core), so they all look the same size

export function createDishViewer(el, dish, opts = {}) {
  const base = opts.base;
  const onStatus = opts.onStatus || (() => {});
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (err) {
    onStatus('The 3D view needs WebGL, which this browser has switched off.');
    return { dispose() {}, unsupported: true };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  el.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 90);
  addLights(scene);

  const blobMat = blobMaterial();
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  const view = { d: 10, elev: rad(10), elevTarget: rad(10) };
  const DEFAULT_ELEV = rad(10);
  let sv = null, token = 0, disposed = false, raf = 0, lastT = 0;
  const drag = { on: false, id: 0, x: 0, y: 0, t: 0, vel: 0 };
  let lastInteract = performance.now();
  // elastic pull: x/y are the dish's offset from its place, in world units; tx/ty are where the pointer wants it (pixels, already rubber-banded)
  const pull = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, sx: 0, sy: 0 };
  const rubber = (d, L) => Math.sign(d) * L * (1 - Math.exp(-Math.abs(d) / L));   // 1:1 at first, then it gets harder to pull; never passes L
  const reach = () => clamp(0.2 * el.clientHeight, 80 * scaleU(), 190 * scaleU());

  function layout() {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(rad(camera.fov / 2));
    const wide = w >= 1000;
    // how wide the dish should look on screen: big, but never wider than the page can hold
    const pw = wide ? Math.min(0.31 * w, 0.58 * h) : Math.min(0.78 * w, 0.8 * h);
    // a very wide or very tall dish is pulled back a little so it never spills out of the stage
    const fitK = sv ? Math.max(1, Math.max(sv.radius * 2, sv.height) / (TARGET * 1.3)) : 1;
    view.d = clamp(TARGET * fitK / ((pw / w) * 2 * tanH * camera.aspect), 3, 30);
    // sit it a little below the middle so the dish name can run behind its top
    const shift = Math.round((wide ? 0.11 : -0.02) * h);
    camera.setViewOffset(w, h, 0, -shift, w, h);
    camera.updateProjectionMatrix();
  }

  function make(entry, d) {
    const dd = buildDish(entry, d, TARGET, 12);
    const blob = new THREE.Mesh(blobGeo, blobMat.clone());
    blob.rotation.x = -Math.PI / 2;
    blob.renderOrder = 1;
    scene.add(dd.root, blob);
    dd.ground = -(dd.height / 2) - 0.3; // just under the dish's real bottom
    return Object.assign(dd, { blob, user: 0, spinV: 0, auto: 0, born: performance.now() + 100, kicked: false });
  }

  async function setDish(d) {
    const my = ++token;
    onStatus('Plating');
    let entry;
    try {
      entry = await loadEntry(base, { model: pdpModel(d), rot: d.rot }, ev => { if (my === token && ev.total) onStatus('Plating · ' + Math.round(ev.loaded / ev.total * 100) + '%'); });
    } catch (err) {
      if (my === token) onStatus('This one is still in the oven');
      return;
    }
    if (disposed || my !== token) return;
    onStatus('');
    if (sv) { scene.remove(sv.root, sv.blob); sv.blob.material.dispose(); }
    sv = make(entry, d);
    layout();
    kick();
  }

  function pose(now, dt) {
    if (!sv) return;
    let e = clamp((now - sv.born) / 1200, 0, 1);
    e = 1 - Math.pow(1 - e, 3);
    const bob = reduced ? 0 : Math.sin(now / 1100) * 0.07;
    // the elastic pull: follows the pointer while held, springs home (with a little wobble) when let go
    const wpp = 2 * Math.tan(rad(camera.fov / 2)) * view.d / Math.max(1, el.clientHeight);
    if (drag.on) {
      const px = pull.x, py = pull.y;
      pull.x += (pull.tx * wpp - pull.x) * Math.min(1, dt * 20);
      pull.y += (pull.ty * wpp - pull.y) * Math.min(1, dt * 20);
      pull.vx = pull.vx * 0.6 + ((pull.x - px) / Math.max(dt, 0.001)) * 0.4;
      pull.vy = pull.vy * 0.6 + ((pull.y - py) / Math.max(dt, 0.001)) * 0.4;
    } else if (pull.x || pull.y || pull.vx || pull.vy) {
      const k = 95, c = reduced ? 2 * Math.sqrt(k) : 8.5;   // spring and damping: a soft, slightly bouncy return
      const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        pull.vx += (-k * pull.x - c * pull.vx) * h; pull.x += pull.vx * h;
        pull.vy += (-k * pull.y - c * pull.vy) * h; pull.y += pull.vy * h;
      }
      if (Math.abs(pull.x) < 1e-4 && Math.abs(pull.y) < 1e-4 && Math.abs(pull.vx) < 1e-3 && Math.abs(pull.vy) < 1e-3) { pull.x = pull.y = pull.vx = pull.vy = 0; }
    }
    sv.root.position.set(pull.x, bob + (1 - e) * 1.1 + pull.y, 0);
    sv.root.scale.setScalar(0.8 + 0.2 * e);
    // shadow stays on the ground; it widens and softens as the dish rises and falls
    const lift = (1 - e) * 1.1 + bob + Math.max(0, pull.y);
    sv.blob.position.set(pull.x, sv.ground, 0);
    const bs = sv.radius * 2.2 * (0.6 + 0.4 * e) * (1 - lift * 0.12);
    sv.blob.scale.set(bs, bs, 1);
    sv.blob.material.opacity = clamp(e * (1 - lift * 0.25), 0, 1);
    if (!sv.kicked && now >= sv.born) { sv.kicked = true; sv.spinV = reduced ? 0 : 7; }
    if (!drag.on) {
      sv.user += sv.spinV * dt;
      sv.spinV *= Math.pow(0.07, dt);
      const idle = now - lastInteract;
      const want = (!reduced && idle > 1800) ? 0.42 : 0;
      sv.auto += (want - sv.auto) * Math.min(1, dt * (want ? 1.2 : 3));
      sv.user += sv.auto * dt;
    }
    sv.spin.rotation.y = sv.user;
  }

  const target = new THREE.Vector3();
  function frame(t) {
    raf = 0;
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    const now = performance.now();
    pose(now, dt);
    if (!drag.on && now - lastInteract > 4500) view.elevTarget += (DEFAULT_ELEV - view.elevTarget) * Math.min(1, dt * 0.8);
    view.elev += (view.elevTarget - view.elev) * Math.min(1, dt * 6);
    target.set(0, 0, 0);
    camera.position.set(0, view.d * Math.sin(view.elev), view.d * Math.cos(view.elev));
    camera.lookAt(target);
    renderer.render(scene, camera);
  }
  function kick() { if (!raf && !disposed) { lastT = 0; raf = requestAnimationFrame(frame); } }

  /* ---- drag to turn ---- */
  const onDown = e => {
    if (!sv || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.on = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.vel = 0; drag.t = performance.now();
    sv.spinV = 0;
    pull.sx = e.clientX; pull.sy = e.clientY;
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    el.classList.add('is-dragging');
    lastInteract = drag.t;
    opts.onInteract && opts.onInteract();
  };
  const onMove = e => {
    if (!drag.on || e.pointerId !== drag.id || !sv) return;
    const now = performance.now();
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    const dt = Math.max(8, now - drag.t) / 1000;
    drag.t = now;
    const k = 0.0085;
    sv.user += dx * k;
    drag.vel = drag.vel * 0.55 + (dx * k / dt) * 0.45;
    const L = reach();
    pull.tx = rubber(e.clientX - pull.sx, L);
    pull.ty = -rubber(e.clientY - pull.sy, L);
    lastInteract = now;
  };
  const onUp = e => {
    if (!drag.on || (e && e.pointerId !== drag.id)) return;
    drag.on = false;
    pull.tx = pull.ty = 0;
    el.classList.remove('is-dragging');
    if (sv) sv.spinV = performance.now() - drag.t > 90 ? 0 : drag.vel;
    lastInteract = performance.now();
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('lostpointercapture', onUp);

  const ro = new ResizeObserver(layout);
  ro.observe(el);
  layout();
  setDish(dish);
  kick();

  return {
    dispose() {
      disposed = true; token++;
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('lostpointercapture', onUp);
      el.classList.remove('is-dragging');
      blobGeo.dispose(); blobMat.dispose();
      if (sv) sv.blob.material.dispose();
      scene.environment && scene.environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    }
  };
}
