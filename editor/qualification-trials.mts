import type { Cabinet } from './cabinet-model.mjs';
import { errorMessage } from './dom.mjs';
import { button, node } from './legend-elements.mjs';
import type { Unit } from './plan-document.mjs';
import {
  observationDay,
  outcomes,
  recordTrial,
  trialBlocks,
  trialStatus,
} from './qualification-record.mjs';
import { inspection, type Workshop } from './ready-record.mjs';
import { positionChecks } from './qualification-guide.mjs';

function field(text: string, name: string, input: HTMLSelectElement | HTMLInputElement) {
  input.id = 'trial-' + name;
  const label = node('label', 'wr-field', text);
  label.append(input);
  return label;
}

export function trialDesk(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  revision: string,
  apply: (updated: Workshop) => void,
  close: () => void,
): HTMLElement {
  const box = node('div', 'bq-trials');
  const slots = new Map<number, number>();
  const captions = inspection(c, (check, slot) => slots.set(check, slot));
  const target = node('select');
  const prompt = node('div', 'wr-callout');
  prompt.id = 'trial-prompt';
  prompt.role = 'status';
  target.setAttribute('aria-describedby', prompt.id);
  const history = node('details');
  history.id = 'trial-history';
  const verdict = (i: number) => trialStatus(w, i, revision);
  for (const [i, text] of captions.entries())
    target.add(new Option(i + 1 + ' · ' + verdict(i) + ' · ' + text, String(i)));
  const blocked = captions.findIndex((_, i) => trialBlocks(w, i, revision));
  const first = captions.findIndex((_, i) => verdict(i) === 'Unrecorded');
  target.selectedIndex = blocked < 0 ? Math.max(0, first) : blocked;

  const status = node('p', 'group-hint');
  status.id = 'trial-error';
  status.role = 'alert';
  const fields = node('div', 'wr-fields');
  const date = node('input');
  date.type = 'date';
  date.value = date.max = observationDay();
  date.required = true;
  const outcome = node('select');
  outcome.required = true;
  outcome.add(new Option('Choose result', ''));
  for (const value of outcomes) outcome.add(new Option(value, value));
  fields.append(field('Observation date', 'date', date), field('Result', 'outcome', outcome));
  const observation = node('input');
  observation.required = true;
  observation.maxLength = 512;
  observation.autocomplete = 'off';
  const evidence = node('input');
  evidence.maxLength = 160;
  evidence.autocomplete = 'off';
  // A draft belongs to exactly one physical check. Changing the target must
  // never reassign the result or evidence to another part or controller.
  const lock = node('div', 'group-hint');
  lock.hidden = true;
  const reset = button('Discard draft and change check', () => {
    outcome.value = observation.value = evidence.value = '';
    date.value = date.defaultValue;
    status.textContent = '';
    refreshLock();
    target.focus();
  });
  date.defaultValue = date.value;
  reset.id = 'trial-reset';
  lock.append(
    node(
      'p',
      '',
      'This draft is tied to the selected check. Record or discard it before switching.',
    ),
    reset,
  );
  function refreshLock() {
    target.disabled = !!(outcome.value || observation.value || evidence.value);
    lock.hidden = !target.disabled;
  }
  for (const control of [outcome, observation, evidence]) control.oninput = refreshLock;
  const actions = node('div', 'actions');
  const cancel = button('Cancel', close);
  cancel.id = 'trial-cancel';
  const save = button(
    'Record observation',
    () => {
      const result = outcomes.find((x) => x === outcome.value);
      status.textContent = '';
      date.max = observationDay();
      if (!date.value || !date.validity.valid) {
        status.textContent = date.validity.rangeOverflow
          ? 'An observation cannot be in the future.'
          : 'Enter the observation date.';
        date.focus();
        return;
      }
      if (!result) {
        status.textContent = 'Choose a result.';
        outcome.focus();
        return;
      }
      if (!observation.value.trim()) {
        status.textContent = 'Describe what you observed or what prevented the test.';
        observation.focus();
        return;
      }
      try {
        apply(
          recordTrial(w, {
            check: target.selectedIndex,
            date: date.value,
            outcome: result,
            observation: observation.value.trim(),
            evidence: evidence.value.trim(),
            revision,
          }),
        );
      } catch (error) {
        status.textContent = errorMessage(error);
      }
    },
    'primary',
  );
  save.id = 'trial-save';
  actions.append(cancel, save);

  function show() {
    const i = target.selectedIndex;
    const slot = slots.get(i);
    const entries = (w.trials ?? []).filter((t) => t.check === i);
    const result = verdict(i);
    prompt.replaceChildren(
      node('strong', '', 'Check ' + (i + 1) + ' · ' + result),
      node('div', '', captions[i]),
    );
    prompt.classList.toggle('wr-alert', trialBlocks(w, i, revision));
    if (result === 'Retest')
      prompt.append(
        node('div', '', 'The workshop changed since this check. Repeat it on this revision.'),
      );
    if (slot !== undefined) {
      const list = node('ul');
      for (const step of positionChecks(c, unit, slot)) list.append(node('li', '', step));
      prompt.append(list);
    }
    status.textContent = '';
    save.textContent = entries.length ? 'Record retest' : 'Record observation';
    history.hidden = !entries.length;
    history.replaceChildren(node('summary', '', 'History for this check · ' + entries.length));
    for (const t of entries.reverse()) {
      const title = [t.date, t.outcome, 'Workshop ' + t.revision.slice(0, 12)];
      if (t.revision !== revision) title.push('Previous revision');
      const row = node('div');
      row.append(node('strong', '', title.join(' · ')), node('div', '', t.observation));
      if (t.evidence) row.append(node('div', 'group-hint', t.evidence));
      history.append(row);
    }
  }
  target.onchange = show;
  show();
  box.append(
    node(
      'p',
      'group-hint',
      'Private workshop ' +
        revision.slice(0, 12) +
        ' · Only record actual observations. Confirm passed checks separately in Pre-cut review.',
    ),
    field('Physical check', 'check', target),
    prompt,
    lock,
    history,
    fields,
    field(
      'Observation or reason blocked · Include units (' + unit + ') for measurements',
      'observation',
      observation,
    ),
    field('Evidence reference (optional)', 'evidence', evidence),
    node(
      'p',
      'group-hint',
      'For photos and detailed test conditions, use Cabinet → Record trial. Enter the file name or check number here.',
    ),
    status,
    actions,
  );
  return box;
}
