import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { analyzeLayerStack } from './enclosure-layers.mjs';
import { analyzeServiceAccess } from './enclosure-service.mjs';
import type { Design } from '../model.mjs';
import { undersideProjection } from '../model.mjs';
import type { LayerBoundary } from './enclosure-layers.mjs';
import { el } from './dom.mjs';
import { bodyPoints, rectangle, toAssembly } from './enclosure-geometry.mjs';
import type { EnclosureGeometry, Point3 } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import { volumeCorners } from './enclosure-installed.mjs';
import type { InstalledPlan } from './enclosure-installed.mjs';
import { positioned, segmentBounds } from './enclosure-service.mjs';
import type { ServiceReport } from './enclosure-service.mjs';

interface Solid {
  id: string;
  label: string;
  points: Point3[];
  kind: 'panel' | 'case' | 'layer' | 'footprint' | 'occupied' | 'required-empty';
  moving: boolean;
}
const faces = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
function vertex(points: Point3[], index: number) {
  const p = points[index];
  if (!p) throw Error('Missing enclosure corner.');
  return p;
}
export interface Assembly {
  doc: EnclosureDocument;
  geometry: EnclosureGeometry;
  installation: InstalledPlan | null;
  report: ServiceReport | null;
  layers: LayerBoundary[];
}
export function measuredAssembly(
  doc: EnclosureDocument,
  geometry: EnclosureGeometry,
  measurements: MeasuredEnclosure['measurements'],
): Assembly {
  const { layers, installation, service } = measurements;
  return {
    doc,
    geometry,
    installation,
    report:
      installation && service ? analyzeServiceAccess(doc, { ...service, installation }) : null,
    layers: layers ? analyzeLayerStack(doc, layers).fullStack.boundaries : [],
  };
}
interface Surface {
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
  const { frame, slab } = assembly?.geometry ?? { frame: null, slab: null };
  const { doc, installation, report } = assembly ?? {};
  const motion = slab ? (report?.effective ?? null) : null;
  const local = (x: number, y: number, belowTop: number) =>
    frame ? toAssembly(frame, { x, y, belowTop }) : { x, y, z: -belowTop };
  const points = slab
    ? [...slab.top, ...slab.underside]
    : [0, panel.thickness].flatMap((z) =>
        rectangle(panel.width, panel.depth).map((p) => local(p.x, p.y, z)),
      );
  const solids: Solid[] = [
    { id: '@panel', label: 'Reference slab', points, kind: 'panel', moving: true },
  ];
  if (frame && doc?.body.kind === 'rectangular')
    solids.push({
      id: '@case',
      label: 'Case exterior',
      points: bodyPoints(doc.body),
      kind: 'case',
      moving: false,
    });
  function prism(x: number, y: number, width: number, depth: number, top: number, bottom: number) {
    return [top, bottom].flatMap((z) =>
      rectangle(width, depth).map((p) => local(x + p.x, y + p.y, z)),
    );
  }
  for (const layer of assembly?.layers ?? []) {
    if (layer.layerId === 'slab') continue;
    solids.push({
      id: '@layer-' + layer.layerId,
      label: 'Panel layer',
      kind: 'layer',
      moving: true,
      points: prism(0, 0, panel.width, panel.depth, layer.topBelow, layer.bottomBelow),
    });
  }
  const underside = undersideProjection(design);
  for (const u of underside.rectangles) {
    if (u.height === null) continue;
    solids.push({
      id: '@under-' + u.partId,
      label: u.label + ' · underside reference',
      kind: 'footprint',
      moving: true,
      points: prism(u.x, u.y, u.width, u.depth, panel.thickness, panel.thickness + u.height),
    });
  }
  const moving = new Set(report?.paths.map((p) => p.id));
  let missing = 0;
  for (const v of installation?.volumes ?? []) {
    if (v.state === 'absent') continue;
    const corners = frame && v.state === 'measured' ? volumeCorners(v.geometry, frame) : null;
    if (!corners) {
      missing++;
      continue;
    }
    // volumeCorners iterates X, Y and Z. Join each Z face in perimeter order.
    solids.push({
      id: v.id,
      label: v.label,
      moving: moving.has(v.id),
      kind: v.purpose,
      points: [0, 4, 6, 2, 1, 5, 7, 3].map((i) => vertex(corners, i)),
    });
  }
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
    const layers = solids.flatMap((solid) => {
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
