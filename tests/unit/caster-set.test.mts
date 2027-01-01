import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  cabinetCodec,
  newCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  newContact,
  emptyReview,
  reviewExample,
  reviewRevision,
} from '../../.build/editor/editor/review-model.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { examplePart, exampleParts } from '../../.build/editor/editor/accessory-catalog.mjs';
import {
  accessoryChecks,
  accessoryCutIssues,
} from '../../.build/editor/editor/accessory-checks.mjs';
import {
  validateAccessories,
  type Accessory,
} from '../../.build/editor/editor/accessory-model.mjs';
import { partsContent } from '../../.build/editor/editor/accessory-plan.mjs';
import {
  accessoryGeometry,
  floorLevel,
  casterSweep,
  coverFit,
} from '../../.build/editor/editor/accessory-geometry.mjs';
import { setupEnvelope } from '../../.build/editor/editor/form-geometry.mjs';
import { baseHeight } from '../../.build/editor/editor/sheet-views.mjs';
import { followSupports } from '../../.build/editor/editor/support-follow.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import {
  lockingCasters,
  matchingCasters,
  copyCaster,
} from '../../.build/editor/editor/caster-set.mjs';
import { required } from '../tooling-helpers.mts';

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

void test('swivel sweep follows signed pivot offsets, preserves corner identity and survives JSON and matching', async () => {
  const { next, added } = lockingCasters(await newCabinet(true));
  const p = required(added[0]),
    dest = required(added[1]);
  Object.assign(p, {
    width: 2,
    height: 3,
    depth: 0,
    projection: 4,
    pivotX: -0.25,
    pivotY: 0.125,
    wheelDiameter: 3,
    wheelWidth: 1,
    trail: 0.5,
    pedalTip: 3,
    pedalWidth: 0.75,
    lockSpace: 0.6,
  });
  const sweep = casterSweep(p);
  assert.equal(sweep.wheel, Math.hypot(2, 0.5));
  assert.equal(sweep.pedal, Math.hypot(3, 0.375));
  assert.equal(sweep.access, Math.hypot(3, 0.375) + 0.6);
  assert.equal(casterSweep({ ...p, brake: 'none' }).access, null);
  assert.equal(casterSweep({ ...p, brake: 'none' }).pedal, null);
  assert.equal(casterSweep({ ...p, trail: 0 }).wheel, Math.hypot(1.5, 0.5));
  assert.equal(casterSweep({ ...p, trail: null }).wheel, null);
  assert.equal(casterSweep({ ...p, wheelWidth: null }).pedal, sweep.pedal);
  const copy = copyCaster(p, dest);
  assert.equal(copy.pivotX, -0.25);
  assert.equal(copy.trail, p.trail);
  assert.equal(copy.x, dest.x);
  assert.equal(copyCaster(dest, p).trail, undefined);
  const saved = await cabinetCodec.serialize(next);
  assert.equal(await cabinetCodec.serialize(await cabinetCodec.parse(saved)), saved);
  for (const bad of [
    { pivotX: 1e4 },
    { trail: -1 },
    { wheelDiameter: 0 },
    { wheelWidth: '1' },
    { pedalTip: Infinity },
    { pedalWidth: NaN },
    { seatMin: 0 },
  ]) {
    assert.throws(() => validateAccessories([{ ...p, ...bad }]));
  }
  assert.throws(() => validateAccessories([{ ...dest, kind: 'foot', pivotY: 0 }]));
  const plan = partsContent(next, 'mm');
  assert.match(plan, /-6.35 mm/);
  assert.match(plan, /Wheel sweep/);
  assert.match(plan, /76.2 mm/);
});

void test('pedal and wheel sweeps distinguish obstructions from open corners of a bounding square', async () => {
  const c = await newCabinet(true);
  const p = {
    ...examplePart(c, 'caster'),
    x: 8,
    up: 8,
    projection: 4,
    width: 1,
    height: 1,
    brake: 'total' as const,
    pivotX: 0.5,
    pivotY: 0,
    trail: 1,
    wheelDiameter: 2,
    wheelWidth: 1,
    pedalTip: 3,
    pedalWidth: 0.5,
    lockSpace: 1,
    clearance: 0,
  };
  const obstacle = {
    ...examplePart(c, 'handle'),
    label: 'Clip',
    face: 'base' as const,
    projection: 1,
    width: 0.25,
    height: 0.25,
    up: 8,
    clearance: 0,
  };
  const checks = (x: number, y = 8, caster: Accessory = p) =>
    accessoryChecks({ ...c, accessories: [caster, { ...obstacle, x, up: y }] })
      .filter((q) => q.id === p.id && q.level === 'conflict')
      .map((q) => q.message)
      .join(' ');
  assert.match(checks(10.5), /Wheel sweep.*Clip/);
  assert.match(checks(11.25), /Pedal sweep.*Clip/);
  assert.match(checks(12), /Brake access.*Clip/);
  assert.doesNotMatch(checks(12, 8, { ...p, brake: 'none' }), /Pedal sweep|Brake access/);
  assert.doesNotMatch(checks(12, 11.5), /sweep|Brake access/);
  const other = { ...p, id: 'other', label: 'Other caster', x: 12 };
  assert.ok(
    accessoryChecks({ ...c, accessories: [p, other] }).some(
      (q) => q.id === p.id && q.message.includes('Other caster') && q.message.includes('sweep'),
    ),
  );
  for (const patch of [{ pivotY: null }, { trail: null }]) {
    const findings = accessoryChecks({ ...c, accessories: [{ ...p, ...patch }] });
    assert.ok(findings.some((q) => q.level === 'unknown' && q.message.includes('wheel')));
  }
});

void test('caster sweeps include measured Review contacts projecting below the base', async () => {
  const c = await newCabinet(true);
  const wheel = {
    ...examplePart(c, 'caster'),
    x: 3,
    up: 3,
    projection: 4,
    pivotX: 0,
    pivotY: 0,
    trail: 1,
    wheelDiameter: 3,
    wheelWidth: 1,
  };
  const check = (x: number, height: number | null) => {
    const pad = {
      ...newContact('pad'),
      label: 'Review pad',
      x,
      y: 3,
      width: 0.5,
      depth: 1,
      height,
    };
    return accessoryChecks({
      ...c,
      review: { ...emptyReview(), contacts: [pad] },
      accessories: [wheel],
    })
      .map((q) => q.message)
      .join(' ');
  };
  assert.match(check(5.25, 4), /Wheel sweep.*Review pad/);
  assert.doesNotMatch(check(6, 4), /Wheel sweep/);
  assert.doesNotMatch(check(5.25, 0), /Wheel sweep/);
  assert.doesNotMatch(check(5.25, null), /Wheel sweep/);
  assert.match(check(5.25, null), /review dimensions/);
});

void test('panel cuts retain material between fasteners, flange edges and other cuts', async () => {
  const c = await newCabinet(true);
  const door = { ...examplePart(c, 'coin'), fastener: 0.25, pitchX: 10.25, pitchY: null };
  const check = (change: Partial<Accessory>) =>
    accessoryCutIssues({ ...door, ...change }).join(' ');
  assert.match(check({}), /another cut/);
  assert.match(check({ mount: 'bore', diameter: 10 }), /another cut/);
  assert.match(check({ mount: 'surface', pitchX: 0.25 }), /another cut/);
  assert.match(check({ pitchX: 11.75 }), /flange/);
  assert.match(check({ pitchX: null, pitchY: 14.75 }), /flange/);
  assert.equal(check({ pitchX: 10.251 }), '');
  // Round hole rims can clear an opening corner even when their square bounds overlap it.
  assert.equal(check({ pitchX: 10.2, pitchY: 13.2 }), '');
  const cover = { ...examplePart(c, 'panel'), fastener: 0.25, pitchX: 17 };
  assert.deepEqual(accessoryCutIssues(cover), []);
  for (const missing of [{ width: null }, { height: null }]) {
    const issues = accessoryCutIssues({ ...cover, ...missing }).join(' ');
    assert.match(issues, /web/);
    assert.match(issues, /overlap/);
  }
});

void test('centered access cover overlap, fastener webs and extraction depth keep missing dimensions explicit', async () => {
  const c = await newCabinet(true);
  const cover = {
    ...examplePart(c, 'panel'),
    seatMin: 0.75,
    webMin: 0.25,
    fastener: 0.25,
    pitchX: 17,
    pitchY: 0,
    inset: 0.5,
    retention: 'two screws',
  };
  const fit = coverFit(cover);
  assert.equal(fit.horizontal, 1);
  assert.equal(fit.vertical, 1);
  assert.equal(fit.web, 0.375);
  assert.equal(fit.travel, 1.25);
  assert.deepEqual(accessoryCutIssues(cover), []);
  assert.match(
    accessoryCutIssues({ ...cover, seatMin: 1.01, openingHeight: null }).join(' '),
    /overlap/,
  );
  assert.match(accessoryCutIssues({ ...cover, webMin: 0.4 }).join(' '), /web/);
  assert.match(accessoryCutIssues({ ...cover, openingWidth: null }).join(' '), /opening/);
  assert.match(accessoryCutIssues({ ...cover, pitchX: 16 }).join(' '), /overlap another cut/);
  const check = (patch: Partial<typeof cover>) =>
    accessoryChecks({ ...c, accessories: [{ ...cover, ...patch }] })
      .map((q) => q.message)
      .join(' ');
  assert.match(check({ seatMin: 1.01 }), /overlap/);
  assert.match(check({ webMin: 0.4 }), /web/);
  assert.match(check({ pull: 1 }), /withdrawal/);
  assert.doesNotMatch(check({ pull: 1.25 }), /withdrawal/);
  assert.match(check({ removal: 'in' }), /inward/);
  assert.equal(coverFit({ ...cover, openingWidth: null }).horizontal, null);
  assert.equal(coverFit({ ...cover, openingWidth: null }).web, null);
  assert.equal(coverFit({ ...cover, mount: 'free' }).vertical, null);
  const block = {
    ...examplePart(c, 'handle'),
    label: 'Rear handle',
    face: cover.face,
    x: cover.x,
    up: cover.up,
    depth: 0,
    projection: 1,
  };
  // Deepen the cover side to show the handle entering its extraction path.
  const plan = { ...c, schemaVersion: 6 as const, accessories: [cover, block] };
  assert.ok(
    accessoryChecks(plan).some(
      (q) =>
        q.id === cover.id &&
        q.message.includes('removal path') &&
        q.message.includes('Rear handle'),
    ),
  );
  const json = await cabinetCodec.serialize(plan);
  assert.equal(await cabinetCodec.serialize(await cabinetCodec.parse(json)), json);
  assert.match(partsContent(plan, 'in'), /0.375 in/);
  assert.throws(() => validateAccessories([{ ...cover, seatMin: -1 }]));
});

void test('caster replacement keeps construction stock and the cabinet file version', async () => {
  const c = await newCabinet(true);
  const construction = { stock: { base: 0.75 }, operations: [] };
  const { next } = lockingCasters({ ...c, schemaVersion: 8, construction });
  assert.equal(next.schemaVersion, 8);
  const reopened = await cabinetCodec.parse(await cabinetCodec.serialize(next));
  assert.deepEqual(reopened.construction, construction);
});
