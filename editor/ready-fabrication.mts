import type { Cabinet } from './cabinet-model.mjs';
import type { Workshop } from './ready-record.mjs';
import { prototypeCases } from './ready-prototype-model.mjs';
import { prototypePanel } from './ready-prototype.mjs';
import { node } from './legend-elements.mjs';
import { measurements, table, paragraph, section, type Unit } from './plan-document.mjs';
import {
  bases,
  fabricationPlan,
  floors,
  joints,
  newFabrication,
  stages,
  supports,
  type Fabrication,
} from './ready-fabrication-model.mjs';
export {
  fabricationPlan,
  newFabrication,
  readFabrication,
  fabricationRevision,
  carryFabrication,
  resetFabrication,
  type Fabrication,
} from './ready-fabrication-model.mjs';

type Row = ReturnType<typeof fabricationPlan>['rows'][number];
type Stock = Fabrication['cases'][number]['top'];
type Supply = Fabrication['cases'][number]['support'] | Fabrication['receiver'];
const sep = ' · ';
const title = 'Dock stock and fabrication';
const scope =
  'Count the cabinet ledge once in Stock. Track each case, one shared receiver and each support here. These blanks are separate from the cabinet sheet layout. Allow for saw kerf and waste.';
const caution =
  'Rectangular butt joints only. Verify stock, hinge travel, cable clearance and fasteners on scrap. Progress records work only and never clears a check.';
const size = (r: Row, unit: Unit) =>
  [r.width, r.span, r.thickness].map(measurements(unit).length).join(' × ');
function detail(r: Row, unit: Unit) {
  return [
    r.count === 2 ? 'Pair' : '',
    r.width && r.span
      ? size(r, unit)
      : r.id.startsWith('RX')
        ? 'See supply method'
        : 'Cut withheld',
    r.note,
  ]
    .filter(Boolean)
    .join(sep);
}
export function fabricationReport(c: Cabinet, w: Workshop, unit: Unit) {
  const plan = fabricationPlan(c, w, unit);
  if (!plan.rows.length) return '';
  return (
    section(title) +
    paragraph(scope) +
    paragraph(caution) +
    table(
      'Dock pieces and supply',
      ['Piece', 'Plan and joint', 'Material and measured stock', 'Progress'],
      plan.rows.map((r) => [
        r.id + sep + r.label,
        detail(r, unit),
        [
          r.stock.material,
          r.stock.thickness ? measurements(unit).length(r.stock.thickness) : '',
          r.stock.source,
        ]
          .filter(Boolean)
          .join(sep) || '—',
        r.mark,
      ]),
    ) +
    table(
      'Dock stock to confirm',
      ['Measure or decide'],
      plan.missing.map((m) => [m]),
    ) +
    table(
      'Dock construction holds',
      ['Resolve before cutting'],
      plan.holds.map((h) => [h]),
    )
  );
}

function field(
  parent: HTMLElement,
  id: string,
  label: string,
  control: HTMLInputElement | HTMLSelectElement,
) {
  const wrapper = node('label', 'wr-field', label);
  control.id = 'ready-' + id;
  const code = /^RX-\d+/.exec(id)?.[0] ?? id.split('-')[0];
  control.setAttribute('aria-label', code + sep + label);
  wrapper.append(control);
  parent.append(wrapper);
}

function select<T extends string>(
  parent: HTMLElement,
  id: string,
  label: string,
  options: readonly T[],
  value: T,
  save: (v: T) => void,
) {
  const el = node('select');
  for (const x of options) el.add(new Option(x, x));
  el.value = value;
  el.onchange = () => {
    const opt = options[el.selectedIndex];
    if (opt) save(opt);
  };
  field(parent, id, label, el);
  return el;
}

export function fabricationPanel(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  setup: () => void,
  edit: () => void,
) {
  const root = node('div');
  root.id = 'ready-fabrication';
  const dock = c.mount?.source;
  if (dock?.kind !== 'arcade-builders-dock') {
    root.append(node('p', '', 'This cabinet has no detachable dock.'));
    return root;
  }
  const f = w.fabrication ?? newFabrication(c);
  const scale = unit === 'in' ? 1 : 25.4;
  const changes = node('p', 'wr-callout');
  const status = node('ul');
  const refreshers = new Map<string, (r: Row) => void>();
  root.append(node('h2', '', title), node('p', 'group-hint', scope), changes);
  const prototypes = prototypeCases(c, w).map((item) => prototypePanel(item, unit));
  function draw() {
    const plan = fabricationPlan(c, w, unit);
    for (const [i, item] of prototypeCases(c, w).entries()) prototypes[i]?.refresh(item);
    const notes = [...plan.missing, ...plan.holds];
    changes.textContent =
      plan.rows.length + ' lines · ' + notes.length + ' items to review before cutting.';
    status.replaceChildren(...notes.map((x) => node('li', '', x)));
    for (const r of plan.rows) refreshers.get(r.id)?.(r);
  }
  function changed() {
    w.fabrication = f;
    setup();
    draw();
  }
  function text(
    parent: HTMLElement,
    id: string,
    label: string,
    value: string,
    max: number,
    set: (s: string) => void,
  ) {
    const el = node('input');
    el.type = 'text';
    el.autocomplete = 'off';
    el.maxLength = max;
    el.value = value;
    el.oninput = () => {
      set(el.value.trim());
      changed();
    };
    field(parent, id, label, el);
  }
  function amount(
    parent: HTMLElement,
    id: string,
    label: string,
    value: number | null,
    set: (n: number | null) => void,
  ) {
    const el = node('input');
    el.type = 'number';
    el.step = 'any';
    el.inputMode = 'decimal';
    el.placeholder = 'Unknown';
    el.min = String(0.000001 * scale);
    el.max = String(1000 * scale);
    if (value !== null) el.value = String(Number((value * scale).toPrecision(12)));
    el.oninput = () => {
      if (!el.validity.valid) {
        edit();
        return;
      }
      set(el.value ? el.valueAsNumber / scale : null);
      changed();
    };
    field(parent, id, label + ' (' + unit + ')', el);
  }
  function stock(parent: HTMLElement, id: string, label: string, s: Stock) {
    const fields = node('div', 'wr-fields');
    text(fields, id + '-material', label + ' material', s.material, 70, (x) => (s.material = x));
    amount(fields, id + '-thickness', label + ' thickness', s.thickness, (n) => (s.thickness = n));
    text(
      fields,
      id + '-source',
      label + ' measurement source',
      s.source,
      160,
      (x) => (s.source = x),
    );
    parent.append(fields);
  }
  function line(parent: HTMLElement, id: string, set: (s: Row['mark']) => void) {
    const block = node('div', 'wr-row'),
      desc = node('div'),
      name = node('strong'),
      note = node('small');
    const mark = node('select');
    mark.id = 'ready-' + id + '-progress';
    for (const stage of stages) mark.add(new Option(stage, stage));
    mark.onchange = () => {
      w.fabrication = f;
      set(stages[mark.selectedIndex] ?? 'Pending');
      edit();
      draw();
    };
    desc.append(name, note);
    block.append(desc, mark);
    parent.append(block);
    refreshers.set(id, (r) => {
      name.textContent = id + sep + r.label;
      note.textContent = detail(r, unit);
      mark.setAttribute('aria-label', name.textContent + sep + 'Progress');
      mark.value = r.mark;
    });
  }
  function group(title: string) {
    const d = node('details', 'wr-list');
    d.append(node('summary', '', title));
    root.append(d);
    return d;
  }
  function supply(d: HTMLElement, id: string, a: Supply) {
    const fields = node('div', 'wr-fields');
    const dims = node('div');
    const show = () => {
      dims.hidden = a.mode !== 'Separate base' && a.mode !== 'Cut pair';
      for (const field of dims.querySelectorAll('input')) field.disabled = dims.hidden;
    };
    if (a === f.receiver)
      select(fields, id + '-mode', 'Receiver base', bases, f.receiver.mode, (x) => {
        f.receiver.mode = x;
        show();
        changed();
      });
    else
      select(fields, id + '-mode', 'Support method', supports, a.mode, (x) => {
        a.mode = x;
        show();
        changed();
      });
    text(
      fields,
      id + '-hardware',
      'Hardware or kit reference',
      a.hardware,
      160,
      (x) => (a.hardware = x),
    );
    const widths = node('div', 'wr-fields');
    amount(widths, id + '-width', 'Blank width', a.width, (x) => (a.width = x));
    amount(widths, id + '-span', 'Blank length', a.span, (x) => (a.span = x));
    dims.append(widths);
    stock(dims, id, 'Blank', a.stock);
    show();
    d.append(fields, dims);
    line(d, id, (x) => (a.mark = x));
  }

  for (const [i, a] of f.cases.entries()) {
    const id = 'C' + (i + 1);
    const d = group(id + sep + (dock.slots[i]?.label ?? 'Case'));
    const fields = node('div', 'wr-fields');
    const top = dock.sources.find((s) => s.digest === a.digest)?.enclosure.source.design.panel;
    if (top)
      d.append(
        node(
          'p',
          '',
          'Planned top · ' +
            [top.width, top.depth, top.thickness].map(measurements(unit).length).join(' × '),
        ),
      );
    select(fields, id + '-joint', 'Butt joint', joints, a.joint, (x) => {
      a.joint = x;
      changed();
    });
    select(fields, id + '-floor', 'Floor seating', floors, a.floor, (x) => {
      a.floor = x;
      changed();
    });
    d.append(
      node(
        'p',
        'group-hint',
        'The through walls run full length. Inset floors sit between all four walls. A floor under the walls reduces each wall height.',
      ),
      fields,
    );
    stock(d, id + '-top', 'Top', a.top);
    stock(d, id + '-walls', 'Wall', a.walls);
    stock(d, id + '-base', 'Floor', a.base);
    for (const [index, suffix] of ['T', 'L', 'Rt', 'F', 'R', 'B'].entries())
      line(d, id + '-' + suffix, (x) => (a.marks[index] = x));
  }
  const rx = group('RX · Shared receiver and supports');
  rx.append(
    node(
      'p',
      'group-hint',
      'The envelope describes usable space. Enter separate blanks from actual measurements. A cut pair uses two equal supports.',
    ),
  );
  supply(rx, 'RX', f.receiver);
  for (const [i, a] of f.cases.entries()) {
    rx.append(node('h3', '', dock.slots[i]?.label));
    supply(rx, 'RX-' + (i + 1), a.support);
  }
  root.append(
    node('h3', '', 'Compare case prototypes'),
    node(
      'p',
      'group-hint',
      'Try each stick separately. Leaving Dock discards trials. They never change the plan, shopping list or confirmations.',
    ),
    ...prototypes.map(({ panel }) => panel),
    node(
      'p',
      'group-hint',
      'Blank area excludes the top, kerf and waste. Keep the slab at its original front edge. Heights start at the receiver datum or tabletop. Negative overhang leaves an exposed edge. Receiver room excludes hardware and allowances. Check each stick with the other seated.',
    ),
  );
  root.append(node('p', 'group-hint', caution), node('h3', '', 'To resolve'), status);
  draw();
  return root;
}
