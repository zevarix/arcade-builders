import {
  normalizeDesign,
  inspectDesign,
  machiningProjection,
  undersideProjection,
  plateProjection,
  panelPocketProjection,
  outlineDistance,
  at,
} from '../model.mjs';
import type { Component, Design, PanelPocket, Point } from '../model.mjs';

export const TRANSFORM_OPERATIONS = [
  ['rotate90', 'Rotate 90° clockwise'],
  ['rotate180', 'Rotate 180°'],
  ['rotate270', 'Rotate 90° counterclockwise'],
  ['mirrorX', 'Mirror left / right'],
  ['mirrorY', 'Mirror top / bottom'],
  ['alignX', 'Align centers on X (vertical line)'],
  ['alignY', 'Align centers on Y (horizontal line)'],
  ['distributeX', 'Distribute centers horizontally'],
  ['distributeY', 'Distribute centers vertically'],
] as const;
export type TransformOperation = (typeof TRANSFORM_OPERATIONS)[number][0];
interface Unit {
  members: Component[];
  center: Point;
  groupId?: string;
}
function midpoint(parts: Component[]): Point {
  const xs = parts.map((p) => p.x),
    ys = parts.map((p) => p.y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}
function selectionUnits(design: Design, ids: readonly string[]): Unit[] {
  const selected = new Set(ids);
  const parts = design.parts.filter((p) => selected.has(p.id));
  if (!ids.length || selected.size !== ids.length || parts.length !== ids.length)
    throw Error('Invalid selection.');
  const units: Unit[] = [];
  const grouped = new Set<string>();
  for (const group of design.groups) {
    if (!group.members.some((id) => selected.has(id))) continue;
    if (!group.members.every((id) => selected.has(id)))
      throw Error('Select the whole named group before transforming.');
    const members = parts.filter((p) => group.members.includes(p.id));
    units.push({ groupId: group.id, members, center: midpoint(members) });
    for (const id of group.members) grouped.add(id);
  }
  for (const p of parts) if (!grouped.has(p.id)) units.push({ members: [p], center: [p.x, p.y] });
  // An independent pocket cannot be assumed to belong to the selected controls.
  // Preserve its geometry and refuse to detach any opening it already covers.
  for (const pocket of design.pockets ?? []) {
    if (
      !units.some((u) => u.groupId === pocket.groupId && u.groupId !== undefined) &&
      parts.some((p) => outlineDistance(pocket, [p.x, p.y]) <= (p.hole ?? p.diameter) / 2 + 1e-7)
    )
      throw Error(
        'Selection intersects an unowned pocket or a pocket owned by another group. Assign or review pocket ownership first.',
      );
  }
  return units;
}
function rotateOffset(op: TransformOperation, x: number, y: number): Point {
  switch (op) {
    case 'rotate90':
      return [0 - y, x];
    case 'rotate180':
      return [0 - x, 0 - y];
    case 'rotate270':
      return [y, 0 - x];
    case 'mirrorX':
      return [0 - x, y];
    case 'mirrorY':
      return [x, 0 - y];
    default:
      return [x, y];
  }
}
function angle(op: TransformOperation, a: number): number {
  const n =
    op === 'mirrorX' || op === 'mirrorY'
      ? -a
      : a + (op === 'rotate90' ? 90 : op === 'rotate180' ? 180 : op === 'rotate270' ? 270 : 0);
  const remainder = n % 180;
  return remainder < 0 ? remainder + 180 : remainder === 0 ? 0 : remainder;
}
function orientedPart(
  p: Component,
  op: TransformOperation,
  point: (x: number, y: number) => Point,
): Component {
  const [x, y] = point(p.x, p.y);
  const next: Component = { ...p, x, y };
  const swapped = op === 'rotate90' || op === 'rotate270';
  if (p.underside) {
    const u = p.underside,
      [offsetX, offsetY] = rotateOffset(op, u.offsetX, u.offsetY);
    next.underside = {
      ...u,
      offsetX,
      offsetY,
      width: swapped ? u.depth : u.width,
      depth: swapped ? u.width : u.depth,
    };
  }
  if (p.recess?.offset) {
    const [x, y] = rotateOffset(op, p.recess.offset.x, p.recess.offset.y);
    next.recess = { ...p.recess, offset: { x, y } };
  }
  if (p.mounts)
    next.mounts = p.mounts.map((m) => {
      const [offsetX, offsetY] = rotateOffset(op, m.offsetX, m.offsetY);
      return {
        ...m,
        offsetX,
        offsetY,
        ...(m.slot ? { slot: { ...m.slot, angle: angle(op, m.slot.angle) } } : {}),
      };
    });
  if (p.plate) {
    const [offsetX, offsetY] = rotateOffset(op, p.plate.offsetX, p.plate.offsetY);
    next.plate = { ...p.plate, offsetX, offsetY, angle: angle(op, p.plate.angle) };
  }
  return next;
}
export function transformSelection(
  source: Design,
  ids: readonly string[],
  op: TransformOperation,
): Design {
  if (!TRANSFORM_OPERATIONS.some(([id]) => id === op)) throw Error('Unsupported transformation.');
  const units = selectionUnits(source, ids);
  const parts = new Map<string, Component>(),
    pockets = new Map<string, PanelPocket>();
  const owned = (u: Unit) =>
    source.pockets?.filter((p) => u.groupId !== undefined && p.groupId === u.groupId) ?? [];
  if (op === 'alignX' || op === 'alignY' || op === 'distributeX' || op === 'distributeY') {
    const distribute = op.startsWith('distribute'),
      axis = op.endsWith('X') ? 0 : 1;
    if (units.length < (distribute ? 3 : 2))
      throw Error(
        distribute
          ? 'Select at least three independent controls or complete groups to distribute.'
          : 'Select at least two independent controls or complete groups to align.',
      );
    const sorted = [...units].sort((a, b) => a.center[axis] - b.center[axis]);
    const min = at(sorted, 0).center[axis],
      max = at(sorted, sorted.length - 1).center[axis];
    for (const [i, u] of sorted.entries()) {
      const target = distribute ? min + ((max - min) * i) / (sorted.length - 1) : (min + max) / 2;
      const d = target - u.center[axis],
        dx = axis === 0 ? d : 0,
        dy = axis === 1 ? d : 0;
      for (const p of u.members) parts.set(p.id, { ...p, x: p.x + dx, y: p.y + dy });
      for (const p of owned(u)) pockets.set(p.id, { ...p, x: p.x + dx, y: p.y + dy });
    }
  } else {
    const [cx, cy] = midpoint(units.flatMap((u) => u.members));
    const point = (x: number, y: number): Point => {
      const [dx, dy] = rotateOffset(op, x - cx, y - cy);
      return [cx + dx, cy + dy];
    };
    const swapped = op === 'rotate90' || op === 'rotate270';
    for (const u of units) {
      for (const p of u.members) parts.set(p.id, orientedPart(p, op, point));
      for (const p of owned(u)) {
        const [x, y] = point(p.x, p.y);
        pockets.set(p.id, {
          ...p,
          x,
          y,
          width: swapped ? p.height : p.width,
          height: swapped ? p.width : p.height,
        });
      }
    }
  }
  return normalizeDesign({
    ...source,
    parts: source.parts.map((p) => parts.get(p.id) ?? p),
    ...(source.pockets ? { pockets: source.pockets.map((p) => pockets.get(p.id) ?? p) } : {}),
  });
}
export function transformBlockers(source: Design, next: Design): string[] {
  const previous = panelPocketProjection(source).coverage,
    proposed = panelPocketProjection(next).coverage;
  const warnings = [
    ...inspectDesign(next),
    ...machiningProjection(next).warnings,
    ...undersideProjection(next).warnings,
    ...plateProjection(next).warnings,
  ];
  for (const part of source.parts)
    if (previous.get(part.id)?.id !== proposed.get(part.id)?.id)
      warnings.push(
        part.label +
          ' would change its measured pocket coverage. Review pocket ownership and placement first.',
      );
  return warnings;
}
