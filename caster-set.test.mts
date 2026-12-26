import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from './.build/editor/model.mjs';
import { cabinetCodec, newCabinet, type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import {
  newContact,
  emptyReview,
  reviewExample,
  reviewRevision,
} from './.build/editor/editor/review-model.mjs';
import { inspectReview } from './.build/editor/editor/review-checks.mjs';
import { examplePart, exampleParts } from './.build/editor/editor/accessory-catalog.mjs';
import { accessoryChecks } from './.build/editor/editor/accessory-checks.mjs';
import { validateAccessories } from './.build/editor/editor/accessory-model.mjs';
import { partsContent } from './.build/editor/editor/accessory-plan.mjs';
import { accessoryGeometry, floorLevel } from './.build/editor/editor/accessory-geometry.mjs';
import { setupEnvelope } from './.build/editor/editor/form-geometry.mjs';
import { baseHeight } from './.build/editor/editor/sheet-views.mjs';
import { followSupports } from './.build/editor/editor/support-follow.mjs';
import { emptyArtwork } from './.build/editor/editor/art-model.mjs';
import { costItems } from './.build/editor/editor/cost-items.mjs';
import { lockingCasters, matchingCasters, copyCaster } from './.build/editor/editor/caster-set.mjs';
import { required } from './tests/tooling-helpers.mts';

void test('replacing supports preserves unrelated hardware, old revisions and four independent Budget rows', async () => {
  const c = await newCabinet(true);
  const review = reviewExample(),
    pad = newContact('pad');
  review.contacts.push(pad);
  const parts = exampleParts(c, 'transport');
  const legacy: Cabinet = {
    ...c,
    schemaVersion: 6,
    review,
    accessories: [...parts, examplePart(c, 'foot')],
  };
  const original = await cabinetCodec.serialize(legacy);
  assert.equal(await cabinetCodec.serialize(await cabinetCodec.parse(original)), original);
  assert.match(partsContent(legacy, 'in'), /Unknown/);
  const { replaced, added, next } = lockingCasters(legacy);
  assert.equal(replaced.length, 9);
  assert.equal(await cabinetCodec.serialize(legacy), original);
  assert.notEqual(await reviewRevision(next), await reviewRevision(legacy));
  assert.deepEqual(next.review?.contacts, [pad]);
  assert.deepEqual(next.accessories?.slice(0, 2), parts.slice(0, 2));
  assert.equal(next.accessories?.length, 6);
  assert.equal(added.length, 4);
  assert.ok(
    added.every(
      (p) =>
        p.brake === 'total' && p.projection === null && p.fastener === null && p.rating === null,
    ),
  );
  const rows = costItems(
    { version: 1, design: defaultDesign(), cabinet: next, artwork: emptyArtwork() },
    'cabinet',
  );
  for (const caster of added) {
    const row = required(rows.find((r) => r.id === 'accessory:' + caster.id));
    assert.equal(row.category, 'hardware');
    assert.equal(row.quantity, 1);
  }
  const checks = accessoryChecks(next);
  assert.ok(checks.some((q) => q.level === 'unknown' && q.message.includes('load evidence')));
  assert.equal(baseHeight(next), null);
  assert.equal(inspectReview(next, null).assembled.height, null);
  assert.equal(matchingCasters(legacy, required(parts[0])).length, 0);
  const blank = lockingCasters(await newCabinet(false)).next;
  const restored = followSupports(
    await cabinetCodec.parse(await cabinetCodec.serialize(blank)),
    c.shell,
  );
  assert.equal(restored.accessories?.[3]?.up, 25);
});

void test('caster copy keeps evidence separate, loaded lift affects play and transport, clearances stay above floor', async () => {
  const doc = { ...(await newCabinet(true)), review: emptyReview() };
  const { next, added } = lockingCasters(doc);
  const first = required(added[0]);
  const target = required(added[3]);
  target.loadNote = 'Other';
  target.load = 10;
  Object.assign(first, {
    width: 3,
    height: 4,
    depth: 0.5,
    projection: 4,
    inset: 0.25,
    clearance: 0.5,
    lockSpace: 1,
    brake: 'wheel',
    load: 9,
    loadNote: '<source>',
  });
  assert.equal(matchingCasters(next, first).length, 3);
  const c = { ...next, accessories: added.map((p) => (p === first ? p : copyCaster(first, p))) };
  assert.equal(c.accessories[3]?.load, 10);
  assert.equal(c.accessories[3]?.loadNote, 'Other');
  assert.equal(floorLevel(c).lift, 3.75);
  assert.equal(baseHeight(c), 3.75);
  const playing = required(setupEnvelope(c).playing);
  assert.equal(playing.max.z - playing.min.z, 75.75);
  assert.equal(inspectReview(c, null).assembled.height, 75.75);
  const space = required(accessoryGeometry(c, first)?.spaces.find((s) => s.role === 'lock'));
  assert.equal(Math.min(...space.points.map((p) => p.z)), -3.75);
  assert.equal(Math.min(...space.points.map((p) => p.x)), 0);
  const resized = followSupports(c, { ...c.shell, width: 30, base: 18.8157 });
  assert.equal(resized.accessories?.[3]?.x, 27);
  assert.equal(resized.accessories?.[3]?.up, 18.8157 - 3);
  const reopened = await cabinetCodec.parse(await cabinetCodec.serialize(resized));
  assert.deepEqual(reopened, resized);
  assert.match(partsContent(reopened, 'mm'), /Wheel brake/);
  assert.match(partsContent(reopened, 'mm'), /&lt;source&gt;/);
  for (const brake of ['none', 'wheel', 'total', 'unknown'])
    assert.equal(validateAccessories([{ ...first, brake }])[0]?.brake, brake);
  assert.throws(() => validateAccessories([{ ...first, brake: 'certified' }]));
  assert.throws(() => validateAccessories([{ ...first, loadNote: '\n' }]));
  assert.throws(() => validateAccessories([{ ...examplePart(c, 'handle'), brake: 'wheel' }]));
});

void test('No lock deactivates brake access but retains the measurement for a later brake', async () => {
  const { next, added } = lockingCasters(await newCabinet(true));
  const caster = required(added[0]);
  Object.assign(caster, {
    width: 2,
    height: 2,
    depth: 0,
    projection: 4,
    clearance: 0.25,
    lockSpace: 2,
  });
  const handle = examplePart(next, 'handle');
  Object.assign(handle, {
    face: 'base',
    x: 5.5,
    up: 3,
    width: 1,
    height: 1,
    depth: 0,
    projection: 2,
    clearance: 0,
  });
  const c = { ...next, accessories: [...added, handle] };
  const blocked = () =>
    accessoryChecks(c).some(
      (q) => q.id === caster.id && q.level === 'conflict' && q.message.includes('lock access'),
    );
  assert.ok(blocked());
  caster.brake = 'none';
  assert.equal(blocked(), false);
  assert.deepEqual(
    accessoryGeometry(c, caster)?.spaces.map((s) => s.role),
    ['clearance'],
  );
  const plan = partsContent(c, 'in');
  assert.ok(plan.includes('0.25 in / Not applicable'));
  assert.doesNotMatch(plan, /Lock 2 in/);
  caster.brake = 'wheel';
  assert.ok(blocked());
  assert.ok(partsContent(c, 'in').includes('0.25 in / 2 in'));
});

void test('reopening a legacy caster preserves internal body clearance without extending below the floor', async () => {
  const c = await newCabinet(true);
  const caster = { ...examplePart(c, 'caster'), x: 4, up: 4, clearance: 1 };
  const board = {
    ...examplePart(c, 'board'),
    face: 'inside' as const,
    x: 4,
    up: 1.25,
    inset: 3.75,
    width: 1,
    height: 0.5,
    depth: 1,
    projection: 0,
    clearance: 0,
    label: 'Board',
  };
  const saved = await cabinetCodec.serialize({
    ...c,
    schemaVersion: 6,
    accessories: [caster, board],
  });
  const opened = await cabinetCodec.parse(saved);
  const part = required(opened.accessories?.[0]);
  for (const brake of ['unknown', 'wheel', 'total', 'none'] as const) {
    const accessories = required(opened.accessories).map((a) =>
      a.id === part.id ? { ...a, brake } : a,
    );
    const edited = await cabinetCodec.parse(
      await cabinetCodec.serialize({ ...opened, accessories }),
    );
    assert.ok(
      accessoryChecks(edited).some(
        (q) =>
          q.id === part.id &&
          q.level === 'conflict' &&
          q.message.includes('clearance against Board'),
      ),
      brake,
    );
  }
  const space = required(
    accessoryGeometry(opened, part)?.spaces.find((s) => s.role === 'clearance'),
  );
  assert.equal(Math.max(...space.points.map((p) => p.z)), 1.5);
  assert.equal(Math.min(...space.points.map((p) => p.z)), -4);
  assert.ok(
    accessoryChecks(opened).some(
      (q) =>
        q.id === part.id && q.level === 'conflict' && q.message.includes('clearance against Board'),
    ),
  );
});
