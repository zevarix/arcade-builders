import { el } from './dom.mjs';
import { prism } from './mount-view.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { installationGeometry } from './series-geometry.mjs';

export type Project = (p: Point3) => Point3;
export function outline(points: Point3[], fill: string, stroke: string, weight: number) {
  return el('polygon', {
    points: points.map((p) => p.x + ',' + p.y).join(' '),
    fill,
    stroke,
    'stroke-width': weight,
    'stroke-linejoin': 'round',
  });
}

export function showInstallation(
  c: Cabinet,
  geo: ReturnType<typeof installationGeometry>,
  project: Project,
  scale: number,
  front: boolean,
  details: boolean,
) {
  const layer = el('g', {
    'pointer-events': 'none',
    'data-installation': c.installation?.kind ?? '',
  });
  const accent = c.surfaces?.faces.marquee.color ?? '#e28847';
  const stroke = scale === 1 ? 0.14 : 1.2;
  if (front === (c.installation?.kind === 'driver')) {
    const parts = geo.parts.map((part, i) => {
      const fill = c.surfaces?.faces.left.color ?? '#455563';
      const points = part.points.map(project);
      const { group, depth } = prism(points, part.name, 'installation', 'base-' + i);
      // The generic mount prism uses UI colors. Installed furniture takes
      // the cabinet finishes in both themes, including the sides.
      group.style.stroke = accent;
      group.style.strokeWidth = String(stroke);
      group.style.fill = fill;
      const lid = group.querySelector('[data-face="1"]');
      if (lid) lid.setAttribute('fill', accent);
      group
        .querySelector('[data-face="4"]')
        ?.setAttribute('fill', c.surfaces?.faces.front.color ?? '#202635');
      return { group, depth };
    });
    for (const p of parts.sort((a, b) => a.depth - b.depth)) layer.append(p.group);
  }
  if (!front) {
    for (const p of geo.marks) {
      if (c.installation?.kind !== 'wall') continue;
      const a = project(p),
        b = project({ ...p, y: -c.installation.standoff });
      layer.append(
        el('line', {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: accent,
          'stroke-width': stroke * 3,
        }),
      );
    }
  }
  if (front && details) {
    for (const [index, p] of geo.marks.entries()) {
      const at = project(p);
      const plug = c.installation?.kind === 'pedestal' && index === 2;
      const ring = el('circle', {
        cx: at.x,
        cy: at.y,
        r: scale === 1 ? 0.45 : 4.5,
        fill: plug ? '#f7af44' : '#e7faf7',
        stroke: '#223446',
        'stroke-width': stroke,
        'data-alignment': index,
      });
      ring.append(
        el(
          'title',
          {},
          plug
            ? 'Connector center'
            : c.installation?.kind === 'wall'
              ? 'Mount center'
              : 'Locating pin',
        ),
      );
      layer.append(ring);
    }
    for (const a of geo.art) {
      const p = outline(
        a.points.map(project),
        'none',
        a.name === 'Hand path' ? '#f7af44' : '#29cbb7',
        stroke * 1.6,
      );
      p.setAttribute('stroke-dasharray', '5 3');
      p.setAttribute('data-clearance', a.name);
      p.append(el('title', {}, a.name));
      layer.append(p);
    }
  }
  return layer;
}
