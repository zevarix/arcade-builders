import { at } from '../model.mjs';
import { $, showDialog, errorMessage } from './dom.mjs';
import type { DxfPackage } from './dxf-model.mjs';
import {
  blankInspection,
  comparison,
  inspectionRows,
  inspectionValue,
  readInspection,
  recordLimit,
  inspectionHtml,
} from './inspection-model.mjs';

export async function openInspection(
  pkg: DxfPackage,
  trigger: HTMLButtonElement,
  download: (raw: string, type: string, name: string) => void,
) {
  const reference = await blankInspection(pkg);
  if (!trigger.closest('dialog')?.open || document.getElementById('cad-inspection')) return;
  const rows = inspectionRows(pkg);
  let record = structuredClone(reference),
    dirty = false,
    loading = false,
    index = 0;
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, value = '') => {
    const n = document.createElement(tag);
    if (value) n.textContent = value;
    return n;
  };
  const dialog = create('dialog'),
    title = create('h1', 'Check CAD measurements'),
    body = create('div'),
    status = create('p'),
    actions = create('div'),
    grid = create('div'),
    list = create('select'),
    metrics = create('div'),
    progress = create('p');
  dialog.id = 'cad-inspection';
  title.id = 'inspection-heading';
  dialog.setAttribute('aria-labelledby', title.id);
  body.className = 'dialog-body';
  grid.className = metrics.className = 'fields layout-spacing';
  actions.className = 'actions layout-dialog-actions';
  status.className = 'layout-feedback';
  status.setAttribute('role', 'status');
  const unit = record.units,
    base = 'cad-check-' + record.digest.slice(0, 12) + '-' + unit;
  const note = create(
    'p',
    'Measure in your CAD program. Use the front-left origin with X right and Y toward the rear. Read blind depths from the operation schedule. These private checks never change the export. Download JSON to resume.',
  );
  note.className = 'group-hint';
  const field = (name: string, id: string, node: HTMLElement) => {
    const label = create('label', name);
    node.id = 'inspection-' + id;
    label.append(node);
    return label;
  };
  const numeric = () => {
    const n = create('input');
    n.type = 'number';
    n.step = 'any';
    n.inputMode = 'decimal';
    n.min = '-1000000';
    n.max = '1000000';
    return n;
  };
  const app = create('input'),
    notes = create('input'),
    tolerance = numeric(),
    file = create('input');
  app.maxLength = 160;
  notes.maxLength = 512;
  tolerance.min = '0';
  file.type = 'file';
  file.accept = '.json,application/json';
  grid.append(
    field('CAD application and version', 'consumer', app),
    field('Absolute tolerance (' + unit + ')', 'tolerance', tolerance),
    field('Inspection notes', 'notes', notes),
    field('Open inspection JSON', 'file', file),
  );
  for (const [i, row] of rows.entries())
    list.add(
      new Option(i + 1 + ' · ' + row.file + ' · ' + row.handle + ' · ' + row.label, String(i)),
    );
  list.style.maxWidth = '100%';
  const current = field('Contour', 'contour', list),
    info = create('p');
  info.className = progress.className = 'group-hint';
  progress.setAttribute('role', 'status');
  let inputs: { control: HTMLInputElement; hint: HTMLElement }[] = [];
  function numberValue(input: HTMLInputElement) {
    if (!input.validity.valid)
      throw Error('Review the highlighted numeric measurement or clear it.');
    return input.value === '' ? null : inspectionValue(input.valueAsNumber);
  }
  function sync() {
    for (const { hint } of inputs) hint.textContent = '';
    progress.textContent = '';
    status.textContent = '';
    try {
      const tol = numberValue(tolerance),
        values = inputs.map(({ control }) => numberValue(control));
      record.tolerance = tol;
      record.readings[index] = values;
      record.consumer = app.value;
      record.notes = notes.value;
      const row = at(rows, index);
      for (const [j, { hint }] of inputs.entries()) {
        const c = comparison(at(row.metrics, j).target, at(values, j), tol);
        hint.textContent =
          c.result +
          (c.delta === null ? '' : ' · Δ ' + (c.delta > 0 ? '+' : '') + c.delta + ' ' + unit);
      }
      let measured = 0,
        out = 0,
        total = 0;
      for (const [i, r] of rows.entries())
        for (const [j, m] of r.metrics.entries()) {
          total++;
          const result = comparison(m.target, at(at(record.readings, i), j), tol);
          if (result.delta !== null) measured++;
          if (result.result === 'Outside tolerance') out++;
        }
      progress.textContent =
        measured +
        ' of ' +
        total +
        ' values entered · ' +
        (tol === null ? 'Tolerance unset' : out + ' outside tolerance') +
        ' · ' +
        pkg.schedule.omittedOpenings.length +
        ' openings omitted from DXF.';
      return true;
    } catch (error) {
      status.textContent = errorMessage(error);
      return false;
    }
  }
  function render() {
    const row = at(rows, index);
    list.selectedIndex = index;
    info.textContent =
      row.layer +
      ' · ' +
      unit +
      (row.metrics.some((m) => m.label.startsWith('End A'))
        ? ' · Follow the slot from the first end listed in the schedule. Compare centers of the semicircular ends.'
        : '');
    metrics.replaceChildren();
    inputs = row.metrics.map(({ label, target }, j) => {
      const control = numeric(),
        hint = create('span');
      hint.className = 'group-hint';
      hint.id = 'inspection-result-' + j;
      control.value = String(at(at(record.readings, index), j) ?? '');
      control.setAttribute('aria-describedby', hint.id);
      const wrap = field(label + ' · target ' + target + ' ' + unit, 'value-' + j, control);
      wrap.append(hint);
      metrics.append(wrap);
      return { control, hint };
    });
    sync();
  }
  const guard = (e: BeforeUnloadEvent) => e.preventDefault();
  function changed() {
    dirty = true;
    window.addEventListener('beforeunload', guard);
    sync();
  }
  for (const n of [app, notes, tolerance, metrics]) n.addEventListener('input', changed);
  list.addEventListener('change', () => {
    if (!sync()) {
      list.selectedIndex = index;
      return;
    }
    index = list.selectedIndex;
    render();
  });
  const replace = () =>
    !dirty || confirm('Leave these measurements? Check that the inspection JSON was saved first.');
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected || loading) return;
    loading = file.disabled = true;
    void (async () => {
      if (selected.size > recordLimit) throw Error('Inspection file exceeds 1 MiB.');
      const next = readInspection(
        new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer()),
        reference,
      );
      if (!dialog.open || !replace()) return;
      record = next;
      dirty = false;
      window.removeEventListener('beforeunload', guard);
      index = 0;
      app.value = record.consumer;
      notes.value = record.notes;
      tolerance.value = String(record.tolerance ?? '');
      render();
      status.textContent = 'Loaded matching inspection.';
    })()
      .catch((error: unknown) => {
        status.textContent = errorMessage(error);
      })
      .finally(() => {
        loading = file.disabled = false;
      });
  });
  function action(name: string, id: string, fn: () => void) {
    const b = create('button', name);
    b.type = 'button';
    b.id = 'inspection-' + id;
    b.addEventListener('click', fn);
    actions.append(b);
    return b;
  }
  function save(html: boolean) {
    if (!sync()) return;
    try {
      const verified = readInspection(JSON.stringify(record), reference);
      if (html) download(inspectionHtml(pkg, verified), 'text/html;charset=utf-8', base + '.html');
      else download(JSON.stringify(verified), 'application/json', base + '.json');
      status.textContent = html
        ? 'Open the downloaded HTML to print. Save JSON separately to resume.'
        : 'Verify the downloaded JSON before leaving.';
    } catch (error) {
      status.textContent = errorMessage(error);
    }
  }
  action('Save inspection JSON', 'save', () => save(false)).className = 'primary';
  action('Printable report', 'print', () => save(true));
  action('Back to DXF', 'back', () => {
    if (replace()) dialog.close();
  });
  dialog.addEventListener('cancel', (e) => {
    if (!replace()) e.preventDefault();
  });
  dialog.addEventListener(
    'close',
    () => {
      window.removeEventListener('beforeunload', guard);
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  body.append(note, grid, current, info, metrics, progress);
  dialog.append(title, body, status, actions);
  $('workspace').append(dialog);
  render();
  showDialog(dialog);
}
