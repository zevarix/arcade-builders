import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { applyMachining, machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import { setRecessPocket } from '../../.build/editor/model.mjs';
import {
  blankHardware,
  controlKey,
  hardwareKey,
  hardwareReport,
  hardwareReview,
  hardwareStatus,
  observation,
  readHardware,
} from '../../.build/editor/editor/ready-hardware.mjs';
import {
  newWorkshop,
  readWorkshop,
  revise,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import { required } from '../tooling-helpers.mts';

const dock = async () =>
  cabinetSnapshot(await buildLegend(required(legends.find((l) => l.id === 'dock-32'))));
void test('Each station or pinned control has a unique, unverified position across all cabinet presets', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const { doc, digest } = await cabinetSnapshot(await buildLegend(legend));
    const review = hardwareReview(doc, { cabinet: digest }, 'in');
    const rows = review.groups.flatMap((g) => g.rows);
    assert.equal(new Set(rows.map((r) => r.key)).size, rows.length, legend.id);
    assert.equal(review.installed, 0);
    assert.equal(review.measured, 0);
    assert.ok(review.holds.length >= review.total);
    assert.equal(
      rows.filter((r) => r.recess !== undefined).length,
      machiningTargets(doc).reduce((n, t) => n + t.design.parts.length, 0) +
        (doc.players?.stations.reduce((n, s) => n + s.controls.length, 0) ?? 0),
    );
    for (const row of rows.filter((r) => r.key.startsWith('station:'))) {
      assert.equal(row.size, null);
      assert.match(row.warnings.join(' '), /visible diameter/);
    }
    assert.ok(
      rows.some((r) => r.key === 'display'),
      legend.id,
    );
  }
});

void test('Dock positions, models, bores, recesses and actual installations stay tied to their own revision', async () => {
  const { doc, digest } = await dock();
  const targets = machiningTargets(doc);
  assert.equal(targets.length, 2);
  const w = newWorkshop(doc, digest);
  const before = await workshopDigest(w);
  const groups = hardwareReview(doc, w, 'in').groups;
  const a = required(groups[0]?.rows[0]),
    b = required(groups[1]?.rows[0]);
  assert.notEqual(a.key, b.key);
  const target = required(targets[0]);
  const id = required(target.design.parts[0]?.id);
  assert.equal(a.key, controlKey(target, id));
  const r = blankHardware(a.key, digest);
  r.supply = 'As planned';
  r.model = 'Lever <test> & assembly';
  r.size = required(a.size);
  r.recess = required(a.recess);
  r.clearance = 0.5;
  r.fastener = 'Bench clip';
  r.note = 'Hand check';
  w.hardware = [r];
  const revision = await workshopDigest(w);
  assert.notEqual(revision, before);
  assert.match(hardwareStatus(a, r).hold, /Confirm/);
  assert.equal(hardwareReview(doc, w, 'mm').measured, 0);
  r.observed = observation(r);
  assert.equal(hardwareReview(doc, w, 'mm').measured, 1);
  assert.equal(hardwareReview(doc, w, 'mm').installed, 0);
  r.checked = true;
  assert.equal(await workshopDigest(w), revision);
  assert.equal(hardwareReview(doc, w, 'mm').installed, 1);
  const json = JSON.stringify(w);
  assert.deepEqual(readWorkshop(json, doc, digest), w);
  const report = hardwareReport(doc, w, 'mm');
  assert.match(report, /Lever &lt;test&gt; &amp; assembly/);
  assert.doesNotMatch(report, /<test>/);
  assert.match(report, /Clearance 12.7 mm/);
  assert.ok(report.includes(target.revision));
  const oldKey = hardwareKey(w);
  revise(w);
  assert.deepEqual(hardwareKey(w), oldKey);
  assert.equal(r.checked, false);
  assert.equal(r.observed, null);
  const updated = await cabinetSnapshot(
    await applyMachining(
      doc,
      target,
      setRecessPocket(target.design, id, { diameter: 1.5, depth: 0.125 }),
    ),
  );
  assert.throws(() => readWorkshop(json, updated.doc, updated.digest), /matching cabinet/);
  const next = hardwareReview(updated.doc, { cabinet: updated.digest }, 'mm');
  assert.equal(next.groups[0]?.rows[0]?.recess, 0.125);
  assert.equal(next.groups[1]?.rows[0]?.recess, b.recess);
  assert.match(required(next.groups[0]?.rows[0]).operations.join(' '), /Blind recess/);
});

void test('Invalid, copied and stale hardware evidence fails closed while actual deviations remain visible', async () => {
  const { doc, digest } = await dock();
  const groups = hardwareReview(doc, { cabinet: digest }, 'in').groups;
  const a = required(groups[0]?.rows[0]),
    b = required(groups[1]?.rows[0]);
  const r = blankHardware(a.key, digest);
  r.supply = 'Substitute';
  r.model = 'Replacement';
  r.size = 1.987;
  r.recess = 0.123;
  r.clearance = 0;
  r.fastener = 'Clip';
  r.note = 'Changed opening';
  r.observed = observation(r);
  r.checked = true;
  const s = hardwareStatus(a, r);
  assert.match(s.hold, /Substitute/);
  assert.match(s.hold, /Opening Ø differs/);
  assert.match(s.hold, /Recess depth differs/);
  assert.deepEqual(readHardware([r], doc, digest), [r]);
  for (const edit of [
    { key: b.key },
    { key: 'missing' },
    { cabinet: 'other' },
    { model: 'different' },
    { supply: 'As planned' },
    { observed: null },
    { size: null },
    { clearance: -1 },
    { fastener: '' },
    { note: 'no\nline' },
    { checked: 1 },
    { extra: true },
  ]) {
    assert.throws(() => readHardware([{ ...r, ...edit }], doc, digest));
  }
  assert.throws(() => readHardware([r, r], doc, digest));
  const equipment = required(groups.flatMap((g) => g.rows).find((x) => x.key === 'display'));
  assert.throws(() =>
    readHardware([{ ...blankHardware(equipment.key, digest), recess: 0.5 }], doc, digest),
  );
  assert.match(hardwareStatus({ ...equipment, clearance: 0.5 }, r).hold, /Clearance below plan/);
});
