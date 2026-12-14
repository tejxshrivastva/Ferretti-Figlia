// Dish viewer: one dish on one plate, drawn straight onto the page (transparent canvas,
// no box, no table). Used by the product pages. Drag to turn the plate (the food is a
// child of the plate, so it can never leave it). Mouse up/down tilts the view. Idle: slow auto-turn.
//
//   const v = createDishViewer(el, dish, { base, onStatus });
//   v.setDish(otherDish);   // old plate sinks into the table, the new one rises, spinning
//   v.dispose();            // frees the WebGL context
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BG = '#fafafa';
const rad = THREE.MathUtils.degToRad;
const clamp = THREE.MathUtils.clamp;
const loader = new GLTFLoader();

/* ---- shared, renderer-independent caches ---- */
let plateP = null;
const dishP = new Map(); // model url -> Promise<entry>
let tableTex = null, shadowTex = null, foodShadowTex = null;

function prep(obj, envI) {
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(m => { if ('envMapIntensity' in m) m.envMapIntensity = envI; });
  });
}
function loadPlate(base) {
  if (!plateP) {
    plateP = loader.loadAsync(base + 'plate/model/plate.glb').then(g => {
      const scene = g.scene;
      prep(scene, 0.85);
      const box = new THREE.Box3().setFromObject(scene);
      scene.position.y = -box.min.y;
      scene.updateMatrixWorld(true);
      const hits = new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0)).intersectObject(scene, true);
      return { scene, top: hits.length ? hits[0].point.y : (box.max.y - box.min.y) * 0.4 };
    });
    plateP.catch(() => { plateP = null; });
  }
  return plateP;
}
function loadDish(base, d, onProgress) {
  const url = base + d.model;
  let p = dishP.get(url);
  if (!p) {
    p = loader.loadAsync(url, onProgress).then(g => {
      const scene = g.scene;
      prep(scene, 0.6);
      scene.updateMatrixWorld(true);
      // measure the dish the way it will sit on the plate (some are laid on their side)
      const probe = new THREE.Group();
      probe.add(scene.clone(true));
      if (d.rot) probe.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
      probe.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(probe, !!d.rot);
      const size = box.getSize(new THREE.Vector3());
      return { scene, box, size, center: box.getCenter(new THREE.Vector3()), maxDim: Math.max(size.x, size.y, size.z) };
    });
    p.catch(() => dishP.delete(url));
    dishP.set(url, p);
    if (dishP.size > 6) dishP.delete(dishP.keys().next().value); // forget the oldest (GC reclaims it)
  }
  return p;
}
function makeTableTexture(maxAniso) {
  if (tableTex) return tableTex;
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e9ea'; g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const n = (Math.random() - 0.5) * 7;
    px[i] += n; px[i + 1] += n; px[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  tableTex = new THREE.CanvasTexture(c);
  tableTex.colorSpace = THREE.SRGBColorSpace;
  tableTex.wrapS = tableTex.wrapT = THREE.RepeatWrapping;
  tableTex.repeat.set(24, 24);
  tableTex.anisotropy = maxAniso;
  return tableTex;
}
// a soft dark patch under the food, on the plate: this is what makes it look like it rests there
function makeFoodShadowTexture() {
  if (foodShadowTex) return foodShadowTex;
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0.5)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  foodShadowTex = new THREE.CanvasTexture(c);
  return foodShadowTex;
}
function makeShadowTexture() {
  if (shadowTex) return shadowTex;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0.62)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.38)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

export function createDishViewer(el, dish, opts = {}) {
  const base = opts.base;
  const onStatus = opts.onStatus || (() => {});
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    onStatus('The 3D view needs WebGL, which this browser has switched off.');
    return { setDish() {}, dispose() {}, unsupported: true };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  el.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 90);

  scene.add(new THREE.HemisphereLight(0xfff1e0, 0x24140e, 0.62));
  const wide = new THREE.SpotLight(0xffe6cf, 150, 0, 0.8, 1, 2);
  wide.position.set(-1.1, 8, 2.6); wide.target.position.set(0, 0, -0.4);
  wide.castShadow = true;
  wide.shadow.mapSize.set(2048, 2048); wide.shadow.bias = -0.00015; wide.shadow.normalBias = 0.012;
  wide.shadow.camera.near = 3; wide.shadow.camera.far = 18;
  scene.add(wide, wide.target);
  const hero = new THREE.SpotLight(0xfff0de, 120, 0, 0.3, 0.9, 2);
  hero.position.set(1.4, 6.4, 2.6); hero.target.position.set(0, 0.2, 0);
  scene.add(hero, hero.target);
  const rim = new THREE.DirectionalLight(0xffc6b4, 1.0); rim.position.set(-3.5, 3, -4.5); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff4ea, 0.32); fill.position.set(-4, 2.5, 3); scene.add(fill);

  // invisible ground: it only shows the plate's shadow, so the plate sits on the page itself
  const table = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.ShadowMaterial({ opacity: 0.16 }));
  table.rotation.x = -Math.PI / 2; table.receiveShadow = true;
  scene.add(table);
  const shadowGeo = new THREE.PlaneGeometry(2.55, 2.55);
  const shadowTx = makeShadowTexture();
  const foodShadowGeo = new THREE.PlaneGeometry(1, 1);
  const foodShadowMat = new THREE.MeshBasicMaterial({ map: makeFoodShadowTexture(), transparent: true, depthWrite: false });

  const view = { d: 7, elev: rad(34), elevTarget: rad(34), lookY: 0.22 };
  const DEFAULT_ELEV = rad(34);
  let plate = null, cur = null, token = 0, disposed = false;
  const leaving = [];
  const drag = { on: false, id: 0, x: 0, y: 0, t: 0, vel: 0 };
  let lastInteract = performance.now(), raf = 0, lastT = 0;

  function layout() {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(rad(camera.fov / 2));
    const wide = w >= 1000;
    // how wide the plate should look on screen: big, but never wider than the page can hold
    const pw = wide ? Math.min(0.46 * w, 1.0 * h) : Math.min(0.92 * w, 1.15 * h);
    view.d = clamp(1.9 / ((pw / w) * 2 * tanH * camera.aspect), 3, 24);
    // drop the plate a little below the middle so the dish name can sit behind its top edge
    const shift = Math.round((wide ? 0.07 : -0.05) * h);
    camera.setViewOffset(w, h, 0, -shift, w, h);
    camera.updateProjectionMatrix();
  }

  function makeServing(entry, d) {
    const group = new THREE.Group();
    const spin = new THREE.Group();
    group.add(spin);
    spin.add(plate.scene.clone(true));
    const holder = new THREE.Group();
    const s = d.size / entry.maxDim;
    const rg = new THREE.Group();
    rg.add(entry.scene.clone(true));
    if (d.rot) rg.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
    holder.add(rg);
    holder.scale.setScalar(s);
    holder.position.set(-entry.center.x * s, plate.top - entry.box.min.y * s - (d.sink || 0.008) * d.size, -entry.center.z * s);
    spin.add(holder);
    const rest = new THREE.Mesh(foodShadowGeo, foodShadowMat);
    rest.rotation.x = -Math.PI / 2;
    rest.scale.set(entry.size.x * s * 1.18, entry.size.z * s * 1.18, 1);
    rest.position.y = plate.top + 0.003;
    rest.renderOrder = 2;
    spin.add(rest);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTx, transparent: true, depthWrite: false });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1;
    scene.add(group, shadow);
    return { group, spin, shadow, shadowMat, user: 0, spinV: 0, auto: 0, born: performance.now() + 120, kicked: false, leaveT: 0 };
  }
  function removeServing(sv) { scene.remove(sv.group, sv.shadow); sv.shadowMat.dispose(); }

  async function setDish(d) {
    const my = ++token;
    onStatus('Plating');
    let entry;
    try {
      if (!plate) plate = await loadPlate(base);
      entry = await loadDish(base, d, ev => { if (my === token && ev.total) onStatus('Plating · ' + Math.round(ev.loaded / ev.total * 100) + '%'); });
    } catch (err) {
      if (my === token) onStatus('This one is still in the oven');
      return;
    }
    if (disposed || my !== token) return;
    onStatus('');
    if (cur) { cur.leaveT = performance.now(); leaving.push(cur); }
    cur = makeServing(entry, d);
    lastInteract = performance.now();
    kick();
  }

  function place(sv, now, dt, isCur) {
    let e = clamp((now - sv.born) / 1100, 0, 1);
    e = 1 - Math.pow(1 - e, 3);
    if (!isCur) { const l = clamp((now - sv.leaveT) / 420, 0, 1); e = 1 - l * l; }
    sv.group.position.set(0, (1 - e) * 0.9, 0);
    sv.group.scale.setScalar(0.9 + 0.1 * e);
    sv.shadow.position.set(0, 0.004, 0);
    sv.shadow.scale.setScalar(0.6 + 0.4 * e);
    sv.shadowMat.opacity = e;
    if (isCur) {
      if (!sv.kicked && now >= sv.born) { sv.kicked = true; sv.spinV = reduced ? 0 : 8; }
      if (!drag.on) {
        sv.user += sv.spinV * dt;
        sv.spinV *= Math.pow(0.07, dt);
        const idle = now - lastInteract;
        const want = (!reduced && idle > 2400) ? 0.2 : 0;
        sv.auto += (want - sv.auto) * Math.min(1, dt * (want ? 1.2 : 3));
        sv.user += sv.auto * dt;
      }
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
    if (cur) place(cur, now, dt, true);
    for (let i = leaving.length - 1; i >= 0; i--) {
      place(leaving[i], now, dt, false);
      if (now - leaving[i].leaveT > 440) { removeServing(leaving[i]); leaving.splice(i, 1); }
    }
    if (!drag.on && now - lastInteract > 4500) view.elevTarget += (DEFAULT_ELEV - view.elevTarget) * Math.min(1, dt * 0.8);
    view.elev += (view.elevTarget - view.elev) * Math.min(1, dt * 6);
    target.set(0, view.lookY, 0);
    camera.position.set(0, target.y + view.d * Math.sin(view.elev), view.d * Math.cos(view.elev));
    camera.lookAt(target);
    renderer.render(scene, camera);
  }
  function kick() { if (!raf && !disposed) { lastT = 0; raf = requestAnimationFrame(frame); } }

  /* ---- drag to turn ---- */
  const onDown = e => {
    if (!cur || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.on = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.vel = 0; drag.t = performance.now();
    cur.spinV = 0;
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    el.classList.add('is-dragging');
    lastInteract = drag.t;
    opts.onInteract && opts.onInteract();
  };
  const onMove = e => {
    if (!drag.on || e.pointerId !== drag.id || !cur) return;
    const now = performance.now();
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    const dt = Math.max(8, now - drag.t) / 1000;
    drag.t = now;
    const k = 0.0085;
    cur.user += dx * k;
    drag.vel = drag.vel * 0.55 + (dx * k / dt) * 0.45;
    if (e.pointerType === 'mouse') view.elevTarget = clamp(view.elevTarget + dy * 0.004, rad(14), rad(54));
    lastInteract = now;
  };
  const onUp = e => {
    if (!drag.on || (e && e.pointerId !== drag.id)) return;
    drag.on = false;
    el.classList.remove('is-dragging');
    if (cur) cur.spinV = performance.now() - drag.t > 90 ? 0 : drag.vel;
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
    setDish,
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
      table.geometry.dispose(); table.material.dispose(); shadowGeo.dispose(); foodShadowGeo.dispose(); foodShadowMat.dispose();
      [cur, ...leaving].forEach(sv => sv && sv.shadowMat.dispose());
      scene.environment && scene.environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    }
  };
}
