import { blankOrigin, customLayer } from './cabinet-geometry.mjs';
import { accessoryGeometry } from './accessory-geometry.mjs';
import { panelMounted, virtualPart, type Accessory } from './accessory-model.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { shellSchedule } from './construction-stock.mjs';
import type { Operation } from './construction-model.mjs';
import type { Mark } from './construction-geometry.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { geometry, physical, profileContains, section, separation } from './equipment-geometry.mjs';
import type { StructuralMember } from './structure-geometry.mjs';
import { names, side } from './surface-model.mjs';
import { framingClearances } from './woodworking-clearances.mjs';
import { attachmentText, woodCode, type WoodPiece } from './woodworking-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import type { Point } from '../model.mjs';

const tolerance = 1e-7;
type Opening = Accessory & {
  face: 'front' | 'back' | 'left' | 'right';
  x: number;
  up: number;
  inset: number;
  openingWidth: number;
  openingHeight: number;
};
export function frameOpening(p: Accessory): p is Opening {
  return (
    panelMounted(p) &&
    p.mount === 'opening' &&
    (p.face === 'front' || p.face === 'back' || p.face === 'left' || p.face === 'right') &&
    p.x !== null &&
    p.up !== null &&
    p.inset !== null &&
    p.openingWidth !== null &&
    p.openingWidth > 0 &&
    p.openingHeight !== null &&
    p.openingHeight > 0
  );
}

// Four ordered points in the panel plane. For angled members the bounding
// rectangle is for quick rejection only. It is not a cut or a contact surface.
function footprint(loop: Point[]): Mark {
  const xs = loop.map(([x]) => x),
    ys = loop.map(([, y]) => y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return {
    x,
    y,
    w: Math.max(...xs) - x,
    h: Math.max(...ys) - y,
    shape: 'hardware',
    depth: null,
    loop,
  };
}

function extrude(c: Cabinet, face: 'left' | 'right', loop: Point[], projection: number) {
  const { width, left, right } = c.shell;
  const x =
    face === 'left' ? left : width !== null && right !== null ? width - right - projection : null;
  if (x === null) return [];
  // The two quads must have matching start and end indices. Walk the
  // upper edge in reverse loop order so the sides do not form bow ties.
  const endsInOrder = [...loop.slice(0, 2), ...loop.slice(2).reverse()];
  return endsInOrder.flatMap(([y, z], i) => {
    const ends = [
      { x, y, z },
      { x: x + projection, y, z },
    ];
    return i % 2 ? ends.reverse() : ends;
  });
}

function member(
  wood: WoodPiece | Operation,
  code: string,
  label: string,
  length: number | null,
  points: Point3[],
  tilt: number,
  issues: string[],
): StructuralMember {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y),
    zs = points.map((p) => p.z);
  const extent = (arr: number[]) => (arr.length ? Math.max(...arr) - Math.min(...arr) : 0);
  return {
    code,
    label,
    ...('panel' in wood
      ? { kind: 'cleat' as const, cleat: wood, panel: wood.panel }
      : { kind: wood.kind, wood }),
    attachment: wood.attachment,
    length,
    points,
    tilt,
    issues,
    width: points.length ? extent(xs) : null,
    depth: extent(ys),
    height: extent(zs),
    y: ys.length ? Math.min(...ys) : 0,
    z: zs.length ? Math.min(...zs) : 0,
  };
}

// Interior cleats follow the same panel axes the builder used to mark
// them. The perimeter runs toward the rear on the top and down on the
// back. Reverse their stations, keeping the inward normal unchanged.
export function perimeterCleat(c: Cabinet, op: Operation, code: string) {
  const { profile } = inspectShell(c.shell),
    { left } = c.shell;
  const panels = shellSchedule(c).slice(2);
  const i = panels.findIndex((s) => s.key === op.panel);
  const a = profile[i],
    b = profile[(i + 1) % profile.length];
  const span = panels[i]?.span,
    stock =
      op.panel === 'deck' && customLayer(c, 'top') && !c.mount && c.players?.mode !== 'removable'
        ? c.geometry?.thickness
        : panels[i]?.thickness;
  if (!a || !b || !span || !stock || left === null)
    return member(op, code, op.label, op.length, [], 0, [
      'Complete the shell and measure ' + names[op.panel] + ' stock to locate this cleat.',
    ]);
  const dy = (b.y - a.y) / span,
    dz = (b.z - a.z) / span;
  const reverse = op.panel === 'top' || op.panel === 'back';
  const point = (x: number, u: number, d: number) => {
    const t = reverse ? span - u : u;
    return { x: left + x, y: a.y + dy * t - dz * d, z: a.z + dz * t + dy * d };
  };
  const origin = blankOrigin(c, op.panel),
    x = op.x + origin.x,
    y = op.y + origin.y,
    w = op.direction === 'along' ? op.width : op.length,
    h = op.direction === 'along' ? op.length : op.width;
  const points = [stock, stock + op.depth].flatMap((d) => [
    point(x, y, d),
    point(x + w, y, d),
    point(x + w, y + h, d),
    point(x, y + h, d),
  ]);
  return member(op, code, op.label, op.length, points, (Math.atan2(dz, dy) * 180) / Math.PI, []);
}

function surround(
  c: Cabinet,
  wood: Extract<WoodPiece, { kind: 'frame' }>,
  code: string,
): StructuralMember[] {
  const { gap, depth, width, label, opening } = wood;
  const p = c.accessories?.find((a) => a.id === opening);
  if (!p || !frameOpening(p))
    return [
      member(wood, code, label, null, [], 0, [
        'Select a measured rectangular opening on the front, back or a side.',
      ]),
    ];
  const { face, x: cx, up: cy, inset } = p,
    g = accessoryGeometry(c, p);
  const stock = side(face) ? c.shell[face] : c.construction?.stock[face];
  const origin = side(face) ? 0 : c.shell.left;
  // The header and sill cap both stiles. The gap is on each edge of the
  // actual opening, independently of the hardware cover and its inset.
  const u = p.openingWidth / 2 + gap,
    v = p.openingHeight / 2 + gap;
  function piece(
    suffix: string,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    length: number,
  ) {
    const issues: string[] = [];
    if (!stock) issues.push('Measure ' + names[face] + ' stock to place the frame.');
    if (!g) issues.push('Complete the opening panel geometry.');
    const loop: Point[] = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    const local: Point[] = loop.map(([a, b]) => [cx + a - (origin ?? 0), cy + b]);
    let points: Point3[] = [];
    if (g && stock && origin !== null)
      points = side(face)
        ? extrude(c, face, local, depth)
        : [stock, stock + depth].flatMap((d) => loop.map(([a, b]) => g.point(a, b, inset - d)));
    const row = member(
      wood,
      code + '-' + suffix,
      label + ' · ' + name,
      length,
      points,
      g?.tilt ?? 0,
      issues,
    );
    row.panel = face;
    if (side(face)) row.side = face;
    if (origin !== null)
      row.mark = { x: cx + x - origin, y: cy + y, w, h, shape: 'hardware', depth: null };
    return row;
  }
  const span = 2 * (u + width);
  return [
    piece('H', 'Header', -u - width, v, span, width, span),
    piece('S', 'Sill', -u - width, -v - width, span, width, span),
    piece('L', side(face) ? 'Rear stile' : 'Left stile', -u - width, -v, width, 2 * v, 2 * v),
    piece('R', side(face) ? 'Front stile' : 'Right stile', u, -v, width, 2 * v, 2 * v),
  ];
}

export function woodMembers(c: Cabinet): StructuralMember[] {
  return (c.woodworking ?? []).flatMap((wood, i) => {
    const code = woodCode(i);
    if (wood.kind === 'frame') return surround(c, wood, code);
    const { side: face, y, z, endY, endZ, width, depth, label } = wood;
    const dy = endY - y,
      dz = endZ - z,
      length = Math.hypot(dy, dz);
    if (!length)
      return [member(wood, code, label, null, [], 0, ['Separate the two centerline ends.'])];
    const a = (-dz * width) / (2 * length),
      b = (dy * width) / (2 * length);
    const loop: Point[] = [
      [y - a, z - b],
      [endY - a, endZ - b],
      [endY + a, endZ + b],
      [y + a, z + b],
    ];
    const points = extrude(c, face, loop, depth);
    return [
      {
        ...member(wood, code, label, length, points, (Math.atan2(dz, dy) * 180) / Math.PI, []),
        side: face,
        panel: face,
        mark: footprint(loop),
      },
    ];
  });
}

// Compare on every edge normal, including the axes of both tilted pieces.
// Round pilots retain the conservative rectangular envelope used by the panel.
export function footprintContact(a: Point[], b: Point[], allowBearing: boolean) {
  for (const loop of [a, b])
    for (const [i, [x, y]] of loop.entries()) {
      const prev = loop.at(i - 1);
      if (!prev) continue;
      const dy = y - prev[1],
        dx = x - prev[0],
        len = Math.hypot(dx, dy);
      if (!len) continue;
      const project = ([u, v]: Point) => (u * dy - v * dx) / len;
      const left = a.map(project),
        right = b.map(project);
      const gap = Math.max(
        Math.min(...left) - Math.max(...right),
        Math.min(...right) - Math.max(...left),
      );
      if (allowBearing ? gap >= -tolerance : gap > tolerance) return false;
    }
  return true;
}

interface Obstacle {
  points: Point3[];
  tilt: number;
  name: string;
}

// Stock follows the shell perimeter. Its left-hand normal points into the
// cabinet. Take only the measured primary front interval on returned shells.
function obstructions(c: Cabinet) {
  const rows: Obstacle[] = [];
  const { profile, inside } = inspectShell(c.shell);
  const { left } = c.shell;
  if (left !== null && inside !== null && profile.length && c.construction) {
    for (const [i, s] of shellSchedule(c).slice(2).entries()) {
      const a = profile[i],
        b = profile[(i + 1) % profile.length];
      if (!a || !b || !s.thickness || !s.span) continue;
      const dy = b.y - a.y,
        dz = b.z - a.z,
        k = s.thickness / s.span;
      const points = [a, b].flatMap((p) =>
        [left, left + inside].flatMap((x) => [
          { x, ...p },
          { x, y: p.y - k * dz, z: p.z + k * dy },
        ]),
      );
      rows.push({
        points,
        tilt: (Math.atan2(dz, dy) * 180) / Math.PI,
        name: 'overlap with ' + s.key + ' stock',
      });
    }
  }
  if (c.equipment)
    for (const part of geometry(c.equipment).parts.filter(physical))
      rows.push({ ...part, name: 'equipment overlap with ' + part.label });
  for (const a of c.accessories ?? []) {
    if (virtualPart(a.kind) || a.face === 'floor') continue;
    const g = accessoryGeometry(c, a);
    if (!g) continue;
    const add = (points: Point3[], role: string) => {
      if (points.length)
        rows.push({ points, tilt: g.tilt, name: 'overlap with ' + a.label + ' · ' + role });
    };
    add(g.inside, 'inside');
    add(g.outside, 'outside');
    for (const space of g.spaces) if (space.role !== 'border') add(space.points, space.role);
  }
  for (const {
    label,
    box: { min, max },
  } of framingClearances(c)) {
    const points = [min.x, max.x].flatMap((x) =>
      [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => ({ x, y, z }))),
    );
    rows.push({ points, tilt: 0, name: 'clearance envelope at ' + label });
  }
  return rows;
}

export function checkMembers(c: Cabinet, members: StructuralMember[]) {
  const { inside, profile, height } = inspectShell(c.shell),
    obstacles = obstructions(c),
    stock = c.construction?.stock;
  for (const [i, s] of members.entries()) {
    const { issues, points } = s;
    if (inside === null) issues.push('Measure the outside width and both side thicknesses.');
    if (!profile.length) issues.push('Complete the side profile.');
    if (inside !== null && s.width !== null && s.width > inside + tolerance)
      issues.push('Projection extends past the opposite side.');
    // Preserve the axis checks when an unfinished shell has no complete
    // perimeter for the panel prisms. Never infer dimensions of missing stock.
    if ((inside === null || !profile.length) && stock && (!s.wood || points.length)) {
      if (stock.back && s.y < stock.back - tolerance) issues.push('Check overlap with back stock.');
      if (stock.base && s.z < stock.base - tolerance) issues.push('Check overlap with base stock.');
      if (stock.top && height !== null && s.z + s.height > height - stock.top + tolerance)
        issues.push('Check overlap with top stock.');
    }
    if (!points.length) continue;
    if (
      (s.panel === 'front' || s.panel === 'back' || (s.cleat && !s.side)) &&
      profile.length &&
      !profileContains(profile, section(points))
    )
      issues.push(
        (s.kind === 'cleat' ? 'Cleat' : 'Frame') + ' projection extends outside the shell.',
      );
    // Include opposite sides and supports on other faces. Bearing is allowed.
    // Same-panel contacts already have more precise labels from inspectPanel.
    for (const other of members.slice(0, i)) {
      if (
        !other.points.length ||
        other.panel === s.panel ||
        (other.kind === 'rail' && s.side) ||
        (s.kind === 'rail' && other.side)
      )
        continue;
      if (separation(s, other) < -tolerance) {
        issues.push('Check overlap with ' + other.code + '.');
        other.issues.push('Check overlap with ' + s.code + '.');
      }
    }
    for (const obstacle of obstacles)
      if (separation(s, obstacle) < -tolerance) issues.push('Check ' + obstacle.name + '.');
  }
}

export function memberDetail(s: StructuralMember, unit: Unit) {
  const { wood, side: wall, attachment, width, depth, height, points, y, z } = s;
  const m = measurements(unit).length;
  const join = (values: (number | null)[]) => values.map(m).join(' / ');
  const method = attachmentText(attachment);
  if (s.cleat && !wall) {
    const op = s.cleat;
    return (
      names[op.panel] +
      ' cleat · Length × face × projection ' +
      [op.length, op.width, op.depth].map(m).join(' × ') +
      ' · Panel corner ' +
      join([op.x, op.y]) +
      ' · ' +
      (op.direction === 'along' ? 'Vertical' : 'Horizontal') +
      ' · ' +
      method
    );
  }
  if (!wood)
    return (
      (s.kind === 'rail' ? 'Cross rail' : 'Side cleat · ' + (wall === 'left' ? 'Left' : 'Right')) +
      ' · X × Y × Z ' +
      [width, depth, height].map(m).join(' × ') +
      ' · lower rear left ' +
      join([points[0]?.x ?? null, y, z]) +
      ' · ' +
      method
    );
  const face = s.panel ? names[s.panel] : 'Unresolved';
  const stock =
    ' · Length × face × projection ' + [s.length, wood.width, wood.depth].map(m).join(' × ');
  if (wood.kind === 'frame')
    return (
      face +
      ' frame' +
      stock +
      ' · Gap ' +
      m(wood.gap) +
      (s.mark ? ' · Panel corner ' + join([s.mark.x, s.mark.y]) : '') +
      ' · ' +
      method
    );
  return (
    face +
    (wood.kind === 'brace' ? ' brace' : ' block') +
    stock +
    ' · Rear / bottom centers ' +
    join([wood.y, wood.z]) +
    ' → ' +
    join([wood.endY, wood.endZ]) +
    ' · ' +
    method
  );
}
