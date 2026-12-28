import {
  type Anchor,
  type Curve,
  type Outline,
  chordError2,
  dist2,
  divide,
  edges,
  mix,
  portion,
  projection,
  turns,
} from './outline-math-curves.mjs';

// Measurements in inches. Subdivide at every X and Y extremum. Each resulting
// arc is monotone in both coordinates and fits its endpoint rectangle.
const eps = 1e-8;
interface Arc {
  q: Curve;
  edge: number;
  lo: number;
  hi: number;
}
interface Hit {
  t: number;
  u: number;
}
function monotone(ps: Outline) {
  const result: Arc[] = [];
  for (const [edge, q] of edges(ps).entries()) {
    let lo = 0;
    for (const hi of [...turns(q), 1]) {
      if (hi - lo < 1e-12 || (hi < 1 && 1 - hi < 1e-12)) continue;
      result.push({ q: portion(q, lo, hi), edge, lo, hi });
      lo = hi;
    }
  }
  return result;
}
function left(a: number, b: number, c: number, d: number) {
  return Math.max(a, b) < Math.min(c, d) - eps || Math.max(c, d) < Math.min(a, b) - eps;
}
function apart(a: Curve, b: Curve) {
  return left(a.a.x, a.d.x, b.a.x, b.d.x) || left(a.a.y, a.d.y, b.a.y, b.d.y);
}
function same(a: Anchor, b: Anchor) {
  return dist2(a, b) < eps * eps;
}
function matching(a: Curve, b: Curve) {
  if (same(a.a, b.a) && same(a.b, b.b) && same(a.c, b.c) && same(a.d, b.d)) return 1;
  if (same(a.a, b.d) && same(a.b, b.c) && same(a.c, b.b) && same(a.d, b.a)) return -1;
  return 0;
}
// Convert a chord fraction back into a parameter of a monotone cubic. Even a
// straight-looking cubic can have very nonuniform speed along that chord.
function local(q: Curve, t: number) {
  if (q.line || t <= 0 || t >= 1) return t;
  const k = Math.abs(q.a.x - q.d.x) > Math.abs(q.a.y - q.d.y) ? 'x' : 'y';
  const level = q.a[k] + t * (q.d[k] - q.a[k]),
    forward = q.d[k] > q.a[k];
  let a = 0,
    b = 1;
  for (let i = 0; i < 46; i++) {
    const m = (a + b) / 2,
      s = 1 - m;
    const v = s * s * s * q.a[k] + 3 * s * m * (s * q.b[k] + m * q.c[k]) + m * m * m * q.d[k];
    if (v < level === forward) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
function chords(a: Curve, b: Curve, hit: (t: number, u: number) => void) {
  const x = a.d.x - a.a.x,
    y = a.d.y - a.a.y,
    w = b.d.x - b.a.x,
    h = b.d.y - b.a.y;
  const dx = b.a.x - a.a.x,
    dy = b.a.y - a.a.y,
    d = x * h - y * w;
  if (d !== 0) {
    const t = (dx * h - dy * w) / d,
      u = (dx * y - dy * x) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      hit(local(a, t), local(b, u));
      if (Math.abs(d) > 1e-12 * Math.hypot(x, y) * Math.hypot(w, h)) return;
    }
  }
  // Point contacts and the ends of collinear overlaps both split the boundary.
  for (const i of [0, 1]) {
    const p = i ? a.d : a.a,
      q = i ? b.d : b.a;
    const u = projection(p, b.a, b.d),
      t = projection(q, a.a, a.d);
    if (same(p, mix(b.a, b.d, u))) hit(i, local(b, u));
    if (same(q, mix(a.a, a.d, t))) hit(local(a, t), i);
  }
}
function bisect(q: Arc): [Arc, Arc] {
  const [a, b] = divide(q.q, 0.5),
    mid = (q.lo + q.hi) / 2;
  return [
    { ...q, q: a, hi: mid },
    { ...q, q: b, lo: mid },
  ];
}
function intersections() {
  let work = 0;
  const visit = (a: Arc, b: Arc, emit: (h: Hit) => void, depth: number): void => {
    if (apart(a.q, b.q)) return;
    if (++work > 120000 || depth > 60)
      throw Error('Separate nearly coincident edges or simplify the curves.');
    const sameDirection = matching(a.q, b.q);
    if (sameDirection) {
      emit({ t: a.lo, u: sameDirection === 1 ? b.lo : b.hi });
      emit({ t: a.hi, u: sameDirection === 1 ? b.hi : b.lo });
      return;
    }
    const w = chordError2(a.q),
      h = chordError2(b.q);
    if (Math.max(w, h) < 1e-18) {
      chords(a.q, b.q, (t, u) =>
        emit({ t: a.lo + t * (a.hi - a.lo), u: b.lo + u * (b.hi - b.lo) }),
      );
    } else if (w > h) {
      for (const piece of bisect(a)) visit(piece, b, emit, depth + 1);
    } else {
      for (const piece of bisect(b)) visit(a, piece, emit, depth + 1);
    }
  };
  return (a: Arc, b: Arc, emit: (h: Hit) => void) => visit(a, b, emit, 0);
}
export function simple(ps: Outline) {
  const arcs = monotone(ps),
    visit = intersections();
  for (const [i, a] of arcs.entries()) {
    for (let j = i + 1; j < arcs.length; j++) {
      const b = arcs[j];
      if (!b) continue;
      let ok = true;
      visit(a, b, ({ t, u }) => {
        if (i + 1 === j && Math.abs(t - a.hi) < 1e-9 && Math.abs(u - b.lo) < 1e-9) return;
        if (
          i === 0 &&
          j === arcs.length - 1 &&
          Math.abs(t - a.lo) < 1e-9 &&
          Math.abs(u - b.hi) < 1e-9
        )
          return;
        ok = false;
      });
      if (!ok) return false;
    }
  }
  return true;
}

// Detect trim contacts without replacing the cubic with a display polygon.
export function outlinesTouch(left: Outline, right: Outline) {
  const a = monotone(left),
    b = monotone(right),
    visit = intersections();
  for (const p of a)
    for (const q of b) {
      let hit = false;
      visit(p, q, () => {
        hit = true;
      });
      if (hit) return true;
    }
  return false;
}

// Split each path in the original parameter space. Subsequent Boolean
// selection can retain unsampled curves, including partial cubic arcs.
export function splitAtContacts(left: Outline, right: Outline) {
  const a = monotone(left),
    b = monotone(right),
    visit = intersections();
  const cutsA = left.map(() => [0, 1]),
    cutsB = right.map(() => [0, 1]);
  let count = 0;
  for (const p of a)
    for (const q of b)
      visit(p, q, ({ t, u }) => {
        if (++count > 4096) throw Error('Simplify the intersecting outlines.');
        cutsA[p.edge]?.push(t);
        cutsB[q.edge]?.push(u);
      });
  function pieces(ps: Outline, cuts: number[][]) {
    const result: Curve[] = [];
    for (const [i, q] of edges(ps).entries()) {
      const positions = cuts[i];
      if (!positions) continue;
      let lo = 0;
      for (const hi of positions.sort((a, b) => a - b)) {
        if (hi - lo < 1e-10 || (hi < 1 && 1 - hi < 1e-10)) continue;
        const piece = portion(q, lo, hi);
        if (!same(piece.a, piece.d)) result.push(piece);
        lo = hi;
      }
    }
    return result;
  }
  return [pieces(left, cutsA), pieces(right, cutsB)] as const;
}
