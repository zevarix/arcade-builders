import { playingWindow, shoulderWidth } from './series-window.mjs';
import { drawStationControls } from './station-control-view.mjs';
import { el } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { boxCorners } from './review-geometry.mjs';
import { gripPoint, stationScene, stationSolids } from './station-geometry.mjs';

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

export function stationView(c: Cabinet, selected: string, active: boolean, hidden = false) {
  const scene = stationScene(c);
  const box = stationSolids(c).flatMap((s) => s.points);
  if (scene && active) {
    if (scene.screen) box.push(scene.screen);
    for (const { areas, eye, shoulder, p } of scene.people) {
      if (eye) box.push(eye);
      if (shoulder) {
        box.push(...shoulderWidth(p, shoulder));
      }
      for (const area of areas) box.push(...boxCorners(area.box));
    }
  }
  function draw(
    project: (p: Point3) => Point3,
    scale: number,
    customTop = false,
    decorate?: (top: Point3[], width: number, depth: number) => SVGGElement | null,
  ) {
    const g = el('g', { class: 'station-scene', 'pointer-events': 'none' });
    if (!scene || !c.players) return g;
    const finish = c.surfaces?.faces.deck.color ?? '#10141c';
    const plate = el('g', {});
    if (!customTop) {
      plate.setAttribute('data-station-deck', c.players.mode);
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
              fill: finish,
              stroke: '#10141c',
            }),
          );
      }
      plate.append(
        decorate?.(top, c.players.width ?? 0, c.players.depth ?? 0) ??
          el('polygon', {
            points: coords(top),
            stroke: '#ffffff66',
            fill: finish,
            'stroke-width': 1.5,
          }),
      );
    }
    const window = hidden ? [] : playingWindow(c);
    if (window.length)
      plate.append(
        el('polygon', {
          points: coords(window.map(project)),
          'data-playing-window': '',
          stroke: 'var(--ink-2)',
          'stroke-width': 2,
          fill: '#193645',
        }),
      );
    g.append(plate);
    for (const { p, at } of scene.anchors) {
      const group = el('g', { 'data-player': p.id, 'data-chosen': selected === p.id && active });
      group.append(el('title', {}, p.label));
      // Keep the station badge out of the open grip on racing decks.
      const wheel = p.controls.find((q) => q.kind === 'wheel');
      const row =
        wheel?.diameter && p.up !== null
          ? Math.min(-1.8, Math.max(1.3 - p.up, (wheel.up ?? 0) - wheel.diameter / 2 - 0.85))
          : -1.8;
      const stripe = [at(-3.8, row), at(3.8, row), at(3.25, row + 0.48), at(-3.8, row + 0.48)].map(
        project,
      );
      group.append(el('polygon', { points: coords(stripe), fill: p.color }));
      const a = project(at(-3.8, row)),
        b = project(at(-2.8, row)),
        d = project(at(-3.8, row + 1));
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
    drawStationControls(g, scene.controls, project, { scale, selected: active ? selected : '' });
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
          const [a, b] = shoulderWidth(p, shoulder);
          const s = project(shoulder);
          if (a && b && p[p.posture].span) group.append(edge(project(a), project(b), p.color, 3));
          if (selectedHere) {
            for (const ctrl of scene.controls)
              if (ctrl.p === p) {
                const point = gripPoint(ctrl, shoulder);
                if (!point) continue;
                const link = edge(s, project(point), p.color, 0.8);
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
