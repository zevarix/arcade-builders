import { invalid, list, choice } from './enclosure-input.mjs';
import { supportRecord, type SupportFollow } from './support-follow.mjs';
export const accessoryLabels = {
  coin: 'Working coin door',
  replica: 'Decorative coin face',
  hatch: 'Decorative service door',
  holster: 'Holster',
  sensor: 'Tracking sensor',
  bar: 'Tracking bar',
  pedal: 'Pedal',
  player: 'Player station',
  walkway: 'Walkway',
  approach: 'Wheelchair approach',
  flipper: 'Flipper button',
  nudge: 'Nudge button',
  launch: 'Launch button',
  fourWay: 'Four-way joystick',
  spinner: 'Spinner',
  trackball: 'Trackball',
  aux: 'Auxiliary button',
  stand: 'Guitar stand',
  kick: 'Kick display',
  graphic: 'Kick graphic',
  lightbox: 'Illuminated panel',
  speaker: 'Speaker',
  grille: 'Grille',
  amp: 'Amplifier',
  sub: 'Subwoofer',
  volume: 'Volume control',
  tray: 'PC tray',
  board: 'Motherboard',
  gpu: 'Graphics card',
  drive: 'Storage drive',
  cooler: 'Cooler',
  psu: 'PC power supply',
  handle: 'Handle',
  hinge: 'Hinge',
  lock: 'Lock',
  latch: 'Latch',
  panel: 'Access cover',
  caster: 'Caster',
  foot: 'Leveling foot',
  usb: 'USB port',
  headphone: 'Headphone jack',
  power: 'Power inlet',
  cup: 'Cup holder',
  led: 'Control light',
  strip: 'Accent strip',
  driver: 'Lighting controller',
  supply: 'Lighting supply',
} as const;
export const accessoryFaces = {
  front: 'Front',
  back: 'Back',
  left: 'Left side',
  right: 'Right side',
  top: 'Top',
  base: 'Bottom',
  deck: 'Deck',
  marquee: 'Marquee',
  display: 'Display slope',
  inside: 'Interior',
  floor: 'Floor',
} as const;
export const mounting = {
  surface: 'Surface',
  opening: 'Rectangular opening',
  bore: 'Round bore',
  free: 'Freestanding',
} as const;
export type AccessoryKind = keyof typeof accessoryLabels;
export type AccessoryFace = keyof typeof accessoryFaces;
export const dimensions = [
  'x',
  'up',
  'width',
  'height',
  'depth',
  'inset',
  'projection',
  'openingWidth',
  'openingHeight',
  'diameter',
  'fastener',
  'pitchX',
  'pitchY',
  'clearance',
  'cable',
  'pull',
  'swing',
  'reach',
  'lockSpace',
  'mechanisms',
  'boxDepth',
  'activeWidth',
  'activeHeight',
  'bezel',
  'vent',
  'border',
  'playerDistance',
  'eyeHeight',
  'adjust',
  'load',
  'rating',
  'stripLength',
  'channel',
  'channels',
  'amps',
  'capacity',
] as const;
export type AccessoryField = (typeof dimensions)[number];
export const swivelFields = [
  'pivotX',
  'pivotY',
  'wheelDiameter',
  'wheelWidth',
  'trail',
  'pedalTip',
  'pedalWidth',
] as const;
const coverFields = ['seatMin', 'webMin'] as const;
export type DetailField = (typeof swivelFields)[number] | (typeof coverFields)[number];
export const casterBrakes = {
  unknown: 'Unknown',
  none: 'No lock',
  wheel: 'Wheel brake',
  total: 'Wheel and swivel lock',
} as const;
export type Accessory = Record<AccessoryField, number | null> &
  Partial<Record<DetailField, number | null>> & {
    follow?: SupportFollow;
    brake?: keyof typeof casterBrakes;
    loadNote?: string;
    id: string;
    kind: AccessoryKind;
    label: string;
    face: AccessoryFace;
    mount: keyof typeof mounting;
    color: string;
    group: string;
    connector: string;
    route: string;
    retention: string;
    control: string;
    profile: string;
    software: string;
    lighting: 'off' | 'solid' | 'addressed';
    removal: 'out' | 'in' | 'left' | 'right' | 'up' | 'down';
    owned: boolean;
    reducedMotion: boolean;
  };

export function isPC(kind: AccessoryKind) {
  return ['tray', 'board', 'gpu', 'drive', 'cooler', 'psu'].includes(kind);
}
export function virtualPart(kind: AccessoryKind) {
  return ['player', 'walkway', 'approach'].includes(kind);
}
function defaults(kind: AccessoryKind): Accessory {
  return {
    id: '',
    kind,
    label: accessoryLabels[kind],
    face: 'front',
    mount: 'surface',
    color: '#335577',
    group: '',
    connector: '',
    route: '',
    retention: '',
    control: '',
    profile: '',
    software: '',
    lighting: 'off',
    removal: 'out',
    owned: false,
    reducedMotion: true,
    x: null,
    up: null,
    width: null,
    height: null,
    depth: null,
    inset: 0,
    projection: null,
    openingWidth: null,
    openingHeight: null,
    diameter: null,
    fastener: null,
    pitchX: null,
    pitchY: null,
    clearance: null,
    cable: null,
    pull: null,
    swing: null,
    reach: null,
    lockSpace: null,
    mechanisms: null,
    boxDepth: null,
    activeWidth: null,
    activeHeight: null,
    bezel: null,
    vent: null,
    border: null,
    playerDistance: null,
    eyeHeight: null,
    adjust: null,
    load: null,
    rating: null,
    stripLength: null,
    channel: null,
    channels: null,
    amps: null,
    capacity: null,
  };
}
export function newAccessory(kind: AccessoryKind): Accessory {
  return { ...defaults(kind), id: crypto.randomUUID() };
}
function key<T extends string>(value: unknown, table: Record<T, string>): value is T {
  return typeof value === 'string' && Object.hasOwn(table, value);
}
export function validateAccessories(raw: unknown): Accessory[] {
  const ids = new Set<string>();
  return list(raw, 96).map((data) => {
    // Legacy casters have no recorded brake or load evidence. Keep their
    // serialized representation unchanged until the first edit.
    const keys = Object.keys(defaults('coin'));
    for (const key of ['brake', 'loadNote', ...swivelFields, ...coverFields]) {
      if (data && typeof data === 'object' && Object.hasOwn(data, key)) keys.push(key);
    }
    const { row, follow } = supportRecord(data, keys);
    const { id, kind, face, mount, label, color, owned, reducedMotion } = row;
    if (
      !key(kind, accessoryLabels) ||
      (follow && (face !== 'base' || (kind !== 'caster' && kind !== 'foot'))) ||
      !key(face, accessoryFaces) ||
      !key(mount, mounting) ||
      typeof id !== 'string' ||
      !/^[\w-]{1,80}$/.test(id) ||
      ids.has(id) ||
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 80 ||
      /\p{Cc}/u.test(label) ||
      typeof color !== 'string' ||
      !/^#[a-f\d]{6}$/i.test(color) ||
      typeof owned !== 'boolean' ||
      typeof reducedMotion !== 'boolean'
    )
      return invalid();
    ids.add(id);
    const part: Accessory = {
      ...defaults(kind),
      ...(follow ? { follow } : {}),
      id,
      label,
      face,
      mount,
      color,
      owned,
      reducedMotion,
      lighting: choice(row['lighting'], ['off', 'solid', 'addressed']),
      removal: choice(row['removal'], ['out', 'in', 'left', 'right', 'up', 'down']),
    };
    if (Object.hasOwn(row, 'brake')) {
      const brake = row['brake'];
      if (kind !== 'caster' || !key(brake, casterBrakes)) return invalid();
      part.brake = brake;
    }
    if (Object.hasOwn(row, 'loadNote')) {
      const note = row['loadNote'];
      if (
        kind !== 'caster' ||
        typeof note !== 'string' ||
        note.length > 160 ||
        /\p{Cc}/u.test(note)
      )
        return invalid();
      part.loadNote = note;
    }
    for (const k of [
      'group',
      'connector',
      'route',
      'retention',
      'control',
      'profile',
      'software',
    ] as const) {
      const v = row[k];
      if (typeof v !== 'string' || v.length > 160 || /\p{Cc}/u.test(v)) return invalid();
      part[k] = v;
    }
    // Older projects leave the new measurements absent. Preserve the representation
    // through a round trip, including a real zero offset and an explicit unknown.
    for (const k of [...swivelFields, ...coverFields]) {
      if (!Object.hasOwn(row, k)) continue;
      if (kind !== (k === 'webMin' || k === 'seatMin' ? 'panel' : 'caster')) return invalid();
      const v = row[k];
      const low = k === 'pivotX' || k === 'pivotY' ? -1000 : 0;
      if (
        v !== null &&
        (typeof v !== 'number' ||
          !Number.isFinite(v) ||
          v < low ||
          v > 1000 ||
          (!v && ['wheelDiameter', 'wheelWidth', 'pedalTip', 'pedalWidth'].includes(k)))
      )
        return invalid();
      part[k] = v;
    }
    for (const field of dimensions) {
      const v = row[field];
      const high =
        field === 'mechanisms'
          ? 2
          : field === 'swing'
            ? 360
            : ['load', 'rating', 'channel', 'channels'].includes(field)
              ? 10000
              : 1000;
      if (
        v !== null &&
        (typeof v !== 'number' ||
          !Number.isFinite(v) ||
          v < (['x', 'up'].includes(field) ? -1000 : 0) ||
          v > high ||
          (['mechanisms', 'channel', 'channels'].includes(field) && !Number.isInteger(v)))
      )
        throw Error('Invalid ' + field + ' measurement.');
      part[field] = v;
    }
    return part;
  });
}

interface Cut {
  kind: 'opening' | 'bore' | 'fastener';
  x: number;
  y: number;
  width: number;
  height: number;
}
export function panelMounted(p: Accessory) {
  return !virtualPart(p.kind) && p.mount !== 'free' && p.face !== 'inside' && p.face !== 'floor';
}
export function accessoryCuts(p: Accessory): Cut[] {
  const cuts: Cut[] = [];
  if (!panelMounted(p)) return cuts;
  if (p.mount === 'opening' && p.openingWidth && p.openingHeight)
    cuts.push({ kind: 'opening', x: 0, y: 0, width: p.openingWidth, height: p.openingHeight });
  if (p.mount === 'bore' && p.diameter)
    cuts.push({ kind: 'bore', x: 0, y: 0, width: p.diameter, height: p.diameter });
  if (p.fastener && (p.pitchX || p.pitchY)) {
    const offsets = (v: number | null) => (v ? [-v / 2, v / 2] : [0]);
    for (const x of offsets(p.pitchX))
      for (const y of offsets(p.pitchY))
        cuts.push({ kind: 'fastener', x, y, width: p.fastener, height: p.fastener });
  }
  return cuts;
}
