import { emptyEquipment, newModule } from '../../.build/editor/editor/equipment-model.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { newDock, newSlot, margins, pinEnclosure } from '../../.build/editor/editor/dock-model.mjs';
import {
  newCabinet,
  inspectShell,
  cabinetCodec,
  setPitch,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import {
  fitMount,
  matchLedge,
  transform,
  installedMotion,
  inspectPath,
} from '../../.build/editor/editor/mount-fit.mjs';
import { positioned } from '../../.build/editor/editor/enclosure-service.mjs';
import { required } from '../tooling-helpers.mts';
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b);
async function deck(angle = 0, fixed = true) {
  const base = await createEnclosure(
    {
      id: 'deck',
      label: 'Deck',
      datumLabel: 'Rear corner',
      mountingMode: fixed ? 'cabinet-mounted' : 'dockable',
      accessStrategy: 'hinged-top',
      body: fixed
        ? { kind: 'cabinet-provided' }
        : {
            kind: 'rectangular',
            width: 18,
            depth: 12,
            rearTop: 3,
            frontTop: 3,
            wallThickness: null,
            baseThickness: null,
            usableInterior: null,
          },
      pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 - 12 * Math.sin((angle * Math.PI) / 180) },
    },
    defaultDesign(),
  );
  return current(base);
}
async function pair(beta = 0) {
  const dock = newDock();
  dock.receiver = {
    datum: 'Shelf',
    width: 37,
    depth: 12,
    height: 5,
    loss: { ...margins(0), left: 0.0625, right: 0.0625 },
    gap: { ...margins(0), left: 0.125, right: 0.125 },
    between: 0.25,
  };
  for (const [i, x] of [0.1875, 18.5].entries()) {
    const source = await pinEnclosure(await deck(i ? beta : 0, false));
    if (!dock.sources.some((s) => s.digest === source.digest)) dock.sources.push(source);
    const slot = newSlot(i ? 'Right' : 'Left', source.digest);
    slot.at.x = x;
    slot.growth = { ...margins(0), right: 0.0625 };
    slot.path = { face: 'top', distance: 8 };
    dock.slots.push(slot);
  }
  return dock;
}
void test('installed angles, hand datums and slab normals compose once', async () => {
  const c = await newCabinet(true);
  for (const [alpha, beta, total] of [
    [7.125, 0, 7.125],
    [4.125, 3, 7.125],
    [7.125, 3, 10.125],
  ] as const) {
    const shell = setPitch(c.shell, alpha);
    const mount = await mountSource(await deck(beta), shell);
    const fit = required(fitMount(shell, { ...mount, target: 7.125 }));
    const item = required(fit.items[0]);
    near(required(item.pitch), total);
    near(required(fit.suggestion), 7.125 - beta);
    const a = required(item.rear),
      b = required(item.front);
    near(a - b, 12 * Math.sin((total * Math.PI) / 180));
    assert.equal(item.finished, false);
    assert.ok(item.unknown.some((v) => /stick|lever|grip/i.test(v)));
    const vertices = required(item.solids.find((s) => s.id === '@panel')).points;
    const p = required(vertices[0]),
      q = required(vertices[4]),
      r = required(vertices[3]);
    near(Math.hypot(p.y - q.y, p.z - q.z), 0.75);
    near(Math.hypot(p.y - r.y, p.z - r.z), 12);
    near((q.z - p.z) * (r.z - p.z) + (q.y - p.y) * (r.y - p.y), 0);
  }
});
void test('dual dock losses, actual faces, unknown allowances, rail and shared targets', async () => {
  const c = await newCabinet(true),
    dock = await pair(3);
  const m = await mountSource(dock, c.shell);
  const fit = required(fitMount(c.shell, { ...m, target: 7.125 }));
  assert.equal(fit.incompatible, true);
  assert.equal(fit.suggestion, null);
  near(required(fit.width.available), 36.875);
  near(required(fit.width.needed), 36.625);
  near(required(fit.width.spare), 0.25);
  const rail = required(fitMount(c.shell, { ...m, rightRail: 0.5 }));
  near(required(rail.width.spare), -0.25);
  near(required(rail.width.right), -0.125);
  required(dock.slots[1]).growth.right = null;
  assert.equal(fitMount(c.shell, await mountSource(dock, c.shell))?.width.spare, null);
  const first = required(fit.items[0]);
  const up = required(first.remove);
  assert.ok(up.kind === 'translation' && up.dy > 0);
  const vertical = required(
    fitMount(c.shell, {
      ...m,
      slots: m.slots.map((o) => ({ ...o, lift: 'vertical', distance: 8 })),
    })?.items[0]?.remove,
  );
  assert.ok(vertical.kind === 'translation' && vertical.dy === 0 && vertical.dz === 8);
});
void test('hinges use the installed pivot and continuous intermediate extrema', () => {
  const a = 7.125,
    origin = { x: 0, y: 0, z: 0 },
    point = transform(origin, a, { x: 3, y: 12, z: 0 });
  const hinge = installedMotion(origin, a, {
    kind: 'hinge',
    axis: 'x',
    style: 'continuous',
    pivotY: 0,
    pivotZ: 0,
    openDegrees: 90,
    stopDegrees: 90,
  });
  const mid = positioned(point, hinge, 0.5);
  assert.ok(Math.abs(mid.y - 9.47) < 0.01 && Math.abs(mid.z - 7.37) < 0.01);
  const zone = { min: { x: 2.9, y: 8.4, z: 8.4 }, max: { x: 3.1, y: 8.6, z: 8.6 } };
  const hit = inspectPath(
    [point],
    hinge,
    (b) =>
      b.min.y < zone.max.y && b.max.y > zone.min.y && b.min.z < zone.max.z && b.max.z > zone.min.z,
  );
  assert.ok(hit !== null && hit > 0 && hit < 1);
  const straight = inspectPath(
    [{ x: 0, y: 0, z: 0 }],
    { kind: 'translation', dx: 0, dy: 10, dz: 0 },
    (b) => b.min.y < 5.01 && b.max.y > 4.99,
  );
  assert.ok(straight !== null && straight > 0 && straight < 1);
});
void test('mount snapshots are explicit, tamper evident and portable alongside old shell files', async () => {
  const c = await newCabinet(true);
  const m = await mountSource(await pair(), c.shell);
  const doc = { ...c, schemaVersion: 2 as const, mount: m };
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(c)), c);
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(doc)), doc);
  for (const patch of [
    { digest: 'bad' },
    { at: { x: 1, y: 2, z: null } },
    { slots: [] },
    { target: 90 },
    { source: { ...m.source, label: 'new' } },
  ])
    await assert.rejects(cabinetCodec.parse(JSON.stringify({ ...doc, mount: { ...m, ...patch } })));
  await assert.rejects(mountSource(await deck(0, false), c.shell));
  assert.equal(fitMount({ ...c.shell, front: null }, m), null);
});
void test('matching the seat preserves rigid dimensions and reports a wide supported fixed deck', async () => {
  const c = await newCabinet(true),
    shell = matchLedge({ ...c.shell, width: 16 }, 12, 7.125);
  near(required(inspectShell(shell).length), 12);
  near(required(shell.run), 12 * Math.cos((7.125 * Math.PI) / 180));
  const m = await mountSource(await deck(), shell);
  const fit = required(fitMount(shell, { ...m, support: 'measured', at: { ...m.at, z: 1 } }));
  near(required(fit.width.left), -1.75);
  near(required(fit.width.right), -1.75);
  near(required(fit.front), 0);
  assert.equal(fit.items[0]?.remove, null);
  assert.throws(() => matchLedge(shell, 0, 7));
  assert.throws(() => matchLedge(shell, 12, 90));
});
void test('a fixed release zone, a neighbor and an overhead stop stay in cabinet coordinates during extraction', async () => {
  const c = await newCabinet(true),
    dock = await pair(),
    s = required(dock.slots[0]);
  s.release = { x: 2, y: 1, z: 4, width: 0.5, depth: 0.5, height: 0.5 };
  s.cable = 'connected';
  s.path = { face: 'right', distance: 38 };
  const shell = setPitch(c.shell, 0),
    m = await mountSource(dock, shell);
  m.obstacles.push(
    { label: 'Catch', box: { x: 2.9, y: 17, z: 40, width: 0.2, depth: 0.2, height: 0.2 } },
    { label: 'Stop', box: { x: 4, y: 20, z: 42, width: 0.3, depth: 0.4, height: 0.2 } },
  );
  const item = required(fitMount(shell, m)?.items[0]);
  assert.ok(item.hits.some((h) => h.part === 'release space' && h.target === 'Catch'));
  assert.ok(item.hits.some((h) => h.action === 'remove' && h.target === 'Right'));
  assert.ok(item.unknown.some((s) => s.includes('Connected cable')));
  const lift = required(
    fitMount(shell, { ...m, slots: m.slots.map((p) => ({ ...p, lift: 'vertical', distance: 8 })) })
      ?.items[0],
  );
  assert.ok(
    lift.hits.some(
      (h) => h.action === 'remove' && h.target === 'Stop' && h.fraction > 0 && h.fraction < 1,
    ),
  );
  assert.equal(
    lift.hits.some((h) => h.action === 'remove' && h.target === 'Right'),
    false,
  );
});

void test('equipment catches a lid between clear endpoints and a separate dock extraction', async () => {
  const shell = setPitch((await newCabinet(true)).shell, 0);
  const source = structuredClone(await deck());
  source.measurements.installation = {
    enclosureId: source.id,
    sourceSha256: source.source.sha256,
    datumLabel: source.datumLabel,
    allowance: 0,
    volumes: [],
    supports: [],
  };
  source.measurements.service = {
    bindings: [],
    closedSupportIds: [],
    motion: {
      kind: 'hinge',
      axis: 'x',
      style: 'continuous',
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
  const e = emptyEquipment(),
    sound = newModule('audio');
  e.modules.push(sound);
  // Pivot at Y 16 and Z 39.75. The thin speaker crosses the diagonal sweep,
  // well above the seated slab and forward of the fully open slab.
  sound.body = { width: 1, height: 0.3, depth: 0.3, x: 19, y: 24.15, z: 47.75, tilt: 0 };
  const fixed = await mountSource(source, shell);
  const fit = required(fitMount(shell, fixed, e));
  const hits = inspectEquipment(shell, e, fit).filter(
    (r) => r.label.includes('Audio') && r.station === 0,
  );
  assert.ok(
    hits.some(
      (r) => r.action === 'lid' && r.fraction !== undefined && r.fraction > 0 && r.fraction < 1,
    ),
  );
  assert.ok(!hits.some((r) => r.action === 'seated'));
  const dock = await mountSource(await pair(), shell);
  for (const slot of dock.slots) {
    slot.lift = 'vertical';
    slot.distance = 8;
  }
  sound.body = { width: 0.3, height: 0.2, depth: 0.3, x: 4.15, y: 20.3, z: 42.1, tilt: 0 };
  const moving = required(fitMount(shell, dock, e));
  assert.ok(
    inspectEquipment(shell, e, moving).some(
      (r) =>
        r.label.includes('Audio') &&
        r.station === 0 &&
        r.action === 'remove' &&
        r.fraction !== undefined &&
        r.fraction > 0 &&
        r.fraction < 1,
    ),
  );
});
