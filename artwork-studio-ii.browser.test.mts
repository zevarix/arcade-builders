import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import sharp from 'sharp';
import { readArtZip } from './.build/editor/editor/art-archive.mjs';
import { calibrationStripeSvg } from './.build/editor/editor/artwork-proof.mjs';
import { serve } from './scripts/serve.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { resizeBeforeMenu, studioChoice } from './tests/workspace.mts';

void test('Artwork Studio II: Twin dock stepped returns at 500% zoom, proof invalidation, tiled registration marks, Budget parity & missing-image recovery', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);

    // Load Twin dock from Cabinet Legends gallery.
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await page.locator('#cab-width').waitFor();

    // Open Artwork Studio and confirm return-1 (underside), return-2 (front face), front kick panel and BOTH controller masks.
    await studioChoice(page, 'Artwork');
    await page.locator('#art-tab-faces').click();
    await page.locator('#art-face-return-1').waitFor();
    await page.locator('#art-face-return-2').waitFor();
    await page.locator('#art-face-front').waitFor();
    const controllerButtons = page.locator('#art-pane-faces button[id^="art-face-controller-"]');
    assert.equal(await controllerButtons.count(), 2, 'Twin dock shows both detachable stick masks');

    // Turn on proof overlay and zoom to exact 500% (100% + 8 steps of 50% = 500%).
    await page.locator('#art-proof-overlay').check();
    for (let i = 0; i < 8; i++) await page.locator('#art-zoom-in').click();
    assert.equal(await page.locator('#art-zoom').innerText(), '500%');
    assert.ok((await page.locator('#art-page .art-proof-seam').count()) > 0);
    await page.locator('#art-fit').click();
    assert.equal(await page.locator('#art-zoom').innerText(), '100%');

    // Upload original calibration PNG onto Return 1, link across Return 2 + Front + Sides, and test unlink.
    const calPng = await sharp(Buffer.from(calibrationStripeSvg(40.5, 44.5)))
      .resize(810, 890)
      .png()
      .toBuffer();
    const calFile = {
      name: 'twin-dock-calibration.png',
      mimeType: 'image/png',
      buffer: calPng,
    };
    await page.locator('#art-face-return-1').click();
    await page.locator('#art-tab-layers').click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('#art-image').click(),
    ]);
    await chooser.setFiles(calFile);
    await page.locator('#art-link-return-2').waitFor();
    await page.locator('#art-link-return-2').check();
    await page.locator('#art-link-front').check();
    await page.locator('#art-link-left').check();
    await page.locator('#art-link-right').check();
    await page.locator('#art-reset').click();

    // Add mirrored lettering on Left + Right sides and confirm readable text (no scale(-1 1) on text).
    await page.locator('#art-face').selectOption('left');
    await page.locator('#art-text').click();
    await page.locator('#art-lettering').fill('TWIN DOCK');
    await page.locator('#art-lettering').press('Enter');
    await page.locator('#art-mirror').check();
    const rightTextTransform = await page
      .locator('[data-face="right"] [data-layer]:has(text)')
      .getAttribute('transform');
    assert.match(rightTextTransform ?? '', /scale\(1 1\)/);

    // Record proof digests, then edit cabinet width (triggering proof invalidation on affected surfaces while keeping controllers current).
    await page.locator('#art-tab-faces').click();
    await page.locator('#art-mark-proofs').click();
    assert.match(await page.locator('#art-proof-status').innerText(), /match current geometry/);

    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-width').fill('43');
    await page.locator('#cab-width').press('Enter');
    await studioChoice(page, 'Artwork');
    await page.locator('#art-tab-faces').click();
    assert.match(await page.locator('#art-proof-status').innerText(), /changed since proof review/);
    await page.locator('#art-mark-proofs').click();
    assert.match(await page.locator('#art-proof-status').innerText(), /match current geometry/);

    // Switch to Tiles on US Letter, download print ZIP, and verify tile-001.svg registration marks & Budget parity.
    await page.locator('#art-tab-print').click();
    await page.locator('#art-print-mode').selectOption('tile');
    await page.locator('#art-print-letter').click();
    const printText = await page.locator('#art-pane-print').innerText();
    const sheetMatch = /(\d+)\s+sheets/.exec(printText);
    assert.ok(sheetMatch, 'Tiled print preview shows sheet count');
    const previewTiles = Number(sheetMatch[1]);
    assert.ok(previewTiles > 1);
    const [printDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#art-print-export').click(),
    ]);
    const zipEntries = readArtZip(await readFile(required(await printDl.path())));
    const tile1Svg = new TextDecoder().decode(required(zipEntries.get('tile-001.svg')));
    assert.match(tile1Svg, /id="tile-registration"/);
    assert.match(tile1Svg, /R1C1/);
    const planJson = new TextDecoder().decode(required(zipEntries.get('print-plan.json')));
    assert.match(planJson, /"partId":\s*"return-1"/);
    assert.match(planJson, /"partId":\s*"return-2"/);

    // Check Budget Studio matches exact tiled sheet count.
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    const budgetText = await page.locator('#cost-stage').innerText();
    assert.ok(
      budgetText.includes(String(previewTiles)),
      `Budget sheet quantity must include preview tile count ${previewTiles}`,
    );

    // Missing-image recovery: Save on device, remove local cached copy, verify Missing state, relink exact PNG, save & reopen!
    await studioChoice(page, 'Artwork');
    await page.locator('#art-tab-project').click();
    await page.locator('#art-local').click();
    await page.locator('#art-status').waitFor();
    await page.locator('button[id^="art-remove-source-"]').first().click();
    await page.locator('#art-confirm').click();
    await page.locator('button[id^="art-relink-source-"]').first().waitFor();
    assert.match(await page.locator('#art-pane-project').innerText(), /Missing/);

    const [relinkChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('button[id^="art-relink-source-"]').first().click(),
    ]);
    await relinkChooser.setFiles(calFile);
    await page.locator('button[id^="art-remove-source-"]').first().waitFor();
    await page.locator('#art-local').click();
    await page.locator('#art-confirm').click();
    await page.locator('#art-load').click();
    await page.locator('#art-confirm').click();
    await page.locator('#art-tab-faces').click();
    assert.equal(await controllerButtons.count(), 2, 'Both controller masks survive save/reopen');

    // Desktop & narrow mobile (390px) accessibility checks (0 axe violations).
    await checkAccessibility(page, 'Artwork Studio II · desktop');
    await resizeBeforeMenu(page, 390, 844);
    await page.locator('#art-tab-faces').tap();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await checkAccessibility(page, 'Artwork Studio II · mobile 390px');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('Artwork Studio II: Open pedestal (#709) and 4-player deck render cleanly without errors', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 840 },
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(15000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);

    for (const presetId of ['pedestal', 'tmnt'] as const) {
      const gallery = await openGallery(page);
      await gallery.locator(`[data-preset="${presetId}"]`).click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await page.locator('#cab-width').waitFor();
      await studioChoice(page, 'Artwork');
      await page.locator('#art-tab-faces').click();
      await page.locator('#art-face-front').waitFor();
      await page.locator('#art-proof-overlay').check();
      assert.ok((await page.locator('#art-page [data-face]').count()) >= 4, presetId);
      await studioChoice(page, 'Cabinet');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
