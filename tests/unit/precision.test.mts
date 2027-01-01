import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkContact,
  rectangularContact,
  hexContact,
  readOutline,
  ringSupport,
} from '../../.build/editor/editor/retainer-model.mjs';
import {
  inspectionRows,
  blankInspection,
  readInspection,
  comparison,
  inspectionHtml,
  recordLimit,
} from '../../.build/editor/editor/inspection-model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { at } from '../../.build/editor/model.mjs';
import { dxfExample } from '../dxf-fixture.mts';
import { compareCutter } from '../../.build/editor/editor/pocket-tool.mjs';

void test('A measured cutter can clear the short side but miss the corner, reach or tip limit', () => {
  const design = dxfExample(),
    pocket = at(design.pockets ?? [], 0),
    original = JSON.stringify(design);
  const read = (
    diameter: number | null,
    reach: number | null,
    tip: number | null,
    conflict = false,
  ) => compareCutter(design.panel, pocket, { diameter, reach, tip }, conflict, String);
  assert.equal(read(null, null, null).text, 'Panel edge gap 3.');
  assert.match(
    read(0.75, 0.1875, 0.51).text,
    /corner radius by 0.125.*short by 0.0625.*opposite face/,
  );
  assert.match(read(2.1, null, null).text, /short side.*reach unknown.*Tip projection unknown/);
  assert.match(read(null, 0.25, 0.5).text, /diameter unknown.*no spare reach.*opposite face/);
  assert.match(read(0.5, 0.25, 0).text, /matches.*no spare reach/);
  assert.match(read(0.375, 0.3125, 0.125).text, /radius difference 0.0625.*reach 0.0625.*0.375/);
  assert.equal(read(0.375, 0.3125, 0.125).warning, false);
  assert.ok(read(0.5, 0.249, 0).warning);
  assert.ok(read(0.5, 0.5, 0.5).warning);
  assert.ok(read(0.51, 0.5, 0).warning);
  const blocked = read(0.375, 0.5, 0, true);
  assert.ok(blocked.warning);
  assert.match(blocked.text, /withheld/);
  assert.doesNotMatch(blocked.text, /spare reach/i);
  for (const v of [0, -1, NaN, Infinity]) {
    assert.throws(() => read(v, 1, 0));
    assert.throws(() => read(1, v, 0));
  }
  assert.throws(() => read(1, 1, -0.1));
  assert.equal(JSON.stringify(design), original);
});

void test('Cutter comparison accounts for the rounded panel outline, circles and sharp corners', () => {
  const panel = dxfExample().panel;
  const pocket = { x: 0.5, y: 0.5, width: 0.5, height: 0.5, radius: 0.25, depth: 0.25 };
  const tool = { diameter: 0.5, reach: 0.5, tip: 0 };
  const check = (change: Partial<typeof pocket>) =>
    compareCutter(panel, { ...pocket, ...change }, tool, false, String);
  const gap = 0.75 - Math.hypot(0.25, 0.25) - 0.25;
  assert.ok(check({}).text.includes('Panel edge gap ' + gap));
  assert.match(check({}).text, /matches the pocket diameter/);
  assert.match(check({ x: 0.25 }).text, /withheld/);
  assert.match(check({ x: 0.25, y: 2 }).text, /withheld/);
  assert.match(check({ x: 2, y: 2, radius: 0 }).text, /square corner/);
  assert.match(
    check({ x: 2, y: 2, radius: 0.2, width: 0.4, height: 0.4 }).text,
    /Cutter exceeds the pocket diameter/,
  );
});

void test('A concentric bearing ring counts only the annulus outside the opening', () => {
  const whole = ringSupport(1.5, 1.2, 1.4, 1.125, 1.6);
  assert.ok(whole);
  assert.ok(Math.abs(whole.area - 0.13 * Math.PI) < 1e-12);
  assert.ok(Math.abs(whole.width - 0.1) < 1e-12);
  assert.equal(whole.overhang, 0);
  const partial = ringSupport(1.5, 1, 1.5, 1.125, 1.6);
  assert.ok(partial);
  assert.ok(Math.abs(partial.area - Math.PI * (0.75 ** 2 - 0.5625 ** 2)) < 1e-12);
  assert.equal(partial.width, 0.1875);
  assert.equal(partial.overhang, 0.0625);
  assert.equal(ringSupport(1.5, 0.75, 1.125, 19.05 / 25.4, 1.6)?.overhang, 0);
  assert.equal(ringSupport(1.5, 0.75, 1.33, 33.782 / 25.4, 1.6)?.area, 0);
  assert.ok((ringSupport(1.5, 0.75, 1.125, 0.750000001, 1.6)?.overhang ?? 0) > 0);
  assert.equal(ringSupport(1.5, 1, 1.125, 1.125, 1.6)?.area, 0);
  assert.equal(ringSupport(1.5, 1, 1.1, 1.125, 1.6)?.width, 0);
  assert.equal(ringSupport(1.5, 1.2, 1.4, 1.125, 1.5), null);
  assert.equal(ringSupport(1.5, 1.2, 1.4, null, 1.6), null);
  assert.equal(ringSupport(1.5, 1.2, 1.4, 1.125, null), null);
  assert.equal(ringSupport(1.5, null, 1.4, 1.125, 1.6), null);
  assert.throws(() => ringSupport(1.5, 1.4, 1.4, 1.125, 1.6));
  assert.throws(() => ringSupport(1.5, 1.2, 1.6, 1.125, 1.6));
  assert.throws(() => ringSupport(1.5, NaN, 1.4, 1.125, 1.6));
});

void test('Flat faces use the larger centered void and withhold unverifiable area', () => {
  const pocket = { diameter: 2, x: 0.125, y: 0.125 };
  const square = rectangularContact(1.22, 1.22);
  const read = (relief: number | null, hole: number | null = 1.125) =>
    checkContact(square, 45, pocket, hole, relief).support;
  const whole = read(1.15);
  assert.ok(whole);
  assert.ok(Math.abs(whole.area - (1.22 ** 2 - Math.PI * 0.575 ** 2)) < 1e-12);
  assert.ok(Math.abs(whole.width - 0.035) < 1e-12);
  assert.equal(whole.overhang, 0);
  const partial = read(1);
  assert.ok(partial);
  assert.ok(Math.abs(partial.area - (1.22 ** 2 - Math.PI * 0.5625 ** 2)) < 1e-12);
  assert.ok(Math.abs(partial.width - 0.0475) < 1e-12);
  assert.equal(partial.overhang, 0.0625);
  assert.equal(read(0.75, 19.05 / 25.4)?.overhang, 0);
  assert.ok((read(0.75, 0.750000001)?.overhang ?? 0) > 0);
  assert.equal(read(null), null);
  assert.equal(read(1, null), null);
  assert.equal(read(1.22), null);
  assert.equal(read(1, 1.22), null);
  assert.equal(checkContact(square, 0, pocket, 1.125, 1).support, null);
  for (const bad of [0, -1, NaN, Infinity]) assert.throws(() => read(bad));
});

void test('Flat face width follows the closest flat or reentrant edge in either winding', () => {
  const pocket = { diameter: 4, x: 0, y: 0 };
  const hex = checkContact(hexContact(2), 27, pocket, 1, 1.5).support;
  assert.ok(hex);
  assert.ok(Math.abs(hex.area - (2 * Math.sqrt(3) - Math.PI * 0.75 ** 2)) < 1e-12);
  assert.ok(Math.abs(hex.width - 0.25) < 1e-12);
  const notch = readOutline('-1 -1\n1 -1\n1 1\n.25 1\n.25 .75\n-.25 .75\n-.25 1\n-1 1', 1);
  for (const points of [notch, [...notch].reverse()]) {
    const face = checkContact(points, -40, pocket, 1, 1.25).support;
    assert.ok(face);
    assert.ok(Math.abs(face.width - 0.125) < 1e-12);
    assert.ok(Math.abs(face.area - (4 - 0.5 * 0.25 - Math.PI * 0.625 ** 2)) < 1e-12);
    assert.equal(checkContact(points, -40, pocket, 1, 1.5).support, null);
    assert.equal(checkContact(points, -40, pocket, 1, 1.6).support, null);
  }
});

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
