import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessoryChecks } from '../../.build/editor/editor/accessory-checks.mjs';
import { floorLevel } from '../../.build/editor/editor/accessory-geometry.mjs';
import { cabinetCodec, inspectShell } from '../../.build/editor/editor/cabinet-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { current, reference } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { rebindEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { formReview } from '../../.build/editor/editor/form-geometry.mjs';
import { followFront } from '../../.build/editor/editor/form-points.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { followSupports } from '../../.build/editor/editor/support-follow.mjs';
import { required } from '../tooling-helpers.mts';

const home = (id: string) =>
  required(
    legends.find((l) => l.id === id && l.collection === 'Home arcade'),
    id,
  );

void test('rolling home shells retain four total-lock casters on resize with room for their display', async () => {
  for (const [id, diagonal, width, depth, height] of [
    ['dock-32', 32, 40, 28, 65],
    ['dock-43', 43, 45.5, 32, 68],
    ['home-42', 42, 42, 29, 68],
    ['home-17', 17, 20, 20, 60],
  ] as const) {
    const l = home(id);
    const c = await buildLegend(l);
    const shell = inspectShell(c.shell);
    assert.deepEqual(
      [l.screen, shell.width, shell.depth, shell.height],
      [diagonal, width, depth, height],
    );
    assert.ok(required(shell.inside) > required(c.equipment?.display?.body.width));
    assert.equal(floorLevel(c).lift, 4);
    assert.deepEqual(
      accessoryChecks(c).filter((x) => x.level === 'conflict'),
      [],
      id,
    );
    const { checks, playing } = formReview(c);
    assert.deepEqual(
      checks.filter((x) => x.level === 'conflict'),
      [],
      id,
    );
    assert.equal(required(playing).max.z - required(playing).min.z, height + 4);
    const base = required(c.shell.base) - 1;
    const wider = followSupports(c, followFront(c.shell, { ...c.shell, width: width + 1, base }));
    const wheels = required(wider.accessories);
    assert.ok(
      wheels.every(
        (p) => p.kind === 'caster' && p.follow && p.brake === 'total' && p.load === null,
      ),
    );
    assert.deepEqual(
      wheels.map((p) => [p.x, p.up]),
      [
        [3, 3],
        [width - 2, 3],
        [3, base - 3],
        [width - 2, base - 3],
      ],
    );
  }
});

void test('level home docks put both removable six-button panels at 34.5 in including caster lift', async () => {
  for (const id of ['dock-32', 'dock-43']) {
    const c = await buildLegend(home(id));
    const mount = required(c.mount);
    const dock = mount.source;
    assert.equal(dock.kind, 'arcade-builders-dock');
    const sideGap = id === 'dock-32' ? 0.25 : 3;
    assert.equal(mount.at.x - required(c.shell.left), sideGap);
    assert.equal(
      required(inspectShell(c.shell).inside) - required(dock.receiver.width),
      2 * sideGap,
    );
    const fit = required(fitMount(c.shell, mount, c.equipment));
    assert.equal(fit.front, 0);
    assert.equal(fit.items.length, 2);
    assert.equal(fit.width.spare, null);
    assert.equal(formReview(c).frontHeight, 30.75);
    for (const [i, item] of fit.items.entries()) {
      assert.equal(required(item.front) + floorLevel(c).lift, 34.5);
      assert.equal(item.rear, item.front);
      assert.deepEqual(item.hits, []);
      assert.ok(item.remove && item.unknown.length);
      assert.equal(item.slot?.retained, 'unknown');
      const { parts, panel } = item.e.source.design;
      assert.deepEqual([panel.width, panel.depth], [18, 12]);
      assert.equal(parts.filter((p) => p.kind === 'stick').length, 1);
      const buttons = parts.filter((p) => p.kind === 'button');
      assert.deepEqual(
        buttons.map((p) => p.label),
        ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'],
      );
      assert.ok(buttons.every((p) => p.legend?.kind === 'text' && p.legend.text === p.label));
      const start = required(parts.find((p) => p.id === 'start')?.legend);
      assert.equal(start.kind, 'icon');
      assert.equal(start.id, i === 0 ? 'player-one' : 'player-two');
    }
    const left = required(dock.slots[0]);
    const right = required(dock.slots[1]);
    const e = sourceOf(dock, left);
    const copy = structuredClone(e.source.design);
    required(copy.parts[0]).color = '#123456';
    const changed = await current(await rebindEnclosure(reference(e), copy));
    const updated = await bindSlot(dock, await pinEnclosure(changed), left.id);
    const text = await cabinetCodec.serialize({ ...c, mount: await mountSource(updated, c.shell) });
    const saved = required((await cabinetCodec.parse(text)).mount).source;
    assert.equal(saved.kind, 'arcade-builders-dock');
    assert.deepEqual(sourceOf(saved, required(saved.slots[0])).source.design, copy);
    assert.deepEqual(sourceOf(saved, required(saved.slots[1])), sourceOf(dock, right));
  }
});

void test('home fixed decks serve two six-button players or a single three-button player', async () => {
  for (const [id, players, actions] of [
    ['home-42', 2, 6],
    ['home-17', 1, 3],
  ] as const) {
    const c = await buildLegend(home(id));
    assert.equal(formReview(c).frontHeight, 34.5);
    assert.equal(c.players?.mode, 'integrated');
    const stations = required(c.players).stations;
    assert.equal(stations.length, players);
    for (const s of stations) {
      const buttons = s.controls.filter((q) => q.kind === 'button');
      assert.equal(buttons.length, actions);
      if (id === 'home-42') {
        for (const role of ['Block', 'Run'])
          assert.equal(buttons.filter((q) => q.assignment === role).length, 1);
      }
    }
    assert.deepEqual(
      stationChecks(c).filter((x) => x.level === 'conflict'),
      [],
      id,
    );
  }
});
