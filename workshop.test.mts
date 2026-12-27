import {
  compareReading,
  parseSample,
  questions,
  question,
} from './.build/editor/editor/sample-check.mjs';
import { required } from './tests/tooling-helpers.mts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCabinet } from './.build/editor/editor/cabinet-model.mjs';
import { stockSchedule } from './.build/editor/editor/sheet-plan.mjs';
import { layOutBlanks, layoutPage } from './.build/editor/editor/blank-layout.mjs';
const stock = { width: 20.625, length: 10.5, edge: 0.25, kerf: 0.125, cross: null, rotate: false };
const blank = { key: 'left', label: 'A', width: 10, span: 10, thickness: 0.75 } as const;
void test('two blanks share one saw gap and keep both margins', () => {
  const rows = [blank, { ...blank, label: 'B' }];
  const result = layOutBlanks(rows, stock);
  assert.equal(result.sheets.length, 1);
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
  assert.equal(layOutBlanks([tall], stock).excluded.length, 1);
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
      if (!c.limits) assert.match(compareReading(c, 1), /No direct comparison/);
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
