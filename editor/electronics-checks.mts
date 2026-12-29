import { cableChecks } from './electronics-usb.mjs';
import {
  leadKinds,
  type Device,
  type DeviceKind,
  type Electronics,
  type Finding,
  type Lead,
  type LeadKind,
} from './electronics-model.mjs';

export interface RailSummary {
  device: Device;
  loads: Device[];
  amps: number | null;
  watts: number | null;
  partialA: boolean;
  partialW: boolean;
}

function documented(d: Device) {
  return d.evidence !== 'unknown' && !!d.source.trim();
}
function distribution(d: Device) {
  return d.kind === 'supply' || d.kind === 'rail';
}
function light(kind: DeviceKind) {
  return kind === 'strip' || kind === 'button' || kind === 'marquee';
}
function supported(kind: LeadKind, a: DeviceKind, b: DeviceKind) {
  switch (kind) {
    case 'power':
      if (a === 'inlet') return b === 'protection';
      if (b === 'rail') return a === 'supply';
      if (b === 'inlet' || b === 'protection' || b === 'filter' || b === 'vent') return false;
      return a === 'protection' || a === 'supply' || a === 'rail';
    case 'lighting':
      return a === 'driver' && light(b);
    case 'audio':
      return (
        (a === 'source' || a === 'volume' || a === 'amplifier') &&
        (b === 'speaker' || b === 'sub' || b === 'amplifier' || b === 'volume')
      );
    case 'usb':
      return (
        (a === 'host' || a === 'hub' || a === 'plug') &&
        (b === 'encoder' || b === 'usb' || b === 'hub' || b === 'plug')
      );
    default:
      return true;
  }
}

function byEnd(leads: Lead[], end: 'from' | 'to') {
  const map = new Map<string, Lead[]>();
  for (const lead of leads) {
    const group = map.get(lead[end]) ?? [];
    group.push(lead);
    map.set(lead[end], group);
  }
  return map;
}

// One supply can have several output rails. Sum documented end loads, never a rail's
// rating. Different rails can share a wattage limit without sharing an ampere limit.
// Stop at the input of another supply rather than extrapolating through conversion.
export function powerSummary(plan: Electronics): RailSummary[] {
  const power = plan.leads.filter((l) => l.kind === 'power');
  const feeds = byEnd(power, 'to'),
    branches = byEnd(power, 'from');
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  return plan.devices.filter(distribution).map((device) => {
    const loads = new Map<string, Device>();
    let amps: number | null = null,
      watts: number | null = null;
    let partialA = false,
      partialW = false,
      mixed = false;
    function count(output: Device) {
      const lines = branches.get(output.id) ?? [];
      if (!lines.length) partialA = partialW = true;
      for (const l of lines) {
        const child = devices.get(l.to);
        if (
          !child ||
          child === output ||
          child === device ||
          !supported('power', output.kind, child.kind) ||
          feeds.get(l.to)?.length !== 1
        ) {
          partialA = partialW = true;
          continue;
        }
        if (child.kind === 'rail') {
          if (child.inputV !== null && child.inputV !== device.outputV) {
            partialA = partialW = true;
            continue;
          }
          if (device.outputV === null || device.outputV !== child.outputV) mixed = true;
          count(child);
          continue;
        }
        loads.set(child.id, child);
        if (
          !documented(output) ||
          !documented(child) ||
          output.quantity !== 1 ||
          output.outputV === null ||
          output.outputV !== child.inputV
        ) {
          partialA = partialW = true;
          continue;
        }
        if (child.amps === null) partialA = true;
        else amps = (amps ?? 0) + child.amps * child.quantity;
        if (child.watts === null) partialW = true;
        else watts = (watts ?? 0) + child.watts * child.quantity;
      }
    }
    count(device);
    return {
      device,
      loads: [...loads.values()],
      amps: mixed ? null : amps,
      watts,
      partialA: partialA || mixed,
      partialW,
    };
  });
}

type Flag = (d: Device, level: Finding['level'], text: string, lead?: Lead) => void;
function limits(summary: RailSummary, flag: Flag) {
  const { device: d, amps, watts, partialA, partialW } = summary;
  if (d.quantity !== 1)
    flag(d, 'unknown', 'Record each output separately. Limits cannot be combined by quantity.');
  if (!documented(d) || d.quantity !== 1) return;
  if (d.limitA === null && d.limitW === null)
    flag(d, 'unknown', 'Record a current or power limit for this output.');
  function compare(value: number | null, partial: boolean, limit: number | null, unit: string) {
    if (limit === null) return;
    if (value !== null && value > limit + Number.EPSILON * 256 * Math.max(value, limit)) {
      flag(
        d,
        'conflict',
        (partial ? 'At least ' : '') +
          Number(value.toPrecision(12)) +
          ' ' +
          unit +
          ' exceeds the recorded limit of ' +
          limit +
          ' ' +
          unit +
          '.',
      );
    } else if (partial || value === null)
      flag(
        d,
        'unknown',
        'Incomplete ' + unit + ' comparison. Check sources, voltages and per-unit loads.',
      );
  }
  compare(amps, partialA, d.limitA, 'A');
  compare(watts, partialW, d.limitW, 'W');
}

export function port(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/^0+(\d+)$/, '$1');
}

// A numeric port is the first one-based channel. A named connector can contribute
// to channel demand but cannot establish which physical channel numbers it uses.
function channels(d: Device, leads: Lead[], devices: Map<string, Device>, flag: Flag) {
  const spans: { start: number; end: number; label: string }[] = [];
  let demand = 0;
  if (d.channels === null) flag(d, 'unknown', 'Record the available channel count.');
  for (const l of leads) {
    const child = devices.get(l.to);
    if (!child || !supported(l.kind, d.kind, child.kind)) continue;
    if (child.channels === null) {
      flag(child, 'unknown', 'Record the required channel count.', l);
      continue;
    }
    const count = child.channels * (l.kind === 'lighting' ? child.quantity : 1);
    demand += count;
    const name = port(l.fromPort);
    if (!/^\d+$/.test(name)) {
      if (name)
        flag(child, 'unknown', 'Named output. Verify the channel range on ' + d.label + '.', l);
      continue;
    }
    const start = Number(name),
      end = start + count - 1;
    if (start < 1 || !Number.isSafeInteger(end)) {
      flag(child, 'conflict', 'Use a one-based channel number or a named output.', l);
      continue;
    }
    if (d.channels !== null && end > d.channels)
      flag(child, 'conflict', 'Channel ' + end + ' exceeds ' + d.label + ' capacity.', l);
    const overlap = spans.find((s) => start <= s.end && end >= s.start);
    if (overlap)
      flag(
        child,
        'conflict',
        'Channel range overlaps ' + overlap.label + ' on ' + d.label + '.',
        l,
      );
    spans.push({ start, end, label: child.label });
  }
  if (d.channels !== null && demand > d.channels)
    flag(
      d,
      'conflict',
      'Connected paths require at least ' +
        demand +
        ' channels. Recorded capacity is ' +
        d.channels +
        '.',
    );
}

function needs(d: Device, kind: LeadKind) {
  switch (kind) {
    case 'power':
      return (
        light(d.kind) ||
        ['load', 'driver', 'fan', 'amplifier', 'protection', 'supply', 'rail'].includes(d.kind) ||
        (d.kind !== 'inlet' && (d.inputV !== null || d.amps !== null || d.watts !== null))
      );
    case 'usb':
      return ['hub', 'plug', 'encoder', 'usb'].includes(d.kind);
    case 'audio':
      return ['volume', 'amplifier', 'speaker', 'sub'].includes(d.kind);
    case 'lighting':
      return light(d.kind) && d.channels !== null;
    default:
      return false;
  }
}

function paths(
  plan: Electronics,
  kind: LeadKind,
  root: DeviceKind,
  leads: Lead[],
  devices: Map<string, Device>,
  flag: Flag,
) {
  const incoming = byEnd(leads, 'to'),
    outgoing = byEnd(leads, 'from');
  const seen = new Set<string>(),
    active = new Set<string>();
  function visit(d: Device) {
    if (seen.has(d.id)) return;
    active.add(d.id);
    for (const l of outgoing.get(d.id) ?? []) {
      const child = devices.get(l.to);
      if (!child) continue;
      if (active.has(child.id))
        flag(d, 'conflict', leadKinds[kind] + ' cycle back to ' + child.label + '.', l);
      else visit(child);
    }
    active.delete(d.id);
    seen.add(d.id);
  }
  // Reachability is independent of lead order. A cycle cannot manufacture a source.
  function downstream(start: DeviceKind) {
    const reached = new Set<string>();
    function follow(id: string) {
      if (reached.has(id)) return;
      reached.add(id);
      for (const l of outgoing.get(id) ?? []) follow(l.to);
    }
    for (const d of plan.devices) if (d.kind === start) follow(d.id);
    return reached;
  }
  const reachable = downstream(root);
  const amplified = kind === 'audio' ? downstream('amplifier') : undefined;
  for (const d of plan.devices) {
    visit(d);
    const parents = incoming.get(d.id) ?? [];
    const children = outgoing.get(d.id) ?? [];
    if (needs(d, kind) || parents.length) {
      if (!reachable.has(d.id)) {
        const title =
          kind === 'power'
            ? 'an equipment inlet through a protected branch'
            : kind === 'audio'
              ? 'an audio source'
              : kind === 'lighting'
                ? 'a light controller'
                : 'a USB host';
        flag(d, 'unknown', 'Missing path from ' + title + '.');
      }
      if (parents.length > 1 && kind !== 'audio')
        flag(
          d,
          'conflict',
          'Multiple ' + leadKinds[kind] + ' inputs. Check duplicate connections.',
        );
      if (amplified && (d.kind === 'speaker' || d.kind === 'sub') && !amplified.has(d.id))
        flag(
          d,
          'unknown',
          'No amplifier on this path. Verify the amplification and channel requirements.',
        );
    }
    if (children.length && (kind === 'lighting' || kind === 'audio'))
      channels(d, children, devices, flag);
    if (kind === 'usb' && d.kind === 'plug' && children.length > 1)
      flag(
        d,
        'conflict',
        'A detachable plug has multiple downstream devices. Check for a missing hub.',
      );
    if (
      !children.length &&
      (d.kind === root ||
        (kind === 'power' && (distribution(d) || d.kind === 'protection')) ||
        (kind === 'audio' && (d.kind === 'volume' || d.kind === 'amplifier')) ||
        (kind === 'usb' && (d.kind === 'hub' || d.kind === 'plug')))
    )
      flag(d, 'unknown', 'No downstream ' + leadKinds[kind] + ' connection recorded.');
  }
}

// The editor also lists missing cable details on legacy plans. The topology
// planner checks recorded selections without requiring a physical cable spec.
export function electronicsChecks(plan: Electronics, missingCables = false): Finding[] {
  const findings: Finding[] = [];
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const flag: Flag = (d, level, text, l) => {
    findings.push({
      device: d.id,
      level,
      message: d.label + ' · ' + text,
      ...(l ? { lead: l.id } : {}),
    });
  };
  const parts = new Map<string, string>();
  for (const d of plan.devices) {
    if (
      !documented(d) &&
      (distribution(d) ||
        d.channels !== null ||
        [d.inputV, d.outputV, d.amps, d.watts, d.limitA, d.limitW].some((v) => v !== null))
    )
      flag(d, 'unknown', 'Record the source and whether the values are published or measured.');
    if (d.kind === 'strip' && d.length === null)
      flag(d, 'unknown', 'Measure the length of each strip segment.');
    if (d.kind === 'encoder' || d.kind === 'plug') {
      if (!d.part) flag(d, 'unknown', 'Identify the attached encoder or removable panel.');
      else if (d.kind === 'encoder' && !/^encoder:.+/.test(d.part)) {
        if (d.part.startsWith('board:'))
          flag(d, 'unknown', 'Confirm which Wiring encoder matches the mounted board.');
        else flag(d, 'conflict', 'Attach a Wiring encoder or a mounted board to this device.');
      } else if (d.part.startsWith('encoder:') || d.part.startsWith('panel:')) {
        const other = parts.get(d.part);
        if (other) flag(d, 'conflict', 'This USB attachment is also assigned to ' + other + '.');
        parts.set(d.part, d.label);
      }
    }
  }
  const valid: Lead[] = [];
  const pairs = new Set<string>(),
    used = new Map<string, string>();
  for (const l of plan.leads) {
    if (l.kind === 'air') continue;
    const a = devices.get(l.from),
      b = devices.get(l.to);
    if (missingCables || l.usb || l.switchHarness || (l.kind === 'usb' && l.link))
      findings.push(...cableChecks(l, a, b));
    if (!a || !b) {
      findings.push({
        level: 'unknown',
        lead: l.id,
        message: l.label + ' · Missing endpoint. Choose both devices.',
      });
      continue;
    }
    const from = port(l.fromPort),
      to = port(l.toPort);
    const pair = JSON.stringify([l.kind, a.id, from, b.id, to]);
    if (pairs.has(pair))
      flag(
        b,
        'conflict',
        'Duplicate ' + leadKinds[l.kind] + ' connection from ' + a.label + '.',
        l,
      );
    pairs.add(pair);
    if (a === b || !supported(l.kind, a.kind, b.kind)) {
      flag(
        b,
        'conflict',
        'Unsupported ' +
          leadKinds[l.kind] +
          ' path from ' +
          a.label +
          '. Check the roles and direction.',
        l,
      );
      continue;
    }
    valid.push(l);
    if (l.kind === 'power') {
      if (b.kind === 'rail' && b.inputV === null) continue;
      const direct = a.kind === 'protection' && b.kind !== 'supply';
      if (direct && b.inputV === null)
        flag(b, 'unknown', 'Record the input voltage for this branch load.', l);
      else if (a.outputV !== null && b.inputV !== null && a.outputV !== b.inputV) {
        flag(
          b,
          'conflict',
          a.label + ' outputs ' + a.outputV + ' V. Input is ' + b.inputV + ' V.',
          l,
        );
      } else if (
        (distribution(a) || a.outputV !== null || b.inputV !== null) &&
        (a.outputV === null || b.inputV === null)
      )
        flag(b, 'unknown', 'Check input voltage against ' + a.label + ' output voltage.', l);
      if ((distribution(a) || direct) && b.kind !== 'rail' && b.amps === null && b.watts === null)
        flag(b, 'unknown', 'Record the per-unit current or power load.', l);
      continue;
    }
    if (l.kind === 'signal') continue;
    if (!from || !to || !l.connector.trim())
      flag(b, 'unknown', 'Identify both ports and the connector on ' + l.label + '.', l);
    for (const [device, side, name] of [
      [a, 'output', from],
      [b, 'input', to],
    ] as const) {
      if (!name) continue;
      const key = JSON.stringify([l.kind, device.id, side, name]);
      const prior = used.get(key);
      if (prior)
        flag(
          device,
          'conflict',
          'Duplicate ' +
            leadKinds[l.kind] +
            ' ' +
            side +
            ' ' +
            name +
            ' on ' +
            prior +
            ' and ' +
            l.label +
            '.',
          l,
        );
      used.set(key, l.label);
    }
  }
  for (const [kind, root] of [
    ['power', 'inlet'],
    ['usb', 'host'],
    ['audio', 'source'],
    ['lighting', 'driver'],
  ] as const)
    paths(
      plan,
      kind,
      root,
      valid.filter((l) => l.kind === kind),
      devices,
      flag,
    );
  for (const summary of powerSummary(plan)) limits(summary, flag);
  return findings;
}
