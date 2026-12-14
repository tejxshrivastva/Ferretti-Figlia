// Shared by La Vetrina and the product pages: load a dish, stand it up (centred on its own middle,
// laid on its side where the data says so), and give it a soft shadow to float above.
// No plate: the dish is the whole show.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const rad = THREE.MathUtils.degToRad;
export const clamp = THREE.MathUtils.clamp;
const loader = new GLTFLoader();
const cache = new Map(); // model url -> Promise<entry>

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
      return { scene, size, center: box.getCenter(new THREE.Vector3()), maxDim: Math.max(size.x, size.y, size.z) };
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
    if (cache.size > 9) cache.delete(cache.keys().next().value); // forget the oldest (GC reclaims it)
  }
  return p;
}

// root -> tilt (leans the top a little towards the viewer) -> spin (turns) -> the dish itself.
// `target` is how big the dish is in world units (its longest side).
export function buildDish(entry, d, target, tiltDeg = 12) {
  const s = target / entry.maxDim;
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
    grd.addColorStop(0, 'rgba(255,214,222,0.34)');
    grd.addColorStop(0.5, 'rgba(255,214,222,0.14)');
    grd.addColorStop(1, 'rgba(255,214,222,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    blobTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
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
