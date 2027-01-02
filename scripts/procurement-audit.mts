// Campaign 4 (#773 / #793) offline procurement verification audit across all 51 Gallery
// presets, all 3 detachable docks (matched Brook Gen-5 & mixed Brook/Pico + independent
// P1/P2 sticks), Open pedestal (floor stand & attached upright), 4-player deck (tmnt),
// rounded Twin dock (cornerRadius > 0), and the exact #715 12-button order lifecycle.
import assert from 'node:assert/strict';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../.build/editor/editor/art-model.mjs';
import { fromController } from '../.build/editor/editor/art-state.mjs';
import { wireGroups } from '../.build/editor/editor/auto-wire-model.mjs';
import { cabinetGeometry, geometryChange } from '../.build/editor/editor/cabinet-geometry.mjs';
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import { inspectCorners } from '../.build/editor/editor/corner-geometry.mjs';
import { costItems, costRevision } from '../.build/editor/editor/cost-items.mjs';
import { emptyBudget, estimate, updateLine } from '../.build/editor/editor/cost-model.mjs';
import {
  exampleAttachedStand,
  exampleFloorStand,
} from '../.build/editor/editor/display-stand-model.mjs';
import { ensureConfigurations } from '../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../.build/editor/editor/dock-model.mjs';
import {
  previewMeasurementChange,
  reference,
} from '../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../.build/editor/editor/enclosure-model.mjs';
import {
  mapControlsToProfile,
  type ControlMappingRequest,
} from '../.build/editor/editor/encoder-profiles.mjs';
import { japaneseFightStick } from '../.build/editor/editor/fightstick-references.mjs';
import { proposeCatalogWiring } from '../.build/editor/editor/harness-reconcile.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../.build/editor/editor/mount-model.mjs';
import { cutCorner } from '../.build/editor/editor/outline-math.mjs';
import { compareProcurementBaskets } from '../.build/editor/editor/procurement-baskets.mjs';
import {
  cancelOrder,
  deriveProcurementDemand,
  recordOrder,
  recordOrderReceipt,
} from '../.build/editor/editor/procurement-demand.mjs';
import {
  redactProcurementForShare,
  roundCurrency,
  selectQuoteForRequirement,
  validateProcurementQuote,
  validateProcurementState,
  validateSupplierTerms,
  type ProcurementQuote,
  type ProcurementState,
} from '../.build/editor/editor/procurement-model.mjs';
import {
  buildProcurementExportModel,
  parseProcurementCsv,
  procurementCsv,
  procurementSheetHtml,
  renderProcurementCsv,
  renderProcurementHtml,
} from '../.build/editor/editor/procurement-output.mjs';
import type { Link, Wiring } from '../.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from '../.build/editor/editor/wire-targets.mjs';
import { defaultDesign } from '../.build/editor/model.mjs';
import { required } from '../tests/tooling-helpers.mts';

const PRIVATE_SENTINELS = [
  'AUDIT_SECRET_SUPPLIER',
  'AUDIT_SECRET_SKU',
  'AUDIT_SECRET_NOTE',
  'AUDIT_SECRET_ORDER_REF',
  'audit-secret-vendor.example',
] as const;

function assertFiniteTree(value: unknown, path: string): void {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `Non-finite number at ${path}: ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) assertFiniteTree(value[i], `${path}[${i}]`);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertFiniteTree(v, `${path}.${k}`);
  }
}

function buildProbeProcurementState(project: ArtProject): ProcurementState {
  const demand = deriveProcurementDemand(project);
  const pricedTargets = demand.lines.filter(
    (l) => !l.excluded && l.remainingToBuyUnits !== null && l.remainingToBuyUnits > 0,
  );
  const quotes: ProcurementQuote[] = pricedTargets.slice(0, 4).map((line, idx) =>
    validateProcurementQuote({
      id: `audit-q-${idx + 1}`,
      requirementId: line.requirementId,
      variantId: line.variantId,
      sourceKind: idx % 2 === 0 ? 'private-quote' : 'catalog-reference',
      supplierId: idx % 2 === 0 ? 'audit-sup-a' : 'audit-sup-b',
      supplierName: idx % 2 === 0 ? 'AUDIT_SECRET_SUPPLIER_A' : 'AUDIT_SECRET_SUPPLIER_B',
      sku: `AUDIT_SECRET_SKU_${idx + 1}`,
      label: `${line.label} offer`,
      url: `https://audit-secret-vendor.example/item-${idx + 1}`,
      unit: line.unit,
      packQty: line.selectedPackQty,
      currency: 'USD',
      packPrice: roundCurrency(7.5 + idx * 3.25),
      quoteDate: '2027-01-02',
      validUntil: '2027-03-01',
      availability: 'in-stock',
      availabilityNote: 'In stock',
      matchStatus: 'exact-match',
      excluded: false,
      notes: 'AUDIT_SECRET_NOTE',
    }),
  );
  const suppliers = [
    validateSupplierTerms({
      supplierId: 'audit-sup-a',
      supplierName: 'AUDIT_SECRET_SUPPLIER_A',
      currency: 'USD',
      shipping: 8.5,
      freeShippingOver: 100,
      notes: 'AUDIT_SECRET_NOTE',
    }),
    validateSupplierTerms({
      supplierId: 'audit-sup-b',
      supplierName: 'AUDIT_SECRET_SUPPLIER_B',
      currency: 'USD',
      shipping: 6.25,
      freeShippingOver: 80,
      notes: 'AUDIT_SECRET_NOTE',
    }),
  ];
  let state = validateProcurementState({
    version: 1,
    quotes,
    suppliers,
    orders: [],
    selections: [],
    asOfDate: '2027-01-02',
  });
  const firstQuote = quotes[0];
  if (firstQuote) {
    state = recordOrder(state, {
      id: 'audit-ord-1',
      requirementId: firstQuote.requirementId,
      quoteId: firstQuote.id,
      packsOrdered: 1,
      orderedOn: '2027-01-02',
      orderRef: 'AUDIT_SECRET_ORDER_REF',
      notes: 'AUDIT_SECRET_NOTE',
    });
  }
  return state;
}

interface CaseAuditMetrics {
  readonly id: string;
  readonly activeLines: number;
  readonly supplierGroups: number;
  readonly unresolvedLines: number;
  readonly revision: string;
  readonly zeroLeakVerified: boolean;
  readonly deterministicVerified: boolean;
  readonly reconciledVerified: boolean;
}

function verifyProjectProcurementCase(id: string, project: ArtProject): CaseAuditMetrics {
  const state = buildProbeProcurementState(project);
  const demand = deriveProcurementDemand(project, state);
  assert.ok(demand.lines.length > 0, `${id}: expected non-empty demand lines`);
  assertFiniteTree(demand, `${id}.demand`);

  const comparison = compareProcurementBaskets(demand.lines, state);
  assertFiniteTree(comparison, `${id}.comparison`);

  // Private export + determinism + reconciliation.
  const privModel1 = buildProcurementExportModel(project, state, {
    privacy: 'private-order-list',
    demandReport: demand,
    basketReport: comparison,
  });
  const privModel2 = buildProcurementExportModel(project, state, {
    privacy: 'private-order-list',
  });
  assertFiniteTree(privModel1, `${id}.privModel`);

  const privCsv1 = renderProcurementCsv(privModel1);
  const privCsv2 = renderProcurementCsv(privModel2);
  const privHtml1 = renderProcurementHtml(privModel1);
  const privHtml2 = renderProcurementHtml(privModel2);
  assert.equal(privCsv1, privCsv2, `${id}: non-deterministic private CSV`);
  assert.equal(privHtml1, privHtml2, `${id}: non-deterministic private HTML`);

  const parsedPriv = parseProcurementCsv(privCsv1);
  const itemRows = parsedPriv.rows.filter((r) => r['Record'] === 'Item');
  const chargeRows = parsedPriv.rows.filter((r) => r['Record'] === 'Supplier charges');
  assert.equal(itemRows.length, privModel1.lines.length, `${id}: CSV item count mismatch`);
  assert.equal(
    chargeRows.length,
    privModel1.supplierGroups.length,
    `${id}: CSV supplier charges count mismatch`,
  );

  for (const group of privModel1.supplierGroups) {
    const supRows = itemRows.filter(
      (r) => r['Supplier'] === group.supplierName && r['Line subtotal'] !== '',
    );
    const sumMerch = roundCurrency(supRows.reduce((s, r) => s + Number(r['Line subtotal']), 0));
    const chargeRow = required(
      chargeRows.find((r) => r['Supplier'] === group.supplierName),
      `${id}: missing Supplier charges row for ${group.supplierName}`,
    );
    assert.equal(
      sumMerch,
      group.merchandiseSubtotal,
      `${id}: merchandise reconciliation mismatch for ${group.supplierName}`,
    );
    assert.equal(chargeRow['Supplier subtotal'], group.merchandiseSubtotal?.toFixed(2));
    if (group.orderTotal !== null) {
      assert.equal(chargeRow['Order total'], group.orderTotal.toFixed(2));
      assert.ok(privHtml1.includes(group.orderTotal.toFixed(2)));
    }
  }
  assert.ok(privHtml1.includes(privModel1.revision), `${id}: HTML missing build revision`);

  // Shared-design default privacy check: ZERO private sentinels may leak into JSON/CSV/HTML.
  assert.equal(redactProcurementForShare(state, false), undefined);
  const sharedCsv1 = procurementCsv(project, state);
  const sharedCsv2 = procurementCsv(project, state);
  const sharedHtml1 = procurementSheetHtml(project, state);
  const sharedHtml2 = procurementSheetHtml(project, state);
  assert.equal(sharedCsv1, sharedCsv2, `${id}: non-deterministic shared CSV`);
  assert.equal(sharedHtml1, sharedHtml2, `${id}: non-deterministic shared HTML`);
  for (const sentinel of PRIVATE_SENTINELS) {
    assert.ok(!sharedCsv1.includes(sentinel), `${id}: shared CSV leaked ${sentinel}`);
    assert.ok(!sharedHtml1.includes(sentinel), `${id}: shared HTML leaked ${sentinel}`);
  }
  assert.doesNotMatch(sharedHtml1, /<a\b/i, `${id}: shared HTML must not emit links`);
  assert.equal(
    parseProcurementCsv(sharedCsv1).rows.filter((r) => r['Record'] === 'Item').length,
    demand.lines.filter((l) => !l.excluded).length,
    `${id}: shared CSV dropped active lines`,
  );

  return {
    id,
    activeLines: privModel1.lines.length,
    supplierGroups: privModel1.supplierGroups.length,
    unresolvedLines: privModel1.unresolvedLines.length,
    revision: privModel1.revision,
    zeroLeakVerified: true,
    deterministicVerified: true,
    reconciledVerified: true,
  };
}

async function wireDockProject(
  baseCabinet: Cabinet,
  mixed: boolean,
  applyRoundedCorners = false,
): Promise<ArtProject> {
  let cabinet = baseCabinet;
  const mount = required(cabinet.mount);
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
  const nextMount = await mountSource(dock, cabinet.shell);
  cabinet = {
    ...cabinet,
    mount: { ...nextMount, digest: await enclosureDigest(canonicalJson(dock)) },
  };
  if (applyRoundedCorners) {
    const geo = required(cabinetGeometry(cabinet));
    let side = geo.side;
    for (const idx of [5, 4, 3, 2]) side = cutCorner(side, idx, 'round', 0.5);
    cabinet = geometryChange(cabinet, { ...geo, side });
    const insp = inspectCorners(cabinet);
    assert.equal(insp.matched, true, 'Rounded Twin dock corners must match');
    assert.equal(insp.activeCorners.length, 4, 'Rounded Twin dock expected 4 active corners');
  }

  const panels = cabinetPanels(cabinet).filter((p) => p.id.startsWith('dock:'));
  const groups = wireGroups(panels);
  assert.equal(groups.length, 2);
  const baseProj: ArtProject = {
    version: 1,
    design: defaultDesign(),
    cabinet,
    artwork: emptyArtwork(),
  };
  const prop = proposeCatalogWiring(baseProj, [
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
  assert.equal(prop.holds.length, 0);
  return validateProject(
    JSON.parse(JSON.stringify({ ...baseProj, wiring: prop.nextWiring })) as unknown,
  );
}

function verifyExact715TwelveButtonLifecycle(): {
  readonly beforeOrderPacks: number;
  readonly afterOrderPacks: number;
  readonly afterPartialReceiptPacks: number;
  readonly afterCancelPacks: number;
  readonly afterFinalReceiptPacks: number;
  readonly finalOversupplyUnits: number;
  readonly zeroDemandVerified: boolean;
} {
  const project = fromController(defaultDesign());
  const bill = estimate(emptyBudget(), costItems(project, 'controller'), costRevision(project));
  const btn = required(bill.lines.find((l) => l.id === 'control:button'));
  project.budget = updateLine(emptyBudget(), btn, { quantity: 12, owned: 3, pack: 4, price: 12 });

  const q = validateProcurementQuote({
    id: 'q-715-btn',
    requirementId: 'control:button',
    variantId: null,
    sourceKind: 'private-quote',
    supplierId: 'focus-attack',
    supplierName: 'Focus Attack',
    sku: 'FA-BTN-4PK',
    label: 'Action button 4-pack',
    url: 'https://focusattack.com/example-4pk/',
    unit: 'each',
    packQty: 4,
    currency: 'USD',
    packPrice: 12,
    quoteDate: '2027-01-02',
    validUntil: '2027-03-01',
    availability: 'in-stock',
    availabilityNote: 'In stock',
    matchStatus: 'exact-match',
    excluded: false,
    notes: '',
  });
  let state: ProcurementState = validateProcurementState({
    version: 1,
    quotes: [q],
    suppliers: [
      validateSupplierTerms({
        supplierId: 'focus-attack',
        supplierName: 'Focus Attack',
        currency: 'USD',
        shipping: 7.5,
        notes: '',
      }),
    ],
    orders: [],
    selections: deriveProcurementDemand(project)
      .lines.filter((l) => l.requirementId !== 'control:button')
      .map((l) => ({
        requirementId: l.requirementId,
        acceptedQuoteId: null,
        locked: false,
        excluded: true,
      })),
    asOfDate: '2027-01-02',
  });
  state = selectQuoteForRequirement(state, 'control:button', q.id);

  const packsOf = (s: ProcurementState) => {
    const d = deriveProcurementDemand(project, s);
    const l = required(d.lines.find((r) => r.requirementId === 'control:button'));
    const csv = procurementCsv(project, s, { privacy: 'private-order-list' });
    const row = required(
      parseProcurementCsv(csv).rows.find(
        (r) => r['Record'] === 'Item' && r['Requirement ID'] === 'control:button',
      ),
    );
    assert.equal(row['Packs to buy'], String(l.packsToBuy));
    return l;
  };

  // Initial: 12 needed, 3 on hand, pack of 4 -> 3 packs left.
  const l0 = packsOf(state);
  assert.equal(l0.packsToBuy, 3);
  assert.equal(l0.surplusUnits, 3);

  // Order 2 packs -> 1 pack left.
  state = recordOrder(state, {
    id: 'ord-715-1',
    requirementId: 'control:button',
    quoteId: q.id,
    packsOrdered: 2,
    orderedOn: '2027-01-02',
    orderRef: '715-A',
  });
  const l1 = packsOf(state);
  assert.equal(l1.packsToBuy, 1);
  assert.equal(l1.committedUnits, 8);
  assert.equal(l1.receivedUnits, 0);

  // Partial receipt (1 of 2 packs) -> STILL 1 pack left (never double-counted).
  state = recordOrderReceipt(state, 'ord-715-1', 1, '2027-01-04');
  const l2 = packsOf(state);
  assert.equal(l2.packsToBuy, 1);
  assert.equal(l2.committedUnits, 4);
  assert.equal(l2.receivedUnits, 4);

  // Cancel open remainder -> keeps 4 received units, releases 4 unreceived -> 2 packs left.
  state = cancelOrder(state, 'ord-715-1', 'Cancelled backordered pack');
  const l3 = packsOf(state);
  assert.equal(l3.packsToBuy, 2);
  assert.equal(l3.committedUnits, 0);
  assert.equal(l3.receivedUnits, 4);

  // Re-order 2 packs and receive all -> 0 packs left, oversupply 3, zero-demand export!
  state = recordOrder(state, {
    id: 'ord-715-2',
    requirementId: 'control:button',
    quoteId: q.id,
    packsOrdered: 2,
    orderedOn: '2027-01-05',
    orderRef: '715-B',
  });
  state = recordOrderReceipt(state, 'ord-715-2', 2, '2027-01-07');
  const l4 = packsOf(state);
  assert.equal(l4.packsToBuy, 0);
  assert.equal(l4.receivedUnits, 12);
  assert.equal(l4.oversupplyUnits, 3);

  const zeroModel = buildProcurementExportModel(project, state, { privacy: 'private-order-list' });
  assert.equal(zeroModel.isZeroDemand, true);
  assert.equal(zeroModel.totals.singleCurrencyDeliveredTotal, 0);
  assert.match(renderProcurementHtml(zeroModel), /Zero remaining packs to buy/);

  return {
    beforeOrderPacks: l0.packsToBuy,
    afterOrderPacks: l1.packsToBuy,
    afterPartialReceiptPacks: l2.packsToBuy,
    afterCancelPacks: l3.packsToBuy,
    afterFinalReceiptPacks: l4.packsToBuy,
    finalOversupplyUnits: l4.oversupplyUnits,
    zeroDemandVerified: zeroModel.isZeroDemand,
  };
}

export async function runProcurementAudit() {
  assert.equal(legends.length, 51, 'Expected 51 Gallery presets');

  // 1. All 51 Gallery presets.
  const presetMetrics: CaseAuditMetrics[] = [];
  let totalPresetLines = 0;
  for (const legend of legends) {
    const cabinet = await buildLegend(legend);
    const project: ArtProject = await validateProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          design: defaultDesign(),
          cabinet,
          artwork: emptyArtwork(),
        }),
      ) as unknown,
    );
    const m = verifyProjectProcurementCase(`preset:${legend.id}`, project);
    presetMetrics.push(m);
    totalPresetLines += m.activeLines;
  }

  // 2. All 3 detachable docks: matched Brook Gen-5, mixed Brook Gen-5 / Pico R3, and independent P1/P2 sticks.
  const dockIds = ['dock', 'dock-32', 'dock-43'] as const;
  const dockMetrics: CaseAuditMetrics[] = [];
  const independentStickMetrics: CaseAuditMetrics[] = [];
  for (const dockId of dockIds) {
    const baseCab = await buildLegend(required(legends.find((l) => l.id === dockId)));
    const matchedProj = await wireDockProject(baseCab, false);
    const matchedDemand = deriveProcurementDemand(matchedProj);
    assert.equal(
      matchedDemand.lines.find(
        (l) => l.requirementId === 'catalog:harness:brook-fighting-board-cable',
      )?.grossNeeded,
      2,
      `${dockId} matched: expected 2 Brook harnesses`,
    );
    assert.equal(
      matchedDemand.lines.find((l) => l.requirementId === 'catalog:usb:internal-cable:usb-b')
        ?.grossNeeded,
      2,
      `${dockId} matched: expected 2 USB-B cables`,
    );
    dockMetrics.push(verifyProjectProcurementCase(`${dockId}:matched-brook`, matchedProj));

    const mixedProj = await wireDockProject(baseCab, true);
    const mixedDemand = deriveProcurementDemand(mixedProj);
    assert.equal(
      mixedDemand.lines.find((l) => l.requirementId === 'catalog:usb:internal-cable:usb-b')
        ?.grossNeeded,
      1,
      `${dockId} mixed: expected 1 USB-B cable`,
    );
    assert.equal(
      mixedDemand.lines.find((l) => l.requirementId === 'catalog:usb:internal-cable:usb-micro-b')
        ?.grossNeeded,
      1,
      `${dockId} mixed: expected 1 USB Micro-B cable`,
    );
    dockMetrics.push(verifyProjectProcurementCase(`${dockId}:mixed-brook-pico`, mixedProj));

    // Independent P1-only and P2-only stick evaluations.
    const mount = required(mixedProj.cabinet?.mount);
    assert.equal(mount.source.kind, 'arcade-builders-dock');
    for (const [idx, slot] of mount.source.slots.entries()) {
      const stickDesign = sourceOf(mount.source, slot).source.design;
      const stickProj = fromController(stickDesign);
      independentStickMetrics.push(
        verifyProjectProcurementCase(`${dockId}:independent-p${idx + 1}`, stickProj),
      );
    }
  }

  // 3. Rounded Twin dock (4x 0.5 in rounded side corners GC4-GC7, cornerRadius > 0).
  const twinCab = await buildLegend(required(legends.find((l) => l.id === 'dock')));
  const roundedTwinProj = await wireDockProject(twinCab, true, true);
  const roundedTwinMetric = verifyProjectProcurementCase('dock:rounded-twin', roundedTwinProj);

  // 4. Open pedestal configurations: floor stand & attached upright.
  const pedestalCab = await buildLegend(required(legends.find((l) => l.id === 'pedestal')));
  const pedestalEq = required(pedestalCab.equipment);
  const pedestalDisp = required(pedestalEq.display);
  const floorCab: Cabinet = {
    ...pedestalCab,
    equipment: {
      ...pedestalEq,
      display: { ...pedestalDisp, stand: exampleFloorStand(pedestalCab) },
    },
  };
  const attachedCab: Cabinet = {
    ...pedestalCab,
    equipment: {
      ...pedestalEq,
      display: { ...pedestalDisp, stand: exampleAttachedStand(pedestalCab) },
    },
  };
  const floorProj = await validateProject(
    JSON.parse(
      JSON.stringify({
        version: 1,
        design: defaultDesign(),
        cabinet: floorCab,
        artwork: emptyArtwork(),
      }),
    ) as unknown,
  );
  const attachedProj = await validateProject(
    JSON.parse(
      JSON.stringify({
        version: 1,
        design: defaultDesign(),
        cabinet: attachedCab,
        artwork: emptyArtwork(),
      }),
    ) as unknown,
  );
  assert.ok(
    deriveProcurementDemand(floorProj).lines.some((l) => l.requirementId === 'display:stand-floor'),
    'Open pedestal floor stand must produce display:stand-floor',
  );
  assert.ok(
    deriveProcurementDemand(attachedProj).lines.some(
      (l) => l.requirementId === 'display:stand-upright',
    ),
    'Open pedestal attached upright must produce display:stand-upright',
  );
  const pedestalFloorMetric = verifyProjectProcurementCase('pedestal:floor-stand', floorProj);
  const pedestalAttachedMetric = verifyProjectProcurementCase(
    'pedestal:attached-upright',
    attachedProj,
  );

  // 5. Four-player deck (tmnt) with 4 isolated Brook Gen-5 encoders.
  const tmntCab = await buildLegend(required(legends.find((l) => l.id === 'tmnt')));
  const tmntPanel = required(cabinetPanels(tmntCab).find((p) => p.id.startsWith('players:')));
  const tmntGroups = wireGroups([tmntPanel]);
  assert.equal(tmntGroups.length, 4);
  const boards: Wiring['boards'] = [];
  const links: Link[] = [];
  for (let i = 0; i < tmntGroups.length; i++) {
    const grp = required(tmntGroups[i]);
    const plug = `P${i + 1}-J1`;
    const reqs: ControlMappingRequest[] = grp.targets.flatMap((t) => {
      if (t.optional || (t.kind !== 'signal' && t.kind !== 'ground')) return [];
      const raw = t.role?.trim() ? t.role.trim() : t.label;
      const action = /^Coin switch( [12])?$/.test(raw) ? 'Coin' : raw;
      return [{ targetId: t.id, action: t.kind === 'ground' ? '' : action, kind: t.kind, plug }];
    });
    const mapped = mapControlsToProfile('brook-gen5-full', reqs, {
      id: `tmnt-p${i + 1}`,
      player: `Player ${i + 1}`,
      plug,
      commonGroundChain: true,
    });
    assert.equal(mapped.held.length, 0);
    boards.push(mapped.board);
    links.push(...mapped.links);
  }
  const tmntProj = await validateProject(
    JSON.parse(
      JSON.stringify({
        version: 1,
        design: defaultDesign(),
        cabinet: tmntCab,
        wiring: { boards, links },
        artwork: emptyArtwork(),
      }),
    ) as unknown,
  );
  const tmntMetric = verifyProjectProcurementCase('tmnt:4p-deck', tmntProj);

  // 6. Exact #715 12-button arithmetic lifecycle.
  const lifecycle715 = verifyExact715TwelveButtonLifecycle();

  return {
    status: 'pass',
    presetsAudited: presetMetrics.length,
    totalPresetDemandLines: totalPresetLines,
    dockPairingsAudited: dockMetrics.length,
    independentSticksAudited: independentStickMetrics.length,
    roundedTwinDock: roundedTwinMetric,
    openPedestal: {
      floorStand: pedestalFloorMetric,
      attachedUpright: pedestalAttachedMetric,
    },
    fourPlayerDeck: tmntMetric,
    worked715Lifecycle: lifecycle715,
    totalMatrixCases:
      presetMetrics.length + dockMetrics.length + independentStickMetrics.length + 4,
    zeroLeakAllCases: true,
    deterministicAllCases: true,
    reconciledAllCases: true,
  };
}

if (import.meta.main) {
  const summary = await runProcurementAudit();
  console.log(JSON.stringify(summary, null, 2));
}
