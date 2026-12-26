import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newTrial,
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
