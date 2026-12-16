import type { Bounds3, EnclosureGeometry, Point2 } from './enclosure-geometry.mjs';
import { extent } from './dock-checks.mjs';
import type { DockReport } from './dock-checks.mjs';
import { paragraph } from './plan-document.mjs';
type Shape = [
  'body' | 'interior' | 'slab' | 'face' | 'receiver' | 'slot' | 'path' | 'obstacle',
  Point2[],
];
const titles = {
  top: 'Top · X right, Y down',
  underside: 'Underside · X right, Y down',
  front: 'Front · X right, Z up',
  side: 'Side · Y right, Z up',
};

// Stay in inches at full precision. Only the elevation display changes sign.
// A dot is a center marker, never the projected shape of a bore.
function drawing(view: keyof typeof titles, shapes: Shape[], centers: Point2[] = []) {
  const points = shapes.flatMap(([, pts]) => pts);
  if (!points.length) return '';
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const margin = Math.max(right - left, bottom - top) * 0.05;
  const viewBox = [
    left - margin,
    top - margin,
    right - left + 2 * margin,
    bottom - top + 2 * margin,
  ].join(' ');
  const polygons = shapes
    .map(([kind, pts]) =>
      pts.length
        ? '<polygon data-shape="' +
          kind +
          '" points="' +
          pts.map((p) => p.x + ',' + p.y).join(' ') +
          '"/>'
        : '',
    )
    .join('');
  const markers = centers
    .map((p) => '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + margin / 8 + '"/>')
    .join('');
  return (
    '<figure><figcaption>' +
    titles[view] +
    '</figcaption><svg xmlns="http://www.w3.org/2000/svg" data-view="' +
    view +
    '" role="img" aria-label="' +
    titles[view] +
    '" viewBox="' +
    viewBox +
    '">' +
    polygons +
    markers +
    '</svg></figure>'
  );
}
export function enclosureViews(geometry: EnclosureGeometry) {
  const visuals = (['top', 'front', 'side', 'underside'] as const)
    .map((name) => {
      const view = geometry.views[name];
      const project = (pts: Point2[]) =>
        view.verticalPositive === 'down' ? pts : pts.map((p) => ({ x: p.x, y: -p.y }));
      return drawing(
        name,
        [
          ['body', project(view.bodyOutline)],
          ['interior', project(view.interiorOutline)],
          ['slab', project(view.panelOutline)],
          ['face', project(view.panelFaceOutline)],
        ],
        view.controlCenters.map((c) => c.position),
      );
    })
    .join('');
  return visuals
    ? '<div class="views">' +
        visuals +
        '</div>' +
        paragraph(
          'Solid outline · case. Dotted · usable interior. Shaded · uncut slab. Dashed · reference face. Dots · control centers. The underside retains the top orientation. Only known outlines appear.',
        )
    : '';
}
export function dockViews(report: DockReport) {
  const { width, depth, height } = report.receiver;
  const visuals = (['top', 'front'] as const)
    .map((view) => {
      const shapes: Shape[] = [];
      function add(kind: Shape[0], b: Bounds3) {
        const x = b.min.x,
          right = b.max.x;
        const y = view === 'top' ? b.min.y : -b.max.z,
          bottom = view === 'top' ? b.max.y : -b.min.z;
        shapes.push([
          kind,
          [
            { x, y },
            { x: right, y },
            { x: right, y: bottom },
            { x, y: bottom },
          ],
        ]);
      }
      if (width !== null && (view === 'top' ? depth : height) !== null)
        add('receiver', {
          min: { x: 0, y: 0, z: 0 },
          max: { x: width, y: depth ?? 0, z: height ?? 0 },
        });
      for (const slot of report.slots) if (slot.swept) add('path', slot.swept);
      for (const slot of report.slots) add('slot', slot.box);
      for (const obs of report.obstacles) add('obstacle', extent(obs.box));
      return drawing(view, shapes);
    })
    .join('');
  return visuals
    ? '<div class="views">' +
        visuals +
        '</div>' +
        paragraph(
          'Outline · measured receiver before loss. Shaded · seated bounds including entered tolerances. Dashed · individual straight case sweeps. Dark blocks · fixed obstructions. Only one case moves at a time. Cable and lid checks are separate.',
        )
    : '';
}
