import type { Equipment } from './equipment-model.mjs';
import { geometry, physical } from './equipment-geometry.mjs';
import { standMountTargets } from './display-stand-checks.mjs';
import {
  inspectShell,
  setPitch,
  spansAt,
  type Cabinet,
  type Shell,
  type Station,
} from './cabinet-model.mjs';
import { assemblySolids, measuredAssembly, type Solid, type Assembly } from './assembly-solids.mjs';
import { reference, type MeasuredEnclosure } from './enclosure-measurements.mjs';
import {
  deriveEnclosureGeometry,
  bodyPoints,
  toAssembly,
  type Point3,
  type Bounds3,
} from './enclosure-geometry.mjs';
import { bounds, analyzeInstalledGeometry } from './enclosure-installed.mjs';
import { segmentBounds, type ServiceReport } from './enclosure-service.mjs';
import { accessKeys, sourceOf, type Slot, type Dock } from './dock-model.mjs';
import { extent, inspectDock, type DockReport, type Check } from './dock-checks.mjs';
import type { Mount, StationPlan } from './mount-model.mjs';
export type Motion = NonNullable<ServiceReport['effective']>;
const zero = { x: 0, y: 0, z: 0 };
const epsilon = 1e-8;
type Report = DockReport['slots'][number];
interface Block {
  label: string;
  points: Point3[];
}
interface Alert {
  part: string;
  target: string;
  action: 'seated' | 'lid' | 'remove';
  fraction: number;
}
interface Item {
  label: string;
  origin: Point3;
  e: MeasuredEnclosure;
  assembly: Assembly;
  finish: number;
  finished: boolean;
  pitch: number | null;
  rear: number | null;
  front: number | null;
  solids: Solid[];
  zones: Block[];
  envelope: Point3[];
  lid: Motion | null;
  remove: Motion | null;
  unknown: string[];
  warnings: string[];
  hits: Alert[];
  slot: Slot | undefined;
  report: Report | undefined;
}
export function transform(o: Point3, angle: number, p: Point3): Point3 {
  const a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return { x: o.x + p.x, y: o.y + p.y * c + p.z * s, z: o.z - p.y * s + p.z * c };
}
export function installedMotion(origin: Point3, angle: number, m: Motion): Motion {
  if (m.kind === 'translation') {
    const v = transform(zero, angle, { x: m.dx, y: m.dy, z: m.dz });
    return { kind: 'translation', dx: v.x, dy: v.y, dz: v.z };
  }
  const p = transform(origin, angle, { x: 0, y: m.pivotY, z: m.pivotZ });
  return { ...m, pivotY: p.y, pivotZ: p.z };
}
// Reject whole intervals only when their continuous envelope misses.
// A hit identifies a conservative interval for inspection, never a contact time.
export function inspectPath(points: Point3[], m: Motion, intersects: (b: Bounds3) => boolean) {
  if (intersects(bounds(points))) return 0;
  function search(a: number, b: number, depth: number): number | null {
    if (!intersects(segmentBounds(points, m, a, b))) return null;
    const mid = (a + b) / 2;
    return depth ? (search(a, mid, depth - 1) ?? search(mid, b, depth - 1)) : mid;
  }
  return search(0, 1, 8);
}
function corners({ min, max }: Bounds3) {
  return [max.z, min.z].flatMap((z) => [
    { x: min.x, y: min.y, z },
    { x: max.x, y: min.y, z },
    { x: max.x, y: max.y, z },
    { x: min.x, y: max.y, z },
  ]);
}
function overlaps(a: Bounds3, b: Bounds3) {
  return (['x', 'y', 'z'] as const).every(
    (k) => a.min[k] < b.max[k] - epsilon && b.min[k] < a.max[k] - epsilon,
  );
}
// Only the two side sheets occupy the profile. Split the YZ box at every
// edge crossing so a concave return cannot be skipped by a corner test.
function onSheet(profile: Station[], b: Bounds3) {
  const cuts = [b.min.z, b.max.z];
  for (const [i, p] of profile.entries()) {
    const q = profile.at(i - 1);
    if (!q) continue;
    cuts.push(p.z);
    for (const y of [b.min.y, b.max.y])
      if (p.y > y !== q.y > y) cuts.push(p.z + ((q.z - p.z) * (y - p.y)) / (q.y - p.y));
  }
  const levels = cuts.filter((z) => z >= b.min.z && z <= b.max.z).sort((a, b) => a - b);
  return levels.some((z, i) => {
    const prev = levels[i - 1];
    return (
      prev !== undefined &&
      z - prev > epsilon &&
      spansAt(profile, (z + prev) / 2).some(
        ([lo, hi]) => hi > b.min.y + epsilon && lo < b.max.y - epsilon,
      )
    );
  });
}
function widthCheck(shell: Shell, m: Mount, dock: Dock | null, rows: Report[], items: Item[]) {
  const { left, right, width } = shell;
  const blank = {
    available: null,
    needed: null,
    spare: null,
    left: null,
    right: null,
    between: null,
  };
  if (
    left === null ||
    right === null ||
    width === null ||
    m.leftRail === null ||
    m.rightRail === null
  )
    return blank;
  const low = left + m.leftRail,
    high = width - right - m.rightRail;
  if (!dock) {
    const ps = items.flatMap((item) =>
      item.solids
        .filter((s) => s.kind !== 'required-empty' && s.kind !== 'footprint')
        .flatMap((s) => s.points),
    );
    if (!ps.length) return blank;
    const b = bounds(ps),
      needed = b.max.x - b.min.x;
    return {
      available: high - low,
      needed,
      spare: high - low - needed,
      left: b.min.x - low,
      right: high - b.max.x,
      between: null,
    };
  }
  const { width: w, loss, gap, between } = dock.receiver;
  if (w === null || loss.left === null || loss.right === null) return blank;
  const lo = Math.max(0, low - m.at.x) + loss.left,
    hi = Math.min(w, high - m.at.x) - loss.right;
  const available = hi - lo;
  if (dock.slots.some((s) => s.growth.left === null || s.growth.right === null))
    return { ...blank, available };
  const boxes = rows.map((r) => r.box).sort((a, b) => a.min.x - b.min.x);
  const needed =
    gap.left === null || gap.right === null || (boxes.length > 1 && between === null)
      ? null
      : boxes.reduce((n, b) => n + b.max.x - b.min.x, 0) +
        gap.left +
        gap.right +
        (between ?? 0) * (boxes.length - 1);
  let end = -Infinity,
    smallest = Infinity;
  for (const box of boxes) {
    smallest = Math.min(smallest, box.min.x - end);
    end = Math.max(end, box.max.x);
  }
  return {
    available,
    needed,
    spare: needed === null ? null : available - needed,
    left: (boxes[0]?.min.x ?? 0) - lo,
    right: hi - end,
    between: boxes.length > 1 ? smallest : null,
  };
}
function travel(
  plan: StationPlan,
  slot: Slot,
  row: Report,
  angle: number,
  dock: Dock,
  item: Item,
): Motion | null {
  const { lift, distance } = plan;
  if (lift === 'source') {
    if (!slot.path) return null;
    const { x, y, z } = row.offset;
    return installedMotion(zero, angle, { kind: 'translation', dx: x, dy: y, dz: z });
  }
  if (distance === null) return null;
  const v = transform(zero, lift === 'vertical' ? -angle : 0, { x: 0, y: 0, z: distance });
  const r = dock.receiver;
  if (r.height === null || slot.growth.bottom === null) item.unknown.push('Top exit');
  else if (row.box.min.z + v.z < r.height - epsilon)
    item.warnings.push('Lift stops inside receiver');
  const face = v.y > 0 ? 'front' : 'rear';
  const gap = row.sides[face];
  if (Math.abs(v.y) > epsilon) {
    if (gap.gap === null || gap.required === null || gap.status === 'unknown')
      item.unknown.push('Lift / ' + face + ' edge');
    else if (gap.gap - Math.abs(v.y) < gap.required - epsilon)
      item.warnings.push('Vertical lift may cross ' + face + ' edge');
  }
  return installedMotion(zero, lift === 'vertical' ? 0 : angle, {
    kind: 'translation',
    dx: 0,
    dy: 0,
    dz: distance,
  });
}
function assess(item: Item, checks: Check[]) {
  for (const c of checks) {
    if (c.status === 'unknown') item.unknown.push(c.name);
    if (c.status === 'conflict') item.warnings.push(c.name);
  }
}
function station(
  e: MeasuredEnclosure,
  angle: number,
  origin: Point3,
  plan: StationPlan,
  dock: Dock | null,
  slot: Slot | undefined,
  row: Report | undefined,
  place: (p: Point3) => Point3,
): Item {
  const base = reference(e),
    assembly = measuredAssembly(base, deriveEnclosureGeometry(base), e.measurements);
  const { frame, solids, missing, motion } = assemblySolids(e.source.design, assembly);
  const world = (p: Point3) => transform(origin, angle, p);
  const finish = Math.max(0, ...assembly.layers.map((l) => -l.topBelow));
  const height = (y: number) =>
    frame ? world(toAssembly(frame, { x: 0, y, belowTop: -finish })).z : null;
  const actual: Solid[] = frame
    ? solids
    : e.body.kind === 'rectangular'
      ? [
          {
            id: '@case',
            label: 'Case exterior',
            kind: 'case',
            moving: false,
            points: bodyPoints(e.body).map(world),
          },
        ]
      : [];
  const item: Item = {
    label: slot?.label ?? e.label,
    e,
    assembly,
    origin,
    slot,
    report: row,
    pitch: frame ? angle + frame.slopeDegrees : null,
    finish,
    finished: !!frame && assembly.layers.length > 0,
    rear: height(0),
    front: height(e.source.design.panel.depth),
    solids: frame ? actual.map((s) => ({ ...s, points: s.points.map(world) })) : actual,
    envelope: row ? corners(row.box).map(place) : [],
    zones: [],
    lid: motion && plan.service === 'installed' ? installedMotion(origin, angle, motion) : null,
    remove: null,
    unknown: [...(row?.missing ?? [])],
    warnings: [],
    hits: [],
  };
  if (e.source.design.panelImage)
    item.unknown.push('Local image omitted · keep the original archive');
  if (!frame) item.unknown.push('Panel placement');
  for (const [name, check] of Object.entries(assembly.geometry.checks)) {
    if (check.status === 'conflict') item.warnings.push(check.message);
    if (check.status === 'unknown' && name !== 'serviceAccess')
      item.unknown.push(
        (
          {
            supports: 'Case support',
            mountingPlane: 'Mounting plane',
            footprint: 'Footprint',
          } as Record<string, string>
        )[name] ?? name,
      );
  }
  if (assembly.installation) {
    const report = analyzeInstalledGeometry(base, assembly.installation);
    for (const c of report.supports) {
      if (c.status === 'conflict') item.warnings.push(c.evidence.label + ' · contact');
      if (c.status === 'unknown') item.unknown.push(c.evidence.label + ' · contact');
    }
    if (report.pairs.some((p) => p.status === 'conflict')) item.warnings.push('Internal clearance');
    if (report.volumes.some((v) => v.interior.status === 'conflict'))
      item.warnings.push('Case interior');
  }
  if (item.pitch !== null && Math.abs(item.pitch) >= 90)
    item.warnings.push('Playing surface is vertical or overturned');
  if (!item.finished) item.unknown.push('Finished heights');
  if (missing) item.unknown.push('Unmeasured hardware');
  if (!actual.some((s) => s.kind === 'occupied')) item.unknown.push('Installed hardware');
  if (
    e.source.design.parts.filter((p) => p.kind === 'stick').length >
    (assembly.installation?.volumes.filter(
      (v) => v.role === 'control-travel' && actual.some((s) => s.id === v.id),
    ).length ?? 0)
  )
    item.unknown.push('Joystick grip and lever travel');
  if (slot && dock && row) {
    item.remove = travel(plan, slot, row, angle, dock, item);
    if (!item.remove) item.unknown.push('Removal path');
    if (plan.service === 'unknown') item.unknown.push('Service location');
    if (slot.cable === 'connected') item.unknown.push('Connected cable reach through removal');
    for (const k of accessKeys) {
      const b = slot[k];
      if (b) item.zones.push({ label: k + ' space', points: corners(extent(b)).map(place) });
    }
    assess(item, [
      ...Object.values(row.sides),
      ...row.access,
      ...row.seated,
      ...(plan.lift === 'source' ? [row.exit, ...row.path] : []),
      ...(plan.service === 'installed' ? row.service : []),
    ]);
  }
  if (plan.service === 'installed') {
    if (!item.lid) item.unknown.push('Installed lid motion');
    const report = assembly.report;
    if (report) {
      for (const [name, status] of Object.entries(report.checks)) {
        if (status === 'unknown') item.unknown.push(name === 'holdOpen' ? 'Hold-open' : name);
        if (status === 'conflict') item.warnings.push(name === 'holdOpen' ? 'Hold-open' : name);
      }
      for (const p of [...report.closed, ...report.opened, ...report.sweep]) {
        if (p.status === 'conflict') item.warnings.push('Internal lid interference');
        if (p.status === 'unknown') item.unknown.push('Internal lid clearance');
      }
    } else item.unknown.push('Latch, hold-open and service cable');
  }
  item.unknown = [...new Set(item.unknown)];
  item.warnings = [...new Set(item.warnings)];
  return item;
}

// A receiver or measured case has a rigid base. A bare slab's depth
// projects onto its seat in the enclosure frame before the cabinet tilt.
export function matchLedge(shell: Shell, length: number, pitch: number) {
  if (!Number.isFinite(length) || length <= 0 || Math.abs(pitch) >= 90)
    throw Error('Check the ledge depth and angle.');
  return setPitch({ ...shell, run: length * Math.cos((pitch * Math.PI) / 180) }, pitch);
}
export function fitMount(shell: Shell, m: Mount, equipment?: Equipment, cabinet?: Cabinet) {
  const { profile, pitch: angle } = inspectShell(shell);
  if (angle === null || shell.rearY === null || shell.rear === null) return null;
  const origin = transform({ x: 0, y: shell.rearY, z: shell.rear }, angle, m.at);
  const place = (p: Point3) => transform(origin, angle, p);
  const dock = m.source.kind === 'arcade-builders-dock' ? m.source : null;
  const rows = dock ? inspectDock(dock).slots : [];
  const items = m.slots.map((plan, i) => {
    const slot = dock?.slots[i];
    const e =
      m.source.kind === 'arcade-builders-enclosure'
        ? m.source
        : slot
          ? sourceOf(m.source, slot)
          : null;
    if (!e) throw Error('Missing mounted enclosure.');
    return station(e, angle, slot ? place(slot.at) : origin, plan, dock, slot, rows[i], place);
  });
  const blocks = [
    ...m.obstacles.map((o) => ({ label: o.label, points: corners(extent(o.box)) })),
    ...(dock?.obstacles ?? []).map((o) => ({
      label: o.label,
      points: corners(extent(o.box)).map(place),
    })),
  ];
  const equipmentParts = equipment ? geometry(equipment) : null;
  const standTargets = standMountTargets(shell, equipment, cabinet);
  const targetsInCabinet = [
    ...(equipmentParts?.parts
      .filter(physical)
      .map((p) => ({ label: 'Equipment · ' + p.label, box: bounds(p.points) })) ?? []),
    ...standTargets.targets,
  ];
  const { left, right, width } = shell;
  for (const item of items) {
    if (equipmentParts?.missing.length) item.unknown.push('Equipment dimensions');
    if (standTargets.incomplete) item.unknown.push('Display stand dimensions');
    const targets = [...blocks, ...items.filter((t) => t !== item)].map((t) => ({
      label: t.label,
      box: bounds('points' in t ? t.points : t.envelope),
    }));
    targets.unshift(...targetsInCabinet);
    function test(part: Block, action: Alert['action'], motion: Motion | null) {
      const probe = (target: string, overlap: (b: Bounds3) => boolean) => {
        const fraction = motion
          ? inspectPath(part.points, motion, overlap)
          : overlap(bounds(part.points))
            ? 0
            : null;
        if (fraction !== null) item.hits.push({ target, action, fraction, part: part.label });
      };
      probe('Floor', (b) => b.min.z < -epsilon);
      if (left !== null)
        probe(
          'Left side',
          (b) => b.min.x < left - epsilon && b.max.x > epsilon && onSheet(profile, b),
        );
      if (right !== null && width !== null)
        probe(
          'Right side',
          (b) =>
            b.min.x < width + epsilon && b.max.x > width - right + epsilon && onSheet(profile, b),
        );
      for (const t of targets) probe(t.label, (b) => overlaps(b, t.box));
    }
    if (!profile.length || left === null || right === null || width === null)
      item.unknown.push('Side profile');
    for (const zone of item.zones) test(zone, 'seated', null);
    if (item.envelope.length) {
      const box = { label: 'Case with allowances', points: item.envelope };
      test(box, 'seated', null);
      if (item.remove) test(box, 'remove', item.remove);
    }
    for (const s of item.solids) {
      if (s.kind === 'footprint') continue;
      if (!item.envelope.length || s.kind === 'required-empty') test(s, 'seated', null);
      if (item.remove && s.kind === 'required-empty') test(s, 'remove', item.remove);
      if (item.lid && s.moving) test(s, 'lid', item.lid);
    }
  }
  const depth =
    m.source.kind === 'arcade-builders-dock'
      ? m.source.receiver.depth
      : m.source.body.kind === 'rectangular'
        ? m.source.body.depth
        : m.source.body.kind === 'cabinet-provided'
          ? (items[0]?.assembly.geometry.frame?.horizontalRun ?? null)
          : null;
  const length = inspectShell(shell).length;
  const rear = m.at.y,
    front = depth === null || length === null ? null : length - rear - depth;
  const pitches = items.map((item) => item.assembly.geometry.frame?.slopeDegrees);
  const first = pitches[0];
  const incompatible =
    first !== undefined && pitches.some((n) => n !== undefined && Math.abs(n - first) > epsilon);
  const suggestion =
    m.target === null || incompatible || first === undefined || pitches.includes(undefined)
      ? null
      : m.target - first;
  return {
    angle,
    origin,
    items,
    blocks,
    depth,
    length,
    rear,
    front,
    incompatible,
    suggestion,
    width: widthCheck(shell, m, dock, rows, items),
  };
}
export type Fit = NonNullable<ReturnType<typeof fitMount>>;
