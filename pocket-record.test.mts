import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dxfExample } from './tests/dxf-fixture.mts';
import {
  checkedRecord,
  pocketRecordLimit,
  pocketTarget,
  readPocketRecord,
} from './.build/editor/editor/pocket-record-model.mjs';

const cutter = { diameter: 0.375, reach: null, tip: 0 };
const ring = {
  shape: 'ring',
  dimensions: { retainer: 1.5, inner: 1.2, outer: 1.4, layers: null },
  corners: '',
  spansLayers: false,
};

void test('Pocket checks retain the active retainer, signed offsets, flat tip and unknowns without design text or results', async () => {
  const design = dxfExample();
  const first = design.parts[0];
  assert.ok(first?.recess?.offset);
  first.recess.offset.x = -0.125;
  const target = await pocketTarget(design, 'recess', 'a');
  assert.deepEqual(target.cutInches, { diameter: 2, depth: 0.25, offsetX: -0.125, offsetY: 0.125 });
  const angular = { relief: 1.15, rotation: -45, layers: 0.1875 };
  for (const face of [
    ring,
    { ...ring, shape: 'round', dimensions: { retainer: null, layers: null } },
    {
      ...ring,
      shape: 'rectangle',
      dimensions: { width: 1.22, height: 1.22, ...angular },
      spansLayers: true,
    },
    { ...ring, shape: 'hex', dimensions: { flats: 1.2, ...angular, rotation: null } },
    {
      ...ring,
      shape: 'custom',
      dimensions: angular,
      corners: '-.61 -.61\n.61 -.61\n.61 .61\n-.61 .61',
    },
  ]) {
    const record = checkedRecord(target, 'in', cutter, face);
    const json = JSON.stringify(record);
    assert.doesNotMatch(json, /Measured A|Blind group pocket|#123456|area|warning/);
    const restored = readPocketRecord(json, target, 'in');
    assert.deepEqual(restored.face, face);
    assert.deepEqual(restored.cutter, cutter);
    assert.deepEqual(restored.target, target);
  }
});

void test('A panel check records only cutter evidence in its original unit and binds it to the measured pocket', async () => {
  const design = dxfExample();
  const target = await pocketTarget(design, 'panel', 'pocket-b');
  const tool = { diameter: 9.525, reach: 9.525, tip: null };
  const json = JSON.stringify(checkedRecord(target, 'mm', tool, null));
  assert.deepEqual(target.cutInches, {
    x: 10.125,
    y: 8,
    width: 3,
    height: 2,
    radius: 0.25,
    depth: 0.25,
  });
  assert.deepEqual(readPocketRecord(json, target, 'mm').cutter, tool);
  assert.throws(() => readPocketRecord(json, target, 'in'), /units/);
  assert.throws(() => checkedRecord(target, 'mm', tool, ring), /cutter measurements only/);
  const wrong = await pocketTarget(design, 'recess', 'a');
  assert.throws(() => readPocketRecord(json, wrong, 'mm'), /matching/);
  await assert.rejects(pocketTarget(design, 'panel', 'absent'), /complete geometry/);
});

void test('Reopening checks allows label changes and rejects any altered machining context', async () => {
  const design = dxfExample();
  const first = design.parts[0];
  assert.ok(first);
  first.label = 'Renamed';
  const target = await pocketTarget(design, 'recess', 'a');
  const json = JSON.stringify(checkedRecord(target, 'in', cutter, ring));
  const original = await pocketTarget(dxfExample(), 'recess', 'a');
  assert.deepEqual(readPocketRecord(json, original, 'in').target, target);
  for (const change of ['panel', 'opening', 'offset', 'mount', 'adjacent pocket', 'group']) {
    const copy = dxfExample();
    const part = copy.parts[0],
      other = copy.pockets?.[0],
      group = copy.groups[0];
    assert.ok(part?.recess?.offset && part.mounts?.[0] && other && group);
    if (change === 'panel') copy.panel.thickness += 0.125;
    if (change === 'opening') part.hole = 1.1;
    if (change === 'offset') part.recess.offset.y += 0.000001;
    if (change === 'mount') part.mounts[0].offsetX += 0.01;
    if (change === 'adjacent pocket') other.x += 0.125;
    if (change === 'group') group.members.push('c');
    const changed = await pocketTarget(copy, 'recess', 'a');
    assert.throws(() => readPocketRecord(json, changed, 'in'), /matching/, change);
  }
});

void test('Rejects malformed, excessive or contradictory evidence without trusting imported conclusions', async () => {
  const target = await pocketTarget(dxfExample(), 'recess', 'a');
  const record = checkedRecord(target, 'in', cutter, ring);
  const check = (data: unknown) => readPocketRecord(JSON.stringify(data), target, 'in');
  for (const change of [
    { format: 'arcade-builders/pocket-check/2' },
    { target: { ...target, cutInches: { ...target.cutInches, depth: 0.1 } } },
    { target: { ...target, geometrySha256: '0'.repeat(64) } },
    { approved: true },
    { cutter: { diameter: null, tip: null } },
    { cutter: { ...cutter, diameter: '0.375' } },
    { cutter: { ...cutter, reach: -1 } },
    { cutter: { ...cutter, tip: 121 } },
    { cutter: { ...cutter, reach: 0 } },
    { face: null },
    { face: { ...ring, shape: '__proto__' } },
    { face: { ...ring, spansLayers: 1 } },
    { face: { ...ring, dimensions: { ...ring.dimensions, width: 1 } } },
    { face: { ...ring, dimensions: { ...ring.dimensions, inner: 1.4 } } },
    { face: { ...ring, corners: '<svg/>' } },
    {
      face: {
        ...ring,
        shape: 'custom',
        dimensions: { layers: null, rotation: 0, relief: null },
        corners: '0 0\n1 1\n0 1\n1 0',
      },
    },
    {
      face: {
        ...ring,
        shape: 'hex',
        dimensions: { layers: null, rotation: 361, relief: null, flats: 1 },
      },
    },
  ])
    assert.throws(() => check({ ...record, ...change }));
  assert.throws(
    () => readPocketRecord(JSON.stringify(record).replace('0.375', '1e999'), target, 'in'),
    /numbers/,
  );
  assert.throws(
    () => readPocketRecord('é'.repeat(pocketRecordLimit / 2 + 1), target, 'in'),
    /16 KiB/,
  );
  assert.throws(() => readPocketRecord('{', target, 'in'), /valid pocket check/);
});
