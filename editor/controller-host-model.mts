import { leadName, pinName } from './assembly-trace-model.mjs';
import { endpoints, signalGroups, type ControllerGroup } from './controller-project.mjs';
import { port } from './electronics-checks.mjs';
import { canonicalJson, enclosureDigest, readEnclosureJson } from './enclosure-model.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import { facts, paragraph, table } from './plan-document.mjs';

export const hostLimit = 16 * 1024;
export const outcomes = ['Untested', 'Passed', 'Failed', 'Skipped'] as const;
const format = 'arcade-builders/batocera/1';
export const hostBoundary =
  'Manual observations only. Verify on your Batocera host. Browser readings, wiring plans and saved records cannot confirm a working build.';

// Follow every inbound USB path from the selected panel plug and encoders.
// A shared hub's upstream cable affects both players. Another downstream
// branch matters only if it takes one of the same output ports.
function usbBinding(group: ControllerGroup) {
  const plan = group.electronics;
  if (!plan) return [];
  const parts = new Set(['panel:' + group.panel.id]);
  for (const lead of group.leads) if (lead.board) parts.add('encoder:' + lead.board.id);
  const ids = new Set(plan.devices.filter((d) => parts.has(d.part)).map((d) => d.id));
  if (!ids.size) return [];
  const usb = plan.leads.filter((l) => l.kind === 'usb');
  // Set iteration visits newly added IDs once, including on cyclic plans.
  for (const id of ids) for (const lead of usb) if (lead.to === id) ids.add(lead.from);
  const path = usb.filter((l) => ids.has(l.to));
  const peers = usb.filter(
    (l) =>
      !ids.has(l.to) &&
      port(l.fromPort) &&
      path.some((p) => p.from === l.from && port(p.fromPort) === port(l.fromPort)),
  );
  return [
    plan.devices
      .filter((d) => ids.has(d.id))
      .map((d) => [d.id, d.kind, d.part, d.label, d.quantity]),
    path,
    peers.map((l) => [l.id, l.from, l.fromPort, l.to]),
  ];
}

export async function hostPlan(groups: ControllerGroup[]) {
  const digital = signalGroups(groups);
  if (
    !digital.length ||
    digital.length !== groups.length ||
    digital.length > 2 ||
    new Set(groups.map((g) => g.id)).size !== groups.length
  )
    throw Error('Select one or two different panels with digital inputs.');
  // Include the full wiring (including shared returns) before filtering the
  // contact display. Order is significant. Installation ticks are independent.
  const binding = groups.map((g) => {
    const { width, depth, removalCable } = g.panel;
    const boards = [...new Set(g.leads.flatMap((l) => (l.board ? [l.board] : [])))];
    return [
      g.id,
      g.name,
      width,
      depth,
      removalCable,
      g.targets,
      boards,
      g.leads.map((l) => [l.target.id, endpoints(l), l.issues]),
      ...usbBinding(g),
    ];
  });
  if (!globalThis.crypto?.subtle)
    throw Error('Use HTTPS or localhost to match Batocera records to your project.');
  const revision = await enclosureDigest(canonicalJson(JSON.parse(JSON.stringify(binding))));
  const players = digital.map((g, i) => ({
    name: 'P' + (i + 1) + ' · ' + g.name,
    signals: g.leads.map((l) =>
      [leadName(l), l.link?.action, pinName(l)].filter(Boolean).join(' · '),
    ),
  }));
  const checks = [
    ...players.flatMap((_, i) => {
      const p = 'P' + (i + 1) + ' · ';
      return [
        p + 'Press one control. Check the assigned player in EmulationStation and in a game.',
        p +
          'Check every mapped action, direction, diagonal where supported, and return to neutral.',
        p + 'Hold multiple inputs together, then release. Check for missing or stuck actions.',
        p +
          'Disconnect this device and check for stuck inputs.' +
          (players.length === 2 ? ' Keep playing on the other stick.' : ''),
        p + 'Reconnect at rest. Verify the same player and mapping.',
      ];
    }),
    ...(players.length === 2
      ? [
          'Play simultaneously. Hold and release inputs on both sticks without cross-triggering.',
          'Swap USB ports. Check for reassignment, restore the original ports and verify both mappings.',
        ]
      : []),
    'Test the configured P1 hotkey and game exit without accidental shortcuts.',
    'Restart Batocera with controls at rest. Retest player order and mappings in the game.',
  ];
  return { revision, players, checks };
}
export type HostPlan = Awaited<ReturnType<typeof hostPlan>>;

interface HostRecord {
  format: string;
  revision: string;
  host: string;
  devices: string[];
  results: Record<string, (typeof outcomes)[number]>;
  notes: string;
}
export function blankHost(plan: HostPlan): HostRecord {
  return {
    format,
    revision: plan.revision,
    host: '',
    devices: plan.players.map(() => ''),
    results: Object.fromEntries(plan.checks.map((c) => [c, 'Untested'])),
    notes: '',
  };
}
export function identified(host: string, devices: string[]) {
  const labels = devices.map((d) => d.trim().toLowerCase());
  return !!host.trim() && labels.every(Boolean) && new Set(labels).size === labels.length;
}

export function readHost(text: string, plan: HostPlan): HostRecord {
  const invalid = new Error('Invalid Batocera record. Open the original JSON for this setup.');
  function field(value: unknown, limit: number, multiline = false) {
    if (
      typeof value !== 'string' ||
      value.length > limit ||
      /[\p{Cc}\ud800-\udfff]/u.test(multiline ? value.replaceAll('\n', '') : value)
    )
      throw invalid;
    return value;
  }
  let row;
  try {
    row = record(readEnclosureJson(text, hostLimit), Object.keys(blankHost(plan)));
  } catch {
    throw invalid;
  }
  if (row['format'] !== format) throw invalid;
  if (row['revision'] !== plan.revision)
    throw Error(
      'Different panel order, layout, wiring or USB route. Restore the matching project or start a new check.',
    );
  try {
    const host = field(row['host'], 120);
    const devices = list(row['devices'], plan.players.length).map((d) => field(d, 120));
    const notes = field(row['notes'], 600, true);
    const raw = record(row['results'], plan.checks);
    const results = Object.fromEntries(plan.checks.map((c) => [c, choice(raw[c], outcomes)]));
    if (
      devices.length !== plan.players.length ||
      (!identified(host, devices) && Object.values(results).some((r) => r !== 'Untested'))
    )
      throw invalid;
    return { format, revision: plan.revision, host, devices, notes, results };
  } catch {
    throw invalid;
  }
}

export function hostHtml(plan: HostPlan, data: HostRecord) {
  const checked = readHost(JSON.stringify(data), plan);
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;"><title>Batocera commissioning</title><style>body{font:1rem/1.5 system-ui;margin:3%;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;table-layout:fixed;margin-top:1rem}th,td{padding:.4em;text-align:left;border:1px solid;vertical-align:top}tr{break-inside:avoid}dt,caption{font-weight:bold;text-align:left}dd{margin:0 0 .6em}@media print{body{font-size:9pt}}</style></head><body><h1>Batocera commissioning · private</h1>' +
    paragraph(hostBoundary) +
    facts([
      ['Panel, wiring and USB revision', plan.revision],
      ['Batocera host, version and game', checked.host || 'Unknown'],
      ...plan.players.map((p, i): [string, string] => [
        p.name,
        (checked.devices[i] ?? '').trim() || 'Unknown',
      ]),
      ['Date, observations and corrections', checked.notes.replaceAll('\n', ' · ') || 'Unrecorded'],
    ]) +
    table(
      'Planned inputs',
      ['Player', 'Control · action if assigned · terminal'],
      plan.players.flatMap((p) => p.signals.map((s) => [p.name, s])),
    ) +
    table(
      'Builder observations',
      ['Test', 'Reported outcome'],
      plan.checks.map((c) => [c, checked.results[c] ?? 'Untested']),
    ) +
    '</body></html>'
  );
}
