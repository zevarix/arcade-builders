import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { starterFightStick } from '../../.build/editor/model.mjs';
import {
  accessoryGroups,
  examplePart,
  exampleParts,
} from '../../.build/editor/editor/accessory-catalog.mjs';
import { accessoryChecks } from '../../.build/editor/editor/accessory-checks.mjs';
import {
  accessoryAnchor,
  accessoryGeometry,
} from '../../.build/editor/editor/accessory-geometry.mjs';
import { accessoryCuts, type Accessory } from '../../.build/editor/editor/accessory-model.mjs';
import { newCabinet, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { bounds } from '../../.build/editor/editor/enclosure-installed.mjs';
import {
  emptyEquipment,
  equipmentExample,
  newModule,
} from '../../.build/editor/editor/equipment-model.mjs';
import {
  emptyReview,
  newContact,
  newDoor,
  newPassage,
  newRemoval,
  newVent,
} from '../../.build/editor/editor/review-model.mjs';
import { required } from '../tooling-helpers.mts';

const find = (c: Cabinet, parts: Accessory[], p: Accessory, pattern: RegExp, level = 'conflict') =>
  accessoryChecks({ ...c, accessories: parts }).some(
    (row) => row.id === p.id && row.level === level && pattern.test(row.message),
  );
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `Expected ${a} near ${b}`);

void test('each role has a measured footprint, and unavailable geometry stays unresolved', async () => {
  const c = await newCabinet(true);
  for (const group of Object.values(accessoryGroups))
    for (const kind of group) {
      const p = examplePart(c, kind);
      const g = required(accessoryGeometry(c, p));
      assert.equal(g.footprint.length, 4, kind);
      assert.equal(g.inside.length, p.depth ? 8 : 0);
      assert.equal(g.outside.length, p.projection ? 8 : 0);
      for (const space of g.spaces) {
        assert.equal(space.points.length, 8);
        for (const pt of space.points) assert.ok(Object.values(pt).every(Number.isFinite));
      }
      assert.equal(accessoryGeometry(c, { ...p, x: null }), null);
      assert.equal(accessoryGeometry(c, { ...p, inset: null }), null);
      const partial = required(accessoryGeometry(c, { ...p, width: null }));
      assert.deepEqual(partial.footprint, []);
      assert.deepEqual(partial.inside, []);
      assert.deepEqual(partial.outside, []);
    }
  const coin = examplePart(c, 'coin');
  assert.ok(accessoryGeometry({ ...c, shell: { ...c.shell, height: null } }, coin));
  assert.equal(accessoryGeometry({ ...c, shell: { ...c.shell, front: null } }, coin), null);
  assert.deepEqual(accessoryChecks(c), []);
});

void test('face coordinates follow slopes, opposite normals, horizontal surfaces and interior depth', async () => {
  const c = await newCabinet(true);
  const part = { ...examplePart(c, 'handle'), x: 2, up: 3, inset: 1 };
  const point = (face: Accessory['face']) =>
    required(accessoryGeometry(c, { ...part, face })).point(0, 0, 4);
  assert.deepEqual(point('left'), { x: -3, y: 2, z: 3 });
  assert.deepEqual(point('right'), { x: 41.5, y: 2, z: 3 });
  assert.deepEqual(point('front'), { x: 2, y: 31, z: 3 });
  assert.deepEqual(point('back'), { x: 2, y: -3, z: 3 });
  assert.deepEqual(point('base'), { x: 2, y: 3, z: -3 });
  assert.deepEqual(point('top'), { x: 2, y: 3, z: 75 });
  assert.deepEqual(point('marquee'), { x: 2, y: 21, z: 67 });
  assert.deepEqual(point('floor'), { x: 2, y: 31, z: 3 });
  const pc = required(accessoryGeometry(c, { ...part, face: 'inside', depth: 7 }));
  assert.deepEqual(pc.point(0, 0, -7), { x: 2, y: 8, z: 3 });
  const deck = required(accessoryGeometry(c, { ...part, face: 'deck', up: 0, inset: 0 }));
  const end = deck.point(0, Math.hypot(12, 1.5));
  near(end.y, 28);
  near(end.z, 34.5);
  const normal = deck.point(0, 0, 1);
  near(12 * (normal.y - 16) - 1.5 * (normal.z - 36), 0);
  const display = required(accessoryGeometry(c, { ...part, face: 'display', up: 0, inset: 0 }));
  const cap = display.point(0, Math.hypot(4, 26));
  near(cap.y, 12);
  near(cap.z, 62);
  const tilted = required(
    accessoryGeometry(
      { ...c, shell: { ...c.shell, base: 30 } },
      { ...part, face: 'front', inset: 0, up: 0 },
    ),
  );
  near(tilted.point(0, Math.hypot(2, 34.5)).y, 28);
  assert.ok(tilted.point(0, 0, 1).z > 0);
});

void test('surface-only placements respect both side sheets and incomplete panel edges', async () => {
  const c = await newCabinet(true);
  const plate = { ...examplePart(c, 'replica'), width: 1, clearance: 0 };
  for (const x of [0.6, 37.9]) {
    const part = { ...plate, x };
    assert.ok(find(c, [part], part, /panel edge/));
  }
  assert.equal(find(c, [{ ...plate, x: 1.25 }], plate, /panel edge/), false);
  const partial = { ...c, shell: { ...c.shell, left: null } };
  assert.ok(find(partial, [plate], plate, /side stock/, 'unknown'));
});

void test('floor reservations and eye rays follow the tallest loaded support', async () => {
  const c = await newCabinet(true);
  const pedal = examplePart(c, 'pedal');
  const player = examplePart(c, 'player');
  const caster = { ...examplePart(c, 'caster'), inset: 0.5 };
  const review = { ...emptyReview(), contacts: [{ ...newContact('foot'), height: 2 }] };
  const doc = { ...c, review, accessories: [pedal, player, caster] };
  const foot = required(accessoryGeometry(doc, pedal));
  near(bounds(foot.outside).min.z, -3.5);
  near(bounds(foot.outside).max.z, -1.5);
  const station = required(accessoryGeometry(doc, player));
  near(station.point(0, 0, required(player.eyeHeight)).z, 58.5);
  const partial = { ...doc, accessories: [pedal, player, { ...caster, projection: null }] };
  near(required(accessoryGeometry(partial, pedal)).point(0, 0).z, -2);
  assert.ok(find(partial, partial.accessories, player, /support heights/, 'unknown'));
});

void test('working door, plain face and hinged decoration have independent spaces and cuts', async () => {
  const c = await newCabinet(true);
  const coin = examplePart(c, 'coin'),
    replica = examplePart(c, 'replica'),
    hatch = examplePart(c, 'hatch');
  const g = required(accessoryGeometry(c, coin));
  const space = (role: string) => bounds(required(g.spaces.find((s) => s.role === role)).points);
  assert.equal(bounds(g.inside).min.y, 23);
  assert.equal(bounds(g.outside).max.y, 28.75);
  assert.equal(space('box').min.y, 16);
  assert.equal(space('cable').min.y, 14);
  assert.equal(space('lock').max.y, 30.75);
  assert.equal(space('service').max.y, 40.75);
  near(space('swing').max.y, 40.75);
  assert.ok(space('swing').min.x < 13.25);
  assert.equal(accessoryCuts(coin).length, 5);
  assert.deepEqual(accessoryCuts({ ...replica, openingWidth: 8, openingHeight: 10 }), []);
  assert.deepEqual(required(accessoryGeometry(c, replica)).spaces, []);
  assert.equal(
    required(accessoryGeometry(c, hatch)).spaces.some((s) => s.role === 'box'),
    false,
  );
  const missing = { ...coin, boxDepth: null, openingHeight: null };
  assert.equal(
    required(accessoryGeometry(c, missing)).spaces.some(
      (s) => s.role === 'cable' || s.role === 'box',
    ),
    false,
  );
  assert.ok(find(c, [missing], missing, /cash-box/, 'unknown'));
  assert.ok(find(c, [missing], missing, /opening/, 'unknown'));
  assert.ok(find(c, [{ ...coin, pull: 5 }], coin, /cash-box/));
  assert.ok(find(c, [{ ...coin, pitchX: 1, pitchY: 1 }], coin, /Fastener/));
  assert.ok(find(c, [{ ...coin, pitchX: 13 }], coin, /flange/));
});

void test('lighting groups compare complete channel ranges and known loads even with missing measurements', async () => {
  const c = await newCabinet(true, starterFightStick());
  const [a, b, d, s] = exampleParts(c, 'addressed');
  const led = required(a),
    strip = required(b),
    driver = required(d),
    supply = required(s);
  const control = required(c.source?.design.parts[0]);
  led.control = control.id;
  const panel = required(c.source?.design.panel);
  const anchor = required(accessoryAnchor(c, { ...led, x: null, up: null }));
  near(anchor.x, (38.5 - panel.width) / 2 + control.x);
  near(anchor.up, control.y);
  near(anchor.inset, -panel.thickness);
  assert.equal(find(c, [led], led, /shell profile/), false);
  assert.ok(find(c, [{ ...led, cable: 50 }], led, /shell profile/));
  assert.ok(find(c, [{ ...led, width: panel.width }], led, /panel edge/));
  assert.equal(accessoryGeometry(c, { ...led, control: 'gone' }), null);
  const parts = [led, strip, driver, supply];
  led.amps = 1.5;
  strip.channel = 1;
  driver.channels = 8;
  supply.capacity = 1;
  assert.ok(find(c, parts, strip, /overlaps/));
  assert.ok(find(c, parts, driver, /channel/));
  assert.ok(find(c, parts, supply, /exceeds capacity/));
  assert.ok(find(c, parts, supply, /loads/, 'unknown'));
  strip.channel = 2;
  strip.channels = 7;
  strip.amps = 0.25;
  supply.capacity = 1.75;
  assert.equal(find(c, parts, strip, /Channel/), false);
  assert.equal(find(c, parts, supply, /exceeds capacity/), false);
  assert.equal(
    find(c, [{ ...led, lighting: 'off' }], led, /load|channel|supply/, 'unknown'),
    false,
  );
  assert.equal(required(c.source?.design.parts[0]).id, control.id);
});

void test('reach, distance, eye rays, screen border, and floor reservations are separate checks', async () => {
  const c = { ...(await newCabinet(true)), equipment: equipmentExample() };
  const player = { ...examplePart(c, 'player'), playerDistance: 50 };
  const blocker = {
    ...examplePart(c, 'stand'),
    up: 4,
    x: 19.25,
    width: 5,
    height: 6,
    projection: 56,
  };
  const bar = { ...examplePart(c, 'bar'), up: 13 };
  const holster = { ...examplePart(c, 'holster'), reach: 5 };
  const parts = [player, blocker, bar, holster];
  assert.ok(find(c, parts, player, /distance/));
  assert.ok(find(c, [player, blocker], player, /sightline.*Guitar/));
  assert.ok(find(c, parts, bar, /border/));
  assert.ok(find(c, parts, holster, /horizontal reach/));
  const pedal = examplePart(c, 'pedal');
  for (const kind of ['approach', 'walkway'] as const) {
    const aid = { ...examplePart(c, kind), up: 11 };
    assert.ok(find(c, [pedal, aid], pedal, new RegExp(aid.label)));
    assert.deepEqual(accessoryCuts({ ...aid, mount: 'bore', diameter: 2 }), []);
  }
  const single = accessoryChecks({ ...c, accessories: exampleParts(c, 'sensorFree') });
  assert.equal(
    single.some((check) => /sensor|tracking border/i.test(check.message)),
    false,
  );
});

void test('concave sides, switch depth and measured outward travel catch obstructions', async () => {
  const c = await newCabinet(true);
  const flipper = { ...examplePart(c, 'flipper'), x: 17, up: 50, width: 0.5, height: 32 };
  assert.ok(find(c, [flipper], flipper, /side edge/));
  const control = examplePart(c, 'flipper');
  const module = newModule('audio');
  module.body = { width: 1, height: 1, depth: 2, tilt: 0, x: 1.5, y: 26, z: 32 };
  const equipped = { ...c, equipment: { ...emptyEquipment(), modules: [module] } };
  assert.ok(find(equipped, [control], control, /inside body.*Audio/));
  const holster = examplePart(c, 'holster');
  const handle = { ...examplePart(c, 'handle'), x: holster.x, up: 35 };
  assert.ok(find(c, [holster, handle], holster, /removal path.*Handle/));
  const opposite = { ...handle, face: 'right' as const };
  assert.equal(find(c, [holster, opposite], holster, /Handle/), false);
});

void test('kick displays check the active frame and installation space independently from the marquee', async () => {
  const c = { ...(await newCabinet(true)), equipment: equipmentExample() };
  const sign = required(c.equipment.marquee);
  const kick = { ...examplePart(c, 'kick'), bezel: 2 };
  const coin = examplePart(c, 'coin');
  assert.ok(find(c, [kick, coin], kick, /bezel/));
  assert.ok(find(c, [kick, coin], kick, /coin door/));
  const graphic = examplePart(c, 'graphic');
  assert.deepEqual(accessoryCuts(graphic), []);
  assert.equal(c.equipment.marquee, sign);
  const speaker = { ...examplePart(c, 'speaker'), face: 'marquee' as const, up: 4 };
  assert.ok(find(c, [speaker], speaker, /Marquee|Printed insert/));
  const grille = examplePart(c, 'grille');
  assert.deepEqual(accessoryCuts(grille), []);
  assert.equal(accessoryCuts(speaker).filter((t) => t.kind === 'bore').length, 1);
});

void test('upgrading a graphics card changes neighboring, ventilation and removal conflicts', async () => {
  const c = await newCabinet(true);
  const gpu = examplePart(c, 'gpu'),
    cooler = { ...examplePart(c, 'cooler'), pull: 1 };
  assert.equal(find(c, [gpu, cooler], gpu, /Cooler/), false);
  assert.ok(find(c, [{ ...gpu, depth: 5 }, cooler], gpu, /inside body.*Cooler/));
  const vent = newVent('intake');
  vent.body = { x: 9, y: 0.5, z: 7, width: 4, height: 2, depth: 0.5, tilt: 0 };
  vent.path = 4;
  const review = { ...emptyReview(), vents: [vent] };
  assert.ok(find({ ...c, review }, [gpu], gpu, /air path/));
  const report = inspectReview({ ...c, review, accessories: [gpu] }, null);
  assert.ok(
    report.findings.some(
      (f) => f.area === 'ventilation' && f.status === 'conflict' && f.pair.includes(gpu.label),
    ),
  );
  const part = newModule('power');
  part.body = { width: 3, height: 3, x: 9, y: 8, z: 7, depth: 1, tilt: 0 };
  const equipment = { ...emptyEquipment(), modules: [part] };
  const move = { ...newRemoval(part.id, 'Supply'), distance: 9, direction: 'rear' as const };
  review.removals.push(move);
  assert.ok(find({ ...c, equipment, review }, [gpu], gpu, /Supply removal/));
});

void test('loaded supports and handles change the transport minimum and detect door sweeps', async () => {
  const c = await newCabinet(true);
  const parts = exampleParts(c, 'transport');
  const handle = required(parts.find((p) => p.kind === 'handle'));
  const foot = { ...examplePart(c, 'foot'), load: 60, rating: 45 };
  const review = emptyReview();
  review.passages.push({ ...newPassage(), width: 40, height: 80, allowance: 0 });
  const doc = { ...c, review };
  const rep = inspectReview({ ...doc, accessories: parts }, null);
  assert.equal(rep.assembled.width, 42.5);
  assert.equal(rep.assembled.height, 76);
  assert.ok(rep.findings.some((f) => f.area === 'transport' && f.status === 'conflict'));
  const partial = inspectReview({ ...doc, accessories: [{ ...handle, width: null }] }, null);
  assert.equal(partial.assembled.width, null);
  assert.ok(partial.findings.some((f) => f.area === 'transport' && f.status === 'unknown'));
  const floor = inspectReview(
    { ...doc, accessories: [examplePart(c, 'walkway'), examplePart(c, 'stand')] },
    null,
  );
  assert.equal(floor.assembled.width, 38.5);
  assert.equal(floor.assembled.height, 72);
  assert.ok(find(doc, parts, handle, /transport envelope/));
  assert.ok(find(doc, parts, handle, /42\.5 × 28 × 76/, 'note'));
  assert.ok(find(doc, [...parts, foot], foot, /rating/));
  assert.ok(find(doc, [...parts, foot], foot, /Loaded height/));
  const door = newDoor();
  door.body = { width: 10, height: 10, depth: 1, x: 8, y: 1, z: 20, tilt: 0 };
  door.swing = 90;
  review.doors.push(door);
  const latch = { ...examplePart(c, 'latch'), x: 7, inset: 0, depth: 0, projection: 3 };
  assert.ok(find(doc, [latch], latch, /sweep/));
});

void test('user ports and cups preserve surface mounting, report plug space and proximity', async () => {
  const c = await newCabinet(true);
  const port = { ...examplePart(c, 'usb'), mount: 'surface' as const };
  const cup = examplePart(c, 'cup');
  assert.deepEqual(accessoryCuts(port), []);
  assert.ok(find(c, [port, cup], cup, /Nearest electronics.*USB/, 'note'));
  const aisle = { ...examplePart(c, 'walkway'), up: 4, height: 6 };
  assert.ok(find(c, [port, aisle], port, /removal path.*Walkway/));
  assert.ok(find(c, [cup], cup, /cup proximity/, 'unknown'));
});
