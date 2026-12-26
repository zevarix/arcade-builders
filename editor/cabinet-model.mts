import { validateAccessories, type Accessory } from './accessory-model.mjs';
import { validateTrim, type TrimRun } from './trim-model.mjs';
import { validateReview, type CabinetReview } from './review-model.mjs';
import {
  faces,
  ART_LIMIT,
  artworkBytes,
  validateSurfaces,
  type Surfaces,
} from './surface-model.mjs';
import { validateEquipment, type Equipment } from './equipment-model.mjs';
import { validateMount, type Mount } from './mount-model.mjs';
import type { Design } from '../model.mjs';
import {
  canonicalJson,
  freeze,
  MAX_FILE,
  readEnclosureJson,
  snapshot,
} from './enclosure-model.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';

export const fields = {
  width: 'Outside width',
  left: 'Left stock',
  right: 'Right stock',
  base: 'Base depth',
  height: 'Overall height',
  rearY: 'Rear offset',
  rear: 'Rear height',
  run: 'Horizontal run',
  front: 'Front height',
  rakeY: 'Rake depth',
  rakeZ: 'Rake height',
  crownY: 'Marquee depth',
  crownZ: 'Marquee base',
};
export type Field = keyof typeof fields;
export type Shell = Record<Field, number | null>;
export interface Cabinet {
  kind: 'arcade-builders-cabinet';
  schemaVersion: 1 | 2 | 3 | 4 | 5 | 6;
  accessories?: Accessory[];
  trim?: TrimRun[];
  review?: CabinetReview;
  equipment?: Equipment;
  surfaces?: Surfaces;
  mount?: Mount;
  units: 'in';
  id: string;
  label: string;
  shell: Shell;
  source: EnclosureDocument['source'] | null;
}
export interface Station {
  y: number;
  z: number;
}
const example: Shell = {
  width: 38.5,
  left: 0.75,
  right: 0.75,
  base: 28,
  height: 72,
  rearY: 16,
  rear: 36,
  run: 12,
  front: 34.5,
  rakeY: 12,
  rakeZ: 62,
  crownY: 18,
  crownZ: 64,
};
export const stationNames = [
  'Rear floor',
  'Front floor',
  'Player edge',
  'Rear ledge',
  'Display top',
  'Marquee base',
  'Front cap',
  'Rear cap',
];
export const isField = (name: string): name is Field => Object.hasOwn(fields, name);
const deg = 180 / Math.PI;
export function pitchForLength(length: number, fall: number) {
  if (!Number.isFinite(length) || !Number.isFinite(fall) || length <= Math.abs(fall))
    throw Error('The fall must be smaller than the sloped length.');
  return {
    run: Math.sqrt((length - fall) * (length + fall)),
    pitch: Math.asin(fall / length) * deg,
  };
}
export function setPitch(shell: Shell, angle: number | null): Shell {
  if (angle === null) return { ...shell, front: null };
  if (!Number.isFinite(angle) || Math.abs(angle) >= 90)
    throw Error('Enter a pitch between −90° and 90°, excluding the endpoints.');
  if (shell.run === null || shell.rear === null)
    throw Error('Set horizontal run and rear height first.');
  const next = { ...shell, front: shell.rear - shell.run * Math.tan(angle / deg) };
  inspectShell(next);
  return next;
}
function cross(a: Station, b: Station, c: Station) {
  return (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
}
function validatePerimeter(points: Station[]) {
  const edges = points.map((a, i) => ({ a, b: points.at(i + 1) ?? points[0] ?? a }));
  let twiceArea = 0;
  for (const [i, { a, b }] of edges.entries()) {
    twiceArea += a.y * b.z - a.z * b.y;
    if (a.y === b.y && a.z === b.z) throw Error('Adjacent stations cannot coincide.');
    for (const [j, { a: c, b: d }] of edges.entries()) {
      if (j <= i) continue;
      if (b === c || d === a) {
        const [p, q, r] = b === c ? [a, b, d] : [c, d, b];
        if (cross(p, q, r) === 0 && (p.y - q.y) * (r.y - q.y) + (p.z - q.z) * (r.z - q.z) > 0)
          throw Error('The profile doubles back on an edge.');
        continue;
      }
      if (
        Math.max(a.y, b.y) < Math.min(c.y, d.y) ||
        Math.max(c.y, d.y) < Math.min(a.y, b.y) ||
        Math.max(a.z, b.z) < Math.min(c.z, d.z) ||
        Math.max(c.z, d.z) < Math.min(a.z, b.z)
      )
        continue;
      if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0)
        throw Error('Profile edges cross or touch. Check the station positions.');
    }
  }
  if (twiceArea <= 0) throw Error('The profile must enclose a positive area.');
}
export function inspectShell(s: Shell) {
  for (const [key, n] of Object.entries(s)) {
    if (
      !isField(key) ||
      (n !== null && (!Number.isFinite(n) || n > 1000 || n < 0 || (n === 0 && key !== 'rearY')))
    )
      throw Error('Enter positive dimensions up to 1,000 in. Leave unknown values blank.');
  }
  const {
    width,
    left,
    right,
    base,
    height,
    rearY,
    rear,
    run,
    front,
    rakeY,
    rakeZ,
    crownY,
    crownZ,
  } = s;
  const inside = width !== null && left !== null && right !== null ? width - left - right : null;
  if (width !== null && width <= (left ?? 0) + (right ?? 0))
    throw Error('Side stock must leave space inside the body.');
  if (
    (rear !== null && rakeZ !== null && rear >= rakeZ) ||
    (rakeZ !== null && crownZ !== null && rakeZ >= crownZ) ||
    (crownZ !== null && height !== null && height <= crownZ) ||
    (front !== null && height !== null && front >= height)
  )
    throw Error('Check heights from the floor through the ledge, display, marquee and cap.');
  const profile: Station[] = [];
  if (
    base !== null &&
    height !== null &&
    rearY !== null &&
    rear !== null &&
    run !== null &&
    front !== null &&
    rakeY !== null &&
    rakeZ !== null &&
    crownY !== null &&
    crownZ !== null
  ) {
    profile.push(
      { y: 0, z: 0 },
      { y: base, z: 0 },
      { y: rearY + run, z: front },
      { y: rearY, z: rear },
      { y: rakeY, z: rakeZ },
      { y: crownY, z: crownZ },
      { y: crownY, z: height },
      { y: 0, z: height },
    );
    validatePerimeter(profile);
  }
  const drop = rear !== null && front !== null ? rear - front : null;
  const length = run !== null && drop !== null ? Math.hypot(run, drop) : null;
  const pitch = run !== null && drop !== null ? Math.atan2(drop, run) * deg : null;
  const depth = profile.length ? Math.max(...profile.map((p) => p.y)) : null;
  return { profile, width, height, depth, inside, drop, run, length, pitch, front };
}

// Half-open crossings avoid counting a vertex twice. Preserve separated spans
// when the profile returns over itself. Include horizontal boundary segments.
export function spansAt(points: Station[], z: number) {
  const hits: number[] = [],
    spans: [number, number][] = [];
  for (const [i, p] of points.entries()) {
    const q = points.at(i - 1);
    if (!q) continue;
    if (p.z === z && q.z === z) spans.push([Math.min(q.y, p.y), Math.max(q.y, p.y)]);
    if (q.z > z !== p.z > z) hits.push(p.y + ((z - p.z) * (q.y - p.y)) / (q.z - p.z));
  }
  hits.sort((a, b) => a - b);
  for (let i = 0; i < hits.length; i += 2) {
    const a = hits[i],
      b = hits[i + 1];
    if (a !== undefined && b !== undefined && b > a) spans.push([a, b]);
  }
  const result: [number, number][] = [];
  for (const pair of spans.sort(([a], [b]) => a - b)) {
    const last = result.at(-1);
    if (last && last[1] >= pair[0]) last[1] = Math.max(last[1], pair[1]);
    else result.push(pair);
  }
  return result;
}

function record(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(value, k))
  )
    throw Error('Unexpected cabinet fields.');
  return Object.fromEntries(Object.entries(value));
}
export const CABINET_FILE_LIMIT = MAX_FILE + ART_LIMIT;

// Avoid serializing megabytes of image data while dragging or comparing revisions.
// Only validated PNG strings get a separate allowance. Empty strings retain the JSON overhead.
export function cabinetStructure(c: Cabinet) {
  const s = c.surfaces;
  if (!s) return canonicalJson(c, MAX_FILE - 1);
  if (artworkBytes(s) > ART_LIMIT)
    throw Error('Cabinet artwork exceeds 16 MiB. Remove artwork or choose a smaller image.');
  const rows = faces.map(
    (k) => [k, { ...s.faces[k], art: s.faces[k].art === null ? null : '' }] as const,
  );
  return canonicalJson({ ...c, surfaces: { ...s, faces: Object.fromEntries(rows) } }, MAX_FILE - 1);
}
export function sameCabinet(a: Cabinet, b: Cabinet) {
  return (
    a === b ||
    (faces.every((k) => a.surfaces?.faces[k].art === b.surfaces?.faces[k].art) &&
      cabinetStructure(a) === cabinetStructure(b))
  );
}

// Older versions remain byte-compatible until a part or edge is edited.
export function cabinetVersion(d: Partial<Cabinet>): Cabinet['schemaVersion'] {
  return Object.hasOwn(d, 'trim') || Object.hasOwn(d, 'accessories')
    ? 6
    : Object.hasOwn(d, 'review')
      ? 5
      : Object.hasOwn(d, 'equipment')
        ? 4
        : Object.hasOwn(d, 'surfaces')
          ? 3
          : Object.hasOwn(d, 'mount')
            ? 2
            : 1;
}
export async function validateCabinet(raw: unknown): Promise<Cabinet> {
  const copy: unknown = JSON.parse(canonicalJson(raw, CABINET_FILE_LIMIT - 1));
  const reviewed = !!copy && typeof copy === 'object' && Object.hasOwn(copy, 'review');
  const equipped = !!copy && typeof copy === 'object' && Object.hasOwn(copy, 'equipment');
  const surfaced = !!copy && typeof copy === 'object' && Object.hasOwn(copy, 'surfaces');
  const mounted = !!copy && typeof copy === 'object' && Object.hasOwn(copy, 'mount');
  if (!copy || typeof copy !== 'object') throw Error('Invalid cabinet.');
  const parts = Object.hasOwn(copy, 'accessories'),
    trim = Object.hasOwn(copy, 'trim');
  const v = cabinetVersion(copy);
  const row = record(copy, [
    'kind',
    'schemaVersion',
    'units',
    'id',
    'label',
    'shell',
    'source',
    ...(mounted ? ['mount'] : []),
    ...(surfaced ? ['surfaces'] : []),
    ...(equipped ? ['equipment'] : []),
    ...(parts ? ['accessories'] : []),
    ...(trim ? ['trim'] : []),
    ...(reviewed ? ['review'] : []),
  ]);
  const { id, label } = row;
  if (
    row['kind'] !== 'arcade-builders-cabinet' ||
    row['schemaVersion'] !== v ||
    row['units'] !== 'in'
  )
    throw Error('Choose a cabinet JSON file (versions 1–6).');
  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
    typeof label !== 'string' ||
    !label.trim() ||
    label.length > 80 ||
    /[\p{Cc}]/u.test(label)
  )
    throw Error('Invalid cabinet name or ID.');
  const values = record(row['shell'], Object.keys(fields));
  const shell = { ...example };
  for (const [key, value] of Object.entries(values)) {
    if (!isField(key) || (value !== null && typeof value !== 'number'))
      throw Error('Invalid station dimension.');
    shell[key] = value;
  }
  inspectShell(shell);
  const source =
    row['source'] === null
      ? null
      : await snapshot(record(row['source'], ['sha256', 'version', 'design'])['design']);
  if (canonicalJson(source) !== canonicalJson(row['source']))
    throw Error('Controller revision mismatch.');
  const result: Cabinet = {
    kind: 'arcade-builders-cabinet',
    ...(parts ? { accessories: validateAccessories(row['accessories']) } : {}),
    ...(trim ? { trim: validateTrim(row['trim']) } : {}),
    ...(reviewed ? { review: validateReview(row['review']) } : {}),
    ...(equipped ? { equipment: validateEquipment(row['equipment']) } : {}),
    schemaVersion: v,
    ...(surfaced ? { surfaces: validateSurfaces(row['surfaces'], !!source && !mounted) } : {}),
    ...(mounted ? { mount: await validateMount(row['mount']) } : {}),
    units: 'in',
    id,
    label,
    shell,
    source,
  };
  cabinetStructure(result);
  return freeze(result);
}
export async function newCabinet(worked: boolean, controller?: Design): Promise<Cabinet> {
  const shell = { ...example };
  if (!worked) for (const k of Object.keys(shell)) if (isField(k)) shell[k] = null;
  return freeze({
    kind: 'arcade-builders-cabinet',
    schemaVersion: 1,
    units: 'in',
    id: crypto.randomUUID(),
    label: worked ? 'Upright example' : 'Untitled upright',
    shell,
    source: controller ? await snapshot(controller) : null,
  });
}
export const cabinetCodec = {
  storageLimit: 64 * 1024 * 1024,
  parse: async (text: string) => validateCabinet(readEnclosureJson(text, CABINET_FILE_LIMIT)),
  serialize: async (doc: Cabinet) =>
    canonicalJson(await validateCabinet(doc), CABINET_FILE_LIMIT - 1) + '\n',
};
