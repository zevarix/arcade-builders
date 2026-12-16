import { panelImageGeometry, type Design } from '../model.mjs';
import { resolveImage } from './image-assets.mjs';
import { panelFinish } from './canvas.mjs';
import { el } from './dom.mjs';
import { raisedControls } from './raised-controls.mjs';
import { toAssembly, type Point3 } from './enclosure-geometry.mjs';
import { positioned, segmentBounds } from './enclosure-service.mjs';
import { transform, type Fit } from './mount-fit.mjs';
import { bounds } from './enclosure-installed.mjs';
export interface Preview {
  fit: Fit;
  index: number;
  action: 'seated' | 'remove' | 'lid';
  t: number;
  focus: boolean;
  spaces: boolean;
}
type Project = (p: Point3) => Point3;
const faces = [
  [0, 1, 2, 3],
  [7, 6, 5, 4],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0],
];
export function prism(ps: Point3[], label: string, kind: string, id: string, fill?: string) {
  const group = el('g', { 'data-solid': id, 'data-kind': kind });
  group.append(el('title', {}, label));
  const panels = faces.map((indices, i) => {
    const vertices = indices.flatMap((j) => ps[j] ?? []);
    const depth = vertices.reduce((n, p) => n + p.z, 0) / 4;
    const points = vertices.map((p) => p.x + ',' + p.y).join(' ');
    const face = el('polygon', { points, 'data-face': i });
    if (fill && i === 0) face.setAttribute('fill', fill);
    return { face, depth };
  });
  for (const p of panels.sort((a, b) => a.depth - b.depth)) group.append(p.face);
  return { group, depth: ps.reduce((n, p) => n + p.z, 0) / ps.length };
}
export function panelSurface(design: Design, finish: number, prefix: string) {
  const art = panelFinish(design, false, prefix);
  const ref = design.panelImage;
  if (ref) {
    const layer = el('g', { 'clip-path': 'url(#' + prefix + 'panel-clip)' });
    art.finish.append(layer);
    void resolveImage(ref)
      .then((data) => {
        if (data) layer.append(el('image', { ...panelImageGeometry(ref), href: data }));
      })
      .catch(() => layer.remove());
  }
  art.addDecals();
  const controls = raisedControls(design.parts, finish, prefix);
  return {
    bounds: controls.bounds,
    paint(group: SVGGElement, panel: (x: number, y: number, h: number) => Point3, scale: number) {
      const raised = controls.draw(panel, scale);
      if (!raised.front) {
        group.prepend(raised.controls);
        return;
      }
      const o = panel(0, 0, finish),
        x = panel(1, 0, finish),
        y = panel(0, 1, finish);
      const matrix = [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y];
      if (Math.abs((x.x - o.x) * (y.y - o.y) - (y.x - o.x) * (x.y - o.y)) > 1e-8) {
        art.finish.setAttribute('transform', 'matrix(' + matrix.join(' ') + ')');
        group.append(art.defs, art.finish);
      }
      group.append(raised.controls);
    },
  };
}
// Compare the placed panel itself with each inside wall, independently of
// the case width and of its position inside a dock.
export function spansStock(fit: Fit, width: number, left: number | null, right: number | null) {
  return fit.items.some(
    (item) =>
      !item.slot &&
      item.solids.some(
        (s) =>
          s.kind === 'panel' &&
          s.points.some((p) => p.x < (left ?? 0) || p.x > width - (right ?? 0)),
      ),
  );
}
export function mountView(fit: Fit): {
  box: Point3[];
  fit: Fit;
  draw: (preview: Preview, project: Project, scale: number) => SVGGElement;
} {
  const limits = fit.blocks.flatMap((b) => b.points);
  const views = fit.items.map((item, i) => {
    const frame = item.assembly.geometry.frame;
    const design = item.e.source.design;
    const controls = frame ? panelSurface(design, item.finish, 'cab-' + i + '-') : null;
    const panel = (x: number, y: number, h: number) =>
      frame
        ? transform(item.origin, fit.angle, toAssembly(frame, { x, y, belowTop: -h }))
        : item.origin;
    const extras = controls?.bounds.map((p) => panel(p.x, p.y, p.z)) ?? [];
    const all = [
      ...item.solids.flatMap((s) => s.points),
      ...extras,
      ...item.envelope,
      ...item.zones.flatMap((z) => z.points),
    ];
    limits.push(...all);
    for (const [points, m] of [
      [all, item.remove],
      [[...item.solids.filter((s) => s.moving).flatMap((s) => s.points), ...extras], item.lid],
    ] as const) {
      if (!m || !points.length) continue;
      const { min, max } = segmentBounds([...points], m, 0, 1);
      limits.push(min, max);
    }
    return (project: Project, scale: number, preview: Preview) => {
      const motion =
        i === preview.index && preview.action !== 'seated' ? item[preview.action] : null;
      const screen = (p: Point3, moving: boolean) =>
        project(
          motion && (moving || preview.action === 'remove') ? positioned(p, motion, preview.t) : p,
        );
      const group = el('g', { 'data-installed': i, 'data-selected': preview.index === i });
      group.append(el('title', {}, item.label));
      const shapes = item.solids
        .filter((s) => s.kind !== 'required-empty' || preview.spaces)
        .map((s) =>
          prism(
            s.points.map((p) => screen(p, s.moving)),
            s.label,
            s.kind,
            s.id,
            s.kind === 'panel' ? design.panel.color : undefined,
          ),
        );
      for (const s of shapes.sort((a, b) => a.depth - b.depth)) group.append(s.group);
      controls?.paint(group, (x, y, h) => screen(panel(x, y, h), true), scale);
      if (preview.spaces)
        for (const z of item.zones)
          group.append(prism(z.points.map(project), z.label, 'required-empty', z.label).group);
      return { group, depth: screen(item.origin, false).z };
    };
  });
  const extent = limits.length ? bounds(limits) : null;
  const box = extent
    ? [extent.min.x, extent.max.x].flatMap((x) =>
        [extent.min.y, extent.max.y].flatMap((y) =>
          [extent.min.z, extent.max.z].map((z) => ({ x, y, z })),
        ),
      )
    : [];
  function draw(preview: Preview, project: Project, scale: number) {
    const g = el('g', { 'data-mounted': preview.action });
    const rows = views.map((view) => view(project, scale, preview));
    for (const block of fit.blocks)
      rows.push(prism(block.points.map(project), block.label, 'obstacle', block.label));
    for (const row of rows.sort((a, b) => a.depth - b.depth)) g.append(row.group);
    return g;
  }
  return { box, draw, fit };
}
