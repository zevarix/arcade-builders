// Generate a namespaced, offline snapshot from a pinned Zevarix Themes checkout.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const source = process.argv[2],
  revision = process.argv[3];
if (!source || !/^[0-9a-f]{40}$/.test(revision ?? ''))
  throw Error('Usage: node scripts/import-themes.mjs <themes-checkout> <commit-sha>');
const catalog = JSON.parse(readFileSync(join(source, 'catalog.json'), 'utf8'));
const packs = [];
function walk(nodes) {
  for (const n of nodes) {
    if (n.assets?.json) packs.push(n);
    if (n.children) walk(n.children);
  }
}
walk(catalog.collections);
const palettes = [],
  blocks = [],
  credits = [];
for (const pack of packs) {
  if (!/^[a-z0-9/-]+$/.test(pack.path) || pack.path.includes('..'))
    throw Error('Invalid pack path');
  const data = JSON.parse(readFileSync(join(source, pack.path, 'themes.json'), 'utf8'));
  for (const p of data.colorations) {
    if (!/^[a-z0-9-]+$/.test(p.id)) throw Error('Invalid palette ID');
    const key = pack.path + '/' + p.id;
    palettes.push({
      key,
      name: p.label,
      group: pack.name,
      collection: pack.path,
      pop: p.pop,
      source: p.source,
    });
    for (const mode of ['light', 'dark']) {
      const tokens = { ...p[mode], ...data.semantic[mode] };
      const lines = Object.entries(tokens).map(([k, v]) => {
        if (!/^[a-z0-9-]+$/.test(k) || !/^#[a-f0-9]{3}([a-f0-9]{3})?$/i.test(v))
          throw Error('Invalid theme token ' + k);
        return '  --' + k + ': ' + v + ';';
      });
      const pops = p.pop.map((v, i) => {
        if (!/^#[a-f0-9]{3}([a-f0-9]{3})?$/i.test(v.hex)) throw Error('Invalid pop color');
        return '  --pop-' + (i + 1) + ': ' + v.hex + ';';
      });
      blocks.push(
        ':root[data-palette="' +
          key +
          '"][data-theme="' +
          mode +
          '"] {\n  color-scheme: ' +
          mode +
          ';\n' +
          [...lines, ...pops].join('\n') +
          '\n}',
      );
    }
  }
  credits.push(
    '## ' +
      pack.name +
      '\n\nCanonical source: https://github.com/zevarix/themes/tree/' +
      revision +
      '/' +
      pack.path +
      '\n\n' +
      readFileSync(join(source, pack.path, 'README.md'), 'utf8')
        .split(/## Credit and contribution/)[1]
        ?.trim(),
  );
}
if (palettes.length !== catalog.paletteCount) throw Error('Catalog count mismatch');
mkdirSync('vendor', { recursive: true });
writeFileSync(
  'vendor/themes.css',
  '/* Zevarix Themes, MIT; pinned ' +
    revision +
    '. See THEMES-LICENSE and THEMES-CREDITS.md. */\n' +
    blocks.join('\n\n') +
    '\n',
);
writeFileSync(
  'vendor/themes.mjs',
  '// Generated from Zevarix Themes ' +
    revision +
    '\nexport const revision = ' +
    JSON.stringify(revision) +
    ';\nexport const palettes = ' +
    JSON.stringify(palettes, null, 2) +
    ';\n',
);
writeFileSync('vendor/THEMES-LICENSE', readFileSync(join(source, 'LICENSE')));
writeFileSync(
  'vendor/THEMES-CREDITS.md',
  '# Zevarix Themes\n\nSource: https://github.com/zevarix/themes/tree/' +
    revision +
    '\n\nThe interface uses the upstream shared token roles and starter design conventions. Original palette credits and source notes are retained below and in the generated metadata.\n\n' +
    credits.join('\n\n'),
);
console.log(
  'Imported ' + palettes.length + ' palettes / ' + blocks.length + ' light-dark combinations.',
);
