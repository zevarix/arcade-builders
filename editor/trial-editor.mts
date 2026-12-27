import { $, showDialog, errorMessage } from './dom.mjs';
import {
  newTrial,
  readTrial,
  trialPage,
  trialReview,
  type Trial,
  trialContext,
  trialFields,
  items,
  observations,
  results,
  trialFileLimit,
  type TrialPlan,
} from './trial-model.mjs';

export function recordTrial(
  plan: TrialPlan,
  trigger: HTMLButtonElement,
  download: (content: string, type: string, name: string) => void,
) {
  if (
    document.getElementById('trial-editor') ||
    !trigger.isConnected ||
    trigger.closest('dialog')?.open === false
  )
    return;
  const dialog = document.createElement('dialog'),
    heading = document.createElement('h1'),
    body = document.createElement('div'),
    note = document.createElement('p'),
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
  const file = document.createElement('input'),
    previous = document.createElement('input'),
    clear = document.createElement('button'),
    review = document.createElement('details'),
    summary = document.createElement('summary'),
    jumps = document.createElement('ol'),
    about = document.createElement('p');
  file.id = 'trial-file';
  previous.id = 'trial-previous';
  clear.id = 'trial-clear';
  clear.type = 'button';
  clear.textContent = 'Remove comparison';
  review.id = 'trial-review';
  summary.textContent = 'Review checks';
  summary.style.cursor = 'pointer';
  const context = document.createElement('p');
  review.append(summary, context, jumps);
  about.textContent =
    'Compare checks on the same plan. The earlier record is read-only and stays out of downloads.';
  about.className = 'group-hint';
  const names = items(plan.positions, plan.kind);
  let earlier: Trial | undefined;
  function updateReview() {
    const report = trialReview(trial.checks, earlier?.checks);
    context.hidden = !earlier;
    context.textContent = earlier ? trialContext(trial.details, earlier.details) : '';
    const count = 'Review checks · ' + report.summary;
    if (summary.textContent !== count) summary.textContent = count;
    clear.hidden = !earlier;
    jumps.replaceChildren();
    for (const [i, row] of report.rows.entries()) {
      if (!row.review) continue;
      const item = document.createElement('li'),
        button = document.createElement('button');
      button.type = 'button';
      button.textContent = names[i] ?? 'Inspection';
      button.style.whiteSpace = 'normal';
      button.style.textAlign = 'left';
      button.addEventListener('click', () =>
        document.getElementById('trial-' + i + '-result')?.focus(),
      );
      item.append(button, document.createElement('br'), row.text);
      jumps.append(item);
    }
    if (!jumps.childElementCount) {
      const item = document.createElement('li');
      item.textContent = 'No open checks or changes to review.';
      jumps.append(item);
    }
  }
  status.setAttribute('role', 'status');
  status.className = 'layout-feedback';
  actions.className = 'actions';
  const footer = document.createElement('div');
  footer.className = 'enclosure-footer';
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
      legend.textContent = i + 1 + ' · ' + (names[i] ?? 'Inspection');
      result.textContent = 'Result';
      select.id = 'trial-' + i + '-result';
      for (const option of results) select.add(new Option(option, option));
      select.value = row.result;
      select.addEventListener('change', () => {
        row.result = results[select.selectedIndex] ?? 'Untested';
        dirty = true;
        updateReview();
      });
      result.append(select);
      group.append(legend, result);
      inputs(group, observations, row, i + '-');
      fields.append(group);
    });
    updateReview();
  }
  fields.addEventListener('input', (e) => {
    dirty = true;
    if (e.target instanceof HTMLInputElement) updateReview();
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
  clear.addEventListener('click', () => {
    earlier = undefined;
    updateReview();
    previous.focus();
    status.textContent = 'Comparison removed. Current record unchanged.';
  });
  function picker(input: HTMLInputElement, title: string) {
    const label = document.createElement('label');
    label.textContent = title;
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'block';
    input.style.maxWidth = '100%';
    label.append(input);
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      input.value = '';
      if (!f || reading) return;
      reading = file.disabled = previous.disabled = clear.disabled = true;
      void (async () => {
        if (f.size > trialFileLimit(plan)) throw Error('Trial file is too large.');
        const next = readTrial(
          new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()),
          plan,
        );
        if (!dialog.open) return;
        if (input === previous) {
          earlier = next;
          updateReview();
          review.open = true;
          status.textContent = 'Comparing checks. Current record unchanged.';
        } else if (replace()) {
          trial = next;
          dirty = false;
          render();
          status.textContent = 'Loaded matching trial record.';
        }
      })()
        .catch((error: unknown) => {
          status.textContent = errorMessage(error);
        })
        .finally(() => {
          reading = file.disabled = previous.disabled = clear.disabled = false;
        });
    });
    return label;
  }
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
  action('close', plan.kind === 'cabinet' ? 'Back' : 'Back to plan', () => {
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
  body.style.overflowWrap = 'anywhere';
  body.append(
    note,
    picker(file, 'Open trial JSON'),
    about,
    picker(previous, 'Compare with earlier trial JSON'),
    clear,
    review,
    fields,
  );
  footer.append(status, actions);
  dialog.append(heading, body, footer);
  $('workspace').append(dialog);
  render();
  showDialog(dialog);
}
