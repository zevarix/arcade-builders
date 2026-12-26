import { $, showDialog, errorMessage } from './dom.mjs';
import {
  newTrial,
  readTrial,
  trialPage,
  trialFields,
  items,
  observations,
  results,
  trialLimit,
  type TrialPlan,
} from './trial-model.mjs';

export function recordTrial(
  plan: TrialPlan,
  trigger: HTMLButtonElement,
  download: (content: string, type: string, name: string) => void,
) {
  if (document.getElementById('trial-editor') || !trigger.closest('dialog')?.open) return;
  const dialog = document.createElement('dialog'),
    heading = document.createElement('h1'),
    body = document.createElement('div'),
    note = document.createElement('p'),
    file = document.createElement('input'),
    fields = document.createElement('div'),
    status = document.createElement('p'),
    actions = document.createElement('div');
  dialog.id = 'trial-editor';
  heading.id = 'trial-heading';
  heading.textContent = 'Private trial record';
  dialog.setAttribute('aria-labelledby', heading.id);
  body.className = 'dialog-body';
  note.textContent =
    plan.kind +
    ' · ' +
    plan.unit +
    ' · SHA-256 ' +
    plan.digest +
    ' · Keep this record with the matching plan. Download JSON to resume. Nothing here is autosaved or uploaded. Approval acknowledges all recorded results, including failures and exclusions.';
  note.style.overflowWrap = 'anywhere';
  const label = document.createElement('label');
  label.textContent = 'Open trial JSON';
  file.type = 'file';
  file.accept = '.json,application/json';
  file.id = 'trial-file';
  label.append(file);
  status.setAttribute('role', 'status');
  status.className = 'layout-feedback';
  actions.className = 'actions layout-dialog-actions';
  let trial = newTrial(plan),
    dirty = false,
    reading = false;
  const base = 'trial-' + plan.digest.slice(0, 12) + '-' + plan.unit;
  function render() {
    fields.replaceChildren();
    function inputs(
      parent: HTMLElement,
      labels: Record<string, string>,
      data: Record<string, string>,
      prefix: string,
    ) {
      const grid = document.createElement('div');
      grid.className = 'fields layout-spacing';
      for (const [k, l] of Object.entries(labels)) {
        const control = document.createElement('label'),
          input = document.createElement('input');
        control.textContent = l;
        input.type = k === 'date' ? 'date' : 'text';
        input.id = 'trial-' + prefix + k;
        input.maxLength = 512;
        input.value = data[k] ?? '';
        input.addEventListener('input', () => {
          data[k] = input.value;
        });
        control.append(input);
        grid.append(control);
      }
      parent.append(grid);
    }
    inputs(fields, trialFields, trial.details, '');
    trial.checks.forEach((row, i) => {
      const group = document.createElement('fieldset'),
        legend = document.createElement('legend'),
        result = document.createElement('label'),
        select = document.createElement('select');
      legend.textContent = items(plan.positions)[i] ?? 'Inspection';
      result.textContent = 'Result';
      select.id = 'trial-' + i + '-result';
      for (const option of results) select.add(new Option(option, option));
      select.value = row.result;
      select.addEventListener('change', () => {
        row.result = results[select.selectedIndex] ?? 'Untested';
        dirty = true;
      });
      result.append(select);
      group.append(legend, result);
      inputs(group, observations, row, i + '-');
      fields.append(group);
    });
  }
  fields.addEventListener('input', (e) => {
    dirty = true;
    status.textContent = '';
    if (e.target !== document.getElementById('trial-approval') && trial.details.approval) {
      trial.details.approval = '';
      (document.getElementById('trial-approval') as HTMLInputElement).value = '';
      status.textContent = 'Record changed. Enter approval again after review.';
    }
  });
  function replace() {
    return (
      !dirty ||
      confirm('Leave these edits? Check that your trial JSON was saved before continuing.')
    );
  }
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f || reading) return;
    reading = file.disabled = true;
    void (async () => {
      if (f.size > trialLimit) throw Error('Trial file is too large.');
      const next = readTrial(
        new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()),
        plan,
      );
      if (!dialog.open || !replace()) return;
      trial = next;
      dirty = false;
      render();
      status.textContent = 'Loaded matching trial record.';
    })()
      .catch((error: unknown) => {
        status.textContent = errorMessage(error);
      })
      .finally(() => {
        reading = file.disabled = false;
      });
  });
  function action(id: string, title: string, click: () => void) {
    const b = document.createElement('button');
    b.id = 'trial-' + id;
    b.type = 'button';
    b.textContent = title;
    b.addEventListener('click', click);
    actions.append(b);
    return b;
  }
  function write(html: boolean) {
    try {
      const checked = readTrial(JSON.stringify(trial), plan);
      if (html) download(trialPage(checked), 'text/html;charset=utf-8', base + '.html');
      else {
        download(JSON.stringify(checked), 'application/json', base + '.json');
      }
      status.textContent =
        'Check the downloaded ' +
        (html ? 'print record. Save JSON separately to resume.' : 'JSON before leaving.');
    } catch (error) {
      status.textContent = errorMessage(error);
    }
  }
  action('json', 'Save trial JSON', () => write(false)).className = 'primary';
  action('html', 'Print record', () => write(true));
  action('close', 'Back to plan', () => {
    if (replace()) dialog.close();
  });
  dialog.addEventListener('cancel', (e) => {
    if (!replace()) e.preventDefault();
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  body.append(note, label, fields);
  dialog.append(heading, body, status, actions);
  $('workspace').append(dialog);
  render();
  showDialog(dialog);
}
