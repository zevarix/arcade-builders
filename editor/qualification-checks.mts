import { table } from './plan-document.mjs';
import { trialStatus, trialBlocks, trialRows } from './qualification-record.mjs';
import type { Workshop } from './ready-record.mjs';

export function confirmed(w: Workshop, i: number, revision: string) {
  return !!w.checks[i] && !trialBlocks(w, i, revision);
}
export function outstanding(w: Workshop, revision: string) {
  return w.checks.filter((_, i) => !confirmed(w, i, revision)).length;
}
export function annotate(label: HTMLLabelElement, w: Workshop, i: number, revision: string) {
  const status = trialStatus(w, i, revision);
  if (status === 'Unrecorded') return;
  const control = label.querySelector('input');
  if (control) control.disabled = trialBlocks(w, i, revision);
  label
    .querySelector('span')
    ?.append(
      ' · ' + status + (control?.disabled ? ' · Record a retest in Build qualification.' : ''),
    );
}
export function observationReport(captions: string[], w: Workshop, revision: string) {
  return (
    table(
      'Physical checks',
      ['Observation', 'Recorded'],
      captions.map((name, i) => [name, confirmed(w, i, revision) ? 'Confirmed' : 'Pending']),
    ) +
    (w.trials?.length
      ? table(
          'Private observation history',
          [
            'Check',
            'Date',
            'Workshop',
            'Outcome',
            'Observation',
            'Evidence reference',
            'Applies to',
          ],
          trialRows(captions, w, revision),
        )
      : '')
  );
}
