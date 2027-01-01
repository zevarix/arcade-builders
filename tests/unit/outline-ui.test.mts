import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Geo } from '../../.build/editor/editor/outline-math.mjs';
import {
  active,
  OutlineHistory,
  cornerMode,
  editAnchors,
  adjustArm,
  point,
  primary,
  removeAnchors,
  resizeOutline,
  shapeCorners,
  splitEdge,
  symmetric,
  translate,
  validateEdit,
  type Snapshot,
} from '../../.build/editor/editor/outline-ui-model.mjs';

const panel = () => [
  { x: -16, y: 0 },
  { x: 16, y: 0 },
  { x: 16, y: 12 },
  { x: -16, y: 12 },
];
const initial = (): Snapshot => ({
  geometry: { side: panel(), box: panel(), top: panel(), custom: [], height: 4, thickness: 0.75 },
  layer: 'box',
  selected: [0],
  draft: null,
});

void test('Matching anchor edits mirror tangents, split both sides and leave the top alone', () => {
  const s = initial();
  const ps = active(s);
  translate(ps, [0, 1], true, { x: 1, y: -1 });
  assert.deepEqual(ps.slice(0, 2), [
    { x: -17, y: -1 },
    { x: 17, y: -1 },
  ]);
  cornerMode(ps, [0], true, true);
  assert.ok(symmetric(ps));
  editAnchors(ps, [0], true, (p) => adjustArm(p, 'i', [-1, 1], true), 'i');
  assert.deepEqual(point(ps, 1).o, [1, 1]);
  assert.ok(symmetric(ps));
  const area = Geo.area(ps);
  splitEdge(s, true, 1, 0.45);
  assert.equal(active(s).length, 6);
  assert.ok(symmetric(active(s)));
  assert.ok(Math.abs(Geo.area(active(s)) - area) < 1e-7);
  assert.deepEqual(s.geometry.top, panel());
  removeAnchors(s, true);
  assert.equal(active(s).length, 4);
  assert.ok(symmetric(active(s)));
});
void test('An anchor on the mirror axis stays centered and is added or removed only once', () => {
  const s = initial();
  splitEdge(s, true, 0, 0.5);
  assert.equal(active(s).length, 5);
  translate(active(s), s.selected, true, { x: 6, y: -2 });
  assert.deepEqual(point(active(s), primary(s)), { x: 0, y: -2 });
  removeAnchors(s, true);
  assert.deepEqual(active(s), panel());
  s.selected = [0, 1];
  assert.throws(() => removeAnchors(s, false), /three/);
  assert.deepEqual(active(s), panel());
});
void test('Group corners and scaling preserve curves, symmetry and exact dimension locks', () => {
  const s = initial();
  s.selected = [0, 1, 2, 3];
  shapeCorners(s, true, 'round', 1);
  assert.equal(active(s).length, 8);
  assert.ok(symmetric(active(s)));
  assert.equal(Geo.valid(active(s)), '');
  const before = structuredClone(s);
  resizeOutline(active(s), 'box', 'x', 48);
  const b = Geo.bounds(active(s));
  assert.equal(b.x, -24);
  assert.equal(b.w, 48);
  assert.equal(b.h, 12);
  validateEdit(before, s, { width: false, height: true }, true);
  assert.throws(() => validateEdit(before, s, { width: true, height: false }, true), /locked/);
  s.geometry.thickness = 5;
  assert.throws(() => validateEdit(before, s, { width: false, height: false }, true), /thickness/);
});
void test('History remembers Pen strokes, independent layers and branches without sharing mutable state', () => {
  const start = initial();
  const h = new OutlineHistory(start);
  const first = structuredClone(start);
  first.draft = { operation: 'replace', points: [{ x: 2, y: 4, o: [2, 1] }] };
  h.record(start, first, 'Pen point 1');
  const second = structuredClone(first);
  second.draft?.points.push({ x: 9, y: 8 });
  h.record(first, second, 'Pen point 2');
  const original = h.jump(1);
  assert.deepEqual(original.draft?.points, [{ x: 2, y: 4, o: [2, 1] }]);
  original.draft?.points.splice(0);
  assert.deepEqual(h.jump(1), first);
  assert.deepEqual(h.jump(2), second);
  const branch = h.jump(0);
  branch.layer = 'side';
  const next = structuredClone(branch);
  splitEdge(next, false, 2, 0.6);
  h.record(branch, next, 'Add anchor');
  assert.equal(h.entries.length, 2);
  assert.deepEqual(h.jump(0), start);
  assert.deepEqual(h.jump(1), next);
  assert.throws(() => h.jump(2));
  for (let i = 0; i < 205; i++) h.record(next, next, 'Repeated gesture ' + i);
  assert.equal(h.entries.length, 201);
  assert.deepEqual(h.jump(0), start);
  assert.deepEqual(h.jump(200), next);
});
