import { el } from './dom.mjs';
import type { StandGeometry, StandPart, StandRole } from './display-stand-geometry.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { positioned } from './enclosure-service.mjs';
import type { Part } from './equipment-geometry.mjs';
import type { EquipmentView } from './equipment-view.mjs';

const FACES: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 2, 3],
  [4, 7, 6, 5],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0],
];

// Physical steel, powder-coat, and shroud colors kept separate from UI theme tokens.
const PALETTE: Record<StandRole, readonly [string, string, string, string]> = {
  post: ['#3c4858', '#556478', '#2e3846', '#121923'],
  base: ['#333e4d', '#4a586b', '#26303d', '#101720'],
  attachment: ['#516072', '#68788c', '#3e4b5c', '#141d28'],
  bracket: ['#69727e', '#808a97', '#525b66', '#17202c'],
  cover: ['#626b73', '#757f88', '#4d565e', '#1d242b'],
  service: ['var(--amber)', 'var(--amber)', 'var(--amber)', 'var(--amber)'],
};

export function isStandPart(part: Part): part is StandPart {
  return part.owner === 'stand' && 'standRole' in part;
}

export function standShape(part: StandPart, points: Point3[]): SVGGElement {
  const palette = PALETTE[part.standRole];
  const space = part.role === 'space';
  const label = part.reference ? part.label + ' · reference only' : part.label;
  const group = el('g', {
    'data-gear': 'stand',
    'data-role': part.role,
    'data-stand-role': part.standRole,
    'data-stand-structural': String(part.structural),
    ...(part.reference ? { 'data-stand-reference': 'true' } : {}),
    role: 'group',
    'aria-label': label,
    'pointer-events': 'visiblePainted',
    style: 'cursor:pointer',
  });
  group.append(el('title', {}, label));
  const polygons = FACES.map((indices, index) => {
    const ps = indices.flatMap((i) => points[i] ?? []);
    const fill = space
      ? palette[0]
      : index === 0 || index === 1
        ? palette[0]
        : index === 2
          ? palette[1]
          : palette[2];
    const face = el('polygon', {
      points: ps.map((p) => p.x + ',' + p.y).join(' '),
      fill,
      stroke: palette[3],
      'stroke-width': space ? 0.9 : part.reference ? 1.15 : 0.9,
      'stroke-linejoin': 'round',
      ...(space
        ? { 'stroke-dasharray': '4 3', 'fill-opacity': 0.12 }
        : part.reference
          ? { 'stroke-dasharray': '5 3', 'fill-opacity': 0.42 }
          : {}),
    });
    return { face, depth: ps.reduce((n, p) => n + p.z, 0) / (ps.length || 1) };
  });
  for (const row of polygons.sort((a, b) => a.depth - b.depth)) group.append(row.face);
  return group;
}

export function standRoute(
  route: Point3[],
  project: (p: Point3) => Point3,
  reference: boolean,
): SVGGElement | null {
  if (route.length < 2) return null;
  const projected = route.map(project);
  const coords = projected.map((p) => p.x + ',' + p.y).join(' ');
  const label = 'Stand cable route' + (reference ? ' · reference only' : '');
  const group = el('g', {
    'data-stand-route': 'true',
    ...(reference ? { 'data-stand-reference': 'true' } : {}),
    role: 'group',
    'aria-label': label,
    'pointer-events': 'none',
  });
  group.append(
    el('title', {}, label),
    el('polyline', {
      points: coords,
      fill: 'none',
      stroke: '#101720',
      'stroke-width': 3.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.55,
    }),
    el('polyline', {
      points: coords,
      fill: 'none',
      stroke: '#35a8c4',
      'stroke-width': 1.9,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      ...(reference ? { 'stroke-dasharray': '5 3' } : {}),
    }),
  );
  for (const end of [projected[0], projected.at(-1)]) {
    if (!end) continue;
    group.append(
      el('circle', {
        cx: end.x,
        cy: end.y,
        r: 2.6,
        fill: '#35a8c4',
        stroke: '#101720',
        'stroke-width': 1,
      }),
    );
  }
  return group;
}

interface SortRow {
  p: Part;
  world: Point3[];
  depth: number;
  drawn: SVGGElement;
  minSX: number;
  maxSX: number;
  minSY: number;
  maxSY: number;
}

interface Axis {
  nx: number;
  ny: number;
  nz: number;
  vn: number;
}

function spanOn(points: Point3[], a: Axis): [number, number] {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of points) {
    const v = p.x * a.nx + p.y * a.ny + p.z * a.nz;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

function compareOverlap(a: SortRow, b: SortRow, axes: readonly Axis[]): number {
  if (
    a.maxSX <= b.minSX + 1e-4 ||
    b.maxSX <= a.minSX + 1e-4 ||
    a.maxSY <= b.minSY + 1e-4 ||
    b.maxSY <= a.minSY + 1e-4
  )
    return 0;
  let vote = 0;
  for (const axis of axes) {
    const [aLo, aHi] = spanOn(a.world, axis);
    const [bLo, bHi] = spanOn(b.world, axis);
    let dir = 0;
    if (aHi <= bLo + 1e-5) dir = axis.vn > 0 ? -1 : 1;
    else if (bHi <= aLo + 1e-5) dir = axis.vn > 0 ? 1 : -1;
    if (!dir) continue;
    if (vote && vote !== dir) return 0;
    vote = dir;
  }
  return vote;
}

// Painter's ordering using 3D separating planes gated on 2D screen overlap so tall
// posts and high tilted screens never invert occlusion during oblique rear/front orbits.
function orderExternal(rows: SortRow[], vx: number, vy: number, vz: number): SortRow[] {
  const axes: Axis[] = [];
  const addAxis = (nx: number, ny: number, nz: number) => {
    const vn = vx * nx + vy * ny + vz * nz;
    if (Math.abs(vn) > 1e-7) axes.push({ nx, ny, nz, vn });
  };
  addAxis(1, 0, 0);
  addAxis(0, 1, 0);
  addAxis(0, 0, 1);
  const tilts = new Set<number>();
  for (const row of rows) {
    if (Math.abs(row.p.tilt) > 1e-6 && !tilts.has(row.p.tilt)) {
      tilts.add(row.p.tilt);
      const rad = (row.p.tilt * Math.PI) / 180;
      const c = Math.cos(rad),
        s = Math.sin(rad);
      addAxis(0, c, s);
      addAxis(0, -s, c);
    }
  }
  const n = rows.length;
  const after: number[][] = Array.from({ length: n }, () => []);
  const indeg = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const ri = rows[i];
    if (!ri) continue;
    for (let j = i + 1; j < n; j++) {
      const rj = rows[j];
      if (!rj) continue;
      const cmp = compareOverlap(ri, rj, axes);
      if (cmp < 0) {
        after[i]?.push(j);
        indeg[j] = (indeg[j] ?? 0) + 1;
      } else if (cmp > 0) {
        after[j]?.push(i);
        indeg[i] = (indeg[i] ?? 0) + 1;
      }
    }
  }
  const done = new Array<boolean>(n).fill(false);
  const ordered: SortRow[] = [];
  for (let step = 0; step < n; step++) {
    let pick = -1;
    for (let i = 0; i < n; i++) {
      const row = rows[i];
      if (done[i] || (indeg[i] ?? 0) > 0 || !row) continue;
      const best = pick >= 0 ? rows[pick] : undefined;
      if (!best || row.depth < best.depth) pick = i;
    }
    if (pick < 0) {
      for (let i = 0; i < n; i++) {
        const row = rows[i];
        if (done[i] || !row) continue;
        const best = pick >= 0 ? rows[pick] : undefined;
        if (!best || row.depth < best.depth) pick = i;
      }
    }
    const chosen = rows[pick];
    if (!chosen) break;
    done[pick] = true;
    ordered.push(chosen);
    for (const next of after[pick] ?? []) indeg[next] = Math.max(0, (indeg[next] ?? 0) - 1);
  }
  return ordered;
}

export interface ExternalDrawOptions {
  parts: readonly Part[];
  stand: StandGeometry;
  datum: Point3 | null;
  shellHeight: number;
  view: EquipmentView;
  project: (p: Point3) => Point3;
  after?: boolean | undefined;
  shapePart: (part: Part, points: Point3[]) => SVGGElement;
  attachDefs: (group: SVGGElement) => void;
}

export function drawExternalEquipment({
  parts,
  stand,
  datum,
  shellHeight,
  view,
  project,
  after,
  shapePart,
  attachDefs,
}: ExternalDrawOptions): SVGGElement | null {
  const showRoute = stand.active && stand.route.length >= 2 && !view.hidden.has('stand');
  const showDatum = !!datum && view.spaces && !view.hidden.has('display');
  if (!parts.length && !showRoute && !showDatum) return null;

  const origin = project({ x: 0, y: 0, z: 0 });
  const vx = project({ x: 1, y: 0, z: 0 }).z - origin.z;
  const vy = project({ x: 0, y: 1, z: 0 }).z - origin.z;
  const vz = project({ x: 0, y: 0, z: 1 }).z - origin.z;
  const rearView = vy < -1e-7;
  const topView = Math.abs(vy) <= 1e-7 && vz > 1e-7;

  const include = (pts: readonly Point3[]) => {
    if (after === undefined) return true;
    if (rearView) return after;
    if (topView) {
      let maxZ = -Infinity;
      for (const p of pts) if (p.z > maxZ) maxZ = p.z;
      return maxZ > shellHeight + 1e-6 ? after : !after;
    }
    if (vz > 1e-7) {
      let minZ = Infinity;
      for (const p of pts) if (p.z < minZ) minZ = p.z;
      if (minZ >= shellHeight - 1e-6) return after;
    }
    return !after;
  };

  const selected = parts.filter((p) => include(p.points));
  const routeIncluded = showRoute && include(stand.route);
  const datumIncluded = showDatum && datum !== null && include([datum]);
  if (!selected.length && !routeIncluded && !datumIncluded) return null;

  const g = el('g', {
    'data-equipment': 'true',
    'data-equipment-layer': after === undefined ? 'external' : after ? 'front' : 'rear',
  });
  attachDefs(g);

  const rows: SortRow[] = selected.map((p) => {
    const path = p.travel;
    const world =
      path && view.move === p.owner
        ? p.points.map((v) => positioned(v, path, view.travel))
        : p.points;
    const screen = world.map(project);
    const depth = screen.reduce((n, v) => n + v.z, 0) / (screen.length || 1);
    let minSX = Infinity,
      maxSX = -Infinity,
      minSY = Infinity,
      maxSY = -Infinity;
    for (const s of screen) {
      if (s.x < minSX) minSX = s.x;
      if (s.x > maxSX) maxSX = s.x;
      if (s.y < minSY) minSY = s.y;
      if (s.y > maxSY) maxSY = s.y;
    }
    const drawn = isStandPart(p) ? standShape(p, screen) : shapePart(p, screen);
    return { p, world, depth, drawn, minSX, maxSX, minSY, maxSY };
  });

  const rails = rows.filter((r) => r.p.role === 'cover');
  if (rails.length) {
    const depth = rails.reduce((sum, r) => sum + r.depth, 0) / rails.length;
    for (const rail of rails) rail.depth = depth;
  }

  const glass = rows.find((r) => r.p.role === 'image');
  const sorted = orderExternal(
    rows.filter((r) => r.p.role !== 'image'),
    vx,
    vy,
    vz,
  );
  const routeRef = stand.incomplete || stand.parts.some((p) => p.role !== 'space' && p.reference);
  const routeEl = routeIncluded ? standRoute(stand.route, project, routeRef) : null;
  const routeBehindDisplay = after !== undefined && !rearView && !view.inside;
  let routeAppended = false;
  for (const r of sorted) {
    if (routeEl && routeBehindDisplay && !routeAppended && r.p.role === 'body') {
      g.append(routeEl);
      routeAppended = true;
    }
    g.append(r.drawn);
    if (r.p.role === 'body' && glass && glass.depth > r.depth + 1e-7) g.append(glass.drawn);
  }
  if (routeEl && !routeAppended) g.append(routeEl);
  if (datumIncluded && datum) {
    const { x, y } = project(datum);
    g.append(
      el('circle', {
        cx: x,
        cy: y,
        r: 5,
        fill: 'var(--ground)',
        stroke: 'var(--amber)',
        'stroke-width': 2,
        'data-mount-datum': true,
      }),
    );
  }
  return g;
}
