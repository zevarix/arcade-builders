import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Browser, Page } from 'playwright';
import { buildArtArchive, stageArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { createCatalogEncoder } from '../../.build/editor/editor/encoder-profiles.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { emptyWiring, wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { serve } from '../../scripts/serve.mts';
import { checkAccessibility } from '../accessibility.mts';
import { browserEngine } from '../browser-engine.mts';
import { required } from '../tooling-helpers.mts';
import { studioChoice } from '../workspace.mts';

let browser: Browser;
let server: Server;
let origin: string;

const screenshotDir = process.env['PROCUREMENT_SCREENSHOT_DIR'] ?? '';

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
    info: {
      readonly requests: string[];
      readonly openFresh: (width?: number, height?: number) => Promise<Page>;
    },
  ) => Promise<void>,
  width = 1440,
  height = 900,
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
    page.setDefaultTimeout(15000);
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

async function buildTwinDockProject(): Promise<ArtProject> {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const base: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
  const dockPanels = wirePanels(base).filter((p) => p.id.startsWith('dock:'));
  assert.equal(dockPanels.length, 2);

  const b1 = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-p1',
    player: 'Player 1',
    meta: { variantId: 'brook-gen5-full', harnessIds: ['brook-fighting-board-cable'] },
  });
  const b2 = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-p2',
    player: 'Player 2',
    meta: { variantId: 'brook-gen5-full', harnessIds: ['brook-fighting-board-cable'] },
  });
  b1.mount = {
    panel: required(dockPanels[0]).id,
    placement: 'board-p1',
    device: 'usb-p1',
    revision: '00000001',
  };
  b2.mount = {
    panel: required(dockPanels[1]).id,
    placement: 'board-p2',
    device: 'usb-p2',
    revision: '00000002',
  };
  return validateProject({ ...base, wiring: { ...emptyWiring(), boards: [b1, b2] } });
}

async function importZipInBudget(page: Page, project: ArtProject): Promise<void> {
  const archive = await buildArtArchive(project, references(project), new ArtSources());
  await studioChoice(page, 'Budget');
  await page.locator('#cost-tab-project').waitFor();
  await page.click('#cost-tab-project');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#art-open')]);
  await chooser.setFiles({
    name: 'twin-dock-proc.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await archive.arrayBuffer()),
  });
  await page.click('#art-confirm');
  await page.locator('#cost-shopping').waitFor();
}

async function readCurrentProjectFromBudget(
  page: Page,
  includePrivate = true,
): Promise<ArtProject> {
  const alreadyOpen = (await page.locator('#build-studio[open]').count()) > 0;
  if (!alreadyOpen) {
    await page.click('#cost-tab-project');
    await page.click('#art-studio');
    await page.locator('#build-studio[open]').waitFor();
  }
  await page.click('#build-tab-backup');
  await page.locator('#build-export').waitFor();
  for (const id of ['#build-notes', '#build-costs', '#build-measurements'] as const) {
    if (includePrivate) await page.locator(id).check();
    else await page.locator(id).uncheck();
  }
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#build-export')]);
  const bytes = await readFile(required(await dl.path()));
  const staged = await stageArtArchive(
    new Blob([bytes]),
    validateProject,
    references,
    fromController,
  );
  if (!alreadyOpen) {
    await page.click('#build-close');
    await page.locator('#build-studio').waitFor({ state: 'detached' });
  }
  return staged.project;
}

async function addQuoteInDialog(
  page: Page,
  reqId: string,
  opts: {
    supplier: string;
    label: string;
    variantId: string;
    price: string;
    packQty?: string;
    matchStatus?: string;
    notes?: string;
  },
): Promise<void> {
  await page.selectOption('#proc-req-select', reqId);
  await page.fill('#proc-q-supplier', opts.supplier);
  await page.fill('#proc-q-label', opts.label);
  await page.fill('#proc-q-variant', opts.variantId);
  if (opts.matchStatus) await page.selectOption('#proc-q-match', opts.matchStatus);
  if (opts.packQty) await page.fill('#proc-q-pack', opts.packQty);
  await page.fill('#proc-q-price', opts.price);
  await page.fill('#proc-q-currency', 'USD');
  if (opts.notes) await page.fill('#proc-q-notes', opts.notes);
  await page.click('#proc-q-add');
}

async function saveSupplierTermsInDialog(
  page: Page,
  supplierName: string,
  shipping: string,
): Promise<void> {
  await page.selectOption('#proc-s-select', '');
  await page.fill('#proc-s-name', supplierName);
  await page.fill('#proc-s-currency', 'USD');
  await page.fill('#proc-s-shipping', shipping);
  await page.click('#proc-s-save');
}

void test('Shopping & Procurement Studio full workflow: lazy-load, Shopping list & Purchases launchers, basket comparison, seller switch vs blocked Mini substitution, cancel, atomic apply, undo/redo, save/reload, P1/P2 isolation, desktop/mobile & light/dark accessibility', () =>
  withSession(async (page, { requests, openFresh }) => {
    // 1. Lazy-loading guarantee on editor startup: catalog.mjs, supplier-catalog.mjs, procurement-view/preview/css NOT loaded!
    assert.ok(
      !requests.some(
        (u) =>
          u.endsWith('/hardware/catalog.mjs') ||
          u.includes('supplier-catalog.mjs') ||
          u.includes('procurement-view') ||
          u.includes('procurement-preview') ||
          u.endsWith('/procurement.css'),
      ),
      'Catalog and Procurement Studio assets must stay lazy on editor startup',
    );

    const dockProject = await buildTwinDockProject();
    await importZipInBudget(page, dockProject);

    // 2. Even after entering Budget and importing Twin dock, catalog.mjs, supplier-catalog.mjs, and Procurement Studio remain unloaded!
    assert.ok(
      !requests.some(
        (u) =>
          u.endsWith('/hardware/catalog.mjs') ||
          u.includes('supplier-catalog.mjs') ||
          u.includes('procurement-view') ||
          u.includes('procurement-preview') ||
          u.endsWith('/procurement.css'),
      ),
      'Budget startup must keep catalog.mjs, supplier-catalog.mjs, and Procurement Studio lazy',
    );

    // Open via Budget -> Shopping list -> "Compare suppliers & baskets…" (#shopping-open-procurement).
    await page.click('#cost-shopping');
    const shoppingDialog = page.locator('#first-shopping[open]');
    await shoppingDialog.waitFor();
    assert.ok(
      !requests.some(
        (u) =>
          u.includes('supplier-catalog.mjs') ||
          u.includes('procurement-view') ||
          u.includes('procurement-preview') ||
          u.endsWith('/procurement.css'),
      ),
      'Opening Shopping list must keep Procurement Studio and supplier-catalog.mjs lazy',
    );
    await page.click('#shopping-open-procurement');

    const procDialog = page.locator('#procurement-studio[open]');
    await procDialog.waitFor();
    assert.match(await page.locator('#proc-disclosure').innerText(), /never places an order/i);
    assert.ok(
      !requests.some((u) => u.includes('supplier-catalog.mjs')),
      'Opening Procurement Studio must keep supplier-catalog.mjs lazy until curated import is clicked',
    );

    // Test lazy curated #771 catalog import on P1 Gen-5 board.
    await page.selectOption('#proc-req-select', 'wiring:board:enc-p1');
    await page.click('#proc-import-catalog');
    await page.locator('#proc-quotes-list [data-quote-id]').first().waitFor();
    assert.ok(
      requests.some((u) => u.includes('supplier-catalog.mjs')),
      'Curated catalog offer import must lazily load supplier-catalog.mjs',
    );

    // 3. Add competing quotes on P1 & P2 and supplier terms to test Consolidated vs Split and Seller switch vs Mini block.
    await addQuoteInDialog(page, 'wiring:board:enc-p1', {
      supplier: 'Focus Attack',
      label: 'Brook Gen-5 Fighting Board (FA)',
      variantId: 'brook-gen5-full',
      price: '69.95',
      notes: 'P1 private note',
    });
    await page
      .locator('#proc-quotes-list button[data-proc-select-quote*="focus-attack"]')
      .first()
      .click();
    // Lock P1 so later edits/baskets cannot overwrite P1!
    await page.click('#proc-req-lock');
    assert.equal(await page.getAttribute('#proc-req-lock', 'aria-pressed'), 'true');

    await addQuoteInDialog(page, 'wiring:board:enc-p2', {
      supplier: 'Focus Attack',
      label: 'Brook Gen-5 Fighting Board (FA)',
      variantId: 'brook-gen5-full',
      price: '69.95',
    });
    await addQuoteInDialog(page, 'wiring:board:enc-p2', {
      supplier: 'Arcade Shock',
      label: 'Brook Gen-5 Fighting Board (AS)',
      variantId: 'brook-gen5-full',
      price: '62.00',
    });
    await addQuoteInDialog(page, 'wiring:board:enc-p2', {
      supplier: 'Discount Mini Shop',
      label: 'Brook Gen-5 Mini Fighting Board (solder pads)',
      variantId: 'brook-gen5-mini',
      price: '44.00',
    });
    await saveSupplierTermsInDialog(page, 'Focus Attack', '12');
    await saveSupplierTermsInDialog(page, 'Arcade Shock', '8');

    // Stage the incompatible Brook Gen-5 Mini on P2 and switch to Compare & Preview Plan!
    await page.selectOption('#proc-req-select', 'wiring:board:enc-p2');
    await page
      .locator('#proc-quotes-list button[data-proc-select-quote*="discount-mini-shop"]')
      .first()
      .click();
    await page.click('#proc-tab-compare');
    await page.locator('#proc-preview-blocked').waitFor();
    const blockedText = await page.locator('#proc-preview-blocked').innerText();
    assert.match(blockedText, /mini|solder pads|20-pin|MINI_BREAKOUT_REQUIRED/i);
    assert.equal(
      await page.locator('#proc-apply').isDisabled(),
      true,
      'Apply must be disabled while hardware substitution is blocked',
    );

    // Switch P2 to valid same-part Seller B (Arcade Shock, brook-gen5-full) and check Compare & Preview!
    await page.click('#proc-tab-quotes');
    await page.selectOption('#proc-req-select', 'wiring:board:enc-p2');
    await page
      .locator('#proc-quotes-list button[data-proc-select-quote*="arcade-shock"]')
      .first()
      .click();

    // Check Orders & Stock tab (12 buttons on Twin dock + manual offline order).
    await page.click('#proc-tab-orders');
    await page.locator('#proc-demand-table').waitFor();
    assert.match(await page.locator('#proc-demand-table').innerText(), /Action button[\s\S]*12/);
    await page.selectOption('#proc-o-req', 'control:button');
    await page.fill('#proc-o-supplier', 'Arcade Shock');
    await page.fill('#proc-o-pack', '4');
    await page.fill('#proc-o-packs', '2');
    await page.fill('#proc-o-price', '10');
    await page.click('#proc-o-add');
    await page.locator('[data-proc-receive-one]').first().click();
    assert.match(await page.locator('#proc-orders-list').innerText(), /1 \/ 2 packs received/);

    // Switch back to Compare & Preview Plan: verify objective toggle, preview diff, desktop light screenshot & axe-core!
    await page.click('#proc-tab-compare');
    await page.click('#proc-obj-suppliers');
    await page.click('#proc-obj-cost');
    await page.locator('#proc-diff-table').waitFor();
    assert.equal(await page.locator('#proc-preview-blocked').count(), 0);
    assert.equal(await page.locator('#proc-apply').isDisabled(), false);

    assert.ok(
      await procDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Procurement Studio overflowed horizontally at 1440x900 (light)',
    );
    await checkAccessibility(page, 'Procurement Studio desktop light');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'proc_792_desktop.png') });
    }

    // 4. Cancel without mutation!
    await page.click('#proc-cancel');
    await procDialog.waitFor({ state: 'detached' });
    await page.click('#build-close');
    await page.locator('#build-studio').waitFor({ state: 'detached' });
    const afterCancel = await readCurrentProjectFromBudget(page);
    assert.equal(
      afterCancel.records?.procurement,
      undefined,
      'Cancel must leave project records.procurement completely untouched',
    );

    // 5. Re-open from Project Studio -> Purchases (#build-open-procurement), stage P1 (locked) & P2 seller A -> Apply once!
    await page.click('#art-studio');
    await page.locator('#build-studio[open]').waitFor();
    await page.click('#build-tab-purchases');
    await page.click('#build-open-procurement');
    await procDialog.waitFor();

    await addQuoteInDialog(page, 'wiring:board:enc-p1', {
      supplier: 'Focus Attack',
      label: 'Brook Gen-5 Fighting Board (FA)',
      variantId: 'brook-gen5-full',
      price: '69.95',
    });
    await page
      .locator('#proc-quotes-list button[data-proc-select-quote*="focus-attack"]')
      .first()
      .click();
    await page.click('#proc-req-lock');

    await addQuoteInDialog(page, 'wiring:board:enc-p2', {
      supplier: 'Focus Attack',
      label: 'Brook Gen-5 Fighting Board (FA)',
      variantId: 'brook-gen5-full',
      price: '69.95',
    });
    await addQuoteInDialog(page, 'wiring:board:enc-p2', {
      supplier: 'Arcade Shock',
      label: 'Brook Gen-5 Fighting Board (AS)',
      variantId: 'brook-gen5-full',
      price: '62.00',
    });
    await saveSupplierTermsInDialog(page, 'Focus Attack', '12');
    await saveSupplierTermsInDialog(page, 'Arcade Shock', '8');
    await page.selectOption('#proc-req-select', 'wiring:board:enc-p2');
    await page
      .locator('#proc-quotes-list button[data-proc-select-quote*="focus-attack"]')
      .first()
      .click();
    await page.click('#proc-apply');
    await procDialog.waitFor({ state: 'detached' });

    // Now re-open and do a P2-only seller switch (Focus Attack -> Arcade Shock), verifying P1 untouched!
    await page.click('#build-open-procurement');
    await procDialog.waitFor();
    await page.selectOption('#proc-req-select', 'wiring:board:enc-p2');
    await page
      .locator('#proc-quotes-list button[data-proc-select-quote*="arcade-shock"]')
      .first()
      .click();
    await page.click('#proc-tab-compare');
    assert.match(await page.locator('#proc-affected-positions').innerText(), /Player 2/);
    assert.doesNotMatch(await page.locator('#proc-affected-positions').innerText(), /Player 1/);
    assert.match(await page.locator('#proc-untouched-positions').innerText(), /Player 1/);
    assert.match(await page.locator('#proc-diff-table').innerText(), /Seller switch/);
    await page.click('#proc-apply');
    await procDialog.waitFor({ state: 'detached' });

    // 6. Undo & Redo as ONE atomic change inside Project Studio!
    assert.equal(await page.locator('#build-undo').isDisabled(), false);
    await page.click('#build-undo');
    await page.locator('#build-status').filter({ hasText: 'Previous build restored.' }).waitFor();
    await page.click('#build-close');
    await page.locator('#build-studio').waitFor({ state: 'detached' });
    const afterUndo = await readCurrentProjectFromBudget(page, true);
    assert.match(
      afterUndo.records?.procurement?.selections.find(
        (s) => s.requirementId === 'wiring:board:enc-p2',
      )?.acceptedQuoteId ?? '',
      /focus-attack/,
      'Undo must revert the P2 seller switch in one atomic step',
    );
    assert.match(
      afterUndo.records?.procurement?.selections.find(
        (s) => s.requirementId === 'wiring:board:enc-p1',
      )?.acceptedQuoteId ?? '',
      /focus-attack/,
      'P1 must stay untouched on Focus Attack',
    );

    await page.click('#art-studio');
    await page.locator('#build-studio[open]').waitFor();
    assert.equal(await page.locator('#build-redo').isDisabled(), false);
    await page.click('#build-redo');
    await page.locator('#build-status').filter({ hasText: 'Change reapplied.' }).waitFor();
    await page.click('#build-close');
    await page.locator('#build-studio').waitFor({ state: 'detached' });
    const afterRedo = await readCurrentProjectFromBudget(page, true);
    assert.match(
      afterRedo.records?.procurement?.selections.find(
        (s) => s.requirementId === 'wiring:board:enc-p2',
      )?.acceptedQuoteId ?? '',
      /arcade-shock/,
      'Redo must reapply the P2 seller switch in one atomic step',
    );
    assert.equal(
      afterRedo.records?.procurement?.selections.find(
        (s) => s.requirementId === 'wiring:board:enc-p1',
      )?.locked,
      true,
      'P1 lock must remain preserved',
    );
    // Default shareable JSON export (private unchecked) MUST omit procurement records completely!
    const publicJson = await readCurrentProjectFromBudget(page, false);
    assert.equal(
      publicJson.records?.procurement,
      undefined,
      'Default shareable JSON must omit records.procurement',
    );

    // 7. Save on device -> Reload -> Open saved -> Verify persistence!
    await page.click('#cost-tab-project');
    await page.click('#art-local');
    await page.locator('#art-message').filter({ hasText: 'Saved project revision 1' }).waitFor();
    await page.reload();
    await page.locator('#studio-subject').waitFor();
    await studioChoice(page, 'Budget');
    await page.locator('#cost-tab-project').waitFor();
    await page.click('#cost-tab-project');
    await page.click('#art-load');
    await page.click('#art-confirm');
    const afterReload = await readCurrentProjectFromBudget(page);
    assert.deepEqual(
      afterReload.records?.procurement,
      afterRedo.records?.procurement,
      'Procurement plan must survive browser save and reload identically',
    );

    // 8. Dark theme 1440x900 screenshot, live CSV/HTML export downloads & accessibility!
    await page.click('#d-mode');
    assert.equal(await page.evaluate(() => document.documentElement.dataset['theme']), 'dark');
    await page.click('#art-studio');
    await page.locator('#build-studio[open]').waitFor();
    await page.click('#build-tab-purchases');
    await page.click('#build-open-procurement');
    await procDialog.waitFor();
    await page.click('#proc-tab-compare');
    assert.ok(
      await procDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Procurement Studio overflowed horizontally at 1440x900 (dark)',
    );
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-procurement-export="csv"]'),
    ]);
    assert.match(csvDownload.suggestedFilename(), /^procurement-order-list-[a-f0-9]+\.csv$/);
    const csvStream = await csvDownload.createReadStream();
    const csvChunks: Buffer[] = [];
    for await (const chunk of csvStream) csvChunks.push(Buffer.from(chunk as Uint8Array));
    const csvText = Buffer.concat(csvChunks).toString('utf8');
    assert.ok(csvText.includes('Focus Attack'), 'Exported CSV must include Focus Attack supplier');
    assert.ok(csvText.includes('Supplier charges'), 'Exported CSV must include supplier charges');

    const [htmlDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-procurement-export="html"]'),
    ]);
    assert.match(htmlDownload.suggestedFilename(), /^procurement-order-list-[a-f0-9]+\.html$/);
    const htmlStream = await htmlDownload.createReadStream();
    const htmlChunks: Buffer[] = [];
    for await (const chunk of htmlStream) htmlChunks.push(Buffer.from(chunk as Uint8Array));
    const htmlText = Buffer.concat(htmlChunks).toString('utf8');
    assert.ok(htmlText.includes('<!doctype html>'), 'Exported HTML must be standalone HTML5');
    assert.ok(
      htmlText.includes('Private order list.'),
      'Exported HTML must disclose private scope',
    );
    assert.ok(
      htmlText.includes('Focus Attack'),
      'Exported HTML must include Focus Attack supplier',
    );

    await checkAccessibility(page, 'Procurement Studio desktop dark');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'proc_792_dark.png') });
    }
    // Escape closes top dialog cleanly via keyboard!
    await page.keyboard.press('Escape');
    await procDialog.waitFor({ state: 'detached' });

    // 9. Narrow mobile 390x844 layout, >=44px touch targets, 0 horizontal overflow, axe-core & screenshot!
    const mobile = await openFresh(390, 844);
    await importZipInBudget(mobile, afterReload);
    await mobile.click('#cost-shopping');
    await mobile.locator('#first-shopping[open]').waitFor();
    await mobile.click('#shopping-open-procurement');
    const mobileDialog = mobile.locator('#procurement-studio[open]');
    await mobileDialog.waitFor();

    for (const tabId of ['#proc-tab-quotes', '#proc-tab-orders', '#proc-tab-compare'] as const) {
      await mobile.click(tabId);
      assert.ok(
        await mobileDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        `Procurement Studio overflowed horizontally at 390x844 on ${tabId}`,
      );
      const minBtnHeight = await mobileDialog.evaluate((el) => {
        const btns = [...el.querySelectorAll('button')].filter(
          (b) => !b.classList.contains('dialog-close') && b.offsetParent !== null,
        );
        return Math.min(...btns.map((b) => b.getBoundingClientRect().height));
      });
      assert.ok(
        minBtnHeight >= 43.5,
        `Expected mobile touch targets >= 44px on ${tabId}, got ${minBtnHeight}px`,
      );
    }
    await checkAccessibility(mobile, 'Procurement Studio mobile 390x844 light');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await mobile.screenshot({ path: join(screenshotDir, 'proc_792_mobile.png') });
    }
    await mobile.keyboard.press('Escape');
    await mobileDialog.waitFor({ state: 'detached' });
  }));
