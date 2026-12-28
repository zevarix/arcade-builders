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
import {
  measurements,
  documentHtml,
  paragraph,
  table,
  section,
  type Unit,
} from './plan-document.mjs';
import { jointReview } from './ready-joints.mjs';
import { sequenceHolds, type ReadyLabel } from './ready-sequence-model.mjs';
import { layOutBlanks, layoutSummary } from './blank-layout.mjs';
import { copyId, progress, inspection, steps, type Workshop } from './ready-record.mjs';
import { names } from './surface-model.mjs';

export async function preflight(c: Cabinet, unit: Unit) {
  const fit = c.mount ? fitMount(c.shell, c.mount, c.equipment) : null;
  const m = measurements(unit).length;
  const { items } = await digitalReview(c, fit, m);
  for (const check of accessoryChecks(c)) {
    if (check.level === 'note') continue;
    const label = c.accessories?.find((a) => a.id === check.id)?.label ?? 'Accessory';
    items.push([label, check.level, check.message]);
  }
  for (const check of stationChecks(c)) {
    if (check.level === 'note') continue;
    const label = c.players?.stations.find((s) => s.id === check.id)?.label ?? 'Player panel';
    items.push([label, check.level, check.message]);
  }
  for (const check of motionChecks(c))
    if (check.level !== 'note') items.push(['Display travel', check.level, check.message]);
  const source = c.mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    for (const s of inspectDock(source).slots) {
      for (const note of s.missing) items.push([s.label, 'Unknown', note]);
      for (const [name, contact] of [
        ['Support', s.support],
        ['Locator', s.locator],
      ] as const) {
        if (contact.status === 'meets') continue;
        const detail =
          contact.gap === null
            ? 'Measure both mating faces.'
            : 'Check contact area and plane gap ' + m(contact.gap) + '.';
        items.push([s.label, contact.status, name + ' contact · ' + detail]);
      }
      // A clear sweep can still finish inside the receiver. Include the endpoint
      // and distinguish checks of the same obstacle at different stages.
      for (const [stage, checks] of [
        ['Seated', [...Object.values(s.sides), ...s.seated]],
        ['Removal', [...s.path, s.exit]],
        ['Access', s.access],
        ['Service', s.service],
      ] as const) {
        for (const a of checks) {
          if (a.status !== 'unknown' && a.status !== 'conflict') continue;
          const detail =
            a.gap === null ? '' : ' · Gap ' + m(a.gap) + ' · required ' + m(a.required);
          items.push([s.label, a.status, stage + ' · ' + a.name + detail]);
        }
      }
    }
  }
  for (const station of c.players?.stations ?? []) {
    const unresolved = station.controls.filter((t) =>
      [t.diameter, t.depth, t.x, t.up].includes(null),
    );
    if (unresolved.length)
      items.push([
        station.label,
        'Unknown',
        'Check control openings, positions and bodies · ' +
          unresolved.map((x) => x.label).join(', '),
      ]);
  }
  for (const panel of new Set((c.construction?.operations ?? []).map((o) => o.panel))) {
    for (const issue of holds(inspectPanel(c, panel)))
      items.push([names[panel], 'Check joinery', issue]);
  }
  for (const member of structuralMembers(c))
    for (const issue of member.issues) items.push([member.code, 'Check framing', issue]);
  return [...new Set(items.map((a) => a.join(' · ')))].sort(
    (a, b) => Number(/conflict/i.test(b)) - Number(/conflict/i.test(a)),
  );
}

export function dimensions(label: ReadyLabel, unit: Unit) {
  const m = measurements(unit).length;
  return [label.width, label.span, label.thickness].map(m).join(' × ');
}
export function reviewWorkshop(c: Cabinet, w: Workshop, unit: Unit) {
  const joint = jointReview(c, w.joints, unit);
  const issues = [...joint.holds];
  const labels: ReadyLabel[] = [];
  const skips = new Map<string, string>();
  const rows = joint.rows.map((row, i) => {
    const p = w.pieces[i],
      decision = w.decisions[i];
    if (!p || !decision) throw Error('Panel record unavailable.');
    const id = copyId(p);
    const blocked = joint.blocked.includes(i);
    if (decision === 'Replaced' && w.joints.pairs.some((pair) => pair.target === i))
      issues.push(
        id + ' · A paired joint refers to a replaced blank. Check the insert or unpair the joint.',
      );
    const status =
      decision === 'Replaced'
        ? 'Replaced by insert'
        : decision === 'Hold'
          ? 'Held · choose stock or insert'
          : blocked
            ? 'Held · correct joint'
            : progress(p);
    const thickness = row.thickness ?? (i >= 2 ? w.stock.cross : null);
    labels.push({
      id,
      name: row.label,
      width: blocked ? null : row.width,
      span: row.span,
      thickness,
      face: i < 2 ? row.label + ' · rear edge' : row.label + ' · left end',
      step: i < 2 ? '1 · Layout' : '2 · Dry fit',
      status,
    });
    const label = id + ' · ' + row.label;
    if (decision !== 'Include' || blocked) skips.set(label, status);
    return { ...row, label, width: skips.has(label) ? null : row.width };
  });
  for (const [i, s] of structuralMembers(c).entries()) {
    const p = w.pieces[rows.length + i];
    if (!p) throw Error('Missing framing record.');
    const span = s.wood?.width ?? s.cleat?.width ?? s.depth;
    const thickness = s.wood?.depth ?? s.cleat?.depth ?? s.height;
    const held = !s.length || !span || !thickness || s.issues.length > 0;
    const label = {
      id: copyId(p),
      name: s.label,
      width: s.length,
      span,
      thickness,
      face: s.panel ? names[s.panel] : (s.side ?? 'Across sides'),
      step: '2 · Fit ' + s.kind,
      status: held ? 'Held · check framing' : progress(p),
      sheet: false,
    };
    labels.push(label);
    if (held) issues.push(label.id + ' · ' + label.status);
  }
  const layout = layOutBlanks(rows, w.stock);
  for (const blocked of layout.excluded) {
    blocked.reason = skips.get(blocked.name) ?? blocked.reason;
    const held = labels.find((l) => l.id + ' · ' + l.name === blocked.name);
    if (held && !skips.has(blocked.name)) held.status = 'Held · ' + blocked.reason;
    if (!blocked.reason.startsWith('Replaced')) issues.push(blocked.name + ' · ' + blocked.reason);
  }
  for (const [i, p] of w.pieces.entries())
    if (p.recheck && w.decisions[i] !== 'Replaced')
      issues.push((labels[i]?.id ?? p.id) + ' · Recheck earlier work against changed settings.');
  issues.push(...sequenceHolds(layout));
  return { layout, labels, issues, notes: joint.notes };
}
export function benchReport(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  revision: string,
  findings: string[],
) {
  const { layout, labels, issues, notes } = reviewWorkshop(c, w, unit);
  const captions = inspection(c);
  const m = measurements(unit).length;
  const stock = w.stock;
  const title = 'Workshop Ready · ' + c.label;
  return documentHtml(
    'cabinet',
    title,
    w.cabinet,
    unit,
    section('Pre-cut review') +
      paragraph('Workshop revision · ' + revision) +
      paragraph(
        'Private bench record. These marks are self-reported. Verify the actual parts, hardware and support before cutting.',
      ) +
      paragraph(
        layoutSummary(layout) +
          ' · ' +
          m(stock.width) +
          ' × ' +
          m(stock.length) +
          ' · margin ' +
          m(stock.edge) +
          ' · kerf ' +
          m(stock.kerf) +
          ' · ' +
          (stock.rotate ? 'rotation allowed' : 'grain locked'),
      ) +
      table(
        'Stock and joint review',
        ['Check'],
        issues.map((x) => [x]),
      ) +
      table(
        'Cabinet, hardware and access',
        ['Follow up'],
        findings.map((x) => [x]),
      ) +
      table(
        'Physical checks',
        ['Observation', 'Recorded'],
        captions.map((name, i) => [name, w.checks[i] ? 'Confirmed' : 'Pending']),
      ) +
      table(
        'Joint and fastener details',
        ['Measured or planned'],
        notes.map((n) => [n]),
      ) +
      table(
        'Blank and framing schedule',
        ['ID', 'Part', 'Width × span × stock or length × face × projection', 'State'],
        labels.map((l) => [l.id, l.name, dimensions(l, unit), l.status]),
      ) +
      table(
        'Piece progress',
        ['Part', 'Recorded size', ...steps],
        w.pieces.map((p) => [
          copyId(p) + (p.recheck ? ' · Recheck' : ''),
          p.recorded ?? '—',
          ...p.marks,
        ]),
      ) +
      table(
        'Additional material · discarded pieces',
        [
          'Original → replacement',
          'Date',
          'Previously planned',
          'Reason',
          'Progress',
          'Prior revision',
        ],
        w.pieces.flatMap((p) =>
          p.previous.map((x, i) => [
            copyId(p, i) + ' → ' + copyId(p, i + 1),
            x.date,
            x.dimensions,
            x.reason,
            x.marks.join(' / '),
            x.revision,
          ]),
        ),
      ),
  );
}
