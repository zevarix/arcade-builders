import {
  type Anchor,
  type Curve,
  type Outline,
  dist2,
  divide,
  edges,
  join,
  xy,
} from './outline-math-curves.mjs';
import { Geo, outlineLimit, signedArea } from './outline-math.mjs';
import { splitAtContacts } from './outline-math-intersections.mjs';

export type OutlineBoolean = 'union' | 'subtract' | 'intersect';
const eps = 1e-7;
const same = (a: Anchor, b: Anchor) => dist2(a, b) < eps * eps;
const multipart =
  'This would create a hole, separate pieces or a point contact. Keep one closed outline.';
const ambiguous = 'Move the nearly coincident edges apart and try again.';
const collapse = 'The offset would collapse or reverse an edge. Use a smaller distance.';

function checked(ps: Outline) {
  const reason = Geo.valid(ps);
  if (reason) throw Error(reason);
}

function reverse(q: Curve): Curve {
  return { a: q.d, b: q.c, c: q.b, d: q.a, line: q.line };
}
function tangentStart(q: Curve) {
  for (const p of [q.b, q.c, q.d]) {
    const dx = p.x - q.a.x,
      dy = p.y - q.a.y,
      length = Math.hypot(dx, dy);
    if (length > 1e-10) return xy(dx / length, dy / length);
  }
  throw Error(ambiguous);
}
function tangentAt(q: Curve, t: number) {
  if (t < 1) return tangentStart(divide(q, t)[1]);
  const d = tangentStart(reverse(q));
  return xy(-d.x, -d.y);
}
function dot(a: Anchor, b: Anchor) {
  return a.x * b.x + a.y * b.y;
}

// Contacts partition the source curve into open intervals that lie strictly
// inside, outside or along the other boundary. Classify at an interior point.
// A shared boundary is emitted at most once, with the first outline's winding.
function select(
  pieces: Curve[],
  other: Outline,
  op: OutlineBoolean,
  second: boolean,
  opposite: boolean,
) {
  const result: Curve[] = [],
    segments = edges(other);
  for (const q of pieces) {
    const mid = divide(q, 0.5)[1].a;
    const contact = Geo.nearest(other, mid);
    if (contact.d < eps) {
      if (second) continue;
      const otherEdge = segments[contact.index];
      if (!otherEdge || [0.25, 0.75].some((t) => Geo.nearest(other, divide(q, t)[1].a).d >= eps))
        throw Error(ambiguous);
      const alignment = dot(tangentAt(q, 0.5), tangentAt(otherEdge, contact.t));
      if (Math.abs(alignment) < 0.9999) throw Error(ambiguous);
      const sameInterior = alignment > 0 !== opposite;
      if (sameInterior !== (op === 'subtract')) result.push(q);
      continue;
    }
    const keepInside = op === 'intersect' || (second && op === 'subtract');
    if (Geo.inside(other, mid) === keepInside)
      result.push(second && opposite !== (op === 'subtract') ? reverse(q) : q);
  }
  return result;
}

function stitch(parts: Curve[]): Anchor[] {
  const first = parts.shift();
  if (!first) throw Error('This operation leaves no area. Keep a closed outline.');
  const ring = [first];
  let end = first.d;
  while (!same(first.a, end)) {
    const next = parts.filter((q) => same(q.a, end));
    const piece = next[0];
    if (!piece || next.length !== 1) throw Error(multipart);
    parts.splice(parts.indexOf(piece), 1);
    ring.push(piece);
    end = piece.d;
  }
  if (parts.length) throw Error(multipart);
  // A lens can have just two cubic arcs. Split its longer arc exactly to
  // satisfy the editor's three-anchor minimum, without moving the boundary.
  if (ring.length === 2) {
    const other = ring[1];
    const i =
      other &&
      Math.hypot(other.b.x - other.c.x, other.b.y - other.c.y) >
        Math.hypot(first.b.x - first.c.x, first.b.y - first.c.y)
        ? 1
        : 0;
    ring.splice(i, 1, ...divide(ring[i] ?? first, 0.5));
  }
  const result = ring.map((q, i) => {
    const prev = ring.at(i - 1);
    if (!prev) throw Error(multipart);
    return join(prev, q);
  });
  checked(result);
  return result;
}
export function booleanOutline(ps: Outline, operand: Outline, kind: OutlineBoolean): Anchor[] {
  checked(ps);
  checked(operand);
  const opposite = signedArea(ps) * signedArea(operand) < 0;
  const [a, b] = splitAtContacts(ps, operand);
  if (a.length + b.length > 1024) throw Error('Simplify the intersecting outlines.');
  return stitch([
    ...select(a, operand, kind, false, opposite),
    ...select(b, ps, kind, true, opposite),
  ]);
}

// Parallel to each straight edge, with signed perpendicular distance and
// miter joints. An offset of a cubic is generally not another cubic. In this
// operation alone, approximate the source with chords within 0.005 inches.
export const offsetTolerance = 0.005;
export function offsetOutline(ps: Outline, inches: number): Anchor[] {
  checked(ps);
  if (!Number.isFinite(inches) || !inches || Math.abs(inches) > 1000)
    throw Error('Enter a nonzero offset within 1000 inches.');
  const points = Geo.flatten(ps, offsetTolerance),
    side = Math.sign(signedArea(ps));
  if (points.length > outlineLimit)
    throw Error('The curved offset would need too many anchors. Simplify the curves first.');
  const directions = edges(points).map(tangentStart);
  const result = points.map((p, i) => {
    const a = directions.at(i - 1),
      b = directions[i];
    if (!a || !b) throw Error(collapse);
    const scale = 1 + dot(a, b);
    if (scale < 2 / 64)
      throw Error(
        'That sharp corner produces a miter over eight times the offset. Round or chamfer it first.',
      );
    const factor = (inches * side) / scale;
    return xy(p.x + (a.y + b.y) * factor, p.y - (a.x + b.x) * factor);
  });
  // Merely checking area is insufficient. Excessive insets can flip both
  // axes of a rectangle, leaving a smaller polygon of the original winding.
  for (const [i, q] of edges(result).entries()) {
    const direction = directions[i];
    if (!direction || dot(direction, xy(q.d.x - q.a.x, q.d.y - q.a.y)) <= eps)
      throw Error(collapse);
  }
  checked(result);
  return result;
}
