import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Geo,
  cutCorner,
  outlineLimit,
  readOutline,
  type Anchor,
} from '../../.build/editor/editor/outline-math.mjs';
import {
  booleanOutline,
  offsetOutline,
  offsetTolerance,
} from '../../.build/editor/editor/outline-ops.mjs';
import { required } from '../tooling-helpers.mts';

const points = (...pairs: [number, number][]) => pairs.map(([x, y]): Anchor => ({ x, y }));
const rectangle = (x: number, y: number, w: number, h: number) =>
  points([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
const rect = rectangle(0, 0, 10, 6);
function arch(x = 0, y = 0, w = 10, h = 6) {
  const ps = rectangle(x, y, w, h);
  required(ps[0]).o = [0, -4];
  required(ps[1]).i = [0, -4];
  return ps;
}
const close = (a: number, b: number, t = 1e-8) =>
  assert.ok(Math.abs(a - b) < t, JSON.stringify({ a, b }));

void test('straight outline closes once, measures in inches and inserts on the closing edge', () => {
  assert.equal(Geo.valid(rect), '');
  assert.equal(Geo.path(rect), 'M0 0 L10 0 L10 6 L0 6 Z');
  assert.equal(Geo.area(rect), 60);
  assert.deepEqual(Geo.bounds(rect), { x: 0, y: 0, w: 10, h: 6 });
  assert.deepEqual(Geo.flatten(rect), rect);
  assert.deepEqual(Geo.nearest(rect, { x: 3, y: 1 }), { index: 0, x: 3, y: 0, t: 0.3, d: 1 });
  const p = Geo.nearest(rect, { x: -1, y: 1.5 });
  assert.deepEqual(p, { index: 3, x: 0, y: 1.5, t: 0.75, d: 1 });
  const inner = Geo.split(rect, p.index, p.t);
  assert.deepEqual(inner, [...rect, { x: 0, y: 1.5 }]);
  assert.equal(Geo.valid(inner), '');
  for (const [x, y] of [
    [0, 0],
    [10, 3],
    [5, 3],
  ] as const)
    assert.equal(Geo.inside(rect, { x, y }), true);
  assert.equal(Geo.inside(rect, { x: 11, y: 3 }), false);
  assert.equal(Geo.path([]), '');
  assert.deepEqual(Geo.split(rect, 99), rect);
});

void test('area, extrema, nearest point and containment follow the cubic rather than its chord', () => {
  const ps = arch();
  assert.equal(Geo.path(ps), 'M0 0 C0 -4 10 -4 10 0 L10 6 L0 6 Z');
  assert.equal(Geo.valid(ps), '');
  close(Geo.area(ps), 84);
  assert.deepEqual(Geo.bounds(ps), { x: 0, y: -3, w: 10, h: 9 });
  assert.ok(Geo.flatten(ps).length > 4);
  assert.ok(Geo.flatten(ps, 0.0001).length > Geo.flatten(ps).length);
  const n = Geo.nearest(ps, { x: 5, y: -3.5 });
  assert.equal(n.index, 0);
  close(n.t, 0.5);
  close(n.x, 5);
  close(n.y, -3);
  close(n.d, 0.5);
  assert.equal(Geo.inside(ps, { x: 5, y: -2.99 }), true);
  assert.equal(Geo.inside(ps, { x: 5, y: -3.01 }), false);
  assert.equal(Geo.inside(ps, { x: 5, y: -3 }), true);
  assert.equal(Geo.inside(ps, { x: -1, y: -3 }), false);
  assert.equal(Geo.inside(ps, { x: 2, y: 0 }), true);
  const moved = arch(800, -700);
  close(Geo.area(moved), 84);
  assert.deepEqual(Geo.bounds(moved), { x: 800, y: -703, w: 10, h: 9 });
});

void test('splits preserve both handles, area and extrema even on the closing cubic', () => {
  const source = arch(),
    closed = [...source.slice(1), required(source[0])];
  const ps = Geo.split(closed, 3, 0.5);
  assert.equal(ps.length, 5);
  assert.deepEqual(ps[4], { x: 5, y: -3, i: [-2.5, 0], o: [2.5, 0] });
  assert.deepEqual(ps[0]?.i, [0, -2]);
  assert.deepEqual(ps[3]?.o, [0, -2]);
  assert.deepEqual(Geo.bounds(ps), Geo.bounds(source));
  close(Geo.area(ps), Geo.area(source));
  assert.equal(Geo.valid(ps), '');
  required(ps[0]?.i)[1] = 0;
  assert.equal(closed[0]?.i?.[1], -4);
});

void test('validation rejects degenerate, folded, touching and self-crossing outlines', () => {
  for (const shape of [
    [],
    rect.slice(0, 2),
    [...rect, required(rect[0])],
    [...rect, { x: 0, y: Infinity }],
    points([0, 0], [2, 0], [1, 0], [3, 2], [0, 3]),
    points([0, 0], [4, 4], [6, 0], [0, 5]),
    points([0, 0], [4, 0], [5, 5], [2, 0], [0, 5]),
  ]) {
    assert.ok(Geo.valid(shape));
    assert.throws(() => readOutline(shape));
  }
  for (const handle of [8, 12]) {
    const down = arch();
    required(down[0]).o = [0, handle];
    required(down[1]).i = [0, handle];
    assert.ok(Geo.valid(down));
  }
  const fold = arch();
  required(fold[0]).o = [20, 0];
  required(fold[1]).i = [-22, 0];
  assert.ok(Geo.valid(fold));
  const loop = arch();
  required(loop[0]).o = [17, -10];
  required(loop[1]).i = [-17, -10];
  assert.ok(Geo.valid(loop));
  assert.equal(Geo.valid(points([0, 0], [3, 0], [6, 0], [6, 2], [4, 1], [0, 2])), '');
});

void test('import rebuilds bounded data, rejects accessors, holes, extra keys and malformed vectors', () => {
  const source = arch(),
    copy = readOutline(source);
  assert.deepEqual(source, copy);
  required(copy[0]?.o)[0] = 10;
  assert.equal(source[0]?.o?.[0], 0);
  let invoked = false;
  const trap = Object.defineProperty({ y: 0 }, 'x', {
    enumerable: true,
    get() {
      invoked = true;
      return 0;
    },
  });
  for (const raw of [
    trap,
    { x: 0, y: 0, extraneous: true },
    { x: 1001, y: 1 },
    { x: 0, y: 0, o: [1, Infinity] },
    { x: 0, y: 0, i: new Array<number>(2) },
    { x: 0, y: 0, i: [1, 2, 3] },
    { x: 0, y: 0, i: null },
    { x: 0, y: 0, i: [1, '2'] },
  ]) {
    assert.throws(() => readOutline([raw, ...rect.slice(1)]));
  }
  assert.equal(invoked, false);
  assert.throws(() =>
    readOutline(Array.from({ length: outlineLimit + 1 }, () => ({ x: 0, y: 0 }))),
  );
  assert.throws(() => Geo.flatten(rect, NaN));
  const large = Array.from({ length: outlineLimit }, (_, i): Anchor => ({
    x: i,
    y: 0,
    o: [0, 1000],
    i: [0, -1000],
  }));
  assert.match(Geo.valid(large), /Simplify/);
});

void test('nearest-point solving agrees with dense samples through arbitrary subdivisions', () => {
  let seed = 152;
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < 80; k++) {
    const ps = arch(),
      a = required(ps[0]),
      b = required(ps[1]);
    const h0 = required(a.o),
      h1 = required(b.i);
    for (const h of [h0, h1]) {
      h[0] = 30 * random() - 15;
      h[1] = 30 * random() - 15;
    }
    const at = (t: number) => {
      const coord = (u: 'x' | 'y', h: 0 | 1) =>
        a[u] * (1 - t) ** 3 +
        3 * (1 - t) ** 2 * t * (a[u] + h0[h]) +
        3 * (1 - t) * t * t * (b[u] + h1[h]) +
        t ** 3 * b[u];
      return { x: coord('x', 0), y: coord('y', 1) };
    };
    const p = { x: 20 * random() - 5, y: 25 * random() - 15 },
      nearest = Geo.nearest(ps, p);
    for (let j = 0; j <= 500; j++) {
      const q = at(j / 500);
      assert.ok(Math.hypot(q.x - p.x, q.y - p.y) >= nearest.d - 1e-8);
    }
    const t = 0.01 + 0.98 * random(),
      split = Geo.split(ps, 0, t);
    close(nearest.d, Geo.nearest(split, p).d);
    close(Geo.area(ps), Geo.area(split));
    for (const key of ['x', 'y', 'w', 'h'] as const)
      close(Geo.bounds(ps)[key], Geo.bounds(split)[key]);
    close(Geo.nearest(ps, at(t)).d, 0);
  }
});

void test('corner shaping measures adjacent edges and preserves convex and concave winding', () => {
  for (const i of [0, 1, 2, 3]) {
    const chamfer = cutCorner(rect, i, 'chamfer', 2);
    assert.equal(chamfer.length, 5);
    close(Geo.area(chamfer), 58);
    const rounded = cutCorner(rect, i, 'round', 2);
    close(Geo.area(rounded), 56 + Math.PI, 0.001);
    assert.equal(Geo.valid(rounded), '');
    assert.equal(Geo.valid(chamfer), '');
  }
  const notch = points([0, 0], [5, 0], [5, 5], [3, 5], [3, 3], [0, 3]);
  close(Geo.area(cutCorner(notch, 4, 'round', 1)), 20 - Math.PI / 4, 0.001);
  assert.throws(() => cutCorner(rect, 0, 'round', 6), /smaller/);
  assert.throws(() => cutCorner(arch(), 1, 'round', 1), /Straighten/);
  assert.throws(() => cutCorner(rect, 3, 'chamfer', 0), /positive/);
  assert.throws(() => cutCorner(points([0, 0], [10, 0], [1, 1]), 0, 'round', 0.1), /60°/);
  assert.deepEqual(rect, rectangle(0, 0, 10, 6));
});

void test('signed offsets use perpendicular setbacks with either winding and reject collapsed edges', () => {
  for (const source of [rect, [...rect].reverse()]) {
    assert.deepEqual(Geo.bounds(offsetOutline(source, 1)), { x: -1, y: -1, w: 12, h: 8 });
    assert.deepEqual(Geo.bounds(offsetOutline(source, -1)), { x: 1, y: 1, w: 8, h: 4 });
    const diagonal = points([0, 0], [4, 0], [0, 3]);
    close(Geo.area(offsetOutline(diagonal, -0.5)), 1.5);
    assert.throws(() => offsetOutline(source, -6), /collapse/);
    assert.throws(() => offsetOutline(source, 0), /nonzero/);
  }
  const offset = offsetOutline(arch(), 0.5);
  assert.ok(offset.length > 4);
  close(Geo.bounds(offset).y, -3.5, offsetTolerance);
  assert.equal(Geo.valid(offset), '');
  assert.throws(() => offsetOutline(points([0, 0], [20, 0], [1, 0.01]), 1), /sharp/);
});

void test('Boolean operations preserve one boundary with overlapping, touching and reversed edges', () => {
  const overlap = rectangle(5, 3, 10, 6),
    collinear = rectangle(5, 0, 10, 6);
  for (const a of [rect, [...rect].reverse()])
    for (const flip of [true, false]) {
      const b = flip ? [...overlap].reverse() : overlap;
      const c = flip ? [...collinear].reverse() : collinear;
      close(Geo.area(booleanOutline(a, b, 'union')), 105);
      close(Geo.area(booleanOutline(a, b, 'subtract')), 45);
      close(Geo.area(booleanOutline(a, b, 'intersect')), 15);
      close(Geo.area(booleanOutline(a, c, 'union')), 90);
      close(Geo.area(booleanOutline(a, c, 'subtract')), 30);
      close(Geo.area(booleanOutline(a, c, 'intersect')), 30);
    }
  close(Geo.area(booleanOutline(rect, rect, 'union')), 60);
  close(Geo.area(booleanOutline(rect, rectangle(10, 1, 3, 2), 'union')), 66);
  close(Geo.area(booleanOutline(rect, rectangle(2, 5, 6, 4), 'subtract')), 54);
  assert.deepEqual(rect, rectangle(0, 0, 10, 6));
});

void test('clip cubic boundaries at their original parameters, including a two-arc lens', () => {
  const first = arch(),
    second = arch(1, 0, 3, 1);
  const united = booleanOutline(first, second, 'union'),
    common = booleanOutline(first, second, 'intersect');
  close(Geo.area(united) + Geo.area(common), Geo.area(first) + Geo.area(second));
  close(Geo.area(booleanOutline(first, second, 'subtract')) + Geo.area(common), Geo.area(first));
  const half = booleanOutline(first, rectangle(5, -4, 6, 6), 'intersect');
  close(Geo.area(half), 22);
  assert.match(Geo.path(half), / C/);
  close(Geo.area(booleanOutline(first, first, 'intersect')), 84);
  const lens = booleanOutline(first, rectangle(0, -5, 10, 3), 'intersect');
  assert.equal(lens.length, 3);
  assert.match(Geo.path(lens), / C/);
  assert.equal(Geo.valid(lens), '');
});
void test('Boolean refusal retains both originals when a result needs holes or multiple parts', () => {
  assert.throws(() => booleanOutline(rect, rectangle(3, 1, 2, 3), 'subtract'), /hole/);
  assert.throws(() => booleanOutline(rect, rectangle(4, -1, 1, 8), 'subtract'), /separate/);
  assert.throws(() => booleanOutline(rect, rectangle(10, 6, 2, 3), 'union'), /contact/);
  assert.throws(() => booleanOutline(rect, rectangle(12, 6, 2, 3), 'union'), /separate/);
  assert.throws(() => booleanOutline(rect, rectangle(12, 6, 2, 3), 'intersect'), /no area/);
  assert.throws(() => booleanOutline(rect, rect, 'subtract'), /no area/);
  assert.deepEqual(rect, rectangle(0, 0, 10, 6));
});
