import type { Cabinet } from './cabinet-model.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { inspectShell } from './cabinet-model.mjs';
import { accessoryGeometry } from './accessory-geometry.mjs';
import { virtualPart } from './accessory-model.mjs';
import { bodyPoints, type Bounds3, type Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { boxPoints, geometry, physical } from './equipment-geometry.mjs';
import { transform } from './mount-fit.mjs';
import { sourceOf, type Box } from './dock-model.mjs';
import { standAttachments, standWireObstacles } from './display-stand-checks.mjs';
import type {
  Attachment,
  Device,
  Electronics,
  Finding,
  Lead,
  Location,
} from './electronics-model.mjs';

export const axes = ['x', 'y', 'z'] as const;
export function point(p?: Location): Point3 | null {
  if (!p || p.x === null || p.y === null || p.z === null) return null;
  return { x: p.x, y: p.y, z: p.z };
}

export function attachments(c: Cabinet) {
  const result: Attachment[] = [];
  function add(id: string, label: string, at: Location | undefined) {
    result.push({ id, label, x: at?.x ?? null, y: at?.y ?? null, z: at?.z ?? null });
  }
  const e = c.equipment;
  if (e?.display) add('display', 'Display', e.display.body);
  if (e?.marquee) add('marquee', 'Marquee', e.marquee.body);
  for (const m of e?.modules ?? []) add('module:' + m.id, 'Equipment · ' + m.label, m.body);
  for (const m of e?.boards ?? []) add('board:' + m.id, 'Board · ' + m.label, m);
  for (const m of c.review?.vents ?? [])
    if (m.kind !== 'exclusion') add('vent:' + m.id, 'Review · ' + m.label, m.body);
  for (const p of c.accessories ?? [])
    if (p.face !== 'floor' && !virtualPart(p.kind))
      add('accessory:' + p.id, 'Parts · ' + p.label, accessoryGeometry(c, p)?.point(0, 0));
  result.push(...standAttachments(c));
  return result;
}

// An incomplete override never inherits a mixture of old and new coordinates.
// Wiring references do not imply physical port locations.
export function locate(d: Device, refs: Attachment[]) {
  const ref = refs.find((a) => a.id === d.part);
  const stale = !!d.part && !ref && !/^(panel|encoder|control):/.test(d.part);
  const manual = axes.some((k) => d[k] !== null);
  return { stale, manual, at: stale ? null : point(manual ? d : ref) };
}

export interface Obstacle {
  owner: string;
  label: string;
  box: Bounds3;
  local?: { map: (p: Point3) => Point3; box: Bounds3 };
}
function corners(b: Box) {
  return [b.x, b.x + b.width].flatMap((x) =>
    [b.y, b.y + b.depth].flatMap((y) => [b.z, b.z + b.height].map((z) => ({ x, y, z }))),
  );
}

// Reuse the measured, seated enclosures. Do not run a removal simulation for
// every wire. Only the solids contribute to the static obstruction check.
function mounted(c: Cabinet, add: (id: string, label: string, points: Point3[] | null) => void) {
  const m = c.mount;
  if (!m) return;
  for (const b of m.obstacles) add('@mount', b.label, corners(b.box));
  const { rearY, rear } = c.shell,
    { pitch } = inspectShell(c.shell);
  if (pitch === null || rearY === null || rear === null) {
    add('@mount', m.source.label, null);
    return;
  }
  const origin = transform({ x: 0, y: rearY, z: rear }, pitch, m.at);
  const place = (p: Point3) => transform(origin, pitch, p);
  const src = m.source;
  if (src.kind === 'arcade-builders-dock') {
    for (const b of src.obstacles) add('@mount', b.label, corners(b.box).map(place));
    for (const slot of src.slots) {
      const body = sourceOf(src, slot).body;
      const at = place(slot.at);
      add(
        '@mount',
        slot.label,
        body.kind === 'rectangular' ? bodyPoints(body).map((p) => transform(at, pitch, p)) : null,
      );
    }
  } else
    add(
      '@mount',
      src.label,
      src.body.kind === 'rectangular' ? bodyPoints(src.body).map(place) : null,
    );
}

export function obstacles(c: Cabinet) {
  const bodies: Obstacle[] = [],
    missing = new Set<string>();
  function add(owner: string, label: string, points: Point3[] | null) {
    if (points?.length) bodies.push({ owner, label, box: bounds(points) });
    else missing.add(label);
  }
  const e = c.equipment;
  if (e) {
    const g = geometry(e);
    for (const p of g.parts) {
      if (!physical(p) || p.role === 'space') continue;
      const owner = p.role === 'module' ? (p.board ? 'board:' : 'module:') + p.owner : p.owner;
      add(owner, p.label, p.points);
    }
    for (const m of e.modules) if (!boxPoints(m.body)) missing.add(m.label);
    if (e.display && !boxPoints(e.display.body)) missing.add('Display');
    if (e.display?.cover && g.missing.includes('Bezel geometry')) missing.add('Bezel');
    if (e.marquee && !bodies.some((b) => b.owner === 'marquee')) missing.add('Marquee insert');
    if (g.boardBodyUnknown) missing.add('Board hardware');
  }
  for (const p of c.accessories ?? []) {
    if (p.face === 'floor' || virtualPart(p.kind)) continue;
    const g = accessoryGeometry(c, p);
    if (
      !g?.footprint.length ||
      p.projection === null ||
      p.depth === null ||
      (p.kind === 'coin' && p.boxDepth === null)
    )
      missing.add(p.label);
    if (g?.footprint.length)
      add('accessory:' + p.id, p.label, [
        ...g.footprint,
        ...g.inside,
        ...g.outside,
        ...g.spaces.filter((s) => s.role === 'box').flatMap((s) => s.points),
      ]);
  }
  for (const v of c.review?.vents ?? []) add('vent:' + v.id, v.label, boxPoints(v.body));
  for (const d of c.review?.doors ?? []) add('door:' + d.id, d.label, boxPoints(d.body));
  for (const m of structuralMembers(c)) {
    const label = m.code + ' · ' + m.label;
    if (!m.points.length) {
      missing.add(label);
      continue;
    }
    const support: Obstacle = { owner: '@support:' + m.code, label, box: bounds(m.points) };
    // Clip a lead against the actual diagonal, so the empty wedge
    // between a brace and its bounding box remains available.
    if (m.tilt) {
      const t = (m.tilt * Math.PI) / 180,
        cos = Math.cos(t),
        sin = Math.sin(t);
      const map = ({ x, y, z }: Point3) => ({ x, y: y * cos + z * sin, z: z * cos - y * sin });
      support.local = { map, box: bounds(m.points.map(map)) };
    }
    bodies.push(support);
  }
  mounted(c, add);
  const standObs = standWireObstacles(c);
  bodies.push(...standObs.bodies);
  for (const m of standObs.missing) missing.add(m);
  return { bodies, missing: [...missing] };
}

// Test the same interval on all three axes. Tangencies are intentional:
// wires and air paths are centerlines without a guaranteed free radius.
export function crosses(a: Point3, b: Point3, box: Bounds3) {
  let lo = 0,
    hi = 1;
  for (const key of axes) {
    const delta = b[key] - a[key];
    if (delta === 0) {
      if (a[key] < box.min[key] || a[key] > box.max[key]) return false;
    } else {
      const s = (box.min[key] - a[key]) / delta,
        t = (box.max[key] - a[key]) / delta;
      lo = Math.max(lo, Math.min(s, t));
      hi = Math.min(hi, Math.max(s, t));
      if (lo > hi + 1e-9) return false;
    }
  }
  return true;
}

function gap(a: Bounds3, b: Bounds3) {
  return Math.max(...axes.map((k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k])));
}
export function placementChecks(c: Cabinet, plan: Electronics) {
  const refs = attachments(c),
    { bodies, missing } = obstacles(c),
    result: Finding[] = [];
  for (const d of plan.devices) {
    const { stale, at, manual } = locate(d, refs);
    const warn = (level: Finding['level'], text: string) =>
      result.push({ device: d.id, level, message: d.label + ' · ' + text });
    if (stale) {
      warn('unknown', 'Linked cabinet part is missing. Relink the device.');
      continue;
    }
    if (!at && (manual || d.part || d.clearance !== null || d.kind === 'amplifier'))
      warn('unknown', 'Locate the endpoint with all three coordinates or a measured part.');
    if (at && !manual)
      warn(
        'note',
        'Using the part datum. Enter the actual connector position for a measured route.',
      );
    const own = bodies.filter((o) => o.owner === d.part);
    if (!own.length) {
      if (d.clearance !== null || d.kind === 'amplifier')
        warn('unknown', 'Link a measured housing to compare clearance.');
      continue;
    }
    if (d.clearance === null && d.kind === 'amplifier')
      warn('unknown', 'Enter the amplifier housing clearance.');
    const near = bodies.filter(
      (b) => b.owner !== d.part && own.some((t) => gap(t.box, b.box) < (d.clearance ?? 0) - 1e-8),
    );
    if (near.length)
      warn(
        'conflict',
        'Housing or clearance overlaps the envelope of ' + names(near.map((n) => n.label)) + '.',
      );
  }
  if (missing.length && plan.devices.length)
    result.push({
      level: 'unknown',
      message:
        'Incomplete cabinet envelopes · ' +
        names(missing) +
        '. Check spacing against the actual hardware.',
    });
  return result;
}

export function names(items: string[]) {
  const set = [...new Set(items)];
  return set.slice(0, 3).join(', ') + (set.length > 3 ? ' and ' + (set.length - 3) + ' more' : '');
}

export function routePoints(refs: Attachment[], plan: Electronics, lead: Lead) {
  const from = plan.devices.find((d) => d.id === lead.from),
    to = plan.devices.find((d) => d.id === lead.to);
  const source = from ? locate(from, refs) : null,
    target = to ? locate(to, refs) : null;
  const points = [source?.at ?? null, ...lead.points.map(point), target?.at ?? null];
  let distance: number | null = 0;
  for (const [i, p] of points.entries()) {
    if (!p) {
      distance = null;
      break;
    }
    const prev = points[i - 1];
    if (prev) distance += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
  }
  const estimate =
    lead.kind === 'air' || distance === null || lead.slack === null ? null : distance + lead.slack;
  return { from, to, source, target, points, distance, estimate };
}

// Budget callers only need a length. Keep obstruction scans out of its row loop.
export function routeLength(c: Cabinet, plan: Electronics, lead: Lead, refs = attachments(c)) {
  return routePoints(refs, plan, lead).estimate;
}
