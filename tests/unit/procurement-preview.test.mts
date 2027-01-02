import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  buildArtArchive,
  readArtZip,
  stageArtArchive,
} from '../../.build/editor/editor/art-archive.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { catalog, partIdentity } from '../../.build/editor/editor/build-parts.mjs';
import { publicCopy, sharedProject } from '../../.build/editor/editor/build-privacy.mjs';
import {
  emptyRecords,
  shareRecords,
  validateRecords,
} from '../../.build/editor/editor/build-records.mjs';
import { previewSummary, projectSummary } from '../../.build/editor/editor/build-transfer.mjs';
import {
  addItem,
  emptyBudget,
  estimate,
  updateLine,
} from '../../.build/editor/editor/cost-model.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { createCatalogEncoder } from '../../.build/editor/editor/encoder-profiles.mjs';
import {
  americanFightStick,
  japaneseFightStick,
} from '../../.build/editor/editor/fightstick-references.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { compareProcurementBaskets } from '../../.build/editor/editor/procurement-baskets.mjs';
import {
  deriveProcurementDemand,
  recordOrder,
  recordOrderReceipt,
} from '../../.build/editor/editor/procurement-demand.mjs';
import {
  emptyProcurementState,
  markQuoteRetired,
  selectQuoteForRequirement,
  validateProcurementQuote,
  validateProcurementState,
  validateSupplierTerms,
  type ProcurementQuote,
  type ProcurementState,
  type SupplierTerms,
} from '../../.build/editor/editor/procurement-model.mjs';
import {
  NON_AUTOMATED_DISCLOSURE,
  applyBasketToState,
  applyProcurementPlan,
  computeDemandRevision,
  previewProcurementPlan,
  refreshProcurementSnapshots,
} from '../../.build/editor/editor/procurement-preview.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { linkWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { emptyWiring, wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { required } from '../tooling-helpers.mts';

function makeQuote(
  overrides: Partial<ProcurementQuote> & { id: string; requirementId: string },
): ProcurementQuote {
  return validateProcurementQuote({
    sourceKind: 'private-quote',
    supplierId: 'seller-a',
    supplierName: 'Seller A',
    sku: 'SKU-A',
    label: 'Brook Gen-5 Fighting Board',
    url: 'https://seller-a.example/gen5',
    unit: 'each',
    packQty: 1,
    currency: 'USD',
    packPrice: 65,
    quoteDate: '2026-12-20',
    availability: 'in-stock',
    availabilityNote: '',
    matchStatus: 'exact-match',
    excluded: false,
    notes: 'Private quote note',
    ...overrides,
  });
}

function makeTerms(
  overrides: Partial<SupplierTerms> & { supplierId: string; supplierName: string },
): SupplierTerms {
  return validateSupplierTerms({
    currency: 'USD',
    shipping: 10,
    notes: 'Private supplier note',
    ...overrides,
  });
}

async function twinDockWithEncoders(): Promise<ArtProject> {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const base: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
  const dockPanels = wirePanels(base).filter((p) => p.id.startsWith('dock:'));
  assert.equal(dockPanels.length, 2);

  const b1 = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-p1',
    player: 'Player 1',
    meta: { variantId: 'brook-gen5-full', harnessIds: ['brook-fighting-board-cable'] },
  });
  const b2 = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-p2',
    player: 'Player 2',
    meta: { variantId: 'brook-gen5-full', harnessIds: ['brook-fighting-board-cable'] },
  });
  b1.mount = {
    panel: required(dockPanels[0]).id,
    placement: 'board-p1',
    device: 'usb-p1',
    revision: '00000001',
  };
  b2.mount = {
    panel: required(dockPanels[1]).id,
    placement: 'board-p2',
    device: 'usb-p2',
    revision: '00000002',
  };

  return validateProject({
    ...base,
    wiring: { ...emptyWiring(), boards: [b1, b2] },
  });
}

void test('same-part seller switch on P2 Brook Gen-5 updates purchasing details only and leaves P1 completely untouched', async () => {
  const project = await twinDockWithEncoders();
  const baseDemand = deriveProcurementDemand(project);

  const qP1 = makeQuote({
    id: 'q-p1-a',
    requirementId: 'wiring:board:enc-p1',
    variantId: 'brook-gen5-full',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    packPrice: 69.95,
  });
  const qP2SellerA = makeQuote({
    id: 'q-p2-a',
    requirementId: 'wiring:board:enc-p2',
    variantId: 'brook-gen5-full',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    packPrice: 69.95,
  });
  const qP2SellerB = makeQuote({
    id: 'q-p2-b',
    requirementId: 'wiring:board:enc-p2',
    variantId: 'brook-gen5-full',
    supplierId: 'arcade-shock',
    supplierName: 'Arcade Shock',
    sku: 'AS-GEN5',
    url: 'https://arcadeshock.example/gen5',
    packPrice: 62.0,
  });

  let baseline: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qP1, qP2SellerA, qP2SellerB],
    suppliers: [
      makeTerms({ supplierId: 'focus-attack', supplierName: 'Focus Attack', shipping: 12 }),
      makeTerms({ supplierId: 'arcade-shock', supplierName: 'Arcade Shock', shipping: 8 }),
    ],
  });
  baseline = selectQuoteForRequirement(baseline, 'wiring:board:enc-p1', 'q-p1-a', {
    revision: baseDemand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
    locked: true,
  });
  baseline = selectQuoteForRequirement(baseline, 'wiring:board:enc-p2', 'q-p2-a', {
    revision: baseDemand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });
  baseline = recordOrder(baseline, {
    id: 'ord-p1',
    requirementId: 'wiring:board:enc-p1',
    quoteId: 'q-p1-a',
    packsOrdered: 1,
    status: 'ordered',
    orderedOn: '2026-12-21',
  });

  const live: ArtProject = {
    ...project,
    records: { ...emptyRecords(), procurement: baseline },
  };
  const beforeSnapshot = structuredClone(live);

  // Switch ONLY P2 to Seller B (same exact variantId: brook-gen5-full).
  const proposed = selectQuoteForRequirement(baseline, 'wiring:board:enc-p2', 'q-p2-b', {
    revision: baseDemand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });

  const expectedRev = computeDemandRevision(deriveProcurementDemand(live, baseline));
  const preview = previewProcurementPlan(live, proposed, { expectedDemandRevision: expectedRev });

  // Preview must NOT mutate live project.
  assert.deepEqual(live, beforeSnapshot);
  assert.equal(preview.blocked, false);
  assert.equal(preview.stale, false);
  assert.equal(preview.canApply, true);
  assert.equal(preview.hasChanges, true);
  assert.equal(preview.changedLines.length, 1);

  const p2Diff = required(preview.changedLines[0]);
  assert.equal(p2Diff.requirementId, 'wiring:board:enc-p2');
  assert.equal(p2Diff.changeKind, 'seller-switch');
  assert.equal(p2Diff.hardwareSubstitution, false);
  assert.equal(p2Diff.blocked, false);
  assert.equal(p2Diff.beforeSupplier, 'Focus Attack');
  assert.equal(p2Diff.afterSupplier, 'Arcade Shock');
  assert.equal(p2Diff.beforeSpend, 69.95);
  assert.equal(p2Diff.afterSpend, 62.0);

  // Affected positions include P2 only; P1 is untouched.
  assert.deepEqual(preview.affectedPositions, ['Carried by Dock · Player 2']);
  assert.ok(preview.untouchedSiblingPositions.includes('Carried by Dock · Player 1'));

  // Delivered cost delta: before = Focus Attack ($69.95 + $12 = $81.95; P1 already ordered so 0 remaining);
  // after = Arcade Shock ($62.00 + $8 = $70.00) -> delta = -$11.95!
  assert.deepEqual(preview.costDeltaByCurrency, [
    { currency: 'USD', beforeAmount: 81.95, afterAmount: 70.0, delta: -11.95 },
  ]);
  assert.deepEqual(preview.merchandiseDeltaByCurrency, [
    { currency: 'USD', beforeAmount: 69.95, afterAmount: 62.0, delta: -7.95 },
  ]);
  assert.equal(preview.perOrderCharges.length, 2);

  // Apply commits cleanly without mutating live input, geometry, wiring, or P1.
  const applied = applyProcurementPlan(live, proposed, { expectedDemandRevision: expectedRev });
  assert.equal(applied.applied, true);
  assert.equal(applied.disclosure, NON_AUTOMATED_DISCLOSURE);
  assert.deepEqual(live, beforeSnapshot);
  assert.equal(applied.project.design, live.design);
  assert.equal(applied.project.cabinet, live.cabinet);
  assert.equal(applied.project.wiring, live.wiring);
  assert.equal(
    applied.project.records?.procurement?.selections.find(
      (s) => s.requirementId === 'wiring:board:enc-p1',
    )?.acceptedQuoteId,
    'q-p1-a',
  );
  assert.equal(
    applied.project.records?.procurement?.selections.find(
      (s) => s.requirementId === 'wiring:board:enc-p2',
    )?.acceptedQuoteId,
    'q-p2-b',
  );
  // Order status and count never altered by applying a shopping plan.
  assert.deepEqual(applied.project.records?.procurement?.orders, baseline.orders);
});

void test('proposed switch from Brook Gen-5 Full to Brook Gen-5 Mini surfaces #716/#772 conflicts and blocks silent hardware mutation', async () => {
  const project = await twinDockWithEncoders();
  const baseDemand = deriveProcurementDemand(project);

  for (const miniVariantId of ['brook-gen5-mini', 'brook-gen-5-mini'] as const) {
    const qFull = makeQuote({
      id: 'q-p2-full',
      requirementId: 'wiring:board:enc-p2',
      variantId: 'brook-gen5-full',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      packPrice: 69.95,
    });
    const qMini = makeQuote({
      id: 'q-p2-mini',
      requirementId: 'wiring:board:enc-p2',
      variantId: miniVariantId,
      supplierId: 'budget-shop',
      supplierName: 'Budget Shop',
      label: 'Brook Gen-5 Mini Fighting Board (solder pads)',
      packPrice: 44.0,
    });

    const baseline = selectQuoteForRequirement(
      validateProcurementState({ ...emptyProcurementState(), quotes: [qFull, qMini] }),
      'wiring:board:enc-p2',
      'q-p2-full',
      {
        revision: baseDemand.revision,
        unit: 'each',
        qty: 1,
        variantId: 'brook-gen5-full',
      },
    );
    const live: ArtProject = { ...project, records: { ...emptyRecords(), procurement: baseline } };
    const proposed = selectQuoteForRequirement(baseline, 'wiring:board:enc-p2', 'q-p2-mini', {
      revision: baseDemand.revision,
      unit: 'each',
      qty: 1,
      variantId: 'brook-gen5-full',
    });

    const preview = previewProcurementPlan(live, proposed);
    assert.equal(preview.blocked, true, miniVariantId);
    assert.equal(preview.canApply, false, miniVariantId);

    const diff = required(
      preview.changedLines.find((d) => d.requirementId === 'wiring:board:enc-p2'),
    );
    assert.equal(diff.changeKind, 'hardware-substitution');
    assert.equal(diff.hardwareSubstitution, true);
    assert.equal(diff.blocked, true);
    assert.ok(
      diff.hardwareDifferences.some((m) => /full-size.*mini|solder pads|20-pin/i.test(m)),
      'Expected form-factor / header differences',
    );
    assert.ok(
      diff.harnessFindings.some((m) =>
        /MINI_BREAKOUT_REQUIRED|20-pin|brook-fighting-board-cable/i.test(m),
      ),
      'Expected #772 harness breakout/header conflict',
    );
    assert.ok(diff.compatibilityFindings.length > 0, 'Expected #716/#772 compatibility findings');
    assert.match(diff.recommendedWorkflow ?? '', /Encoder & Harness Studio/);
    assert.ok(preview.untouchedSiblingPositions.includes('Carried by Dock · Player 1'));

    assert.throws(() => applyProcurementPlan(live, proposed), /Cannot apply shopping plan/);
  }
});

void test('incompatible .110" vs .187" switch/harness connectors are blocked in preview and apply', async () => {
  const baseProject = await twinDockWithEncoders();
  // Twin dock has brook-fighting-board-cable (.110" QDs) attached on encoders.
  const q187On110Harness = makeQuote({
    id: 'q-btn-187',
    requirementId: 'control:button',
    variantId: 'il-psl-l-d44x-187',
    label: 'IL PSL-L Pushbutton (.187" D44X microswitch)',
    packQty: 1,
    packPrice: 2.5,
  });
  const baseState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [q187On110Harness],
  });
  const proposed187 = selectQuoteForRequirement(baseState, 'control:button', 'q-btn-187');
  const preview1 = previewProcurementPlan(baseProject, proposed187);
  assert.equal(preview1.blocked, true);
  assert.equal(preview1.canApply, false);
  assert.ok(
    preview1.harnessFindings.some((m) => /\.110.*\.187|\.187.*\.110/i.test(m)),
    'Expected .110 vs .187 terminal conflict',
  );
  assert.throws(() => applyProcurementPlan(baseProject, proposed187), /Cannot apply shopping plan/);

  // Vice versa: explicit .187" requirement on American Fight Stick proposed with a .110" quote.
  const usDesign = americanFightStick();
  for (const part of usDesign.parts) {
    if (part.kind === 'button') part.catalogVariantId = 'il-psl-l-d44x-187';
  }
  const project187: ArtProject = {
    version: 1,
    design: usDesign,
    artwork: emptyArtwork(),
  };
  const demand187 = deriveProcurementDemand(project187);
  const btnLine = required(demand187.lines.find((l) => l.variantId === 'il-psl-l-d44x-187'));
  const q110 = makeQuote({
    id: 'q-btn-110',
    requirementId: btnLine.requirementId,
    variantId: 'sanwa-obsf-30-110',
    label: 'Sanwa OBSF-30 (.110" QD)',
    packQty: 1,
    packPrice: 2.25,
  });
  const proposed110 = selectQuoteForRequirement(
    validateProcurementState({ ...emptyProcurementState(), quotes: [q110] }),
    btnLine.requirementId,
    'q-btn-110',
  );
  const preview2 = previewProcurementPlan(project187, proposed110);
  assert.equal(preview2.blocked, true);
  assert.equal(preview2.canApply, false);
  assert.ok(preview2.hardwareDifferences.some((m) => /\.187.*\.110/i.test(m)));
});

void test('locked selections resist basket overwrite and require explicit unlock before changing', async () => {
  const project = await twinDockWithEncoders();
  const demand = deriveProcurementDemand(project);

  const qP1A = makeQuote({
    id: 'q-p1-a',
    requirementId: 'wiring:board:enc-p1',
    variantId: 'brook-gen5-full',
    supplierId: 'seller-a',
    supplierName: 'Seller A',
    packPrice: 70,
  });
  const qP1B = makeQuote({
    id: 'q-p1-b',
    requirementId: 'wiring:board:enc-p1',
    variantId: 'brook-gen5-full',
    supplierId: 'seller-b',
    supplierName: 'Seller B',
    packPrice: 55,
  });
  const qP2B = makeQuote({
    id: 'q-p2-b',
    requirementId: 'wiring:board:enc-p2',
    variantId: 'brook-gen5-full',
    supplierId: 'seller-b',
    supplierName: 'Seller B',
    packPrice: 55,
  });

  let state = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qP1A, qP1B, qP2B],
    suppliers: [
      makeTerms({ supplierId: 'seller-a', supplierName: 'Seller A', shipping: 10 }),
      makeTerms({ supplierId: 'seller-b', supplierName: 'Seller B', shipping: 8 }),
    ],
  });
  state = selectQuoteForRequirement(state, 'wiring:board:enc-p1', 'q-p1-a', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
    locked: true,
  });
  const live: ArtProject = { ...project, records: { ...emptyRecords(), procurement: state } };

  // Staging a basket where seller-b is cheaper must keep locked P1 on q-p1-a!
  const subsetDemand = demand.lines.filter((l) => l.requirementId.startsWith('wiring:board:'));
  const unpinnedReport = compareProcurementBaskets(subsetDemand, { ...state, selections: [] });
  const cheapBasket = required(unpinnedReport.recommended);
  const staged = applyBasketToState(state, cheapBasket, demand);
  assert.equal(
    staged.selections.find((s) => s.requirementId === 'wiring:board:enc-p1')?.acceptedQuoteId,
    'q-p1-a',
  );
  assert.equal(
    staged.selections.find((s) => s.requirementId === 'wiring:board:enc-p2')?.acceptedQuoteId,
    'q-p2-b',
  );

  // Trying to overwrite locked P1 without explicit unlock must block!
  const forcedOverwrite = selectQuoteForRequirement(state, 'wiring:board:enc-p1', 'q-p1-b', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
    locked: false,
  });
  const blockedPreview = previewProcurementPlan(live, forcedOverwrite);
  assert.equal(blockedPreview.blocked, true);
  assert.equal(blockedPreview.canApply, false);
  assert.equal(blockedPreview.lockConflicts.length, 1);
  assert.equal(blockedPreview.lockConflicts[0]?.requirementId, 'wiring:board:enc-p1');
  assert.throws(() => applyProcurementPlan(live, forcedOverwrite), /Locked selection/);

  // Explicitly unlocking allows applying the change cleanly!
  const unlockedPreview = previewProcurementPlan(live, forcedOverwrite, {
    unlockedRequirementIds: ['wiring:board:enc-p1'],
  });
  assert.equal(unlockedPreview.blocked, false);
  assert.equal(unlockedPreview.canApply, true);
  const applied = applyProcurementPlan(live, forcedOverwrite, {
    unlockedRequirementIds: ['wiring:board:enc-p1'],
  });
  assert.equal(
    applied.project.records?.procurement?.selections.find(
      (s) => s.requirementId === 'wiring:board:enc-p1',
    )?.acceptedQuoteId,
    'q-p1-b',
  );
});

void test('stale plan detection catches changed quantities and retired/expired offers and supports clean recovery', async () => {
  const project = await twinDockWithEncoders();
  const baseDemand = deriveProcurementDemand(project);
  const q1 = makeQuote({
    id: 'q-btn-1',
    requirementId: 'control:button',
    supplierId: 'seller-a',
    supplierName: 'Seller A',
    label: 'Action buttons (.110")',
    packQty: 4,
    packPrice: 10,
    validUntil: '2026-12-31',
  });
  const q2 = makeQuote({
    id: 'q-btn-2',
    requirementId: 'control:button',
    supplierId: 'seller-b',
    supplierName: 'Seller B',
    label: 'Action buttons (.110")',
    packQty: 4,
    packPrice: 11,
    validUntil: '2027-06-30',
  });

  const baseState = selectQuoteForRequirement(
    validateProcurementState({
      ...emptyProcurementState(),
      quotes: [q1, q2],
      suppliers: [
        makeTerms({ supplierId: 'seller-a', supplierName: 'Seller A', shipping: 5 }),
        makeTerms({ supplierId: 'seller-b', supplierName: 'Seller B', shipping: 5 }),
      ],
    }),
    'control:button',
    'q-btn-1',
    { revision: baseDemand.revision, unit: 'each', qty: 12, variantId: null },
  );
  const live: ArtProject = { ...project, records: { ...emptyRecords(), procurement: baseState } };
  const revBefore = computeDemandRevision(deriveProcurementDemand(live, baseState));

  // 1. Concurrent budget quantity change invalidates expectedDemandRevision & acceptedQty.
  const btnBudgetLine = required(
    deriveProcurementDemand(live, baseState).lines.find(
      (l) => l.requirementId === 'control:button',
    ),
  );
  assert.equal(btnBudgetLine.grossNeeded, 12);
  const changedBudget = addItem(
    emptyBudget(),
    {
      id: 'custom-extra',
      name: 'Extra switch',
      unit: 'each',
      quantity: 2,
      category: 'hardware',
      source: 'Custom',
    },
    costRevision(live),
  );
  const realBtnLine = required(
    estimate(changedBudget, costItems(live, 'combined'), costRevision(live)).lines.find(
      (l) => l.id === 'control:button',
    ),
  );
  const mutatedQtyProject: ArtProject = {
    ...live,
    budget: updateLine(changedBudget, realBtnLine, { quantity: 16 }),
  };

  const staleQtyPreview = previewProcurementPlan(mutatedQtyProject, baseState, {
    expectedDemandRevision: revBefore,
  });
  assert.equal(staleQtyPreview.stale, true);
  assert.equal(staleQtyPreview.canApply, false);
  assert.ok(staleQtyPreview.outdatedAssumptions.some((a) => a.kind === 'demand-revision'));
  assert.ok(staleQtyPreview.outdatedAssumptions.some((a) => a.kind === 'quantity-changed'));
  assert.throws(
    () => applyProcurementPlan(mutatedQtyProject, baseState, { expectedDemandRevision: revBefore }),
    /Cannot apply shopping plan/,
  );

  // Recovery after quantity change: refresh baseline revision & snapshots!
  const freshDemand = deriveProcurementDemand(mutatedQtyProject, baseState);
  const refreshedState = refreshProcurementSnapshots(baseState, freshDemand);
  const freshRev = computeDemandRevision(freshDemand);
  const recoveredQty = previewProcurementPlan(mutatedQtyProject, refreshedState, {
    expectedDemandRevision: freshRev,
  });
  assert.equal(recoveredQty.stale, false);
  assert.equal(recoveredQty.canApply, true);

  // 2. Retired offer cannot be silently counted!
  const retiredState = markQuoteRetired(baseState, 'q-btn-1', 'Discontinued by seller');
  const retiredPreview = previewProcurementPlan(live, retiredState, { asOfDate: '2026-12-25' });
  assert.equal(retiredPreview.stale, true);
  assert.equal(retiredPreview.canApply, false);
  assert.ok(retiredPreview.outdatedAssumptions.some((a) => a.kind === 'quote-retired'));

  // 3. Expired offer cannot be silently counted!
  const expiredPreview = previewProcurementPlan(live, baseState, { asOfDate: '2027-01-15' });
  assert.equal(expiredPreview.stale, true);
  assert.equal(expiredPreview.canApply, false);
  assert.ok(expiredPreview.outdatedAssumptions.some((a) => a.kind === 'quote-expired'));

  // Recovery from retired/expired offer: switch to current valid quote q-btn-2!
  const recoveredOfferState = selectQuoteForRequirement(retiredState, 'control:button', 'q-btn-2', {
    revision: baseDemand.revision,
    unit: 'each',
    qty: 12,
    variantId: null,
  });
  const recoveredOfferPreview = previewProcurementPlan(live, recoveredOfferState, {
    asOfDate: '2027-01-15',
  });
  assert.equal(recoveredOfferPreview.stale, false);
  assert.equal(recoveredOfferPreview.canApply, true);
});

void test('apply preserves orders, installation records, service history, geometry, and enforces privacy & ZIP/JSON round-trip', async () => {
  const base = await twinDockWithEncoders();
  const cabinet = required(base.cabinet);
  const { doc, digest } = await cabinetSnapshot(cabinet);
  const workshop = required(await linkWorkshop(doc, { record: newWorkshop(doc, digest) }));
  const part = partIdentity(required(catalog(base).parts[0]));

  let proc = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [
      makeQuote({
        id: 'q-p2-a',
        requirementId: 'wiring:board:enc-p2',
        variantId: 'brook-gen5-full',
        supplierId: 'seller-a',
        supplierName: 'Seller A',
        packPrice: 68,
        notes: 'SECRET_QUOTE_NOTE_XYZ',
      }),
      makeQuote({
        id: 'q-p2-b',
        requirementId: 'wiring:board:enc-p2',
        variantId: 'brook-gen5-full',
        supplierId: 'seller-b',
        supplierName: 'Seller B',
        packPrice: 61,
        notes: 'SECRET_QUOTE_NOTE_B',
      }),
    ],
    suppliers: [
      makeTerms({
        supplierId: 'seller-a',
        supplierName: 'Seller A',
        shipping: 10,
        notes: 'SECRET_SUPPLIER_NOTE',
      }),
      makeTerms({
        supplierId: 'seller-b',
        supplierName: 'Seller B',
        shipping: 7,
        notes: 'SECRET_SUPPLIER_NOTE_B',
      }),
    ],
  });
  proc = recordOrder(proc, {
    id: 'ord-existing',
    requirementId: 'wiring:board:enc-p1',
    supplierId: 'seller-a',
    supplierName: 'Seller A',
    unit: 'each',
    packQty: 1,
    packsOrdered: 2,
    packPriceAtOrder: 68,
    currency: 'USD',
    status: 'ordered',
    orderedOn: '2026-12-20',
    notes: 'SECRET_ORDER_NOTE',
  });
  proc = recordOrderReceipt(proc, 'ord-existing', 1, '2026-12-24');

  const fullProject: ArtProject = await validateProject({
    ...base,
    cabinet: doc,
    workshop,
    records: {
      parts: [{ ...part, note: 'Keep original bracket' }],
      purchases: [
        {
          id: 'custom-fastener',
          revision: part.revision,
          supplier: 'Local Hardware',
          status: 'ordered',
          packs: 1,
        },
      ],
      service: [
        {
          ...part,
          id: 'srv-1',
          date: '2026-12-22',
          symptoms: 'Check continuity',
          replacement: 'None',
          checks: 'Passed',
        },
      ],
      procurement: proc,
    },
  });

  // Attempting to delete accepted order must be blocked!
  const deletedOrdersState: ProcurementState = { ...proc, orders: [] };
  const tamperPreview = previewProcurementPlan(fullProject, deletedOrdersState);
  assert.equal(tamperPreview.blocked, true);
  assert.equal(tamperPreview.canApply, false);
  assert.throws(() => applyProcurementPlan(fullProject, deletedOrdersState), /cannot be deleted/);

  // Apply valid P2 selection once (reversible snapshot undo/redo check).
  const demand = deriveProcurementDemand(fullProject, proc);
  const nextProc = selectQuoteForRequirement(proc, 'wiring:board:enc-p2', 'q-p2-b', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });
  const undoStack: ArtProject[] = [fullProject];
  const redoStack: ArtProject[] = [];

  const applied = applyProcurementPlan(fullProject, nextProc);
  let current = applied.project;
  assert.deepEqual(current.records?.parts, fullProject.records?.parts);
  assert.deepEqual(current.records?.purchases, fullProject.records?.purchases);
  assert.deepEqual(current.records?.service, fullProject.records?.service);
  assert.deepEqual(current.records?.procurement?.orders, proc.orders);
  assert.deepEqual(current.workshop, fullProject.workshop);
  assert.deepEqual(current.cabinet, fullProject.cabinet);
  assert.deepEqual(current.design, fullProject.design);

  // Atomic Undo & Redo
  redoStack.push(current);
  current = required(undoStack.pop());
  assert.deepEqual(current, fullProject);
  undoStack.push(current);
  current = required(redoStack.pop());
  assert.deepEqual(current, applied.project);

  // Save/reload JSON & ZIP round-trip
  const reloadedJson = await validateProject(JSON.parse(JSON.stringify(current)));
  assert.deepEqual(reloadedJson, current);
  const zip = await buildArtArchive(current, references(current), new ArtSources());
  const stagedZip = await stageArtArchive(zip, validateProject, references, fromController);
  assert.deepEqual(stagedZip.project, current);
  assert.match(projectSummary(current), /2 supplier quotes.*1 tracked order/);

  // Privacy redaction 1: publicCopy() (costs: false, notes: false) omits procurement completely!
  const pub = await sharedProject(current, publicCopy());
  assert.equal(pub.records?.procurement, undefined);
  const pubZip = await buildArtArchive(pub, references(pub), new ArtSources());
  const pubFiles = readArtZip(new Uint8Array(await pubZip.arrayBuffer()));
  for (const data of pubFiles.values()) {
    assert.doesNotMatch(
      new TextDecoder().decode(data),
      /Seller A|Seller B|SECRET_QUOTE_NOTE|SECRET_SUPPLIER_NOTE|SECRET_ORDER_NOTE|seller-a\.example/,
    );
  }
  assert.match(await previewSummary(pub, current), /2 supplier quotes, 1 tracked order/);

  // Privacy redaction 2: costs: true, notes: false keeps procurement quotes/orders but strips ALL notes!
  const costsOnly = await sharedProject(current, {
    costs: true,
    notes: false,
    measurements: false,
  });
  assert.ok(costsOnly.records?.procurement);
  assert.equal(costsOnly.records.procurement.quotes.length, 2);
  assert.equal(costsOnly.records.procurement.orders.length, 1);
  assert.ok(costsOnly.records.procurement.quotes.every((q) => q.notes === ''));
  assert.ok(costsOnly.records.procurement.suppliers.every((s) => s.notes === ''));
  assert.ok(costsOnly.records.procurement.orders.every((o) => o.notes === ''));
  assert.doesNotMatch(
    JSON.stringify(costsOnly),
    /SECRET_QUOTE_NOTE|SECRET_SUPPLIER_NOTE|SECRET_ORDER_NOTE/,
  );

  // Privacy redaction 3: full backup preserves everything including notes!
  const fullBackup = await sharedProject(current, { costs: true, notes: true, measurements: true });
  assert.deepEqual(fullBackup.records?.procurement, current.records?.procurement);

  // Legacy records without procurement validate identically; hostile getters/malformed procurement fail closed.
  const legacyRecs = validateRecords({ parts: [], purchases: [], service: [] });
  assert.equal('procurement' in legacyRecs, false);
  assert.deepEqual(shareRecords(legacyRecs, publicCopy()), emptyRecords());
  let getterTouched = false;
  const hostile = Object.defineProperty({ parts: [], purchases: [], service: [] }, 'procurement', {
    enumerable: true,
    get() {
      getterTouched = true;
      return emptyProcurementState();
    },
  });
  assert.throws(() => validateRecords(hostile));
  assert.equal(getterTouched, false);
  assert.throws(() =>
    validateRecords({ parts: [], purchases: [], service: [], procurement: { version: 99 } }),
  );
});

void test('mixed currencies in preview stay strictly separated and never sum across currencies', async () => {
  const project = await twinDockWithEncoders();
  const demand = deriveProcurementDemand(project);
  const qUsd = makeQuote({
    id: 'q-p1-usd',
    requirementId: 'wiring:board:enc-p1',
    variantId: 'brook-gen5-full',
    supplierId: 'us-shop',
    supplierName: 'US Shop',
    currency: 'USD',
    packPrice: 65,
  });
  const qEur = makeQuote({
    id: 'q-p2-eur',
    requirementId: 'wiring:board:enc-p2',
    variantId: 'brook-gen5-full',
    supplierId: 'eu-shop',
    supplierName: 'EU Shop',
    currency: 'EUR',
    packPrice: 58,
  });

  let next = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qUsd, qEur],
    suppliers: [
      makeTerms({ supplierId: 'us-shop', supplierName: 'US Shop', currency: 'USD', shipping: 10 }),
      makeTerms({ supplierId: 'eu-shop', supplierName: 'EU Shop', currency: 'EUR', shipping: 12 }),
    ],
  });
  next = selectQuoteForRequirement(next, 'wiring:board:enc-p1', 'q-p1-usd', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });
  next = selectQuoteForRequirement(next, 'wiring:board:enc-p2', 'q-p2-eur', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });

  const preview = previewProcurementPlan(project, next);
  assert.equal(preview.canApply, true);
  assert.equal(preview.proposedTotals.hasMixedCurrencies, true);
  assert.equal(preview.proposedTotals.singleCurrencyTotal, null);
  assert.deepEqual(preview.costDeltaByCurrency, [
    { currency: 'EUR', beforeAmount: 0, afterAmount: 70, delta: 70 },
    { currency: 'USD', beforeAmount: 0, afterAmount: 75, delta: 75 },
  ]);
});

void test('compiled procurement-preview has zero static hardware/catalog or first-compatibility imports', async () => {
  const compiled = await readFile(
    new URL('../../.build/editor/editor/procurement-preview.mjs', import.meta.url),
    'utf8',
  );
  const runtimeImports = compiled.split('\n').filter((line) => /^\s*import\s/.test(line));
  assert.ok(runtimeImports.length > 0);
  for (const stmt of runtimeImports) {
    assert.doesNotMatch(
      stmt,
      /first-compatibility|hardware\/catalog|hardware\/supplier-catalog|\.\.\/hardware\//,
    );
  }
});

void test('Brook Gen-5 Mini offer is blocked even with blank or pre-filled brook-gen5-full variantId, and base sanwa-obsf-30 blocks .187" offers', async () => {
  // 1. Pre-filled or blank variantId cannot mask Brook Gen-5 Mini solder-pad substitution.
  const project = await twinDockWithEncoders();
  const demand = deriveProcurementDemand(project);
  for (const maskedVariant of [undefined, 'brook-gen5-full'] as const) {
    const quote = makeQuote({
      id: `q-mini-${maskedVariant ?? 'blank'}`,
      requirementId: 'wiring:board:enc-p1',
      ...(maskedVariant !== undefined ? { variantId: maskedVariant } : {}),
      supplierId: 'alt-shop',
      supplierName: 'Alt Shop',
      sku: 'GEN5-MINI',
      label: 'Brook Gen-5 Mini Fighting Board (solder pads)',
      packPrice: 39.95,
      matchStatus: 'exact-match',
    });
    let next = validateProcurementState({ ...emptyProcurementState(), quotes: [quote] });
    next = selectQuoteForRequirement(next, 'wiring:board:enc-p1', quote.id, {
      revision: demand.revision,
      unit: 'each',
      qty: 1,
      variantId: 'brook-gen5-full',
    });
    const preview = previewProcurementPlan(project, next);
    assert.equal(
      preview.blocked,
      true,
      `Expected blocked=true for variant=${String(maskedVariant)}`,
    );
    assert.equal(preview.canApply, false);
    const diff = required(preview.lineDiffs.find((d) => d.requirementId === 'wiring:board:enc-p1'));
    assert.equal(diff.hardwareSubstitution, true);
    assert.equal(diff.blocked, true);
  }

  // 2. Unwired japaneseFightStick() emits base profile 'sanwa-obsf-30' and blocks blank-variant .187" offer.
  const jp = fromController(japaneseFightStick());
  const jpDemand = deriveProcurementDemand(jp);
  const btnLine = required(jpDemand.lines.find((l) => l.variantId === 'sanwa-obsf-30'));
  const bad187 = makeQuote({
    id: 'q-il-187-blank-var',
    requirementId: btnLine.requirementId,
    supplierId: 'alt-shop',
    supplierName: 'Alt Shop',
    label: 'IL PSL-L .187" Switch Button',
    packPrice: 2.5,
    matchStatus: 'exact-match',
  });
  let jpNext = validateProcurementState({ ...emptyProcurementState(), quotes: [bad187] });
  jpNext = selectQuoteForRequirement(jpNext, btnLine.requirementId, bad187.id, {
    revision: jpDemand.revision,
    unit: btnLine.unit,
    qty: btnLine.grossNeeded,
    variantId: btnLine.variantId,
  });
  const jpPreview = previewProcurementPlan(jp, jpNext);
  assert.equal(jpPreview.blocked, true);
  assert.equal(jpPreview.canApply, false);
  assert.ok(jpPreview.hardwareDifferences.some((d) => d.includes('.110"') && d.includes('.187"')));
});

void test('Mixed Twin dock scopes harness terminal conflicts per player so P1 .110" does not blind P2 .187" mismatch', async () => {
  const base = await twinDockWithEncoders();
  const [p1Board, p2Board] = base.wiring?.boards ?? [];
  assert.ok(p1Board && p2Board);
  const mixed = await validateProject({
    ...base,
    wiring: {
      ...required(base.wiring),
      boards: [
        {
          ...p1Board,
          name: 'Player 1 Brook Gen-5',
          meta: { ...p1Board.meta, harnessIds: ['fa-ufb20pin-harness'] },
        },
        {
          ...p2Board,
          name: 'Player 2 Brook Gen-5',
          meta: { ...p2Board.meta, harnessIds: ['fa-usa-wire-bundle'] },
        },
      ],
    },
  });
  const demand = deriveProcurementDemand(mixed);
  const p2Btn = required(
    demand.lines.find(
      (l) =>
        l.requirementId.startsWith('control:button') &&
        l.position.toLowerCase().includes('player 2'),
    ),
  );
  const bad110 = makeQuote({
    id: 'q-p2-110-mismatch',
    requirementId: p2Btn.requirementId,
    supplierId: 'alt-shop',
    supplierName: 'Alt Shop',
    label: 'Generic .110" (2.8 mm) Button Pack',
    packPrice: 12,
    matchStatus: 'exact-match',
  });
  let next = validateProcurementState({ ...emptyProcurementState(), quotes: [bad110] });
  next = selectQuoteForRequirement(next, p2Btn.requirementId, bad110.id, {
    revision: demand.revision,
    unit: p2Btn.unit,
    qty: p2Btn.grossNeeded,
    variantId: p2Btn.variantId,
  });
  const preview = previewProcurementPlan(mixed, next);
  assert.equal(preview.blocked, true, 'P2 .110" offer must be blocked against P2 .187" harness');
  assert.equal(preview.canApply, false);
  assert.ok(preview.harnessFindings.some((f) => f.includes('.187"') && f.includes('.110"')));
});

void test('evaluateSelectedOrders honors minOrderPacks, tax/contingency double-count guards, and per-currency penny rounding parity with baskets', async () => {
  const project = await twinDockWithEncoders();
  const demand = deriveProcurementDemand(project);
  const q1 = makeQuote({
    id: 'q-s1',
    requirementId: 'wiring:board:enc-p1',
    variantId: 'brook-gen5-full',
    supplierId: 'sup-a',
    supplierName: 'Supplier A',
    currency: 'USD',
    packQty: 1,
    minOrderPacks: 3,
    packPrice: 10.04,
  });
  const q2 = makeQuote({
    id: 'q-s2',
    requirementId: 'wiring:board:enc-p2',
    variantId: 'brook-gen5-full',
    supplierId: 'sup-b',
    supplierName: 'Supplier B',
    currency: 'USD',
    packQty: 1,
    packPrice: 10.04,
  });
  let state = validateProcurementState({
    ...emptyProcurementState(),
    contingencyPercent: 10,
    quotes: [q1, q2],
    suppliers: [
      makeTerms({
        supplierId: 'sup-a',
        supplierName: 'Supplier A',
        currency: 'USD',
        shipping: 0,
        taxRatePercent: 8,
      }),
      makeTerms({
        supplierId: 'sup-b',
        supplierName: 'Supplier B',
        currency: 'USD',
        shipping: 0,
        taxRatePercent: 8,
      }),
    ],
  });
  state = selectQuoteForRequirement(state, 'wiring:board:enc-p1', 'q-s1', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });
  state = selectQuoteForRequirement(state, 'wiring:board:enc-p2', 'q-s2', {
    revision: demand.revision,
    unit: 'each',
    qty: 1,
    variantId: 'brook-gen5-full',
  });

  // 1. With double-count guards enabled: tax=0, contingency=0, minOrderPacks=3 -> 3*$10.04=$30.12 + $10.04 = $40.16!
  const guarded = previewProcurementPlan(project, state, {
    basketOptions: { budgetAlreadyIncludesTax: true, budgetAlreadyIncludesContingency: true },
  });
  const supA = required(guarded.perOrderCharges.find((c) => c.supplierId === 'sup-a'));
  const supB = required(guarded.perOrderCharges.find((c) => c.supplierId === 'sup-b'));
  assert.equal(supA.afterTax, 0);
  assert.equal(supA.afterOrderTotal, 30.12);
  assert.equal(supB.afterTax, 0);
  assert.equal(supB.afterOrderTotal, 10.04);
  assert.equal(guarded.proposedTotals.singleCurrencyTotal, 40.16);

  // 2. Without guards and minOrderPacks=1 on two $10.04 suppliers + 10% contingency:
  // Supplier order totals stay $10.04 each; basket contingency rounds ONCE on $20.08 -> $2.01 -> $22.09!
  const q1Plain = makeQuote({ ...q1, minOrderPacks: 1 });
  const twoTen = validateProcurementState({
    ...state,
    quotes: [q1Plain, q2],
    suppliers: [
      makeTerms({ supplierId: 'sup-a', supplierName: 'Supplier A', currency: 'USD', shipping: 0 }),
      makeTerms({ supplierId: 'sup-b', supplierName: 'Supplier B', currency: 'USD', shipping: 0 }),
    ],
  });
  const unguarded = previewProcurementPlan(project, twoTen);
  assert.equal(
    required(unguarded.perOrderCharges.find((c) => c.supplierId === 'sup-a')).afterOrderTotal,
    10.04,
  );
  assert.equal(
    required(unguarded.perOrderCharges.find((c) => c.supplierId === 'sup-b')).afterOrderTotal,
    10.04,
  );
  assert.equal(unguarded.proposedTotals.singleCurrencyTotal, 22.09);

  // 3. Stale refresh with a staged order in draft clears stale when baselineRevision comes from live.records?.procurement.
  const stagedWithOrder = recordOrder(twoTen, {
    id: 'ord-staged-refresh',
    requirementId: 'wiring:board:enc-p1',
    supplierId: 'sup-a',
    supplierName: 'Supplier A',
    unit: 'each',
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 10.04,
    currency: 'USD',
    orderedOn: '2027-01-02',
  });
  const refreshedBaseline = computeDemandRevision(
    deriveProcurementDemand(project, project.records?.procurement),
  );
  const afterRefresh = previewProcurementPlan(project, stagedWithOrder, {
    expectedDemandRevision: refreshedBaseline,
  });
  assert.equal(afterRefresh.stale, false);
  assert.equal(afterRefresh.canApply, true);
});
