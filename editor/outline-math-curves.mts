// Drawing coordinates are always in inches. A handle is a vector relative to its anchor.
export type Handle = [number, number];
export interface Anchor {
  x: number;
  y: number;
  i?: Handle;
  o?: Handle;
}
export type Outline = readonly Anchor[];
export interface Curve {
  a: Anchor;
  b: Anchor;
  c: Anchor;
  d: Anchor;
  line: boolean;
}
export const xy = (x: number, y: number): Anchor => ({ x, y });
export const sub = (a: Anchor, b: Anchor): Handle => [a.x - b.x, a.y - b.y];
export const shifted = (a: Anchor, h?: Handle) => (h ? xy(a.x + h[0], a.y + h[1]) : xy(a.x, a.y));
export const mix = (a: Anchor, b: Anchor, t: number) =>
  xy(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y));
export const dist2 = (a: Anchor, b: Anchor) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const nonzero = (h?: Handle) => h !== undefined && (h[0] !== 0 || h[1] !== 0);
export function curve(a: Anchor, d: Anchor): Curve {
  if (!nonzero(a.o) && !nonzero(d.i))
    return { a, b: mix(a, d, 1 / 3), c: mix(a, d, 2 / 3), d, line: true };
  return { a, b: shifted(a, a.o), c: shifted(d, d.i), d, line: false };
}
export function edges(ps: Outline) {
  return ps.map((a, i) => {
    const b = ps[(i + 1) % ps.length];
    if (!b) throw Error('Close the path.');
    return curve(a, b);
  });
}
export function divide(q: Curve, t: number): [Curve, Curve] {
  const { a, b, c, d, line } = q;
  if (line) {
    const p = mix(a, d, t);
    return [curve(shifted(a), p), curve(p, shifted(d))];
  }
  // de Casteljau subdivision preserves both tangents, including on the closing edge.
  const u = mix(a, b, t),
    v = mix(b, c, t),
    w = mix(c, d, t);
  const left = mix(u, v, t),
    right = mix(v, w, t),
    center = mix(left, right, t);
  return [
    { a, b: u, c: left, d: center, line },
    { a: center, b: right, c: w, d, line },
  ];
}
export function portion(q: Curve, start: number, end: number) {
  const prefix = end === 1 ? q : divide(q, end)[0];
  return start === 0 ? prefix : divide(prefix, start / end)[1];
}
export function join(prev: Curve, next: Curve): Anchor {
  const p = shifted(next.a);
  if (!prev.line) p.i = sub(prev.c, prev.d);
  if (!next.line) p.o = sub(next.b, next.a);
  return p;
}
export function projection(p: Anchor, a: Anchor, b: Anchor) {
  const x = b.x - a.x,
    y = b.y - a.y;
  return Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)));
}
function flatness(p: Anchor, a: Anchor, d: Anchor) {
  return dist2(p, mix(a, d, projection(p, a, d)));
}
export function chordError2({ a, b, c, d, line }: Curve) {
  return line ? 0 : Math.max(flatness(b, a, d), flatness(c, a, d));
}

// Ascending powers of t, with t between 0 and 1.
export function coefficients(q: Curve) {
  const { a, b, c, d, line } = q;
  const at = (k: 'x' | 'y') => {
    if (line) return [a[k], d[k] - a[k]];
    const u = b[k] - a[k],
      v = c[k] - b[k],
      w = d[k] - c[k];
    return [a[k], 3 * u, 3 * (v - u), w - 2 * v + u];
  };
  return { x: at('x'), y: at('y') };
}
export const value = (p: number[], t: number) => p.reduceRight((acc, c) => acc * t + c, 0);
export const derivative = (p: number[]) => p.slice(1).map((c, i) => (i + 1) * c);

// Recursive root isolation on monotone intervals includes stationary tangencies.
// The highest degree used here is five for the derivative of squared distance.
export function roots(p: number[]): number[] {
  const scale = Math.max(...p.map(Math.abs));
  if (!scale) return [];
  let len = p.length;
  while (len > 1 && Math.abs(p[len - 1] ?? 0) < scale * 1e-15) len--;
  if (len < 2) return [];
  if (len === 2) {
    const t = -(p[0] ?? 0) / (p[1] ?? 1);
    return t > 0 && t < 1 ? [t] : [];
  }
  const turns = roots(derivative(p.slice(0, len))),
    out: number[] = [];
  let first = 0;
  for (const last of [...turns, 1]) {
    const a = value(p, first),
      b = value(p, last);
    if (first > 0 && Math.abs(a) < scale * 1e-13) out.push(first);
    if (a * b < 0) {
      let lo = first,
        hi = last;
      for (let n = 0; n < 50; n++) {
        const m = (lo + hi) / 2;
        if (value(p, m) < 0 === a < 0) lo = m;
        else hi = m;
      }
      out.push((lo + hi) / 2);
    }
    first = last;
  }
  return out;
}
export function turns(q: Curve) {
  if (q.line) return [];
  const { x, y } = coefficients(q);
  return [...roots(derivative(x)), ...roots(derivative(y))].sort((a, b) => a - b);
}
