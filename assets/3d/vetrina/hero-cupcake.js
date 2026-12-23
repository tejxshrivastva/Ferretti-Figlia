// The little cherry cupcake on the hero. It sits BEHIND the logo lettering (its canvas is under the logo layer), turns slowly and wobbles a touch,
// and can be dragged anywhere with the pointer: it follows with some rubber-band resistance and springs back to its place when let go.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BASE3D } from './vetrina-data.js';
import { rad, clamp, loadEntry, buildDish, addLights, LOW } from './dish-core.js';

const hero = document.getElementById('top');
const cv = hero && hero.querySelector('.hero-cup');
if (cv) boot();

async function boot() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let entry;
  try { entry = await loadEntry(BASE3D, { model: 'hero/cupcake.glb' }); } catch (e) { return; }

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
  const FOV = 24, CAM_Z = 14;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.set(0, 0, CAM_Z);

  const dish = buildDish(entry, {}, 1.2, 16);            // top leans a little towards the viewer, so its underside is never shown
  scene.add(dish.root);

  let W = 1, H = 1, visH = 1, ppu = 1, bx = 0, by = 0, sizePx = 200, started = false, t0 = 0;
  // where it lives: in the middle of the logo's arch, between "AND" and "Carlton, Melbourne", tucked behind the lettering
  function place() {
    // measured from the logo picture itself, so the cupcake stays in the same spot of its arch wherever the logo is and however big it is
    const lg = hero.querySelector('.hero-logo img');
    const lw = lg ? lg.offsetWidth : W * 0.5, lh = lg ? lg.offsetHeight : lw * 0.694;
    const lx = lg ? lg.offsetLeft : (W - lw) / 2, ly = lg ? lg.offsetTop : H - lh;
    sizePx = clamp(lw * 0.3, 100, 400);
    bx = lx + lw * 0.534; by = ly + lh * 0.268;
  }
  function resize() {
    const r = hero.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LOW ? 1.5 : 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2));
    ppu = H / visH;                       // pixels per world unit at the middle plane
    place();
  }
  new ResizeObserver(resize).observe(hero);
  resize();
  const lgi = hero.querySelector('.hero-logo img'); if (lgi && !lgi.complete) lgi.addEventListener('load', place, { once: true });

  // the drag: x/y are the offset from its place in pixels
  const off = { x: 0, y: 0, vx: 0, vy: 0 }, drag = { on: false, id: -1, sx: 0, sy: 0, ox: 0, oy: 0 };
  const L = () => Math.min(W, H) * 0.45;
  const rubber = (d, l) => Math.sign(d) * l * (1 - Math.exp(-Math.abs(d) / l));
  let spinBoost = 0, hover = false;
  function hit(clientX, clientY) {
    const r = cv.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    return Math.hypot(x - (bx + off.x), y - (by + off.y)) < sizePx * 0.62;
  }
  hero.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('a,button')) return;
    if (!hit(e.clientX, e.clientY)) return;
    drag.on = true; drag.id = e.pointerId; drag.sx = e.clientX; drag.sy = e.clientY; drag.ox = off.x; drag.oy = off.y;
    off.vx = off.vy = 0;
    try { hero.setPointerCapture(e.pointerId); } catch (_) {}
    hero.style.cursor = 'grabbing';
    e.preventDefault();
    wake();
  });
  hero.addEventListener('pointermove', e => {
    if (drag.on && e.pointerId === drag.id) {
      const l = L();
      off.x = rubber(drag.ox + e.clientX - drag.sx, l); off.y = rubber(drag.oy + e.clientY - drag.sy, l);
      return;
    }
    if (e.pointerType === 'mouse') {
      const h = hit(e.clientX, e.clientY);
      if (h !== hover) { hover = h; hero.style.cursor = h ? 'grab' : ''; }
    }
  }, { passive: true });
  const release = e => {
    if (!drag.on || (e && e.pointerId !== drag.id)) return;
    drag.on = false; hero.style.cursor = hover ? 'grab' : '';
    try { hero.releasePointerCapture(drag.id); } catch (_) {}
    wake();
  };
  hero.addEventListener('pointerup', release);
  hero.addEventListener('pointercancel', release);

  // run only while the hero is on screen
  let vis = true, raf = 0, prev = 0;
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis) wake(); }).observe(hero);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  function wake() { if (!raf && vis && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(frame); } }

  let rot = 0.6;
  function frame(t) {
    raf = 0; if (!vis || document.hidden) return;
    const dt = clamp((t - prev) / 1000, 0.001, 0.05); prev = t;
    if (!started) { started = true; t0 = t; }
    const sec = (t - t0) / 1000;

    // spring back when let go (a little wobble on the way home)
    if (!drag.on && (off.x || off.y || off.vx || off.vy)) {
      const k = 120, c = 11, h = Math.min(dt, 0.016);
      for (let n = dt; n > 0; n -= h) {
        const s = Math.min(h, n);
        off.vx += (-k * off.x - c * off.vx) * s; off.x += off.vx * s;
        off.vy += (-k * off.y - c * off.vy) * s; off.y += off.vy * s;
      }
      if (Math.abs(off.x) < 0.05 && Math.abs(off.y) < 0.05 && Math.abs(off.vx) < 0.5 && Math.abs(off.vy) < 0.5) off.x = off.y = off.vx = off.vy = 0;
    }
    // pop in once
    const k = clamp(sec / 0.9, 0, 1), c1 = 1.70158, c3 = c1 + 1, pop = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
    const s = (sizePx / ppu / 1.2) * 1.0 * Math.max(pop, 0.0001);
    dish.root.scale.setScalar(s);
    dish.root.position.set((bx + off.x - W / 2) / ppu, -(by + off.y - H / 2) / ppu + (reduced ? 0 : Math.sin(sec * 1.1) * 0.05), 0);
    // slow turn, quicker while it is being held, with a gentle wobble
    spinBoost += ((drag.on ? 2.2 : 0) - spinBoost) * Math.min(1, dt * 4);
    rot += dt * (reduced ? 0 : 0.5 + spinBoost);
    dish.spin.rotation.y = rot;
    dish.tilt.rotation.z = (reduced ? 0 : Math.sin(sec * 1.4) * 0.07) - clamp(off.x / L(), -1, 1) * 0.35;
    dish.tilt.rotation.x = rad(16) + (reduced ? 0 : Math.sin(sec * 0.9 + 1) * 0.04) + clamp(off.y / L(), -1, 1) * 0.2;

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  wake();
}
