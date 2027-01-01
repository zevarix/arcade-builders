import { discrepancyCount } from './first-discrepancies.mjs';
import { fabricationPlan, fabricationReport } from './ready-fabrication.mjs';
import { hardwareReview, hardwareReport } from './ready-hardware.mjs';
import { journeyReport } from './ready-journey.mjs';
import { observationReport, outstanding } from './qualification-checks.mjs';
import { availableSizes } from './blank-sizes.mjs';
import { assemblyChecks } from './sheet-build.mjs';
import { names } from './surface-model.mjs';
import { workshopManifest, manifestTables } from './ready-assemblies.mjs';
import { accessReport, accessReview } from './ready-access.mjs';
import { purchaseRows, sourcingTable, readiness } from './ready-materials.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { structuralMembers } from './structure-geometry.mjs';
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
import {
  copyId,
  sameStock,
  effective,
  progress,
  inspection,
  steps,
  type Workshop,
} from './ready-record.mjs';

export async function preflight(c: Cabinet, unit: Unit) {
  return (await accessReview(c, unit)).findings;
}

export function dimensions(label: ReadyLabel, unit: Unit) {
  const m = measurements(unit).length;
  return [label.width, label.span, label.thickness].map(m).join(' × ');
}
export function reviewWorkshop(c: Cabinet, w: Workshop, unit: Unit, revision?: string) {
  const inputs = effective(c, w);
  const joint = jointReview(c, w.joints, unit, inputs);
  const manifest = workshopManifest(c, w, unit, joint.rows, joint.fasteners);
  const issues = [...joint.holds];
  const labels: ReadyLabel[] = [];
  const mismatches: string[] = [];
  const rows = joint.rows.map((row, i) => {
    const p = w.pieces[i],
      decision = w.decisions[i];
    if (!p || !decision) throw Error('Panel record unavailable.');
    const id = copyId(p);
    const blocked = joint.blocked.includes(i);
    if (
      decision !== 'Include' &&
      decision !== 'Hold' &&
      w.joints.pairs.some((pair) => pair.target === i)
    )
      issues.push(
        id + ' · A paired joint refers to a replaced blank. Check the insert or unpair the joint.',
      );
    const spec = inputs[i];
    if (!spec) throw Error('Part specification unavailable.');
    const external = spec.disposition === 'resolved';
    const status =
      spec.disposition !== 'make'
        ? (spec.explanation ?? 'Held')
        : blocked
          ? 'Held · correct joint'
          : row.key === 'deck' && !row.separate && manifest.deckHold
            ? manifest.deckHold
            : progress(p);
    const thickness = row.thickness ?? (decision === 'Include' && i >= 2 ? w.stock.cross : null);
    if (i < 2 && !sameStock(thickness, c.shell[i === 0 ? 'left' : 'right']))
      mismatches.push(
        id + ' · Side stock differs from Shell. Update the shell and recalculate the inside span.',
      );
    if (row.outline === 'top' && c.geometry && !sameStock(thickness, c.geometry.thickness))
      mismatches.push(
        id + ' · Update Top thickness in Geometry Studio to match the workshop piece.',
      );
    if (
      decision === 'Include' &&
      row.key === 'deck' &&
      !row.outline &&
      c.players?.mode === 'integrated' &&
      !sameStock(c.players.thickness, thickness)
    )
      mismatches.push(id + ' · Match the installed player panel thickness before cutting.');
    if (
      external &&
      decision === 'Opening' &&
      ['base', 'left', 'right', 'back', 'deck'].includes(row.key)
    )
      mismatches.push(
        id + ' · Opening replaces a supporting panel. Check the frame and load path.',
      );
    labels.push({
      id,
      name: row.label,
      width: blocked && !external ? null : row.width,
      span: row.span,
      thickness,
      face: i < 2 ? row.label + ' · rear edge' : row.label + ' · left end',
      step: i < 2 ? '1 · Layout' : '2 · Dry fit',
      status,
    });
    const label = id + ' · ' + row.label;
    return {
      ...row,
      label,
      disposition: blocked && !external ? ('unresolved' as const) : (spec.disposition ?? 'make'),
      explanation: status,
    };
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
      status: manifest.frameStatus.get(s.code) ?? (held ? 'Held · check framing' : progress(p)),
      sheet: false,
    };
    labels.push(label);
    if (held) issues.push(label.id + ' · ' + label.status);
  }
  const layout = layOutBlanks(rows, w.stock);
  for (const blocked of layout.excluded) {
    const held = labels.find((l) => l.id + ' · ' + l.name === blocked.name);
    if (held && !held.status.startsWith('Replaced'))
      held.status = blocked.reason.startsWith('Held') ? blocked.reason : 'Held · ' + blocked.reason;
    issues.push(blocked.name + ' · ' + blocked.reason);
  }
  for (const [i, p] of w.pieces.entries())
    if (p.recheck)
      issues.push((labels[i]?.id ?? p.id) + ' · Recheck earlier work against changed settings.');
  const open = discrepancyCount(w, revision);
  if (open) issues.push(open + ' open discrepancies. Review First build.');
  const cuts = sequenceHolds(layout);
  const fabrication = fabricationPlan(c, w, unit);
  const hardware = hardwareReview(c, w, unit);
  const stockIssues = [...new Set([...issues, ...mismatches, ...manifest.holds, ...cuts])];
  const construction = [...new Set([...stockIssues, ...fabrication.holds, ...hardware.holds])];
  const purchase = purchaseRows(w, layout, manifest, labels, fabrication);
  const gates = readiness(w, layout, labels, construction, fabrication.missing);
  return {
    layout,
    labels,
    issues: construction,
    openDiscrepancies: open,
    stockIssues,
    fabrication,
    hardware,
    notes: joint.notes,
    rows,
    manifest,
    purchase,
    gates,
  };
}
export function benchReport(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  revision: string,
  findings: string[],
) {
  const plan = reviewWorkshop(c, w, unit, revision);
  const { layout, labels, stockIssues, notes, manifest, purchase, gates } = plan;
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
          availableSizes(stock, unit) +
          ' · margin ' +
          m(stock.edge) +
          ' · kerf ' +
          m(stock.kerf) +
          ' · ' +
          (stock.rotate ? 'rotation allowed' : 'grain locked'),
      ) +
      table(
        'Readiness',
        ['Gate', 'Result'],
        [
          ['Parts and stock', gates.materials],
          ['Construction and cut order', gates.construction],
          [
            'Physical verification',
            outstanding(w, revision) +
              ' open checks · ' +
              findings.length +
              ' design findings · confirm in the shop',
          ],
        ],
      ) +
      journeyReport(w, plan, revision, findings) +
      hardwareReport(c, w, unit) +
      fabricationReport(c, w, unit) +
      sourcingTable(w, labels, purchase, unit) +
      manifestTables(manifest) +
      assemblyChecks(c, m) +
      table(
        'Stock and joint review',
        ['Check'],
        stockIssues.map((x) => [x]),
      ) +
      accessReport(findings) +
      table(
        'Design findings by state',
        ['Part, finding and next check'],
        findings.map((f) => [f]),
      ) +
      observationReport(captions, w, revision) +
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
