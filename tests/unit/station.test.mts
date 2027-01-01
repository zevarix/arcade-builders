import { specialtyPlayers } from '../../.build/editor/editor/legend-specialty.mjs';
import { stationPlan } from '../../.build/editor/editor/plan-layouts.mjs';
import assert from 'node:assert/strict';
import { emptyReview, newDoor, newContact } from '../../.build/editor/editor/review-model.mjs';
import { test } from 'node:test';
import {
  newCabinet,
  cabinetCodec,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { examplePlayers, validatePlayers } from '../../.build/editor/editor/station-model.mjs';
import {
  knownDeckSides,
  stationSolids,
  stationChecks,
} from '../../.build/editor/editor/station-geometry.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { required } from '../tooling-helpers.mts';

void test('deck sides remain measurable without pitch, lift or rise', async () => {
  const c = await newCabinet(true);
  const shell = { ...c.shell, width: 40, front: null };
  const players = { ...examplePlayers(c, 2), width: 52, rise: null, lift: null };
  assert.deepEqual(knownDeckSides({ ...c, shell, players }), [-6, 46]);
  assert.deepEqual(knownDeckSides(c), []);
  assert.deepEqual(knownDeckSides({ ...c, shell, players: { ...players, width: null } }), []);
  assert.deepEqual(knownDeckSides({ ...c, shell: { ...shell, width: null }, players }), []);
});

void test('removing outside players retains custom artwork, assignments, angles and world positions', async () => {
  const base = await newCabinet(true);
  const c: Cabinet = { ...base, schemaVersion: 7, shell: { ...base.shell, width: 64 } };
  const players = examplePlayers(c, 4);
  const p = required(players.stations[1]);
  p.label = 'Center left';
  p.artwork = 'Paint <A>';
  p.angle = 12;
  required(p.controls[1]).assignment = 'Start';
  const original = stationSolids({ ...c, players });
  const retained = players.stations.slice(1, 3);
  const changed = { ...c, players: { ...players, stations: retained } };
  const loaded = await cabinetCodec.parse(await cabinetCodec.serialize(changed));
  assert.deepEqual(loaded.players?.stations, retained);
  assert.deepEqual(
    stationSolids(loaded),
    original.filter((a) => stationSolids(loaded).some((b) => a.id === b.id)),
  );
  const plan = stationPlan(loaded, 'mm');
  assert.ok(plan.includes('Paint &lt;A&gt;'));
  assert.ok(plan.includes('Start'));
  assert.ok(plan.includes('Center left'));
});
void test('one and two player bartop plans share a board and reject ambiguous records', async () => {
  const c = await newCabinet(true);
  const first = examplePlayers(c, 1),
    second = examplePlayers(c, 2);
  assert.equal(first.width, second.width);
  assert.equal(first.depth, second.depth);
  assert.equal(first.stations[0]?.controls.length, 9);
  assert.deepEqual(
    second.stations.map((p) => p.controls.length),
    [7, 7],
  );
  const p = required(second.stations[0]);
  assert.throws(() => validatePlayers({ ...second, stations: [p, p] }));
  assert.throws(() => validatePlayers({ ...second, stations: [{ ...p, angle: NaN }] }));
  assert.throws(() => validatePlayers({ ...second, stations: [{ ...p, color: 'url(#x)' }] }));
  assert.throws(() => validatePlayers({ ...first, extra: 'x' }));
  assert.throws(() => validatePlayers({ ...first, width: Infinity }));
});

void test('player-specific reach, eye height and approach envelopes account for feet, pedals, coin and door swing', async () => {
  const shell = await newCabinet(true);
  const players = examplePlayers(shell, 2, true);
  const left = required(players.stations[0]),
    right = required(players.stations[1]);
  left.wheelchair.reach = 3;
  left.wheelchair.width = 16;
  right.standing.width = 14;
  right.standing.reach = 100;
  const pedal = { ...examplePart(shell, 'pedal'), x: 10, up: 4 };
  const coin = { ...examplePart(shell, 'coin'), x: 10, up: 17 };
  const review = emptyReview(),
    door = newDoor();
  door.face = 'front';
  door.body = { x: 10, y: 29, z: 12, width: 4, height: 5, depth: 1, tilt: 0 };
  door.swing = 90;
  review.doors.push(door);
  review.contacts.push({ ...newContact('foot'), x: 10, y: 26, width: 2, depth: 2, height: 3 });
  const doc = { ...shell, schemaVersion: 7 as const, players, review, accessories: [pedal, coin] };
  const checks = stationChecks(doc);
  const selected = checks
    .filter((v) => v.id === left.id && v.level === 'conflict')
    .map((v) => v.message)
    .join(' ');
  assert.match(selected, /farthest control/);
  assert.match(selected, /pedal/i);
  assert.match(selected, /coin door/i);
  assert.match(selected, /opening path/);
  assert.match(selected, /support/);
  assert.ok(
    !checks.some(
      (v) => v.id === right.id && v.level === 'conflict' && v.message.includes('farthest control'),
    ),
  );
  left.posture = 'standing';
  assert.equal(left.wheelchair.reach, 3);
  assert.ok(
    stationChecks(doc).some((v) => v.level === 'unknown' && v.message.includes('sightline')),
  );
});
void test('removable thickness, adjustable height and lever geometry retain separate travel and placement data', async () => {
  const c = await newCabinet(true);
  const players = examplePlayers(c, 1);
  const stick = required(players.stations[0]?.controls[0]);
  const height = () =>
    Math.max(
      ...required(stationSolids({ ...c, players }).find((v) => v.id === stick.id)).points.map(
        (v) => v.z,
      ),
    );
  const before = height();
  players.mode = 'removable';
  assert.ok(height() > before);
  assert.ok(height() < before + 0.75);
  const seated = height();
  players.lift = 4;
  assert.ok(Math.abs(height() - seated - 4) < 1e-6);
  assert.ok(
    stationChecks({ ...c, players }).some((q) =>
      q.message.includes('exceeds the available travel'),
    ),
  );
  stick.height = 7;
  assert.ok(height() > seated + 8);
  stick.height = null;
  assert.ok(stationSolids({ ...c, players }).find((v) => v.id === stick.id)?.unknown);
  stick.x = null;
  assert.equal(stationSolids({ ...c, players }).find((v) => v.id === stick.id)?.points.length, 0);
});

void test('specialty station layouts keep independent anchors, assignments and unknown mounting depths', async () => {
  const cabinet = await newCabinet(true);
  const original = JSON.stringify(cabinet);
  for (const [key, count] of [
    ['twin1', 1],
    ['twin2', 2],
    ['race1', 1],
    ['race2', 2],
    ['race3', 3],
  ] as const) {
    const layout = specialtyPlayers(cabinet, key);
    assert.deepEqual(validatePlayers(layout), layout);
    assert.equal(layout.stations.length, count);
    const ids = layout.stations.flatMap((p) => [p.id, ...p.controls.map((v) => v.id)]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [i, p] of layout.stations.entries()) {
      assert.equal(p.x, (required(layout.width) * (i + 0.5)) / count);
      assert.deepEqual(
        p.controls.map((v) => v.assignment),
        key.startsWith('twin') ? ['Move', 'Fire', 'Start'] : ['Steer', 'Gas', 'Brake', 'Start'],
      );
      if (key.startsWith('race')) {
        assert.equal(p.up, required(layout.depth) / 2);
        assert.equal(p.controls[0]?.depth, null);
      }
    }
  }
  assert.equal(JSON.stringify(cabinet), original);
});
