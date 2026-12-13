import { cp, mkdir, stat, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeDiscovery } from './discovery.mts';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(process.argv[2] ?? '_site');
const assets = [
  'index.html',
  'styles.css',
  '.nojekyll',
  'LICENSE',
  'vendor/themes.css',
  'vendor/mode-control.css',
  'vendor/themes.mjs',
  'vendor/THEMES-LICENSE',
  'vendor/THEMES-CREDITS.md',
  'vendor/pdf-lib.min.js',
  'vendor/PDF-LIB-LICENSE.md',
  'vendor/PDF-LIB-DEPENDENCY-LICENSES.md',
  'brand/web/logo-studio.webp',
  'brand/web/favicon.png',
  'brand/social-preview.jpg',
];
if (!(await stat(resolve(root, 'handbook/dist/index.html'))).isFile())
  throw Error('Build handbook first');
await mkdir(output, { recursive: false }); // Fail closed instead of reusing a stale deployment directory.
for (const asset of assets) {
  const destination = resolve(output, asset);
  await mkdir(dirname(destination), { recursive: true });
  await cp(resolve(root, asset), destination);
}
for (const module of ['app.mjs', 'model.mjs', 'exports.mjs'])
  await cp(resolve(root, '.build/editor', module), resolve(output, module));
await mkdir(resolve(output, 'editor'));
for (const module of [
  'appearance.mjs',
  'canvas.mjs',
  'dom.mjs',
  'downloads.mjs',
  'history.mjs',
  'hardware-dialog.mjs',
  'hardware-controls.mjs',
  'layout-dialog.mjs',
  'storage.mjs',
  'underside-dialog.mjs',
  'inspector.mjs',
  'share-codec.mjs',
  'share-dialog.mjs',
  'archive.mjs',
  'group-duplicate.mjs',
  'recess-dialog.mjs',
  'plate-dialog.mjs',
  'mount-dialog.mjs',
  'panel-pocket-dialog.mjs',
  'connect-pockets-dialog.mjs',
  'pocket-connection.mjs',
])
  await cp(resolve(root, '.build/editor/editor', module), resolve(output, 'editor', module));
await mkdir(resolve(output, 'hardware'));
for (const module of [
  'button-profiles.mjs',
  'catalog.mjs',
  'manufacturer-buttons.mjs',
  'deck-catalog.mjs',
  'deck-profiles.mjs',
  'recess-advice.mjs',
])
  await cp(resolve(root, '.build/editor/hardware', module), resolve(output, 'hardware', module));
await cp(resolve(root, 'handbook/dist'), resolve(output, 'docs'), { recursive: true });
await cp(resolve(root, 'public/design.schema.json'), resolve(output, 'design.schema.json'));
await cp(resolve(root, 'public/design-v2.schema.json'), resolve(output, 'design-v2.schema.json'));
await cp(resolve(root, 'public/design-v3.schema.json'), resolve(output, 'design-v3.schema.json'));
await cp(resolve(root, 'public/design-v4.schema.json'), resolve(output, 'design-v4.schema.json'));
await cp(resolve(root, 'public/design-v5.schema.json'), resolve(output, 'design-v5.schema.json'));
await cp(resolve(root, 'public/design-v6.schema.json'), resolve(output, 'design-v6.schema.json'));
// Keep readable source and raw-text elements intact. The studio has no
// whitespace-preserving body copy; remove indentation from its published
// markup only. The browser checks exercise the actual assembled document.
const indexPath = resolve(output, 'index.html');
const html = await readFile(indexPath, 'utf8');
const rawText =
  /(<(?:script|style|pre|textarea|listing|xmp)\b[^>]*>[\s\S]*?<\/(?:script|style|pre|textarea|listing|xmp)\s*>)/gi;
await writeFile(
  indexPath,
  html
    .split(rawText)
    .map((part, i) => (i % 2 ? part : part.replace(/^[ \t]+/gm, '')))
    .join(''),
);
await writeDiscovery(output);
console.log('Assembled editor and handbook: ' + output);
