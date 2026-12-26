import { PART_TYPES } from '../model.mjs';
import { newAccessory, type Accessory, type AccessoryKind } from './accessory-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cornerSupport } from './support-follow.mjs';

export const accessoryGroups = {
  'Coin doors': ['coin', 'replica', 'hatch'],
  Lighting: ['led', 'strip', 'driver', 'supply'],
  'Tracking and floor space': [
    'holster',
    'sensor',
    'bar',
    'pedal',
    'player',
    'walkway',
    'approach',
  ],
  'Specialty controls': [
    'flipper',
    'nudge',
    'launch',
    'fourWay',
    'spinner',
    'trackball',
    'aux',
    'stand',
  ],
  'Kick panels': ['graphic', 'lightbox', 'kick'],
  Audio: ['speaker', 'grille', 'amp', 'sub', 'volume'],
  'PC hardware': ['tray', 'board', 'gpu', 'drive', 'cooler', 'psu'],
  'Access and transport': ['handle', 'hinge', 'lock', 'latch', 'panel', 'caster', 'foot'],
  Utilities: ['usb', 'headphone', 'power', 'cup'],
} as const satisfies Record<string, readonly AccessoryKind[]>;

export const accessoryExamples = {
  coin: 'Two-slot coin door',
  replica: 'Decorative coin face',
  hatch: 'Hinged service door',
  unlit: 'Unlit control and strip',
  solid: 'Single-color lighting',
  addressed: 'Addressed lighting',
  twin: 'Two players and tracking bar',
  sensorFree: 'One player without tracking',
  pinball: 'Side pinball controls',
  fourWay: 'Four-way control station',
  stand: 'Guitar stand',
  graphic: 'Printed kick graphic',
  lightbox: 'Lit kick graphic',
  kick: 'Kick display',
  stereo: 'Stereo pair',
  pc: 'PC tray and components',
  transport: 'Handles and casters',
  utilities: 'USB and audio ports',
} as const;
export type AccessoryExample = keyof typeof accessoryExamples;

type Setup = Partial<Omit<Accessory, 'kind' | 'id'>>;
const graphite = '#343a45';
const silver = '#9faaba';
const blue = '#2193d2';
const gold = '#d98a28';

// All dimensions here are editable examples in inches. No vendor fit is implied.
// Keep the cut independent of the footprint, even on visually identical parts.
function setup(c: Cabinet, kind: AccessoryKind): Setup {
  const { width, rearY, run } = c.shell;
  const center = width === null ? null : width / 2;
  const lip = rearY === null || run === null ? null : rearY + run;
  const side = (offset: number) => (lip === null ? null : lip - offset);
  const faceplate: Setup = {
    x: center,
    up: 18,
    width: 12,
    height: 15,
    projection: 0.75,
    color: graphite,
  };
  const hinged: Setup = {
    ...faceplate,
    mount: 'opening',
    openingWidth: 10,
    openingHeight: 13,
    fastener: 0.1875,
    pitchX: 11,
    pitchY: 14,
    swing: 95,
    lockSpace: 2,
    pull: 12,
  };
  const inside: Setup = {
    face: 'inside',
    mount: 'free',
    inset: 3,
    projection: 0,
    pull: 6,
    cable: 2,
  };
  const floor: Setup = { face: 'floor', mount: 'free', depth: 0, x: center };
  const body: Setup = { ...inside, up: 8, color: graphite, vent: 1 };
  const front: Setup = { x: center, up: 16, width: 20, height: 12, color: blue };
  const display: Setup = {
    ...front,
    activeWidth: 18,
    activeHeight: 10,
    bezel: 1,
    pull: 8,
    cable: 2,
    vent: 1,
  };
  const controls = (type: keyof typeof PART_TYPES): Setup => {
    const { diameter, color, hole } = PART_TYPES[type];
    return {
      mount: 'bore',
      face: 'deck',
      x: center,
      up: 6,
      width: diameter,
      height: diameter,
      diameter: hole,
      color,
      depth: 1.5,
      projection: 0.4,
      pull: 2,
      cable: 1,
      reach: 25,
    };
  };
  const port: Setup = { x: center, up: 29, pull: 3, cable: 1.5, color: silver, projection: 0.2 };
  const support: Setup = { face: 'base', x: 3, up: 3, depth: 0.5, color: silver };
  switch (kind) {
    case 'coin':
      return {
        ...hinged,
        mechanisms: 2,
        depth: 5,
        boxDepth: 7,
        cable: 2,
        connector: 'Coin switches',
      };
    case 'replica':
      return { ...faceplate, mechanisms: 0, depth: 0 };
    case 'hatch':
      return { ...hinged, mechanisms: 0, depth: 1, retention: 'Left hinge and lock' };
    case 'led':
      return {
        face: 'deck',
        x: center,
        up: 5,
        width: 1.4,
        height: 1.4,
        depth: 0.25,
        projection: 0.1,
        color: blue,
        lighting: 'solid',
        group: 'Accent',
        cable: 1,
      };
    case 'strip':
      return {
        face: 'marquee',
        x: center,
        up: 1,
        width: 18,
        height: 0.4,
        depth: 0,
        projection: 0.15,
        stripLength: 18,
        color: blue,
        lighting: 'solid',
        group: 'Accent',
        cable: 1,
      };
    case 'driver':
      return {
        ...inside,
        x: 6,
        up: 10,
        width: 4,
        height: 2,
        depth: 3,
        group: 'Accent',
        channels: 16,
      };
    case 'supply':
      return { ...inside, x: 6, up: 4, width: 6, height: 3, depth: 5, group: 'Accent', vent: 1 };
    case 'holster':
      return {
        face: 'left',
        x: side(4),
        up: 26,
        width: 4,
        height: 7,
        projection: 4,
        depth: 0,
        removal: 'up',
        pull: 9,
        reach: 30,
        cable: 2,
        color: graphite,
      };
    case 'sensor':
      return {
        face: 'display',
        x: 3,
        up: 24,
        width: 2,
        height: 1,
        projection: 1,
        depth: 0,
        border: 1,
        cable: 1,
      };
    case 'bar':
      return {
        face: 'display',
        x: center,
        up: 25,
        width: 18,
        height: 0.75,
        projection: 1,
        depth: 0,
        border: 1,
        cable: 1,
      };
    case 'pedal':
      return { ...floor, up: 12, width: 4, height: 8, projection: 2, cable: 2, color: graphite };
    case 'player':
      return {
        ...floor,
        up: 26,
        width: 16,
        height: 14,
        projection: 68,
        eyeHeight: 62,
        playerDistance: 30,
        color: blue,
      };
    case 'walkway':
      return { ...floor, up: 56, width: 60, height: 26, projection: 72, color: gold };
    case 'approach':
      return { ...floor, up: 24, width: 32, height: 48, projection: 48, color: blue };
    case 'flipper':
      return { ...controls('button'), face: 'left', x: side(3), up: 32 };
    case 'nudge':
      return { ...controls('button'), face: 'left', x: side(5.5), up: 32, color: blue };
    case 'launch':
      return {
        ...controls('button'),
        face: 'front',
        x: width === null ? null : width - 3,
        up: 31,
        color: gold,
      };
    case 'fourWay':
      return { ...controls('stick'), x: 8, depth: 2.5, projection: 3 };
    case 'spinner':
      return controls('spinner');
    case 'trackball':
      return { ...controls('trackball'), depth: 3, projection: 1 };
    case 'aux':
      return { ...controls('auxiliary'), x: 13 };
    case 'stand':
      return {
        ...floor,
        x: -10,
        up: 10,
        width: 14,
        height: 16,
        projection: 44,
        removal: 'out',
        pull: 10,
      };
    case 'graphic':
      return { ...front, projection: 0.04, depth: 0 };
    case 'lightbox':
      return { ...display, depth: 0, projection: 1, lighting: 'solid', group: 'Accent' };
    case 'kick':
      return {
        ...display,
        mount: 'opening',
        openingWidth: 18,
        openingHeight: 10,
        depth: 3,
        projection: 0.5,
      };
    case 'speaker':
      return {
        x: 5,
        up: 29,
        width: 5,
        height: 5,
        depth: 3,
        projection: 0.5,
        mount: 'bore',
        diameter: 4,
        fastener: 0.125,
        pitchX: 3.4,
        pitchY: 3.4,
        cable: 1,
        pull: 4,
        color: graphite,
      };
    case 'grille':
      return { x: 5, up: 29, width: 5, height: 5, depth: 0, projection: 0.25, color: silver };
    case 'amp':
      return { ...body, x: 7, width: 8, height: 3, depth: 6 };
    case 'sub':
      return { ...body, x: center, width: 12, height: 12, depth: 10 };
    case 'volume':
      return {
        ...port,
        mount: 'bore',
        width: 1.25,
        height: 1.25,
        diameter: 0.375,
        depth: 1.5,
        projection: 0.75,
      };
    case 'tray':
      return {
        ...body,
        x: 12,
        up: 3,
        width: 20,
        height: 0.5,
        depth: 15,
        cable: null,
        color: silver,
        vent: null,
      };
    case 'board':
      return { ...body, x: 9, up: 4, width: 12, height: 1, depth: 9.6, color: '#247d65' };
    case 'gpu':
      return { ...body, x: 9, up: 7, width: 10, height: 4, depth: 2, color: blue };
    case 'drive':
      return { ...body, x: 18, up: 4, width: 3, height: 0.5, depth: 4, color: silver };
    case 'cooler':
      return { ...body, inset: 7, x: 9, up: 7, width: 4, height: 4, depth: 4 };
    case 'psu':
      return { ...body, x: 27, up: 6, width: 6, height: 4, depth: 6 };
    case 'handle':
      return {
        face: 'left',
        x: 8,
        up: 44,
        width: 6,
        height: 1.5,
        projection: 2,
        depth: 0.5,
        fastener: 0.25,
        pitchX: 5,
        pitchY: 0,
        reach: 24,
        color: silver,
      };
    case 'hinge':
      return {
        face: 'back',
        x: 6,
        up: 20,
        width: 2,
        height: 3,
        projection: 0.5,
        depth: 0.25,
        fastener: 0.125,
        pitchX: 1.5,
        pitchY: 2,
      };
    case 'lock':
      return {
        face: 'back',
        x: 24,
        up: 20,
        width: 1.25,
        height: 1.25,
        mount: 'bore',
        diameter: 0.75,
        depth: 2,
        projection: 0.25,
        lockSpace: 2,
        color: silver,
      };
    case 'latch':
      return {
        face: 'back',
        x: 24,
        up: 20,
        width: 2,
        height: 4,
        depth: 0.5,
        projection: 0.75,
        pull: 2,
      };
    case 'panel':
      return {
        face: 'back',
        x: center,
        up: 18,
        width: 18,
        height: 20,
        depth: 0.75,
        projection: 0.25,
        mount: 'opening',
        openingWidth: 16,
        openingHeight: 18,
        pull: 6,
      };
    case 'caster':
      return {
        ...support,
        width: 3,
        height: 4,
        projection: 4,
        fastener: 0.25,
        pitchX: 2,
        pitchY: 3,
      };
    case 'foot':
      return {
        ...support,
        width: 2,
        height: 2,
        projection: 1.5,
        adjust: 1,
        mount: 'bore',
        diameter: 0.375,
      };
    case 'usb':
      return {
        ...port,
        width: 2,
        height: 1,
        depth: 1.5,
        mount: 'opening',
        openingWidth: 1.5,
        openingHeight: 0.75,
        connector: 'USB',
      };
    case 'headphone':
      return {
        ...port,
        width: 1,
        height: 1,
        depth: 1,
        mount: 'bore',
        diameter: 0.375,
        connector: 'Audio',
      };
    case 'power':
      return {
        ...port,
        face: 'back',
        up: 5,
        width: 3,
        height: 2,
        depth: 2,
        mount: 'opening',
        openingWidth: 2,
        openingHeight: 1.5,
      };
    case 'cup':
      return {
        face: 'right',
        x: side(4),
        up: 29,
        width: 4,
        height: 4,
        depth: 0,
        projection: 4,
        removal: 'up',
        pull: 8,
        color: graphite,
      };
  }
}

export function examplePart(c: Cabinet, kind: AccessoryKind): Accessory {
  return { ...newAccessory(kind), ...setup(c, kind) };
}

function lightingGroup(c: Cabinet) {
  const groups = new Set(c.accessories?.map((p) => p.group));
  let name = 'Accent';
  for (let i = 2; groups.has(name); i++) name = 'Accent ' + i;
  return name;
}

export function exampleParts(c: Cabinet, id: AccessoryExample): Accessory[] {
  const { width } = c.shell;
  const part = (kind: AccessoryKind, values: Setup = {}): Accessory => ({
    ...examplePart(c, kind),
    ...values,
  });
  function pair(kind: 'flipper' | 'nudge' | 'handle' | 'holster') {
    const item = part(kind);
    return [
      { ...item, label: 'Left ' + item.label.toLowerCase() },
      part(kind, { label: 'Right ' + item.label.toLowerCase(), face: 'right' }),
    ];
  }
  switch (id) {
    case 'coin':
    case 'replica':
    case 'hatch':
    case 'stand':
    case 'graphic':
    case 'lightbox':
    case 'kick':
      return [part(id)];
    case 'unlit':
    case 'solid':
    case 'addressed': {
      const group = lightingGroup(c);
      const lighting = id === 'unlit' ? 'off' : id;
      const zone: Setup = { lighting, group, profile: 'Static' };
      const items = [
        part('led', { ...zone, ...(id === 'addressed' ? { channel: 1, channels: 1 } : {}) }),
        part('strip', {
          ...zone,
          ...(id === 'addressed' ? { color: gold, channel: 2, channels: 12 } : {}),
        }),
      ];
      if (id !== 'unlit') items.push(part('driver', { group }), part('supply', { group }));
      return items;
    }
    case 'twin': {
      const items = pair('holster');
      for (const number of [1, 2]) {
        const x = width === null ? null : width * (number === 1 ? 0.25 : 0.75);
        items.push(
          part('player', { label: 'Player ' + number, x }),
          part('pedal', { label: 'Pedal ' + number, x }),
        );
      }
      return [...items, part('bar')];
    }
    case 'sensorFree':
      return [part('holster'), part('player'), part('pedal')];
    case 'pinball':
      return [...pair('flipper'), ...pair('nudge'), part('launch')];
    case 'fourWay':
      return [part('fourWay'), part('aux')];
    case 'stereo':
      return [
        part('speaker', { label: 'Left speaker' }),
        part('speaker', { label: 'Right speaker', x: width === null ? null : width - 5 }),
      ];
    case 'pc':
      return [part('tray'), part('board'), part('gpu'), part('drive'), part('cooler'), part('psu')];
    case 'transport': {
      const items = pair('handle');
      for (const front of [false, true]) {
        for (const right of [false, true]) {
          const { x, y, follow } = cornerSupport(
            c.shell,
            front ? (right ? 'frontRight' : 'frontLeft') : right ? 'rearRight' : 'rearLeft',
            3,
          );
          items.push(
            part('caster', {
              label: (front ? 'Front' : 'Rear') + (right ? ' right caster' : ' left caster'),
              x,
              up: y,
              follow,
            }),
          );
        }
      }
      return items;
    }
    case 'utilities':
      return [part('usb'), part('headphone', { x: width === null ? null : width / 2 + 3 })];
  }
}
