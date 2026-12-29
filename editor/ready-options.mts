import {
  grainNote,
  layOutBlanks,
  layoutSummary,
  type Layout,
  type Stock,
} from './blank-layout.mjs';
import { availableSizes } from './blank-sizes.mjs';
import { close } from './blank-replay.mjs';
import { measurements, type Unit } from './plan-document.mjs';

// The current job and all trials use exactly the same blanks, materials, margins
// and kerf. A larger comparison sheet is a sizing example, never an order.
export function compareStocks(layout: Layout): Layout[] {
  const { rows, stock } = layout;
  const options = [layout];
  const margin = stock.edge * 2;
  const include = rows.filter((r) => !r.external && r.disposition !== 'resolved');
  const width = Math.max(0, ...include.map((r) => r.width ?? 0)) + margin;
  const length = Math.max(0, ...include.map((r) => r.span ?? 0)) + margin;
  function trial(w: number, h: number) {
    if (!(Math.min(w, h) > margin && Math.max(w, h) <= 1000)) return;
    for (const rotate of include.some((r) => r.grain === undefined)
      ? [false, true]
      : [stock.rotate]) {
      if (
        options.some(
          ({ stock: s }) => s.rotate === rotate && close(w, s.width) && close(h, s.length),
        )
      )
        continue;
      options.push(layOutBlanks(rows, { ...stock, width: w, length: h, rotate }));
    }
  }
  trial(stock.width, stock.length);
  for (const w of [48, 60, 72]) trial(w, 96);
  // Include a minimum unturned stock envelope for especially wide or long blanks.
  if (width > 60 || length > 96) trial(Math.max(48, width), Math.max(96, length));
  return options;
}

function text<K extends keyof HTMLElementTagNameMap>(tag: K, value: string) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

export function stockOptions(layout: Layout, unit: Unit, apply: (next: Stock) => void) {
  const view = document.createElement('details');
  const heading = text('summary', 'Compare sheet sizes and grain');
  view.append(heading);
  // The stock form updates on every key stroke. Run comparisons only on request.
  view.ontoggle = () => {
    if (!view.open || view.childElementCount > 1) return;
    const length = measurements(unit).length;
    const size = (w: number, h: number) => length(w) + ' × ' + length(h);
    view.append(
      text(
        'p',
        'Examples use the current margin and kerf. Check local availability, sheet handling and grain before applying a size. Part grain settings override the sheet default.',
      ),
    );
    for (const [i, option] of compareStocks(layout).entries()) {
      const { sheets, stock: s, excluded, shortCuts } = option;
      const name = availableSizes(s, unit) + ' · ' + (s.rotate ? 'Allow turns' : 'Lock grain');
      const title = (i === 0 ? 'Current · ' : '') + name;
      const details = text('details', '');
      const parts = sheets.flatMap((sh) => sh.parts);
      const turned = parts.filter((p) => p.turned);
      const label =
        parts.length +
        ' placed · ' +
        excluded.length +
        ' excluded · ' +
        sheets.length +
        (sheets.length === 1 ? ' sheet' : ' sheets');
      details.append(
        text('summary', title + ' · ' + label),
        text('p', layoutSummary(option) + '. ' + grainNote(option)),
        text(
          'p',
          'Usable ' +
            availableSizes(s, unit, s.edge) +
            ' · Margin per edge ' +
            length(s.edge) +
            ' · Kerf ' +
            length(s.kerf),
        ),
      );
      if (!s.kerf)
        details.append(
          text('p', 'Zero kerf is a layout study. Measure your blade before cutting.'),
        );
      if (shortCuts)
        details.append(
          text(
            'p',
            shortCuts +
              (shortCuts === 1 ? ' cut has' : ' cuts have') +
              ' less than one full kerf beyond the line.',
          ),
        );
      if (turned.length)
        details.append(text('p', 'Turn 90° · ' + turned.map((p) => p.name).join(', ')));
      if (excluded.length) {
        const list = text('ul', '');
        for (const e of excluded) list.append(text('li', e.name + ' · ' + e.reason));
        details.append(list);
      }
      if (i !== 0) {
        const use = text('button', 'Use sheet and grain settings');
        use.type = 'button';
        use.setAttribute('aria-label', use.textContent + ' · ' + name);
        use.onclick = () => apply({ ...s });
        details.append(use);
      }
      view.append(details);
    }
    const back = layout.rows.find(
      (r) => r.key === 'back' && !r.external && r.disposition !== 'resolved',
    );
    if (back?.width && back.span && !layout.stock.alternate) {
      const { width, length: h, edge } = layout.stock;
      const limit = width - 2 * edge;
      if (back.width > limit && !close(back.width, limit)) {
        const message =
          back.span > h - 2 * edge
            ? 'The back also exceeds usable length. Check both shell dimensions.'
            : 'To fit the unturned back on this sheet, reduce its finished width by at least ' +
              length(back.width - limit) +
              ' to ' +
              length(limit) +
              '.';
        view.append(
          text(
            'p',
            'Back · ' +
              size(back.width, back.span) +
              '. ' +
              message +
              ' Study changes in Shell → Size. Check independent box and top overhangs, joints, support and player clearances again.',
          ),
        );
      }
    }
    view.append(
      text(
        'p',
        'A split panel needs a supported seam and specified joinery. No split is assumed or counted.',
      ),
    );
  };
  return view;
}
