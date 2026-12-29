import { alternate, availableSizes, narrowest, secondSheet } from './blank-sizes.mjs';
import { layoutSummary } from './blank-layout.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Blank } from './construction-stock.mjs';
import { errorMessage, readout } from './dom.mjs';
import { button, node } from './legend-elements.mjs';
import type { Unit } from './plan-document.mjs';
import { supplyChoice, panelFit, sheetChoices, stockChangeError } from './qualification-fit.mjs';
import { decisions, evidence, grains, readWorkshop, type Workshop } from './ready-record.mjs';
import { reviewWorkshop } from './ready-review.mjs';

function guidance(c: Cabinet, row: Blank) {
  if (row.key === 'display')
    return 'Make a surround with a cutout, specify separate glazing, or document an open face. Check bezel overlap, retention and display removal.';
  if (row.key === 'marquee')
    return 'Decide whether the light box uses a made panel, a purchased face or a separate diffuser. Specify retention and service access.';
  if (row.key === 'deck') {
    if (row.outline === 'box')
      return 'This is the box bottom. Confirm wall joints, connector access and clearance below the controls.';
    if (row.outline === 'top')
      return 'Check the controller top thickness in Geometry Studio against the measured panel and hardware.';
    if (c.mount?.source.kind === 'arcade-builders-dock')
      return 'This is the cabinet ledge beneath the receiver. Account for the receiver and both removable cases separately. Verify support and removal with the other stick seated.';
    if (c.mount || c.players?.mode === 'removable')
      return 'Keep the supporting ledge distinct from the removable controls. Check supports, latch access and removal clearance.';
    return 'Check the deck thickness and support against the control bodies and wiring.';
  }
  if (row.key === 'left' || row.key === 'right')
    return 'Keep side thickness consistent with Shell. Measure inside span again after any change.';
  return 'Check the finished span, joint engagement and support. If a panel is replaced by an opening, document what carries the load.';
}

function field(title: string, control: HTMLInputElement | HTMLSelectElement) {
  const label = node('label', 'wr-field', title);
  label.append(control);
  return label;
}
function select(id: string, values: readonly string[], names: readonly string[] = values) {
  const input = node('select');
  input.id = 'bq-' + id;
  values.forEach((value, i) => input.add(new Option(names[i] ?? value, value)));
  return input;
}
function input(id: string, maxLength?: number) {
  const el = node('input');
  el.id = 'bq-' + id;
  el.autocomplete = 'off';
  if (maxLength) el.maxLength = maxLength;
  else {
    el.type = 'number';
    el.inputMode = 'decimal';
    el.step = 'any';
  }
  return el;
}

export function stockDesk(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  apply: (updated: Workshop) => void,
  close: () => void,
): HTMLElement {
  const draft = structuredClone(w);
  const choose = supplyChoice(draft);
  const original = reviewWorkshop(c, w, unit);
  const scale = unit === 'mm' ? 25.4 : 1;
  const length = (n: number) => readout(n * scale) + ' ' + unit;
  // A rounded-down minimum could leave a blank just outside the margin.
  const minimum = (n: number) =>
    Math.ceil(Number((n * scale * 1000).toPrecision(14))) / 1000 + ' ' + unit;
  const root = node('div', 'bq-stock');
  const pick = select('part', []);
  const blocked = original.layout.excluded.map((e) => e.name);
  const order = original.rows
    .map((row, i) => ({ i, label: row.label, held: blocked.includes(row.label) }))
    .sort((a, b) => Number(b.held) - Number(a.held));
  for (const { i, label, held } of order)
    pick.add(new Option((held ? 'Unplaced · ' : '') + label, String(i)));
  const tip = node('p', 'bq-tip');
  const dimensions = node('p');
  const decision = select('decision', decisions, [
    'Make',
    'Hold',
    'Separate insert',
    'Buy',
    'Opening',
  ]);
  const material = input('material', 70);
  const thickness = input('thickness');
  const basis = select('basis', evidence);
  const grain = select('grain', grains, [
    'Use sheet setting',
    'Keep grain direction',
    'Allow 90° turns',
  ]);
  const source = input('source', 160);
  const grid = node('div', 'bq-grid');
  const stockFields = [
    field('Material', material),
    field('Thickness (' + unit + ')', thickness),
    field('Evidence', basis),
  ];
  const direction = field('Grain for this part', grain);
  const spec = field('Source or specification', source);
  grid.append(field('Supply this panel', decision), ...stockFields, direction, spec);
  const sizes = node('details');
  const extra = secondSheet('bq-alternate', draft.stock, unit);
  const choices = Array.from(extra.options)
    .filter((o) => o.value)
    .map((o) => alternate(o.value));
  const width = input('width');
  const span = input('length');
  const sheetFields = node('div', 'bq-grid');
  sheetFields.append(
    field('Sheet width (' + unit + ')', width),
    field('Sheet length (' + unit + ')', span),
    field('Second sheet size', extra),
  );
  const measure = (n: number) => String(Number((n * scale).toPrecision(12)));
  width.value = measure(draft.stock.width);
  span.value = measure(draft.stock.length);
  sizes.append(
    node('summary', '', 'Sheet sizes for the whole job'),
    sheetFields,
    node(
      'p',
      'group-hint',
      'Enter available sheet sizes. Confirm supply and handling before ordering. No panel is split.',
    ),
  );
  const status = node('div', 'bq-preview');
  status.id = 'bq-preview';
  status.role = 'status';
  const suggestion = node('div');
  const actions = node('div', 'bq-actions');
  const commit = button(
    'Apply changes',
    () => {
      try {
        apply(readWorkshop(JSON.stringify(draft), c, w.cabinet));
      } catch (error) {
        status.textContent = errorMessage(error);
      }
    },
    'primary',
  );
  commit.id = 'bq-apply';
  const cancel = button('Cancel', close);
  cancel.id = 'bq-cancel';
  const next = button('Next unplaced panel', null);
  next.id = 'bq-next';
  actions.append(next, cancel, commit);
  root.append(
    node(
      'p',
      'group-hint',
      'Preview only · Review one or more panels, then apply all changes together. Applying resets physical checks.',
    ),
    field('Panel', pick),
    dimensions,
    tip,
    grid,
    sizes,
    status,
    suggestion,
    actions,
  );

  function preview() {
    const index = Number(pick.value);
    const choice = draft.decisions[index];
    const stock = choice !== 'Opening' && choice !== 'Hold';
    for (const f of stockFields) f.hidden = !stock;
    direction.hidden = choice !== 'Include';
    spec.hidden = choice === 'Hold';
    tip.textContent =
      choice === 'Opening'
        ? 'Document the entire open face and its support. For a hole in a solid panel choose Make and retain its blank.'
        : guidance(c, original.rows[index] ?? missingRow());
    suggestion.replaceChildren();
    commit.disabled = true;
    next.disabled = true;
    const invalid = [width, span, ...(stock ? [thickness] : [])].find((el) => !el.validity.valid);
    pick.disabled = !!invalid;
    if (invalid) {
      invalid.setAttribute('aria-invalid', 'true');
      sizes.open = invalid !== thickness || sizes.open;
      status.textContent = 'Correct the marked measurement before switching panels.';
      return;
    }
    try {
      if (2 * draft.stock.edge >= narrowest(draft.stock)) {
        sizes.open = true;
        status.textContent =
          'Sheet dimensions must exceed twice the edge margin of ' + length(draft.stock.edge) + '.';
        return;
      }
      const report = reviewWorkshop(c, draft, unit);
      const { layout, rows, gates } = report;
      const row = rows[index] ?? missingRow();
      const fit = panelFit(row, draft.stock);
      dimensions.replaceChildren(
        node('strong', '', row.label),
        ' · ' +
          (fit && row.width && row.span
            ? length(row.width) + ' × ' + length(row.span)
            : 'Check span and width') +
          ' · Usable stock ' +
          availableSizes(draft.stock, unit, draft.stock.edge),
      );
      const unresolved = layout.excluded.map((x) => x.name);
      const remaining = order.filter(({ label }) => unresolved.includes(label));
      for (const [j, item] of order.entries()) {
        const option = pick.options.item(j);
        if (option)
          option.textContent = (unresolved.includes(item.label) ? 'Unplaced · ' : '') + item.label;
      }
      const other = remaining.find(({ i }) => i > index) ?? remaining.find(({ i }) => i !== index);
      if (other) {
        next.disabled = false;
        next.onclick = () => {
          pick.value = String(other.i);
          load();
          pick.focus();
        };
      }
      const errors = order.flatMap(({ i, label }) => {
        const error = stockChangeError(w, draft, i);
        return error ? [label + ' · ' + error] : [];
      });
      const reason = layout.excluded.find((x) => x.name === row.label)?.reason;
      const verdict =
        choice === 'Hold'
          ? 'On hold · excluded until you decide'
          : (reason ?? (row.external ? 'Accounted for separately' : 'Placed on sheet'));
      status.replaceChildren(
        node('strong', '', verdict),
        node('p', '', layoutSummary(layout)),
        node(
          'small',
          '',
          'Pending stock decisions or measurements · ' +
            gates.missing.length +
            ' · Checks or holds · ' +
            report.issues.length,
        ),
      );
      if (errors.length) status.append(node('p', '', errors[0]));
      const label = report.labels[index];
      if (label) {
        for (const warning of report.issues)
          if (warning.startsWith(label.id + ' · ') && !warning.startsWith(row.label + ' · '))
            status.append(node('p', 'wr-alert', warning));
      }
      const displaced = remaining.filter(({ held }) => !held);
      if (displaced.length)
        status.append(
          node('p', '', 'Newly unplaced · ' + displaced.map((x) => x.label).join(', ')),
        );
      if (fit && !fit.straight && choice === 'Include' && reason) {
        suggestion.append(
          node(
            'p',
            '',
            'Unturned blank needs at least ' +
              minimum(fit.width) +
              ' × ' +
              minimum(fit.length) +
              ' with ' +
              length(draft.stock.edge) +
              ' per edge.',
          ),
        );
        if (
          fit.turned &&
          (row.grain === 'locked' || (row.grain === undefined && !draft.stock.rotate))
        )
          suggestion.append(
            node('p', '', 'This part fits turned. Allow turns only if its grain permits.'),
          );
      }
      const [best] = sheetChoices(layout, choices);
      if (best) {
        const name = Array.from(extra.options).find((o) => o.value === best.alternate)?.text;
        const use = button('Try ' + name + ' as second size', () => {
          extra.value = best.alternate;
          draft.stock.alternate = best.alternate;
          sizes.open = true;
          preview();
          extra.focus();
        });
        use.id = 'bq-best';
        suggestion.append(
          node(
            'p',
            '',
            unresolved.length -
              best.remaining +
              ' more placed · ' +
              best.remaining +
              ' unplaced · ' +
              best.sheets +
              ' sheets',
          ),
          use,
        );
      }
      commit.disabled = !!errors.length || JSON.stringify(w) === JSON.stringify(draft);
    } catch (error) {
      status.textContent = errorMessage(error);
    }
  }
  function missingRow(): never {
    throw Error('Missing panel.');
  }
  function load() {
    const index = Number(pick.value);
    const part = draft.parts[index];
    if (!part) throw Error('Missing panel.');
    decision.value = draft.decisions[index] ?? 'Hold';
    material.value = part.material;
    thickness.removeAttribute('aria-invalid');
    thickness.value = part.thickness === null ? '' : measure(part.thickness);
    source.value = part.source;
    grain.value = part.grain;
    basis.value = part.basis;
    preview();
  }
  for (const f of [width, span, thickness]) {
    f.min = String(0.000001 * scale);
    f.max = String(1000 * scale);
    f.required = f !== thickness;
  }
  pick.onchange = load;
  decision.onchange = () => {
    const part = choose(Number(pick.value), decisions[decision.selectedIndex] ?? 'Hold');
    source.value = part.source;
    basis.value = part.basis;
    preview();
  };
  extra.onchange = () => {
    if (extra.value) draft.stock.alternate = alternate(extra.value);
    else delete draft.stock.alternate;
    preview();
  };
  for (const f of [material, thickness, source, basis, grain, width, span]) {
    f.oninput = () => {
      const part = draft.parts[Number(pick.value)];
      if (!part) throw Error('Missing panel.');
      f.removeAttribute('aria-invalid');
      if (f === width || f === span) {
        if (f.validity.valid)
          draft.stock[f === width ? 'width' : 'length'] = f.valueAsNumber / scale;
      } else if (f === basis) part.basis = evidence[basis.selectedIndex] ?? 'Unknown';
      else if (f === grain) part.grain = grains[grain.selectedIndex] ?? 'sheet';
      else {
        if (f === source) part.source = source.value.trim();
        if (part.basis === 'Measured') basis.value = part.basis = 'Unknown';
        if (f === material) part.material = material.value.trim();
        if (f === thickness && f.validity.valid)
          part.thickness = f.value ? f.valueAsNumber / scale : null;
      }
      preview();
    };
  }
  load();
  return root;
}
