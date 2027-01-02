// Catalog-free procurement data model, fail-closed validation, quote assessment,
// and non-destructive state transitions for Shopping & Procurement Studio (#789).
// Keeps public catalog references strictly separated from private project quotes
// and never performs automatic currency or unit conversions.
import type { SupplierOffer } from '../hardware/supplier-schema.mjs';

export const PROCUREMENT_QUOTE_SOURCES = ['catalog-reference', 'private-quote'] as const;
export type ProcurementQuoteSource = (typeof PROCUREMENT_QUOTE_SOURCES)[number];

export const QUOTE_MATCH_STATUSES = [
  'exact-match',
  'unverified-substitute',
  'incompatible',
] as const;
export type QuoteMatchStatus = (typeof QUOTE_MATCH_STATUSES)[number];

export const QUOTE_AVAILABILITIES = [
  'in-stock',
  'backorder',
  'out-of-stock',
  'retired',
  'unverified',
] as const;
export type QuoteAvailability = (typeof QUOTE_AVAILABILITIES)[number];

export const ORDER_STATUSES = ['planned', 'ordered', 'partial', 'received', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PROCUREMENT_OBJECTIVES = ['lowest-cost', 'fewest-suppliers'] as const;
export type ProcurementObjective = (typeof PROCUREMENT_OBJECTIVES)[number];

export interface PriceBreak {
  readonly minPacks: number;
  readonly packPrice: number;
}

export interface ProcurementQuote {
  readonly id: string;
  readonly requirementId: string;
  readonly variantId?: string | null;
  readonly catalogOfferId?: string | null;
  readonly sourceKind: ProcurementQuoteSource;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly sku: string;
  readonly label: string;
  readonly url: string;
  readonly unit: string;
  readonly packQty: number;
  readonly currency: string;
  readonly packPrice: number | null;
  readonly priceBreaks?: readonly PriceBreak[];
  readonly minOrderPacks?: number | null;
  readonly maxAvailablePacks?: number | null;
  readonly quoteDate: string;
  readonly validUntil?: string | null;
  readonly availability: QuoteAvailability;
  readonly availabilityNote: string;
  readonly matchStatus: QuoteMatchStatus;
  readonly excluded: boolean;
  readonly notes: string;
}

export interface SupplierTerms {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly currency: string;
  readonly shipping: number | null;
  readonly freeShippingOver?: number | null;
  readonly minOrderSubtotal?: number | null;
  readonly discountAmount?: number | null;
  readonly discountPercent?: number | null;
  readonly taxRatePercent?: number | null;
  readonly taxIncludesShipping?: boolean;
  readonly notes: string;
}

export interface ProcurementOrder {
  readonly id: string;
  readonly requirementId: string;
  readonly variantId?: string | null;
  readonly quoteId?: string | null;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly sku: string;
  readonly unit: string;
  readonly packQty: number;
  readonly packsOrdered: number;
  readonly packsReceived: number;
  readonly packPriceAtOrder: number | null;
  readonly currency: string;
  readonly status: OrderStatus;
  readonly orderedOn: string;
  readonly receivedOn?: string | null;
  readonly orderRef: string;
  readonly notes: string;
}

export interface RequirementSelection {
  readonly requirementId: string;
  readonly acceptedQuoteId: string | null;
  readonly previousQuoteId?: string | null;
  readonly locked: boolean;
  readonly excluded: boolean;
  readonly acceptedRevision?: string | null;
  readonly acceptedUnit?: string | null;
  readonly acceptedQty?: number | null;
  readonly acceptedVariantId?: string | null;
}

export interface ProcurementState {
  readonly version: 1;
  readonly quotes: readonly ProcurementQuote[];
  readonly suppliers: readonly SupplierTerms[];
  readonly orders: readonly ProcurementOrder[];
  readonly selections: readonly RequirementSelection[];
  readonly contingencyPercent?: number | null;
  readonly objective?: ProcurementObjective;
  readonly asOfDate?: string | null;
}

export interface ProcurementDemandLine {
  readonly requirementId: string;
  readonly label: string;
  readonly category: string;
  readonly position: string;
  readonly variantId: string | null;
  readonly unit: string;
  readonly grossNeeded: number | null;
  readonly onHand: number;
  readonly kitSupplied: number;
  readonly committedUnits: number;
  readonly receivedUnits: number;
  readonly remainingToBuyUnits: number | null;
  readonly oversupplyUnits: number;
  readonly excluded: boolean;
  readonly acceptedQuoteId: string | null;
  readonly locked: boolean;
  readonly unknownReasons: readonly string[];
  readonly designValue: number | null;
  readonly designCurrency: string;
}

export type QuoteStatusReason =
  | 'eligible'
  | 'unknown-price'
  | 'confirmed-zero'
  | 'missing-currency'
  | 'missing-terms'
  | 'expired'
  | 'unavailable'
  | 'retired'
  | 'excluded'
  | 'incompatible-unit'
  | 'unverified-substitute'
  | 'incompatible-fit'
  | 'requirement-mismatch';

export interface QuoteAssessment {
  readonly quoteId: string;
  readonly eligibleForAutoCompare: boolean;
  readonly canDisplay: boolean;
  readonly isConfirmedZero: boolean;
  readonly isExpired: boolean;
  readonly reasons: readonly QuoteStatusReason[];
  readonly notes: readonly string[];
  readonly effectivePackPrice: (packs: number) => number | null;
}

export interface QuoteRequirementTarget {
  readonly requirementId: string;
  readonly unit: string;
  readonly variantId?: string | null | undefined;
}

export interface QuoteAssessOptions {
  readonly asOfDate?: string | null | undefined;
  readonly supplierTerms?: SupplierTerms | undefined;
}

export interface QuoteCompareOptions {
  readonly asOfDate?: string | null | undefined;
  readonly suppliers?: readonly SupplierTerms[] | undefined;
}

export interface SelectionSnapshot {
  readonly revision?: string | null | undefined;
  readonly unit?: string | null | undefined;
  readonly qty?: number | null | undefined;
  readonly variantId?: string | null | undefined;
  readonly locked?: boolean | undefined;
}

export interface CurrencyTotalEntry {
  readonly currency: string;
  readonly amount: number | null;
}

export interface CurrencyTotalsSummary {
  readonly byCurrency: Readonly<Record<string, number>>;
  readonly currencies: readonly string[];
  readonly hasMixedCurrencies: boolean;
  readonly hasUnknownAmounts: boolean;
  readonly singleCurrencyTotal: number | null;
  readonly singleCurrency: string | null;
}

const MAX_AMOUNT = 1e9;
const MAX_QTY = 1e9;
const MAX_PACKS = 1e7;
const MAX_QUOTES = 2048;
const MAX_SUPPLIERS = 512;
const MAX_ORDERS = 2048;
const MAX_SELECTIONS = 2048;
const MAX_PRICE_BREAKS = 32;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const FORBIDDEN_TEXT_CHARS =
  /[\p{Cc}\u2028\u2029\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069<>]/u;
const FORBIDDEN_URL_CHARS =
  /[\s\p{Cc}\u2028\u2029\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069<>\\"`]/u;
const HTTP_AUTHORITY_PATTERN = /^https?:\/\/([^/?#]+)/i;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const keySet = (names: string): ReadonlySet<string> => new Set(names.split(' '));
const PRICE_BREAK_KEYS = keySet('minPacks packPrice');
const QUOTE_KEYS = keySet(
  'id requirementId variantId catalogOfferId sourceKind supplierId supplierName sku label url unit packQty currency packPrice priceBreaks minOrderPacks maxAvailablePacks quoteDate validUntil availability availabilityNote matchStatus excluded notes',
);
const SUPPLIER_KEYS = keySet(
  'supplierId supplierName currency shipping freeShippingOver minOrderSubtotal discountAmount discountPercent taxRatePercent taxIncludesShipping notes',
);
const ORDER_KEYS = keySet(
  'id requirementId variantId quoteId supplierId supplierName sku unit packQty packsOrdered packsReceived packPriceAtOrder currency status orderedOn receivedOn orderRef notes',
);
const SELECTION_KEYS = keySet(
  'requirementId acceptedQuoteId previousQuoteId locked excluded acceptedRevision acceptedUnit acceptedQty acceptedVariantId',
);
const STATE_KEYS = keySet(
  'version quotes suppliers orders selections contingencyPercent objective asOfDate',
);

const UNIT_GROUPS: readonly (readonly [string, string])[] = [
  ['each', 'ea ea. pc pcs piece pieces unit units'],
  ['ft', 'ft. foot feet'],
  ['in', 'in. inch inches'],
  ['mm', 'millimeter millimeters millimetre millimetres'],
  ['cm', 'centimeter centimeters'],
  ['m', 'meter meters metre metres'],
  ['ft²', 'ft2 sqft'],
  ['in²', 'in2 sqin'],
  ['m²', 'm2 sqm'],
  ['sheet', 'sheets'],
  ['g', 'gram grams'],
  ['kg', 'kilogram kilograms'],
  ['oz', 'ounce ounces'],
  ['lb', 'lbs pound pounds'],
  ['kit', 'kits'],
  ['set', 'sets'],
  ['pair', 'pairs'],
  ['roll', 'rolls'],
  ['spool', 'spools'],
  ['pack', 'packs'],
  ['board', 'boards'],
  ['switch', 'switches'],
  ['harness', 'harnesses'],
  ['cable', 'cables'],
];

const UNIT_ALIASES = new Map<string, string>([
  ['sq ft', 'ft²'],
  ['sq. ft.', 'ft²'],
  ['sq in', 'in²'],
  ['sq m', 'm²'],
]);
for (const [canonical, aliases] of UNIT_GROUPS) {
  UNIT_ALIASES.set(canonical, canonical);
  for (const alias of aliases.split(' ')) {
    UNIT_ALIASES.set(alias, canonical);
  }
}

const DISCRETE_SINGLE_OFFER_UNITS = keySet('each pack board switch harness cable');

type FieldMap = ReadonlyMap<string, unknown>;

// Plain, data-only record reader; inspects property descriptors directly so
// hostile getters are never invoked and prototype keys are rejected fail-closed.
function readPlainRecord(raw: unknown, allowedKeys: ReadonlySet<string>, label: string): FieldMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid ${label}: expected a plain object.`);
  }
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error(`Invalid ${label}: unsupported object prototype.`);
  }
  const out = new Map<string, unknown>();
  for (const key of Reflect.ownKeys(raw)) {
    if (typeof key !== 'string' || FORBIDDEN_OBJECT_KEYS.has(key) || !allowedKeys.has(key)) {
      throw new Error(`Invalid ${label}: unsupported property "${String(key)}".`);
    }
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      throw new Error(`Invalid ${label}: property "${key}" must be a plain value.`);
    }
    out.set(key, desc.value);
  }
  return out;
}

function readPlainArray(raw: unknown, maxItems: number, label: string): unknown[] {
  if (
    !Array.isArray(raw) ||
    Object.getPrototypeOf(raw) !== Array.prototype ||
    raw.length > maxItems ||
    Reflect.ownKeys(raw).length !== raw.length + 1
  ) {
    throw new Error(`Invalid ${label}: expected a dense array of up to ${maxItems} entries.`);
  }
  const values: unknown[] = [];
  for (let i = 0; i < raw.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(raw, String(i));
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      throw new Error(`Invalid ${label}[${i}]: entry must be a plain value.`);
    }
    values.push(desc.value);
  }
  return values;
}

function readSafeText(raw: unknown, maxLen: number, label: string, allowEmpty = false): string {
  if (typeof raw !== 'string' || raw.length > maxLen || FORBIDDEN_TEXT_CHARS.test(raw)) {
    throw new Error(`Invalid ${label}: unsafe or oversized text.`);
  }
  const trimmed = raw.trim();
  if (!allowEmpty && trimmed.length === 0) {
    throw new Error(`Invalid ${label}: must not be empty.`);
  }
  return trimmed;
}

const textField = (r: FieldMap, k: string, max: number, lbl: string, empty = false): string =>
  readSafeText(r.get(k), max, `${lbl}.${k}`, empty);

function optNullText(r: FieldMap, k: string, max: number, lbl: string): string | null | undefined {
  const val = r.get(k);
  return val === undefined
    ? undefined
    : val === null
      ? null
      : readSafeText(val, max, `${lbl}.${k}`);
}

function readEnum<T extends string>(raw: unknown, allowed: readonly T[], label: string): T {
  const match = allowed.find((item) => item === raw);
  if (match === undefined) throw new Error(`Invalid ${label}: unsupported value.`);
  return match;
}

function readBoolean(raw: unknown, label: string): boolean {
  if (typeof raw !== 'boolean') throw new Error(`Invalid ${label}: expected a boolean.`);
  return raw;
}

function readFinite(
  raw: unknown,
  min: number,
  max: number,
  label: string,
  positive = false,
): number {
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    raw > max ||
    (positive ? raw <= min : raw < min)
  ) {
    throw new Error(`Invalid ${label}: out-of-range number.`);
  }
  return raw === 0 ? 0 : raw;
}

function readInt(raw: unknown, min: number, max: number, label: string): number {
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < min || raw > max) {
    throw new Error(`Invalid ${label}: expected a whole number in [${min}, ${max}].`);
  }
  return raw === 0 ? 0 : raw;
}

function readNullNum(raw: unknown, min: number, max: number, label: string): number | null {
  return raw === null ? null : readFinite(raw, min, max, label);
}

function optNullNum(
  r: FieldMap,
  k: string,
  min: number,
  max: number,
  lbl: string,
): number | null | undefined {
  const val = r.get(k);
  return val === undefined ? undefined : readNullNum(val, min, max, `${lbl}.${k}`);
}

function optNullInt(
  r: FieldMap,
  k: string,
  min: number,
  max: number,
  lbl: string,
): number | null | undefined {
  const val = r.get(k);
  return val === undefined
    ? undefined
    : val === null
      ? null
      : readInt(val, min, max, `${lbl}.${k}`);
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

function readIsoDate(raw: unknown, label: string, allowEmpty = false): string {
  if (typeof raw !== 'string') throw new Error(`Invalid ${label}: expected YYYY-MM-DD.`);
  if (allowEmpty && raw === '') return '';
  if (!isValidIsoDate(raw)) throw new Error(`Invalid ${label}: not a valid calendar date.`);
  return raw;
}

function optNullDate(r: FieldMap, k: string, lbl: string): string | null | undefined {
  const val = r.get(k);
  return val === undefined ? undefined : val === null ? null : readIsoDate(val, `${lbl}.${k}`);
}

function readCurrency(raw: unknown, label: string): string {
  if (typeof raw !== 'string' || (raw !== '' && !ISO_CURRENCY_PATTERN.test(raw))) {
    throw new Error(`Invalid ${label}: expected empty string or 3-letter uppercase currency code.`);
  }
  return raw;
}

export function isSafeProcurementUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return false;
  if (FORBIDDEN_URL_CHARS.test(raw)) return false;
  const rawAuthority = HTTP_AUTHORITY_PATTERN.exec(raw)?.[1] ?? '';
  if (!rawAuthority || rawAuthority.includes('@')) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  return (
    (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
    parsed.hostname.length > 0 &&
    parsed.username === '' &&
    parsed.password === ''
  );
}

function readProcurementUrl(raw: unknown, label: string): string {
  if (typeof raw !== 'string') throw new Error(`Invalid ${label}: expected a URL string.`);
  if (raw === '') return '';
  if (!isSafeProcurementUrl(raw)) {
    throw new Error(`Invalid ${label}: use a safe http:// or https:// URL without credentials.`);
  }
  return raw;
}

function validatePriceBreaks(raw: unknown, label: string): readonly PriceBreak[] {
  const entries = readPlainArray(raw, MAX_PRICE_BREAKS, label);
  const breaks: PriceBreak[] = [];
  let previousMinPacks = 0;
  for (let i = 0; i < entries.length; i++) {
    const entryLabel = `${label}[${i}]`;
    const r = readPlainRecord(entries[i], PRICE_BREAK_KEYS, entryLabel);
    const minPacks = readInt(r.get('minPacks'), 1, MAX_PACKS, `${entryLabel}.minPacks`);
    if (minPacks <= previousMinPacks) {
      throw new Error(`Invalid ${entryLabel}.minPacks: breaks must strictly increase.`);
    }
    const packPrice = readFinite(r.get('packPrice'), 0, MAX_AMOUNT, `${entryLabel}.packPrice`);
    previousMinPacks = minPacks;
    breaks.push({ minPacks, packPrice });
  }
  return breaks;
}

function ensureUnique<T>(items: readonly T[], keyOf: (item: T) => string, label: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) throw new Error(`Duplicate ${label} identifier "${key}".`);
    seen.add(key);
  }
}

export function normalizeUnit(unit: string): string {
  const collapsed = unit.trim().toLowerCase().replace(/\s+/g, ' ');
  return collapsed ? (UNIT_ALIASES.get(collapsed) ?? collapsed) : '';
}

export function unitsCompatible(a: string, b: string): boolean {
  const left = normalizeUnit(a);
  const right = normalizeUnit(b);
  return left.length > 0 && left === right;
}

export function roundCurrency(n: number): number {
  if (!Number.isFinite(n)) throw new RangeError('Currency amount must be a finite number.');
  const absScaled = Number((Math.abs(n) * 100).toPrecision(15));
  const rounded = (Math.sign(n) * Math.round(absScaled)) / 100;
  return rounded === 0 ? 0 : rounded;
}

export function validateProcurementQuote(raw: unknown): ProcurementQuote {
  const lbl = 'quote';
  const r = readPlainRecord(raw, QUOTE_KEYS, lbl);
  const variantId = optNullText(r, 'variantId', 128, lbl);
  const catalogOfferId = optNullText(r, 'catalogOfferId', 128, lbl);
  const rawBreaks = r.get('priceBreaks');
  const priceBreaks =
    rawBreaks !== undefined ? validatePriceBreaks(rawBreaks, `${lbl}.priceBreaks`) : undefined;
  const minOrderPacks = optNullInt(r, 'minOrderPacks', 1, MAX_PACKS, lbl);
  const maxAvailablePacks = optNullInt(r, 'maxAvailablePacks', 0, MAX_PACKS, lbl);
  const validUntil = optNullDate(r, 'validUntil', lbl);

  return {
    id: textField(r, 'id', 256, lbl),
    requirementId: textField(r, 'requirementId', 256, lbl),
    ...(variantId !== undefined ? { variantId } : {}),
    ...(catalogOfferId !== undefined ? { catalogOfferId } : {}),
    sourceKind: readEnum(r.get('sourceKind'), PROCUREMENT_QUOTE_SOURCES, `${lbl}.sourceKind`),
    supplierId: textField(r, 'supplierId', 128, lbl),
    supplierName: textField(r, 'supplierName', 240, lbl),
    sku: textField(r, 'sku', 128, lbl, true),
    label: textField(r, 'label', 256, lbl),
    url: readProcurementUrl(r.get('url'), `${lbl}.url`),
    unit: textField(r, 'unit', 32, lbl),
    packQty: readFinite(r.get('packQty'), 0, MAX_QTY, `${lbl}.packQty`, true),
    currency: readCurrency(r.get('currency'), `${lbl}.currency`),
    packPrice: readNullNum(r.get('packPrice'), 0, MAX_AMOUNT, `${lbl}.packPrice`),
    ...(priceBreaks !== undefined ? { priceBreaks } : {}),
    ...(minOrderPacks !== undefined ? { minOrderPacks } : {}),
    ...(maxAvailablePacks !== undefined ? { maxAvailablePacks } : {}),
    quoteDate: readIsoDate(r.get('quoteDate'), `${lbl}.quoteDate`, true),
    ...(validUntil !== undefined ? { validUntil } : {}),
    availability: readEnum(r.get('availability'), QUOTE_AVAILABILITIES, `${lbl}.availability`),
    availabilityNote: textField(r, 'availabilityNote', 512, lbl, true),
    matchStatus: readEnum(r.get('matchStatus'), QUOTE_MATCH_STATUSES, `${lbl}.matchStatus`),
    excluded: readBoolean(r.get('excluded'), `${lbl}.excluded`),
    notes: textField(r, 'notes', 1024, lbl, true),
  };
}

export function validateSupplierTerms(raw: unknown): SupplierTerms {
  const lbl = 'supplier';
  const r = readPlainRecord(raw, SUPPLIER_KEYS, lbl);
  const freeShippingOver = optNullNum(r, 'freeShippingOver', 0, MAX_AMOUNT, lbl);
  const minOrderSubtotal = optNullNum(r, 'minOrderSubtotal', 0, MAX_AMOUNT, lbl);
  const discountAmount = optNullNum(r, 'discountAmount', 0, MAX_AMOUNT, lbl);
  const discountPercent = optNullNum(r, 'discountPercent', 0, 100, lbl);
  const taxRatePercent = optNullNum(r, 'taxRatePercent', 0, 100, lbl);
  const rawTaxShip = r.get('taxIncludesShipping');
  const taxIncludesShipping =
    rawTaxShip !== undefined ? readBoolean(rawTaxShip, `${lbl}.taxIncludesShipping`) : undefined;

  return {
    supplierId: textField(r, 'supplierId', 128, lbl),
    supplierName: textField(r, 'supplierName', 240, lbl),
    currency: readCurrency(r.get('currency'), `${lbl}.currency`),
    shipping: readNullNum(r.get('shipping'), 0, MAX_AMOUNT, `${lbl}.shipping`),
    ...(freeShippingOver !== undefined ? { freeShippingOver } : {}),
    ...(minOrderSubtotal !== undefined ? { minOrderSubtotal } : {}),
    ...(discountAmount !== undefined ? { discountAmount } : {}),
    ...(discountPercent !== undefined ? { discountPercent } : {}),
    ...(taxRatePercent !== undefined ? { taxRatePercent } : {}),
    ...(taxIncludesShipping !== undefined ? { taxIncludesShipping } : {}),
    notes: textField(r, 'notes', 1024, lbl, true),
  };
}

export function validateProcurementOrder(raw: unknown): ProcurementOrder {
  const lbl = 'order';
  const r = readPlainRecord(raw, ORDER_KEYS, lbl);
  const variantId = optNullText(r, 'variantId', 128, lbl);
  const quoteId = optNullText(r, 'quoteId', 256, lbl);
  const packsOrdered = readInt(r.get('packsOrdered'), 1, MAX_PACKS, `${lbl}.packsOrdered`);
  const packsReceived = readInt(r.get('packsReceived'), 0, packsOrdered, `${lbl}.packsReceived`);
  const status = readEnum(r.get('status'), ORDER_STATUSES, `${lbl}.status`);
  if (
    ((status === 'planned' || status === 'ordered') && packsReceived !== 0) ||
    (status === 'partial' && (packsReceived === 0 || packsReceived === packsOrdered)) ||
    (status === 'received' && packsReceived === 0)
  ) {
    throw new Error(
      `Invalid ${lbl}: status "${status}" is inconsistent with packsReceived=${packsReceived} of ${packsOrdered}.`,
    );
  }
  const receivedOn = optNullDate(r, 'receivedOn', lbl);

  return {
    id: textField(r, 'id', 256, lbl),
    requirementId: textField(r, 'requirementId', 256, lbl),
    ...(variantId !== undefined ? { variantId } : {}),
    ...(quoteId !== undefined ? { quoteId } : {}),
    supplierId: textField(r, 'supplierId', 128, lbl),
    supplierName: textField(r, 'supplierName', 240, lbl),
    sku: textField(r, 'sku', 128, lbl, true),
    unit: textField(r, 'unit', 32, lbl),
    packQty: readFinite(r.get('packQty'), 0, MAX_QTY, `${lbl}.packQty`, true),
    packsOrdered,
    packsReceived,
    packPriceAtOrder: readNullNum(
      r.get('packPriceAtOrder'),
      0,
      MAX_AMOUNT,
      `${lbl}.packPriceAtOrder`,
    ),
    currency: readCurrency(r.get('currency'), `${lbl}.currency`),
    status,
    orderedOn: readIsoDate(r.get('orderedOn'), `${lbl}.orderedOn`, true),
    ...(receivedOn !== undefined ? { receivedOn } : {}),
    orderRef: textField(r, 'orderRef', 128, lbl, true),
    notes: textField(r, 'notes', 1024, lbl, true),
  };
}

export function validateRequirementSelection(raw: unknown): RequirementSelection {
  const lbl = 'selection';
  const r = readPlainRecord(raw, SELECTION_KEYS, lbl);
  const rawAccepted = r.get('acceptedQuoteId');
  const acceptedQuoteId =
    rawAccepted === null ? null : readSafeText(rawAccepted, 256, `${lbl}.acceptedQuoteId`);
  const previousQuoteId = optNullText(r, 'previousQuoteId', 256, lbl);
  const acceptedRevision = optNullText(r, 'acceptedRevision', 64, lbl);
  const acceptedUnit = optNullText(r, 'acceptedUnit', 32, lbl);
  const acceptedQty = optNullNum(r, 'acceptedQty', 0, MAX_QTY, lbl);
  const acceptedVariantId = optNullText(r, 'acceptedVariantId', 128, lbl);

  return {
    requirementId: textField(r, 'requirementId', 256, lbl),
    acceptedQuoteId,
    ...(previousQuoteId !== undefined ? { previousQuoteId } : {}),
    locked: readBoolean(r.get('locked'), `${lbl}.locked`),
    excluded: readBoolean(r.get('excluded'), `${lbl}.excluded`),
    ...(acceptedRevision !== undefined ? { acceptedRevision } : {}),
    ...(acceptedUnit !== undefined ? { acceptedUnit } : {}),
    ...(acceptedQty !== undefined ? { acceptedQty } : {}),
    ...(acceptedVariantId !== undefined ? { acceptedVariantId } : {}),
  };
}

export function emptyProcurementState(): ProcurementState {
  return { version: 1, quotes: [], suppliers: [], orders: [], selections: [] };
}

export function validateProcurementState(raw: unknown): ProcurementState {
  const lbl = 'procurement';
  const r = readPlainRecord(raw, STATE_KEYS, lbl);
  if (r.get('version') !== 1) throw new Error('Invalid procurement state: unsupported version.');

  const quotes = readPlainArray(r.get('quotes'), MAX_QUOTES, `${lbl}.quotes`).map((item) =>
    validateProcurementQuote(item),
  );
  ensureUnique(quotes, (q) => q.id, 'quote');

  const suppliers = readPlainArray(r.get('suppliers'), MAX_SUPPLIERS, `${lbl}.suppliers`).map(
    (item) => validateSupplierTerms(item),
  );
  ensureUnique(suppliers, (s) => s.supplierId, 'supplier');

  const orders = readPlainArray(r.get('orders'), MAX_ORDERS, `${lbl}.orders`).map((item) =>
    validateProcurementOrder(item),
  );
  ensureUnique(orders, (o) => o.id, 'order');

  const selections = readPlainArray(r.get('selections'), MAX_SELECTIONS, `${lbl}.selections`).map(
    (item) => validateRequirementSelection(item),
  );
  ensureUnique(selections, (s) => s.requirementId, 'selection');

  const contingencyPercent = optNullNum(r, 'contingencyPercent', 0, 100, lbl);
  const rawObjective = r.get('objective');
  const objective =
    rawObjective !== undefined
      ? readEnum(rawObjective, PROCUREMENT_OBJECTIVES, `${lbl}.objective`)
      : undefined;
  const asOfDate = optNullDate(r, 'asOfDate', lbl);

  return {
    version: 1,
    quotes,
    suppliers,
    orders,
    selections,
    ...(contingencyPercent !== undefined ? { contingencyPercent } : {}),
    ...(objective !== undefined ? { objective } : {}),
    ...(asOfDate !== undefined ? { asOfDate } : {}),
  };
}

export function redactProcurementForShare(
  state: ProcurementState | undefined,
  includePrivateCosts: boolean,
): ProcurementState | undefined {
  if (!includePrivateCosts || state === undefined) return undefined;
  return validateProcurementState(state);
}

function shortHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function allocateNonCollidingId(baseId: string, existingIds: ReadonlySet<string>): string {
  const safeBase = baseId.slice(0, 240);
  if (!existingIds.has(safeBase)) return safeBase;
  for (let suffix = 2; suffix <= MAX_QUOTES + 2; suffix++) {
    const candidate = `${safeBase}-${suffix}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  throw new Error('Could not allocate a unique quote identifier.');
}

function mapCatalogAvailability(offer: SupplierOffer): QuoteAvailability {
  if (offer.availability === 'discontinued' || offer.matchStatus === 'discontinued') {
    return 'retired';
  }
  if (offer.availability === 'sold-out' || offer.matchStatus === 'unavailable') {
    return 'out-of-stock';
  }
  return offer.availability === 'in-stock' ? 'in-stock' : 'unverified';
}

function mapCatalogMatchStatus(offer: SupplierOffer): QuoteMatchStatus {
  if (offer.matchStatus === 'exact-match') return 'exact-match';
  if (offer.matchStatus === 'variant-conflict') return 'incompatible';
  return 'unverified-substitute';
}

const CATALOG_AVAILABILITY_NOTES: Readonly<Record<QuoteAvailability, string>> = {
  retired: 'Catalog listing marked discontinued; verify replacement before ordering.',
  'out-of-stock': 'Catalog listing marked sold out; verify live stock with seller.',
  'in-stock': 'Catalog reference reviewed in stock; verify live price and stock with seller.',
  backorder: 'Catalog listing on backorder; verify lead time with seller.',
  unverified: 'Catalog availability unverified; confirm stock and price with seller.',
};

export function importCatalogOfferAsQuote(
  offer: SupplierOffer,
  requirementId: string,
  unit: string,
  existing?: readonly ProcurementQuote[],
): ProcurementQuote {
  const reqId = readSafeText(requirementId, 256, 'requirementId');
  const reqUnit = normalizeUnit(readSafeText(unit, 32, 'unit'));
  const offerUnit = normalizeUnit(readSafeText(offer.packUnit, 32, 'offer.packUnit'));
  const resolvedUnit =
    offerUnit === reqUnit
      ? reqUnit
      : reqUnit === 'each' && DISCRETE_SINGLE_OFFER_UNITS.has(offerUnit)
        ? 'each'
        : offerUnit;

  const existingIds = new Set((existing ?? []).map((q) => q.id));
  const offerIdSafe = readSafeText(offer.id, 128, 'offer.id');
  const id = allocateNonCollidingId(`cat:${offerIdSafe}:${shortHash(reqId)}`, existingIds);
  const availability = mapCatalogAvailability(offer);
  const rawNotes = offer.notes ?? '';

  return validateProcurementQuote({
    id,
    requirementId: reqId,
    variantId: offer.variantId,
    catalogOfferId: offerIdSafe,
    sourceKind: 'catalog-reference',
    supplierId: offer.sellerId,
    supplierName: offer.sellerName,
    sku: offer.sku ?? '',
    label: offer.title,
    url: offer.url,
    unit: resolvedUnit,
    packQty: offer.packQty,
    currency: '',
    packPrice: null,
    quoteDate: offer.reviewedOn,
    availability,
    availabilityNote: CATALOG_AVAILABILITY_NOTES[availability],
    matchStatus: mapCatalogMatchStatus(offer),
    excluded: false,
    notes: rawNotes.length > 1024 ? rawNotes.slice(0, 1024) : rawNotes,
  });
}

function makeEffectivePackPrice(quote: ProcurementQuote): (packs: number) => number | null {
  const { packPrice: basePrice, priceBreaks: breaks } = quote;
  return (packs: number): number | null => {
    if (!Number.isFinite(packs) || packs <= 0 || basePrice === null) return null;
    let price = basePrice;
    if (breaks) {
      for (const tier of breaks) {
        if (packs >= tier.minPacks) price = tier.packPrice;
      }
    }
    return price;
  };
}

export function assessQuoteForRequirement(
  quote: ProcurementQuote,
  requirement: QuoteRequirementTarget,
  options?: QuoteAssessOptions,
): QuoteAssessment {
  const asOfDate =
    options?.asOfDate != null ? readIsoDate(options.asOfDate, 'asOfDate', false) : null;
  const validUntil =
    quote.validUntil != null ? readIsoDate(quote.validUntil, 'quote.validUntil', false) : null;

  const reasons: QuoteStatusReason[] = [];
  const notes: string[] = [];
  let blocked = false;
  let canDisplay = true;

  const add = (reason: QuoteStatusReason, note: string, block: boolean): void => {
    reasons.push(reason);
    notes.push(note);
    if (block) blocked = true;
  };

  if (quote.requirementId !== requirement.requirementId) {
    add(
      'requirement-mismatch',
      `Quote targets "${quote.requirementId}" instead of "${requirement.requirementId}".`,
      true,
    );
    canDisplay = false;
  }

  if (!unitsCompatible(quote.unit, requirement.unit)) {
    add(
      'incompatible-unit',
      `Quote unit "${quote.unit}" is incompatible with required unit "${requirement.unit}".`,
      true,
    );
  }

  if (quote.matchStatus === 'incompatible') {
    add('incompatible-fit', 'Offer is marked incompatible with the required variant.', true);
  } else if (quote.matchStatus === 'unverified-substitute') {
    add(
      'unverified-substitute',
      'Offer is an unverified substitute and is held out of automatic comparison.',
      true,
    );
  } else if (
    requirement.variantId &&
    quote.variantId &&
    quote.variantId !== requirement.variantId
  ) {
    add(
      'incompatible-fit',
      `Quote variant "${quote.variantId}" does not match required variant "${requirement.variantId}".`,
      true,
    );
  }

  if (quote.excluded) add('excluded', 'Quote is excluded from automatic comparison.', true);

  if (quote.availability === 'retired') {
    add('retired', 'Offer is retired or discontinued.', true);
  } else if (quote.availability === 'out-of-stock' || quote.maxAvailablePacks === 0) {
    add('unavailable', 'Offer is out of stock or unavailable.', true);
  } else if (quote.availability === 'backorder') {
    notes.push('Offer is on backorder; confirm lead time before ordering.');
  } else if (quote.availability === 'unverified') {
    notes.push('Offer stock availability has not been verified.');
  }

  const isExpired = asOfDate !== null && validUntil !== null && validUntil < asOfDate;
  if (asOfDate !== null && validUntil !== null && validUntil < asOfDate) {
    add('expired', `Quote expired on ${validUntil} (as of ${asOfDate}).`, true);
  }

  const isConfirmedZero = quote.packPrice === 0;
  if (quote.packPrice === null) {
    add('unknown-price', 'Pack price is unknown and cannot be assumed to be zero.', true);
  } else if (isConfirmedZero) {
    add('confirmed-zero', 'Pack price is explicitly confirmed as zero.', false);
  }

  if (quote.currency === '') add('missing-currency', 'Quote currency is missing.', true);

  const terms = options?.supplierTerms;
  if (terms?.supplierId !== quote.supplierId) {
    add('missing-terms', 'Supplier terms are missing; shipping cannot be assumed zero.', false);
  } else if (terms.shipping === null) {
    add('missing-terms', 'Supplier shipping cost is unknown and cannot be assumed zero.', false);
  } else if (terms.currency === '') {
    add('missing-terms', 'Supplier terms currency is missing.', false);
  } else if (quote.currency !== '' && terms.currency !== quote.currency) {
    add(
      'missing-terms',
      `Supplier terms currency "${terms.currency}" does not match quote currency "${quote.currency}".`,
      false,
    );
  }

  const eligibleForAutoCompare = !blocked;
  if (eligibleForAutoCompare) reasons.unshift('eligible');

  return {
    quoteId: quote.id,
    eligibleForAutoCompare,
    canDisplay,
    isConfirmedZero,
    isExpired,
    reasons,
    notes,
    effectivePackPrice: makeEffectivePackPrice(quote),
  };
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareQuotesForRequirement(
  quotes: readonly ProcurementQuote[],
  requirement: QuoteRequirementTarget,
  options?: QuoteCompareOptions,
): readonly QuoteAssessment[] {
  const asOfDate =
    options?.asOfDate != null ? readIsoDate(options.asOfDate, 'asOfDate', false) : null;
  const suppliersById = new Map<string, SupplierTerms>();
  for (const supplier of options?.suppliers ?? []) {
    suppliersById.set(supplier.supplierId, supplier);
  }

  const pairs: { readonly quote: ProcurementQuote; readonly assessment: QuoteAssessment }[] = [];
  for (const quote of quotes) {
    if (quote.requirementId !== requirement.requirementId) continue;
    pairs.push({
      quote,
      assessment: assessQuoteForRequirement(quote, requirement, {
        asOfDate,
        supplierTerms: suppliersById.get(quote.supplierId),
      }),
    });
  }

  pairs.sort((a, b) => {
    if (a.assessment.eligibleForAutoCompare !== b.assessment.eligibleForAutoCompare) {
      return a.assessment.eligibleForAutoCompare ? -1 : 1;
    }
    if (a.assessment.eligibleForAutoCompare) {
      const aMissing = a.assessment.reasons.includes('missing-terms');
      const bMissing = b.assessment.reasons.includes('missing-terms');
      if (aMissing !== bMissing) return aMissing ? 1 : -1;

      const curCmp = compareLex(a.quote.currency, b.quote.currency);
      if (curCmp !== 0) return curCmp;

      const aPack = a.assessment.effectivePackPrice(1) ?? Infinity;
      const bPack = b.assessment.effectivePackPrice(1) ?? Infinity;
      const aUnit = aPack / a.quote.packQty;
      const bUnit = bPack / b.quote.packQty;
      if (aUnit !== bUnit) return aUnit - bUnit;

      if (aPack !== bPack) return aPack - bPack;

      if (a.quote.packQty !== b.quote.packQty) return a.quote.packQty - b.quote.packQty;
    } else {
      if (a.quote.excluded !== b.quote.excluded) return a.quote.excluded ? 1 : -1;
      const aRetired = a.quote.availability === 'retired';
      const bRetired = b.quote.availability === 'retired';
      if (aRetired !== bRetired) return aRetired ? 1 : -1;
    }
    return compareLex(a.quote.supplierId, b.quote.supplierId) || compareLex(a.quote.id, b.quote.id);
  });

  return pairs.map((entry) => entry.assessment);
}

export function selectQuoteForRequirement(
  state: ProcurementState,
  requirementId: string,
  quoteId: string | null,
  snapshot?: SelectionSnapshot,
): ProcurementState {
  const reqId = readSafeText(requirementId, 256, 'requirementId');
  if (quoteId !== null) {
    const target = state.quotes.find((q) => q.id === quoteId);
    if (target?.requirementId !== reqId) {
      throw new Error(`Quote "${quoteId}" does not belong to requirement "${reqId}".`);
    }
  }

  const existing = state.selections.find((s) => s.requirementId === reqId);
  const unchangedQuote = existing?.acceptedQuoteId === quoteId;
  const previousQuoteId = unchangedQuote
    ? existing.previousQuoteId
    : existing !== undefined
      ? existing.acceptedQuoteId
      : null;

  const snap = <T,>(hasKey: boolean, nextVal: T, prevVal: T): T | undefined =>
    hasKey ? nextVal : unchangedQuote ? prevVal : undefined;

  const acceptedRevision = snap(
    snapshot !== undefined && 'revision' in snapshot,
    snapshot?.revision,
    existing?.acceptedRevision,
  );
  const acceptedUnit = snap(
    snapshot !== undefined && 'unit' in snapshot,
    snapshot?.unit,
    existing?.acceptedUnit,
  );
  const acceptedQty = snap(
    snapshot !== undefined && 'qty' in snapshot,
    snapshot?.qty,
    existing?.acceptedQty,
  );
  const acceptedVariantId = snap(
    snapshot !== undefined && 'variantId' in snapshot,
    snapshot?.variantId,
    existing?.acceptedVariantId,
  );

  const updated = validateRequirementSelection({
    requirementId: reqId,
    acceptedQuoteId: quoteId,
    ...(previousQuoteId !== undefined ? { previousQuoteId } : {}),
    locked: snapshot?.locked ?? existing?.locked ?? false,
    excluded: existing?.excluded ?? false,
    ...(acceptedRevision !== undefined ? { acceptedRevision } : {}),
    ...(acceptedUnit !== undefined ? { acceptedUnit } : {}),
    ...(acceptedQty !== undefined ? { acceptedQty } : {}),
    ...(acceptedVariantId !== undefined ? { acceptedVariantId } : {}),
  });

  const selections = existing
    ? state.selections.map((s) => (s.requirementId === reqId ? updated : s))
    : [...state.selections, updated];

  return validateProcurementState({ ...state, selections });
}

export function restorePreviousSelection(
  state: ProcurementState,
  requirementId: string,
): ProcurementState {
  const reqId = readSafeText(requirementId, 256, 'requirementId');
  const existing = state.selections.find((s) => s.requirementId === reqId);
  if (existing?.previousQuoteId === undefined) return state;

  const targetQuoteId = existing.previousQuoteId;
  if (targetQuoteId !== null) {
    const target = state.quotes.find((q) => q.id === targetQuoteId);
    if (target?.requirementId !== reqId) {
      throw new Error(`Previous quote "${targetQuoteId}" is no longer available for "${reqId}".`);
    }
  }
  const restored = validateRequirementSelection({
    ...existing,
    acceptedQuoteId: targetQuoteId,
    previousQuoteId: existing.acceptedQuoteId,
  });
  const selections = state.selections.map((s) => (s.requirementId === reqId ? restored : s));
  return validateProcurementState({ ...state, selections });
}

export function setQuoteExcluded(
  state: ProcurementState,
  quoteId: string,
  excluded: boolean,
): ProcurementState {
  const targetId = readSafeText(quoteId, 256, 'quoteId');
  const target = state.quotes.find((q) => q.id === targetId);
  if (!target) throw new Error(`Quote "${targetId}" was not found.`);
  if (target.excluded === excluded) return state;
  const quotes = state.quotes.map((q) => (q.id === targetId ? { ...q, excluded } : q));
  return validateProcurementState({ ...state, quotes });
}

export function addCatalogQuoteNonDestructively(
  state: ProcurementState,
  quote: ProcurementQuote,
): ProcurementState {
  const validQuote = validateProcurementQuote(quote);
  if (validQuote.sourceKind !== 'catalog-reference') {
    throw new Error('Only catalog-reference quotes may be ingested via catalog refresh.');
  }

  const matchIndex = state.quotes.findIndex(
    (existing) =>
      existing.sourceKind === 'catalog-reference' &&
      existing.requirementId === validQuote.requirementId &&
      (existing.id === validQuote.id ||
        (validQuote.catalogOfferId != null &&
          existing.catalogOfferId === validQuote.catalogOfferId)),
  );

  if (matchIndex >= 0) {
    const existing = state.quotes[matchIndex];
    if (!existing) throw new Error('Matching catalog quote disappeared during update.');
    const priceBreaks = existing.priceBreaks ?? validQuote.priceBreaks;
    const minOrderPacks = existing.minOrderPacks ?? validQuote.minOrderPacks;
    const maxAvailablePacks = existing.maxAvailablePacks ?? validQuote.maxAvailablePacks;
    const validUntil = existing.validUntil ?? validQuote.validUntil;
    const hasBuilderTerms =
      existing.packPrice !== null ||
      existing.currency !== '' ||
      (existing.priceBreaks?.length ?? 0) > 0 ||
      existing.minOrderPacks != null ||
      existing.maxAvailablePacks != null ||
      existing.validUntil != null;
    const merged = validateProcurementQuote({
      ...validQuote,
      id: existing.id,
      excluded: existing.excluded || validQuote.excluded,
      currency: existing.currency || validQuote.currency,
      packPrice: existing.packPrice ?? validQuote.packPrice,
      ...(priceBreaks !== undefined ? { priceBreaks } : {}),
      ...(minOrderPacks !== undefined ? { minOrderPacks } : {}),
      ...(maxAvailablePacks !== undefined ? { maxAvailablePacks } : {}),
      quoteDate:
        existing.packPrice !== null || (existing.quoteDate !== '' && hasBuilderTerms)
          ? existing.quoteDate
          : validQuote.quoteDate,
      ...(validUntil !== undefined ? { validUntil } : {}),
      notes: existing.notes || validQuote.notes,
    });
    const quotes = state.quotes.map((q, idx) => (idx === matchIndex ? merged : q));
    return validateProcurementState({ ...state, quotes });
  }

  const existingIds = new Set(state.quotes.map((q) => q.id));
  const id = allocateNonCollidingId(validQuote.id, existingIds);
  const appended =
    id === validQuote.id ? validQuote : validateProcurementQuote({ ...validQuote, id });
  return validateProcurementState({ ...state, quotes: [...state.quotes, appended] });
}

export function markQuoteRetired(
  state: ProcurementState,
  quoteId: string,
  note?: string,
): ProcurementState {
  const targetId = readSafeText(quoteId, 256, 'quoteId');
  const target = state.quotes.find((q) => q.id === targetId);
  if (!target) throw new Error(`Quote "${targetId}" was not found.`);
  const availabilityNote =
    note !== undefined
      ? readSafeText(note, 512, 'note', true)
      : target.availabilityNote || 'Offer marked retired; review before placing new orders.';
  const quotes = state.quotes.map((q): ProcurementQuote => {
    if (q.id !== targetId) return q;
    return { ...q, availability: 'retired', availabilityNote };
  });
  return validateProcurementState({ ...state, quotes });
}

export function summarizeCurrencyTotals(
  entries: readonly CurrencyTotalEntry[],
): CurrencyTotalsSummary {
  const seenCurrencies = new Set<string>();
  const totalsByCurrency = new Map<string, number>();
  let hasUnknownAmounts = false;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const currency = readCurrency(entry.currency, `entries[${i}].currency`);
    if (
      entry.amount !== null &&
      (typeof entry.amount !== 'number' || !Number.isFinite(entry.amount))
    ) {
      throw new Error(`Invalid entries[${i}].amount: expected a finite number or null.`);
    }
    if (currency === '' || entry.amount === null) hasUnknownAmounts = true;
    if (currency !== '') {
      seenCurrencies.add(currency);
      if (entry.amount !== null) {
        const previous = totalsByCurrency.get(currency) ?? 0;
        totalsByCurrency.set(currency, roundCurrency(previous + entry.amount));
      }
    }
  }

  const currencies = [...seenCurrencies].sort(compareLex);
  const byCurrency: Record<string, number> = {};
  for (const currency of currencies) {
    const sum = totalsByCurrency.get(currency);
    if (sum !== undefined) byCurrency[currency] = sum;
  }

  const hasMixedCurrencies = currencies.length > 1;
  const singleCurrency =
    !hasMixedCurrencies && currencies.length === 1 ? (currencies[0] ?? null) : null;
  const singleCurrencyTotal =
    !hasMixedCurrencies && !hasUnknownAmounts && singleCurrency !== null
      ? (byCurrency[singleCurrency] ?? null)
      : null;

  return {
    byCurrency,
    currencies,
    hasMixedCurrencies,
    hasUnknownAmounts,
    singleCurrencyTotal,
    singleCurrency,
  };
}
