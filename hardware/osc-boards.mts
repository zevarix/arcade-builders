import type { ButtonLegend, Design } from '../model.mjs';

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

const leg = (s: string): ButtonLegend =>
  s.startsWith('@')
    ? { kind: 'icon', id: s.slice(1), ink: 'auto' }
    : { kind: 'text', text: s, ink: 'auto' };

const ctrl = (
  id: string,
  role: OscControlRole,
  label: string,
  legend: string,
  xMm: number,
  yMm: number,
  diameterMm = 24,
  holeMm = diameterMm,
  rotationDeg = 0,
): OscBoardControl => ({
  id,
  role,
  label,
  legend: leg(legend),
  xMm,
  yMm,
  diameterMm,
  holeMm,
  rotationDeg,
});

const dir = (
  id: string,
  label: string,
  legend: string,
  x: number,
  y: number,
  dia = 24,
  hole = dia,
  rot = 0,
) => ctrl(id, 'direction', label, legend, x, y, dia, hole, rot);

const act = (
  id: string,
  x: number,
  y: number,
  dia = 24,
  hole = dia,
  rot = 0,
  label = id.toUpperCase(),
  legend = label,
) => ctrl(id, 'action', label, legend, x, y, dia, hole, rot);

const aux = (
  id: string,
  label: string,
  legend: string,
  x: number,
  y: number,
  hole = 4.5,
  rot = 90,
) => ctrl(id, 'auxiliary', label, legend, x, y, 6.5, hole, rot);

const CORE0_ACTIONS: readonly OscBoardControl[] = [
  act('p1', 127.0902, 44.1),
  act('p2', 151.2903, 28.2001),
  act('p3', 179.69, 28.2001),
  act('p4', 207.5901, 35.4),
  act('k1', 127.2403, 74.7502),
  act('k2', 151.2903, 58.9999),
  act('k3', 179.5902, 58.8),
  act('k4', 207.79, 66.0999),
];

const core0Aux = (hole: number, extra: readonly OscBoardControl[]): readonly OscBoardControl[] => [
  aux('start', 'Start', '@play', 21, 12, 4.5),
  aux('select', 'Select', '@select', 30.9999, 12, hole),
  aux('home', 'Home', '@home', 40.9999, 12, hole),
  aux('capture', 'Capture', '@capture', 50.9999, 12, hole),
  aux('l3', 'L3', 'L3', 60.9999, 12, hole),
  aux('r3', 'R3', 'R3', 70.9999, 12, hole),
  ...extra,
];

export const OSC_BOARDS: readonly OscBoard[] = Object.freeze([
  {
    id: 'flatbox-rev5',
    name: 'Flatbox Rev 5 (RGB v2.0 / Passthrough)',
    revision: 'v2.0 99a8e6f',
    widthMm: 210,
    depthMm: 120,
    radiusMm: 5,
    sourceUrl: OSC + 'Flatbox%20Rev%205%20RGB',
    upstreamUrl: JFEDOR,
    licenseNote:
      'Upstream Jfedor Rev 5 PCB is CC BY-SA 4.0; OSC RGB/Passthrough READMEs declare CC BY 4.0 (ShareAlike discrepancy unresolved; caps MIT).',
    notes:
      'RGB v2.0 and Passthrough share identical PCB centers (0.0000 mm delta): 12 Choc switches (24 mm-scaled Vewlix 0.805x) + 6 aux tact switches (10 mm pitch). Passthrough adds an optional +1.5 mm larger-holes plate.',
    controls: [
      dir('left', 'Left', '@left', 18.225, 35.05),
      dir('down', 'Down', '@down', 47.3199, 35.1699),
      dir('right', 'Right', '@right', 73.9198, 46.5198),
      dir('up', 'Up / Jump', '@up', 91.4199, 99.6198, 30),
      act('p1', 108.8598, 35.1099, 24, 24, 0, '1P (P1)', '1P'),
      act('p2', 135.4198, 23.5798, 24, 24, 0, '2P (P2)', '2P'),
      act('p3', 164.3896, 23.4599, 24, 24, 0, '3P (P3)', '3P'),
      act('p4', 193.3595, 23.7, 24, 24, 0, '4P (P4)', '4P'),
      act('k1', 103.2497, 66.15, 24, 24, 0, '1K (K1)', '1K'),
      act('k2', 129.8598, 55.0398, 24, 24, 0, '2K (K2)', '2K'),
      act('k3', 158.7096, 55.0398, 24, 24, 0, '3K (K3)', '3K'),
      act('k4', 187.9196, 55.0398, 24, 24, 0, '4K (K4)', '4K'),
      aux('start', 'Start', '@play', 17.8, 9.75),
      aux('select', 'Select', '@select', 27.7999, 9.75),
      aux('home', 'Home', '@home', 37.7999, 9.75),
      aux('capture', 'Capture', '@capture', 50.7999, 9.75),
      aux('l3', 'L3', 'L3', 60.7999, 9.75),
      aux('r3', 'R3', 'R3', 70.7999, 9.75),
    ],
  },
  {
    id: 'open-core0-v2',
    name: 'Open_Core0 v2.0',
    revision: 'v2.0 99a8e6f',
    widthMm: 250,
    depthMm: 131,
    radiusMm: 10,
    sourceUrl: OSC + 'Open_Core0',
    licenseNote: 'CC BY 4.0 © 2023 TheTrain (vendor README also credits n-i-x).',
    notes:
      '12 Choc switches (24 mm-scaled Sega P2 0.788x) + 8 aux tact switches. Upstream Top insert STL has a P2 cutout merge anomaly; K1-K4 have stacked 4.9+5.0 mm vias.',
    controls: [
      dir('left', 'Left', '@left', 42.2095, 43.6631),
      dir('down', 'Down', '@down', 71.3105, 43.77),
      dir('right', 'Right', '@right', 97.9104, 55.1271),
      dir('up', 'Up / Jump', '@up', 115.4105, 108.223, 30),
      ...CORE0_ACTIONS,
      ...core0Aux(4.5, [
        aux('fn', 'Fn', 'FN', 135.9997, 12, 4.5, 270),
        aux('fn2', 'Fn 2', 'FN2', 145.9997, 12, 4.5, 270),
      ]),
    ],
  },
  {
    id: 'open-core0-wasd-v2',
    name: 'Open_Core0 WASD v2.0',
    revision: 'v2.0 99a8e6f',
    widthMm: 250,
    depthMm: 131,
    radiusMm: 10,
    sourceUrl: OSC + 'Open_Core0%20WASD',
    licenseNote: 'CC BY 4.0 © 2023 TheTrain.',
    notes:
      '13 Choc switches (WASD -20 deg, 8x 1U actions +20 deg, 2U Option thumb) + 7 aux tact switches. Circular planning openings represent switch centers, not rectangular top-plexi cluster windows (58.56x47.20 mm & 82.91x59.86 mm).',
    controls: [
      dir('left', 'Left', '@left', 58.5912, 55.1797, 17.5, 14, -20),
      dir('down', 'Down', '@down', 75.5912, 61.3796, 17.5, 14, -20),
      dir('up', 'Up', '@up', 81.6912, 44.4797, 17.5, 14, -20),
      dir('right', 'Right', '@right', 92.5911, 67.5797, 17.5, 14, -20),
      dir('option', 'Option (2U)', 'OPT', 124.762, 97.488, 24, 14),
      act('p1', 151.162, 50.7423, 17.5, 14, 20),
      act('p2', 167.162, 41.2422, 17.5, 14, 20),
      act('p3', 184.262, 35.0423, 17.5, 14, 20),
      act('p4', 202.7618, 32.4424, 17.5, 14, 20),
      act('k1', 157.3619, 67.6422, 17.5, 14, 20),
      act('k2', 173.3619, 58.1421, 17.5, 14, 20),
      act('k3', 190.4619, 51.9422, 17.5, 14, 20),
      act('k4', 208.9617, 49.3425, 17.5, 14, 20),
      ...core0Aux(4.5, [aux('fn', 'Fn', 'FN', 139.9997, 12, 4.5, 270)]),
    ],
  },
  {
    id: 'open-core0-mixup',
    name: 'Open_Core0 MIXUP',
    revision: 'v1.0 99a8e6f',
    widthMm: 250,
    depthMm: 131,
    radiusMm: 10,
    sourceUrl: OSC + 'Open_Core0%20MIXUP',
    licenseNote:
      'CC BY 4.0 © 2025 TheTrain (commercial listings must disclose open-source origin, repo link, copyright, and author X link).',
    notes:
      '13 Choc switches (WASD -20 deg centers for rectangular window + 30 mm Option/Up + 8x 24 mm Open_Core0 actions) + 7 aux tact switches (SW1 4.5 mm, SW2-6/9 5.0 mm). Upstream Top Plexi DXF is X-mirrored.',
    controls: [
      dir('left', 'Left', '@left', 47.1998, 44.8998, 17.5, 14, -20),
      dir('down', 'Down', '@down', 64.1998, 51.0997, 17.5, 14, -20),
      dir('up', 'Up', '@up', 70.2998, 34.1998, 17.5, 14, -20),
      dir('right', 'Right', '@right', 81.1997, 57.2999, 17.5, 14, -20),
      dir('option', 'Option / Up', '@up', 115.4105, 108.223, 30),
      ...CORE0_ACTIONS,
      ...core0Aux(5, [aux('fn', 'Fn', 'FN', 139.9997, 12, 5, 270)]),
    ],
  },
]);

export function getOscBoard(boardId: string): OscBoard | undefined {
  return OSC_BOARDS.find((b) => b.id === boardId);
}

export function boardAlignmentWarnings(design: Design): string[] {
  const ref = design.boardReference;
  if (!ref) return [];
  const board = getOscBoard(ref.id);
  if (!board) return ['Unknown board reference (' + ref.id + '); saved geometry unchanged.'];
  const panelChanged =
    Math.abs(design.panel.width - board.widthMm / 25.4) > 0.001 ||
    Math.abs(design.panel.depth - board.depthMm / 25.4) > 0.001;
  const byId = new Map(design.parts.map((p) => [p.id, p]));
  const broken: string[] = [];
  for (const c of board.controls) {
    const part = byId.get(c.id);
    if (!part || Math.hypot(part.x - c.xMm / 25.4, part.y - c.yMm / 25.4) > 0.002)
      broken.push(c.label);
  }
  if (!panelChanged && !broken.length) return [];
  const details: string[] = [];
  if (broken.length)
    details.push(
      broken.length +
        ' control(s) moved/removed (' +
        broken.slice(0, 6).join(', ') +
        (broken.length > 6 ? ', ...' : '') +
        ')',
    );
  if (panelChanged) details.push('panel dimensions changed');
  return [
    'Fixed PCB alignment broken for ' +
      board.name +
      ' (' +
      ref.revision +
      '): ' +
      details.join('; ') +
      '. Edits no longer match the fixed PCB switch footprints; use hand-wiring or a custom PCB, or Undo to restore PCB alignment.',
  ];
}

export function boardReferenceStatus(design: Design): string | undefined {
  const ref = design.boardReference;
  if (!ref) return undefined;
  const board = getOscBoard(ref.id);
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
