import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUSTOM_CATALOG_STORAGE_KEY,
  addCustomCatalogEntry,
  buildSubstitutionPreview,
  canonicalCatalogIdentity,
  extractBudgetCatalogTarget,
  hasCustomMeasuredHole,
  queryCatalogVariants,
  readCustomCatalogEntries,
  removeCustomCatalogEntry,
  safeExternalHref,
  validateCustomCatalogEntry,
} from '../../.build/editor/editor/catalog-browser.mjs';
import {
  supplierCatalog,
  supplierCatalogDataset,
} from '../../.build/editor/hardware/supplier-catalog.mjs';
import { deckOptions } from '../../.build/editor/hardware/deck-profiles.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import {
  previewMeasurementChange,
  reference,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import { snapshot } from '../../.build/editor/editor/enclosure-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { required } from '../tooling-helpers.mts';

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

void test('canonicalCatalogIdentity resolves identical canonical part/variant IDs across hardware, mount, and budget', () => {
  const sanwaHw = canonicalCatalogIdentity('sanwa-obsf-30');
  const sanwaBudget = canonicalCatalogIdentity('control:button:sanwa-obsf-30');
  const sanwaCustomBudget = canonicalCatalogIdentity('control:button:sanwa-obsf-30:size:1.3:1.15');
  assert.equal(sanwaHw.status, 'catalog-variant');
  assert.equal(sanwaHw.partId, 'sanwa-obsf-30');
  assert.equal(sanwaHw.variantId, 'sanwa-obsf-30-110');
  assert.equal(sanwaHw.canonicalId, 'sanwa-obsf-30 / sanwa-obsf-30-110');
  assert.equal(sanwaBudget.canonicalId, sanwaHw.canonicalId);
  assert.equal(sanwaCustomBudget.canonicalId, sanwaHw.canonicalId);
  assert.equal(sanwaCustomBudget.customDimensions, true);

  const ilHw = canonicalCatalogIdentity('il-a0211');
  const ilBudget = canonicalCatalogIdentity('control:button:il-a0211');
  assert.equal(ilHw.status, 'catalog-variant');
  assert.equal(ilHw.partId, 'il-psl-l');
  assert.equal(ilHw.variantId, 'il-psl-l-a0211-body');
  assert.equal(ilHw.canonicalId, 'il-psl-l / il-psl-l-a0211-body');
  assert.equal(ilBudget.canonicalId, ilHw.canonicalId);

  const brook = canonicalCatalogIdentity('brook-gen5-full');
  assert.equal(brook.status, 'catalog-variant');
  assert.equal(brook.partId, 'part-brook-gen5');
  assert.equal(brook.variantId, 'brook-gen5-full');
  assert.equal(brook.canonicalId, 'part-brook-gen5 / brook-gen5-full');

  const offerRef = canonicalCatalogIdentity('rac-fightbox-r8-mk-offer');
  assert.equal(offerRef.status, 'catalog-variant');
  assert.equal(offerRef.variantId, 'rac-fightbox-r8-mk-unverified');

  const hwOnly = canonicalCatalogIdentity('il-a0201');
  const hwOnlyBudget = canonicalCatalogIdentity('control:button:il-a0201');
  assert.equal(hwOnly.status, 'hardware-profile');
  assert.equal(hwOnly.canonicalId, 'il-a0201');
  assert.equal(hwOnlyBudget.canonicalId, hwOnly.canonicalId);

  const firstDeck = required(deckOptions('trackball')[0]);
  const deck = canonicalCatalogIdentity(`${firstDeck.profile.id}/${firstDeck.id}`);
  const deckBudget = canonicalCatalogIdentity(
    `control:trackball:${firstDeck.profile.id}:${firstDeck.id}`,
  );
  assert.equal(deck.status, 'deck-profile');
  assert.equal(deckBudget.canonicalId, deck.canonicalId);

  const generic = canonicalCatalogIdentity('control:button');
  assert.equal(generic.status, 'generic');
  assert.equal(generic.canonicalId, '');

  const boardBudget = extractBudgetCatalogTarget('wiring:board:enc-1');
  assert.equal(boardBudget.category, 'encoder');
  assert.equal(canonicalCatalogIdentity('wiring:board:enc-1').status, 'generic');

  const unknownHw = canonicalCatalogIdentity('unrecognized-rev-99');
  const unknownBudget = canonicalCatalogIdentity('control:button:unrecognized-rev-99');
  assert.equal(unknownHw.status, 'unknown');
  assert.equal(unknownHw.unknownRevision, true);
  assert.equal(unknownHw.canonicalId, 'unrecognized-rev-99');
  assert.match(unknownHw.displayLabel, /Unknown hardware revision/);
  assert.equal(unknownBudget.status, 'unknown');
  assert.equal(unknownBudget.canonicalId, 'unrecognized-rev-99');
});

void test('queryCatalogVariants filters by model, supplier SKU, category, connector, seller, and mounting hole', () => {
  const obsf = queryCatalogVariants({ query: 'OBSF-30' });
  assert.ok(obsf.variants.some((v) => v.id === 'sanwa-obsf-30-110'));

  const psl = queryCatalogVariants({ query: 'PSL-L' });
  assert.ok(psl.variants.some((v) => v.id === 'il-psl-l-a0211-body'));
  assert.ok(psl.variants.some((v) => v.id === 'il-psl-l-d44x-187'));

  const gen5 = queryCatalogVariants({ query: 'Gen-5' });
  assert.ok(gen5.variants.some((v) => v.id === 'brook-gen5-full'));
  assert.ok(gen5.variants.some((v) => v.id === 'brook-gen5w-full'));

  const usaSku = queryCatalogVariants({ query: 'FA-USA-WIRE-BUNDLE' });
  assert.equal(usaSku.variants[0]?.id, 'fa-usa-wire-bundle');

  const ufbSku = queryCatalogVariants({ query: 'FA-UFB20PIN-HARNESS' });
  assert.equal(ufbSku.variants[0]?.id, 'fa-ufb20pin-harness');

  const qd187 = queryCatalogVariants({ query: '.187"' });
  assert.ok(qd187.variants.some((v) => v.id === 'il-psl-l-d44x-187'));
  assert.ok(qd187.variants.some((v) => v.id === 'cherry-d44x-187'));

  const qd110 = queryCatalogVariants({ query: '.110"' });
  assert.ok(qd110.variants.some((v) => v.id === 'sanwa-obsf-30-110'));

  const jst5 = queryCatalogVariants({ query: '5-pin-jst-ph' });
  assert.ok(jst5.variants.some((v) => v.id === 'sanwa-jlf-tp-8yt-5pin'));
  assert.ok(jst5.variants.some((v) => v.id === 'fa-187-to-5pin-lever-adapter'));

  const hole285 = queryCatalogVariants({ mounting: '28.5' });
  assert.ok(hole285.variants.every((v) => v.mountingHoleMm === 28.5));
  assert.ok(hole285.variants.some((v) => v.id === 'il-psl-l-a0211-body'));
  assert.ok(!hole285.variants.some((v) => v.id === 'suzohapp-ultimate-concave-h-187'));

  const hole28575 = queryCatalogVariants({ mounting: '28.575' });
  assert.ok(hole28575.variants.some((v) => v.id === 'suzohapp-ultimate-concave-h-187'));
  assert.ok(!hole28575.variants.some((v) => v.id === 'il-psl-l-a0211-body'));

  const hole30 = queryCatalogVariants({ mounting: '30', category: 'button' });
  assert.ok(hole30.variants.every((v) => v.mountingHoleMm === 30));
  assert.ok(hole30.variants.some((v) => v.id === 'sanwa-obsf-30-110'));

  const focusAttack = queryCatalogVariants({ sellerId: 'focus-attack' });
  assert.ok(focusAttack.variants.length >= 5);
  assert.ok(focusAttack.variants.some((v) => v.id === 'brook-gen5-full'));

  const unavailable = queryCatalogVariants({ query: 'rac-fightbox-r8-mk-offer' });
  assert.equal(unavailable.variants[0]?.id, 'rac-fightbox-r8-mk-unverified');

  const empty = queryCatalogVariants({ query: 'definitely-no-such-hardware-xyz-999' });
  assert.equal(empty.variants.length, 0);
  assert.equal(empty.customEntries.length, 0);
});

void test('exact matches stay separate from non-exact/unavailable offers and preserved conflicts stay visible', () => {
  const gen5w = required(supplierCatalog.compareVariants('brook-gen5w-full'));
  assert.ok(gen5w.conflicts.some((item) => /battery/i.test(item)));

  const cherry250 = required(supplierCatalog.compareVariants('cherry-d44x-250'));
  assert.ok(cherry250.conflicts.some((item) => item.includes('R1') && item.includes('V1/V3')));

  const r8 = required(supplierCatalog.compareVariants('rac-fightbox-r8-mk-unverified'));
  assert.equal(r8.exactOffers.length, 0);
  assert.equal(r8.nonExactOffers.length, 1);
  assert.equal(r8.nonExactOffers[0]?.id, 'rac-fightbox-r8-mk-offer');
  assert.equal(r8.nonExactOffers[0]?.matchStatus, 'unavailable');

  const generic = required(supplierCatalog.compareVariants('generic-happ-style-unbranded'));
  assert.equal(generic.missingEvidence, true);
  assert.equal(generic.part.branded, false);
  assert.ok(generic.conflicts.length > 0);
});

void test('buildSubstitutionPreview preserves custom measured holes by default and leaves sibling controls untouched', () => {
  const base = defaultDesign();
  const b1 = required(base.parts.find((p) => p.id === 'b1'));
  const b2 = required(base.parts.find((p) => p.id === 'b2'));
  assert.equal(hasCustomMeasuredHole(b1), false);

  const stdPreview = buildSubstitutionPreview(base, 'b1', 'sanwa-obsf-30-110');
  assert.equal(stdPreview.ok, true);
  assert.equal(stdPreview.preserveMeasuredHole, false);
  assert.equal(stdPreview.proposedIdentity.canonicalId, 'sanwa-obsf-30 / sanwa-obsf-30-110');
  const stdApplied = required(stdPreview.nextDesign);
  assert.equal(
    required(stdApplied.parts.find((p) => p.id === 'b1')).hardwareProfileId,
    'sanwa-obsf-30',
  );
  assert.ok(
    Math.abs((required(stdApplied.parts.find((p) => p.id === 'b1')).hole ?? 0) - 30 / 25.4) < 1e-6,
  );
  assert.deepEqual(
    stdApplied.parts.find((p) => p.id === 'b2'),
    b2,
  );

  // Customized hole on b1: preview must preserve it by default and warn explicitly.
  const customDesign = {
    ...stdApplied,
    parts: stdApplied.parts.map((p) => (p.id === 'b1' ? { ...p, hole: 1.15 } : p)),
  };
  assert.equal(
    hasCustomMeasuredHole(required(customDesign.parts.find((p) => p.id === 'b1'))),
    true,
  );
  const customPreview = buildSubstitutionPreview(customDesign, 'b1', 'il-psl-l-a0211-body');
  assert.equal(customPreview.ok, true);
  assert.equal(customPreview.hadCustomHole, true);
  assert.equal(customPreview.preserveMeasuredHole, true);
  assert.equal(customPreview.nextHoleIn, 1.15);
  assert.match(
    customPreview.guardNotice,
    /Measured opening preserved; quotes and orders untouched/,
  );
  const customApplied = required(customPreview.nextDesign);
  assert.equal(required(customApplied.parts.find((p) => p.id === 'b1')).hole, 1.15);
  assert.equal(
    required(customApplied.parts.find((p) => p.id === 'b1')).hardwareProfileId,
    'il-a0211',
  );
  assert.deepEqual(
    customApplied.parts.find((p) => p.id === 'b2'),
    b2,
  );

  // Explicit opt-out updates opening to nominal 28.5 mm.
  const nominalPreview = buildSubstitutionPreview(customDesign, 'b1', 'il-psl-l-a0211-body', false);
  assert.equal(nominalPreview.ok, true);
  assert.equal(nominalPreview.preserveMeasuredHole, false);
  assert.ok(Math.abs((nominalPreview.nextHoleIn ?? 0) - 28.5 / 25.4) < 1e-6);

  // Distinct catalog variants sharing one hardwareProfileId (il-a0211) keep exact variant IDs & Budget rows.
  const barePreview = buildSubstitutionPreview(base, 'b1', 'il-psl-l-bare', false);
  assert.equal(barePreview.ok, true);
  const withBare = required(barePreview.nextDesign);
  assert.equal(required(withBare.parts.find((p) => p.id === 'b1')).hardwareProfileId, 'il-a0211');
  assert.equal(
    required(withBare.parts.find((p) => p.id === 'b1')).catalogVariantId,
    'il-psl-l-bare',
  );
  const d44xPreview = buildSubstitutionPreview(withBare, 'b2', 'il-psl-l-d44x-187', false);
  assert.equal(d44xPreview.ok, true);
  const withBothIl = required(d44xPreview.nextDesign);
  assert.equal(
    required(withBothIl.parts.find((p) => p.id === 'b2')).catalogVariantId,
    'il-psl-l-d44x-187',
  );
  const bothItems = costItems(
    { version: 1, design: withBothIl, artwork: emptyArtwork() },
    'combined',
  );
  const bareRow = required(bothItems.find((item) => item.id === 'control:button:il-psl-l-bare'));
  const d44xRow = required(
    bothItems.find((item) => item.id === 'control:button:il-psl-l-d44x-187'),
  );
  assert.equal(bareRow.quantity, 1);
  assert.equal(d44xRow.quantity, 1);
  assert.notEqual(bareRow.name, d44xRow.name);
  assert.match(bareRow.name, /il-psl-l-bare/);
  assert.match(d44xRow.name, /il-psl-l-d44x-187/);
  assert.equal(
    canonicalCatalogIdentity('control:button:il-psl-l-bare').canonicalId,
    'il-psl-l / il-psl-l-bare',
  );
  assert.equal(
    canonicalCatalogIdentity('control:button:il-psl-l-d44x-187').canonicalId,
    'il-psl-l / il-psl-l-d44x-187',
  );

  // Non-geometry variant (encoder) cannot mutate button geometry.
  const encoderPreview = buildSubstitutionPreview(base, 'b1', 'brook-gen5-full');
  assert.equal(encoderPreview.ok, false);
  assert.equal(encoderPreview.nextDesign, undefined);
});

void test('dock, dock-32, and dock-43 keep Player 1 and Player 2 hardware substitutions independent', async () => {
  for (const presetId of ['dock', 'dock-32', 'dock-43'] as const) {
    const legend = required(legends.find((item) => item.id === presetId));
    const cabinet = await buildLegend(legend);
    const mount = required(cabinet.mount);
    assert.equal(mount.source.kind, 'arcade-builders-dock');
    assert.equal(mount.source.slots.length, 2);

    const slot1 = required(mount.source.slots[0]);
    const slot2 = required(mount.source.slots[1]);
    const p1Enc = sourceOf(mount.source, slot1);
    const p2Enc = sourceOf(mount.source, slot2);
    const p1Button = required(p1Enc.source.design.parts.find((p) => p.kind === 'button'));
    const p2Original = structuredClone(p2Enc.source.design);

    const sub = buildSubstitutionPreview(
      p1Enc.source.design,
      p1Button.id,
      'sanwa-obsf-30-110',
      false,
    );
    assert.equal(sub.ok, true);
    const updatedP1 = required(sub.nextDesign);
    const updatedP1Enc = (
      await previewMeasurementChange(p1Enc, {
        ...reference(p1Enc),
        source: await snapshot(updatedP1),
      })
    ).after;

    const nextDock = await bindSlot(mount.source, await pinEnclosure(updatedP1Enc), slot1.id);
    const nextCabinet = {
      ...cabinet,
      mount: { ...mount, source: nextDock },
    };

    assert.deepEqual(sourceOf(nextDock, required(nextDock.slots[1])).source.design, p2Original);
    const items = costItems(
      { version: 1, design: updatedP1, cabinet: nextCabinet, artwork: emptyArtwork() },
      'combined',
    );
    const sanwaRow = required(items.find((item) => item.id === 'control:button:sanwa-obsf-30-110'));
    assert.equal(sanwaRow.quantity, 1);
    assert.equal(
      canonicalCatalogIdentity(sanwaRow.id).canonicalId,
      canonicalCatalogIdentity('sanwa-obsf-30-110').canonicalId,
    );
  }
});

void test('local custom entries persist safely, reject hostile input, and never pollute public catalog', () => {
  const storage = new MemoryStorage();
  const publicCountBefore = supplierCatalogDataset.variants.length;

  const { entry, entries } = addCustomCatalogEntry(
    {
      manufacturer: 'Workshop Custom',
      model: 'Short-Body 28.5',
      category: 'button',
      terminal: '.187-quick-disconnect',
      mountingHoleMm: 28.5,
      sellerName: 'Local Parts Co',
      sku: 'WC-285',
      url: 'https://example.com/parts/wc-285',
      notes: 'Measured on bench caliper',
    },
    storage,
  );
  assert.equal(entries.length, 1);
  assert.ok(entry.id.startsWith('custom-'));
  assert.equal(readCustomCatalogEntries(storage).length, 1);
  assert.equal(supplierCatalogDataset.variants.length, publicCountBefore);

  const searched = queryCatalogVariants({ query: 'WC-285' }, readCustomCatalogEntries(storage));
  assert.equal(searched.customEntries.length, 1);
  assert.equal(searched.customEntries[0]?.id, entry.id);

  assert.throws(() =>
    addCustomCatalogEntry(
      {
        manufacturer: '<script>alert(1)</script>',
        model: 'Bad',
        category: 'button',
        terminal: 'unknown',
        mountingHoleMm: null,
      },
      storage,
    ),
  );
  assert.throws(() =>
    addCustomCatalogEntry(
      {
        manufacturer: 'Safe',
        model: 'Bad URL',
        category: 'button',
        terminal: 'unknown',
        mountingHoleMm: null,
        url: 'javascript:alert(1)',
      },
      storage,
    ),
  );
  assert.throws(() =>
    validateCustomCatalogEntry({
      id: 'custom-bad-url',
      manufacturer: 'Safe',
      model: 'Tracking URL',
      category: 'button',
      terminal: 'unknown',
      mountingHoleMm: 30,
      sellerName: '',
      sku: '',
      url: 'https://example.com/item?utm_source=ads',
      notes: '',
      createdOn: '2027-01-01',
    }),
  );

  assert.throws(() =>
    validateCustomCatalogEntry({
      id: 'custom-non-string-url',
      manufacturer: 'Safe',
      model: 'Array URL',
      category: 'button',
      terminal: 'unknown',
      mountingHoleMm: 30,
      sellerName: '',
      sku: '',
      url: ['javascript:alert(1)'],
      notes: '',
      createdOn: '2027-01-01',
    }),
  );

  // Storage failure reports saved: false and preserves consecutive session-only entries when currentEntries is passed.
  const failingStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  const unsaved1 = addCustomCatalogEntry(
    {
      manufacturer: 'Local',
      model: 'Offline First',
      category: 'button',
      terminal: 'unknown',
      mountingHoleMm: null,
    },
    failingStorage,
    [],
  );
  assert.equal(unsaved1.saved, false);
  assert.equal(unsaved1.entries.length, 1);
  const unsaved2 = addCustomCatalogEntry(
    {
      manufacturer: 'Local',
      model: 'Offline Second',
      category: 'button',
      terminal: 'unknown',
      mountingHoleMm: null,
    },
    failingStorage,
    unsaved1.entries,
  );
  assert.equal(unsaved2.saved, false);
  assert.equal(unsaved2.entries.length, 2);
  const removedSession = removeCustomCatalogEntry(
    unsaved1.entry.id,
    failingStorage,
    unsaved2.entries,
  );
  assert.equal(removedSession.saved, false);
  assert.equal(removedSession.entries.length, 1);
  assert.equal(removedSession.entries[0]?.id, unsaved2.entry.id);

  // Direct kit offer ID ranks the kit variant first ahead of included component variants.
  const kitMatch = queryCatalogVariants({ query: 'rac-sanwa-diy-kit-offer' });
  assert.equal(kitMatch.variants[0]?.id, 'rac-sanwa-diy-kit');

  const remaining = removeCustomCatalogEntry(entry.id, storage);
  assert.equal(remaining.saved, true);
  assert.equal(remaining.entries.length, 0);
  assert.equal(readCustomCatalogEntries(storage).length, 0);

  // Corrupt storage data fails closed without throwing.
  storage.setItem(CUSTOM_CATALOG_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(readCustomCatalogEntries(storage), []);
});

void test('safeExternalHref allows only clean public HTTPS links', () => {
  assert.equal(
    safeExternalHref('https://focusattack.com/20-pin-joystick-button-harness/'),
    'https://focusattack.com/20-pin-joystick-button-harness/',
  );
  assert.equal(safeExternalHref(''), null);
  assert.equal(safeExternalHref('http://focusattack.com/'), null);
  assert.equal(safeExternalHref('javascript:alert(1)'), null);
  assert.equal(safeExternalHref('https://localhost/test'), null);
  assert.equal(safeExternalHref('https://example.com/item?utm_medium=email'), null);
  assert.equal(safeExternalHref('data:text/html,<h1>x</h1>'), null);
});
