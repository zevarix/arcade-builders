import { el } from './dom.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { stationScene } from './station-geometry.mjs';

type Controls = NonNullable<ReturnType<typeof stationScene>>['controls'];
const dark = '#10141c';
const steel = '#a5b2bf';

function dot(
  cx: number,
  cy: number,
  r: number,
  fill: string,
  attrs?: Record<string, number | string>,
) {
  return el('circle', { cx, cy, r, fill, ...attrs });
}

// Unit radius includes the grip. Leave the gaps between the spokes open.
function wheel(transform: string, color: string) {
  const rim = el('g', { transform, 'data-wheel-rim': true, fill: 'none' });
  rim.append(
    el('path', {
      'data-wheel-spokes': true,
      d: 'M-.86-.19L0 0 .86-.19M0 0V.88',
      stroke: steel,
      'stroke-width': 0.14,
    }),
    el('circle', { r: 0.88, stroke: dark, 'stroke-width': 0.24 }),
    el('circle', { r: 0.88, stroke: color, 'stroke-width': 0.17 }),
    el('path', { d: 'M-.72-.58A.92.92 0 0 1 .55-.74', stroke: '#fff8', 'stroke-width': 0.05 }),
    el('circle', { r: 0.22, fill: color, stroke: dark, 'stroke-width': 0.08 }),
  );
  return rim;
}

export function drawStationControls(
  parent: SVGGElement,
  items: Controls,
  project: (p: Point3) => Point3,
  editor?: { scale: number; selected: string },
) {
  const scale = editor?.scale ?? 1;
  const ink = editor ? 'var(--ink)' : dark;
  const controls = items
    .map((v) => ({ ...v, base: project(v.at(0, 0)) }))
    .sort((a, b) => a.base.z - b.base.z);
  for (const { p, control: q, at, base } of controls) {
    const layer = editor
      ? el('g', { 'data-player-control': q.id, 'data-control-kind': q.kind })
      : el('g', { 'data-legend-control': q.kind });
    parent.append(layer);
    if (editor)
      layer.append(
        el('title', {}, p.label + ' · ' + q.label + ' · ' + (q.assignment || 'Unassigned')),
      );
    const { x, y } = base;
    if (!q.diameter) {
      if (editor)
        layer.append(dot(x, y, 3, 'none', { stroke: p.color, 'stroke-dasharray': '2 1' }));
      continue;
    }
    const r = q.diameter / 2,
      h = q.height ?? 0;
    const stem = (end: Point3, width: number, stroke: string) =>
      el('line', { x1: x, y1: y, x2: end.x, y2: end.y, stroke, 'stroke-width': width });
    if (q.depth && editor?.selected === p.id) {
      const shaft = stem(project(at(0, 0, -q.depth)), 1, p.color);
      shaft.setAttribute('stroke-dasharray', '3 2');
      layer.append(shaft);
    }
    // Map both physical radii to screen space, including deck pitch and station angle.
    const u = project(at(r, 0)),
      v = project(at(0, r));
    const a = u.x - x,
      b = u.y - y,
      c = v.x - x,
      d = v.y - y;
    const cap = project(at(0, 0, h));
    function face({ x: cx, y: cy }: Point3, fill: string) {
      // An exactly edge-on transform is singular. Show the actual projected diameter.
      if (Math.abs(a * d - b * c) < 1e-8) {
        const dx = Math.hypot(a, c),
          dy = Math.hypot(b, d) * (a * b + c * d < 0 ? -1 : 1);
        return el('path', {
          d: `M${cx - dx} ${cy - dy}L${cx + dx} ${cy + dy}`,
          stroke: fill,
          'stroke-width': editor ? 1 : 0.1,
        });
      }
      const matrix = 'matrix(' + [a, b, c, d, cx, cy].join(' ') + ')';
      return q.kind === 'wheel'
        ? wheel(matrix, fill)
        : el('circle', { transform: matrix, r: 1, fill, stroke: ink, 'stroke-width': 0.08 });
    }
    if (q.kind === 'wheel') {
      if (h) layer.append(stem(cap, r * scale * 0.22, steel));
      layer.append(face(cap, q.color));
      continue;
    }
    layer.append(face(base, editor ? q.color : dark));
    if (q.kind === 'stick' || q.kind === 'trackball') {
      if (!h && editor) continue;
      const ball = Math.min(r, q.kind === 'stick' ? Math.min(0.65, h / 2) : h || r);
      const center = project(at(0, 0, Math.max(0, h - ball)));
      const radius = Math.max(editor ? 0.7 : 0.07, ball * scale);
      if (h) layer.append(stem(center, 0.32 * scale, steel));
      layer.append(
        dot(center.x, center.y, radius, q.color, {
          stroke: ink,
          'stroke-width': editor ? 0.8 : 0.1,
        }),
        dot(center.x - radius * 0.3, center.y - radius * 0.35, radius * 0.23, '#ffffff90'),
      );
    } else {
      if (h) layer.append(stem(cap, 1.7 * r * scale, q.color));
      layer.append(face(cap, q.color));
    }
  }
}
