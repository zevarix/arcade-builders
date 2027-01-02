import type { ArtProject } from './art-model.mjs';
import { activeConfiguration } from './dock-config-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { deriveEnclosureGeometry, type Bounds3 } from './enclosure-geometry.mjs';
import {
  analyzeInstalledGeometry,
  comparePair,
  type InstalledPlan,
  type InstalledReport,
  type PairCheck,
} from './enclosure-installed.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { canonicalJson, type EnclosureDocument } from './enclosure-model.mjs';
import {
  analyzeServiceAccess,
  type ServicePlan,
  type ServiceReport,
} from './enclosure-service.mjs';
import {
  assemblyMap,
  boardRoutes,
  boardVolumes,
  isPico,
  mountingCenters,
  profileEvidenceBoundary,
  profiles,
  type BoardPlacement,
  type BoardProfile,
  type ProfileEvidenceBoundary,
} from './pcb-profile.mjs';
import { measurements, outcome, paragraph, section, table, type Unit } from './plan-document.mjs';

const MM_PER_INCH = 25.4;

export type PlacementStatus = 'clear' | 'obstructed' | 'unmeasured';

export interface BoundsMm {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
}

export interface ClearanceEnvelope {
  readonly kind:
    | 'board-footprint'
    | 'plugged-volume'
    | 'insertion-path'
    | 'cable-bend'
    | 'cover-removal'
    | 'accessory';
  readonly volumeId: string;
  readonly label: string;
  readonly status: PlacementStatus;
  readonly boundsIn: Bounds3 | null;
  readonly boundsMm: BoundsMm | null;
  readonly direction?: 'left' | 'right' | 'rear' | 'front' | 'up' | null;
  readonly lengthIn: number | null;
  readonly lengthMm: number | null;
  readonly note: string;
}

export interface ServiceRemovalConflict {
  readonly boardId: string;
  readonly volumeId: string;
  readonly targetId: string;
  readonly category:
    | 'interior-wall'
    | 'plug-insertion'
    | 'cable-bend'
    | 'breakout-height'
    | 'header-height'
    | 'cover-removal'
    | 'lid-or-harness-sweep'
    | 'accessory-clearance'
    | 'standoff-drop'
    | 'adjacent-part';
  readonly axis: 'x' | 'y' | 'z' | null;
  readonly gapIn: number | null;
  readonly gapMm: number | null;
  readonly interval?: readonly [number, number];
  readonly message: string;
}

export interface MountingCenterEntry {
  readonly index: number;
  readonly xIn: number;
  readonly yIn: number;
  readonly xMm: number;
  readonly yMm: number;
}

export interface MountingCentersReport {
  readonly boardId: string;
  readonly profile: BoardProfile;
  readonly turn: BoardPlacement['turn'];
  readonly verified: boolean;
  readonly layoutSource: string | null;
  readonly holeSpacingMm: readonly [number, number] | null;
  readonly holeEdgeOffsetVerified: boolean;
  readonly fastenerSizeInferred: false;
  readonly boreIn: number | null;
  readonly boreMm: number | null;
  readonly centers: readonly MountingCenterEntry[];
  readonly note: string;
}

export interface HarnessClearanceBox {
  readonly id: string;
  readonly label: string;
  readonly bounds: Bounds3;
}

export interface BoardPlacementOptions {
  readonly installation?: InstalledPlan | null;
  readonly service?: Omit<ServicePlan, 'installation'> | ServicePlan | null;
  readonly allowance?: number | null;
  readonly harnessClearanceBoxes?: readonly HarnessClearanceBox[];
}

export interface BoardPlacementReview {
  readonly boardId: string;
  readonly label: string;
  readonly profile: BoardProfile;
  readonly title: string;
  readonly turn: BoardPlacement['turn'];
  readonly status: PlacementStatus;
  readonly qualification: 'not-qualified';
  readonly volumeIds: readonly string[];
  readonly affectedVolumeIds: readonly string[];
  readonly mounting: MountingCentersReport;
  readonly evidence: ProfileEvidenceBoundary;
  readonly envelopes: {
    readonly boardFootprint: ClearanceEnvelope;
    readonly pluggedVolume: ClearanceEnvelope;
    readonly insertionPath: readonly ClearanceEnvelope[];
    readonly cableBendEnvelope: readonly ClearanceEnvelope[];
    readonly coverRemovalSweep: ClearanceEnvelope;
    readonly accessoryEnvelope: ClearanceEnvelope | null;
  };
  readonly conflicts: readonly ServiceRemovalConflict[];
  readonly uncheckedDimensions: readonly string[];
}

export interface SlotBoardSnapshot {
  readonly slotId: string;
  readonly slotLabel: string;
  readonly enclosureId: string;
  readonly boards: readonly BoardPlacement[];
}

export interface SwapBoardPlacementCheck {
  readonly preserved: boolean;
  readonly beforeConfigId: string | null;
  readonly afterConfigId: string | null;
  readonly beforeSlots: readonly SlotBoardSnapshot[];
  readonly afterSlots: readonly SlotBoardSnapshot[];
  readonly mismatches: readonly string[];
}

function roundMm(value: number): number {
  return Number(value.toFixed(4));
}

export function inchesToMm(value: number): number {
  return roundMm(value * MM_PER_INCH);
}

export function boundsToMm(b: Bounds3 | null): BoundsMm | null {
  if (!b) return null;
  return {
    min: { x: inchesToMm(b.min.x), y: inchesToMm(b.min.y), z: inchesToMm(b.min.z) },
    max: { x: inchesToMm(b.max.x), y: inchesToMm(b.max.y), z: inchesToMm(b.max.z) },
  };
}

function unionBounds(list: readonly (Bounds3 | null | undefined)[]): Bounds3 | null {
  const valid = list.filter((item): item is Bounds3 => item != null);
  if (!valid.length) return null;
  return {
    min: {
      x: Math.min(...valid.map((b) => b.min.x)),
      y: Math.min(...valid.map((b) => b.min.y)),
      z: Math.min(...valid.map((b) => b.min.z)),
    },
    max: {
      x: Math.max(...valid.map((b) => b.max.x)),
      y: Math.max(...valid.map((b) => b.max.y)),
      z: Math.max(...valid.map((b) => b.max.z)),
    },
  };
}

export function mountingCentersWithUnits(
  board: Pick<BoardPlacement, 'id' | 'profile' | 'turn' | 'x' | 'y'>,
): MountingCentersReport {
  const boundary = profileEvidenceBoundary(board.profile);
  const spec = profiles[board.profile];
  const centers: MountingCenterEntry[] = mountingCenters(board).map((c, index) => ({
    index,
    xIn: c.x,
    yIn: c.y,
    xMm: inchesToMm(c.x),
    yMm: inchesToMm(c.y),
  }));
  const boreIn = spec.bore;
  const boreMm = boreIn === null ? null : inchesToMm(boreIn);
  const verified = centers.length > 0 && boundary.holeEdgeOffsetVerified;
  let note: string;
  if (!centers.length) {
    note =
      'No verified mounting centers are published for ' +
      spec.title +
      '; measure the physical PCB before fabricating mounts and never inherit gen-5-layout.png.';
  } else if (!boundary.holeEdgeOffsetVerified) {
    const pitch = boundary.holeSpacingMm
      ? boundary.holeSpacingMm[0] + ' × ' + boundary.holeSpacingMm[1] + ' mm'
      : 'reference';
    note =
      'Center-to-center pitch (' +
      pitch +
      ') comes from ' +
      (boundary.layoutSource ?? 'manufacturer drawing') +
      ' with symmetric edge offsets approximated; verify on the physical PCB and never infer drill or screw size from the PCB hole diameter.';
  } else {
    note =
      'Nominal mounting centers from ' +
      (boundary.layoutSource ?? 'source drawing') +
      '. Verify finished hole clearance and standoff hardware on the physical PCB; never infer drill or screw size from the PCB hole diameter.';
  }
  return {
    boardId: board.id,
    profile: board.profile,
    turn: board.turn,
    verified,
    layoutSource: boundary.layoutSource,
    holeSpacingMm: boundary.holeSpacingMm,
    holeEdgeOffsetVerified: boundary.holeEdgeOffsetVerified,
    fastenerSizeInferred: false,
    boreIn,
    boreMm,
    centers,
    note,
  };
}

function toBaseEnclosure(doc: MeasuredEnclosure | EnclosureDocument): EnclosureDocument {
  return {
    kind: 'arcade-builders-enclosure',
    schemaVersion: 1,
    id: doc.id,
    label: doc.label,
    mountingMode: doc.mountingMode,
    accessStrategy: doc.accessStrategy,
    datumLabel: doc.datumLabel,
    body: doc.body,
    pose: doc.pose,
    source: doc.source,
  };
}

function volumeCategory(
  volumeId: string,
  fallback: ServiceRemovalConflict['category'],
): ServiceRemovalConflict['category'] {
  if (volumeId.endsWith('-breakout')) return 'breakout-height';
  if (volumeId.endsWith('-header')) return 'header-height';
  if (volumeId.endsWith('plug')) return 'plug-insertion';
  if (volumeId.endsWith('bend')) return 'cable-bend';
  if (volumeId.endsWith('-lift')) return 'cover-removal';
  if (volumeId.endsWith('-accessory')) return 'accessory-clearance';
  return fallback;
}

function effectivePlanForBoard(
  base: EnclosureDocument,
  board: BoardPlacement,
  sourceInstallation: InstalledPlan | null,
  allowanceOverride: number | null | undefined,
): InstalledPlan {
  const generated = boardVolumes(board);
  if (!sourceInstallation) {
    return {
      enclosureId: base.id,
      sourceSha256: base.source.sha256,
      datumLabel: base.datumLabel,
      allowance: allowanceOverride === undefined ? 0 : allowanceOverride,
      boards: [board],
      volumes: generated,
      supports: [],
    };
  }
  const existingBoards = sourceInstallation.boards ?? [];
  const hasBoard = existingBoards.some((b) => b.id === board.id);
  const ownedIds = new Set(generated.map((v) => v.id));
  const previousOwners = assemblyMap(existingBoards);
  const retainedVolumes = sourceInstallation.volumes.filter(
    (v) => !ownedIds.has(v.id) && previousOwners.get(v.id) !== board.id,
  );
  const boards = hasBoard
    ? existingBoards.map((b) => (b.id === board.id ? board : b))
    : [...existingBoards, board];
  return {
    ...sourceInstallation,
    allowance: allowanceOverride !== undefined ? allowanceOverride : sourceInstallation.allowance,
    boards,
    volumes: [...retainedVolumes, ...generated],
  };
}

export function analyzeBoardPlacement(
  board: BoardPlacement,
  enclosure: MeasuredEnclosure | EnclosureDocument,
  options?: BoardPlacementOptions,
): BoardPlacementReview {
  const base = toBaseEnclosure(enclosure);
  const measured = 'measurements' in enclosure ? enclosure : null;
  const sourceInstallation =
    options?.installation !== undefined
      ? options.installation
      : (measured?.measurements.installation ?? null);
  const sourceService =
    options?.service !== undefined ? options.service : (measured?.measurements.service ?? null);

  const plan = effectivePlanForBoard(base, board, sourceInstallation, options?.allowance);
  const { interiorBounds } = deriveEnclosureGeometry(base);
  const installed: InstalledReport = analyzeInstalledGeometry(base, plan);
  const owners = assemblyMap(plan.boards);
  const generated = boardVolumes(board);
  const volumeIds = generated.map((v) => v.id);
  const ownedIds = new Set(volumeIds);
  const byId = new Map(installed.volumes.map((v) => [v.id, v]));

  let serviceReport: ServiceReport | null = null;
  let serviceBindingsIncomplete = false;
  if (sourceService) {
    const boundIds = new Set(sourceService.bindings.map((b) => b.id));
    if (
      boundIds.size === sourceService.bindings.length &&
      boundIds.size === plan.volumes.length &&
      plan.volumes.every((v) => boundIds.has(v.id))
    ) {
      serviceReport = analyzeServiceAccess(base, {
        bindings: sourceService.bindings,
        closedSupportIds: sourceService.closedSupportIds,
        motion: sourceService.motion,
        latchEngaged: sourceService.latchEngaged,
        holdOpen: sourceService.holdOpen,
        pinchReview: sourceService.pinchReview,
        cable: sourceService.cable,
        installation: plan,
      });
    } else {
      serviceBindingsIncomplete = true;
    }
  }

  const conflicts: ServiceRemovalConflict[] = [];
  const conflictKeys = new Set<string>();
  function pushConflict(entry: ServiceRemovalConflict) {
    const key = [
      entry.volumeId,
      entry.targetId,
      entry.category,
      entry.interval ? entry.interval.join(':') : '',
    ].join('|');
    if (conflictKeys.has(key)) return;
    conflictKeys.add(key);
    conflicts.push(entry);
  }

  const unknownVolumeIds = new Set<string>();
  const unknownNotes: string[] = [];
  const addUnknownNote = (text: string) => {
    if (!unknownNotes.includes(text)) unknownNotes.push(text);
  };

  // 1. Interior boundary checks (including partial boardLimits rejections and unknown containment).
  if (installed.allowance === null) {
    addUnknownNote('Explicit interior and separation allowance (allowance is unmeasured)');
  }
  for (const id of volumeIds) {
    const vol = byId.get(id);
    if (vol?.interior.status === 'conflict') {
      pushConflict({
        boardId: board.id,
        volumeId: id,
        targetId: '@interior',
        category: volumeCategory(id, 'interior-wall'),
        axis: null,
        gapIn: null,
        gapMm: null,
        message: vol.label + ': ' + vol.interior.message,
      });
    } else if (vol?.interior.status === 'unknown') {
      unknownVolumeIds.add(id);
      if (vol.state === 'measured' && interiorBounds && installed.allowance !== null) {
        addUnknownNote(vol.label + ' interior containment (' + vol.interior.message + ')');
      }
    }
  }

  // 2. Installed pair conflicts and unknown separations (fixed parts, other boards, control undersides, standoff drop).
  function recordPair(
    pair: PairCheck,
    fallbackCategory: ServiceRemovalConflict['category'],
    interval?: readonly [number, number],
  ) {
    if (pair.status !== 'conflict') return;
    const firstOwned = ownedIds.has(pair.firstId);
    const secondOwned = ownedIds.has(pair.secondId);
    if (!firstOwned && !secondOwned) return;
    const volumeId = firstOwned ? pair.firstId : pair.secondId;
    const targetId = firstOwned ? pair.secondId : pair.firstId;
    const category =
      targetId.startsWith('pcb-' + board.id + '-post') ||
      volumeId.startsWith('pcb-' + board.id + '-post')
        ? 'standoff-drop'
        : fallbackCategory === 'lid-or-harness-sweep'
          ? 'lid-or-harness-sweep'
          : volumeCategory(volumeId, fallbackCategory);
    pushConflict({
      boardId: board.id,
      volumeId,
      targetId,
      category,
      axis: pair.separationAxis,
      gapIn: pair.axisGap,
      gapMm: pair.axisGap === null ? null : inchesToMm(pair.axisGap),
      ...(interval ? { interval } : {}),
      message: pair.message,
    });
  }

  for (const pair of installed.pairs) {
    recordPair(pair, 'adjacent-part');
    if (pair.status === 'unknown') {
      const firstOwned = ownedIds.has(pair.firstId);
      const secondOwned = ownedIds.has(pair.secondId);
      if (firstOwned || secondOwned) {
        const volumeId = firstOwned ? pair.firstId : pair.secondId;
        const targetId = firstOwned ? pair.secondId : pair.firstId;
        unknownVolumeIds.add(volumeId);
        const ownVol = byId.get(volumeId);
        const otherVol = byId.get(targetId);
        if (otherVol && !otherVol.bounds) {
          addUnknownNote(
            'Adjacent volume "' +
              otherVol.label +
              '" (' +
              targetId +
              ') bounds (separation from board unverified)',
          );
        } else if (installed.allowance !== null && ownVol?.bounds) {
          addUnknownNote(
            'Separation between ' +
              ownVol.label +
              ' and "' +
              (otherVol?.label ?? targetId) +
              '" (' +
              pair.message +
              ')',
          );
        }
      }
    }
  }

  // Control underside source references: unknown projections prevent claiming clearance.
  const unknownSourceRefs = installed.sourceReferences.filter((ref) => ref.status === 'unknown');
  const hasUnknownControlUnderside = unknownSourceRefs.length > 0;
  if (hasUnknownControlUnderside) {
    if (!base.pose) {
      addUnknownNote('Rigid panel pose for control underside clearance checks');
    } else {
      for (const ref of unknownSourceRefs) {
        addUnknownNote(
          'Control underside projection for "' + ref.partId + '" (' + ref.message + ')',
        );
      }
    }
  }

  // Direct standoff drop check even for boards without verified mounting holes.
  if (board.postHeight !== null && board.drop !== null && board.drop > board.postHeight) {
    const gapIn = board.postHeight - board.drop;
    pushConflict({
      boardId: board.id,
      volumeId: 'pcb-' + board.id + '-body',
      targetId: '@mounting-surface',
      category: 'standoff-drop',
      axis: 'z',
      gapIn,
      gapMm: inchesToMm(gapIn),
      message: 'Board underside drop exceeds standoff height.',
    });
  }

  // 3. Service motion, lid sweep, open/closed lid checks, and connected cable check.
  let hasUnknownServiceMotionPair = false;
  let hasUnknownServiceZonePair = false;
  if (serviceReport) {
    for (const pair of serviceReport.closed) recordPair(pair, 'lid-or-harness-sweep');
    for (const pair of serviceReport.opened) recordPair(pair, 'lid-or-harness-sweep');
    for (const pair of serviceReport.sweep)
      recordPair(pair, 'lid-or-harness-sweep', pair.interval ?? undefined);
    for (const pair of serviceReport.service) recordPair(pair, 'cover-removal');
    const touchesBoard = (pair: PairCheck) =>
      pair.status === 'unknown' && (ownedIds.has(pair.firstId) || ownedIds.has(pair.secondId));
    hasUnknownServiceMotionPair = [
      ...serviceReport.closed,
      ...serviceReport.opened,
      ...serviceReport.sweep,
    ].some(touchesBoard);
    hasUnknownServiceZonePair = serviceReport.service.some(touchesBoard);
    if (serviceReport.checks.travel === 'conflict') {
      pushConflict({
        boardId: board.id,
        volumeId: 'pcb-' + board.id + '-lift',
        targetId: '@service-travel',
        category: 'lid-or-harness-sweep',
        axis: null,
        gapIn: null,
        gapMm: null,
        message: 'Lid/cover opening travel exceeds the configured opening stop angle.',
      });
    }
    if (serviceReport.checks.cable === 'conflict') {
      pushConflict({
        boardId: board.id,
        volumeId: 'pcb-' + board.id + '-lift',
        targetId: '@service-cable',
        category: 'lid-or-harness-sweep',
        axis: null,
        gapIn: null,
        gapMm: null,
        message:
          'Connected harness slack, bend radius, or strain relief conflicts during lid/cover service motion.',
      });
    }
  }
  const serviceCheckUnknown =
    serviceReport !== null &&
    (serviceReport.checks.service === 'unknown' ||
      serviceReport.checks.travel === 'unknown' ||
      serviceReport.checks.cable === 'unknown' ||
      hasUnknownServiceMotionPair ||
      hasUnknownServiceZonePair);

  // 4. Optional explicit harness clearance envelopes checked against all measured board volumes.
  for (const harness of options?.harnessClearanceBoxes ?? []) {
    for (const id of volumeIds) {
      const vol = byId.get(id);
      if (!vol?.bounds) continue;
      const check = comparePair(
        { id: vol.id, state: vol.state, bounds: vol.bounds },
        { id: harness.id, state: 'measured', bounds: harness.bounds },
        plan.allowance,
      );
      if (check.status === 'conflict') {
        const category = id.endsWith('-lift')
          ? 'lid-or-harness-sweep'
          : volumeCategory(id, 'lid-or-harness-sweep');
        pushConflict({
          boardId: board.id,
          volumeId: id,
          targetId: harness.id,
          category,
          axis: check.separationAxis,
          gapIn: check.axisGap,
          gapMm: check.axisGap === null ? null : inchesToMm(check.axisGap),
          message: vol.label + ' collides with ' + harness.label + '.',
        });
      } else if (check.status === 'unknown') {
        unknownVolumeIds.add(id);
        if (plan.allowance !== null) {
          addUnknownNote('Harness clearance check against "' + harness.label + '"');
        }
      }
    }
  }

  const hasConflictFor = (ids: readonly string[]) =>
    conflicts.some((c) => ids.includes(c.volumeId));
  const hasUnknownFor = (ids: readonly string[]) =>
    hasUnknownControlUnderside || ids.some((id) => unknownVolumeIds.has(id));

  // Build the six separate clearance envelopes.
  const spec = profiles[board.profile];
  const boundary = profileEvidenceBoundary(board.profile);
  const across = board.turn === '0' || board.turn === '180';
  const rotW = across ? spec.width : spec.depth;
  const rotD = across ? spec.depth : spec.width;
  const bareTop = board.z + (board.rise ?? (isPico(board.profile) ? 1 / MM_PER_INCH : 0));
  const bareBottom = board.z - (board.drop ?? 0);
  const bareBounds: Bounds3 = {
    min: { x: board.x, y: board.y, z: bareBottom },
    max: { x: board.x + rotW, y: board.y + rotD, z: bareTop },
  };
  const bodyId = 'pcb-' + board.id + '-body';
  const bodyVol = byId.get(bodyId);
  const bodyMeasured = bodyVol?.state === 'measured' && bodyVol.bounds !== null;
  const footprintStatus: PlacementStatus = hasConflictFor([bodyId])
    ? 'obstructed'
    : !bodyMeasured || !interiorBounds || hasUnknownFor([bodyId])
      ? 'unmeasured'
      : 'clear';
  const boardFootprint: ClearanceEnvelope = {
    kind: 'board-footprint',
    volumeId: bodyId,
    label: board.label + ' · PCB footprint (' + board.turn + '°)',
    status: footprintStatus,
    boundsIn: bareBounds,
    boundsMm: boundsToMm(bareBounds),
    lengthIn: rotW,
    lengthMm: inchesToMm(rotW),
    note: bodyMeasured
      ? 'Rotated bare PCB outline verified inside measured populated body.'
      : 'Rotated bare PCB outline lower bound only; enter rise, drop, and all four overhangs.',
  };

  const headerId = 'pcb-' + board.id + '-header';
  const breakoutId = 'pcb-' + board.id + '-breakout';
  const headerVol = byId.get(headerId);
  const breakoutVol = byId.get(breakoutId);
  const routes = boardRoutes(board);
  const plugIds = routes.map((r) => 'pcb-' + board.id + '-' + r.edge + 'plug');
  const pluggedIds = [
    bodyId,
    ...(headerVol ? [headerId] : []),
    ...(breakoutVol ? [breakoutId] : []),
    ...plugIds,
  ];
  const pluggedConstituentsMeasured = pluggedIds.every((id) => {
    const v = byId.get(id);
    return v?.state === 'measured' && v.bounds !== null;
  });
  const pluggedStackBounds = pluggedConstituentsMeasured
    ? unionBounds(pluggedIds.map((id) => byId.get(id)?.bounds))
    : null;
  const pluggedVolumeId = breakoutVol ? breakoutId : headerVol ? headerId : bodyId;
  const pluggedMissing =
    !pluggedConstituentsMeasured ||
    !interiorBounds ||
    (boundary.requiresExternalBreakout && board.breakoutRise == null) ||
    hasUnknownFor(pluggedIds);
  const pluggedStatus: PlacementStatus = hasConflictFor(pluggedIds)
    ? 'obstructed'
    : pluggedMissing
      ? 'unmeasured'
      : 'clear';
  const pluggedHeight = pluggedStackBounds
    ? pluggedStackBounds.max.z - pluggedStackBounds.min.z
    : null;
  const plugUnmeasured = plugIds.some((id) => {
    const v = byId.get(id);
    return v?.state !== 'measured' || v.bounds === null;
  });
  const pluggedVolume: ClearanceEnvelope = {
    kind: 'plugged-volume',
    volumeId: pluggedVolumeId,
    label: board.label + ' · Plugged volume (board + header/breakout)',
    status: pluggedStatus,
    boundsIn: pluggedStackBounds,
    boundsMm: boundsToMm(pluggedStackBounds),
    lengthIn: pluggedHeight,
    lengthMm: pluggedHeight === null ? null : inchesToMm(pluggedHeight),
    note: boundary.requiresExternalBreakout
      ? board.breakoutRise != null
        ? 'Includes populated PCB and external breakout + cable vertical stack.'
        : 'External breakout + cable vertical height (breakoutRise) is unmeasured.'
      : plugUnmeasured
        ? 'USB plug volume is unmeasured; measure every fitted plug before clearing plugged volume.'
        : board.headerRise != null
          ? 'Includes populated PCB, mated header rise, and plugged socket envelopes.'
          : 'Populated PCB and plugged socket envelopes; enter headerRise if mated 20-pin/harness height exceeds rise.',
  };

  const insertionPath: ClearanceEnvelope[] = routes.map((r) => {
    const id = 'pcb-' + board.id + '-' + r.edge + 'plug';
    const vol = byId.get(id);
    const status: PlacementStatus = hasConflictFor([id])
      ? 'obstructed'
      : !vol?.bounds || r.plug === null || !interiorBounds || hasUnknownFor([id])
        ? 'unmeasured'
        : 'clear';
    return {
      kind: 'insertion-path',
      volumeId: id,
      label: board.label + ' · ' + r.port + ' plug insertion (' + r.face + ')',
      status,
      boundsIn: vol?.bounds ?? null,
      boundsMm: boundsToMm(vol?.bounds ?? null),
      direction: r.face,
      lengthIn: r.plug,
      lengthMm: r.plug === null ? null : inchesToMm(r.plug),
      note:
        r.plug === null
          ? 'Measure mated ' + r.port + ' plug insertion and withdrawal length.'
          : 'Separate straight plug insertion clearance along the ' + r.face + ' face.',
    };
  });

  const cableBendEnvelope: ClearanceEnvelope[] = routes.map((r) => {
    const id = 'pcb-' + board.id + '-' + r.edge + 'bend';
    const vol = byId.get(id);
    const status: PlacementStatus = hasConflictFor([id])
      ? 'obstructed'
      : !vol?.bounds || r.bend === null || r.plug === null || !interiorBounds || hasUnknownFor([id])
        ? 'unmeasured'
        : 'clear';
    return {
      kind: 'cable-bend',
      volumeId: id,
      label: board.label + ' · ' + r.port + ' cable bend (' + r.face + ')',
      status,
      boundsIn: vol?.bounds ?? null,
      boundsMm: boundsToMm(vol?.bounds ?? null),
      direction: r.face,
      lengthIn: r.bend,
      lengthMm: r.bend === null ? null : inchesToMm(r.bend),
      note:
        r.bend === null
          ? 'Measure cable strain-relief bend clearance beyond the ' + r.port + ' plug.'
          : 'Separate cable bend envelope starting past the ' + r.face + ' plug face.',
    };
  });

  const liftId = 'pcb-' + board.id + '-lift';
  const liftVol = byId.get(liftId);
  const serviceConflict = conflicts.some(
    (c) => c.volumeId === liftId || c.category === 'lid-or-harness-sweep',
  );
  const liftStatus: PlacementStatus = serviceConflict
    ? 'obstructed'
    : !liftVol?.bounds ||
        board.lift === null ||
        !interiorBounds ||
        serviceBindingsIncomplete ||
        serviceCheckUnknown ||
        hasUnknownFor([liftId])
      ? 'unmeasured'
      : 'clear';
  const coverRemovalSweep: ClearanceEnvelope = {
    kind: 'cover-removal',
    volumeId: liftId,
    label: board.label + ' · Cover & board removal lift',
    status: liftStatus,
    boundsIn: liftVol?.bounds ?? null,
    boundsMm: boundsToMm(liftVol?.bounds ?? null),
    direction: 'up',
    lengthIn: board.lift,
    lengthMm: board.lift === null ? null : inchesToMm(board.lift),
    note:
      board.lift === null
        ? 'Measure vertical removal clearance above the populated board and headers.'
        : serviceBindingsIncomplete
          ? 'Service-motion bindings incomplete for board volumes; refresh bindings before clearing lid/removal travel.'
          : serviceCheckUnknown
            ? 'Service travel, cable slack/bend, or lid-motion checks are incomplete; resolve unknowns before clearing cover removal.'
            : 'Vertical removal sweep above PCB/header/breakout stack' +
              (serviceReport ? ' including lid/cover motion check.' : '.'),
  };

  const accessoryId = 'pcb-' + board.id + '-accessory';
  const accessoryVol = byId.get(accessoryId);
  let accessoryEnvelope: ClearanceEnvelope | null = null;
  if (accessoryVol) {
    const len = board.accessoryClearance ?? null;
    accessoryEnvelope = {
      kind: 'accessory',
      volumeId: accessoryId,
      label: accessoryVol.label,
      status: hasConflictFor([accessoryId]) ? 'obstructed' : 'unmeasured',
      boundsIn: null,
      boundsMm: null,
      direction: null,
      lengthIn: len,
      lengthMm: len === null ? null : inchesToMm(len),
      note: boundary.requiresBatteryAndAntennaClearance
        ? 'Brook Gen-5W 3.7 V (>= 1800 mAh) JST 2.0 mm battery / 18650 holder and wireless antenna clearance; mounting face and location are unverified by layout evidence and must be measured on the physical enclosure.'
        : 'Optional accessory or shield clearance; mounting face and location are unverified and must be measured on the physical enclosure.',
    };
  }

  // Collect every unchecked placement & evidence dimension explicitly.
  const unchecked: string[] = [];
  const addUnchecked = (text: string) => {
    if (!unchecked.includes(text)) unchecked.push(text);
  };
  if (!interiorBounds) addUnchecked('Enclosure usable interior bounds');
  if (board.rise === null) addUnchecked('Populated board rise from underside (rise)');
  if (board.drop === null) addUnchecked('Underside pin or solder drop below PCB (drop)');
  for (const side of ['left', 'right', 'rear', 'front'] as const)
    if (board[side] === null)
      addUnchecked('Unrotated ' + side + ' component overhang (' + side + ')');
  if (spec.holes.length > 0) {
    if (board.postHeight === null) addUnchecked('Standoff height (postHeight)');
    if (board.postWidth === null) addUnchecked('Standoff outer diameter (postWidth)');
  }
  if (boundary.requiresExternalBreakout && board.breakoutRise == null)
    addUnchecked('External breakout board and cable height (breakoutRise)');
  if (boundary.requiresBatteryAndAntennaClearance) {
    if (board.accessoryClearance == null)
      addUnchecked('Gen-5W battery and wireless antenna envelope clearance (accessoryClearance)');
    addUnchecked(
      'Gen-5W battery and wireless antenna mounting location (no Gen-5W layout establishes face or position; locate and measure bounds on the physical enclosure)',
    );
  } else if (accessoryVol) {
    addUnchecked(
      'Accessory clearance mounting location (face and position are not established; locate and measure bounds on the physical enclosure)',
    );
  }
  for (const r of routes) {
    if (r.plug === null) addUnchecked(r.port + ' plug insertion length on ' + r.face + ' face');
    if (r.bend === null) addUnchecked(r.port + ' cable bend clearance on ' + r.face + ' face');
  }
  if (board.lift === null) addUnchecked('Cover and board vertical removal clearance (lift)');
  if (serviceBindingsIncomplete)
    addUnchecked(
      'Service-motion bindings incomplete for board volumes (refresh bindings before clearing lid/removal travel)',
    );
  if (serviceReport?.checks.service === 'unknown')
    addUnchecked('Service removal clearance against moving/open lid geometry');
  if (serviceReport?.checks.travel === 'unknown')
    addUnchecked('Lid/cover motion travel or opening stop angle');
  if (serviceReport?.checks.cable === 'unknown')
    addUnchecked('Connected harness slack, minimum bend, and strain relief during removal');
  if (hasUnknownServiceMotionPair)
    addUnchecked('Closed, opened, or swept lid/cover clearance against board volumes');
  for (const note of unknownNotes) addUnchecked(note);
  for (const item of boundary.uncheckedDimensions) addUnchecked(item);

  const allEnvelopes: ClearanceEnvelope[] = [
    boardFootprint,
    pluggedVolume,
    ...insertionPath,
    ...cableBendEnvelope,
    coverRemovalSweep,
    ...(accessoryEnvelope ? [accessoryEnvelope] : []),
  ];
  const postsMissing =
    spec.holes.length > 0 && (board.postHeight === null || board.postWidth === null);
  const hasAnyUnknownVolume = volumeIds.some((id) => unknownVolumeIds.has(id));
  const status: PlacementStatus =
    conflicts.length > 0
      ? 'obstructed'
      : postsMissing ||
          hasUnknownControlUnderside ||
          hasAnyUnknownVolume ||
          allEnvelopes.some((e) => e.status === 'unmeasured')
        ? 'unmeasured'
        : 'clear';

  // Ensure affectedVolumeIds references exact installation IDs from the shared volume model.
  const affectedVolumeIds = [...new Set(conflicts.map((c) => c.volumeId))].filter((id) =>
    owners.has(id),
  );

  return {
    boardId: board.id,
    label: board.label,
    profile: board.profile,
    title: spec.title,
    turn: board.turn,
    status,
    qualification: 'not-qualified',
    volumeIds,
    affectedVolumeIds,
    mounting: mountingCentersWithUnits(board),
    evidence: boundary,
    envelopes: {
      boardFootprint,
      pluggedVolume,
      insertionPath,
      cableBendEnvelope,
      coverRemovalSweep,
      accessoryEnvelope,
    },
    conflicts,
    uncheckedDimensions: unchecked,
  };
}

export function boardPlacementHtmlSection(
  reviews: readonly BoardPlacementReview[],
  unit: Unit,
): string {
  if (!reviews.length) return '';
  const m = measurements(unit);
  const summaryRows = reviews.map((r) => [
    r.label + ' · ' + r.boardId,
    r.title + ' · ' + r.turn + '°',
    outcome(r.status),
    r.mounting.centers.length
      ? r.mounting.centers
          .map((c) => '(' + m.length(c.xIn) + ', ' + m.length(c.yIn) + ')')
          .join(', ')
      : 'Unverified — measure physical PCB',
    r.affectedVolumeIds.length ? r.affectedVolumeIds.join(', ') : 'None',
  ]);
  const envelopeRows = reviews.flatMap((r) => {
    const list: ClearanceEnvelope[] = [
      r.envelopes.boardFootprint,
      r.envelopes.pluggedVolume,
      ...r.envelopes.insertionPath,
      ...r.envelopes.cableBendEnvelope,
      r.envelopes.coverRemovalSweep,
      ...(r.envelopes.accessoryEnvelope ? [r.envelopes.accessoryEnvelope] : []),
    ];
    return list.map((e) => [e.volumeId, e.label, outcome(e.status), m.box(e.boundsIn), e.note]);
  });
  const conflictRows = reviews.flatMap((r) =>
    r.conflicts.map((c) => [
      r.boardId,
      c.volumeId,
      c.targetId,
      outcome(c.category),
      c.gapIn === null ? '—' : (c.axis ? c.axis.toUpperCase() + ' ' : '') + m.length(c.gapIn),
      c.message,
    ]),
  );
  const uncheckedRows = reviews.flatMap((r) =>
    r.uncheckedDimensions.map((item) => [r.boardId + ' · ' + r.label, item]),
  );
  return (
    section('Encoder board placements & clearances') +
    paragraph(
      'Inspection only. Not a qualified drilling template. Fastener and drill sizes are never inferred from PCB hole diameters. Unqualified board operations stay excluded from DXF and machining exports.',
    ) +
    table(
      'Placed encoder boards',
      ['Board / ID', 'Profile & turn', 'Status', 'Mounting centers (X, Y)', 'Affected volume IDs'],
      summaryRows,
    ) +
    table(
      'Separate clearance envelopes',
      ['Volume ID', 'Envelope', 'Status', 'X / Y / Z bounds', 'Evidence & scope'],
      envelopeRows,
    ) +
    table(
      'Clearance and service removal conflicts',
      ['Board ID', 'Volume ID', 'Target ID', 'Category', 'Gap', 'Detail'],
      conflictRows,
    ) +
    table(
      'Unchecked dimensions and physical verification holds',
      ['Board', 'Unchecked dimension or evidence hold'],
      uncheckedRows,
    )
  );
}

function extractProjectBoards(project: ArtProject): {
  configId: string | null;
  slots: SlotBoardSnapshot[];
  cabinetBoards: readonly BoardPlacement[];
} {
  const cabinetBoards = project.cabinet?.equipment?.boards ?? [];
  const source = project.cabinet?.mount?.source;
  if (!source) return { configId: null, slots: [], cabinetBoards };
  if (source.kind === 'arcade-builders-dock') {
    const active = activeConfiguration(source);
    return {
      configId: active.id,
      slots: active.slots.map((slot) => {
        const enc = sourceOf(source, slot);
        return {
          slotId: slot.id,
          slotLabel: slot.label,
          enclosureId: enc.id,
          boards: enc.measurements.installation?.boards ?? [],
        };
      }),
      cabinetBoards,
    };
  }
  return {
    configId: null,
    slots: [
      {
        slotId: 'mount',
        slotLabel: source.label,
        enclosureId: source.id,
        boards: source.measurements.installation?.boards ?? [],
      },
    ],
    cabinetBoards,
  };
}

export function checkSwapBoardPlacements(
  beforeProject: ArtProject,
  afterProject: ArtProject,
): SwapBoardPlacementCheck {
  const before = extractProjectBoards(beforeProject);
  const after = extractProjectBoards(afterProject);
  const mismatches: string[] = [];

  if (before.configId !== after.configId) {
    mismatches.push(
      'Active dock configuration changed (' +
        String(before.configId) +
        ' vs ' +
        String(after.configId) +
        ').',
    );
  }
  if (before.slots.length !== after.slots.length) {
    mismatches.push(
      'Slot count changed (' + before.slots.length + ' vs ' + after.slots.length + ').',
    );
  }
  const afterBySlot = new Map(after.slots.map((s) => [s.slotId, s]));
  for (const prev of before.slots) {
    const next = afterBySlot.get(prev.slotId);
    if (!next) {
      mismatches.push('Missing slot "' + prev.slotId + '" after module swap.');
      continue;
    }
    if (prev.enclosureId !== next.enclosureId) {
      mismatches.push(
        'Slot "' +
          prev.slotId +
          '" enclosure changed (' +
          prev.enclosureId +
          ' vs ' +
          next.enclosureId +
          ').',
      );
    }
    if (canonicalJson(prev.boards) !== canonicalJson(next.boards)) {
      mismatches.push('Slot "' + prev.slotId + '" board placements changed during module swap.');
    }
  }
  if (canonicalJson(before.cabinetBoards) !== canonicalJson(after.cabinetBoards)) {
    mismatches.push('Cabinet-mounted board placements changed during module swap.');
  }

  return {
    preserved: mismatches.length === 0,
    beforeConfigId: before.configId,
    afterConfigId: after.configId,
    beforeSlots: before.slots,
    afterSlots: after.slots,
    mismatches,
  };
}
