import assert from 'node:assert/strict';
import { test } from 'node:test';
import { identifyDrawing, references } from '../../.build/editor/editor/heritage-model.mjs';
import {
  compareReading,
  drawingComparison,
  pdfSpans,
  checkPage,
  resolutionNote,
  difference,
  emptyCheck,
  printCheck,
  readCheck,
  recordLimit,
} from '../../.build/editor/editor/reference-fit-model.mjs';
import { required } from '../tooling-helpers.mts';

const source = required(references.find((r) => r.id === 'asteroids'));

void test('Each print axis needs its own measured span, including a mismatch hidden at three decimal places', () => {
  const { readings } = emptyCheck(source, 'mm');
  assert.equal(printCheck(readings).summary, 'X unchecked · Y unchecked');
  readings.X = { expected: 100, measured: 98 };
  readings.Y = { expected: 100, measured: 100 };
  assert.equal(printCheck(readings).summary, 'X 98% differs · Y 100% matches');
  assert.match(printCheck(readings).advice, /Stop/);
  readings.X.measured = 99.99999;
  assert.match(printCheck(readings).summary, /just under/);
  assert.match(printCheck(readings).advice, /Stop/);
  readings.X.measured = 100;
  assert.match(printCheck(readings).advice, /Both spans match/);
  readings.Y.expected = null;
  assert.match(printCheck(readings).advice, /Check both/);
});
void test('Stock thickness and total opening clearance retain shortfalls, exact contact and missing values', () => {
  const compare = (expected: number, measured: number | null) =>
    compareReading('width', { expected, measured }, 'mm');
  assert.equal(
    compareReading('stock', { expected: 0.75, measured: 0.715 }, 'in'),
    'Stock 0.035 in thinner',
  );
  assert.equal(
    compareReading('stock', { expected: 18, measured: 18.2 }, 'mm'),
    'Stock 0.2 mm thicker',
  );
  assert.equal(compare(250, 251), 'Width 1 mm total clearance');
  assert.equal(compare(250, 249.5), 'Width 0.5 mm short');
  assert.equal(compare(250, 250), 'Zero width clearance');
  assert.equal(compare(250, null), 'Width unknown');
  assert.match(compare(250, 249.99999999999), /short/);
  assert.equal(difference({ expected: null, measured: 15 }), null);
});
void test('A private check belongs to one reference, revision and unit, even with a shared plan', () => {
  const data = emptyCheck(source, 'mm');
  data.readings.X = { expected: 100, measured: 98 };
  data.variant = 'Front plate A';
  data.instrument = 'Caliper';
  data.resolution = 0.1;
  const json = JSON.stringify(data);
  const read = (s: string) => readCheck(s, source, 'mm');
  assert.deepEqual(read(json), data);
  const other = required(references.find((r) => r.id === 'lunar-lander'));
  assert.throws(() => readCheck(json, other, 'mm'), /matching/);
  assert.throws(() => readCheck(json, source, 'in'), /units/);
  for (const patch of [
    { revision: 'other' },
    { format: 'cabinet' },
    { resolution: 0 },
    { resolution: -2 },
    { resolution: 0.0000001 },
    { variant: 'a'.repeat(161) },
    { instrument: 'two\nlines' },
    { extra: 1 },
    { readings: [] },
    { readings: { ...data.readings, width: { expected: 1, measured: '2' } } },
    { readings: { ...data.readings, height: { expected: 0, measured: 1 } } },
    { readings: { ...data.readings, stock: { expected: 1, measured: 1000001 } } },
    { readings: { ...data.readings, X: { expected: 1, measured: 1, ok: true } } },
  ])
    assert.throws(() => read(JSON.stringify({ ...data, ...patch })));
  assert.throws(() => read(' '.repeat(recordLimit + 1)), /16 KiB/);
  assert.throws(() => read(json.replace('"measured":98', '"measured":1e999')), /measurement/);
  assert.throws(() => read('{"__proto__":{}}'));
});

void test('Only documented full-size PDF outlines can supply the two expected spans', () => {
  assert.deepEqual(pdfSpans(source, 'in'), { X: 32.001667, Y: 72.121667 });
  assert.deepEqual(pdfSpans(source, 'mm'), { X: 812.842333, Y: 1831.890333 });
  assert.deepEqual(pdfSpans(required(references.find((r) => r.id === 'centipede')), 'in'), {
    X: 30.885,
    Y: 59.988333,
  });
  assert.equal(pdfSpans(required(references.find((r) => r.id === 'monster-four')), 'in'), null);
});
void test('File checks use exact bytes, independently of filenames, scale or hardware', async () => {
  const abc = new Blob(['abc']);
  const digest = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const study = required(source.drawing);
  assert.equal(
    await identifyDrawing({ ...source, drawing: { ...study, dxf: digest } }, abc),
    'DXF',
  );
  assert.equal(
    await identifyDrawing({ ...source, drawing: { ...study, pdf: digest } }, abc),
    'PDF',
  );
  assert.equal(await identifyDrawing(source, abc), null);
  await assert.rejects(identifyDrawing(source, new Blob()), /nonempty/);
  await assert.rejects(identifyDrawing(source, new Blob([new Uint8Array(4194305)])), /4 MiB/);
  assert.deepEqual(required(references.find((r) => r.id === 'lunar-lander')).drawing, study);
  const vendor = required(references.find((r) => r.id === 'monster-four'));
  await assert.rejects(identifyDrawing(vendor, abc), /No drawing/);
  assert.equal(drawingComparison(vendor, emptyCheck(vendor, 'mm')), '');
});

void test('Compare a candidate center span with required dimensions independently of measured clearance', () => {
  const draft = emptyCheck(source, 'in');
  assert.match(drawingComparison(source, draft), /Width 12\.25 in · Height 10\.437 in/);
  draft.readings.width = { expected: 12.5, measured: 12.75 };
  draft.readings.height = { expected: 10.437, measured: null };
  const before = structuredClone(draft);
  const sheet = checkPage(draft, source);
  assert.match(sheet, /0\.25 in below required/);
  assert.match(sheet, /near required size/);
  assert.match(sheet, /Width 0\.25 in total clearance/);
  assert.match(sheet, /Height unknown/);
  assert.ok(sheet.includes(required(source.drawing).dxf));
  assert.deepEqual(draft, before);
  const cabaret = required(references.find((r) => r.id === 'centipede'));
  const metric = emptyCheck(cabaret, 'mm');
  metric.readings.width.expected = 180;
  assert.match(
    drawingComparison(cabaret, metric),
    /184\.15 mm \(4\.15 mm above required\) · Height 504\.19 mm/,
  );
});

void test('The workshop sheet identifies unresolved comparisons and escapes private notes', () => {
  const draft = emptyCheck(source, 'mm');
  assert.match(checkPage(draft, source), /Tool resolution unknown/);
  draft.instrument = '<script>alert(5)</script>';
  draft.variant = 'A & B';
  draft.resolution = 0.1;
  draft.readings.X = { expected: 100, measured: 99.999999 };
  draft.readings.stock = { expected: 18, measured: 18.1 };
  draft.readings.height = { expected: 300, measured: 299.95 };
  const sheet = checkPage(readCheck(JSON.stringify(draft), source, 'mm'), source);
  assert.match(sheet, /Difference below one tool increment · Print X, Door height\./);
  assert.match(sheet, /Height 0.05 mm short/);
  assert.match(sheet, /X just under 100% · Y unchecked/);
  assert.match(sheet, /Stop before/);
  assert.match(sheet, /Width unknown/);
  assert.match(sheet, /A &amp; B/);
  assert.match(sheet, /&lt;script&gt;/);
  assert.doesNotMatch(sheet, /<script|https?:|<img/i);
  draft.resolution = 0.000001;
  assert.match(resolutionNote(draft), /tolerances/);
});
