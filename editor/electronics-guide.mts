import { cableText } from './electronics-usb.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  deviceKinds,
  leadKinds,
  type Device,
  type Lead,
  type Electronics,
  type Location,
  type Value,
} from './electronics-model.mjs';
import { powerSummary, type RailSummary } from './electronics-checks.mjs';
import { inspectElectronics, references } from './electronics-project.mjs';
import { routeInfo, routeSvg, routeScene } from './electronics-routes.mjs';
import {
  measurements,
  documentHtml,
  section,
  table,
  paragraph,
  escapeText,
  type Unit,
} from './plan-document.mjs';
import type { Wiring } from './wire-model.mjs';

export const limits =
  'Planning only. Confirm ratings, branch protection, pinouts, temperatures, clearances and actual operation independently.';
export const measure = (n: Value, unit: string) =>
  n === null ? 'Unknown' : Number(n.toPrecision(9)) + ' ' + unit;
export function railText(r: RailSummary) {
  const d = r.device;
  return [
    measure(d.outputV, 'V'),
    measure(r.amps, 'A') + (r.partialA ? ' partial' : '') + ' / ' + measure(d.limitA, 'A'),
    measure(r.watts, 'W') + (r.partialW ? ' partial' : '') + ' / ' + measure(d.limitW, 'W'),
  ].join(' · ');
}
export function endpoint(plan: Electronics, id: string, port: string) {
  const d = plan.devices.find((v) => v.id === id);
  return (d ? d.label : 'Open end') + (port ? ' · ' + port : '');
}
// Each connection appears once. A shared destination or a loop closes
// with a reference to the existing row instead of recursing indefinitely.
export interface Branch {
  device: Device | undefined;
  lead: Lead | undefined;
  depth: number;
}
export function branches(plan: Electronics, filter = '') {
  const rows: Branch[] = [];
  const links = plan.leads.filter((l) => !filter || l.kind === filter);
  const expanded = new Set<string>();
  const visited = new Set<string>();
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  function visit(device: Device | undefined, lead: Lead | undefined, depth: number) {
    if (lead) {
      if (visited.has(lead.id)) return;
      visited.add(lead.id);
    }
    rows.push({ device, lead, depth });
    if (!device || expanded.has(device.id)) return;
    expanded.add(device.id);
    for (const l of links) if (l.from === device.id) visit(devices.get(l.to), l, depth + 1);
  }
  for (const d of plan.devices)
    if (!links.some((l) => l.to === d.id) && (!filter || links.some((l) => l.from === d.id)))
      visit(d, undefined, 0);
  for (const l of links)
    if (!visited.has(l.id)) {
      if (!l.from) visit(devices.get(l.to), l, 0);
      else visit(devices.get(l.from), undefined, 0);
    }
  return rows;
}
export function electronicsGuide(c: Cabinet, unit: Unit, digest: string, wiring?: Wiring) {
  const plan = c.electronics;
  if (!plan) throw Error('Add a device before exporting.');
  const refs = references(c, wiring),
    scene = routeScene(c);
  const len = measurements(unit).length;
  const xyz = (p: Location) => [p.x, p.y, p.z].map(len).join(' / ');
  const e = escapeText;
  const findings = inspectElectronics(c, plan, wiring);
  const forest = Object.entries(leadKinds)
    .map(([kind, title]) => {
      const rows = branches(plan, kind);
      if (!rows.length) return '';
      return (
        section(title) +
        rows
          .map(
            ({ device: d, lead: l, depth }) =>
              '<div class="branch" style="margin-inline-start:' +
              Math.min(depth, 8) * 0.8 +
              'rem">' +
              (l ? e(endpoint(plan, l.from, l.fromPort) + ' → ' + l.label + ' → ') : '') +
              '<b>' +
              e(d?.label ?? 'Open end') +
              '</b>' +
              e(l?.toPort ? ' · ' + l.toPort : '') +
              '</div>',
          )
          .join('')
      );
    })
    .join('');
  const content =
    section('Electronics Studio') +
    paragraph(limits) +
    paragraph(
      'Cabinet revision ' +
        digest +
        '. Wiring references use the current project. Keep the matching project ZIP for terminal assignments. Blank measurements remain unknown.',
    ) +
    table(
      'Devices and sources',
      ['Name', 'Role', 'Hardware', 'Evidence', 'Reference'],
      plan.devices.map((d) => [
        d.label,
        deviceKinds[d.kind],
        d.part ? (refs.parts.get(d.part) ?? 'Missing part') : 'Separate',
        d.evidence,
        d.source || 'Unknown',
      ]),
    ) +
    table(
      'Inputs per unit',
      ['Device', 'Count', 'Voltage', 'Current', 'Power', 'Channels', 'Length each'],
      plan.devices.map((d) => [
        d.label,
        String(d.quantity),
        measure(d.inputV, 'V'),
        measure(d.amps, 'A'),
        measure(d.watts, 'W'),
        String(d.channels ?? '—'),
        len(d.length),
      ]),
    ) +
    table(
      'Supply and rail comparisons',
      ['Source', 'Output · subtotal / limit', 'Loads'],
      powerSummary(plan).map((r) => [
        r.device.label,
        railText(r),
        r.loads.map((d) => d.label).join(', '),
      ]),
    ) +
    paragraph(
      'Partial subtotals exclude missing or incompatible values. A subtotal within a recorded limit does not establish capacity.',
    ) +
    forest +
    section('Physical routes') +
    paragraph(
      'Dimensions from the left, rear and base, in that order. Route estimates include the service loop. Check the measured cut separately.',
    ) +
    table(
      'Positions',
      ['Device', 'Port override X / Y / Z', 'Free space'],
      plan.devices.map((d) => [
        d.label,
        [d.x, d.y, d.z].every((n) => n === null)
          ? d.part
            ? 'Follow attachment'
            : 'Unknown'
          : xyz(d),
        len(d.clearance),
      ]),
    ) +
    plan.leads
      .map((l) => {
        const r = routeInfo(c, plan, l, scene);
        const path = [
          endpoint(plan, l.from, l.fromPort),
          ...l.points.map((p, i) => p.label || 'Waypoint ' + (i + 1)),
          endpoint(plan, l.to, l.toPort),
        ];
        return (
          '<section class="route"><h3>' +
          e(l.label + ' · ' + leadKinds[l.kind]) +
          '</h3>' +
          paragraph(path.join(' → ')) +
          (cableText(l) ? paragraph(cableText(l)) : '') +
          routeSvg(c, plan, l, scene) +
          table(
            'Path points',
            ['Name', 'X / Y / Z'],
            r.points.map((p, i) => [path[i] ?? 'Point', p ? xyz(p) : 'Unknown']),
          ) +
          paragraph('Route ' + len(r.distance)) +
          (l.kind === 'air'
            ? ''
            : paragraph(
                'Loop ' +
                  len(l.slack) +
                  ' · Estimated ' +
                  len(r.estimate) +
                  ' · Cut ' +
                  len(l.cut) +
                  ' · Difference ' +
                  len(r.remaining),
              ) +
              paragraph(
                'Harness ' +
                  (l.harness || '—') +
                  ' · Connector ' +
                  (l.connector || '—') +
                  (l.link ? ' · Wiring ' + (refs.links.get(l.link) ?? 'Missing lead') : ''),
              )) +
          '</section>'
        );
      })
      .join('') +
    section('Checks') +
    (findings.length
      ? table(
          'Open items',
          ['Status', 'Review'],
          findings.map((f) => [f.level, f.message]),
        )
      : paragraph('No modeled conflict reported. ' + limits));
  return documentHtml(
    'cabinet',
    c.label + ' · Electronics',
    digest,
    unit,
    content,
    false,
    '.route svg{display:block;width:100%;max-width:35rem;height:auto}.branch{border-left:2px solid #6c7883;padding:.3em .6em;margin:.2em 0} .route h3{break-after:avoid} table,td,th{overflow-wrap:anywhere} .branch{break-inside:avoid}',
  );
}
