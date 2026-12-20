import type { Design, undersideProjection } from '../model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { el } from './dom.mjs';
import { positioned, segmentBounds, type ServiceReport } from './enclosure-service.mjs';
import { assemblySolids, vertex, type Assembly } from './assembly-solids.mjs';
export { measuredAssembly, type Assembly } from './assembly-solids.mjs';
const faces = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
interface Surface {
  preview?: Design | undefined;
  top: SVGGElement;
  bottom: SVGGElement;
  decorate: (
    project: (x: number, y: number, height: number) => Point3,
    scale: number,
  ) => { front: boolean; controls: SVGGElement } | null;
  zoom: number;
  width: number;
  height: number;
}
export function scene(
  design: Design,
  assembly: Assembly | null,
  illustration: Point3[] = [],
): {
  draw: (
    svg: SVGSVGElement,
    yaw: number,
    pitch: number,
    t: number,
    highlight: ReadonlySet<string>,
    surface?: Surface,
  ) => void;

  motion: ServiceReport['effective'];
  hint: string;
  underside: ReturnType<typeof undersideProjection>;
  missing: number;
} {
  const { panel, parts } = design;
  const { local, solids, missing, motion, frame, report, underside } = assemblySolids(
    design,
    assembly,
  );
  const controls = parts.map((part) => {
    const radius = (part.hole ?? 0) / 2;
    return {
      center: local(part.x, part.y, 0),
      ring: radius
        ? Array.from({ length: 24 }, (_, i) => {
            const angle = (i * Math.PI) / 12;
            return local(part.x + Math.cos(angle) * radius, part.y + Math.sin(angle) * radius, 0);
          })
        : [],
    };
  });
  // Fit the entire continuous path once. Opening the lid never moves the camera.
  const extra = illustration.map((p) => local(p.x, p.y, -p.z));
  const limits = [...solids.flatMap((s) => s.points), ...extra];
  if (motion)
    for (const s of [...solids, { moving: true, points: extra }])
      if (s.moving && s.points.length) {
        const swept = segmentBounds(s.points, motion, 0, 1);
        limits.push(swept.min, swept.max);
      }
  function range(axis: keyof Point3) {
    const values = limits.map((p) => p[axis]);
    return [Math.min(...values), Math.max(...values)];
  }
  const corners = range('x').flatMap((x) =>
    range('y').flatMap((y) => range('z').map((z) => ({ x, y, z }))),
  );
  function draw(
    svg: SVGSVGElement,
    yaw: number,
    pitch: number,
    t: number,
    highlight: ReadonlySet<string>,
    surface?: Surface,
  ) {
    const a = (yaw * Math.PI) / 180,
      b = (pitch * Math.PI) / 180;
    const sin = Math.sin(a),
      cos = Math.cos(a),
      up = Math.sin(b),
      front = Math.cos(b);
    function project(p: Point3, move = false) {
      const { x, y, z } = motion && move ? positioned(p, motion, t) : p;
      const d = x * sin + y * cos;
      return { x: x * cos - y * sin, y: d * up - z * front, z: d * front + z * up };
    }
    const bounds = corners.map((p) => project(p));
    const xs = bounds.map((p) => p.x),
      ys = bounds.map((p) => p.y);
    const left = Math.min(...xs),
      top = Math.min(...ys);
    const w = Math.max(...xs) - left,
      h = Math.max(...ys) - top;
    const width = surface?.width ?? 480,
      height = surface?.height ?? 288;
    const inset = Math.min(36, Math.min(width, height) * 0.1);
    const scale =
      (surface?.zoom ?? 1) *
      Math.min((width - inset) / Math.max(w, 0.001), (height - inset) / Math.max(h, 0.001));
    const px = (p: Point3) => width / 2 + (p.x - left - w / 2) * scale,
      py = (p: Point3) => height / 2 + (p.y - top - h / 2) * scale;
    const path = (vertices: Point3[]) =>
      'M' + vertices.map((p) => px(p).toFixed(3) + ' ' + py(p).toFixed(3)).join(' L') + ' Z';
    // Keep the original fitted corners while projecting the preview footprints.
    const visible = surface?.preview ? assemblySolids(surface.preview, assembly).solids : solids;
    const layers = visible.flatMap((solid) => {
      const vertices = solid.points.map((p) => project(p, solid.moving));
      return faces.map((indices, side) => {
        const pts = indices.map((i) => vertex(vertices, i));
        return { solid, side, pts, depth: pts.reduce((sum, p) => sum + p.z, 0) / 4 };
      });
    });
    const fragment = document.createDocumentFragment();
    const details = surface?.decorate((x, y, h) => {
      const p = project(local(x, y, -h), true);
      return { x: px(p), y: py(p), z: p.z * scale };
    }, scale);
    if (details && !details.front) fragment.append(details.controls);
    for (const { solid, side, pts } of layers.sort((l, r) => l.depth - r.depth)) {
      const face = el('path', {
        d: path(pts),
        'data-lid-solid': solid.id,
        ...(solid.kind === 'case' ? { 'data-wall': side } : {}),
        'data-kind': solid.kind,
        'data-face': side === 0 ? 'top' : side === 1 ? 'bottom' : 'side',
      });
      face.append(el('title', {}, solid.label));
      fragment.append(face);
      if (surface && solid.kind === 'panel' && side < 2) {
        fragment.append(side === 0 ? surface.top : surface.bottom);
      } else if (solid.kind === 'panel' && side === 0) {
        for (const { center, ring } of controls) {
          const p = project(center, true);
          if (ring.length)
            fragment.append(
              el('path', { d: path(ring.map((v) => project(v, true))), class: 'lid-ring' }),
            );
          fragment.append(el('circle', { cx: px(p), cy: py(p), r: 1.7, fill: 'var(--ink)' }));
        }
      }
    }
    if (details?.front) fragment.append(details.controls);
    if (motion?.kind === 'hinge' && frame) {
      const start = project({ x: frame.origin.x, y: motion.pivotY, z: motion.pivotZ });
      const end = project({ x: frame.origin.x + panel.width, y: motion.pivotY, z: motion.pivotZ });
      fragment.append(
        el('line', {
          x1: px(start),
          y1: py(start),
          x2: px(end),
          y2: py(end),
          stroke: 'var(--ink)',
          'stroke-width': 2,
          'stroke-dasharray': '6 4',
        }),
      );
    }
    // Keep the selected pair visible through the slab from any camera angle.
    for (const { solid, pts } of layers) {
      if (highlight.has(solid.id))
        fragment.append(
          el('path', { d: path(pts), class: 'lid-highlight', 'data-lid-highlight': solid.id }),
        );
    }
    svg.replaceChildren(fragment);
  }
  let hint = 'Drag to rotate or use the sliders. Dashed boxes mark clearance space.';
  if (!frame)
    hint =
      'Panel only. Drag to rotate. Choose top access and measure panel placement to see lid travel.';
  else if (!report?.plan.motion) hint += ' Enter lid travel to move the top.';
  else if (!motion) hint += ' Measure the stop and keep the opening within its limit.';
  if (missing) hint += ' Items without a projected position · ' + missing + '.';
  if (solids.some((s) => s.kind === 'layer' || s.kind === 'footprint'))
    hint +=
      ' Layer and underside outlines are references. Service checks use the slab and assigned volumes.';
  return { draw, motion, hint, underside, missing };
}
