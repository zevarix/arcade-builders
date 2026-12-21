import { el } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { positioned } from './enclosure-service.mjs';
import type { Fit } from './mount-fit.mjs';
import { doorPoint, reviewGeometry, type ReviewPart, type ReviewRole } from './review-geometry.mjs';
import type { ServiceDoor } from './review-model.mjs';

export interface ReviewView {
  show: boolean;
  vent: boolean;
  doors: boolean;
  removals: boolean;
  support: boolean;
  transport: boolean;
  passage: string | null;
  activeDoor: string | null;
  activeRemoval: string | null;
  travel: number;
  conflicts: Set<string>;
}

const faces = [
  [0, 1, 2, 3],
  [4, 7, 6, 5],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0],
];

function arrow(a: Point3, b: Point3, cls: string): SVGPathElement {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  let d = `M${a.x.toFixed(1)},${a.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)}`;
  if (len > 6) {
    const ux = dx / len,
      uy = dy / len;
    const head = Math.min(8, len * 0.45);
    const wing = head * 0.55;
    const lx = b.x - ux * head - uy * wing,
      ly = b.y - uy * head + ux * wing;
    const rx = b.x - ux * head + uy * wing,
      ry = b.y - uy * head - ux * wing;
    d += ` M${lx.toFixed(1)},${ly.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)} L${rx.toFixed(1)},${ry.toFixed(1)}`;
  }
  return el('path', { d, class: 'rev-arrow ' + cls });
}

function center(ps: Point3[]): Point3 {
  const n = ps.length || 1;
  let x = 0,
    y = 0,
    z = 0;
  for (const p of ps) {
    x += p.x;
    y += p.y;
    z += p.z;
  }
  return { x: x / n, y: y / n, z: z / n };
}

function visibleRole(role: ReviewRole, owner: string, view: ReviewView): boolean {
  if (role === 'passage') return view.transport && view.passage === owner;
  if (role === 'door') return view.doors;
  if (role === 'removal') return view.removals;
  if (role === 'contact') return view.support;
  return view.vent;
}

function drawPart(
  part: ReviewPart,
  points: Point3[],
  doorKind: string | undefined,
  conflict: boolean,
): SVGGElement {
  const g = el('g', {
    'data-rev-role': part.role,
    'data-rev-owner': part.owner,
    ...(doorKind ? { 'data-rev-kind': doorKind } : {}),
    ...(conflict ? { 'data-rev-conflict': 'true' } : {}),
    role: 'group',
    'aria-label': part.label,
  });
  g.append(el('title', {}, part.label));
  for (const indices of faces) {
    const ps = indices.flatMap((i) => points[i] ?? []);
    if (ps.length < 3) continue;
    g.append(
      el('polygon', {
        points: ps.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' '),
        'stroke-linejoin': 'round',
      }),
    );
  }
  return g;
}

function doorArc(
  part: ReviewPart,
  door: ServiceDoor,
  project: (p: Point3) => Point3,
  conflict: boolean,
): SVGGElement {
  const g = el('g', { 'data-rev-arc': door.id });
  const steps = 12;
  // Trace two opposite free-edge corners to show the swept arc clearly.
  const corners =
    door.hinge === 'left'
      ? [1, 2]
      : door.hinge === 'right'
        ? [0, 3]
        : door.hinge === 'top'
          ? [2, 3]
          : [0, 1];
  for (const ci of corners) {
    const base = part.points[ci];
    if (!base) continue;
    const pts: string[] = [];
    for (let s = 0; s <= steps; s++) {
      const p = project(doorPoint(base, door, s / steps));
      pts.push(p.x.toFixed(1) + ',' + p.y.toFixed(1));
    }
    g.append(
      el('polyline', {
        points: pts.join(' '),
        class: conflict ? 'rev-door-arc conflict' : 'rev-door-arc',
      }),
    );
  }
  return g;
}

export function reviewView(doc: Cabinet | undefined, fit: Fit | null, view: ReviewView) {
  if (!view.show || !doc?.review) return;
  const rev = doc.review;
  const geo = reviewGeometry(doc, fit);
  const shown = geo.parts.filter((p) => visibleRole(p.role, p.owner, view));
  const doorById = new Map(rev.doors.map((d) => [d.id, d]));
  const ventById = new Map(rev.vents.map((v) => [v.id, v]));
  const box = shown.flatMap((p) => {
    if (p.role === 'door' && view.activeDoor === p.owner) {
      const d = doorById.get(p.owner);
      if (d) return [...p.points, ...p.points.map((pt) => doorPoint(pt, d, 1))];
    }
    if (p.role === 'removal' && view.activeRemoval === p.owner && p.travel) {
      return [...p.points, ...p.points.map((pt) => positioned(pt, p.travel!, 1))];
    }
    return p.points;
  });

  function draw(project: (p: Point3) => Point3) {
    const g = el('g', { 'data-review': 'true', 'data-review-overlay': 'true' });
    const rows = shown.map((p) => {
      const isActiveDoor = p.role === 'door' && view.activeDoor === p.owner;
      const isActiveRem = p.role === 'removal' && view.activeRemoval === p.owner;
      const d = p.role === 'door' ? doorById.get(p.owner) : undefined;
      const worldPts = p.points.map((pt) => {
        if (isActiveDoor && d) return doorPoint(pt, d, view.travel);
        if (isActiveRem && p.travel) return positioned(pt, p.travel, view.travel);
        return pt;
      });
      const projected = worldPts.map(project);
      const depth = projected.reduce((n, pt) => n + pt.z, 0) / (projected.length || 1);
      return { p, d, worldPts, projected, depth };
    });
    for (const r of rows.sort((a, b) => a.depth - b.depth)) {
      const conflict = view.conflicts.has(r.p.owner);
      const kind =
        r.p.role === 'airpath'
          ? ventById.get(r.p.owner)?.kind === 'exhaust'
            ? 'exhaust'
            : 'intake'
          : undefined;
      g.append(drawPart(r.p, r.projected, kind, conflict));
      if (r.p.role === 'airpath' && r.p.direction) {
        const c = center(r.p.points);
        const start = project({
          x: c.x - r.p.direction.x * 2,
          y: c.y - r.p.direction.y * 2,
          z: c.z - r.p.direction.z * 2,
        });
        const end = project({
          x: c.x + r.p.direction.x * 2,
          y: c.y + r.p.direction.y * 2,
          z: c.z + r.p.direction.z * 2,
        });
        g.append(arrow(start, end, conflict ? 'conflict' : (kind ?? 'intake')));
      }
      if (r.p.role === 'removal' && r.p.direction) {
        const c = center(r.worldPts);
        const end = project({
          x: c.x + r.p.direction.x * 4,
          y: c.y + r.p.direction.y * 4,
          z: c.z + r.p.direction.z * 4,
        });
        g.append(arrow(project(c), end, conflict ? 'conflict' : 'removal'));
      }
      if (r.d && r.p.role === 'door' && view.activeDoor === r.d.id) {
        g.append(doorArc(r.p, r.d, project, conflict));
      }
    }
    // Draw controller overhang projection rectangle on floor when present.
    if (view.support && geo.footprint) {
      const { overhangLeft, overhangRight, overhangFront } = geo.assembled;
      const fp = geo.footprint;
      if (overhangLeft > 0 || overhangRight > 0 || overhangFront > 0) {
        const oPts = [
          { x: fp.minX - overhangLeft, y: fp.minY, z: 0 },
          { x: fp.maxX + overhangRight, y: fp.minY, z: 0 },
          { x: fp.maxX + overhangRight, y: fp.maxY + overhangFront, z: 0 },
          { x: fp.minX - overhangLeft, y: fp.maxY + overhangFront, z: 0 },
        ].map(project);
        g.append(
          el('polygon', {
            points: oPts.map((pt) => pt.x.toFixed(1) + ',' + pt.y.toFixed(1)).join(' '),
            class: 'rev-overhang',
            'data-rev-overhang': 'true',
          }),
        );
      }
    }
    return g;
  }
  return { box, draw };
}
export type ReviewDrawing = ReturnType<typeof reviewView>;
