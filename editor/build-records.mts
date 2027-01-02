import { choice, list, record } from './enclosure-input.mjs';
import {
  redactProcurementForShare,
  validateProcurementState,
  type ProcurementState,
} from './procurement-model.mjs';

// Display codes are positions within one drawing. Persist the component identity
// as well, so reordering the drawing cannot reassign service history.
export interface PartIdentity {
  part: string;
  revision: string;
  name: string;
  code: string;
}
export interface PartNote extends PartIdentity {
  note: string;
}
export interface ServiceEntry extends PartIdentity {
  id: string;
  date: string;
  symptoms: string;
  replacement: string;
  checks: string;
}
export const orderStates = ['planned', 'ordered', 'received', 'cancelled'] as const;
export interface Purchase {
  id: string;
  revision: string;
  supplier: string;
  status: (typeof orderStates)[number];
  packs: number;
}
export interface BuildRecords {
  parts: PartNote[];
  purchases: Purchase[];
  service: ServiceEntry[];
  procurement?: ProcurementState;
}

export const emptyRecords = (): BuildRecords => ({ parts: [], purchases: [], service: [] });
export function recordCounts(r?: BuildRecords) {
  return {
    parts: r?.parts.length ?? 0,
    purchases: r?.purchases.length ?? 0,
    service: r?.service.length ?? 0,
  };
}
export function shareRecords(
  r: BuildRecords,
  options: { notes: boolean; costs: boolean; measurements: boolean },
): BuildRecords {
  // No retained IDs, dates, part labels, quantities or vendor hints for withheld rows.
  const rawProc = redactProcurementForShare(r.procurement, options.costs);
  const procurement =
    rawProc && !options.notes
      ? {
          ...rawProc,
          quotes: rawProc.quotes.map((q) => ({ ...q, availabilityNote: '', notes: '' })),
          suppliers: rawProc.suppliers.map((s) => ({ ...s, notes: '' })),
          orders: rawProc.orders.map((o) => ({ ...o, notes: '' })),
        }
      : rawProc;
  return validateRecords({
    parts: options.notes ? r.parts : [],
    purchases: options.costs ? r.purchases : [],
    service: options.notes ? r.service : [],
    ...(procurement ? { procurement } : {}),
  });
}

function text(value: unknown, limit: number, optional = false) {
  if (
    typeof value !== 'string' ||
    value.length > limit ||
    (!optional && !value.trim()) ||
    /[\p{Cc}\p{Cs}]/u.test(value)
  )
    throw Error('Check the length and contents of the workshop entry.');
  return value;
}
function revision(v: unknown) {
  const rev = text(v, 8);
  if (!/^[a-f0-9]{8}$/.test(rev)) throw Error('Check the recorded part revision.');
  return rev;
}
const identityKeys = ['part', 'revision', 'name', 'code'];
function identity(r: Record<string, unknown>): PartIdentity {
  return {
    part: text(r['part'], 256),
    revision: revision(r['revision']),
    name: text(r['name'], 512),
    code: text(r['code'], 24),
  };
}
function unique<T>(rows: T[], key: (v: T) => string) {
  if (new Set(rows.map(key)).size !== rows.length) throw Error('Duplicate workshop entry.');
  return rows;
}
function entry(raw: unknown): ServiceEntry {
  const row = record(raw, [...identityKeys, 'id', 'date', 'symptoms', 'replacement', 'checks']);
  const date = text(row['date'], 10);
  if (
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ||
    date.startsWith('0000') ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error('Enter a real service date.');
  const symptoms = text(row['symptoms'], 500, true),
    replacement = text(row['replacement'], 500, true),
    checks = text(row['checks'], 500, true);
  if (!symptoms.trim() && !replacement.trim() && !checks.trim())
    throw Error('Enter a symptom, replacement or check.');
  return { ...identity(row), id: text(row['id'], 80), date, symptoms, replacement, checks };
}
function purchase(raw: unknown): Purchase {
  const r = record(raw, ['id', 'revision', 'supplier', 'status', 'packs']);
  const packs = r['packs'],
    status = choice(r['status'], orderStates);
  if (
    typeof packs !== 'number' ||
    !Number.isSafeInteger(packs) ||
    packs < 0 ||
    (status === 'ordered' || status === 'received' ? packs === 0 : packs !== 0)
  )
    throw Error('Check the ordered or received pack count.');
  return {
    id: text(r['id'], 256),
    revision: revision(r['revision']),
    supplier: text(r['supplier'], 240, true),
    status,
    packs,
  };
}
export function validateRecords(raw: unknown): BuildRecords {
  const hasProc =
    raw !== null &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    Object.hasOwn(raw, 'procurement');
  const input = record(
    raw,
    hasProc ? ['parts', 'purchases', 'service', 'procurement'] : ['parts', 'purchases', 'service'],
  );
  const parts = list(input['parts'], 1024).map((v) => {
    const row = record(v, [...identityKeys, 'note']);
    return { ...identity(row), note: text(row['note'], 500) };
  });
  const procurement =
    input['procurement'] === undefined ? undefined : validateProcurementState(input['procurement']);
  return {
    parts: unique(parts, (v) => v.part),
    purchases: unique(list(input['purchases'], 2048).map(purchase), (v) => v.id),
    service: unique(list(input['service'], 1024).map(entry), (v) => v.id),
    ...(procurement ? { procurement } : {}),
  };
}
