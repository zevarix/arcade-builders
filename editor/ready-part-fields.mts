import { node } from './legend-elements.mjs';
import { supplyChoice } from './qualification-fit.mjs';
import { decisions, grains, evidence, type Workshop } from './ready-record.mjs';
import type { Unit } from './plan-document.mjs';
import { amountText } from './ready-materials.mjs';
import type { CostItem } from './cost-model.mjs';

export function purchasePanel(rows: CostItem[], unit: Unit) {
  const d = node('details');
  d.append(
    node('summary', '', 'Purchasing estimate · ' + rows.length + ' lines'),
    node(
      'p',
      'group-hint',
      'Sheet counts cover placed blanks only. Verify quantities, material, kerf, attachments and waste before ordering.',
    ),
  );
  const list = node('ul');
  for (const r of rows)
    list.append(node('li', '', r.name + ' · ' + amountText(r, unit) + ' · ' + r.source));
  d.append(list);
  return d;
}
export function partFields(
  w: Workshop,
  i: number,
  unit: Unit,
  change: () => void,
  decision?: HTMLSelectElement,
) {
  const part = w.parts[i];
  if (!part) throw Error('Missing stock record.');
  const host = node('details', 'wr-spec'),
    title = node('summary'),
    body = node('div', 'wr-fields');
  const linear = i >= w.decisions.length;
  const update = () => {
    title.textContent = [
      part.material || 'Set material',
      part.basis,
      linear
        ? 'Section in Framing'
        : part.grain === 'sheet'
          ? 'Sheet grain'
          : part.grain === 'free'
            ? 'Turns allowed'
            : 'Grain locked',
    ].join(' · ');
  };
  update();
  function add(label: string, key: string, input: HTMLInputElement | HTMLSelectElement) {
    const wrapper = node('label', 'wr-field', label);
    input.id = 'ready-' + key + '-' + i;
    input.setAttribute('aria-label', part?.id + ' · ' + label);
    wrapper.append(input);
    body.append(wrapper);
  }
  const unverify = () => {
    if (part.basis === 'Measured') basis.value = part.basis = 'Unknown';
  };
  function text(label: string, key: 'material' | 'source', max: number) {
    const input = node('input');
    if (!part) return;
    input.maxLength = max;
    input.value = part[key];
    input.autocomplete = 'off';
    input.oninput = () => {
      if (part[key] !== input.value.trim()) unverify();
      part[key] = input.value.trim();
      update();
      change();
    };
    add(label, key, input);
    return input;
  }
  text('Material', 'material', 70);
  if (!linear) {
    const scale = unit === 'in' ? 1 : 25.4;
    const thickness = node('input');
    thickness.type = 'number';
    thickness.step = 'any';
    thickness.min = '0.000001';
    thickness.max = String(1000 * scale);
    thickness.inputMode = 'decimal';
    thickness.placeholder = 'Cabinet or fallback';
    if (part.thickness !== null)
      thickness.value = String(Number((part.thickness * scale).toPrecision(12)));
    thickness.oninput = () => {
      if (!thickness.validity.valid) {
        change();
        return;
      }
      part.thickness = thickness.value ? thickness.valueAsNumber / scale : null;
      unverify();
      update();
      change();
    };
    add('Thickness (' + unit + ')', 'thickness', thickness);
    const grain = node('select');
    for (const key of grains)
      grain.add(
        new Option(
          { sheet: 'Use sheet setting', locked: 'Keep grain direction', free: 'Allow turns' }[key],
          key,
        ),
      );
    grain.value = part.grain;
    grain.onchange = () => {
      part.grain = grains[grain.selectedIndex] ?? 'sheet';
      update();
      change();
    };
    add('Grain', 'grain', grain);
  }
  const basis = node('select');
  for (const b of evidence) basis.add(new Option(b, b));
  basis.value = part.basis;
  basis.onchange = () => {
    part.basis = evidence[basis.selectedIndex] ?? 'Unknown';
    update();
    change();
  };
  add('Evidence', 'basis', basis);
  const source = text('Source or specification', 'source', 160);
  if (decision && source) {
    const choose = supplyChoice(w);
    decision.onchange = () => {
      choose(i, decisions[decision.selectedIndex] ?? 'Hold');
      source.value = part.source;
      basis.value = part.basis;
      update();
      change();
    };
  }
  host.append(title, body);
  return host;
}
