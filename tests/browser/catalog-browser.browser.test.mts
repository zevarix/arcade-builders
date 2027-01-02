import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright';
import { buildSubstitutionPreview } from '../../.build/editor/editor/catalog-browser.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import {
  previewMeasurementChange,
  reference,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../../.build/editor/editor/enclosure-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { serve } from '../../scripts/serve.mts';
import { checkAccessibility } from '../accessibility.mts';
import { browserEngine } from '../browser-engine.mts';
import { component, parseDesign, required } from '../tooling-helpers.mts';
import { chooseControl, menu, resizeBeforeMenu, studioChoice, tab, view } from '../workspace.mts';

let browser: Browser;
let server: Server;
let origin: string;

before(async () => {
  server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await browserEngine.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  if (server) {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

async function withSession(
  run: (
    page: Page,
    info: { readonly requests: string[]; readonly openFresh: (width?: number) => Promise<Page> },
  ) => Promise<void>,
  width = 1360,
  height = 880,
): Promise<void> {
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  const requests: string[] = [];
  const externalRequests: string[] = [];
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];

  const openFresh = async (w = width, h = height): Promise<Page> => {
    const context = await browser.newContext({
      viewport: { width: w, height: h },
      locale: 'en-US',
      hasTouch: true,
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', (req) => {
      const url = req.url();
      requests.push(url);
      if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });
    await page.goto(origin);
    await page.locator('#studio-subject').waitFor();
    return page;
  };

  try {
    const page = await openFresh();
    await run(page, { requests, openFresh });
    assert.deepEqual(errors, [], 'Unexpected page errors');
    assert.deepEqual(consoleErrors, [], 'Unexpected console errors');
    assert.deepEqual(externalRequests, [], 'Unexpected external network fetches');
  } finally {
    for (const ctx of contexts) await ctx.close();
  }
}

async function saveDesignJson(page: Page): Promise<string> {
  const download = page.waitForEvent('download');
  await menu(page, 'File', 'Save JSON');
  return readFile(required(await (await download).path()), 'utf8');
}

void test('opens catalog from all studio entry points, filters accurately, and keeps external links safe offline', () =>
  withSession(async (page, { requests }) => {
    // Lazy-loading guarantee: catalog modules and stylesheet are NOT fetched on initial startup.
    assert.ok(
      !requests.some(
        (u) =>
          u.includes('catalog-browser') ||
          u.includes('supplier-catalog') ||
          u.endsWith('/catalog.css'),
      ),
    );

    // 1. Desktop View menu -> Hardware catalog…
    await menu(page, 'View', 'Hardware catalog…');
    const dialog = page.locator('#catalog-browser');
    await dialog.waitFor();

    // Search by models (OBSF-30, PSL-L, Gen-5)
    await page.fill('#catalog-search', 'OBSF-30');
    assert.ok((await page.locator('[data-variant-id="sanwa-obsf-30-110"]').count()) === 1);

    await page.fill('#catalog-search', 'PSL-L');
    assert.ok((await page.locator('[data-variant-id="il-psl-l-a0211-body"]').count()) === 1);
    assert.ok((await page.locator('[data-variant-id="il-psl-l-d44x-187"]').count()) === 1);

    await page.fill('#catalog-search', 'Gen-5');
    assert.ok((await page.locator('[data-variant-id="brook-gen5-full"]').count()) === 1);
    assert.ok((await page.locator('[data-variant-id="brook-gen5w-full"]').count()) === 1);

    // Inspect brook-gen5w-full: battery conflict, missing facts, evidence, alternatives
    await page.click('[data-variant-id="brook-gen5w-full"]');
    assert.match(await page.locator('#catalog-conflicts').innerText(), /battery/i);
    assert.match(await page.locator('#catalog-unknowns').innerText(), /JST 2\.0 mm/);
    assert.match(await page.locator('#catalog-evidence').innerText(), /Brook Gen-5W/);
    assert.match(await page.locator('#catalog-alternatives').innerText(), /brook-gen5-full/);

    // Inspect brook-gen5-full: exact matches vs non-exact and safe external HTTPS links
    await page.click('[data-variant-id="brook-gen5-full"]');
    assert.match(await page.locator('#catalog-exact-offers').innerText(), /Focus Attack/);
    assert.match(await page.locator('#catalog-exact-offers').innerText(), /Retro Arcade Crafts/);
    const links = await dialog.locator('a[href]').evaluateAll((anchors) =>
      anchors.map((a) => ({
        href: a.getAttribute('href') ?? '',
        target: a.getAttribute('target') ?? '',
        rel: a.getAttribute('rel') ?? '',
      })),
    );
    assert.ok(links.length >= 2);
    for (const link of links) {
      assert.ok(link.href.startsWith('https://'), 'Expected https:// link: ' + link.href);
      assert.equal(link.target, '_blank');
      assert.equal(link.rel, 'noopener noreferrer');
    }

    // Search by supplier SKUs (FA-USA-WIRE-BUNDLE, FA-UFB20PIN-HARNESS)
    await page.fill('#catalog-search', 'FA-USA-WIRE-BUNDLE');
    assert.equal(await page.locator('[data-variant-id="fa-usa-wire-bundle"]').count(), 1);
    await page.fill('#catalog-search', 'FA-UFB20PIN-HARNESS');
    assert.equal(await page.locator('[data-variant-id="fa-ufb20pin-harness"]').count(), 1);

    // Search by connectors (.187", .110", 5-pin-jst-ph)
    await page.fill('#catalog-search', '.187"');
    assert.ok((await page.locator('[data-variant-id="il-psl-l-d44x-187"]').count()) === 1);
    await page.fill('#catalog-search', '.110"');
    assert.ok((await page.locator('[data-variant-id="sanwa-obsf-30-110"]').count()) === 1);
    await page.fill('#catalog-search', '5-pin-jst-ph');
    assert.ok((await page.locator('[data-variant-id="sanwa-jlf-tp-8yt-5pin"]').count()) === 1);

    // Inspect cherry-d44x-250 conflict (R1 vs V1/V3)
    await page.fill('#catalog-search', 'cherry-d44x-250');
    await page.click('[data-variant-id="cherry-d44x-250"]');
    assert.match(await page.locator('#catalog-conflicts').innerText(), /R1.*V1\/V3/s);

    // Filter by mounting requirement (28.5 vs 30) and category
    await page.click('#catalog-reset-filters');
    await page.selectOption('#catalog-category', 'button');
    await page.selectOption('#catalog-mounting', '28.5');
    assert.ok((await page.locator('[data-variant-id="il-psl-l-a0211-body"]').count()) === 1);
    assert.equal(await page.locator('[data-variant-id="sanwa-obsf-30-110"]').count(), 0);

    await page.selectOption('#catalog-mounting', '30');
    assert.ok((await page.locator('[data-variant-id="sanwa-obsf-30-110"]').count()) === 1);
    assert.equal(await page.locator('[data-variant-id="il-psl-l-a0211-body"]').count(), 0);

    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    // 2. Hardware chooser (#hardware-dialog) -> #hardware-browse-catalog
    await view(page, '2d');
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.click('#hardware-choose');
    await page.locator('#hardware-dialog').waitFor();
    await page.click('#hardware-browse-catalog');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#hardware-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });

    // 3. Mounting holes dialog (#mount-dialog) -> #mount-compare-catalog
    await page.click('#mount-edit');
    await page.locator('#mount-dialog').waitFor();
    await page.click('#mount-compare-catalog');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#mount-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#mount-dialog').waitFor({ state: 'hidden' });

    // 4. Budget (#cost-pane-item AND #cost-dialog)
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.click('[data-item="control:button"]');
    await page.click('#cost-catalog-compare');
    await dialog.waitFor();
    assert.equal(await page.inputValue('#catalog-category'), 'button');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    await page.click('#cost-edit');
    await page.locator('#cost-dialog').waitFor();
    await page.click('#cost-dialog-catalog');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.ok(await page.locator('#cost-dialog').isVisible());
    await page.click('#cost-cancel');
    await page.locator('#cost-dialog').waitFor({ state: 'detached' });

    // 5. Controller Studio (#controller-hardware) -> Browse encoders & harnesses
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-controller-studio').waitFor();
    await page.click('#wire-controller-studio');
    await page.locator('#controller-hardware').waitFor();
    await page.click('#ch-catalog');
    await dialog.waitFor();
    assert.equal(await page.inputValue('#catalog-category'), 'encoder');
    assert.ok((await page.locator('[data-variant-id="brook-gen5-full"]').count()) === 1);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  }));

void test('substitution preview preserves custom hole, matches canonical ID across views, and survives undo/redo/reload/JSON', () =>
  withSession(async (page, { openFresh }) => {
    await view(page, '2d');
    // Set a Budget quote on generic buttons first to confirm catalog substitution leaves quotes untouched.
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.click('[data-item="control:button"]');
    await page.click('#cost-edit');
    await page.fill('#cost-price', '4.5');
    await page.fill('#cost-vendor', 'Saved local quote');
    await page.click('#cost-apply');
    await page.locator('#cost-dialog').waitFor({ state: 'detached' });

    // Return to Controller and give b1 a custom measured opening (1.15 in); leave b2 untouched.
    await studioChoice(page, 'Controller');
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.fill('#part-hole', '1.15');
    await page.locator('#part-hole').press('Tab');
    const beforeSub = parseDesign(await saveDesignJson(page));
    const b2Before = component(beforeSub, 'b2');

    // Open Hardware chooser -> Browse supplier catalog -> verify scroll & focus preservation + Preview substitution -> Cancel
    await page.click('#hardware-choose');
    await page.locator('#hardware-dialog').waitFor();
    await page.click('#hardware-browse-catalog');
    const dialog = page.locator('#catalog-browser');
    await dialog.waitFor();
    // Scroll down the full list, select a card, and confirm focus and scrollTop remain preserved.
    const scrolled = await page.evaluate(() => {
      const listPane = document.querySelector('#catalog-browser .catalog-list-pane');
      if (!listPane) return 0;
      listPane.scrollTop = 200;
      return listPane.scrollTop;
    });
    if (scrolled > 0) {
      const fifthCard = dialog.locator('button.catalog-card').nth(5);
      const fifthId = await fifthCard.getAttribute('data-variant-id');
      await fifthCard.click();
      const focusAndScroll = await page.evaluate(() => {
        const listPane = document.querySelector('#catalog-browser .catalog-list-pane');
        const active = document.activeElement as HTMLElement | null;
        return {
          scrollTop: listPane?.scrollTop ?? 0,
          activeVariantId: active?.dataset['variantId'] ?? null,
        };
      });
      assert.equal(focusAndScroll.activeVariantId, fifthId);
      assert.ok(focusAndScroll.scrollTop > 0, 'List scroll position should remain preserved');
    }
    await page.fill('#catalog-search', 'OBSF-30');
    await page.click('[data-variant-id="sanwa-obsf-30-110"]');
    await page.click('#catalog-preview-sub');
    await page.locator('#catalog-sub-preview').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'catalog-preview-sub');
    assert.equal(await page.isChecked('#catalog-preserve-hole'), true);
    // Toggle preserve-hole off then back on and verify keyboard focus remains on the checkbox.
    await page.click('#catalog-preserve-hole');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'catalog-preserve-hole');
    await page.click('#catalog-preserve-hole');
    assert.equal(await page.isChecked('#catalog-preserve-hole'), true);
    assert.match(
      await page.locator('#catalog-sub-guard').innerText(),
      /Measured opening preserved; quotes and orders untouched/,
    );
    await page.click('#catalog-sub-cancel');
    await page.locator('#catalog-sub-preview').waitFor({ state: 'detached' });

    // Close catalog & verify zero design mutation after Cancel.
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#hardware-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(parseDesign(await saveDesignJson(page)), beforeSub);

    // Reopen and Apply substitution with preserved measured opening.
    await page.click('#hardware-choose');
    await page.locator('#hardware-dialog').waitFor();
    await page.click('#hardware-browse-catalog');
    await dialog.waitFor();
    await page.fill('#catalog-search', 'OBSF-30');
    await page.click('[data-variant-id="sanwa-obsf-30-110"]');
    await page.click('#catalog-preview-sub');
    await page.click('#catalog-sub-apply');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });

    const appliedJson = await saveDesignJson(page);
    const applied = parseDesign(appliedJson);
    const b1After = component(applied, 'b1');
    assert.equal(b1After.hardwareProfileId, 'sanwa-obsf-30');
    assert.equal(b1After.hole, 1.15);
    assert.deepEqual(component(applied, 'b2'), b2Before);

    // Cross-view canonical ID parity: Hardware Chooser == Mounting Dialog == Budget Item Details
    const expectedCanonical = 'sanwa-obsf-30 / sanwa-obsf-30-110';
    await page.click('#hardware-choose');
    await page.locator('#hardware-canonical-id').filter({ hasText: expectedCanonical }).waitFor();
    const hwCanonical = await page.locator('#hardware-canonical-id').innerText();
    await page.locator('#hardware-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });

    await page.click('#mount-edit');
    await page.locator('#mount-context').filter({ hasText: expectedCanonical }).waitFor();
    const mountCanonical = await page.locator('#mount-context').innerText();
    await page.locator('#mount-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#mount-dialog').waitFor({ state: 'hidden' });

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    const sanwaRow = page.locator('[data-item^="control:button:sanwa-obsf-30"]');
    await sanwaRow.click();
    await page.locator('#cost-catalog-id').filter({ hasText: expectedCanonical }).waitFor();
    const budgetCanonical = await page.locator('#cost-catalog-id').innerText();

    assert.ok(hwCanonical.includes(expectedCanonical));
    assert.ok(mountCanonical.includes(expectedCanonical));
    assert.equal(budgetCanonical, expectedCanonical);

    // Verify original generic button quote stayed untouched!
    await page.click('[data-item="control:button"]');
    assert.match(await page.locator('#cost-pane-item').innerText(), /Saved local quote/);

    // Undo -> Redo -> Reload -> Portable JSON round-trip
    await studioChoice(page, 'Controller');
    await page.click('#undo');
    assert.deepEqual(parseDesign(await saveDesignJson(page)), beforeSub);
    await page.click('#redo');
    assert.deepEqual(parseDesign(await saveDesignJson(page)), applied);

    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(parseDesign(await saveDesignJson(page)), applied);

    const freshPage = await openFresh();
    await view(freshPage, '2d');
    await freshPage.locator('#file').setInputFiles({
      name: 'roundtrip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(appliedJson),
    });
    await freshPage.locator('#undo:enabled').waitFor({ state: 'attached' });
    assert.deepEqual(parseDesign(await saveDesignJson(freshPage)), applied);
  }));

void test('handles unknown revision, unavailable supplier, no-result reset, keyboard nav, local custom entry, mobile 390x844, light/dark themes', () =>
  withSession(async (page) => {
    await view(page, '2d');
    // Import design carrying an unknown hardware revision on b1.
    const unknownDesign = {
      ...defaultDesign(),
      parts: defaultDesign().parts.map((p) =>
        p.id === 'b1' ? { ...p, hardwareProfileId: 'unrecognized-rev-99' } : p,
      ),
    };
    await page.locator('#file').setInputFiles({
      name: 'unknown-rev.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(unknownDesign)),
    });
    await page.locator('#undo:enabled').waitFor({ state: 'attached' });
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.click('#hardware-choose');
    await page
      .locator('#hardware-canonical-id')
      .filter({ hasText: 'Unknown hardware revision (unrecognized-rev-99)' })
      .waitFor();
    await page.click('#hardware-browse-catalog');
    const dialog = page.locator('#catalog-browser');
    await dialog.waitFor();

    // Unknown revision banner & "Keep manual reference" path
    assert.match(
      await page.locator('#catalog-unknown-banner').innerText(),
      /Unknown hardware revision: unrecognized-rev-99/,
    );
    await page.click('#catalog-unknown-keep');
    await dialog.waitFor({ state: 'detached' });

    // Reopen and use "Search catalog" button
    await page.click('#hardware-browse-catalog');
    await dialog.waitFor();
    await page.click('#catalog-unknown-search');
    assert.equal(await page.locator('#catalog-unknown-banner').isVisible(), false);

    // No-result recovery via keyboard Enter on Reset filters
    await page.fill('#catalog-search', 'totally-nonexistent-sku-404');
    await page.locator('#catalog-empty').waitFor();
    await page.locator('#catalog-empty-reset').press('Enter');
    assert.equal(await page.inputValue('#catalog-search'), '');
    assert.ok((await page.locator('.catalog-card').count()) > 10);

    // Unavailable supplier (rac-fightbox-r8-mk-offer) via keyboard selection
    await page.fill('#catalog-search', 'rac-fightbox-r8-mk-offer');
    const r8Card = page.locator('[data-variant-id="rac-fightbox-r8-mk-unverified"]');
    await r8Card.focus();
    await r8Card.press('Enter');
    assert.match(
      await page.locator('#catalog-exact-offers').innerText(),
      /No active exact-match supplier offers/,
    );
    assert.match(
      await page.locator('#catalog-non-exact-offers').innerText(),
      /rac-fightbox-r8-mk-offer/,
    );
    assert.match(
      await page.locator('#catalog-non-exact-offers').innerText(),
      /Unavailable \/ unverified/,
    );

    // Add local custom entry + reject hostile URL + remove cleanly
    await page.click('#catalog-reset-filters');
    const countBefore = await page.locator('#catalog-count').innerText();
    await page.locator('#catalog-custom-panel summary').click();
    await page.fill('#catalog-custom-manufacturer', 'Bench Workshop');
    await page.fill('#catalog-custom-model', 'Custom 30mm Low Profile');
    await page.selectOption('#catalog-custom-category', 'button');
    await page.selectOption('#catalog-custom-terminal', '.110-quick-disconnect');
    await page.fill('#catalog-custom-hole', '30');
    await page.fill('#catalog-custom-url', 'javascript:alert(1)');
    // Disable browser native URL constraint momentarily only if needed; test custom validation error:
    await page.evaluate(() => {
      document.getElementById('catalog-custom-form')?.setAttribute('novalidate', 'true');
    });
    await page.click('#catalog-custom-save');
    assert.match(await page.locator('#catalog-custom-error').innerText(), /https:\/\//);

    await page.fill('#catalog-custom-url', 'https://example.com/custom-30');
    await page.fill('#catalog-custom-notes', 'Measured 29.95 mm sample');
    await page.click('#catalog-custom-save');
    await page.locator('#catalog-custom-list').waitFor();
    assert.match(await page.locator('#catalog-custom-list').innerText(), /Local only · unverified/);
    assert.ok(
      (await page.locator('#catalog-count').innerText()).includes(
        countBefore.split(' · ')[0] ?? '',
      ),
    );
    const customLink = page.locator('#catalog-custom-list a');
    assert.equal(await customLink.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await customLink.getAttribute('target'), '_blank');
    await page.locator('#catalog-custom-list button', { hasText: 'Remove' }).click();
    assert.equal(await page.locator('#catalog-custom-list').count(), 0);

    // Mobile 390x844 layout + Light & Dark theme accessibility checks
    await resizeBeforeMenu(page, 390, 844);
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Catalog dialog overflowed horizontally at 390x844 (light)',
    );
    await checkAccessibility(page, 'Catalog browser mobile light');

    // Toggle theme to dark (close modal momentarily to press #d-mode, then reopen at 390x844)
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#hardware-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });
    await page.click('#d-mode');
    assert.equal(await page.evaluate(() => document.documentElement.dataset['theme']), 'dark');
    await menu(page, 'View', 'Hardware catalog…');
    await dialog.waitFor();
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Catalog dialog overflowed horizontally at 390x844 (dark)',
    );
    await checkAccessibility(page, 'Catalog browser mobile dark');

    // Keyboard Escape closes dialog cleanly
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  }));

void test('dock, dock-32, and dock-43 preserve independent P1 and P2 hardware in Mount review and Budget', () =>
  withSession(async (page) => {
    for (const presetId of ['dock', 'dock-32', 'dock-43'] as const) {
      const legend = required(legends.find((item) => item.id === presetId));
      const cabinet = await buildLegend(legend);
      const mount = required(cabinet.mount);
      assert.equal(mount.source.kind, 'arcade-builders-dock');
      const slot1 = required(mount.source.slots[0]);
      const slot2 = required(mount.source.slots[1]);
      const p1Enc = sourceOf(mount.source, slot1);
      const p2Enc = sourceOf(mount.source, slot2);

      // Switch Player 1 first button to Sanwa OBSF-30; give Player 2 first button IL PSL-L (il-a0211)
      const p1Btn = required(p1Enc.source.design.parts.find((p) => p.kind === 'button'));
      const p2Btn = required(p2Enc.source.design.parts.find((p) => p.kind === 'button'));
      const p1Sub = buildSubstitutionPreview(
        p1Enc.source.design,
        p1Btn.id,
        'sanwa-obsf-30-110',
        false,
      );
      const p2Sub = buildSubstitutionPreview(
        p2Enc.source.design,
        p2Btn.id,
        'il-psl-l-a0211-body',
        false,
      );
      const nextP1Enc = (
        await previewMeasurementChange(p1Enc, {
          ...reference(p1Enc),
          source: await enclosureSnapshot(required(p1Sub.nextDesign)),
        })
      ).after;
      const nextP2Enc = (
        await previewMeasurementChange(p2Enc, {
          ...reference(p2Enc),
          source: await enclosureSnapshot(required(p2Sub.nextDesign)),
        })
      ).after;

      const dockAfterP1 = await bindSlot(mount.source, await pinEnclosure(nextP1Enc), slot1.id);
      const dockBoth = await bindSlot(dockAfterP1, await pinEnclosure(nextP2Enc), slot2.id);
      const digest = await enclosureDigest(canonicalJson(dockBoth));
      const nextCabinet = { ...cabinet, mount: { ...mount, source: dockBoth, digest } };
      const serialized = await cabinetCodec.serialize(nextCabinet);

      await studioChoice(page, 'Cabinet');
      if (presetId === 'dock') {
        await page.locator('#cab-blank').click();
        await page.locator('#cab-base').waitFor();
      } else {
        await page.locator('#cab-tab-cab-mount').waitFor();
      }
      await page.locator('#cab-file').setInputFiles({
        name: presetId + '.json',
        mimeType: 'application/json',
        buffer: Buffer.from(serialized),
      });
      await page.click('#cab-confirm');
      await page.locator('#cab-tab-cab-mount').click();

      // Player 1 station shows Sanwa OBSF-30 canonical ID only (not IL PSL-L)
      await page.selectOption('#mount-station', '0');
      await page
        .locator('#mount-catalog-ids')
        .filter({ hasText: 'sanwa-obsf-30 / sanwa-obsf-30-110' })
        .waitFor();
      assert.doesNotMatch(await page.locator('#mount-catalog-ids').innerText(), /il-psl-l/);

      // Player 2 station shows IL PSL-L canonical ID only (not Sanwa OBSF-30)
      await page.selectOption('#mount-station', '1');
      await page
        .locator('#mount-catalog-ids')
        .filter({ hasText: 'il-psl-l / il-psl-l-a0211-body' })
        .waitFor();
      assert.doesNotMatch(await page.locator('#mount-catalog-ids').innerText(), /sanwa-obsf-30/);

      // Inspect parts in catalog button opens catalog focused on Player 2's IL PSL-L
      await page.click('#mount-inspect-catalog');
      const catalogDialog = page.locator('#catalog-browser');
      await catalogDialog.waitFor();
      assert.match(
        await page.locator('#catalog-detail-canonical').innerText(),
        /il-psl-l \/ il-psl-l-a0211-body/,
      );
      await page.keyboard.press('Escape');
      await catalogDialog.waitFor({ state: 'detached' });

      // Budget shows BOTH independent canonical IDs cleanly on separate rows!
      await studioChoice(page, 'Budget');
      await page.locator('#cost-stage').waitFor();
      await page.click('[data-item="control:button:sanwa-obsf-30-110"]');
      await page
        .locator('#cost-catalog-id')
        .filter({ hasText: 'sanwa-obsf-30 / sanwa-obsf-30-110' })
        .waitFor();
      await page.click('[data-item="control:button:il-psl-l-a0211-body"]');
      await page
        .locator('#cost-catalog-id')
        .filter({ hasText: 'il-psl-l / il-psl-l-a0211-body' })
        .waitFor();
    }
  }));

void test('preserves distinct catalogVariantId (il-psl-l-bare) across views and clears active filters when inspecting filtered-out alternatives', () =>
  withSession(async (page) => {
    await view(page, '2d');
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.click('#hardware-choose');
    await page.locator('#hardware-dialog').waitFor();
    await page.click('#hardware-browse-catalog');
    const dialog = page.locator('#catalog-browser');
    await dialog.waitFor();

    // Filter to .187" quick-disconnect buttons, select il-psl-l-d44x-187, then click Inspect on a filtered-out alternative (e.g., sanwa-obsf-30-110 or il-psl-l-bare)
    await page.selectOption('#catalog-terminal', '.187-quick-disconnect');
    await page.locator('[data-variant-id="il-psl-l-d44x-187"]').click();
    const bareSibling = page.locator('#catalog-siblings [data-comparable-variant="il-psl-l-bare"]');
    await bareSibling.getByRole('button', { name: 'Inspect' }).click();
    assert.equal(await page.inputValue('#catalog-terminal'), '');
    await page
      .locator('#catalog-detail-canonical')
      .filter({ hasText: 'il-psl-l / il-psl-l-bare' })
      .waitFor();

    // Apply il-psl-l-bare and confirm Hardware, Mount, Budget, and reload all keep exact variant il-psl-l-bare
    await page.click('#catalog-preview-sub');
    await page.click('#catalog-sub-apply');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });

    const saved = parseDesign(await saveDesignJson(page));
    assert.equal(component(saved, 'b1').hardwareProfileId, 'il-a0211');
    assert.equal(component(saved, 'b1').catalogVariantId, 'il-psl-l-bare');

    const expected = 'il-psl-l / il-psl-l-bare';
    await page.click('#hardware-choose');
    await page.locator('#hardware-canonical-id').filter({ hasText: expected }).waitFor();
    await page.locator('#hardware-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });

    await page.click('#mount-edit');
    await page.locator('#mount-context').filter({ hasText: expected }).waitFor();
    await page.locator('#mount-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('#mount-dialog').waitFor({ state: 'hidden' });

    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.click('[data-item="control:button:il-psl-l-bare"]');
    await page.locator('#cost-catalog-id').filter({ hasText: expected }).waitFor();
  }));
