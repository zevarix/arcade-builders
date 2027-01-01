import assert from 'node:assert/strict';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { test } from 'node:test';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { validateCabinet, cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { familyChecks, seriesPlan } from '../../.build/editor/editor/series-fit.mjs';
import { installationCosts } from '../../.build/editor/editor/series-cost.mjs';
import { reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { playingWindow } from '../../.build/editor/editor/series-window.mjs';
import { stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { formReview, setupEnvelope } from '../../.build/editor/editor/form-geometry.mjs';
import { required } from '../tooling-helpers.mts';
const studies = legends.filter((l) => l.collection === 'Cabinet Legends II');
const load = (id: string) => buildLegend(required(studies.find((l) => l.id === id)));

void test('all nine original studies carry family-specific instructions through the cabinet file', async () => {
  assert.equal(studies.length, 9);
  for (const l of studies) {
    const c = await buildLegend(l);
    const copy = await cabinetCodec.parse(await cabinetCodec.serialize(c));
    const plan = seriesPlan(copy, 'mm');
    assert.match(plan, /Family details/, l.id);
    assert.equal(plan, seriesPlan(c, 'mm'), l.id);
    if (c.installation) assert.match(plan, / mm</, l.id);
    const assembly = guide(c, 'mm');
    if (l.id === 'split-pedestal' || l.id === 'driver-seat')
      assert.ok(assembly.parts.some((p) => p.code === 'I1' && p.faces.length === 6));
    assert.equal(assembly.parts.length, new Set(assembly.parts.map((p) => p.code)).size);
  }
});
void test('only installation-bearing files use v12 and all fields are validated', async () => {
  const wall = await load('wall-slim');
  const i = required(wall.installation);
  for (const installation of [
    null,
    { ...i, upper: 1 },
    { ...i, spacing: 0 },
    { ...i, lower: '2' },
    { ...i, kind: 'unlisted' },
    { ...i, unknown: 1 },
    { ...i, standoff: -1 },
  ]) {
    await assert.rejects(validateCabinet({ ...wall, installation }));
  }
  await assert.rejects(validateCabinet({ ...wall, schemaVersion: 11 }));
  const split = await load('split-pedestal');
  for (const fasteners of [0, 0.5, 65])
    await assert.rejects(
      validateCabinet({ ...split, installation: { ...split.installation, fasteners } }),
    );
  const candy = await load('candy-low');
  assert.equal(candy.schemaVersion, 13);
  assert.ok(candy.geometry);
  await assert.rejects(validateCabinet({ ...candy, schemaVersion: 12 }));
});
void test('mounting review requires current support and restraint records and never certifies capacity', async () => {
  const c = await load('wall-slim');
  const r = required(c.review),
    revision = await reviewRevision(c);
  const check = (rev: string) =>
    required(inspectReview(c, null, rev).findings.find((f) => f.id === 'wall-mount'));
  assert.match(check(revision).next, /support and restraint/);
  for (const category of ['support', 'restraint'] as const)
    r.evidence.push({
      category,
      id: crypto.randomUUID(),
      revision,
      summary: 'Check at all four points',
      source: 'Build log',
    });
  assert.equal(check(revision).status, 'unknown');
  assert.match(check(revision).next, /evidence recorded/);
  required(r.evidence[0]).source = 'Unspecified';
  assert.match(check(revision).next, /Record current support evidence/);
  required(r.evidence[0]).source = 'Build log';
  assert.ok(c.installation?.kind === 'wall');
  c.installation.spacing = 25;
  assert.match(check(await reviewRevision(c)).next, /Record current/);
  assert.match(seriesPlan(c, 'in'), /inside the back/);
});
void test('installed pedestal affects passage height, pin alignment and budget independently', async () => {
  const c = await load('split-pedestal');
  assert.ok(c.installation?.kind === 'pedestal');
  assert.match(seriesPlan(c, 'in'), /Detached upper minimum/);
  const lower = required(setupEnvelope(c).playing).min.z;
  assert.equal(lower, -28.5);
  assert.equal(
    inspectReview(c, null).assembled.height,
    required(setupEnvelope(c).playing).max.z - lower,
  );
  c.installation.fasteners = 6;
  assert.equal(installationCosts(c).find((r) => r.id === 'installation:fasteners')?.quantity, 6);
  c.installation.offset = 99;
  assert.match(familyChecks(c).join(' '), /outside the shared bearing/);
  required(c.form).supportHeight = null;
  assert.ok(setupEnvelope(c).incomplete.includes('installation'));
  assert.equal(inspectReview(c, null).assembled.height, null);
});
void test('seat travel changes reach, the installed envelope and overlap warnings, with escaped labels', async () => {
  const c = await load('driver-seat');
  assert.ok(c.installation?.kind === 'driver');
  assert.equal(required(setupEnvelope(c).playing).max.y, required(c.shell.base) + 41);
  assert.match(seriesPlan(c, 'in'), /15 in to 21 in/);
  c.installation.seatGap = 1;
  required(c.accessories?.find((p) => p.kind === 'pedal')).label = '<gear>';
  assert.match(seriesPlan(c, 'mm'), /&lt;gear&gt; overlaps the seat/);
  assert.equal(installationCosts(await load('dial-deck'))[0]?.quantity, 2);
});

void test('wall clearance includes actual plug space without packing empty air', async () => {
  const c = await load('wall-slim');
  const before = setupEnvelope(c).playing;
  assert.ok(!stationChecks(c).some((r) => r.message.includes('legs of the supporting surface')));
  assert.equal(formReview(c).requiredRear, 2.5);
  required(c.equipment?.display).plug.depth = 10;
  assert.ok(formReview(c).requiredRear > 6);
  assert.match(seriesPlan(c, 'in'), /Wall gap is short/);
  assert.deepEqual(setupEnvelope(c).playing, before);
});
void test('a short seat can put its back into the wheel, and a distant seat invalidates the seated approach', async () => {
  const c = await load('driver-seat');
  assert.ok(c.installation?.kind === 'driver');
  assert.doesNotMatch(seriesPlan(c, 'in'), /may overlap|outside the seat/);
  c.installation.seatGap = 9;
  c.installation.seatDepth = 3;
  assert.match(seriesPlan(c, 'in'), /Seat back may overlap .*Steering wheel/);
  c.installation.seatGap = 80;
  assert.match(seriesPlan(c, 'in'), /outside the seat/);
});
void test('a display window wider than its bezel cannot provide a clear sightline', async () => {
  const c = await load('opposed');
  assert.equal(playingWindow(c).length, 4);
  required(c.equipment?.display?.cover).opening.width = 21;
  assert.equal(playingWindow(c).length, 0);
  assert.match(seriesPlan(c, 'in'), /window is unresolved/);
});
