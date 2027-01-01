import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cabinetCodec,
  newCabinet,
  profileNames,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { cabinetPlan, stockSchedule } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  adjustReturnTrim,
  edges,
  trimSchedule,
} from '../../.build/editor/editor/trim-geometry.mjs';
import { blankTrim, validateTrim } from '../../.build/editor/editor/trim-model.mjs';
import { required } from '../tooling-helpers.mts';

async function stepped(): Promise<Cabinet> {
  const c = await newCabinet(true);
  const shell = {
    ...c.shell,
    base: 23.75,
    returns: [
      { y: 23.75, z: 28 },
      { y: 28, z: 30.5 },
    ],
  };
  const trim = ['left:1', 'left:return-1', 'right:return-2', 'left:2', 'deck:1'].map(blankTrim);
  return { ...c, shell, trim, schemaVersion: 7 };
}

void test('a stepped front adds stock and drawing seams while keeping the same ledge and upper panels', async () => {
  const c = await stepped();
  const restored = await cabinetCodec.parse(await cabinetCodec.serialize(c));
  const stock = stockSchedule(restored);
  assert.equal(stock.length, 12);
  const front = stock.filter((r) => r.key === 'front');
  assert.deepEqual(
    front.map((r) => r.span),
    [28, Math.hypot(4.25, 2.5), 4],
  );
  assert.deepEqual(
    front.map((r) => r.label),
    ['Front', 'Front return 1', 'Front return 2'],
  );
  const original = stockSchedule(await newCabinet(true));
  for (const item of original.filter((r) => r.key !== 'front' && r.key !== 'base')) {
    assert.deepEqual(
      stock.find((r) => r.key === item.key),
      item,
    );
  }
  const plan = await cabinetPlan(restored, 'in');
  assert.ok(
    plan.includes('points="0,72 23.75,72 23.75,44 28,41.5 28,37.5 16,36 12,10 18,8 18,0 0,0"'),
  );
  assert.ok(plan.includes('points="28,37.5 16,36" data-shape="ledge"'));
  assert.equal(plan.match(/<polyline [^>]*data-shape="ledge"/g)?.length, 5);
  for (const [i, label] of profileNames(restored.shell).entries())
    assert.ok(plan.includes(i + 1 + ' · ' + label));
  assert.match(plan, /Player edge beyond base front<\/dt><dd>4\.25 in/);
  assert.match(plan, /ledge pitch 7\.12502°/);
  assert.doesNotMatch(plan, /undefined|NaN|Infinity/);
});

void test('trim follows segment starts across insertion and deletion without renumbering the ledge', async () => {
  const c = await stepped();
  const edge = (id: string) => required(edges(c).find((e) => e.id === id));
  assert.equal(edge('left:1').straight, 28);
  assert.deepEqual(edge('left:return-1').point?.(0), { x: 0, y: 23.75, z: 28 });
  assert.deepEqual(edge('right:return-2').point?.(4), { x: 38.5, y: 28, z: 34.5 });
  assert.equal(edge('left:2').straight, Math.hypot(12, 1.5));
  assert.equal(edge('right:7').straight, 72);
  assert.deepEqual(
    trimSchedule(c).map((r) => r.path),
    [28, Math.hypot(4.25, 2.5), 4, Math.hypot(12, 1.5), Math.hypot(12, 1.5)],
  );
  const inserted = adjustReturnTrim(c, 1, 1);
  assert.deepEqual(
    inserted.trim?.map((r) => r.edge),
    ['left:1', 'left:return-1', 'right:return-3', 'left:2', 'deck:1'],
  );
  assert.deepEqual(adjustReturnTrim(inserted, 1, -1), c);
  assert.deepEqual(
    adjustReturnTrim(c, 0, -1).trim?.map((r) => r.edge),
    ['left:1', 'right:return-1', 'left:2', 'deck:1'],
  );
  assert.equal(validateTrim([blankTrim('right:return-12')]).length, 1);
  for (const key of ['left:return-0', 'left:return-13', 'right:8'])
    assert.throws(() => validateTrim([blankTrim(key)]));
});
