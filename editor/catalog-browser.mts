import { supplierCatalog, supplierCatalogDataset } from '../hardware/supplier-catalog.mjs';
import {
  BROOK_BOARD_VARIANT_IDS,
  brookBoardSpecs,
  type BrookBoardSpec,
} from '../hardware/brook-encoders.mjs';
import {
  PART_CATEGORIES,
  TERMINAL_TYPES,
  validateIsoDate,
  validateSafePublicUrl,
  validateSafeText,
  type EvidenceRecord,
  type ManufacturerPart,
  type OfferAvailability,
  type OfferInclusionStatus,
  type OfferMatchStatus,
  type PartCategory,
  type PartVariant,
  type SupplierOffer,
  type TerminalType,
  type VariantComparison,
  type VariantDifference,
} from '../hardware/supplier-schema.mjs';
import { hardwareCatalog } from '../hardware/catalog.mjs';
import {
  applyButtonProfile,
  getButtonProfile,
  retainerConflictWarnings,
  thicknessNote,
} from '../hardware/button-profiles.mjs';
import { deckOptions } from '../hardware/deck-profiles.mjs';
import {
  PART_TYPES,
  inspectDesign,
  isButtonControl,
  machiningProjection,
  mountingThickness,
  normalizeDesign,
  type Component,
  type Design,
} from '../model.mjs';

const MM_PER_INCH = 25.4;
const HOLE_MATCH_EPSILON_IN = 0.0001;
const MAX_CUSTOM_ENTRIES = 100;

export const CUSTOM_CATALOG_STORAGE_KEY = 'arcade-planner/custom-catalog-v1';

export const MOUNTING_FILTERS = ['24', '28.5', '28.575', '30', '35', 'unknown'] as const;
export type MountingFilter = (typeof MOUNTING_FILTERS)[number];

export interface CanonicalCatalogIdentity {
  readonly rawInput: string;
  readonly status: 'catalog-variant' | 'hardware-profile' | 'deck-profile' | 'generic' | 'unknown';
  readonly canonicalId: string;
  readonly displayLabel: string;
  readonly partId?: string;
  readonly variantId?: string;
  readonly profileId?: string;
  readonly controlKind?: string;
  readonly customDimensions?: boolean;
  readonly unknownRevision?: boolean;
}

export interface BudgetCatalogTarget {
  readonly refId?: string;
  readonly category?: PartCategory;
  readonly controlKind?: string;
  readonly customDimensions: boolean;
}

export interface CatalogFilter {
  readonly query?: string;
  readonly category?: PartCategory | '';
  readonly terminal?: TerminalType | '';
  readonly sellerId?: string;
  readonly mounting?: MountingFilter | '';
}

export interface CustomCatalogEntry {
  readonly id: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly category: PartCategory;
  readonly terminal: TerminalType;
  readonly mountingHoleMm: number | null;
  readonly sellerName: string;
  readonly sku: string;
  readonly url: string;
  readonly notes: string;
  readonly createdOn: string;
}

export interface CustomCatalogDraft {
  readonly manufacturer: string;
  readonly model: string;
  readonly category: PartCategory;
  readonly terminal: TerminalType;
  readonly mountingHoleMm: number | null;
  readonly sellerName?: string;
  readonly sku?: string;
  readonly url?: string;
  readonly notes?: string;
}

export interface CatalogQueryResult {
  readonly variants: readonly PartVariant[];
  readonly customEntries: readonly CustomCatalogEntry[];
  readonly totalPublic: number;
  readonly totalCustom: number;
}

export interface SubstitutionPreview {
  readonly ok: boolean;
  readonly error?: string;
  readonly partId: string;
  readonly partLabel: string;
  readonly variantId: string;
  readonly profileId: string;
  readonly currentIdentity: CanonicalCatalogIdentity;
  readonly proposedIdentity: CanonicalCatalogIdentity;
  readonly hadCustomHole: boolean;
  readonly preserveMeasuredHole: boolean;
  readonly currentHoleIn: number | null;
  readonly nextHoleIn: number | null;
  readonly currentDiameterIn: number;
  readonly nextDiameterIn: number;
  readonly thicknessSummary: string;
  readonly guardNotice: string;
  readonly warnings: readonly string[];
  readonly machiningHold?: string;
  readonly nextDesign?: Design;
}

export interface CatalogBrowserOptions {
  readonly profileId?: string | undefined;
  readonly initialProfileId?: string | undefined;
  readonly variantId?: string | undefined;
  readonly itemId?: string | undefined;
  readonly query?: string | undefined;
  readonly category?: PartCategory | undefined;
  readonly kind?: Component['kind'] | undefined;
  readonly trigger?: HTMLElement | null | undefined;
  readonly getDesign?: (() => Design) | undefined;
  readonly getPart?: (() => Component | undefined) | undefined;
  readonly commit?: ((next: Design, message?: string) => void) | undefined;
  readonly safe?: ((action: () => void) => void) | undefined;
  readonly onSelectProfile?: ((profileId: string) => void) | undefined;
  readonly onApplied?: ((profileId: string) => void) | undefined;
}

const CATEGORY_LABELS: Readonly<Record<PartCategory, string>> = {
  button: 'Pushbutton',
  lever: 'Joystick / Lever',
  switch: 'Microswitch',
  encoder: 'Encoder PCB',
  harness: 'Wiring harness',
  adapter: 'Adapter',
  usb: 'USB passthrough',
  kit: 'DIY kit',
  accessory: 'Accessory',
  controller: 'Finished controller',
};

const TERMINAL_LABELS: Readonly<Record<TerminalType, string>> = {
  '.110-quick-disconnect': '.110" (2.8 mm) QD',
  '.187-quick-disconnect': '.187" (4.8 mm) QD',
  '.250-quick-disconnect': '.250" (6.3 mm) QD',
  '5-pin-jst-ph': '5-pin JST PH',
  '20-pin-header': '20-pin .100" header',
  '4-pin-jst-ph': '4-pin JST PH',
  'screw-terminal': 'Screw terminal',
  'solder-pad': 'Solder pad',
  'usb-b': 'USB-B',
  'usb-c': 'USB-C',
  'usb-a-passthrough': 'USB-A passthrough',
  'jst-2mm-battery': 'JST 2.0 mm battery',
  unknown: 'Unknown / unverified',
};

const TERMINAL_ALIASES: Readonly<Record<TerminalType, string>> = {
  '.110-quick-disconnect': '.110 2.8mm spade quick disconnect',
  '.187-quick-disconnect': '.187 4.8mm spade quick disconnect',
  '.250-quick-disconnect': '.250 6.3mm 6.35mm spade quick disconnect',
  '5-pin-jst-ph': '5-pin jst ph',
  '20-pin-header': '20-pin header .100',
  '4-pin-jst-ph': '4-pin jst ph l3 r3 touchpad',
  'screw-terminal': 'screw terminal block',
  'solder-pad': 'solder pad breakout',
  'usb-b': 'usb-b usb type-b',
  'usb-c': 'usb-c usb type-c',
  'usb-a-passthrough': 'usb-a passthrough feed-through neutrik',
  'jst-2mm-battery': 'jst 2mm battery wireless lithium',
  unknown: 'unknown',
};

const MOUNTING_LABELS: Readonly<Record<MountingFilter, string>> = {
  '24': '24 mm',
  '28.5': '28.5 mm (IL M28)',
  '28.575': '28.575 mm (1-1/8 in)',
  '30': '30 mm',
  '35': '35 mm (lever opening)',
  unknown: 'Unspecified / non-panel',
};

const MATCH_STATUS_LABELS: Readonly<Record<OfferMatchStatus, string>> = {
  'exact-match': 'Exact match',
  'option-dependent': 'Option-dependent',
  'kit-bundle': 'Kit / bundle',
  'variant-conflict': 'Variant conflict',
  discontinued: 'Discontinued',
  unavailable: 'Unavailable / unverified',
  unverified: 'Unverified',
};

const AVAILABILITY_LABELS: Readonly<Record<OfferAvailability, string>> = {
  'in-stock': 'Observed in stock',
  'sold-out': 'Observed sold out',
  discontinued: 'Discontinued',
  unverified: 'Availability unverified',
};

const INCLUSION_LABELS: Readonly<Record<OfferInclusionStatus, string>> = {
  'default-included': 'Included',
  'paid-addon': 'Paid add-on',
  'sold-separately': 'Sold separately',
  unknown: 'Inclusion unknown',
};

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function formatCanonicalId(partId: string, variantId: string): string {
  return partId === variantId ? variantId : `${partId} / ${variantId}`;
}

function primaryVariantForPart(partId: string): PartVariant | undefined {
  return supplierCatalogDataset.variants.find((variant) => variant.partId === partId);
}

function primaryVariantForProfile(profileId: string): PartVariant | undefined {
  return supplierCatalogDataset.variants.find((variant) => {
    const part = supplierCatalog.getPart(variant.partId);
    return (variant.catalogProfileId ?? part?.catalogProfileId) === profileId;
  });
}

function categoryForControlKind(kind: string | undefined): PartCategory | undefined {
  if (kind === 'button' || kind === 'auxiliary') return 'button';
  if (kind === 'stick') return 'lever';
  return undefined;
}

export function extractBudgetCatalogTarget(itemId: string): BudgetCatalogTarget {
  const trimmed = itemId.trim();
  if (trimmed.startsWith('control:')) {
    const sizeIndex = trimmed.indexOf(':size:');
    const customDimensions = sizeIndex !== -1;
    const base = customDimensions ? trimmed.slice(0, sizeIndex) : trimmed;
    const segments = base.split(':');
    const controlKind = segments[1] ?? '';
    const category = categoryForControlKind(controlKind);
    const rest = segments.slice(2);
    if (rest.length === 0 || rest[0] === 'pcb') {
      return {
        ...(category ? { category } : {}),
        ...(controlKind ? { controlKind } : {}),
        customDimensions,
      };
    }
    const refId =
      rest.length >= 2 && (controlKind === 'trackball' || controlKind === 'spinner')
        ? `${rest[0]}/${rest.slice(1).join(':')}`
        : rest.join(':');
    return {
      refId,
      ...(category ? { category } : {}),
      ...(controlKind ? { controlKind } : {}),
      customDimensions,
    };
  }
  if (
    trimmed.startsWith('wiring:board:') ||
    trimmed.startsWith('pcb:') ||
    trimmed.startsWith('board:') ||
    trimmed.startsWith('electronics:')
  ) {
    return { category: 'encoder', customDimensions: false };
  }
  if (trimmed.startsWith('kit:')) {
    const key = trimmed.slice(4);
    const category: PartCategory | undefined =
      key === 'button'
        ? 'button'
        : key === 'stick' || key === 'joystick'
          ? 'lever'
          : key === 'encoder'
            ? 'encoder'
            : key === 'bundle'
              ? 'kit'
              : undefined;
    return { ...(category ? { category } : {}), customDimensions: false };
  }
  return { customDimensions: false };
}

function resolveDeckIdentity(
  key: string,
  rawInput: string,
  controlKind?: string,
  customDimensions?: boolean,
): CanonicalCatalogIdentity | undefined {
  const slash = key.indexOf('/');
  const colon = key.indexOf(':');
  const split = slash !== -1 ? slash : colon;
  if (split === -1) return undefined;
  const profileId = key.slice(0, split);
  const optionId = key.slice(split + 1);
  for (const kind of ['trackball', 'spinner'] as const) {
    const option = deckOptions(kind).find(
      (entry) => entry.profile.id === profileId && entry.id === optionId,
    );
    if (option) {
      return {
        rawInput,
        status: 'deck-profile',
        canonicalId: `${option.profile.id}/${option.id}`,
        profileId: option.profile.id,
        displayLabel: `${option.profile.manufacturer} ${option.profile.model} — ${option.label}`,
        ...(controlKind ? { controlKind } : {}),
        ...(customDimensions ? { customDimensions } : {}),
      };
    }
  }
  return undefined;
}

export function canonicalCatalogIdentity(profileIdOrItemId: string): CanonicalCatalogIdentity {
  const rawInput = profileIdOrItemId.trim();
  if (!rawInput) {
    return {
      rawInput: '',
      status: 'generic',
      canonicalId: '',
      displayLabel: 'Generic / no hardware reference',
    };
  }

  let lookupKey = rawInput;
  let controlKind: string | undefined;
  let customDimensions = false;

  if (
    rawInput.startsWith('control:') ||
    rawInput.startsWith('wiring:board:') ||
    rawInput.startsWith('pcb:') ||
    rawInput.startsWith('board:') ||
    rawInput.startsWith('electronics:') ||
    rawInput.startsWith('kit:')
  ) {
    const target = extractBudgetCatalogTarget(rawInput);
    controlKind = target.controlKind;
    customDimensions = target.customDimensions;
    if (!target.refId) {
      return {
        rawInput,
        status: 'generic',
        canonicalId: '',
        displayLabel: controlKind ? `Generic ${controlKind}` : 'Generic hardware item',
        ...(controlKind ? { controlKind } : {}),
        ...(customDimensions ? { customDimensions } : {}),
      };
    }
    lookupKey = target.refId;
  }

  const fromVariant = (variant: PartVariant): CanonicalCatalogIdentity | undefined => {
    const part = supplierCatalog.getPart(variant.partId);
    if (!part) return undefined;
    const profileId = variant.catalogProfileId ?? part.catalogProfileId;
    return {
      rawInput,
      status: 'catalog-variant',
      canonicalId: formatCanonicalId(part.id, variant.id),
      partId: part.id,
      variantId: variant.id,
      ...(profileId !== undefined ? { profileId } : {}),
      ...(controlKind !== undefined ? { controlKind } : {}),
      ...(customDimensions ? { customDimensions } : {}),
      displayLabel: `${part.manufacturer} ${part.model} — ${variant.label}`,
    };
  };

  const directVariant = supplierCatalog.getVariant(lookupKey);
  if (directVariant) {
    const resolved = fromVariant(directVariant);
    if (resolved) return resolved;
  }

  const directPart = supplierCatalog.getPart(lookupKey);
  if (directPart) {
    const variant = primaryVariantForPart(directPart.id);
    if (variant) {
      const resolved = fromVariant(variant);
      if (resolved) return resolved;
    }
  }

  const profileVariant = primaryVariantForProfile(lookupKey);
  if (profileVariant) {
    const resolved = fromVariant(profileVariant);
    if (resolved) return resolved;
  }

  const directOffer = supplierCatalog.getOffer(lookupKey);
  if (directOffer?.variantId) {
    const offerVariant = supplierCatalog.getVariant(directOffer.variantId);
    if (offerVariant) {
      const resolved = fromVariant(offerVariant);
      if (resolved) return resolved;
    }
  }

  const hwProfile = hardwareCatalog.profiles.find((profile) => profile.id === lookupKey);
  if (hwProfile) {
    return {
      rawInput,
      status: 'hardware-profile',
      canonicalId: hwProfile.id,
      profileId: hwProfile.id,
      ...(controlKind !== undefined ? { controlKind } : {}),
      ...(customDimensions ? { customDimensions } : {}),
      displayLabel: `${hwProfile.manufacturer} ${hwProfile.model}`,
    };
  }

  const deck = resolveDeckIdentity(lookupKey, rawInput, controlKind, customDimensions);
  if (deck) return deck;

  return {
    rawInput,
    status: 'unknown',
    canonicalId: lookupKey,
    unknownRevision: true,
    ...(controlKind !== undefined ? { controlKind } : {}),
    ...(customDimensions ? { customDimensions } : {}),
    displayLabel: `Unknown hardware revision (${lookupKey})`,
  };
}

export function safeExternalHref(rawUrl: string): string | null {
  if (!rawUrl.trim()) return null;
  try {
    return validateSafePublicUrl(rawUrl);
  } catch {
    return null;
  }
}

function matchesMounting(holeMm: number | null | undefined, filter: MountingFilter | ''): boolean {
  if (!filter) return true;
  if (filter === 'unknown') return holeMm == null;
  if (holeMm == null) return false;
  return Math.abs(holeMm - Number(filter)) < 0.001;
}

function normalizeQueryTokens(query: string): {
  readonly cleaned: string;
  readonly tokens: readonly string[];
} {
  const cleaned = query
    .replace(/[\p{Cc}\ud800-\udfff\ufffe\uffff]/gu, ' ')
    .trim()
    .toLowerCase();
  const tokens = cleaned
    ? cleaned
        .split(/\s+/)
        .map((token) => token.replace(/^["']+|["']+$/g, ''))
        .filter((token) => token.length > 0)
    : [];
  return { cleaned: cleaned.replace(/^["']+|["']+$/g, ''), tokens };
}

function uniqueSellers(): readonly { readonly id: string; readonly name: string }[] {
  const map = new Map<string, string>();
  for (const offer of supplierCatalogDataset.offers) {
    if (!map.has(offer.sellerId)) map.set(offer.sellerId, offer.sellerName);
  }
  return [...map.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => compareLex(a.name, b.name) || compareLex(a.id, b.id));
}

export function queryCatalogVariants(
  filter: CatalogFilter,
  customEntries: readonly CustomCatalogEntry[] = [],
): CatalogQueryResult {
  const { cleaned, tokens } = normalizeQueryTokens(filter.query ?? '');
  const category = filter.category ?? '';
  const terminal = filter.terminal ?? '';
  const sellerId = filter.sellerId ?? '';
  const mounting = filter.mounting ?? '';

  const scored: { readonly variant: PartVariant; readonly rank: number }[] = [];
  for (const variant of supplierCatalogDataset.variants) {
    const part = supplierCatalog.getPart(variant.partId);
    if (!part) continue;
    if (category && part.category !== category) continue;
    if (terminal && !variant.terminals.includes(terminal)) continue;
    if (!matchesMounting(variant.mountingHoleMm, mounting)) continue;

    const allOffers = supplierCatalog.offersForVariant(variant.id, { includeNonExact: true });
    if (sellerId && !allOffers.some((offer) => offer.sellerId === sellerId)) continue;

    if (tokens.length === 0) {
      scored.push({ variant, rank: 2 });
      continue;
    }

    const exactOffers = supplierCatalog.offersForVariant(variant.id);
    const directKitOffers = allOffers.filter(
      (offer) => offer.variantId === variant.id && offer.matchStatus === 'kit-bundle',
    );
    const directExactOrKitOffers = [...exactOffers, ...directKitOffers];
    const exactOfferIds = directExactOrKitOffers.map((offer) => offer.id.toLowerCase());
    const exactOfferSkus = directExactOrKitOffers
      .map((offer) => offer.sku?.toLowerCase() ?? '')
      .filter((sku) => sku.length > 0);
    const offerIds = allOffers.map((offer) => offer.id.toLowerCase());
    const offerSkus = allOffers
      .map((offer) => offer.sku?.toLowerCase() ?? '')
      .filter((sku) => sku.length > 0);
    const offerTitles = allOffers.map((offer) => offer.title.toLowerCase());
    const offerSellers = allOffers.map(
      (offer) => `${offer.sellerId.toLowerCase()} ${offer.sellerName.toLowerCase()}`,
    );
    const offerStatuses = allOffers.map(
      (offer) => `${offer.matchStatus.toLowerCase()} ${offer.availability.toLowerCase()}`,
    );
    const terminalSearch = variant.terminals.map(
      (item) => `${item} ${TERMINAL_ALIASES[item]} ${TERMINAL_LABELS[item]}`,
    );
    const mountingSearch =
      variant.mountingHoleMm == null
        ? 'unknown'
        : `${variant.mountingHoleMm} ${variant.mountingHoleMm}mm`;

    const exactKeys = [
      variant.id.toLowerCase(),
      variant.mpn?.toLowerCase() ?? '',
      part.id.toLowerCase(),
      part.catalogProfileId?.toLowerCase() ?? '',
      variant.catalogProfileId?.toLowerCase() ?? '',
      ...exactOfferSkus,
      ...exactOfferIds,
    ].filter((value) => value.length > 0);

    const haystack = [
      variant.id,
      variant.label,
      variant.mpn ?? '',
      variant.revision ?? '',
      variant.catalogProfileId ?? '',
      variant.mountingNote ?? '',
      mountingSearch,
      ...terminalSearch,
      part.id,
      part.manufacturer,
      part.family,
      part.model,
      part.category,
      CATEGORY_LABELS[part.category],
      part.catalogProfileId ?? '',
      part.kitItemId ?? '',
      ...offerIds,
      ...offerSkus,
      ...offerTitles,
      ...offerSellers,
      ...offerStatuses,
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

  const matchedCustom = customEntries.filter((entry) => {
    if (category && entry.category !== category) return false;
    if (terminal && entry.terminal !== terminal) return false;
    if (sellerId) return false;
    if (!matchesMounting(entry.mountingHoleMm, mounting)) return false;
    if (tokens.length === 0) return true;
    const haystack = [
      entry.id,
      entry.manufacturer,
      entry.model,
      entry.category,
      CATEGORY_LABELS[entry.category],
      entry.terminal,
      TERMINAL_ALIASES[entry.terminal],
      entry.mountingHoleMm == null
        ? 'unknown'
        : `${entry.mountingHoleMm} ${entry.mountingHoleMm}mm`,
      entry.sellerName,
      entry.sku,
      entry.notes,
      'local custom',
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });

  return {
    variants: scored.map((entry) => entry.variant),
    customEntries: matchedCustom,
    totalPublic: supplierCatalogDataset.variants.length,
    totalCustom: customEntries.length,
  };
}

export function hasCustomMeasuredHole(part: Component): boolean {
  if (part.hole === null) return false;
  if (part.hardwareProfileId) {
    const profile = getButtonProfile(part.hardwareProfileId);
    if (!profile) return true;
    if (profile.holeDiameterMm === null) return true;
    return Math.abs(part.hole - profile.holeDiameterMm / MM_PER_INCH) > HOLE_MATCH_EPSILON_IN;
  }
  const defaults = PART_TYPES[part.kind];
  if (defaults.hole === null) return true;
  return Math.abs(part.hole - defaults.hole) > HOLE_MATCH_EPSILON_IN;
}

export function buildSubstitutionPreview(
  design: Design,
  partId: string,
  variantId: string,
  preserveMeasuredHole?: boolean,
): SubstitutionPreview {
  const source = normalizeDesign(design);
  const part = source.parts.find((item) => item.id === partId);
  const variant = supplierCatalog.getVariant(variantId);
  const manufacturerPart = variant ? supplierCatalog.getPart(variant.partId) : undefined;
  const profileId = variant?.catalogProfileId ?? manufacturerPart?.catalogProfileId ?? '';
  const profile = profileId ? getButtonProfile(profileId) : undefined;
  const currentIdentity = canonicalCatalogIdentity(
    part?.catalogVariantId ?? part?.hardwareProfileId ?? '',
  );
  const proposedIdentity = canonicalCatalogIdentity(variantId);
  const hadCustomHole = part ? hasCustomMeasuredHole(part) : false;
  const keepHole = preserveMeasuredHole ?? hadCustomHole;

  const baseError = (error: string): SubstitutionPreview => ({
    ok: false,
    error,
    partId,
    partLabel: part?.label ?? partId,
    variantId,
    profileId,
    currentIdentity,
    proposedIdentity,
    hadCustomHole,
    preserveMeasuredHole: keepHole,
    currentHoleIn: part?.hole ?? null,
    nextHoleIn: part?.hole ?? null,
    currentDiameterIn: part?.diameter ?? 0,
    nextDiameterIn: part?.diameter ?? 0,
    thicknessSummary: 'Unavailable',
    guardNotice: 'No changes will be applied; quotes and orders untouched.',
    warnings: [],
    ...(variant?.machiningHold ? { machiningHold: variant.machiningHold } : {}),
  });

  if (!part || !isButtonControl(part.kind)) {
    return baseError('Select a button or auxiliary control to preview a button substitution.');
  }
  if (!variant || !manufacturerPart || !profile) {
    return baseError(
      'This catalog entry does not have a documented button geometry profile that can be applied directly.',
    );
  }

  try {
    let nextDesign: Design;
    if (keepHole) {
      const nextDiameter =
        profile.flangeDiameterMm === null ? part.diameter : profile.flangeDiameterMm / MM_PER_INCH;
      if (part.hole !== null && part.hole > nextDiameter) {
        return baseError(
          'The preserved measured hole exceeds the proposed flange diameter. Uncheck "Preserve measured opening" or adjust the outer diameter first.',
        );
      }
      nextDesign = normalizeDesign({
        ...source,
        parts: source.parts.map((item) =>
          item.id === part.id
            ? {
                ...item,
                diameter: nextDiameter,
                hardwareProfileId: profile.id,
                catalogVariantId: variant.id,
              }
            : item,
        ),
      });
    } else {
      const profiled = applyButtonProfile(source, part.id, profile.id);
      nextDesign = normalizeDesign({
        ...profiled,
        parts: profiled.parts.map((item) =>
          item.id === part.id ? { ...item, catalogVariantId: variant.id } : item,
        ),
      });
    }

    const updated = nextDesign.parts.find((item) => item.id === part.id);
    if (!updated) return baseError('Selected component became unavailable.');

    const beforeWarnings = new Set(inspectDesign(source));
    const addedWarnings = inspectDesign(nextDesign).filter(
      (warning) => !beforeWarnings.has(warning),
    );
    const effectiveThickness = mountingThickness(nextDesign, updated);
    const localThickness =
      updated.recess !== undefined ||
      (effectiveThickness !== null && effectiveThickness < nextDesign.panel.thickness);
    const thicknessSummary = thicknessNote(profile, effectiveThickness, localThickness);
    const warnings = [
      ...addedWarnings,
      ...machiningProjection(nextDesign).warnings,
      ...retainerConflictWarnings(nextDesign),
    ];

    const openingRetained =
      keepHole || profile.holeDiameterMm === null || updated.hole === part.hole;
    const guardNotice = openingRetained
      ? 'Measured opening preserved; quotes and orders untouched.'
      : 'Opening updates to documented nominal reference; quotes and orders untouched.';

    return {
      ok: true,
      partId: part.id,
      partLabel: part.label,
      variantId: variant.id,
      profileId: profile.id,
      currentIdentity,
      proposedIdentity,
      hadCustomHole,
      preserveMeasuredHole: keepHole,
      currentHoleIn: part.hole,
      nextHoleIn: updated.hole,
      currentDiameterIn: part.diameter,
      nextDiameterIn: updated.diameter,
      thicknessSummary,
      guardNotice,
      warnings,
      ...(variant.machiningHold ? { machiningHold: variant.machiningHold } : {}),
      nextDesign,
    };
  } catch (error) {
    return baseError(error instanceof Error ? error.message : String(error));
  }
}

function asObjectRecord(raw: unknown, name: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid ${name}: expected an object.`);
  }
  return Object.fromEntries(Object.entries(raw));
}

function validateEnumValue<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fieldName: string,
): T {
  const found = allowed.find((value) => value === raw);
  if (found === undefined) throw new Error(`Invalid ${fieldName}: unsupported value.`);
  return found;
}

export function validateCustomCatalogEntry(raw: unknown): CustomCatalogEntry {
  const r = asObjectRecord(raw, 'customCatalogEntry');
  const id = validateSafeText(r['id'], 96, 'customCatalogEntry.id');
  if (!/^custom-[a-z0-9-]+$/.test(id)) {
    throw new Error('Invalid customCatalogEntry.id: expected a custom-* canonical identifier.');
  }
  const manufacturer = validateSafeText(r['manufacturer'], 128, 'manufacturer');
  const model = validateSafeText(r['model'], 128, 'model');
  const category = validateEnumValue(r['category'], PART_CATEGORIES, 'category');
  const terminal = validateEnumValue(r['terminal'], TERMINAL_TYPES, 'terminal');
  const rawHole = r['mountingHoleMm'];
  let mountingHoleMm: number | null;
  if (rawHole === null || rawHole === undefined || rawHole === '') {
    mountingHoleMm = null;
  } else if (
    typeof rawHole === 'number' &&
    Number.isFinite(rawHole) &&
    rawHole > 0 &&
    rawHole <= 500
  ) {
    mountingHoleMm = rawHole;
  } else {
    throw new Error('Invalid mounting hole: enter a positive millimeter value or leave blank.');
  }
  const sellerName = validateSafeText(r['sellerName'] ?? '', 128, 'sellerName', {
    allowEmpty: true,
  });
  const sku = validateSafeText(r['sku'] ?? '', 128, 'sku', { allowEmpty: true });
  const rawUrlValue = r['url'];
  if (rawUrlValue !== undefined && rawUrlValue !== null && typeof rawUrlValue !== 'string') {
    throw new Error('Invalid url: expected a string.');
  }
  const rawUrl = typeof rawUrlValue === 'string' ? rawUrlValue.trim() : '';
  const url = rawUrl === '' ? '' : validateSafePublicUrl(rawUrl);
  const notes = validateSafeText(r['notes'] ?? '', 512, 'notes', { allowEmpty: true });
  const createdOn = validateIsoDate(r['createdOn'], 'createdOn');
  return {
    id,
    manufacturer,
    model,
    category,
    terminal,
    mountingHoleMm,
    sellerName,
    sku,
    url,
    notes,
    createdOn,
  };
}

function defaultStorage(): Storage | undefined {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function readCustomCatalogEntries(
  storage: Pick<Storage, 'getItem'> | undefined = defaultStorage(),
): CustomCatalogEntry[] {
  if (!storage) return [];
  try {
    const text = storage.getItem(CUSTOM_CATALOG_STORAGE_KEY);
    if (!text) return [];
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    const entries: CustomCatalogEntry[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (entries.length >= MAX_CUSTOM_ENTRIES) break;
      try {
        const entry = validateCustomCatalogEntry(item);
        if (!seen.has(entry.id)) {
          seen.add(entry.id);
          entries.push(entry);
        }
      } catch {
        // Ignore corrupt entries instead of breaking catalog reads.
      }
    }
    return entries;
  } catch {
    return [];
  }
}

export function saveCustomCatalogEntries(
  entries: readonly CustomCatalogEntry[],
  storage: Pick<Storage, 'setItem'> | undefined = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const sanitized = entries
      .slice(0, MAX_CUSTOM_ENTRIES)
      .map((item) => validateCustomCatalogEntry(item));
    storage.setItem(CUSTOM_CATALOG_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

function makeCustomId(
  manufacturer: string,
  model: string,
  existing: readonly CustomCatalogEntry[],
): string {
  const slug = `${manufacturer}-${model}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const base = `custom-${slug || 'part'}`;
  const used = new Set(existing.map((item) => item.id));
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}

export function addCustomCatalogEntry(
  draft: CustomCatalogDraft,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = defaultStorage(),
  currentEntries?: readonly CustomCatalogEntry[],
): {
  readonly entry: CustomCatalogEntry;
  readonly entries: CustomCatalogEntry[];
  readonly saved: boolean;
} {
  const existing = currentEntries
    ? currentEntries.map((item) => validateCustomCatalogEntry(item))
    : readCustomCatalogEntries(storage);
  if (existing.length >= MAX_CUSTOM_ENTRIES) {
    throw new Error(`Maximum of ${MAX_CUSTOM_ENTRIES} local custom entries reached.`);
  }
  const today = new Date().toISOString().slice(0, 10);
  const entry = validateCustomCatalogEntry({
    id: makeCustomId(draft.manufacturer, draft.model, existing),
    manufacturer: draft.manufacturer,
    model: draft.model,
    category: draft.category,
    terminal: draft.terminal,
    mountingHoleMm: draft.mountingHoleMm,
    sellerName: draft.sellerName ?? '',
    sku: draft.sku ?? '',
    url: draft.url ?? '',
    notes: draft.notes ?? '',
    createdOn: today,
  });
  const next = [entry, ...existing];
  const saved = saveCustomCatalogEntries(next, storage);
  return { entry, entries: next, saved };
}

export function removeCustomCatalogEntry(
  id: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = defaultStorage(),
  currentEntries?: readonly CustomCatalogEntry[],
): { readonly entries: CustomCatalogEntry[]; readonly saved: boolean } {
  const existing = currentEntries
    ? currentEntries.map((item) => validateCustomCatalogEntry(item))
    : readCustomCatalogEntries(storage);
  const next = existing.filter((entry) => entry.id !== id);
  const saved = saveCustomCatalogEntries(next, storage);
  return { entries: next, saved };
}

function getBrookSpec(variantId: string): BrookBoardSpec | undefined {
  const id = BROOK_BOARD_VARIANT_IDS.find((key) => key === variantId);
  return id ? brookBoardSpecs[id] : undefined;
}

function formatThicknessRange(range: PartVariant['panelThicknessMm']): string {
  if (!range) return 'Not documented';
  const min = range.min === null ? 'unstated min' : `${range.min} mm`;
  const max = range.max === null ? 'unstated max' : `${range.max} mm`;
  return `${min} to ${max}`;
}

function formatDimensions(dims: PartVariant['dimensionsMm']): string {
  if (!dims) return 'Not documented';
  const base = `${dims.width} × ${dims.depth} mm`;
  return dims.height == null ? `${base} (height unverified)` : `${base} × ${dims.height} mm`;
}

function createNode<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createBadge(
  text: string,
  tone: '' | 'exact' | 'warn' | 'conflict' | 'info' = '',
): HTMLSpanElement {
  return createNode('span', tone ? `catalog-badge ${tone}` : 'catalog-badge', text);
}

function createSafeLink(url: string, label: string): HTMLAnchorElement | null {
  const safeHref = safeExternalHref(url);
  if (!safeHref) return null;
  const anchor = createNode('a', '', label);
  anchor.href = safeHref;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}

function renderSpecRow(dl: HTMLDListElement, term: string, value: string | HTMLElement): void {
  dl.append(createNode('dt', '', term));
  const dd = createNode('dd');
  if (typeof value === 'string') dd.textContent = value;
  else dd.append(value);
  dl.append(dd);
}

function renderEvidenceSection(evidence: readonly EvidenceRecord[]): HTMLElement {
  const section = createNode('section', 'catalog-section');
  section.id = 'catalog-evidence';
  section.append(createNode('h3', '', `Manufacturer & source evidence (${evidence.length})`));
  if (evidence.length === 0) {
    section.append(
      createNode(
        'p',
        '',
        'No manufacturer specification or drawing is linked to this entry. Measure physical parts directly.',
      ),
    );
    return section;
  }
  const list = createNode('div', 'catalog-offer-list');
  for (const record of evidence) {
    const card = createNode('article', 'catalog-offer');
    const head = createNode('div', 'catalog-offer-head');
    head.append(
      createNode('strong', '', record.title),
      createBadge(record.kind, record.kind.startsWith('manufacturer') ? 'info' : 'warn'),
    );
    card.append(head);
    const meta = [
      `Reviewed ${record.reviewedOn}`,
      record.revision ? `rev. ${record.revision}` : '',
      record.page ? `p. ${record.page}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    card.append(createNode('p', '', meta));
    if (record.notes) card.append(createNode('p', '', record.notes));
    if (record.conflicts?.length) {
      const conflicts = createNode('ul', 'catalog-bullets');
      for (const item of record.conflicts)
        conflicts.append(createNode('li', '', `Conflict: ${item}`));
      card.append(conflicts);
    }
    const link = createSafeLink(record.url, 'Open reviewed source');
    if (link) card.append(link);
    list.append(card);
  }
  section.append(list);
  return section;
}

function renderOfferCard(offer: SupplierOffer): HTMLElement {
  const card = createNode('article', 'catalog-offer');
  card.dataset['offerId'] = offer.id;
  const head = createNode('div', 'catalog-offer-head');
  const titleWrap = createNode('div');
  titleWrap.append(createNode('strong', '', `${offer.sellerName} — ${offer.title}`));
  const badges = createNode('div', 'catalog-badges');
  badges.append(
    createBadge(
      MATCH_STATUS_LABELS[offer.matchStatus],
      offer.matchStatus === 'exact-match'
        ? 'exact'
        : offer.matchStatus === 'variant-conflict' || offer.matchStatus === 'discontinued'
          ? 'conflict'
          : 'warn',
    ),
    createBadge(
      AVAILABILITY_LABELS[offer.availability],
      offer.availability === 'in-stock'
        ? 'exact'
        : offer.availability === 'sold-out' || offer.availability === 'discontinued'
          ? 'conflict'
          : 'warn',
    ),
  );
  head.append(titleWrap, badges);
  card.append(head);

  const metaParts = [
    `Offer ID: ${offer.id}`,
    offer.sku ? `SKU: ${offer.sku}` : '',
    `Pack: ${offer.packQty} ${offer.packUnit}`,
    `Reviewed ${offer.reviewedOn}`,
  ].filter(Boolean);
  card.append(createNode('p', '', metaParts.join(' · ')));

  if (offer.selectedOptions?.length) {
    card.append(
      createNode(
        'p',
        '',
        'Selected options: ' +
          offer.selectedOptions.map((opt) => `${opt.name}: ${opt.value}`).join(', '),
      ),
    );
  }

  if (offer.referencePrice) {
    const priceText =
      offer.referencePrice.packPrice === null
        ? 'Unobserved'
        : `${offer.referencePrice.currency} ${offer.referencePrice.packPrice.toFixed(2)}`;
    card.append(
      createNode(
        'p',
        '',
        `Reference snapshot (${offer.referencePrice.observedOn}): ${priceText} — verify live price manually.` +
          (offer.referencePrice.note ? ` ${offer.referencePrice.note}` : ''),
      ),
    );
  }

  if (offer.notes) card.append(createNode('p', '', offer.notes));

  if (offer.inclusions.length > 0) {
    const incList = createNode('ul', 'catalog-bullets');
    for (const inc of offer.inclusions) {
      incList.append(
        createNode(
          'li',
          '',
          `${INCLUSION_LABELS[inc.status]}: ${inc.qty} ${inc.unit} — ${inc.label}`,
        ),
      );
    }
    card.append(incList);
  }

  if (offer.conflicts?.length) {
    const box = createNode('div', 'catalog-callout conflict');
    for (const conflict of offer.conflicts)
      box.append(createNode('p', '', `Conflict: ${conflict}`));
    card.append(box);
  }

  if (offer.unresolved?.length) {
    const list = createNode('ul', 'catalog-bullets');
    for (const item of offer.unresolved) list.append(createNode('li', '', item));
    card.append(list);
  }

  const link = createSafeLink(offer.url, `Open ${offer.sellerName} listing`);
  if (link) card.append(link);
  return card;
}

function renderDifferenceList(diffs: readonly VariantDifference[]): HTMLElement {
  const list = createNode('ul', 'catalog-bullets');
  for (const diff of diffs.slice(0, 6)) {
    list.append(createNode('li', '', `${diff.summary}: ${diff.baseline} → ${diff.candidate}`));
  }
  return list;
}

let catalogStyles: Promise<void> | undefined;

export async function openCatalogBrowser(options: CatalogBrowserOptions = {}): Promise<void> {
  const dom = await import('./dom.mjs');
  catalogStyles ??= dom.loadStyles('./catalog.css').catch((err: unknown) => {
    catalogStyles = undefined;
    throw err;
  });
  await catalogStyles.catch(() => undefined);

  const existing = document.getElementById('catalog-browser');
  if (existing instanceof HTMLDialogElement) {
    if (existing.open) existing.close();
    existing.remove();
  }

  const initialRaw =
    options.variantId ?? options.initialProfileId ?? options.profileId ?? options.itemId ?? '';
  const initialIdentity = initialRaw ? canonicalCatalogIdentity(initialRaw) : undefined;
  const initialBudget = options.itemId ? extractBudgetCatalogTarget(options.itemId) : undefined;

  let query = options.query ?? '';
  let category: PartCategory | '' =
    options.category ??
    initialBudget?.category ??
    (initialIdentity?.status === 'generic' || initialIdentity?.status === 'hardware-profile'
      ? (categoryForControlKind(options.kind ?? initialIdentity.controlKind) ?? '')
      : '');
  let terminal: TerminalType | '' = '';
  let sellerId = '';
  let mounting: MountingFilter | '' = '';
  let selectedVariantId =
    initialIdentity?.status === 'catalog-variant' ? (initialIdentity.variantId ?? '') : '';
  let showUnknownBanner = initialIdentity?.status === 'unknown';
  let previewVariantId: string | null = null;
  let preserveHoleChoice: boolean | undefined;
  let customEntries = readCustomCatalogEntries();

  if (selectedVariantId && category) {
    const selectedVariant = supplierCatalog.getVariant(selectedVariantId);
    const selectedPart = selectedVariant
      ? supplierCatalog.getPart(selectedVariant.partId)
      : undefined;
    if (selectedPart && selectedPart.category !== category) {
      category = '';
    }
  }

  const dialog = createNode('dialog');
  dialog.id = 'catalog-browser';
  const eyebrow = createNode('p', 'eyebrow', 'Offline hardware & supplier catalog');
  const title = createNode('h1', '', 'Hardware catalog');
  title.id = 'catalog-browser-title';
  dialog.setAttribute('aria-labelledby', title.id);

  const body = createNode('div', 'dialog-body');
  const contextBar = createNode('div', 'catalog-context');
  contextBar.id = 'catalog-context';

  const unknownBanner = createNode('div', 'catalog-banner');
  unknownBanner.id = 'catalog-unknown-banner';
  unknownBanner.setAttribute('role', 'alert');

  const filtersForm = createNode('div', 'catalog-filters');
  filtersForm.setAttribute('role', 'search');

  const searchInput = createNode('input');
  searchInput.id = 'catalog-search';
  searchInput.type = 'search';
  searchInput.placeholder = 'Model, MPN, SKU, connector, hole mm…';
  searchInput.value = query;
  const searchLabel = createNode('label', '', 'Search');
  searchLabel.append(searchInput);

  const categorySelect = createNode('select');
  categorySelect.id = 'catalog-category';
  categorySelect.add(new Option('All types', ''));
  for (const key of PART_CATEGORIES) {
    categorySelect.add(new Option(CATEGORY_LABELS[key], key));
  }
  categorySelect.value = category;
  const categoryLabel = createNode('label', '', 'Control / part type');
  categoryLabel.append(categorySelect);

  const terminalSelect = createNode('select');
  terminalSelect.id = 'catalog-terminal';
  terminalSelect.add(new Option('All connectors', ''));
  for (const key of TERMINAL_TYPES) {
    terminalSelect.add(new Option(TERMINAL_LABELS[key], key));
  }
  const terminalLabel = createNode('label', '', 'Connector');
  terminalLabel.append(terminalSelect);

  const sellerSelect = createNode('select');
  sellerSelect.id = 'catalog-seller';
  sellerSelect.add(new Option('All sellers', ''));
  for (const seller of uniqueSellers()) {
    sellerSelect.add(new Option(seller.name, seller.id));
  }
  const sellerLabel = createNode('label', '', 'Seller');
  sellerLabel.append(sellerSelect);

  const mountingSelect = createNode('select');
  mountingSelect.id = 'catalog-mounting';
  mountingSelect.add(new Option('All mounting', ''));
  for (const key of MOUNTING_FILTERS) {
    mountingSelect.add(new Option(MOUNTING_LABELS[key], key));
  }
  const mountingLabel = createNode('label', '', 'Mounting opening');
  mountingLabel.append(mountingSelect);

  const resetBtn = createNode('button', '', 'Reset filters');
  resetBtn.type = 'button';
  resetBtn.id = 'catalog-reset-filters';

  filtersForm.append(
    searchLabel,
    categoryLabel,
    terminalLabel,
    sellerLabel,
    mountingLabel,
    resetBtn,
  );

  const countNote = createNode('p', 'catalog-count');
  countNote.id = 'catalog-count';
  countNote.setAttribute('role', 'status');

  const layout = createNode('div', 'catalog-layout');
  const listPane = createNode('div', 'catalog-list-pane');
  listPane.id = 'catalog-results';
  const detailPane = createNode('div', 'catalog-detail-pane');
  detailPane.id = 'catalog-detail';
  detailPane.tabIndex = -1;
  layout.append(listPane, detailPane);

  // Inline local custom entry form (strictly localStorage only, never pollutes public citations).
  const customDetails = createNode('details');
  customDetails.id = 'catalog-custom-panel';
  customDetails.append(createNode('summary', '', 'Add local custom entry'));
  const customForm = createNode('form');
  customForm.id = 'catalog-custom-form';
  const customIntro = createNode(
    'p',
    '',
    'Saved only in this browser (localStorage). Local entries never modify public catalog citations or manual CAD/budget workflows.',
  );
  const customGrid = createNode('div', 'catalog-custom-grid');

  const makeTextField = (
    id: string,
    label: string,
    placeholder: string,
    required = false,
    wide = false,
  ): { readonly wrap: HTMLLabelElement; readonly input: HTMLInputElement } => {
    const input = createNode('input');
    input.id = id;
    input.type = 'text';
    input.placeholder = placeholder;
    input.required = required;
    const wrap = createNode('label', wide ? 'catalog-custom-wide' : '', label);
    wrap.append(input);
    return { wrap, input };
  };

  const cMfr = makeTextField(
    'catalog-custom-manufacturer',
    'Manufacturer',
    'e.g. Custom Workshop',
    true,
  );
  const cModel = makeTextField(
    'catalog-custom-model',
    'Model / description',
    'e.g. 28.5 mm low-profile button',
    true,
  );
  const cCatSelect = createNode('select');
  cCatSelect.id = 'catalog-custom-category';
  for (const key of PART_CATEGORIES) cCatSelect.add(new Option(CATEGORY_LABELS[key], key));
  const cCatLabel = createNode('label', '', 'Category');
  cCatLabel.append(cCatSelect);

  const cTermSelect = createNode('select');
  cTermSelect.id = 'catalog-custom-terminal';
  for (const key of TERMINAL_TYPES) cTermSelect.add(new Option(TERMINAL_LABELS[key], key));
  cTermSelect.value = 'unknown';
  const cTermLabel = createNode('label', '', 'Connector');
  cTermLabel.append(cTermSelect);

  const cHoleInput = createNode('input');
  cHoleInput.id = 'catalog-custom-hole';
  cHoleInput.type = 'number';
  cHoleInput.inputMode = 'decimal';
  cHoleInput.step = 'any';
  cHoleInput.min = '0.1';
  cHoleInput.placeholder = 'Optional (e.g. 30)';
  const cHoleLabel = createNode('label', '', 'Mounting opening (mm, optional)');
  cHoleLabel.append(cHoleInput);

  const cSeller = makeTextField(
    'catalog-custom-seller',
    'Seller (optional)',
    'e.g. Local distributor',
  );
  const cSku = makeTextField('catalog-custom-sku', 'SKU / MPN (optional)', 'e.g. CUST-30');
  const cUrl = makeTextField(
    'catalog-custom-url',
    'Reference HTTPS URL (optional)',
    'https://example.com/part',
    false,
    true,
  );
  cUrl.input.type = 'url';
  const cNotes = makeTextField(
    'catalog-custom-notes',
    'Workshop notes (optional)',
    'Caliper readings, switch notes, pinout reminders',
    false,
    true,
  );

  customGrid.append(
    cMfr.wrap,
    cModel.wrap,
    cCatLabel,
    cTermLabel,
    cHoleLabel,
    cSeller.wrap,
    cSku.wrap,
    cUrl.wrap,
    cNotes.wrap,
  );

  const customError = createNode('p', 'catalog-error');
  customError.id = 'catalog-custom-error';
  customError.setAttribute('role', 'alert');

  const customSubmit = createNode('button', 'primary', 'Save local entry');
  customSubmit.type = 'submit';
  customSubmit.id = 'catalog-custom-save';

  customForm.append(customIntro, customGrid, customError, customSubmit);
  customDetails.append(customForm);

  function renderContext(): void {
    const part = options.getPart?.();
    if (part) {
      const partIdentity = canonicalCatalogIdentity(
        part.deckReference
          ? `${part.deckReference.profileId}/${part.deckReference.optionId}`
          : (part.catalogVariantId ?? part.hardwareProfileId ?? ''),
      );
      contextBar.textContent =
        `Selected control: ${part.label} · Canonical ID: ` +
        (partIdentity.canonicalId || 'Generic (no hardware reference)') +
        ' · Preview substitutions before applying; Budget quotes and orders stay untouched.';
    } else if (initialIdentity && initialIdentity.status !== 'generic') {
      contextBar.textContent =
        `Focused reference: ${initialIdentity.canonicalId || initialIdentity.displayLabel} · ` +
        (initialIdentity.status === 'hardware-profile'
          ? 'No supplier listing linked yet; browse comparable catalog parts below.'
          : 'Offline manufacturer evidence & curated offers — external seller links open manually in a new tab.');
    } else {
      contextBar.textContent =
        'Offline hardware evidence & curated supplier listings. External seller links open only when clicked; quotes and orders stay untouched.';
    }
  }

  function renderUnknownBanner(): void {
    if (!showUnknownBanner || !initialIdentity) {
      unknownBanner.hidden = true;
      unknownBanner.replaceChildren();
      return;
    }
    unknownBanner.hidden = false;
    unknownBanner.replaceChildren();
    const heading = createNode(
      'strong',
      '',
      `Unknown hardware revision: ${initialIdentity.canonicalId}`,
    );
    const desc = createNode(
      'p',
      '',
      'This reference is not in the reviewed hardware catalog. Saved dimensions and manual references stay unchanged.',
    );
    const actions = createNode('div', 'catalog-banner-actions');
    const searchBtn = createNode('button', 'primary', 'Search catalog');
    searchBtn.type = 'button';
    searchBtn.id = 'catalog-unknown-search';
    searchBtn.onclick = () => {
      showUnknownBanner = false;
      renderUnknownBanner();
      searchInput.focus();
    };
    const keepBtn = createNode('button', '', 'Keep manual reference');
    keepBtn.type = 'button';
    keepBtn.id = 'catalog-unknown-keep';
    keepBtn.onclick = () => dialog.close('keep-manual');
    actions.append(searchBtn, keepBtn);
    unknownBanner.append(heading, desc, actions);
  }

  function resetAllFilters(): void {
    query = '';
    category = '';
    terminal = '';
    sellerId = '';
    mounting = '';
    searchInput.value = '';
    categorySelect.value = '';
    terminalSelect.value = '';
    sellerSelect.value = '';
    mountingSelect.value = '';
    renderAll();
    searchInput.focus();
  }

  function renderSubstitutionSection(
    variant: PartVariant,
    part: ManufacturerPart,
  ): HTMLElement | null {
    const getDesign = options.getDesign;
    const getPart = options.getPart;
    const commit = options.commit;
    if (!getDesign || !getPart || !commit) return null;

    const currentPart = getPart();
    if (!currentPart) return null;

    const section = createNode('section', 'catalog-section');
    section.id = 'catalog-substitution';
    const effectiveProfileId = variant.catalogProfileId ?? part.catalogProfileId;
    const buttonProfile = effectiveProfileId ? getButtonProfile(effectiveProfileId) : undefined;

    if (!isButtonControl(currentPart.kind) || !buttonProfile) {
      section.append(
        createNode(
          'p',
          '',
          `Reference comparison only — this entry has no direct button geometry profile for ${currentPart.label}.`,
        ),
      );
      return section;
    }

    const actionsRow = createNode('div', 'catalog-actions');
    const previewBtn = createNode(
      'button',
      'primary',
      previewVariantId === variant.id
        ? 'Hide substitution preview'
        : `Preview substitution for ${currentPart.label}`,
    );
    previewBtn.type = 'button';
    previewBtn.id = 'catalog-preview-sub';
    previewBtn.onclick = () => {
      if (previewVariantId === variant.id) {
        previewVariantId = null;
        preserveHoleChoice = undefined;
      } else {
        previewVariantId = variant.id;
        preserveHoleChoice = hasCustomMeasuredHole(currentPart);
      }
      renderDetail();
      document.getElementById('catalog-preview-sub')?.focus();
    };
    actionsRow.append(previewBtn);

    if (options.onSelectProfile) {
      const loadChooserBtn = createNode('button', '', 'Load in hardware chooser');
      loadChooserBtn.type = 'button';
      loadChooserBtn.id = 'catalog-load-chooser';
      loadChooserBtn.onclick = () => {
        options.onSelectProfile?.(buttonProfile.id);
        dialog.close('select-profile');
      };
      actionsRow.append(loadChooserBtn);
    }

    section.append(actionsRow);

    if (previewVariantId !== variant.id) return section;

    const sourceDesign = getDesign();
    const preview = buildSubstitutionPreview(
      sourceDesign,
      currentPart.id,
      variant.id,
      preserveHoleChoice,
    );

    const box = createNode('div', 'catalog-sub-box');
    box.id = 'catalog-sub-preview';
    box.append(createNode('h3', '', `Substitution preview · ${preview.partLabel}`));

    const fmtMeasure = (val: number | null): string =>
      val === null ? 'Unknown' : `${dom.shown(val)} ${dom.units()}`;

    const specs = createNode('dl', 'catalog-specs');
    renderSpecRow(
      specs,
      'Canonical ID',
      `${preview.currentIdentity.canonicalId || 'Generic'} → ${preview.proposedIdentity.canonicalId}`,
    );
    renderSpecRow(
      specs,
      'Hole diameter',
      `${fmtMeasure(preview.currentHoleIn)} → ${fmtMeasure(preview.nextHoleIn)}` +
        (preview.preserveMeasuredHole ? ' (measured opening preserved)' : ''),
    );
    renderSpecRow(
      specs,
      'Outer diameter',
      `${fmtMeasure(preview.currentDiameterIn)} → ${fmtMeasure(preview.nextDiameterIn)}`,
    );
    renderSpecRow(specs, 'Panel thickness', preview.thicknessSummary);
    box.append(specs);

    const preserveLabel = createNode('label', 'catalog-check');
    const preserveBox = createNode('input');
    preserveBox.type = 'checkbox';
    preserveBox.id = 'catalog-preserve-hole';
    preserveBox.checked = preview.preserveMeasuredHole;
    preserveBox.onchange = () => {
      preserveHoleChoice = preserveBox.checked;
      renderDetail();
      document.getElementById('catalog-preserve-hole')?.focus();
    };
    preserveLabel.append(
      preserveBox,
      preview.hadCustomHole
        ? 'Preserve measured opening (custom hole detected)'
        : 'Preserve current opening diameter',
    );
    box.append(preserveLabel);

    const guardNote = createNode('p', '', preview.guardNotice);
    guardNote.id = 'catalog-sub-guard';
    box.append(guardNote);

    if (preview.error) {
      const err = createNode('p', 'catalog-error', preview.error);
      err.setAttribute('role', 'alert');
      box.append(err);
    }

    if (preview.warnings.length > 0) {
      const warnList = createNode('ul', 'catalog-bullets');
      for (const warning of preview.warnings.slice(0, 6)) {
        warnList.append(createNode('li', '', warning));
      }
      box.append(warnList);
    }

    const previewActions = createNode('div', 'catalog-actions');
    const cancelBtn = createNode('button', '', 'Cancel');
    cancelBtn.type = 'button';
    cancelBtn.id = 'catalog-sub-cancel';
    cancelBtn.onclick = () => {
      previewVariantId = null;
      preserveHoleChoice = undefined;
      renderDetail();
      document.getElementById('catalog-preview-sub')?.focus();
    };

    const applyBtn = createNode('button', 'primary', 'Apply substitution');
    applyBtn.type = 'button';
    applyBtn.id = 'catalog-sub-apply';
    applyBtn.disabled = !preview.ok || !preview.nextDesign;
    applyBtn.onclick = () => {
      const runApply = () => {
        if (!preview.ok || !preview.nextDesign) return;
        if (getDesign() !== sourceDesign || getPart()?.id !== currentPart.id) {
          throw new Error('The design or selection changed. Reopen the catalog to apply.');
        }
        const nextDesign = preview.nextDesign;
        dialog.close('apply');
        options.onApplied?.(preview.profileId);
        commit(
          nextDesign,
          `${preview.proposedIdentity.canonicalId} applied to ${preview.partLabel}. Undo is available.`,
        );
      };
      if (options.safe) options.safe(runApply);
      else runApply();
    };

    previewActions.append(cancelBtn, applyBtn);
    box.append(previewActions);
    section.append(box);
    return section;
  }

  function renderComparableEntries(
    heading: string,
    description: string,
    entries: VariantComparison['siblings'],
    sectionId: string,
  ): HTMLElement {
    const section = createNode('section', 'catalog-section');
    section.id = sectionId;
    section.append(
      createNode('h3', '', `${heading} (${entries.length})`),
      createNode('p', '', description),
    );
    if (entries.length === 0) {
      section.append(createNode('p', '', 'None in this catalog section.'));
      return section;
    }
    const list = createNode('div', 'catalog-compare-list');
    for (const entry of entries) {
      const card = createNode('article', 'catalog-comparable');
      card.dataset['comparableVariant'] = entry.variant.id;
      const head = createNode('div', 'catalog-comparable-head');
      const titleBox = createNode('div');
      titleBox.append(
        createNode('strong', '', `${entry.part.manufacturer} ${entry.part.model}`),
        createNode('p', '', entry.variant.label),
      );
      const inspectBtn = createNode('button', '', 'Inspect');
      inspectBtn.type = 'button';
      inspectBtn.onclick = () => {
        selectedVariantId = entry.variant.id;
        previewVariantId = null;
        preserveHoleChoice = undefined;
        const visible = queryCatalogVariants(
          { query, category, terminal, sellerId, mounting },
          customEntries,
        );
        if (!visible.variants.some((item) => item.id === entry.variant.id)) {
          query = '';
          category = '';
          terminal = '';
          sellerId = '';
          mounting = '';
          searchInput.value = '';
          categorySelect.value = '';
          terminalSelect.value = '';
          sellerSelect.value = '';
          mountingSelect.value = '';
        }
        renderAll();
        detailPane.focus();
      };
      head.append(titleBox, inspectBtn);
      card.append(head);

      const badges = createNode('div', 'catalog-badges');
      badges.append(
        createNode('code', '', formatCanonicalId(entry.part.id, entry.variant.id)),
        createBadge(
          entry.exactOffers.length > 0
            ? `${entry.exactOffers.length} exact offer${entry.exactOffers.length === 1 ? '' : 's'}`
            : 'No exact offer',
          entry.exactOffers.length > 0 ? 'exact' : 'warn',
        ),
        createBadge(
          entry.part.branded ? 'Branded' : 'Unbranded / style',
          entry.part.branded ? 'info' : 'warn',
        ),
      );
      if (entry.conflicts.length > 0) {
        badges.append(
          createBadge(
            `${entry.conflicts.length} conflict${entry.conflicts.length === 1 ? '' : 's'}`,
            'conflict',
          ),
        );
      }
      card.append(badges);

      if (entry.differences.length > 0) {
        card.append(renderDifferenceList(entry.differences));
      }
      list.append(card);
    }
    section.append(list);
    return section;
  }

  function renderDetail(): void {
    detailPane.replaceChildren();
    if (!selectedVariantId) {
      detailPane.append(
        createNode('h2', '', 'Select a catalog entry'),
        createNode(
          'p',
          '',
          'Choose a reviewed variant on the left to inspect canonical IDs, manufacturer evidence, conflicts, exact supplier offers, and possible alternatives.',
        ),
      );
      return;
    }

    const comparison = supplierCatalog.compareVariants(selectedVariantId);
    if (!comparison) {
      detailPane.append(createNode('p', '', 'Selected catalog variant could not be loaded.'));
      return;
    }
    const { variant, part } = comparison;
    const canonicalId = formatCanonicalId(part.id, variant.id);

    const header = createNode('div');
    header.append(
      createNode('h2', '', `${part.manufacturer} ${part.model}`),
      createNode('p', '', variant.label),
    );
    const idBadges = createNode('div', 'catalog-badges');
    idBadges.id = 'catalog-detail-canonical';
    idBadges.append(
      createNode('code', '', canonicalId),
      createBadge(CATEGORY_LABELS[part.category], 'info'),
      createBadge(
        part.branded
          ? 'Branded manufacturer part'
          : 'Unbranded / style — never merge with branded specs',
        part.branded ? 'exact' : 'conflict',
      ),
    );
    if (comparison.missingEvidence) {
      idBadges.append(createBadge('Missing manufacturer evidence', 'conflict'));
    }
    header.append(idBadges);
    detailPane.append(header);

    const substitutionSection = renderSubstitutionSection(variant, part);
    if (substitutionSection) detailPane.append(substitutionSection);

    const specSection = createNode('section', 'catalog-section');
    specSection.append(createNode('h3', '', 'Canonical identity & documented specifications'));
    const specs = createNode('dl', 'catalog-specs');
    renderSpecRow(specs, 'Canonical ID', createNode('code', '', canonicalId));
    renderSpecRow(specs, 'Part ID', createNode('code', '', part.id));
    renderSpecRow(specs, 'Variant ID', createNode('code', '', variant.id));
    const profileId = variant.catalogProfileId ?? part.catalogProfileId;
    if (profileId) renderSpecRow(specs, 'Geometry profile', createNode('code', '', profileId));
    if (variant.mpn) renderSpecRow(specs, 'MPN', variant.mpn);
    if (variant.revision) renderSpecRow(specs, 'Revision', variant.revision);
    renderSpecRow(specs, 'Switch inclusion', variant.switchIncluded);
    if (variant.switchVariantId) {
      renderSpecRow(specs, 'Fitted switch', createNode('code', '', variant.switchVariantId));
    }
    renderSpecRow(
      specs,
      'Connectors',
      variant.terminals.length === 0
        ? 'None / bare assembly'
        : variant.terminals.map((term) => TERMINAL_LABELS[term]).join(', '),
    );
    renderSpecRow(
      specs,
      'Mounting opening',
      variant.mountingHoleMm == null
        ? 'Not documented / non-panel'
        : `${variant.mountingHoleMm} mm`,
    );
    if (variant.mountingNote) renderSpecRow(specs, 'Mounting notes', variant.mountingNote);
    renderSpecRow(specs, 'Panel thickness', formatThicknessRange(variant.panelThicknessMm));
    if (variant.dimensionsMm !== undefined) {
      renderSpecRow(specs, 'Outline size', formatDimensions(variant.dimensionsMm));
    }
    specSection.append(specs);

    if (variant.leadBreakdown?.length) {
      specSection.append(createNode('h4', '', 'Lead breakdown'));
      const leads = createNode('ul', 'catalog-bullets');
      for (const lead of variant.leadBreakdown) {
        leads.append(
          createNode(
            'li',
            '',
            `${lead.count}× ${lead.label} (${TERMINAL_LABELS[lead.terminal]}, ${lead.role})`,
          ),
        );
      }
      specSection.append(leads);
    }

    const brookSpec = getBrookSpec(variant.id);
    if (brookSpec) {
      specSection.append(
        createNode(
          'h4',
          '',
          'Encoder board specifications (vendor-claimed, physical host trial not tested)',
        ),
      );
      const boardDl = createNode('dl', 'catalog-specs');
      renderSpecRow(boardDl, 'Form factor', `${brookSpec.formFactor} · ${brookSpec.weightGrams} g`);
      renderSpecRow(boardDl, 'Connection', brookSpec.connectionMode);
      renderSpecRow(
        boardDl,
        'Headers / terminals',
        brookSpec.breakoutOrSolderingRequired
          ? 'Solder pads only (breakout or soldering required)'
          : `20-pin header: ${brookSpec.hasPreSoldered20Pin ? 'pre-soldered' : 'no'} · Screw terminals: ${brookSpec.hasScrewTerminals === true ? 'yes' : brookSpec.hasScrewTerminals === 'unknown' ? 'unverified' : 'no'}`,
      );
      renderSpecRow(
        boardDl,
        'Claimed platforms',
        brookSpec.platforms.map((p) => p.label).join(', ') + ' (physicalHostTrial: not-tested)',
      );
      renderSpecRow(boardDl, 'Excluded platforms', brookSpec.excludedPlatforms.join(', '));
      renderSpecRow(
        boardDl,
        'In the box',
        brookSpec.boxContents.join(', ') + ' (no harness or USB cable)',
      );
      renderSpecRow(boardDl, 'Firmware note', brookSpec.firmwareNote.observedVersions.join(', '));
      specSection.append(boardDl);
    }

    detailPane.append(specSection);

    if (variant.machiningHold) {
      const hold = createNode('div', 'catalog-callout hold');
      hold.id = 'catalog-machining-hold';
      hold.append(
        createNode('strong', '', 'Machining hold — not a qualified drilling template'),
        createNode('p', '', variant.machiningHold),
      );
      detailPane.append(hold);
    }

    if (comparison.conflicts.length > 0) {
      const conflictBox = createNode('section', 'catalog-callout conflict');
      conflictBox.id = 'catalog-conflicts';
      conflictBox.append(
        createNode('strong', '', `Documented conflicts (${comparison.conflicts.length})`),
      );
      const ul = createNode('ul', 'catalog-bullets');
      for (const item of comparison.conflicts) ul.append(createNode('li', '', item));
      conflictBox.append(ul);
      detailPane.append(conflictBox);
    }

    if (comparison.unknowns.length > 0) {
      const unknownBox = createNode('section', 'catalog-section');
      unknownBox.id = 'catalog-unknowns';
      unknownBox.append(
        createNode('h3', '', `Unverified / missing facts (${comparison.unknowns.length})`),
      );
      const ul = createNode('ul', 'catalog-bullets');
      for (const item of comparison.unknowns) ul.append(createNode('li', '', item));
      unknownBox.append(ul);
      detailPane.append(unknownBox);
    }

    detailPane.append(renderEvidenceSection(comparison.evidence));

    const exactSection = createNode('section', 'catalog-section');
    exactSection.id = 'catalog-exact-offers';
    exactSection.append(
      createNode('h3', '', `Exact-match supplier offers (${comparison.exactOffers.length})`),
    );
    if (comparison.exactOffers.length === 0) {
      exactSection.append(
        createNode('p', '', 'No active exact-match supplier offers are recorded for this variant.'),
      );
    } else {
      const list = createNode('div', 'catalog-offer-list');
      for (const offer of comparison.exactOffers) list.append(renderOfferCard(offer));
      exactSection.append(list);
    }
    detailPane.append(exactSection);

    const nonExactSection = createNode('section', 'catalog-section');
    nonExactSection.id = 'catalog-non-exact-offers';
    nonExactSection.append(
      createNode(
        'h3',
        '',
        `Non-exact, option-dependent, kit & unavailable offers (${comparison.nonExactOffers.length})`,
      ),
    );
    if (comparison.nonExactOffers.length === 0) {
      nonExactSection.append(
        createNode('p', '', 'No non-exact, kit, or unavailable offers listed.'),
      );
    } else {
      const list = createNode('div', 'catalog-offer-list');
      for (const offer of comparison.nonExactOffers) list.append(renderOfferCard(offer));
      nonExactSection.append(list);
    }
    detailPane.append(nonExactSection);

    detailPane.append(
      renderComparableEntries(
        'Same-part sibling variants',
        'Different switch, terminal, or revision configurations of the same manufacturer part.',
        comparison.siblings,
        'catalog-siblings',
      ),
      renderComparableEntries(
        'Possible alternatives (same category)',
        'Not drop-in exact matches — inspect every mounting, terminal, and switch difference before substituting.',
        comparison.alternatives,
        'catalog-alternatives',
      ),
    );
  }

  function renderAll(): void {
    const result = queryCatalogVariants(
      { query, category, terminal, sellerId, mounting },
      customEntries,
    );

    if (selectedVariantId && !result.variants.some((variant) => variant.id === selectedVariantId)) {
      selectedVariantId = result.variants[0]?.id ?? '';
      previewVariantId = null;
      preserveHoleChoice = undefined;
    } else if (!selectedVariantId && result.variants.length > 0) {
      selectedVariantId = result.variants[0]?.id ?? '';
    }

    countNote.textContent =
      `Showing ${result.variants.length} of ${result.totalPublic} reviewed variants` +
      (result.totalCustom > 0
        ? ` · ${result.customEntries.length} of ${result.totalCustom} local custom ${result.totalCustom === 1 ? 'entry' : 'entries'}`
        : '');

    const savedScrollTop = listPane.scrollTop;
    listPane.replaceChildren();
    if (result.variants.length === 0 && result.customEntries.length === 0) {
      const empty = createNode('div', 'catalog-empty');
      empty.id = 'catalog-empty';
      empty.append(
        createNode('strong', '', 'No catalog entries match your filters.'),
        createNode(
          'p',
          '',
          query
            ? `No reviewed catalog revision matched "${query}". Reset filters to browse all entries or add a local custom entry below.`
            : 'Adjust or reset filters to view reviewed hardware and supplier offers.',
        ),
      );
      const emptyReset = createNode('button', 'primary', 'Reset filters');
      emptyReset.type = 'button';
      emptyReset.id = 'catalog-empty-reset';
      emptyReset.onclick = resetAllFilters;
      empty.append(emptyReset);
      listPane.append(empty);
      renderDetail();
      return;
    }

    if (result.variants.length > 0) {
      const list = createNode('ul', 'catalog-list');
      list.setAttribute('aria-label', 'Reviewed hardware variants');
      for (const variant of result.variants) {
        const part = supplierCatalog.getPart(variant.partId);
        if (!part) continue;
        const exactCount = supplierCatalog.offersForVariant(variant.id).length;
        const allOffers = supplierCatalog.offersForVariant(variant.id, { includeNonExact: true });
        const hasUnavailable = allOffers.some(
          (offer) => offer.matchStatus === 'unavailable' || offer.matchStatus === 'discontinued',
        );
        const hasConflicts =
          (variant.conflicts?.length ?? 0) > 0 ||
          allOffers.some((offer) => (offer.conflicts?.length ?? 0) > 0);

        const li = createNode('li');
        const btn = createNode('button', 'catalog-card');
        btn.type = 'button';
        btn.dataset['variantId'] = variant.id;
        btn.setAttribute('aria-pressed', String(variant.id === selectedVariantId));
        btn.append(
          createNode('span', 'catalog-card-title', `${part.manufacturer} ${part.model}`),
          createNode('span', 'catalog-card-sub', variant.label),
        );
        const badges = createNode('span', 'catalog-badges');
        badges.append(createNode('code', '', formatCanonicalId(part.id, variant.id)));
        if (exactCount > 0) {
          badges.append(createBadge(`${exactCount} exact`, 'exact'));
        } else if (hasUnavailable) {
          badges.append(createBadge('Unavailable / unverified', 'warn'));
        } else if (allOffers.length > 0) {
          badges.append(createBadge('Non-exact / kit', 'warn'));
        }
        if (variant.mountingHoleMm != null) {
          badges.append(createBadge(`${variant.mountingHoleMm} mm`, 'info'));
        }
        if (hasConflicts) badges.append(createBadge('Conflict', 'conflict'));
        if (!part.branded) badges.append(createBadge('Unbranded', 'warn'));
        btn.append(badges);
        btn.onclick = () => {
          selectedVariantId = variant.id;
          previewVariantId = null;
          preserveHoleChoice = undefined;
          renderAll();
          for (const card of listPane.querySelectorAll<HTMLButtonElement>('button.catalog-card')) {
            if (card.dataset['variantId'] === variant.id) {
              card.focus({ preventScroll: true });
              break;
            }
          }
        };
        li.append(btn);
        list.append(li);
      }
      listPane.append(list);
    }

    if (result.customEntries.length > 0) {
      const heading = createNode('h3', '', 'Local custom entries (this device only)');
      const customList = createNode('ul', 'catalog-list');
      customList.id = 'catalog-custom-list';
      customList.setAttribute('aria-label', 'Local custom hardware entries');
      for (const entry of result.customEntries) {
        const li = createNode('li', 'catalog-custom-card');
        li.dataset['customId'] = entry.id;
        const head = createNode('div', 'catalog-offer-head');
        head.append(
          createNode('strong', '', `${entry.manufacturer} ${entry.model}`),
          createBadge('Local only · unverified', 'warn'),
        );
        li.append(head);
        const meta = [
          CATEGORY_LABELS[entry.category],
          TERMINAL_LABELS[entry.terminal],
          entry.mountingHoleMm == null ? 'Hole unstated' : `${entry.mountingHoleMm} mm`,
          entry.sellerName ? `Seller: ${entry.sellerName}` : '',
          entry.sku ? `SKU: ${entry.sku}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        li.append(createNode('p', '', meta));
        if (entry.notes) li.append(createNode('p', '', entry.notes));
        const actions = createNode('div', 'catalog-actions');
        const link = createSafeLink(entry.url, 'Open local reference');
        if (link) actions.append(link);
        const removeBtn = createNode('button', '', 'Remove');
        removeBtn.type = 'button';
        removeBtn.onclick = () => {
          customError.textContent = '';
          const removed = removeCustomCatalogEntry(entry.id, undefined, customEntries);
          customEntries = removed.entries;
          renderAll();
          if (!removed.saved) {
            customDetails.open = true;
            customError.textContent =
              'Removed for this session, but browser storage is unavailable so the change will not persist after reload.';
          }
          const nextRemove = listPane.querySelector<HTMLButtonElement>(
            '.catalog-custom-card button',
          );
          if (nextRemove) nextRemove.focus({ preventScroll: true });
          else searchInput.focus();
        };
        actions.append(removeBtn);
        li.append(actions);
        customList.append(li);
      }
      listPane.append(heading, customList);
    }

    listPane.scrollTop = savedScrollTop;
    renderDetail();
  }

  searchInput.oninput = () => {
    query = searchInput.value;
    renderAll();
  };
  categorySelect.onchange = () => {
    const val = categorySelect.value;
    category = PART_CATEGORIES.find((item) => item === val) ?? '';
    renderAll();
  };
  terminalSelect.onchange = () => {
    const val = terminalSelect.value;
    terminal = TERMINAL_TYPES.find((item) => item === val) ?? '';
    renderAll();
  };
  sellerSelect.onchange = () => {
    sellerId = sellerSelect.value;
    renderAll();
  };
  mountingSelect.onchange = () => {
    const val = mountingSelect.value;
    mounting = MOUNTING_FILTERS.find((item) => item === val) ?? '';
    renderAll();
  };
  resetBtn.onclick = resetAllFilters;

  customForm.onsubmit = (event) => {
    event.preventDefault();
    customError.textContent = '';
    try {
      const holeVal = cHoleInput.value.trim();
      const holeMm = holeVal === '' ? null : Number(holeVal);
      const selectedCat = PART_CATEGORIES.find((item) => item === cCatSelect.value) ?? 'button';
      const selectedTerm = TERMINAL_TYPES.find((item) => item === cTermSelect.value) ?? 'unknown';
      const result = addCustomCatalogEntry(
        {
          manufacturer: cMfr.input.value,
          model: cModel.input.value,
          category: selectedCat,
          terminal: selectedTerm,
          mountingHoleMm: holeMm,
          sellerName: cSeller.input.value,
          sku: cSku.input.value,
          url: cUrl.input.value,
          notes: cNotes.input.value,
        },
        undefined,
        customEntries,
      );
      customEntries = result.entries;
      customForm.reset();
      cTermSelect.value = 'unknown';
      renderAll();
      if (!result.saved) {
        customError.textContent =
          'Added for this session, but browser storage is unavailable so it will not persist after reload.';
      }
    } catch (error) {
      customError.textContent = dom.errorMessage(error);
    }
  };

  body.append(contextBar, unknownBanner, filtersForm, countNote, layout, customDetails);
  dialog.append(eyebrow, title, body);

  const trigger = options.trigger;
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (trigger?.isConnected) trigger.focus();
    },
    { once: true },
  );

  renderContext();
  renderUnknownBanner();
  renderAll();
  dom.$('workspace').append(dialog);
  dom.showDialog(dialog);
  searchInput.focus();
}
