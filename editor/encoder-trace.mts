// Removable-module end-to-end wiring trace, independent removal-order verification,
// and Fight <-> Twin-stick module swap wiring recovery (#787).

import type { ArtProject } from './art-model.mjs';
import { inspectionRoutes } from './assembly-inspect-model.mjs';
import { wireGroups, type WireGroup } from './auto-wire-model.mjs';
import { activeConfiguration } from './dock-config-model.mjs';
import {
  snapshotActiveConfiguration,
  switchProjectConfiguration,
  type ConfigurationIdentitySnapshot,
} from './dock-restore.mjs';
import { electronicsChecks, port as normalizePort } from './electronics-checks.mjs';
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
const pushUnique = (list: string[], msg: string): void => {
  if (!list.includes(msg)) list.push(msg);
};
const portKey = (dev: string, p: string): string => {
  const n = normalizePort(p);
  return dev && n ? `${dev}\0${n}` : '';
};
const slotIdOf = (g: WireGroup): string =>
  g.panel.id.startsWith('dock:') ? (g.panel.id.split(':')[3] ?? g.id) : g.id;
const matchesPlug = (d: { kind: string; part: string }, g: WireGroup, shared: boolean): boolean =>
  d.kind === 'plug' &&
  (d.part === 'panel:' + g.id || (!shared && d.part === 'panel:' + g.panel.id));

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

function resolveTraceGroup(
  panels: WirePanel[],
  groups: WireGroup[],
  slotIdOrOrder?:
    string | number | { readonly slotId?: string; readonly order?: 'p1-first' | 'p2-first' },
): {
  readonly group: WireGroup;
  readonly panel: WirePanel;
  readonly slotId: string;
  readonly order: 'single' | 'p1-first' | 'p2-first';
} {
  const dockGroups = groups.filter((g) => g.panel.id.startsWith('dock:'));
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
  const list = dockGroups.length ? dockGroups : groups;
  const toGroup = (p: WirePanel): WireGroup => ({
    id: p.id,
    name: p.name,
    panel: p,
    targets: p.targets,
  });
  let chosen: WireGroup | undefined;
  if (typeof lookup === 'number') {
    chosen = list[lookup];
  } else if (typeof lookup === 'string' && lookup.trim()) {
    const q = lookup.trim();
    const ql = q.toLowerCase();
    chosen =
      groups.find((g) => g.id === q) ??
      groups.find((g) => g.panel.id === q) ??
      dockGroups.find((g) => g.panel.id.split(':')[3] === q) ??
      groups.find((g) => g.name.toLowerCase() === ql || g.panel.name.toLowerCase() === ql) ??
      (ql === 'p1' ? list[0] : ql === 'p2' ? list[1] : undefined) ??
      groups.find((g) => q.startsWith(g.id + ':') || q.startsWith(g.panel.id + ':'));
    if (!chosen) {
      const p = panels.find((x) => x.id === q);
      if (p) chosen = toGroup(p);
    }
  }
  let group = chosen ?? list[0];
  if (!group) {
    const dockPanels = panels.filter((p) => p.id.startsWith('dock:'));
    const pList = dockPanels.length ? dockPanels : panels;
    const panel = (typeof lookup === 'number' ? pList[lookup] : undefined) ?? pList[0];
    if (!panel) throw Error('Project has no wiring panel to trace.');
    group = toGroup(panel);
  }
  return { group, panel: group.panel, slotId: slotIdOf(group), order };
}

function walkVia(links: readonly Link[], allLinksById: ReadonlyMap<string, Link>): Set<Link> {
  const nodes = new Set<Link>();
  for (const start of links) {
    if (!start.via) continue;
    const seen = new Set<string>([start.id]);
    let hop = allLinksById.get(start.via);
    while (hop && !seen.has(hop.id)) {
      seen.add(hop.id);
      nodes.add(hop);
      hop = hop.via ? allLinksById.get(hop.via) : undefined;
    }
  }
  return nodes;
}

const chainTouches = (
  nodes: ReadonlySet<Link>,
  otherTargets: ReadonlySet<string>,
  otherBoards: ReadonlySet<string>,
): boolean =>
  [...nodes].some((h) => otherTargets.has(h.target) || (h.board && otherBoards.has(h.board)));

function stripSlotFromProject(project: ArtProject, removedGroup: WireGroup): ArtProject {
  const cloned = structuredClone(project);
  const removedTargets = new Set(removedGroup.targets.map((t) => t.id));
  const removedBoardIds = new Set<string>();
  const shared = removedGroup.id !== removedGroup.panel.id;
  if (cloned.wiring) {
    for (const l of cloned.wiring.links) {
      if (removedTargets.has(l.target) && l.board) removedBoardIds.add(l.board);
    }
    if (!shared) {
      for (const b of cloned.wiring.boards) {
        if (b.mount?.panel === removedGroup.panel.id) removedBoardIds.add(b.id);
      }
    }
    cloned.wiring = {
      boards: cloned.wiring.boards.filter((b) => !removedBoardIds.has(b.id)),
      links: cloned.wiring.links.filter((l) => !removedTargets.has(l.target)),
    };
  }
  const elec = cloned.cabinet?.electronics;
  if (elec) {
    const removedDeviceIds = new Set<string>();
    for (const d of elec.devices) {
      if (
        matchesPlug(d, removedGroup, shared) ||
        (d.kind === 'encoder' && [...removedBoardIds].some((bid) => d.part === 'encoder:' + bid))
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
  const groups = wireGroups(panels);
  const wiring = project.wiring ?? emptyWiring();
  const { group, panel, slotId, order } = resolveTraceGroup(panels, groups, slotIdOrOrder);
  const ctx = groupEnclosureContext(project, panel.id);
  const reqs = deriveGroupTerminalRequirements(project, group);
  const reqByPart = new Map(reqs.map((r) => [r.partId, r] as const));

  const targetOwnerGroup = new Map<string, WireGroup>();
  for (const g of groups) for (const t of g.targets) targetOwnerGroup.set(t.id, g);

  const groupTargetIds = new Set(group.targets.map((t) => t.id));
  const groupLinks = wiring.links.filter(
    (l) => !isDormantTarget(l.target, panels) && groupTargetIds.has(l.target),
  );
  const linkByTarget = new Map(groupLinks.map((l) => [l.target, l] as const));
  const allLinksById = new Map(wiring.links.map((l) => [l.id, l] as const));

  const signalTargets = group.targets.filter((t) => t.kind === 'signal');
  const signalTargetIds = new Set(signalTargets.map((t) => t.id));
  const groupSignalLinks = groupLinks.filter((l) => signalTargetIds.has(l.target));
  const signalLink = groupSignalLinks[0];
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
  const sharedPanel = groups.filter((g) => g.panel.id === panel.id).length > 1;
  const panelPlugs = plan?.devices.filter((d) => matchesPlug(d, group, sharedPanel)) ?? [];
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
  const internalLeadIds = new Set<string>();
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
    const unplugHere = plugDevice
      ? cursor.id === plugDevice.id
      : cursor.id === encoderDevice?.id &&
        (isDocked || lead.usb?.path === 'detachable' || lead.usb?.path === 'panel');
    if (plugDevice && fromDev?.id === plugDevice.id) internalLeadIds.add(lead.id);
    usbHops.unshift({
      leadId: lead.id,
      label: lead.label,
      fromDevice: fromDev?.label ?? 'Open end',
      fromPort: lead.fromPort,
      toDevice: cursor.label,
      toPort: lead.toPort,
      sideA,
      sideB,
      unplugHere,
      slackIn: lead.slack,
      cutIn: lead.cut,
      connector: lead.connector || 'Connector unspecified',
    });
    if (lead.usb?.data !== 'data' && lead.usb?.data !== 'power') {
      usbChecks.push(`${lead.label} · Confirm USB data capability.`);
    }
    if (
      fromDev?.kind === 'hub' &&
      !normalizePort(lead.fromPort) &&
      usbLeads.filter((l) => l.from === fromDev.id).length > 1
    ) {
      usbChecks.push(`${lead.label} · Specify distinct output ports on ${fromDev.label}.`);
    }
    if (lead.slack === null) {
      pinchedOrUnknownRoutes.push(`${lead.label} · USB service slack unmeasured.`);
    }
    cursor = fromDev;
  }

  if (usbHops.length > 0 && cursor?.kind !== 'host' && !usbChecks.length) {
    usbChecks.push(`${group.name} · USB path does not reach a USB host.`);
  }
  const tracedLeadIds = new Set(usbHops.map((h) => h.leadId));
  const tracedLeads = usbLeads.filter((l) => tracedLeadIds.has(l.id));
  const tracedDeviceIds = new Set<string>([
    ...visitedUsbDevices,
    ...panelPlugs.map((d) => d.id),
    ...encoderDevs.map((d) => d.id),
    ...(cursor ? [cursor.id] : []),
  ]);
  const tracedSourcePorts = new Set(
    tracedLeads.map((l) => portKey(l.from, l.fromPort)).filter(Boolean),
  );
  const tracedTargetPorts = new Set(
    tracedLeads.map((l) => portKey(l.to, l.toPort)).filter(Boolean),
  );
  if (plan && (tracedLeadIds.size || tracedDeviceIds.size)) {
    const leadsById = new Map(plan.leads.map((l) => [l.id, l] as const));
    for (const f of electronicsChecks(plan)) {
      if (f.level !== 'conflict') continue;
      const fl = f.lead ? leadsById.get(f.lead) : undefined;
      const hit = fl
        ? fl.kind === 'usb' &&
          (tracedLeadIds.has(fl.id) ||
            tracedSourcePorts.has(portKey(fl.from, fl.fromPort)) ||
            tracedTargetPorts.has(portKey(fl.to, fl.toPort)))
        : Boolean(f.device && tracedDeviceIds.has(f.device)) && /USB|plug|encoder/i.test(f.message);
      if (hit) pushUnique(usbChecks, f.message);
    }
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
          ? 'Player USB disconnect — unplug here for stick removal.'
          : internalLeadIds.has(hop.leadId)
            ? 'Internal stick USB lead (stays connected).'
            : 'Upstream USB host/hub segment.',
      });
    }
    if (isDocked && removalMode === 'disconnected' && !usbHops.some((h) => h.unplugHere)) {
      usbChecks.push(`${group.name} · No detachable USB disconnect point recorded.`);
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
          ? `Dock/host side: ${group.name} detachable USB plug (record in Electronics)`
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
        ? 'Record detachable USB plug and cables in Electronics.'
        : 'Standalone host USB cable boundary.',
    });
    if (isDocked) {
      const msg = `${group.name} · Detachable USB disconnect route is not yet recorded in Electronics.`;
      pinchedOrUnknownRoutes.push(msg);
      pushUnique(usbChecks, msg);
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
        const msg = `${group.name} · USB slack (${measuredUsbSlackIn} in) < removal travel (${removalTravelIn} in) — pinch/strain risk.`;
        pinchedOrUnknownRoutes.push(msg);
        usbChecks.push(msg);
      }
    } else {
      slackStatus = 'unmeasured';
      const msg = `${group.name} · Connected removal travel (${removalTravelIn ?? 'unknown'}) or USB slack (${measuredUsbSlackIn ?? 'unknown'}) unmeasured.`;
      pinchedOrUnknownRoutes.push(msg);
      usbChecks.push(msg);
    }
  } else {
    slackStatus = 'unmeasured';
    if (isDocked) {
      pinchedOrUnknownRoutes.push(
        `${group.name} · Removal cable mode "${removalMode}"; verify disconnect or slack.`,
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
          pushUnique(pinchedOrUnknownRoutes, `${r.title} · ${chk}`);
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
        ? `Unplug at ${plugDevice.label} (${disconnectHop?.connector ?? 'detachable USB plug'}) before lifting ${group.name}.`
        : passThroughId === USB_OPTION_ID
          ? `Unplug external host cable at Neutrik NAUSB-W front on ${group.name} before lifting.`
          : `Unplug player USB disconnect on ${group.name} before lifting.`
      : removalMode === 'connected'
        ? `USB stays attached through lift (${removalTravelIn !== null ? `${removalTravelIn} in travel` : 'travel unmeasured'}); unplug at ${plugDevice?.label ?? 'host/dock USB port'} to remove.`
        : `Standalone / unrecorded USB disconnect (${passThroughId === USB_OPTION_ID ? 'Neutrik NAUSB-W front' : 'encoder USB port'}).`;

  const separationNote =
    'USB disconnect is separate from internal switch wiring: internal leads stay mated inside the stick while only the player USB plug disconnects.';

  const myBoards = new Set(groupLinks.map((l) => l.board).filter(Boolean));
  if (encoder) myBoards.add(encoder.id);
  const unwiredDockPanel =
    isDocked && signalTargets.length > 0 && (!encoder || groupSignalLinks.length === 0);

  const siblingGroups = groups.filter((g) =>
    isDocked
      ? g.panel.id.startsWith('dock:') && g.id !== group.id
      : g.id !== group.id && g.panel.id !== 'controller',
  );
  const siblingBoardIds = new Set<string>();
  for (const sib of siblingGroups) {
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
        const hopGroup = targetOwnerGroup.get(hop.target);
        if (hopGroup && hopGroup.id !== group.id) {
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
          const gPin = gBoard?.terminals.find(
            (t) => t.id === hop?.pin && t.kind === 'ground' && t.status === 'available',
          );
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

  const ungroundedControls = allTraces.filter((t) => Boolean(t.wireId) && !groundReturnIntact(t));
  const hasMissingGrounds = ungroundedControls.length > 0;
  const ungroundedSummary =
    ungroundedControls
      .slice(0, 4)
      .map((t) => t.controlName)
      .join(', ') +
    (ungroundedControls.length > 4 ? ` (+${ungroundedControls.length - 4} more)` : '');

  // Verify sibling dock/player isolation (boards, plugs, transitive ground chains, and USB ports).
  const myPlugs = new Set(groupLinks.map((l) => key(l.plug)).filter(Boolean));
  const myChainNodes = walkVia(groupLinks, allLinksById);
  const siblingIsolation: SiblingIsolationCheck[] = siblingGroups.map((sib) => {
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
    const sibChainNodes = walkVia(sibLinks, allLinksById);
    const sharesGroundChain =
      chainTouches(myChainNodes, sibTargets, sibBoards) ||
      chainTouches(sibChainNodes, groupTargetIds, myBoards) ||
      [...myChainNodes].some((h) => sibChainNodes.has(h));
    const sibPlug = plan?.devices.find((d) => matchesPlug(d, sib, sib.id !== sib.panel.id));
    const sibEncDevs = plan
      ? plan.devices.filter(
          (d) => d.kind === 'encoder' && [...sibBoards].some((bid) => d.part === 'encoder:' + bid),
        )
      : [];
    const sharesUsbPort = usbLeads.some((sl) => {
      if (sl.to !== sibPlug?.id && !sibEncDevs.some((d) => d.id === sl.to)) return false;
      const pk = portKey(sl.from, sl.fromPort);
      return Boolean(
        pk && tracedLeads.some((ml) => ml.id !== sl.id && portKey(ml.from, ml.fromPort) === pk),
      );
    });
    const sharesUsbDisconnect =
      Boolean(
        plugDevice &&
        sibPlug &&
        (plugDevice.id === sibPlug.id || visitedUsbDevices.has(sibPlug.id)),
      ) || sharesUsbPort;
    if (sharesGroundChain) zeroCrossPlayerGround = false;
    const sibIssues: string[] = [];
    if (unwiredDockPanel)
      sibIssues.push(`${group.name} unwired; isolation from ${sib.name} unverified.`);
    if (hasMissingGrounds)
      sibIssues.push(`${group.name} missing ground return (${ungroundedSummary}).`);
    if (sharesBoard) sibIssues.push(`Shares encoder board with ${sib.name}.`);
    if (sharesPlug) sibIssues.push(`Shares harness plug label with ${sib.name}.`);
    if (sharesGroundChain) sibIssues.push(`Ground chain crosses into ${sib.name}.`);
    if (sharesUsbDisconnect) {
      sibIssues.push(
        `Shares USB ${sharesUsbPort ? 'hub output port' : 'disconnect plug'} with ${sib.name}.`,
      );
    }
    return {
      siblingSlotId: slotIdOf(sib),
      siblingPanelId: sib.panel.id,
      siblingBoardId: sibBoardId,
      sharesBoard,
      sharesPlug,
      sharesGroundChain,
      sharesUsbDisconnect,
      isolated: !sibIssues.length,
      issues: sibIssues,
    };
  });

  if (unwiredDockPanel) {
    issues.push(
      `${group.name} · ${signalTargets.length} signal control(s) have no wired encoder or leads.`,
    );
  }
  if (hasMissingGrounds) {
    issues.push(
      `${group.name} · ${ungroundedControls.length} wired control(s) missing valid ground return: ${ungroundedSummary}.`,
    );
  }
  if (brokenRefCount > 0) {
    issues.push(
      `${group.name} · ${brokenRefCount} broken board, terminal, or ground-chain reference(s).`,
    );
  }
  const siblingPreserved =
    !unwiredDockPanel &&
    !hasMissingGrounds &&
    brokenRefCount === 0 &&
    siblingIsolation.every((s) => s.isolated);
  for (const s of siblingIsolation) for (const msg of s.issues) pushUnique(issues, msg);
  for (const msg of usbChecks) pushUnique(issues, msg);
  for (const c of wiringChecks(wiring, panels)) {
    if (
      c.level === 'conflict' &&
      (!c.board || myBoards.has(c.board)) &&
      (!c.target || groupTargetIds.has(c.target))
    ) {
      pushUnique(issues, c.message);
    }
  }

  return {
    slotId,
    panelId: panel.id,
    panelName: group.name,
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
  const groups = wireGroups(panels);
  const dockGroups = groups.filter((g) => g.panel.id.startsWith('dock:'));
  const targets = dockGroups.length ? dockGroups : groups.slice(0, 2);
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
    ordered: readonly WireGroup[],
    order: 'p1-first' | 'p2-first',
  ): { readonly traces: readonly RemovableModuleTrace[]; readonly failures: readonly string[] } => {
    const baselines = new Map(
      ordered.map((g) => [g.id, traceRemovableModule(project, { slotId: g.id, order })] as const),
    );
    const traces: RemovableModuleTrace[] = [];
    const failures: string[] = [];
    let working = project;
    const removedNames: string[] = [];
    for (let i = 0; i < ordered.length; i++) {
      const grp = ordered[i];
      if (!grp) continue;
      const base = baselines.get(grp.id);
      const traced =
        i === 0 && base ? base : traceRemovableModule(working, { slotId: grp.id, order });
      traces.push(traced);
      if (i > 0 && base) {
        failures.push(...verifySurvivingSlot(removedNames.join(' + '), base, traced));
      }
      if (i < ordered.length - 1) {
        working = stripSlotFromProject(working, grp);
        removedNames.push(grp.name);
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
    !simFailures.length &&
    all.every(
      (t) =>
        t.siblingPreserved &&
        t.zeroCrossPlayerGround &&
        !t.usbDisconnect.checks.length &&
        (!t.usbDisconnect.hasDetachableBoundary ||
          (t.usbDisconnect.hops.length > 0 &&
            (t.usbDisconnect.removalCableMode !== 'connected' ||
              t.usbDisconnect.slackStatus === 'sufficient'))),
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
  const boardSnap = (p: ArtProject) =>
    (p.wiring?.boards ?? []).map((b) => ({
      id: b.id,
      name: b.name,
      profile: detectEncoderProfileId(b),
      meta: getEncoderCatalogMeta(b),
    }));
  const originalConfigId = activeConfiguration(dock).id;
  const beforeSnapshot = snapshotActiveConfiguration(project);
  const beforeBoards = boardSnap(project);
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
  const afterBoards = boardSnap(step2.project);
  const afterLinks = (step2.project.wiring?.links ?? []).filter((l) =>
    afterSnapshot.wireLinkIds.includes(l.id),
  );

  const mismatches: string[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(beforeSnapshot, afterSnapshot))
    mismatches.push('Restored configuration snapshot differs.');
  const recoveredAssignments = same(beforeLinks, afterLinks);
  if (!recoveredAssignments) mismatches.push('Restored wire assignments differ.');
  const recoveredBoards = same(
    beforeBoards.map((b) => [b.id, b.name, b.profile]),
    afterBoards.map((b) => [b.id, b.name, b.profile]),
  );
  if (!recoveredBoards) mismatches.push('Restored encoder board identities differ.');
  const recoveredMeta = same(
    beforeBoards.map((b) => b.meta ?? null),
    afterBoards.map((b) => b.meta ?? null),
  );
  if (!recoveredMeta) mismatches.push('Restored encoder catalog metadata differs.');

  return {
    ok: !mismatches.length,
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
