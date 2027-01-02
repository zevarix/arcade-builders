// Pure, catalog-free supplier CSV and offline printable HTML export engine (#793).
// Reconciles demand lines, selected baskets, per-supplier shared charges, unresolved
// items, recorded orders, and build revisions while keeping default shared-design
// exports strictly free of private quotes, suppliers, orders, notes, and URLs.
import type { ArtProject } from './art-model.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import {
  categories,
  categoryLabel,
  costFingerprint,
  emptyBudget,
  estimate,
  money,
  redactBudget,
  type Budget,
  type CostLine,
  type Scope,
} from './cost-model.mjs';
import { escapeText, facts, paragraph, section, table } from './plan-document.mjs';
import {
  compareProcurementBaskets,
  type BasketComparisonReport,
  type BasketCompleteness,
  type BasketLineAssignment,
  type BasketStrategy,
  type ProcurementBasket,
  type SupplierOrderBreakdown,
} from './procurement-baskets.mjs';
import {
  deriveProcurementDemand,
  type DemandLineDetail,
  type ProcurementDemandReport,
} from './procurement-demand.mjs';
import {
  emptyProcurementState,
  isSafeProcurementUrl,
  roundCurrency,
  summarizeCurrencyTotals,
  validateProcurementState,
  type CurrencyTotalsSummary,
  type OrderStatus,
  type ProcurementObjective,
  type ProcurementQuote,
  type ProcurementQuoteSource,
  type ProcurementState,
} from './procurement-model.mjs';

export const PROCUREMENT_EXPORT_PRIVACIES = ['shared-design', 'private-order-list'] as const;
export type ProcurementExportPrivacy = (typeof PROCUREMENT_EXPORT_PRIVACIES)[number];

export type ProcurementExportLineStatus =
  'to-buy' | 'unresolved' | 'covered' | 'ordered' | 'received' | 'kit' | 'zero-demand';

export interface ProcurementExportOptions {
  readonly privacy?: ProcurementExportPrivacy | undefined;
  readonly scope?: Scope | undefined;
  readonly asOfDate?: string | null | undefined;
  readonly objective?: ProcurementObjective | undefined;
  readonly basket?: ProcurementBasket | null | undefined;
  readonly basketReport?: BasketComparisonReport | undefined;
  readonly demandReport?: ProcurementDemandReport | undefined;
  readonly uiFilterActive?: boolean | undefined;
  readonly uiFilterDescription?: string | undefined;
  readonly bridgeLegacyPurchases?: boolean | undefined;
  readonly receivedAlreadyCountedInOnHand?: boolean | Readonly<Record<string, boolean>> | undefined;
  readonly budgetAlreadyIncludesContingency?: boolean | undefined;
  readonly budgetAlreadyIncludesTax?: boolean | undefined;
}

export interface ProcurementExportLine {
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
  readonly packQty: number;
  readonly packsToBuy: number | null;
  readonly unitsToBuy: number | null;
  readonly surplusUnits: number | null;
  readonly status: ProcurementExportLineStatus;
  readonly statusLabel: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly quoteId: string | null;
  readonly sku: string;
  readonly optionsSummary: string;
  readonly sourceKind: ProcurementQuoteSource | 'budget-estimate' | 'none';
  readonly quoteDate: string;
  readonly url: string;
  readonly currency: string;
  readonly packPrice: number | null;
  readonly unitPrice: number | null;
  readonly lineSubtotal: number | null;
  readonly unresolvedReasons: readonly string[];
  readonly notes: string;
}

export interface ProcurementExportSupplierGroup extends Omit<SupplierOrderBreakdown, 'lines'> {
  readonly lines: readonly ProcurementExportLine[];
  readonly totalPacks: number;
  readonly totalSurplusUnits: number;
  readonly recordedOrderCount: number;
  readonly recordedCommittedUnits: number;
  readonly recordedReceivedUnits: number;
}

export interface ProcurementExportExcludedLine {
  readonly requirementId: string;
  readonly label: string;
  readonly category: string;
  readonly unit: string;
  readonly grossNeeded: number | null;
  readonly note: string;
}

export interface ProcurementExportOrderSummary {
  readonly id: string;
  readonly requirementId: string;
  readonly label: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly sku: string;
  readonly unit: string;
  readonly packQty: number;
  readonly packsOrdered: number;
  readonly packsReceived: number;
  readonly packPriceAtOrder: number | null;
  readonly currency: string;
  readonly spendAtOrder: number | null;
  readonly status: OrderStatus;
  readonly orderedOn: string;
  readonly receivedOn: string | null;
  readonly orderRef: string;
  readonly notes: string;
}

export interface ProcurementExportTotals {
  readonly activeLineCount: number;
  readonly toBuyLineCount: number;
  readonly coveredLineCount: number;
  readonly unresolvedLineCount: number;
  readonly excludedLineCount: number;
  readonly totalPacksToBuy: number;
  readonly totalSurplusUnits: number;
  readonly currency: string | null;
  readonly currencies: readonly string[];
  readonly hasMixedCurrencies: boolean;
  readonly hasUnknownAmounts: boolean;
  readonly merchandiseByCurrency: Readonly<Record<string, number>>;
  readonly discountByCurrency: Readonly<Record<string, number>>;
  readonly shippingByCurrency: Readonly<Record<string, number>>;
  readonly taxByCurrency: Readonly<Record<string, number>>;
  readonly contingencyPercent: number;
  readonly contingencyByCurrency: Readonly<Record<string, number>>;
  readonly deliveredByCurrency: Readonly<Record<string, number>>;
  readonly singleCurrencyDeliveredTotal: number | null;
  readonly committedOrderTotals: CurrencyTotalsSummary;
  readonly designTotals: CurrencyTotalsSummary;
}

export interface ProcurementExportModel {
  readonly privacy: ProcurementExportPrivacy;
  readonly revision: string;
  readonly scope: Scope;
  readonly asOfDate: string | null;
  readonly objective: ProcurementObjective;
  readonly snapshot: string;
  readonly uiFilterActive: boolean;
  readonly uiFilterNote: string | null;
  readonly isZeroDemand: boolean;
  readonly zeroDemandMessage: string | null;
  readonly strategy: BasketStrategy | 'none';
  readonly basketCompleteness: BasketCompleteness | 'zero-demand' | 'unassigned';
  readonly recommendationReason: string;
  readonly lines: readonly ProcurementExportLine[];
  readonly supplierGroups: readonly ProcurementExportSupplierGroup[];
  readonly unresolvedLines: readonly ProcurementExportLine[];
  readonly excludedLines: readonly ProcurementExportExcludedLine[];
  readonly recordedOrders: readonly ProcurementExportOrderSummary[];
  readonly totals: ProcurementExportTotals;
  readonly reviewHolds: readonly string[];
  readonly notes: readonly string[];
}

export interface ParsedProcurementCsv {
  readonly headers: readonly string[];
  readonly rows: readonly Readonly<Record<string, string>>[];
}

type CellValue = string | number | null | undefined;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const UNSAFE_CSV_CTRL = /(?![\t\n\r])[\p{Cc}\p{Cf}\u2028\u2029]/gu;
const COVERED = new Set<ProcurementExportLineStatus>([
  'covered',
  'ordered',
  'received',
  'kit',
  'zero-demand',
]);

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const qty = (n: number): number => {
  const v = Number(n.toPrecision(12));
  return v === 0 ? 0 : v;
};
const dot = (...parts: (string | false | null | undefined)[]): string =>
  parts.filter((p): p is string => Boolean(p)).join(' · ');
const uniq = (items: readonly string[]): readonly string[] => {
  const out: string[] = [];
  for (const s of items) {
    const t = s.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
};
const catLabel = (raw: string): string => {
  const m = categories.find((c) => c === raw);
  return m ? categoryLabel(m) : raw;
};
const fmtQty = (n: number | null, unit?: string): string =>
  n === null ? 'Unknown' : `${qty(n)}${unit && unit !== 'each' ? ' ' + unit : ''}`;
const fmtMoney = (n: number | null, cur: string): string =>
  n === null ? 'Unknown' : cur ? money(n, cur) : n.toFixed(2);
const numCell = (n: number | null): string => (n === null ? 'Unknown' : String(qty(n)));
const moneyCell = (n: number | null): string => (n === null ? 'Unknown' : n.toFixed(2));
const safeUrl = (u: string | undefined): string => (u && isSafeProcurementUrl(u) ? u : '');
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

function resolvePrivacy(raw: ProcurementExportPrivacy | undefined): ProcurementExportPrivacy {
  if (raw === undefined) return 'shared-design';
  if (raw === 'shared-design' || raw === 'private-order-list') return raw;
  throw new RangeError('Invalid privacy mode: expected "shared-design" or "private-order-list".');
}

function redactProjectForShare(project: ArtProject): ArtProject {
  let budget: Budget | undefined;
  if (project.budget !== undefined) {
    const r = redactBudget(project.budget);
    budget = r.kit
      ? {
          ...r,
          kit: {
            ...r.kit,
            url: '',
            source: '',
            parts: r.kit.parts.map((p) => ({ ...p, url: '', source: '', hint: '' })),
          },
        }
      : r;
  }
  return {
    version: 1,
    design: project.design,
    artwork: project.artwork,
    ...(project.cabinet !== undefined ? { cabinet: project.cabinet } : {}),
    ...(project.wiring !== undefined ? { wiring: project.wiring } : {}),
    ...(budget !== undefined ? { budget } : {}),
  };
}

function classifyStatus(
  line: DemandLineDetail,
  isPrivate: boolean,
  assigned: boolean,
  hasPrice: boolean,
): readonly [ProcurementExportLineStatus, string] {
  if (line.remainingToBuyUnits === null) return ['unresolved', 'Check quantity'];
  if (line.remainingToBuyUnits === 0) {
    if ((line.grossNeeded ?? 0) === 0) return ['zero-demand', 'Zero demand'];
    if (isPrivate && line.committedUnits > 0) return ['ordered', 'On order'];
    if (isPrivate && line.receivedUnits > 0) return ['received', 'Received'];
    if (line.kitSupplied > 0) return ['kit', 'Via kit plan'];
    return ['covered', isPrivate ? 'On hand' : 'Covered'];
  }
  if (!isPrivate) return ['to-buy', 'To source'];
  return assigned ? ['to-buy', 'To buy'] : ['unresolved', hasPrice ? 'Unassigned' : 'Needs quote'];
}

function buildLine(
  line: DemandLineDetail,
  isPrivate: boolean,
  customIds: ReadonlySet<string>,
  assignment: BasketLineAssignment | undefined,
  quote: ProcurementQuote | undefined,
  legacy: CostLine | undefined,
  extraReasons: readonly string[],
  hasStateQuotes: boolean,
): ProcurementExportLine {
  const {
    requirementId,
    label,
    category,
    variantId,
    unit,
    grossNeeded,
    onHand,
    kitSupplied,
    committedUnits,
    receivedUnits,
    remainingToBuyUnits: rem,
    oversupplyUnits,
  } = line;
  const customOrKit = customIds.has(requirementId) || requirementId.startsWith('kit:');
  const position = !isPrivate && customOrKit ? catLabel(category) : line.position;
  const packQty = isPrivate && assignment ? assignment.packQty : line.selectedPackQty;
  const packsToBuy = isPrivate && assignment ? assignment.orderedPacks : line.packsToBuy;
  const unitsToBuy = isPrivate && assignment ? assignment.orderedUnits : line.unitsToBuy;
  const surplusUnits = isPrivate && assignment ? assignment.surplusUnits : line.surplusUnits;

  let supplierId = '';
  let supplierName = '';
  let quoteId: string | null = null;
  let sku = '';
  let optionsSummary = '';
  let sourceKind: ProcurementQuoteSource | 'budget-estimate' | 'none' = 'none';
  let quoteDate = '';
  let url = '';
  let currency = '';
  let packPrice: number | null = null;
  let lineSubtotal: number | null = null;
  let notes = '';

  if (isPrivate) {
    if (assignment) {
      ({
        supplierId,
        supplierName,
        quoteId,
        sku,
        currency,
        effectivePackPrice: packPrice,
        lineSubtotal,
      } = assignment);
      sourceKind = quote?.sourceKind ?? 'private-quote';
      quoteDate = quote?.quoteDate ?? '';
      url = safeUrl(quote?.url);
      optionsSummary = dot(
        sku,
        quote && quote.label !== label ? quote.label : '',
        assignment.minOrderApplied ? `Min ${assignment.orderedPacks} packs` : '',
        assignment.priceBreakApplied ? 'Price break' : '',
        assignment.pinned ? 'Locked' : '',
      );
      notes = uniq([quote?.notes ?? '', ...assignment.availabilityNotes]).join(' · ');
    } else if (quote) {
      ({
        supplierId,
        supplierName,
        id: quoteId,
        sku,
        sourceKind,
        quoteDate,
        currency,
        packPrice,
      } = quote);
      url = safeUrl(quote.url);
      lineSubtotal = line.outstandingSpend;
      optionsSummary = dot(sku, quote.label !== label ? quote.label : '');
      notes = uniq([quote.notes, quote.availabilityNote]).join(' · ');
    } else if (legacy) {
      ({ vendor: supplierName, date: quoteDate, price: packPrice, notes } = legacy);
      sourceKind =
        packPrice !== null || supplierName || legacy.url || quoteDate ? 'budget-estimate' : 'none';
      url = safeUrl(legacy.url);
      currency = line.outstandingCurrency;
      lineSubtotal = line.outstandingSpend;
    }
  }

  const reasons: string[] = isPrivate
    ? [...line.unknownReasons, ...extraReasons]
    : rem === null
      ? [...line.unknownReasons]
      : [];
  if (isPrivate && rem !== null && rem > 0 && !assignment) {
    if (packPrice === null && reasons.length === 0)
      reasons.push('No eligible priced quote selected.');
    else if (hasStateQuotes && sourceKind === 'budget-estimate')
      reasons.push('No eligible supplier quote assigned; showing legacy Budget estimate only.');
    else if (sourceKind === 'none' && reasons.length === 0)
      reasons.push('No supplier quote entered for this requirement.');
  }
  const [status, statusLabel] = classifyStatus(
    line,
    isPrivate,
    Boolean(assignment),
    packPrice !== null,
  );

  return {
    requirementId,
    label,
    category,
    position,
    variantId,
    unit,
    grossNeeded,
    onHand,
    kitSupplied,
    committedUnits: isPrivate ? committedUnits : 0,
    receivedUnits: isPrivate ? receivedUnits : 0,
    remainingToBuyUnits: rem,
    oversupplyUnits,
    packQty,
    packsToBuy,
    unitsToBuy,
    surplusUnits,
    status,
    statusLabel,
    supplierId,
    supplierName,
    quoteId,
    sku,
    optionsSummary,
    sourceKind,
    quoteDate,
    url,
    currency,
    packPrice,
    unitPrice: packPrice !== null ? roundCurrency(packPrice / packQty) : null,
    lineSubtotal,
    unresolvedReasons: uniq(reasons),
    notes,
  };
}

function buildOrders(
  state: ProcurementState,
  labels: ReadonlyMap<string, string>,
): readonly ProcurementExportOrderSummary[] {
  return [...state.orders]
    .sort(
      (a, b) =>
        cmp(a.supplierId, b.supplierId) || cmp(a.requirementId, b.requirementId) || cmp(a.id, b.id),
    )
    .map((o): ProcurementExportOrderSummary => {
      const packs =
        o.status === 'planned'
          ? 0
          : o.status === 'ordered' || o.status === 'partial'
            ? o.packsOrdered
            : o.packsReceived;
      return {
        ...o,
        label: labels.get(o.requirementId) ?? o.requirementId,
        receivedOn: o.receivedOn ?? null,
        spendAtOrder:
          packs === 0
            ? 0
            : o.packPriceAtOrder !== null
              ? roundCurrency(packs * o.packPriceAtOrder)
              : null,
      };
    });
}

function buildTotals(
  isPrivate: boolean,
  lines: readonly ProcurementExportLine[],
  unresolvedLineCount: number,
  excludedLineCount: number,
  groups: readonly ProcurementExportSupplierGroup[],
  basket: ProcurementBasket | null,
  contingencyPct: number,
  budgetIncludesCont: boolean,
  isZeroDemand: boolean,
  demand: ProcurementDemandReport,
): ProcurementExportTotals {
  const activeLineCount = lines.length;
  const toBuyLineCount = lines.filter((l) => l.status === 'to-buy').length;
  const coveredLineCount = lines.filter((l) => COVERED.has(l.status)).length;
  const totalPacksToBuy = lines.reduce((s, l) => s + (l.packsToBuy ?? 0), 0);
  const totalSurplusUnits = qty(lines.reduce((s, l) => s + (l.surplusUnits ?? 0), 0));

  const seen = new Set<string>();
  const merch: Record<string, number> = {};
  const disc: Record<string, number> = {};
  const ship: Record<string, number> = {};
  const tax: Record<string, number> = {};
  const ordSum: Record<string, number> = {};
  const cont: Record<string, number> = {};
  const deliv: Record<string, number> = {};
  const unknownCur = new Set<string>();
  const acc = (rec: Record<string, number>, c: string, v: number | null) => {
    if (v === null) unknownCur.add(c);
    else rec[c] = roundCurrency((rec[c] ?? 0) + v);
  };

  let hasUnknownAmounts = unresolvedLineCount > 0;
  let hasMixedCurrencies = isPrivate && (basket?.hasMixedCurrencies ?? false);

  if (isPrivate) {
    for (const g of groups) {
      if (g.hasMixedCurrencies || g.currency === null) {
        hasMixedCurrencies = hasMixedCurrencies || g.hasMixedCurrencies;
        hasUnknownAmounts = true;
        for (const l of g.lines) if (l.currency) seen.add(l.currency);
        continue;
      }
      const c = g.currency;
      seen.add(c);
      acc(merch, c, g.merchandiseSubtotal);
      acc(disc, c, g.discountApplied);
      acc(ship, c, g.shipping);
      acc(tax, c, g.tax);
      acc(ordSum, c, g.orderTotal);
      if (g.hasUnknownCharges || g.belowMinimumOrder) hasUnknownAmounts = true;
    }
    for (const l of lines) if (l.currency && (l.packsToBuy ?? 0) > 0) seen.add(l.currency);
  }

  const currencies = [...seen].sort(cmp);
  if (currencies.length > 1) hasMixedCurrencies = true;
  if (unknownCur.size > 0) hasUnknownAmounts = true;

  const contingencyPercent = isPrivate && !budgetIncludesCont ? contingencyPct : 0;
  for (const c of currencies) {
    const sum = ordSum[c];
    if (sum === undefined || unknownCur.has(c)) continue;
    const cv = contingencyPercent > 0 ? roundCurrency((sum * contingencyPercent) / 100) : 0;
    cont[c] = cv;
    deliv[c] = roundCurrency(sum + cv);
  }

  const currency = !isPrivate
    ? null
    : !hasMixedCurrencies && currencies.length === 1
      ? (currencies[0] ?? null)
      : isZeroDemand && !demand.committedTotals.hasMixedCurrencies
        ? demand.committedTotals.singleCurrency
        : null;
  const singleCurrencyDeliveredTotal = !isPrivate
    ? null
    : isZeroDemand
      ? 0
      : !hasMixedCurrencies && !hasUnknownAmounts && currency !== null
        ? (deliv[currency] ?? null)
        : null;

  return {
    activeLineCount,
    toBuyLineCount,
    coveredLineCount,
    unresolvedLineCount,
    excludedLineCount,
    totalPacksToBuy,
    totalSurplusUnits,
    currency,
    currencies,
    hasMixedCurrencies,
    hasUnknownAmounts: isZeroDemand ? false : hasUnknownAmounts,
    merchandiseByCurrency: merch,
    discountByCurrency: disc,
    shippingByCurrency: ship,
    taxByCurrency: tax,
    contingencyPercent,
    contingencyByCurrency: cont,
    deliveredByCurrency: deliv,
    singleCurrencyDeliveredTotal,
    committedOrderTotals: isPrivate ? demand.committedTotals : summarizeCurrencyTotals([]),
    designTotals: isPrivate ? demand.designTotals : summarizeCurrencyTotals([]),
  };
}

/**
 * Build a deterministic, reconciled procurement export model from a project and
 * procurement state. Defaults safely to `'shared-design'`, omitting all private quotes,
 * suppliers, orders, notes, prices, and private URLs; `'private-order-list'` must be
 * requested explicitly. Always exports every active requirement regardless of UI filters.
 */
export function buildProcurementExportModel(
  project: ArtProject,
  state?: ProcurementState,
  options?: ProcurementExportOptions,
): ProcurementExportModel {
  const opts = options ?? {};
  const privacy = resolvePrivacy(opts.privacy);
  const isPrivate = privacy === 'private-order-list';
  const uiFilterActive = opts.uiFilterActive === true;
  const uiFilterNote = uiFilterActive
    ? `Complete export: all active requirements included regardless of view filter${
        opts.uiFilterDescription ? ` (${opts.uiFilterDescription.trim()})` : ''
      }.`
    : null;

  const rawState = state ?? project.records?.procurement;
  const validState =
    isPrivate && rawState !== undefined
      ? validateProcurementState(rawState)
      : emptyProcurementState();
  const targetProject = isPrivate ? project : redactProjectForShare(project);
  const demand =
    isPrivate && opts.demandReport !== undefined
      ? opts.demandReport
      : deriveProcurementDemand(targetProject, validState, {
          scope: opts.scope,
          asOfDate: isPrivate ? opts.asOfDate : undefined,
          bridgeLegacyPurchases: isPrivate ? opts.bridgeLegacyPurchases : false,
          receivedAlreadyCountedInOnHand: isPrivate
            ? opts.receivedAlreadyCountedInOnHand
            : undefined,
        });

  const legacyById = new Map<string, CostLine>();
  if (isPrivate) {
    const est = estimate(
      project.budget ?? emptyBudget(),
      costItems(project, demand.scope),
      costRevision(project),
    );
    for (const l of est.lines) if (!l.orphan && !l.sharedWith) legacyById.set(l.id, l);
  }

  const activeDemand = demand.lines.filter((l) => !l.excluded);
  const quoteById = new Map<string, ProcurementQuote>(validState.quotes.map((q) => [q.id, q]));

  let basketReport: BasketComparisonReport | null = isPrivate ? (opts.basketReport ?? null) : null;
  let basket: ProcurementBasket | null = null;
  if (isPrivate) {
    if (opts.basket !== undefined) {
      basket = opts.basket;
    } else {
      if (basketReport === null) {
        const fixedChoices: Record<string, string> = {};
        for (const l of activeDemand) {
          if (
            l.remainingToBuyUnits !== null &&
            l.remainingToBuyUnits > 0 &&
            l.acceptedQuoteId !== null
          ) {
            fixedChoices[l.requirementId] = l.acceptedQuoteId;
          }
        }
        basketReport = compareProcurementBaskets(demand.lines, validState, {
          objective: opts.objective,
          asOfDate: opts.asOfDate,
          ...(Object.keys(fixedChoices).length > 0 ? { fixedChoices } : {}),
          budgetAlreadyIncludesContingency: opts.budgetAlreadyIncludesContingency,
          budgetAlreadyIncludesTax: opts.budgetAlreadyIncludesTax,
        });
      }
      basket =
        basketReport.recommended ??
        basketReport.completeBaskets[0] ??
        basketReport.partialBaskets[0] ??
        null;
    }
  }

  const assignByReq = new Map<string, BasketLineAssignment>(
    (basket?.assignments ?? []).map((a) => [a.requirementId, a]),
  );
  const unresolvedByReq = new Map<string, string[]>();
  for (const u of basketReport?.unresolvedDemand ?? []) {
    const list = unresolvedByReq.get(u.requirementId) ?? [];
    list.push(...u.reasons);
    unresolvedByReq.set(u.requirementId, list);
  }

  const customIds = new Set((targetProject.budget?.custom ?? []).map((c) => c.id));
  const labels = new Map<string, string>(demand.lines.map((l) => [l.requirementId, l.label]));
  const excludedLines: ProcurementExportExcludedLine[] = demand.lines
    .filter((l) => l.excluded)
    .sort((a, b) => cmp(a.requirementId, b.requirementId))
    .map((l) => ({
      requirementId: l.requirementId,
      label: l.label,
      category: l.category,
      unit: l.unit,
      grossNeeded: l.grossNeeded,
      note:
        isPrivate && (l.committedUnits > 0 || l.receivedUnits > 0)
          ? `Excluded (${qty(l.receivedUnits)} received, ${qty(l.committedUnits)} committed).`
          : 'Excluded from active totals.',
    }));

  const lines = activeDemand
    .map((l) => {
      const id = l.requirementId;
      const a = assignByReq.get(id);
      const q = a
        ? quoteById.get(a.quoteId)
        : l.selectedQuoteId
          ? quoteById.get(l.selectedQuoteId)
          : undefined;
      return buildLine(
        l,
        isPrivate,
        customIds,
        a,
        q,
        legacyById.get(id),
        unresolvedByReq.get(id) ?? [],
        validState.quotes.length > 0,
      );
    })
    .sort(
      (a, b) =>
        (isPrivate ? cmp(a.supplierName || '~', b.supplierName || '~') : 0) ||
        cmp(a.requirementId, b.requirementId),
    );

  const lineByReq = new Map<string, ProcurementExportLine>(lines.map((l) => [l.requirementId, l]));
  const recordedOrders = isPrivate ? buildOrders(validState, labels) : [];
  const orderStats = new Map<string, { n: number; c: number; r: number }>();
  for (const o of recordedOrders) {
    const s = orderStats.get(o.supplierId) ?? { n: 0, c: 0, r: 0 };
    s.n += 1;
    if (o.status === 'ordered' || o.status === 'partial') {
      s.c = qty(s.c + (o.packsOrdered - o.packsReceived) * o.packQty);
      s.r = qty(s.r + o.packsReceived * o.packQty);
    } else if (o.status === 'received' || (o.status === 'cancelled' && o.packsReceived > 0)) {
      s.r = qty(s.r + o.packsReceived * o.packQty);
    }
    orderStats.set(o.supplierId, s);
  }

  const supplierGroups: ProcurementExportSupplierGroup[] = isPrivate
    ? (basket?.supplierOrders ?? []).map((so) => {
        const gl = so.lines
          .map((a) => lineByReq.get(a.requirementId))
          .filter((l): l is ProcurementExportLine => l !== undefined);
        const st = orderStats.get(so.supplierId);
        return {
          ...so,
          lines: gl,
          totalPacks: gl.reduce((s, l) => s + (l.packsToBuy ?? 0), 0),
          totalSurplusUnits: qty(gl.reduce((s, l) => s + (l.surplusUnits ?? 0), 0)),
          recordedOrderCount: st?.n ?? 0,
          recordedCommittedUnits: st?.c ?? 0,
          recordedReceivedUnits: st?.r ?? 0,
        };
      })
    : [];

  const unresolvedLines = lines.filter((l) => l.status === 'unresolved');
  const isZeroDemand = lines.every((l) => l.remainingToBuyUnits === 0);
  const zeroDemandMessage = isZeroDemand
    ? lines.length === 0
      ? 'No active requirements in this scope — check Excluded items in Budget.'
      : isPrivate
        ? 'Zero remaining packs to buy — all active requirements are covered by stock, kit credits, or recorded orders.'
        : 'Zero remaining packs to source — all active requirements are covered by stock or kit credits.'
    : null;

  const totals = buildTotals(
    isPrivate,
    lines,
    unresolvedLines.length,
    excludedLines.length,
    supplierGroups,
    basket,
    validState.contingencyPercent ?? 0,
    opts.budgetAlreadyIncludesContingency === true,
    isZeroDemand,
    demand,
  );

  const asOfDate = isPrivate
    ? opts.asOfDate !== undefined
      ? opts.asOfDate
      : (validState.asOfDate ?? null)
    : null;
  const objective =
    opts.objective ?? (isPrivate ? validState.objective : undefined) ?? 'lowest-cost';
  const strategy: BasketStrategy | 'none' =
    isPrivate && !isZeroDemand && basket ? basket.strategy : 'none';
  const basketCompleteness: BasketCompleteness | 'zero-demand' | 'unassigned' = isZeroDemand
    ? 'zero-demand'
    : isPrivate && basket
      ? basket.completeness
      : 'unassigned';
  const recommendationReason =
    zeroDemandMessage ??
    (isPrivate
      ? (basketReport?.recommendationReason ??
        (basket
          ? `${basket.strategy === 'consolidated' ? 'Consolidated' : 'Split'} basket (${basket.completeness}).`
          : 'No eligible supplier basket assigned.'))
      : 'Shared design quantities only; select suppliers locally to price.');

  const notes = uniq([
    isPrivate
      ? 'Offline manual order list — no live price lookup, cart creation, or automated checkout. Confirm SKU, options, terminals, and shipping with each seller. Installed status is separate from received orders.'
      : 'Shared design requirements only — private quotes, suppliers, prices, orders, notes, and private URLs omitted.',
    ...(uiFilterNote ? [uiFilterNote] : []),
    ...(zeroDemandMessage ? [zeroDemandMessage] : []),
    ...(basketReport?.doubleCountGuards ?? []),
    ...(basket?.incompletenessReasons ?? []),
  ]);

  const snapshot = costFingerprint(
    JSON.stringify([
      privacy,
      demand.revision,
      demand.scope,
      asOfDate,
      basket?.basketKey ?? null,
      lines.map((l) => [
        l.requirementId,
        l.remainingToBuyUnits,
        l.packsToBuy,
        l.supplierId,
        l.sku,
        l.lineSubtotal,
        l.committedUnits,
        l.receivedUnits,
      ]),
      supplierGroups.map((g) => [g.supplierId, g.orderTotal, g.shipping, g.discountApplied, g.tax]),
      recordedOrders.map((o) => [o.id, o.status, o.packsOrdered, o.packsReceived]),
    ]),
  );

  return {
    privacy,
    revision: demand.revision,
    scope: demand.scope,
    asOfDate,
    objective,
    snapshot,
    uiFilterActive,
    uiFilterNote,
    isZeroDemand,
    zeroDemandMessage,
    strategy,
    basketCompleteness,
    recommendationReason,
    lines,
    supplierGroups,
    unresolvedLines,
    excludedLines,
    recordedOrders,
    totals,
    reviewHolds: demand.reviewHolds,
    notes,
  };
}

// Strict NFKC-normalized spreadsheet formula neutralization + RFC 4180 quoting.
function isFormulaStart(raw: string): boolean {
  if (!raw) return false;
  if (/^[=+\-@\t\r]/.test(raw)) return true;
  const nfkc = raw.normalize('NFKC');
  return (
    /^[=+\-@\t\r]/.test(nfkc) ||
    /^[=+\-@]/.test(nfkc.replace(/^[\s\p{Cc}\p{Cf}\u2028\u2029]+/u, ''))
  );
}

function csvCell(value: CellValue): string {
  const raw = value === null ? 'Unknown' : value === undefined ? '' : String(value);
  return (
    '"' +
    (isFormulaStart(raw) ? "'" : '') +
    raw.replace(UNSAFE_CSV_CTRL, ' ').replaceAll('"', '""') +
    '"'
  );
}

const SHARED_HEADERS =
  'Record|Build revision|Scope|Privacy|Requirement ID|Item|Category|Variant|Position|Unit|Gross needed|On hand|Kit credit|Remaining to buy|Pack size|Packs to buy|Units to buy|Surplus|Status|Notes'.split(
    '|',
  );
const PRIVATE_EXTRA_HEADERS =
  'Supplier|SKU / options|Source|Committed|Received|Currency|Pack price|Unit price|Line subtotal|Supplier subtotal|Discount|Shipping|Tax|Order total|Contingency|Delivered total|Quote date|URL'.split(
    '|',
  );
const PRIVATE_HEADERS = [...SHARED_HEADERS, ...PRIVATE_EXTRA_HEADERS];

/**
 * Render a ProcurementExportModel to RFC 4180 CSV with UTF-8 BOM and strict
 * NFKC-normalized spreadsheet formula neutralization.
 */
export function renderProcurementCsv(model: ProcurementExportModel): string {
  const isPrivate = model.privacy === 'private-order-list';
  const headers = isPrivate ? PRIVATE_HEADERS : SHARED_HEADERS;
  const col = new Map<string, number>(headers.map((h, i) => [h, i]));
  const rows: CellValue[][] = [];
  const put = (rec: string, patches: readonly (readonly [string, CellValue])[]): void => {
    const arr: CellValue[] = Array<CellValue>(headers.length).fill('');
    arr[0] = rec;
    arr[1] = model.revision;
    arr[2] = model.scope;
    arr[3] = model.privacy;
    for (const [k, v] of patches) {
      const idx = col.get(k);
      if (idx !== undefined) arr[idx] = v;
    }
    rows.push(arr);
  };

  for (const l of model.lines) {
    const zero = l.packsToBuy === 0;
    const priceOrBlank = (v: number | null) =>
      v === null ? (zero ? '' : 'Unknown') : moneyCell(v);
    const shared: CellValue[] = [
      'Item',
      model.revision,
      model.scope,
      model.privacy,
      l.requirementId,
      l.label,
      catLabel(l.category),
      l.variantId ?? '',
      l.position,
      l.unit,
      numCell(l.grossNeeded),
      numCell(l.onHand),
      numCell(l.kitSupplied),
      numCell(l.remainingToBuyUnits),
      numCell(l.packQty),
      numCell(l.packsToBuy),
      numCell(l.unitsToBuy),
      numCell(l.surplusUnits),
      l.statusLabel,
      isPrivate
        ? uniq([...l.unresolvedReasons, l.notes]).join(' · ')
        : l.unresolvedReasons.join(' · '),
    ];
    rows.push(
      isPrivate
        ? [
            ...shared,
            l.supplierName,
            l.optionsSummary || l.sku,
            l.sourceKind,
            numCell(l.committedUnits),
            numCell(l.receivedUnits),
            l.currency,
            priceOrBlank(l.packPrice),
            priceOrBlank(l.unitPrice),
            priceOrBlank(l.lineSubtotal),
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            l.quoteDate,
            safeUrl(l.url),
          ]
        : shared,
    );
  }

  if (isPrivate) {
    for (const g of model.supplierGroups) {
      put('Supplier charges', [
        ['Supplier', g.supplierName],
        ['Item', `${g.supplierName} order charges`],
        ['SKU / options', plural(g.lines.length, 'line')],
        ['Currency', g.currency ?? (g.hasMixedCurrencies ? 'Mixed' : '')],
        ['Supplier subtotal', moneyCell(g.merchandiseSubtotal)],
        ['Discount', moneyCell(g.discountApplied)],
        ['Shipping', moneyCell(g.shipping)],
        ['Tax', moneyCell(g.tax)],
        ['Order total', moneyCell(g.orderTotal)],
        ['Status', g.hasUnknownCharges || g.belowMinimumOrder ? 'Incomplete' : 'Complete'],
        [
          'Notes',
          uniq([
            ...g.notes,
            g.freeShippingApplied ? 'Free shipping met' : '',
            g.amountToFreeShipping !== null && g.currency
              ? `Add ${fmtMoney(g.amountToFreeShipping, g.currency)} for free shipping`
              : '',
          ]).join(' · '),
        ],
      ]);
    }
    for (const o of model.recordedOrders) {
      put('Recorded order', [
        ['Supplier', o.supplierName],
        ['Requirement ID', o.requirementId],
        ['Item', o.label],
        ['SKU / options', o.sku],
        ['Unit', o.unit],
        ['Pack size', numCell(o.packQty)],
        ['Currency', o.currency],
        ['Pack price', moneyCell(o.packPriceAtOrder)],
        ['Quote date', o.orderedOn],
        ['Status', o.status],
        [
          'Notes',
          dot(
            `Order ${o.id}`,
            `Ordered ${o.packsOrdered} pk`,
            `Received ${o.packsReceived} pk`,
            o.orderRef ? `Ref ${o.orderRef}` : '',
            o.receivedOn ? `Rec ${o.receivedOn}` : '',
            `Spend ${fmtMoney(o.spendAtOrder, o.currency)}`,
            o.notes,
          ),
        ],
      ]);
    }
  }

  for (const ex of model.excludedLines) {
    put('Excluded', [
      ['Requirement ID', ex.requirementId],
      ['Item', ex.label],
      ['Category', catLabel(ex.category)],
      ['Unit', ex.unit],
      ['Gross needed', numCell(ex.grossNeeded)],
      ['Status', 'Excluded'],
      ['Notes', ex.note],
    ]);
  }

  const t = model.totals;
  for (const cur of isPrivate && t.currencies.length > 0 ? t.currencies : ['']) {
    const partial = !model.isZeroDemand && (t.unresolvedLineCount > 0 || t.hasUnknownAmounts);
    const contVal = cur ? (t.contingencyByCurrency[cur] ?? null) : null;
    const rawDeliv = model.isZeroDemand ? 0 : cur ? (t.deliveredByCurrency[cur] ?? null) : null;
    const delivCell = partial ? 'Unknown' : moneyCell(rawDeliv);
    put('Summary', [
      [
        'Item',
        model.isZeroDemand
          ? 'Zero remaining demand'
          : isPrivate
            ? `Summary${cur ? ` (${cur})` : ''}`
            : 'Shared summary',
      ],
      ['Packs to buy', String(t.totalPacksToBuy)],
      ['Surplus', numCell(t.totalSurplusUnits)],
      [
        'Status',
        model.isZeroDemand
          ? 'Zero demand'
          : t.hasUnknownAmounts || t.hasMixedCurrencies
            ? 'Incomplete'
            : isPrivate
              ? 'Complete'
              : 'Active',
      ],
      [
        'Notes',
        dot(
          isPrivate ? `Strategy: ${model.strategy}` : '',
          `Active: ${t.activeLineCount}`,
          isPrivate ? `Orders: ${model.recordedOrders.length}` : `Covered: ${t.coveredLineCount}`,
          `Unresolved: ${t.unresolvedLineCount}`,
          partial && isPrivate && rawDeliv !== null && cur
            ? `Assigned partial subtotal (${cur}): ${rawDeliv.toFixed(2)}`
            : '',
          t.hasMixedCurrencies ? 'Currencies separate' : '',
          model.uiFilterNote,
          model.zeroDemandMessage,
        ),
      ],
      ...(isPrivate
        ? ([
            ['Currency', cur || (t.currency ?? '')],
            ['Contingency', model.isZeroDemand ? '0.00' : moneyCell(contVal)],
            ['Delivered total', delivCell],
            ['Quote date', model.asOfDate ?? ''],
          ] as const)
        : []),
    ]);
  }

  return '\ufeff' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function procurementCsv(
  project: ArtProject,
  state?: ProcurementState,
  options?: ProcurementExportOptions,
): string {
  return renderProcurementCsv(buildProcurementExportModel(project, state, options));
}

/** RFC 4180 CSV parser supporting UTF-8 BOM, doubled quotes, and embedded CRLF/LF. */
export function parseProcurementCsv(csv: string): ParsedProcurementCsv {
  const text = csv.startsWith('\ufeff') ? csv.slice(1) : csv;
  if (!text) return { headers: [], rows: [] };
  const grid: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let started = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && !started) {
      quoted = true;
      started = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
      started = false;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      grid.push(row);
      row = [];
      cell = '';
      started = false;
    } else {
      cell += ch;
      started = true;
    }
  }
  if (quoted) throw new Error('Invalid CSV: unterminated quoted field.');
  if (started || row.length > 0) {
    row.push(cell);
    grid.push(row);
  }
  const headers = grid[0] ?? [];
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < grid.length; r++) {
    const vals = grid[r];
    if (!vals) continue;
    if (vals.length !== headers.length) {
      throw new Error(
        `Invalid CSV row ${r + 1}: expected ${headers.length} columns, found ${vals.length}.`,
      );
    }
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const k = headers[c];
      if (k !== undefined && !FORBIDDEN_KEYS.has(k)) obj[k] = vals[c] ?? '';
    }
    rows.push(obj);
  }
  return { headers, rows };
}

const SHEET_CSS =
  '*{box-sizing:border-box}body{max-width:70rem;margin:auto;padding:1rem;font:14px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#172b39;background:#fff;overflow-wrap:anywhere}' +
  'header{border-top:4px solid #006659;padding-top:8px}h1{margin:.3rem 0;font-size:1.6rem}h2{font-size:1.05rem;border-bottom:2px solid #426271;margin:1rem 0 .35rem}' +
  '.b,aside{padding:.45rem .7rem;border-left:4px solid #006659;background:#edf7f5;margin:.5rem 0}.b.p{border-color:#99560b;background:#fff5dc;color:#54350c}.b.z{font-weight:600;color:#0b4a42}aside{border-color:#426271;background:#f2f6f8}' +
  'dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr));gap:.25rem .7rem}dl div{border-top:1px solid #bbcad0;padding:.25rem 0}dt,caption{color:#264f5a;font-weight:650}dd{margin:.1rem 0 0;font-weight:600}' +
  'table{width:100%;border-collapse:collapse;table-layout:fixed;margin:.55rem 0;font-size:.86rem}caption{text-align:left}th,td{text-align:left;vertical-align:top;padding:.3rem;border-bottom:1px solid #bbcad0}thead th{background:#e8f1f3}' +
  '@media print{@page{margin:12mm}body{padding:0;font-size:9.5pt;color:#000}table{font-size:8.5pt}header,h1,h2,caption,thead{break-after:avoid}tr,dl div,aside,.b{break-inside:avoid}}';

const supplySummary = (l: ProcurementExportLine, isPrivate: boolean): string =>
  dot(
    `Gross ${fmtQty(l.grossNeeded, l.unit)}`,
    `Stock ${fmtQty(l.onHand, l.unit)}`,
    l.kitSupplied > 0 ? `Kit ${fmtQty(l.kitSupplied, l.unit)}` : '',
    isPrivate && l.committedUnits > 0 ? `Ord ${fmtQty(l.committedUnits, l.unit)}` : '',
    isPrivate && l.receivedUnits > 0 ? `Rec ${fmtQty(l.receivedUnits, l.unit)}` : '',
    isPrivate && l.oversupplyUnits > 0 ? `Over ${fmtQty(l.oversupplyUnits, l.unit)}` : '',
  );

function supplierTable(g: ProcurementExportSupplierGroup): string {
  const cols = ['Item', 'SKU & source', 'Supply', 'To buy', 'Price & subtotal', 'Link'];
  const body = g.lines
    .map((l) => {
      const cells = [
        dot(
          l.optionsSummary || l.sku || '—',
          l.sourceKind !== 'none' ? l.sourceKind : '',
          l.quoteDate ? `Quoted ${l.quoteDate}` : '',
        ),
        supplySummary(l, true),
        l.packsToBuy === null
          ? 'Unknown'
          : `${l.packsToBuy}×${fmtQty(l.packQty, l.unit)} (rem ${fmtQty(l.remainingToBuyUnits, l.unit)}, +${fmtQty(l.surplusUnits, l.unit)} surplus)`,
        `${fmtMoney(l.packPrice, l.currency)}/pk · ${fmtMoney(l.lineSubtotal, l.currency)}`,
      ]
        .map((c) => `<td>${escapeText(c)}</td>`)
        .join('');
      const link = isSafeProcurementUrl(l.url)
        ? `<td><a href="${escapeText(l.url)}" rel="noopener noreferrer">Seller link</a></td>`
        : '<td>—</td>';
      return `<tr><th scope="row">${escapeText(dot(l.label, l.position))}</th>${cells}${link}</tr>`;
    })
    .join('');
  return `<table><caption>${escapeText(dot(plural(g.lines.length, 'item'), plural(g.totalPacks, 'pack'), `${fmtQty(g.totalSurplusUnits)} surplus`))}</caption><thead><tr>${cols.map((c) => `<th scope="col">${escapeText(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

/**
 * Render a standalone offline printable HTML5 shopping sheet from a
 * ProcurementExportModel. Zero external scripts, fonts, or images; all text is
 * HTML-escaped and only validated http(s) URLs render as links.
 */
export function renderProcurementHtml(model: ProcurementExportModel): string {
  const isPrivate = model.privacy === 'private-order-list';
  const title = isPrivate
    ? 'Private procurement order list'
    : 'Shared design shopping requirements';
  const meta = dot(
    isPrivate ? 'Private order list' : 'Shared design copy',
    `Scope: ${model.scope}`,
    `Revision ${model.revision}`,
    `List ${model.snapshot}`,
    model.asOfDate ? `As of ${model.asOfDate}` : '',
  );
  const t = model.totals;
  const parts: string[] = [];

  if (!isPrivate) {
    parts.push(
      facts([
        ['Active', String(t.activeLineCount)],
        ['To source', String(t.toBuyLineCount)],
        ['Covered', String(t.coveredLineCount)],
        ['Unresolved', String(t.unresolvedLineCount)],
        ['Excluded', String(t.excludedLineCount)],
        ['Packs', String(t.totalPacksToBuy)],
      ]),
      section('Active design requirements') +
        (model.lines.length > 0
          ? table(
              `All active · ${model.lines.length}`,
              ['Item & variant', 'Position', 'Supply', 'Remaining & packs', 'Status'],
              model.lines.map((l) => [
                dot(l.label, l.variantId ? `Variant ${l.variantId}` : ''),
                l.position || catLabel(l.category),
                supplySummary(l, false),
                l.packsToBuy === null
                  ? 'Check quantity'
                  : l.packsToBuy === 0
                    ? '0 packs'
                    : `${plural(l.packsToBuy, 'pack')} of ${fmtQty(l.packQty, l.unit)} (rem ${fmtQty(l.remainingToBuyUnits, l.unit)}, +${fmtQty(l.surplusUnits, l.unit)} surplus)`,
                dot(l.statusLabel, ...l.unresolvedReasons),
              ]),
            )
          : paragraph('No active requirements in this scope.')),
    );
  } else {
    const summary: [string, string][] = [
      ['Active', String(t.activeLineCount)],
      ['Packs to buy', String(t.totalPacksToBuy)],
      ['Surplus', fmtQty(t.totalSurplusUnits)],
      ['Suppliers', String(model.supplierGroups.length)],
      ['Unresolved', String(t.unresolvedLineCount)],
      ['Orders', String(model.recordedOrders.length)],
    ];
    const partial = t.unresolvedLineCount > 0 || t.hasUnknownAmounts;
    const pushDeliv = (c: string): void => {
      const d = t.deliveredByCurrency[c] ?? null;
      if (partial) {
        summary.push(
          [`Assigned subtotal (partial, ${c})`, fmtMoney(d, c)],
          [`Delivered (${c})`, 'Unknown'],
        );
      } else {
        summary.push([`Delivered (${c})`, fmtMoney(d, c)]);
      }
    };
    if (model.isZeroDemand) {
      summary.push(['Remaining spend', t.currency ? fmtMoney(0, t.currency) : '0.00']);
    } else if (t.hasMixedCurrencies) {
      summary.push(['Currencies', `${t.currencies.join(', ')} (not summed)`]);
      for (const c of t.currencies) pushDeliv(c);
    } else {
      for (const c of t.currencies) {
        summary.push(
          [`Merchandise (${c})`, fmtMoney(t.merchandiseByCurrency[c] ?? null, c)],
          [`Shipping (${c})`, fmtMoney(t.shippingByCurrency[c] ?? null, c)],
          [`Tax (${c})`, fmtMoney(t.taxByCurrency[c] ?? null, c)],
          [
            `Contingency ${t.contingencyPercent}% (${c})`,
            fmtMoney(t.contingencyByCurrency[c] ?? null, c),
          ],
        );
        pushDeliv(c);
      }
    }
    for (const c of t.committedOrderTotals.currencies) {
      const amt = t.committedOrderTotals.byCurrency[c];
      if (amt !== undefined) summary.push([`Committed / received (${c})`, fmtMoney(amt, c)]);
    }
    parts.push(facts(summary), paragraph(model.recommendationReason));

    for (const g of model.supplierGroups) {
      const cur = g.currency ?? '';
      const charges: [string, string][] = [
        ['Merchandise', fmtMoney(g.merchandiseSubtotal, cur)],
        ['Discount', fmtMoney(g.discountApplied, cur)],
        [
          'Shipping',
          g.freeShippingApplied ? `${fmtMoney(0, cur)} (free met)` : fmtMoney(g.shipping, cur),
        ],
        ['Tax', fmtMoney(g.tax, cur)],
        ['Supplier total', fmtMoney(g.orderTotal, cur)],
      ];
      if (g.belowMinimumOrder && g.minOrderSubtotal !== null && g.currency) {
        charges.push([
          'Min-order shortfall',
          `${fmtMoney(g.minimumOrderShortfall, g.currency)} below ${fmtMoney(g.minOrderSubtotal, g.currency)}`,
        ]);
      }
      parts.push(
        section(dot(g.supplierName, g.currency)) +
          supplierTable(g) +
          facts(charges) +
          (g.notes.length > 0
            ? `<ul>${g.notes.map((n) => `<li>${escapeText(n)}</li>`).join('')}</ul>`
            : ''),
      );
    }

    const covered = model.lines.filter((l) => COVERED.has(l.status));
    if (covered.length > 0) {
      parts.push(
        section('Covered (0 packs left)') +
          table(
            plural(covered.length, 'covered line'),
            ['Item', 'Gross', 'Supply & orders', 'Status'],
            covered.map((l) => [
              dot(l.label, l.position),
              fmtQty(l.grossNeeded, l.unit),
              supplySummary(l, true),
              l.statusLabel,
            ]),
          ),
      );
    }
  }

  if (model.unresolvedLines.length > 0) {
    parts.push(
      section('Unresolved') +
        table(
          plural(model.unresolvedLines.length, 'unresolved line'),
          ['Item', 'Remaining', isPrivate ? 'Supplier / SKU' : 'Variant', 'Reason'],
          model.unresolvedLines.map((l) => [
            l.label,
            fmtQty(l.remainingToBuyUnits, l.unit),
            (isPrivate
              ? dot(l.supplierName, l.sku, l.sourceKind !== 'none' ? l.sourceKind : '')
              : (l.variantId ?? '')) || '—',
            l.unresolvedReasons.join(' · ') || l.statusLabel,
          ]),
        ),
    );
  }

  if (isPrivate && model.recordedOrders.length > 0) {
    parts.push(
      section('Recorded orders & receipts') +
        table(
          `${plural(model.recordedOrders.length, 'order')} (frozen pack & price)`,
          ['Supplier & item', 'SKU & ref', 'Rec / ord', 'Status', 'Spend', 'Dates & notes'],
          model.recordedOrders.map((o) => [
            dot(o.supplierName, o.label),
            dot(o.sku || '—', o.orderRef ? `Ref ${o.orderRef}` : ''),
            `${o.packsReceived}/${o.packsOrdered} pk (${fmtQty(o.packQty, o.unit)}/pk)`,
            o.status,
            fmtMoney(o.spendAtOrder, o.currency),
            dot(
              o.orderedOn ? `Ord ${o.orderedOn}` : '',
              o.receivedOn ? `Rec ${o.receivedOn}` : '',
              o.notes,
            ) || '—',
          ]),
        ),
    );
  }

  if (model.excludedLines.length > 0) {
    parts.push(
      section('Excluded items') +
        table(
          plural(model.excludedLines.length, 'excluded item'),
          ['Item', 'Design qty', 'Note'],
          model.excludedLines.map((ex) => [ex.label, fmtQty(ex.grossNeeded, ex.unit), ex.note]),
        ),
    );
  }

  const notices = uniq([...model.reviewHolds, ...model.notes]);
  if (notices.length > 0) {
    parts.push(
      section('Checks & notes') +
        `<ul>${notices.map((n) => `<li>${escapeText(n)}</li>`).join('')}</ul>`,
    );
  }

  const banner = isPrivate
    ? '<div class="b p"><strong>Private order list.</strong> Contains local quotes, supplier charges, orders, and notes. Keep local.</div>'
    : '<div class="b"><strong>Shared design requirements.</strong> Private quotes, suppliers, prices, orders, notes, and URLs omitted.</div>';

  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">` +
    `<title>${escapeText(title)} · ${escapeText(model.revision)}</title><style>${SHEET_CSS}</style></head><body><main>` +
    `<header><strong>Arcade Builders · Procurement</strong><h1>${escapeText(title)}</h1>${paragraph(meta)}</header>` +
    banner +
    (model.zeroDemandMessage
      ? `<div class="b z">${escapeText(model.zeroDemandMessage)}</div>`
      : '') +
    '<aside><strong>Offline manual reference only.</strong> No live price fetch, cart creation, or automated checkout. Confirm SKU, options, terminals, and shipping with each seller. Installed status is separate from received orders.</aside>' +
    parts.join('') +
    `<footer>Arcade Builders · ${escapeText(meta)}</footer></main></body></html>`
  );
}

export function procurementSheetHtml(
  project: ArtProject,
  state?: ProcurementState,
  options?: ProcurementExportOptions,
): string {
  return renderProcurementHtml(buildProcurementExportModel(project, state, options));
}
