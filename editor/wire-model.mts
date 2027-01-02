import {
  readEncoderMount,
  readDisconnect,
  type EncoderMount,
  type Disconnect,
} from './controller-hardware-input.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import {
  validateBrookContacts,
  validateEncoderMeta,
  type EncoderCatalogMeta,
} from './encoder-profiles.mjs';
export { wirePanels } from './wire-targets.mjs';
export { wiringChecks, traceWire } from './wire-checks.mjs';
export { gpEncoder } from './wire-presets.mjs';

export type WireKind = 'signal' | 'ground' | 'power' | 'lighting';
export interface Terminal {
  id: string;
  label: string;
  gpio: string;
  kind: WireKind;
  status: 'available' | 'reserved' | 'unknown' | 'unavailable';
}
export interface Encoder {
  mount?: EncoderMount;
  meta?: EncoderCatalogMeta;
  id: string;
  name: string;
  revision: string;
  firmware: string;
  source: string;
  order: string;
  common: boolean;
  terminals: Terminal[];
}
export interface Link {
  disconnect?: Disconnect;
  installed?: string;
  auto?: true;
  estimate?: { x: number; y: number; loop: number };
  id: string;
  target: string;
  board: string;
  pin: string;
  via: string;
  action: string;
  tag: string;
  color: string;
  plug: string;
  route: { x: number; y: number }[];
  length: number | null;
  slack: number | null;
}
export interface Wiring {
  boards: Encoder[];
  links: Link[];
}
export interface WireTarget {
  hardware?: string;
  station?: { id: string; name: string };
  role?: string;
  id: string;
  panel: string;
  part: string;
  name: string;
  label: string;
  // External interfaces are review markers, never encoder terminals.
  kind: WireKind | 'external';
  x: number | null;
  y: number | null;
  diameter: number | null;
  optional?: boolean;
  unknownMechanisms?: boolean;
}
export interface WirePanel {
  removalCable?: import('./dock-model.mjs').Slot['cable'];
  removalTravel?: number | null;
  dormantPrefixes?: string[];
  id: string;
  name: string;
  width: number | null;
  depth: number | null;
  targets: WireTarget[];
}
export { isDormantTarget } from './dock-restore.mjs';
export interface WiringCheck {
  level: 'conflict' | 'unknown' | 'note';
  message: string;
  target?: string;
  link?: string;
  board?: string;
  pin?: string;
}

export function emptyWiring(): Wiring {
  return { boards: [], links: [] };
}
export function newTerminal(kind: WireKind): Terminal {
  return { id: crypto.randomUUID(), kind, label: '', gpio: '', status: 'unknown' };
}
export function newEncoder(): Encoder {
  return {
    id: crypto.randomUUID(),
    name: 'Manual encoder',
    revision: '',
    firmware: '',
    source: '',
    order: '',
    common: false,
    terminals: [
      { ...newTerminal('signal'), label: 'Input 1' },
      { ...newTerminal('ground'), label: 'Return 1' },
    ],
  };
}
const colors = { signal: '#2467bb', ground: '#475569', lighting: '#08795f', power: '#bd3b1c' };
export function newLink(target: WireTarget): Link {
  if (target.kind === 'external') throw Error('Verify the external interface separately.');
  const id = crypto.randomUUID();
  return {
    id,
    target: target.id,
    board: '',
    pin: '',
    via: '',
    action: '',
    tag: 'W-' + id.slice(0, 6).toUpperCase(),
    color: colors[target.kind],
    plug: '',
    route: [],
    length: null,
    slack: null,
  };
}
// A line on a schematic cannot measure the path through a cabinet.
export function wireLength(link: Link): number | null {
  return link.length === null || link.slack === null ? null : link.length + link.slack;
}

function id(v: unknown, blank = false): string {
  if (typeof v === 'string' && ((blank && !v) || /^[\w-]{1,96}$/.test(v))) return v;
  throw Error('Invalid wiring identifier.');
}
function label(v: unknown, limit = 120): string {
  if (typeof v === 'string' && v.length <= limit && !/[\p{Cc}\u2028\u2029]/u.test(v)) return v;
  throw Error('Use a single line of up to ' + limit + ' characters.');
}
function distance(v: unknown) {
  if (v === null) return null;
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100000) return v;
  throw Error('Use a length from 0 to 100,000 inches or leave it unknown.');
}
function axis(v: unknown) {
  if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10000) return v;
  throw Error('Wire bend exceeds the measured drawing range.');
}
function unique<T extends { id: string }>(rows: T[]): T[] {
  if (new Set(rows.map((r) => r.id)).size !== rows.length)
    throw Error('Duplicate wiring identifier.');
  return rows;
}
const fields = (names: string) => names.split(' ');
function terminal(raw: unknown): Terminal {
  const r = record(raw, fields('id label gpio kind status'));
  return {
    id: id(r['id']),
    label: label(r['label']),
    gpio: label(r['gpio']),
    kind: choice(r['kind'], ['signal', 'ground', 'power', 'lighting']),
    status: choice(r['status'], ['available', 'reserved', 'unknown', 'unavailable']),
  };
}
function optional(raw: unknown, names: string) {
  return fields(names).filter((k) => raw && typeof raw === 'object' && Object.hasOwn(raw, k));
}
function encoder(raw: unknown): Encoder {
  const r = record(raw, [
    ...fields('id name revision firmware source order common terminals'),
    ...optional(raw, 'mount meta'),
  ]);
  if (typeof r['common'] !== 'boolean')
    throw Error('Specify whether this board supports common ground.');
  const out: Encoder = {
    id: id(r['id']),
    name: label(r['name']),
    revision: label(r['revision']),
    firmware: label(r['firmware']),
    source: label(r['source'], 512),
    order: label(r['order']),
    common: r['common'],
    terminals: unique(list(r['terminals'], 128).map(terminal)),
  };
  if ('mount' in r) out.mount = readEncoderMount(r['mount']);
  if ('meta' in r) out.meta = validateEncoderMeta(r['meta']);
  validateBrookContacts(out);
  return out;
}

function anchor(raw: unknown) {
  const r = record(raw, ['x', 'y', 'loop']);
  const x = axis(r['x']),
    y = axis(r['y']),
    loop = distance(r['loop']);
  if (x < 0 || y < 0 || loop === null) throw Error('Invalid encoder location or loop.');
  return { x, y, loop };
}
function link(raw: unknown): Link {
  const r = record(raw, [
    ...optional(raw, 'auto estimate disconnect installed'),
    ...fields('id target board pin via action tag color plug route length slack'),
  ]);
  const color = r['color'],
    target = r['target'],
    tag = label(r['tag']);
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))
    throw Error('Use a six-digit wire color.');
  if (typeof target !== 'string' || !/^[\w:-]{1,512}$/.test(target))
    throw Error('Invalid control terminal identity.');
  if (target.startsWith('parts:') && target.endsWith(':external'))
    throw Error('A pedal interface cannot be wired as a switch.');
  if (target.startsWith('players:') && target.endsWith(':external'))
    throw Error('A steering interface cannot be wired as a switch.');
  if (!tag.trim()) throw Error('Enter a wire ID.');
  if ('auto' in r && r['auto'] !== true) throw Error('Invalid automatic wiring marker.');
  const stamp = r['installed'];
  if ('installed' in r && (typeof stamp !== 'string' || !/^[0-9a-f]{8}$/.test(stamp)))
    throw Error('Invalid installation record.');
  const out: Link = {
    id: id(r['id']),
    target,
    board: id(r['board'], true),
    pin: id(r['pin'], true),
    via: id(r['via'], true),
    action: label(r['action']),
    tag,
    color,
    plug: label(r['plug']),
    route: list(r['route'], 48).map((v) => {
      const p = record(v, ['x', 'y']);
      return { x: axis(p['x']), y: axis(p['y']) };
    }),
    length: distance(r['length']),
    slack: distance(r['slack']),
  };
  if (typeof stamp === 'string') out.installed = stamp;
  if ('disconnect' in r) out.disconnect = readDisconnect(r['disconnect']);
  if ('auto' in r) out.auto = true;
  if ('estimate' in r) out.estimate = anchor(r['estimate']);
  return out;
}
// Stale references survive imports so that a removed board, slot, or control
// leaves a visible repairable connection rather than an inferred replacement.
export function validateWiring(raw: unknown): Wiring {
  const r = record(raw, ['boards', 'links']);
  const links = unique(list(r['links'], 2048).map(link));
  if (new Set(links.map((l) => l.target)).size !== links.length)
    throw Error('Duplicate control terminal assignment. Use one wire per control terminal.');
  return { boards: unique(list(r['boards'], 16).map(encoder)), links };
}
