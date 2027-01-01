import type { ArtProject } from './art-model.mjs';
import { inspectionRoutes } from './assembly-inspect-model.mjs';
import { labelPlan } from './assembly-labels-model.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import { isLocked, proposeWiring, wireGroups, type WireChoice } from './auto-wire-model.mjs';
import { firmwareAction, guideReview } from './controller-project.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import type { Unit } from './plan-document.mjs';
import { harnessPlan } from './wire-harness.mjs';
import { wireLength, type Link, type WirePanel, type Wiring } from './wire-model.mjs';
import { wirePanels } from './wire-targets.mjs';

export interface ReconciledWireRow {
  wireId: string;
  tag: string;
  target: string;
  board: string;
  plug: string;
  locked: boolean;
  savedLength: number | null;
  inCutList: boolean;
  cutLength: number | null;
  inHarnessPair: boolean;
  inLabels: boolean;
  in3dTrace: boolean;
  traceLength: number | null;
  firmwareCheck: string;
  mismatches: string[];
}

export interface WiringReconciliation {
  costRevision: string;
  wireCount: number;
  terminationEnds: number;
  wireFeet: number | null;
  rows: ReconciledWireRow[];
  mismatches: string[];
  allConsistent: boolean;
  firmwareModified: false;
}

/**
 * Compare saved project wiring against 3D traces, printed wire labels, cut list,
 * Budget cost and connection checks by canonical wire ID (link.id).
 */
export function reconcileWiringById(project: ArtProject, unit: Unit = 'in'): WiringReconciliation {
  const wiring = project.wiring ?? { boards: [], links: [] };
  const panels = wirePanels(project);
  const harness = harnessPlan(wiring, panels, unit);
  const labels = project.cabinet ? labelPlan(project, unit) : undefined;
  const traces = project.cabinet ? inspectionRoutes(project.cabinet, unit, wiring) : undefined;
  const guide = guideReview(project);
  const scope = project.cabinet ? 'combined' : 'controller';
  const costs = costItems(project, scope);
  const rev = costRevision(project);

  const pairById = new Map(harness.pairs.map((p) => [p.linkId, p]));
  const cutById = new Map<string, number>();
  for (const cut of harness.cuts) {
    for (const id of cut.wireIds) cutById.set(id, cut.length);
  }
  const labelById = new Map(
    (labels?.pairs ?? []).flatMap((p) => (p.linkId ? [[p.linkId, p] as const] : [])),
  );
  const traceById = new Map(
    (traces?.routes ?? []).flatMap((r) => (r.linkId ? [[r.linkId, r] as const] : [])),
  );
  const guideById = new Map(
    guide.groups.flatMap((g) => g.leads.flatMap((l) => (l.link ? [[l.link.id, l] as const] : []))),
  );
  const labelHoldsByTag = new Set((labels?.holds ?? []).map((h) => h.message));

  const globalMismatches: string[] = [];
  const rows: ReconciledWireRow[] = [];

  for (const link of wiring.links) {
    const rowMismatches: string[] = [];
    const savedLength = wireLength(link);
    const pair = pairById.get(link.id);
    const cutLen = cutById.get(link.id);
    const label = labelById.get(link.id);
    const trace = traceById.get(link.id);
    const guideLead = guideById.get(link.id);

    if (!pair) rowMismatches.push('Missing from harness schedule.');
    else {
      if (pair.length !== savedLength)
        rowMismatches.push('Harness pair length differs from saved link.');
      if (savedLength !== null && !pair.holds.length && cutLen === undefined)
        rowMismatches.push('Valid measured wire missing from cut list.');
    }
    if (cutLen !== undefined && savedLength !== null && Math.abs(cutLen - savedLength) > 1e-9) {
      rowMismatches.push('Cut list length differs from saved wire length.');
    }
    if (label) {
      if (label.title !== link.tag) rowMismatches.push('Label tag differs from saved wire tag.');
    } else if (
      labels &&
      !link.target.startsWith('controller:') &&
      guideLead &&
      !guideLead.issues.length &&
      guideLead.board &&
      guideLead.pin &&
      ![...labelHoldsByTag].some((m) => m.includes(link.tag))
    ) {
      rowMismatches.push('Valid cabinet wire missing from printed wire labels.');
    }
    if (trace) {
      if ((trace.wireLength ?? null) !== savedLength)
        rowMismatches.push('3D trace length differs from saved wire length.');
    } else if (project.cabinet && !link.target.startsWith('controller:')) {
      rowMismatches.push('Cabinet wire missing from 3D inspection routes.');
    }

    rows.push({
      wireId: link.id,
      tag: link.tag,
      target: link.target,
      board: link.board,
      plug: link.plug,
      locked: isLocked(link),
      savedLength,
      inCutList: cutLen !== undefined,
      cutLength: cutLen ?? null,
      inHarnessPair: !!pair,
      inLabels: !!label,
      in3dTrace: !!trace,
      traceLength: trace?.wireLength ?? null,
      firmwareCheck: guideLead ? firmwareAction(guideLead) : 'Unresolved',
      mismatches: rowMismatches,
    });
    for (const msg of rowMismatches)
      globalMismatches.push(link.tag + ' (' + link.id + ') · ' + msg);
  }

  // Match cost-items.mts:836-841 wire scoping exactly (including loose controller vs cabinet replacement).
  const c = project.cabinet;
  const looseController = !c || (!c.source && !c.mount && !c.players);
  const scopedLinks = wiring.links.filter((l) =>
    scope === 'controller'
      ? l.target.startsWith('controller:')
      : looseController || !l.target.startsWith('controller:'),
  );
  const endsRow = costs.find((item) => item.id === 'wiring:ends');
  const wireRow = costs.find((item) => item.id === 'wiring:wire');
  if (scopedLinks.length) {
    if (!endsRow) {
      globalMismatches.push('Budget is missing wiring:ends row for active wires.');
    } else if (endsRow.quantity !== scopedLinks.length * 2) {
      globalMismatches.push(
        'Budget terminations (' +
          String(endsRow.quantity) +
          ') do not match 2 × scoped wires (' +
          String(scopedLinks.length * 2) +
          ').',
      );
    }
    let expectedInches = 0;
    let unknown = false;
    for (const link of scopedLinks) {
      const len = wireLength(link);
      if (len !== null) expectedInches += len;
      else {
        const est = estimateHarness(link, wiring, panels);
        if (est === null) unknown = true;
        else expectedInches += est;
      }
    }
    const expectedFeet = unknown ? null : expectedInches / 12;
    if (!wireRow) {
      globalMismatches.push('Budget is missing wiring:wire row for active wires.');
    } else if (
      expectedFeet === null
        ? wireRow.quantity !== null
        : wireRow.quantity === null || Math.abs(wireRow.quantity - expectedFeet) > 1e-6
    ) {
      globalMismatches.push(
        'Budget wire feet (' +
          String(wireRow.quantity) +
          ') does not match expected (' +
          String(expectedFeet) +
          ').',
      );
    }
  }

  return {
    costRevision: rev,
    wireCount: wiring.links.length,
    terminationEnds: typeof endsRow?.quantity === 'number' ? endsRow.quantity : 0,
    wireFeet: typeof wireRow?.quantity === 'number' ? wireRow.quantity : null,
    rows,
    mismatches: globalMismatches,
    allConsistent: globalMismatches.length === 0,
    firmwareModified: false,
  };
}

export interface ReplacementImpact {
  groupId: string;
  fromBoardId: string;
  toBoardId: string;
  remapped: Link[];
  preservedLocked: Link[];
  heldLinks: Link[];
  held: string[];
  unaffectedWireIds: string[];
  firmwareModified: false;
}

/**
 * Preview replacing an encoder for a target group without mutating saved state
 * or live encoder firmware. Scopes strictly by target group and preserves locked,
 * manual, measured, and sibling-group leads.
 */
export function previewEncoderReplacement(
  current: Wiring,
  panels: WirePanel[],
  choices: WireChoice[],
  groupId: string,
  fromBoardId: string,
  toBoardId: string,
): ReplacementImpact {
  const targetGroup = wireGroups(panels).find((g) => g.id === groupId);
  const groupTargets = new Set(targetGroup?.targets.map((t) => t.id) ?? []);
  const proposal = proposeWiring(current, panels, choices);
  const currentById = new Map(current.links.map((l) => [l.id, l]));
  const nextById = new Map(proposal.wiring.links.map((l) => [l.id, l]));

  const remapped: Link[] = [];
  const preservedLocked: Link[] = [];
  const heldLinks: Link[] = [];
  const unaffectedWireIds: string[] = [];

  for (const prev of current.links) {
    const next = nextById.get(prev.id);
    const inTargetGroup = groupTargets.has(prev.target);
    if (!inTargetGroup || prev.board !== fromBoardId) {
      if (next && JSON.stringify(next) === JSON.stringify(prev)) {
        unaffectedWireIds.push(prev.id);
      }
      continue;
    }
    if (isLocked(prev)) {
      preservedLocked.push(prev);
    } else if (next?.board === toBoardId) {
      remapped.push(next);
    } else {
      heldLinks.push(prev);
    }
  }
  for (const next of proposal.wiring.links) {
    if (!currentById.has(next.id) && groupTargets.has(next.target) && next.board === toBoardId) {
      remapped.push(next);
    }
  }

  return {
    groupId,
    fromBoardId,
    toBoardId,
    remapped,
    preservedLocked,
    heldLinks,
    held: proposal.holds,
    unaffectedWireIds,
    firmwareModified: false,
  };
}
