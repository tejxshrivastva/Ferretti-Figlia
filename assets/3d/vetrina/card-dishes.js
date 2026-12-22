// Product cards: every card shows its dish as a 3D model that stands up out of the top of a glass card.
//
// The dish is drawn ONCE, standing still in a good pose, and sized and placed so that every dish has the same
// footing inside its card and never reaches the text. It only moves when you point at it: it lifts, grows a little
// and turns, and when you move away it glides back to its pose. So a page of 24 cards costs nothing while you read.
//
// 24 WebGL canvases would crash a phone, so ONE renderer draws every dish and each result is copied into the small 2D
// canvas that lives inside its own card (plus a tiny blurred copy that shows through the glass). That keeps the dish
// an ordinary piece of the page: it scrolls with the card and is clipped by the rail like everything else.
// The models are the small versions in /3d/m (mini on phones, lite elsewhere: 0.1 to 0.5 MB each).
// Kept light on purpose: the picture is only as big as the card on this screen, every dish's spot in its picture is
// stored (card-layout.js) instead of being searched for, pictures far off screen give their memory back, and only a few
// dishes at a time keep their textures in the graphics card.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DISHES, BASE3D } from './vetrina-data.js';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights, cardModel, releaseGPU, LOW } from './dish-core.js';
import { LAYOUT } from './card-layout.js';

const BASE = BASE3D;                                 // the 3d/ folder
let PX = 800;                                        // the square every dish is drawn into; set from the size of a card on this screen
const TARGET = 2.1;                                  // how big every dish LOOKS (same silhouette area for all, see dish-core)
const VIEW = 2.7 / 0.8;                           // world units across the picture, at the dish
const TILT = 24;                                     // degrees the top leans towards you, so flat cakes show their top
const YB = 0.8;                                      // the bottom of every dish sits here in its picture (0 top .. 1 bottom)
const MAXW = 0.7, MAXH = 0.62;                        // biggest a resting dish may look, as a share of the picture
const SPAN = 0.97;                                   // widest it may get while turning
const REST = -0.55;                                  // resting pose: turned a little so you see it three-quarter on
const REST_BY = {};                                  // per-dish override, by slug: { 'slug': radians }
const SPIN = 1.5;                                    // radians per second while you point at it
const LIFT = 0.2, GROW = 0.045;
const DRAG = 0.012, PITCH = 0.3;                    // radians turned per pixel dragged; how far it may lean up or down                      // how far it rises and grows on hover
const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const BY = new Map(DISHES.map(d => [slugify(d.name), d]));

let renderer = null, scene, camera, blobGeo, blobMat, glFailed = false, probe = null, pctx = null;
const all = new Map();      // canvas -> instance
const anim = new Set();     // instances that are moving right now
let raf = 0, loading = 0, shown = null;
const queue = [];

// as many pixels as the card shows on this screen (and no more): a card 350 px wide on a 2x screen needs 700
function pxFor(canvas) {
  const w = canvas.getBoundingClientRect().width || 360;
  return clamp(Math.round(w * Math.min(devicePixelRatio || 1, LOW ? 1.75 : 2) / 16) * 16, 320, 1024);
}

function initGL(canvas) {
  if (renderer || glFailed) return !!renderer;
  PX = pxFor(canvas);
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
  const d = VIEW / (2 * Math.tan(rad(14)));
  camera.position.set(0, d * Math.sin(rad(10)), d * Math.cos(rad(10)));
  camera.lookAt(0, 0, 0);
  blobGeo = new THREE.PlaneGeometry(1, 1);
  blobMat = blobMaterial();
  probe = document.createElement('canvas'); probe.width = probe.height = 128;
  pctx = probe.getContext('2d', { willReadFrequently: true });
  renderer.domElement.addEventListener('webglcontextlost', e => e.preventDefault());
  return true;
}

/* ---------------- loading, a few at a time ---------------- */
function pump() {
  while (loading < (LOW ? 2 : 3) && queue.length) {
    const inst = queue.shift();
    if (!inst.vis) { inst.state = 'idle'; continue; }       // scrolled away before its turn: ask again later
    loading++;
    loadEntry(BASE, { model: cardModel(inst.d), rot: inst.d.rot }).then(entry => {
      if (!initGL(inst.canvas)) throw new Error('no webgl');
      build(inst, entry);
    }).catch(() => { inst.state = 'failed'; inst.canvas.closest('.slot')?.classList.add('no3d'); })
      .finally(() => { loading--; pump(); });
  }
}

// where the dish is on screen right now: the box around its pixels, as shares of the picture
function measure() {
  pctx.clearRect(0, 0, 128, 128);
  pctx.drawImage(renderer.domElement, 0, 0, 128, 128);
  const a = pctx.getImageData(0, 0, 128, 128).data;
  let x0 = 128, y0 = 128, x1 = -1, y1 = -1;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    if (a[(y * 128 + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x0: x0 / 128, x1: (x1 + 1) / 128, y0: y0 / 128, y1: (y1 + 1) / 128 };
}

// Where each dish stands in its picture. Found once by search (solve, below) and stored in card-layout.js, so a phone
// does not have to render every dish dozens of times just to centre it. Dishes missing from the file are still searched for.
function solve(inst, entry, dd) {
  // find the size and spot that give every dish the same footing: standing on the same line, centred, and as big as
  // the card can take. Then turn it all the way round at hover size, see the widest and tallest it ever gets, and if that
  // would touch the edge of its picture, make it a little smaller and try again. So the turn can never cut it off.
  const sMax = SPAN * VIEW / (Math.hypot(entry.size.x, entry.size.z) * dd.s);
  dd.root.visible = true;
  const place = cap => {
    let s = 1, x = 0, y = 0;
    dd.spin.rotation.y = inst.rest;
    for (let i = 0; i < 9; i++) {
      dd.root.scale.setScalar(s);
      dd.root.position.set(x, y, 0);
      renderer.render(scene, camera);
      const b = measure(); if (!b) break;
      const ns = clamp(Math.min(1, s * Math.min(MAXW / (b.x1 - b.x0), MAXH / (b.y1 - b.y0))), 0.25, Math.min(2.4, cap));   // same look for all: only ever smaller, never stretched to fill
      const dx = (0.5 - (b.x0 + b.x1) / 2) * VIEW, dy = (YB - b.y1) * VIEW;   // how far off centre and off the standing line
      if (Math.abs(ns - s) < 0.006 * s && Math.abs(dx) < 0.012 * VIEW && Math.abs(dy) < 0.006 * VIEW) break;   // settled
      if (i < 6) s = ns;
      x += dx; y -= dy;                                                        // screen y counts down, world y counts up
    }
    return { s, x, y };
  };
  const envelope = ({ s, x, y }) => {
    const u = { x0: 1, x1: 0, y0: 1, y1: 0 };
    dd.root.scale.setScalar(s * (1 + GROW));
    dd.root.position.set(x, y + LIFT, 0);
    for (let k = 0; k < 8; k++) {
      dd.spin.rotation.y = inst.rest + k * TAU / 8;
      renderer.render(scene, camera);
      const b = measure(); if (!b) continue;
      u.x0 = Math.min(u.x0, b.x0); u.x1 = Math.max(u.x1, b.x1); u.y0 = Math.min(u.y0, b.y0); u.y1 = Math.max(u.y1, b.y1);
    }
    return u;
  };
  const EDGE = 0.035;                                // keep this much picture free on every side
  let cap = sMax, base = place(cap);
  for (let t = 0; t < 4; t++) {
    const u = envelope(base);
    const fx = (0.5 - EDGE) / Math.max(0.5 - u.x0, u.x1 - 0.5, 0.01);
    const fy = (u.y1 - EDGE) / Math.max(u.y1 - u.y0, 0.01);   // the bottom stays put, so only the top can run out of room
    const f = Math.min(fx, u.y0 < EDGE ? fy : 9, 1);
    if (f >= 0.995) break;
    cap = base.s * f * 0.97;
    base = place(cap);
  }
  return base;
}

function build(inst, entry) {
  if (shown) { shown.dd.root.visible = shown.blob.visible = false; shown = null; }   // only this dish may be in the scene while it is measured
  const dd = buildDish(entry, inst.d, TARGET, TILT);
  const blob = new THREE.Mesh(blobGeo, blobMat.clone());
  blob.rotation.x = -Math.PI / 2;
  blob.renderOrder = 1;
  dd.root.visible = blob.visible = false;
  scene.add(dd.root, blob);
  dd.ground = -(dd.height / 2) - 0.2;
  inst.dd = dd; inst.blob = blob; inst.entry = entry;
  inst.rest = REST_BY[inst.slug] ?? REST;
  inst.a = inst.rest;
  const L = LAYOUT[inst.slug];
  inst.base = L ? { s: L.s, x: L.x, y: L.y } : solve(inst, entry, dd);
  inst.state = 'ready';
  frame(inst);
  inst.canvas.classList.add('is-ready');
  if (inst.hoverT) wake(inst);
}

// Only a few dishes keep their textures in the graphics card at once; the least recently drawn hand theirs back (and
// are uploaded again by themselves if they are drawn once more).
const resident = [];
function use(entry) {
  const i = resident.indexOf(entry); if (i >= 0) resident.splice(i, 1);
  resident.push(entry);
  while (resident.length > (LOW ? 4 : 6)) releaseGPU(resident.shift().scene);
}

// A picture far off screen gives its pixels back; it is drawn again (quickly) when you scroll back near it.
function release(inst) {
  if (inst.state !== 'ready') return;
  anim.delete(inst);
  if (shown === inst) shown = null;
  scene.remove(inst.dd.root, inst.blob);
  inst.blob.material.dispose();
  inst.dd = inst.blob = inst.base = inst.entry = null;
  inst.canvas.width = inst.canvas.height = 0;
  inst.canvas.classList.remove('is-ready');
  inst.state = 'idle'; inst.h = inst.hoverT = inst.v = inst.p = 0; inst.target = null; inst.drag = false;
}

/* ---------------- drawing ---------------- */
function frame(inst) {
  const { dd, blob, base } = inst;
  if (shown && shown !== inst) { shown.dd.root.visible = shown.blob.visible = false; }
  shown = inst;
  const h = inst.h;
  const sc = base.s * (1 + GROW * h);
  dd.spin.rotation.y = inst.a;
  dd.tilt.rotation.x = rad(TILT) + inst.p;
  dd.root.visible = true;
  dd.root.scale.setScalar(sc);
  dd.root.position.set(base.x, base.y + LIFT * h, 0);
  blob.visible = true;
  blob.position.set(base.x, base.y + dd.ground * base.s, 0);
  const bs = dd.radius * 1.55 * base.s * (1 - 0.14 * h);
  blob.scale.set(bs, bs, 1);
  blob.material.opacity = 1 - 0.35 * h;
  renderer.render(scene, camera);
  inst.ctx.clearRect(0, 0, PX, PX);
  inst.ctx.drawImage(renderer.domElement, 0, 0);
  use(inst.entry);
}

function step(inst, t) {
  const dt = Math.min(0.05, (t - (inst.t || t)) / 1000);
  inst.t = t;
  inst.h += (inst.hoverT - inst.h) * Math.min(1, dt * 8);
  if (inst.drag) {                               // held: the hand turns it
    inst.target = null;
  } else if (inst.hoverT && !reduced) {          // pointed at: speed up and turn
    inst.target = null;
    inst.v += (SPIN - inst.v) * Math.min(1, dt * 5);
    inst.a += inst.v * dt;
  } else {                                       // let go: keep turning, slow down and land on the resting pose
    if (inst.target == null) inst.target = inst.rest + TAU * Math.ceil((inst.a - inst.rest + 0.5) / TAU);
    const K = 16, C = 2 * Math.sqrt(K);
    inst.v = clamp(inst.v + (K * (inst.target - inst.a) - C * inst.v) * dt, -4, 4);
    inst.a += inst.v * dt;
    if (Math.abs(inst.target - inst.a) < 0.004 && Math.abs(inst.v) < 0.03) { inst.a = inst.rest; inst.v = 0; inst.target = null; }
  }
  if (!inst.drag) { inst.p *= 1 - Math.min(1, dt * 7); if (Math.abs(inst.p) < 0.002) inst.p = 0; }   // the lean settles back
  if (!inst.hoverT && inst.h < 0.003) inst.h = 0;
  frame(inst);
  if (!inst.hoverT && !inst.drag && inst.h === 0 && inst.target == null && inst.v === 0 && inst.p === 0) anim.delete(inst);   // back at rest: stop drawing
}

function loop(t) {
  raf = 0;
  if (document.hidden || !anim.size) return;
  raf = requestAnimationFrame(loop);
  for (const inst of anim) step(inst, t);
}
function wake(inst) { if (inst.state !== 'ready') return; inst.t = 0; anim.add(inst); if (!raf) raf = requestAnimationFrame(loop); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && anim.size && !raf) raf = requestAnimationFrame(loop); });

/* ---------------- one per card ---------------- */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    const inst = all.get(e.target); if (!inst) return;
    inst.vis = e.isIntersecting;
    if (inst.vis && inst.state === 'idle') { inst.state = 'loading'; if (!renderer) PX = pxFor(inst.canvas); inst.canvas.width = inst.canvas.height = PX; queue.push(inst); pump(); }
  });
}, { rootMargin: '360px 120px' });
const far = new IntersectionObserver(entries => {
  entries.forEach(e => { const inst = all.get(e.target); if (inst && !e.isIntersecting) release(inst); });
}, { rootMargin: '1400px 900px' });

function bind(canvas) {
  if (all.has(canvas)) return;
  const card = canvas.closest('.prod'); if (!card) return;
  const d = BY.get(card.dataset.slug); if (!d) return;
  const inst = { canvas, card, d, slug: card.dataset.slug, ctx: canvas.getContext('2d'),
    state: 'idle', vis: false, h: 0, hoverT: 0, v: 0, a: 0, rest: REST, target: null, t: 0, p: 0, drag: false, moved: false, dd: null, blob: null, base: null };
  all.set(canvas, inst);
  // pointing at the card makes its dish lift and turn; touch screens have no pointing, so they keep the pose
  card.addEventListener('pointerenter', e => { if (e.pointerType === 'touch') return; inst.hoverT = 1; wake(inst); });
  card.addEventListener('pointerleave', () => { inst.hoverT = 0; wake(inst); });
  // drag the dish: it stays where it stands and turns (and leans a little) with your hand; let go and it keeps its spin
  const grab = card.querySelector('.dish-grab');
  if (grab) {
    let id = null, lx = 0, ly = 0, sx = 0, sy = 0, lt = 0, vel = 0, touch = false;
    grab.addEventListener('pointerdown', e => {
      if (e.button > 0 || id !== null) return;
      id = e.pointerId; touch = e.pointerType === 'touch';
      try { grab.setPointerCapture(id); } catch (_) {}
      sx = lx = e.clientX; sy = ly = e.clientY; lt = e.timeStamp; vel = 0;
      inst.drag = true; inst.moved = false; inst.hoverT = 1; inst.target = null; inst.v = 0;
      wake(inst);
    });
    grab.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - lx, dy = e.clientY - ly, dt = Math.max(1, e.timeStamp - lt);
      if (!inst.moved && Math.hypot(e.clientX - sx, e.clientY - sy) > 5) inst.moved = true;
      inst.a += dx * DRAG;
      inst.p = clamp(inst.p + dy * 0.005, -PITCH, PITCH);
      vel = vel * 0.6 + (dx * DRAG / dt * 1000) * 0.4;
      lx = e.clientX; ly = e.clientY; lt = e.timeStamp;
      wake(inst);
    });
    const end = e => {
      if (e.pointerId !== id) return;
      id = null; inst.drag = false;
      inst.v = clamp(vel, -6, 6);
      if (touch) inst.hoverT = 0;
      wake(inst);
    };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
    // a drag is not a click: do not open the dish page
    card.addEventListener('click', e => { if (inst.moved) { e.stopPropagation(); e.preventDefault(); inst.moved = false; } }, true);
  }
  io.observe(canvas);
  far.observe(canvas);
}
function scan(root) { (root || document).querySelectorAll('canvas.dish3d').forEach(bind); }

scan();
let pend = 0;
new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; scan(); }); })
  .observe(document.body, { childList: true, subtree: true });

/* ---------------- dev tool: work out every dish's stored spot ----------------
   Open the page with ?layouts=1 (at the top of the page, before any card is on screen), run  await __ffLayouts()  in the console and
   save the result as card-layout.js. Needed again only when a model or the picture framing changes. */
if (location.search.includes('layouts=1')) {
  window.__ffLayouts = async () => {
    const out = {};
    for (const d of DISHES) {
      const slug = slugify(d.name);
      const entry = await loadEntry(BASE, { model: 'm/lite/' + d.model.split('/').pop(), rot: d.rot });
      if (!initGL({ getBoundingClientRect: () => ({ width: 400 }) })) throw new Error('no webgl');
      renderer.setSize(800, 800, false); PX = 800;
      const dd = buildDish(entry, d, TARGET, TILT);
      dd.root.visible = false; scene.add(dd.root);
      const b = solve({ rest: REST_BY[slug] ?? REST, d, slug }, entry, dd);
      scene.remove(dd.root);
      out[slug] = { s: +b.s.toFixed(5), x: +b.x.toFixed(5), y: +b.y.toFixed(5) };
    }
    return out;
  };
}
