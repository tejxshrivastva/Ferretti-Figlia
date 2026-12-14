// La Vetrina: one dish at a time, very big, turning on its own (no plate), with the previous and next dish
// faded in at the sides. Every few seconds the next one comes forward. Thin straight label lines (only horizontal
// or vertical) touch the outer edge of the dish and carry a short fact; they land in different places every time.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATS, DISHES, FEATURED } from './vetrina-data.js?v=3';
import { NOTES } from './vetrina-notes.js?v=1';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights } from './dish-core.js?v=3';

const root = document.getElementById('vetrina');
if (root) init();

function init() {
  const BASE = new URL('../', import.meta.url).href; // the 3d/ folder
  const N = DISHES.length;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = s => root.querySelector(s);
  const stage = $('[data-vt-stage]');
  const tabsEl = $('[data-vt-tabs]');
  const listEl = $('[data-vt-list]');
  const countEl = $('[data-vt-count]');
  const capEl = $('[data-vt-cap]');
  const statusEl = $('[data-vt-status]');
  const linesEl = $('[data-vt-lines]');
  const callsEl = $('[data-vt-calls]');

  const DWELL = 5500;       // how long one dish stays in front
  const HOLD_AFTER = 9000;  // after you pick something, wait before auto-play resumes
  const TARGET = 2.7;       // the dish's longest side, in world units
  const STEP = 0.55;        // how far round the ring one place is (radians)
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  DISHES.forEach(d => { d.slug = slugify(d.name); });
  const wrap = a => ((a % N) + N) % N;
  const diff = (m, c) => { let x = wrap(m - c); if (x > N / 2) x -= N; return x; };
  const catIdx = key => DISHES.map((d, i) => d.cat === key ? i : -1).filter(i => i >= 0);
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---------------- The left panel ---------------- */
  tabsEl.innerHTML = CATS.map(c => '<button type="button" class="vt-tab" data-cat="' + c.key + '" aria-pressed="false">' + esc(c.label) + '</button>').join('');

  let cur = FEATURED >= 0 ? FEATURED : 0;
  let catKey = '';
  let activeSince = performance.now();
  let lastInteract = -1e9;
  let hovering = false;
  let items = [];

  function buildList(key) {
    catKey = key;
    listEl.innerHTML = catIdx(key).map(i => '<li><button type="button" class="vt-item" data-i="' + i + '" aria-current="false"><span class="no">' + pad(i + 1) + '</span><span class="nm">' + esc(DISHES[i].name) + '</span></button></li>').join('');
    items = [...listEl.querySelectorAll('.vt-item')];
    tabsEl.querySelectorAll('.vt-tab').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === key));
    listEl.classList.remove('is-in'); void listEl.offsetWidth; listEl.classList.add('is-in');
  }
  function markActive() {
    if (DISHES[cur].cat !== catKey) buildList(DISHES[cur].cat);
    items.forEach(b => {
      const on = +b.dataset.i === cur;
      b.setAttribute('aria-current', on);
      if (!on) b.style.removeProperty('--p');
    });
    countEl.innerHTML = '<b>' + pad(cur + 1) + '</b> / ' + N;
  }
  function setCaption() {
    const d = DISHES[cur];
    capEl.href = '#/product/' + d.slug;
    capEl.innerHTML = '<b>' + esc(d.name) + '</b><span>' + esc(d.dish) + '</span>';
    capEl.classList.remove('is-swap'); void capEl.offsetWidth; capEl.classList.add('is-swap');
  }

  /* ---------------- 3D ---------------- */
  let started = false, ready = false, visible = false, raf = 0;
  let renderer, scene, camera, blobMat, blobGeo, lemon;
  const view = { d: 10, elev: rad(9), pw: 500, cx: 0, cy: 0, w: 1, h: 1 };
  const inst = new Map();   // dish index -> instance on the ring
  let statusTimer = 0;
  const drag = { down: false, on: false, id: 0, x0: 0, y0: 0, x: 0, t: 0, t0: 0, vel: 0, sv: null };

  function setStatus(t) { statusEl.textContent = t || ''; statusEl.classList.toggle('is-on', !!t); }

  function layout() {
    if (!renderer) return;
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(rad(camera.fov / 2));
    const wide = w >= 700;
    // the dish should be BIG, but it and its shadow must sit fully inside the stage (never cut by an edge)
    const pw = wide ? Math.min(0.56 * w, 0.7 * h) : Math.min(0.8 * w, 0.52 * h);
    view.pw = pw; view.w = w; view.h = h;
    view.d = clamp(TARGET / ((pw / w) * 2 * tanH * camera.aspect), 3, 40);
    const raise = Math.round(h * (wide ? 0.02 : 0.0));
    camera.setViewOffset(w, h, 0, raise, w, h);
    camera.updateProjectionMatrix();
    view.cx = w / 2; view.cy = h / 2 - raise;
    if (scene.fog) { scene.fog.near = view.d - 0.1; scene.fog.far = view.d + 1.35; }
    if (shownIdx >= 0) { hideCalls(); showCallsSoon(400); }
    kick();
  }

  // Where one place on the ring sits (o = places away from the front)
  function ringPose(o) {
    const w = view.w, wide = w >= 700;
    const upx = TARGET / view.pw;                       // world units per screen pixel at the front
    const x1 = (wide ? 0.7 : 0.78) * w * upx;           // how far the next dish sits to the side
    const Rr = x1 / Math.sin(STEP);
    const th = clamp(o, -3, 3) * STEP;
    return { x: Rr * Math.sin(th), z: -Rr * (1 - Math.cos(th)), s: 1 - 0.13 * Math.min(Math.abs(o), 1.6) };
  }

  function makeInst(i, entry, startO) {
    const d = DISHES[i];
    const dd = buildDish(entry, d, TARGET, 12);
    const blob = new THREE.Mesh(blobGeo, blobMat.clone());
    blob.rotation.x = -Math.PI / 2;
    blob.renderOrder = 1;
    scene.add(dd.root, blob);
    dd.ground = -(dd.height / 2) - 0.34;
    return Object.assign(dd, { i, blob, o: startO, to: startO, user: Math.random() * 6, spinV: 0, leaving: false, born: performance.now(), wasFront: false, phase: Math.random() * 6 });
  }
  function dropInst(sv) { scene.remove(sv.root, sv.blob); sv.blob.material.dispose(); inst.delete(sv.i); }

  function targetIdx() { return [wrap(cur - 1), cur, wrap(cur + 1)]; }

  function ensure(i, startO) {
    if (inst.has(i) || inst.get(-1 - i)) return;
    inst.set(-1 - i, true); // "loading" marker
    loadEntry(BASE, DISHES[i]).then(entry => {
      inst.delete(-1 - i);
      if (!started || inst.has(i)) return;
      if (!targetIdx().includes(i)) return; // user moved on while it loaded
      const sv = makeInst(i, entry, startO);
      sv.to = diff(i, cur);
      inst.set(i, sv);
      kick();
      if (i === cur) { setStatus(''); showCallsSoon(0); }
    }).catch(() => { inst.delete(-1 - i); if (i === cur) setStatus('This one is still in the oven'); });
  }

  function select(j, byUser) {
    j = wrap(j);
    if (byUser) lastInteract = performance.now();
    if (j === cur) return;
    const old = cur, dir = diff(j, old) >= 0 ? 1 : -1;
    cur = j;
    activeSince = performance.now();
    markActive(); setCaption();
    hideCalls();
    inst.forEach((sv, key) => {
      if (key < 0 || !sv.root) return;
      const to = diff(sv.i, cur);
      if (Math.abs(to) > 1) { sv.to = Math.sign(to || dir) * 2.7; sv.leaving = true; }
      else { sv.to = to; sv.leaving = false; }
    });
    targetIdx().forEach(i => ensure(i, dir * 2.7));
    if (!inst.has(cur)) { clearTimeout(statusTimer); statusTimer = setTimeout(() => { if (!inst.has(cur)) setStatus('Plating'); }, 350); }
    showCallsSoon(1000);
    prefetch();
    kick();
  }
  function prefetch() {
    [wrap(cur + 2), wrap(cur - 2)].forEach(i => loadEntry(BASE, DISHES[i]).catch(() => {}));
  }

  /* ---------------- The label lines ----------------
     We read the real outline of the front dish off the screen (the leftmost / rightmost / top / bottom point of its
     mesh in each row and column), so every line ends exactly on its edge. Lines are only horizontal or vertical. */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const NB = 80;
  const rowMin = new Float32Array(NB), rowMax = new Float32Array(NB), colMin = new Float32Array(NB), colMax = new Float32Array(NB);
  const sil = { ok: false, x0: 0, x1: 0, y0: 0, y1: 0 };
  const vv = new THREE.Vector3();
  let calls = [], callTimer = 0, shownIdx = -1, lastMeasure = 0;

  function measure(sv) {
    const w = view.w, h = view.h;
    rowMin.fill(1e9); rowMax.fill(-1e9); colMin.fill(1e9); colMax.fill(-1e9);
    sv.root.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    sv.root.traverse(o => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position, m = o.matrixWorld;
      for (let i = 0; i < pos.count; i += 3) {
        vv.fromBufferAttribute(pos, i).applyMatrix4(m).project(camera);
        const px = (vv.x * 0.5 + 0.5) * w, py = (0.5 - vv.y * 0.5) * h;
        const r = Math.floor(py / h * NB), c = Math.floor(px / w * NB);
        if (r >= 0 && r < NB) { if (px < rowMin[r]) rowMin[r] = px; if (px > rowMax[r]) rowMax[r] = px; }
        if (c >= 0 && c < NB) { if (py < colMin[c]) colMin[c] = py; if (py > colMax[c]) colMax[c] = py; }
      }
    });
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let k = 0; k < NB; k++) {
      if (rowMax[k] > -1e8) { x0 = Math.min(x0, rowMin[k]); x1 = Math.max(x1, rowMax[k]); }
      if (colMax[k] > -1e8) { y0 = Math.min(y0, colMin[k]); y1 = Math.max(y1, colMax[k]); }
    }
    sil.ok = x1 > x0 && y1 > y0;
    sil.x0 = x0; sil.x1 = x1; sil.y0 = y0; sil.y1 = y1;
    return sil.ok;
  }
  // outermost point of the dish near a screen row / column
  function edge(kind, p) {
    const w = view.w, h = view.h;
    const b = clamp(Math.floor(p / ((kind === 'L' || kind === 'R') ? h : w) * NB), 0, NB - 1);
    let best = null;
    for (let d = -1; d <= 1; d++) {
      const k = b + d; if (k < 0 || k >= NB) continue;
      if (kind === 'L' && rowMax[k] > -1e8) best = best === null ? rowMin[k] : Math.min(best, rowMin[k]);
      if (kind === 'R' && rowMax[k] > -1e8) best = best === null ? rowMax[k] : Math.max(best, rowMax[k]);
      if (kind === 'T' && colMax[k] > -1e8) best = best === null ? colMin[k] : Math.min(best, colMin[k]);
      if (kind === 'B' && colMax[k] > -1e8) best = best === null ? colMax[k] : Math.max(best, colMax[k]);
    }
    return best;
  }

  function hideCalls() { clearTimeout(callTimer); callsEl.classList.remove('on'); linesEl.classList.remove('on'); shownIdx = -1; calls = []; }
  function showCallsSoon(ms) { clearTimeout(callTimer); callTimer = setTimeout(showCalls, ms); }

  function showCalls() {
    const sv = inst.get(cur);
    if (!sv || !sv.root || Math.abs(sv.o) > 0.05 || !measure(sv)) { callTimer = setTimeout(showCalls, 250); return; }
    const w = view.w, h = view.h, wide = w >= 700;
    const notes = (NOTES[DISHES[cur].name] || []).slice();
    // shuffle so the facts land on different sides each time
    for (let i = notes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [notes[i], notes[j]] = [notes[j], notes[i]]; }
    const W = sil.x1 - sil.x0, H = sil.y1 - sil.y0;
    const bwMax = wide ? 190 : 118, bhGuess = wide ? 62 : 58;
    // sideways the dish's reach changes as it turns, so measure from its widest possible reach
    const rmax = sv.radius * view.pw / TARGET * 1.03;
    const room = { L: view.cx - rmax - 14, R: w - view.cx - rmax - 14, T: sil.y0 - 10 - (wide ? 0 : 58), B: h - sil.y1 - 10 };
    // candidate spots: a side + how far along that side (kept in the middle band so the edge there is the true outline)
    const cand = [];
    ['L', 'R', 'T', 'B'].forEach(sd => [rnd(0.3, 0.42), rnd(0.58, 0.7)].forEach(f => cand.push({ sd, f })));
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    const taken = [], perSide = { L: 0, R: 0, T: 0, B: 0 };
    const fits = c => (c.sd === 'L' || c.sd === 'R') ? room[c.sd] >= 120 : room[c.sd] >= bhGuess + 18;
    for (const c of cand) {
      if (taken.length >= notes.length) break;
      if (!fits(c) || perSide[c.sd] >= 2) continue;
      const mate = taken.find(t => t.sd === c.sd);
      if (mate && Math.abs(mate.f - c.f) < 0.26) continue;
      // on the narrow top/bottom of a phone, two labels on one side must not overlap
      if (mate && (c.sd === 'T' || c.sd === 'B') && W * Math.abs(mate.f - c.f) < bwMax * (wide ? 0.62 : 1.0)) continue;
      perSide[c.sd]++; taken.push(c);
    }
    callsEl.innerHTML = ''; linesEl.innerHTML = '';
    calls = taken.map((c, k) => {
      const n = notes[k];
      const el = document.createElement('div');
      el.className = 'vt-call is-' + c.sd;
      el.innerHTML = '<b>' + esc(n[0]) + '</b><span>' + esc(n[1]) + '</span>';
      callsEl.appendChild(el);
      const g = document.createElementNS(SVGNS, 'g');
      const ln = document.createElementNS(SVGNS, 'line');
      const dot = document.createElementNS(SVGNS, 'circle');
      dot.setAttribute('r', 3.5);
      g.append(ln, dot); linesEl.appendChild(g);
      const vert = c.sd === 'T' || c.sd === 'B';
      const len = vert ? (c.sd === 'B' ? rnd(38, 56) : rnd(20, Math.max(21, Math.min(56, room[c.sd] - bhGuess)))) : rnd(26, 70);
      const o = { c, el, g, ln, dot, vert, len };
      if (!vert) {
        o.y = sil.y0 + c.f * H;                        // the row this line runs along (fixed)
        const e = edge(c.sd, o.y);
        o.ax = o.tx = e;
        o.ex = c.sd === 'L' ? view.cx - rmax - len : view.cx + rmax + len;   // where the line ends and the words begin (fixed)
        const bw = clamp(c.sd === 'L' ? o.ex - 14 : w - o.ex - 14, 100, bwMax);
        el.style.width = bw + 'px';
        el.style.left = (c.sd === 'L' ? o.ex - bw - 8 : o.ex + 8) + 'px';
        el.style.top = (o.y - 11) + 'px';
      } else {
        o.x = sil.x0 + c.f * W;                         // the column this line runs along (fixed)
        const e = edge(c.sd, o.x);
        o.ay = o.ty = e;
        const bw = Math.min(bwMax, w - 16);
        el.style.width = bw + 'px';
        const bh = el.offsetHeight || bhGuess;
        o.ey = c.sd === 'T' ? e - len : e + len;
        el.style.left = clamp(o.x - bw / 2, 8, w - 8 - bw) + 'px';
        el.style.top = (c.sd === 'T' ? o.ey - bh - 6 : o.ey + 6) + 'px';
      }
      return o;
    });
    linesEl.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    shownIdx = cur;
    drawCalls(1);
    void callsEl.offsetWidth;
    callsEl.classList.add('on'); linesEl.classList.add('on');
  }
  // keep each line ending on the dish's real edge as it turns
  function trackCalls(sv, now) {
    if (shownIdx !== cur || !calls.length) return;
    if (now - lastMeasure > 90) {
      lastMeasure = now;
      if (measure(sv)) calls.forEach(o => {
        const e = edge(o.c.sd, o.vert ? o.x : o.y);
        if (e === null) return;
        if (o.vert) o.ty = e; else o.tx = e;
      });
    }
    drawCalls(0.3);
  }
  function drawCalls(k) {
    calls.forEach(o => {
      if (!o.vert) {
        o.ax += (o.tx - o.ax) * k;
        o.ln.setAttribute('x1', o.ex); o.ln.setAttribute('x2', o.ax); o.ln.setAttribute('y1', o.y); o.ln.setAttribute('y2', o.y);
        o.dot.setAttribute('cx', o.ax); o.dot.setAttribute('cy', o.y);
      } else {
        o.ay += (o.ty - o.ay) * k;
        o.ln.setAttribute('x1', o.x); o.ln.setAttribute('x2', o.x); o.ln.setAttribute('y1', o.ey); o.ln.setAttribute('y2', o.ay);
        o.dot.setAttribute('cx', o.x); o.dot.setAttribute('cy', o.ay);
      }
    });
  }

  /* ---------------- Per-frame ---------------- */
  const tmp = new THREE.Vector3();
  function pose(sv, now, dt) {
    sv.o += (sv.to - sv.o) * Math.min(1, dt * (reduced ? 40 : 4.2));
    if (Math.abs(sv.to - sv.o) < 0.0008) sv.o = sv.to;
    const o = sv.o, act = clamp(1 - Math.abs(o), 0, 1);
    const p = ringPose(o);
    const bob = reduced ? 0 : Math.sin(now / 1100 + sv.phase) * 0.07 * (0.4 + 0.6 * act);
    const born = clamp((now - sv.born) / 900, 0, 1), e = 1 - Math.pow(1 - born, 3);
    sv.root.visible = Math.abs(o) < 2.65;
    sv.root.position.set(p.x, bob + (1 - e) * 0.9, p.z);
    sv.root.scale.setScalar(Math.max(0.001, p.s * (0.8 + 0.2 * e)));
    // a burst of spin when it arrives in front, then a steady turn
    if (act > 0.6 && !sv.wasFront) { sv.wasFront = true; sv.spinV = reduced ? 0 : 6.5; }
    if (act < 0.3) sv.wasFront = false;
    if (!(drag.on && drag.sv === sv)) {
      sv.user += sv.spinV * dt;
      sv.spinV *= Math.pow(0.1, dt);
      if (!reduced) sv.user += (0.3 + 0.55 * act) * dt;
    }
    sv.spin.rotation.y = sv.user - o * 1.15;
    const bs = sv.radius * 2.2 * p.s * (0.6 + 0.4 * e);
    sv.blob.position.set(p.x, sv.ground * p.s, p.z);
    sv.blob.scale.set(bs, bs, 1);
    sv.blob.material.opacity = clamp((0.45 + 0.55 * act) * e * (1 - Math.max(0, Math.abs(o) - 1.6)), 0, 1);
    sv.cx = p.x; sv.cy = bob; sv.cz = p.z; sv.cr = TARGET * 0.5 * p.s;
  }

  let lastT = 0;
  function frame(t) {
    raf = 0;
    if (!visible) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    const now = performance.now();
    if (ready) {
      const idle = now - lastInteract;
      const auto = !reduced && idle > HOLD_AFTER && !hovering && !drag.down && inst.has(cur) && Math.abs(inst.get(cur).o) < 0.08;
      const btn = items.find(b => +b.dataset.i === cur);
      if (auto) {
        const frac = (now - activeSince) / DWELL;
        if (btn) btn.style.setProperty('--p', Math.min(1, frac).toFixed(3));
        if (frac >= 1) select(cur + 1, false);
      } else {
        activeSince = now - (btn ? parseFloat(btn.style.getPropertyValue('--p') || 0) * DWELL : 0);
      }
      inst.forEach((sv, key) => {
        if (key < 0 || !sv.root) return;
        pose(sv, now, dt);
        if (sv.leaving && Math.abs(sv.o) > 2.6) dropInst(sv);
      });
    }
    camera.position.set(0, view.d * Math.sin(view.elev), view.d * Math.cos(view.elev));
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const front = inst.get(cur);
    if (front && front.root) trackCalls(front, now);
  }
  function kick() { if (!raf && visible && renderer) { lastT = 0; raf = requestAnimationFrame(frame); } }

  /* ---------------- Pointer ---------------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), sph = new THREE.Sphere();
  function pick(e) {
    const r = stage.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null, bd = Infinity;
    inst.forEach((sv, key) => {
      if (key < 0 || !sv.root || !sv.root.visible) return;
      sph.center.set(sv.cx, sv.cy, sv.cz); sph.radius = sv.cr;
      if (ray.ray.intersectSphere(sph, tmp)) {
        const dd = tmp.distanceTo(ray.ray.origin);
        if (dd < bd) { bd = dd; best = sv; }
      }
    });
    return best;
  }
  function bindPointer() {
    stage.addEventListener('pointerdown', e => {
      if (e.target.closest('a,button')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const now = performance.now();
      drag.down = true; drag.id = e.pointerId; drag.x0 = drag.x = e.clientX; drag.y0 = e.clientY; drag.t = drag.t0 = now; drag.vel = 0;
      const sv = pick(e);
      drag.sv = sv && sv.i === cur ? sv : null;
      drag.on = !!drag.sv;
      if (drag.sv) drag.sv.spinV = 0;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      stage.classList.add('is-dragging');
      lastInteract = now;
    });
    stage.addEventListener('pointermove', e => {
      if (!drag.down) {
        if (e.pointerType === 'mouse' && ready) stage.classList.toggle('is-link', !!pick(e));
        return;
      }
      if (e.pointerId !== drag.id) return;
      const now = performance.now();
      const dx = e.clientX - drag.x;
      drag.x = e.clientX;
      if (drag.on && drag.sv) {
        const dt = Math.max(8, now - drag.t) / 1000;
        drag.sv.user += dx * 0.0085;
        drag.vel = drag.vel * 0.55 + (dx * 0.0085 / dt) * 0.45;
      }
      drag.t = now; lastInteract = now;
      kick();
    });
    const end = (e, up) => {
      if (!drag.down || (e && e.pointerId !== drag.id)) return;
      const now = performance.now();
      drag.down = false;
      stage.classList.remove('is-dragging');
      const moved = Math.hypot(drag.x - drag.x0, (e ? e.clientY : drag.y0) - drag.y0);
      const tap = up && moved < 7 && now - drag.t0 < 500;
      if (tap) {
        const sv = pick(e);
        if (sv) { if (sv.i === cur) location.hash = '#/product/' + DISHES[sv.i].slug; else select(sv.i, true); }
      } else if (up && !drag.on && Math.abs(drag.x - drag.x0) > 60) {
        select(cur + (drag.x < drag.x0 ? 1 : -1), true); // swipe to the next / previous dish
      } else if (drag.on && drag.sv) {
        drag.sv.spinV = now - drag.t > 90 ? 0 : drag.vel;
      }
      drag.on = false; drag.sv = null; lastInteract = now;
    };
    stage.addEventListener('pointerup', e => end(e, true));
    stage.addEventListener('pointercancel', e => end(e, false));
    stage.addEventListener('lostpointercapture', e => end(e, false));
    stage.addEventListener('pointerleave', () => stage.classList.remove('is-link'));
  }

  /* ---------------- Left panel events ---------------- */
  // the dish that is already in front opens its page; any other jumps to it
  listEl.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const i = +b.dataset.i;
    if (i === cur) location.hash = '#/product/' + DISHES[i].slug; else select(i, true);
  });
  tabsEl.addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) select(catIdx(b.dataset.cat)[0], true); });
  root.querySelector('[data-vt-prev]').addEventListener('click', () => select(cur - 1, true));
  root.querySelector('[data-vt-next]').addEventListener('click', () => select(cur + 1, true));
  const side = $('.vt-side');
  side.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hovering = true; });
  side.addEventListener('pointerleave', () => { hovering = false; activeSince = Math.max(activeSince, performance.now() - DWELL * 0.4); });

  async function start() {
    if (started) return;
    started = true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (err) {
      const p = document.createElement('p');
      p.className = 'vt-fallback';
      p.textContent = 'The 3D counter needs WebGL, which this browser has switched off.';
      stage.appendChild(p);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    stage.prepend(renderer.domElement);
    scene = new THREE.Scene();
    lemon = new THREE.Color(getComputedStyle(root).getPropertyValue('--vt-bg').trim() || '#faffc7');
    scene.fog = new THREE.Fog(lemon, 8, 12);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    camera = new THREE.PerspectiveCamera(28, 1, 0.1, 120);
    addLights(scene);
    blobMat = blobMaterial();
    blobGeo = new THREE.PlaneGeometry(1, 1);
    layout();
    new ResizeObserver(layout).observe(stage);
    bindPointer();
    ready = true;
    setStatus('Plating');
    targetIdx().forEach(i => ensure(i, i === cur ? 0 : (i === wrap(cur + 1) ? 2.7 : -2.7)));
    setTimeout(() => inst.forEach(sv => { if (sv.root) sv.to = diff(sv.i, cur); }), 0);
    kick();
    prefetch();
  }

  markActive(); setCaption();
  const go = () => new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) { if (!started) start(); else { activeSince = performance.now(); kick(); } }
  }, { rootMargin: '200px 0px' }).observe(root);
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', () => setTimeout(go, 150), { once: true });

  // Debug/verification handle (harmless in production)
  window.__vetrina = { select: i => select(i, true), get state() { return { cur, catKey, inst: [...inst.keys()].filter(k => k >= 0), pw: view.pw, d: view.d, calls: calls.map(o => ({ side: o.c.sd, vert: o.vert, a: o.vert ? [o.x, o.ay, o.ey] : [o.ax, o.y, o.ex] })) }; } };
}
