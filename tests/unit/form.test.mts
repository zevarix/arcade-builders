import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { kinds } from '../../.build/editor/editor/form-model.mjs';
import { setupEnvelope, counter, formReview } from '../../.build/editor/editor/form-geometry.mjs';
import { formPlan } from '../../.build/editor/editor/form-plan.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { accessoryGeometry } from '../../.build/editor/editor/accessory-geometry.mjs';
import { emptyReview, newContact } from '../../.build/editor/editor/review-model.mjs';
import { reviewGeometry } from '../../.build/editor/editor/review-geometry.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { required } from '../tooling-helpers.mts';

void test('examples and blank forms round trip exactly, older cabinets keep their schema', async () => {
  for (const kind of kinds)
    for (const worked of [false, true]) {
      const c = await startCabinet(kind, worked);
      const json = await cabinetCodec.serialize(c);
      const parsed = await cabinetCodec.parse(json);
      assert.equal(await cabinetCodec.serialize(parsed), json);
      assert.equal(parsed.schemaVersion, worked ? 11 : kind === 'upright' ? 1 : 7);
      assert.equal(parsed.form?.kind, kind === 'upright' ? undefined : kind);
      if (!worked) {
        assert.equal(parsed.players, undefined);
        assert.equal(parsed.shell.width, null);
      }
      if (kind === 'upright') continue;
      await assert.rejects(cabinetCodec.parse(JSON.stringify({ ...c, schemaVersion: 6 })));
      for (const field of [
        { kind: 'nonsense' },
        { supportDepth: -1 },
        { supportWidth: 0 },
        { unexpected: 0 },
      ]) {
        await assert.rejects(
          cabinetCodec.parse(JSON.stringify({ ...c, form: { ...c.form, ...field } })),
        );
      }
    }
  const bound = await startCabinet('bartop', true, defaultDesign());
  assert.ok(bound.source);
  assert.equal(bound.players, undefined);
});

void test('counter support, floor accessories, unknowns and overhangs are separate from shell height', async () => {
  const c = await startCabinet('bartop', true),
    f = required(c.form);
  assert.equal(formReview(c).frontHeight, 37);
  assert.deepEqual(
    counter(c).map((p) => [p.x, p.y]),
    [
      [-2, -2],
      [32, -2],
      [32, 19],
      [-2, 19],
    ],
  );
  const pedal = examplePart(c, 'pedal');
  const g = required(accessoryGeometry(c, pedal));
  assert.equal(required(g.footprint[0]).z, -32);
  f.supportHeight = 23.75;
  f.overhang = 2;
  assert.equal(formReview(c).frontHeight, 28.75);
  assert.match(formPlan(c, 'in'), /Front edge overhangs by 2 in/);
  assert.equal(c.shell.height, 26);
  f.supportHeight = null;
  assert.equal(formReview(c).frontHeight, null);
  c.shell.height = null;
  const { playing, incomplete } = setupEnvelope(c);
  assert.ok(playing && playing.max.x - playing.min.x >= 30 && playing.max.y - playing.min.y >= 19);
  assert.ok(incomplete.includes('shell'));
});

void test('transport includes the full shared panel, case and drive with conservative partial bounds', async () => {
  const c = await startCabinet('wide', true);
  required(c.players).width = 65;
  assert.equal(reviewGeometry(c, null).assembled.minWidth, 65);
  const lid = await startCabinet('case', true);
  const b = setupEnvelope(lid);
  const size = (box: typeof b.playing) =>
    box
      ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z].map(
          (n) => Math.round(n * 100) / 100,
        )
      : [];
  assert.deepEqual(size(b.packed), [26, 17.5, 10.5]);
  assert.deepEqual(size(b.playing), [26, 19, 21]);
  const a = reviewGeometry(lid, null).assembled;
  assert.deepEqual([a.minWidth, a.minDepth, a.minHeight], size(b.playing));
  const lift = await startCabinet('hideaway', true);
  assert.deepEqual(size(setupEnvelope(lift).packed), [32, 26, 37]);
  required(lift.motion).travel = null;
  const partial = setupEnvelope(lift);
  assert.ok(partial.playing && partial.playing.max.z >= 56);
  assert.ok(partial.incomplete.includes('motion'));
});

void test('station controls and motors update the budget without counting a loose controller twice', async () => {
  const cabinet = await startCabinet('wide', true);
  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
  const rows = () => costItems(project, 'combined');
  const layout = required(cabinet.players);
  assert.equal(
    rows().filter((row) => row.category === 'controls').length,
    layout.stations.flatMap((p) => p.controls).length,
  );
  assert.equal(rows().filter((row) => row.id === 'stock:station').length, 1);
  assert.ok(!rows().some((row) => row.id === 'stock:deck'));
  const rev = costRevision(project);
  required(layout.stations[0]).label = 'P1';
  assert.equal(costRevision(project), rev);
  layout.mode = 'removable';
  assert.notEqual(costRevision(project), rev);
  assert.ok(rows().some((row) => row.id === 'stock:deck'));
  const finish = () => required(rows().find((row) => row.id === 'finish:shell')?.quantity);
  const before = finish();
  layout.width = 80;
  assert.ok(finish() > before);
  project.cabinet = await startCabinet('hideaway', true);
  assert.ok(rows().some((row) => row.id === 'motion:motor'));
  required(project.cabinet.motion).powered = false;
  assert.ok(!rows().some((row) => row.id === 'motion:motor'));
  assert.ok(rows().some((row) => row.id === 'motion:lift'));
});

void test('rotated active area is a guide and never creates a verified manufacturing cut', async () => {
  const c = await startCabinet('rotating', true);
  const screen = () => required(artFaces(defaultDesign(), c).find((f) => f.id === 'display'));
  const active = screen().openings.find((o) => o.name.startsWith('Rotated'));
  assert.ok(active && !active.verified);
  delete c.motion;
  assert.ok(!screen().openings.some((o) => o.name.startsWith('Rotated')));
});

void test('operating bounds retain known contacts, deck and added points on partial designs', async () => {
  const c = await startCabinet('bartop', true);
  c.review = emptyReview();
  c.review.contacts.push({ ...newContact('foot'), x: 15, y: -11, width: 4, depth: 4, height: 2 });
  const { playing } = setupEnvelope(c);
  assert.equal(playing?.min.y, -13);
  assert.ok(formReview(c).checks.some((v) => v.message.includes('past the available tabletop')));
  c.shell.height = null;
  c.shell.returns = [{ y: 34, z: 4 }];
  assert.equal(setupEnvelope(c).playing?.max.y, 34);
  const wide = await startCabinet('wide', true);
  const p = required(wide.players);
  p.width = 80;
  p.rise = null;
  assert.equal(reviewGeometry(wide, null).assembled.minWidth, 80);
  const box = required(setupEnvelope(wide).playing);
  assert.equal(box.max.x - box.min.x, 80);
});
