import { list, record } from './enclosure-input.mjs';
import {
  type Anchor,
  type Curve,
  type Handle,
  type Outline,
  chordError2,
  coefficients,
  curve,
  derivative,
  dist2,
  divide,
  edges,
  join,
  mix,
  nonzero,
  projection,
  roots,
  shifted,
  sub,
  turns,
  value,
  xy,
} from './outline-math-curves.mjs';
import { simple } from './outline-math-intersections.mjs';

export type { Anchor, Handle, Outline };
export const outlineLimit = 256;
const limit = 1000;
const complexity = 'Simplify the outline or its curves.';
function path(ps: Outline) {
  const first = ps[0];
  if (!first) return '';
  const pair = (p: Anchor) => p.x + ' ' + p.y;
  let s = 'M' + pair(first);
  for (const [i, q] of edges(ps).entries()) {
    if (!q.line) s += ' C' + pair(q.b) + ' ' + pair(q.c) + ' ' + pair(q.d);
    else if (i + 1 < ps.length) s += ' L' + pair(q.d);
  }
  return s + ' Z';
}
function split(ps: Outline, index: number, t = 0.5) {
  const out = ps.map((p) => structuredClone(p));
  const a = out[index],
    b = out[(index + 1) % out.length];
  if (!a || !b || !(t > 0 && t < 1)) return out;
  const [left, right] = divide(curve(a, b), t);
  if (!left.line) {
    a.o = sub(left.b, a);
    b.i = sub(right.c, b);
  }
  out.splice(index + 1, 0, join(left, right));
  return out;
}

// Display subdivision is independent from analytic measurement and crossing checks.
function flatten(ps: Outline, tolerance = 0.025) {
  if (!Number.isFinite(tolerance) || tolerance <= 0)
    throw Error('Use a positive drawing tolerance.');
  const result: Anchor[] = [],
    e = Math.max(1e-6, tolerance) ** 2;
  function visit(q: Curve, depth: number) {
    if (result.length >= 8192 || depth > 18) throw Error(complexity);
    if (chordError2(q) <= e) result.push(shifted(q.a));
    else {
      const [l, r] = divide(q, 0.5);
      visit(l, depth + 1);
      visit(r, depth + 1);
    }
  }
  for (const q of edges(ps)) visit(q, 0);
  return result;
}
function nearest(ps: Outline, p: Anchor) {
  let best = { index: -1, t: 0, x: 0, y: 0, d: Infinity };
  for (const [index, q] of edges(ps).entries()) {
    const take = (t: number, pt: Anchor) => {
      const d = Math.hypot(p.x - pt.x, p.y - pt.y);
      if (d < best.d) best = { index, t, x: pt.x, y: pt.y, d };
    };
    if (q.line) {
      const t = projection(p, q.a, q.d);
      take(t, mix(q.a, q.d, t));
      continue;
    }
    const { x, y } = coefficients(q),
      stationary = [0, 0, 0, 0, 0, 0];
    for (const [coord, origin] of [
      [x, p.x],
      [y, p.y],
    ] as const) {
      for (const [i, a] of coord.entries()) {
        for (const [j, b] of derivative(coord).entries()) {
          stationary[i + j] = (stationary[i + j] ?? 0) + (i ? a : a - origin) * b;
        }
      }
    }
    take(0, q.a);
    take(1, q.d);
    for (const t of roots(stationary)) take(t, xy(value(x, t), value(y, t)));
  }
  return best;
}
function bounds(ps: Outline) {
  if (!ps.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const q of edges(ps)) {
    const u = coefficients(q);
    for (const t of [0, ...turns(q)]) {
      const i = value(u.x, t),
        j = value(u.y, t);
      x = Math.min(x, i);
      y = Math.min(y, j);
      right = Math.max(right, i);
      bottom = Math.max(bottom, j);
    }
  }
  return { x, y, w: right - x, h: bottom - y };
}

// Integrate (x dy - y dx) / 2 over the original cubic segments. Moving the
// origin to the first anchor reduces cancellation for narrow, translated paths.
export function signedArea(ps: Outline) {
  const origin = ps[0];
  if (!origin) return 0;
  let total = 0;
  for (const q of edges(ps)) {
    const { x, y } = coefficients(q);
    x[0] = q.a.x - origin.x;
    y[0] = q.a.y - origin.y;
    for (const [u, v] of [
      [x, y],
      [y, x],
    ] as const) {
      const dv = derivative(v);
      for (const [i, a] of u.entries())
        for (const [j, b] of dv.entries()) total += ((u === x ? 1 : -1) * a * b) / (i + j + 1);
    }
  }
  return total / 2;
}
function area(ps: Outline) {
  return Math.abs(signedArea(ps));
}
function inside(ps: Outline, p: Anchor) {
  if (nearest(ps, p).d < 1e-8) return true;
  let hit = false;
  for (const q of edges(ps)) {
    const { a, d } = q;
    if (q.line) {
      if (a.y > p.y !== d.y > p.y && p.x < a.x + ((d.x - a.x) * (p.y - a.y)) / (d.y - a.y))
        hit = !hit;
      continue;
    }
    const { x, y } = coefficients(q);
    let start = 0;
    for (const end of [...roots(derivative(y)), 1]) {
      let lo = start,
        hi = end;
      start = end;
      const above = (lo === 0 ? a.y : value(y, lo)) > p.y;
      if (above === (hi === 1 ? d.y : value(y, hi)) > p.y) continue;
      for (let n = 0; n < 48; n++) {
        const m = (lo + hi) / 2;
        if (value(y, m) > p.y === above) lo = m;
        else hi = m;
      }
      if (value(x, (lo + hi) / 2) > p.x) hit = !hit;
    }
  }
  return hit;
}
function coordinate(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit;
}
function valid(ps: Outline) {
  if (ps.length < 3) return 'Keep at least three points.';
  if (ps.length > outlineLimit) return 'Keep up to ' + outlineLimit + ' anchors per outline.';
  for (const p of ps) {
    if (
      !coordinate(p.x) ||
      !coordinate(p.y) ||
      [p.i, p.o].some(
        (h) =>
          h !== undefined &&
          (!Array.isArray(h) || h.length !== 2 || !coordinate(h[0]) || !coordinate(h[1])),
      )
    )
      return 'Keep anchor coordinates and handle lengths within 1000 inches.';
  }
  if (edges(ps).some((q) => dist2(q.a, q.d) < 1e-12)) return 'Separate neighboring points.';
  try {
    flatten(ps, 0.002);
    if (!simple(ps)) return 'Keep the outline from crossing, folding or touching itself.';
  } catch {
    return complexity;
  }
  return area(ps) > 1e-8 ? '' : 'Enclose some area.';
}
export const Geo = { path, flatten, valid, split, nearest, bounds, inside, area };

function measured(n: unknown) {
  if (!coordinate(n)) throw Error('Enter a finite coordinate within 1000 inches.');
  return n;
}
function readHandle(v: unknown): Handle {
  const [x, y] = list(v, 2);
  return [measured(x), measured(y)];
}
// Rebuild the data at the file boundary. Reading through descriptors rejects
// accessors, holes in vectors, prototype properties and unexpected metadata.
export function readOutline(value: unknown): Anchor[] {
  const ps = list(value, outlineLimit).map((v): Anchor => {
    if (!v || typeof v !== 'object') throw Error('Expected an anchor.');
    const keys = ['x', 'y'];
    if (Object.hasOwn(v, 'i')) keys.push('i');
    if (Object.hasOwn(v, 'o')) keys.push('o');
    const fields = record(v, keys);
    const p = xy(measured(fields['x']), measured(fields['y']));
    if (keys.includes('i')) p.i = readHandle(fields['i']);
    if (keys.includes('o')) p.o = readHandle(fields['o']);
    return p;
  });
  const problem = valid(ps);
  if (problem) throw Error(problem);
  return ps;
}

// A round uses a single tangent cubic. Its radial error is below 0.16%
// for the allowed sweep of up to 120 degrees. A chamfer is an exact setback.
export function cutCorner(ps: Outline, index: number, kind: 'round' | 'chamfer', amount: number) {
  const p = ps[index],
    a = ps[(index + ps.length - 1) % ps.length],
    b = ps[(index + 1) % ps.length];
  if (!p || !a || !b || ps.length < 3) throw Error('Select a point on a closed outline.');
  if (!Number.isFinite(amount) || amount <= 0) throw Error('Enter a positive corner size.');
  if ([a.o, p.i, p.o, b.i].some(nonzero)) throw Error('Straighten both adjoining edges first.');
  const ray = (q: Anchor) => {
    const x = q.x - p.x,
      y = q.y - p.y,
      length = Math.hypot(x, y);
    if (!Number.isFinite(length) || length <= 1e-9)
      throw Error('Separate the neighboring points first.');
    return { x: x / length, y: y / length, length };
  };
  const u = ray(a),
    v = ray(b);
  const turn = Math.atan2(Math.abs(u.x * v.y - u.y * v.x), -(u.x * v.x + u.y * v.y));
  if (turn < 1e-9 || Math.PI - turn < 1e-9) throw Error('Select a corner with a bend.');
  const round = kind === 'round';
  if (round && turn > (2 * Math.PI) / 3 + 1e-12)
    throw Error('Round needs a corner of at least 60°. Try Chamfer.');
  const setback = round ? amount * Math.tan(turn / 2) : amount;
  if (setback >= Math.min(u.length, v.length) - 1e-9)
    throw Error('Use a smaller size to leave room on both edges.');
  const k = round ? ((4 * amount) / 3) * Math.tan(turn / 4) : 0;
  const tangent = (d: Anchor, handle: 'i' | 'o') => {
    const q = xy(p.x + setback * d.x, p.y + setback * d.y);
    if (round) q[handle] = [-k * d.x, -k * d.y];
    return q;
  };
  const next = ps.map((q) => structuredClone(q));
  next.splice(index, 1, tangent(u, 'o'), tangent(v, 'i'));
  return next;
}
