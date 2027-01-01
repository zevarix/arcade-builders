import { number } from '../model.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import {
  canonicalJson,
  enclosureDigest,
  freeze,
  MAX_FILE,
  readEnclosureJson,
} from './enclosure-model.mjs';
import { validateMeasuredEnclosure } from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { Support } from './enclosure-installed.mjs';
import { createDraftStore, indexedDraftBackend } from './enclosure-storage.mjs';

export const faces = ['left', 'right', 'rear', 'front', 'bottom', 'top'] as const;
export type Face = (typeof faces)[number];
export type Margins = Record<Face, number | null>;
export type Box = Point3 & { width: number; depth: number; height: number };
type ContactFace = Extract<Support, { kind: 'hard-contact'; state: 'measured' }>['datum'];
export interface Contact {
  axis: 'x' | 'y' | 'z';
  dock: ContactFace;
  part: ContactFace;
}
export interface Source {
  digest: string;
  enclosure: MeasuredEnclosure;
}
export const accessKeys = ['release', 'connector', 'service'] as const;
export interface Slot {
  id: string;
  label: string;
  digest: string;
  orientation: 'front';
  at: Point3;
  growth: Margins;
  path: { face: Exclude<Face, 'bottom'>; distance: number } | null;
  support: Contact | null;
  locator: Contact | null;
  retained: 'yes' | 'no' | 'unknown';
  cable: 'connected' | 'disconnected' | 'absent' | 'unknown';
  release: Box | null;
  connector: Box | null;
  service: Box | null;
}
export interface Receiver {
  datum: string;
  width: number | null;
  depth: number | null;
  height: number | null;
  loss: Margins;
  gap: Margins;
  between: number | null;
}
export type DockConfigurationKind = 'fight' | 'twin-stick' | 'racing' | 'custom';
export interface RacingMountSpec {
  wheelWidth: number | null;
  wheelDepth: number | null;
  wheelHeight: number | null;
  wheelClampThickness: number | null;
  pedalWidth: number | null;
  pedalDepth: number | null;
  pedalHeight: number | null;
  floorBayWidth: number | null;
  floorBayDepth: number | null;
  floorBayHeight: number | null;
  rigidSupport: 'measured' | 'unknown' | 'missing';
  restraint: 'secured' | 'unknown' | 'missing';
  pitchDegrees: number | null;
}
export interface DockConfiguration {
  id: string;
  label: string;
  kind: DockConfigurationKind;
  slots: Slot[];
  racing?: RacingMountSpec;
}
export interface Dock {
  kind: 'arcade-builders-dock';
  schemaVersion: 1 | 2;
  units: 'in';
  id: string;
  label: string;
  receiver: Receiver;
  sources: Source[];
  slots: Slot[];
  obstacles: { id: string; label: string; box: Box }[];
  activeConfigurationId?: string;
  configurations?: DockConfiguration[];
}
export const margins = (n: number | null): Margins => ({
  left: n,
  right: n,
  rear: n,
  front: n,
  bottom: n,
  top: n,
});
export function newDock(): Dock {
  return {
    kind: 'arcade-builders-dock',
    schemaVersion: 1,
    units: 'in',
    id: crypto.randomUUID(),
    label: 'New dock',
    receiver: {
      datum: 'Rear left of shelf',
      width: null,
      depth: null,
      height: null,
      loss: margins(null),
      gap: margins(null),
      between: null,
    },
    sources: [],
    slots: [],
    obstacles: [],
  };
}
export function newSlot(label: string, digest: string): Slot {
  return {
    id: crypto.randomUUID(),
    label,
    digest,
    orientation: 'front',
    at: { x: 0, y: 0, z: 0 },
    growth: margins(null),
    path: null,
    support: null,
    locator: null,
    retained: 'unknown',
    cable: 'unknown',
    release: null,
    connector: null,
    service: null,
  };
}
function text(raw: unknown, id = false) {
  if (
    typeof raw !== 'string' ||
    !raw.trim() ||
    raw.trim() !== raw ||
    raw.length > 80 ||
    Array.from(raw).some((c) => c.charCodeAt(0) < 32) ||
    (id && !/^[a-zA-Z0-9_-]{1,64}$/.test(raw))
  )
    throw Error('Use distinct, nonempty names and valid IDs.');
  return raw;
}
const coordinate = (raw: unknown) => number(raw, -480, 480, 'coordinate');
const span = (raw: unknown) => number(raw, 0.0001, 480, 'measured span');
const optional = (raw: unknown) => (raw === null ? null : span(raw));
const allowance = (raw: unknown) => (raw === null ? null : number(raw, 0, 480, 'allowance'));
function sides(raw: unknown) {
  const r = record(raw, faces),
    result = margins(null);
  for (const f of faces) result[f] = allowance(r[f]);
  return result;
}
function receiverOf(raw: unknown): Receiver {
  const r = record(raw, ['datum', 'width', 'depth', 'height', 'loss', 'gap', 'between']);
  const width = optional(r['width']),
    depth = optional(r['depth']),
    height = optional(r['height']),
    loss = sides(r['loss']);
  for (const [size, lo, hi] of [
    [width, loss.left, loss.right],
    [depth, loss.rear, loss.front],
    [height, loss.bottom, loss.top],
  ] as const)
    if (size !== null && size <= (lo ?? 0) + (hi ?? 0))
      throw Error('Receiver loss leaves no usable space.');
  return {
    datum: text(r['datum']),
    width,
    depth,
    height,
    loss,
    gap: sides(r['gap']),
    between: allowance(r['between']),
  };
}
function point(r: Record<string, unknown>) {
  return { x: coordinate(r['x']), y: coordinate(r['y']), z: coordinate(r['z']) };
}
function box(raw: unknown): Box {
  const r = record(raw, ['x', 'y', 'z', 'width', 'depth', 'height']);
  return {
    ...point(r),
    width: span(r['width']),
    depth: span(r['depth']),
    height: span(r['height']),
  };
}
function faceOf(raw: unknown) {
  const r = record(raw, ['plane', 'u', 'v', 'width', 'depth']);
  return {
    plane: coordinate(r['plane']),
    u: coordinate(r['u']),
    v: coordinate(r['v']),
    width: span(r['width']),
    depth: span(r['depth']),
  };
}
function contact(raw: unknown, seat: boolean): Contact | null {
  if (raw === null) return null;
  const r = record(raw, ['axis', 'dock', 'part']);
  return {
    axis: choice(r['axis'], seat ? (['z'] as const) : (['x', 'y'] as const)),
    dock: faceOf(r['dock']),
    part: faceOf(r['part']),
  };
}
function pathOf(raw: unknown): Slot['path'] {
  if (raw === null) return null;
  const r = record(raw, ['face', 'distance']);
  return {
    face: choice(r['face'], ['left', 'right', 'rear', 'front', 'top'] as const),
    distance: span(r['distance']),
  };
}
function slotOf(raw: unknown, receiver: Receiver): Slot {
  const r = record(raw, [
    'id',
    'label',
    'digest',
    'orientation',
    'at',
    'growth',
    'path',
    'support',
    'locator',
    'retained',
    'cable',
    ...accessKeys,
  ]);
  const at = point(record(r['at'], ['x', 'y', 'z']));
  for (const [n, limit] of [
    [at.x, receiver.width],
    [at.y, receiver.depth],
    [at.z, receiver.height],
  ] as const)
    if (n < 0 || (limit !== null && n >= limit))
      throw Error('Place each seated case origin inside the receiver.');
  return {
    id: text(r['id'], true),
    label: text(r['label']),
    digest: text(r['digest']),
    orientation: choice(r['orientation'], ['front'] as const),
    at,
    growth: sides(r['growth']),
    path: pathOf(r['path']),
    support: contact(r['support'], true),
    locator: contact(r['locator'], false),
    retained: choice(r['retained'], ['yes', 'no', 'unknown'] as const),
    cable: choice(r['cable'], ['connected', 'disconnected', 'absent', 'unknown'] as const),
    release: r['release'] === null ? null : box(r['release']),
    connector: r['connector'] === null ? null : box(r['connector']),
    service: r['service'] === null ? null : box(r['service']),
  };
}
export async function pinEnclosure(raw: unknown): Promise<Source> {
  const enclosure = await validateMeasuredEnclosure(raw);
  if (enclosure.mountingMode === 'cabinet-mounted' || enclosure.body.kind !== 'rectangular')
    throw Error(
      'Choose a portable or dockable enclosure with a measured rectangular case. Fixed decks bypass the dock.',
    );
  return freeze({ digest: await enclosureDigest(canonicalJson(enclosure)), enclosure });
}
function racingSpecOf(raw: unknown): RacingMountSpec {
  const r = record(raw, [
    'wheelWidth',
    'wheelDepth',
    'wheelHeight',
    'wheelClampThickness',
    'pedalWidth',
    'pedalDepth',
    'pedalHeight',
    'floorBayWidth',
    'floorBayDepth',
    'floorBayHeight',
    'rigidSupport',
    'restraint',
    'pitchDegrees',
  ]);
  const pitch = r['pitchDegrees'];
  return {
    wheelWidth: optional(r['wheelWidth']),
    wheelDepth: optional(r['wheelDepth']),
    wheelHeight: optional(r['wheelHeight']),
    wheelClampThickness: optional(r['wheelClampThickness']),
    pedalWidth: optional(r['pedalWidth']),
    pedalDepth: optional(r['pedalDepth']),
    pedalHeight: optional(r['pedalHeight']),
    floorBayWidth: optional(r['floorBayWidth']),
    floorBayDepth: optional(r['floorBayDepth']),
    floorBayHeight: optional(r['floorBayHeight']),
    rigidSupport: choice(r['rigidSupport'], ['measured', 'unknown', 'missing'] as const),
    restraint: choice(r['restraint'], ['secured', 'unknown', 'missing'] as const),
    pitchDegrees: pitch === null ? null : number(pitch, -89.9999, 89.9999, 'deck pitch'),
  };
}
const forbiddenConfigIds = new Set(['__proto__', 'constructor', 'prototype']);
function configurationOf(raw: unknown, receiver: Receiver): DockConfiguration {
  const keys = ['id', 'label', 'kind', 'slots'];
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && Object.hasOwn(raw, 'racing'))
    keys.push('racing');
  const r = record(raw, keys);
  const id = text(r['id'], true);
  if (forbiddenConfigIds.has(id)) throw Error('Choose a different configuration ID.');
  const kind = choice(r['kind'], ['fight', 'twin-stick', 'racing', 'custom'] as const);
  const slots = list(r['slots'], 8).map((entry) => slotOf(entry, receiver));
  return {
    id,
    label: text(r['label']),
    kind,
    slots,
    ...(Object.hasOwn(r, 'racing') ? { racing: racingSpecOf(r['racing']) } : {}),
  };
}
export async function validateDock(raw: unknown): Promise<Dock> {
  // Copy all input before awaiting nested digests.
  const copy: unknown = JSON.parse(canonicalJson(raw, MAX_FILE - 1));
  const version =
    copy && typeof copy === 'object' && !Array.isArray(copy) && 'schemaVersion' in copy
      ? (copy as Record<string, unknown>)['schemaVersion']
      : undefined;
  const v2 = version === 2;
  const r = record(copy, [
    'id',
    'schemaVersion',
    'kind',
    'units',
    'label',
    'receiver',
    'slots',
    'sources',
    'obstacles',
    ...(v2 ? ['activeConfigurationId', 'configurations'] : []),
  ]);
  if (
    r['kind'] !== 'arcade-builders-dock' ||
    (r['schemaVersion'] !== 1 && r['schemaVersion'] !== 2) ||
    r['units'] !== 'in'
  )
    throw Error('Choose a dock JSON file with measurements in inches.');
  const receiver = receiverOf(r['receiver']);
  const slots = list(r['slots'], 8).map((entry) => slotOf(entry, receiver));
  const obstacles = list(r['obstacles'], 24).map((entry) => {
    const item = record(entry, ['id', 'label', 'box']);
    return { id: text(item['id'], true), label: text(item['label']), box: box(item['box']) };
  });
  let configurations: DockConfiguration[] | undefined;
  let activeConfigurationId: string | undefined;
  if (v2) {
    configurations = list(r['configurations'], 8).map((entry) => configurationOf(entry, receiver));
    if (!configurations.length) throw Error('Save at least one dock configuration.');
    if (
      new Set(configurations.map((c) => c.id)).size !== configurations.length ||
      new Set(configurations.map((c) => c.label.toLowerCase())).size !== configurations.length
    )
      throw Error('Each dock configuration needs a unique name and ID.');
    activeConfigurationId = text(r['activeConfigurationId'], true);
    const active = configurations.find((c) => c.id === activeConfigurationId);
    if (!active) throw Error('Active dock configuration was not found.');
    if (canonicalJson(slots) !== canonicalJson(active.slots))
      throw Error('Active dock configuration slots do not match top-level dock slots.');
    const globalSlotIds = configurations.flatMap((c) => c.slots.map((s) => s.id));
    const obstacleIds = obstacles.map((o) => o.id);
    if (
      new Set([...globalSlotIds, ...obstacleIds]).size !==
      globalSlotIds.length + obstacleIds.length
    )
      throw Error('Each slot and obstruction across all configurations needs a unique ID.');
    for (const cfg of configurations) {
      const cfgItems = [...cfg.slots, ...obstacles];
      if (new Set(cfgItems.map((s) => s.label.toLowerCase())).size !== cfgItems.length)
        throw Error('Each slot and obstruction in a configuration needs a unique name.');
    }
  } else {
    const items = [...slots, ...obstacles];
    if (
      new Set(items.map((s) => s.id)).size !== items.length ||
      new Set(items.map((s) => s.label.toLowerCase())).size !== items.length
    )
      throw Error('Each slot and obstruction needs a unique name and ID.');
  }
  const allSlots = configurations ? configurations.flatMap((c) => c.slots) : slots;
  const used = new Set(allSlots.map((s) => s.digest));
  const sources = await Promise.all(
    list(r['sources'], v2 ? 32 : 8).map(async (entry) => {
      const item = record(entry, ['digest', 'enclosure']);
      const source = await pinEnclosure(item['enclosure']);
      if (source.digest !== item['digest'] || !used.delete(source.digest))
        throw Error('Mismatched, unused or duplicate enclosure snapshot.');
      return source;
    }),
  );
  if (used.size) throw Error('A slot has no matching enclosure snapshot.');
  return freeze({
    kind: 'arcade-builders-dock',
    schemaVersion: v2 ? 2 : 1,
    units: 'in',
    id: text(r['id'], true),
    label: text(r['label']),
    receiver,
    slots,
    sources,
    obstacles,
    ...(v2 && activeConfigurationId && configurations
      ? { activeConfigurationId, configurations }
      : {}),
  });
}
export function sourceOf(dock: Dock, slot: Slot) {
  const source = dock.sources.find((s) => s.digest === slot.digest);
  if (!source) throw Error('Missing enclosure snapshot.');
  return source.enclosure;
}
export function syncActiveConfiguration(dock: Dock): Dock {
  if (dock.schemaVersion !== 2 || !dock.configurations || !dock.activeConfigurationId) return dock;
  return {
    ...dock,
    configurations: dock.configurations.map((c) =>
      c.id === dock.activeConfigurationId ? { ...c, slots: dock.slots } : c,
    ),
  };
}
export function prune(dock: Dock): Dock {
  const synced = syncActiveConfiguration(dock);
  const allSlots = synced.configurations
    ? synced.configurations.flatMap((c) => c.slots)
    : synced.slots;
  return {
    ...synced,
    sources: synced.sources.filter((s) => allSlots.some((item) => item.digest === s.digest)),
  };
}
export function nextName(dock: Dock, prefix: string) {
  const allSlots = dock.configurations ? dock.configurations.flatMap((c) => c.slots) : dock.slots;
  const names = new Set([...allSlots, ...dock.obstacles].map((s) => s.label.toLowerCase()));
  let i = 1;
  while (names.has(prefix.toLowerCase() + ' ' + i)) i++;
  return prefix + ' ' + i;
}
export function bindSlot(dock: Dock, source: Source, id?: string) {
  const previous = dock.slots.find((s) => s.id === id);
  if (id !== undefined && !previous) throw Error('Select a slot first.');
  if (previous?.digest === source.digest) return validateDock(dock);
  const slots = previous
    ? dock.slots.map((s) =>
        s === previous ? { ...newSlot(s.label, source.digest), id: s.id, at: s.at } : s,
      )
    : [...dock.slots, newSlot(nextName(dock, 'Stick'), source.digest)];
  const sources = dock.sources.some((s) => s.digest === source.digest)
    ? dock.sources
    : [...dock.sources, source];
  return validateDock(prune({ ...dock, slots, sources }));
}
export async function parseDock(text: string) {
  return validateDock(readEnclosureJson(text));
}
export async function serializeDock(doc: Dock) {
  return canonicalJson(await validateDock(doc), MAX_FILE - 1) + '\n';
}
export const dockStore = createDraftStore(indexedDraftBackend('dock-v1'), {
  parse: parseDock,
  serialize: serializeDock,
});
