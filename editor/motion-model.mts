import type { Cabinet } from './cabinet-model.mjs';
import { record, choice, invalid } from './enclosure-input.mjs';

export const motionKinds = {
  lift: 'Vertical lift',
  hinge: 'Folding display',
  case: 'Portable lid',
  rotation: 'Rotating display',
} as const;
export type MotionKind = keyof typeof motionKinds;
export const motionFields = {
  travel: 'Travel',
  stop: 'Stop limit',
  pivotX: 'Pivot across',
  pivotUp: 'Pivot up',
  pivotBehind: 'Pivot behind',
  rim: 'Frame border',
  backing: 'Back thickness',
  shelf: 'Shelf underside',
  wall: 'Rear wall gap',
  slack: 'Available slack',
  bend: 'Minimum bend radius',
  routed: 'Routed bend radius',
  service: 'Service access behind',
  driveWidth: 'Mechanism width',
  driveHeight: 'Mechanism height',
  driveDepth: 'Mechanism depth',
  driveBehind: 'Mechanism behind pivot',
  bundle: 'Stored cable height',
};
export type MotionField = keyof typeof motionFields;
export type DisplayMotion = Record<MotionField, number | null> & {
  kind: MotionKind;
  powered: boolean;
};
export const isMotionField = (k: string): k is MotionField => Object.hasOwn(motionFields, k);
export const degrees = (kind: MotionKind, key: MotionField) =>
  kind !== 'lift' && (key === 'travel' || key === 'stop');

export function exampleMotion(c: Cabinet, kind: MotionKind): DisplayMotion {
  const b = c.equipment?.display?.body;
  const folding = kind === 'case' || kind === 'hinge';
  const travel = kind === 'lift' ? 20 : folding && b?.tilt != null ? 90 + b.tilt : 90;
  const rim = 0.5;
  return {
    kind,
    powered: kind === 'lift',
    travel: travel <= 0 ? null : travel,
    stop: travel <= 0 ? null : travel,
    pivotX: 0,
    pivotUp: folding ? (b?.height ? -b.height / 2 - rim : null) : 0,
    pivotBehind: 0,
    rim,
    backing: 0.25,
    wall: null,
    shelf: null,
    slack: null,
    bend: null,
    routed: null,
    service: null,
    driveWidth: kind === 'lift' ? 4 : null,
    driveHeight: kind === 'lift' ? 20 : null,
    driveDepth: kind === 'lift' ? 2 : null,
    driveBehind: b?.depth != null ? b.depth + 0.5 : null,
    bundle: null,
  };
}
export function validateMotion(raw: unknown): DisplayMotion {
  const r = record(raw, ['kind', 'powered', ...Object.keys(motionFields)]);
  const kind = choice(r['kind'], ['lift', 'hinge', 'case', 'rotation'] as const);
  const powered = r['powered'];
  if (typeof powered !== 'boolean') return invalid();
  function read(k: MotionField) {
    const n = r[k];
    if (n === null) return null;
    const signed =
      k.startsWith('pivot') || k === 'driveBehind' || (k === 'travel' && kind === 'rotation');
    if (
      typeof n !== 'number' ||
      !Number.isFinite(n) ||
      Math.abs(n) > (degrees(kind, k) ? 180 : 1000) ||
      (!signed && n < 0) ||
      (n === 0 && ['travel', 'driveWidth', 'driveHeight', 'driveDepth'].includes(k))
    )
      throw Error('Check ' + motionFields[k].toLowerCase() + '.');
    return n;
  }
  return {
    kind,
    powered,
    travel: read('travel'),
    stop: read('stop'),
    pivotX: read('pivotX'),
    pivotUp: read('pivotUp'),
    pivotBehind: read('pivotBehind'),
    rim: read('rim'),
    backing: read('backing'),
    shelf: read('shelf'),
    wall: read('wall'),
    slack: read('slack'),
    bend: read('bend'),
    routed: read('routed'),
    service: read('service'),
    driveWidth: read('driveWidth'),
    driveHeight: read('driveHeight'),
    driveDepth: read('driveDepth'),
    driveBehind: read('driveBehind'),
    bundle: read('bundle'),
  };
}
