import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const destination = process.argv[2];
if (!destination) throw Error('Usage: node scripts/vendor-inventory.mts <output directory>');

const components = [
  {
    name: 'PDF-Lib browser bundle',
    version: '1.17.1',
    source: 'https://github.com/Hopding/pdf-lib/releases/tag/v1.17.1',
    license: 'MIT',
    files: [
      'vendor/pdf-lib.min.js',
      'vendor/PDF-LIB-LICENSE.md',
      'vendor/PDF-LIB-DEPENDENCY-LICENSES.md',
    ],
  },
  {
    name: 'Zevarix Themes',
    version: '172b5412ed1ab8e362e85dbe1b5ce330d06aaef0',
    source: 'https://github.com/zevarix/themes/tree/172b5412ed1ab8e362e85dbe1b5ce330d06aaef0',
    license: 'MIT',
    files: [
      'vendor/themes.css',
      'vendor/themes.mjs',
      'vendor/THEMES-LICENSE',
      'vendor/THEMES-CREDITS.md',
    ],
  },
];
const inventory = [];
for (const component of components) {
  const files = [];
  for (const path of component.files) {
    const bytes = await readFile(path);
    files.push({
      path,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  inventory.push({ ...component, files });
}
await writeFile(
  join(destination, 'vendor-inventory.json'),
  JSON.stringify({ components: inventory }, null, 2) + '\n',
);
