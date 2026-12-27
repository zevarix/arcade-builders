import { at, segmentDistance, type Point } from '../model.mjs';

const tolerance = 1e-7;
const center: Point = [0, 0];
function dimension(n: number) {
  if (!Number.isFinite(n) || n <= 0 || n > 120)
    throw Error('Enter positive retainer measurements within 120 in or the equivalent.');
  return n;
}

// Snap only machine roundoff between units, preserving even sub-display overhangs.
function matches(hole: number, edge: number) {
  return Math.abs(hole - edge) <= 4 * Number.EPSILON * Math.max(hole, edge);
}

// Only the measured, continuous annulus can bear on the floor. The through
// opening can remove part or all of it even when the outside spans the bore.
export function ringSupport(
  retainer: number | null,
  inner: number | null,
  outer: number | null,
  hole: number | null,
  seat: number | null,
) {
  if (inner === null || outer === null || retainer === null || hole === null || seat === null)
    return null;
  for (const n of [inner, outer, retainer, hole, seat]) dimension(n);
  if (inner >= outer || outer > retainer)
    throw Error(
      'The inner diameter must be smaller than the outer one. Keep both within the retainer.',
    );
  if (retainer >= seat - tolerance) return null;
  const bore = matches(hole, inner) ? inner : matches(hole, outer) ? outer : hole;
  const start = Math.max(bore, inner);
  const width = Math.max(0, (outer - start) / 2);
  return {
    width,
    area: (Math.PI * width * (outer + start)) / 2,
    overhang: Math.max(0, (Math.min(outer, bore) - inner) / 2),
  };
}
export function rectangularContact(width: number, height: number): Point[] {
  const x = dimension(width) / 2,
    y = dimension(height) / 2;
  return [
    [-x, -y],
    [x, -y],
    [x, y],
    [-x, y],
  ];
}
export function hexContact(flats: number): Point[] {
  const r = dimension(flats) / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, i) => [
    r * Math.cos((i * Math.PI) / 3),
    r * Math.sin((i * Math.PI) / 3),
  ]);
}
export function readOutline(raw: string, scale: number): Point[] {
  const lines = raw.trim().split(/\r?\n/);
  if (lines.length < 3 || lines.length > 32)
    throw Error('Enter 3 to 32 corners, one pair per line.');
  return lines.map((line, i) => {
    const values = line.trim().split(/\s+/);
    if (values.length !== 2 || values.some((v) => !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)))
      throw Error('Line ' + (i + 1) + ' needs two decimal coordinates separated by a space.');
    return [Number(values[0]) / scale, Number(values[1]) / scale];
  });
}

// Top view in panel coordinates. The seat is circular, so the most distant
// point of each straight edge is an endpoint. The opening needs edge distances
// AND a containment test, including for reentrant outlines.
export function checkContact(
  vertices: Point[],
  angle: number,
  pocket: { diameter: number; x: number; y: number },
  hole: number | null,
  relief: number | null = null,
) {
  if (relief !== null) dimension(relief);
  if (
    vertices.length < 3 ||
    vertices.length > 32 ||
    vertices.some((v) => v.some((n) => !Number.isFinite(n) || Math.abs(n) > 120))
  )
    throw Error('Use 3 to 32 measured corners within 120 in of the center.');
  if (!Number.isFinite(angle) || Math.abs(angle) > 360)
    throw Error('Enter a clockwise angle from −360 to 360 degrees.');
  const t = (angle * Math.PI) / 180,
    c = Math.cos(t),
    s = Math.sin(t);
  const points = vertices.map(([x, y]): Point => [x * c - y * s, x * s + y * c]);
  const edges = points.map((a, i) => ({ a, b: at(points, (i + 1) % points.length), radius: 0 }));
  let inside = false,
    nearest = Infinity,
    twiceArea = 0,
    outer = 0;
  for (const [i, edge] of edges.entries()) {
    const { a, b } = edge,
      prior = at(edges, (i + edges.length - 1) % edges.length);
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (length < tolerance) throw Error('Use distinct corners. The outline closes automatically.');
    if (
      segmentDistance({ a: b, b, radius: 0 }, prior) < tolerance ||
      segmentDistance({ a: prior.a, b: prior.a, radius: 0 }, edge) < tolerance
    )
      throw Error('Adjacent edges cannot double back.');
    for (let j = i + 2; j < edges.length; j++) {
      if (i === 0 && j === edges.length - 1) continue;
      if (segmentDistance(edge, at(edges, j)) <= tolerance)
        throw Error('Outline edges cannot touch or cross.');
    }
    if (a[1] > 0 !== b[1] > 0 && a[0] - ((b[0] - a[0]) * a[1]) / (b[1] - a[1]) > 0)
      inside = !inside;
    twiceArea += a[0] * b[1] - a[1] * b[0];
    nearest = Math.min(nearest, segmentDistance(edge, { a: center, b: center, radius: 0 }));
    outer = Math.max(outer, Math.hypot(a[0] - pocket.x, a[1] - pocket.y));
  }
  const wall = pocket.diameter / 2 - outer;
  const overlap = hole === null ? null : (inside ? nearest : -nearest) - hole / 2;
  const conflict = wall <= tolerance || overlap === null || overlap <= tolerance;
  // A continuous flat face must enclose both concentric circles. Their union
  // removes one disk from the polygon, even for a concave outer perimeter.
  let support = null;
  if (!conflict && hole !== null && relief !== null && nearest - relief / 2 > tolerance) {
    const radius = (matches(hole, relief) ? relief : Math.max(hole, relief)) / 2;
    support = {
      width: nearest - radius,
      area: Math.abs(twiceArea) / 2 - Math.PI * radius ** 2,
      overhang: radius - relief / 2,
    };
  }
  return { points, wall, overlap, conflict, support };
}
