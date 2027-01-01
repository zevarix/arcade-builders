import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { firstBuildAudit } from '../../scripts/first-build-audit.mts';
import { required } from '../tooling-helpers.mts';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { journey } from '../../.build/editor/editor/ready-journey.mjs';
import {
  newWorkshop,
  inspection,
  readWorkshop,
  revise,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import {
  compareWorkshop,
  carrySelected,
  previousWorkshop,
  fromFiles,
} from '../../.build/editor/editor/ready-carry.mjs';
import { recordTrial, trialStatus } from '../../.build/editor/editor/qualification-record.mjs';
import { storeZip } from '../../.build/editor/editor/archive.mjs';
const start = (id: string) =>
  buildLegend(required(legends.find((l) => l.id === id))).then(cabinetSnapshot);

void test('First build catalog repeats both paper checks, private restore and six independent pocket edits', async () => {
  const expected = await readFile(
    new URL('../../docs/WORKSHOP-READY-III.md', import.meta.url),
    'utf8',
  );
  assert.equal(await firstBuildAudit(), expected.replaceAll('\r\n', '\n'));
});

void test('Earlier stock and kerf observations are selected explicitly with no inherited confirmations', async () => {
  const { doc, digest, json } = await start('dock-32');
  const w = newWorkshop(doc, digest);
  Object.assign(required(w.parts[0]), { material: 'Oak', source: 'Caliper', basis: 'Measured' });
  w.checks.fill(true);
  const check = inspection(doc).findIndex((t) => t.startsWith('Measure the saw kerf'));
  const t = recordTrial(w, {
    check,
    revision: await workshopDigest(w),
    date: '2025-11-02',
    outcome: 'Passed',
    observation: 'Kerf check',
    evidence: '',
  });
  const old = JSON.stringify(t);
  const next = await cabinetSnapshot({ ...doc, label: 'Updated label' });
  const work = newWorkshop(next.doc, next.digest);
  const before = JSON.stringify(work);
  const source = await previousWorkshop(json, old);
  const encode = (name: string, data: string) => ({ name, data: new TextEncoder().encode(data) });
  const zip = storeZip([encode('cabinet.json', json), encode('workshop.json', old)], 'print');
  assert.deepEqual(await fromFiles([new File([zip], 'shop.zip')]), source);
  assert.deepEqual(
    await fromFiles([new File([old], 'a.json'), new File([json], 'b.json')]),
    source,
  );
  await assert.rejects(previousWorkshop(next.json, old), /matching cabinet/);
  assert.throws(() => compareWorkshop(source, doc, w, 'in'), /Same revision/);
  const other = await start('dock-32');
  assert.throws(
    () => compareWorkshop(source, other.doc, newWorkshop(other.doc, other.digest), 'mm'),
    /earlier revision/,
  );
  assert.throws(() => carrySelected(source, next.doc, work, new Set(['P02'])), /unchanged/);
  const chosen = new Set(['P01', 'T' + check]);
  assert.throws(
    () => carrySelected(source, next.doc, work, new Set(['T' + check])),
    /matching stock/,
  );
  const result = carrySelected(source, next.doc, work, chosen);
  assert.deepEqual(result.parts[0], w.parts[0]);
  assert.deepEqual(result.trials, t.trials);
  assert.equal(trialStatus(result, check, await workshopDigest(result)), 'Retest');
  assert.ok(result.checks.every((v) => !v));
  assert.equal(JSON.stringify(work), before);
  assert.equal(JSON.stringify(source.work), old);
  assert.throws(() => carrySelected(source, next.doc, result, chosen), /unchanged/);
  required(work.parts[0]).grain = 'free';
  Object.assign(required(work.parts[0]), { material: 'MDF', thickness: 0.5, basis: 'Measured' });
  assert.match(
    required(compareWorkshop(source, next.doc, work, 'in').find((r) => r.id === 'T' + check))
      .reason,
    /changed/,
  );
  work.stock.kerf = 0.25;
  const rows = compareWorkshop(source, next.doc, work, 'in');
  assert.match(required(rows.find((x) => x.id === 'P01')).reason, /protected/);
  assert.match(required(rows.find((x) => x.id === 'T' + check)).reason, /changed/);
});

void test('A changed coin door invalidates front stock but leaves the other side eligible', async () => {
  const { doc, json, digest } = await start('mk2');
  const w = newWorkshop(doc, digest);
  for (const p of w.parts)
    Object.assign(p, { material: 'Birch', basis: 'Measured', source: 'Caliper' });
  const copy = structuredClone(doc);
  const door = required(copy.accessories?.find((a) => a.face === 'front' && a.mount === 'opening'));
  door.openingWidth = required(door.openingWidth) + 0.1;
  const next = await cabinetSnapshot(copy);
  const diff = compareWorkshop(
    await previousWorkshop(json, JSON.stringify(w)),
    next.doc,
    newWorkshop(next.doc, next.digest),
    'mm',
  );
  assert.match(required(diff.find((r) => r.id === 'P04')).reason, /geometry/);
  assert.equal(required(diff.find((r) => r.id === 'P02')).reason, '');
});

void test('Reviewed stages and private handoff survive exact restore, stay outside physical checks and reopen with edits', async () => {
  const { doc, digest } = await start('dock-32');
  const w = newWorkshop(doc, digest);
  const revision = await workshopDigest(w);
  w.journey = journey(w, revision);
  w.journey.reviewed.fill(true);
  w.journey.handoff = 'Verify receiver travel';
  const restored = readWorkshop(JSON.stringify(w), doc, digest);
  assert.equal(await workshopDigest(restored), revision);
  assert.ok(restored.checks.every((v) => !v));
  assert.deepEqual(restored.journey, w.journey);
  for (const invalid of [
    { reviewed: [true] },
    { revision: 'abc' },
    { handoff: 'line\nbreak' },
    { checked: true },
  ]) {
    assert.throws(() =>
      readWorkshop(JSON.stringify({ ...w, journey: { ...w.journey, ...invalid } }), doc, digest),
    );
  }
  restored.stock.kerf = 0.1255;
  revise(restored);
  const next = journey(restored, await workshopDigest(restored));
  assert.ok(next.reviewed.every((v) => !v));
  assert.equal(next.handoff, w.journey.handoff);
});
