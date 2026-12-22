// Model optimiser. Reads the original dish models (assets/3d/NN-name/model/name.glb) and writes three web-ready sizes of each:
//
//   assets/3d/m/full/<name>.glb   product page viewer (all the detail, just compressed)
//   assets/3d/m/lite/<name>.glb   cards and the river on laptops and desktops
//   assets/3d/m/mini/<name>.glb   cards and the river on phones and weak devices
//
// What it does to each: welds and simplifies the mesh (lite/mini), shrinks the textures to what the screen can show,
// replaces a flat metal/roughness texture with two numbers, quantises the vertices and meshopt-compresses the lot.
// The pages decode it with three's MeshoptDecoder (see assets/3d/vetrina/dish-core.js).
//
// Usage:  node optimize-models.mjs            (all dishes, all sizes)
//         node optimize-models.mjs tartufo    (only dishes whose file name contains "tartufo")
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, simplify, quantize, meshopt, dedup, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..', 'assets', '3d');
const OUT = path.join(ROOT, 'm');
const only = process.argv.slice(2);

// tris: target triangle count (null keeps the mesh as it is). base / normal / orm: biggest texture side in pixels.
const TIERS = {
  full: { tris: null,  base: 1536, normal: 1024, orm: 1024, q: 78 },
  lite: { tris: 18000, base: 1024, normal: 512,  orm: 512, q: 74 },
  mini: { tris: 8000,  base: 512,  normal: 256,  orm: 256, q: 72 },
};

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// every original model
const sources = [];
for (const dir of fs.readdirSync(ROOT).filter(d => /^\d\d-/.test(d)).sort()) {
  const md = path.join(ROOT, dir, 'model');
  if (!fs.existsSync(md)) continue;
  for (const f of fs.readdirSync(md).filter(f => f.endsWith('.glb'))) sources.push({ name: f.replace(/\.glb$/, ''), file: path.join(md, f) });
}

const stat = (arr, ch, n) => { let s = 0, s2 = 0, c = 0; for (let i = ch; i < arr.length; i += n) { const v = arr[i]; s += v; s2 += v * v; c++; } const m = s / c; return { mean: m, std: Math.sqrt(Math.max(0, s2 / c - m * m)) }; };

async function shrink(tex, side, q) {
  const img = sharp(Buffer.from(tex.getImage()));
  const meta = await img.metadata();
  const k = Math.min(1, side / Math.max(meta.width, meta.height));
  const w = Math.max(16, Math.round(meta.width * k)), h = Math.max(16, Math.round(meta.height * k));
  const out = await sharp(Buffer.from(tex.getImage())).resize(w, h, { kernel: 'lanczos3' }).webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer();
  tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
  return `${w}x${h}`;
}

async function build(src, tierName) {
  const T = TIERS[tierName];
  const doc = await io.read(src.file);
  if (!doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_texture_webp')) doc.createExtension(EXTTextureWebP).setRequired(true);
  const notes = [];

  await doc.transform(weld());
  if (T.tris) {
    let tris = 0;
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
    if (tris > T.tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: T.tris / tris, error: 0.02, lockBorder: false }));
    let after = 0;
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) after += p.getIndices().getCount() / 3;
    notes.push(`tris ${Math.round(tris)}->${Math.round(after)}`);
  }

  // textures, slot by slot
  const done = new Set();
  for (const mat of doc.getRoot().listMaterials()) {
    const base = mat.getBaseColorTexture(), nor = mat.getNormalTexture(), mr = mat.getMetallicRoughnessTexture();
    if (base && !done.has(base)) { done.add(base); notes.push('base ' + await shrink(base, T.base, T.q)); }
    if (nor && !done.has(nor)) { done.add(nor); notes.push('normal ' + await shrink(nor, T.normal, 86)); }
    if (mr && !done.has(mr)) {
      done.add(mr);
      // a metal/roughness map that is nearly one flat colour is just two numbers
      const { data, info } = await sharp(Buffer.from(mr.getImage())).raw().toBuffer({ resolveWithObject: true });
      const g = stat(data, 1, info.channels), b = stat(data, 2, info.channels);
      if (g.std < 9 && b.std < 9) {
        mat.setRoughnessFactor(mat.getRoughnessFactor() * g.mean / 255).setMetallicFactor(mat.getMetallicFactor() * b.mean / 255).setMetallicRoughnessTexture(null);
        notes.push(`orm flat (rough ${(g.mean / 255).toFixed(2)}, metal ${(b.mean / 255).toFixed(2)})`);
      } else notes.push(`orm ${await shrink(mr, T.orm, 82)} (std ${g.std.toFixed(0)}/${b.std.toFixed(0)})`);
    }
  }

  await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const dest = path.join(OUT, tierName, src.name + '.glb');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await io.write(dest, doc);
  return { size: fs.statSync(dest).size, notes: notes.join(', ') };
}

const manifest = {};
for (const src of sources) {
  if (only.length && !only.some(o => src.name.includes(o))) continue;
  manifest[src.name] = {};
  for (const t of Object.keys(TIERS)) {
    const r = await build(src, t);
    manifest[src.name][t] = r.size;
    console.log(`${src.name.padEnd(26)} ${t.padEnd(5)} ${(r.size / 1024).toFixed(0).padStart(6)} KB   ${r.notes}`);
  }
}
if (!only.length) fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
const tot = { full: 0, lite: 0, mini: 0 };
for (const n of Object.values(manifest)) for (const t of Object.keys(tot)) tot[t] += n[t] || 0;
console.log('TOTAL MB', Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, +(v / 1048576).toFixed(1)])));
