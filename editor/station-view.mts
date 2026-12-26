import { el } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { boxCorners } from './review-geometry.mjs';
import { stationScene, stationSolids } from './station-geometry.mjs';

const coords = (points: Point3[]) => points.map((p) => p.x + ',' + p.y).join(' ');
const edge = (a: Point3, b: Point3, color: string, weight = 1) =>
  el('line', {
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
    stroke: color,
    'stroke-width': weight,
    'stroke-linecap': 'round',
  });
const outline = [0, 1, 5, 4, 7, 6, 2, 3, 0, 4, 5, 6, 7, 3, 2, 1];

export function stationView(c: Cabinet, selected: string, active: boolean) {
  const scene = stationScene(c);
  const box = stationSolids(c).flatMap((s) => s.points);
  if (scene && active) {
    if (scene.screen) box.push(scene.screen);
    for (const { areas, eye, shoulder, p } of scene.people) {
      if (eye) box.push(eye);
      if (shoulder) {
        const half = (p[p.posture].span ?? 0) / 2;
        box.push({ ...shoulder, x: shoulder.x - half }, { ...shoulder, x: shoulder.x + half });
      }
      for (const area of areas) box.push(...boxCorners(area.box));
    }
  }
  function draw(project: (p: Point3) => Point3, scale: number) {
    const g = el('g', { class: 'station-scene', 'pointer-events': 'none' });
    if (!scene || !c.players) return g;
    const plate = el('g', { 'data-station-deck': c.players.mode });
    const top = scene.top.map(project),
      bottom = scene.bottom.map(project);
    for (const [i, p] of bottom.entries()) {
      const j = (i + 1) % bottom.length;
      const q = bottom[j],
        a = top[i],
        b = top[j];
      if (a && b && q)
        plate.append(
          el('polygon', {
            points: coords([p, q, b, a]),
            fill: 'var(--ink-2)',
            'fill-opacity': 0.45,
            stroke: 'var(--ink-2)',
          }),
        );
    }
    plate.append(
      el('polygon', {
        points: coords(top),
        stroke: 'var(--detail)',
        fill: 'var(--panel)',
        'fill-opacity': 0.88,
        'stroke-width': 1.5,
      }),
    );
    g.append(plate);
    for (const { p, at } of scene.anchors) {
      const group = el('g', { 'data-player': p.id, 'data-chosen': selected === p.id && active });
      group.append(el('title', {}, p.label));
      const stripe = [at(-3.8, -1.8), at(3.8, -1.8), at(3.25, -1.32), at(-3.8, -1.32)].map(project);
      group.append(el('polygon', { points: coords(stripe), fill: p.color }));
      const a = project(at(-3.8, -1.8)),
        b = project(at(-2.8, -1.8)),
        d = project(at(-3.8, -0.8));
      const determinant = (b.x - a.x) * (d.y - a.y) - (d.x - a.x) * (b.y - a.y);
      if (p.artwork && Math.abs(determinant) > 0.001) {
        const text = el(
          'text',
          {
            'data-badge': p.id,
            transform: `matrix(${b.x - a.x} ${b.y - a.y} ${d.x - a.x} ${d.y - a.y} ${a.x} ${a.y})`,
            x: 0,
            y: -0.22,
          },
          p.artwork,
        );
        text.style.fill = p.color;
        text.style.fontSize = Math.min(0.84, 8 / Math.max(p.artwork.length, 1)) + 'px';
        group.append(text);
      }
      if (selected === p.id && active)
        group.append(edge(project(at(0, 0)), project(at(0, 1.25)), p.color, 2));
      g.append(group);
    }
    const controls = scene.controls
      .map((v) => ({ ...v, z: project(v.at(0, 0)).z }))
      .sort((a, b) => a.z - b.z);
    for (const { at, control: q, p } of controls) {
      const layer = el('g', { 'data-player-control': q.id, 'data-control-kind': q.kind });
      layer.append(
        el('title', {}, p.label + ' · ' + q.label + ' · ' + (q.assignment || 'Unassigned')),
      );
      const diameter = q.diameter;
      if (!diameter) {
        const center = project(at(0, 0));
        layer.append(
          el('circle', {
            cx: center.x,
            cy: center.y,
            r: 3,
            fill: 'none',
            stroke: p.color,
            'stroke-dasharray': '2 1',
          }),
        );
      } else {
        const ring = (h: number) =>
          el('polygon', {
            points: coords(
              Array.from({ length: 24 }, (_, i) =>
                project(
                  at(
                    (diameter / 2) * Math.cos((i * Math.PI) / 12),
                    (diameter / 2) * Math.sin((i * Math.PI) / 12),
                    h,
                  ),
                ),
              ),
            ),
            fill: q.color,
            stroke: 'var(--ink)',
            'stroke-width': 0.7,
          });
        const base = project(at(0, 0));
        if (active && p.id === selected && q.depth) {
          const stem = edge(base, project(at(0, 0, -q.depth)), p.color);
          stem.setAttribute('stroke-dasharray', '3 2');
          layer.append(stem);
        }
        layer.append(ring(0));
        if (q.height) {
          if (q.kind === 'stick' || q.kind === 'trackball') {
            const radius = Math.min(
              diameter / 2,
              q.height / (q.kind === 'stick' ? 2 : 1),
              q.kind === 'stick' ? 0.62 : diameter / 2,
            );
            const center = project(at(0, 0, q.height - radius));
            const r = Math.max(0.7, radius * scale);
            layer.append(
              edge(base, center, 'var(--ink-2)', Math.max(1, 0.3 * scale)),
              el('circle', {
                cx: center.x,
                cy: center.y,
                r,
                fill: q.color,
                stroke: 'var(--ink)',
                'stroke-width': 0.8,
              }),
              el('circle', {
                cx: center.x - r * 0.3,
                cy: center.y - r * 0.35,
                r: r * 0.23,
                fill: '#ffffff',
                'fill-opacity': 0.5,
              }),
            );
          } else {
            layer.append(
              edge(
                base,
                project(at(0, 0, q.height)),
                q.color,
                Math.max(1, diameter * scale * 0.85),
              ),
              ring(q.height),
            );
          }
        }
      }
      g.append(layer);
    }
    if (active)
      for (const { areas, eye, shoulder, p } of scene.people) {
        const selectedHere = selected === p.id;
        const group = el('g', { 'data-player-space': p.id, opacity: selectedHere ? 1 : 0.6 });
        for (const area of areas) {
          const corners = boxCorners(area.box).map(project);
          const path = el('polyline', {
            points: coords(outline.flatMap((j) => corners[j] ?? [])),
            'data-player-zone': area.name,
            stroke: p.color,
            fill: 'none',
            'stroke-dasharray': '4 3',
          });
          path.append(el('title', {}, p.label + ' · ' + area.name));
          group.append(path);
        }
        if (eye && scene.screen) {
          const ray = edge(project(eye), project(scene.screen), p.color, 1.5);
          ray.setAttribute('data-player-sightline', p.id);
          group.append(ray);
        }
        if (eye) {
          const e = project(eye);
          group.append(
            el('circle', { cx: e.x, cy: e.y, r: 4, fill: p.color, stroke: 'var(--ground)' }),
          );
        }
        if (shoulder) {
          const half = (p[p.posture].span ?? 0) / 2;
          const s = project(shoulder);
          if (half)
            group.append(
              edge(
                project({ ...shoulder, x: shoulder.x - half }),
                project({ ...shoulder, x: shoulder.x + half }),
                p.color,
                3,
              ),
            );
          if (selectedHere) {
            for (const ctrl of controls)
              if (ctrl.p === p && ctrl.control.height !== null) {
                const link = edge(s, project(ctrl.at(0, 0, ctrl.control.height)), p.color, 0.8);
                link.setAttribute('stroke-dasharray', '3 3');
                group.append(link);
              }
            group.append(
              el(
                'text',
                { x: s.x, y: s.y + 15, 'text-anchor': 'middle', class: 'caption' },
                p.label,
              ),
            );
          }
        }
        g.append(group);
      }
    return g;
  }
  return { box, draw };
}
