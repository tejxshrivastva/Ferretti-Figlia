// Footer cookie: the chocolate chunk cookie sits beside the big footer statement and gets bitten, irregularly, from different places
// (scooped, scalloped bites that show the dark fudgy inside), then pops back up whole and starts again.
// The bites are cut in the shader (spheres in the cookie's own space, with a ragged edge), so no extra geometry is needed.
// Only draws while the footer is on screen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const host = document.querySelector('[data-fx-cookie]');
if (host) boot(host);

function boot(el) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let started = false;
  const io = new IntersectionObserver(es => {
    if (!started && es.some(e => e.isIntersecting)) { started = true; start(el, reduced); }
  }, { rootMargin: '900px 0px' });
  io.observe(el);
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOutBack = t => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOutElastic = t => t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 9 - 0.75) * (2 * Math.PI) / 3) + 1;

function start(el, reduced) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  const key = new THREE.DirectionalLight(0xfff0e0, 1.6); key.position.set(2.5, 5, 3); scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffeedd, 0x6b3a2a, 0.5));
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);

  // the bites: up to 16 spheres (x, y, z, radius) in the cookie's own space; radius 0 = no bite
  const bites = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0));
  const group = new THREE.Group();     // pops (scale) and shakes
  const spin = new THREE.Group();      // turns slowly
  group.add(spin); scene.add(group);

  let cookie = null, raf = 0, visible = true, disposed = false;

  new GLTFLoader().load('assets/3d/cookie/cookie.glb', gltf => {
    cookie = gltf.scene;
    cookie.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      m.side = THREE.DoubleSide;
      m.onBeforeCompile = sh => {
        sh.uniforms.uBites = { value: bites };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform vec4 uBites[16];
            varying vec3 vLocal;`)
          .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            float biteD = 1e3;
            {
              float jag = sin(vLocal.x*41.0)*sin(vLocal.y*37.0+1.7)*sin(vLocal.z*45.0+0.6) * 0.022
                        + sin(vLocal.x*97.0+vLocal.z*83.0) * 0.008;
              for (int i = 0; i < 16; i++) {
                vec4 b = uBites[i];
                if (b.w > 0.001) biteD = min(biteD, length(vLocal - b.xyz) - b.w + jag);
              }
            }
            if (biteD < 0.0) discard;`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            if (!gl_FrontFacing || vLocal.y < -0.1) {
              // the floor seen through a bite: dark, fudgy inside, deeper in colour toward the edge of the bite
              float k = smoothstep(0.0, 0.4, biteD);
              diffuseColor.rgb = mix(vec3(0.03,0.012,0.006), vec3(0.17,0.075,0.03), k);
            } else if (biteD < 0.055) {
              // the freshly broken rim: pale, crumbly
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68,0.45,0.22), smoothstep(0.055, 0.0, biteD) * 0.9);
            }`);
      };
      m.needsUpdate = true;
    });
    spin.add(cookie);
    layout();
    kick();
  }, undefined, () => {});

  // ---- sizing: the cookie lies flat and is seen from above at an angle
  const EL = 56 * Math.PI / 180;
  function layout() {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const rad = 1.0, fill = 1.0;
    const dW = rad / (fill * tanH * camera.aspect);
    const dH = (rad * Math.sin(EL) + 0.45 * Math.cos(EL)) / (fill * tanH);
    const d = Math.max(dW, dH);
    camera.position.set(0, d * Math.sin(EL), d * Math.cos(EL));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(layout).observe(el);

  // ---- the bite cycle
  const rnd = (a, b) => a + Math.random() * (b - a);
  let plan = null, t0 = 0;
  const RIM = 0.95;

  function makePlan() {
    const n = 4 + (Math.random() < 0.5 ? 1 : 0);      // 4 or 5 bites
    const base = rnd(0, Math.PI * 2);
    const angles = [];
    for (let i = 0; i < n; i++) angles.push(base + (i / n) * Math.PI * 2 + rnd(-0.45, 0.45));
    for (let i = angles.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [angles[i], angles[j]] = [angles[j], angles[i]]; }   // taken from places all around, in no order
    let t = 0.9;                                       // a moment of the whole cookie first
    const list = angles.map((a, i) => {
      const R = rnd(0.42, 0.6);
      const b = { a, R, start: t, dur: rnd(0.22, 0.34), spheres: [] };
      // one bite is a main scoop plus two smaller ones beside it: the scalloped edge of real teeth
      const cd = RIM + R * 0.2;
      b.spheres.push({ x: Math.cos(a) * cd, z: Math.sin(a) * cd, y: rnd(0.1, 0.2), r: R });
      for (const s of [-1, 1]) {
        const off = R * rnd(0.7, 0.95) * s, cd2 = RIM + R * rnd(0.08, 0.25);
        b.spheres.push({ x: Math.cos(a) * cd2 - Math.sin(a) * off, z: Math.sin(a) * cd2 + Math.cos(a) * off, y: rnd(0.1, 0.22), r: R * rnd(0.55, 0.8) });
      }
      t += b.dur + rnd(0.35, 0.9);                     // irregular rhythm
      return b;
    });
    return { list, bitesEnd: t, hold: rnd(0.8, 1.3) };
  }

  function apply(time) {
    // bites grow, each with a small overshoot, and give the cookie a little jolt
    let jolt = 0;
    bites.forEach(v => v.set(0, 0, 0, 0));
    let k = 0;
    for (const b of plan.list) {
      const p = clamp((time - b.start) / b.dur, 0, 1);
      if (p <= 0) continue;
      const g = p >= 1 ? 1 : easeOutBack(p);
      for (const s of b.spheres) if (k < 16) bites[k++].set(s.x, s.y, s.z, s.r * Math.max(0, g));
      const since = time - b.start;
      if (since < 0.45) jolt += Math.sin(since * 38) * Math.exp(-since * 9) * 0.06;
    }
    return jolt;
  }

  function newCycle(now) { plan = makePlan(); t0 = now; }

  const clock = new THREE.Clock();
  function frame() {
    raf = 0;
    if (disposed) return;
    if (visible) raf = requestAnimationFrame(frame);
    const now = performance.now() / 1000, dt = Math.min(0.05, clock.getDelta());
    if (cookie) {
      spin.rotation.y += dt * 0.22;
      if (reduced) {
        bites.forEach(v => v.set(0, 0, 0, 0)); group.scale.setScalar(1);
      } else {
        if (!plan) newCycle(now);
        const time = window.__ffCookieT != null ? window.__ffCookieT : now - t0;   // (a test hook: hold the cycle at a given second)
        const popAt = plan.bitesEnd + plan.hold;       // when it shrinks away
        let sc = 1, jolt = 0;
        if (time < popAt) {
          jolt = apply(time);
        } else if (time < popAt + 0.16) {              // gone in a flick
          sc = 1 - easeIn((time - popAt) / 0.16);
        } else if (time < popAt + 0.16 + 0.95) {       // and pops up whole again, with a spring
          if (bites[0].w !== 0) bites.forEach(v => v.set(0, 0, 0, 0));
          sc = easeOutElastic((time - popAt - 0.16) / 0.95);
        } else newCycle(now);
        group.scale.setScalar(Math.max(0.0001, sc));
        group.rotation.z = jolt;
        group.rotation.x = jolt * 0.6;
      }
      group.position.y = Math.sin(now * 1.3) * 0.03;
    }
    renderer.render(scene, camera);
  }
  const easeIn = t => t * t;
  function kick() { if (!raf && !disposed && visible) { clock.getDelta(); raf = requestAnimationFrame(frame); } }

  new IntersectionObserver(es => {
    visible = es.some(e => e.isIntersecting);
    if (visible) kick();
  }, { rootMargin: '120px 0px' }).observe(el);

  layout();
}
