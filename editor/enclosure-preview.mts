import { installationOutlines } from './enclosure-installation-report.mjs';
import type { InstalledReport } from './enclosure-installed.mjs';
import type { EnclosureGeometry, OrthographicView, Point2 } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import { el } from './dom.mjs';

const viewNames = [
  ['top', 'Top'],
  ['front', 'Front'],
  ['side', 'Side'],
  ['underside', 'Underside reference'],
] as const;
export function createEnclosurePreview() {
  const root = document.createElement('div');
  root.className = 'enclosure-views';
  const drawings = viewNames.map(([key, label]) => {
    const figure = document.createElement('figure');
    figure.className = 'layout-preview';
    const caption = document.createElement('figcaption');
    caption.textContent = label;
    const svg = el('svg', {
      role: 'img',
      'aria-label': label + ' measured reference projection',
      'data-enclosure-view': key,
    });
    figure.append(caption, svg);
    root.append(figure);
    return { key, svg };
  });
  function draw(
    svg: SVGSVGElement,
    view: OrthographicView,
    volumes: InstalledReport['volumes'],
  ): void {
    svg.replaceChildren();
    const project = (p: Point2): Point2 => ({
      x: p.x,
      y: view.verticalPositive === 'up' ? -p.y : p.y,
    });
    const boxes = installationOutlines(view, volumes);
    const all = [
      ...boxes.flatMap((b) => b.points),
      ...view.bodyOutline,
      ...view.interiorOutline,
      ...view.panelOutline,
      ...view.panelFaceOutline,
      ...view.controlCenters.map((c) => c.position),
    ].map(project);
    if (!all.length) {
      svg.setAttribute('viewBox', '0 0 160 45');
      svg.append(
        el(
          'text',
          { x: 80, y: 25, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--ink-2)' },
          'Measurements unknown',
        ),
      );
      return;
    }
    const minX = Math.min(...all.map((p) => p.x)),
      maxX = Math.max(...all.map((p) => p.x));
    const minY = Math.min(...all.map((p) => p.y)),
      maxY = Math.max(...all.map((p) => p.y));
    const span = Math.max(maxX - minX, maxY - minY, 0.125),
      pad = span * 0.09;
    svg.setAttribute(
      'viewBox',
      [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].join(' '),
    );
    function outline(name: string, points: readonly Point2[], fill: string, dash?: string): void {
      if (!points.length) return;
      svg.append(
        el('polygon', {
          'data-outline': name,
          points: points
            .map(project)
            .map((p) => p.x + ',' + p.y)
            .join(' '),
          fill,
          stroke: 'var(--ink)',
          'stroke-width': 1.5,
          'vector-effect': 'non-scaling-stroke',
          ...(dash ? { 'stroke-dasharray': dash } : {}),
        }),
      );
    }
    outline('body', view.bodyOutline, 'var(--card)');
    outline('interior', view.interiorOutline, 'none', '3 4');
    outline('panel', view.panelOutline, 'none', '7 3');
    outline('face', view.panelFaceOutline, 'none');
    for (const { purpose, label, points, conflict } of boxes) {
      const solid = purpose === 'occupied';
      const box = el('polygon', {
        'data-installed': purpose,
        points: points
          .map(project)
          .map((p) => p.x + ',' + p.y)
          .join(' '),
        fill: solid ? 'var(--ink)' : 'none',
        'fill-opacity': 0.2,
        'data-conflict': conflict ? 'true' : 'false',
        stroke: conflict ? 'var(--amber)' : 'var(--ink)',
        'stroke-width': conflict ? 4 : 2,
        'vector-effect': 'non-scaling-stroke',
        ...(solid ? {} : { 'stroke-dasharray': '1 3', 'stroke-linecap': 'round' }),
      });
      box.append(
        el(
          'title',
          {},
          (conflict ? 'Conflict · ' : '') + (solid ? 'Occupied · ' : 'Keep clear · ') + label,
        ),
      );
      svg.append(box);
    }
    for (const c of view.controlCenters) {
      const p = project(c.position),
        radius = span * 0.018;
      svg.append(
        el('path', {
          d:
            'M ' +
            (p.x - radius) +
            ' ' +
            p.y +
            ' H ' +
            (p.x + radius) +
            ' M ' +
            p.x +
            ' ' +
            (p.y - radius) +
            ' V ' +
            (p.y + radius),
          stroke: 'var(--ink)',
          'stroke-width': 1,
          'vector-effect': 'non-scaling-stroke',
          'data-control-center': c.id,
        }),
      );
    }
  }
  return {
    root,
    render(geometry: EnclosureGeometry, volumes: InstalledReport['volumes']) {
      for (const { key, svg } of drawings) draw(svg, geometry.views[key], volumes);
    },
  };
}
export function describeEnclosure(
  doc: EnclosureDocument,
  g: EnclosureGeometry,
  unit: 'in' | 'mm',
): string {
  const measure = (n: number) =>
    String(Math.round(n * (unit === 'mm' ? 25.4 : 1) * 10000) / 10000) + ' ' + unit;
  const d = g.panelDimensions;
  const body =
    doc.body.kind === 'rectangular'
      ? 'Body: ' +
        measure(doc.body.width) +
        ' × ' +
        measure(doc.body.depth) +
        '; rear ' +
        measure(doc.body.rearTop) +
        ', front ' +
        measure(doc.body.frontTop) +
        '. Wall stock: ' +
        (doc.body.wallThickness === null ? 'unknown' : measure(doc.body.wallThickness)) +
        '; base stock: ' +
        (doc.body.baseThickness === null ? 'unknown' : measure(doc.body.baseThickness)) +
        '. Usable interior: ' +
        (doc.body.usableInterior === null
          ? 'unknown'
          : measure(doc.body.usableInterior.width) +
            ' × ' +
            measure(doc.body.usableInterior.depth) +
            ' × ' +
            measure(doc.body.usableInterior.height)) +
        '.'
      : doc.body.kind === 'cabinet-provided'
        ? 'Cabinet-provided support; separate case not modeled.'
        : 'Case measurements unknown.';
  return (
    'Panel: ' +
    measure(d.width) +
    ' × ' +
    measure(d.depth) +
    '; normal thickness ' +
    measure(d.normalThickness) +
    '. ' +
    (g.frame
      ? 'Horizontal run: ' +
        measure(g.frame.horizontalRun) +
        '; slope ' +
        Math.round(g.frame.slopeDegrees * 1000) / 1000 +
        '°.'
      : 'Panel pose unknown.') +
    ' ' +
    body
  );
}
