import { normalizeDesign, number } from '../model.mjs';
import type { Design } from '../model.mjs';

export type MountingMode = 'portable' | 'dockable' | 'cabinet-mounted';
export type AccessStrategy =
  'unknown' | 'hinged-top' | 'removable-top' | 'removable-bottom' | 'other';
export interface UsableInterior {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}
export type EnclosureBody =
  | { kind: 'unknown' }
  | { kind: 'cabinet-provided' }
  | {
      kind: 'rectangular';
      width: number;
      depth: number;
      rearTop: number;
      frontTop: number;
      // Uniform measured side stock and flat base stock; null is unknown.
      wallThickness: number | null;
      baseThickness: number | null;
      // Independently measured conservative rectangular usable volume.
      usableInterior: UsableInterior | null;
    };
export interface PanelPose {
  x: number;
  y: number;
  zRear: number;
  zFront: number;
}
export interface EnclosureFields {
  id: string;
  label: string;
  mountingMode: MountingMode;
  accessStrategy: AccessStrategy;
  datumLabel: string;
  body: EnclosureBody;
  pose: PanelPose | null;
}
interface PanelSnapshot {
  version: Design['version'];
  sha256: string;
  design: Design;
}
export interface EnclosureDocument extends EnclosureFields {
  kind: 'arcade-builders-enclosure';
  schemaVersion: 1;
  source: PanelSnapshot;
}

// Independent internal E1 envelope; these are digital bounds, not fabrication limits.
const MAX_SNAPSHOT = 1024 * 1024;
export const MAX_FILE = 2 * 1024 * 1024;
const MAX_DEPTH = 32;
const MAX_NODES = 100_000;
const MAX_DIMENSION = 120;
const encoder = new TextEncoder();
const fieldKeys = [
  'id',
  'label',
  'mountingMode',
  'accessStrategy',
  'datumLabel',
  'body',
  'pose',
] as const;
const documentKeys = ['kind', 'schemaVersion', 'source', ...fieldKeys] as const;

function jsonError(): never {
  throw Error('Invalid or oversized JSON value in enclosure.');
}

// Ordinal key order, preserved array order, JSON number/string representation.
// Inspect descriptors instead of invoking user-supplied getters or toJSON.
export function canonicalJson(raw: unknown, limit = MAX_FILE): string {
  const chunks: string[] = [];
  const active = new Set<object>();
  let bytes = 0,
    nodes = 0;
  function append(chunk: string): void {
    if (chunk.length > limit || (bytes += encoder.encode(chunk).length) > limit) jsonError();
    chunks.push(chunk);
  }
  function valueOf(object: object, key: PropertyKey): unknown {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) jsonError();
    const value: unknown = descriptor.value;
    return value;
  }
  function visit(value: unknown, depth: number): void {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) jsonError();
    if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string' ||
      typeof value === 'number'
    ) {
      if (typeof value === 'number' && !Number.isFinite(value)) jsonError();
      if (typeof value === 'string' && value.length > limit) jsonError();
      append(JSON.stringify(value));
      return;
    }
    if (!value || typeof value !== 'object' || active.has(value)) jsonError();
    active.add(value);
    try {
      if (Array.isArray(value)) {
        if (value.length > MAX_NODES || Reflect.ownKeys(value).length !== value.length + 1)
          jsonError();
        append('[');
        for (let index = 0; index < value.length; index++) {
          if (index) append(',');
          visit(valueOf(value, String(index)), depth + 1);
        }
        append(']');
      } else {
        const prototype: unknown = Object.getPrototypeOf(value);
        if (prototype !== Object.prototype && prototype !== null) jsonError();
        const keys = Reflect.ownKeys(value);
        if (keys.some((key) => typeof key !== 'string')) jsonError();
        const names = Object.getOwnPropertyNames(value).sort();
        append('{');
        for (const [index, key] of names.entries()) {
          if (index) append(',');
          if (key.length > limit) jsonError();
          append(JSON.stringify(key));
          append(':');
          visit(valueOf(value, key), depth + 1);
        }
        append('}');
      }
    } finally {
      active.delete(value);
    }
  }
  visit(raw, 0);
  return chunks.join('');
}

// JSON.parse validates syntax but discards duplicate object members. Scan the
// bounded, already syntax-checked text to reject that ambiguous input, including
// escaped spellings of the same key. Do not replace the platform JSON parser.
function assertUniqueMembers(text: string): void {
  let position = 0,
    nodes = 0;
  const current = (): string => text.charAt(position);
  function whitespace(): void {
    while (position < text.length && /\s/.test(current())) position++;
  }
  function stringToken(): string {
    const start = position++;
    while (position < text.length) {
      const c = current();
      position++;
      if (c === '\\') position++;
      else if (c === '"') {
        const decoded: unknown = JSON.parse(text.slice(start, position));
        if (typeof decoded !== 'string') jsonError();
        return decoded;
      }
    }
    return jsonError();
  }
  function scan(depth: number): void {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) jsonError();
    whitespace();
    if (current() === '{') {
      position++;
      whitespace();
      const names = new Set<string>();
      while (current() !== '}') {
        if (current() !== '"') jsonError();
        const name = stringToken();
        if (names.has(name)) throw Error('Duplicate JSON object member in enclosure.');
        names.add(name);
        whitespace();
        if (current() !== ':') jsonError();
        position++;
        scan(depth + 1);
        whitespace();
        if (current() === '}') break;
        if (current() !== ',') jsonError();
        position++;
        whitespace();
      }
      position++;
    } else if (current() === '[') {
      position++;
      whitespace();
      while (current() !== ']') {
        scan(depth + 1);
        whitespace();
        if (current() === ']') break;
        if (current() !== ',') jsonError();
        position++;
      }
      position++;
    } else if (current() === '"') {
      stringToken();
    } else {
      const start = position;
      while (position < text.length && !/[\s,\]}]/.test(current())) position++;
      if (position === start) jsonError();
    }
  }
  scan(0);
  whitespace();
  if (position !== text.length) jsonError();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function exactRecord(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (
    !isRecord(raw) ||
    Object.keys(raw).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(raw, key))
  )
    throw Error('Invalid or unsupported enclosure fields.');
  return raw;
}
function label(raw: unknown): string {
  if (
    typeof raw !== 'string' ||
    raw.length < 1 ||
    raw.length > 80 ||
    raw.trim() !== raw ||
    Array.from(raw).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159);
    })
  )
    throw Error('Invalid enclosure name or datum label.');
  return raw;
}
function identity(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(raw))
    throw Error('Invalid enclosure identity.');
  return raw;
}
function mountingMode(raw: unknown): MountingMode {
  if (raw === 'portable' || raw === 'dockable' || raw === 'cabinet-mounted') return raw;
  throw Error('Unsupported enclosure mounting mode.');
}
function accessStrategy(raw: unknown): AccessStrategy {
  if (
    raw === 'unknown' ||
    raw === 'hinged-top' ||
    raw === 'removable-top' ||
    raw === 'removable-bottom' ||
    raw === 'other'
  )
    return raw;
  throw Error('Unsupported enclosure access strategy.');
}
function measurement(raw: unknown, name: string, minimum = 0.125): number {
  return number(raw, minimum, MAX_DIMENSION, name);
}
function stock(raw: unknown, name: string): number | null {
  return raw === null ? null : measurement(raw, name, 0.01);
}
function bodyOf(raw: unknown, mode: MountingMode): EnclosureBody {
  if (!isRecord(raw)) throw Error('Invalid enclosure body.');
  if (raw['kind'] === 'unknown') {
    exactRecord(raw, ['kind']);
    return { kind: 'unknown' };
  }
  if (raw['kind'] === 'cabinet-provided') {
    exactRecord(raw, ['kind']);
    if (mode !== 'cabinet-mounted') throw Error('Cabinet-provided body requires a fixed deck.');
    return { kind: 'cabinet-provided' };
  }
  if (raw['kind'] !== 'rectangular') throw Error('Unsupported enclosure body.');
  exactRecord(raw, [
    'kind',
    'width',
    'depth',
    'rearTop',
    'frontTop',
    'wallThickness',
    'baseThickness',
    'usableInterior',
  ]);
  const width = measurement(raw['width'], 'body width'),
    depth = measurement(raw['depth'], 'body depth'),
    rearTop = measurement(raw['rearTop'], 'rear body elevation'),
    frontTop = measurement(raw['frontTop'], 'front body elevation'),
    wallThickness = stock(raw['wallThickness'], 'wall stock'),
    baseThickness = stock(raw['baseThickness'], 'base stock');
  if (wallThickness !== null && 2 * wallThickness >= Math.min(width, depth))
    throw Error('Wall stock leaves no rectangular interior.');
  if (baseThickness !== null && baseThickness >= Math.min(rearTop, frontTop))
    throw Error('Base stock leaves no usable body height.');
  let usableInterior: UsableInterior | null = null;
  if (raw['usableInterior'] !== null) {
    const inside = exactRecord(raw['usableInterior'], ['x', 'y', 'z', 'width', 'depth', 'height']);
    usableInterior = {
      x: measurement(inside['x'], 'interior X', 0),
      y: measurement(inside['y'], 'interior Y', 0),
      z: measurement(inside['z'], 'interior Z', 0),
      width: measurement(inside['width'], 'interior width', 0.01),
      depth: measurement(inside['depth'], 'interior depth', 0.01),
      height: measurement(inside['height'], 'interior height', 0.01),
    };
    const i = usableInterior,
      right = i.x + i.width,
      front = i.y + i.depth,
      top = (y: number): number => rearTop + ((frontTop - rearTop) * y) / depth;
    // Tolerance here is only numerical (inches), not a physical fit allowance.
    const epsilon = 1e-9;
    if (
      right > width + epsilon ||
      front > depth + epsilon ||
      i.z + i.height > Math.min(top(i.y), top(front)) + epsilon ||
      (wallThickness !== null &&
        (i.x + epsilon < wallThickness ||
          i.y + epsilon < wallThickness ||
          right > width - wallThickness + epsilon ||
          front > depth - wallThickness + epsilon)) ||
      (baseThickness !== null && i.z + epsilon < baseThickness)
    )
      throw Error('Measured interior exceeds the declared body or stock bounds.');
  }
  return {
    kind: 'rectangular',
    width,
    depth,
    rearTop,
    frontTop,
    wallThickness,
    baseThickness,
    usableInterior,
  };
}
function poseOf(raw: unknown, panelDepth: number): PanelPose | null {
  if (raw === null) return null;
  const r = exactRecord(raw, ['x', 'y', 'zRear', 'zFront']);
  const coordinate = (v: unknown, name: string): number =>
    number(v, -MAX_DIMENSION, MAX_DIMENSION, name);
  const pose = {
    x: coordinate(r['x'], 'panel origin X'),
    y: coordinate(r['y'], 'panel origin Y'),
    zRear: coordinate(r['zRear'], 'panel rear elevation'),
    zFront: coordinate(r['zFront'], 'panel front elevation'),
  };
  const h = pose.zRear - pose.zFront;
  if (Math.abs(h) >= panelDepth) throw Error('Impossible or degenerate panel slope.');
  const run = Math.sqrt((panelDepth - h) * (panelDepth + h));
  if (!Number.isFinite(run) || run <= 0) throw Error('Impossible or degenerate panel slope.');
  return pose;
}
function fieldsOf(r: Record<string, unknown>, design: Design): EnclosureFields {
  const mode = mountingMode(r['mountingMode']);
  return {
    id: identity(r['id']),
    label: label(r['label']),
    mountingMode: mode,
    accessStrategy: accessStrategy(r['accessStrategy']),
    datumLabel: label(r['datumLabel']),
    body: bodyOf(r['body'], mode),
    pose: poseOf(r['pose'], design.panel.depth),
  };
}

export async function enclosureDigest(normalized: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(normalized));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export async function snapshot(raw: unknown): Promise<PanelSnapshot> {
  const original = canonicalJson(raw, MAX_SNAPSHOT);
  // Reparse before normalization: no mutable input references are retained.
  const parsed: unknown = JSON.parse(original);
  const design = normalizeDesign(parsed);
  const normalized = canonicalJson(design, MAX_SNAPSHOT);
  if (original !== normalized)
    throw Error('Enclosure source must be an exact normalized panel snapshot.');
  const sha256 = await enclosureDigest(normalized);
  return { version: design.version, sha256, design };
}
export function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    const children: unknown[] = Object.values(value);
    for (const child of children) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function document(fields: EnclosureFields, source: PanelSnapshot): EnclosureDocument {
  const result: EnclosureDocument = {
    kind: 'arcade-builders-enclosure',
    schemaVersion: 1,
    ...fields,
    source,
  };
  canonicalJson(result);
  return freeze(result);
}

export async function createEnclosure(
  fields: EnclosureFields,
  design: Design,
): Promise<EnclosureDocument> {
  // Capture both inputs synchronously before the asynchronous digest.
  const fieldCopy: unknown = JSON.parse(canonicalJson(fields));
  const source = await snapshot(design);
  return document(fieldsOf(exactRecord(fieldCopy, fieldKeys), source.design), source);
}
export async function validateEnclosure(raw: unknown): Promise<EnclosureDocument> {
  const copy: unknown = JSON.parse(canonicalJson(raw));
  const r = exactRecord(copy, documentKeys);
  if (r['kind'] !== 'arcade-builders-enclosure' || r['schemaVersion'] !== 1)
    throw Error('Unsupported enclosure document kind or version.');
  const saved = exactRecord(r['source'], ['version', 'sha256', 'design']);
  const source = await snapshot(saved['design']);
  if (saved['version'] !== source.version || saved['sha256'] !== source.sha256)
    throw Error('Enclosure source version or digest mismatch.');
  return document(fieldsOf(r, source.design), source);
}
export function readEnclosureJson(text: string, limit = MAX_FILE): unknown {
  if (typeof text !== 'string' || text.length > limit || encoder.encode(text).length > limit)
    throw Error('JSON exceeds the ' + limit / (1024 * 1024) + ' MiB file limit.');
  const raw: unknown = JSON.parse(text);
  assertUniqueMembers(text);
  return raw;
}
export async function parseEnclosure(text: string): Promise<EnclosureDocument> {
  return validateEnclosure(readEnclosureJson(text));
}
export async function serializeEnclosure(enclosure: EnclosureDocument): Promise<string> {
  return canonicalJson(await validateEnclosure(enclosure), MAX_FILE - 1) + '\n';
}
export async function rebindEnclosure(
  enclosure: EnclosureDocument,
  design: Design,
): Promise<EnclosureDocument> {
  // Capture the new snapshot before awaiting validation of the old document.
  const sourcePromise = snapshot(design);
  const [current, source] = await Promise.all([validateEnclosure(enclosure), sourcePromise]);
  return document(fieldsOf(exactRecord(current, documentKeys), source.design), source);
}
