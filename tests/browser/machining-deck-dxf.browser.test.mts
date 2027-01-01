import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { applyDeckMachining } from '../../.build/editor/editor/machining-cabinet.mjs';
import {
  deckControlKey,
  machiningFromHardware,
} from '../../.build/editor/editor/machining-deck-model.mjs';
import { cabinetMachining } from '../../.build/editor/editor/machining-guide.mjs';
import { checkAccessibility } from '../accessibility.mts';
import { browserEngine } from '../browser-engine.mts';
import { required } from '../tooling-helpers.mts';

void test('Printable HTML machining schedules render reconciled control IDs cleanly on desktop and mobile viewports with zero overflow and zero axe violations', async () => {
  const browser = await browserEngine.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();

    // 1. Rotated 4P deck with measured + unmeasured controls
    const tmnt = await buildLegend(required(legends.find((l) => l.id === 'tmnt')));
    const s0 = required(tmnt.players?.stations[0]);
    const btn = required(s0.controls.find((q) => q.kind === 'button'));
    const hw = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');
    const machined = applyDeckMachining(tmnt, {
      controls: { [deckControlKey(s0.id, btn.id)]: hw.machining },
    });
    const htmlMm = cabinetMachining(machined, 'mm', 'tmnt-rev-0001');
    await page.setContent(htmlMm);
    const bodyText = await page.locator('body').innerText();
    assert.ok(bodyText.includes(btn.id), 'Measured control ID visible in rendered schedule');
    assert.ok(bodyText.includes('Exported') && bodyText.includes('Withheld'));
    assert.match(bodyText, /CAD origin:/);
    await checkAccessibility(page, 'Player deck machining schedule mm');

    // 2. Specialty steering wheel schedule keeps visible diameter withheld
    const wheel = await buildLegend(required(legends.find((l) => l.id === 'solo-wheel')));
    const wheelHtml = cabinetMachining(wheel, 'in', 'wheel-rev-0001');
    await page.setContent(wheelHtml);
    assert.match(await page.locator('body').innerText(), /visible-diameter-not-bore/i);

    // 3. Twin dock schedule reconciles both independent detachable panels cleanly
    const dock = await buildLegend(required(legends.find((l) => l.id === 'dock')));
    const dockHtml = cabinetMachining(dock, 'in', 'dock-rev-0001');
    await page.setContent(dockHtml);
    assert.equal(await page.locator('article').count(), 2);
    assert.match(await page.locator('body').innerText(), /DXF & print operation reconciliation/);
    await checkAccessibility(page, 'Twin dock reconciled machining schedule');

    // 4. Narrow mobile viewport (390x844) keeps zero horizontal overflow and zero axe violations
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    await mobilePage.setContent(htmlMm);
    const overflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.ok(
      overflow <= 1,
      'Mobile schedule must not overflow horizontally (got ' + overflow + ')',
    );
    await checkAccessibility(mobilePage, 'Player deck machining schedule mobile');
    await mobileCtx.close();
  } finally {
    await browser.close();
  }
});

void test('Cabinet machining launcher downloads deck DXF ZIP with matching operations.json', async () => {
  const { readFile } = await import('node:fs/promises');
  const { readArtZip } = await import('../../.build/editor/editor/art-archive.mjs');
  const { inStudio, openGallery } = await import('../legend-browser.mts');
  await inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="pedestal"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    await page.locator('#cab-machining').click();
    await page.locator('#mc-dialog').waitFor();
    const dl = page.waitForEvent('download');
    await page.locator('#mc-deck-dxf').click();
    const download = await dl;
    assert.match(download.suggestedFilename(), /^deck-dxf-[a-f0-9]{12}-in\.zip$/);
    const bytes = new Uint8Array(await readFile(required(await download.path())));
    const files = readArtZip(bytes);
    assert.ok(files.has('through-in.dxf'));
    assert.ok(files.has('operations.json'));
    const manifest = JSON.parse(
      new TextDecoder().decode(required(files.get('operations.json'))),
    ) as {
      version: number;
      units: string;
    };
    assert.equal(manifest.version, 1);
    assert.equal(manifest.units, 'in');
  });
});
