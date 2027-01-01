import { cabinetGeometry, customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { deckPropagatedSpan } from './corner-plan.mjs';
import type { CostItem } from './cost-model.mjs';
import { Geo } from './outline-math.mjs';

const dimension = (value: number) => String(Number(value.toFixed(4)));

export function outlineCosts(c: Cabinet): {
  rows: CostItem[];
  ledge: CostItem | undefined;
  finish: number | null;
} {
  const rows: CostItem[] = [];
  const deck = c.players;
  const g = c.geometry?.custom.length ? cabinetGeometry(c) : null;
  const top = g && customLayer(c, 'top') ? g.top : null;
  const bottom = g && customLayer(c, 'box') ? g.box : null;
  const shared = !!deck && !c.mount;
  const { inside } = inspectShell(c.shell);
  const length = deckPropagatedSpan(c);
  let finish: number | null = 0;
  // Stock is a rectangular blank. Finish covers only the shaped face.
  // A removable or mounted assembly has a separate, sloped support ledge.
  function blank(
    id: string,
    name: string,
    source: string,
    width: number | null,
    depth: number | null,
    stock: number | null,
    hint: string,
    area?: number,
  ): CostItem {
    const size =
      [width, depth, stock].map((n) => (n === null ? '?' : dimension(n))).join(' × ') + ' in';
    const rectangle = width && depth ? width * depth : null;
    const net = area ?? rectangle;
    finish = finish !== null && net !== null ? finish + net : null;
    return {
      id: 'stock:' + id,
      name,
      category: 'stock',
      unit: 'ft²',
      quantity: rectangle === null ? null : rectangle / 144,
      source: source + ' · ' + size,
      hint,
    };
  }
  if (bottom) {
    const { w, h } = Geo.bounds(bottom);
    rows.push(
      blank(
        'controller-bottom',
        'Controller box bottom',
        'Cabinet',
        w,
        h,
        null,
        'Rectangular blank. Confirm bottom thickness. Allow separately for walls, supports and joinery.',
        Geo.area(bottom),
      ),
    );
  }
  if (top && g && !shared) {
    const { w, h } = Geo.bounds(top);
    rows.push(
      blank(
        'controller-top',
        'Controller top',
        'Cabinet',
        w,
        h,
        g.thickness,
        c.mount
          ? 'Custom top blank. Mounted cases and the support ledge are separate.'
          : 'Custom top replaces the ledge blank. Check fit and bearing.',
        Geo.area(top),
      ),
    );
  }
  if (deck) {
    const custom = shared && top ? Geo.bounds(top) : null;
    rows.push(
      blank(
        'station',
        'Shared player deck',
        deck.mode,
        custom?.w ?? deck.width,
        custom?.h ?? deck.depth,
        shared && top && g ? g.thickness : deck.thickness,
        'Shared blank before openings. Allow for additional support or release hardware.',
        shared && top ? Geo.area(top) : undefined,
      ),
    );
  }
  const ledge =
    c.mount || deck?.mode === 'removable' || (!deck && !top)
      ? blank(
          'deck',
          'Control ledge stock',
          'Cabinet',
          inside,
          length,
          c.construction?.stock.deck ?? null,
          'Full ledge blank along its slope. Remove if the controller replaces the ledge.',
        )
      : undefined;
  return { rows, ledge, finish };
}
