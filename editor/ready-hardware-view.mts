import type { Cabinet } from './cabinet-model.mjs';
import { node } from './legend-elements.mjs';
import type { Unit } from './plan-document.mjs';
import type { Workshop } from './ready-record.mjs';
import type { HardwareRow } from './ready-hardware-plan.mjs';
import {
  blankHardware,
  hardwareReview,
  hardwareStatus,
  observation,
  plannedHardware,
  supplies,
  type HardwareRecord,
} from './ready-hardware.mjs';

function hardwareFields(
  row: HardwareRow,
  r: HardwareRecord,
  title: string,
  unit: Unit,
  update: (changed: boolean) => void,
) {
  const body = node('div');
  const plan = node('ul');
  for (const line of plannedHardware(row, unit)) plan.append(node('li', '', line));
  body.append(plan);
  for (const warning of row.warnings) body.append(node('p', 'group-hint', warning));
  const fields = node('div', 'wr-fields');
  const hold = node('p', 'wr-callout');
  const measure = node('input'),
    install = node('input');
  const confirm = (input: HTMLInputElement, label: string) => {
    input.type = 'checkbox';
    input.setAttribute('aria-label', title + ' · ' + label);
    const wrapper = node('label', 'wr-check');
    wrapper.append(input, label);
    return wrapper;
  };
  function show() {
    const s = hardwareStatus(row, r);
    hold.textContent = s.hold;
    hold.hidden = !s.hold;
    measure.checked = s.measured;
    measure.disabled = !!s.missing.length || !!fields.querySelector(':invalid');
    install.checked = s.installed;
    install.disabled = !s.measured;
  }
  function changed() {
    r.observed = null;
    r.checked = false;
    show();
    update(true);
  }
  function add(label: string, input: HTMLInputElement | HTMLSelectElement) {
    const wrapper = node('label', 'wr-field', label);
    input.setAttribute('aria-label', title + ' · ' + label);
    input.autocomplete = 'off';
    wrapper.append(input);
    fields.append(wrapper);
  }
  function text(key: 'model' | 'fastener' | 'note', label: string, max: number) {
    const field = node('input');
    field.maxLength = max;
    field.value = r[key];
    field.oninput = () => {
      const value = field.value.trim();
      if (value === r[key]) return;
      r[key] = value;
      changed();
    };
    add(label, field);
  }
  function length(key: 'size' | 'recess' | 'clearance', label: string) {
    const field = node('input');
    const scale = unit === 'mm' ? 25.4 : 1;
    field.type = 'number';
    field.min = String(key === 'size' ? 0.000001 * scale : 0);
    field.max = String(1000 * scale);
    field.inputMode = 'decimal';
    field.step = 'any';
    const value = r[key];
    if (value !== null) field.value = String(Number((value * scale).toPrecision(12)));
    field.oninput = () => {
      r[key] = field.validity.valid && field.value ? field.valueAsNumber / scale : null;
      changed();
    };
    add(label + ' (' + unit + ')', field);
  }
  const source = node('select');
  for (const value of supplies) source.add(new Option(value, value));
  source.value = r.supply;
  source.onchange = () => {
    r.supply = supplies[source.selectedIndex] ?? 'Pending';
    changed();
  };
  add('Purchased part', source);
  text('model', 'Actual model or variant', 120);
  length('size', 'Measured ' + row.dimension.toLowerCase());
  if (row.recess !== undefined) length('recess', 'Recess depth, 0 if none');
  length('clearance', 'Measured clearance');
  text('fastener', 'Fastener size or retention method', 160);
  text('note', 'Fit evidence and changes', 240);
  measure.onchange = () => {
    r.observed = measure.checked ? observation(r) : null;
    r.checked = false;
    show();
    update(false);
  };
  install.onchange = () => {
    r.checked = install.checked;
    show();
    update(false);
  };
  body.append(
    fields,
    hold,
    confirm(measure, 'I compared the actual part and measurements with this plan.'),
    confirm(install, 'I checked installation, retention, travel and access on this build.'),
  );
  show();
  return body;
}

export function hardwarePanel(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  edit: () => void,
  setup: () => void,
) {
  const view = node('div');
  const { groups, total } = hardwareReview(c, w, unit);
  const count = node('p', 'wr-count');
  count.id = 'ready-hardware-count';
  count.role = 'status';
  view.append(
    node('h2', '', 'Machining and hardware'),
    count,
    node(
      'p',
      'group-hint',
      'Open a position to compare the plan with the part in hand. Record measured sizes, retention and fit. Explain substitutions here and update the cabinet before cutting. Edits reopen physical checks. Installation is a separate check after assembly.',
    ),
  );
  if (!total)
    view.append(
      node(
        'p',
        'wr-callout',
        'No planned hardware. Add controls or equipment to the cabinet to review them here.',
      ),
    );
  const entries = new Map((w.hardware ?? []).map((r) => [r.key, r]));
  const current = new Map<string, ReturnType<typeof hardwareStatus>>();
  function recount() {
    let measured = 0,
      installed = 0;
    for (const row of current.values()) {
      if (row.measured) measured++;
      if (row.installed) installed++;
    }
    count.textContent =
      total +
      (total === 1 ? ' position · ' : ' positions · ') +
      measured +
      ' measured · ' +
      installed +
      (installed === 1 ? ' installation checked' : ' installations checked');
  }
  for (const group of groups) {
    const block = node('fieldset', 'wr-list');
    block.append(
      node('legend', '', group.label + ' · ' + group.rows.length),
      node('p', 'group-hint', 'Revision ' + group.revision.slice(0, 12)),
    );
    for (const line of group.issues) block.append(node('p', 'wr-callout wr-alert', line));
    for (const line of group.notes) block.append(node('p', 'group-hint', line));
    for (const row of group.rows) {
      const r = entries.get(row.key) ?? blankHardware(row.key, w.cabinet);
      const item = node('details', 'wr-hardware');
      const summary = node('summary');
      const title = group.label + ' · ' + row.label;
      function render() {
        const state = hardwareStatus(row, r);
        current.set(row.key, state);
        summary.textContent = [
          row.label,
          r.model || row.reference,
          state.hold ? 'Hold' : '',
          state.installed ? 'Installation checked' : state.measured ? 'Measured' : r.supply,
        ]
          .filter(Boolean)
          .join(' · ');
      }
      function update(changed: boolean) {
        if (!entries.has(row.key)) {
          entries.set(row.key, r);
          (w.hardware ??= []).push(r);
        }
        render();
        recount();
        if (changed) setup();
        else edit();
      }
      render();
      item.append(summary);
      item.ontoggle = () => {
        if (item.open && item.childElementCount === 1)
          item.append(hardwareFields(row, r, title, unit, update));
      };
      block.append(item);
    }
    view.append(block);
  }
  recount();
  return view;
}
