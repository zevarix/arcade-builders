import { el } from './dom.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { OutlineSolid } from './outline-solids.mjs';

type Project = (point: Point3) => Point3;
const path = (ps: Point3[]) => ps.map((p) => p.x + ',' + p.y).join(' ');
const winding = (a: Point3, b: Point3, c: Point3) =>
  (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);

export function fromAbove(solid: OutlineSolid, project: Project) {
  const { origin, right, down } = solid.face;
  return winding(project(origin), project(right), project(down)) >= -1e-8;
}

// Camera depth orders individual returns on concave perimeters. The sides
// share their fill and seam stroke so curves don't turn into a picket fence.
export function drawOutlineSolid(
  key: 'top' | 'box',
  solid: OutlineSolid,
  project: Project,
  color: string | null | undefined,
  lid?: SVGGElement,
) {
  const g = el('g', { 'data-cab-outline': key, 'data-cab-face': 'deck' });
  g.append(el('title', {}, key === 'box' ? 'Controller box' : 'Controller top'));
  const bottom = solid.bottom.map(project),
    top = solid.top.map(project);
  const sides = bottom.flatMap((a, i) => {
    const j = (i + 1) % bottom.length;
    const b = bottom[j],
      c = top[j],
      d = top[i];
    if (!b || !c || !d || winding(a, b, c) <= 1e-8) return [];
    const brightness = Math.round(
      14 + (18 * Math.abs(a.z - b.z)) / Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
    );
    const paint =
      'color-mix(in srgb, var(--detail) ' + brightness + '%, ' + (color ?? 'var(--panel)') + ')';
    return [
      {
        depth: a.z + b.z,
        face: el('polygon', {
          points: path([a, b, c, d]),
          fill: paint,
          stroke: paint,
          'stroke-width': 0.7,
          'stroke-linejoin': 'round',
        }),
      },
    ];
  });
  for (const { face } of sides.sort((a, b) => a.depth - b.depth)) g.append(face);
  const above = fromAbove(solid, project);
  if (above && lid) g.append(lid);
  else {
    const face = el('polygon', { points: path(above ? top : bottom), class: 'sheet' });
    if (color) face.style.fill = color;
    g.append(face);
  }
  return g;
}
