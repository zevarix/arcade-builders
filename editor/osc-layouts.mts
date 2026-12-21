import { at, clamp, groupActionButtons, normalizeDesign, round } from '../model.mjs';
import type { ButtonLegend, Component, Design } from '../model.mjs';
import {
  OSC_BOARD_ALIGNMENTS,
  boardAlignmentWarnings,
  type OscControlPoint,
} from '../hardware/osc-boards.mjs';

export function boardReferenceStatus(design: Design): string | undefined {
  const ref = design.boardReference;
  if (!ref) return undefined;
  const board = OSC_BOARD_ALIGNMENTS.find((b) => b.id === ref.id);
  if (!board) return 'Unknown board reference (' + ref.id + '); saved geometry unchanged.';
  return (
    boardAlignmentWarnings(design)[0] ??
    board.name +
      ' (' +
      ref.revision +
      '): all ' +
      board.controls.length +
      ' fixed-PCB switch centers match published CAD.'
  );
}

export type OscControlRole = 'direction' | 'action' | 'auxiliary';

export interface OscBoardControl {
  id: string;
  role: OscControlRole;
  label: string;
  legend: ButtonLegend;
  xMm: number;
  yMm: number;
  diameterMm: number;
  holeMm: number;
  rotationDeg: number;
}

export interface OscBoard {
  id: string;
  name: string;
  revision: string;
  widthMm: number;
  depthMm: number;
  radiusMm: number;
  sourceUrl: string;
  upstreamUrl?: string;
  licenseNote: string;
  notes: string;
  controls: readonly OscBoardControl[];
}

const OSC =
  'https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/';
const JFEDOR =
  'https://github.com/jfedor2/flatbox/tree/c940638f17e41e4c450fd5f375bf3487612c18f3/hardware-rev5';

const DIRECTIONS = new Set(['left', 'down', 'right', 'up', 'option']);
const ACTIONS = new Set(['p1', 'p2', 'p3', 'p4', 'k1', 'k2', 'k3', 'k4']);
const ICONS: Readonly<Record<string, string>> = {
  left: 'left',
  down: 'down',
  right: 'right',
  up: 'up',
  start: 'play',
  select: 'select',
  home: 'home',
  capture: 'capture',
};

function legendFor(boardId: string, id: string): ButtonLegend {
  if (id === 'option')
    return boardId === 'open-core0-mixup'
      ? { kind: 'icon', id: 'up', ink: 'auto' }
      : { kind: 'text', text: 'OPT', ink: 'auto' };
  const icon = ICONS[id];
  if (icon) return { kind: 'icon', id: icon, ink: 'auto' };
  if (boardId === 'flatbox-rev5' && ACTIONS.has(id))
    return { kind: 'text', text: id.slice(1) + id.charAt(0).toUpperCase(), ink: 'auto' };
  return { kind: 'text', text: id.toUpperCase(), ink: 'auto' };
}

function enrichControl(boardId: string, point: OscControlPoint): OscBoardControl {
  const [id, xMm, yMm, rawLabel] = point;
  const label = rawLabel ?? id.toUpperCase();
  const role: OscControlRole = DIRECTIONS.has(id)
    ? 'direction'
    : ACTIONS.has(id)
      ? 'action'
      : 'auxiliary';
  let diameterMm = 24;
  let holeMm = 24;
  let rotationDeg = 0;
  if (role === 'auxiliary') {
    diameterMm = 6.5;
    holeMm = boardId === 'open-core0-mixup' && id !== 'start' ? 5 : 4.5;
    rotationDeg = id === 'fn' || id === 'fn2' ? 270 : 90;
  } else if (id === 'up' && (boardId === 'flatbox-rev5' || boardId === 'open-core0-v2')) {
    diameterMm = holeMm = 30;
  } else if (id === 'option') {
    if (boardId === 'open-core0-mixup') {
      diameterMm = holeMm = 30;
    } else {
      diameterMm = 24;
      holeMm = 14;
    }
  } else if (
    (boardId === 'open-core0-wasd-v2' && (role === 'direction' || role === 'action')) ||
    (boardId === 'open-core0-mixup' && role === 'direction')
  ) {
    diameterMm = 17.5;
    holeMm = 14;
    rotationDeg = role === 'direction' ? -20 : 20;
  }
  return {
    id,
    role,
    label,
    legend: legendFor(boardId, id),
    xMm,
    yMm,
    diameterMm,
    holeMm,
    rotationDeg,
  };
}

interface BoardMeta {
  revision: string;
  radiusMm: number;
  sourceUrl: string;
  upstreamUrl?: string;
  licenseNote: string;
  notes: string;
}

const BOARD_META: Readonly<Record<string, BoardMeta>> = {
  'flatbox-rev5': {
    revision: 'v2.0 99a8e6f',
    radiusMm: 5,
    sourceUrl: OSC + 'Flatbox%20Rev%205%20RGB',
    upstreamUrl: JFEDOR,
    licenseNote:
      'Upstream Jfedor Rev 5 PCB is CC BY-SA 4.0; OSC RGB/Passthrough READMEs declare CC BY 4.0 (ShareAlike discrepancy unresolved; caps MIT).',
    notes:
      'RGB v2.0 and Passthrough share identical PCB centers (0.0000 mm delta): 12 Choc switches (24 mm-scaled Vewlix 0.805x) + 6 aux tact switches (10 mm pitch). Passthrough adds an optional +1.5 mm larger-holes plate.',
  },
  'open-core0-v2': {
    revision: 'v2.0 99a8e6f',
    radiusMm: 10,
    sourceUrl: OSC + 'Open_Core0',
    licenseNote: 'CC BY 4.0 © 2023 TheTrain (vendor README also credits n-i-x).',
    notes:
      '12 Choc switches (24 mm-scaled Sega P2 0.788x) + 8 aux tact switches. Upstream Top insert STL has a P2 cutout merge anomaly; K1-K4 have stacked 4.9+5.0 mm vias.',
  },
  'open-core0-wasd-v2': {
    revision: 'v2.0 99a8e6f',
    radiusMm: 10,
    sourceUrl: OSC + 'Open_Core0%20WASD',
    licenseNote: 'CC BY 4.0 © 2023 TheTrain.',
    notes:
      '13 Choc switches (WASD -20 deg, 8x 1U actions +20 deg, 2U Option thumb) + 7 aux tact switches. Circular planning openings represent switch centers, not rectangular top-plexi cluster windows (58.56x47.20 mm & 82.91x59.86 mm).',
  },
  'open-core0-mixup': {
    revision: 'v1.0 99a8e6f',
    radiusMm: 10,
    sourceUrl: OSC + 'Open_Core0%20MIXUP',
    licenseNote:
      'CC BY 4.0 © 2025 TheTrain (commercial listings must disclose open-source origin, repo link, copyright, and author X link).',
    notes:
      '13 Choc switches (WASD -20 deg centers for rectangular window + 30 mm Option/Up + 8x 24 mm Open_Core0 actions) + 7 aux tact switches (SW1 4.5 mm, SW2-6/9 5.0 mm). Upstream Top Plexi DXF is X-mirrored.',
  },
};

export const OSC_BOARDS: readonly OscBoard[] = Object.freeze(
  OSC_BOARD_ALIGNMENTS.map((a) => {
    const meta = BOARD_META[a.id];
    if (!meta) throw Error('Missing OSC board metadata for ' + a.id);
    return {
      id: a.id,
      name: a.name,
      widthMm: a.widthMm,
      depthMm: a.depthMm,
      ...meta,
      controls: a.controls.map((c) => enrichControl(a.id, c)),
    };
  }),
);

export function getOscBoard(boardId: string): OscBoard | undefined {
  return OSC_BOARDS.find((b) => b.id === boardId);
}

const mm = (value: number): number => round(value / 25.4);

function controlColor(c: OscBoardControl): string {
  if (c.role === 'auxiliary') return '#74777d';
  if (c.role === 'direction') return c.id === 'up' || c.id === 'option' ? '#bd252b' : '#f2f0e9';
  return c.id.startsWith('p') ? '#17191c' : '#bd252b';
}

export function createOscStarter(boardId: string): Design {
  const board = getOscBoard(boardId);
  if (!board) throw Error('Unknown OpenStickCommunity board.');
  const parts: Component[] = board.controls.map((c) => ({
    id: c.id,
    kind: c.role === 'auxiliary' ? 'auxiliary' : 'button',
    label: c.label,
    x: mm(c.xMm),
    y: mm(c.yMm),
    diameter: mm(c.diameterMm),
    hole: mm(c.holeMm),
    color: controlColor(c),
    rim: '#17191c',
    legend: c.legend,
  }));
  const members = (role: OscBoardControl['role']) =>
    board.controls.filter((c) => c.role === role).map((c) => c.id);
  return normalizeDesign({
    version: 12,
    title: board.name,
    boardReference: { id: board.id, revision: board.revision },
    panel: {
      width: mm(board.widthMm),
      depth: mm(board.depthMm),
      thickness: 0.125,
      radius: mm(board.radiusMm),
      color: '#20262e',
      trim: '#17191c',
    },
    parts,
    groups: [
      { id: 'osc-directions', label: 'Directions', members: members('direction') },
      { id: 'osc-actions', label: 'Actions', members: members('action') },
      { id: 'osc-auxiliary', label: 'Auxiliary', members: members('auxiliary') },
    ],
  });
}

// Applies the qualified 8-button action cluster relative offsets to any existing
// 8-button group without modifying other groups, labels, colors or hardware.
export function applyOscActionGroup(source: Design, groupId: string, boardId: string): Design {
  const board = getOscBoard(boardId);
  if (!board) throw Error('Unknown OpenStickCommunity board.');
  const design = normalizeDesign(source);
  const buttons = groupActionButtons(design, groupId);
  const actions = board.controls.filter((c) => c.role === 'action');
  if (buttons.length !== 8 || actions.length !== 8)
    throw Error('OpenStickCommunity action clusters require exactly eight action buttons.');
  const origin = at(actions, 0);
  const placed = buttons.map((p, i) => {
    const c = at(actions, i);
    return { ...p, x: round((c.xMm - origin.xMm) / 25.4), y: round((c.yMm - origin.yMm) / 25.4) };
  });
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = at(placed, i),
        b = at(placed, j);
      if (Math.hypot(a.x - b.x, a.y - b.y) < (a.diameter + b.diameter) / 2 - 1e-7)
        throw Error('Buttons would overlap. Use smaller button diameters for this cluster.');
    }
  const panel = design.panel;
  const translate = (key: 'x' | 'y', size: number): number => {
    const min = Math.max(...placed.map((p) => p.diameter / 2 - p[key]));
    const max = Math.min(...placed.map((p) => size - p.diameter / 2 - p[key]));
    const low = Math.ceil((min - 1e-9) * 10000) / 10000,
      high = Math.floor((max + 1e-9) * 10000) / 10000;
    if (low > high) throw Error('This action cluster does not fit the panel.');
    const center = buttons.reduce((sum, p) => sum + p[key], 0) / buttons.length;
    const relative = placed.reduce((sum, p) => sum + p[key], 0) / placed.length;
    return clamp(round(center - relative), low, high);
  };
  const dx = translate('x', panel.width),
    dy = translate('y', panel.depth);
  const mapped = new Map(
    placed.map((p) => [p.id, { ...p, x: round(p.x + dx), y: round(p.y + dy) }]),
  );
  for (const p of mapped.values()) {
    const qx = Math.abs(p.x - panel.width / 2) - (panel.width / 2 - panel.radius);
    const qy = Math.abs(p.y - panel.depth / 2) - (panel.depth / 2 - panel.radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - panel.radius;
    if (distance + p.diameter / 2 > 1e-7)
      throw Error('This action cluster does not fit the rounded panel corners.');
  }
  return normalizeDesign({ ...design, parts: design.parts.map((p) => mapped.get(p.id) ?? p) });
}
