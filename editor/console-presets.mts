import {
  at,
  round,
  createPart,
  normalizeDesign,
  groupForPart,
  groupActionButtons,
  PART_TYPES,
} from '../model.mjs';
import { setPanelPattern } from '../edit-model.mjs';
import type { ButtonLegend, Component, Design, PanelPattern } from '../model.mjs';
import { applyButtonProfile, createCompactAuxiliary } from '../hardware/button-profiles.mjs';
import { diagonalBands } from './panel-pattern-presets.mjs';
import {
  GROUP_LAYOUTS,
  groupLayoutSlots,
  supportsGroupLayout,
  layoutDefaultSpacing,
  applyGroupLayout,
} from '../layout-model.mjs';

const horiManual = 'https://hori.jp/manual/xsx/ab11/';
const psManual = 'https://hori.jp/manual/p5/spf-013/';
const switchManual = 'https://hori.jp/image/2023/02/jpnsw-149_manual_230214.pdf';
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
  players: 1 | 2,
): Design {
  if (actions.length !== actionSlots.length) throw Error('Invalid console action count.');
  const parts: Component[] = [];
  const groups: Design['groups'] = [];
  const round = (n: number) => Math.round(n * 10000) / 10000;
  for (const player of Array.from({ length: players }, (_, i) => i + 1)) {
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
        const action = at(actions, i);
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
    title: players === 2 ? title : title.replace('two player', 'one player'),
    panel: {
      width: 17.5 * players,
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
export function xboxTwoPlayer(players: 1 | 2 = 2): Design {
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
    players,
  );
}

// HORI SPF-013 English manual, page 4; generic digital touchpad click only.
export function ps5TwoPlayer(players: 1 | 2 = 2): Design {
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
    players,
  );
}

// HORI NSW-149 manual, page 2, extended with the documented Switch 2
// Pro Controller's additional digital controls. GL/GR are remappable.
export function switchTwoPlayer(players: 1 | 2 = 2): Design {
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
    players,
  );
}

export type ConsoleId = 'xbox' | 'ps5' | 'switch2';
export const CONSOLES = [
  {
    id: 'xbox',
    label: 'Xbox Series X|S style',
    source: horiManual,
    notes: 'X/Y/RB/LB above A/B/RT/LT; View, Menu/Start, Guide, Share, LS and RS.',
  },
  {
    id: 'ps5',
    label: 'PlayStation 5 style',
    source: psManual,
    notes:
      'Square/Triangle/R1/L1 above Cross/Circle/R2/L2; Create, Options, PS, L3/R3, mute and digital touchpad click.',
  },
  {
    id: 'switch2',
    label: 'Nintendo Switch 2 style',
    source: switchManual,
    notes:
      'Y/X/R/L above B/A/ZR/ZL; Plus, Minus, Home, Capture, stick clicks, C and remappable GL/GR.',
  },
] as const;
export interface ConsoleOptions {
  platform: ConsoleId;
  players: 1 | 2;
  arrangement: string;
  legends: boolean;
  colors: boolean;
  artwork: boolean;
}
export const CONSOLE_ARRANGEMENTS = Object.entries(GROUP_LAYOUTS)
  .filter(([id]) => supportsGroupLayout(id, 8))
  .map(([id, preset]) => ({ id, label: preset.label }));
function baseDesign(platform: ConsoleId, players: 1 | 2): Design {
  switch (platform) {
    case 'xbox':
      return xboxTwoPlayer(players);
    case 'ps5':
      return ps5TwoPlayer(players);
    case 'switch2':
      return switchTwoPlayer(players);
    default:
      throw Error('Unknown console preset.');
  }
}
function arrange(design: Design, groupId: string, preset: string): Design {
  const buttons = groupActionButtons(design, groupId);
  if (buttons.length !== 8)
    throw Error('Console action mappings require exactly eight action buttons.');
  const spacing = layoutDefaultSpacing(preset, Math.max(...buttons.map((p) => p.diameter)));
  return applyGroupLayout(design, groupId, preset, ...spacing);
}
export function createConsoleStarter(options: ConsoleOptions): Design {
  if (options.players !== 1 && options.players !== 2) throw Error('Choose one or two players.');
  let design = baseDesign(options.platform, options.players);
  if (options.arrangement !== 'showcase')
    for (const group of design.groups) design = arrange(design, group.id, options.arrangement);
  const { panelPattern, ...plain } = design;
  const parts = design.parts.map((p) => {
    const group = groupForPart(design, p.id);
    if (!group) throw Error('Console station group is missing.');
    const next = { ...p };
    if (!options.legends) {
      const kind =
        p.kind === 'button' ? 'Action' : p.kind === 'auxiliary' ? 'Auxiliary' : 'Joystick';
      const index =
        design.parts
          .filter((c) => c.kind === p.kind && group.members.includes(c.id))
          .findIndex((c) => c.id === p.id) + 1;
      next.label = group.label + ': ' + kind + (p.kind === 'stick' ? '' : ' ' + index);
      delete next.legend;
    }
    if (!options.colors) next.color = PART_TYPES[p.kind].color;
    return next;
  });
  return normalizeDesign({
    ...plain,
    version: options.artwork ? 7 : 1,
    parts,
    ...(options.artwork && panelPattern ? { panelPattern } : {}),
  });
}
export function consoleActionRoles(platform: ConsoleId): Component[] {
  return baseDesign(platform, 1).parts.filter((p) => p.kind === 'button');
}
export interface GroupConsoleOptions {
  platform: ConsoleId;
  arrangement: string;
  legends: boolean;
  colors: boolean;
}
// Deliberately preserve user labels, IDs, measured hardware and auxiliary
// assignments. Slot order is the same immutable part order as group layouts.
export function applyConsoleGroup(
  source: Design,
  groupId: string,
  options: GroupConsoleOptions,
): Design {
  const buttons = groupActionButtons(source, groupId);
  if (buttons.length !== 8) throw Error('Choose a group with exactly eight action buttons.');
  const roles = consoleActionRoles(options.platform);
  const placed =
    options.arrangement === 'current' ? source : arrange(source, groupId, options.arrangement);
  const assignments = new Map(buttons.map((button, i) => [button.id, at(roles, i)]));
  return normalizeDesign({
    ...placed,
    parts: placed.parts.map((p) => {
      const role = assignments.get(p.id);
      if (!role) return p;
      return {
        ...p,
        ...(options.legends && role.legend ? { legend: role.legend } : {}),
        ...(options.colors ? { color: role.color } : {}),
      };
    }),
  });
}

export interface LeverlessOptions {
  players: 1 | 2;
  count: 6 | 8;
  arrangement: string;
}
export const LEVERLESS_SOURCE = 'https://www.hitboxarcade.com/blogs/hit-box/hit-box-info-page';

export function leverlessArrangements(count: number) {
  return Object.entries(GROUP_LAYOUTS)
    .filter(([id, preset]) => supportsGroupLayout(id, count) && !preset.previewRoles)
    .map(([id, preset]) => ({ id, label: preset.label }));
}

// Original editable station proportions. Only the directional convention and
// small/large button sizes are inspired by the linked all-button controller;
// the positions and panel dimensions are not transcribed from that product.
export function createLeverlessStarter({ players, count, arrangement }: LeverlessOptions): Design {
  if ((players !== 1 && players !== 2) || (count !== 6 && count !== 8))
    throw Error('Choose one or two players and six or eight action buttons.');
  if (arrangement !== 'compact' && !leverlessArrangements(count).some((p) => p.id === arrangement))
    throw Error('Choose an arrangement supporting the selected action count.');
  const parts: Component[] = [],
    groups: Design['groups'] = [];
  const slots = groupLayoutSlots('curved', count, 1.4, 1.5);
  const meanX = slots.reduce((n, p) => n + p[0], 0) / count;
  const meanY = slots.reduce((n, p) => n + p[1], 0) / count;
  for (let player = 1; player <= players; player++) {
    const prefix = 'p' + player,
      name = 'Player ' + player,
      offset = (player - 1) * 16;
    const label = (role: string) => 'P' + player + ': ' + role;
    const compact = (id: string, x: number, y: number, caption: string): Component => ({
      ...createCompactAuxiliary(prefix + '-' + id, round(offset + x), round(y)),
      kind: 'button',
      label: label(caption),
    });
    const directions = [
      ...(
        [
          ['left', 'Left', 2.75, 4.4],
          ['down', 'Down', 4.15, 4.15],
          ['right', 'Right', 5.55, 4.4],
        ] as const
      ).map(([id, caption, x, y]) => ({
        ...compact(id, x, y, caption),
        color: '#17191c',
        legend: icon(id),
      })),
      {
        ...createPart('button', prefix + '-up', offset + 6.35, 6.05, label('Up / Jump')),
        color: '#bd252b',
        legend: icon('up'),
      },
    ];
    const actions = slots.map(([x, y], i) => ({
      ...compact('action-' + (i + 1), 11 + x - meanX, 4.6 + y - meanY, 'Action ' + (i + 1)),
      color: i < count / 2 ? '#17191c' : '#bd252b',
      legend: text(String(i + 1)),
    }));
    const auxiliaries = [
      {
        ...createCompactAuxiliary(prefix + '-menu', offset + 6, 1.25),
        label: label('Menu / Start'),
        legend: icon('menu'),
      },
      {
        ...createCompactAuxiliary(prefix + '-select', offset + 8, 1.25),
        label: label('Select'),
        legend: icon('select'),
      },
    ];
    parts.push(...directions, ...actions, ...auxiliaries);
    groups.push(
      {
        id: prefix + '-directions',
        label: name + ' directions',
        members: directions.map((p) => p.id),
      },
      { id: prefix + '-actions', label: name + ' actions', members: actions.map((p) => p.id) },
    );
  }
  let design = normalizeDesign({
    version: 1,
    title:
      'Leverless - ' + count + ' action buttons - ' + (players === 1 ? 'one player' : 'two player'),
    panel: {
      width: 16 * players,
      depth: 9,
      thickness: 0.75,
      radius: 0.25,
      color: '#71605b',
      trim: '#17191c',
    },
    parts,
    groups,
  });
  for (let player = 1; player <= players; player++) {
    design = applyButtonProfile(design, 'p' + player + '-up', 'seimitsu-ps-14-gn');
    if (arrangement !== 'compact') {
      const groupId = 'p' + player + '-actions';
      const buttons = groupActionButtons(design, groupId);
      const spacing = layoutDefaultSpacing(
        arrangement,
        Math.max(...buttons.map((p) => p.diameter)),
      );
      design = applyGroupLayout(design, groupId, arrangement, ...spacing);
    }
  }
  return design;
}
