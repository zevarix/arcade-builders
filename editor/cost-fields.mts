import { $, errorMessage, showDialog } from './dom.mjs';
import { choiceField, decimalInput, fieldGrid, labeledField } from './desktop-dom.mjs';
import { node } from './art-layers.mjs';
import {
  categories,
  categoryLabel,
  emptyPrint,
  addItem,
  updateLine,
  changeCurrency,
  validateBudget,
  type Budget,
  type CostLine,
  type CostFields,
  type Category,
  type PrintCost,
} from './cost-model.mjs';

function input(id: string, value: string, type = 'text') {
  const el = node('input');
  el.id = 'cost-' + id;
  el.type = type;
  el.value = value;
  el.maxLength = 2048;
  return el;
}
function amount(id: string, value: number | null, optional = false) {
  const el = decimalInput();
  el.id = 'cost-' + id;
  el.min = '0';
  el.required = !optional;
  el.value = value === null ? '' : String(value);
  if (optional) el.placeholder = 'Unknown';
  return el;
}
const maybe = (field: HTMLInputElement) => (field.value === '' ? null : field.valueAsNumber);

function editor(title: string) {
  const d = node('dialog');
  d.id = 'cost-dialog';
  const heading = node('h1', title);
  heading.id = 'cost-heading';
  d.setAttribute('aria-labelledby', heading.id);
  const form = node('form');
  const error = node('p', '', 'cost-error');
  error.role = 'alert';
  const actions = node('div', '', 'actions');
  const cancel = node('button', 'Cancel'),
    apply = node('button', 'Apply', 'primary');
  cancel.type = 'button';
  cancel.id = 'cost-cancel';
  cancel.onclick = () => d.close();
  apply.type = 'submit';
  apply.id = 'cost-apply';
  apply.setAttribute('form', 'cost-form');
  form.id = 'cost-form';
  actions.append(cancel, apply);
  const body = node('div', '', 'dialog-body');
  body.append(form);
  d.append(heading, body, error, actions);
  d.onclose = () => d.remove();
  function present(first: HTMLInputElement, save: () => void) {
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        save();
        d.close();
      } catch (e) {
        error.textContent = errorMessage(e);
      }
    };
    $('workspace').append(d);
    showDialog(d);
    first.focus();
    first.select();
  }
  return { form, present };
}

export function costsDialog(current: Budget, commit: (next: Budget) => void) {
  const { form, present } = editor('Edit costs');
  const currency = input('currency', current.currency),
    tax = amount('tax', current.tax),
    shipping = amount('shipping', current.shipping),
    contingency = amount('contingency', current.contingency);
  currency.required = true;
  currency.pattern = '[A-Za-z]{3}';
  currency.maxLength = 3;
  const warning = node('label', '', 'cost-check'),
    confirm = input('clear', '', 'checkbox');
  warning.append(
    confirm,
    'Clear prices, quote dates and shipping to change currency. There is no conversion.',
  );
  const changed = () => currency.value.toUpperCase() !== current.currency;
  function preview() {
    warning.hidden = !changed();
    confirm.required = changed();
    confirm.checked = false;
    shipping.disabled = changed();
    shipping.value = String(changed() ? 0 : current.shipping);
  }
  currency.oninput = preview;
  preview();
  form.append(
    fieldGrid(labeledField('Currency code', currency), labeledField('Shipping', shipping)),
    warning,
    fieldGrid(labeledField('Tax (%)', tax), labeledField('Contingency (%)', contingency)),
    node(
      'p',
      'Tax applies to purchases. Contingency applies after tax and shipping. Enter zero to leave a charge out.',
    ),
  );
  present(currency, () => {
    const b = changed() ? changeCurrency(current, currency.value.toUpperCase()) : current;
    commit(
      validateBudget({
        ...b,
        tax: tax.valueAsNumber,
        shipping: shipping.valueAsNumber,
        contingency: contingency.valueAsNumber,
      }),
    );
  });
}

function printInputs(
  form: HTMLFormElement,
  p: PrintCost,
  modeChanged: (v: PrintCost['mode']) => void,
) {
  const material = input('material', p.material);
  const group = input('spool-group', p.group);
  const grams = amount('grams', p.grams, true),
    supports = amount('supports', p.supports);
  const source = input('slicer', p.source);
  const included = input('included', '', 'checkbox');
  included.checked = p.included;
  supports.disabled = included.checked;
  included.onchange = () => {
    supports.disabled = included.checked;
  };
  const check = node('label', '', 'cost-check');
  check.append(included, 'Weight includes supports');
  const details = node('fieldset');
  let mode = p.mode,
    basis = p.basis;
  const method = choiceField(
    'cost-method',
    'Method',
    [
      ['filament', 'Print at home'],
      ['quote', 'Outsource'],
    ] as const,
    mode,
    (v) => {
      mode = v;
      details.hidden = details.disabled = v === 'quote';
      modeChanged(v);
    },
  );
  const weightBasis = choiceField(
    'cost-basis',
    'Weight for',
    [
      ['part', 'One part'],
      ['batch', 'Whole batch'],
    ] as const,
    basis,
    (v) => {
      basis = v;
    },
  );
  details.hidden = details.disabled = mode === 'quote';
  group.placeholder = 'Optional, e.g. blue PLA';
  source.placeholder = 'Slicer, file or revision';
  details.append(
    fieldGrid(weightBasis, labeledField('Weight (g)', grams)),
    check,
    fieldGrid(labeledField('Extra supports (g)', supports), labeledField('Slicer source', source)),
    labeledField('Shared spool group', group),
    node(
      'p',
      'Matching groups share one supply of filament. Joining a group uses its material, price and stock. Later changes apply to the whole group.',
    ),
  );
  form.append(fieldGrid(method, labeledField('Material', material)), details);
  return (): PrintCost => ({
    mode,
    material: material.value.trim(),
    group: mode === 'quote' ? '' : group.value.trim(),
    grams: mode === 'quote' ? p.grams : maybe(grams),
    basis: mode === 'quote' ? p.basis : basis,
    supports: mode === 'quote' || included.checked ? 0 : (maybe(supports) ?? 0),
    included: mode === 'quote' ? p.included : included.checked,
    source: mode === 'quote' ? p.source : source.value.trim(),
  });
}

type Apply = (next: Budget, id: string) => void;
export function itemDialog(
  b: Budget,
  revision: string,
  commit: Apply,
  line?: CostLine,
  printed = false,
) {
  const { form, present } = editor(line ? 'Edit item' : printed ? 'Add 3D print' : 'Add item');
  const print = line?.print ?? (printed ? emptyPrint() : null);
  const name = input('name', line?.name ?? ''),
    unit = input('unit', line?.unit ?? (printed ? 'part' : 'each'));
  name.required = unit.required = true;
  name.placeholder = printed ? 'e.g. Corner bracket' : 'e.g. Mounting screw';
  name.maxLength = 256;
  unit.maxLength = 32;
  let category: Category = line?.category ?? (print ? 'printing' : 'other');
  const choose = choiceField(
    'cost-category',
    'Category',
    categories.map((c) => [c, categoryLabel(c)] as const),
    category,
    (v) => {
      category = v;
    },
  );
  const qty = amount('quantity', line ? line.quantity : 1, true);
  const waste = amount('waste', line?.waste ?? 0);
  const pack = amount('pack', line?.pack ?? (print ? 1000 : 1)),
    owned = amount('owned', line?.owned ?? 0),
    price = amount('price', line?.price ?? null, true);
  pack.min = '0.000001';
  const vendor = input('vendor', line?.vendor ?? ''),
    url = input('url', line?.url ?? '', 'url'),
    date = input('date', line?.date ?? '', 'date');
  const notes = node('textarea');
  notes.id = 'cost-notes';
  notes.maxLength = 2048;
  notes.rows = 2;
  notes.value = line?.notes ?? '';
  const noteLabel = node('label', 'Notes');
  noteLabel.append(notes);
  form.append(
    fieldGrid(labeledField('Item name', name), choose),
    fieldGrid(labeledField(print ? 'Part count' : 'Quantity', qty), labeledField('Unit', unit)),
  );
  const purchase = node('div');
  function pricing(mode?: PrintCost['mode']) {
    const spool = mode === 'filament';
    if (mode !== print?.mode) {
      pack.value = spool ? '1000' : '1';
      owned.value = '0';
      price.value = '';
    } else {
      pack.value = String(line?.pack ?? (spool ? 1000 : 1));
      owned.value = String(line?.owned ?? 0);
      price.value = String(line?.price ?? '');
    }
    purchase.replaceChildren(
      fieldGrid(
        labeledField(spool ? 'Spool weight (g)' : 'Units per pack', pack),
        labeledField(spool ? 'Usable stock (g)' : 'Already owned', owned),
      ),
      fieldGrid(
        labeledField((spool ? 'Spool price' : 'Pack price') + ' (' + b.currency + ')', price),
        labeledField('Waste (%)', waste),
      ),
      node(
        'p',
        spool
          ? 'Use the weight and price of one full spool. Blank price means unknown.'
          : 'Enter the price of one pack. For a single item, set units per pack to 1. Leave unknown prices blank.',
      ),
    );
  }
  const getPrint = print ? printInputs(form, print, pricing) : undefined;
  pricing(print?.mode);
  form.append(
    purchase,
    fieldGrid(labeledField('Vendor', vendor), labeledField('Quote date', date)),
    labeledField('Vendor URL', url),
    noteLabel,
  );
  if (line?.stale)
    form.prepend(
      node(
        'p',
        'The build changed. Applying confirms this estimate against the current revision.',
        'cost-warning',
      ),
    );
  present(name, () => {
    const fields: CostFields = {
      name: name.value.trim(),
      unit: unit.value.trim(),
      quantity: maybe(qty),
      category,
      owned: owned.valueAsNumber,
      pack: pack.valueAsNumber,
      price: maybe(price),
      waste: waste.valueAsNumber,
      vendor: vendor.value.trim(),
      date: date.value,
      url: url.value.trim(),
      notes: notes.value.trim(),
      removed: false,
      print: getPrint?.() ?? null,
    };
    if (!fields.name || !fields.unit) throw Error('Enter an item name and unit.');
    if (line) {
      const changes: Partial<CostFields> = {};
      function compare<K extends keyof CostFields>(key: K) {
        if (JSON.stringify(line?.[key]) !== JSON.stringify(fields[key])) changes[key] = fields[key];
      }
      for (const key of Object.keys(fields) as (keyof CostFields)[]) compare(key);
      // A change of method changes the meaning of these three inputs too.
      if (fields.print?.mode !== line.print?.mode)
        Object.assign(changes, { price: fields.price, pack: fields.pack, owned: fields.owned });
      commit(updateLine(b, line, changes), line.id);
    } else {
      const id = 'custom-' + crypto.randomUUID();
      const { name, unit, category, quantity, ...rest } = fields;
      commit(
        addItem(
          b,
          { id, name, unit, category, quantity, source: 'Added by builder' },
          revision,
          rest,
        ),
        id,
      );
    }
  });
}
