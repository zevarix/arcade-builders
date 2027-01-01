import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { readStoredZip } from '../archive-reader.mts';
import {
  newCabinet,
  validateCabinet,
  cabinetCodec,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  template,
  validateConstruction,
  type Operation,
} from '../../.build/editor/editor/construction-model.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import {
  packagePanel,
  panelDxf,
  edgeSummary,
  schedule,
  holds,
} from '../../.build/editor/editor/construction-output.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { validateRails } from '../../.build/editor/editor/structure-model.mjs';
import { reviewRevision, reviewExample } from '../../.build/editor/editor/review-model.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { equipmentExample, reviewKey } from '../../.build/editor/editor/equipment-model.mjs';
import { emptyElectronics, newDevice } from '../../.build/editor/editor/electronics-model.mjs';
import { withElectronics, replaceRecord } from '../../.build/editor/editor/electronics-project.mjs';
import { cabinetPlan, stockSchedule } from '../../.build/editor/editor/sheet-plan.mjs';
import { newAccessory } from '../../.build/editor/editor/accessory-model.mjs';
import { blankTrim } from '../../.build/editor/editor/trim-model.mjs';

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

const tie = { label: 'Lower rear rail', y: 6, z: 8, depth: 1.5, height: 3.5 };

void test('rails coexist with electronics and construction and reject malformed records', async () => {
  const before = withElectronics(
    await build(template('left', 'cleat')),
    replaceRecord(emptyElectronics(), newDevice('supply')),
  );
  const doc = await validateCabinet({ ...before, schemaVersion: 10, rails: [tie] });
  const copy = await cabinetCodec.parse(await cabinetCodec.serialize(doc));
  assert.deepEqual(copy, doc);
  assert.deepEqual(copy.electronics, before.electronics);
  assert.deepEqual(copy.construction, before.construction);
  const without = withElectronics(copy, emptyElectronics());
  assert.equal(without.schemaVersion, 10);
  assert.deepEqual(without.rails, [tie]);
  await assert.rejects(validateCabinet({ ...doc, schemaVersion: 9 }));
  await assert.rejects(validateCabinet({ ...before, schemaVersion: 10 }));
  for (const rails of [[], null, [{ ...tie, length: 99 }], Array.from({ length: 33 }, () => tie)])
    await assert.rejects(validateCabinet({ ...doc, rails }));
  for (const bad of [
    { label: ' ' },
    { label: 'a\nb' },
    { label: 'x'.repeat(65) },
    { y: -0.5 },
    { z: NaN },
    { depth: 0 },
    { height: Infinity },
    { depth: '2' },
    { height: 1001 },
  ])
    assert.throws(() => validateRails([{ ...tie, ...bad }]));
});

void test('one cross rail leaves two non-cutting footprints and follows unequal side stock without double counting', async () => {
  const c = await build();
  const doc = await validateCabinet({
    ...c,
    shell: { ...c.shell, left: 0.5, right: 1.25 },
    schemaVersion: 10,
    rails: [{ ...tie, label: '<rail>' }],
  });
  const member = required(structuralMembers(doc)[0]);
  assert.equal(member.length, 36.75);
  assert.deepEqual(member.issues, []);
  assert.deepEqual(member.points[0], { x: 0.5, y: 6, z: 8 });
  assert.deepEqual(member.points[6], { x: 37.25, y: 7.5, z: 11.5 });
  for (const face of ['left', 'right'] as const) {
    const panel = inspectPanel(doc, face);
    assert.deepEqual(panel.features[0]?.marks, [
      { x: 6, y: 8, w: 1.5, h: 3.5, shape: 'hardware', depth: null },
    ]);
    assert.equal(
      panelDxf(panel, 'mm').content,
      panelDxf(inspectPanel({ ...c, shell: doc.shell }, face), 'mm').content,
    );
  }
  for (const page of [schedule(doc, 'mm', 'a'.repeat(64)), await cabinetPlan(doc, 'mm')]) {
    assert.equal(page.match(/Cross rail · &lt;rail&gt;/g)?.length, 1);
    assert.match(page, /933.45 mm × 38.1 mm × 88.9 mm/);
    assert.doesNotMatch(page, /<rail>/);
  }
  for (const k of ['width', 'left', 'right'] as const) {
    const row = required(structuralMembers({ ...doc, shell: { ...doc.shell, [k]: null } })[0]);
    assert.equal(row.length, null);
    assert.deepEqual(row.points, []);
    assert.match(row.issues.join(' '), /thicknesses/);
  }
});

void test('review both rail ends, concave returns, measured panel stock and tilted equipment', async () => {
  const c = await build({ ...template('right', 'cleat'), x: 6, y: 9, label: 'Ledger' });
  const doc: Cabinet = { ...c, schemaVersion: 10, rails: [tie] };
  assert.equal(inspectPanel(doc, 'left').ready, true);
  assert.equal(inspectPanel(doc, 'right').ready, false);
  assert.match(
    structuralMembers(doc)[0]?.issues.join(' ') ?? '',
    /Right side · Check overlap with Ledger/,
  );
  const low = { ...doc, rails: [{ ...tie, y: 0, z: 0 }] };
  const issues = required(structuralMembers(low)[0]).issues.join(' ');
  assert.match(issues, /base stock/);
  assert.match(issues, /back stock/);
  const returns = [
    { y: 12, z: 8 },
    { y: 28, z: 10 },
  ];
  const fold = {
    ...doc,
    shell: { ...doc.shell, returns },
    rails: [{ ...tie, y: 15, z: 1, height: 14 }],
  };
  assert.match(required(structuralMembers(fold)[0]).issues.join(' '), /outside/);
  const display = { ...doc, equipment: equipmentExample(), rails: [{ ...tie, y: 8, z: 49 }] };
  assert.match(required(structuralMembers(display)[0]).issues.join(' '), /Display housing/);
  const pair = structuralMembers({ ...doc, rails: [tie, tie] });
  assert.match(required(pair[0]).issues.join(' '), /R2/);
  assert.match(required(pair[1]).issues.join(' '), /R1/);
});

void test('flush rail bearing is clear but intruding opposite cleats identify both ends', async () => {
  const left = { ...template('left', 'cleat'), y: 6.5 };
  const right = { ...left, panel: 'right' as const };
  const c = await build(left, right);
  const flush: Cabinet = { ...c, schemaVersion: 10, rails: [tie] };
  assert.deepEqual(
    structuralMembers(flush).flatMap((s) => s.issues),
    [],
  );
  assert.equal(inspectPanel(flush, 'left').ready, true);
  const scheduleText = schedule(flush, 'in', 'a'.repeat(64));
  assert.match(scheduleText, /K1 · Left cleat/);
  assert.match(scheduleText, /K2 · Right cleat/);
  const narrow = (width: number) => structuralMembers({ ...c, shell: { ...c.shell, width } });
  assert.deepEqual(
    narrow(3).flatMap((s) => s.issues),
    [],
  );
  assert.match(required(narrow(2.75)[0]).issues.join(' '), /K2/);
  assert.match(required(narrow(2.75)[1]).issues.join(' '), /K1/);
});

void test('a rail changes both review references and can obstruct a measured air path', async () => {
  const base = await validateCabinet({
    ...(await newCabinet(true)),
    schemaVersion: 5,
    review: reviewExample(),
  });
  const blocked = await validateCabinet({ ...base, schemaVersion: 10, rails: [{ ...tie, y: 2 }] });
  for (const key of [reviewKey, reviewRevision]) {
    const before = await key(base);
    assert.notEqual(await key(blocked), before);
    assert.notEqual(
      await key({ ...base, construction: { operations: [template('left', 'cleat')], stock: {} } }),
      before,
    );
    const restored = { ...blocked };
    delete restored.rails;
    restored.schemaVersion = 5;
    assert.equal(await key(restored), before);
  }
  const hits = (doc: Cabinet) =>
    inspectReview(doc, null).findings.some(
      (f) =>
        f.area === 'ventilation' &&
        f.pair.includes('R1 · Lower rear rail') &&
        f.status === 'conflict',
    );
  assert.equal(hits(blocked), true);
  assert.equal(hits({ ...blocked, rails: [{ ...tie, z: 18 }] }), false);
});
