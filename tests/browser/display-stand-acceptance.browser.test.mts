import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import {
  cabinetCodec,
  cabinetVersion,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { exampleFloorStand } from '../../.build/editor/editor/display-stand-model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import { serve } from '../../scripts/serve.mts';
import { checkAccessibility } from '../accessibility.mts';
import { browserEngine, touchContext } from '../browser-engine.mts';
import { exportCabinet, inStudio, openGallery } from '../legend-browser.mts';
import { required } from '../tooling-helpers.mts';
import { cameraChoice, menu, studioChoice } from '../workspace.mts';

async function exportJson(page: Page) {
  const pending = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return readFile(required(await (await pending).path()), 'utf8');
}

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

async function chooseView(page: Page, label: 'Side' | 'Front' | 'Rear' | 'Plan' | '3D') {
  const btn = page.locator('#cab-views').getByText(label, { exact: true });
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
}

async function fillField(page: Page, label: string, value: string) {
  const input = page.locator('#cab-equipment').getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press('Tab');
}

async function openSection(page: Page, title: string) {
  const detail = page.locator('#cab-equipment details').filter({
    has: page.locator(':scope > summary', { hasText: title }),
  });
  const isOpen = await detail.evaluate((el) => el instanceof HTMLDetailsElement && el.open);
  if (!isOpen) await detail.locator(':scope > summary').click();
  return detail;
}

void test('Integrated desktop Open pedestal workflow across floor stand, attached upright, views, Assembly Studio, reviews, Artwork, Wiring, Budget, Workshop and Joinery', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="pedestal"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });

    // 1. Starts unchanged as room target only.
    const initialJson = await exportJson(page);
    const initial = await cabinetCodec.parse(initialJson);
    assert.equal(initial.equipment?.display?.external, true);
    assert.equal(initial.equipment?.display?.stand, undefined);

    await page.locator('#cab-tab-cab-equipment').click();
    const support = page.locator('#eq-display-support');
    assert.equal(await support.inputValue(), 'freestanding');

    // Cancel choice dialog leaves cabinet byte-for-byte unchanged.
    await support.selectOption('floor');
    const dialog = page.locator('#eq-stand-dialog');
    await dialog.waitFor();
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'freestanding');
    assert.equal(await exportJson(page), initialJson);

    // Enable separate rear floor stand using illustrative example, then enter measured details.
    await support.selectOption('floor');
    await dialog.waitFor();
    await page.locator('#eq-stand-example').click();
    await dialog.waitFor({ state: 'detached' });

    await page.locator('#eq-stand-kind').selectOption('purchased');
    await fillField(page, 'Source note', 'Shop floor stand tape log');
    await fillField(page, 'Setback behind shell rear', '5.5');
    await openSection(page, 'Measured mounting evidence');
    await fillField(page, 'VESA width', '15.75');
    await fillField(page, 'VESA height', '15.75');
    await fillField(page, 'Rated display load (kg)', '50');
    await fillField(page, 'Stand mass (kg)', '15');
    await fillField(page, 'Display fasteners', '4 x M8 x 25 mm steel bolts');
    await fillField(page, 'Stability & anchorage note', 'Level floor tip check verified');

    const floorDoc = await exportCabinet(page);
    assert.equal(floorDoc.equipment?.display?.stand?.arrangement, 'floor');
    assert.equal(floorDoc.equipment?.display?.stand?.setback, 5.5);

    // 2. Verify all 5 projections (Side, Front, Rear, Plan, 3D) and stand-click routing.
    for (const view of ['Side', 'Front', 'Rear', 'Plan', '3D'] as const) {
      await chooseView(page, view);
      const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
      await root.locator('[data-gear="stand"]').first().waitFor({ state: 'attached' });
      assert.equal(await root.locator('[data-stand-route="true"]').count(), 1, view);
      assert.ok(!/NaN|Infinity/.test(await root.innerHTML()), view + ' finite SVG');
    }

    await cameraChoice(page, 'Back', true);
    await page.locator('#cab-tab-cab-shape').click();
    const postPt = await page.locator('#cab-stage').evaluate((svg) => {
      const el = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
      if (!el) throw Error('Missing 3D stand post');
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(postPt.x, postPt.y);
    assert.equal(
      await page.locator('#cab-tab-cab-equipment').getAttribute('aria-selected'),
      'true',
    );
    await page.locator('#cab-camera-reset').click();

    // 3. Assembly Studio shows T1..Tn stand pieces in Assembled and Exploded views.
    await page.locator('#cab-tab-cab-shape').click();
    await page.press('#cab-assembly', 'Enter');
    const assembly = page.locator('#assembly-guide');
    await assembly.locator('#assembly-view [data-piece="T1"]').first().waitFor();
    await assembly.getByRole('button', { name: 'Rear', exact: true }).click();
    await assembly.locator('#assembly-part').selectOption('T1');
    assert.match(await assembly.getByRole('status').innerText(), /Stand post/);
    await assembly.getByRole('button', { name: 'Explode', exact: true }).click();
    assert.equal(await assembly.getByRole('slider', { name: 'Separation' }).inputValue(), '100');
    await page.keyboard.press('Escape');
    await assembly.waitFor({ state: 'detached' });

    // 4. Equipment Review and Cabinet Review show stand findings & open physical review.
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    for (const g of await page.locator('#cab-equipment details').all())
      await g.evaluate((el) => el.setAttribute('open', ''));
    assert.match(await page.locator('#cab-equipment').innerText(), /physical review required/);

    await page.locator('#cab-tab-cab-review').click();
    await page.locator('#cab-review').getByRole('button', { name: 'Support', exact: true }).click();
    assert.match(await page.locator('#cab-review').innerText(), /Display stand physical review/);

    // 5. Artwork & Wiring studios render cleanly with stand active.
    await studioChoice(page, 'Artwork');
    await page.locator('#art-face').selectOption('left');
    assert.ok((await page.locator('#art-caption').innerText()).length > 0);

    await studioChoice(page, 'Wiring');
    await page.locator('#wire-stage .wire-map').waitFor();

    // 6. Budget & Workshop single-count reconciliation for floor stand.
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="display:main"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:vesa-hardware"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:cable-cover"]').count(), 1);

    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-ready').click();
    const ready = page.locator('#ready-dialog[open]');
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
    assert.equal(await page.locator('[data-item="shop:part:V2"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-M"]').count(), 1);
    assert.equal(await page.locator('[data-item="shop:part:V2-C"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 0);

    // 7. Switch to Attached rear upright, confirm switch dialog, verify DXF hold & Budget update.
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Display', exact: true })
      .click();
    await page.locator('#eq-display-support').selectOption('attached');
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Load attached example', exact: true })
      .click();
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });

    // Joinery & cuts holds back panel DXF while unaffected left panel remains exportable.
    await page.locator('#cab-tab-cab-shape').click();
    await page.locator('#cab-construction').click();
    const cuts = page.locator('#cut-dialog[open]');
    await cuts.waitFor();
    await page.selectOption('#cut-panel', 'back');
    await page.fill('#cut-stock', '0.75');
    await page.click('#cut-save-stock');
    assert.match(await page.innerText('#cut-status'), /DXF withheld/);
    assert.equal(await page.isDisabled('#cut-cad'), true);
    await page.selectOption('#cut-panel', 'left');
    assert.equal(await page.isEnabled('#cut-cad'), true);
    await page.keyboard.press('Escape');
    await cuts.waitFor({ state: 'hidden' });

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="display:stand-upright"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-attachment"]').count(), 1);
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 0);

    // 8. Undo/Redo, Save/Reload, and JSON export/import round-trip.
    await studioChoice(page, 'Cabinet');
    const attachedJson = await exportJson(page);
    const attachedDoc = await cabinetCodec.parse(attachedJson);
    assert.equal(attachedDoc.equipment?.display?.stand?.arrangement, 'attached');

    await page.locator('#cab-undo').click();
    assert.notEqual(await exportJson(page), attachedJson, 'Undo must revert the last edit');
    await page.locator('#cab-redo').click();
    assert.equal(await exportJson(page), attachedJson);

    await page.locator('#cab-save').click();
    await page.waitForFunction(() =>
      document.getElementById('cab-status')?.textContent?.includes('Local revision'),
    );
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
    const resume = page.locator('#resume-cabinet');
    if (await resume.isVisible()) await resume.click();
    else await studioChoice(page, 'Cabinet');
    await page.locator('#cab-views').waitFor();
    assert.equal(await exportJson(page), attachedJson);

    // Re-importing exported floor JSON restores floor stand cleanly.
    await importCabinet(page, floorDoc, false);
    assert.equal((await exportCabinet(page)).equipment?.display?.stand?.arrangement, 'floor');
    await checkAccessibility(page, 'Integrated Open pedestal rear TV stand');
  }));

void test('Twin dock four 0.5 in rounded corners stay propagated at 500% zoom alongside external TV floor stand and unchanged detachable sticks', () =>
  inStudio('desktop', async (page) => {
    const dockBase = await buildLegend(required(legends.find((l) => l.id === 'dock')));
    const baseTargets = machiningTargets(dockBase);
    assert.equal(baseTargets.length, 2);
    const baseDxf = baseTargets.map((t) => ({
      in: buildDxfPackage(t.design, 'in'),
      mm: buildDxfPackage(t.design, 'mm'),
    }));

    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });

    // Apply the exact four 0.5 in rounds around the Twin dock receiver from #722/#723.
    await page.locator('#cab-outline-side').click();
    const outlineStage = page.locator('#outline-stage');
    await outlineStage.waitFor();
    for (const i of [5, 4, 3, 2]) {
      const corner = required(
        await outlineStage.locator('[data-anchor="' + i + '"]').boundingBox(),
      );
      await page.mouse.click(corner.x + corner.width / 2, corner.y + corner.height / 2);
      await page.locator('#outline-setback').fill('0.5');
      await page.locator('#outline-round').click();
    }
    await page.locator('#outline-apply').click();
    await page.locator('#outline-editor').waitFor({ state: 'hidden' });

    // Switch to 3D, left orbit, and zoom all the way to 500%.
    await chooseView(page, '3D');
    await cameraChoice(page, 'Left', true);
    const svg = page.locator('#cab-stage');
    await svg.press('ArrowRight');
    await svg.press('ArrowRight');
    await svg.press('ArrowDown');
    for (let i = 0; i < 8; i++) await page.locator('#cab-camera-in').click();
    assert.match((await svg.getAttribute('aria-label')) ?? '', /zoom 500%/);
    assert.ok((await svg.locator('[data-corner-closure="front"]').count()) > 1);
    assert.ok((await svg.locator('[data-corner-closure="deck"]').count()) > 1);
    assert.equal(await svg.locator('[data-cab-outline="side"]').count(), 2);
    assert.equal(await svg.locator('[data-mounted]').count(), 1);
    assert.ok((await svg.locator('[data-mounted] > g').count()) >= 2);
    assert.ok(!/NaN|Infinity/.test(await svg.innerHTML()));

    // Add an external TV on a rear floor stand to the SAME rounded Twin dock and recheck at 500% zoom!
    await page.locator('#cab-tab-cab-equipment').click();
    await page.locator('#eq-display-support').selectOption('floor');
    const dialog = page.locator('#eq-stand-dialog');
    await dialog.waitFor();
    await page.locator('#eq-stand-example').click();
    await dialog.waitFor({ state: 'detached' });

    assert.match((await svg.getAttribute('aria-label')) ?? '', /zoom 500%/);
    assert.ok((await svg.locator('[data-corner-closure="front"]').count()) > 1);
    assert.ok((await svg.locator('[data-corner-closure="deck"]').count()) > 1);
    assert.ok((await svg.locator('[data-gear="stand"]').count()) >= 4);
    assert.equal(await svg.locator('[data-mounted]').count(), 1);
    assert.ok((await svg.locator('[data-mounted] > g').count()) >= 2);

    // Assembly Studio shows BOTH GC4..GC7 corner closures AND T1..Tn stand pieces cleanly.
    await page.locator('#cab-tab-cab-shape').click();
    await page.press('#cab-assembly', 'Enter');
    const assembly = page.locator('#assembly-guide');
    for (const code of ['GC4', 'GC5', 'GC6', 'GC7', 'T1']) {
      await assembly.locator('#assembly-part').selectOption(code);
      assert.ok((await assembly.locator('[data-piece="' + code + '"]').count()) >= 1, code);
    }
    await page.keyboard.press('Escape');
    await assembly.waitFor({ state: 'detached' });

    // Both detachable fight sticks keep bit-for-bit identical DXFs after corner rounds + rear floor stand!
    const combined = await exportCabinet(page);
    assert.ok(combined.geometry?.custom.includes('side'));
    assert.equal(combined.equipment?.display?.stand?.arrangement, 'floor');
    const nextTargets = machiningTargets(combined);
    assert.equal(nextTargets.length, 2);
    for (const [i, target] of nextTargets.entries()) {
      assert.deepEqual(buildDxfPackage(target.design, 'in'), required(baseDxf[i]).in);
      assert.deepEqual(buildDxfPackage(target.design, 'mm'), required(baseDxf[i]).mm);
    }

    // Undo/Redo and Save/Reload preserve both rounded corners and rear floor stand.
    await page.locator('#cab-undo').click();
    assert.equal((await exportCabinet(page)).equipment?.display?.stand, undefined);
    await page.locator('#cab-redo').click();
    assert.equal((await exportCabinet(page)).equipment?.display?.stand?.arrangement, 'floor');

    await page.locator('#cab-save').click();
    await page.waitForFunction(() =>
      document.getElementById('cab-status')?.textContent?.includes('Local revision'),
    );
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
    const resume = page.locator('#resume-cabinet');
    if (await resume.isVisible()) await resume.click();
    else await studioChoice(page, 'Cabinet');
    await chooseView(page, '3D');
    assert.ok((await page.locator('#cab-stage [data-corner-closure="front"]').count()) > 1);
    assert.ok((await page.locator('#cab-stage [data-gear="stand"]').count()) >= 4);
  }));

void test('Mobile touch workflow handles Open pedestal and 4-player floor stand across 2D Rear, 3D, Assembly Studio and Budget with zero overflow', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...touchContext,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);

    // 1. Touch-edit Open pedestal from room target to separate floor stand.
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="pedestal"]').tap();
    await gallery.getByRole('button', { name: 'Use cabinet' }).tap();
    await gallery.waitFor({ state: 'hidden' });

    await page.locator('#cab-tab-cab-equipment').tap();
    await page.locator('#eq-display-support').selectOption('floor');
    const dialog = page.locator('#eq-stand-dialog');
    await dialog.waitFor();
    await page.locator('#eq-stand-example').tap();
    await dialog.waitFor({ state: 'detached' });

    for (const view of ['Rear', '3D'] as const) {
      const btn = page.locator('#cab-views').getByText(view, { exact: true });
      await btn.scrollIntoViewIfNeeded();
      await btn.tap();
      const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
      await root.locator('[data-gear="stand"]').first().waitFor({ state: 'attached' });
      assert.ok((await root.locator('[data-gear="stand"]').count()) >= 4, 'mobile ' + view);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        'mobile zero overflow on ' + view,
      );
    }

    // 2. Load 4-player lowered wide deck with floor stand and inspect 3D, Assembly Studio and Budget on phone.
    const wide = structuredClone(await startCabinet('wide', true));
    const rear = wide.shell.rear ?? 36;
    wide.shell = { ...wide.shell, rakeZ: rear + 1, crownZ: rear + 2, height: rear + 3.5 };
    if (wide.rails)
      wide.rails = wide.rails.filter(
        (r) => r.z === null || r.z + (r.height ?? 0) <= (wide.shell.height ?? 39.5) - 1,
      );
    const disp = required(wide.equipment?.display);
    disp.external = true;
    disp.body.y = 1;
    disp.body.z = (wide.shell.height ?? 39.5) + 14.5;
    disp.stand = exampleFloorStand(wide);
    const wideDoc: Cabinet = { ...wide, schemaVersion: cabinetVersion(wide) };

    await importCabinet(page, wideDoc, false);
    await chooseView(page, '3D');
    assert.ok((await page.locator('#cab-stage [data-gear="stand"]').count()) >= 4);
    assert.ok((await page.locator('#cab-stage [data-station-deck]').count()) >= 1);

    await page.locator('#cab-tab-cab-shape').tap();
    await page.locator('#cab-assembly').scrollIntoViewIfNeeded();
    await page.locator('#cab-assembly').tap();
    const assembly = page.locator('#assembly-guide');
    await assembly.locator('#assembly-view [data-piece="T1"]').first().waitFor();
    assert.ok(
      await assembly.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await assembly.locator('.dialog-close').tap();
    await assembly.waitFor({ state: 'detached' });

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    assert.equal(await page.locator('[data-item="display:stand-floor"]').count(), 1);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'mobile Budget zero overflow',
    );
    await checkAccessibility(page, 'Mobile 4-player floor TV stand Budget');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});
