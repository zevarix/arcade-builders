import {
  compareReading,
  parseSample,
  questions,
  question,
} from '../../.build/editor/editor/sample-check.mjs';
import { required } from '../tooling-helpers.mts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { stockSchedule } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  layOutBlanks,
  layoutPage,
  layoutSummary,
} from '../../.build/editor/editor/blank-layout.mjs';
const stock = { width: 20.625, length: 10.5, edge: 0.25, kerf: 0.125, cross: null, rotate: false };
const blank = { key: 'left', label: 'A', width: 10, span: 10, thickness: 0.75 } as const;
void test('two blanks share one saw gap and keep both margins', () => {
  const rows = [blank, { ...blank, label: 'B' }];
  const result = layOutBlanks(rows, stock);
  assert.equal(result.sheets.length, 1);
  assert.equal(
    layoutSummary(result),
    'All blanks placed · 2 of 2 blanks placed · 0 excluded · 1 sheet',
  );
  assert.deepEqual(
    result.sheets[0]?.parts.map((p) => [p.x, p.y]),
    [
      [0.25, 0.25],
      [10.375, 0.25],
    ],
  );
  assert.equal(result.sheets[0]?.remaining, 0);
  assert.equal(layOutBlanks(rows, { ...stock, kerf: 0.126 }).sheets.length, 2);
  assert.equal(layOutBlanks([blank, { ...blank, thickness: 0.6 }], stock).sheets.length, 2);
  for (const n of [-1, NaN, Infinity, 6])
    assert.throws(() => layOutBlanks(rows, { ...stock, edge: n }));
  const tall = { ...blank, span: 18 };
  assert.equal(layOutBlanks([tall], stock).excluded[0]?.reason, 'Too large with grain locked');
  for (const rotate of [false, true]) {
    const oversized = layOutBlanks([{ ...tall, width: 20.25 }], { ...stock, rotate });
    assert.equal(oversized.excluded[0]?.reason, 'Too large in either orientation');
    assert.match(layoutSummary(oversized), /0 of 1 blank placed · 1 excluded · 0 sheets/);
  }
  assert.equal(layOutBlanks([tall], { ...stock, rotate: true }).sheets[0]?.parts[0]?.turned, true);
});
void test('stock layout has no overlapping blanks, invented thickness or hidden oversize exclusions', async () => {
  const c = await newCabinet(true);
  const rows = stockSchedule(c);
  assert.equal(
    layOutBlanks([{ ...blank, thickness: null }], { ...stock, cross: 0.75 }).excluded.length,
    1,
  );
  for (const rotate of [true, false])
    for (const width of [24, 48, 72])
      for (const kerf of [0, 0.1, 0.25]) {
        const s = { ...stock, rotate, width, length: 96, kerf, cross: 0.75 };
        const plan = layOutBlanks(rows, s);
        assert.equal(
          plan.excluded.length + plan.sheets.flatMap((v) => v.parts).length,
          rows.length,
        );
        assert.deepEqual(plan, layOutBlanks(rows, s));
        for (const sheet of plan.sheets) {
          let used = 0;
          for (const [i, b] of sheet.parts.entries()) {
            used += b.w * b.h;
            assert.ok(
              b.x >= s.edge &&
                b.y >= s.edge &&
                b.x + b.w <= width - s.edge + 1e-9 &&
                b.y + b.h <= s.length - s.edge + 1e-9,
            );
            for (const p of sheet.parts.slice(i + 1))
              assert.ok(
                b.x + b.w + kerf <= p.x + 1e-9 ||
                  p.x + p.w + kerf <= b.x + 1e-9 ||
                  b.y + b.h + kerf <= p.y + 1e-9 ||
                  p.y + p.h + kerf <= b.y + 1e-9,
              );
          }
          assert.ok(
            used + sheet.remaining <= (width - 2 * s.edge) * (s.length - 2 * s.edge) + 1e-9,
          );
        }
      }
  const html = layoutPage(
    layOutBlanks([{ ...blank, label: '<img onerror=bad>' }], stock),
    'mm',
    '<script>bad</script>',
    'a'.repeat(64),
  );
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /254 mm × 254 mm/);
  assert.match(html, /6.35 mm/);
  assert.match(html, /3.175 mm/);
});

void test('equivalent inch and millimetre thicknesses share one material group', async () => {
  const rows = stockSchedule(await newCabinet(true));
  const s = { ...stock, width: 48, length: 96 };
  const count = (cross: number) =>
    layOutBlanks(rows, { ...s, cross }).sheets.map((q) => q.parts.map((v) => v.index));
  assert.deepEqual(count(0.75), count(19.05 / 25.4));
  assert.notDeepEqual(count(0.75), count(0.750001));
});
void test('sample comparisons retain separate claims, bounds and missing endpoints', () => {
  const record = {
    kind: 'arcade-builders-sample',
    version: 1,
    part: 'paradise',
    sample: 'Specimen A',
    instrument: 'caliper',
    resolution: 0.01,
    measured: 28.575,
    notes: 'check tabs',
  };
  for (const q of questions) {
    const spec = { ...record, part: q.id };
    assert.deepEqual(parseSample(JSON.stringify(spec)), spec);
    for (const c of q.claims) {
      if (c.maximum !== undefined) {
        assert.equal(compareReading(c, c.maximum), 'At or below the published maximum');
        assert.equal(compareReading(c, c.maximum + 0.05), '0.05 mm above the maximum');
      } else if (!c.limits) assert.match(compareReading(c, 1), /No direct comparison/);
      else for (const x of c.limits) assert.match(compareReading(c, x), /Inside|At the nominal/);
    }
  }
  const claims = question(record.part).claims;
  assert.equal(compareReading(required(claims[0]), 28.575), 'Inside the published range');
  assert.equal(compareReading(required(claims[1]), 28.575), '0.575 mm above the range');
  for (const patch of [
    { part: 'unknown' },
    { url: 'file' },
    { resolution: 0 },
    { version: 2 },
    { measured: -1 },
    { measured: 1e9 },
    { notes: 'x'.repeat(601) },
    { notes: 'a\nb' },
    { sample: ' ' },
    { instrument: [] },
  ])
    assert.throws(() => parseSample(JSON.stringify({ ...record, ...patch })));
  assert.throws(() => parseSample(' '.repeat(9000)));
});

void test('sample setup is personal, complete for trial results and optional for old readings', () => {
  const record = {
    kind: 'arcade-builders-sample',
    version: 2,
    part: 'utrak',
    sample: 'Fixture 1',
    instrument: 'Caliper',
    resolution: 0.01,
    measured: 88.9,
    notes: '',
  };
  const setup = {
    date: '2024-02-29',
    revision: 'test',
    planes: 'opening across X',
    retainer: 'bezel',
    stack: '19 mm',
    connector: 'fixture only',
    bend: 'no harness',
    motion: 'rim check only',
    outcome: 'Inconclusive',
  };
  const parse = (patch: Record<string, unknown>) =>
    parseSample(JSON.stringify({ ...record, setup: { ...setup, ...patch } }));
  assert.deepEqual(parse({}), { ...record, setup });
  assert.equal(parse({ outcome: 'Pending', date: '', motion: '' }).setup?.outcome, 'Pending');
  for (const k of Object.keys(setup)) assert.throws(() => parse({ [k]: ' ' }));
  for (const patch of [
    { date: '2025-02-29' },
    { date: '2026-12-1' },
    { revision: 'x'.repeat(121) },
    { planes: 'bad\nplane' },
    { outcome: 'Certified' },
    { other: 'x' },
    { stack: 42 },
  ])
    assert.throws(() => parse(patch));
  assert.throws(() => parseSample(JSON.stringify({ ...record, version: 1, setup })));
  assert.throws(() => parseSample(JSON.stringify({ ...record, setup: { outcome: 'Pending' } })));
  assert.deepEqual(
    question('utrak').claims.map((c) => compareReading(c, 88.9)),
    ['2.9 mm above nominal', 'At the nominal value', '1.1 mm below nominal'],
  );
  assert.match(
    compareReading(required(question('spintrak').claims[1]), 44),
    /No direct comparison/,
  );
  assert.ok(
    question('baolian').claims.every((c) =>
      compareReading(c, 17).startsWith('No direct comparison'),
    ),
  );
  assert.equal(
    compareReading(required(question('baolian-table').claims[1]), 24.2),
    '7.2 mm above nominal',
  );
  assert.equal(
    compareReading(required(question('zippyy-plate').claims[1]), 60),
    '0.08 mm below nominal',
  );
  assert.match(compareReading(required(question('ilrgb').claims[0]), 22), /2 mm above the range/);
});

void test('sheet search can recover a long strip without changing the grain or losing a blank', () => {
  const pieces = [
    [8, 6],
    [8, 4],
    [2, 10],
  ] as const;
  const rows = pieces.map(([width, span]) => ({ ...blank, width, span }));
  const s = { ...stock, width: 10, length: 10, edge: 0, kerf: 0 };
  const plan = layOutBlanks(rows, s);
  assert.equal(plan.baseline, 2);
  assert.equal(plan.sheets.length, 1);
  assert.equal(plan.excluded.length, 0);
  assert.equal(plan.sheets[0]?.remaining, 0);
  assert.deepEqual(
    plan.sheets.flatMap((v) => v.parts.map((p) => p.index)).sort((a, b) => a - b),
    [1, 2, 3],
  );
  assert.equal(
    plan.sheets.flatMap((v) => v.parts).some((p) => p.turned),
    false,
  );
  assert.match(layoutPage(plan, 'in', 'Packing', 'a'.repeat(64)), /1 sheet saved/);
  // Each pair needs the full ten inches on one axis before the saw gap.
  assert.equal(layOutBlanks(rows, { ...s, kerf: 0.01 }).sheets.length, 3);
  assert.equal(layOutBlanks([...rows, { ...blank, thickness: 0.5 }], s).sheets.length, 2);
});
void test('remainders preserve dimensions and origins after kerf with gross yield and separate allowances', () => {
  const plan = layOutBlanks([blank], { ...stock, width: 12.5 });
  const sheet = required(plan.sheets[0]);
  assert.deepEqual(sheet.free, [{ x: 10.375, y: 0.25, w: 1.875, h: 10 }]);
  const html = layoutPage(plan, 'in', 'Offcuts', 'b'.repeat(64));
  assert.match(html, /76.2%/);
  assert.match(html, /11.25 in²/);
  assert.match(html, /1.25 in²/);
  assert.match(html, /1.875 in × 10 in/);
  assert.match(html, /10.375 in \/ 0.25 in/);
  assert.match(layoutPage(plan, 'mm', 'Offcuts', 'b'.repeat(64)), /47.625 mm × 254 mm/);
});
void test('the comparison preserves exclusions, thickness groups and kerf between all saved offcuts and blanks', async () => {
  const c = await newCabinet(true);
  const rows = stockSchedule(c);
  for (const rotate of [true, false]) {
    const s = { ...stock, width: 48, length: 96, kerf: 0.125, cross: 0.625, rotate };
    const result = layOutBlanks([...rows, { ...blank, width: 100 }, { ...blank, width: null }], s);
    assert.equal(result.excluded.length, 2);
    assert.ok(result.sheets.length <= result.baseline);
    assert.equal(result.sheets.flatMap((v) => v.parts).length, rows.length);
    for (const sheet of result.sheets) {
      for (const part of sheet.parts)
        assert.equal(sheet.thickness, required(rows[part.index - 1]).thickness ?? s.cross);
      for (const [i, r] of sheet.free.entries()) {
        assert.ok(r.w > 0 && r.h > 0 && r.x >= s.edge && r.y >= s.edge);
        assert.ok(r.x + r.w <= s.width - s.edge + 1e-9 && r.y + r.h <= s.length - s.edge + 1e-9);
        for (const a of [...sheet.free.slice(i + 1), ...sheet.parts])
          assert.ok(
            r.x + r.w + s.kerf <= a.x + 1e-9 ||
              a.x + a.w + s.kerf <= r.x + 1e-9 ||
              r.y + r.h + s.kerf <= a.y + 1e-9 ||
              a.y + a.h + s.kerf <= r.y + 1e-9,
          );
      }
    }
  }
});
