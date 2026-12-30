import { button, node } from './legend-elements.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { floors, joints } from './ready-fabrication-model.mjs';
import {
  comparePrototype,
  invalidSizes,
  prototypeMaximum,
  prototypeMinimum,
  prototypeMounts,
  type Prototype,
  type PrototypeCase,
} from './ready-prototype-model.mjs';

const labels = {
  depth: 'Case depth',
  height: 'Body height',
  wall: 'Wall thickness',
  base: 'Floor thickness',
  feet: 'Foot height',
};
type Dimension = keyof typeof labels;

function comparison(c: PrototypeCase, trial: Prototype, unit: Unit) {
  const { current, alternate, areaChange } = comparePrototype(c, trial);
  const { length, area } = measurements(unit);
  const size = (...values: number[]) => values.map(length).join(' × ');
  const table = node('table', 'wr-prototype');
  table.append(node('caption', '', c.id + ' · ' + c.label + ' · Nominal dimensions'));
  const head = table.createTHead().insertRow();
  for (const label of ['Measure', 'Current', 'Trial']) {
    const header = node('th', '', label);
    header.scope = 'col';
    head.append(header);
  }
  const rows = table.createTBody();
  function row(name: string, read: (t: Prototype, result: NonNullable<typeof current>) => string) {
    const tr = rows.insertRow();
    const label = node('th', '', name);
    label.scope = 'row';
    tr.append(
      label,
      node('td', '', current ? read(c.current, current) : 'Held'),
      node('td', '', alternate ? read(trial, alternate) : 'Held'),
    );
  }
  const level = c.body.frontTop === c.body.rearTop;
  row('Body', (t) =>
    level ? size(c.body.width, t.depth, t.height) : size(c.body.width, t.depth) + ' · Sloped',
  );
  row('Wall / floor stock', (t) => length(t.wall) + ' / ' + length(t.base));
  row('Assembly', (t) => t.joint + ' · ' + t.floor);
  row('Sides × 2', (_, { blanks: b }) => (b ? size(b.length, b.height) : 'Held'));
  row('Ends × 2', (_, { blanks: b }) => (b ? size(b.width, b.height) : 'Held'));
  row('Floor', (_, { blanks: b }) => (b ? size(b.floorWidth, b.floorDepth) : 'Held'));
  row('Blank area', (_, r) => area(r.area));
  row('Empty interior', (_, r) => (r.inside ? size(...r.inside) : 'Unknown'));
  row('Mount', (t) => t.mount);
  row('Slab top above support', (_, r) => length(r.surface));
  row('Front overhang', (_, r) => length(r.overhang));
  row('Receiver room · front / top', (t, r) =>
    t.mount === 'Dock receiver' ? length(r.front) + ' / ' + length(r.top) : 'Undocked',
  );
  const holds = node('div');
  holds.append(
    node('p', '', 'Clearance unknown. Check support, latch, wiring and release on the prototype.'),
  );
  for (const [name, result] of [
    ['Current', current],
    ['Trial', alternate],
  ] as const)
    if (result?.holds.length) holds.append(node('p', '', name + ' · ' + result.holds.join(' ')));
  const change =
    areaChange === null
      ? alternate?.area != null
        ? 'Trial walls and floor · ' + area(alternate.area) + ' of blanks. Current area unknown.'
        : 'Trial area held. Review stock and layout choices.'
      : 'Walls and floor · ' +
        (areaChange === 0
          ? 'Same total blank area.'
          : area(Math.abs(areaChange)) + (areaChange < 0 ? ' less' : ' more') + ' blank area.');
  return { table, holds, change };
}

export function prototypePanel(initial: PrototypeCase, unit: Unit) {
  let c = initial;
  let trial = { ...c.current };
  let edited = false;
  const prefix = 'ready-' + c.id + '-trial-';
  const scale = unit === 'mm' ? 25.4 : 1;
  const format = (n: number) => String(Number((n * scale).toPrecision(12)));
  const panel = node('details', 'wr-list');
  panel.id = 'ready-' + c.id + '-prototype';
  const fields = node('div', 'wr-fields');
  const summary = node('p', 'wr-callout');
  summary.setAttribute('role', 'status');
  summary.id = prefix + 'status';
  const results = node('div');
  results.id = prefix + 'result';
  const inputs = new Map<Dimension, HTMLInputElement>();
  const resetters: (() => void)[] = [];
  function field(el: HTMLSelectElement | HTMLInputElement, key: string, title: string) {
    const label = node('label', 'wr-field', title);
    el.id = prefix + key;
    el.setAttribute('aria-label', c.id + ' · Trial · ' + title);
    el.autocomplete = 'off';
    label.append(el);
    fields.append(label);
  }
  function measure(key: Dimension) {
    // Draft text must never participate in workshop save validation.
    const el = node('input');
    el.inputMode = 'decimal';
    el.placeholder = key === 'depth' || key === 'height' ? 'Required' : 'Unknown';
    el.maxLength = 24;
    inputs.set(key, el);
    resetters.push(() => {
      const value = trial[key];
      el.value = value === null ? '' : format(value);
    });
    el.oninput = (event) => {
      event.stopPropagation();
      const value = el.value.trim().replace(',', '.');
      const n = /^(?:\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) / scale : NaN;
      if (key === 'depth' || key === 'height') trial[key] = n;
      else trial[key] = value ? n : null;
      edited = true;
      draw();
    };
    field(el, key, labels[key] + ' (' + unit + ')');
    return el;
  }
  function choice<K extends 'joint' | 'floor' | 'mount'>(
    key: K,
    title: string,
    options: readonly Prototype[K][],
  ) {
    const el = node('select');
    for (const option of options) el.add(new Option(option, option));
    resetters.push(() => {
      el.value = trial[key];
    });
    el.onchange = () => {
      const value = options[el.selectedIndex];
      if (!value) return;
      trial[key] = value;
      edited = true;
      draw();
    };
    field(el, key, title);
  }
  measure('depth');
  measure('height').disabled = c.body.rearTop !== c.body.frontTop;
  measure('wall');
  measure('base');
  choice('joint', 'Butt joint', joints);
  choice('floor', 'Floor seating', floors);
  choice('mount', 'Mounting', prototypeMounts);
  const feet = measure('feet');
  function draw() {
    feet.disabled = trial.mount !== 'Raised feet';
    // Keep the fields ready for keyboard focus. Refresh the table on opening
    // instead of rebuilding hidden rows for each keystroke in a stock field.
    if (!panel.open) return;
    const errors = invalidSizes(trial);
    for (const [key, el] of inputs) {
      el.setAttribute('aria-invalid', String(errors.includes(key)));
      if (errors.includes(key)) el.setAttribute('aria-describedby', summary.id);
      else el.removeAttribute('aria-describedby');
    }
    const { table, holds, change } = comparison(c, trial, unit);
    summary.classList.toggle('wr-alert', !!errors.length);
    summary.textContent = errors.length
      ? errors
          .map(
            (k) =>
              labels[k] +
              ' · Enter ' +
              format(prototypeMinimum[k]) +
              ' to ' +
              format(prototypeMaximum) +
              ' ' +
              unit +
              '.',
          )
          .join(' ')
      : change;
    results.replaceChildren(table, holds);
  }
  function reset() {
    edited = false;
    trial = { ...c.current };
    for (const restore of resetters) restore();
    draw();
  }
  const discard = button('Reset trial', reset);
  discard.id = prefix + 'reset';
  discard.setAttribute('aria-label', 'Reset trial · ' + c.id);
  panel.append(
    node('summary', '', 'Compare ' + c.id + ' · ' + c.label),
    fields,
    discard,
    summary,
    results,
  );
  panel.ontoggle = draw;
  function refresh(next: PrototypeCase) {
    c = next;
    if (edited) draw();
    else reset();
  }
  return { panel, refresh };
}
