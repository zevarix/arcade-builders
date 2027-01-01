import test from 'node:test';
import assert from 'node:assert/strict';
import {
  controlCoverageMatrix,
  controlEvidence,
  controlParts,
  controlVariants,
} from '../../hardware/american-parts.mts';
import {
  baseEvidence,
  baseOffers,
  baseParts,
  baseVariants,
} from '../../hardware/supplier-catalog.mts';
import {
  canShareVariantIdentity,
  createSupplierCatalogIndex,
  validateSafePublicUrl,
  validateSupplierDataset,
  type SupplierCatalogDataset,
  type SupplierCatalogIndex,
} from '../../hardware/supplier-schema.mts';
import { hardwareCatalog } from '../../hardware/catalog.mts';
import { approvedSource } from '../../scripts/site-health.mts';
import { required } from '../tooling-helpers.mts';

const knownCatalogProfileIds = new Set(hardwareCatalog.profiles.map((profile) => profile.id));

function buildCombinedDataset(): SupplierCatalogDataset {
  return validateSupplierDataset(
    {
      version: 1,
      evidence: [...baseEvidence, ...controlEvidence],
      parts: [...baseParts, ...controlParts],
      variants: [...baseVariants, ...controlVariants],
      offers: [...baseOffers],
    },
    knownCatalogProfileIds,
  );
}

function buildCombinedIndex(): SupplierCatalogIndex {
  return createSupplierCatalogIndex(buildCombinedDataset());
}

const EXPECTED_CANONICAL_VARIANT_IDS = [
  // Suzo-Happ
  'suzohapp-ultimate-concave-h-187',
  'suzohapp-ultimate-concave-v-187',
  'suzohapp-competition-convex-58-9610-l',
  'suzohapp-competition-convex-58-9616-l',
  'suzohapp-super-50-6084-00',
  'suzohapp-competition-50-6070-160',
  'suzohapp-competition-50-6070-101',
  // Industrias Lorenzo
  'il-psl-l-bare',
  'il-psl-l-d44x-187',
  'il-psl-lcv-d44x-187',
  'il-eurojoystick-2-d44x-187',
  // Cherry / ZF microswitches
  'cherry-d44x-187',
  'cherry-d44x-250',
  'cherry-d44y-187-lever',
  // Reused Japanese / Korean / Baolian exact variants
  'sanwa-obsf-30-110',
  'sanwa-obsf-24-110',
  'sanwa-jlf-tp-8yt-5pin',
  'seimitsu-ps-14-g-110',
  'seimitsu-ls-32-01-5pin',
  'qanba-gravity-ks-30-110',
  'qanba-gravity-kt-30-110',
  'crown-sdb-203-30-110',
  'crown-309mj-187',
  'ist-alpha-49s-187',
  'baolian-locking-iii-30-110',
  // Unbranded "style" distinction
  'generic-happ-style-unbranded',
] as const;

void test('combined base and #780 control dataset validates with zero errors and zero ID collisions', () => {
  const baseEvidenceIds = new Set(baseEvidence.map((item) => item.id));
  const basePartIds = new Set(baseParts.map((item) => item.id));
  const baseVariantIds = new Set(baseVariants.map((item) => item.id));

  for (const ev of controlEvidence) {
    assert.equal(baseEvidenceIds.has(ev.id), false, `Colliding evidence ID: ${ev.id}`);
  }
  for (const part of controlParts) {
    assert.equal(basePartIds.has(part.id), false, `Colliding part ID: ${part.id}`);
  }
  for (const variant of controlVariants) {
    assert.equal(baseVariantIds.has(variant.id), false, `Colliding variant ID: ${variant.id}`);
  }

  const dataset = buildCombinedDataset();
  assert.equal(dataset.version, 1);
  assert.equal(dataset.evidence.length, baseEvidence.length + controlEvidence.length);
  assert.equal(dataset.parts.length, baseParts.length + controlParts.length);
  assert.equal(dataset.variants.length, baseVariants.length + controlVariants.length);

  const index = createSupplierCatalogIndex(dataset);
  assert.deepEqual(
    controlVariants.map((v) => v.id),
    [...EXPECTED_CANONICAL_VARIANT_IDS],
  );
  for (const id of EXPECTED_CANONICAL_VARIANT_IDS) {
    assert.ok(index.getVariant(id), `Expected canonical variant "${id}" to resolve`);
  }
});

void test('controlCoverageMatrix audits every named family in #780 and reconciles 1:1 with catalog data', () => {
  const expectedFamilies = [
    'Suzo-Happ',
    'Industrias Lorenzo',
    'Cherry / ZF',
    'Qanba',
    'Crown / Samducksa',
    'IST Solution',
    'Sanwa Denshi',
    'Seimitsu',
    'Baolian',
    'Unbranded "Happ-style" / "American-style"',
  ];

  assert.deepEqual(
    controlCoverageMatrix.map((row) => row.family),
    expectedFamilies,
  );

  const basePartIds = new Set(baseParts.map((p) => p.id));
  const matrixPartIds: string[] = [];
  const matrixVariantIds: string[] = [];

  for (const row of controlCoverageMatrix) {
    assert.ok(row.switchDistinctionNote.length > 0, `Missing switch note for ${row.family}`);
    assert.ok(row.unresolvedDiscrepancies.length > 0, `Missing discrepancies for ${row.family}`);
    assert.ok(row.rationale.length > 0, `Missing rationale for ${row.family}`);
    assert.ok(row.coordinatedIssues.includes('#16'), `Missing #16 ref on ${row.family}`);
    assert.ok(row.coordinatedIssues.includes('#250'), `Missing #250 ref on ${row.family}`);
    assert.ok(row.machiningHoldIssues.includes('#90'), `Missing #90 hold on ${row.family}`);
    assert.ok(row.machiningHoldIssues.includes('#730'), `Missing #730 hold on ${row.family}`);

    for (const profileId of row.reusedCatalogProfileIds) {
      assert.ok(
        knownCatalogProfileIds.has(profileId),
        `Unknown reused catalogProfileId "${profileId}" in ${row.family}`,
      );
    }
    for (const partId of row.reusedSupplierPartIds) {
      assert.ok(basePartIds.has(partId), `Unknown reused basePart ID "${partId}" in ${row.family}`);
    }
    matrixPartIds.push(...row.addedPartIds);
    matrixVariantIds.push(...row.addedVariantIds);
  }

  assert.deepEqual([...matrixPartIds].sort(), controlParts.map((p) => p.id).sort());
  assert.deepEqual([...matrixVariantIds].sort(), controlVariants.map((v) => v.id).sort());
});

void test('branded Suzo-Happ and IL controls stay strictly distinct from unbranded "style" listings', () => {
  const index = buildCombinedIndex();

  for (const variantId of [
    'suzohapp-ultimate-concave-h-187',
    'suzohapp-ultimate-concave-v-187',
    'suzohapp-competition-convex-58-9610-l',
    'suzohapp-competition-convex-58-9616-l',
    'suzohapp-super-50-6084-00',
    'suzohapp-competition-50-6070-160',
    'suzohapp-competition-50-6070-101',
    'il-psl-l-bare',
    'il-psl-l-d44x-187',
    'il-psl-lcv-d44x-187',
    'il-eurojoystick-2-d44x-187',
  ]) {
    const variant = required(index.getVariant(variantId));
    const part = required(index.getPart(variant.partId));
    assert.equal(part.branded, true, `Expected ${variantId} to be branded`);
  }

  const generic = required(index.getVariant('generic-happ-style-unbranded'));
  const genericPart = required(index.getPart(generic.partId));
  assert.equal(genericPart.branded, false);
  assert.equal(generic.mountingHoleMm, null);
  assert.equal(generic.switchIncluded, 'unknown');
  assert.deepEqual(generic.terminals, ['unknown']);
  assert.equal(generic.evidenceIds.length, 0);

  const ilFitted = required(index.getVariant('il-psl-l-d44x-187'));
  const happConcave = required(index.getVariant('suzohapp-ultimate-concave-h-187'));
  assert.equal(canShareVariantIdentity(ilFitted, generic), false);
  assert.equal(canShareVariantIdentity(happConcave, generic), false);

  const genericComparison = required(index.compareVariants('generic-happ-style-unbranded'));
  assert.equal(genericComparison.missingEvidence, true);
  assert.ok(
    genericComparison.unknowns.some((u) => u.includes('cannot inherit Suzo-Happ')),
    'Generic style listing must explicitly refuse inheriting Suzo-Happ/IL specs',
  );

  const brandedButtons = index.searchVariants('', { category: 'button', brandedOnly: true });
  assert.equal(
    brandedButtons.some((v) => v.id === 'generic-happ-style-unbranded'),
    false,
  );
  assert.equal(
    index
      .searchVariants('happ-style', { category: 'button' })
      .map((v) => v.id)
      .includes('generic-happ-style-unbranded'),
    true,
  );
});

void test('switch-included, bare-body, terminal-width, and manufacturer distinctions remain explicit', () => {
  const index = buildCombinedIndex();

  // IL PSL-L bare vs IL PSL-L with Cherry D44X .187"
  const ilBare = required(index.getVariant('il-psl-l-bare'));
  const ilFitted = required(index.getVariant('il-psl-l-d44x-187'));
  assert.equal(ilBare.partId, 'il-psl-l');
  assert.equal(ilFitted.partId, 'il-psl-l');
  assert.equal(ilBare.catalogProfileId, 'il-a0211');
  assert.equal(ilFitted.catalogProfileId, 'il-a0211');
  assert.equal(ilBare.switchIncluded, 'excluded');
  assert.equal(ilBare.switchVariantId, undefined);
  assert.deepEqual(ilBare.terminals, []);
  assert.equal(ilFitted.switchIncluded, 'included');
  assert.equal(ilFitted.switchVariantId, 'cherry-d44x-187');
  assert.deepEqual(ilFitted.terminals, ['.187-quick-disconnect']);
  assert.equal(canShareVariantIdentity(ilBare, ilFitted), false);

  const ilComparison = required(index.compareVariants('il-psl-l-d44x-187'));
  const bareSibling = required(
    ilComparison.siblings.find((sibling) => sibling.variant.id === 'il-psl-l-bare'),
  );
  const ilDiffFields = bareSibling.differences.map((d) => d.field);
  assert.ok(ilDiffFields.includes('switchIncluded'));
  assert.ok(ilDiffFields.includes('switchVariantId'));
  assert.ok(ilDiffFields.includes('terminals'));

  // Suzo-Happ Competition 50-6070-160 (included) vs 50-6070-101 (excluded)
  const happWithSwitches = required(index.getVariant('suzohapp-competition-50-6070-160'));
  const happNoSwitches = required(index.getVariant('suzohapp-competition-50-6070-101'));
  assert.equal(happWithSwitches.switchIncluded, 'included');
  assert.deepEqual(happWithSwitches.terminals, ['.187-quick-disconnect']);
  assert.equal(happNoSwitches.switchIncluded, 'excluded');
  assert.deepEqual(happNoSwitches.terminals, []);
  assert.equal(canShareVariantIdentity(happWithSwitches, happNoSwitches), false);

  const noSwitchComparison = required(index.compareVariants('suzohapp-competition-50-6070-101'));
  assert.ok(
    noSwitchComparison.conflicts.some(
      (c) => c.includes('50-6070-101') && c.includes('WITHOUT microswitches'),
    ),
  );
  const withSwitchSibling = required(
    noSwitchComparison.siblings.find((s) => s.variant.id === 'suzohapp-competition-50-6070-160'),
  );
  assert.ok(withSwitchSibling.differences.some((d) => d.field === 'switchIncluded'));
  assert.ok(withSwitchSibling.differences.some((d) => d.field === 'terminals'));

  // Cherry D44X .187" vs .250" vs D44Y lever switch
  const d44x187 = required(index.getVariant('cherry-d44x-187'));
  const d44x250 = required(index.getVariant('cherry-d44x-250'));
  const d44yLever = required(index.getVariant('cherry-d44y-187-lever'));
  assert.deepEqual(d44x187.terminals, ['.187-quick-disconnect']);
  assert.deepEqual(d44x250.terminals, ['.250-quick-disconnect']);
  assert.deepEqual(d44yLever.terminals, ['.187-quick-disconnect']);
  assert.equal(d44yLever.mpn, 'D449-R1LD');
  assert.equal(canShareVariantIdentity(d44x187, d44x250), false);
  assert.equal(canShareVariantIdentity(d44x187, d44yLever), false);
  const d44x250Comparison = required(index.compareVariants('cherry-d44x-250'));
  assert.ok(
    d44x250Comparison.conflicts.some((c) => c.includes('D449-R1AA-G2') && c.includes('V1/V3')),
  );

  // IL Eurojoystick/2 vs Suzo-Happ Competition 50-6070-160 (never merged by appearance)
  const ilEuro = required(index.getVariant('il-eurojoystick-2-d44x-187'));
  assert.equal(canShareVariantIdentity(ilEuro, happWithSwitches), false);
  assert.equal(ilEuro.catalogProfileId, 'il-a03442');
  assert.equal(happWithSwitches.catalogProfileId, undefined);
  const euroComparison = required(index.compareVariants('il-eurojoystick-2-d44x-187'));
  assert.ok(
    euroComparison.conflicts.some(
      (c) => c.includes('50-6070-160') && c.includes('Never merge by appearance'),
    ),
  );
  const happAlternative = required(
    euroComparison.alternatives.find((a) => a.variant.id === 'suzohapp-competition-50-6070-160'),
  );
  const euroDiffFields = happAlternative.differences.map((d) => d.field);
  assert.ok(euroDiffFields.includes('manufacturer'));
  assert.ok(euroDiffFields.includes('dimensionsMm'));
  assert.ok(euroDiffFields.includes('mountingHoleMm'));
  assert.ok(euroDiffFields.includes('catalogProfileId'));
});

void test('all control variants retain #90/#730 machining holds, explicit unknowns, and #16/#250 discrepancies', () => {
  const index = buildCombinedIndex();

  for (const variant of controlVariants) {
    assert.ok(
      variant.machiningHold?.includes('#90') && variant.machiningHold.includes('#730'),
      `Variant "${variant.id}" must carry explicit machiningHold referencing #90 and #730`,
    );
    assert.ok(
      variant.unresolved.length > 0,
      `Variant "${variant.id}" must preserve explicit unresolved limits`,
    );
  }

  // Unqualified / unstated holes remain null rather than invented numbers
  for (const unknownHoleId of [
    'suzohapp-super-50-6084-00',
    'suzohapp-competition-50-6070-160',
    'suzohapp-competition-50-6070-101',
    'sanwa-jlf-tp-8yt-5pin',
    'seimitsu-ls-32-01-5pin',
    'qanba-gravity-ks-30-110',
    'qanba-gravity-kt-30-110',
    'crown-309mj-187',
    'baolian-locking-iii-30-110',
    'generic-happ-style-unbranded',
  ]) {
    const variant = required(index.getVariant(unknownHoleId));
    assert.equal(
      variant.mountingHoleMm,
      null,
      `Expected mountingHoleMm === null on ${unknownHoleId}`,
    );
  }

  // Preserved #16/#250 discrepancies
  const crownSdb = required(index.compareVariants('crown-sdb-203-30-110'));
  assert.equal(crownSdb.variant.panelThicknessMm, null);
  assert.ok(crownSdb.conflicts.some((c) => c.includes('10 mm') && c.includes('16 mm')));

  const crown309 = required(index.compareVariants('crown-309mj-187'));
  assert.equal(crown309.variant.mountingHoleMm, null);
  assert.ok(crown309.unknowns.some((u) => u.includes('4.90 mm')));

  const qanbaKt = required(index.compareVariants('qanba-gravity-kt-30-110'));
  assert.equal(qanbaKt.variant.mountingHoleMm, null);
  assert.equal(qanbaKt.variant.panelThicknessMm, null);
  assert.ok(qanbaKt.conflicts.some((c) => c.includes('third-party instruction sheet')));

  const baolian = required(index.compareVariants('baolian-locking-iii-30-110'));
  assert.equal(baolian.variant.mountingHoleMm, null);
  assert.equal(baolian.variant.panelThicknessMm, null);
  assert.ok(baolian.conflicts.some((c) => c.includes('10123035') && c.includes('10123036')));

  for (const happConvexId of [
    'suzohapp-competition-convex-58-9610-l',
    'suzohapp-competition-convex-58-9616-l',
  ]) {
    const comp = required(index.compareVariants(happConvexId));
    assert.equal(comp.variant.mountingHoleMm, 28.575);
    assert.ok(comp.unknowns.some((u) => u.includes('longer design')));
    assert.ok(comp.conflicts.some((c) => c.includes('longer design')));
  }

  const ist49s = required(index.compareVariants('ist-alpha-49s-187'));
  assert.equal(ist49s.variant.mountingHoleMm, 35);
  assert.ok(ist49s.conflicts.some((c) => c.includes('5-pin')));
});

void test('American, Japanese, and Korean lookup and comparison flows work through SupplierCatalogIndex', () => {
  const index = buildCombinedIndex();

  // American setup: IL Eurojoystick/2 + IL PSL-L + Suzo-Happ Ultimate Concave (.187")
  const american187Buttons = index.searchVariants('', {
    category: 'button',
    terminal: '.187-quick-disconnect',
    brandedOnly: true,
  });
  const americanButtonIds = new Set(american187Buttons.map((v) => v.id));
  for (const expectedId of [
    'suzohapp-ultimate-concave-h-187',
    'suzohapp-ultimate-concave-v-187',
    'suzohapp-competition-convex-58-9610-l',
    'suzohapp-competition-convex-58-9616-l',
    'il-psl-l-d44x-187',
    'il-psl-lcv-d44x-187',
  ]) {
    assert.ok(americanButtonIds.has(expectedId), `Missing American .187" button ${expectedId}`);
  }
  assert.equal(americanButtonIds.has('il-psl-l-bare'), false);

  const ilA0211 = index.findByCatalogProfile('il-a0211');
  assert.deepEqual(
    ilA0211.parts.map((p) => p.id),
    ['il-psl-l'],
  );
  assert.deepEqual(
    ilA0211.variants.map((v) => v.id),
    ['il-psl-l-a0211-body', 'il-psl-l-bare', 'il-psl-l-d44x-187'],
  );

  // Japanese setup: Sanwa JLF / Seimitsu LS-32-01 (5-pin) + OBSF-30 / OBSF-24 / PS-14-G (.110")
  const fivePinLevers = index
    .searchVariants('', { category: 'lever', terminal: '5-pin-jst-ph', brandedOnly: true })
    .map((v) => v.id);
  assert.deepEqual(fivePinLevers, ['sanwa-jlf-tp-8yt-5pin', 'seimitsu-ls-32-01-5pin']);

  const sanwa30Match = index.findByCatalogProfile('sanwa-obsf-30');
  assert.deepEqual(
    sanwa30Match.parts.map((p) => p.id),
    ['sanwa-obsf-30'],
  );
  assert.deepEqual(
    sanwa30Match.variants.map((v) => v.id),
    ['sanwa-obsf-30-110'],
  );
  assert.equal(index.getVariant('suzohapp-ultimate-concave-h-187')?.panelThicknessMm, null);
  assert.equal(index.getVariant('suzohapp-super-50-6084-00')?.switchVariantId, undefined);
  assert.deepEqual(
    index.searchVariants('D449-V3AA').map((v) => v.id),
    ['cherry-d44x-250'],
  );
  assert.deepEqual(
    index.searchVariants('D449-V1AA').map((v) => v.id),
    [],
  );
  assert.deepEqual(
    index.findByCatalogProfile('seimitsu-ps-14-g').variants.map((v) => v.id),
    ['seimitsu-ps-14-g-110'],
  );

  // Korean setup: Crown 309MJ + IST Alpha 49S (.187" levers) + Crown SDB-203 (.110" button)
  const lever187Ids = new Set(
    index
      .searchVariants('', {
        category: 'lever',
        terminal: '.187-quick-disconnect',
        brandedOnly: true,
      })
      .map((v) => v.id),
  );
  assert.ok(lever187Ids.has('crown-309mj-187'));
  assert.ok(lever187Ids.has('ist-alpha-49s-187'));
  assert.ok(lever187Ids.has('il-eurojoystick-2-d44x-187'));
  assert.ok(lever187Ids.has('suzohapp-super-50-6084-00'));
  assert.ok(lever187Ids.has('suzohapp-competition-50-6070-160'));
  assert.equal(lever187Ids.has('suzohapp-competition-50-6070-101'), false);

  const koreanComparison = required(index.compareVariants('crown-309mj-187'));
  const istAlt = required(
    koreanComparison.alternatives.find((a) => a.variant.id === 'ist-alpha-49s-187'),
  );
  assert.ok(istAlt.differences.some((d) => d.field === 'mountingHoleMm'));
  assert.ok(
    index
      .searchVariants('sdb-203', { category: 'button', terminal: '.110-quick-disconnect' })
      .some((v) => v.id === 'crown-sdb-203-30-110'),
  );
});

void test('all evidence URLs are clean public HTTPS and pass site-health approvedSource', async () => {
  const newHosts = new Set<string>();
  for (const record of controlEvidence) {
    assert.equal(validateSafePublicUrl(record.url), record.url);
    const parsed = new URL(record.url);
    if (!approvedSource(parsed)) {
      newHosts.add(parsed.hostname);
    }
  }
  assert.deepEqual([...newHosts].sort(), []);

  // Verify compiled browser ESM output exports the same slices cleanly.
  const builtModule: unknown = await import('../../.build/editor/hardware/american-parts.mjs');
  assert.ok(
    typeof builtModule === 'object' &&
      builtModule !== null &&
      'controlEvidence' in builtModule &&
      'controlParts' in builtModule &&
      'controlVariants' in builtModule &&
      'controlCoverageMatrix' in builtModule,
  );
});
