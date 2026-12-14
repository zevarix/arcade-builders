// Generate a namespaced, offline snapshot from a pinned Zevarix Themes checkout.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const source = process.argv[2],
  revision = process.argv[3];
if (!source || !/^[0-9a-f]{40}$/.test(revision ?? ''))
  throw Error('Usage: node scripts/import-themes.mts <themes-checkout> <commit-sha>');
interface ThemePack {
  path: string;
  name: string;
}
interface PopColor {
  label: string;
  hex: string;
}
interface Palette {
  key: string;
  name: string;
  group: string;
  collection: string;
  pop: PopColor[];
  source?: string;
}
type ThemeMode = 'light' | 'dark';
function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid theme object');
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw Error('Invalid theme array');
  return value;
}
function string(value: unknown): string {
  if (typeof value !== 'string') throw Error('Invalid theme text');
  return value;
}
function tokens(value: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record(value)).map(([key, entry]) => [key, string(entry)]),
  );
}
function readJson(path: string): Record<string, unknown> {
  return record(JSON.parse(readFileSync(path, 'utf8')) as unknown);
}
const catalog = readJson(join(source, 'catalog.json'));
if (catalog['schemaVersion'] !== 1 && catalog['schemaVersion'] !== 2)
  throw Error('Unsupported theme catalog schema');
const packs: ThemePack[] = [];
function walk(nodes: unknown[]): void {
  for (const item of nodes) {
    const node = record(item);
    const assets = node['assets'];
    if (assets && record(assets)['json'])
      packs.push({ path: string(node['path']), name: string(node['name']) });
    if (node['children']) walk(array(node['children']));
  }
}
walk(array(catalog['collections']));
const palettes: Palette[] = [];
const ids = new Set<string>();
const blocks: string[] = [],
  credits: string[] = [];
const handbookTokens: Partial<Record<ThemeMode, string[]>> = {};
for (const pack of packs) {
  if (!/^[a-z0-9/-]+$/.test(pack.path) || pack.path.includes('..'))
    throw Error('Invalid pack path');
  const data = readJson(join(source, pack.path, 'themes.json'));
  const semantic = record(data['semantic']);
  for (const entry of array(data['colorations'])) {
    const raw = record(entry);
    const p = {
      id: string(raw['id']),
      label: string(raw['label']),
      source: raw['source'] === undefined ? undefined : string(raw['source']),
      pop: array(raw['pop']).map((value) => {
        const v = record(value);
        const label = string(v['label']);
        const hex = string(v['hex']);
        return { ...v, label, hex };
      }),
      light: tokens(raw['light']),
      dark: tokens(raw['dark']),
    };
    if (!/^[a-z0-9-]+$/.test(p.id)) throw Error('Invalid palette ID');
    const key = p.id;
    if (ids.has(key)) throw Error('Duplicate global palette ID: ' + key);
    ids.add(key);
    palettes.push({
      key,
      name: p.label,
      group: pack.name,
      collection: pack.path,
      pop: p.pop,
      ...(p.source === undefined ? {} : { source: p.source }),
    });
    for (const mode of ['light', 'dark'] satisfies ThemeMode[]) {
      const values = { ...p[mode], ...tokens(semantic[mode]) };
      const lines = Object.entries(values).map(([k, v]) => {
        if (!/^[a-z0-9-]+$/.test(k) || !/^#[a-f0-9]{3}([a-f0-9]{3})?$/i.test(v))
          throw Error('Invalid theme token ' + k);
        return '  --' + k + ': ' + v + ';';
      });
      if (key === 'arcade-midnight') {
        handbookTokens[mode] = lines.map((line) => line.replace('  --', '  --zt-'));
      }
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
  const readme = readFileSync(join(source, pack.path, 'README.md'), 'utf8');
  // Some packs put attribution in their overview rather than a dedicated section.
  const credit = readme.split(/## Credit and contribution/)[1]?.trim() ?? readme.trim();
  credits.push(
    '## ' +
      pack.name +
      '\n\nCanonical source: https://github.com/zevarix/themes/tree/' +
      revision +
      '/' +
      pack.path +
      '\n\n' +
      credit,
  );
}
if (palettes.length !== catalog['paletteCount']) throw Error('Catalog count mismatch');
const light = handbookTokens.light;
const dark = handbookTokens.dark;
if (!light || !dark) throw Error('Pinned Arcade Midnight palette is missing');
const sharedSelector = readFileSync(join(source, 'shared/mode-control.css'), 'utf8');
if (!sharedSelector.includes('.mode-control') || !sharedSelector.includes('prefers-reduced-motion'))
  throw Error('Pinned theme selector stylesheet is missing its required contract');
mkdirSync('vendor', { recursive: true });
writeFileSync(
  'vendor/handbook-theme.css',
  '/* Generated from Zevarix Themes Arcade Midnight (MIT), pinned ' +
    revision +
    '. Do not edit; see THEMES-CREDITS.md. */\n' +
    ':root, header.header, .sl-menu-button {\n' +
    dark.join('\n') +
    '\n}\n' +
    ':root[data-theme="light"] {\n' +
    light.join('\n') +
    '\n}\n',
);
writeFileSync('vendor/mode-control.css', sharedSelector);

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
    '[\n' +
    palettes.map((palette) => '  ' + JSON.stringify(palette)).join(',\n') +
    '\n]' +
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
