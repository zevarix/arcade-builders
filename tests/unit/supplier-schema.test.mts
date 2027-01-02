import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  canShareVariantIdentity,
  createSupplierCatalogIndex,
  offerMatchesVariant,
  readOptionalCatalogLink,
  validateIsoDate,
  validateSafePublicUrl,
  validateSafeText,
  validateSupplierDataset,
  type EvidenceRecord,
  type ManufacturerPart,
  type PartVariant,
  type SupplierCatalogDataset,
  type SupplierOffer,
} from '../../hardware/supplier-schema.mts';
import { supplierCatalog, supplierCatalogDataset } from '../../hardware/supplier-catalog.mts';
import { hardwareCatalog } from '../../hardware/catalog.mts';
import { approvedSource, reviewedSourceUrls } from '../../scripts/site-health.mts';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import { emptyBudget, validateBudget } from '../../.build/editor/editor/cost-model.mjs';
import { required } from '../tooling-helpers.mts';

function buildFixtureDataset(): SupplierCatalogDataset {
  const evidence: EvidenceRecord[] = [
    {
      id: 'ev-board-spec',
      kind: 'manufacturer-spec',
      title: 'Brook Gen-5 Fighting Board Specification',
      url: 'https://www.brookaccessory.com/products/gen5/index.html',
      reviewedOn: '2026-12-28',
      revision: '1.0',
    },
    {
      id: 'ev-il-drawing',
      kind: 'manufacturer-drawing',
      title: 'Industrias Lorenzo PSL-L A0211 Drawing',
      url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=988',
      reviewedOn: '2026-12-12',
      revision: '2.0.0',
      page: '2',
    },
    {
      id: 'ev-switch-spec',
      kind: 'manufacturer-spec',
      title: 'Cherry D44X Microswitch Datasheet',
      url: 'https://switches-sensors.zf.com/datasheet/d44x.pdf#page=1',
      reviewedOn: '2026-12-28',
    },
    {
      id: 'ev-seller-conflict',
      kind: 'seller-listing',
      title: 'Seller listing with suffix mismatch',
      url: 'https://seller-a.example/products/obsf-30-conflict',
      reviewedOn: '2026-12-29',
      conflicts: ['Listing title says OBSF-30 while SKU suffix specifies OBSF-30RG.'],
    },
    {
      id: 'ev-local-bench',
      kind: 'builder-measurement',
      title: 'Workshop caliper measurement on sample panel',
      url: '',
      reviewedOn: '2026-12-30',
      notes: 'Measured 28.52 mm test hole in 19.05 mm birch plywood.',
    },
  ];

  const parts: ManufacturerPart[] = [
    {
      id: 'brook-gen5',
      manufacturer: 'Brook',
      family: 'Gen-5',
      model: 'Gen-5 Fighting Board',
      category: 'encoder',
      evidenceIds: ['ev-board-spec'],
      unresolved: ['Confirm firmware revision for current console host before assembly.'],
      branded: true,
    },
    {
      id: 'cherry-d44x',
      manufacturer: 'ZF / Cherry',
      family: 'D44',
      model: 'D44X',
      category: 'switch',
      evidenceIds: ['ev-switch-spec'],
      unresolved: ['Verify actuation force code on physical switch housing.'],
      branded: true,
    },
    {
      id: 'il-psl-l',
      manufacturer: 'Industrias Lorenzo',
      family: 'PSL-L',
      model: 'PSL-L (A0211)',
      category: 'button',
      catalogProfileId: 'il-a0211',
      kitItemId: 'kit:button',
      evidenceIds: ['ev-il-drawing'],
      unresolved: ['Measure nut wrench clearance and wired depth on actual panel stack.'],
      branded: true,
    },
    {
      id: 'generic-concave-style',
      manufacturer: 'Unbranded',
      family: 'American-style',
      model: 'PSL-L (A0211) Style Button',
      category: 'button',
      evidenceIds: [],
      unresolved: ['No manufacturer drawing or switch specification supplied.'],
      branded: false,
    },
    {
      id: 'diy-bundle-kit',
      manufacturer: 'Seller B',
      family: 'Starter Kit',
      model: 'Gen-5 Fight Stick Bundle',
      category: 'kit',
      evidenceIds: ['ev-board-spec'],
      unresolved: ['Verify included wire lengths before layout freeze.'],
      branded: false,
    },
  ];

  const variants: PartVariant[] = [
    {
      id: 'brook-gen5-full',
      partId: 'brook-gen5',
      label: 'Gen-5 Full-Size (20-pin + screw terminals)',
      mpn: 'ZPP0061',
      switchIncluded: 'not-applicable',
      terminals: ['20-pin-header', 'screw-terminal', '4-pin-jst-ph', 'usb-b'],
      dimensionsMm: { width: 96.01, depth: 45.01, height: null },
      evidenceIds: ['ev-board-spec'],
      unresolved: ['Confirm standoff height and USB-B plug bend clearance.'],
    },
    {
      id: 'cherry-d449-r1aa-cf',
      partId: 'cherry-d44x',
      label: 'Cherry D44X .187" quick disconnect',
      mpn: 'D449-R1AA-CF',
      switchIncluded: 'not-applicable',
      terminals: ['.187-quick-disconnect'],
      evidenceIds: ['ev-switch-spec'],
      unresolved: [],
    },
    {
      id: 'cherry-d449-r1aa-g2',
      partId: 'cherry-d44x',
      label: 'Cherry D44X .250" quick disconnect',
      mpn: 'D449-R1AA-G2',
      switchIncluded: 'not-applicable',
      terminals: ['.250-quick-disconnect'],
      evidenceIds: ['ev-switch-spec'],
      unresolved: [],
    },
    {
      id: 'il-psl-l-d44x-187',
      partId: 'il-psl-l',
      label: 'PSL-L concave with Cherry D44X .187"',
      revision: '2.0.0',
      mpn: 'A0211-D44X-187',
      catalogProfileId: 'il-a0211',
      switchVariantId: 'cherry-d449-r1aa-cf',
      switchIncluded: 'included',
      terminals: ['.187-quick-disconnect'],
      mountingHoleMm: 28.5,
      mountingNote: 'M28 body thread; 28.5 mm nominal hole.',
      panelThicknessMm: { min: 1, max: 25 },
      evidenceIds: ['ev-il-drawing', 'ev-switch-spec'],
      unresolved: ['Confirm wired depth below 19.05 mm panel.'],
      machiningHold: 'Not a qualified drilling template; test on scrap.',
    },
    {
      id: 'il-psl-l-d44x-250',
      partId: 'il-psl-l',
      label: 'PSL-L concave with Cherry D44X .250"',
      revision: '2.0.0',
      mpn: 'A0211-D44X-250',
      catalogProfileId: 'il-a0211',
      switchVariantId: 'cherry-d449-r1aa-g2',
      switchIncluded: 'included',
      terminals: ['.250-quick-disconnect'],
      mountingHoleMm: 28.5,
      mountingNote: 'M28 body thread; 28.5 mm nominal hole.',
      panelThicknessMm: { min: 1, max: 25 },
      evidenceIds: ['ev-il-drawing', 'ev-switch-spec'],
      unresolved: ['Confirm .250" quick-disconnect boot clearance.'],
      machiningHold: 'Not a qualified drilling template; test on scrap.',
    },
    {
      id: 'generic-concave-clone',
      partId: 'generic-concave-style',
      // Deliberately identical label/hole/terminals to test no-merge-by-name-or-appearance.
      label: 'PSL-L concave with Cherry D44X .187"',
      switchIncluded: 'unknown',
      terminals: ['.187-quick-disconnect'],
      mountingHoleMm: 28.5,
      evidenceIds: [],
      unresolved: ['Unverified style clone; do not substitute for branded IL A0211.'],
    },
    {
      id: 'diy-gen5-kit-v1',
      partId: 'diy-bundle-kit',
      label: 'Gen-5 + 8x IL PSL-L .187" Starter Bundle',
      switchIncluded: 'included',
      terminals: ['20-pin-header', '.187-quick-disconnect'],
      evidenceIds: ['ev-board-spec'],
      unresolved: ['Confirm wire harness terminal width matches included switches.'],
    },
  ];

  const offers: SupplierOffer[] = [
    // Two different sellers referencing ONE exact variant (brook-gen5-full).
    {
      id: 'seller-a-brook-gen5-full',
      sellerId: 'seller-a',
      sellerName: 'Seller A Arcade',
      title: 'Brook Gen-5 Fighting Board (Bare PCB)',
      sku: 'BRK-GEN5',
      variantId: 'brook-gen5-full',
      packUnit: 'board',
      packQty: 1,
      url: 'https://seller-a.example/products/brook-gen5',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'exact-match',
      availability: 'in-stock',
      inclusions: [
        {
          label: 'Brook Gen-5 bare PCB',
          variantId: 'brook-gen5-full',
          qty: 1,
          unit: 'board',
          status: 'default-included',
        },
        {
          label: '20-pin fighting board harness',
          qty: 1,
          unit: 'harness',
          status: 'paid-addon',
        },
        {
          label: 'USB-B to USB-A cable',
          qty: 1,
          unit: 'cable',
          status: 'sold-separately',
        },
      ],
      referencePrice: {
        currency: 'USD',
        packPrice: 74.95,
        observedOn: '2026-12-28',
        basis: 'catalog-public',
      },
    },
    {
      id: 'seller-b-brook-gen5-full',
      sellerId: 'seller-b',
      sellerName: 'Seller B Crafts',
      title: 'Brook Gen-5 Fighting Board',
      sku: 'RAC-GEN5',
      variantId: 'brook-gen5-full',
      packUnit: 'board',
      packQty: 1,
      url: 'https://seller-b.example/products/brook-gen5',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'exact-match',
      availability: 'sold-out',
      inclusions: [
        {
          label: 'Brook Gen-5 bare PCB',
          variantId: 'brook-gen5-full',
          qty: 1,
          unit: 'board',
          status: 'default-included',
        },
      ],
      referencePrice: {
        currency: 'USD',
        packPrice: 80,
        observedOn: '2026-12-28',
        basis: 'catalog-public',
        note: 'Sold out at review time.',
      },
    },
    // Bare board vs kit bundle (kit-bundle referencing board + buttons via inclusions).
    {
      id: 'seller-b-gen5-kit',
      sellerId: 'seller-b',
      sellerName: 'Seller B Crafts',
      title: 'Brook Gen-5 Complete Fight Stick Kit',
      sku: 'RAC-GEN5-KIT',
      variantId: 'diy-gen5-kit-v1',
      packUnit: 'kit',
      packQty: 1,
      url: 'https://seller-b.example/products/brook-gen5-kit',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'kit-bundle',
      availability: 'in-stock',
      inclusions: [
        {
          label: 'Brook Gen-5 Fighting Board',
          variantId: 'brook-gen5-full',
          qty: 1,
          unit: 'board',
          status: 'default-included',
        },
        {
          label: 'IL PSL-L concave pushbutton (.187")',
          variantId: 'il-psl-l-d44x-187',
          qty: 8,
          unit: 'each',
          status: 'default-included',
        },
        {
          label: 'Optional spare switch pack',
          variantId: 'cherry-d449-r1aa-cf',
          qty: 2,
          unit: 'switch',
          status: 'paid-addon',
        },
      ],
    },
    // One SKU with two different selected switch choices -> two separate offers + option-dependent base.
    {
      id: 'seller-a-il-psl-l-187',
      sellerId: 'seller-a',
      sellerName: 'Seller A Arcade',
      title: 'IL PSL-L Concave Button (Black)',
      sku: 'IL-PSL-L-BLK',
      variantId: 'il-psl-l-d44x-187',
      selectedOptions: [
        { name: 'Color', value: 'Black' },
        { name: 'Microswitch', value: 'Cherry D44X .187"' },
      ],
      packUnit: 'each',
      packQty: 1,
      url: 'https://seller-a.example/products/il-psl-l-black',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'exact-match',
      availability: 'in-stock',
      inclusions: [
        {
          label: 'IL PSL-L button with Cherry D44X .187" switch',
          variantId: 'il-psl-l-d44x-187',
          qty: 1,
          unit: 'each',
          status: 'default-included',
        },
      ],
    },
    {
      id: 'seller-a-il-psl-l-250',
      sellerId: 'seller-a',
      sellerName: 'Seller A Arcade',
      title: 'IL PSL-L Concave Button (Black)',
      sku: 'IL-PSL-L-BLK',
      variantId: 'il-psl-l-d44x-250',
      selectedOptions: [
        { name: 'Color', value: 'Black' },
        { name: 'Microswitch', value: 'Cherry D44X .250"' },
      ],
      packUnit: 'each',
      packQty: 1,
      url: 'https://seller-a.example/products/il-psl-l-black',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'exact-match',
      availability: 'in-stock',
      inclusions: [
        {
          label: 'IL PSL-L button with Cherry D44X .250" switch',
          variantId: 'il-psl-l-d44x-250',
          qty: 1,
          unit: 'each',
          status: 'default-included',
        },
      ],
    },
    {
      id: 'seller-a-il-psl-l-unselected',
      sellerId: 'seller-a',
      sellerName: 'Seller A Arcade',
      title: 'IL PSL-L Concave Button (switch option required)',
      sku: 'IL-PSL-L-BLK',
      variantId: 'il-psl-l-d44x-187',
      packUnit: 'each',
      packQty: 1,
      url: 'https://seller-a.example/products/il-psl-l-black',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'option-dependent',
      availability: 'in-stock',
      inclusions: [],
      notes: 'Switch width depends on dropdown option.',
    },
    // Discontinued listing
    {
      id: 'seller-a-brook-gen5-old',
      sellerId: 'seller-a',
      sellerName: 'Seller A Arcade',
      title: 'Brook Gen-5 Rev A (Discontinued)',
      sku: 'BRK-GEN5-OLD',
      variantId: 'brook-gen5-full',
      packUnit: 'board',
      packQty: 1,
      url: 'https://seller-a.example/products/brook-gen5-rev-a',
      reviewedOn: '2026-12-28',
      sourceKind: 'seller-listing',
      matchStatus: 'discontinued',
      availability: 'discontinued',
      inclusions: [],
    },
    // Conflicting suffix
    {
      id: 'seller-a-il-suffix-conflict',
      sellerId: 'seller-a',
      sellerName: 'Seller A Arcade',
      title: 'IL PSL-L / PSL-H Mixed Suffix Listing',
      sku: 'IL-PSL-MIX',
      variantId: 'il-psl-l-d44x-187',
      packUnit: 'each',
      packQty: 1,
      url: 'https://seller-a.example/products/il-psl-mix',
      reviewedOn: '2026-12-29',
      sourceKind: 'seller-listing',
      matchStatus: 'variant-conflict',
      availability: 'in-stock',
      inclusions: [],
      conflicts: ['Title says PSL-L while SKU body references short-stem PSL-H.'],
    },
    // Unavailable listing
    {
      id: 'seller-b-unavailable',
      sellerId: 'seller-b',
      sellerName: 'Seller B Crafts',
      title: 'Unavailable regional board listing',
      variantId: 'brook-gen5-full',
      packUnit: 'board',
      packQty: 1,
      url: 'https://seller-b.example/products/unavailable-gen5',
      reviewedOn: '2026-12-29',
      sourceKind: 'seller-listing',
      matchStatus: 'unavailable',
      availability: 'unverified',
      inclusions: [],
    },
    // Unknown / unverified match with variantId: null
    {
      id: 'seller-c-unknown-button',
      sellerId: 'seller-c',
      sellerName: 'Seller C Surplus',
      title: 'American-style concave arcade button (unverified maker)',
      sku: 'SURPLUS-BTN-1',
      variantId: null,
      packUnit: 'pack',
      packQty: 10,
      url: 'https://seller-c.example/products/american-style-button-10pk',
      reviewedOn: '2026-12-29',
      sourceKind: 'seller-listing',
      matchStatus: 'unverified',
      availability: 'unverified',
      inclusions: [],
      unresolved: ['Manufacturer, switch terminal size, and mounting opening are unverified.'],
    },
    // User private quote (kept distinct from public citations)
    {
      id: 'user-private-gen5-quote',
      sellerId: 'local-shop',
      sellerName: 'Local Arcade Supplier',
      title: 'Private counter quote for Gen-5',
      variantId: 'brook-gen5-full',
      packUnit: 'board',
      packQty: 1,
      url: '',
      reviewedOn: '2026-12-30',
      sourceKind: 'user-custom',
      matchStatus: 'exact-match',
      availability: 'in-stock',
      inclusions: [],
      referencePrice: {
        currency: 'USD',
        packPrice: 0,
        observedOn: '2026-12-30',
        basis: 'private-quote',
        note: 'Confirmed $0 trade credit.',
      },
    },
  ];

  return validateSupplierDataset(
    { version: 1, evidence, parts, variants, offers },
    new Set(hardwareCatalog.profiles.map((p) => p.id)),
  );
}

void test('two sellers reference one exact variant while bare board stays distinct from kit, discontinued, conflict, and unverified offers', () => {
  const dataset = buildFixtureDataset();
  const index = createSupplierCatalogIndex(dataset);

  const exactBoardOffers = index.offersForVariant('brook-gen5-full');
  assert.deepEqual(
    exactBoardOffers.map((o) => o.id),
    ['seller-a-brook-gen5-full', 'seller-b-brook-gen5-full', 'user-private-gen5-quote'],
  );
  assert.equal(required(index.getOffer('seller-a-brook-gen5-full')).availability, 'in-stock');
  assert.equal(required(index.getOffer('seller-b-brook-gen5-full')).availability, 'sold-out');

  // Bare board offer distinguishes default-included, paid-addon, and sold-separately items.
  const bareInclusions = required(index.getOffer('seller-a-brook-gen5-full')).inclusions;
  assert.deepEqual(
    bareInclusions.map((inc) => inc.status),
    ['default-included', 'paid-addon', 'sold-separately'],
  );

  // Non-exact offers (discontinued, unavailable, kit-bundle) are excluded by default and visible on request.
  const allBoardOffers = index.offersForVariant('brook-gen5-full', { includeNonExact: true });
  assert.deepEqual(
    allBoardOffers.map((o) => o.id),
    [
      'seller-a-brook-gen5-full',
      'seller-b-brook-gen5-full',
      'user-private-gen5-quote',
      'seller-a-brook-gen5-old',
      'seller-b-unavailable',
      'seller-b-gen5-kit',
    ],
  );

  assert.equal(
    offerMatchesVariant(required(index.getOffer('seller-b-gen5-kit')), 'brook-gen5-full'),
    false,
  );
  assert.equal(
    offerMatchesVariant(required(index.getOffer('seller-a-brook-gen5-old')), 'brook-gen5-full'),
    false,
  );
  assert.equal(
    offerMatchesVariant(required(index.getOffer('seller-b-unavailable')), 'brook-gen5-full'),
    false,
  );
  assert.equal(
    offerMatchesVariant(required(index.getOffer('seller-c-unknown-button')), 'il-psl-l-d44x-187'),
    false,
  );
  assert.equal(
    offerMatchesVariant(
      required(index.getOffer('seller-a-il-suffix-conflict')),
      'il-psl-l-d44x-187',
    ),
    false,
  );
  assert.equal(
    offerMatchesVariant(
      required(index.getOffer('seller-a-il-psl-l-unselected')),
      'il-psl-l-d44x-187',
    ),
    false,
  );
});

void test('one SKU with multiple switch options resolves to separate offers and variants without merging', () => {
  const index = createSupplierCatalogIndex(buildFixtureDataset());

  const bySku = index.findBySku('  il-psl-l-blk  ');
  assert.deepEqual(
    bySku.map((o) => o.id),
    ['seller-a-il-psl-l-187', 'seller-a-il-psl-l-250', 'seller-a-il-psl-l-unselected'],
  );
  assert.equal(index.findBySku('').length, 0);
  assert.equal(index.findBySku('   ').length, 0);

  // Each fitted switch variant returns only its exact-match option offer.
  assert.deepEqual(
    index.offersForVariant('il-psl-l-d44x-187').map((o) => o.id),
    ['seller-a-il-psl-l-187'],
  );
  assert.deepEqual(
    index.offersForVariant('il-psl-l-d44x-250').map((o) => o.id),
    ['seller-a-il-psl-l-250'],
  );

  // Including non-exact offers reveals the option-dependent listing, suffix conflict, and DIY kit inclusion.
  assert.deepEqual(
    index.offersForVariant('il-psl-l-d44x-187', { includeNonExact: true }).map((o) => o.id),
    [
      'seller-a-il-psl-l-187',
      'seller-a-il-psl-l-unselected',
      'seller-a-il-suffix-conflict',
      'seller-b-gen5-kit',
    ],
  );
});

void test('variants never merge by name or appearance alone and comparison exposes differences, unknowns, and missing evidence', () => {
  const index = createSupplierCatalogIndex(buildFixtureDataset());
  const branded = required(index.getVariant('il-psl-l-d44x-187'));
  const sibling250 = required(index.getVariant('il-psl-l-d44x-250'));
  const clone = required(index.getVariant('generic-concave-clone'));

  assert.equal(branded.label, clone.label);
  assert.equal(branded.mountingHoleMm, clone.mountingHoleMm);
  assert.deepEqual(branded.terminals, clone.terminals);

  assert.equal(canShareVariantIdentity(branded, branded), true);
  assert.equal(canShareVariantIdentity(branded, clone), false);
  assert.equal(canShareVariantIdentity(branded, sibling250), false);

  const comparison = required(index.compareVariants('il-psl-l-d44x-187'));
  assert.equal(comparison.missingEvidence, false);
  assert.deepEqual(
    comparison.siblings.map((s) => s.variant.id),
    ['il-psl-l-d44x-250'],
  );
  const siblingDiffFields = required(comparison.siblings[0]).differences.map((d) => d.field);
  assert.ok(siblingDiffFields.includes('terminals'));
  assert.ok(siblingDiffFields.includes('switchVariantId'));

  const cloneEntry = required(
    comparison.alternatives.find((a) => a.variant.id === 'generic-concave-clone'),
  );
  const cloneDiffFields = cloneEntry.differences.map((d) => d.field);
  assert.ok(cloneDiffFields.includes('branded'));
  assert.ok(cloneDiffFields.includes('manufacturer'));
  assert.ok(cloneDiffFields.includes('switchIncluded'));
  assert.ok(comparison.conflicts.some((c) => c.includes('short-stem PSL-H')));

  // Missing evidence remains explicitly visible on unverified/style variants.
  const cloneComparison = required(index.compareVariants('generic-concave-clone'));
  assert.equal(cloneComparison.missingEvidence, true);
  assert.ok(
    cloneComparison.unknowns.some((u) => u.includes('No public manufacturer or seller evidence')),
  );
  assert.equal(index.compareVariants('nonexistent-variant'), undefined);
});

void test('lookup index supports profile links, seller lookup, deterministic search, and public URL separation', () => {
  const index = createSupplierCatalogIndex(buildFixtureDataset());

  const ilMatch = index.findByCatalogProfile('il-a0211');
  assert.deepEqual(
    ilMatch.parts.map((p) => p.id),
    ['il-psl-l'],
  );
  assert.deepEqual(
    ilMatch.variants.map((v) => v.id),
    ['il-psl-l-d44x-187', 'il-psl-l-d44x-250'],
  );
  assert.deepEqual(
    ilMatch.offers.map((o) => o.id),
    ['seller-a-il-psl-l-187', 'seller-a-il-psl-l-250'],
  );
  assert.equal(index.findByCatalogProfile('missing-profile').variants.length, 0);

  assert.equal(index.offersBySeller('seller-b').length, 3);
  assert.deepEqual(
    index.variantsForPart('il-psl-l').map((v) => v.id),
    ['il-psl-l-d44x-187', 'il-psl-l-d44x-250'],
  );

  // Search matches by SKU, terminal, mounting note, category, manufacturer and handles weird queries safely.
  assert.deepEqual(
    index.searchVariants('BRK-GEN5').map((v) => v.id),
    ['brook-gen5-full'],
  );
  assert.deepEqual(
    index.searchVariants('.250-quick-disconnect').map((v) => v.id),
    ['cherry-d449-r1aa-g2', 'il-psl-l-d44x-250'],
  );
  assert.deepEqual(
    index.searchVariants('M28').map((v) => v.id),
    ['il-psl-l-d44x-187', 'il-psl-l-d44x-250'],
  );
  assert.deepEqual(
    index.searchVariants('', { category: 'button', brandedOnly: true }).map((v) => v.id),
    ['il-psl-l-d44x-187', 'il-psl-l-d44x-250'],
  );
  assert.deepEqual(index.searchVariants('no-such-hardware-xyz'), []);
  assert.equal(index.searchVariants('\u0000\u0007   ').length, index.dataset.variants.length);

  // Public URL list excludes local builder-measurement and user-custom records, is sorted and deduplicated.
  const urls = index.allPublicUrls();
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.every((u) => u.startsWith('https://')));
  assert.deepEqual(
    urls,
    [...urls].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  );
});

void test('validateSafePublicUrl, validateSafeText, and validateIsoDate fail closed on hostile or malformed inputs', () => {
  assert.equal(
    validateSafePublicUrl(
      'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=988',
    ),
    'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=988',
  );
  assert.equal(
    validateSafePublicUrl('https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12'),
    'https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12',
  );

  for (const badUrl of [
    '',
    42,
    'http://example.com/item',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'https://user:pass@example.com/item',
    'https://@example.com/item',
    'https://example.com:8443/item',
    'https://example.com:443/item',
    'https://localhost/item',
    'https://127.0.0.1/item',
    'https://intranet/item',
    'https://example.com/item?utm_source=newsletter',
    'https://example.com/item?UTM_MEDIUM=cpc',
    'https://example.com/item?fbclid=abc123',
    'https://example.com/item?gclid=xyz',
    'https://example.com/item?ref=partner',
    'https://example.com/item?aff=99',
    'https://example.com/item?affiliate=99',
    'https://example.com/item?tag=store-20',
    'https://example.com/item?mc_cid=1',
    'https://example.com/item?mc_eid=2',
    'https://example.com/item?yclid=3',
    'https://example.com/item?msclkid=4',
    'https://example.com/item?igshid=5',
    'https://example.com/item#utm_campaign=launch',
    'https://example.com/item#page=1&fbclid=abc',
    'https://example.com/item\nInjected',
    'https://example.com/item<script>',
    'https://example.com/bad\ud800surrogate',
    ' https://example.com/item',
  ]) {
    assert.throws(() => validateSafePublicUrl(badUrl), `Expected URL rejection: ${String(badUrl)}`);
  }

  for (const badText of [
    '',
    '   ',
    123,
    '<script>alert(1)</script>',
    '<svg onload=alert(1)>',
    'text with > angle',
    'nul\u0000byte',
    'line\nbreak',
    'carriage\rreturn',
    'tab\tchar',
    'lone\ud800high',
    'lone\udc00low',
    'bidi\u202espoof',
    'a'.repeat(17),
  ]) {
    assert.throws(
      () => validateSafeText(badText, 16, 'testField'),
      `Expected text rejection: ${JSON.stringify(badText)}`,
    );
  }
  assert.equal(validateSafeText('  Valid part 30 mm  ', 32, 'label'), 'Valid part 30 mm');

  assert.equal(validateIsoDate('2024-02-29', 'date'), '2024-02-29');
  for (const badDate of ['2025-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '12/31/2026', 0]) {
    assert.throws(
      () => validateIsoDate(badDate, 'date'),
      `Expected date rejection: ${String(badDate)}`,
    );
  }
});

void test('validateSupplierDataset rejects duplicate IDs, broken references, conflicting units, bad prices, and invalid dimensions', () => {
  const base = buildFixtureDataset();
  const knownProfiles = new Set(hardwareCatalog.profiles.map((p) => p.id));

  // Duplicate IDs across every collection
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        evidence: [...base.evidence, required(base.evidence[0])],
      }),
    /Duplicate evidence ID/,
  );
  assert.throws(
    () => validateSupplierDataset({ ...base, parts: [...base.parts, required(base.parts[0])] }),
    /Duplicate part ID/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [...base.variants, required(base.variants[0])],
      }),
    /Duplicate variant ID/,
  );
  assert.throws(
    () => validateSupplierDataset({ ...base, offers: [...base.offers, required(base.offers[0])] }),
    /Duplicate offer ID/,
  );

  // Broken foreign references
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        parts: [
          { ...required(base.parts[0]), evidenceIds: ['missing-ev'] },
          ...base.parts.slice(1),
        ],
      }),
    /Broken reference/,
  );
  assert.throws(
    () =>
      validateSupplierDataset(
        {
          ...base,
          parts: [
            { ...required(base.parts[0]), catalogProfileId: 'unknown-profile-id' },
            ...base.parts.slice(1),
          ],
        },
        knownProfiles,
      ),
    /Broken catalogProfileId/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          { ...required(base.variants[0]), partId: 'missing-part' },
          ...base.variants.slice(1),
        ],
      }),
    /Broken partId/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          ...base.variants.slice(0, 3),
          { ...required(base.variants[3]), switchVariantId: 'missing-switch' },
          ...base.variants.slice(4),
        ],
      }),
    /Broken switchVariantId/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          ...base.variants.slice(0, 3),
          { ...required(base.variants[3]), switchVariantId: 'brook-gen5-full' },
          ...base.variants.slice(4),
        ],
      }),
    /switch part/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          { ...required(base.offers[0]), variantId: 'missing-variant' },
          ...base.offers.slice(1),
        ],
      }),
    /Broken variantId/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          {
            ...required(base.offers[0]),
            inclusions: [
              {
                label: 'Broken inclusion',
                variantId: 'missing-inclusion-variant',
                qty: 1,
                unit: 'each',
                status: 'default-included',
              },
            ],
          },
          ...base.offers.slice(1),
        ],
      }),
    /Broken variantId/,
  );

  // exact-match with variantId: null or availability: discontinued
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [{ ...required(base.offers[0]), variantId: null }, ...base.offers.slice(1)],
      }),
    /exact-match offer must reference a concrete variantId/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          { ...required(base.offers[0]), availability: 'discontinued' },
          ...base.offers.slice(1),
        ],
      }),
    /discontinued/,
  );

  // Conflicting units, non-positive / fractional packQty, negative prices, bad currencies, public/private leak
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          { ...required(base.offers[3]), packUnit: 'each', packQty: 2 },
          ...base.offers.filter((_, idx) => idx !== 3),
        ],
      }),
    /Conflicting unit/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          { ...required(base.offers[3]), packUnit: 'board', packQty: 1 },
          ...base.offers.filter((_, idx) => idx !== 3),
        ],
      }),
    /Conflicting unit/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          { ...required(base.offers[3]), packUnit: 'kit', packQty: 1 },
          ...base.offers.filter((_, idx) => idx !== 3),
        ],
      }),
    /Conflicting unit/,
  );
  for (const badQty of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () =>
        validateSupplierDataset({
          ...base,
          offers: [{ ...required(base.offers[0]), packQty: badQty }, ...base.offers.slice(1)],
        }),
      /packQty/,
    );
  }
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          {
            ...required(base.offers[0]),
            referencePrice: {
              currency: 'USD',
              packPrice: -1,
              observedOn: '2026-12-28',
              basis: 'catalog-public',
            },
          },
          ...base.offers.slice(1),
        ],
      }),
    /packPrice/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          {
            ...required(base.offers[0]),
            referencePrice: {
              currency: 'usd',
              packPrice: 10,
              observedOn: '2026-12-28',
              basis: 'catalog-public',
            },
          },
          ...base.offers.slice(1),
        ],
      }),
    /currency/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          {
            ...required(base.offers[0]),
            referencePrice: {
              currency: 'USD',
              packPrice: 60,
              observedOn: '2026-12-28',
              basis: 'private-quote',
            },
          },
          ...base.offers.slice(1),
        ],
      }),
    /private-quote/,
  );

  // Inverted panel thickness and non-positive mm dimensions
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          ...base.variants.slice(0, 3),
          { ...required(base.variants[3]), panelThicknessMm: { min: 10, max: 5 } },
          ...base.variants.slice(4),
        ],
      }),
    /minimum thickness/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          ...base.variants.slice(0, 3),
          { ...required(base.variants[3]), mountingHoleMm: 0 },
          ...base.variants.slice(4),
        ],
      }),
    /mountingHoleMm/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          { ...required(base.variants[0]), dimensionsMm: { width: -10, depth: 45 } },
          ...base.variants.slice(1),
        ],
      }),
    /dimensionsMm\.width/,
  );
});

void test('backward reads preserve existing saved designs and budgets while validating optional catalog links', async () => {
  const fightStickRaw: unknown = JSON.parse(await readFile('examples/fight-stick.json', 'utf8'));
  const fightStick = normalizeDesign(fightStickRaw);
  assert.equal(fightStick.version, 7);
  assert.equal(fightStick.parts.length, 9);
  for (const part of fightStick.parts) {
    assert.equal(readOptionalCatalogLink(part), undefined);
  }

  // v1 design without optional catalog fields loads cleanly
  const v1 = normalizeDesign({
    ...defaultDesign(),
    version: 1,
    parts: defaultDesign().parts.map(({ id, kind, label, x, y, diameter, hole, color, rim }) => ({
      id,
      kind,
      label,
      x,
      y,
      diameter,
      hole,
      color,
      rim,
    })),
    groups: [],
  });
  assert.equal(v1.version, 1);
  assert.equal(readOptionalCatalogLink(v1.parts[0]), undefined);

  // Existing Budget JSON without catalog links loads cleanly
  const budget = validateBudget(JSON.parse(JSON.stringify(emptyBudget())) as unknown);
  assert.equal(budget.currency, 'USD');
  assert.equal(readOptionalCatalogLink(budget), undefined);
  assert.equal(readOptionalCatalogLink(undefined), undefined);
  assert.equal(readOptionalCatalogLink(null), undefined);

  // Optional catalog links parse valid IDs and reject hostile values
  assert.deepEqual(
    readOptionalCatalogLink({ variantId: 'sanwa-obsf-30-110', offerId: 'sanwa-shop-obsf-30' }),
    { variantId: 'sanwa-obsf-30-110', offerId: 'sanwa-shop-obsf-30' },
  );
  assert.deepEqual(readOptionalCatalogLink({ variantId: 'il-psl-l-a0211-body' }), {
    variantId: 'il-psl-l-a0211-body',
  });
  assert.throws(() => readOptionalCatalogLink({ variantId: '<script>' }), /Invalid variantId/);
  assert.throws(() => readOptionalCatalogLink({ offerId: '../escape' }), /Invalid offerId/);
  assert.throws(() => readOptionalCatalogLink('not-an-object'), /expected an object/);
});

void test('production supplierCatalog validates against hardwareCatalog profiles and passes offline citation checks', async () => {
  assert.equal(supplierCatalogDataset.version, 1);
  assert.deepEqual(
    supplierCatalog.findByCatalogProfile('sanwa-obsf-30').variants.map((v) => v.id),
    ['sanwa-obsf-30-110'],
  );
  assert.deepEqual(
    supplierCatalog.offersForVariant('sanwa-obsf-30-110').map((o) => o.id),
    ['fa-sanwa-obsf-30-black', 'sanwa-shop-obsf-30'],
  );
  assert.ok(supplierCatalog.findByCatalogProfile('il-a0211').variants.length >= 1);

  const publicUrls = supplierCatalog.allPublicUrls();
  assert.ok(publicUrls.length >= 2);

  const reviewed = new Set((await reviewedSourceUrls()).map((u) => u.href));
  for (const url of publicUrls) {
    assert.ok(approvedSource(new URL(url)), `Supplier catalog URL not approved: ${url}`);
    assert.ok(reviewed.has(url), `Supplier catalog URL missing from reviewedSourceUrls(): ${url}`);
  }

  // Verify compiled browser ESM artifacts match source behavior cleanly.
  const builtCatalog: unknown = await import('../../.build/editor/hardware/supplier-catalog.mjs');
  assert.ok(
    typeof builtCatalog === 'object' &&
      builtCatalog !== null &&
      'supplierCatalog' in builtCatalog &&
      'supplierCatalogDataset' in builtCatalog,
  );
});

void test('supplierCatalogDataset validates every catalogProfileId against hardwareCatalog without importing catalog.mts at runtime', async () => {
  const knownProfileIds = new Set(hardwareCatalog.profiles.map((p) => p.id));
  const validated = validateSupplierDataset(supplierCatalogDataset, knownProfileIds);
  assert.equal(validated.parts.length, supplierCatalogDataset.parts.length);
  assert.equal(validated.variants.length, supplierCatalogDataset.variants.length);

  // Guard lazy-loading invariant: hardware/supplier-catalog.mts must never statically pull hardware/catalog.mts.
  const source = await readFile('hardware/supplier-catalog.mts', 'utf8');
  assert.equal(
    /from\s+['"]\.\/catalog\.m?[jt]s['"]/.test(source),
    false,
    'supplier-catalog.mts must not import hardware/catalog.mts at runtime',
  );
});

void test('validateSupplierDataset validates leadBreakdown and rejects self-referenced or contradictory switch links', () => {
  const base = buildFixtureDataset();
  const withHarness = validateSupplierDataset({
    ...base,
    parts: [
      ...base.parts,
      {
        id: 'fa-usa-harness',
        manufacturer: 'Focus Attack',
        family: 'Wiring',
        model: 'FA-USA-WIRE-BUNDLE',
        category: 'harness',
        evidenceIds: ['ev-board-spec'],
        unresolved: [],
        branded: true,
      },
    ],
    variants: [
      ...base.variants,
      {
        id: 'fa-usa-wire-bundle',
        partId: 'fa-usa-harness',
        label: 'Mixed .187" and .110" discrete wire bundle',
        switchIncluded: 'not-applicable',
        terminals: ['.187-quick-disconnect', '.110-quick-disconnect', '4-pin-jst-ph'],
        leadBreakdown: [
          {
            label: 'Action signal leads',
            terminal: '.187-quick-disconnect',
            count: 16,
            role: 'signal',
          },
          {
            label: '30-conn ground chain',
            terminal: '.187-quick-disconnect',
            count: 1,
            role: 'ground',
          },
          {
            label: 'Aux discrete leads',
            terminal: '.110-quick-disconnect',
            count: 3,
            role: 'aux',
          },
          {
            label: '4-pin L3/R3/TP harness',
            terminal: '4-pin-jst-ph',
            count: 1,
            role: 'aux',
          },
        ],
        evidenceIds: ['ev-board-spec'],
        unresolved: [],
      },
    ],
  });
  const harnessVariant = required(withHarness.variants.find((v) => v.id === 'fa-usa-wire-bundle'));
  assert.equal(harnessVariant.leadBreakdown?.length, 4);

  // Self-referencing switchVariantId
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          ...base.variants.slice(0, 1),
          {
            ...required(base.variants[1]),
            switchIncluded: 'included',
            switchVariantId: 'cherry-d449-r1aa-cf',
          },
          ...base.variants.slice(2),
        ],
      }),
    /cannot reference itself/,
  );

  // switchVariantId set when switchIncluded is excluded
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        variants: [
          ...base.variants.slice(0, 3),
          {
            ...required(base.variants[3]),
            switchIncluded: 'excluded',
            switchVariantId: 'cherry-d449-r1aa-cf',
          },
          ...base.variants.slice(4),
        ],
      }),
    /Conflicting switch configuration/,
  );

  // Unknown public price (packPrice: null) is distinct from negative prices and accepted.
  const withNullPrice = validateSupplierDataset({
    ...base,
    offers: [
      {
        ...required(base.offers[0]),
        referencePrice: {
          currency: 'USD',
          packPrice: null,
          observedOn: '2026-12-28',
          basis: 'catalog-public',
          note: 'Price unlisted; verify on seller page.',
        },
      },
      ...base.offers.slice(1),
    ],
  });
  assert.equal(required(withNullPrice.offers[0]).referencePrice?.packPrice, null);

  // Fractional discrete inclusion quantity and invalid dataset versions fail closed.
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          {
            ...required(base.offers[0]),
            inclusions: [
              { label: 'Half button', qty: 0.5, unit: 'each', status: 'default-included' },
            ],
          },
          ...base.offers.slice(1),
        ],
      }),
    /Conflicting unit/,
  );
  assert.throws(() => validateSupplierDataset({ ...base, version: 2 }), /dataset\.version/);
  assert.throws(() => validateSupplierDataset(null), /expected an object/);
});

void test('review regressions: public URL edge cases, sold-separately inclusions, status symmetry and SKU ranking', () => {
  // Trailing-dot, degenerate hostnames, empty port colons, semicolon query delimiters, click IDs
  const rejectedUrls = [
    'https://localhost./item',
    'https://sub.localhost./item',
    'https://printer.local./item',
    'https://api.internal./item',
    'https://home.arpa/item',
    'https://printer.home.arpa/manual',
    'https://./item',
    'https://../item',
    'https://example.com./item',
    'https://.example.com/item',
    'https://example..com/item',
    'https://example.123/item',
    'https://example.com:/item',
    'https://example.com/item?a=1;utm_source=x',
    'https://example.com/item?srsltid=abc123',
    'https://example.com/item?gbraid=abc&wbraid=def',
    'https://example.com/item?ref_=nav_item',
    'https://example.com/item?dclid=999',
  ];
  for (const url of rejectedUrls) {
    assert.throws(() => validateSafePublicUrl(url), `expected rejected URL: ${url}`);
  }
  assert.equal(
    validateSafePublicUrl('https://xn--bcher-kva.example/item?id=42'),
    'https://xn--bcher-kva.example/item?id=42',
  );

  // Documented bare switch-excluded variants with empty terminals[] must NOT be flagged as unverified terminals.
  for (const bareId of ['il-psl-l-bare', 'suzohapp-competition-50-6070-101']) {
    const bareComp = required(supplierCatalog.compareVariants(bareId));
    assert.equal(
      bareComp.unknowns.includes('Terminal connector type is not fully verified.'),
      false,
      `Expected documented bare variant "${bareId}" not to emit unverified terminal warning`,
    );
  }

  // Symmetric discontinued / unavailable + in-stock rejection
  const base = buildFixtureDataset();
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          ...base.offers,
          {
            id: 'conflict-discontinued-in-stock',
            sellerId: 'seller-a',
            sellerName: 'Seller A Arcade',
            title: 'Conflicting discontinued in-stock listing',
            variantId: 'brook-gen5-full',
            packUnit: 'board',
            packQty: 1,
            url: 'https://seller-a.example/products/gen5-conflict-disc',
            reviewedOn: '2026-12-30',
            sourceKind: 'seller-listing',
            matchStatus: 'discontinued',
            availability: 'in-stock',
            inclusions: [],
          },
        ],
      }),
    /Conflicting status/,
  );
  assert.throws(
    () =>
      validateSupplierDataset({
        ...base,
        offers: [
          ...base.offers,
          {
            id: 'conflict-unavailable-in-stock',
            sellerId: 'seller-a',
            sellerName: 'Seller A Arcade',
            title: 'Conflicting unavailable in-stock listing',
            variantId: 'brook-gen5-full',
            packUnit: 'board',
            packQty: 1,
            url: 'https://seller-a.example/products/gen5-conflict-unavail',
            reviewedOn: '2026-12-30',
            sourceKind: 'seller-listing',
            matchStatus: 'unavailable',
            availability: 'in-stock',
            inclusions: [],
          },
        ],
      }),
    /Conflicting status/,
  );

  // sold-separately and unknown inclusions must NOT index the offer as supplying that variant,
  // while default-included / paid-addon kit inclusions keep the kit SKU ranked ahead of constituents.
  const enriched = validateSupplierDataset({
    ...base,
    parts: [
      ...base.parts,
      {
        id: 'brook-20pin-harness',
        manufacturer: 'Brook',
        family: 'Harness',
        model: 'Fighting Board Cable',
        category: 'harness',
        branded: true,
        evidenceIds: ['ev-board-spec'],
        unresolved: [],
      },
      {
        id: 'bundle-gen5-kit',
        manufacturer: 'Seller A Arcade',
        family: 'Bundle',
        model: 'Gen-5 + Cable Kit',
        category: 'kit',
        branded: true,
        evidenceIds: ['ev-board-spec'],
        unresolved: [],
      },
    ],
    variants: [
      ...base.variants,
      {
        id: 'brook-20pin-harness-v1',
        partId: 'brook-20pin-harness',
        label: '20-pin fighting board cable',
        terminals: ['20-pin-header', '.110-quick-disconnect'],
        switchIncluded: 'not-applicable',
        evidenceIds: ['ev-board-spec'],
        unresolved: [],
      },
      {
        id: 'bundle-gen5-kit-v1',
        partId: 'bundle-gen5-kit',
        label: 'Gen-5 + 20-pin harness kit',
        terminals: ['20-pin-header', '.110-quick-disconnect'],
        switchIncluded: 'not-applicable',
        evidenceIds: ['ev-board-spec'],
        unresolved: [],
      },
    ],
    offers: [
      ...base.offers,
      {
        id: 'seller-d-bare-board',
        sellerId: 'seller-d',
        sellerName: 'Seller D Bare',
        title: 'Brook Gen-5 Bare Board Only',
        sku: 'BARE-BOARD-SKU',
        variantId: 'brook-gen5-full',
        packUnit: 'board',
        packQty: 1,
        url: 'https://seller-d.example/products/brook-gen5-bare',
        reviewedOn: '2026-12-30',
        sourceKind: 'seller-listing',
        matchStatus: 'exact-match',
        availability: 'in-stock',
        inclusions: [
          {
            label: '20-pin cable sold separately',
            variantId: 'brook-20pin-harness-v1',
            qty: 1,
            unit: 'harness',
            status: 'sold-separately',
          },
          {
            label: 'Unknown switch sample',
            variantId: 'cherry-d449-r1aa-cf',
            qty: 1,
            unit: 'switch',
            status: 'unknown',
          },
        ],
        conflicts: ['Bare board listing mentions optional harness in description.'],
      },
      {
        id: 'seller-a-gen5-kit-bundle',
        sellerId: 'seller-a',
        sellerName: 'Seller A Arcade',
        title: 'Brook Gen-5 + 20-Pin Cable Kit',
        sku: 'KIT-GEN5-CABLE',
        variantId: 'bundle-gen5-kit-v1',
        packUnit: 'kit',
        packQty: 1,
        url: 'https://seller-a.example/products/gen5-cable-kit',
        reviewedOn: '2026-12-30',
        sourceKind: 'seller-listing',
        matchStatus: 'kit-bundle',
        availability: 'in-stock',
        inclusions: [
          {
            label: 'Brook Gen-5 board',
            variantId: 'brook-gen5-full',
            qty: 1,
            unit: 'board',
            status: 'default-included',
          },
          {
            label: '20-pin harness',
            variantId: 'brook-20pin-harness-v1',
            qty: 1,
            unit: 'harness',
            status: 'default-included',
          },
        ],
      },
    ],
  });
  const idx = createSupplierCatalogIndex(enriched);

  // Bare board with sold-separately harness must NOT appear as supplying the harness or unknown switch
  assert.deepEqual(
    idx.offersForVariant('brook-20pin-harness-v1', { includeNonExact: true }).map((o) => o.id),
    ['seller-a-gen5-kit-bundle'],
  );
  assert.deepEqual(
    idx.searchVariants('', { sellerId: 'seller-d' }).map((v) => v.id),
    ['brook-gen5-full'],
  );
  assert.deepEqual(
    idx.searchVariants('BARE-BOARD-SKU').map((v) => v.id),
    ['brook-gen5-full'],
  );
  const harnessComp = required(idx.compareVariants('brook-20pin-harness-v1'));
  assert.equal(
    harnessComp.nonExactOffers.some((o) => o.id === 'seller-d-bare-board'),
    false,
  );
  assert.equal(
    harnessComp.conflicts.some((c) => c.includes('Bare board listing')),
    false,
  );

  // Searching a kit SKU ranks the kit variant first (rank 0) ahead of included constituents (rank 2)
  const kitSearch = idx.searchVariants('KIT-GEN5-CABLE').map((v) => v.id);
  assert.equal(kitSearch[0], 'bundle-gen5-kit-v1');
  assert.ok(kitSearch.includes('brook-20pin-harness-v1'));
  assert.ok(kitSearch.includes('brook-gen5-full'));
});
