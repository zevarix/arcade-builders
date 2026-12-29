import type { Stock } from './blank-layout.mjs';
import { measurements, type Unit } from './plan-document.mjs';

export interface SheetSize {
  width: number;
  length: number;
}

const options = [
  { id: '48x120', width: 48, length: 120 },
  { id: '60x60', width: 60, length: 60 },
  { id: '60x96', width: 60, length: 96 },
  { id: '72x96', width: 72, length: 96 },
] as const;
export type Alternate = (typeof options)[number]['id'];

function option(value: unknown) {
  const found = options.find((entry) => entry.id === value);
  if (!found) throw Error('Choose an available second sheet size.');
  return found;
}

export function alternate(value: unknown): Alternate {
  return option(value).id;
}

export function sheetSizes(stock: Stock): SheetSize[] {
  const { width, length } = stock;
  const primary = { width, length };
  if (stock.alternate === undefined) return [primary];
  const extra = option(stock.alternate);
  if (extra.width === width && extra.length === length) return [primary];
  return [primary, { width: extra.width, length: extra.length }];
}

export function narrowest(stock: Stock) {
  return Math.min(...sheetSizes(stock).flatMap((s) => [s.width, s.length]));
}

export function sizeText(size: SheetSize, unit: Unit, edge = 0) {
  const m = measurements(unit).length;
  return m(size.width - 2 * edge) + ' × ' + m(size.length - 2 * edge);
}
export function availableSizes(stock: Stock, unit: Unit, edge = 0) {
  return sheetSizes(stock)
    .map((size) => sizeText(size, unit, edge))
    .join(' + ');
}

export function secondSheet(id: string, stock: Stock, unit: Unit) {
  const field = document.createElement('select');
  field.id = id;
  field.add(new Option('None · one size only', ''));
  for (const entry of options) field.add(new Option(sizeText(entry, unit), entry.id));
  field.value = stock.alternate ?? '';
  return field;
}
