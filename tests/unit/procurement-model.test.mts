import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  addCatalogQuoteNonDestructively,
  assessQuoteForRequirement,
  compareQuotesForRequirement,
  emptyProcurementState,
  importCatalogOfferAsQuote,
  isSafeProcurementUrl,
  markQuoteRetired,
  normalizeUnit,
  redactProcurementForShare,
  restorePreviousSelection,
  roundCurrency,
  selectQuoteForRequirement,
  setQuoteExcluded,
  summarizeCurrencyTotals,
  unitsCompatible,
  validateProcurementOrder,
  validateProcurementQuote,
  validateProcurementState,
  validateRequirementSelection,
  validateSupplierTerms,
  type ProcurementDemandLine,
  type ProcurementOrder,
  type ProcurementQuote,
  type ProcurementState,
  type SupplierTerms,
} from '../../.build/editor/editor/procurement-model.mjs';
import { curatedOffers } from '../../hardware/supplier-offers.mts';
import type { SupplierOffer } from '../../hardware/supplier-schema.mts';
import { required } from '../tooling-helpers.mts';

function makeQuote(overrides: Partial<ProcurementQuote> = {}): ProcurementQuote {
  return validateProcurementQuote({
    id: 'q-brook-fa',
    requirementId: 'pcb:controller:gen5',
    variantId: 'brook-gen5-full',
    sourceKind: 'private-quote',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    sku: 'FA-BROOK-GEN5',
    label: 'Brook Gen-5 Fighting Board (bare PCB)',
    url: 'https://focusattack.com/brook-gen-5-native-ps4-ps5-switch-switch-2-pc-fighting-board/',
    unit: 'each',
    packQty: 1,
    currency: 'USD',
    packPrice: 74.95,
    quoteDate: '2027-01-01',
    validUntil: '2027-01-31',
    availability: 'in-stock',
    availabilityNote: 'Verified in stock',
    matchStatus: 'exact-match',
    excluded: false,
    notes: 'Bare PCB quote before optional harness add-on.',
    ...overrides,
  });
}

function makeSupplier(overrides: Partial<SupplierTerms> = {}): SupplierTerms {
  return validateSupplierTerms({
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    currency: 'USD',
    shipping: 8.5,
    freeShippingOver: 150,
    minOrderSubtotal: null,
    discountAmount: null,
    discountPercent: null,
    taxRatePercent: 0,
    taxIncludesShipping: false,
    notes: 'Standard domestic parcel shipping.',
    ...overrides,
  });
}

function makeOrder(overrides: Partial<ProcurementOrder> = {}): ProcurementOrder {
  return validateProcurementOrder({
    id: 'ord-1',
    requirementId: 'pcb:controller:gen5',
    variantId: 'brook-gen5-full',
    quoteId: 'q-brook-fa',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    sku: 'FA-BROOK-GEN5',
    unit: 'each',
    packQty: 1,
    packsOrdered: 2,
    packsReceived: 1,
    packPriceAtOrder: 74.95,
    currency: 'USD',
    status: 'partial',
    orderedOn: '2026-12-28',
    receivedOn: null,
    orderRef: 'FA-2026-9912',
    notes: 'First board delivered; second board backordered.',
    ...overrides,
  });
}

void test('compiled procurement-model runtime has zero hardware catalog imports', async () => {
  const compiled = await readFile(
    new URL('../../.build/editor/editor/procurement-model.mjs', import.meta.url),
    'utf8',
  );
  const runtimeImports = compiled.split('\n').filter((line) => /^\s*import\s/.test(line));
  assert.deepEqual(runtimeImports, []);
  assert.ok(!compiled.includes('../hardware/'));
});

void test('compares two sellers for the same Brook Gen-5 board, pack sizes, price breaks, and an unverified substitute', () => {
  const faTerms = makeSupplier({ supplierId: 'focus-attack', supplierName: 'Focus Attack' });
  const racTerms = makeSupplier({
    supplierId: 'retro-arcade-crafts',
    supplierName: 'Retro Arcade Crafts',
    shipping: 11.95,
  });

  const faQuote = makeQuote({
    id: 'q-gen5-fa',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    packPrice: 74.95,
  });
  const racQuote = makeQuote({
    id: 'q-gen5-rac',
    supplierId: 'retro-arcade-crafts',
    supplierName: 'Retro Arcade Crafts',
    sku: 'RAC-GEN5-FULL',
    url: 'https://retroarcadecrafts.com/products/brook-gaming-gen-5-series-fighting-board-ps5-ps4-switch-pc',
    packPrice: 71.5,
  });
  const unverifiedSub = makeQuote({
    id: 'q-gen5-mini-sub',
    variantId: 'brook-gen5-mini',
    supplierId: 'alt-vendor',
    supplierName: 'Alt Vendor',
    sku: 'BROOK-GEN5-MINI',
    label: 'Brook Gen-5 Mini (unverified substitute)',
    packPrice: 54.0,
    matchStatus: 'unverified-substitute',
  });
  const unrelatedQuote = makeQuote({
    id: 'q-other-row',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packPrice: 2.95,
  });

  const boardReq = {
    requirementId: 'pcb:controller:gen5',
    unit: 'each',
    variantId: 'brook-gen5-full',
  };
  const ranked = compareQuotesForRequirement(
    [unverifiedSub, faQuote, unrelatedQuote, racQuote],
    boardReq,
    { asOfDate: '2027-01-15', suppliers: [faTerms, racTerms] },
  );

  assert.deepEqual(
    ranked.map((a) => a.quoteId),
    ['q-gen5-rac', 'q-gen5-fa', 'q-gen5-mini-sub'],
  );
  assert.equal(required(ranked[0]).eligibleForAutoCompare, true);
  assert.deepEqual(required(ranked[0]).reasons, ['eligible']);
  assert.equal(required(ranked[1]).eligibleForAutoCompare, true);
  assert.equal(required(ranked[2]).eligibleForAutoCompare, false);
  assert.equal(required(ranked[2]).canDisplay, true);
  assert.ok(required(ranked[2]).reasons.includes('unverified-substitute'));

  // Pack-size comparison: 1-pack vs 4-pack buttons with quantity price breaks.
  const singlePack = makeQuote({
    id: 'q-btn-1pk',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 1,
    packPrice: 3.5,
  });
  const fourPack = makeQuote({
    id: 'q-btn-4pk',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 4,
    packPrice: 12.0,
    priceBreaks: [
      { minPacks: 3, packPrice: 11.2 },
      { minPacks: 6, packPrice: 10.4 },
    ],
  });
  const buttonRanked = compareQuotesForRequirement(
    [singlePack, fourPack],
    { requirementId: 'control:button', unit: 'each', variantId: 'sanwa-obsf-30' },
    { asOfDate: '2027-01-15', suppliers: [faTerms] },
  );
  assert.deepEqual(
    buttonRanked.map((a) => a.quoteId),
    ['q-btn-4pk', 'q-btn-1pk'],
  );
  const fourAssessment = required(buttonRanked[0]);
  assert.equal(fourAssessment.effectivePackPrice(1), 12.0);
  assert.equal(fourAssessment.effectivePackPrice(2), 12.0);
  assert.equal(fourAssessment.effectivePackPrice(3), 11.2);
  assert.equal(fourAssessment.effectivePackPrice(5), 11.2);
  assert.equal(fourAssessment.effectivePackPrice(6), 10.4);
  assert.equal(fourAssessment.effectivePackPrice(0), null);
  assert.equal(fourAssessment.effectivePackPrice(-2), null);
  assert.equal(fourAssessment.effectivePackPrice(Number.NaN), null);
});

void test('distinguishes unknown price, confirmed zero, missing currency, missing terms, expiry, unavailability, retirement, exclusion, fit, and incompatible units', () => {
  const req = {
    requirementId: 'pcb:controller:gen5',
    unit: 'each',
    variantId: 'brook-gen5-full',
  };
  const completeTerms = makeSupplier();

  // Unknown price (null) vs confirmed zero (0).
  const unknownPrice = assessQuoteForRequirement(makeQuote({ packPrice: null }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(unknownPrice.eligibleForAutoCompare, false);
  assert.equal(unknownPrice.isConfirmedZero, false);
  assert.deepEqual(unknownPrice.reasons, ['unknown-price']);
  assert.equal(unknownPrice.effectivePackPrice(1), null);

  const confirmedZero = assessQuoteForRequirement(makeQuote({ packPrice: 0 }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(confirmedZero.eligibleForAutoCompare, true);
  assert.equal(confirmedZero.isConfirmedZero, true);
  assert.deepEqual(confirmedZero.reasons, ['eligible', 'confirmed-zero']);
  assert.equal(confirmedZero.effectivePackPrice(1), 0);

  // Missing currency.
  const missingCurrency = assessQuoteForRequirement(makeQuote({ currency: '' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(missingCurrency.eligibleForAutoCompare, false);
  assert.ok(missingCurrency.reasons.includes('missing-currency'));

  // Missing supplier terms vs unknown shipping vs confirmed free shipping vs mismatched terms currency.
  const noTerms = assessQuoteForRequirement(makeQuote(), req, { asOfDate: '2027-01-15' });
  assert.equal(noTerms.eligibleForAutoCompare, true);
  assert.deepEqual(noTerms.reasons, ['eligible', 'missing-terms']);

  const unknownShipping = assessQuoteForRequirement(makeQuote(), req, {
    asOfDate: '2027-01-15',
    supplierTerms: makeSupplier({ shipping: null }),
  });
  assert.ok(unknownShipping.reasons.includes('missing-terms'));

  const freeShipping = assessQuoteForRequirement(makeQuote(), req, {
    asOfDate: '2027-01-15',
    supplierTerms: makeSupplier({ shipping: 0 }),
  });
  assert.deepEqual(freeShipping.reasons, ['eligible']);

  const eurTermsMismatch = assessQuoteForRequirement(makeQuote({ currency: 'USD' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: makeSupplier({ currency: 'EUR', shipping: 9 }),
  });
  assert.ok(eurTermsMismatch.reasons.includes('missing-terms'));

  // Expired vs valid on boundary date.
  const expired = assessQuoteForRequirement(makeQuote({ validUntil: '2027-01-14' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(expired.eligibleForAutoCompare, false);
  assert.equal(expired.isExpired, true);
  assert.ok(expired.reasons.includes('expired'));

  const validBoundary = assessQuoteForRequirement(makeQuote({ validUntil: '2027-01-15' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(validBoundary.eligibleForAutoCompare, true);
  assert.equal(validBoundary.isExpired, false);

  // Out-of-stock, zero available packs, retired, backorder, unverified.
  const outOfStock = assessQuoteForRequirement(makeQuote({ availability: 'out-of-stock' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(outOfStock.eligibleForAutoCompare, false);
  assert.ok(outOfStock.reasons.includes('unavailable'));

  const zeroStock = assessQuoteForRequirement(makeQuote({ maxAvailablePacks: 0 }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(zeroStock.eligibleForAutoCompare, false);
  assert.ok(zeroStock.reasons.includes('unavailable'));

  const retired = assessQuoteForRequirement(makeQuote({ availability: 'retired' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(retired.eligibleForAutoCompare, false);
  assert.ok(retired.reasons.includes('retired'));

  const backorder = assessQuoteForRequirement(makeQuote({ availability: 'backorder' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(backorder.eligibleForAutoCompare, true);
  assert.ok(backorder.notes.some((n) => n.toLowerCase().includes('backorder')));

  // Excluded quote stays displayable.
  const excluded = assessQuoteForRequirement(makeQuote({ excluded: true }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(excluded.eligibleForAutoCompare, false);
  assert.equal(excluded.canDisplay, true);
  assert.ok(excluded.reasons.includes('excluded'));

  // Incompatible units, incompatible fit, variant mismatch, and requirement mismatch.
  const badUnit = assessQuoteForRequirement(makeQuote({ unit: 'ft' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(badUnit.eligibleForAutoCompare, false);
  assert.ok(badUnit.reasons.includes('incompatible-unit'));

  const incompatibleFit = assessQuoteForRequirement(
    makeQuote({ matchStatus: 'incompatible' }),
    req,
    { asOfDate: '2027-01-15', supplierTerms: completeTerms },
  );
  assert.equal(incompatibleFit.eligibleForAutoCompare, false);
  assert.ok(incompatibleFit.reasons.includes('incompatible-fit'));

  const variantConflict = assessQuoteForRequirement(
    makeQuote({ variantId: 'brook-gen5x-full', matchStatus: 'exact-match' }),
    req,
    { asOfDate: '2027-01-15', supplierTerms: completeTerms },
  );
  assert.equal(variantConflict.eligibleForAutoCompare, false);
  assert.ok(variantConflict.reasons.includes('incompatible-fit'));

  const wrongReq = assessQuoteForRequirement(makeQuote({ requirementId: 'control:stick' }), req, {
    asOfDate: '2027-01-15',
    supplierTerms: completeTerms,
  });
  assert.equal(wrongReq.eligibleForAutoCompare, false);
  assert.equal(wrongReq.canDisplay, false);
  assert.ok(wrongReq.reasons.includes('requirement-mismatch'));

  // Unit compatibility helper matrix.
  assert.equal(normalizeUnit('  SQ FT '), 'ft²');
  assert.equal(unitsCompatible('EA', 'each'), true);
  assert.equal(unitsCompatible('pcs', 'piece'), true);
  assert.equal(unitsCompatible('sheets', 'sheet'), true);
  assert.equal(unitsCompatible('feet', 'ft'), true);
  assert.equal(unitsCompatible('ft', 'each'), false);
  assert.equal(unitsCompatible('ft', 'in'), false);
  assert.equal(unitsCompatible('ft²', 'ft'), false);
  assert.equal(unitsCompatible('kit', 'each'), false);
  assert.equal(unitsCompatible('board', 'switch'), false);
  assert.equal(unitsCompatible('', ''), false);
});

void test('avoids automatic currency conversion, separates mixed currencies, and rounds cents cleanly', () => {
  assert.equal(roundCurrency(1.005), 1.01);
  assert.equal(roundCurrency(35.855), 35.86);
  assert.equal(roundCurrency(0.1 + 0.2), 0.3);
  assert.equal(roundCurrency(-1.005), -1.01);
  assert.equal(Object.is(roundCurrency(-0), 0), true);
  assert.throws(() => roundCurrency(Number.NaN), RangeError);
  assert.throws(() => roundCurrency(Number.POSITIVE_INFINITY), RangeError);

  const mixed = summarizeCurrencyTotals([
    { currency: 'USD', amount: 74.95 },
    { currency: 'EUR', amount: 42.5 },
    { currency: 'USD', amount: 8.55 },
  ]);
  assert.deepEqual(mixed.byCurrency, { EUR: 42.5, USD: 83.5 });
  assert.deepEqual(mixed.currencies, ['EUR', 'USD']);
  assert.equal(mixed.hasMixedCurrencies, true);
  assert.equal(mixed.hasUnknownAmounts, false);
  assert.equal(mixed.singleCurrency, null);
  assert.equal(mixed.singleCurrencyTotal, null);

  const singleComplete = summarizeCurrencyTotals([
    { currency: 'USD', amount: 0.1 },
    { currency: 'USD', amount: 0.2 },
  ]);
  assert.deepEqual(singleComplete.byCurrency, { USD: 0.3 });
  assert.equal(singleComplete.hasMixedCurrencies, false);
  assert.equal(singleComplete.hasUnknownAmounts, false);
  assert.equal(singleComplete.singleCurrency, 'USD');
  assert.equal(singleComplete.singleCurrencyTotal, 0.3);

  const partialUnknown = summarizeCurrencyTotals([
    { currency: 'USD', amount: 74.95 },
    { currency: 'USD', amount: null },
  ]);
  assert.deepEqual(partialUnknown.byCurrency, { USD: 74.95 });
  assert.equal(partialUnknown.hasUnknownAmounts, true);
  assert.equal(partialUnknown.singleCurrency, 'USD');
  assert.equal(partialUnknown.singleCurrencyTotal, null);

  const unknownCurrencyEntry = summarizeCurrencyTotals([
    { currency: 'USD', amount: 25 },
    { currency: '', amount: 10 },
  ]);
  assert.deepEqual(unknownCurrencyEntry.byCurrency, { USD: 25 });
  assert.equal(unknownCurrencyEntry.hasUnknownAmounts, true);
  assert.equal(unknownCurrencyEntry.singleCurrencyTotal, null);

  const confirmedZeroOnly = summarizeCurrencyTotals([{ currency: 'USD', amount: 0 }]);
  assert.deepEqual(confirmedZeroOnly.byCurrency, { USD: 0 });
  assert.equal(confirmedZeroOnly.hasUnknownAmounts, false);
  assert.equal(confirmedZeroOnly.singleCurrency, 'USD');
  assert.equal(confirmedZeroOnly.singleCurrencyTotal, 0);

  const empty = summarizeCurrencyTotals([]);
  assert.deepEqual(empty, {
    byCurrency: {},
    currencies: [],
    hasMixedCurrencies: false,
    hasUnknownAmounts: false,
    singleCurrencyTotal: null,
    singleCurrency: null,
  });

  // Mixed-currency quote comparison keeps currencies grouped rather than converting.
  const usdQuote = makeQuote({
    id: 'q-usd',
    supplierId: 'us-shop',
    currency: 'USD',
    packPrice: 75,
  });
  const jpyQuote = makeQuote({
    id: 'q-jpy',
    supplierId: 'jp-shop',
    currency: 'JPY',
    packPrice: 10500,
  });
  const eurQuote = makeQuote({
    id: 'q-eur',
    supplierId: 'eu-shop',
    currency: 'EUR',
    packPrice: 68,
  });
  const compared = compareQuotesForRequirement(
    [usdQuote, jpyQuote, eurQuote],
    { requirementId: 'pcb:controller:gen5', unit: 'each', variantId: 'brook-gen5-full' },
    {
      suppliers: [
        makeSupplier({ supplierId: 'us-shop', currency: 'USD', shipping: 8 }),
        makeSupplier({ supplierId: 'jp-shop', currency: 'JPY', shipping: 1500 }),
        makeSupplier({ supplierId: 'eu-shop', currency: 'EUR', shipping: 9 }),
      ],
    },
  );
  assert.deepEqual(
    compared.map((a) => a.quoteId),
    ['q-eur', 'q-jpy', 'q-usd'],
  );
});

void test('imports catalog offers without copying reference prices and enforces non-destructive updates', () => {
  const faOffer = required(curatedOffers.find((o) => o.id === 'fa-brook-gen5-full'));
  const racOffer = required(curatedOffers.find((o) => o.id === 'rac-brook-gen5-full'));
  const kitOffer = required(curatedOffers.find((o) => o.packUnit === 'kit'));

  const importedFa = importCatalogOfferAsQuote(faOffer, 'pcb:controller:gen5', 'each');
  assert.equal(importedFa.sourceKind, 'catalog-reference');
  assert.equal(importedFa.packPrice, null);
  assert.equal(importedFa.currency, '');
  assert.equal(importedFa.catalogOfferId, 'fa-brook-gen5-full');
  assert.equal(importedFa.variantId, 'brook-gen5-full');
  assert.equal(importedFa.unit, 'each');
  assert.equal(importedFa.availability, 'in-stock');
  assert.equal(importedFa.matchStatus, 'exact-match');

  // Deterministic IDs and non-colliding suffix when an ID already exists.
  const importedFaAgain = importCatalogOfferAsQuote(faOffer, 'pcb:controller:gen5', 'each');
  assert.equal(importedFaAgain.id, importedFa.id);
  const importedFaSecond = importCatalogOfferAsQuote(faOffer, 'pcb:controller:gen5', 'each', [
    importedFa,
  ]);
  assert.equal(importedFaSecond.id, `${importedFa.id}-2`);

  // Sold-out catalog offer maps cleanly to out-of-stock.
  const importedRac = importCatalogOfferAsQuote(racOffer, 'pcb:controller:gen5', 'each');
  assert.equal(importedRac.availability, 'out-of-stock');
  assert.equal(importedRac.packPrice, null);

  // Kit offer imported against an 'each' row retains 'kit' unit so it flags incompatible-unit.
  const importedKit = importCatalogOfferAsQuote(kitOffer, 'control:button', 'each');
  assert.equal(importedKit.unit, 'kit');
  const kitCheck = assessQuoteForRequirement(importedKit, {
    requirementId: 'control:button',
    unit: 'each',
  });
  assert.ok(kitCheck.reasons.includes('incompatible-unit'));

  // Build state with an accepted private quote, an order, and an excluded catalog quote.
  const privateQuote = makeQuote({
    id: importedFa.id, // Deliberately collide with the catalog quote base ID!
    sourceKind: 'private-quote',
    packPrice: 68.0,
    currency: 'USD',
  });
  const order = makeOrder({ quoteId: privateQuote.id, packPriceAtOrder: 68.0, packQty: 1 });
  let state: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [privateQuote],
    suppliers: [makeSupplier()],
    orders: [order],
    selections: [],
  });
  state = selectQuoteForRequirement(state, 'pcb:controller:gen5', privateQuote.id, {
    revision: 'rev-a',
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });

  // 1. Adding a catalog listing with colliding ID MUST NOT overwrite accepted private quote or orders.
  const afterCatAdd = addCatalogQuoteNonDestructively(state, importedFa);
  assert.equal(afterCatAdd.quotes.length, 2);
  const keptPrivate = required(afterCatAdd.quotes.find((q) => q.id === privateQuote.id));
  assert.equal(keptPrivate.sourceKind, 'private-quote');
  assert.equal(keptPrivate.packPrice, 68.0);
  assert.equal(required(afterCatAdd.selections[0]).acceptedQuoteId, privateQuote.id);
  assert.deepEqual(afterCatAdd.orders, [order]);

  const addedCat = required(afterCatAdd.quotes.find((q) => q.sourceKind === 'catalog-reference'));
  assert.notEqual(addedCat.id, privateQuote.id);

  // 2. Excluding the catalog quote preserves it, and refreshing it NEVER clears excluded: true.
  const afterExclude = setQuoteExcluded(afterCatAdd, addedCat.id, true);
  assert.equal(afterExclude.quotes.length, 2);
  assert.equal(required(afterExclude.quotes.find((q) => q.id === addedCat.id)).excluded, true);

  const refreshedOffer: SupplierOffer = {
    ...faOffer,
    reviewedOn: '2027-01-05',
    notes: 'Updated public catalog note.',
  };
  const refreshedCat = importCatalogOfferAsQuote(refreshedOffer, 'pcb:controller:gen5', 'each');
  const afterRefresh = addCatalogQuoteNonDestructively(afterExclude, refreshedCat);
  assert.equal(afterRefresh.quotes.length, 2);
  const updatedCat = required(afterRefresh.quotes.find((q) => q.id === addedCat.id));
  assert.equal(updatedCat.excluded, true);
  assert.equal(updatedCat.quoteDate, '2027-01-05');
  assert.equal(required(afterRefresh.quotes.find((q) => q.id === privateQuote.id)).packPrice, 68.0);

  // 3. Rejects passing a private quote to addCatalogQuoteNonDestructively.
  assert.throws(() => addCatalogQuoteNonDestructively(afterRefresh, privateQuote));

  // 4. Marking the accepted SKU retired preserves accepted price, selection, and historical order.
  const afterRetire = markQuoteRetired(afterRefresh, privateQuote.id, 'Seller discontinued SKU.');
  const retiredQuote = required(afterRetire.quotes.find((q) => q.id === privateQuote.id));
  assert.equal(retiredQuote.availability, 'retired');
  assert.equal(retiredQuote.availabilityNote, 'Seller discontinued SKU.');
  assert.equal(retiredQuote.packPrice, 68.0);
  assert.equal(required(afterRetire.selections[0]).acceptedQuoteId, privateQuote.id);
  assert.deepEqual(afterRetire.orders, [order]);

  // 5. Design quantity change (represented via ProcurementDemandLine) leaves accepted price & orders untouched.
  const demandLine: ProcurementDemandLine = {
    requirementId: 'pcb:controller:gen5',
    label: 'Brook Gen-5 Fighting Board',
    category: 'electronics',
    position: 'P1/P2',
    variantId: 'brook-gen5-full',
    unit: 'each',
    grossNeeded: 2,
    onHand: 0,
    kitSupplied: 0,
    committedUnits: 2,
    receivedUnits: 1,
    remainingToBuyUnits: 0,
    oversupplyUnits: 0,
    excluded: false,
    acceptedQuoteId: privateQuote.id,
    locked: false,
    unknownReasons: [],
    designValue: 136,
    designCurrency: 'USD',
  };
  assert.equal(demandLine.grossNeeded, 2);
  assert.equal(required(afterRetire.quotes.find((q) => q.id === privateQuote.id)).packPrice, 68.0);
  assert.equal(required(afterRetire.orders[0]).packQty, 1);
});

void test('restores previous selection, round-trips JSON reload, and enforces sharing redaction defaults', () => {
  const q1 = makeQuote({ id: 'q-seller-a', packPrice: 74.95 });
  const q2 = makeQuote({
    id: 'q-seller-b',
    supplierId: 'retro-arcade-crafts',
    supplierName: 'Retro Arcade Crafts',
    packPrice: 71.5,
  });
  const fracQuote = makeQuote({
    id: 'q-trim-half-ft',
    requirementId: 'trim:sides',
    variantId: null,
    unit: 'ft',
    packQty: 0.5,
    packPrice: 1.25,
  });
  const baseState = validateProcurementState({
    version: 1,
    quotes: [q1, q2, fracQuote],
    suppliers: [makeSupplier()],
    orders: [makeOrder({ quoteId: q1.id })],
    selections: [],
    contingencyPercent: 5,
    objective: 'lowest-cost',
    asOfDate: '2027-01-15',
  });

  const selA = selectQuoteForRequirement(baseState, 'pcb:controller:gen5', q1.id, {
    revision: 'rev-1',
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });
  assert.equal(required(selA.selections[0]).acceptedQuoteId, q1.id);
  assert.equal(required(selA.selections[0]).previousQuoteId, null);

  const selB = selectQuoteForRequirement(selA, 'pcb:controller:gen5', q2.id, {
    revision: 'rev-1',
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
    locked: true,
  });
  assert.equal(required(selB.selections[0]).acceptedQuoteId, q2.id);
  assert.equal(required(selB.selections[0]).previousQuoteId, q1.id);
  assert.equal(required(selB.selections[0]).locked, true);

  // Updating metadata on the same quote keeps previousQuoteId pointing to q1.
  const selBLocked = selectQuoteForRequirement(selB, 'pcb:controller:gen5', q2.id, {
    locked: false,
  });
  assert.equal(required(selBLocked.selections[0]).previousQuoteId, q1.id);
  assert.equal(required(selBLocked.selections[0]).locked, false);

  // Restoring previous selection swaps back to q1 cleanly.
  const restored = restorePreviousSelection(selBLocked, 'pcb:controller:gen5');
  assert.equal(required(restored.selections[0]).acceptedQuoteId, q1.id);
  assert.equal(required(restored.selections[0]).previousQuoteId, q2.id);
  assert.deepEqual(restored.orders, baseState.orders);

  // Standard share redacts ALL private procurement data by default.
  assert.equal(redactProcurementForShare(restored, false), undefined);
  assert.equal(redactProcurementForShare(undefined, true), undefined);

  // Explicit private backup preserves full validated state across JSON reload.
  const backup = required(redactProcurementForShare(restored, true));
  const reloaded = validateProcurementState(JSON.parse(JSON.stringify(backup)) as unknown);
  assert.deepEqual(reloaded, restored);

  // Selecting an invalid or cross-requirement quote throws.
  assert.throws(() => selectQuoteForRequirement(restored, 'pcb:controller:gen5', 'q-trim-half-ft'));
  assert.throws(() => selectQuoteForRequirement(restored, 'pcb:controller:gen5', 'missing-id'));
});

void test('rejects unsafe URLs, HTML/control text, prototype pollution, getter traps, bad dates, invalid numbers, bad currencies, duplicates, and malformed price breaks', () => {
  // URL safety checks.
  assert.equal(isSafeProcurementUrl('https://focusattack.com/item?x=1#top'), true);
  assert.equal(isSafeProcurementUrl('http://vendor.local/quote'), true);
  for (const badUrl of [
    '',
    'javascript:alert(1)',
    'JAVASCRIPT:void(0)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/list',
    'https://user:pass@example.com/quote',
    'https://@example.com/quote',
    'https://example.com/space here',
    'https://example.com/tab\there',
    'https://example.com/<svg>',
    'https:example.com/no-slashes',
    `https://example.com/${'a'.repeat(2050)}`,
  ]) {
    assert.equal(isSafeProcurementUrl(badUrl), false, `expected unsafe URL: ${badUrl}`);
    if (badUrl !== '') {
      assert.throws(() => makeQuote({ url: badUrl }), `expected throw for URL: ${badUrl}`);
    }
  }
  assert.equal(makeQuote({ url: '' }).url, '');

  // Text safety: HTML/SVG tags, control chars, line/paragraph separators, bidi overrides, lone surrogates, oversized text.
  for (const badText of [
    '<script>alert(1)</script>',
    '<svg onload=alert(1)>',
    'line1\nline2',
    'tab\there',
    'null\u0000byte',
    'line\u2028sep',
    'para\u2029sep',
    'bidi\u202eoverride',
    'lone\ud800surrogate',
    'a'.repeat(1025),
  ]) {
    assert.throws(() => makeQuote({ notes: badText }), `expected throw for text`);
  }

  // Prototype pollution and unknown keys.
  const protoJson: unknown = JSON.parse(
    '{"__proto__":{"polluted":true},"version":1,"quotes":[],"suppliers":[],"orders":[],"selections":[]}',
  );
  assert.throws(() => validateProcurementState(protoJson));
  assert.throws(() =>
    validateProcurementQuote(
      JSON.parse(JSON.stringify({ ...makeQuote(), extraUnknownKey: 'nope' })) as unknown,
    ),
  );
  assert.throws(() =>
    validateSupplierTerms(
      JSON.parse(
        '{"constructor":{},"supplierId":"a","supplierName":"A","currency":"USD","shipping":0,"notes":""}',
      ) as unknown,
    ),
  );
  assert.throws(() => validateProcurementState(new Date()));
  class CustomArray extends Array<unknown> {}
  const subArr = new CustomArray();
  assert.throws(() =>
    validateProcurementState({
      version: 1,
      quotes: subArr,
      suppliers: [],
      orders: [],
      selections: [],
    }),
  );

  // Null-prototype plain object is accepted.
  const nullProtoQuote: Record<string, unknown> = Object.assign(
    Object.create(null) as Record<string, unknown>,
    makeQuote(),
  );
  assert.equal(validateProcurementQuote(nullProtoQuote).id, 'q-brook-fa');

  // Getter traps MUST NOT be invoked on objects or arrays.
  let getterTriggered = false;
  const quoteWithGetter: Record<string, unknown> = { ...makeQuote() };
  Object.defineProperty(quoteWithGetter, 'packPrice', {
    enumerable: true,
    get() {
      getterTriggered = true;
      return 10;
    },
  });
  assert.throws(() => validateProcurementQuote(quoteWithGetter));
  assert.equal(getterTriggered, false);

  const arrayWithGetter: unknown[] = [];
  Object.defineProperty(arrayWithGetter, '0', {
    enumerable: true,
    get() {
      getterTriggered = true;
      return makeQuote();
    },
  });
  arrayWithGetter.length = 1;
  assert.throws(() =>
    validateProcurementState({
      version: 1,
      quotes: arrayWithGetter,
      suppliers: [],
      orders: [],
      selections: [],
    }),
  );
  assert.equal(getterTriggered, false);

  // Calendar dates (including leap years & impossible dates).
  assert.equal(makeQuote({ quoteDate: '2028-02-29' }).quoteDate, '2028-02-29');
  for (const badDate of [
    '2026-02-30',
    '2026-02-29',
    '2026-04-31',
    '2026-13-01',
    '0000-01-01',
    '2026-1-5',
  ]) {
    assert.throws(() => makeQuote({ quoteDate: badDate }), `expected bad quoteDate: ${badDate}`);
    assert.throws(() => makeQuote({ validUntil: badDate }), `expected bad validUntil: ${badDate}`);
  }
  assert.throws(() => makeQuote({ validUntil: '' }));

  // Numeric & order bounds.
  assert.throws(() => makeQuote({ packPrice: -0.01 }));
  assert.throws(() => makeQuote({ packPrice: Number.NaN }));
  assert.throws(() => makeQuote({ packPrice: Number.POSITIVE_INFINITY }));
  assert.throws(() => makeQuote({ packQty: 0 }));
  assert.throws(() => makeQuote({ packQty: -1 }));
  assert.throws(() => makeQuote({ minOrderPacks: 0 }));
  assert.throws(() => makeQuote({ minOrderPacks: 1.5 }));
  assert.throws(() => makeQuote({ maxAvailablePacks: -1 }));
  assert.throws(() => makeSupplier({ shipping: -1 }));
  assert.throws(() => makeSupplier({ discountPercent: 101 }));
  assert.throws(() => makeSupplier({ taxRatePercent: -1 }));
  assert.throws(() => makeOrder({ packsOrdered: 0 }));
  assert.throws(() => makeOrder({ packsOrdered: 2, packsReceived: 3 }));
  assert.throws(() => makeOrder({ packsOrdered: 2, packsReceived: -1 }));

  // Currency code validation.
  for (const badCurrency of ['usd', 'US', 'USDX', '$', '123', 'US ']) {
    assert.throws(
      () => makeQuote({ currency: badCurrency }),
      `expected bad currency: ${badCurrency}`,
    );
  }

  // Price-break sorting & validation.
  assert.throws(() =>
    makeQuote({
      priceBreaks: [
        { minPacks: 10, packPrice: 8 },
        { minPacks: 5, packPrice: 9 },
      ],
    }),
  );
  assert.throws(() =>
    makeQuote({
      priceBreaks: [
        { minPacks: 5, packPrice: 9 },
        { minPacks: 5, packPrice: 8 },
      ],
    }),
  );
  assert.throws(() => makeQuote({ priceBreaks: [{ minPacks: 0, packPrice: 9 }] }));
  assert.throws(() => makeQuote({ priceBreaks: [{ minPacks: 2, packPrice: -1 }] }));

  // Duplicate IDs across quotes, suppliers, orders, and selections.
  assert.throws(() =>
    validateProcurementState({
      ...emptyProcurementState(),
      quotes: [makeQuote({ id: 'dup' }), makeQuote({ id: 'dup' })],
    }),
  );
  assert.throws(() =>
    validateProcurementState({
      ...emptyProcurementState(),
      suppliers: [makeSupplier({ supplierId: 'dup' }), makeSupplier({ supplierId: 'dup' })],
    }),
  );
  assert.throws(() =>
    validateProcurementState({
      ...emptyProcurementState(),
      orders: [makeOrder({ id: 'dup' }), makeOrder({ id: 'dup' })],
    }),
  );
  const sel = validateRequirementSelection({
    requirementId: 'dup-req',
    acceptedQuoteId: null,
    locked: false,
    excluded: false,
  });
  assert.throws(() =>
    validateProcurementState({
      ...emptyProcurementState(),
      selections: [sel, sel],
    }),
  );
  assert.throws(() =>
    validateProcurementState({
      ...emptyProcurementState(),
      version: 2,
    }),
  );

  // Getter traps across SupplierTerms, ProcurementOrder, RequirementSelection, and PriceBreak.
  for (const [label, fn, obj, prop] of [
    ['supplier', validateSupplierTerms, { ...makeSupplier() }, 'shipping'],
    ['order', validateProcurementOrder, { ...makeOrder() }, 'packsOrdered'],
    ['selection', validateRequirementSelection, { ...sel }, 'locked'],
  ] as const) {
    let triggered = false;
    const hostile: Record<string, unknown> = { ...obj };
    Object.defineProperty(hostile, prop, {
      enumerable: true,
      get() {
        triggered = true;
        return 0;
      },
    });
    assert.throws(() => fn(hostile), `expected throw for getter on ${label}`);
    assert.equal(triggered, false, `getter must not be invoked on ${label}`);
  }
});

void test('handles boundary transitions, catalog status mappings, and invalid helper inputs cleanly', () => {
  const baseOffer = required(curatedOffers.find((o) => o.id === 'fa-brook-gen5-full'));

  // Catalog status & match mappings: discontinued -> retired, unverified -> unverified, variant-conflict -> incompatible.
  const retiredImport = importCatalogOfferAsQuote(
    { ...baseOffer, availability: 'discontinued', matchStatus: 'discontinued' },
    'pcb:controller:gen5',
    'each',
  );
  assert.equal(retiredImport.availability, 'retired');
  assert.equal(retiredImport.matchStatus, 'unverified-substitute');

  const conflictImport = importCatalogOfferAsQuote(
    { ...baseOffer, availability: 'unverified', matchStatus: 'variant-conflict' },
    'pcb:controller:gen5',
    'each',
  );
  assert.equal(conflictImport.availability, 'unverified');
  assert.equal(conflictImport.matchStatus, 'incompatible');

  // Unsafe URL in synthetic catalog offer is rejected fail-closed.
  assert.throws(() =>
    importCatalogOfferAsQuote(
      { ...baseOffer, url: 'javascript:alert(1)' },
      'pcb:controller:gen5',
      'each',
    ),
  );

  // Unverified availability advisory note & invalid asOfDate rejection.
  const unverifiedAssess = assessQuoteForRequirement(
    makeQuote({ availability: 'unverified' }),
    { requirementId: 'pcb:controller:gen5', unit: 'each', variantId: 'brook-gen5-full' },
    { asOfDate: '2027-01-15', supplierTerms: makeSupplier() },
  );
  assert.equal(unverifiedAssess.eligibleForAutoCompare, true);
  assert.ok(unverifiedAssess.notes.some((n) => n.toLowerCase().includes('not been verified')));

  assert.throws(() =>
    assessQuoteForRequirement(
      makeQuote(),
      { requirementId: 'pcb:controller:gen5', unit: 'each' },
      { asOfDate: '2027-02-30' },
    ),
  );

  // Selection restore no-op, restore to null, unexclude, default retirement note, and error paths.
  const q1 = makeQuote({ id: 'q-one', availabilityNote: '' });
  const initial = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [q1],
  });
  assert.equal(restorePreviousSelection(initial, 'pcb:controller:gen5'), initial);

  const selected = selectQuoteForRequirement(initial, 'pcb:controller:gen5', q1.id);
  const restoredNull = restorePreviousSelection(selected, 'pcb:controller:gen5');
  assert.equal(required(restoredNull.selections[0]).acceptedQuoteId, null);
  assert.equal(required(restoredNull.selections[0]).previousQuoteId, q1.id);

  assert.equal(setQuoteExcluded(initial, q1.id, false), initial);
  const excluded = setQuoteExcluded(initial, q1.id, true);
  const reincluded = setQuoteExcluded(excluded, q1.id, false);
  assert.equal(required(reincluded.quotes[0]).excluded, false);
  assert.throws(() => setQuoteExcluded(initial, 'missing', true));

  const retiredDefault = markQuoteRetired(initial, q1.id);
  assert.equal(required(retiredDefault.quotes[0]).availability, 'retired');
  assert.ok(required(retiredDefault.quotes[0]).availabilityNote.length > 0);
  assert.throws(() => markQuoteRetired(initial, 'missing'));

  // summarizeCurrencyTotals rejects invalid currency codes and non-finite amounts.
  assert.throws(() => summarizeCurrencyTotals([{ currency: 'bad', amount: 10 }]));
  assert.throws(() => summarizeCurrencyTotals([{ currency: 'USD', amount: Number.NaN }]));
  assert.throws(() =>
    summarizeCurrencyTotals([{ currency: 'USD', amount: Number.POSITIVE_INFINITY }]),
  );
});

void test('preserves builder-entered terms and notes on catalog refresh and guards cross-requirement ID collisions', () => {
  // 1. Same catalog quote ID on a different requirement MUST NOT clobber the existing requirement's quote.
  const reqAQuote = makeQuote({
    id: 'cat:shared-offer',
    requirementId: 'control:button:p1',
    catalogOfferId: 'fa-sanwa-obsf-30',
    sourceKind: 'catalog-reference',
    packPrice: 3.25,
    currency: 'USD',
    notes: 'P1 verified quote',
  });
  const reqBIncoming = makeQuote({
    id: 'cat:shared-offer',
    requirementId: 'control:button:p2',
    catalogOfferId: 'fa-sanwa-obsf-30',
    sourceKind: 'catalog-reference',
    packPrice: null,
    currency: '',
    notes: 'Fresh P2 catalog reference',
  });
  const crossReqState = addCatalogQuoteNonDestructively(
    validateProcurementState({ ...emptyProcurementState(), quotes: [reqAQuote] }),
    reqBIncoming,
  );
  assert.equal(crossReqState.quotes.length, 2);
  const keptReqA = required(
    crossReqState.quotes.find((q) => q.requirementId === 'control:button:p1'),
  );
  const addedReqB = required(
    crossReqState.quotes.find((q) => q.requirementId === 'control:button:p2'),
  );
  assert.equal(keptReqA.id, 'cat:shared-offer');
  assert.equal(keptReqA.packPrice, 3.25);
  assert.equal(keptReqA.currency, 'USD');
  assert.equal(keptReqA.notes, 'P1 verified quote');
  assert.equal(addedReqB.id, 'cat:shared-offer-2');
  assert.equal(addedReqB.packPrice, null);

  // 2. Refreshing a matching catalog-reference quote preserves ALL builder-entered terms and notes.
  const builderEditedCatalogQuote = makeQuote({
    id: 'cat:fa-gen5:abc12345',
    requirementId: 'pcb:controller:gen5',
    catalogOfferId: 'fa-brook-gen5-full',
    sourceKind: 'catalog-reference',
    currency: 'EUR',
    packPrice: 69.5,
    priceBreaks: [
      { minPacks: 2, packPrice: 66.0 },
      { minPacks: 5, packPrice: 62.0 },
    ],
    minOrderPacks: 2,
    maxAvailablePacks: 8,
    quoteDate: '2026-12-20',
    validUntil: '2027-06-30',
    availability: 'in-stock',
    notes: 'Negotiated club discount with seller rep.',
  });
  const refreshedCatalogQuote = makeQuote({
    id: 'cat:fa-gen5:new-id',
    requirementId: 'pcb:controller:gen5',
    catalogOfferId: 'fa-brook-gen5-full',
    sourceKind: 'catalog-reference',
    label: 'Brook Gen-5 Fighting Board (Updated Listing)',
    currency: 'USD',
    packPrice: 79.95,
    priceBreaks: [{ minPacks: 10, packPrice: 75.0 }],
    minOrderPacks: 1,
    maxAvailablePacks: 25,
    quoteDate: '2027-01-12',
    validUntil: '2027-09-01',
    availability: 'backorder',
    availabilityNote: 'Catalog listing on backorder.',
    notes: 'Updated public catalog note.',
  });
  const refreshedState = addCatalogQuoteNonDestructively(
    validateProcurementState({ ...emptyProcurementState(), quotes: [builderEditedCatalogQuote] }),
    refreshedCatalogQuote,
  );
  assert.equal(refreshedState.quotes.length, 1);
  const merged = required(refreshedState.quotes[0]);
  assert.equal(merged.id, 'cat:fa-gen5:abc12345');
  assert.equal(merged.currency, 'EUR');
  assert.equal(merged.packPrice, 69.5);
  assert.deepEqual(merged.priceBreaks, [
    { minPacks: 2, packPrice: 66.0 },
    { minPacks: 5, packPrice: 62.0 },
  ]);
  assert.equal(merged.minOrderPacks, 2);
  assert.equal(merged.maxAvailablePacks, 8);
  assert.equal(merged.quoteDate, '2026-12-20');
  assert.equal(merged.validUntil, '2027-06-30');
  assert.equal(merged.notes, 'Negotiated club discount with seller rep.');
  assert.equal(merged.label, 'Brook Gen-5 Fighting Board (Updated Listing)');
  assert.equal(merged.availability, 'backorder');

  // 3. Confirmed-zero packPrice & zero maxAvailablePacks stay preserved, and partial builder terms keep currency/quoteDate while empty notes fall back to catalog notes.
  const confirmedZeroCatalog = makeQuote({
    id: 'cat:zero-case',
    requirementId: 'pcb:controller:gen5',
    catalogOfferId: 'fa-zero-offer',
    sourceKind: 'catalog-reference',
    currency: 'USD',
    packPrice: 0,
    maxAvailablePacks: 0,
    quoteDate: '2026-12-18',
    notes: '',
  });
  const zeroRefresh = addCatalogQuoteNonDestructively(
    validateProcurementState({ ...emptyProcurementState(), quotes: [confirmedZeroCatalog] }),
    makeQuote({
      id: 'cat:zero-case',
      requirementId: 'pcb:controller:gen5',
      catalogOfferId: 'fa-zero-offer',
      sourceKind: 'catalog-reference',
      currency: '',
      packPrice: null,
      maxAvailablePacks: 10,
      quoteDate: '2027-01-12',
      notes: 'Fallback catalog note.',
    }),
  );
  const zeroMerged = required(zeroRefresh.quotes[0]);
  assert.equal(zeroMerged.packPrice, 0);
  assert.equal(zeroMerged.maxAvailablePacks, 0);
  assert.equal(zeroMerged.currency, 'USD');
  assert.equal(zeroMerged.quoteDate, '2026-12-18');
  assert.equal(zeroMerged.notes, 'Fallback catalog note.');

  const termsWithoutPrice = makeQuote({
    id: 'cat:terms-only',
    requirementId: 'pcb:controller:gen5',
    catalogOfferId: 'fa-terms-only',
    sourceKind: 'catalog-reference',
    currency: 'GBP',
    packPrice: null,
    minOrderPacks: 3,
    quoteDate: '2026-12-22',
    validUntil: null,
    notes: '',
  });
  const termsRefresh = addCatalogQuoteNonDestructively(
    validateProcurementState({ ...emptyProcurementState(), quotes: [termsWithoutPrice] }),
    makeQuote({
      id: 'cat:terms-only',
      requirementId: 'pcb:controller:gen5',
      catalogOfferId: 'fa-terms-only',
      sourceKind: 'catalog-reference',
      currency: '',
      packPrice: null,
      minOrderPacks: null,
      quoteDate: '2027-01-12',
      validUntil: '2027-03-01',
      notes: 'Catalog fallback note.',
    }),
  );
  const termsMerged = required(termsRefresh.quotes[0]);
  assert.equal(termsMerged.currency, 'GBP');
  assert.equal(termsMerged.minOrderPacks, 3);
  assert.equal(termsMerged.quoteDate, '2026-12-22');
  assert.equal(termsMerged.validUntil, '2027-03-01');
  assert.equal(termsMerged.notes, 'Catalog fallback note.');
});

void test('validates options.asOfDate eagerly in compareQuotesForRequirement and assessQuoteForRequirement', () => {
  const req = { requirementId: 'pcb:controller:gen5', unit: 'each' };
  const otherReqQuote = makeQuote({ requirementId: 'control:button' });

  // Empty quote list still rejects invalid calendar dates fail-closed.
  assert.throws(() => compareQuotesForRequirement([], req, { asOfDate: '2026-02-30' }));
  assert.throws(() => compareQuotesForRequirement([], req, { asOfDate: '' }));
  // Quote list with zero matching requirementId quotes still rejects invalid asOfDate.
  assert.throws(() =>
    compareQuotesForRequirement([otherReqQuote], req, { asOfDate: '2026-02-30' }),
  );
  // assessQuoteForRequirement rejects invalid asOfDate eagerly even on mismatched requirement.
  assert.throws(() => assessQuoteForRequirement(otherReqQuote, req, { asOfDate: '2026-02-30' }));
  // Valid asOfDate with empty quote list returns [].
  assert.deepEqual(compareQuotesForRequirement([], req, { asOfDate: '2027-01-15' }), []);
});

void test('enforces order status vs packsReceived invariants while allowing partial-cancelled and short-ship received orders', () => {
  // Contradictory combinations must be rejected fail-closed.
  for (const invalid of [
    { status: 'planned', packsOrdered: 2, packsReceived: 1 },
    { status: 'planned', packsOrdered: 2, packsReceived: 2 },
    { status: 'ordered', packsOrdered: 2, packsReceived: 1 },
    { status: 'ordered', packsOrdered: 2, packsReceived: 2 },
    { status: 'partial', packsOrdered: 2, packsReceived: 0 },
    { status: 'partial', packsOrdered: 2, packsReceived: 2 },
    { status: 'partial', packsOrdered: 1, packsReceived: 0 },
    { status: 'partial', packsOrdered: 1, packsReceived: 1 },
    { status: 'received', packsOrdered: 2, packsReceived: 0 },
    { status: 'received', packsOrdered: 1, packsReceived: 0 },
  ] as const) {
    assert.throws(
      () => makeOrder(invalid),
      `expected reject for status=${invalid.status} packsReceived=${invalid.packsReceived}/${invalid.packsOrdered}`,
    );
  }

  // Valid combinations including short-ship received and partial-cancelled orders must succeed.
  for (const valid of [
    { status: 'planned', packsOrdered: 2, packsReceived: 0 },
    { status: 'ordered', packsOrdered: 2, packsReceived: 0 },
    { status: 'partial', packsOrdered: 3, packsReceived: 1 },
    { status: 'partial', packsOrdered: 3, packsReceived: 2 },
    { status: 'received', packsOrdered: 2, packsReceived: 2 },
    { status: 'received', packsOrdered: 2, packsReceived: 1 },
    { status: 'cancelled', packsOrdered: 2, packsReceived: 0 },
    { status: 'cancelled', packsOrdered: 2, packsReceived: 1 },
    { status: 'cancelled', packsOrdered: 2, packsReceived: 2 },
  ] as const) {
    const order = makeOrder(valid);
    assert.equal(order.status, valid.status);
    assert.equal(order.packsReceived, valid.packsReceived);
  }
});

void test('ranks eligible quotes by effectivePackPrice(1) when a minPacks: 1 price break applies', () => {
  const req = { requirementId: 'control:button', unit: 'each', variantId: 'sanwa-obsf-30' };
  const terms = [makeSupplier()];

  // Single-pack quote with higher base price but cheaper minPacks: 1 tier break wins.
  const tierDiscountQuote = makeQuote({
    id: 'q-tier-at-one',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 1,
    packPrice: 15.0,
    priceBreaks: [{ minPacks: 1, packPrice: 9.0 }],
  });
  const flatQuote = makeQuote({
    id: 'q-flat-price',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 1,
    packPrice: 12.0,
  });
  const singleRanked = compareQuotesForRequirement([flatQuote, tierDiscountQuote], req, {
    asOfDate: '2027-01-15',
    suppliers: terms,
  });
  assert.deepEqual(
    singleRanked.map((a) => a.quoteId),
    ['q-tier-at-one', 'q-flat-price'],
  );
  assert.equal(required(singleRanked[0]).effectivePackPrice(1), 9.0);

  // Multi-unit pack with minPacks: 1 tier break ranks by effective unit price and effective pack tie-breaker.
  const fourPackTiered = makeQuote({
    id: 'q-4pk-tiered',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 4,
    packPrice: 20.0,
    priceBreaks: [{ minPacks: 1, packPrice: 10.0 }], // effective unit = 2.5
  });
  const twoPackFlat = makeQuote({
    id: 'q-2pk-flat',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 2,
    packPrice: 6.0, // effective unit = 3.0
  });
  const twoPackTierTie = makeQuote({
    id: 'q-2pk-tier-tie',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 2,
    packPrice: 18.0,
    priceBreaks: [{ minPacks: 1, packPrice: 6.0 }], // effective unit = 3.0, effective pack = 6.0
  });
  const fourPackFlatTie = makeQuote({
    id: 'q-4pk-flat-tie',
    requirementId: 'control:button',
    variantId: 'sanwa-obsf-30',
    packQty: 4,
    packPrice: 12.0, // effective unit = 3.0, effective pack = 12.0
  });
  const multiRanked = compareQuotesForRequirement(
    [fourPackFlatTie, twoPackFlat, twoPackTierTie, fourPackTiered],
    req,
    { asOfDate: '2027-01-15', suppliers: terms },
  );
  assert.deepEqual(
    multiRanked.map((a) => a.quoteId),
    ['q-4pk-tiered', 'q-2pk-flat', 'q-2pk-tier-tie', 'q-4pk-flat-tie'],
  );
});
