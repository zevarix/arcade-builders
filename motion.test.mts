import { startCabinet } from './.build/editor/editor/form-presets.mjs';
import { examplePlayers } from './.build/editor/editor/station-model.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newCabinet, cabinetCodec, type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import { newDisplay, emptyEquipment, newModule } from './.build/editor/editor/equipment-model.mjs';
import {
  exampleMotion,
  validateMotion,
  type MotionKind,
} from './.build/editor/editor/motion-model.mjs';
import {
  motionLayout,
  motionChecks,
  motionPlan,
  movedImage,
} from './.build/editor/editor/motion-geometry.mjs';
import { required } from './tests/tooling-helpers.mts';

async function example(kind: MotionKind) {
  const c = await newCabinet(true);
  const display = newDisplay();
  display.body = { x: 19.25, y: 10, z: 49, tilt: 0, width: 20, height: 12, depth: 1 };
  display.active = { width: 19, height: 11, x: 0, up: 0 };
  const equipment = { ...emptyEquipment(), display };
  const doc: Cabinet = {
    ...c,
    equipment,
    schemaVersion: 7,
    motion: exampleMotion({ ...c, equipment }, kind),
  };
  return { doc, display, equipment, m: required(doc.motion) };
}
void test('display travel validates its own keys, retains nulls and round trips without reinterpreting fixed displays', async () => {
  const { doc, m } = await example('rotation');
  assert.throws(() => validateMotion({ ...m, extra: true }));
  assert.throws(() => validateMotion({ ...m, powered: 'yes' }));
  assert.throws(() => validateMotion({ ...m, travel: 181 }));
  assert.throws(() => validateMotion({ ...m, slack: NaN }));
  const changed = { ...doc, motion: { ...m, pivotX: -2.25, slack: null, travel: -90 } };
  const reopened = await cabinetCodec.parse(await cabinetCodec.serialize(changed));
  assert.deepEqual(reopened.motion, changed.motion);
  const fixed = await newCabinet(true);
  assert.equal(motionLayout(fixed), null);
  assert.equal(motionPlan(fixed, 'mm'), '');
  assert.deepEqual(motionChecks(fixed), []);
  assert.equal(motionLayout({ ...doc, motion: { ...m, travel: null } }), null);
  assert.ok(
    motionChecks({ ...doc, equipment: emptyEquipment() }).some((f) => f.level === 'unknown'),
  );
});
void test('offset portrait pivot catches a speaker only midway and retains actual active-image offset', async () => {
  const { doc, m, equipment } = await example('rotation');
  const speaker = newModule('audio');
  speaker.label = 'Speaker';
  speaker.body = { x: 7.6, y: 10, z: 49, width: 0.3, height: 0.4, depth: 1, tilt: 0 };
  equipment.modules.push(speaker);
  const c = { ...doc, motion: { ...m, pivotX: 2, pivotUp: 0, rim: 0.5, travel: 90 } };
  const scene = required(motionLayout(c));
  assert.equal(scene.play.min.x, 8.75);
  assert.ok(Math.abs(scene.stowed.min.x - 14.75) < 1e-7);
  assert.ok(Math.abs(scene.swept.min.x - (21.25 - Math.hypot(12.5, 6.5))) < 1e-7);
  assert.ok(
    motionChecks(c).some(
      (r) =>
        r.level === 'conflict' && r.message.includes('Speaker') && r.message.includes('between'),
    ),
  );
  const image = required(movedImage(c, 0));
  assert.ok(Math.abs(required(image[0]).x - 15.75) < 1e-7);
  assert.ok(Math.abs(required(image[0]).z - 37.5) < 1e-7);
  assert.match(motionPlan(c, 'mm'), /Speaker/);
});
void test('lift tracks the entered travel, stop, connector, slack, shelf and replacement screen', async () => {
  const { doc, m, display } = await example('lift');
  display.plug = { x: 1, up: 1, behind: 1, width: 1, height: 1, depth: 1 };
  const c = { ...doc, motion: { ...m, travel: 15, stop: 14, slack: 12, shelf: 57, wall: 5 } };
  const scene = required(motionLayout(c));
  assert.equal(scene.play.max.z - scene.stowed.max.z, 15);
  const before = motionChecks(c)
    .filter((r) => r.level === 'conflict')
    .map((r) => r.message)
    .join(' ');
  assert.match(before, /stop/i);
  assert.match(before, /slack/i);
  assert.doesNotMatch(before, /shelf/i);
  display.body.height = 16;
  assert.ok(motionChecks(c).some((r) => r.level === 'conflict' && /shelf/i.test(r.message)));
});
void test('hinged screens close face down and report an intermediate-only moving edge against a shelf obstacle', async () => {
  const { doc, m, equipment } = await example('hinge');
  const hinge = { ...doc, motion: { ...m, pivotUp: -6.5, pivotBehind: 0, travel: 90 } };
  const image = required(movedImage(hinge, 0));
  for (const p of image) assert.ok(Math.abs(p.z - 42.5) < 1e-7);
  const shelf = newModule('other');
  shelf.label = 'Shelf bracket';
  shelf.body = { x: 19.25, y: 16, z: 49, width: 1, height: 0.5, depth: 1, tilt: 0 };
  equipment.modules.push(shelf);
  assert.ok(
    motionChecks(hinge).some(
      (f) =>
        f.level === 'conflict' &&
        f.message.includes('Shelf bracket') &&
        f.message.includes('between'),
    ),
  );
});

void test('case lid and cable bundle react to lever height in both player layouts', async () => {
  const c = await startCabinet('case', true);
  const m = required(c.motion);
  const scene = required(motionLayout(c));
  assert.equal(scene.stowed.min.z, 8);
  assert.equal(scene.play.max.z, 21);
  assert.equal(scene.stowed.max.y, 14);
  for (const n of [1, 2] as const) {
    const players = examplePlayers(c, n);
    const control = required(players.stations[0]?.controls.find((p) => p.kind === 'stick'));
    const draft = { ...c, players, motion: { ...m, bundle: 4 } };
    const blocked = () =>
      motionChecks(draft).some((q) => q.level === 'conflict' && q.message.includes(control.label));
    assert.ok(!blocked());
    assert.ok(
      motionChecks(draft).some((q) => q.level === 'conflict' && q.message.includes('Stored cable')),
    );
    control.height = 4;
    assert.ok(blocked());
    control.height = null;
    assert.ok(
      motionChecks(draft).some((q) => q.level === 'unknown' && q.message.includes(control.label)),
    );
  }
});
