import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { fitSheet, positionChecks } from '../../.build/editor/editor/qualification-guide.mjs';
import { escapeText } from '../../.build/editor/editor/plan-document.mjs';
import {
  inspection,
  newWorkshop,
  readWorkshop,
  replacePiece,
  revise,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import {
  recordTrial,
  trialStatus,
  trialBlocks,
  trialRows,
  type Trial,
} from '../../.build/editor/editor/qualification-record.mjs';

async function example() {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const w = newWorkshop(doc, digest);
  const revision = await workshopDigest(w);
  const slots: number[] = [];
  const prompts = inspection(doc, (i) => slots.push(i));
  assert.equal(slots.length, 2);
  const item: Trial = {
    check: required(slots[0]),
    revision,
    date: '2025-12-28',
    outcome: 'Needs correction',
    observation: 'Right case seated. Left release catches on harness.',
    evidence: 'trial.zip · check 2',
  };
  return { doc, digest, w, item, revision, prompts, right: required(slots[1]) };
}

void test('Dock observations preserve retests, isolate slots and leave sign-off to the builder', async () => {
  const { doc, digest, w, item, revision, prompts, right } = await example();
  const left = item.check;
  assert.notEqual(left, right);
  assert.notEqual(prompts[left], prompts[right]);
  for (const check of [left, right]) {
    assert.match(required(prompts[check]), /unplug and remove this case/);
    assert.equal(trialStatus(w, check, revision), 'Unrecorded');
    w.checks[check] = true;
  }
  assert.throws(() => recordTrial(w, { ...item, date: '9999-12-31' }), /future/);
  const failed = recordTrial(w, item);
  assert.equal(w.checks[left], true);
  assert.equal(failed.checks[left], false);
  assert.equal(failed.checks[right], true);
  assert.equal(trialStatus(failed, left, revision), 'Needs correction');
  assert.ok(trialBlocks(failed, left, revision));
  const blocked = recordTrial(failed, {
    ...item,
    check: right,
    outcome: 'Blocked',
    observation: 'Waiting for plug.',
    evidence: '',
  });
  assert.equal(blocked.checks[right], false);
  const retested = recordTrial(blocked, {
    ...item,
    outcome: 'Passed',
    observation: 'Harness moved. 8 mm clearance on withdrawal.',
  });
  assert.equal(trialStatus(retested, left, revision), 'Passed');
  assert.ok(!trialBlocks(retested, left, revision));
  assert.equal(retested.checks[left], false);
  assert.equal(trialStatus(retested, right, revision), 'Blocked');
  assert.ok(trialBlocks(retested, right, revision));
  assert.equal(await workshopDigest(retested), revision);
  assert.deepEqual(
    trialRows(prompts, retested, revision).map((r) => r[6]),
    ['Earlier trial', 'Current', 'Current'],
  );
  retested.checks[left] = true;
  const restored = readWorkshop(JSON.stringify(retested), doc, digest);
  assert.deepEqual(restored, retested);
  assert.equal(await workshopDigest(restored), revision);
  assert.throws(() => recordTrial(restored, { ...item, date: '2025-12-27' }), /date/);
  restored.stock.edge += 0.125;
  revise(restored);
  const revised = await workshopDigest(restored);
  assert.notEqual(revised, revision);
  assert.equal(trialStatus(restored, left, revised), 'Retest');
  assert.ok(trialBlocks(restored, left, revised));
  assert.ok(!restored.checks[left]);
  assert.ok(trialRows(prompts, restored, revised).every((r) => r[6] === 'Previous revision'));
  const updated = recordTrial(restored, {
    ...item,
    revision: revised,
    outcome: 'Passed',
    observation: 'Moves freely.',
  });
  assert.equal(trialStatus(updated, left, revised), 'Passed');
  assert.ok(!updated.checks[left]);
  replacePiece(updated, 0, '2025-12-28', 'Damaged edge', revised, 'Length 24 in');
  assert.equal(trialStatus(updated, left, await workshopDigest(updated)), 'Retest');
  assert.deepEqual(readWorkshop(JSON.stringify(updated), doc, digest), updated);
});

void test('Workshop import rejects bad trials without changing the cabinet or reviving failed checks', async () => {
  const { doc, digest, w, item } = await example();
  const before = JSON.stringify(w);
  const restore = (trials: unknown) => readWorkshop(JSON.stringify({ ...w, trials }), doc, digest);
  for (const invalid of [
    { check: -1 },
    { check: w.checks.length },
    { check: 0.5 },
    { check: '2' },
    { revision: 'v1' },
    { date: '9999-12-31' },
    { date: '2025-02-29' },
    { date: '2026-04-31' },
    { outcome: 'done' },
    { observation: '  ' },
    { observation: '\n' },
    { observation: 'Z'.repeat(513) },
    { evidence: null },
    { evidence: '\u0000' },
    { evidence: 'Z'.repeat(161) },
    { photo: 'inline image' },
    { evidence: undefined },
  ])
    assert.throws(() => restore([{ ...item, ...invalid }]), /Invalid workshop/);
  assert.throws(() => restore([item, { ...item, date: '2025-12-27', outcome: 'Passed' }]));
  assert.throws(() => restore([item, null]));
  assert.throws(() => restore(null));
  assert.throws(() => restore(Array.from({ length: 201 }, () => item)));
  const current = restore([item]);
  current.checks[item.check] = true;
  assert.throws(() => readWorkshop(JSON.stringify(current), doc, digest));
  assert.throws(
    () => readWorkshop(JSON.stringify({ ...current, checks: w.checks }), doc, 'f'.repeat(64)),
    /matching cabinet/,
  );
  const legacy: Record<string, unknown> = { ...w, format: 'arcade-workshop-v1' };
  delete legacy['parts'];
  assert.throws(() => readWorkshop(JSON.stringify({ ...legacy, trials: [item] }), doc, digest));
  assert.ok(!Object.hasOwn(readWorkshop(JSON.stringify(legacy), doc, digest), 'trials'));
  assert.equal(JSON.stringify(readWorkshop(before, doc, digest)), before);
  assert.equal(JSON.stringify(w), before);
});

void test('Fit worksheets separate the receiver, cases and actual measurements', async () => {
  const { doc, digest, w, item, revision } = await example();
  const sheet = fitSheet(doc, w, 'in', revision);
  assert.ok(sheet.includes(digest) && sheet.includes(revision));
  assert.match(sheet, /Fit worksheet · Dock compact 32/);
  assert.match(sheet, /40 in × 28 in × 65 in/);
  assert.match(sheet, /40 in × 28 in × 69 in/);
  assert.match(sheet, /Between sides 38.5 in. Along ledge 14 in/);
  assert.match(sheet, /Receiver W × D × H 38 in × 14 in × 6 in/);
  assert.match(
    sheet,
    /Position 1 · Player 1.*0.5 in \/ 1 in \/ 0 in.*Position 2 · Player 2.*19.5 in \/ 1 in \/ 0 in/,
  );
  assert.equal(sheet.match(/Case W × D 18 in × 12 in/g)?.length, 2);
  assert.equal(sheet.match(/Keep the other controller positions occupied/g)?.length, 6);
  assert.equal(sheet.match(/Planned path · front 14 in/g)?.length, 2);
  assert.match(sheet, /No fit, strength or stability qualification/);
  assert.match(sheet, /Actual \/ evidence/);
  assert.match(sheet, /Decision \/ next step/);
  assert.doesNotMatch(sheet, /<td>[^<]/);
  const withEvidence = recordTrial(w, item);
  assert.equal(fitSheet(doc, withEvidence, 'in', revision), sheet);
  assert.match(fitSheet(doc, w, 'mm', revision), /965.2 mm × 355.6 mm × 152.4 mm/);
  const snapshot = await cabinetSnapshot({
    ...(await newCabinet(false)),
    label: '<script>alert(1)</script>',
  });
  const partial = newWorkshop(snapshot.doc, snapshot.digest);
  const blank = fitSheet(snapshot.doc, partial, 'in', await workshopDigest(partial));
  assert.match(blank, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(blank, /No display specified/);
  assert.match(blank, /Along ledge Unknown/);
  assert.doesNotMatch(blank, /<script|Position 1 ·|Receiver W × D × H/);
});

void test('Case lift changes stay local and a fixed panel uses its own service prompts', async () => {
  const c = structuredClone((await example()).doc);
  const slot = required(c.mount?.slots[0]);
  slot.lift = 'vertical';
  slot.distance = 8;
  assert.ok(positionChecks(c, 'in', 0).some((text) => text.includes('vertical 8 in')));
  assert.ok(!positionChecks(c, 'in', 1).some((text) => text.includes('vertical 8 in')));
  const fixed = await current(
    await createEnclosure(
      {
        id: 'fixed',
        label: 'Hinged deck',
        datumLabel: 'Rear corner',
        mountingMode: 'cabinet-mounted',
        accessStrategy: 'hinged-top',
        body: { kind: 'cabinet-provided' },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
      },
      defaultDesign(),
    ),
  );
  c.mount = await mountSource(fixed, c.shell);
  assert.deepEqual(positionChecks(c, 'in', 0), []);
  const geometry = required(c.geometry);
  geometry.custom = ['top', 'box'];
  geometry.top = [
    { x: -22, y: 0 },
    { x: 22, y: 0 },
    { x: 22, y: 16 },
    { x: -22, y: 16 },
  ];
  const { doc, digest } = await cabinetSnapshot(c);
  const w = newWorkshop(doc, digest);
  const html = fitSheet(doc, w, 'in', await workshopDigest(w));
  assert.match(html, /Edited top · W × D × thickness 44 in × 16 in/);
  assert.match(html, /Edited box · W × D × height/);
  assert.match(html, /Fixed enclosure · Hinged deck/);
  assert.match(html, /intermediate travel/);
  assert.doesNotMatch(html, /Receiver W × D × H|Position 1 ·/);
});

void test('Every preset maps its numbered checklist to private observations and a blank fit worksheet', async () => {
  let checks = 0;
  for (const legend of legends) {
    const { doc, digest } = await cabinetSnapshot(await buildLegend(legend));
    const w = newWorkshop(doc, digest);
    const revision = await workshopDigest(w);
    const captions = inspection(doc);
    assert.equal(captions.length, w.checks.length, legend.id);
    const html = fitSheet(doc, w, 'in', revision);
    assert.doesNotMatch(html, /NaN|undefined|Infinity|<script/);
    let recorded = w;
    for (const [check, text] of captions.entries()) {
      assert.ok(html.includes(escapeText(check + 1 + ' · ' + text)), legend.id);
      recorded = recordTrial(recorded, {
        check,
        revision,
        date: '2025-12-28',
        outcome: 'Passed',
        observation: 'Private test fixture',
        evidence: '',
      });
      checks++;
    }
    assert.ok(
      recorded.checks.every((done) => !done),
      legend.id,
    );
    assert.equal(await workshopDigest(recorded), revision);
    assert.equal(fitSheet(doc, recorded, 'in', revision), html);
    assert.deepEqual(readWorkshop(JSON.stringify(recorded), doc, digest), recorded);
  }
  assert.equal(legends.length, 51);
  assert.equal(checks, 451);
});
