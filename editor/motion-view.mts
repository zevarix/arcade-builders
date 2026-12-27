import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { boxCorners } from './review-geometry.mjs';
import { motionLayout } from './motion-path.mjs';
import { motionKinds } from './motion-model.mjs';
import { el } from './dom.mjs';

const faces = [
  [0, 1, 2, 3],
  [4, 7, 6, 5],
  [0, 4, 5, 1],
  [2, 6, 7, 3],
  [0, 3, 7, 4],
  [1, 5, 6, 2],
];
const path = (points: Point3[]) => points.map((p) => p.x + ',' + p.y).join(' ');
const average = (points: Point3[]) => points.reduce((sum, p) => sum + p.z, 0) / points.length;
function lines(root: SVGGElement, points: Point3[], type: string) {
  const g = el('g', { class: 'motion-' + type });
  for (const [i, index] of [0, 1, 2, 3].entries()) {
    const a = points[index],
      b = points[index + 4],
      c = points[(i + 1) % 4],
      d = points[((i + 1) % 4) + 4];
    if (a && b && c && d) g.append(el('polyline', { points: path([c, a, b, d]) }));
  }
  root.append(g);
}
function solid(points: Point3[], role: string) {
  const group = el('g', { 'data-motion-solid': role });
  if (role !== 'mechanism') {
    group.dataset['gear'] = 'display';
    group.dataset['role'] = role;
    group.setAttribute(
      'aria-label',
      role === 'frame' ? 'Display housing' : role === 'connector' ? 'Connector' : 'Bracket',
    );
    group.setAttribute('role', 'group');
  }
  const rows = faces.map((ix, i) => {
    const ps = ix.flatMap((j) => points[j] ?? []);
    const color =
      role === 'mechanism'
        ? '#596b83'
        : role === 'connector'
          ? '#cb8440'
          : i === 0
            ? '#10172b'
            : i === 1
              ? '#32415b'
              : '#536582';
    return {
      depth: average(ps),
      polygon: el('polygon', {
        points: path(ps),
        fill: color,
        stroke: '#10172b',
        'stroke-width': 0.85,
      }),
    };
  });
  for (const r of rows.sort((a, b) => a.depth - b.depth)) group.append(r.polygon);
  return { group, depth: average(points) };
}
function glass(root: SVGGElement, points: Point3[]) {
  const [a, b, , d] = points;
  if (!a || !b || !d) return;
  const g = el('g', {
    'data-motion-image': true,
    'data-gear': 'display',
    'data-role': 'image',
    role: 'group',
    'aria-label': 'Active image',
  });
  g.append(
    el('polygon', {
      points: path(points),
      fill: 'url(#motion-glass)',
      stroke: '#71cdff',
      'stroke-width': 1.1,
    }),
  );
  const xy = (u: number, v: number) => ({
    x: a.x + u * (b.x - a.x) + v * (d.x - a.x),
    y: a.y + u * (b.y - a.y) + v * (d.y - a.y),
    z: 0,
  });
  for (const k of [1 / 3, 2 / 3]) {
    for (const ps of [
      [xy(k, 0), xy(k, 1)],
      [xy(0, k), xy(1, k)],
    ]) {
      g.append(
        el('polyline', {
          points: path(ps),
          stroke: '#a4d4ef',
          'stroke-opacity': 0.35,
          'stroke-width': 0.65,
        }),
      );
    }
  }
  g.append(
    el('polygon', {
      points: path([xy(0, 0), xy(0.58, 0), xy(0.12, 1), xy(0, 1)]),
      fill: '#bbecff',
      'fill-opacity': 0.08,
    }),
  );
  root.append(g);
}
export function motionView(c: Cabinet, t: number, active: boolean) {
  const scene = motionLayout(c),
    m = c.motion;
  const box = scene
    ? [
        ...boxCorners(scene.swept),
        ...scene.drive,
        ...(active ? [...scene.service, scene.pivot] : []),
      ]
    : [];
  function draw(project: (p: Point3) => Point3, scale: number) {
    const root = el('g', { class: 'screen-travel', 'pointer-events': 'none' });
    if (!scene || !m) return root;
    const fraction = active ? Math.max(0, Math.min(1, t)) : 1;
    root.setAttribute('data-motion', m.kind);
    root.setAttribute('data-motion-position', String(Math.round(fraction * 100)));
    root.setAttribute('role', 'group');
    root.setAttribute(
      'aria-label',
      motionKinds[m.kind] + ' · ' + Math.round(fraction * 100) + '% toward play',
    );
    const defs = el('defs'),
      grad = el('linearGradient', { id: 'motion-glass', x1: 0, y1: 0, x2: 1, y2: 1 });
    for (const [i, color] of ['#0a2037', '#1e5e87', '#17496b', '#082039'].entries())
      grad.append(el('stop', { offset: i / 3, 'stop-color': color }));
    defs.append(grad);
    root.append(defs);
    if (active) {
      const sweep = el('g', { 'data-motion-sweep': true });
      lines(sweep, boxCorners(scene.swept).map(project), 'limits');
      for (const k of [0, 1])
        lines(
          sweep,
          scene.panel.map((p) => project(scene.at(p, k))),
          'ghost',
        );
      for (const p of scene.panel.slice(0, 4)) {
        const steps = m.kind === 'lift' ? 1 : 48;
        const samples = Array.from({ length: steps + 1 }, (_, i) =>
          project(scene.at(p, i / steps)),
        );
        sweep.append(el('polyline', { points: path(samples), class: 'motion-curve' }));
      }
      if (scene.service.length) lines(sweep, scene.service.map(project), 'access');
      root.append(sweep);
    }
    const pose = (p: Point3) => project(scene.at(p, fraction));
    const housing = solid(scene.panel.map(pose), 'frame');
    const image = scene.image.map(pose);
    if (image.length && average(image) > housing.depth + 1e-7) glass(housing.group, image);
    const rows = [housing];
    if (scene.drive.length) rows.push(solid(scene.drive.map(project), 'mechanism'));
    if (scene.plug.length) rows.push(solid(scene.plug.map(pose), 'connector'));
    if (scene.bracket.length) rows.push(solid(scene.bracket.map(pose), 'bracket'));
    for (const row of rows.sort((a, b) => a.depth - b.depth)) root.append(row.group);
    if (active) {
      const p = project(scene.pivot);
      root.append(
        el('circle', {
          cx: p.x,
          cy: p.y,
          r: Math.min(5, Math.max(3, scale / 3)),
          fill: 'var(--ground)',
          stroke: 'var(--amber)',
          'stroke-width': 2,
          'data-motion-axis': true,
        }),
      );
    }
    return root;
  }
  return { box, draw };
}
