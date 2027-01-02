import type { ArtProject } from './art-model.mjs';
import { $, showDialog } from './dom.mjs';
import { download } from './downloads.mjs';
import { node, button } from './legend-elements.mjs';
import {
  hardwareNote,
  shoppingPlan,
  shoppingSheet,
  shoppingStates,
  type ShoppingPlan,
} from './first-shopping.mjs';

function positions({ hardware }: ShoppingPlan) {
  const details = node('details');
  const pending = hardware.filter((h) => h.decision !== 'As planned').length;
  details.append(
    node(
      'summary',
      '',
      'Hardware · ' + pending + ' of ' + hardware.length + ' positions to review',
    ),
    node('p', '', hardwareNote),
  );
  for (const h of hardware)
    details.append(
      node('p', '', [h.group, h.position, h.decision, h.model].filter(Boolean).join(' · ')),
    );
  return details;
}

export function shoppingDialog(
  project: ArtProject,
  order: (id: string) => void,
  item: (id: string) => void,
) {
  const plan = shoppingPlan(project);
  const { rows, scope, snapshot, notes } = plan;
  const dialog = node('dialog');
  dialog.id = 'first-shopping';
  const title = node('h1', '', 'Shopping list');
  title.id = 'shopping-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const body = node('div', 'dialog-body');
  const filters = node('div', 'shopping-filters');
  filters.id = 'shopping-filter';
  filters.role = 'group';
  filters.ariaLabel = 'Filter shopping list';
  let active = '';
  for (const [key, label] of Object.entries({ '': 'All', ...shoppingStates })) {
    const total = key ? rows.filter((r) => r.state === key).length : rows.length;
    if (!total && key) continue;
    const filter = button(label + ' · ' + total, () => {
      active = key;
      for (const b of filters.querySelectorAll('button')) b.ariaPressed = String(b === filter);
      render();
    });
    filter.dataset['shoppingFilter'] = key;
    filter.ariaPressed = String(!key);
    filters.append(filter);
  }
  const search = node('input');
  search.type = 'search';
  search.id = 'shopping-search';
  search.placeholder = 'Item or position';
  search.ariaLabel = 'Find item or position';
  const controls = node('div', 'shopping-tools');
  const proc = project.records?.procurement;
  const hasProc = Boolean(
    proc &&
    (proc.quotes.length || proc.suppliers.length || proc.orders.length || proc.selections.length),
  );
  const print = button('Print private list', () => {
    if (!hasProc || !proc) {
      download(shoppingSheet(plan), 'text/html;charset=utf-8', 'shopping-' + snapshot + '.html');
      return;
    }
    const desc = [active, search.value.trim()].filter(Boolean).join(' · ');
    void import('./procurement-output.mjs')
      .then(({ procurementSheetHtml }) =>
        download(
          procurementSheetHtml(project, proc, {
            privacy: 'private-order-list',
            uiFilterActive: Boolean(desc),
            uiFilterDescription: desc || undefined,
          }),
          'text/html;charset=utf-8',
          'shopping-' + snapshot + '.html',
        ),
      )
      .catch(() =>
        download(shoppingSheet(plan), 'text/html;charset=utf-8', 'shopping-' + snapshot + '.html'),
      );
  });
  print.id = 'shopping-print';
  controls.append(search, print);
  const count = node('p', 'shopping-count');
  count.role = 'status';
  const list = node('ul');
  list.ariaLabel = 'Shopping items';
  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    list.replaceChildren();
    for (const row of rows) {
      const { line, state, source, amounts, next } = row;
      if (active && active !== state) continue;
      if (query && ![line.name, source].some((text) => text.toLocaleLowerCase().includes(query)))
        continue;
      const li = node('li');
      li.dataset['shoppingItem'] = line.id;
      li.dataset['shoppingState'] = state;
      const info = node('div');
      info.append(
        node('h2', '', line.name),
        node('p', '', source),
        node('p', 'shopping-amounts', amounts),
      );
      const actions = node('div', 'shopping-actions');
      const budget = button('Budget item', () => {
        dialog.close();
        item(row.item);
      });
      const purchase = button('Purchases', () => {
        dialog.close();
        order(line.id);
      });
      for (const b of [budget, purchase]) b.ariaLabel = b.textContent + ' · ' + line.name;
      actions.append(
        node('strong', '', shoppingStates[state]),
        node('p', '', next),
        budget,
        purchase,
      );
      li.append(info, actions);
      list.append(li);
    }
    count.textContent = !rows.length
      ? 'No active items. Check Excluded in Budget.'
      : list.children.length
        ? list.children.length +
          ' of ' +
          rows.length +
          ' items · Print includes all items, hardware models and order quantities.'
        : 'No matching items. Clear the search or change the filter.';
  }
  const compare = button('Compare suppliers & baskets…', () => {
    dialog.close();
    order('__procurement__');
  });
  compare.id = 'shopping-open-procurement';
  const compareRow = node('div', 'shopping-filters');
  compareRow.append(compare);
  search.oninput = render;
  body.append(filters, ...notes.map((note) => node('p', '', note)));
  if (plan.hardware.length) body.append(positions(plan));
  body.append(compareRow, controls, count, list);
  const label = node('p', 'eyebrow', scope + ' · List ' + snapshot);
  dialog.append(label, title, body);
  dialog.onclose = () => dialog.remove();
  render();
  $('workspace').append(dialog);
  showDialog(dialog);
}
