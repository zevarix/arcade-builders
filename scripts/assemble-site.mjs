import { cp, mkdir, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeDiscovery } from './discovery.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(process.argv[2] || '_site');
const assets = [
  'index.html',
  'app.mjs',
  'styles.css',
  '.nojekyll',
  'LICENSE',
  'vendor/themes.css',
  'vendor/themes.mjs',
  'vendor/THEMES-LICENSE',
  'vendor/THEMES-CREDITS.md',
  'vendor/pdf-lib.min.js',
  'vendor/PDF-LIB-LICENSE.md',
  'vendor/PDF-LIB-DEPENDENCY-LICENSES.md',
  'brand/web/logo-full-color.webp',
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
for (const module of ['model.mjs', 'exports.mjs'])
  await cp(resolve(root, '.build/editor', module), resolve(output, module));
await cp(resolve(root, 'handbook/dist'), resolve(output, 'docs'), { recursive: true });
await cp(resolve(root, 'public/design.schema.json'), resolve(output, 'design.schema.json'));
await writeDiscovery(output);
console.log('Assembled editor and handbook: ' + output);
