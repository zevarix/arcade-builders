// Catalog-free demand reconciliation, remaining-pack arithmetic, and pure order
// lifecycle transitions for Shopping & Procurement Studio (#790).
// Reconciles Budget rows, matched kit credits, on-hand stock, tracked orders,
// partial receipts, cancellations, exclusions, and overrides without double-counting
// or conflating ordered, received, and installed states.
import type { Design } from '../model.mjs';
import type { ArtProject } from './art-model.mjs';
import type { Purchase } from './build-records.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import {
  costFingerprint,
  emptyBudget,
  estimate,
  type Budget,
  type CostEdit,
  type CostItem,
  type CostLine,
  type Scope,
} from './cost-model.mjs';
import { sourceOf } from './dock-model.mjs';
import {
  assessQuoteForRequirement,
  emptyProcurementState,
  normalizeUnit,
  roundCurrency,
  summarizeCurrencyTotals,
  unitsCompatible,
  validateProcurementOrder,
  validateProcurementState,
  type CurrencyTotalEntry,
  type CurrencyTotalsSummary,
  type OrderStatus,
  type ProcurementDemandLine,
  type ProcurementOrder,
  type ProcurementQuote,
  type ProcurementState,
  type QuoteAssessment,
  type RequirementSelection,
  type SupplierTerms,
} from './procurement-model.mjs';

export interface PackRequirement {
  readonly packsToBuy: number | null;
  readonly unitsToBuy: number | null;
  readonly surplusUnits: number | null;
}

export interface RecordOrderInput {
  readonly id?: string | undefined;
  readonly requirementId: string;
  readonly variantId?: string | null | undefined;
  readonly quoteId?: string | null | undefined;
  readonly supplierId?: string | undefined;
  readonly supplierName?: string | undefined;
  readonly sku?: string | undefined;
  readonly unit?: string | undefined;
  readonly packQty?: number | undefined;
  readonly packsOrdered: number;
  readonly packPriceAtOrder?: number | null | undefined;
  readonly currency?: string | undefined;
  readonly status?: 'planned' | 'ordered' | undefined;
  readonly orderedOn?: string | undefined;
  readonly orderRef?: string | undefined;
  readonly notes?: string | undefined;
}

export interface DeriveDemandOptions {
  readonly scope?: Scope | undefined;
  readonly asOfDate?: string | null | undefined;
  readonly bridgeLegacyPurchases?: boolean | undefined;
  readonly quantityOverrides?: Readonly<Record<string, number>> | undefined;
  readonly receivedAlreadyCountedInOnHand?: boolean | Readonly<Record<string, boolean>> | undefined;
}

export interface DemandLineDetail extends ProcurementDemandLine {
  readonly selectedQuoteId: string | null;
  readonly selectedPackQty: number;
  readonly packsToBuy: number | null;
  readonly unitsToBuy: number | null;
  readonly surplusUnits: number | null;
  readonly outstandingSpend: number | null;
  readonly outstandingCurrency: string;
  readonly committedOrderSpend: number | null;
  readonly committedOrderCurrency: string;
  readonly orderIds: readonly string[];
  readonly installedStatus: 'separate-not-tracked-by-orders';
}

export interface GroupedDemandSummary {
  readonly groupKey: string;
  readonly label: string;
  readonly category: string;
  readonly variantId: string | null;
  readonly sku: string;
  readonly unit: string;
  readonly requirementIds: readonly string[];
  readonly positions: readonly string[];
  readonly grossNeeded: number | null;
  readonly onHand: number;
  readonly kitSupplied: number;
  readonly committedUnits: number;
  readonly receivedUnits: number;
  readonly remainingToBuyUnits: number | null;
  readonly oversupplyUnits: number;
  readonly selectedPackQty: number | null;
  readonly packsToBuy: number | null;
  readonly unitsToBuy: number | null;
  readonly surplusUnits: number | null;
  readonly unknownReasons: readonly string[];
}

export interface ProcurementDemandReport {
  readonly lines: readonly DemandLineDetail[];
  readonly grouped: readonly GroupedDemandSummary[];
  readonly designTotals: CurrencyTotalsSummary;
  readonly outstandingTotals: CurrencyTotalsSummary;
  readonly committedTotals: CurrencyTotalsSummary;
  readonly reviewHolds: readonly string[];
  readonly revision: string;
  readonly scope: Scope;
}

const MAX_QTY = 1e9;
const MAX_PACKS = 1e7;
const PACK_EPS = 1e-9;
const ZERO_TOL = 1e-12;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SCOPES = new Set<string>(['controller', 'cabinet', 'combined']);

function cleanQty(n: number): number {
  if (!Number.isFinite(n)) throw new RangeError('Quantity must be a finite number.');
  if (Math.abs(n) <= ZERO_TOL) return 0;
  const cleaned = Number(n.toPrecision(12));
  return cleaned === 0 ? 0 : cleaned;
}

function assertNonNegativeFinite(value: unknown, label: string, max = MAX_QTY): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
    throw new RangeError(`Invalid ${label}: expected a finite non-negative number.`);
  }
  return value === 0 ? 0 : value;
}

function assertPositiveFinite(value: unknown, label: string, max = MAX_QTY): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > max) {
    throw new RangeError(`Invalid ${label}: expected a finite positive number.`);
  }
  return value;
}

function assertPositiveInt(value: unknown, label: string, max = MAX_PACKS): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new RangeError(`Invalid ${label}: expected a positive whole number.`);
  }
  return value;
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const parts = value.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day
  );
}

function readPlainMap<T>(
  raw: unknown,
  label: string,
  parse: (value: unknown, key: string) => T,
): Map<string, T> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid ${label}: expected a plain object.`);
  }
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error(`Invalid ${label}: unsupported object prototype.`);
  }
  const out = new Map<string, T>();
  for (const key of Reflect.ownKeys(raw)) {
    if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) {
      throw new Error(`Invalid ${label}: unsupported key "${String(key)}".`);
    }
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      throw new Error(`Invalid ${label}["${key}"]: must be a plain value.`);
    }
    out.set(key, parse(desc.value, key));
  }
  return out;
}

function allocateOrderId(requirementId: string, existing: readonly ProcurementOrder[]): string {
  const taken = new Set(existing.map((o) => o.id));
  const prefix = `ord:${costFingerprint(requirementId)}`;
  for (let i = 1; i <= existing.length + 2; i++) {
    const candidate = `${prefix}:${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error('Could not allocate a unique order identifier.');
}

function uniqueStrings(items: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function quotePackPrice(quote: ProcurementQuote, packs: number): number | null {
  if (!Number.isFinite(packs) || packs <= 0 || quote.packPrice === null) return null;
  let price = quote.packPrice;
  if (quote.priceBreaks) {
    for (const tier of quote.priceBreaks) {
      if (packs >= tier.minPacks) price = tier.packPrice;
    }
  }
  return price;
}

/**
 * Compute exact whole-pack purchasing requirement and resulting pack surplus for a
 * remaining demand quantity, guarded against floating-point representation dust.
 */
export function computePackRequirement(
  remainingUnits: number | null,
  packQty: number,
): PackRequirement {
  const validPackQty = assertPositiveFinite(packQty, 'packQty');
  if (remainingUnits === null) {
    return { packsToBuy: null, unitsToBuy: null, surplusUnits: null };
  }
  const rem = assertNonNegativeFinite(remainingUnits, 'remainingUnits');
  const rawPacks = rem / validPackQty;
  if (rawPacks <= PACK_EPS) {
    return { packsToBuy: 0, unitsToBuy: 0, surplusUnits: 0 };
  }
  const packsToBuy = Math.ceil(rawPacks - PACK_EPS);
  if (!Number.isSafeInteger(packsToBuy) || packsToBuy > MAX_PACKS) {
    throw new RangeError('Required pack count exceeds safe bounds.');
  }
  const unitsToBuy = cleanQty(packsToBuy * validPackQty);
  const rawSurplus = unitsToBuy - rem;
  const surplusUnits = rawSurplus <= ZERO_TOL * Math.max(1, unitsToBuy) ? 0 : cleanQty(rawSurplus);
  return { packsToBuy, unitsToBuy, surplusUnits };
}

/**
 * Record a new procurement order non-destructively, freezing pack size and pack price
 * at order time so later supplier or pack-size switches never rewrite historical supply.
 */
export function recordOrder(state: ProcurementState, input: RecordOrderInput): ProcurementState {
  const validState = validateProcurementState(state);
  if (Object.is(input, null) || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid order input: expected an object.');
  }
  const packsOrdered = assertPositiveInt(input.packsOrdered, 'packsOrdered');
  const status: 'planned' | 'ordered' = input.status ?? 'ordered';
  if (status !== 'planned' && status !== 'ordered') {
    throw new RangeError('New orders must start with status "planned" or "ordered".');
  }
  if (typeof input.requirementId !== 'string' || !input.requirementId.trim()) {
    throw new Error('Invalid order input: requirementId is required.');
  }
  const reqId = input.requirementId.trim();

  let quote: ProcurementQuote | undefined;
  if (input.quoteId != null) {
    quote = validState.quotes.find((q) => q.id === input.quoteId);
    if (!quote) throw new Error(`Quote "${input.quoteId}" was not found in procurement state.`);
    if (quote.requirementId !== reqId) {
      throw new Error(`Quote "${input.quoteId}" does not belong to requirement "${reqId}".`);
    }
    if (input.unit !== undefined && !unitsCompatible(input.unit, quote.unit)) {
      throw new Error(
        `Order unit "${input.unit}" is incompatible with quote unit "${quote.unit}".`,
      );
    }
  }

  const packQty = assertPositiveFinite(input.packQty ?? quote?.packQty, 'packQty');
  const packPriceAtOrder =
    input.packPriceAtOrder !== undefined
      ? input.packPriceAtOrder === null
        ? null
        : assertNonNegativeFinite(input.packPriceAtOrder, 'packPriceAtOrder')
      : quote
        ? quotePackPrice(quote, packsOrdered)
        : null;

  const variantId = input.variantId !== undefined ? input.variantId : quote?.variantId;
  const orderId = input.id ?? allocateOrderId(reqId, validState.orders);
  const newOrder = validateProcurementOrder({
    id: orderId,
    requirementId: reqId,
    ...(variantId !== undefined ? { variantId } : {}),
    ...(input.quoteId !== undefined ? { quoteId: input.quoteId } : {}),
    supplierId: input.supplierId ?? quote?.supplierId ?? '',
    supplierName: input.supplierName ?? quote?.supplierName ?? '',
    sku: input.sku ?? quote?.sku ?? '',
    unit: input.unit ?? quote?.unit ?? '',
    packQty,
    packsOrdered,
    packsReceived: 0,
    packPriceAtOrder,
    currency: input.currency ?? quote?.currency ?? '',
    status,
    orderedOn: input.orderedOn ?? '',
    orderRef: input.orderRef ?? '',
    notes: input.notes ?? '',
  });

  return validateProcurementState({
    ...validState,
    orders: [...validState.orders, newOrder],
  });
}

/**
 * Record partial or full delivery against an existing open order.
 * Moves units from committed to received without altering on-hand stock or installed status.
 */
export function recordOrderReceipt(
  state: ProcurementState,
  orderId: string,
  packsReceivedNow: number,
  receivedOn?: string | null,
): ProcurementState {
  const validState = validateProcurementState(state);
  const delta = assertPositiveInt(packsReceivedNow, 'packsReceivedNow');
  const existing = validState.orders.find((o) => o.id === orderId);
  if (!existing) throw new Error(`Order "${orderId}" was not found.`);
  if (existing.status === 'cancelled') {
    throw new Error(`Order "${orderId}" is cancelled and cannot accept receipts.`);
  }
  if (existing.status === 'planned') {
    throw new Error(`Order "${orderId}" is still planned and has not been ordered.`);
  }
  if (existing.status === 'received') {
    throw new Error(`Order "${orderId}" has already been fully received.`);
  }
  const nextReceived = existing.packsReceived + delta;
  if (nextReceived > existing.packsOrdered) {
    throw new RangeError(
      `Cannot receive ${nextReceived} packs against order "${orderId}" (${existing.packsOrdered} ordered).`,
    );
  }
  const nextStatus: OrderStatus = nextReceived === existing.packsOrdered ? 'received' : 'partial';
  const updated = validateProcurementOrder({
    ...existing,
    packsReceived: nextReceived,
    status: nextStatus,
    ...(receivedOn !== undefined ? { receivedOn } : {}),
  });
  return validateProcurementState({
    ...validState,
    orders: validState.orders.map((o) => (o.id === orderId ? updated : o)),
  });
}

/**
 * Cancel an order, releasing unreceived committed packs while preserving any packs
 * that were already physically received before cancellation.
 */
export function cancelOrder(
  state: ProcurementState,
  orderId: string,
  note?: string,
): ProcurementState {
  const validState = validateProcurementState(state);
  const existing = validState.orders.find((o) => o.id === orderId);
  if (!existing) throw new Error(`Order "${orderId}" was not found.`);
  if (existing.packsReceived >= existing.packsOrdered) {
    throw new Error(`Order "${orderId}" has already been fully received and cannot be cancelled.`);
  }
  const nextNotes =
    note === undefined || note === ''
      ? existing.notes
      : existing.notes
        ? `${existing.notes} | ${note}`
        : note;
  const updated = validateProcurementOrder({
    ...existing,
    status: 'cancelled',
    notes: nextNotes,
  });
  return validateProcurementState({
    ...validState,
    orders: validState.orders.map((o) => (o.id === orderId ? updated : o)),
  });
}

function validateBudgetNumbers(budget: Budget): void {
  for (const item of budget.custom) {
    if (item.quantity !== null)
      assertNonNegativeFinite(item.quantity, `custom.${item.id}.quantity`);
    if (item.have !== undefined) assertNonNegativeFinite(item.have, `custom.${item.id}.have`);
  }
  for (const edit of budget.edits) {
    const c = edit.changes;
    if (c.quantity !== undefined && c.quantity !== null) {
      assertNonNegativeFinite(c.quantity, `edit.${edit.id}.quantity`);
    }
    if (c.owned !== undefined) assertNonNegativeFinite(c.owned, `edit.${edit.id}.owned`);
    if (c.pack !== undefined) assertPositiveFinite(c.pack, `edit.${edit.id}.pack`);
    if (c.price !== undefined && c.price !== null) {
      assertNonNegativeFinite(c.price, `edit.${edit.id}.price`);
    }
    if (c.waste !== undefined) assertNonNegativeFinite(c.waste, `edit.${edit.id}.waste`, 1000);
  }
}

function validateLineNumbers(line: CostLine): void {
  if (line.quantity !== null) assertNonNegativeFinite(line.quantity, `line.${line.id}.quantity`);
  assertNonNegativeFinite(line.owned, `line.${line.id}.owned`);
  assertPositiveFinite(line.pack, `line.${line.id}.pack`);
  if (line.price !== null) assertNonNegativeFinite(line.price, `line.${line.id}.price`);
  assertNonNegativeFinite(line.waste, `line.${line.id}.waste`, 1000);
  if (line.covered !== undefined) assertNonNegativeFinite(line.covered, `line.${line.id}.covered`);
}

function activeStationDesigns(project: ArtProject, scope: Scope): readonly Design[] {
  const cabinet = scope === 'controller' ? undefined : project.cabinet;
  if (scope === 'cabinet' || (cabinet?.players && !cabinet.mount && !cabinet.source)) return [];
  const src = cabinet?.mount?.source;
  if (src?.kind === 'arcade-builders-dock') {
    return src.slots.map((slot) => sourceOf(src, slot).source.design);
  }
  if (src) return [src.source.design];
  if (cabinet?.source) return [cabinet.source.design];
  return [project.design];
}

function buildVariantMap(project: ArtProject, scope: Scope): Map<string, string> {
  const map = new Map<string, string>();
  const cabinet = scope === 'controller' ? undefined : project.cabinet;

  // 1. Control parts from active station designs (standard dimensions only; never :size: splits).
  for (const design of activeStationDesigns(project, scope)) {
    for (const part of design.parts) {
      const ref = part.deckReference;
      const key = ref
        ? `${ref.profileId}:${ref.optionId}`
        : (part.catalogVariantId ?? part.hardwareProfileId);
      if (key) map.set(`control:${part.kind}:${key}`, key);
    }
  }

  // 2. Installed PCB placements on active enclosures and cabinet equipment.
  if (cabinet) {
    for (const board of cabinet.equipment?.boards ?? []) {
      map.set(`pcb:cabinet:${board.id}`, board.profile);
    }
    const src = cabinet.mount?.source;
    if (scope === 'combined' && src) {
      if (src.kind === 'arcade-builders-dock') {
        for (const slot of src.slots) {
          const enc = sourceOf(src, slot);
          for (const board of enc.measurements.installation?.boards ?? []) {
            map.set(`pcb:controller-${slot.id}:${board.id}`, board.profile);
          }
        }
      } else {
        for (const board of src.measurements.installation?.boards ?? []) {
          map.set(`pcb:controller:${board.id}`, board.profile);
        }
      }
    }
  }

  // 3. Wiring catalog encoders (explicit variant takes precedence over PCB profile when linked).
  for (const board of project.wiring?.boards ?? []) {
    const vid = board.meta?.variantId;
    if (!vid || vid === 'manual-encoder') continue;
    map.set(`wiring:board:${board.id}`, vid);
    if (board.mount) {
      const panel = board.mount.panel;
      const physical = panel.startsWith('dock:')
        ? panel.split(':')[3]
          ? `controller-${panel.split(':')[3]}`
          : undefined
        : /^(?:mount:|snapshot:|controller$)/.test(panel)
          ? 'controller'
          : /^(?:parts|players):/.test(panel)
            ? 'cabinet'
            : undefined;
      if (physical) map.set(`pcb:${physical}:${board.mount.placement}`, vid);
    }
  }

  return map;
}

function catalogRowVariant(requirementId: string): string | null {
  if (requirementId.startsWith('catalog:harness:')) {
    return requirementId.slice('catalog:harness:'.length) || null;
  }
  if (requirementId.startsWith('catalog:adapter:')) {
    return requirementId.slice('catalog:adapter:'.length) || null;
  }
  if (
    requirementId === 'catalog:usb:neutrik-nausb-w-ab' ||
    requirementId === 'catalog:usb:neutrik-scdp-cover'
  ) {
    return requirementId.slice('catalog:usb:'.length);
  }
  return null;
}

function legacyOrderItem(line: CostLine): unknown[] {
  return [
    line.id,
    line.base.split('|', 1)[0],
    line.name,
    line.quantity,
    line.needed,
    line.covered,
    line.print?.material,
    line.unitNeeded,
  ];
}

function legacyPurchaseRevision(
  line: CostLine,
  peers: readonly CostLine[],
  currency: string,
): string {
  return costFingerprint(
    JSON.stringify([
      legacyOrderItem(line),
      peers.map(legacyOrderItem),
      line.pack,
      line.packs,
      line.owned,
      line.vendor,
      currency,
    ]),
  );
}

function applyQuantityOverrides(
  budget: Budget,
  items: readonly CostItem[],
  overrides: ReadonlyMap<string, number>,
): {
  readonly budget: Budget;
  readonly items: readonly CostItem[];
  readonly applied: ReadonlySet<string>;
  readonly syntheticEditIds: ReadonlySet<string>;
} {
  if (overrides.size === 0) {
    return { budget, items, applied: new Set(), syntheticEditIds: new Set() };
  }
  const applied = new Set<string>();
  const syntheticEditIds = new Set<string>();

  const nextItems = items.map((item) => {
    const qty = overrides.get(item.id);
    if (qty === undefined) return item;
    applied.add(item.id);
    return { ...item, quantity: qty };
  });

  const nextCustom = budget.custom.map((item) => {
    const qty = overrides.get(item.id);
    if (qty === undefined) return item;
    applied.add(item.id);
    return { ...item, quantity: qty };
  });

  const nextEdits: CostEdit[] = budget.edits.map((edit) => {
    const qty = overrides.get(edit.id);
    if (qty === undefined) return edit;
    applied.add(edit.id);
    if (edit.id.startsWith('kit:') || 'quantity' in edit.changes) {
      return { ...edit, changes: { ...edit.changes, quantity: qty } };
    }
    return edit;
  });

  let nextKit = budget.kit;
  if (nextKit) {
    const nextParts = nextKit.parts.map((part) => {
      const id = `kit:${part.id}`;
      const qty = overrides.get(id);
      if (qty === undefined) return part;
      applied.add(id);
      return { ...part, quantity: qty, perPlayer: false };
    });
    nextKit = { ...nextKit, parts: nextParts };
    const bundleQty = overrides.get('kit:bundle');
    if (bundleQty !== undefined && !nextEdits.some((e) => e.id === 'kit:bundle')) {
      assertNonNegativeFinite(bundleQty, 'quantityOverrides["kit:bundle"]');
      if (!Number.isInteger(bundleQty)) {
        throw new RangeError('Invalid quantityOverrides["kit:bundle"]: expected a whole number.');
      }
      applied.add('kit:bundle');
      syntheticEditIds.add('kit:bundle');
      nextEdits.push({
        id: 'kit:bundle',
        base: '00000000|00000000',
        changes: { quantity: bundleQty },
      });
    }
  }

  return {
    budget: {
      ...budget,
      custom: nextCustom,
      edits: nextEdits,
      ...(nextKit ? { kit: nextKit } : {}),
    },
    items: nextItems,
    applied,
    syntheticEditIds,
  };
}

function removedGrossNeeded(line: CostLine): number | null {
  if (line.quantity === null || line.quantity === 0) return line.quantity;
  if (line.print?.mode === 'filament') {
    if (line.print.grams === null) return null;
    const grams = line.print.grams + (line.print.included ? 0 : line.print.supports);
    const total = grams * (line.print.basis === 'part' ? line.quantity : 1);
    return cleanQty(total * (1 + line.waste / 100));
  }
  return cleanQty(line.quantity * (1 + line.waste / 100));
}

function reconcileDiff(
  grossNeeded: number,
  effectiveSupply: number,
): { readonly remaining: number; readonly oversupply: number } {
  const diff = grossNeeded - effectiveSupply;
  const tol = ZERO_TOL * Math.max(1, grossNeeded, effectiveSupply);
  if (Math.abs(diff) <= tol) return { remaining: 0, oversupply: 0 };
  if (diff > 0) return { remaining: cleanQty(diff), oversupply: 0 };
  return { remaining: 0, oversupply: cleanQty(-diff) };
}

interface InternalLineRecord {
  readonly detail: DemandLineDetail;
  readonly effectiveSupply: number;
  readonly selectedSku: string;
}

/**
 * Derive position-level and grouped procurement demand for a project by reconciling
 * Budget rows, kit credits, on-hand stock, tracked orders, legacy Purchases records,
 * exclusions, and quantity overrides while keeping design value and outstanding spend separate.
 */
export function deriveProcurementDemand(
  project: ArtProject,
  state?: ProcurementState,
  options?: DeriveDemandOptions,
): ProcurementDemandReport {
  const validState =
    state !== undefined ? validateProcurementState(state) : emptyProcurementState();

  const rawAsOf: string | null =
    options?.asOfDate !== undefined ? options.asOfDate : (validState.asOfDate ?? null);
  if (rawAsOf !== null && (typeof rawAsOf !== 'string' || !isValidIsoDate(rawAsOf))) {
    throw new Error('Invalid asOfDate: expected YYYY-MM-DD calendar date.');
  }

  const overrides =
    options?.quantityOverrides !== undefined
      ? readPlainMap(options.quantityOverrides, 'quantityOverrides', (v, k) =>
          assertNonNegativeFinite(v, `quantityOverrides["${k}"]`),
        )
      : new Map<string, number>();

  const receivedFlagAll = options?.receivedAlreadyCountedInOnHand === true;
  const receivedFlagMap =
    typeof options?.receivedAlreadyCountedInOnHand === 'object'
      ? readPlainMap(
          options.receivedAlreadyCountedInOnHand,
          'receivedAlreadyCountedInOnHand',
          (v, k) => {
            if (typeof v !== 'boolean') {
              throw new Error(`Invalid receivedAlreadyCountedInOnHand["${k}"]: expected boolean.`);
            }
            return v;
          },
        )
      : new Map<string, boolean>();
  const isReceivedCountedInOnHand = (reqId: string): boolean =>
    receivedFlagAll || receivedFlagMap.get(reqId) === true;

  const rawBudget = project.budget ?? emptyBudget();
  validateBudgetNumbers(rawBudget);

  const scope: Scope = options?.scope ?? (project.cabinet ? rawBudget.scope : 'controller');
  if (!VALID_SCOPES.has(scope)) {
    throw new Error(`Invalid scope "${String(scope)}": expected controller, cabinet, or combined.`);
  }

  const bridgeLegacy = options?.bridgeLegacyPurchases !== false;
  const legacyPurchases = new Map<string, Purchase>();
  if (bridgeLegacy) {
    for (const p of project.records?.purchases ?? []) {
      if (typeof p.packs !== 'number' || !Number.isSafeInteger(p.packs) || p.packs < 0) {
        throw new RangeError(
          `Invalid legacy purchase "${p.id}": packs must be a non-negative integer.`,
        );
      }
      legacyPurchases.set(p.id, p);
    }
  }

  const revision = costRevision(project);
  const baseItems = costItems(project, scope);
  const overridden = applyQuantityOverrides(rawBudget, baseItems, overrides);
  const budgetEstimate = estimate(overridden.budget, overridden.items, revision);
  const variantMap = buildVariantMap(project, scope);

  const suppliersById = new Map<string, SupplierTerms>(
    validState.suppliers.map((s) => [s.supplierId, s] as const),
  );
  const quotesById = new Map<string, ProcurementQuote>(
    validState.quotes.map((q) => [q.id, q] as const),
  );
  const selectionsByReq = new Map<string, RequirementSelection>(
    validState.selections.map((s) => [s.requirementId, s] as const),
  );
  const ordersByReq = new Map<string, ProcurementOrder[]>();
  for (const order of validState.orders) {
    const list = ordersByReq.get(order.requirementId) ?? [];
    list.push(order);
    ordersByReq.set(order.requirementId, list);
  }

  // Group shared 3D-print filament peers under their primary line, matching build-parts.mts.
  const sharedPeers = new Map<string, CostLine[]>();
  for (const line of budgetEstimate.lines) {
    if (!line.sharedWith || line.print?.mode !== 'filament' || line.removed || line.orphan) {
      continue;
    }
    const list = sharedPeers.get(line.print.group) ?? [];
    list.push(line);
    sharedPeers.set(line.print.group, list);
  }

  const kitEntriesById = new Map<string, NonNullable<Budget['kit']>['parts'][number]>(
    (overridden.budget.kit?.parts ?? []).map((part) => [`kit:${part.id}`, part]),
  );
  const unknownKitByCoveredReq = new Map<string, string[]>();
  for (const part of overridden.budget.kit?.parts ?? []) {
    if (part.covers && part.status === 'unknown') {
      const list = unknownKitByCoveredReq.get(part.covers) ?? [];
      list.push(part.name);
      unknownKitByCoveredReq.set(part.covers, list);
    }
  }

  const reviewHolds: string[] = [];
  const designSpendEntries: CurrencyTotalEntry[] = [];
  const outstandingSpendEntries: CurrencyTotalEntry[] = [];
  const committedSpendEntries: CurrencyTotalEntry[] = [];
  const consumedOrderIds = new Set<string>();
  const consumedLegacyIds = new Set<string>();
  const internalRecords: InternalLineRecord[] = [];

  for (const line of budgetEstimate.lines) {
    if (line.orphan || line.sharedWith) continue;
    validateLineNumbers(line);

    const peers = line.print?.mode === 'filament' ? (sharedPeers.get(line.print.group) ?? []) : [];
    const selection = selectionsByReq.get(line.id);
    const excluded = line.removed || selection?.excluded === true;
    const unit = normalizeUnit(line.unitNeeded) || line.unitNeeded.trim();
    const position = peers.length
      ? `Shared spool · ${[line, ...peers].map((p) => p.name).join(', ')}`
      : (line.positions ?? line.source);

    const isCustomSizeSplit = line.id.includes(':size:');
    const designVariant = isCustomSizeSplit
      ? null
      : (variantMap.get(line.id) ?? catalogRowVariant(line.id));
    const acceptedQuoteCandidate = selection?.acceptedQuoteId
      ? quotesById.get(selection.acceptedQuoteId)
      : undefined;
    const variantId =
      designVariant ??
      (isCustomSizeSplit
        ? null
        : (selection?.acceptedVariantId ??
          (acceptedQuoteCandidate?.requirementId === line.id &&
          acceptedQuoteCandidate.matchStatus === 'exact-match'
            ? (acceptedQuoteCandidate.variantId ?? null)
            : null)));

    const unknownReasons: string[] = [];
    const kitEntry = kitEntriesById.get(line.id);
    const hasUnknownKitContents =
      line.kit === 'unknown' || (line.kit === 'included' && kitEntry?.included === null);

    let grossNeeded: number | null;
    if (line.removed) {
      grossNeeded = removedGrossNeeded(line);
    } else if (hasUnknownKitContents) {
      grossNeeded = null;
      unknownReasons.push('Kit contents or supply status are unknown; confirm before ordering.');
      reviewHolds.push(
        `Kit item "${line.name}" (${line.id}) has unknown contents or supply status; review before ordering.`,
      );
    } else if (line.overflow || peers.some((p) => p.overflow)) {
      grossNeeded = null;
      unknownReasons.push('Quantity or amount exceeded safe calculation bounds.');
      reviewHolds.push(`Requirement "${line.name}" (${line.id}) overflowed Budget bounds.`);
    } else if (line.id === 'shop:excluded') {
      grossNeeded = null;
      unknownReasons.push('Workshop sheet layout has excluded pieces; resolve in Workshop.');
      reviewHolds.push('Resolve excluded pieces in Workshop before ordering sheet stock.');
    } else {
      grossNeeded = peers.reduce<number | null>(
        (sum, peer) => (sum === null || peer.needed === null ? null : cleanQty(sum + peer.needed)),
        line.needed,
      );
      if (grossNeeded === null) {
        unknownReasons.push('Required quantity is incomplete or unmeasured.');
      }
    }

    if (!excluded && line.coverageIssue) {
      reviewHolds.push(
        `Kit coverage issue on "${line.name}" (${line.id}); verify bundle count, allowance, and design match.`,
      );
    }
    const unknownCoveringKitParts = unknownKitByCoveredReq.get(line.id);
    if (!excluded && unknownCoveringKitParts?.length) {
      reviewHolds.push(
        `Matched kit part (${unknownCoveringKitParts.join(', ')}) has unknown supply status; no kit credit applied to "${line.name}".`,
      );
    }
    const lineIsStale =
      !overridden.syntheticEditIds.has(line.id) && (line.stale || peers.some((p) => p.stale));
    if (!excluded && lineIsStale) {
      reviewHolds.push(
        `Saved Budget quote for "${line.name}" (${line.id}) is stale after design changes; review before ordering.`,
      );
    }

    // Resolve active quote & pack size.
    let selectedQuoteId: string | null = null;
    let selectedPackQty = line.pack;
    let selectedQuote: ProcurementQuote | null = null;
    let selectedAssessment: QuoteAssessment | null = null;
    let unitMismatchWithQuote = false;

    if (selection?.acceptedQuoteId) {
      const candidate = quotesById.get(selection.acceptedQuoteId);
      if (candidate?.requirementId !== line.id) {
        unknownReasons.push('Selected quote is missing or targets another requirement.');
        reviewHolds.push(
          `Selected quote "${selection.acceptedQuoteId}" for "${line.name}" (${line.id}) is unavailable.`,
        );
      } else {
        selectedQuote = candidate;
        selectedQuoteId = candidate.id;
        selectedAssessment = assessQuoteForRequirement(
          candidate,
          { requirementId: line.id, unit, variantId },
          { asOfDate: rawAsOf, supplierTerms: suppliersById.get(candidate.supplierId) },
        );
        if (!unitsCompatible(candidate.unit, unit)) {
          unitMismatchWithQuote = true;
          unknownReasons.push(
            `Selected quote unit "${candidate.unit}" is incompatible with required unit "${unit}".`,
          );
          reviewHolds.push(
            `Selected quote "${candidate.id}" for "${line.name}" uses unit "${candidate.unit}" instead of "${unit}".`,
          );
        } else {
          selectedPackQty = candidate.packQty;
        }
        if (!excluded) {
          if (selectedAssessment.isExpired) {
            reviewHolds.push(`Selected quote "${candidate.id}" for "${line.name}" is expired.`);
          }
          if (selectedAssessment.reasons.includes('retired')) {
            reviewHolds.push(`Selected quote "${candidate.id}" for "${line.name}" is retired.`);
          }
          if (selectedAssessment.reasons.includes('unavailable')) {
            reviewHolds.push(
              `Selected quote "${candidate.id}" for "${line.name}" is out of stock or unavailable.`,
            );
          }
          if (selectedAssessment.reasons.includes('unverified-substitute')) {
            reviewHolds.push(
              `Selected quote "${candidate.id}" for "${line.name}" is an unverified substitute.`,
            );
          }
          if (selectedAssessment.reasons.includes('incompatible-fit')) {
            reviewHolds.push(
              `Selected quote "${candidate.id}" for "${line.name}" does not match the required variant.`,
            );
          }
        }
      }
    }

    if (!excluded && selection) {
      if (selection.acceptedUnit != null && !unitsCompatible(selection.acceptedUnit, unit)) {
        reviewHolds.push(
          `Requirement "${line.name}" (${line.id}) unit changed from "${selection.acceptedUnit}" to "${unit}" since quote selection.`,
        );
      }
      if (
        selection.acceptedVariantId != null &&
        variantId !== null &&
        selection.acceptedVariantId !== variantId
      ) {
        reviewHolds.push(
          `Requirement "${line.name}" (${line.id}) variant changed from "${selection.acceptedVariantId}" to "${variantId}" since quote selection.`,
        );
      }
      if (
        selection.acceptedQty != null &&
        grossNeeded !== null &&
        Math.abs(selection.acceptedQty - grossNeeded) > PACK_EPS
      ) {
        reviewHolds.push(
          `Requirement "${line.name}" (${line.id}) quantity changed from ${selection.acceptedQty} to ${grossNeeded} since quote selection.`,
        );
      }
    }

    // Reconcile historical & open orders (always honoring each order's own frozen packQty).
    let committedUnits = 0;
    let receivedUnits = 0;
    const orderIds: string[] = [];
    const lineCommittedEntries: CurrencyTotalEntry[] = [];
    const reqOrders = ordersByReq.get(line.id) ?? [];

    for (const order of reqOrders) {
      consumedOrderIds.add(order.id);
      orderIds.push(order.id);
      const unitMatches = unitsCompatible(order.unit, unit);
      if (!unitMatches) {
        unknownReasons.push(
          `Order "${order.id}" unit "${order.unit}" does not match "${unit}"; no units credited.`,
        );
        reviewHolds.push(
          `Order "${order.id}" for "${line.name}" (${line.id}) has incompatible unit "${order.unit}" vs "${unit}".`,
        );
      }

      if (order.status === 'ordered' || order.status === 'partial') {
        if (unitMatches) {
          receivedUnits = cleanQty(receivedUnits + order.packsReceived * order.packQty);
          committedUnits = cleanQty(
            committedUnits + (order.packsOrdered - order.packsReceived) * order.packQty,
          );
        }
        lineCommittedEntries.push({
          currency: order.currency,
          amount:
            order.packPriceAtOrder !== null
              ? roundCurrency(order.packsOrdered * order.packPriceAtOrder)
              : null,
        });
      } else if (order.status === 'received') {
        if (unitMatches) {
          receivedUnits = cleanQty(receivedUnits + order.packsReceived * order.packQty);
        }
        if (order.packsReceived < order.packsOrdered) {
          reviewHolds.push(
            `Order "${order.id}" for "${line.name}" is marked received with ${order.packsReceived} of ${order.packsOrdered} packs.`,
          );
        }
        if (order.packsReceived > 0) {
          lineCommittedEntries.push({
            currency: order.currency,
            amount:
              order.packPriceAtOrder !== null
                ? roundCurrency(order.packsReceived * order.packPriceAtOrder)
                : null,
          });
        }
      } else if (order.status === 'cancelled' && order.packsReceived > 0) {
        if (unitMatches) {
          receivedUnits = cleanQty(receivedUnits + order.packsReceived * order.packQty);
        }
        lineCommittedEntries.push({
          currency: order.currency,
          amount:
            order.packPriceAtOrder !== null
              ? roundCurrency(order.packsReceived * order.packPriceAtOrder)
              : null,
        });
      }
    }

    // Bridge legacy BuildRecords.purchases ONLY when no ProcurementState.orders exist for this line.
    if (bridgeLegacy && reqOrders.length === 0 && !excluded) {
      const legacy = legacyPurchases.get(line.id);
      if (legacy) {
        consumedLegacyIds.add(legacy.id);
        const expectedRev = legacyPurchaseRevision(line, peers, overridden.budget.currency);
        if (lineIsStale || legacy.revision !== expectedRev) {
          reviewHolds.push(
            `Legacy purchase record for "${line.name}" (${line.id}) is stale; confirm in Purchases before crediting packs.`,
          );
        } else if (
          (legacy.status === 'ordered' || legacy.status === 'received') &&
          legacy.packs > 0
        ) {
          const legacyUnits = cleanQty(legacy.packs * line.pack);
          if (legacy.status === 'ordered') {
            committedUnits = cleanQty(committedUnits + legacyUnits);
          } else {
            receivedUnits = cleanQty(receivedUnits + legacyUnits);
          }
          orderIds.push(`legacy:${legacy.id}`);
          lineCommittedEntries.push({
            currency: overridden.budget.currency,
            amount: line.price !== null ? roundCurrency(legacy.packs * line.price) : null,
          });
        }
      }
    }

    if (excluded && (committedUnits > 0 || receivedUnits > 0)) {
      reviewHolds.push(
        `Excluded requirement "${line.name}" (${line.id}) has tracked order supply (${receivedUnits} received, ${committedUnits} committed).`,
      );
    }

    committedSpendEntries.push(...lineCommittedEntries);
    const lineCommittedSummary = summarizeCurrencyTotals(lineCommittedEntries);
    const committedOrderSpend =
      lineCommittedEntries.length === 0 ? 0 : lineCommittedSummary.singleCurrencyTotal;
    const committedOrderCurrency =
      lineCommittedEntries.length === 0 ? '' : (lineCommittedSummary.singleCurrency ?? '');

    // Reconcile stock, kit supply, received units, and committed units without double-counting.
    const onHand = cleanQty(line.owned);
    const kitSupplied = cleanQty(line.covered ?? 0);
    let effectiveSupply: number;
    if (isReceivedCountedInOnHand(line.id)) {
      if (receivedUnits > onHand + PACK_EPS) {
        reviewHolds.push(
          `Requirement "${line.name}" (${line.id}) marks received units as already in on-hand stock, but received (${receivedUnits}) exceeds on-hand (${onHand}).`,
        );
      }
      effectiveSupply = cleanQty(Math.max(onHand, receivedUnits) + kitSupplied + committedUnits);
    } else {
      effectiveSupply = cleanQty(onHand + kitSupplied + receivedUnits + committedUnits);
    }

    let remainingToBuyUnits: number | null;
    let oversupplyUnits: number;
    let packsToBuy: number | null;
    let unitsToBuy: number | null;
    let surplusUnits: number | null;

    if (excluded) {
      remainingToBuyUnits = 0;
      oversupplyUnits = 0;
      packsToBuy = 0;
      unitsToBuy = 0;
      surplusUnits = 0;
    } else if (grossNeeded === null) {
      remainingToBuyUnits = null;
      oversupplyUnits = 0;
      packsToBuy = null;
      unitsToBuy = null;
      surplusUnits = null;
    } else {
      const reconciled = reconcileDiff(grossNeeded, effectiveSupply);
      remainingToBuyUnits = reconciled.remaining;
      oversupplyUnits = reconciled.oversupply;
      if (unitMismatchWithQuote) {
        packsToBuy = null;
        unitsToBuy = null;
        surplusUnits = null;
      } else {
        const packCalc = computePackRequirement(remainingToBuyUnits, selectedPackQty);
        packsToBuy = packCalc.packsToBuy;
        unitsToBuy = packCalc.unitsToBuy;
        surplusUnits = packCalc.surplusUnits;
      }
    }

    // Separate design build value from remaining outstanding spend.
    const priceCurrency = unitMismatchWithQuote
      ? ''
      : selectedQuote !== null
        ? selectedQuote.currency
        : overridden.budget.currency;
    const packPriceFor = (packs: number): number | null => {
      if (unitMismatchWithQuote || packs <= 0) return null;
      if (selectedQuote !== null) return selectedAssessment?.effectivePackPrice(packs) ?? null;
      return line.price;
    };

    let designValue: number | null;
    let designCurrency: string;
    if (excluded) {
      designValue = null;
      designCurrency = '';
    } else if (grossNeeded === null || unitMismatchWithQuote) {
      designValue = null;
      designCurrency = priceCurrency;
      designSpendEntries.push({ currency: designCurrency, amount: null });
    } else {
      const designQty = cleanQty(Math.max(0, grossNeeded - kitSupplied));
      if (designQty === 0) {
        designValue = 0;
        designCurrency = priceCurrency || overridden.budget.currency;
        if (designCurrency !== '') {
          designSpendEntries.push({ currency: designCurrency, amount: 0 });
        }
      } else {
        const designPacks = Math.max(
          1,
          computePackRequirement(designQty, selectedPackQty).packsToBuy ?? 1,
        );
        const unitPackPrice = packPriceFor(designPacks);
        if (unitPackPrice !== null && priceCurrency !== '') {
          designValue = roundCurrency((designQty / selectedPackQty) * unitPackPrice);
          designCurrency = priceCurrency;
          designSpendEntries.push({ currency: designCurrency, amount: designValue });
        } else {
          designValue = null;
          designCurrency = priceCurrency;
          designSpendEntries.push({ currency: designCurrency, amount: null });
        }
      }
    }

    let outstandingSpend: number | null;
    let outstandingCurrency: string;
    if (excluded) {
      outstandingSpend = 0;
      outstandingCurrency = '';
    } else if (packsToBuy === null) {
      outstandingSpend = null;
      outstandingCurrency = priceCurrency;
      outstandingSpendEntries.push({ currency: outstandingCurrency, amount: null });
    } else if (packsToBuy === 0) {
      outstandingSpend = 0;
      outstandingCurrency = priceCurrency;
      if (outstandingCurrency !== '') {
        outstandingSpendEntries.push({ currency: outstandingCurrency, amount: 0 });
      }
    } else {
      const buyPackPrice = packPriceFor(packsToBuy);
      if (buyPackPrice !== null && priceCurrency !== '') {
        outstandingSpend = roundCurrency(packsToBuy * buyPackPrice);
        outstandingCurrency = priceCurrency;
        outstandingSpendEntries.push({ currency: outstandingCurrency, amount: outstandingSpend });
      } else {
        outstandingSpend = null;
        outstandingCurrency = priceCurrency;
        if (buyPackPrice === null) {
          unknownReasons.push('No pack price recorded for remaining packs.');
        }
        if (priceCurrency === '') {
          unknownReasons.push('Currency missing for remaining packs.');
        }
        outstandingSpendEntries.push({ currency: outstandingCurrency, amount: null });
      }
    }

    const detail: DemandLineDetail = {
      requirementId: line.id,
      label: line.name,
      category: line.category,
      position,
      variantId,
      unit,
      grossNeeded,
      onHand,
      kitSupplied,
      committedUnits,
      receivedUnits,
      remainingToBuyUnits,
      oversupplyUnits,
      excluded,
      acceptedQuoteId: selection?.acceptedQuoteId ?? null,
      locked: selection?.locked ?? false,
      unknownReasons: uniqueStrings(unknownReasons),
      designValue,
      designCurrency,
      selectedQuoteId,
      selectedPackQty,
      packsToBuy,
      unitsToBuy,
      surplusUnits,
      outstandingSpend,
      outstandingCurrency,
      committedOrderSpend,
      committedOrderCurrency,
      orderIds,
      installedStatus: 'separate-not-tracked-by-orders',
    };

    internalRecords.push({
      detail,
      effectiveSupply,
      selectedSku: selectedQuote?.sku ?? '',
    });
  }

  // Flag orders, legacy purchases, and overrides that did not match any active requirement.
  for (const order of validState.orders) {
    if (consumedOrderIds.has(order.id)) continue;
    reviewHolds.push(
      `Order "${order.id}" for "${order.requirementId}" is outside scope "${scope}" or inactive configuration; not credited to active rows.`,
    );
  }
  if (bridgeLegacy) {
    for (const purchase of legacyPurchases.values()) {
      if (consumedLegacyIds.has(purchase.id) || ordersByReq.has(purchase.id)) continue;
      reviewHolds.push(
        `Legacy purchase record "${purchase.id}" is outside scope "${scope}" or excluded; no credit applied.`,
      );
    }
  }
  for (const key of overrides.keys()) {
    if (!overridden.applied.has(key)) {
      reviewHolds.push(
        `Quantity override for "${key}" did not match an active requirement in scope "${scope}".`,
      );
    }
  }

  // Build grouped totals by exact variantId (+ selected SKU when present) + normalized unit,
  // or by requirementId when no variantId is present, keeping custom-size splits and
  // incompatible units strictly separate.
  const groupBuckets = new Map<string, InternalLineRecord[]>();
  for (const rec of internalRecords) {
    if (rec.detail.excluded) continue;
    const { requirementId, variantId, unit } = rec.detail;
    const normUnit = normalizeUnit(unit) || unit;
    const groupKey =
      variantId !== null
        ? rec.selectedSku
          ? `variant:${variantId}|sku:${rec.selectedSku}|${normUnit}`
          : `variant:${variantId}|${normUnit}`
        : `req:${requirementId}|${normUnit}`;
    const bucket = groupBuckets.get(groupKey) ?? [];
    bucket.push(rec);
    groupBuckets.set(groupKey, bucket);
  }

  const grouped: GroupedDemandSummary[] = [];
  for (const [groupKey, members] of groupBuckets) {
    const first = members[0];
    if (!first) continue;
    let grossNeeded: number | null = 0;
    let onHand = 0;
    let kitSupplied = 0;
    let committedUnits = 0;
    let receivedUnits = 0;
    let totalEffectiveSupply = 0;
    const requirementIds: string[] = [];
    const positions: string[] = [];
    const unknownReasons: string[] = [];
    const packSizes = new Set<number>();

    for (const { detail, effectiveSupply } of members) {
      requirementIds.push(detail.requirementId);
      if (detail.position) positions.push(detail.position);
      unknownReasons.push(...detail.unknownReasons);
      packSizes.add(detail.selectedPackQty);
      onHand = cleanQty(onHand + detail.onHand);
      kitSupplied = cleanQty(kitSupplied + detail.kitSupplied);
      committedUnits = cleanQty(committedUnits + detail.committedUnits);
      receivedUnits = cleanQty(receivedUnits + detail.receivedUnits);
      totalEffectiveSupply = cleanQty(totalEffectiveSupply + effectiveSupply);
      grossNeeded =
        grossNeeded === null || detail.grossNeeded === null
          ? null
          : cleanQty(grossNeeded + detail.grossNeeded);
    }

    const commonPackQty = packSizes.size === 1 ? first.detail.selectedPackQty : null;
    const anyPackUnknown = members.some((m) => m.detail.packsToBuy === null);

    let remainingToBuyUnits: number | null;
    let oversupplyUnits: number;
    let packsToBuy: number | null;
    let unitsToBuy: number | null;
    let surplusUnits: number | null;

    if (grossNeeded === null) {
      remainingToBuyUnits = null;
      oversupplyUnits = 0;
      packsToBuy = null;
      unitsToBuy = null;
      surplusUnits = null;
    } else {
      const reconciled = reconcileDiff(grossNeeded, totalEffectiveSupply);
      remainingToBuyUnits = reconciled.remaining;
      oversupplyUnits = reconciled.oversupply;
      if (anyPackUnknown) {
        packsToBuy = null;
        unitsToBuy = null;
        surplusUnits = null;
      } else if (remainingToBuyUnits === 0) {
        packsToBuy = 0;
        unitsToBuy = 0;
        surplusUnits = 0;
      } else if (commonPackQty !== null) {
        const packCalc = computePackRequirement(remainingToBuyUnits, commonPackQty);
        packsToBuy = packCalc.packsToBuy;
        unitsToBuy = packCalc.unitsToBuy;
        surplusUnits = packCalc.surplusUnits;
      } else {
        // Mixed pack sizes cannot be pooled into one whole-pack count without
        // contradicting pooled remainingToBuyUnits with un-netted line sums.
        packsToBuy = null;
        unitsToBuy = null;
        surplusUnits = null;
        unknownReasons.push(
          'Grouped lines use mixed pack sizes; select a common pack size to pool pack rounding.',
        );
      }
    }

    grouped.push({
      groupKey,
      label: first.detail.label,
      category: first.detail.category,
      variantId: first.detail.variantId,
      sku: first.selectedSku,
      unit: first.detail.unit,
      requirementIds,
      positions: uniqueStrings(positions),
      grossNeeded,
      onHand,
      kitSupplied,
      committedUnits,
      receivedUnits,
      remainingToBuyUnits,
      oversupplyUnits,
      selectedPackQty: commonPackQty,
      packsToBuy,
      unitsToBuy,
      surplusUnits,
      unknownReasons: uniqueStrings(unknownReasons),
    });
  }

  return {
    lines: internalRecords.map((r) => r.detail),
    grouped,
    designTotals: summarizeCurrencyTotals(designSpendEntries),
    outstandingTotals: summarizeCurrencyTotals(outstandingSpendEntries),
    committedTotals: summarizeCurrencyTotals(committedSpendEntries),
    reviewHolds: uniqueStrings(reviewHolds),
    revision,
    scope,
  };
}
