import type { Design } from '../model.mjs';

export type OscControlPoint = readonly [id: string, xMm: number, yMm: number, label?: string];

export interface OscBoardAlignment {
  id: string;
  name: string;
  revision: string;
  widthMm: number;
  depthMm: number;
  controls: readonly OscControlPoint[];
}

const V2 = 'v2.0 99a8e6f';

export function oscControlLabel(id: string, label?: string): string {
  return label ?? (id.length <= 2 ? id.toUpperCase() : id.charAt(0).toUpperCase() + id.slice(1));
}

const CORE0_ACTIONS: readonly OscControlPoint[] = [
  ['p1', 127.0902, 44.1],
  ['p2', 151.2903, 28.2001],
  ['p3', 179.69, 28.2001],
  ['p4', 207.5901, 35.4],
  ['k1', 127.2403, 74.7502],
  ['k2', 151.2903, 58.9999],
  ['k3', 179.5902, 58.8],
  ['k4', 207.79, 66.0999],
];

const CORE0_AUX: readonly OscControlPoint[] = [
  ['start', 21, 12],
  ['select', 30.9999, 12],
  ['home', 40.9999, 12],
  ['capture', 50.9999, 12],
  ['l3', 60.9999, 12],
  ['r3', 70.9999, 12],
];

export const OSC_BOARD_ALIGNMENTS: readonly OscBoardAlignment[] = Object.freeze([
  {
    id: 'flatbox-rev5',
    name: 'Flatbox Rev 5 (RGB v2.0 / Passthrough)',
    revision: V2,
    widthMm: 210,
    depthMm: 120,
    controls: [
      ['left', 18.225, 35.05],
      ['down', 47.3199, 35.1699],
      ['right', 73.9198, 46.5198],
      ['up', 91.4199, 99.6198, 'Up / Jump'],
      ['p1', 108.8598, 35.1099, '1P (P1)'],
      ['p2', 135.4198, 23.5798, '2P (P2)'],
      ['p3', 164.3896, 23.4599, '3P (P3)'],
      ['p4', 193.3595, 23.7, '4P (P4)'],
      ['k1', 103.2497, 66.15, '1K (K1)'],
      ['k2', 129.8598, 55.0398, '2K (K2)'],
      ['k3', 158.7096, 55.0398, '3K (K3)'],
      ['k4', 187.9196, 55.0398, '4K (K4)'],
      ['start', 17.8, 9.75],
      ['select', 27.7999, 9.75],
      ['home', 37.7999, 9.75],
      ['capture', 50.7999, 9.75],
      ['l3', 60.7999, 9.75],
      ['r3', 70.7999, 9.75],
    ],
  },
  {
    id: 'open-core0-v2',
    name: 'Open_Core0 v2.0',
    revision: V2,
    widthMm: 250,
    depthMm: 131,
    controls: [
      ['left', 42.2095, 43.6631],
      ['down', 71.3105, 43.77],
      ['right', 97.9104, 55.1271],
      ['up', 115.4105, 108.223, 'Up / Jump'],
      ...CORE0_ACTIONS,
      ...CORE0_AUX,
      ['fn', 135.9997, 12, 'Fn'],
      ['fn2', 145.9997, 12, 'Fn 2'],
    ],
  },
  {
    id: 'open-core0-wasd-v2',
    name: 'Open_Core0 WASD v2.0',
    revision: V2,
    widthMm: 250,
    depthMm: 131,
    controls: [
      ['left', 58.5912, 55.1797],
      ['down', 75.5912, 61.3796],
      ['up', 81.6912, 44.4797, 'Up'],
      ['right', 92.5911, 67.5797],
      ['option', 124.762, 97.488, 'Option (2U)'],
      ['p1', 151.162, 50.7423],
      ['p2', 167.162, 41.2422],
      ['p3', 184.262, 35.0423],
      ['p4', 202.7618, 32.4424],
      ['k1', 157.3619, 67.6422],
      ['k2', 173.3619, 58.1421],
      ['k3', 190.4619, 51.9422],
      ['k4', 208.9617, 49.3425],
      ...CORE0_AUX,
      ['fn', 139.9997, 12, 'Fn'],
    ],
  },
  {
    id: 'open-core0-mixup',
    name: 'Open_Core0 MIXUP',
    revision: 'v1.0 99a8e6f',
    widthMm: 250,
    depthMm: 131,
    controls: [
      ['left', 47.1998, 44.8998],
      ['down', 64.1998, 51.0997],
      ['up', 70.2998, 34.1998, 'Up'],
      ['right', 81.1997, 57.2999],
      ['option', 115.4105, 108.223, 'Option / Up'],
      ...CORE0_ACTIONS,
      ...CORE0_AUX,
      ['fn', 139.9997, 12, 'Fn'],
    ],
  },
]);

const UNVERIFIED = '; saved geometry unchanged, PCB alignment unverified.';

export function boardAlignmentWarnings(design: Design): string[] {
  const ref = design.boardReference;
  if (!ref) return [];
  const board = OSC_BOARD_ALIGNMENTS.find((b) => b.id === ref.id);
  if (!board)
    return ['Unverified board reference (' + ref.id + ' · ' + ref.revision + ')' + UNVERIFIED];
  if (board.revision !== ref.revision)
    return [
      'Unverified board revision (' +
        ref.revision +
        ') for ' +
        board.name +
        ' (published CAD: ' +
        board.revision +
        ')' +
        UNVERIFIED,
    ];
  const panelChanged =
    Math.abs(design.panel.width - board.widthMm / 25.4) > 0.001 ||
    Math.abs(design.panel.depth - board.depthMm / 25.4) > 0.001;
  const byId = new Map(design.parts.map((p) => [p.id, p]));
  const broken: string[] = [];
  for (const [id, xMm, yMm, label] of board.controls) {
    const part = byId.get(id);
    if (!part || Math.hypot(part.x - xMm / 25.4, part.y - yMm / 25.4) > 0.002)
      broken.push(oscControlLabel(id, label));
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
      '. Switch centers no longer match fixed PCB; hand-wire, use a custom PCB, or Undo.',
  ];
}
