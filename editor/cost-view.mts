import { node, group } from './art-layers.mjs';
import { readout } from './dom.mjs';
import { glyph } from './desktop-dom.mjs';
import {
  categoryLabel,
  knownAmount,
  money,
  type Budget,
  type CostLine,
  type Estimate,
} from './cost-model.mjs';

export function control(id: string, title: string, run: () => void) {
  const button = node('button', title);
  button.type = 'button';
  button.id = 'cost-' + id;
  button.onclick = run;
  return button;
}
function figure(n: number | null, unit = '') {
  if (n === null) return 'Unknown';
  return readout(n) + (unit ? ' ' + unit : '');
}
function priced(n: number | null, currency: string) {
  return n === null ? 'Unknown' : money(n, currency);
}
function supply(l: CostLine) {
  if (l.kit === 'unknown') return 'Supply unknown';
  if (l.kit === 'bundle') return 'Bundle';
  if (l.kit === 'owned') return 'Owned';
  if (l.kit === 'separate') return 'Separate';
  if (l.kit === 'included') return 'Included';
  return '';
}
function coverage(l: CostLine) {
  return l.covered && l.needed !== null && l.covered >= l.needed
    ? l.kit
      ? 'Included'
      : 'Covered'
    : '';
}
function reason(l: CostLine) {
  if (l.orphan) return 'Outside build';
  if (l.removed) return 'Removed';
  if (l.kit === 'unknown') return 'Check supply';
  if (l.coverageIssue) return 'Check match';
  if (l.overflow) return 'Check amounts';
  if (l.stale) return 'Review changes';
  if (l.quantity === null) return 'Set quantity';
  if (l.needed === null) return 'Set weight';
  if (l.value === null) return 'Set price';
  if (l.cash === null) return 'Review group';
  return '';
}
function pair(label: string, amount: string, id = '') {
  const box = node('div', '', 'cost-pair');
  const value = node('strong', amount);
  if (id) value.id = 'cost-' + id;
  box.append(node('span', label), value);
  return box;
}
export { knownAmount };
export function overview(result: Estimate) {
  const bar = node('div', '', 'cost-overview');
  bar.append(
    pair('Build value', knownAmount(result, result.value, 'value'), 'value'),
    pair('Purchases', knownAmount(result, result.cash), 'cash'),
    pair('With extras', knownAmount(result, result.total), 'total'),
  );
  const missing = result.lines.filter((l) => !l.removed && !l.orphan && reason(l)).length;
  if (missing)
    bar.append(
      node(
        'p',
        'Known amounts only · ' +
          missing +
          (missing === 1 ? ' item needs' : ' items need') +
          ' attention.',
        'cost-warning',
      ),
    );
  return bar;
}
export const filters = ['All items', 'To review', 'Excluded'] as const;
export type Filter = (typeof filters)[number];
export function matches(line: CostLine, filter: Filter) {
  if (line.removed || line.orphan) return filter === 'Excluded';
  return filter === 'All items' || (filter === 'To review' && !!reason(line));
}
function rowAction(label: string, path: string, run: () => void) {
  const button = node('button');
  button.type = 'button';
  button.ariaLabel = button.title = label;
  button.append(glyph(path));
  button.onclick = run;
  return button;
}
export function itemList(
  result: Estimate,
  selected: string,
  filter: Filter,
  choose: (line: CostLine) => void,
  edit: (line: CostLine) => void,
  remove: (line: CostLine) => void,
) {
  const body = node('div', '', 'cost-list');
  const head = node('div', '', 'cost-grid cost-head');
  for (const title of ['Item', 'Needed', 'Owned', 'Buy', 'Value', 'To spend'])
    head.append(node('span', title));
  head.ariaHidden = 'true';
  const list = node('ul');
  list.ariaLabel = 'Bill of materials';
  body.append(head, list);
  const c = result.currency;
  for (const l of result.lines.filter((l) => matches(l, filter))) {
    const item = node('li'),
      row = node('button', '', 'cost-grid cost-row');
    row.type = 'button';
    row.dataset['item'] = l.id;
    row.ariaPressed = String(l.id === selected);
    const label = node('span', '', 'cost-name');
    const flag = reason(l);
    label.append(
      node('strong', l.name),
      node(
        'small',
        categoryLabel(l.category) +
          (l.kit ? ' · ' + supply(l) : '') +
          (l.edited && !l.custom ? ' · Edited' : ''),
      ),
    );
    if (flag) label.append(node('em', flag, 'cost-flag'));
    row.append(label);
    const unit = l.unitNeeded;
    for (const [title, value] of [
      ['Needed', figure(l.needed, unit)],
      ['Owned', figure(l.owned, unit)],
      ['Buy', l.sharedWith ? 'Shared' : figure(l.buy, unit)],
      ['Value', coverage(l) || priced(l.value, c)],
      ['To spend', l.sharedWith ? 'Shared' : coverage(l) || priced(l.cash, c)],
    ] as const) {
      const cell = node('span', '', 'cost-amount');
      cell.append(node('small', title), node('span', value));
      row.append(cell);
    }
    row.onclick = () => choose(l);
    item.append(row);
    if (!l.removed && !l.orphan) {
      const actions = node('div', '', 'cost-actions');
      actions.append(
        rowAction('Edit ' + l.name, 'M3 21l1-5L17 3l4 4L8 20zM14 6l4 4', () => edit(l)),
        rowAction('Remove ' + l.name, 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', () =>
          remove(l),
        ),
      );
      item.append(actions);
    }
    list.append(item);
  }
  if (!list.children.length)
    body.append(
      node(
        'p',
        filter === 'Excluded'
          ? 'No excluded items.'
          : filter === 'To review'
            ? 'All active items are priced.'
            : 'Add an item to start the list.',
        'cost-empty',
      ),
    );
  return body;
}
interface LineActions {
  edit: () => void;
  reset: () => void;
  remove: () => void;
  restore: () => void;
  accept: () => void;
}
export function lineDetails(
  host: HTMLElement,
  l: CostLine,
  result: Estimate,
  actions: LineActions,
) {
  const c = (n: number | null) => priced(n, result.currency);
  host.append(
    node('h2', l.name),
    node('p', categoryLabel(l.category) + ' · ' + (l.positions ?? l.source), 'lead'),
  );
  if (l.orphan) {
    host.append(
      node(
        'p',
        'The source is outside this build. Its changes are saved but excluded from totals. Restore the source or switch scope to use them.',
        'cost-warning',
      ),
      group(control('reset', 'Forget changes', actions.reset)),
    );
    return;
  }
  if (l.removed) {
    host.append(
      node('p', 'Excluded from totals. Restore this item to use it again.'),
      group(control('restore', 'Restore item', actions.restore)),
    );
    return;
  }
  if (l.stale)
    host.append(
      node(
        'p',
        'The design changed. Review the quantity and saved overrides before relying on these totals.',
        'cost-warning',
      ),
      group(control('accept', 'Confirm estimate', actions.accept)),
    );
  const edit = control('edit', 'Edit item', actions.edit);
  edit.className = 'cost-primary';
  const controls = group(edit, control('remove', 'Remove', actions.remove));
  if (l.edited && !l.custom) controls.append(control('reset', 'Reset', actions.reset));
  host.append(controls);
  if (l.kit) host.append(pair('Supply', supply(l)));
  if (l.covered) host.append(pair(l.kit ? 'In bundle' : 'From kit', figure(l.covered, l.unit)));
  if (l.hint) host.append(node('p', l.hint));
  const spool = l.print?.mode === 'filament';
  const packed = spool ? 'Spools to buy' : 'Packs to buy';
  host.append(
    pair('Quantity', figure(l.quantity, l.unit)),
    pair('Waste', figure(l.waste) + '%'),
    pair('Needed', figure(l.needed, l.unitNeeded), 'needed'),
    pair('On hand', figure(l.owned, l.unitNeeded)),
    pair(spool ? 'Spool weight' : 'Pack size', figure(l.pack, l.unitNeeded)),
    pair(spool ? 'Spool price' : 'Pack price', c(l.price)),
  );
  if (l.sharedWith)
    host.append(node('p', 'Purchased with ' + l.sharedWith + '. Shared stock is counted once.'));
  else
    host.append(
      pair(packed, figure(l.packs), 'packs'),
      pair('Buy', figure(l.buy, l.unitNeeded), 'buy'),
    );
  host.append(
    pair('Build value', c(l.value), 'line-value'),
    pair('To spend', l.sharedWith ? 'Shared' : c(l.cash), 'line-cash'),
  );
  if (l.print) {
    const p = l.print;
    host.append(node('h3', spool ? 'Print at home' : 'Outsourced print', 'sub'));
    if (p.material) host.append(pair('Material', p.material));
    if (spool) {
      if (p.group) host.append(pair('Shared spool', p.group));
      host.append(
        pair(p.basis === 'part' ? 'Per part' : 'Batch', figure(p.grams, 'g')),
        pair('Supports', p.included ? 'Included' : figure(p.supports, 'g')),
      );
      if (p.source) host.append(node('p', p.source));
    }
  }
  const details = node('details', '', 'cost-source');
  details.append(
    node('summary', 'Exact quantities and source'),
    pair('Design revision', result.revision),
    pair('Item ID', l.id),
  );
  if (l.positions) details.append(pair('Position IDs', l.source));
  for (const [name, value, unit] of [
    ['Quantity', l.quantity, l.unit],
    ['Needed', l.needed, l.unitNeeded],
    ['On hand', l.owned, l.unitNeeded],
    ['Pack size', l.pack, l.unitNeeded],
    ['Buy', l.buy, l.unitNeeded],
    ['Waste', l.waste, '%'],
  ] as const) {
    if (value !== null) details.append(pair(name, String(value) + ' ' + unit));
  }
  host.append(details);
  if (l.vendor || l.date || l.url || l.notes) {
    host.append(node('h3', 'Quote and notes', 'sub'));
    for (const detail of [l.vendor, l.date, l.url, l.notes])
      if (detail) host.append(node('p', detail));
  }
}
export function chargeDetails(host: HTMLElement, b: Budget, r: Estimate, edit: () => void) {
  host.append(
    node('h2', 'Project costs'),
    node(
      'p',
      'All prices use ' + b.currency + '. Enter quotes offline. Leave an unknown price blank.',
      'lead',
    ),
    group(control('settings', 'Edit costs', edit)),
    pair('Purchases', knownAmount(r, r.cash)),
    pair('Tax · ' + b.tax + '%', money(r.tax, b.currency)),
    pair('Shipping', money(r.shipping, b.currency)),
    pair('Contingency · ' + b.contingency + '%', money(r.contingency, b.currency)),
    pair('With extras', knownAmount(r, r.total)),
    node(
      'p',
      'Tax applies to purchases. Contingency includes shipping and tax. Build value measures what you use, including parts already owned. Purchases round up to whole packs after subtracting stock.',
    ),
    node(
      'p',
      'The combined build uses mounted controllers or the saved cabinet snapshot first. Without either, it counts player stations or the current controller. Cabinet includes the shell, stations, motion and equipment. Added items stay in every scope.',
    ),
  );
  if (r.incomplete)
    host.append(
      node('p', 'Partial totals. Review items with missing prices or quantities.', 'cost-warning'),
    );
}
export function categoryDetails(host: HTMLElement, r: Estimate) {
  host.append(
    node('h2', 'Totals by category'),
    node(
      'p',
      'Build value and purchases before extras in ' +
        r.currency +
        '. Partial totals count known amounts only.',
      'lead',
    ),
  );
  for (const t of r.categories) {
    host.append(
      node('h3', categoryLabel(t.category) + (t.incomplete ? ' · Partial' : ''), 'sub'),
      pair('Build value', knownAmount(r, t.value, 'value', t.category)),
      pair('Purchases', knownAmount(r, t.cash, 'cash', t.category)),
    );
  }
  if (!r.categories.length) host.append(node('p', 'No active items.'));
}
