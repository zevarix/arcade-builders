import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { procurement } from '../../.build/editor/editor/build-parts.mjs';
import { emptyRecords } from '../../.build/editor/editor/build-records.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  addItem,
  emptyBudget,
  emptyPrint,
  estimate,
  removeLine,
  updateLine,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import {
  addDockConfiguration,
  ensureConfigurations,
} from '../../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { switchProjectConfiguration } from '../../.build/editor/editor/dock-restore.mjs';
import {
  previewMeasurementChange,
  reference,
  validateMeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../../.build/editor/editor/enclosure-model.mjs';
import { wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { japaneseFightStick } from '../../.build/editor/editor/fightstick-references.mjs';
import { proposeCatalogWiring } from '../../.build/editor/editor/harness-reconcile.mjs';
import { kitCatalog } from '../../.build/editor/editor/kit-catalog.mjs';
import { kitFrom, setKit, suggestedCoverage } from '../../.build/editor/editor/kit-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { boardDraft, boardVolumes } from '../../.build/editor/editor/pcb-profile.mjs';
import {
  cancelOrder,
  computePackRequirement,
  deriveProcurementDemand,
  recordOrder,
  recordOrderReceipt,
  type DemandLineDetail,
  type ProcurementDemandReport,
} from '../../.build/editor/editor/procurement-demand.mjs';
import {
  emptyProcurementState,
  restorePreviousSelection,
  selectQuoteForRequirement,
  validateProcurementQuote,
  validateProcurementState,
  validateSupplierTerms,
  type ProcurementQuote,
  type ProcurementState,
} from '../../.build/editor/editor/procurement-model.mjs';
import { validateWiring, wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { defaultDesign, type Design } from '../../.build/editor/model.mjs';
import { required } from '../tooling-helpers.mts';

function makeQuote(overrides: Partial<ProcurementQuote> = {}): ProcurementQuote {
  return validateProcurementQuote({
    id: 'q-btn-4pk',
    requirementId: 'control:button',
    variantId: null,
    sourceKind: 'private-quote',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    sku: 'BTN-4PK',
    label: 'Pushbutton 4-pack',
    url: 'https://focusattack.com/pushbutton-4pk/',
    unit: 'each',
    packQty: 4,
    currency: 'USD',
    packPrice: 12,
    quoteDate: '2027-01-01',
    validUntil: '2027-02-01',
    availability: 'in-stock',
    availabilityNote: 'In stock',
    matchStatus: 'exact-match',
    excluded: false,
    notes: '',
    ...overrides,
  });
}

function lineOf(report: ProcurementDemandReport, requirementId: string): DemandLineDetail {
  return required(
    report.lines.find((l) => l.requirementId === requirementId),
    `Expected demand line "${requirementId}"`,
  );
}

function makeButtonProject(quantity: number, owned: number): ArtProject {
  const project = fromController(defaultDesign());
  const items = costItems(project, 'controller');
  const rev = costRevision(project);
  const bill = estimate(emptyBudget(), items, rev);
  const btn = required(bill.lines.find((l) => l.id === 'control:button'));
  project.budget = updateLine(emptyBudget(), btn, { quantity, owned, pack: 4, price: 12 });
  return project;
}

async function buildDockProject(p1Design: Design, p2Design: Design): Promise<ArtProject> {
  const baseCabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const mount = required(baseCabinet.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  let dock = await ensureConfigurations(mount.source, 'Fighting', 'fight');
  for (const [idx, design] of [p1Design, p2Design].entries()) {
    const slot = required(dock.slots[idx]);
    const enc = sourceOf(dock, slot);
    const updated = (
      await previewMeasurementChange(enc, {
        ...reference(enc),
        source: await enclosureSnapshot(design),
      })
    ).after;
    dock = await bindSlot(dock, await pinEnclosure(updated), slot.id);
  }
  const digest = await enclosureDigest(canonicalJson(dock));
  const nextMount = await mountSource(dock, baseCabinet.shell);
  const cabinet = { ...baseCabinet, mount: { ...nextMount, digest } };
  return structuredClone(
    await validateProject({
      version: 1,
      design: defaultDesign(),
      artwork: emptyArtwork(),
      cabinet,
    }),
  );
}

void test('compiled procurement-demand runtime has zero hardware catalog imports', async () => {
  const compiled = await readFile(
    new URL('../../.build/editor/editor/procurement-demand.mjs', import.meta.url),
    'utf8',
  );
  const runtimeImports = compiled.split('\n').filter((line) => /^\s*import\s/.test(line));
  assert.ok(runtimeImports.length > 0);
  for (const stmt of runtimeImports) {
    assert.doesNotMatch(stmt, /hardware\/catalog|hardware\/supplier-catalog|\.\.\/hardware\//);
  }
  assert.doesNotMatch(compiled, /\.\.\/hardware\//);
});

void test('#715 worked case: 12 buttons, 3 on hand, pack of 4, 2 packs ordered, partial & full receipt, cancellation, and supplier pack-size switches', () => {
  const project = makeButtonProject(12, 3);
  const q4 = makeQuote({ id: 'q-4pk', packQty: 4, packPrice: 12, sku: 'FA-BTN-4' });
  const q1 = makeQuote({
    id: 'q-1pk',
    supplierId: 'arcade-shop',
    supplierName: 'Arcade Shop',
    sku: 'AS-BTN-1',
    packQty: 1,
    packPrice: 3.5,
  });
  const q10 = makeQuote({
    id: 'q-10pk',
    supplierId: 'bulk-shop',
    supplierName: 'Bulk Shop',
    sku: 'BS-BTN-10',
    packQty: 10,
    packPrice: 25,
  });

  let state: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [q4, q1, q10],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        currency: 'USD',
        shipping: 8,
        notes: '',
      }),
    ],
    asOfDate: '2027-01-10',
  });
  state = selectQuoteForRequirement(state, 'control:button', q4.id, {
    unit: 'each',
    qty: 12,
  });

  // Baseline before placing any order: 12 needed - 3 on hand = 9 -> 3 packs of 4 (12 units, 3 spare).
  const initialLine = lineOf(deriveProcurementDemand(project, state), 'control:button');
  assert.equal(initialLine.grossNeeded, 12);
  assert.equal(initialLine.onHand, 3);
  assert.equal(initialLine.committedUnits, 0);
  assert.equal(initialLine.receivedUnits, 0);
  assert.equal(initialLine.remainingToBuyUnits, 9);
  assert.equal(initialLine.packsToBuy, 3);
  assert.equal(initialLine.unitsToBuy, 12);
  assert.equal(initialLine.surplusUnits, 3);
  assert.equal(initialLine.designValue, 36);
  assert.equal(initialLine.outstandingSpend, 36);
  assert.equal(initialLine.committedOrderSpend, 0);
  assert.equal(initialLine.installedStatus, 'separate-not-tracked-by-orders');

  // 1. Place 2-pack order (2 * 4 = 8 units committed). State input must remain unmutated.
  const stateBeforeOrder = structuredClone(state);
  const orderedState = recordOrder(state, {
    id: 'ord-btn-1',
    requirementId: 'control:button',
    quoteId: q4.id,
    packsOrdered: 2,
    orderedOn: '2027-01-02',
    orderRef: 'FA-1001',
  });
  assert.deepEqual(state, stateBeforeOrder);

  const beforeReceiptReport = deriveProcurementDemand(project, orderedState);
  const beforeReceipt = lineOf(beforeReceiptReport, 'control:button');
  assert.equal(beforeReceipt.grossNeeded, 12);
  assert.equal(beforeReceipt.onHand, 3);
  assert.equal(beforeReceipt.committedUnits, 8);
  assert.equal(beforeReceipt.receivedUnits, 0);
  assert.equal(beforeReceipt.remainingToBuyUnits, 1);
  assert.equal(beforeReceipt.oversupplyUnits, 0);
  assert.equal(beforeReceipt.packsToBuy, 1);
  assert.equal(beforeReceipt.unitsToBuy, 4);
  assert.equal(beforeReceipt.surplusUnits, 3);
  assert.equal(beforeReceipt.designValue, 36);
  assert.equal(beforeReceipt.committedOrderSpend, 24);
  assert.equal(beforeReceipt.outstandingSpend, 12);
  assert.equal(beforeReceiptReport.committedTotals.singleCurrencyTotal, 24);
  assert.deepEqual(beforeReceipt.orderIds, ['ord-btn-1']);
  assert.equal(beforeReceipt.installedStatus, 'separate-not-tracked-by-orders');

  // 2. Partial receipt: 1 of 2 packs arrives (4 received, 4 still committed -> 8 total).
  const partialState = recordOrderReceipt(orderedState, 'ord-btn-1', 1, '2027-01-05');
  assert.equal(required(partialState.orders[0]).status, 'partial');
  assert.equal(required(partialState.orders[0]).packsReceived, 1);
  const partialLine = lineOf(deriveProcurementDemand(project, partialState), 'control:button');
  assert.equal(partialLine.onHand, 3);
  assert.equal(partialLine.receivedUnits, 4);
  assert.equal(partialLine.committedUnits, 4);
  assert.equal(partialLine.remainingToBuyUnits, 1);
  assert.equal(partialLine.packsToBuy, 1);
  assert.equal(partialLine.unitsToBuy, 4);
  assert.equal(partialLine.surplusUnits, 3);
  assert.equal(partialLine.designValue, 36);
  assert.equal(partialLine.committedOrderSpend, 24);
  assert.equal(partialLine.outstandingSpend, 12);
  assert.equal(partialLine.installedStatus, 'separate-not-tracked-by-orders');

  // 3. Full receipt: 2nd pack arrives (8 received, 0 committed -> still 1 unit / 1 pack remaining, NO double-count!).
  const receivedState = recordOrderReceipt(partialState, 'ord-btn-1', 1, '2027-01-07');
  assert.equal(required(receivedState.orders[0]).status, 'received');
  assert.equal(required(receivedState.orders[0]).packsReceived, 2);
  const receivedLine = lineOf(deriveProcurementDemand(project, receivedState), 'control:button');
  assert.equal(receivedLine.onHand, 3);
  assert.equal(receivedLine.receivedUnits, 8);
  assert.equal(receivedLine.committedUnits, 0);
  assert.equal(receivedLine.remainingToBuyUnits, 1);
  assert.equal(receivedLine.oversupplyUnits, 0);
  assert.equal(receivedLine.packsToBuy, 1);
  assert.equal(receivedLine.unitsToBuy, 4);
  assert.equal(receivedLine.surplusUnits, 3);
  assert.equal(receivedLine.designValue, 36);
  assert.equal(receivedLine.committedOrderSpend, 24);
  assert.equal(receivedLine.outstandingSpend, 12);
  assert.equal(receivedLine.installedStatus, 'separate-not-tracked-by-orders');

  // 3b. If the builder ALSO rolled those 8 delivered buttons into Budget's On hand (3 -> 11),
  // receivedAlreadyCountedInOnHand prevents double-counting and yields the exact same 1-pack shortfall!
  const syncedStockProject = makeButtonProject(12, 11);
  const syncedLine = lineOf(
    deriveProcurementDemand(syncedStockProject, receivedState, {
      receivedAlreadyCountedInOnHand: { 'control:button': true },
    }),
    'control:button',
  );
  assert.equal(syncedLine.onHand, 11);
  assert.equal(syncedLine.receivedUnits, 8);
  assert.equal(syncedLine.remainingToBuyUnits, 1);
  assert.equal(syncedLine.oversupplyUnits, 0);
  assert.equal(syncedLine.packsToBuy, 1);
  assert.equal(syncedLine.surplusUnits, 3);

  // 4a. Cancellation BEFORE receipt releases all 8 committed units -> 9 needed -> 3 packs of 4 (3 spare).
  const cancelledBefore = cancelOrder(orderedState, 'ord-btn-1', 'Supplier out of stock');
  const cancelBeforeReport = deriveProcurementDemand(project, cancelledBefore);
  const cancelBeforeLine = lineOf(cancelBeforeReport, 'control:button');
  assert.equal(cancelBeforeLine.receivedUnits, 0);
  assert.equal(cancelBeforeLine.committedUnits, 0);
  assert.equal(cancelBeforeLine.remainingToBuyUnits, 9);
  assert.equal(cancelBeforeLine.packsToBuy, 3);
  assert.equal(cancelBeforeLine.unitsToBuy, 12);
  assert.equal(cancelBeforeLine.surplusUnits, 3);
  assert.equal(cancelBeforeLine.committedOrderSpend, 0);
  assert.equal(cancelBeforeLine.outstandingSpend, 36);
  assert.equal(cancelBeforeReport.committedTotals.currencies.length, 0);

  // 4b. Cancellation AFTER partial receipt preserves the 4 delivered units and releases the 4 unreceived units!
  const cancelledPartial = cancelOrder(partialState, 'ord-btn-1', 'Cancelled backordered pack');
  const cancelPartialLine = lineOf(
    deriveProcurementDemand(project, cancelledPartial),
    'control:button',
  );
  assert.equal(cancelPartialLine.receivedUnits, 4);
  assert.equal(cancelPartialLine.committedUnits, 0);
  assert.equal(cancelPartialLine.remainingToBuyUnits, 5);
  assert.equal(cancelPartialLine.packsToBuy, 2);
  assert.equal(cancelPartialLine.unitsToBuy, 8);
  assert.equal(cancelPartialLine.surplusUnits, 3);
  assert.equal(cancelPartialLine.committedOrderSpend, 12);
  assert.equal(cancelPartialLine.outstandingSpend, 24);
  assert.equal(cancelPartialLine.designValue, 36);

  // 5. Switching suppliers/pack sizes preserves the historical 2×4 = 8 units!
  const switchedTo1 = selectQuoteForRequirement(receivedState, 'control:button', q1.id);
  const linePack1 = lineOf(deriveProcurementDemand(project, switchedTo1), 'control:button');
  assert.equal(linePack1.receivedUnits, 8);
  assert.equal(linePack1.remainingToBuyUnits, 1);
  assert.equal(linePack1.selectedPackQty, 1);
  assert.equal(linePack1.packsToBuy, 1);
  assert.equal(linePack1.unitsToBuy, 1);
  assert.equal(linePack1.surplusUnits, 0);
  assert.equal(linePack1.outstandingSpend, 3.5);
  assert.equal(linePack1.committedOrderSpend, 24);
  assert.equal(linePack1.designValue, 42);

  const switchedTo10 = selectQuoteForRequirement(switchedTo1, 'control:button', q10.id);
  const linePack10 = lineOf(deriveProcurementDemand(project, switchedTo10), 'control:button');
  assert.equal(linePack10.receivedUnits, 8);
  assert.equal(linePack10.remainingToBuyUnits, 1);
  assert.equal(linePack10.selectedPackQty, 10);
  assert.equal(linePack10.packsToBuy, 1);
  assert.equal(linePack10.unitsToBuy, 10);
  assert.equal(linePack10.surplusUnits, 9);
  assert.equal(linePack10.outstandingSpend, 25);
  assert.equal(linePack10.committedOrderSpend, 24);
  assert.equal(linePack10.designValue, 30);

  // Restoring previous selection returns cleanly to packQty = 1 without touching historical order.
  const restored = restorePreviousSelection(switchedTo10, 'control:button');
  assert.equal(
    lineOf(deriveProcurementDemand(project, restored), 'control:button').selectedPackQty,
    1,
  );
});

void test('Twin dock matched Brook boards group cleanly while mixed Brook/Pico, harnesses, spare connectors, and shared dock receiver reconcile across Fight -> Twin-stick -> Fight', async () => {
  const jp = japaneseFightStick();

  // Part A: Matched Brook Twin Dock — two independent Brook Gen-5 boards group into 2 each!
  const matchedDock = await buildDockProject(jp, jp);
  const matchedGroups = wireGroups(wirePanels(matchedDock)).filter((g) =>
    g.panel.id.startsWith('dock:'),
  );
  const matchedProposal = proposeCatalogWiring(matchedDock, [
    {
      groupId: required(matchedGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
    {
      groupId: required(matchedGroups[1]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(matchedProposal.holds.length, 0);
  const matchedProject: ArtProject = { ...matchedDock, wiring: matchedProposal.nextWiring };
  const matchedBoardIds = matchedProposal.nextWiring.boards.map((b) => `wiring:board:${b.id}`);
  assert.equal(matchedBoardIds.length, 2);

  // Place an order ONLY on P1's board; P2 must remain untouched.
  let matchedState = emptyProcurementState();
  matchedState = recordOrder(matchedState, {
    id: 'ord-p1-brook',
    requirementId: required(matchedBoardIds[0]),
    variantId: 'brook-gen5-full',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    unit: 'each',
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 74.95,
    currency: 'USD',
  });
  const matchedReport = deriveProcurementDemand(matchedProject, matchedState);
  const p1Matched = lineOf(matchedReport, required(matchedBoardIds[0]));
  const p2Matched = lineOf(matchedReport, required(matchedBoardIds[1]));
  assert.equal(p1Matched.variantId, 'brook-gen5-full');
  assert.equal(p2Matched.variantId, 'brook-gen5-full');
  assert.equal(p1Matched.committedUnits, 1);
  assert.equal(p1Matched.remainingToBuyUnits, 0);
  assert.equal(p2Matched.committedUnits, 0);
  assert.equal(p2Matched.remainingToBuyUnits, 1);
  assert.equal(lineOf(matchedReport, 'dock:receiver').grossNeeded, 1);
  assert.equal(lineOf(matchedReport, 'catalog:harness:brook-fighting-board-cable').grossNeeded, 2);

  // Grouped totals merge the two identical Brook Gen-5 positions into ONE group of 2!
  const groupedBrook = required(
    matchedReport.grouped.find((g) => g.variantId === 'brook-gen5-full'),
  );
  assert.deepEqual(groupedBrook.requirementIds, matchedBoardIds);
  assert.equal(groupedBrook.grossNeeded, 2);
  assert.equal(groupedBrook.committedUnits, 1);
  assert.equal(groupedBrook.remainingToBuyUnits, 1);
  assert.equal(groupedBrook.packsToBuy, 1);

  // Part B: Mixed Brook (P1) + Pico (P2) with mixed harness components, spare connectors,
  // and one shared dock:receiver across Fight -> Twin-stick -> Fight!
  const mixedBase = await buildDockProject(jp, jp);
  const mixedGroups = wireGroups(wirePanels(mixedBase)).filter((g) =>
    g.panel.id.startsWith('dock:'),
  );
  const mixedProposal = proposeCatalogWiring(mixedBase, [
    {
      groupId: required(mixedGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      plugPrefix: 'P1-J20',
    },
    {
      groupId: required(mixedGroups[1]).id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
      plugPrefix: 'P2-SPARE',
    },
  ]);
  assert.equal(mixedProposal.holds.length, 0);
  const measuredMixedWiring = validateWiring({
    boards: mixedProposal.nextWiring.boards,
    links: mixedProposal.nextWiring.links.map((l) => ({ ...l, length: 10, slack: 2 })),
  });

  // Add a Twin-stick configuration on the same dock with an independent Brook Gen-5X Mini PCB.
  const baseCabinet = required(mixedBase.cabinet);
  const baseMount = required(baseCabinet.mount);
  assert.equal(baseMount.source.kind, 'arcade-builders-dock');
  const added = await addDockConfiguration(baseMount.source, {
    kind: 'twin-stick',
    label: 'Twin sticks',
  });
  const fightConfigId = required(added.dock.activeConfigurationId);
  const twinConfigId = added.configuration.id;
  const fightProject: ArtProject = {
    ...mixedBase,
    wiring: measuredMixedWiring,
    cabinet: {
      ...baseCabinet,
      mount: { ...baseMount, source: added.dock },
    },
  };

  // Switch Fight -> Twin-stick briefly to install an independent PCB placement in Twin slot 1, then switch back to Fight.
  const toTwinSetup = await switchProjectConfiguration(fightProject, twinConfigId);
  assert.equal(toTwinSetup.ok, true);
  assert.equal(toTwinSetup.project.cabinet?.mount?.source.kind, 'arcade-builders-dock');
  let twinDock = toTwinSetup.project.cabinet.mount.source;
  const twinSlot0 = required(twinDock.slots[0]);
  const twinEnc0 = sourceOf(twinDock, twinSlot0);
  const twinMiniBoard = {
    ...boardDraft('brook-gen5x-mini'),
    id: 'twin-p1-mini',
    label: 'Twin P1 Mini',
    profile: 'brook-gen5x-mini' as const,
    turn: '0' as const,
    x: 3,
    y: 2,
    z: 0.75,
    rise: 0.5,
    drop: 0.2,
    left: 0.5,
    right: 0.5,
    rear: 0.5,
    front: 0.5,
    postHeight: 0.35,
    postWidth: 0.25,
    plug: null,
    bend: null,
    lift: 0.5,
  };
  const updatedTwinEnc = await validateMeasuredEnclosure({
    ...twinEnc0,
    measurements: {
      ...twinEnc0.measurements,
      installation: {
        enclosureId: twinEnc0.id,
        sourceSha256: twinEnc0.source.sha256,
        datumLabel: twinEnc0.datumLabel,
        allowance: 0,
        boards: [twinMiniBoard],
        volumes: boardVolumes(twinMiniBoard),
        supports: [],
      },
    },
  });
  twinDock = await bindSlot(twinDock, await pinEnclosure(updatedTwinEnc), twinSlot0.id);
  const twinProjectWithBoard: ArtProject = {
    ...toTwinSetup.project,
    cabinet: {
      ...toTwinSetup.project.cabinet,
      mount: { ...toTwinSetup.project.cabinet.mount, source: twinDock },
    },
  };
  const backToFightInitial = await switchProjectConfiguration(twinProjectWithBoard, fightConfigId);
  assert.equal(backToFightInitial.ok, true);
  const fightReady = backToFightInitial.project;

  const p1BrookId = `wiring:board:${required(measuredMixedWiring.boards[0]).id}`;
  const p2PicoId = `wiring:board:${required(measuredMixedWiring.boards[1]).id}`;
  const twinMiniReqId = `pcb:controller-${twinSlot0.id}:twin-p1-mini`;

  // Order Fight P1 Brook (and mark RECEIVED), order shared dock:receiver, and order spare connectors (wiring:plugs).
  // Leave Fight P2 Pico completely unordered!
  let dockState = emptyProcurementState();
  dockState = recordOrder(dockState, {
    id: 'ord-fight-p1',
    requirementId: p1BrookId,
    variantId: 'brook-gen5-full',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    unit: 'each',
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 74.95,
    currency: 'USD',
  });
  dockState = recordOrderReceipt(dockState, 'ord-fight-p1', 1, '2027-01-04');
  dockState = recordOrder(dockState, {
    id: 'ord-receiver',
    requirementId: 'dock:receiver',
    supplierId: 'hardware-co',
    supplierName: 'Hardware Co',
    unit: 'each',
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 45,
    currency: 'USD',
  });
  dockState = recordOrder(dockState, {
    id: 'ord-spare-plugs',
    requirementId: 'wiring:plugs',
    supplierId: 'hardware-co',
    supplierName: 'Hardware Co',
    unit: 'sets',
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 6.5,
    currency: 'USD',
  });

  // Step 1: Verify Fight configuration demand.
  const fightReport = deriveProcurementDemand(fightReady, dockState);
  const fightP1 = lineOf(fightReport, p1BrookId);
  const fightP2 = lineOf(fightReport, p2PicoId);
  const fightReceiver = lineOf(fightReport, 'dock:receiver');
  const fightPlugs = lineOf(fightReport, 'wiring:plugs');
  assert.equal(fightP1.variantId, 'brook-gen5-full');
  assert.equal(fightP1.receivedUnits, 1);
  assert.equal(fightP1.committedUnits, 0);
  assert.equal(fightP1.remainingToBuyUnits, 0);
  assert.equal(fightP1.installedStatus, 'separate-not-tracked-by-orders');
  assert.equal(fightP2.variantId, 'gp2040-pico-r3');
  assert.equal(fightP2.receivedUnits, 0);
  assert.equal(fightP2.committedUnits, 0);
  assert.equal(fightP2.remainingToBuyUnits, 1);
  assert.equal(fightP2.packsToBuy, 1);
  assert.equal(fightReceiver.grossNeeded, 1);
  assert.equal(fightReceiver.committedUnits, 1);
  assert.equal(fightReceiver.remainingToBuyUnits, 0);
  assert.equal(fightPlugs.grossNeeded, 1);
  assert.equal(fightPlugs.committedUnits, 1);
  assert.equal(fightPlugs.remainingToBuyUnits, 0);
  assert.equal(lineOf(fightReport, 'catalog:harness:brook-fighting-board-cable').grossNeeded, 1);
  assert.ok((lineOf(fightReport, 'wiring:wire').grossNeeded ?? 0) > 0);
  assert.ok((lineOf(fightReport, 'wiring:ends').grossNeeded ?? 0) > 0);
  // Mixed Brook + Pico MUST stay strictly separate in grouped totals!
  const groupedFightBrook = fightReport.grouped.filter((g) => g.variantId === 'brook-gen5-full');
  const groupedFightPico = fightReport.grouped.filter((g) => g.variantId === 'gp2040-pico-r3');
  assert.equal(groupedFightBrook.length, 1);
  assert.equal(groupedFightPico.length, 1);
  assert.equal(required(groupedFightBrook[0]).grossNeeded, 1);
  assert.equal(required(groupedFightPico[0]).grossNeeded, 1);

  // Step 2: Switch Fight -> Twin-stick!
  const switchedToTwin = await switchProjectConfiguration(fightReady, twinConfigId);
  assert.equal(switchedToTwin.ok, true);
  const twinReport = deriveProcurementDemand(switchedToTwin.project, dockState);
  // Shared dock receiver stays counted ONCE and retains its committed order!
  const twinReceiver = lineOf(twinReport, 'dock:receiver');
  assert.equal(twinReceiver.grossNeeded, 1);
  assert.equal(twinReceiver.committedUnits, 1);
  assert.equal(twinReceiver.remainingToBuyUnits, 0);
  // Twin-stick's own Brook Gen-5X Mini PCB is completely independent of Fight's board orders!
  const twinMini = lineOf(twinReport, twinMiniReqId);
  assert.equal(twinMini.variantId, 'brook-gen5x-mini');
  assert.equal(twinMini.grossNeeded, 1);
  assert.equal(twinMini.receivedUnits, 0);
  assert.equal(twinMini.committedUnits, 0);
  assert.equal(twinMini.remainingToBuyUnits, 1);
  assert.equal(twinMini.packsToBuy, 1);
  assert.equal(twinMini.installedStatus, 'separate-not-tracked-by-orders');
  // Fight's inactive orders are surfaced in reviewHolds, never silently credited to Twin-stick.
  assert.ok(twinReport.reviewHolds.some((h) => h.includes('ord-fight-p1')));

  // Step 3: Switch Twin-stick -> Fight! Everything reconciles identically & P2 stays untouched!
  const switchedBack = await switchProjectConfiguration(switchedToTwin.project, fightConfigId);
  assert.equal(switchedBack.ok, true);
  const backReport = deriveProcurementDemand(switchedBack.project, dockState);
  assert.equal(lineOf(backReport, p1BrookId).receivedUnits, 1);
  assert.equal(lineOf(backReport, p1BrookId).remainingToBuyUnits, 0);
  assert.equal(lineOf(backReport, p1BrookId).installedStatus, 'separate-not-tracked-by-orders');
  assert.equal(lineOf(backReport, p2PicoId).receivedUnits, 0);
  assert.equal(lineOf(backReport, p2PicoId).committedUnits, 0);
  assert.equal(lineOf(backReport, p2PicoId).remainingToBuyUnits, 1);
  assert.equal(lineOf(backReport, 'dock:receiver').committedUnits, 1);
  assert.equal(lineOf(backReport, 'dock:receiver').remainingToBuyUnits, 0);
  assert.equal(lineOf(backReport, 'wiring:plugs').remainingToBuyUnits, 0);
});

void test('matched kits, unknown kit contents, incomplete quantities, and Budget/Procurement exclusions reconcile safely', () => {
  const project = fromController(defaultDesign());
  const happ = required(kitCatalog.find((k) => k.id === 'happ'));
  const items = costItems(project, 'controller');
  const rev = costRevision(project);

  // Apply matched Happ kit: 1 bundle covers 12 buttons; edit control:button to 15 needed, 1 on hand, $5 each.
  let budget = suggestedCoverage(setKit(emptyBudget(), kitFrom(happ)), items);
  const initialEst = estimate(budget, items, rev);
  budget = updateLine(budget, required(initialEst.lines.find((l) => l.id === 'kit:bundle')), {
    price: 100,
  });
  budget = updateLine(budget, required(initialEst.lines.find((l) => l.id === 'control:button')), {
    quantity: 15,
    owned: 1,
    price: 5,
  });
  project.budget = budget;

  const kitReport = deriveProcurementDemand(project);
  const bundleLine = lineOf(kitReport, 'kit:bundle');
  assert.equal(bundleLine.grossNeeded, 1);
  assert.equal(bundleLine.packsToBuy, 1);
  assert.equal(bundleLine.designValue, 100);
  assert.equal(bundleLine.outstandingSpend, 100);

  const btnLine = lineOf(kitReport, 'control:button');
  assert.equal(btnLine.grossNeeded, 15);
  assert.equal(btnLine.kitSupplied, 12);
  assert.equal(btnLine.onHand, 1);
  assert.equal(btnLine.remainingToBuyUnits, 2);
  assert.equal(btnLine.packsToBuy, 2);
  assert.equal(btnLine.designValue, 15);
  assert.equal(btnLine.outstandingSpend, 10);

  // Incomplete design quantities (e.g. electronics:controller with quantity === null) stay null with unknownReasons.
  const encRow = lineOf(kitReport, 'electronics:controller');
  assert.equal(encRow.grossNeeded, null);
  assert.equal(encRow.remainingToBuyUnits, null);
  assert.equal(encRow.packsToBuy, null);
  assert.ok(encRow.unknownReasons.length > 0);

  // Unknown kit supply: mark kit:cord 'unknown', mark kit:button 'unknown' while covering control:button,
  // and mark kit:joystick 'included' with included: null (unknown bundle allowance).
  const unknownKit = structuredClone(required(budget.kit));
  required(unknownKit.parts.find((p) => p.id === 'cord')).status = 'unknown';
  required(unknownKit.parts.find((p) => p.id === 'button')).status = 'unknown';
  const joyPart = required(unknownKit.parts.find((p) => p.id === 'joystick'));
  joyPart.status = 'included';
  joyPart.included = null;
  project.budget = setKit(budget, unknownKit);

  const unknownReport = deriveProcurementDemand(project);
  for (const unknownId of ['kit:cord', 'kit:button', 'kit:joystick']) {
    const row = lineOf(unknownReport, unknownId);
    assert.equal(row.grossNeeded, null, `${unknownId} must keep grossNeeded null`);
    assert.equal(row.remainingToBuyUnits, null, `${unknownId} must keep remainingToBuyUnits null`);
    assert.equal(row.packsToBuy, null, `${unknownId} must keep packsToBuy null`);
    assert.ok(row.unknownReasons.length > 0, `${unknownId} must explain unknown reason`);
  }
  // control:button must receive ZERO kit credit when kit:button is unknown!
  const uncreditedBtn = lineOf(unknownReport, 'control:button');
  assert.equal(uncreditedBtn.kitSupplied, 0);
  assert.equal(uncreditedBtn.remainingToBuyUnits, 14);
  assert.ok(unknownReport.reviewHolds.some((h) => h.includes('unknown supply status')));

  // Exclusions: Budget removed: true AND Procurement selection.excluded: true.
  const estForExclude = estimate(project.budget, items, rev);
  const stickLine = required(estForExclude.lines.find((l) => l.id === 'control:stick'));
  project.budget = removeLine(project.budget, stickLine);

  const procWithExclusion = validateProcurementState({
    ...emptyProcurementState(),
    orders: [
      {
        id: 'ord-excl-btn',
        requirementId: 'control:button',
        supplierId: 'shop-a',
        supplierName: 'Shop A',
        sku: '',
        unit: 'each',
        packQty: 1,
        packsOrdered: 2,
        packsReceived: 0,
        packPriceAtOrder: 5,
        currency: 'USD',
        status: 'ordered',
        orderedOn: '2027-01-01',
        orderRef: '',
        notes: '',
      },
    ],
    selections: [
      {
        requirementId: 'control:button',
        acceptedQuoteId: null,
        locked: false,
        excluded: true,
      },
    ],
  });
  const exclReport = deriveProcurementDemand(project, procWithExclusion);
  assert.equal(lineOf(exclReport, 'control:stick').excluded, true);
  assert.equal(lineOf(exclReport, 'control:stick').packsToBuy, 0);
  assert.equal(lineOf(exclReport, 'control:button').excluded, true);
  assert.equal(lineOf(exclReport, 'control:button').packsToBuy, 0);
  assert.equal(
    exclReport.grouped.some((g) => g.requirementIds.includes('control:stick')),
    false,
  );
  assert.equal(
    exclReport.grouped.some((g) => g.requirementIds.includes('control:button')),
    false,
  );
  // Existing order on an excluded line still surfaces in reviewHolds and committedTotals!
  assert.ok(exclReport.reviewHolds.some((h) => h.includes('Excluded requirement')));
  assert.equal(exclReport.committedTotals.singleCurrencyTotal, 10);
});

void test('custom-size splits, changed Workshop/Budget quantities, legacy quotes & purchases bridge, oversupply, and negative input rejection', () => {
  // 1. Custom-size split: standard Sanwa OBSF-30 vs custom-bore Sanwa OBSF-30 stay strictly separate!
  const splitDesign = japaneseFightStick();
  const customPart = required(splitDesign.parts.find((p) => p.kind === 'button'));
  customPart.hole = 1.05; // Non-standard bore triggers :size: split in cost-items.mts
  const splitProject = fromController(splitDesign);
  const splitReport = deriveProcurementDemand(splitProject);
  const standardBtn = required(
    splitReport.lines.find(
      (l) => l.requirementId.startsWith('control:button:') && !l.requirementId.includes(':size:'),
    ),
  );
  const customSizeBtn = required(
    splitReport.lines.find(
      (l) => l.requirementId.startsWith('control:button:') && l.requirementId.includes(':size:'),
    ),
  );
  assert.ok(standardBtn.variantId !== null);
  assert.equal(customSizeBtn.variantId, null);
  const standardGroup = splitReport.grouped.find((g) =>
    g.requirementIds.includes(standardBtn.requirementId),
  );
  const customGroup = splitReport.grouped.find((g) =>
    g.requirementIds.includes(customSizeBtn.requirementId),
  );
  assert.ok(standardGroup && customGroup);
  assert.notEqual(standardGroup.groupKey, customGroup.groupKey);

  // 2. Legacy single Budget quotes, quantityOverrides, and legacy BuildRecords.purchases bridge.
  const project = fromController(defaultDesign());
  const rev = costRevision(project);
  const customItem: CostItem = {
    id: 'custom-plates',
    name: 'Mounting plates',
    category: 'hardware',
    unit: 'each',
    quantity: 11,
    source: 'Custom',
  };
  project.budget = addItem(emptyBudget(), customItem, rev, {
    owned: 2,
    pack: 4,
    price: 10,
    vendor: 'Local shop',
  });

  // Legacy single quote without ProcurementState works directly!
  const legacyQuoteLine = lineOf(deriveProcurementDemand(project), 'custom-plates');
  assert.equal(legacyQuoteLine.grossNeeded, 11);
  assert.equal(legacyQuoteLine.onHand, 2);
  assert.equal(legacyQuoteLine.selectedQuoteId, null);
  assert.equal(legacyQuoteLine.selectedPackQty, 4);
  assert.equal(legacyQuoteLine.remainingToBuyUnits, 9);
  assert.equal(legacyQuoteLine.packsToBuy, 3);
  assert.equal(legacyQuoteLine.surplusUnits, 3);
  assert.equal(legacyQuoteLine.outstandingSpend, 30);
  assert.equal(legacyQuoteLine.designValue, 27.5);

  // Bridge current legacy BuildRecords.purchases (2 ordered packs = 8 units).
  const legacyProcRow = required(
    procurement(project).rows.find((r) => r.line.id === 'custom-plates'),
  );
  project.records = {
    ...emptyRecords(),
    purchases: [
      {
        id: 'custom-plates',
        revision: legacyProcRow.revision,
        supplier: 'Local shop',
        status: 'ordered',
        packs: 2,
      },
    ],
  };
  const bridgedLine = lineOf(deriveProcurementDemand(project), 'custom-plates');
  assert.equal(bridgedLine.committedUnits, 8);
  assert.equal(bridgedLine.remainingToBuyUnits, 1);
  assert.equal(bridgedLine.packsToBuy, 1);
  assert.equal(bridgedLine.outstandingSpend, 10);
  assert.equal(bridgedLine.committedOrderSpend, 20);
  assert.deepEqual(bridgedLine.orderIds, ['legacy:custom-plates']);

  // Disabling legacy bridge ignores BuildRecords.purchases.
  const unbridgedLine = lineOf(
    deriveProcurementDemand(project, undefined, { bridgeLegacyPurchases: false }),
    'custom-plates',
  );
  assert.equal(unbridgedLine.committedUnits, 0);
  assert.equal(unbridgedLine.packsToBuy, 3);

  // Once ProcurementState.orders tracks the requirement, legacy purchase MUST NOT be double-counted!
  const migratedState = recordOrder(emptyProcurementState(), {
    id: 'ord-plates-1',
    requirementId: 'custom-plates',
    supplierId: 'local-shop',
    supplierName: 'Local shop',
    unit: 'each',
    packQty: 4,
    packsOrdered: 2,
    packPriceAtOrder: 10,
    currency: 'USD',
  });
  const migratedLine = lineOf(deriveProcurementDemand(project, migratedState), 'custom-plates');
  assert.equal(migratedLine.committedUnits, 8);
  assert.equal(migratedLine.remainingToBuyUnits, 1);
  assert.deepEqual(migratedLine.orderIds, ['ord-plates-1']);

  // Changed Workshop/Budget quantity via quantityOverrides makes stale legacy purchase hold (no credit)
  // while leaving input project unmutated!
  const projectSnapshot = structuredClone(project);
  const overriddenReport = deriveProcurementDemand(project, undefined, {
    quantityOverrides: { 'custom-plates': 14 },
  });
  assert.deepEqual(project, projectSnapshot);
  const overriddenLine = lineOf(overriddenReport, 'custom-plates');
  assert.equal(overriddenLine.grossNeeded, 14);
  assert.equal(overriddenLine.committedUnits, 0);
  assert.equal(overriddenLine.remainingToBuyUnits, 12);
  assert.equal(overriddenLine.packsToBuy, 3);
  assert.ok(overriddenReport.reviewHolds.some((h) => h.includes('Legacy purchase record')));

  // 3. Oversupply: onHand (2) + ordered (3 * 4 = 12) = 14 > 11 -> remaining = 0, oversupply = 3, packs = 0.
  const oversupplyState = recordOrder(emptyProcurementState(), {
    id: 'ord-plates-over',
    requirementId: 'custom-plates',
    supplierId: 'local-shop',
    supplierName: 'Local shop',
    unit: 'each',
    packQty: 4,
    packsOrdered: 3,
    packPriceAtOrder: 10,
    currency: 'USD',
  });
  const oversupplyLine = lineOf(deriveProcurementDemand(project, oversupplyState), 'custom-plates');
  assert.equal(oversupplyLine.remainingToBuyUnits, 0);
  assert.equal(oversupplyLine.oversupplyUnits, 3);
  assert.equal(oversupplyLine.packsToBuy, 0);
  assert.equal(oversupplyLine.unitsToBuy, 0);
  assert.equal(oversupplyLine.surplusUnits, 0);
  assert.equal(oversupplyLine.outstandingSpend, 0);
  assert.equal(oversupplyLine.designValue, 27.5);
  assert.equal(oversupplyLine.committedOrderSpend, 30);

  // 4. Negative & invalid input rejection (fail-closed across all public helpers).
  assert.throws(() => computePackRequirement(-1, 4), RangeError);
  assert.throws(() => computePackRequirement(Number.NaN, 4), RangeError);
  assert.throws(() => computePackRequirement(5, 0), RangeError);
  assert.throws(() => computePackRequirement(5, -2), RangeError);
  assert.throws(() => computePackRequirement(5, Number.POSITIVE_INFINITY), RangeError);

  const empty = emptyProcurementState();
  assert.throws(() =>
    recordOrder(empty, {
      requirementId: 'control:button',
      supplierId: 's',
      supplierName: 'S',
      unit: 'each',
      packQty: 4,
      packsOrdered: 0,
    }),
  );
  assert.throws(() =>
    recordOrder(empty, {
      requirementId: 'control:button',
      supplierId: 's',
      supplierName: 'S',
      unit: 'each',
      packQty: 4,
      packsOrdered: -2,
    }),
  );
  assert.throws(() =>
    recordOrder(empty, {
      requirementId: 'control:button',
      supplierId: 's',
      supplierName: 'S',
      unit: 'each',
      packQty: -4,
      packsOrdered: 1,
    }),
  );
  assert.throws(() =>
    recordOrder(empty, {
      requirementId: 'control:button',
      supplierId: 's',
      supplierName: 'S',
      unit: 'each',
      packQty: 4,
      packsOrdered: 1,
      packPriceAtOrder: -5,
    }),
  );

  const openOrderState = recordOrder(empty, {
    id: 'ord-open',
    requirementId: 'control:button',
    supplierId: 's',
    supplierName: 'S',
    unit: 'each',
    packQty: 4,
    packsOrdered: 2,
  });
  assert.throws(() => recordOrderReceipt(openOrderState, 'ord-open', 0));
  assert.throws(() => recordOrderReceipt(openOrderState, 'ord-open', -1));
  assert.throws(() => recordOrderReceipt(openOrderState, 'ord-open', 1.5));
  assert.throws(() => recordOrderReceipt(openOrderState, 'ord-open', 3));
  assert.throws(() => recordOrderReceipt(openOrderState, 'ord-open', 1, '2026-02-30'));

  const plannedOrderState = recordOrder(empty, {
    id: 'ord-plan',
    requirementId: 'control:button',
    supplierId: 's',
    supplierName: 'S',
    unit: 'each',
    packQty: 4,
    packsOrdered: 1,
    status: 'planned',
  });
  assert.throws(() => recordOrderReceipt(plannedOrderState, 'ord-plan', 1));

  const doneOrderState = recordOrderReceipt(openOrderState, 'ord-open', 2);
  assert.throws(() => recordOrderReceipt(doneOrderState, 'ord-open', 1));
  assert.throws(() => cancelOrder(doneOrderState, 'ord-open'));

  const cancelledOrderState = cancelOrder(openOrderState, 'ord-open');
  assert.throws(() => recordOrderReceipt(cancelledOrderState, 'ord-open', 1));
  assert.throws(() => cancelOrder(openOrderState, 'ord-open', '<script>alert(1)</script>'));

  assert.throws(() =>
    deriveProcurementDemand(project, undefined, {
      quantityOverrides: { 'custom-plates': -1 },
    }),
  );
  assert.throws(() =>
    deriveProcurementDemand(project, undefined, {
      quantityOverrides: { 'custom-plates': Number.NaN },
    }),
  );
  assert.throws(() =>
    deriveProcurementDemand(project, undefined, {
      quantityOverrides: JSON.parse('{"__proto__":{"polluted":1}}') as Record<string, number>,
    }),
  );
  assert.throws(() => deriveProcurementDemand(project, undefined, { asOfDate: '2026-02-30' }));

  const corruptedBudgetProject = structuredClone(project);
  required(corruptedBudgetProject.budget?.edits[0]).changes.owned = -3;
  assert.throws(() => deriveProcurementDemand(corruptedBudgetProject), RangeError);
});

void test('fractional material units, epsilon guard, mixed currencies, shared filament spools, and grouped SKU/unit separation', () => {
  // 1. Epsilon guard prevents floating-point dust from rounding up an extra pack.
  assert.deepEqual(computePackRequirement(12.000000000000002, 4), {
    packsToBuy: 3,
    unitsToBuy: 12,
    surplusUnits: 0,
  });
  assert.deepEqual(computePackRequirement(0.30000000000000004, 0.1), {
    packsToBuy: 3,
    unitsToBuy: 0.3,
    surplusUnits: 0,
  });
  assert.deepEqual(computePackRequirement(null, 4), {
    packsToBuy: null,
    unitsToBuy: null,
    surplusUnits: null,
  });

  // 2. Fractional sheet stock (14.167 ft²) and edge trim (33.861 ft), plus mixed currencies (USD + EUR).
  const project = fromController(defaultDesign());
  const rev = costRevision(project);
  let budget = emptyBudget();
  budget = addItem(
    budget,
    {
      id: 'custom-plywood',
      name: 'Baltic birch sheet stock',
      category: 'stock',
      unit: 'ft²',
      quantity: 14.167,
      source: 'Cabinet panels',
    },
    rev,
    { owned: 0, pack: 8, price: 40 },
  );
  budget = addItem(
    budget,
    {
      id: 'custom-tmolding',
      name: 'T-molding trim',
      category: 'trim',
      unit: 'ft',
      quantity: 33.861,
      source: 'Cabinet edges',
    },
    rev,
    { owned: 0, pack: 1, price: 0.75 },
  );

  // Add two identical-variant positions (pooling packs) vs distinct SKUs and incompatible units!
  budget = addItem(
    budget,
    {
      id: 'custom-p1-btn',
      name: 'P1 buttons',
      category: 'controls',
      unit: 'each',
      quantity: 6,
      source: 'Player 1',
    },
    rev,
    { owned: 1 },
  );
  budget = addItem(
    budget,
    {
      id: 'custom-p2-btn',
      name: 'P2 buttons',
      category: 'controls',
      unit: 'each',
      quantity: 6,
      source: 'Player 2',
    },
    rev,
    { owned: 1 },
  );
  budget = addItem(
    budget,
    {
      id: 'custom-p2-blue-btn',
      name: 'P2 accent buttons',
      category: 'controls',
      unit: 'each',
      quantity: 2,
      source: 'Player 2 accent',
    },
    rev,
  );
  budget = addItem(
    budget,
    {
      id: 'custom-wrong-unit-btn',
      name: 'Pack-unit row',
      category: 'controls',
      unit: 'pack',
      quantity: 2,
      source: 'Legacy pack unit',
    },
    rev,
  );

  // Shared 3D printing filament spool across two custom parts (540 g total, 35 g owned -> 505 g left -> 2×500 g).
  const basePrint = { ...emptyPrint(), group: 'blue', material: 'PLA', grams: 110 };
  budget = addItem(
    budget,
    {
      id: 'custom-lid',
      name: 'Lid',
      category: 'printing',
      unit: 'parts',
      quantity: 2,
      source: 'Custom',
    },
    rev,
    { print: basePrint, pack: 500, owned: 35, price: 20 },
  );
  budget = addItem(
    budget,
    {
      id: 'custom-tray',
      name: 'Tray',
      category: 'printing',
      unit: 'parts',
      quantity: 2,
      source: 'Custom',
    },
    rev,
    { print: { ...basePrint, grams: 160 } },
  );
  project.budget = budget;

  const qPly = makeQuote({
    id: 'q-ply-8sqft',
    requirementId: 'custom-plywood',
    unit: 'ft²',
    packQty: 8,
    currency: 'USD',
    packPrice: 40,
    sku: 'PLY-2X4',
  });
  const qTrim = makeQuote({
    id: 'q-trim-eur',
    requirementId: 'custom-tmolding',
    supplierId: 'eu-arcade',
    supplierName: 'EU Arcade',
    unit: 'ft',
    packQty: 20,
    currency: 'EUR',
    packPrice: 15,
    sku: 'TM-20FT',
  });
  const qRedP1 = makeQuote({
    id: 'q-red-p1',
    requirementId: 'custom-p1-btn',
    variantId: 'sanwa-obsf-30',
    sku: 'OBSF-30-RED',
    unit: 'each',
    packQty: 4,
    currency: 'USD',
    packPrice: 12,
  });
  const qRedP2 = makeQuote({
    id: 'q-red-p2',
    requirementId: 'custom-p2-btn',
    variantId: 'sanwa-obsf-30',
    sku: 'OBSF-30-RED',
    unit: 'each',
    packQty: 4,
    currency: 'USD',
    packPrice: 12,
  });
  const qBlueP2 = makeQuote({
    id: 'q-blue-p2',
    requirementId: 'custom-p2-blue-btn',
    variantId: 'sanwa-obsf-30',
    sku: 'OBSF-30-BLUE',
    unit: 'each',
    packQty: 1,
    currency: 'USD',
    packPrice: 3,
  });
  const qWrongUnit = makeQuote({
    id: 'q-pack-unit',
    requirementId: 'custom-wrong-unit-btn',
    variantId: 'sanwa-obsf-30',
    sku: 'OBSF-30-RED',
    unit: 'pack',
    packQty: 1,
    currency: 'USD',
    packPrice: 12,
  });

  let state: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qPly, qTrim, qRedP1, qRedP2, qBlueP2, qWrongUnit],
  });
  state = selectQuoteForRequirement(state, 'custom-plywood', qPly.id);
  state = selectQuoteForRequirement(state, 'custom-tmolding', qTrim.id);
  state = selectQuoteForRequirement(state, 'custom-p1-btn', qRedP1.id);
  state = selectQuoteForRequirement(state, 'custom-p2-btn', qRedP2.id);
  state = selectQuoteForRequirement(state, 'custom-p2-blue-btn', qBlueP2.id);
  state = selectQuoteForRequirement(state, 'custom-wrong-unit-btn', qWrongUnit.id);

  // Order 1 roll (20 ft) of T-molding in EUR!
  state = recordOrder(state, {
    id: 'ord-trim-1',
    requirementId: 'custom-tmolding',
    quoteId: qTrim.id,
    packsOrdered: 1,
    orderedOn: '2027-01-03',
  });

  const report = deriveProcurementDemand(project, state);

  // Fractional sheet stock: 14.167 ft² in 8 ft² packs -> 2 packs (16 ft², 1.833 ft² surplus).
  const ply = lineOf(report, 'custom-plywood');
  assert.equal(ply.grossNeeded, 14.167);
  assert.equal(ply.packsToBuy, 2);
  assert.equal(ply.unitsToBuy, 16);
  assert.equal(ply.surplusUnits, 1.833);
  assert.equal(ply.designValue, 70.84);
  assert.equal(ply.outstandingSpend, 80);

  // Exact remaining after partial on-hand (6.167 ft² on hand -> 8 ft² remaining -> 1 pack, 0 surplus).
  const plyExactProject = structuredClone(project);
  const plyEst = estimate(
    required(plyExactProject.budget),
    costItems(plyExactProject, 'controller'),
    rev,
  );
  plyExactProject.budget = updateLine(
    required(plyExactProject.budget),
    required(plyEst.lines.find((l) => l.id === 'custom-plywood')),
    { owned: 6.167 },
  );
  const plyExact = lineOf(deriveProcurementDemand(plyExactProject, state), 'custom-plywood');
  assert.equal(plyExact.remainingToBuyUnits, 8);
  assert.equal(plyExact.packsToBuy, 1);
  assert.equal(plyExact.surplusUnits, 0);

  // Fractional trim: 33.861 ft with 20 ft ordered -> 13.861 ft remaining -> 1 more 20 ft roll (6.139 ft surplus).
  const trim = lineOf(report, 'custom-tmolding');
  assert.equal(trim.grossNeeded, 33.861);
  assert.equal(trim.committedUnits, 20);
  assert.equal(trim.remainingToBuyUnits, 13.861);
  assert.equal(trim.packsToBuy, 1);
  assert.equal(trim.unitsToBuy, 20);
  assert.equal(trim.surplusUnits, 6.139);
  assert.equal(trim.outstandingCurrency, 'EUR');
  assert.equal(trim.outstandingSpend, 15);
  assert.equal(trim.committedOrderCurrency, 'EUR');
  assert.equal(trim.committedOrderSpend, 15);
  assert.equal(trim.designCurrency, 'EUR');
  assert.equal(trim.designValue, 25.4);

  // Mixed currencies (EUR + USD) NEVER merge!
  assert.equal(report.designTotals.hasMixedCurrencies, true);
  assert.equal(report.designTotals.singleCurrencyTotal, null);
  assert.deepEqual(report.designTotals.currencies, ['EUR', 'USD']);
  assert.equal(report.outstandingTotals.hasMixedCurrencies, true);
  assert.equal(report.outstandingTotals.singleCurrencyTotal, null);
  assert.equal(report.outstandingTotals.byCurrency['EUR'], 15);
  assert.equal(report.committedTotals.singleCurrency, 'EUR');
  assert.equal(report.committedTotals.singleCurrencyTotal, 15);

  // Shared 3D-print spool aggregates Lid (220 g) + Tray (320 g) = 540 g once without double-counting Tray!
  const lid = lineOf(report, 'custom-lid');
  assert.equal(lid.grossNeeded, 540);
  assert.equal(lid.onHand, 35);
  assert.equal(lid.remainingToBuyUnits, 505);
  assert.equal(lid.packsToBuy, 2);
  assert.equal(lid.unitsToBuy, 1000);
  assert.equal(lid.surplusUnits, 495);
  assert.equal(
    report.lines.some((l) => l.requirementId === 'custom-tray'),
    false,
  );

  // Grouped totals: P1 Red + P2 Red (same variantId, SKU, unit) pool remaining 5 + 5 = 10 -> 3 packs (2 spare),
  // saving a full pack vs buying 2 + 2 = 4 packs separately!
  const p1Red = lineOf(report, 'custom-p1-btn');
  const p2Red = lineOf(report, 'custom-p2-btn');
  assert.equal(p1Red.packsToBuy, 2);
  assert.equal(p2Red.packsToBuy, 2);

  const groupedRed = required(
    report.grouped.find(
      (g) => g.variantId === 'sanwa-obsf-30' && g.sku === 'OBSF-30-RED' && g.unit === 'each',
    ),
  );
  assert.deepEqual(groupedRed.requirementIds, ['custom-p1-btn', 'custom-p2-btn']);
  assert.equal(groupedRed.grossNeeded, 12);
  assert.equal(groupedRed.onHand, 2);
  assert.equal(groupedRed.remainingToBuyUnits, 10);
  assert.equal(groupedRed.selectedPackQty, 4);
  assert.equal(groupedRed.packsToBuy, 3);
  assert.equal(groupedRed.unitsToBuy, 12);
  assert.equal(groupedRed.surplusUnits, 2);

  // Distinct SKU (OBSF-30-BLUE) and incompatible unit ('pack') MUST stay strictly separate!
  const groupedBlue = required(
    report.grouped.find((g) => g.variantId === 'sanwa-obsf-30' && g.sku === 'OBSF-30-BLUE'),
  );
  const groupedPackUnit = required(
    report.grouped.find((g) => g.variantId === 'sanwa-obsf-30' && g.unit === 'pack'),
  );
  assert.deepEqual(groupedBlue.requirementIds, ['custom-p2-blue-btn']);
  assert.deepEqual(groupedPackUnit.requirementIds, ['custom-wrong-unit-btn']);
  assert.notEqual(groupedRed.groupKey, groupedBlue.groupKey);
  assert.notEqual(groupedRed.groupKey, groupedPackUnit.groupKey);

  // Fractional trim at packQty = 1 ft (33.861 -> 34 packs, 0.139 ft surplus).
  const trim1FtReport = deriveProcurementDemand(project);
  const trim1Ft = lineOf(trim1FtReport, 'custom-tmolding');
  assert.equal(trim1Ft.packsToBuy, 34);
  assert.equal(trim1Ft.unitsToBuy, 34);
  assert.equal(trim1Ft.surplusUnits, 0.139);
});

void test('incompatible quote/order units refuse numeric credit, and confirmed zero price differs from unknown price', () => {
  const project = makeButtonProject(4, 0);
  const qBadUnit = makeQuote({
    id: 'q-bad-unit',
    requirementId: 'control:button',
    unit: 'ft',
    packQty: 2,
    packPrice: 10,
  });
  const qFree = makeQuote({
    id: 'q-free',
    requirementId: 'control:button',
    unit: 'each',
    packQty: 1,
    packPrice: 0,
    currency: 'USD',
  });
  const qUnknown = makeQuote({
    id: 'q-unknown',
    requirementId: 'control:button',
    unit: 'each',
    packQty: 1,
    packPrice: null,
    currency: 'USD',
  });

  // 1. Incompatible quote unit & incompatible order unit refuse pack rounding and unit credit!
  let badState: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qBadUnit, qFree, qUnknown],
  });
  badState = selectQuoteForRequirement(badState, 'control:button', qBadUnit.id);
  badState = recordOrder(badState, {
    id: 'ord-bad-unit',
    requirementId: 'control:button',
    supplierId: 'shop',
    supplierName: 'Shop',
    unit: 'ft',
    packQty: 2,
    packsOrdered: 1,
    packPriceAtOrder: 10,
    currency: 'USD',
  });
  const badReport = deriveProcurementDemand(project, badState);
  const badLine = lineOf(badReport, 'control:button');
  assert.equal(badLine.committedUnits, 0);
  assert.equal(badLine.packsToBuy, null);
  assert.equal(badLine.outstandingSpend, null);
  assert.ok(badLine.unknownReasons.some((r) => r.includes('incompatible')));
  assert.ok(badReport.reviewHolds.some((h) => h.includes('ord-bad-unit')));

  // 2. Confirmed $0 quote produces $0 spend cleanly, while null price stays unknown!
  const freeState = selectQuoteForRequirement(
    validateProcurementState({ ...emptyProcurementState(), quotes: [qFree, qUnknown] }),
    'control:button',
    qFree.id,
  );
  const freeLine = lineOf(deriveProcurementDemand(project, freeState), 'control:button');
  assert.equal(freeLine.packsToBuy, 4);
  assert.equal(freeLine.designValue, 0);
  assert.equal(freeLine.outstandingSpend, 0);
  assert.deepEqual(freeLine.unknownReasons, []);

  const unknownPriceState = selectQuoteForRequirement(freeState, 'control:button', qUnknown.id);
  const unknownLine = lineOf(deriveProcurementDemand(project, unknownPriceState), 'control:button');
  assert.equal(unknownLine.packsToBuy, 4);
  assert.equal(unknownLine.designValue, null);
  assert.equal(unknownLine.outstandingSpend, null);
  assert.ok(unknownLine.unknownReasons.some((r) => r.includes('No pack price')));
});

void test('handles multi-order mixed currencies, price breaks, quote warnings, snapshot drift, Workshop integration, and scope filtering', async () => {
  // 1. Multiple orders across different suppliers, pack sizes, and currencies on ONE requirement.
  const project = makeButtonProject(12, 3);
  const qTiered = makeQuote({
    id: 'q-btn-tiered',
    requirementId: 'control:button',
    packQty: 4,
    packPrice: 12,
    priceBreaks: [{ minPacks: 3, packPrice: 10 }],
    validUntil: '2027-01-10',
  });
  let state: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qTiered],
  });
  state = selectQuoteForRequirement(state, 'control:button', qTiered.id, {
    unit: 'each',
    qty: 12,
  });

  // Before orders: 3 packs needed -> tier price $10/pack applies ($30 outstanding, $30 design).
  const tieredInitial = lineOf(
    deriveProcurementDemand(project, state, { asOfDate: '2027-01-05' }),
    'control:button',
  );
  assert.equal(tieredInitial.packsToBuy, 3);
  assert.equal(tieredInitial.outstandingSpend, 30);
  assert.equal(tieredInitial.designValue, 30);

  // Price break freezes at order time: ordering 3 packs freezes $10/pack.
  const bulkOrderState = recordOrder(state, {
    requirementId: 'control:button',
    quoteId: qTiered.id,
    packsOrdered: 3,
  });
  assert.equal(required(bulkOrderState.orders[0]).packPriceAtOrder, 10);

  // Two auto-ID orders in different currencies & pack sizes (1×4 USD received + 2×2 EUR ordered = 8 units).
  let multiOrderState = recordOrder(state, {
    requirementId: 'control:button',
    quoteId: qTiered.id,
    packsOrdered: 1,
    orderedOn: '2027-01-02',
  });
  const firstOrderId = required(multiOrderState.orders[0]).id;
  multiOrderState = recordOrderReceipt(multiOrderState, firstOrderId, 1, '2027-01-04');
  multiOrderState = recordOrder(multiOrderState, {
    requirementId: 'control:button',
    supplierId: 'eu-shop',
    supplierName: 'EU Shop',
    unit: 'each',
    packQty: 2,
    packsOrdered: 2,
    packPriceAtOrder: 5,
    currency: 'EUR',
    orderedOn: '2027-01-05',
  });
  assert.equal(multiOrderState.orders.length, 2);
  assert.notEqual(required(multiOrderState.orders[0]).id, required(multiOrderState.orders[1]).id);

  // Evaluate AFTER quote expiry (2027-01-15) AND with quantity override (12 -> 16) to verify
  // expired-quote warning, snapshot drift warning, and mixed-currency committedTotals!
  const multiReport = deriveProcurementDemand(project, multiOrderState, {
    asOfDate: '2027-01-15',
    quantityOverrides: { 'control:button': 16 },
  });
  const multiLine = lineOf(multiReport, 'control:button');
  assert.equal(multiLine.grossNeeded, 16);
  assert.equal(multiLine.onHand, 3);
  assert.equal(multiLine.receivedUnits, 4);
  assert.equal(multiLine.committedUnits, 4);
  assert.equal(multiLine.remainingToBuyUnits, 5);
  assert.equal(multiLine.packsToBuy, 2);
  assert.equal(multiLine.committedOrderSpend, null);
  assert.equal(multiReport.committedTotals.hasMixedCurrencies, true);
  assert.deepEqual(multiReport.committedTotals.byCurrency, { EUR: 10, USD: 12 });
  assert.ok(multiReport.reviewHolds.some((h) => h.includes('expired')));
  assert.ok(multiReport.reviewHolds.some((h) => h.includes('quantity changed from 12 to 16')));

  // 2. Scope filtering on a docked cabinet project separates cabinet vs controller rows cleanly.
  const dockProj = await buildDockProject(japaneseFightStick(), japaneseFightStick());
  const receiverOrder = recordOrder(emptyProcurementState(), {
    id: 'ord-rx-scope',
    requirementId: 'dock:receiver',
    supplierId: 'shop',
    supplierName: 'Shop',
    unit: 'each',
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 50,
    currency: 'USD',
  });
  const cabinetOnly = deriveProcurementDemand(dockProj, receiverOrder, { scope: 'cabinet' });
  assert.equal(cabinetOnly.scope, 'cabinet');
  assert.equal(lineOf(cabinetOnly, 'dock:receiver').remainingToBuyUnits, 0);
  assert.equal(
    cabinetOnly.lines.some((l) => l.requirementId.startsWith('control:')),
    false,
  );

  const controllerOnly = deriveProcurementDemand(dockProj, receiverOrder, { scope: 'controller' });
  assert.equal(controllerOnly.scope, 'controller');
  assert.equal(
    controllerOnly.lines.some((l) => l.requirementId === 'dock:receiver'),
    false,
  );
  assert.ok(controllerOnly.reviewHolds.some((h) => h.includes('ord-rx-scope')));
});

void test('grouped demand with mixed pack sizes and line oversupply keeps pooled arithmetic consistent', () => {
  const project = fromController(defaultDesign());
  const rev = costRevision(project);
  let budget = emptyBudget();
  budget = addItem(
    budget,
    {
      id: 'custom-btn1',
      name: 'Player 1 buttons',
      category: 'controls',
      unit: 'each',
      quantity: 4,
      source: 'Player 1',
    },
    rev,
    { owned: 6, pack: 4, price: 12 },
  );
  budget = addItem(
    budget,
    {
      id: 'custom-btn2',
      name: 'Player 2 buttons',
      category: 'controls',
      unit: 'each',
      quantity: 4,
      source: 'Player 2',
    },
    rev,
    { owned: 0, pack: 5, price: 14 },
  );
  project.budget = budget;

  const qBtn1 = makeQuote({
    id: 'q-mixed-btn1',
    requirementId: 'custom-btn1',
    variantId: 'sanwa-obsf-30',
    sku: 'OBSF-30-MIX',
    unit: 'each',
    packQty: 4,
    packPrice: 12,
  });
  const qBtn2 = makeQuote({
    id: 'q-mixed-btn2',
    requirementId: 'custom-btn2',
    variantId: 'sanwa-obsf-30',
    sku: 'OBSF-30-MIX',
    unit: 'each',
    packQty: 5,
    packPrice: 14,
  });

  let state: ProcurementState = validateProcurementState({
    ...emptyProcurementState(),
    quotes: [qBtn1, qBtn2],
  });
  state = selectQuoteForRequirement(state, 'custom-btn1', qBtn1.id);
  state = selectQuoteForRequirement(state, 'custom-btn2', qBtn2.id);

  const report = deriveProcurementDemand(project, state);
  const btn1 = lineOf(report, 'custom-btn1');
  const btn2 = lineOf(report, 'custom-btn2');
  assert.equal(btn1.remainingToBuyUnits, 0);
  assert.equal(btn1.oversupplyUnits, 2);
  assert.equal(btn1.packsToBuy, 0);
  assert.equal(btn2.remainingToBuyUnits, 4);
  assert.equal(btn2.packsToBuy, 1);
  assert.equal(btn2.unitsToBuy, 5);
  assert.equal(btn2.surplusUnits, 1);

  const mixedGroup = required(
    report.grouped.find((g) => g.variantId === 'sanwa-obsf-30' && g.sku === 'OBSF-30-MIX'),
  );
  assert.deepEqual(mixedGroup.requirementIds, ['custom-btn1', 'custom-btn2']);
  assert.equal(mixedGroup.grossNeeded, 8);
  assert.equal(mixedGroup.onHand, 6);
  assert.equal(mixedGroup.remainingToBuyUnits, 2);
  assert.equal(mixedGroup.oversupplyUnits, 0);
  assert.equal(mixedGroup.selectedPackQty, null);
  assert.equal(mixedGroup.packsToBuy, null);
  assert.equal(mixedGroup.unitsToBuy, null);
  assert.equal(mixedGroup.surplusUnits, null);
  assert.ok(mixedGroup.unknownReasons.some((r) => r.includes('mixed pack sizes')));

  for (const group of report.grouped) {
    if (group.unitsToBuy !== null && group.remainingToBuyUnits !== null) {
      assert.equal(
        Number((group.unitsToBuy - group.remainingToBuyUnits).toPrecision(12)),
        group.surplusUnits,
      );
    }
  }

  // When pooled oversupply covers all grouped lines, mixed pack sizes require 0 packs cleanly.
  const coveredProject = structuredClone(project);
  const est = estimate(
    required(coveredProject.budget),
    costItems(coveredProject, 'controller'),
    rev,
  );
  coveredProject.budget = updateLine(
    required(coveredProject.budget),
    required(est.lines.find((l) => l.id === 'custom-btn1')),
    { owned: 10 },
  );
  const coveredReport = deriveProcurementDemand(coveredProject, state);
  const coveredGroup = required(
    coveredReport.grouped.find((g) => g.variantId === 'sanwa-obsf-30' && g.sku === 'OBSF-30-MIX'),
  );
  assert.equal(coveredGroup.grossNeeded, 8);
  assert.equal(coveredGroup.onHand, 10);
  assert.equal(coveredGroup.remainingToBuyUnits, 0);
  assert.equal(coveredGroup.oversupplyUnits, 2);
  assert.equal(coveredGroup.selectedPackQty, null);
  assert.equal(coveredGroup.packsToBuy, 0);
  assert.equal(coveredGroup.unitsToBuy, 0);
  assert.equal(coveredGroup.surplusUnits, 0);
  assert.deepEqual(coveredGroup.unknownReasons, []);
});

void test('cancelOrder refuses cancelling any order where packsReceived >= packsOrdered regardless of status', () => {
  const ordered = recordOrder(emptyProcurementState(), {
    id: 'ord-full-check',
    requirementId: 'control:button',
    supplierId: 'shop-a',
    supplierName: 'Shop A',
    unit: 'each',
    packQty: 4,
    packsOrdered: 2,
    packPriceAtOrder: 12,
    currency: 'USD',
  });
  const fullyReceived = recordOrderReceipt(ordered, 'ord-full-check', 2, '2027-01-08');
  assert.throws(
    () => cancelOrder(fullyReceived, 'ord-full-check', 'Attempt cancel after full receipt'),
    /already been fully received/,
  );

  // Even if an order with packsReceived >= packsOrdered carries a non-'received' status,
  // cancelOrder must refuse cancellation.
  const fullOrder = required(fullyReceived.orders[0]);
  const cancelledFullState: ProcurementState = {
    ...fullyReceived,
    orders: [{ ...fullOrder, status: 'cancelled' }],
  };
  assert.throws(
    () => cancelOrder(cancelledFullState, 'ord-full-check', 'Duplicate cancel on full receipt'),
    /already been fully received/,
  );

  const partialFullState: ProcurementState = {
    ...fullyReceived,
    orders: [{ ...fullOrder, status: 'partial' }],
  };
  assert.throws(() => cancelOrder(partialFullState, 'ord-full-check'));

  const orderedFullState: ProcurementState = {
    ...fullyReceived,
    orders: [{ ...fullOrder, status: 'ordered' }],
  };
  assert.throws(() => cancelOrder(orderedFullState, 'ord-full-check'));

  // A short-shipped received order (packsReceived < packsOrdered) can still be cancelled
  // to release the unreceived pack while preserving the received pack.
  const shortShippedState: ProcurementState = validateProcurementState({
    ...fullyReceived,
    orders: [{ ...fullOrder, packsReceived: 1, status: 'received' }],
  });
  const cancelledShort = cancelOrder(shortShippedState, 'ord-full-check', 'Short-shipped closed');
  assert.equal(required(cancelledShort.orders[0]).status, 'cancelled');
  assert.equal(required(cancelledShort.orders[0]).packsReceived, 1);
});
