import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { activeScreen, accessoryGeometry, floorLevel } from './accessory-geometry.mjs';
import { virtualPart } from './accessory-model.mjs';
import { boxPoints, geometry, physical } from './equipment-geometry.mjs';
import { doorSweepBounds } from './review-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import {
  postures,
  type PlayerStation,
  type Posture,
  type StationControl,
} from './station-model.mjs';
import { measurements, paragraph, section, table, type Unit } from './plan-document.mjs';

type Project = (x: number, u: number, z?: number) => Point3;
export interface Solid {
  id: string;
  label: string;
  points: Point3[];
  unknown: boolean;
}
interface Control {
  p: PlayerStation;
  control: StationControl;
  u: number;
  x: number;
  at: Project;
}
interface Zone {
  name: string;
  box: Bounds3;
}
interface Person {
  p: PlayerStation;
  eye: Point3 | null;
  shoulder: Point3 | null;
  areas: Zone[];
  reach: number | null;
}
const rad = Math.PI / 180;
const eps = 1e-7;
const rounded = (n: number) => Number(n.toFixed(2));

// A centered panel has a known transport width even when its elevation is incomplete.
export function knownDeckSides(c: Cabinet): number[] {
  const panel = c.players?.width;
  const shell = c.shell.width;
  if (!panel || shell === null) return [];
  const left = (shell - panel) / 2;
  return [left, left + panel];
}

function stationFrame(c: Cabinet) {
  const l = c.players;
  const { rearY, rear } = c.shell;
  const [center] = knownDeckSides(c);
  const { pitch } = inspectShell(c.shell);
  if (
    !l?.width ||
    !l.depth ||
    pitch === null ||
    center === undefined ||
    rearY === null ||
    rear === null ||
    l.lift === null ||
    l.rise === null
  )
    return null;
  const offset = l.mode === 'integrated' ? 0 : l.thickness;
  if (offset === null) return null;
  const z0 = rear + l.lift + l.rise;
  const s = Math.sin(pitch * rad),
    v = Math.cos(pitch * rad);
  const panel: Project = (x, u, h = 0) => ({
    x: center + x,
    y: rearY + u * v + (offset + h) * s,
    z: z0 - u * s + (offset + h) * v,
  });
  const corners = (h: number) => [
    panel(0, 0, h),
    panel(l.width ?? 0, 0, h),
    panel(l.width ?? 0, l.depth ?? 0, h),
    panel(0, l.depth ?? 0, h),
  ];
  const controls: Control[] = [];
  const anchors: { p: PlayerStation; at: Project }[] = [];
  for (const p of l.stations) {
    const { x, up, angle } = p;
    if (x === null || up === null || angle === null) continue;
    const a = Math.cos(angle * rad),
      b = Math.sin(angle * rad);
    const local = (dx: number, du: number) => ({ x: x + a * dx - b * du, u: up + b * dx + a * du });
    const at: Project = (dx, du, h = 0) => {
      const pos = local(dx, du);
      return panel(pos.x, pos.u, h);
    };
    anchors.push({ p, at });
    for (const control of p.controls) {
      const { x: cx, up: cu } = control;
      if (cx === null || cu === null) continue;
      const center = local(cx, cu);
      controls.push({ p, control, ...center, at: (dx, du, h) => at(cx + dx, cu + du, h) });
    }
  }
  return {
    panel,
    controls,
    anchors,
    top: corners(0),
    bottom: l.thickness ? corners(-l.thickness) : [],
    front: panel(l.width / 2, l.depth),
  };
}

// One shared dimensional model for the drawing, packed lid and passage checks.
// Circular controls use a conservative bounding prism for obstacle tests.
export function stationSolids(c: Cabinet): Solid[] {
  const l = c.players;
  if (!l) return [];
  const frame = stationFrame(c);
  const rows: Solid[] = [
    {
      id: 'deck',
      label: 'Shared panel',
      points: frame ? [...frame.top, ...frame.bottom] : [],
      unknown: !frame || !l.thickness,
    },
  ];
  const placed = new Map(frame?.controls.map((v) => [v.control.id, v]));
  for (const p of l.stations)
    for (const q of p.controls) {
      const position = placed.get(q.id);
      const r = (q.diameter ?? 0) / 2;
      const points =
        position && r
          ? [q.height ?? 0, -(q.depth ?? 0)].flatMap((h) => [
              position.at(-r, -r, h),
              position.at(r, -r, h),
              position.at(r, r, h),
              position.at(-r, r, h),
            ])
          : [];
      rows.push({
        id: q.id,
        label: p.label + ' · ' + q.label,
        points,
        unknown: !points.length || q.height === null || q.depth === null,
      });
    }
  return rows;
}

function overlap(a: Bounds3, b: Bounds3) {
  return (
    a.max.x > b.min.x + eps &&
    b.max.x > a.min.x + eps &&
    a.max.y > b.min.y + eps &&
    b.max.y > a.min.y + eps &&
    a.max.z > b.min.z + eps &&
    b.max.z > a.min.z + eps
  );
}

function sightHit(a: Point3, b: Point3, box: Bounds3) {
  let lo = 0,
    hi = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < eps) {
      if (a[k] < box.min[k] || a[k] > box.max[k]) return false;
      continue;
    }
    const f = (box.min[k] - a[k]) / d,
      t = (box.max[k] - a[k]) / d;
    lo = Math.max(lo, Math.min(f, t));
    hi = Math.min(hi, Math.max(f, t));
  }
  return hi > lo + eps;
}

function obstacles(c: Cabinet) {
  const out: Zone[] = [];
  const add = (name: string, points: Point3[]) => {
    if (points.length) out.push({ name, box: bounds(points) });
  };
  for (const a of c.accessories ?? []) {
    if (virtualPart(a.kind)) continue;
    const g = accessoryGeometry(c, a);
    if (!g) continue;
    add(a.label, [...g.footprint, ...g.outside, ...g.inside]);
    for (const s of g.spaces)
      if (['box', 'swing', 'service'].includes(s.role)) add(a.label + ' ' + s.role, s.points);
  }
  for (const d of c.review?.doors ?? []) {
    const pt = boxPoints(d.body);
    if (pt) out.push({ name: d.label + ' opening path', box: doorSweepBounds(pt, d) });
  }
  for (const p of c.review?.contacts ?? []) {
    const { x, y, width, depth, height } = p;
    if (x === null || y === null || !width || !depth || !height) continue;
    out.push({
      name: p.label + ' support',
      box: {
        min: { x: x - width / 2, y: y - depth / 2, z: -height },
        max: { x: x + width / 2, y: y + depth / 2, z: 0 },
      },
    });
  }
  if (c.equipment)
    for (const part of geometry(c.equipment).parts) {
      if (!physical(part) || part.role === 'space' || part.owner === 'display') continue;
      add(part.label, part.points);
    }
  return out;
}

function floor(c: Cabinet) {
  const height = c.form ? c.form.supportHeight : 0;
  const { lift, incomplete } = floorLevel(c);
  return height === null || incomplete ? null : -height - lift;
}

function person(
  p: PlayerStation,
  mode: Posture,
  anchor: Point3,
  front: number,
  z: number | null,
  controls: Control[],
): Person {
  const m = p[mode];
  const areas: Zone[] = [];
  if (z === null || m.offset === null) return { p, eye: null, shoulder: null, areas, reach: null };
  const baseZ = z;
  const x = anchor.x + m.offset;
  const point = (h: number | null) =>
    h === null || m.distance === null ? null : { x, y: front + m.distance, z: z + h };
  const eye = point(m.eye),
    shoulder = point(m.shoulder);
  function area(name: string, from: number | null, to: number | null, h: number | null) {
    if (!m.width || !h || from === null || to === null || from >= to) return;
    areas.push({
      name,
      box: {
        min: { x: x - m.width / 2, y: front + from, z: baseZ },
        max: { x: x + m.width / 2, y: front + to, z: baseZ + h },
      },
    });
  }
  area('Approach', 0, m.approach, m.shoulder);
  area('Knee room', m.kneeDepth ? -m.kneeDepth : null, 0, m.kneeHeight);
  area('Toe room', m.toeDepth ? -m.toeDepth : null, 0, m.toeHeight);
  const own = controls.filter((i) => i.p === p);
  let reach: number | null = null;
  if (
    shoulder &&
    own.length === p.controls.length &&
    own.length &&
    own.every((q) => q.control.height !== null)
  ) {
    reach = Math.max(
      ...own.map(({ at, control }) => {
        const t = at(0, 0, control.height ?? 0);
        return Math.hypot(shoulder.x - t.x, shoulder.y - t.y, shoulder.z - t.z);
      }),
    );
  }
  return { p, eye, shoulder, areas, reach };
}

export function stationScene(c: Cabinet) {
  const frame = stationFrame(c);
  if (!frame) return null;
  const z = floor(c);
  const people = frame.anchors.map(({ p, at }) =>
    person(p, p.posture, at(0, 0), frame.front.y, z, frame.controls),
  );
  return { ...frame, people, z, screen: activeScreen(c)?.center ?? null };
}

export interface StationCheck {
  id: string;
  level: 'note' | 'unknown' | 'conflict';
  message: string;
}
export function stationChecks(c: Cabinet): StationCheck[] {
  const checks: StationCheck[] = [];
  const add = (id: string, level: StationCheck['level'], message: string) =>
    checks.push({ id, level, message });
  const l = c.players;
  if (!l) return checks;
  const scene = stationScene(c);
  if (l.lift === null || l.travel === null || l.rise === null || !l.thickness)
    add(
      '',
      'unknown',
      'Enter stock, fixed rise, lift and available travel. Use zero lift and travel for a fixed panel.',
    );
  else if (l.lift > l.travel) add('', 'conflict', 'Selected lift exceeds the available travel.');
  if (c.mount || c.surfaces?.preview)
    add(
      '',
      'unknown',
      'A separate controller is also present. Compare its supports, controls and mount before combining the layouts.',
    );
  const { inside, length } = inspectShell(c.shell);
  if (!scene || !l.width || !l.depth) {
    add(
      '',
      'unknown',
      'Complete the shell, ledge and panel measurements to evaluate the player stations.',
    );
    return checks;
  }
  const { controls, anchors, people, z, screen, front } = scene;
  const edge = front.z;
  if (z === null)
    add(
      '',
      'unknown',
      'Enter the surface and loaded support heights for floor-relative measurements.',
    );
  else if (l.lift !== null && l.travel !== null) {
    const low = edge - z - l.lift;
    add(
      '',
      'note',
      `Playing edge ${rounded(edge - z)} in above floor · ${l.travel ? 'adjustable ' + rounded(low) + '–' + rounded(low + l.travel) + ' in' : 'fixed'}.`,
    );
  }
  if (inside === null || !length) add('', 'unknown', 'Measure the side supports and ledge.');
  else {
    const side = (inside - l.width) / 2;
    const fore = l.depth - length;
    add(
      '',
      side < -eps && l.mode === 'integrated' ? 'conflict' : 'note',
      `${l.mode === 'integrated' ? 'Integrated' : 'Removable'} panel · ${rounded(Math.abs(side))} in ${side < 0 ? 'over the side stock' : 'inside each side'} · ${rounded(Math.abs(fore))} in ${fore < 0 ? 'short of' : 'past'} the ledge. Transport width at least ${rounded(Math.max(l.width, c.shell.width ?? 0))} in.`,
    );
    if (l.mode === 'removable')
      add(
        '',
        'note',
        'Verify release travel, alignment, retention and unplug space. Compare with a measured assembly under Mount.',
      );
  }
  const blocked = obstacles(c);
  const faces = [...blocked];
  const solids = stationSolids(c);
  for (const v of solids)
    if (v.points.length) blocked.push({ name: v.label, box: bounds(v.points) });

  const { width, base, front: frontHeight, rearY, run } = c.shell;
  // Bound each vertical band independently so an overhanging ledge
  // does not fill the knee recess all the way down to the floor.
  if (width !== null && base !== null && frontHeight !== null) {
    let a = { y: base, z: 0 };
    for (const b of [
      ...(c.shell.returns ?? []),
      { y: (rearY ?? 0) + (run ?? 0), z: frontHeight },
    ]) {
      if (b.z > a.z)
        faces.push({
          name: 'lower shell',
          box: { min: { x: 0, y: 0, z: a.z }, max: { x: width, y: Math.max(a.y, b.y), z: b.z } },
        });
      a = b;
    }
  }
  if (
    c.accessories?.some(
      (a) =>
        !virtualPart(a.kind) &&
        (!a.width || !a.height || a.projection === null || !accessoryGeometry(c, a)),
    ) ||
    c.review?.doors.some(
      (d) => !boxPoints(d.body) || (d.opening === 'hinged' ? d.swing : d.pull) === null,
    )
  )
    add('', 'unknown', 'Some nearby hardware or door travel measurements are incomplete.');
  if (c.form?.supportHeight)
    add(
      '',
      'unknown',
      'Measure the underside and legs of the supporting surface separately. Include supports and openings under Review.',
    );
  for (const [i, p] of l.stations.entries()) {
    const personHere = people.find((a) => a.p === p);
    const anchor = anchors.find((a) => a.p === p);
    const note = (text: string) => add(p.id, 'note', text);
    const warn = (text: string) => add(p.id, 'conflict', text);
    const unknown = (text: string) => add(p.id, 'unknown', text);
    const m = p[p.posture];
    if (!personHere || !anchor) {
      unknown('Complete player coordinates and angle.');
      continue;
    }
    const { areas, eye, shoulder, reach } = personHere;
    if (!m.width || !m.approach || Object.values(m).includes(null))
      unknown('Check approach width, knee, toe, eye, shoulder and reach measurements.');
    if (
      shoulder &&
      m.approach &&
      m.distance !== null &&
      (m.distance < 0 || m.distance > m.approach)
    )
      warn('The shoulder is outside the reserved approach depth.');
    if (!p.controls.length) unknown('Add controls to evaluate reach.');
    else if (reach === null || m.reach === null)
      unknown('Complete the shoulder, control positions and heights to compare reach.');
    else
      add(
        p.id,
        reach > m.reach + eps ? 'conflict' : 'note',
        `${postures[p.posture]} · farthest control ${rounded(reach)} in from shoulder · reach ${rounded(m.reach)} in.`,
      );
    const otherMode = p.posture === 'standing' ? 'seated' : 'standing';
    const other = person(p, otherMode, anchor.at(0, 0), front.y, z, controls);
    if (other.reach !== null && p[otherMode].reach !== null)
      note(
        `${postures[otherMode]} comparison · ${rounded(other.reach)} in required for ${rounded(p[otherMode].reach)} in reach. Select this position to check its clearances.`,
      );
    if (!eye || !screen)
      unknown('Measure eye location and active screen for the playing sightline.');
    else {
      const direction =
        Math.atan2(screen.z - eye.z, Math.hypot(screen.x - eye.x, screen.y - eye.y)) / rad;
      note(
        `Active center ${rounded(direction)}° from horizontal. Test the full image from the actual position.`,
      );
      for (const obstacle of blocked)
        if (sightHit(eye, screen, obstacle.box)) {
          warn('Sightline crosses the envelope of ' + obstacle.name + '.');
          break;
        }
    }
    for (const area of areas) {
      for (const obstacle of faces)
        if (overlap(area.box, obstacle.box))
          warn(area.name + ' intersects the envelope of ' + obstacle.name + '.');
      if (area.name !== 'Approach') {
        if (area.box.max.z > edge - (l.thickness ?? 0) + eps)
          warn(area.name + ' reaches the underside of the deck.');
        for (const solid of solids.slice(1))
          if (solid.points.length && overlap(area.box, bounds(solid.points)))
            warn(area.name + ' intersects ' + solid.label + '.');
      }
    }
    for (const neighbor of people) {
      if (neighbor.p === p) continue;
      const b = neighbor.p[neighbor.p.posture];
      if (shoulder && neighbor.shoulder && m.span && b.span) {
        const gap =
          Math.hypot(shoulder.x - neighbor.shoulder.x, shoulder.y - neighbor.shoulder.y) -
          (m.span + b.span) / 2;
        add(
          p.id,
          gap < -eps ? 'conflict' : 'note',
          `Shoulder spacing to ${neighbor.p.label} · ${rounded(gap)} in margin.`,
        );
      }
      if (
        areas.some(
          (a) =>
            a.name === 'Approach' &&
            neighbor.areas.some((n) => n.name === 'Approach' && overlap(a.box, n.box)),
        )
      )
        warn('Approach overlaps ' + neighbor.p.label + '.');
    }
    if (l.stations.slice(0, i).some((v) => v.label === p.label))
      warn('Another station has the same label.');
    const seen = new Set<string>();
    for (const q of p.controls) {
      if (!q.assignment.trim()) unknown(q.label + ' has no assignment.');
      else if (seen.has(q.assignment)) warn('Repeated assignment · ' + q.assignment);
      seen.add(q.assignment);
      const item = controls.find((v) => v.control === q);
      if (!item || !q.diameter || q.height === null || q.depth === null)
        unknown('Complete dimensions and center for ' + q.label + '.');
      if (!item || !q.diameter) continue;
      const margin = Math.min(item.x, l.width - item.x, item.u, l.depth - item.u) - q.diameter / 2;
      if (margin < -eps) warn(q.label + ' extends past a panel edge.');
      for (const b of controls) {
        if (b === item || !b.control.diameter) continue;
        if (Math.hypot(item.x - b.x, item.u - b.u) < (q.diameter + b.control.diameter) / 2 - eps) {
          warn(q.label + ' overlaps ' + b.p.label + ' · ' + b.control.label + '.');
          break;
        }
      }
    }
  }
  return checks;
}

export function stationPlan(c: Cabinet, unit: Unit) {
  const l = c.players;
  if (!l) return '';
  const { length: m } = measurements(unit);
  const collision = stationChecks(c);
  const byId = new Map(l.stations.map((p) => [p.id, p.label]));
  const dimensions = (a: number | null, b: number | null) => m(a) + ' × ' + m(b);
  const pair = (a: number | null, b: number | null) => m(a) + ' / ' + m(b);
  return (
    section('Player stations') +
    paragraph(
      `${l.mode === 'integrated' ? 'Integrated' : 'Removable'} deck · ${dimensions(l.width, l.depth)} · stock ${m(l.thickness)} · fixed rise ${m(l.rise)} · lift ${m(l.lift)} of ${m(l.travel)}. Anchors measure right and forward from the rear left panel corner. Control offsets rotate clockwise with the station. Checks use inches. Verify with players, supports and sample controls.`,
    ) +
    table(
      'Position and approach',
      [
        'Player / artwork',
        'Anchor / angle',
        'Position',
        'Shoulder / eye',
        'Width × approach',
        'Knee and toe height × depth',
      ],
      l.stations.map((p) => {
        const v = p[p.posture];
        return [
          p.label + ' · ' + p.artwork + ' · ' + p.color,
          pair(p.x, p.up) + ' · ' + (p.angle === null ? 'Unknown' : p.angle + '°'),
          postures[p.posture] + ' · center offset / distance ' + pair(v.offset, v.distance),
          pair(v.shoulder, v.eye),
          dimensions(v.width, v.approach),
          dimensions(v.kneeHeight, v.kneeDepth) + ' · ' + dimensions(v.toeHeight, v.toeDepth),
        ];
      }),
    ) +
    table(
      'Control assignments',
      ['Player', 'Control', 'Assignment', 'Right / forward', 'Diameter', 'Above / below'],
      l.stations.flatMap((p) =>
        p.controls.map((q) => [
          p.label,
          q.label + ' · ' + q.kind + ' · ' + q.color,
          q.assignment || 'Unassigned',
          pair(q.x, q.up),
          m(q.diameter),
          pair(q.height, q.depth),
        ]),
      ),
    ) +
    table(
      'Player checks',
      ['Player', 'Finding', 'Observation'],
      collision.map((v) => [byId.get(v.id) ?? 'Panel', v.level, v.message]),
    )
  );
}
