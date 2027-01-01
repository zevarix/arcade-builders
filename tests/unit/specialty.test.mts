import { stationPlan } from '../../.build/editor/editor/plan-layouts.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { stationChecks, stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import {
  emptyWiring,
  newLink,
  wiringChecks,
  validateWiring,
} from '../../.build/editor/editor/wire-model.mjs';
import { wireDiagram } from '../../.build/editor/editor/wire-view.mjs';
import { wireCsv, wireReport } from '../../.build/editor/editor/wire-output.mjs';
import { wirePanels } from '../../.build/editor/editor/wire-targets.mjs';
import { required } from '../tooling-helpers.mts';

const example = (id: string) => buildLegend(required(legends.find((item) => item.id === id)));

void test('each twin-stick player gets a left Move stick and a separate right Fire stick with four signals each', async () => {
  for (const [id, count] of [
    ['robotron', 1],
    ['smash-tv', 2],
  ] as const) {
    const cabinet = await example(id);
    const { stations } = required(cabinet.players);
    assert.equal(stations.length, count);
    const panels = wirePanels({
      version: 1,
      design: defaultDesign(),
      cabinet,
      artwork: emptyArtwork(),
    });
    const { targets } = required(panels.find((panel) => panel.id === 'players:' + cabinet.id));
    const signals = targets.filter((target) => target.kind === 'signal');
    assert.equal(new Set(signals.map((target) => target.id)).size, count * 9);
    for (const player of stations) {
      const sticks = player.controls.filter((control) => control.kind === 'stick');
      assert.deepEqual(
        sticks.map((q) => [q.assignment, q.x, q.up]),
        [
          ['Move', -4, 0],
          ['Fire', 4, 0],
        ],
      );
      for (const stick of sticks) {
        const directions = signals.filter((target) => target.part === stick.id);
        assert.deepEqual(directions.map((target) => target.label).sort(), [
          'Down',
          'Left',
          'Right',
          'Up',
        ]);
        assert.ok(
          directions.every(
            (target) => target.name === player.label + ' · ' + stick.assignment + ' stick',
          ),
        );
      }
    }
  }
});

void test('steering layouts reserve the rim and keep individual driver buttons within the example reach', async () => {
  for (const [id, drivers, buttons] of [
    ['solo-wheel', 1, ['Gas', 'Brake']],
    ['championship-sprint', 2, ['Gas']],
    ['super-sprint', 3, ['Gas']],
    ['off-road', 3, ['Gas', 'Nitro']],
  ] as const) {
    const c = await example(id);
    const { controls, people } = required(stationScene(c));
    const deck = required(c.players);
    assert.equal(people.length, drivers, id);
    for (const { p, shoulder, reach } of people) {
      const own = controls.filter((entry) => entry.p === p);
      const rims = own.filter(({ control }) => control.kind === 'wheel');
      assert.equal(rims.length, 1);
      const { control: wheel, x, u } = required(rims[0]);
      assert.equal(wheel.assignment, 'Steer');
      assert.equal(wheel.diameter, 10);
      assert.equal(wheel.height, null);
      assert.equal(wheel.depth, null);
      assert.equal(reach, null);
      assert.equal(x, p.x);
      assert.equal(u, p.up);
      assert.ok(Math.min(x, required(deck.width) - x, u, required(deck.depth) - u) >= 6, id);
      assert.deepEqual(
        own.map(({ control }) => control.assignment),
        ['Steer', ...buttons, 'Start'],
      );
      const origin = required(shoulder);
      for (const { control, at } of own) {
        if (control === wheel) continue;
        const pos = at(0, 0, required(control.height));
        const distance = Math.hypot(pos.x - origin.x, pos.y - origin.y, pos.z - origin.z);
        assert.ok(distance <= required(p[p.posture].reach), id + ' ' + control.label);
      }
    }
  }
});

void test('Triple apex preserves driver spacing and flags a resized wheel overlapping its buttons', async () => {
  const c = await example('super-sprint');
  const { stations, width } = required(c.players);
  assert.equal(width, 55.5);
  assert.deepEqual(
    stations.map((p) => p.x),
    [9.25, 27.75, 46.25],
  );
  const original = structuredClone(stations);
  const middle = required(stations[1]);
  const wheel = required(middle.controls.find((q) => q.kind === 'wheel'));
  wheel.diameter = 15;
  const saved = await cabinetCodec.parse(await cabinetCodec.serialize(c));
  const restored = required(saved.players).stations;
  assert.deepEqual(restored[0], original[0]);
  assert.deepEqual(restored[1], middle);
  assert.deepEqual(restored[2], original[2]);
  const conflicts = stationChecks(saved).filter(
    (q) => q.level === 'conflict' && q.message.includes('overlaps Player'),
  );
  assert.ok(conflicts.some((q) => q.message.includes('Gas')));
  assert.ok(conflicts.every((q) => q.id === middle.id));
});

void test('steering checks use the farthest rim point after editing and reopening, even when the hub is within reach', async () => {
  const c = await example('super-sprint');
  const player = required(c.players?.stations[0]);
  player.standing.reach = 22.5;
  const wheel = required(player.controls.find((q) => q.kind === 'wheel'));
  wheel.height = 1;
  wheel.depth = 1;
  for (const doc of [c, await cabinetCodec.parse(await cabinetCodec.serialize(c))]) {
    const scene = required(stationScene(doc));
    const { shoulder, reach } = required(scene.people[0]);
    const origin = required(shoulder);
    const { at } = required(scene.controls.find((i) => i.control.id === wheel.id));
    const distances = Array.from({ length: 3600 }, (_, i) => {
      const angle = (i * Math.PI) / 1800;
      const t = at(5 * Math.cos(angle), 5 * Math.sin(angle), 1);
      return Math.hypot(origin.x - t.x, origin.y - t.y, origin.z - t.z);
    });
    assert.ok(Math.abs(required(reach) - Math.max(...distances)) < 1e-5);
    assert.ok(
      stationChecks(doc).some(
        (q) =>
          q.id === player.id && q.level === 'conflict' && q.message.includes('farthest control'),
      ),
    );
  }
  wheel.diameter = null;
  assert.equal(required(stationScene(c)?.people[0]).reach, null);
});

void test('steering interfaces remain independent review items across exports, never GPIO terminals or drilling sizes', async () => {
  const cabinet = await example('off-road');
  const deck = required(cabinet.players);
  const panel = required(
    wirePanels({ version: 1, design: defaultDesign(), cabinet, artwork: emptyArtwork() }).find(
      (p) => p.id === 'players:' + cabinet.id,
    ),
  );
  const external = panel.targets.filter((t) => t.kind === 'external');
  assert.equal(external.length, 3);
  assert.equal(new Set(external.map((t) => t.id)).size, 3);
  const wiring = emptyWiring();
  const checks = wiringChecks(wiring, [panel]);
  const csv = wireCsv(wiring, [panel]);
  const html = wireReport(wiring, [panel]);
  for (const item of external) {
    assert.deepEqual(
      panel.targets.filter((t) => t.part === item.part),
      [item],
    );
    assert.throws(() => newLink(item), /external interface/);
    assert.ok(
      checks.some(
        (check) =>
          check.target === item.id &&
          check.level === 'unknown' &&
          check.message.includes('steering interface'),
      ),
    );
    assert.ok(
      csv
        .split('\r\n')
        .some(
          (row) =>
            row.includes(item.id) && row.includes('Verify separately') && row.includes('external'),
        ),
    );
    assert.ok(html.includes(item.name));
  }
  const input = required(panel.targets.find((t) => t.kind === 'signal'));
  const forged = { ...newLink(input), target: required(external[0]).id };
  assert.throws(() => validateWiring({ ...wiring, links: [forged] }), /steering interface/);
  assert.deepEqual(validateWiring({ ...wiring, links: [newLink(input)] }).boards, []);
  assert.match(html, /External interface/);
  deck.width = null;
  assert.match(stationPlan(cabinet, 'in'), /10 in \(rim\)/);
});

void test('front and underside diagram captions identify the player and role on specialty decks', async () => {
  for (const [id, labels] of [
    ['smash-tv', ['P1 Move', 'P1 Fire', 'P2 Move', 'P2 Fire']],
    ['super-sprint', ['P1 Wheel', 'P2 Wheel', 'P3 Wheel', 'P1 Gas', 'P3 Start']],
    ['off-road', ['P1 Nitro', 'P3 Gas']],
  ] as const) {
    const cabinet = await example(id);
    const panel = required(
      wirePanels({ version: 1, design: defaultDesign(), cabinet, artwork: emptyArtwork() }).find(
        (p) => p.id === 'players:' + cabinet.id,
      ),
    );
    for (const bottom of [true, false]) {
      const drawing = wireDiagram(panel, emptyWiring(), {
        bottom,
        selected: '',
        board: '',
        pin: '',
      });
      for (const label of labels)
        assert.ok(drawing.includes('>' + label + '</text>'), id + ' ' + label);
    }
  }
});
