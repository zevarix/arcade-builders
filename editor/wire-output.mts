import {
  measurements,
  escapeText,
  paragraph,
  table,
  section,
  type Unit,
} from './plan-document.mjs';
import {
  isDormantTarget,
  wireLength,
  wiringChecks,
  type WirePanel,
  type Wiring,
  type Link,
  type WireTarget,
} from './wire-model.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import { printDiagram } from './wire-view.mjs';

const unknown = 'Unknown';
const missing = (s: string | undefined) => (s?.trim() ? s : unknown);
const boardName = (w: Wiring, id: string) => {
  const i = w.boards.findIndex((b) => b.id === id);
  const b = w.boards[i];
  return b ? 'E' + (i + 1) + ' · ' + missing(b.name) : id ? 'Missing encoder' : unknown;
};
export function wireSchedule(w: Wiring, panels: WirePanel[], unit: Unit) {
  const links = w.links.filter((l) => !isDormantTarget(l.target, panels));
  const targets = new Map(
    panels.flatMap((p) => p.targets.map((t) => [t.id, { panel: p, target: t }] as const)),
  );
  const wires = new Map(links.map((l, i) => [l.id, { link: l, no: i + 1 }]));
  const convert = (n: number | null) =>
    n === null ? unknown : String(Number((unit === 'mm' ? n * 25.4 : n).toPrecision(10)));
  const label = (t: WireTarget) => t.name + ' / ' + t.label;
  return links.map((link, i) => {
    const source = targets.get(link.target);
    const board = w.boards.find((b) => b.id === link.board);
    const terminal = board?.terminals.find((pin) => pin.id === link.pin);
    const via = wires.get(link.via);
    const through = link.via ? (via ? '#' + via.no + ' · ' + via.link.tag : 'Missing return') : '';
    const panel = source?.panel.name ?? 'Missing panel';
    const control = source ? label(source.target) : 'Removed · ' + link.target;
    const destination = boardName(w, link.board);
    const pin = link.via ? 'Via ' + through : missing(terminal?.label);
    const gpio = link.via ? '' : (terminal?.gpio ?? '');
    const kind = source?.target.kind ?? unknown;
    const length = convert(link.length),
      slack = convert(link.slack),
      total = convert(wireLength(link));
    const action = link.action || (kind === 'signal' ? unknown : '');
    const bends = link.route.map((p) => convert(p.x) + ' / ' + convert(p.y)).join(' | ');
    return {
      n: i + 1,
      link,
      source,
      panel,
      control,
      kind,
      action,
      destination,
      pin,
      gpio,
      length,
      slack,
      total,
      estimate: convert(estimateHarness(link, w, panels)),
      bends,
      board,
      terminal,
    };
  });
}

// Keep one physical row per entry. Spreadsheet applications may evaluate
// formulas even inside quoted cells or after leading invisible characters.
function csvCell(value: string) {
  const plain = value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ');
  const prefix = /^[=+@-]/.test(plain.normalize('NFKC').trimStart()) ? "'" : '';
  return '"' + prefix + plain.replaceAll('"', '""') + '"';
}
export function wireCsv(w: Wiring, panels: WirePanel[], unit: Unit = 'in') {
  const header = [
    'Number',
    'Wire ID',
    'Panel',
    'Control / terminal',
    'Type',
    'Action',
    'Encoder',
    'Physical terminal or return',
    'GPIO',
    'Connector',
    'Color',
    'Measured (' + unit + ')',
    'Slack (' + unit + ')',
    'Total (' + unit + ')',
    'Bends X / Y from rear left (' + unit + ')',
    'Board revision',
    'Firmware',
    'Numbering',
    'Source',
    'Status',
    'Control ID',
    'Estimate incl. loop (' + unit + ')',
  ];
  const rows = wireSchedule(w, panels, unit).map((r) => [
    String(r.n),
    r.link.tag,
    r.panel,
    r.control,
    r.kind,
    r.action,
    r.destination,
    r.pin,
    r.gpio,
    r.link.plug,
    r.link.color,
    r.length,
    r.slack,
    r.total,
    r.bends,
    missing(r.board?.revision),
    missing(r.board?.firmware),
    missing(r.board?.order),
    missing(r.board?.source),
    r.link.via ? 'Chain' : (r.terminal?.status ?? unknown),
    r.link.target,
    r.estimate,
  ]);
  const assigned = new Set(w.links.map((l) => l.target));
  for (const p of panels)
    for (const t of p.targets) {
      if (t.optional || assigned.has(t.id)) continue;
      rows.push([
        '',
        '',
        p.name,
        t.name + ' / ' + t.label,
        t.kind,
        '',
        '',
        '',
        '',
        '',
        '',
        unknown,
        unknown,
        unknown,
        '',
        '',
        '',
        '',
        '',
        t.kind === 'external' ? 'Verify separately' : 'Unconnected',
        t.id,
        unknown,
      ]);
    }
  return (
    '\ufeff' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
  );
}

const style = `
*{box-sizing:border-box}
body{font:15px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#162634;max-width:70rem;margin:auto;padding:clamp(10px,2vw,26px);overflow-wrap:anywhere}
header{border-top:4px solid #16645b;padding-top:1rem}
header strong{letter-spacing:.08em;text-transform:uppercase;color:#155f55}
h1{font-size:clamp(1.5rem,3vw,2.2rem);margin:.4rem 0}
h2{font-size:1.25rem;margin:1.25rem 0 .5rem;border-bottom:2px solid #162634}
h3{font-size:1rem;margin:1rem 0 .25rem}
aside{background:#fff4d6;border-left:4px solid #804500;color:#593400;padding:.75rem}
p{margin:.5rem 0}
figure{padding:.35rem;margin:.8rem 0;border:1px solid #90a0a9}
svg{display:block;width:100%;height:auto}
figcaption{border-top:1px solid #90a0a9;padding:.5rem;font-weight:650}
table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:.92rem;margin-bottom:1rem}
caption{text-align:left;font-weight:700;padding:.5rem 0}
td,th{text-align:left;vertical-align:top;padding:.4rem .3rem;border-bottom:1px solid #becad4}
thead{background:#edf2f7}
@media screen and (max-width:550px){
 table,tbody,tr,th,td,caption{display:block}
 thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 tr{border-block-start:2px solid #162634}
 td,tbody th{display:grid;grid-template-columns:38% 1fr;gap:.5rem}
 [data-col]::before{content:attr(data-col);font-size:.87rem;font-weight:650;color:#41586d}
 figure{overflow-x:auto}
 svg{min-width:730px}
}
@media print{
 @page{margin:13mm}
 body{margin:0;padding:0;color:#000;font-size:10pt}
 table{font-size:9pt}
 h1,h2,h3,caption,thead{break-after:avoid}
 figure,tr,aside{break-inside:avoid}
 .wire-color{stroke:#000}
 svg{max-height:152mm}
}
`;
export function reportTable(title: string, columns: string[], rows: string[][]) {
  // Retain native row and column headers for printing and expose each column
  // caption beside its own value on the narrow version of the same table.
  let index = 0;
  return table(title, columns, rows).replace(
    /<(td|th scope="row")>/g,
    (_, tag: string) =>
      '<' + tag + ' data-col="' + escapeText(columns[index++ % columns.length] ?? '') + '">',
  );
}
function diagrams(w: Wiring, panels: WirePanel[]) {
  const numbers = new Map(w.links.map((l, i) => [l.id, i + 1]));
  return panels
    .map((p) => {
      const ids = new Set(p.targets.map((t) => t.id));
      const leads = w.links.filter((l) => ids.has(l.target));
      // Keep printed sheets readable for large multi-encoder projects. Board and
      // wire indices refer to the whole project even on a partial diagram.
      const groups: Link[][] = [];
      if (!leads.length) groups.push([]);
      for (let i = 0; i < leads.length;) {
        const group: Link[] = [];
        const boards = new Set<string>();
        for (; i < leads.length && group.length < 20; i++) {
          const link = leads[i];
          if (!link) continue;
          if (boards.size === 3 && !boards.has(link.board)) break;
          boards.add(link.board);
          group.push(link);
        }
        if (group.length) groups.push(group);
      }
      return groups
        .map((group) => {
          const first = group[0],
            last = group.at(-1);
          const range =
            first && last
              ? 'Wires ' + group.map((l) => '#' + numbers.get(l.id)).join(', ')
              : 'No wires';
          return (
            '<figure>' +
            printDiagram(p, w, group) +
            '<figcaption>' +
            escapeText(p.name + ' · ' + range) +
            '</figcaption></figure>'
          );
        })
        .join('');
    })
    .join('');
}

export function wirePage(title: string, content: string, extraStyle = '') {
  const heading = escapeText(title);
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>' +
    heading +
    ' · Arcade Builders</title><style>' +
    style +
    extraStyle +
    '</style></head><body><header><strong>Arcade Builders</strong><h1>' +
    heading +
    '</h1></header><main>' +
    content +
    '</main></body></html>'
  );
}
export function wireReport(w: Wiring, panels: WirePanel[], unit: Unit = 'in') {
  const rows = wireSchedule(w, panels, unit);
  const issues = wiringChecks(w, panels);
  const measure = measurements(unit);
  const amount = (n: string) => (n === unknown ? unknown : n + ' ' + unit);
  const index = rows.map((r) => [
    '#' + r.n + ' · ' + r.link.tag,
    r.panel + ' · ' + r.control,
    r.kind + (r.action ? ' · ' + r.action : ''),
    r.destination,
    r.pin,
    r.gpio || '—',
  ]);
  const lengths = rows.map((r) => [
    '#' + r.n + ' · ' + r.link.tag,
    r.link.plug || '—',
    r.link.color,
    amount(r.length),
    amount(r.slack),
    amount(r.total),
    amount(r.estimate),
  ]);
  const bends = rows.filter((r) => r.bends).map((r) => ['#' + r.n + ' · ' + r.link.tag, r.bends]);
  const content =
    '<aside>Planning reference only. Check each physical terminal, return, voltage and connector against the exact board and firmware before applying power. No mains wiring, flashing or live configuration.</aside>' +
    paragraph(
      'Underside view. Keep the player edge below you and turn the panel left to right. Encoder terminals remain in list order. See the numbered board reference for physical orientation.',
    ) +
    paragraph(
      'S means signal, G means ground, + means power and L means lighting. On a twin coin door, S1 and S2 pair with G1 and G2. Their positions are schematic. Direction letters keep the player’s perspective. A filled dot marks a return junction. A crossing with a gap has no connection. Squares mark route bends.',
    ) +
    paragraph(
      'Each diagram lists the wire numbers and shows the relevant terminals. Use the table for full names, cross-panel references, missing measurements and unresolved connections.',
    ) +
    diagrams(w, panels) +
    section('Connections') +
    (rows.length
      ? reportTable(
          'Wire numbers match the diagrams',
          [
            'Wire ID',
            'Panel and control',
            'Kind and action',
            'Encoder',
            'Physical terminal or return',
            'GPIO',
          ],
          index,
        )
      : paragraph('No wires assigned.')) +
    reportTable(
      panels.some((p) => p.targets.some((t) => t.kind === 'external'))
        ? 'Unconnected terminals and external interfaces'
        : 'Required terminals without a wire',
      ['Panel', 'Control', 'Terminal'],
      panels.flatMap((p) =>
        p.targets
          .filter((t) => !t.optional && !rows.some((r) => r.link.target === t.id))
          .map((t) => [p.name, t.name, t.label]),
      ),
    ) +
    section('Wire lengths and plugs') +
    paragraph(
      'A length is known only when both the measured run and slack have been entered. Schematic routes and the drawn board positions do not determine wire length. Auto-wire estimates include the planned loop. Measure before cutting.',
    ) +
    reportTable(
      'Harness schedule',
      ['Wire ID', 'Connector', 'Color', 'Measured', 'Slack', 'Total', 'Estimate incl. loop'],
      lengths,
    ) +
    reportTable(
      'Route bends measured on the front from the rear left',
      ['Wire ID', 'X / Y in ' + unit + ' · rear to player edge'],
      bends,
    ) +
    section('Panels and encoders') +
    reportTable(
      'Panel dimensions',
      ['Panel', 'Width', 'Depth'],
      panels.map((p) => [p.name, measure.length(p.width), measure.length(p.depth)]),
    ) +
    (!w.boards.length ? paragraph('No encoders defined.') : '') +
    w.boards
      .map((board) => {
        const name = boardName(w, board.id);
        return (
          '<h3>' +
          escapeText(name) +
          '</h3>' +
          reportTable(
            'Board reference',
            ['Revision', 'Firmware', 'Numbering direction', 'Common ground'],
            [
              [
                missing(board.revision),
                missing(board.firmware),
                missing(board.order),
                board.common ? 'Enabled' : 'Disabled',
              ],
            ],
          ) +
          paragraph('Source · ' + missing(board.source)) +
          reportTable(
            'Terminal index · ' + name,
            ['Physical terminal', 'GPIO', 'Kind', 'Status'],
            board.terminals.map((t) => [missing(t.label), t.gpio || '—', t.kind, t.status]),
          )
        );
      })
      .join('') +
    section('Checks') +
    (issues.length
      ? reportTable(
          'Review before assembly',
          ['Status', 'Observation'],
          issues.map((c) => [c.level, c.message]),
        )
      : paragraph(
          'No conflicts reported by the recorded assignments. Physical checks remain outstanding.',
        ));
  return wirePage('Wiring worksheet', content);
}
