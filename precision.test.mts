import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkContact,
  rectangularContact,
  hexContact,
  readOutline,
} from './.build/editor/editor/retainer-model.mjs';
import {
  inspectionRows,
  blankInspection,
  readInspection,
  comparison,
  inspectionHtml,
  recordLimit,
} from './.build/editor/editor/inspection-model.mjs';
import { buildDxfPackage } from './.build/editor/editor/dxf-model.mjs';
import { at } from './.build/editor/model.mjs';
import { dxfExample } from './tests/dxf-fixture.mts';

void test('Retainer checks use every rotated corner and include concave edges and tangency', () => {
  const pocket = { diameter: 2, x: 0.125, y: 0.125 },
    hole = 1.125;
  const square = rectangularContact(1.22, 1.22);
  const original = checkContact(square, 0, pocket, hole);
  assert.ok(original.wall < 0 && original.conflict);
  const rotated = checkContact(square, 45, pocket, hole);
  assert.ok(rotated.wall > 0 && !rotated.conflict);
  assert.ok(Math.abs(rotated.wall - (1 - Math.hypot(0.61 * Math.SQRT2 + 0.125, 0.125))) < 1e-10);
  assert.ok(rotated.overlap !== null && Math.abs(rotated.overlap - 0.0475) < 1e-10);
  const centered = { diameter: 4, x: 0, y: 0 };
  assert.ok(checkContact(hexContact(1.125), 55, centered, hole).conflict);
  assert.equal(checkContact(square, 15, centered, null).overlap, null);
  const notch = readOutline('-20 -20\n20 -20\n20 20\n1 20\n1 3\n-1 3\n-1 20\n-20 20', 25.4);
  assert.ok(checkContact(notch, 0, centered, 1).conflict);
  assert.ok(
    checkContact(readOutline('1 1\n1 2\n2 2', 1), 0, { ...centered, diameter: 12 }, 0.25).conflict,
  );
  assert.throws(() => checkContact(readOutline('0 0\n1 1\n0 1\n1 0', 1), 0, pocket, hole), /cross/);
  assert.throws(() => checkContact(readOutline('2 0\n1 0\n1 1\n0 0', 1), 0, pocket, hole), /back/);
  assert.throws(() => readOutline('1 1\n0 2\n2e8 1', 1));
  assert.throws(() => hexContact(0));
  assert.throws(() => checkContact(square, NaN, pocket, hole));
});

void test('CAD inspection preserves asymmetric origin, arcs, slot centers, depth and per-file handles in both units', () => {
  for (const unit of ['in', 'mm'] as const) {
    const pkg = buildDxfPackage(dxfExample(), unit),
      before = JSON.stringify(pkg),
      rows = inspectionRows(pkg),
      k = unit === 'mm' ? 25.4 : 1;
    assert.equal(rows.length, 8);
    const f = (i: number, expected: number[]) => {
      const targets = at(rows, i).metrics;
      assert.equal(targets.length, expected.length);
      expected.forEach((v, j) => assert.ok(Math.abs(at(targets, j).target - v * k) < 1e-7));
    };
    f(0, [9, 6, 18, 12, 0.75]);
    f(1, [3, 8, 1.125]);
    f(3, [
      6 + 0.625 * Math.cos(Math.PI / 6),
      9 - 0.3125,
      6 - 0.625 * Math.cos(Math.PI / 6),
      9 + 0.3125,
      0.25,
    ]);
    f(5, [3, 5, 0.2, 0.125]);
    f(6, [3.125, 7.875, 2, 0.25]);
    f(7, [10.125, 4, 3, 2, 0.25, 0.25]);
    assert.equal(at(rows, 0).handle, at(rows, 5).handle);
    assert.notEqual(at(rows, 0).file, at(rows, 5).file);
    assert.equal(JSON.stringify(pkg), before);
  }
});
void test('DXF inspection records distinguish missing observations, reject other exports and escape printable notes', async () => {
  const pkg = buildDxfPackage(dxfExample(), 'mm');
  const reference = await blankInspection(pkg);
  const r = structuredClone(reference);
  r.consumer = '<script>sample</script>';
  r.notes = 'A&B';
  r.tolerance = 0.1;
  at(r.readings, 0)[0] = 0;
  const json = JSON.stringify(r);
  assert.deepEqual(readInspection(json, reference), r);
  const html = inspectionHtml(pkg, r);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /A&amp;B/);
  assert.match(html, /Outside tolerance/);
  assert.match(html, /Unchecked/);
  assert.equal(comparison(1, 1.1, 0.1).result, 'Within tolerance');
  assert.equal(comparison(10, 9.8, 0.1).delta, -0.2);
  assert.equal(comparison(10, 10, null).result, 'Set tolerance');
  assert.equal(comparison(1, null, 0).delta, null);
  const changed = structuredClone(pkg);
  at(changed.files, 0).content += 'changed';
  for (const other of [changed, buildDxfPackage(dxfExample(), 'in')]) {
    const alt = await blankInspection(other);
    assert.throws(() => readInspection(json, alt), /matching/);
  }
  for (const edit of [
    { tolerance: -1 },
    { tolerance: 0.0000000000001 },
    { readings: r.readings.map((group) => group.map(() => 10.1000000000001)) },
    { tolerance: '0' },
    { notes: 'multi\nline' },
    { readings: [] },
    { extra: true },
    { readings: r.readings.map((group) => group.map(() => false)) },
  ])
    assert.throws(() => readInspection(JSON.stringify({ ...r, ...edit }), reference));
  assert.throws(() => readInspection(' '.repeat(recordLimit + 1), reference), /1 MiB/);
});
