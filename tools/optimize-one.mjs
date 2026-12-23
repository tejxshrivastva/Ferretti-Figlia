// Optimises ONE model for the web (the same steps as optimize-models.mjs): weld, simplify, shrink the textures to WebP, quantise, meshopt.
//   node optimize-one.mjs <input.glb> <output.glb> [triangles=12000] [textureSide=768]
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, simplify, quantize, meshopt, dedup, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [inp, out, trisArg, sideArg] = process.argv.slice(2);
const TRIS = +trisArg || 12000, SIDE = +sideArg || 768;
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
if (!doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_texture_webp')) doc.createExtension(EXTTextureWebP).setRequired(true);
const count = () => { let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) t += (p.getIndices()?.getCount() || p.getAttribute('POSITION').getCount()) / 3; return Math.round(t); };
const before = count();
await doc.transform(weld());
const mid = count();
if (mid > TRIS) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: TRIS / mid, error: 0.01, lockBorder: false }));
console.log('triangles', before, '->', mid, '->', count());
const seen = new Set();
for (const mat of doc.getRoot().listMaterials()) {
  for (const [name, tex, q] of [['base', mat.getBaseColorTexture(), 82], ['normal', mat.getNormalTexture(), 86], ['orm', mat.getMetallicRoughnessTexture(), 80], ['emissive', mat.getEmissiveTexture(), 80], ['occlusion', mat.getOcclusionTexture(), 80]]) {
    if (!tex || seen.has(tex)) continue; seen.add(tex);
    const meta = await sharp(Buffer.from(tex.getImage())).metadata();
    const k = Math.min(1, SIDE / Math.max(meta.width, meta.height));
    const buf = await sharp(Buffer.from(tex.getImage())).resize(Math.round(meta.width * k), Math.round(meta.height * k), { kernel: 'lanczos3' }).webp({ quality: q, effort: 6 }).toBuffer();
    tex.setImage(new Uint8Array(buf)).setMimeType('image/webp');
    console.log(name, `${meta.width}x${meta.height} ->`, `${Math.round(meta.width * k)}x${Math.round(meta.height * k)}`, Math.round(buf.length / 1024) + ' KB');
  }
}
await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
fs.mkdirSync(path.dirname(out), { recursive: true });
await io.write(out, doc);
console.log('wrote', out, Math.round(fs.statSync(out).size / 1024) + ' KB');
