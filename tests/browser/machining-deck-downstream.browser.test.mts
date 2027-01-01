import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { exampleFloorStand } from '../../.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { applyDeckMachining } from '../../.build/editor/editor/machining-cabinet.mjs';
import {
  deckControlKey,
  machiningFromHardware,
} from '../../.build/editor/editor/machining-deck-model.mjs';
import { checkAccessibility } from '../accessibility.mts';
import { inStudio } from '../legend-browser.mts';
import { required } from '../tooling-helpers.mts';
import { studioChoice } from '../workspace.mts';

async function importCabinet(page: Page, doc: Cabinet, first = false) {
  if (first) {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').press('Enter');
    await page.locator('#cab-front').waitFor();
  }
  await page.locator('#cab-file').setInputFiles({
    name: doc.id + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(await cabinetCodec.serialize(doc)),
  });
  await page.locator('#cab-confirm').press('Enter');
  await page.locator('#cab-confirm').waitFor({ state: 'detached' });
}

void test('Deck machining conflict holds Artwork, Joinery and Workshop, and fixing it propagates cleanly while preserving #709 stand and unrelated controls', () =>
  inStudio('desktop', async (page) => {
    const pedBase = await buildLegend(required(legends.find((l) => l.id === 'pedestal')));
    const withStand: Cabinet = structuredClone(pedBase);
    if (withStand.equipment?.display)
      withStand.equipment.display.stand = exampleFloorStand(withStand);

    const s0 = required(withStand.players?.stations[0]);
    const s1 = required(withStand.players?.stations[1]);
    const clearBtn = required(s0.controls.find((q) => q.kind === 'button'));
    const conflictBtn = required(s1.controls.find((q) => q.kind === 'button'));
    const clearHw = machiningFromHardware({ catalog: 'button', id: 'il-a0201' }, 'button');

    const broken = applyDeckMachining(withStand, {
      controls: {
        [deckControlKey(s0.id, clearBtn.id)]: {
          ...clearHw.machining,
          recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
        },
        [deckControlKey(s1.id, conflictBtn.id)]: {
          hole: 1.181,
          recess: { diameter: 1.5, depth: 0.85, offsetX: 0, offsetY: 0 },
        },
      },
    });
    const fixed = applyDeckMachining(withStand, {
      controls: {
        [deckControlKey(s0.id, clearBtn.id)]: {
          ...clearHw.machining,
          recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
        },
        [deckControlKey(s1.id, conflictBtn.id)]: {
          hole: 1.181,
          recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
        },
      },
    });

    await importCabinet(page, broken, true);

    // 1. Joinery & cuts holds deck DXF while left panel stays exportable
    await page.locator('#cab-tab-cab-shape').click();
    await page.locator('#cab-construction').click();
    const cuts = page.locator('#cut-dialog[open]');
    await cuts.waitFor();
    await page.selectOption('#cut-panel', 'deck');
    await page.fill('#cut-stock', '0.75');
    await page.click('#cut-save-stock');
    assert.match(await page.innerText('#cut-status'), /DXF withheld/);
    assert.equal(await page.isDisabled('#cut-cad'), true);
    await page.selectOption('#cut-panel', 'left');
    assert.equal(await page.isEnabled('#cut-cad'), true);
    await page.keyboard.press('Escape');
    await cuts.waitFor({ state: 'hidden' });

    // 2. Artwork Studio shows deck face with 1 verified cutout (clearBtn) and conflict withheld
    await studioChoice(page, 'Artwork');
    await page.locator('#art-face').selectOption('deck');
    assert.equal(await page.locator('#art-page .art-cutout').count(), 1);

    // 3. Assembly Studio shows #709 stand T1 alongside player deck machining conflict check
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-tab-cab-shape').click();
    await page.press('#cab-assembly', 'Enter');
    const assembly = page.locator('#assembly-guide');
    await assembly.locator('#assembly-view [data-piece="T1"]').first().waitFor();
    await assembly.locator('#assembly-tab-stock').click();
    assert.match(await assembly.innerText(), /Held · deck machining conflict/);
    await page.keyboard.press('Escape');
    await assembly.waitFor({ state: 'detached' });

    // 4. Budget Studio shows human hardware label (no raw il-a0201 slug)
    await studioChoice(page, 'Budget');
    await page.locator('#cost-scope').selectOption('cabinet');
    await page.locator('#cost-stage [data-item="station:' + clearBtn.id + '"]').click();
    const budgetText = await page.locator('#cost-panels').innerText();
    assert.match(budgetText, /Industrias Lorenzo/);
    assert.doesNotMatch(budgetText, /il-a0201/);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-tab-cab-shape').click();

    // 5. Workshop Ready shows deck machining conflict in Pre-cut review
    await page.locator('#cab-ready').click();
    const ready = page.locator('#ready-dialog[open]');
    await ready.waitFor();
    assert.match(
      await ready.innerText(),
      /Player deck · Blind recess depth reaches or exceeds deck thickness/,
    );
    await page.locator('#ready-close').click();
    await ready.waitFor({ state: 'hidden' });

    // 6. Fix conflict -> import fixed cabinet -> Artwork, Joinery, and Workshop all clear!
    await importCabinet(page, fixed, false);

    await page.locator('#cab-tab-cab-shape').click();
    await page.locator('#cab-construction').click();
    await cuts.waitFor();
    await page.selectOption('#cut-panel', 'deck');
    await page.fill('#cut-stock', '0.75');
    await page.click('#cut-save-stock');
    assert.equal(await page.isEnabled('#cut-cad'), true);
    await page.keyboard.press('Escape');
    await cuts.waitFor({ state: 'hidden' });

    await page.locator('#cab-ready').click();
    await ready.waitFor();
    assert.doesNotMatch(
      await ready.innerText(),
      /Player deck · Blind recess depth reaches or exceeds deck thickness/,
    );
    await page.locator('#ready-close').click();
    await ready.waitFor({ state: 'hidden' });

    await studioChoice(page, 'Artwork');
    await page.locator('#art-face').selectOption('deck');
    assert.equal(await page.locator('#art-page .art-cutout').count(), 2);
    await checkAccessibility(page, 'Deck machining downstream Artwork Studio');
  }));

void test('Detachable Twin dock stays isolated and narrow mobile Workshop Ready shows zero overflow', () =>
  inStudio('phone', async (page) => {
    const dock = await buildLegend(required(legends.find((l) => l.id === 'dock')));
    await importCabinet(page, dock, true);
    await page.locator('#cab-tab-cab-shape').tap();
    await page.locator('#cab-ready').tap();
    const ready = page.locator('#ready-dialog[open]');
    await ready.waitFor();
    assert.doesNotMatch(await ready.innerText(), /Player deck ·/);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.ok(overflow <= 1, 'Narrow mobile Workshop Ready must not overflow horizontally');
    await page.locator('#ready-close').tap();
    await ready.waitFor({ state: 'hidden' });
  }));
