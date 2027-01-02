// Catalog-free, offline consolidated vs split shopping basket comparison engine (#791).
// Evaluates exact pack rounding, per-item minimums, quantity price breaks, stock caps,
// per-supplier shipping/free-shipping thresholds/minimums/discounts/tax, and contingency
// without auto-converting currencies, fabricating zero charges, or double-counting Budget costs.
import {
  assessQuoteForRequirement,
  PROCUREMENT_OBJECTIVES,
  roundCurrency,
  summarizeCurrencyTotals,
  validateProcurementState,
  type ProcurementDemandLine,
  type ProcurementObjective,
  type ProcurementQuote,
  type ProcurementState,
  type QuoteAssessment,
  type QuoteStatusReason,
  type RequirementSelection,
  type SupplierTerms,
} from './procurement-model.mjs';

export type BasketStrategy = 'consolidated' | 'split';
export type BasketCompleteness = 'complete' | 'partial' | 'blocked';
export type BasketExclusionReason = QuoteStatusReason | 'insufficient-stock';

export interface BasketCompareOptions {
  readonly objective?: ProcurementObjective | undefined;
  readonly asOfDate?: string | null | undefined;
  readonly maxSearchStates?: number | undefined;
  readonly fixedChoices?: Readonly<Record<string, string>> | undefined;
  readonly budgetAlreadyIncludesContingency?: boolean | undefined;
  readonly budgetAlreadyIncludesTax?: boolean | undefined;
}

export interface ExcludedOfferRecord {
  readonly quoteId: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly requirementId: string;
  readonly reasons: readonly BasketExclusionReason[];
  readonly messages: readonly string[];
}

export interface UnresolvedDemandRecord {
  readonly requirementId: string;
  readonly label: string;
  readonly unit: string;
  readonly kind:
    'unknown-quantity' | 'no-eligible-quote' | 'fixed-choice-ineligible' | 'unknown-fixed-choice';
  readonly reasons: readonly string[];
}

export interface BasketLineAssignment {
  readonly requirementId: string;
  readonly label: string;
  readonly unit: string;
  readonly quoteId: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly sku: string;
  readonly currency: string;
  readonly neededUnits: number;
  readonly packQty: number;
  readonly neededPacks: number;
  readonly orderedPacks: number;
  readonly orderedUnits: number;
  readonly surplusUnits: number;
  readonly effectivePackPrice: number;
  readonly lineSubtotal: number;
  readonly minOrderApplied: boolean;
  readonly priceBreakApplied: boolean;
  readonly pinned: boolean;
  readonly availabilityNotes: readonly string[];
}

export interface SupplierOrderBreakdown {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly currency: string | null;
  readonly hasMixedCurrencies: boolean;
  readonly termsMissing: boolean;
  readonly termsCurrencyMismatch: boolean;
  readonly lines: readonly BasketLineAssignment[];
  readonly merchandiseSubtotal: number | null;
  readonly discountApplied: number | null;
  readonly discountedMerchandise: number | null;
  readonly shippingKnown: boolean;
  readonly shipping: number | null;
  readonly freeShippingApplied: boolean;
  readonly amountToFreeShipping: number | null;
  readonly minOrderSubtotal: number | null;
  readonly belowMinimumOrder: boolean;
  readonly minimumOrderShortfall: number;
  readonly taxKnown: boolean;
  readonly tax: number | null;
  readonly orderTotal: number | null;
  readonly hasUnknownCharges: boolean;
  readonly notes: readonly string[];
}

export interface ProcurementBasket {
  readonly basketKey: string;
  readonly strategy: BasketStrategy;
  readonly completeness: BasketCompleteness;
  readonly supplierCount: number;
  readonly supplierIds: readonly string[];
  readonly supplierOrders: readonly SupplierOrderBreakdown[];
  readonly assignments: readonly BasketLineAssignment[];
  readonly assignedLineCount: number;
  readonly totalActiveLineCount: number;
  readonly unassignedLineIds: readonly string[];
  readonly totalPacks: number;
  readonly totalSurplusUnits: number;
  readonly currency: string | null;
  readonly currencies: readonly string[];
  readonly hasMixedCurrencies: boolean;
  readonly hasUnknownCharges: boolean;
  readonly belowMinimumOrder: boolean;
  readonly merchandiseSubtotal: number | null;
  readonly discountTotal: number | null;
  readonly shippingTotal: number | null;
  readonly taxTotal: number | null;
  readonly contingency: number | null;
  readonly deliveredTotal: number | null;
  readonly knownTotalsByCurrency: Readonly<Record<string, number>>;
  readonly incompletenessReasons: readonly string[];
}

export interface BasketSearchMetadata {
  readonly exact: boolean;
  readonly truncated: boolean;
  readonly statesEvaluated: number;
  readonly stateLimit: number;
  readonly supplierCountConsidered: number;
  readonly disclosure: string;
}

export interface BasketComparisonReport {
  readonly objective: ProcurementObjective;
  readonly asOfDate: string | null;
  readonly activeLineCount: number;
  readonly alreadyCoveredLineIds: readonly string[];
  readonly excludedLineIds: readonly string[];
  readonly unresolvedDemand: readonly UnresolvedDemandRecord[];
  readonly excludedOffers: readonly ExcludedOfferRecord[];
  readonly doubleCountGuards: readonly string[];
  readonly completeBaskets: readonly ProcurementBasket[];
  readonly partialBaskets: readonly ProcurementBasket[];
  readonly bestConsolidated: ProcurementBasket | null;
  readonly bestSplit: ProcurementBasket | null;
  readonly recommended: ProcurementBasket | null;
  readonly isTie: boolean;
  readonly tiedAlternatives: readonly ProcurementBasket[];
  readonly recommendationReason: string;
  readonly searchMetadata: BasketSearchMetadata;
}

const DEFAULT_MAX_SEARCH_STATES = 2000;
const EXACT_THRESHOLD_COMBO_CAP = 64;
const EXACT_TIE_COMBO_CAP = 16;
const MAX_FIXED_CHOICES = 2048;
const MAX_ID_LEN = 256;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_TEXT_CHARS =
  /[\p{Cc}\u2028\u2029\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069<>]/u;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const OPTION_KEYS = new Set([
  'objective',
  'asOfDate',
  'maxSearchStates',
  'fixedChoices',
  'budgetAlreadyIncludesContingency',
  'budgetAlreadyIncludesTax',
]);

interface PricedCandidate {
  readonly assignment: BasketLineAssignment;
  readonly termsKnown: boolean;
  readonly marginalCost: number;
}

interface AssignableLineContext {
  readonly line: ProcurementDemandLine;
  readonly candidates: readonly PricedCandidate[];
}

interface EvaluationContext {
  readonly activeLineIds: readonly string[];
  readonly unknownDemandCount: number;
  readonly unknownFixedChoiceIds: readonly string[];
  readonly suppliersById: ReadonlyMap<string, SupplierTerms>;
  readonly contingencyPercent: number;
  readonly budgetIncludesContingency: boolean;
  readonly budgetIncludesTax: boolean;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function roundQuantity(n: number): number {
  const rounded = Number(n.toPrecision(12));
  return rounded === 0 ? 0 : rounded;
}

function computeNeededPacks(neededUnits: number, packQty: number): number {
  const raw = neededUnits / packQty;
  const nearInt = Math.round(raw);
  if (nearInt >= 1 && Math.abs(raw - nearInt) <= 1e-12 * nearInt) return nearInt;
  return Math.max(1, Math.ceil(raw));
}

function formatMoney(amount: number, currency: string): string {
  const formatted = amount.toFixed(2);
  return currency === 'USD' ? `$${formatted}` : `${currency} ${formatted}`;
}

function assertNonNegativeFinite(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`Invalid ${label}: expected a finite non-negative number.`);
  }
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

function readPlainEntries(raw: unknown, label: string): readonly (readonly [string, unknown])[] {
  if (raw === undefined) return [];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RangeError(`Invalid ${label}: expected a plain object.`);
  }
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) {
    throw new RangeError(`Invalid ${label}: unsupported object prototype.`);
  }
  if (Object.getOwnPropertySymbols(raw).length > 0) {
    throw new RangeError(`Invalid ${label}: symbol keys are not allowed.`);
  }
  const entries: (readonly [string, unknown])[] = [];
  for (const key of Object.getOwnPropertyNames(raw)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      throw new RangeError(`Invalid ${label}: forbidden key "${key}".`);
    }
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      throw new RangeError(`Invalid ${label}["${key}"]: must be a plain value.`);
    }
    entries.push([key, desc.value]);
  }
  return entries;
}

function readOptions(raw: unknown): ReadonlyMap<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [key, value] of readPlainEntries(raw, 'options')) {
    if (!OPTION_KEYS.has(key)) {
      throw new RangeError(`Invalid options: unsupported property "${key}".`);
    }
    out.set(key, value);
  }
  return out;
}

function resolveObjective(
  raw: unknown,
  fallback: ProcurementObjective | undefined,
): ProcurementObjective {
  if (raw === undefined) return fallback ?? 'lowest-cost';
  const match = PROCUREMENT_OBJECTIVES.find((item) => item === raw);
  if (match === undefined) {
    throw new RangeError(
      `Invalid objective: expected one of ${PROCUREMENT_OBJECTIVES.join(', ')}.`,
    );
  }
  return match;
}

function resolveAsOfDate(raw: unknown, fallback: string | null | undefined): string | null {
  if (raw === undefined) return fallback ?? null;
  if (raw === null) return null;
  if (typeof raw !== 'string' || !isValidIsoDate(raw)) {
    throw new RangeError('Invalid asOfDate: expected null or a valid YYYY-MM-DD calendar date.');
  }
  return raw;
}

function resolveBooleanOption(raw: unknown, label: string): boolean {
  if (raw === undefined) return false;
  if (typeof raw !== 'boolean') {
    throw new RangeError(`Invalid ${label}: expected a boolean.`);
  }
  return raw;
}

function parseFixedChoices(raw: unknown): ReadonlyMap<string, string> {
  const entries = readPlainEntries(raw, 'fixedChoices');
  if (entries.length > MAX_FIXED_CHOICES) {
    throw new RangeError(`Invalid fixedChoices: at most ${MAX_FIXED_CHOICES} entries allowed.`);
  }
  const out = new Map<string, string>();
  for (const [key, value] of entries) {
    if (
      key.length === 0 ||
      key.length > MAX_ID_LEN ||
      FORBIDDEN_TEXT_CHARS.test(key) ||
      key.trim().length === 0
    ) {
      throw new RangeError('Invalid fixedChoices: requirementId key is empty or unsafe.');
    }
    if (
      typeof value !== 'string' ||
      value.length > MAX_ID_LEN ||
      FORBIDDEN_TEXT_CHARS.test(value) ||
      value.trim().length === 0
    ) {
      throw new RangeError(
        `Invalid fixedChoices["${key}"]: expected a non-empty safe quote ID string.`,
      );
    }
    out.set(key, value.trim());
  }
  return out;
}

function assertArray(raw: unknown, label: string): void {
  if (!Array.isArray(raw)) {
    throw new RangeError(`Invalid ${label}: expected a dense array.`);
  }
}

function validateDemandLines(lines: readonly ProcurementDemandLine[]): void {
  assertArray(lines, 'demand lines');
  const seen = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    if (!Object.hasOwn(lines, i)) {
      throw new RangeError(`Invalid demand lines[${i}]: sparse array holes are not allowed.`);
    }
    const desc = Object.getOwnPropertyDescriptor(lines, i);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      throw new RangeError(`Invalid demand lines[${i}]: entry must be a plain value.`);
    }
    const rawLine: unknown = desc.value;
    if (!rawLine || typeof rawLine !== 'object' || Array.isArray(rawLine)) {
      throw new RangeError(`Invalid demand lines[${i}]: expected a demand line object.`);
    }
    const line = lines[i];
    if (!line) {
      throw new RangeError(`Invalid demand lines[${i}]: expected a demand line object.`);
    }
    if (typeof line.requirementId !== 'string' || line.requirementId.trim().length === 0) {
      throw new RangeError(`Invalid demand line[${i}].requirementId: must not be empty.`);
    }
    if (seen.has(line.requirementId)) {
      throw new RangeError(`Duplicate demand line requirementId "${line.requirementId}".`);
    }
    seen.add(line.requirementId);
    if (line.grossNeeded !== null) {
      assertNonNegativeFinite(line.grossNeeded, `lines[${i}].grossNeeded`);
    }
    assertNonNegativeFinite(line.onHand, `lines[${i}].onHand`);
    assertNonNegativeFinite(line.kitSupplied, `lines[${i}].kitSupplied`);
    assertNonNegativeFinite(line.committedUnits, `lines[${i}].committedUnits`);
    assertNonNegativeFinite(line.receivedUnits, `lines[${i}].receivedUnits`);
    assertNonNegativeFinite(line.oversupplyUnits, `lines[${i}].oversupplyUnits`);
    if (line.remainingToBuyUnits !== null) {
      assertNonNegativeFinite(line.remainingToBuyUnits, `lines[${i}].remainingToBuyUnits`);
    }
  }
}

function resolveStateLimit(raw: unknown): number {
  if (raw === undefined) return DEFAULT_MAX_SEARCH_STATES;
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 1) {
    throw new RangeError('Invalid maxSearchStates: expected a positive whole number.');
  }
  return raw;
}

function computeMarginalCost(
  lineSubtotal: number,
  terms: SupplierTerms | undefined,
  quoteCurrency: string,
  budgetIncludesTax: boolean,
): number {
  if (terms?.currency !== quoteCurrency) return lineSubtotal;
  const pctDiscount =
    terms.discountPercent != null && terms.discountPercent > 0
      ? roundCurrency((lineSubtotal * terms.discountPercent) / 100)
      : 0;
  const discounted = roundCurrency(lineSubtotal - pctDiscount);
  const tax =
    !budgetIncludesTax && terms.taxRatePercent != null && terms.taxRatePercent > 0
      ? roundCurrency((discounted * terms.taxRatePercent) / 100)
      : 0;
  return roundCurrency(discounted + tax);
}

function evaluateCandidateForLine(
  line: ProcurementDemandLine,
  neededUnits: number,
  quote: ProcurementQuote,
  terms: SupplierTerms | undefined,
  asOfDate: string | null,
  pinned: boolean,
  budgetIncludesTax: boolean,
): { readonly candidate: PricedCandidate | null; readonly excluded: ExcludedOfferRecord | null } {
  const assessment: QuoteAssessment = assessQuoteForRequirement(
    quote,
    { requirementId: line.requirementId, unit: line.unit, variantId: line.variantId },
    { asOfDate, supplierTerms: terms },
  );

  const neededPacks = computeNeededPacks(neededUnits, quote.packQty);
  const minPacks = quote.minOrderPacks ?? 1;
  const orderedPacks = Math.max(neededPacks, minPacks);
  const minOrderApplied = quote.minOrderPacks != null && quote.minOrderPacks > neededPacks;
  const insufficientStock =
    quote.maxAvailablePacks != null &&
    quote.maxAvailablePacks > 0 &&
    orderedPacks > quote.maxAvailablePacks;

  const reasons: BasketExclusionReason[] = assessment.reasons.filter(
    (r) => r !== 'eligible' && r !== 'confirmed-zero' && r !== 'missing-terms',
  );
  const messages: string[] = [];
  if (!assessment.eligibleForAutoCompare) {
    messages.push(...assessment.notes);
  }
  if (insufficientStock && quote.maxAvailablePacks != null) {
    reasons.push('insufficient-stock');
    const needWord = orderedPacks === 1 ? 'pack' : 'packs';
    const availWord = quote.maxAvailablePacks === 1 ? 'pack' : 'packs';
    messages.push(
      `Needs ${orderedPacks} ${needWord}, seller has ${quote.maxAvailablePacks} ${availWord} available.`,
    );
  }

  if (!assessment.eligibleForAutoCompare || insufficientStock) {
    return {
      candidate: null,
      excluded: {
        quoteId: quote.id,
        supplierId: quote.supplierId,
        supplierName: quote.supplierName,
        requirementId: line.requirementId,
        reasons,
        messages,
      },
    };
  }

  const effectivePackPrice = assessment.effectivePackPrice(orderedPacks);
  if (effectivePackPrice === null) {
    return {
      candidate: null,
      excluded: {
        quoteId: quote.id,
        supplierId: quote.supplierId,
        supplierName: quote.supplierName,
        requirementId: line.requirementId,
        reasons: ['unknown-price'],
        messages: ['Effective pack price could not be resolved for the ordered pack count.'],
      },
    };
  }

  const priceBreakApplied =
    quote.priceBreaks?.some((tier) => orderedPacks >= tier.minPacks) ?? false;
  const orderedUnits = roundQuantity(orderedPacks * quote.packQty);
  const surplusUnits = roundQuantity(Math.max(0, orderedUnits - neededUnits));
  const lineSubtotal = roundCurrency(effectivePackPrice * orderedPacks);
  const availabilityNotes = assessment.notes.filter(
    (n) => n.includes('backorder') || n.includes('availability'),
  );
  const termsKnown =
    terms?.supplierId === quote.supplierId &&
    terms.currency === quote.currency &&
    terms.shipping !== null;

  const assignment: BasketLineAssignment = {
    requirementId: line.requirementId,
    label: line.label,
    unit: line.unit,
    quoteId: quote.id,
    supplierId: quote.supplierId,
    supplierName: quote.supplierName,
    sku: quote.sku,
    currency: quote.currency,
    neededUnits,
    packQty: quote.packQty,
    neededPacks,
    orderedPacks,
    orderedUnits,
    surplusUnits,
    effectivePackPrice,
    lineSubtotal,
    minOrderApplied,
    priceBreakApplied,
    pinned,
    availabilityNotes,
  };

  return {
    candidate: {
      assignment,
      termsKnown,
      marginalCost: computeMarginalCost(lineSubtotal, terms, quote.currency, budgetIncludesTax),
    },
    excluded: null,
  };
}

function compareCandidates(a: PricedCandidate, b: PricedCandidate): number {
  if (a.termsKnown !== b.termsKnown) return a.termsKnown ? -1 : 1;
  const curCmp = compareLex(a.assignment.currency, b.assignment.currency);
  if (curCmp !== 0) return curCmp;
  if (a.marginalCost !== b.marginalCost) return a.marginalCost - b.marginalCost;
  if (a.assignment.lineSubtotal !== b.assignment.lineSubtotal) {
    return a.assignment.lineSubtotal - b.assignment.lineSubtotal;
  }
  if (a.assignment.surplusUnits !== b.assignment.surplusUnits) {
    return a.assignment.surplusUnits - b.assignment.surplusUnits;
  }
  return (
    compareLex(a.assignment.supplierId, b.assignment.supplierId) ||
    compareLex(a.assignment.quoteId, b.assignment.quoteId)
  );
}

function evaluateSupplierOrder(
  supplierId: string,
  rawLines: readonly BasketLineAssignment[],
  terms: SupplierTerms | undefined,
  budgetIncludesTax: boolean,
): SupplierOrderBreakdown {
  const lines = [...rawLines].sort((a, b) => compareLex(a.requirementId, b.requirementId));
  const supplierName = terms?.supplierName ?? lines[0]?.supplierName ?? supplierId;
  const lineCurrencies = [...new Set(lines.map((l) => l.currency).filter((c) => c !== ''))].sort(
    compareLex,
  );
  const hasMixedCurrencies = lineCurrencies.length > 1;
  const currency =
    !hasMixedCurrencies && lineCurrencies.length === 1 ? (lineCurrencies[0] ?? null) : null;
  const termsMissing = terms === undefined;
  const termsCurrencyMismatch =
    !termsMissing && currency !== null && terms.currency !== '' && terms.currency !== currency;
  const termsMissingCurrency = !termsMissing && terms.currency === '';
  const notes: string[] = [];

  if (hasMixedCurrencies) {
    notes.push(`Mixed currencies (${lineCurrencies.join(', ')}) cannot be combined automatically.`);
  }
  if (termsMissing) {
    notes.push(`Supplier terms missing for ${supplierName}; shipping cannot be assumed zero.`);
  } else if (termsMissingCurrency) {
    notes.push(
      `Supplier terms currency missing for ${supplierName}; shipping cannot be assumed zero.`,
    );
  } else if (termsCurrencyMismatch) {
    notes.push(
      `Supplier terms currency (${terms.currency}) does not match quote currency (${currency}); shipping cannot be applied.`,
    );
  }

  if (hasMixedCurrencies || currency === null) {
    return {
      supplierId,
      supplierName,
      currency: null,
      hasMixedCurrencies,
      termsMissing,
      termsCurrencyMismatch,
      lines,
      merchandiseSubtotal: null,
      discountApplied: null,
      discountedMerchandise: null,
      shippingKnown: false,
      shipping: null,
      freeShippingApplied: false,
      amountToFreeShipping: null,
      minOrderSubtotal: terms?.minOrderSubtotal ?? null,
      belowMinimumOrder: false,
      minimumOrderShortfall: 0,
      taxKnown: false,
      tax: null,
      orderTotal: null,
      hasUnknownCharges: true,
      notes,
    };
  }

  let merchandiseSubtotal = 0;
  for (const item of lines) {
    merchandiseSubtotal = roundCurrency(merchandiseSubtotal + item.lineSubtotal);
  }

  const usableTerms =
    !termsMissing && !termsCurrencyMismatch && !termsMissingCurrency ? terms : undefined;
  const minOrderSubtotal = usableTerms?.minOrderSubtotal ?? null;
  const belowMinimumOrder = minOrderSubtotal !== null && merchandiseSubtotal < minOrderSubtotal;
  const minimumOrderShortfall = belowMinimumOrder
    ? roundCurrency(minOrderSubtotal - merchandiseSubtotal)
    : 0;
  if (belowMinimumOrder && minOrderSubtotal !== null) {
    notes.push(
      `${supplierName} is ${formatMoney(minimumOrderShortfall, currency)} below its ${formatMoney(minOrderSubtotal, currency)} minimum order subtotal.`,
    );
  }

  const pctDiscount =
    usableTerms?.discountPercent != null && usableTerms.discountPercent > 0
      ? roundCurrency((merchandiseSubtotal * usableTerms.discountPercent) / 100)
      : 0;
  const amtDiscount =
    usableTerms?.discountAmount != null && usableTerms.discountAmount > 0
      ? roundCurrency(usableTerms.discountAmount)
      : 0;
  const discountApplied = roundCurrency(
    Math.min(merchandiseSubtotal, roundCurrency(pctDiscount + amtDiscount)),
  );
  const discountedMerchandise = roundCurrency(merchandiseSubtotal - discountApplied);

  let shippingKnown = false;
  let shipping: number | null = null;
  let freeShippingApplied = false;
  let amountToFreeShipping: number | null = null;

  if (!usableTerms || usableTerms.shipping === null) {
    if (usableTerms?.shipping === null) {
      notes.push(`Shipping for ${supplierName} is unknown and cannot be assumed zero.`);
    }
  } else {
    shippingKnown = true;
    const threshold = usableTerms.freeShippingOver;
    if (threshold != null && discountedMerchandise >= threshold) {
      shipping = 0;
      freeShippingApplied = true;
    } else {
      shipping = roundCurrency(usableTerms.shipping);
      if (threshold != null && discountedMerchandise < threshold) {
        amountToFreeShipping = roundCurrency(threshold - discountedMerchandise);
      }
    }
  }

  let taxKnown = true;
  let tax: number | null = 0;
  if (budgetIncludesTax) {
    tax = 0;
  } else if (usableTerms?.taxRatePercent != null) {
    const includesShipping = usableTerms.taxIncludesShipping === true;
    if (includesShipping && shipping === null) {
      taxKnown = false;
      tax = null;
      notes.push(`Tax for ${supplierName} includes shipping, which is unknown.`);
    } else {
      const taxableBase = roundCurrency(
        discountedMerchandise + (includesShipping ? (shipping ?? 0) : 0),
      );
      tax = roundCurrency((taxableBase * usableTerms.taxRatePercent) / 100);
    }
  } else if (!usableTerms && terms?.taxRatePercent != null) {
    taxKnown = false;
    tax = null;
  }

  const hasUnknownCharges = !shippingKnown || !taxKnown;
  const orderTotal =
    !hasUnknownCharges && shipping !== null && tax !== null
      ? roundCurrency(roundCurrency(discountedMerchandise + shipping) + tax)
      : null;

  return {
    supplierId,
    supplierName,
    currency,
    hasMixedCurrencies: false,
    termsMissing,
    termsCurrencyMismatch,
    lines,
    merchandiseSubtotal,
    discountApplied,
    discountedMerchandise,
    shippingKnown,
    shipping,
    freeShippingApplied,
    amountToFreeShipping,
    minOrderSubtotal,
    belowMinimumOrder,
    minimumOrderShortfall,
    taxKnown,
    tax,
    orderTotal,
    hasUnknownCharges,
    notes,
  };
}

function buildBasket(
  rawAssignments: readonly BasketLineAssignment[],
  ctx: EvaluationContext,
): ProcurementBasket {
  const assignments = [...rawAssignments].sort((a, b) =>
    compareLex(a.requirementId, b.requirementId),
  );
  const basketKey = assignments.map((a) => `${a.requirementId}=${a.quoteId}`).join(';');
  const assignedIds = new Set(assignments.map((a) => a.requirementId));
  const unassignedLineIds = ctx.activeLineIds.filter((id) => !assignedIds.has(id));

  const bySupplier = new Map<string, BasketLineAssignment[]>();
  for (const assignment of assignments) {
    const bucket = bySupplier.get(assignment.supplierId);
    if (bucket) bucket.push(assignment);
    else bySupplier.set(assignment.supplierId, [assignment]);
  }
  const supplierIds = [...bySupplier.keys()].sort(compareLex);
  const supplierOrders = supplierIds.map((id) =>
    evaluateSupplierOrder(
      id,
      bySupplier.get(id) ?? [],
      ctx.suppliersById.get(id),
      ctx.budgetIncludesTax,
    ),
  );

  const strategy: BasketStrategy = supplierIds.length <= 1 ? 'consolidated' : 'split';
  const totalPacks = assignments.reduce((sum, a) => sum + a.orderedPacks, 0);
  const totalSurplusUnits = roundQuantity(assignments.reduce((sum, a) => sum + a.surplusUnits, 0));

  const currencyEntries: { currency: string; amount: number | null }[] = [];
  for (const order of supplierOrders) {
    if (order.orderTotal !== null && order.currency !== null) {
      currencyEntries.push({ currency: order.currency, amount: order.orderTotal });
    } else {
      for (const line of order.lines) {
        currencyEntries.push({ currency: line.currency, amount: line.lineSubtotal });
      }
    }
  }
  const currencySummary = summarizeCurrencyTotals(currencyEntries);
  const hasMixedCurrencies =
    currencySummary.hasMixedCurrencies || supplierOrders.some((o) => o.hasMixedCurrencies);
  const currency = !hasMixedCurrencies ? currencySummary.singleCurrency : null;
  const hasUnknownCharges = supplierOrders.some((o) => o.hasUnknownCharges);
  const belowMinimumOrder = supplierOrders.some((o) => o.belowMinimumOrder);

  let merchandiseSubtotal: number | null = null;
  let discountTotal: number | null = null;
  let shippingTotal: number | null = null;
  let taxTotal: number | null = null;
  let contingency: number | null = null;
  let deliveredTotal: number | null = null;

  if (!hasMixedCurrencies && currency !== null && supplierOrders.length > 0) {
    let merch = 0;
    let disc = 0;
    let ship = 0;
    let tax = 0;
    let ordersSum = 0;
    let allMerch = true;
    let allShip = true;
    let allTax = true;
    let allOrders = true;

    for (const order of supplierOrders) {
      if (order.merchandiseSubtotal === null || order.discountApplied === null) {
        allMerch = false;
      } else {
        merch = roundCurrency(merch + order.merchandiseSubtotal);
        disc = roundCurrency(disc + order.discountApplied);
      }
      if (order.shipping === null) allShip = false;
      else ship = roundCurrency(ship + order.shipping);
      if (order.tax === null) allTax = false;
      else tax = roundCurrency(tax + order.tax);
      if (order.orderTotal === null) allOrders = false;
      else ordersSum = roundCurrency(ordersSum + order.orderTotal);
    }

    merchandiseSubtotal = allMerch ? merch : null;
    discountTotal = allMerch ? disc : null;
    shippingTotal = allShip ? ship : null;
    taxTotal = allTax ? tax : null;

    if (ctx.budgetIncludesContingency || ctx.contingencyPercent <= 0) {
      contingency = 0;
    } else if (allOrders) {
      contingency = roundCurrency((ordersSum * ctx.contingencyPercent) / 100);
    } else {
      contingency = null;
    }

    if (allOrders && contingency !== null) {
      deliveredTotal = roundCurrency(ordersSum + contingency);
    }
  }

  const incompletenessReasons: string[] = [];
  if (assignments.length === 0) {
    incompletenessReasons.push('No active demand lines could be assigned to eligible quotes.');
  }
  if (ctx.unknownDemandCount > 0) {
    incompletenessReasons.push(
      `${ctx.unknownDemandCount} demand ${ctx.unknownDemandCount === 1 ? 'line has' : 'lines have'} unknown remaining quantity.`,
    );
  }
  if (ctx.unknownFixedChoiceIds.length > 0) {
    incompletenessReasons.push(
      `${ctx.unknownFixedChoiceIds.length} fixed ${ctx.unknownFixedChoiceIds.length === 1 ? 'choice does' : 'choices do'} not match any active demand line (${ctx.unknownFixedChoiceIds.join(', ')}).`,
    );
  }
  if (unassignedLineIds.length > 0) {
    incompletenessReasons.push(
      `${unassignedLineIds.length} active demand ${unassignedLineIds.length === 1 ? 'line is' : 'lines are'} unassigned (${unassignedLineIds.join(', ')}).`,
    );
  }
  if (hasMixedCurrencies) {
    incompletenessReasons.push(
      `Basket spans multiple currencies (${currencySummary.currencies.join(', ')}) without currency conversion.`,
    );
  }
  for (const order of supplierOrders) {
    if (order.belowMinimumOrder || order.hasUnknownCharges) {
      incompletenessReasons.push(...order.notes);
    }
  }

  const isComplete =
    assignments.length > 0 &&
    ctx.unknownDemandCount === 0 &&
    ctx.unknownFixedChoiceIds.length === 0 &&
    unassignedLineIds.length === 0 &&
    !hasMixedCurrencies &&
    !hasUnknownCharges &&
    !belowMinimumOrder &&
    deliveredTotal !== null;

  const completeness: BasketCompleteness =
    assignments.length === 0 ? 'blocked' : isComplete ? 'complete' : 'partial';

  return {
    basketKey,
    strategy,
    completeness,
    supplierCount: supplierIds.length,
    supplierIds,
    supplierOrders,
    assignments,
    assignedLineCount: assignments.length,
    totalActiveLineCount: ctx.activeLineIds.length,
    unassignedLineIds,
    totalPacks,
    totalSurplusUnits,
    currency,
    currencies: currencySummary.currencies,
    hasMixedCurrencies,
    hasUnknownCharges,
    belowMinimumOrder,
    merchandiseSubtotal,
    discountTotal,
    shippingTotal,
    taxTotal,
    contingency,
    deliveredTotal,
    knownTotalsByCurrency: currencySummary.byCurrency,
    incompletenessReasons,
  };
}

function compareCompleteBaskets(
  a: ProcurementBasket,
  b: ProcurementBasket,
  objective: ProcurementObjective,
): number {
  const curCmp = compareLex(a.currency ?? '', b.currency ?? '');
  if (curCmp !== 0) return curCmp;
  const aCost = a.deliveredTotal ?? Infinity;
  const bCost = b.deliveredTotal ?? Infinity;
  if (objective === 'fewest-suppliers') {
    if (a.supplierCount !== b.supplierCount) return a.supplierCount - b.supplierCount;
    if (aCost !== bCost) return aCost - bCost;
  } else {
    if (aCost !== bCost) return aCost - bCost;
    if (a.supplierCount !== b.supplierCount) return a.supplierCount - b.supplierCount;
  }
  if (a.totalSurplusUnits !== b.totalSurplusUnits) {
    return a.totalSurplusUnits - b.totalSurplusUnits;
  }
  return compareLex(a.basketKey, b.basketKey);
}

function comparePartialBaskets(
  a: ProcurementBasket,
  b: ProcurementBasket,
  objective: ProcurementObjective,
): number {
  if (a.assignedLineCount !== b.assignedLineCount) {
    return b.assignedLineCount - a.assignedLineCount;
  }
  if (a.hasMixedCurrencies !== b.hasMixedCurrencies) return a.hasMixedCurrencies ? 1 : -1;
  if (a.belowMinimumOrder !== b.belowMinimumOrder) return a.belowMinimumOrder ? 1 : -1;
  if (a.hasUnknownCharges !== b.hasUnknownCharges) return a.hasUnknownCharges ? 1 : -1;
  const curCmp = compareLex(a.currency ?? '', b.currency ?? '');
  if (curCmp !== 0) return curCmp;
  const aKnown = a.deliveredTotal ?? a.merchandiseSubtotal ?? Infinity;
  const bKnown = b.deliveredTotal ?? b.merchandiseSubtotal ?? Infinity;
  if (objective === 'fewest-suppliers') {
    if (a.supplierCount !== b.supplierCount) return a.supplierCount - b.supplierCount;
    if (aKnown !== bKnown) return aKnown - bKnown;
  } else {
    if (aKnown !== bKnown) return aKnown - bKnown;
    if (a.supplierCount !== b.supplierCount) return a.supplierCount - b.supplierCount;
  }
  if (a.totalSurplusUnits !== b.totalSurplusUnits) {
    return a.totalSurplusUnits - b.totalSurplusUnits;
  }
  return compareLex(a.basketKey, b.basketKey);
}

function hasNonlinearOrderTerms(
  terms: SupplierTerms | undefined,
  budgetIncludesTax: boolean,
  sliceCurrency: string | null = null,
): boolean {
  if (!terms) return false;
  if (sliceCurrency !== null && terms.currency !== sliceCurrency) return false;
  return (
    (terms.minOrderSubtotal != null && terms.minOrderSubtotal > 0) ||
    (terms.freeShippingOver != null && terms.freeShippingOver > 0 && (terms.shipping ?? 0) > 0) ||
    (terms.discountAmount != null && terms.discountAmount > 0) ||
    (terms.discountPercent != null && terms.discountPercent > 0) ||
    (!budgetIncludesTax && terms.taxRatePercent != null && terms.taxRatePercent > 0)
  );
}

function enumerateCombinations(
  pool: readonly string[],
  choose: number,
  startIdx: number,
  current: string[],
  visitor: (combo: readonly string[]) => boolean,
): boolean {
  if (current.length === choose) return visitor(current);
  const remainingNeeded = choose - current.length;
  for (let i = startIdx; i <= pool.length - remainingNeeded; i++) {
    const item = pool[i];
    if (item === undefined) continue;
    current.push(item);
    const keepGoing = enumerateCombinations(pool, choose, i + 1, current, visitor);
    current.pop();
    if (!keepGoing) return false;
  }
  return true;
}

function buildRecommendationReason(
  objective: ProcurementObjective,
  recommended: ProcurementBasket | null,
  isTie: boolean,
  tiedAlternatives: readonly ProcurementBasket[],
  completeBaskets: readonly ProcurementBasket[],
  bestConsolidated: ProcurementBasket | null,
  bestSplit: ProcurementBasket | null,
  activeLineCount: number,
  unresolvedDemand: readonly UnresolvedDemandRecord[],
  partialCount: number,
  completeCurrencies: readonly string[],
): string {
  if (
    recommended === null ||
    recommended.deliveredTotal === null ||
    recommended.currency === null
  ) {
    if (completeCurrencies.length > 1) {
      return `Complete baskets exist in multiple currencies (${completeCurrencies.join(', ')}); Arcade Builders never converts currencies automatically — compare baskets within each currency separately.`;
    }
    const unknownQtyCount = unresolvedDemand.filter((u) => u.kind === 'unknown-quantity').length;
    const unknownFixedCount = unresolvedDemand.filter(
      (u) => u.kind === 'unknown-fixed-choice',
    ).length;
    if (activeLineCount === 0 && unknownQtyCount === 0 && unknownFixedCount === 0) {
      return 'All active demand is already covered; no purchases needed.';
    }
    if (unknownQtyCount > 0) {
      return `No complete basket available: ${unknownQtyCount} demand ${unknownQtyCount === 1 ? 'line has' : 'lines have'} unknown remaining quantity.`;
    }
    if (unknownFixedCount > 0 && unresolvedDemand.length === unknownFixedCount) {
      return `No complete basket available: ${unknownFixedCount} fixed ${unknownFixedCount === 1 ? 'choice does' : 'choices do'} not match any active demand line.`;
    }
    if (unresolvedDemand.length > 0) {
      return `No complete basket available: ${unresolvedDemand.length} active demand ${unresolvedDemand.length === 1 ? 'line has' : 'lines have'} no eligible quotes.`;
    }
    if (partialCount > 0) {
      return 'No complete basket available: all candidate baskets have unresolved supplier minimums, unknown charges, or mixed currencies.';
    }
    return 'No eligible offers available to build a shopping basket.';
  }

  const recDelivered = recommended.deliveredTotal;
  const recCurrency = recommended.currency;
  const recMerch = recommended.merchandiseSubtotal;
  const recTotal = formatMoney(recDelivered, recCurrency);
  const recSuppliers =
    recommended.supplierCount === 1
      ? (recommended.supplierOrders[0]?.supplierName ?? recommended.supplierIds[0] ?? '1 supplier')
      : `${recommended.supplierCount} suppliers`;
  const sameCurrencyComplete = completeBaskets.filter((b) => b.currency === recCurrency);

  if (isTie) {
    const supWord = recommended.supplierCount === 1 ? 'supplier' : 'suppliers';
    const altWord = tiedAlternatives.length === 1 ? 'alternative' : 'alternatives';
    return `Exact delivered-cost tie (${recTotal} across ${recommended.supplierCount} ${supWord}); ${tiedAlternatives.length} tied ${altWord} available; deterministic tie-break selected ${recSuppliers}.`;
  }

  if (objective === 'fewest-suppliers') {
    const lowestCost = [...sameCurrencyComplete].sort((a, b) =>
      compareCompleteBaskets(a, b, 'lowest-cost'),
    )[0];
    if (
      lowestCost &&
      lowestCost.basketKey !== recommended.basketKey &&
      lowestCost.currency === recCurrency &&
      lowestCost.deliveredTotal !== null &&
      lowestCost.deliveredTotal < recDelivered
    ) {
      const extra = roundCurrency(recDelivered - lowestCost.deliveredTotal);
      return `Fewest-suppliers preference selected ${recSuppliers} (${recTotal}), paying ${formatMoney(extra, recCurrency)} more than splitting across ${lowestCost.supplierCount} suppliers (${formatMoney(lowestCost.deliveredTotal, recCurrency)}).`;
    }
    if (
      recommended.strategy === 'consolidated' &&
      bestSplit?.currency === recCurrency &&
      bestSplit.deliveredTotal !== null
    ) {
      const savings = roundCurrency(bestSplit.deliveredTotal - recDelivered);
      return savings > 0
        ? `Consolidated order at ${recSuppliers} uses 1 supplier and saves ${formatMoney(savings, recCurrency)} after shipping.`
        : `Consolidated order at ${recSuppliers} uses 1 supplier and matches the best split delivered total (${recTotal}).`;
    }
    return `Selected ${recSuppliers} (${recTotal} delivered) for fewest suppliers.`;
  }

  if (recommended.strategy === 'consolidated') {
    const others = sameCurrencyComplete.filter((b) => b.basketKey !== recommended.basketKey);
    const lowerMerchAlt = others
      .filter(
        (b) =>
          b.currency === recCurrency &&
          b.merchandiseSubtotal !== null &&
          recMerch !== null &&
          b.merchandiseSubtotal < recMerch &&
          b.deliveredTotal !== null &&
          b.deliveredTotal > recDelivered,
      )
      .sort((a, b) => (a.merchandiseSubtotal ?? Infinity) - (b.merchandiseSubtotal ?? Infinity))[0];
    if (
      lowerMerchAlt?.currency === recCurrency &&
      lowerMerchAlt.deliveredTotal !== null &&
      lowerMerchAlt.merchandiseSubtotal !== null &&
      recMerch !== null
    ) {
      const savings = roundCurrency(lowerMerchAlt.deliveredTotal - recDelivered);
      const merchDiff = roundCurrency(recMerch - lowerMerchAlt.merchandiseSubtotal);
      return `Consolidated order at ${recSuppliers} saves ${formatMoney(savings, recCurrency)} after shipping despite ${formatMoney(merchDiff, recCurrency)} higher merchandise subtotal.`;
    }
    const sameCurrencyBestSplit = bestSplit?.currency === recCurrency ? bestSplit : null;
    const runnerUp = sameCurrencyBestSplit ?? others[0];
    if (
      runnerUp?.currency === recCurrency &&
      runnerUp.deliveredTotal !== null &&
      runnerUp.deliveredTotal > recDelivered
    ) {
      const savings = roundCurrency(runnerUp.deliveredTotal - recDelivered);
      return `Consolidated order at ${recSuppliers} saves ${formatMoney(savings, recCurrency)} in delivered cost (${recTotal} total).`;
    }
    return `Consolidated order at ${recSuppliers} is the only complete basket (${recTotal} delivered).`;
  }

  if (bestConsolidated?.currency === recCurrency && bestConsolidated.deliveredTotal !== null) {
    const savings = roundCurrency(bestConsolidated.deliveredTotal - recDelivered);
    const consName =
      bestConsolidated.supplierOrders[0]?.supplierName ??
      bestConsolidated.supplierIds[0] ??
      'best consolidated supplier';
    return `Split order across ${recommended.supplierCount} suppliers saves ${formatMoney(savings, recCurrency)} after shipping versus consolidating at ${consName} (${formatMoney(bestConsolidated.deliveredTotal, recCurrency)}).`;
  }

  return `Split order across ${recommended.supplierCount} suppliers is the lowest-cost complete basket (${recTotal} delivered); no single supplier covers all eligible demand.`;
}

export function compareProcurementBaskets(
  lines: readonly ProcurementDemandLine[],
  state: ProcurementState,
  options?: BasketCompareOptions,
): BasketComparisonReport {
  validateDemandLines(lines);
  const validState = validateProcurementState(state);
  const optionMap = readOptions(options);
  const stateLimit = resolveStateLimit(optionMap.get('maxSearchStates'));
  const objective = resolveObjective(optionMap.get('objective'), validState.objective);
  const asOfDate = resolveAsOfDate(optionMap.get('asOfDate'), validState.asOfDate);
  const fixedChoices = parseFixedChoices(optionMap.get('fixedChoices'));
  const budgetIncludesContingency = resolveBooleanOption(
    optionMap.get('budgetAlreadyIncludesContingency'),
    'budgetAlreadyIncludesContingency',
  );
  const budgetIncludesTax = resolveBooleanOption(
    optionMap.get('budgetAlreadyIncludesTax'),
    'budgetAlreadyIncludesTax',
  );

  const suppliersById = new Map<string, SupplierTerms>();
  for (const s of validState.suppliers) suppliersById.set(s.supplierId, s);

  const selectionByReq = new Map<string, RequirementSelection>();
  for (const sel of validState.selections) selectionByReq.set(sel.requirementId, sel);

  const quotesByReq = new Map<string, ProcurementQuote[]>();
  for (const q of validState.quotes) {
    const list = quotesByReq.get(q.requirementId);
    if (list) list.push(q);
    else quotesByReq.set(q.requirementId, [q]);
  }

  const sortedLines = [...lines].sort((a, b) => compareLex(a.requirementId, b.requirementId));
  const lineByReqId = new Map<string, ProcurementDemandLine>();
  const excludedLineIds: string[] = [];
  const excludedLineIdSet = new Set<string>();
  const alreadyCoveredLineIds: string[] = [];
  const alreadyCoveredLineIdSet = new Set<string>();
  const activeLineIdSet = new Set<string>();
  const unresolvedDemand: UnresolvedDemandRecord[] = [];
  const excludedOffers: ExcludedOfferRecord[] = [];
  const activeLines: ProcurementDemandLine[] = [];
  const assignableLines: AssignableLineContext[] = [];
  const pinnedSupplierSet = new Set<string>();
  const allEligibleSuppliers = new Set<string>();

  for (const line of sortedLines) {
    lineByReqId.set(line.requirementId, line);
    const selection = selectionByReq.get(line.requirementId);
    if (line.excluded || selection?.excluded === true) {
      excludedLineIds.push(line.requirementId);
      excludedLineIdSet.add(line.requirementId);
      continue;
    }

    const reqQuotes = [...(quotesByReq.get(line.requirementId) ?? [])].sort(
      (a, b) => compareLex(a.supplierId, b.supplierId) || compareLex(a.id, b.id),
    );

    if (line.remainingToBuyUnits === null) {
      unresolvedDemand.push({
        requirementId: line.requirementId,
        label: line.label,
        unit: line.unit,
        kind: 'unknown-quantity',
        reasons:
          line.unknownReasons.length > 0
            ? [...line.unknownReasons]
            : ['Remaining quantity to buy is unknown.'],
      });
      for (const quote of reqQuotes) {
        const assessment = assessQuoteForRequirement(
          quote,
          { requirementId: line.requirementId, unit: line.unit, variantId: line.variantId },
          { asOfDate, supplierTerms: suppliersById.get(quote.supplierId) },
        );
        if (!assessment.eligibleForAutoCompare) {
          excludedOffers.push({
            quoteId: quote.id,
            supplierId: quote.supplierId,
            supplierName: quote.supplierName,
            requirementId: line.requirementId,
            reasons: assessment.reasons.filter(
              (r) => r !== 'eligible' && r !== 'confirmed-zero' && r !== 'missing-terms',
            ),
            messages: [...assessment.notes],
          });
        }
      }
      continue;
    }

    if (line.remainingToBuyUnits === 0) {
      alreadyCoveredLineIds.push(line.requirementId);
      alreadyCoveredLineIdSet.add(line.requirementId);
      continue;
    }

    activeLines.push(line);
    activeLineIdSet.add(line.requirementId);
    const fixedFromOption = fixedChoices.get(line.requirementId);
    const fixedQuoteId =
      fixedFromOption ??
      (line.locked && line.acceptedQuoteId !== null
        ? line.acceptedQuoteId
        : selection?.locked && selection.acceptedQuoteId !== null
          ? selection.acceptedQuoteId
          : null);

    const eligibleForLine: PricedCandidate[] = [];
    const excludedByQuoteId = new Map<string, ExcludedOfferRecord>();

    for (const quote of reqQuotes) {
      const { candidate, excluded } = evaluateCandidateForLine(
        line,
        line.remainingToBuyUnits,
        quote,
        suppliersById.get(quote.supplierId),
        asOfDate,
        fixedQuoteId === quote.id,
        budgetIncludesTax,
      );
      if (excluded) {
        excludedOffers.push(excluded);
        excludedByQuoteId.set(quote.id, excluded);
      } else if (candidate) {
        eligibleForLine.push(candidate);
      }
    }

    let lineCandidates = eligibleForLine;
    if (fixedQuoteId !== null) {
      const pinnedMatch = eligibleForLine.find((c) => c.assignment.quoteId === fixedQuoteId);
      if (!pinnedMatch) {
        const excludedRec = excludedByQuoteId.get(fixedQuoteId);
        unresolvedDemand.push({
          requirementId: line.requirementId,
          label: line.label,
          unit: line.unit,
          kind: 'fixed-choice-ineligible',
          reasons: excludedRec
            ? [`Pinned quote "${fixedQuoteId}" is ineligible: ${excludedRec.messages.join(' ')}`]
            : [
                `Pinned quote "${fixedQuoteId}" was not found for requirement "${line.requirementId}".`,
              ],
        });
        continue;
      }
      lineCandidates = [pinnedMatch];
      pinnedSupplierSet.add(pinnedMatch.assignment.supplierId);
    }

    if (lineCandidates.length === 0) {
      unresolvedDemand.push({
        requirementId: line.requirementId,
        label: line.label,
        unit: line.unit,
        kind: 'no-eligible-quote',
        reasons: [
          'No eligible exact-match quote with known price, currency, and stock is available.',
        ],
      });
      continue;
    }

    lineCandidates.sort(compareCandidates);
    for (const cand of lineCandidates) {
      allEligibleSuppliers.add(cand.assignment.supplierId);
    }
    assignableLines.push({ line, candidates: lineCandidates });
  }

  const unknownFixedChoiceIds: string[] = [];
  for (const reqId of [...fixedChoices.keys()].sort(compareLex)) {
    if (activeLineIdSet.has(reqId)) continue;
    unknownFixedChoiceIds.push(reqId);
    const quoteId = fixedChoices.get(reqId) ?? '';
    const matchedLine = lineByReqId.get(reqId);
    const detail = !matchedLine
      ? `Fixed choice pinned quote "${quoteId}" for unknown requirement "${reqId}" that does not match any active demand line.`
      : `Fixed choice pinned quote "${quoteId}" for requirement "${reqId}", which ${
          excludedLineIdSet.has(reqId)
            ? 'is excluded'
            : alreadyCoveredLineIdSet.has(reqId)
              ? 'is already covered'
              : 'has unknown remaining quantity'
        } and is not an active demand line.`;
    unresolvedDemand.push({
      requirementId: reqId,
      label: matchedLine?.label ?? reqId,
      unit: matchedLine?.unit ?? '',
      kind: 'unknown-fixed-choice',
      reasons: [detail],
    });
  }
  unresolvedDemand.sort(
    (a, b) => compareLex(a.requirementId, b.requirementId) || compareLex(a.kind, b.kind),
  );

  excludedOffers.sort(
    (a, b) =>
      compareLex(a.requirementId, b.requirementId) ||
      compareLex(a.supplierId, b.supplierId) ||
      compareLex(a.quoteId, b.quoteId),
  );

  const doubleCountGuards: string[] = [];
  if (budgetIncludesTax) {
    doubleCountGuards.push(
      'Supplier tax calculation skipped because Budget already includes tax (prevents double-counting).',
    );
  }
  if (budgetIncludesContingency) {
    doubleCountGuards.push(
      'Basket contingency skipped because Budget already includes contingency (prevents double-counting).',
    );
  }

  const evalCtx: EvaluationContext = {
    activeLineIds: activeLines.map((l) => l.requirementId),
    unknownDemandCount: unresolvedDemand.filter((u) => u.kind === 'unknown-quantity').length,
    unknownFixedChoiceIds,
    suppliersById,
    contingencyPercent: validState.contingencyPercent ?? 0,
    budgetIncludesContingency,
    budgetIncludesTax,
  };

  const supplierList = [...allEligibleSuppliers].sort(compareLex);
  const pinnedSuppliers = [...pinnedSupplierSet].sort(compareLex);
  const optionalSuppliers = supplierList.filter((s) => !pinnedSupplierSet.has(s));

  const seenBaskets = new Map<string, ProcurementBasket>();
  let statesEvaluated = 0;
  let truncated = false;
  let usedNonlinearHeuristic = false;
  let usedTieHeuristic = false;

  const tryEvaluateAssignments = (assignments: readonly BasketLineAssignment[]): boolean => {
    const key = [...assignments]
      .sort((a, b) => compareLex(a.requirementId, b.requirementId))
      .map((a) => `${a.requirementId}=${a.quoteId}`)
      .join(';');
    if (seenBaskets.has(key)) return true;
    if (statesEvaluated >= stateLimit) {
      truncated = true;
      return false;
    }
    statesEvaluated += 1;
    seenBaskets.set(key, buildBasket(assignments, evalCtx));
    return true;
  };

  const enumerateChoices = (
    choicesPerLine: readonly (readonly PricedCandidate[])[],
    idx: number,
    acc: BasketLineAssignment[],
  ): boolean => {
    if (idx === choicesPerLine.length) return tryEvaluateAssignments(acc);
    const opts = choicesPerLine[idx] ?? [];
    for (const opt of opts) {
      acc.push(opt.assignment);
      const cont = enumerateChoices(choicesPerLine, idx + 1, acc);
      acc.pop();
      if (!cont) return false;
    }
    return true;
  };

  const evaluateSlice = (
    sliceLines: readonly {
      readonly ctx: AssignableLineContext;
      readonly options: readonly PricedCandidate[];
    }[],
    subsetIds: readonly string[],
    sliceCurrency: string | null,
  ): boolean => {
    const nonlinearInSubset = subsetIds.some((id) =>
      hasNonlinearOrderTerms(suppliersById.get(id), budgetIncludesTax, sliceCurrency),
    );
    let comboProduct = 1;
    let tieProduct = 1;
    const tiedOptionsPerLine: (readonly PricedCandidate[])[] = [];

    for (const entry of sliceLines) {
      comboProduct = Math.min(EXACT_THRESHOLD_COMBO_CAP + 1, comboProduct * entry.options.length);
      const bestOpt = entry.options[0];
      const bestTermsKnown = bestOpt?.termsKnown ?? false;
      const bestCurrency = bestOpt?.assignment.currency ?? '';
      const bestMargin = bestOpt?.marginalCost ?? Infinity;
      const tied = entry.options.filter(
        (c) =>
          c.termsKnown === bestTermsKnown &&
          c.assignment.currency === bestCurrency &&
          c.marginalCost === bestMargin,
      );
      tiedOptionsPerLine.push(tied);
      tieProduct = Math.min(EXACT_TIE_COMBO_CAP + 1, tieProduct * tied.length);
    }

    const hasMultiOptionLines = comboProduct > 1;
    if (nonlinearInSubset && hasMultiOptionLines && comboProduct <= EXACT_THRESHOLD_COMBO_CAP) {
      return enumerateChoices(
        sliceLines.map((e) => e.options),
        0,
        [],
      );
    }

    // Evaluate base greedy assignment (and small marginal-cost tie variants).
    if (tieProduct > 1 && tieProduct <= EXACT_TIE_COMBO_CAP) {
      if (!enumerateChoices(tiedOptionsPerLine, 0, [])) return false;
    } else {
      if (tieProduct > EXACT_TIE_COMBO_CAP) usedTieHeuristic = true;
      const greedy = sliceLines
        .map((e) => e.options[0]?.assignment)
        .filter((a): a is BasketLineAssignment => a !== undefined);
      if (!tryEvaluateAssignments(greedy)) return false;
    }

    if (nonlinearInSubset && hasMultiOptionLines) {
      usedNonlinearHeuristic = true;
      // Threshold-repair shifts: try shifting lines into each supplier with nonlinear order terms.
      const basePicks = sliceLines
        .map((e) => e.options[0])
        .filter((c): c is PricedCandidate => c !== undefined);
      for (const targetSup of subsetIds) {
        const terms = suppliersById.get(targetSup);
        if (!hasNonlinearOrderTerms(terms, budgetIncludesTax, sliceCurrency)) continue;
        const targetThreshold = Math.max(
          terms?.minOrderSubtotal ?? 0,
          terms?.freeShippingOver ?? 0,
          terms?.discountAmount ?? 0,
        );
        let currentMerch = 0;
        const shiftable: { idx: number; alt: PricedCandidate; delta: number }[] = [];
        for (let i = 0; i < sliceLines.length; i++) {
          const picked = basePicks[i];
          const entry = sliceLines[i];
          if (!picked || !entry) continue;
          if (picked.assignment.supplierId === targetSup) {
            currentMerch = roundCurrency(currentMerch + picked.assignment.lineSubtotal);
          } else {
            const alt = entry.options.find((c) => c.assignment.supplierId === targetSup);
            if (alt) {
              shiftable.push({
                idx: i,
                alt,
                delta: roundCurrency(alt.marginalCost - picked.marginalCost),
              });
            }
          }
        }
        shiftable.sort(
          (a, b) =>
            a.delta - b.delta ||
            compareLex(a.alt.assignment.requirementId, b.alt.assignment.requirementId),
        );
        const shifted = basePicks.map((p) => p.assignment);
        let runningMerch = currentMerch;
        for (const move of shiftable) {
          shifted[move.idx] = move.alt.assignment;
          runningMerch = roundCurrency(runningMerch + move.alt.assignment.lineSubtotal);
          if (!tryEvaluateAssignments(shifted)) return false;
          if (runningMerch >= targetThreshold && targetThreshold > 0) break;
        }
      }
    }

    return true;
  };

  const evaluateSubset = (subsetIds: readonly string[]): boolean => {
    const subsetSet = new Set(subsetIds);
    const coveredLines: {
      readonly ctx: AssignableLineContext;
      readonly options: readonly PricedCandidate[];
    }[] = [];
    for (const lineCtx of assignableLines) {
      const opts = lineCtx.candidates.filter((c) => subsetSet.has(c.assignment.supplierId));
      if (opts.length > 0) coveredLines.push({ ctx: lineCtx, options: opts });
    }
    if (coveredLines.length === 0) return true;
    if (subsetIds.length > 1 && coveredLines.length < assignableLines.length) return true;

    let commonCurrencies: Set<string> | null = null;
    for (const entry of coveredLines) {
      const lineCurrencies = new Set(entry.options.map((c) => c.assignment.currency));
      if (commonCurrencies === null) {
        commonCurrencies = lineCurrencies;
      } else {
        for (const cur of commonCurrencies) {
          if (!lineCurrencies.has(cur)) commonCurrencies.delete(cur);
        }
      }
      if (commonCurrencies.size === 0) break;
    }

    const sliceCurrencies: readonly (string | null)[] =
      commonCurrencies && commonCurrencies.size > 0
        ? [...commonCurrencies].sort(compareLex)
        : [null];
    for (const cur of sliceCurrencies) {
      const sliced =
        cur === null
          ? coveredLines
          : coveredLines.map((entry) => ({
              ctx: entry.ctx,
              options: entry.options.filter((c) => c.assignment.currency === cur),
            }));
      if (!evaluateSlice(sliced, subsetIds, cur)) return false;
    }
    return true;
  };

  if (assignableLines.length > 0 && supplierList.length > 0) {
    const minOptional = pinnedSuppliers.length === 0 ? 1 : 0;
    const maxSubsetVisits = Math.max(stateLimit * 8, 256);
    let subsetsVisited = 0;
    let keepSearching = true;
    for (let extra = minOptional; extra <= optionalSuppliers.length && keepSearching; extra++) {
      keepSearching = enumerateCombinations(optionalSuppliers, extra, 0, [], (chosenExtra) => {
        subsetsVisited += 1;
        if (subsetsVisited > maxSubsetVisits) {
          truncated = true;
          return false;
        }
        const subset = [...pinnedSuppliers, ...chosenExtra].sort(compareLex);
        return evaluateSubset(subset);
      });
    }
  }

  const allBaskets = [...seenBaskets.values()];
  const completeBaskets = allBaskets
    .filter((b) => b.completeness === 'complete')
    .sort((a, b) => compareCompleteBaskets(a, b, objective));
  const partialBaskets = allBaskets
    .filter((b) => b.completeness !== 'complete')
    .sort((a, b) => comparePartialBaskets(a, b, objective));

  const completeCurrencySet = new Set(
    completeBaskets.map((b) => b.currency).filter((c): c is string => Boolean(c)),
  );
  const completeCurrencies = [...completeCurrencySet].sort(compareLex);
  const hasMultipleCompleteCurrencies = completeCurrencySet.size > 1;

  const consolidatedComplete = completeBaskets.filter((b) => b.strategy === 'consolidated');
  const splitComplete = completeBaskets.filter((b) => b.strategy === 'split');
  const consolidatedCurrencies = new Set(
    consolidatedComplete.map((b) => b.currency).filter((c): c is string => Boolean(c)),
  );
  const splitCurrencies = new Set(
    splitComplete.map((b) => b.currency).filter((c): c is string => Boolean(c)),
  );

  const bestConsolidated =
    consolidatedCurrencies.size === 1 ? (consolidatedComplete[0] ?? null) : null;
  const bestSplit = splitCurrencies.size === 1 ? (splitComplete[0] ?? null) : null;
  const recommended = hasMultipleCompleteCurrencies ? null : (completeBaskets[0] ?? null);

  const tiedAlternatives =
    recommended !== null
      ? completeBaskets.filter(
          (b) =>
            b.basketKey !== recommended.basketKey &&
            b.deliveredTotal === recommended.deliveredTotal &&
            b.supplierCount === recommended.supplierCount &&
            b.currency === recommended.currency,
        )
      : [];
  const isTie = tiedAlternatives.length > 0;

  const usedHeuristic = usedNonlinearHeuristic || usedTieHeuristic;
  const exact = !truncated && !usedHeuristic;
  const heuristicCause =
    usedNonlinearHeuristic && usedTieHeuristic
      ? 'with order-level terms and large tie combinations'
      : usedTieHeuristic
        ? 'after tie combinations exceeded the exact cap'
        : 'with order-level terms';
  const disclosure =
    supplierList.length === 0
      ? 'No eligible suppliers available to evaluate.'
      : exact
        ? `Exhaustive comparison evaluated ${statesEvaluated} basket ${statesEvaluated === 1 ? 'state' : 'states'} across ${supplierList.length} eligible ${supplierList.length === 1 ? 'supplier' : 'suppliers'} within entered quotes and terms.`
        : truncated
          ? `Bounded search stopped at ${statesEvaluated} of ${stateLimit} max states across ${supplierList.length} eligible suppliers; best result found is not guaranteed to be a global optimum.`
          : `Bounded heuristic search evaluated ${statesEvaluated} basket states across ${supplierList.length} suppliers ${heuristicCause}; best result found is not guaranteed to be a global optimum.`;

  const recommendationReason = buildRecommendationReason(
    objective,
    recommended,
    isTie,
    tiedAlternatives,
    completeBaskets,
    bestConsolidated,
    bestSplit,
    activeLines.length,
    unresolvedDemand,
    partialBaskets.length,
    completeCurrencies,
  );

  return {
    objective,
    asOfDate,
    activeLineCount: activeLines.length,
    alreadyCoveredLineIds,
    excludedLineIds,
    unresolvedDemand,
    excludedOffers,
    doubleCountGuards,
    completeBaskets,
    partialBaskets,
    bestConsolidated,
    bestSplit,
    recommended,
    isTie,
    tiedAlternatives,
    recommendationReason,
    searchMetadata: {
      exact,
      truncated,
      statesEvaluated,
      stateLimit,
      supplierCountConsidered: supplierList.length,
      disclosure,
    },
  };
}
