import type { Cabinet } from './cabinet-model.mjs';
import { wiringChecks, type Wiring } from './wire-model.mjs';
import { cabinetPanels } from './wire-targets.mjs';
import {
  newDevice,
  newLead,
  leadKinds,
  validateElectronics,
  type Device,
  type DeviceKind,
  type Electronics,
  type Lead,
} from './electronics-model.mjs';
import { electronicsChecks, powerSummary } from './electronics-checks.mjs';
import { references } from './electronics-project.mjs';
import { routeScene } from './electronics-routes.mjs';
import { suggestRoute } from './auto-electronics-routes.mjs';

type Path = 'usb' | 'lighting' | 'audio' | 'power';
const recorded = (d: Device) => d.evidence !== 'unknown' && !!d.source.trim();

// Keep every recorded limit in force, including the parent supply when a
// separate rail is selected. An incomplete comparison never reserves capacity.
function fitsPower(plan: Electronics, lead: Lead, unresolved: (d: Device) => boolean) {
  const feeds = plan.leads.filter((l) => l.kind === 'power' && l.to === lead.from);
  const parent = feeds[0]?.from;
  const source = plan.devices.find((d) => d.id === lead.from);
  if (feeds.length > 1) return false;
  if (source?.kind === 'rail') {
    const supply = plan.devices.find((d) => d.id === parent);
    if (supply?.kind !== 'supply' || unresolved(supply)) return false;
  }
  const rows = powerSummary(
    plan.leads.includes(lead) ? plan : { ...plan, leads: [...plan.leads, lead] },
  );
  const affected = rows.filter((r) => r.device.id === lead.from || r.device.id === parent);
  return (
    affected.length > 0 &&
    affected.every(({ device, loads, amps, partialA, watts, partialW }) => {
      const { limitA, limitW } = device;
      return (
        recorded(device) &&
        device.quantity === 1 &&
        loads.some((d) => d.id === lead.to) &&
        (limitA !== null || limitW !== null) &&
        (limitA === null || (!partialA && amps !== null && amps <= limitA)) &&
        (limitW === null || (!partialW && watts !== null && watts <= limitW))
      );
    })
  );
}

// Use one-based contiguous spans. Named or undocumented existing allocations
// cannot establish that a channel is free.
function channel(plan: Electronics, from: Device, to: Device, kind: 'lighting' | 'audio') {
  if (!recorded(from) || !recorded(to) || !from.channels || !to.channels) return;
  const spans = [];
  for (const l of plan.leads) {
    if (l.kind !== kind || l.from !== from.id) continue;
    const other = plan.devices.find((d) => d.id === l.to);
    if (!other?.channels || !recorded(other) || !/^\d+$/.test(l.fromPort.trim())) return;
    const start = Number(l.fromPort);
    const end = start + other.channels * (kind === 'lighting' ? other.quantity : 1) - 1;
    if (start < 1 || end > from.channels) return;
    spans.push({ start, end });
  }
  let next = 1,
    gap: number | undefined;
  const demand = to.channels * (kind === 'lighting' ? to.quantity : 1);
  for (const { start, end } of spans.sort((a, b) => a.start - b.start)) {
    if (start < next) return;
    // Validate the whole allocation, even after finding a candidate gap.
    if (next + demand <= start) gap ??= next;
    next = end + 1;
  }
  if (gap !== undefined) return String(gap);
  return next + demand - 1 <= from.channels ? String(next) : undefined;
}

// A panel name, player number, board order or ground wire alone cannot
// identify an encoder. Follow actual signal assignments on this exact slot.
export function dockBindings(c: Cabinet, wiring?: Wiring) {
  const panels = cabinetPanels(c);
  const docks = panels.filter((p) => p.id.startsWith('dock:'));
  const invalid = new Set(
    wiring && docks.length
      ? wiringChecks(wiring, panels)
          .filter((f) => f.level === 'conflict')
          .map((f) => f.board)
      : [],
  );
  return docks.map((panel) => {
    const targets = new Map(panel.targets.map((t) => [t.id, t]));
    const links = wiring?.links.filter((l) => targets.has(l.target)) ?? [];
    const signal = links.find((l) => targets.get(l.target)?.kind === 'signal');
    const board = wiring?.boards.find((b) => b.id === signal?.board);
    const valid =
      board &&
      !invalid.has(board.id) &&
      !wiring?.links.some((l) => l.board === board.id && !targets.has(l.target)) &&
      links.every(
        (l) =>
          l.board === board.id &&
          (targets.get(l.target)?.kind !== 'signal' ||
            board.terminals.some(
              (t) => t.id === l.pin && t.kind === 'signal' && t.status === 'available',
            )),
      );
    return { panel, board: valid ? board : undefined };
  });
}

export function autoElectronics(
  c: Cabinet,
  current: Electronics,
  wiring?: Wiring,
  slack: number | null = null,
) {
  if (slack !== null && (!Number.isFinite(slack) || slack < 0 || slack > 100000))
    throw Error('Enter a service loop from 0 to 100,000 inches or leave it blank.');
  const plan = validateElectronics(current);
  const scene = routeScene(c);
  const { parts } = references(c, wiring);
  const conflicts = new Set(
    electronicsChecks(plan)
      .filter((f) => f.level === 'conflict')
      .map((f) => f.device),
  );
  const added: Lead[] = [],
    routed: Lead[] = [],
    held: string[] = [];
  const ids = new Set([...plan.devices, ...plan.leads].map((d) => d.id));
  // Budget keys include lead IDs. Tie proposals to their endpoints so
  // replacing or reordering a device cannot reprice an unrelated cable.
  function nextId(key: string) {
    let id = key,
      serial = 1;
    while (ids.has(id)) id = key + '-' + ++serial;
    ids.add(id);
    return id;
  }
  const ofKind = (kind: DeviceKind) => plan.devices.filter((d) => d.kind === kind);
  const existing = (d: Device, kind: Path) =>
    plan.leads.find((l) => l.kind === kind && l.to === d.id);
  const stale = (d: Device) => !!d.part && !parts.has(d.part);
  const unresolved = (d: Device) => stale(d) || conflicts.has(d.id);
  const docks = dockBindings(c, wiring);
  function hold(d: Device | Lead, reason: string) {
    held.push(d.label + ' · ' + reason);
  }

  function route(lead: Lead) {
    const suggestion = suggestRoute(c, plan, lead, scene, slack);
    if ('reason' in suggestion) {
      hold(lead, suggestion.reason);
      return suggestion.blocked ? undefined : lead;
    }
    return suggestion;
  }

  function connect(kind: Path, sources: Device[], target: Device) {
    if (existing(target, kind)) return;
    const reject = (reason: string) => hold(target, leadKinds[kind] + ' · ' + reason);
    const from = sources[0];
    if (!from || sources.length !== 1) return reject('Choose one matching source in Connections.');
    if ([from, target].some(unresolved))
      return reject('Resolve conflicting or missing device references in Checks.');
    if (plan.leads.length >= 256) return reject('Connection limit reached.');
    if (plan.leads.some((l) => l.kind === kind && l.from === from.id && !l.to))
      return reject('Complete the open connection from ' + from.label + ' first.');
    const downstream = new Set([target.id]);
    for (const id of downstream)
      for (const l of plan.leads)
        if (l.kind === kind && l.from === id && l.to) downstream.add(l.to);
    if (downstream.has(from.id))
      return reject('This would create a cycle. Check the direction of the existing paths.');
    const label = from.kind === 'plug' ? from.label + ' → ' + target.label : target.label;
    const lead = {
      ...newLead(kind, from.id, target.id),
      id: nextId('auto-' + kind + '-' + from.id.slice(-30) + '-' + target.id.slice(-30)),
      label: (leadKinds[kind] + ' · ' + label).slice(0, 80),
    };
    if (kind === 'lighting' || kind === 'audio') {
      const port = channel(plan, from, target, kind);
      if (!port) return reject('Document channel counts and confirm a free numeric output range.');
      lead.fromPort = port;
    }
    if (kind === 'power' && !fitsPower(plan, lead, unresolved))
      return reject('Complete the source evidence and check all supply and rail limits.');
    const suggestion = route(lead);
    if (!suggestion) return;
    added.push(suggestion);
    plan.leads.push(suggestion);
  }

  // Untouched straight paths can receive a detour or an explicit loop.
  // Never reroute a measured, manually anchored or already estimated cable.
  for (const [i, l] of plan.leads.entries()) {
    if (
      l.cut !== null ||
      l.slack !== null ||
      l.points.length ||
      l.link ||
      l.kind === 'air' ||
      l.kind === 'signal'
    )
      continue;
    const from = plan.devices.find((d) => d.id === l.from);
    const to = plan.devices.find((d) => d.id === l.to);
    if (!from || !to || [from, to].some(unresolved)) continue;
    // A board swap can leave both endpoints in the plan while invalidating
    // their pairing. The dock review below explains the mismatched link.
    if (l.kind === 'usb' && docks.length && (from.kind === 'plug' || to.kind === 'encoder')) {
      const binding = docks.find(({ panel }) => from.part === 'panel:' + panel.id);
      if (
        !binding?.board ||
        to.part !== 'encoder:' + binding.board.id ||
        ofKind('plug').filter((d) => d.part === from.part).length !== 1 ||
        ofKind('encoder').filter((d) => d.part === to.part).length !== 1
      )
        continue;
    }
    if (
      l.kind === 'power' &&
      (!['supply', 'rail'].includes(from.kind) ||
        !from.outputV ||
        from.outputV > 24 ||
        from.outputV !== to.inputV ||
        !recorded(from) ||
        !recorded(to))
    )
      continue;
    if (l.kind === 'power' && from.kind === 'rail' && !fitsPower(plan, l, unresolved)) {
      hold(l, 'Resolve the parent supply and check both output limits before routing.');
      continue;
    }
    const suggestion = route(l);
    if (suggestion && (suggestion.points.length || suggestion.slack !== null)) {
      plan.leads[i] = suggestion;
      routed.push(suggestion);
    }
  }

  const hub = ofKind('hub');
  const upstream = hub.length ? hub : ofKind('host');
  for (const d of hub) connect('usb', ofKind('host'), d);
  for (const d of [...ofKind('plug'), ...ofKind('usb')]) connect('usb', upstream, d);
  if (!docks.length) {
    for (const d of ofKind('encoder')) {
      if (existing(d, 'usb')) continue;
      if (!d.part.startsWith('encoder:') || stale(d))
        hold(d, 'Select the matching board in Wiring.');
      else connect('usb', upstream, d);
    }
  }
  for (const { panel, board } of docks) {
    const plugs = ofKind('plug').filter((d) => d.part === 'panel:' + panel.id);
    const plug = plugs[0];
    if (!plug || plugs.length !== 1 || !board) {
      held.push(panel.name + ' · Confirm one plug and an independent signal assignment in Wiring.');
      continue;
    }
    const part = 'encoder:' + board.id;
    const matches = ofKind('encoder').filter((d) => d.part === part);
    const encoder = matches[0];
    const incoming = encoder && existing(encoder, 'usb');
    const outgoing = plan.leads.filter((l) => l.kind === 'usb' && l.from === plug.id);
    if (matches.length > 1 || incoming || outgoing.length) {
      if (matches.length !== 1 || outgoing.length !== 1 || incoming !== outgoing[0])
        hold(plug, 'Review the existing USB assignment. Keep each removable encoder independent.');
      continue;
    }
    if (!encoder && plan.devices.length >= 128) {
      hold(plug, 'Device limit reached. Link an existing encoder to the Wiring board.');
      continue;
    }
    // Wiring may have been configured after Draft from cabinet.
    const target = encoder ?? {
      ...newDevice('encoder'),
      id: nextId('auto-encoder-' + board.id.slice(-60)),
      part,
      label: board.name.trim().slice(0, 80) || 'Encoder',
    };
    if (!encoder) plan.devices.push(target);
    connect('usb', [plug], target);
    if (!encoder && !existing(target, 'usb')) plan.devices.pop();
  }

  for (const d of plan.devices) {
    const light = ['button', 'strip', 'marquee'].includes(d.kind);
    const accessory = c.accessories?.find((a) => 'accessory:' + a.id === d.part);
    if (
      light &&
      accessory &&
      (accessory.kind === 'led' || accessory.kind === 'strip') &&
      accessory.lighting === 'off'
    )
      continue;
    if (
      light &&
      accessory?.lighting !== 'solid' &&
      (d.channels !== null || accessory?.lighting === 'addressed' || ofKind('driver').length)
    )
      connect('lighting', ofKind('driver'), d);
    if (d.kind === 'volume') connect('audio', ofKind('source'), d);
    if (d.kind === 'amplifier')
      connect('audio', ofKind('volume').length ? ofKind('volume') : ofKind('source'), d);
    if (d.kind === 'speaker' || d.kind === 'sub') connect('audio', ofKind('amplifier'), d);
    if (!light && !['fan', 'driver', 'amplifier', 'load'].includes(d.kind)) continue;
    if (existing(d, 'power')) continue;
    if (!recorded(d) || !d.inputV || d.inputV > 24 || (d.amps === null && d.watts === null)) {
      hold(
        d,
        'Power · Document a positive input up to 24 V and per-unit load. Other feeds need manual review.',
      );
      continue;
    }
    const supplies = ofKind('supply').filter(
      (s) =>
        !plan.leads.some(
          (l) =>
            l.kind === 'power' &&
            l.from === s.id &&
            plan.devices.some((t) => t.id === l.to && t.kind === 'rail'),
        ),
    );
    connect(
      'power',
      [...ofKind('rail'), ...supplies].filter((s) => s.outputV === d.inputV),
      d,
    );
  }
  return { plan: validateElectronics(plan), added, routed, held };
}
