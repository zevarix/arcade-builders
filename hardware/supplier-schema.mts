// Strict typed identity, evidence and supplier-offer contracts for the hardware catalog.
// Public manufacturer evidence, seller offers, project measurements and private quotes
// remain explicitly separated. Variants are matched strictly by canonical ID, never by
// name, finish or visual appearance.

export const PART_CATEGORIES = [
  'button',
  'lever',
  'switch',
  'encoder',
  'harness',
  'adapter',
  'usb',
  'kit',
  'accessory',
  'controller',
] as const;
export type PartCategory = (typeof PART_CATEGORIES)[number];

export const TERMINAL_TYPES = [
  '.110-quick-disconnect',
  '.187-quick-disconnect',
  '.250-quick-disconnect',
  '5-pin-jst-ph',
  '20-pin-header',
  '4-pin-jst-ph',
  'screw-terminal',
  'solder-pad',
  'usb-b',
  'usb-c',
  'usb-a-passthrough',
  'jst-2mm-battery',
  'unknown',
] as const;
export type TerminalType = (typeof TERMINAL_TYPES)[number];

export const EVIDENCE_KINDS = [
  'manufacturer-spec',
  'manufacturer-drawing',
  'manufacturer-guide',
  'seller-listing',
  'builder-measurement',
  'private-quote',
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const SWITCH_INCLUDED_STATES = [
  'included',
  'optional',
  'excluded',
  'not-applicable',
  'unknown',
] as const;
export type SwitchIncludedState = (typeof SWITCH_INCLUDED_STATES)[number];

export const LEAD_ROLES = ['signal', 'ground', 'aux', 'lever', 'adapter', 'usb', 'power'] as const;
export type LeadRole = (typeof LEAD_ROLES)[number];

export const OFFER_MATCH_STATUSES = [
  'exact-match',
  'option-dependent',
  'kit-bundle',
  'variant-conflict',
  'discontinued',
  'unavailable',
  'unverified',
] as const;
export type OfferMatchStatus = (typeof OFFER_MATCH_STATUSES)[number];

export const OFFER_PACK_UNITS = [
  'each',
  'pack',
  'set',
  'kit',
  'harness',
  'cable',
  'board',
  'switch',
] as const;
export type OfferPackUnit = (typeof OFFER_PACK_UNITS)[number];

export const OFFER_SOURCE_KINDS = ['seller-listing', 'manufacturer-store', 'user-custom'] as const;
export type OfferSourceKind = (typeof OFFER_SOURCE_KINDS)[number];

export const OFFER_AVAILABILITIES = ['in-stock', 'sold-out', 'discontinued', 'unverified'] as const;
export type OfferAvailability = (typeof OFFER_AVAILABILITIES)[number];

export const OFFER_INCLUSION_STATUSES = [
  'default-included',
  'paid-addon',
  'sold-separately',
  'unknown',
] as const;
export type OfferInclusionStatus = (typeof OFFER_INCLUSION_STATUSES)[number];

export const OFFER_PRICE_BASES = ['catalog-public', 'private-quote'] as const;
export type OfferPriceBasis = (typeof OFFER_PRICE_BASES)[number];

export interface EvidenceRecord {
  readonly id: string;
  readonly kind: EvidenceKind;
  readonly title: string;
  readonly url: string;
  readonly reviewedOn: string;
  readonly revision?: string;
  readonly page?: string;
  readonly notes?: string;
  readonly conflicts?: readonly string[];
}

export interface ManufacturerPart {
  readonly id: string;
  readonly manufacturer: string;
  readonly family: string;
  readonly model: string;
  readonly category: PartCategory;
  readonly catalogProfileId?: string;
  readonly kitItemId?: string;
  readonly evidenceIds: readonly string[];
  readonly unresolved: readonly string[];
  readonly branded: boolean;
  readonly notes?: string;
}

export interface PanelThicknessRangeMm {
  readonly min: number | null;
  readonly max: number | null;
}

export interface DimensionsMm {
  readonly width: number;
  readonly depth: number;
  readonly height?: number | null;
}

export interface LeadBreakdownEntry {
  readonly label: string;
  readonly terminal: TerminalType;
  readonly count: number;
  readonly role: LeadRole;
}

export interface PartVariant {
  readonly id: string;
  readonly partId: string;
  readonly label: string;
  readonly revision?: string;
  readonly mpn?: string;
  readonly catalogProfileId?: string;
  readonly switchVariantId?: string;
  readonly switchIncluded: SwitchIncludedState;
  readonly terminals: readonly TerminalType[];
  readonly mountingHoleMm?: number | null;
  readonly mountingNote?: string;
  readonly panelThicknessMm?: PanelThicknessRangeMm | null;
  readonly dimensionsMm?: DimensionsMm | null;
  readonly leadBreakdown?: readonly LeadBreakdownEntry[];
  readonly evidenceIds: readonly string[];
  readonly unresolved: readonly string[];
  readonly conflicts?: readonly string[];
  readonly machiningHold?: string;
}

export interface OfferSelectedOption {
  readonly name: string;
  readonly value: string;
}

export interface OfferInclusion {
  readonly label: string;
  readonly variantId?: string;
  readonly qty: number;
  readonly unit: string;
  readonly status: OfferInclusionStatus;
}

export interface OfferPriceSnapshot {
  readonly currency: string;
  readonly packPrice: number | null;
  readonly observedOn: string;
  readonly basis: OfferPriceBasis;
  readonly note?: string;
}

export interface SupplierOffer {
  readonly id: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly title: string;
  readonly sku?: string;
  readonly variantId: string | null;
  readonly selectedOptions?: readonly OfferSelectedOption[];
  readonly packUnit: OfferPackUnit;
  readonly packQty: number;
  readonly url: string;
  readonly reviewedOn: string;
  readonly sourceKind: OfferSourceKind;
  readonly matchStatus: OfferMatchStatus;
  readonly availability: OfferAvailability;
  readonly inclusions: readonly OfferInclusion[];
  readonly referencePrice?: OfferPriceSnapshot;
  readonly notes?: string;
  readonly conflicts?: readonly string[];
  readonly unresolved?: readonly string[];
}

export interface SupplierCatalogDataset {
  readonly version: 1;
  readonly evidence: readonly EvidenceRecord[];
  readonly parts: readonly ManufacturerPart[];
  readonly variants: readonly PartVariant[];
  readonly offers: readonly SupplierOffer[];
}

export interface OptionalCatalogLink {
  readonly variantId?: string;
  readonly offerId?: string;
}

export interface CatalogProfileMatch {
  readonly profileId: string;
  readonly parts: readonly ManufacturerPart[];
  readonly variants: readonly PartVariant[];
  readonly offers: readonly SupplierOffer[];
}

export interface VariantSearchOptions {
  readonly category?: PartCategory;
  readonly terminal?: TerminalType;
  readonly brandedOnly?: boolean;
  readonly sellerId?: string;
}

export interface VariantDifference {
  readonly field:
    | 'manufacturer'
    | 'model'
    | 'branded'
    | 'revision'
    | 'mpn'
    | 'switchIncluded'
    | 'switchVariantId'
    | 'terminals'
    | 'mountingHoleMm'
    | 'panelThicknessMm'
    | 'dimensionsMm'
    | 'catalogProfileId'
    | 'machiningHold';
  readonly summary: string;
  readonly baseline: string;
  readonly candidate: string;
}

export interface ComparableVariantEntry {
  readonly variant: PartVariant;
  readonly part: ManufacturerPart;
  readonly relation: 'same-part-sibling' | 'same-category-alternative';
  readonly exactOffers: readonly SupplierOffer[];
  readonly differences: readonly VariantDifference[];
  readonly unknowns: readonly string[];
  readonly conflicts: readonly string[];
}

export interface VariantComparison {
  readonly variant: PartVariant;
  readonly part: ManufacturerPart;
  readonly evidence: readonly EvidenceRecord[];
  readonly exactOffers: readonly SupplierOffer[];
  readonly nonExactOffers: readonly SupplierOffer[];
  readonly missingEvidence: boolean;
  readonly unknowns: readonly string[];
  readonly conflicts: readonly string[];
  readonly siblings: readonly ComparableVariantEntry[];
  readonly alternatives: readonly ComparableVariantEntry[];
}

export interface SupplierCatalogIndex {
  readonly dataset: SupplierCatalogDataset;
  getEvidence(id: string): EvidenceRecord | undefined;
  getPart(id: string): ManufacturerPart | undefined;
  getVariant(id: string): PartVariant | undefined;
  getOffer(id: string): SupplierOffer | undefined;
  variantsForPart(partId: string): readonly PartVariant[];
  offersForVariant(
    variantId: string,
    opts?: { readonly includeNonExact?: boolean },
  ): readonly SupplierOffer[];
  offersBySeller(sellerId: string): readonly SupplierOffer[];
  findBySku(sku: string): readonly SupplierOffer[];
  findByCatalogProfile(profileId: string): CatalogProfileMatch;
  searchVariants(query: string, opts?: VariantSearchOptions): readonly PartVariant[];
  compareVariants(variantId: string): VariantComparison | undefined;
  allPublicUrls(): readonly string[];
}

const CANONICAL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KIT_ITEM_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,79}$/;
const UNIT_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const FORBIDDEN_TEXT_CHARS = /[\p{Cc}\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069<>]/u;
const FORBIDDEN_URL_CHARS = /[\s\p{Cc}\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069<>\\"`]/u;
const IPV4_PATTERN = /^\d+(?:\.\d+){3}$/;
const DNS_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PUBLIC_TLD_PATTERN = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;

const TRACKING_PARAM_NAMES = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'srsltid',
  'ref',
  'ref_',
  'aff',
  'affiliate',
  'tag',
  'mc_cid',
  'mc_eid',
  'yclid',
  'msclkid',
  'igshid',
]);

const DISCRETE_INCLUSION_UNITS = new Set([
  'each',
  'pack',
  'set',
  'kit',
  'harness',
  'cable',
  'board',
  'switch',
  'piece',
  'lead',
  'connector',
  'chain',
  'button',
  'lever',
  'adapter',
  'nut',
  'washer',
  'plate',
  'screw',
]);

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function asRecord(raw: unknown, fieldName: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid ${fieldName}: expected an object.`);
  }
  return Object.fromEntries(Object.entries(raw));
}

function safeDecodeComponent(rawKey: string): string {
  try {
    return decodeURIComponent(rawKey);
  } catch {
    return rawKey;
  }
}

function isTrackingParamName(rawKey: string): boolean {
  const key = safeDecodeComponent(rawKey).trim().toLowerCase();
  return key.startsWith('utm_') || TRACKING_PARAM_NAMES.has(key);
}

function isPublicHostname(host: string): boolean {
  if (
    !host ||
    host.length > 253 ||
    host.startsWith('.') ||
    host.endsWith('.') ||
    host.includes('..') ||
    host.startsWith('[') ||
    IPV4_PATTERN.test(host)
  ) {
    return false;
  }
  const labels = host.split('.');
  if (labels.length < 2) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'home.arpa' ||
    host.endsWith('.home.arpa')
  ) {
    return false;
  }
  const tld = labels[labels.length - 1] ?? '';
  if (!PUBLIC_TLD_PATTERN.test(tld)) return false;
  return labels.every((label) => DNS_LABEL_PATTERN.test(label));
}

export function validateSafePublicUrl(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Invalid URL: expected a string.');
  }
  if (raw.length === 0 || raw.length > 2048) {
    throw new Error('Invalid URL: must be between 1 and 2048 characters.');
  }
  if (FORBIDDEN_URL_CHARS.test(raw)) {
    throw new Error('Invalid URL: contains whitespace, control characters, or unsafe delimiters.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Invalid URL: could not be parsed.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Invalid URL: only public https:// URLs are permitted.');
  }
  const authorityMatch = /^https:\/\/([^/?#]+)/i.exec(raw);
  const rawAuthority = authorityMatch?.[1] ?? '';
  if (!rawAuthority || rawAuthority.includes('@') || parsed.username || parsed.password) {
    throw new Error('Invalid URL: embedded credentials are not permitted.');
  }
  if (parsed.port || rawAuthority.includes(':')) {
    throw new Error('Invalid URL: custom or explicit ports are not permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!isPublicHostname(host)) {
    throw new Error('Invalid URL: expected a public hostname.');
  }
  for (const key of parsed.searchParams.keys()) {
    if (isTrackingParamName(key)) {
      throw new Error(`Invalid URL: tracking query parameter "${key}" is not permitted.`);
    }
  }
  if (parsed.search.length > 1) {
    for (const pair of parsed.search.slice(1).split(/[&;]/)) {
      const key = pair.split('=', 1)[0] ?? '';
      if (key && isTrackingParamName(key)) {
        throw new Error(`Invalid URL: tracking query parameter "${key}" is not permitted.`);
      }
    }
  }
  if (parsed.hash.length > 1) {
    for (const token of parsed.hash.slice(1).split(/[&?;]/)) {
      const key = token.split('=', 1)[0] ?? '';
      if (key && isTrackingParamName(key)) {
        throw new Error(`Invalid URL: tracking fragment parameter "${key}" is not permitted.`);
      }
    }
  }
  return parsed.href;
}

export function validateSafeText(
  raw: unknown,
  maxLen: number,
  fieldName: string,
  options?: { readonly allowEmpty?: boolean },
): string {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${fieldName}: expected a string.`);
  }
  if (raw.length > maxLen) {
    throw new Error(`Invalid ${fieldName}: exceeds maximum length of ${maxLen}.`);
  }
  if (FORBIDDEN_TEXT_CHARS.test(raw)) {
    throw new Error(
      `Invalid ${fieldName}: contains control characters, lone surrogates, or unsafe HTML delimiters.`,
    );
  }
  const trimmed = raw.trim();
  if (!options?.allowEmpty && trimmed.length === 0) {
    throw new Error(`Invalid ${fieldName}: must not be empty.`);
  }
  return trimmed;
}

export function validateIsoDate(raw: unknown, fieldName: string): string {
  if (typeof raw !== 'string' || !ISO_DATE_PATTERN.test(raw)) {
    throw new Error(`Invalid ${fieldName}: expected YYYY-MM-DD.`);
  }
  const [yearPart, monthPart, dayPart] = raw.split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid ${fieldName}: not a valid calendar date.`);
  }
  return raw;
}

function validateCanonicalId(raw: unknown, fieldName: string): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 80) {
    throw new Error(`Invalid ${fieldName}: expected a canonical ID of 1 to 80 characters.`);
  }
  if (!CANONICAL_ID_PATTERN.test(raw)) {
    throw new Error(`Invalid ${fieldName}: expected lowercase ASCII letters, digits and hyphens.`);
  }
  return raw;
}

function validateKitItemId(raw: unknown, fieldName: string): string {
  if (typeof raw !== 'string' || !KIT_ITEM_ID_PATTERN.test(raw)) {
    throw new Error(`Invalid ${fieldName}: expected a safe kit or custom-part identifier.`);
  }
  return raw;
}

function validateEnum<T extends string>(raw: unknown, allowed: readonly T[], fieldName: string): T {
  const match = allowed.find((item) => item === raw);
  if (match === undefined) {
    throw new Error(`Invalid ${fieldName}: unsupported value.`);
  }
  return match;
}

function validatePositiveMm(raw: unknown, fieldName: string): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > 10000) {
    throw new Error(`Invalid ${fieldName}: expected a finite positive millimeter measurement.`);
  }
  return raw;
}

function validateStringList(
  raw: unknown,
  fieldName: string,
  maxItems: number,
  maxLen: number,
): readonly string[] {
  if (!Array.isArray(raw) || raw.length > maxItems) {
    throw new Error(`Invalid ${fieldName}: expected an array of up to ${maxItems} entries.`);
  }
  return raw.map((entry, index) => validateSafeText(entry, maxLen, `${fieldName}[${index}]`));
}

function validateIdList(
  raw: unknown,
  fieldName: string,
  known: ReadonlyMap<string, unknown>,
  maxItems = 64,
): readonly string[] {
  if (!Array.isArray(raw) || raw.length > maxItems) {
    throw new Error(`Invalid ${fieldName}: expected an array of up to ${maxItems} identifiers.`);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const id = validateCanonicalId(raw[i], `${fieldName}[${i}]`);
    if (seen.has(id)) {
      throw new Error(`Duplicate reference "${id}" in ${fieldName}.`);
    }
    if (!known.has(id)) {
      throw new Error(`Broken reference "${id}" in ${fieldName}.`);
    }
    seen.add(id);
    result.push(id);
  }
  return result;
}

function validateUnitCategoryCompatibility(
  unit: string,
  category: PartCategory,
  context: string,
): void {
  if (
    unit === 'board' &&
    category !== 'encoder' &&
    category !== 'controller' &&
    category !== 'accessory'
  ) {
    throw new Error(
      `Conflicting unit in ${context}: "${unit}" is incompatible with category "${category}".`,
    );
  }
  if (unit === 'switch' && category !== 'switch') {
    throw new Error(
      `Conflicting unit in ${context}: "${unit}" is incompatible with category "${category}".`,
    );
  }
  if (unit === 'harness' && category !== 'harness' && category !== 'adapter') {
    throw new Error(
      `Conflicting unit in ${context}: "${unit}" is incompatible with category "${category}".`,
    );
  }
  if (unit === 'cable' && category !== 'usb' && category !== 'harness' && category !== 'adapter') {
    throw new Error(
      `Conflicting unit in ${context}: "${unit}" is incompatible with category "${category}".`,
    );
  }
}

function optionalText(
  r: Record<string, unknown>,
  key: string,
  maxLen: number,
  prefix: string,
): string | undefined {
  return r[key] === undefined ? undefined : validateSafeText(r[key], maxLen, `${prefix}.${key}`);
}

function optionalStringList(
  r: Record<string, unknown>,
  key: string,
  maxItems: number,
  maxLen: number,
  prefix: string,
): readonly string[] | undefined {
  return r[key] === undefined
    ? undefined
    : validateStringList(r[key], `${prefix}.${key}`, maxItems, maxLen);
}

function validateOptionalCatalogProfileId(
  r: Record<string, unknown>,
  prefix: string,
  knownCatalogProfileIds?: ReadonlySet<string>,
): string | undefined {
  if (r['catalogProfileId'] === undefined) return undefined;
  const profileId = validateCanonicalId(r['catalogProfileId'], `${prefix}.catalogProfileId`);
  if (knownCatalogProfileIds && !knownCatalogProfileIds.has(profileId)) {
    throw new Error(`Broken catalogProfileId "${profileId}" in ${prefix}: profile does not exist.`);
  }
  return profileId;
}

function validateEvidenceRecord(raw: unknown, index: number): EvidenceRecord {
  const prefix = `evidence[${index}]`;
  const r = asRecord(raw, prefix);
  const id = validateCanonicalId(r['id'], `${prefix}.id`);
  const kind = validateEnum(r['kind'], EVIDENCE_KINDS, `${prefix}.kind`);
  const title = validateSafeText(r['title'], 256, `${prefix}.title`);
  const isPrivateOrLocal = kind === 'builder-measurement' || kind === 'private-quote';
  const url = isPrivateOrLocal && r['url'] === '' ? '' : validateSafePublicUrl(r['url']);
  const reviewedOn = validateIsoDate(r['reviewedOn'], `${prefix}.reviewedOn`);
  const revision = optionalText(r, 'revision', 64, prefix);
  const page = optionalText(r, 'page', 64, prefix);
  const notes = optionalText(r, 'notes', 1024, prefix);
  const conflicts = optionalStringList(r, 'conflicts', 32, 512, prefix);
  return {
    id,
    kind,
    title,
    url,
    reviewedOn,
    ...(revision !== undefined ? { revision } : {}),
    ...(page !== undefined ? { page } : {}),
    ...(notes !== undefined ? { notes } : {}),
    ...(conflicts !== undefined ? { conflicts } : {}),
  };
}

function validateManufacturerPart(
  raw: unknown,
  index: number,
  evidenceById: ReadonlyMap<string, EvidenceRecord>,
  knownCatalogProfileIds?: ReadonlySet<string>,
): ManufacturerPart {
  const prefix = `parts[${index}]`;
  const r = asRecord(raw, prefix);
  const id = validateCanonicalId(r['id'], `${prefix}.id`);
  const manufacturer = validateSafeText(r['manufacturer'], 128, `${prefix}.manufacturer`);
  const family = validateSafeText(r['family'], 128, `${prefix}.family`);
  const model = validateSafeText(r['model'], 128, `${prefix}.model`);
  const category = validateEnum(r['category'], PART_CATEGORIES, `${prefix}.category`);
  const catalogProfileId = validateOptionalCatalogProfileId(r, prefix, knownCatalogProfileIds);
  const kitItemId =
    r['kitItemId'] === undefined
      ? undefined
      : validateKitItemId(r['kitItemId'], `${prefix}.kitItemId`);
  const evidenceIds = validateIdList(r['evidenceIds'], `${prefix}.evidenceIds`, evidenceById);
  const unresolved = validateStringList(r['unresolved'], `${prefix}.unresolved`, 64, 512);
  if (typeof r['branded'] !== 'boolean') {
    throw new Error(`Invalid ${prefix}.branded: expected a boolean.`);
  }
  const notes = optionalText(r, 'notes', 1024, prefix);
  return {
    id,
    manufacturer,
    family,
    model,
    category,
    ...(catalogProfileId !== undefined ? { catalogProfileId } : {}),
    ...(kitItemId !== undefined ? { kitItemId } : {}),
    evidenceIds,
    unresolved,
    branded: r['branded'],
    ...(notes !== undefined ? { notes } : {}),
  };
}

function validatePanelThicknessRange(
  raw: unknown,
  fieldName: string,
): PanelThicknessRangeMm | null {
  if (raw === null) return null;
  const r = asRecord(raw, fieldName);
  const min = r['min'] === null ? null : validatePositiveMm(r['min'], `${fieldName}.min`);
  const max = r['max'] === null ? null : validatePositiveMm(r['max'], `${fieldName}.max`);
  if (min !== null && max !== null && min > max) {
    throw new Error(`Invalid ${fieldName}: minimum thickness (${min}) exceeds maximum (${max}).`);
  }
  return { min, max };
}

function validateDimensionsMm(raw: unknown, fieldName: string): DimensionsMm | null {
  if (raw === null) return null;
  const r = asRecord(raw, fieldName);
  const width = validatePositiveMm(r['width'], `${fieldName}.width`);
  const depth = validatePositiveMm(r['depth'], `${fieldName}.depth`);
  const height =
    r['height'] === undefined
      ? undefined
      : r['height'] === null
        ? null
        : validatePositiveMm(r['height'], `${fieldName}.height`);
  return { width, depth, ...(height !== undefined ? { height } : {}) };
}

function validateLeadBreakdown(raw: unknown, fieldName: string): readonly LeadBreakdownEntry[] {
  if (!Array.isArray(raw) || raw.length > 64) {
    throw new Error(`Invalid ${fieldName}: expected an array of up to 64 lead groups.`);
  }
  return raw.map((entry, idx) => {
    const entryPrefix = `${fieldName}[${idx}]`;
    const r = asRecord(entry, entryPrefix);
    const label = validateSafeText(r['label'], 128, `${entryPrefix}.label`);
    const terminal = validateEnum(r['terminal'], TERMINAL_TYPES, `${entryPrefix}.terminal`);
    const count = r['count'];
    if (typeof count !== 'number' || !Number.isInteger(count) || count <= 0 || count > 1000) {
      throw new Error(`Invalid ${entryPrefix}.count: expected a positive integer.`);
    }
    const role = validateEnum(r['role'], LEAD_ROLES, `${entryPrefix}.role`);
    return { label, terminal, count, role };
  });
}

function validatePartVariant(
  raw: unknown,
  index: number,
  evidenceById: ReadonlyMap<string, EvidenceRecord>,
  partsById: ReadonlyMap<string, ManufacturerPart>,
  knownCatalogProfileIds?: ReadonlySet<string>,
): PartVariant {
  const prefix = `variants[${index}]`;
  const r = asRecord(raw, prefix);
  const id = validateCanonicalId(r['id'], `${prefix}.id`);
  const partId = validateCanonicalId(r['partId'], `${prefix}.partId`);
  if (!partsById.has(partId)) {
    throw new Error(`Broken partId "${partId}" in ${prefix}.`);
  }
  const label = validateSafeText(r['label'], 256, `${prefix}.label`);
  const revision = optionalText(r, 'revision', 64, prefix);
  const mpn = optionalText(r, 'mpn', 128, prefix);
  const catalogProfileId = validateOptionalCatalogProfileId(r, prefix, knownCatalogProfileIds);
  const switchIncluded = validateEnum(
    r['switchIncluded'],
    SWITCH_INCLUDED_STATES,
    `${prefix}.switchIncluded`,
  );
  const switchVariantId =
    r['switchVariantId'] === undefined
      ? undefined
      : validateCanonicalId(r['switchVariantId'], `${prefix}.switchVariantId`);
  if (
    switchVariantId !== undefined &&
    (switchIncluded === 'excluded' || switchIncluded === 'not-applicable')
  ) {
    throw new Error(
      `Conflicting switch configuration in ${prefix}: switchVariantId cannot be set when switchIncluded is "${switchIncluded}".`,
    );
  }
  const rawTerminals = r['terminals'];
  if (!Array.isArray(rawTerminals) || rawTerminals.length > 16) {
    throw new Error(`Invalid ${prefix}.terminals: expected an array of up to 16 terminal types.`);
  }
  const seenTerminals = new Set<TerminalType>();
  const terminals: TerminalType[] = [];
  for (let i = 0; i < rawTerminals.length; i++) {
    const terminal = validateEnum(rawTerminals[i], TERMINAL_TYPES, `${prefix}.terminals[${i}]`);
    if (seenTerminals.has(terminal)) {
      throw new Error(`Duplicate terminal "${terminal}" in ${prefix}.terminals.`);
    }
    seenTerminals.add(terminal);
    terminals.push(terminal);
  }
  const mountingHoleMm =
    r['mountingHoleMm'] === undefined
      ? undefined
      : r['mountingHoleMm'] === null
        ? null
        : validatePositiveMm(r['mountingHoleMm'], `${prefix}.mountingHoleMm`);
  const mountingNote = optionalText(r, 'mountingNote', 512, prefix);
  const panelThicknessMm =
    r['panelThicknessMm'] === undefined
      ? undefined
      : validatePanelThicknessRange(r['panelThicknessMm'], `${prefix}.panelThicknessMm`);
  const dimensionsMm =
    r['dimensionsMm'] === undefined
      ? undefined
      : validateDimensionsMm(r['dimensionsMm'], `${prefix}.dimensionsMm`);
  const leadBreakdown =
    r['leadBreakdown'] === undefined
      ? undefined
      : validateLeadBreakdown(r['leadBreakdown'], `${prefix}.leadBreakdown`);
  const evidenceIds = validateIdList(r['evidenceIds'], `${prefix}.evidenceIds`, evidenceById);
  const unresolved = validateStringList(r['unresolved'], `${prefix}.unresolved`, 64, 512);
  const conflicts = optionalStringList(r, 'conflicts', 32, 512, prefix);
  const machiningHold = optionalText(r, 'machiningHold', 512, prefix);
  return {
    id,
    partId,
    label,
    ...(revision !== undefined ? { revision } : {}),
    ...(mpn !== undefined ? { mpn } : {}),
    ...(catalogProfileId !== undefined ? { catalogProfileId } : {}),
    ...(switchVariantId !== undefined ? { switchVariantId } : {}),
    switchIncluded,
    terminals,
    ...(mountingHoleMm !== undefined ? { mountingHoleMm } : {}),
    ...(mountingNote !== undefined ? { mountingNote } : {}),
    ...(panelThicknessMm !== undefined ? { panelThicknessMm } : {}),
    ...(dimensionsMm !== undefined ? { dimensionsMm } : {}),
    ...(leadBreakdown !== undefined ? { leadBreakdown } : {}),
    evidenceIds,
    unresolved,
    ...(conflicts !== undefined ? { conflicts } : {}),
    ...(machiningHold !== undefined ? { machiningHold } : {}),
  };
}

function validateSelectedOptions(raw: unknown, fieldName: string): readonly OfferSelectedOption[] {
  if (!Array.isArray(raw) || raw.length > 16) {
    throw new Error(`Invalid ${fieldName}: expected an array of up to 16 selected options.`);
  }
  const seenNames = new Set<string>();
  return raw.map((entry, index) => {
    const entryPrefix = `${fieldName}[${index}]`;
    const r = asRecord(entry, entryPrefix);
    const name = validateSafeText(r['name'], 128, `${entryPrefix}.name`);
    const value = validateSafeText(r['value'], 128, `${entryPrefix}.value`);
    const key = name.toLowerCase();
    if (seenNames.has(key)) {
      throw new Error(`Duplicate option name "${name}" in ${fieldName}.`);
    }
    seenNames.add(key);
    return { name, value };
  });
}

function validateOfferInclusions(
  raw: unknown,
  fieldName: string,
  variantsById: ReadonlyMap<string, PartVariant>,
  partsById: ReadonlyMap<string, ManufacturerPart>,
): readonly OfferInclusion[] {
  if (!Array.isArray(raw) || raw.length > 64) {
    throw new Error(`Invalid ${fieldName}: expected an array of up to 64 inclusions.`);
  }
  return raw.map((entry, index) => {
    const entryPrefix = `${fieldName}[${index}]`;
    const r = asRecord(entry, entryPrefix);
    const label = validateSafeText(r['label'], 256, `${entryPrefix}.label`);
    let variantId: string | undefined;
    if (r['variantId'] !== undefined) {
      variantId = validateCanonicalId(r['variantId'], `${entryPrefix}.variantId`);
      if (!variantsById.has(variantId)) {
        throw new Error(`Broken variantId "${variantId}" in ${entryPrefix}.`);
      }
    }
    const unit = validateSafeText(r['unit'], 32, `${entryPrefix}.unit`);
    if (!UNIT_PATTERN.test(unit)) {
      throw new Error(`Invalid ${entryPrefix}.unit: expected lowercase canonical unit name.`);
    }
    const qty = r['qty'];
    if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0 || qty > 100000) {
      throw new Error(`Invalid ${entryPrefix}.qty: expected a finite positive quantity.`);
    }
    if (DISCRETE_INCLUSION_UNITS.has(unit) && !Number.isInteger(qty)) {
      throw new Error(
        `Conflicting unit in ${entryPrefix}: discrete unit "${unit}" requires an integer quantity.`,
      );
    }
    if (variantId !== undefined) {
      const incVariant = variantsById.get(variantId);
      const incPart = incVariant ? partsById.get(incVariant.partId) : undefined;
      if (incPart) validateUnitCategoryCompatibility(unit, incPart.category, entryPrefix);
    }
    const status = validateEnum(r['status'], OFFER_INCLUSION_STATUSES, `${entryPrefix}.status`);
    return { label, ...(variantId !== undefined ? { variantId } : {}), qty, unit, status };
  });
}

function validatePriceSnapshot(
  raw: unknown,
  fieldName: string,
  sourceKind: OfferSourceKind,
): OfferPriceSnapshot {
  const r = asRecord(raw, fieldName);
  const currency = r['currency'];
  if (typeof currency !== 'string' || !ISO_CURRENCY_PATTERN.test(currency)) {
    throw new Error(`Invalid ${fieldName}.currency: expected 3-letter uppercase ISO 4217 code.`);
  }
  const packPrice = r['packPrice'];
  if (
    packPrice !== null &&
    (typeof packPrice !== 'number' ||
      !Number.isFinite(packPrice) ||
      packPrice < 0 ||
      packPrice > 1e7)
  ) {
    throw new Error(
      `Invalid ${fieldName}.packPrice: expected null or a non-negative finite price.`,
    );
  }
  const observedOn = validateIsoDate(r['observedOn'], `${fieldName}.observedOn`);
  const basis = validateEnum(r['basis'], OFFER_PRICE_BASES, `${fieldName}.basis`);
  if (basis === 'private-quote' && sourceKind !== 'user-custom') {
    throw new Error(
      `Invalid ${fieldName}.basis: public offers cannot use private-quote basis; keep private quotes separate.`,
    );
  }
  const note = optionalText(r, 'note', 512, fieldName);
  return { currency, packPrice, observedOn, basis, ...(note !== undefined ? { note } : {}) };
}

function validateSupplierOffer(
  raw: unknown,
  index: number,
  variantsById: ReadonlyMap<string, PartVariant>,
  partsById: ReadonlyMap<string, ManufacturerPart>,
): SupplierOffer {
  const prefix = `offers[${index}]`;
  const r = asRecord(raw, prefix);
  const id = validateCanonicalId(r['id'], `${prefix}.id`);
  const sellerId = validateCanonicalId(r['sellerId'], `${prefix}.sellerId`);
  const sellerName = validateSafeText(r['sellerName'], 128, `${prefix}.sellerName`);
  const title = validateSafeText(r['title'], 256, `${prefix}.title`);
  const sku = optionalText(r, 'sku', 128, prefix);
  const rawVariantId = r['variantId'];
  const variantId =
    rawVariantId === null ? null : validateCanonicalId(rawVariantId, `${prefix}.variantId`);
  let matchedPart: ManufacturerPart | undefined;
  if (variantId !== null) {
    const variant = variantsById.get(variantId);
    if (!variant) throw new Error(`Broken variantId "${variantId}" in ${prefix}.`);
    matchedPart = partsById.get(variant.partId);
  }
  const selectedOptions =
    r['selectedOptions'] === undefined
      ? undefined
      : validateSelectedOptions(r['selectedOptions'], `${prefix}.selectedOptions`);
  const packUnit = validateEnum(r['packUnit'], OFFER_PACK_UNITS, `${prefix}.packUnit`);
  const packQty = r['packQty'];
  if (
    typeof packQty !== 'number' ||
    !Number.isFinite(packQty) ||
    !Number.isInteger(packQty) ||
    packQty <= 0 ||
    packQty > 100000
  ) {
    throw new Error(`Invalid ${prefix}.packQty: expected a positive integer pack quantity.`);
  }
  if (packUnit === 'each' && packQty !== 1) {
    throw new Error(
      `Conflicting unit in ${prefix}: packUnit "each" requires packQty 1 (received ${packQty}).`,
    );
  }
  const sourceKind = validateEnum(r['sourceKind'], OFFER_SOURCE_KINDS, `${prefix}.sourceKind`);
  const url =
    sourceKind === 'user-custom' && r['url'] === '' ? '' : validateSafePublicUrl(r['url']);
  const reviewedOn = validateIsoDate(r['reviewedOn'], `${prefix}.reviewedOn`);
  const matchStatus = validateEnum(r['matchStatus'], OFFER_MATCH_STATUSES, `${prefix}.matchStatus`);
  const availability = validateEnum(
    r['availability'],
    OFFER_AVAILABILITIES,
    `${prefix}.availability`,
  );
  if (matchStatus === 'exact-match' && variantId === null) {
    throw new Error(`Invalid ${prefix}: exact-match offer must reference a concrete variantId.`);
  }
  if (matchStatus === 'exact-match' && availability === 'discontinued') {
    throw new Error(
      `Conflicting status in ${prefix}: discontinued availability cannot use matchStatus "exact-match".`,
    );
  }
  if (
    (matchStatus === 'discontinued' || matchStatus === 'unavailable') &&
    availability === 'in-stock'
  ) {
    throw new Error(
      `Conflicting status in ${prefix}: matchStatus "${matchStatus}" cannot use availability "in-stock".`,
    );
  }
  if (matchedPart) {
    if (packUnit === 'kit' && matchStatus !== 'kit-bundle' && matchedPart.category !== 'kit') {
      throw new Error(
        `Conflicting unit in ${prefix}: packUnit "kit" requires matchStatus "kit-bundle" or a kit part.`,
      );
    }
    validateUnitCategoryCompatibility(packUnit, matchedPart.category, prefix);
  }
  const inclusions = validateOfferInclusions(
    r['inclusions'],
    `${prefix}.inclusions`,
    variantsById,
    partsById,
  );
  const referencePrice =
    r['referencePrice'] === undefined
      ? undefined
      : validatePriceSnapshot(r['referencePrice'], `${prefix}.referencePrice`, sourceKind);
  const notes = optionalText(r, 'notes', 1024, prefix);
  const conflicts = optionalStringList(r, 'conflicts', 32, 512, prefix);
  const unresolved = optionalStringList(r, 'unresolved', 64, 512, prefix);
  return {
    id,
    sellerId,
    sellerName,
    title,
    ...(sku !== undefined ? { sku } : {}),
    variantId,
    ...(selectedOptions !== undefined ? { selectedOptions } : {}),
    packUnit,
    packQty,
    url,
    reviewedOn,
    sourceKind,
    matchStatus,
    availability,
    inclusions,
    ...(referencePrice !== undefined ? { referencePrice } : {}),
    ...(notes !== undefined ? { notes } : {}),
    ...(conflicts !== undefined ? { conflicts } : {}),
    ...(unresolved !== undefined ? { unresolved } : {}),
  };
}

export function validateSupplierDataset(
  raw: unknown,
  knownCatalogProfileIds?: ReadonlySet<string>,
): SupplierCatalogDataset {
  const r = asRecord(raw, 'dataset');
  if (r['version'] !== 1) {
    throw new Error('Invalid dataset.version: expected version 1.');
  }
  const rawEvidence = r['evidence'];
  const rawParts = r['parts'];
  const rawVariants = r['variants'];
  const rawOffers = r['offers'];
  if (!Array.isArray(rawEvidence)) throw new Error('Invalid dataset.evidence: expected an array.');
  if (!Array.isArray(rawParts)) throw new Error('Invalid dataset.parts: expected an array.');
  if (!Array.isArray(rawVariants)) throw new Error('Invalid dataset.variants: expected an array.');
  if (!Array.isArray(rawOffers)) throw new Error('Invalid dataset.offers: expected an array.');

  const evidenceById = new Map<string, EvidenceRecord>();
  const evidence: EvidenceRecord[] = [];
  for (let i = 0; i < rawEvidence.length; i++) {
    const record = validateEvidenceRecord(rawEvidence[i], i);
    if (evidenceById.has(record.id)) {
      throw new Error(`Duplicate evidence ID "${record.id}".`);
    }
    evidenceById.set(record.id, record);
    evidence.push(record);
  }

  const partsById = new Map<string, ManufacturerPart>();
  const parts: ManufacturerPart[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const part = validateManufacturerPart(rawParts[i], i, evidenceById, knownCatalogProfileIds);
    if (partsById.has(part.id)) {
      throw new Error(`Duplicate part ID "${part.id}".`);
    }
    partsById.set(part.id, part);
    parts.push(part);
  }

  const variantsById = new Map<string, PartVariant>();
  const variants: PartVariant[] = [];
  for (let i = 0; i < rawVariants.length; i++) {
    const variant = validatePartVariant(
      rawVariants[i],
      i,
      evidenceById,
      partsById,
      knownCatalogProfileIds,
    );
    if (variantsById.has(variant.id)) {
      throw new Error(`Duplicate variant ID "${variant.id}".`);
    }
    variantsById.set(variant.id, variant);
    variants.push(variant);
  }

  // Second pass: verify variant.switchVariantId cross-references.
  for (const variant of variants) {
    if (variant.switchVariantId === undefined) continue;
    if (variant.switchVariantId === variant.id) {
      throw new Error(`Variant "${variant.id}" cannot reference itself as switchVariantId.`);
    }
    const targetSwitch = variantsById.get(variant.switchVariantId);
    if (!targetSwitch) {
      throw new Error(
        `Broken switchVariantId "${variant.switchVariantId}" in variant "${variant.id}".`,
      );
    }
    const targetPart = partsById.get(targetSwitch.partId);
    if (targetPart?.category !== 'switch') {
      throw new Error(
        `Invalid switchVariantId "${variant.switchVariantId}" in variant "${variant.id}": target must belong to a switch part.`,
      );
    }
  }

  const offersById = new Map<string, SupplierOffer>();
  const offers: SupplierOffer[] = [];
  for (let i = 0; i < rawOffers.length; i++) {
    const offer = validateSupplierOffer(rawOffers[i], i, variantsById, partsById);
    if (offersById.has(offer.id)) {
      throw new Error(`Duplicate offer ID "${offer.id}".`);
    }
    offersById.set(offer.id, offer);
    offers.push(offer);
  }

  return {
    version: 1,
    evidence,
    parts,
    variants,
    offers,
  };
}

// Variants share identity strictly by canonical ID and parent part ID, never by label,
// appearance, or model string similarity.
export function canShareVariantIdentity(a: PartVariant, b: PartVariant): boolean {
  return a.id === b.id && a.partId === b.partId;
}

// Only an active exact-match offer targeting this canonical variant ID matches it.
export function offerMatchesVariant(offer: SupplierOffer, variantId: string): boolean {
  return (
    offer.variantId !== null &&
    offer.variantId === variantId &&
    offer.matchStatus === 'exact-match' &&
    offer.availability !== 'discontinued'
  );
}

// Safely parse optional variantId/offerId metadata on saved designs or budget records
// without breaking existing saved builds (v1–v12) that omit these fields.
export function readOptionalCatalogLink(raw: unknown): OptionalCatalogLink | undefined {
  if (raw === undefined || raw === null) return undefined;
  const r = asRecord(raw, 'catalogLink');
  const rawVariantId = r['variantId'];
  const rawOfferId = r['offerId'];
  if (rawVariantId === undefined && rawOfferId === undefined) return undefined;
  const variantId =
    rawVariantId === undefined ? undefined : validateCanonicalId(rawVariantId, 'variantId');
  const offerId = rawOfferId === undefined ? undefined : validateCanonicalId(rawOfferId, 'offerId');
  return {
    ...(variantId !== undefined ? { variantId } : {}),
    ...(offerId !== undefined ? { offerId } : {}),
  };
}

function formatThickness(range: PanelThicknessRangeMm | null | undefined): string {
  if (range === undefined || range === null) return 'unknown';
  const min = range.min === null ? '?' : `${range.min} mm`;
  const max = range.max === null ? '?' : `${range.max} mm`;
  return `${min} to ${max}`;
}

function formatDimensions(dims: DimensionsMm | null | undefined): string {
  if (dims === undefined || dims === null) return 'unknown';
  const base = `${dims.width} × ${dims.depth} mm`;
  return dims.height == null ? base : `${base} × ${dims.height} mm`;
}

function formatTerminals(terminals: readonly TerminalType[]): string {
  return terminals.length === 0 ? 'none' : [...terminals].sort(compareLex).join(', ');
}

function deduplicateStrings(values: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

function collectVariantUnknowns(variant: PartVariant, part: ManufacturerPart): readonly string[] {
  const items: string[] = [...variant.unresolved, ...part.unresolved];
  if (variant.evidenceIds.length === 0 && part.evidenceIds.length === 0) {
    items.push('No public manufacturer or seller evidence is linked to this variant.');
  }
  if (
    variant.terminals.includes('unknown') ||
    (variant.terminals.length === 0 && variant.switchIncluded !== 'excluded')
  ) {
    items.push('Terminal connector type is not fully verified.');
  }
  if (variant.switchIncluded === 'unknown') {
    items.push('Whether a switch is included with this variant is unknown.');
  }
  if ((part.category === 'button' || part.category === 'lever') && variant.mountingHoleMm == null) {
    items.push('Panel mounting cutout diameter is not documented on this variant record.');
  }
  if (variant.machiningHold) {
    items.push(variant.machiningHold);
  }
  return deduplicateStrings(items);
}

function collectVariantConflicts(
  variant: PartVariant,
  evidenceRecords: readonly EvidenceRecord[],
  relatedOffers: readonly SupplierOffer[],
): readonly string[] {
  const items: string[] = [...(variant.conflicts ?? [])];
  for (const record of evidenceRecords) {
    if (record.conflicts) items.push(...record.conflicts);
  }
  for (const offer of relatedOffers) {
    if (offer.conflicts) items.push(...offer.conflicts);
  }
  return deduplicateStrings(items);
}

function diffVariants(
  baseVariant: PartVariant,
  basePart: ManufacturerPart,
  candVariant: PartVariant,
  candPart: ManufacturerPart,
): readonly VariantDifference[] {
  const diffs: VariantDifference[] = [];
  const push = (
    field: VariantDifference['field'],
    summary: string,
    baseline: string,
    candidate: string,
  ): void => {
    if (baseline !== candidate) diffs.push({ field, summary, baseline, candidate });
  };
  push('manufacturer', 'Different manufacturer', basePart.manufacturer, candPart.manufacturer);
  push('model', 'Different model', basePart.model, candPart.model);
  push(
    'branded',
    'Branded vs unbranded / style listing status differs',
    basePart.branded ? 'branded' : 'unbranded / style',
    candPart.branded ? 'branded' : 'unbranded / style',
  );
  push(
    'revision',
    'Different revision',
    baseVariant.revision ?? 'unstated',
    candVariant.revision ?? 'unstated',
  );
  push(
    'mpn',
    'Different manufacturer part number',
    baseVariant.mpn ?? 'unstated',
    candVariant.mpn ?? 'unstated',
  );
  push(
    'switchIncluded',
    'Switch inclusion differs',
    baseVariant.switchIncluded,
    candVariant.switchIncluded,
  );
  push(
    'switchVariantId',
    'Fitted switch variant differs',
    baseVariant.switchVariantId ?? 'none / unstated',
    candVariant.switchVariantId ?? 'none / unstated',
  );
  push(
    'terminals',
    'Terminal interface differs',
    formatTerminals(baseVariant.terminals),
    formatTerminals(candVariant.terminals),
  );
  push(
    'mountingHoleMm',
    'Documented mounting opening differs',
    baseVariant.mountingHoleMm == null ? 'unknown' : `${baseVariant.mountingHoleMm} mm`,
    candVariant.mountingHoleMm == null ? 'unknown' : `${candVariant.mountingHoleMm} mm`,
  );
  push(
    'panelThicknessMm',
    'Documented panel thickness range differs',
    formatThickness(baseVariant.panelThicknessMm),
    formatThickness(candVariant.panelThicknessMm),
  );
  push(
    'dimensionsMm',
    'Documented outline dimensions differ',
    formatDimensions(baseVariant.dimensionsMm),
    formatDimensions(candVariant.dimensionsMm),
  );
  push(
    'catalogProfileId',
    'Linked measured catalog profile differs',
    baseVariant.catalogProfileId ?? basePart.catalogProfileId ?? 'none',
    candVariant.catalogProfileId ?? candPart.catalogProfileId ?? 'none',
  );
  push(
    'machiningHold',
    'Machining hold guidance differs',
    baseVariant.machiningHold ?? 'none',
    candVariant.machiningHold ?? 'none',
  );
  return diffs;
}

export function createSupplierCatalogIndex(dataset: SupplierCatalogDataset): SupplierCatalogIndex {
  const evidenceById = new Map<string, EvidenceRecord>();
  for (const record of dataset.evidence) evidenceById.set(record.id, record);

  const partsById = new Map<string, ManufacturerPart>();
  for (const part of dataset.parts) partsById.set(part.id, part);

  const variantsById = new Map<string, PartVariant>();
  const variantsByPartId = new Map<string, PartVariant[]>();
  for (const variant of dataset.variants) {
    variantsById.set(variant.id, variant);
    const list = variantsByPartId.get(variant.partId);
    if (list) list.push(variant);
    else variantsByPartId.set(variant.partId, [variant]);
  }
  for (const list of variantsByPartId.values()) {
    list.sort((a, b) => compareLex(a.id, b.id));
  }

  const offersById = new Map<string, SupplierOffer>();
  const exactOffersByVariantId = new Map<string, SupplierOffer[]>();
  const directNonExactByVariantId = new Map<string, SupplierOffer[]>();
  const inclusionOffersByVariantId = new Map<string, SupplierOffer[]>();
  const offersBySellerId = new Map<string, SupplierOffer[]>();
  const offersBySku = new Map<string, SupplierOffer[]>();

  const pushMap = (map: Map<string, SupplierOffer[]>, key: string, offer: SupplierOffer): void => {
    const list = map.get(key);
    if (list) list.push(offer);
    else map.set(key, [offer]);
  };

  for (const offer of dataset.offers) {
    offersById.set(offer.id, offer);
    pushMap(offersBySellerId, offer.sellerId, offer);
    if (offer.sku !== undefined) {
      const normalizedSku = offer.sku.trim().toLowerCase();
      if (normalizedSku) pushMap(offersBySku, normalizedSku, offer);
    }
    if (offer.variantId !== null) {
      if (offerMatchesVariant(offer, offer.variantId)) {
        pushMap(exactOffersByVariantId, offer.variantId, offer);
      } else {
        pushMap(directNonExactByVariantId, offer.variantId, offer);
      }
    }
    const inclusionVariantIds = new Set<string>();
    for (const inclusion of offer.inclusions) {
      if (
        inclusion.variantId &&
        inclusion.variantId !== offer.variantId &&
        (inclusion.status === 'default-included' || inclusion.status === 'paid-addon')
      ) {
        inclusionVariantIds.add(inclusion.variantId);
      }
    }
    for (const incVariantId of inclusionVariantIds) {
      pushMap(inclusionOffersByVariantId, incVariantId, offer);
    }
  }

  for (const map of [
    exactOffersByVariantId,
    directNonExactByVariantId,
    inclusionOffersByVariantId,
    offersBySellerId,
    offersBySku,
  ]) {
    for (const list of map.values()) {
      list.sort((a, b) => compareLex(a.id, b.id));
    }
  }

  const canonicalVariants = [...dataset.variants].sort((a, b) => {
    const partA = partsById.get(a.partId);
    const partB = partsById.get(b.partId);
    return (
      compareLex(partA?.category ?? '', partB?.category ?? '') ||
      compareLex(partA?.manufacturer ?? '', partB?.manufacturer ?? '') ||
      compareLex(partA?.model ?? '', partB?.model ?? '') ||
      compareLex(a.label, b.label) ||
      compareLex(a.id, b.id)
    );
  });

  function resolveEvidenceForVariant(
    variant: PartVariant,
    part: ManufacturerPart,
  ): readonly EvidenceRecord[] {
    const ids = deduplicateStrings([...variant.evidenceIds, ...part.evidenceIds]);
    const records: EvidenceRecord[] = [];
    for (const id of ids) {
      const found = evidenceById.get(id);
      if (found) records.push(found);
    }
    return records;
  }

  function offersForVariant(
    variantId: string,
    opts?: { readonly includeNonExact?: boolean },
  ): readonly SupplierOffer[] {
    const exact = exactOffersByVariantId.get(variantId) ?? [];
    if (!opts?.includeNonExact) return [...exact];
    const directNonExact = directNonExactByVariantId.get(variantId) ?? [];
    const inclusionOnly = inclusionOffersByVariantId.get(variantId) ?? [];
    return [...exact, ...directNonExact, ...inclusionOnly];
  }

  function nonExactOffersForVariant(variantId: string): readonly SupplierOffer[] {
    const directNonExact = directNonExactByVariantId.get(variantId) ?? [];
    const inclusionOnly = inclusionOffersByVariantId.get(variantId) ?? [];
    return [...directNonExact, ...inclusionOnly];
  }

  return {
    dataset,
    getEvidence(id: string): EvidenceRecord | undefined {
      return evidenceById.get(id);
    },
    getPart(id: string): ManufacturerPart | undefined {
      return partsById.get(id);
    },
    getVariant(id: string): PartVariant | undefined {
      return variantsById.get(id);
    },
    getOffer(id: string): SupplierOffer | undefined {
      return offersById.get(id);
    },
    variantsForPart(partId: string): readonly PartVariant[] {
      return [...(variantsByPartId.get(partId) ?? [])];
    },
    offersForVariant,
    offersBySeller(sellerId: string): readonly SupplierOffer[] {
      return [...(offersBySellerId.get(sellerId) ?? [])];
    },
    findBySku(sku: string): readonly SupplierOffer[] {
      const normalized = sku.trim().toLowerCase();
      if (!normalized) return [];
      return [...(offersBySku.get(normalized) ?? [])];
    },
    findByCatalogProfile(profileId: string): CatalogProfileMatch {
      const normalized = profileId.trim();
      if (!normalized) return { profileId: '', parts: [], variants: [], offers: [] };
      const matchedParts = dataset.parts
        .filter((part) => part.catalogProfileId === normalized)
        .sort((a, b) => compareLex(a.id, b.id));
      const matchedVariants = dataset.variants
        .filter((variant) => {
          const part = partsById.get(variant.partId);
          const effectiveProfile = variant.catalogProfileId ?? part?.catalogProfileId;
          return effectiveProfile === normalized;
        })
        .sort((a, b) => compareLex(a.id, b.id));
      const offerMap = new Map<string, SupplierOffer>();
      for (const variant of matchedVariants) {
        for (const offer of exactOffersByVariantId.get(variant.id) ?? []) {
          offerMap.set(offer.id, offer);
        }
      }
      const matchedOffers = [...offerMap.values()].sort((a, b) => compareLex(a.id, b.id));
      return {
        profileId: normalized,
        parts: matchedParts,
        variants: matchedVariants,
        offers: matchedOffers,
      };
    },
    searchVariants(query: string, opts?: VariantSearchOptions): readonly PartVariant[] {
      const cleaned = query
        .replace(/[\p{Cc}\ud800-\udfff\ufffe\uffff]/gu, ' ')
        .trim()
        .toLowerCase();
      const tokens = cleaned ? cleaned.split(/\s+/).filter((t) => t.length > 0) : [];

      const scored: { readonly variant: PartVariant; readonly rank: number }[] = [];
      for (const variant of canonicalVariants) {
        const part = partsById.get(variant.partId);
        if (!part) continue;
        if (opts?.category && part.category !== opts.category) continue;
        if (opts?.terminal && !variant.terminals.includes(opts.terminal)) continue;
        if (opts?.brandedOnly && !part.branded) continue;
        const relatedOffers = offersForVariant(variant.id, { includeNonExact: true });
        if (opts?.sellerId && !relatedOffers.some((o) => o.sellerId === opts.sellerId)) continue;

        if (tokens.length === 0) {
          scored.push({ variant, rank: 2 });
          continue;
        }

        const directExactOrKitOffers = [
          ...(exactOffersByVariantId.get(variant.id) ?? []),
          ...(directNonExactByVariantId.get(variant.id) ?? []).filter(
            (o) => o.matchStatus === 'kit-bundle',
          ),
        ];
        const exactSkus = directExactOrKitOffers
          .map((o) => o.sku?.toLowerCase() ?? '')
          .filter((s) => s.length > 0);
        const skus = relatedOffers
          .map((o) => o.sku?.toLowerCase() ?? '')
          .filter((s) => s.length > 0);
        const sellers = relatedOffers.map((o) => o.sellerName.toLowerCase());
        const exactKeys = [
          variant.id.toLowerCase(),
          variant.mpn?.toLowerCase() ?? '',
          part.id.toLowerCase(),
          part.catalogProfileId?.toLowerCase() ?? '',
          variant.catalogProfileId?.toLowerCase() ?? '',
          ...exactSkus,
        ].filter((s) => s.length > 0);

        const haystack = [
          variant.id,
          variant.label,
          variant.mpn ?? '',
          variant.revision ?? '',
          variant.catalogProfileId ?? '',
          variant.mountingNote ?? '',
          ...variant.terminals,
          part.id,
          part.manufacturer,
          part.family,
          part.model,
          part.category,
          part.catalogProfileId ?? '',
          part.kitItemId ?? '',
          ...skus,
          ...sellers,
        ]
          .join(' ')
          .toLowerCase();

        if (!tokens.every((token) => haystack.includes(token))) continue;

        let rank = 2;
        if (exactKeys.includes(cleaned)) {
          rank = 0;
        } else if (
          `${part.manufacturer} ${part.model} ${variant.label}`.toLowerCase().includes(cleaned)
        ) {
          rank = 1;
        }
        scored.push({ variant, rank });
      }

      scored.sort((a, b) => a.rank - b.rank || compareLex(a.variant.id, b.variant.id));
      return scored.map((entry) => entry.variant);
    },
    compareVariants(variantId: string): VariantComparison | undefined {
      const variant = variantsById.get(variantId);
      if (!variant) return undefined;
      const part = partsById.get(variant.partId);
      if (!part) return undefined;
      const evidence = resolveEvidenceForVariant(variant, part);
      const exactOffers = offersForVariant(variantId);
      const nonExactOffers = nonExactOffersForVariant(variantId);
      const allRelatedOffers = [...exactOffers, ...nonExactOffers];
      const siblings: ComparableVariantEntry[] = [];
      const alternatives: ComparableVariantEntry[] = [];

      const buildEntry = (
        candidate: PartVariant,
        candPart: ManufacturerPart,
        relation: ComparableVariantEntry['relation'],
      ): ComparableVariantEntry => {
        const candEvidence = resolveEvidenceForVariant(candidate, candPart);
        const candAll = offersForVariant(candidate.id, { includeNonExact: true });
        return {
          variant: candidate,
          part: candPart,
          relation,
          exactOffers: offersForVariant(candidate.id),
          differences: diffVariants(variant, part, candidate, candPart),
          unknowns: collectVariantUnknowns(candidate, candPart),
          conflicts: collectVariantConflicts(candidate, candEvidence, candAll),
        };
      };

      for (const candidate of canonicalVariants) {
        if (canShareVariantIdentity(variant, candidate)) continue;
        const candPart = partsById.get(candidate.partId);
        if (!candPart) continue;
        if (candidate.partId === variant.partId) {
          siblings.push(buildEntry(candidate, candPart, 'same-part-sibling'));
        } else if (candPart.category === part.category) {
          alternatives.push(buildEntry(candidate, candPart, 'same-category-alternative'));
        }
      }

      return {
        variant,
        part,
        evidence,
        exactOffers,
        nonExactOffers,
        missingEvidence: evidence.length === 0,
        unknowns: collectVariantUnknowns(variant, part),
        conflicts: collectVariantConflicts(variant, evidence, allRelatedOffers),
        siblings,
        alternatives,
      };
    },
    allPublicUrls(): readonly string[] {
      const urls = new Set<string>();
      for (const record of dataset.evidence) {
        if (
          record.kind !== 'builder-measurement' &&
          record.kind !== 'private-quote' &&
          record.url.length > 0
        ) {
          urls.add(record.url);
        }
      }
      for (const offer of dataset.offers) {
        if (offer.sourceKind !== 'user-custom' && offer.url.length > 0) {
          urls.add(offer.url);
        }
      }
      return [...urls].sort(compareLex);
    },
  };
}
