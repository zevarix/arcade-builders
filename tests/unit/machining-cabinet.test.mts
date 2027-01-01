import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  defaultDesign,
  setMountingPlate,
  setRecessPocket,
  type Design,
} from '../../.build/editor/model.mjs';
import { setMountingHoles } from '../../.build/editor/edit-model.mjs';
import { newCabinet, validateCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  applyMachining,
  machiningTargets,
  stationSchedule,
} from '../../.build/editor/editor/machining-cabinet.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { machiningAudit } from '../../scripts/machining-audit.mts';
import { required } from '../tooling-helpers.mts';

const example = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));
const recess = (design: Design) =>
  setRecessPocket(design, 'stick', { diameter: 1.5, depth: 0.125 });

void test('Machining audit reproduces the complete preset, dual-slot and snapshot study', async () => {
  const report = await readFile(
    new URL('../../docs/HARDWARE-MACHINING-I.md', import.meta.url),
    'utf8',
  );
  assert.equal(await machiningAudit(), report.replaceAll('\r\n', '\n'));
});

void test('Player schedule rotates centers in the deck plane without deriving bores or guessing missing measurements', async () => {
  const c = await example('tmnt');
  const first = required(c.players?.stations[0]);
  const control = required(first.controls[0]);
  const angle = (required(first.angle) * Math.PI) / 180;
  assert.ok(angle > 0);
  const q = required(stationSchedule(c)[0]?.controls[0]);
  const dx = required(control.x),
    dy = required(control.up);
  assert.equal(q.x, required(first.x) + dx * Math.cos(angle) - dy * Math.sin(angle));
  assert.equal(q.y, required(first.up) + dx * Math.sin(angle) + dy * Math.cos(angle));
  assert.equal(q.diameter, control.diameter);
  assert.ok(!('hole' in q));
  const draft = structuredClone(c);
  required(draft.players?.stations[0]).angle = null;
  const unknown = required(stationSchedule(draft)[0]?.controls[0]);
  assert.equal(unknown.x, null);
  assert.equal(unknown.y, null);
  assert.deepEqual(machiningTargets(c), []);
  assert.deepEqual(machiningTargets(await newCabinet(true)), []);
});

void test('Only the chosen panel’s operations can change and a canceled preview cannot mutate it', async () => {
  const c = await newCabinet(true, defaultDesign());
  const t = required(machiningTargets(c)[0]);
  const before = structuredClone(c);
  const preview = recess(t.design);
  assert.deepEqual(c, before);
  assert.equal(await applyMachining(c, t, setRecessPocket(preview, 'stick', undefined)), c);
  const other = await newCabinet(true, t.design);
  await assert.rejects(applyMachining(other, t, preview), /Controller changed/);
  for (const mutate of [
    (d: Design) => {
      d.panel.thickness = 1;
    },
    (d: Design) => {
      required(d.parts[0]).x += 0.125;
    },
    (d: Design) => {
      required(d.parts[1]).hardwareProfileId = 'seimitsu-ps-14-g';
    },
    (d: Design) => {
      d.parts.reverse();
    },
  ]) {
    const draft = structuredClone(preview);
    mutate(draft);
    await assert.rejects(applyMachining(c, t, draft), /Only machining operations/);
  }
  const malformed = structuredClone(preview);
  required(malformed.parts[0]?.recess).depth = malformed.panel.thickness;
  await assert.rejects(applyMachining(c, t, malformed), /depth/);
  const next = await applyMachining(c, t, preview);
  await assert.rejects(applyMachining(next, t, preview), /Controller changed/);
  required(t.design.parts[0]).x += 0.5;
  await assert.rejects(applyMachining(c, t, preview), /Controller changed/);
  assert.deepEqual(c, before);
});

void test('Both slots can pin one identical case without sharing machining, evidence resets or lift settings', async () => {
  const source = await example('dock-32');
  const dock = required(source.mount).source;
  assert.equal(dock.kind, 'arcade-builders-dock');
  const box = sourceOf(dock, required(dock.slots[0]));
  const shared = await pinEnclosure({
    ...box,
    measurements: {
      ...box.measurements,
      layers: {
        sourceSha256: box.source.sha256,
        slabInterpretation: 'structural-slab',
        construction: 'unknown',
        slabMaterial: 'wood',
        above: [],
        below: [],
        clamps: [],
      },
    },
  });
  const mount = await mountSource(
    {
      ...dock,
      sources: [shared],
      slots: dock.slots.map((s) => ({
        ...s,
        digest: shared.digest,
        retained: 'yes',
        cable: 'connected',
      })),
    },
    source.shell,
  );
  mount.support = 'measured';
  mount.restraint = 'secured';
  mount.slots = mount.slots.map(() => ({ service: 'removed', lift: 'vertical', distance: 4 }));
  const c = await validateCabinet({ ...source, mount });
  const pins = machiningTargets(c);
  const [first, second] = pins;
  assert.ok(first && second);
  assert.equal(first.revision, second.revision);
  assert.notEqual(first.id, second.id);
  const stale = required(machiningTargets(source)[0]);
  assert.equal(stale.revision, first.revision);
  await assert.rejects(applyMachining(c, stale, recess(stale.design)), /Controller changed/);
  for (const [i, t] of pins.entries()) {
    const result = await applyMachining(c, t, recess(t.design));
    const revised = required(result.mount);
    const now = revised.source;
    assert.equal(now.kind, 'arcade-builders-dock');
    assert.equal(now.sources.length, 2);
    const slot = required(now.slots[i]);
    assert.equal(slot.path, null);
    assert.equal(slot.retained, 'unknown');
    assert.equal(slot.cable, 'unknown');
    assert.equal(revised.support, 'unknown');
    assert.equal(revised.restraint, 'unknown');
    assert.equal(sourceOf(now, slot).measurements.layers, null);
    assert.deepEqual(sourceOf(now, required(now.slots[1 - i])), shared.enclosure);
    assert.deepEqual(revised.slots[1 - i], mount.slots[1 - i]);
    assert.deepEqual(revised.slots[i], { service: 'unknown', lift: 'source', distance: null });
    assert.deepEqual(machiningTargets(result)[1 - i], pins[1 - i]);
    assert.deepEqual(machiningTargets(c), pins);
  }
});

void test('A fixed enclosure accepts independent openings, rotated plate and blind and through fasteners', async () => {
  const design = defaultDesign();
  const c = await example('dock');
  const source = await current(
    await createEnclosure(
      {
        id: 'fixed',
        label: 'Fixed deck',
        mountingMode: 'cabinet-mounted',
        accessStrategy: 'hinged-top',
        datumLabel: 'Rear corner',
        body: { kind: 'cabinet-provided' },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
      },
      design,
    ),
  );
  const mounted = await validateCabinet({ ...c, mount: await mountSource(source, c.shell) });
  const t = required(machiningTargets(mounted)[0]);
  const measured = setMountingHoles(
    setMountingPlate(t.design, 'stick', {
      width: 2,
      depth: 2,
      offsetX: 0,
      offsetY: 0,
      angle: 45,
      thickness: 0.125,
    }),
    'stick',
    [
      { kind: 'blind', diameter: 0.125, depth: 0.25, offsetX: 1, offsetY: 0 },
      { kind: 'through', diameter: 0.125, offsetX: -1, offsetY: 0 },
    ],
  );
  required(measured.parts[0]).hole = 1;
  const result = await applyMachining(mounted, t, measured);
  const after = required(machiningTargets(result)[0]);
  assert.deepEqual(after.design, measured);
  assert.notEqual(after.revision, t.revision);
  assert.deepEqual(t.design, design);
  assert.deepEqual(result.mount?.at, mounted.mount?.at);
});
