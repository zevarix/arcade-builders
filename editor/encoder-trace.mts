// Removable-module end-to-end wiring trace, independent removal-order verification,
// and Fight <-> Twin-stick module swap wiring recovery (#787).

import type { ArtProject } from './art-model.mjs';
import { inspectionRoutes } from './assembly-inspect-model.mjs';
import { wireGroups } from './auto-wire-model.mjs';
import { activeConfiguration } from './dock-config-model.mjs';
import {
  snapshotActiveConfiguration,
  switchProjectConfiguration,
  type ConfigurationIdentitySnapshot,
} from './dock-restore.mjs';
import { ends } from './electronics-usb.mjs';
import { analyzeBoardPlacement, type BoardPlacementReview } from './encoder-placement.mjs';
import {
  detectEncoderProfileId,
  getEncoderCatalogMeta,
  type EncoderProfileId,
} from './encoder-profiles.mjs';
import {
  USB_OPTION_ID,
  contactOf,
  deriveGroupTerminalRequirements,
  groupEnclosureContext,
  harnessSocketWidth,
  metaHarnessOptions,
  targetRole,
  terminalWidthLabel,
} from './harness-reconcile.mjs';
import { encoderBoardMismatch } from './pcb-profile.mjs';
import {
  emptyWiring,
  isDormantTarget,
  wireLength,
  wirePanels,
  wiringChecks,
  type Link,
  type WirePanel,
} from './wire-model.mjs';

export interface ConnectorMatingHalves {
  readonly stage:
    'switch-terminal' | 'lever-adapter' | 'board-header' | 'usb-disconnect' | 'usb-host';
  readonly boundary: 'internal-switch-wiring' | 'usb-disconnect-boundary';
  readonly label: string;
  readonly sideA: string;
  readonly sideB: string;
  readonly unplugDuringRemoval: boolean;
  readonly verified: boolean;
  readonly note: string;
}

export interface ControlEndToEndTrace {
  readonly partId: string;
  readonly controlName: string;
  readonly controlKind: 'stick-direction' | 'button' | 'auxiliary' | 'other';
  readonly targetId: string;
  readonly wireId: string | null;
  readonly wireTag: string | null;
  readonly action: string;
  readonly boardId: string | null;
  readonly boardName: string;
  readonly boardPin: string;
  readonly boardGpio: string;
  readonly groundReturn: {
    readonly wireId: string | null;
    readonly wireTag: string | null;
    readonly chained: boolean;
    readonly viaWireTag: string | null;
    readonly ultimatePin: string;
    readonly isolatedToPlayer: boolean;
  };
  readonly plugLabel: string;
  readonly connectors: readonly ConnectorMatingHalves[];
  readonly internalWireLengthIn: number | null;
  readonly internalSlackIn: number | null;
  readonly issues: readonly string[];
}

export interface UsbDisconnectHop {
  readonly leadId: string;
  readonly label: string;
  readonly fromDevice: string;
  readonly fromPort: string;
  readonly toDevice: string;
  readonly toPort: string;
  readonly sideA: string;
  readonly sideB: string;
  readonly unplugHere: boolean;
  readonly slackIn: number | null;
  readonly cutIn: number | null;
  readonly connector: string;
}

export interface UsbDisconnectTrace {
  readonly hasDetachableBoundary: boolean;
  readonly removalCableMode: 'connected' | 'disconnected' | 'absent' | 'unknown' | 'not-docked';
  readonly unplugPoint: string;
  readonly distinctFromInternalWiring: true;
  readonly separationNote: string;
  readonly passThroughId: string | null;
  readonly hops: readonly UsbDisconnectHop[];
  readonly connectors: readonly ConnectorMatingHalves[];
  readonly removalTravelIn: number | null;
  readonly measuredUsbSlackIn: number | null;
  readonly slackStatus: 'sufficient' | 'insufficient' | 'unmeasured' | 'disconnect-before-lift';
  readonly pinchedOrUnknownRoutes: readonly string[];
  readonly checks: readonly string[];
}

export interface SiblingIsolationCheck {
  readonly siblingSlotId: string;
  readonly siblingPanelId: string;
  readonly siblingBoardId: string | null;
  readonly sharesBoard: boolean;
  readonly sharesPlug: boolean;
  readonly sharesGroundChain: boolean;
  readonly sharesUsbDisconnect: boolean;
  readonly isolated: boolean;
  readonly issues: readonly string[];
}

export interface RemovableModuleTrace {
  readonly slotId: string;
  readonly panelId: string;
  readonly panelName: string;
  readonly encoderId: string | null;
  readonly encoderName: string;
  readonly profileId: EncoderProfileId | null;
  readonly removalOrderTested: 'single' | 'p1-first' | 'p2-first';
  readonly buttonTraces: readonly ControlEndToEndTrace[];
  readonly joystickTraces: readonly ControlEndToEndTrace[];
  readonly allTraces: readonly ControlEndToEndTrace[];
  readonly usbDisconnect: UsbDisconnectTrace;
  readonly siblingIsolation: readonly SiblingIsolationCheck[];
  readonly zeroCrossPlayerGround: boolean;
  readonly siblingPreserved: boolean;
  readonly pinchedOrUnknownRoutes: readonly string[];
  readonly placementReview: BoardPlacementReview | null;
  readonly issues: readonly string[];
}

export interface RemovalOrderVerification {
  readonly p1First: readonly RemovableModuleTrace[];
  readonly p2First: readonly RemovableModuleTrace[];
  readonly allIsolated: boolean;
  readonly zeroCrossPlayerGround: boolean;
  readonly issues: readonly string[];
}

export interface ModuleSwapWiringVerification {
  readonly ok: boolean;
  readonly originalConfigId: string;
  readonly intermediateConfigId: string;
  readonly recoveredAssignments: boolean;
  readonly recoveredBoards: boolean;
  readonly recoveredMeta: boolean;
  readonly beforeSnapshot: ConfigurationIdentitySnapshot;
  readonly afterSnapshot: ConfigurationIdentitySnapshot;
  readonly intermediateProject: ArtProject;
  readonly restoredProject: ArtProject;
  readonly mismatches: readonly string[];
}

const key = (text: string): string => text.trim().toUpperCase();

function boardUsbPortDescription(profileId: EncoderProfileId | null): string {
  if (profileId === 'gp2040-pico-r3') return 'encoder USB Micro-B';
  if (
    profileId === 'brook-gen5-full' ||
    profileId === 'brook-gen5x-full' ||
    profileId === 'brook-gen5w-full'
  ) {
    return 'encoder USB-B';
  }
  return 'unverified encoder/breakout USB port';
}

function resolveTracePanel(
  project: ArtProject,
  slotIdOrOrder?:
    string | number | { readonly slotId?: string; readonly order?: 'p1-first' | 'p2-first' },
): {
  readonly panel: WirePanel;
  readonly slotId: string;
  readonly order: 'single' | 'p1-first' | 'p2-first';
} {
  const panels = wirePanels(project);
  const dockPanels = panels.filter((p) => p.id.startsWith('dock:'));
  const order: 'single' | 'p1-first' | 'p2-first' =
    typeof slotIdOrOrder === 'object' && slotIdOrOrder.order
      ? slotIdOrOrder.order
      : slotIdOrOrder === 'p1-first' || slotIdOrOrder === 'p2-first'
        ? slotIdOrOrder
        : 'single';
  const lookup =
    typeof slotIdOrOrder === 'object'
      ? slotIdOrOrder.slotId
      : slotIdOrOrder === 'p1-first'
        ? 0
        : slotIdOrOrder === 'p2-first'
          ? 1
          : slotIdOrOrder;

  let chosen: WirePanel | undefined;
  if (typeof lookup === 'number') {
    chosen = (dockPanels.length ? dockPanels : panels)[lookup];
  } else if (typeof lookup === 'string' && lookup.trim()) {
    const q = lookup.trim();
    chosen =
      panels.find((p) => p.id === q) ??
      dockPanels.find((p) => p.id.split(':')[3] === q) ??
      panels.find((p) => p.name.toLowerCase() === q.toLowerCase()) ??
      (q.toLowerCase() === 'p1'
        ? dockPanels[0]
        : q.toLowerCase() === 'p2'
          ? dockPanels[1]
          : undefined) ??
      panels.find((p) => q.startsWith(p.id + ':'));
  }
  const panel = chosen ?? dockPanels[0] ?? panels[0];
  if (!panel) throw Error('Project has no wiring panel to trace.');
  const slotId = panel.id.startsWith('dock:') ? (panel.id.split(':')[3] ?? panel.id) : panel.id;
  return { panel, slotId, order };
}

function viaChainTouches(
  start: Link,
  otherTargets: ReadonlySet<string>,
  otherBoards: ReadonlySet<string>,
  allLinksById: ReadonlyMap<string, Link>,
): boolean {
  if (!start.via) return false;
  const seen = new Set<string>([start.id]);
  let hop = allLinksById.get(start.via);
  while (hop && !seen.has(hop.id)) {
    seen.add(hop.id);
    if (otherTargets.has(hop.target) || (hop.board && otherBoards.has(hop.board))) return true;
    hop = hop.via ? allLinksById.get(hop.via) : undefined;
  }
  return false;
}

function viaChainNodeIds(
  links: readonly Link[],
  allLinksById: ReadonlyMap<string, Link>,
): Set<string> {
  const nodes = new Set<string>();
  for (const start of links) {
    if (!start.via) continue;
    const seen = new Set<string>([start.id]);
    let hop = allLinksById.get(start.via);
    while (hop && !seen.has(hop.id)) {
      seen.add(hop.id);
      nodes.add(hop.id);
      hop = hop.via ? allLinksById.get(hop.via) : undefined;
    }
  }
  return nodes;
}

function stripSlotFromProject(project: ArtProject, removedPanel: WirePanel): ArtProject {
  const cloned = structuredClone(project);
  const removedTargets = new Set(removedPanel.targets.map((t) => t.id));
  const removedBoardIds = new Set<string>();
  if (cloned.wiring) {
    for (const l of cloned.wiring.links) {
      if (removedTargets.has(l.target) && l.board) removedBoardIds.add(l.board);
    }
    for (const b of cloned.wiring.boards) {
      if (b.mount?.panel === removedPanel.id) removedBoardIds.add(b.id);
    }
    cloned.wiring = {
      boards: cloned.wiring.boards.filter((b) => !removedBoardIds.has(b.id)),
      links: cloned.wiring.links.filter((l) => !removedTargets.has(l.target)),
    };
  }
  const elec = cloned.cabinet?.electronics;
  if (elec) {
    const removedDeviceIds = new Set<string>();
    const panelPlugPart = 'panel:' + removedPanel.id;
    for (const d of elec.devices) {
      if (d.kind === 'plug' && d.part === panelPlugPart) removedDeviceIds.add(d.id);
      else if (
        d.kind === 'encoder' &&
        [...removedBoardIds].some((bid) => d.part === 'encoder:' + bid)
      ) {
        removedDeviceIds.add(d.id);
      }
    }
    elec.devices = elec.devices.filter((d) => !removedDeviceIds.has(d.id));
    elec.leads = elec.leads.filter(
      (l) => !removedDeviceIds.has(l.from) && !removedDeviceIds.has(l.to),
    );
  }
  return cloned;
}

function groundReturnIntact(trace: ControlEndToEndTrace | undefined): boolean {
  if (!trace) return false;
  const g = trace.groundReturn;
  return Boolean(
    g.wireId &&
    g.isolatedToPlayer &&
    g.ultimatePin !== 'Unassigned' &&
    g.ultimatePin !== 'Unresolved' &&
    !g.ultimatePin.startsWith('Broken') &&
    !g.ultimatePin.startsWith('Cyclic'),
  );
}

function verifySurvivingSlot(
  removedName: string,
  before: RemovableModuleTrace,
  after: RemovableModuleTrace,
): string[] {
  const failures: string[] = [];
  if (before.encoderId && after.encoderId !== before.encoderId) {
    failures.push(
      `Removing ${removedName} broke ${after.panelName}'s encoder assignment (${before.encoderId} -> ${after.encoderId ?? 'none'}).`,
    );
  }
  const beforeByTarget = new Map(before.allTraces.map((t) => [t.targetId, t] as const));
  let brokenSignals = 0;
  let brokenGrounds = 0;
  for (const tr of after.allTraces) {
    const prev = beforeByTarget.get(tr.targetId);
    const hadSignal = Boolean(prev?.wireId && prev.boardId && prev.boardPin !== 'Unassigned');
    const hasSignal = Boolean(tr.wireId && tr.boardId && tr.boardPin !== 'Unassigned');
    if (
      (hadSignal && !hasSignal) ||
      tr.issues.some((i) => /missing encoder board|missing board/i.test(i))
    ) {
      brokenSignals++;
    }
    if (
      (groundReturnIntact(prev) && !groundReturnIntact(tr)) ||
      tr.issues.some((i) => /missing board, terminal, or wire|cycle/i.test(i))
    ) {
      brokenGrounds++;
    }
  }
  if (brokenSignals > 0) {
    failures.push(
      `Removing ${removedName} broke ${brokenSignals} signal path(s) on ${after.panelName}.`,
    );
  }
  if (brokenGrounds > 0) {
    failures.push(
      `Removing ${removedName} broke ${brokenGrounds} ground return path(s) on ${after.panelName}.`,
    );
  }
  if (
    after.usbDisconnect.hops.length < before.usbDisconnect.hops.length ||
    after.usbDisconnect.checks.length > before.usbDisconnect.checks.length
  ) {
    failures.push(`Removing ${removedName} broke ${after.panelName}'s USB disconnect path.`);
  }
  return failures;
}

export function traceRemovableModule(
  project: ArtProject,
  slotIdOrOrder?:
    string | number | { readonly slotId?: string; readonly order?: 'p1-first' | 'p2-first' },
): RemovableModuleTrace {
  const panels = wirePanels(project);
  const wiring = project.wiring ?? emptyWiring();
  const { panel, slotId, order } = resolveTracePanel(project, slotIdOrOrder);
  const groups = wireGroups(panels);
  const group = groups.find((g) => g.panel.id === panel.id) ?? {
    id: panel.id,
    name: panel.name,
    panel,
    targets: panel.targets,
  };
  const ctx = groupEnclosureContext(project, panel.id);
  const reqs = deriveGroupTerminalRequirements(project, group);
  const reqByPart = new Map(reqs.map((r) => [r.partId, r] as const));

  const targetOwnerPanel = new Map<string, WirePanel>();
  for (const p of panels) for (const t of p.targets) targetOwnerPanel.set(t.id, p);

  const panelTargetIds = new Set(panel.targets.map((t) => t.id));
  const panelLinks = wiring.links.filter(
    (l) => !isDormantTarget(l.target, panels) && panelTargetIds.has(l.target),
  );
  const linkByTarget = new Map(panelLinks.map((l) => [l.target, l] as const));
  const allLinksById = new Map(wiring.links.map((l) => [l.id, l] as const));

  const signalLink = panelLinks.find((l) =>
    panel.targets.some((t) => t.id === l.target && t.kind === 'signal'),
  );
  const encoder = wiring.boards.find((b) => b.id === signalLink?.board) ?? null;
  const profileId = encoder ? detectEncoderProfileId(encoder) : null;
  const meta = encoder ? getEncoderCatalogMeta(encoder) : undefined;
  const harnessIds = metaHarnessOptions(meta);

  const issues: string[] = [];
  const pinchedOrUnknownRoutes: string[] = [];

  // Trace USB disconnect boundary from cabinet electronics + dock slot + encoder metadata.
  const isDocked = panel.id.startsWith('dock:');
  const removalMode: UsbDisconnectTrace['removalCableMode'] = isDocked
    ? (panel.removalCable ?? 'unknown')
    : 'not-docked';
  const plan = project.cabinet?.electronics;
  const usbLeads = plan?.leads.filter((l) => l.kind === 'usb') ?? [];
  const panelPlugPart = 'panel:' + panel.id;
  const panelPlugs =
    plan?.devices.filter((d) => d.kind === 'plug' && d.part === panelPlugPart) ?? [];
  const encoderDevs =
    encoder && plan
      ? plan.devices.filter((d) => d.kind === 'encoder' && d.part === 'encoder:' + encoder.id)
      : [];
  const plugDevice = panelPlugs.length === 1 ? panelPlugs[0] : undefined;
  const encoderDevice = encoderDevs.length === 1 ? encoderDevs[0] : undefined;

  const usbHops: UsbDisconnectHop[] = [];
  const usbChecks: string[] = [];
  const usbConnectors: ConnectorMatingHalves[] = [];
  const visitedUsbDevices = new Set<string>();
  let cursor = encoderDevice ?? plugDevice;
  while (plan && cursor && cursor.kind !== 'host') {
    if (visitedUsbDevices.has(cursor.id)) {
      usbChecks.push('USB cycle detected in Electronics.');
      break;
    }
    visitedUsbDevices.add(cursor.id);
    const incoming = usbLeads.filter((l) => l.to === cursor?.id);
    const lead = incoming[0];
    if (!lead || incoming.length !== 1) {
      usbChecks.push(
        incoming.length
          ? `Multiple USB inputs reach ${cursor.label}.`
          : `Missing upstream USB cable into ${cursor.label}.`,
      );
      break;
    }
    const fromDev = plan.devices.find((d) => d.id === lead.from);
    const sideA = [
      fromDev?.label ?? 'Open end',
      lead.fromPort,
      lead.usb ? ends[lead.usb.fromEnd] : 'unverified end',
    ]
      .filter(Boolean)
      .join(' · ');
    const sideB = [cursor.label, lead.toPort, lead.usb ? ends[lead.usb.toEnd] : 'unverified end']
      .filter(Boolean)
      .join(' · ');
    const isDisconnectPoint =
      cursor.id === plugDevice?.id ||
      fromDev?.id === plugDevice?.id ||
      lead.usb?.path === 'detachable' ||
      lead.usb?.path === 'panel';
    usbHops.unshift({
      leadId: lead.id,
      label: lead.label,
      fromDevice: fromDev?.label ?? 'Open end',
      fromPort: lead.fromPort,
      toDevice: cursor.label,
      toPort: lead.toPort,
      sideA,
      sideB,
      unplugHere:
        isDisconnectPoint && (fromDev?.id === plugDevice?.id || cursor.id === plugDevice?.id),
      slackIn: lead.slack,
      cutIn: lead.cut,
      connector: lead.connector || 'Connector unspecified',
    });
    if (lead.usb?.data !== 'data') {
      usbChecks.push(`${lead.label} · Confirm USB data capability.`);
    }
    if (lead.slack === null) {
      pinchedOrUnknownRoutes.push(`${lead.label} · USB service slack unmeasured.`);
    }
    cursor = fromDev;
  }

  const passThroughId = meta?.usbPassThroughId ?? null;
  if (usbHops.length > 0) {
    for (const hop of usbHops) {
      usbConnectors.push({
        stage: hop.unplugHere ? 'usb-disconnect' : 'usb-host',
        boundary: 'usb-disconnect-boundary',
        label: hop.label,
        sideA: hop.sideA,
        sideB: hop.sideB,
        unplugDuringRemoval: hop.unplugHere,
        verified: hop.connector !== 'Connector unspecified',
        note: hop.unplugHere
          ? 'Player-specific USB disconnect boundary — unplug here during stick removal.'
          : 'Upstream USB host/hub segment.',
      });
    }
  } else {
    const boardUsbPort = boardUsbPortDescription(profileId);
    const stickUsbSide =
      passThroughId === USB_OPTION_ID
        ? `Stick side: Neutrik NAUSB-W rear USB-A (reversible A/B insert) ↔ internal cable to ${boardUsbPort}`
        : encoder
          ? `Stick side: ${encoder.name} (${boardUsbPort})`
          : 'Stick side: Encoder USB port (unassigned)';
    const dockUsbSide =
      passThroughId === USB_OPTION_ID
        ? 'Dock/host side: Neutrik NAUSB-W front USB-B (reversible A/B insert) ↔ external host USB cable'
        : isDocked
          ? `Dock/host side: ${panel.name} detachable USB plug (record in Electronics)`
          : 'Host side: External USB data cable to host';
    usbConnectors.push({
      stage: 'usb-disconnect',
      boundary: 'usb-disconnect-boundary',
      label:
        passThroughId === USB_OPTION_ID
          ? 'Neutrik NAUSB-W USB feed-through'
          : 'Player USB disconnect',
      sideA: stickUsbSide,
      sideB: dockUsbSide,
      unplugDuringRemoval: isDocked,
      verified: false,
      note: isDocked
        ? 'Record the player-specific detachable USB plug and mating cables in Electronics.'
        : 'Standalone host USB cable boundary.',
    });
    if (isDocked) {
      pinchedOrUnknownRoutes.push(
        `${panel.name} · Detachable USB disconnect route is not yet recorded in Electronics.`,
      );
    }
  }

  const removalTravelIn = panel.removalTravel ?? ctx.slot?.path?.distance ?? null;
  const disconnectHop = usbHops.find((h) => h.unplugHere) ?? usbHops.at(-1);
  const measuredUsbSlackIn = disconnectHop?.slackIn ?? null;
  let slackStatus: UsbDisconnectTrace['slackStatus'];
  if (removalMode === 'disconnected') {
    slackStatus = 'disconnect-before-lift';
  } else if (removalMode === 'connected') {
    if (removalTravelIn !== null && measuredUsbSlackIn !== null) {
      slackStatus = measuredUsbSlackIn >= removalTravelIn ? 'sufficient' : 'insufficient';
      if (slackStatus === 'insufficient') {
        const msg = `${panel.name} · Measured USB slack (${measuredUsbSlackIn} in) is less than removal travel (${removalTravelIn} in) — pinch/strain risk.`;
        pinchedOrUnknownRoutes.push(msg);
        usbChecks.push(msg);
      }
    } else {
      slackStatus = 'unmeasured';
      pinchedOrUnknownRoutes.push(
        `${panel.name} · Cable stays connected during removal, but removal travel (${removalTravelIn ?? 'unknown'}) or USB slack (${measuredUsbSlackIn ?? 'unknown'}) is unmeasured.`,
      );
    }
  } else {
    slackStatus = 'unmeasured';
    if (isDocked) {
      pinchedOrUnknownRoutes.push(
        `${panel.name} · Removal cable handling is "${removalMode}"; verify disconnect or slack before lifting.`,
      );
    }
  }

  // Check 3D inspection routes for pinched sweep crossings or unknown coordinates.
  if (project.cabinet) {
    const inspected = inspectionRoutes(project.cabinet, 'in', wiring);
    for (const r of inspected.routes) {
      if (r.panel && r.panel !== panel.id) continue;
      for (const chk of r.checks) {
        if (/travel envelope|pinch|position unknown|underside unavailable/i.test(chk)) {
          const msg = `${r.title} · ${chk}`;
          if (!pinchedOrUnknownRoutes.includes(msg)) pinchedOrUnknownRoutes.push(msg);
        }
      }
    }
  }

  // Analyze 3D PCB placement if enclosure has an installed board.
  let placementReview: BoardPlacementReview | null = null;
  const primaryPlacement =
    (encoder?.mount?.placement
      ? ctx.installedBoards.find((b) => b.id === encoder.mount?.placement)
      : undefined) ?? ctx.installedBoards[0];
  if (ctx.enclosure && primaryPlacement) {
    placementReview = analyzeBoardPlacement(primaryPlacement, ctx.enclosure);
    for (const conflict of placementReview.conflicts) {
      pinchedOrUnknownRoutes.push(`3D placement · ${conflict.message}`);
    }
    if (encoder) {
      const identityStop = encoderBoardMismatch(encoder, primaryPlacement.profile, false);
      if (identityStop) {
        const msg = `3D placement · ${identityStop}`;
        pinchedOrUnknownRoutes.push(msg);
        issues.push(msg);
      }
    }
  }

  const unplugPoint =
    removalMode === 'disconnected'
      ? plugDevice
        ? `Unplug at ${plugDevice.label} (${disconnectHop?.connector ?? 'detachable USB plug'}) before lifting ${panel.name}.`
        : passThroughId === USB_OPTION_ID
          ? `Unplug external host cable at Neutrik NAUSB-W front receptacle on ${panel.name} before lifting.`
          : `Unplug player-specific USB disconnect on ${panel.name} before lifting.`
      : removalMode === 'connected'
        ? `USB cable stays attached through lift (${removalTravelIn !== null ? `${removalTravelIn} in travel` : 'travel unmeasured'}); unplug at ${plugDevice?.label ?? 'host/dock USB port'} only if removing completely.`
        : `Standalone / unrecorded USB disconnect (${passThroughId === USB_OPTION_ID ? 'Neutrik NAUSB-W front' : 'encoder USB port'}).`;

  const separationNote =
    'USB disconnect boundary is strictly separate from internal switch wiring: internal switch-to-encoder harness leads stay connected inside the removable module while only the player-specific USB connector is unplugged during removal.';

  const signalTargets = panel.targets.filter((t) => t.kind === 'signal');
  const signalTargetIds = new Set(signalTargets.map((t) => t.id));
  const panelSignalLinks = panelLinks.filter((l) => signalTargetIds.has(l.target));
  const myBoards = new Set(panelLinks.map((l) => l.board).filter(Boolean));
  if (encoder) myBoards.add(encoder.id);
  const unwiredDockPanel =
    isDocked && signalTargets.length > 0 && (!encoder || panelSignalLinks.length === 0);

  const siblingPanels = panels.filter((p) =>
    isDocked
      ? p.id.startsWith('dock:') && p.id !== panel.id
      : p.id !== panel.id && p.id !== 'controller',
  );
  const siblingBoardIds = new Set<string>();
  for (const sib of siblingPanels) {
    const sibTargetSet = new Set(sib.targets.map((t) => t.id));
    for (const l of wiring.links) {
      if (!isDormantTarget(l.target, panels) && sibTargetSet.has(l.target) && l.board) {
        siblingBoardIds.add(l.board);
      }
    }
  }

  // Trace every signal control (joystick directions + action/aux buttons).
  const allTraces: ControlEndToEndTrace[] = [];
  let zeroCrossPlayerGround = true;
  let brokenRefCount = 0;

  for (const target of signalTargets) {
    const link = linkByTarget.get(target.id);
    const board = link ? wiring.boards.find((b) => b.id === link.board) : undefined;
    const pin = link?.pin ? board?.terminals.find((t) => t.id === link.pin) : undefined;
    const cid = contactOf(target.id);
    const groundTargetId = `${cid}:ground`;
    const gLink = linkByTarget.get(groundTargetId);

    // Follow ground chain transitively with cycle guard to verify zero cross-player ground chain.
    let isolatedToPlayer = true;
    let ultimateGroundPin = 'Unassigned';
    let viaWireTag: string | null = null;
    let groundBroken = false;
    let groundCycle = false;
    if (gLink) {
      const seen = new Set<string>();
      let hop: Link | undefined = gLink;
      if (gLink.via) viaWireTag = allLinksById.get(gLink.via)?.tag ?? gLink.via;
      while (hop && !seen.has(hop.id)) {
        seen.add(hop.id);
        const hopPanel = targetOwnerPanel.get(hop.target);
        if (hopPanel && hopPanel.id !== panel.id) {
          isolatedToPlayer = false;
          zeroCrossPlayerGround = false;
        }
        if (hop.board && siblingBoardIds.has(hop.board)) {
          isolatedToPlayer = false;
          zeroCrossPlayerGround = false;
        }
        if (encoder && hop.board !== encoder.id) {
          isolatedToPlayer = false;
        }
        if (!hop.via) {
          const gBoard = wiring.boards.find((b) => b.id === hop?.board);
          const gPin = gBoard?.terminals.find((t) => t.id === hop?.pin);
          ultimateGroundPin = gPin
            ? `${gPin.label}${gPin.gpio ? ` (${gPin.gpio})` : ''}`
            : 'Unresolved';
          if (!gBoard || !gPin) groundBroken = true;
          break;
        }
        const nextHop = allLinksById.get(hop.via);
        if (!nextHop) {
          isolatedToPlayer = false;
          groundBroken = true;
          ultimateGroundPin = 'Broken via reference';
          break;
        }
        if (seen.has(nextHop.id)) {
          isolatedToPlayer = false;
          groundCycle = true;
          ultimateGroundPin = 'Cyclic via reference';
          break;
        }
        hop = nextHop;
      }
    }

    const req = reqByPart.get(target.part);
    const { socket, adapter } = harnessSocketWidth(req, harnessIds);
    const bladeText = link?.disconnect
      ? link.disconnect.blade
      : req
        ? terminalWidthLabel(req.terminalType)
        : 'unknown';
    const socketText = link?.disconnect ? link.disconnect.socket : socket;
    const adapterText = link?.disconnect ? link.disconnect.adapter : adapter;

    const connectors: ConnectorMatingHalves[] = [
      {
        stage: 'switch-terminal',
        boundary: 'internal-switch-wiring',
        label: `${target.name} switch terminal`,
        sideA: `${target.name} switch blade (${bladeText})`,
        sideB: `Internal harness socket (${socketText}${link?.plug ? `, plug ${link.plug}` : ''})`,
        unplugDuringRemoval: false,
        verified: bladeText !== 'unknown' && socketText !== 'unknown' && bladeText === socketText,
        note: 'Internal switch connection — stays mated inside the removable stick during removal.',
      },
    ];
    if (
      req?.role === 'lever-direction' &&
      (adapterText === 'Fitted' || harnessIds.includes('fa-187-to-5pin-lever-adapter'))
    ) {
      connectors.push({
        stage: 'lever-adapter',
        boundary: 'internal-switch-wiring',
        label: '.187"-to-5-pin lever conversion harness',
        sideA: '5-pin JST PH harness plug',
        sideB: '4× .187" lever microswitch tabs',
        unplugDuringRemoval: false,
        verified: req.terminalType === '.187-quick-disconnect',
        note: 'Lever-only inline conversion adapter inside the removable stick.',
      });
    }
    connectors.push({
      stage: 'board-header',
      boundary: 'internal-switch-wiring',
      label: `${board?.name ?? 'Encoder'} terminal`,
      sideA: link?.plug ? `Harness connector (${link.plug})` : 'Harness board-side end (unlabeled)',
      sideB: pin ? `${board?.name ?? 'Encoder'} · ${pin.label}` : 'Board terminal unassigned',
      unplugDuringRemoval: false,
      verified: pin?.status === 'available',
      note: 'Internal encoder termination — do not unplug for stick removal.',
    });
    connectors.push(...usbConnectors);

    const traceIssues: string[] = [];
    if (!link) traceIssues.push('Unassigned signal wire.');
    else if (!board) {
      traceIssues.push('Signal wire references a missing encoder board.');
      brokenRefCount++;
    } else if (!pin) {
      traceIssues.push('Signal wire terminal is unassigned or missing.');
    }
    if (!gLink) traceIssues.push('Missing ground return wire.');
    if (groundBroken) {
      traceIssues.push('Ground return references a missing board, terminal, or wire.');
      brokenRefCount++;
    }
    if (groundCycle) {
      traceIssues.push('Ground return chain contains a cycle.');
      brokenRefCount++;
    }
    if (!isolatedToPlayer) traceIssues.push('Ground return crosses player/panel boundary.');
    if (isDocked && link && !link.plug.trim()) {
      traceIssues.push('Missing detachable harness plug label.');
    }

    const controlKind: ControlEndToEndTrace['controlKind'] = /^(Up|Down|Left|Right)$/.test(
      target.label,
    )
      ? 'stick-direction'
      : req?.role === 'aux-button'
        ? 'auxiliary'
        : req?.role === 'action-button'
          ? 'button'
          : 'other';

    allTraces.push({
      partId: target.part,
      controlName: `${target.name} · ${target.label}`,
      controlKind,
      targetId: target.id,
      wireId: link?.id ?? null,
      wireTag: link?.tag ?? null,
      action: link?.action ?? targetRole(target),
      boardId: board?.id ?? null,
      boardName: board?.name ?? 'Unassigned',
      boardPin: pin?.label ?? 'Unassigned',
      boardGpio: pin?.gpio ?? '',
      groundReturn: {
        wireId: gLink?.id ?? null,
        wireTag: gLink?.tag ?? null,
        chained: Boolean(gLink?.via),
        viaWireTag,
        ultimatePin: ultimateGroundPin,
        isolatedToPlayer,
      },
      plugLabel: link?.plug ?? '',
      connectors,
      internalWireLengthIn: link ? wireLength(link) : null,
      internalSlackIn: link?.slack ?? null,
      issues: traceIssues,
    });
  }

  const missingDockGrounds =
    isDocked && panelSignalLinks.length > 0 && allTraces.every((t) => !t.groundReturn.wireId);

  // Verify sibling dock/player isolation (full board-ID sets, plugs, transitive ground chains, and USB plug).
  const myPlugs = new Set(panelLinks.map((l) => key(l.plug)).filter(Boolean));
  const myChainNodes = viaChainNodeIds(panelLinks, allLinksById);
  const siblingIsolation: SiblingIsolationCheck[] = siblingPanels.map((sib) => {
    const sibTargets = new Set(sib.targets.map((t) => t.id));
    const sibLinks = wiring.links.filter(
      (l) => !isDormantTarget(l.target, panels) && sibTargets.has(l.target),
    );
    const sibSig = sibLinks.find((l) =>
      sib.targets.some((t) => t.id === l.target && t.kind === 'signal'),
    );
    const sibBoardId = sibSig?.board ?? null;
    const sibBoards = new Set(sibLinks.map((l) => l.board).filter(Boolean));
    const sharesBoard = [...myBoards].some((id) => sibBoards.has(id));
    const sharesPlug = sibLinks.some((l) => {
      const p = key(l.plug);
      return Boolean(p && myPlugs.has(p));
    });
    const sibChainNodes = viaChainNodeIds(sibLinks, allLinksById);
    const sharesGroundChain =
      panelLinks.some((l) => viaChainTouches(l, sibTargets, sibBoards, allLinksById)) ||
      sibLinks.some((l) => viaChainTouches(l, panelTargetIds, myBoards, allLinksById)) ||
      [...myChainNodes].some((id) => sibChainNodes.has(id));
    const sibPlug = plan?.devices.find((d) => d.kind === 'plug' && d.part === 'panel:' + sib.id);
    const sharesUsbDisconnect = Boolean(
      plugDevice && sibPlug && (plugDevice.id === sibPlug.id || visitedUsbDevices.has(sibPlug.id)),
    );
    if (sharesGroundChain) zeroCrossPlayerGround = false;
    const sibIssues: string[] = [];
    if (unwiredDockPanel) {
      sibIssues.push(
        `${panel.name} has no assigned encoder or signal leads; isolation from ${sib.name} is unverified.`,
      );
    }
    if (missingDockGrounds) {
      sibIssues.push(`${panel.name} has wired signals without ground returns.`);
    }
    if (sharesBoard) sibIssues.push(`Shares encoder board with ${sib.name}.`);
    if (sharesPlug) sibIssues.push(`Shares harness plug label with ${sib.name}.`);
    if (sharesGroundChain) sibIssues.push(`Ground chain crosses into ${sib.name}.`);
    if (sharesUsbDisconnect) sibIssues.push(`Shares USB disconnect plug with ${sib.name}.`);
    return {
      siblingSlotId: sib.id.startsWith('dock:') ? (sib.id.split(':')[3] ?? sib.id) : sib.id,
      siblingPanelId: sib.id,
      siblingBoardId: sibBoardId,
      sharesBoard,
      sharesPlug,
      sharesGroundChain,
      sharesUsbDisconnect,
      isolated: sibIssues.length === 0,
      issues: sibIssues,
    };
  });

  if (unwiredDockPanel) {
    issues.push(
      `${panel.name} · Removable dock slot has ${signalTargets.length} signal control(s) with no wired encoder or signal leads.`,
    );
  }
  if (missingDockGrounds) {
    issues.push(`${panel.name} · Removable dock slot has signal leads with no ground return path.`);
  }
  if (brokenRefCount > 0) {
    issues.push(
      `${panel.name} · ${brokenRefCount} wire reference(s) point to a missing encoder board, terminal, or ground-chain wire.`,
    );
  }
  const siblingPreserved =
    !unwiredDockPanel &&
    !missingDockGrounds &&
    brokenRefCount === 0 &&
    siblingIsolation.every((s) => s.isolated);
  for (const s of siblingIsolation) {
    for (const msg of s.issues) if (!issues.includes(msg)) issues.push(msg);
  }
  for (const msg of usbChecks) if (!issues.includes(msg)) issues.push(msg);
  for (const c of wiringChecks(wiring, panels)) {
    if (c.level === 'conflict' && (!c.board || myBoards.has(c.board))) {
      if (!issues.includes(c.message)) issues.push(c.message);
    }
  }

  return {
    slotId,
    panelId: panel.id,
    panelName: panel.name,
    encoderId: encoder?.id ?? null,
    encoderName: encoder?.name ?? 'Unassigned',
    profileId,
    removalOrderTested: order,
    buttonTraces: allTraces.filter(
      (t) => t.controlKind === 'button' || t.controlKind === 'auxiliary',
    ),
    joystickTraces: allTraces.filter((t) => t.controlKind === 'stick-direction'),
    allTraces,
    usbDisconnect: {
      hasDetachableBoundary: isDocked,
      removalCableMode: removalMode,
      unplugPoint,
      distinctFromInternalWiring: true,
      separationNote,
      passThroughId,
      hops: usbHops,
      connectors: usbConnectors,
      removalTravelIn,
      measuredUsbSlackIn,
      slackStatus,
      pinchedOrUnknownRoutes,
      checks: usbChecks,
    },
    siblingIsolation,
    zeroCrossPlayerGround,
    siblingPreserved,
    pinchedOrUnknownRoutes,
    placementReview,
    issues,
  };
}

export function verifyRemovalOrders(project: ArtProject): RemovalOrderVerification {
  const panels = wirePanels(project);
  const dockPanels = panels.filter((p) => p.id.startsWith('dock:'));
  const targets = dockPanels.length ? dockPanels : panels.slice(0, 2);
  if (!targets.length) {
    return {
      p1First: [],
      p2First: [],
      allIsolated: false,
      zeroCrossPlayerGround: true,
      issues: ['Project has no wiring panel to verify removal order.'],
    };
  }

  const simulateOrder = (
    ordered: readonly WirePanel[],
    order: 'p1-first' | 'p2-first',
  ): { readonly traces: readonly RemovableModuleTrace[]; readonly failures: readonly string[] } => {
    const baselines = new Map(
      ordered.map((p) => [p.id, traceRemovableModule(project, { slotId: p.id, order })] as const),
    );
    const traces: RemovableModuleTrace[] = [];
    const failures: string[] = [];
    let working = project;
    const removedNames: string[] = [];
    for (let i = 0; i < ordered.length; i++) {
      const panel = ordered[i];
      if (!panel) continue;
      const base = baselines.get(panel.id);
      const traced =
        i === 0 && base ? base : traceRemovableModule(working, { slotId: panel.id, order });
      traces.push(traced);
      if (i > 0 && base) {
        failures.push(...verifySurvivingSlot(removedNames.join(' + '), base, traced));
      }
      if (i < ordered.length - 1) {
        working = stripSlotFromProject(working, panel);
        removedNames.push(panel.name);
      }
    }
    return { traces, failures };
  };

  const p1Run = simulateOrder(targets, 'p1-first');
  const p2Run = simulateOrder([...targets].reverse(), 'p2-first');
  const all = [...p1Run.traces, ...p2Run.traces];
  const simFailures = [...p1Run.failures, ...p2Run.failures];
  const zeroCrossPlayerGround = all.every((t) => t.zeroCrossPlayerGround);
  const issues = [...new Set([...all.flatMap((t) => t.issues), ...simFailures])];
  const allIsolated =
    simFailures.length === 0 &&
    all.every(
      (t) => t.siblingPreserved && t.zeroCrossPlayerGround && t.usbDisconnect.checks.length === 0,
    );
  return {
    p1First: p1Run.traces,
    p2First: p2Run.traces,
    allIsolated,
    zeroCrossPlayerGround,
    issues,
  };
}

export async function verifyModuleSwapWiring(
  project: ArtProject,
  swapTargetConfigId: string,
): Promise<ModuleSwapWiringVerification> {
  const dock = project.cabinet?.mount?.source;
  if (dock?.kind !== 'arcade-builders-dock') {
    throw Error('Module swap verification requires a docked cabinet.');
  }
  const originalConfigId = activeConfiguration(dock).id;
  const beforeSnapshot = snapshotActiveConfiguration(project);
  const beforeBoards = (project.wiring?.boards ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    profile: detectEncoderProfileId(b),
    meta: getEncoderCatalogMeta(b),
  }));
  const beforeLinks = structuredClone(
    (project.wiring?.links ?? []).filter((l) => beforeSnapshot.wireLinkIds.includes(l.id)),
  );

  const step1 = await switchProjectConfiguration(project, swapTargetConfigId);
  if (!step1.ok) {
    throw Error(
      `Swap to "${swapTargetConfigId}" blocked: ${step1.preview.conflicts.map((c) => c.detail).join('; ')}`,
    );
  }
  const step2 = await switchProjectConfiguration(step1.project, originalConfigId);
  if (!step2.ok) {
    throw Error(
      `Restore to "${originalConfigId}" blocked: ${step2.preview.conflicts.map((c) => c.detail).join('; ')}`,
    );
  }

  const afterSnapshot = snapshotActiveConfiguration(step2.project);
  const afterBoards = (step2.project.wiring?.boards ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    profile: detectEncoderProfileId(b),
    meta: getEncoderCatalogMeta(b),
  }));
  const afterLinks = (step2.project.wiring?.links ?? []).filter((l) =>
    afterSnapshot.wireLinkIds.includes(l.id),
  );

  const mismatches: string[] = [];
  if (JSON.stringify(beforeSnapshot) !== JSON.stringify(afterSnapshot)) {
    mismatches.push('Restored configuration snapshot differs from original.');
  }
  const recoveredAssignments = JSON.stringify(beforeLinks) === JSON.stringify(afterLinks);
  if (!recoveredAssignments) mismatches.push('Restored wire assignments differ from original.');
  const recoveredBoards =
    JSON.stringify(beforeBoards.map((b) => [b.id, b.name, b.profile])) ===
    JSON.stringify(afterBoards.map((b) => [b.id, b.name, b.profile]));
  if (!recoveredBoards) mismatches.push('Restored encoder board identities differ.');
  const recoveredMeta =
    JSON.stringify(beforeBoards.map((b) => b.meta ?? null)) ===
    JSON.stringify(afterBoards.map((b) => b.meta ?? null));
  if (!recoveredMeta) mismatches.push('Restored encoder catalog metadata differs.');

  return {
    ok: mismatches.length === 0,
    originalConfigId,
    intermediateConfigId: swapTargetConfigId,
    recoveredAssignments,
    recoveredBoards,
    recoveredMeta,
    beforeSnapshot,
    afterSnapshot,
    intermediateProject: step1.project,
    restoredProject: step2.project,
    mismatches,
  };
}
