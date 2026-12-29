import type { KitStatus } from './kit-catalog.mjs';
import type { KitEntry, KitState } from './kit-model.mjs';

// Quantities come from the design. Only deliberate changes and custom items
// belong in the saved budget. Prices always describe a complete purchase pack.
export const categories = [
  'stock',
  'trim',
  'controls',
  'electronics',
  'display',
  'accessories',
  'hardware',
  'finishes',
  'artwork',
  'printing',
  'other',
] as const;
export type Category = (typeof categories)[number];
export type Scope = 'controller' | 'cabinet' | 'combined';

export function categoryLabel(category: Category) {
  if (category === 'stock') return 'Sheet stock';
  if (category === 'printing') return '3D printing';
  return category.charAt(0).toUpperCase() + category.slice(1);
}

export interface CostItem {
  have?: number;
  id: string;
  name: string;
  category: Category;
  unit: string;
  quantity: number | null;
  source: string;
  positions?: string;
  hint?: string;
}
export interface PrintCost {
  mode: 'filament' | 'quote';
  group: string;
  material: string;
  grams: number | null;
  basis: 'part' | 'batch';
  supports: number;
  included: boolean;
  source: string;
}
export interface CostFields {
  name: string;
  category: Category;
  unit: string;
  quantity: number | null;
  owned: number;
  pack: number;
  price: number | null;
  waste: number;
  vendor: string;
  url: string;
  date: string;
  notes: string;
  removed: boolean;
  print: PrintCost | null;
}
export interface CostEdit {
  id: string;
  base: string;
  changes: Partial<CostFields>;
}
export interface Budget {
  scope: Scope;
  currency: string;
  tax: number;
  shipping: number;
  contingency: number;
  custom: CostItem[];
  edits: CostEdit[];
  kit?: KitState;
}
export interface CostLine extends CostFields {
  id: string;
  source: string;
  positions?: string;
  hint: string;
  base: string;
  custom: boolean;
  edited: boolean;
  stale: boolean;
  orphan: boolean;
  overflow: boolean;
  needed: number | null;
  unitNeeded: string;
  buy: number | null;
  packs: number | null;
  value: number | null;
  cash: number | null;
  sharedWith: string;
  kit?: KitStatus | 'bundle';
  covered?: number;
  coverageIssue?: boolean;
}
interface Totals {
  value: number;
  cash: number;
  incomplete: boolean;
}
export interface CategoryTotal extends Totals {
  category: Category;
}
export interface Estimate extends Totals {
  revision: string;
  currency: string;
  lines: CostLine[];
  categories: CategoryTotal[];
  tax: number;
  shipping: number;
  contingency: number;
  total: number;
}

export function emptyBudget(): Budget {
  return {
    scope: 'combined',
    currency: 'USD',
    tax: 0,
    shipping: 0,
    contingency: 0,
    custom: [],
    edits: [],
  };
}
export function emptyPrint(): PrintCost {
  return {
    mode: 'filament',
    group: '',
    material: '',
    grams: null,
    basis: 'part',
    supports: 0,
    included: true,
    source: '',
  };
}

function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Expected a budget record.');
  return Object.fromEntries(Object.entries(raw));
}
function text(raw: unknown, max = 2048, required = false) {
  if (
    typeof raw !== 'string' ||
    raw.length > max ||
    (required && !raw.trim()) ||
    /[\p{Cc}\ud800-\udfff\ufffe\uffff]/u.test(raw.replace(/[\r\n\t]/g, ''))
  )
    throw Error('Enter ' + (required ? 'a value of ' : '') + 'up to ' + max + ' characters.');
  return raw;
}
function amount(raw: unknown, max = 1e9, min = 0) {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max)
    throw Error('Enter a number from ' + min + ' to ' + max + '.');
  return raw;
}
function optionalAmount(raw: unknown) {
  return raw === null ? null : amount(raw);
}
function flag(raw: unknown) {
  if (typeof raw !== 'boolean') throw Error('Invalid budget setting.');
  return raw;
}
function category(raw: unknown) {
  const value = categories.find((x) => x === raw);
  if (!value) throw Error('Choose a budget category.');
  return value;
}
function vendorUrl(raw: unknown) {
  const value = text(raw).trim();
  if (!value) return '';
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw Error('Use a vendor web address without credentials.');
  return value;
}
function quoteDate(raw: unknown) {
  const value = text(raw, 10);
  if (
    value &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value)
  )
    throw Error('Enter a valid quote date.');
  return value;
}
function validatePrint(raw: unknown): PrintCost | null {
  if (raw === null) return null;
  const r = record(raw);
  const mode = r['mode'],
    basis = r['basis'];
  if ((mode !== 'filament' && mode !== 'quote') || (basis !== 'part' && basis !== 'batch'))
    throw Error('Invalid print method or weight basis.');
  return {
    mode,
    basis,
    group: text(r['group']).trim(),
    material: text(r['material']),
    grams: optionalAmount(r['grams']),
    supports: amount(r['supports']),
    included: flag(r['included']),
    source: text(r['source']),
  };
}
function validateItem(raw: unknown): CostItem {
  const r = record(raw);
  const id = text(r['id'], 256, true);
  if (!/^custom-[a-zA-Z0-9_-]{1,80}$/.test(id)) throw Error('Invalid custom item ID.');
  return {
    id,
    name: text(r['name'], 256, true),
    category: category(r['category']),
    unit: text(r['unit'], 32, true),
    quantity: optionalAmount(r['quantity']),
    source: text(r['source']),
    ...(r['hint'] === undefined ? {} : { hint: text(r['hint']) }),
  };
}
function validateChanges(raw: unknown): Partial<CostFields> {
  const r = record(raw),
    fields: Partial<CostFields> = {};
  if ('name' in r) fields.name = text(r['name'], 256, true);
  if ('category' in r) fields.category = category(r['category']);
  if ('unit' in r) fields.unit = text(r['unit'], 32, true);
  if ('quantity' in r) fields.quantity = optionalAmount(r['quantity']);
  if ('owned' in r) fields.owned = amount(r['owned']);
  if ('pack' in r) fields.pack = amount(r['pack'], 1e9, 0.000001);
  if ('price' in r) fields.price = optionalAmount(r['price']);
  if ('waste' in r) fields.waste = amount(r['waste'], 1000);
  if ('vendor' in r) fields.vendor = text(r['vendor']);
  if ('url' in r) fields.url = vendorUrl(r['url']);
  if ('date' in r) fields.date = quoteDate(r['date']);
  if ('notes' in r) fields.notes = text(r['notes']);
  if ('removed' in r) fields.removed = flag(r['removed']);
  if ('print' in r) fields.print = validatePrint(r['print']);
  return fields;
}
function records<T extends { id: string }>(raw: unknown, limit: number, parse: (r: unknown) => T) {
  if (!Array.isArray(raw) || raw.length > limit) throw Error('Budget row limit ' + limit + '.');
  const rows = raw.map(parse);
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw Error('Duplicate budget row.');
  return rows;
}

function kitIdentity(r: Record<string, unknown>) {
  const id = text(r['id'], 80, true);
  if (!/^[a-zA-Z0-9_-]+$/.test(id) || id === 'bundle') throw Error('Invalid kit ID.');
  return {
    id,
    name: text(r['name'], 256, true),
    source: text(r['source']),
    url: vendorUrl(r['url']),
  };
}
function players(raw: unknown) {
  const count = amount(raw, 8, 1);
  if (!Number.isInteger(count)) throw Error('Use a whole player count.');
  return count;
}
function validateEntry(raw: unknown): KitEntry {
  const r = record(raw),
    status = r['status'],
    optional = flag(r['optional']),
    covers = text(r['covers'], 256);
  if (status !== 'included' && status !== 'separate' && status !== 'owned' && status !== 'unknown')
    throw Error('Choose how the kit part is supplied.');
  if (covers.startsWith('kit:') || covers.startsWith('custom-'))
    throw Error('Match kit parts to design rows only.');
  return {
    ...kitIdentity(r),
    status,
    optional,
    covers,
    ...(r['reviewMatch'] !== undefined && flag(r['reviewMatch']) && !covers
      ? { reviewMatch: true }
      : {}),
    selected: r['selected'] === undefined ? !optional : flag(r['selected']),
    quantity: optionalAmount(r['quantity']),
    included: optionalAmount(r['included']),
    category: category(r['category']),
    perPlayer: flag(r['perPlayer']),
    hint: text(r['hint']),
  };
}
function validateKit(raw: unknown): KitState {
  const r = record(raw);
  return {
    ...kitIdentity(r),
    players: players(r['players']),
    perBundle: players(r['perBundle']),
    detached: flag(r['detached']),
    parts: records(r['parts'], 128, validateEntry),
  };
}

export function validateBudget(raw: unknown): Budget {
  const r = record(raw),
    scope = r['scope'],
    currency = r['currency'];
  if (scope !== 'controller' && scope !== 'cabinet' && scope !== 'combined')
    throw Error('Choose a controller, cabinet or combined budget.');
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency))
    throw Error('Use a three-letter currency code.');
  const custom = records(r['custom'], 500, validateItem);
  const customIds = new Set(custom.map((item) => item.id));
  const kit = r['kit'] === undefined ? undefined : validateKit(r['kit']);
  const kitIds = new Set(kit?.parts.map((part) => 'kit:' + part.id));
  if (kit) kitIds.add('kit:bundle');
  const edits = records(r['edits'], 2048, (raw) => {
    const edit = record(raw);
    const id = text(edit['id'], 256, true);
    if (id.startsWith('custom-') && !customIds.has(id)) throw Error('Missing custom budget item.');
    const base = text(edit['base'], 17, true);
    if (!/^[a-f0-9]{8}\|[a-f0-9]{8}$/.test(base)) throw Error('Invalid budget revision.');
    const changes = validateChanges(edit['changes']);
    if (id.startsWith('kit:')) {
      if (!kitIds.has(id) || changes.print) throw Error('Invalid kit row.');
      if (id === 'kit:bundle' && changes.quantity != null && !Number.isInteger(changes.quantity))
        throw Error('Use a whole number of kits.');
    }
    return { id, base, changes };
  });
  const groups = new Map<string, string>();
  for (const { changes } of edits) {
    const print = changes.print;
    if (print?.mode !== 'filament' || !print.group) continue;
    const settings = JSON.stringify([
      print.material,
      changes.owned ?? 0,
      changes.pack ?? 1000,
      changes.price ?? null,
    ]);
    if (groups.has(print.group) && groups.get(print.group) !== settings)
      throw Error('Shared spool settings disagree for ' + print.group + '.');
    groups.set(print.group, settings);
  }
  return {
    scope,
    currency,
    tax: amount(r['tax'], 1000),
    shipping: amount(r['shipping']),
    contingency: amount(r['contingency'], 1000),
    custom,
    edits,
    ...(kit ? { kit } : {}),
  };
}

export function changeCurrency(budget: Budget, currency: string): Budget {
  if (budget.currency === currency) return budget;
  return validateBudget({
    ...budget,
    currency,
    shipping: 0,
    edits: budget.edits.map((e) => {
      const changes = { ...e.changes };
      delete changes.price;
      delete changes.date;
      return { ...e, changes };
    }),
  });
}
export function redactBudget(budget: Budget): Budget {
  return validateBudget({
    ...emptyBudget(),
    currency: budget.currency,
    scope: budget.scope,
    kit: budget.kit,
    custom: budget.custom.map(({ id, name, category, unit, quantity }) => ({
      id,
      name,
      category,
      unit,
      quantity,
      source: 'Custom',
    })),
    edits: budget.edits.map((e) => {
      const changes = { ...e.changes };
      delete changes.price;
      delete changes.notes;
      delete changes.vendor;
      delete changes.date;
      delete changes.url;
      if (changes.print) changes.print = { ...changes.print, source: '' };
      return { ...e, changes };
    }),
  });
}

function share(changes: Partial<CostFields>, first: Partial<CostFields>) {
  if (!changes.print || !first.print) return;
  changes.print = { ...changes.print, material: first.print.material };
  changes.owned = first.owned ?? 0;
  changes.pack = first.pack ?? 1000;
  changes.price = first.price ?? null;
}
function groupOf(print: PrintCost | null | undefined) {
  return print?.mode === 'filament' ? print.group : '';
}

// Even if a stable design ID survives a substitution, the builder matched
// the old part. Keep prices and stock, but require a fresh pairing.
function reviewMatches(budget: Budget, id: string, patch?: Partial<CostFields>): Budget {
  const kit = budget.kit;
  if (!kit || (!patch?.name && !patch?.category && !patch?.unit)) return budget;
  const parts = kit.parts.map((part) =>
    part.covers && (part.covers === id || 'kit:' + part.id === id)
      ? { ...part, covers: '', reviewMatch: true }
      : part,
  );
  return { ...budget, kit: { ...kit, parts } };
}

export function updateLine(budget: Budget, line: CostLine, patch: Partial<CostFields>): Budget {
  if (line.orphan) throw Error('Restore the source item or reset its saved changes.');
  const previous = budget.edits.find((e) => e.id === line.id);
  const changes = { ...previous?.changes };
  const next = validateChanges(patch);
  if ('print' in next && next.print?.mode !== line.print?.mode) {
    // A spool is priced by weight. A quote is priced by part or batch.
    changes.owned = 0;
    changes.pack = next.print?.mode === 'filament' ? 1000 : 1;
    changes.price = null;
  }
  // A form can submit every field even when only one changed. Avoid freezing
  // an unchanged source quantity, label or unit against future design edits.
  if (next.quantity === line.quantity) delete next.quantity;
  if (next.unit === line.unit) delete next.unit;
  if (next.name === line.name) delete next.name;
  if (next.owned === line.owned && !('print' in next)) delete next.owned;
  if (next.category === line.category) delete next.category;
  Object.assign(changes, next);
  const group = groupOf(changes.print);
  const edits = budget.edits.filter((e) => e.id !== line.id);
  if (group) {
    const peers = edits.filter((e) => groupOf(e.changes.print) === group);
    const first = peers[0];
    if (first && groupOf(line.print) !== group) {
      share(changes, first.changes);
    } else {
      for (const peer of peers) {
        const revised = { ...peer.changes };
        share(revised, changes);
        edits[edits.indexOf(peer)] = { ...peer, changes: revised };
      }
    }
  }
  const exclusionOnly = 'removed' in next && Object.keys(next).length === 1;
  const base = exclusionOnly && previous ? previous.base : line.base;
  edits.push({ id: line.id, base, changes });
  return validateBudget({ ...reviewMatches(budget, line.id, next), edits });
}
export function removeLine(budget: Budget, line: CostLine): Budget {
  return updateLine(budget, line, { removed: true });
}
export function resetLine(budget: Budget, id: string): Budget {
  const prior = budget.edits.find((e) => e.id === id);
  return {
    ...reviewMatches(budget, id, prior?.changes),
    edits: budget.edits.filter((e) => e.id !== id),
  };
}
export function deleteItem(budget: Budget, id: string): Budget {
  if (!budget.custom.some((item) => item.id === id)) throw Error('Choose a custom item.');
  return { ...resetLine(budget, id), custom: budget.custom.filter((item) => item.id !== id) };
}
export function addItem(
  budget: Budget,
  item: CostItem,
  revision: string,
  changes?: Partial<CostFields>,
): Budget {
  if (budget.edits.some((e) => e.id === item.id)) throw Error('Duplicate budget row.');
  const custom = validateItem(item);
  const next = validateBudget({ ...budget, custom: [...budget.custom, custom] });
  if (!changes) return next;
  return updateLine(next, buildLine(custom, revision, true, false), changes);
}

// Short, local change indicator. Avoid copying freeform source details
// into shared budget records. Never use this as evidence of authenticity.
export function costFingerprint(shape: string) {
  let hash = 2166136261;
  for (let i = 0; i < shape.length; i++) hash = Math.imul(hash ^ shape.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function buildLine(
  item: CostItem,
  revision: string,
  custom: boolean,
  orphan: boolean,
  edit?: CostEdit,
): CostLine {
  const { id, name, category, unit, quantity, source, hint } = item;
  const signature =
    costFingerprint(JSON.stringify([name, category, unit, quantity, custom ? '' : source])) + '|';
  const base = signature + costFingerprint(revision);
  const print = edit?.changes.print;
  const filament = print?.mode === 'filament';
  return {
    id,
    name,
    category,
    unit,
    quantity,
    source,
    ...(item.positions ? { positions: item.positions } : {}),
    hint: hint ?? '',
    base,
    custom,
    orphan,
    overflow: false,
    edited: !!edit,
    stale: !!edit && !orphan && (print ? edit.base !== base : !edit.base.startsWith(signature)),
    owned: item.have ?? 0,
    pack: filament ? 1000 : 1,
    price: null,
    waste: 0,
    vendor: '',
    url: '',
    date: '',
    notes: '',
    removed: false,
    print: null,
    ...edit?.changes,
    needed: null,
    unitNeeded: filament ? 'g' : (edit?.changes.unit ?? unit),
    buy: null,
    packs: null,
    value: null,
    cash: null,
    sharedWith: '',
  };
}

let lastCurrency = '';
let lastFormatter: Intl.NumberFormat;
function formatter(currency: string) {
  if (lastCurrency !== currency || !lastFormatter) {
    lastFormatter = new Intl.NumberFormat(undefined, { style: 'currency', currency });
    lastCurrency = currency;
  }
  return lastFormatter;
}
export function money(value: number, currency: string) {
  return formatter(currency).format(value);
}

// Avoid an extra pack when a decimal such as 0.3 / 0.1 is a few ulps off.
// Round currency at each line and charge, using the currency's minor unit.
function clean(value: number) {
  if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER)
    throw new RangeError('Amount too large. Reduce the quantity or price.');
  return Number(value.toPrecision(15));
}
function requiredUnits(line: CostLine) {
  const { quantity, print } = line;
  if (quantity === null || quantity === 0) return quantity;
  let needed = quantity;
  if (print?.mode === 'filament') {
    if (print.grams === null) return null;
    const grams = print.grams + (print.included ? 0 : print.supports);
    needed = grams * (print.basis === 'part' ? quantity : 1);
  }
  return clean(needed * (1 + line.waste / 100));
}

function addKitLines(
  kit: KitState,
  add: (item: CostItem) => CostLine,
  edits: Map<string, CostEdit>,
) {
  function excluded(part: KitEntry) {
    return edits.get('kit:' + part.id)?.changes.removed ?? part.selected === false;
  }
  const bundle = kit.parts.some((part) => {
    const qty = edits.get('kit:' + part.id)?.changes.quantity;
    return (
      part.status === 'included' &&
      !excluded(part) &&
      (qty === undefined ? part.quantity : qty) !== 0
    );
  })
    ? add({
        id: 'kit:bundle',
        name: kit.name + ' · Bundle',
        category: 'other',
        quantity: Math.ceil(kit.players / kit.perBundle),
        unit: 'kit',
        source: kit.source,
        hint: 'Price the whole kit once. Included parts above its allowance cost extra. Check player support.',
      })
    : undefined;
  if (bundle) bundle.kit = 'bundle';
  const count = bundle && !bundle.removed ? (bundle.quantity ?? 0) : 0;
  const parts = new Map<CostLine, KitEntry>();
  for (const part of kit.parts) {
    const quantity =
      part.perPlayer && part.quantity !== null ? part.quantity * kit.players : part.quantity;
    const line = add({
      id: 'kit:' + part.id,
      name: part.name,
      category: part.category,
      quantity,
      unit: 'each',
      source: part.source || kit.source,
      hint: part.hint,
    });
    line.kit = part.status;
    line.removed = excluded(part);
    if (!line.removed) parts.set(line, part);
  }
  return { parts, count };
}

function kitSupply(line: CostLine, part: KitEntry, count: number) {
  const need = requiredUnits(line);
  if (part.status === 'included' && need !== 0) {
    if (count && part.included !== null && line.unit === 'each') {
      if (need !== null) line.covered = Math.min(need, count * part.included);
    } else {
      line.coverageIssue = true;
      line.hint += ' No credit. Check the bundle count, units and included quantity.';
    }
  } else if (part.status === 'owned' && need !== null) {
    line.owned = need;
  }
}

function creditDesign(line: CostLine, part: KitEntry, row: CostLine | undefined) {
  if (part.reviewMatch) {
    line.coverageIssue = true;
    line.hint += ' The matched item changed. Choose a design row again or confirm an extra part.';
    return;
  }
  if (!part.covers) return;
  if (
    !row ||
    row.removed ||
    row.print ||
    row.unit !== 'each' ||
    line.unit !== 'each' ||
    !row.quantity ||
    !line.quantity ||
    part.status === 'unknown'
  ) {
    line.coverageIssue = true;
    line.hint += ' No credit. Review the design match and supply status.';
    return;
  }
  // A match is a purchasing decision only. Never mutate geometry or the
  // design row's quantity, unit, stock, overrides or original quote.
  const before = row.covered ?? 0;
  const after = Math.min(row.quantity, clean(before + line.quantity));
  const used = clean(after - before);
  row.covered = after;
  line.hint += ' Covers ' + used + ' × ' + row.name + '.';
  if (used) row.hint += ' Covered by ' + line.name + ' × ' + used + '.';
}

function purchase(rows: CostLine[], round: (n: number) => number) {
  const first = rows[0];
  if (!first) return;
  let demand = 0,
    missing = false;
  for (const line of rows) {
    line.needed = requiredUnits(line);
    if (line.needed === null || line.kit === 'unknown') missing = true;
    else {
      const uncovered = clean(Math.max(0, line.needed - (line.covered ?? 0)));
      demand = clean(demand + uncovered);
      if (!uncovered && line.covered) line.value = 0;
      else if (line.price !== null) line.value = round((uncovered / line.pack) * line.price);
    }
    if (line !== first) {
      line.sharedWith = first.name;
      line.packs = line.buy = line.cash = 0;
    }
  }
  if (missing) return;
  // Subtraction magnifies tiny representation errors when most stock is on
  // hand. Compare coverage on the original scale before adding a partial pack.
  const whole = Math.floor(Math.max(0, demand - first.owned) / first.pack);
  const covered = clean(first.owned + whole * first.pack);
  first.packs = covered >= demand ? whole : whole + 1;
  if (!Number.isSafeInteger(first.packs)) throw new RangeError('Too many packs.');
  first.buy = clean(first.packs * first.pack);
  if (!first.packs) first.cash = 0;
  else if (first.price !== null) first.cash = round(first.packs * first.price);
}

export function estimate(budget: Budget, items: readonly CostItem[], revision: string): Estimate {
  const factor = 10 ** (formatter(budget.currency).resolvedOptions().maximumFractionDigits ?? 2);
  const round = (amount: number) => Math.round(clean(amount * factor)) / factor;
  const edits = new Map(budget.edits.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const lines: CostLine[] = [];
  function append(item: CostItem, custom: boolean, orphan = false) {
    if (seen.has(item.id)) throw Error('Duplicate budget item ' + item.id + '.');
    seen.add(item.id);
    const line = buildLine(item, revision, custom, orphan, edits.get(item.id));
    lines.push(line);
    return line;
  }
  for (const item of items) append(item, false);
  const measured = budget.kit ? new Map(lines.map((line) => [line.id, line])) : undefined;
  const inventory = budget.kit
    ? addKitLines(budget.kit, (item) => append(item, false), edits)
    : undefined;
  for (const item of budget.custom) append(item, true);
  for (const id of edits.keys()) {
    if (!seen.has(id))
      append(
        {
          id,
          name: id,
          category: 'other',
          unit: 'each',
          quantity: null,
          source: 'Source unavailable',
        },
        false,
        true,
      );
  }
  const active = lines.filter((row) => !row.removed && !row.orphan);
  const groups = new Map<string, CostLine[]>();
  // Bound all applicable amounts before summing, with headroom for tax,
  // contingency, shipping and rounding. A newly enlarged design can take
  // a previously valid price beyond safe precision. Keep the edit recoverable.
  const charges = (1 + budget.tax / 100) * (1 + budget.contingency / 100);
  const limit = Number.MAX_SAFE_INTEGER / (2 * factor * charges * Math.max(1, active.length));
  function allocate(rows: CostLine[], part?: KitEntry) {
    const item = rows[0];
    try {
      if (item && part && inventory) kitSupply(item, part, inventory.count);
      purchase(rows, (n) => {
        if (n > limit) throw new RangeError('Amount exceeds budget scale.');
        return round(n);
      });
      if (item && part) creditDesign(item, part, measured?.get(part.covers));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      for (const row of rows) {
        row.overflow = true;
        delete row.covered;
        row.hint = 'Amount too large. Check quantities, pack sizes and prices.';
        row.needed = row.value = row.cash = row.buy = row.packs = null;
      }
    }
  }
  // Only a successfully costed part can offset a design row. Handle all
  // supply and matching arithmetic inside the same bounds as purchases.
  if (inventory) {
    for (const [line, part] of inventory.parts) allocate([line], part);
  }
  for (const line of active) {
    if (inventory?.parts.has(line)) continue;
    const key = groupOf(line.print);
    if (!key) allocate([line]);
    else {
      const group = groups.get(key) ?? [];
      group.push(line);
      groups.set(key, group);
    }
  }
  for (const group of groups.values()) allocate(group);
  const sums = new Map<Category, CategoryTotal>();
  for (const line of active) {
    const row = sums.get(line.category) ?? {
      category: line.category,
      value: 0,
      cash: 0,
      incomplete: false,
    };
    row.incomplete ||=
      line.stale || !!line.coverageIssue || line.value === null || line.cash === null;
    row.value = round(row.value + (line.value ?? 0));
    row.cash = round(row.cash + (line.cash ?? 0));
    sums.set(line.category, row);
  }
  const totals = [...sums.values()];
  const value = round(totals.reduce((n, t) => n + t.value, 0));
  const cash = round(totals.reduce((n, t) => n + t.cash, 0));
  const tax = round((cash * budget.tax) / 100);
  const shipping = round(budget.shipping);
  const contingency = round(((cash + tax + shipping) * budget.contingency) / 100);
  return {
    revision,
    currency: budget.currency,
    lines,
    categories: totals,
    incomplete: totals.some((t) => t.incomplete),
    value,
    cash,
    tax,
    shipping,
    contingency,
    total: round(cash + tax + shipping + contingency),
  };
}

// A zero subtotal is meaningful only if every active amount is known.
// One fully owned part cannot establish that all purchases are free.
// Rows charged to a common spool or kit are placeholders, not quotes.
export function knownSubtotal(
  result: Estimate,
  n: number,
  key: 'cash' | 'value' = 'cash',
  category?: Category,
) {
  // Shipping can be known even when no purchase has a quote. Tax,
  // contingency and cash required all depend on the purchase subtotal.
  if ((category || key === 'value' ? n : result.cash) !== 0) return n;
  const active = result.lines.filter(
    (line) => !line.removed && !line.orphan && (!category || line.category === category),
  );
  if (!active.length) return n;
  const independent = active.filter(
    (line) =>
      !(key === 'cash' && line.sharedWith) &&
      !(line.covered && line.needed !== null && line.covered >= line.needed),
  );
  return independent.every((line) => line[key] !== null) ? n : null;
}
export function knownAmount(
  result: Estimate,
  n: number,
  key: 'cash' | 'value' = 'cash',
  category?: Category,
) {
  return knownSubtotal(result, n, key, category) === null ? 'Unknown' : money(n, result.currency);
}
