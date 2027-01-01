import type { ArtProject } from './art-model.mjs';
import {
  disconnectRevision,
  hardwarePositions,
  mismatchedEnds,
} from './controller-hardware-model.mjs';
import type { Slot } from './dock-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import {
  isDormantTarget,
  wiringChecks,
  type Link,
  type Terminal,
  type WirePanel,
  type Wiring,
} from './wire-model.mjs';
import { wirePanels } from './wire-targets.mjs';

export type HarnessBoundaryState = 'ready-for-trial' | 'incomplete' | 'mismatched';

export interface HarnessPinBoundary {
  wireId: string;
  tag: string;
  control: string;
  kind: 'signal' | 'ground';
  action: string;
  terminalLabel: string;
  gpio: string;
  disconnectLocation: string;
  matingHalf: string;
  measuredSlack: number | null;
  requiredTravel: number | null;
  state: HarnessBoundaryState;
  incompleteReasons: string[];
  mismatchReasons: string[];
}

export interface DetachableHarnessBoundary {
  panelId: string;
  slotId: string;
  label: string;
  removalCable: Slot['cable'];
  removalTravel: number | null;
  encoderId: string;
  encoderName: string;
  plugLabel: string;
  matingPlugHalf: string;
  disconnectLocation: string;
  usbLabels: string[];
  minMeasuredSlack: number | null;
  state: HarnessBoundaryState;
  incompleteReasons: string[];
  mismatchReasons: string[];
  pins: HarnessPinBoundary[];
}

const norm = (s: string) => s.trim().toUpperCase();

function stateOf(incomplete: string[], mismatch: string[]): HarnessBoundaryState {
  if (mismatch.length) return 'mismatched';
  if (incomplete.length) return 'incomplete';
  return 'ready-for-trial';
}

function resolveTerminal(
  link: Link,
  wiring: Wiring,
  byId: Map<string, Link>,
): { terminal: Terminal | undefined; chainInvalid: boolean } {
  const board = wiring.boards.find((b) => b.id === link.board);
  if (!board) return { terminal: undefined, chainInvalid: false };
  if (!link.via) {
    return { terminal: board.terminals.find((t) => t.id === link.pin), chainInvalid: false };
  }
  const seen = new Set<string>([link.id]);
  let cur: Link | undefined = link;
  while (cur?.via) {
    if (seen.has(cur.via)) return { terminal: undefined, chainInvalid: true };
    seen.add(cur.via);
    cur = byId.get(cur.via);
    if (cur?.board !== link.board) return { terminal: undefined, chainInvalid: true };
  }
  const pin = cur ? board.terminals.find((t) => t.id === cur.pin) : undefined;
  return { terminal: pin, chainInvalid: pin?.kind !== 'ground' };
}

function isMismatchStop(stop: string): boolean {
  return /cycle|independent board|no cable|output port|plug assigned|upstream plug|hub input plug/i.test(
    stop,
  );
}

function inspectPanelBoundary(
  panel: WirePanel,
  allPanels: WirePanel[],
  wiring: Wiring,
  byId: Map<string, Link>,
  project?: ArtProject,
  positions?: ReturnType<typeof hardwarePositions>,
): DetachableHarnessBoundary {
  const slotId = panel.id.split(':')[3] ?? '';
  const removalCable: Slot['cable'] = panel.removalCable ?? 'unknown';
  const removalTravel = panel.removalTravel ?? null;
  const targets = new Map(panel.targets.map((t) => [t.id, t]));
  const slotLinks = wiring.links.filter((l) => targets.has(l.target));
  const boardIds = [...new Set(slotLinks.map((l) => l.board).filter(Boolean))];
  const plugMap = new Map<string, string>();
  for (const l of slotLinks) {
    const trimmed = l.plug.trim();
    if (!trimmed) continue;
    const key = norm(trimmed);
    if (!plugMap.has(key)) plugMap.set(key, trimmed);
  }
  const plugLabels = [...plugMap.values()];
  const board = boardIds.length === 1 ? wiring.boards.find((b) => b.id === boardIds[0]) : undefined;

  const panelSets = new Map<string, Set<string>>(
    allPanels.map((p) => [p.id, new Set(p.targets.map((t) => t.id))]),
  );
  const ownerOfLink = (l: Link): string => {
    for (const [id, set] of panelSets) {
      if (set.has(l.target) || l.target.startsWith(id + ':')) return id;
    }
    return '';
  };

  const incomplete: string[] = [];
  const mismatch: string[] = [];

  if (!slotLinks.length) {
    incomplete.push('No harness leads assigned to this detachable controller yet.');
  } else {
    const wiredTargets = new Set(slotLinks.map((l) => l.target));
    const missingRequired = panel.targets.filter(
      (t) => !t.optional && (t.kind === 'signal' || t.kind === 'ground') && !wiredTargets.has(t.id),
    );
    if (missingRequired.length) {
      incomplete.push(
        missingRequired.length + ' required control terminals remain unwired on this controller.',
      );
    }
  }
  if (boardIds.length > 1) {
    mismatch.push('Multiple encoders assigned to one detachable controller.');
  } else if (
    board &&
    wiring.links.some(
      (l) =>
        !isDormantTarget(l.target, allPanels) &&
        l.board === board.id &&
        ownerOfLink(l) !== panel.id,
    )
  ) {
    mismatch.push('Encoder is shared with another panel or controller.');
  }
  if (plugLabels.length > 1) {
    mismatch.push(
      'Multiple plug labels used on one detachable controller (' + plugLabels.join(', ') + ').',
    );
  } else if (!plugLabels.length && slotLinks.length) {
    incomplete.push('Plug label not recorded for detachable harness.');
  } else if (
    plugLabels[0] &&
    wiring.links.some(
      (l) =>
        !isDormantTarget(l.target, allPanels) &&
        norm(l.plug) === norm(plugLabels[0] ?? '') &&
        ownerOfLink(l) !== panel.id,
    )
  ) {
    mismatch.push('Plug label ' + plugLabels[0] + ' is shared with another controller.');
  }

  if (removalCable === 'unknown') {
    incomplete.push('Removal cable handling is unknown; specify connected or disconnected.');
  } else if (removalCable === 'absent' && slotLinks.length) {
    mismatch.push('Dock slot marks cable absent while wired leads exist on this controller.');
  }
  if (removalTravel === null) {
    incomplete.push('Dock removal travel distance not measured.');
  }

  const electronics = project?.cabinet?.electronics;
  const pos = positions?.find((p) => p.panel.id === panel.id);
  const plugDevice = electronics?.devices.find(
    (d) => d.kind === 'plug' && d.part === 'panel:' + panel.id,
  );
  const usbLeads = pos?.path ?? [];
  const usbLabels = usbLeads.map((l) => l.label);
  const plugConnectors = usbLeads
    .filter((l) => plugDevice && (l.from === plugDevice.id || l.to === plugDevice.id))
    .map((l) => l.connector.trim())
    .filter(Boolean);
  const plugSource = plugDevice?.source.trim() ?? '';
  const matingPlugHalf =
    plugConnectors[0] ?? (plugSource || 'Not recorded (verify mating plug halves)');
  const disconnectLocation = plugDevice
    ? plugDevice.label + (plugSource ? ' · ' + plugSource : '')
    : plugLabels[0]
      ? 'Plug ' + plugLabels[0] + ' (disconnect point not placed in Electronics)'
      : 'Not recorded';

  // When an encoder sits inside the removable stick (USB path crosses the dock boundary
  // or the removable enclosure mounts the encoder PCB), switch leads move WITH the stick,
  // so the boundary-crossing USB cable carries removal travel instead of internal switch leads.
  const encoderInsideStick =
    Boolean(
      plugDevice && usbLeads.some((l) => l.from === plugDevice.id || l.to === plugDevice.id),
    ) ||
    Boolean(
      pos?.boards.length &&
      board &&
      electronics?.devices.some((d) => d.kind === 'encoder' && d.part === 'encoder:' + board.id),
    );
  let minSlack: number | null = null;

  if (project) {
    if (!plugDevice) {
      incomplete.push('Detachable plug location not recorded in Electronics for this slot.');
    } else if (!plugConnectors.length && !plugSource) {
      incomplete.push('Mating plug half or connector specification not recorded.');
    }
    if (!usbLeads.length) {
      incomplete.push('USB path to host not traced for this controller.');
    } else {
      for (const lead of usbLeads) {
        if (!lead.fromPort.trim() || !lead.toPort.trim() || !lead.connector.trim()) {
          incomplete.push('USB lead ' + lead.label + ' is missing ports or connector stock.');
        }
        if (lead.cut === null || lead.slack === null) {
          incomplete.push('USB lead ' + lead.label + ' is missing measured cut length or slack.');
        }
        const crossesBoundary =
          !plugDevice || lead.from === plugDevice.id || lead.to === plugDevice.id;
        if (crossesBoundary && lead.slack !== null) {
          minSlack = minSlack === null ? lead.slack : Math.min(minSlack, lead.slack);
          if (
            removalCable === 'connected' &&
            removalTravel !== null &&
            lead.slack < removalTravel
          ) {
            mismatch.push(
              'USB lead ' + lead.label + ' service slack is below dock removal travel.',
            );
          }
        }
      }
    }
    if (pos?.stops.length) {
      const boardChecks = board
        ? wiringChecks(wiring, allPanels).filter((c) => c.board === board.id)
        : [];
      for (const stop of pos.stops) {
        if (/resolve encoder conflicts and document/i.test(stop)) {
          if (boardChecks.some((c) => c.level === 'conflict')) mismatch.push(stop);
          else incomplete.push(stop);
        } else if (isMismatchStop(stop)) mismatch.push(stop);
        else incomplete.push(stop);
      }
    }
  }

  const pins: HarnessPinBoundary[] = [];
  for (const link of slotLinks) {
    const target = targets.get(link.target);
    if (!target || (target.kind !== 'signal' && target.kind !== 'ground')) continue;
    const pinInc: string[] = [];
    const pinMis: string[] = [];
    const { terminal, chainInvalid } = resolveTerminal(link, wiring, byId);
    if (chainInvalid) pinMis.push('Ground chain crosses boards or loops.');
    if (!terminal) {
      if (!link.via) {
        if (!link.pin.trim()) pinInc.push('Encoder terminal assignment missing.');
        else pinMis.push('Assigned encoder terminal not found.');
      }
    } else if (terminal.kind !== target.kind) {
      pinMis.push(
        'Assigned terminal kind (' + terminal.kind + ') does not match ' + target.kind + '.',
      );
    } else if (terminal.status === 'unknown') {
      pinInc.push('Assigned terminal ' + terminal.label + ' status is unknown.');
    } else if (terminal.status !== 'available') {
      pinMis.push('Assigned terminal ' + terminal.label + ' is ' + terminal.status + '.');
    } else if (!terminal.label.trim()) {
      pinInc.push('Documented encoder pin label missing (pinout not invented).');
    }
    if (!link.plug.trim()) pinInc.push('Plug label missing.');
    if (!encoderInsideStick && link.slack !== null) {
      minSlack = minSlack === null ? link.slack : Math.min(minSlack, link.slack);
      if (removalCable === 'connected' && removalTravel !== null && link.slack < removalTravel) {
        pinMis.push('Measured service slack is below dock removal travel.');
      }
    }
    if (link.length === null || link.slack === null) {
      pinInc.push('Measured run length or service slack missing.');
    }
    let matingHalf = 'Not recorded';
    if (link.disconnect) {
      const d = link.disconnect;
      matingHalf = d.blade + ' to ' + d.socket + ' · Adapter ' + d.adapter;
      if (mismatchedEnds(d)) pinMis.push('Switch blade and socket sizes do not match.');
      if (d.adapter === 'Needed') pinMis.push('Adapter required at switch disconnect.');
      if (d.revision !== disconnectRevision(link))
        pinInc.push('Switch disconnect record is stale after wiring edit; recheck connector.');
      if (
        d.blade === 'unknown' ||
        d.socket === 'unknown' ||
        d.blade === 'Other' ||
        d.socket === 'Other' ||
        d.adapter === 'unknown'
      )
        pinInc.push('Switch disconnect blade, socket or adapter is unknown.');
    } else {
      pinInc.push('Switch mating half / disconnect not recorded.');
    }
    for (const msg of pinMis) mismatch.push(link.tag + ' · ' + msg);
    for (const msg of pinInc) incomplete.push(link.tag + ' · ' + msg);
    pins.push({
      wireId: link.id,
      tag: link.tag,
      control: target.name + ' · ' + target.label,
      kind: target.kind,
      action: link.action,
      terminalLabel: terminal?.label.trim() ? terminal.label : 'Undocumented terminal',
      gpio: terminal?.gpio ?? '',
      disconnectLocation: link.plug.trim() ? 'Plug ' + link.plug.trim() : disconnectLocation,
      matingHalf,
      measuredSlack: link.slack,
      requiredTravel: removalTravel,
      state: stateOf(pinInc, pinMis),
      incompleteReasons: pinInc,
      mismatchReasons: pinMis,
    });
  }

  return {
    panelId: panel.id,
    slotId,
    label: panel.name,
    removalCable,
    removalTravel,
    encoderId: board?.id ?? '',
    encoderName: board?.name ?? (boardIds.length > 1 ? 'Multiple encoders' : 'Unassigned'),
    plugLabel: plugLabels.length === 1 ? (plugLabels[0] ?? '') : '',
    matingPlugHalf,
    disconnectLocation,
    usbLabels,
    minMeasuredSlack: minSlack,
    state: stateOf(incomplete, mismatch),
    incompleteReasons: [...new Set(incomplete)],
    mismatchReasons: [...new Set(mismatch)],
    pins,
  };
}

/**
 * Inspect every detachable dock slot's harness boundary without inventing pinouts.
 * Strictly separates missing/unrecorded items (incomplete) from contradictory or
 * cross-slot hardware/cable assignments (mismatched).
 */
export function detachableHarnessPlans(project: ArtProject): DetachableHarnessBoundary[] {
  if (!project.cabinet) return [];
  const allPanels = wirePanels(project);
  const docks = allPanels.filter((p) => p.id.startsWith('dock:'));
  if (!docks.length) return [];
  const wiring = project.wiring ?? { boards: [], links: [] };
  const byId = new Map(wiring.links.map((l) => [l.id, l]));
  const positions = hardwarePositions(project);
  return docks.map((panel) =>
    inspectPanelBoundary(panel, allPanels, wiring, byId, project, positions),
  );
}

/** Compact one-line summary for Auto-wire preview sharing identical boundary rules. */
export function panelBoundaryPreview(
  panel: WirePanel,
  allPanels: WirePanel[],
  wiring: Wiring,
  unit: Unit,
  project?: ArtProject,
): string | undefined {
  if (!panel.id.startsWith('dock:')) return undefined;
  const byId = new Map(wiring.links.map((l) => [l.id, l]));
  const candidate = project ? { ...project, wiring } : undefined;
  const positions = candidate ? hardwarePositions(candidate) : undefined;
  const plan = inspectPanelBoundary(panel, allPanels, wiring, byId, candidate, positions);
  const len = measurements(unit).length;
  const tag =
    plan.state === 'mismatched'
      ? 'Mismatched'
      : plan.state === 'incomplete'
        ? 'Incomplete'
        : 'Ready for trial';
  const detail =
    plan.mismatchReasons[0] ??
    plan.incompleteReasons[0] ??
    'All harness pins, disconnects and service slack recorded.';
  return (
    panel.name +
    ' · ' +
    tag +
    ' · Plug ' +
    (plan.plugLabel || 'unspecified') +
    ' · Removal ' +
    plan.removalCable +
    ' (' +
    len(plan.removalTravel) +
    ') · ' +
    detail +
    ' (pinouts never invented)'
  );
}

export function harnessBoundarySummary(plan: DetachableHarnessBoundary, unit: Unit): string[] {
  const len = measurements(unit).length;
  const tag =
    plan.state === 'mismatched'
      ? 'Mismatched'
      : plan.state === 'incomplete'
        ? 'Incomplete'
        : 'Ready for physical trial';
  return [
    'Detachable harness (' +
      tag +
      ') · Plug ' +
      (plan.plugLabel || 'Unspecified') +
      ' · Mating half: ' +
      plan.matingPlugHalf +
      ' · Disconnect: ' +
      plan.disconnectLocation +
      ' · Removal: ' +
      plan.removalCable +
      ' (' +
      len(plan.removalTravel) +
      ') · Min slack: ' +
      len(plan.minMeasuredSlack),
    ...plan.mismatchReasons.map((r) => 'Mismatch · ' + r),
    ...plan.incompleteReasons.map((r) => 'Incomplete · ' + r),
  ];
}
