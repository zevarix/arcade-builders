import type { Bounds3 } from './enclosure-geometry.mjs';
import { extent, inspectDock, type Check, type DockReport } from './dock-checks.mjs';
import {
  activeConfiguration,
  dockConfigurations,
  evaluateRacingCompatibility,
  selectConfiguration,
} from './dock-config-model.mjs';
import {
  faces,
  prune,
  sourceOf,
  validateDock,
  type Box,
  type Dock,
  type Receiver,
  type Slot,
  type Source,
} from './dock-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import { disconnectRevision, mismatchedEnds } from './controller-hardware-model.mjs';
import type { Wiring } from './wire-model.mjs';

export type SwapCheckCategory =
  | 'seated-fit'
  | 'locator-contact'
  | 'latch-release'
  | 'connector-access'
  | 'outgoing-removal'
  | 'incoming-insertion'
  | 'service-access'
  | 'racing-mount'
  | 'missing-measurement';

export interface SwapDiagnostic {
  category: SwapCheckCategory;
  status: 'conflict' | 'unknown';
  slotId: string;
  slotLabel: string;
  side: string;
  detail: string;
  gap: number | null;
  required: number | null;
}

export interface SwapSlotSummary {
  slotId: string;
  label: string;
  sourceLabel: string;
  digest: string;
  cable: Slot['cable'];
  removalFace: string;
  removalDistance: number | null;
}

export interface SwapPreview {
  fromConfigId: string;
  fromLabel: string;
  toConfigId: string;
  toLabel: string;
  verdict: 'ready-for-trial' | 'blocked-conflict' | 'incomplete-unknown';
  canApply: boolean;
  conflicts: SwapDiagnostic[];
  unknowns: SwapDiagnostic[];
  affectedSides: string[];
  outgoingSlots: SwapSlotSummary[];
  incomingSlots: SwapSlotSummary[];
  unchangedSlots: SwapSlotSummary[];
  candidateReport: DockReport;
  candidateDock: Dock;
}

const epsilon = 1e-9;

function summarizeSlot(dock: Dock, slot: Slot): SwapSlotSummary {
  return {
    slotId: slot.id,
    label: slot.label,
    sourceLabel: sourceOf(dock, slot).label,
    digest: slot.digest,
    cable: slot.cable,
    removalFace: slot.path?.face ?? 'unknown',
    removalDistance: slot.path?.distance ?? null,
  };
}

function accessBoxReceiverChecks(
  box: Box,
  receiver: Receiver,
  kind: 'release' | 'connector',
  slot: Slot,
): SwapDiagnostic[] {
  const b: Bounds3 = extent(box);
  const category: SwapCheckCategory = kind === 'release' ? 'latch-release' : 'connector-access';
  const name = kind === 'release' ? 'Release access' : 'Connector finger space';
  const out: SwapDiagnostic[] = [];
  const checkLimit = (side: string, gap: number | null) => {
    if (gap === null) {
      out.push({
        category: 'missing-measurement',
        status: 'unknown',
        slotId: slot.id,
        slotLabel: slot.label,
        side,
        detail: name + ' cannot be verified against unknown receiver ' + side.toLowerCase() + '.',
        gap: null,
        required: 0,
      });
    } else if (gap + epsilon < 0) {
      out.push({
        category,
        status: 'conflict',
        slotId: slot.id,
        slotLabel: slot.label,
        side,
        detail:
          name +
          ' extends ' +
          Math.abs(gap).toFixed(2) +
          ' in beyond receiver ' +
          side.toLowerCase() +
          ' boundary.',
        gap,
        required: 0,
      });
    }
  };
  // Check enclosed side/rear/bottom receiver walls honestly without treating unknown loss as 0
  // and without blocking open front/top hand approach into the dock opening.
  checkLimit('Left', receiver.loss.left === null ? null : b.min.x - receiver.loss.left);
  checkLimit(
    'Right',
    receiver.width === null || receiver.loss.right === null
      ? null
      : receiver.width - receiver.loss.right - b.max.x,
  );
  checkLimit('Rear', receiver.loss.rear === null ? null : b.min.y - receiver.loss.rear);
  checkLimit('Bottom', receiver.loss.bottom === null ? null : b.min.z - receiver.loss.bottom);
  return out;
}

function classifyAccessCheck(
  entry: Check,
  slot: Slot,
): { category: SwapCheckCategory; side: string; detail: string } {
  const lower = entry.name.toLowerCase();
  if (lower.includes('retention') || lower.includes('release')) {
    return {
      category: 'latch-release',
      side: entry.name,
      detail:
        entry.status === 'conflict'
          ? entry.name +
            (entry.gap !== null
              ? ' blocked by ' + Math.abs(entry.gap).toFixed(2) + ' in.'
              : ' does not engage.')
          : entry.name + ' is unmeasured or unknown.',
    };
  }
  return {
    category: 'connector-access',
    side: entry.name,
    detail:
      entry.status === 'conflict'
        ? entry.name +
          (entry.gap !== null
            ? ' blocked by ' + Math.abs(entry.gap).toFixed(2) + ' in.'
            : ' has a conflict.')
        : entry.name + ' is unmeasured or unknown (slot ' + slot.label + ').',
  };
}

function inspectSlotWiringCompatibility(
  dock: Dock,
  slot: Slot,
  wiring: Wiring | undefined,
  cabinetId: string | undefined,
  diagnostics: SwapDiagnostic[],
) {
  if (!wiring || !cabinetId) return;
  const enc = sourceOf(dock, slot);
  const panelPrefix = ['dock', cabinetId, dock.id, slot.id, enc.id].join(':') + ':';
  const links = wiring.links.filter((l) => l.target.startsWith(panelPrefix));
  if (!links.length) return;
  if (slot.cable === 'absent') {
    diagnostics.push({
      category: 'connector-access',
      status: 'conflict',
      slotId: slot.id,
      slotLabel: slot.label,
      side: 'Cable',
      detail: 'Slot marks cable absent while ' + links.length + ' wired harness leads exist.',
      gap: null,
      required: null,
    });
  }
  const norm = (s: string) => s.trim().toUpperCase();
  const plugKeys = new Set(links.map((l) => norm(l.plug)).filter(Boolean));
  if (!plugKeys.size) {
    diagnostics.push({
      category: 'connector-access',
      status: 'unknown',
      slotId: slot.id,
      slotLabel: slot.label,
      side: 'Connector plug',
      detail: 'Removable plug label is not recorded for this slot harness.',
      gap: null,
      required: null,
    });
  } else if (plugKeys.size > 1) {
    diagnostics.push({
      category: 'connector-access',
      status: 'conflict',
      slotId: slot.id,
      slotLabel: slot.label,
      side: 'Connector plug',
      detail: 'Detachable slot harness uses multiple distinct plug labels.',
      gap: null,
      required: null,
    });
  }
  // Check plug and encoder isolation against active sibling slots in the same configuration
  const siblingPrefixes = dock.slots
    .filter((other) => other.id !== slot.id)
    .map(
      (other) => ['dock', cabinetId, dock.id, other.id, sourceOf(dock, other).id].join(':') + ':',
    );
  const siblingLinks = wiring.links.filter((l) =>
    siblingPrefixes.some((prefix) => l.target.startsWith(prefix)),
  );
  const slotBoards = new Set(links.map((l) => l.board).filter(Boolean));
  if (siblingLinks.some((l) => slotBoards.has(l.board))) {
    diagnostics.push({
      category: 'connector-access',
      status: 'conflict',
      slotId: slot.id,
      slotLabel: slot.label,
      side: 'Encoder isolation',
      detail: 'Detachable slot shares an encoder with another active slot in this configuration.',
      gap: null,
      required: null,
    });
  }
  if (siblingLinks.some((l) => plugKeys.has(norm(l.plug)))) {
    diagnostics.push({
      category: 'connector-access',
      status: 'conflict',
      slotId: slot.id,
      slotLabel: slot.label,
      side: 'Connector plug',
      detail: 'Detachable slot shares a plug label with another active slot in this configuration.',
      gap: null,
      required: null,
    });
  }
  for (const link of links) {
    if (link.disconnect) {
      const d = link.disconnect;
      if (mismatchedEnds(d) || d.adapter === 'Needed') {
        diagnostics.push({
          category: 'connector-access',
          status: 'conflict',
          slotId: slot.id,
          slotLabel: slot.label,
          side: 'Connector ' + link.tag,
          detail:
            link.tag +
            ' switch connector (' +
            d.blade +
            ' to ' +
            d.socket +
            ') is incompatible or requires an adapter.',
          gap: null,
          required: null,
        });
      } else if (d.revision !== disconnectRevision(link)) {
        diagnostics.push({
          category: 'connector-access',
          status: 'unknown',
          slotId: slot.id,
          slotLabel: slot.label,
          side: 'Connector ' + link.tag,
          detail: link.tag + ' disconnect record is stale after wiring edit; recheck connector.',
          gap: null,
          required: null,
        });
      } else if (
        d.blade === 'unknown' ||
        d.socket === 'unknown' ||
        d.blade === 'Other' ||
        d.socket === 'Other' ||
        d.adapter === 'unknown'
      ) {
        diagnostics.push({
          category: 'connector-access',
          status: 'unknown',
          slotId: slot.id,
          slotLabel: slot.label,
          side: 'Connector ' + link.tag,
          detail: link.tag + ' switch disconnect blade, socket or adapter is unknown.',
          gap: null,
          required: null,
        });
      }
    }
    if (slot.cable === 'connected' && slot.path) {
      if (link.slack === null) {
        diagnostics.push({
          category: 'outgoing-removal',
          status: 'unknown',
          slotId: slot.id,
          slotLabel: slot.label,
          side: 'Removal cable ' + slot.path.face,
          detail: link.tag + ' service slack is unmeasured for connected removal travel.',
          gap: null,
          required: slot.path.distance,
        });
      } else if (link.slack + epsilon < slot.path.distance) {
        diagnostics.push({
          category: 'outgoing-removal',
          status: 'conflict',
          slotId: slot.id,
          slotLabel: slot.label,
          side: 'Removal cable ' + slot.path.face,
          detail:
            link.tag +
            ' service slack (' +
            link.slack.toFixed(2) +
            ' in) is shorter than removal travel (' +
            slot.path.distance.toFixed(2) +
            ' in).',
          gap: link.slack - slot.path.distance,
          required: slot.path.distance,
        });
      }
    }
  }
}

function evaluateSwap(
  currentDock: Dock,
  candidateDock: Dock,
  fromConfigId: string,
  fromLabel: string,
  toConfigId: string,
  toLabel: string,
  wiring?: Wiring,
  cabinetId?: string,
): SwapPreview {
  const currentReport = inspectDock(currentDock);
  const candidateReport = inspectDock(candidateDock);
  const diagnostics: SwapDiagnostic[] = [];

  const currentById = new Map(currentDock.slots.map((s) => [s.id, s]));
  const candidateById = new Map(candidateDock.slots.map((s) => [s.id, s]));

  const outgoingSlots: SwapSlotSummary[] = [];
  const incomingSlots: SwapSlotSummary[] = [];
  const unchangedSlots: SwapSlotSummary[] = [];

  for (const slot of currentDock.slots) {
    const next = candidateById.get(slot.id);
    if (!next || canonicalJson(next) !== canonicalJson(slot))
      outgoingSlots.push(summarizeSlot(currentDock, slot));
    else unchangedSlots.push(summarizeSlot(currentDock, slot));
  }
  for (const slot of candidateDock.slots) {
    const prev = currentById.get(slot.id);
    if (!prev || canonicalJson(prev) !== canonicalJson(slot))
      incomingSlots.push(summarizeSlot(candidateDock, slot));
  }

  // 1. Outgoing unplugging & removal travel checks on every slot being removed
  for (const out of outgoingSlots) {
    const slot = currentById.get(out.slotId);
    const report = currentReport.slots.find((s) => s.id === out.slotId);
    if (!slot || !report) continue;
    if (report.exit.status === 'conflict' || report.exit.status === 'unknown') {
      diagnostics.push({
        category: 'outgoing-removal',
        status: report.exit.status,
        slotId: slot.id,
        slotLabel: slot.label,
        side: slot.path?.face ? slot.path.face.toUpperCase() + ' exit' : 'Removal path',
        detail:
          report.exit.status === 'conflict'
            ? 'Outgoing removal travel does not clear ' + report.exit.name.toLowerCase() + '.'
            : 'Outgoing removal direction or travel distance is unmeasured.',
        gap: report.exit.gap,
        required: report.exit.required,
      });
    }
    for (const p of report.path) {
      if (p.status !== 'conflict' && p.status !== 'unknown') continue;
      diagnostics.push({
        category: 'outgoing-removal',
        status: p.status,
        slotId: slot.id,
        slotLabel: slot.label,
        side: p.name,
        detail:
          p.status === 'conflict'
            ? 'Outgoing removal path hits ' +
              p.name +
              (p.gap !== null ? ' by ' + Math.abs(p.gap).toFixed(2) + ' in.' : '.')
            : 'Outgoing removal clearance for ' + p.name + ' is unknown.',
        gap: p.gap,
        required: p.required,
      });
    }
    if (slot.cable === 'unknown') {
      diagnostics.push({
        category: 'outgoing-removal',
        status: 'unknown',
        slotId: slot.id,
        slotLabel: slot.label,
        side: 'Cable unplugging',
        detail: 'Outgoing cable handling during removal is unknown (unplug vs connected).',
        gap: null,
        required: null,
      });
    }
    inspectSlotWiringCompatibility(currentDock, slot, wiring, cabinetId, diagnostics);
  }

  // 2. Candidate seated fit, tolerances, locators, contacts, latch/release, connector, insertion travel, service
  for (const report of candidateReport.slots) {
    const slot = candidateById.get(report.id);
    if (!slot) continue;

    // 6-face seated receiver fit & tolerances
    for (const face of faces) {
      const sideCheck = report.sides[face];
      if (sideCheck.status === 'conflict') {
        const deficit = sideCheck.gap !== null ? (sideCheck.required ?? 0) - sideCheck.gap : null;
        diagnostics.push({
          category: 'seated-fit',
          status: 'conflict',
          slotId: slot.id,
          slotLabel: slot.label,
          side: sideCheck.name,
          detail:
            slot.label +
            ' conflicts on ' +
            sideCheck.name +
            ' side' +
            (deficit !== null ? ' by ' + deficit.toFixed(2) + ' in.' : '.'),
          gap: sideCheck.gap,
          required: sideCheck.required,
        });
      } else if (sideCheck.status === 'unknown') {
        diagnostics.push({
          category: 'missing-measurement',
          status: 'unknown',
          slotId: slot.id,
          slotLabel: slot.label,
          side: sideCheck.name,
          detail: slot.label + ' ' + sideCheck.name + ' side clearance or tolerance is unknown.',
          gap: sideCheck.gap,
          required: sideCheck.required,
        });
      }
    }

    // Seated collisions against sibling slots and fixed obstacles
    for (const s of report.seated) {
      if (s.status === 'conflict') {
        const deficit = s.gap !== null ? (s.required ?? 0) - s.gap : null;
        diagnostics.push({
          category: 'seated-fit',
          status: 'conflict',
          slotId: slot.id,
          slotLabel: slot.label,
          side: s.name,
          detail:
            slot.label +
            ' collides with ' +
            s.name +
            (deficit !== null ? ' by ' + deficit.toFixed(2) + ' in.' : '.'),
          gap: s.gap,
          required: s.required,
        });
      } else if (s.status === 'unknown') {
        diagnostics.push({
          category: 'missing-measurement',
          status: 'unknown',
          slotId: slot.id,
          slotLabel: slot.label,
          side: s.name,
          detail: 'Seated spacing between ' + slot.label + ' and ' + s.name + ' is unknown.',
          gap: s.gap,
          required: s.required,
        });
      }
    }

    // Locators & hard support contacts
    if (report.support.status === 'conflict' || report.support.status === 'unknown') {
      diagnostics.push({
        category: 'locator-contact',
        status: report.support.status,
        slotId: slot.id,
        slotLabel: slot.label,
        side: 'Bottom support',
        detail:
          report.support.status === 'conflict'
            ? 'Rigid shelf support planes do not meet or overlap.'
            : 'Rigid shelf support contact is unmeasured.',
        gap: report.support.gap,
        required: 0,
      });
    }
    if (report.locator.status === 'conflict' || report.locator.status === 'unknown') {
      diagnostics.push({
        category: 'locator-contact',
        status: report.locator.status,
        slotId: slot.id,
        slotLabel: slot.label,
        side: 'Locating face',
        detail:
          report.locator.status === 'conflict'
            ? 'Locating face contact planes do not meet or overlap.'
            : 'Locating face contact is unmeasured.',
        gap: report.locator.gap,
        required: 0,
      });
    }

    // Latch retention, release box & connector finger space
    for (const acc of report.access) {
      if (acc.status !== 'conflict' && acc.status !== 'unknown') continue;
      const mapped = classifyAccessCheck(acc, slot);
      diagnostics.push({
        category: mapped.category,
        status: acc.status,
        slotId: slot.id,
        slotLabel: slot.label,
        side: mapped.side,
        detail: mapped.detail,
        gap: acc.gap,
        required: acc.required,
      });
    }
    if (slot.release) {
      diagnostics.push(
        ...accessBoxReceiverChecks(slot.release, candidateDock.receiver, 'release', slot),
      );
    }
    if (slot.connector) {
      diagnostics.push(
        ...accessBoxReceiverChecks(slot.connector, candidateDock.receiver, 'connector', slot),
      );
    }

    // Incoming insertion travel (reverse of removal path) — only for slots actually entering/moving
    if (incomingSlots.some((s) => s.slotId === slot.id)) {
      if (report.exit.status === 'conflict' || report.exit.status === 'unknown') {
        diagnostics.push({
          category: 'incoming-insertion',
          status: report.exit.status,
          slotId: slot.id,
          slotLabel: slot.label,
          side: slot.path?.face ? slot.path.face.toUpperCase() + ' entry' : 'Insertion path',
          detail:
            report.exit.status === 'conflict'
              ? 'Incoming insertion path does not clear ' + report.exit.name.toLowerCase() + '.'
              : 'Incoming insertion direction or travel distance is unmeasured.',
          gap: report.exit.gap,
          required: report.exit.required,
        });
      }
      for (const p of report.path) {
        if (p.status !== 'conflict' && p.status !== 'unknown') continue;
        diagnostics.push({
          category: 'incoming-insertion',
          status: p.status,
          slotId: slot.id,
          slotLabel: slot.label,
          side: p.name,
          detail:
            p.status === 'conflict'
              ? 'Incoming insertion path hits ' +
                p.name +
                (p.gap !== null ? ' by ' + Math.abs(p.gap).toFixed(2) + ' in.' : '.')
              : 'Incoming insertion clearance for ' + p.name + ' is unknown.',
          gap: p.gap,
          required: p.required,
        });
      }
    }

    // Service & lid travel checks
    for (const sv of report.service) {
      if (sv.status !== 'conflict') continue;
      diagnostics.push({
        category: 'service-access',
        status: 'conflict',
        slotId: slot.id,
        slotLabel: slot.label,
        side: sv.name,
        detail: 'Service / lid access conflicts at ' + sv.name + '.',
        gap: sv.gap,
        required: sv.required,
      });
    }

    // Explicit missing measurement items from enclosure/receiver
    for (const item of report.missing) {
      diagnostics.push({
        category: 'missing-measurement',
        status: 'unknown',
        slotId: slot.id,
        slotLabel: slot.label,
        side: item,
        detail: slot.label + ' missing measurement: ' + item + '.',
        gap: null,
        required: null,
      });
    }

    inspectSlotWiringCompatibility(candidateDock, slot, wiring, cabinetId, diagnostics);
  }

  // 3. Re-verify racing mount constraints if target configuration is racing.
  //    The racing gate strictly blocks activation until every required measurement is verified.
  const targetCfg = dockConfigurations(candidateDock).find((c) => c.id === toConfigId);
  if (targetCfg?.kind === 'racing') {
    if (!targetCfg.racing) {
      diagnostics.push({
        category: 'racing-mount',
        status: 'conflict',
        slotId: targetCfg.slots[0]?.id ?? targetCfg.id,
        slotLabel: targetCfg.label,
        side: 'Racing mount',
        detail: 'Racing configuration is missing measured wheel and pedal mounting specifications.',
        gap: null,
        required: null,
      });
    } else {
      const raceCompat = evaluateRacingCompatibility(candidateDock.receiver, targetCfg.racing);
      for (const check of [...raceCompat.conflicts, ...raceCompat.unknowns]) {
        diagnostics.push({
          category: 'racing-mount',
          status: 'conflict',
          slotId: targetCfg.slots[0]?.id ?? targetCfg.id,
          slotLabel: targetCfg.label,
          side: check.side,
          detail: check.detail,
          gap:
            check.available !== null && check.required !== null
              ? check.available - check.required
              : null,
          required: check.required,
        });
      }
    }
  }

  const conflicts = diagnostics.filter((d) => d.status === 'conflict');
  const unknowns = diagnostics.filter((d) => d.status === 'unknown');
  const affectedSides = [...new Set([...conflicts, ...unknowns].map((d) => d.side))];
  const verdict: SwapPreview['verdict'] = conflicts.length
    ? 'blocked-conflict'
    : unknowns.length
      ? 'incomplete-unknown'
      : 'ready-for-trial';

  return {
    fromConfigId,
    fromLabel,
    toConfigId,
    toLabel,
    verdict,
    canApply: conflicts.length === 0,
    conflicts,
    unknowns,
    affectedSides,
    outgoingSlots,
    incomingSlots,
    unchangedSlots,
    candidateReport,
    candidateDock,
  };
}

/**
 * Preview switching from the currently active configuration to another saved
 * configuration without mutating the dock, active hardware, sibling sticks, or wiring.
 */
export async function previewConfigurationSwap(
  dock: Dock,
  targetConfigId: string,
  wiring?: Wiring,
  cabinetId?: string,
): Promise<SwapPreview> {
  const from = activeConfiguration(dock);
  const to = dockConfigurations(dock).find((c) => c.id === targetConfigId);
  if (!to) throw Error('Target dock configuration was not found.');
  const candidateDock = await selectConfiguration(dock, targetConfigId);
  return evaluateSwap(dock, candidateDock, from.id, from.label, to.id, to.label, wiring, cabinetId);
}

/**
 * Preview replacing a single slot with a candidate enclosure (and optional
 * placement/access overrides) while preserving the existing slot's measured
 * growth, path, support, locator, retention, cable and access boxes.
 */
export async function previewSlotSwap(
  dock: Dock,
  slotId: string,
  candidateSource: Source,
  overrides?: Partial<Omit<Slot, 'id' | 'digest'>>,
  wiring?: Wiring,
  cabinetId?: string,
): Promise<SwapPreview> {
  const currentSlot = dock.slots.find((s) => s.id === slotId);
  if (!currentSlot) throw Error('Select a slot first.');
  const slots = dock.slots.map((s) =>
    s.id === slotId
      ? {
          ...structuredClone(s),
          ...(overrides ? structuredClone(overrides) : {}),
          id: s.id,
          digest: candidateSource.digest,
        }
      : s,
  );
  const sources = dock.sources.some((s) => s.digest === candidateSource.digest)
    ? dock.sources
    : [...dock.sources, candidateSource];
  const updated: Dock =
    dock.schemaVersion === 2 && dock.configurations
      ? {
          ...dock,
          slots,
          sources,
          configurations: dock.configurations.map((c) =>
            c.id === dock.activeConfigurationId ? { ...c, slots } : c,
          ),
        }
      : { ...dock, slots, sources };
  const candidateDock = await validateDock(prune(updated));
  const active = activeConfiguration(dock);
  return evaluateSwap(
    dock,
    candidateDock,
    active.id,
    active.label,
    active.id,
    active.label + ' · Replace ' + currentSlot.label,
    wiring,
    cabinetId,
  );
}
