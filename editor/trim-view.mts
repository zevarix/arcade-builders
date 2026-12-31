import { el } from './dom.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';

export function drawTrim(
  c: Cabinet,
  project: (p: Point3) => { x: number; y: number },
  scale: number,
) {
  const layer = el('g', { class: 'cabinet-edging', 'pointer-events': 'none' });
  for (const { edge, run, spans, name } of trimSchedule(c)) {
    if (!edge?.point || edge.straight === null) continue;
    for (const { from, to } of spans) {
      const at = [from];
      if (edge.customBreaks) at.push(...edge.customBreaks.filter((d) => d > from && d < to));
      else if (to > edge.straight) {
        const start = Math.max(from, edge.straight);
        if (start > from) at.push(start);
        for (let j = 1; j < 16; j++) at.push(start + ((to - start) * j) / 16);
      }
      at.push(to);
      const points: string[] = [];
      for (const d of at) {
        const { x, y } = project(edge.point(d));
        points.push(x + ',' + y);
      }
      const line = el('polyline', {
        points: points.join(' '),
        fill: 'none',
        stroke: run.color,
        'stroke-width': Math.max(2, Math.min(scale * (run.width ?? 0), 18)),
        'data-edge': edge.id,
      });
      if (!run.width) line.setAttribute('stroke-dasharray', '4 3');
      line.append(el('title', {}, name));
      layer.append(line);
    }
  }
  return layer;
}
