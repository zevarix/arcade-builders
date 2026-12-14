// Canonical design types. All geometry is measured in inches.
export type ComponentKind = 'stick' | 'button' | 'auxiliary' | 'trackball' | 'spinner';
export type DrawingMode = 'layout' | 'drill' | 'clearance';
export type MeasurementUnits = 'in' | 'mm';
export type Point = [number, number];
type Axis = 'x' | 'y';

export interface Panel {
  width: number;
  depth: number;
  thickness: number;
  radius: number;
  color: string;
  trim: string;
}
export type LegendInk = 'auto' | 'black' | 'white';
export type ButtonLegend =
  { kind: 'icon'; id: string; ink: LegendInk } | { kind: 'text'; text: string; ink: LegendInk };

// User-measured axis-aligned projected keep-out, relative to the control
// center. Height is measured down from the panel underside, not the top.
export interface UndersideEnvelope {
  width: number;
  depth: number;
  offsetX: number;
  offsetY: number;
  height: number | null;
}

export interface RecessPocket {
  diameter: number;
  depth: number;
  offset?: { x: number; y: number };
}

export type MountingHole = {
  diameter: number;
  offsetX: number;
  offsetY: number;
  // Overall end-to-end length; diameter is the slot width. An absent slot
  // retains the existing circular operation exactly.
  slot?: { length: number; angle: number };
} & ({ kind: 'through' } | { kind: 'blind'; depth: number });

export interface MountingPlate {
  width: number;
  depth: number;
  offsetX: number;
  offsetY: number;
  angle: number;
  thickness: number | null;
}
export interface Component {
  id: string;
  kind: ComponentKind;
  label: string;
  x: number;
  y: number;
  diameter: number;
  // Null is permitted only for version-two trackballs/spinners.
  hole: number | null;
  color: string;
  rim: string;
  hardwareProfileId?: string;
  legend?: ButtonLegend;
  deckReference?: { profileId: string; optionId: string };
  underside?: UndersideEnvelope;
  recess?: RecessPocket;
  mounts?: MountingHole[];
  plate?: MountingPlate;
}
export interface ComponentGroup {
  id: string;
  label: string;
  members: string[];
}
// A panel pocket is one measured operation, even if several openings are covered.
// Equal width/height and half-width radius represent a circle.
export interface PanelPocket {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  depth: number;
  groupId?: string;
}
export interface PanelBand {
  color: string;
  width: number;
  gap: number;
  opacity: number;
}
export interface PanelPattern {
  kind: 'bands';
  background?: string;
  angle: number;
  offset: number;
  bands: PanelBand[];
}
export interface Design {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  panelPattern?: PanelPattern;
  pockets?: PanelPocket[];
  title?: string;
  panel: Panel;
  parts: Component[];
  groups: ComponentGroup[];
}
interface LayoutReference {
  url: string;
  pitchX: number;
  pitchY: number;
  top: Point[];
  bottom: Point[];
}
interface LayoutPreset {
  label: string;
  description: string;
  counts?: number[];
  reference?: LayoutReference;
  conceptSource?: { url: string; label: string; note: string };
  previewRoles?: readonly string[];
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isComponentKind = (value: unknown): value is ComponentKind =>
  typeof value === 'string' && Object.hasOwn(PART_TYPES, value);
function at<T>(items: readonly T[], index: number): T {
  const value = items[index];
  if (value === undefined) throw Error('Unexpected geometry index');
  return value;
}

// Geometry is stored in inches, independent of screen zoom and display units.
export const PART_TYPES = Object.freeze({
  stick: { label: 'Joystick', diameter: 2.2, hole: 1.125, color: '#17191c' },
  button: { label: 'Action button', diameter: 1.32, hole: 1.125, color: '#bd252b' },
  auxiliary: { label: 'Auxiliary button', diameter: 1.32, hole: 1.125, color: '#f2f0e9' },
  // Illustrative visible sizes only; never infer mounting bores.
  trackball: { label: 'Trackball', diameter: 3, hole: null, color: '#f2f0e9' },
  spinner: { label: 'Spinner', diameter: 1.5, hole: null, color: '#74777d' },
});
export function isDeckControl(kind: ComponentKind): boolean {
  return kind === 'trackball' || kind === 'spinner';
}

export function isButtonControl(kind: ComponentKind): boolean {
  return kind === 'button' || kind === 'auxiliary';
}

export function planningDiameter(part: Component): number {
  return Math.max(part.diameter, part.hole ?? 0);
}

export function faceScale(kind: ComponentKind): number {
  return isDeckControl(kind) ? 1 : kind === 'stick' ? 0.59 : 0.79;
}

// Original geometric symbols in a normalized 24-unit face. Only these
// trusted paths are rendered; imported IDs never become SVG markup.
type LegendSymbol = readonly [label: string, path: string, filled?: true];
// Familiar public-information person pictogram convention; original compact
// path, repeated at identical scale. See docs/ARTWORK-CREDITS.md.
function playerSymbol(count: number): LegendSymbol {
  const glyph =
    'a1 1 0 1 1 0 2a1 1 0 1 1 0-2zm-1.5 2.7h3l1 1v2.6h-1v-2h-.25v4.7h-1v-3h-.5v3h-1v-4.7h-.25v2h-1v-2.6z';
  return [
    'Player ' + count,
    Array.from({ length: count }, (_, i) => 'M' + (i - (count - 1) / 2) * 6 + ' -4.5' + glyph).join(
      '',
    ),
    true,
  ];
}
const LEGEND_SYMBOLS: Readonly<Record<string, LegendSymbol>> = Object.freeze({
  play: ['Start / play', 'M-4 -7L7 0L-4 7Z'],
  coin: ['Coin', 'M0 -7A7 7 0 1 0 0 7A7 7 0 1 0 0 -7M0 -4V4'],
  'player-one': playerSymbol(1),
  'player-two': playerSymbol(2),
  'player-three': playerSymbol(3),
  'player-four': playerSymbol(4),
  home: ['Home', 'M-8 -1L0 -8L8 -1M-5 -3V7H5V-3M-2 7V2H2V7'],
  guide: ['Guide', 'M0 -8L2 -2L8 0L2 2L0 8L-2 2L-8 0L-2 -2Z'],
  share: ['Share', 'M-7 1V7H7V1M0 3V-8M-4 -4L0 -8L4 -4'],
  view: ['View', 'M-8 -4H3V7H-8ZM-3 -8H8V3H5'],
  select: ['Select', 'M-8 -5H8V5H-8ZM-3 0H3'],
  pause: ['Pause', 'M-5 -7V7M5 -7V7'],
  menu: ['Menu', 'M-7 -5H7M-7 0H7M-7 5H7'],
  exit: ['Exit', 'M0 -7H-7V7H0M-2 0H8M4 -4L8 0L4 4'],
  up: ['Up arrow', 'M0 7V-7M-6 -1L0 -7L6 -1'],
  down: ['Down arrow', 'M0 -7V7M-6 1L0 7L6 1'],
  left: ['Left arrow', 'M7 0H-7M-1 -6L-7 0L-1 6'],
  right: ['Right arrow', 'M-7 0H7M1 -6L7 0L1 6'],
  plus: ['Plus', 'M-7 0H7M0 -7V7'],
  minus: ['Minus', 'M-7 0H7'],
  'volume-up': ['Volume up', 'M-8 -3H-5L-1 -7V7L-5 3H-8ZM2 0H8M5 -3V3'],
  'volume-down': ['Volume down', 'M-8 -3H-5L-1 -7V7L-5 3H-8ZM2 0H8'],
  power: ['Power', 'M0 -8V0M-4 -5A7 7 0 1 0 4 -5'],
  service: [
    'Service / settings',
    'M-2 -7H2L3 -4L6 -4L8 0L6 3H3L2 7H-2L-3 3H-6L-8 0L-6 -4H-3ZM0 -2A2 2 0 1 0 0 2A2 2 0 1 0 0 -2',
  ],
  square: ['Square', 'M-7 -7H7V7H-7Z'],
  triangle: ['Triangle', 'M0 -8L8 6H-8Z'],
  circle: ['Circle', 'M0 -7A7 7 0 1 0 0 7A7 7 0 1 0 0 -7Z'],
  cross: ['Cross', 'M-6 -6L6 6M6 -6L-6 6'],
  capture: ['Capture', 'M-8 -8H8V8H-8ZM0 -4A4 4 0 1 0 0 4A4 4 0 1 0 0 -4Z'],
  touchpad: ['Touchpad click', 'M-9 -6H9V6H-9ZM-5 -3H5'],
  create: ['Create', 'M-6 -7L-3 -3M0 -9V-4M6 -7L3 -3M-7 1H7V7H-7Z'],
  mute: ['Mute', 'M-7 -3H-3L1 -7V7L-3 3H-7ZM4 -3L9 3M9 -3L4 3'],
});

export function legendSymbols(): { id: string; label: string }[] {
  return Object.entries(LEGEND_SYMBOLS).map(([id, symbol]) => ({ id, label: symbol[0] }));
}

function findLegend(id: string): LegendSymbol | undefined {
  return Object.hasOwn(LEGEND_SYMBOLS, id) ? LEGEND_SYMBOLS[id] : undefined;
}

function normalizeLegend(value: unknown): ButtonLegend {
  if (!isRecord(value)) throw Error('Invalid button legend');
  const ink = value['ink'];
  if (ink !== 'auto' && ink !== 'black' && ink !== 'white') throw Error('Invalid legend ink');
  if (value['kind'] === 'icon') {
    const id = value['id'];
    if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 40)
      throw Error('Invalid legend symbol');
    return { kind: 'icon', id, ink };
  }
  const text = value['text'];
  if (
    value['kind'] !== 'text' ||
    typeof text !== 'string' ||
    !/^[ -~]{1,8}$/.test(text) ||
    !text.trim()
  )
    throw Error('Enter 1 to 8 printable ASCII characters for a button legend.');
  return { kind: 'text', text, ink };
}

// Choose the higher WCAG contrast against the actual face color, not the
// interface theme. User-selected black or white remains explicit.
export function legendColor(part: Component): string {
  if (part.legend?.ink === 'black') return '#000000';
  if (part.legend?.ink === 'white') return '#ffffff';
  const channels = [1, 3, 5]
    .map((i) => parseInt(part.color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * at(channels, 0) + 0.7152 * at(channels, 1) + 0.0722 * at(channels, 2);
  return luminance > Math.sqrt(0.05 * 1.05) - 0.05 ? '#000000' : '#ffffff';
}

export type LegendArtwork =
  | { kind: 'path'; path: string; color: string; filled?: true }
  | { kind: 'text'; text: string; size: number; color: string };

export function legendArtwork(part: Component): LegendArtwork | undefined {
  const legend = part.legend;
  if (!legend || !isButtonControl(part.kind)) return undefined;
  const color = legendColor(part);
  if (legend.kind === 'text')
    return { kind: 'text', text: legend.text, size: Math.min(8, 16 / legend.text.length), color };
  const symbol = findLegend(legend.id);
  return symbol
    ? {
        kind: 'path',
        path: symbol[1],
        color,
        ...(symbol[2] ? { filled: true } : {}),
      }
    : undefined;
}

export function legendDescription(part: Component): string | undefined {
  const legend = part.legend;
  if (!legend) return undefined;
  return legend.kind === 'text'
    ? legend.text
    : (findLegend(legend.id)?.[0] ?? 'Unknown symbol (' + legend.id + ')');
}

export function setButtonLegend(
  design: Design,
  partId: string,
  legend: ButtonLegend | undefined,
): Design {
  const part = design.parts.find((p) => p.id === partId);
  if (!part || !isButtonControl(part.kind)) throw Error('Select a button to edit its face legend.');
  return normalizeDesign({
    ...design,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      if (legend === undefined) delete next.legend;
      else next.legend = legend;
      return next;
    }),
  });
}

export const COLORS = [
  '#17191c',
  '#bd252b',
  '#e87722',
  '#f6c744',
  '#38a66b',
  '#287cc6',
  '#7449a8',
  '#d75d96',
  '#f2f0e9',
  '#74777d',
];
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const round = (v: number): number => Math.round(v * 10000) / 10000;
const number = (v: unknown, min: number, max: number, label: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new Error('Invalid ' + label);
  return v;
};
const color = (v: unknown): string => {
  if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error('Invalid color');
  return v.toLowerCase();
};
function normalizePanelPattern(raw: unknown): PanelPattern {
  if (
    !isRecord(raw) ||
    raw['kind'] !== 'bands' ||
    Object.keys(raw).some((k) => !['kind', 'background', 'angle', 'offset', 'bands'].includes(k)) ||
    !Array.isArray(raw['bands']) ||
    raw['bands'].length < 1 ||
    raw['bands'].length > 6
  )
    throw Error('Invalid panel pattern.');
  const angle = number(raw['angle'], 0, 180, 'band angle');
  if (angle === 180) throw Error('Band angle must be less than 180 degrees.');
  const bands: unknown[] = raw['bands'];
  return {
    kind: 'bands',
    ...(raw['background'] === undefined ? {} : { background: color(raw['background']) }),
    angle,
    offset: number(raw['offset'], -60, 60, 'band offset'),
    bands: bands.map((b) => {
      if (
        !isRecord(b) ||
        Object.keys(b).some((k) => !['color', 'width', 'gap', 'opacity'].includes(k))
      )
        throw Error('Invalid pattern band.');
      return {
        color: color(b['color']),
        width: number(b['width'], 0.125, 24, 'band width'),
        gap: number(b['gap'], 0, 24, 'band gap'),
        opacity: number(b['opacity'], 0, 1, 'band opacity'),
      };
    }),
  };
}
export function setPanelPattern(design: Design, pattern: PanelPattern | undefined): Design {
  const next = { ...design };
  if (pattern) {
    next.version = 7;
    next.panelPattern = pattern;
  } else delete next.panelPattern;
  return normalizeDesign(next);
}
// Shared physical repeat tile. Positive angle rotates vertical bands clockwise;
// offset is measured along the rotated horizontal (normal) axis.
export function panelPatternTile(design: Design) {
  const pattern = design.panelPattern;
  if (!pattern) return undefined;
  let x = 0;
  const rects = pattern.bands.map((b) => {
    const r = { x, width: b.width, color: b.color, opacity: b.opacity };
    x += b.width + b.gap;
    return r;
  });
  return {
    width: x,
    transform: 'rotate(' + pattern.angle + ') translate(' + pattern.offset + ' 0)',
    rects: [
      { x: 0, width: x, color: pattern.background ?? design.panel.color, opacity: 1 },
      ...rects,
    ],
  };
}
const hasControlCharacters = (v: string): boolean =>
  Array.from(v).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
const name = (v: unknown, max = 60): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > max || hasControlCharacters(v))
    throw new Error('Invalid label');
  return v;
};
const id = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(v)) throw new Error('Invalid part ID');
  return v;
};
export function createPart(
  kind: ComponentKind,
  partId: string,
  x: number,
  y: number,
  label?: string,
): Component {
  const type = PART_TYPES[kind];
  if (!Object.hasOwn(PART_TYPES, kind)) throw new Error('Unknown component');
  return {
    id: partId,
    kind,
    label: label ?? type.label,
    x,
    y,
    diameter: type.diameter,
    hole: type.hole,
    color: type.color,
    rim: '#17191c',
  };
}
export function defaultDesign(): Design {
  const parts = [createPart('stick', 'stick', 4.25, 6.1)];
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 3; col++) {
      const n = row * 3 + col + 1;
      parts.push({
        ...createPart(
          'button',
          'b' + n,
          round(9.4 + 1.7 * col),
          round(5.1 + 1.65 * row + at([0.35, 0, 0.15], col)),
          'Button ' + n,
        ),
        color: row === 0 ? '#17191c' : '#bd252b',
      });
    }
  parts.push(
    createPart('auxiliary', 'coin', 7.95, 2.2, 'Coin'),
    createPart('auxiliary', 'start', 9.95, 2.2, 'Start'),
  );
  return {
    version: 1,
    panel: {
      width: 18,
      depth: 12,
      thickness: 0.75,
      radius: 0.25,
      color: '#b04b2c',
      trim: '#17191c',
    },
    parts,
    groups: [],
  };
}
function normalizeUnderside(raw: unknown): UndersideEnvelope {
  if (!isRecord(raw)) throw Error('Invalid underside envelope');
  return {
    width: number(raw['width'], 0.125, 60, 'underside width'),
    depth: number(raw['depth'], 0.125, 60, 'underside depth'),
    offsetX: number(raw['offsetX'], -60, 60, 'underside X offset'),
    offsetY: number(raw['offsetY'], -60, 60, 'underside Y offset'),
    height: raw['height'] === null ? null : number(raw['height'], 0.01, 60, 'underside height'),
  };
}

export function setUndersideEnvelope(
  design: Design,
  partId: string,
  envelope: UndersideEnvelope | undefined,
): Design {
  if (!design.parts.some((p) => p.id === partId)) throw Error('Unknown component');
  return normalizeDesign({
    ...design,
    version: envelope === undefined || design.version >= 2 ? design.version : 2,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      if (envelope === undefined) delete next.underside;
      else next.underside = envelope;
      return next;
    }),
  });
}

// A concentric blind pocket is separate from the through-opening. Keep
// invalid interference visible for review rather than silently move cuts.
export function setRecessPocket(
  design: Design,
  partId: string,
  pocket: RecessPocket | undefined,
): Design {
  if (!design.parts.some((p) => p.id === partId)) throw Error('Unknown component');
  return normalizeDesign({
    ...design,
    version:
      pocket?.offset && design.version < 5
        ? 5
        : pocket === undefined || design.version >= 2
          ? design.version
          : 2,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      if (pocket === undefined) delete next.recess;
      else next.recess = pocket;
      return next;
    }),
  });
}

export function recessCenter(part: Component): { x: number; y: number } {
  return { x: part.x + (part.recess?.offset?.x ?? 0), y: part.y + (part.recess?.offset?.y ?? 0) };
}
export function recessProjection(design: Design): { affected: Set<string>; warnings: string[] } {
  const affected = new Set<string>(),
    warnings: string[] = [];
  const { width, depth, radius } = design.panel;
  for (const p of design.parts) {
    if (!p.recess) continue;
    const r = p.recess.diameter / 2,
      center = recessCenter(p);
    const qx = Math.abs(center.x - width / 2) - (width / 2 - radius),
      qy = Math.abs(center.y - depth / 2) - (depth / 2 - radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    if (distance + r >= -1e-7) {
      affected.add(p.id);
      warnings.push(p.label + ' recess touches or extends beyond the panel outline.');
    }
    for (const other of design.parts) {
      if (other.id === p.id) continue;
      const otherDiameter = other.recess?.diameter ?? other.hole ?? other.diameter;
      const otherCenter = recessCenter(other);
      if (
        Math.hypot(center.x - otherCenter.x, center.y - otherCenter.y) <=
        r + otherDiameter / 2 + 1e-7
      ) {
        affected.add(p.id);
        affected.add(other.id);
        if (!other.recess || p.id < other.id)
          warnings.push(
            p.label +
              ' recess / ' +
              other.label +
              (other.recess ? ' recess' : other.hole === null ? ' (opening unknown)' : ' opening') +
              ' overlap or touch.',
          );
      }
    }
  }
  return { affected, warnings };
}

function normalizeMounts(
  raw: unknown,
  version: Design['version'],
  thickness: number,
): MountingHole[] {
  if (version < 3 || !Array.isArray(raw) || raw.length > 16)
    throw Error('Mounting holes require design version 3 (at most 16 per control).');
  const rows: unknown[] = raw;
  return rows.map((m) => {
    if (
      !isRecord(m) ||
      Object.keys(m).some(
        (k) => !['kind', 'diameter', 'offsetX', 'offsetY', 'depth', 'slot'].includes(k),
      )
    )
      throw Error('Invalid mounting hole');
    const diameter = number(m['diameter'], 0.02, 8, 'mounting diameter or width');
    let slot: MountingHole['slot'];
    if (Object.hasOwn(m, 'slot')) {
      const rawSlot = m['slot'];
      if (!isRecord(rawSlot) || Object.keys(rawSlot).some((k) => k !== 'length' && k !== 'angle'))
        throw Error('Invalid slot geometry');
      const length = number(rawSlot['length'], 0.02, 12, 'slot length'),
        angle = number(rawSlot['angle'], 0, 180, 'slot angle');
      if (length <= diameter) throw Error('Slot overall length must exceed its width.');
      if (angle === 180) throw Error('Slot angle must be less than 180 degrees.');
      slot = { length, angle };
    }
    const base = {
      diameter,
      ...(slot === undefined ? {} : { slot }),
      offsetX: number(m['offsetX'], -60, 60, 'mounting X offset'),
      offsetY: number(m['offsetY'], -60, 60, 'mounting Y offset'),
    };
    if (m['kind'] === 'through' && !Object.hasOwn(m, 'depth')) return { ...base, kind: 'through' };
    if (m['kind'] === 'blind') {
      const depth = number(m['depth'], 0.001, 2, 'blind hole depth');
      if (depth >= thickness)
        throw Error('Blind hole depth must be less than full panel thickness.');
      return { ...base, kind: 'blind', depth };
    }
    throw Error('Invalid mounting operation or depth.');
  });
}

export function setMountingHoles(design: Design, partId: string, mounts: MountingHole[]): Design {
  if (!design.parts.some((p) => p.id === partId)) throw Error('Unknown component');
  return normalizeDesign({
    ...design,
    version: mounts.length && design.version < 3 ? 3 : design.version,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      if (mounts.length) next.mounts = mounts;
      else delete next.mounts;
      return next;
    }),
  });
}
export interface ProjectedMount {
  partId: string;
  index: number;
  label: string;
  x: number;
  y: number;
  hole: MountingHole;
}
export function projectedMounts(design: Design): ProjectedMount[] {
  return design.parts.flatMap((p) =>
    (p.mounts ?? []).map((hole, index) => ({
      partId: p.id,
      index,
      label: p.label + (hole.slot ? ' mounting slot ' : ' mounting hole ') + (index + 1),
      x: p.x + hole.offsetX,
      y: p.y + hole.offsetY,
      hole,
    })),
  );
}
// All circular and capsule operations use the same swept-disc geometry.
// X points right; positive Y and clockwise angles point toward the player.
interface Capsule {
  a: Point;
  b: Point;
  radius: number;
}
export function mountingCapsule(m: ProjectedMount): Capsule {
  const radius = m.hole.diameter / 2,
    slot = m.hole.slot;
  const half = slot ? (slot.length - m.hole.diameter) / 2 : 0;
  const radians = ((slot?.angle ?? 0) * Math.PI) / 180,
    dx = half * Math.cos(radians),
    dy = half * Math.sin(radians);
  return { a: [m.x - dx, m.y - dy], b: [m.x + dx, m.y + dy], radius };
}
function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    sq = dx * dx + dy * dy;
  const t = sq === 0 ? 0 : clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / sq, 0, 1);
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function segmentDistance(a: Capsule, b: Capsule): number {
  const cross = (p: Point, q: Point, r: Point) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  // For proper crossings the closest points are both in the interiors.
  // Endpoint distances handle collinear, degenerate and touching segments.
  if (
    cross(a.a, a.b, b.a) * cross(a.a, a.b, b.b) < 0 &&
    cross(b.a, b.b, a.a) * cross(b.a, b.b, a.b) < 0
  )
    return 0;
  return Math.min(
    pointSegmentDistance(a.a, b.a, b.b),
    pointSegmentDistance(a.b, b.a, b.b),
    pointSegmentDistance(b.a, a.a, a.b),
    pointSegmentDistance(b.b, a.a, a.b),
  );
}
export function mountingPath(m: ProjectedMount): string | undefined {
  if (!m.hole.slot) return undefined;
  const { a, b, radius: r } = mountingCapsule(m);
  const angle = (m.hole.slot.angle * Math.PI) / 180,
    nx = -Math.sin(angle) * r,
    ny = Math.cos(angle) * r;
  // Quarter-circle arcs avoid the numerical sensitivity of antipodal
  // semicircle endpoints. The bounds and collision checks use the exact
  // swept disc; rendering precision is not a machining tolerance.
  const f = (v: number) => v.toFixed(10);
  const point = (p: Point, side: number) => f(p[0] + side * nx) + ' ' + f(p[1] + side * ny);
  const tip = (p: Point, side: number) =>
    f(p[0] + side * Math.cos(angle) * r) + ' ' + f(p[1] + side * Math.sin(angle) * r);
  const arc = ' A ' + f(r) + ' ' + f(r) + ' 0 0 0 ';
  return (
    'M ' +
    point(a, 1) +
    ' L ' +
    point(b, 1) +
    arc +
    tip(b, 1) +
    arc +
    point(b, -1) +
    ' L ' +
    point(a, -1) +
    arc +
    tip(a, -1) +
    arc +
    point(a, 1) +
    ' Z'
  );
}
export function mountingProjection(design: Design): { affected: Set<string>; warnings: string[] } {
  const holes = projectedMounts(design),
    affected = new Set<string>(),
    warnings: string[] = [];
  let omitted = 0;
  const add = (m: ProjectedMount, otherId: string, message: string) => {
    affected.add(m.partId);
    affected.add(otherId);
    if (warnings.length < 100) warnings.push(message);
    else omitted++;
  };
  const { width, depth, radius } = design.panel;
  const capsules = holes.map(mountingCapsule);
  const outside = (p: Point, r: number) => {
    const qx = Math.abs(p[0] - width / 2) - (width / 2 - radius),
      qy = Math.abs(p[1] - depth / 2) - (depth / 2 - radius);
    return (
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius + r >=
      -1e-7
    );
  };
  for (const [i, m] of holes.entries()) {
    const capsule = at(capsules, i),
      r = capsule.radius;
    // Eroded rounded panel is convex, so both end-disc centers must fit.
    if (outside(capsule.a, r) || outside(capsule.b, r))
      add(m, m.partId, m.label + ' touches or extends beyond the panel outline.');
    for (const p of design.parts) {
      if (p.id === m.partId && p.hole === null)
        add(m, p.id, m.label + ': primary opening unknown; confirm separation.');
      const size = p.recess?.diameter ?? p.hole ?? p.diameter;
      const center = recessCenter(p);
      if (pointSegmentDistance([center.x, center.y], capsule.a, capsule.b) <= r + size / 2 + 1e-7)
        add(
          m,
          p.id,
          m.label +
            ' / ' +
            p.label +
            (p.recess ? ' recess' : p.hole === null ? ' (unknown opening envelope)' : ' opening') +
            ' overlap or touch.',
        );
    }
    for (let j = i + 1; j < holes.length; j++) {
      const other = at(holes, j),
        otherCapsule = at(capsules, j);
      if (segmentDistance(capsule, otherCapsule) <= r + otherCapsule.radius + 1e-7)
        add(m, other.partId, m.label + ' / ' + other.label + ' overlap or touch.');
    }
  }
  if (omitted)
    warnings.push(omitted + ' additional mounting conflicts; review all measured operations.');
  return { affected, warnings };
}
function normalizePanelPockets(
  raw: unknown,
  version: Design['version'],
  panel: Panel,
  groupIds: Set<string>,
): PanelPocket[] {
  if (raw === undefined) return [];
  if (version < 4 || !Array.isArray(raw) || raw.length > 100)
    throw Error('Panel pockets require design version 4 (at most 100).');
  const ids = new Set<string>(),
    owners = new Set<string>(),
    rows: unknown[] = raw;
  return rows.map((row) => {
    if (
      !isRecord(row) ||
      Object.keys(row).some(
        (k) =>
          !['id', 'label', 'x', 'y', 'width', 'height', 'radius', 'depth', 'groupId'].includes(k),
      )
    )
      throw Error('Invalid panel pocket');
    const pocketId = id(row['id']),
      groupId = row['groupId'];
    if (ids.has(pocketId)) throw Error('Duplicate panel pocket ID');
    ids.add(pocketId);
    if (groupId !== undefined) {
      if (typeof groupId !== 'string' || !groupIds.has(groupId) || owners.has(groupId))
        throw Error('Invalid or duplicate pocket group');
      owners.add(groupId);
    }
    const width = number(row['width'], 0.125, 60, 'pocket width'),
      height = number(row['height'], 0.125, 60, 'pocket height');
    const depth = number(row['depth'], 0.001, 2, 'pocket depth');
    if (depth >= panel.thickness) throw Error('Pocket depth must be less than panel thickness.');
    return {
      id: pocketId,
      label: name(row['label']),
      x: number(row['x'], -200, 200, 'pocket X'),
      y: number(row['y'], -200, 200, 'pocket Y'),
      width,
      height,
      radius: number(row['radius'], 0, Math.min(width, height) / 2, 'pocket corner radius'),
      depth,
      ...(groupId === undefined ? {} : { groupId }),
    };
  });
}
export function setPanelPockets(design: Design, pockets: PanelPocket[]): Design {
  return normalizeDesign({
    ...design,
    version: pockets.length && design.version < 4 ? 4 : design.version,
    ...(pockets.length || design.version >= 4 ? { pockets } : {}),
  });
}
type RoundedOutline = Pick<PanelPocket, 'x' | 'y' | 'width' | 'height' | 'radius'>;
export function outlineDistance(o: RoundedOutline, p: Point): number {
  const qx = Math.abs(p[0] - o.x) - (o.width / 2 - o.radius),
    qy = Math.abs(p[1] - o.y) - (o.height / 2 - o.radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - o.radius;
}
export function outlineCore(o: RoundedOutline): Point[] {
  const dx = o.width / 2 - o.radius,
    dy = o.height / 2 - o.radius;
  return [
    [o.x - dx, o.y - dy],
    [o.x + dx, o.y - dy],
    [o.x + dx, o.y + dy],
    [o.x - dx, o.y + dy],
  ];
}
export function roundedTouch(a: RoundedOutline, b: RoundedOutline): boolean {
  const dx = Math.max(0, Math.abs(a.x - b.x) - (a.width / 2 - a.radius) - (b.width / 2 - b.radius));
  const dy = Math.max(
    0,
    Math.abs(a.y - b.y) - (a.height / 2 - a.radius) - (b.height / 2 - b.radius),
  );
  return Math.hypot(dx, dy) <= a.radius + b.radius + 1e-7;
}
function capsuleTouchesPocket(c: Capsule, p: PanelPocket): boolean {
  const dx = p.width / 2 - p.radius,
    dy = p.height / 2 - p.radius;
  if ([c.a, c.b].some((a) => Math.abs(a[0] - p.x) <= dx && Math.abs(a[1] - p.y) <= dy)) return true;
  const points = outlineCore(p);
  return points.some(
    (a, i) =>
      segmentDistance(c, { a, b: at(points, (i + 1) % 4), radius: 0 }) <=
      c.radius + p.radius + 1e-7,
  );
}
export function panelPocketFits(pocket: PanelPocket, panel: Panel): boolean {
  const outline = {
    x: panel.width / 2,
    y: panel.depth / 2,
    width: panel.width,
    height: panel.depth,
    radius: panel.radius,
  };
  return outlineCore(pocket).every(
    (point) => outlineDistance(outline, point) + pocket.radius < -1e-7,
  );
}
export function panelPocketProjection(design: Design): {
  affected: Set<string>;
  conflicts: Set<string>;
  coverage: Map<string, PanelPocket>;
  warnings: string[];
} {
  const affected = new Set<string>(),
    conflicts = new Set<string>(),
    coverage = new Map<string, PanelPocket>(),
    warnings: string[] = [];
  const pockets = design.pockets ?? [];
  if (!pockets.length) return { affected, conflicts, coverage, warnings };
  const mounts = projectedMounts(design);
  let omitted = 0;
  const warn = (p: PanelPocket, message: string) => {
    conflicts.add(p.id);
    if (warnings.length < 100) warnings.push(message);
    else omitted++;
  };
  for (const [i, p] of pockets.entries()) {
    const owner = design.groups.find((g) => g.id === p.groupId);
    if (!panelPocketFits(p, design.panel))
      warn(p, p.label + ' pocket touches or extends beyond the panel outline.');
    for (const other of pockets.slice(i + 1))
      if (roundedTouch(p, other)) {
        conflicts.add(other.id);
        warn(p, p.label + ' / ' + other.label + ' pockets overlap or touch.');
      }
    for (const b of design.parts) {
      const distance = outlineDistance(p, [b.x, b.y]),
        r = (b.hole ?? b.diameter) / 2;
      const center = recessCenter(b);
      if (b.recess && outlineDistance(p, [center.x, center.y]) <= b.recess.diameter / 2 + 1e-7) {
        affected.add(b.id);
        warn(p, p.label + ' pocket / ' + b.label + ' individual recess overlap or touch.');
      }
      if (distance > r + 1e-7) continue;
      if (b.hole === null || distance + r >= -1e-7 || (owner && !owner.members.includes(b.id))) {
        affected.add(b.id);
        warn(
          p,
          p.label +
            ' pocket / ' +
            b.label +
            ' ' +
            (b.hole === null
              ? 'opening unknown'
              : owner && !owner.members.includes(b.id)
                ? 'not a group member'
                : 'opening not fully contained') +
            '.',
        );
      } else {
        const prior = coverage.get(b.id);
        if (prior) {
          conflicts.add(prior.id);
          warn(p, b.label + ' has overlapping pocket coverage.');
        }
        coverage.set(b.id, p);
      }
    }
    for (const m of mounts)
      if (capsuleTouchesPocket(mountingCapsule(m), p)) {
        affected.add(m.partId);
        warn(p, p.label + ' pocket / ' + m.label + ' overlap or touch.');
      }
  }
  for (const [partId, pocket] of coverage) if (conflicts.has(pocket.id)) affected.add(partId);
  if (omitted)
    warnings.push(omitted + ' additional panel pocket conflicts; review the measured geometry.');
  return { affected, conflicts, coverage, warnings };
}
export function machiningProjection(design: Design): {
  affected: Set<string>;
  warnings: string[];
  coverage: Map<string, PanelPocket>;
} {
  const recess = recessProjection(design),
    mounts = mountingProjection(design),
    pockets = panelPocketProjection(design);
  return {
    affected: new Set([...recess.affected, ...mounts.affected, ...pockets.affected]),
    warnings: [...recess.warnings, ...mounts.warnings, ...pockets.warnings],
    coverage: pockets.coverage,
  };
}

// This is a local geometric web thickness only, not retention, strength,
// or layered-panel qualification. Conflicting operations withhold the value.
export function mountingThickness(
  design: Design,
  part: Component,
  projection = machiningProjection(design),
): number | null {
  if (projection.affected.has(part.id)) return null;
  return (
    design.panel.thickness - (part.recess?.depth ?? projection.coverage.get(part.id)?.depth ?? 0)
  );
}

export function setMountingPlate(
  design: Design,
  partId: string,
  plate: MountingPlate | undefined,
): Design {
  if (!design.parts.some((p) => p.id === partId)) throw Error('Unknown component');
  return normalizeDesign({
    ...design,
    version: plate && design.version < 6 ? 6 : design.version,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      if (plate) next.plate = plate;
      else delete next.plate;
      return next;
    }),
  });
}
function normalizePlate(raw: unknown, version: Design['version']): MountingPlate {
  if (
    version < 6 ||
    !isRecord(raw) ||
    Object.keys(raw).some(
      (k) => !['width', 'depth', 'offsetX', 'offsetY', 'angle', 'thickness'].includes(k),
    )
  )
    throw Error('Mounting plates require design version 6 and measured rectangular geometry.');
  const angle = number(raw['angle'], 0, 180, 'plate orientation');
  if (angle === 180) throw Error('Plate orientation must be less than 180 degrees.');
  return {
    width: number(raw['width'], 0.125, 60, 'plate width'),
    depth: number(raw['depth'], 0.125, 60, 'plate depth'),
    offsetX: number(raw['offsetX'], -60, 60, 'plate X offset'),
    offsetY: number(raw['offsetY'], -60, 60, 'plate Y offset'),
    angle,
    thickness:
      raw['thickness'] === null ? null : number(raw['thickness'], 0.001, 2, 'plate thickness'),
  };
}
interface PlateRectangle {
  x: number;
  y: number;
  width: number;
  depth: number;
  angle: number;
}
function plateAxes(angle: number): Point[] {
  const a = (angle * Math.PI) / 180;
  return [
    [Math.cos(a), Math.sin(a)],
    [-Math.sin(a), Math.cos(a)],
  ];
}
function rectangleCorners(r: PlateRectangle): Point[] {
  const u = at(plateAxes(r.angle), 0),
    v = at(plateAxes(r.angle), 1);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => [
    r.x + (((sx ?? 0) * r.width) / 2) * u[0] + (((sy ?? 0) * r.depth) / 2) * v[0],
    r.y + (((sx ?? 0) * r.width) / 2) * u[1] + (((sy ?? 0) * r.depth) / 2) * v[1],
  ]);
}
function platesTouch(a: PlateRectangle, b: PlateRectangle): boolean {
  const ap = rectangleCorners(a),
    bp = rectangleCorners(b);
  return [...plateAxes(a.angle), ...plateAxes(b.angle)].every(([x, y]) => {
    const av = ap.map((p) => p[0] * x + p[1] * y),
      bv = bp.map((p) => p[0] * x + p[1] * y);
    return Math.max(...av) + 1e-7 >= Math.min(...bv) && Math.max(...bv) + 1e-7 >= Math.min(...av);
  });
}
function plateTouchesCircle(p: PlateRectangle, x: number, y: number, r: number): boolean {
  const [u, v] = plateAxes(p.angle);
  if (!u || !v) throw Error('Missing plate axes');
  const dx = x - p.x,
    dy = y - p.y;
  return (
    Math.hypot(
      Math.max(0, Math.abs(dx * u[0] + dy * u[1]) - p.width / 2),
      Math.max(0, Math.abs(dx * v[0] + dy * v[1]) - p.depth / 2),
    ) <=
    r + 1e-7
  );
}
export interface ProjectedPlate extends PlateRectangle {
  partId: string;
  label: string;
  points: Point[];
  thickness: number | null;
  conflict: boolean;
}
export function plateProjection(design: Design): { plates: ProjectedPlate[]; warnings: string[] } {
  const plates = design.parts.flatMap((p): ProjectedPlate[] => {
    if (!p.plate) return [];
    const r = {
      x: p.x + p.plate.offsetX,
      y: p.y + p.plate.offsetY,
      width: p.plate.width,
      depth: p.plate.depth,
      angle: p.plate.angle,
    };
    return [
      {
        ...r,
        partId: p.id,
        label: p.label,
        points: rectangleCorners(r),
        thickness: p.plate.thickness,
        conflict: false,
      },
    ];
  });
  const warnings: string[] = [];
  const panel = {
    x: design.panel.width / 2,
    y: design.panel.depth / 2,
    width: design.panel.width,
    height: design.panel.depth,
    radius: design.panel.radius,
  };
  const warn = (p: ProjectedPlate, message: string) => {
    p.conflict = true;
    warnings.push(message);
  };
  for (const [i, p] of plates.entries()) {
    if (p.points.some((point) => outlineDistance(panel, point) >= -1e-7))
      warn(p, p.label + ' mounting plate touches or extends beyond the panel outline.');
    for (const other of plates.slice(i + 1))
      if (platesTouch(p, other)) {
        other.conflict = true;
        warn(p, p.label + ' / ' + other.label + ' mounting plates overlap or touch in projection.');
      }
    for (const b of design.parts) {
      if (b.id === p.partId) continue;
      if (plateTouchesCircle(p, b.x, b.y, (b.hole ?? b.diameter) / 2))
        warn(
          p,
          p.label +
            ' mounting plate / ' +
            b.label +
            (b.hole === null ? ' unknown opening envelope' : ' opening') +
            ' overlap or touch in projection.',
        );
      if (
        b.underside &&
        platesTouch(p, {
          x: b.x + b.underside.offsetX,
          y: b.y + b.underside.offsetY,
          width: b.underside.width,
          depth: b.underside.depth,
          angle: 0,
        })
      )
        warn(
          p,
          p.label +
            ' mounting plate / ' +
            b.label +
            ' underside envelope overlap or touch in projection.',
        );
    }
  }
  return { plates, warnings };
}
export interface UndersideRectangle {
  partId: string;
  label: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number | null;
  conflict: boolean;
}

export function undersideProjection(design: Design): {
  rectangles: UndersideRectangle[];
  missing: number;
  unknownHeight: number;
  warnings: string[];
} {
  const rectangles = design.parts.flatMap((p): UndersideRectangle[] => {
    const u = p.underside;
    return u
      ? [
          {
            partId: p.id,
            label: p.label,
            x: p.x + u.offsetX - u.width / 2,
            y: p.y + u.offsetY - u.depth / 2,
            width: u.width,
            depth: u.depth,
            height: u.height,
            conflict: false,
          },
        ]
      : [];
  });
  const warnings: string[] = [];
  const { width, depth, radius } = design.panel;
  // A rectangle lies within the convex rounded panel only if every corner
  // lies within it. This checks the panel outline, not enclosure walls.
  const outside = (x: number, y: number): boolean => {
    const qx = Math.abs(x - width / 2) - (width / 2 - radius);
    const qy = Math.abs(y - depth / 2) - (depth / 2 - radius);
    return (
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius > 1e-7
    );
  };
  for (const r of rectangles) {
    if ([r.x, r.x + r.width].some((x) => [r.y, r.y + r.depth].some((y) => outside(x, y)))) {
      r.conflict = true;
      warnings.push(r.label + ' underside envelope extends beyond the panel outline.');
    }
  }
  for (let i = 0; i < rectangles.length; i++)
    for (let j = i + 1; j < rectangles.length; j++) {
      const a = at(rectangles, i),
        b = at(rectangles, j);
      // Touching footprints have no demonstrated clearance. Height is not
      // used to excuse overlap: no vertical interval/stack is modeled.
      if (
        a.x <= b.x + b.width + 1e-7 &&
        b.x <= a.x + a.width + 1e-7 &&
        a.y <= b.y + b.depth + 1e-7 &&
        b.y <= a.y + a.depth + 1e-7
      ) {
        a.conflict = true;
        b.conflict = true;
        warnings.push(
          a.label + ' / ' + b.label + ' underside envelopes overlap or touch in projection.',
        );
      }
    }
  return {
    rectangles,
    missing: design.parts.length - rectangles.length,
    unknownHeight: rectangles.filter((r) => r.height === null).length,
    warnings,
  };
}

export function undersideCoverage(design: Design): string {
  const u = undersideProjection(design);
  return (
    u.rectangles.length +
    ' of ' +
    design.parts.length +
    ' controls have measured footprints; ' +
    u.missing +
    ' footprint(s) unknown; ' +
    u.unknownHeight +
    ' entered footprint(s) have unknown height. ' +
    'Projected checks only; full installed clearance is not verified.'
  );
}

// Title is portable metadata, never geometry. A blank edit removes it.
export function setDesignTitle(design: Design, title: string): Design {
  if (title.length > 100 || hasControlCharacters(title)) throw Error('Invalid layout title');
  const next = { ...design };
  if (!title.trim()) delete next.title;
  else next.title = title.trim();
  return normalizeDesign(next);
}

// Keep names portable and bounded. Prefix prevents reserved Windows device
// names (CON, NUL, etc.); the unnamed layout keeps its historic filenames.
export function designFileStem(design: Design): string {
  const slug = (design.title ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug ? 'arcade-' + slug : 'arcade-controller';
}

export function normalizeDesign(raw: unknown): Design {
  if (
    !isRecord(raw) ||
    (raw['version'] !== 1 &&
      raw['version'] !== 2 &&
      raw['version'] !== 3 &&
      raw['version'] !== 4 &&
      raw['version'] !== 5 &&
      raw['version'] !== 6 &&
      raw['version'] !== 7) ||
    !isRecord(raw['panel']) ||
    !Array.isArray(raw['parts']) ||
    raw['parts'].length > 100
  )
    throw new Error('Unsupported design file');
  const version = raw['version'];
  const p = raw['panel'];
  const width = number(p['width'], 4, 60, 'panel width'),
    depth = number(p['depth'], 4, 60, 'panel depth');
  const panel = {
    width,
    depth,
    thickness: number(p['thickness'], 0.125, 2, 'panel thickness'),
    radius: number(p['radius'], 0, Math.min(width, depth) / 2, 'corner radius'),
    color: color(p['color']),
    trim: color(p['trim']),
  };
  const ids = new Set<string>();
  const rawParts: unknown[] = raw['parts'];
  let mountingCount = 0;
  const parts = rawParts.map((p): Component => {
    if (!isRecord(p) || !isComponentKind(p['kind'])) throw new Error('Unknown component');
    const deck = isDeckControl(p['kind']);
    if (deck && version === 1) throw Error('Trackballs and spinners require design version 2');
    const partId = id(p['id']);
    if (ids.has(partId)) throw new Error('Duplicate part ID');
    ids.add(partId);
    const diameter = number(p['diameter'], 0.25, 8, 'visible diameter');
    const reference = p['hardwareProfileId'];
    const underside = p['underside'];
    const recess = p['recess'];
    if (recess !== undefined && (version === 1 || !isRecord(recess)))
      throw Error('Recess pockets require design version 2');
    if (underside !== undefined && version === 1)
      throw Error('Underside envelopes require design version 2');
    const deckReference = p['deckReference'];
    let savedDeckReference: Component['deckReference'];
    if (deckReference !== undefined) {
      if (!deck || version === 1 || !isRecord(deckReference))
        throw Error('Invalid control-deck reference');
      const profileId = deckReference['profileId'],
        optionId = deckReference['optionId'];
      const valid = (v: unknown): v is string =>
        typeof v === 'string' && v.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
      if (!valid(profileId) || !valid(optionId)) throw Error('Invalid control-deck reference ID');
      savedDeckReference = { profileId, optionId };
    }
    const legend = p['legend'];
    if (legend !== undefined && !isButtonControl(p['kind']))
      throw Error('Only buttons support face legends');
    if (
      reference !== undefined &&
      (!isButtonControl(p['kind']) ||
        typeof reference !== 'string' ||
        reference.length > 64 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(reference))
    )
      throw new Error('Invalid button hardware reference');
    const hole =
      deck && p['hole'] === null
        ? null
        : number(p['hole'], 0.125, deck ? 8 : diameter, 'hole diameter');
    const mounts =
      p['mounts'] === undefined ? [] : normalizeMounts(p['mounts'], version, panel.thickness);
    mountingCount += mounts.length;
    if (mountingCount > 256) throw Error('Too many mounting holes in this design.');
    let pocket: RecessPocket | undefined;
    if (isRecord(recess)) {
      const pocketDiameter = number(recess['diameter'], 0.125, 60, 'recess diameter');
      const pocketDepth = number(recess['depth'], 0.001, 2, 'recess depth');
      if (hole === null || pocketDiameter <= hole)
        throw Error('Recess diameter must exceed a known through-opening.');
      if (pocketDepth >= panel.thickness)
        throw Error('Recess depth must be less than panel thickness.');
      let offset: RecessPocket['offset'];
      if (Object.hasOwn(recess, 'offset')) {
        if (version < 5) throw Error('Offset recesses require design version 5.');
        const rawOffset = recess['offset'];
        if (!isRecord(rawOffset) || Object.keys(rawOffset).some((k) => k !== 'x' && k !== 'y'))
          throw Error('Invalid recess offset.');
        const x = number(rawOffset['x'], -60, 60, 'recess X offset'),
          y = number(rawOffset['y'], -60, 60, 'recess Y offset');
        if (Math.hypot(x, y) + hole / 2 >= pocketDiameter / 2 - 1e-7)
          throw Error('Offset recess must fully contain the through-opening with positive margin.');
        if (x !== 0 || y !== 0) offset = { x, y };
      }
      if (
        version >= 5 &&
        Object.keys(recess).some((k) => !['diameter', 'depth', 'offset'].includes(k))
      )
        throw Error('Invalid recess geometry.');
      pocket = { diameter: pocketDiameter, depth: pocketDepth, ...(offset ? { offset } : {}) };
    }
    return {
      id: partId,
      kind: p['kind'],
      label: name(p['label']),
      x: number(p['x'], -100, 100, 'X'),
      y: number(p['y'], -100, 100, 'Y'),
      diameter,
      hole,
      color: color(p['color']),
      rim: color(p['rim']),
      ...(reference === undefined ? {} : { hardwareProfileId: reference }),
      ...(legend === undefined ? {} : { legend: normalizeLegend(legend) }),
      ...(savedDeckReference === undefined ? {} : { deckReference: savedDeckReference }),
      ...(underside === undefined ? {} : { underside: normalizeUnderside(underside) }),
      ...(pocket === undefined ? {} : { recess: pocket }),
      ...(mounts.length ? { mounts } : {}),
      ...(p['plate'] === undefined ? {} : { plate: normalizePlate(p['plate'], version) }),
    };
  });
  const rawGroups = raw['groups'] === undefined ? [] : raw['groups'];
  if (!Array.isArray(rawGroups) || rawGroups.length > 100) throw new Error('Invalid groups');
  const groupIds = new Set<string>(),
    memberships = new Set<string>();
  const groupRecords: unknown[] = rawGroups;
  const groups = groupRecords.map((g): ComponentGroup => {
    if (!isRecord(g) || !Array.isArray(g['members']) || g['members'].length > 100)
      throw new Error('Invalid group');
    const groupId = id(g['id']);
    if (groupIds.has(groupId)) throw new Error('Duplicate group ID');
    groupIds.add(groupId);
    const memberIds: unknown[] = g['members'];
    const members = memberIds.map((member): string => {
      if (typeof member !== 'string' || !ids.has(member) || memberships.has(member))
        throw new Error('Invalid or duplicate group member');
      memberships.add(member);
      return member;
    });
    return { id: groupId, label: name(g['label']), members };
  });
  const title = raw['title'];
  if (
    title !== undefined &&
    (typeof title !== 'string' ||
      !title.trim() ||
      title.length > 100 ||
      hasControlCharacters(title))
  )
    throw Error('Invalid layout title');
  const pockets = normalizePanelPockets(raw['pockets'], version, panel, groupIds);
  if (raw['panelPattern'] !== undefined && version < 7)
    throw Error('Panel patterns require design version 7.');
  const pattern =
    raw['panelPattern'] === undefined ? undefined : normalizePanelPattern(raw['panelPattern']);
  return {
    version,
    ...(title === undefined ? {} : { title }),
    panel,
    parts,
    groups,
    ...(pockets.length ? { pockets } : {}),
    ...(pattern ? { panelPattern: pattern } : {}),
  };
}
export function resizePanel(design: Design, width: number, depth: number): Design {
  return normalizeDesign({
    ...design,
    panel: {
      ...design.panel,
      width,
      depth,
      radius: Math.min(design.panel.radius, width / 2, depth / 2),
    },
  });
}
export function groupForPart(design: Design, partId: string | null): ComponentGroup | undefined {
  return (design.groups ?? []).find((g) => partId !== null && g.members.includes(partId));
}
export function createGroup(
  design: Design,
  groupId: string,
  label: string,
  members: string[] = [],
): Design {
  return normalizeDesign({
    ...design,
    groups: [...(design.groups ?? []), { id: groupId, label, members: [...members] }],
  });
}
// Recognize an explicit player identifier, not arbitrary digits in names.
export function playerNumber(label: string): number | null {
  const match = /^(?:p|player +)([1-9]\d{0,2})$/i.exec(label.trim());
  return match ? Number(match[1]) : null;
}
function copiedPlayerLabel(label: string, from: number | null, to: number | null): string {
  if (from === null || to === null || from === to) return label;
  const match = /^( *(?:p|player +))([1-9]\d{0,2})(?=$|[ :_-])/i.exec(label);
  if (!match || Number(match[2]) !== from) return label;
  const next = (match[1] ?? '') + to + label.slice(match[0].length);
  // Do not truncate a user's suffix. The dialog previews unchanged labels.
  return next.length <= 60 ? next : label;
}

// Duplicate a rigid arrangement with explicit translation. Never resize the
// panel, snap individual members, or reuse identities.
export function duplicateGroup(
  raw: unknown,
  groupId: string,
  newGroupId: string,
  label: string,
  memberIds: string[],
  dx: number,
  dy: number,
  renamePrefixes = true,
): Design {
  const design = normalizeDesign(raw);
  const group = design.groups.find((g) => g.id === groupId);
  if (!group?.members.length) throw Error('Choose a group with at least one component.');
  if (
    memberIds.length !== group.members.length ||
    design.parts.length + memberIds.length > 100 ||
    design.groups.length >= 100
  )
    throw Error('Group copy exceeds the design component or group limit.');
  number(dx, -100, 100, 'X offset');
  number(dy, -100, 100, 'Y offset');
  const copies = group.members.map((member, i) => {
    const original = design.parts.find((p) => p.id === member);
    if (!original) throw Error('Unknown group member');
    const p = {
      ...original,
      label: renamePrefixes
        ? copiedPlayerLabel(original.label, playerNumber(group.label), playerNumber(label))
        : original.label,
      id: at(memberIds, i),
      x: original.x + dx,
      y: original.y + dy,
    };
    const { width, depth, radius } = design.panel;
    const qx = Math.abs(p.x - width / 2) - (width / 2 - radius),
      qy = Math.abs(p.y - depth / 2) - (depth / 2 - radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    if (distance + planningDiameter(p) / 2 > 1e-7)
      throw Error('Copy does not fit the panel. Adjust the offsets or enlarge the panel first.');
    return p;
  });
  const attached = design.pockets?.find((p) => p.groupId === groupId);
  const copy = attached
    ? {
        ...attached,
        id: newGroupId.slice(0, 57) + '-pocket',
        label: label.slice(0, 53) + ' pocket',
        groupId: newGroupId,
        x: attached.x + dx,
        y: attached.y + dy,
      }
    : undefined;
  if (copy && !panelPocketFits(copy, design.panel))
    throw Error('Copied pocket does not fit the panel. Adjust the offsets.');
  return normalizeDesign({
    ...design,
    parts: [...design.parts, ...copies],
    groups: [...design.groups, { id: newGroupId, label, members: [...memberIds] }],
    ...(copy ? { pockets: [...(design.pockets ?? []), copy] } : {}),
  });
}
export function setGroupMember(
  design: Design,
  groupId: string,
  partId: string,
  include: boolean,
): Design {
  if (
    !design.parts.some((p) => p.id === partId) ||
    !(design.groups ?? []).some((g) => g.id === groupId)
  )
    throw new Error('Unknown group or component');
  const groups = design.groups.map((g) => {
    if (g.id === groupId) {
      if (include && g.members.includes(partId)) return g;
      return {
        ...g,
        members: include ? [...g.members, partId] : g.members.filter((m) => m !== partId),
      };
    }
    return include ? { ...g, members: g.members.filter((m) => m !== partId) } : g;
  });
  return normalizeDesign({ ...design, groups });
}
export function removeGroup(design: Design, groupId: string): Design {
  if (design.pockets?.some((p) => p.groupId === groupId))
    throw Error('Clear or detach the group pocket before ungrouping.');
  return normalizeDesign({
    ...design,
    groups: (design.groups ?? []).filter((g) => g.id !== groupId),
  });
}
export function deletePart(design: Design, partId: string): Design {
  return normalizeDesign({
    ...design,
    parts: design.parts.filter((p) => p.id !== partId),
    groups: (design.groups ?? []).map((g) => ({
      ...g,
      members: g.members.filter((m) => m !== partId),
    })),
  });
}
export function movePart(design: Design, partId: string, x: number, y: number, snap = 0): Design {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(snap) || snap < 0)
    throw new Error('Invalid position');
  const snapTo = (v: number): number => (snap ? Math.round(v / snap) * snap : v);
  const group = groupForPart(design, partId);
  if (group && (group.members.length > 1 || design.pockets?.some((p) => p.groupId === group.id))) {
    const selected = design.parts.find((p) => p.id === partId);
    if (!selected) throw Error('Unknown group component');
    const anchor = selected;
    const ids = new Set(group.members);
    const members = design.parts.filter((p) => ids.has(p.id));
    const pocket = design.pockets?.find((p) => p.groupId === group.id);
    // Compute one legal translation for the entire group. Never clamp or snap individual members.
    const axis = (key: Axis, size: number, target: number): number => {
      if (target === anchor[key]) return 0;
      let min = -Infinity,
        max = Infinity;
      for (const p of members) {
        const radius = planningDiameter(p) / 2;
        min = Math.max(min, radius - p[key], -100 - p[key]);
        max = Math.min(max, size - radius - p[key], 100 - p[key]);
      }
      if (pocket) {
        const half = (key === 'x' ? pocket.width : pocket.height) / 2;
        min = Math.max(min, half - pocket[key]);
        max = Math.min(max, size - half - pocket[key]);
      }
      // A group larger than the panel cannot fit on this axis; retain its spacing and position.
      if (min > max) return 0;
      // If imported/resized geometry is outside the panel, permit movement toward it without jumping.
      return clamp(snapTo(target) - anchor[key], Math.min(0, min), Math.max(0, max));
    };
    const dx = axis('x', design.panel.width, x),
      dy = axis('y', design.panel.depth, y);
    return {
      ...design,
      parts: design.parts.map((p) => (ids.has(p.id) ? { ...p, x: p.x + dx, y: p.y + dy } : p)),
      ...(design.pockets
        ? {
            pockets: design.pockets.map((p) =>
              p.groupId === group.id ? { ...p, x: p.x + dx, y: p.y + dy } : p,
            ),
          }
        : {}),
    };
  }
  return {
    ...design,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const rx = Math.min(planningDiameter(p) / 2, design.panel.width / 2),
        ry = Math.min(planningDiameter(p) / 2, design.panel.depth / 2);
      return {
        ...p,
        x: round(clamp(snapTo(x), rx, design.panel.width - rx)),
        y: round(clamp(snapTo(y), ry, design.panel.depth - ry)),
      };
    }),
  };
}
// Reference values are button-center coordinates in millimeters, independently
// transcribed from the dimension labels on Slagcoin's diagrams, not copied artwork.
// A six-button subset uses the first three columns of each row.
const reference = (
  diagram: string,
  pitchX: number,
  pitchY: number,
  top: Point[],
  bottom: Point[],
): LayoutReference => ({
  url: 'https://www.slagcoin.com/joystick/layout/' + diagram,
  pitchX,
  pitchY,
  top,
  bottom,
});
export const GROUP_LAYOUTS: Readonly<Record<string, LayoutPreset>> = Object.freeze({
  straight: { label: 'Straight', description: 'Evenly spaced rows of buttons.' },
  curved: { label: 'Curved', description: 'Rows follow a gentle rising curve.' },
  staggered: {
    label: 'Staggered',
    description: 'Six buttons in two gently staggered rows.',
    counts: [6],
  },
  'street-fighter': {
    label: 'Capcom USA Street Fighter',
    description:
      'Six buttons in straight rows: 1½-inch columns and 1⅜-inch rows at reference size.',
    counts: [6],
    reference: reference(
      'american_m.png',
      38.1,
      34.925,
      [
        [0, 0],
        [38.1, 0],
        [76.2, 0],
      ],
      [
        [0, 34.925],
        [38.1, 34.925],
        [76.2, 34.925],
      ],
    ),
  },
  'sega-p1': {
    label: 'Sega Japanese P1 (slanted)',
    description: 'Slanted Japanese arcade arrangement; six buttons use the first three columns.',
    counts: [6, 8],
    reference: reference(
      'sega1_m.png',
      36,
      38.5,
      [
        [7, 14],
        [40, 0],
        [75.5, 6],
        [109.5, 21],
      ],
      [
        [0, 52.5],
        [33, 38.5],
        [69, 44.5],
        [103, 59.5],
      ],
    ),
  },
  'sega-p2': {
    label: 'Sega Japanese P2',
    description: 'Non-slanted Japanese arcade arrangement with arched rows.',
    counts: [6, 8],
    reference: reference(
      'sega2_m.png',
      36,
      39,
      [
        [0, 20],
        [30.5, 0],
        [66.5, 0],
        [102, 9],
      ],
      [
        [0, 59],
        [30.5, 39],
        [66.5, 39],
        [102, 48],
      ],
    ),
  },
  'hori-transition': {
    label: 'Hori transition',
    description: 'Rising columns with a level third and fourth column.',
    counts: [6, 8],
    reference: reference(
      'hori36_m.png',
      36,
      36,
      [
        [0, 27],
        [31.25, 9],
        [66.25, 0],
        [102.25, 0],
      ],
      [
        [0, 63],
        [31.25, 45],
        [66.25, 36],
        [102.25, 36],
      ],
    ),
  },
  vewlix: {
    label: 'Taito Vewlix',
    description:
      'Offset rows; seven buttons use four above and three below, and eight use the optional lower-right position. Some screw-in nuts may not fit.',
    counts: [6, 7, 8],
    reference: reference(
      'vewlix_m.png',
      36,
      39,
      [
        [7, 14],
        [40, 0],
        [76, 0],
        [112, 0],
      ],
      [
        [0, 52],
        [33, 39],
        [69, 39],
        [105, 39],
      ],
    ),
  },
  'mortal-kombat': {
    label: 'Mortal Kombat classic X',
    description:
      'Four corners and a center Block position; six buttons add a lower-left Run position.',
    counts: [5, 6],
    previewRoles: ['HP', 'HK', 'BL', 'LP', 'LK', 'RUN'],
  },
  'mortal-kombat-six-row': {
    label: 'Mortal Kombat six-button rows',
    description:
      'Two rows of three: HP / Block / HK above LP / Run or second Block / LK. Suggested roles only.',
    counts: [6],
    previewRoles: ['HP', 'BL', 'HK', 'LP', 'RUN', 'LK'],
    conceptSource: {
      url: 'https://www.mkt-jcpenney.com/prod/mkt/images/user-manual-afdbf372-0ea9-4552-8d07-812779d5ce8d.pdf#page=4',
      label: 'Arcade1Up Collectorcade controls (p. 3)',
      note: 'Illustrated positions only; lower middle is Block in MK2 or Run in MK3/UMK3. Spacing is editable, not measured OEM geometry.',
    },
  },
  'mortal-kombat-seven-hybrid': {
    label: 'Mortal Kombat seven-button hybrid',
    description:
      'Two rows of three with both middle positions for Block, plus an offset lower-left Run. Suggested roles only.',
    counts: [7],
    previewRoles: ['HP', 'BL', 'HK', 'LP', 'BL', 'LK', 'RUN'],
    conceptSource: {
      url: 'https://xlarcade.com/products/mortal-kombat-style-7-button-metal-control-panel',
      label: 'XL Arcade seven-button panel',
      note: 'Reproduction panel shows the offset extra position; its seven-button overlay identifies Run. Editable conceptual spacing, not a machining template.',
    },
  },
});
export function supportsGroupLayout(preset: string, count: number): boolean {
  if (!Object.hasOwn(GROUP_LAYOUTS, preset) || !Number.isInteger(count)) return false;
  const entry = GROUP_LAYOUTS[preset];
  if (!entry) return false;
  return entry.counts ? entry.counts.includes(count) : count >= 2 && count <= 12;
}
export function layoutDefaultSpacing(preset: string, diameter: number): Point {
  const entry = GROUP_LAYOUTS[preset];
  if (!Object.hasOwn(GROUP_LAYOUTS, preset) || !entry) throw new Error('Unknown layout preset');
  if (entry.reference) return [entry.reference.pitchX / 25.4, entry.reference.pitchY / 25.4];
  const horizontal =
    preset === 'mortal-kombat'
      ? Math.max(2, diameter * Math.SQRT2 + 0.12)
      : Math.max(1.7, diameter + 0.15);
  return [horizontal, preset === 'mortal-kombat' ? horizontal : Math.max(1.65, diameter + 0.12)];
}
export function groupActionButtons(design: Design, groupId: string): Component[] {
  const group = (design.groups ?? []).find((g) => g.id === groupId);
  if (!group) throw new Error('Unknown group');
  return design.parts.filter((p) => p.kind === 'button' && group.members.includes(p.id));
}
export function groupLayoutSlots(
  preset: string,
  count: number,
  horizontal: number,
  vertical: number,
): Point[] {
  const entry = GROUP_LAYOUTS[preset];
  if (!Object.hasOwn(GROUP_LAYOUTS, preset) || !entry) throw new Error('Unknown layout preset');
  number(horizontal, 0.125, 12, 'horizontal spacing');
  number(vertical, 0.125, 12, 'vertical spacing');
  if (preset === 'mortal-kombat') {
    if (count !== 5 && count !== 6)
      throw new Error('Mortal Kombat needs five or six action buttons.');
    if (Math.abs(horizontal - vertical) > 1e-8)
      throw new Error('Mortal Kombat uses equal square spacing.');
    const s = horizontal;
    const slots: Point[] = [
      [0, 0],
      [s, 0],
      [s / 2, s / 2],
      [0, s],
      [s, s],
    ];
    if (count === 6) slots.push([-0.8 * s, 1.5 * s]);
    return slots;
  }
  if (!supportsGroupLayout(preset, count)) {
    if (preset === 'street-fighter') throw new Error('Street Fighter needs six action buttons.');
    const counts = entry.counts;
    throw new Error(
      counts
        ? 'This preset needs ' + counts.join(' or ') + ' action buttons.'
        : 'This preset needs two to twelve action buttons.',
    );
  }
  if (preset === 'mortal-kombat-six-row' || preset === 'mortal-kombat-seven-hybrid') {
    const slots: Point[] = [
      [0, 0],
      [horizontal, 0],
      [2 * horizontal, 0],
      [0, vertical],
      [horizontal, vertical],
      [2 * horizontal, vertical],
    ];
    // Explicit conceptual spacing for the extra Run position, not extracted
    // dimensions from a photograph. Counts are checked above.
    if (preset === 'mortal-kombat-seven-hybrid') slots.push([-horizontal, 1.75 * vertical]);
    return slots;
  }
  const ref = entry.reference;
  if (ref) {
    const topCount = count === 6 ? 3 : 4;
    const bottomCount = count - topCount;
    return [...ref.top.slice(0, topCount), ...ref.bottom.slice(0, bottomCount)].map(
      ([x, y]): Point => [(x / ref.pitchX) * horizontal, (y / ref.pitchY) * vertical],
    );
  }
  const cols = count <= 3 ? count : Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i): Point => {
    const col = i % cols,
      row = Math.floor(i / cols),
      t = cols === 1 ? 0 : col / (cols - 1);
    const stagger =
      preset === 'staggered'
        ? at([0.21, 0, 0.09], col)
        : preset === 'curved'
          ? 0.3 * (1 - t) ** 2
          : 0;
    return [horizontal * col, round(vertical * row) + round(vertical * stagger)];
  });
}
// Center the new shape around the existing button centers. Fit by translating the whole
// shape, never by independently clamping its slots. The immutable part order gives a
// deterministic slot assignment independent of earlier presets and group-add order.
export function applyGroupLayout(
  raw: unknown,
  groupId: string,
  preset: string,
  horizontal: number,
  vertical: number,
): Design {
  const design = normalizeDesign(raw),
    buttons = groupActionButtons(design, groupId);
  const slots = groupLayoutSlots(preset, buttons.length, horizontal, vertical).map(
    ([x, y]): Point => [round(x), round(y)],
  );
  const n = buttons.length,
    panel = design.panel;
  const placed = buttons.map((p, i) => {
    const [x, y] = at(slots, i);
    return { ...p, x, y };
  });
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const a = at(placed, i),
        b = at(placed, j);
      if (Math.hypot(a.x - b.x, a.y - b.y) < (a.diameter + b.diameter) / 2 - 1e-7)
        throw new Error('Buttons would overlap. Increase center spacing.');
    }
  const translate = (key: Axis, size: number): number => {
    const min = Math.max(...placed.map((p) => p.diameter / 2 - p[key]));
    const max = Math.min(...placed.map((p) => size - p.diameter / 2 - p[key]));
    const low = Math.ceil((min - 1e-9) * 10000) / 10000,
      high = Math.floor((max + 1e-9) * 10000) / 10000;
    if (low > high)
      throw new Error(
        'This layout does not fit the wood panel. Reduce spacing or enlarge the panel.',
      );
    const center = buttons.reduce((a, p) => a + p[key], 0) / n;
    const relative = placed.reduce((a, p) => a + p[key], 0) / n;
    return clamp(round(center - relative), low, high);
  };
  const dx = translate('x', panel.width),
    dy = translate('y', panel.depth);
  const mapped = new Map(
    placed.map((p) => [p.id, { ...p, x: round(p.x + dx), y: round(p.y + dy) }]),
  );
  for (const p of mapped.values()) {
    // Signed distance to the rounded rectangle, including the complete circular envelope.
    const qx = Math.abs(p.x - panel.width / 2) - (panel.width / 2 - panel.radius);
    const qy = Math.abs(p.y - panel.depth / 2) - (panel.depth / 2 - panel.radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - panel.radius;
    if (distance + p.diameter / 2 > 1e-7)
      throw new Error(
        'This layout does not fit the rounded panel corners. Move the group inward or adjust spacing.',
      );
  }
  return normalizeDesign({ ...design, parts: design.parts.map((p) => mapped.get(p.id) ?? p) });
}
export function inspectDesign(design: Design): string[] {
  const warnings: string[] = [],
    { width, depth, radius } = design.panel;
  for (const p of design.parts) {
    const r = planningDiameter(p) / 2;
    const dx = Math.max(radius - p.x, p.x - (width - radius), 0);
    const dy = Math.max(radius - p.y, p.y - (depth - radius), 0);
    if (
      p.x - r < 0 ||
      p.x + r > width ||
      p.y - r < 0 ||
      p.y + r > depth ||
      (radius > 0 && dx > 0 && dy > 0 && Math.hypot(dx, dy) + r > radius)
    )
      warnings.push(p.label + ' extends beyond the panel edge.');
  }
  for (let i = 0; i < design.parts.length; i++)
    for (let j = i + 1; j < design.parts.length; j++) {
      const a = at(design.parts, i),
        b = at(design.parts, j);
      if (Math.hypot(a.x - b.x, a.y - b.y) < (planningDiameter(a) + planningDiameter(b)) / 2 - 1e-6)
        warnings.push(a.label + ' / ' + b.label + ' overlap.');
    }
  return warnings;
}
// Warnings are separate from the capped visible geometry checks. A missing
// mounting opening is never converted to a hole or a positive fit claim.
export function deckPlanningWarnings(design: Design): string[] {
  return design.parts
    .filter((p) => isDeckControl(p.kind))
    .map(
      (p) =>
        p.label +
        ': ' +
        (p.hole === null
          ? 'Panel opening unknown; omitted from drilling exports. '
          : p.deckReference
            ? 'Saved circular opening is provisional. '
            : 'User-entered circular opening is provisional. ') +
        'Complete mounting fasteners, housing and connector clearances are not verified.',
    );
}

const xmlEntities: Readonly<Record<string, string>> = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
});
// JSON permits lone surrogate code units and noncharacters that XML 1.0
// cannot represent. Preserve the saved label, but replace those code points in
// the exported drawing before escaping markup. The Unicode flag keeps valid
// supplementary characters (including emoji) intact.
const esc = (s: unknown): string =>
  String(s)
    .replace(/[\uD800-\uDFFF\uFFFE\uFFFF]/gu, '\uFFFD')
    .replace(/[&<>"']/g, (c) => xmlEntities[c] ?? c);
function svgLegend(part: Component): string {
  const art = legendArtwork(part);
  if (!art) return '';
  const scale = ((part.diameter / 2) * faceScale(part.kind)) / 12;
  const drawing =
    art.kind === 'path'
      ? '<path d="' +
        art.path +
        (art.filled
          ? '" fill="' + art.color + '"/>'
          : '" fill="none" stroke="' +
            art.color +
            '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>')
      : '<text x="0" y="' +
        art.size * 0.34 +
        '" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="' +
        art.size +
        '" fill="' +
        art.color +
        '">' +
        esc(art.text) +
        '</text>';
  return (
    '<g data-legend="true" transform="translate(' +
    part.x +
    ' ' +
    part.y +
    ') scale(' +
    scale +
    ')">' +
    drawing +
    '</g>'
  );
}

function mountingSvg(d: Design, blind: boolean): string {
  const { affected } = mountingProjection(d);
  return projectedMounts(d)
    .filter((m) => (m.hole.kind === 'blind') === blind)
    .map((m) => {
      const stroke = affected.has(m.partId) ? '#b91c1c' : blind ? '#92400e' : '#111';
      const label =
        m.hole.kind === 'blind'
          ? 'Blind depth ' + m.hole.depth + ' in'
          : m.hole.slot
            ? 'Through mounting slot'
            : 'Through mounting hole';
      const path = mountingPath(m);
      const shape =
        path === undefined
          ? '<circle cx="' + m.x + '" cy="' + m.y + '" r="' + m.hole.diameter / 2 + '"'
          : '<path d="' + path + '"';
      return (
        '<g data-mount="' +
        esc(m.partId) +
        ':' +
        m.index +
        '"><title>' +
        esc(m.label + '; ' + label) +
        '</title>' +
        shape +
        ' fill="none" stroke="' +
        stroke +
        '" stroke-width=".025"' +
        (blind ? ' stroke-dasharray=".08 .04"' : '') +
        '/>' +
        (m.hole.kind === 'blind'
          ? '<text x="' +
            m.x +
            '" y="' +
            (m.y - 0.12) +
            '" text-anchor="middle" font-size=".12" fill="' +
            stroke +
            '">B ' +
            round(m.hole.depth * 25.4) +
            ' mm</text>'
          : '') +
        '</g>'
      );
    })
    .join('');
}
function panelPocketSvg(d: Design): string {
  const result = panelPocketProjection(d);
  return (d.pockets ?? [])
    .map(
      (p) =>
        '<g data-panel-pocket="' +
        esc(p.id) +
        '"><title>' +
        esc(
          p.label +
            '; blind panel pocket; depth ' +
            p.depth +
            ' in; remaining ' +
            (d.panel.thickness - p.depth) +
            ' in',
        ) +
        '</title><rect x="' +
        (p.x - p.width / 2) +
        '" y="' +
        (p.y - p.height / 2) +
        '" width="' +
        p.width +
        '" height="' +
        p.height +
        '" rx="' +
        p.radius +
        '" fill="none" stroke="' +
        (result.conflicts.has(p.id) ? '#b91c1c' : '#92400e') +
        '" stroke-width=".04" stroke-dasharray=".14 .06"/><text x="' +
        p.x +
        '" y="' +
        (p.y + p.height / 2 - 0.12) +
        '" text-anchor="middle" font-size=".15" fill="#92400e">P ' +
        round(p.depth * 25.4) +
        ' mm</text></g>',
    )
    .join('');
}
function clearanceSvg(d: Design, advisories: readonly ClearanceAnnotation[]): string {
  const p = d.panel;
  const u = undersideProjection(d),
    plateReport = plateProjection(d);
  const footprints = u.rectangles
    .map(
      (r) =>
        '<g data-underside="' +
        esc(r.partId) +
        '"><title>' +
        esc(r.label) +
        '</title><rect x="' +
        r.x +
        '" y="' +
        r.y +
        '" width="' +
        r.width +
        '" height="' +
        r.depth +
        '" fill="' +
        (r.conflict ? '#fecaca' : '#bfdbfe') +
        '" fill-opacity=".55" stroke="' +
        (r.conflict ? '#b91c1c' : '#1d4ed8') +
        '" stroke-width=".035" stroke-dasharray=".12 .07"/></g>',
    )
    .join('\n');
  const recess = machiningProjection(d);
  const pockets = d.parts
    .flatMap((b) =>
      b.recess
        ? [
            '<g data-recess-pocket="' +
              esc(b.id) +
              '"><title>' +
              esc(
                b.label +
                  ' blind recess; diameter ' +
                  b.recess.diameter +
                  ' in; depth ' +
                  b.recess.depth +
                  ' in; remaining ' +
                  (p.thickness - b.recess.depth) +
                  ' in',
              ) +
              '</title><circle cx="' +
              recessCenter(b).x +
              '" cy="' +
              recessCenter(b).y +
              '" r="' +
              b.recess.diameter / 2 +
              '" fill="none" stroke="' +
              (recess.affected.has(b.id) ? '#b91c1c' : '#92400e') +
              '" stroke-width=".04" stroke-dasharray=".14 .06"/><text x="' +
              recessCenter(b).x +
              '" y="' +
              (recessCenter(b).y + 0.23) +
              '" text-anchor="middle" font-size=".15" fill="#92400e">P ' +
              Math.round(b.recess.depth * 25.4 * 10000) / 10000 +
              ' mm</text></g>',
          ]
        : [],
    )
    .join('');
  const markers = advisories
    .flatMap((a) => {
      const b = d.parts.find((p) => p.id === a.partId);
      if (!b) return [];
      return [
        '<g data-recess-advice="' +
          esc(b.id) +
          '"><title>' +
          esc(a.message) +
          '</title><text x="' +
          b.x +
          '" y="' +
          (b.y - 0.12) +
          '" text-anchor="middle" font-size="' +
          Math.min(0.35, b.diameter * 0.25) +
          '" font-weight="bold" fill="#92400e" stroke="#fff" stroke-width=".03" paint-order="stroke">' +
          esc(a.marker) +
          '</text></g>',
      ];
    })
    .join('');
  const centers = d.parts
    .map(
      (b) =>
        '<g><title>' +
        esc(b.label) +
        '</title><circle cx="' +
        b.x +
        '" cy="' +
        b.y +
        '" r=".06" fill="#334155"/></g>',
    )
    .join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' +
    p.width +
    'in" height="' +
    p.depth +
    'in" viewBox="0 0 ' +
    p.width +
    ' ' +
    p.depth +
    '">\n' +
    '<title>' +
    (d.title === undefined ? 'Arcade Builders' : esc(d.title) + ' | Arcade Builders') +
    ' — underside projection, not cuts</title><desc>' +
    esc(
      [
        undersideCoverage(d),
        ...u.warnings,
        ...plateReport.warnings,
        ...recess.warnings,
        ...advisories.map((a) => a.message),
      ].join(' '),
    ) +
    '</desc>' +
    '<rect width="' +
    p.width +
    '" height="' +
    p.depth +
    '" rx="' +
    p.radius +
    '" fill="#fff" stroke="#334155" stroke-width=".035"/>' +
    footprints +
    '\n' +
    centers +
    pockets +
    panelPocketSvg(d) +
    plateReport.plates
      .map(
        (p) =>
          '<g data-plate="' +
          esc(p.partId) +
          '"><title>' +
          esc(
            p.label +
              ' mounting plate, hardware only; ' +
              p.width +
              ' × ' +
              p.depth +
              ' in; angle ' +
              p.angle +
              ' degrees; thickness ' +
              (p.thickness === null ? 'unknown' : p.thickness + ' in'),
          ) +
          '</title><polygon points="' +
          p.points.map((point) => point.join(',')).join(' ') +
          '" fill="none" stroke="' +
          (p.conflict ? '#b91c1c' : '#475569') +
          '" stroke-width=".045" stroke-dasharray=".22 .08"/><text x="' +
          p.x +
          '" y="' +
          p.y +
          '" font-size=".16" text-anchor="middle" fill="#475569">PLATE</text></g>',
      )
      .join('') +
    mountingSvg(d, true) +
    markers +
    '<text x=".12" y=".2" font-size=".13" fill="#111">UNDERSIDE PROJECTION — NOT CUTS</text>' +
    '<text x=".12" y=".4" font-size=".12" fill="#111">' +
    u.rectangles.length +
    ' known / ' +
    u.missing +
    ' unknown footprints</text>' +
    (advisories.length
      ? '<text x=".12" y=".6" font-size=".12" fill="#92400e">R: reduction (mm); ?: verify; !: too thin</text>'
      : '') +
    (d.version >= 3 && projectedMounts(d).some((m) => m.hole.kind === 'blind')
      ? '<text x=".12" y="1" font-size=".12" fill="#92400e">B: blind mounting hole depth from underside (mm)</text>'
      : '') +
    (plateReport.plates.length
      ? '<text x=".12" y="1.2" font-size=".12" fill="#475569">PLATE: hardware outline only, not a cut</text>'
      : '') +
    (pockets || d.pockets?.length
      ? '<text x=".12" y=".8" font-size=".12" fill="#92400e">P: planned blind pocket depth (mm); verify before machining</text>'
      : '') +
    '\n</svg>\n'
  );
}

export interface ClearanceAnnotation {
  partId: string;
  marker: string;
  message: string;
}

export function panelPatternDefinition(design: Design): string {
  const tile = panelPatternTile(design);
  if (!tile) return '';
  return `<defs><pattern id="panel-art-pattern" data-panel-artwork="bands" patternUnits="userSpaceOnUse" width="${tile.width}" height="1" patternTransform="${tile.transform}">${tile.rects
    .map(
      (r) =>
        `<rect x="${r.x}" width="${r.width}" height="1" fill="${r.color}" fill-opacity="${r.opacity}"/>`,
    )
    .join('')}</pattern></defs>\n`;
}

export function svgDocument(
  raw: unknown,
  mode: DrawingMode = 'layout',
  advisories: readonly ClearanceAnnotation[] = [],
): string {
  const d = normalizeDesign(raw);
  if (mode === 'clearance') return clearanceSvg(d, advisories);
  const p = d.panel,
    drill = mode === 'drill';
  const artwork = !drill && d.panelPattern;
  const parts = d.parts
    .map((b) => {
      if (drill && b.hole === null) return '';
      const r = (drill ? (b.hole ?? 0) : b.diameter) / 2;
      const common = '<g data-part="' + esc(b.id) + '"><title>' + esc(b.label) + '</title>';
      if (drill)
        return (
          common +
          '<circle cx="' +
          b.x +
          '" cy="' +
          b.y +
          '" r="' +
          r +
          '" fill="none" stroke="#000" stroke-width=".025"/><path d="M' +
          (b.x - 0.18) +
          ' ' +
          b.y +
          'h.36M' +
          b.x +
          ' ' +
          (b.y - 0.18) +
          'v.36" fill="none" stroke="#000" stroke-width=".018"/></g>'
        );
      if (isDeckControl(b.kind)) {
        return (
          common +
          '<g transform="translate(' +
          b.x +
          ' ' +
          b.y +
          ')">' +
          '<circle r="' +
          r +
          '" fill="' +
          b.color +
          '" stroke="' +
          b.rim +
          '" stroke-width=".035"/>' +
          (b.kind === 'trackball'
            ? '<ellipse cx="' +
              -r * 0.15 +
              '" cy="' +
              -r * 0.17 +
              '" rx="' +
              r * 0.22 +
              '" ry="' +
              r * 0.13 +
              '" fill="#fff" fill-opacity=".25"/>'
            : '<path d="M0 ' +
              -r * 0.7 +
              'V' +
              -r * 0.25 +
              '" stroke="' +
              b.rim +
              '" stroke-width=".055" stroke-linecap="round"/>') +
          '</g></g>'
        );
      }
      return (
        common +
        '<circle cx="' +
        b.x +
        '" cy="' +
        b.y +
        '" r="' +
        r +
        '" fill="' +
        b.rim +
        '"/><circle cx="' +
        b.x +
        '" cy="' +
        b.y +
        '" r="' +
        r * faceScale(b.kind) +
        '" fill="' +
        b.color +
        '"/>' +
        svgLegend(b) +
        '</g>'
      );
    })
    .join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' +
    p.width +
    'in" height="' +
    p.depth +
    'in" viewBox="0 0 ' +
    p.width +
    ' ' +
    p.depth +
    '">\n<title>' +
    (d.title === undefined ? 'Arcade Builders' : esc(d.title) + ' | Arcade Builders') +
    ' — ' +
    (drill ? 'provisional drilling layout' : 'controller layout') +
    '</title>\n' +
    (artwork ? panelPatternDefinition(d) : '') +
    '<rect x=".025" y=".025" width="' +
    (p.width - 0.05) +
    '" height="' +
    (p.depth - 0.05) +
    '" rx="' +
    p.radius +
    '" fill="' +
    (drill ? 'white' : artwork ? 'url(#panel-art-pattern)' : p.color) +
    '" stroke="' +
    (drill ? 'black' : p.trim) +
    '" stroke-width=".05"/>\n' +
    parts +
    (drill && d.version >= 3 ? mountingSvg(d, false) : '') +
    (drill && d.version >= 3
      ? '<desc>' + esc(machiningProjection(d).warnings.join(' ')) + '</desc>'
      : '') +
    (drill && d.version !== 1
      ? '\n<text x=".1" y=".24" font-size=".14" fill="#000">PROVISIONAL - openings only</text><text x=".1" y=".42" font-size=".14" fill="#000">Unknown openings omitted</text>'
      : '') +
    '\n</svg>\n'
  );
}
