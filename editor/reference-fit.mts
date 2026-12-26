import { decimalInput, fieldGrid, labeledField } from './desktop-dom.mjs';
import { errorMessage, units } from './dom.mjs';
import { download } from './downloads.mjs';
import {
  checks,
  compareReading,
  emptyCheck,
  printCheck,
  readCheck,
  reading,
  recordLimit,
  type Check,
  type Pair,
  type Source,
} from './reference-fit-model.mjs';

function node<K extends keyof HTMLElementTagNameMap>(name: K, text = '', id = '') {
  const el = document.createElement(name);
  el.textContent = text;
  if (id) el.id = 'heritage-' + id;
  return el;
}
function note(id: string) {
  const p = node('p', '', id);
  p.role = 'status';
  return p;
}
function number(id: string) {
  const el = decimalInput(node('input', '', id));
  el.placeholder = 'Unknown';
  el.min = '0.000001';
  el.max = '1000000';
  return el;
}
function value(el: HTMLInputElement) {
  if (el.validity.badInput) throw Error('Complete the number or clear it.');
  return reading(el.value === '' ? null : el.valueAsNumber);
}
function text(id: string) {
  const field = node('input', '', id);
  field.maxLength = 160;
  return field;
}

export function referenceFit(source: Source) {
  const unit = units(),
    suffix = ' (' + unit + ')';
  const details = node('details');
  const scale = note('scale'),
    advice = node('p', '', 'transfer');
  const status = note('record-status');
  const save = node('button', 'Download check JSON', 'save-check'),
    load = node('button', 'Open check JSON', 'open-check'),
    file = node('input', '', 'file');
  save.type = load.type = 'button';
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  const variant = text('variant'),
    tool = text('instrument'),
    resolution = number('resolution');
  function pair(key: Check, expectedLabel: string, measuredLabel: string) {
    const expected = number('expected-' + key),
      measured = number('measured-' + key);
    const grid = fieldGrid(
      labeledField(expectedLabel + suffix, expected),
      labeledField(measuredLabel + suffix, measured),
    );
    const result = note('result-' + key);
    function read(): Pair {
      return { expected: value(expected), measured: value(measured) };
    }
    function show(p: Pair) {
      expected.value = p.expected?.toString() ?? '';
      measured.value = p.measured?.toString() ?? '';
    }
    return { grid, result, read, show };
  }
  const pairs = {
    X: pair('X', 'Known X', 'Printed X'),
    Y: pair('Y', 'Known Y', 'Printed Y'),
    stock: pair('stock', 'Planned stock', 'Finished stock'),
    width: pair('width', 'Required width', 'Opening width'),
    height: pair('height', 'Required height', 'Opening height'),
  };
  function check() {
    const record = emptyCheck(source, unit);
    const errors = new Map<Check, string>();
    for (const input of details.querySelectorAll<HTMLInputElement>('input[type=number]'))
      input.setAttribute('aria-invalid', String(!input.validity.valid));
    status.textContent = '';
    for (const key of checks) {
      try {
        record.readings[key] = pairs[key].read();
      } catch (err: unknown) {
        errors.set(key, errorMessage(err));
      }
    }
    const print = printCheck(record.readings);
    scale.textContent = print.summary;
    advice.textContent = errors.get('X') ?? errors.get('Y') ?? print.advice;
    for (const key of ['stock', 'width', 'height'] as const)
      pairs[key].result.textContent =
        errors.get(key) ?? compareReading(key, record.readings[key], unit);
    record.variant = variant.value;
    record.instrument = tool.value;
    try {
      record.resolution = value(resolution);
    } catch (err: unknown) {
      status.textContent = errorMessage(err);
      return null;
    }
    if (errors.size) {
      status.textContent = 'Correct the invalid measurements before downloading.';
      return null;
    }
    return record;
  }
  let dirty = false,
    edits = 0;
  details.oninput = (event) => {
    if (event.target === file) return;
    edits++;
    dirty = true;
    check();
  };
  save.onclick = () => {
    const current = check();
    if (!current) {
      details.querySelector<HTMLInputElement>('input:invalid')?.focus();
      return;
    }
    try {
      const json = JSON.stringify(current, null, 2);
      readCheck(json, source, unit);
      download(json, 'application/json', source.id + '-reference-check.json');
      dirty = false;
      status.textContent = 'Check download requested. Keep the file with your build records.';
    } catch (err: unknown) {
      status.textContent = errorMessage(err);
    }
  };
  load.onclick = () => file.click();
  async function restore(selected: File) {
    const version = edits;
    load.disabled = true;
    try {
      if (selected.size > recordLimit) throw Error('Check file exceeds 16 KiB.');
      const buffer = await selected.arrayBuffer();
      let raw: string;
      try {
        raw = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch {
        throw Error('Choose a UTF-8 reference check JSON file.');
      }
      const data = readCheck(raw, source, unit);
      if (!details.isConnected || version !== edits) return;
      if (dirty && !confirm('Replace the readings for this reference?')) return;
      variant.value = data.variant;
      tool.value = data.instrument;
      resolution.value = data.resolution?.toString() ?? '';
      for (const key of checks) pairs[key].show(data.readings[key]);
      check();
      dirty = false;
      status.textContent = 'Loaded matching reference check.';
    } catch (err: unknown) {
      status.textContent = errorMessage(err);
    } finally {
      load.disabled = false;
    }
  }
  file.onchange = () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected) void restore(selected);
  };
  const actions = node('div');
  actions.className = 'actions';
  actions.append(save, load);
  details.append(
    node('summary', 'Check print scale, stock and door'),
    node(
      'p',
      'Use your own plan and measurements. Blank fields stay unknown. Download a separate check before closing this dialog to keep your readings.',
    ),
    node('h2', 'Print scale'),
    node('p', 'Measure a known span on each axis of the print.'),
    pairs.X.grid,
    pairs.Y.grid,
    scale,
    advice,
    node('h2', 'Sheet thickness'),
    pairs.stock.grid,
    pairs.stock.result,
    node('h2', 'Front door'),
    node(
      'p',
      'Use the required cutout for your door and the clear opening inside the frame. Exclude the outer flange.',
    ),
    pairs.width.grid,
    pairs.width.result,
    pairs.height.grid,
    pairs.height.result,
    node(
      'p',
      'Clearance spans both sides. Check corner radii, fasteners, depth and swing separately on the actual parts. These comparisons cannot establish fit.',
    ),
    node('h2', 'Private check'),
    labeledField('Your variant and drawing revision', variant),
    fieldGrid(
      labeledField('Measuring tool', tool),
      labeledField('Tool resolution' + suffix, resolution),
    ),
    node(
      'p',
      'Use the same reference and units to reopen a check. The file contains only these readings and notes. It leaves the cabinet unchanged.',
    ),
    file,
    actions,
    status,
  );
  check();
  return { details, isDirty: () => dirty };
}
