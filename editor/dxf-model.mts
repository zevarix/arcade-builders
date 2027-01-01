import {
  normalizeDesign,
  projectedMounts,
  mountingCapsule,
  segmentDistance,
  recessCenter,
  outlineDistance,
  machiningProjection,
  inspectDesign,
  undersideProjection,
  plateProjection,
  isDeckControl,
  at,
} from '../model.mjs';
import type { Component, Point, MeasurementUnits } from '../model.mjs';
import { fabricationReview } from '../hardware/fabrication-review.mjs';
import { clearanceReport } from '../hardware/planning-clearances.mjs';

export type Layer =
  | 'PANEL_OUTLINE'
  | 'PRIMARY_OPENINGS'
  | 'THROUGH_MOUNTS'
  | 'BLIND_RECESSES'
  | 'BLIND_MOUNTS'
  | 'BLIND_POCKETS';
export type Vertex = [number, number, number];
export type Geometry =
  { kind: 'CIRCLE'; center: Point; radius: number } | { kind: 'LWPOLYLINE'; vertices: Vertex[] };
export interface OmittedOpening {
  partId: string;
  label: string;
  reason?: string;
  operationType?: string;
}
export interface DxfBuildOptions {
  includeOmissionDetails?: boolean;
}
interface Operation {
  source:
    | { kind: 'panel' }
    | { kind: 'opening' | 'recess'; partId: string }
    | { kind: 'mount'; partId: string; index: number }
    | { kind: 'pocket'; pocketId: string };
  label: string;
  layer: Layer;
  geometry: Geometry;
}
interface FileRecord {
  name: string;
  depthFromUnderside: number | null;
  remainingThickness: number | null;
  operations: (Operation & { handle: string })[];
}
export interface DxfPackage {
  files: { name: string; content: string }[];
  schedule: {
    version: 1;
    units: MeasurementUnits;
    origin: string;
    panel: { width: number; depth: number; thickness: number; cornerRadius: number };
    files: FileRecord[];
    omittedOpenings: OmittedOpening[];
    fabricationReview: string;
    advisories: string[];
    limitations: string[];
  };
}
const EPS = 1e-7;
const QUARTER = Math.tan(Math.PI / 8);
export function decimal(value: number): number {
  if (!Number.isFinite(value)) throw Error('Non-finite DXF coordinate.');
  return Number(value.toFixed(12));
}
export function omittedOpeningReason(
  part: Pick<Component, 'kind' | 'diameter'>,
  units: MeasurementUnits,
): string {
  const size = Number((part.diameter * (units === 'mm' ? 25.4 : 1)).toFixed(4)) + ' ' + units;
  return isDeckControl(part.kind)
    ? 'Visible ' + part.kind + ' diameter (' + size + ') is not a bore; opening unknown.'
    : 'Opening diameter unknown; no through bore exported.';
}
export function mapGeometry(g: Geometry, factor: number): Geometry {
  const coordinate = (n: number) => decimal(n * factor);
  if (g.kind === 'CIRCLE')
    return {
      kind: g.kind,
      center: [coordinate(g.center[0]), coordinate(g.center[1])],
      radius: coordinate(g.radius),
    };
  return {
    kind: g.kind,
    vertices: g.vertices.map(([x, y, b]) => [coordinate(x), coordinate(y), decimal(b)]),
  };
}
// All boundary curves are expressed counterclockwise in CAD XY, with no
// duplicated closing point. Arc segments carry the bulge on the start vertex.
export function rounded(x: number, y: number, w: number, h: number, r: number): Geometry {
  const l = x - w / 2,
    b = y - h / 2,
    right = x + w / 2,
    top = y + h / 2;
  if (r === 0)
    return {
      kind: 'LWPOLYLINE',
      vertices: [
        [l, b, 0],
        [right, b, 0],
        [right, top, 0],
        [l, top, 0],
      ],
    };
  if (w === 2 * r && h === 2 * r) return { kind: 'CIRCLE', center: [x, y], radius: r };
  if (r < EPS) throw Error('Corner radius is below DXF precision limit.');
  if ((w !== 2 * r && w - 2 * r < EPS) || (h !== 2 * r && h - 2 * r < EPS))
    throw Error('Rounded boundary is below DXF precision limit.');
  const leftCenter = w === 2 * r ? x : l + r,
    rightCenter = w === 2 * r ? x : right - r;
  const bottomCenter = h === 2 * r ? y : b + r,
    topCenter = h === 2 * r ? y : top - r;
  const vertices: Vertex[] = [
    [leftCenter, b, 0],
    [rightCenter, b, QUARTER],
    [right, bottomCenter, 0],
    [right, topCenter, QUARTER],
    [rightCenter, top, 0],
    [leftCenter, top, QUARTER],
    [l, topCenter, 0],
    [l, bottomCenter, QUARTER],
  ];
  // A stadium has a vanishing straight edge at each end. Drop that
  // edge, retaining the outgoing quarter arc rather than a zero edge.
  return {
    kind: 'LWPOLYLINE',
    vertices: vertices.filter((v, i) => {
      const next = at(vertices, (i + 1) % vertices.length);
      return v[0] !== next[0] || v[1] !== next[1];
    }),
  };
}
export function capsule(a: Point, b: Point, r: number, isSlot: boolean): Geometry {
  if (!isSlot) return { kind: 'CIRCLE', center: a, radius: r };
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    length = Math.hypot(dx, dy);
  if (length < EPS) throw Error('Slot straight segment is below DXF precision limit.');
  const nx = (dy / length) * r,
    ny = (-dx / length) * r;
  return {
    kind: 'LWPOLYLINE',
    vertices: [
      [a[0] + nx, a[1] + ny, 0],
      [b[0] + nx, b[1] + ny, 1],
      [b[0] - nx, b[1] - ny, 0],
      [a[0] - nx, a[1] - ny, 1],
    ],
  };
}

export function writeDxf<
  T extends { layer: Layer | `BLIND_${number}_${string}`; geometry: Geometry },
>(operations: T[], units: MeasurementUnits) {
  const tags: (number | string)[] = [];
  const add = (...values: (number | string)[]) => {
    tags.push(...values);
  };
  const layers = ['0', ...new Set(operations.map((op) => op.layer))];
  add(
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$ACADVER',
    1,
    'AC1015',
    9,
    '$INSUNITS',
    70,
    units === 'mm' ? 4 : 1,
    9,
    '$MEASUREMENT',
    70,
    units === 'mm' ? 1 : 0,
    9,
    '$INSBASE',
    10,
    0,
    20,
    0,
    30,
    0,
    9,
    '$LUNITS',
    70,
    2,
    9,
    '$LUPREC',
    70,
    8,
    0,
    'ENDSEC',
  );
  add(0, 'SECTION', 2, 'TABLES');
  // Minimal explicit R2000 layer table. All handles are deterministic,
  // and geometry-only entities belong to the modelspace.
  add(0, 'TABLE', 2, 'LAYER', 5, '10', 330, '0', 100, 'AcDbSymbolTable', 70, layers.length);
  for (const [index, layer] of layers.entries())
    add(
      0,
      'LAYER',
      5,
      (17 + index).toString(16).toUpperCase(),
      330,
      '10',
      100,
      'AcDbSymbolTableRecord',
      100,
      'AcDbLayerTableRecord',
      2,
      layer,
      70,
      0,
      62,
      7,
      6,
      'CONTINUOUS',
    );
  add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const records = operations.map((op, index) => {
    const handle = (256 + index).toString(16).toUpperCase(),
      g = op.geometry;
    add(0, g.kind, 5, handle, 100, 'AcDbEntity', 8, op.layer);
    if (g.kind === 'CIRCLE')
      add(100, 'AcDbCircle', 10, g.center[0], 20, g.center[1], 30, 0, 40, g.radius);
    else {
      add(100, 'AcDbPolyline', 90, g.vertices.length, 70, 1, 43, 0, 38, 0);
      for (const [x, y, bulge] of g.vertices) add(10, x, 20, y, 42, bulge);
    }
    return { ...op, handle };
  });
  add(0, 'ENDSEC', 0, 'EOF');
  return { content: tags.join('\r\n') + '\r\n', operations: records };
}

export function buildDxfPackage(
  raw: unknown,
  units: MeasurementUnits,
  options?: DxfBuildOptions,
): DxfPackage {
  if (units !== 'in' && units !== 'mm') throw Error('Unsupported DXF units.');
  const d = normalizeDesign(raw),
    p = d.panel,
    factor = units === 'mm' ? 25.4 : 1;
  const output = (value: number) => decimal(value * factor);
  const point = (x: number, y: number): Point => [x, p.depth - y];
  const through: Operation[] = [
    {
      source: { kind: 'panel' },
      label: 'Finished panel outline',
      layer: 'PANEL_OUTLINE',
      geometry: rounded(p.width / 2, p.depth / 2, p.width, p.depth, p.radius),
    },
  ];
  const blind = new Map<number, Operation[]>();
  const appendBlind = (depth: number, op: Operation) => {
    if (p.thickness - depth < EPS) throw Error('Remaining material is below DXF precision limit.');
    const existing = blind.get(depth) ?? [];
    existing.push(op);
    blind.set(depth, existing);
  };
  const omittedOpenings: DxfPackage['schedule']['omittedOpenings'] = [];
  const panel = {
    x: p.width / 2,
    y: p.depth / 2,
    width: p.width,
    height: p.depth,
    radius: p.radius,
  };
  const cuts: { label: string; a: Point; b: Point; radius: number }[] = [];
  for (const part of d.parts) {
    if (part.hole === null)
      omittedOpenings.push({
        partId: part.id,
        label: part.label,
        ...(options?.includeOmissionDetails
          ? { reason: omittedOpeningReason(part, units), operationType: 'primary-opening' }
          : {}),
      });
    else {
      const center: Point = [part.x, part.y],
        radius = part.hole / 2;
      through.push({
        source: { kind: 'opening', partId: part.id },
        label: part.label,
        layer: 'PRIMARY_OPENINGS',
        geometry: { kind: 'CIRCLE', center: point(...center), radius },
      });
      cuts.push({ label: part.label, a: center, b: center, radius });
    }
    if (part.recess) {
      const c = recessCenter(part);
      appendBlind(part.recess.depth, {
        source: { kind: 'recess', partId: part.id },
        label: part.label + ' recess',
        layer: 'BLIND_RECESSES',
        geometry: { kind: 'CIRCLE', center: point(c.x, c.y), radius: part.recess.diameter / 2 },
      });
    }
  }
  for (const mount of projectedMounts(d)) {
    const c = mountingCapsule(mount);
    const geometry = capsule(point(...c.a), point(...c.b), c.radius, !!mount.hole.slot);
    const source = { kind: 'mount' as const, partId: mount.partId, index: mount.index };
    if (mount.hole.kind === 'through') {
      through.push({ source, label: mount.label, layer: 'THROUGH_MOUNTS', geometry });
      cuts.push({ label: mount.label, ...c });
    } else
      appendBlind(mount.hole.depth, {
        source,
        label: mount.label,
        layer: 'BLIND_MOUNTS',
        geometry,
      });
  }
  for (const pocket of d.pockets ?? []) {
    appendBlind(pocket.depth, {
      source: { kind: 'pocket', pocketId: pocket.id },
      label: pocket.label,
      layer: 'BLIND_POCKETS',
      geometry: rounded(pocket.x, p.depth - pocket.y, pocket.width, pocket.height, pocket.radius),
    });
  }
  // Through cut checks deliberately use actual openings, not the larger
  // visible envelopes. A tangent or merged contour is not emitted as two
  // independent cuts. Rounded panel containment includes the end discs.
  for (const [i, c] of cuts.entries()) {
    if ([c.a, c.b].some((a) => outlineDistance(panel, a) + c.radius >= -EPS))
      throw Error(c.label + ' touches or extends beyond the panel outline.');
    for (const other of cuts.slice(i + 1))
      if (segmentDistance(c, other) <= c.radius + other.radius + EPS)
        throw Error(c.label + ' / ' + other.label + ' through cuts overlap or touch.');
  }
  const conflicts = machiningProjection(d).warnings;
  if (conflicts.length)
    throw Error(
      'Measured operation conflict: ' + at(conflicts, 0) + ' Resolve conflicts before DXF export.',
    );
  const files: DxfPackage['files'] = [],
    records: FileRecord[] = [];
  function addFile(name: string, ops: Operation[], depth: number | null): void {
    const result = writeDxf(
      ops.map((op) => ({ ...op, geometry: mapGeometry(op.geometry, factor) })),
      units,
    );
    files.push({ name, content: result.content });
    records.push({
      name,
      depthFromUnderside: depth === null ? null : output(depth),
      remainingThickness: depth === null ? null : output(p.thickness - depth),
      operations: result.operations,
    });
  }
  const depths = [...blind.keys()].map(output);
  if (new Set(depths).size !== depths.length)
    throw Error('Blind depth separation is below DXF precision limit.');
  addFile('through-' + units + '.dxf', through, null);
  [...blind.entries()]
    .sort(([a], [b]) => a - b)
    .forEach(([depth, ops], index) =>
      addFile('blind-' + String(index + 1).padStart(2, '0') + '-' + units + '.dxf', ops, depth),
    );
  const clear = clearanceReport(d, units);
  return {
    files,
    schedule: {
      version: 1,
      units,
      origin: 'front-left; X right; Y toward rear; top-view XY',
      panel: {
        width: output(p.width),
        depth: output(p.depth),
        thickness: output(p.thickness),
        cornerRadius: output(p.radius),
      },
      files: records,
      omittedOpenings,
      fabricationReview: fabricationReview(d),
      advisories: [
        ...inspectDesign(d),
        ...undersideProjection(d).warnings,
        ...plateProjection(d).warnings,
        ...(clear.summary ? [clear.summary, ...clear.warnings] : []),
      ],
      limitations: [
        'Review-only finished contours, not a qualified machine toolpath. No cutter or kerf compensation.',
        'Blind files are separate by depth from the underside; coordinates are top-view XY, not a flipped machining setup.',
        'Never merge all files into a single cutting operation. Match each filename and handle to its operation schedule.',
        'Unknown openings, hardware reference outlines, artwork, annotations and center marks are excluded.',
        'Physical fit, structural strength, material and installed clearances are not qualified.',
      ],
    },
  };
}
