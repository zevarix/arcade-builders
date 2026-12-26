import { escapeText, type Unit } from './plan-document.mjs';
export interface TrialPlan {
  digest: string;
  kind: string;
  unit: Unit;
  positions: string[];
}
export const trialFields = {
  operator: 'Operator',
  date: 'Observation date',
  build: 'Build or revision',
  instrument: 'Instrument and resolution',
  conditions: 'Conditions and setup',
  approval: 'Operator approval (name and date, optional)',
};
export const observations = {
  limit: 'Target and limits',
  observed: 'Observed value or exclusion reason',
  evidence: 'Evidence reference',
  retest: 'Correction or retest',
};
export const results = ['Untested', 'Pass', 'Fail', 'Excluded'] as const;
export type TrialRow = Record<keyof typeof observations, string> & {
  result: (typeof results)[number];
};
export interface Trial extends TrialPlan {
  format: 'arcade-trial-v1';
  details: Record<keyof typeof trialFields, string>;
  checks: TrialRow[];
}
export const trialLimit = 128 * 1024;
export function items(positions: readonly string[]) {
  return [
    'Stock, layers and envelope',
    'Installed projections, contacts and hardware stack',
    'Support, pad compression and stability',
    'Lid release, travel, stops and support',
    'Closure and retention',
    'Controls, connectors and tool access',
    'Wire slack and strain relief',
    ...positions.map(
      (slot, i) =>
        'Position ' +
        (i + 1) +
        ' · ' +
        slot +
        (positions.length > 1 ? ' with neighbors seated' : ''),
    ),
  ];
}
export function newTrial({ digest, kind, unit, positions }: TrialPlan): Trial {
  return {
    format: 'arcade-trial-v1',
    digest,
    kind,
    unit,
    positions,
    details: { operator: '', date: '', build: '', instrument: '', conditions: '', approval: '' },
    checks: items(positions).map(() => ({
      limit: '',
      observed: '',
      evidence: '',
      retest: '',
      result: 'Untested',
    })),
  };
}
function exact(value: unknown, template: object): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === Object.keys(template).length &&
    Object.keys(template).every((k) => Object.hasOwn(value, k))
  );
}
function values<T extends Record<string, string>>(value: unknown, template: T): T {
  if (
    !exact(value, template) ||
    !Object.values(value).every(
      (x) =>
        typeof x === 'string' && x.length <= 512 && !/[\p{Cc}\ud800-\udfff\ufffe\uffff]/u.test(x),
    )
  )
    throw Error('Use single lines of up to 512 characters per trial field.');
  return Object.fromEntries(Object.keys(template).map((k) => [k, value[k]])) as T;
}
export function readTrial(json: string, plan: TrialPlan): Trial {
  if (new TextEncoder().encode(json).length > trialLimit) throw Error('Trial file is too large.');
  const raw: unknown = JSON.parse(json),
    t = newTrial(plan);
  if (
    !exact(raw, t) ||
    raw['format'] !== t.format ||
    raw['digest'] !== plan.digest ||
    raw['kind'] !== plan.kind ||
    raw['unit'] !== plan.unit ||
    JSON.stringify(raw['positions']) !== JSON.stringify(plan.positions)
  )
    throw Error('Open the matching plan revision and units before loading this trial.');
  t.details = values(raw['details'], t.details);
  const rows = raw['checks'];
  if (!Array.isArray(rows) || rows.length !== t.checks.length)
    throw Error('Wrong inspection checklist.');
  t.checks = t.checks.map((template, i) => {
    const row = values(rows[i], template);
    if (!results.includes(row.result)) throw Error('Unknown inspection result.');
    return row;
  });
  const d = t.details;
  if (
    d.date &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) ||
      !Number.isFinite(Date.parse(d.date)) ||
      new Date(d.date).toISOString().slice(0, 10) !== d.date)
  )
    throw Error('Use a valid date in YYYY-MM-DD format.');
  if (d.approval.trim()) {
    if (
      !Object.values(d).every((v) => v.trim()) ||
      t.checks.some(
        (c) =>
          c.result === 'Untested' ||
          !c.observed.trim() ||
          !c.evidence.trim() ||
          (c.result !== 'Excluded' && !c.limit.trim()) ||
          (c.result === 'Fail' && !c.retest.trim()),
      )
    )
      throw Error(
        'Complete identification, limits, observations, evidence and failure follow-up, or clear approval to save a draft.',
      );
  }
  return t;
}
export function trialPage(t: Trial) {
  const fields = (labels: Record<string, string>, data: Record<string, string>) =>
    Object.entries(labels)
      .map(
        ([k, l]) =>
          '<dt>' +
          l +
          '</dt><dd>' +
          escapeText((data[k] ?? '').trim().replace(/^$/, '—')) +
          '</dd>',
      )
      .join('');
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private trial record</title><style>body{font:100%/1.45 system-ui;max-width:50rem;margin:auto;padding:1rem;overflow-wrap:anywhere}section{break-inside:avoid}dt{font-weight:bold}dd{margin:0 0 .4rem}</style><h1>Private trial record · ' +
    (t.details.approval.trim() ? 'operator entry recorded' : 'draft') +
    '</h1><p>' +
    escapeText(t.kind) +
    ' · ' +
    escapeText(t.unit) +
    ' · SHA-256 ' +
    escapeText(t.digest) +
    '</p><p>Self-reported observations only. Approval records the report, including any failures and exclusions. It does not certify fit or safety.</p><dl>' +
    fields(trialFields, t.details) +
    '</dl>' +
    t.checks
      .map(
        (row, i) =>
          '<section><h2>' +
          escapeText(items(t.positions)[i] ?? 'Inspection') +
          ' · ' +
          escapeText(row.result) +
          '</h2><dl>' +
          fields(observations, row) +
          '</dl></section>',
      )
      .join('') +
    '</html>'
  );
}
