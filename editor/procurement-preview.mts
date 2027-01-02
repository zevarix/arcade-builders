// Catalog-free procurement substitution preview, #716/#772 compatibility & harness
// conflict checks, stale-plan recovery, lock preservation, and reversible atomic apply (#792).
// Never imports hardware/catalog.mjs or hardware/supplier-catalog.mjs statically, never
// mutates hardware/geometry/orders silently, and never performs remote checkout or ordering.
import type { ArtProject } from './art-model.mjs';
import { detachableHarnessPlans, harnessBoundarySummary } from './auto-wire-harness.mjs';
import { emptyRecords, type BuildRecords } from './build-records.mjs';
import { costFingerprint } from './cost-model.mjs';
import {
  detectEncoderProfileId,
  getEncoderCatalogMeta,
  getEncoderProfile,
  isEncoderProfileId,
  previewEncoderProfileSwap,
  type EncoderProfile,
} from './encoder-profiles.mjs';
import { compatibility } from './first-compatibility.mjs';
import {
  compareProcurementBaskets,
  type BasketCompareOptions,
  type BasketComparisonReport,
  type ProcurementBasket,
} from './procurement-baskets.mjs';
import {
  deriveProcurementDemand,
  type DemandLineDetail,
  type DeriveDemandOptions,
  type ProcurementDemandReport,
} from './procurement-demand.mjs';
import {
  assessQuoteForRequirement,
  emptyProcurementState,
  roundCurrency,
  selectQuoteForRequirement,
  summarizeCurrencyTotals,
  unitsCompatible,
  validateProcurementState,
  type CurrencyTotalEntry,
  type CurrencyTotalsSummary,
  type ProcurementQuote,
  type ProcurementState,
  type SupplierTerms,
} from './procurement-model.mjs';
import { newWorkshop } from './ready-record.mjs';
import { wirePanels, type Encoder } from './wire-model.mjs';

export const NON_AUTOMATED_DISCLOSURE =
  'Local offline planning only — Arcade Builders never places an order, modifies a remote cart, calls a retailer API, or marks hardware received or installed.';

export type PlanLineChangeKind =
  | 'unchanged'
  | 'seller-switch'
  | 'hardware-substitution'
  | 'pack-or-terms'
  | 'selection-added'
  | 'selection-cleared'
  | 'exclusion-changed';

export interface PlanLineDiff {
  readonly requirementId: string;
  readonly label: string;
  readonly position: string;
  readonly unit: string;
  readonly changeKind: PlanLineChangeKind;
  readonly beforeQuoteId: string | null;
  readonly afterQuoteId: string | null;
  readonly beforeSupplier: string | null;
  readonly afterSupplier: string | null;
  readonly beforeVariantId: string | null;
  readonly afterVariantId: string | null;
  readonly beforePackQty: number;
  readonly afterPackQty: number;
  readonly beforePacksToBuy: number | null;
  readonly afterPacksToBuy: number | null;
  readonly beforeSurplusUnits: number | null;
  readonly afterSurplusUnits: number | null;
  readonly beforeSpend: number | null;
  readonly beforeCurrency: string;
  readonly afterSpend: number | null;
  readonly afterCurrency: string;
  readonly lockedBefore: boolean;
  readonly lockedAfter: boolean;
  readonly hardwareSubstitution: boolean;
  readonly blocked: boolean;
  readonly hardwareDifferences: readonly string[];
  readonly compatibilityFindings: readonly string[];
  readonly harnessFindings: readonly string[];
  readonly remainingReviews: readonly string[];
  readonly recommendedWorkflow: string | null;
}

export interface SupplierChargeDelta {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly currency: string | null;
  readonly beforeShipping: number | null;
  readonly afterShipping: number | null;
  readonly beforeDiscount: number | null;
  readonly afterDiscount: number | null;
  readonly beforeTax: number | null;
  readonly afterTax: number | null;
  readonly beforeOrderTotal: number | null;
  readonly afterOrderTotal: number | null;
  readonly notes: readonly string[];
}

export interface LockConflict {
  readonly requirementId: string;
  readonly label: string;
  readonly position: string;
  readonly lockedQuoteId: string | null;
  readonly proposedQuoteId: string | null;
  readonly message: string;
}

export type StaleAssumptionKind =
  | 'demand-revision'
  | 'quantity-changed'
  | 'unit-changed'
  | 'variant-changed'
  | 'quote-retired'
  | 'quote-expired'
  | 'quote-unavailable'
  | 'quote-changed'
  | 'budget-stale';

export interface StaleAssumption {
  readonly kind: StaleAssumptionKind;
  readonly requirementId: string | null;
  readonly quoteId: string | null;
  readonly message: string;
  readonly blocking: boolean;
}

export interface CurrencyDelta {
  readonly currency: string;
  readonly beforeAmount: number | null;
  readonly afterAmount: number | null;
  readonly delta: number | null;
}

export interface ChangedPackEntry {
  readonly requirementId: string;
  readonly label: string;
  readonly position: string;
  readonly beforePackQty: number;
  readonly afterPackQty: number;
  readonly beforePacks: number | null;
  readonly afterPacks: number | null;
  readonly beforeSurplus: number | null;
  readonly afterSurplus: number | null;
}

export interface SupplierChangeEntry {
  readonly requirementId: string;
  readonly label: string;
  readonly position: string;
  readonly beforeSupplier: string | null;
  readonly afterSupplier: string | null;
}

export interface ProcurementPreviewOptions {
  readonly scope?: DeriveDemandOptions['scope'];
  readonly asOfDate?: string | null | undefined;
  readonly expectedDemandRevision?: string | null | undefined;
  readonly unlockedRequirementIds?: readonly string[] | undefined;
  readonly basketOptions?: BasketCompareOptions | undefined;
  readonly demandOptions?: DeriveDemandOptions | undefined;
  readonly resolveVariantTerminals?:
    ((variantId: string) => readonly string[] | undefined) | undefined;
}

export interface ProcurementPlanPreview {
  readonly demandRevision: string;
  readonly projectRevision: string;
  readonly expectedDemandRevision: string | null;
  readonly stale: boolean;
  readonly staleReasons: readonly string[];
  readonly outdatedAssumptions: readonly StaleAssumption[];
  readonly blocked: boolean;
  readonly canApply: boolean;
  readonly hasChanges: boolean;
  readonly blockReasons: readonly string[];
  readonly lockConflicts: readonly LockConflict[];
  readonly baselineDemand: ProcurementDemandReport;
  readonly proposedDemand: ProcurementDemandReport;
  readonly baselineBaskets: BasketComparisonReport;
  readonly proposedBaskets: BasketComparisonReport;
  readonly lineDiffs: readonly PlanLineDiff[];
  readonly changedLines: readonly PlanLineDiff[];
  readonly affectedPositions: readonly string[];
  readonly untouchedSiblingPositions: readonly string[];
  readonly changedPacks: readonly ChangedPackEntry[];
  readonly supplierChanges: readonly SupplierChangeEntry[];
  readonly perOrderCharges: readonly SupplierChargeDelta[];
  readonly hardwareDifferences: readonly string[];
  readonly compatibilityFindings: readonly string[];
  readonly harnessFindings: readonly string[];
  readonly remainingReviews: readonly string[];
  readonly baselineTotals: CurrencyTotalsSummary;
  readonly proposedTotals: CurrencyTotalsSummary;
  readonly costDeltaByCurrency: readonly CurrencyDelta[];
  readonly merchandiseDeltaByCurrency: readonly CurrencyDelta[];
  readonly nonAutomatedDisclosure: string;
  readonly nextState: ProcurementState;
}

export interface ApplyProcurementResult {
  readonly project: ArtProject;
  readonly preview: ProcurementPlanPreview;
  readonly applied: true;
  readonly disclosure: string;
}

const QTY_EPS = 1e-9;

const KNOWN_VARIANT_TERMINALS: Readonly<Record<string, readonly string[]>> = {
  'sanwa-obsf-30-110': ['.110-quick-disconnect'],
  'sanwa-obsf-24-110': ['.110-quick-disconnect'],
  'seimitsu-ps-14-g-110': ['.110-quick-disconnect'],
  'sanwa-jlf-tp-8yt-5pin': ['5-pin-jst-ph'],
  'seimitsu-ls-32-01-5pin': ['5-pin-jst-ph'],
  'il-psl-l-d44x-187': ['.187-quick-disconnect'],
  'il-psl-lcv-d44x-187': ['.187-quick-disconnect'],
  'il-eurojoystick-2-d44x-187': ['.187-quick-disconnect'],
  'brook-fighting-board-cable': ['.110-quick-disconnect', '20-pin-header', '4-pin-jst-ph'],
  'fa-ufb20pin-harness': ['.110-quick-disconnect', '5-pin-jst-ph', '20-pin-header'],
  'fa-usa-wire-bundle': ['.187-quick-disconnect', 'screw-terminal'],
  'fa-187-to-5pin-lever-adapter': ['.187-quick-disconnect', '5-pin-jst-ph'],
  'brook-gen5-full': ['20-pin-header', '4-pin-jst-ph', 'screw-terminal'],
  'brook-gen5x-full': ['20-pin-header', '4-pin-jst-ph', 'screw-terminal'],
  'brook-gen5w-full': ['20-pin-header', '4-pin-jst-ph'],
  'brook-gen5-mini': ['solder-pad'],
  'brook-gen5x-mini': ['solder-pad'],
};

const TERMINAL_LABELS: Readonly<Record<string, string>> = {
  '.110-quick-disconnect': '.110" (2.8 mm) quick-disconnect',
  '.187-quick-disconnect': '.187" (4.8 mm) quick-disconnect',
  '.250-quick-disconnect': '.250" (6.3 mm) quick-disconnect',
  '5-pin-jst-ph': '5-pin JST PH lever header',
  '20-pin-header': '20-pin .100" header',
  '4-pin-jst-ph': '4-pin JST PH aux header',
  'screw-terminal': 'screw terminal block',
  'solder-pad': 'bare solder pads',
};

const QD_TERMINALS = new Set([
  '.110-quick-disconnect',
  '.187-quick-disconnect',
  '.250-quick-disconnect',
]);

function dedupe(items: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function terminalLabel(term: string): string {
  return TERMINAL_LABELS[term] ?? term;
}

/**
 * Deterministic demand fingerprint capturing geometry revision, scope, and per-line
 * quantities/variants/supply so concurrent project or budget edits invalidate stale plans.
 */
export function computeDemandRevision(demand: ProcurementDemandReport): string {
  return costFingerprint(
    JSON.stringify([
      demand.revision,
      demand.scope,
      demand.lines.map((l) => [
        l.requirementId,
        l.variantId,
        l.unit,
        l.grossNeeded,
        l.onHand,
        l.kitSupplied,
        l.committedUnits,
        l.receivedUnits,
        l.remainingToBuyUnits,
        l.excluded,
      ]),
    ]),
  );
}

function inferTerminalsFromText(text: string): string[] {
  const found: string[] = [];
  if (/(?:^|[^\d])\.?110\b|2\.8\s*mm|-110(?:\b|$)/i.test(text)) {
    found.push('.110-quick-disconnect');
  }
  if (/(?:^|[^\d])\.?187\b|4\.(?:75|8)\s*mm|-187(?:\b|$)/i.test(text)) {
    found.push('.187-quick-disconnect');
  }
  if (/(?:^|[^\d])\.?250\b|6\.35?\s*mm|-250(?:\b|$)/i.test(text)) {
    found.push('.250-quick-disconnect');
  }
  if (/\b5[- ]?pin\b|jst[- ]?ph[- ]?5/i.test(text)) {
    found.push('5-pin-jst-ph');
  }
  if (/\b20[- ]?pin\b/i.test(text)) {
    found.push('20-pin-header');
  }
  if (/\bsolder[- ]?pad/i.test(text)) {
    found.push('solder-pad');
  }
  return found;
}

function inferTerminals(
  variantId: string | null | undefined,
  textHints: readonly string[],
  resolver?: (id: string) => readonly string[] | undefined,
): readonly string[] {
  const out: string[] = [];
  if (variantId) {
    const custom = resolver?.(variantId);
    if (custom?.length) out.push(...custom);
    const known = KNOWN_VARIANT_TERMINALS[variantId];
    if (known) out.push(...known);
    out.push(...inferTerminalsFromText(variantId));
  }
  for (const hint of textHints) {
    if (hint) out.push(...inferTerminalsFromText(hint));
  }
  return dedupe(out);
}

function detectTerminalConflict(
  expectedTerminals: readonly string[],
  proposedTerminals: readonly string[],
  contextLabel: string,
): string | null {
  const expectedQds = expectedTerminals.filter((t) => QD_TERMINALS.has(t));
  const proposedQds = proposedTerminals.filter((t) => QD_TERMINALS.has(t));
  if (expectedQds.length === 1 && proposedQds.length === 1) {
    const exp = expectedQds[0];
    const prop = proposedQds[0];
    if (exp && prop && exp !== prop) {
      return `Connector mismatch on ${contextLabel}: requires ${terminalLabel(exp)}, proposed offer specifies ${terminalLabel(prop)} — never force mismatched quick-disconnect terminals.`;
    }
  }
  const exp5Pin = expectedTerminals.includes('5-pin-jst-ph');
  const prop5Pin = proposedTerminals.includes('5-pin-jst-ph');
  if (
    exp5Pin &&
    !prop5Pin &&
    proposedQds.includes('.187-quick-disconnect') &&
    !proposedTerminals.includes('5-pin-jst-ph')
  ) {
    return `Lever connector mismatch on ${contextLabel}: requires 5-pin JST PH header, proposed offer uses .187" (4.8 mm) individual switches without a conversion adapter.`;
  }
  if (
    !exp5Pin &&
    expectedQds.includes('.187-quick-disconnect') &&
    prop5Pin &&
    !proposedQds.includes('.187-quick-disconnect')
  ) {
    return `Lever connector mismatch on ${contextLabel}: requires .187" (4.8 mm) individual switches, proposed offer specifies 5-pin JST PH header.`;
  }
  return null;
}

function wiredBoardForRequirement(project: ArtProject, requirementId: string): Encoder | undefined {
  if (!project.wiring) return undefined;
  if (requirementId.startsWith('wiring:board:')) {
    const boardId = requirementId.slice('wiring:board:'.length);
    return project.wiring.boards.find((b) => b.id === boardId);
  }
  if (requirementId.startsWith('pcb:')) {
    const parts = requirementId.split(':');
    const placement = parts[2];
    if (placement) return project.wiring.boards.find((b) => b.mount?.placement === placement);
  }
  return undefined;
}

function wiredHarnessTerminals(project: ArtProject, line: DemandLineDetail): readonly string[] {
  const out: string[] = [];
  for (const board of project.wiring?.boards ?? []) {
    const meta = getEncoderCatalogMeta(board);
    if (!meta?.harnessIds?.length) continue;
    // Match panel scope if board has a mount and line references a player/position.
    for (const hid of meta.harnessIds) {
      const known = KNOWN_VARIANT_TERMINALS[hid];
      if (known) out.push(...known);
    }
  }
  if (
    line.requirementId.startsWith('control:button') ||
    line.requirementId.startsWith('control:auxiliary')
  ) {
    return dedupe(out.filter((t) => QD_TERMINALS.has(t)));
  }
  if (line.requirementId.startsWith('control:stick')) {
    return dedupe(out.filter((t) => t === '5-pin-jst-ph' || QD_TERMINALS.has(t)));
  }
  return [];
}

function compareEncoderProfiles(
  fromProfile: EncoderProfile,
  toProfile: EncoderProfile,
  board: Encoder | undefined,
  project: ArtProject,
): {
  readonly hardwareDifferences: readonly string[];
  readonly harnessFindings: readonly string[];
  readonly compatibilityFindings: readonly string[];
  readonly siblingUntouched: readonly string[];
} {
  const hw: string[] = [];
  const harness: string[] = [];
  const compat: string[] = [];
  const siblings: string[] = [];

  hw.push(
    `Encoder model change: ${fromProfile.name} (${fromProfile.id}) -> ${toProfile.name} (${toProfile.id}).`,
  );
  if (fromProfile.formFactor !== toProfile.formFactor) {
    hw.push(`Form factor changes from ${fromProfile.formFactor} to ${toProfile.formFactor}.`);
  }
  if (fromProfile.brookSpec && toProfile.brookSpec) {
    const a = fromProfile.brookSpec;
    const b = toProfile.brookSpec;
    if (
      a.dimensionsMm.width !== b.dimensionsMm.width ||
      a.dimensionsMm.depth !== b.dimensionsMm.depth
    ) {
      hw.push(
        `PCB footprint changes from ${a.dimensionsMm.width}×${a.dimensionsMm.depth} mm to ${b.dimensionsMm.width}×${b.dimensionsMm.depth} mm (mounting holes and standoffs must be re-verified).`,
      );
    }
    if (a.hasPreSoldered20Pin !== b.hasPreSoldered20Pin) {
      hw.push(
        `20-pin header: ${a.hasPreSoldered20Pin ? 'pre-soldered' : 'absent/solder-pads'} -> ${b.hasPreSoldered20Pin ? 'pre-soldered' : 'absent/solder-pads'}.`,
      );
    }
    if (a.hasScrewTerminals !== b.hasScrewTerminals) {
      hw.push(`Screw terminals: ${String(a.hasScrewTerminals)} -> ${String(b.hasScrewTerminals)}.`);
    }
    if (a.wireless !== b.wireless) {
      hw.push(`Connection mode: ${a.connectionMode} -> ${b.connectionMode}.`);
    }
  }
  if (toProfile.breakoutOrSolderingRequired) {
    hw.push(
      `${toProfile.name} has unpopulated solder pads only and requires a breakout board or direct soldering.`,
    );
    harness.push(
      `MINI_BREAKOUT_REQUIRED: ${toProfile.name} lacks a pre-soldered 20-pin header; existing 20-pin fighting board cables cannot plug in directly.`,
    );
  }
  if (!toProfile.hasVerifiedPinout) {
    compat.push(
      `${toProfile.name} lacks a verified pinout/layout drawing for automatic lead assignment; manual hardware verification required.`,
    );
  }

  // Reuse #772 previewEncoderProfileSwap & harness metadata checks on the matched board.
  if (board && project.wiring) {
    const meta = getEncoderCatalogMeta(board);
    for (const hid of meta?.harnessIds ?? []) {
      if (
        (hid === 'brook-fighting-board-cable' || hid === 'fa-ufb20pin-harness') &&
        (toProfile.breakoutOrSolderingRequired ||
          !toProfile.connectors.some(
            (c) => c.kind === '20-pin-header' && c.installed === 'pre-soldered',
          ))
      ) {
        harness.push(
          `Attached harness "${hid}" on ${board.name} requires a pre-soldered 20-pin header, which ${toProfile.name} does not provide.`,
        );
      }
      if (
        hid === 'fa-usa-wire-bundle' &&
        !toProfile.connectors.some(
          (c) => c.kind === 'screw-terminal' && c.installed === 'pre-soldered',
        )
      ) {
        harness.push(
          `Attached harness "${hid}" on ${board.name} requires confirmed screw terminals, which ${toProfile.name} does not confirm.`,
        );
      }
    }
    try {
      const swap = previewEncoderProfileSwap(
        project.wiring,
        wirePanels(project),
        board.id,
        toProfile.id,
      );
      for (const c of swap.conflicts) {
        harness.push(`#772 swap conflict (${c.kind}): ${c.reason}`);
      }
      for (const hold of swap.holdReasons) {
        harness.push(`#772 swap hold: ${hold}`);
      }
      for (const unk of swap.targetInspection.unknowns) {
        compat.push(`#772 terminal review: ${unk.message}`);
      }
      siblings.push(...swap.siblingIdsUntouched);
    } catch (e) {
      harness.push(
        e instanceof Error ? e.message : 'Unable to evaluate encoder swap compatibility.',
      );
    }
  }

  return {
    hardwareDifferences: dedupe(hw),
    harnessFindings: dedupe(harness),
    compatibilityFindings: dedupe(compat),
    siblingUntouched: dedupe(siblings),
  };
}

interface SelectedSupplierEval {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly currency: string | null;
  readonly merchandiseSubtotal: number | null;
  readonly discountApplied: number | null;
  readonly shipping: number | null;
  readonly tax: number | null;
  readonly orderTotal: number | null;
  readonly notes: readonly string[];
}

function evaluateSelectedOrders(
  demand: ProcurementDemandReport,
  state: ProcurementState,
  asOfDate: string | null,
): {
  readonly bySupplier: ReadonlyMap<string, SelectedSupplierEval>;
  readonly deliveredEntries: readonly CurrencyTotalEntry[];
  readonly merchandiseEntries: readonly CurrencyTotalEntry[];
} {
  const quotesById = new Map<string, ProcurementQuote>(state.quotes.map((q) => [q.id, q] as const));
  const suppliersById = new Map<string, SupplierTerms>(
    state.suppliers.map((s) => [s.supplierId, s] as const),
  );

  const grouped = new Map<
    string,
    { supplierName: string; items: { currency: string; spend: number | null }[] }
  >();
  const merchandiseEntries: CurrencyTotalEntry[] = [];

  for (const line of demand.lines) {
    if (line.excluded || line.remainingToBuyUnits === 0) continue;
    const quote = line.selectedQuoteId ? quotesById.get(line.selectedQuoteId) : undefined;
    if (!quote) continue;
    const assess = assessQuoteForRequirement(
      quote,
      { requirementId: line.requirementId, unit: line.unit, variantId: line.variantId },
      { asOfDate, supplierTerms: suppliersById.get(quote.supplierId) },
    );
    const packs = line.packsToBuy;
    const effective = packs !== null && packs > 0 ? assess.effectivePackPrice(packs) : null;
    const spend =
      packs === 0
        ? 0
        : packs !== null && effective !== null
          ? roundCurrency(packs * effective)
          : null;
    merchandiseEntries.push({ currency: quote.currency, amount: spend });

    const entry = grouped.get(quote.supplierId) ?? {
      supplierName: quote.supplierName,
      items: [],
    };
    entry.items.push({ currency: quote.currency, spend });
    grouped.set(quote.supplierId, entry);
  }

  const bySupplier = new Map<string, SelectedSupplierEval>();
  const deliveredEntries: CurrencyTotalEntry[] = [];
  const contingencyPct = state.contingencyPercent ?? 0;

  for (const [supplierId, bucket] of grouped) {
    const terms = suppliersById.get(supplierId);
    const supplierName = terms?.supplierName ?? bucket.supplierName;
    const currencies = [...new Set(bucket.items.map((i) => i.currency).filter(Boolean))].sort(
      compareLex,
    );
    const notes: string[] = [];

    if (currencies.length !== 1 || bucket.items.some((i) => i.spend === null || !i.currency)) {
      if (currencies.length > 1) {
        notes.push(
          `Mixed currencies (${currencies.join(', ')}) at ${supplierName}; totals kept separate.`,
        );
      } else {
        notes.push(`One or more selected lines at ${supplierName} have unknown price or currency.`);
      }
      bySupplier.set(supplierId, {
        supplierId,
        supplierName,
        currency: currencies.length === 1 ? (currencies[0] ?? null) : null,
        merchandiseSubtotal: null,
        discountApplied: null,
        shipping: null,
        tax: null,
        orderTotal: null,
        notes,
      });
      for (const item of bucket.items) {
        deliveredEntries.push({ currency: item.currency, amount: null });
      }
      continue;
    }

    const currency = currencies[0] ?? '';
    let merch = 0;
    for (const item of bucket.items) merch = roundCurrency(merch + (item.spend ?? 0));

    const usableTerms =
      terms && terms.currency !== '' && terms.currency === currency ? terms : undefined;
    if (!terms) {
      notes.push(`Supplier terms missing for ${supplierName}; shipping cannot be assumed zero.`);
    } else if (terms.currency === '') {
      notes.push(`Supplier terms currency missing for ${supplierName}.`);
    } else if (terms.currency !== currency) {
      notes.push(
        `Supplier terms currency (${terms.currency}) mismatches quote currency (${currency}).`,
      );
    }

    const pctDisc =
      usableTerms?.discountPercent != null && usableTerms.discountPercent > 0
        ? roundCurrency((merch * usableTerms.discountPercent) / 100)
        : 0;
    const amtDisc =
      usableTerms?.discountAmount != null && usableTerms.discountAmount > 0
        ? roundCurrency(usableTerms.discountAmount)
        : 0;
    const discountApplied = roundCurrency(Math.min(merch, roundCurrency(pctDisc + amtDisc)));
    const discounted = roundCurrency(merch - discountApplied);

    let shipping: number | null = null;
    if (usableTerms && usableTerms.shipping !== null) {
      const freeOver = usableTerms.freeShippingOver;
      shipping =
        freeOver != null && discounted >= freeOver ? 0 : roundCurrency(usableTerms.shipping);
      if (freeOver != null && discounted < freeOver) {
        notes.push(
          `Add ${roundCurrency(freeOver - discounted).toFixed(2)} ${currency} at ${supplierName} to reach free shipping.`,
        );
      }
    } else if (usableTerms?.shipping === null) {
      notes.push(`Shipping for ${supplierName} is unknown and cannot be assumed zero.`);
    }

    if (usableTerms?.minOrderSubtotal != null && merch < usableTerms.minOrderSubtotal) {
      notes.push(
        `${supplierName} is ${roundCurrency(usableTerms.minOrderSubtotal - merch).toFixed(2)} ${currency} below minimum order subtotal.`,
      );
    }

    let tax: number | null = 0;
    if (usableTerms?.taxRatePercent != null) {
      const inclShip = usableTerms.taxIncludesShipping === true;
      if (inclShip && shipping === null) {
        tax = null;
        notes.push(`Tax for ${supplierName} includes unknown shipping.`);
      } else {
        const base = roundCurrency(discounted + (inclShip ? (shipping ?? 0) : 0));
        tax = roundCurrency((base * usableTerms.taxRatePercent) / 100);
      }
    } else if (!usableTerms && terms?.taxRatePercent != null) {
      tax = null;
    }

    const baseOrderTotal =
      shipping !== null && tax !== null
        ? roundCurrency(roundCurrency(discounted + shipping) + tax)
        : null;
    const orderTotal =
      baseOrderTotal !== null && contingencyPct > 0
        ? roundCurrency(baseOrderTotal + roundCurrency((baseOrderTotal * contingencyPct) / 100))
        : baseOrderTotal;

    bySupplier.set(supplierId, {
      supplierId,
      supplierName,
      currency,
      merchandiseSubtotal: merch,
      discountApplied,
      shipping,
      tax,
      orderTotal,
      notes,
    });
    deliveredEntries.push({ currency, amount: orderTotal });
  }

  return { bySupplier, deliveredEntries, merchandiseEntries };
}

function buildCurrencyDeltas(
  beforeEntries: readonly CurrencyTotalEntry[],
  afterEntries: readonly CurrencyTotalEntry[],
): readonly CurrencyDelta[] {
  const currencies = [
    ...new Set([...beforeEntries.map((e) => e.currency), ...afterEntries.map((e) => e.currency)]),
  ]
    .filter(Boolean)
    .sort(compareLex);

  const sumFor = (entries: readonly CurrencyTotalEntry[], cur: string): number | null => {
    const matched = entries.filter((e) => e.currency === cur);
    if (matched.length === 0) return 0;
    let sum = 0;
    for (const item of matched) {
      if (item.amount === null) return null;
      sum = roundCurrency(sum + item.amount);
    }
    return sum;
  };

  return currencies.map((currency) => {
    const beforeAmount = sumFor(beforeEntries, currency);
    const afterAmount = sumFor(afterEntries, currency);
    const delta =
      beforeAmount !== null && afterAmount !== null
        ? roundCurrency(afterAmount - beforeAmount)
        : null;
    return { currency, beforeAmount, afterAmount, delta };
  });
}

function checkOrderPreservation(
  currentState: ProcurementState,
  nextState: ProcurementState,
): readonly string[] {
  const errors: string[] = [];
  const nextById = new Map(nextState.orders.map((o) => [o.id, o] as const));
  for (const prev of currentState.orders) {
    const next = nextById.get(prev.id);
    if (!next) {
      errors.push(
        `Accepted order "${prev.id}" (${prev.supplierName}) cannot be deleted while applying a shopping plan.`,
      );
      continue;
    }
    if (next.packsReceived < prev.packsReceived) {
      errors.push(
        `Recorded delivery count on order "${prev.id}" cannot decrease (${prev.packsReceived} -> ${next.packsReceived}).`,
      );
    }
    if (
      next.packQty !== prev.packQty ||
      next.packPriceAtOrder !== prev.packPriceAtOrder ||
      next.currency !== prev.currency
    ) {
      errors.push(
        `Historical pack size, price, or currency on accepted order "${prev.id}" cannot be rewritten.`,
      );
    }
  }
  return errors;
}

/**
 * Stage a chosen basket's quote assignments onto a ProcurementState non-destructively,
 * preserving all locked selections, recorded orders, supplier terms, and unrelated lines.
 */
export function applyBasketToState(
  currentState: ProcurementState,
  basket: ProcurementBasket,
  demand: ProcurementDemandReport,
): ProcurementState {
  let state = validateProcurementState(currentState);
  const linesById = new Map(demand.lines.map((l) => [l.requirementId, l] as const));
  const lockedIds = new Set(state.selections.filter((s) => s.locked).map((s) => s.requirementId));

  for (const assign of basket.assignments) {
    if (lockedIds.has(assign.requirementId)) continue;
    const line = linesById.get(assign.requirementId);
    state = selectQuoteForRequirement(state, assign.requirementId, assign.quoteId, {
      revision: demand.revision,
      unit: line?.unit ?? assign.unit,
      qty: line?.grossNeeded ?? assign.neededUnits,
      variantId: line?.variantId ?? null,
    });
  }
  return validateProcurementState(state);
}

/**
 * Refresh stale revision/quantity snapshots on selections whose quotes remain valid,
 * leaving retired/unavailable/incompatible selections flagged for manual review.
 */
export function refreshProcurementSnapshots(
  state: ProcurementState,
  demand: ProcurementDemandReport,
): ProcurementState {
  let next = validateProcurementState(state);
  const linesById = new Map(demand.lines.map((l) => [l.requirementId, l] as const));
  const quotesById = new Map(next.quotes.map((q) => [q.id, q] as const));
  for (const sel of next.selections) {
    const line = linesById.get(sel.requirementId);
    if (!line || sel.acceptedQuoteId === null) continue;
    const quote = quotesById.get(sel.acceptedQuoteId);
    if (!quote || quote.availability === 'retired' || quote.excluded) continue;
    next = selectQuoteForRequirement(next, sel.requirementId, sel.acceptedQuoteId, {
      revision: demand.revision,
      unit: line.unit,
      qty: line.grossNeeded,
      variantId: line.variantId,
      locked: sel.locked,
    });
  }
  return next;
}

function positionTokens(position: string): readonly string[] {
  const tokens: string[] = [];
  const matches = position.match(/Player\s*\d+/gi);
  if (matches) for (const m of matches) tokens.push(m.toLowerCase().replace(/\s+/g, ' '));
  return dedupe(tokens);
}

/**
 * Preview a proposed ProcurementState against the live project without mutating anything.
 * Classifies seller switches vs blocked hardware substitutions, reuses #716 compatibility
 * and #772 harness/encoder swap checks, protects locked lines and accepted orders, and
 * detects stale revisions or retired/expired offers before counting them.
 */
export function previewProcurementPlan(
  project: ArtProject,
  proposedState: ProcurementState,
  options?: ProcurementPreviewOptions,
): ProcurementPlanPreview {
  const currentState = project.records?.procurement
    ? validateProcurementState(project.records.procurement)
    : emptyProcurementState();
  const nextState = validateProcurementState(proposedState);

  const asOfDate =
    options?.asOfDate !== undefined
      ? options.asOfDate
      : (nextState.asOfDate ?? currentState.asOfDate ?? null);
  const demandOpts: DeriveDemandOptions = {
    ...(options?.demandOptions ?? {}),
    ...(options?.scope !== undefined ? { scope: options.scope } : {}),
    asOfDate,
  };
  const basketOpts: BasketCompareOptions = {
    ...(options?.basketOptions ?? {}),
    asOfDate,
  };

  const baselineDemand = deriveProcurementDemand(project, currentState, demandOpts);
  const proposedDemand = deriveProcurementDemand(project, nextState, demandOpts);
  const baselineBaskets = compareProcurementBaskets(baselineDemand.lines, currentState, basketOpts);
  const proposedBaskets = compareProcurementBaskets(proposedDemand.lines, nextState, basketOpts);

  const demandRevision = computeDemandRevision(baselineDemand);
  const expectedDemandRevision = options?.expectedDemandRevision ?? null;
  const unlockedSet = new Set(options?.unlockedRequirementIds ?? []);

  const beforeLines = new Map(baselineDemand.lines.map((l) => [l.requirementId, l] as const));
  const afterLines = new Map(proposedDemand.lines.map((l) => [l.requirementId, l] as const));
  const beforeQuotes = new Map(currentState.quotes.map((q) => [q.id, q] as const));
  const afterQuotes = new Map(nextState.quotes.map((q) => [q.id, q] as const));
  const beforeSelections = new Map(
    currentState.selections.map((s) => [s.requirementId, s] as const),
  );
  const afterSelections = new Map(nextState.selections.map((s) => [s.requirementId, s] as const));
  const afterSuppliers = new Map(nextState.suppliers.map((s) => [s.supplierId, s] as const));

  const outdatedAssumptions: StaleAssumption[] = [];
  const lockConflicts: LockConflict[] = [];
  const blockReasons: string[] = [];

  if (expectedDemandRevision !== null && expectedDemandRevision !== demandRevision) {
    outdatedAssumptions.push({
      kind: 'demand-revision',
      requirementId: null,
      quoteId: null,
      message:
        'Project design, quantities, or stock changed since comparison began; refresh and re-compare before applying.',
      blocking: true,
    });
  }

  for (const err of checkOrderPreservation(currentState, nextState)) {
    blockReasons.push(err);
  }

  // Lazy #716 compatibility & #772 detachable harness summaries (computed once if cabinet exists).
  const compatGroups = project.cabinet
    ? compatibility(
        project.cabinet,
        project.workshop?.record ?? newWorkshop(project.cabinet, ''),
        'in',
        project.design,
        project,
      )
    : [];
  const detachablePlans = detachableHarnessPlans(project);

  const allReqIds = [...new Set([...beforeLines.keys(), ...afterLines.keys()])].sort(compareLex);
  const lineDiffs: PlanLineDiff[] = [];
  const allHwDiffs: string[] = [];
  const allCompatFindings: string[] = [];
  const allHarnessFindings: string[] = [];
  const allRemainingReviews: string[] = [...proposedDemand.reviewHolds];
  const siblingBoardsUntouched = new Set<string>();

  for (const reqId of allReqIds) {
    const bLine = beforeLines.get(reqId);
    const aLine = afterLines.get(reqId);
    const refLine = aLine ?? bLine;
    if (!refLine) continue;

    const bSel = beforeSelections.get(reqId);
    const aSel = afterSelections.get(reqId);
    const bQuoteId = bLine?.acceptedQuoteId ?? bSel?.acceptedQuoteId ?? null;
    const aQuoteId = aLine?.acceptedQuoteId ?? aSel?.acceptedQuoteId ?? null;
    const bQuote = bQuoteId ? beforeQuotes.get(bQuoteId) : undefined;
    const aQuote = aQuoteId ? afterQuotes.get(aQuoteId) : undefined;

    const lockedBefore = bSel?.locked ?? false;
    const lockedAfter = aSel?.locked ?? false;

    // Protect locked selections from silent overwrite.
    if (
      lockedBefore &&
      !unlockedSet.has(reqId) &&
      (bQuoteId !== aQuoteId || (bSel?.excluded ?? false) !== (aSel?.excluded ?? false))
    ) {
      lockConflicts.push({
        requirementId: reqId,
        label: refLine.label,
        position: refLine.position,
        lockedQuoteId: bQuoteId,
        proposedQuoteId: aQuoteId,
        message: `Locked selection on "${refLine.label}" (${refLine.position}) cannot be overwritten without unlocking first.`,
      });
    }

    // Stale assumptions on proposed active selection.
    if (aSel && !aSel.excluded && aLine && !aLine.excluded) {
      if (aSel.acceptedRevision != null && aSel.acceptedRevision !== proposedDemand.revision) {
        outdatedAssumptions.push({
          kind: 'demand-revision',
          requirementId: reqId,
          quoteId: aQuoteId,
          message: `Selection on "${aLine.label}" was made on earlier revision ${aSel.acceptedRevision} (current ${proposedDemand.revision}); review before counting.`,
          blocking: true,
        });
      }
      if (
        aSel.acceptedQty != null &&
        aLine.grossNeeded !== null &&
        Math.abs(aSel.acceptedQty - aLine.grossNeeded) > QTY_EPS
      ) {
        outdatedAssumptions.push({
          kind: 'quantity-changed',
          requirementId: reqId,
          quoteId: aQuoteId,
          message: `Quantity for "${aLine.label}" changed from ${aSel.acceptedQty} to ${aLine.grossNeeded} ${aLine.unit}; review pack count before applying.`,
          blocking: true,
        });
      }
      if (aSel.acceptedUnit != null && !unitsCompatible(aSel.acceptedUnit, aLine.unit)) {
        outdatedAssumptions.push({
          kind: 'unit-changed',
          requirementId: reqId,
          quoteId: aQuoteId,
          message: `Unit for "${aLine.label}" changed from "${aSel.acceptedUnit}" to "${aLine.unit}"; re-select a matching quote.`,
          blocking: true,
        });
      }
      if (
        aSel.acceptedVariantId != null &&
        aLine.variantId !== null &&
        aSel.acceptedVariantId !== aLine.variantId
      ) {
        outdatedAssumptions.push({
          kind: 'variant-changed',
          requirementId: reqId,
          quoteId: aQuoteId,
          message: `Hardware variant for "${aLine.label}" changed from "${aSel.acceptedVariantId}" to "${aLine.variantId}"; re-verify offer match.`,
          blocking: true,
        });
      }
    }

    if (aQuote && aLine && !aLine.excluded) {
      const assess = assessQuoteForRequirement(
        aQuote,
        { requirementId: reqId, unit: aLine.unit, variantId: aLine.variantId },
        { asOfDate, supplierTerms: afterSuppliers.get(aQuote.supplierId) },
      );
      if (assess.reasons.includes('retired')) {
        outdatedAssumptions.push({
          kind: 'quote-retired',
          requirementId: reqId,
          quoteId: aQuote.id,
          message: `Selected offer "${aQuote.label}" (${aQuote.supplierName}) is retired; pick a current offer before counting it.`,
          blocking: true,
        });
      } else if (assess.reasons.includes('unavailable')) {
        outdatedAssumptions.push({
          kind: 'quote-unavailable',
          requirementId: reqId,
          quoteId: aQuote.id,
          message: `Selected offer "${aQuote.label}" (${aQuote.supplierName}) is out of stock or unavailable.`,
          blocking: true,
        });
      } else if (
        aQuote.maxAvailablePacks != null &&
        aLine.packsToBuy !== null &&
        aLine.packsToBuy > aQuote.maxAvailablePacks
      ) {
        outdatedAssumptions.push({
          kind: 'quote-unavailable',
          requirementId: reqId,
          quoteId: aQuote.id,
          message: `Selected offer "${aQuote.label}" has ${aQuote.maxAvailablePacks} packs available, but ${aLine.packsToBuy} packs are needed.`,
          blocking: true,
        });
      }
      if (assess.isExpired) {
        outdatedAssumptions.push({
          kind: 'quote-expired',
          requirementId: reqId,
          quoteId: aQuote.id,
          message: `Selected offer "${aQuote.label}" (${aQuote.supplierName}) expired on ${aQuote.validUntil ?? 'unknown date'}.`,
          blocking: true,
        });
      }
      if (aQuote.excluded) {
        outdatedAssumptions.push({
          kind: 'quote-changed',
          requirementId: reqId,
          quoteId: aQuote.id,
          message: `Selected offer "${aQuote.label}" is excluded from comparison.`,
          blocking: true,
        });
      }
      if (
        bQuote?.id === aQuote.id &&
        (bQuote.packPrice !== aQuote.packPrice ||
          bQuote.currency !== aQuote.currency ||
          bQuote.packQty !== aQuote.packQty)
      ) {
        outdatedAssumptions.push({
          kind: 'quote-changed',
          requirementId: reqId,
          quoteId: aQuote.id,
          message: `Quote "${aQuote.label}" terms changed (${bQuote.packPrice ?? 'unknown'} ${bQuote.currency} / pk ${bQuote.packQty} -> ${aQuote.packPrice ?? 'unknown'} ${aQuote.currency} / pk ${aQuote.packQty}).`,
          blocking: false,
        });
      }
    }

    // Detect hardware substitution & run #716 / #772 checks.
    const requiredVariant = bLine?.variantId ?? null;
    const beforeVariant = bQuote?.variantId ?? requiredVariant;
    const afterVariant = aQuote?.variantId ?? null;

    const lineHwDiffs: string[] = [];
    const lineCompat: string[] = [];
    const lineHarness: string[] = [];
    const lineReviews: string[] = [];
    let hardwareSubstitution = false;
    let recommendedWorkflow: string | null = null;

    const selectionChanged =
      bQuoteId !== aQuoteId ||
      (bLine?.excluded ?? false) !== (aLine?.excluded ?? false) ||
      lockedBefore !== lockedAfter ||
      bLine?.packsToBuy !== aLine?.packsToBuy ||
      bLine?.outstandingSpend !== aLine?.outstandingSpend;

    if (aQuote && aLine && !aLine.excluded) {
      const variantMismatch =
        (requiredVariant !== null && afterVariant !== null && afterVariant !== requiredVariant) ||
        (bQuote?.variantId != null && afterVariant !== null && afterVariant !== bQuote.variantId);
      const statusSubst =
        aQuote.matchStatus === 'incompatible' || aQuote.matchStatus === 'unverified-substitute';

      const expectedTerms = inferTerminals(
        requiredVariant ?? beforeVariant,
        [bLine?.label ?? '', bQuote?.label ?? '', bQuote?.sku ?? ''],
        options?.resolveVariantTerminals,
      );
      const wiredTerms = wiredHarnessTerminals(project, aLine);
      const proposedTerms = inferTerminals(
        afterVariant,
        [aQuote.label, aQuote.sku, aQuote.notes],
        options?.resolveVariantTerminals,
      );
      const termConflict =
        detectTerminalConflict(expectedTerms, proposedTerms, aLine.label) ??
        detectTerminalConflict(wiredTerms, proposedTerms, `${aLine.label} (wired harness)`);

      if (variantMismatch || statusSubst || termConflict !== null) {
        hardwareSubstitution = true;
        if (variantMismatch) {
          lineHwDiffs.push(
            `Hardware variant differs: required "${requiredVariant ?? beforeVariant ?? 'unspecified'}", proposed "${afterVariant ?? aQuote.label}".`,
          );
        }
        if (aQuote.matchStatus === 'incompatible') {
          lineCompat.push(`Offer "${aQuote.label}" is marked incompatible with "${aLine.label}".`);
        } else if (aQuote.matchStatus === 'unverified-substitute') {
          lineCompat.push(
            `Offer "${aQuote.label}" is an unverified substitute and cannot be silently applied as a drop-in part.`,
          );
        }
        if (termConflict) {
          lineHwDiffs.push(termConflict);
          lineHarness.push(`#772 harness terminal conflict: ${termConflict}`);
          lineCompat.push(termConflict);
        }

        // Encoder profile comparison & #772 swap preview when switching encoders (e.g., Gen-5 -> Gen-5 Mini).
        const resolveEnc = (rawId: string | null, labelHint = ''): EncoderProfile['id'] | null => {
          if (rawId && isEncoderProfileId(rawId)) return rawId;
          const norm = `${rawId ?? ''} ${labelHint}`.toLowerCase();
          if (/gen-?5x-?\s*mini/.test(norm)) return 'brook-gen5x-mini';
          if (/gen-?5-?\s*mini/.test(norm)) return 'brook-gen5-mini';
          if (/gen-?5w/.test(norm)) return 'brook-gen5w-full';
          if (/gen-?5x/.test(norm)) return 'brook-gen5x-full';
          if (/gen-?5/.test(norm)) return 'brook-gen5-full';
          return null;
        };
        const board = wiredBoardForRequirement(project, reqId);
        const fromEncId =
          resolveEnc(requiredVariant, bLine?.label ?? '') ??
          (board ? detectEncoderProfileId(board) : null);
        const toEncId = resolveEnc(afterVariant, aQuote.label);

        if (fromEncId && toEncId && fromEncId !== toEncId) {
          const fromProf = getEncoderProfile(fromEncId);
          const toProf = getEncoderProfile(toEncId);
          if (fromProf && toProf) {
            const cmp = compareEncoderProfiles(fromProf, toProf, board, project);
            lineHwDiffs.push(...cmp.hardwareDifferences);
            lineHarness.push(...cmp.harnessFindings);
            lineCompat.push(...cmp.compatibilityFindings);
            for (const sib of cmp.siblingUntouched) siblingBoardsUntouched.add(sib);
          }
          recommendedWorkflow =
            'Open Wiring -> Encoder & Harness Studio to review pinouts, breakout clearance, and swap encoder hardware explicitly.';
        } else if (
          termConflict ||
          reqId.startsWith('catalog:harness:') ||
          reqId.startsWith('catalog:adapter:')
        ) {
          recommendedWorkflow =
            'Open Wiring -> Encoder & Harness Studio or Hardware Picker to update switches and harnesses before ordering.';
        } else {
          recommendedWorkflow =
            'Review physical openings, clearance, and model compatibility in Hardware Picker / Workshop -> Hardware before switching parts.';
        }
      }

      if (!unitsCompatible(aQuote.unit, aLine.unit)) {
        lineCompat.push(
          `Offer unit "${aQuote.unit}" is incompatible with requirement unit "${aLine.unit}".`,
        );
      }
    }

    // Attach #716 compatibility & detachable harness checks for changed or substituted positions.
    if (selectionChanged || hardwareSubstitution) {
      const posToks = positionTokens(refLine.position);
      for (const grp of compatGroups) {
        const gLabel = grp.label.toLowerCase();
        const matchesPos = posToks.length === 0 || posToks.some((tok) => gLabel.includes(tok));
        if (!matchesPos) continue;
        for (const chk of grp.checks) {
          if (/stop|conflict|mismatch|changed|unassigned|review|link/i.test(chk)) {
            if (hardwareSubstitution) lineCompat.push(`#716 ${grp.label}: ${chk}`);
            else lineReviews.push(`#716 ${grp.label}: ${chk}`);
          }
        }
      }
      for (const plan of detachablePlans) {
        const pLabel = plan.label.toLowerCase();
        const matchesPos = posToks.length === 0 || posToks.some((tok) => pLabel.includes(tok));
        if (!matchesPos) continue;
        if (plan.state !== 'ready-for-trial') {
          const summary = harnessBoundarySummary(plan, 'in');
          for (const entry of summary) {
            if (hardwareSubstitution) lineHarness.push(`#772 ${plan.label}: ${entry}`);
            else lineReviews.push(`#772 ${plan.label}: ${entry}`);
          }
        }
      }
      if (aLine?.unknownReasons.length) {
        lineReviews.push(...aLine.unknownReasons);
      }
    }

    let changeKind: PlanLineChangeKind = 'unchanged';
    if ((bLine?.excluded ?? false) !== (aLine?.excluded ?? false)) {
      changeKind = 'exclusion-changed';
    } else if (hardwareSubstitution) {
      changeKind = 'hardware-substitution';
    } else if (bQuoteId === null && aQuoteId !== null) {
      changeKind = 'selection-added';
    } else if (bQuoteId !== null && aQuoteId === null) {
      changeKind = 'selection-cleared';
    } else if (bQuoteId !== aQuoteId) {
      changeKind = 'seller-switch';
    } else if (
      bLine?.selectedPackQty !== aLine?.selectedPackQty ||
      bLine?.packsToBuy !== aLine?.packsToBuy ||
      bLine?.outstandingSpend !== aLine?.outstandingSpend ||
      bLine?.outstandingCurrency !== aLine?.outstandingCurrency
    ) {
      changeKind = 'pack-or-terms';
    }

    const lineBlocked =
      hardwareSubstitution ||
      (aQuote !== undefined &&
        aLine !== undefined &&
        !aLine.excluded &&
        !unitsCompatible(aQuote.unit, aLine.unit));

    const diff: PlanLineDiff = {
      requirementId: reqId,
      label: refLine.label,
      position: refLine.position,
      unit: refLine.unit,
      changeKind,
      beforeQuoteId: bQuoteId,
      afterQuoteId: aQuoteId,
      beforeSupplier: bQuote?.supplierName ?? null,
      afterSupplier: aQuote?.supplierName ?? null,
      beforeVariantId: beforeVariant,
      afterVariantId: afterVariant,
      beforePackQty: bLine?.selectedPackQty ?? refLine.selectedPackQty,
      afterPackQty: aLine?.selectedPackQty ?? refLine.selectedPackQty,
      beforePacksToBuy: bLine?.packsToBuy ?? null,
      afterPacksToBuy: aLine?.packsToBuy ?? null,
      beforeSurplusUnits: bLine?.surplusUnits ?? null,
      afterSurplusUnits: aLine?.surplusUnits ?? null,
      beforeSpend: bLine?.outstandingSpend ?? null,
      beforeCurrency: bLine?.outstandingCurrency ?? '',
      afterSpend: aLine?.outstandingSpend ?? null,
      afterCurrency: aLine?.outstandingCurrency ?? '',
      lockedBefore,
      lockedAfter,
      hardwareSubstitution,
      blocked: lineBlocked,
      hardwareDifferences: dedupe(lineHwDiffs),
      compatibilityFindings: dedupe(lineCompat),
      harnessFindings: dedupe(lineHarness),
      remainingReviews: dedupe(lineReviews),
      recommendedWorkflow,
    };

    lineDiffs.push(diff);
    allHwDiffs.push(...diff.hardwareDifferences);
    allCompatFindings.push(...diff.compatibilityFindings);
    allHarnessFindings.push(...diff.harnessFindings);
    allRemainingReviews.push(...diff.remainingReviews);
    if (diff.blocked) {
      blockReasons.push(
        `Blocked silent hardware change on "${diff.label}" (${diff.position}): ${diff.recommendedWorkflow ?? 'explicit hardware review required.'}`,
      );
    }
  }

  const changedLines = lineDiffs.filter(
    (d) => d.changeKind !== 'unchanged' || d.lockedBefore !== d.lockedAfter,
  );
  const affectedPositions = dedupe(changedLines.map((d) => d.position).filter(Boolean));
  const affectedPosSet = new Set(affectedPositions);
  const untouchedSiblingPositions = dedupe([
    ...siblingBoardsUntouched,
    ...lineDiffs
      .filter((d) => d.changeKind === 'unchanged' && d.position && !affectedPosSet.has(d.position))
      .map((d) => d.position)
      .sort((a, b) => {
        const aPlayer = /player|dock/i.test(a) ? 0 : 1;
        const bPlayer = /player|dock/i.test(b) ? 0 : 1;
        return aPlayer - bPlayer || compareLex(a, b);
      }),
  ]);

  const changedPacks: ChangedPackEntry[] = changedLines
    .filter(
      (d) =>
        d.beforePackQty !== d.afterPackQty ||
        d.beforePacksToBuy !== d.afterPacksToBuy ||
        d.beforeSurplusUnits !== d.afterSurplusUnits,
    )
    .map((d) => ({
      requirementId: d.requirementId,
      label: d.label,
      position: d.position,
      beforePackQty: d.beforePackQty,
      afterPackQty: d.afterPackQty,
      beforePacks: d.beforePacksToBuy,
      afterPacks: d.afterPacksToBuy,
      beforeSurplus: d.beforeSurplusUnits,
      afterSurplus: d.afterSurplusUnits,
    }));

  const supplierChanges: SupplierChangeEntry[] = changedLines
    .filter((d) => d.beforeSupplier !== d.afterSupplier)
    .map((d) => ({
      requirementId: d.requirementId,
      label: d.label,
      position: d.position,
      beforeSupplier: d.beforeSupplier,
      afterSupplier: d.afterSupplier,
    }));

  const beforeOrders = evaluateSelectedOrders(baselineDemand, currentState, asOfDate);
  const afterOrders = evaluateSelectedOrders(proposedDemand, nextState, asOfDate);
  const supplierIds = [
    ...new Set([...beforeOrders.bySupplier.keys(), ...afterOrders.bySupplier.keys()]),
  ].sort(compareLex);

  const perOrderCharges: SupplierChargeDelta[] = supplierIds.map((supplierId) => {
    const b = beforeOrders.bySupplier.get(supplierId);
    const a = afterOrders.bySupplier.get(supplierId);
    return {
      supplierId,
      supplierName: a?.supplierName ?? b?.supplierName ?? supplierId,
      currency: a?.currency ?? b?.currency ?? null,
      beforeShipping: b ? b.shipping : 0,
      afterShipping: a ? a.shipping : 0,
      beforeDiscount: b ? b.discountApplied : 0,
      afterDiscount: a ? a.discountApplied : 0,
      beforeTax: b ? b.tax : 0,
      afterTax: a ? a.tax : 0,
      beforeOrderTotal: b ? b.orderTotal : 0,
      afterOrderTotal: a ? a.orderTotal : 0,
      notes: dedupe([...(b?.notes ?? []), ...(a?.notes ?? [])]),
    };
  });

  const costDeltaByCurrency = buildCurrencyDeltas(
    beforeOrders.deliveredEntries,
    afterOrders.deliveredEntries,
  );
  const merchandiseDeltaByCurrency = buildCurrencyDeltas(
    beforeOrders.merchandiseEntries,
    afterOrders.merchandiseEntries,
  );

  const blockingStale = outdatedAssumptions.filter((s) => s.blocking);
  const staleReasons = dedupe(outdatedAssumptions.map((s) => s.message));
  const stale = blockingStale.length > 0;
  for (const conflict of lockConflicts) blockReasons.push(conflict.message);
  const blocked =
    lineDiffs.some((d) => d.blocked) || lockConflicts.length > 0 || blockReasons.length > 0;
  for (const item of blockingStale) blockReasons.push(item.message);
  const hasChanges = JSON.stringify(currentState) !== JSON.stringify(nextState);
  const canApply = !blocked && !stale;

  return {
    demandRevision,
    projectRevision: baselineDemand.revision,
    expectedDemandRevision,
    stale,
    staleReasons,
    outdatedAssumptions,
    blocked,
    canApply,
    hasChanges,
    blockReasons: dedupe(blockReasons),
    lockConflicts,
    baselineDemand,
    proposedDemand,
    baselineBaskets,
    proposedBaskets,
    lineDiffs,
    changedLines,
    affectedPositions,
    untouchedSiblingPositions,
    changedPacks,
    supplierChanges,
    perOrderCharges,
    hardwareDifferences: dedupe(allHwDiffs),
    compatibilityFindings: dedupe(allCompatFindings),
    harnessFindings: dedupe(allHarnessFindings),
    remainingReviews: dedupe(allRemainingReviews),
    baselineTotals: summarizeCurrencyTotals(beforeOrders.deliveredEntries),
    proposedTotals: summarizeCurrencyTotals(afterOrders.deliveredEntries),
    costDeltaByCurrency,
    merchandiseDeltaByCurrency,
    nonAutomatedDisclosure: NON_AUTOMATED_DISCLOSURE,
    nextState,
  };
}

/**
 * Commit a validated, non-blocked shopping plan to project.records.procurement as one
 * pure, reversible step. Preserves design, cabinet, artwork, wiring, budget, workshop,
 * installation observations, service logs, and legacy purchases completely untouched.
 */
export function applyProcurementPlan(
  project: ArtProject,
  proposedState: ProcurementState,
  options?: ProcurementPreviewOptions,
): ApplyProcurementResult {
  const preview = previewProcurementPlan(project, proposedState, options);
  if (!preview.canApply) {
    throw new Error(
      `Cannot apply shopping plan: ${preview.blockReasons.join(' ') || 'unresolved conflicts or stale assumptions remain.'}`,
    );
  }
  const existing = project.records ?? emptyRecords();
  const nextRecords: BuildRecords = {
    parts: existing.parts,
    purchases: existing.purchases,
    service: existing.service,
    procurement: preview.nextState,
  };
  return {
    project: { ...project, records: nextRecords },
    preview,
    applied: true,
    disclosure: NON_AUTOMATED_DISCLOSURE,
  };
}
