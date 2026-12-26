import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPart, defaultDesign, normalizeDesign } from './.build/editor/model.mjs';
import {
  createEnclosure,
  type EnclosureDocument,
} from './.build/editor/editor/enclosure-model.mjs';
import {
  current,
  serializeMeasuredEnclosure,
  parseEnclosureFile,
  validateMeasuredEnclosure,
} from './.build/editor/editor/enclosure-measurements.mjs';
import {
  analyzeInstalledGeometry,
  validateInstalledPlan,
  type Volume,
  type InstalledPlan,
} from './.build/editor/editor/enclosure-installed.mjs';
import {
  analyzeServiceAccess,
  type ServicePlan,
} from './.build/editor/editor/enclosure-service.mjs';
import {
  boardDraft,
  boardVolumes,
  mountingCenters,
  profiles,
  portSide,
  readBoards,
  turns,
  type BoardPlacement,
  type BoardProfile,
} from './.build/editor/editor/pcb-profile.mjs';

async function fixture() {
  const design = defaultDesign();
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
function block(y: number, z: number): Volume {
  return {
    id: 'block',
    label: 'Retainer',
    state: 'measured',
    purpose: 'occupied',
    role: 'fixed-obstruction',
    location: 'inside',
    geometry: { kind: 'assembly-box', x: 2.5, y, z, width: 0.25, depth: 0.25, height: 0.25 },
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
