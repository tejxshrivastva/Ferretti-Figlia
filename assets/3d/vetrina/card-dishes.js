// Product cards: every card shows its dish as a live 3D model that stands up out of the top of the card.
//
// 24 WebGL canvases would crash a phone, so ONE renderer draws every dish in turn and each result is copied into
// the small 2D canvas that lives inside its own card. That keeps the dish an ordinary piece of page: it scrolls with
// the card, sits in front of the card edge, and is clipped by the rail like everything else. The models are the light
// versions in /3d/lite (about 0.5 MB each instead of 4 MB).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DISHES } from './vetrina-data.js?v=3';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights } from './dish-core.js?v=7';

const BASE = new URL('../', import.meta.url).href;   // the 3d/ folder
const PX = 480;                                      // the square every dish is drawn into
const TARGET = 2.7;                                  // longest side of a dish, in world units
const REACH = 3.0;                                   // widest a dish may get while it turns (the picture is 3.4 wide)
const MAX_PROJ = 2.3;                                // tallest it may look on screen (the picture is 3.4 tall)
const IDLE_PER_FRAME = 3;                            // idle dishes take turns, so many cards never cost much
const TILT = 24;                                     // degrees the top leans towards you, so flat cakes show their top
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const BY = new Map(DISHES.map(d => [slugify(d.name), d]));

let renderer = null, scene, camera, blobGeo, blobMat, glFailed = false;
const all = new Map();      // canvas -> instance
const live = new Set();     // instances that are on screen and ready
let raf = 0, loading = 0;
const queue = [];

function initGL() {
  if (renderer || glFailed) return !!renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) { glFailed = true; return false; }
  renderer.setPixelRatio(1);
  renderer.setSize(PX, PX, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  addLights(scene);
  camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const d = (TARGET / 0.8) / (2 * Math.tan(rad(14)));
  camera.position.set(0, d * Math.sin(rad(10)), d * Math.cos(rad(10)));
  camera.lookAt(0, 0, 0);
  blobGeo = new THREE.PlaneGeometry(1, 1);
  blobMat = blobMaterial();
  renderer.domElement.addEventListener('webglcontextlost', e => e.preventDefault());
  return true;
}

/* ---------------- loading, a few at a time ---------------- */
function pump() {
  while (loading < 3 && queue.length) {
    const inst = queue.shift();
    if (!inst.vis) { inst.state = 'idle'; continue; }       // scrolled away before its turn: ask again later
    loading++;
    const file = inst.d.model.split('/').pop();
    loadEntry(BASE, { model: 'lite/' + file, rot: inst.d.rot }).then(entry => {
      if (!initGL()) throw new Error('no webgl');
      build(inst, entry);
    }).catch(() => { inst.state = 'failed'; inst.canvas.closest('.slot')?.classList.add('no3d'); })
      .finally(() => { loading--; pump(); });
  }
}

function build(inst, entry) {
  // size each dish so it fits whatever way it turns: not wider than REACH, not taller than MAX_PROJ on screen
  const diag = Math.hypot(entry.size.x, entry.size.z);
  const proj = entry.size.y * Math.cos(rad(TILT)) + diag * Math.sin(rad(TILT));
  const sc = Math.min(TARGET / entry.maxDim, REACH / diag, MAX_PROJ / proj);
  const target = sc * entry.maxDim;
  const dd = buildDish(entry, inst.d, target, TILT);
  const blob = new THREE.Mesh(blobGeo, blobMat.clone());
  blob.rotation.x = -Math.PI / 2;
  blob.renderOrder = 1;
  dd.root.visible = blob.visible = false;
  scene.add(dd.root, blob);
  dd.ground = -(dd.height / 2) - 0.2;
  inst.dd = dd; inst.blob = blob; inst.state = 'ready';
  inst.born = performance.now();
  drawOnce(inst);
  inst.canvas.classList.add('is-ready');
  if (inst.vis) goLive(inst);
}

/* ---------------- drawing ---------------- */
let shown = null;
function draw(inst, now, dt) {
  const dd = inst.dd; if (!dd) return;
  if (shown && shown !== inst) { shown.dd.root.visible = shown.blob.visible = false; }
  shown = inst;
  const h = inst.h;                                          // 0 .. 1, eased hover
  if (!reduced) {
    inst.angle += (0.42 + inst.spinV) * dt;
    inst.spinV *= Math.pow(0.12, dt);
  }
  const appear = 1 - Math.pow(1 - clamp((now - inst.born) / 900, 0, 1), 3);
  const bob = reduced ? 0 : Math.sin(now / 1200 + inst.phase) * 0.05;
  const sc = (1 + 0.08 * h) * (0.86 + 0.14 * appear);
  dd.spin.rotation.y = inst.angle;
  dd.root.visible = true;
  dd.root.scale.setScalar(sc);
  dd.root.position.set(0, bob + 0.2 * h, 0);
  inst.blob.visible = true;
  inst.blob.position.set(0, dd.ground * sc, 0);
  const bs = dd.radius * 1.55 * sc * (1 - 0.16 * h);
  inst.blob.scale.set(bs, bs, 1);
  inst.blob.material.opacity = clamp(appear * (1 - 0.3 * h), 0, 1);
  renderer.render(scene, camera);
  inst.ctx.clearRect(0, 0, PX, PX);
  inst.ctx.drawImage(renderer.domElement, 0, 0);
}
function drawOnce(inst) { draw(inst, performance.now(), 0); }

let cursor = 0;
function loop(t) {
  raf = 0;
  if (document.hidden || !live.size) return;
  raf = requestAnimationFrame(loop);
  const idle = [];
  for (const inst of live) {
    if (inst.hoverT > 0 || inst.h > 0.01 || inst.spinV > 0.05) step(inst, t);   // the dish you are pointing at is drawn every frame
    else idle.push(inst);
  }
  for (let n = 0; n < Math.min(IDLE_PER_FRAME, idle.length); n++) step(idle[(cursor + n) % idle.length], t);
  cursor += IDLE_PER_FRAME;
}
function step(inst, t) {
  const dt = Math.min(0.08, (t - (inst.t || t)) / 1000);
  inst.t = t;
  inst.h += (inst.hoverT - inst.h) * Math.min(1, dt * 9);
  if (inst.h < 0.002 && !inst.hoverT) inst.h = 0;
  draw(inst, t, dt);
}
function kick() { if (!raf && live.size && !reduced) raf = requestAnimationFrame(loop); }
function goLive(inst) { if (reduced) { drawOnce(inst); return; } live.add(inst); inst.t = 0; kick(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

/* ---------------- one per card ---------------- */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    const inst = all.get(e.target); if (!inst) return;
    inst.vis = e.isIntersecting;
    if (inst.vis) {
      if (inst.state === 'idle') { inst.state = 'loading'; queue.push(inst); pump(); }
      else if (inst.state === 'ready') goLive(inst);
    } else live.delete(inst);
  });
}, { rootMargin: '320px 120px' });

function bind(canvas) {
  if (all.has(canvas)) return;
  const card = canvas.closest('.prod'); if (!card) return;
  const d = BY.get(card.dataset.slug); if (!d) return;
  canvas.width = canvas.height = PX;
  const inst = { canvas, card, d, ctx: canvas.getContext('2d'), state: 'idle', vis: false, h: 0, hoverT: 0, spinV: 0,
    angle: Math.random() * Math.PI * 2, phase: Math.random() * 6, k: all.size & 1, t: 0, dd: null, blob: null, born: 0 };
  all.set(canvas, inst);
  // hovering (or touching) the card makes its dish lift, grow and take a quick turn
  card.addEventListener('pointerenter', () => { inst.hoverT = 1; if (inst.state === 'ready') { inst.spinV = Math.max(inst.spinV, 3.4); kick(); } });
  card.addEventListener('pointerleave', () => { inst.hoverT = 0; kick(); });
  io.observe(canvas);
}
function scan(root) { (root || document).querySelectorAll('canvas.dish3d').forEach(bind); }

scan();
let pend = 0;
new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; scan(); }); })
  .observe(document.body, { childList: true, subtree: true });
