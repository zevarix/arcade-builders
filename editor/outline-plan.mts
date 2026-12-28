import { type Cabinet } from './cabinet-model.mjs';
import { outlineReview } from './cabinet-geometry.mjs';
import { Geo } from './outline-math.mjs';
import { measurements, paragraph, section, table, type Unit } from './plan-document.mjs';

const names = { side: 'Side · each', box: 'Box footprint', top: 'Controller top' };
export function outlinePlan(c: Cabinet, unit: Unit) {
  const g = c.geometry;
  if (!g?.custom.length) return '';
  const { length: m, area } = measurements(unit);
  const figures = g.custom
    .map((k) => {
      const p = g[k],
        { x, y, w, h } = Geo.bounds(p);
      const pose = k === 'side' ? 'translate(0 ' + (2 * y + h) + ') scale(1 -1)' : 'translate(0 0)';
      const pad = Math.max(w, h) / 30;
      return (
        '<figure class="reference"><figcaption>' +
        names[k] +
        '</figcaption><svg role="img" aria-label="' +
        names[k] +
        '" data-outline="' +
        k +
        '" viewBox="' +
        [x - pad, y - pad, w + 2 * pad, h + 2 * pad].join(' ') +
        '"><path d="' +
        Geo.path(p) +
        '" transform="' +
        pose +
        '" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg></figure>'
      );
    })
    .join('');
  return (
    section('Geometry Studio · edited outlines') +
    paragraph(
      'Side axes start at the rear floor. Top and box use the controller centerline and rear edge. Bounds include curves. Areas exclude waste and precede openings. Export each path as an inch SVG in Geometry Studio. Verify scale before tracing.',
    ) +
    table(
      'Edited parts',
      ['Part', 'Width × span', 'Minimum X / Y', 'Area', 'Stock or height'],
      g.custom.map((k) => {
        const p = g[k],
          b = Geo.bounds(p);
        return [
          names[k],
          m(b.w) + ' × ' + m(b.h),
          m(b.x) + ' / ' + m(b.y),
          area(Geo.area(p)),
          k === 'box'
            ? m(g.height) + ' overall · bottom stock and walls unconfirmed'
            : k === 'top'
              ? m(g.thickness)
              : m(c.shell.left) + ' / ' + m(c.shell.right),
        ];
      }),
    ) +
    '<div class="views">' +
    figures +
    '</div>' +
    outlineReview(c).map(paragraph).join('')
  );
}
