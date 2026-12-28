import { escapeText, type Unit } from './plan-document.mjs';
export interface TrialStep {
  id: string;
  title: string;
  detail: string;
}
export interface TrialPlan {
  steps?: TrialStep[];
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
  format: 'arcade-trial-v1' | 'arcade-trial-v2';
  details: Record<keyof typeof trialFields, string>;
  checks: TrialRow[];
}
export const trialLimit = 128 * 1024;
// A cabinet can have eight player stations plus eight dock positions.
// Allow 24 rows of four 512-character fields at up to three UTF-8 bytes
// per code unit, plus details, position labels and JSON structure.
export function trialFileLimit(plan: TrialPlan) {
  const base = plan.kind === 'cabinet' ? 192 * 1024 : trialLimit;
  // Derive this limit from the trusted design, never from a supplied checklist.
  return base + (plan.steps?.length ?? 0) * 12 * 1024;
}

export function items(positions: readonly string[], kind?: string) {
  if (kind === 'cabinet')
    return [
      'Finished stock, layers, shell and openings',
      'Fixed deck, attachment, pitch and playing height',
      'Feet or casters, locks, restraint and loaded stability',
      'Control retention, connectors and tool access',
      'Screen mounting, ventilation and service access',
      'Door, lid and panel travel, stops and releases',
      'Cable slack, strain relief and clearance through travel',
      'Transport path with all protruding parts',
      ...positions,
    ];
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
export function trialNames(plan: TrialPlan) {
  return [...items(plan.positions, plan.kind), ...(plan.steps ?? []).map((s) => s.title)];
}
export function newTrial({ digest, kind, unit, positions, steps }: TrialPlan): Trial {
  return {
    format: steps ? 'arcade-trial-v2' : 'arcade-trial-v1',
    ...(steps ? { steps: structuredClone(steps) } : {}),
    digest,
    kind,
    unit,
    positions: [...positions],
    details: { operator: '', date: '', build: '', instrument: '', conditions: '', approval: '' },
    checks: Array.from({ length: items(positions, kind).length + (steps?.length ?? 0) }).map(
      () => ({
        limit: '',
        observed: '',
        evidence: '',
        retest: '',
        result: 'Untested',
      }),
    ),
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
function missing(row: TrialRow) {
  return (
    !row.observed.trim() ||
    !row.evidence.trim() ||
    (row.result !== 'Excluded' && !row.limit.trim()) ||
    (row.result === 'Fail' && !row.retest.trim())
  );
}
export function readTrial(json: string, plan: TrialPlan): Trial {
  if (new TextEncoder().encode(json).length > trialFileLimit(plan))
    throw Error('Trial file is too large.');
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    // Browser parser exceptions can include a fragment of a private file.
    throw Error('Invalid trial JSON.');
  }
  const t = newTrial(plan);
  if (
    plan.steps &&
    raw &&
    typeof raw === 'object' &&
    'format' in raw &&
    raw.format === 'arcade-trial-v1'
  ) {
    // Earlier approvals cannot cover steps the operator has never seen.
    const { digest, kind, unit, positions } = plan;
    const earlier = readTrial(json, { digest, kind, unit, positions });
    t.details = { ...earlier.details, approval: '' };
    t.checks.splice(0, earlier.checks.length, ...earlier.checks);
    return t;
  }
  if (
    !exact(raw, t) ||
    raw['format'] !== t.format ||
    raw['digest'] !== plan.digest ||
    (plan.steps &&
      (!Array.isArray(raw['steps']) ||
        raw['steps'].length !== plan.steps.length ||
        raw['steps'].some((s: unknown, i: number) => {
          const step = plan.steps?.[i];
          return (
            !step ||
            !exact(s, step) ||
            s['id'] !== step.id ||
            s['title'] !== step.title ||
            s['detail'] !== step.detail
          );
        }))) ||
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
  if (t.kind === 'cabinet') {
    const index = t.checks.findIndex((row) => row.result === 'Pass' && missing(row));
    if (index !== -1)
      throw Error(
        'Check ' +
          (index + 1) +
          ' needs a target, observation and evidence for Pass. Complete it or choose Untested to save a draft.',
      );
  }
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
      t.checks.some((c) => c.result === 'Untested' || missing(c))
    )
      throw Error(
        'Complete identification, limits, observations, evidence and failure follow-up, or clear approval to save a draft.',
      );
  }
  return t;
}
// Both checklists come from the same plan. Summaries never copy free text or operator details.
export function trialReview(
  checks: readonly TrialRow[],
  earlier?: readonly TrialRow[],
  photoChanged?: (index: number) => boolean,
) {
  const count = (value: TrialRow['result']) => checks.filter((row) => row.result === value).length;
  const rows = checks.map((row, i) => {
    const before = earlier?.[i];
    const changes: string[] = [];
    if (before)
      for (const field of ['limit', 'observed', 'evidence', 'retest'] as const) {
        if (before[field] !== row[field]) changes.push(observations[field].toLowerCase());
      }
    if (before && photoChanged?.(i)) changes.push('photo');
    const changed = !!before && (before.result !== row.result || changes.length > 0);
    const incomplete = row.result !== 'Untested' && missing(row);
    let text =
      before && before.result !== row.result ? before.result + ' → ' + row.result : row.result;
    if (incomplete) text += ' · incomplete';
    if (changes.length) text += ' · changed ' + changes.join(', ');
    return { changed, incomplete, review: row.result !== 'Pass' || incomplete || changed, text };
  });
  const summary = [
    count('Fail') + ' failed',
    count('Untested') + ' untested',
    count('Excluded') + ' excluded',
    rows.filter((r) => r.incomplete).length + ' incomplete',
  ];
  if (earlier) summary.push(rows.filter((r) => r.changed).length + ' changed');
  return { summary: summary.join(' · '), rows };
}

export function trialContext(current: Trial['details'], earlier: Trial['details']) {
  const changed = (['operator', 'date', 'build', 'instrument', 'conditions'] as const)
    .filter((key) => current[key] !== earlier[key])
    .map((key) => trialFields[key].toLowerCase());
  const dates =
    !current.date || !earlier.date
      ? 'Date missing. Check the order of the records.'
      : current.date < earlier.date
        ? 'The current observation predates the comparison.'
        : '';
  return [
    changed.length ? 'Changed details · ' + changed.join(', ') + '.' : 'Same observation details.',
    dates,
  ]
    .join(' ')
    .trim();
}

export function trialPage(t: Trial, photos: ReadonlyMap<number, string> = new Map()) {
  const names = trialNames(t);
  const first = items(t.positions, t.kind).length;
  const report = trialReview(t.checks);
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
    '</p><p>Self-reported observations only. Approval records the report, including any failures and exclusions. It does not certify fit or safety.</p><p>' +
    escapeText(report.summary) +
    '</p><dl>' +
    fields(trialFields, t.details) +
    '</dl>' +
    t.checks
      .map(
        (row, i) =>
          '<section><h2>' +
          (i + 1) +
          ' · ' +
          escapeText(names[i] ?? 'Inspection') +
          ' · ' +
          escapeText(report.rows[i]?.text ?? row.result) +
          '</h2><dl>' +
          (t.steps?.[i - first]
            ? '<p>' + escapeText(t.steps[i - first]?.detail ?? '') + '</p>'
            : '') +
          (photos.has(i)
            ? '<img width="360" style="max-width:100%;height:auto" alt="Evidence for check ' +
              (i + 1) +
              '" src="' +
              escapeText(photos.get(i) ?? '') +
              '">'
            : '') +
          fields(observations, row) +
          '</dl></section>',
      )
      .join('') +
    '</html>'
  );
}
