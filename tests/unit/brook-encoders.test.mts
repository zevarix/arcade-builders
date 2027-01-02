import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROOK_BOARD_VARIANT_IDS,
  BROOK_VARIANT_IDS,
  brookBoardSpecs,
  brookEvidence,
  brookParts,
  brookVariants,
  getBrookBoardSpec,
  hasBrookPinoutEvidence,
  verifyBrookModelIsolation,
  type BrookBoardSpec,
} from '../../hardware/brook-encoders.mts';
import {
  canShareVariantIdentity,
  createSupplierCatalogIndex,
  validateSupplierDataset,
} from '../../hardware/supplier-schema.mts';
import { required } from '../tooling-helpers.mts';

void test('Brook evidence, parts, and variants validate cleanly under validateSupplierDataset with exact canonical IDs and official URLs', () => {
  const dataset = validateSupplierDataset({
    version: 1,
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    offers: [],
  });
  const index = createSupplierCatalogIndex(dataset);

  assert.deepEqual(
    dataset.variants.map((v) => v.id),
    [...BROOK_VARIANT_IDS],
  );
  assert.deepEqual(
    dataset.parts.map((p) => p.id),
    [
      'part-brook-gen5',
      'part-brook-gen5-mini',
      'part-brook-gen5x',
      'part-brook-gen5x-mini',
      'part-brook-gen5w',
      'part-brook-fb-cable',
    ],
  );

  // Every distinct Brook variant retains an independent canonical identity.
  for (let i = 0; i < dataset.variants.length; i++) {
    for (let j = i + 1; j < dataset.variants.length; j++) {
      assert.equal(
        canShareVariantIdentity(required(dataset.variants[i]), required(dataset.variants[j])),
        false,
      );
    }
  }

  // Exact official public URLs cited across evidence records.
  assert.deepEqual(index.allPublicUrls(), [
    'https://store.brookgaming.com/products/fighting-board-cable',
    'https://www.brookaccessory.com/detail/59387342/',
    'https://www.brookaccessory.com/download/Setting_Tools/',
    'https://www.brookaccessory.com/download/User_Guide/',
    'https://www.brookaccessory.com/faq/Gen-5_wireless_Fighting_Board/',
    'https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png',
    'https://www.brookaccessory.com/products/gen5series/index.html',
    'https://www.brookaccessory.com/products/gen5w/index.html',
    'https://www.brookaccessory.com/products/gen5xseries/index.html',
  ]);

  for (const boardId of BROOK_BOARD_VARIANT_IDS) {
    assert.equal(required(getBrookBoardSpec(boardId)).variantId, boardId);
  }
  assert.equal(getBrookBoardSpec('brook-fighting-board-cable'), undefined);
  assert.equal(getBrookBoardSpec('unknown-board'), undefined);
  assert.deepEqual(verifyBrookModelIsolation(), []);
});

void test('Only reviewed electrical evidence qualifies the full-size Brook Gen-5 pin map', () => {
  const gen5 = brookBoardSpecs['brook-gen5-full'];
  assert.equal(hasBrookPinoutEvidence({ ...gen5, evidenceIds: ['ev-brook-gen5-layout'] }), false);
  assert.equal(
    hasBrookPinoutEvidence({
      ...gen5,
      mountingEvidence: { ...gen5.mountingEvidence, layoutDrawingEvidenceId: null },
    }),
    true,
  );
  for (const spec of Object.values(brookBoardSpecs)) {
    assert.equal(
      hasBrookPinoutEvidence({ ...spec, evidenceIds: gen5.evidenceIds }),
      spec.variantId === 'brook-gen5-full',
    );
  }
});

void test('platform support is isolated per model without PS4, Xbox Series X|S, Switch, or Steam Deck leakage', () => {
  const platformsOf = (id: keyof typeof brookBoardSpecs): readonly string[] =>
    brookBoardSpecs[id].platforms.map((entry) => entry.platformId);

  // Gen-5 full & Mini: PS5, PS4, Switch 2, Switch, PC — NO Xbox Series X|S.
  for (const gen5Id of ['brook-gen5-full', 'brook-gen5-mini'] as const) {
    const spec = brookBoardSpecs[gen5Id];
    assert.deepEqual(platformsOf(gen5Id), ['ps5', 'ps4', 'switch-2', 'switch', 'pc']);
    assert.ok(platformsOf(gen5Id).includes('ps4'));
    assert.ok(!platformsOf(gen5Id).includes('xbox-series-xs'));
    assert.ok(!platformsOf(gen5Id).includes('steam-deck'));
    assert.ok(spec.excludedPlatforms.includes('xbox-series-xs'));
    assert.equal(spec.connectionMode, 'wired');
    assert.equal(spec.wireless, false);
  }

  // Gen-5X full & Mini: PS5, Xbox Series X|S, Switch 2, Switch, PC — NO PS4.
  for (const gen5xId of ['brook-gen5x-full', 'brook-gen5x-mini'] as const) {
    const spec = brookBoardSpecs[gen5xId];
    assert.deepEqual(platformsOf(gen5xId), ['ps5', 'xbox-series-xs', 'switch-2', 'switch', 'pc']);
    assert.ok(platformsOf(gen5xId).includes('xbox-series-xs'));
    assert.ok(!platformsOf(gen5xId).includes('ps4'));
    assert.ok(!platformsOf(gen5xId).includes('steam-deck'));
    assert.ok(spec.excludedPlatforms.includes('ps4'));
    assert.equal(spec.connectionMode, 'wired');
    assert.equal(spec.wireless, false);
    assert.ok(spec.firmwareNote.observedVersions.some((v) => v.includes('v1.6.2.0 BETA')));
  }

  // Gen-5W: PS5, PC, Steam Deck + wireless-and-wired ONLY — NO PS4, Xbox, Switch, or Switch 2.
  const gen5w = brookBoardSpecs['brook-gen5w-full'];
  assert.deepEqual(platformsOf('brook-gen5w-full'), ['ps5', 'pc', 'steam-deck']);
  for (const excluded of ['ps4', 'xbox-series-xs', 'switch-2', 'switch'] as const) {
    assert.ok(!platformsOf('brook-gen5w-full').includes(excluded));
    assert.ok(gen5w.excludedPlatforms.includes(excluded));
  }
  assert.equal(gen5w.connectionMode, 'wireless-and-wired');
  assert.equal(gen5w.wireless, true);
  assert.equal(required(gen5w.wirelessDetails).wiredLatencyClaimMs, 1.4);
  assert.deepEqual(required(gen5w.wirelessDetails).wirelessRangeRecommendedM, [5, 8]);
  assert.equal(required(gen5w.wirelessDetails).wirelessRangeMaxM, 10);
  assert.ok(gen5w.firmwareNote.observedVersions.some((v) => v.includes('V14')));
});

void test('Brook Gen-5W explicitly preserves the hero-copy vs spec-table lithium battery inclusion conflict', () => {
  const dataset = validateSupplierDataset({
    version: 1,
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    offers: [],
  });
  const index = createSupplierCatalogIndex(dataset);
  const gen5wVariant = required(index.getVariant('brook-gen5w-full'));
  const gen5wSpec = brookBoardSpecs['brook-gen5w-full'];
  const comparison = required(index.compareVariants('brook-gen5w-full'));

  assert.ok(gen5wVariant.terminals.includes('jst-2mm-battery'));
  assert.ok(!gen5wVariant.terminals.includes('screw-terminal'));
  assert.equal(gen5wSpec.hasScrewTerminals, 'unknown');
  assert.ok(
    gen5wSpec.connectors.some((c) => c.kind === 'screw-terminal' && c.installed === 'unverified'),
  );
  assert.ok(
    gen5wSpec.conflicts.some(
      (c) =>
        c.includes('Standard accessories include a rechargeable lithium battery') &&
        c.includes('Antenna Set'),
    ),
  );
  assert.ok((gen5wVariant.conflicts ?? []).some((c) => c.includes('Battery inclusion conflict')));
  assert.ok(gen5wVariant.unresolved.some((u) => u.includes('1800 mAh')));
  assert.ok(gen5wVariant.unresolved.some((u) => u.toLowerCase().includes('polarity')));
  assert.ok(comparison.conflicts.length >= 2);
  assert.ok(
    comparison.conflicts.some((c) =>
      c.includes('Standard accessories include a rechargeable lithium battery'),
    ),
  );
});

void test('Mini boards stay isolated from full-size gen-5-layout.png, require soldering/breakout, and carry PS5 Bluetooth prerequisite', () => {
  const dataset = validateSupplierDataset({
    version: 1,
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    offers: [],
  });
  const index = createSupplierCatalogIndex(dataset);

  // Full-size Gen-5 is the ONLY board linked to gen-5-layout.png and MPN ZPM0054.
  const gen5Full = brookBoardSpecs['brook-gen5-full'];
  const gen5FullVariant = required(index.getVariant('brook-gen5-full'));
  assert.equal(gen5Full.mpn, 'ZPM0054');
  assert.equal(gen5FullVariant.mpn, 'ZPM0054');
  assert.equal(
    gen5Full.layoutDrawingUrl,
    'https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png',
  );
  assert.equal(gen5Full.mountingEvidence.layoutDrawingEvidenceId, 'ev-brook-gen5-layout');
  assert.deepEqual(gen5Full.dimensionsMm, { width: 96.01, depth: 45.01, height: null });
  assert.equal(gen5Full.weightGrams, 33);
  assert.equal(gen5Full.hasPreSoldered20Pin, true);
  assert.equal(gen5Full.hasScrewTerminals, true);
  assert.equal(gen5Full.breakoutOrSolderingRequired, false);

  // Neither Mini board nor Gen-5X/Gen-5W full-size may inherit gen-5-layout.png.
  for (const nonGen5FullId of [
    'brook-gen5-mini',
    'brook-gen5x-full',
    'brook-gen5x-mini',
    'brook-gen5w-full',
  ] as const) {
    const spec = brookBoardSpecs[nonGen5FullId];
    const variant = required(index.getVariant(nonGen5FullId));
    const part = required(index.getPart(variant.partId));
    assert.equal(spec.layoutDrawingUrl, null);
    assert.equal(spec.mountingEvidence.layoutDrawingEvidenceId, null);
    assert.ok(!spec.evidenceIds.includes('ev-brook-gen5-layout'));
    assert.ok(!variant.evidenceIds.includes('ev-brook-gen5-layout'));
    assert.ok(!part.evidenceIds.includes('ev-brook-gen5-layout'));
  }

  for (const miniId of ['brook-gen5-mini', 'brook-gen5x-mini'] as const) {
    const spec = brookBoardSpecs[miniId];
    const variant = required(index.getVariant(miniId));
    assert.equal(spec.formFactor, 'mini');
    assert.deepEqual(spec.dimensionsMm, { width: 40.64, depth: 40.64, height: null });
    assert.deepEqual(variant.dimensionsMm, { width: 40.64, depth: 40.64, height: null });
    assert.equal(spec.weightGrams, 4);
    assert.equal(spec.breakoutOrSolderingRequired, true);
    assert.equal(spec.hasPreSoldered20Pin, false);
    assert.equal(spec.hasScrewTerminals, false);
    assert.equal(spec.ps5BluetoothOffOrModuleRequired, true);
    assert.deepEqual(variant.terminals, ['solder-pad']);
    assert.equal(
      spec.optionalAccessories.fightingBoardCable,
      'requires-breakout-or-header-soldering',
    );
    const ps5Claim = required(spec.platforms.find((p) => p.platformId === 'ps5'));
    assert.ok(
      ps5Claim.setupConditions.some(
        (cond) => cond.includes('PS5 Bluetooth') && cond.includes('Bluetooth module'),
      ),
    );
  }
});

void test('all 5 boards enforce not-tested physicalHostTrial, separate vendorClaim vs documentedInputMode, and keep unverified OSes/games explicit', () => {
  for (const boardId of BROOK_BOARD_VARIANT_IDS) {
    const spec = brookBoardSpecs[boardId];
    assert.equal(spec.physicalHostTrial, 'not-tested');
    assert.equal(spec.wiringHarnessIncluded, false);
    assert.equal(spec.usbCableIncluded, false);
    assert.equal(spec.mountingEvidence.fastenerSizeDerivedFromPcbHole, false);
    assert.equal(spec.dimensionsMm.height, null);
    assert.ok(spec.platforms.length >= 3);
    for (const claim of spec.platforms) {
      assert.equal(claim.vendorClaim, 'claimed-supported');
      assert.ok(claim.documentedInputMode.length > 0);
      assert.equal(claim.physicalHostTrial, 'not-tested');
    }
    const unverifiedJoined = spec.unverifiedHostsAndSoftware.join(' ');
    assert.ok(unverifiedJoined.includes('macOS'));
    assert.ok(unverifiedJoined.includes('Linux'));
    assert.ok(unverifiedJoined.includes('Ubuntu'));
    assert.ok(unverifiedJoined.toLowerCase().includes('game'));
    assert.ok(
      spec.firmwareNote.updaterHostRequirement.includes('Windows or macOS with Google Chrome'),
    );
    assert.ok(spec.setupPrerequisites.some((note) => note.includes('Use USB Cable')));
  }
});

void test('Brook Fighting Board Cable is checked separately as a harness and flags .110" terminal and Mini bare-board limits', () => {
  const dataset = validateSupplierDataset({
    version: 1,
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    offers: [],
  });
  const index = createSupplierCatalogIndex(dataset);
  const cablePart = required(index.getPart('part-brook-fb-cable'));
  const cableVariant = required(index.getVariant('brook-fighting-board-cable'));

  assert.equal(cablePart.category, 'harness');
  assert.equal(cableVariant.partId, 'part-brook-fb-cable');
  assert.deepEqual(cableVariant.terminals, [
    '20-pin-header',
    '5-pin-jst-ph',
    '4-pin-jst-ph',
    '.110-quick-disconnect',
  ]);
  assert.ok(!cableVariant.terminals.includes('.187-quick-disconnect'));
  assert.ok(!cableVariant.terminals.includes('solder-pad'));

  const leads = required(cableVariant.leadBreakdown);
  assert.ok(leads.some((l) => l.terminal === '20-pin-header' && l.count === 1));
  assert.ok(
    leads.some((l) => l.terminal === '5-pin-jst-ph' && l.role === 'lever' && l.count === 1),
  );
  assert.ok(
    leads.some(
      (l) => l.terminal === '.110-quick-disconnect' && l.role === 'signal' && l.count === 8,
    ),
  );
  assert.ok(
    leads.some((l) => l.terminal === '.110-quick-disconnect' && l.role === 'aux' && l.count === 3),
  );
  assert.ok(leads.some((l) => l.terminal === '4-pin-jst-ph' && l.count === 1));

  const unresolvedJoined = [...cablePart.unresolved, ...cableVariant.unresolved].join(' ');
  assert.ok(unresolvedJoined.includes('.187"'));
  assert.ok(unresolvedJoined.includes('brook-gen5-mini'));
  assert.ok(unresolvedJoined.includes('brook-gen5x-mini'));
  assert.ok(unresolvedJoined.includes('separately from every Brook PCB'));

  // No encoder part shares part-brook-fb-cable.
  for (const boardId of BROOK_BOARD_VARIANT_IDS) {
    assert.notEqual(brookBoardSpecs[boardId].partId, 'part-brook-fb-cable');
  }
});

void test('verifyBrookModelIsolation catches injected cross-model leaks', () => {
  // 1. Leaking gen-5-layout.png onto Gen-5 Mini
  const leakedLayoutSpecs: Record<keyof typeof brookBoardSpecs, BrookBoardSpec> = {
    ...brookBoardSpecs,
    'brook-gen5-mini': {
      ...brookBoardSpecs['brook-gen5-mini'],
      layoutDrawingUrl:
        'https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png',
    },
  };
  const layoutIssues = verifyBrookModelIsolation({
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    boardSpecs: leakedLayoutSpecs,
  });
  assert.ok(
    layoutIssues.some(
      (msg) => msg.includes('layout drawing leaked') && msg.includes('brook-gen5-mini'),
    ),
  );

  // 2. Leaking PS4 platform onto Gen-5X
  const leakedPs4Specs: Record<keyof typeof brookBoardSpecs, BrookBoardSpec> = {
    ...brookBoardSpecs,
    'brook-gen5x-full': {
      ...brookBoardSpecs['brook-gen5x-full'],
      platforms: [
        ...brookBoardSpecs['brook-gen5x-full'].platforms,
        {
          platformId: 'ps4',
          label: 'PS4',
          vendorClaim: 'claimed-supported',
          documentedInputMode: 'Leaked PS4 mode',
          physicalHostTrial: 'not-tested',
          setupConditions: [],
        },
      ],
    },
  };
  const ps4Issues = verifyBrookModelIsolation({
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    boardSpecs: leakedPs4Specs,
  });
  assert.ok(ps4Issues.some((msg) => msg.includes('brook-gen5x-full') && msg.includes('PS4')));

  // 3. Clearing the Gen-5W battery conflict silently
  const silencedConflictSpecs: Record<keyof typeof brookBoardSpecs, BrookBoardSpec> = {
    ...brookBoardSpecs,
    'brook-gen5w-full': {
      ...brookBoardSpecs['brook-gen5w-full'],
      conflicts: [],
    },
  };
  const conflictIssues = verifyBrookModelIsolation({
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    boardSpecs: silencedConflictSpecs,
  });
  assert.ok(conflictIssues.some((msg) => msg.includes('lithium battery inclusion conflict')));

  // 4. Leaking 20-pin header terminal onto Gen-5X Mini
  const leakedMiniVariants = brookVariants.map((variant) =>
    variant.id === 'brook-gen5x-mini'
      ? { ...variant, terminals: ['solder-pad', '20-pin-header'] as const }
      : variant,
  );
  const miniTerminalIssues = verifyBrookModelIsolation({
    evidence: brookEvidence,
    parts: brookParts,
    variants: leakedMiniVariants,
    boardSpecs: brookBoardSpecs,
  });
  assert.ok(
    miniTerminalIssues.some(
      (msg) => msg.includes('brook-gen5x-mini') && msg.includes('leaked full-size headers'),
    ),
  );

  // 5. Copying full-size connectors onto Gen-5 Mini without changing flags or PartVariant.terminals
  const leakedMiniConnectors = {
    ...brookBoardSpecs,
    'brook-gen5-mini': {
      ...brookBoardSpecs['brook-gen5-mini'],
      connectors: brookBoardSpecs['brook-gen5-full'].connectors,
    },
  };
  const miniConnectorIssues = verifyBrookModelIsolation({
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    boardSpecs: leakedMiniConnectors,
  });
  assert.ok(
    miniConnectorIssues.some(
      (msg) => msg.includes('brook-gen5-mini') && msg.includes('connectors inventory leaked'),
    ),
  );
});
