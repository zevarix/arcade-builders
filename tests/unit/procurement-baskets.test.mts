import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import {
  compareProcurementBaskets,
  type BasketExclusionReason,
  type ProcurementBasket,
} from '../../.build/editor/editor/procurement-baskets.mjs';
import {
  emptyProcurementState,
  roundCurrency,
  validateProcurementQuote,
  validateProcurementState,
  validateSupplierTerms,
  type ProcurementDemandLine,
  type ProcurementQuote,
  type ProcurementState,
  type SupplierTerms,
} from '../../.build/editor/editor/procurement-model.mjs';
import { required } from '../tooling-helpers.mts';

function makeDemandLine(overrides: Partial<ProcurementDemandLine> = {}): ProcurementDemandLine {
  const remaining = overrides.remainingToBuyUnits !== undefined ? overrides.remainingToBuyUnits : 1;
  return {
    requirementId: 'control:lever',
    label: 'Sanwa JLF-TP-8YT Lever',
    category: 'controls',
    position: 'P1',
    variantId: 'sanwa-jlf',
    unit: 'each',
    grossNeeded: remaining ?? 1,
    onHand: 0,
    kitSupplied: 0,
    committedUnits: 0,
    receivedUnits: 0,
    remainingToBuyUnits: remaining,
    oversupplyUnits: 0,
    excluded: false,
    acceptedQuoteId: null,
    locked: false,
    unknownReasons: [],
    designValue: null,
    designCurrency: 'USD',
    ...overrides,
  };
}

function makeQuote(overrides: Partial<ProcurementQuote> = {}): ProcurementQuote {
  return validateProcurementQuote({
    id: 'q-1',
    requirementId: 'control:lever',
    variantId: 'sanwa-jlf',
    sourceKind: 'private-quote',
    supplierId: 'sup-a',
    supplierName: 'Supplier A',
    sku: 'SKU-1',
    label: 'Sanwa JLF-TP-8YT Lever',
    url: 'https://example.com/item',
    unit: 'each',
    packQty: 1,
    currency: 'USD',
    packPrice: 25,
    quoteDate: '2027-01-01',
    validUntil: '2027-02-01',
    availability: 'in-stock',
    availabilityNote: '',
    matchStatus: 'exact-match',
    excluded: false,
    notes: '',
    ...overrides,
  });
}

function makeSupplier(overrides: Partial<SupplierTerms> = {}): SupplierTerms {
  return validateSupplierTerms({
    supplierId: 'sup-a',
    supplierName: 'Supplier A',
    currency: 'USD',
    shipping: 8,
    freeShippingOver: null,
    minOrderSubtotal: null,
    discountAmount: null,
    discountPercent: null,
    taxRatePercent: null,
    taxIncludesShipping: false,
    notes: '',
    ...overrides,
  });
}

function makeState(overrides: Partial<ProcurementState> = {}): ProcurementState {
  return validateProcurementState({
    ...emptyProcurementState(),
    asOfDate: '2027-01-15',
    ...overrides,
  });
}

function assertPennyIdentity(basket: ProcurementBasket): void {
  assert.equal(basket.completeness, 'complete');
  const delivered = required(basket.deliveredTotal);
  const contingency = required(basket.contingency);
  let ordersSum = 0;
  for (const order of basket.supplierOrders) {
    ordersSum = roundCurrency(ordersSum + required(order.orderTotal));
  }
  assert.equal(roundCurrency(ordersSum + contingency), delivered);
}

void test('compiled procurement-baskets runtime imports only procurement-model and stays offline', async () => {
  const compiled = await readFile(
    new URL('../../.build/editor/editor/procurement-baskets.mjs', import.meta.url),
    'utf8',
  );
  const runtimeImports = compiled.split('\n').filter((line) => /^\s*import\s/.test(line));
  assert.equal(runtimeImports.length, 1);
  assert.ok(required(runtimeImports[0]).includes('./procurement-model.mjs'));
  assert.ok(!compiled.includes('../hardware/'));
  assert.ok(!/\bfetch\s*\(/.test(compiled));
  assert.ok(!compiled.includes('XMLHttpRequest'));
});

void test('worked shipping-flip cases: lower merchandise prices lose after shipping', () => {
  // Case A: Split has $3.00 lower merchandise ($68 vs $71), but two shipping charges ($17 vs $8)
  // make Consolidated Supplier A ($79.00) save $6.00 over Split ($85.00) and $5.00 over B ($84.00).
  const lines = [
    makeDemandLine({
      requirementId: 'control:lever',
      label: 'Sanwa JLF Lever',
      remainingToBuyUnits: 2,
    }),
    makeDemandLine({
      requirementId: 'control:button30',
      label: 'Sanwa OBSF-30',
      variantId: 'sanwa-obsf-30',
      remainingToBuyUnits: 8,
    }),
  ];
  const state = makeState({
    suppliers: [
      makeSupplier({ supplierId: 'focus-attack', supplierName: 'Focus Attack', shipping: 8 }),
      makeSupplier({ supplierId: 'budget-arcade', supplierName: 'Budget Arcade', shipping: 9 }),
    ],
    quotes: [
      makeQuote({
        id: 'q-lever-fa',
        requirementId: 'control:lever',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packQty: 1,
        packPrice: 25,
      }),
      makeQuote({
        id: 'q-lever-ba',
        requirementId: 'control:lever',
        supplierId: 'budget-arcade',
        supplierName: 'Budget Arcade',
        packQty: 1,
        packPrice: 23.5,
      }),
      makeQuote({
        id: 'q-btn-fa',
        requirementId: 'control:button30',
        variantId: 'sanwa-obsf-30',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packQty: 4,
        packPrice: 10.5,
      }),
      makeQuote({
        id: 'q-btn-ba',
        requirementId: 'control:button30',
        variantId: 'sanwa-obsf-30',
        supplierId: 'budget-arcade',
        supplierName: 'Budget Arcade',
        packQty: 4,
        packPrice: 14,
      }),
    ],
  });

  const report = compareProcurementBaskets(lines, state);
  assert.equal(report.completeBaskets.length, 3);
  assert.equal(report.partialBaskets.length, 0);
  assert.equal(report.isTie, false);
  assert.equal(report.searchMetadata.exact, true);

  const rec = required(report.recommended);
  assert.equal(rec.strategy, 'consolidated');
  assert.deepEqual(rec.supplierIds, ['focus-attack']);
  assert.equal(rec.merchandiseSubtotal, 71);
  assert.equal(rec.shippingTotal, 8);
  assert.equal(rec.deliveredTotal, 79);
  assertPennyIdentity(rec);

  const split = required(report.bestSplit);
  assert.equal(split.supplierCount, 2);
  assert.equal(split.merchandiseSubtotal, 68);
  assert.equal(split.shippingTotal, 17);
  assert.equal(split.deliveredTotal, 85);
  assertPennyIdentity(split);

  assert.match(report.recommendationReason, /Focus Attack/);
  assert.match(report.recommendationReason, /saves \$6\.00 after shipping/);
  assert.match(report.recommendationReason, /\$3\.00 higher merchandise subtotal/);

  // Case B: Supplier B has lower unit prices on EVERY item ($47 vs $50),
  // yet B's higher shipping ($18 vs $6) flips Consolidated A ($56) to beat Consolidated B ($65).
  const singleFlip = compareProcurementBaskets(
    [
      makeDemandLine({ requirementId: 'item:a', variantId: null, remainingToBuyUnits: 1 }),
      makeDemandLine({ requirementId: 'item:b', variantId: null, remainingToBuyUnits: 1 }),
    ],
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-a', supplierName: 'Supplier A', shipping: 6 }),
        makeSupplier({ supplierId: 'sup-b', supplierName: 'Supplier B', shipping: 18 }),
      ],
      quotes: [
        makeQuote({
          id: 'qa-1',
          requirementId: 'item:a',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Supplier A',
          packPrice: 30,
        }),
        makeQuote({
          id: 'qa-2',
          requirementId: 'item:b',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Supplier A',
          packPrice: 20,
        }),
        makeQuote({
          id: 'qb-1',
          requirementId: 'item:a',
          variantId: null,
          supplierId: 'sup-b',
          supplierName: 'Supplier B',
          packPrice: 28,
        }),
        makeQuote({
          id: 'qb-2',
          requirementId: 'item:b',
          variantId: null,
          supplierId: 'sup-b',
          supplierName: 'Supplier B',
          packPrice: 19,
        }),
      ],
    }),
  );
  const flipRec = required(singleFlip.recommended);
  assert.equal(flipRec.strategy, 'consolidated');
  assert.deepEqual(flipRec.supplierIds, ['sup-a']);
  assert.equal(flipRec.merchandiseSubtotal, 50);
  assert.equal(flipRec.deliveredTotal, 56);
  assert.match(singleFlip.recommendationReason, /saves \$9\.00 after shipping/);
  assert.match(singleFlip.recommendationReason, /\$3\.00 higher merchandise subtotal/);
});

void test('worked split-wins case and objective toggle between lowest-cost and fewest-suppliers', () => {
  // Encoder: A=$75, B=$98. Buttons (16 units, 4-pack => 4 packs): A=$16*4=$64, B=$10*4=$40.
  // Shipping: A=$8.50, B=$7.00.
  // Consolidated A: $139 + $8.50 = $147.50
  // Consolidated B: $138 + $7.00 = $145.00
  // Split (Encoder@A + Buttons@B): $115 + $15.50 = $130.50 (saves $14.50 vs Consolidated B!)
  const lines = [
    makeDemandLine({
      requirementId: 'pcb:encoder',
      label: 'Brook Gen-5 Board',
      variantId: 'brook-gen5',
      remainingToBuyUnits: 1,
    }),
    makeDemandLine({
      requirementId: 'control:button30',
      label: 'Sanwa OBSF-30',
      variantId: 'sanwa-obsf-30',
      remainingToBuyUnits: 16,
    }),
  ];
  const state = makeState({
    suppliers: [
      makeSupplier({ supplierId: 'sup-a', supplierName: 'Arcade Alpha', shipping: 8.5 }),
      makeSupplier({ supplierId: 'sup-b', supplierName: 'Button Barn', shipping: 7 }),
    ],
    quotes: [
      makeQuote({
        id: 'q-enc-a',
        requirementId: 'pcb:encoder',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        supplierName: 'Arcade Alpha',
        packQty: 1,
        packPrice: 75,
      }),
      makeQuote({
        id: 'q-enc-b',
        requirementId: 'pcb:encoder',
        variantId: 'brook-gen5',
        supplierId: 'sup-b',
        supplierName: 'Button Barn',
        packQty: 1,
        packPrice: 98,
      }),
      makeQuote({
        id: 'q-btn-a',
        requirementId: 'control:button30',
        variantId: 'sanwa-obsf-30',
        supplierId: 'sup-a',
        supplierName: 'Arcade Alpha',
        packQty: 4,
        packPrice: 16,
      }),
      makeQuote({
        id: 'q-btn-b',
        requirementId: 'control:button30',
        variantId: 'sanwa-obsf-30',
        supplierId: 'sup-b',
        supplierName: 'Button Barn',
        packQty: 4,
        packPrice: 10,
      }),
    ],
  });

  const lowestCost = compareProcurementBaskets(lines, state, { objective: 'lowest-cost' });
  const splitRec = required(lowestCost.recommended);
  assert.equal(splitRec.strategy, 'split');
  assert.equal(splitRec.supplierCount, 2);
  assert.equal(splitRec.merchandiseSubtotal, 115);
  assert.equal(splitRec.shippingTotal, 15.5);
  assert.equal(splitRec.deliveredTotal, 130.5);
  assertPennyIdentity(splitRec);
  assert.equal(required(lowestCost.bestConsolidated).deliveredTotal, 145);
  assert.match(lowestCost.recommendationReason, /Split order across 2 suppliers saves \$14\.50/);

  // Objective toggle to fewest-suppliers flips recommendation to Consolidated Button Barn ($145.00).
  const fewest = compareProcurementBaskets(lines, state, { objective: 'fewest-suppliers' });
  const fewestRec = required(fewest.recommended);
  assert.equal(fewestRec.strategy, 'consolidated');
  assert.equal(fewestRec.supplierCount, 1);
  assert.deepEqual(fewestRec.supplierIds, ['sup-b']);
  assert.equal(fewestRec.deliveredTotal, 145);
  assert.match(fewest.recommendationReason, /Fewest-suppliers preference/);
  assert.match(fewest.recommendationReason, /\$14\.50 more/);

  // Pinning via options.fixedChoices forces buttons to Supplier A across all candidates.
  const pinnedByOption = compareProcurementBaskets(lines, state, {
    objective: 'lowest-cost',
    fixedChoices: { 'control:button30': 'q-btn-a' },
  });
  assert.ok(pinnedByOption.completeBaskets.length >= 1);
  for (const basket of [...pinnedByOption.completeBaskets, ...pinnedByOption.partialBaskets]) {
    const btn = basket.assignments.find((a) => a.requirementId === 'control:button30');
    assert.equal(btn?.quoteId, 'q-btn-a');
    assert.equal(btn?.pinned, true);
  }
  assert.deepEqual(required(pinnedByOption.recommended).supplierIds, ['sup-a']);
  assert.equal(required(pinnedByOption.recommended).deliveredTotal, 147.5);

  // Pinning via line.locked + acceptedQuoteId produces the same strict enforcement.
  const lockedLines = lines.map((l) =>
    l.requirementId === 'control:button30' ? { ...l, locked: true, acceptedQuoteId: 'q-btn-a' } : l,
  );
  const pinnedByLine = compareProcurementBaskets(lockedLines, state);
  assert.equal(
    required(pinnedByLine.recommended).basketKey,
    required(pinnedByOption.recommended).basketKey,
  );

  // Pinning an ineligible quote is never silently overridden.
  const expiredState = makeState({
    ...state,
    quotes: state.quotes.map((q) => (q.id === 'q-btn-a' ? { ...q, validUntil: '2027-01-01' } : q)),
  });
  const badPin = compareProcurementBaskets(lines, expiredState, {
    fixedChoices: { 'control:button30': 'q-btn-a' },
  });
  assert.equal(badPin.recommended, null);
  assert.equal(badPin.completeBaskets.length, 0);
  assert.ok(
    badPin.unresolvedDemand.some(
      (u) => u.requirementId === 'control:button30' && u.kind === 'fixed-choice-ineligible',
    ),
  );
});

void test('exact tie detection and deterministic input-order invariance', () => {
  // Supplier A: $46 merch + $8 ship = $54.00. Supplier B: $44 merch + $10 ship = $54.00.
  const lines = [
    makeDemandLine({ requirementId: 'item:x', variantId: null, remainingToBuyUnits: 2 }),
  ];
  const suppliers = [
    makeSupplier({ supplierId: 'sup-a', supplierName: 'Alpha', shipping: 8 }),
    makeSupplier({ supplierId: 'sup-b', supplierName: 'Beta', shipping: 10 }),
  ];
  const quotes = [
    makeQuote({
      id: 'qa',
      requirementId: 'item:x',
      variantId: null,
      supplierId: 'sup-a',
      supplierName: 'Alpha',
      packQty: 1,
      packPrice: 23,
    }),
    makeQuote({
      id: 'qb',
      requirementId: 'item:x',
      variantId: null,
      supplierId: 'sup-b',
      supplierName: 'Beta',
      packQty: 1,
      packPrice: 22,
    }),
  ];

  const forward = compareProcurementBaskets(lines, makeState({ suppliers, quotes }));
  const reversed = compareProcurementBaskets(
    [...lines].reverse(),
    makeState({ suppliers: [...suppliers].reverse(), quotes: [...quotes].reverse() }),
  );

  assert.deepEqual(forward, reversed);
  assert.equal(forward.isTie, true);
  assert.equal(forward.tiedAlternatives.length, 1);
  assert.equal(required(forward.recommended).deliveredTotal, 54);
  assert.deepEqual(required(forward.recommended).supplierIds, ['sup-a']);
  assert.deepEqual(required(forward.tiedAlternatives[0]).supplierIds, ['sup-b']);
  assert.match(
    forward.recommendationReason,
    /Exact delivered-cost tie \(\$54\.00 across 1 supplier\)/,
  );

  // When delivered total and supplier count tie, lower surplus wins the tie-break deterministically.
  const surplusTie = compareProcurementBaskets(
    [makeDemandLine({ requirementId: 'item:pack', variantId: null, remainingToBuyUnits: 2 })],
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-a', supplierName: 'Alpha', shipping: 4 }),
        makeSupplier({ supplierId: 'sup-b', supplierName: 'Beta', shipping: 4 }),
      ],
      quotes: [
        makeQuote({
          id: 'qa-4pk',
          requirementId: 'item:pack',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Alpha',
          packQty: 4, // 1 pack = 4 units -> 2 surplus
          packPrice: 50,
        }),
        makeQuote({
          id: 'qb-2pk',
          requirementId: 'item:pack',
          variantId: null,
          supplierId: 'sup-b',
          supplierName: 'Beta',
          packQty: 2, // 1 pack = 2 units -> 0 surplus
          packPrice: 50,
        }),
      ],
    }),
  );
  assert.equal(surplusTie.isTie, true);
  assert.deepEqual(required(surplusTie.recommended).supplierIds, ['sup-b']);
  assert.equal(required(surplusTie.recommended).totalSurplusUnits, 0);
  assert.equal(required(surplusTie.tiedAlternatives[0]).totalSurplusUnits, 2);
});

void test('handles supplier minimums, free-shipping thresholds, price breaks, minOrderPacks, stock caps, discounts, tax, contingency, and double-count guards', () => {
  const lines = [
    makeDemandLine({
      requirementId: 'part:btn',
      label: 'Pushbutton',
      variantId: null,
      remainingToBuyUnits: 5,
    }),
    makeDemandLine({
      requirementId: 'part:wire',
      label: '22 AWG Wire',
      variantId: null,
      unit: 'ft',
      remainingToBuyUnits: 12.5,
    }),
  ];

  // Supplier A:
  //   part:btn: packQty=2 => neededPacks=3, minOrderPacks=4 => orderedPacks=4 (8 units, 3 surplus)
  //             priceBreaks [{minPacks: 4, packPrice: 7.50}] => 4 * 7.50 = $30.00 (priceBreakApplied)
  //   part:wire: packQty=5 => neededPacks=3 (15 ft, 2.5 surplus), packPrice=6.00 => $18.00
  //   merchandise = $48.00
  //   discountPercent=10 ($4.80) + discountAmount=$2.00 => discount=$6.80 => discounted=$41.20
  //   freeShippingOver=45 => $41.20 < $45 => shipping=$8.00 (amountToFreeShipping=$3.80)
  //   taxRatePercent=8.25, taxIncludesShipping=true => taxableBase=$49.20 => tax=round(4.059)=$4.06
  //   orderTotal = 41.20 + 8.00 + 4.06 = $53.26
  //   contingencyPercent=10 => contingency=round(5.326)=$5.33
  //   deliveredTotal = 53.26 + 5.33 = $58.59
  //
  // Supplier B:
  //   minOrderSubtotal=60 => merch $44.00 is $16.00 below minimum => partial only!
  //   Also carries a stock-capped quote on part:wire (maxAvailablePacks=2, needs 3) => excluded!
  const state = makeState({
    contingencyPercent: 10,
    suppliers: [
      makeSupplier({
        supplierId: 'sup-a',
        supplierName: 'Shop A',
        shipping: 8,
        freeShippingOver: 45,
        discountPercent: 10,
        discountAmount: 2,
        taxRatePercent: 8.25,
        taxIncludesShipping: true,
      }),
      makeSupplier({
        supplierId: 'sup-b',
        supplierName: 'Shop B',
        shipping: 5,
        minOrderSubtotal: 60,
      }),
    ],
    quotes: [
      makeQuote({
        id: 'qa-btn',
        requirementId: 'part:btn',
        variantId: null,
        supplierId: 'sup-a',
        supplierName: 'Shop A',
        packQty: 2,
        packPrice: 9,
        minOrderPacks: 4,
        priceBreaks: [{ minPacks: 4, packPrice: 7.5 }],
      }),
      makeQuote({
        id: 'qa-wire',
        requirementId: 'part:wire',
        variantId: null,
        supplierId: 'sup-a',
        supplierName: 'Shop A',
        unit: 'ft',
        packQty: 5,
        packPrice: 6,
      }),
      makeQuote({
        id: 'qb-btn',
        requirementId: 'part:btn',
        variantId: null,
        supplierId: 'sup-b',
        supplierName: 'Shop B',
        packQty: 1,
        packPrice: 5, // 5 * $5 = $25
      }),
      makeQuote({
        id: 'qb-wire-low-stock',
        requirementId: 'part:wire',
        variantId: null,
        supplierId: 'sup-b',
        supplierName: 'Shop B',
        unit: 'ft',
        packQty: 5,
        packPrice: 4,
        maxAvailablePacks: 2, // needs 3 packs -> excluded for insufficient-stock!
      }),
      makeQuote({
        id: 'qb-wire-ok',
        requirementId: 'part:wire',
        variantId: null,
        supplierId: 'sup-b',
        supplierName: 'Shop B',
        unit: 'ft',
        packQty: 5,
        packPrice: 6.33, // 3 * 6.33 = $18.99 => B total $43.99 < $60 min
        maxAvailablePacks: 10,
      }),
    ],
  });

  const report = compareProcurementBaskets(lines, state);

  // Stock cap exclusion recorded with exact message.
  const stockExcl = report.excludedOffers.find((e) => e.quoteId === 'qb-wire-low-stock');
  assert.ok(stockExcl);
  assert.deepEqual(stockExcl.reasons, ['insufficient-stock']);
  assert.match(required(stockExcl.messages[0]), /Needs 3 packs, seller has 2 packs available/);

  // Consolidated A is complete with exact arithmetic.
  const rec = required(report.recommended);
  assert.deepEqual(rec.supplierIds, ['sup-a']);
  assert.equal(rec.merchandiseSubtotal, 48);
  assert.equal(rec.discountTotal, 6.8);
  assert.equal(rec.shippingTotal, 8);
  assert.equal(rec.taxTotal, 4.06);
  assert.equal(rec.contingency, 5.33);
  assert.equal(rec.deliveredTotal, 58.59);
  assertPennyIdentity(rec);

  const btnAssign = required(rec.assignments.find((a) => a.requirementId === 'part:btn'));
  assert.equal(btnAssign.neededPacks, 3);
  assert.equal(btnAssign.orderedPacks, 4);
  assert.equal(btnAssign.orderedUnits, 8);
  assert.equal(btnAssign.surplusUnits, 3);
  assert.equal(btnAssign.minOrderApplied, true);
  assert.equal(btnAssign.priceBreakApplied, true);
  assert.equal(btnAssign.effectivePackPrice, 7.5);
  assert.equal(btnAssign.lineSubtotal, 30);

  const orderA = required(rec.supplierOrders[0]);
  assert.equal(orderA.freeShippingApplied, false);
  assert.equal(orderA.amountToFreeShipping, 3.8);

  // Consolidated B is partial because $43.99 < $60.00 minOrderSubtotal ($16.01 shortfall).
  const partialB = report.partialBaskets.find(
    (b) => b.supplierCount === 1 && b.supplierIds[0] === 'sup-b',
  );
  assert.ok(partialB);
  assert.equal(partialB.belowMinimumOrder, true);
  assert.equal(required(partialB.supplierOrders[0]).minimumOrderShortfall, 16.01);
  assert.ok(
    report.completeBaskets.every((b) => !b.supplierIds.includes('sup-b')),
    'Below-minimum supplier order must never appear in completeBaskets',
  );

  // Double-count guards: skip tax & contingency when Budget already includes them.
  const guarded = compareProcurementBaskets(lines, state, {
    budgetAlreadyIncludesTax: true,
    budgetAlreadyIncludesContingency: true,
  });
  assert.equal(guarded.doubleCountGuards.length, 2);
  const guardedRec = required(guarded.recommended);
  assert.equal(guardedRec.taxTotal, 0);
  assert.equal(guardedRec.contingency, 0);
  assert.equal(guardedRec.deliveredTotal, 49.2); // 41.20 + 8.00
  assertPennyIdentity(guardedRec);

  // Free shipping unlocked when discountedMerchandise >= freeShippingOver, and discount clamps >= 0.
  const freeShipReport = compareProcurementBaskets(
    [makeDemandLine({ requirementId: 'part:a', variantId: null, remainingToBuyUnits: 1 })],
    makeState({
      suppliers: [
        makeSupplier({
          supplierId: 'sup-free',
          supplierName: 'FreeShip',
          shipping: 12,
          freeShippingOver: 50,
          discountAmount: 10,
        }),
        makeSupplier({
          supplierId: 'sup-clamp',
          supplierName: 'MegaCoupon',
          shipping: 5,
          discountAmount: 500, // exceeds $30 merchandise -> clamped to $30, discounted=$0
        }),
      ],
      quotes: [
        makeQuote({
          id: 'q-free',
          requirementId: 'part:a',
          variantId: null,
          supplierId: 'sup-free',
          supplierName: 'FreeShip',
          packPrice: 60, // 60 - 10 = 50 >= 50 => free shipping!
        }),
        makeQuote({
          id: 'q-clamp',
          requirementId: 'part:a',
          variantId: null,
          supplierId: 'sup-clamp',
          supplierName: 'MegaCoupon',
          packPrice: 30, // 30 - 30 = 0 + $5 ship = $5
        }),
      ],
    }),
  );
  const freeBasket = required(
    freeShipReport.completeBaskets.find((b) => b.supplierIds[0] === 'sup-free'),
  );
  assert.equal(freeBasket.shippingTotal, 0);
  assert.equal(required(freeBasket.supplierOrders[0]).freeShippingApplied, true);
  assert.equal(freeBasket.deliveredTotal, 50);

  const clampBasket = required(
    freeShipReport.completeBaskets.find((b) => b.supplierIds[0] === 'sup-clamp'),
  );
  assert.equal(clampBasket.discountTotal, 30);
  assert.equal(required(clampBasket.supplierOrders[0]).discountedMerchandise, 0);
  assert.equal(clampBasket.deliveredTotal, 5);
});

void test('threshold-aware search shifts an item across suppliers to unlock free shipping', () => {
  // Supplier A: shipping=$10, freeShippingOver=$50. Supplier B: shipping=$5.
  // Line 1: A=$30, B=$29. Line 2: A=$20, B=$25. Line 3: B=$10 (only B).
  // Pure greedy split: L1->B($29), L2->A($20), L3->B($10) => A=$20+$10=$30, B=$39+$5=$44 => $74.
  // Shifting L1 to A (+$1 merch): A=$50+$0(free!)=$50, B=$10+$5=$15 => $65 (saves $9!).
  const lines = [
    makeDemandLine({ requirementId: 'l1', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'l2', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'l3', variantId: null, remainingToBuyUnits: 1 }),
  ];
  const state = makeState({
    suppliers: [
      makeSupplier({
        supplierId: 'sup-a',
        supplierName: 'Shop A',
        shipping: 10,
        freeShippingOver: 50,
      }),
      makeSupplier({ supplierId: 'sup-b', supplierName: 'Shop B', shipping: 5 }),
    ],
    quotes: [
      makeQuote({
        id: 'qa1',
        requirementId: 'l1',
        variantId: null,
        supplierId: 'sup-a',
        packPrice: 30,
      }),
      makeQuote({
        id: 'qb1',
        requirementId: 'l1',
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 29,
      }),
      makeQuote({
        id: 'qa2',
        requirementId: 'l2',
        variantId: null,
        supplierId: 'sup-a',
        packPrice: 20,
      }),
      makeQuote({
        id: 'qb2',
        requirementId: 'l2',
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 25,
      }),
      makeQuote({
        id: 'qb3',
        requirementId: 'l3',
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 10,
      }),
    ],
  });

  const report = compareProcurementBaskets(lines, state);
  const rec = required(report.recommended);
  assert.equal(rec.strategy, 'split');
  assert.equal(rec.deliveredTotal, 65);
  assert.equal(rec.shippingTotal, 5);
  assert.equal(
    required(rec.supplierOrders.find((o) => o.supplierId === 'sup-a')).freeShippingApplied,
    true,
  );
  assert.equal(report.searchMetadata.exact, true);
});

void test('rejects invalid demand quantities, duplicates, and invalid search limits fail-closed', () => {
  const validState = makeState();
  assert.throws(
    () => compareProcurementBaskets([makeDemandLine({ remainingToBuyUnits: -1 })], validState),
    RangeError,
  );
  assert.throws(
    () =>
      compareProcurementBaskets([makeDemandLine({ remainingToBuyUnits: Number.NaN })], validState),
    RangeError,
  );
  assert.throws(
    () =>
      compareProcurementBaskets(
        [makeDemandLine({ remainingToBuyUnits: Number.POSITIVE_INFINITY })],
        validState,
      ),
    RangeError,
  );
  assert.throws(
    () => compareProcurementBaskets([makeDemandLine({ onHand: -2 })], validState),
    RangeError,
  );
  assert.throws(
    () =>
      compareProcurementBaskets(
        [makeDemandLine({ requirementId: 'dup' }), makeDemandLine({ requirementId: 'dup' })],
        validState,
      ),
    RangeError,
  );
  assert.throws(
    () => compareProcurementBaskets([makeDemandLine()], validState, { maxSearchStates: 0 }),
    RangeError,
  );
  assert.throws(
    () => compareProcurementBaskets([makeDemandLine()], validState, { maxSearchStates: 2.5 }),
    RangeError,
  );
});

void test('strictly separates complete from partial/unknown baskets and discloses every excluded offer reason', () => {
  const lines = [
    makeDemandLine({
      requirementId: 'pcb:board',
      label: 'Controller PCB',
      variantId: 'brook-gen5',
      remainingToBuyUnits: 1,
    }),
    makeDemandLine({
      requirementId: 'covered:screws',
      label: 'M4 Screws (already on hand)',
      variantId: null,
      remainingToBuyUnits: 0,
      onHand: 20,
    }),
    makeDemandLine({
      requirementId: 'excluded:decal',
      label: 'Optional Side Art',
      variantId: null,
      remainingToBuyUnits: 1,
      excluded: true,
    }),
  ];

  // Supplier A: complete ($70 + $8 ship = $78).
  // Supplier B: cheaper merchandise ($40) but unknown shipping (shipping: null) + taxIncludesShipping!
  // Plus offers excluded for: unknown-price, missing-currency, incompatible-unit, unverified-substitute,
  // incompatible-fit, expired, out-of-stock, retired, excluded.
  const state = makeState({
    suppliers: [
      makeSupplier({ supplierId: 'sup-a', supplierName: 'Complete Co', shipping: 8 }),
      makeSupplier({
        supplierId: 'sup-b',
        supplierName: 'Mystery Ship Co',
        shipping: null,
        taxRatePercent: 8,
        taxIncludesShipping: true,
      }),
    ],
    quotes: [
      makeQuote({
        id: 'q-complete',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        supplierName: 'Complete Co',
        packPrice: 70,
      }),
      makeQuote({
        id: 'q-unknown-ship',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-b',
        supplierName: 'Mystery Ship Co',
        packPrice: 40,
      }),
      makeQuote({
        id: 'q-null-price',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        packPrice: null,
      }),
      makeQuote({
        id: 'q-no-currency',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        currency: '',
        packPrice: 30,
      }),
      makeQuote({
        id: 'q-bad-unit',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        unit: 'ft',
        packPrice: 35,
      }),
      makeQuote({
        id: 'q-unverified-sub',
        requirementId: 'pcb:board',
        variantId: 'brook-mini',
        supplierId: 'sup-a',
        matchStatus: 'unverified-substitute',
        packPrice: 45,
      }),
      makeQuote({
        id: 'q-variant-conflict',
        requirementId: 'pcb:board',
        variantId: 'brook-wrong',
        supplierId: 'sup-a',
        packPrice: 46,
      }),
      makeQuote({
        id: 'q-expired',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        validUntil: '2027-01-10',
        packPrice: 47,
      }),
      makeQuote({
        id: 'q-oos',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        availability: 'out-of-stock',
        packPrice: 48,
      }),
      makeQuote({
        id: 'q-retired',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        availability: 'retired',
        packPrice: 49,
      }),
      makeQuote({
        id: 'q-user-excluded',
        requirementId: 'pcb:board',
        variantId: 'brook-gen5',
        supplierId: 'sup-a',
        excluded: true,
        packPrice: 50,
      }),
    ],
  });

  const report = compareProcurementBaskets(lines, state);
  assert.deepEqual(report.alreadyCoveredLineIds, ['covered:screws']);
  assert.deepEqual(report.excludedLineIds, ['excluded:decal']);
  assert.equal(report.completeBaskets.length, 1);
  assert.equal(report.partialBaskets.length, 1);

  // Unknown-shipping offer ($40) NEVER ranks ahead of complete ($78) and NEVER gets $0 shipping.
  assert.deepEqual(required(report.recommended).supplierIds, ['sup-a']);
  assert.equal(required(report.recommended).deliveredTotal, 78);
  const partialB = required(report.partialBaskets[0]);
  assert.equal(partialB.completeness, 'partial');
  assert.equal(partialB.hasUnknownCharges, true);
  assert.equal(partialB.shippingTotal, null);
  assert.equal(partialB.taxTotal, null);
  assert.equal(partialB.deliveredTotal, null);
  assert.equal(required(partialB.supplierOrders[0]).shippingKnown, false);
  assert.equal(required(partialB.supplierOrders[0]).taxKnown, false);

  // Every excluded offer has its exact reason code and non-empty message.
  const expectedExclusions: readonly (readonly [string, BasketExclusionReason])[] = [
    ['q-null-price', 'unknown-price'],
    ['q-no-currency', 'missing-currency'],
    ['q-bad-unit', 'incompatible-unit'],
    ['q-unverified-sub', 'unverified-substitute'],
    ['q-variant-conflict', 'incompatible-fit'],
    ['q-expired', 'expired'],
    ['q-oos', 'unavailable'],
    ['q-retired', 'retired'],
    ['q-user-excluded', 'excluded'],
  ];
  for (const [quoteId, reason] of expectedExclusions) {
    const rec = report.excludedOffers.find((e) => e.quoteId === quoteId);
    assert.ok(rec, `Missing excluded offer record for ${quoteId}`);
    assert.ok(rec.reasons.includes(reason), `Expected ${reason} for ${quoteId}`);
    assert.ok(rec.messages.length > 0);
  }

  // Missing supplier terms and supplier-terms currency mismatch never fabricate $0 shipping.
  const termsGapReport = compareProcurementBaskets(
    [makeDemandLine({ requirementId: 'item:t', variantId: null, remainingToBuyUnits: 1 })],
    makeState({
      suppliers: [makeSupplier({ supplierId: 'sup-mismatch', currency: 'EUR', shipping: 5 })],
      quotes: [
        makeQuote({
          id: 'q-no-terms',
          requirementId: 'item:t',
          variantId: null,
          supplierId: 'sup-missing',
          supplierName: 'No Terms Shop',
          currency: 'USD',
          packPrice: 20,
        }),
        makeQuote({
          id: 'q-eur-terms',
          requirementId: 'item:t',
          variantId: null,
          supplierId: 'sup-mismatch',
          supplierName: 'Mismatch Shop',
          currency: 'USD',
          packPrice: 18,
        }),
      ],
    }),
  );
  assert.equal(termsGapReport.completeBaskets.length, 0);
  assert.equal(termsGapReport.recommended, null);
  assert.equal(termsGapReport.partialBaskets.length, 2);
  const missingTermsOrder = required(
    termsGapReport.partialBaskets.find((b) => b.supplierIds[0] === 'sup-missing')
      ?.supplierOrders[0],
  );
  assert.equal(missingTermsOrder.termsMissing, true);
  assert.equal(missingTermsOrder.shippingKnown, false);
  assert.equal(missingTermsOrder.shipping, null);
  const mismatchOrder = required(
    termsGapReport.partialBaskets.find((b) => b.supplierIds[0] === 'sup-mismatch')
      ?.supplierOrders[0],
  );
  assert.equal(mismatchOrder.termsCurrencyMismatch, true);
  assert.equal(mismatchOrder.shippingKnown, false);
  assert.equal(mismatchOrder.shipping, null);

  // Mixed currencies (USD + EUR) NEVER auto-convert or rank as complete.
  const mixedReport = compareProcurementBaskets(
    [
      makeDemandLine({ requirementId: 'us:part', variantId: null, remainingToBuyUnits: 1 }),
      makeDemandLine({ requirementId: 'eu:part', variantId: null, remainingToBuyUnits: 1 }),
    ],
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'us-shop', currency: 'USD', shipping: 8 }),
        makeSupplier({ supplierId: 'eu-shop', currency: 'EUR', shipping: 6 }),
      ],
      quotes: [
        makeQuote({
          id: 'q-us',
          requirementId: 'us:part',
          variantId: null,
          supplierId: 'us-shop',
          currency: 'USD',
          packPrice: 30,
        }),
        makeQuote({
          id: 'q-eu',
          requirementId: 'eu:part',
          variantId: null,
          supplierId: 'eu-shop',
          currency: 'EUR',
          packPrice: 25,
        }),
      ],
    }),
  );
  assert.equal(mixedReport.completeBaskets.length, 0);
  assert.equal(mixedReport.recommended, null);
  const mixedBasket = required(mixedReport.partialBaskets.find((b) => b.supplierCount === 2));
  assert.equal(mixedBasket.hasMixedCurrencies, true);
  assert.equal(mixedBasket.deliveredTotal, null);
  assert.deepEqual(mixedBasket.knownTotalsByCurrency, { EUR: 31, USD: 38 });

  // Unknown demand quantity blocks completeness even if quotes exist for other lines.
  const unknownDemandReport = compareProcurementBaskets(
    [
      makeDemandLine({ requirementId: 'known:item', variantId: null, remainingToBuyUnits: 1 }),
      makeDemandLine({
        requirementId: 'unknown:item',
        variantId: null,
        remainingToBuyUnits: null,
        unknownReasons: ['Custom panel thickness not entered.'],
      }),
    ],
    makeState({
      suppliers: [makeSupplier({ supplierId: 'sup-a', shipping: 5 })],
      quotes: [
        makeQuote({
          id: 'q-known',
          requirementId: 'known:item',
          variantId: null,
          supplierId: 'sup-a',
          packPrice: 20,
        }),
      ],
    }),
  );
  assert.equal(unknownDemandReport.completeBaskets.length, 0);
  assert.equal(unknownDemandReport.recommended, null);
  assert.equal(unknownDemandReport.unresolvedDemand.length, 1);
  assert.equal(required(unknownDemandReport.unresolvedDemand[0]).kind, 'unknown-quantity');
  assert.equal(unknownDemandReport.partialBaskets.length, 1);
  assert.equal(required(unknownDemandReport.partialBaskets[0]).completeness, 'partial');

  // Unassignable line (no eligible quote) keeps partial basket separate and reports unassignedLineIds.
  const missingQuoteReport = compareProcurementBaskets(
    [
      makeDemandLine({ requirementId: 'has:quote', variantId: null, remainingToBuyUnits: 1 }),
      makeDemandLine({ requirementId: 'no:quote', variantId: null, remainingToBuyUnits: 1 }),
    ],
    makeState({
      suppliers: [makeSupplier({ supplierId: 'sup-a', shipping: 5 })],
      quotes: [
        makeQuote({
          id: 'q-ok',
          requirementId: 'has:quote',
          variantId: null,
          supplierId: 'sup-a',
          packPrice: 20,
        }),
      ],
    }),
  );
  assert.equal(missingQuoteReport.completeBaskets.length, 0);
  assert.equal(missingQuoteReport.recommended, null);
  assert.equal(required(missingQuoteReport.unresolvedDemand[0]).kind, 'no-eligible-quote');
  assert.deepEqual(required(missingQuoteReport.partialBaskets[0]).unassignedLineIds, ['no:quote']);

  // Already-covered build (0 remaining demand) reports clean nothing-to-buy status.
  const coveredReport = compareProcurementBaskets(
    [
      makeDemandLine({
        requirementId: 'done:1',
        variantId: null,
        remainingToBuyUnits: 0,
        onHand: 4,
      }),
    ],
    makeState(),
  );
  assert.equal(coveredReport.activeLineCount, 0);
  assert.deepEqual(coveredReport.alreadyCoveredLineIds, ['done:1']);
  assert.equal(coveredReport.recommended, null);
  assert.match(coveredReport.recommendationReason, /already covered/i);

  // Confirmed zero price + confirmed zero shipping is cleanly distinguished from unknown null.
  const confirmedZero = compareProcurementBaskets(
    [makeDemandLine({ requirementId: 'promo:sample', variantId: null, remainingToBuyUnits: 1 })],
    makeState({
      suppliers: [makeSupplier({ supplierId: 'sup-a', shipping: 0 })],
      quotes: [
        makeQuote({
          id: 'q-zero',
          requirementId: 'promo:sample',
          variantId: null,
          supplierId: 'sup-a',
          packPrice: 0,
        }),
      ],
    }),
  );
  assert.equal(required(confirmedZero.recommended).deliveredTotal, 0);
  assert.equal(required(confirmedZero.recommended).completeness, 'complete');
});

void test('charges shipping once across multiple lines at one supplier and honors cross-supplier pins', () => {
  const lines = [
    makeDemandLine({ requirementId: 'item:1', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'item:2', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'item:3', variantId: null, remainingToBuyUnits: 1 }),
  ];
  const state = makeState({
    contingencyPercent: 7.5,
    suppliers: [
      makeSupplier({
        supplierId: 'sup-a',
        supplierName: 'Alpha',
        shipping: 8,
        taxRatePercent: 6.25,
      }),
      makeSupplier({ supplierId: 'sup-b', supplierName: 'Beta', shipping: 6, taxRatePercent: 8.5 }),
    ],
    quotes: [
      makeQuote({
        id: 'qa1',
        requirementId: 'item:1',
        variantId: null,
        supplierId: 'sup-a',
        packPrice: 10.33,
      }),
      makeQuote({
        id: 'qa2',
        requirementId: 'item:2',
        variantId: null,
        supplierId: 'sup-a',
        packPrice: 12.67,
      }),
      makeQuote({
        id: 'qa3',
        requirementId: 'item:3',
        variantId: null,
        supplierId: 'sup-a',
        packPrice: 14.33,
      }),
      makeQuote({
        id: 'qb1',
        requirementId: 'item:1',
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 11,
      }),
      makeQuote({
        id: 'qb2',
        requirementId: 'item:2',
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 12,
      }),
      makeQuote({
        id: 'qb3',
        requirementId: 'item:3',
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 15,
      }),
    ],
  });

  // Unpinned: shipping is charged ONCE per supplier across 3 items ($6 at Beta, $8 at Alpha, NOT 3x).
  // Beta: $38.00 merch + $6.00 ship + $3.23 tax = $47.23; +7.5% contingency ($3.54) = $50.77.
  // Alpha: $37.33 merch + $8.00 ship + $2.33 tax = $47.66; +7.5% contingency ($3.57) = $51.23.
  const unpinned = compareProcurementBaskets(lines, state);
  const consB = required(unpinned.bestConsolidated);
  assert.deepEqual(consB.supplierIds, ['sup-b']);
  assert.equal(consB.merchandiseSubtotal, 38);
  assert.equal(consB.shippingTotal, 6);
  assert.equal(consB.taxTotal, 3.23);
  assert.equal(consB.contingency, 3.54);
  assert.equal(consB.deliveredTotal, 50.77);
  assertPennyIdentity(consB);

  const consA = required(
    unpinned.completeBaskets.find((b) => b.supplierCount === 1 && b.supplierIds[0] === 'sup-a'),
  );
  assert.equal(consA.merchandiseSubtotal, 37.33);
  assert.equal(consA.shippingTotal, 8);
  assert.equal(consA.taxTotal, 2.33);
  assert.equal(consA.contingency, 3.57);
  assert.equal(consA.deliveredTotal, 51.23);
  assertPennyIdentity(consA);

  // Pinning item:1 to Alpha and item:2 to Beta forces a 2-supplier split across every candidate.
  const crossPinned = compareProcurementBaskets(lines, state, {
    fixedChoices: { 'item:1': 'qa1', 'item:2': 'qb2' },
  });
  assert.equal(crossPinned.bestConsolidated, null);
  const splitRec = required(crossPinned.recommended);
  assert.equal(splitRec.strategy, 'split');
  assert.equal(splitRec.supplierCount, 2);
  assert.equal(splitRec.shippingTotal, 14);
  assertPennyIdentity(splitRec);
  assert.equal(splitRec.assignments.find((a) => a.requirementId === 'item:1')?.quoteId, 'qa1');
  assert.equal(splitRec.assignments.find((a) => a.requirementId === 'item:2')?.quoteId, 'qb2');
});

void test('representative combined two-stick build and four-player project stay fast, deterministic, and disclose bounded search honestly', () => {
  // 1. Combined two-stick build (Twin Dock: 7 active lines, 3 suppliers).
  const twoStickLines: ProcurementDemandLine[] = [
    makeDemandLine({
      requirementId: 'pcb:brook',
      label: 'Brook Gen-5 PCB',
      variantId: 'gen5',
      remainingToBuyUnits: 2,
    }),
    makeDemandLine({
      requirementId: 'ctrl:lever',
      label: 'Sanwa JLF Lever',
      variantId: 'jlf',
      remainingToBuyUnits: 2,
    }),
    makeDemandLine({
      requirementId: 'ctrl:btn30',
      label: 'Sanwa OBSF-30',
      variantId: 'obsf30',
      remainingToBuyUnits: 16,
    }),
    makeDemandLine({
      requirementId: 'ctrl:btn24',
      label: 'Sanwa OBSF-24',
      variantId: 'obsf24',
      remainingToBuyUnits: 6,
    }),
    makeDemandLine({
      requirementId: 'wire:harness',
      label: '20-Pin Harness',
      variantId: 'h20',
      remainingToBuyUnits: 2,
    }),
    makeDemandLine({
      requirementId: 'conn:usb',
      label: 'Neutrik USB-C',
      variantId: 'usbc',
      remainingToBuyUnits: 2,
    }),
    makeDemandLine({
      requirementId: 'hw:standoffs',
      label: 'PCB Standoffs',
      variantId: 'm3',
      remainingToBuyUnits: 8,
    }),
  ];
  const twoStickState = makeState({
    contingencyPercent: 5,
    suppliers: [
      makeSupplier({
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        shipping: 9.5,
        freeShippingOver: 200,
        taxRatePercent: 7,
      }),
      makeSupplier({
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        shipping: 11,
        freeShippingOver: 175,
        taxRatePercent: 7,
      }),
      makeSupplier({
        supplierId: 'parts-depot',
        supplierName: 'Parts Depot',
        shipping: 6.5,
        taxRatePercent: 7,
      }),
    ],
    quotes: [
      // Focus Attack carries all 7 lines
      makeQuote({
        id: 'fa-pcb',
        requirementId: 'pcb:brook',
        variantId: 'gen5',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packPrice: 74.95,
      }),
      makeQuote({
        id: 'fa-lev',
        requirementId: 'ctrl:lever',
        variantId: 'jlf',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packPrice: 24.95,
      }),
      makeQuote({
        id: 'fa-b30',
        requirementId: 'ctrl:btn30',
        variantId: 'obsf30',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packQty: 4,
        packPrice: 11.4,
        priceBreaks: [{ minPacks: 4, packPrice: 10.6 }],
      }),
      makeQuote({
        id: 'fa-b24',
        requirementId: 'ctrl:btn24',
        variantId: 'obsf24',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packQty: 2,
        packPrice: 5.5,
      }),
      makeQuote({
        id: 'fa-har',
        requirementId: 'wire:harness',
        variantId: 'h20',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packPrice: 12.95,
      }),
      makeQuote({
        id: 'fa-usb',
        requirementId: 'conn:usb',
        variantId: 'usbc',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packPrice: 9.95,
      }),
      makeQuote({
        id: 'fa-std',
        requirementId: 'hw:standoffs',
        variantId: 'm3',
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        packQty: 4,
        packPrice: 2.5,
      }),
      // Arcade Shock carries all 7 lines
      makeQuote({
        id: 'as-pcb',
        requirementId: 'pcb:brook',
        variantId: 'gen5',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packPrice: 72.5,
      }),
      makeQuote({
        id: 'as-lev',
        requirementId: 'ctrl:lever',
        variantId: 'jlf',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packPrice: 25.5,
      }),
      makeQuote({
        id: 'as-b30',
        requirementId: 'ctrl:btn30',
        variantId: 'obsf30',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packQty: 8,
        packPrice: 21.5,
      }),
      makeQuote({
        id: 'as-b24',
        requirementId: 'ctrl:btn24',
        variantId: 'obsf24',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packQty: 6,
        packPrice: 15.6,
      }),
      makeQuote({
        id: 'as-har',
        requirementId: 'wire:harness',
        variantId: 'h20',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packPrice: 11.95,
      }),
      makeQuote({
        id: 'as-usb',
        requirementId: 'conn:usb',
        variantId: 'usbc',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packPrice: 10.5,
      }),
      makeQuote({
        id: 'as-std',
        requirementId: 'hw:standoffs',
        variantId: 'm3',
        supplierId: 'arcade-shock',
        supplierName: 'Arcade Shock',
        packQty: 8,
        packPrice: 4.5,
      }),
      // Parts Depot specializes in connectors & fasteners
      makeQuote({
        id: 'pd-usb',
        requirementId: 'conn:usb',
        variantId: 'usbc',
        supplierId: 'parts-depot',
        supplierName: 'Parts Depot',
        packPrice: 6.5,
      }),
      makeQuote({
        id: 'pd-std',
        requirementId: 'hw:standoffs',
        variantId: 'm3',
        supplierId: 'parts-depot',
        supplierName: 'Parts Depot',
        packQty: 10,
        packPrice: 2.2,
      }),
    ],
  });

  const t0 = performance.now();
  const twoStickA = compareProcurementBaskets(twoStickLines, twoStickState);
  const twoStickMs = performance.now() - t0;
  const twoStickB = compareProcurementBaskets(
    [...twoStickLines].reverse(),
    makeState({
      ...twoStickState,
      quotes: [...twoStickState.quotes].reverse(),
      suppliers: [...twoStickState.suppliers].reverse(),
    }),
  );
  assert.ok(twoStickMs < 100, `Two-stick comparison took ${twoStickMs.toFixed(1)}ms`);
  assert.deepEqual(twoStickA, twoStickB);
  assert.ok(twoStickA.completeBaskets.length >= 2);
  assertPennyIdentity(required(twoStickA.recommended));
  assert.equal(twoStickA.searchMetadata.truncated, false);
  // 2^7 = 128 > 64 combinations with freeShippingOver triggers honest heuristic disclosure.
  assert.equal(twoStickA.searchMetadata.exact, false);
  assert.match(twoStickA.searchMetadata.disclosure, /Bounded heuristic search/);
  assert.match(twoStickA.searchMetadata.disclosure, /not guaranteed to be a global optimum/);

  // 2. Four-player project (10 active lines, 6 suppliers) + bounded search disclosure check.
  const fourPlayerLines: ProcurementDemandLine[] = [
    makeDemandLine({
      requirementId: 'p4:lever',
      label: '4x Arcade Levers',
      variantId: null,
      remainingToBuyUnits: 4,
    }),
    makeDemandLine({
      requirementId: 'p4:btn30',
      label: '28x 30mm Buttons',
      variantId: null,
      remainingToBuyUnits: 28,
    }),
    makeDemandLine({
      requirementId: 'p4:btn24',
      label: '10x Admin Buttons',
      variantId: null,
      remainingToBuyUnits: 10,
    }),
    makeDemandLine({
      requirementId: 'p4:encoder',
      label: '2x Dual-Player PCBs',
      variantId: null,
      remainingToBuyUnits: 2,
    }),
    makeDemandLine({
      requirementId: 'p4:harness',
      label: '4x Harness Kits',
      variantId: null,
      remainingToBuyUnits: 4,
    }),
    makeDemandLine({
      requirementId: 'p4:tmold',
      label: 'T-Molding',
      variantId: null,
      unit: 'ft',
      remainingToBuyUnits: 34,
    }),
    makeDemandLine({
      requirementId: 'p4:plywood',
      label: '3/4 Baltic Birch',
      variantId: null,
      unit: 'sheet',
      remainingToBuyUnits: 3,
    }),
    makeDemandLine({
      requirementId: 'p4:bolts',
      label: 'Carriage Bolts',
      variantId: null,
      remainingToBuyUnits: 24,
    }),
    makeDemandLine({
      requirementId: 'p4:coindoor',
      label: 'Coin Door',
      variantId: null,
      remainingToBuyUnits: 1,
    }),
    makeDemandLine({
      requirementId: 'p4:power',
      label: 'IEC Power Inlet',
      variantId: null,
      remainingToBuyUnits: 1,
    }),
  ];
  const p4Suppliers: SupplierTerms[] = [
    makeSupplier({ supplierId: 's1-controls', supplierName: 'Controls Prime', shipping: 12 }),
    makeSupplier({ supplierId: 's2-buttons', supplierName: 'Button World', shipping: 9 }),
    makeSupplier({ supplierId: 's3-cabinet', supplierName: 'Cabinet Supply', shipping: 24 }),
    makeSupplier({ supplierId: 's4-wood', supplierName: 'Lumber Co', shipping: 35 }),
    makeSupplier({ supplierId: 's5-mega', supplierName: 'Mega Arcade', shipping: 28 }),
    makeSupplier({ supplierId: 's6-fasteners', supplierName: 'Fastener Direct', shipping: 7 }),
  ];
  const p4Quotes: ProcurementQuote[] = [
    // Mega Arcade carries all 10 lines (consolidated baseline)
    makeQuote({
      id: 'm-lev',
      requirementId: 'p4:lever',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packPrice: 28,
    }),
    makeQuote({
      id: 'm-b30',
      requirementId: 'p4:btn30',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packQty: 4,
      packPrice: 14,
    }),
    makeQuote({
      id: 'm-b24',
      requirementId: 'p4:btn24',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packQty: 2,
      packPrice: 7,
    }),
    makeQuote({
      id: 'm-enc',
      requirementId: 'p4:encoder',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packPrice: 68,
    }),
    makeQuote({
      id: 'm-har',
      requirementId: 'p4:harness',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packPrice: 14,
    }),
    makeQuote({
      id: 'm-tm',
      requirementId: 'p4:tmold',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      unit: 'ft',
      packQty: 20,
      packPrice: 18,
    }),
    makeQuote({
      id: 'm-ply',
      requirementId: 'p4:plywood',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      unit: 'sheet',
      packPrice: 95,
    }),
    makeQuote({
      id: 'm-blt',
      requirementId: 'p4:bolts',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packQty: 12,
      packPrice: 8,
    }),
    makeQuote({
      id: 'm-cd',
      requirementId: 'p4:coindoor',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packPrice: 79,
    }),
    makeQuote({
      id: 'm-pwr',
      requirementId: 'p4:power',
      variantId: null,
      supplierId: 's5-mega',
      supplierName: 'Mega Arcade',
      packPrice: 16,
    }),
    // Specialist suppliers beat Mega Arcade on targeted lines
    makeQuote({
      id: 's1-lev',
      requirementId: 'p4:lever',
      variantId: null,
      supplierId: 's1-controls',
      supplierName: 'Controls Prime',
      packPrice: 22,
    }),
    makeQuote({
      id: 's1-enc',
      requirementId: 'p4:encoder',
      variantId: null,
      supplierId: 's1-controls',
      supplierName: 'Controls Prime',
      packPrice: 58,
    }),
    makeQuote({
      id: 's1-har',
      requirementId: 'p4:harness',
      variantId: null,
      supplierId: 's1-controls',
      supplierName: 'Controls Prime',
      packPrice: 10,
    }),
    makeQuote({
      id: 's2-b30',
      requirementId: 'p4:btn30',
      variantId: null,
      supplierId: 's2-buttons',
      supplierName: 'Button World',
      packQty: 10,
      packPrice: 24,
    }),
    makeQuote({
      id: 's2-b24',
      requirementId: 'p4:btn24',
      variantId: null,
      supplierId: 's2-buttons',
      supplierName: 'Button World',
      packQty: 10,
      packPrice: 20,
    }),
    makeQuote({
      id: 's3-tm',
      requirementId: 'p4:tmold',
      variantId: null,
      supplierId: 's3-cabinet',
      supplierName: 'Cabinet Supply',
      unit: 'ft',
      packQty: 20,
      packPrice: 12,
    }),
    makeQuote({
      id: 's3-cd',
      requirementId: 'p4:coindoor',
      variantId: null,
      supplierId: 's3-cabinet',
      supplierName: 'Cabinet Supply',
      packPrice: 64,
    }),
    makeQuote({
      id: 's3-pwr',
      requirementId: 'p4:power',
      variantId: null,
      supplierId: 's3-cabinet',
      supplierName: 'Cabinet Supply',
      packPrice: 11,
    }),
    makeQuote({
      id: 's4-ply',
      requirementId: 'p4:plywood',
      variantId: null,
      supplierId: 's4-wood',
      supplierName: 'Lumber Co',
      unit: 'sheet',
      packPrice: 72,
    }),
    makeQuote({
      id: 's6-blt',
      requirementId: 'p4:bolts',
      variantId: null,
      supplierId: 's6-fasteners',
      supplierName: 'Fastener Direct',
      packQty: 25,
      packPrice: 6.5,
    }),
    makeQuote({
      id: 's6-pwr',
      requirementId: 'p4:power',
      variantId: null,
      supplierId: 's6-fasteners',
      supplierName: 'Fastener Direct',
      packPrice: 10.5,
    }),
  ];
  const fourPlayerState = makeState({ suppliers: p4Suppliers, quotes: p4Quotes });

  const t1 = performance.now();
  const p4Full = compareProcurementBaskets(fourPlayerLines, fourPlayerState);
  const p4Ms = performance.now() - t1;
  assert.ok(p4Ms < 100, `Four-player comparison took ${p4Ms.toFixed(1)}ms`);
  assert.equal(p4Full.searchMetadata.exact, true);
  assert.equal(p4Full.searchMetadata.truncated, false);
  const p4Rec = required(p4Full.recommended);
  const p4Cons = required(p4Full.bestConsolidated);
  assert.equal(p4Rec.strategy, 'split');
  assert.ok(required(p4Rec.deliveredTotal) < required(p4Cons.deliveredTotal));
  assertPennyIdentity(p4Rec);
  assertPennyIdentity(p4Cons);

  // Shuffled inputs produce identical four-player report.
  const p4Shuffled = compareProcurementBaskets(
    [...fourPlayerLines].reverse(),
    makeState({ suppliers: [...p4Suppliers].reverse(), quotes: [...p4Quotes].reverse() }),
  );
  assert.deepEqual(p4Full, p4Shuffled);

  // Bounded search cap triggers honest non-optimal disclosure when maxSearchStates is hit.
  const p4Bounded = compareProcurementBaskets(fourPlayerLines, fourPlayerState, {
    maxSearchStates: 8,
  });
  assert.equal(p4Bounded.searchMetadata.truncated, true);
  assert.equal(p4Bounded.searchMetadata.exact, false);
  assert.equal(p4Bounded.searchMetadata.statesEvaluated, 8);
  assert.equal(p4Bounded.searchMetadata.stateLimit, 8);
  assert.match(p4Bounded.searchMetadata.disclosure, /Bounded search stopped/);
  assert.match(p4Bounded.searchMetadata.disclosure, /not guaranteed to be a global optimum/);
});

void test('never ranks or subtracts cross-currency complete baskets or fabricates cross-currency savings', () => {
  // Repro 1A: USD 100 consolidated vs GBP 80 consolidated -> no global winner, clear disclosure.
  const singleLine = [
    makeDemandLine({ requirementId: 'r1', variantId: null, remainingToBuyUnits: 1 }),
  ];
  const usGbSuppliers = [
    makeSupplier({ supplierId: 'sup-us', supplierName: 'US Shop', currency: 'USD', shipping: 10 }),
    makeSupplier({ supplierId: 'sup-gb', supplierName: 'UK Shop', currency: 'GBP', shipping: 5 }),
  ];
  const usGbQuotes = [
    makeQuote({
      id: 'q-us',
      requirementId: 'r1',
      variantId: null,
      supplierId: 'sup-us',
      supplierName: 'US Shop',
      currency: 'USD',
      packPrice: 90,
    }),
    makeQuote({
      id: 'q-gb',
      requirementId: 'r1',
      variantId: null,
      supplierId: 'sup-gb',
      supplierName: 'UK Shop',
      currency: 'GBP',
      packPrice: 75,
    }),
  ];

  for (const objective of ['lowest-cost', 'fewest-suppliers'] as const) {
    const forward = compareProcurementBaskets(
      singleLine,
      makeState({ suppliers: usGbSuppliers, quotes: usGbQuotes }),
      { objective },
    );
    const reversed = compareProcurementBaskets(
      singleLine,
      makeState({
        suppliers: [...usGbSuppliers].reverse(),
        quotes: [...usGbQuotes].reverse(),
      }),
      { objective },
    );
    assert.deepEqual(forward, reversed);
    assert.equal(forward.completeBaskets.length, 2);
    assert.deepEqual(
      forward.completeBaskets.map((b) => [b.currency, b.deliveredTotal]),
      [
        ['GBP', 80],
        ['USD', 100],
      ],
    );
    assert.equal(forward.recommended, null);
    assert.equal(forward.bestConsolidated, null);
    assert.equal(forward.bestSplit, null);
    assert.equal(forward.isTie, false);
    assert.deepEqual(forward.tiedAlternatives, []);
    assert.match(forward.recommendationReason, /multiple currencies \(GBP, USD\)/i);
    assert.match(forward.recommendationReason, /never converts currencies/i);
  }

  // Repro 1B: EUR 95 consolidated vs USD 110 split -> no fabricated EUR 15.00 savings claim.
  const twoLines = [
    makeDemandLine({ requirementId: 'r1', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'r2', variantId: null, remainingToBuyUnits: 1 }),
  ];
  const eurVsUsdState = makeState({
    suppliers: [
      makeSupplier({ supplierId: 'sup-eu', supplierName: 'EU One', currency: 'EUR', shipping: 5 }),
      makeSupplier({
        supplierId: 'sup-us1',
        supplierName: 'US One',
        currency: 'USD',
        shipping: 5,
      }),
      makeSupplier({
        supplierId: 'sup-us2',
        supplierName: 'US Two',
        currency: 'USD',
        shipping: 5,
      }),
    ],
    quotes: [
      makeQuote({
        id: 'q-eu-1',
        requirementId: 'r1',
        variantId: null,
        supplierId: 'sup-eu',
        supplierName: 'EU One',
        currency: 'EUR',
        packPrice: 45,
      }),
      makeQuote({
        id: 'q-eu-2',
        requirementId: 'r2',
        variantId: null,
        supplierId: 'sup-eu',
        supplierName: 'EU One',
        currency: 'EUR',
        packPrice: 45,
      }),
      makeQuote({
        id: 'q-us-1',
        requirementId: 'r1',
        variantId: null,
        supplierId: 'sup-us1',
        supplierName: 'US One',
        currency: 'USD',
        packPrice: 50,
      }),
      makeQuote({
        id: 'q-us-2',
        requirementId: 'r2',
        variantId: null,
        supplierId: 'sup-us2',
        supplierName: 'US Two',
        currency: 'USD',
        packPrice: 50,
      }),
    ],
  });

  for (const objective of ['lowest-cost', 'fewest-suppliers'] as const) {
    const report = compareProcurementBaskets(twoLines, eurVsUsdState, { objective });
    assert.equal(report.completeBaskets.length, 2);
    assert.equal(report.recommended, null);
    assert.equal(report.isTie, false);
    assert.deepEqual(report.tiedAlternatives, []);
    assert.equal(report.bestConsolidated?.currency, 'EUR');
    assert.equal(report.bestConsolidated?.deliveredTotal, 95);
    assert.equal(report.bestSplit?.currency, 'USD');
    assert.equal(report.bestSplit?.deliveredTotal, 110);
    assert.match(report.recommendationReason, /multiple currencies \(EUR, USD\)/i);
    assert.doesNotMatch(report.recommendationReason, /15\.00|saves|more than/i);
  }

  // Partial baskets in different currencies also sort by currency instead of comparing raw numbers.
  const partialCrossCurrency = compareProcurementBaskets(
    singleLine,
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-us', currency: 'USD', shipping: null }),
        makeSupplier({ supplierId: 'sup-eu', currency: 'EUR', shipping: null }),
      ],
      quotes: [
        makeQuote({
          id: 'q-us-low',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-us',
          currency: 'USD',
          packPrice: 10,
        }),
        makeQuote({
          id: 'q-eu-high',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-eu',
          currency: 'EUR',
          packPrice: 90,
        }),
      ],
    }),
  );
  assert.deepEqual(
    partialCrossCurrency.partialBaskets.map((b) => b.currency),
    ['EUR', 'USD'],
  );
});

void test('multi-currency quotes and incomplete-terms quotes never shadow valid single-currency complete baskets', () => {
  const twoLines = [
    makeDemandLine({ requirementId: 'r1', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'r2', variantId: null, remainingToBuyUnits: 1 }),
  ];

  // Repro 2A (consolidated): sup-a quotes r1 in both EUR 8 and USD 10, plus r2 in USD 10.
  const consolidatedReport = compareProcurementBaskets(
    twoLines,
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-a', supplierName: 'Shop A', currency: 'USD', shipping: 5 }),
      ],
      quotes: [
        makeQuote({
          id: 'qa-r1-eur',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Shop A',
          currency: 'EUR',
          packPrice: 8,
        }),
        makeQuote({
          id: 'qa-r1-usd',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Shop A',
          currency: 'USD',
          packPrice: 10,
        }),
        makeQuote({
          id: 'qa-r2-usd',
          requirementId: 'r2',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Shop A',
          currency: 'USD',
          packPrice: 10,
        }),
      ],
    }),
  );
  assert.equal(consolidatedReport.completeBaskets.length, 1);
  const consRec = required(consolidatedReport.recommended);
  assert.equal(consRec.strategy, 'consolidated');
  assert.equal(consRec.currency, 'USD');
  assert.equal(consRec.merchandiseSubtotal, 20);
  assert.equal(consRec.shippingTotal, 5);
  assert.equal(consRec.deliveredTotal, 25);
  assertPennyIdentity(consRec);

  // Repro 2B (split): sup-a quotes r1 in EUR 8 / USD 10, sup-b quotes r2 in USD 10 -> $30 USD split.
  const splitReport = compareProcurementBaskets(
    twoLines,
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-a', supplierName: 'Shop A', currency: 'USD', shipping: 5 }),
        makeSupplier({ supplierId: 'sup-b', supplierName: 'Shop B', currency: 'USD', shipping: 5 }),
      ],
      quotes: [
        makeQuote({
          id: 'qa-r1-eur',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Shop A',
          currency: 'EUR',
          packPrice: 8,
        }),
        makeQuote({
          id: 'qa-r1-usd',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Shop A',
          currency: 'USD',
          packPrice: 10,
        }),
        makeQuote({
          id: 'qb-r2-usd',
          requirementId: 'r2',
          variantId: null,
          supplierId: 'sup-b',
          supplierName: 'Shop B',
          currency: 'USD',
          packPrice: 10,
        }),
      ],
    }),
  );
  assert.equal(splitReport.completeBaskets.length, 1);
  const splitRec = required(splitReport.recommended);
  assert.equal(splitRec.strategy, 'split');
  assert.deepEqual(splitRec.supplierIds, ['sup-a', 'sup-b']);
  assert.equal(splitRec.currency, 'USD');
  assert.equal(splitRec.deliveredTotal, 30);
  assertPennyIdentity(splitRec);

  // Incomplete-terms quote (unknown shipping, lower price) never shadows complete-terms quote.
  const termsPriorityReport = compareProcurementBaskets(
    twoLines,
    makeState({
      suppliers: [
        makeSupplier({
          supplierId: 'sup-a',
          supplierName: 'Known A',
          currency: 'USD',
          shipping: 5,
        }),
        makeSupplier({
          supplierId: 'sup-b',
          supplierName: 'Unknown B',
          currency: 'USD',
          shipping: null,
        }),
        makeSupplier({
          supplierId: 'sup-c',
          supplierName: 'Known C',
          currency: 'USD',
          shipping: 5,
        }),
      ],
      quotes: [
        makeQuote({
          id: 'qa-r1',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-a',
          supplierName: 'Known A',
          packPrice: 10,
        }),
        makeQuote({
          id: 'qb-r1-cheap',
          requirementId: 'r1',
          variantId: null,
          supplierId: 'sup-b',
          supplierName: 'Unknown B',
          packPrice: 8,
        }),
        makeQuote({
          id: 'qc-r2',
          requirementId: 'r2',
          variantId: null,
          supplierId: 'sup-c',
          supplierName: 'Known C',
          packPrice: 10,
        }),
      ],
    }),
  );
  assert.equal(termsPriorityReport.completeBaskets.length, 1);
  const knownRec = required(termsPriorityReport.recommended);
  assert.deepEqual(knownRec.supplierIds, ['sup-a', 'sup-c']);
  assert.equal(knownRec.deliveredTotal, 30);
});

void test('handles nonlinear percentage discount/tax rounding exactly on small subsets and honestly marks exact=false when tie cap is exceeded', () => {
  // Repro 3A: 2 lines, $0.08 (10% disc, 5% tax) vs $0.07 (4% tax).
  // Consolidated A: 0.16 - 0.02 + 0.01 = $0.15. Consolidated B: 0.14 + 0.01 = $0.15.
  // Split (1 line each): A = 0.08 - 0.01 + 0.00 = $0.07; B = 0.07 + 0.00 = $0.07 -> $0.14!
  const roundingLines = [
    makeDemandLine({ requirementId: 'l1', variantId: null, remainingToBuyUnits: 1 }),
    makeDemandLine({ requirementId: 'l2', variantId: null, remainingToBuyUnits: 1 }),
  ];
  const roundingReport = compareProcurementBaskets(
    roundingLines,
    makeState({
      suppliers: [
        makeSupplier({
          supplierId: 'sup-a',
          supplierName: 'Discount Tax Co',
          shipping: 0,
          discountPercent: 10,
          taxRatePercent: 5,
        }),
        makeSupplier({
          supplierId: 'sup-b',
          supplierName: 'Low Tax Co',
          shipping: 0,
          taxRatePercent: 4,
        }),
      ],
      quotes: [
        makeQuote({
          id: 'qa1',
          requirementId: 'l1',
          variantId: null,
          supplierId: 'sup-a',
          packPrice: 0.08,
        }),
        makeQuote({
          id: 'qa2',
          requirementId: 'l2',
          variantId: null,
          supplierId: 'sup-a',
          packPrice: 0.08,
        }),
        makeQuote({
          id: 'qb1',
          requirementId: 'l1',
          variantId: null,
          supplierId: 'sup-b',
          packPrice: 0.07,
        }),
        makeQuote({
          id: 'qb2',
          requirementId: 'l2',
          variantId: null,
          supplierId: 'sup-b',
          packPrice: 0.07,
        }),
      ],
    }),
  );
  const roundingRec = required(roundingReport.recommended);
  assert.equal(roundingRec.strategy, 'split');
  assert.equal(roundingRec.deliveredTotal, 0.14);
  assert.equal(required(roundingReport.bestConsolidated).deliveredTotal, 0.15);
  assert.equal(roundingReport.isTie, true);
  assert.equal(roundingReport.tiedAlternatives.length, 1);
  assert.equal(roundingReport.searchMetadata.exact, true);
  assertPennyIdentity(roundingRec);

  // Repro 3B: 5 lines x 2 tied quotes (2^5 = 32 > EXACT_TIE_COMBO_CAP=16) must set exact=false.
  const fiveLines = ['t1', 't2', 't3', 't4', 't5'].map((id) =>
    makeDemandLine({ requirementId: id, variantId: null, remainingToBuyUnits: 1 }),
  );
  const tiedQuotes: ProcurementQuote[] = [];
  for (const line of fiveLines) {
    tiedQuotes.push(
      makeQuote({
        id: `qa-${line.requirementId}`,
        requirementId: line.requirementId,
        variantId: null,
        supplierId: 'sup-a',
        supplierName: 'Alpha',
        packPrice: 10,
      }),
      makeQuote({
        id: `qb-${line.requirementId}`,
        requirementId: line.requirementId,
        variantId: null,
        supplierId: 'sup-b',
        supplierName: 'Beta',
        packPrice: 10,
      }),
    );
  }
  const tieCapReport = compareProcurementBaskets(
    fiveLines,
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-a', supplierName: 'Alpha', shipping: 5 }),
        makeSupplier({ supplierId: 'sup-b', supplierName: 'Beta', shipping: 5 }),
      ],
      quotes: tiedQuotes,
    }),
  );
  assert.equal(tieCapReport.searchMetadata.truncated, false);
  assert.equal(tieCapReport.searchMetadata.exact, false);
  assert.match(tieCapReport.searchMetadata.disclosure, /Bounded heuristic search/);
  assert.match(tieCapReport.searchMetadata.disclosure, /tie combinations exceeded the exact cap/);
  assert.match(tieCapReport.searchMetadata.disclosure, /not guaranteed to be a global optimum/);

  // Larger multi-option subset (2^7 = 128 > 64) with percentage discount/tax sets exact=false.
  const sevenLines = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'].map((id) =>
    makeDemandLine({ requirementId: id, variantId: null, remainingToBuyUnits: 1 }),
  );
  const nonlinearQuotes: ProcurementQuote[] = [];
  for (const line of sevenLines) {
    nonlinearQuotes.push(
      makeQuote({
        id: `na-${line.requirementId}`,
        requirementId: line.requirementId,
        variantId: null,
        supplierId: 'sup-a',
        packPrice: 10,
      }),
      makeQuote({
        id: `nb-${line.requirementId}`,
        requirementId: line.requirementId,
        variantId: null,
        supplierId: 'sup-b',
        packPrice: 9.5,
      }),
    );
  }
  const largeTaxReport = compareProcurementBaskets(
    sevenLines,
    makeState({
      suppliers: [
        makeSupplier({ supplierId: 'sup-a', shipping: 5, discountPercent: 10 }),
        makeSupplier({ supplierId: 'sup-b', shipping: 5, taxRatePercent: 5 }),
      ],
      quotes: nonlinearQuotes,
    }),
  );
  assert.equal(largeTaxReport.searchMetadata.truncated, false);
  assert.equal(largeTaxReport.searchMetadata.exact, false);
  assert.match(largeTaxReport.searchMetadata.disclosure, /Bounded heuristic search/);
});

void test('eagerly validates options, parses fixedChoices descriptor-safely, and surfaces unknown fixedChoices', () => {
  const validState = makeState({
    suppliers: [makeSupplier({ supplierId: 'sup-a', shipping: 5 })],
    quotes: [makeQuote({ id: 'q-1', requirementId: 'control:lever', supplierId: 'sup-a' })],
  });
  const activeLines = [makeDemandLine({ requirementId: 'control:lever', remainingToBuyUnits: 1 })];

  // Eagerly reject invalid calendar asOfDate even when lines is empty.
  assert.throws(
    () => compareProcurementBaskets([], validState, { asOfDate: '2026-02-30' }),
    RangeError,
  );
  assert.throws(
    () => compareProcurementBaskets([], validState, { asOfDate: 'not-a-date' }),
    RangeError,
  );

  // Eagerly reject invalid objective even when lines is empty.
  assert.throws(
    () =>
      compareProcurementBaskets([], validState, {
        objective: 'bogus-objective' as unknown as 'lowest-cost',
      }),
    RangeError,
  );

  // Descriptor-safe fixedChoices: getter trap must NEVER be invoked.
  let getterInvoked = false;
  const trappedFixedChoices: Record<string, string> = {};
  Object.defineProperty(trappedFixedChoices, 'control:lever', {
    enumerable: true,
    get() {
      getterInvoked = true;
      return 'q-1';
    },
  });
  assert.throws(
    () =>
      compareProcurementBaskets(activeLines, validState, {
        fixedChoices: trappedFixedChoices,
      }),
    RangeError,
  );
  assert.equal(getterInvoked, false);

  // Non-enumerable getter trap on fixedChoices must also be rejected without invoking.
  let hiddenGetterInvoked = false;
  const hiddenTrapped: Record<string, string> = {};
  Object.defineProperty(hiddenTrapped, 'control:lever', {
    enumerable: false,
    get() {
      hiddenGetterInvoked = true;
      return 'q-1';
    },
  });
  assert.throws(
    () => compareProcurementBaskets(activeLines, validState, { fixedChoices: hiddenTrapped }),
    RangeError,
  );
  assert.equal(hiddenGetterInvoked, false);

  // Reject Map, custom class instances, numeric/control-char values, symbol keys, and forbidden keys.
  class CustomMapLike {
    readonly 'control:lever' = 'q-1';
  }
  const badFixedChoices: readonly unknown[] = [
    new Map([['control:lever', 'q-1']]),
    new CustomMapLike(),
    ['q-1'],
    null,
    { 'control:lever': 42 },
    { 'control:lever': 'q-1\n' },
    { 'control:lever': '   ' },
    { [Symbol('pin')]: 'q-1' },
    JSON.parse('{"__proto__":"q-1"}'),
    { constructor: 'q-1' },
    { prototype: 'q-1' },
  ];
  for (const bad of badFixedChoices) {
    assert.throws(
      () =>
        compareProcurementBaskets(activeLines, validState, {
          fixedChoices: bad as Readonly<Record<string, string>>,
        }),
      RangeError,
    );
  }

  // Typo'd requirementId in fixedChoices is never silently ignored; surfaced in unresolvedDemand.
  const typoPinReport = compareProcurementBaskets(activeLines, validState, {
    fixedChoices: { 'control:levre': 'q-1' },
  });
  assert.equal(typoPinReport.recommended, null);
  assert.equal(typoPinReport.completeBaskets.length, 0);
  const typoRecord = typoPinReport.unresolvedDemand.find(
    (u) => u.requirementId === 'control:levre',
  );
  assert.ok(typoRecord);
  assert.equal(typoRecord.kind, 'unknown-fixed-choice');
  assert.match(required(typoRecord.reasons[0]), /unknown requirement "control:levre"/);
  assert.ok(
    typoPinReport.partialBaskets[0]?.incompletenessReasons.some((r) => r.includes('control:levre')),
  );

  // Fixed choice targeting an excluded or already-covered line also surfaces in unresolvedDemand.
  const inactivePinReport = compareProcurementBaskets(
    [
      makeDemandLine({ requirementId: 'done:item', remainingToBuyUnits: 0, onHand: 2 }),
      makeDemandLine({ requirementId: 'skip:item', remainingToBuyUnits: 1, excluded: true }),
    ],
    validState,
    { fixedChoices: { 'done:item': 'q-1', 'skip:item': 'q-1' } },
  );
  assert.equal(inactivePinReport.recommended, null);
  assert.deepEqual(
    inactivePinReport.unresolvedDemand.map((u) => [u.requirementId, u.kind]),
    [
      ['done:item', 'unknown-fixed-choice'],
      ['skip:item', 'unknown-fixed-choice'],
    ],
  );
});

void test('fails closed on sparse/holey demand line arrays and accessor entries', () => {
  const validState = makeState();
  const line1 = makeDemandLine({ requirementId: 'line:1' });
  const line2 = makeDemandLine({ requirementId: 'line:2' });

  // Sparse/holey array [line1, , line2] must throw RangeError instead of silently skipping holes.
  const sparse = new Array<ProcurementDemandLine>(3);
  sparse[0] = line1;
  sparse[2] = line2;
  assert.throws(() => compareProcurementBaskets(sparse, validState), RangeError);

  // Accessor descriptor on demand lines array must throw RangeError without invoking the getter.
  let lineGetterInvoked = false;
  const trappedLines = [line1];
  Object.defineProperty(trappedLines, '0', {
    enumerable: true,
    get() {
      lineGetterInvoked = true;
      return line1;
    },
  });
  assert.throws(() => compareProcurementBaskets(trappedLines, validState), RangeError);
  assert.equal(lineGetterInvoked, false);

  // Non-object element inside lines array must throw RangeError.
  assert.throws(
    () => compareProcurementBaskets([line1, null as unknown as ProcurementDemandLine], validState),
    RangeError,
  );
});
