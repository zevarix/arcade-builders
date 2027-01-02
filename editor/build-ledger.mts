import type { ArtProject } from './art-model.mjs';
import { units } from './dom.mjs';
import { button, node } from './legend-elements.mjs';
import { download } from './downloads.mjs';
import { diagram } from './exploded-view.mjs';
import { money } from './cost-model.mjs';
import {
  catalog,
  missingCsv,
  partIdentity,
  procurement,
  type CatalogPart,
} from './build-parts.mjs';
import {
  emptyRecords,
  orderStates,
  validateRecords,
  type BuildRecords,
  type PartIdentity,
  type Purchase,
} from './build-records.mjs';

function input(id: string, kind = 'text') {
  const field = node('input');
  field.type = kind;
  field.id = 'build-' + id;
  if (kind === 'text') field.maxLength = 500;
  return field;
}
function field(name: string, control: HTMLInputElement | HTMLSelectElement) {
  const label = node('label', '', '');
  if (control.type === 'checkbox') {
    label.className = 'check';
    label.append(control, ' ' + name);
  } else label.append(name, control);
  return label;
}
function grid(...items: HTMLElement[]) {
  const box = node('div', 'build-fields');
  box.append(...items);
  return box;
}
function pick(id: string) {
  const select = node('select');
  select.id = 'build-' + id;
  return select;
}
const note = (text: string) => node('p', 'build-note', text);
const identify = (v: PartIdentity) => v.code + ' · ' + v.name;
function submit(id: string, title: string, run: () => void) {
  const status = node('p', 'build-note');
  status.role = 'alert';
  status.hidden = true;
  const action = button(
    title,
    () => {
      status.hidden = true;
      try {
        run();
      } catch (e) {
        status.textContent = e instanceof Error ? e.message : 'Check workshop details.';
        status.hidden = false;
      }
    },
    'primary',
  );
  action.id = 'build-' + id;
  const row = node('div', 'build-row');
  row.append(action, status);
  return row;
}
type Save = (r: BuildRecords) => void;

export function ledger(
  host: HTMLElement,
  p: ArtProject,
  mode: 'parts' | 'purchases' | 'service',
  save: Save,
  purchase?: string,
  openProcurement?: (focusId?: string, trigger?: HTMLElement) => void,
) {
  const root = node('div', 'build-pane');
  const records = p.records ?? emptyRecords();
  const commit: Save = (r) => save(validateRecords(r));
  if (mode === 'purchases') purchases(root, p, records, commit, purchase, openProcurement);
  else {
    const { drawing, parts } = catalog(p, units());
    if (mode === 'service') service(root, parts, records, commit);
    else {
      const canvas = node('div');
      canvas.id = 'build-part-drawing';
      const search = input('part-search', 'search'),
        select = pick('part-number'),
        yaw = input('part-yaw', 'range');
      yaw.min = '-180';
      yaw.max = '180';
      yaw.value = '32';
      const focus = input('part-only', 'checkbox');
      const count = note(''),
        details = node('div');
      count.role = 'status';
      const old = records.parts.filter(
        (n) => !parts.some((part) => part.part === n.part && part.revision === n.revision),
      );
      function current() {
        return parts.find((q) => q.code === select.value);
      }
      function draw() {
        const part = current();
        if (!part) {
          canvas.replaceChildren();
          return;
        }
        const svg = new DOMParser().parseFromString(
          diagram(drawing, 86, yaw.valueAsNumber, [part.code], focus.checked),
          'image/svg+xml',
        ).documentElement;
        svg.setAttribute('style', 'width:100%;display:block;max-height:42vh;cursor:pointer');
        canvas.replaceChildren(svg);
      }
      function show() {
        const part = current();
        draw();
        details.replaceChildren();
        if (!part) return;
        const text = input('part-note');
        text.value = part.note;
        const previous = old.find((v) => v.part === part.part);
        const summary = node('h3', '', identify(part));
        const info = note(
          'Revision ' +
            part.revision +
            ' · ' +
            (part.reference ? 'Reference only' : 'Quantity ' + part.quantity) +
            ' · ' +
            part.step,
        );
        details.append(summary, info, node('p', '', part.mount));
        if (previous)
          details.append(
            note(
              'Earlier revision ' +
                previous.revision +
                ' · ' +
                previous.note +
                '. A new note will replace this one.',
            ),
          );
        details.append(
          grid(field('Replacement note', text)),
          submit('part-save', 'Save replacement note', () => {
            const next = records.parts.filter((v) => v.part !== part.part);
            if (text.value.trim()) next.push({ ...partIdentity(part), note: text.value.trim() });
            commit({ ...records, parts: next });
          }),
        );
      }
      function filter(code = select.value) {
        const query = search.value.trim().toLocaleLowerCase();
        const matches = parts.filter((q) =>
          [q.name, q.code, q.revision, q.step, q.mount, q.note].some((s) =>
            s.toLocaleLowerCase().includes(query),
          ),
        );
        select.replaceChildren(...matches.map((q) => new Option(identify(q), q.code)));
        if (matches.some((q) => q.code === code)) select.value = code;
        select.disabled = !matches.length;
        count.textContent =
          matches.length +
          ' of ' +
          parts.length +
          ' parts' +
          (!matches.length ? ' · Clear search to see the full drawing.' : '');
        show();
      }
      canvas.onclick = (e) => {
        const code =
          e.target instanceof Element
            ? e.target.closest('[data-piece]')?.getAttribute('data-piece')
            : null;
        if (!code) return;
        if (![...select.options].some((o) => o.value === code)) search.value = '';
        filter(code);
      };
      search.oninput = () => filter();
      select.onchange = show;
      yaw.oninput = draw;
      focus.onchange = draw;
      root.append(
        node('h2', '', 'Part finder'),
        note(
          'Select a numbered part or tap the drawing. Dashed shapes are references. Confirm mounting details on the real build.',
        ),
        grid(field('Search parts', search), field('Part number', select)),
        count,
        canvas,
        grid(field('View angle', yaw), field('Isolate selected part', focus)),
        details,
      );
      for (const v of old)
        if (!parts.some((q) => q.part === v.part))
          root.append(
            note('No current part · ' + identify(v) + ' · Revision ' + v.revision + ' · ' + v.note),
          );
      filter();
    }
  }
  host.append(root);
}

function service(root: HTMLElement, parts: CatalogPart[], records: BuildRecords, save: Save) {
  const select = pick('service-part'),
    date = input('service-date', 'date'),
    symptoms = input('service-symptoms'),
    replacement = input('service-replacement'),
    checks = input('service-checks');
  const now = new Date();
  date.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  select.append(...parts.map((v) => new Option(identify(v) + ' · ' + v.revision, v.code)));
  root.append(
    node('h2', '', 'Service history'),
    note(
      'Record maintenance against the fitted revision. Service details and part notes stay private unless you include notes when sharing.',
    ),
    grid(
      field('Serviced part', select),
      field('Service date', date),
      field('Symptoms or work', symptoms),
      field('Replacement', replacement),
      field('Checks and results', checks),
    ),
    submit('service-add', 'Add service entry', () => {
      const part = parts.find((q) => q.code === select.value);
      if (!part) throw Error('Select a part.');
      const entry = {
        ...partIdentity(part),
        id: crypto.randomUUID(),
        date: date.value,
        symptoms: symptoms.value.trim(),
        replacement: replacement.value.trim(),
        checks: checks.value.trim(),
      };
      save({ ...records, service: [...records.service, entry] });
    }),
  );
  const list = node('ol', 'build-list');
  list.id = 'build-service-list';
  const byPart = new Map(parts.map((v) => [v.part, v]));
  for (const item of [...records.service].reverse().sort((a, b) => b.date.localeCompare(a.date))) {
    const v = byPart.get(item.part);
    const current = v?.revision === item.revision ? v : undefined;
    const li = node('li');
    li.append(
      node('strong', '', item.date + ' · ' + identify(current ?? item)),
      note(
        'Revision ' +
          item.revision +
          ' · ' +
          (!v
            ? 'Part no longer in build'
            : current
              ? 'Current revision' +
                (current.code === item.code ? '' : ' · Originally recorded as ' + item.code)
              : 'Earlier revision'),
      ),
    );
    for (const [key, text] of [
      ['Work', item.symptoms],
      ['Replacement', item.replacement],
      ['Checks', item.checks],
    ] as const)
      if (text) li.append(node('p', '', key + ' · ' + text));
    list.append(li);
  }
  root.append(node('h3', '', 'Recorded work · ' + records.service.length), list);
}

function purchases(
  root: HTMLElement,
  p: ArtProject,
  records: BuildRecords,
  save: Save,
  purchase?: string,
  openProcurement?: (focusId?: string, trigger?: HTMLElement) => void,
) {
  const { rows, unmatched, currency, scope } = procurement(p);
  const select = pick('purchase-item'),
    filter = pick('purchase-filter'),
    details = node('div');
  const count = note('');
  count.role = 'status';
  const left = rows.filter((row) => row.missing !== 0);
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = row.supplier || 'Unassigned';
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  filter.append(
    ...['All items', 'Still needed', 'Ordered', 'Received', 'Covered', 'Review'].map(
      (v) => new Option(v, v),
    ),
  );
  function refresh() {
    const selected = select.value || (purchase === '__procurement__' ? '' : purchase);
    select.replaceChildren();
    let suppliers = 0;
    for (const [vendor, group] of groups) {
      const matches = group.filter(
        (row) =>
          filter.value === 'All items' ||
          (filter.value === 'Still needed'
            ? row.missing !== 0
            : filter.value === 'Review'
              ? row.stale || row.missing === null
              : row.state === filter.value),
      );
      if (!matches.length) continue;
      const opt = node('optgroup');
      opt.label = vendor + ' · ' + matches.length;
      for (const { line, state, missing } of matches) {
        opt.append(
          new Option(
            [line.name, line.source, state, missing ? missing + ' packs left' : '']
              .filter(Boolean)
              .join(' · '),
            line.id,
          ),
        );
      }
      select.append(opt);
      suppliers++;
    }
    if (selected && [...select.options].some((o) => o.value === selected)) select.value = selected;
    select.disabled = !select.options.length;
    count.textContent =
      select.options.length +
      ' items in ' +
      suppliers +
      ' supplier groups · ' +
      left.length +
      ' lines still needed overall.';
    show();
  }
  function show() {
    const row = rows.find((v) => v.line.id === select.value);
    details.replaceChildren();
    if (!row) {
      details.append(note('No matching purchases. Check the filter and Budget scope.'));
      return;
    }
    const { line, revision, supplier, state, packs, missing, stale } = row;
    const current = records.purchases.find((v) => v.id === line.id);
    const vendor = input('purchase-supplier'),
      status = pick('purchase-status'),
      amount = input('purchase-packs', 'number');
    vendor.maxLength = 240;
    vendor.value = supplier;
    for (const key of orderStates)
      status.append(new Option(key.charAt(0).toUpperCase() + key.slice(1), key));
    status.value = current?.status ?? 'planned';
    amount.step = '1';
    amount.min = '1';
    const ordered = () => status.value === 'ordered' || status.value === 'received';
    function statusChange() {
      amount.disabled = !ordered();
      if (ordered() && !amount.value) amount.value = String(packs || Math.max(1, line.packs ?? 1));
    }
    status.onchange = statusChange;
    statusChange();
    const n = (v: number | null) => (v === null ? 'Unknown' : String(v));
    details.append(
      node('h3', '', line.name + ' · ' + state),
      note(line.source),
      node(
        'p',
        '',
        [
          'Required ' + n(row.needed) + ' ' + line.unitNeeded,
          'On hand ' + line.owned,
          'Pack of ' + line.pack,
          'Pack price ' + (line.price === null ? 'Unknown' : money(line.price, currency)),
          'Budget packs ' + n(line.packs),
          'Still needed ' + n(missing),
        ].join(' · '),
      ),
    );
    if (line.covered) details.append(note('Kit credit · ' + line.covered + ' ' + line.unitNeeded));
    if (stale)
      details.append(
        note(
          'Build or stock changed. Earlier orders give no credit until reviewed. Check quantities in Budget and confirm this order again.',
        ),
      );
    if (line.packs === null)
      details.append(
        note(
          'Enter the missing quantity or supply details in Budget. This item will stay on the missing list.',
        ),
      );
    details.append(
      grid(
        field('Supplier', vendor),
        field('Order status', status),
        field('Ordered or received packs', amount),
      ),
      submit('purchase-save', 'Save order', () => {
        const value = orderStates.find((key) => key === status.value);
        if (!value) throw Error('Choose an order status.');
        if (row.budgetStale)
          throw Error('Review changed items in Budget first, including any shared spool entries.');
        const edit: Purchase = {
          id: line.id,
          revision,
          supplier: vendor.value.trim(),
          status: value,
          packs: ordered() ? amount.valueAsNumber : 0,
        };
        save({
          ...records,
          purchases: [...records.purchases.filter((v) => v.id !== line.id), edit],
        });
      }),
    );
  }
  const proc = records.procurement;
  const hasProc = Boolean(
    proc &&
    (proc.quotes.length || proc.suppliers.length || proc.orders.length || proc.selections.length),
  );
  const privateCost = input('missing-private', 'checkbox');
  const csv = button('Download missing items', () => {
    if (!hasProc || !proc) {
      download(missingCsv(p, privateCost.checked), 'text/csv;charset=utf-8', 'missing-items.csv');
      return;
    }
    void import('./procurement-output.mjs')
      .then(({ procurementCsv }) =>
        download(
          procurementCsv(p, proc, {
            privacy: privateCost.checked ? 'private-order-list' : 'shared-design',
            uiFilterActive: filter.value !== 'All items',
            uiFilterDescription: filter.value !== 'All items' ? filter.value : undefined,
          }),
          'text/csv;charset=utf-8',
          privateCost.checked ? 'procurement-order-list.csv' : 'missing-items.csv',
        ),
      )
      .catch(() =>
        download(missingCsv(p, privateCost.checked), 'text/csv;charset=utf-8', 'missing-items.csv'),
      );
  });
  csv.id = 'build-missing';
  csv.disabled = !left.length && !hasProc;
  const compare = openProcurement
    ? button('Compare & plan orders…', () => openProcurement(select.value || undefined, compare))
    : undefined;
  if (compare) compare.id = 'build-open-procurement';
  root.append(
    node('h2', '', 'Purchases'),
    note(
      'Budget · ' +
        scope +
        ' · ' +
        currency +
        '. Edit pricing and existing stock in Budget. Record total packs for the current order here. Ordered and received packs reduce this shopping list only.',
    ),
    ...(compare ? [compare] : []),
    grid(field('Show purchases', filter), field('Item by supplier', select)),
    count,
    details,
    node('h3', '', 'Missing items'),
    note(
      'Includes unresolved quantities across this scope. Check pack sizes and shared stock before ordering.',
    ),
    field('Include suppliers, quote sources, prices and order status in CSV', privateCost),
    csv,
  );
  if (unmatched.length)
    root.append(
      note(
        unmatched.length +
          ' orders have no active item in this scope. Recheck exclusions and changed parts in Budget.',
      ),
    );
  filter.onchange = refresh;
  select.onchange = show;
  refresh();
}
