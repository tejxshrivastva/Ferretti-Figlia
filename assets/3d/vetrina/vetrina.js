// La Vetrina: every dish in a list on the left, and on the right the plates of one counter
// laid out in a semicircle, drawn straight onto the page (transparent canvas).
// One plate at a time comes forward and turns. After about five seconds the next one does,
// and when a counter runs out the semicircle changes to the next counter.
// Food is a child of the plate, so it can never leave it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATS, DISHES, FEATURED } from './vetrina-data.js?v=3';

const root = document.getElementById('vetrina');
if (root) init();

function init() {
  const BASE = new URL('../', import.meta.url).href; // the 3d/ folder
  const N = DISHES.length;
  const TAU = Math.PI * 2;
  const rad = THREE.MathUtils.degToRad;
  const clamp = THREE.MathUtils.clamp;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = s => root.querySelector(s);
  const stage = $('[data-vt-stage]');
  const listEl = $('[data-vt-list]');
  const statusEl = $('[data-vt-status]');
  const hintEl = $('[data-vt-hint]');
  const catEl = $('[data-vt-cat]');

  const DWELL = 5000;      // how long one plate stays in front
  const HOLD_AFTER = 9000; // after you pick something, wait this long before auto-play resumes
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  DISHES.forEach(d => { d.slug = slugify(d.name); });

  /* ---------------- The list ---------------- */
  const catIdx = key => DISHES.map((d, i) => d.cat === key ? i : -1).filter(i => i >= 0);
  const groupHTML = c => '<div class="vt-group"><p class="vt-gh"><b>' + esc(c.label) + '</b><span>' + esc(c.en) + '</span></p><ul>' +
    catIdx(c.key).map(i => '<li><button type="button" class="vt-item" data-i="' + i + '" aria-current="false"><span class="no">' + pad(i + 1) + '</span><span class="nm">' + esc(DISHES[i].name) + '</span></button></li>').join('') +
    '</ul></div>';
  const byKey = k => CATS.find(c => c.key === k);
  listEl.innerHTML =
    '<div class="vt-col">' + groupHTML(byKey('pasticceria')) + groupHTML(byKey('speciali')) + '</div>' +
    '<div class="vt-col">' + groupHTML(byKey('torte')) + groupHTML(byKey('cucina')) + '</div>';
  const items = [...listEl.querySelectorAll('.vt-item')];

  let cur = FEATURED >= 0 ? FEATURED : 0;
  let catKey = DISHES[cur].cat;
  let activeSince = performance.now();
  let lastInteract = -1e9;
  let hovering = false;

  function markActive() {
    items.forEach(b => {
      const on = +b.dataset.i === cur;
      b.setAttribute('aria-current', on);
      if (!on) b.style.removeProperty('--p');
    });
  }
  markActive();

  function select(i, byUser) {
    i = ((i % N) + N) % N;
    if (byUser) lastInteract = performance.now();
    if (i === cur) return;
    cur = i;
    activeSince = performance.now();
    markActive();
    if (DISHES[i].cat !== catKey) buildCategory(DISHES[i].cat);
    kick();
  }

  listEl.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) select(+b.dataset.i, true); });
  listEl.addEventListener('pointerenter', () => { hovering = true; });
  listEl.addEventListener('pointerleave', () => { hovering = false; activeSince = Math.max(activeSince, performance.now() - DWELL * 0.4); });

  /* ---------------- 3D ---------------- */
  let started = false, ready = false, visible = false, raf = 0;
  let renderer, scene, camera, plateProto, PLATE_TOP = 0.03, shadowGeo, shadowTex, foodShadowGeo, foodShadowMat;
  const cache = new Map();      // dish index -> parsed GLB
  const loader = new GLTFLoader();
  let servings = [];            // the plates on the table now (current counter)
  let dying = [];               // plates of the previous counter, shrinking away
  let layoutInfo = { R: 3.4, thMax: rad(70), n: 1 };
  let buildToken = 0, statusTimer = 0;
  const view = { d: 13, elev: rad(56), lookY: 0.2, lookZ: -1.6 };
  const drag = { down: false, on: false, id: 0, x: 0, y: 0, x0: 0, y0: 0, t: 0, t0: 0, vel: 0, sv: null };
  let hintGone = false;

  function setStatus(t) { statusEl.textContent = t || ''; statusEl.classList.toggle('is-on', !!t); }

  function contactShadowTexture() {
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.62)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.38)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(c);
  }
  function prepMeshes(obj, envI) {
    obj.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(m => { if ('envMapIntensity' in m) m.envMapIntensity = envI; });
    });
  }
  // Up to eight plates on screen at once: keep their textures small.
  function shrinkTextures(obj, max) {
    const done = new Set();
    obj.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(m => ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'].forEach(k => {
        const t = m[k];
        if (!t || done.has(t)) return;
        done.add(t);
        const img = t.image;
        if (!img || !img.width || Math.max(img.width, img.height) <= max) return;
        const f = max / Math.max(img.width, img.height);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, c.width, c.height);
        if (img.close) img.close();
        t.image = c; t.needsUpdate = true;
      }));
    });
  }
  function uploadTextures(obj) {
    obj.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(m => ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'].forEach(k => { if (m[k]) renderer.initTexture(m[k]); }));
    });
  }
  function disposeObj(obj) {
    obj.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(m => { Object.values(m).forEach(v => { if (v && v.isTexture) v.dispose(); }); m.dispose(); });
    });
  }

  function getDish(i) {
    const hit = cache.get(i);
    if (hit) { hit.used = performance.now(); return hit.promise; }
    const d = DISHES[i];
    const entry = { used: performance.now(), scene: null };
    entry.promise = loader.loadAsync(BASE + d.model).then(g => {
      const sc = g.scene;
      prepMeshes(sc, 0.6);
      shrinkTextures(sc, 768);
      sc.updateMatrixWorld(true);
      // measure the dish the way it will sit on the plate (some are laid on their side)
      const probe = new THREE.Group();
      probe.add(sc.clone(true));
      if (d.rot) probe.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
      probe.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(probe, !!d.rot);
      const size = box.getSize(new THREE.Vector3());
      entry.box = box; entry.size = size; entry.center = box.getCenter(new THREE.Vector3());
      entry.maxDim = Math.max(size.x, size.y, size.z);
      uploadTextures(sc);
      entry.scene = sc;
      return entry;
    });
    entry.promise.catch(() => cache.delete(i));
    cache.set(i, entry);
    return entry.promise;
  }
  function evict() {
    const keep = new Set(catIdx(catKey));
    const next = CATS[(CATS.findIndex(c => c.key === catKey) + 1) % CATS.length];
    catIdx(next.key).forEach(i => keep.add(i));
    [...cache.entries()].forEach(([i, e]) => {
      if (keep.has(i) || !e.scene) return;
      disposeObj(e.scene);
      cache.delete(i);
    });
  }

  function makeServing(i, entry, slot) {
    const d = DISHES[i];
    const group = new THREE.Group();
    const spin = new THREE.Group();
    group.add(spin);
    spin.add(plateProto.clone(true));
    const holder = new THREE.Group();
    const s = d.size / entry.maxDim;
    const rg = new THREE.Group();
    rg.add(entry.scene.clone(true));
    if (d.rot) rg.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
    holder.add(rg);
    holder.scale.setScalar(s);
    holder.position.set(-entry.center.x * s, PLATE_TOP - entry.box.min.y * s - (d.sink || 0.008) * d.size, -entry.center.z * s);
    spin.add(holder);
    // a soft dark patch under the food, on the plate: this is what makes it look like it rests there
    const rest = new THREE.Mesh(foodShadowGeo, foodShadowMat);
    rest.rotation.x = -Math.PI / 2;
    rest.scale.set(entry.size.x * s * 1.18, entry.size.z * s * 1.18, 1);
    rest.position.y = PLATE_TOP + 0.003;
    rest.renderOrder = 2;
    spin.add(rest);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 1;
    scene.add(group, shadow);
    const sv = { i, group, spin, shadow, shadowMat, slot, user: 0, act: 0, born: performance.now(), die: 0, kill: false, cx: 0, cy: 0, cz: 0, cr: 1 };
    return sv;
  }
  function removeServing(sv) { scene.remove(sv.group, sv.shadow); sv.shadowMat.dispose(); }

  // Where do the plates of a counter go? Evenly along a semicircle that opens towards the viewer.
  function arc(n) {
    const step = n > 1 ? Math.min(rad(42), rad(180) / (n - 1)) : 0;
    const thMax = step * (n - 1) / 2;
    const sc = 0.82;
    const R = n > 1 ? clamp(1.7 / (2 * Math.sin(step / 2)), 2.3, 4.8) : 2;
    const slots = [];
    for (let k = 0; k < n; k++) {
      const th = (k - (n - 1) / 2) * step;
      slots.push({ th, sc });
    }
    return { R, thMax, n, slots, sc };
  }

  async function buildCategory(key) {
    const token = ++buildToken;
    catKey = key;
    const idxs = catIdx(key);
    // the old plates shrink away
    servings.forEach(sv => { sv.die = performance.now(); dying.push(sv); });
    servings = [];
    const a = arc(idxs.length);
    layoutInfo = a;
    catEl.style.opacity = 0;
    setTimeout(() => { if (token === buildToken) { catEl.textContent = byKey(key).label; catEl.style.opacity = 1; } }, 220);
    fit();
    let done = 0;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { if (token === buildToken && done < idxs.length) setStatus('Plating'); }, 300);
    await Promise.all(idxs.map((i, k) => getDish(i).then(entry => {
      if (token !== buildToken) return;
      const sv = makeServing(i, entry, a.slots[k]);
      sv.born = performance.now() + 120 * k;
      servings.push(sv);
      done++;
      kick();
    }).catch(() => {})));
    if (token !== buildToken) return;
    clearTimeout(statusTimer); setStatus('');
    evict();
    // warm up the next counter while this one plays
    const next = CATS[(CATS.findIndex(c => c.key === key) + 1) % CATS.length];
    setTimeout(() => { if (token === buildToken) catIdx(next.key).forEach(i => getDish(i).catch(() => {})); }, 2500);
  }

  // The plates of counters with few items are bigger: fit the camera to the arc.
  function fit() {
    if (!renderer) return;
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(rad(camera.fov / 2));
    const a = layoutInfo;
    const halfW = a.R * Math.sin(a.thMax) + 1.25 * a.sc + 0.7;
    const dW = (halfW * 2) / (2 * tanH * camera.aspect);
    const depth = a.R * (1 - Math.cos(a.thMax)) + 2.6 * a.sc;
    const dH = (depth * Math.sin(view.elev) + 1.9 + 0.9 * Math.cos(view.elev)) / (2 * tanH * 0.92);
    view.d = clamp(Math.max(dW, dH), 4.5, 30);
    view.lookZ = -a.R * (1 - Math.cos(a.thMax) * 0.5) * 0.55 - 0.1;
    camera.updateProjectionMatrix();
    kick();
  }

  // One plate's pose: on its spot of the arc, or pushed forward, lifted and turning when it is the one.
  function place(sv, now, dt, isCur, holdSpin) {
    let e = clamp((now - sv.born) / 1000, 0, 1);
    e = 1 - Math.pow(1 - e, 3);
    let k = 1;
    if (sv.die) { const l = clamp((now - sv.die) / 380, 0, 1); k = 1 - l * l; if (l >= 1) sv.kill = true; }
    sv.act += ((isCur ? 1 : 0) - sv.act) * Math.min(1, dt * (reduced ? 40 : 5));
    const act = sv.act;
    const { R, th, sc } = { R: layoutInfo.R, th: sv.slot.th, sc: sv.slot.sc };
    const rr = R - 0.7 * act;
    const x = rr * Math.sin(th);
    const z = -rr * Math.cos(th) * 1.0;
    const y = 0.22 * act + (1 - e) * 0.9;
    const s = sc * (1 + 0.42 * act) * (0.82 + 0.18 * e) * k;
    sv.group.position.set(x, y, z);
    sv.group.scale.setScalar(Math.max(0.001, s));
    sv.shadow.position.set(x, 0.004, z);
    sv.shadow.scale.setScalar(Math.max(0.001, s * (1 + y * 0.25) * (0.55 + 0.45 * e)));
    sv.shadowMat.opacity = clamp(1 - y * 0.5, 0, 1) * e * k;
    // the one in front turns; the others turn back to face the viewer
    if (isCur && !holdSpin && !reduced) sv.user += 0.95 * dt;
    else if (!(drag.on && drag.sv === sv)) {
      sv.user += sv.vel ? sv.vel * dt : 0;
      sv.vel = (sv.vel || 0) * Math.pow(0.07, dt);
      if (!isCur) sv.user += (Math.round(sv.user / TAU) * TAU - sv.user) * Math.min(1, dt * 2.2);
    }
    sv.spin.rotation.y = sv.user + th * 0.0;
    sv.cx = x; sv.cy = y + 0.4 * s; sv.cz = z; sv.cr = 1.0 * s;
  }

  /* ---------------- Pointer: tap a plate to bring it forward (again to open it), drag to turn ---------------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), sph = new THREE.Sphere();
  function pick(e) {
    const r = stage.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null, bd = Infinity;
    const hit = new THREE.Vector3();
    servings.forEach(sv => {
      sph.center.set(sv.cx, sv.cy, sv.cz); sph.radius = sv.cr;
      if (ray.ray.intersectSphere(sph, hit)) {
        const d = hit.distanceTo(ray.ray.origin);
        if (d < bd) { bd = d; best = sv; }
      }
    });
    return best;
  }
  function bindPointer() {
    stage.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const now = performance.now();
      drag.down = true; drag.id = e.pointerId; drag.x0 = drag.x = e.clientX; drag.y0 = drag.y = e.clientY;
      drag.t = drag.t0 = now; drag.vel = 0;
      const sv = pick(e);
      drag.sv = sv && sv.i === cur ? sv : null;
      drag.on = !!drag.sv;
      if (drag.sv) drag.sv.vel = 0;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      stage.classList.add('is-dragging');
      lastInteract = now;
      if (!hintGone) { hintGone = true; hintEl.classList.add('is-gone'); }
    });
    stage.addEventListener('pointermove', e => {
      if (!drag.down) {
        if (e.pointerType === 'mouse' && ready) {
          const sv = pick(e);
          stage.classList.toggle('is-link', !!sv);
        }
        return;
      }
      if (e.pointerId !== drag.id) return;
      const now = performance.now();
      const dx = e.clientX - drag.x;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.on && drag.sv) {
        const dt = Math.max(8, now - drag.t) / 1000;
        drag.sv.user += dx * 0.0085;
        drag.vel = drag.vel * 0.55 + (dx * 0.0085 / dt) * 0.45;
      }
      drag.t = now;
      lastInteract = now;
      kick();
    });
    const end = (e, up) => {
      if (!drag.down || (e && e.pointerId !== drag.id)) return;
      const now = performance.now();
      drag.down = false;
      stage.classList.remove('is-dragging');
      const tap = up && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 7 && now - drag.t0 < 500;
      if (tap) {
        const sv = pick(e);
        if (sv) {
          if (sv.i === cur) location.hash = '#/product/' + DISHES[sv.i].slug;
          else select(sv.i, true);
        }
      } else if (drag.on && drag.sv) {
        drag.sv.vel = now - drag.t > 90 ? 0 : drag.vel;
      }
      drag.on = false; drag.sv = null;
      lastInteract = now;
    };
    stage.addEventListener('pointerup', e => end(e, true));
    stage.addEventListener('pointercancel', e => end(e, false));
    stage.addEventListener('lostpointercapture', e => end(e, false));
    stage.addEventListener('pointerleave', () => stage.classList.remove('is-link'));
  }

  let lastT = 0;
  const target = new THREE.Vector3();
  function frame(t) {
    raf = 0;
    if (!visible) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    const now = performance.now();

    if (ready) {
      // auto-play: the next plate comes forward every few seconds
      const idle = now - lastInteract;
      const auto = !reduced && idle > HOLD_AFTER && !hovering && !drag.down && servings.length > 0;
      const holdSpin = drag.on;
      if (auto) {
        const frac = (now - activeSince) / DWELL;
        const btn = items[cur];
        if (btn) btn.style.setProperty('--p', Math.min(1, frac).toFixed(3));
        if (frac >= 1) select(cur + 1, false);
      } else {
        activeSince = now - (items[cur] ? parseFloat(items[cur].style.getPropertyValue('--p') || 0) * DWELL : 0);
      }
      servings.forEach(sv => place(sv, now, dt, sv.i === cur, holdSpin));
      for (let k = dying.length - 1; k >= 0; k--) {
        place(dying[k], now, dt, false, false);
        if (dying[k].kill) { removeServing(dying[k]); dying.splice(k, 1); }
      }
    }
    target.set(0, view.lookY, view.lookZ);
    camera.position.set(0, target.y + view.d * Math.sin(view.elev), target.z + view.d * Math.cos(view.elev));
    camera.lookAt(target);
    renderer.render(scene, camera);
  }
  function kick() { if (!raf && visible && renderer) { lastT = 0; raf = requestAnimationFrame(frame); } }

  async function start() {
    if (started) return;
    started = true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (err) {
      const p = document.createElement('p');
      p.className = 'vt-fallback';
      p.textContent = 'The 3D table needs WebGL, which this browser has switched off.';
      stage.appendChild(p);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    stage.prepend(renderer.domElement);

    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);

    scene.add(new THREE.HemisphereLight(0xfff1e0, 0x24140e, 0.62));
    const wide = new THREE.SpotLight(0xffe6cf, 260, 0, 0.9, 1, 2);
    wide.position.set(-1.5, 12, 1.5);
    wide.target.position.set(0, 0, -2.2);
    wide.castShadow = true;
    wide.shadow.mapSize.set(2048, 2048);
    wide.shadow.bias = -0.00015;
    wide.shadow.normalBias = 0.012;
    wide.shadow.camera.near = 4;
    wide.shadow.camera.far = 26;
    scene.add(wide, wide.target);
    const rim = new THREE.DirectionalLight(0xffc6b4, 1.0);
    rim.position.set(-3.5, 3, -4.5);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xfff4ea, 0.4);
    fill.position.set(-4, 4, 5);
    scene.add(fill);

    // invisible ground: it only shows the plates' shadows, so they sit on the page itself
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.14 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    shadowGeo = new THREE.PlaneGeometry(2.55, 2.55);
    shadowTex = contactShadowTexture();
    foodShadowGeo = new THREE.PlaneGeometry(1, 1);
    {
      const S = 128, c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      grd.addColorStop(0, 'rgba(0,0,0,0.5)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
      foodShadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    }

    layoutInfo = arc(catIdx(catKey).length);
    fit();
    new ResizeObserver(fit).observe(stage);
    bindPointer();
    kick();

    setStatus('Setting the table');
    try {
      const g = await loader.loadAsync(BASE + 'plate/model/plate.glb');
      plateProto = g.scene;
      prepMeshes(plateProto, 0.85);
      shrinkTextures(plateProto, 768);
      const box = new THREE.Box3().setFromObject(plateProto);
      plateProto.position.y = -box.min.y;
      plateProto.updateMatrixWorld(true);
      const hits = new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0)).intersectObject(plateProto, true);
      PLATE_TOP = hits.length ? hits[0].point.y : (box.max.y - box.min.y) * 0.4;
      uploadTextures(plateProto);
    } catch (err) {
      setStatus('The table could not be set');
      return;
    }
    setStatus('');
    ready = true;
    activeSince = performance.now();
    buildCategory(catKey);
  }

  const startWhenReady = () => {
    const go = () => new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) { if (!started) start(); else { activeSince = performance.now() - (items[cur] ? parseFloat(items[cur].style.getPropertyValue('--p') || 0) * DWELL : 0); kick(); } }
    }, { rootMargin: '200px 0px' }).observe(root);
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', () => setTimeout(go, 150), { once: true });
  };
  startWhenReady();

  // Debug/verification handle (harmless in production)
  window.__vetrina = { select: i => select(i, true), get state() { return { cur, catKey, plates: servings.map(s => s.i), cached: [...cache.keys()], d: view.d, auto: !reduced }; } };
}
