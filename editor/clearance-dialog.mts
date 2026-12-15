import type { Design, PlanningClearances } from '../model.mjs';
import { clearanceReport, setPlanningClearances } from '../hardware/planning-clearances.mjs';
import { showDialog, $, factor, units, shown, errorMessage } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}
export function openClearanceDialog({ getDesign, commit, safe }: Actions): void {
  if (document.getElementById('clearance-dialog')) return;
  const source = getDesign(),
    conversion = factor(),
    unit = units();
  const dialog = document.createElement('dialog');
  dialog.id = 'clearance-dialog';
  dialog.setAttribute('aria-labelledby', 'clearance-title');
  const heading = document.createElement('div'),
    title = document.createElement('h1'),
    intro = document.createElement('p');
  heading.className = 'layout-dialog-heading';
  title.id = 'clearance-title';
  title.textContent = 'Planning clearances';
  intro.className = 'group-hint';
  intro.textContent =
    'Enter your own planning allowances. Blank disables a check; zero reports contact or overlap. No universal safe spacing is assumed. Surface checks use visible/opening envelopes; underside checks use measured footprints and plates.';
  heading.append(title, intro);
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const definitions = [
    ['surfaceGap', 'surface-gap', 'Surface gap'],
    ['surfaceEdge', 'surface-edge', 'Surface edge allowance'],
    ['undersideGap', 'underside-gap', 'Underside gap'],
    ['undersideEdge', 'underside-edge', 'Underside edge allowance'],
  ] as const;
  const readers = definitions.map(([key, id, label]) => {
    const wrap = document.createElement('label'),
      input = document.createElement('input');
    const initial = source.clearances?.[key] ?? null;
    Object.assign(input, {
      id: 'clearance-' + id,
      type: 'number',
      step: 'any',
      min: '0',
      max: shown(12),
      placeholder: 'Disabled',
      value: initial === null ? '' : shown(initial),
    });
    wrap.append(label + ' (' + unit + ')', input);
    fields.append(wrap);
    return {
      key,
      read: () => {
        if (input.validity.badInput || !input.validity.valid)
          throw Error(
            'Invalid ' +
              label.toLowerCase() +
              '. Enter a nonnegative allowance up to ' +
              shown(12) +
              ' ' +
              unit +
              '.',
          );
        if (input.value === '') return null;
        if (initial !== null && input.valueAsNumber === Number(shown(initial))) return initial;
        return input.valueAsNumber === Number(shown(12)) ? 12 : input.valueAsNumber / conversion;
      },
    };
  });
  const feedback = document.createElement('p'),
    details = document.createElement('ul');
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  let candidate: Design | undefined;
  function preview(): void {
    candidate = undefined;
    apply.disabled = true;
    details.replaceChildren();
    feedback.classList.remove('problem');
    try {
      const values: PlanningClearances = {
        surfaceGap: null,
        surfaceEdge: null,
        undersideGap: null,
        undersideEdge: null,
      };
      for (const r of readers) values[r.key] = r.read();
      const next = setPlanningClearances(source, values),
        report = clearanceReport(next, unit);
      feedback.textContent =
        report.summary ||
        'All optional clearance checks are disabled. Existing geometry warnings remain active.';
      for (const warning of report.warnings) {
        const li = document.createElement('li');
        li.textContent = warning;
        details.append(li);
      }
      details.hidden = !report.warnings.length;
      feedback.classList.toggle('problem', report.count > 0);
      if (JSON.stringify(next) !== JSON.stringify(source)) {
        candidate = next;
        apply.disabled = false;
      }
    } catch (error) {
      feedback.textContent = errorMessage(error);
      feedback.classList.add('problem');
    }
  }
  const actions = document.createElement('div'),
    cancel = document.createElement('button'),
    apply = document.createElement('button');
  actions.className = 'actions layout-dialog-actions';
  cancel.type = apply.type = 'button';
  cancel.textContent = 'Cancel';
  apply.textContent = 'Apply clearances';
  apply.id = 'clearance-apply';
  apply.className = 'primary';
  cancel.addEventListener('click', () => dialog.close());
  apply.addEventListener('click', () =>
    safe(() => {
      if (!candidate || apply.disabled) return;
      if (getDesign() !== source) {
        feedback.textContent = 'Design changed. Close and reopen.';
        apply.disabled = true;
        return;
      }
      const next = candidate;
      dialog.close();
      commit(next, 'Planning clearances updated. Geometry unchanged.');
    }),
  );
  actions.append(cancel, apply);
  fields.addEventListener('input', preview);
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      $('planning-clearances').focus();
    },
    { once: true },
  );
  dialog.append(heading, fields, feedback, details, actions);
  $('workspace').append(dialog);
  preview();
  showDialog(dialog);
}
export function renderClearanceReport(
  container: HTMLElement,
  design: Design,
  unit: ReturnType<typeof units>,
): void {
  if (!container.isConnected) return;
  const report = clearanceReport(design, unit),
    note = document.createElement('p'),
    list = document.createElement('ul');
  note.textContent = report.summary;
  container.replaceChildren(note);
  for (const warning of report.warnings) {
    const li = document.createElement('li');
    li.textContent = warning;
    list.append(li);
  }
  if (report.warnings.length) container.append(list);
  if (report.count) container.parentElement?.classList.add('problem');
}
