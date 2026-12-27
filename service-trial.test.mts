import { cabinetTrial } from './.build/editor/editor/trial-cabinet.mjs';
import { cabinetPlan } from './.build/editor/editor/sheet-plan.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { required } from './tests/tooling-helpers.mts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newTrial,
  trialContext,
  trialFileLimit,
  trialPage,
  items,
  readTrial,
  trialReview,
  type TrialPlan,
} from './.build/editor/editor/trial-model.mjs';

const dock: TrialPlan = {
  kind: 'dock',
  unit: 'mm',
  digest: '1'.repeat(64),
  positions: ['Left · A', 'Right · B'],
};
void test('Retests keep dock slots distinct and flag evidence-only changes, untested work and exclusions', () => {
  const before = newTrial(dock);
  before.details.operator = 'earlier operator';
  for (const c of before.checks)
    Object.assign(c, {
      result: 'Pass',
      limit: 'prior limit',
      observed: 'prior note',
      evidence: 'prior log',
    });
  const first = before.checks.at(-2),
    second = before.checks.at(-1);
  assert.ok(first && second);
  first.result = 'Fail';
  first.retest = 'prior correction';
  const current = structuredClone(before);
  current.details.operator = 'retake';
  const read = () => trialReview(current.checks, before.checks);
  assert.ok(read().rows.every((c) => !c.changed));
  assert.ok(read().rows.at(-2)?.review);
  const a = current.checks.at(-2),
    b = current.checks.at(-1);
  assert.ok(a && b);
  a.result = 'Excluded';
  b.evidence = 'new log';
  const x = read();
  assert.match(x.summary, /0 failed · 0 untested · 1 excluded · 0 incomplete · 2 changed/);
  assert.equal(x.rows.at(-2)?.text, 'Fail → Excluded');
  assert.equal(x.rows.at(-1)?.text, 'Pass · changed evidence reference');
  assert.ok(x.rows.at(-1)?.review);
  assert.doesNotMatch(JSON.stringify(x), /operator|prior|retake|new log/);
  assert.equal(first.result, 'Fail');
  assert.equal(second.evidence, 'prior log');
  b.result = 'Untested';
  a.result = 'Fail';
  a.retest = '';
  assert.match(read().summary, /1 failed · 1 untested · 0 excluded · 1 incomplete · 2 changed/);
  assert.match(read().rows.at(-2)?.text ?? '', /incomplete/);
  a.result = 'Pass';
  a.limit = '';
  assert.ok(read().rows.at(-2)?.incomplete);
  b.result = 'Excluded';
  b.observed = '';
  assert.ok(read().rows.at(-1)?.incomplete);
  assert.equal(
    trialReview(current.checks).rows.some((c) => c.changed),
    false,
  );
});

void test('An earlier record must match the ordered positions and malformed private text stays out of parser errors', () => {
  const prior = newTrial(dock);
  assert.throws(
    () => readTrial(JSON.stringify({ ...prior, positions: [...dock.positions].reverse() }), dock),
    /matching plan/,
  );
  assert.throws(() => readTrial('{"operator":"private sample" broken', dock), {
    message: 'Invalid trial JSON.',
  });
});

void test('Cabinet trials follow the actual plan revision and distinguish players from occupied dock positions', async () => {
  for (const id of ['home-42', 'dock-32']) {
    const model = await buildLegend(required(legends.find((l) => l.id === id)));
    const plan = await cabinetTrial(model, 'mm');
    const record = newTrial(plan);
    const html = await cabinetPlan(model, 'mm');
    assert.ok(html.includes(plan.digest));
    assert.equal(plan.kind, 'cabinet');
    const labels = items(plan.positions, plan.kind);
    assert.equal(record.checks.length, labels.length);
    assert.ok(labels.some((s) => s.includes('casters')));
    assert.equal(new Set(plan.positions).size, plan.positions.length);
    if (id === 'home-42') {
      assert.equal(labels.filter((s) => s.startsWith('Player reach')).length, 2);
      assert.doesNotMatch(trialPage(record), /neighbors seated/);
    } else {
      assert.equal(labels.filter((s) => s.includes('neighbors seated')).length, 2);
    }
    const json = JSON.stringify(record);
    assert.deepEqual(readTrial(json, plan), record);
    const imperial = await cabinetTrial(model, 'in');
    assert.equal(imperial.digest, plan.digest);
    assert.throws(() => readTrial(json, imperial), /matching plan/);
    const revised = await cabinetTrial({ ...model, label: 'Revised' }, 'mm');
    assert.notEqual(revised.digest, plan.digest);
    assert.throws(() => readTrial(json, revised), /matching plan/);
    assert.throws(
      () => readTrial(JSON.stringify({ ...record, checks: record.checks.slice(0, -1) }), plan),
      /checklist/,
    );
    const brake = required(record.checks[2]);
    brake.result = 'Pass';
    const load = () => readTrial(JSON.stringify(record), plan);
    assert.throws(load, /Check 3 needs/);
    brake.limit = 'Target';
    brake.observed = 'Observation';
    brake.evidence = '  ';
    assert.throws(load, /evidence for Pass/);
    brake.evidence = 'Evidence';
    assert.deepEqual(load(), record);
    record.details.approval = 'reviewed';
    assert.throws(() => readTrial(JSON.stringify(record), plan), /evidence/);
  }
});
void test('A change of test setup and reversed dates are visible without copying private fields', () => {
  const first = newTrial(dock).details;
  const current = { ...first, approval: 'approval' };
  assert.match(trialContext(current, first), /Date missing/);
  first.date = '2026-05-02';
  Object.assign(current, {
    date: '2026-05-01',
    operator: 'Private',
    instrument: 'private',
    conditions: 'hidden',
    build: 'secret',
  });
  const summary = trialContext(current, first);
  assert.match(
    summary,
    /operator, observation date, build or revision, instrument and resolution, conditions and setup/,
  );
  assert.match(summary, /predates/);
  assert.doesNotMatch(summary, /private|approval|hidden|secret|2026/i);
  assert.equal(
    trialContext({ ...first, approval: 'confirmed' }, first),
    'Same observation details.',
  );
});

void test('A full cabinet checklist round-trips long multilingual notes and enforces its file bound', () => {
  const plan = {
    ...dock,
    kind: 'cabinet',
    positions: Array.from({ length: 16 }, (_, i) => '場所'.repeat(40) + i),
  };
  const trial = newTrial(plan);
  const note = '測'.repeat(512);
  for (const row of trial.checks)
    Object.assign(row, { limit: note, observed: note, evidence: note, retest: note });
  assert.equal(trial.checks.length, 24);
  const json = JSON.stringify(trial);
  assert.ok(Buffer.byteLength(json) > trialFileLimit(dock));
  assert.deepEqual(readTrial(json, plan), trial);
  assert.throws(() => readTrial(' '.repeat(trialFileLimit(plan) + 1), plan), /too large/);
});
