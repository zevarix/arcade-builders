import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from './tests/tooling-helpers.mts';
import { readStoredZip } from './tests/archive-reader.mts';
import {
  newCabinet,
  validateCabinet,
  cabinetCodec,
  type Cabinet,
} from './.build/editor/editor/cabinet-model.mjs';
import {
  template,
  validateConstruction,
  type Operation,
} from './.build/editor/editor/construction-model.mjs';
import { inspectPanel } from './.build/editor/editor/construction-geometry.mjs';
import {
  packagePanel,
  panelDxf,
  edgeSummary,
  schedule,
  holds,
} from './.build/editor/editor/construction-output.mjs';
import { stockSchedule } from './.build/editor/editor/sheet-plan.mjs';
import { newAccessory } from './.build/editor/editor/accessory-model.mjs';
import { blankTrim } from './.build/editor/editor/trim-model.mjs';

async function build(...operations: Operation[]): Promise<Cabinet> {
  return validateCabinet({
    ...(await newCabinet(true)),
    schemaVersion: 8,
    construction: { stock: { base: 0.625, back: 0.75 }, operations },
  });
}
void test('cabinet operations round trip without upgrading untouched drawings or accepting foreign fields', async () => {
  const before = await newCabinet(true);
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(before)), before);
  const op = template('base', 'bracket');
  const c = await build(op, template('left', 'dado'));
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(c)), c);
  assert.equal(stockSchedule(c).find((r) => r.key === 'base')?.thickness, 0.625);
  await assert.rejects(validateCabinet({ ...c, schemaVersion: 7 }));
  for (const stock of [{ left: 1 }, { deck: 0 }, { other: 2 }, [], { front: Infinity }])
    assert.throws(() => validateConstruction({ stock, operations: [] }));
  for (const invalid of [
    { direction: 'top' },
    { panel: 'rear' },
    { count: 99 },
    { count: 1.1 },
    { count: 0 },
    { pitch: NaN },
    { x: -1 },
    { depth: 0 },
    { label: '\n' },
    { cut: true },
  ])
    assert.throws(() => validateConstruction({ stock: {}, operations: [{ ...op, ...invalid }] }));
  assert.throws(() =>
    validateConstruction({ stock: {}, operations: Array.from({ length: 97 }, () => op) }),
  );
});
void test('side profile, fresh dimensions, corner returns, blind depth and different panels constrain joinery', async () => {
  const dado = { ...template('left', 'dado'), length: 6, x: 14, y: 40 };
  const c = await build(dado);
  assert.match(holds(inspectPanel(c, 'left')).join(' '), /outside/);
  assert.equal(inspectPanel(c, 'right').ready, true);
  const rabbet = { ...template('back', 'rabbet'), direction: 'right' as const };
  const r = await build(rabbet);
  assert.equal(inspectPanel(r, 'back').features[0]?.marks[0]?.x, 36.25);
  assert.equal(
    inspectPanel({ ...r, shell: { ...r.shell, width: 41 } }, 'back').features[0]?.marks[0]?.x,
    38.75,
  );
  const reentrant = {
    ...c,
    shell: {
      ...c.shell,
      returns: [
        { y: 12, z: 8 },
        { y: 28, z: 10 },
      ],
    },
  };
  const op = {
    ...template('left', 'groove'),
    x: 14,
    y: 1,
    length: 14,
    direction: 'along' as const,
  };
  const folded = await validateCabinet({
    ...reentrant,
    construction: { stock: {}, operations: [op] },
  });
  assert.equal(inspectPanel(folded, 'left').ready, false);
  for (const cut of [template('back', 'screw'), template('back', 'groove')]) {
    const p = inspectPanel(await build({ ...cut, depth: 0.75 }), 'back');
    assert.match(holds(p).join(' '), /through/);
    assert.throws(() => panelDxf(p, 'in'));
  }
  assert.equal(inspectPanel(c, 'deck').ready, false);
});
void test('holes clear panel edges and positive material, and brackets, cleats and accessory cutouts conflict visibly', async () => {
  const usb = {
    ...newAccessory('usb'),
    face: 'back' as const,
    mount: 'bore' as const,
    diameter: 0.5,
    x: 1,
    up: 3,
  };
  const c = await build();
  for (const part of [
    usb,
    { ...usb, diameter: 1e-14 },
    { ...usb, x: null },
    { ...usb, x: 4, fastener: 0.125, pitchX: 0.25 },
  ]) {
    const p = inspectPanel({ ...c, accessories: [part] }, 'back');
    assert.equal(p.ready, false);
    assert.throws(() => panelDxf(p, 'in'));
  }
  const pilot = { ...template('left', 'screw'), y: 0.0625 };
  assert.equal(inspectPanel(await build(pilot), 'left').ready, false);
  const bracket = { ...template('back', 'bracket'), y: 2.75 };
  const cleat = { ...template('back', 'cleat'), x: 3, y: 2 };
  const d = await build(bracket, cleat);
  const fit = inspectPanel({ ...d, accessories: [{ ...usb, x: 3 }] }, 'back');
  assert.ok(fit.features.every((f) => f.issues.some((i) => i.includes('overlap'))));
  const short = inspectPanel(await build({ ...bracket, pitch: 4 }), 'back');
  assert.match(holds(short).join(' '), /bearing/);
});
void test('inside recess meets edge slot only when both depth and edge span reach it', async () => {
  const run = {
    ...blankTrim('left:0'),
    finish: 'molding' as const,
    groove: true,
    slotWidth: 0.125,
    slotDepth: 0.4,
    offset: 0.375,
    stock: 0.75,
    width: 0.75,
    piece: 100,
  };
  const op = { ...template('left', 'dado'), depth: 0.375, y: 0.2 };
  const c = { ...(await build(op)), trim: [run] };
  assert.match(holds(inspectPanel(c, 'left')).join(' '), /T-molding/);
  assert.equal(
    inspectPanel({ ...c, trim: [{ ...run, gapStart: 0, gapLength: 12 }] }, 'left').ready,
    true,
  );
  assert.equal(
    inspectPanel({ ...(await build({ ...op, depth: 0.25 })), trim: [run] }, 'left').ready,
    true,
  );
  assert.equal(inspectPanel({ ...c, trim: [{ ...run, slotWidth: null }] }, 'left').ready, false);
  assert.equal(edgeSummary(c, 'in').totals[0]?.[2], '100 in known');
});
// Read tag pairs from the archived ASCII file without importing the writer.
function tags(text: string) {
  const lines = text.trimEnd().split(/\r?\n/);
  assert.equal(lines.length % 2, 0);
  const pairs = lines.flatMap((v, i) =>
    i % 2 ? [] : [{ code: Number(v), value: required(lines[i + 1]) }],
  );
  const start = pairs.findIndex((q) => q.code === 2 && q.value === 'ENTITIES');
  assert.ok(start > 0);
  const entities: { type: string; tags: typeof pairs }[] = [];
  for (const pair of pairs.slice(start + 1)) {
    if (pair.code === 0) {
      if (pair.value === 'ENDSEC') break;
      entities.push({ type: pair.value, tags: [] });
    } else required(entities.at(-1)).tags.push(pair);
  }
  return {
    units: required(pairs[pairs.findIndex((q) => q.value === '$INSUNITS') + 1]).value,
    entities,
  };
}
void test('independent archive readback verifies DXF dimensions, holes and depths in inches and mm without engraving hardware', async () => {
  const c = await build(
    { ...template('back', 'dado'), label: '<img src=x>' },
    { ...template('back', 'bracket'), y: 5, depth: 0.375 },
    { ...template('back', 'cleat'), y: 12 },
  );
  const doc = await validateCabinet({
    ...c,
    accessories: [
      { ...newAccessory('usb'), face: 'back', mount: 'bore', diameter: 1, x: 6.75, up: 24 },
    ],
  });
  for (const u of ['in', 'mm'] as const) {
    const factor = u === 'in' ? 1 : 25.4;
    const zip = readStoredZip(
      Buffer.from(await (await packagePanel(doc, 'back', u)).arrayBuffer()),
    );
    const { units, entities } = tags(required(zip.get('back-' + u + '.dxf')).toString());
    assert.equal(units, u === 'in' ? '1' : '4');
    assert.deepEqual(
      entities.map((e) => e.type),
      ['LWPOLYLINE', 'LWPOLYLINE', 'CIRCLE', 'CIRCLE', 'CIRCLE'],
    );
    const read = (i: number, code: number) =>
      required(entities[i])
        .tags.filter((t) => t.code === code)
        .map((t) => t.value);
    const coordinates = (i: number, code: number) =>
      read(i, code).map((v) => Number((Number(v) / factor).toFixed(8)));
    assert.deepEqual(coordinates(0, 10), [0, 37, 37, 0]);
    assert.deepEqual(coordinates(0, 20), [0, 0, 72, 72]);
    assert.deepEqual(read(0, 70), ['1']);
    assert.deepEqual(read(1, 70), ['1']);
    assert.deepEqual(read(1, 8), [u === 'in' ? 'BLIND_0_25' : 'BLIND_6_35']);
    assert.deepEqual(read(2, 8), [u === 'in' ? 'BLIND_0_375' : 'BLIND_9_525']);
    assert.deepEqual(coordinates(2, 10), [1.5]);
    assert.deepEqual(coordinates(3, 10), [3.5]);
    assert.deepEqual(coordinates(2, 40), [0.0625]);
    assert.deepEqual(read(4, 8), ['PRIMARY_OPENINGS']);
    assert.deepEqual(coordinates(4, 10), [6]);
    assert.match(required(zip.get('layers.json')).toString(), /blindDepthFromInside/);
    const html = required(zip.get('schedule.html')).toString();
    assert.match(html, /&lt;img src=x&gt;/);
    assert.doesNotMatch(html, /<img|<script/);
  }
  assert.match(schedule(c, 'in', 'a'.repeat(64)), /Cleat · 8 in × 1.5 in × 0.75 in/);
});
