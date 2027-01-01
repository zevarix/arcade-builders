import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  createEnclosure,
  parseEnclosure,
  rebindEnclosure,
  serializeEnclosure,
} from '../../.build/editor/editor/enclosure-model.mjs';
import {
  parseEnclosureFile,
  previewEnclosureUpgrade,
  previewMeasurementChange,
  serializeMeasuredEnclosure,
  validateMeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import { createMeasuredDraftStore } from '../../.build/editor/editor/enclosure-measurement-storage.mjs';

const fixture = (version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 = 11) =>
  createEnclosure(
    {
      id: 'deck-1',
      label: 'Serviceable top',
      mountingMode: 'cabinet-mounted',
      accessStrategy: 'hinged-top',
      datumLabel: 'Cabinet base',
      body: { kind: 'cabinet-provided' },
      pose: { x: 0, y: 1, zRear: 5, zFront: 5 },
    },
    normalizeDesign({ ...defaultDesign(), version }),
  );

async function measured() {
  const before = await fixture();
  const { after } = await previewEnclosureUpgrade(before);
  const sourceSha256 = before.source.sha256;
  const layers = {
    sourceSha256,
    slabInterpretation: 'structural-slab',
    construction: 'parallel-contiguous',
    slabMaterial: 'wood',
    above: [
      {
        id: 'cover',
        label: 'Clear overlay',
        role: 'clear-cover',
        thickness: 0.0625,
        coverage: { kind: 'full' },
      },
    ],
    below: [],
    clamps: [],
  };
  const installation = {
    enclosureId: before.id,
    sourceSha256,
    datumLabel: before.datumLabel,
    allowance: 0,
    supports: [],
    volumes: [
      {
        id: 'lip',
        label: 'Cabinet lip',
        role: 'fixed-obstruction',
        purpose: 'occupied',
        location: 'unrestricted',
        state: 'measured',
        geometry: {
          kind: 'assembly-box',
          x: 3,
          y: 6.4,
          z: 10.4,
          width: 1,
          depth: 0.2,
          height: 0.2,
        },
      },
    ],
  };
  const service = {
    bindings: [{ id: 'lip', role: 'fixed' }],
    closedSupportIds: [],
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 1,
      pivotZ: 5,
      openDegrees: 90,
      stopDegrees: 100,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'unknown' },
  };
  return validateMeasuredEnclosure({
    ...after,
    measurements: { ...after.measurements, layers, installation, service },
  });
}

void test('v1 remains v1 until previewed for a separate v2 save across all panel versions', async () => {
  for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const) {
    const original = await fixture(version),
      raw = await serializeEnclosure(original);
    assert.deepEqual(await parseEnclosureFile(raw), original);
    const { before, after } = await previewEnclosureUpgrade(original);
    assert.deepEqual(before, original);
    assert.equal(after.schemaVersion, 2);
    assert.deepEqual(after.source, original.source);
    assert.equal(after.measurements.layers, null);
    assert.equal(after.measurements.installation, null);
    assert.equal(after.measurements.service, null);
    assert.match(after.measurements.contextSha256, /^[0-9a-f]{64}$/);
    const saved = await serializeMeasuredEnclosure(after);
    await assert.rejects(parseEnclosure(saved));
    await assert.rejects(validateMeasuredEnclosure(original));
    assert.deepEqual(await parseEnclosureFile(saved), after);
    assert.equal(await serializeEnclosure(original), raw);
  }
});
void test('the nested measured document is immutable, deterministic and stores only one installation', async () => {
  const doc = await measured(),
    text = await serializeMeasuredEnclosure(doc);
  assert.ok(Object.isFrozen(doc.measurements.installation?.volumes[0]));
  assert.equal(text.match(/"installation":/g)?.length, 1);
  assert.equal(text.includes('"sweep":'), false);
  assert.deepEqual(await parseEnclosureFile(text), doc);
  assert.equal(await serializeMeasuredEnclosure(doc), text);
  const source = structuredClone(doc);
  const pending = validateMeasuredEnclosure(source);
  source.measurements.installation?.volumes.splice(0);
  assert.deepEqual(await pending, doc);
});
void test('a changed context requires review, including rebind to a different panel', async () => {
  const old = await measured();
  const base = await fixture();
  const rebound = await rebindEnclosure(
    base,
    normalizeDesign({ ...base.source.design, panel: { ...base.source.design.panel, width: 25 } }),
  );
  for (const change of [
    { datumLabel: 'New' },
    { pose: null },
    { body: { kind: 'unknown' } as const },
    { accessStrategy: 'removable-top' as const },
    { source: rebound.source },
  ]) {
    await assert.rejects(validateMeasuredEnclosure({ ...old, ...change }), /context/i);
    const review = await previewMeasurementChange(old, { ...base, ...change });
    assert.deepEqual(review.before, old);
    assert.deepEqual(review.reset, ['layers', 'installation', 'service']);
    assert.equal(review.after.measurements.service, null);
    assert.equal(review.after.measurements.installation, null);
    assert.equal(review.after.measurements.layers, null);
    assert.notEqual(review.after.measurements.contextSha256, old.measurements.contextSha256);
  }
  const renamed = await previewMeasurementChange(old, { ...base, label: 'New name' });
  assert.deepEqual(renamed.reset, []);
  assert.deepEqual(renamed.after.measurements, old.measurements);
  await assert.rejects(previewMeasurementChange(old, { ...base, id: 'other' }));
});
void test('invalid nested evidence and unrecognized or duplicated fields cannot enter v2', async () => {
  const doc = await measured(),
    m = doc.measurements;
  for (const patch of [
    { layers: { ...m.layers, above: [{}] } },
    { installation: { ...m.installation, sourceSha256: 'x' } },
    { installation: null },
    { service: { ...m.service, bindings: [] } },
    { service: { ...m.service, installation: m.installation } },
    { sweep: [] },
    { contextSha256: '0'.repeat(64) },
  ])
    await assert.rejects(validateMeasuredEnclosure({ ...doc, measurements: { ...m, ...patch } }));
  await assert.rejects(
    validateMeasuredEnclosure({ ...doc, source: { ...doc.source, sha256: 'a'.repeat(64) } }),
  );
  await assert.rejects(validateMeasuredEnclosure({ ...doc, schemaVersion: 3 }));
  await assert.rejects(validateMeasuredEnclosure({ ...doc, derived: {} }));
  const text = await serializeMeasuredEnclosure(doc);
  await assert.rejects(
    parseEnclosureFile(text.replace('"layers":', '"layers":null,"layers":')),
    /duplicate/i,
  );
  await assert.rejects(parseEnclosureFile(' '.repeat(2 * 1024 * 1024) + text), /limit/);
  await assert.rejects(
    parseEnclosureFile(text.replace('Cabinet lip', 'é'.repeat(1024 * 1024))),
    /limit/,
  );
  let invoked = false;
  const dangerous = {
    ...m,
    get service() {
      invoked = true;
      return null;
    },
  };
  await assert.rejects(validateMeasuredEnclosure({ ...doc, measurements: dangerous }));
  assert.equal(invoked, false);
});
void test('v2 recovery rejects stale, corrupt and wrong-version saves and preserves snapshots on failed writes', async () => {
  const doc = await measured(),
    original = await fixture();
  let raw: string | undefined,
    full = false;
  const store = createMeasuredDraftStore({
    read: () => Promise.resolve(raw),
    commit: (expected, next) => {
      assert.equal(raw, expected);
      if (full) return Promise.reject(Error('quota exceeded'));
      raw = next;
      return Promise.resolve();
    },
  });
  const a = await store.save(0, doc);
  const preserved = raw;
  full = true;
  await assert.rejects(store.save(1, { ...doc, label: 'B' }), /quota/);
  assert.equal(raw, preserved);
  full = false;
  await assert.rejects(store.save(0, doc), /another tab/);
  assert.deepEqual(await store.read(), a);
  const b = await store.save(1, { ...doc, label: 'B' });
  assert.deepEqual(b.recovery, [{ id: 1, document: doc }]);
  const restored = await store.restore(2, 1);
  assert.deepEqual(restored.active, doc);
  assert.equal(restored.recovery[1]?.document.label, 'B');
  raw = JSON.stringify({
    version: 1,
    generation: 1,
    active: await serializeEnclosure(original),
    recovery: [],
  });
  const wrongVersion = raw;
  await assert.rejects(store.read());
  await assert.rejects(store.save(1, doc));
  assert.equal(raw, wrongVersion);
  raw = JSON.stringify({
    version: 1,
    generation: 2,
    active: await serializeMeasuredEnclosure(doc),
    recovery: [{ id: 1, document: await serializeEnclosure(original) }],
  });
  const mixed = raw;
  await assert.rejects(store.read());
  await assert.rejects(store.restore(2, 1));
  assert.equal(raw, mixed);
  raw = 'broken';
  await assert.rejects(store.save(0, doc));
  assert.equal(raw, 'broken');
});

void test('v2 accepts an exact 2 MiB portable file and rejects one extra byte', async () => {
  const doc = await measured();
  const raw = await serializeMeasuredEnclosure(doc);
  const exact = raw + ' '.repeat(2 * 1024 * 1024 - new TextEncoder().encode(raw).length);
  assert.deepEqual(await parseEnclosureFile(exact), doc);
  await assert.rejects(parseEnclosureFile(exact + ' '), /limit/);
});

void test('a published fight stick retains its panel and CAD through upgrade and portable reload', async () => {
  const source: unknown = JSON.parse(
    await readFile(new URL('../../examples/fight-stick.json', import.meta.url), 'utf8'),
  );
  const panel = normalizeDesign(source);
  const original = await rebindEnclosure(await fixture(), panel);
  const cad = buildDxfPackage(original.source.design, 'mm');
  const { after } = await previewEnclosureUpgrade(original);
  const imported = await parseEnclosureFile(await serializeMeasuredEnclosure(after));
  assert.equal(imported.schemaVersion, 2);
  assert.deepEqual(imported.source.design, panel);
  assert.deepEqual(buildDxfPackage(imported.source.design, 'mm'), cad);
});
