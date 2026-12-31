import { choice, invalid, list, record } from './enclosure-input.mjs';
import type { ControlKind } from './station-model.mjs';

export type ControlHardwareCatalog = 'button' | 'lever' | 'deck';

export interface ControlHardwareRef {
  catalog: ControlHardwareCatalog;
  id: string;
}

export interface ControlRecess {
  diameter: number;
  depth: number;
  offsetX: number;
  offsetY: number;
}

export interface ControlPlate {
  width: number;
  depth: number;
  offsetX: number;
  offsetY: number;
  angle: number;
}

export interface ControlMountSlot {
  length: number;
  angle: number;
}

export interface ControlMountHole {
  dx: number;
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
  offsetX: number;
  offsetY: number;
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
  x: number;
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

const num = (v: unknown, low: number, high: number, label = 'measurement'): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < low || v > high)
    throw Error('Invalid ' + label + '.');
  return v === 0 ? 0 : v;
};
const dim = (v: unknown, hi = 60, lo = 0.125) => num(v, lo, hi, 'dimension');
const off = (v: unknown, lim = 60) => num(v, -lim, lim, 'offset');
const deg = (v: unknown) => num(v, -180, 180, 'angle');
const depth = (v: unknown) => num(v, 0.001, 12, 'depth');
const text = (v: unknown, optional: boolean) => {
  if (typeof v !== 'string' || v.length > 80 || (!optional && !v.trim()) || /\p{Cc}/u.test(v))
    throw Error('Invalid label.');
  return v;
};
const keys = (s: string) => s.split(' ');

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
    if (!d?.enumerable || !Object.hasOwn(d, 'value')) return invalid();
    out[key] = d.value;
  }
  for (const key of req) if (!Object.hasOwn(out, key)) return invalid();
  return out;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DECK_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateHardwareRef(raw: unknown, kind: ControlKind): ControlHardwareRef {
  const row = record(raw, ['catalog', 'id']);
  const catalog = choice(row['catalog'], ['button', 'lever', 'deck'] as const);
  if (expectedHardwareCatalog(kind) !== catalog)
    throw Error('Hardware catalog does not match control type.');
  const id = row['id'];
  if (
    typeof id !== 'string' ||
    (catalog === 'deck' ? id.length > 120 || !DECK_SLUG.test(id) : id.length > 80 || !SLUG.test(id))
  )
    throw Error('Invalid hardware reference ID.');
  return { catalog, id };
}

const HOLE_REQ = keys('dx dy diameter kind depth');
const RECESS_KEYS = keys('diameter depth offsetX offsetY');
const PLATE_KEYS = keys('width depth offsetX offsetY angle');
const UNDER_KEYS = keys('width depth height offsetX offsetY angle');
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
    if (length <= diameter) throw Error('Slot length must exceed width.');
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
    recess = {
      diameter: dim(r['diameter']),
      depth: depth(r['depth']),
      offsetX: off(r['offsetX']),
      offsetY: off(r['offsetY']),
    };
  }
  let plate: ControlPlate | undefined;
  if (row['plate'] !== undefined) {
    const p = record(row['plate'], PLATE_KEYS);
    plate = {
      width: dim(p['width']),
      depth: dim(p['depth']),
      offsetX: off(p['offsetX']),
      offsetY: off(p['offsetY']),
      angle: deg(p['angle']),
    };
  }
  let mounts: ControlMounts | undefined;
  if (row['mounts'] !== undefined) {
    const m = record(row['mounts'], ['pattern', 'holes']);
    const holes = list(m['holes'], 16).map(validateMountHole);
    if (!holes.length) throw Error('Enter at least one mounting hole.');
    mounts = { pattern: text(m['pattern'], true), holes };
  }
  let underside: ControlUnderside | undefined;
  if (row['underside'] !== undefined) {
    const u = record(row['underside'], UNDER_KEYS);
    underside = {
      width: dim(u['width']),
      depth: dim(u['depth']),
      height: dim(u['height'], 60, 0.01),
      offsetX: off(u['offsetX']),
      offsetY: off(u['offsetY']),
      angle: deg(u['angle']),
    };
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
      throw Error('Invalid or duplicate pocket ID.');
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
