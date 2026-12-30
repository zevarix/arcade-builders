import type { Cabinet } from './cabinet-model.mjs';
import { node, button } from './legend-elements.mjs';
import { confirmWorkshop, readyButton } from './ready-panels.mjs';
import type { Workshop } from './ready-record.mjs';
import type { reviewWorkshop } from './ready-review.mjs';
import {
  discrepancyCount,
  discrepancyState,
  maxEntries,
  maxRetests,
  newDiscrepancy,
  resolved,
  retest,
} from './first-discrepancies.mjs';

export function firstLog(
  c: Cabinet,
  w: Workshop,
  plan: ReturnType<typeof reviewWorkshop>,
  revision: string,
  edit: () => void,
) {
  const box = node('details', 'wr-carry');
  box.id = 'ready-log';
  const heading = node('summary');
  const label = node('label', 'wr-field', 'Affected piece or player');
  const subject = node('select');
  subject.id = 'ready-affected';
  const dock = c.mount?.source;
  const subjects = [
    'Cabinet',
    ...(dock?.kind === 'arcade-builders-dock'
      ? [...dock.slots.map((slot, i) => 'C' + (i + 1) + ' · ' + slot.label), 'RX · Receiver']
      : []),
    ...plan.labels.map((part) => part.id + ' · ' + part.name),
    ...plan.hardware.groups.flatMap((g) => g.rows.map((row) => g.label + ' · ' + row.label)),
  ];
  for (const title of subjects)
    subject.add(new Option(title, Array.from(title).slice(0, 110).join('')));
  label.append(subject);
  const entries = node('div');
  const add = button('Add discrepancy', () => {
    (w.discrepancies ??= []).unshift(newDiscrepancy(subject.value, revision));
    edit();
    show(0);
    entries.querySelector('input')?.focus();
  });
  add.id = 'ready-add-issue';
  box.append(
    heading,
    node(
      'p',
      'group-hint',
      'Private workshop record. Include units. Incomplete entries stay open. A new revision requires a fresh retest.',
    ),
    label,
    add,
    entries,
  );
  function summary() {
    const total = w.discrepancies?.length ?? 0;
    heading.textContent =
      'Build discrepancies · ' + discrepancyCount(w, revision) + ' open of ' + total;
    add.disabled = total >= maxEntries;
    if (add.disabled) add.textContent = 'Record full · ' + maxEntries + ' entries';
    else add.textContent = 'Add discrepancy';
  }
  function show(active = -1) {
    summary();
    entries.replaceChildren();
    for (const [i, d] of (w.discrepancies ?? []).entries()) {
      const entry = node('details');
      entry.open = i === active;
      const title = node('summary');
      const state = () => {
        title.textContent = d.subject + ' · ' + discrepancyState(d, revision);
      };
      state();
      entry.append(title, node('p', 'group-hint', 'Opened on ' + d.opened.slice(0, 12)));
      const closed = resolved(d, revision);
      const record = (passed: boolean) => {
        retest(d, revision, passed);
        edit();
        show(i);
      };
      const fail = button('Failed · keep open', () => record(false));
      const pass = button('Passed · close', () => record(true));
      function refresh() {
        state();
        summary();
        pass.disabled = fail.disabled =
          d.evidenceRevision !== revision ||
          !d.expected ||
          !d.observed ||
          !d.correction ||
          !d.evidence;
      }
      function field(key: 'expected' | 'observed' | 'correction' | 'evidence', caption: string) {
        const field = node('label', 'wr-field', caption);
        const input = node('input');
        input.autocomplete = 'off';
        input.id = 'ready-issue-' + i + '-' + key;
        input.maxLength = 240;
        input.value = d[key];
        input.oninput = () => {
          d[key] = input.value.trim();
          d.closed = false;
          d.evidenceRevision = key === 'evidence' && d.evidence ? revision : null;
          refresh();
          edit();
        };
        field.append(input);
        entry.append(field);
      }
      if (d.tests.length) {
        entry.append(
          node('p', '', 'Expected · ' + d.expected),
          node('p', '', 'Observed · ' + d.observed),
        );
      } else {
        field('expected', 'Expected');
        field('observed', 'Observed');
      }
      for (const t of d.tests)
        entry.append(
          node(
            'p',
            'wr-callout',
            (t.passed ? 'Passed' : 'Failed') +
              ' · ' +
              t.revision.slice(0, 12) +
              ' · ' +
              t.correction +
              ' · ' +
              t.evidence,
          ),
        );
      const actions = node('div', 'actions');
      if (closed)
        actions.append(
          button('Reopen', () => {
            d.closed = false;
            edit();
            show(i);
          }),
        );
      else if (d.tests.length >= maxRetests)
        entry.append(node('p', '', 'Retest history full. Continue in a new record.'));
      else {
        field('correction', 'Corrective work');
        field('evidence', 'Retest evidence');
        const hint = node('p', 'group-hint', 'Enter fresh retest evidence after any change.');
        entry.append(hint);
        actions.append(fail, pass);
        refresh();
      }
      actions.append(
        readyButton('issue-' + i + '-remove', 'Remove entry', async () => {
          if (
            await confirmWorkshop('Remove this discrepancy and its retest history?', 'Remove entry')
          ) {
            w.discrepancies?.splice(i, 1);
            edit();
            show();
            add.focus();
          }
        }),
      );
      entry.append(actions);
      entries.append(entry);
      if (entry.open && box.isConnected) title.focus();
    }
  }
  show();
  return box;
}
