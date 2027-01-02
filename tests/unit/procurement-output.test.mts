import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive, stageArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { publicCopy, sharedProject } from '../../.build/editor/editor/build-privacy.mjs';
import { emptyRecords } from '../../.build/editor/editor/build-records.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  addItem,
  emptyBudget,
  estimate,
  updateLine,
} from '../../.build/editor/editor/cost-model.mjs';
import { ensureConfigurations } from '../../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import {
  previewMeasurementChange,
  reference,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../../.build/editor/editor/enclosure-model.mjs';
import { japaneseFightStick } from '../../.build/editor/editor/fightstick-references.mjs';
import { proposeCatalogWiring } from '../../.build/editor/editor/harness-reconcile.mjs';
import { kitCatalog } from '../../.build/editor/editor/kit-catalog.mjs';
import { kitFrom, setKit, suggestedCoverage } from '../../.build/editor/editor/kit-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import {
  compareProcurementBaskets,
  type ProcurementBasket,
} from '../../.build/editor/editor/procurement-baskets.mjs';
import {
  cancelOrder,
  deriveProcurementDemand,
  recordOrder,
  recordOrderReceipt,
} from '../../.build/editor/editor/procurement-demand.mjs';
import {
  emptyProcurementState,
  redactProcurementForShare,
  roundCurrency,
  selectQuoteForRequirement,
  validateProcurementQuote,
  validateProcurementState,
  validateSupplierTerms,
  type ProcurementQuote,
  type ProcurementState,
} from '../../.build/editor/editor/procurement-model.mjs';
import {
  buildProcurementExportModel,
  parseProcurementCsv,
  procurementCsv,
  procurementSheetHtml,
  renderProcurementCsv,
  renderProcurementHtml,
  type ProcurementExportModel,
} from '../../.build/editor/editor/procurement-output.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { required } from '../tooling-helpers.mts';

function makeQuote(overrides: Partial<ProcurementQuote>): ProcurementQuote {
  return validateProcurementQuote({
    id: 'q-default',
    requirementId: 'control:button:sanwa-obsf-30',
    variantId: null,
    sourceKind: 'private-quote',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    sku: 'FA-SKU',
    label: 'Quoted component',
    url: 'https://focusattack.com/example-part/',
    unit: 'each',
    packQty: 1,
    currency: 'USD',
    packPrice: 10,
    quoteDate: '2027-01-01',
    validUntil: '2027-03-01',
    availability: 'in-stock',
    availabilityNote: 'In stock',
    matchStatus: 'exact-match',
    excluded: false,
    notes: '',
    ...overrides,
  });
}

async function buildTwinDockSourcedProject(mixed: boolean): Promise<ArtProject> {
  const baseCabinet = await buildLegend(required(legends.find((l) => l.id === 'dock')));
  const mount = required(baseCabinet.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  let dock = await ensureConfigurations(mount.source, 'Fighting', 'fight');
  const jp = japaneseFightStick();
  for (const slot of dock.slots) {
    const enc = sourceOf(dock, slot);
    const updated = (
      await previewMeasurementChange(enc, {
        ...reference(enc),
        source: await enclosureSnapshot(jp),
      })
    ).after;
    dock = await bindSlot(dock, await pinEnclosure(updated), slot.id);
  }
  const digest = await enclosureDigest(canonicalJson(dock));
  const nextMount = await mountSource(dock, baseCabinet.shell);
  const cabinet = { ...baseCabinet, mount: { ...nextMount, digest } };
  const panels = cabinetPanels(cabinet).filter((p) => p.id.startsWith('dock:'));
  const groups = wireGroups(panels);
  assert.equal(groups.length, 2);

  const baseProj: ArtProject = {
    version: 1,
    design: defaultDesign(),
    cabinet,
    artwork: emptyArtwork(),
  };
  const proposal = proposeCatalogWiring(baseProj, [
    {
      groupId: required(groups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      usbPassThroughId: 'neutrik-nausb-w-ab',
      playerLabel: 'Player 1',
    },
    {
      groupId: required(groups[1]).id,
      profileId: mixed ? 'gp2040-pico-r3' : 'brook-gen5-full',
      harnessIds: [mixed ? 'discrete-leads' : 'brook-fighting-board-cable'],
      usbPassThroughId: 'neutrik-nausb-w-ab',
      playerLabel: 'Player 2',
    },
  ]);
  assert.equal(proposal.holds.length, 0);

  return validateProject(
    JSON.parse(JSON.stringify({ ...baseProj, wiring: proposal.nextWiring })) as unknown,
  );
}

function reconcileBasketWithExports(
  model: ProcurementExportModel,
  csvText: string,
  htmlText: string,
  expectedBasket: ProcurementBasket,
): void {
  const parsed = parseProcurementCsv(csvText);
  assert.ok(csvText.startsWith('\ufeff'));
  assert.ok(csvText.endsWith('\r\n'));

  const itemRows = parsed.rows.filter((r) => r['Record'] === 'Item');
  const chargeRows = parsed.rows.filter((r) => r['Record'] === 'Supplier charges');
  const summaryRows = parsed.rows.filter((r) => r['Record'] === 'Summary');

  assert.equal(itemRows.length, model.lines.length);
  assert.equal(chargeRows.length, expectedBasket.supplierOrders.length);
  assert.equal(model.supplierGroups.length, expectedBasket.supplierOrders.length);

  // Row-by-row penny reconciliation between basket assignments, export model, CSV, and HTML.
  for (const assignment of expectedBasket.assignments) {
    const modelLine = required(
      model.lines.find((l) => l.requirementId === assignment.requirementId),
      `Missing export line ${assignment.requirementId}`,
    );
    const csvRow = required(
      itemRows.find((r) => r['Requirement ID'] === assignment.requirementId),
      `Missing CSV row ${assignment.requirementId}`,
    );
    assert.equal(modelLine.supplierId, assignment.supplierId);
    assert.equal(modelLine.packsToBuy, assignment.orderedPacks);
    assert.equal(modelLine.surplusUnits, assignment.surplusUnits);
    assert.equal(modelLine.lineSubtotal, assignment.lineSubtotal);

    assert.equal(csvRow['Supplier'], assignment.supplierName);
    assert.equal(csvRow['Packs to buy'], String(assignment.orderedPacks));
    assert.equal(csvRow['Surplus'], String(assignment.surplusUnits));
    assert.equal(csvRow['Pack price'], assignment.effectivePackPrice.toFixed(2));
    assert.equal(csvRow['Line subtotal'], assignment.lineSubtotal.toFixed(2));
    assert.equal(csvRow['Supplier subtotal'], '');
    assert.equal(csvRow['Order total'], '');
    assert.equal(csvRow['Delivered total'], '');
    assert.equal(csvRow['Build revision'], model.revision);

    assert.ok(htmlText.includes(assignment.sku), `HTML missing SKU ${assignment.sku}`);
    assert.ok(
      htmlText.includes(assignment.lineSubtotal.toFixed(2)),
      `HTML missing subtotal ${assignment.lineSubtotal.toFixed(2)}`,
    );
  }

  // Supplier-by-supplier penny reconciliation: sum(Item Line subtotal) === Supplier subtotal,
  // and Supplier subtotal - Discount + Shipping + Tax === Order total.
  let csvOrdersTotal = 0;
  for (const so of expectedBasket.supplierOrders) {
    const supItemRows = itemRows.filter(
      (r) => r['Supplier'] === so.supplierName && r['Line subtotal'] !== '',
    );
    const sumItemSubtotals = roundCurrency(
      supItemRows.reduce((acc, r) => acc + Number(r['Line subtotal']), 0),
    );
    const chargeRow = required(
      chargeRows.find((r) => r['Supplier'] === so.supplierName),
      `Missing CSV Supplier charges row for ${so.supplierName}`,
    );
    assert.equal(chargeRow['Line subtotal'], '');
    assert.equal(sumItemSubtotals, so.merchandiseSubtotal);
    assert.equal(chargeRow['Supplier subtotal'], so.merchandiseSubtotal?.toFixed(2));
    assert.equal(chargeRow['Discount'], so.discountApplied?.toFixed(2));
    assert.equal(chargeRow['Shipping'], so.shipping?.toFixed(2));
    assert.equal(chargeRow['Tax'], so.tax?.toFixed(2));
    assert.equal(chargeRow['Order total'], so.orderTotal?.toFixed(2));

    if (
      so.merchandiseSubtotal !== null &&
      so.discountApplied !== null &&
      so.shipping !== null &&
      so.tax !== null
    ) {
      const recomputed = roundCurrency(
        roundCurrency(so.merchandiseSubtotal - so.discountApplied + so.shipping) + so.tax,
      );
      assert.equal(recomputed, so.orderTotal);
      csvOrdersTotal = roundCurrency(csvOrdersTotal + recomputed);
    }
    assert.ok(htmlText.includes(so.supplierName), `HTML missing supplier ${so.supplierName}`);
    if (so.orderTotal !== null) {
      assert.ok(
        htmlText.includes(so.orderTotal.toFixed(2)),
        `HTML missing supplier total ${so.orderTotal.toFixed(2)}`,
      );
    }
  }

  // Grand delivered total reconciliation with contingency.
  if (expectedBasket.currency !== null && expectedBasket.deliveredTotal !== null) {
    const summaryRow = required(
      summaryRows.find((r) => r['Currency'] === expectedBasket.currency),
      `Missing Summary row for ${expectedBasket.currency}`,
    );
    const csvCont = Number(summaryRow['Contingency']);
    const csvDelivered = Number(summaryRow['Delivered total']);
    assert.equal(csvCont, expectedBasket.contingency);
    assert.equal(roundCurrency(csvOrdersTotal + csvCont), expectedBasket.deliveredTotal);
    assert.equal(csvDelivered, expectedBasket.deliveredTotal);
    assert.equal(model.totals.singleCurrencyDeliveredTotal, expectedBasket.deliveredTotal);
    assert.ok(htmlText.includes(expectedBasket.deliveredTotal.toFixed(2)));
  }
}

void test('compiled procurement-output runtime has zero hardware catalog imports', async () => {
  const compiled = await readFile(
    new URL('../../.build/editor/editor/procurement-output.mjs', import.meta.url),
    'utf8',
  );
  const runtimeImports = compiled.split('\n').filter((line) => /^\s*import\s/.test(line));
  assert.ok(runtimeImports.length > 0);
  for (const stmt of runtimeImports) {
    assert.doesNotMatch(stmt, /hardware\/catalog|hardware\/supplier-catalog|\.\.\/hardware\//);
  }
  assert.doesNotMatch(compiled, /\.\.\/hardware\//);
});

void test('full reproducible two-stick Twin dock E2E lifecycle: sourced parts, mixed Brook/Pico, consolidated vs split, #715 12-button orders, partial receipt, cancel, final receipt, zero demand, and JSON round-trip', async () => {
  const project = await buildTwinDockSourcedProject(true);
  const baseDemand = deriveProcurementDemand(project);

  // Locate sourced Twin dock rows (including exact #715 12-button Sanwa OBSF-30 row).
  const btnId = 'control:button:sanwa-obsf-30';
  const auxId = 'control:auxiliary:sanwa-obsf-24';
  const p1Board = required(baseDemand.lines.find((l) => l.variantId === 'brook-gen5-full'));
  const p2Board = required(baseDemand.lines.find((l) => l.variantId === 'gp2040-pico-r3'));
  const harnessId = 'catalog:harness:brook-fighting-board-cable';
  const neutrikId = 'catalog:usb:neutrik-nausb-w-ab';
  const usbBId = 'catalog:usb:internal-cable:usb-b';
  const usbMicroId = 'catalog:usb:internal-cable:usb-micro-b';

  const activeScopeIds = new Set([
    btnId,
    auxId,
    p1Board.requirementId,
    p2Board.requirementId,
    harnessId,
    neutrikId,
    usbBId,
    usbMicroId,
  ]);
  for (const id of activeScopeIds) {
    assert.ok(
      baseDemand.lines.some((l) => l.requirementId === id),
      `Expected Twin dock line ${id}`,
    );
  }
  assert.equal(required(baseDemand.lines.find((l) => l.requirementId === btnId)).grossNeeded, 12);

  // Set 3 on-hand Sanwa OBSF-30 buttons in Budget (exact #715 12-button case: 12 needed, 3 on hand, pack of 4 -> 3 packs).
  const initialBill = estimate(
    emptyBudget(),
    costItems(project, 'combined'),
    costRevision(project),
  );
  const btnCostLine = required(initialBill.lines.find((l) => l.id === btnId));
  project.budget = updateLine(emptyBudget(), btnCostLine, { owned: 3, pack: 4 });

  // Exclude structural shell / unknown-fastener lines in procurement selections to compare a clean
  // complete controls + electronics + harness order across Focus Attack and Retro Arcade Crafts.
  const excludedSelections = baseDemand.lines
    .filter((l) => !activeScopeIds.has(l.requirementId))
    .map((l) => ({
      requirementId: l.requirementId,
      acceptedQuoteId: null,
      locked: false,
      excluded: true,
    }));

  const suppliers = [
    validateSupplierTerms({
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      currency: 'USD',
      shipping: 11.95,
      freeShippingOver: 150,
      notes: 'Ships from US warehouse',
    }),
    validateSupplierTerms({
      supplierId: 'retro-arcade-crafts',
      supplierName: 'Retro Arcade Crafts',
      currency: 'USD',
      shipping: 8.5,
      freeShippingOver: 200,
      notes: 'Direct button & encoder bundle pricing',
    }),
  ];

  // Focus Attack covers all 8 items (enabling a complete consolidated basket).
  // Retro Arcade Crafts beats Focus Attack significantly on buttons & P2 Pico (enabling a cheaper split basket).
  const quotes: ProcurementQuote[] = [
    makeQuote({
      id: 'fa-btn-4pk',
      requirementId: btnId,
      variantId: 'sanwa-obsf-30',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'FA-OBSF30-4PK',
      label: 'Sanwa OBSF-30 4-pack (Black)',
      url: 'https://focusattack.com/sanwa-obsf-30-pushbutton/',
      unit: 'each',
      packQty: 4,
      packPrice: 12,
      sourceKind: 'catalog-reference',
    }),
    makeQuote({
      id: 'rac-btn-4pk',
      requirementId: btnId,
      variantId: 'sanwa-obsf-30',
      supplierId: 'retro-arcade-crafts',
      supplierName: 'Retro Arcade Crafts',
      sku: 'RAC-OBSF30-4PK',
      label: 'Sanwa OBSF-30 4-pack (Smoke)',
      url: 'https://retroarcadecrafts.com/products/sanwa-obsf-30',
      unit: 'each',
      packQty: 4,
      packPrice: 9.5,
      sourceKind: 'private-quote',
    }),
    makeQuote({
      id: 'fa-aux',
      requirementId: auxId,
      variantId: 'sanwa-obsf-24',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'FA-OBSF24-EA',
      label: 'Sanwa OBSF-24 24mm',
      unit: 'each',
      packQty: 1,
      packPrice: 2.75,
    }),
    makeQuote({
      id: 'rac-aux',
      requirementId: auxId,
      variantId: 'sanwa-obsf-24',
      supplierId: 'retro-arcade-crafts',
      supplierName: 'Retro Arcade Crafts',
      sku: 'RAC-OBSF24-EA',
      label: 'Sanwa OBSF-24 24mm',
      unit: 'each',
      packQty: 1,
      packPrice: 2.25,
    }),
    makeQuote({
      id: 'fa-brook-gen5',
      requirementId: p1Board.requirementId,
      variantId: 'brook-gen5-full',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'BRK-GEN5-FULL',
      label: 'Brook Gen-5 Fighting Board',
      unit: 'each',
      packQty: 1,
      packPrice: 54.95,
    }),
    makeQuote({
      id: 'fa-pico',
      requirementId: p2Board.requirementId,
      variantId: 'gp2040-pico-r3',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'FA-PICO-R3',
      label: 'Raspberry Pi Pico R3',
      unit: 'each',
      packQty: 1,
      packPrice: 12,
    }),
    makeQuote({
      id: 'rac-pico',
      requirementId: p2Board.requirementId,
      variantId: 'gp2040-pico-r3',
      supplierId: 'retro-arcade-crafts',
      supplierName: 'Retro Arcade Crafts',
      sku: 'RAC-PICO-R3',
      label: 'Raspberry Pi Pico R3 (GP2040-CE)',
      unit: 'each',
      packQty: 1,
      packPrice: 5.5,
    }),
    makeQuote({
      id: 'fa-harness',
      requirementId: harnessId,
      variantId: 'brook-fighting-board-cable',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'FA-UFB20PIN',
      label: '20-Pin Joystick/Button Harness',
      unit: 'harness',
      packQty: 1,
      packPrice: 12.95,
    }),
    makeQuote({
      id: 'fa-neutrik',
      requirementId: neutrikId,
      variantId: 'neutrik-nausb-w-ab',
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'NEUTRIK-NAUSB-W',
      label: 'Neutrik NAUSB-W Feed-Through',
      unit: 'each',
      packQty: 1,
      packPrice: 7.95,
    }),
    makeQuote({
      id: 'fa-usb-b',
      requirementId: usbBId,
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'FA-USBA-B-18',
      label: '18 in USB-A to USB-B internal cable',
      unit: 'cable',
      packQty: 1,
      packPrice: 4.5,
    }),
    makeQuote({
      id: 'fa-usb-micro',
      requirementId: usbMicroId,
      supplierId: 'focus-attack',
      supplierName: 'Focus Attack',
      sku: 'FA-USBA-MICRO-18',
      label: '18 in USB-A to Micro-B internal cable',
      unit: 'cable',
      packQty: 1,
      packPrice: 4.25,
    }),
  ];

  let state: ProcurementState = validateProcurementState({
    version: 1,
    quotes,
    suppliers,
    orders: [],
    selections: excludedSelections,
    contingencyPercent: 5,
    objective: 'lowest-cost',
    asOfDate: '2027-01-02',
  });

  // 1. Compare Consolidated vs Split and verify exact penny reconciliation for BOTH baskets.
  const demand0 = deriveProcurementDemand(project, state);
  const btnLine0 = required(demand0.lines.find((l) => l.requirementId === btnId));
  assert.equal(btnLine0.grossNeeded, 12);
  assert.equal(btnLine0.onHand, 3);
  assert.equal(btnLine0.remainingToBuyUnits, 9);
  assert.equal(btnLine0.packsToBuy, 3);
  assert.equal(btnLine0.surplusUnits, 3);

  const comparison = compareProcurementBaskets(demand0.lines, state);
  const consolidated = required(comparison.bestConsolidated);
  const split = required(comparison.bestSplit);
  assert.equal(consolidated.strategy, 'consolidated');
  assert.equal(consolidated.completeness, 'complete');
  assert.equal(split.strategy, 'split');
  assert.equal(split.completeness, 'complete');
  assert.notEqual(consolidated.deliveredTotal, split.deliveredTotal);

  for (const basket of [consolidated, split]) {
    const model = buildProcurementExportModel(project, state, {
      privacy: 'private-order-list',
      basket,
      basketReport: comparison,
    });
    const csv = renderProcurementCsv(model);
    const html = renderProcurementHtml(model);
    reconcileBasketWithExports(model, csv, html, basket);
  }

  // 2. Apply consolidated Focus Attack plan reversibly via selectQuoteForRequirement.
  for (const a of consolidated.assignments) {
    state = selectQuoteForRequirement(state, a.requirementId, a.quoteId, {
      revision: demand0.revision,
      unit: a.unit,
      qty: a.neededUnits,
    });
  }
  const appliedModel = buildProcurementExportModel(project, state, {
    privacy: 'private-order-list',
  });
  reconcileBasketWithExports(
    appliedModel,
    renderProcurementCsv(appliedModel),
    renderProcurementHtml(appliedModel),
    consolidated,
  );

  // 3. Exact #715 12-button order: record 2 of 3 packs ordered -> 1 pack left!
  state = recordOrder(state, {
    id: 'ord-btn-1',
    requirementId: btnId,
    quoteId: 'fa-btn-4pk',
    packsOrdered: 2,
    orderedOn: '2027-01-02',
    orderRef: 'FA-1001',
    notes: 'First wave of Sanwa OBSF-30 packs',
  });
  const demandOrdered = deriveProcurementDemand(project, state);
  const btnOrdered = required(demandOrdered.lines.find((l) => l.requirementId === btnId));
  assert.equal(btnOrdered.committedUnits, 8);
  assert.equal(btnOrdered.receivedUnits, 0);
  assert.equal(btnOrdered.remainingToBuyUnits, 1);
  assert.equal(btnOrdered.packsToBuy, 1);
  assert.equal(btnOrdered.surplusUnits, 3);

  const cmpOrdered = compareProcurementBaskets(demandOrdered.lines, state);
  const modelOrdered = buildProcurementExportModel(project, state, {
    privacy: 'private-order-list',
    basket: required(cmpOrdered.bestConsolidated),
    basketReport: cmpOrdered,
  });
  reconcileBasketWithExports(
    modelOrdered,
    renderProcurementCsv(modelOrdered),
    renderProcurementHtml(modelOrdered),
    required(cmpOrdered.bestConsolidated),
  );
  const csvOrderedRows = parseProcurementCsv(renderProcurementCsv(modelOrdered)).rows;
  const csvBtnOrdered = required(
    csvOrderedRows.find((r) => r['Record'] === 'Item' && r['Requirement ID'] === btnId),
  );
  assert.equal(csvBtnOrdered['Committed'], '8');
  assert.equal(csvBtnOrdered['Received'], '0');
  assert.equal(csvBtnOrdered['Remaining to buy'], '1');
  assert.equal(csvBtnOrdered['Packs to buy'], '1');

  // 4. Partial receipt (1 of 2 packs received) -> STILL 1 pack left, NEVER double-counted!
  state = recordOrderReceipt(state, 'ord-btn-1', 1, '2027-01-05');
  const demandPartial = deriveProcurementDemand(project, state);
  const btnPartial = required(demandPartial.lines.find((l) => l.requirementId === btnId));
  assert.equal(btnPartial.committedUnits, 4);
  assert.equal(btnPartial.receivedUnits, 4);
  assert.equal(btnPartial.remainingToBuyUnits, 1);
  assert.equal(btnPartial.packsToBuy, 1);
  assert.equal(btnPartial.surplusUnits, 3);

  const csvPartial = parseProcurementCsv(
    procurementCsv(project, state, { privacy: 'private-order-list' }),
  );
  const csvBtnPartial = required(
    csvPartial.rows.find((r) => r['Record'] === 'Item' && r['Requirement ID'] === btnId),
  );
  assert.equal(csvBtnPartial['Committed'], '4');
  assert.equal(csvBtnPartial['Received'], '4');
  assert.equal(csvBtnPartial['Packs to buy'], '1');
  const htmlPartial = procurementSheetHtml(project, state, { privacy: 'private-order-list' });
  assert.match(htmlPartial, /1\/2 pk/);
  assert.match(htmlPartial, /FA-1001/);

  // 5. Cancel the partially received order -> preserves the 1 received pack (4 units), releases the unreceived pack -> 5 remaining -> 2 packs left!
  state = cancelOrder(state, 'ord-btn-1', 'Backordered second pack cancelled');
  const demandCancelled = deriveProcurementDemand(project, state);
  const btnCancelled = required(demandCancelled.lines.find((l) => l.requirementId === btnId));
  assert.equal(btnCancelled.committedUnits, 0);
  assert.equal(btnCancelled.receivedUnits, 4);
  assert.equal(btnCancelled.remainingToBuyUnits, 5);
  assert.equal(btnCancelled.packsToBuy, 2);
  assert.equal(btnCancelled.surplusUnits, 3);

  // 6. Re-order remaining 2 button packs + all remaining active items and record final receipts -> zero demand!
  const beforeFinal = deriveProcurementDemand(project, state);
  let seq = 2;
  for (const line of beforeFinal.lines) {
    if (line.excluded || !line.packsToBuy || line.packsToBuy <= 0) continue;
    const orderId = `ord-final-${seq++}`;
    state = recordOrder(state, {
      id: orderId,
      requirementId: line.requirementId,
      quoteId: required(line.selectedQuoteId),
      packsOrdered: line.packsToBuy,
      orderedOn: '2027-01-06',
      orderRef: `FA-200${seq}`,
    });
    state = recordOrderReceipt(state, orderId, line.packsToBuy, '2027-01-09');
  }

  const demandFinal = deriveProcurementDemand(project, state);
  const btnFinal = required(demandFinal.lines.find((l) => l.requirementId === btnId));
  assert.equal(btnFinal.receivedUnits, 12);
  assert.equal(btnFinal.committedUnits, 0);
  assert.equal(btnFinal.remainingToBuyUnits, 0);
  assert.equal(btnFinal.oversupplyUnits, 3);
  assert.equal(btnFinal.packsToBuy, 0);

  const zeroModel = buildProcurementExportModel(project, state, { privacy: 'private-order-list' });
  const zeroCsv = renderProcurementCsv(zeroModel);
  const zeroHtml = renderProcurementHtml(zeroModel);

  assert.equal(zeroModel.isZeroDemand, true);
  assert.ok(zeroModel.zeroDemandMessage?.includes('Zero remaining packs to buy'));
  assert.equal(zeroModel.totals.totalPacksToBuy, 0);
  assert.equal(zeroModel.totals.singleCurrencyDeliveredTotal, 0);
  assert.equal(zeroModel.supplierGroups.length, 0);
  assert.ok(zeroModel.recordedOrders.length >= 9);

  const zeroParsed = parseProcurementCsv(zeroCsv);
  const zeroSummary = required(zeroParsed.rows.find((r) => r['Record'] === 'Summary'));
  assert.equal(zeroSummary['Status'], 'Zero demand');
  assert.equal(zeroSummary['Packs to buy'], '0');
  assert.equal(zeroSummary['Delivered total'], '0.00');
  assert.equal(zeroSummary['Build revision'], zeroModel.revision);
  assert.ok(zeroParsed.rows.some((r) => r['Record'] === 'Recorded order'));
  assert.match(zeroHtml, /Zero remaining packs to buy/);
  assert.match(zeroHtml, /Recorded orders &amp; receipts/);
  assert.ok(zeroHtml.includes(zeroModel.revision));

  // 7. Reopen / re-derive from serialized JSON -> byte-for-byte identical model, CSV, and HTML!
  const reopenedProject = await validateProject(JSON.parse(JSON.stringify(project)) as unknown);
  const reopenedState = validateProcurementState(JSON.parse(JSON.stringify(state)) as unknown);
  assert.equal(
    procurementCsv(reopenedProject, reopenedState, { privacy: 'private-order-list' }),
    zeroCsv,
  );
  assert.equal(
    procurementSheetHtml(reopenedProject, reopenedState, { privacy: 'private-order-list' }),
    zeroHtml,
  );
});

void test('exports stay complete regardless of active UI filters and produce meaningful zero-demand output when all items are excluded', () => {
  const project = fromController(defaultDesign());
  const fullModel = buildProcurementExportModel(project, emptyProcurementState(), {
    privacy: 'shared-design',
  });
  const filteredModel = buildProcurementExportModel(project, emptyProcurementState(), {
    privacy: 'shared-design',
    uiFilterActive: true,
    uiFilterDescription: 'Status: To buy · Search: Stick',
  });
  assert.equal(filteredModel.lines.length, fullModel.lines.length);
  assert.ok(filteredModel.lines.length >= 3);
  assert.equal(filteredModel.uiFilterActive, true);
  assert.match(required(filteredModel.uiFilterNote), /regardless of view filter/);
  assert.match(renderProcurementHtml(filteredModel), /regardless of view filter.*Status: To buy/);
  assert.match(renderProcurementCsv(filteredModel), /regardless of view filter/);

  // Zero active lines when every line is excluded.
  const allExcludedState = validateProcurementState({
    version: 1,
    quotes: [],
    suppliers: [],
    orders: [],
    selections: fullModel.lines.map((l) => ({
      requirementId: l.requirementId,
      acceptedQuoteId: null,
      locked: false,
      excluded: true,
    })),
  });
  const emptyModel = buildProcurementExportModel(project, allExcludedState, {
    privacy: 'private-order-list',
  });
  assert.equal(emptyModel.isZeroDemand, true);
  assert.equal(emptyModel.lines.length, 0);
  assert.equal(emptyModel.excludedLines.length, fullModel.lines.length);
  assert.match(required(emptyModel.zeroDemandMessage), /No active requirements/);
  assert.match(renderProcurementHtml(emptyModel), /No active requirements/);
  assert.equal(
    parseProcurementCsv(renderProcurementCsv(emptyModel)).rows.find(
      (r) => r['Record'] === 'Summary',
    )?.['Status'],
    'Zero demand',
  );
});

void test('default shared-design privacy redacts 100% of private quotes, suppliers, orders, notes, prices, and private URLs across JSON, CSV, and HTML', async () => {
  const project = fromController(defaultDesign());
  const rev = costRevision(project);
  const items = costItems(project, 'controller');
  const bill = estimate(emptyBudget(), items, rev);
  const btn = required(bill.lines.find((l) => l.id === 'control:button'));

  let budget = updateLine(emptyBudget(), btn, {
    price: 42.75,
    vendor: 'SECRET_BUDGET_VENDOR',
    url: 'https://secret-budget.example/quote',
    date: '2026-12-20',
    notes: 'SECRET_BUDGET_NOTE',
  });
  budget = addItem(
    budget,
    {
      id: 'custom-secret',
      name: 'Custom latch',
      category: 'hardware',
      unit: 'each',
      quantity: 2,
      source: 'SECRET_CUSTOM_SOURCE',
    },
    rev,
    { price: 19.5, vendor: 'SECRET_CUSTOM_VENDOR', notes: 'SECRET_CUSTOM_NOTE' },
  );
  const happ = required(kitCatalog.find((k) => k.id === 'happ'));
  budget = suggestedCoverage(setKit(budget, kitFrom(happ)), items);
  if (budget.kit) {
    budget.kit.url = 'https://secret-kit.example/bundle';
    budget.kit.source = 'SECRET_KIT_SOURCE';
    const firstPart = required(budget.kit.parts[0]);
    firstPart.hint = 'SECRET_KIT_HINT';
    firstPart.url = 'https://secret-kit.example/part';
  }
  project.budget = budget;
  project.records = {
    ...emptyRecords(),
    purchases: [
      {
        id: btn.id,
        revision: 'a1b2c3d4',
        supplier: 'SECRET_LEGACY_SUPPLIER',
        status: 'ordered',
        packs: 1,
      },
    ],
  };

  let state: ProcurementState = validateProcurementState({
    version: 1,
    quotes: [
      makeQuote({
        id: 'q-priv-btn',
        requirementId: btn.id,
        sourceKind: 'private-quote',
        supplierId: 'secret-seller',
        supplierName: 'SECRET_PRIVATE_SELLER',
        sku: 'SECRET-SKU-999',
        label: 'SECRET_PRIVATE_QUOTE_LABEL',
        url: 'https://secret-private.example/item',
        unit: 'each',
        packQty: 2,
        currency: 'USD',
        packPrice: 88.88,
        quoteDate: '2026-12-29',
        notes: 'SECRET_QUOTE_NOTE',
      }),
      makeQuote({
        id: 'q-cat-btn',
        requirementId: 'custom-secret',
        sourceKind: 'catalog-reference',
        supplierId: 'focus-attack',
        supplierName: 'SECRET_CATALOG_SELLER',
        sku: 'SECRET-CAT-SKU',
        label: 'SECRET_CATALOG_LABEL',
        url: 'https://secret-catalog.example/latch',
        unit: 'each',
        packQty: 1,
        currency: 'USD',
        packPrice: 33.33,
        quoteDate: '2026-12-28',
        notes: 'SECRET_CATALOG_NOTE',
      }),
    ],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'secret-seller',
        supplierName: 'SECRET_PRIVATE_SELLER',
        currency: 'USD',
        shipping: 14.25,
        notes: 'SECRET_SUPPLIER_TERMS_NOTE',
      }),
      validateSupplierTerms({
        supplierId: 'focus-attack',
        supplierName: 'SECRET_CATALOG_SELLER',
        currency: 'USD',
        shipping: 6,
        notes: 'SECRET_CATALOG_TERMS_NOTE',
      }),
    ],
    orders: [],
    selections: [],
    asOfDate: '2027-01-02',
  });
  state = selectQuoteForRequirement(state, btn.id, 'q-priv-btn');
  state = recordOrder(state, {
    id: 'ord-secret-1',
    requirementId: btn.id,
    quoteId: 'q-priv-btn',
    packsOrdered: 1,
    orderedOn: '2027-01-01',
    orderRef: 'SECRET_ORDER_REF',
    notes: 'SECRET_ORDER_NOTE',
  });

  // JSON privacy boundary: default share strips procurement state & private project fields.
  assert.equal(redactProcurementForShare(state, false), undefined);
  assert.deepEqual(redactProcurementForShare(state, true), state);
  const publicProj = await sharedProject(project, publicCopy());
  const publicJson = JSON.stringify(publicProj);

  // Even if caller passes precomputed private demand/basket while leaving privacy at default,
  // shared-design MUST ignore private caches and emit zero secret strings.
  const privateDemand = deriveProcurementDemand(project, state);
  const privateComparison = compareProcurementBaskets(privateDemand.lines, state);
  const defaultCsv = procurementCsv(project, state, {
    demandReport: privateDemand,
    basket: privateComparison.recommended,
    basketReport: privateComparison,
  });
  const defaultHtml = procurementSheetHtml(project, state, {
    demandReport: privateDemand,
    basket: privateComparison.recommended,
    basketReport: privateComparison,
  });

  const secrets = [
    'SECRET_BUDGET_VENDOR',
    'SECRET_BUDGET_NOTE',
    'secret-budget.example',
    'SECRET_CUSTOM_SOURCE',
    'SECRET_CUSTOM_VENDOR',
    'SECRET_CUSTOM_NOTE',
    'SECRET_KIT_SOURCE',
    'SECRET_KIT_HINT',
    'secret-kit.example',
    'SECRET_LEGACY_SUPPLIER',
    'SECRET_PRIVATE_SELLER',
    'SECRET-SKU-999',
    'SECRET_PRIVATE_QUOTE_LABEL',
    'secret-private.example',
    'SECRET_QUOTE_NOTE',
    'SECRET_CATALOG_SELLER',
    'SECRET-CAT-SKU',
    'SECRET_CATALOG_LABEL',
    'secret-catalog.example',
    'SECRET_CATALOG_NOTE',
    'SECRET_CATALOG_TERMS_NOTE',
    'SECRET_SUPPLIER_TERMS_NOTE',
    'SECRET_ORDER_REF',
    'SECRET_ORDER_NOTE',
    '88.88',
    '42.75',
    '33.33',
    '19.50',
    '14.25',
    '2026-12-29',
    '2026-12-20',
  ];

  for (const secret of secrets) {
    assert.ok(!publicJson.includes(secret), `Shared JSON leaked "${secret}"`);
    assert.ok(!defaultCsv.includes(secret), `Default shared CSV leaked "${secret}"`);
    assert.ok(!defaultHtml.includes(secret), `Default shared HTML leaked "${secret}"`);
  }
  assert.ok(!defaultCsv.includes('USD'), 'Default shared CSV leaked currency USD');
  assert.ok(!defaultHtml.includes('USD'), 'Default shared HTML leaked currency USD');
  assert.doesNotMatch(
    defaultCsv,
    /"Supplier"|"Pack price"|"Line subtotal"|"Order total"|"Committed"/,
  );
  assert.doesNotMatch(defaultHtml, /<a\b/i);

  // Explicit private-order-list opt-in includes supplier, SKU, order ref, and safe https link.
  const privCsv = procurementCsv(project, state, { privacy: 'private-order-list' });
  const privHtml = procurementSheetHtml(project, state, { privacy: 'private-order-list' });
  assert.ok(privCsv.includes('SECRET_PRIVATE_SELLER'));
  assert.ok(privCsv.includes('SECRET_ORDER_REF'));
  assert.ok(privHtml.includes('SECRET_PRIVATE_SELLER'));
  assert.ok(privHtml.includes('SECRET_ORDER_REF'));
  assert.match(
    privHtml,
    /href="https:\/\/secret-catalog\.example\/latch" rel="noopener noreferrer"/,
  );
});

void test('hostile payloads: formula starters (incl. NFKC fullwidth), XSS markup, unsafe URLs, RFC 4180 commas/quotes/CRLF, and non-ASCII UTF-8', () => {
  // 1. Fail-closed schema validation rejects unsafe URL schemes before state construction.
  for (const badUrl of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '/relative/unsafe/path',
    'ftp://example.com/file',
  ]) {
    assert.throws(() => makeQuote({ url: badUrl }), /safe http:\/\/ or https:\/\//i);
  }

  const project = fromController(defaultDesign());
  const rev = costRevision(project);
  let budget = emptyBudget();

  // 2. Hostile Budget custom items exercising raw control chars, leading space/tab, CRLF,
  // quotes, commas, HTML/XSS tags, NFKC fullwidth formula starters, and non-ASCII UTF-8.
  const hostilePayloads: readonly {
    readonly id: string;
    readonly name: string;
    readonly vendor: string;
    readonly url: string;
    readonly notes: string;
  }[] = [
    {
      id: 'custom-h-eq',
      name: '=HYPERLINK("http://evil")',
      vendor: "+cmd|' /C calc'!A0",
      url: '',
      notes: ' =1+1',
    },
    {
      id: 'custom-h-minus',
      name: '-2+3',
      vendor: '@SUM(A1:A2)',
      url: '',
      notes: '\t=1+1',
    },
    {
      id: 'custom-h-fullwidth',
      name: '＝HYPERLINK("http://evil")',
      vendor: '＋1+1',
      url: '',
      notes: '－2+3',
    },
    {
      id: 'custom-h-xss-crlf',
      name: '<script>alert(1)</script>, "quoted"\r\nLine 2',
      vendor: '<img src=x onerror=alert(1)>',
      url: '',
      notes: '＠SUM(A1:A2)',
    },
    {
      id: 'custom-h-unicode',
      name: '三和 Sanwa Ø30 mm · Café €12 / £10',
      vendor: 'Café Arcade €',
      url: 'https://focusattack.com/sanwa-obsf-30/?color=blue',
      notes: 'Ø30 mm · 三和 · £10 · €12',
    },
  ];

  for (const h of hostilePayloads) {
    budget = addItem(
      budget,
      {
        id: h.id,
        name: h.name,
        category: 'controls',
        unit: 'each',
        quantity: 2,
        source: 'Hostile',
      },
      rev,
      { vendor: h.vendor, url: h.url, notes: h.notes, price: 5 },
    );
  }
  project.budget = budget;

  // 3. Valid ProcurementQuote with formula-like SKU/supplier/notes and non-ASCII UTF-8.
  const state = validateProcurementState({
    version: 1,
    quotes: [
      makeQuote({
        id: 'q-hostile-quote',
        requirementId: 'custom-h-unicode',
        supplierId: 'cafe-arcade',
        supplierName: 'Café Arcade €',
        sku: '＝SKU-Ø30, "Sanwa"',
        label: '三和 Sanwa Ø30 mm · Café',
        url: 'https://focusattack.com/sanwa-obsf-30/?color=blue',
        unit: 'each',
        packQty: 1,
        currency: 'EUR',
        packPrice: 12.5,
        notes: '£10 equiv · 三和',
      }),
    ],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'cafe-arcade',
        supplierName: 'Café Arcade €',
        currency: 'EUR',
        shipping: 4,
        notes: 'EU flat post €4',
      }),
    ],
    orders: [],
    selections: [],
  });

  const csv = procurementCsv(project, state, { privacy: 'private-order-list' });
  const html = procurementSheetHtml(project, state, { privacy: 'private-order-list' });
  const parsed = parseProcurementCsv(csv);

  const byId = (id: string) =>
    required(
      parsed.rows.find((r) => r['Record'] === 'Item' && r['Requirement ID'] === id),
      `Missing hostile CSV row ${id}`,
    );

  // Every formula starter at cell position 0 (raw and NFKC fullwidth) must be prefixed with `'`.
  assert.equal(byId('custom-h-eq')['Item'], `'=HYPERLINK("http://evil")`);
  assert.equal(byId('custom-h-eq')['Supplier'], `'+cmd|' /C calc'!A0`);
  assert.equal(byId('custom-h-minus')['Item'], `'-2+3`);
  assert.equal(byId('custom-h-minus')['Supplier'], `'@SUM(A1:A2)`);
  assert.equal(byId('custom-h-fullwidth')['Item'], `'＝HYPERLINK("http://evil")`);
  assert.equal(byId('custom-h-fullwidth')['Supplier'], `'＋1+1`);
  assert.equal(byId('custom-h-unicode')['SKU / options']?.startsWith(`'＝SKU-Ø30, "Sanwa"`), true);

  // Embedded commas, quotes, and CRLF newlines survive RFC 4180 round-trip cleanly.
  assert.ok(
    byId('custom-h-xss-crlf')['Item']?.includes('<script>alert(1)</script>, "quoted"\r\nLine 2'),
  );
  assert.equal(
    byId('custom-h-unicode')['URL'],
    'https://focusattack.com/sanwa-obsf-30/?color=blue',
  );

  // HTML escaping: zero raw <script>, zero raw <img>, zero unsafe hrefs.
  assert.doesNotMatch(html, /<script\b/i);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /href\s*=\s*"(?:javascript:|data:|vbscript:|\/relative)/i);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(
    html.includes(
      '<a href="https://focusattack.com/sanwa-obsf-30/?color=blue" rel="noopener noreferrer">Seller link</a>',
    ),
  );
  assert.match(html, /default-src 'none'/);
  assert.match(html, /@media print/);

  // Non-ASCII UTF-8 preserved cleanly in both CSV and HTML.
  for (const token of ['€', '£', 'Ø30 mm', '三和 Sanwa', 'Café']) {
    assert.ok(csv.includes(token), `CSV dropped UTF-8 token "${token}"`);
    assert.ok(html.includes(token), `HTML dropped UTF-8 token "${token}"`);
  }

  // 4. Direct defense-in-depth checks at CSV cell position 0 for every formula starter
  // (including leading space, tab, CR, and fullwidth ＝/＋/－/＠) and every unsafe URL scheme.
  const baseModel = buildProcurementExportModel(project, state, { privacy: 'private-order-list' });
  const formulaStarters = [
    '=HYPERLINK("http://evil")',
    "+cmd|' /C calc'!A0",
    '-2+3',
    '@SUM(A1:A2)',
    ' =1+1',
    '\t=1+1',
    '\r\n+1+1',
    '＝HYPERLINK("http://evil")',
    '＋1+1',
    '－2+3',
    '＠SUM(A1:A2)',
  ];
  const firstLine = required(baseModel.lines[0]);
  for (const payload of formulaStarters) {
    const m: ProcurementExportModel = {
      ...baseModel,
      lines: [{ ...firstLine, label: payload, unresolvedReasons: [], notes: payload }],
    };
    const parsedFormula = parseProcurementCsv(renderProcurementCsv(m));
    const itemRow = required(parsedFormula.rows.find((r) => r['Record'] === 'Item'));
    assert.ok(
      itemRow['Item']?.startsWith("'"),
      `Formula payload not neutralized in Item: ${JSON.stringify(payload)} -> ${JSON.stringify(itemRow['Item'])}`,
    );
    assert.ok(
      itemRow['Notes']?.startsWith("'"),
      `Formula payload not neutralized in Notes: ${JSON.stringify(payload)} -> ${JSON.stringify(itemRow['Notes'])}`,
    );
  }

  const poisonedUrls = [
    'javascript:alert(99)',
    'data:text/html,<script>alert(99)</script>',
    'vbscript:msgbox(99)',
    '/relative/path',
  ];
  for (const badUrl of poisonedUrls) {
    const poisonedModel: ProcurementExportModel = {
      ...baseModel,
      lines: baseModel.lines.map((l) => ({ ...l, url: badUrl })),
      supplierGroups: baseModel.supplierGroups.map((g) => ({
        ...g,
        lines: g.lines.map((l) => ({ ...l, url: badUrl })),
      })),
    };
    const pHtml = renderProcurementHtml(poisonedModel);
    const pCsv = renderProcurementCsv(poisonedModel);
    assert.doesNotMatch(pHtml, /<a\b/i, `Poisoned URL rendered link: ${badUrl}`);
    assert.ok(!pHtml.includes(badUrl), `Poisoned URL leaked in HTML: ${badUrl}`);
    assert.ok(!pCsv.includes(badUrl), `Poisoned URL leaked in CSV: ${badUrl}`);
  }
});

void test('matched Brook Gen-5 Twin dock reconciles single-counted premade harnesses and 2x USB-B cables cleanly', async () => {
  const matchedProject = await buildTwinDockSourcedProject(false);
  const demand = deriveProcurementDemand(matchedProject);
  const harness = required(
    demand.lines.find((l) => l.requirementId === 'catalog:harness:brook-fighting-board-cable'),
  );
  const usbB = required(
    demand.lines.find((l) => l.requirementId === 'catalog:usb:internal-cable:usb-b'),
  );
  assert.equal(harness.grossNeeded, 2);
  assert.equal(usbB.grossNeeded, 2);
  assert.equal(
    demand.lines.find((l) => l.requirementId === 'catalog:usb:internal-cable:usb-micro-b'),
    undefined,
  );
  const csv = procurementCsv(matchedProject, emptyProcurementState());
  const parsed = parseProcurementCsv(csv);
  assert.equal(
    parsed.rows.find((r) => r['Requirement ID'] === harness.requirementId)?.['Gross needed'],
    '2',
  );
  assert.equal(
    parsed.rows.find((r) => r['Requirement ID'] === usbB.requirementId)?.['Gross needed'],
    '2',
  );
});

void test('multi-currency baskets and unknown supplier shipping stay separate and honest without silent conversion or zero fabrication', () => {
  const project = fromController(defaultDesign());
  const state = validateProcurementState({
    version: 1,
    quotes: [
      makeQuote({
        id: 'q-usd-btn',
        requirementId: 'control:button',
        supplierId: 'us-shop',
        supplierName: 'US Arcade Shop',
        sku: 'US-BTN',
        currency: 'USD',
        packQty: 1,
        packPrice: 3,
      }),
      makeQuote({
        id: 'q-eur-stk',
        requirementId: 'control:stick',
        supplierId: 'eu-shop',
        supplierName: 'EU Arcade Shop',
        sku: 'EU-STK',
        currency: 'EUR',
        packQty: 1,
        packPrice: 22,
      }),
    ],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'us-shop',
        supplierName: 'US Arcade Shop',
        currency: 'USD',
        shipping: 7,
        notes: '',
      }),
      validateSupplierTerms({
        supplierId: 'eu-shop',
        supplierName: 'EU Arcade Shop',
        currency: 'EUR',
        shipping: null,
        notes: 'Shipping quoted at checkout',
      }),
    ],
    orders: [],
    selections: [],
  });

  const model = buildProcurementExportModel(project, state, { privacy: 'private-order-list' });
  assert.equal(model.totals.hasMixedCurrencies, true);
  assert.deepEqual(model.totals.currencies, ['EUR', 'USD']);
  assert.equal(model.totals.singleCurrencyDeliveredTotal, null);
  assert.equal(model.totals.hasUnknownAmounts, true);

  const euGroup = required(model.supplierGroups.find((g) => g.supplierId === 'eu-shop'));
  assert.equal(euGroup.shipping, null);
  assert.equal(euGroup.orderTotal, null);

  const csv = renderProcurementCsv(model);
  const parsed = parseProcurementCsv(csv);
  const euCharge = required(
    parsed.rows.find(
      (r) => r['Record'] === 'Supplier charges' && r['Supplier'] === 'EU Arcade Shop',
    ),
  );
  assert.equal(euCharge['Shipping'], 'Unknown');
  assert.equal(euCharge['Order total'], 'Unknown');

  const summaryRows = parsed.rows.filter((r) => r['Record'] === 'Summary');
  assert.equal(summaryRows.length, 2);
  assert.equal(
    required(summaryRows.find((r) => r['Currency'] === 'EUR'))['Delivered total'],
    'Unknown',
  );

  const html = renderProcurementHtml(model);
  assert.match(html, /EUR, USD \(not summed\)/);
  assert.ok(html.includes('Unknown'));
});

void test('parseProcurementCsv rejects unterminated quotes and ragged row lengths fail-closed', () => {
  assert.throws(() => parseProcurementCsv('"A","B"\r\n"unterminated'), /unterminated/i);
  assert.throws(() => parseProcurementCsv('"A","B"\r\n"only-one"'), /expected 2 columns/i);
});

void test('Default shareable ZIP strips records.procurement while explicit full backup ZIP round-trips completely', async () => {
  const base = fromController(defaultDesign());
  const demand = deriveProcurementDemand(base, emptyProcurementState());
  const firstLine = required(demand.lines.find((l) => !l.excluded && l.packsToBuy !== null));
  const secretSeller = 'Secret Boutique Arcade Desk';
  const secretNote = 'PRIVATE-TOKEN-9942-DO-NOT-SHARE';
  const secretUrl = 'https://private.example.test/quote/9942';

  const orderState = recordOrder(emptyProcurementState(), {
    id: 'ord-zip-1',
    requirementId: firstLine.requirementId,
    supplierId: 'secret-boutique',
    supplierName: secretSeller,
    sku: 'PRIV-SKU-9942',
    unit: firstLine.unit,
    packQty: 1,
    packsOrdered: 1,
    packPriceAtOrder: 17.25,
    currency: 'USD',
    orderedOn: '2027-01-02',
    orderRef: 'PO-SECRET-9942',
    notes: secretNote,
  });

  const procState = validateProcurementState({
    version: 1,
    quotes: [
      makeQuote({
        id: 'q-zip-secret',
        requirementId: firstLine.requirementId,
        supplierId: 'secret-boutique',
        supplierName: secretSeller,
        sku: 'PRIV-SKU-9942',
        label: firstLine.label,
        url: secretUrl,
        unit: firstLine.unit,
        packQty: 1,
        currency: 'USD',
        packPrice: 17.25,
        availabilityNote: secretNote,
        notes: secretNote,
      }),
    ],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'secret-boutique',
        supplierName: secretSeller,
        currency: 'USD',
        shipping: 9.5,
        notes: secretNote,
      }),
    ],
    orders: orderState.orders,
    selections: [
      {
        requirementId: firstLine.requirementId,
        acceptedQuoteId: 'q-zip-secret',
        previousQuoteId: null,
        locked: true,
        excluded: false,
      },
    ],
  });

  const fullProject = await validateProject({
    ...base,
    records: { ...emptyRecords(), procurement: procState },
  });

  // Omitting explicit state argument: private export reads project.records.procurement, shared omits it!
  const autoPrivateCsv = procurementCsv(fullProject, undefined, { privacy: 'private-order-list' });
  const autoSharedCsv = procurementCsv(fullProject);
  const parsedShared = parseProcurementCsv(autoSharedCsv);
  assert.ok(autoPrivateCsv.includes(secretSeller));
  assert.ok(autoPrivateCsv.includes('PRIV-SKU-9942'));
  assert.equal(autoSharedCsv.includes(secretSeller), false);
  assert.equal(autoSharedCsv.includes(secretNote), false);
  assert.equal(autoSharedCsv.includes('/quote/9942'), false);
  assert.equal(autoSharedCsv.includes('PO-SECRET-9942'), false);
  assert.equal(
    parsedShared.rows.some((r) => Boolean(r['URL'])),
    false,
  );

  // 1. Default shareable ZIP (`publicCopy()`) strips 100% of procurement records.
  const shareable = await sharedProject(fullProject, publicCopy());
  const shareableZip = await buildArtArchive(shareable, references(shareable), new ArtSources());
  const shareableBytes = Buffer.from(await shareableZip.arrayBuffer()).toString('utf8');
  assert.equal(shareableBytes.includes(secretSeller), false);
  assert.equal(shareableBytes.includes(secretNote), false);
  assert.equal(shareableBytes.includes('/quote/9942'), false);
  assert.equal(shareableBytes.includes('PO-SECRET-9942'), false);
  const stagedShared = await stageArtArchive(
    shareableZip,
    validateProject,
    references,
    fromController,
  );
  assert.equal(stagedShared.project.records?.procurement, undefined);

  // 2. Partial ZIP (`costs: true, notes: false`) keeps quotes/orders but strips ALL notes & availabilityNote.
  const costOnly = await sharedProject(fullProject, {
    notes: false,
    costs: true,
    measurements: false,
  });
  const costOnlyZip = await buildArtArchive(costOnly, references(costOnly), new ArtSources());
  const costOnlyBytes = Buffer.from(await costOnlyZip.arrayBuffer()).toString('utf8');
  assert.equal(costOnlyBytes.includes(secretNote), false);
  const stagedCostOnly = await stageArtArchive(
    costOnlyZip,
    validateProject,
    references,
    fromController,
  );
  assert.equal(stagedCostOnly.project.records?.procurement?.quotes.length, 1);
  assert.equal(stagedCostOnly.project.records?.procurement?.quotes[0]?.notes, '');
  assert.equal(stagedCostOnly.project.records?.procurement?.quotes[0]?.availabilityNote, '');
  assert.equal(stagedCostOnly.project.records?.procurement?.suppliers[0]?.notes, '');
  assert.equal(stagedCostOnly.project.records?.procurement?.orders[0]?.notes, '');

  // 3. Explicit full private backup ZIP (`notes: true, costs: true, measurements: true`) recovers completely!
  const backupProj = await sharedProject(fullProject, {
    notes: true,
    costs: true,
    measurements: true,
  });
  const backupZip = await buildArtArchive(backupProj, references(backupProj), new ArtSources());
  const stagedBackup = await stageArtArchive(
    backupZip,
    validateProject,
    references,
    fromController,
  );
  assert.deepEqual(stagedBackup.project.records?.procurement, procState);
});

void test('Partial private exports with unresolved active lines report Delivered total as Unknown and label partial subtotal explicitly', () => {
  const project = fromController(defaultDesign());
  const demand = deriveProcurementDemand(project, emptyProcurementState());
  const pricedLine = required(demand.lines.find((l) => !l.excluded && l.packsToBuy !== null));
  assert.ok(demand.lines.filter((l) => !l.excluded).length > 1, 'Need multiple active lines');

  const partialState = validateProcurementState({
    version: 1,
    quotes: [
      makeQuote({
        id: 'q-only-one',
        requirementId: pricedLine.requirementId,
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        currency: 'USD',
        packQty: 1,
        packPrice: 25,
      }),
    ],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        currency: 'USD',
        shipping: 10,
        notes: '',
      }),
    ],
    orders: [],
    selections: [],
  });

  const model = buildProcurementExportModel(project, partialState, {
    privacy: 'private-order-list',
  });
  assert.ok(model.totals.unresolvedLineCount > 0);
  assert.equal(model.totals.singleCurrencyDeliveredTotal, null);

  const parsed = parseProcurementCsv(renderProcurementCsv(model));
  const summary = required(parsed.rows.find((r) => r['Record'] === 'Summary'));
  assert.equal(summary['Status'], 'Incomplete');
  assert.equal(summary['Delivered total'], 'Unknown');
  assert.match(summary['Notes'] ?? '', /Assigned partial subtotal \(USD\):/);

  const html = renderProcurementHtml(model);
  assert.ok(html.includes('Assigned subtotal (partial, USD)'));
  assert.match(html, /<dt>Delivered \(USD\)<\/dt><dd>Unknown<\/dd>/);
});
