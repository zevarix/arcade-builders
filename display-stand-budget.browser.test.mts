import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { cabinetCodec, type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import {
  exampleAttachedStand,
  exampleFloorStand,
  type DisplayStand,
} from './.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

function withStand(c: Cabinet, stand: DisplayStand): Cabinet {
  const copy = structuredClone(c);
  const display = required(copy.equipment?.display);
  display.external = true;
  display.stand = stand;
  return copy;
}

function measured(stand: DisplayStand, kind: 'purchased' | 'custom'): DisplayStand {
  return {
    ...stand,
    kind,
    source: 'Shop measurement log',
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts',
    loadRatingKg: 50,
    standMassKg: 14.5,
    stabilityNote: 'Loaded 10° tilt check passed',
    ...(stand.arrangement === 'attached'
      ? { attachFasteners: '4 × 5/16-18 carriage bolts & backing plate' }
      : {}),
  };
}

void test('Budget, Workshop and HTML plan reconcile floor stand and attached upright with single counts and stale row clearing', async () => {
  const pedestal = await buildLegend(required(legends.find((l) => l.id === 'pedestal')));
  const floorDoc = withStand(pedestal, measured(exampleFloorStand(pedestal), 'purchased'));
  const attachedDoc = withStand(pedestal, measured(exampleAttachedStand(pedestal), 'custom'));
  const floorJson = await cabinetCodec.serialize(floorDoc);
  const attachedJson = await cabinetCodec.serialize(attachedDoc);

  await inStudio('desktop', async (page) => {
    async function loadCabinet(name: string, json: string, initial = false) {
      await studioChoice(page, 'Cabinet');
      if (initial) {
        await page.locator('#cab-blank').click();
        await page.locator('#cab-front').waitFor();
      }
      await page.locator('#cab-file').setInputFiles({
        name,
        mimeType: 'application/json',
        buffer: Buffer.from(json),
      });
      await page.locator('#cab-confirm').press('Enter');
      await page.locator('#cab-ready').waitFor();
    }

    // 1. Floor stand: Budget without Workshop shows single display:* rows.
    await loadCabinet('floor-stand.json', floorJson, true);
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');

    assert.equal(await page.locator('[data-item="display:main"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:vesa-hardware"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:cable-cover"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-upright"]').count(), 0);
    assert.equal(await page.locator('[data-item="display:stand-attachment"]').count(), 0);
    await checkAccessibility(page, 'Budget with floor TV stand');

    // Price floor stand so switching to attached proves stale row eviction to Excluded.
    await page.locator('[data-item="display:stand-floor"]').click();
    await page.locator('#cost-edit').click();
    await page.locator('#cost-price').fill('185');
    await page.locator('#cost-apply').click();
    await page.locator('#cost-dialog').waitFor({ state: 'detached' });

    // 2. Save Workshop on device -> Budget replaces display:stand-floor/vesa/cover with shop:part:V2* (single counts).
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-ready').click();
    const ready = page.locator('#ready-dialog[open]');
    await ready.waitFor();
    await page.locator('#ready-hardware').click();
    const hwText = await ready.innerText();
    assert.match(hwText, /Independent rear floor stand/);
    assert.match(hwText, /Display VESA bracket and fasteners/);
    await page.locator('#ready-local').click();
    await ready
      .locator('#ready-status')
      .getByText(/saved on device/)
      .waitFor();
    await page.locator('#ready-close').click();
    await ready.waitFor({ state: 'hidden' });

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="display:main"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-M"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-C"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 0);
    assert.equal(await page.locator('[data-item="display:vesa-hardware"]').count(), 0);
    assert.equal(await page.locator('[data-item="display:cable-cover"]').count(), 0);

    // 3. Switch to attached upright: HTML plan carries Rear TV stand summary & DXF exclusion;
    // Budget drops floor stand (marking quoted row Outside build under Excluded) and shows attached rows.
    await loadCabinet('attached-upright.json', attachedJson);
    const [planDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#cab-sheet').click(),
    ]);
    const planHtml = await readFile(required(await planDownload.path()), 'utf8');
    assert.match(planHtml, /Rear TV stand/);
    assert.match(planHtml, /Pedestal-attached rear upright/);
    assert.match(planHtml, /Shell rear datum/);
    assert.match(planHtml, /Excluded from back panel DXF/);

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="display:main"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-upright"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-attachment"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:vesa-hardware"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:cable-cover"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 0);

    // Quoted obsolete floor stand moved to Excluded · Outside build.
    await page.locator('#cost-filter-2').click();
    assert.match(
      await page.locator('[data-item="display:stand-floor"]').innerText(),
      /Outside build/,
    );
    await page.locator('#cost-filter-0').click();

    // Shopping list excludes obsolete floor stand and shows attached upright items once.
    await page.locator('#cost-shopping').click();
    const list = page.locator('#first-shopping[open]');
    await list.waitFor();
    assert.equal(await list.locator('[data-shopping-item="display:stand-floor"]').count(), 0);
    assert.equal(await list.locator('[data-shopping-item="display:stand-upright"]').count(), 1);
    assert.equal(await list.locator('[data-shopping-item="display:stand-attachment"]').count(), 1);
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'hidden' });

    // 4. Save Workshop for attached upright -> Budget keeps single counts with shop:part:V2-A included.
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-ready').click();
    await ready.waitFor();
    await page.locator('#ready-local').click();
    await ready
      .locator('#ready-status')
      .getByText(/saved on device/)
      .waitFor();
    await page.locator('#ready-close').click();
    await ready.waitFor({ state: 'hidden' });

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="display:main"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-M"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-A"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-C"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-upright"]').count(), 0);
    assert.equal(await page.locator('[data-item="display:stand-attachment"]').count(), 0);
    assert.equal(await page.locator('[data-item="display:vesa-hardware"]').count(), 0);
    assert.equal(await page.locator('[data-item="display:cable-cover"]').count(), 0);

    // 5. Joinery & cuts UI uniformly withholds back-panel DXF on attached upright (even with measured stock)
    //    while keeping unaffected side panel DXF enabled.
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-construction').click();
    const cuts = page.locator('#cut-dialog[open]');
    await cuts.waitFor();
    await page.selectOption('#cut-panel', 'back');
    await page.fill('#cut-stock', '0.75');
    await page.click('#cut-save-stock');
    assert.match(await page.innerText('#cut-status'), /DXF withheld/);
    assert.match(await page.innerText('#cut-status'), /Rear TV upright attaches to the back panel/);
    assert.equal(await page.isDisabled('#cut-cad'), true);
    await page.selectOption('#cut-panel', 'left');
    assert.equal(await page.isEnabled('#cut-cad'), true);
    await page.keyboard.press('Escape');
    await cuts.waitFor({ state: 'hidden' });

    // 6. Narrow mobile viewport (390×844): Budget stand rows stay legible and accessible without horizontal overflow.
    await page.setViewportSize({ width: 390, height: 844 });
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="shop:part:V2"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-A"]').count(), 1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.ok(overflow <= 2, 'unexpected horizontal overflow at 390px: ' + overflow);
    await checkAccessibility(page, 'Budget with attached upright · mobile 390px');
  });
});
