import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { createPart, defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  BROOK_BOARD_VARIANT_IDS,
  brookBoardSpecs,
} from '../../.build/editor/hardware/brook-encoders.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { assemblySolids, measuredAssembly } from '../../.build/editor/editor/assembly-solids.mjs';
import { newCabinet, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  hardwarePositions,
  matchBoard,
  mountEncoder,
} from '../../.build/editor/editor/controller-hardware-model.mjs';
import {
  addDockConfiguration,
  ensureConfigurations,
} from '../../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { switchProjectConfiguration } from '../../.build/editor/editor/dock-restore.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { deriveEnclosureGeometry } from '../../.build/editor/editor/enclosure-geometry.mjs';
import {
  analyzeInstalledGeometry,
  type InstalledPlan,
  type Volume,
} from '../../.build/editor/editor/enclosure-installed.mjs';
import {
  current,
  parseEnclosureFile,
  serializeMeasuredEnclosure,
  validateMeasuredEnclosure,
  type MeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  createEnclosure,
  type EnclosureDocument,
} from '../../.build/editor/editor/enclosure-model.mjs';
import {
  analyzeServiceAccess,
  type ServicePlan,
} from '../../.build/editor/editor/enclosure-service.mjs';
import {
  analyzeBoardPlacement,
  boardPlacementHtmlSection,
  checkSwapBoardPlacements,
  inchesToMm,
  mountingCentersWithUnits,
} from '../../.build/editor/editor/encoder-placement.mjs';
import { createCatalogEncoder } from '../../.build/editor/editor/encoder-profiles.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { geometry as equipmentGeometry } from '../../.build/editor/editor/equipment-geometry.mjs';
import { emptyEquipment } from '../../.build/editor/editor/equipment-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { headerCenter } from '../../.build/editor/editor/pcb-bench.mjs';
import { boardChecks } from '../../.build/editor/editor/pcb-editor.mjs';
import {
  boardDraft,
  boardKeys,
  boardLimits,
  boardScheduleRows,
  boardSockets,
  boardVolumes,
  brookBoardKeys,
  isBrookProfile,
  isPico,
  mountingCenters,
  profileEvidenceBoundary,
  profiles,
  readBoards,
  turns,
  type BoardPlacement,
  type BoardProfile,
} from '../../.build/editor/editor/pcb-profile.mjs';
import { cabinetPlan } from '../../.build/editor/editor/sheet-plan.mjs';
import { hardwareFixture } from '../controller-hardware.mts';

const inch = (mm: number) => mm / 25.4;

function close(actual: number | null | undefined, expected: number, eps = 1e-4) {
  assert.ok(
    actual !== null && actual !== undefined && Math.abs(actual - expected) <= eps,
    `Expected ${String(actual)} to be within ${eps} of ${expected}`,
  );
}

async function testEnclosure(
  accessStrategy: EnclosureDocument['accessStrategy'] = 'hinged-top',
): Promise<MeasuredEnclosure> {
  const design = defaultDesign();
  const base = await createEnclosure(
    {
      id: 'brook-case',
      label: 'Brook Measured Stick',
      mountingMode: 'portable',
      accessStrategy,
      datumLabel: 'Rigid floor',
      body: {
        kind: 'rectangular',
        width: 18,
        depth: 12,
        rearTop: 4,
        frontTop: 4,
        wallThickness: 0.5,
        baseThickness: 0.5,
        usableInterior: { x: 0.5, y: 0.5, z: 0.5, width: 17, depth: 11, height: 3.0 },
      },
      pose: { x: 1, y: 1, zRear: 3.5, zFront: 3.5 },
    },
    normalizeDesign({
      ...design,
      version: 11,
      panel: { ...design.panel, width: 16, depth: 10, thickness: 0.5 },
      parts: [
        {
          ...createPart('stick', 'lever', 4, 4, 'Measured lever'),
          underside: { width: 2.2, depth: 3.8, offsetX: 0, offsetY: 0, height: 1.5 },
        },
        {
          ...createPart('button', 'btn1', 9, 4, 'Action 1'),
          underside: { width: 1.2, depth: 1.2, offsetX: 0, offsetY: 0, height: 1.0 },
        },
      ],
      groups: [],
    }),
  );
  return current(base);
}

function measuredBoard(
  profile: BoardProfile,
  overrides: Partial<BoardPlacement> = {},
): BoardPlacement {
  return {
    ...boardDraft(profile),
    id: 'enc-p1',
    label: 'Player 1 PCB',
    profile,
    turn: '0',
    x: 6,
    y: 4,
    z: 0.85,
    rise: inch(14),
    drop: inch(2.5),
    left: 0,
    right: inch(2.5),
    rear: 0,
    front: 0,
    postHeight: inch(6),
    postWidth: inch(5),
    plug: inch(22),
    bend: inch(18),
    lift: inch(15),
    ...overrides,
  };
}

function obstacleBox(
  id: string,
  label: string,
  x: number,
  y: number,
  z: number,
  width = 0.4,
  depth = 0.4,
  height = 0.4,
): Volume {
  return {
    id,
    label,
    state: 'measured',
    purpose: 'occupied',
    role: 'fixed-obstruction',
    location: 'inside',
    geometry: { kind: 'assembly-box', x, y, z, width, depth, height },
  };
}

function buildInstallation(
  enc: MeasuredEnclosure,
  boards: BoardPlacement[],
  extra: Volume[] = [],
  allowance: number | null = 0,
): InstalledPlan {
  return {
    enclosureId: enc.id,
    sourceSha256: enc.source.sha256,
    datumLabel: enc.datumLabel,
    allowance,
    boards,
    volumes: [...boards.flatMap(boardVolumes), ...extra],
    supports: [],
  };
}

void test('all 9 legacy OSC/Pico profiles stay byte-compatible while all 5 Brook profiles are isolated and never infer fastener sizes', () => {
  const legacyKeys = [
    'advanced-56-pt',
    'advanced-53-c',
    'advanced-53-b',
    'basic-54-pt',
    'basic-54',
    'mini-75-pt',
    'mini-70',
    'pico-r3',
    'pico-h',
  ] as const;
  assert.deepEqual(boardKeys, [...legacyKeys, ...BROOK_BOARD_VARIANT_IDS]);
  assert.deepEqual(brookBoardKeys, BROOK_BOARD_VARIANT_IDS);

  // Legacy 9 profiles preserve non-null nominal PCB bores and old JSON shape without optional keys.
  for (const key of legacyKeys) {
    assert.equal(isBrookProfile(key), false);
    assert.equal(typeof profiles[key].bore, 'number');
    assert.equal(profileEvidenceBoundary(key).fastenerSizeInferred, false);
    const legacyBoard: BoardPlacement = {
      ...boardDraft(key),
      id: 'legacy-' + key,
      label: 'Legacy',
      profile: key,
      turn: '0',
      x: 2,
      y: 2,
      z: 1,
    };
    const roundTripped = readBoards(JSON.parse(JSON.stringify([legacyBoard])));
    assert.deepEqual(roundTripped, [legacyBoard]);
    assert.equal(Object.hasOwn(required(roundTripped[0]), 'headerRise'), false);
    assert.equal(Object.hasOwn(required(roundTripped[0]), 'breakoutRise'), false);
    assert.equal(Object.hasOwn(required(roundTripped[0]), 'accessoryClearance'), false);
  }
  assert.throws(() =>
    readBoards([
      {
        ...boardDraft('pico-r3'),
        id: 'bad',
        label: 'Bad',
        profile: 'pico-r3',
        turn: '0',
        x: 1,
        y: 1,
        z: 1,
        header: 1,
      },
    ]),
  );

  // All 5 Brook profiles match hardware/brook-encoders.mts dimensions, keep bore === null,
  // never infer drill/screw size, return null from headerCenter(), and confine gen-5-layout.png
  // strictly to brook-gen5-full.
  for (const brookId of BROOK_BOARD_VARIANT_IDS) {
    assert.equal(isBrookProfile(brookId), true);
    assert.equal(isPico(brookId), false);
    const profile = profiles[brookId];
    const hwSpec = brookBoardSpecs[brookId];
    const boundary = profileEvidenceBoundary(brookId);
    close(inchesToMm(profile.width), hwSpec.dimensionsMm.width, 1e-3);
    close(inchesToMm(profile.depth), hwSpec.dimensionsMm.depth, 1e-3);
    assert.equal(profile.bore, null);
    assert.equal(boundary.fastenerSizeInferred, false);
    assert.equal(headerCenter({ profile: brookId, turn: '0', x: 1, y: 1 }), null);
    assert.equal(headerCenter({ profile: brookId, turn: '90', x: 1, y: 1 }), null);

    if (brookId === 'brook-gen5-full') {
      assert.equal(boundary.layoutSource, 'ev-brook-gen5-layout');
      assert.equal(boundary.mountingCentersSource, 'drawing-pitch-only');
      assert.deepEqual(boundary.holeSpacingMm, [87.71, 36.96]);
      assert.equal(boundary.holeEdgeOffsetVerified, false);
      assert.equal(boundary.pcbHoleDiameterMm, 3.3);
      assert.equal(profile.holes.length, 4);
      assert.deepEqual(
        boardSockets({ profile: brookId, turn: '0', x: 0, y: 0 }).map((s) => [s.type, s.side]),
        [['B', 'right']],
      );
    } else {
      assert.equal(boundary.layoutSource, null);
      assert.equal(boundary.mountingCentersSource, 'unverified');
      assert.equal(boundary.holeSpacingMm, null);
      assert.equal(profile.holes.length, 0);
      const report = mountingCentersWithUnits({
        id: 'check-' + brookId,
        profile: brookId,
        turn: '0',
        x: 2,
        y: 2,
      });
      assert.deepEqual(report.centers, []);
      assert.equal(report.verified, false);
      assert.equal(report.boreIn, null);
      assert.equal(report.boreMm, null);
      assert.equal(report.fastenerSizeInferred, false);
      assert.match(report.note, /never inherit gen-5-layout\.png/i);
    }

    if (brookId === 'brook-gen5-mini' || brookId === 'brook-gen5x-mini') {
      assert.equal(profile.sockets.length, 0);
      assert.equal(boundary.requiresExternalBreakout, true);
    } else {
      assert.equal(profile.sockets.length, 1);
      assert.equal(boundary.requiresExternalBreakout, false);
    }
    assert.equal(boundary.requiresBatteryAndAntennaClearance, brookId === 'brook-gen5w-full');
  }
});

void test('Brook Gen-5 full-size mounting centers match gen-5-layout.png pitch in in and mm across 0/90/180/270 turns and after JSON reopen', async () => {
  const anchorXmm = 40;
  const anchorYmm = 50;
  const enc = await testEnclosure();

  for (const turn of turns) {
    const board = measuredBoard('brook-gen5-full', {
      id: 'gen5-turn-' + turn,
      turn,
      x: inch(anchorXmm),
      y: inch(anchorYmm),
      headerRise: inch(8),
    });
    const before = mountingCentersWithUnits(board);
    assert.equal(before.centers.length, 4);
    assert.equal(before.layoutSource, 'ev-brook-gen5-layout');
    assert.equal(before.boreIn, null);
    assert.equal(before.boreMm, null);
    assert.equal(before.fastenerSizeInferred, false);
    assert.equal(before.holeEdgeOffsetVerified, false);

    // Check pairwise spacing matches official gen-5-layout.png (87.71 × 36.96 mm) in BOTH mm and inches.
    const xsMm = [...new Set(before.centers.map((c) => Number(c.xMm.toFixed(3))))].sort(
      (a, b) => a - b,
    );
    const ysMm = [...new Set(before.centers.map((c) => Number(c.yMm.toFixed(3))))].sort(
      (a, b) => a - b,
    );
    assert.equal(xsMm.length, 2);
    assert.equal(ysMm.length, 2);
    const spanXmm = required(xsMm[1]) - required(xsMm[0]);
    const spanYmm = required(ysMm[1]) - required(ysMm[0]);
    const across = turn === '0' || turn === '180';
    close(spanXmm, across ? 87.71 : 36.96, 1e-3);
    close(spanYmm, across ? 36.96 : 87.71, 1e-3);

    const xsIn = [...new Set(before.centers.map((c) => Number(c.xIn.toFixed(6))))].sort(
      (a, b) => a - b,
    );
    const ysIn = [...new Set(before.centers.map((c) => Number(c.yIn.toFixed(6))))].sort(
      (a, b) => a - b,
    );
    close(required(xsIn[1]) - required(xsIn[0]), inch(across ? 87.71 : 36.96), 1e-5);
    close(required(ysIn[1]) - required(ysIn[0]), inch(across ? 36.96 : 87.71), 1e-5);

    // Verify exact round-trip precision via readBoards(JSON.parse(JSON.stringify(...))) AND MeasuredEnclosure persistence.
    const reopenedBoards = readBoards(JSON.parse(JSON.stringify([board])));
    const reopened = required(reopenedBoards[0]);
    assert.deepEqual(reopened, board);
    assert.deepEqual(mountingCentersWithUnits(reopened), before);
    assert.deepEqual(mountingCenters(reopened), mountingCenters(board));

    const installation = buildInstallation(enc, [board]);
    const savedDoc = await validateMeasuredEnclosure({
      ...enc,
      measurements: { ...enc.measurements, installation },
    });
    const parsedDoc = await parseEnclosureFile(await serializeMeasuredEnclosure(savedDoc));
    assert.equal(parsedDoc.schemaVersion, 2);
    const parsedBoard = required(parsedDoc.measurements.installation?.boards?.[0]);
    assert.deepEqual(mountingCentersWithUnits(parsedBoard), before);
  }
});

void test('clear, obstructed, and unmeasured scenarios cover Gen-5 clear, Mini + breakout conflict, blocked USB plug/bend, lid/harness sweep, and Gen-5W battery/antenna', async () => {
  const enc = await testEnclosure('hinged-top');

  // 1. Clear full-size Gen-5 placement
  const clearGen5 = measuredBoard('brook-gen5-full', {
    id: 'gen5-clear',
    label: 'Gen-5 Clear',
    x: 6,
    y: 7,
    z: 0.9,
    headerRise: inch(8),
    plug: inch(20),
    bend: inch(15),
    lift: inch(14),
  });
  const clearReview = analyzeBoardPlacement(clearGen5, enc);
  assert.equal(clearReview.status, 'clear');
  assert.equal(clearReview.qualification, 'not-qualified');
  assert.deepEqual(clearReview.conflicts, []);
  assert.deepEqual(clearReview.affectedVolumeIds, []);
  assert.equal(clearReview.envelopes.boardFootprint.status, 'clear');
  assert.equal(clearReview.envelopes.pluggedVolume.status, 'clear');
  assert.equal(clearReview.envelopes.insertionPath[0]?.status, 'clear');
  assert.equal(clearReview.envelopes.cableBendEnvelope[0]?.status, 'clear');
  assert.equal(clearReview.envelopes.coverRemovalSweep.status, 'clear');
  assert.equal(clearReview.envelopes.accessoryEnvelope, null);
  // Keep plugged volume, insertion path, cable bend, and cover removal geometrically distinct.
  const plugEnv = required(clearReview.envelopes.insertionPath[0]);
  const bendEnv = required(clearReview.envelopes.cableBendEnvelope[0]);
  const liftEnv = clearReview.envelopes.coverRemovalSweep;
  assert.ok(required(bendEnv.boundsIn).min.x >= required(plugEnv.boundsIn).max.x - 1e-7);
  assert.ok(
    required(liftEnv.boundsIn).min.z >=
      required(clearReview.envelopes.boardFootprint.boundsIn).max.z + inch(8) - 1e-7,
  );
  // Even a clear modeled placement still reports unverified evidence holds (edge offsets, fastener size).
  assert.ok(clearReview.uncheckedDimensions.some((u) => u.includes('87.71 × 36.96 mm')));
  assert.ok(clearReview.uncheckedDimensions.some((u) => u.includes('never inferred')));

  // 2. Obstructed Mini + external breakout height conflict
  const obstructedMini = measuredBoard('brook-gen5-mini', {
    id: 'mini-tall',
    label: 'Gen-5 Mini Breakout',
    x: 10,
    y: 7,
    z: 2.2,
    rise: inch(10),
    drop: inch(2),
    right: 0,
    plug: null,
    bend: null,
    breakoutRise: inch(35), // pushes pcb-mini-tall-breakout well above usableInterior max Z (3.5 in)
    lift: inch(10),
  });
  const miniReview = analyzeBoardPlacement(obstructedMini, enc);
  assert.equal(miniReview.status, 'obstructed');
  assert.equal(miniReview.envelopes.boardFootprint.status, 'clear');
  assert.equal(miniReview.envelopes.pluggedVolume.status, 'obstructed');
  assert.ok(
    miniReview.conflicts.some(
      (c) => c.volumeId === 'pcb-mini-tall-breakout' && c.category === 'breakout-height',
    ),
  );
  assert.ok(miniReview.affectedVolumeIds.includes('pcb-mini-tall-breakout'));

  // 3. Blocked USB plug insertion vs cable bend clearance conflict
  const plugBoard = measuredBoard('brook-gen5x-full', {
    id: 'gen5x-plug',
    label: 'Gen-5X USB Block',
    x: 6,
    y: 7,
    z: 0.9,
    plug: inch(22),
    bend: inch(18),
    lift: inch(12),
  });
  // Right edge of populated board is x + (96.01 + 2.5)/25.4 ≈ 9.878 in.
  // Place an obstacle at x = 10.1 in (inside rightplug band [9.878, 10.744], clear of rightbend [10.744, 11.453]).
  const plugBlocker = obstacleBox('usb-post', 'Case Rib', 10.1, 7.5, 1.0, 0.3, 0.3, 0.5);
  const plugInst = buildInstallation(enc, [plugBoard], [plugBlocker]);
  const plugReview = analyzeBoardPlacement(plugBoard, enc, { installation: plugInst });
  assert.equal(plugReview.status, 'obstructed');
  assert.equal(plugReview.envelopes.boardFootprint.status, 'clear');
  assert.equal(plugReview.envelopes.pluggedVolume.status, 'obstructed');
  assert.equal(plugReview.envelopes.insertionPath[0]?.status, 'obstructed');
  assert.equal(plugReview.envelopes.cableBendEnvelope[0]?.status, 'clear');
  assert.ok(
    plugReview.conflicts.some(
      (c) =>
        c.volumeId === 'pcb-gen5x-plug-rightplug' &&
        c.targetId === 'usb-post' &&
        c.category === 'plug-insertion',
    ),
  );
  // Move the obstacle into the cable bend zone (x = 11.0 in) -> flags cable-bend only!
  const bendBlocker = obstacleBox('bend-wall', 'Harness Clip', 11.0, 7.5, 1.0, 0.3, 0.3, 0.5);
  const bendReview = analyzeBoardPlacement(plugBoard, enc, {
    installation: buildInstallation(enc, [plugBoard], [bendBlocker]),
  });
  assert.equal(bendReview.envelopes.pluggedVolume.status, 'clear');
  assert.equal(bendReview.envelopes.insertionPath[0]?.status, 'clear');
  assert.equal(bendReview.envelopes.cableBendEnvelope[0]?.status, 'obstructed');
  assert.ok(
    bendReview.conflicts.some(
      (c) => c.volumeId === 'pcb-gen5x-plug-rightbend' && c.category === 'cable-bend',
    ),
  );

  // 4. Lid / harness collision during cover removal (lift sweep + connected cable conflict + harness box)
  const liftBoard = measuredBoard('brook-gen5-full', {
    id: 'gen5-lift',
    label: 'Gen-5 Removal',
    x: 6,
    y: 7,
    z: 0.9,
    lift: inch(25),
  });
  const overheadClip = obstacleBox('lid-brace', 'Lid Cross Brace', 7.0, 7.5, 1.8, 0.5, 0.5, 0.4);
  const liftInst = buildInstallation(enc, [liftBoard], [overheadClip]);
  const liftService: Omit<ServicePlan, 'installation'> = {
    closedSupportIds: [],
    bindings: liftInst.volumes.map((v) => ({
      id: v.id,
      role:
        v.role === 'service' ? 'service' : v.purpose === 'occupied' ? 'fixed' : 'fixed-clearance',
    })),
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 1,
      pivotZ: 3.5,
      openDegrees: 90,
      stopDegrees: 100,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: {
      state: 'connected',
      availableSlack: 1.0,
      requiredSlack: 2.5,
      minimumBend: 0.75,
      routedBend: 0.5,
      strainRelief: 'yes',
    },
  };
  const liftReview = analyzeBoardPlacement(liftBoard, enc, {
    installation: liftInst,
    service: liftService,
    harnessClearanceBoxes: [
      {
        id: 'harness-20pin',
        label: '20-Pin Loom',
        bounds: { min: { x: 6.5, y: 7.2, z: 1.6 }, max: { x: 8.5, y: 8.2, z: 2.1 } },
      },
    ],
  });
  assert.equal(liftReview.status, 'obstructed');
  assert.equal(liftReview.envelopes.coverRemovalSweep.status, 'obstructed');
  assert.ok(
    liftReview.conflicts.some(
      (c) => c.volumeId === 'pcb-gen5-lift-lift' && c.targetId === 'lid-brace',
    ),
  );
  assert.ok(
    liftReview.conflicts.some(
      (c) =>
        c.volumeId === 'pcb-gen5-lift-lift' &&
        c.targetId === 'harness-20pin' &&
        c.category === 'lid-or-harness-sweep',
    ),
  );
  assert.ok(
    liftReview.conflicts.some(
      (c) => c.targetId === '@service-cable' && c.category === 'lid-or-harness-sweep',
    ),
  );

  // 5. Unmeasured / partial model listing every unchecked dimension explicitly (including Gen-5W battery/antenna)
  const unmeasuredGen5W: BoardPlacement = {
    ...boardDraft('brook-gen5w-full'),
    id: 'gen5w-partial',
    label: 'Gen-5W Unmeasured',
    profile: 'brook-gen5w-full',
    turn: '0',
    x: 6,
    y: 7,
    z: 0.9,
  };
  const partialReview = analyzeBoardPlacement(unmeasuredGen5W, enc);
  assert.equal(partialReview.status, 'unmeasured');
  assert.equal(partialReview.envelopes.accessoryEnvelope?.status, 'unmeasured');
  assert.equal(partialReview.envelopes.accessoryEnvelope?.direction, null);
  assert.equal(partialReview.envelopes.accessoryEnvelope?.boundsIn, null);
  assert.equal(partialReview.envelopes.accessoryEnvelope?.boundsMm, null);
  assert.ok(partialReview.uncheckedDimensions.some((u) => u.includes('rise')));
  assert.ok(partialReview.uncheckedDimensions.some((u) => u.includes('accessoryClearance')));
  assert.ok(partialReview.uncheckedDimensions.some((u) => u.includes('battery')));
  assert.ok(partialReview.uncheckedDimensions.some((u) => u.includes('antenna')));
  assert.ok(
    partialReview.uncheckedDimensions.some((u) => u.includes('never inherit gen-5-layout.png')),
  );

  // Gen-5W battery/antenna clearance never projects onto an assumed board face; it stays unlocated and unmeasured
  // even when accessoryClearance is entered on a board near a wall or centered in the enclosure.
  for (const x of [1.0, 6.0]) {
    const gen5wMeasured = measuredBoard('brook-gen5w-full', {
      id: 'gen5w-bat',
      label: 'Gen-5W Battery',
      x,
      y: 7,
      z: 0.9,
      accessoryClearance: 1.2,
    });
    assert.equal(boardLimits(gen5wMeasured).has('pcb-gen5w-bat-accessory'), false);
    const accVol = required(
      boardVolumes(gen5wMeasured).find((v) => v.id === 'pcb-gen5w-bat-accessory'),
    );
    assert.equal(accVol.state, 'unknown');
    assert.match(accVol.label, /Battery & antenna \(location unverified\)/);

    const gen5wReview = analyzeBoardPlacement(gen5wMeasured, enc);
    assert.equal(gen5wReview.status, 'unmeasured');
    assert.equal(gen5wReview.envelopes.accessoryEnvelope?.status, 'unmeasured');
    assert.equal(gen5wReview.envelopes.accessoryEnvelope?.direction, null);
    assert.equal(gen5wReview.envelopes.accessoryEnvelope?.boundsIn, null);
    assert.equal(gen5wReview.envelopes.accessoryEnvelope?.boundsMm, null);
    assert.equal(gen5wReview.envelopes.accessoryEnvelope?.lengthIn, 1.2);
    close(gen5wReview.envelopes.accessoryEnvelope?.lengthMm, inchesToMm(1.2));
    assert.equal(
      gen5wReview.conflicts.some((c) => c.volumeId === 'pcb-gen5w-bat-accessory'),
      false,
    );
    assert.ok(
      gen5wReview.uncheckedDimensions.some(
        (u) => u.includes('mounting location') && u.includes('physical enclosure'),
      ),
    );
  }
});

void test('affected installation IDs match across 3D solids, Assembly/Service, analyzeBoardPlacement, printable HTML, sheet-plan, and controller-hardware guard', async () => {
  const enc = await testEnclosure('hinged-top');
  const board = measuredBoard('brook-gen5-full', {
    id: 'shared-p1',
    label: 'P1 <Brook> & "Stick"',
    x: 6,
    y: 7,
    z: 0.9,
    plug: inch(22),
    bend: inch(18),
    lift: inch(16),
  });
  const blocker = obstacleBox('retainer-1', 'USB Blocker', 10.1, 7.5, 1.0, 0.3, 0.3, 0.5);
  const installation = buildInstallation(enc, [board], [blocker]);
  const service: Omit<ServicePlan, 'installation'> = {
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
      pivotZ: 3.5,
      openDegrees: 90,
      stopDegrees: 100,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'disconnected' },
  };
  const measuredDoc = await validateMeasuredEnclosure({
    ...enc,
    measurements: { ...enc.measurements, installation, service },
  });
  const baseDoc = { ...measuredDoc, schemaVersion: 1 as const };
  const geometry = deriveEnclosureGeometry(baseDoc);
  const assembly = measuredAssembly(baseDoc, geometry, measuredDoc.measurements);
  const solids = assemblySolids(measuredDoc.source.design, assembly);
  const installedReport = analyzeInstalledGeometry(baseDoc, installation);
  const serviceReport = analyzeServiceAccess(baseDoc, { ...service, installation });
  const placementReview = analyzeBoardPlacement(board, measuredDoc);

  const affectedId = 'pcb-shared-p1-rightplug';
  assert.ok(solids.solids.some((s) => s.id === affectedId));
  assert.ok(
    installedReport.pairs.some(
      (p) => p.status === 'conflict' && (p.firstId === affectedId || p.secondId === affectedId),
    ),
  );
  assert.ok(serviceReport.plan.installation.volumes.some((v) => v.id === affectedId));
  assert.ok(placementReview.affectedVolumeIds.includes(affectedId));

  const reviewHtml = boardPlacementHtmlSection([placementReview], 'mm');
  assert.ok(reviewHtml.includes(board.id));
  assert.ok(reviewHtml.includes(affectedId));
  assert.ok(reviewHtml.includes('retainer-1'));
  assert.match(reviewHtml, /P1 &lt;Brook&gt; &amp; &quot;Stick&quot;/);
  assert.doesNotMatch(reviewHtml, /<Brook>/);

  // Sheet plan labels Brook boards under "Controller boards" (not "RP2040 boards"),
  // prints exact unverified / breakout notes for Brook Mini, and preserves exact board IDs.
  const miniBoard = measuredBoard('brook-gen5-mini', {
    id: 'cab-mini-1',
    label: 'Mini P2',
    plug: null,
    bend: null,
  });
  const cab: Cabinet = {
    ...(await newCabinet(true)),
    schemaVersion: 4,
    equipment: { ...emptyEquipment(), boards: [board, miniBoard] },
  };
  const sheetHtml = await cabinetPlan(cab, 'mm');
  assert.match(sheetHtml, /Controller boards · shell coordinates/);
  assert.doesNotMatch(sheetHtml, /RP2040 boards · shell coordinates/);
  assert.ok(sheetHtml.includes('shared-p1'));
  assert.ok(sheetHtml.includes('cab-mini-1'));
  assert.match(sheetHtml, /Unverified — measure physical PCB/);
  assert.match(sheetHtml, /Solder pads \/ external breakout required/);

  // Controller hardware matchBoard emits an explicit USB breakout review hold for Mini boards
  // rather than a broken empty socket list string.
  const hw = await hardwareFixture('brook-gen5-mini');
  const pos = required(hardwarePositions(hw)[0]);
  const matched = matchBoard(pos, required(pos.boards[0]), required(hw.wiring));
  assert.equal(matched.candidate, undefined);
  assert.ok(
    matched.stops.some((s) => s.includes('no on-board USB socket') && s.includes('breakout')),
  );
  assert.ok(!matched.stops.some((s) => s.includes('matching plug for .')));
});

void test('DXF and machining modules never import pcb-profile or encoder-placement and never leak Brook board holes into DXF output', async () => {
  const editorDir = resolve(process.cwd(), 'editor');
  const files = (await readdir(editorDir)).filter(
    (name) => (name.startsWith('dxf-') || name.startsWith('machining-')) && name.endsWith('.mts'),
  );
  assert.ok(files.length >= 10);
  for (const name of files) {
    const src = await readFile(resolve(editorDir, name), 'utf8');
    assert.doesNotMatch(
      src,
      /pcb-profile|encoder-placement/,
      `${name} must stay isolated from PCB placement`,
    );
  }

  // Export DXF for a design that also has a Brook Gen-5 placement with 4 corner reference holes
  // inside its MeasuredEnclosure: verify zero board hole operations leak into DXF files or schedule.
  const enc = await testEnclosure();
  const brookBoard = measuredBoard('brook-gen5-full', { id: 'dxf-iso-1', x: 3, y: 2 });
  const installation = buildInstallation(enc, [brookBoard]);
  const withBoard = await validateMeasuredEnclosure({
    ...enc,
    measurements: { ...enc.measurements, installation },
  });
  const dxf = buildDxfPackage(withBoard.source.design, 'mm');
  const allOps = dxf.schedule.files.flatMap((f) => f.operations);
  assert.equal(
    allOps.some((op) => op.label.toLowerCase().includes('brook') || op.label.includes('dxf-iso-1')),
    false,
  );
  // Only the two panel controls + outline exist; none of the 4 Brook PCB holes appear as circles.
  const circles = allOps.filter((op) => op.geometry.kind === 'CIRCLE');
  assert.equal(circles.length, 2);
  for (const hole of mountingCentersWithUnits(brookBoard).centers) {
    const leaked = circles.some(
      (op) =>
        op.geometry.kind === 'CIRCLE' &&
        Math.abs(op.geometry.center[0] - hole.xMm) < 0.05 &&
        Math.abs(op.geometry.center[1] - (withBoard.source.design.panel.depth * 25.4 - hole.yMm)) <
          0.05,
    );
    assert.equal(leaked, false);
  }
});

void test('Fight -> Twin-stick -> Fight module swap preserves per-player Brook and Pico board placements independently', async () => {
  const baseCabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const mount = required(baseCabinet.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  let dock = await ensureConfigurations(mount.source, 'Fighting', 'fight');

  // Place a Brook Gen-5 Full-Size in P1 and a Pico H in P2 inside the Fighting configuration.
  const p1Board = measuredBoard('brook-gen5-full', {
    id: 'p1-brook-gen5',
    label: 'P1 Gen-5',
    turn: '90',
    x: 4,
    y: 2,
    z: 0.75,
    headerRise: inch(8),
    plug: inch(20),
    bend: inch(15),
    lift: inch(12),
  });
  const p2Board = measuredBoard('pico-h', {
    id: 'p2-pico-h',
    label: 'P2 Pico H',
    turn: '270',
    x: 5,
    y: 3,
    z: 0.75,
    rear: inch(1.5),
    drop: inch(8),
    postHeight: inch(9),
    plug: inch(18),
    bend: inch(14),
    lift: inch(12),
  });
  const fightBoards = [p1Board, p2Board] as const;
  const fightSlots = dock.slots;
  assert.equal(fightSlots.length, 2);

  for (const [i, board] of fightBoards.entries()) {
    const slot = required(fightSlots[i]);
    const enc = sourceOf(dock, slot);
    const inst = buildInstallation(enc, [board]);
    const updated = await validateMeasuredEnclosure({
      ...enc,
      measurements: { ...enc.measurements, installation: inst },
    });
    dock = await bindSlot(dock, await pinEnclosure(updated), slot.id);
  }

  // Add a Twin-stick configuration on the same dock and install a Brook Gen-5X Mini inside Twin P1.
  const added = await addDockConfiguration(dock, { kind: 'twin-stick', label: 'Twin sticks' });
  dock = added.dock;
  const twinConfigId = added.configuration.id;
  const fightConfigId = required(dock.activeConfigurationId);

  const fightProject: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: {
      ...baseCabinet,
      mount: { ...mount, source: dock },
    },
  };

  // Swap Fight -> Twin-stick
  const toTwin = await switchProjectConfiguration(fightProject, twinConfigId);
  assert.equal(toTwin.ok, true);
  assert.equal(toTwin.project.cabinet?.mount?.source.kind, 'arcade-builders-dock');

  // Install an independent Brook Gen-5X Mini on Twin-stick slot 1 while Twin-stick is active.
  let twinDock = toTwin.project.cabinet.mount.source;
  const twinSlot0 = required(twinDock.slots[0]);
  const twinEnc0 = sourceOf(twinDock, twinSlot0);
  const twinMini = measuredBoard('brook-gen5x-mini', {
    id: 'twin-p1-mini',
    label: 'Twin P1 Mini',
    plug: null,
    bend: null,
    breakoutRise: inch(12),
  });
  const updatedTwinEnc = await validateMeasuredEnclosure({
    ...twinEnc0,
    measurements: {
      ...twinEnc0.measurements,
      installation: buildInstallation(twinEnc0, [twinMini]),
    },
  });
  twinDock = await bindSlot(twinDock, await pinEnclosure(updatedTwinEnc), twinSlot0.id);
  const twinProject: ArtProject = {
    ...toTwin.project,
    cabinet: {
      ...toTwin.project.cabinet,
      mount: { ...toTwin.project.cabinet.mount, source: twinDock },
    },
  };

  // Swap Twin-stick -> Fight and verify P1 (Brook Gen-5) and P2 (Pico H) survive identically!
  const backToFight = await switchProjectConfiguration(twinProject, fightConfigId);
  assert.equal(backToFight.ok, true);
  const swapCheck = checkSwapBoardPlacements(fightProject, backToFight.project);
  assert.equal(swapCheck.preserved, true, swapCheck.mismatches.join('; '));
  assert.deepEqual(swapCheck.mismatches, []);
  assert.equal(swapCheck.afterSlots.length, 2);
  assert.deepEqual(swapCheck.afterSlots[0]?.boards, [p1Board]);
  assert.deepEqual(swapCheck.afterSlots[1]?.boards, [p2Board]);

  // Verify checkSwapBoardPlacements catches an altered board placement cleanly.
  const mismatchCheck = checkSwapBoardPlacements(fightProject, twinProject);
  assert.equal(mismatchCheck.preserved, false);
  assert.ok(mismatchCheck.mismatches.length > 0);
});

void test('boardScheduleRows marks Brook USB-B centerlines unverified and omits fabricated coordinates on layout-less models', () => {
  const fmt = (value: number | null) => (value === null ? '—' : String(inchesToMm(value)) + ' mm');
  const boards: BoardPlacement[] = [
    measuredBoard('brook-gen5-full', { id: 'sch-gen5', x: 0, y: 0, z: 0, turn: '0' }),
    measuredBoard('brook-gen5x-full', { id: 'sch-gen5x', x: 0, y: 0, z: 0, turn: '0' }),
    measuredBoard('brook-gen5w-full', { id: 'sch-gen5w', x: 0, y: 0, z: 0, turn: '0' }),
    measuredBoard('brook-gen5w-full', { id: 'sch-gen5w-90', x: 0, y: 0, z: 0, turn: '90' }),
    measuredBoard('brook-gen5-mini', {
      id: 'sch-mini',
      x: 0,
      y: 0,
      z: 0,
      plug: null,
      bend: null,
    }),
    measuredBoard('advanced-53-b', { id: 'sch-osc', x: 0, y: 0, z: 0, turn: '0' }),
  ];
  const rows = boardScheduleRows(boards, fmt);
  const socketCell = (index: number) => required(required(rows.coordinates[index])[3]);

  assert.equal(
    socketCell(0),
    'USB-B right (96.01 mm, 22.505 mm) (approx. centerline — unverified)',
  );
  assert.equal(socketCell(1), 'USB-B right (centerline unverified — measure physical PCB)');
  assert.equal(socketCell(2), 'USB-B right (centerline unverified — measure physical PCB)');
  assert.equal(socketCell(3), 'USB-B front (centerline unverified — measure physical PCB)');
  assert.equal(socketCell(4), 'Solder pads / external breakout required');
  assert.match(socketCell(5), /^USB-B right \(96\.3 mm, 22\.956 mm\)$/);
});

void test('incomplete sourceService.bindings forces coverRemovalSweep unmeasured and logs an explicit unchecked dimension', async () => {
  const enc = await testEnclosure('hinged-top');
  const baseBoard = measuredBoard('brook-gen5-full', {
    id: 'svc-bind',
    label: 'Gen-5 Bindings',
    x: 6,
    y: 7,
    z: 0.9,
    plug: inch(20),
    bend: inch(15),
    lift: inch(14),
  });
  const baseInst = buildInstallation(enc, [baseBoard]);
  const makeService = (inst: InstalledPlan): Omit<ServicePlan, 'installation'> => ({
    closedSupportIds: [],
    bindings: inst.volumes.map((v) => ({
      id: v.id,
      role:
        v.role === 'service' ? 'service' : v.purpose === 'occupied' ? 'fixed' : 'fixed-clearance',
    })),
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 1,
      pivotZ: 3.5,
      openDegrees: 90,
      stopDegrees: 100,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'disconnected' },
  });
  const baseService = makeService(baseInst);
  const completeReview = analyzeBoardPlacement(baseBoard, enc, {
    installation: baseInst,
    service: baseService,
  });
  assert.equal(completeReview.envelopes.coverRemovalSweep.status, 'clear');
  assert.equal(completeReview.status, 'clear');

  // Adding headerRise introduces pcb-svc-bind-header, which is absent from baseService.bindings.
  const withHeader: BoardPlacement = { ...baseBoard, headerRise: inch(8) };
  const incompleteReview = analyzeBoardPlacement(withHeader, enc, {
    installation: baseInst,
    service: baseService,
  });
  const expectedNotice =
    'Service-motion bindings incomplete for board volumes (refresh bindings before clearing lid/removal travel)';
  assert.equal(incompleteReview.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(incompleteReview.status, 'unmeasured');
  assert.ok(incompleteReview.uncheckedDimensions.includes(expectedNotice));

  // Stale extra bindings after removing headerRise must also stay unmeasured without throwing.
  const headerInst = buildInstallation(enc, [withHeader]);
  const staleReview = analyzeBoardPlacement(baseBoard, enc, {
    installation: headerInst,
    service: makeService(headerInst),
  });
  assert.equal(staleReview.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(staleReview.status, 'unmeasured');
  assert.ok(staleReview.uncheckedDimensions.includes(expectedNotice));
});

void test('boardLimits emits 6-face header and breakout bounds and projects partial solids in equipment geometry', () => {
  const partialMini: BoardPlacement = {
    ...boardDraft('brook-gen5-mini'),
    id: 'partial-mini',
    label: 'Partial Mini',
    profile: 'brook-gen5-mini',
    turn: '0',
    x: 2,
    y: 3,
    z: 1,
    headerRise: inch(10),
    breakoutRise: inch(20),
  };
  const limits = boardLimits(partialMini);
  const body = required(limits.get('pcb-partial-mini-body'));
  const header = required(limits.get('pcb-partial-mini-header'));
  const breakout = required(limits.get('pcb-partial-mini-breakout'));

  assert.equal(header.left, body.left);
  assert.equal(header.right, body.right);
  assert.equal(header.rear, body.rear);
  assert.equal(header.front, body.front);
  close(header.bottom, required(body.top));
  close(header.top, required(body.top) + inch(10));

  assert.equal(breakout.left, body.left);
  assert.equal(breakout.right, body.right);
  assert.equal(breakout.rear, body.rear);
  assert.equal(breakout.front, body.front);
  close(breakout.bottom, required(body.top) + inch(10));
  close(breakout.top, required(body.top) + inch(30));

  const equip = equipmentGeometry({ ...emptyEquipment(), boards: [partialMini] });
  assert.ok(
    equip.parts.some(
      (part) => part.label === 'Partial Mini · Header & plug height · minimum' && part.minimum,
    ),
  );
  assert.ok(
    equip.parts.some(
      (part) => part.label === 'Partial Mini · Breakout & cable · minimum' && part.minimum,
    ),
  );
});

void test('readBoards rejects non-null plug or bend on portless Brook Mini boards while allowing full-size USB-B', () => {
  for (const miniId of ['brook-gen5-mini', 'brook-gen5x-mini'] as const) {
    const validMini = measuredBoard(miniId, {
      id: 'valid-' + miniId,
      plug: null,
      bend: null,
    });
    assert.deepEqual(readBoards([validMini]), [validMini]);
    assert.throws(() => readBoards([{ ...validMini, plug: inch(15) }]));
    assert.throws(() => readBoards([{ ...validMini, bend: inch(15) }]));
    assert.throws(() => readBoards([{ ...validMini, plug: inch(15), bend: inch(15) }]));
  }
  for (const fullId of ['brook-gen5-full', 'brook-gen5x-full', 'brook-gen5w-full'] as const) {
    const validFull = measuredBoard(fullId, {
      id: 'valid-' + fullId,
      plug: inch(18),
      bend: inch(14),
    });
    assert.deepEqual(readBoards([validFull]), [validFull]);
    assert.throws(() => readBoards([{ ...validFull, passPlug: inch(10) }]));
    assert.throws(() => readBoards([{ ...validFull, passBend: inch(10) }]));
  }
});

void test('costRevision stays identical for legacy boards and changes when optional Brook clearances change', async () => {
  const baseCabinet = await newCabinet(true);
  const projectWith = (board: BoardPlacement): ArtProject => ({
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: {
      ...baseCabinet,
      schemaVersion: 4,
      equipment: { ...emptyEquipment(), boards: [board] },
    },
  });
  const legacyBoard = measuredBoard('advanced-53-b', { id: 'cost-legacy' });
  const revLegacy = costRevision(projectWith(legacyBoard));
  const revExplicitNulls = costRevision(
    projectWith({
      ...legacyBoard,
      headerRise: null,
      breakoutRise: null,
      accessoryClearance: null,
    }),
  );
  assert.equal(revExplicitNulls, revLegacy);

  const revHeaderA = costRevision(projectWith({ ...legacyBoard, headerRise: inch(8) }));
  const revHeaderB = costRevision(projectWith({ ...legacyBoard, headerRise: inch(12) }));
  const revBreakout = costRevision(projectWith({ ...legacyBoard, breakoutRise: inch(8) }));
  const revAccessory = costRevision(projectWith({ ...legacyBoard, accessoryClearance: inch(8) }));

  const distinct = new Set([revLegacy, revHeaderA, revHeaderB, revBreakout, revAccessory]);
  assert.equal(distinct.size, 5);
});

void test('boardChecks skips standoff prompts when mounting holes are unverified and keeps them when holes exist', async () => {
  const enc = await testEnclosure();
  const baseDoc = { ...enc, schemaVersion: 1 as const };
  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const prevDoc = globalRecord['document'];
  const collectChecks = (board: BoardPlacement): string[] => {
    const items: string[] = [];
    const list = {
      append(node: { textContent: string }) {
        items.push(node.textContent);
      },
    };
    const report = analyzeInstalledGeometry(baseDoc, buildInstallation(enc, [board]));
    boardChecks(list as unknown as HTMLElement, report, board);
    return items;
  };
  globalRecord['document'] = {
    createElement: () => ({ textContent: '' }),
  };
  try {
    for (const holelessId of [
      'brook-gen5-mini',
      'brook-gen5x-mini',
      'brook-gen5x-full',
      'brook-gen5w-full',
    ] as const) {
      const board: BoardPlacement = {
        ...boardDraft(holelessId),
        id: 'chk-' + holelessId,
        label: 'Holeless',
        profile: holelessId,
        turn: '0',
        x: 6,
        y: 7,
        z: 0.9,
      };
      const lines = collectChecks(board);
      assert.equal(
        lines.some(
          (line) => line.includes('standoff diameter') || line.includes('standoff height'),
        ),
        false,
        `Expected no standoff prompt for ${holelessId}: ${lines.join(' | ')}`,
      );
    }

    for (const holedId of ['brook-gen5-full', 'pico-r3'] as const) {
      const board: BoardPlacement = {
        ...boardDraft(holedId),
        id: 'chk-' + holedId,
        label: 'Holed',
        profile: holedId,
        turn: '0',
        x: 6,
        y: 7,
        z: 0.9,
      };
      const lines = collectChecks(board);
      assert.ok(
        lines.some(
          (line) => line.includes('standoff diameter') && line.includes('standoff height'),
        ),
        `Expected standoff prompt for ${holedId}: ${lines.join(' | ')}`,
      );
    }
  } finally {
    if (prevDoc === undefined) delete globalRecord['document'];
    else globalRecord['document'] = prevDoc;
  }
});

void test('matchBoard blocks mismatched Brook variants and cross-family Brook/Pico/OSC pairs before candidate creation or Budget reconciliation', async () => {
  async function brookHardwareProject(
    physicalProfile: BoardProfile,
    electricalVariant: 'brook-gen5-full' | 'brook-gen5w-full' | 'brook-gen5x-full',
    toEnd: 'bPlug' | 'microPlug' = 'bPlug',
  ) {
    const hw = await hardwareFixture(physicalProfile);
    const wiring = required(hw.wiring);
    const pos0 = required(hardwarePositions(hw)[0]);
    const oldEnc = required(pos0.encoder);
    const catalogEnc = createCatalogEncoder(electricalVariant, { id: oldEnc.id });
    const verifiedEnc = {
      ...catalogEnc,
      terminals: catalogEnc.terminals.map((t) =>
        t.status === 'unknown' ? { ...t, status: 'available' as const } : t,
      ),
    };
    // Exercise the identity check with a complete test harness even on a Gen-5W.
    // Its unverified contacts no longer inherit the Gen-5 ground positions.
    if (!verifiedEnc.terminals.some((t) => t.kind === 'ground')) {
      verifiedEnc.terminals.push({
        id: 'fixture-ground',
        gpio: '',
        label: 'Test return',
        kind: 'ground',
        status: 'available',
      });
    }
    const signalPins = verifiedEnc.terminals.filter(
      (t) => t.kind === 'signal' && t.status === 'available',
    );
    const groundPin = required(
      verifiedEnc.terminals.find((t) => t.kind === 'ground' && t.status === 'available'),
    );
    wiring.boards = wiring.boards.map((b) => (b.id === oldEnc.id ? verifiedEnc : b));
    const targetKinds = new Map(pos0.panel.targets.map((t) => [t.id, t.kind]));
    let sigIdx = 0;
    for (const link of wiring.links) {
      if (link.board !== oldEnc.id) continue;
      const kind = targetKinds.get(link.target);
      if (kind === 'signal') link.pin = required(signalPins[sigIdx++]).id;
      else if (kind === 'ground' && !link.via) link.pin = groundPin.id;
    }
    const elec = required(hw.cabinet?.electronics);
    for (const lead of elec.leads) {
      if (lead.kind !== 'usb' || !lead.usb) continue;
      const targetDev = elec.devices.find((d) => d.id === lead.to);
      if (targetDev?.kind === 'encoder') lead.usb.toEnd = toEnd;
    }
    return hw;
  }

  // 1. Brook Gen-5W electrical encoder vs Brook Gen-5 physical PCB (both USB-B): must be blocked!
  const gen5wOnGen5 = await brookHardwareProject('brook-gen5-full', 'brook-gen5w-full', 'bPlug');
  const mismatchPos = required(hardwarePositions(gen5wOnGen5)[0]);
  const mismatchBoard = required(mismatchPos.boards[0]);
  const mismatchWiring = required(gen5wOnGen5.wiring);
  assert.deepEqual(mismatchPos.stops, []);
  const mismatchResult = matchBoard(mismatchPos, mismatchBoard, mismatchWiring);
  assert.equal(mismatchResult.candidate, undefined);
  assert.equal(mismatchResult.confirmed, false);
  assert.ok(
    mismatchResult.stops.some(
      (s) =>
        s.includes('Board identity mismatch') &&
        s.includes('brook-gen5w-full') &&
        s.includes('brook-gen5-full'),
    ),
  );
  assert.throws(() => mountEncoder(gen5wOnGen5, mismatchPos.panel.id, mismatchBoard.id));
  assert.ok(
    costItems(gen5wOnGen5, 'combined').some(
      (row) => row.id === 'wiring:board:' + required(mismatchPos.encoder).id,
    ),
  );

  // 2. Brook Gen-5X electrical encoder vs Brook Gen-5 physical PCB: blocked!
  const gen5xOnGen5 = await brookHardwareProject('brook-gen5-full', 'brook-gen5x-full', 'bPlug');
  const xPos = required(hardwarePositions(gen5xOnGen5)[0]);
  const xMatch = matchBoard(xPos, required(xPos.boards[0]), required(gen5xOnGen5.wiring));
  assert.equal(xMatch.candidate, undefined);
  assert.ok(
    xMatch.stops.some(
      (s) =>
        s.includes('Board identity mismatch') &&
        s.includes('brook-gen5x-full') &&
        s.includes('brook-gen5-full'),
    ),
  );

  // 3. Brook electrical encoder vs non-Brook OSC USB-B PCB (advanced-53-b) and Pico PCB (pico-r3): blocked!
  const brookOnOsc = await brookHardwareProject('advanced-53-b', 'brook-gen5-full', 'bPlug');
  const oscPos = required(hardwarePositions(brookOnOsc)[0]);
  const oscMatch = matchBoard(oscPos, required(oscPos.boards[0]), required(brookOnOsc.wiring));
  assert.equal(oscMatch.candidate, undefined);
  assert.ok(
    oscMatch.stops.some(
      (s) =>
        s.includes('Board identity mismatch') &&
        s.includes('brook-gen5-full') &&
        s.includes('advanced-53-b'),
    ),
  );

  const brookOnPico = await brookHardwareProject('pico-r3', 'brook-gen5-full', 'microPlug');
  const picoPcbPos = required(hardwarePositions(brookOnPico)[0]);
  const picoPcbMatch = matchBoard(
    picoPcbPos,
    required(picoPcbPos.boards[0]),
    required(brookOnPico.wiring),
  );
  assert.equal(picoPcbMatch.candidate, undefined);
  assert.ok(
    picoPcbMatch.stops.some(
      (s) =>
        s.includes('Board identity mismatch') &&
        s.includes('brook-gen5-full') &&
        s.includes('pico-r3'),
    ),
  );

  // 4. Pico electrical encoder (default GP2040-CE and custom Pico-named) vs Brook PCB: blocked!
  const picoOnBrook = await hardwareFixture('brook-gen5-full');
  const picoPos = required(hardwarePositions(picoOnBrook)[0]);
  required(picoPos.path.at(-1)?.usb).toEnd = 'bPlug';
  const picoMatch = matchBoard(
    required(hardwarePositions(picoOnBrook)[0]),
    required(picoPos.boards[0]),
    required(picoOnBrook.wiring),
  );
  assert.equal(picoMatch.candidate, undefined);
  assert.ok(picoMatch.stops.some((s) => s.includes('Pico map')));

  const customPicoEnc = required(
    picoOnBrook.wiring?.boards.find((b) => b.id === picoPos.encoder?.id),
  );
  customPicoEnc.source = 'RP-008307-DS-3 custom notes';
  customPicoEnc.firmware = 'Custom RP2040 firmware';
  customPicoEnc.revision = 'Custom Pico rev';
  const customPicoPos = required(hardwarePositions(picoOnBrook)[0]);
  const customPicoMatch = matchBoard(
    customPicoPos,
    required(customPicoPos.boards[0]),
    required(picoOnBrook.wiring),
  );
  assert.equal(customPicoMatch.candidate, undefined);
  assert.ok(
    customPicoMatch.stops.some(
      (s) =>
        s.includes('Board identity mismatch') &&
        s.includes('Raspberry Pi Pico') &&
        s.includes('brook-gen5-full'),
    ),
  );

  // 5. Exact matching Brook Gen-5 electrical encoder + Brook Gen-5 PCB with USB-B: confirmed & reconciled!
  const exactGen5 = await brookHardwareProject('brook-gen5-full', 'brook-gen5-full', 'bPlug');
  const exactPos = required(hardwarePositions(exactGen5)[0]);
  const exactBoard = required(exactPos.boards[0]);
  const exactMatch = matchBoard(exactPos, exactBoard, required(exactGen5.wiring));
  assert.deepEqual(exactMatch.stops, []);
  assert.ok(exactMatch.candidate);
  exactGen5.wiring = mountEncoder(exactGen5, exactPos.panel.id, exactBoard.id);
  const reconciledPos = required(hardwarePositions(exactGen5)[0]);
  assert.equal(
    matchBoard(reconciledPos, required(reconciledPos.boards[0]), exactGen5.wiring).confirmed,
    true,
  );
  assert.equal(
    costItems(exactGen5, 'combined').some(
      (row) => row.id === 'wiring:board:' + required(exactPos.encoder).id,
    ),
    false,
  );
});

void test('explicit allowance: null stays unmeasured without an existing installation and propagates into envelopes and uncheckedDimensions', async () => {
  const enc = await testEnclosure('hinged-top');
  const board = measuredBoard('brook-gen5-full', {
    id: 'allow-null',
    label: 'Allowance Check',
    x: 6,
    y: 7,
    z: 0.9,
    headerRise: inch(8),
    plug: inch(20),
    bend: inch(15),
    lift: inch(14),
  });

  // Omitted override defaults to 0 and clears.
  const omittedReview = analyzeBoardPlacement(board, enc);
  assert.equal(omittedReview.status, 'clear');

  // Explicit allowance: null stays null (unmeasured) and prevents clearing any envelope.
  const nullReview = analyzeBoardPlacement(board, enc, { allowance: null });
  assert.equal(nullReview.status, 'unmeasured');
  assert.deepEqual(nullReview.conflicts, []);
  assert.equal(nullReview.envelopes.boardFootprint.status, 'unmeasured');
  assert.equal(nullReview.envelopes.pluggedVolume.status, 'unmeasured');
  assert.equal(nullReview.envelopes.insertionPath[0]?.status, 'unmeasured');
  assert.equal(nullReview.envelopes.cableBendEnvelope[0]?.status, 'unmeasured');
  assert.equal(nullReview.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.ok(nullReview.uncheckedDimensions.some((u) => u.includes('allowance is unmeasured')));
});

void test('pluggedVolume status includes constituent USB plug volumes for both unmeasured bounds and conflicts', async () => {
  const enc = await testEnclosure('hinged-top');

  // Unmeasured USB plug (plug: null) keeps pluggedVolume unmeasured (never clear).
  const unmeasuredPlug = measuredBoard('brook-gen5-full', {
    id: 'plug-missing',
    label: 'Missing USB Plug',
    x: 6,
    y: 7,
    z: 0.9,
    headerRise: inch(8),
    plug: null,
    bend: null,
    lift: inch(14),
  });
  const missingReview = analyzeBoardPlacement(unmeasuredPlug, enc);
  assert.equal(missingReview.envelopes.boardFootprint.status, 'clear');
  assert.equal(missingReview.envelopes.insertionPath[0]?.status, 'unmeasured');
  assert.equal(missingReview.envelopes.pluggedVolume.status, 'unmeasured');
  assert.equal(missingReview.envelopes.pluggedVolume.boundsIn, null);
  assert.equal(missingReview.status, 'unmeasured');

  // Interior-wall USB plug conflict with clear body propagates into pluggedVolume.status === 'obstructed'.
  const wallPlug = measuredBoard('brook-gen5-full', {
    id: 'plug-wall',
    label: 'Right Wall Plug',
    x: 13.4,
    y: 7,
    z: 0.9,
    headerRise: inch(8),
    plug: inch(15),
    bend: inch(10),
    lift: inch(14),
  });
  const wallReview = analyzeBoardPlacement(wallPlug, enc);
  assert.equal(wallReview.envelopes.boardFootprint.status, 'clear');
  assert.equal(wallReview.envelopes.insertionPath[0]?.status, 'obstructed');
  assert.equal(wallReview.envelopes.pluggedVolume.status, 'obstructed');
  assert.equal(wallReview.status, 'obstructed');
});

void test('unknown service travel, cable slack/bend, and service zone checks keep coverRemovalSweep unmeasured', async () => {
  const enc = await testEnclosure('hinged-top');
  const board = measuredBoard('brook-gen5-full', {
    id: 'svc-unk',
    label: 'Service Unknowns',
    x: 6,
    y: 7,
    z: 0.9,
    plug: inch(20),
    bend: inch(15),
    lift: inch(14),
  });
  const inst = buildInstallation(enc, [board]);
  const fullBindings = inst.volumes.map((v) => ({
    id: v.id,
    role:
      v.role === 'service'
        ? ('service' as const)
        : v.purpose === 'occupied'
          ? ('fixed' as const)
          : ('fixed-clearance' as const),
  }));
  const hingeMotion = {
    kind: 'hinge' as const,
    style: 'continuous' as const,
    axis: 'x' as const,
    pivotY: 1,
    pivotZ: 3.5,
    openDegrees: 90,
    stopDegrees: 100,
  };
  const clearService: Omit<ServicePlan, 'installation'> = {
    closedSupportIds: [],
    bindings: fullBindings,
    motion: hingeMotion,
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'disconnected' },
  };
  assert.equal(
    analyzeBoardPlacement(board, enc, { installation: inst, service: clearService }).envelopes
      .coverRemovalSweep.status,
    'clear',
  );

  // Unknown motion (null) and unknown hinge stop angle (stopDegrees: null)
  const noMotion = analyzeBoardPlacement(board, enc, {
    installation: inst,
    service: { ...clearService, motion: null },
  });
  assert.equal(noMotion.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(noMotion.status, 'unmeasured');
  assert.ok(noMotion.uncheckedDimensions.some((u) => u.includes('motion travel')));

  const noStop = analyzeBoardPlacement(board, enc, {
    installation: inst,
    service: { ...clearService, motion: { ...hingeMotion, stopDegrees: null } },
  });
  assert.equal(noStop.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(noStop.status, 'unmeasured');

  // Unknown cable state and connected cable with unmeasured slack/bend
  const unknownCable = analyzeBoardPlacement(board, enc, {
    installation: inst,
    service: { ...clearService, cable: { state: 'unknown' } },
  });
  assert.equal(unknownCable.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(unknownCable.status, 'unmeasured');
  assert.ok(unknownCable.uncheckedDimensions.some((u) => u.includes('harness slack')));

  const partialCable = analyzeBoardPlacement(board, enc, {
    installation: inst,
    service: {
      ...clearService,
      cable: {
        state: 'connected',
        availableSlack: null,
        requiredSlack: 2.0,
        minimumBend: 0.75,
        routedBend: 1.0,
        strainRelief: 'yes',
      },
    },
  });
  assert.equal(partialCable.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(partialCable.status, 'unmeasured');

  // Service check unknown when no lift volume is bound with role 'service'
  const noServiceRole = analyzeBoardPlacement(board, enc, {
    installation: inst,
    service: {
      ...clearService,
      bindings: fullBindings.map((b) =>
        b.role === 'service' ? { ...b, role: 'fixed-clearance' as const } : b,
      ),
    },
  });
  assert.equal(noServiceRole.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.equal(noServiceRole.status, 'unmeasured');

  // Opening angle exceeding travel stop flags obstruction on coverRemovalSweep
  const overTravel = analyzeBoardPlacement(board, enc, {
    installation: inst,
    service: { ...clearService, motion: { ...hingeMotion, openDegrees: 115, stopDegrees: 100 } },
  });
  assert.equal(overTravel.envelopes.coverRemovalSweep.status, 'obstructed');
  assert.equal(overTravel.status, 'obstructed');
  assert.ok(overTravel.conflicts.some((c) => c.targetId === '@service-travel'));
});

void test('unknown installed containment, adjacent obstructions, and control underside references prevent reporting clear', async () => {
  const enc = await testEnclosure('hinged-top');
  const board = measuredBoard('brook-gen5-full', {
    id: 'inst-unk',
    label: 'Installed Unknowns',
    x: 6,
    y: 7,
    z: 0.9,
    headerRise: inch(8),
    plug: inch(20),
    bend: inch(15),
    lift: inch(14),
  });

  // 1. Existing installation with allowance: null
  const nullAllowanceInst = buildInstallation(enc, [board], [], null);
  const nullAllowanceReview = analyzeBoardPlacement(board, enc, {
    installation: nullAllowanceInst,
  });
  assert.equal(nullAllowanceReview.status, 'unmeasured');
  assert.equal(nullAllowanceReview.envelopes.boardFootprint.status, 'unmeasured');
  assert.equal(nullAllowanceReview.envelopes.pluggedVolume.status, 'unmeasured');
  assert.ok(
    nullAllowanceReview.uncheckedDimensions.some((u) => u.includes('allowance is unmeasured')),
  );

  // 2. Unmeasured adjacent fixed obstruction
  const unknownObstruction: Volume = {
    id: 'mystery-psu',
    label: 'Unmeasured PSU',
    state: 'unknown',
    purpose: 'occupied',
    role: 'fixed-obstruction',
  };
  const adjReview = analyzeBoardPlacement(board, enc, {
    installation: buildInstallation(enc, [board], [unknownObstruction], 0),
  });
  assert.equal(adjReview.status, 'unmeasured');
  assert.equal(adjReview.envelopes.boardFootprint.status, 'unmeasured');
  assert.equal(adjReview.envelopes.pluggedVolume.status, 'unmeasured');
  assert.equal(adjReview.envelopes.insertionPath[0]?.status, 'unmeasured');
  assert.equal(adjReview.envelopes.cableBendEnvelope[0]?.status, 'unmeasured');
  assert.equal(adjReview.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.ok(
    adjReview.uncheckedDimensions.some(
      (u) => u.includes('Unmeasured PSU') && u.includes('mystery-psu'),
    ),
  );

  // 3. Control part missing underside projection (unknown sourceReference)
  const design = defaultDesign();
  const encWithUnknownControl = await current(
    await createEnclosure(
      {
        id: 'ctrl-unk-case',
        label: 'Control Unknown Case',
        mountingMode: 'portable',
        accessStrategy: 'hinged-top',
        datumLabel: 'Rigid floor',
        body: {
          kind: 'rectangular',
          width: 18,
          depth: 12,
          rearTop: 4,
          frontTop: 4,
          wallThickness: 0.5,
          baseThickness: 0.5,
          usableInterior: { x: 0.5, y: 0.5, z: 0.5, width: 17, depth: 11, height: 3.0 },
        },
        pose: { x: 1, y: 1, zRear: 3.5, zFront: 3.5 },
      },
      normalizeDesign({
        ...design,
        version: 11,
        panel: { ...design.panel, width: 16, depth: 10, thickness: 0.5 },
        parts: [
          {
            ...createPart('stick', 'lever', 4, 4, 'Measured lever'),
            underside: { width: 2.2, depth: 3.8, offsetX: 0, offsetY: 0, height: 1.5 },
          },
          createPart('button', 'btn2', 12, 4, 'Unmeasured button'),
        ],
        groups: [],
      }),
    ),
  );
  const ctrlReview = analyzeBoardPlacement(board, encWithUnknownControl);
  assert.equal(ctrlReview.status, 'unmeasured');
  assert.equal(ctrlReview.envelopes.boardFootprint.status, 'unmeasured');
  assert.equal(ctrlReview.envelopes.pluggedVolume.status, 'unmeasured');
  assert.equal(ctrlReview.envelopes.coverRemovalSweep.status, 'unmeasured');
  assert.ok(ctrlReview.uncheckedDimensions.some((u) => u.includes('btn2')));

  // 4. Missing rigid panel pose (pose: null) keeps control underside projections unknown
  const noPoseReview = analyzeBoardPlacement(board, { ...enc, pose: null });
  assert.equal(noPoseReview.status, 'unmeasured');
  assert.equal(noPoseReview.envelopes.boardFootprint.status, 'unmeasured');
  assert.ok(noPoseReview.uncheckedDimensions.some((u) => u.includes('Rigid panel pose')));
});

void test('boardScheduleRows and cabinetPlan include headerRise, breakoutRise, and accessoryClearance and distinguish Mini boards by breakoutRise', async () => {
  const fmt = (value: number | null) => (value === null ? '—' : String(inchesToMm(value)) + ' mm');
  const miniShort = measuredBoard('brook-gen5-mini', {
    id: 'mini-10',
    label: 'Mini Short',
    plug: null,
    bend: null,
    breakoutRise: inch(10),
  });
  const miniTall = measuredBoard('brook-gen5-mini', {
    id: 'mini-20',
    label: 'Mini Tall',
    plug: null,
    bend: null,
    breakoutRise: inch(20),
  });
  const miniUnknown = measuredBoard('brook-gen5-mini', {
    id: 'mini-unk',
    label: 'Mini Unknown',
    plug: null,
    bend: null,
  });
  const gen5Header = measuredBoard('brook-gen5-full', {
    id: 'g5-hdr',
    label: 'Gen-5 Header',
    headerRise: inch(8),
  });
  const gen5wAcc = measuredBoard('brook-gen5w-full', {
    id: 'g5w-acc',
    label: 'Gen-5W Acc',
    accessoryClearance: inch(15),
  });

  const rows = boardScheduleRows([miniShort, miniTall, miniUnknown, gen5Header, gen5wAcc], fmt);
  assert.equal(required(rows.clearances[0])[2], '— / 10 mm / —');
  assert.equal(required(rows.clearances[1])[2], '— / 20 mm / —');
  assert.equal(required(rows.clearances[2])[2], '— / — / —');
  assert.equal(required(rows.clearances[3])[2], '8 mm / — / —');
  assert.equal(required(rows.clearances[4])[2], '— / — / 15 mm');
  assert.notDeepEqual(rows.clearances[0], rows.clearances[1]);

  const cab: Cabinet = {
    ...(await newCabinet(true)),
    schemaVersion: 4,
    equipment: { ...emptyEquipment(), boards: [miniShort, miniTall] },
  };
  const html = await cabinetPlan(cab, 'mm');
  assert.ok(html.includes('Header / breakout / acc.'));
  assert.ok(html.includes('Unknown / 10 mm / Unknown'));
  assert.ok(html.includes('Unknown / 20 mm / Unknown'));
});
