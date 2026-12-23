// The heart donut in the footer, drawn live in 3D. It keeps a steady beat: a very gentle wobble, then one swift swivel (always showing its pink side), over and over. It leans toward the pointer when you come near it, swivels harder
// when you click it, and can be dragged (it stretches like elastic and springs back; the drag itself is in index.html).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BASE3D } from './vetrina-data.js';
import { rad, clamp, loadEntry, addLights, LOW } from './dish-core.js';

const host = document.querySelector('[data-donut]');
const cv = host && host.querySelector('.fd-3d');
const foot = document.querySelector('.ff-foot');
// fetched and built only when the footer is a couple of screens away, so a visitor who never gets there pays nothing
if (cv && foot) {
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); boot(); } }, { rootMargin: '1600px 0px' });
  io.observe(foot);
}

async function boot() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let entry;
  try { entry = await loadEntry(BASE3D, { model: 'footer/heart-donut.glb' }); } catch (e) { return; }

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

  // stand the donut face-on: its thinnest side points at the camera
  const model = entry.scene.clone(true);
  const holder = new THREE.Group();
  holder.add(model);
  model.position.set(-entry.center.x, -entry.center.y, -entry.center.z);
  const sz = entry.size, dims = [sz.x, sz.y, sz.z], thin = dims.indexOf(Math.min(...dims));
  if (thin === 1) holder.rotation.x = Math.PI / 2;
  else if (thin === 0) holder.rotation.y = -Math.PI / 2;
  const faceUp = new THREE.Group(); faceUp.add(holder);
  const wob = new THREE.Group(); wob.add(faceUp);
  scene.add(wob);
  const wide = Math.max(...dims.filter((_, i) => i !== thin));      // its diameter, in model units

  let W = 1, H = 1, visH = 1, visW = 1;
  function resize() {
    W = Math.max(2, cv.clientWidth); H = Math.max(2, cv.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LOW ? 1.5 : 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2)); visW = visH * (W / H);
    const boxW = visW * (host.offsetWidth / W);                      // the box you drag, in world units (the canvas is a little bigger than the box)
    wob.scale.setScalar((0.9 * boxW) / wide);                        // the donut fills about nine tenths of the box
  }
  new ResizeObserver(resize).observe(cv);
  resize();

  // ---- life: pointer lean, click spin, drag lean ----
  let vis = true, raf = 0, prev = 0, sec = 0, held = false;
  new MutationObserver(() => { held = host.classList.contains('is-held'); lastX = null; vx = 0; wake(); }).observe(host, { attributes: true, attributeFilter: ['class'] });
  let tx = 0, ty = 0, lx = 0, ly = 0;                  // where the pointer is relative to the donut (-1..1) and the smoothed lean
  let tapT = -1;                                       // time into a tap swivel (s), -1 = none
  let dragLean = 0, lastX = null, vx = 0;
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis) wake(); }).observe(foot);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  foot.addEventListener('pointermove', e => {
    const r = host.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy), reach = Math.max(420, r.width * 1.8);
    const k = clamp(1 - d / reach, 0, 1);              // only leans when the pointer is near
    tx = clamp(dx / (r.width * 0.9), -1, 1) * k; ty = clamp(dy / (r.width * 0.9), -1, 1) * k;
    if (held) { if (lastX !== null) vx = e.clientX - lastX; lastX = e.clientX; }
  }, { passive: true });
  foot.addEventListener('pointerleave', () => { tx = ty = 0; });
  host.addEventListener('donut-tap', () => { if (!reduced) tapT = 0; });   // a tap (not a drag): one playful spin (the page script sends this)
  function wake() { if (!raf && vis && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(frame); } }

  function frame(t) {
    raf = 0; if (!vis || document.hidden) return;
    const dt = clamp((t - prev) / 1000, 0.001, 0.05); prev = t;
    sec += dt;
    lx += (tx - lx) * Math.min(1, dt * 4); ly += (ty - ly) * Math.min(1, dt * 4);
    vx *= Math.pow(0.02, dt); dragLean += ((held ? clamp(vx / 14, -1, 1) : 0) - dragLean) * Math.min(1, dt * 8);
    // A steady rhythm, always showing the pink side: it rests with a very gentle wobble, then gives one swift swivel (left, right, back to centre), and repeats.
    // (It never turns past the sides, so the plain back is never seen.)  A tap triggers a bigger swivel straight away.
    const P = 4.4, REST = 3.3, SW = 0.95;                 // a 4.4 s beat: 3.3 s of calm, then a 0.95 s swivel
    const ph = sec % P;
    let swivel = 0;
    if (!reduced && ph >= REST) { const u = (ph - REST) / SW; swivel = 0.8 * Math.sin(Math.PI * 2 * u) * (1 - 0.25 * u); }
    if (tapT >= 0) {                                     // a tap: a bigger swivel on top
      tapT += dt; const u = clamp(tapT / 1.0, 0, 1); swivel += 1.05 * Math.sin(Math.PI * 2 * u) * (1 - 0.3 * u); if (u >= 1) tapT = -1;
    }
    const calm = reduced ? 0 : 1;
    wob.rotation.y = clamp(calm * Math.sin(sec * 1.3) * 0.05 + swivel + lx * 0.35, -1.3, 1.3);   // never past ~75 degrees, so the back is never shown
    wob.rotation.x = 0.2 + calm * Math.sin(sec * 0.9 + 1) * 0.03 + ly * 0.28;
    wob.rotation.z = calm * Math.sin(sec * 1.1 + 2) * 0.025 - dragLean * 0.3;
    wob.position.y = -0.01 * visH + calm * Math.sin(sec * 1.2) * 0.025;
    const breath = 1 + calm * Math.sin(sec * (Math.PI * 2 / 4.4) - 0.6) * 0.018;   // breathes once per beat
    faceUp.scale.set(breath, breath, breath);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  wake();
}
