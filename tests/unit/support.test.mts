import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newCabinet,
  cabinetCodec,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  newContact,
  reviewExample,
  reviewRevision,
  validateReview,
} from '../../.build/editor/editor/review-model.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { examplePart, exampleParts } from '../../.build/editor/editor/accessory-catalog.mjs';
import { validateAccessories } from '../../.build/editor/editor/accessory-model.mjs';
import { followSupports, anchor } from '../../.build/editor/editor/support-follow.mjs';
import { required } from '../tooling-helpers.mts';

async function worked(): Promise<Cabinet> {
  const c = await newCabinet(true);
  return {
    ...c,
    schemaVersion: 6,
    review: reviewExample(),
    accessories: exampleParts(c, 'transport'),
  };
}
const resize = (c: Cabinet, base: number | null, width = c.shell.width) =>
  followSupports(c, { ...c.shell, base, width });
const feet = (c: Cabinet) => required(c.review).contacts;
const casters = (c: Cabinet) => required(c.accessories).filter((p) => p.kind === 'caster');

void test('resize rejects out-of-range centers before committing either support type', async () => {
  const c = await worked();
  const front = required(feet(c)[2]);
  front.y = 40;
  assert.throws(() => resize(c, 990), /support center/);
  assert.equal(front.y, 40);
  assert.equal(feet(resize(c, 988))[2]?.y, 1000);
  front.y = -990;
  assert.throws(() => resize(c, 17), /support center/);
  assert.equal(feet(resize(c, 18))[2]?.y, -1000);
  const right = required(casters(c)[1]);
  right.x = 50;
  assert.throws(() => resize(c, 28, 990), /support center/);
  assert.equal(right.x, 50);
});

void test('front supports follow the dragged base. Fixed supports, custom insets and the old revision survive', async () => {
  const old = await worked();
  const manual = { ...newContact('foot'), x: 19, y: 25.5 };
  feet(old).push(manual);
  required(feet(old)[2]).y = 24.125;
  const backRight = required(feet(old)[1]);
  backRight.follow = anchor('fixed');
  const frontRight = required(casters(old)[3]);
  frontRight.up = 24;
  const original = await reviewRevision(old);
  required(old.review).evidence.push({
    id: 'support-check',
    category: 'support',
    summary: 'Feet measured',
    source: 'Tape',
    revision: original,
  });
  const changed = resize(old, 18.8157, 33);
  assert.deepEqual(
    feet(changed).map((p) => [p.x, p.y]),
    [
      [2.5, 2.5],
      [36, 2.5],
      [2.5, 18.8157 - 3.875],
      [30.5, 18.8157 - 2.5],
      [19, 25.5],
    ],
  );
  assert.deepEqual(
    casters(changed).map((p) => [p.x, p.up]),
    [
      [3, 3],
      [30, 3],
      [3, 18.8157 - 3],
      [30, 18.8157 - 4],
    ],
  );
  assert.equal(required(feet(old)[3]).y, 25.5);
  assert.equal(frontRight.up, 24);
  assert.equal(inspectReview(old, null, original).evidence[0]?.current, true);
  assert.equal(
    inspectReview(changed, null, await reviewRevision(changed)).evidence[0]?.current,
    false,
  );
  const reopen = await cabinetCodec.parse(await cabinetCodec.serialize(changed));
  assert.deepEqual(reopen, changed);
  assert.deepEqual(feet(resize(reopen, 28, 38.5)), feet(old));
  assert.deepEqual(casters(resize(reopen, 28, 38.5)), casters(old));
});

void test('legacy worked examples remain byte-stable until resize and leave custom centers alone', async () => {
  const legacy = await worked();
  for (const p of [...feet(legacy), ...casters(legacy)]) delete p.follow;
  required(feet(legacy)[2]).y = 21;
  const raw = await cabinetCodec.serialize(legacy);
  assert.ok(!raw.includes('"follow"'));
  const loaded = await cabinetCodec.parse(raw);
  assert.equal(await cabinetCodec.serialize(loaded), raw);
  assert.deepEqual(resize(loaded, 28), legacy);
  const moved = resize(loaded, 18.8157);
  assert.equal(feet(moved)[2]?.y, 21);
  assert.equal(feet(moved)[3]?.y, 18.8157 - 2.5);
  assert.equal(casters(moved)[2]?.up, 18.8157 - 3);
  const single = { ...examplePart(legacy, 'caster'), label: 'Front left caster', up: 25 };
  assert.deepEqual(casters(resize({ ...legacy, accessories: [single] }, 16)), [single]);
});

void test('unknown shell dimensions suspend dependent positions and restore known insets on reopening', async () => {
  const c = await worked();
  required(feet(c)[3]).y = 24;
  const blank = resize(c, null, null);
  assert.equal(feet(blank)[3]?.x, null);
  assert.equal(feet(blank)[3]?.y, null);
  assert.equal(casters(blank)[3]?.up, null);
  const restored = resize(await cabinetCodec.parse(await cabinetCodec.serialize(blank)), 23, 33);
  assert.equal(feet(restored)[3]?.x, 30.5);
  assert.equal(feet(restored)[3]?.y, 19);
  assert.equal(casters(restored)[3]?.up, 20);
  assert.equal(reviewExample(restored.shell).contacts[3]?.y, 20.5);
  const short = resize(c, 3);
  assert.equal(feet(short)[3]?.y, -1, 'an impossible inset must remain visible to conflict checks');
  const contact = required(feet(c)[0]);
  assert.throws(() =>
    validateReview({
      ...c.review,
      contacts: [{ ...contact, follow: { ...anchor('fixed'), corner: 'guess' } }],
    }),
  );
  assert.throws(() =>
    validateReview({
      ...c.review,
      contacts: [{ ...contact, follow: { ...anchor('frontLeft'), pendingY: Infinity } }],
    }),
  );
  assert.throws(() =>
    validateAccessories([{ ...examplePart(c, 'handle'), follow: anchor('fixed') }]),
  );
});
