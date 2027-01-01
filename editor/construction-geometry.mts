import { blankOrigin } from './cabinet-geometry.mjs';
import { Geo } from './outline-math.mjs';
import { accessoryCutIssues } from './accessory-checks.mjs';
import { inspectShell, spansAt, type Cabinet, type Station } from './cabinet-model.mjs';
import { accessoryAnchor } from './accessory-geometry.mjs';
import { accessoryCuts, panelMounted } from './accessory-model.mjs';
import { footprintContact, woodMembers } from './woodworking-geometry.mjs';
import { profileContains } from './equipment-geometry.mjs';
import { railCode, cleatCode } from './structure-model.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { side, names, type Face } from './surface-model.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import { type Operation } from './construction-model.mjs';
import { standPanelHold } from './display-stand-plan.mjs';
import { deckPanelHold } from './machining-deck-plan.mjs';
import { segmentDistance, type Point } from '../model.mjs';

export interface Mark {
  loop?: Point[];
  x: number;
  y: number;
  w: number;
  h: number;
  shape: 'round' | 'box' | 'hardware';
  depth: number | null;
}
export interface Feature {
  member?: string;
  // Issue positions for recesses that only touch a rectangular member.
  // Keep the warnings in the panel inspection and its export checks.
  memberEdges?: number[];
  label: string;
  marks: Mark[];
  issues: string[];
}
const tolerance = 1e-7;
function corners(b: Mark): Point[] {
  return (
    b.loop ?? [
      [b.x, b.y],
      [b.x + b.w, b.y],
      [b.x + b.w, b.y + b.h],
      [b.x, b.y + b.h],
    ]
  );
}
function pilot(x: number, y: number, d: number, depth: number): Mark {
  return { x: x - d / 2, y: y - d / 2, w: d, h: d, shape: 'round', depth };
}
function feature(op: Operation, w: number, h: number): Feature {
  const { label, kind, direction, length, width, depth, count, pitch, diameter } = op;
  const f: Feature = { label, issues: [], marks: [] };
  const vertical = direction === 'along' || direction === 'left' || direction === 'right';
  const x = direction === 'right' ? w - width : op.x;
  const y = direction === 'top' ? h - width : op.y;
  const hardware = kind === 'bracket' || kind === 'cleat';
  if (kind !== 'screw') {
    f.marks.push({
      x,
      y,
      w: vertical ? width : length,
      h: vertical ? length : width,
      shape: hardware ? 'hardware' : 'box',
      depth: hardware ? null : depth,
    });
  }
  if (count) {
    const span = (count - 1) * pitch;
    const plate = kind === 'bracket';
    if (plate && (span + diameter >= length || diameter >= width))
      f.issues.push('Check pilot bearing on bracket.');
    if (count > 1 && pitch <= diameter) f.issues.push('Overlapping pilot holes.');
    for (let i = 0; i < count; i++) {
      const u = i * pitch + (plate ? (length - span) / 2 : 0),
        v = plate ? width / 2 : 0;
      f.marks.push(pilot(x + (vertical ? v : u), y + (vertical ? u : v), diameter, depth));
    }
  }
  return f;
}
// A side is a non-convex polygon. Between consecutive station heights its
// boundaries are linear. Check both ends of every such strip from the inside.
function inside(b: Mark, w: number, h: number, profile: Station[]) {
  if (
    b.x < -tolerance ||
    b.y < -tolerance ||
    b.x + b.w > w + tolerance ||
    b.y + b.h > h + tolerance
  )
    return false;
  if (!profile.length) return true;
  if (b.loop)
    return profileContains(
      profile,
      b.loop.map(([y, z]) => ({ y, z })),
    );
  const heights = [
    b.y,
    ...profile.map((p) => p.z).filter((z) => z > b.y && z < b.y + b.h),
    b.y + b.h,
  ].sort((a, c) => a - c);
  for (const [i, z] of heights.entries()) {
    const next = heights[i + 1];
    if (next === undefined || next === z) continue;
    const step = Math.min(1e-10, (next - z) / 4);
    for (const t of [z + step, next - step]) {
      if (
        !spansAt(profile, t).some(
          ([lo, hi]) => lo <= b.x + tolerance && hi >= b.x + b.w - tolerance,
        )
      )
        return false;
    }
  }
  return true;
}
const intersecting = (a: Mark, b: Mark) =>
  a.x < b.x + b.w - tolerance &&
  b.x < a.x + a.w - tolerance &&
  a.y < b.y + b.h - tolerance &&
  b.y < a.y + a.h - tolerance;
const touching = (a: Mark, b: Mark) =>
  a.x <= b.x + b.w + tolerance &&
  b.x <= a.x + a.w + tolerance &&
  a.y <= b.y + b.h + tolerance &&
  b.y <= a.y + a.h + tolerance;
function nearLine(mark: Mark, start: Point, end: Point, gap: number) {
  const pts = corners(mark);
  const contains = ([x, y]: Point) =>
    x >= mark.x && x <= mark.x + mark.w && y >= mark.y && y <= mark.y + mark.h;
  return (
    contains(start) ||
    contains(end) ||
    pts.some(
      (a, i) =>
        segmentDistance({ a, b: pts.at(i - 1) ?? a, radius: 0 }, { a: start, b: end, radius: 0 }) <=
        gap + tolerance,
    )
  );
}
export function inspectPanel(c: Cabinet, panel: Face, wood = woodMembers(c)) {
  const stock = stockSchedule(c);
  const row = stock.find((r) => r.key === panel);
  const w = row?.width ?? 0,
    h = row?.span ?? 0,
    thickness = row?.thickness ?? null;
  const path = row?.outline && c.geometry?.[row.outline];
  const box = path && Geo.bounds(path);
  const profile =
    path && box
      ? Geo.flatten(path, 0.002).map((p) => ({ y: p.x - box.x, z: p.y - box.y }))
      : side(panel)
        ? inspectShell(c.shell).profile
        : [];
  const outline: Point[] = profile.length
    ? profile.map((p) => [p.y, p.z])
    : [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ];
  const issues: string[] = [];
  const held = stock.find((r) => r.key === panel && r.disposition === 'unresolved');
  if (held?.explanation) issues.push(held.explanation);
  const standHold = standPanelHold(c, panel);
  if (standHold) issues.push(standHold);
  const deckHold = deckPanelHold(c, panel);
  if (deckHold) issues.push(deckHold);
  const origin = path
    ? side(panel)
      ? 'Lower rear of the bounding blank. X toward player, Y up.'
      : 'Rear left of the bounding blank. X right, Y toward player.'
    : side(panel)
      ? 'Rear bottom. X toward player, Y up. Both sides use the same axes.'
      : panel === 'top' || panel === 'base' || panel === 'deck'
        ? 'Rear left of panel. X right, Y toward player along panel.'
        : panel === 'underside'
          ? 'Left display end. X right, Y along the overhang toward the marquee.'
          : 'Lower left of panel. X right, Y up along panel.';
  if (!w || !h) issues.push('Complete the shell dimensions.');
  if (!thickness) issues.push('Measure panel thickness.');
  if (
    outline.some(([x, y], i) => {
      const a = outline.at(i - 1);
      return !a || Math.hypot(a[0] - x, a[1] - y) < tolerance;
    }) ||
    (thickness !== null && thickness < tolerance)
  )
    issues.push('Check dimensions below drawing precision.');

  const features: Feature[] = [];
  for (const [i, op] of (c.construction?.operations ?? []).entries()) {
    if (op.panel !== panel) continue;
    const f = feature(op, w, h);
    if (op.kind === 'cleat') {
      f.member = cleatCode(i);
      f.label += ' · ' + f.member;
    }
    features.push(f);
  }
  const operationCount = features.length;
  if (side(panel)) {
    for (const [i, rail] of (c.rails ?? []).entries()) {
      const member = railCode(i);
      features.push({
        member,
        label: member + ' · ' + rail.label,
        marks: [
          { x: rail.y, y: rail.z, w: rail.depth, h: rail.height, shape: 'hardware', depth: null },
        ],
        issues: [],
      });
    }
  }
  for (const row of wood) {
    if (row.panel !== panel || !row.mark) continue;
    features.push({
      member: row.code,
      label: row.code + ' · ' + row.label,
      marks: [box ? { ...row.mark } : row.mark],
      issues: [],
    });
  }
  for (const p of c.accessories ?? []) {
    if (p.face !== panel || !panelMounted(p)) continue;
    const cuts = accessoryCuts(p);
    const f: Feature = { label: p.label, marks: [], issues: [] };
    f.issues.push(...accessoryCutIssues(p));
    const a = accessoryAnchor(c, p);
    if (cuts.length && (!a || (!side(panel) && c.shell.left === null)))
      f.issues.push('Check accessory position and inset.');
    if (a && cuts.length) {
      if (p.kind === 'led' && p.control && panel === 'deck')
        f.issues.push('Linked controller light. Review its separate mounting plane.');
      else
        for (const cut of cuts)
          f.marks.push({
            x: a.x - (side(panel) ? 0 : (c.shell.left ?? 0)) + cut.x - cut.width / 2,
            y: a.up + cut.y - cut.height / 2,
            w: cut.width,
            h: cut.height,
            shape: cut.kind === 'opening' ? 'box' : 'round',
            depth: null,
          });
    }
    if (f.marks.length || f.issues.length) features.push(f);
  }
  // Only shell-based features move into the new coordinate system. The
  // operation inputs, including edge-relative rabbets, are already local.
  const datum = blankOrigin(c, panel);
  if (box) {
    for (const f of features.slice(operationCount))
      for (const mark of f.marks) {
        mark.x -= datum.x;
        mark.y -= datum.y;
        if (mark.loop) mark.loop = mark.loop.map(([x, y]) => [x - datum.x, y - datum.y]);
      }
    issues.push(
      'Edited outline. Verify original marks, edge treatment and mating strips. Curves use chords within 0.002 in. Use the Geometry Studio SVG for the exact path.',
    );
  }
  const trim = trimSchedule(c).filter((t) => t.run.edge.startsWith(panel + ':') && t.run.groove);
  for (const t of trim) {
    const { offset, slotWidth, slotDepth, stock } = t.run;
    if (
      !t.groove ||
      !offset ||
      !slotWidth ||
      !slotDepth ||
      !stock ||
      !thickness ||
      Math.abs(stock - thickness) > tolerance ||
      !t.edge?.point
    ) {
      issues.push(t.name + ' · Check slot, center and measured stock.');
      continue;
    }
    for (const span of t.spans) {
      const line = [t.edge.point(span.from), t.edge.point(span.to)];
      const [a, b] = line.map((v): Point =>
        side(panel)
          ? [v.y - datum.x, v.z - datum.y]
          : [
              v.x - (c.shell.left ?? 0) - datum.x,
              Math.hypot(v.y - (c.shell.rearY ?? 0), v.z - (c.shell.rear ?? 0)) - datum.y,
            ],
      );
      if (!a || !b) continue;
      for (const f of features)
        if (
          f.marks.some(
            (m) =>
              m.shape !== 'hardware' &&
              thickness - (m.depth ?? thickness) <= offset + slotWidth / 2 + tolerance &&
              nearLine(m, a, b, slotDepth),
          )
        ) {
          f.issues.push('Check T-molding slot at ' + t.name + '.');
        }
    }
  }
  for (const [i, f] of features.entries()) {
    if (f.marks.some((m) => !inside(m, w, h, profile)))
      f.issues.push('Bounds extend outside the panel.');
    if (
      f.marks.some(
        (m) => m.depth !== null && thickness !== null && m.depth >= thickness - tolerance,
      )
    )
      f.issues.push('Cut reaches through the stock.');
    if (f.marks.some((m) => Math.min(m.w, m.h) < tolerance))
      f.issues.push('Cut below drawing precision.');
    if (
      f.marks.some(
        (m) =>
          (m.shape === 'round' || (m.shape === 'box' && m.depth === null)) &&
          outline.some((point, j) => nearLine(m, outline.at(j - 1) ?? point, point, 0)),
      )
    )
      f.issues.push('Keep holes and through openings clear of the edge.');
    for (const other of features.slice(0, i)) {
      // Bearing on the edge of another member is intentional. Retain the
      // stricter edge clearance for cuts, pilots and other hardware.
      const bearing = !!(f.member && other.member);
      const contact = bearing ? intersecting : touching;
      if (
        f.marks.some((m) =>
          other.marks.some(
            (n) =>
              contact(m, n) &&
              ((!m.loop && !n.loop) || footprintContact(corners(m), corners(n), bearing)),
          ),
        )
      ) {
        const support = f.member ? f : other;
        const recess = f.member ? other : f;
        const edge = support.marks[0],
          cut = recess.marks[0];
        if (
          support.member &&
          edge &&
          !edge.loop &&
          cut?.shape === 'box' &&
          cut.depth !== null &&
          !intersecting(edge, cut)
        )
          (recess.memberEdges ??= []).push(recess.issues.length);
        f.issues.push('Check overlap with ' + other.label + '.');
        other.issues.push('Check overlap with ' + f.label + '.');
      }
    }
  }
  const ready = !issues.length && features.every((f) => !f.issues.length);
  return {
    panel,
    label: names[panel],
    origin,
    w,
    h,
    thickness,
    outline,
    features,
    issues,
    ready,
    trim,
  };
}
export type PanelCheck = ReturnType<typeof inspectPanel>;
export { corners };
