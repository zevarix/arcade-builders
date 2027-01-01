import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cabinetCodec,
  newCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { newAccessory } from '../../.build/editor/editor/accessory-model.mjs';
import { lockingCasters } from '../../.build/editor/editor/caster-set.mjs';
import { equipmentExample } from '../../.build/editor/editor/equipment-model.mjs';
import { exampleMotion } from '../../.build/editor/editor/motion-model.mjs';
import { reviewExample, newContact } from '../../.build/editor/editor/review-model.mjs';
import { blankGroups } from '../../.build/editor/editor/sheet-build.mjs';
import { cabinetPlan, stockSchedule } from '../../.build/editor/editor/sheet-plan.mjs';
import { examplePlayers } from '../../.build/editor/editor/station-model.mjs';
import { required } from '../tooling-helpers.mts';

const groups = (c: Cabinet) => blankGroups(c, stockSchedule(c));
void test('profile blanks use exact widths and thicknesses, independent of displayed units', async () => {
  const c = await newCabinet(true);
  const { batches, held } = groups(c);
  assert.equal(held.length, 0);
  assert.deepEqual(
    batches.map((b) => b.pieces.length),
    [2, 8],
  );
  const pair = required(batches[0]);
  assert.equal(pair.run, 144);
  assert.equal(pair.area, 4032);
  assert.match(
    await cabinetPlan(c, 'mm'),
    /Side · 711\.2 mm × 19\.05 mm.*3657\.6 mm.*2601285\.12 mm²/,
  );
  const changed = { ...c, shell: { ...c.shell, right: 0.75000000001 } };
  assert.deepEqual(
    groups(changed).batches.map((b) => b.pieces.length),
    [1, 1, 8],
  );
  const blank = groups(await newCabinet(false));
  assert.equal(blank.batches.length, 10);
  assert.ok(blank.batches.every((b) => b.run === null && b.area === null));
  const missing = groups({ ...c, shell: { ...c.shell, run: null } });
  const strips = required(missing.batches.find((b) => b.first.key === 'base'));
  assert.equal(strips.first.width, 37);
  assert.equal(strips.run, null);
  assert.equal(strips.area, null);
});

void test('step returns add real span while fitted faces stay out of group totals', async () => {
  const c = await newCabinet(true);
  const model: Cabinet = {
    ...c,
    schemaVersion: 7,
    shell: {
      ...c.shell,
      base: 23.75,
      returns: [
        { y: 23.75, z: 28 },
        { y: 28, z: 28 },
      ],
    },
    players: examplePlayers(c, 2),
    equipment: equipmentExample(),
  };
  const { batches, held } = groups(model);
  assert.deepEqual(
    held.map((p) => p.key),
    ['deck', 'display', 'marquee'],
  );
  const strip = required(batches[1]);
  assert.deepEqual(
    strip.pieces.map((p) => p.key),
    ['base', 'front', 'front', 'front', 'underside', 'top', 'back'],
  );
  assert.deepEqual(
    strip.pieces.slice(0, 4).map((p) => p.span),
    [23.75, 28, 4.25, 6.5],
  );
  const run = 23.75 + 28 + 4.25 + 6.5 + Math.hypot(6, 2) + 18 + 72;
  assert.equal(strip.run, run);
  assert.equal(strip.area, 37 * run);
  const html = await cabinetPlan(model, 'in');
  assert.match(html, /Front return 1 4\.25 in/);
  assert.match(html, /Held faces/);
  assert.match(html, /2 stations · integrated/);
});

void test('the assembly record distinguishes actual cut requests, support evidence and service clearances', async () => {
  const c = await newCabinet(true);
  const door = newAccessory('coin');
  door.mount = 'opening';
  door.openingWidth = 10;
  door.swing = 95;
  door.lockSpace = 2;
  door.label = '<img src=x> & coin';
  const jack = newAccessory('usb');
  jack.mount = 'bore';
  jack.diameter = 1;
  const review = reviewExample();
  const { next, added } = lockingCasters({
    ...c,
    review,
    accessories: [door, jack, newAccessory('replica')],
  });
  const first = required(added[0]);
  first.projection = 4;
  first.inset = 0.75;
  first.lockSpace = 2;
  required(added[1]).brake = 'none';
  delete required(added[2]).brake;
  const before = await cabinetCodec.serialize(next);
  const html = await cabinetPlan(next, 'mm');
  const sequence = required(
    html.split('<caption>Assembly checks</caption>')[1]?.split('</table>')[0],
  );
  assert.match(sequence, /&lt;img src=x&gt; &amp; coin/);
  assert.doesNotMatch(sequence, /<img|Decorative coin face/);
  assert.match(sequence, /Opening 254 mm × Unknown/);
  assert.match(
    sequence,
    /Clear player approaches before opening\. Sweep 95° · lock access 50\.8 mm/,
  );
  assert.match(sequence, /Bore Ø 25\.4 mm/);
  assert.match(
    sequence,
    /Loaded lift 82\.55 mm\. Brake · Wheel and swivel lock.*Brake access 50\.8 mm/,
  );
  assert.match(sequence, /Loaded lift Unknown\. Brake · No lock/);
  assert.match(sequence, /Loaded lift Unknown\. Brake · Unknown/);
  assert.equal(sequence.match(/Wheel and swivel lock/g)?.length, 2);
  assert.match(sequence, /Rear service door · rear.*left hinge · sweep 95°.*Tool room 101\.6 mm/);
  assert.match(
    sequence,
    /Display removal.*front removal over 304\.8 mm\. Connector plan · Unknown/,
  );
  assert.equal(await cabinetCodec.serialize(next), before);
});

void test('moving a door or jack off a panel retains dimensions but drops layout requests', async () => {
  const c = await newCabinet(true);
  const door = newAccessory('coin'),
    jack = newAccessory('usb');
  door.mount = 'opening';
  door.openingWidth = 10;
  door.openingHeight = 13;
  jack.mount = 'bore';
  jack.diameter = 1;
  const model: Cabinet = { ...c, schemaVersion: 6, accessories: [door, jack] };
  for (const location of ['inside', 'floor', 'front'] as const) {
    door.face = jack.face = location;
    const html = await cabinetPlan(model, 'in');
    const checks = required(
      html.split('<caption>Assembly checks</caption>')[1]?.split('</table>')[0],
    );
    if (location === 'front') {
      assert.match(checks, /Opening 10 in × 13 in/);
      assert.match(checks, /Bore Ø 1 in/);
    } else assert.doesNotMatch(checks, /Opening |Bore Ø|Check template/);
  }
});

void test('Review contacts retain their source and sliding doors use travel, not a stored opening angle', async () => {
  const c = await newCabinet(true);
  const review = reviewExample();
  review.contacts = [newContact('caster')];
  const d = required(review.doors[0]);
  d.opening = 'sliding';
  d.pull = 14;
  d.support = 'Rail & stop';
  const motion = exampleMotion(c, 'lift');
  motion.slack = 11;
  const plan = await cabinetPlan({ ...c, review, motion, schemaVersion: 7 }, 'in');
  const sequence = required(
    plan.split('<caption>Assembly checks</caption>')[1]?.split('</table>')[0],
  );
  assert.match(sequence, /Review · Caster.*height Unknown\. Lock unconfirmed/);
  assert.match(sequence, /sliding · travel 14 in.*Support · Rail &amp; stop/);
  assert.doesNotMatch(sequence, /95°/);
  assert.match(sequence, /cable slack 11 in through full travel/);
});
