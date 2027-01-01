import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { formReview } from '../../.build/editor/editor/form-geometry.mjs';
import { followFront } from '../../.build/editor/editor/form-points.mjs';
import { followSupports } from '../../.build/editor/editor/support-follow.mjs';
import { accessoryGeometry, floorLevel } from '../../.build/editor/editor/accessory-geometry.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { wirePanels } from '../../.build/editor/editor/wire-targets.mjs';
import { required } from '../tooling-helpers.mts';

void test('rolling upright keeps finished heights, a flat door and linked supports across shell changes', async () => {
  const original = await startCabinet('rolling', true);
  const json = await cabinetCodec.serialize(original);
  const c = await cabinetCodec.parse(json);
  assert.equal(await cabinetCodec.serialize(c), json);
  assert.equal(c.form?.kind, 'upright');
  assert.equal(c.schemaVersion, 11);
  assert.equal(c.equipment?.display?.body.width, 28);
  assert.equal(required(c.shell.height) + required(floorLevel(c).lift), 72);
  assert.equal(formReview(c).frontHeight, 34.5);
  const next = followSupports(c, followFront(c.shell, { ...c.shell, base: 20, width: 36 }));
  for (const doc of [c, next]) {
    const { base, width } = doc.shell;
    assert.deepEqual(doc.shell.returns, [
      { y: base, z: 26.5 },
      { y: 28, z: 26.5 },
    ]);
    const parts = required(doc.accessories);
    const coin = required(parts.find((p) => p.kind === 'coin'));
    assert.equal(Math.abs(required(accessoryGeometry(doc, coin)).tilt), 0);
    const wheels = parts.filter((p) => p.kind === 'caster');
    assert.deepEqual(
      wheels.map((p) => [p.x, p.up]),
      [
        [3, 3],
        [required(width) - 3, 3],
        [3, required(base) - 3],
        [required(width) - 3, required(base) - 3],
      ],
    );
    assert.ok(wheels.every((p) => p.follow && p.brake === 'total' && p.load === null));
  }
  assert.equal(await cabinetCodec.serialize(c), json);
});

void test('two independent stations feed the budget and wiring without cloning an included controller', async () => {
  const c = await startCabinet('rolling', true);
  const stations = required(c.players).stations;
  assert.equal(stations.length, 2);
  const conflicts = stationChecks(c).filter((q) => q.level === 'conflict');
  assert.equal(conflicts.length, 4);
  for (const station of stations) {
    const approaches = conflicts
      .filter((q) => q.id === station.id)
      .map((q) => q.message)
      .join(' ');
    assert.match(approaches, /Working coin door service/);
    assert.match(approaches, /Working coin door swing/);
    assert.equal(station.controls.filter((p) => p.kind === 'button').length, 6);
    assert.equal(station.controls.filter((p) => p.kind === 'stick').length, 1);
  }
  const project: ArtProject = {
    version: 1,
    cabinet: c,
    artwork: emptyArtwork(),
    design: defaultDesign(),
  };
  const costs = costItems(project, 'cabinet');
  const panels = wirePanels(project);
  const door = required(c.accessories?.find((p) => p.kind === 'coin'));
  assert.deepEqual(
    panels
      .flatMap((p) => p.targets)
      .filter((t) => t.kind === 'signal' && t.part === door.id)
      .map((t) => t.label),
    ['Coin switch 1', 'Coin switch 2'],
  );
  const targets = required(panels.find((p) => p.id === 'players:' + c.id)).targets;
  for (const q of stations.flatMap((p) => p.controls)) {
    assert.equal(costs.filter((r) => r.id === 'station:' + q.id).length, 1);
    assert.equal(
      targets.filter((t) => t.part === q.id && t.kind === 'signal').length,
      q.kind === 'stick' ? 4 : 1,
    );
  }
  for (const p of required(c.accessories))
    assert.equal(costs.filter((r) => r.id === 'accessory:' + p.id).length, 1);
  const linked = await startCabinet('rolling', true, project.design);
  assert.ok(linked.source);
  assert.equal(linked.players, undefined);
  assert.equal(linked.accessories?.length, 5);
  const blank = await startCabinet('rolling', false);
  assert.equal(blank.shell.width, null);
  assert.equal(blank.accessories, undefined);
  assert.equal(blank.players, undefined);
  assert.equal((await startCabinet('upright', true)).shell.height, 72);
});
