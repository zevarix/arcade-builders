import sharp from 'sharp';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import {
  trialArchive,
  loadTrialFile,
  readPhoto,
  photoFile,
  type TrialPhotos,
} from '../../.build/editor/editor/trial-evidence.mjs';
import { readStoredArchive } from '../../.build/editor/editor/archive-import.mjs';
import { storeZip } from '../../.build/editor/editor/archive.mjs';
import { cabinetTrial } from '../../.build/editor/editor/trial-cabinet.mjs';
import { cabinetPlan } from '../../.build/editor/editor/sheet-plan.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { required } from '../tooling-helpers.mts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newTrial,
  trialContext,
  trialFileLimit,
  trialPage,
  trialNames,
  readTrial,
  trialReview,
  type TrialPlan,
} from '../../.build/editor/editor/trial-model.mjs';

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
    const labels = trialNames(plan);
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

void test('Every cabinet gets plan-specific joinery, service and mounting checks with stable keys', async () => {
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const plan = await cabinetTrial(c, 'mm');
    const t = newTrial(plan);
    assert.equal(t.format, 'arcade-trial-v2');
    const steps = required(t.steps);
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length, legend.id);
    assert.ok(steps.some((s) => s.id === 'square' && s.detail.includes('diagonals')));
    assert.ok(steps.some((s) => s.id === 'coupon' && s.detail.includes('dado')));
    assert.equal(
      steps.filter((s) => s.id.startsWith('member-')).length,
      structuralMembers(c).length,
    );
    assert.equal(
      steps.filter((s) => s.id.startsWith('opening-')).length,
      c.accessories?.filter((v) => v.mount === 'opening').length ?? 0,
    );
    if (c.mount?.source.kind === 'arcade-builders-dock') {
      assert.equal(
        steps.filter((s) => s.id.startsWith('slot-')).length,
        c.mount.source.slots.length * 3,
      );
    }
    assert.deepEqual(readTrial(JSON.stringify(t), plan), t);
  }
});
void test('Legacy checks survive added work without passing on old approval or accepting changed station IDs', async () => {
  const p = await cabinetTrial(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
    'in',
  );
  const { digest, kind, unit, positions } = p;
  const earlier = newTrial({ digest, kind, unit, positions });
  Object.assign(earlier.details, {
    operator: 'Test',
    build: 'Test case',
    instrument: 'Test gauge',
    date: '2026-12-01',
    conditions: 'Test setup',
    approval: 'Approved fixture',
  });
  for (const r of earlier.checks)
    Object.assign(r, {
      limit: 'Reference',
      observed: 'Reading',
      evidence: 'Fixture',
      result: 'Pass',
    });
  const record = readTrial(JSON.stringify(earlier), p);
  assert.equal(record.details.approval, '');
  assert.deepEqual(record.checks.slice(0, earlier.checks.length), earlier.checks);
  assert.ok(record.checks.slice(earlier.checks.length).every((r) => r.result === 'Untested'));
  record.details.approval = 'Review';
  assert.throws(() => readTrial(JSON.stringify(record), p), /clear approval/);
  record.details.approval = '';
  const step = required(record.steps?.[0]);
  const original = step.detail;
  step.detail = 'Different procedure';
  assert.throws(() => readTrial(JSON.stringify(record), p), /matching plan/);
  step.detail = original;
  record.steps?.reverse();
  assert.throws(() => readTrial(JSON.stringify(record), p), /matching plan/);
});
void test('Private trial package checks the attached files before accepting the trial', async () => {
  const plan = { ...dock, steps: [{ id: 'lift', title: 'Lift', detail: 'Check all positions' }] };
  const t = newTrial(plan);
  t.details.operator = '<private>';
  const photos: TrialPhotos = new Map();
  const png = await sharp({ create: { width: 42, height: 37, channels: 3, background: '#207866' } })
    .png()
    .toBuffer();
  const image = await readPhoto(new Blob([new Uint8Array(png)]), photos, 1);
  photos.set(1, image);
  const zip = await trialArchive(t, photos);
  const restore = (blob: Blob) => loadTrialFile(new File([blob], 'inspection.zip'), plan);
  const out = await restore(zip);
  assert.deepEqual(out.trial, t);
  assert.equal(out.photos.get(1)?.digest, image.digest);
  const files = readStoredArchive(new Uint8Array(await zip.arrayBuffer()));
  const html = new TextDecoder().decode(files.get('index.html'));
  assert.match(html, /&lt;private&gt;/);
  assert.doesNotMatch(html, /<private>/);
  const filename = photoFile(1, image);
  assert.ok(html.includes('src="' + filename + '"'));
  const repack = () =>
    storeZip([...files].map(([name, data]) => ({ name, data: new Uint8Array(data) })));
  const entry = required(files.get('trial.json'));
  files.set(
    'trial.json',
    new TextEncoder().encode(
      new TextDecoder().decode(entry).replace('<private>', 'Other operator'),
    ),
  );
  await assert.rejects(restore(repack()), /Photo list/);
  files.set('trial.json', entry);
  const manifest = required(files.get('photos.json'));
  files.set(
    'photos.json',
    new TextEncoder().encode(
      new TextDecoder().decode(manifest).replace(image.digest, 'b'.repeat(64)),
    ),
  );
  await assert.rejects(restore(repack()), /Photo list/);
  files.set('photos.json', manifest);
  files.delete(filename);
  await assert.rejects(restore(repack()), /Photo list/);
  await assert.rejects(readPhoto(new Blob(['not an image']), photos, 2));
  const large = new Blob();
  Object.defineProperty(large, 'size', { value: 12 * 1024 * 1024 + 1 });
  await assert.rejects(readPhoto(large, photos, 2), /12 MiB/);
});
