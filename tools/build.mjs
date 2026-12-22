// Bundles the site's scripts (and the parts of three.js they use) into assets/dist/ and points index.html at the result.
//   cd tools && npm install && npm run build
// The page then loads ONE small hashed script (plus a few chunks that load on demand), instead of dozens of separate files
// and an unminified copy of three.js from a CDN. File names carry a content hash, so a changed file is never served stale.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'assets', 'dist');
fs.rmSync(OUT, { recursive: true, force: true });

const res = await esbuild.build({
  entryPoints: { app: path.join(ROOT, 'assets', 'app-entry.js') },
  absWorkingDir: ROOT,
  bundle: true, splitting: true, format: 'esm', minify: true, legalComments: 'none',
  target: ['es2020', 'chrome90', 'safari14', 'firefox90'],
  outdir: OUT, entryNames: '[name]-[hash]', chunkNames: 'chunks/[name]-[hash]',
  nodePaths: [path.join(ROOT, 'tools', 'node_modules')],
  metafile: true, logLevel: 'info',
});

// which file is the entry, and which chunks does it import right away (those get a preload hint)
const outs = res.metafile.outputs, rel = f => path.relative(ROOT, path.resolve(ROOT, f)).split(path.sep).join('/');
const entry = Object.keys(outs).find(f => outs[f].entryPoint);
const seen = new Set();
(function walk(f) { for (const i of outs[f].imports) if (i.kind === 'import-statement' && outs[i.path] && !seen.has(i.path)) { seen.add(i.path); walk(i.path); } })(entry);
// the card dishes chunk is loaded by a dynamic import right at start-up, so hint it too
for (const [f, o] of Object.entries(outs)) if (o.inputs && Object.keys(o.inputs).some(k => k.endsWith('card-dishes.js'))) seen.add(f);

const tags = [`<script type="module" crossorigin src="${rel(entry)}"></script>`, ...[...seen].map(f => `<link rel="modulepreload" href="${rel(f)}">`)].join('\n');
const htmlPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const A = '<!-- bundle:start -->', B = '<!-- bundle:end -->';
if (!html.includes(A)) throw new Error('index.html has no bundle markers');
html = html.replace(new RegExp(A + '[\\s\\S]*?' + B), `${A}\n${tags}\n${B}`);
fs.writeFileSync(htmlPath, html);
const kb = f => (fs.statSync(path.join(ROOT, f)).size / 1024).toFixed(0);
console.log('entry', rel(entry), kb(rel(entry)) + ' KB; chunks:', Object.keys(outs).filter(f => f !== entry).map(f => rel(f) + ' ' + kb(rel(f)) + ' KB').join(', '));
