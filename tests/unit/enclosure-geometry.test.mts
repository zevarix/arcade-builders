import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import { createEnclosure, rebindEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureFields } from '../../.build/editor/editor/enclosure-model.mjs';
import {
  createPanelFrame,
  toAssembly,
  toPanel,
  deriveEnclosureGeometry,
} from '../../.build/editor/editor/enclosure-geometry.mjs';
import type { Point3, Point2 } from '../../.build/editor/editor/enclosure-geometry.mjs';

const design = () => {
  const d = defaultDesign();
  return normalizeDesign({ ...d, panel: { ...d.panel, width: 18, depth: 12, thickness: 0.75 } });
};
const body = {
  kind: 'rectangular',
  width: 20,
  depth: 14,
  rearTop: 3,
  frontTop: 3,
  wallThickness: 0.5,
  baseThickness: 0.5,
  usableInterior: { x: 0.5, y: 0.5, z: 0.5, width: 19, depth: 13, height: 2 },
} as const;
const fields: EnclosureFields = {
  id: 'geometry-1',
  label: 'Measured example',
  mountingMode: 'portable',
  accessStrategy: 'hinged-top',
  datumLabel: 'Rigid bottom',
  body,
  pose: { x: 1, y: 1, zRear: 3.75, zFront: 3.75 },
};
const close = (actual: number, expected: number, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
function point(actual: Point3, expected: Point3): void {
  close(actual.x, expected.x);
  close(actual.y, expected.y);
  close(actual.z, expected.z);
}
function bounds2(points: readonly Point2[]) {
  assert.ok(points.length);
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

void test('rigid pose preserves planar depth and normal thickness for both slope directions', () => {
  const local = { x: 4, y: 12, belowTop: 0.75 };
  const cases = [
    { drop: 0, run: 12, expected: { x: 6, y: 9, z: 4.25 } },
    {
      drop: 1,
      run: 11.958260743101398,
      expected: { x: 6, y: 8.895760743101398, z: 3.2526087035561626 },
    },
    {
      drop: -1,
      run: 11.958260743101398,
      expected: { x: 6, y: 9.020760743101398, z: 5.252608703556163 },
    },
  ];
  for (const { drop, run, expected } of cases) {
    const frame = createPanelFrame(12, { x: 2, y: -3, zRear: 5, zFront: 5 - drop });
    close(frame.horizontalRun, run);
    close(frame.slopeDegrees, (Math.asin(drop / 12) * 180) / Math.PI);
    const installed = toAssembly(frame, local);
    point(installed, expected);
    const restored = toPanel(frame, installed);
    close(restored.x, local.x);
    close(restored.y, local.y);
    close(restored.belowTop, local.belowTop);
    const top = toAssembly(frame, { ...local, belowTop: 0 });
    close(Math.hypot(installed.x - top.x, installed.y - top.y, installed.z - top.z), 0.75);
    const rear = toAssembly(frame, { x: 4, y: 0, belowTop: 0 });
    close(Math.hypot(top.y - rear.y, top.z - rear.z), 12);
  }
});

void test('transform refuses invalid poses and nonfinite coordinates, including degenerate slopes', () => {
  for (const depth of [0, -1, NaN, Infinity])
    assert.throws(() => createPanelFrame(depth, { x: 0, y: 0, zRear: 0, zFront: 0 }));
  for (const pose of [
    { x: 0, y: 0, zRear: 12, zFront: 0 },
    { x: 0, y: 0, zRear: 0, zFront: 12 },
    { x: 0, y: 0, zRear: 13, zFront: 0 },
    { x: Infinity, y: 0, zRear: 3, zFront: 3 },
  ])
    assert.throws(() => createPanelFrame(12, pose));
  const frame = createPanelFrame(12, { x: 0, y: 0, zRear: 12 - 1e-10, zFront: 0 });
  assert.ok(frame.horizontalRun > 0);
  const p = toAssembly(frame, { x: 2, y: 7, belowTop: 0.75 });
  const inverse = toPanel(frame, p);
  close(inverse.y, 7);
  close(inverse.belowTop, 0.75);
  assert.throws(() => toAssembly(frame, { x: NaN, y: 0, belowTop: 0 }));
  assert.throws(() => toPanel(frame, { x: 0, y: Infinity, z: 0 }));
});

void test('sloped slab corners and four views share one datum without changing physical dimensions', async () => {
  const doc = await createEnclosure(
    { ...fields, pose: { x: 2, y: -3, zRear: 5, zFront: 4 } },
    design(),
  );
  const geometry = deriveEnclosureGeometry(doc);
  assert.equal(geometry.units, 'in');
  assert.equal(geometry.sourceSha256, doc.source.sha256);
  assert.equal(geometry.datumLabel, 'Rigid bottom');
  assert.deepEqual(geometry.panelDimensions, { width: 18, depth: 12, normalThickness: 0.75 });
  const slab = geometry.slab;
  assert.ok(slab);
  point(slab.bounds.min, { x: 2, y: -3.0625, z: 3.2526087035561626 });
  point(slab.bounds.max, { x: 20, y: 8.958260743101398, z: 5 });
  assert.equal(slab.top.length, 4);
  assert.equal(slab.underside.length, 4);
  const { top, front, side, underside } = geometry.views;
  assert.deepEqual(
    [top.horizontalAxis, top.verticalAxis, top.verticalPositive],
    ['X', 'Y', 'down'],
  );
  assert.deepEqual(
    [front.horizontalAxis, front.verticalAxis, front.verticalPositive],
    ['X', 'Z', 'up'],
  );
  assert.deepEqual(
    [side.horizontalAxis, side.verticalAxis, side.verticalPositive],
    ['Y', 'Z', 'up'],
  );
  assert.deepEqual(
    [underside.horizontalAxis, underside.verticalAxis, underside.verticalPositive],
    ['X', 'Y', 'down'],
  );
  assert.equal(top.referenceFace, 'top');
  assert.equal(underside.referenceFace, 'underside');
  const a = bounds2(top.panelFaceOutline),
    b = bounds2(underside.panelFaceOutline);
  close(a.minX, 2);
  close(a.maxX, 20);
  close(a.minY, -3);
  close(a.maxY, 8.958260743101398);
  close(b.minX, 2);
  close(b.maxX, 20);
  close(b.minY, -3.0625);
  close(b.maxY, 8.895760743101398);
  const f = bounds2(front.panelOutline),
    s = bounds2(side.panelOutline);
  close(f.minX, 2);
  close(f.maxX, 20);
  close(f.minY, 3.2526087035561626);
  close(f.maxY, 5);
  close(s.minX, -3.0625);
  close(s.maxX, 8.958260743101398);
  close(s.minY, f.minY);
  close(s.maxY, f.maxY);
  assert.equal(side.panelOutline.length, 4);
});

void test('body stations and independently measured interior project without being derived from panel size', async () => {
  const doc = await createEnclosure(
    { ...fields, body: { ...body, rearTop: 4, frontTop: 3 } },
    design(),
  );
  const geometry = deriveEnclosureGeometry(doc);
  assert.deepEqual(geometry.bodyBounds, { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 14, z: 4 } });
  assert.deepEqual(geometry.interiorBounds, {
    min: { x: 0.5, y: 0.5, z: 0.5 },
    max: { x: 19.5, y: 13.5, z: 2.5 },
  });
  assert.deepEqual(bounds2(geometry.views.top.bodyOutline), {
    minX: 0,
    maxX: 20,
    minY: 0,
    maxY: 14,
  });
  assert.deepEqual(bounds2(geometry.views.front.bodyOutline), {
    minX: 0,
    maxX: 20,
    minY: 0,
    maxY: 4,
  });
  assert.deepEqual(geometry.views.side.bodyOutline, [
    { x: 0, y: 0 },
    { x: 14, y: 0 },
    { x: 14, y: 3 },
    { x: 0, y: 4 },
  ]);
  assert.deepEqual(bounds2(geometry.views.underside.interiorOutline), {
    minX: 0.5,
    maxX: 19.5,
    minY: 0.5,
    maxY: 13.5,
  });
});

void test('projected control centers are face references, not installed component geometry', async () => {
  const doc = await createEnclosure(fields, design());
  const geometry = deriveEnclosureGeometry(doc);
  const first = doc.source.design.parts[0];
  assert.ok(first);
  const top = geometry.views.top.controlCenters.find((c) => c.id === first.id);
  const underside = geometry.views.underside.controlCenters.find((c) => c.id === first.id);
  assert.ok(top && underside);
  assert.deepEqual(top.position, { x: first.x + 1, y: first.y + 1 });
  assert.deepEqual(underside.position, top.position);
  assert.equal(top.holeDiameterInPanelPlane, first.hole);
  assert.deepEqual(geometry.views.front.controlCenters, []);
  assert.deepEqual(geometry.views.side.controlCenters, []);
});

void test('only nominal footprint and plane alignment can match; supports and closure remain unknown', async () => {
  const doc = await createEnclosure(fields, design());
  const g = deriveEnclosureGeometry(doc);
  assert.equal(g.checks.footprint.status, 'meets-modeled-condition');
  assert.deepEqual(g.checks.mountingPlane.gap, { min: 0, max: 0 });
  assert.equal(g.checks.mountingPlane.status, 'meets-modeled-condition');
  assert.equal(g.checks.supports.status, 'unknown');
  assert.equal(g.checks.serviceAccess.status, 'unknown');
  assert.equal(g.qualification, 'not-qualified');
  const drop = 12 / Math.sqrt(197);
  const frame = createPanelFrame(12, { x: 0, y: 0, zRear: drop, zFront: 0 });
  const z = 4 - 1 / 14 + 0.75 * frame.cosine;
  const sloped = await createEnclosure(
    {
      ...fields,
      body: { ...body, rearTop: 4, frontTop: 3 },
      pose: { x: 1, y: 1 + 0.75 * frame.sine, zRear: z, zFront: z - drop },
    },
    design(),
  );
  const s = deriveEnclosureGeometry(sloped);
  assert.equal(s.checks.mountingPlane.status, 'meets-modeled-condition');
  assert.ok(s.checks.mountingPlane.gap);
  close(s.checks.mountingPlane.gap.min, 0);
  close(s.checks.mountingPlane.gap.max, 0);
});

void test('signed plane gaps distinguish unknown support gaps, possible interference and disjoint footprints', async () => {
  for (const [z, status, gap] of [
    [4, 'unknown', 0.25],
    [3.5, 'conflict', -0.25],
  ] as const) {
    const g = deriveEnclosureGeometry(
      await createEnclosure({ ...fields, pose: { x: 1, y: 1, zRear: z, zFront: z } }, design()),
    );
    assert.equal(g.checks.mountingPlane.status, status);
    assert.deepEqual(g.checks.mountingPlane.gap, { min: gap, max: gap });
    assert.equal(g.qualification, 'not-qualified');
  }
  const crossing = deriveEnclosureGeometry(
    await createEnclosure({ ...fields, pose: { x: 1, y: 1, zRear: 4.5, zFront: 3 } }, design()),
  );
  assert.equal(crossing.checks.mountingPlane.status, 'conflict');
  const gap = crossing.checks.mountingPlane.gap;
  assert.ok(gap);
  assert.ok(gap.min < 0 && gap.max > 0);
  const disjoint = deriveEnclosureGeometry(
    await createEnclosure(
      { ...fields, pose: { x: 30, y: 1, zRear: 3.75, zFront: 3.75 } },
      design(),
    ),
  );
  assert.equal(disjoint.checks.footprint.status, 'conflict');
  assert.equal(disjoint.checks.mountingPlane.status, 'conflict');
  assert.equal(disjoint.checks.mountingPlane.gap, null);
  const overhang = deriveEnclosureGeometry(
    await createEnclosure(
      { ...fields, pose: { x: -1, y: 1, zRear: 3.75, zFront: 3.75 } },
      design(),
    ),
  );
  assert.equal(overhang.checks.footprint.status, 'conflict');
  assert.equal(overhang.checks.mountingPlane.status, 'meets-modeled-condition');
  assert.equal(overhang.qualification, 'not-qualified');
});

void test('unknown pose, case and fixed-deck support never create fictitious geometry', async () => {
  const unknownPose = deriveEnclosureGeometry(
    await createEnclosure({ ...fields, pose: null }, design()),
  );
  assert.equal(unknownPose.frame, null);
  assert.equal(unknownPose.slab, null);
  assert.ok(unknownPose.bodyBounds);
  assert.deepEqual(unknownPose.views.top.panelOutline, []);
  assert.equal(unknownPose.checks.footprint.status, 'unknown');
  for (const mode of ['unknown', 'cabinet-provided'] as const) {
    const doc = await createEnclosure(
      { ...fields, mountingMode: 'cabinet-mounted', body: { kind: mode } },
      design(),
    );
    const g = deriveEnclosureGeometry(doc);
    assert.ok(g.slab);
    assert.equal(g.bodyBounds, null);
    assert.equal(g.interiorBounds, null);
    assert.deepEqual(g.views.side.bodyOutline, []);
    assert.equal(g.checks.mountingPlane.status, 'unknown');
    assert.equal(g.checks.supports.status, 'unknown');
    assert.equal(g.qualification, 'not-qualified');
  }
});

void test('rebind recomputes derived views without mutating existing snapshot or body', async () => {
  const doc = await createEnclosure(fields, design());
  const before = structuredClone(doc);
  const first = deriveEnclosureGeometry(doc);
  const d = design();
  d.panel.width = 22;
  const next = await rebindEnclosure(doc, normalizeDesign(d));
  const after = deriveEnclosureGeometry(next);
  assert.notEqual(after.sourceSha256, first.sourceSha256);
  assert.equal(after.panelDimensions.width, 22);
  assert.deepEqual(after.bodyBounds, first.bodyBounds);
  assert.equal(after.checks.footprint.status, 'conflict');
  assert.deepEqual(doc, before);
  assert.deepEqual(deriveEnclosureGeometry(doc), first);
});
