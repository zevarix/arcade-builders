import type { ArtProject } from './art-model.mjs';
import { leadName, pinName, type TraceGroup, type TraceLead } from './assembly-trace-model.mjs';
import { assemblyConnectionTitles } from './assembly-usb.mjs';
import { dockBindings } from './auto-electronics.mjs';
import { guideReview, progress } from './controller-project.mjs';
import { port } from './electronics-checks.mjs';
import type { Device } from './electronics-model.mjs';
import { inspectElectronics, references } from './electronics-project.mjs';
import { ends } from './electronics-usb.mjs';
import { escapeText, paragraph, section, type Unit } from './plan-document.mjs';
import { wirePage } from './wire-output.mjs';
import type { Encoder } from './wire-model.mjs';

type Resolved = Map<string, { group: string; lead: TraceLead }>;
interface LabelGroup {
  id: string;
  name: string;
  codes: string[];
}
export interface LabelPair {
  group: string;
  linkId?: string;
  kind: 'signal' | 'return' | 'plug' | 'panel' | 'cable';
  title: string;
  a: string;
  b: string;
  detail: string;
}
interface LabelPlan {
  name: string;
  groups: LabelGroup[];
  pairs: LabelPair[];
  holds: { group: string; message: string; related?: string[] }[];
}

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
const key = (s: string) => s.trim().toUpperCase();

function contact(g: TraceGroup, l: TraceLead, unit: Unit) {
  const code = [...g.controlCodes].find(([, id]) => id === l.target.part)?.[0];
  const { x, y } = l.target;
  const value = (n: number) => Number((unit === 'mm' ? n * 25.4 : n).toFixed(3));
  const point = x === null || y === null ? '' : 'X ' + value(x) + ' / Y ' + value(y) + ' ' + unit;
  return join(code, leadName(l), point);
}

// Controller Studio checks every board claim, including the loose controller.
// Only real cabinet assignments can produce stickers, never the example harness.
export function labelPlan(project: ArtProject, unit: Unit): LabelPlan {
  const { groups, holds } = guideReview(project);
  const plan: LabelPlan = {
    name: project.cabinet?.label ?? 'Cabinet',
    groups: [],
    pairs: [],
    holds: holds.map((message) => ({ group: '', message })),
  };
  const assigned = new Set(groups.flatMap((g) => g.leads.map((l) => l.link)));
  const orphanPlugs = new Set(
    project.wiring?.links.flatMap((l) => (assigned.has(l) ? [] : [key(l.plug)])),
  );
  const boards = project.wiring?.boards ?? [];
  const encoder = (board: Encoder) => join('E' + (boards.indexOf(board) + 1), board.name);
  const resolved: Resolved = new Map();
  for (const g of groups) {
    if (g.panel.id === 'controller') continue;
    const group = g.id;
    const codes = [g.panelCode, g.caseCode, ...g.controlCodes.keys()].filter(Boolean);
    const name = join(g.panelCode, g.name);
    const hold = (reason: string) => plan.holds.push({ group, message: join(name, reason) });
    plan.groups.push({ id: group, name, codes });
    if (g.panelCode) {
      plan.pairs.push({
        group,
        kind: 'panel',
        title: name,
        a: 'Panel ' + g.panelCode,
        b: g.caseCode ? 'Case ' + g.caseCode : 'Harness location',
        detail: g.panel.removalCable
          ? 'Removal cable · ' + g.panel.removalCable
          : 'Match at assembly',
      });
    } else hold('Panel location unresolved. Review placement.');
    const byId = new Map(g.leads.flatMap((l) => (l.link ? [[l.link.id, l] as const] : [])));
    const stale = new Set(
      g.leads.filter((l) => l.link?.installed && progress(g, l) === 'Recheck').map((l) => l.link),
    );
    const plugs = new Map<string, TraceLead[]>();
    const split =
      g.panel.id.startsWith('dock:') &&
      new Set(g.leads.map((l) => l.link?.board).filter(Boolean)).size > 1;
    for (const l of g.leads) {
      const { link, board, target, pin } = l;
      const plug = link?.plug.trim();
      if (plug) {
        const bucket = plugs.get(key(plug)) ?? [];
        bucket.push(l);
        plugs.set(key(plug), bucket);
      }
      const issues = new Set(l.issues);
      // Include every junction. A valid final pin alone cannot establish
      // which physical switch should receive the second sticker.
      for (const row of l.chain) {
        if (stale.has(row))
          issues.add('Review the changed installation record in Controller Studio.');
        if (row !== link && byId.get(row.id)?.issues.length)
          issues.add('Review the return junction at ' + row.tag + '.');
      }
      if (!g.panelCode) issues.add('Check panel placement.');
      if (split && link) issues.add('Resolve the split encoder assignment on this removable case.');
      if (target.kind !== 'signal' && target.kind !== 'ground')
        issues.add('Verify this interface separately.');
      if (
        link &&
        g.panel.removalCable === 'connected' &&
        g.panel.removalTravel != null &&
        link.slack !== null &&
        link.slack < g.panel.removalTravel
      )
        issues.add('Measured service slack is below dock removal travel.');
      if (!link || !board || !pin || issues.size) {
        hold(
          join(
            link?.tag,
            leadName(l),
            target.kind,
            [...issues].join(' ') || 'Verify both endpoints.',
          ),
        );
        continue;
      }
      const via = link.via && byId.get(link.via);
      const destination = join(encoder(board), pinName(l));
      const d = link.disconnect;
      const connector = d ? d.blade + ' to ' + d.socket + ' · Adapter ' + d.adapter : '';
      plan.pairs.push({
        group,
        linkId: link.id,
        kind: target.kind === 'ground' ? 'return' : 'signal',
        title: link.tag,
        a: contact(g, l, unit),
        b: via ? join('Junction ' + via.link?.tag, contact(g, via, unit)) : destination,
        detail: join(
          name,
          plug ? 'Plug ' + plug : '',
          link.action,
          connector,
          via ? 'Final pin · ' + destination : '',
        ),
      });
      resolved.set(link.id, { group, lead: l });
    }
    for (const leads of plugs.values()) {
      const first = leads[0],
        board = first?.board;
      const title = first?.link?.plug.trim() ?? '';
      if (orphanPlugs.has(key(title))) {
        hold('Plug ' + title + ' · A disconnected wire still claims this plug. Check Wiring.');
        continue;
      }
      if (!board || leads.some((l) => !l.link || !resolved.has(l.link.id) || l.board !== board)) {
        hold('Plug ' + title + ' · Resolve the harness assignments first.');
        continue;
      }
      plan.pairs.push({
        group,
        kind: 'plug',
        title,
        a: 'Harness · ' + name,
        b: 'Encoder ' + encoder(board),
        detail: join(name, leads.length + ' assigned leads'),
      });
    }
  }
  addCables(plan, project, resolved);
  return plan;
}

// Port names can be free-form. Only compare explicit GPIOs, Pico header
// numbers and exact terminal labels on the same encoder.
function mismatchedPort(l: TraceLead, d: Device, name: string) {
  if (!l.board || !l.pin || d.part !== 'encoder:' + l.board.id) return false;
  const normalized = key(name);
  const gpio = (s: string) => /^GP(?:IO)?[ _-]*0*(\d+)$/.exec(key(s))?.[1];
  const header = /^PIN[ _-]*(\d+)$/.exec(normalized);
  if (l.pico && header) return Number(header[1]) !== l.pico;
  const address = gpio(name);
  if (address && (l.pico ?? gpio(l.pin.gpio))) return address !== gpio(l.pin.gpio);
  return l.board.terminals.some(
    (t) => t !== l.pin && (normalized === key(t.label) || normalized === key(t.gpio)),
  );
}
function addCables(plan: LabelPlan, project: ArtProject, resolved: Resolved) {
  const c = project.cabinet,
    e = c?.electronics;
  if (!c || !e) return;
  const { parts } = references(c, project.wiring);
  const findings = inspectElectronics(c, e, project.wiring);
  const docks = dockBindings(c, project.wiring);
  const device = (id: string) => e.devices.find((d) => d.id === id);
  const end = (d: Device, port: string, type: string) =>
    join('D' + (e.devices.indexOf(d) + 1), d.label, port, type);
  const titles = assemblyConnectionTitles(e);
  for (const lead of e.leads) {
    if (lead.kind === 'air') continue;
    const a = device(lead.from),
      b = device(lead.to);
    // Every cable, including a switch harness, must belong to one slot.
    // A cross-slot conflict is visible from both affected print sets.
    const owners = docks.filter(({ panel, board }) =>
      [a, b].some(
        (d) =>
          d?.part === 'panel:' + panel.id ||
          (!!board && d?.part === 'encoder:' + board.id) ||
          panel.targets.some((t) => d?.part === 'control:' + t.id),
      ),
    );
    const linked = resolved.get(lead.link);
    const related = new Set(owners.map((d) => d.panel.id));
    if (linked) related.add(linked.group);
    const title = titles.get(lead.id) ?? lead.label;
    if (related.size > 1) {
      plan.holds.push({
        group: '',
        related: [...related],
        message: join(
          title,
          'Endpoints or Wiring lead belong to different panels. Check the detachable harnesses.',
        ),
      });
      continue;
    }
    const dock = owners[0];
    const group = dock?.panel.id ?? linked?.group ?? '';
    const hold = (message: string) => plan.holds.push({ group, message: join(title, message) });
    if (!a || !b || !port(lead.fromPort) || !port(lead.toPort) || !lead.connector.trim()) {
      hold('Identify both devices, ports and connector in Electronics.');
      continue;
    }
    const problem = findings.find(
      (f) =>
        f.level === 'conflict' &&
        (f.lead === lead.id || (!f.lead && (f.device === a.id || f.device === b.id))),
    );
    if (problem) {
      hold(problem.message);
      continue;
    }
    if (
      [a, b].some(
        (d) =>
          d.quantity !== 1 ||
          (d.part && !parts.has(d.part)) ||
          (['encoder', 'plug'].includes(d.kind) &&
            (!d.part || e.devices.filter((v) => v.part === d.part).length !== 1)),
      )
    ) {
      hold('Match each endpoint to one device and its actual attachment.');
      continue;
    }
    if (
      e.leads.some(
        (other) =>
          other !== lead &&
          ((lead.link && other.link === lead.link) ||
            (other.kind === lead.kind &&
              ((other.from === a.id && port(other.fromPort) === port(lead.fromPort)) ||
                (other.to === b.id && port(other.toPort) === port(lead.toPort))))),
      )
    ) {
      hold('Resolve duplicate assignments or ports.');
      continue;
    }
    if ((lead.link && !resolved.has(lead.link)) || (lead.kind === 'signal' && !lead.link)) {
      hold('Check the matching lead in Wiring.');
      continue;
    }
    if (
      linked &&
      (mismatchedPort(linked.lead, a, lead.fromPort) || mismatchedPort(linked.lead, b, lead.toPort))
    ) {
      hold('The encoder port disagrees with the Wiring terminal. Check both assignments.');
      continue;
    }
    const u = lead.usb;
    if (lead.kind === 'usb') {
      if (
        !u ||
        u.path === 'unknown' ||
        u.data !== 'data' ||
        u.fromEnd === 'unknown' ||
        u.toEnd === 'unknown'
      ) {
        hold('Verify the USB path, both ends and data capability.');
        continue;
      }
    }
    if (
      dock &&
      (!dock.board ||
        [a, b].some(
          (d) =>
            (d.kind === 'plug' && d.part !== 'panel:' + dock.panel.id) ||
            (d.kind === 'encoder' && d.part !== 'encoder:' + dock.board?.id),
        ) ||
        (lead.kind === 'usb' && b.kind === 'encoder' && a.kind !== 'plug'))
    ) {
      hold('Check the detachable plug and encoder against this dock.');
      continue;
    }
    plan.pairs.push({
      group,
      kind: 'cable',
      title,
      a: end(a, lead.fromPort, u ? ends[u.fromEnd] : ''),
      b: end(b, lead.toPort, u ? ends[u.toEnd] : ''),
      detail: join(
        dock?.panel.name,
        lead.connector,
        lead.harness,
        project.wiring?.links.find((l) => l.id === lead.link)?.tag,
      ),
    });
  }
}

export const labelNotes =
  'Match A and B by ID. These labels identify planned ends only. Verify pin order, connector fit and continuity on the hardware. Measure runs and slack separately.';
export const calibration =
  'Print the saved HTML at 100%. Check the 2 in (50.8 mm) square. Verify each planned end on the hardware.';
const style = `
html,body{background:#fff}
@media screen and (prefers-color-scheme:dark){
 html,body{background:#141922;color:#f1f4fa}
 header,h2{border-color:currentColor}
 header strong{color:#86e4d8}
}
.cal{box-sizing:border-box;border:.3mm solid currentColor;width:2in;height:2in;display:grid;place-items:center;break-inside:avoid}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2mm;break-inside:avoid;margin:2mm 0}
.pair div{border:.25mm dashed currentColor;padding:1.5mm 2mm;line-height:1.25}
.pair span,.pair b,.pair strong{display:block}
.pair strong{font-size:1.12em}
@media screen and (max-width:38rem){.pair{grid-template-columns:1fr}}
@media print{.pair{font-size:9pt}.pair div{border-color:#000}.review{break-before:page}}
`;
export function labelSheet(plan: LabelPlan) {
  const pairs = plan.pairs
    .map((p) => {
      const end = (side: string, here: string, other: string) =>
        '<div><strong>' +
        escapeText(join(side, p.kind, p.title)) +
        '</strong><b>' +
        escapeText(here) +
        '</b><span>Other end · ' +
        escapeText(other) +
        '</span><span>' +
        escapeText(p.detail) +
        '</span></div>';
      return '<article class="pair">' + end('A', p.a, p.b) + end('B', p.b, p.a) + '</article>';
    })
    .join('');
  return wirePage(
    'Wire labels · ' + plan.name,
    paragraph(labelNotes) +
      paragraph(
        'Print at 100% with scaling off. Check both outside dimensions before cutting along the dashed borders. X and Y follow the front-view Wiring diagram.',
      ) +
      '<div class="cal">2 in × 2 in<br>50.8 × 50.8 mm</div>' +
      section('Label pairs · ' + plan.pairs.length) +
      (pairs ||
        paragraph('No matching pairs. Assign project wiring or identify cable ends first.')) +
      (plan.holds.length
        ? '<section class="review">' +
          section('Unresolved · no labels') +
          '<ul>' +
          plan.holds.map((h) => '<li>' + escapeText(h.message) + '</li>').join('') +
          '</ul></section>'
        : ''),
    style,
  );
}
