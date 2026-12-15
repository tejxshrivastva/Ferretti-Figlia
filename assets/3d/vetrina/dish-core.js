// Shared by La Vetrina and the product pages: load a dish, stand it up (centred on its own middle,
// laid on its side where the data says so), and give it a soft shadow to float above.
// No plate: the dish is the whole show.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const rad = THREE.MathUtils.degToRad;
export const clamp = THREE.MathUtils.clamp;
const loader = new GLTFLoader();
const cache = new Map(); // model url -> Promise<entry>

// How big a dish LOOKS, not how long its longest side is: the area of its silhouette (convex outline), averaged over a half turn,
// seen from a little above. A flat wide cake and a tall loaf with the same number come out looking the same size.
function visualSize(probe) {
  const pts = [], v = new THREE.Vector3();
  probe.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 1200));
    for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); pts.push(v.x, v.y, v.z); }
  });
  const n = pts.length / 3;
  if (n < 3) return 1;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += pts[i * 3]; cy += pts[i * 3 + 1]; cz += pts[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  const E = rad(28), ce = Math.cos(E), se = Math.sin(E), A = 6;
  let total = 0;
  for (let k = 0; k < A; k++) {
    const th = (k / A) * Math.PI, c = Math.cos(th), sn = Math.sin(th);
    const P = [];
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3] - cx, y = pts[i * 3 + 1] - cy, z = pts[i * 3 + 2] - cz;
      const X = x * c + z * sn, Z = -x * sn + z * c;
      P.push([X, y * ce - Z * se]);
    }
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const H = lo.slice(0, -1).concat(up.slice(0, -1));
    let a = 0;
    for (let i = 0; i < H.length; i++) { const p = H[i], q = H[(i + 1) % H.length]; a += p[0] * q[1] - q[0] * p[1]; }
    total += Math.abs(a) / 2;
  }
  return Math.sqrt(total / A);
}

export const VISK = 1.3;   // turns "visual size" back into a number of the same scale as a longest side

export function loadEntry(base, d, onProgress) {
  const url = base + d.model;
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url, onProgress).then(g => {
      const scene = g.scene;
      scene.traverse(o => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => { if ('envMapIntensity' in m) m.envMapIntensity = 0.85; });
      });
      scene.updateMatrixWorld(true);
      // measure the dish the way it will stand (some are laid on their side)
      const probe = new THREE.Group();
      probe.add(scene.clone(true));
      if (d.rot) probe.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
      probe.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(probe, !!d.rot);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      return { scene, size, center: box.getCenter(new THREE.Vector3()), maxDim, vis: visualSize(probe) || maxDim };
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
    if (cache.size > 9) cache.delete(cache.keys().next().value); // forget the oldest (GC reclaims it)
  }
  return p;
}

// root -> tilt (leans the top a little towards the viewer) -> spin (turns) -> the dish itself.
// `target` is how big the dish LOOKS in world units: every dish is scaled so its silhouette has the same area (see visualSize),
// so all of them look about the same size whatever their shape.
export function buildDish(entry, d, target, tiltDeg = 12) {
  const s = target / (entry.vis * VISK);
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const spin = new THREE.Group();
  const holder = new THREE.Group();
  const rg = new THREE.Group();
  rg.add(entry.scene.clone(true));
  if (d.rot) rg.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
  holder.add(rg);
  holder.scale.setScalar(s);
  holder.position.set(-entry.center.x * s, -entry.center.y * s, -entry.center.z * s);
  spin.add(holder);
  tilt.add(spin);
  tilt.rotation.x = rad(tiltDeg);
  root.add(tilt);
  const w = Math.hypot(entry.size.x, entry.size.z) * s;
  return { root, tilt, spin, s, radius: w / 2, height: entry.size.y * s };
}

let blobTex = null;
export function blobMaterial() {
  if (!blobTex) {
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.30)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.11)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    blobTex = new THREE.CanvasTexture(c);
  }
  // the ground shadow is switched off everywhere: the material is never drawn (every dish floats clean, with no shadow under it)
  return new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, visible: false });
}

export function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xfff1e0, 0x3a2418, 0.8));
  const key = new THREE.DirectionalLight(0xfff0de, 2.4);
  key.position.set(2.6, 6, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffd6c4, 1.4);
  rim.position.set(-4, 3, -4.5);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff4ea, 0.7);
  fill.position.set(-4, 1.5, 4);
  scene.add(fill);
}
