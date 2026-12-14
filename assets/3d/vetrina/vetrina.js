// La Vetrina: a row of plates on a pale table.
// The centre plate is the one you are looking at; the others wait beside it.
// Pick another and the whole row glides: plates hop along the rail, the new one
// swings into the light spinning. Drag to turn the centre plate.
// Food is a child of the plate, so it can never leave it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATS, DISHES, FEATURED } from './vetrina-data.js?v=3';

const root = document.getElementById('vetrina');
if (root) init();

function init() {
  const BASE = new URL('../', import.meta.url).href; // the _3d-concept/ folder
  const BG = '#fafafa';
  const N = DISHES.length;
  const TAU = Math.PI * 2;
  const rad = THREE.MathUtils.degToRad;
  const clamp = THREE.MathUtils.clamp;
  const mod = a => ((a % N) + N) % N;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desktopMQ = matchMedia('(min-width: 900px)');
  const $ = s => root.querySelector(s);

  const stage = $('[data-vt-stage]');
  const headEl = $('.vt-head');
  const detailEl = $('.vt-detail');
  const tabsEl = $('[data-vt-tabs]');
  const listEl = $('[data-vt-list]');
  const statusEl = $('[data-vt-status]');
  const hintEl = $('[data-vt-hint]');
  const D = {
    swap: $('[data-vt-swap]'), count: $('[data-vt-count]'), tag: $('[data-vt-tag]'),
    name: $('[data-vt-name]'), dish: $('[data-vt-dish]'), desc: $('[data-vt-desc]'),
    origin: $('[data-vt-origin]'), serve: $('[data-vt-serve]'), contains: $('[data-vt-contains]'),
    price: $('[data-vt-price]'), action: $('[data-vt-action]')
  };

  const money = n => '$' + (Number.isInteger(n) ? n : n.toFixed(2));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const UNIT = { each: 'each', slice: 'slice', loaf: 'loaf', slab: 'slab', plate: 'plate', portion: 'portion', '750g': '750 g' };

  /* ---------------- Cart (shared with the catalog's cart) ---------------- */
  const FF = window.FF || null;
  if (FF) FF.register(DISHES.map(d => ({ id: d.cartId, name: d.cartName, price: d.price, unit: d.unit })));

  /* ---------------- Menu UI ---------------- */
  let cur = FEATURED >= 0 ? FEATURED : 0;
  let tab = DISHES[cur].cat;

  function renderTabs() {
    tabsEl.innerHTML = CATS.map(c =>
      '<button type="button" role="tab" class="vt-tab" data-tab="' + c.key + '" aria-selected="' + (c.key === tab) + '">' + esc(c.label) + '</button>'
    ).join('');
  }
  function renderList() {
    let html = '';
    DISHES.forEach((d, i) => {
      if (d.cat !== tab) return;
      html += '<li><button type="button" class="vt-item" data-i="' + i + '" aria-current="' + (i === cur) + '">' +
        '<span class="no">' + pad(i + 1) + '</span><span class="nm">' + esc(d.name) + '</span><span class="pr">' + money(d.price) + '</span></button></li>';
    });
    listEl.innerHTML = html;
  }
  function revealActive(smooth) {
    if (desktopMQ.matches) return; // the chip row only exists on small screens
    const btn = listEl.querySelector('[aria-current="true"]');
    if (!btn) return;
    const li = btn.parentElement;
    const left = li.offsetLeft - (listEl.clientWidth - li.offsetWidth) / 2;
    listEl.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' });
  }
  function renderAction() {
    const d = DISHES[cur];
    const q = FF ? FF.qty(d.cartId) : 0;
    D.action.innerHTML = q
      ? '<div class="vt-step"><button type="button" data-dec="' + d.cartId + '" aria-label="Remove one">−</button><span>' + q + ' in order</span><button type="button" data-inc="' + d.cartId + '" aria-label="Add one">+</button></div>'
      : '<button type="button" class="vt-add" data-add="' + d.cartId + '">Add to order</button>';
  }
  let swapTimer = 0;
  function showDetail(i, animate) {
    const d = DISHES[i];
    const cat = CATS.find(c => c.key === d.cat);
    const apply = () => {
      D.count.innerHTML = '<span>' + pad(i + 1) + ' / ' + N + '</span><i></i><span>' + esc(cat.label) + '</span>';
      D.tag.hidden = !d.tag; D.tag.textContent = d.tag || '';
      D.name.textContent = d.name;
      D.dish.textContent = d.dish;
      D.desc.textContent = d.desc;
      D.origin.textContent = d.origin;
      D.serve.textContent = d.serve;
      D.contains.textContent = d.contains;
      D.price.innerHTML = esc(money(d.price)) + '<small>/ ' + esc(UNIT[d.unit] || d.unit) + '</small>';
      stage.setAttribute('aria-label', d.name + ', ' + d.dish + ', served on a cream plate');
      renderAction();
    };
    clearTimeout(swapTimer);
    if (!animate || reduced) { apply(); D.swap.classList.remove('is-out'); return; }
    D.swap.classList.add('is-out');
    swapTimer = setTimeout(() => { apply(); D.swap.classList.remove('is-out'); }, 220);
  }

  // Which dish is in front. `tgt` is an unwrapped index so the row can loop forever.
  let tgt = cur;
  function setCur(i) {
    cur = i;
    if (DISHES[i].cat !== tab) { tab = DISHES[i].cat; renderTabs(); }
    renderList();
    revealActive(true);
    showDetail(i, true);
  }
  function select(i) {
    i = mod(i);
    if (i === cur) return;
    let d = mod(i - mod(tgt));
    if (d > N / 2) d -= N;
    setCur(i);
    goTo(tgt + d);
  }
  function selectAbs(a) { // a: unwrapped index of a plate that is on the table
    const i = mod(a);
    if (i === cur) return;
    setCur(i);
    goTo(a);
  }

  tabsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    renderTabs(); renderList();
    if (DISHES[cur].cat !== tab) select(DISHES.findIndex(d => d.cat === tab));
    else listEl.scrollTo({ left: 0 });
  });
  listEl.addEventListener('click', e => {
    const b = e.target.closest('[data-i]');
    if (b) select(+b.dataset.i);
  });
  $('[data-vt-prev]').addEventListener('click', () => select(cur - 1));
  $('[data-vt-next]').addEventListener('click', () => select(cur + 1));
  document.addEventListener('ff:cart', renderAction);

  let inView = false;
  new IntersectionObserver(([e]) => { inView = e.intersectionRatio >= 0.5; }, { threshold: [0, 0.5, 1] }).observe(root);
  document.addEventListener('keydown', e => {
    if (!inView || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); select(cur + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); select(cur - 1); }
  });

  renderTabs(); renderList(); showDetail(cur, false);
  requestAnimationFrame(() => revealActive(false));

  /* ---------------- 3D ---------------- */
  let started = false, ready = false, visible = false, raf = 0;
  let renderer, scene, camera, plateProto, PLATE_TOP = 0.03, shadowGeo, shadowTex, foodShadowGeo, foodShadowMat;
  const ring = new Map();       // unwrapped index -> serving on the table
  const cache = new Map();      // dish index -> parsed GLB
  const loader = new GLTFLoader();
  let R = 3, spread = 1;        // plates each side of the centre; how tight the row is
  let pos = cur;                // where the row is right now (smoothly chases tgt)
  const pv = { v: 0 };          // its velocity
  let jump = false, sinkAll = 0;
  const view = { d: 10, elev: rad(26), elevTarget: rad(26), lookY: 0.32 };
  const DEFAULT_ELEV = rad(26);
  const drag = { down: false, on: false, id: 0, x: 0, y: 0, x0: 0, y0: 0, t: 0, t0: 0, vel: 0, sv: null };
  let lastInteract = -1e9, hintShown = false, hintGone = false;
  let statusTimer = 0, loadingIdx = -1, loadToken = 0;

  function setStatus(text) {
    statusEl.textContent = text || '';
    statusEl.classList.toggle('is-on', !!text);
  }

  // A pale, matte surface with a whisper of grain, so large flat areas never band.
  function tableTexture() {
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
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(30, 30);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }
  function contactShadowTexture() {
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.62)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.38)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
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
  // Seven plates on screen at once: keep their textures at 1024 px to spare the GPU.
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
    entry.promise = loader.loadAsync(BASE + d.model, ev => {
      if (i === loadingIdx && ev.total) setStatus('Plating · ' + Math.round(ev.loaded / ev.total * 100) + '%');
    }).then(g => {
      const sc = g.scene;
      prepMeshes(sc, 0.6);
      shrinkTextures(sc, 1024);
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
    const keep = new Set();
    const c = Math.round(tgt);
    for (let k = -(R + 1); k <= R + 1; k++) keep.add(mod(c + k));
    ring.forEach(sv => keep.add(mod(sv.a)));
    const MAX = 2 * R + 4;
    if (cache.size <= MAX) return;
    const old = [...cache.entries()].filter(([i, e]) => e.scene && !keep.has(i)).sort((a, b) => a[1].used - b[1].used);
    while (cache.size > MAX && old.length) {
      const [i, e] = old.shift();
      disposeObj(e.scene);
      cache.delete(i);
    }
  }

  // Centre plate first, then its neighbours, so the one you asked for is never starved.
  async function wantLoad() {
    const token = ++loadToken;
    const c = Math.round(tgt), ci = mod(c);
    loadingIdx = ci;
    const e0 = cache.get(ci);
    clearTimeout(statusTimer);
    if (!(e0 && e0.scene)) statusTimer = setTimeout(() => { const e = cache.get(ci); if (loadingIdx === ci && !(e && e.scene)) setStatus('Plating'); }, 250);
    try {
      await getDish(ci);
    } catch (err) {
      clearTimeout(statusTimer); setStatus('This one is still in the oven');
      return;
    }
    clearTimeout(statusTimer); if (loadingIdx === ci) setStatus('');
    if (token !== loadToken) return;
    for (let k = 1; k <= R + 1; k++) {
      getDish(mod(c + k)).catch(() => {});
      getDish(mod(c - k)).catch(() => {});
    }
    evict();
  }

  function makeServing(a, entry) {
    const d = DISHES[mod(a)];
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
    const sv = {
      a, group, spin, shadow, shadowMat, user: 0, spinV: 0, auto: 0, wasT: false,
      born: performance.now() + 90 * Math.min(Math.abs(a - pos), 4), sc: 1
    };
    scene.add(group, shadow);
    ring.set(a, sv);
    return sv;
  }
  function removeServing(sv) {
    scene.remove(sv.group, sv.shadow);
    sv.shadowMat.dispose();
    ring.delete(sv.a);
  }
  function syncRing() {
    const c = Math.round(pos);
    for (let a = c - R; a <= c + R; a++) {
      if (ring.has(a)) continue;
      const e = cache.get(mod(a));
      if (e && e.scene) makeServing(a, e);
    }
    ring.forEach(sv => { if (Math.abs(sv.a - pos) > R + 1.2) removeServing(sv); });
  }

  function goTo(a) {
    tgt = a;
    if (!ready) return;
    if (reduced || Math.abs(a - pos) <= R + 1) { /* glide */ }
    else jump = true; // too far to glide: the row sinks into the table, the new one rises
    wantLoad();
    lastInteract = performance.now();
  }

  // Row geometry: where does a plate sit when it is `p` slots away from the centre?
  const SP1 = 2.42, SP2 = 1.5;
  function place(sv, now, dt, idle, settled) {
    const p = sv.a - pos, ap = Math.abs(p), sg = p < 0 ? -1 : 1;
    const near = Math.min(ap, 1), far = Math.max(0, ap - 1);
    let e = clamp((now - sv.born) / 1000, 0, 1);
    e = 1 - Math.pow(1 - e, 3);
    e *= 1 - sinkAll * sinkAll;
    const x = sg * (SP1 * near + SP2 * far) * spread;
    const z = -(0.95 * near + 0.7 * far);
    const sc = ap < 1 ? 1.26 - 0.40 * ap : Math.max(0.55, 0.86 - 0.12 * (ap - 1));
    const q = ap - Math.floor(ap);
    const hop = reduced ? 0 : 0.36 * Math.sin(Math.PI * q);
    sv.group.position.set(x, hop - (1 - e) * 0.5, z);
    sv.group.scale.setScalar(sc * (0.78 + 0.22 * e));
    sv.shadow.position.set(x, 0.004, z);
    sv.shadow.scale.setScalar(sc * (1 + hop * 0.7) * (0.55 + 0.45 * e));
    sv.shadowMat.opacity = clamp(1 - hop * 1.5, 0, 1) * e;

    if (sv.a === tgt) {
      if (!sv.wasT && ap < 1.25) { // arrives in the light: one slow, grand turn
        sv.wasT = true;
        sv.spinV = reduced ? 0 : (tgt >= pos ? 1 : -1) * 8.5;
        if (!hintShown) { hintShown = true; hintEl.classList.remove('is-gone'); }
      }
      if (sv.wasT && !(drag.on && drag.sv === sv)) {
        sv.user += sv.spinV * dt;
        sv.spinV *= Math.pow(0.07, dt);
        const want = (!reduced && settled && !drag.down && idle > 2600) ? 0.16 : 0;
        sv.auto += (want - sv.auto) * Math.min(1, dt * (want ? 1.2 : 3));
        sv.user += sv.auto * dt;
      }
    } else {
      sv.wasT = false; sv.spinV = 0; sv.auto = 0;
      if (ap > 0.6) sv.user += (Math.round(sv.user / TAU) * TAU - sv.user) * Math.min(1, dt * 2.5);
    }
    sv.spin.rotation.y = sv.user + sg * (0.62 * near + 0.18 * far);
    sv.cx = x; sv.cy = hop + 0.45 * sc; sv.cz = z; sv.cr = 1.05 * sc;
  }

  function smoothDamp(c, t, st, smooth, dt) {
    const om = 2 / smooth, x = om * dt;
    const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const ch = c - t;
    const tmp = (st.v + om * ch) * dt;
    st.v = (st.v - om * tmp) * k;
    let out = t + (ch + tmp) * k;
    if ((t - c > 0) === (out > t)) { out = t; st.v = 0; }
    return out;
  }

  function layout() {
    if (!renderer) return;
    const r = stage.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const desk = desktopMQ.matches;
    R = desk ? (w > 1700 ? 4 : 3) : 2;
    spread = desk ? 1 : 0.8;
    let cy = h / 2, targetPx;
    if (desk) {
      const top = headEl.getBoundingClientRect().bottom - r.top + 6;
      const bot = detailEl.getBoundingClientRect().top - r.top - 6;
      const bandH = Math.max(200, bot - top);
      cy = top + bandH * 0.52;
      targetPx = clamp(Math.min(w * 0.3, bandH * 1.05), 240, 480);
      stage.style.setProperty('--vt-band', (r.bottom - detailEl.getBoundingClientRect().top) + 'px');
    } else {
      targetPx = Math.min(w * 0.64, h * 0.66);
      stage.style.removeProperty('--vt-band');
    }
    camera.setViewOffset(w, h, 0, h / 2 - cy, w, h);
    view.d = clamp(2.4 * h / (2 * Math.tan(rad(camera.fov / 2)) * targetPx), 3.2, 20);
    scene.fog.near = view.d - 0.5;
    scene.fog.far = view.d + 11;
    camera.updateProjectionMatrix();
    kick();
  }

  /* ---------------- Pointer: turn the centre plate, tap a plate to bring it close ---------------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), sph = new THREE.Sphere();
  function pick(e) {
    const r = stage.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null, bd = Infinity;
    const hit = new THREE.Vector3();
    ring.forEach(sv => {
      sph.center.set(sv.cx || 0, sv.cy || 0, sv.cz || 0); sph.radius = sv.cr || 1;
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
      const sv = ring.get(tgt);
      drag.sv = sv && Math.abs(pos - tgt) < 0.3 ? sv : null;
      drag.on = !!drag.sv;
      if (drag.sv) drag.sv.spinV = 0;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      stage.classList.add('is-dragging');
      lastInteract = now;
      if (!hintGone) { hintGone = true; hintEl.classList.add('is-gone'); }
    });
    stage.addEventListener('pointermove', e => {
      if (!drag.down) {
        if (e.pointerType === 'mouse' && ready) {
          const sv = pick(e);
          stage.classList.toggle('is-link', !!sv && sv.a !== tgt);
        }
        return;
      }
      if (e.pointerId !== drag.id) return;
      const now = performance.now();
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.on && drag.sv) {
        const dt = Math.max(8, now - drag.t) / 1000;
        const k = 0.0085;
        drag.sv.user += dx * k;
        drag.vel = drag.vel * 0.55 + (dx * k / dt) * 0.45;
        if (e.pointerType === 'mouse') view.elevTarget = clamp(view.elevTarget + dy * 0.004, rad(14), rad(54));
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
        if (sv && sv.a !== tgt) selectAbs(sv.a);
      } else if (drag.on && drag.sv) {
        drag.sv.spinV = now - drag.t > 90 ? 0 : drag.vel;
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
      if (jump) {
        sinkAll = Math.min(1, sinkAll + dt / 0.42);
        if (sinkAll >= 1) {
          [...ring.values()].forEach(removeServing);
          pos = tgt; pv.v = 0; jump = false; sinkAll = 0;
          evict();
        }
      } else if (reduced) {
        pos = tgt; pv.v = 0;
      } else {
        pos = smoothDamp(pos, tgt, pv, 0.4, dt);
        if (Math.abs(pos - tgt) < 0.0006) { pos = tgt; pv.v = 0; }
      }
      syncRing();
      const idle = now - lastInteract;
      const settled = !jump && Math.abs(pos - tgt) < 0.02;
      ring.forEach(sv => place(sv, now, dt, idle, settled));
    }

    const idleT = now - lastInteract;
    if (!drag.down && idleT > 4500) view.elevTarget += (DEFAULT_ELEV - view.elevTarget) * Math.min(1, dt * 0.8);
    view.elev += (view.elevTarget - view.elev) * Math.min(1, dt * 6);

    // the camera leans into the motion a little
    const lean = clamp(pv.v * 0.17, -0.7, 0.7);
    target.set(lean, view.lookY, 0);
    camera.position.set(lean, target.y + view.d * Math.sin(view.elev), view.d * Math.cos(view.elev));
    camera.lookAt(target);
    camera.rotateZ(clamp(pv.v * 0.01, -0.035, 0.035));
    renderer.render(scene, camera);
  }
  function kick() {
    if (!raf && visible && renderer) { lastT = 0; raf = requestAnimationFrame(frame); }
  }

  async function start() {
    if (started) return;
    started = true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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
    renderer.setClearColor(BG);
    stage.prepend(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.Fog(BG, 6, 20);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 90);

    scene.add(new THREE.HemisphereLight(0xfff1e0, 0x24140e, 0.62));
    // a wide, soft pool of light for the whole row...
    const wide = new THREE.SpotLight(0xffe6cf, 170, 0, 0.95, 1, 2);
    wide.position.set(0, 8.2, 3.6);
    wide.target.position.set(0, 0, -0.6);
    wide.castShadow = true;
    wide.shadow.mapSize.set(2048, 2048);
    wide.shadow.bias = -0.00015;
    wide.shadow.normalBias = 0.012;
    wide.shadow.camera.near = 3;
    wide.shadow.camera.far = 18;
    scene.add(wide, wide.target);
    // ...and a brighter, narrower one on the plate in front
    const hero = new THREE.SpotLight(0xfff0de, 120, 0, 0.3, 0.9, 2);
    hero.position.set(1.4, 6.4, 2.6);
    hero.target.position.set(0, 0.2, 0);
    scene.add(hero, hero.target);
    const rim = new THREE.DirectionalLight(0xffc6b4, 1.0);
    rim.position.set(-3.5, 3, -4.5);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xfff4ea, 0.32);
    fill.position.set(-4, 2.5, 3);
    scene.add(fill);

    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshPhysicalMaterial({ map: tableTexture(), roughness: 0.92, metalness: 0, envMapIntensity: 0.5 })
    );
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    scene.add(table);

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

    layout();
    new ResizeObserver(layout).observe(stage);
    window.addEventListener('resize', layout);
    desktopMQ.addEventListener('change', layout);
    bindPointer();
    kick();

    setStatus('Setting the table');
    try {
      const g = await loader.loadAsync(BASE + 'plate/model/plate.glb');
      plateProto = g.scene;
      prepMeshes(plateProto, 0.85);
      shrinkTextures(plateProto, 1024);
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
    pos = tgt;
    ready = true;
    wantLoad();
  }

  const startWhenReady = () => {
    const go = () => new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) { if (!started) start(); else kick(); }
    }, { rootMargin: '200px 0px' }).observe(root);
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', () => setTimeout(go, 150), { once: true });
  };
  startWhenReady();

  // Debug/verification handle (harmless in production)
  window.__vetrina = { select: i => select(i), get state() { return { cur, tgt, pos, jump, ring: [...ring.keys()], cached: [...cache.keys()], R, d: view.d }; } };
}
