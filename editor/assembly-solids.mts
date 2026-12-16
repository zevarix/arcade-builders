import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { analyzeLayerStack } from './enclosure-layers.mjs';
import { analyzeServiceAccess } from './enclosure-service.mjs';
import type { Design } from '../model.mjs';
import { undersideProjection } from '../model.mjs';
import type { LayerBoundary } from './enclosure-layers.mjs';

import { bodyPoints, rectangle, toAssembly } from './enclosure-geometry.mjs';
import type { EnclosureGeometry, Point3 } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import { volumeCorners } from './enclosure-installed.mjs';
import type { InstalledPlan } from './enclosure-installed.mjs';

import type { ServiceReport } from './enclosure-service.mjs';

export interface Solid {
  id: string;
  label: string;
  points: Point3[];
  kind: 'panel' | 'case' | 'layer' | 'footprint' | 'occupied' | 'required-empty';
  moving: boolean;
}
export function vertex(points: Point3[], index: number) {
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
export function assemblySolids(
  design: Design,
  assembly: Assembly | null,
): {
  local: (x: number, y: number, below: number) => Point3;
  solids: Solid[];
  missing: number;
  motion: ServiceReport['effective'];
  frame: EnclosureGeometry['frame'];
  report: Assembly['report'] | undefined;
  underside: ReturnType<typeof undersideProjection>;
} {
  const { panel } = design;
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
      points: bodyPoints(doc.body).map((_, i, ps) => vertex(ps, (i + 4) % 8)),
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
  return { local, solids, missing, motion, frame, report, underside };
}
