import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop, workshopDigest } from '../../.build/editor/editor/ready-record.mjs';
import {
  fabricationPlan,
  newFabrication,
} from '../../.build/editor/editor/ready-fabrication-model.mjs';
import {
  comparePrototype,
  prototypeCases,
  type Prototype,
} from '../../.build/editor/editor/ready-prototype-model.mjs';

const mockup = (start: Prototype): Prototype => ({
  ...start,
  depth: 11,
  wall: 0.5,
  base: 0.25,
  joint: 'Sides through',
  floor: 'Inset',
});

void test('Only six detachable sticks across 51 cabinets have trial cases and all retain their own revision', async () => {
  assert.equal(legends.length, 51);
  const seen: string[] = [];
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const w = newWorkshop(c, 'b'.repeat(64));
    const cases = prototypeCases(c, w);
    const dock = c.mount?.source;
    if (dock?.kind !== 'arcade-builders-dock') {
      assert.deepEqual(cases, []);
      continue;
    }
    seen.push(legend.id);
    assert.equal(cases.length, 2);
    assert.equal(new Set(cases.map((s) => s.slot)).size, 2);
    for (const [i, item] of cases.entries()) {
      assert.equal(item.id, 'C' + (i + 1));
      assert.equal(item.slot, dock.slots[i]?.id);
      assert.equal(item.digest, dock.slots[i]?.digest);
      const { current, alternate, areaChange } = comparePrototype(item, mockup(item.current));
      assert.equal(current?.blanks, null);
      assert.equal(areaChange, null);
      assert.deepEqual(alternate?.inside, [17, 10, 2.75]);
      assert.equal(alternate?.area, 338);
      assert.equal(alternate?.overhang, 1);
      assert.equal(alternate?.front, 1, 'A shorter body cannot shorten the panel');
      assert.match(required(alternate).holds.join(' '), /edge support/);
    }
    assert.equal(w.fabrication, undefined);
  }
  assert.deepEqual(seen.sort(), ['dock', 'dock-32', 'dock-43']);
});

async function fixture() {
  const c = structuredClone(await buildLegend(required(legends.find((l) => l.id === 'dock-32'))));
  const dock = c.mount?.source;
  assert.ok(dock?.kind === 'arcade-builders-dock');
  const a = required(dock.slots[0]);
  required(dock.slots[1]).digest = a.digest;
  const w = newWorkshop(c, 'b'.repeat(64));
  const f = newFabrication(c);
  w.fabrication = f;
  const first = required(f.cases[0]);
  first.joint = 'Sides through';
  first.floor = 'Inset';
  first.walls.thickness = 0.5;
  first.base.thickness = 0.25;
  first.marks[0] = 'Prepared';
  w.checks[0] = true;
  const item = () => required(prototypeCases(c, w)[0]);
  return { c, w, f, dock, item };
}

void test('Alternative joints, floor and feet predict the stock delta without sharing geometry, purchase lines or checks', async () => {
  const { c, w, f, item } = await fixture();
  const cabinet = JSON.stringify(c);
  const workshop = JSON.stringify(w);
  const revision = await workshopDigest(w);
  const plan = fabricationPlan(c, w, 'in');
  const a = item();
  const b = required(prototypeCases(c, w)[1]);
  assert.equal(b.digest, a.digest);
  assert.equal(b.current.wall, null);
  assert.equal(comparePrototype(b).current?.blanks, null);
  const { current, alternate, areaChange } = comparePrototype(a, {
    ...a.current,
    floor: 'Under walls',
    joint: 'Ends through',
    mount: 'Raised feet',
    feet: 0.5,
  });
  assert.equal(current?.area, 361);
  const metric = comparePrototype(a, { ...a.current, depth: 304.8 / 25.4 });
  assert.equal(metric.areaChange, 0);
  assert.equal(metric.alternate?.overhang, 0);
  assert.equal(current?.blanks?.length, plan.rows.find((r) => r.id === 'C1-L')?.width);
  assert.equal(current?.blanks?.floorDepth, plan.rows.find((r) => r.id === 'C1-B')?.span);
  assert.deepEqual(alternate?.blanks, {
    length: 11,
    width: 18,
    height: 2.75,
    floorWidth: 18,
    floorDepth: 12,
  });
  assert.deepEqual(alternate?.inside, current?.inside);
  assert.equal(areaChange, 14.5);
  assert.equal(alternate?.surface, 4.25);
  assert.equal(alternate?.front, null);
  assert.equal(alternate?.top, null);
  assert.equal(
    comparePrototype(a, { ...a.current, mount: 'Raised feet' }).alternate?.surface,
    null,
  );
  assert.equal(
    comparePrototype(a, { ...a.current, mount: 'Portable base' }).alternate?.surface,
    3.75,
  );
  assert.equal(JSON.stringify(c), cabinet);
  assert.equal(JSON.stringify(w), workshop);
  assert.equal(await workshopDigest(w), revision);
  assert.deepEqual(fabricationPlan(c, w, 'in'), plan);
  f.cases.reverse();
  assert.throws(item, /revisions/);
});

void test('Unreadable input, stock intrusion and unknown panel poses never report clearance', async () => {
  const { dock, item, f } = await fixture();
  const a = item();
  for (const bad of [
    { depth: 0 },
    { height: -1 },
    { depth: NaN },
    { height: 121 },
    { wall: 0.009 },
    { base: Infinity },
    { mount: 'Raised feet', feet: -2 },
  ] as const) {
    const result = comparePrototype(a, { ...a.current, ...bad });
    assert.equal(result.alternate, null);
    assert.equal(result.areaChange, null);
  }
  const noRoom = comparePrototype(a, { ...a.current, wall: 6 }).alternate;
  assert.equal(noRoom?.blanks, null);
  assert.match(required(noRoom).holds.join(' '), /no internal clearance/);
  const tooLarge = comparePrototype(a, { ...a.current, depth: 14, height: 6 }).alternate;
  assert.equal(tooLarge?.front, -1);
  assert.equal(tooLarge?.top, -0.75);
  assert.match(required(tooLarge).holds.join(' '), /exceeds the receiver/);
  dock.receiver.loss.front = 0.75;
  dock.receiver.gap.front = 0.5;
  required(dock.slots[0]).growth.top = 2.5;
  const shortage = required(comparePrototype(item()).alternate).holds.join(' ');
  assert.match(shortage, /front margin falls short/);
  assert.match(shortage, /top margin falls short/);
  const portable = comparePrototype(item(), { ...a.current, mount: 'Portable base' });
  assert.doesNotMatch(required(portable.alternate).holds.join(' '), /margin falls short/);
  const e = required(dock.sources.find((s) => s.digest === a.digest)).enclosure;
  assert.ok(e.body.kind === 'rectangular');
  e.body.usableInterior = { x: 1, y: 1, z: 0.5, width: 15, depth: 10, height: 2 };
  assert.equal(comparePrototype(item(), mockup(a.current)).alternate?.blanks, null);
  assert.equal(comparePrototype(item(), { ...a.current, height: 2 }).alternate?.blanks, null);
  required(f.cases[0]).top.thickness = 0.25;
  assert.equal(comparePrototype(item()).current?.blanks, null);
  e.pose = null;
  const unknown = comparePrototype(item()).alternate;
  assert.equal(unknown?.surface, null);
  assert.equal(unknown?.front, null);
  assert.match(required(unknown).holds.join(' '), /seating and pitch/);
  e.body.frontTop = 2;
  assert.match(required(comparePrototype(item()).alternate).holds.join(' '), /Sloping/);
});

void test('Metric stock touching the recorded interior preserves the same blanks as inch stock', async () => {
  const { item } = await fixture();
  const a = item();
  a.body.usableInterior = { x: 0.375, y: 0.375, z: 0.25, width: 16, depth: 10, height: 2 };
  a.current.wall = 0.375;
  const { current, alternate } = comparePrototype(a, { ...a.current, wall: 9.525 / 25.4 });
  assert.ok(current?.blanks);
  assert.deepEqual(alternate?.blanks, current.blanks);
  for (const stock of [{ wall: 0.375001 }, { base: 0.250001 }]) {
    const trial = comparePrototype(a, { ...a.current, ...stock });
    assert.equal(trial.alternate?.blanks, null);
    assert.match(required(trial.alternate).holds.join(' '), /intrudes/);
  }
});
