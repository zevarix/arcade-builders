import type { Cabinet } from './cabinet-model.mjs';
import { fitMount } from './mount-fit.mjs';
import { inspectDock } from './dock-checks.mjs';
import { accessoryChecks } from './accessory-checks.mjs';
import { motionChecks } from './motion-geometry.mjs';
import { stationChecks } from './station-geometry.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { inspectPanel } from './construction-geometry.mjs';
import { holds } from './construction-output.mjs';
import { digitalReview } from './sheet-plan.mjs';
import { measurements, table, type Unit } from './plan-document.mjs';
import { names } from './surface-model.mjs';
import { node } from './legend-elements.mjs';
import type { ReviewFinding } from './review-checks.mjs';

type State = 'Play' | 'Service' | 'Extraction' | 'Transport';
interface Group {
  state: string;
  input: string;
  items: string[];
}
const gap = ' · ';
const source = 'Record the measurement source, tolerance and clearance';
const restraint = 'Record support, loads and restraint';
const sweep = 'Measure hinge, travel and tool room';
const lift = 'Measure the lift path and connector slack';
const mounted = 'Measure bearing, retention and alignment';
const controls = 'Check positions, reach and control bodies';

function installation(name: string, slot?: string): [State, string] {
  if (slot !== undefined) {
    if (/removal|exit/i.test(slot)) return ['Extraction', lift];
    if (/space|retention|service/i.test(slot))
      return ['Service', 'Check connectors and latch access'];
    if (/grip|lever/i.test(slot)) return ['Play', controls];
    return ['Play', mounted];
  }
  if (name.startsWith('Freestanding display'))
    return ['Transport', 'Measure separate screen and stand'];
  if (/^(Measurement source|Required gap)/.test(name)) return ['Play', source];
  if (/^(Bracket|Display mass|Rated orientation|Attachment evidence|Mount datum)/.test(name))
    return ['Play', 'Verify display mass and mounting hardware'];
  if (/^(Vent|Intake|Exhaust)/.test(name)) return ['Play', 'Trace the ventilation path'];
  if (/^(Connector|Tool|Controls|Button access)/.test(name))
    return ['Service', 'Measure plug, tool and button access'];
  if (/removal|extraction| · remove$/i.test(name)) return ['Extraction', lift];
  if (/lid|travel|service/i.test(name)) return ['Service', sweep];
  if (/^(Display|Bezel|Opening|Active image)/.test(name))
    return ['Play', 'Measure screen, bezel and clearances'];
  if (
    /^(Support|Restraint|Mount|Ledge|Left rail|Right rail|Overall width|Between stations|Pitch)/.test(
      name,
    )
  )
    return ['Play', mounted];
  return ['Play', 'Check equipment and stock dimensions'];
}
function reviewGroup(f: ReviewFinding): [State, string] {
  if (f.area === 'transport')
    return ['Transport', 'Measure the passage, orientation and handling allowance'];
  if (f.area === 'ventilation')
    return ['Play', f.id === 'v-meta' ? source : 'Trace the ventilation path'];
  if (f.area === 'support')
    return f.id === 's-open' ? ['Service', 'Check stability under open load'] : ['Play', restraint];
  if (f.inspect?.kind === 'removal') return ['Extraction', lift];
  return ['Service', sweep];
}

// Keep each existing part name and numeric detail searchable. State and
// corrective action are controlled values appended after all imported text.
function groupRows(rows: string[]) {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const tail = row.slice(row.lastIndexOf(gap) + gap.length);
    const [state, input] = tail.split(' → ');
    if (!state || !input) continue;
    const g = groups.get(tail) ?? { state, input, items: [] };
    g.items.push(row);
    groups.set(tail, g);
  }
  return Array.from(groups.values());
}

export async function accessReview(c: Cabinet, unit: Unit) {
  const fit = c.mount ? fitMount(c.shell, c.mount, c.equipment) : null;
  const m = measurements(unit).length;
  const { items, report } = await digitalReview(c, fit, m, false);
  const results = new Map<string, { level: string; action: string }>();
  function add(state: State, input: string, name: string, level: string, message: string) {
    // The same input can be reported by both the mount and the dock.
    // Prefer the more specific state from the dock without double counting.
    results.set([name, level, message].join(gap), {
      level: level.toLowerCase(),
      action: state + ' → ' + input,
    });
  }
  for (const [name = 'Equipment', level = 'Unknown', detail = ''] of items)
    add(
      ...installation(name, fit?.items.some((it) => it.label === name) ? detail : undefined),
      name,
      level,
      detail,
    );

  for (const f of report.findings) {
    if (f.status === 'not applicable' || f.status === 'within entered limits') continue;
    add(
      ...reviewGroup(f),
      f.pair,
      f.status,
      f.removablePanel ? 'Blocked with player top fitted. ' + f.next : f.next,
    );
  }

  // The motion solver tests every obstacle independently. In a second
  // configuration remove only the detachable top and controls fixed to it.
  // The box, frame, connectors and any other blockers stay in the result.
  for (const rm of c.review?.removals ?? []) {
    const hits = report.findings.filter(
      (f) => f.inspect?.kind === 'removal' && f.inspect.id === rm.id,
    );
    if (!hits.some((f) => f.removablePanel)) continue;
    const others = hits.filter((f) => !f.removablePanel && f.status.includes('conflict'));
    const status = others.some((f) => f.status === 'conflict')
      ? 'conflict'
      : others.length
        ? 'possible conflict'
        : 'unknown';
    add(
      'Extraction',
      'Verify the panel-off sequence',
      rm.label + ' with player top removed',
      status,
      others.length
        ? 'Still obstructed. Check ' + others.map((f) => f.pair).join(', ') + '.'
        : 'Panel interference removed in this model. Verify release, disconnection, lift path and support in person.',
    );
  }
  for (const check of accessoryChecks(c)) {
    if (check.level === 'note') continue;
    const label = c.accessories?.find((a) => a.id === check.id)?.label ?? 'Accessory';
    const moving = /swing|sweep|removal path|service travel|hinge/i.test(check.message);
    add(
      moving ? 'Service' : 'Play',
      moving ? sweep : 'Measure openings and hardware projections',
      label,
      check.level,
      check.message,
    );
  }
  for (const check of stationChecks(c)) {
    if (check.level === 'note') continue;
    const label = c.players?.stations.find((s) => s.id === check.id)?.label ?? 'Player panel';
    if (check.service)
      add(
        'Service',
        'Clear the player area before opening',
        label,
        check.level,
        check.message + ' Keep players clear of the sweep.',
      );
    else add('Play', controls, label, check.level, check.message);
  }
  for (const check of motionChecks(c))
    if (check.level !== 'note')
      add(
        'Service',
        'Check the display travel envelope',
        'Display travel',
        check.level,
        check.message,
      );

  const mount = c.mount?.source;
  if (mount?.kind === 'arcade-builders-dock') {
    for (const s of inspectDock(mount).slots) {
      for (const note of s.missing) add('Play', mounted, s.label, 'Unknown', note);
      for (const [name, contact] of [
        ['Support', s.support],
        ['Locator', s.locator],
      ] as const) {
        if (contact.status === 'meets') continue;
        const detail =
          contact.gap === null
            ? 'Measure both mating faces.'
            : 'Check contact area and plane gap ' + m(contact.gap) + '.';
        add('Play', mounted, s.label, contact.status, name + ' contact · ' + detail);
      }
      // Keep occupancy and final exit checks as well as the swept path.
      for (const [stage, checks, state, input] of [
        ['Seated', [...Object.values(s.sides), ...s.seated], 'Play', mounted],
        ['Removal', [...s.path, s.exit], 'Extraction', lift],
        ['Access', s.access, 'Service', 'Check connectors and latch access'],
        ['Service', s.service, 'Service', 'Verify lid, hold-open device and lead clearance'],
      ] as const) {
        for (const a of checks) {
          if (a.status !== 'unknown' && a.status !== 'conflict') continue;
          const detail =
            a.gap === null ? '' : ' · Gap ' + m(a.gap) + ' · required ' + m(a.required);
          add(state, input, s.label, a.status, stage + ' · ' + a.name + detail);
        }
      }
    }
  }
  for (const station of c.players?.stations ?? []) {
    const unresolved = station.controls.filter((t) =>
      [t.diameter, t.depth, t.x, t.up].includes(null),
    );
    if (unresolved.length)
      add(
        'Play',
        controls,
        station.label,
        'Unknown',
        'Check control openings, positions and bodies · ' +
          unresolved.map((x) => x.label).join(', '),
      );
  }
  for (const panel of new Set((c.construction?.operations ?? []).map((o) => o.panel))) {
    for (const issue of holds(inspectPanel(c, panel)))
      add('Play', 'Verify panel joints', names[panel], 'Check joinery', issue);
  }
  for (const member of structuralMembers(c))
    for (const issue of member.issues)
      add('Play', 'Check framing and attachments', member.code, 'Check framing', issue);
  const levels = [...results.values()].map((x) => x.level);
  const findings = [...results]
    .sort(
      (a, b) => Number(b[1].level.includes('conflict')) - Number(a[1].level.includes('conflict')),
    )
    .map(([row, { action }]) => row + gap + action);
  return {
    findings,
    groups: groupRows(findings),
    conflicts: levels.filter((x) => x.includes('conflict')).length,
    unknowns: levels.filter((x) => x === 'unknown').length,
  };
}

const title = 'Checks by operating state';
export function accessPanel(
  findings: string[],
  showMeasures: (element: HTMLElement, value: string) => void,
) {
  const panel = node('details');
  if (!findings.length)
    return node('p', '', 'No operating-state checks reported. Verify physical clearances.');
  panel.id = 'ready-access';
  const groups = groupRows(findings);
  panel.append(node('summary', '', title + ' · ' + groups.length + ' actions'));
  for (const state of ['Play', 'Service', 'Extraction', 'Transport']) {
    const rows = groups.filter((g) => g.state === state);
    if (!rows.length) continue;
    panel.append(node('strong', '', state));
    for (const g of rows) {
      const details = node('details');
      const ul = node('ul');
      for (const row of g.items) {
        const li = node('li');
        showMeasures(li, row.slice(0, row.lastIndexOf(gap)));
        ul.append(li);
      }
      details.append(node('summary', '', g.input + ' · ' + g.items.length), ul);
      panel.append(details);
    }
  }
  return panel;
}
export function accessReport(findings: string[]) {
  return table(
    title,
    ['State', 'Check next', 'Findings'],
    groupRows(findings).map((g) => [g.state, g.input, String(g.items.length)]),
  );
}
