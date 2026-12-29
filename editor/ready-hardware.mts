import type { Cabinet } from './cabinet-model.mjs';
import { choice, list, record, invalid } from './enclosure-input.mjs';
import { measurements, paragraph, section, table, type Unit } from './plan-document.mjs';
import { short } from './qualification-record.mjs';
import { hardwarePlan, type HardwareRow } from './ready-hardware-plan.mjs';
export { controlKey } from './ready-hardware-plan.mjs';

export const supplies = ['Pending', 'As planned', 'Substitute'] as const;
export interface HardwareRecord {
  key: string;
  cabinet: string;
  supply: (typeof supplies)[number];
  model: string;
  size: number | null;
  recess: number | null;
  clearance: number | null;
  fastener: string;
  note: string;
  observed: string | null;
  checked: boolean;
}
interface HardwareWorkshop {
  cabinet: string;
  hardware?: HardwareRecord[];
}
export function blankHardware(key: string, cabinet: string): HardwareRecord {
  return {
    key,
    cabinet,
    supply: 'Pending',
    model: '',
    size: null,
    recess: null,
    clearance: null,
    fastener: '',
    note: '',
    observed: null,
    checked: false,
  };
}
function values(r: HardwareRecord) {
  return [r.key, r.cabinet, r.supply, r.model, r.size, r.recess, r.clearance, r.fastener, r.note];
}
// A physical check cannot carry to a replacement model or a changed measurement.
// The snapshot binds a human observation to its inputs, not to a screen unit.
export function observation(r: HardwareRecord) {
  return JSON.stringify(values(r));
}
export function hardwareKey(w: HardwareWorkshop) {
  return [...(w.hardware ?? [])]
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(values);
}
export function resetHardware(w: HardwareWorkshop) {
  for (const r of w.hardware ?? []) {
    r.observed = null;
    r.checked = false;
  }
}
export function missingHardware(row: HardwareRow, r: HardwareRecord) {
  const missing: string[] = [];
  if (r.supply === 'Pending') missing.push('purchase decision');
  if (!r.model.trim()) missing.push('model');
  if (r.size === null) missing.push(row.dimension.toLowerCase());
  if (row.recess !== undefined && r.recess === null) missing.push('recess depth');
  if (r.clearance === null) missing.push('clearance');
  if (!r.fastener.trim()) missing.push('retention details');
  if (!r.note.trim())
    missing.push(r.supply === 'Substitute' ? 'substitution review' : 'fit evidence');
  return missing;
}
function text(v: unknown, limit: number) {
  return v === '' || short(v, limit) ? v : invalid();
}
function measure(v: unknown, min = 0) {
  if (v === null) return null;
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= 1000 ? v : invalid();
}
export function readHardware(value: unknown, c: Cabinet, cabinet: string): HardwareRecord[] {
  const plan = hardwarePlan(c, cabinet, 'in');
  const rows = new Map(plan.flatMap((g) => g.rows.map((r) => [r.key, r] as const)));
  const fields = Object.keys(blankHardware('', ''));
  return list(value, rows.size).map((raw) => {
    const item = record(raw, fields);
    const { key, checked, observed } = item;
    if (
      typeof key !== 'string' ||
      typeof checked !== 'boolean' ||
      item['cabinet'] !== cabinet ||
      (observed !== null && typeof observed !== 'string')
    )
      return invalid();
    const row = rows.get(key);
    if (!row) return invalid();
    rows.delete(key);
    const result: HardwareRecord = {
      key,
      cabinet,
      supply: choice(item['supply'], supplies),
      model: text(item['model'], 120),
      size: measure(item['size'], 0.000001),
      recess: measure(item['recess']),
      clearance: measure(item['clearance']),
      fastener: text(item['fastener'], 160),
      note: text(item['note'], 240),
      observed,
      checked,
    };
    if (
      (row.recess === undefined && result.recess !== null) ||
      (observed !== null &&
        (observed !== observation(result) || missingHardware(row, result).length)) ||
      (checked && !observed)
    )
      return invalid();
    return result;
  });
}

export function hardwareStatus(row: HardwareRow, r: HardwareRecord) {
  const missing = missingHardware(row, r);
  const measured = !missing.length && r.observed === observation(r);
  const installed = measured && r.checked;
  const reasons: string[] = [];
  if (row.conflict) reasons.push(row.conflict);
  if (r.supply === 'Substitute')
    reasons.push('Substitute · Reconcile the model and update the plan.');
  // Only remove floating-point noise from unit conversion. No fit tolerance is assumed.
  if (r.size !== null && row.size !== null && Math.abs(r.size - row.size) > 1e-9)
    reasons.push(row.dimension + ' differs from plan.');
  if (r.recess !== null && row.recess != null && Math.abs(r.recess - row.recess) > 1e-9)
    reasons.push('Recess depth differs from plan.');
  if (r.clearance !== null && row.clearance != null && r.clearance + 1e-9 < row.clearance)
    reasons.push('Clearance below plan.');
  if (!measured)
    reasons.push(
      missing.length
        ? 'Record ' + missing.join(', ') + '.'
        : 'Confirm these measurements on the actual part.',
    );
  return { missing, measured, installed, hold: reasons.join(' ') };
}
export function hardwareReview(c: Cabinet, w: HardwareWorkshop, unit: Unit) {
  const groups = hardwarePlan(c, w.cabinet, unit);
  const entries = new Map(
    (w.hardware ?? []).filter((r) => r.cabinet === w.cabinet).map((r) => [r.key, r]),
  );
  const holds: string[] = [];
  let total = 0,
    installed = 0,
    measured = 0;
  for (const group of groups) {
    for (const issue of group.issues) holds.push(group.label + ' · ' + issue);
    for (const row of group.rows) {
      const r = entries.get(row.key) ?? blankHardware(row.key, w.cabinet);
      const status = hardwareStatus(row, r);
      total++;
      if (status.measured) measured++;
      if (status.installed) installed++;
      if (status.hold) holds.push(group.label + ' · ' + row.label + ' · ' + status.hold);
    }
  }
  return { groups, holds, total, installed, measured };
}
export function plannedHardware(row: HardwareRow, unit: Unit) {
  const m = measurements(unit).length;
  const lines = [row.reference, row.dimension + ' ' + m(row.size)];
  if (row.recess !== undefined) lines.push('Recess depth ' + m(row.recess));
  if (row.clearance != null) lines.push('Clearance ' + m(row.clearance));
  return [...lines, ...row.operations];
}
export function hardwareReport(c: Cabinet, w: HardwareWorkshop, unit: Unit) {
  const review = hardwareReview(c, w, unit);
  const m = measurements(unit).length;
  const entries = new Map(
    (w.hardware ?? []).filter((r) => r.cabinet === w.cabinet).map((r) => [r.key, r]),
  );
  return (
    section('Machining and hardware') +
    paragraph(
      'Private record · ' +
        review.measured +
        ' measured · ' +
        review.installed +
        ' installations checked of ' +
        review.total +
        '. Observations are self-reported. Review all machining warnings and verify fit, support and electrical ratings separately.',
    ) +
    review.groups
      .map(
        (group) =>
          paragraph(group.label + ' · Revision ' + group.revision) +
          [...group.notes, ...group.issues].map(paragraph).join('') +
          table(
            group.label,
            ['Position', 'Plan and machining checks', 'Actual hardware', 'Review'],
            group.rows.map((row) => {
              const r = entries.get(row.key) ?? blankHardware(row.key, w.cabinet);
              const status = hardwareStatus(row, r);
              const actual = [
                r.supply,
                r.model,
                row.dimension + ' ' + m(r.size),
                ...(row.recess === undefined ? [] : ['Recess depth ' + m(r.recess)]),
                'Clearance ' + m(r.clearance),
                'Retention ' + (r.fastener || 'unknown'),
                r.note,
              ];
              return [
                row.label,
                [...plannedHardware(row, unit), ...row.warnings].join(' · '),
                actual.filter(Boolean).join(' · '),
                [
                  status.hold,
                  status.measured ? 'Measured' : 'Measurements pending',
                  status.installed ? 'Installation checked' : 'Installation pending',
                ]
                  .filter(Boolean)
                  .join(' · '),
              ];
            }),
          ),
      )
      .join('')
  );
}
