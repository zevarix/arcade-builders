import { faceScale } from '../model.mjs';
import { raisedButtonDimensions } from '../hardware/button-profiles.mjs';
import type { Component } from '../model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { el, legendElement } from './dom.mjs';

type Project = (x: number, y: number, height: number) => Point3;

// Display proportions relative to the visible diameter. Never use these for fit checks.
function profile(part: Component) {
  const r = part.diameter / 2;
  const cap = r * faceScale(part.kind);
  const evidence = 'illustrative' as const;
  switch (part.kind) {
    case 'stick':
      return { r, cap, base: r * 0.07, rise: r * 1.52, ball: true, evidence };
    case 'trackball':
      return { r, cap: r * 0.87, base: r * 0.08, rise: r * 0.13, ball: true, evidence };
    case 'spinner':
      return { r, cap: r * 0.93, base: r * 0.11, rise: r * 0.86, ball: false, evidence };
    default:
      return { r, ...raisedButtonDimensions(part), ball: false };
  }
}

function lighting(prefix: string) {
  const defs = el('defs');
  function gradient(id: string, sphere: boolean, stops: [number, string, number][]) {
    id = prefix + id;
    const g = sphere
      ? el('radialGradient', { id, cx: '34%', cy: '23%', r: '77%' })
      : el('linearGradient', { id });
    for (const [offset, color, opacity] of stops)
      g.append(el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }));
    defs.append(g);
  }
  gradient('control-ball', true, [
    [0, 'white', 0.55],
    [0.35, 'white', 0.06],
    [0.54, 'black', 0.03],
    [0.89, 'black', 0.42],
    [1, 'black', 0.68],
  ]);
  gradient('control-edge', false, [
    [0, 'black', 0.48],
    [0.19, 'white', 0.24],
    [0.36, 'white', 0.03],
    [0.68, 'black', 0.3],
    [1, 'black', 0.66],
  ]);
  gradient('control-metal', false, [
    [0, '#323644', 1],
    [0.15, '#adb4c0', 1],
    [0.32, '#fcfcff', 1],
    [0.5, '#858895', 1],
    [0.77, '#282a34', 1],
    [1, '#a1a8ba', 1],
  ]);
  gradient('control-face', true, [
    [0, 'white', 0.23],
    [0.72, 'white', 0.01],
    [1, 'black', 0.17],
  ]);
  return defs;
}

export function raisedControls(parts: readonly Component[], finish: number, prefix = '') {
  const defs = lighting(prefix);
  const models = parts.map((part, index) => {
    const { r, cap, base, rise, ball, evidence } = profile(part);
    const root = el('g', { 'data-raised': part.id, 'data-raised-evidence': evidence });

    const legend = legendElement(part, cap / 12);
    return { part, r, cap, base, rise, ball, root, legend, index };
  });
  // Fit the preview through the whole lid sweep, even as the controls rotate behind the lid.
  const bounds = models.flatMap(({ part, r, cap, rise, ball }) =>
    [-r, r].flatMap((dx) =>
      [-r, r].flatMap((dy) =>
        [finish, finish + rise + (ball ? cap : 0)].map((z) => ({
          x: part.x + dx,
          y: part.y + dy,
          z,
        })),
      ),
    ),
  );
  function draw(project: Project, scale: number) {
    const o = project(0, 0, finish),
      x = project(1, 0, finish),
      y = project(0, 1, finish),
      n = project(0, 0, finish + 1);
    const front = n.z - o.z >= -1e-8;
    const controls = el('g', {
      'aria-hidden': true,
      'data-control-layer': front ? 'front' : 'back',
    });
    controls.append(defs);
    const tilt = Math.hypot(n.x - o.x, n.y - o.y);
    const angle = tilt < 1e-8 ? 0 : (Math.atan2(n.x - o.x, o.y - n.y) * 180) / Math.PI;
    const flat = Math.abs(n.z - o.z);
    if (!front && tilt < 1e-8) return { front, controls };
    const placed = models.map((model) => ({
      model,
      p: project(model.part.x, model.part.y, finish),
    }));
    for (const { model } of placed.sort((a, b) => a.p.z - b.p.z)) {
      const { part, r, cap, base, rise, ball, root, legend } = model;
      const at = (h: number) => project(part.x, part.y, finish + h);
      // The visible wall is bounded by tangents to two projected circular sections.
      function cylinder(bottom: number, top: number, radius: number, color: string) {
        const start = at(bottom),
          w = radius * scale,
          h = (top - bottom) * tilt,
          e = radius * flat;
        const wall = el('g', {
          transform: 'translate(' + start.x + ' ' + start.y + ') rotate(' + angle + ')',
        });
        const arc = e < 0.001 ? ' L' : ' A' + w + ' ' + e + ' 0 0 0 ';
        const d = 'M' + -w + ' 0' + arc + w + ' 0 V' + -h + arc + -w + ' ' + -h + ' Z';
        wall.append(
          el('path', { d, fill: color, stroke: '#0005', 'stroke-width': 0.6 }),
          el('path', { d, fill: 'url(#' + prefix + 'control-edge)' }),
        );
        if (front && e > 0.001) {
          wall.append(
            el('ellipse', {
              cy: -h,
              rx: w,
              ry: e,
              fill: color,
              stroke: '#0006',
              'stroke-width': 0.7,
            }),
            el('ellipse', {
              cy: -h,
              rx: w * 0.97,
              ry: e * 0.97,
              fill: 'url(#' + prefix + 'control-face)',
              stroke: '#fff4',
              'stroke-width': 0.8,
            }),
          );
        }
        return wall;
      }
      const washer = cylinder(0, base, r, part.rim);
      washer.setAttribute('data-rim', part.id);
      if (ball) {
        const center = at(rise),
          rad = scale * cap;
        const sphere = el('g');
        const circle = { cx: center.x, cy: center.y, r: rad };
        sphere.append(
          el('circle', {
            ...circle,
            fill: part.color,
            'data-grip': part.id,
            stroke: '#1117',
            'stroke-width': 0.8,
          }),
          el('circle', { ...circle, fill: 'url(#' + prefix + 'control-ball)' }),
          el('ellipse', {
            cx: center.x - rad * 0.31,
            cy: center.y - rad * 0.49,
            rx: rad * 0.23,
            ry: rad * 0.115,
            fill: '#fff9',
            transform:
              'rotate(-29 ' + (center.x - rad * 0.31) + ' ' + (center.y - rad * 0.49) + ')',
          }),
        );
        if (part.kind === 'stick') {
          const shaft = cylinder(base, rise, r * 0.18, 'url(#' + prefix + 'control-metal)');
          shaft.setAttribute('data-shaft', part.id);
          if (front) root.replaceChildren(washer, shaft, sphere);
          else root.replaceChildren(shaft, sphere, washer);
        } else {
          // The lower half of a trackball sits in the panel. Clip along the
          // projected seat so the sphere never hangs below the front edge.
          const id = prefix + 'trackball-seat-' + model.index;
          const seat = at(base);
          const edge = Math.sqrt(cap ** 2 - (rise - base) ** 2) * scale;
          const clip = el('clipPath', { id });
          clip.append(
            el('path', {
              transform: 'translate(' + seat.x + ' ' + seat.y + ') rotate(' + angle + ')',
              d:
                'M' +
                -rad +
                ' 0V' +
                -2 * rad +
                'H' +
                rad +
                'V0H' +
                edge +
                'A' +
                edge +
                ' ' +
                (edge * flat) / scale +
                ' 0 0 1 ' +
                -edge +
                ' 0Z',
            }),
          );
          sphere.setAttribute('clip-path', 'url(#' + id + ')');
          root.replaceChildren(clip, washer, sphere);
        }
      } else {
        const button = cylinder(base, rise, cap, part.color);
        button.setAttribute('data-cap', part.id);
        if (front) {
          root.replaceChildren(washer, button);
          const face = at(rise);
          const plane = el('g', {
            transform:
              'matrix(' +
              [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, face.x, face.y].join(' ') +
              ')',
          });
          if (legend) plane.append(legend);
          if (part.kind === 'spinner')
            plane.append(
              el('path', {
                d: 'M0 ' + -cap * 0.82 + 'V' + -cap * 0.29,
                stroke: part.rim,
                'stroke-width': 0.06,
              }),
            );
          root.append(plane);
        } else root.replaceChildren(button, washer);
      }
      controls.append(root);
    }
    return { front, controls };
  }
  return { bounds, draw };
}
