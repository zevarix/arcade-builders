import { escapeText, measurements, paragraph, section, type Unit } from './plan-document.mjs';
import { wireLength, wiringChecks, type Wiring, type WirePanel } from './wire-model.mjs';
import { reportTable, wirePage, wireSchedule } from './wire-output.mjs';

type Row = ReturnType<typeof wireSchedule>[number];
interface Cut {
  harness: string;
  stock: string;
  length: number;
  wires: string[];
  wireIds: string[];
}
interface Pair {
  linkId: string;
  wire: string;
  control: string;
  terminal: string;
  connector: string;
  color: string;
  length: number | null;
  holds: string[];
}
function wireName(r: Row) {
  return '#' + r.n + ' · ' + r.link.tag;
}
function panelName(panels: WirePanel[], p: WirePanel) {
  const removal = p.removalCable ? ' · removal cable ' + p.removalCable : '';
  return 'P' + (panels.indexOf(p) + 1) + ' · ' + p.name + removal;
}

// A daisy-chain segment ends at the next control. Show that actual junction
// and retain the ultimate encoder terminal without adding the parent length.
function endpoint(row: Row, byId: Map<string, Row>, problems: (r: Row) => string[]) {
  const seen = new Set<string>();
  let end: Row | undefined = row;
  while (end?.link.via) {
    if (seen.has(end.link.id)) return undefined;
    seen.add(end.link.id);
    end = byId.get(end.link.via);
    if (
      end?.link.board !== row.link.board ||
      end.kind !== 'ground' ||
      !end.source ||
      problems(end).length
    )
      return undefined;
  }
  return end;
}

function wireIssues(rows: Row[], w: Wiring, panels: WirePanel[]) {
  // Checks can identify just the later wire of a conflicting pair. Set
  // aside every affected lead so an earlier one cannot enter a cut group.
  const tag = (r: Row) => r.link.tag.trim().toUpperCase();
  const tags = new Set<string>(),
    repeated = new Set<string>();
  const pins = new Map<string, Row[]>(),
    clashes = new Set<string>();
  for (const row of rows) {
    if (tags.has(tag(row))) repeated.add(tag(row));
    tags.add(tag(row));
    if (!row.link.pin) continue;
    const id = row.link.board + ':' + row.link.pin;
    const uses = pins.get(id) ?? [];
    uses.push(row);
    pins.set(id, uses);
  }
  for (const uses of pins.values()) {
    if (
      uses.length < 2 ||
      uses.every((r) => r.board?.common && r.terminal?.kind === 'ground' && r.kind === 'ground')
    )
      continue;
    for (const r of uses) clashes.add(r.link.id);
  }
  const issues = wiringChecks(w, panels);
  const problems = new Map<string, string[]>();
  for (const issue of issues) {
    if (issue.level === 'note') continue;
    const id =
      issue.link ??
      (issue.target ? 'target:' + issue.target : 'board:' + issue.board + ':' + (issue.pin ?? ''));
    const list = problems.get(id) ?? [];
    list.push(issue.message);
    problems.set(id, list);
  }
  return (row: Row) => {
    const { link } = row;
    const holds = [
      ...(problems.get(link.id) ?? []),
      ...(problems.get('target:' + link.target) ?? []),
      ...(problems.get('board:' + link.board + ':') ?? []),
      ...(link.pin ? (problems.get('board:' + link.board + ':' + link.pin) ?? []) : []),
    ];
    if (repeated.has(tag(row))) holds.push('Repeated wire ID.');
    if (clashes.has(link.id)) holds.push('Shared terminal conflict.');
    return holds;
  };
}
export function harnessPlan(w: Wiring, panels: WirePanel[], unit: Unit = 'in') {
  const rows = wireSchedule(w, panels, unit);
  const byId = new Map(rows.map((row) => [row.link.id, row]));
  const assigned = new Set(rows.map((r) => r.link.target));
  const groups = new Map<string, Cut>();
  const pairs: Pair[] = [];
  const problems = wireIssues(rows, w, panels);
  let count = 0,
    total = 0;
  for (const r of rows) {
    const { link, source } = r;
    const panel = source ? panelName(panels, source.panel) : r.panel;
    const control = panel + ' · ' + r.control;
    const end = endpoint(r, byId, problems);
    const pin = end?.terminal;
    const destination =
      r.destination +
      ' · ' +
      (pin?.label.trim() ? pin.label : 'Unknown terminal') +
      (pin?.gpio ? ' · GPIO ' + pin.gpio : '');
    const junction = byId.get(link.via);
    const terminal = link.via
      ? r.pin +
        (junction ? ' · ' + junction.panel + ' · ' + junction.control : '') +
        ' → ' +
        destination
      : destination;
    const connector = link.plug.trim() || 'Plug unspecified';
    const color = link.color.toUpperCase();
    const length = wireLength(link);
    const holds = problems(r);
    if (link.length === null) holds.push('Missing measured run.');
    if (link.slack === null) holds.push('Missing slack.');
    if (length === 0) holds.push('Check zero cut length.');
    if (source?.panel.removalCable) {
      if (!link.plug.trim()) holds.push('Label the removable connector.');
      if (['absent', 'unknown'].includes(source.panel.removalCable))
        holds.push('Check removal cable.');
      if (
        source.panel.removalCable === 'connected' &&
        source.panel.removalTravel != null &&
        link.slack !== null &&
        link.slack < source.panel.removalTravel
      )
        holds.push('Slack below removal travel.');
    }
    if (
      link.via &&
      (!end?.source || pin?.kind !== 'ground' || pin.status !== 'available' || !pin.label.trim())
    )
      holds.push('Check return path to encoder.');
    const wire = wireName(r);
    pairs.push({ linkId: link.id, wire, control, terminal, connector, color, length, holds });
    if (length === null || holds.length || !source) continue;
    // Group on actual identities and unrounded inches, never on printed
    // panel names or a rounded display length.
    const key = JSON.stringify([source.panel.id, link.board, connector, r.kind, color, length]);
    const group = groups.get(key) ?? {
      harness: panel + ' · ' + r.destination + ' · ' + connector,
      stock: r.kind + ' · ' + color,
      length,
      wires: [],
      wireIds: [],
    };
    group.wires.push(wire);
    group.wireIds.push(link.id);
    groups.set(key, group);
    count++;
    total += length;
  }
  const unassigned = panels.flatMap((panel) =>
    panel.targets
      .filter((t) => !t.optional && !assigned.has(t.id))
      .map((t) => [
        panelName(panels, panel),
        t.name + ' / ' + t.label,
        t.kind === 'external' ? 'Verify separately' : 'Unconnected',
      ]),
  );
  return { cuts: [...groups.values()], pairs, count, total, unassigned };
}

const style = `
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2mm;margin:2mm 0;break-inside:avoid}
.end{border:1px dashed currentColor;padding:2mm;font-size:10pt;line-height:1.3;min-width:0}
.end strong{display:block;font-size:11pt}
.end span{display:block}
#only:checked~.cuts{display:none}
label{display:inline-block;padding:.65rem}
@media screen and (max-width:550px){.pair{grid-template-columns:1fr;gap:0;margin:1rem 0}}
@media print{
 #only,label{display:none}
 #only:not(:checked)~.labels{break-before:page}
 .end{font-size:9pt}
}
`;
function labels(pair: Pair) {
  function end(side: string, here: string, other: string) {
    return (
      '<div class="end"><strong>' +
      escapeText(pair.wire) +
      '</strong><b>' +
      (pair.holds.length ? 'HOLD · ' : '') +
      side +
      '</b><span>' +
      escapeText(here) +
      '</span><span>Other end · ' +
      escapeText(other) +
      '</span><span>' +
      escapeText(pair.connector + ' · ' + pair.color) +
      '</span></div>'
    );
  }
  return (
    '<div class="pair">' +
    end('Control', pair.control, pair.terminal) +
    end('Connection', pair.terminal, pair.control) +
    '</div>'
  );
}
export function wireHarness(w: Wiring, panels: WirePanel[], unit: Unit = 'in') {
  const { cuts, pairs, count, total, unassigned } = harnessPlan(w, panels, unit);
  const { length } = measurements(unit);
  const held = pairs.filter((p) => p.holds.length);
  return wirePage(
    'Wire cuts and labels',
    '<input type="checkbox" id="only"><label for="only">Labels only</label><section class="cuts">' +
      section('Cut list') +
      paragraph(
        count +
          ' cuts · ' +
          length(total) +
          ' subtotal · ' +
          held.length +
          ' on hold · ' +
          unassigned.length +
          ' unassigned',
      ) +
      '<aside>Measured run plus slack for each segment. Check wire gauge, plugs, physical terminals and service travel before cutting. Resolve holds in Wiring before using those labels.</aside>' +
      reportTable(
        'Grouped by harness and length',
        ['Panel, encoder and plug', 'Kind and color', 'Each', 'Count', 'Subtotal', 'Wire IDs'],
        cuts.map((cut) => [
          cut.harness,
          cut.stock,
          length(cut.length),
          String(cut.wires.length),
          length(cut.length * cut.wires.length),
          cut.wires.join(' · '),
        ]),
      ) +
      section('Unresolved') +
      reportTable(
        'On hold · excluded from cuts',
        ['Wire ID', 'Control', 'Connection', 'Length', 'Check'],
        held.map((p) => [p.wire, p.control, p.terminal, length(p.length), p.holds.join(' ')]),
      ) +
      reportTable('No assigned wire or label', ['Panel', 'Control', 'Check'], unassigned) +
      (!held.length && !unassigned.length ? paragraph('No unresolved entries recorded.') : '') +
      '</section><section class="labels">' +
      section('Paired labels') +
      (pairs.length
        ? paragraph(
            'Cut along the dashed lines. Match the same wire ID at both ends. Keep HOLD pairs aside.',
          ) + pairs.map(labels).join('')
        : paragraph('No wires assigned.')) +
      '</section>',
    style,
  );
}
