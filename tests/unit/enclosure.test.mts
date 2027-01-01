import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import type { Design } from '../../.build/editor/model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import {
  createEnclosure,
  parseEnclosure,
  rebindEnclosure,
  serializeEnclosure,
  validateEnclosure,
} from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureFields } from '../../.build/editor/editor/enclosure-model.mjs';
import { dxfExample } from '../dxf-fixture.mts';

const fields: EnclosureFields = {
  id: 'assembly-1',
  label: 'Portable enclosure',
  mountingMode: 'portable',
  accessStrategy: 'hinged-top',
  datumLabel: 'Rigid bottom',
  body: {
    kind: 'rectangular',
    width: 20,
    depth: 13,
    rearTop: 4,
    frontTop: 3,
    wallThickness: null,
    baseThickness: null,
    usableInterior: null,
  },
  pose: { x: 1, y: 0.5, zRear: 4.75, zFront: 3.75 },
};
const base = () => normalizeDesign(defaultDesign());
const imageDesign = () =>
  normalizeDesign({
    ...base(),
    version: 11,
    panelImage: {
      id: 'a'.repeat(64),
      pixelWidth: 100,
      pixelHeight: 100,
      x: 2,
      y: 3,
      width: 2,
      angle: 0,
      opacity: 1,
    },
  });
function reversed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reversed);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([key, child]) => [key, reversed(child)]),
    );
  return value;
}

void test('independent assembly snapshots roundtrip all panel versions without changing the source', async () => {
  for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const) {
    const design = normalizeDesign({ ...base(), version });
    const before = structuredClone(design);
    const assembly = await createEnclosure(fields, design);
    assert.equal(assembly.kind, 'arcade-builders-enclosure');
    assert.equal(assembly.schemaVersion, 1);
    assert.equal(assembly.source.version, version);
    assert.match(assembly.source.sha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(assembly.source.design, before);
    assert.deepEqual(await parseEnclosure(await serializeEnclosure(assembly)), assembly);
    assert.deepEqual(design, before);
    assert.throws(() => normalizeDesign(assembly));
  }
});

void test('canonical source identity is stable under key ordering and retains image references without image bytes', async () => {
  const design = imageDesign();
  const enclosure = await createEnclosure(fields, design);
  assert.equal(
    enclosure.source.sha256,
    'd823f2d41b670dc4f3a5ffdb483bd28a619e8d13a07bb07d18a7c85a9cb7b4dc',
  );
  const ordered = await parseEnclosure(JSON.stringify(reversed(enclosure)));
  assert.deepEqual(ordered, enclosure);
  assert.deepEqual(ordered.source.design.panelImage, design.panelImage);
  const reordered = await createEnclosure(
    fields,
    normalizeDesign({ ...design, parts: [...design.parts].reverse() }),
  );
  assert.notEqual(reordered.source.sha256, enclosure.source.sha256);
});

void test('published examples and feature-rich CAD design retain exact normalized geometry and exports', async () => {
  const examples = [
    'fight-stick.json',
    'ps5-two-player.json',
    'switch-2-two-player.json',
    'xbox-series-two-player.json',
  ];
  for (const filename of examples) {
    const design = normalizeDesign(
      JSON.parse(
        await readFile(new URL('../../examples/' + filename, import.meta.url), 'utf8'),
      ) as unknown,
    );
    assert.deepEqual((await createEnclosure(fields, design)).source.design, design);
  }
  const design = dxfExample(),
    cad = buildDxfPackage(design, 'mm');
  const enclosure = await createEnclosure(fields, normalizeDesign(design));
  assert.deepEqual(buildDxfPackage(enclosure.source.design, 'mm'), cad);
  assert.deepEqual(buildDxfPackage(design, 'mm'), cad);
});

void test('frozen snapshots are independent and explicit rebind keeps body and pose unchanged', async () => {
  const design = base(),
    enclosure = await createEnclosure(fields, design);
  const before = structuredClone(enclosure);
  design.panel.width = 22;
  assert.equal(enclosure.source.design.panel.width, before.source.design.panel.width);
  assert.ok(Object.isFrozen(enclosure.source.design));
  assert.ok(Object.isFrozen(enclosure.source.design.panel));
  assert.ok(Object.isFrozen(enclosure.source.design.parts));
  assert.throws(() => {
    enclosure.source.design.panel.width = 23;
  }, TypeError);
  const next = await rebindEnclosure(enclosure, normalizeDesign(design));
  assert.notEqual(next.source.sha256, enclosure.source.sha256);
  assert.equal(next.source.design.panel.width, 22);
  assert.deepEqual(next.body, enclosure.body);
  assert.deepEqual(next.pose, enclosure.pose);
  assert.deepEqual(enclosure, before);
});

void test('portable, dockable and cabinet-mounted configurations retain distinct unknown and cabinet-provided body states', async () => {
  const portable = await createEnclosure(
    { ...fields, body: { kind: 'unknown' }, pose: null },
    base(),
  );
  assert.deepEqual(portable.body, { kind: 'unknown' });
  assert.equal(portable.pose, null);
  const dockable = await createEnclosure(
    { ...fields, mountingMode: 'dockable', accessStrategy: 'removable-top' },
    base(),
  );
  assert.equal(dockable.mountingMode, 'dockable');
  const cabinet = await createEnclosure(
    { ...fields, mountingMode: 'cabinet-mounted', body: { kind: 'cabinet-provided' }, pose: null },
    base(),
  );
  assert.deepEqual(cabinet.body, { kind: 'cabinet-provided' });
  assert.equal(cabinet.accessStrategy, 'hinged-top');
  await assert.rejects(createEnclosure({ ...fields, body: { kind: 'cabinet-provided' } }, base()));
});

void test('measured rectangular stock and interior are explicit, bounded and consistent with the sloping exterior', async () => {
  const body = {
    kind: 'rectangular',
    width: 20,
    depth: 13,
    rearTop: 4,
    frontTop: 3,
    wallThickness: 0.5,
    baseThickness: 0.5,
    usableInterior: { x: 0.5, y: 0.5, z: 0.5, width: 19, depth: 12, height: 2.5 },
  } as const;
  const enclosure = await createEnclosure({ ...fields, body }, base());
  assert.deepEqual(enclosure.body, body);
  for (const invalid of [
    { ...body, width: 0 },
    { ...body, rearTop: Infinity },
    { ...body, wallThickness: 7 },
    { ...body, baseThickness: 3 },
    { ...body, usableInterior: { ...body.usableInterior, x: 0 } },
    { ...body, usableInterior: { ...body.usableInterior, height: 4 } },
    { ...body, usableInterior: { ...body.usableInterior, depth: 14 } },
  ])
    await assert.rejects(createEnclosure({ ...fields, body: invalid }, base()));
});

void test('pose rejects nonfinite and impossible slopes, preserving independently measured cases and offsets', async () => {
  for (const h of [0, 1, -1]) {
    const pose = { x: 2, y: -3, zRear: 5, zFront: 5 - h };
    const enclosure = await createEnclosure({ ...fields, pose }, base());
    assert.deepEqual(enclosure.pose, pose);
    assert.deepEqual(enclosure.body, fields.body);
  }
  for (const pose of [
    { x: NaN, y: 0, zRear: 5, zFront: 4 },
    { x: 121, y: 0, zRear: 5, zFront: 4 },
    { x: 0, y: 0, zRear: 12, zFront: 0 },
    { x: 0, y: 0, zRear: 0, zFront: 13 },
  ])
    await assert.rejects(createEnclosure({ ...fields, pose }, base()));
});

void test('strict imports reject unknown fields, wrong versions, digest tampering and invalid nested geometry', async () => {
  const doc = await createEnclosure(fields, base());
  for (const bad of [
    { ...doc, kind: 'arcade-builders-dock' },
    { ...doc, schemaVersion: 2 },
    { ...doc, id: 'bad id' },
    { ...doc, label: '  ' },
    { ...doc, datumLabel: 'bad\nlabel' },
    { ...doc, mountingMode: 'cabinet' },
    { ...doc, accessStrategy: 'automatic' },
    { ...doc, unmodeled: 1 },
    { ...doc, source: { ...doc.source, version: 2 } },
    { ...doc, source: { ...doc.source, sha256: '0'.repeat(64) } },
    {
      ...doc,
      source: {
        ...doc.source,
        design: { ...doc.source.design, panel: { ...doc.source.design.panel, unknownGeometry: 1 } },
      },
    },
    { ...doc, body: { ...doc.body, bevel: 1 } },
    { ...doc, pose: { ...doc.pose, yaw: 5 } },
    {
      ...doc,
      source: {
        ...doc.source,
        design: {
          ...doc.source.design,
          parts: [...doc.source.design.parts, ...doc.source.design.parts],
        },
      },
    },
  ])
    await assert.rejects(validateEnclosure(bad));
  await assert.rejects(parseEnclosure('{'));
  await assert.rejects(
    parseEnclosure(
      JSON.stringify(doc).replace('"schemaVersion":1', '"schemaVersion":2,"schemaVersion":1'),
    ),
  );
  await assert.rejects(
    parseEnclosure(
      JSON.stringify(doc).replace('"id":"assembly-1"', '"id":"invalid","\\u0069d":"assembly-1"'),
    ),
  );
});

void test('bounded JSON rejects oversized, deeply nested, cyclic and non-JSON objects before snapshot construction', async () => {
  const doc = await createEnclosure(fields, base());
  await assert.rejects(parseEnclosure(' '.repeat(2 * 1024 * 1024 + 1)));
  await assert.rejects(parseEnclosure('['.repeat(80) + '0' + ']'.repeat(80)));
  const cyclic: Record<string, unknown> = { ...doc };
  cyclic['cycle'] = cyclic;
  await assert.rejects(validateEnclosure(cyclic));
  await assert.rejects(
    validateEnclosure({ ...doc, body: { kind: 'unknown', extra: 'a'.repeat(1024 * 1024 * 3) } }),
  );
  await assert.rejects(validateEnclosure({ ...doc, extra: new Date() }));
  const getter = { ...doc };
  Object.defineProperty(getter, 'label', {
    get: () => {
      throw Error('unexpected accessor');
    },
    enumerable: true,
  });
  await assert.rejects(validateEnclosure(getter), /JSON|property|object/i);
  const sparse = Array<Design['parts'][number]>(2);
  await assert.rejects(createEnclosure(fields, { ...base(), parts: sparse }));
});
