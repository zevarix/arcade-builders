import { number, undersideProjection } from '../model.mjs';
import { createPanelFrame, deriveEnclosureGeometry, toAssembly } from './enclosure-geometry.mjs';
import type { Bounds3, PanelFrame, Point3 } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';

type EvidenceState = 'unknown' | 'absent';
type Purpose = 'occupied' | 'required-empty';
const occupiedRoles = [
  'installed-part',
  'fixed-obstruction',
  'protrusion',
  'other-occupied',
] as const;
const emptyRoles = [
  'control-travel',
  'connector-access',
  'cable-bend',
  'service',
  'other-clearance',
] as const;
type VolumeRole = (typeof occupiedRoles)[number] | (typeof emptyRoles)[number];
type Axis = 'x' | 'y' | 'z';
interface Dimensions {
  width: number;
  depth: number;
  height: number;
}
type VolumeGeometry =
  | ({ kind: 'assembly-box'; x: number; y: number; z: number } & Dimensions)
  | ({ kind: 'panel-prism'; x: number; y: number; belowTop: number } & Dimensions);
interface Named {
  id: string;
  label: string;
}
export type Volume = Named & { purpose: Purpose; role: VolumeRole } & (
    | { state: EvidenceState }
    | { state: 'measured'; location: 'inside' | 'unrestricted'; geometry: VolumeGeometry }
  );
// Face coordinates use assembly axes. For X: U=Y,V=Z; Y: U=X,V=Z; Z: U=X,V=Y.
interface Face {
  plane: number;
  u: number;
  v: number;
  width: number;
  depth: number;
}
type SupportKind = 'hard-contact' | 'pad' | 'nonstructural';
export type Support = Named &
  (
    | { kind: SupportKind; state: EvidenceState }
    | {
        kind: 'hard-contact';
        state: 'measured';
        role: 'load-bearing' | 'locator';
        axis: Axis;
        datum: Face;
        mating: Face;
      }
    | {
        kind: 'pad';
        state: 'measured';
        presence: 'installed' | 'removed' | 'unknown';
        thickness: number | null;
        compression: number | null;
      }
    | { kind: 'nonstructural'; state: 'measured' }
  );
export interface InstalledPlan {
  enclosureId: string;
  sourceSha256: string;
  datumLabel: string;
  // User-chosen separation/inset beyond the measured volume, not a safe default.
  allowance: number | null;
  volumes: Volume[];
  supports: Support[];
}
type Status = 'unknown' | 'not-applicable' | 'conflict' | 'meets-modeled-condition';
interface Check {
  status: Status;
  message: string;
}
interface ProjectedVolume extends Named {
  purpose: Purpose;
  role: VolumeRole;
  state: Volume['state'];
  bounds: Bounds3 | null;
  interior: Check;
}
interface PairCheck extends Check {
  firstId: string;
  secondId: string;
  axisGap: number | null;
  separationAxis: Axis | null;
}
interface SupportCheck extends Check {
  id: string;
  kind: SupportKind;
  evidence: Support;
  planeGap: number | null;
  overlapArea: number | null;
}
interface SourceReference {
  partId: string;
  status: 'projected-reference' | 'unknown';
  bounds: Bounds3 | null;
  message: string;
}
export interface InstalledReport {
  enclosureId: string;
  sourceSha256: string;
  datumLabel: string;
  units: 'in';
  qualification: 'not-qualified';
  allowance: number | null;
  volumes: ProjectedVolume[];
  sourceReferences: SourceReference[];
  pairs: PairCheck[];
  supports: SupportCheck[];
}

const MAX_VOLUMES = 128;
const MAX_SUPPORTS = 64;
const MAX_DIMENSION = 120;
const EPSILON = 1e-9;
const axes = ['x', 'y', 'z'] as const;

function invalid(): never {
  throw Error('Invalid or unsupported installed geometry plan.');
}
// Only plain, exact, data-only records; never invoke input accessors.
function property(raw: unknown, key: string): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const d = Object.getOwnPropertyDescriptor(raw, key);
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) return invalid();
  const value: unknown = d.value;
  return value;
}
function record(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const prototype: unknown = Object.getPrototypeOf(raw);
  if (
    (prototype !== Object.prototype && prototype !== null) ||
    Reflect.ownKeys(raw).length !== keys.length
  )
    return invalid();
  return Object.fromEntries(keys.map((key) => [key, property(raw, key)]));
}
function list(raw: unknown, max: number): unknown[] {
  if (!Array.isArray(raw) || raw.length > max || Reflect.ownKeys(raw).length !== raw.length + 1)
    return invalid();
  const values: unknown[] = [];
  for (let i = 0; i < raw.length; i++) {
    const d = Object.getOwnPropertyDescriptor(raw, String(i));
    if (!d?.enumerable || !Object.hasOwn(d, 'value')) return invalid();
    const value: unknown = d.value;
    values.push(value);
  }
  return values;
}
function choice<T extends string>(value: unknown, allowed: readonly T[]): T {
  const result = allowed.find((candidate) => candidate === value);
  return result ?? invalid();
}
function named(r: Record<string, unknown>): Named {
  const id = r['id'],
    label = r['label'];
  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
    typeof label !== 'string' ||
    !label.length ||
    label.length > 80 ||
    label.trim() !== label ||
    Array.from(label).some(
      (c) => c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 127 && c.charCodeAt(0) <= 159),
    )
  )
    return invalid();
  return { id, label };
}
const coordinate = (raw: unknown): number =>
  number(raw, -MAX_DIMENSION, MAX_DIMENSION, 'coordinate');
const dimension = (raw: unknown): number => number(raw, 0.0001, MAX_DIMENSION, 'dimension');
function geometryOf(raw: unknown): VolumeGeometry {
  const kind = choice(property(raw, 'kind'), ['assembly-box', 'panel-prism'] as const);
  const r = record(raw, [
    'kind',
    'x',
    'y',
    kind === 'assembly-box' ? 'z' : 'belowTop',
    'width',
    'depth',
    'height',
  ]);
  const base = {
    x: coordinate(r['x']),
    y: coordinate(r['y']),
    width: dimension(r['width']),
    depth: dimension(r['depth']),
    height: dimension(r['height']),
  };
  return kind === 'assembly-box'
    ? { kind, ...base, z: coordinate(r['z']) }
    : { kind, ...base, belowTop: coordinate(r['belowTop']) };
}
function volumeOf(raw: unknown): Volume {
  const state = choice(property(raw, 'state'), ['unknown', 'absent', 'measured'] as const);
  const r = record(
    raw,
    state === 'measured'
      ? ['id', 'label', 'state', 'purpose', 'role', 'location', 'geometry']
      : ['id', 'label', 'state', 'purpose', 'role'],
  );
  const purpose = choice(r['purpose'], ['occupied', 'required-empty'] as const);
  const role =
    purpose === 'occupied' ? choice(r['role'], occupiedRoles) : choice(r['role'], emptyRoles);
  const base = { ...named(r), purpose, role };
  return state === 'measured'
    ? {
        ...base,
        state,
        location: choice(r['location'], ['inside', 'unrestricted'] as const),
        geometry: geometryOf(r['geometry']),
      }
    : { ...base, state };
}
function faceOf(raw: unknown): Face {
  const r = record(raw, ['plane', 'u', 'v', 'width', 'depth']);
  return {
    plane: coordinate(r['plane']),
    u: coordinate(r['u']),
    v: coordinate(r['v']),
    width: dimension(r['width']),
    depth: dimension(r['depth']),
  };
}
function supportOf(raw: unknown): Support {
  const kind = choice(property(raw, 'kind'), ['hard-contact', 'pad', 'nonstructural'] as const);
  const state = choice(property(raw, 'state'), ['unknown', 'absent', 'measured'] as const);
  const keys = ['id', 'label', 'kind', 'state'];
  if (state !== 'measured') return { ...named(record(raw, keys)), kind, state };
  if (kind === 'hard-contact') {
    const r = record(raw, [...keys, 'role', 'axis', 'datum', 'mating']);
    return {
      ...named(r),
      kind,
      state,
      role: choice(r['role'], ['load-bearing', 'locator'] as const),
      axis: choice(r['axis'], axes),
      datum: faceOf(r['datum']),
      mating: faceOf(r['mating']),
    };
  }
  if (kind === 'pad') {
    const r = record(raw, [...keys, 'presence', 'thickness', 'compression']);
    const presence = choice(r['presence'], ['installed', 'removed', 'unknown'] as const);
    const thickness = r['thickness'] === null ? null : dimension(r['thickness']);
    const compression =
      r['compression'] === null
        ? null
        : number(r['compression'], 0, MAX_DIMENSION, 'pad compression');
    if (
      compression !== null &&
      (presence !== 'installed' || thickness === null || compression > thickness)
    )
      return invalid();
    return { ...named(r), kind, state, presence, thickness, compression };
  }
  return { ...named(record(raw, keys)), kind, state };
}
export function validateInstalledPlan(doc: EnclosureDocument, raw: unknown): InstalledPlan {
  const r = record(raw, [
    'enclosureId',
    'sourceSha256',
    'datumLabel',
    'allowance',
    'volumes',
    'supports',
  ]);
  if (
    r['enclosureId'] !== doc.id ||
    r['sourceSha256'] !== doc.source.sha256 ||
    r['datumLabel'] !== doc.datumLabel
  )
    throw Error('Installed geometry plan does not match the enclosure and frozen source datum.');
  const volumes = list(r['volumes'], MAX_VOLUMES).map(volumeOf);
  const supports = list(r['supports'], MAX_SUPPORTS).map(supportOf);
  const ids = [...volumes, ...supports].map((x) => x.id);
  if (new Set(ids).size !== ids.length) throw Error('Duplicate installed geometry identity.');
  return {
    enclosureId: doc.id,
    sourceSha256: doc.source.sha256,
    datumLabel: doc.datumLabel,
    allowance:
      r['allowance'] === null
        ? null
        : number(r['allowance'], 0, MAX_DIMENSION, 'modeled allowance'),
    volumes,
    supports,
  };
}

function bounds(points: readonly Point3[]): Bounds3 {
  return {
    min: {
      x: Math.min(...points.map((p) => p.x)),
      y: Math.min(...points.map((p) => p.y)),
      z: Math.min(...points.map((p) => p.z)),
    },
    max: {
      x: Math.max(...points.map((p) => p.x)),
      y: Math.max(...points.map((p) => p.y)),
      z: Math.max(...points.map((p) => p.z)),
    },
  };
}
function project(geometry: VolumeGeometry, frame: PanelFrame | null): Bounds3 | null {
  const { x, y, width, depth, height } = geometry;
  if (geometry.kind === 'assembly-box')
    return {
      min: { x, y, z: geometry.z },
      max: { x: x + width, y: y + depth, z: geometry.z + height },
    };
  if (!frame) return null;
  const points = [x, x + width].flatMap((px) =>
    [y, y + depth].flatMap((py) =>
      [geometry.belowTop, geometry.belowTop + height].map((belowTop) =>
        toAssembly(frame, { x: px, y: py, belowTop }),
      ),
    ),
  );
  return bounds(points);
}
function check(status: Status, message: string): Check {
  return { status, message };
}
function interiorCheck(
  volume: Volume,
  b: Bounds3 | null,
  interior: Bounds3 | null,
  allowance: number | null,
): Check {
  if (volume.state === 'absent') return check('not-applicable', 'Volume explicitly absent.');
  if (volume.state === 'measured' && volume.location === 'unrestricted')
    return check('not-applicable', 'No interior containment requested for this volume.');
  if (!b || !interior)
    return check(
      'unknown',
      'Measured volume, placement and independently measured usable interior are required.',
    );
  const gap = Math.min(
    ...axes.flatMap((axis) => [b.min[axis] - interior.min[axis], interior.max[axis] - b.max[axis]]),
  );
  if (gap < -EPSILON || (allowance !== null && gap + EPSILON < allowance))
    return check(
      'conflict',
      'Conservative bounds exceed the measured usable interior or requested inset; review potential interference.',
    );
  if (allowance === null)
    return check('unknown', 'Interior bounds compared; no explicit allowance supplied.');
  return check(
    'meets-modeled-condition',
    'Conservative bounds are contained with the specified inset only; internal obstructions and physical fit are not established.',
  );
}
function comparePair(a: ProjectedVolume, b: ProjectedVolume, allowance: number | null): PairCheck {
  const base = { firstId: a.id, secondId: b.id };
  if (a.state === 'absent' || b.state === 'absent')
    return {
      ...base,
      axisGap: null,
      separationAxis: null,
      ...check('not-applicable', 'A volume is explicitly absent.'),
    };
  if (!a.bounds || !b.bounds)
    return {
      ...base,
      axisGap: null,
      separationAxis: null,
      ...check('unknown', 'Measured bounds for both volumes are required.'),
    };
  const boxA = a.bounds,
    boxB = b.bounds;
  // Best axis separation is a sufficient, conservative AABB clearance test.
  // Negative means overlapping bounds, not necessarily overlapping real solids.
  const gapOn = (axis: Axis): number =>
    Math.max(boxA.min[axis] - boxB.max[axis], boxB.min[axis] - boxA.max[axis]);
  let separationAxis: Axis = 'x',
    axisGap = gapOn(separationAxis);
  for (const axis of axes) {
    const gap = gapOn(axis);
    if (gap > axisGap) {
      separationAxis = axis;
      axisGap = gap;
    }
  }
  if (axisGap < -EPSILON || (allowance !== null && axisGap + EPSILON < allowance))
    return {
      ...base,
      axisGap,
      separationAxis,
      ...check(
        'conflict',
        'Conservative bounds overlap or do not establish requested axis separation; potential interference requires review.',
      ),
    };
  if (allowance === null)
    return {
      ...base,
      axisGap,
      separationAxis,
      ...check('unknown', 'No explicit separation allowance supplied.'),
    };
  return {
    ...base,
    axisGap,
    separationAxis,
    ...check(
      'meets-modeled-condition',
      'Bounds meet specified axis separation only; not physical fit qualification.',
    ),
  };
}
function contactCheck(support: Support): SupportCheck {
  const base = {
    id: support.id,
    kind: support.kind,
    evidence: support,
    planeGap: null,
    overlapArea: null,
  };
  if (support.kind !== 'hard-contact')
    return {
      ...base,
      ...check(
        'not-applicable',
        'Pads and nonstructural parts cannot establish a rigid support datum.',
      ),
    };
  if (support.state === 'absent')
    return { ...base, ...check('not-applicable', 'Hard contact explicitly absent.') };
  if (support.state !== 'measured')
    return { ...base, ...check('unknown', 'Measured mating hard faces are required.') };
  const { datum, mating } = support;
  const planeGap = mating.plane - datum.plane;
  const overlapU =
    Math.min(datum.u + datum.width, mating.u + mating.width) - Math.max(datum.u, mating.u);
  const overlapV =
    Math.min(datum.v + datum.depth, mating.v + mating.depth) - Math.max(datum.v, mating.v);
  const overlapArea = Math.max(0, overlapU) * Math.max(0, overlapV);
  const measured = { ...base, planeGap, overlapArea };
  if (Math.abs(planeGap) > EPSILON || overlapU <= EPSILON || overlapV <= EPSILON)
    return {
      ...measured,
      ...check(
        'conflict',
        'Measured faces do not coincide over positive area; review gap, penetration or misalignment.',
      ),
    };
  return {
    ...measured,
    ...check(
      'meets-modeled-condition',
      'Declared hard faces coincide over positive area only. Load capacity, retention and stability are unverified.',
    ),
  };
}
function sourceReferences(doc: EnclosureDocument, frame: PanelFrame | null): SourceReference[] {
  const design = doc.source.design,
    rectangles = undersideProjection(design).rectangles;
  return design.parts.map((part) => {
    const r = rectangles.find((item) => item.partId === part.id);
    if (r?.height === undefined || r.height === null || !frame)
      return {
        partId: part.id,
        status: 'unknown',
        bounds: null,
        message: 'Source underside footprint, height or rigid panel pose is missing.',
      };
    return {
      partId: part.id,
      status: 'projected-reference',
      bounds: project(
        {
          kind: 'panel-prism',
          x: r.x,
          y: r.y,
          width: r.width,
          depth: r.depth,
          height: r.height,
          belowTop: design.panel.thickness,
        },
        frame,
      ),
      message:
        'Original slab-underside keep-out reference only; not a measured occupied solid or a validated service clearance.',
    };
  });
}

// Internal, source-bound analysis. Never rewrites panel geometry, infers a
// physical part from catalog/plate dimensions, or provides an overall fit verdict.
export function analyzeInstalledGeometry(doc: EnclosureDocument, raw: unknown): InstalledReport {
  const p = validateInstalledPlan(doc, raw);
  const frame = doc.pose ? createPanelFrame(doc.source.design.panel.depth, doc.pose) : null;
  const interior = deriveEnclosureGeometry(doc).interiorBounds;
  const volumes = p.volumes.map((v): ProjectedVolume => {
    const b = v.state === 'measured' ? project(v.geometry, frame) : null;
    return {
      id: v.id,
      label: v.label,
      purpose: v.purpose,
      role: v.role,
      state: v.state,
      bounds: b,
      interior: interiorCheck(v, b, interior, p.allowance),
    };
  });
  const pairs = volumes.flatMap((a, i) =>
    volumes
      .slice(i + 1)
      .filter((b) => a.purpose === 'occupied' || b.purpose === 'occupied')
      .map((b) => comparePair(a, b, p.allowance)),
  );
  return {
    enclosureId: doc.id,
    sourceSha256: doc.source.sha256,
    datumLabel: doc.datumLabel,
    units: 'in',
    qualification: 'not-qualified',
    allowance: p.allowance,
    volumes,
    sourceReferences: sourceReferences(doc, frame),
    pairs,
    supports: p.supports.map(contactCheck),
  };
}
