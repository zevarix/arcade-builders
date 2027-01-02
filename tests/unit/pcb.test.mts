import assert from 'node:assert/strict';
import { headerCenter, headerCheck, plugSpace } from '../../.build/editor/editor/pcb-bench.mjs';
import { test } from 'node:test';
import { createPart, defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  createEnclosure,
  type EnclosureDocument,
} from '../../.build/editor/editor/enclosure-model.mjs';
import {
  current,
  serializeMeasuredEnclosure,
  parseEnclosureFile,
  validateMeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  analyzeInstalledGeometry,
  validateInstalledPlan,
  type Volume,
  type InstalledPlan,
} from '../../.build/editor/editor/enclosure-installed.mjs';
import {
  analyzeServiceAccess,
  type ServicePlan,
} from '../../.build/editor/editor/enclosure-service.mjs';
import {
  boardDraft,
  boardKeys,
  boardVolumes,
  mountingCenters,
  profiles,
  portSide,
  readBoards,
  turns,
  type BoardPlacement,
  type BoardProfile,
} from '../../.build/editor/editor/pcb-profile.mjs';

async function fixture(accessStrategy: EnclosureDocument['accessStrategy'] = 'hinged-top') {
  const design = defaultDesign();
  return createEnclosure(
    {
      id: 'case',
      label: 'Measured case',
      mountingMode: 'portable',
      accessStrategy,
      datumLabel: 'Rigid bottom',
      body: {
        kind: 'rectangular',
        width: 20,
        depth: 14,
        rearTop: 7,
        frontTop: 7,
        wallThickness: 0.5,
        baseThickness: 0.5,
        usableInterior: { x: 0.5, y: 0.5, z: 0.5, width: 19, depth: 13, height: 5.5 },
      },
      pose: { x: 1, y: 1, zRear: 6, zFront: 6 },
    },
    normalizeDesign({
      ...design,
      version: 11,
      panel: { ...design.panel, width: 18, depth: 12, thickness: 0.75 },
      parts: [
        {
          ...createPart('stick', 'lever', 4, 4, 'Measured stick'),
          underside: { width: 2, depth: 4, offsetX: 0, offsetY: 0, height: 2 },
        },
        createPart('button', 'other', 14, 4, 'Unknown underside'),
      ],
      groups: [],
    }),
  );
}
function board(profile: BoardProfile = 'advanced-56-pt'): BoardPlacement {
  return { id: 'one', label: 'P1', profile, turn: '90', x: 2, y: 3, z: 1, ...boardDraft(profile) };
}
function plan(doc: EnclosureDocument, b: BoardPlacement, ...extra: Volume[]): InstalledPlan {
  return {
    enclosureId: doc.id,
    sourceSha256: doc.source.sha256,
    datumLabel: doc.datumLabel,
    allowance: 0,
    boards: [b],
    volumes: [...boardVolumes(b), ...extra],
    supports: [],
  };
}
function block(y: number, z: number, x = 2.5): Volume {
  return {
    id: 'block',
    label: 'Retainer',
    state: 'measured',
    purpose: 'occupied',
    role: 'fixed-obstruction',
    location: 'inside',
    geometry: { kind: 'assembly-box', x, y, z, width: 0.25, depth: 0.25, height: 0.25 },
  };
}
function close(actual: number | undefined, expected: number) {
  assert.ok(
    actual !== undefined && Math.abs(actual - expected) < 1e-7,
    String(actual) + ' vs ' + expected,
  );
}

void test('source hole centers and port faces rotate about the new outline corner', () => {
  const p = board();
  assert.deepEqual(
    turns.map((turn) => portSide({ turn }, 'right')),
    ['right', 'front', 'left', 'rear'],
  );
  const centers = mountingCenters(p);
  assert.equal(centers.length, 4);
  close(centers[0]?.x, 2 + (45.31 - 4.182) / 25.4);
  close(centers[0]?.y, 3 + 4.176 / 25.4);
  close(centers[2]?.x, 2 + (45.31 - 41.13) / 25.4);
  close(centers[2]?.y, 3 + 92.138 / 25.4);
  const mini = board('mini-75-pt');
  close(mountingCenters(mini)[0]?.x, 2 + 22 / 25.4);
  close(mountingCenters(mini)[0]?.y, 3 + 2 / 25.4);
  assert.equal(portSide(mini, 'rear'), 'right');
  assert.equal(profiles['advanced-53-b'].ports.right, 'USB-B');
  assert.equal(profiles['advanced-53-c'].ports.right, 'USB-C');
  assert.equal(profiles['basic-54'].ports.left, undefined);
  assert.equal(profiles['basic-54-pt'].ports.left, 'USB-A');
});

void test('Mini 7.0E keeps its drill pattern and rejects passthrough data on import', async () => {
  const base = await fixture(),
    doc = await current(base);
  const mini = { ...board('mini-70'), turn: '0' as const, x: 0, y: 0 };
  const spec = profiles[mini.profile];
  close(spec.width * 25.4, 55);
  close(spec.depth * 25.4, 24);
  assert.ok(spec.bore !== null);
  close(spec.bore * 25.4, 2.05);
  // Drill_PTH_Through.DRL T06, from the rear left of the bare outline.
  assert.deepEqual(
    mountingCenters(mini).map(({ x, y }) => [x * 25.4, y * 25.4].map((v) => Number(v.toFixed(3)))),
    [
      [2, 2],
      [53, 2],
      [53, 22],
      [2, 22],
    ],
  );
  assert.ok(Object.values(boardDraft('mini-70')).every((v) => v === null));
  assert.deepEqual(spec.ports, { rear: 'USB-C' });
  for (const change of [{ passPlug: 1 }, { passBend: 1 }, { profile: 'mini-73' }])
    assert.throws(() => readBoards([{ ...mini, ...change }]));
  const pt = board('mini-75-pt');
  assert.throws(
    () => validateInstalledPlan(base, { ...plan(base, pt), boards: [board('mini-70')] }),
    /Stale board/,
  );
  for (const sample of [pt, { ...board('mini-70'), plug: 0.75 }]) {
    const installation = plan(base, sample);
    const next = await validateMeasuredEnclosure({
      ...doc,
      measurements: { ...doc.measurements, installation },
    });
    const saved = await parseEnclosureFile(await serializeMeasuredEnclosure(next));
    assert.equal(saved.schemaVersion, 2);
    assert.deepEqual(saved.measurements.installation, installation);
  }
});

void test('an incomplete assembly can rule out containment but never establish it', async () => {
  const doc = await fixture();
  for (const profile of boardKeys)
    for (const turn of turns) {
      const { width, depth } = profiles[profile];
      const across = turn === '0' || turn === '180';
      const p = {
        ...board(profile),
        turn,
        x: 19.5 - (across ? width : depth),
        y: 13.5 - (across ? depth : width),
        left: null,
        right: null,
        rear: null,
        front: null,
        rise: null,
        drop: null,
      };
      const installation = plan(doc, p);
      const touching = analyzeInstalledGeometry(doc, installation);
      assert.equal(touching.volumes[0]?.interior.status, 'unknown');
      const inset = analyzeInstalledGeometry(doc, { ...installation, allowance: 0.01 });
      const body = inset.volumes[0];
      assert.equal(body?.interior.status, 'conflict');
      assert.match(body?.interior.message ?? '', /right, front/);
      assert.equal(body?.state, 'unknown');
      assert.equal(body?.bounds, null);
      assert.ok(inset.pairs.every((pair) => pair.status === 'unknown'));
      assert.equal(inset.qualification, 'not-qualified');
      const shifted = plan(doc, { ...p, x: p.x + 0.01 });
      assert.equal(
        analyzeInstalledGeometry(doc, { ...shifted, allowance: null }).volumes[0]?.interior.status,
        'conflict',
      );
    }
});

void test('partial measurements check only known reach after rotation and keep volumes unknown', async () => {
  const doc = await fixture();
  const check = (p: BoardPlacement) => {
    const installation = plan(doc, p);
    const report = analyzeInstalledGeometry(doc, installation);
    assert.ok(report.volumes.every((v) => v.state === 'unknown' && !v.bounds));
    assert.ok(installation.volumes.every((v) => v.state === 'unknown'));
    return report.volumes.filter((v) => v.interior.status === 'conflict').map((v) => v.id);
  };
  const mini = { ...board('mini-70'), x: 18.5 };
  assert.deepEqual(check(mini), []);
  // The bare 24 mm depth fits in the remaining inch. Rear now faces right.
  assert.deepEqual(check({ ...mini, rear: 0.1 }), ['pcb-one-body']);
  assert.deepEqual(check({ ...mini, front: 0.1 }), []);
  assert.deepEqual(check({ ...mini, drop: 0.6 }), ['pcb-one-body']);
  assert.deepEqual(check({ ...mini, rise: 5.1 }), ['pcb-one-body']);
  assert.deepEqual(
    check({ ...mini, postHeight: 0.6 }),
    [0, 1, 2, 3].map((i) => 'pcb-one-post' + i),
  );
  assert.deepEqual(check({ ...mini, postWidth: 0.5 }), ['pcb-one-post0', 'pcb-one-post1']);
  const basic = {
    ...board('basic-54-pt'),
    y: 0.8,
    passPlug: 0.2,
    passBend: 0.2,
    bend: 9.5,
    lift: 5.1,
  };
  assert.deepEqual(check(basic), ['pcb-one-leftbend', 'pcb-one-rightbend', 'pcb-one-lift']);
  assert.deepEqual(
    check({ ...basic, passPlug: 0.4, passBend: null, plug: 9.5, bend: null, lift: null }),
    ['pcb-one-leftplug', 'pcb-one-rightplug'],
  );
  assert.deepEqual(check({ ...basic, passPlug: null, bend: 0.1, lift: null }), []);
  // An oversized board may start outside the interior. Its near plug edge
  // can still move inward when overhang is measured, so flag only the board.
  assert.deepEqual(check({ ...mini, x: -1, plug: 0.05 }), ['pcb-one-body']);
});

void test('a blocked plug stays distinct from board, bend and missing passthrough measurements', async () => {
  const doc = await fixture();
  const p = { ...board(), plug: 1, bend: 0.6, postWidth: 0.2, postHeight: 0.5 };
  const report = analyzeInstalledGeometry(doc, plan(doc, p, block(7.25, 1)));
  const find = (key: string) => report.volumes.find((v) => v.id === 'pcb-one-' + key);
  close(find('body')?.bounds?.min.y, 3 - 0.59 / 25.4);
  close(find('body')?.bounds?.max.y, 3 + (96.3 + 2.77) / 25.4);
  close(find('rightplug')?.bounds?.min.y, 3 + (96.3 + 2.77) / 25.4);
  close(find('rightbend')?.bounds?.min.y, 4 + (96.3 + 2.77) / 25.4);
  close(find('post0')?.bounds?.min.z, 0.5);
  const collisions = report.pairs.filter((pair) => pair.status === 'conflict');
  assert.deepEqual(
    collisions.map((pair) => pair.firstId),
    ['pcb-one-rightplug'],
  );
  assert.equal(find('leftplug')?.state, 'unknown');
  assert.equal(find('lift')?.bounds, null);
  assert.equal(
    boardVolumes({ ...p, plug: null }).find((v) => v.id.endsWith('rightbend'))?.state,
    'unknown',
  );
  assert.equal(report.qualification, 'not-qualified');
});

void test('check interior, frozen control underside and other boards independently', async () => {
  const doc = await fixture();
  const p = { ...board(), x: 4, z: 4 };
  const other = { ...board(), id: 'two', x: 4, z: 4, label: 'P2' };
  const report = analyzeInstalledGeometry(doc, {
    ...plan(doc, p, ...boardVolumes(other)),
    boards: [p, other],
  });
  assert.ok(
    report.pairs.some(
      (pair) =>
        pair.status === 'conflict' &&
        pair.firstId === 'pcb-one-body' &&
        pair.secondId === '@under-lever',
    ),
  );
  assert.ok(
    report.pairs.some(
      (pair) =>
        pair.status === 'conflict' &&
        pair.firstId === 'pcb-one-body' &&
        pair.secondId === 'pcb-two-body',
    ),
  );
  assert.ok(report.sourceReferences.some((r) => r.status === 'unknown'));
  assert.equal(
    analyzeInstalledGeometry(doc, plan(doc, { ...p, x: 0 })).volumes[0]?.interior.status,
    'conflict',
  );
});

void test('service path checks the open lid and obstruction without colliding with its own posts', async () => {
  const doc = await fixture(),
    p = { ...board(), lift: 1, postHeight: 0.3, postWidth: 0.15 };
  const installation = plan(doc, p, block(4, 1.75));
  installation.allowance = 0.05;
  const service: ServicePlan = {
    installation,
    closedSupportIds: [],
    bindings: installation.volumes.map((v) => ({
      id: v.id,
      role:
        v.role === 'service' ? 'service' : v.purpose === 'occupied' ? 'fixed' : 'fixed-clearance',
    })),
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 1,
      pivotZ: 6,
      openDegrees: 90,
      stopDegrees: 100,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'unknown' },
  };
  const result = analyzeServiceAccess(doc, service);
  assert.deepEqual(
    result.service.filter((s) => s.status === 'conflict').map((s) => s.secondId),
    ['block'],
  );
  assert.equal(result.checks.cable, 'unknown');
});

void test('short posts flag the mounting plane in the shared report without rejecting normal contact', async () => {
  const doc = await fixture();
  const check = (postHeight: number | null, drop: number | null, postWidth: number | null = 0.2) =>
    analyzeInstalledGeometry(doc, plan(doc, { ...board(), drop, postHeight, postWidth })).pairs;
  const pairs = check(0.05, 0.1);
  assert.deepEqual(
    pairs.map((pair) => pair.secondId),
    ['pcb-one-post0', 'pcb-one-post1', 'pcb-one-post2', 'pcb-one-post3'],
  );
  for (const pair of pairs) {
    assert.equal(pair.status, 'conflict');
    assert.equal(pair.firstId, 'pcb-one-body');
    assert.equal(pair.separationAxis, 'z');
    close(pair.axisGap ?? undefined, -0.05);
  }
  assert.equal(check(0.05, 0.1, null).length, 4);
  assert.deepEqual(check(0.1, 0.1), []);
  assert.deepEqual(check(0.2, 0.1), []);
  assert.deepEqual(check(null, 0.1), []);
  assert.deepEqual(check(0.1, null), []);
});

for (const hinge of [false, true])
  void test(
    'board removal follows its ' +
      (hinge ? 'hinged' : 'translated') +
      ' owner, manual service zones stay put',
    async () => {
      const doc = await fixture(hinge ? 'hinged-top' : 'removable-top');
      const p = { ...board(), lift: 1, postHeight: 0.3, postWidth: 0.15 };
      // At 90 degrees around (Y=1, Z=6), (4,1.75) moves to (5.25,9).
      const obstacle = hinge ? block(5, 9) : block(4, 1.75, 7.5);
      const manual: Volume = {
        ...block(4, 1.75),
        id: 'manual',
        purpose: 'required-empty',
        role: 'service',
      };
      const installation = plan(doc, p, obstacle, manual);
      const motion: ServicePlan['motion'] = hinge
        ? {
            kind: 'hinge',
            style: 'continuous',
            axis: 'x',
            pivotY: 1,
            pivotZ: 6,
            openDegrees: 90,
            stopDegrees: 100,
          }
        : { kind: 'translation', dx: 5, dy: 0, dz: 0 };
      const service: ServicePlan = {
        installation,
        closedSupportIds: [],
        bindings: installation.volumes.map((v) => ({
          id: v.id,
          role:
            v.role === 'service'
              ? 'service'
              : v.role === 'fixed-obstruction'
                ? 'fixed'
                : v.purpose === 'occupied'
                  ? 'attached'
                  : 'moving-clearance',
        })),
        motion,
        latchEngaged: 'unknown',
        holdOpen: 'unknown',
        pinchReview: 'unknown',
        cable: { state: 'unknown' },
      };
      const result = analyzeServiceAccess(doc, service);
      assert.equal(result.checks.service, 'conflict');
      assert.equal(
        result.service.find((c) => c.firstId === 'pcb-one-lift' && c.secondId === 'block')?.status,
        'conflict',
      );
      assert.equal(
        result.service.find((c) => c.firstId === 'manual' && c.secondId === 'block')?.status,
        'meets-modeled-condition',
      );
      assert.equal(
        result.opened.find((c) => c.firstId === 'pcb-one-body' && c.secondId === 'block')?.status,
        'meets-modeled-condition',
      );
      assert.ok(result.paths.find((path) => path.id === 'pcb-one-lift')?.opened);
      assert.ok(!result.paths.some((path) => path.id === 'manual'));
      assert.ok(!result.sweep.some((c) => c.firstId === 'pcb-one-lift'));
      const unknown = analyzeServiceAccess(doc, { ...service, motion: null });
      assert.equal(
        unknown.service.find((c) => c.firstId === 'pcb-one-lift' && c.secondId === 'block')?.status,
        'unknown',
      );
    },
  );

void test('replacement preserves placement, invalidates old boxes and round-trips through enclosure files', async () => {
  const base = await fixture(),
    doc = await current(base);
  const old = { ...board(), postHeight: 0.2, passPlug: 1, passBend: 2, plug: 0.75 };
  const replacement: BoardPlacement = { ...old, profile: 'basic-54', ...boardDraft('basic-54') };
  assert.equal(replacement.x, old.x);
  assert.equal(replacement.turn, old.turn);
  assert.equal(replacement.postHeight, null);
  assert.equal(replacement.passPlug, null);
  assert.equal(boardVolumes(replacement).length, 8);
  assert.ok(boardVolumes(replacement).every((v) => v.state === 'unknown'));
  assert.throws(
    () => validateInstalledPlan(base, { ...plan(base, old), boards: [replacement] }),
    /Stale board/,
  );
  assert.throws(() => readBoards([{ ...replacement, passPlug: 1 }]));
  assert.throws(() => readBoards([{ ...old, profile: 'mini-73' }]));
  assert.throws(() => readBoards([{ ...old, postWidth: -1 }]));
  assert.throws(() => readBoards([{ ...old, turn: '45' }]));
  assert.throws(
    () => validateInstalledPlan(base, { ...plan(base, old), boards: [old, old] }),
    /Duplicate/,
  );
  const next = await validateMeasuredEnclosure({
    ...doc,
    measurements: { ...doc.measurements, installation: plan(base, old) },
  });
  const restored = await parseEnclosureFile(await serializeMeasuredEnclosure(next));
  assert.deepEqual(restored, next);
  assert.deepEqual(next.source, doc.source);
});

void test('H1 source positions rotate with the board and the worksheet compares one component without inventing the assembly', () => {
  const inch = (mm: number) => mm / 25.4;
  const base = board('advanced-56-pt');
  const p = { ...base, x: inch(40), y: inch(50), turn: '90' as const };
  close(headerCenter(p)?.x, inch(40 + 45.31 - 41.677));
  close(headerCenter(p)?.y, inch(72.337));
  const small = { ...p, profile: 'mini-70' as const };
  close(headerCenter(small)?.x, inch(42.6));
  close(headerCenter(small)?.y, inch(87));
  assert.equal(headerCheck(inch(1.6), null), null);
  assert.equal(headerCheck(0, 0), null);
  const flush = headerCheck(inch(1.6), 0);
  close(flush?.rise, inch(10.2));
  close(flush?.drop, inch(1.4));
  const high = headerCheck(inch(1.6), inch(1.4));
  assert.equal(high?.through, false);
  close(high?.rise, inch(11.6));
  close(high?.drop, 0);
  assert.equal(plugSpace(small, 1, 1), null);
  close(plugSpace({ ...p, x: NaN, y: NaN }, null, null)?.pitch, inch(14));
  for (const turn of ['0', '90', '180', '270'] as const) {
    const pose = { ...base, turn };
    close(plugSpace(pose, null, null)?.pitch, inch(14));
    assert.equal(plugSpace(pose, null, 1)?.free, null);
    close(plugSpace(pose, inch(6), inch(7))?.free ?? undefined, inch(1));
    close(plugSpace(pose, inch(6), inch(9))?.free ?? undefined, inch(-1));
  }
});
