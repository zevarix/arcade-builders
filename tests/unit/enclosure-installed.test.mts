import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPart, defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  createEnclosure,
  serializeEnclosure,
  parseEnclosure,
} from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureDocument } from '../../.build/editor/editor/enclosure-model.mjs';
import { analyzeInstalledGeometry } from '../../.build/editor/editor/enclosure-installed.mjs';
import type {
  InstalledPlan,
  Volume,
  Support,
} from '../../.build/editor/editor/enclosure-installed.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';

async function fixture(slope = false, pose = true, interior = true): Promise<EnclosureDocument> {
  const base = defaultDesign();
  const design = normalizeDesign({
    ...base,
    version: 11,
    panel: { ...base.panel, width: 18, depth: 12, thickness: 0.75 },
    parts: [
      {
        ...createPart('stick', 'stick', 4, 4, 'Measured stick'),
        underside: { width: 2, depth: 4, offsetX: 1, offsetY: -1, height: 2 },
      },
      {
        ...createPart('button', 'button', 10, 4, 'Unknown height'),
        underside: { width: 2, depth: 2, offsetX: 0, offsetY: 0, height: null },
      },
      createPart('button', 'other', 14, 4, 'No underside measurement'),
    ],
    groups: [],
  });
  return createEnclosure(
    {
      id: 'case',
      label: 'Measured case',
      mountingMode: 'portable',
      accessStrategy: 'hinged-top',
      datumLabel: 'Rigid bottom',
      body: {
        kind: 'rectangular',
        width: 20,
        depth: 14,
        rearTop: 7,
        frontTop: 7,
        wallThickness: 0.5,
        baseThickness: 0.5,
        usableInterior: interior
          ? { x: 0.5, y: 0.5, z: 0.5, width: 19, depth: 13, height: 5.5 }
          : null,
      },
      pose: pose ? { x: 1, y: 1, zRear: 6, zFront: slope ? 5 : 6 } : null,
    },
    design,
  );
}
function plan(doc: EnclosureDocument): InstalledPlan {
  return {
    enclosureId: doc.id,
    sourceSha256: doc.source.sha256,
    datumLabel: doc.datumLabel,
    allowance: 0.25,
    volumes: [],
    supports: [],
  };
}
function box(id: string, purpose: Volume['purpose'], x: number, y = 2, z = 2): Volume {
  return {
    id,
    label: id,
    purpose,
    role: purpose === 'occupied' ? 'installed-part' : 'service',
    state: 'measured',
    location: 'inside',
    geometry: { kind: 'assembly-box', x, y, z, width: 1, depth: 1, height: 1 },
  };
}
const contact: Support = {
  id: 'ledge',
  label: 'Rigid ledge',
  kind: 'hard-contact',
  state: 'measured',
  role: 'load-bearing',
  axis: 'z',
  datum: { plane: 0, u: 0, v: 0, width: 2, depth: 2 },
  mating: { plane: 0, u: 1, v: 1, width: 2, depth: 2 },
};
const pad: Support = {
  id: 'pad',
  label: 'Rubber pad',
  kind: 'pad',
  state: 'measured',
  presence: 'installed',
  thickness: 0.25,
  compression: null,
};

void test('all eight corners follow the measured sloped panel frame; source reference stays separate', async () => {
  const doc = await fixture(true);
  const before = await serializeEnclosure(doc);
  const cad = buildDxfPackage(doc.source.design, 'in');
  const volume: Volume = {
    id: 'stick-body',
    label: 'Installed body',
    purpose: 'occupied',
    role: 'installed-part',
    state: 'measured',
    location: 'inside',
    geometry: { kind: 'panel-prism', x: 4, y: 1, belowTop: 0.75, width: 2, depth: 4, height: 2 },
  };
  const report = analyzeInstalledGeometry(doc, { ...plan(doc), volumes: [volume] });
  const ref = report.sourceReferences[0];
  assert.ok(ref?.bounds);
  assert.equal(ref.status, 'projected-reference');
  const b = ref.bounds;
  assert.ok(Math.abs(b.min.x - 5) < 1e-9);
  assert.ok(Math.abs(b.min.y - (1 + Math.sqrt(143) / 12 - 2.75 / 12)) < 1e-9);
  assert.ok(Math.abs(b.min.z - (6 - 5 / 12 - (2.75 * Math.sqrt(143)) / 12)) < 1e-9);
  assert.ok(Math.abs(b.max.z - (6 - 1 / 12 - (0.75 * Math.sqrt(143)) / 12)) < 1e-9);
  assert.deepEqual(report.volumes[0]?.bounds, b);
  assert.equal(report.sourceReferences[1]?.bounds, null);
  assert.equal(report.sourceReferences[2]?.bounds, null);
  assert.equal(report.pairs.length, 0);
  assert.equal(report.qualification, 'not-qualified');
  assert.equal(await serializeEnclosure(doc), before);
  assert.deepEqual(await parseEnclosure(before), doc);
  await assert.rejects(parseEnclosure(JSON.stringify({ ...doc, schemaVersion: 2 })));
  await assert.rejects(parseEnclosure(JSON.stringify({ ...doc, measurements: plan(doc) })));
  assert.deepEqual(buildDxfPackage(doc.source.design, 'in'), cad);
});

void test('occupied versus empty-space checks respect allowance and preserve uncertainty', async () => {
  const doc = await fixture();
  const a = box('occupied', 'occupied', 2),
    b = box('clearance', 'required-empty', 3.5);
  const secondEmpty = box('service', 'required-empty', 3.6);
  const report = analyzeInstalledGeometry(doc, { ...plan(doc), volumes: [a, b, secondEmpty] });
  assert.deepEqual(
    report.pairs.map((p) => [p.firstId, p.secondId, p.status, p.axisGap]),
    [
      ['occupied', 'clearance', 'meets-modeled-condition', 0.5],
      ['occupied', 'service', 'meets-modeled-condition', 3.6 - 3],
    ],
  );
  assert.ok(report.pairs.every((p) => p.separationAxis === 'x'));
  const vertical = analyzeInstalledGeometry(doc, {
    ...plan(doc),
    volumes: [a, box('above', 'occupied', 2, 2, 4)],
  });
  assert.equal(vertical.pairs[0]?.separationAxis, 'z');
  assert.equal(vertical.pairs[0]?.axisGap, 1);
  for (const [x, allowance, status] of [
    [2.5, 0, 'conflict'],
    [3, 0, 'meets-modeled-condition'],
    [3, 0.25, 'conflict'],
    [3.1, null, 'unknown'],
    [2.5, null, 'conflict'],
  ] as const) {
    const r = analyzeInstalledGeometry(doc, {
      ...plan(doc),
      allowance,
      volumes: [a, box('b', 'required-empty', x)],
    });
    assert.equal(r.pairs[0]?.status, status);
  }
  const unknown: Volume = {
    id: 'wire',
    label: 'Wire bend',
    purpose: 'required-empty',
    role: 'cable-bend',
    state: 'unknown',
  };
  const absent: Volume = {
    id: 'unneeded',
    label: 'Not used',
    purpose: 'occupied',
    role: 'installed-part',
    state: 'absent',
  };
  const r = analyzeInstalledGeometry(doc, { ...plan(doc), volumes: [a, unknown, absent] });
  assert.equal(r.pairs.find((p) => p.secondId === 'wire')?.status, 'unknown');
  assert.equal(r.pairs.find((p) => p.secondId === 'unneeded')?.status, 'not-applicable');
  assert.equal(r.volumes[1]?.bounds, null);
  assert.equal(r.volumes[2]?.bounds, null);
});

void test('missing panel pose or measured interior withholds the corresponding result', async () => {
  const doc = await fixture(false, false);
  const volume: Volume = {
    id: 'stick',
    label: 'Installed stick',
    purpose: 'occupied',
    role: 'installed-part',
    state: 'measured',
    location: 'inside',
    geometry: { kind: 'panel-prism', x: 1, y: 1, belowTop: 0.75, width: 2, depth: 2, height: 1 },
  };
  const report = analyzeInstalledGeometry(doc, {
    ...plan(doc),
    volumes: [volume, box('board', 'occupied', 2)],
  });
  assert.equal(report.volumes[0]?.bounds, null);
  assert.equal(report.volumes[0]?.interior.status, 'unknown');
  assert.equal(report.pairs[0]?.status, 'unknown');
  assert.ok(report.sourceReferences.every((r) => r.bounds === null));
  const noInterior = await fixture(false, true, false);
  assert.equal(
    analyzeInstalledGeometry(noInterior, {
      ...plan(noInterior),
      volumes: [box('board', 'occupied', 2)],
    }).volumes[0]?.interior.status,
    'unknown',
  );
  const level = await fixture();
  const r = analyzeInstalledGeometry(level, {
    ...plan(level),
    volumes: [
      box('wall', 'occupied', 0.6),
      box('center', 'occupied', 5),
      box('external', 'occupied', -2),
    ],
  });
  assert.deepEqual(
    r.volumes.map((x) => x.interior.status),
    ['conflict', 'meets-modeled-condition', 'conflict'],
  );
  const external = box('external', 'occupied', -2);
  assert.equal(
    analyzeInstalledGeometry(level, {
      ...plan(level),
      volumes: [{ ...external, location: 'unrestricted' }],
    }).volumes[0]?.interior.status,
    'not-applicable',
  );
});

void test('only measured matching hard faces produce a scoped contact result, never pads or connectors', async () => {
  const doc = await fixture();
  const r = analyzeInstalledGeometry(doc, {
    ...plan(doc),
    supports: [
      contact,
      pad,
      { id: 'usb', label: 'USB', kind: 'nonstructural', state: 'measured' },
      {
        id: 'removed',
        label: 'Removed pad',
        kind: 'pad',
        state: 'measured',
        presence: 'removed',
        thickness: null,
        compression: null,
      },
      { id: 'unknown', label: 'Unknown support', kind: 'hard-contact', state: 'unknown' },
    ],
  });
  assert.deepEqual(
    r.supports.map((s) => s.status),
    ['meets-modeled-condition', 'not-applicable', 'not-applicable', 'not-applicable', 'unknown'],
  );
  assert.equal(r.supports[0]?.overlapArea, 1);
  assert.deepEqual(r.supports[1]?.evidence, pad);
  assert.equal(r.supports[1]?.overlapArea, null);
  assert.equal(r.supports[1]?.planeGap, null);
  assert.equal(r.supports[0]?.planeGap, 0);
  if (contact.kind !== 'hard-contact' || contact.state !== 'measured') throw Error('Fixture');
  for (const mating of [
    { ...contact.mating, plane: 0.1 },
    { ...contact.mating, u: 2 },
  ]) {
    const s = analyzeInstalledGeometry(doc, { ...plan(doc), supports: [{ ...contact, mating }] });
    assert.equal(s.supports[0]?.status, 'conflict');
  }
});

void test('reject mismatched evidence, duplicate identities, malformed boxes and unsupported hard-support claims', async () => {
  const doc = await fixture(),
    p = plan(doc);
  const b = box('box', 'occupied', 2);
  if (b.state !== 'measured') throw Error('Fixture');
  for (const bad of [
    { ...p, sourceSha256: '0'.repeat(64) },
    { ...p, enclosureId: 'other' },
    { ...p, datumLabel: 'Different' },
    { ...p, allowance: -0.1 },
    { ...p, allowance: NaN },
    { ...p, extra: true },
    { ...p, volumes: [b, b] },
    { ...p, volumes: [{ ...b, role: 'cable-bend' }] },
    { ...p, volumes: [{ ...b, geometry: { ...b.geometry, height: 0 } }] },
    { ...p, volumes: [{ ...b, geometry: { ...b.geometry, x: Infinity } }] },
    { ...p, volumes: [{ ...b, state: 'unknown' }] },
    { ...p, supports: [{ ...pad, role: 'load-bearing' }] },
    { ...p, supports: [{ ...pad, compression: 0.5 }] },
    { ...p, supports: [contact, contact] },
    { ...p, supports: [{ ...contact, axis: 'diagonal' }] },
    { ...p, volumes: Array.from({ length: 129 }, (_, i) => ({ ...b, id: 'v' + i })) },
  ])
    assert.throws(() => analyzeInstalledGeometry(doc, bad));
});
