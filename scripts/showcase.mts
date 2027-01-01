import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import {
  createGroup,
  starterFightStick,
  inspectDesign,
  normalizeDesign,
} from '../.build/editor/model.mjs';
import { svgDocument } from '../.build/editor/svg-model.mjs';
import type { Design } from '../.build/editor/model.mjs';
import {
  xboxTwoPlayer,
  ps5TwoPlayer,
  switchTwoPlayer,
} from '../.build/editor/editor/console-presets.mjs';
export {
  xboxTwoPlayer,
  ps5TwoPlayer,
  switchTwoPlayer,
} from '../.build/editor/editor/console-presets.mjs';
import { FIGHT_STICK_REFERENCES } from '../.build/editor/editor/fightstick-references.mjs';
export { FIGHT_STICK_REFERENCES } from '../.build/editor/editor/fightstick-references.mjs';
import { decodeShare, encodeShare } from '../.build/editor/editor/share-codec.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicRoot = 'https://arcade.builders/';
const begin = '<!-- showcases:start -->';
const end = '<!-- showcases:end -->';
const xboxSlug = 'xbox-series-two-player';
const horiManual = 'https://hori.jp/manual/xsx/ab11/';
const psManual = 'https://hori.jp/manual/p5/spf-013/';
const switchManual = 'https://hori.jp/image/2023/02/jpnsw-149_manual_230214.pdf';
const switchControls = 'https://en-americas-support.nintendo.com/app/answers/detail/a_id/68527';

interface Showcase {
  slug: string;
  title: string;
  description: string;
  design: Design;
  featured?: { heading: string; details: string; sources: readonly (readonly [string, string])[] };
}
const showcases = (): Showcase[] => [
  {
    slug: xboxSlug,
    title: 'Xbox Series X|S style - two player',
    description:
      '35 × 11 in · 30 controls · two matched stations with green Diagonal Bands, eight action buttons and six auxiliary buttons per player.',
    design: xboxTwoPlayer(),
    featured: {
      heading: 'Two-player Xbox Series X|S style — Diagonal Bands',
      details: 'X/Y/RB/LB above A/B/RT/LT, with View, Menu/Start, Guide, Share, LS and RS.',
      sources: [['HORI Fighting Stick Alpha manual', horiManual]],
    },
  },
  {
    slug: 'ps5-two-player',
    title: 'PlayStation 5 style - two player',
    description:
      '35 × 11 in · 32 controls · white face buttons with geometric symbols and original blue-and-white diagonal bands.',
    design: ps5TwoPlayer(),
    featured: {
      heading: 'Two-player PlayStation 5 style — Ice Blue',
      details:
        'Square/Triangle/R1/L1 above Cross/Circle/R2/L2, with L3/R3, Create, PS, Options, mute and a digital touchpad-click button (not a touch surface).',
      sources: [
        ['HORI SPF-013 manual', psManual],
        [
          'PlayStation controller functions',
          'https://www.playstation.com/en-au/support/hardware/ps5-button-functions/',
        ],
      ],
    },
  },
  {
    slug: 'switch-2-two-player',
    title: 'Nintendo Switch 2 style - two player',
    description:
      '35 × 11 in · 36 controls · charcoal panel with cyan and coral bands, including C and GL/GR.',
    design: switchTwoPlayer(),
    featured: {
      heading: 'Two-player Nintendo Switch 2 style — Neon Split',
      details:
        'Y/X/R/L above B/A/ZR/ZL, with stick clicks, Plus, Minus, Home, Capture, C (GameChat) and optional remappable GL/GR buttons.',
      sources: [
        ['HORI NSW-149 arcade manual', switchManual],
        ['Nintendo Switch 2 Pro Controller diagram', switchControls],
      ],
    },
  },
  {
    slug: 'fight-stick',
    title: 'Neon six-button fight stick',
    description:
      '18 × 12 in · 9 controls · a pink joystick, six grouped punch and kick buttons, and editable neon bands.',
    design: normalizeDesign(
      createGroup(starterFightStick(), 'action-buttons', 'Action buttons', [
        'b1',
        'b2',
        'b3',
        'b4',
        'b5',
        'b6',
      ]),
    ),
  },
  ...FIGHT_STICK_REFERENCES.map((reference) => ({
    slug: reference.slug,
    title: reference.title,
    description: reference.description,
    design: reference.build(),
  })),
];
const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const formatFile = (value: string, parser: 'json' | 'html') =>
  format(value, { parser, printWidth: 100, tabWidth: 2, singleQuote: true });

export async function showcaseFiles(): Promise<{ files: Map<string, string>; readme: string }> {
  const files = new Map<string, string>();
  const cards: string[] = [];
  let readme = '## Example designs\n\n';
  for (const { slug, title, description, design, featured } of showcases()) {
    assert.deepEqual(inspectDesign(design), [], slug + ': visible planning conflicts');
    const encoded = await encodeShare(design);
    // Keep the generated site byte-identical across macOS and Linux.
    // Normalize only the gzip OS header byte to the published Unix value.
    assert.ok(encoded.startsWith('v1.'));
    const bytes = Buffer.from(encoded.slice(3), 'base64url');
    assert.equal(bytes.readUInt16BE(0), 0x1f8b);
    bytes[9] = 3;
    const token = 'v1.' + bytes.toString('base64url');
    assert.deepEqual(await decodeShare(token), design);
    const hash = '#design=' + token;
    files.set(slug + '.json', await formatFile(JSON.stringify(design), 'json'));
    files.set(slug + '.svg', svgDocument(design));
    cards.push(
      '<article data-example="' +
        slug +
        '"><h2>' +
        escape(title) +
        '</h2><p>' +
        escape(description) +
        '</p><a href="../' +
        hash +
        '" aria-label="Open ' +
        escape(title) +
        '"><img src="' +
        slug +
        '.svg" alt="' +
        escape(title) +
        ' measured controller layout" width="' +
        design.panel.width * 40 +
        '" height="' +
        design.panel.depth * 40 +
        '"></a><p><a href="../' +
        hash +
        '">Open in studio</a> · <a href="' +
        slug +
        '.json" download>JSON</a> · <a href="' +
        slug +
        '.svg">SVG</a></p></article>',
    );
    if (featured) {
      const url = publicRoot + hash;
      readme +=
        '### ' +
        featured.heading +
        '\n\n' +
        '[![' +
        title +
        ' measured arcade controller](examples/' +
        slug +
        '.svg)](' +
        url +
        ')\n\n' +
        '**[Open in Arcade Builders](' +
        url +
        ')** · [Editable JSON](examples/' +
        slug +
        '.json) · [Layout SVG](examples/' +
        slug +
        '.svg)\n\n' +
        description +
        '\n\n' +
        featured.details +
        ' References: ' +
        featured.sources.map(([name, href]) => '[' + name + '](' + href + ')').join(' · ') +
        '.\n\n';
    }
  }
  readme +=
    '[Browse all examples](' +
    publicRoot +
    'examples/) · The artwork is editable procedural geometry. These are independent digital arcade concepts, not certified console hardware, dual-analog controllers, wiring instructions or qualified drilling templates. Verify actual hardware and electronics separately.\n';
  files.set(
    'index.html',
    await formatFile(
      '<!doctype html><html lang="en" data-theme="dark" data-palette="nessy"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Example designs | Arcade Builders</title><meta name="description" content="Editable measured arcade controller examples."><link rel="canonical" href="https://arcade.builders/examples/"><link rel="icon" href="../brand/web/favicon.png" type="image/png"><link rel="stylesheet" href="../vendor/themes.css"><link rel="stylesheet" href="../styles.css"><script>(()=>{try{const p=JSON.parse(localStorage.getItem("arcade-planner/appearance-v1")||"null");if(p?.mode==="light"||p?.mode==="dark"){document.documentElement.dataset.theme=p.mode;return;}}catch{}document.documentElement.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";})();</script><style>main{max-width:1000px}article{margin:24px 0;padding:20px;background:var(--card);border:1px solid var(--line);border-radius:8px}article img{display:block;width:100%;height:auto;margin:16px 0}article[data-example$="fight-stick"] img{max-width:600px}article p{color:var(--ink-2)}article a{color:var(--ink)}h2{margin-top:0}</style></head><body><main><a href="../">← Controller studio</a><h1>Example designs</h1><p>Open a complete editable design to explore its geometry, colors and artwork. Your current workspace changes only when you confirm the import.</p>' +
        cards.join('') +
        '<p>These are preliminary digital arcade layouts, not qualified hardware or console compatibility claims. Verify your actual parts and measurements before building. Controller conventions: <a href="' +
        horiManual +
        '">Xbox arcade</a> · <a href="' +
        psManual +
        '">PlayStation arcade</a> · <a href="' +
        switchManual +
        '">Nintendo arcade</a> · <a href="' +
        switchControls +
        '">Switch 2 controls</a>. No licensed artwork is included.</p><p><a href="../docs/">Read the building handbook</a></p></main></body></html>',
      'html',
    ),
  );
  assert.ok(readme);
  return { files, readme: begin + '\n\n' + readme + '\n' + end };
}

export async function verifyShowcases(): Promise<Map<string, string>> {
  const generated = await showcaseFiles();
  for (const [path, contents] of generated.files)
    assert.equal(
      await readFile(resolve(root, 'examples', path), 'utf8'),
      contents,
      'Stale example: ' + path,
    );
  const readme = await readFile(resolve(root, 'README.md'), 'utf8');
  assert.ok(readme.includes(generated.readme), 'Stale README showcase; regenerate it');
  return generated.files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--write') {
    const generated = await showcaseFiles();
    await mkdir(resolve(root, 'examples'), { recursive: true });
    for (const [path, contents] of generated.files)
      await writeFile(resolve(root, 'examples', path), contents);
    const readmePath = resolve(root, 'README.md');
    const readme = await readFile(readmePath, 'utf8');
    assert.ok(readme.includes(begin) && readme.includes(end));
    await writeFile(
      readmePath,
      readme.slice(0, readme.indexOf(begin)) +
        generated.readme +
        readme.slice(readme.indexOf(end) + end.length),
    );
  } else await verifyShowcases();
  console.log('Verified canonical showcase JSON, SVG, README and launch links.');
}
