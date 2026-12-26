import { at } from '../model.mjs';
import type { DxfPackage } from './dxf-model.mjs';

type Schedule = DxfPackage['schedule'];
type Shape = Schedule['files'][number]['operations'][number]['geometry'];
export type Axis = 'x' | 'y';
interface Span {
  start: number;
  end: number;
}
export interface SectionCut extends Span {
  label: string;
  file: string;
  handle: string;
  depth: number | null;
}
export interface Band extends Span {
  remaining: number;
}
const inchTolerance = 1e-9;

export function sectionCenter(g: Shape, axis: Axis) {
  const i = axis === 'x' ? 1 : 0;
  return g.kind === 'CIRCLE'
    ? g.center[i]
    : g.vertices.reduce((sum, v) => sum + v[i], 0) / g.vertices.length;
}

// The writer produces convex outlines in CAD coordinates, with positive
// bulges no greater than one. Intersect analytic arcs, never preview pixels.
// A line on an outer edge or tangent point does not enter the contour.
export function intersect(
  g: Shape,
  axis: Axis,
  offset: number,
  epsilon = inchTolerance,
): Span | undefined {
  const u = axis === 'x' ? 0 : 1,
    v = axis === 'x' ? 1 : 0;
  if (g.kind === 'CIRCLE') {
    const h = Math.abs(offset - g.center[v]);
    if (h >= g.radius - epsilon) return;
    const half = Math.sqrt((g.radius - h) * (g.radius + h));
    return { start: g.center[u] - half, end: g.center[u] + half };
  }
  const hits: number[] = [];
  for (const [i, a] of g.vertices.entries()) {
    const b = at(g.vertices, (i + 1) % g.vertices.length),
      bulge = a[2];
    if (bulge === 0) {
      const dv = b[v] - a[v];
      if (Math.abs(dv) <= epsilon) {
        if (Math.abs(offset - a[v]) <= epsilon) return;
        continue;
      }
      const t = (offset - a[v]) / dv;
      if (t >= 0 && t <= 1) hits.push(a[u] + t * (b[u] - a[u]));
      continue;
    }
    if (bulge < 0 || bulge > 1) throw Error('Unsupported section arc.');
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    const k = (1 - bulge * bulge) / (4 * bulge);
    const center: [number, number] = [(a[0] + b[0]) / 2 - dy * k, (a[1] + b[1]) / 2 + dx * k];
    const radius = (length * (1 + bulge * bulge)) / (4 * bulge),
      h = Math.abs(offset - center[v]);
    if (h > radius + epsilon) continue;
    // Unit conversion can move a tangent by a few ulps. Collapse
    // that point before taking a square root, which amplifies the noise.
    const d = h >= radius - epsilon ? 0 : Math.sqrt((radius - h) * (radius + h));
    for (const pos of [center[u] - d, center[u] + d]) {
      const x = axis === 'x' ? pos : offset,
        y = axis === 'x' ? offset : pos;
      // For a CCW minor arc, the arc lies to the right of the chord.
      if (dx * (y - a[1]) - dy * (x - a[0]) <= epsilon * length) hits.push(pos);
    }
  }
  const start = Math.min(...hits),
    end = Math.max(...hits);
  if (end - start > epsilon) return { start, end };
  return;
}

export function panelSection(schedule: Schedule, axis: Axis, offset: number) {
  const p = schedule.panel,
    limit = axis === 'x' ? p.depth : p.width;
  const epsilon = inchTolerance * (schedule.units === 'mm' ? 25.4 : 1);
  if (!Number.isFinite(offset) || offset <= 0 || offset >= limit)
    throw Error('Place the section strictly inside the panel.');
  let outline: Span | undefined;
  const cuts: SectionCut[] = [];
  for (const file of schedule.files) {
    for (const op of file.operations) {
      const range = intersect(op.geometry, axis, offset, epsilon);
      if (!range) continue;
      if (op.source.kind === 'panel') outline = range;
      else
        cuts.push({
          ...range,
          label: op.label,
          file: file.name,
          handle: op.handle,
          depth: file.depthFromUnderside,
        });
    }
  }
  if (!outline) throw Error('Section misses the panel. Move the line inward.');
  cuts.sort((a, b) => a.start - b.start || b.end - a.end);
  // A through bore inside a pocket is empty. Overlapping underside depths
  // share the same datum and never add together.
  const edges = [outline.start, outline.end, ...cuts.flatMap((c) => [c.start, c.end])].sort(
    (a, b) => a - b,
  );
  const bands: Band[] = [];
  for (let i = 1; i < edges.length; i++) {
    const start = at(edges, i - 1),
      end = at(edges, i);
    if (end - start <= epsilon || start < outline.start - epsilon || end > outline.end + epsilon)
      continue;
    const mid = (start + end) / 2;
    let depth = 0;
    for (const cut of cuts)
      if (mid > cut.start && mid < cut.end) depth = Math.max(depth, cut.depth ?? p.thickness);
    const remaining = Math.max(0, p.thickness - depth);
    const last = bands.at(-1);
    if (last && Math.abs(last.remaining - remaining) < epsilon) last.end = end;
    else bands.push({ start, end, remaining });
  }
  return { axis, offset, outline, cuts, bands };
}
