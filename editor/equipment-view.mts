import { el } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetEquipment } from './display-stand-geometry.mjs';
import { drawExternalEquipment } from './display-stand-view.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { Part, Role } from './equipment-geometry.mjs';
import { positioned } from './enclosure-service.mjs';

export interface EquipmentView {
  hidden: Set<string>;
  boardAlerts: Set<string>;
  spaces: boolean;
  inside: boolean;
  move: 'cover' | 'marquee' | null;
  travel: number;
}
const faces = [
  [0, 1, 2, 3],
  [4, 7, 6, 5],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0],
];
const colors: Record<Role, string> = {
  body: '#252e42',
  image: 'url(#eq-glass)',
  cover: '#111723',
  bay: 'none',
  printed: 'url(#eq-print)',
  screen: '#0f789a',
  module: '#657895',
  space: 'var(--amber)',
  bracket: '#69727e',
  stand: '#4c596b',
};
function gradient(id: string, colors: string[]) {
  const g = el('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 1 });
  for (const [i, color] of colors.entries())
    g.append(el('stop', { offset: i / (colors.length - 1), 'stop-color': color }));
  return g;
}
function shape(part: Part, points: Point3[], alert: boolean) {
  const { role, label, owner } = part;
  const group = el('g', {
    'data-gear': owner,
    'data-role': role,
    role: 'group',
    'aria-label': label,
    'pointer-events': 'visiblePainted',
    style: 'cursor:pointer',
  });
  if (part.board) group.dataset['board'] = part.board;
  if (alert) {
    group.dataset['boardAlert'] = 'true';
    group.setAttribute('aria-label', label + ' · check board conflicts');
  }
  group.append(el('title', {}, alert ? label + ' · check board conflicts' : label));
  const polygons = (role === 'image' ? [faces[0] ?? []] : faces).map((indices, index) => {
    const ps = indices.flatMap((i) => points[i] ?? []);
    const face = el('polygon', {
      points: ps.map((p) => p.x + ',' + p.y).join(' '),
      fill:
        part.board && role === 'module'
          ? index === 2
            ? '#278576'
            : '#12584e'
          : index === 0 || role === 'space' || role === 'bay'
            ? colors[role]
            : index === 2
              ? '#47556a'
              : '#30384c',
      stroke: alert
        ? '#cf3841'
        : role === 'space'
          ? 'var(--amber)'
          : role === 'bay'
            ? 'var(--detail)'
            : role === 'image'
              ? '#60c9ee'
              : '#10192a',
      'stroke-width': alert ? 2 : role === 'image' ? 1.2 : 0.85,
      'stroke-linejoin': 'round',
      ...(part.minimum ? { 'stroke-dasharray': '3 2', 'fill-opacity': 0.35 } : {}),
    });
    return { face, depth: ps.reduce((n, p) => n + p.z, 0) / 4 };
  });
  for (const row of polygons.sort((a, b) => a.depth - b.depth)) group.append(row.face);
  return group;
}
export function equipmentView(c: Cabinet | undefined, view: EquipmentView) {
  if (!c?.equipment) return;
  const { allParts, datum, stand } = cabinetEquipment(c);
  const visible = allParts.filter(
    (p) => !view.hidden.has(p.owner) && (!['space', 'bay'].includes(p.role) || view.spaces),
  );
  const externalDisplay = !!c.equipment.display?.external;
  const isExternal = (p: Part) =>
    p.owner === 'stand' || (externalDisplay && (p.owner === 'display' || p.owner === 'cover'));
  const external = visible.filter(isExternal);
  const interior = visible.filter((p) => !isExternal(p));
  const box = [
    ...visible.flatMap(({ points, travel, owner }) =>
      travel && view.move === owner
        ? [...points, ...points.map((v) => positioned(v, travel, 1))]
        : points,
    ),
    ...(stand.active && !view.hidden.has('stand') ? stand.route : []),
  ];
  const replace = (owner: string) =>
    visible.some((p) => p.owner === owner && p.role !== 'space' && p.role !== 'bay');
  const display = replace('display'),
    marquee = replace('marquee');
  let defsAdded = false;
  function attachDefs(g: SVGGElement) {
    if (defsAdded) return;
    defsAdded = true;
    const defs = el('defs');
    defs.append(
      gradient('eq-glass', ['#092035', '#285b79', '#193c5a', '#0c192f', '#091426']),
      gradient('eq-print', ['#116489', '#5ae6f4', '#6a83d2', '#cf467b']),
    );
    g.append(defs);
  }
  function draw(project: (p: Point3) => Point3): SVGGElement | null {
    const showDatum = !!datum && !externalDisplay && view.spaces && !view.hidden.has('display');
    if (externalDisplay && !interior.length && !showDatum) return null;
    const g = el('g', { 'data-equipment': 'true' });
    attachDefs(g);
    const rows = interior.map((p) => {
      const path = p.travel;
      const points = p.points.map((v) =>
        project(path && view.move === p.owner ? positioned(v, path, view.travel) : v),
      );
      const depth = points.reduce((n, v) => n + v.z, 0) / points.length;
      // Draw the active rectangle with the housing, only on its front.
      const drawn = shape(p, points, view.boardAlerts.has(p.owner));
      return { p, depth, drawn };
    });
    const rails = rows.filter((r) => r.p.role === 'cover');
    if (rails.length) {
      const depth = rails.reduce((sum, r) => sum + r.depth, 0) / rails.length;
      for (const rail of rails) rail.depth = depth;
    }
    const glass = rows.find((r) => r.p.role === 'image');
    const housing = rows.find((r) => r.p.role === 'body');
    const back = housing?.p.points[4];
    if (housing && back && glass && glass.depth > housing.depth + 1e-7 && !view.inside) {
      // At an oblique angle a small computer can sort ahead of the display
      // by center depth alone. Test its corners against the tilted back plane.
      const tilt = (housing.p.tilt * Math.PI) / 180;
      for (const row of rows) {
        if (
          row.p.role === 'module' &&
          row.p.points.every(
            (p) => (p.y - back.y) * Math.cos(tilt) + (p.z - back.z) * Math.sin(tilt) <= 1e-7,
          )
        )
          row.depth = Math.min(row.depth, housing.depth - 1e-7);
      }
    }
    for (const r of rows.sort((a, b) => a.depth - b.depth)) {
      if (r.p.role === 'image') continue;
      g.append(r.drawn);
      if (r.p.role === 'body' && glass && glass.depth > r.depth + 1e-7) g.append(glass.drawn);
    }
    if (showDatum && datum) {
      const { x, y } = project(datum);
      g.append(
        el('circle', {
          cx: x,
          cy: y,
          r: 5,
          fill: 'var(--ground)',
          stroke: 'var(--amber)',
          'stroke-width': 2,
          'data-mount-datum': true,
        }),
      );
    }
    return g;
  }
  function drawExternal(project: (p: Point3) => Point3, after?: boolean) {
    return drawExternalEquipment({
      parts: external,
      stand,
      datum: externalDisplay ? datum : null,
      shellHeight: c?.shell.height ?? 0,
      view,
      project,
      after,
      shapePart: (p, pts) => shape(p, pts, view.boardAlerts.has(p.owner)),
      attachDefs,
    });
  }
  return { box, draw, drawExternal, display, marquee };
}
export type EquipmentDrawing = ReturnType<typeof equipmentView>;
