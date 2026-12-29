import { choice, list, record } from './enclosure-input.mjs';
import type { Workshop } from './ready-record.mjs';

export const outcomes = ['Passed', 'Needs correction', 'Blocked'] as const;
export interface Trial {
  check: number;
  revision: string;
  date: string;
  outcome: (typeof outcomes)[number];
  observation: string;
  evidence: string;
}
const limit = 200;

export function observationDay(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function validDate(s: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
export function short(v: unknown, max: number): v is string {
  return (
    typeof v === 'string' &&
    v.trim().length > 0 &&
    v.length <= max &&
    !/[\p{Cc}\ud800-\udfff]/u.test(v)
  );
}

function readTrial(v: unknown, count: number): Trial {
  const { check, revision, date, outcome, observation, evidence } = record(v, [
    'check',
    'revision',
    'date',
    'outcome',
    'observation',
    'evidence',
  ]);
  if (
    typeof check !== 'number' ||
    !Number.isInteger(check) ||
    check < 0 ||
    check >= count ||
    typeof revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(revision)
  )
    throw Error('Choose a check from the current workshop.');
  if (typeof date !== 'string' || !validDate(date)) throw Error('Enter a valid observation date.');
  if (!short(observation, 512))
    throw Error('Enter what you observed in one line of up to 512 characters.');
  if (evidence !== '' && !short(evidence, 160))
    throw Error('Use a single line up to 160 characters for the evidence reference.');
  return { check, revision, date, outcome: choice(outcome, outcomes), observation, evidence };
}

export function readTrials(input: unknown, checks: boolean[]) {
  // Backups can cross the date line. A date later than the latest local
  // day anywhere on Earth is invalid even for a transferred record.
  const lastDay = new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10);
  const latest = new Map<number, Trial>();
  const trials = list(input, limit).map((v) => {
    const trial = readTrial(v, checks.length);
    if (trial.date > lastDay) throw Error('An observation cannot be in the future.');
    const previous = latest.get(trial.check);
    if (previous && previous.date > trial.date)
      throw Error('Retests must follow the previous observation.');
    latest.set(trial.check, trial);
    return trial;
  });
  for (const trial of latest.values())
    if (checks[trial.check] && trial.outcome !== 'Passed')
      throw Error('A failed or blocked check cannot be confirmed.');
  return trials;
}

// Entries never change the geometry or the workshop digest. The latest result
// for a check supersedes all previous attempts, including same-day retests.
function latest(w: Workshop, check: number) {
  const all = w.trials ?? [];
  for (let i = all.length - 1; i >= 0; i--) {
    const t = all[i];
    if (t?.check === check) return t;
  }
  return;
}
export function trialStatus(w: Workshop, check: number, revision: string) {
  const t = latest(w, check);
  if (!t) return 'Unrecorded';
  return t.revision === revision ? t.outcome : 'Retest';
}
export function trialBlocks(w: Workshop, check: number, revision: string) {
  const status = trialStatus(w, check, revision);
  return status !== 'Passed' && status !== 'Unrecorded';
}

export function recordTrial(w: Workshop, entry: Trial): Workshop {
  const trial = readTrial(entry, w.checks.length);
  if (trial.date > observationDay()) throw Error('An observation cannot be in the future.');
  const previous = latest(w, trial.check);
  if (previous && previous.date > trial.date)
    throw Error('Use a date on or after the previous trial (' + previous.date + ').');
  const trials = [...(w.trials ?? []), trial];
  if (trials.length > limit) throw Error('This workshop holds up to 200 observations.');
  const checks = w.checks.slice();
  if (trial.outcome !== 'Passed' || (previous && previous.revision !== trial.revision))
    checks[trial.check] = false;
  return { ...w, checks, trials };
}

export function trialRows(captions: string[], w: Workshop, revision: string): string[][] {
  return (w.trials ?? []).map((t) => [
    captions[t.check] ?? '',
    t.date,
    t.revision.slice(0, 12),
    t.outcome,
    t.observation,
    t.evidence,
    t.revision !== revision
      ? 'Previous revision'
      : latest(w, t.check) === t
        ? 'Current'
        : 'Earlier trial',
  ]);
}
