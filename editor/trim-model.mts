import { choice, record, list, invalid } from './enclosure-input.mjs';
export const finishes = { bare: 'Bare', band: 'Edge band', molding: 'T-molding' } as const;
export const trimFields = {
  width: 'Trim width',
  stock: 'Stock thickness',
  radius: 'Minimum bend radius',
  slotWidth: 'Slot width',
  slotDepth: 'Slot depth',
  offset: 'Slot center from outside',
  gapStart: 'Gap start',
  gapLength: 'Gap length',
  piece: 'Stock length',
  allowance: 'Extra per join',
  waste: 'Waste (%)',
};
type Size = keyof typeof trimFields;
export type TrimRun = {
  edge: string;
  finish: keyof typeof finishes;
  color: string;
  groove: boolean;
} & Record<Size, number | null>;
export function blankTrim(edge: string): TrimRun {
  return {
    edge,
    finish: 'bare',
    color: '#e89b2a',
    groove: false,
    width: null,
    stock: null,
    radius: null,
    slotWidth: null,
    slotDepth: null,
    offset: null,
    gapStart: null,
    gapLength: null,
    piece: null,
    allowance: 0,
    waste: 10,
  };
}
export function isSize(k: string): k is Size {
  return Object.hasOwn(trimFields, k);
}
export function validateTrim(raw: unknown): TrimRun[] {
  const seen = new Set<string>();
  // Up to twelve additional runs per side, plus the original side and panel runs.
  return list(raw, 52 + 2 * 12).map((data) => {
    const row = record(data, Object.keys(blankTrim('')));
    const { edge, color, groove } = row;
    if (
      typeof edge !== 'string' ||
      !/^(?:(?:left|right):(?:[0-7]|return-(?:[1-9]|1[0-2]))|(?:deck|controller(?:-[\w-]{1,80})?):[0-3])$/.test(
        edge,
      ) ||
      seen.has(edge) ||
      typeof color !== 'string' ||
      !/^#[a-f\d]{6}$/i.test(color) ||
      typeof groove !== 'boolean'
    )
      return invalid();
    seen.add(edge);
    const run: TrimRun = {
      ...blankTrim(edge),
      color,
      groove,
      finish: choice(row['finish'], ['bare', 'band', 'molding']),
    };
    if (groove && run.finish !== 'molding') return invalid();
    for (const key of Object.keys(trimFields)) {
      if (!isSize(key)) return invalid();
      const n = row[key];
      if (
        n !== null &&
        (typeof n !== 'number' ||
          !Number.isFinite(n) ||
          n < 0 ||
          n > (key === 'waste' ? 100 : 10000) ||
          (key === 'piece' && n < 0.01))
      )
        throw Error('Check ' + trimFields[key].toLowerCase() + '.');
      run[key] = n;
    }
    return run;
  });
}
