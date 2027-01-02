import type { Volume } from './enclosure-installed.mjs';
import { choice, invalid, list, record } from './enclosure-input.mjs';
import { number } from '../model.mjs';

// EasyEDA and STEP measurements are tied to OpenStickCommunity/Hardware
// 99a8e6f, CC BY 4.0. See build/board-mounting for filenames and credits.
const mm = (n: number) => n / 25.4;
export const brookBoardKeys = [
  'brook-gen5-full',
  'brook-gen5-mini',
  'brook-gen5x-full',
  'brook-gen5x-mini',
  'brook-gen5w-full',
] as const;
export type BrookBoardProfile = (typeof brookBoardKeys)[number];
export const boardKeys = [
  'advanced-56-pt',
  'advanced-53-c',
  'advanced-53-b',
  'basic-54-pt',
  'basic-54',
  'mini-75-pt',
  'mini-70',
  'pico-r3',
  'pico-h',
  ...brookBoardKeys,
] as const;
export type BoardProfile = (typeof boardKeys)[number];
export type BoardKey = BoardProfile;
export const turns = ['0', '90', '180', '270'] as const;
export const sides = ['rear', 'right', 'front', 'left'] as const;
type Side = (typeof sides)[number];
type Edge = Exclude<Side, 'front'>;
// Lateral axis on the bare edge, measured in mm from the rear (side
// edges) or left (rear edge) to the nominal socket centerline.
type Socket = readonly [type: 'A' | 'B' | 'C' | 'Micro-B', edge: Edge, offsetMm: number];
export function socketLabel(type: Socket[0]) {
  return type === 'Micro-B' ? 'USB Micro-B' : 'USB-' + type;
}
function usb(...sockets: Socket[]) {
  const ports: Partial<Record<Edge, string>> = {};
  for (const [type, edge] of sockets) {
    const previous = ports[edge];
    ports[edge] = previous ? previous + ' / ' + type : socketLabel(type);
  }
  return { sockets, ports };
}
interface ProfileBase {
  title: string;
  width: number;
  depth: number;
  holes: readonly (readonly [number, number])[];
  bore: number | null;
  ports: Partial<Record<Edge, string>>;
  sockets: readonly Socket[];
  note: string;
  step?: Pick<BoardPlacement, 'left' | 'right' | 'rear' | 'front' | 'rise' | 'drop'>;
}
type ProfileMap = {
  [K in BoardProfile]: K extends BrookBoardProfile
    ? ProfileBase & { bore: null }
    : ProfileBase & { bore: number };
};
const large = {
  width: mm(96.3),
  depth: mm(45.31),
  bore: mm(3.602),
  holes: [
    [4.176, 4.182],
    [92.138, 4.182],
    [92.138, 41.13],
    [4.176, 41.13],
  ] as const,
};
// Both Mini PCB files have the same outline and corner drills. Their USB
// footprints differ, and only the passthrough board has a populated STEP.
const mini = {
  width: mm(55),
  depth: mm(24),
  holes: [
    [2, 2],
    [53, 2],
    [53, 22],
    [2, 22],
  ] as const,
  bore: mm(2.05),
};
// Raspberry Pi Pico datasheet RP-008307-DS-3, figures 3 and 4, USB up.
// The non-wireless H has the same planar dimensions, with fitted pins
// and a keyed debug socket. Neither profile claims a fitted envelope.
const pico = {
  width: mm(21),
  depth: mm(51),
  holes: [
    [4.8, 2],
    [16.2, 2],
    [16.2, 49],
    [4.8, 49],
  ] as const,
  bore: mm(2.1),
  ...usb(['Micro-B', 'rear', 10.5]),
};
// Brook Gen-5 full-size (ev-brook-gen5-layout / gen-5-layout.png) ONLY:
// outline 96.01 × 45.01 mm, hole center-to-center spacing 87.71 × 36.96 mm,
// PCB hole reference 3.30 mm. Edge-to-hole offsets are not printed on the
// drawing; symmetric offsets (4.15, 4.025 mm) are approximate. Never infer a
// drill or screw size from the PCB hole diameter (bore stays null), and never
// inherit gen-5-layout.png onto Mini, Gen-5X, or Gen-5W models.
const brookFullSize = {
  width: mm(96.01),
  depth: mm(45.01),
  bore: null,
  ...usb(['B', 'right', 22.505]),
} as const;
const brookMiniSize = {
  width: mm(40.64),
  depth: mm(40.64),
  holes: [] as readonly (readonly [number, number])[],
  bore: null,
  sockets: [] as readonly Socket[],
  ports: {} as Partial<Record<Edge, string>>,
} as const;
export function isPico(profile: BoardProfile) {
  return profile === 'pico-r3' || profile === 'pico-h';
}
export function isBrookProfile(key: BoardProfile): key is BrookBoardProfile {
  return brookBoardKeys.some((id) => id === key);
}
export interface ProfileEvidenceBoundary {
  readonly profile: BoardProfile;
  readonly family: 'osc' | 'pico' | 'brook';
  readonly layoutSource: string | null;
  readonly mountingCentersSource:
    'cad-verified' | 'datasheet-verified' | 'drawing-pitch-only' | 'unverified';
  readonly holeSpacingMm: readonly [number, number] | null;
  readonly holeEdgeOffsetVerified: boolean;
  readonly pcbHoleDiameterMm: number | null;
  readonly fastenerSizeInferred: false;
  readonly requiresExternalBreakout: boolean;
  readonly requiresBatteryAndAntennaClearance: boolean;
  readonly headerSummary: string;
  readonly uncheckedDimensions: readonly string[];
}
export function profileEvidenceBoundary(key: BoardProfile): ProfileEvidenceBoundary {
  if (key === 'brook-gen5-full')
    return {
      profile: key,
      family: 'brook',
      layoutSource: 'ev-brook-gen5-layout',
      mountingCentersSource: 'drawing-pitch-only',
      holeSpacingMm: [87.71, 36.96],
      holeEdgeOffsetVerified: false,
      pcbHoleDiameterMm: 3.3,
      fastenerSizeInferred: false,
      requiresExternalBreakout: false,
      requiresBatteryAndAntennaClearance: false,
      headerSummary:
        'Pre-soldered 2×10 20-pin .100" header, screw terminals, 4-pin L3/R3/TP JST PH, USB-B, RGB-LED and OLED headers.',
      uncheckedDimensions: [
        'Overall installed height over headers, screw terminals, and USB-B port',
        'Mated 20-pin header and plug vertical stack height (headerRise)',
        'Exact hole offsets from PCB edges (gen-5-layout.png gives 87.71 × 36.96 mm pitch only)',
        'Drill size, standoff thread, and fastener head clearance (never inferred from 3.30 mm PCB hole)',
        'USB-B socket centerline offset, edge overhang, plug insertion length, and cable bend radius',
        'Cover removal vertical lift clearance and adjacent switch/harness collision',
      ],
    };
  if (key === 'brook-gen5-mini' || key === 'brook-gen5x-mini')
    return {
      profile: key,
      family: 'brook',
      layoutSource: null,
      mountingCentersSource: 'unverified',
      holeSpacingMm: null,
      holeEdgeOffsetVerified: false,
      pcbHoleDiameterMm: null,
      fastenerSizeInferred: false,
      requiresExternalBreakout: true,
      requiresBatteryAndAntennaClearance: false,
      headerSummary:
        'Solder pads only (no pre-soldered 20-pin header, screw terminals, or on-board USB-B); external breakout or soldering required.',
      uncheckedDimensions: [
        'Mounting hole centers (no Mini layout drawing; never inherit gen-5-layout.png)',
        'Drill size, standoff thread, and fastener head clearance',
        'Overall installed height and underside solder projections',
        'External breakout board footprint, vertical stack height, and mated cable clearance (breakoutRise)',
        'External USB breakout termination position, plug insertion path, and cable bend radius',
        'Cover removal vertical lift clearance and optional Bluetooth module envelope',
      ],
    };
  if (key === 'brook-gen5x-full')
    return {
      profile: key,
      family: 'brook',
      layoutSource: null,
      mountingCentersSource: 'unverified',
      holeSpacingMm: null,
      holeEdgeOffsetVerified: false,
      pcbHoleDiameterMm: null,
      fastenerSizeInferred: false,
      requiresExternalBreakout: false,
      requiresBatteryAndAntennaClearance: false,
      headerSummary:
        'Pre-soldered 2×10 20-pin .100" header, screw terminals, 4-pin L3/R3/TP JST PH, USB-B, RGB-LED and OLED headers.',
      uncheckedDimensions: [
        'Mounting hole centers (no Gen-5X layout drawing; never inherit gen-5-layout.png)',
        'Drill size, standoff thread, and fastener head clearance',
        'Overall installed height and mated header vertical height (headerRise)',
        'USB-B socket centerline offset, edge overhang, plug insertion length, and cable bend radius',
        'Cover removal vertical lift clearance and adjacent switch/harness collision',
      ],
    };
  if (key === 'brook-gen5w-full')
    return {
      profile: key,
      family: 'brook',
      layoutSource: null,
      mountingCentersSource: 'unverified',
      holeSpacingMm: null,
      holeEdgeOffsetVerified: false,
      pcbHoleDiameterMm: null,
      fastenerSizeInferred: false,
      requiresExternalBreakout: false,
      requiresBatteryAndAntennaClearance: true,
      headerSummary:
        'Pre-soldered 2×10 20-pin .100" header, 4-pin L3/R3/TP JST PH, USB-B, JST 2.0 mm 3.7 V lithium battery input, wireless antenna connector (screw terminals unverified).',
      uncheckedDimensions: [
        'Mounting hole centers (no Gen-5W layout drawing; never inherit gen-5-layout.png)',
        'Drill size, standoff thread, and fastener head clearance',
        'Overall installed height, mated header height (headerRise), and screw terminal population',
        '3.7 V (>= 1800 mAh) JST 2.0 mm lithium battery or 18650 holder envelope, polarity, and wireless antenna clearance (accessoryClearance)',
        'USB-B socket centerline offset, edge overhang, plug insertion length, and cable bend radius',
        'Cover removal vertical lift clearance and adjacent switch/harness collision',
      ],
    };
  if (isPico(key))
    return {
      profile: key,
      family: 'pico',
      layoutSource: 'RP-008307-DS-3',
      mountingCentersSource: 'datasheet-verified',
      holeSpacingMm: [11.4, 47],
      holeEdgeOffsetVerified: true,
      pcbHoleDiameterMm: 2.1,
      fastenerSizeInferred: false,
      requiresExternalBreakout: false,
      requiresBatteryAndAntennaClearance: false,
      headerSummary:
        key === 'pico-h'
          ? 'Factory 2×20 pin headers and keyed 3-pin SWD connector.'
          : 'Unpopulated 2×20 pin rows and 3-pin SWD pads.',
      uncheckedDimensions: [
        'Installed assembly height and underside pin or solder projection',
        'Drill size, standoff thread, and fastener head clearance (never inferred from 2.1 mm PCB hole)',
        'Rear Micro-B overhang, plug insertion length, and cable bend radius',
        'Cover removal vertical lift clearance and SWD/BOOTSEL access',
      ],
    };
  const smallOsc = key === 'mini-70' || key === 'mini-75-pt';
  return {
    profile: key,
    family: 'osc',
    layoutSource: 'OpenStickCommunity/Hardware@99a8e6f',
    mountingCentersSource: 'cad-verified',
    holeSpacingMm: smallOsc ? [51, 20] : [87.962, 36.948],
    holeEdgeOffsetVerified: true,
    pcbHoleDiameterMm: smallOsc ? 2.05 : 3.602,
    fastenerSizeInferred: false,
    requiresExternalBreakout: false,
    requiresBatteryAndAntennaClearance: false,
    headerSummary: '20-pin H1 header and documented OSC USB footprint(s).',
    uncheckedDimensions: [
      profiles[key].step
        ? 'Verify STEP reference heights and overhangs on physical sample'
        : 'Populated rise, drop, and all four edge overhangs',
      'Drill size, standoff thread, and fastener head clearance (never inferred from PCB hole drill)',
      'Plug insertion length, cable bend radius, and cover removal lift',
    ],
  };
}
export const profiles: ProfileMap = {
  'advanced-56-pt': {
    ...large,
    title: 'Advanced 5.6E · passthrough',
    ...usb(['A', 'left', 16.356], ['B', 'right', 16.256], ['C', 'right', 30.256]),
    note: '5.6 PT model. Allow for every fitted socket on the right.',
    step: { left: mm(0.59), right: mm(2.77), rear: 0, front: 0, rise: mm(12.5), drop: mm(2.4) },
  },
  'advanced-53-c': {
    ...large,
    title: 'Advanced 5.3E · USB-C',
    ...usb(['C', 'right', 22.857]),
    note: 'USB-C source. Confirm the fitted socket and overhang.',
  },
  'advanced-53-b': {
    ...large,
    title: 'Advanced 5.3E · USB-B',
    ...usb(['B', 'right', 22.956]),
    note: 'USB-B source. Confirm the fitted socket and overhang.',
  },
  'basic-54-pt': {
    ...large,
    title: 'Basic 5.4E · passthrough',
    ...usb(['A', 'left', 29.056], ['C', 'right', 22.857]),
    note: 'Board text says 5.4E Lite PT. Some ordering notes say 5.3E. Match the actual board.',
  },
  'basic-54': {
    ...large,
    title: 'Basic 5.4E · USB-C',
    ...usb(['C', 'right', 22.857]),
    note: 'Board text says 5.4E Lite, file name says 5.3E. Match the actual board.',
  },
  'mini-75-pt': {
    ...mini,
    title: 'Mini 7.5E file · passthrough',
    ...usb(['A', 'left', 12], ['C', 'rear', 15.7]),
    note: '7.5E PT file, 7.0E PT board text. The H1 header drawing and STEP disagree. Measure rise and drop on your board.',
    step: { left: mm(1.09), right: 0, rear: mm(4.82), front: 0, rise: mm(9.1), drop: mm(2.4) },
  },
  'mini-70': {
    ...mini,
    title: 'Mini 7.0E · USB-C',
    ...usb(['C', 'rear', 12.6]),
    note: '7.0E file without passthrough. The 7.3E index entry is unverified.',
  },
  'pico-r3': {
    ...pico,
    title: 'Raspberry Pi Pico R3',
    note: 'RP2040 · unpopulated pin rows and SWD pads. Measure the rear Micro-B overhang and any fitted headers or solder tails.',
  },
  'pico-h': {
    ...pico,
    title: 'Raspberry Pi Pico H',
    note: 'RP2040 · factory headers and keyed SWD connector. Measure the rear Micro-B overhang, pin drop and mated connectors.',
  },
  'brook-gen5-full': {
    ...brookFullSize,
    title: 'Brook Gen-5 · Full-Size',
    holes: [
      [4.15, 4.025],
      [91.86, 4.025],
      [91.86, 40.985],
      [4.15, 40.985],
    ] as const,
    note: 'Brook Gen-5 (ZPM0054) · 20-pin .100" header, screw terminals, 4-pin L3/R3/TP, USB-B. 87.71 × 36.96 mm pitch from gen-5-layout.png (edge offsets approximate; never infer drill/screw size from 3.30 mm PCB hole).',
  },
  'brook-gen5-mini': {
    ...brookMiniSize,
    title: 'Brook Gen-5 Mini · Solder Pads',
    note: 'Brook Gen-5 Mini · solder pads only; external breakout or soldering required. No Mini layout drawing; never inherit gen-5-layout.png.',
  },
  'brook-gen5x-full': {
    ...brookFullSize,
    holes: [] as const,
    title: 'Brook Gen-5X · Full-Size',
    note: 'Brook Gen-5X · 20-pin .100" header, screw terminals, 4-pin L3/R3/TP, USB-B. No Gen-5X layout drawing; never inherit gen-5-layout.png.',
  },
  'brook-gen5x-mini': {
    ...brookMiniSize,
    title: 'Brook Gen-5X Mini · Solder Pads',
    note: 'Brook Gen-5X Mini · solder pads only; external breakout or soldering required. No Mini layout drawing; never inherit gen-5-layout.png.',
  },
  'brook-gen5w-full': {
    ...brookFullSize,
    holes: [] as const,
    title: 'Brook Gen-5W Wireless · Full-Size',
    note: 'Brook Gen-5W Wireless · 20-pin .100" header, 4-pin L3/R3/TP, USB-B, JST 2.0 mm 3.7 V battery and antenna clearance required. No Gen-5W layout drawing; never inherit gen-5-layout.png.',
  },
};
export interface BoardPlacement {
  id: string;
  label: string;
  profile: BoardProfile;
  x: number;
  y: number;
  z: number;
  turn: (typeof turns)[number];
  // Both offsets use the PCB underside as datum, with the PCB itself in rise.
  rise: number | null;
  drop: number | null;
  left: number | null;
  right: number | null;
  front: number | null;
  rear: number | null;
  postHeight: number | null;
  postWidth: number | null;
  lift: number | null;
  plug: number | null;
  bend: number | null;
  passPlug: number | null;
  passBend: number | null;
  headerRise?: number | null;
  breakoutRise?: number | null;
  accessoryClearance?: number | null;
}
export function boardDraft(
  profile: BoardProfile,
): Omit<
  BoardPlacement,
  | 'id'
  | 'profile'
  | 'label'
  | 'x'
  | 'y'
  | 'z'
  | 'turn'
  | 'headerRise'
  | 'breakoutRise'
  | 'accessoryClearance'
> {
  return {
    rise: null,
    drop: null,
    left: null,
    right: null,
    rear: null,
    front: null,
    ...profiles[profile].step,
    postHeight: null,
    postWidth: null,
    lift: null,
    plug: null,
    bend: null,
    passPlug: null,
    passBend: null,
  };
}
export const maxBoards = 8;
const optionalMeasurementKeys = ['headerRise', 'breakoutRise', 'accessoryClearance'] as const;
export function readBoards(value: unknown): BoardPlacement[] {
  return list(value, maxBoards).map((raw) => {
    const extras =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? optionalMeasurementKeys.filter((key) => Object.hasOwn(raw, key))
        : [];
    const r = record(raw, [
      'id',
      'label',
      'profile',
      'x',
      'y',
      'z',
      'turn',
      ...Object.keys(boardDraft('advanced-53-b')),
      ...extras,
    ]);
    const id = r['id'],
      label = r['label'];
    if (
      typeof id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,40}$/.test(id) ||
      typeof label !== 'string' ||
      !label.trim() ||
      label.trim() !== label ||
      label.length > 32 ||
      /[\p{Cc}\u2028\u2029]/u.test(label)
    )
      return invalid();
    const optional = (key: string, min = 0) =>
      r[key] === null ? null : number(r[key], min, 120, 'board measurement');
    const profile = choice(r['profile'], boardKeys);
    const rise = optional('rise', 0.0001),
      drop = optional('drop'),
      rear = optional('rear');
    if (isPico(profile)) {
      if (rise !== null && rise < mm(1))
        throw Error(
          'Pico rise includes the 1 mm PCB and fitted components. Measure it or leave it blank.',
        );
      if (rear === 0)
        throw Error(
          'The Micro-B socket projects past the rear edge. Measure its overhang or leave it blank.',
        );
      if (profile === 'pico-h' && drop === 0)
        throw Error('Pico H pins project below the PCB. Measure the drop or leave it blank.');
    }
    const plug = optional('plug', 0.0001),
      bend = optional('bend', 0.0001),
      passPlug = optional('passPlug', 0.0001),
      passBend = optional('passBend', 0.0001);
    const { ports } = profiles[profile];
    if (!ports.rear && !ports.right && (plug !== null || bend !== null)) return invalid();
    if (!ports.left && (passPlug !== null || passBend !== null)) return invalid();
    const headerRise = extras.includes('headerRise') ? optional('headerRise', 0.0001) : undefined;
    const breakoutRise = extras.includes('breakoutRise')
      ? optional('breakoutRise', 0.0001)
      : undefined;
    const accessoryClearance = extras.includes('accessoryClearance')
      ? optional('accessoryClearance', 0.0001)
      : undefined;
    return {
      id,
      label,
      profile,
      turn: choice(r['turn'], turns),
      x: number(r['x'], -120, 120, 'board X'),
      y: number(r['y'], -120, 120, 'board Y'),
      z: number(r['z'], -120, 120, 'board Z'),
      rise,
      drop,
      left: optional('left'),
      right: optional('right'),
      front: optional('front'),
      rear,
      postHeight: optional('postHeight', 0.0001),
      postWidth: optional('postWidth', 0.0001),
      lift: optional('lift', 0.0001),
      plug,
      bend,
      passPlug,
      passBend,
      ...(headerRise !== undefined ? { headerRise } : {}),
      ...(breakoutRise !== undefined ? { breakoutRise } : {}),
      ...(accessoryClearance !== undefined ? { accessoryClearance } : {}),
    };
  });
}
interface Box {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}
type Pose = Pick<BoardPlacement, 'turn' | 'profile' | 'x' | 'y'>;
export function portSide(p: Pick<Pose, 'turn'>, face: Side) {
  return sides[(sides.indexOf(face) + turns.indexOf(p.turn)) % 4] ?? invalid();
}
export function position(p: Pose, x: number, y: number) {
  const { width, depth } = profiles[p.profile];
  switch (p.turn) {
    case '0':
      return { x: p.x + x, y: p.y + y };
    case '90':
      return { x: p.x + depth - y, y: p.y + x };
    case '180':
      return { x: p.x + width - x, y: p.y + depth - y };
    case '270':
      return { x: p.x + y, y: p.y + width - x };
  }
}
export function mountingCenters(p: Pose) {
  return profiles[p.profile].holes.map(([x, y]) => position(p, mm(x), mm(y)));
}
// The two rows are 17.78 mm apart. Return the transverse coordinate
// only, without inferring the shape or height of a fitted connector.
export function picoRows(p: Pose) {
  if (!isPico(p.profile)) return null;
  const axis = p.turn === '0' || p.turn === '180' ? 'x' : 'y';
  return {
    axis,
    first: position(p, mm(1.61), 0)[axis],
    last: position(p, mm(19.39), 0)[axis],
    debug: portSide(p, 'front'),
  };
}
// Project the socket axes onto the bare outline. No plug face or fitted
// component dimensions are inferred from the footprint.
export function boardSockets(p: Pose) {
  const profile = profiles[p.profile];
  return profile.sockets.map(([type, edge, offset]) => ({
    type,
    side: portSide(p, edge),
    ...position(
      p,
      edge === 'rear' ? mm(offset) : edge === 'left' ? 0 : profile.width,
      edge === 'rear' ? 0 : mm(offset),
    ),
  }));
}
// Every entered dimension is non-negative. The bare outline and underside
// are lower bounds even when one or more component measurements are missing.
function extent(p: BoardPlacement): Box {
  const { width, depth } = profiles[p.profile];
  const a = position(p, -(p.left ?? 0), -(p.rear ?? 0)),
    b = position(p, width + (p.right ?? 0), depth + (p.front ?? 0));
  const drop = p.drop ?? 0;
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    z: p.z - drop,
    width: Math.abs(a.x - b.x),
    depth: Math.abs(a.y - b.y),
    height: (p.rise ?? (isPico(p.profile) ? mm(1) : 0)) + drop,
  };
}
export function boardRoutes(p: BoardPlacement) {
  return (['left', 'right', 'rear'] as const).flatMap((edge) => {
    const port = profiles[p.profile].ports[edge];
    if (!port) return [];
    const pass = edge === 'left';
    return [
      {
        edge,
        port,
        face: portSide(p, edge),
        plug: pass ? p.passPlug : p.plug,
        bend: pass ? p.passBend : p.bend,
      },
    ];
  });
}

// A partial measurement can rule out containment, never establish it. For a
// plug, bend or lift only the outward end is certain to reach at least this
// far. The near end can move out as more dimensions become known.
export function boardLimits(p: BoardPlacement) {
  type Limit = Partial<Record<Side | 'bottom' | 'top', number>>;
  const limits = new Map<string, Limit>();
  const add = (key: string, limit: Limit) => limits.set('pcb-' + p.id + '-' + key, limit);
  const { x, y, z, width, depth, height } = extent(p);
  const body = { left: x, right: x + width, rear: y, front: y + depth, bottom: z, top: z + height };
  const headerRise = p.headerRise ?? 0;
  const breakoutRise = p.breakoutRise ?? 0;
  const extraRise = headerRise + breakoutRise;
  add('body', body);
  if (p.headerRise != null)
    add('header', { ...body, bottom: body.top, top: body.top + p.headerRise });
  if (p.breakoutRise != null)
    add('breakout', { ...body, bottom: body.top + headerRise, top: body.top + extraRise });
  // Accessory clearance has no verified mounting face or location; never emit an assumed single-face limit.
  if (p.lift !== null) add('lift', { top: body.top + extraRise + p.lift });
  for (const { edge, face, plug, bend } of boardRoutes(p)) {
    const sign = face === 'left' || face === 'rear' ? -1 : 1;
    const end = body[face] + sign * (plug ?? 0);
    if (plug !== null) add(edge + 'plug', { [face]: end });
    if (bend !== null) add(edge + 'bend', { [face]: end + sign * bend });
  }
  if (p.postHeight !== null || p.postWidth !== null) {
    const r = (p.postWidth ?? 0) / 2;
    for (const [i, c] of mountingCenters(p).entries())
      add('post' + i, {
        left: c.x - r,
        right: c.x + r,
        rear: c.y - r,
        front: c.y + r,
        bottom: p.z - (p.postHeight ?? 0),
        top: p.z,
      });
  }
  return limits;
}
// Reserve full face bands rather than assume the builder's fitted plug footprint.
function band(
  box: Box | null,
  face: Side,
  offset: number | null,
  length: number | null,
): Box | null {
  if (!box || offset === null || length === null) return null;
  switch (face) {
    case 'left':
      return { ...box, x: box.x - offset - length, width: length };
    case 'right':
      return { ...box, x: box.x + box.width + offset, width: length };
    case 'rear':
      return { ...box, y: box.y - offset - length, depth: length };
    case 'front':
      return { ...box, y: box.y + box.depth + offset, depth: length };
  }
}
export function boardVolumes(p: BoardPlacement): Volume[] {
  const result: Volume[] = [];
  function add(key: string, title: string, role: Volume['role'], box: Box | null) {
    const id = 'pcb-' + p.id + '-' + key,
      label = p.label + ' · ' + title;
    const purpose: Volume['purpose'] =
      role === 'installed-part' || role === 'protrusion' ? 'occupied' : 'required-empty';
    const base = { id, label, purpose, role } as const;
    result.push(
      box
        ? {
            ...base,
            state: 'measured',
            location: 'inside',
            geometry: { kind: 'assembly-box', ...box },
          }
        : { ...base, state: 'unknown' },
    );
  }
  const body = [p.left, p.right, p.rear, p.front, p.rise, p.drop].includes(null) ? null : extent(p),
    spec = profiles[p.profile];
  const headerRise = p.headerRise ?? 0;
  const breakoutRise = p.breakoutRise ?? 0;
  const extraRise = headerRise + breakoutRise;
  add('body', spec.title, 'installed-part', body);
  if (p.headerRise != null)
    add(
      'header',
      'Header & plug height',
      'protrusion',
      body ? { ...body, z: body.z + body.height, height: p.headerRise } : null,
    );
  if (p.breakoutRise != null || p.profile === 'brook-gen5-mini' || p.profile === 'brook-gen5x-mini')
    add(
      'breakout',
      'Breakout & cable',
      'protrusion',
      body && p.breakoutRise != null
        ? { ...body, z: body.z + body.height + headerRise, height: p.breakoutRise }
        : null,
    );
  for (const [i, c] of mountingCenters(p).entries()) {
    const d = p.postWidth,
      h = p.postHeight;
    add(
      'post' + i,
      'Standoff ' + (i + 1),
      'installed-part',
      d && h ? { x: c.x - d / 2, y: c.y - d / 2, z: p.z - h, width: d, depth: d, height: h } : null,
    );
  }
  for (const { edge, port, face, plug, bend } of boardRoutes(p)) {
    add(edge + 'plug', port + ' plug · ' + face, 'connector-access', band(body, face, 0, plug));
    add(edge + 'bend', port + ' cable · ' + face, 'cable-bend', band(body, face, plug, bend));
  }
  if (p.accessoryClearance != null || p.profile === 'brook-gen5w-full') {
    add(
      'accessory',
      p.profile === 'brook-gen5w-full'
        ? 'Battery & antenna (location unverified)'
        : 'Accessory (location unverified)',
      'other-clearance',
      null,
    );
  }
  add(
    'lift',
    'Vertical removal',
    'service',
    body && p.lift ? { ...body, z: body.z + body.height + extraRise, height: p.lift } : null,
  );
  return result;
}

export function assemblyMap(boards: BoardPlacement[] | undefined) {
  const owners = new Map<string, string>();
  for (const p of boards ?? []) for (const v of boardVolumes(p)) owners.set(v.id, p.id);
  return owners;
}

export function boardScheduleRows(
  boards: readonly BoardPlacement[],
  m: (value: number | null) => string,
): { coordinates: string[][]; clearances: string[][] } {
  const xy = ({ x, y }: { x: number; y: number }) => '(' + m(x) + ', ' + m(y) + ')';
  const values = (...dimensions: (number | null)[]) => dimensions.map(m).join(' / ');
  const breakout = 'Solder pads / external breakout required';
  return {
    coordinates: boards.map((b) => [
      b.label + ' · ' + profiles[b.profile].title + ' · ' + b.turn + '°',
      values(b.x, b.y, b.z),
      mountingCenters(b).map(xy).join(', ') || 'Unverified — measure physical PCB',
      boardSockets(b)
        .map((p) => {
          const head = socketLabel(p.type) + ' ' + p.side;
          if (!isBrookProfile(b.profile)) return head + ' ' + xy(p);
          return b.profile === 'brook-gen5-full'
            ? head + ' ' + xy(p) + ' (approx. centerline — unverified)'
            : head + ' (centerline unverified — measure physical PCB)';
        })
        .join(', ') || breakout,
    ]),
    clearances: boards.map((b) => [
      b.label + ' · ' + b.id,
      values(b.rise, b.drop),
      values(b.headerRise ?? null, b.breakoutRise ?? null, b.accessoryClearance ?? null),
      values(b.left, b.right, b.rear, b.front),
      values(b.postHeight, b.postWidth),
      boardRoutes(b)
        .map((r) => r.port + ' ' + r.face + ' ' + values(r.plug, r.bend))
        .join(', ') || breakout,
      m(b.lift),
    ]),
  };
}

export interface EncoderIdentity {
  id: string;
  name: string;
  revision: string;
  firmware: string;
  source: string;
  meta?: { variantId?: string | null | undefined } | undefined;
  terminals: readonly { id: string }[];
}

const brookIdPatterns = brookBoardKeys.map(
  (id) => [id, new RegExp('(?:^|[^a-z0-9-])' + id + '(?:$|[^a-z0-9-])')] as const,
);

function brookVariant(b: EncoderIdentity): BrookBoardProfile | 'brook-unknown' | null {
  const metaVariant = b.meta?.variantId;
  if (metaVariant === 'gp2040-pico-r3') return null;
  if (metaVariant) {
    const matched = brookBoardKeys.find((id) => id === metaVariant);
    if (matched) return matched;
  }
  for (const field of [b.revision, b.id, b.source, b.name, b.firmware]) {
    const lower = field.toLowerCase();
    for (const [id, pattern] of brookIdPatterns) {
      if (pattern.test(lower)) return id;
    }
  }
  const text = [b.revision, b.name, b.source, b.firmware].join(' ').toLowerCase();
  const has20Pin = b.terminals.some((t) => t.id.startsWith('j9-') || t.id.startsWith('j-20pin-'));
  const isMini =
    b.terminals.some((t) => t.id.startsWith('pads-main-')) || (!has20Pin && /\bmini\b/.test(text));
  if (
    b.terminals.some((t) => t.id === 'j-battery-1') ||
    /\bgen[- ]?5w\b/.test(text) ||
    text.includes('gen5w')
  )
    return 'brook-gen5w-full';
  if (/\bgen[- ]?5x\b/.test(text) || text.includes('gen5x'))
    return isMini ? 'brook-gen5x-mini' : 'brook-gen5x-full';
  if (/\bgen[- ]?5\b/.test(text) || text.includes('gen5series') || /\bzpm0054\b/.test(text))
    return isMini ? 'brook-gen5-mini' : 'brook-gen5-full';
  if (/\bbrook\b/.test(text)) return 'brook-unknown';
  return null;
}

function isPicoNamed(b: EncoderIdentity): boolean {
  if (b.meta?.variantId === 'gp2040-pico-r3') return true;
  const text = [b.revision, b.name, b.firmware, b.source].join(' ').toLowerCase();
  return /\bpico\b/.test(text) || /\brp2040\b/.test(text);
}

export function encoderBoardMismatch(
  encoder: EncoderIdentity,
  boardProfile: BoardProfile,
  picoStop: boolean,
): string | null {
  const brook = brookVariant(encoder);
  if (brook && brook !== boardProfile) {
    const declared = brook === 'brook-unknown' ? encoder.name.trim() || 'Brook' : brook;
    return (
      'Board identity mismatch: electrical encoder ' +
      declared +
      ' does not match physical PCB ' +
      boardProfile +
      '.'
    );
  }
  if (!brook && !picoStop && isBrookProfile(boardProfile) && isPicoNamed(encoder)) {
    return (
      'Board identity mismatch: electrical encoder ' +
      (encoder.name.trim() || 'Pico') +
      ' does not match physical PCB ' +
      boardProfile +
      '.'
    );
  }
  return null;
}
