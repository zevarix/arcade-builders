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
