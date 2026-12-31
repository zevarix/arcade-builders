import { readBoards, type BoardPlacement } from './pcb-profile.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { validateDisplayStand, type DisplayStand } from './display-stand-model.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { record, choice, list } from './enclosure-input.mjs';

export type Measurement = number | null;
export interface Rectangle {
  width: Measurement;
  height: Measurement;
  x: Measurement;
  up: Measurement;
}
export interface Size {
  width: Measurement;
  height: Measurement;
  depth: Measurement;
}
export interface Body extends Size {
  x: Measurement;
  y: Measurement;
  z: Measurement;
  tilt: Measurement;
}
export interface Datum {
  x: Measurement;
  up: Measurement;
  behind: Measurement;
}
export type Zone = Size & Datum;
export interface Cover {
  size: Rectangle;
  opening: Rectangle;
  thickness: Measurement;
  gap: Measurement;
  pull: Measurement;
  retention: string;
}
export interface Display {
  // Omitted for cabinet-mounted displays, preserving existing cabinet digests.
  external?: true;
  // Omitted unless an external display stand is explicitly modeled.
  stand?: DisplayStand;
  body: Body;
  active: Rectangle;
  datum: Datum;
  bracket: Zone;
  plug: Zone;
  tool: Zone;
  button: Zone;
  vent: Zone;
  cover: Cover | null;
  model: string;
  mass: Measurement;
  compatibility: string;
  orientation: string;
  attachment: string;
}
export interface Insert extends Size {
  label: string;
  pull: Measurement;
  power: Measurement;
  air: Measurement;
  retention: string;
}
export interface Marquee {
  body: Body;
  mode: 'printed' | 'screen';
  printed: Insert;
  screen: Insert;
}
export const moduleKinds = {
  audio: 'Audio',
  computer: 'Computer',
  power: 'Power supply',
  fan: 'Fan',
  filter: 'Filter',
  other: 'Other',
};
export type ModuleKind = keyof typeof moduleKinds;
export function isModuleKind(key: string): key is ModuleKind {
  return Object.hasOwn(moduleKinds, key);
}
export interface Module {
  id: string;
  label: string;
  kind: ModuleKind;
  body: Body;
  service: Zone;
}
export interface Equipment {
  center: 'opening' | 'cabinet';
  display: Display | null;
  marquee: Marquee | null;
  modules: Module[];
  boards?: BoardPlacement[];
  gap: Measurement;
  tolerance: Measurement;
  source: string;
  review: string | null;
}
export const maxModules = 16;
function size(): Size {
  return { width: null, height: null, depth: null };
}
function body(): Body {
  return { ...size(), x: null, y: null, z: null, tilt: null };
}
function rect(): Rectangle {
  return { width: null, height: null, x: null, up: null };
}
function datum(): Datum {
  return { x: null, up: null, behind: null };
}
function zone(): Zone {
  return { ...size(), ...datum() };
}
export function newCover(): Cover {
  return { size: rect(), opening: rect(), thickness: null, gap: null, pull: null, retention: '' };
}
export function newDisplay(): Display {
  return {
    body: body(),
    active: rect(),
    datum: datum(),
    bracket: zone(),
    plug: zone(),
    tool: zone(),
    button: zone(),
    vent: zone(),
    cover: null,
    model: '',
    mass: null,
    compatibility: '',
    orientation: '',
    attachment: '',
  };
}
function insert(): Insert {
  return { ...size(), label: '', pull: null, power: null, air: null, retention: '' };
}
export function newMarquee(): Marquee {
  return { body: body(), mode: 'printed', printed: insert(), screen: insert() };
}
export function newModule(kind: ModuleKind): Module {
  return { id: crypto.randomUUID(), kind, label: moduleKinds[kind], body: body(), service: zone() };
}
export function emptyEquipment(): Equipment {
  return {
    center: 'opening',
    display: null,
    marquee: null,
    modules: [],
    gap: null,
    tolerance: null,
    source: '',
    review: null,
  };
}

// The worked shell's measured example is opt-in and never supplies mounting evidence.
export function equipmentExample(): Equipment {
  const d = newDisplay(),
    m = newMarquee();
  d.model = 'Example display';
  d.body = { width: 34, height: 20, depth: 3, x: 19.25, y: 10, z: 49, tilt: 10 };
  d.active = { width: 31, height: 17.5, x: 0, up: 0 };
  d.datum = { x: 0, up: 0, behind: 3 };
  d.cover = {
    size: { width: 36, height: 23, x: 0, up: 0 },
    opening: { width: 31.5, height: 18, x: 0, up: 0 },
    thickness: 0.25,
    gap: 0.5,
    pull: 8,
    retention: '',
  };
  m.body = { width: 36, height: 7, depth: 6, x: 19.25, y: 17, z: 68, tilt: 0 };
  m.printed = {
    ...insert(),
    label: 'Example backlit sign',
    width: 35,
    height: 6.5,
    depth: 2,
    pull: 7,
  };
  m.screen = {
    ...insert(),
    label: 'Example digital sign',
    width: 35,
    height: 6,
    depth: 4,
    pull: 7,
  };
  return {
    ...emptyEquipment(),
    display: d,
    marquee: m,
    source: 'Worked example · replace with your measurements',
  };
}
function number(raw: unknown, field: string): Measurement {
  if (raw === null) return null;
  const positive = ['width', 'height', 'depth', 'thickness', 'mass', 'pull'].includes(field);
  const signed = ['x', 'y', 'z', 'up', 'behind', 'tilt'].includes(field);
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    Math.abs(raw) > (field === 'tilt' ? 90 : 1000) ||
    (!signed && raw < 0) ||
    (positive && raw === 0)
  )
    throw Error('Check equipment ' + field + '.');
  return raw;
}
function note(value: unknown, required = false) {
  if (
    typeof value !== 'string' ||
    value.length > 120 ||
    /[\p{Cc}]/u.test(value) ||
    (required && !value.trim())
  )
    throw Error('Invalid equipment name or reference.');
  return value;
}
// Validate exactly the measurement keys of a new record. Never merge imported properties.
function measures<T extends object>(raw: unknown, blank: T): T {
  const r = record(raw, Object.keys(blank));
  for (const k of Object.keys(blank)) Object.assign(blank, { [k]: number(r[k], k) });
  return blank;
}
function parseCover(raw: unknown): Cover {
  const c = record(raw, Object.keys(newCover()));
  return {
    size: measures(c['size'], rect()),
    opening: measures(c['opening'], rect()),
    gap: number(c['gap'], 'gap'),
    thickness: number(c['thickness'], 'thickness'),
    pull: number(c['pull'], 'pull'),
    retention: note(c['retention']),
  };
}
function parseDisplay(raw: unknown): Display {
  const d = newDisplay(),
    separate = !!raw && typeof raw === 'object' && Object.hasOwn(raw, 'external'),
    withStand = !!raw && typeof raw === 'object' && Object.hasOwn(raw, 'stand'),
    r = record(raw, [
      ...Object.keys(d),
      ...(separate ? ['external'] : []),
      ...(withStand ? ['stand'] : []),
    ]);
  if (withStand && (!separate || r['external'] !== true))
    throw Error('Display stand requires an external display.');
  if (separate) {
    if (r['external'] !== true) throw Error('Invalid display placement.');
    d.external = true;
  }
  if (withStand) d.stand = validateDisplayStand(r['stand']);
  d.body = measures(r['body'], body());
  d.active = measures(r['active'], rect());
  d.datum = measures(r['datum'], datum());
  d.mass = number(r['mass'], 'mass');
  for (const key of ['model', 'compatibility', 'orientation', 'attachment'] as const)
    d[key] = note(r[key]);
  for (const key of ['bracket', 'plug', 'tool', 'button', 'vent'] as const)
    d[key] = measures(r[key], zone());
  d.cover = r['cover'] === null ? null : parseCover(r['cover']);
  return d;
}
function parseInsert(raw: unknown): Insert {
  const a = insert(),
    r = record(raw, Object.keys(a));
  for (const key of ['width', 'height', 'depth', 'pull', 'power', 'air'] as const)
    a[key] = number(r[key], key);
  a.label = note(r['label']);
  a.retention = note(r['retention']);
  return a;
}
function parseMarquee(raw: unknown): Marquee {
  const r = record(raw, Object.keys(newMarquee()));
  return {
    body: measures(r['body'], body()),
    mode: choice(r['mode'], ['printed', 'screen'] as const),
    printed: parseInsert(r['printed']),
    screen: parseInsert(r['screen']),
  };
}
export function validateEquipment(raw: unknown): Equipment {
  // Keep the original exact shape until a board is actually placed. Readers
  // without board support reject the extra key instead of dropping hardware.
  const keys = Object.keys(emptyEquipment());
  const placed = raw && typeof raw === 'object' && Object.hasOwn(raw, 'boards');
  if (placed) keys.push('boards');
  const r = record(raw, keys);
  const ids = new Set(['display', 'marquee', 'cover']);
  const modules = list(r['modules'], maxModules).map((value) => {
    const {
      id,
      kind,
      label,
      body: b,
      service,
    } = record(value, ['id', 'kind', 'label', 'body', 'service']);
    if (
      typeof id !== 'string' ||
      !/^[a-z0-9_-]{1,60}$/i.test(id) ||
      ids.has(id) ||
      typeof kind !== 'string' ||
      !isModuleKind(kind)
    )
      throw Error('Invalid equipment ID or type.');
    ids.add(id);
    return {
      id,
      kind,
      label: note(label, true),
      body: measures(b, body()),
      service: measures(service, zone()),
    };
  });
  const boards = placed ? readBoards(r['boards']) : undefined;
  const labels = new Set<string>();
  for (const b of boards ?? []) {
    if (ids.has(b.id)) throw Error('Duplicate equipment ID.');
    if (labels.has(b.label)) throw Error('Give each cabinet board a distinct label.');
    ids.add(b.id);
    labels.add(b.label);
  }
  const review = r['review'];
  if (review !== null && (typeof review !== 'string' || !/^[a-f0-9]{64}$/.test(review)))
    throw Error('Invalid review reference.');
  return {
    center: choice(r['center'], ['opening', 'cabinet'] as const),
    modules,
    ...(boards ? { boards } : {}),
    display: r['display'] === null ? null : parseDisplay(r['display']),
    marquee: r['marquee'] === null ? null : parseMarquee(r['marquee']),
    gap: number(r['gap'], 'gap'),
    tolerance: number(r['tolerance'], 'tolerance'),
    source: note(r['source']),
    review,
  };
}
export function previewOffset(
  c: Cabinet,
  width: number,
  left: number,
  right: number,
  panel: number,
) {
  return (width - panel + (c.equipment?.center === 'cabinet' ? 0 : left - right)) / 2;
}
export async function reviewKey(c: Cabinet) {
  const m = c.mount;
  return enclosureDigest(
    canonicalJson({
      ...(c.geometry?.custom.length ? { geometry: c.geometry } : {}),
      ...(c.form ? { form: c.form } : {}),
      ...(c.motion ? { motion: c.motion } : {}),
      ...(c.players ? { players: c.players } : {}),
      ...(c.accessories ? { accessories: c.accessories } : {}),
      ...(c.installation ? { installation: c.installation } : {}),
      ...(c.woodworking ? { woodworking: c.woodworking } : {}),
      ...(c.rails ? { rails: c.rails } : {}),
      ...(c.construction ? { construction: c.construction } : {}),
      ...(c.trim ? { trim: c.trim } : {}),
      ...(c.electronics ? { electronics: c.electronics } : {}),
      shell: c.shell,
      equipment: c.equipment ? { ...c.equipment, review: null } : null,
      mount: m ? { ...m, source: m.digest } : null,
      preview: c.surfaces?.preview ? (c.source?.sha256 ?? null) : null,
    }),
  );
}
