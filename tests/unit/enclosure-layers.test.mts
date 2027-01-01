import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPart, defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import type { Design } from '../../.build/editor/model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureDocument } from '../../.build/editor/editor/enclosure-model.mjs';
import { analyzeLayerStack } from '../../.build/editor/editor/enclosure-layers.mjs';
import type {
  LayerPlan,
  MeasuredLayer,
  ClampRecord,
} from '../../.build/editor/editor/enclosure-layers.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';

function panel(): Design {
  const base = defaultDesign();
  return normalizeDesign({
    ...base,
    version: 11,
    panel: { ...base.panel, width: 18, depth: 12, radius: 0.25, thickness: 0.75 },
    parts: [
      {
        ...createPart('button', 'a', 4, 4, 'Recessed'),
        recess: { diameter: 3, depth: 0.25, offset: { x: 0.125, y: 0 } },
      },
      createPart('button', 'b', 12, 4, 'Full slab'),
      createPart('spinner', 'c', 12, 9, 'Unknown opening'),
    ],
    groups: [],
  });
}
async function fixture(): Promise<EnclosureDocument> {
  return createEnclosure(
    {
      id: 'layer-example',
      label: 'Measured layer example',
      mountingMode: 'portable',
      accessStrategy: 'hinged-top',
      datumLabel: 'Rigid bottom',
      body: { kind: 'unknown' },
      pose: { x: 2, y: -3, zRear: 5, zFront: 4 },
    },
    panel(),
  );
}
const metal: MeasuredLayer = {
  id: 'metal',
  label: 'Measured metal',
  role: 'metal',
  thickness: 0.0625,
  coverage: { kind: 'full' },
};
const cover: MeasuredLayer = {
  id: 'cover',
  label: 'Measured clear cover',
  role: 'clear-cover',
  thickness: 0.125,
  coverage: { kind: 'full' },
};
const clampA: ClampRecord = {
  partId: 'a',
  state: 'measured',
  region: { x: 3.25, y: 3.25, width: 1.5, depth: 1.5 },
  top: { kind: 'layer-outer', layerId: 'cover' },
  bottom: { kind: 'recess-floor' },
};
const clampB: ClampRecord = {
  partId: 'b',
  state: 'measured',
  region: { x: 11.25, y: 3.25, width: 1.5, depth: 1.5 },
  top: { kind: 'layer-outer', layerId: 'cover' },
  bottom: { kind: 'slab-underside' },
};
function plan(doc: EnclosureDocument): LayerPlan {
  return {
    sourceSha256: doc.source.sha256,
    slabInterpretation: 'structural-slab',
    construction: 'parallel-contiguous',
    slabMaterial: 'wood',
    above: [metal, cover],
    below: [],
    clamps: [clampA, clampB],
  };
}
const close = (a: number | null, b: number, epsilon = 1e-9) => {
  assert.notEqual(a, null);
  assert.ok(a !== null && Math.abs(a - b) <= epsilon, `${a} != ${b}`);
};

void test('whole stack and local clamp thickness differ without changing the structural slab or cuts', async () => {
  const doc = await fixture(),
    before = structuredClone(doc),
    p = plan(doc);
  const originalCAD = buildDxfPackage(doc.source.design, 'mm');
  const r = analyzeLayerStack(doc, p);
  assert.equal(r.sourceSha256, doc.source.sha256);
  assert.equal(r.units, 'in');
  assert.equal(r.qualification, 'not-qualified');
  assert.equal(r.slabThickness, 0.75);
  assert.equal(r.fullStack.status, 'measured-arithmetic');
  close(r.fullStack.thickness, 0.9375);
  assert.deepEqual(
    r.fullStack.boundaries.map((b) => [b.layerId, b.topBelow, b.bottomBelow]),
    [
      ['cover', -0.1875, -0.0625],
      ['metal', -0.0625, 0],
      ['slab', 0, 0.75],
    ],
  );
  assert.equal(r.clamps[0]?.status, 'measured-arithmetic');
  close(r.clamps[0]?.effectiveThickness ?? null, 0.6875);
  close(r.clamps[1]?.effectiveThickness ?? null, 0.9375);
  assert.equal(r.clamps[2]?.status, 'unknown');
  assert.equal(r.clamps[2]?.effectiveThickness, null);
  assert.deepEqual(doc, before);
  assert.deepEqual(buildDxfPackage(doc.source.design, 'mm'), originalCAD);
});

void test('only explicit slab interpretation and contiguous parallel evidence qualify arithmetic', async () => {
  const doc = await fixture();
  for (const change of [
    { slabInterpretation: 'unknown' },
    { slabInterpretation: 'aggregate' },
    { construction: 'unknown' },
    { construction: 'unsupported' },
  ] as const) {
    const r = analyzeLayerStack(doc, { ...plan(doc), ...change });
    assert.equal(r.fullStack.status, 'unknown');
    assert.equal(r.fullStack.thickness, null);
    assert.deepEqual(r.fullStack.boundaries, []);
    assert.equal(r.clamps[0]?.effectiveThickness, null);
    assert.equal(r.clamps[1]?.effectiveThickness, null);
  }
});

void test('partial coverage differentiates local paths without inventing a full stack', async () => {
  const doc = await fixture(),
    p = plan(doc);
  const regionalCover: MeasuredLayer = {
    ...cover,
    coverage: { kind: 'rectangle', region: { x: 2, y: 2, width: 4, depth: 4 } },
  };
  const r = analyzeLayerStack(doc, {
    ...p,
    above: [metal, regionalCover],
    clamps: [clampA, { ...clampB, top: { kind: 'layer-outer', layerId: 'metal' } }],
  });
  assert.equal(r.fullStack.thickness, null);
  close(r.clamps[0]?.effectiveThickness ?? null, 0.6875);
  close(r.clamps[1]?.effectiveThickness ?? null, 0.8125);
  const partial = analyzeLayerStack(doc, {
    ...p,
    above: [
      metal,
      { ...cover, coverage: { kind: 'rectangle', region: { x: 4, y: 2, width: 2, depth: 4 } } },
    ],
  });
  assert.equal(partial.clamps[0]?.effectiveThickness, null);
  const wrongFace = analyzeLayerStack(doc, {
    ...p,
    clamps: [{ ...clampA, top: { kind: 'layer-outer', layerId: 'metal' } }, clampB],
  });
  assert.equal(wrongFace.clamps[0]?.effectiveThickness, null);
  const floating = analyzeLayerStack(doc, {
    ...p,
    above: [
      { ...metal, coverage: { kind: 'rectangle', region: { x: 10, y: 2, width: 4, depth: 4 } } },
      cover,
    ],
  });
  assert.equal(floating.clamps[0]?.effectiveThickness, null);
});

void test('unknown thickness or unsupported coverage does not become zero', async () => {
  const doc = await fixture(),
    p = plan(doc);
  for (const layer of [
    { ...metal, thickness: null },
    { ...metal, coverage: { kind: 'unknown' } },
    { ...metal, coverage: { kind: 'unsupported' } },
  ]) {
    const r = analyzeLayerStack(doc, { ...p, above: [layer, cover] });
    assert.equal(r.fullStack.thickness, null);
    assert.equal(r.clamps[0]?.effectiveThickness, null);
  }
  const remote = analyzeLayerStack(doc, {
    ...p,
    above: [
      {
        ...metal,
        thickness: null,
        coverage: { kind: 'rectangle', region: { x: 10, y: 2, width: 4, depth: 4 } },
      },
    ],
    clamps: [
      { ...clampA, top: { kind: 'slab-top' } },
      { ...clampB, top: { kind: 'layer-outer', layerId: 'metal' } },
    ],
  });
  close(remote.clamps[0]?.effectiveThickness ?? null, 0.5);
  assert.equal(remote.clamps[1]?.effectiveThickness, null);
});

void test('actual recess floor and explicit exposed engagement surfaces are required', async () => {
  const doc = await fixture(),
    p = plan(doc);
  const wrongFloor = analyzeLayerStack(doc, {
    ...p,
    clamps: [
      { ...clampA, bottom: { kind: 'slab-underside' } },
      { ...clampB, bottom: { kind: 'recess-floor' } },
    ],
  });
  assert.equal(wrongFloor.clamps[0]?.effectiveThickness, null);
  assert.equal(wrongFloor.clamps[1]?.effectiveThickness, null);
  const crossesEdge = analyzeLayerStack(doc, {
    ...p,
    clamps: [{ ...clampA, region: { x: 2.5, y: 3.25, width: 3, depth: 1.5 } }],
  });
  assert.equal(crossesEdge.clamps[0]?.effectiveThickness, null);
  const unknownOpening = analyzeLayerStack(doc, {
    ...p,
    clamps: [{ ...clampB, partId: 'c', region: { x: 11, y: 8, width: 2, depth: 2 } }],
  });
  assert.equal(unknownOpening.clamps[2]?.effectiveThickness, null);
  const absent = analyzeLayerStack(doc, {
    ...p,
    clamps: [
      { partId: 'a', state: 'absent' },
      { partId: 'b', state: 'unknown' },
    ],
  });
  assert.equal(absent.clamps[0]?.status, 'not-applicable');
  assert.equal(absent.clamps[1]?.status, 'unknown');
  assert.equal(absent.clamps[0]?.effectiveThickness, null);
});

void test('lower layer offsets follow the panel normal and never become a recess floor automatically', async () => {
  const doc = await fixture(),
    p = plan(doc);
  const liner: MeasuredLayer = {
    id: 'liner',
    label: 'Measured liner',
    role: 'other',
    thickness: 0.125,
    coverage: { kind: 'full' },
  };
  const r = analyzeLayerStack(doc, {
    ...p,
    below: [liner],
    clamps: [clampA, { ...clampB, bottom: { kind: 'layer-outer', layerId: 'liner' } }],
  });
  close(r.fullStack.thickness, 1.0625);
  const boundary = r.fullStack.boundaries.find((b) => b.layerId === 'liner');
  assert.ok(boundary?.bounds);
  close(boundary.topBelow, 0.75);
  close(boundary.bottomBelow, 0.875);
  close(boundary.bounds.min.y, -3 - 0.875 / 12);
  close(boundary.bounds.min.z, 4 - (0.875 * Math.sqrt(143)) / 12);
  close(boundary.bounds.max.z, 5 - (0.75 * Math.sqrt(143)) / 12);
  assert.equal(r.clamps[0]?.effectiveThickness, null);
  close(r.clamps[1]?.effectiveThickness ?? null, 1.0625);
});

void test('shared measured pocket and machining conflict retain existing slab geometry semantics', async () => {
  const base = panel(),
    part = base.parts[1];
  assert.ok(part);
  const shared = normalizeDesign({
    ...base,
    pockets: [
      {
        id: 'shared',
        label: 'Measured pocket',
        x: 12,
        y: 4,
        width: 3,
        height: 3,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });
  const doc = await createEnclosure(
    {
      id: 'shared',
      label: 'Shared pocket',
      mountingMode: 'portable',
      accessStrategy: 'unknown',
      datumLabel: 'Rigid datum',
      body: { kind: 'unknown' },
      pose: null,
    },
    shared,
  );
  const p = plan(doc);
  const r = analyzeLayerStack(doc, {
    ...p,
    clamps: [clampA, { ...clampB, bottom: { kind: 'recess-floor' } }],
  });
  close(r.clamps[1]?.effectiveThickness ?? null, 0.7375);
  assert.ok(r.fullStack.boundaries.every((b) => b.bounds === null));
  const conflicted = normalizeDesign({
    ...shared,
    pockets: [
      ...(shared.pockets ?? []),
      {
        id: 'overlap',
        label: 'Overlap',
        x: 4,
        y: 4,
        width: 3,
        height: 3,
        radius: 0.25,
        depth: 0.1,
      },
    ],
  });
  const conflictDoc = await createEnclosure(
    {
      id: 'conflict',
      label: 'Conflict',
      mountingMode: 'portable',
      accessStrategy: 'unknown',
      datumLabel: 'Rigid datum',
      body: { kind: 'unknown' },
      pose: null,
    },
    conflicted,
  );
  const result = analyzeLayerStack(conflictDoc, plan(conflictDoc));
  assert.equal(result.clamps[0]?.status, 'conflict');
  assert.equal(result.clamps[0]?.effectiveThickness, null);
});

void test('strict measured-layer input rejects unknown fields, ambiguous identities and invalid geometry', async () => {
  const doc = await fixture(),
    p = plan(doc);
  for (const bad of [
    { ...p, sourceSha256: '0'.repeat(64) },
    { ...p, extra: true },
    { ...p, above: [metal, { ...cover, id: 'metal' }] },
    { ...p, above: [{ ...metal, id: 'slab' }] },
    { ...p, above: [{ ...metal, thickness: 0 }] },
    { ...p, above: [{ ...metal, thickness: NaN }] },
    { ...p, above: [{ ...metal, role: 'unknown-role' }] },
    {
      ...p,
      above: [
        { ...metal, coverage: { kind: 'rectangle', region: { x: -1, y: 0, width: 2, depth: 1 } } },
      ],
    },
    { ...p, above: [{ ...metal, coverage: { kind: 'full', width: 18 } }] },
    { ...p, above: Array.from({ length: 17 }, (_, i) => ({ ...metal, id: 'layer-' + i })) },
    { ...p, clamps: [clampA, clampA] },
    { ...p, clamps: [{ ...clampA, partId: 'missing' }] },
    { ...p, clamps: [{ ...clampA, top: { kind: 'layer-outer', layerId: 'missing' } }] },
    { ...p, clamps: [{ ...clampA, bottom: { kind: 'layer-outer', layerId: 'metal' } }] },
    { ...p, clamps: [{ ...clampA, region: { x: 4, y: 4, width: Infinity, depth: 1 } }] },
    {
      ...p,
      clamps: [{ partId: 'a', state: 'unknown', region: { x: 0, y: 0, width: 1, depth: 1 } }],
    },
  ])
    assert.throws(() => analyzeLayerStack(doc, bad));
});
