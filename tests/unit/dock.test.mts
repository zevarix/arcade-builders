import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { previewEnclosureUpgrade } from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  newDock,
  newSlot,
  pinEnclosure,
  validateDock,
  parseDock,
  serializeDock,
  margins,
  bindSlot,
} from '../../.build/editor/editor/dock-model.mjs';
import { inspectDock } from '../../.build/editor/editor/dock-checks.mjs';

async function enclosure(width = 18) {
  const base = await createEnclosure(
    {
      id: 'box',
      label: 'Stick',
      mountingMode: 'dockable',
      accessStrategy: 'hinged-top',
      datumLabel: 'Base',
      body: {
        kind: 'rectangular',
        width,
        depth: 12,
        rearTop: 3,
        frontTop: 3,
        wallThickness: null,
        baseThickness: null,
        usableInterior: null,
      },
      pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
    },
    defaultDesign(),
  );
  return structuredClone((await previewEnclosureUpgrade(base)).after);
}
async function two() {
  const source = await pinEnclosure(await enclosure());
  const dock = newDock();
  dock.receiver = {
    width: 36.625,
    depth: 14,
    height: 6,
    datum: 'Shelf',
    loss: margins(0),
    gap: { ...margins(0), left: 0.125, right: 0.125 },
    between: 0.25,
  };
  dock.sources.push(source);
  for (const [label, x] of [
    ['Left', 0.125],
    ['Right', 18.4375],
  ] as const) {
    const slot = newSlot(label, source.digest);
    slot.at = { x, y: 1, z: 0 };
    slot.growth = { ...margins(0), right: 0.0625 };
    slot.path = { face: 'front', distance: 13 };
    dock.slots.push(slot);
  }
  return dock;
}
void test('dock worst-case faces include separate placement, case growth, receiver loss and required gaps', async () => {
  const d = await two();
  const before = JSON.stringify(d);
  const report = inspectDock(await validateDock(d));
  const first = report.slots[0],
    second = report.slots[1];
  assert.ok(first && second);
  assert.equal(first.sides.left.gap, 0.125);
  assert.equal(second.sides.right.gap, 0.125);
  assert.equal(first.seated[0]?.gap, 0.25);
  assert.equal(first.seated[0]?.status, 'meets');
  assert.equal(first.path[0]?.status, 'meets');
  assert.equal(first.support.status, 'unknown');
  assert.equal(JSON.stringify(d), before);
  d.receiver.loss.right = 0.001;
  assert.equal(inspectDock(d).slots[1]?.sides.right.status, 'conflict');
  const slot = d.slots[0];
  assert.ok(slot);
  slot.growth.left = null;
  slot.growth.right = 0.3125;
  d.receiver.between = 0;
  const exact = inspectDock(d).slots[0];
  assert.equal(exact?.sides.left.status, 'unknown');
  assert.equal(exact?.seated[0]?.gap, 0);
  assert.equal(exact?.seated[0]?.status, 'meets');
  d.receiver.between = 0.001;
  assert.equal(inspectDock(d).slots[0]?.seated[0]?.status, 'conflict');
});
void test('dock compares a straight removal independently from seating, latch and cable access', async () => {
  const d = await two(),
    a = d.slots[0];
  assert.ok(a);
  a.path = { face: 'right', distance: 37 };
  a.connector = { x: 19, y: 2, z: 1, width: 1, depth: 1, height: 1 };
  a.support = {
    axis: 'z',
    dock: { plane: 0, u: 1, v: 2, width: 2, depth: 1 },
    part: { plane: 0, u: 0.875, v: 1, width: 2, depth: 1 },
  };
  const r = inspectDock(await validateDock(d)).slots[0];
  assert.equal(r?.seated[0]?.status, 'meets');
  assert.equal(r?.path[0]?.status, 'conflict');
  assert.equal(r?.support.area, 2);
  assert.equal(r?.support.status, 'meets');
  assert.equal(r?.locator.status, 'unknown');
  assert.ok(r?.access.some((c) => c.name.includes('Connector') && c.status === 'conflict'));
  a.at.z = 0.125;
  assert.equal(inspectDock(d).slots[0]?.support.status, 'conflict');
  a.path = { face: 'front', distance: 8 };
  assert.equal(inspectDock(d).slots[0]?.exit.status, 'conflict');
  a.path.distance = 13;
  d.obstacles.push({
    id: 'rail',
    label: 'Rail',
    box: { x: 3, y: 15, z: 1, width: 1, depth: 1, height: 1 },
  });
  const withRail = inspectDock(d).slots[0];
  assert.equal(withRail?.path.find((c) => c.name === 'Rail')?.status, 'conflict');
  assert.equal(withRail?.seated.find((c) => c.name === 'Rail')?.status, 'meets');
});
void test('dock snapshots round-trip, rebind only one slot and include measured protrusions and service travel', async () => {
  const original = await validateDock(await two());
  const before = await serializeDock(original);
  const updated = await enclosure(19);
  updated.measurements.installation = {
    enclosureId: updated.id,
    sourceSha256: updated.source.sha256,
    datumLabel: updated.datumLabel,
    allowance: 0,
    volumes: [
      {
        id: 'plug',
        label: 'Plug',
        purpose: 'occupied',
        role: 'protrusion',
        state: 'measured',
        location: 'unrestricted',
        geometry: { kind: 'assembly-box', x: 19, y: 1, z: 1, width: 0.5, depth: 0.5, height: 0.5 },
      },
    ],
    supports: [],
  };
  updated.measurements.service = {
    bindings: [{ id: 'plug', role: 'fixed' }],
    closedSupportIds: [],
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 0,
      pivotZ: 3.75,
      openDegrees: 90,
      stopDegrees: 90,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'unknown' },
  };
  const slot = original.slots[1];
  assert.ok(slot);
  const next = await bindSlot(original, await pinEnclosure(updated), slot.id);
  assert.equal(next.sources.length, 2);
  assert.equal(next.slots[0]?.digest, original.slots[0]?.digest);
  assert.equal(next.slots[1]?.growth.right, null);
  assert.equal(inspectDock(next).slots[1]?.sides.right.status, 'conflict');
  assert.ok(inspectDock(next).slots[1]?.service.some((c) => c.status === 'conflict'));
  assert.equal(await serializeDock(original), before);
  assert.deepEqual(await parseDock(await serializeDock(next)), next);
  assert.ok(Object.isFrozen(next.sources[1]?.enclosure.source.design));
});
void test('dock rejects tampered identities, invalid dimensions, unsupported placements and fixed decks', async () => {
  const d = await two();
  const a = d.slots[0],
    b = d.slots[1],
    source = d.sources[0];
  assert.ok(a && b && source);
  for (const variant of [
    { ...b, id: a.id },
    { ...b, label: a.label },
    { ...b, orientation: 'rear' },
    { ...b, digest: 'x'.repeat(64) },
    { ...b, path: { face: 'front', distance: 0 } },
    { ...b, at: { ...b.at, x: 45 } },
  ]) {
    await assert.rejects(validateDock({ ...d, slots: [a, variant] }));
  }
  await assert.rejects(
    validateDock({ ...d, receiver: { ...d.receiver, loss: { ...d.receiver.loss, right: 38 } } }),
  );
  await assert.rejects(validateDock({ ...d, sources: [source, source] }));
  await assert.rejects(parseDock((await serializeDock(d)).replace('"Stick"', '"Wrong"')));
  await assert.rejects(parseDock('{"kind":"x","kind":"x"}'));
  await assert.rejects(pinEnclosure({ ...source.enclosure, mountingMode: 'cabinet-mounted' }));
  let touched = false;
  const bad = Object.defineProperty({ ...d }, 'label', {
    get() {
      touched = true;
      return 'bad';
    },
  });
  await assert.rejects(validateDock(bad));
  assert.equal(touched, false);
});
void test('a connected cable can catch a rail even when the controller clears it', async () => {
  const d = await two(),
    first = d.slots[0];
  assert.ok(first);
  const source = await enclosure();
  source.measurements.installation = {
    enclosureId: source.id,
    sourceSha256: source.source.sha256,
    datumLabel: source.datumLabel,
    allowance: 0,
    volumes: [
      {
        id: 'wire',
        label: 'USB bend',
        purpose: 'required-empty',
        role: 'cable-bend',
        state: 'measured',
        location: 'unrestricted',
        geometry: { kind: 'assembly-box', x: 2, y: 8, z: 4, width: 1, depth: 1, height: 1 },
      },
    ],
    supports: [],
  };
  const measured = await pinEnclosure(source);
  d.sources.push(measured);
  first.digest = measured.digest;
  d.obstacles.push({
    id: 'rail',
    label: 'Rail',
    box: { x: 2, y: 15, z: 4.25, width: 1, depth: 1, height: 1 },
  });
  first.cable = 'connected';
  const wired = inspectDock(await validateDock(d)).slots[0];
  assert.equal(wired?.path.find((c) => c.name === 'Rail')?.status, 'meets');
  assert.equal(wired?.access.find((c) => c.name === 'USB bend / Rail')?.status, 'meets');
  assert.equal(wired?.path.find((c) => c.name === 'USB bend / Rail')?.status, 'conflict');
  first.cable = 'disconnected';
  const unplugged = inspectDock(await validateDock(d)).slots[0];
  assert.ok(unplugged && !unplugged.path.some((c) => c.status === 'conflict'));
});
