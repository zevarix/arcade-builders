import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { inspectPanel } from './construction-geometry.mjs';
import { cleatCode, railCode } from './structure-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { geometry, physical, separation } from './equipment-geometry.mjs';
import { paragraph, table, measurements, type Unit } from './plan-document.mjs';

export interface StructuralMember {
  code: string;
  label: string;
  kind: 'rail' | 'cleat';
  side?: 'left' | 'right';
  points: Point3[];
  length: number | null;
  depth: number;
  height: number;
  y: number;
  z: number;
  width: number | null;
  issues: string[];
}

function prism(
  x: number | null,
  y: number,
  z: number,
  width: number | null,
  depth: number,
  height: number,
): Point3[] {
  if (x === null || width === null) return [];
  return [z, z + height].flatMap((level) => [
    { x, y, z: level },
    { x: x + width, y, z: level },
    { x: x + width, y: y + depth, z: level },
    { x, y: y + depth, z: level },
  ]);
}

export function structuralMembers(c: Cabinet): StructuralMember[] {
  const operations = c.construction?.operations ?? [];
  const cleats = operations.flatMap((op, i) =>
    op.kind === 'cleat' && (op.panel === 'left' || op.panel === 'right')
      ? [{ op, code: cleatCode(i) }]
      : [],
  );
  if (!c.rails?.length && !cleats.length) return [];
  const { inside, width, height, profile } = inspectShell(c.shell);
  const { left, right } = c.shell;
  const members: StructuralMember[] = [];
  for (const [i, rail] of (c.rails ?? []).entries()) {
    const { y, z, depth, height } = rail;
    members.push({
      ...rail,
      code: railCode(i),
      kind: 'rail',
      length: inside,
      width: inside,
      points: prism(left, y, z, inside, depth, height),
      issues: [],
    });
  }
  for (const { op, code } of cleats) {
    const x =
      op.panel === 'left'
        ? left
        : width === null || right === null
          ? null
          : width - right - op.depth;
    const along = op.direction === 'along';
    const depth = along ? op.width : op.length;
    const height = along ? op.length : op.width;
    members.push({
      code,
      kind: 'cleat',
      side: op.panel === 'left' ? 'left' : 'right',
      label: op.label,
      y: op.x,
      z: op.y,
      width: op.depth,
      depth,
      height,
      length: op.length,
      points: prism(x, op.x, op.y, op.depth, depth, height),
      issues: [],
    });
  }
  // Match by source index. Names may repeat, and a rail has one end on each side.
  const byCode = new Map(members.map((member) => [member.code, member]));
  for (const face of ['left', 'right'] as const) {
    const panel = inspectPanel(c, face);
    for (const feature of panel.features) {
      if (!feature.member) continue;
      const member = byCode.get(feature.member);
      for (const issue of feature.issues) member?.issues.push(panel.label + ' · ' + issue);
    }
  }
  const stock = c.construction?.stock;
  const equipment = c.equipment ? geometry(c.equipment).parts.filter(physical) : [];
  const tolerance = 1e-7;
  for (const [index, member] of members.entries()) {
    const { issues, points, y, z, height: h } = member;
    if (inside === null) issues.push('Measure the outside width and both side thicknesses.');
    if (!profile.length) issues.push('Complete the side profile.');
    if (inside !== null && member.width !== null && member.width > inside + tolerance)
      issues.push('Projection extends past the opposite side.');
    if (stock?.back && y < stock.back - tolerance) issues.push('Check overlap with back stock.');
    if (stock?.base && z < stock.base - tolerance) issues.push('Check overlap with base stock.');
    if (stock?.top && height !== null && z + h > height - stock.top + tolerance)
      issues.push('Check overlap with top stock.');
    if (!points.length) continue;
    // Opposite cleats share no panel. Their projections can still meet inside.
    if (member.side)
      for (const other of members.slice(0, index)) {
        if (!other.side || other.side === member.side || !other.points.length) continue;
        if (separation({ points, tilt: 0 }, { points: other.points, tilt: 0 }) < -tolerance) {
          issues.push('Check overlap with ' + other.code + '.');
          other.issues.push('Check overlap with ' + member.code + '.');
        }
      }
    for (const part of equipment)
      if (separation({ points, tilt: 0 }, part) < -tolerance)
        issues.push('Check equipment overlap with ' + part.label + '.');
  }
  return members;
}

export function structuralSchedule(c: Cabinet, unit: Unit) {
  const members = structuralMembers(c);
  if (!members.length) return '';
  const m = measurements(unit).length;
  return (
    table(
      'Structural members · one piece per row',
      ['Part', 'Across × depth × height', 'From rear / bottom', 'Review'],
      members.map((s) => [
        s.code +
          ' · ' +
          (s.kind === 'rail' ? 'Cross rail' : s.side === 'left' ? 'Left cleat' : 'Right cleat') +
          ' · ' +
          s.label,
        [s.width, s.depth, s.height].map(m).join(' × '),
        m(s.y) + ' / ' + m(s.z),
        s.issues.join(' ') || 'Check bearing and attachment.',
      ]),
    ) +
    paragraph(
      'Measure from the shell to the lower rear corner. Rail lengths end at the inside faces. Side cleats also appear in the hardware count. Check actual joints, loads, bracing, service travel and clearances before cutting. No joint allowances or fasteners are added.',
    )
  );
}
