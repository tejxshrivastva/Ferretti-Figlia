// The item taped to the wall in the footer (a heart donut), drawn live in 3D. The tape is generated here too: a strip of duct tape that is draped over the
// donut's shape (it rises over the donut, tents across the hole and lies flat on the wall at both ends). The tape never moves; the donut wobbles and tips
// underneath it, playfully, quicker when you point at it and with a hard jiggle while you hold it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BASE3D } from './vetrina-data.js';
import { rad, clamp, loadEntry, addLights, LOW } from './dish-core.js';

const host = document.querySelector('[data-tape]');
const cv = host && host.querySelector('.tp-3d');
const foot = document.querySelector('.ff-foot');
// the donut (and its generated tape) is only fetched and built when the footer is a couple of screens away, so a visitor who never gets there pays nothing
if (cv && foot) {
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); boot(); } }, { rootMargin: '1600px 0px' });
  io.observe(foot);
}

// the tape's look: a woven silver-grey cloth, drawn once on a small canvas
function tapeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#9ba1a7'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 2) {                       // the weave: fine crossing threads
    g.fillStyle = i % 4 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.10)'; g.fillRect(0, i, 256, 1);
    g.fillStyle = i % 4 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.08)'; g.fillRect(i, 0, 1, 256);
  }
  for (let n = 0; n < 1400; n++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${Math.random() * .05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// the top surface of the donut as a height map: for every cell, how far forward the donut reaches (rasterised from its triangles)
function heightMap(model, half, N) {
  const hm = new Float32Array(N * N).fill(-1e9);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const cell = (2 * half) / N;
  let zmin = 1e9;
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const tri = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < tri; t++) {
      for (let k = 0; k < 3; k++) { v[k].fromBufferAttribute(pos, idx ? idx.getX(t * 3 + k) : t * 3 + k).applyMatrix4(o.matrixWorld); if (v[k].z < zmin) zmin = v[k].z; }
      const x0 = Math.max(0, Math.floor((Math.min(v[0].x, v[1].x, v[2].x) + half) / cell)), x1 = Math.min(N - 1, Math.ceil((Math.max(v[0].x, v[1].x, v[2].x) + half) / cell));
      const y0 = Math.max(0, Math.floor((Math.min(v[0].y, v[1].y, v[2].y) + half) / cell)), y1 = Math.min(N - 1, Math.ceil((Math.max(v[0].y, v[1].y, v[2].y) + half) / cell));
      const ax = v[0].x, ay = v[0].y, bx = v[1].x, by = v[1].y, cx = v[2].x, cy = v[2].y;
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-12) continue;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const px = -half + (i + 0.5) * cell, py = -half + (j + 0.5) * cell;
        const w0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, w1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
        const z = w0 * v[0].z + w1 * v[1].z + w2 * v[2].z;
        if (z > hm[j * N + i]) hm[j * N + i] = z;
      }
    }
  });
  return { hm, zmin, cell };
}
const blur = (a, N, r) => {                               // box blur, twice (in x then y), edges clamped
  const t = new Float32Array(a.length), o = new Float32Array(a.length), s = 2 * r + 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let sum = 0; for (let k = -r; k <= r; k++) sum += a[j * N + clamp(i + k, 0, N - 1)]; t[j * N + i] = sum / s; }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let sum = 0; for (let k = -r; k <= r; k++) sum += t[clamp(j + k, 0, N - 1) * N + i]; o[j * N + i] = sum / s; }
  return o;
};
const dilate = (a, N, r) => {                             // max filter in a disc
  const o = new Float32Array(a.length);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let m = -1e9;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (di * di + dj * dj > r * r) continue;
      const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const z = a[y * N + x]; if (z > m) m = z;
    }
    o[j * N + i] = m;
  }
  return o;
};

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
  const wide = Math.max(...dims.filter((_, i) => i !== thin));      // the donut's diameter, in model units

  // ---- the tape, generated to fit the donut (all in the donut's own units; it is scaled with it) ----
  const ANG = rad(41), ca = Math.cos(ANG), sa = Math.sin(ANG);       // the tape climbs to the right at 41 degrees, like the photo it replaces
  const D = wide, N = 150, half = 0.95 * D;
  const { hm, zmin, cell } = heightMap(wob, half, N);
  const z0 = zmin + 0.01 * D, clear = 0.075 * D;                      // the wall (back of the donut) and how far the tape floats over the donut
  const front = new Float32Array(N * N);
  for (let i = 0; i < front.length; i++) front[i] = hm[i] < -1e8 ? z0 : hm[i];
  let env = dilate(front, N, Math.round(0.07 * D / cell));            // tent over small gaps and dips
  env = blur(env, N, Math.round(0.06 * D / cell)); env = blur(env, N, Math.round(0.05 * D / cell));
  for (let i = 0; i < env.length; i++) env[i] = Math.max(z0, env[i] + clear * 0.5, front[i] + clear);
  env = blur(env, N, Math.round(0.03 * D / cell));
  const zAt = (x, y) => {                                              // bilinear lookup, flat on the wall outside the map
    const gx = (x + half) / cell - 0.5, gy = (y + half) / cell - 0.5;
    if (gx < 0 || gy < 0 || gx > N - 1 || gy > N - 1) return z0;
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, i1 = Math.min(N - 1, i + 1), j1 = Math.min(N - 1, j + 1);
    return (env[j * N + i] * (1 - fx) + env[j * N + i1] * fx) * (1 - fy) + (env[j1 * N + i] * (1 - fx) + env[j1 * N + i1] * fx) * fy;
  };
  const L = 1.75 * D, WT = 0.34 * D, NU = 170, NV = 20;
  const zc = new Float32Array(NU + 1);                                 // the height along the middle of the tape, smoothed so it runs taut
  for (let i = 0; i <= NU; i++) { const u = -L / 2 + (L * i) / NU; let m = z0; for (let k = -2; k <= 2; k++) { const v = (k / 2) * WT / 2; m = Math.max(m, zAt(u * ca - v * sa, u * sa + v * ca)); } zc[i] = m; }
  const zs = new Float32Array(NU + 1);
  for (let pass = 0; pass < 3; pass++) { for (let i = 0; i <= NU; i++) { let s = 0, c = 0; for (let k = -8; k <= 8; k++) { const q = zc[clamp(i + k, 0, NU)]; s += q; c++; } zs[i] = s / c; } zc.set(zs); }
  const pos = new Float32Array((NU + 1) * (NV + 1) * 3), uv = new Float32Array((NU + 1) * (NV + 1) * 2), col = new Float32Array((NU + 1) * (NV + 1) * 3);
  const idxs = [];
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const u = -L / 2 + (L * i) / NU, v = -WT / 2 + (WT * j) / NV, k = i * (NV + 1) + j;
    const x = u * ca - v * sa, y = u * sa + v * ca;
    const across = 1 - Math.pow((2 * v) / WT, 2);                      // 1 in the middle, 0 at the edges
    let z = zc[i] * 0.55 + Math.max(z0, zAt(x, y)) * 0.45;             // follows the donut across the tape too, but not all the way
    const over = clamp((z - z0) / (0.5 * clear + 1e-6), 0, 1);         // wrinkles only where the tape is up on the donut
    z += over * 0.007 * D * (Math.sin(u * 15 / D + 1.7 * Math.sin(v * 9 / D + u * 2.5 / D)) + 0.5 * Math.sin(u * 27 / D + 3 * v / D + 1.3)) * (0.4 + 0.6 * across);
    z += 0.012 * D * across * over;                                    // a slight bow across the width
    z = Math.max(z, z0 + 0.004 * D);
    pos.set([x, y, z], k * 3);
    uv.set([(u / L) * 16, v / WT], k * 2);
    const edge = 0.82 + 0.18 * Math.min(1, across * 3);                // the cut edges are a little darker
    col.set([edge, edge, edge], k * 3);
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1; idxs.push(a, c, b, b, c, d); }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tg.setIndex(idxs); tg.computeVertexNormals();
  const tex = tapeTexture();
  const tapeMesh = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.0, color: 0x9da2a8, vertexColors: true, roughness: 0.58, metalness: 0.12, side: THREE.DoubleSide, envMapIntensity: 0.75 }));
  const tape = new THREE.Group(); tape.add(tapeMesh); scene.add(tape);

  let W = 1, H = 1, visH = 1, visW = 1, k0 = 1;
  function resize() {
    W = Math.max(2, cv.clientWidth); H = Math.max(2, cv.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LOW ? 1.5 : 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2)); visW = visH * (W / H);
    const boxW = visW * (host.offsetWidth / W);                      // the sticker box, in world units (the canvas is a little bigger than the box)
    k0 = (0.6 * boxW) / D;                                            // the donut is about 60% of the sticker's width
    wob.scale.setScalar(k0); tape.scale.setScalar(k0);
    wob.position.y = tape.position.y = -0.01 * visH;
  }
  new ResizeObserver(resize).observe(cv);
  resize();

  let vis = true, raf = 0, prev = 0, phase = 0, hover = false, held = false, speed = 1;
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis) wake(); }).observe(foot);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  host.addEventListener('pointerenter', () => { hover = true; });
  host.addEventListener('pointerleave', () => { hover = false; });
  new MutationObserver(() => { held = host.classList.contains('is-held'); }).observe(host, { attributes: true, attributeFilter: ['class'] });
  function wake() { if (!raf && vis && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(frame); } }

  const axisT = new THREE.Vector3(ca, sa, 0), axisP = new THREE.Vector3(-sa, ca, 0), axisZ = new THREE.Vector3(0, 0, 1);
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
  function frame(t) {
    raf = 0; if (!vis || document.hidden) return;
    const dt = clamp((t - prev) / 1000, 0.001, 0.05); prev = t;
    speed += ((held ? 3.2 : hover ? 1.9 : 1) - speed) * Math.min(1, dt * 5);
    if (!reduced) {
      phase += dt * speed;
      const amp = held ? 1.5 : 1;
      // the donut rocks mostly ALONG the tape's own axis (so it never pokes through), turns a little in the plane, and nods a little across it
      const a1 = (Math.sin(phase * 1.7) * 0.4 + Math.sin(phase * 3.1 + 1) * 0.12) * amp;
      const a2 = Math.sin(phase * 1.25 + 0.8) * 0.1 * amp;
      const a3 = (Math.sin(phase * 2.2 + 2) * 0.15 + Math.sin(phase * 3.7) * 0.04) * amp;
      q1.setFromAxisAngle(axisT, a1); q2.setFromAxisAngle(axisP, a2); q3.setFromAxisAngle(axisZ, a3);
      wob.quaternion.copy(q3).multiply(q1).multiply(q2);
      const sq = 1 + Math.sin(phase * 3.4) * 0.03 * amp;
      faceUp.scale.set(sq, 1 / sq, 1);
      wob.position.x = Math.sin(phase * 1.1) * 0.04 * amp;
      wob.position.y = -0.01 * visH + Math.sin(phase * 2.4) * 0.04 * amp;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  wake();
}
