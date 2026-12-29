import { layOutBlanks, type Layout, type Stock } from './blank-layout.mjs';
import { narrowest, sheetSizes, type Alternate } from './blank-sizes.mjs';
import { close } from './blank-replay.mjs';
import type { Blank } from './construction-stock.mjs';
import type { Workshop } from './ready-record.mjs';

// These are finished blank sizes after joinery. The outer margin applies on
// both sides. Kerf between blanks belongs to the actual layout, not this test.
export function panelFit(row: Blank, stock: Stock) {
  const { width, span } = row;
  if (!width || !span || width <= 0 || span <= 0) return;
  const borders = 2 * stock.edge;
  const fits = (w: number, h: number) =>
    sheetSizes(stock).some(
      (s) =>
        (w < s.width - borders || close(w, s.width - borders)) &&
        (h < s.length - borders || close(h, s.length - borders)),
    );
  return {
    width: width + borders,
    length: span + borders,
    straight: fits(width, span),
    turned: fits(span, width),
  };
}

// Only suggest a change that really places additional blanks, without
// sacrificing parts on the current second size. Never relax grain or margins.
export function sheetChoices(layout: Layout, choices: readonly Alternate[]) {
  const { stock, rows, excluded } = layout;
  const held = new Set(excluded.map((x) => x.name));
  if (
    !rows.some((row) => {
      if (!held.has(row.label) || row.external || row.disposition === 'unresolved') return false;
      const fit = panelFit(row, stock);
      return fit && !fit.straight;
    })
  )
    return [];
  return choices
    .flatMap((alternate) => {
      const next = { ...stock, alternate };
      if (stock.alternate === alternate || narrowest(next) <= 2 * stock.edge) return [];
      const trial = layOutBlanks(rows, next);
      if (trial.excluded.length >= excluded.length || trial.excluded.some((x) => !held.has(x.name)))
        return [];
      const area = trial.sheets.reduce((total, sheet) => {
        const size = sheet.size ?? stock;
        return total + size.width * size.length;
      }, 0);
      return [
        {
          alternate,
          remaining: trial.excluded.length,
          sheets: trial.sheets.length,
          short: trial.shortCuts,
          area,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.remaining - b.remaining || a.short - b.short || a.sheets - b.sheets || a.area - b.area,
    );
}

export function stockChangeError(original: Workshop, trial: Workshop, index: number) {
  const part = trial.parts[index];
  const decision = trial.decisions[index];
  if (!part || !decision) throw Error('Missing panel record.');
  // Unrelated pending decisions can stay pending while a different panel or
  // sheet size is being revised. Hold is always a valid way to defer a choice.
  if (
    decision === 'Hold' ||
    (original.decisions[index] === decision &&
      JSON.stringify(original.parts[index]) === JSON.stringify(part))
  )
    return;
  if (decision !== 'Opening') {
    if (!part.material.trim()) return 'Enter a material or put this panel on hold.';
    if (!part.thickness) return 'Enter the actual or planned thickness and select its evidence.';
  }
  if (decision !== 'Include' && !part.source.trim())
    return decision === 'Opening'
      ? 'Describe the opening and how it will be supported.'
      : 'Enter a source or part specification.';
  return;
}

// A supplier reference and the support plan for an opening have different
// meanings. Keep both drafts while switching within the editor, but commit
// only the relevant one. Both stock editors use this same transition.
export function supplyChoice(w: Workshop) {
  const other = new Map<number, string>();
  return (i: number, next: Workshop['decisions'][number]) => {
    const part = w.parts[i];
    const before = w.decisions[i];
    if (!part || !before) throw Error('Missing stock record.');
    if ((before === 'Opening') !== (next === 'Opening')) {
      const previous = part.source;
      part.source = other.get(i) ?? '';
      other.set(i, previous);
    }
    if (next !== before && part.basis === 'Measured') part.basis = 'Unknown';
    w.decisions[i] = next;
    return part;
  };
}
