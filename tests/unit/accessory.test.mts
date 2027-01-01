import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  newCabinet,
  cabinetCodec,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  accessoryCuts,
  newAccessory,
  validateAccessories,
  accessoryLabels,
} from '../../.build/editor/editor/accessory-model.mjs';
import {
  accessoryGroups,
  accessoryExamples,
  exampleParts,
  examplePart,
  type AccessoryExample,
} from '../../.build/editor/editor/accessory-catalog.mjs';
import { partsPlan } from '../../.build/editor/editor/accessory-plan.mjs';
import {
  equipmentExample,
  newModule,
  reviewKey,
} from '../../.build/editor/editor/equipment-model.mjs';
import { reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { emptyBudget, estimate, updateLine } from '../../.build/editor/editor/cost-model.mjs';
import { required } from '../tooling-helpers.mts';

void test('every group and preset survives a cabinet round trip without touching the controller', async () => {
  const design = defaultDesign();
  const c = await newCabinet(true, design);
  const groups = Object.values(accessoryGroups).flat();
  assert.deepEqual(groups.sort(), Object.keys(accessoryLabels).sort());
  const parts = groups.map((k) => examplePart(c, k));
  const examples = Object.keys(accessoryExamples).filter((k): k is AccessoryExample =>
    Object.hasOwn(accessoryExamples, k),
  );
  const presets = examples.flatMap((key) => exampleParts(c, key));
  for (const accessories of [parts, presets]) {
    const doc: Cabinet = { ...c, schemaVersion: 6, accessories };
    const text = await cabinetCodec.serialize(doc);
    const reopened = await cabinetCodec.parse(text);
    assert.ok(Object.isFrozen(reopened.accessories?.[0]));
    assert.equal(await cabinetCodec.serialize(reopened), text);
    assert.deepEqual(reopened.source, c.source);
    assert.notEqual(await reviewRevision(c), await reviewRevision(reopened));
    assert.notEqual(await reviewKey(c), await reviewKey(reopened));
  }
  assert.equal((await cabinetCodec.parse(await cabinetCodec.serialize(c))).schemaVersion, 1);
});
void test('unsupported part fields, dimensions, identity collisions and downgrade fail closed', async () => {
  const part = newAccessory('coin');
  for (const change of [
    { extra: 0 },
    { id: '" onload="' },
    { lighting: 'flash' },
    { color: 'red' },
    { mount: 'saw' },
    { kind: 'toString' },
    { mechanisms: 3 },
    { channel: 1.5 },
    { depth: -1 },
    { x: NaN },
    { x: Infinity },
    { label: '  ' },
    { route: 'x'.repeat(161) },
  ]) {
    assert.throws(() => validateAccessories([{ ...part, ...change }]));
  }
  assert.throws(() => validateAccessories([part, part]));
  assert.throws(() => validateAccessories(Array.from({ length: 97 }, () => newAccessory('usb'))));
  const c = await newCabinet(true);
  await assert.rejects(validateCabinet({ ...c, accessories: [part] }));
  await assert.rejects(validateCabinet({ ...c, schemaVersion: 6 }));
  assert.equal(validateAccessories([{ ...part, x: -4 }])[0]?.x, -4);
});
void test('appearance cannot request an opening, and only measured fasteners appear', async () => {
  const c = await newCabinet(true);
  const door = examplePart(c, 'coin');
  assert.deepEqual(
    accessoryCuts(door).map((f) => f.kind),
    ['opening', 'fastener', 'fastener', 'fastener', 'fastener'],
  );
  const replica = examplePart(c, 'replica');
  assert.deepEqual(
    accessoryCuts({ ...replica, openingWidth: 10, openingHeight: 12, diameter: 3 }),
    [],
  );
  const hatch = examplePart(c, 'hatch');
  assert.equal(accessoryCuts(hatch)[0]?.kind, 'opening');
  assert.deepEqual(
    accessoryCuts({ ...door, pitchY: null, openingHeight: null }).map((f) => f.x),
    [-Number(door.pitchX) / 2, Number(door.pitchX) / 2],
  );
  assert.equal(accessoryCuts({ ...door, mount: 'free' }).length, 0);
  assert.equal(accessoryCuts({ ...door, kind: 'walkway' }).length, 0);
  const page = await partsPlan(
    {
      ...c,
      schemaVersion: 6,
      accessories: [door, { ...replica, label: '<ScRiPt data-part="a">alert(1)</ScRiPt>' }, hatch],
    },
    'mm',
  );
  assert.match(page, /No measured cuts/);
  assert.match(page, /&lt;ScRiPt data-part=&quot;a&quot;&gt;alert\(1\)&lt;\/ScRiPt&gt;/);
  assert.doesNotMatch(page, /<script\b/i);
  assert.match(page, /fastener/);
  assert.match(page, /mm/);
});
void test('budget honors donated PC parts, tracks substitutions, and avoids duplicate complete machines', async () => {
  const design = defaultDesign(),
    c = await newCabinet(true, design);
  const computer = newModule('computer');
  const equipment = { ...equipmentExample(), modules: [computer] };
  const project = { ...fromController(design), cabinet: { ...c, equipment } };
  const old = costItems(project, 'combined');
  assert.ok(old.some((i) => i.id === 'module:' + computer.id));
  const gpu = { ...examplePart(c, 'gpu'), owned: true };
  const graphic = examplePart(c, 'graphic');
  const updated = {
    ...project,
    cabinet: { ...project.cabinet, accessories: [gpu, graphic, examplePart(c, 'player')] },
  };
  const items = costItems(updated, 'combined'),
    version = costRevision(updated);
  assert.notEqual(costRevision(project), version);
  assert.equal(items.filter((i) => i.id.startsWith('accessory:')).length, 2);
  assert.ok(!items.some((i) => i.id === 'module:' + computer.id));
  const budget = emptyBudget();
  const line = required(
    estimate(budget, items, version).lines.find((i) => i.id === 'accessory:' + gpu.id),
  );
  assert.equal(line.owned, 1);
  assert.equal(line.buy, 0);
  const edited = updateLine(budget, line, { owned: 0, price: 32 });
  assert.equal(estimate(edited, items, version).lines.find((i) => i.id === line.id)?.cash, 32);
  const kick = examplePart(c, 'kick');
  const replacement = costItems(
    { ...updated, cabinet: { ...updated.cabinet, accessories: [gpu, kick] } },
    'combined',
  );
  assert.ok(!replacement.some((i) => i.id === 'accessory:' + graphic.id));
  assert.equal(replacement.find((i) => i.id === 'accessory:' + kick.id)?.category, 'display');
  assert.deepEqual(updated.cabinet.equipment.marquee, equipment.marquee);
});
