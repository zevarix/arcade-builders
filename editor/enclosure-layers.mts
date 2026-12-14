import { machiningProjection, mountingThickness, number, recessCenter } from '../model.mjs';
import type { Component, Design, Panel } from '../model.mjs';
import { createPanelFrame, toAssembly } from './enclosure-geometry.mjs';
import type { Bounds3, PanelFrame } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';

export interface LayerRegion {
  x: number;
  y: number;
  width: number;
  depth: number;
}
export type LayerCoverage =
  { kind: 'full' | 'unknown' | 'unsupported' } | { kind: 'rectangle'; region: LayerRegion };
export interface MeasuredLayer {
  id: string;
  label: string;
  role: 'structural-wood' | 'metal' | 'finish-adhesive' | 'artwork' | 'clear-cover' | 'other';
  thickness: number | null;
  coverage: LayerCoverage;
}
interface LayerOuterFace {
  kind: 'layer-outer';
  layerId: string;
}
export type TopFace = { kind: 'slab-top' } | LayerOuterFace;
export type BottomFace = { kind: 'slab-underside' | 'recess-floor' } | LayerOuterFace;
export type ClampRecord =
  | { partId: string; state: 'unknown' | 'absent' }
  | { partId: string; state: 'measured'; region: LayerRegion; top: TopFace; bottom: BottomFace };
export interface LayerPlan {
  sourceSha256: string;
  slabInterpretation: 'structural-slab' | 'aggregate' | 'unknown';
  construction: 'parallel-contiguous' | 'unknown' | 'unsupported';
  slabMaterial: 'wood' | 'metal' | 'plastic' | 'composite' | 'other' | 'unknown';
  // Each array starts against the original structural slab, then runs outward.
  above: MeasuredLayer[];
  below: MeasuredLayer[];
  clamps: ClampRecord[];
}
export interface LayerBoundary {
  layerId: string;
  topBelow: number;
  bottomBelow: number;
  // Conservative uncut panel-reference prism, not a machining or fitted solid.
  bounds: Bounds3 | null;
}
interface FullStack {
  status: 'measured-arithmetic' | 'unknown';
  thickness: number | null;
  boundaries: LayerBoundary[];
  message: string;
}
interface ClampReport {
  partId: string;
  status: 'measured-arithmetic' | 'unknown' | 'not-applicable' | 'conflict';
  effectiveThickness: number | null;
  structuralRemaining: number | null;
  topBelow: number | null;
  bottomBelow: number | null;
  engagedLayerIds: string[];
  message: string;
}
export interface LayerReport {
  sourceSha256: string;
  units: 'in';
  qualification: 'not-qualified';
  sourcePanelThickness: number;
  slabThickness: number | null;
  fullStack: FullStack;
  clamps: ClampReport[];
}

// Internal first-slice limits; not a published file format or fabrication limits.
const MAX_LAYERS = 16;
const EPSILON = 1e-9;

function invalid(): never {
  throw Error('Invalid or unsupported measured layer plan.');
}
function record(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const prototype: unknown = Object.getPrototypeOf(raw);
  if (prototype !== Object.prototype && prototype !== null) return invalid();
  if (Reflect.ownKeys(raw).length !== keys.length) return invalid();
  const entries: [string, unknown][] = [];
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(raw, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return invalid();
    const value: unknown = descriptor.value;
    entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}
function discriminant(raw: unknown, key: string): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const descriptor = Object.getOwnPropertyDescriptor(raw, key);
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return invalid();
  const value: unknown = descriptor.value;
  return value;
}
function list(raw: unknown, limit: number): unknown[] {
  if (!Array.isArray(raw) || raw.length > limit || Reflect.ownKeys(raw).length !== raw.length + 1)
    return invalid();
  const values: unknown[] = [];
  for (let i = 0; i < raw.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(raw, String(i));
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return invalid();
    values.push(descriptor.value as unknown);
  }
  return values;
}
function choice<T extends string>(value: unknown, allowed: readonly T[]): T {
  const match = allowed.find((item) => item === value);
  if (match === undefined) return invalid();
  return match;
}
function id(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(raw)) return invalid();
  return raw;
}
function label(raw: unknown): string {
  if (
    typeof raw !== 'string' ||
    raw.trim() !== raw ||
    !raw.length ||
    raw.length > 80 ||
    Array.from(raw).some(
      (c) => c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 127 && c.charCodeAt(0) <= 159),
    )
  )
    return invalid();
  return raw;
}
function regionOf(raw: unknown, panel: Panel): LayerRegion {
  const r = record(raw, ['x', 'y', 'width', 'depth']);
  const region = {
    x: number(r['x'], 0, panel.width, 'region X'),
    y: number(r['y'], 0, panel.depth, 'region Y'),
    width: number(r['width'], 0.0001, panel.width, 'region width'),
    depth: number(r['depth'], 0.0001, panel.depth, 'region depth'),
  };
  if (
    region.x + region.width > panel.width + EPSILON ||
    region.y + region.depth > panel.depth + EPSILON
  )
    throw Error('Measured region exceeds the panel reference rectangle.');
  return region;
}
function coverageOf(raw: unknown, panel: Panel): LayerCoverage {
  const kind = choice(discriminant(raw, 'kind'), [
    'full',
    'unknown',
    'unsupported',
    'rectangle',
  ] as const);
  if (kind === 'rectangle') {
    const r = record(raw, ['kind', 'region']);
    return { kind, region: regionOf(r['region'], panel) };
  }
  record(raw, ['kind']);
  return { kind };
}
function layerOf(raw: unknown, panel: Panel): MeasuredLayer {
  const r = record(raw, ['id', 'label', 'role', 'thickness', 'coverage']);
  return {
    id: id(r['id']),
    label: label(r['label']),
    role: choice(r['role'], [
      'structural-wood',
      'metal',
      'finish-adhesive',
      'artwork',
      'clear-cover',
      'other',
    ] as const),
    thickness:
      r['thickness'] === null ? null : number(r['thickness'], 0.0001, 4, 'layer thickness'),
    coverage: coverageOf(r['coverage'], panel),
  };
}
function layerFace(raw: unknown, layers: readonly MeasuredLayer[]): LayerOuterFace {
  const r = record(raw, ['kind', 'layerId']),
    layerId = id(r['layerId']);
  if (!layers.some((layer) => layer.id === layerId))
    throw Error('Unknown or wrong-side engagement layer.');
  return { kind: 'layer-outer', layerId };
}
function topFace(raw: unknown, above: readonly MeasuredLayer[]): TopFace {
  const kind = choice(discriminant(raw, 'kind'), ['slab-top', 'layer-outer'] as const);
  if (kind === 'layer-outer') return layerFace(raw, above);
  record(raw, ['kind']);
  return { kind };
}
function bottomFace(raw: unknown, below: readonly MeasuredLayer[]): BottomFace {
  const kind = choice(discriminant(raw, 'kind'), [
    'slab-underside',
    'recess-floor',
    'layer-outer',
  ] as const);
  if (kind === 'layer-outer') return layerFace(raw, below);
  record(raw, ['kind']);
  return { kind };
}
function clampOf(
  raw: unknown,
  design: Design,
  above: MeasuredLayer[],
  below: MeasuredLayer[],
): ClampRecord {
  const state = choice(discriminant(raw, 'state'), ['measured', 'unknown', 'absent'] as const);
  const r = record(
    raw,
    state === 'measured' ? ['partId', 'state', 'region', 'top', 'bottom'] : ['partId', 'state'],
  );
  const partId = id(r['partId']);
  if (!design.parts.some((part) => part.id === partId))
    throw Error('Unknown clamp control identity.');
  if (state !== 'measured') return { partId, state };
  return {
    partId,
    state,
    region: regionOf(r['region'], design.panel),
    top: topFace(r['top'], above),
    bottom: bottomFace(r['bottom'], below),
  };
}
function unique(values: readonly string[]): void {
  if (new Set(values).size !== values.length)
    throw Error('Duplicate measured layer or clamp identity.');
}

// Accept only a plan tied to the exact frozen controller snapshot. This is a
// separate internal calculation input, not an extension to enclosure JSON v1.
export function validateLayerPlan(doc: EnclosureDocument, raw: unknown): LayerPlan {
  const r = record(raw, [
    'sourceSha256',
    'slabInterpretation',
    'construction',
    'slabMaterial',
    'above',
    'below',
    'clamps',
  ]);
  if (r['sourceSha256'] !== doc.source.sha256)
    throw Error('Layer plan source snapshot does not match.');
  const design = doc.source.design;
  const above = list(r['above'], MAX_LAYERS).map((raw) => layerOf(raw, design.panel));
  const below = list(r['below'], MAX_LAYERS).map((raw) => layerOf(raw, design.panel));
  if (above.length + below.length > MAX_LAYERS) throw Error('Too many measured layers.');
  unique(['slab', ...above.map((l) => l.id), ...below.map((l) => l.id)]);
  const clamps = list(r['clamps'], 100).map((raw) => clampOf(raw, design, above, below));
  unique(clamps.map((c) => c.partId));
  return {
    sourceSha256: doc.source.sha256,
    slabInterpretation: choice(r['slabInterpretation'], [
      'structural-slab',
      'aggregate',
      'unknown',
    ] as const),
    construction: choice(r['construction'], [
      'parallel-contiguous',
      'unknown',
      'unsupported',
    ] as const),
    slabMaterial: choice(r['slabMaterial'], [
      'wood',
      'metal',
      'plastic',
      'composite',
      'other',
      'unknown',
    ] as const),
    above,
    below,
    clamps,
  };
}

function corners(region: LayerRegion): { x: number; y: number }[] {
  return [region.x, region.x + region.width].flatMap((x) =>
    [region.y, region.y + region.depth].map((y) => ({ x, y })),
  );
}
function roundedDistance(
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  width: number,
  depth: number,
  radius: number,
): number {
  const qx = Math.abs(x - centerX) - (width / 2 - radius),
    qy = Math.abs(y - centerY) - (depth / 2 - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}
function insidePanel(region: LayerRegion, panel: Panel): boolean {
  return corners(region).every(
    (p) =>
      roundedDistance(
        p.x,
        p.y,
        panel.width / 2,
        panel.depth / 2,
        panel.width,
        panel.depth,
        panel.radius,
      ) <= EPSILON,
  );
}
function contains(outer: LayerRegion, inner: LayerRegion): boolean {
  return (
    inner.x >= outer.x - EPSILON &&
    inner.y >= outer.y - EPSILON &&
    inner.x + inner.width <= outer.x + outer.width + EPSILON &&
    inner.y + inner.depth <= outer.y + outer.depth + EPSILON
  );
}
function disjoint(a: LayerRegion, b: LayerRegion): boolean {
  return (
    a.x + a.width < b.x - EPSILON ||
    b.x + b.width < a.x - EPSILON ||
    a.y + a.depth < b.y - EPSILON ||
    b.y + b.depth < a.y - EPSILON
  );
}
type CoverageResult = 'covered' | 'disjoint' | 'unknown';
function coverageAt(coverage: LayerCoverage, region: LayerRegion): CoverageResult {
  if (coverage.kind === 'full') return 'covered';
  if (coverage.kind !== 'rectangle') return 'unknown';
  if (contains(coverage.region, region)) return 'covered';
  if (disjoint(coverage.region, region)) return 'disjoint';
  return 'unknown';
}
function knownConstruction(plan: LayerPlan): boolean {
  return (
    plan.slabInterpretation === 'structural-slab' && plan.construction === 'parallel-contiguous'
  );
}
function boundary(
  layerId: string,
  topBelow: number,
  bottomBelow: number,
  panel: Panel,
  frame: PanelFrame | null,
): LayerBoundary {
  let bounds: Bounds3 | null = null;
  if (frame) {
    const points = corners({ x: 0, y: 0, width: panel.width, depth: panel.depth }).flatMap((p) =>
      [topBelow, bottomBelow].map((belowTop) => toAssembly(frame, { ...p, belowTop })),
    );
    bounds = {
      min: {
        x: Math.min(...points.map((p) => p.x)),
        y: Math.min(...points.map((p) => p.y)),
        z: Math.min(...points.map((p) => p.z)),
      },
      max: {
        x: Math.max(...points.map((p) => p.x)),
        y: Math.max(...points.map((p) => p.y)),
        z: Math.max(...points.map((p) => p.z)),
      },
    };
  }
  return { layerId, topBelow, bottomBelow, bounds };
}
function unknownStack(message: string): FullStack {
  return { status: 'unknown', thickness: null, boundaries: [], message };
}
function fullStack(doc: EnclosureDocument, plan: LayerPlan): FullStack {
  if (!knownConstruction(plan))
    return unknownStack(
      'Confirm the original panel as one structural slab and a contiguous parallel stack.',
    );
  const panel = doc.source.design.panel;
  const frame = doc.pose ? createPanelFrame(panel.depth, doc.pose) : null;
  let top = 0,
    bottom = panel.thickness;
  const boundaries = [boundary('slab', top, bottom, panel, frame)];
  for (const layer of plan.above) {
    if (layer.thickness === null || layer.coverage.kind !== 'full')
      return unknownStack(
        'Whole-stack thickness requires measured thickness and full coverage for every layer.',
      );
    const next = top - layer.thickness;
    boundaries.unshift(boundary(layer.id, next, top, panel, frame));
    top = next;
  }
  for (const layer of plan.below) {
    if (layer.thickness === null || layer.coverage.kind !== 'full')
      return unknownStack(
        'Whole-stack thickness requires measured thickness and full coverage for every layer.',
      );
    const next = bottom + layer.thickness;
    boundaries.push(boundary(layer.id, bottom, next, panel, frame));
    bottom = next;
  }
  return {
    status: 'measured-arithmetic',
    thickness: bottom - top,
    boundaries,
    message:
      'Nominal full parallel stack; original slab machining datum preserved. Local clamp thickness and physical fit are separate.',
  };
}

// Every layer between the slab and selected outer face must cover the entire
// engagement footprint. An unselected outer layer must be demonstrably absent
// from that footprint; an unmodeled hole cannot expose an assumed face.
function sideThickness(
  layers: readonly MeasuredLayer[],
  face: TopFace | BottomFace,
  region: LayerRegion,
): { thickness: number; ids: string[] } | null {
  const last = face.kind === 'layer-outer' ? layers.findIndex((l) => l.id === face.layerId) : -1;
  let thickness = 0;
  const ids: string[] = [];
  for (const [i, layer] of layers.entries()) {
    const coverage = coverageAt(layer.coverage, region);
    if (i <= last) {
      if (coverage !== 'covered' || layer.thickness === null) return null;
      thickness += layer.thickness;
      ids.push(layer.id);
    } else if (coverage !== 'disjoint') return null;
  }
  return { thickness, ids };
}
function recessRegion(part: Component): LayerRegion | null {
  if (!part.recess) return null;
  const center = recessCenter(part),
    diameter = part.recess.diameter;
  return {
    x: center.x - diameter / 2,
    y: center.y - diameter / 2,
    width: diameter,
    depth: diameter,
  };
}
function noClamp(partId: string, status: ClampReport['status'], message: string): ClampReport {
  return {
    partId,
    status,
    effectiveThickness: null,
    structuralRemaining: null,
    topBelow: null,
    bottomBelow: null,
    engagedLayerIds: [],
    message,
  };
}
type Projection = ReturnType<typeof machiningProjection>;
function clampReport(
  design: Design,
  part: Component,
  plan: LayerPlan,
  projection: Projection,
): ClampReport {
  const entry = plan.clamps.find((c) => c.partId === part.id);
  const unknown = (message: string) => noClamp(part.id, 'unknown', message);
  if (!entry) return unknown('Measured engagement faces and clamp footprint are not supplied.');
  if (entry.state !== 'measured')
    return entry.state === 'absent'
      ? noClamp(part.id, 'not-applicable', 'No clamp path declared for this control.')
      : unknown('Measured engagement faces and clamp footprint are not supplied.');
  if (!knownConstruction(plan))
    return unknown('Structural slab identity or contiguous parallel construction is unconfirmed.');
  if (projection.affected.has(part.id))
    return noClamp(
      part.id,
      'conflict',
      'Existing slab machining operations conflict; local thickness withheld.',
    );
  const { region, top, bottom } = entry;
  const panel = design.panel;
  const hole = part.hole;
  if (hole === null) return unknown('The source opening is unknown.');
  if (
    !insidePanel(region, panel) ||
    !contains(region, { x: part.x - hole / 2, y: part.y - hole / 2, width: hole, depth: hole })
  )
    return unknown(
      'The measured engagement footprint must contain the known opening and remain within the slab outline.',
    );
  const upper = sideThickness(plan.above, top, region),
    lower = sideThickness(plan.below, bottom, region);
  if (!upper || !lower)
    return unknown(
      'Layer thickness, complete local coverage or exposed engagement faces are unverified.',
    );
  const ownRecess = recessRegion(part),
    shared = projection.coverage.get(part.id);
  // Conservative overlap with all other blind recess regions: do not infer a
  // uniform floor from a center point, or reuse a nearby pocket by assumption.
  const floor = bottom.kind === 'recess-floor';
  if (floor) {
    if (!ownRecess && !shared)
      return unknown('No measured recess floor is associated with this control.');
    if (ownRecess) {
      const radius = ownRecess.width / 2,
        center = recessCenter(part);
      if (
        !corners(region).every((p) => Math.hypot(p.x - center.x, p.y - center.y) < radius - EPSILON)
      )
        return unknown(
          'The engagement footprint is not fully contained by the measured circular recess floor.',
        );
    } else if (
      shared &&
      !corners(region).every(
        (p) =>
          roundedDistance(
            p.x,
            p.y,
            shared.x,
            shared.y,
            shared.width,
            shared.height,
            shared.radius,
          ) < -EPSILON,
      )
    )
      return unknown(
        'The engagement footprint is not fully contained by the measured shared pocket floor.',
      );
  }
  for (const other of design.parts) {
    const r = recessRegion(other);
    if (r && !(floor && other.id === part.id) && !disjoint(region, r))
      return unknown(
        'The engagement footprint may cross another recess or an unmodeled transition.',
      );
  }
  for (const pocket of design.pockets ?? []) {
    if (floor && !ownRecess && shared?.id === pocket.id) continue;
    const r = {
      x: pocket.x - pocket.width / 2,
      y: pocket.y - pocket.height / 2,
      width: pocket.width,
      depth: pocket.height,
    };
    if (!disjoint(region, r))
      return unknown(
        'The engagement footprint may cross a blind pocket or an unmodeled transition.',
      );
  }
  const remaining = mountingThickness(design, part, projection);
  if (remaining === null)
    return noClamp(
      part.id,
      'conflict',
      'Existing slab machining operations conflict; local thickness withheld.',
    );
  const structuralRemaining = floor ? remaining : panel.thickness;
  const topBelow = -upper.thickness,
    bottomBelow = structuralRemaining + lower.thickness;
  return {
    partId: part.id,
    status: 'measured-arithmetic',
    effectiveThickness: bottomBelow - topBelow,
    structuralRemaining,
    topBelow,
    bottomBelow,
    engagedLayerIds: [...upper.ids].reverse().concat(lower.ids),
    message:
      'Measured engagement path arithmetic only; verify actual contact surfaces, openings, material, hardware and strength.',
  };
}

export function analyzeLayerStack(doc: EnclosureDocument, raw: unknown): LayerReport {
  const plan = validateLayerPlan(doc, raw),
    design = doc.source.design;
  const projection = machiningProjection(design);
  return {
    sourceSha256: doc.source.sha256,
    units: 'in',
    qualification: 'not-qualified',
    sourcePanelThickness: design.panel.thickness,
    slabThickness: plan.slabInterpretation === 'structural-slab' ? design.panel.thickness : null,
    fullStack: fullStack(doc, plan),
    clamps: design.parts.map((part) => clampReport(design, part, plan, projection)),
  };
}
