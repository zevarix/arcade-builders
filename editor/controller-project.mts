import type { Electronics } from './electronics-model.mjs';
import type { ArtProject } from './art-model.mjs';
import {
  leadName,
  pinName,
  type TraceLead,
  traceModel,
  type TraceGroup,
} from './assembly-trace-model.mjs';
import { wirePanels, wireLength, type Wiring } from './wire-model.mjs';
import { picoAction } from './auto-wire-model.mjs';
import { costFingerprint } from './cost-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import {
  disconnectCheck,
  disconnectRevision,
  hardwarePositions,
  matchBoard,
  mismatchedEnds,
} from './controller-hardware-model.mjs';
import { measurements, paragraph, section, table, type Unit } from './plan-document.mjs';

function projectTraces(project: ArtProject) {
  const panels = wirePanels(project);
  const { groups, holds, cabinetHolds } = traceModel(
    project.cabinet,
    panels,
    project.wiring,
    false,
  );
  groups.sort((a, b) => Number(a.panel.id === 'controller') - Number(b.panel.id === 'controller'));
  return { groups, holds, cabinetHolds };
}
export interface ControllerGroup extends TraceGroup {
  electronics?: Electronics;
}
export function controllerGroups(project: ArtProject): ControllerGroup[] {
  const { groups } = projectTraces(project);
  const electronics = project.cabinet?.electronics;
  return electronics ? groups.map((group) => ({ ...group, electronics })) : groups;
}

export function signalGroups(groups: TraceGroup[]) {
  // One prompt per physical contact, even if imported wiring assigns it twice.
  return groups
    .map((g) => {
      const seen = new Set<string>();
      return {
        ...g,
        leads: g.leads.filter((l) => {
          if (l.target.kind !== 'signal' || l.target.label === 'Interface' || seen.has(l.target.id))
            return false;
          seen.add(l.target.id);
          return true;
        }),
      };
    })
    .filter((g) => g.leads.length);
}

export function firmwareAction(l: TraceLead) {
  if (!l.link || !l.pin || !l.board) return 'Unresolved';
  if (!l.pico) return 'Manual · check vendor map';
  if (l.issues.length) return 'Review assignment';
  if (l.target.kind === 'ground') return 'GND · no input';
  if (l.target.kind !== 'signal') return 'Check peripheral settings';
  const action = picoAction(l.link.action);
  const expected = l.pin.label.split(' · ')[1]?.toUpperCase();
  return (
    (action ?? 'Unknown') +
    ' · ' +
    (!action ? 'verify action' : action === expected ? 'matches default' : 'differs from default')
  );
}
export function endpoints(l: TraceLead) {
  return l.chain.map((row) => {
    const wire = { ...row };
    delete wire.installed;
    delete wire.auto;
    return wire;
  });
}
export function installation(group: TraceGroup, l: TraceLead) {
  if (
    !l.board ||
    !l.pin ||
    !l.link ||
    l.issues.length ||
    !['signal', 'ground'].includes(l.target.kind)
  )
    return;
  const { id, name, firmware, source, revision, order, common, mount } = l.board;
  const { width, depth, removalCable } = group.panel;
  const chain = endpoints(l);
  // Changing a return invalidates its downstream leads. Recording a return
  // or editing a lead in a different harness does not change the circuit.
  return costFingerprint(
    canonicalJson([
      group.id,
      width,
      depth,
      removalCable ?? null,
      id,
      name,
      firmware,
      source,
      revision,
      order,
      common,
      mount ?? null,
      l.pin,
      l.pico ?? null,
      chain,
      chain.map((row) => group.targets.find((t) => t.id === row.target) ?? null),
    ]),
  );
}
export function guideReview(project: ArtProject) {
  const { groups, holds, cabinetHolds } = projectTraces(project),
    w = project.wiring;
  if (!w) return { groups, holds, cabinetHolds };
  const positions = hardwarePositions(project);
  const blocked = new Set(
    w.links.filter((row) => {
      const d = row.disconnect;
      return (
        d && (d.revision !== disconnectRevision(row) || d.adapter === 'Needed' || mismatchedEnds(d))
      );
    }),
  );
  const confirmed = new Set(
    positions.flatMap((p) => {
      const b = p.boards.find((b) => b.id === p.encoder?.mount?.placement);
      return b && matchBoard(p, b, w).confirmed ? [p.panel.id] : [];
    }),
  );
  for (const g of groups) {
    const p = positions.find((v) => v.panel.id === g.panel.id);
    for (const l of g.leads) {
      if (l.chain.some((r) => blocked.has(r)))
        l.issues.push('Review the switch connectors and adapters along this path in Hardware.');
      if (!l.board?.mount) continue;
      if (p?.encoder !== l.board || !confirmed.has(g.panel.id))
        l.issues.push('Recheck this encoder link in Hardware.');
    }
  }
  return { groups, holds, cabinetHolds };
}
export function guideGroups(project: ArtProject) {
  return guideReview(project).groups;
}
export function progress(group: TraceGroup, l: TraceLead) {
  const revision = installation(group, l);
  return l.link?.installed
    ? l.link.installed === revision
      ? 'Recorded'
      : 'Recheck'
    : revision
      ? 'Open'
      : 'On hold';
}
export function markLead(w: Wiring, group: TraceGroup, l: TraceLead, record: boolean): Wiring {
  const stamp = installation(group, l);
  if (!l.link || !w.links.includes(l.link) || !group.leads.includes(l) || (record && !stamp))
    throw Error('Check this assignment in Wiring first.');
  return {
    ...w,
    links: w.links.map((row) => {
      if (row !== l.link) return row;
      const next = { ...row };
      if (record && stamp) next.installed = stamp;
      else delete next.installed;
      return next;
    }),
  };
}
export function connection(l: TraceLead, unit: Unit) {
  const { link } = l;
  if (!link) return 'No project wire';
  const d = link.disconnect;
  return [
    l.chain.map((a) => a.tag).join(' → '),
    link.plug || 'Plug unknown',
    'Cut length · ' + measurements(unit).length(wireLength(link)),
    d ? [d.blade, d.socket, d.adapter, disconnectCheck(link, d)].join(' · ') : 'Check connectors',
  ].join(' / ');
}
export const firmwareSteps = [
  'Identify the board, revision and installed firmware for each player. Check numbering from the documented side. Back up the active profile.',
  'For GP2040-CE, open Configuration → GPIO Pin Mapping on the controller. Compare each GPIO and action in the active profile with the worksheet. Resolve conflicts and reserved pins before changing settings.',
  'Check direction mode, opposite-direction handling and host input mode. Reconnect in play mode and verify each player in the host. This worksheet cannot read or flash the board.',
];
export const boundaries =
  'Record work with power disconnected. Verify each terminal, connector and return on the physical board. A recorded wire is a personal checklist entry, never an electrical test.';
export function guideHtml(groups: TraceGroup[], unit: Unit, holds: string[] = []) {
  const body = groups
    .map(
      (g) =>
        section(g.name) +
        table(
          'Wiring and firmware',
          ['Control', 'Lead and plug', 'Board · terminal', 'Action · comparison', 'Checklist'],
          g.leads.map((l) => [
            leadName(l) + ' · ' + l.target.kind,
            connection(l, unit),
            [
              l.board?.name,
              l.board?.revision,
              pinName(l),
              l.pin?.label,
              l.board?.order,
              l.board?.firmware,
            ]
              .filter(Boolean)
              .join(' · '),
            [l.link?.action, firmwareAction(l)].filter(Boolean).join(' · '),
            [progress(g, l), ...l.issues].join(' · '),
          ]),
        ),
    )
    .join('');
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;"><title>Controller Studio checklist</title><style>body{font:1rem/1.5 system-ui;margin:3%}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{padding:.45em;text-align:left;border:1px solid;overflow-wrap:anywhere;vertical-align:top}h2{break-after:avoid}tr{break-inside:avoid}@media print{body{font-size:9pt}}@media screen and (max-width:42rem){table{min-width:44rem}section{overflow:auto}}</style></head><body><h1>Controller Studio · private checklist</h1>' +
    paragraph(boundaries) +
    holds.map(paragraph).join('') +
    firmwareSteps.map(paragraph).join('') +
    '<section>' +
    body +
    '</section></body></html>'
  );
}
