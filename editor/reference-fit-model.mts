import { facts, paragraph, section, escapeText } from './plan-document.mjs';
import type { MeasurementUnits } from '../model.mjs';
import { type references, scaleReading } from './heritage-model.mjs';

export type Source = (typeof references)[number];
export const recordLimit = 16 * 1024;
export const checks = ['X', 'Y', 'stock', 'width', 'height'] as const;
export type Check = (typeof checks)[number];
type Reading = number | null;
export interface Pair {
  expected: Reading;
  measured: Reading;
}

export function emptyCheck(source: Source, unit: MeasurementUnits) {
  const blank = (): Pair => ({ expected: null, measured: null });
  return {
    format: 'arcade-builders/reference-check/1',
    reference: source.id,
    revision: source.revision,
    unit,
    variant: '',
    instrument: '',
    resolution: reading(null),
    readings: { X: blank(), Y: blank(), stock: blank(), width: blank(), height: blank() },
  };
}
export type ReferenceCheck = ReturnType<typeof emptyCheck>;

export function reading(value: unknown): Reading {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0.000001 || value > 1000000)
    throw Error('Enter a measurement from 0.000001 to 1,000,000 or leave it blank.');
  return value;
}

function textField(value: unknown) {
  if (
    typeof value !== 'string' ||
    value.length > 160 ||
    /[\p{Cc}\ud800-\udfff\ufffe\uffff]/u.test(value)
  )
    throw Error('Use at most 160 characters on one line.');
  return value;
}
function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}

// Keep the original readings in the unit in which the print was checked.
// No rounded conversion is written back to the reference or cabinet.
export function readCheck(json: string, source: Source, unit: MeasurementUnits) {
  if (new TextEncoder().encode(json).length > recordLimit)
    throw Error('Check file exceeds 16 KiB.');
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw Error('Choose valid reference check JSON.');
  }
  const result = emptyCheck(source, unit);
  if (!fields(data, Object.keys(result)) || data['format'] !== result.format)
    throw Error('Choose a reference check JSON file.');
  if (data['reference'] !== source.id || data['revision'] !== source.revision)
    throw Error('Choose the matching cabinet and reference revision.');
  if (data['unit'] !== unit) throw Error('Choose the same studio units as the saved check.');
  result.variant = textField(data['variant']);
  result.instrument = textField(data['instrument']);
  result.resolution = reading(data['resolution']);
  const input = data['readings'];
  if (!fields(input, Object.keys(result.readings))) throw Error('Missing or unexpected checks.');
  for (const key of checks) {
    const pair = input[key];
    if (!fields(pair, ['expected', 'measured'])) throw Error('Invalid pair of readings.');
    result.readings[key] = {
      expected: reading(pair['expected']),
      measured: reading(pair['measured']),
    };
  }
  return result;
}

export function printCheck({ X, Y }: ReferenceCheck['readings']) {
  let missing = false,
    mismatch = false;
  function axis(name: 'X' | 'Y', { expected, measured }: Pair) {
    if (expected === null || measured === null) {
      missing = true;
      return name + ' unchecked';
    }
    const result = scaleReading(expected, measured);
    if (!result) throw Error('Check the printed span.');
    if (!result.equal) mismatch = true;
    if (!result.equal && result.percent === 100)
      return name + (measured < expected ? ' just under 100%' : ' just over 100%');
    if (result.percent === 0) return name + ' below 0.001%';
    return name + ' ' + result.percent + '% ' + (result.equal ? 'matches' : 'differs');
  }
  const summary = axis('X', X) + ' · ' + axis('Y', Y);
  return {
    summary,
    advice: mismatch
      ? 'Stop before transferring the drawing. Check the print settings and remeasure both axes.'
      : missing
        ? 'Check both axes before transferring the drawing.'
        : 'Both spans match. Check the other dimensions independently.',
  };
}

export function difference({ expected, measured }: Pair) {
  if (expected === null || measured === null) return null;
  const delta = measured - expected;
  // Preserve the sign even for a difference smaller than the display precision.
  return Number(delta.toFixed(9)) || delta;
}

export function compareReading(
  key: 'stock' | 'width' | 'height',
  pair: Pair,
  unit: MeasurementUnits,
) {
  const stock = key === 'stock';
  const label = stock ? 'Stock' : key === 'width' ? 'Width' : 'Height';
  const d = difference(pair);
  if (d === null) return label + ' unknown';
  if (d === 0) return stock ? 'Stock matches the plan' : 'Zero ' + key + ' clearance';
  const detail = stock ? (d > 0 ? 'thicker' : 'thinner') : d > 0 ? 'total clearance' : 'short';
  return label + ' ' + Math.abs(d) + ' ' + unit + ' ' + detail;
}

// The outline dimensions in the published PDF are independent of the DXF
// and of the cabinet envelope. Preserve the entered unit for the entire check.
export function pdfSpans(source: Source, unit: MeasurementUnits) {
  if (!source.side) return null;
  const convert = (inches: number) => Number((inches * (unit === 'mm' ? 25.4 : 1)).toFixed(6));
  return { X: convert(source.side.pdfDepth), Y: convert(source.side.pdfHeight) };
}

// Compare the required cutout with file geometry only. Never treat it
// as the builder's opening or as an allowance for fabrication.
export function drawingComparison(source: Source, { readings, unit }: ReferenceCheck) {
  const drawing = source.drawing;
  if (!drawing) return '';
  const digits = unit === 'mm' ? 2 : 3;
  function span(inches: number, needed: Reading) {
    const n = inches * (unit === 'mm' ? 25.4 : 1);
    const size = Number(n.toFixed(digits)) + ' ' + unit;
    if (needed === null) return size;
    const delta = Number((n - needed).toFixed(digits));
    if (!delta) return size + ' (near required size)';
    return (
      size + ' (' + Math.abs(delta) + ' ' + unit + (delta < 0 ? ' below' : ' above') + ' required)'
    );
  }
  return (
    'Possible DXF opening, approximate center spans only. Width ' +
    span(drawing.width, readings.width.expected) +
    ' · Height ' +
    span(drawing.height, readings.height.expected) +
    '. ' +
    drawing.caution
  );
}

const labels = {
  X: 'Print X',
  Y: 'Print Y',
  stock: 'Stock',
  width: 'Door width',
  height: 'Door height',
};
export function resolutionNote(record: ReferenceCheck) {
  const { resolution, readings } = record;
  if (resolution === null) return 'Tool resolution unknown.';
  const smaller = checks.filter((key) => {
    const d = difference(readings[key]);
    return d !== null && d !== 0 && Math.abs(d) < resolution;
  });
  return smaller.length
    ? 'Difference below one tool increment · ' +
        smaller.map((k) => labels[k]).join(', ') +
        '. Remeasure with a finer tool.'
    : 'Resolution describes the tool. Check tolerances separately.';
}

export function checkPage(record: ReferenceCheck, source: Source) {
  const { readings, unit } = record;
  const measure = (n: Reading) => (n === null ? 'Unknown' : n + ' ' + unit);
  const scale = printCheck(readings);
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private reference check</title><style>body{font:100%/1.4 system-ui;max-width:46rem;margin:auto;padding:1rem;overflow-wrap:anywhere}section{break-inside:avoid}h2{font-size:1.15rem}dl{display:flex;flex-wrap:wrap;gap:.5rem 1.5rem}dt{font-weight:600}dd{margin:0}p{margin:.5rem 0}</style><h1>Private reference check</h1>' +
    paragraph(
      source.maker +
        ' · ' +
        source.title +
        ' · ' +
        source.variant +
        ' · ' +
        record.reference +
        ' · ' +
        record.revision,
    ) +
    facts([
      ['Your variant and drawing', record.variant.trim() || 'Unknown'],
      ['Instrument', record.instrument.trim() || 'Unknown'],
      ['Resolution', measure(record.resolution)],
    ]) +
    paragraph(resolutionNote(record)) +
    '<section>' +
    section('Printed spans') +
    paragraph(scale.summary) +
    paragraph(scale.advice) +
    facts(
      (['X', 'Y'] as const).map((k) => [
        k,
        measure(readings[k].expected) + ' known · ' + measure(readings[k].measured) + ' printed',
      ]),
    ) +
    '</section>' +
    (['stock', 'width', 'height'] as const)
      .map(
        (k) =>
          '<section><h2>' +
          escapeText(labels[k]) +
          '</h2>' +
          facts([
            [k === 'stock' ? 'Planned' : 'Required', measure(readings[k].expected)],
            [k === 'stock' ? 'Finished' : 'Opening', measure(readings[k].measured)],
            ['Comparison', compareReading(k, readings[k], unit)],
          ]) +
          '</section>',
      )
      .join('') +
    (source.drawing
      ? '<section>' +
        section('Drawing study only') +
        paragraph(drawingComparison(source, record)) +
        paragraph('Studied files · SHA-256') +
        facts([
          ['DXF', source.drawing.dxf],
          ['Side PDF', source.drawing.pdf],
        ]) +
        '</section>'
      : '') +
    paragraph(source.caution) +
    paragraph(
      'Clearance spans both sides. Check fasteners, corner radii, depth and swing on the actual parts. These readings cannot establish fit.',
    ) +
    '</html>'
  );
}
