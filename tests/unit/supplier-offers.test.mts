import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSupplierCatalogIndex,
  offerMatchesVariant,
  validateIsoDate,
  validateSafePublicUrl,
  validateSupplierDataset,
  type EvidenceRecord,
  type ManufacturerPart,
  type PartCategory,
  type PartVariant,
  type SupplierCatalogDataset,
  type SupplierOffer,
} from '../../hardware/supplier-schema.mts';
import {
  baseEvidence,
  baseOffers,
  baseParts,
  baseVariants,
  supplierCatalog,
} from '../../hardware/supplier-catalog.mts';
import {
  bundleEvidence,
  bundleParts,
  bundleVariants,
  curatedOffers,
  supplierCatalogReviewGuide,
} from '../../hardware/supplier-offers.mts';
import { hardwareCatalog } from '../../hardware/catalog.mts';
import { required } from '../tooling-helpers.mts';

// Minimal test-local stubs for canonical #780 and #781 part/variant IDs referenced by
// curatedOffers before #780/#781/#782 are integrated into hardware/supplier-catalog.mts.
function buildReferencedStubs(brookCableCategory: PartCategory = 'harness'): {
  readonly evidence: readonly EvidenceRecord[];
  readonly parts: readonly ManufacturerPart[];
  readonly variants: readonly PartVariant[];
} {
  const evidence: EvidenceRecord[] = [
    {
      id: 'ev-stub-780-components',
      kind: 'manufacturer-spec',
      title: 'Stub manufacturer reference for #780 control and switch IDs',
      url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=988',
      reviewedOn: '2027-01-01',
    },
    {
      id: 'ev-stub-781-brook',
      kind: 'manufacturer-spec',
      title: 'Stub manufacturer reference for #781 Brook Gen-5 and cable IDs',
      url: 'https://www.brookaccessory.com/products/gen5series/index.html',
      reviewedOn: '2027-01-01',
    },
  ];

  const parts: ManufacturerPart[] = [
    {
      id: 'stub-cherry-d44x',
      manufacturer: 'ZF / Cherry',
      family: 'D44',
      model: 'D44X',
      category: 'switch',
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
      branded: true,
    },
    {
      id: 'stub-suzohapp-competition',
      manufacturer: 'Suzo-Happ',
      family: 'Competition',
      model: 'Competition Convex (58-9616-L)',
      category: 'button',
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
      branded: true,
    },
    {
      id: 'stub-baolian-locking-iii',
      manufacturer: 'Baolian',
      family: 'Round-Locking III',
      model: 'Round-Locking III 30',
      category: 'button',
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
      branded: true,
    },
    {
      id: 'stub-brook-gen5',
      manufacturer: 'Brook',
      family: 'Gen-5',
      model: 'Gen-5 Fighting Board',
      category: 'encoder',
      evidenceIds: ['ev-stub-781-brook'],
      unresolved: [],
      branded: true,
    },
    {
      id: 'stub-sanwa-jlf',
      manufacturer: 'Sanwa Denshi',
      family: 'JLF',
      model: 'JLF-TP-8YT',
      category: 'lever',
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
      branded: true,
    },
    {
      id: 'stub-sanwa-obsf-24',
      manufacturer: 'Sanwa Denshi',
      family: 'OBSF',
      model: 'OBSF-24',
      category: 'button',
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
      branded: true,
    },
    {
      id: 'stub-brook-fighting-board-cable',
      manufacturer: 'Brook',
      family: 'Fighting Board Cable',
      model: 'Fighting Board Cable',
      category: brookCableCategory,
      evidenceIds: ['ev-stub-781-brook'],
      unresolved: [],
      branded: true,
    },
  ];

  const variants: PartVariant[] = [
    {
      id: 'cherry-d44x-187',
      partId: 'stub-cherry-d44x',
      label: 'Cherry D44X .187" microswitch',
      switchIncluded: 'not-applicable',
      terminals: ['.187-quick-disconnect'],
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'il-psl-l-bare',
      partId: 'il-psl-l',
      label: 'IL PSL-L concave long-stem bare body (no microswitch)',
      switchIncluded: 'excluded',
      terminals: [],
      mountingHoleMm: 28.5,
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'il-psl-l-d44x-187',
      partId: 'il-psl-l',
      label: 'IL PSL-L concave long-stem with Cherry D44X .187"',
      switchIncluded: 'included',
      switchVariantId: 'cherry-d44x-187',
      terminals: ['.187-quick-disconnect'],
      mountingHoleMm: 28.5,
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'suzohapp-ultimate-concave-h-187',
      partId: 'stub-suzohapp-competition',
      label: 'Suzo-Happ Ultimate Concave (.187", horizontal switch)',
      switchIncluded: 'included',
      terminals: ['.187-quick-disconnect'],
      mountingHoleMm: 28.575,
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'sanwa-obsf-30-110',
      partId: 'sanwa-obsf-30',
      label: 'Sanwa OBSF-30 snap-in with SW-68 (.110")',
      switchIncluded: 'included',
      terminals: ['.110-quick-disconnect'],
      mountingHoleMm: 30,
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'sanwa-obsf-24-110',
      partId: 'stub-sanwa-obsf-24',
      label: 'Sanwa OBSF-24 snap-in with SW-68 (.110")',
      switchIncluded: 'included',
      terminals: ['.110-quick-disconnect'],
      mountingHoleMm: 24,
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'sanwa-jlf-tp-8yt-5pin',
      partId: 'stub-sanwa-jlf',
      label: 'Sanwa JLF-TP-8YT 5-pin joystick',
      switchIncluded: 'included',
      terminals: ['5-pin-jst-ph'],
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'baolian-locking-iii-30-110',
      partId: 'stub-baolian-locking-iii',
      label: 'Baolian Round-Locking III 30 mm (.110")',
      switchIncluded: 'included',
      terminals: ['.110-quick-disconnect'],
      evidenceIds: ['ev-stub-780-components'],
      unresolved: [],
    },
    {
      id: 'brook-gen5-full',
      partId: 'stub-brook-gen5',
      label: 'Brook Gen-5 Full-Size Fighting Board',
      switchIncluded: 'not-applicable',
      terminals: ['20-pin-header', 'screw-terminal', '4-pin-jst-ph', 'usb-b'],
      dimensionsMm: { width: 96.01, depth: 45.01, height: null },
      evidenceIds: ['ev-stub-781-brook'],
      unresolved: [],
    },
    {
      id: 'brook-fighting-board-cable',
      partId: 'stub-brook-fighting-board-cable',
      label: 'Brook Fighting Board Cable (20-pin + 4-pin L3/R3/TP)',
      switchIncluded: 'not-applicable',
      terminals: ['20-pin-header', '5-pin-jst-ph', '4-pin-jst-ph', '.110-quick-disconnect'],
      evidenceIds: ['ev-stub-781-brook'],
      unresolved: [],
    },
  ];

  return { evidence, parts, variants };
}

function buildCombinedDataset(options?: {
  readonly extraOffers?: readonly SupplierOffer[];
  readonly brookCableCategory?: PartCategory;
}): SupplierCatalogDataset {
  const stubs = buildReferencedStubs(options?.brookCableCategory);
  const knownProfiles = new Set(hardwareCatalog.profiles.map((p) => p.id));
  return validateSupplierDataset(
    {
      version: 1,
      evidence: [...baseEvidence, ...stubs.evidence, ...bundleEvidence],
      parts: [...baseParts, ...stubs.parts, ...bundleParts],
      variants: [...baseVariants, ...stubs.variants, ...bundleVariants],
      offers: [...baseOffers, ...curatedOffers, ...(options?.extraOffers ?? [])],
    },
    knownProfiles,
  );
}

void test('bundle slices and curatedOffers validate cleanly through validateSupplierDataset with zero errors', () => {
  const dataset = buildCombinedDataset();
  assert.equal(dataset.version, 1);

  // Confirm compatibility regardless of whether #781 categorizes brook-fighting-board-cable
  // as a harness or accessory part.
  const accessoryDataset = buildCombinedDataset({ brookCableCategory: 'accessory' });
  assert.equal(accessoryDataset.version, 1);

  assert.deepEqual(
    bundleParts.map((part) => part.id),
    [
      'part-fa-usa-wire-bundle',
      'part-fa-ufb20pin-harness',
      'part-fa-187-to-5pin-adapter',
      'part-neutrik-nausb-w',
      'part-rac-sanwa-diy-kit',
      'part-rac-fightbox-m8',
      'part-rac-fightbox-r8-mk',
    ],
  );
  assert.deepEqual(
    bundleVariants.map((variant) => variant.id),
    [
      'fa-usa-wire-bundle',
      'fa-ufb20pin-harness',
      'fa-187-to-5pin-lever-adapter',
      'neutrik-nausb-w-ab',
      'rac-sanwa-diy-kit',
      'rac-fightbox-m8-controller',
      'rac-fightbox-r8-mk-unverified',
    ],
  );
});

void test('both curated stores and Brook Store are represented and brook-gen5-full resolves to distinct multi-seller offers', () => {
  const index = createSupplierCatalogIndex(buildCombinedDataset());

  assert.ok(index.offersBySeller('focus-attack').length >= 8);
  assert.ok(index.offersBySeller('retro-arcade-crafts').length >= 5);
  assert.ok(index.offersBySeller('brook-store').length >= 1);

  const exactGen5Offers = index.offersForVariant('brook-gen5-full');
  assert.deepEqual(
    exactGen5Offers.map((offer) => offer.id),
    ['fa-brook-gen5-full', 'rac-brook-gen5-full'],
  );

  const faOffer = required(index.getOffer('fa-brook-gen5-full'));
  assert.equal(faOffer.sellerId, 'focus-attack');
  assert.equal(faOffer.matchStatus, 'exact-match');
  assert.equal(faOffer.availability, 'in-stock');
  assert.equal(faOffer.referencePrice?.currency, 'USD');
  assert.equal(faOffer.referencePrice?.packPrice, 74.95);
  assert.equal(faOffer.referencePrice?.observedOn, '2027-01-01');
  assert.equal(faOffer.referencePrice?.basis, 'catalog-public');
  assert.equal(faOffer.inclusions.filter((inc) => inc.status === 'default-included').length, 1);
  assert.ok(
    faOffer.inclusions.some(
      (inc) => inc.status === 'paid-addon' && inc.variantId === 'fa-usa-wire-bundle',
    ),
  );
  assert.ok(
    faOffer.inclusions.some(
      (inc) => inc.status === 'paid-addon' && inc.label.includes('Japan Wire Bundle'),
    ),
  );
  assert.ok(
    faOffer.inclusions.some((inc) => inc.status === 'paid-addon' && inc.label.includes('USB A/B')),
  );
  assert.ok(
    faOffer.inclusions.some(
      (inc) => inc.status === 'paid-addon' && inc.label.includes('OLED Display Kit'),
    ),
  );
  assert.ok(
    faOffer.inclusions.some(
      (inc) => inc.status === 'paid-addon' && inc.label.includes('PCB Mounting Feet'),
    ),
  );
  assert.ok(faOffer.inclusions.some((inc) => inc.status === 'sold-separately'));
  assert.ok(faOffer.conflicts?.some((conflict) => conflict.includes('Gen 5X')));

  const racOffer = required(index.getOffer('rac-brook-gen5-full'));
  assert.equal(racOffer.sellerId, 'retro-arcade-crafts');
  assert.equal(racOffer.matchStatus, 'exact-match');
  assert.equal(racOffer.availability, 'sold-out');
  assert.equal(racOffer.referencePrice?.currency, 'USD');
  assert.equal(racOffer.referencePrice?.packPrice, 80);
  assert.equal(racOffer.referencePrice?.observedOn, '2027-01-01');
  assert.equal(racOffer.referencePrice?.basis, 'catalog-public');
  assert.equal(racOffer.inclusions.filter((inc) => inc.status === 'default-included').length, 1);
  assert.ok(racOffer.conflicts?.some((conflict) => conflict.includes('Switch 2')));

  // Variant comparison surfaces both sellers' preserved listing conflicts.
  const comparison = required(index.compareVariants('brook-gen5-full'));
  assert.equal(comparison.exactOffers.length, 2);
  assert.ok(comparison.conflicts.some((c) => c.includes('Gen 5X')));
  assert.ok(comparison.conflicts.some((c) => c.includes('Switch 2')));

  // Brook Store cable is tracked separately from the PCB as a manufacturer-store offer.
  const brookCableOffer = required(index.getOffer('brook-store-fighting-board-cable'));
  assert.equal(brookCableOffer.sellerId, 'brook-store');
  assert.equal(brookCableOffer.sourceKind, 'manufacturer-store');
  assert.equal(brookCableOffer.matchStatus, 'exact-match');
  assert.equal(brookCableOffer.availability, 'sold-out');
  assert.equal(brookCableOffer.referencePrice?.packPrice, 17.99);
  assert.equal(brookCableOffer.referencePrice?.basis, 'catalog-public');
  assert.ok(
    brookCableOffer.inclusions.some(
      (inc) => inc.status === 'sold-separately' && inc.label.includes('PCB'),
    ),
  );
});

void test('one Focus Attack IL PSL-L listing produces distinct offers by selected switch option without cross-matching', () => {
  const index = createSupplierCatalogIndex(buildCombinedDataset());

  const bareOffer = required(index.getOffer('fa-il-psl-l-blue-bare'));
  const d44xOffer = required(index.getOffer('fa-il-psl-l-blue-d44x-187'));

  assert.equal(
    bareOffer.url,
    'https://focusattack.com/il-psl-l-translucent-concave-long-stem-pushbutton-blue/',
  );
  assert.equal(d44xOffer.url, bareOffer.url);
  assert.notEqual(bareOffer.id, d44xOffer.id);

  assert.deepEqual(
    index.offersForVariant('il-psl-l-bare').map((o) => o.id),
    ['fa-il-psl-l-blue-bare'],
  );
  assert.deepEqual(
    index.offersForVariant('il-psl-l-d44x-187').map((o) => o.id),
    ['fa-il-psl-l-blue-d44x-187'],
  );
  assert.equal(offerMatchesVariant(bareOffer, 'il-psl-l-bare'), true);
  assert.equal(offerMatchesVariant(bareOffer, 'il-psl-l-d44x-187'), false);
  assert.equal(offerMatchesVariant(d44xOffer, 'il-psl-l-d44x-187'), true);
  assert.equal(offerMatchesVariant(d44xOffer, 'il-psl-l-bare'), false);

  assert.ok(
    bareOffer.selectedOptions?.some(
      (opt) => opt.name === 'Microswitch' && opt.value.includes('None'),
    ),
  );
  assert.ok(
    d44xOffer.selectedOptions?.some(
      (opt) => opt.name === 'Microswitch' && opt.value.includes('Cherry D44X'),
    ),
  );
  assert.ok(
    d44xOffer.inclusions.some(
      (inc) => inc.variantId === 'cherry-d44x-187' && inc.status === 'paid-addon',
    ),
  );

  // Suzo-Happ concave clearance listing remains option-dependent and notes switch sold separately.
  const happOffer = required(index.getOffer('fa-suzohapp-concave-p1-white'));
  assert.equal(happOffer.matchStatus, 'option-dependent');
  assert.equal(offerMatchesVariant(happOffer, 'suzohapp-ultimate-concave-h-187'), false);
  assert.ok(
    happOffer.inclusions.some(
      (inc) => inc.status === 'sold-separately' && inc.label.includes('Microswitch'),
    ),
  );
  assert.ok(happOffer.conflicts?.some((c) => c.includes('concave')));

  // Sanwa OBSF-30 and Baolian collection offers match their expected strictness.
  assert.deepEqual(
    index.offersForVariant('sanwa-obsf-30-110').map((o) => o.id),
    ['fa-sanwa-obsf-30-black', 'sanwa-shop-obsf-30'],
  );
  const baolianOffer = required(index.getOffer('rac-baolian-buttons-collection'));
  assert.equal(baolianOffer.matchStatus, 'option-dependent');
  assert.equal(offerMatchesVariant(baolianOffer, 'baolian-locking-iii-30-110'), false);
});

void test('wiring bundles, lever-only adapter, USB feed-through, DIY kit, and FightBox M8 preserve exact lead counts and caveats', () => {
  const index = createSupplierCatalogIndex(buildCombinedDataset());

  // FA-USA-WIRE-BUNDLE preserves individually counted .187" and .110" lead groups (16 + 1 + 3 + 1 + 1).
  const usaBundleVariant = required(index.getVariant('fa-usa-wire-bundle'));
  const usaLeads = required(usaBundleVariant.leadBreakdown);
  assert.deepEqual(
    usaLeads.map((lead) => ({
      count: lead.count,
      terminal: lead.terminal,
      role: lead.role,
    })),
    [
      { count: 16, terminal: '.187-quick-disconnect', role: 'signal' },
      { count: 1, terminal: '.187-quick-disconnect', role: 'ground' },
      { count: 3, terminal: '.110-quick-disconnect', role: 'aux' },
      { count: 1, terminal: '.110-quick-disconnect', role: 'ground' },
      { count: 1, terminal: '4-pin-jst-ph', role: 'aux' },
      { count: 4, terminal: '.110-quick-disconnect', role: 'aux' },
    ],
  );
  assert.ok(usaBundleVariant.mountingNote?.includes('2–3 mm'));
  assert.ok(usaBundleVariant.unresolved.some((u) => u.toLowerCase().includes('length')));

  const usaOffer = required(index.getOffer('fa-usa-wire-bundle-offer'));
  assert.equal(usaOffer.sku, 'FA-USA-WIRE-BUNDLE');
  assert.equal(usaOffer.matchStatus, 'kit-bundle');
  assert.equal(usaOffer.availability, 'sold-out');
  assert.equal(usaOffer.referencePrice?.packPrice, 18.95);
  assert.equal(usaOffer.inclusions.filter((inc) => inc.status === 'default-included').length, 5);
  assert.deepEqual(
    index.findBySku('FA-USA-WIRE-BUNDLE').map((o) => o.id),
    ['fa-usa-wire-bundle-offer'],
  );

  // FA-UFB20PIN-HARNESS preserves 5 lead groups and lists 4-pin L3/R3/TP as sold-separately.
  const ufbVariant = required(index.getVariant('fa-ufb20pin-harness'));
  const ufbLeads = required(ufbVariant.leadBreakdown);
  assert.deepEqual(
    ufbLeads.map((lead) => ({
      count: lead.count,
      terminal: lead.terminal,
      role: lead.role,
    })),
    [
      { count: 1, terminal: '20-pin-header', role: 'adapter' },
      { count: 1, terminal: '5-pin-jst-ph', role: 'lever' },
      { count: 8, terminal: '.110-quick-disconnect', role: 'signal' },
      { count: 3, terminal: '.110-quick-disconnect', role: 'aux' },
      { count: 2, terminal: '.110-quick-disconnect', role: 'ground' },
    ],
  );
  const ufbOffer = required(index.getOffer('fa-ufb20pin-harness-offer'));
  assert.equal(ufbOffer.sku, 'FA-UFB20PIN-HARNESS');
  assert.equal(ufbOffer.matchStatus, 'exact-match');
  assert.equal(ufbOffer.availability, 'in-stock');
  assert.equal(ufbOffer.referencePrice?.packPrice, 12.95);
  assert.ok(
    ufbOffer.inclusions.some(
      (inc) => inc.status === 'sold-separately' && inc.label.includes('4-pin L3/R3/Touchpad'),
    ),
  );
  assert.deepEqual(
    index.findBySku('fa-ufb20pin-harness').map((o) => o.id),
    ['fa-ufb20pin-harness-offer'],
  );

  // .187" to 5-pin adapter is explicitly lever-only and never invents an unobserved price.
  const adapterVariant = required(index.getVariant('fa-187-to-5pin-lever-adapter'));
  assert.ok(adapterVariant.mountingNote?.includes('LEVER adapter ONLY'));
  assert.ok(adapterVariant.mountingNote?.includes('Not a pushbutton adapter'));
  const adapterOffer = required(index.getOffer('fa-187-to-5pin-lever-adapter-offer'));
  assert.equal(adapterOffer.matchStatus, 'exact-match');
  assert.equal(adapterOffer.referencePrice, undefined);
  assert.ok(adapterOffer.notes?.includes('LEVER adapter ONLY'));
  assert.ok(adapterOffer.notes?.includes('Not a pushbutton adapter'));

  // Neutrik USB feed-through, RAC Sanwa DIY Kit, and FightBox M8 preserve match strictness.
  assert.equal(required(index.getOffer('fa-neutrik-nausb-w-ab')).matchStatus, 'option-dependent');
  assert.equal(required(index.getOffer('rac-sanwa-diy-kit-offer')).matchStatus, 'kit-bundle');
  assert.equal(required(index.getOffer('rac-fightbox-m8-offer')).matchStatus, 'kit-bundle');
});

void test('FightBox R8 MK is explicitly unavailable and unverified with zero invented options or prices', () => {
  const index = createSupplierCatalogIndex(buildCombinedDataset());

  const r8Variant = required(index.getVariant('rac-fightbox-r8-mk-unverified'));
  assert.equal(r8Variant.switchIncluded, 'unknown');
  assert.deepEqual(r8Variant.terminals, ['unknown']);
  assert.ok(r8Variant.unresolved.length >= 1);

  const r8Offer = required(index.getOffer('rac-fightbox-r8-mk-offer'));
  assert.equal(r8Offer.variantId, 'rac-fightbox-r8-mk-unverified');
  assert.equal(r8Offer.matchStatus, 'unavailable');
  assert.equal(r8Offer.availability, 'unverified');
  assert.equal(r8Offer.referencePrice, undefined);
  assert.equal(r8Offer.selectedOptions, undefined);
  assert.deepEqual(r8Offer.inclusions, []);
  assert.equal(offerMatchesVariant(r8Offer, 'rac-fightbox-r8-mk-unverified'), false);
  assert.deepEqual(index.offersForVariant('rac-fightbox-r8-mk-unverified'), []);
  assert.deepEqual(
    index
      .offersForVariant('rac-fightbox-r8-mk-unverified', { includeNonExact: true })
      .map((o) => o.id),
    ['rac-fightbox-r8-mk-offer'],
  );
  assert.ok(r8Offer.notes?.toLowerCase().includes('manual'));
});

void test('all curated URLs are clean HTTPS without tracking parameters and duplicate or hostile entries fail closed', () => {
  // Unique IDs across every exported collection.
  assert.equal(new Set(bundleEvidence.map((e) => e.id)).size, bundleEvidence.length);
  assert.equal(new Set(bundleParts.map((p) => p.id)).size, bundleParts.length);
  assert.equal(new Set(bundleVariants.map((v) => v.id)).size, bundleVariants.length);
  assert.equal(new Set(curatedOffers.map((o) => o.id)).size, curatedOffers.length);

  for (const record of bundleEvidence) {
    assert.equal(validateSafePublicUrl(record.url), record.url);
    assert.ok(record.url.startsWith('https://'));
    validateIsoDate(record.reviewedOn, `${record.id}.reviewedOn`);
  }

  for (const offer of curatedOffers) {
    assert.equal(validateSafePublicUrl(offer.url), offer.url);
    assert.ok(offer.url.startsWith('https://'));
    validateIsoDate(offer.reviewedOn, `${offer.id}.reviewedOn`);
    if (offer.referencePrice !== undefined) {
      assert.equal(offer.referencePrice.basis, 'catalog-public');
      validateIsoDate(offer.referencePrice.observedOn, `${offer.id}.referencePrice.observedOn`);
    }
  }

  // Duplicate offer ID fails closed.
  assert.throws(
    () => buildCombinedDataset({ extraOffers: [required(curatedOffers[0])] }),
    /Duplicate offer ID/,
  );

  // Tracking parameters and insecure schemes fail closed.
  for (const badUrl of [
    'https://focusattack.com/20-pin-joystick-button-harness/?utm_source=test',
    'https://retroarcadecrafts.com/collections/baolian-buttons?ref=partner',
    'https://store.brookgaming.com/products/fighting-board-cable?aff=123',
    'http://focusattack.com/20-pin-joystick-button-harness/',
  ]) {
    assert.throws(
      () =>
        buildCombinedDataset({
          extraOffers: [
            {
              ...required(curatedOffers[0]),
              id: 'bad-tracking-offer',
              url: badUrl,
            },
          ],
        }),
      /Invalid URL/,
    );
  }
});

void test('user-custom offers, retired/discontinued listings, and offline browsing work with zero network requests', () => {
  const customOffer: SupplierOffer = {
    id: 'user-local-gen5-quote',
    sellerId: 'local-arcade-shop',
    sellerName: 'Local Arcade Workshop',
    title: 'Local counter quote — Brook Gen-5 bare PCB',
    variantId: 'brook-gen5-full',
    packUnit: 'board',
    packQty: 1,
    url: '',
    reviewedOn: '2027-01-01',
    sourceKind: 'user-custom',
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
    ],
    referencePrice: {
      currency: 'USD',
      packPrice: 72,
      observedOn: '2027-01-01',
      basis: 'private-quote',
      note: 'Local trade-in price; private to this build.',
    },
  };

  const discontinuedOffer: SupplierOffer = {
    id: 'fa-brook-gen5-retired-listing',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'Brook Gen-5 Fighting Board (Retired SKU)',
    sku: 'BRK-GEN5-RETIRED',
    variantId: 'brook-gen5-full',
    packUnit: 'board',
    packQty: 1,
    url: 'https://focusattack.com/brook-gen-5-native-ps4-ps5-switch-switch-2-pc-fighting-board/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'discontinued',
    availability: 'discontinued',
    inclusions: [],
    notes: 'Retired listing preserved so saved references remain inspectable.',
  };

  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = () => {
    fetchCalls += 1;
    throw new Error('Offline catalog operations must never issue network requests.');
  };

  try {
    const dataset = buildCombinedDataset({ extraOffers: [customOffer, discontinuedOffer] });
    const index = createSupplierCatalogIndex(dataset);

    // User-custom exact offer resolves alongside public exact offers without leaking into public URLs.
    assert.deepEqual(
      index.offersForVariant('brook-gen5-full').map((o) => o.id),
      ['fa-brook-gen5-full', 'rac-brook-gen5-full', 'user-local-gen5-quote'],
    );
    assert.equal(offerMatchesVariant(customOffer, 'brook-gen5-full'), true);

    // Retired/discontinued offer is excluded from default exact matches and visible on explicit request.
    assert.equal(offerMatchesVariant(discontinuedOffer, 'brook-gen5-full'), false);
    assert.ok(
      index
        .offersForVariant('brook-gen5-full', { includeNonExact: true })
        .some((o) => o.id === 'fa-brook-gen5-retired-listing'),
    );

    // Offline browsing operations complete cleanly with zero fetch calls.
    assert.ok(index.searchVariants('FA-USA-WIRE-BUNDLE').length === 1);
    assert.ok(index.searchVariants('Neutrik', { category: 'usb' }).length === 1);
    assert.ok(index.offersBySeller('focus-attack').length >= 9);
    assert.ok(index.findBySku('FA-UFB20PIN-HARNESS').length === 1);
    assert.ok(index.compareVariants('fa-usa-wire-bundle') !== undefined);

    const publicUrls = index.allPublicUrls();
    assert.ok(publicUrls.length >= 14);
    assert.ok(publicUrls.every((url) => url.startsWith('https://')));
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Public seller offers cannot smuggle private-quote pricing.
  assert.throws(
    () =>
      buildCombinedDataset({
        extraOffers: [
          {
            ...customOffer,
            id: 'illegal-public-private-quote',
            sourceKind: 'seller-listing',
            url: 'https://focusattack.com/brook-gen-5-native-ps4-ps5-switch-switch-2-pc-fighting-board/',
          },
        ],
      }),
    /private-quote/,
  );
});

void test('supplierCatalogReviewGuide documents repeatable offline policy and built ESM module matches source', async () => {
  assert.equal(supplierCatalogReviewGuide.version, 1);
  validateIsoDate(
    supplierCatalogReviewGuide.lastReviewedOn,
    'supplierCatalogReviewGuide.lastReviewedOn',
  );
  assert.deepEqual(supplierCatalogReviewGuide.policy, {
    offlineOnly: true,
    automaticPriceRefresh: false,
    automaticCartCreation: false,
    trackingParametersAllowed: false,
    thirdPartyAssetsCopied: false,
  });
  assert.deepEqual(supplierCatalogReviewGuide.sellerHosts, [
    'focusattack.com',
    'retroarcadecrafts.com',
    'store.brookgaming.com',
  ]);
  assert.ok(supplierCatalogReviewGuide.steps.length >= 5);
  assert.equal(
    new Set(supplierCatalogReviewGuide.steps.map((s) => s.id)).size,
    supplierCatalogReviewGuide.steps.length,
  );
  for (const step of supplierCatalogReviewGuide.steps) {
    assert.ok(step.title.length > 0);
    assert.ok(step.summary.length > 0);
    assert.ok(step.checks.length >= 2);
  }

  // Compiled ESM artifact emitted by npm run build:editor / npm run typecheck stays in sync.
  const built: unknown = await import('../../.build/editor/hardware/supplier-offers.mjs');
  assert.ok(
    typeof built === 'object' &&
      built !== null &&
      'bundleEvidence' in built &&
      'bundleParts' in built &&
      'bundleVariants' in built &&
      'curatedOffers' in built &&
      'supplierCatalogReviewGuide' in built,
  );
});

void test('integrated production supplierCatalog resolves #780, #781 and #782 records together cleanly', () => {
  // Multi-seller exact match for Brook Gen-5 full-size board
  assert.deepEqual(
    supplierCatalog.offersForVariant('brook-gen5-full').map((o) => o.id),
    ['fa-brook-gen5-full', 'rac-brook-gen5-full'],
  );

  // Brook Gen-5W battery conflict is preserved on comparison
  const gen5w = required(supplierCatalog.compareVariants('brook-gen5w-full'));
  assert.ok(gen5w.conflicts.some((c) => /battery/i.test(c)));

  // IL PSL-L bare vs D44X .187" resolve separately from one Focus Attack URL
  assert.deepEqual(
    supplierCatalog.offersForVariant('il-psl-l-bare').map((o) => o.id),
    ['fa-il-psl-l-blue-bare'],
  );
  assert.deepEqual(
    supplierCatalog.offersForVariant('il-psl-l-d44x-187').map((o) => o.id),
    ['fa-il-psl-l-blue-d44x-187'],
  );

  // Suzo-Happ concave bare clearance listing stays non-exact on suzohapp-ultimate-concave-h-187
  assert.deepEqual(supplierCatalog.offersForVariant('suzohapp-ultimate-concave-h-187'), []);
  assert.deepEqual(
    supplierCatalog
      .offersForVariant('suzohapp-ultimate-concave-h-187', { includeNonExact: true })
      .map((o) => o.id),
    ['fa-suzohapp-concave-p1-white'],
  );

  // Harness, lever adapter, kit, and unavailable FightBox R8 MK lookup
  assert.equal(supplierCatalog.findBySku('FA-USA-WIRE-BUNDLE')[0]?.id, 'fa-usa-wire-bundle-offer');
  assert.equal(
    supplierCatalog.findBySku('FA-UFB20PIN-HARNESS')[0]?.id,
    'fa-ufb20pin-harness-offer',
  );
  assert.equal(supplierCatalog.getOffer('rac-fightbox-r8-mk-offer')?.matchStatus, 'unavailable');

  // Consolidated Sanwa OBSF-30 exact variant resolves both Focus Attack and Sanwa Official Shop
  assert.deepEqual(
    supplierCatalog.offersForVariant('sanwa-obsf-30-110').map((o) => o.id),
    ['fa-sanwa-obsf-30-black', 'sanwa-shop-obsf-30'],
  );
  // RAC Sanwa DIY kit indexes JLF-TP-8YT and OBSF-24 inclusions as non-exact kit offers
  assert.deepEqual(
    supplierCatalog
      .offersForVariant('sanwa-jlf-tp-8yt-5pin', { includeNonExact: true })
      .map((o) => o.id),
    ['rac-sanwa-diy-kit-offer'],
  );
  assert.deepEqual(
    supplierCatalog
      .offersForVariant('sanwa-obsf-24-110', { includeNonExact: true })
      .map((o) => o.id),
    ['rac-sanwa-diy-kit-offer'],
  );
});
