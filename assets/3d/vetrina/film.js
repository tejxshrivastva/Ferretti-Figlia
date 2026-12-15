// La Vetrina as a scroll-driven film.
// The section pins to the screen and your scroll plays six dishes one after another. Each dish flies in from the
// deep, turns a full turn or more as you scroll, hangs in the middle in front of its giant name, then rushes past
// you while the next one is already arriving. Nothing to click: scrolling is the only control.
//
// One WebGL canvas fills the pinned screen. The giant names are ordinary HTML behind it (so the dish passes in
// front of the letters). The loop only runs while the section is on screen.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DISHES } from './vetrina-data.js?v=3';
import { rad, clamp, loadEntry, buildDish, blobMaterial, addLights } from './dish-core.js?v=11';

const BASE = new URL('../', import.meta.url).href;
const PICKS = ['Cornetto Dorato', 'Il Gattopardo', 'Tiramisù del Risveglio', 'Tartufo di Pizzo', 'Stella di Verona', 'Sole di Catania'];
const N = PICKS.length;
const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ease = { out: t => 1 - Math.pow(1 - t, 3), in: t => t * t * t, io: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 };
const lerp = (a, b, t) => a + (b - a) * t;

const root = document.getElementById('vetrina');
if (root) boot();

function boot() {
  const pin = root.querySelector('.film-pin');
  const wordsEl = root.querySelector('.film-words');
  const capsEl = root.querySelector('.film-caps');
  const dotsEl = root.querySelector('.film-dots');
  const canvas = root.querySelector('.film-gl');
  const hint = root.querySelector('.film-hint');

  const chapters = PICKS.map((name, i) => {
    const d = DISHES.find(x => x.name === name);
    const slug = slugify(d.name);
    const line = (d.desc.match(/^[^.!?]+[.!?]/) || [d.desc])[0];
    return { d, slug, line, i, dish: null, entry: null };
  });

  /* ---------- the HTML layers ---------- */
  chapters.forEach(c => {
    const w = document.createElement('div');
    w.className = 'film-word';
    w.setAttribute('aria-hidden', 'true');
    const inner = document.createElement('div');
    inner.className = 'film-word-in';
    c.letters = [...c.d.name].map(ch => {
      const s = document.createElement('span');
      s.textContent = ch;
      if (ch === ' ') s.className = 'sp';
      inner.appendChild(s);
      return s;
    });
    w.appendChild(inner);
    wordsEl.appendChild(w);
    c.word = w; c.inner = inner;

    const cap = document.createElement('div');
    cap.className = 'film-cap';
    cap.innerHTML = '<span class="film-no">' + String(c.i + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0') + '</span>' +
      '<h3 class="film-dish"></h3><p class="film-line"></p>' +
      '<a class="film-open" href="#/product/' + c.slug + '">See the dish <span aria-hidden="true">→</span></a>';
    cap.querySelector('.film-dish').textContent = c.d.dish;
    cap.querySelector('.film-line').textContent = c.line;
    capsEl.appendChild(cap);
    c.cap = cap;

    const dot = document.createElement('li');
    dot.innerHTML = '<i></i>';
    dotsEl.appendChild(dot);
    c.dot = dot;
  });

  /* ---------- fit every name to the screen width ---------- */
  function fit() {
    const vw = pin.clientWidth, vh = pin.clientHeight;
    chapters.forEach(c => {
      c.word.style.fontSize = '100px';
      c.word.classList.add('is-measure');
      const w = c.inner.scrollWidth || 1;
      c.word.classList.remove('is-measure');
      const size = Math.min(100 * (vw * 0.94) / w, vh * 0.34, vw * 0.24);
      c.word.style.fontSize = size.toFixed(1) + 'px';
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  /* ---------- WebGL ---------- */
  let renderer = null, scene, camera, shadowGeo, glOK = false, visW = 8, visH = 5;
  const FOV = 30, CAM_Z = 9.5, GROUND = -1.7;
  function initGL() {
    if (renderer) return glOK;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { return false; }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    addLights(scene);
    camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
    camera.position.set(0, 0.7, CAM_Z);
    camera.lookAt(0, -0.05, 0);
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    glOK = true;
    resize();
    return true;
  }
  function resize() {
    fit();
    if (!renderer) return;
    const w = pin.clientWidth, h = pin.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    visH = 2 * CAM_Z * Math.tan(rad(FOV / 2));
    visW = visH * camera.aspect;
    chapters.forEach(sizeDish);
  }
  // each dish: longest side about 3.8 units (tall ones a little less), never wider than the screen allows
  function sizeDish(c) {
    if (!c.dish) return;
    const wide = c.dish.radius * 2, tall = c.dish.height;
    const unit = c.base || (c.base = { wide, tall });
    const k = Math.min(1, (visW * 0.82) / unit.wide, (visH * 0.7) / unit.tall);
    c.dish.root.scale.setScalar(k);
    c.k = k;
  }

  /* ---------- load the six models (light versions) ---------- */
  let loadStarted = false;
  async function loadAll() {
    if (loadStarted) return; loadStarted = true;
    if (!initGL()) return;
    for (const c of chapters) {
      try {
        const file = c.d.model.split('/').pop();
        c.entry = await loadEntry(BASE, { model: 'lite/' + file, rot: c.d.rot });
        const tall = c.entry.size.y > Math.hypot(c.entry.size.x, c.entry.size.z) * 1.15;
        const dd = buildDish(c.entry, c.d, tall ? 2.9 : 3.1, 16);
        dd.root.visible = false;
        scene.add(dd.root);
        const sh = new THREE.Mesh(shadowGeo, blobMaterial());
        sh.rotation.x = -Math.PI / 2;
        sh.visible = false;
        scene.add(sh);
        c.dish = dd; c.shadow = sh;
        sizeDish(c);
      } catch (e) { /* this dish just won't show; its name still plays */ }
    }
  }

  /* ---------- scroll position -> film time ---------- */
  let T = -0.3;
  function readScroll() {
    const r = root.getBoundingClientRect();
    const travel = r.height - innerHeight;
    const P = clamp(-r.top / Math.max(1, travel), 0, 1);
    return -0.3 + P * (N - 0.4);               // chapter k is at its best when T = k
  }

  /* ---------- mouse: the dish leans a little towards you ---------- */
  let mx = 0, my = 0, sx = 0, sy = 0;
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });

  /* ---------- one frame ---------- */
  function placeDish(c, x, t) {
    const dd = c.dish; if (!dd) return;
    const last = c.i === N - 1;
    const e = clamp((x + 0.4) / 0.55, 0, 1), ee = ease.out(e);
    const q = last ? 0 : clamp((x - 0.7) / 0.35, 0, 1), qq = ease.in(q);
    const on = x > -0.42 && x < 1.06;
    dd.root.visible = c.shadow.visible = on;
    if (!on) return;
    let z, y, px, rot, op;
    if (reduced) {
      z = 0; y = 0.1; px = 0; rot = -0.55; op = x > -0.2 && x < 0.85 ? 1 : 0;
      dd.root.visible = c.shadow.visible = op > 0;
    } else {
      z = lerp(-19, 0, ee) + qq * 9.5;
      y = 0.1 + (1 - ee) * 1.4 - qq * 3.4 + Math.sin(t * 0.0013 + c.i) * 0.07 * ee * (1 - qq);
      px = (1 - ee) * (c.i % 2 ? 1.6 : -1.6) - qq * (c.i % 2 ? -1.2 : 1.2);
      rot = -0.55 + (x + 0.4) * TAU * 0.85 + (1 - ee) * TAU * 0.5;
      op = 1;
    }
    dd.root.position.set(px + sx * 0.25, y, z);
    dd.spin.rotation.y = rot;
    dd.tilt.rotation.x = rad(16) + sy * 0.16;
    dd.tilt.rotation.z = -sx * 0.1;
    const sh = c.shadow, rr = dd.radius * (c.k || 1) * 1.45;
    const lift = clamp((y - 0.1) / 3, 0, 1);
    sh.position.set(px, GROUND, z);
    sh.scale.set(rr * (1 - 0.25 * lift), rr * (1 - 0.25 * lift), 1);
    sh.material.opacity = op * ee * (1 - clamp(q * 3, 0, 1)) * (1 - 0.5 * lift);
  }

  function placeWord(c, x) {
    const live = x > -0.3 && x < 0.9;
    c.word.classList.toggle('is-live', live);
    if (!live) return;
    const n = c.letters.length, last = c.i === N - 1;
    const dl = 0.1 / n;
    c.letters.forEach((s, j) => {
      let y = 0, o = 1;
      if (reduced) { o = x > -0.2 && x < 0.85 ? 1 : 0; }
      else {
        const en = ease.out(clamp((x + 0.22 - j * dl) / 0.22, 0, 1));
        const ex = last ? 0 : ease.in(clamp((x - 0.46 - (n - j) * dl) / 0.22, 0, 1));
        y = (1 - en) * 108 - ex * 108;
      }
      s.style.transform = 'translateY(' + y.toFixed(1) + '%)';
      s.style.opacity = o;
    });
    c.inner.style.transform = reduced ? '' : 'translateX(' + ((0.35 - x) * 5).toFixed(2) + 'vw)';
  }

  function frame(t) {
    T = readScroll();
    sx += (mx - sx) * 0.07; sy += (my - sy) * 0.07;
    const active = clamp(Math.floor(T + 0.25), 0, N - 1);
    chapters.forEach(c => {
      const x = T - c.i;
      placeWord(c, x);
      if (glOK) placeDish(c, x, t);
      c.cap.classList.toggle('is-on', c.i === active);
      c.dot.classList.toggle('is-on', c.i === active);
      c.dot.firstChild.style.transform = 'scaleX(' + clamp(c.i < active ? 1 : c.i === active ? 0.35 + 0.65 * clamp(T - c.i + 0.5, 0, 1) : 0, 0, 1).toFixed(2) + ')';
    });
    hint.style.opacity = clamp(1 - (T + 0.3) * 3, 0, 1);
    if (glOK) renderer.render(scene, camera);
  }

  /* ---------- run only while the section is on screen ---------- */
  let raf = 0, vis = false;
  const loop = t => { raf = 0; if (!vis || document.hidden) return; frame(t); raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => {
    vis = es[0].isIntersecting;
    if (vis && !raf) raf = requestAnimationFrame(loop);
  }, { rootMargin: '0px' }).observe(root);
  new IntersectionObserver(es => { if (es[0].isIntersecting) loadAll(); }, { rootMargin: '1600px 0px' }).observe(root);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && vis && !raf) raf = requestAnimationFrame(loop); });
  new ResizeObserver(resize).observe(pin);
  fit();
  frame(0);
}
