import { dockBindings } from './auto-electronics.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { attachments, locate, routePoints } from './electronics-geometry.mjs';
import { measure } from './electronics-guide.mjs';
import {
  deviceKinds,
  emptyElectronics,
  leadKinds,
  type Device,
  type Electronics,
  type Lead,
} from './electronics-model.mjs';
import { inspectElectronics, references } from './electronics-project.mjs';
import { cableText } from './electronics-usb.mjs';
import { node } from './legend-elements.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import type { Wiring } from './wire-model.mjs';

interface Entry {
  panel?: string;
  title: string;
  lines: string[];
  checks: string[];
}

// Follow a single physical cable chain upstream, never a sibling on a shared hub.
// A plug without a verified board association can show only its own incoming path.
function cases(
  c: Cabinet,
  plan: Electronics,
  wiring: Wiring | undefined,
  label: (id: string) => string,
  usb: Lead[],
): Entry[] {
  return dockBindings(c, wiring).map(({ panel, board }) => {
    const checks: string[] = [];
    const plugs = plan.devices.filter((d) => d.kind === 'plug' && d.part === 'panel:' + panel.id);
    const encoders = board
      ? plan.devices.filter((d) => d.kind === 'encoder' && d.part === 'encoder:' + board.id)
      : [];
    const plug = plugs.length === 1 ? plugs[0] : undefined;
    const encoder = encoders.length === 1 ? encoders[0] : undefined;
    if (!board) checks.push('Verify an independent encoder signal assignment in Wiring.');
    else if (!encoder) checks.push('Match one Electronics encoder to this Wiring board.');
    if (plugs.length > 1) checks.push('Multiple plugs reference this case.');
    const devices: Device[] = [],
      links: Lead[] = [];
    let current = encoder ?? plug;
    while (current) {
      if (devices.includes(current)) {
        checks.push('USB cycle. Check cable direction.');
        break;
      }
      devices.unshift(current);
      if (current.kind === 'host') break;
      const id = current.id;
      const incoming = usb.filter((l) => l.to === id);
      const next = incoming[0];
      if (incoming.length !== 1 || !next) {
        checks.push(incoming.length ? 'More than one USB input.' : 'Missing USB input.');
        break;
      }
      links.unshift(next);
      current = plan.devices.find((d) => d.id === next.from);
    }
    if (devices[0]?.kind !== 'host') checks.push('Host path incomplete.');
    if (
      encoder &&
      ((plug && !devices.includes(plug)) ||
        devices.some((d) => d.kind === 'plug' && d.part.startsWith('panel:dock:') && d !== plug))
    )
      checks.push('Check the encoder against this case’s detachable plug.');
    if (plug && usb.filter((l) => l.from === plug.id).length !== 1)
      checks.push('Confirm one downstream cable from the case plug.');
    if (links.some((l) => l.usb?.data === 'power')) checks.push('Power only on the USB path.');
    if (links.some((l) => !l.usb || l.usb.data === 'unknown'))
      checks.push('USB data capability unknown.');
    if (panel.removalCable === 'connected' && links.some((l) => !l.slack))
      checks.push('Verify service slack with the case removed.');
    if (panel.removalCable === 'unknown')
      checks.push('Record cable handling during removal in Dock.');
    if (panel.removalCable === 'absent' && links.length)
      checks.push('Dock records no removal cable. Check the USB path before lifting.');
    const lines = [
      'Plug · ' +
        (plug ? label(plug.id) : 'Unconfirmed') +
        ' · Removal cable · ' +
        (panel.removalCable ?? 'unknown'),
      'Encoder · ' +
        (board ? board.name.trim() || 'Unnamed encoder' : 'Unconfirmed') +
        (encoder
          ? ' · ' +
            measure(encoder.amps, 'A') +
            ' each · ' +
            (encoder.source.trim() ? encoder.evidence : 'unverified')
          : ''),
    ];
    const targets = new Set(panel.targets.filter((t) => t.kind === 'signal').map((t) => t.id));
    const signals = wiring?.links.filter((link) => targets.has(link.target)) ?? [];
    const inside = new Set(signals.map((l) => l.plug.trim()).filter(Boolean));
    lines.push('Wiring signal plugs · ' + ([...inside].join(', ') || 'Unknown'));
    if (devices.length) lines.push(devices.map((d) => label(d.id)).join(' → '));
    if (links.length) lines.push(links.map((l) => 'USB ' + (usb.indexOf(l) + 1)).join(' → '));
    return { title: panel.name, panel: panel.id, lines, checks };
  });
}

// Keep the same ID on the USB ledger, 3D route and printed labels. Air
// paths occupy rows in Other even though they never get wire labels.
export function assemblyConnectionTitles(plan: Electronics): Map<string, string> {
  const titles = new Map<string, string>();
  const totals = { usb: 0, signal: 0, other: 0 };
  for (const lead of plan.leads) {
    const type = lead.kind === 'usb' || lead.kind === 'signal' ? lead.kind : 'other';
    titles.set(lead.id, leadKinds[lead.kind] + ' ' + ++totals[type] + ' · ' + lead.label);
  }
  return titles;
}

export function usbLedger(c: Cabinet, unit: Unit, wiring?: Wiring) {
  const plan = c.electronics ?? emptyElectronics();
  const positions = attachments(c),
    refs = references(c, wiring),
    findings = inspectElectronics(c, plan, wiring);
  const { length, point } = measurements(unit);
  const checks = (id: string) =>
    findings.filter((f) => (f.lead ?? f.device) === id).map((f) => f.level + ' · ' + f.message);
  const labels = new Map(plan.devices.map((d, i) => [d.id, i + 1 + ' · ' + d.label]));
  const label = (id: string) => labels.get(id) ?? 'Open end';
  const usb = plan.leads.filter((l) => l.kind === 'usb');
  const end = (id: string, port: string) => label(id) + (port ? ' / ' + port : '');
  const titles = assemblyConnectionTitles(plan);
  function connection(l: Lead): Entry {
    const route = routePoints(positions, plan, l);
    const lines = [end(l.from, l.fromPort) + ' → ' + end(l.to, l.toPort)];
    const description = cableText(l);
    if (description) lines.push(description);
    if (l.kind !== 'air') {
      lines.push(
        l.harness || l.connector
          ? 'Harness · ' + (l.harness || 'Unknown') + ' · Connector · ' + (l.connector || 'Unknown')
          : 'Harness and connector unknown',
      );
      if (l.link) {
        const lead = wiring?.links.find((w) => w.id === l.link);
        lines.push(
          'Wiring · ' +
            (refs.links.get(l.link) ?? 'Missing lead') +
            ' · Plug · ' +
            (lead?.plug.trim() ? lead.plug : 'Unknown'),
        );
      }
    }
    lines.push(
      'Route ' +
        length(route.distance) +
        ' · ' +
        l.points.length +
        (l.points.length === 1 ? ' waypoint' : ' waypoints'),
    );
    if (l.kind !== 'air')
      lines.push(
        l.slack === null && l.cut === null
          ? 'Service loop and cut unknown'
          : 'Loop ' +
              length(l.slack) +
              ' · Estimate ' +
              length(route.estimate) +
              ' · Cut ' +
              length(l.cut),
      );
    return {
      title: titles.get(l.id) ?? l.label,
      lines,
      checks: checks(l.id),
    };
  }
  const devices = plan.devices.map((d): Entry => {
    const pos = locate(d, positions);
    const lines = [
      deviceKinds[d.kind] +
        ' · ' +
        (d.part ? (refs.parts.get(d.part) ?? 'Missing attachment') : 'Separate device'),
      pos.at ? 'X / Y / Z · ' + point(pos.at) : 'Position unknown',
    ];
    if (d.kind !== 'vent' && d.kind !== 'filter') {
      lines.push(
        d.inputV === null && d.amps === null && d.watts === null
          ? 'Input ratings unknown · Quantity ' + d.quantity
          : 'Input · ' +
              measure(d.inputV, 'V') +
              ' · ' +
              d.quantity +
              ' × ' +
              measure(d.amps, 'A') +
              ' · ' +
              measure(d.watts, 'W') +
              ' each',
        'Evidence · ' + d.evidence + ' · ' + (d.source || 'Reference missing'),
      );
    }
    return { title: label(d.id), lines, checks: checks(d.id) };
  });
  return {
    panels: cases(c, plan, wiring, label, usb),
    cables: usb.map(connection),
    switches: plan.leads.filter((l) => l.kind === 'signal').map(connection),
    devices,
    other: plan.leads.filter((l) => l.kind !== 'usb' && l.kind !== 'signal').map(connection),
  };
}

export function assemblyUsb(c: Cabinet, unit: Unit, root: HTMLElement, wiring?: Wiring) {
  const ledger = usbLedger(c, unit, wiring);
  const content = node('div', 'au-ledger');
  content.append(
    node('h2', '', 'USB & electronics'),
    node(
      'p',
      '',
      'Edit cable ends and switch harnesses in Electronics → Connections. Verify data, pin order and clearances on the hardware.',
    ),
  );
  function section(title: string, entries: Entry[], fallback = '') {
    if (!entries.length && !fallback) return;
    content.append(node('h3', '', title + ' · ' + entries.length));
    if (!entries.length) {
      content.append(node('p', '', fallback));
      return;
    }
    const grid = node('div', 'au-grid');
    for (const entry of entries) {
      const card = node('article', 'au-item');
      if (entry.panel) card.dataset['usbPanel'] = entry.panel;
      card.append(node('h4', '', entry.title), ...entry.lines.map((line) => node('p', '', line)));
      if (entry.checks.length) {
        const list = node('ul');
        list.append(...entry.checks.map((check) => node('li', '', check)));
        if (entries === ledger.panels) card.append(list);
        else {
          const details = node('details');
          details.append(node('summary', '', 'Review · ' + entry.checks.length), list);
          card.append(details);
        }
      }
      grid.append(card);
    }
    content.append(grid);
  }
  section('Removable cases', ledger.panels);
  section(
    'USB cables',
    ledger.cables,
    'Add a USB connection for each hop from host to controller.',
  );
  section(
    'Signal leads',
    ledger.switches,
    'Add Signal connections in Electronics to record encoder-side switch harnesses. Terminal assignments stay in Wiring.',
  );
  section(
    'Devices',
    ledger.devices,
    'Open Electronics to add devices or start a draft. Devices without positions also appear here.',
  );
  section('Other connections', ledger.other);
  root.replaceChildren(content);
}
