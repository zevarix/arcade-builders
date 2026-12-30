import { invalid, list, record } from './enclosure-input.mjs';
import { short } from './qualification-record.mjs';
import { paragraph, section, table } from './plan-document.mjs';
import type { Workshop } from './ready-record.mjs';

export interface Discrepancy {
  subject: string;
  opened: string;
  expected: string;
  observed: string;
  correction: string;
  evidence: string;
  evidenceRevision: string | null;
  closed: boolean;
  tests: { revision: string; correction: string; evidence: string; passed: boolean }[];
}
export const maxEntries = 60;
export const maxRetests = 12;
export function newDiscrepancy(subject: string, opened: string): Discrepancy {
  return {
    subject,
    opened,
    expected: '',
    observed: '',
    correction: '',
    evidence: '',
    evidenceRevision: null,
    closed: false,
    tests: [],
  };
}
function revision(value: unknown) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : invalid();
}
function note(value: unknown) {
  return value === '' || short(value, 240) ? value : invalid();
}
export function readDiscrepancies(raw: unknown): Discrepancy[] {
  const fields = Object.keys(newDiscrepancy('', ''));
  return list(raw, maxEntries).map((entry) => {
    const d = record(entry, fields);
    const { subject, closed } = d;
    if (!short(subject, 220) || typeof closed !== 'boolean') return invalid();
    const item: Discrepancy = {
      subject,
      opened: revision(d['opened']),
      expected: note(d['expected']),
      observed: note(d['observed']),
      correction: note(d['correction']),
      evidence: note(d['evidence']),
      evidenceRevision: d['evidenceRevision'] === null ? null : revision(d['evidenceRevision']),
      closed,
      tests: list(d['tests'], maxRetests).map((raw) => {
        const t = record(raw, ['revision', 'correction', 'evidence', 'passed']);
        const { correction, evidence, passed } = t;
        if (!short(correction, 240) || !short(evidence, 240) || typeof passed !== 'boolean')
          return invalid();
        return { revision: revision(t['revision']), correction, evidence, passed };
      }),
    };
    // Once tested, keep the original observation and all previous attempts intact.
    if (item.tests.length && (!item.expected || !item.observed)) return invalid();
    if (item.evidenceRevision && !item.evidence) return invalid();
    if (closed && (!item.tests.at(-1)?.passed || item.evidence || item.correction))
      return invalid();
    return item;
  });
}
export function resolved(d: Discrepancy, current: string) {
  const last = d.tests.at(-1);
  return !!(d.closed && last?.passed && last.revision === current);
}
export function retest(d: Discrepancy, current: string, passed: boolean) {
  if (
    d.evidenceRevision !== current ||
    resolved(d, current) ||
    d.tests.length >= maxRetests ||
    ![d.expected, d.observed, d.correction, d.evidence].every((s) => short(s, 240))
  )
    throw Error('Complete the observation, correction and retest evidence first.');
  d.tests.push({
    revision: revision(current),
    correction: d.correction,
    evidence: d.evidence,
    passed,
  });
  d.evidence = d.correction = '';
  d.evidenceRevision = null;
  d.closed = passed;
}
export function discrepancyCount(w: Workshop, current?: string) {
  return w.discrepancies?.filter((d) => !(current ? resolved(d, current) : d.closed)).length ?? 0;
}
export function discrepancyState(d: Discrepancy, current: string) {
  if (resolved(d, current)) return 'Passed retest';
  if ((d.tests.at(-1)?.revision ?? d.opened) !== current) return 'Earlier revision · recheck';
  if (!d.expected || !d.observed) return 'Incomplete observation';
  return d.correction ? 'Needs retest' : 'Open';
}
export function discrepancyReport(w: Workshop, current: string) {
  if (!w.discrepancies?.length) return '';
  return (
    section('Build discrepancies') +
    paragraph(
      discrepancyCount(w, current) +
        ' open · Self-reported retests apply only to the recorded revision.',
    ) +
    w.discrepancies
      .map(
        (d) =>
          section(d.subject + ' · ' + discrepancyState(d, current)) +
          paragraph('Opened · ' + d.opened) +
          paragraph('Expected · ' + (d.expected || 'Unknown')) +
          paragraph('Observed · ' + (d.observed || 'Unknown')) +
          table(
            'Correction history',
            ['Workshop revision', 'Correction', 'Evidence', 'Result'],
            [
              ...d.tests.map((t) => [
                t.revision,
                t.correction,
                t.evidence,
                t.passed ? 'Passed' : 'Failed',
              ]),
              ...(!resolved(d, current)
                ? [
                    [
                      current,
                      d.correction || 'Pending',
                      d.evidence || 'Pending',
                      d.evidence && d.evidenceRevision !== current
                        ? 'Earlier evidence · recheck'
                        : 'Unverified',
                    ],
                  ]
                : []),
            ],
          ),
      )
      .join('')
  );
}
