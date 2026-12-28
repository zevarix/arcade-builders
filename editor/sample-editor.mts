import { $, showDialog, errorMessage } from './dom.mjs';
import { labeledField, fieldGrid } from './desktop-dom.mjs';
import { download } from './downloads.mjs';
import {
  outcomes,
  setupFields,
  questions,
  question,
  parseSample,
  compareReading,
  sampleLimit,
} from './sample-check.mjs';
export function openSample(trigger: HTMLButtonElement) {
  if (document.getElementById('sample-editor') || !trigger.closest('dialog')?.open) return;
  const d = document.createElement('dialog'),
    title = document.createElement('h1'),
    select = document.createElement('select'),
    detail = document.createElement('p'),
    claims = document.createElement('ul'),
    hint = document.createElement('p'),
    status = document.createElement('p'),
    save = document.createElement('button'),
    file = document.createElement('input');
  d.id = 'sample-editor';
  claims.style.paddingInlineStart = '1.3rem';
  title.id = 'sample-title';
  title.textContent = 'Compare a sample';
  d.setAttribute('aria-labelledby', title.id);
  select.id = 'sample-part';
  for (const q of questions) select.add(new Option(q.title, q.id));
  function field(key: string, numeric = false) {
    const input = document.createElement('input');
    input.id = 'sample-' + key;
    if (numeric) {
      input.type = 'number';
      input.inputMode = 'decimal';
      input.step = 'any';
    } else input.maxLength = key === 'notes' ? 600 : 120;
    input.required = key !== 'notes';
    return input;
  }
  const sample = field('id'),
    instrument = field('instrument'),
    resolution = field('resolution', true),
    reading = field('reading', true),
    notes = field('notes');
  const setup = document.createElement('details');
  const heading = document.createElement('summary');
  heading.textContent = 'Installation record';
  const help = document.createElement('p');
  help.textContent =
    'Use millimetres and identify the exact assembly. Keep the outcome Pending until the trial. Give a reason where a field does not apply. The result is your observation on this setup only.';
  const fields = setupFields.map(([key, label]) => ({ key, label, input: field(key) }));
  for (const { input } of fields) input.required = false;
  const outcome = document.createElement('select');
  outcome.id = 'sample-outcome';
  for (const value of outcomes) outcome.add(new Option(value, value));
  setup.append(
    heading,
    help,
    ...fields.map(({ label, input }) => row(label, input)),
    row('Observed fit', outcome),
  );
  const inputs = [sample, instrument, resolution, reading, notes, ...fields.map((f) => f.input)];
  hint.textContent =
    'Save one JSON file per sample. Readings stay private and leave the catalog unchanged. Check physical fit separately.';
  detail.id = 'sample-datum';
  reading.setAttribute('aria-describedby', detail.id);
  status.setAttribute('role', 'status');
  status.style.overflowWrap = 'anywhere';
  file.type = 'file';
  file.accept = '.json,application/json';
  file.id = 'sample-file';
  file.style.maxWidth = '100%';
  save.type = 'button';
  save.textContent = 'Save sample JSON';
  save.id = 'sample-save';
  save.className = 'primary';
  function row(title: string, control: HTMLInputElement | HTMLSelectElement) {
    const field = labeledField(title, control);
    field.className = 'layout-field';
    control.style.cssText = 'width:100%;min-width:0';
    return field;
  }
  d.append(
    title,
    hint,
    row('Specification to check', select),
    detail,
    claims,
    fieldGrid(
      labeledField('Sample ID and revision', sample),
      labeledField('Instrument', instrument),
      labeledField('Resolution (mm)', resolution),
      labeledField('Reading (mm)', reading),
    ),
    setup,
    row('Observations', notes),
    status,
    save,
    row('Open sample JSON', file),
  );
  let request = 0;
  let part = select.value,
    dirty = false;
  function discard() {
    return !dirty || window.confirm('Discard unsaved sample measurements?');
  }
  function current() {
    return parseSample(
      JSON.stringify({
        kind: 'arcade-builders-sample',
        version: 2,
        setup: {
          ...Object.fromEntries(fields.map(({ key, input }) => [key, input.value])),
          outcome: outcome.value,
        },
        part,
        sample: sample.value,
        instrument: instrument.value,
        resolution: resolution.valueAsNumber,
        measured: reading.valueAsNumber,
        notes: notes.value,
      }),
    );
  }
  const comparisons = document.createElement('div');
  comparisons.setAttribute('aria-live', 'polite');
  status.before(comparisons);
  function refresh() {
    comparisons.replaceChildren();
    for (const [i, c] of question(part).claims.entries()) {
      const x = reading.valueAsNumber;
      if (x >= 0.000001 && x <= 10000) {
        const row = document.createElement('p');
        row.textContent = i + 1 + ' · ' + c.title + ' — ' + compareReading(c, x);
        comparisons.append(row);
      }
    }
    try {
      current();
      save.disabled = false;
      status.textContent = dirty ? 'Unsaved sample' : 'Ready';
    } catch (e) {
      save.disabled = true;
      status.textContent = errorMessage(e);
    }
  }
  function show() {
    const q = question(part);
    detail.textContent = q.measure;
    claims.replaceChildren();
    for (const c of q.claims) {
      const a = document.createElement('a'),
        li = document.createElement('li');
      a.href = c.url;
      a.textContent = c.title;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      li.append(a);
      claims.append(li);
    }
    refresh();
  }
  for (const input of [...inputs, outcome])
    input.oninput = () => {
      request++;
      dirty = true;
      const reset = input !== outcome && input !== notes && outcome.value !== 'Pending';
      if (reset) outcome.value = 'Pending';
      refresh();
      if (reset) status.textContent += ' · Recheck fit after edits.';
    };
  select.onchange = () => {
    if (!discard()) {
      select.value = part;
      return;
    }
    request++;
    part = select.value;
    for (const input of inputs) input.value = '';
    outcome.value = 'Pending';
    setup.open = false;
    dirty = false;
    show();
  };
  d.oncancel = (e) => {
    if (!discard()) e.preventDefault();
  };
  d.onclose = () => {
    d.remove();
    trigger.focus();
  };
  save.onclick = () => {
    try {
      download(JSON.stringify(current()) + '\n', 'application/json', 'sample-' + part + '.json');
      dirty = false;
      status.textContent = 'Sample download requested.';
    } catch (e) {
      status.textContent = errorMessage(e);
    }
  };

  file.onchange = async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    const ticket = ++request;
    try {
      if (chosen.size > sampleLimit) throw Error('Choose a sample JSON under 8 KiB.');
      const value = parseSample(
        new TextDecoder('utf-8', { fatal: true }).decode(await chosen.arrayBuffer()),
      );
      if (ticket !== request || !d.open || !discard()) return;
      part = select.value = value.part;
      sample.value = value.sample;
      instrument.value = value.instrument;
      resolution.value = String(value.resolution);
      reading.value = String(value.measured);
      notes.value = value.notes;
      for (const { input, key } of fields) input.value = value.setup?.[key] ?? '';
      outcome.value = value.setup?.outcome ?? 'Pending';
      setup.open = outcome.value !== 'Pending' || fields.some((f) => f.input.value !== '');
      dirty = false;
      show();
    } catch {
      if (ticket === request)
        status.textContent =
          'Could not open this sample. Check the file type, size and measurements.';
    }
  };
  $('workspace').append(d);
  show();
  showDialog(d);
}
