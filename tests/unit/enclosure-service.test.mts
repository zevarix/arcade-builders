import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  createEnclosure,
  serializeEnclosure,
} from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureDocument } from '../../.build/editor/editor/enclosure-model.mjs';
import type { Volume, Support } from '../../.build/editor/editor/enclosure-installed.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { analyzeServiceAccess } from '../../.build/editor/editor/enclosure-service.mjs';
import type { ServicePlan, Binding } from '../../.build/editor/editor/enclosure-service.mjs';

async function fixture(
  accessStrategy: EnclosureDocument['accessStrategy'] = 'hinged-top',
  fixed = true,
  zFront = 5,
) {
  const base = defaultDesign();
  return createEnclosure(
    {
      id: 'deck',
      label: 'Deck',
      datumLabel: 'Base',
      mountingMode: fixed ? 'cabinet-mounted' : 'portable',
      accessStrategy,
      body: fixed ? { kind: 'cabinet-provided' } : { kind: 'unknown' },
      pose: { x: 0, y: 1, zRear: 5, zFront },
    },
    normalizeDesign({
      ...base,
      version: 11,
      panel: { ...base.panel, width: 12, depth: 8, thickness: 0.5 },
      parts: [],
      groups: [],
    }),
  );
}
const hinge = {
  kind: 'hinge',
  style: 'continuous',
  axis: 'x',
  pivotY: 1,
  pivotZ: 5,
  openDegrees: 90,
  stopDegrees: 100,
} as const;
function box(id: string, y: number, z: number, x = 3, size = 0.2): Volume {
  return {
    id,
    label: id,
    state: 'measured',
    purpose: 'occupied',
    role: 'installed-part',
    location: 'unrestricted',
    geometry: { kind: 'assembly-box', x, y, z, width: size, depth: size, height: size },
  };
}
function area(id: string, y: number, z: number): Volume {
  return { ...box(id, y, z), purpose: 'required-empty', role: 'service' };
}
function plan(doc: EnclosureDocument, entries: [Volume, Binding['role']][] = []): ServicePlan {
  return {
    installation: {
      enclosureId: doc.id,
      sourceSha256: doc.source.sha256,
      datumLabel: doc.datumLabel,
      allowance: 0,
      volumes: entries.map(([v]) => v),
      supports: [],
    },
    closedSupportIds: [],
    bindings: entries.map(([v, role]) => ({ id: v.id, role })),
    motion: hinge,
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'unknown' },
  };
}
void test('a cabinet overhang clears both endpoints but blocks the middle of a 90 degree opening', async () => {
  const doc = await fixture(),
    before = await serializeEnclosure(doc),
    cad = buildDxfPackage(doc.source.design, 'mm');
  const p = plan(doc, [
    [box('overhang', 6.4, 10.4), 'fixed'],
    [box('outside', 6.4, 10.4, 13), 'fixed'],
  ]);
  const input = structuredClone(p),
    r = analyzeServiceAccess(doc, p);
  assert.equal(r.closed[0]?.status, 'meets-modeled-condition');
  assert.equal(r.opened[0]?.status, 'meets-modeled-condition');
  assert.equal(r.sweep[0]?.status, 'conflict');
  assert.equal(r.sweep[0]?.firstId, '@panel');
  assert.equal(r.sweep[0]?.secondId, 'overhang');
  assert.equal(r.sweep[1]?.status, 'meets-modeled-condition');
  assert.equal(r.qualification, 'not-qualified');
  assert.deepEqual(p, input);
  assert.equal(await serializeEnclosure(doc), before);
  assert.deepEqual(buildDxfPackage(doc.source.design, 'mm'), cad);
});
void test('continuous extrema catch a thin obstruction between angle samples and exclude the empty corner of the full bounding box', async () => {
  const doc = await fixture();
  // The far lower corner has maximum Y at atan(0.5/8) = 3.576 degrees.
  const r = analyzeServiceAccess(
    doc,
    plan(doc, [
      [box('lip', 9.0155, 4.9999, 2, 0.0002), 'fixed'],
      [box('clear', 8, 12), 'fixed'],
    ]),
  );
  const panel = r.paths[0];
  assert.ok(panel?.swept && panel.opened);
  assert.ok(Math.abs(panel.swept.max.y - 9.0156097709407) < 1e-9);
  assert.ok(Math.abs(panel.opened.max.y - 1.5) < 1e-9);
  assert.ok(Math.abs(panel.opened.max.z - 13) < 1e-9);
  assert.equal(r.sweep[0]?.status, 'conflict');
  assert.equal(r.sweep[1]?.status, 'meets-modeled-condition');
});
void test('signed hinge travel rotates an attached body about an offset pivot while the obstruction stays fixed', async () => {
  const doc = await fixture('hinged-top', false),
    p = plan(doc, [
      [box('stick', 4, 2), 'attached'],
      [box('wall', 4, 2), 'fixed'],
    ]);
  const r = analyzeServiceAccess(doc, {
    ...p,
    motion: { ...hinge, pivotY: 2, pivotZ: 4, openDegrees: -90, style: 'discrete' },
  });
  const body = r.paths.find((v) => v.id === 'stick');
  assert.ok(body?.opened);
  assert.ok(Math.abs(body.opened.min.y) < 1e-9);
  assert.ok(Math.abs(body.opened.min.z - 1.8) < 1e-9);
  assert.equal(body.opened.min.x, 3);
  assert.equal(r.closed.find((v) => v.firstId === 'stick')?.status, 'conflict');
  assert.equal(r.opened.find((v) => v.firstId === 'stick')?.status, 'meets-modeled-condition');
});
void test('sloped slab and attached prism use their original corners and preserve normal offsets', async () => {
  const doc = await fixture('hinged-top', true, 4);
  const part: Volume = {
    id: 'part',
    label: 'Part',
    state: 'measured',
    purpose: 'occupied',
    role: 'installed-part',
    location: 'inside',
    geometry: { kind: 'panel-prism', x: 1, y: 0, belowTop: 0.5, width: 1, depth: 2, height: 1 },
  };
  const r = analyzeServiceAccess(doc, plan(doc, [[part, 'attached']]));
  const partPath = r.paths.find((v) => v.id === 'part');
  assert.ok(partPath?.opened);
  assert.ok(Math.abs(partPath.opened.min.z - 4.8125) < 1e-9);
  assert.ok(Math.abs(partPath.opened.max.y - (1.25 + (1.5 * Math.sqrt(63)) / 8)) < 1e-9);
});
void test('unknown motion, missing pose, absent obstacles and unset allowance cannot confer clearance', async () => {
  const doc = await fixture();
  const obstacle = box('wall', 6.4, 10.4);
  const p = plan(doc, [[obstacle, 'fixed']]);
  const unknown = analyzeServiceAccess(doc, { ...p, motion: null });
  assert.equal(unknown.checks.travel, 'unknown');
  assert.equal(unknown.sweep[0]?.status, 'unknown');
  assert.equal(unknown.paths[0]?.opened, null);
  assert.equal(unknown.closed[0]?.status, 'meets-modeled-condition');
  assert.equal(analyzeServiceAccess({ ...doc, pose: null }, p).sweep[0]?.status, 'unknown');
  const part = { id: 'part', label: 'Part', purpose: 'occupied', role: 'installed-part' } as const;
  const r = analyzeServiceAccess(
    doc,
    plan(doc, [
      [{ ...part, state: 'absent' }, 'fixed'],
      [{ ...part, id: 'other', state: 'unknown' }, 'fixed'],
    ]),
  );
  assert.deepEqual(
    r.sweep.map((pair) => pair.status),
    ['not-applicable', 'unknown'],
  );
  p.installation.allowance = null;
  assert.equal(analyzeServiceAccess(doc, p).closed[0]?.status, 'unknown');
  const stop = analyzeServiceAccess(doc, { ...p, motion: { ...hinge, stopDegrees: 75 } });
  assert.equal(stop.checks.travel, 'conflict');
  assert.equal(stop.paths[0]?.opened, null);
  assert.equal(
    analyzeServiceAccess(doc, { ...p, motion: { ...hinge, stopDegrees: null } }).checks.travel,
    'unknown',
  );
});
void test('removable tops use a straight lift and separately check release and service space', async () => {
  const doc = await fixture('removable-top');
  const p = plan(doc, [
    [box('shelf', 5, 7), 'fixed'],
    [area('tool', 5, 4.6), 'release'],
    [area('hand', 5, 8.7), 'service'],
  ]);
  p.motion = { kind: 'translation', dx: 0, dy: 0, dz: 4 };
  const r = analyzeServiceAccess(doc, p);
  assert.equal(r.closed[0]?.status, 'meets-modeled-condition');
  assert.equal(r.opened[0]?.status, 'meets-modeled-condition');
  assert.equal(r.sweep[0]?.status, 'conflict');
  assert.equal(r.checks.release, 'conflict');
  assert.equal(r.checks.service, 'conflict');
  assert.equal(r.checks.hinge, 'not-applicable');
  assert.equal(r.paths[0]?.opened?.min.z, 8.5);
});
void test('measured hinge leaves, latch, keeper and release space are distinct from support, pinch and cable evidence', async () => {
  const doc = await fixture(),
    p = plan(doc, [
      [box('leaf', 1, 4.3), 'moving-leaf'],
      [box('base', 0.5, 4.3), 'fixed-leaf'],
      [box('latch', 8.9, 4.1), 'moving-latch'],
      [box('keeper', 9.3, 4.1), 'fixed-keeper'],
      [area('tool', 10, 4), 'release'],
      [area('hand', 4, 7), 'service'],
    ]);
  const hard: Support = {
    id: 'rail',
    label: 'Rail',
    kind: 'hard-contact',
    state: 'measured',
    role: 'load-bearing',
    axis: 'z',
    datum: { plane: 4.5, u: 0, v: 1, width: 1, depth: 1 },
    mating: { plane: 4.5, u: 0, v: 1, width: 1, depth: 1 },
  };
  p.installation.supports = [
    {
      id: 'pad',
      kind: 'pad',
      state: 'measured',
      label: 'Pad',
      thickness: 0.25,
      compression: 0.1,
      presence: 'installed',
    },
  ];
  const a = analyzeServiceAccess(doc, p);
  assert.equal(a.checks.support, 'unknown');
  assert.equal(a.checks.hinge, 'recorded');
  assert.equal(a.checks.latch, 'unknown');
  assert.equal(a.checks.holdOpen, 'unknown');
  assert.equal(a.checks.pinch, 'unknown');
  assert.equal(a.checks.cable, 'unknown');
  p.installation.supports.push(hard);
  p.closedSupportIds.push('rail');
  p.latchEngaged = 'yes';
  p.holdOpen = 'stay';
  p.pinchReview = 'reviewed';
  const cable = {
    state: 'connected',
    availableSlack: 2,
    requiredSlack: 3,
    minimumBend: 1,
    routedBend: 1.25,
    strainRelief: 'yes',
  } as const;
  const b = analyzeServiceAccess(doc, { ...p, cable });
  assert.equal(b.checks.support, 'meets-modeled-condition');
  assert.equal(b.checks.release, 'meets-modeled-condition');
  assert.equal(b.checks.service, 'meets-modeled-condition');
  assert.equal(b.checks.latch, 'recorded');
  assert.equal(b.checks.pinch, 'recorded');
  assert.equal(b.checks.holdOpen, 'recorded');
  assert.equal(b.checks.cable, 'conflict');
  assert.equal(
    analyzeServiceAccess(doc, { ...p, cable: { ...cable, availableSlack: 4, routedBend: 0.6 } })
      .checks.cable,
    'conflict',
  );
  assert.equal(
    analyzeServiceAccess(doc, {
      ...p,
      cable: { ...cable, availableSlack: 4, strainRelief: 'unknown' },
    }).checks.cable,
    'unknown',
  );
  assert.equal(
    analyzeServiceAccess(doc, { ...p, cable: { ...cable, availableSlack: 4 } }).checks.cable,
    'meets-modeled-condition',
  );
  assert.equal(
    analyzeServiceAccess(doc, { ...p, cable: { state: 'disconnected' } }).checks.cable,
    'not-applicable',
  );
  assert.equal(
    analyzeServiceAccess(doc, { ...p, latchEngaged: 'no', holdOpen: 'none', pinchReview: 'hazard' })
      .checks.latch,
    'conflict',
  );
});
void test('unbound, ambiguous and invalid service records are rejected without invoking accessors', async () => {
  const doc = await fixture(),
    p = plan(doc, [[box('wall', 6, 9), 'fixed']]);
  let invoked = false;
  for (const raw of [
    { ...p, bindings: [] },
    { ...p, bindings: [...p.bindings, ...p.bindings] },
    { ...p, bindings: [{ id: 'wrong', role: 'fixed' }] },
    { ...p, bindings: [{ id: 'wall', role: 'release' }] },
    { ...p, installation: { ...p.installation, sourceSha256: 'bad' } },
    { ...p, motion: { ...hinge, axis: 'y' } },
    { ...p, motion: { ...hinge, openDegrees: 0 } },
    { ...p, motion: { ...hinge, pivotY: Infinity } },
    { ...p, motion: { ...hinge, openDegrees: 181 } },
    { ...p, motion: { kind: 'translation', dx: 0, dy: 0, dz: 1 } },
    { ...p, cable: { state: 'connected' } },
    { ...p, holdOpen: 'guess' },
    { ...p, unexpected: true },
    {
      ...p,
      get motion() {
        invoked = true;
        return hinge;
      },
    },
  ])
    assert.throws(() => analyzeServiceAccess(doc, raw));
  assert.equal(invoked, false);
  const removable = await fixture('removable-top');
  assert.throws(() =>
    analyzeServiceAccess(removable, { ...p, motion: { kind: 'translation', dx: 0, dy: 0, dz: 0 } }),
  );
});
void test('a base foot cannot satisfy the closed lid support check and a pad cannot be selected', async () => {
  const doc = await fixture(),
    p = plan(doc);
  p.installation.supports = [
    {
      id: 'foot',
      label: 'Case foot',
      kind: 'hard-contact',
      state: 'measured',
      role: 'load-bearing',
      axis: 'z',
      datum: { plane: 0, u: 0, v: 0, width: 1, depth: 1 },
      mating: { plane: 0, u: 0, v: 0, width: 1, depth: 1 },
    },
    {
      id: 'pad',
      label: 'Pad',
      kind: 'pad',
      state: 'measured',
      presence: 'installed',
      thickness: 0.1,
      compression: null,
    },
  ];
  assert.equal(analyzeServiceAccess(doc, p).checks.support, 'unknown');
  for (const ids of [['pad'], ['foot', 'foot'], ['missing']])
    assert.throws(() => analyzeServiceAccess(doc, { ...p, closedSupportIds: ids }));
});
void test('a case-mounted latch stays fixed and its lid-mounted keeper moves with the panel', async () => {
  const doc = await fixture();
  const p = plan(doc, [
    [box('latch', 10, 3), 'fixed-latch'],
    [box('keeper', 8, 4), 'moving-keeper'],
  ]);
  p.latchEngaged = 'yes';
  const r = analyzeServiceAccess(doc, p);
  assert.equal(r.checks.latch, 'recorded');
  assert.deepEqual(
    r.paths.map((v) => v.id),
    ['@panel', 'keeper'],
  );
  assert.deepEqual(
    r.sweep.map((v) => v.secondId),
    ['latch', 'latch'],
  );
});
void test('unknown stop withholds open results and tiny angles cannot produce nonfinite bounds', async () => {
  const doc = await fixture(),
    p = plan(doc, [[box('wall', 6, 10), 'fixed']]);
  const r = analyzeServiceAccess(doc, { ...p, motion: { ...hinge, stopDegrees: null } });
  assert.equal(r.opened[0]?.status, 'unknown');
  assert.equal(r.sweep[0]?.status, 'unknown');
  assert.throws(() =>
    analyzeServiceAccess(doc, { ...p, motion: { ...hinge, openDegrees: Number.MIN_VALUE } }),
  );
});
void test('a connected cable with an unknown bend or unrestrained termination never qualifies', async () => {
  const doc = await fixture(),
    p = plan(doc);
  const cable = {
    state: 'connected',
    availableSlack: 4,
    requiredSlack: 3,
    minimumBend: 1,
    routedBend: null,
    strainRelief: 'yes',
  };
  assert.equal(analyzeServiceAccess(doc, { ...p, cable }).checks.cable, 'unknown');
  assert.equal(
    analyzeServiceAccess(doc, { ...p, cable: { ...cable, strainRelief: 'no' } }).checks.cable,
    'conflict',
  );
  const incomplete = analyzeServiceAccess(doc, { ...p, pinchReview: 'hazard', holdOpen: 'none' });
  assert.equal(incomplete.checks.pinch, 'conflict');
  assert.equal(incomplete.checks.holdOpen, 'conflict');
  assert.equal(incomplete.checks.service, 'unknown');
  assert.equal(incomplete.checks.release, 'unknown');
});
void test('moving and fixed empty envelopes can overlap each other while a real part can obstruct clearance', async () => {
  const doc = await fixture();
  const p = plan(doc, [
    [area('cable', 4, 4), 'moving-clearance'],
    [area('exit', 4, 4), 'fixed-clearance'],
    [box('post', 4, 4), 'fixed'],
  ]);
  const r = analyzeServiceAccess(doc, p);
  assert.ok(!r.closed.some((c) => c.firstId === 'cable' && c.secondId === 'exit'));
  assert.equal(
    r.closed.find((c) => c.firstId === 'cable' && c.secondId === 'post')?.status,
    'conflict',
  );
});
