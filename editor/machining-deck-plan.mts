import { mountingPath, segmentDistance, type Point } from '../model.mjs';
import type { ArtOpening } from './art-masks.mjs';
import { cabinetGeometry, customLayer } from './cabinet-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Blank } from './construction-stock.mjs';
import {
  ctrlTag,
  deckBlankOffset,
  inspectDeckMachining,
  mountCapsule,
  roundedLoop,
  TOL,
  type Capsule2,
} from './machining-deck-checks.mjs';
import type { DeckMachiningPlan } from './machining-deck-model.mjs';
import { Geo } from './outline-math.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import type { HardwareGroup, HardwareRow } from './ready-hardware-plan.mjs';
import type { HardwareRecord } from './ready-hardware.mjs';
import type { Workshop } from './ready-record.mjs';
import type { SamplePlan } from './ready-sample-model.mjs';
import type { Face } from './surface-model.mjs';

const sameStock = (a: number, b: number) => Math.abs(a - b) <= 0.005;

export function deckRowIndex(rows: readonly Blank[], c?: Cabinet): number {
  const top = rows.findIndex((r) => r.outline === 'top');
  if (top >= 0) return top;
  if (c?.players?.mode === 'removable') return -1;
  return rows.findIndex((r) => r.key === 'deck' && !r.separate);
}

export function deckBudgetMap(c: Cabinet): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  const plan = inspectDeckMachining(c, 'in');
  if (!plan) return out;
  const m = measurements('in').length;
  for (const ctrl of plan.controls) {
    if (!ctrl.machining) continue;
    const tag =
      ctrl.hardware?.label ??
      (ctrl.state !== 'measured' || ctrl.hole === null ? '' : m(ctrl.hole) + ' bore');
    if (tag) out.set(ctrl.controlId, tag);
  }
  return out;
}

export interface DeckTemplateTrace {
  role: 'border' | 'opening' | 'pilot' | 'blind' | 'support' | 'case' | 'room' | 'sweep';
  label: string;
  points: Point[];
  round?: boolean;
  depth?: number | null;
}

// --- Downstream Propagation Adapters ---

const circlePath = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

export function deckArtOpenings(c: Cabinet): { openings: ArtOpening[]; warnings: string[] } {
  const openings: ArtOpening[] = [];
  const warnings: string[] = [];
  if (c.mount || !c.players) return { openings, warnings };
  const plan = inspectDeckMachining(c, 'in');
  if (!plan) return { openings, warnings };
  const custom = customLayer(c, 'top') ? cabinetGeometry(c) : null;
  const b = custom ? Geo.bounds(custom.top) : null;
  const ox = b && c.players.width !== null ? c.players.width / 2 + b.x : 0;
  const oy = b ? b.y : 0;

  const verifiedList: (ArtOpening & { bore: Capsule2 })[] = [];
  for (const ctrl of plan.controls) {
    const tag = ctrlTag(ctrl);
    if (ctrl.x === null || ctrl.u === null) {
      warnings.push(tag + ': deck coordinates incomplete. Cut withheld.');
      continue;
    }
    const ax = ctrl.x - ox;
    const ay = ctrl.u - oy;
    if (ctrl.state === 'measured' && ctrl.hole !== null) {
      for (const d of ctrl.disclosures) warnings.push(tag + ': ' + d);
      const r = ctrl.hole / 2;
      verifiedList.push({
        name: tag,
        path: circlePath(ax, ay, r),
        bore: { a: [ax, ay], b: [ax, ay], radius: r },
        verified: true,
      });
      for (const h of ctrl.mounts?.holes ?? []) {
        if (h.kind !== 'through') continue;
        const cap = mountCapsule(h, ox, oy);
        const path =
          (h.slot
            ? mountingPath({
                partId: ctrl.controlId,
                index: h.index,
                label: tag,
                x: h.x - ox,
                y: h.u - oy,
                hole: {
                  kind: 'through',
                  diameter: h.diameter,
                  offsetX: 0,
                  offsetY: 0,
                  slot: { length: h.slot.length, angle: h.slot.angle },
                },
              })
            : undefined) ?? circlePath(h.x - ox, h.u - oy, h.diameter / 2);
        verifiedList.push({
          name: tag + (h.slot ? ' mount slot ' : ' mount hole ') + (h.index + 1),
          path,
          bore: cap,
          verified: true,
        });
      }
    } else {
      const r = (ctrl.hole ?? ctrl.visibleDiameter ?? 0) / 2;
      const suffix =
        ctrl.state === 'conflict'
          ? ' · conflict — cut withheld'
          : ctrl.state === 'incomplete'
            ? ' · incomplete — cut withheld'
            : ' · visible size only';
      if (r > 0)
        openings.push({ name: tag + suffix, path: circlePath(ax, ay, r), verified: false });
      if (ctrl.state === 'conflict')
        warnings.push(
          tag +
            ': machining conflict (' +
            (ctrl.conflicts[0]?.message ?? 'review deck machining') +
            '). Cut withheld.',
        );
      else if (ctrl.state === 'incomplete')
        warnings.push(
          tag +
            ': machining incomplete (' +
            (ctrl.unresolved[0] ?? 'missing dimensions') +
            '). Cut withheld.',
        );
    }
  }
  // Defensive even-odd mask guard: overlapping verified paths must never invert artwork fills.
  for (const [i, op] of verifiedList.entries()) {
    for (let j = 0; j < i; j++) {
      const other = verifiedList[j];
      if (
        other &&
        segmentDistance(op.bore, other.bore) <= op.bore.radius + other.bore.radius + TOL
      ) {
        op.verified = false;
        other.verified = false;
      }
    }
  }
  for (const op of verifiedList) {
    if (!op.verified) warnings.push(op.name + ': touches another opening. Cut withheld.');
    openings.push(op);
  }
  if (plan.summary.unmeasured > 0) {
    warnings.push(
      plan.summary.measured === 0 && plan.summary.conflict === 0 && plan.summary.incomplete === 0
        ? 'Deck trim only. Verify openings and access against the actual controls.'
        : plan.summary.unmeasured + ' unmeasured control(s) shown as guides only; cuts withheld.',
    );
  }
  return { openings, warnings };
}

export function deckAssemblyDetails(c: Cabinet, unit: Unit = 'in') {
  if (c.mount || !c.players) return null;
  const plan = inspectDeckMachining(c, unit);
  if (!plan) return null;
  const { measured, incomplete, conflict, unmeasured, total } = plan.summary;
  if (unmeasured === total && !plan.pockets.length) return null;
  const conflicts = Math.max(conflict, plan.conflicts.length);
  const pocketIncomplete = plan.pockets.length > 0 && plan.target.thickness === null;
  const m = measurements(unit).length;
  const parts = [
    measured + '/' + total + ' verified opening' + (measured === 1 ? '' : 's'),
    ...(conflicts ? [conflicts + ' conflict' + (conflicts === 1 ? '' : 's')] : []),
    ...(incomplete ? [incomplete + ' incomplete'] : []),
    ...(plan.pockets.length
      ? [
          plan.pockets.length +
            ' pocket' +
            (plan.pockets.length === 1 ? '' : 's') +
            (pocketIncomplete ? ' (thickness unknown)' : ''),
        ]
      : []),
  ];
  const deckNote = parts.join(' · ');
  const controls = new Map<string, string>();
  const revisions = new Map<string, unknown>();
  const checks: string[] = [];
  if (conflicts)
    checks.push(
      'Player deck machining · ' +
        conflicts +
        ' conflict' +
        (conflicts === 1 ? '' : 's') +
        ' — resolve in Machining before drilling.',
    );
  if (incomplete)
    checks.push(
      'Player deck machining · ' +
        incomplete +
        ' incomplete control' +
        (incomplete === 1 ? '' : 's') +
        ' — complete measured dimensions in Machining.',
    );
  if (pocketIncomplete)
    checks.push('Player deck machining · Measure deck thickness for shared blind pockets.');
  const revControls: unknown[] = [];
  for (const ctrl of plan.controls) {
    if (!ctrl.machining) continue;
    const status =
      ctrl.state === 'measured'
        ? 'Verified Ø ' + m(ctrl.hole)
        : ctrl.state === 'conflict'
          ? 'Conflict · ' + (ctrl.conflicts[0]?.message ?? 'review machining')
          : 'Incomplete · ' + (ctrl.unresolved[0] ?? 'missing dimensions');
    controls.set(
      ctrl.controlId,
      [ctrl.hardware?.label, status, ctrl.recess ? 'Recess ' + m(ctrl.recess.depth) : '']
        .filter(Boolean)
        .join(' · '),
    );
    for (const d of ctrl.disclosures) checks.push(ctrlTag(ctrl) + ' · ' + d);
    revisions.set(ctrl.controlId, [
      ctrl.state,
      ctrl.x,
      ctrl.u,
      ctrl.angle,
      ctrl.machining,
      ctrl.conflicts.map((x) => [x.kind, x.message]),
    ]);
    revControls.push([ctrl.controlId, ctrl.x, ctrl.u, ctrl.angle, ctrl.state, ctrl.machining]);
  }
  const deckRevision = [
    plan.summary,
    plan.target.thickness,
    plan.pockets,
    revControls,
    plan.conflicts.map((x) => [x.kind, x.controlId, x.pocketId, x.message]),
  ];
  const stockStatus = conflicts
    ? 'Held · deck machining conflict'
    : incomplete || pocketIncomplete
      ? 'Held · incomplete deck machining'
      : '';
  return { deckNote, controls, revisions, deckRevision, checks, stockStatus };
}

export function deckWorkshopHardware(
  c: Cabinet,
  cabinet: string,
  unit: Unit,
  fullPlan?: DeckMachiningPlan | null,
): HardwareGroup[] {
  const l = c.players;
  if (!l?.stations.length) return [];
  const plan = fullPlan ?? inspectDeckMachining(c, unit);
  if (!plan) return [];
  const m = measurements(unit).length;
  const groups: HardwareGroup[] = [];
  const pocketIncomplete = plan.pockets.length > 0 && plan.target.thickness === null;
  const deckLevelIssues = [
    ...plan.conflicts.filter((cf) => cf.controlId === undefined).map((cf) => cf.message),
    ...(pocketIncomplete ? ['Measure deck thickness for shared blind pockets.'] : []),
  ];
  for (const [i, s] of l.stations.entries()) {
    const stationCtrls = plan.controls.filter((ctrl) => ctrl.stationId === s.id);
    const rows = stationCtrls.map((ctrl, j): HardwareRow => {
      if (!ctrl.machining) {
        return {
          key: 'station:' + ctrl.controlId,
          label: j + 1 + ' · ' + ctrl.label,
          reference: ctrl.kindLabel,
          dimension: 'Opening Ø',
          size: null,
          recess: null,
          operations: [
            'Center X ' +
              m(ctrl.x) +
              ' · Y ' +
              m(ctrl.u) +
              ' · Visible Ø ' +
              m(ctrl.visibleDiameter),
          ],
          warnings: [
            'Measure the bore independently. The visible diameter only describes the control.',
          ],
          ...(ctrl.x === null || ctrl.u === null
            ? { conflict: 'Locate this control on the deck.' }
            : {}),
        };
      }
      const coverPocket = ctrl.coveringPocketId
        ? plan.pockets.find((p) => p.id === ctrl.coveringPocketId)
        : undefined;
      const recessDepth = ctrl.recess?.depth ?? coverPocket?.depth ?? 0;
      const conflict =
        ctrl.state === 'conflict'
          ? 'Resolve deck machining conflict: ' +
            (ctrl.conflicts[0]?.message ?? 'Review in Machining.')
          : ctrl.state === 'incomplete'
            ? ctrl.x === null || ctrl.u === null
              ? 'Locate this control on the deck.'
              : ctrl.hole === null
                ? 'Set the measured opening in Machining.'
                : 'Complete deck machining dimensions: ' +
                  (ctrl.unresolved[0] ?? 'Review in Machining.')
            : undefined;
      return {
        key: 'station:' + ctrl.controlId,
        label: j + 1 + ' · ' + ctrl.label,
        reference: ctrl.hardware ? ctrl.hardware.label : ctrl.kindLabel + ' · Manual',
        dimension: 'Opening Ø',
        size: ctrl.hole,
        recess: recessDepth,
        operations: [
          'Local stock ' + m(ctrl.localThickness),
          ...ctrl.operations,
          'Visible Ø ' + m(ctrl.visibleDiameter),
        ],
        warnings: [...ctrl.unresolved, ...ctrl.disclosures],
        ...(conflict ? { conflict } : {}),
      };
    });
    const notes = ['Player top · ' + m(plan.target.thickness) + ' stock'];
    if (i === 0) {
      for (const [k, p] of plan.pockets.entries())
        notes.push('Pocket ' + (k + 1) + ' · ' + p.label + ' · Depth ' + m(p.depth));
      for (const wMsg of plan.warnings) if (wMsg.includes('remaining web')) notes.push(wMsg);
    }
    groups.push({
      label: s.label,
      revision: cabinet,
      rows,
      notes,
      issues: i === 0 ? deckLevelIssues : [],
    });
  }
  return groups;
}

export function deckWorkshopChecks(c: Cabinet): {
  holds: string[];
  deckHold: string | undefined;
  note: string;
} {
  if (c.mount || !c.players) return { holds: [], deckHold: undefined, note: '' };
  const plan = inspectDeckMachining(c, 'in');
  if (!plan) return { holds: [], deckHold: undefined, note: '' };
  const { measured, incomplete, conflict, unmeasured, total } = plan.summary;
  if (unmeasured === total && !plan.pockets.length)
    return { holds: [], deckHold: undefined, note: '' };
  const conflicts = Math.max(conflict, plan.conflicts.length);
  const pocketIncomplete = plan.pockets.length > 0 && plan.target.thickness === null;
  const holds: string[] = [];
  for (const cf of plan.conflicts) holds.push('Player deck · ' + cf.message);
  if (incomplete)
    holds.push(
      'Player deck · ' +
        incomplete +
        ' control' +
        (incomplete === 1 ? '' : 's') +
        ' have incomplete machining dimensions.',
    );
  if (pocketIncomplete)
    holds.push(
      'Player deck · Measure deck thickness for ' +
        plan.pockets.length +
        ' shared blind pocket' +
        (plan.pockets.length === 1 ? '' : 's') +
        '.',
    );
  const deckHold = conflicts
    ? 'Held · deck machining conflict'
    : incomplete || pocketIncomplete
      ? 'Held · incomplete deck machining'
      : undefined;
  const note =
    measured +
    '/' +
    total +
    ' verified openings' +
    (conflicts ? ' · ' + conflicts + ' conflict' + (conflicts === 1 ? '' : 's') : '') +
    (incomplete ? ' · ' + incomplete + ' incomplete' : '') +
    (pocketIncomplete ? ' · pocket thickness unknown' : '');
  return { holds, deckHold, note };
}

export function deckPanelHold(c: Cabinet, panel: Face): string | null {
  if (panel !== 'deck' || c.mount || !c.players) return null;
  const plan = inspectDeckMachining(c, 'in');
  if (!plan) return null;
  if (
    (c.players.width === null || c.players.depth === null) &&
    (plan.summary.unmeasured < plan.summary.total || plan.pockets.length > 0)
  )
    return 'Measure deck width and depth before CNC DXF export.';
  if (plan.conflicts.length)
    return (
      'Player deck machining has ' +
      plan.conflicts.length +
      ' unresolved conflict' +
      (plan.conflicts.length === 1 ? '' : 's') +
      ' (' +
      (plan.conflicts[0]?.message ?? 'check Machining') +
      '). Resolve in Machining before CNC DXF export.'
    );
  if (plan.summary.incomplete)
    return (
      'Player deck machining has ' +
      plan.summary.incomplete +
      ' incomplete control' +
      (plan.summary.incomplete === 1 ? '' : 's') +
      '. Complete measured dimensions before CNC DXF export.'
    );
  if (plan.pockets.length > 0 && plan.target.thickness === null)
    return 'Measure deck thickness for shared blind pockets before CNC DXF export.';
  return null;
}

const roundBox = (cx: number, cy: number, d: number): Point[] => {
  const r = d / 2;
  return [
    [cx - r, cy - r],
    [cx + r, cy - r],
    [cx + r, cy + r],
    [cx - r, cy + r],
  ];
};

function capsuleLoop(a: Point, b: Point, radius: number, segs = 6): Point[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ang = Math.atan2(dy, dx);
  const pts: Point[] = [];
  for (let k = 0; k <= segs; k++) {
    const t = ang - Math.PI / 2 + (Math.PI * k) / segs;
    pts.push([b[0] + Math.cos(t) * radius, b[1] + Math.sin(t) * radius]);
  }
  for (let k = 0; k <= segs; k++) {
    const t = ang + Math.PI / 2 + (Math.PI * k) / segs;
    pts.push([a[0] + Math.cos(t) * radius, a[1] + Math.sin(t) * radius]);
  }
  return pts;
}

export function deckTemplate(c: Cabinet, traces: DeckTemplateTrace[], issues: string[]): void {
  if (c.mount || !c.players) return;
  const plan = inspectDeckMachining(c, 'in');
  if (!plan) return;
  if (plan.summary.unmeasured === plan.summary.total && !plan.pockets.length) return;
  const addIssue = (msg: string) => {
    if (!issues.includes(msg)) issues.push(msg);
  };
  if (c.players.mode === 'removable') {
    addIssue(
      'Removable player top is separate from the cabinet ledge; player-top machining traces withheld from the ledge template.',
    );
    return;
  }
  const off = deckBlankOffset(c) ?? { ox: 0, oy: 0 };
  for (const wMsg of plan.warnings) if (wMsg.includes('remaining web')) addIssue(wMsg);

  const badPocketIds = new Set(plan.conflicts.flatMap((cf) => (cf.pocketId ? [cf.pocketId] : [])));
  for (const p of plan.pockets) {
    if (plan.target.thickness === null) {
      addIssue('Deck pocket · ' + p.label + ' withheld · Measure deck thickness before cutting.');
      continue;
    }
    if (badPocketIds.has(p.id)) {
      const msg = plan.conflicts.find((cf) => cf.pocketId === p.id)?.message ?? 'Pocket conflict.';
      addIssue('Deck pocket · ' + p.label + ' withheld · ' + msg);
      continue;
    }
    traces.push({
      role: 'blind',
      label: 'Deck pocket · ' + p.label,
      points: roundedLoop(p.x - off.ox, p.y - off.oy, p.width, p.height, p.radius),
      depth: p.depth,
    });
  }
  for (const ctrl of plan.controls) {
    const tag = ctrlTag(ctrl);
    if (ctrl.state === 'measured' && ctrl.hole !== null && ctrl.x !== null && ctrl.u !== null) {
      for (const d of ctrl.disclosures) addIssue(tag + ' · ' + d);
      traces.push({
        role: 'opening',
        label: tag + (ctrl.hardware ? ' · ' + ctrl.hardware.label : ''),
        points: roundBox(ctrl.x - off.ox, ctrl.u - off.oy, ctrl.hole),
        round: true,
        depth: null,
      });
      if (ctrl.recess)
        traces.push({
          role: 'blind',
          label: tag + ' · Recess',
          points: roundBox(ctrl.recess.x - off.ox, ctrl.recess.u - off.oy, ctrl.recess.diameter),
          round: true,
          depth: ctrl.recess.depth,
        });
      for (const h of ctrl.mounts?.holes ?? []) {
        traces.push(
          h.slot
            ? (() => {
                const cap = mountCapsule(h, off.ox, off.oy);
                return {
                  role: h.kind === 'blind' ? 'blind' : 'opening',
                  label: tag + ' · Slot ' + (h.index + 1),
                  points: capsuleLoop(cap.a, cap.b, cap.radius),
                  depth: h.depth,
                };
              })()
            : {
                role: h.kind === 'blind' ? 'pilot' : 'opening',
                label: tag + ' · Mount ' + (h.index + 1),
                points: roundBox(h.x - off.ox, h.u - off.oy, h.diameter),
                round: true,
                depth: h.depth,
              },
        );
      }
    } else if (ctrl.state === 'conflict') {
      addIssue(
        tag +
          ' · Cut withheld (conflict): ' +
          (ctrl.conflicts[0]?.message ?? 'Review in Machining.'),
      );
    } else if (ctrl.state === 'incomplete') {
      addIssue(
        tag + ' · Cut withheld (incomplete): ' + (ctrl.unresolved[0] ?? 'Missing dimensions.'),
      );
    }
  }
  if (plan.summary.unmeasured > 0)
    addIssue(
      plan.summary.unmeasured +
        ' unmeasured control(s) withheld from deck template (visible diameter is not a bore).',
    );
}

export function deckSamplePlans(
  c: Cabinet,
  w: Workshop,
  rows: readonly Blank[],
  groups: readonly HardwareGroup[],
  isHardwareHold?: (ref: HardwareRow, record: HardwareRecord) => boolean,
): SamplePlan[] {
  if (c.mount || !c.players) return [];
  const plan = inspectDeckMachining(c, 'in');
  if (!plan || (plan.summary.unmeasured === plan.summary.total && !plan.pockets.length)) return [];

  const deckIdx = deckRowIndex(rows, c);
  const deckPart = deckIdx >= 0 ? w.parts[deckIdx] : undefined;
  const stock = deckPart?.material.trim()
    ? deckPart.material
    : c.players.mode === 'removable'
      ? 'Removable player top'
      : 'Player deck';
  const effThickness = plan.target.thickness;
  const thickness = effThickness ?? deckPart?.thickness ?? rows[deckIdx]?.thickness ?? null;
  const baseHolds: string[] = [];
  if (
    !deckPart?.material.trim() ||
    !deckPart.source.trim() ||
    !deckPart.thickness ||
    deckPart.basis !== 'Measured'
  )
    baseHolds.push(
      deckIdx < 0 && c.players.mode === 'removable'
        ? 'Verify separate removable player-top stock against the plan.'
        : 'Verify actual deck stock against the plan.',
    );
  if (deckPart?.thickness && effThickness && !sameStock(deckPart.thickness, effThickness))
    baseHolds.push('Entered stock differs from the player deck.');

  const out: SamplePlan[] = [];
  const pushSample = (p: Omit<SamplePlan, 'printable'>, blocked: boolean) => {
    const holds = p.holds.slice();
    if (p.thickness === null) holds.push('Measure the target stock.');
    const tooDeep =
      p.depth !== null && p.profile !== 'surface' && p.thickness !== null && p.depth >= p.thickness;
    if (tooDeep) holds.push('Blind cut reaches or passes the far face.');
    const fits = p.width <= 5.5 && p.height <= 4 && p.width > 0 && p.height > 0;
    if (!fits) holds.push('Outside the single-sheet area. No scaled substitute.');
    out.push({ ...p, holds, printable: !blocked && fits && !tooDeep });
  };

  const base = { slot: null, stock, thickness, profile: 'internal' as const };
  const badPocketIds = new Set(plan.conflicts.flatMap((cf) => (cf.pocketId ? [cf.pocketId] : [])));
  for (const [i, p] of plan.pockets.entries()) {
    const pConflict = badPocketIds.has(p.id)
      ? plan.conflicts.find((cf) => cf.pocketId === p.id)?.message
      : undefined;
    const missingT = effThickness === null;
    const holds = [
      ...baseHolds,
      ...(p.radius === 0 ? ['Check square corners against the cutter.'] : []),
      ...(missingT ? ['Cut withheld — measure deck thickness before cutting pocket.'] : []),
      ...(pConflict ? ['Cut withheld — deck machining conflict: ' + pConflict] : []),
    ];
    pushSample(
      {
        ...base,
        id: 'DP' + (i + 1),
        kind: 'Pocket',
        label: 'Player deck · ' + p.label,
        width: p.width,
        height: p.height,
        radius: p.radius,
        depth: p.depth,
        instruction: 'Test the pocket alone from the underside. Check corners and remaining stock.',
        hardware: 'Shared deck pocket',
        holds,
      },
      pConflict !== undefined || missingT,
    );
  }

  const hwRows = new Map(groups.flatMap((g) => g.rows.map((r) => [r.key, r] as const)));
  for (const [i, ctrl] of plan.controls.entries()) {
    if (!ctrl.machining) continue;
    const key = 'station:' + ctrl.controlId;
    const record = w.hardware?.find((r) => r.key === key && r.cabinet === w.cabinet);
    const ref = hwRows.get(key);
    const issues = baseHolds.slice();
    if (!record || !ref || (isHardwareHold ? isHardwareHold(ref, record) : false))
      issues.push('Resolve hardware measurements against the plan.');
    if (record?.supply === 'Substitute')
      issues.push('Recheck the substitute against the saved geometry.');
    const blocked = ctrl.state !== 'measured';
    if (ctrl.state === 'conflict')
      issues.push(
        'Cut withheld — deck machining conflict: ' +
          (ctrl.conflicts[0]?.message ?? 'Review in Machining.'),
      );
    else if (ctrl.state === 'incomplete')
      issues.push(
        'Cut withheld — deck machining incomplete: ' +
          (ctrl.unresolved[0] ?? 'Missing dimensions.'),
      );
    const part = {
      ...base,
      hardware: record?.model.trim()
        ? record.model
        : (ctrl.hardware?.label ?? ref?.reference ?? 'Manual'),
      holds: issues,
    };
    const id = 'DC' + (i + 1);
    const label = ctrlTag(ctrl);
    if (ctrl.hole !== null)
      pushSample(
        {
          ...part,
          id: id + 'B',
          kind: 'Mount',
          label: label + ' · Opening',
          width: ctrl.hole,
          height: ctrl.hole,
          radius: ctrl.hole / 2,
          depth: null,
          instruction:
            'Test the through opening alone. Verify retention and any local recess separately.',
        },
        blocked,
      );
    if (ctrl.recess)
      pushSample(
        {
          ...part,
          id: id + 'R',
          kind: 'Pocket',
          label: label + ' · Recess',
          width: ctrl.recess.diameter,
          height: ctrl.recess.diameter,
          radius: ctrl.recess.diameter / 2,
          depth: ctrl.recess.depth,
          instruction:
            'Test the recess alone from the original underside. Verify offsets separately.',
        },
        blocked,
      );
    for (const [j, h] of (ctrl.mounts?.holes ?? []).entries())
      pushSample(
        {
          ...part,
          id: id + 'M' + (j + 1),
          kind: 'Mount',
          label: label + ' · ' + (h.slot ? 'Slot ' : 'Hole ') + (j + 1),
          width: h.slot?.length ?? h.diameter,
          height: h.diameter,
          radius: h.diameter / 2,
          depth: h.kind === 'blind' ? h.depth : null,
          instruction:
            'Test one fastener from the original underside. Slot shown along X. Check placement separately.',
        },
        blocked,
      );
  }
  return out;
}
