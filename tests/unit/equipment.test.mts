import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newCabinet,
  cabinetCodec,
  validateCabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  previewOffset,
  equipmentExample,
  emptyEquipment,
  newDisplay,
  newModule,
  reviewKey,
} from '../../.build/editor/editor/equipment-model.mjs';
import {
  geometry,
  boxPoints,
  profileContains,
} from '../../.build/editor/editor/equipment-geometry.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { inspectShell } from '../../.build/editor/editor/cabinet-model.mjs';
import { required } from '../tooling-helpers.mts';

void test('exterior overhang uses body width independently of unequal side stock', async () => {
  const c = await newCabinet(true);
  assert.equal(previewOffset(c, 38.5, 0.75, 15.75, 35), -5.75);
  const equipment = emptyEquipment();
  equipment.center = 'cabinet';
  const doc = { ...c, schemaVersion: 4 as const, equipment };
  assert.equal(previewOffset(doc, 31, 0.75, 1, 35), -2);
  assert.equal(
    (await cabinetCodec.parse(await cabinetCodec.serialize(doc))).equipment?.center,
    'cabinet',
  );
});
void test('display uses the measured face center and all eight tilted corners', () => {
  const e = equipmentExample(),
    display = required(e.display);
  const points = required(boxPoints(display.body));
  assert.equal(points.length, 8);
  for (const x of [2.25, 36.25])
    for (const [y, z] of [
      [11.73648, 39.15192],
      [8.78206, 38.63098],
      [8.26352, 58.84808],
      [5.3091, 58.32713],
    ] as const)
      assert.ok(
        points.some((p) => p.x === x && Math.abs(p.y - y) < 0.0001 && Math.abs(p.z - z) < 0.0001),
      );
  assert.equal(boxPoints({ ...display.body, tilt: null }), null);
  assert.equal(boxPoints({ ...display.body, depth: null }), null);
  assert.ok(boxPoints({ ...display.body, tilt: 0 }));
  const g = geometry(e);
  assert.ok(g.datum);
  assert.ok(Math.abs(g.datum.y - 9.99999999999 + 3 * Math.cos(Math.PI / 18)) < 1e-7);
  assert.ok(Math.abs(g.datum.z - 49 + 3 * Math.sin(Math.PI / 18)) < 1e-7);
});
void test('cabinet edges cannot bridge a concave return even when both ends fit', async () => {
  const s = inspectShell((await newCabinet(true)).shell);
  assert.equal(
    profileContains(s.profile, [
      { y: 17, z: 34 },
      { y: 17, z: 66 },
    ]),
    false,
  );
  assert.equal(
    profileContains(s.profile, [
      { y: 10, z: 34 },
      { y: 10, z: 66 },
    ]),
    true,
  );
});
void test('masked image, cable, power and tool access remain visible with unknown bracket data', async () => {
  const shell = (await newCabinet(true)).shell,
    e = equipmentExample(),
    d = required(e.display);
  const c = required(d.cover);
  c.opening.width = 27;
  const a = newModule('audio');
  a.body = { width: 12, height: 8, depth: 6, x: 19.25, y: 7, z: 49, tilt: 0 };
  e.modules.push(a);
  for (const zone of [d.plug, d.tool, d.button])
    Object.assign(zone, { width: 5, height: 3, depth: 3, x: 0, up: 0, behind: 4 });
  const report = inspectEquipment(shell, e);
  for (const target of ['Opening', 'Connector', 'Tool', 'Controls'])
    assert.ok(
      report.some((r) => r.label.includes(target) && r.status === 'conflict'),
      target,
    );
  assert.ok(report.some((r) => r.label.includes('Bracket') && r.status === 'unknown'));
  d.active.height = null;
  assert.ok(
    inspectEquipment(shell, e).some((r) => r.label.includes('Opening') && r.status === 'unknown'),
  );
});
void test('cover travel checks intermediate obstructions and insert changes preserve the other option', async () => {
  const shell = (await newCabinet(true)).shell,
    e = equipmentExample(),
    m = required(e.marquee);
  const printed = structuredClone(m.printed),
    bay = structuredClone(m.body);
  m.mode = 'screen';
  m.screen.depth = 20;
  assert.ok(
    inspectEquipment(shell, e).some(
      (r) => r.label.includes('Bay depth') && r.status === 'conflict',
    ),
  );
  assert.deepEqual(m.body, bay);
  assert.deepEqual(m.printed, printed);
  const a = newModule('audio');
  a.body = { width: 2, height: 1, depth: 0.2, x: 2.5, y: 14, z: 49, tilt: 0 };
  e.modules.push(a);
  const hits = inspectEquipment(shell, e).filter(
    (r) => r.label.includes('Cover removal') && r.label.includes(a.label),
  );
  assert.ok(hits.some((h) => h.fraction !== undefined && h.fraction > 0 && h.fraction < 1));
});
void test('v4 survives editing, unknowns and strict import with review tied to measurements', async () => {
  const c = await newCabinet(true),
    equipment = emptyEquipment();
  equipment.display = newDisplay();
  const doc = { ...c, schemaVersion: 4 as const, equipment };
  const key = await reviewKey(doc);
  equipment.review = key;
  const copy = await cabinetCodec.parse(await cabinetCodec.serialize(doc));
  assert.deepEqual(copy, doc);
  assert.equal(await reviewKey(copy), key);
  assert.notEqual(await reviewKey({ ...doc, shell: { ...doc.shell, width: 41 } }), key);
  equipment.display.body.width = 34;
  assert.notEqual(await reviewKey(doc), key);
  const a = newModule('computer');
  for (const patch of [
    { display: { ...equipment.display, body: { ...equipment.display.body, tilt: 94 } } },
    { modules: [a, a] },
    { modules: [{ ...a, kind: 'unsupported' }] },
    { unrecognized: 0 },
    { review: 'ok' },
    { gap: -1 },
  ])
    await assert.rejects(validateCabinet({ ...doc, equipment: { ...equipment, ...patch } }));
  await assert.rejects(validateCabinet({ ...doc, schemaVersion: 1 }));
});
