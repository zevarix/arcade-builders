import { assemblyMap } from './pcb-profile.mjs';
import { number } from '../model.mjs';
import { choice, list, property, record } from './enclosure-input.mjs';
import {
  bounds,
  comparePair,
  contactCheck,
  validateInstalledPlan,
  volumeCorners,
} from './enclosure-installed.mjs';
import type { InstalledPlan, Volume } from './enclosure-installed.mjs';
import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';

const moving = ['attached', 'moving-leaf', 'moving-latch', 'moving-keeper'] as const;
const fixed = ['fixed', 'fixed-leaf', 'fixed-keeper', 'fixed-latch'] as const;
const zones = ['release', 'service', 'moving-clearance', 'fixed-clearance'] as const;
type Role = (typeof moving)[number] | (typeof fixed)[number] | (typeof zones)[number];
export interface Binding {
  id: string;
  role: Role;
}
interface Hinge {
  kind: 'hinge';
  style: 'continuous' | 'discrete';
  axis: 'x';
  pivotY: number;
  pivotZ: number;
  openDegrees: number;
  stopDegrees: number | null;
}
interface Translation {
  kind: 'translation';
  dx: number;
  dy: number;
  dz: number;
}
type Motion = Hinge | Translation;
const answers = ['unknown', 'yes', 'no'] as const;
type Answer = (typeof answers)[number];
type Cable =
  | { state: 'unknown' | 'absent' | 'disconnected' }
  | {
      state: 'connected';
      availableSlack: number | null;
      requiredSlack: number | null;
      minimumBend: number | null;
      routedBend: number | null;
      strainRelief: Answer;
    };
export interface ServicePlan {
  installation: InstalledPlan;
  bindings: Binding[];
  closedSupportIds: string[];
  motion: Motion | null;
  latchEngaged: Answer;
  holdOpen: 'unknown' | 'none' | 'stay' | 'controlled';
  pinchReview: 'unknown' | 'reviewed' | 'hazard';
  cable: Cable;
}
function invalid(): never {
  throw Error('Unsupported service access geometry or volume assignment.');
}
function motionOf(doc: EnclosureDocument, raw: unknown): Motion | null {
  if (raw === null) return null;
  const kind = choice(property(raw, 'kind'), ['hinge', 'translation'] as const);
  if (kind === 'hinge' && doc.accessStrategy === 'hinged-top') {
    const r = record(raw, [
      'kind',
      'style',
      'axis',
      'pivotY',
      'pivotZ',
      'openDegrees',
      'stopDegrees',
    ]);
    const openDegrees = number(r['openDegrees'], -180, 180, 'opening angle');
    if (Math.abs(openDegrees) < 0.0001) return invalid();
    return {
      kind,
      style: choice(r['style'], ['continuous', 'discrete'] as const),
      axis: choice(r['axis'], ['x'] as const),
      pivotY: number(r['pivotY'], -120, 120, 'hinge Y'),
      pivotZ: number(r['pivotZ'], -120, 120, 'hinge Z'),
      openDegrees,
      stopDegrees:
        r['stopDegrees'] === null ? null : number(r['stopDegrees'], 0, 180, 'opening stop'),
    };
  }
  if (kind === 'translation' && doc.accessStrategy === 'removable-top') {
    const r = record(raw, ['kind', 'dx', 'dy', 'dz']);
    const dx = number(r['dx'], -120, 120, 'removal X'),
      dy = number(r['dy'], -120, 120, 'removal Y'),
      dz = number(r['dz'], -120, 120, 'removal Z');
    if (Math.hypot(dx, dy, dz) < 0.0001) return invalid();
    return { kind, dx, dy, dz };
  }
  return invalid();
}
function cableOf(raw: unknown): Cable {
  const state = choice(property(raw, 'state'), [
    'absent',
    'disconnected',
    'connected',
    'unknown',
  ] as const);
  if (state !== 'connected') {
    record(raw, ['state']);
    return { state };
  }
  const r = record(raw, [
    'state',
    'availableSlack',
    'requiredSlack',
    'minimumBend',
    'routedBend',
    'strainRelief',
  ]);
  const measurement = (key: string, min = 0) =>
    r[key] === null ? null : number(r[key], min, 120, key);
  return {
    state,
    availableSlack: measurement('availableSlack'),
    requiredSlack: measurement('requiredSlack'),
    minimumBend: measurement('minimumBend', 0.0001),
    routedBend: measurement('routedBend', 0.0001),
    strainRelief: choice(r['strainRelief'], answers),
  };
}
export function bindingRoles(doc: EnclosureDocument, volume: Volume): Role[] {
  if (volume.purpose === 'required-empty')
    return zones.filter(
      (role) => volume.role === 'service' || (role !== 'release' && role !== 'service'),
    );
  const options: Role[] = volume.role === 'fixed-obstruction' ? [...fixed] : [...moving, ...fixed];
  return options.filter(
    (role) =>
      doc.accessStrategy === 'hinged-top' || (role !== 'moving-leaf' && role !== 'fixed-leaf'),
  );
}
export function canSupportLid(s: InstalledPlan['supports'][number]): boolean {
  return s.kind === 'hard-contact' && (s.state !== 'measured' || s.role === 'load-bearing');
}
export function validateServicePlan(doc: EnclosureDocument, raw: unknown): ServicePlan {
  const r = record(raw, [
    'installation',
    'bindings',
    'closedSupportIds',
    'motion',
    'latchEngaged',
    'holdOpen',
    'pinchReview',
    'cable',
  ]);
  const installation = validateInstalledPlan(doc, r['installation']);
  const unbound = new Map(installation.volumes.map((v) => [v.id, v]));
  const bindings = list(r['bindings'], unbound.size).map((input): Binding => {
    const entry = record(input, ['id', 'role']),
      id = entry['id'];
    if (typeof id !== 'string') return invalid();
    const volume = unbound.get(id);
    if (!volume) return invalid();
    unbound.delete(id);
    const role = choice(entry['role'], bindingRoles(doc, volume));
    return { id, role };
  });
  if (unbound.size) return invalid();
  // Feet or locating faces elsewhere on the enclosure say nothing about lid support.
  const eligible = new Set(installation.supports.filter(canSupportLid).map((s) => s.id));
  const closedSupportIds = list(r['closedSupportIds'], eligible.size).map((id) => {
    if (typeof id !== 'string' || !eligible.delete(id)) return invalid();
    return id;
  });
  return {
    installation,
    closedSupportIds,
    bindings,
    motion: motionOf(doc, r['motion']),
    latchEngaged: choice(r['latchEngaged'], answers),
    holdOpen: choice(r['holdOpen'], ['stay', 'controlled', 'none', 'unknown'] as const),
    pinchReview: choice(r['pinchReview'], ['hazard', 'reviewed', 'unknown'] as const),
    cable: cableOf(r['cable']),
  };
}
type Pair = ReturnType<typeof comparePair>;
type Status = Pair['status'] | 'recorded';
interface Part {
  id: string;
  purpose: Volume['purpose'];
  state: Volume['state'];
  role: Role;
  points: Point3[] | null;
}
interface Path {
  id: string;
  closed: Bounds3 | null;
  opened: Bounds3 | null;
  swept: Bounds3 | null;
}
interface SweepCheck extends Pair {
  // Fractions of the requested motion. This interval bounds the least separated pair.
  interval: [number, number] | null;
}
export function positioned(p: Point3, m: Motion, t: number): Point3 {
  if (m.kind === 'translation') return { x: p.x + t * m.dx, y: p.y + t * m.dy, z: p.z + t * m.dz };
  const a = (t * m.openDegrees * Math.PI) / 180;
  const y = p.y - m.pivotY,
    z = p.z - m.pivotZ;
  return {
    x: p.x,
    y: m.pivotY + y * Math.cos(a) - z * Math.sin(a),
    z: m.pivotZ + y * Math.sin(a) + z * Math.cos(a),
  };
}
export function segmentBounds(points: Point3[], m: Motion, from: number, to: number): Bounds3 {
  const corners = points.flatMap((p) => [positioned(p, m, from), positioned(p, m, to)]);
  // For a hinge, a corner follows a circle in YZ. Each coordinate reaches
  // its extrema at the ends or at a multiple of a quarter turn in polar angle.
  // Include all such crossings, even when travel is negative or crosses ±π.
  if (m.kind === 'hinge') {
    const quarter = Math.PI / 2,
      angle = (m.openDegrees * Math.PI) / 180;
    for (const p of points) {
      const phase = Math.atan2(p.z - m.pivotZ, p.y - m.pivotY);
      const start = phase + angle * from,
        end = phase + angle * to;
      const first = Math.ceil(Math.min(start, end) / quarter);
      const last = Math.floor(Math.max(start, end) / quarter);
      for (let k = first; k <= last; k++)
        corners.push(positioned(p, m, (k * quarter - phase) / angle));
    }
  }
  return bounds(corners);
}
function track(part: Part, m: Motion | null) {
  const { points, id } = part;
  const closed = points ? bounds(points) : null;
  const path: Path = { id, closed, opened: null, swept: null };
  if (!points || !m) return { path, segments: [] };
  // Short intervals tighten the bound. Every interval covers continuous motion.
  const count =
    m.kind === 'hinge'
      ? Math.ceil(Math.abs(m.openDegrees) / 5)
      : Math.min(36, Math.ceil(Math.hypot(m.dx, m.dy, m.dz)));
  const segments = Array.from({ length: count }, (_, i) =>
    segmentBounds(points, m, i / count, (i + 1) / count),
  );
  path.opened = bounds(points.map((p) => positioned(p, m, 1)));
  path.swept = bounds(segments.flatMap((b) => [b.min, b.max]));
  return { path, segments };
}
function stationary(part: Part) {
  return { id: part.id, state: part.state, bounds: part.points ? bounds(part.points) : null };
}
function checkSweep(
  part: Part,
  segments: Bounds3[],
  obstacle: Part,
  allowance: number | null,
): SweepCheck {
  const target = stationary(obstacle);
  const compare = (b: Bounds3 | null) =>
    comparePair({ id: part.id, state: part.state, bounds: b }, target, allowance);
  let worst: SweepCheck = { ...compare(null), interval: null };
  for (const [i, b] of segments.entries()) {
    const pair = compare(b);
    if (pair.axisGap === null) return { ...pair, interval: null };
    if (worst.axisGap === null || pair.axisGap < worst.axisGap)
      worst = { ...pair, interval: [i / segments.length, (i + 1) / segments.length] };
  }
  return worst;
}
function cableStatus(c: Cable): Status {
  if (c.state === 'unknown') return 'unknown';
  if (c.state !== 'connected') return 'not-applicable';
  const { availableSlack, requiredSlack, minimumBend, routedBend, strainRelief } = c;
  if (
    strainRelief === 'no' ||
    (availableSlack !== null && requiredSlack !== null && availableSlack < requiredSlack) ||
    (minimumBend !== null && routedBend !== null && routedBend < minimumBend)
  )
    return 'conflict';
  if (
    strainRelief === 'unknown' ||
    availableSlack === null ||
    requiredSlack === null ||
    minimumBend === null ||
    routedBend === null
  )
    return 'unknown';
  return 'meets-modeled-condition';
}
function summarize(results: Status[]): Status {
  if (results.includes('conflict')) return 'conflict';
  if (
    !results.length ||
    results.includes('unknown') ||
    !results.includes('meets-modeled-condition')
  )
    return 'unknown';
  return 'meets-modeled-condition';
}
function accessZones(
  zones: Part[],
  occupied: Part[],
  allowance: number | null,
  owners: Map<string, string>,
) {
  const pairs = zones.flatMap((zone) =>
    occupied
      .filter((part) => !owners.has(zone.id) || owners.get(zone.id) !== owners.get(part.id))
      .map((part) => comparePair(stationary(zone), stationary(part), allowance)),
  );
  return { pairs, status: summarize(pairs.map((p) => p.status)) };
}
function hasMeasured(parts: Part[], role: Role): boolean {
  const matches = parts.filter((p) => p.role === role && p.state !== 'absent');
  return matches.length > 0 && matches.every((p) => p.points !== null);
}
function supportStatus(plan: ServicePlan): Status {
  const selected = new Set(plan.closedSupportIds);
  return summarize(
    plan.installation.supports.filter((s) => selected.has(s.id)).map((s) => contactCheck(s).status),
  );
}
function latchStatus(parts: Part[], engaged: Answer): Status {
  if (engaged === 'no') return 'conflict';
  if (engaged === 'unknown') return 'unknown';
  const lidLatch = hasMeasured(parts, 'moving-latch') && hasMeasured(parts, 'fixed-keeper');
  const caseLatch = hasMeasured(parts, 'fixed-latch') && hasMeasured(parts, 'moving-keeper');
  return lidLatch || caseLatch ? 'recorded' : 'unknown';
}
function motionStatus(m: Motion | null): Status {
  if (!m) return 'unknown';
  if (m.kind === 'translation') return 'recorded';
  if (m.stopDegrees === null) return 'unknown';
  return Math.abs(m.openDegrees) > m.stopDegrees ? 'conflict' : 'meets-modeled-condition';
}
export function analyzeServiceAccess(doc: EnclosureDocument, raw: unknown) {
  const plan = validateServicePlan(doc, raw),
    { installation, motion } = plan,
    { allowance } = installation;
  const { frame, slab } = deriveEnclosureGeometry(doc);
  const bindings = new Map(plan.bindings.map((b) => [b.id, b.role]));
  const parts = installation.volumes.map((v): Part => ({
    id: v.id,
    purpose: v.purpose,
    state: v.state,
    role: bindings.get(v.id) ?? invalid(),
    points: v.state === 'measured' ? volumeCorners(v.geometry, frame) : null,
  }));
  const panel: Part = {
    id: '@panel',
    purpose: 'occupied',
    state: slab ? 'measured' : 'unknown',
    role: 'attached',
    points: slab ? [...slab.top, ...slab.underside] : null,
  };
  const movingParts = [
    panel,
    ...parts.filter((p) => p.role === 'moving-clearance' || moving.some((role) => role === p.role)),
  ];
  const obstacles = parts.filter(
    (p) => p.role === 'fixed-clearance' || fixed.some((role) => role === p.role),
  );
  const travel = motionStatus(motion);
  const effective = travel === 'conflict' || travel === 'unknown' ? null : motion;
  const paths: Path[] = [],
    closed: Pair[] = [],
    opened: Pair[] = [],
    sweep: SweepCheck[] = [];
  function followLid(part: Part) {
    const { path, segments } = track(part, effective);
    paths.push(path);
    const openedPart = {
      ...part,
      points: effective && part.points ? part.points.map((p) => positioned(p, effective, 1)) : null,
    };
    return { path, segments, openedPart };
  }
  const atOpen: Part[] = [];
  for (const part of movingParts) {
    const { path, segments, openedPart } = followLid(part);
    atOpen.push(openedPart);
    for (const other of obstacles) {
      if (part.purpose === 'required-empty' && other.purpose === 'required-empty') continue;
      const target = stationary(other);
      closed.push(
        comparePair({ id: part.id, state: part.state, bounds: path.closed }, target, allowance),
      );
      opened.push(
        comparePair({ id: part.id, state: part.state, bounds: path.opened }, target, allowance),
      );
      sweep.push(checkSweep(part, segments, other, allowance));
    }
  }
  const occupied = (items: Part[]) =>
    [...items, ...obstacles].filter((p) => p.purpose === 'occupied');
  const owners = assemblyMap(installation.boards);
  const release = accessZones(
    parts.filter((p) => p.role === 'release'),
    occupied(movingParts),
    allowance,
    owners,
  );
  const service = accessZones(
    parts
      .filter((p) => p.role === 'service')
      .map((zone) => {
        // A generated lift starts in its board's frame. Show its motion, but
        // only check the removal space at the open position. Manual zones
        // are measured in the service position and stay in assembly axes.
        const owner = owners.get(zone.id);
        if (!owner) return zone;
        const body = bindings.get('pcb-' + owner + '-body');
        return moving.some((role) => role === body) ? followLid(zone).openedPart : zone;
      }),
    occupied(atOpen),
    allowance,
    owners,
  );
  const checks: Record<
    | 'travel'
    | 'hinge'
    | 'latch'
    | 'support'
    | 'release'
    | 'service'
    | 'holdOpen'
    | 'pinch'
    | 'cable',
    Status
  > = {
    travel,
    hinge:
      doc.accessStrategy === 'removable-top'
        ? 'not-applicable'
        : motion?.kind === 'hinge' &&
            hasMeasured(parts, 'moving-leaf') &&
            hasMeasured(parts, 'fixed-leaf')
          ? 'recorded'
          : 'unknown',
    latch: latchStatus(parts, plan.latchEngaged),
    support: supportStatus(plan),
    release: release.status,
    service: service.status,
    holdOpen:
      doc.accessStrategy === 'removable-top'
        ? 'not-applicable'
        : plan.holdOpen === 'none'
          ? 'conflict'
          : plan.holdOpen === 'unknown'
            ? 'unknown'
            : 'recorded',
    pinch:
      plan.pinchReview === 'hazard'
        ? 'conflict'
        : plan.pinchReview === 'reviewed'
          ? 'recorded'
          : 'unknown',
    cable: cableStatus(plan.cable),
  };
  return {
    units: 'in' as const,
    qualification: 'not-qualified' as const,
    plan,
    effective,
    paths,
    closed,
    opened,
    sweep,
    release: release.pairs,
    service: service.pairs,
    checks,
  };
}

export type ServiceReport = ReturnType<typeof analyzeServiceAccess>;
