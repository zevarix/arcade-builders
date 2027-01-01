import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { assemblyTraces } from '../../.build/editor/editor/assembly-trace-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  newWorkshop,
  readWorkshop,
  revise,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import { benchReport, reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { blankHardware, observation } from '../../.build/editor/editor/ready-hardware.mjs';
import {
  comparisonId,
  compatibility,
  compatibilityReport,
} from '../../.build/editor/editor/first-compatibility.mjs';
import {
  discrepancyCount,
  newDiscrepancy,
  retest,
  resolved,
} from '../../.build/editor/editor/first-discrepancies.mjs';
import { required } from '../tooling-helpers.mts';

void test('First build · all 51 cabinets retain their hardware positions, histories and private notes across workshop round trips', async () => {
  const docks: string[] = [];
  assert.equal(new Set(legends.map((l) => l.id)).size, 51);
  const design = defaultDesign();
  for (const legend of legends) {
    const { doc, digest, json } = await cabinetSnapshot(await buildLegend(legend));
    const w = newWorkshop(doc, digest);
    const revision = await workshopDigest(w);
    const groups = compatibility(doc, w, 'in', design);
    assert.equal(
      groups.flatMap((g) => g.rows).length,
      reviewWorkshop(doc, w, 'in').hardware.total,
      legend.id,
    );
    const d = newDiscrepancy(required(w.pieces[0]).id, revision);
    d.expected = 'Private <shape>';
    w.discrepancies = [d];
    assert.equal(await workshopDigest(w), revision);
    assert.deepEqual(readWorkshop(JSON.stringify(w), doc, digest), w);
    assert.equal(reviewWorkshop(doc, w, 'in', revision).openDiscrepancies, 1);
    const clean = await cabinetSnapshot(doc);
    assert.equal(clean.json, json);
    if (doc.mount?.source.kind !== 'arcade-builders-dock') continue;
    docks.push(legend.id);
    const sticks = groups.filter((g) => g.panel?.startsWith('dock:'));
    assert.equal(new Set(sticks.map((g) => g.panel)).size, 2);
    const wiring = assemblyTraces(doc).wiring;
    const prior = { version: 1 as const, design, cabinet: doc, wiring, artwork: emptyArtwork() };
    const separate = compatibility(doc, w, 'in', design, {
      ...prior,
      cabinet: { ...doc, id: 'other' },
    });
    assert.deepEqual(separate, groups);
    for (const [i, stick] of sticks.entries()) {
      assert.equal(stick.rows.length, 9);
      const row = required(stick.rows[0]);
      assert.match(row.wires.join(' '), /No project wire/);
      assert.match(stick.checks.join(' '), /independent encoder/);
      const r = blankHardware(row.key, digest);
      Object.assign(r, {
        model: '<Private model>',
        supply: 'Substitute',
        size: 2,
        recess: 0,
        clearance: 0.1,
        fastener: 'Plate',
        note: 'Check slot',
      });
      r.observed = observation(r);
      r.checked = true;
      w.hardware = [r];
      const mapped = compatibility(
        doc,
        readWorkshop(JSON.stringify(w), doc, digest),
        'mm',
        design,
        prior,
      );
      const actual = required(mapped[i]);
      assert.match(
        required(actual.rows[0]).follow,
        /Substitute.*differs from plan.*Installation recorded/,
      );
      assert.match(required(required(mapped[1 - i]).rows[0]).follow, /Measurements pending/);
      const wires = actual.rows.flatMap((r) => r.wires);
      assert.equal(wires.length, 21);
      for (const wire of wires) {
        assert.ok(wire.includes('P' + (i + 1) + '-'), wire);
        assert.ok(!wire.includes('P' + (2 - i) + '-'), wire);
        assert.ok(wire.includes('Check connectors'), wire);
      }
      const report = compatibilityReport(mapped, await workshopDigest(w), 'mm');
      assert.match(report, /&lt;Private model&gt;/);
      assert.doesNotMatch(report, /<Private model>/);
    }
  }
  assert.deepEqual(docks.sort(), ['dock', 'dock-32', 'dock-43']);
});

void test('Retests require a correction and fresh evidence. Failed and stale attempts stay visible and never confirm physical checks', async () => {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const w = newWorkshop(doc, digest);
  const rev = await workshopDigest(w);
  const d = newDiscrepancy('C2', rev);
  w.discrepancies = [d];
  d.expected = 'Flush';
  d.observed = '<script>gap</script>';
  assert.throws(() => retest(d, rev, true));
  d.correction = 'Refit';
  d.evidence = 'Still proud';
  d.evidenceRevision = rev;
  retest(d, rev, false);
  assert.equal(discrepancyCount(w, rev), 1);
  assert.throws(() => retest(d, rev, true));
  d.correction = 'Move bracket';
  d.evidence = 'Latches on both sides';
  d.evidenceRevision = rev;
  retest(d, rev, true);
  assert.ok(resolved(d, rev));
  assert.equal(discrepancyCount(w, rev), 0);
  assert.equal(await workshopDigest(w), rev);
  assert.ok(!w.checks.some(Boolean));
  const round = readWorkshop(JSON.stringify(w), doc, digest);
  assert.deepEqual(round, w);
  const report = benchReport(doc, w, 'mm', rev, []);
  assert.match(report, /Still proud.*Failed.*Move bracket.*Passed/s);
  assert.match(report, /&lt;script&gt;gap/);
  assert.doesNotMatch(report, /<script\b/i);
  w.stock.kerf += 0.01;
  const next = await workshopDigest(w);
  assert.notEqual(next, rev);
  assert.equal(discrepancyCount(w, next), 1);
  assert.match(benchReport(doc, w, 'in', next, []), /Earlier revision · recheck/);
  revise(w);
  assert.ok(!d.closed);
  assert.equal(d.tests.length, 2);
  d.correction = 'Refit';
  d.evidence = 'Earlier result';
  d.evidenceRevision = rev;
  assert.throws(() => retest(d, next, true));
  for (const tamper of [
    { extra: 1 },
    { opened: 'junk' },
    { expected: '' },
    { tests: [], closed: true },
    { tests: [{ ...d.tests[0], evidence: '' }] },
    { closed: true },
    { observed: 'x'.repeat(241) },
  ])
    assert.throws(() =>
      readWorkshop(JSON.stringify({ ...w, discrepancies: [{ ...d, ...tamper }] }), doc, digest),
    );
});

void test('Hardware review exposes changed assignments and removed contacts from this cabinet only', async () => {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const w = newWorkshop(doc, digest);
  const wiring = assemblyTraces(doc).wiring;
  const design = defaultDesign();
  const prior = { version: 1 as const, design, cabinet: doc, wiring, artwork: emptyArtwork() };
  const review = () => compatibility(doc, w, 'in', design, prior);
  const before = comparisonId(review());
  const lead = required(wiring.links.find((l) => l.tag === 'P1-S'));
  lead.action = 'Down';
  assert.notEqual(comparisonId(review()), before);
  assert.match(
    required(required(review()[0]).rows[0]).wires.join(' '),
    /Up · Assigned action · Down/,
  );
  for (const [tag, target] of [
    ['OLD-C1', 'dock:' + doc.id + ':removed:slot'],
    ['PRIVATE', 'controller:removed:signal'],
    ['OTHER', 'dock:elsewhere:removed:slot'],
  ] as const)
    wiring.links.push({ ...lead, tag, target, id: tag });
  const report = compatibilityReport(review(), await workshopDigest(w), 'in');
  assert.match(report, /OLD-C1 · Control or panel removed/);
  assert.doesNotMatch(report, /PRIVATE|OTHER/);
});
