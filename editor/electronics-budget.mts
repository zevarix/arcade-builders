import type { Cabinet } from './cabinet-model.mjs';
import type { CostItem } from './cost-model.mjs';
import type { Link, Wiring } from './wire-model.mjs';
import {
  deviceKinds,
  leadKinds,
  type Device,
  type Electronics,
  type Lead,
} from './electronics-model.mjs';
import { attachments, routeLength } from './electronics-geometry.mjs';

// Resolve only explicit physical references. In particular, a free-form string
// in an imported cabinet cannot take over an unrelated budget or custom row.
function installedId(c: Cabinet, part: string) {
  if (/^(?:accessory|module):/.test(part)) return part;
  if (part.startsWith('board:')) return 'pcb:cabinet:' + part.slice(6);
  if (part === 'display') return 'display:main';
  if (part === 'marquee') return 'display:marquee';
  if (part.startsWith('encoder:')) return 'wiring:board:' + part.slice(8);
  const parts = 'control:parts:' + c.id + ':';
  const snapshot = 'control:snapshot:' + c.id + ':';
  const accessory = c.accessories?.find(
    (a) =>
      part.startsWith(parts + a.id + ':') ||
      (a.kind === 'led' && a.control && part.startsWith(snapshot + a.control + ':')),
  );
  return accessory ? 'accessory:' + accessory.id : '';
}
function deviceRow(device: Device): CostItem {
  const strip = device.kind === 'strip';
  const length = device.length;
  return {
    id: 'electronics:device:' + device.id,
    category: 'electronics',
    name: device.label,
    unit: strip ? 'ft' : 'each',
    quantity: strip ? (length === null ? null : (length * device.quantity) / 12) : device.quantity,
    source:
      'Electronics · ' +
      deviceKinds[device.kind] +
      (strip ? ' · ' + device.quantity + ' segments' : ''),
    hint: strip
      ? 'Total of segment lengths. Check cut spacing and stock width.'
      : 'Check hardware supplied with other assemblies.',
  };
}
function devices(
  rows: CostItem[],
  c: Cabinet,
  plan: Electronics,
  wiring: Wiring | undefined,
  referenced: Set<string>,
) {
  const existing = new Map(rows.map((r) => [r.id, r]));
  for (const device of plan.devices) {
    // A rail is an output of a supply. A vent represents an opening.
    if (device.kind === 'rail' || device.kind === 'vent') continue;
    const id = installedId(c, device.part);
    const row = existing.get(id);
    if (row) {
      // Keep the existing row ID, price basis and local stock. A role on an
      // installed assembly never adds a second copy of the assembly.
      row.hint = [
        row.hint,
        'Electronics · ' +
          device.label +
          (device.kind === 'strip'
            ? ' · ' +
              device.quantity +
              ' × ' +
              (device.length ?? '?') +
              ' in. Check supplied length.'
            : '.'),
      ]
        .filter(Boolean)
        .join(' ');
      continue;
    }
    // Detailed PC parts replace the host module in the main parts list.
    // Assigning a role to that module must not restore the whole PC.
    if (c.equipment?.modules.some((m) => m.kind === 'computer' && id === 'module:' + m.id))
      continue;
    const encoder =
      id.startsWith('wiring:board:') &&
      wiring?.boards.find((b) => 'encoder:' + b.id === device.part);
    if (encoder && referenced.has(encoder.id)) continue;
    const item = deviceRow(device);
    if (encoder) {
      item.id = id;
      item.name = encoder.name || 'Encoder';
      item.source = 'Wiring · ' + (encoder.revision || 'Revision unknown');
      item.quantity = 1;
    }
    rows.push(item);
    if (id) existing.set(id, item);
  }
}
function cables(
  rows: CostItem[],
  c: Cabinet,
  plan: Electronics,
  wiring: Wiring | undefined,
  leads: Link[],
  estimates: Map<string, number>,
) {
  const refs = attachments(c);
  const live = new Map(wiring?.links.map((l) => [l.id, l]));
  const included = new Set(leads.map((l) => l.id));
  const mapped = new Map<string, Lead[]>();
  const connectors = new Map<string, Set<string>>();
  const groups = new Map<string, Lead[]>();
  const estimate = (l: Lead) => routeLength(c, plan, l, refs);
  for (const lead of plan.leads) {
    if (lead.kind === 'air') continue;
    const wire = live.get(lead.link);
    if (wire && !included.has(wire.id)) continue;
    const harness = lead.harness.trim();
    const connector = lead.connector.trim() || wire?.plug.trim();
    if (connector) {
      const sockets = connectors.get(connector) ?? new Set<string>();
      sockets.add(harness ? 'group:' + harness : wire ? 'wire:' + wire.id : 'lead:' + lead.id);
      connectors.set(connector, sockets);
    }
    if (wire) {
      const routes = mapped.get(wire.id) ?? [];
      routes.push(lead);
      mapped.set(wire.id, routes);
      continue;
    }
    const key = harness ? 'group:' + lead.kind + ':' + harness : 'lead:' + lead.id;
    const group = groups.get(key) ?? [];
    group.push(lead);
    groups.set(key, group);
  }
  // Mapped routes describe existing leads. Keep the Wiring quote, use a final
  // cut before measured wire + slack, then estimate missing lengths only.
  const stock = rows.find((r) => r.id === 'wiring:wire');
  if (stock && mapped.size) {
    const cuts = leads.map((wire) => {
      const routes = mapped.get(wire.id);
      if (routes && routes.length > 1) return null;
      const route = routes?.[0];
      const measured =
        wire.length === null || wire.slack === null ? null : wire.length + wire.slack;
      return route?.cut ?? measured ?? (route ? estimate(route) : (estimates.get(wire.id) ?? null));
    });
    stock.quantity = feet(cuts);
    const estimated = leads.filter((wire, i) => {
      const route = mapped.get(wire.id)?.[0];
      return cuts[i] != null && route?.cut == null && (wire.length === null || wire.slack === null);
    }).length;
    stock.name = estimated ? 'Hookup wire · estimate' : 'Hookup wire';
    stock.source = leads.length + ' leads · Wiring · ' + estimated + ' estimated';
    stock.hint =
      'Includes ' +
      mapped.size +
      ' routed leads. A final cut takes priority over Wiring length plus slack, then a route estimate. Unmapped leads can use panel estimates. Resolve duplicate routes and missing lengths. Check gauges and colors.';
  }
  for (const [key, group] of groups) {
    const first = group[0];
    if (!first) continue;
    const cuts = group.map((l) => l.cut ?? estimate(l));
    rows.push({
      id: 'electronics:cable:' + key,
      name: leadKinds[first.kind] + ' cable · ' + (first.harness.trim() || first.label),
      category: 'electronics',
      unit: 'ft',
      quantity: feet(cuts),
      source:
        'Electronics · ' +
        group.length +
        ' leads · ' +
        group.filter((l) => l.cut !== null).length +
        ' measured cuts',
      hint: 'Each final cut includes its allowance. Other lengths use the route and explicit slack. Confirm type, gauge and actual cut before purchasing.',
    });
  }
  for (const [name, sockets] of connectors)
    rows.push({
      id: 'electronics:connector:' + name,
      name: 'Connector · ' + name,
      category: 'electronics',
      unit: 'each',
      quantity: sockets.size,
      source: 'Electronics · ' + name,
      hint: 'One per named harness, otherwise one per lead. Check mating halves and bundled plugs.',
    });
}
function feet(cuts: (number | null)[]) {
  let sum = 0;
  for (const cut of cuts) {
    if (cut === null) return null;
    sum += cut;
  }
  return sum / 12;
}

export function includeElectronics(
  rows: CostItem[],
  c: Cabinet,
  wiring: Wiring | undefined,
  leads: Link[],
  referenced: Set<string>,
  estimates = new Map<string, number>(),
) {
  if (!c.electronics) return;
  devices(rows, c, c.electronics, wiring, referenced);
  cables(rows, c, c.electronics, wiring, leads, estimates);
}
