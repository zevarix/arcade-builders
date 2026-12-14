import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import {
  createGroup,
  createPart,
  defaultDesign,
  inspectDesign,
  normalizeDesign,
  setPanelPattern,
} from '../.build/editor/model.mjs';
import { svgDocument } from '../.build/editor/svg-model.mjs';
import type { ButtonLegend, Component, Design, PanelPattern } from '../.build/editor/model.mjs';
import {
  applyButtonProfile,
  createCompactAuxiliary,
} from '../.build/editor/hardware/button-profiles.mjs';
import { diagonalBands } from '../.build/editor/editor/panel-pattern-presets.mjs';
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
const text = (value: string): ButtonLegend => ({ kind: 'text', text: value, ink: 'auto' });
const icon = (id: string): ButtonLegend => ({ kind: 'icon', id, ink: 'auto' });

type ActionSpec = readonly [id: string, label: string, color: string, legend: ButtonLegend];
type AuxiliarySpec = readonly [id: string, label: string, legend: ButtonLegend, large?: true];
const actionSlots = [
  [9.9764, 6.7658],
  [11.2756, 6.2146],
  [12.6929, 6.2146],
  [14.1102, 6.2146],
  [9.7008, 8.2618],
  [11, 7.75],
  [12.4173, 7.75],
  [13.8347, 7.75],
] as const;
const labeled = (name: string, color = '#17191c'): ActionSpec => [
  name.toLowerCase(),
  name,
  color,
  text(name),
];
const symbol = (name: string, color: string): ActionSpec => [
  name.toLowerCase(),
  name,
  color,
  icon(name.toLowerCase()),
];

// Original measured station, adapted from the owner-authorized shared layout.
// Logical assignments are independent of physical arcade geometry.
function twoPlayer(
  title: string,
  actions: readonly ActionSpec[],
  auxiliaries: (player: number) => readonly AuxiliarySpec[],
  pattern: PanelPattern,
): Design {
  assert.equal(actions.length, actionSlots.length);
  const parts: Component[] = [];
  const groups: Design['groups'] = [];
  const round = (n: number) => Math.round(n * 10000) / 10000;
  for (const player of [1, 2]) {
    const offset = (player - 1) * 17.5;
    const prefix = 'p' + player;
    const station = [
      createPart(
        'stick',
        prefix + '-stick',
        round(3.7352 + offset),
        6.9646,
        'P' + player + ': Directional joystick',
      ),
      ...actionSlots.map(([x, y], i) => {
        const action = actions[i];
        assert.ok(action);
        const [id, name, color, legend] = action;
        return {
          ...createPart(
            'button',
            prefix + '-' + id,
            round(x + offset),
            y,
            'P' + player + ': ' + name,
          ),
          color,
          legend,
        };
      }),
    ];
    const auxiliary = auxiliaries(player);
    const start = 4.25 - (auxiliary.length - 6) * 0.8;
    auxiliary.forEach(([id, label, legend, large], i) => {
      const x = round(start + 1.6 * i + offset);
      const partId = prefix + '-' + id;
      const base = large
        ? createPart('auxiliary', partId, x, 1.65)
        : createCompactAuxiliary(partId, x, 1.65);
      station.push({
        ...base,
        label: 'P' + player + ': ' + label,
        color: large ? '#f2f0e9' : '#17191c',
        legend,
      });
    });
    parts.push(...station);
    groups.push({ id: prefix, label: 'Player ' + player, members: station.map((p) => p.id) });
  }
  let design = normalizeDesign({
    version: 1,
    title,
    panel: {
      width: 35,
      depth: 11,
      thickness: 0.75,
      radius: 0.25,
      color: '#71605b',
      trim: '#17191c',
    },
    parts,
    groups,
  });
  for (const part of design.parts)
    if (part.kind === 'button' || (part.kind === 'auxiliary' && !part.hardwareProfileId))
      design = applyButtonProfile(design, part.id, 'il-a0211');
  return setPanelPattern(design, pattern);
}

// HORI AB11-001 front-view logical convention, not its mechanical geometry.
export function xboxTwoPlayer(): Design {
  return twoPlayer(
    'Xbox Series X|S style - two player',
    [
      labeled('X', '#287cc6'),
      labeled('Y', '#f6c744'),
      labeled('RB'),
      labeled('LB'),
      labeled('A', '#38a66b'),
      labeled('B', '#bd252b'),
      labeled('RT', '#74777d'),
      labeled('LT', '#74777d'),
    ],
    (player) => [
      ['ls', 'Left stick click', text('LS')],
      ['rs', 'Right stick click', text('RS')],
      ['view', 'View', icon('view')],
      ['guide', 'Guide', icon('guide')],
      ['share', 'Share', icon('share')],
      ['menu', 'Menu / Start', icon(player === 1 ? 'player-one' : 'player-two'), true],
    ],
    diagonalBands(),
  );
}

// HORI SPF-013 English manual, page 4; generic digital touchpad click only.
export function ps5TwoPlayer(): Design {
  const pale = '#f2f0e9';
  return twoPlayer(
    'PlayStation 5 style - two player',
    [
      symbol('Square', pale),
      symbol('Triangle', pale),
      labeled('R1'),
      labeled('L1'),
      symbol('Cross', pale),
      symbol('Circle', pale),
      labeled('R2', '#303d51'),
      labeled('L2', '#303d51'),
    ],
    () => [
      ['l3', 'Left stick click', text('L3')],
      ['r3', 'Right stick click', text('R3')],
      ['create', 'Create', icon('create')],
      ['ps', 'PS', text('PS')],
      ['touchpad', 'Touchpad click', icon('touchpad')],
      ['mute', 'Mute', icon('mute')],
      ['options', 'Options', icon('menu'), true],
    ],
    {
      ...diagonalBands(),
      background: '#e4eaf5',
      bands: [
        { color: '#1c3159', width: 1.8, gap: 1.3, opacity: 0.82 },
        { color: '#2d5da8', width: 3.1, gap: 0.9, opacity: 0.86 },
        { color: '#79bcfa', width: 1.1, gap: 12.4, opacity: 0.7 },
      ],
    },
  );
}

// HORI NSW-149 manual, page 2, extended with the documented Switch 2
// Pro Controller's additional digital controls. GL/GR are remappable.
export function switchTwoPlayer(): Design {
  const dark = '#303840';
  return twoPlayer(
    'Nintendo Switch 2 style - two player',
    [
      labeled('Y', dark),
      labeled('X', dark),
      labeled('R'),
      labeled('L'),
      labeled('B', dark),
      labeled('A', dark),
      labeled('ZR', '#303d51'),
      labeled('ZL', '#303d51'),
    ],
    () => [
      ['ls', 'Left stick click', text('LS')],
      ['rs', 'Right stick click', text('RS')],
      ['minus', 'Minus', icon('minus')],
      ['capture', 'Capture', icon('capture')],
      ['home', 'Home', icon('home')],
      ['c', 'C / GameChat', text('C')],
      ['gl', 'GL (remappable)', text('GL')],
      ['gr', 'GR (remappable)', text('GR')],
      ['plus', 'Plus', icon('plus'), true],
    ],
    {
      ...diagonalBands(),
      background: '#20262e',
      bands: [
        { color: '#00b8d5', width: 2.2, gap: 1.1, opacity: 0.88 },
        { color: '#fa535c', width: 3.1, gap: 0.9, opacity: 0.9 },
        { color: '#c8d1d9', width: 0.8, gap: 12.5, opacity: 0.65 },
      ],
    },
  );
}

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
    title: 'Classic six-button fight stick',
    description:
      '18 × 12 in · 9 controls · a single joystick, grouped action buttons and two auxiliary controls.',
    design: normalizeDesign(
      createGroup(defaultDesign(), 'action-buttons', 'Action buttons', [
        'b1',
        'b2',
        'b3',
        'b4',
        'b5',
        'b6',
      ]),
    ),
  },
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
    const token = await encodeShare(design);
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
      '<!doctype html><html lang="en" data-theme="dark" data-palette="gaming/consoles/nintendo/nessy"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Example designs | Arcade Builders</title><meta name="description" content="Editable measured arcade controller examples."><link rel="canonical" href="https://arcade.builders/examples/"><link rel="icon" href="../brand/web/favicon.png" type="image/png"><link rel="stylesheet" href="../vendor/themes.css"><link rel="stylesheet" href="../styles.css"><script>(()=>{try{const p=JSON.parse(localStorage.getItem("arcade-planner/appearance-v1")||"null");if(p?.mode==="light"||p?.mode==="dark"){document.documentElement.dataset.theme=p.mode;return;}}catch{}document.documentElement.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";})();</script><style>main{max-width:1000px}article{margin:24px 0;padding:20px;background:var(--card);border:1px solid var(--line);border-radius:8px}article img{display:block;width:100%;height:auto;margin:16px 0}article[data-example="fight-stick"] img{max-width:600px}article p{color:var(--ink-2)}article a{color:var(--ink)}h2{margin-top:0}</style></head><body><main><a href="../">← Controller studio</a><h1>Example designs</h1><p>Open a complete editable design to explore its geometry, colors and artwork. Your current workspace changes only when you confirm the import.</p>' +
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
