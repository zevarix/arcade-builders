import { cabinetVersion, cabinetStructure, type Cabinet } from './cabinet-model.mjs';
import { cabinetPanels } from './wire-targets.mjs';
import type { Wiring } from './wire-model.mjs';
import { attachments, deviceChecks, routeInfo, routeScene } from './electronics-routes.mjs';
import { electronicsChecks } from './electronics-checks.mjs';
import {
  validateElectronics,
  newDevice,
  newLead,
  emptyElectronics,
  type DeviceKind,
  type LeadKind,
  type Device,
  type Electronics,
  type Lead,
  type Finding,
} from './electronics-model.mjs';

export interface Trace {
  link?: string;
  target?: string;
  board?: string;
}
export function withElectronics(c: Cabinet, plan: Electronics) {
  const result = { ...c };
  const checked = validateElectronics(plan);
  if (checked.devices.length || checked.leads.length) result.electronics = checked;
  else delete result.electronics;
  result.schemaVersion = cabinetVersion(result);
  cabinetStructure(result);
  return result;
}
export function references(c: Cabinet, wiring?: Wiring) {
  const parts = new Map(attachments(c).map((a) => [a.id, a.label]));
  const links = new Map<string, string>();
  const targets = new Map<string, string>();
  // Within a detachable controller every return must remain in that
  // controller, even when both sticks reference the same encoder.
  const ground = new Map<string, string>();
  const resolved = new Set<string>();
  const availableGrounds = new Set<string>();
  const leads = new Map(wiring?.links.map((l) => [l.id, l]));
  for (const p of cabinetPanels(c)) {
    parts.set('panel:' + p.id, p.name);
    for (const t of p.targets) {
      const label = [p.name, t.name, t.label].join(' · ');
      targets.set(t.id, label);
      if (t.kind === 'ground') ground.set(t.id, p.id.startsWith('dock:') ? p.id : '');
      if (t.kind === 'lighting' || t.kind === 'signal' || t.kind === 'external')
        parts.set('control:' + t.id, label);
    }
  }
  for (const [i, b] of (wiring?.boards ?? []).entries())
    parts.set('encoder:' + b.id, 'Encoder ' + (i + 1) + ' · ' + b.name);
  for (const l of wiring?.links ?? []) {
    const board = wiring?.boards.find((b) => b.id === l.board);
    const name = targets.get(l.target);
    const seen = new Set<string>();
    let end: typeof l | undefined = l;
    while (end?.via) {
      if (seen.has(end.id) || end.pin || !board?.common || !ground.has(end.target)) {
        end = undefined;
        break;
      }
      seen.add(end.id);
      end = leads.get(end.via);
      if (end && (ground.get(end.target) !== ground.get(l.target) || end.board !== l.board))
        end = undefined;
    }
    const pin = board?.terminals.find((t) => t.id === end?.pin && (!l.via || t.kind === 'ground'));
    if (pin && name) resolved.add(l.id);
    if (ground.has(l.target) && pin?.kind === 'ground' && pin.status === 'available')
      availableGrounds.add(l.id);
    const label = [
      l.tag || l.action,
      name ?? 'Other or missing control',
      board?.name ?? 'Missing board',
      pin?.label ?? 'Missing terminal',
    ]
      .filter(Boolean)
      .join(' · ');
    links.set(l.id, label);
  }
  return { parts, links, targets, resolved, availableGrounds };
}
export function inspectElectronics(c: Cabinet, plan: Electronics, wiring?: Wiring) {
  const refs = references(c, wiring);
  const scene = routeScene(c);
  const findings: Finding[] = [...electronicsChecks(plan, true), ...deviceChecks(c, plan)];
  for (const d of plan.devices) {
    if (/^(encoder|panel|control):/.test(d.part) && !refs.parts.has(d.part))
      findings.push({
        level: 'unknown',
        device: d.id,
        message:
          d.label + ' · Open the matching project or relink the missing panel, control or encoder.',
      });
  }
  const linked = new Set<string>();
  for (const l of plan.leads) {
    const w = wiring?.links.find((v) => v.id === l.link);
    const returns = l.switchHarness?.returns;
    if (returns && returns !== 'unknown' && w && wiring) {
      const board = wiring.boards.find((b) => b.id === w.board);
      // Only the last segment identifies the contact. Keep the dock slot
      // and coin mechanism so identical controls cannot borrow a return.
      const target = w.target.slice(0, w.target.lastIndexOf(':') + 1) + 'ground';
      const matches = wiring.links.filter((v) => v.target === target);
      const ground = matches.length === 1 ? matches[0] : undefined;
      const available = ground && refs.availableGrounds.has(ground.id);
      // The root terminates directly on the board but also carries its children.
      const children = ground ? wiring.links.filter((v) => v.via === ground.id) : [];
      const chained = !!ground?.via || children.length > 0;
      if (
        children.some((v) => !refs.availableGrounds.has(v.id)) ||
        (ground?.board && w.board && ground.board !== w.board) ||
        (returns !== 'individual' && board && !board.common) ||
        (returns === 'individual' && chained) ||
        (returns === 'chain' && available && !chained)
      )
        findings.push({
          level: 'conflict',
          lead: l.id,
          message:
            l.label +
            ' · Return arrangement differs from Wiring. Verify the encoder and ground links.',
        });
      else if (!available)
        findings.push({
          level: 'unknown',
          lead: l.id,
          message: l.label + ' · Verify the matching ground return in Wiring.',
        });
    }
    if (l.link) {
      if (linked.has(l.link))
        findings.push({
          level: 'conflict',
          lead: l.id,
          message: l.label + ' · This Wiring lead is already assigned.',
        });
      linked.add(l.link);
      if (!refs.resolved.has(l.link))
        findings.push({
          level: 'unknown',
          lead: l.id,
          message: l.label + ' · Verify the project, control and terminal in Wiring.',
        });
      if (w)
        for (const d of plan.devices.filter((d) => d.id === l.from || d.id === l.to)) {
          if (
            (d.part.startsWith('encoder:') && d.part !== 'encoder:' + w.board) ||
            (d.part.startsWith('control:') && d.part !== 'control:' + w.target)
          )
            findings.push({
              level: 'conflict',
              lead: l.id,
              message: l.label + ' · The Wiring assignment differs from ' + d.label + '.',
            });
        }
    }
    findings.push(...routeInfo(c, plan, l, scene).findings);
  }
  return findings;
}
export function focusFor(plan: Electronics, t: Trace) {
  const lead = t.link ? plan.leads.find((l) => l.link === t.link) : undefined;
  const control = t.target ? plan.devices.find((d) => d.part === 'control:' + t.target) : undefined;
  const encoder = t.board ? plan.devices.find((d) => d.part === 'encoder:' + t.board) : undefined;
  return lead?.id ?? control?.id ?? encoder?.id ?? '';
}
export function wireFor(plan: Electronics, selection: string): Trace | undefined {
  const l = plan.leads.find((v) => v.id === selection);
  if (l?.link) return { link: l.link };
  const ends = l ? [l.from, l.to] : [selection];
  const control = plan.devices.find((d) => ends.includes(d.id) && d.part.startsWith('control:'));
  if (control) return { target: control.part.slice(8) };
  for (const id of ends) {
    const p = plan.devices.find((v) => v.id === id)?.part;
    if (p?.startsWith('encoder:')) return { board: p.slice(8) };
  }
  return undefined;
}
// Follow ancestors and descendants separately. Sharing an upstream source
// does not make a sibling another hop along a selected output.
export function connected(plan: Electronics, id: string) {
  const lead = plan.leads.find((l) => l.id === id);
  const result = new Set([id]);
  for (const side of ['to', 'from'] as const) {
    const other = side === 'from' ? 'to' : 'from';
    const queue = [lead ? lead[side] : id];
    const seen = new Set<string>();
    while (queue.length) {
      const here = queue.pop();
      if (!here || seen.has(here)) continue;
      seen.add(here);
      result.add(here);
      for (const l of plan.leads)
        if (l[other] === here) {
          result.add(l.id);
          queue.push(l[side]);
        }
    }
  }
  return result;
}
// A proposed topology only. Do not infer terminal assignments, measurements,
// ratings or which encoder belongs to a player from the order of the boards.
export function draftPlan(c: Cabinet, wiring?: Wiring): Electronics {
  const plan = emptyElectronics();
  function device(kind: DeviceKind, label: string, part = '') {
    const d = { ...newDevice(kind), label: label.trim().slice(0, 80) || kind, part };
    plan.devices.push(d);
    return d;
  }
  function connect(kind: LeadKind, a: Device, b: Device, label: string) {
    const lead = { ...newLead(kind, a.id, b.id), label: label.trim().slice(0, 80) || kind };
    plan.leads.push(lead);
    return lead;
  }
  const inlet = device('inlet', 'Cabinet inlet'),
    branch = device('protection', 'Branch protection'),
    supply = device('supply', 'Device supply');
  connect('power', inlet, branch, 'Incoming branch');
  connect('power', branch, supply, 'Supply feed');
  const power = (d: Device) => connect('power', supply, d, d.label + ' feed');
  const host = device('host', 'Host'),
    hub = device('hub', 'Controller hub');
  connect('usb', host, hub, 'Hub upstream');
  const dock = cabinetPanels(c).filter((p) => p.id.startsWith('dock:'));
  for (const panel of dock)
    connect('usb', hub, device('plug', panel.name, 'panel:' + panel.id), panel.name);
  for (const b of wiring?.boards ?? [])
    device('encoder', b.name.trim() || 'Encoder', 'encoder:' + b.id);
  const equipment = c.equipment;
  if (equipment?.display)
    connect('power', branch, device('load', 'Display', 'display'), 'Display feed');
  if (equipment?.marquee) power(device('marquee', 'Marquee', 'marquee'));
  for (const m of equipment?.modules ?? []) {
    const part = 'module:' + m.id;
    if (m.kind === 'power' && !supply.part) {
      supply.part = part;
      supply.label = m.label.trim().slice(0, 80) || supply.label;
    } else if (m.kind === 'computer' && !host.part) {
      host.part = part;
      host.label = m.label.trim().slice(0, 80) || host.label;
    } else
      device(
        (
          {
            power: 'supply',
            audio: 'amplifier',
            fan: 'fan',
            filter: 'filter',
            computer: 'host',
            other: 'load',
          } as const
        )[m.kind],
        m.label,
        part,
      );
  }
  for (const v of c.review?.vents ?? [])
    if (v.kind !== 'exclusion') device('vent', v.label, 'vent:' + v.id);
  const kinds = new Map<string, DeviceKind>([
    ['speaker', 'speaker'],
    ['sub', 'sub'],
    ['volume', 'volume'],
    ['amp', 'amplifier'],
    ['strip', 'strip'],
    ['driver', 'driver'],
    ['lightbox', 'marquee'],
    ['led', 'button'],
    ['supply', 'supply'],
    ['psu', 'supply'],
    ['usb', 'plug'],
    ['power', 'inlet'],
  ]);
  for (const a of c.accessories ?? []) {
    const k = kinds.get(a.kind);
    if (!k || a.face === 'floor') continue;
    const part = 'accessory:' + a.id;
    const d =
      k === 'inlet' && !inlet.part
        ? inlet
        : k === 'supply' && !supply.part
          ? supply
          : device(k, a.label, part);
    d.label = a.label.trim().slice(0, 80) || d.label;
    d.part = part;
    if (k === 'strip') d.length = a.stripLength;
  }
  if (plan.devices.length > 128)
    throw Error('More than 128 devices. Add the devices you need individually.');
  return validateElectronics(plan);
}
export function removeRecord(plan: Electronics, id: string) {
  if (plan.leads.some((l) => l.to === id || l.from === id))
    throw Error('Move or remove the attached connections first.');
  return {
    devices: plan.devices.filter((d) => d.id !== id),
    leads: plan.leads.filter((l) => l.id !== id),
  };
}
export function replaceRecord(plan: Electronics, item: Device | Lead) {
  function update<T extends Device | Lead>(rows: T[], value: T) {
    return rows.some((d) => d.id === value.id)
      ? rows.map((d) => (d.id === value.id ? value : d))
      : [...rows, value];
  }
  return 'from' in item
    ? { ...plan, leads: update(plan.leads, item) }
    : { ...plan, devices: update(plan.devices, item) };
}
