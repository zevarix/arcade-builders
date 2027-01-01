import { choice, invalid, list, record } from './enclosure-input.mjs';
import type { ControlKind } from './station-model.mjs';

// Canonical inch deck machining coordinates:
// - Deck origin (0, 0) is the rear-left corner; +x runs right, +u/+y runs forward toward the player.
// - Positive angles rotate clockwise in the deck (x, u) plane, matching station.angle (#650).
// - Per-control offsets (offsetX/dx, offsetY/dy) are station-local (+right, +forward) and rotate
//   rigidly with station.angle around the station anchor. DeckPocket x/y are in deck coordinates.

export type ControlHardwareCatalog = 'button' | 'lever' | 'deck';

export interface ControlHardwareRef {
  catalog: ControlHardwareCatalog;
  id: string;
}

export interface ControlRecess {
  diameter: number;
  depth: number;
  /** Station-local offset right of control center (inches). */
  offsetX: number;
  /** Station-local offset forward of control center (inches). */
  offsetY: number;
}

export interface ControlPlate {
  width: number;
  depth: number;
  /** Station-local offset right of control center (inches). */
  offsetX: number;
  /** Station-local offset forward of control center (inches). */
  offsetY: number;
  /** Clockwise rotation relative to the player station (degrees). */
  angle: number;
  /** Optional measured plate thickness (inches); omitted when unknown. */
  thickness?: number | null;
}

export interface ControlMountSlot {
  length: number;
  /** Clockwise slot orientation relative to the player station (degrees). */
  angle: number;
}

export interface ControlMountHole {
  /** Station-local offset right of control center (inches). */
  dx: number;
  /** Station-local offset forward of control center (inches). */
  dy: number;
  diameter: number;
  kind: 'through' | 'blind';
  depth: number | null;
  slot?: ControlMountSlot;
}

export interface ControlMounts {
  pattern: string;
  holes: ControlMountHole[];
}

export interface ControlUnderside {
  width: number;
  depth: number;
  height: number;
  /** Station-local offset right of control center (inches). */
  offsetX: number;
  /** Station-local offset forward of control center (inches). */
  offsetY: number;
  /** Clockwise rotation relative to the player station (degrees). */
  angle: number;
}

export interface ControlMachining {
  hardware?: ControlHardwareRef | null;
  hole: number | null;
  recess?: ControlRecess;
  plate?: ControlPlate;
  mounts?: ControlMounts;
  underside?: ControlUnderside;
}

export interface DeckPocket {
  id: string;
  label: string;
  /** Pocket center from deck left edge (inches). */
  x: number;
  /** Pocket center from deck rear edge toward player (inches). */
  y: number;
  width: number;
  height: number;
  radius: number;
  depth: number;
}

export type ControlMachiningState = 'unmeasured' | 'incomplete' | 'conflict' | 'measured';

export type DeckConflictKind =
  | 'edge'
  | 'outline'
  | 'display'
  | 'trim'
  | 'neighbor'
  | 'underside'
  | 'framing'
  | 'thickness'
  | 'pocket';

export interface DeckConflict {
  kind: DeckConflictKind;
  controlId?: string;
  stationId?: string;
  otherId?: string;
  pocketId?: string;
  message: string;
}

export interface DeckMachiningDraft {
  controls: Record<string, ControlMachining | undefined>;
  /** Omitting `pockets` preserves existing deck pockets; passing `[]` clears them. */
  pockets?: DeckPocket[];
}

export interface DeckMachiningTarget {
  kind: 'deck';
  id: 'players';
  label: string;
  mode: 'integrated' | 'removable';
  width: number | null;
  depth: number | null;
  thickness: number | null;
  stationCount: number;
  controlCount: number;
  pitch: number | null;
}

export interface DeckPoint {
  x: number;
  u: number;
  angle: number;
}

const RAD = Math.PI / 180;

export function wrapDeckAngle(deg: number): number {
  let w = deg;
  while (w <= -180) w += 360;
  while (w > 180) w -= 360;
  return w === 0 ? 0 : w;
}

// Rigid station-local -> deck transform matching stationFrame(c) (#650).
export function stationLocalToDeck(
  station: { readonly x: number | null; readonly up: number | null; readonly angle: number | null },
  localX: number,
  localU: number,
  localAngle = 0,
): DeckPoint | null {
  const { x, up, angle } = station;
  if (x === null || up === null || angle === null) return null;
  const c = Math.cos(angle * RAD);
  const s = Math.sin(angle * RAD);
  return {
    x: x + c * localX - s * localU,
    u: up + s * localX + c * localU,
    angle: wrapDeckAngle(angle + localAngle),
  };
}

export function deckControlKey(stationId: string, controlId: string): string {
  return stationId + ':' + controlId;
}

export function expectedHardwareCatalog(kind: ControlKind): ControlHardwareCatalog | null {
  if (kind === 'button' || kind === 'aux') return 'button';
  if (kind === 'stick') return 'lever';
  return kind === 'trackball' || kind === 'spinner' ? 'deck' : null;
}

export function isEmptyControlMachining(value: ControlMachining | undefined): boolean {
  return (
    !value ||
    (value.hardware == null &&
      value.hole === null &&
      !value.recess &&
      !value.plate &&
      !value.mounts &&
      !value.underside)
  );
}

const own = Object.hasOwn;
const fail = (msg: string): never => {
  throw Error(msg);
};
const num = (v: unknown, low: number, high: number, label = 'measurement'): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high
    ? v === 0
      ? 0
      : v
    : fail('Invalid ' + label + '.');
const dim = (v: unknown, hi = 60, lo = 0.125) => num(v, lo, hi, 'dimension');
const off = (v: unknown, lim = 60) => num(v, -lim, lim, 'offset');
const deg = (v: unknown) => num(v, -180, 180, 'angle');
const depth = (v: unknown) => num(v, 0.001, 12, 'depth');
const text = (v: unknown, optional: boolean) =>
  typeof v === 'string' && v.length <= 80 && (optional || v.trim()) && !/\p{Cc}/u.test(v)
    ? v
    : fail('Invalid label.');
const keys = (s: string) => s.split(' ');
const xy = (o: Record<string, unknown>) => ({
  offsetX: off(o['offsetX']),
  offsetY: off(o['offsetY']),
});
const box = (o: Record<string, unknown>) => ({
  width: dim(o['width']),
  depth: dim(o['depth']),
  ...xy(o),
  angle: deg(o['angle']),
});

// Plain, data-only record with required and optional keys; never invokes input accessors.
export function plainRecord(
  raw: unknown,
  req: readonly string[],
  opt: readonly string[] = [],
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) return invalid();
  const allowed = new Set([...req, ...opt]);
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(raw)) {
    if (typeof key !== 'string' || !allowed.has(key)) return invalid();
    const d = Object.getOwnPropertyDescriptor(raw, key);
    if (!d?.enumerable || !own(d, 'value')) return invalid();
    out[key] = d.value;
  }
  for (const key of req) if (!own(out, key)) return invalid();
  return out;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DECK_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateHardwareRef(raw: unknown, kind: ControlKind): ControlHardwareRef {
  const row = record(raw, ['catalog', 'id']);
  const catalog = choice(row['catalog'], ['button', 'lever', 'deck'] as const);
  if (expectedHardwareCatalog(kind) !== catalog) fail('Mismatched hardware catalog.');
  const id = row['id'];
  if (
    typeof id !== 'string' ||
    (catalog === 'deck' ? id.length > 120 || !DECK_SLUG.test(id) : id.length > 80 || !SLUG.test(id))
  )
    return fail('Invalid hardware ID.');
  return { catalog, id };
}

const HOLE_REQ = keys('dx dy diameter kind depth');
const RECESS_KEYS = keys('diameter depth offsetX offsetY');
const PLATE_KEYS = keys('width depth offsetX offsetY angle');
const UNDER_KEYS = [...PLATE_KEYS, 'height'];
const POCKET_KEYS = keys('id label x y width height radius depth');
const OPT_KEYS = keys('hardware recess plate mounts underside');

function validateMountHole(raw: unknown): ControlMountHole {
  const row = plainRecord(raw, HOLE_REQ, ['slot']);
  const diameter = num(row['diameter'], 0.02, 8, 'mount hole');
  const kind = choice(row['kind'], ['through', 'blind'] as const);
  const d = kind === 'through' ? (row['depth'] === null ? null : invalid()) : depth(row['depth']);
  let slot: ControlMountSlot | undefined;
  if (row['slot'] !== undefined) {
    const s = record(row['slot'], ['length', 'angle']);
    const length = num(s['length'], 0.02, 12, 'slot length');
    if (length <= diameter) fail('Slot length must exceed width.');
    slot = { length, angle: deg(s['angle']) };
  }
  return {
    dx: off(row['dx']),
    dy: off(row['dy']),
    diameter,
    kind,
    depth: d,
    ...(slot ? { slot } : {}),
  };
}

export function validateControlMachining(
  value: unknown,
  kind: ControlKind,
): ControlMachining | undefined {
  if (value === undefined) return undefined;
  const row = plainRecord(value, ['hole'], OPT_KEYS);
  const hardware = row['hardware'] == null ? undefined : validateHardwareRef(row['hardware'], kind);
  const hole = row['hole'] === null ? null : num(row['hole'], 0.02, 24, 'opening');
  let recess: ControlRecess | undefined;
  if (row['recess'] !== undefined) {
    const r = record(row['recess'], RECESS_KEYS);
    const diameter = dim(r['diameter']);
    const o = xy(r);
    if (hole !== null && Math.hypot(o.offsetX, o.offsetY) + hole / 2 >= diameter / 2 - 1e-7)
      fail('Recess does not contain opening.');
    recess = { diameter, depth: depth(r['depth']), ...o };
  }
  let plate: ControlPlate | undefined;
  if (row['plate'] !== undefined) {
    const p = plainRecord(row['plate'], PLATE_KEYS, ['thickness']);
    const thickness = p['thickness'] == null ? undefined : num(p['thickness'], 0.001, 2, 'plate');
    plate = { ...box(p), ...(thickness !== undefined ? { thickness } : {}) };
  }
  let mounts: ControlMounts | undefined;
  if (row['mounts'] !== undefined) {
    const m = record(row['mounts'], ['pattern', 'holes']);
    const holes = list(m['holes'], 16).map(validateMountHole);
    if (!holes.length) fail('Add at least one mount hole.');
    mounts = { pattern: text(m['pattern'], true), holes };
  }
  let underside: ControlUnderside | undefined;
  if (row['underside'] !== undefined) {
    const u = record(row['underside'], UNDER_KEYS);
    underside = { ...box(u), height: dim(u['height'], 60, 0.01) };
  }
  const result: ControlMachining = {
    ...(hardware ? { hardware } : {}),
    hole,
    ...(recess ? { recess } : {}),
    ...(plate ? { plate } : {}),
    ...(mounts ? { mounts } : {}),
    ...(underside ? { underside } : {}),
  };
  return isEmptyControlMachining(result) ? undefined : result;
}

const maxCoord = (span: number | null | undefined) =>
  span != null && Number.isFinite(span) && span > 0 ? Math.min(500, Math.max(200, span + 60)) : 500;

export function validateDeckPockets(
  value: unknown,
  deckWidth?: number | null,
  deckDepth?: number | null,
): DeckPocket[] | undefined {
  if (value === undefined) return undefined;
  const rows = list(value, 100);
  if (!rows.length) return undefined;
  const ids = new Set<string>();
  const xLim = maxCoord(deckWidth);
  const yLim = maxCoord(deckDepth);
  return rows.map((entry): DeckPocket => {
    const p = record(entry, POCKET_KEYS);
    const id = p['id'];
    if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || ids.has(id))
      return fail('Invalid pocket ID.');
    ids.add(id);
    const width = dim(p['width'], 500);
    const height = dim(p['height'], 500);
    return {
      id,
      label: text(p['label'], false),
      x: off(p['x'], xLim),
      y: off(p['y'], yLim),
      width,
      height,
      radius: num(p['radius'], 0, Math.min(width, height) / 2, 'radius'),
      depth: depth(p['depth']),
    };
  });
}
