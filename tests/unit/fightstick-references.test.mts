import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIGHT_STICK_REFERENCES,
  americanFightStick,
  getFightStickReference,
  hybridFightStick,
  japaneseFightStick,
  koreanFightStick,
  leverlessFightStick,
  type FightStickArchetypeId,
} from '../../.build/editor/editor/fightstick-references.mjs';
import {
  inspectDesign,
  movePart,
  normalizeDesign,
  starterFightStick,
} from '../../.build/editor/model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import { applyGroupLayout } from '../../.build/editor/layout-model.mjs';
import {
  applyButtonProfile,
  getButtonProfile,
  matchesButtonDimensions,
} from '../../.build/editor/hardware/button-profiles.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { rebindEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { current, reference } from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  bindSlot,
  pinEnclosure,
  sourceOf,
  validateDock,
} from '../../.build/editor/editor/dock-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { hardwareCatalog } from '../../hardware/catalog.mts';
import { supplierCatalog } from '../../hardware/supplier-catalog.mts';
import { component, required } from '../tooling-helpers.mts';

const EXPECTED_SLUGS: readonly FightStickArchetypeId[] = [
  'american-fight-stick',
  'japanese-fight-stick',
  'korean-fight-stick',
  'leverless-fight-stick',
  'hybrid-fight-stick',
];

void test('all five fight-stick reference archetypes validate with zero conflicts, canonical catalog links, and explicit non-replica fit assumptions', () => {
  assert.deepEqual(
    FIGHT_STICK_REFERENCES.map((entry) => entry.slug),
    EXPECTED_SLUGS,
  );
  const catalogProfileIds = new Set(hardwareCatalog.profiles.map((profile) => profile.id));

  for (const entry of FIGHT_STICK_REFERENCES) {
    assert.equal(getFightStickReference(entry.slug), entry);
    const design = entry.build();
    assert.deepEqual(normalizeDesign(design), design, entry.slug + ': must be normalized');
    assert.deepEqual(inspectDesign(design), [], entry.slug + ': zero visible geometry conflicts');
    assert.equal(design.version, 7, entry.slug + ': version 7 procedural panel artwork');
    assert.ok(design.panelPattern, entry.slug + ': includes editable procedural panel pattern');

    const svg = svgDocument(design);
    assert.match(svg, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<svg\b/);
    for (const part of design.parts) {
      assert.ok(
        svg.includes('data-part="' + part.id + '"'),
        entry.slug + ': SVG includes ' + part.id,
      );
      if (part.kind === 'stick') {
        assert.equal(
          part.hardwareProfileId,
          undefined,
          entry.slug + ': levers keep hardwareProfileId unset per model contract',
        );
      } else {
        const profileId = required(part.hardwareProfileId);
        assert.ok(
          catalogProfileIds.has(profileId),
          entry.slug + ': profile ' + profileId + ' exists in hardwareCatalog',
        );
        const profile = required(getButtonProfile(profileId));
        assert.equal(
          matchesButtonDimensions(part, profile),
          true,
          entry.slug + ':' + part.id + ' dimensions match profile ' + profileId,
        );
        const linked = supplierCatalog.findByCatalogProfile(profileId);
        assert.ok(
          linked.variants.length >= 1,
          entry.slug + ': profile ' + profileId + ' resolves in supplierCatalog',
        );
      }
    }

    assert.ok(entry.linkedVariantIds.length >= 4, entry.slug + ': linked supplier variants');
    for (const variantId of entry.linkedVariantIds) {
      const variant = supplierCatalog.getVariant(variantId);
      assert.ok(variant, entry.slug + ': valid supplier variant ' + variantId);
      assert.ok(
        supplierCatalog.getPart(variant.partId),
        entry.slug + ': valid parent part for ' + variantId,
      );
    }

    assert.ok(entry.fitAssumptions.length >= 5, entry.slug + ': explicit fit assumptions');
    const assumptionText = entry.fitAssumptions.join(' ');
    assert.match(
      assumptionText,
      /not (?:a |an exact )?(?:commercial )?replica|not transcribed/i,
      entry.slug + ': explicitly disclaims commercial replica',
    );
    assert.match(
      assumptionText,
      /not (?:a |.*or (?:a )?)?qualified (?:drilling|machining) templates?/i,
      entry.slug + ': explicitly disclaims qualified drilling template',
    );
  }
});

void test('archetype-specific reuse, hardware mix, group separation, and unknown-boundary invariants hold', () => {
  // 1. American arcade: 0.75 in wood/composite panel with IL PSL-L concave + PSL-L/CV convex
  const american = americanFightStick();
  assert.equal(american.panel.thickness, 0.75);
  assert.equal(component(american, 'b1').hardwareProfileId, 'il-a0211');
  assert.equal(component(american, 'start').hardwareProfileId, 'il-a0213');
  assert.ok(Math.abs((component(american, 'stick').hole ?? 0) - 35 / 25.4) < 1e-3);

  // 2. Japanese snap-in: explicitly reuses starterFightStick() geometry, legends, and neon bands
  const japaneseRef = required(getFightStickReference('japanese-fight-stick'));
  assert.equal(japaneseRef.reusesExistingSlug, 'fight-stick');
  const starter = starterFightStick();
  const japanese = japaneseFightStick();
  assert.equal(japanese.panel.width, starter.panel.width);
  assert.equal(japanese.panel.depth, starter.panel.depth);
  assert.equal(japanese.panel.thickness, 0.125);
  assert.deepEqual(japanese.panelPattern, starter.panelPattern);
  assert.deepEqual(
    japanese.parts.map((p) => p.id),
    starter.parts.map((p) => p.id),
  );
  for (const id of ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'] as const) {
    assert.equal(component(japanese, id).x, component(starter, id).x);
    assert.equal(component(japanese, id).y, component(starter, id).y);
    assert.deepEqual(component(japanese, id).legend, component(starter, id).legend);
    assert.equal(component(japanese, id).hardwareProfileId, 'sanwa-obsf-30');
  }
  assert.equal(component(japanese, 'coin').hardwareProfileId, 'sanwa-obsf-24');
  assert.equal(component(japanese, 'start').hardwareProfileId, 'sanwa-obsf-24');

  // 3. Korean grommet lever: Crown SDB-203-30 actions, 35 mm opening, .187"-to-5-pin lever adapter
  const koreanRef = required(getFightStickReference('korean-fight-stick'));
  const korean = koreanFightStick();
  assert.equal(component(korean, 'b1').hardwareProfileId, 'crown-sdb-203-30');
  assert.equal(component(korean, 'start').hardwareProfileId, 'sanwa-obsf-24');
  assert.ok(koreanRef.linkedVariantIds.includes('crown-309mj-187'));
  assert.ok(koreanRef.linkedVariantIds.includes('ist-alpha-49s-187'));
  assert.ok(koreanRef.linkedVariantIds.includes('fa-187-to-5pin-lever-adapter'));
  assert.match(koreanRef.fitAssumptions.join(' '), /10 mm.*16 mm/);
  assert.match(koreanRef.fitAssumptions.join(' '), /NO documented panel opening/i);

  // 4. Leverless: independent Directions and Actions groups so editing Actions never shifts Directions
  const leverless = leverlessFightStick();
  assert.deepEqual(
    leverless.groups.map((g) => g.id),
    ['p1-directions', 'p1-actions'],
  );
  assert.equal(component(leverless, 'p1-left').hardwareProfileId, 'sanwa-obsf-24');
  assert.equal(component(leverless, 'p1-up').hardwareProfileId, 'sanwa-obsf-30');
  assert.equal(component(leverless, 'p1-action-1').hardwareProfileId, 'sanwa-obsf-24');
  const relaidOut = applyGroupLayout(leverless, 'p1-actions', 'straight', 1.4, 1.5);
  for (const dirId of ['p1-left', 'p1-down', 'p1-right', 'p1-up'] as const) {
    assert.deepEqual(component(relaidOut, dirId), component(leverless, dirId));
  }
  assert.notEqual(
    component(relaidOut, 'p1-action-1').y,
    component(leverless, 'p1-action-1').y,
    'Re-laying out Actions moved action buttons while leaving Directions untouched',
  );

  // 5. Hybrid: combines .110" Qanba Gravity KS (30.2 mm measured opening) + .110" OBSF-24 + .187" IL PSL-L
  const hybrid = hybridFightStick();
  assert.equal(hybrid.panel.thickness, 0.125);
  assert.equal(component(hybrid, 'b1').hardwareProfileId, 'qanba-gravity-ks-30');
  assert.ok(Math.abs((component(hybrid, 'b1').hole ?? 0) - 30.2 / 25.4) < 1e-6);
  assert.equal(component(hybrid, 'start').hardwareProfileId, 'il-a0211');
  assert.equal(component(hybrid, 'select').hardwareProfileId, 'sanwa-obsf-24');
});

void test('each fight-stick reference supports independent control profile swap, move, custom measured hole override, and lossless JSON round-trip', () => {
  const editCases: readonly {
    readonly slug: FightStickArchetypeId;
    readonly editPartId: string;
    readonly siblingPartId: string;
    readonly nextProfileId: string;
    readonly customHoleMm: number;
    readonly dx: number;
    readonly dy: number;
  }[] = [
    {
      slug: 'american-fight-stick',
      editPartId: 'start',
      siblingPartId: 'b1',
      nextProfileId: 'il-a0211',
      customHoleMm: 28.9,
      dx: 0.25,
      dy: 0.15,
    },
    {
      slug: 'japanese-fight-stick',
      editPartId: 'start',
      siblingPartId: 'b1',
      nextProfileId: 'seimitsu-ps-14-dn',
      customHoleMm: 24.3,
      dx: 0.3,
      dy: -0.1,
    },
    {
      slug: 'korean-fight-stick',
      editPartId: 'start',
      siblingPartId: 'b1',
      nextProfileId: 'seimitsu-ps-14-dn',
      customHoleMm: 24.25,
      dx: -0.2,
      dy: 0.15,
    },
    {
      slug: 'leverless-fight-stick',
      editPartId: 'p1-menu',
      siblingPartId: 'p1-up',
      nextProfileId: 'seimitsu-ps-14-dn',
      customHoleMm: 24.4,
      dx: -0.35,
      dy: 0.1,
    },
    {
      slug: 'hybrid-fight-stick',
      editPartId: 'coin',
      siblingPartId: 'b1',
      nextProfileId: 'il-a0213',
      customHoleMm: 28.75,
      dx: 0.2,
      dy: 0.15,
    },
  ];

  for (const editCase of editCases) {
    const ref = required(getFightStickReference(editCase.slug));
    const source = ref.build();
    const beforeSourceJson = JSON.stringify(source);
    const originalSibling = structuredClone(component(source, editCase.siblingPartId));

    // 1. Swap hardware profile on one ungrouped control
    const swapped = applyButtonProfile(source, editCase.editPartId, editCase.nextProfileId);
    const targetBeforeMove = component(swapped, editCase.editPartId);
    assert.equal(targetBeforeMove.hardwareProfileId, editCase.nextProfileId);

    // 2. Move that control
    const moved = movePart(
      swapped,
      editCase.editPartId,
      targetBeforeMove.x + editCase.dx,
      targetBeforeMove.y + editCase.dy,
    );

    // 3. Apply a custom measured hole override (differing from profile nominal)
    const customHoleInches = editCase.customHoleMm / 25.4;
    const overridden = normalizeDesign({
      ...moved,
      parts: moved.parts.map((part) =>
        part.id === editCase.editPartId ? { ...part, hole: customHoleInches } : part,
      ),
    });

    // Unrelated sibling control stays completely untouched
    assert.deepEqual(
      component(overridden, editCase.siblingPartId),
      originalSibling,
      editCase.slug + ': unrelated sibling must stay untouched',
    );

    // Custom measured hole override is retained alongside the profile ID
    const editedPart = component(overridden, editCase.editPartId);
    assert.equal(editedPart.hardwareProfileId, editCase.nextProfileId);
    assert.ok(Math.abs((editedPart.hole ?? 0) - customHoleInches) < 1e-9);
    assert.equal(
      matchesButtonDimensions(editedPart, required(getButtonProfile(editCase.nextProfileId))),
      false,
      editCase.slug + ': custom measured hole is recognized as custom rather than silently reset',
    );

    // JSON round-trip preserves edited profile, position, and measured hole without re-running starter
    const reopened = normalizeDesign(JSON.parse(JSON.stringify(overridden)) as unknown);
    assert.deepEqual(reopened, overridden, editCase.slug + ': JSON round-trip must be lossless');
    assert.deepEqual(
      component(reopened, editCase.siblingPartId),
      originalSibling,
      editCase.slug + ': sibling survives JSON round-trip untouched',
    );

    // Source reference builder remains completely unmodified
    assert.equal(
      JSON.stringify(ref.build()),
      beforeSourceJson,
      editCase.slug + ': source reference builder must remain immutable',
    );
  }
});

void test('51-preset Gallery + 5 fight-stick reference audit confirms zero broken profile links and zero regressions', async () => {
  assert.equal(legends.length, 51, 'Gallery must contain all 51 existing Cabinet Legends');
  const catalogProfileIds = new Set(hardwareCatalog.profiles.map((profile) => profile.id));

  let auditedLegendControls = 0;
  let auditedLegendLinkedControls = 0;
  const dockLegendIds: string[] = [];

  for (const legend of legends) {
    const cabinet = await buildLegend(legend);
    if (cabinet.mount?.source.kind === 'arcade-builders-dock') {
      dockLegendIds.push(legend.id);
      assert.equal(cabinet.mount.source.slots.length, 2, legend.id + ': two detachable dock slots');
      for (const source of cabinet.mount.source.sources) {
        for (const part of source.enclosure.source.design.parts) {
          auditedLegendControls++;
          if (part.hardwareProfileId !== undefined) {
            auditedLegendLinkedControls++;
            assert.ok(
              catalogProfileIds.has(part.hardwareProfileId),
              legend.id + ': unknown hardwareProfileId ' + part.hardwareProfileId,
            );
            assert.ok(
              supplierCatalog.findByCatalogProfile(part.hardwareProfileId).variants.length >= 1,
              legend.id + ': unresolved supplier profile ' + part.hardwareProfileId,
            );
          }
        }
      }
    } else if (cabinet.players) {
      for (const station of cabinet.players.stations) {
        for (const control of station.controls) {
          auditedLegendControls++;
          assert.ok(control.id.length > 0, legend.id + ': station control has valid ID');
        }
      }
    } else {
      assert.fail(legend.id + ': expected either dock mount or player layout');
    }
  }

  assert.equal(auditedLegendControls, 604, 'All 604 controls across 51 Gallery legends audited');
  assert.equal(
    auditedLegendLinkedControls,
    0,
    'Existing 51 Gallery presets remain explicitly manual/unlinked with zero regressions',
  );
  assert.deepEqual(dockLegendIds.sort(), ['dock', 'dock-32', 'dock-43']);

  // Audit all 5 fight-stick reference additions in the same profile-resolution pass
  let auditedFightStickControls = 0;
  let auditedFightStickButtonProfiles = 0;
  for (const entry of FIGHT_STICK_REFERENCES) {
    const design = entry.build();
    for (const part of design.parts) {
      auditedFightStickControls++;
      if (part.hardwareProfileId !== undefined) {
        auditedFightStickButtonProfiles++;
        assert.ok(catalogProfileIds.has(part.hardwareProfileId));
        assert.ok(
          supplierCatalog.findByCatalogProfile(part.hardwareProfileId).variants.length >= 1,
        );
      }
    }
  }
  assert.equal(auditedFightStickControls, 58);
  assert.equal(auditedFightStickButtonProfiles, 54);
});

void test('both detachable players on dock, dock-32, and dock-43 independently assign distinct catalog profiles and variants with zero cross-player leakage', async () => {
  const targetDockIds = ['dock', 'dock-32', 'dock-43'] as const;
  const p1Variants = supplierCatalog.findByCatalogProfile('il-a0211').variants;
  const p2Variants = supplierCatalog.findByCatalogProfile('sanwa-obsf-30').variants;
  assert.ok(p1Variants.some((variant) => variant.id === 'il-psl-l-d44x-187'));
  assert.ok(p2Variants.some((variant) => variant.id === 'sanwa-obsf-30-110'));

  for (const legendId of targetDockIds) {
    const legend = required(legends.find((entry) => entry.id === legendId));
    const cabinet = await buildLegend(legend);
    const originalMount = required(cabinet.mount);
    assert.equal(originalMount.source.kind, 'arcade-builders-dock');
    const originalDock = originalMount.source;
    assert.equal(originalDock.slots.length, 2);

    const slotOne = required(originalDock.slots[0]);
    const slotTwo = required(originalDock.slots[1]);
    const enclosureOne = sourceOf(originalDock, slotOne);
    const enclosureTwo = sourceOf(originalDock, slotTwo);

    // Assign Player 1 to American IL PSL-L (0.75 in panel, 28.5 mm holes, il-a0211 -> il-psl-l-d44x-187)
    let p1Design = normalizeDesign(structuredClone(enclosureOne.source.design));
    p1Design = normalizeDesign({ ...p1Design, panel: { ...p1Design.panel, thickness: 0.75 } });
    for (const part of p1Design.parts) {
      if (part.kind === 'button' || part.kind === 'auxiliary') {
        p1Design = applyButtonProfile(p1Design, part.id, 'il-a0211');
      }
    }

    // Assign Player 2 to Japanese Sanwa OBSF-30 (0.125 in panel, 30 mm holes, sanwa-obsf-30 -> sanwa-obsf-30-110)
    let p2Design = normalizeDesign(structuredClone(enclosureTwo.source.design));
    p2Design = normalizeDesign({ ...p2Design, panel: { ...p2Design.panel, thickness: 0.125 } });
    for (const part of p2Design.parts) {
      if (part.kind === 'button' || part.kind === 'auxiliary') {
        p2Design = applyButtonProfile(p2Design, part.id, 'sanwa-obsf-30');
      }
    }

    assert.deepEqual(inspectDesign(p1Design), [], legendId + ': P1 edited design conflict-free');
    assert.deepEqual(inspectDesign(p2Design), [], legendId + ': P2 edited design conflict-free');

    const reboundOne = await pinEnclosure(
      await current(await rebindEnclosure(reference(enclosureOne), p1Design)),
    );
    const reboundTwo = await pinEnclosure(
      await current(await rebindEnclosure(reference(enclosureTwo), p2Design)),
    );

    const afterOne = await bindSlot(originalDock, reboundOne, slotOne.id);
    // Verify Player 2 is still 100% untouched after rebinding Player 1 alone
    const p2Mid = sourceOf(afterOne, required(afterOne.slots[1])).source.design;
    assert.deepEqual(
      p2Mid,
      enclosureTwo.source.design,
      legendId + ': editing Player 1 must not alter Player 2',
    );

    const afterBoth = await validateDock(await bindSlot(afterOne, reboundTwo, slotTwo.id));
    const remounted = await mountSource(afterBoth, cabinet.shell);
    assert.equal(remounted.source.kind, 'arcade-builders-dock');

    const finalSlotOne = required(remounted.source.slots[0]);
    const finalSlotTwo = required(remounted.source.slots[1]);
    assert.notEqual(
      finalSlotOne.digest,
      finalSlotTwo.digest,
      legendId + ': Player 1 and Player 2 keep distinct digests',
    );

    const finalP1 = sourceOf(remounted.source, finalSlotOne).source.design;
    const finalP2 = sourceOf(remounted.source, finalSlotTwo).source.design;
    assert.equal(finalP1.panel.thickness, 0.75);
    assert.equal(finalP2.panel.thickness, 0.125);
    for (const part of finalP1.parts) {
      if (part.kind === 'button' || part.kind === 'auxiliary') {
        assert.equal(part.hardwareProfileId, 'il-a0211');
        assert.ok(Math.abs((part.hole ?? 0) - 28.5 / 25.4) < 1e-6);
      }
    }
    for (const part of finalP2.parts) {
      if (part.kind === 'button' || part.kind === 'auxiliary') {
        assert.equal(part.hardwareProfileId, 'sanwa-obsf-30');
        assert.ok(Math.abs((part.hole ?? 0) - 30 / 25.4) < 1e-6);
      }
    }

    // Rebuilding the preset from catalog still yields the original unlinked dock
    const freshCabinet = await buildLegend(legend);
    const freshDock = required(freshCabinet.mount).source;
    assert.equal(freshDock.kind, 'arcade-builders-dock');
    for (const source of freshDock.sources) {
      for (const part of source.enclosure.source.design.parts) {
        assert.equal(part.hardwareProfileId, undefined);
      }
    }
  }
});
