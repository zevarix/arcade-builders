import { motionPlan } from '../../.build/editor/editor/plan-layouts.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { examplePlayers } from '../../.build/editor/editor/station-model.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newCabinet,
  cabinetCodec,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  newDisplay,
  emptyEquipment,
  newModule,
} from '../../.build/editor/editor/equipment-model.mjs';
import {
  exampleMotion,
  validateMotion,
  type MotionKind,
} from '../../.build/editor/editor/motion-model.mjs';
import {
  motionLayout,
  motionChecks,
  movedImage,
} from '../../.build/editor/editor/motion-geometry.mjs';
import { required } from '../tooling-helpers.mts';
import { emptyReview, newRemoval } from '../../.build/editor/editor/review-model.mjs';
import { initialSurfaces } from '../../.build/editor/editor/surface-model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';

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

const hasCableConflict = (doc: Cabinet) =>
  motionChecks(doc).some((q) => q.level === 'conflict' && q.message.includes('Stored cable'));

void test('a packed cable starts at the actual deck top, including removable stock, rise and lift', async () => {
  const c = await startCabinet('case', true);
  const players = examplePlayers(c, 1);
  const draft = { ...c, players, motion: { ...required(c.motion), bundle: 3.2 } };
  assert.ok(!hasCableConflict(draft));
  players.mode = 'removable';
  assert.ok(hasCableConflict(draft));
  draft.motion.bundle = 2.75;
  assert.ok(!hasCableConflict(draft));
  players.rise = 0.25;
  assert.ok(hasCableConflict(draft));
  players.rise = 0;
  players.travel = 1;
  players.lift = 0.25;
  assert.ok(hasCableConflict(draft));
  players.thickness = null;
  assert.ok(
    motionChecks(draft).some((q) => q.level === 'unknown' && q.message.includes('Stored cable')),
  );
});

void test('packed cable uses the controller snapshot and the installed mount instead of the bare ledge', async () => {
  const design = defaultDesign();
  const c = await startCabinet('case', true, design);
  const preview = {
    ...c,
    surfaces: { ...initialSurfaces(), preview: true },
    motion: { ...required(c.motion), bundle: 3.2 },
  };
  assert.ok(hasCableConflict(preview));
  const panel = await createEnclosure(
    {
      id: 'raised',
      label: 'Raised controls',
      datumLabel: 'Rear left',
      mountingMode: 'cabinet-mounted',
      accessStrategy: 'hinged-top',
      body: { kind: 'cabinet-provided' },
      pose: { x: 0, y: 0, zRear: 1.25, zFront: 1.25 },
    },
    design,
  );
  const mount = await mountSource(await current(panel), c.shell);
  const mounted = { ...c, mount, motion: { ...required(c.motion), bundle: 2.5 } };
  assert.ok(hasCableConflict(mounted));
  mounted.motion.bundle = 2;
  assert.ok(!hasCableConflict(mounted));
});

void test('service access can reach a wall or shelf even when the moving assembly clears it', async () => {
  const c = await startCabinet('case', true);
  const doc = { ...c, motion: { ...required(c.motion), service: 12, wall: 2 } };
  const conflicts = (d: Cabinet) =>
    motionChecks(d)
      .filter((q) => q.level === 'conflict')
      .map((q) => q.message);
  assert.deepEqual(
    conflicts(doc).filter((q) => /rear wall/i.test(q)),
    ['Playing service access / rear wall clearance short by 10.75 in.'],
  );
  doc.motion.wall = 12.75;
  assert.ok(!conflicts(doc).some((q) => /rear wall/i.test(q)));
  const lift = await example('lift');
  lift.display.body.tilt = -30;
  const tilted = { ...lift.doc, motion: { ...lift.m, service: 12, shelf: 57 } };
  assert.ok(conflicts(tilted).some((q) => /service access .*shelf/i.test(q)));
  assert.ok(!conflicts(tilted).some((q) => /^shelf/i.test(q)));
  const narrow = { ...tilted, shell: { ...tilted.shell, width: 28 } };
  assert.ok(conflicts(narrow).some((q) => /service access .*width/i.test(q)));
});

void test('only the display itself can share its removal path, with other paths and the fixed drive still checked', async () => {
  const { doc, equipment, m } = await example('rotation');
  const speaker = newModule('audio');
  speaker.body = { x: 19.25, y: 6, z: 49, width: 1, height: 1, depth: 1, tilt: 0 };
  equipment.modules.push(speaker);
  const review = emptyReview();
  review.removals.push(
    { ...newRemoval('display', 'Display extraction'), distance: 5 },
    { ...newRemoval(speaker.id, 'Speaker extraction'), distance: 8 },
  );
  const c = { ...doc, review };
  const hits = motionChecks(c)
    .filter((q) => q.level === 'conflict')
    .map((q) => q.message);
  assert.ok(!hits.some((q) => q.includes('Display extraction')));
  assert.ok(hits.some((q) => q.includes('Frame / Speaker extraction')));
  const drive = { ...m, driveBehind: -4, driveWidth: 2, driveHeight: 2, driveDepth: 1 };
  assert.ok(
    motionChecks({ ...c, motion: drive }).some(
      (q) => q.level === 'conflict' && q.message.includes('Fixed mechanism / Display extraction'),
    ),
  );
});
