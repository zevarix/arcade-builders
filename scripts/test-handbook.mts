import { cameraChoice, chooseControl, studioChoice, menu, tab } from '../tests/workspace.mts';
import { keyFile as indexNowKeyFile, validateKey } from './notify-indexnow.mts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readdir, readFile, stat, mkdtemp, rm } from 'node:fs/promises';
import { resolve, relative, sep, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { browserEngine } from '../tests/browser-engine.mts';
import type { Page } from 'playwright';
import { checkAccessibility } from '../tests/accessibility.mts';
import { captureFailure } from '../tests/browser-diagnostics.mts';
import { checkAssetBudget } from './asset-budget.mts';
import { hardwareCatalog } from '../hardware/catalog.mts';
import type { ButtonProfile, HardwareProfile } from '../hardware/catalog.mts';
import { controlDeckCatalog } from '../hardware/deck-catalog.mts';
import { inspectDesign, normalizeDesign } from '../.build/editor/model.mjs';
import { svgDocument } from '../.build/editor/svg-model.mjs';
import { required, record, array } from '../tests/tooling-helpers.mts';
import { monetization, validateMonetization } from '../config/monetization.mts';

const mount = process.env['TEST_SITE_BASE'] ?? '/arcade-builders';
const docs = mount + '/docs/';
const temp = await mkdtemp(join(tmpdir(), 'arcade-pages-test-'));
const output = join(temp, 'site');
const mime: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const assembled = spawnSync(process.execPath, ['scripts/assemble-site.mts', output], {
  stdio: 'inherit',
});
if (assembled.status !== 0) throw Error('Static site assembly failed');
await checkAssetBudget(output);
assert.ok(!(await readdir(output)).includes('dev'), 'Studio showcase must remain development-only');

async function walk(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

void test('monetization configuration accepts a static sponsor and rejects unsafe links and ad activation', () => {
  const dormant = { adsensePublisherId: null, sponsor: null };
  const sponsor = {
    name: 'Example',
    description: 'Static text only',
    url: 'https://example.invalid/guide?lang=en&unit=mm',
  };
  const check = (fields: Record<string, unknown>) =>
    validateMonetization({ ...dormant, sponsor: { ...sponsor, ...fields } });
  assert.deepEqual(validateMonetization(dormant), dormant);
  assert.deepEqual(check({}), { ...dormant, sponsor });
  assert.throws(() => validateMonetization(null), /Invalid monetization config/);
  for (const adsensePublisherId of ['ca-pub-XXXXXXXXXXXXXX', 'ca-pub-0000000000000000'])
    assert.throws(() => validateMonetization({ ...dormant, adsensePublisherId }), /publisher ID/);
  for (const url of [
    'javascript:alert(1)',
    'http://example.invalid/',
    'https://user:pass@example.invalid/',
    'https://exam\nple.invalid/',
    'https://example.invalid/\u0000path',
  ])
    assert.throws(() => check({ url }), /HTTPS|Invalid sponsor URL/);
  for (const fields of [
    { name: '   ' },
    { name: 'x'.repeat(81) },
    { description: 'line\nbreak' },
    { description: 'x'.repeat(201) },
    { script: true },
  ])
    assert.throws(() => check(fields), /Invalid sponsor/);
  assert.throws(() => validateMonetization({ ...dormant, serveAds: true }), /Unknown/);
});

// Search is initialized by Starlight's idle dynamic import, not by the load event.
async function waitForHandbookSearchReady(page: Page): Promise<void> {
  // The input is hidden until the search dialog opens. Attachment, rather than
  // visibility or the already-enabled search button, proves Pagefind initialized.
  await page.locator('site-search #starlight__search input').waitFor({
    state: 'attached',
    timeout: 15000,
  });
}

void test('combined Pages build has working handbook navigation, local assets and search', async () => {
  let heldSearch: { released: Promise<void> } | undefined;
  async function respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      if (mount && !path.startsWith(mount + '/')) throw Error('outside site');
      const tail = path.slice(mount.length);
      let file = resolve(output, '.' + tail);
      if (file !== output && !file.startsWith(output + sep)) throw Error('outside directory');
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const data = await readFile(file);
      if (heldSearch && /\/_astro\/ui-core\.[^/]+\.js$/.test(path)) {
        const { released } = heldSearch;
        heldSearch = undefined;
        await released;
        if (res.destroyed) return;
      }
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  }
  const server = createServer((req, res) => {
    void respond(req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  try {
    // Exercise a cold Pagefind load with an explicitly held real module response.
    // No error filtering or artificial wait is used by the readiness condition.
    const probeContext = await browser.newContext();
    const probe = await probeContext.newPage();
    const probeErrors: string[] = [];
    probe.on('pageerror', (error) => probeErrors.push(error.message));
    let release = (): void => {
      throw Error('Missing module response release');
    };
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    heldSearch = { released };
    let readiness: Promise<void> | undefined;
    try {
      const request = probe.waitForRequest(
        (r) => /\/_astro\/ui-core\.[^/]+\.js$/.test(new URL(r.url()).pathname),
        { timeout: 15000 },
      );
      await Promise.all([probe.goto(origin + docs, { waitUntil: 'domcontentloaded' }), request]);
      let ready = false;
      readiness = waitForHandbookSearchReady(probe).then(() => {
        ready = true;
      });
      // The module cannot initialize while its response is held; let pending
      // promises and a rendering turn run without waiting for a magic delay.
      await probe.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
      assert.equal(ready, false, 'Handbook readiness must wait for the Pagefind UI');
      assert.equal(await probe.locator('#starlight__search input').count(), 0);
      release();
      await readiness;
      assert.equal(await probe.locator('#starlight__search input').count(), 1);
      await probe.goto(origin + mount + '/');
      await probe.locator('.component').first().waitFor();
      assert.deepEqual(probeErrors, []);
    } finally {
      release();
      heldSearch = undefined;
      await readiness?.catch(() => undefined);
      await probeContext.close();
    }

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const hardwareRequests = new Set<string>();
    const editorRequests = new Set<string>();
    const errors: string[] = [],
      badAssets: string[] = [],
      unexpectedRequests: string[] = [];
    page.on('request', (r) => {
      const pathname = new URL(r.url()).pathname;
      if (pathname.includes('/hardware/')) hardwareRequests.add(pathname.split('/').pop() ?? '');
      if (pathname.includes('/editor/')) editorRequests.add(pathname.split('/').pop() ?? '');
      if (/^https?:/.test(r.url()) && !r.url().startsWith(origin + '/'))
        unexpectedRequests.push(r.url());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.url().startsWith(origin) && r.status() >= 400)
        badAssets.push(r.url() + ' ' + r.status());
    });
    async function followMenuLink(section: string, command: string, destination: string) {
      const opened = context.waitForEvent('page');
      await menu(page, section, command);
      const target = await opened;
      await target.waitForURL(destination);
      await target.close();
      await page.goto(destination);
    }
    const hash = process.env['GITHUB_SHA'];
    const build = hash ? 'Build ' + hash.slice(0, 8) : 'Local build';
    await page.goto(origin + mount + '/');
    await page.locator('#desk').waitFor();
    assert.equal(await page.locator('#statusbar #build-id').textContent(), build);
    assert.ok(await page.locator('#build-id').isVisible());
    await page.click('#tab-panel');
    await page.click('#palette-button');
    await page.locator('#palette-list [role=option]').first().waitFor();
    assert.equal(await page.locator('#palette-list i').count(), 128 * 4);
    await page.keyboard.press('Escape');
    await page.locator('[data-view="2d"]').click();
    await page.locator('#d-guides').click();
    assert.ok(await page.locator('[data-axis="x"]').isVisible());
    assert.equal(
      await page.locator('#desk').evaluate((node) => getComputedStyle(node).display),
      'grid',
    );
    await page.goto(origin + mount + '/');
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('#statusbar #build-id').textContent(), build);
    assert.ok(await page.locator('#build-id').isVisible());
    assert.equal(await page.title(), 'Arcade Builders — Arcade Stick Layout Designer');
    await page.locator('#model-stage [data-grip="stick"]').waitFor();
    await page.locator('#model-stage [data-cap="b1"]').waitFor();
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-stage [data-ledge]').waitFor();
    await page.locator('#cab-edit-surfaces').click();
    await page.locator('#surface-all').click();
    await page.locator('#surface-walnut').click();
    await page.locator('#surface-place').click();
    await page.locator('#cab-stage [data-preview-pitch] [data-grip="stick"]').waitFor();
    await studioChoice(page, 'Controller');
    await page.locator('#model-raised').uncheck();
    await page.locator('#model-stage [data-control="b1"] [data-legend]').waitFor();
    await cameraChoice(page, 'Bottom');
    await page.locator('#model-reset').click();
    await page.locator('[data-view="layout"]').click();
    await tab(page, 'panel');
    await page.getByRole('button', { name: 'Plan enclosure', exact: true }).click();
    await page.getByRole('dialog', { name: 'Enclosure planner' }).waitFor();
    await page.locator('#enclosure-expand').click();
    assert.equal(await page.locator('[data-enclosure-view]').count(), 4);
    assert.match(await page.locator('#enclosure-summary').innerText(), /Panel pose unknown/);
    const lid = page.locator('[data-lid-solid="@panel"]').first();
    const closed = await lid.getAttribute('d');
    await page.locator('#enclosure-lid-orbit').press('ArrowRight');
    assert.notEqual(await lid.getAttribute('d'), closed);
    assert.ok(await page.locator('#enclosure-lid-position').isDisabled());
    await page.locator('#enclosure-add-above').waitFor({ timeout: 8000 });
    await page.locator('#enclosure-plan').click();
    await page
      .frameLocator('#assembly-plan iframe')
      .getByRole('heading', { name: 'Physical inspection' })
      .waitFor();
    await page.locator('#plan-back').click();
    await page.locator('#assembly-plan').waitFor({ state: 'hidden' });
    await page.locator('#enclosure-install-item').selectOption('+volume');
    assert.ok(await page.locator('#enclosure-install-role').isVisible());
    await page.locator('#enclosure-install-item').selectOption('+support');
    assert.ok(await page.locator('#enclosure-install-kind').isVisible());
    await page.locator('#enclosure-clamp-control').selectOption('stick');
    assert.match(await page.locator('#enclosure-clamp-result').innerText(), /Unknown/);
    assert.equal(await page.locator('#enclosure-save').innerText(), 'Save enclosure');
    assert.equal(await page.locator('#enclosure-upgrade, #enclosure-open-other').count(), 0);
    await page.locator('#enclosure-close').click();
    await page.getByRole('dialog', { name: 'Enclosure planner' }).waitFor({ state: 'hidden' });
    await menu(page, 'File', 'Plan dock');
    await page.locator('#dock-width').waitFor();
    await page.locator('#dock-plan').click();
    await page
      .frameLocator('#assembly-plan iframe')
      .getByText('No cases placed.', { exact: false })
      .waitFor();
    await page.locator('#plan-back').click();
    await page.locator('#assembly-plan').waitFor({ state: 'hidden' });
    await page.locator('#dock-close').click();
    await page.locator('#dock-planner').waitFor({ state: 'hidden' });
    const credits = [
      ['Peder Klockmann', 'https://www.pederklockmann.com/'],
      ['Zevarix Studios', 'https://zevarix.com/'],
    ] as const;
    await menu(page, 'Help', 'About Arcade Builders');
    for (const [name, href] of credits)
      assert.equal(
        await page.locator('footer').getByRole('link', { name, exact: true }).getAttribute('href'),
        href,
      );
    await page.keyboard.press('Escape');
    await tab(page, 'panel');
    const studioMode = page.getByRole('group', { name: 'Interface mode' });
    assert.equal(await studioMode.getByRole('button').count(), 2);
    await studioMode.getByRole('button', { name: 'Light' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await studioMode.getByRole('button', { name: 'Dark' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await menu(page, 'File', 'Share design');
    await page.locator('#share-link').waitFor();
    const link = new URL(await page.locator('#share-link').inputValue());
    assert.equal(link.origin, origin);
    assert.equal(link.pathname, mount + '/');
    assert.ok(link.hash.startsWith('#design=v1.'));
    await page.locator('#share-close').click();
    const adviceModule = await page.request.get(origin + mount + '/hardware/recess-advice.mjs');
    assert.equal(adviceModule.status(), 200);
    const archiveModule = await page.request.get(origin + mount + '/editor/archive.mjs');
    assert.equal(archiveModule.status(), 200);
    const priorPresetWorkspace = await page.evaluate(() =>
      localStorage.getItem('arcade-planner/design-v7'),
    );
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await followMenuLink('Help', 'Troubleshooting', origin + docs + 'studio/troubleshooting/');
      await page.waitForURL(origin + docs + 'studio/troubleshooting/');
      await waitForHandbookSearchReady(page);
      assert.equal(await page.locator('main h1').innerText(), 'Studio help and troubleshooting');
      assert.equal(
        await page
          .getByRole('link', { name: 'GitHub release history', exact: true })
          .getAttribute('href'),
        'https://github.com/zevarix/arcade-builders/releases',
      );
      assert.match(await page.locator('main').innerText(), /not necessarily a versioned release/);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      if (width === 390) await checkAccessibility(page, 'studio help mobile');
      await page
        .locator(
          width === 390
            ? 'header .mobile-builder .builder-return'
            : 'header .social-icons .builder-return',
        )
        .click();
      await page.waitForURL(origin + mount + '/');
      await page.locator('.component').first().waitFor();
      assert.equal(
        await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
        priorPresetWorkspace,
      );
    }
    await page.setViewportSize({ width: 1440, height: 1000 });

    await menu(page, 'File', 'Projects');
    const library = page.locator('#project-library-dialog');
    await library.waitFor();
    assert.match(await library.locator('#library-detail').innerText(), /Save the current draft/);
    await library.locator('#library-project-name').fill('Handbook test project');
    await library.locator('#library-create').click();
    await library
      .locator('#library-status')
      .getByText(/Project saved/)
      .waitFor();
    assert.match(await library.locator('#library-detail').innerText(), /geometry thumbnail only/);
    await library.getByRole('button', { name: 'Close', exact: true }).click();
    await library.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await menu(page, 'Export', 'CAD DXF');
    const cadDialog = page.locator('#dxf-dialog');
    await cadDialog.waitFor();
    await cadDialog.locator('#dxf-units').selectOption('mm');
    assert.match(await cadDialog.locator('#dxf-summary').innerText(), /1 DXF files/);
    assert.equal(await cadDialog.locator('#dxf-preview [data-layer="PANEL_OUTLINE"]').count(), 1);
    assert.equal(await cadDialog.locator('#dxf-download').isDisabled(), true);
    await cadDialog.locator('#dxf-reviewed').check();
    assert.equal(await cadDialog.locator('#dxf-download').isEnabled(), true);
    await cadDialog.getByRole('button', { name: 'Close', exact: true }).click();
    await cadDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await menu(page, 'Export', 'Actual-size PDF');
    const printDialog = page.locator('#actual-print-dialog');
    await printDialog.waitFor();
    assert.match(await printDialog.locator('#print-summary').innerText(), /6 sheets/);
    await printDialog.locator('#print-mode').selectOption('single');
    assert.equal(await printDialog.locator('#print-download').isDisabled(), true);
    await printDialog.locator('#print-paper').selectOption('18x24');
    await printDialog.locator('#print-orientation').selectOption('landscape');
    assert.match(await printDialog.locator('#print-summary').innerText(), /1 sheet/);
    await printDialog.getByRole('button', { name: 'Close', exact: true }).click();
    await printDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await page.locator('[data-view="2d"]').click();
    await page.locator('#d-multi').click();
    await menu(page, 'Arrange', 'Group selection');
    const selectionDialog = page.locator('#selection-group-dialog');
    await selectionDialog.waitFor();
    assert.match(await selectionDialog.innerText(), /Group selected controls/);
    await selectionDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await selectionDialog.waitFor({ state: 'detached' });
    await page.locator('[data-id="b2"]').click({ modifiers: ['Shift'] });
    await menu(page, 'Arrange', 'Transform');
    const transformDialog = page.locator('#transform-dialog');
    await transformDialog.waitFor();
    assert.equal(await transformDialog.locator('#transform-apply').isDisabled(), true);
    await transformDialog.locator('#transform-operation').selectOption('mirrorX');
    assert.ok(await transformDialog.locator('#transform-preview').getAttribute('src'));
    await transformDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await transformDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await page.locator('#d-multi').click();

    await page.locator('#zooms').waitFor();
    const fitted = await page.locator('#layout').getAttribute('viewBox');
    await page.locator('#zoom-in').click();
    assert.equal(await page.locator('#zoom-level').innerText(), '200%');
    await page.locator('#d-guides').click();
    assert.equal(await page.locator('#layout [data-viewport-guides]').count(), 1);
    await page.locator('#d-guides').click();
    await page.locator('#fit-view').click();
    assert.equal(await page.locator('#layout').getAttribute('viewBox'), fitted);
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await page.locator('#d-help').click();
    const shortcutHelp = page.locator('#shortcuts-dialog');
    await shortcutHelp.waitFor();
    assert.deepEqual(
      await shortcutHelp
        .locator('dd')
        .filter({ hasText: 'Backspace' })
        .locator('kbd')
        .allTextContents(),
      ['Delete', 'Backspace'],
    );
    await shortcutHelp.getByRole('button', { name: 'Close', exact: true }).click();
    await shortcutHelp.waitFor({ state: 'detached' });
    await page.locator('#d-clearance').click();
    const clearanceDialog = page.locator('#clearance-dialog');
    await clearanceDialog.waitFor();
    assert.equal(await clearanceDialog.locator('#clearance-apply').isEnabled(), false);
    await clearanceDialog.locator('#clearance-surface-gap').fill('0.5');
    assert.equal(await clearanceDialog.locator('#clearance-apply').isEnabled(), true);
    await clearanceDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await clearanceDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v11')),
      null,
    );
    await menu(page, 'File', 'Reset design');
    const resetDialog = page.locator('#reset-dialog');
    await resetDialog.waitFor();
    assert.equal(await resetDialog.locator('#reset-apply').isEnabled(), false);
    await resetDialog.locator('#reset-kind').selectOption('blank');
    assert.equal(await resetDialog.locator('#reset-apply').isEnabled(), true);
    await resetDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await resetDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await menu(page, 'Arrange', 'Console presets');
    const consoleDialog = page.locator('#console-preset-dialog');
    await consoleDialog.waitFor();
    await consoleDialog.locator('#console-platform').selectOption('xbox');
    await consoleDialog.locator('#console-players').selectOption('2');
    assert.match(await consoleDialog.locator('[data-console-summary]').innerText(), /30 controls/);
    await consoleDialog.locator('#console-mode').selectOption('leverless');
    await consoleDialog.locator('#leverless-count').selectOption('6');
    await consoleDialog.locator('#console-arrangement').selectOption('noir');
    assert.match(
      await consoleDialog.locator('[data-console-summary]').innerText(),
      /24 controls.*4 groups/,
    );
    assert.equal(await consoleDialog.locator('#console-apply').isEnabled(), true);
    await consoleDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await consoleDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
      priorPresetWorkspace,
    );
    await tab(page, 'artwork');
    await page.locator('#panel-decals').click();
    const decalsDialog = page.locator('#panel-decal-dialog');
    await decalsDialog.waitFor();
    await decalsDialog.getByRole('button', { name: 'Add text', exact: true }).click();
    assert.equal(await decalsDialog.locator('#decal-apply').isEnabled(), true);
    await decalsDialog.getByRole('button', { name: 'Add emoji', exact: true }).click();
    await decalsDialog.getByText('Browse emoji list', { exact: true }).click();
    await decalsDialog.locator('#emoji-search').fill('video game');
    await decalsDialog.getByRole('button', { name: '🎮 video game', exact: true }).click();
    assert.equal(await decalsDialog.locator('#decal-emoji').inputValue(), '🎮');
    assert.ok(await decalsDialog.locator('#emoji-info').isVisible());
    await decalsDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await decalsDialog.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v8')), null);
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v9')), null);
    await tab(page, 'artwork');
    await page.locator('#panel-image').click();
    const imageDialog = page.locator('#panel-image-dialog');
    await imageDialog.waitFor();
    const { default: sharp } = await import('sharp');
    const fixture = await sharp({
      create: { width: 32, height: 16, channels: 4, background: '#116633' },
    })
      .png()
      .toBuffer();
    await imageDialog
      .locator('#image-file')
      .setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: fixture });
    await imageDialog.locator('#image-apply:enabled').waitFor();
    await imageDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await imageDialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v10')),
      null,
    );
    const sharedModeCss = await page.request.get(origin + mount + '/vendor/mode-control.css');
    assert.equal(sharedModeCss.status(), 200);
    assert.deepEqual(await sharedModeCss.body(), await readFile('vendor/mode-control.css'));
    const favicon = await page.locator('link[rel~="icon"]').getAttribute('href');
    assert.equal(
      (await page.request.get(new URL(required(favicon), page.url()).href)).status(),
      200,
    );
    const publicRoot = mount
      ? 'https://zevarix.github.io/arcade-builders/'
      : 'https://arcade.builders/';
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), publicRoot);
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), publicRoot);
    const data = record(
      JSON.parse(
        required(await page.locator('script[type="application/ld+json"]').textContent()),
      ) as unknown,
    );
    const application = record(required(array(data['@graph'])[1]));
    assert.equal(application['url'], publicRoot);
    assert.equal(record(application['offers'])['price'], 0);
    assert.equal(
      await page
        .locator('.article-sponsor, ins.adsbygoogle, script[src*="googlesyndication"]')
        .count(),
      0,
    );
    const discovery = async (name: string) => await page.request.get(origin + mount + '/' + name);
    const marker = await discovery(indexNowKeyFile);
    if (publicRoot === 'https://arcade.builders/') {
      assert.equal(marker.status(), 200);
      assert.equal(validateKey(Buffer.from(await marker.body())), indexNowKeyFile.slice(9, -4));
    } else {
      assert.equal(marker.status(), 404);
    }
    const robots = await discovery('robots.txt');
    assert.equal(robots.status(), 200);
    assert.match(await robots.text(), /User-agent: \*/);
    assert.ok((await robots.text()).includes(publicRoot + 'sitemap.xml'));
    const sitemap = await discovery('sitemap.xml');
    assert.equal(sitemap.status(), 200);
    const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
      required(m[1]),
    );
    assert.equal(urls.length, 56);
    assert.ok(urls.includes(publicRoot + 'docs/cabinet/geometry/'));
    for (const slug of ['workshop', 'joint-fit', 'templates', 'cut-sequence'])
      assert.ok(urls.includes(publicRoot + 'docs/cabinet/' + slug + '/'));
    assert.ok(urls.includes(publicRoot + 'docs/studio/project/'));
    assert.ok(urls.includes(publicRoot + 'docs/cabinet/legends-ii/'));
    assert.ok(urls.includes(publicRoot + 'docs/cabinet/electronics/'));
    assert.equal(new Set(urls).size, urls.length);
    assert.ok(urls.includes(publicRoot + 'docs/cabinet/accessories/'));
    assert.ok(urls.includes(publicRoot + 'docs/studio/budget/'));
    assert.ok(urls.includes(publicRoot + 'docs/studio/wiring/'));
    assert.ok(urls.includes(publicRoot + 'docs/studio/artwork/'));
    assert.ok(urls.includes(publicRoot + 'docs/start/share-your-build/'));
    assert.ok(urls.includes(publicRoot + 'docs/build/cnc-and-laser-preparation/'));
    assert.ok(urls.includes(publicRoot + 'docs/build/assembly-plans/'));
    assert.ok(urls.includes(publicRoot + 'docs/cabinet/references/'));
    assert.ok(urls.includes(publicRoot + 'docs/build/board-mounting/'));
    assert.ok(urls.includes(publicRoot + 'docs/build/modular/'));
    assert.ok(urls.every((u) => u.startsWith(publicRoot)));
    for (const url of urls)
      assert.equal((await page.request.get(origin + new URL(url).pathname)).status(), 200, url);
    const llms = await discovery('llms.txt');
    assert.equal(llms.status(), 200);
    assert.ok((await llms.text()).includes(publicRoot + 'examples/fight-stick.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'docs/start/share-your-build/'));
    assert.ok((await llms.text()).includes(publicRoot + 'docs/build/cnc-and-laser-preparation/'));
    const discoveryText = await llms.text();
    for (const slug of [
      'suzo-happ',
      'arcade-button-hole-sizes',
      'joystick-mounting-plates',
      'openstick-community',
      'arcade-kits',
    ]) {
      const url = publicRoot + 'docs/reference/' + slug + '/';
      assert.ok(urls.includes(url), url);
      assert.ok(discoveryText.includes(url), url);
    }
    assert.ok((await llms.text()).includes(publicRoot + 'hardware-catalog.json'));
    const catalog = await discovery('hardware-catalog.json');
    assert.equal(catalog.status(), 200);
    assert.deepEqual((await catalog.json()) as unknown, hardwareCatalog);
    assert.ok(hardwareRequests.has('button-catalog.mjs'));
    assert.ok(hardwareRequests.has('baolian-buttons.mjs'));
    assert.ok(hardwareRequests.has('crown-buttons.mjs'));
    assert.ok(hardwareRequests.has('osc-buttons.mjs'));
    assert.ok(hardwareRequests.has('osc-boards.mjs'));
    assert.ok(!editorRequests.has('osc-layouts.mjs'), 'osc-layouts.mjs must stay lazy-loaded');
    for (const name of [
      'catalog.mjs',
      'ultimarc-profiles.mjs',
      'baolian-levers.mjs',
      'crown-levers.mjs',
      'ist-levers.mjs',
    ])
      assert.ok(!hardwareRequests.has(name), name + ' must not be loaded by the editor');
    const runtimeCatalog = await page.evaluate(
      async (url) => {
        const module: unknown = await import(url);
        if (typeof module !== 'object' || module === null || !('hardwareCatalog' in module))
          throw Error('Missing assembled hardware catalog');
        return module.hardwareCatalog;
      },
      origin + mount + '/hardware/catalog.mjs',
    );
    assert.deepEqual(runtimeCatalog, hardwareCatalog);
    assert.ok(hardwareRequests.has('baolian-levers.mjs'));
    assert.ok((await llms.text()).includes(publicRoot + 'control-deck-catalog.json'));
    const deck = await discovery('control-deck-catalog.json');
    assert.equal(deck.status(), 200);
    assert.deepEqual((await deck.json()) as unknown, controlDeckCatalog);
    assert.ok(urls.includes(publicRoot + 'docs/reference/hardware-profiles/'));
    const schema = await discovery('design.schema.json');
    assert.equal(schema.status(), 200);
    assert.equal(
      record(record(record((await schema.json()) as unknown)['properties'])['version'])['const'],
      1,
    );
    const advancedSchema = await discovery('design-v2.schema.json');
    assert.equal(advancedSchema.status(), 200);
    assert.equal(
      record(record(record((await advancedSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      2,
    );
    const mountingSchema = await discovery('design-v3.schema.json');
    assert.equal(mountingSchema.status(), 200);
    assert.equal(
      record(record(record((await mountingSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      3,
    );
    const pocketSchema = await discovery('design-v4.schema.json');
    assert.equal(pocketSchema.status(), 200);
    assert.equal(
      record(record(record((await pocketSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      4,
    );
    const offsetSchema = await discovery('design-v5.schema.json');
    assert.equal(offsetSchema.status(), 200);
    assert.equal(
      record(record(record((await offsetSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      5,
    );
    const plateSchema = await discovery('design-v6.schema.json');
    assert.equal(plateSchema.status(), 200);
    assert.equal(
      record(record(record((await plateSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      6,
    );
    const artSchema = await discovery('design-v7.schema.json');
    assert.equal(artSchema.status(), 200);
    assert.equal(
      record(record(record((await artSchema.json()) as unknown)['properties'])['version'])['const'],
      7,
    );
    const decalSchema = await discovery('design-v8.schema.json');
    assert.equal(decalSchema.status(), 200);
    assert.equal(
      record(record(record((await decalSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      8,
    );
    const emojiSchema = await discovery('design-v9.schema.json');
    assert.equal(emojiSchema.status(), 200);
    assert.equal(
      record(record(record((await emojiSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      9,
    );
    const imageSchema = await discovery('design-v10.schema.json');
    assert.equal(imageSchema.status(), 200);
    assert.equal(
      record(record(record((await imageSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      10,
    );
    const clearanceSchema = await discovery('design-v11.schema.json');
    assert.equal(clearanceSchema.status(), 200);
    assert.equal(
      record(record(record((await clearanceSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      11,
    );
    const boardSchema = await discovery('design-v12.schema.json');
    assert.equal(boardSchema.status(), 200);
    assert.equal(
      record(record(record((await boardSchema.json()) as unknown)['properties'])['version'])[
        'const'
      ],
      12,
    );
    assert.ok((await llms.text()).includes(publicRoot + 'design-v12.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v11.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v10.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v9.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v8.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v7.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v6.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v5.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v4.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v3.schema.json'));
    assert.ok((await llms.text()).includes(publicRoot + 'design-v2.schema.json'));
    const example = await discovery('examples/fight-stick.json');
    assert.equal(example.status(), 200);
    const model = normalizeDesign((await example.json()) as unknown);
    assert.equal(model.version, 7);
    assert.equal(model.parts.length, 9);
    assert.equal(required(model.groups[0]).members.length, 6);
    await page.locator('#file').setInputFiles({
      name: 'fight-stick.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(model)),
    });
    await page.waitForFunction(() => {
      const raw: unknown = JSON.parse(localStorage.getItem('arcade-planner/design-v7') ?? 'null');
      return (
        typeof raw === 'object' &&
        raw !== null &&
        'groups' in raw &&
        Array.isArray(raw.groups) &&
        raw.groups.length === 1
      );
    });
    assert.equal(await page.locator('#member-count').textContent(), '6 / 9');
    assert.ok((await llms.text()).includes(publicRoot + 'examples/'));
    assert.ok(urls.includes(publicRoot + 'examples/'));
    const previous = await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    assert.ok(previous);
    const verifyEditableCopy = async (source: typeof model) => {
      const edited = structuredClone(source);
      const control = required(edited.parts.find((part) => part.kind === 'button'));
      control.label = 'Custom action';
      await chooseControl(page, control.id);
      await tab(page, 'selected');
      const name = page.locator('#part-name');
      await name.fill(control.label);
      await name.press('Tab');
      const download = page.waitForEvent('download');
      await menu(page, 'File', 'Save JSON');
      const buffer = await readFile(required(await (await download).path()));
      const parse = (json: string) => normalizeDesign(JSON.parse(json) as unknown);
      const current = async () =>
        parse(
          required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))),
        );
      assert.deepEqual(parse(buffer.toString()), edited);
      await page.locator('#undo').click();
      assert.deepEqual(await current(), source);
      await page
        .locator('#file')
        .setInputFiles({ name: 'edited.json', mimeType: 'application/json', buffer });
      await page.waitForFunction(
        (label) => localStorage.getItem('arcade-planner/design-v7')?.includes(label),
        control.label,
      );
      assert.deepEqual(await current(), edited);
      await page.locator('#undo').click();
      assert.deepEqual(await current(), source);
      await page.locator('#redo').click();
      assert.deepEqual(await current(), edited);
      await page.locator('#undo').click();
    };
    await verifyEditableCopy(model);
    const openGallery = async (slug: string) => {
      await followMenuLink('File', 'Browse examples', origin + mount + '/examples/index.html');
      await page.waitForURL(origin + mount + '/examples/index.html');
      assert.equal(await page.locator('article[data-example]').count(), 9);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Gallery must fit the viewport',
      );
      await checkAccessibility(page, 'example gallery');
      assert.equal(
        await page.locator('link[rel=canonical]').getAttribute('href'),
        publicRoot + 'examples/',
      );
      const preview = page.locator('article[data-example="' + slug + '"] img');
      await preview.evaluate(async (element) => {
        if (!(element instanceof HTMLImageElement)) throw Error('Missing showcase image');
        await element.decode();
        if (!element.naturalWidth) throw Error('Showcase image did not load');
      });
      await page
        .locator('article[data-example="' + slug + '"] a')
        .first()
        .click();
      await page.locator('#share-accept').waitFor();
      assert.equal(
        await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
        previous,
      );
    };
    await openGallery('xbox-series-two-player');
    await page.locator('#share-close').click();
    await page.waitForFunction(() => location.hash === '');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [slug, count] of [
      ['xbox-series-two-player', 30],
      ['ps5-two-player', 32],
      ['switch-2-two-player', 36],
    ] as const) {
      const showcase = normalizeDesign(
        (await (await discovery('examples/' + slug + '.json')).json()) as unknown,
      );
      assert.equal(showcase.version, 7);
      assert.equal(showcase.parts.length, count);
      assert.deepEqual(inspectDesign(showcase), []);
      assert.equal(
        await (await discovery('examples/' + slug + '.svg')).text(),
        svgDocument(showcase),
      );
      assert.ok((await llms.text()).includes(publicRoot + 'examples/' + slug + '.json'));
      await openGallery(slug);
      await page.locator('#share-accept').click();
      await page.waitForFunction(() => location.hash === '');
      await page.locator('.component').first().waitFor();
      assert.equal(await page.locator('.component').count(), count);
      assert.deepEqual(
        normalizeDesign(
          JSON.parse(
            required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))),
          ) as unknown,
        ),
        showcase,
      );
      assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 1);
      await verifyEditableCopy(showcase);
      await page.locator('#undo').click();
      assert.equal(
        await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
        previous,
      );
    }
    for (const [slug, count] of [
      ['american-fight-stick', 10],
      ['japanese-fight-stick', 9],
      ['korean-fight-stick', 12],
      ['leverless-fight-stick', 14],
      ['hybrid-fight-stick', 13],
    ] as const) {
      const referenceDesign = normalizeDesign(
        (await (await discovery('examples/' + slug + '.json')).json()) as unknown,
      );
      assert.equal(referenceDesign.version, 7);
      assert.equal(referenceDesign.parts.length, count);
      assert.deepEqual(inspectDesign(referenceDesign), []);
      assert.equal(
        await (await discovery('examples/' + slug + '.svg')).text(),
        svgDocument(referenceDesign),
      );
      assert.ok((await llms.text()).includes(publicRoot + 'examples/' + slug + '.json'));
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const ads = await discovery('ads.txt');
    assert.equal(ads.status(), monetization.adsensePublisherId ? 200 : 404);
    if (monetization.adsensePublisherId)
      assert.equal(
        (await ads.text()).trim(),
        'google.com, ' + monetization.adsensePublisherId.slice(3) + ', DIRECT, f08c47fec0942fa0',
      );
    assert.equal(
      await page.locator('meta[name=google-adsense-account]').count(),
      monetization.adsensePublisherId ? 1 : 0,
    );
    assert.equal((await discovery('ads.txt.example')).status(), 404);
    await followMenuLink('Help', 'Handbook', origin + docs);
    await waitForHandbookSearchReady(page);
    assert.equal(await page.locator('main h1').innerText(), 'Arcade Builders Handbook');
    for (const [name, href] of credits)
      assert.equal(
        await page.locator('main').getByRole('link', { name, exact: true }).getAttribute('href'),
        href,
      );

    const shareLink = page.locator('main').getByRole('link', {
      name: 'Share a design or build',
      exact: true,
    });
    assert.equal(await shareLink.count(), 1);
    await shareLink.click();
    await page.waitForURL(origin + docs + 'start/share-your-build/');
    await waitForHandbookSearchReady(page);
    assert.equal(await page.locator('main h1').innerText(), 'Share a design or build');
    assert.equal(
      await page
        .locator('main')
        .getByRole('link', { name: 'Show and tell', exact: true })
        .getAttribute('href'),
      'https://github.com/zevarix/arcade-builders/discussions/categories/show-and-tell',
    );
    assert.equal(
      await page
        .locator('main')
        .getByRole('link', { name: 'community showcase discussion', exact: true })
        .getAttribute('href'),
      'https://github.com/zevarix/arcade-builders/discussions/41',
    );

    const routes = (await walk(join(output, 'docs')))
      .filter((p) => p.endsWith(sep + 'index.html'))
      .map(
        (p) =>
          docs +
          relative(join(output, 'docs'), p)
            .replace(/index\.html$/, '')
            .split(sep)
            .join('/'),
      );
    assert.equal(routes.length, 54);
    const geometryRoute = docs + 'cabinet/geometry/';
    const geometryImage =
      'A 44-inch top sits over a 40-inch box and 36-inch shell. Each front corner has a 2-inch chamfer.';
    const cornerConstructionImage =
      'Conceptual three-row schematic showing tangent setbacks applied once from the side outline, four 11.25-degree segmented staves with a single-application rabbet end joint, and the four corner construction modes.';
    const artworkDiagram =
      'One sunset spans the cabinet sides and front. The marquee detail shows bleed, trim and safe inset.';
    const accessoriesRoute = docs + 'cabinet/accessories/';
    const planningRoute = docs + 'cabinet/planning/';
    const legendsRoute = docs + 'cabinet/legends-ii/';
    const legendsFigures = [
      [
        'A 52-inch cocktail deck extends 14 inches past each side of a 24-inch body. Two players face inward.',
        'legends-table',
      ],
      [
        'The pinball playfield slopes down 5 inches over 43 inches. The playfield lifts up and the backbox screen pulls forward.',
        'legends-playfield',
      ],
      [
        'Side view of a recessed ledge on Mint arcade and a separate seat and floor pedals on Slipstream seat.',
        'legends-seat',
      ],
      [
        'Four mounting points on the back span 16 inches. A side view shows a 3-inch gap behind the shell and front screen access.',
        'legends-wall',
      ],
      [
        'Two pins 22 inches apart flank a central connector. The upper shell and pedestal share this row 8 inches from the rear.',
        'legends-joint',
      ],
      [
        'A tracking bar sits above the screen. Each player has a separate cable exit and side holster.',
        'legends-aim',
      ],
      [
        'The trackball hand path extends beyond the plate toward the screen. Each spinner has a circular hand path.',
        'legends-rotary',
      ],
    ] as const;
    const legendDoorway =
      'Rolling 32 is 4.5 inches too wide for a 34-inch usable opening. Turned sideways, its 28-inch depth leaves 6 inches across.';
    const legendControls =
      'One player uses two sticks 8 inches apart. Two neighboring drivers each have a 10-inch wheel with 8.5 inches between rims.';
    const legendScreen =
      'At the same scale, the 32-inch display has a narrower active image than the 43-inch display. Both have a 16 to 9 aspect ratio.';
    const assemblyRoute = docs + 'cabinet/assembly/';
    const constructionRoute = docs + 'cabinet/construction/';
    const workshopRoute = docs + 'cabinet/workshop/';
    const jointRoute = docs + 'cabinet/joint-fit/';
    const templatesRoute = docs + 'cabinet/templates/';
    const sequenceRoute = docs + 'cabinet/cut-sequence/';
    const sampleImage =
      'C1 has a 17 by 11 inch inset floor. C2 has an 18 by 12 inch floor under shorter walls.';
    const statesImage =
      'A coin door swings across the player area. A removable top blocks the display lift until taken off.';
    const cornersImage =
      'A square butt shortens the base by three quarters of an inch. A quarter-inch rebate reduces that deduction to half an inch.';
    const engagementImage =
      'Each end of a 30 inch span enters its side by a quarter inch. The blank measures 30½ inches.';
    const penetrationImage =
      'Penetration starts at the receiving face. The pilot and the screw tip each leave a separate amount of stock.';
    const tileImage =
      'Two adjacent tiles overlap. Crosses marked X1 at the top and bottom meet at the same physical locations.';
    const sequenceImage =
      'Two ten-inch squares share a single saw gap after the four margins are removed.';
    const electronicsRoute = docs + 'cabinet/electronics/';
    const wiringRoute = docs + 'studio/wiring/';
    const buildWiringRoute = docs + 'build/wiring/';
    const boardRoute = docs + 'build/board-mounting/';
    const picoImage =
      'The rear Micro-B socket sits between two mounting holes. A 9 mm pin and harness projection extends 2 mm past a 7 mm post.';
    const lengthImage =
      'A switch at (1, 6) and an encoder entry at (4, 2) are 5 inches apart across a 3 by 4 inch offset.';
    const catalogImage =
      'A button model leads to two switch variants. The selected variant links to supplier offers and a private build record.';
    const disconnectImage =
      'Each removable stick keeps its switch returns inside the shell and has its own USB cable to the shared hub.';
    const boardOrientationImage =
      'Brook Gen-5 front and underside with J9 pin 1 at Up, J9 pins 19 and 20 at +5 V, and J4 pin 1 at TP.';
    const electronicsImage =
      'One USB hub feeds two removable sticks. Port 1 reaches Encoder A through the Player 1 plug. Port 2 reaches Encoder B through the Player 2 plug.';
    const harnessImage =
      'Each LP switch has a signal and return to its own Pico. Each board has a separate USB data cable.';
    const guideImage =
      'The left and right sides flank the base. Dashes indicate where the separated parts meet.';
    const railImage =
      'The 37-inch rail spans the inside faces. Its lower rear corner sits 6 inches forward and 8 inches up.';
    const braceImage =
      'A brace rises 8 inches over a 6-inch run. The 10-inch length joins the centers of the two ends. A block rests on a base rail.';
    const surroundImage =
      'A header and sill cap two shorter stiles. A half-inch gap surrounds the 10 by 12 inch opening.';
    const panelImage =
      'A horizontal dado starts one inch from the rear. A quarter inch recess leaves half an inch of stock.';
    const budgetRoute = docs + 'studio/budget/';
    const procurementImage =
      'After stock and orders, one four-pack covers the last button. Compare delivered costs and keep order details private.';
    const projectGuide = docs + 'studio/project/';
    const requiredText = new Map<string, string[]>([
      [
        workshopRoute,
        [
          'Build qualification',
          'Download fit sheet',
          'Record observation',
          'Download workshop JSON',
          'Record replacement',
          'Discard draft',
          'Bench report',
          'P01-R1',
          'Open JSON',
          'Review excluded panels',
          'Missing measurements',
          'Panel decisions',
          'Compare sheet sizes and grain',
          'Checks by operating state',
          'Freestanding display',
          'Shop packet ZIP',
          '05-machining.html',
          '06-scrap-samples.pdf',
          'First build',
          'Review hardware and measurements',
          'Compare an earlier revision',
          'Carry and recheck',
          'Private handoff note',
          'Shared receiver and supports',
          '17 × 11 inch floor',
          '18 × 12 inch floor',
          '2.75 inches',
          'Download sample PDF',
          '1 inch (25.4 mm)',
          'Fits sample',
          'Download machining schedule',
          'Save on device',
          '59½ × 95½ inches',
          'proof.pdf',
        ],
      ],
      [
        jointRoute,
        [
          'Joints & screws',
          'Corner cuts',
          'Previous panel through',
          'Manual pilot review',
          '¾ − ¼ = ½ inch',
          'Mating panel',
          'End clearance',
          '30.5625 inches',
          'Check fasteners',
          'Head seat to tip',
          'Pilot into target',
          'Projecting tip',
          'Short pilot',
        ],
      ],
      [
        templatesRoute,
        [
          'Test one tile',
          '1 inch (25.4 mm)',
          'Download 1:1 PDF',
          '4 columns × 10 rows',
          'Reverse for transfer',
          'Dock · shelf plan',
        ],
      ],
      [
        sequenceRoute,
        [
          'Cuts & labels',
          'Next cut',
          'Show full precision',
          'S1-R1',
          '20⅛ inches',
          'Both labels point to cut 5',
          'Save cut sequence',
          'Save part labels',
          'Separate stock',
        ],
      ],
      [
        projectGuide,
        [
          'Project Studio',
          'Download full backup ZIP',
          'Preview ZIP or JSON',
          'Open project',
          '12 changes',
          'original image metadata',
          'Compare current controller',
          'Apply revision',
          'Isolate selected part',
          'Save replacement note',
          '10 buttons',
          'one pack left',
          'Download missing items',
          'partial receipt',
          'Frozen order terms',
          'Private order list',
          'Add service entry',
          'Evidence and workshop records',
          'Download documentation ZIP',
          'index.html',
          'Omissions',
        ],
      ],
      [
        docs + 'reference/privacy/',
        [
          'Default shared exports stay private-free',
          'Private order list',
          'Full backup ZIP',
          'neutralize spreadsheet formula prefixes',
        ],
      ],
      [
        docs + 'reference/arcade-kits/',
        [
          'Kit credits and SKU verification in Procurement Studio',
          'Matched included components credit once',
          'Unknown kit contents give zero credit',
          'Exact SKU, options and seller verification',
        ],
      ],
      [
        geometryRoute,
        [
          'Box footprint',
          'Top panel',
          '4 inches per side',
          '612 square inches',
          'Mirror edits',
          '50.8 mm',
          'Cancel stroke',
          'Cabinet edit history',
          'Restore generated outline',
          'Export SVG',
          'support and restraint',
        ],
      ],
      [
        legendsRoute,
        [
          'Cabinet Legends II',
          'Family details',
          'Edit cabinet controls',
          'Include current controller',
          'Crosscurrents',
          '14 inches on each side',
          '2 inches to the shell',
          'Gravity lane',
          '6.63°',
          '8-inch upward',
          '9-inch forward',
          'Mint arcade',
          '31 inches',
          '3-inch and 5-inch',
          'Slipstream seat',
          '18 inches',
          '3.25 inches',
          'Wall ribbon',
          '16 inches',
          '1-inch shortage',
          'cannot infer a load rating',
          'Lift-off duo',
          '56.5 inches',
          '22 inches apart',
          '8 inches from the rear',
          'Beacon pair',
          '48 inches beyond the base',
          'four warnings stay visible',
          'minimum distance',
          'Long roll',
          '1.5 inches',
          'Counterspin',
          '1.75-inch radius',
          'Export cabinet JSON',
          'Open cabinet JSON',
          'version 12',
        ],
      ],
      [
        electronicsRoute,
        [
          'Draft from cabinet',
          'Auto wiring',
          'Service loop per routed cable',
          'Apply proposals',
          'port 1 → Player 1 plug → Encoder A',
          'port 2 → Player 2 plug → Encoder B',
          'Trace in cabinet',
          'Show in Wiring',
          'protected branch',
          '2 through 7',
          '9-inch estimate',
          'Service loop',
          'Measured cut',
          'actual airflow',
          'Save guide',
          'version 9',
          'Include budget prices and notes',
        ],
      ],
      [
        constructionRoute,
        [
          'Add cross rail',
          'Suggest framing',
          'Apply framing',
          '10 inches',
          '13.5 inches',
          'Frame an opening',
          'Quantity per piece',
          'flat-bottomed slot',
          'version 11',
          '37 inches',
          'Dry-fit the supports',
          '0.50 inches',
          'Panel DXF ZIP',
          'BLIND_6_35',
          'Set stock',
        ],
      ],
      [
        assemblyRoute,
        [
          'Step position',
          'Wiring harness',
          'Ground chain',
          'GP10',
          'USB & devices',
          'Stock & BOM',
          'Inspect part',
          'Save printable guide',
          'Service and reassembly',
        ],
      ],
      [
        docs + 'build/hardware/',
        [
          '81.32 mm',
          '6.35 mm',
          '12 mm',
          'blind depth',
          'brook-gen5-full',
          'brook-gen5w-full',
          'american-fight-stick',
          'hybrid-fight-stick',
          'Builder Measurements',
          'Private Quotes',
        ],
      ],
      [
        docs + 'build/panel-and-mounting/',
        [
          'Hardware machining',
          'Compare hardware',
          'original underside',
          '0.125 in beyond the floor',
          'Update panel',
          '1.22 in square',
          '0.0475 in',
          '45 degrees',
          '3 to 32',
          '0.4944 in²',
          'Flat face inner diameter',
          'Edit player deck machining',
          'Seimitsu PS-14-DN',
        ],
      ],
      [
        docs + 'build/cnc-and-laser-preparation/',
        [
          '(3, 8)',
          '(76.2, 203.2)',
          'front-left origin',
          '101.6 mm',
          'View cross section',
          '0.50 inches',
          'Save section HTML',
        ],
      ],
      [
        docs + 'cabinet/references/',
        [
          '100 mm',
          '98 mm',
          '3/4 inch',
          'front door',
          'Use PDF side spans',
          'Print check',
          'Measured side profile',
          'Base depth',
          'Profile depth',
        ],
      ],
      [
        boardRoute,
        [
          '96.30',
          '55 × 24',
          '30 mm',
          'Revert',
          'standoff',
          'Pico H',
          '11.4 × 47 mm',
          'Micro-B',
          '17.78 mm',
          '9 mm',
          '7 mm',
          '96.01 × 45.01 mm',
          '40.64 × 40.64 mm',
          '87.71 × 36.96 mm',
          '3.30 mm',
          'gen-5-layout.png',
          'brook-gen5-full',
          'bore: null',
          'headerRise',
          'breakoutRise',
          'accessoryClearance',
          'bounds: null',
          'solder-pads-only',
          'USB Micro-B',
          '1800 mAh',
          '41 mm',
          'never leak into CAD DXF',
        ],
      ],
      [docs + 'build/modular/', ['Verify the posts before ordering', '112.987']],
      [
        docs + 'build/testing/',
        ['Start live test', 'Pair P1', 'Check both players', 'Stop and clear', 'Manual check'],
      ],
      [
        buildWiringRoute,
        [
          'Guided wiring',
          'Mark installed',
          'Save checklist',
          'GPIO Pin Mapping',
          'physical pin 4',
          'solder-pads-only',
          'USB-A to USB Micro-B',
          'J9 pins 1 and 2 are Up and Down',
          'J9 pins 19 and 20 carry +5 V',
          'J4 pin 1 is TP',
          'FA-USA-WIRE-BUNDLE',
          '2–3 mm',
          'D449-V3AA',
          'Brook Fighting Board Cable',
          'FA-UFB20PIN-HARNESS',
          'Seimitsu',
          'lever-only',
          '4-pin JST PH',
          '19 documented digital signal inputs',
          'Windows or macOS with Google Chrome',
        ],
      ],
      [
        wiringRoute,
        [
          'Preview Auto-wire',
          'Controller Studio',
          'Confirm same board',
          'Unlink board',
          'Save connector',
          'Chain returns on common ground',
          '21 leads per stick',
          '42 leads',
          'Lock from Auto-wire',
          '6-inch estimate',
          'Return via',
          '11.5 inches',
          'same encoder',
          'Printed wire numbers',
          '16 directional signals',
          'Move Up',
          'Fire Up',
          'Unsupported interface',
          'Detachable harness boundaries',
          'Encoder replacement impact',
          'Print cuts and labels',
          'Paired labels',
          'Unresolved',
          'External interface',
          'brook-gen5-full',
          'brook-gen5-mini',
          'brook-gen5x-full',
          'brook-gen5w-full',
          'solder-pads-only',
          '19 digital inputs',
          'USB Micro-B',
          'fa-187-to-5pin-lever-adapter',
          'Neutrik NAUSB-W',
          'counted once',
          'cross-player ground',
        ],
      ],
      [
        docs + 'cabinet/players/',
        [
          '28.75 inches',
          '37.75 inches',
          '56.5 inches',
          'Knee depth',
          'Artwork badge',
          'Twin sticks',
          'Steering',
        ],
      ],
      [
        docs + 'cabinet/motion/',
        ['3.5 inches', '20 inches', '14.09 inches', 'Verify on a physical mock-up'],
      ],
      [
        docs + 'cabinet/plans/',
        [
          'cabinet-plan.html',
          'Sheet layout',
          'Saw kerf',
          'Save printable layout',
          'Record trial',
          'Save trial JSON',
          'Private ZIP',
          'Needs review',
          'Save editable cabinet JSON',
          '24 inches',
          '12.0934 inches',
          '7.125°',
          'SHA-256',
          'Physical inspection',
        ],
      ],
      [
        docs + 'cabinet/display-and-ventilation/',
        [
          'Plan a rear TV stand for an open pedestal',
          'Display support',
          'Cabinet-mounted',
          'Freestanding target',
          'Separate floor stand',
          'Pedestal-attached upright',
          'Independent rear floor stand',
          'room floor datum',
          'Z = −4 inches',
          'Z = −3.25 inches',
          'Y = −11.5 inches',
          'non-structural cable shroud',
          'Pedestal-attached rear upright',
          'Z ≥ 0',
          'Single lift with cabinet supports',
          'attachBottom = 12 inches',
          '60 inches above the room floor',
          'not fabrication drawings',
          'back panel DXF is withheld',
        ],
      ],
      [
        docs + 'reference/sources/',
        [
          'Play Mechanix',
          'MC-1.10-5.26.21',
          '71.70 × 67.79 × 116.71 in',
          'W × D × H',
          'different mounting details',
          'without establishing a load-bearing connection',
          'paired uprights, tube joiners, welded supports and cross tubes',
        ],
      ],
    ]);
    const accessoryFigures = [
      [
        'Top view of a caster showing the pivot, axle, wheel sweep, pedal and extra space to reach the brake.',
        'wheel-sweep',
      ],
      [
        'A center strip through an access cover shows one inch of overlap on each side. Below, a side section shows outward travel to the face.',
        'access-cover-fit',
      ],
      [
        'Two front caster centers follow the moving base edge. The side view labels loaded height, inset and lift.',
        'caster-height',
      ],
      [
        'Front and side views distinguish the coin door frame, opening, four hole centers, mechanism, cash box and cable space.',
        'coin-door-depth',
      ],
      [
        'A rear edge follows a rounded corner after a two-inch gap. A separate section shows slot width, depth and center from the outside face.',
        'trim-path-slot',
      ],
    ] as const;
    const figuresByRoute = new Map<string, readonly (readonly [string, string])[]>([
      [
        docs + 'build/hardware/',
        [
          [
            'The rear insert is left of the center and above it. Its blind bore starts at the underside.',
            'deck-inserts',
          ],
          [catalogImage, 'catalog-identity-flow'],
        ],
      ],
      [
        docs + 'build/cnc-and-laser-preparation/',
        [
          [
            'A hole three inches from the left and four from the rear is eight inches from the front datum.',
            'inspection-datum',
          ],
          [
            'Through opening and underside recess in plan and section. The recess leaves 0.50 inches of material beside the hole.',
            'panel-cut-section',
          ],
        ],
      ],
      [
        docs + 'cabinet/references/',
        [
          [
            'Two independent scale marks flank the sheet. The door opening is measured inside its frame.',
            'references-check',
          ],
          [
            'Corner relief extends past the straight walls. Measure the width between those walls across the middle.',
            'reference-opening',
          ],
        ],
      ],
      [
        boardRoute,
        [
          [
            'A board turns clockwise. Its right socket now faces the player. The plug and cable need two separate spaces.',
            'board-port-path',
          ],
          [picoImage, 'pico-placement'],
          [
            'Pin rise starts at the PCB underside. Raising the header increases rise and shortens the projecting tail.',
            'board-header-stack',
          ],
        ],
      ],
      [
        docs + 'build/modular/',
        [['Rear-left datum, split lid and connector on a modular case', 'modular-datum']],
      ],
      [electronicsRoute, [[electronicsImage, 'electronics-flow']]],
      [
        geometryRoute,
        [
          [geometryImage, 'geometry-studio'],
          [cornerConstructionImage, 'corner-construction-setbacks'],
        ],
      ],
      [
        workshopRoute,
        [
          [statesImage, 'workshop-states'],
          [sampleImage, 'workshop-sample'],
        ],
      ],
      [
        jointRoute,
        [
          [engagementImage, 'ready-engagement'],
          [cornersImage, 'workshop-corners'],
          [penetrationImage, 'ready-penetration'],
        ],
      ],
      [templatesRoute, [[tileImage, 'workshop-tiles']]],
      [sequenceRoute, [[sequenceImage, 'cut-sequence']]],
      [
        assemblyRoute,
        [
          [guideImage, 'assembly-guide'],
          [harnessImage, 'assembly-harness'],
        ],
      ],
      [
        constructionRoute,
        [
          [braceImage, 'cabinet-side-brace'],
          [surroundImage, 'cabinet-opening-frame'],
          [railImage, 'cabinet-cross-rail'],
          [panelImage, 'cabinet-dado'],
        ],
      ],
      [accessoriesRoute, accessoryFigures],
      [
        wiringRoute,
        [
          [lengthImage, 'auto-wire-length'],
          [
            'Conceptual three-row schematic showing Move and Fire stick mappings to distinct GP2040-CE inputs alongside unsupported specialty interface holds, independent Player 1 and Player 2 detachable harness boundaries separating Incomplete from Mismatched states, and wire-ID reconciliation across 3D traces, labels, cut list and Budget.',
            'auto-wire-harness-boundaries',
          ],
          [disconnectImage, 'removable-stick-disconnect'],
          [
            'The player edge stays below the controls. A signal crosses the dashed return without a dot, while two ground leads meet at a dot.',
            'wiring-bench',
          ],
        ],
      ],
      [
        buildWiringRoute,
        [
          ['Original normally-open switch wiring example', 'switch-wiring'],
          [boardOrientationImage, 'board-orientation-pins'],
        ],
      ],
      [budgetRoute, [[procurementImage, 'procurement-basket-reconciliation']]],
      [
        docs + 'cabinet/players/',
        [
          [
            'A 19 inch bartop rests on a counter, with the playing edge measured from the floor.',
            'bartop-datum',
          ],
          [
            'Two independent player stations with shoulder positions, approach zones and control reach.',
            'station-approach',
          ],
        ],
      ],
      [
        docs + 'cabinet/motion/',
        [
          [
            'A closed case has 3.5 inches from the ledge to the screen face before the deck and controls.',
            'lid-travel',
          ],
          [
            'A lift moves 20 inches. An offset screen corner swings farther left between stops than at either endpoint.',
            'screen-travel',
          ],
        ],
      ],
      [
        docs + 'cabinet/plans/',
        [
          [
            'A 22 inch support and 2 inch feet raise the shell base to 24 inches. The ledge drops from 36 to 34.5 inches above the floor.',
            'cabinet-plan-heights',
          ],
          [
            'Two blanks share a sheet with a margin around the edges and one saw kerf between them.',
            'sheet-layout',
          ],
        ],
      ],
      [
        docs + 'studio/workspace/',
        [
          [
            'Front view with illustrative and referenced raised button dimensions above the panel',
            'raised-controls',
          ],
          [
            'A lid pivots from closed to 45 degrees and then upright while the case and rear hinge stay in place',
            'studio-lid-travel',
          ],
        ],
      ],
      [
        docs + 'studio/artwork/',
        [
          [artworkDiagram, 'artwork-sheet'],
          [
            'Stepped front return artwork development, corner closure hold rules, selective proof invalidation and tiled registration marks',
            'artwork-seams-proofs',
          ],
        ],
      ],
      [
        docs + 'studio/saving-and-exporting/',
        [
          [
            'Side reference showing a 12-inch sloped panel, 1-inch drop, 0.75-inch normal thickness and independent 14-inch case depth',
            'enclosure-slope',
          ],
          [
            'Top, front, side and underside reference projections of the same measured rectangular enclosure',
            'enclosure-views',
          ],
        ],
      ],
      [
        docs + 'build/panel-and-mounting/',
        [
          [
            'Both depths start at the original underside. A 0.375 in blind hole reaches 0.125 in past a 0.25 in pocket floor.',
            'machining-depth',
          ],
          [
            'Three-step flow from a rotated player station layout through section and clearance checks to reconciled DXF and HTML schedules',
            'station-machining-flow',
          ],
          [
            'Measured layer section distinguishing nominal total thickness and a recessed local clamp path',
            'enclosure-layer-section',
          ],
          [
            'A spacer between the pocket floor and the retainer adds to the clamped stack while the web stays unchanged.',
            'pocket-spacer',
          ],
          [
            'A square contact area lies inside a round recess while a wider rectangle crosses its edge',
            'enclosure-clamp-area',
          ],
          [
            'A centered retainer has room in a round pocket until the pocket shifts toward one side',
            'recess-retainer-gap',
          ],
          [
            'A square crosses the offset pocket at zero degrees. Turning it 45 degrees leaves a narrow gap.',
            'retainer-outline',
          ],
          [
            'A square face surrounds a round relief. The larger panel opening reduces the supported area.',
            'pocket-face',
          ],
          [
            'The bearing ring sits on the pocket floor. A larger opening removes the inner part of that contact area.',
            'pocket-bearing',
          ],
          [
            'A cutter clears the pocket width but misses the inside corner. A section shows depth and extra tip projection from the underside.',
            'pocket-cutter',
          ],
        ],
      ],
      [
        docs + 'build/assembly-plans/',
        [
          [
            'A sloped slab in side view with the underside center of one opening closer to the rear than its top center',
            'assembly-plan-datums',
          ],
        ],
      ],
      [
        docs + 'build/enclosure/',
        [
          [
            'Side reference separating occupied equipment, required-empty clearance, and hard support versus a compressible pad',
            'enclosure-installed-space',
          ],
          [
            'An eight-inch hinged lid clears a cabinet lip at 0 and 90 degrees but strikes it near 45 degrees',
            'enclosure-service-sweep',
          ],
          [
            'A diagonal lift carries an attached part through a fixed stop halfway between its starting and ending positions',
            'enclosure-removal',
          ],
        ],
      ],
      [legendsRoute, legendsFigures],
      [
        planningRoute,
        [
          [legendDoorway, 'legend-doorway'],
          [legendControls, 'legend-controls'],
          [legendScreen, 'legend-screens'],
          [
            'A 22 inch base sits on 4 inch casters. The deck projects 6 inches past the vertical door, putting the front edge 34.5 inches above the floor.',
            'rolling-upright',
          ],
          [
            'A 12 inch horizontal run drops 1.5 inches toward the player, giving a pitched mount of 7.13 degrees',
            'controller-pitch',
          ],
          [
            'On a ledge that falls toward the player a normal lift moves forward while a vertical lift stays above the same floor point',
            'mount-lift',
          ],
          [
            'Side view of an upright cabinet with the rear door open and the deck projecting beyond the front foot.',
            'cabinet-section',
          ],
          [
            'Front view of a cabinet centered in a doorway with the smallest gaps at the edges of the deck.',
            'cabinet-passage',
          ],
        ],
      ],
      [
        docs + 'cabinet/modular-controls/',
        [
          [
            'Two sticks clear each other when seated, but a front rail blocks straight removal of the left stick',
            'dock-path',
          ],
          [
            'Two 18 inch cases fit a 38 inch opening. Widening the right copy to 20 inches at the same origin puts it 1.5 inches past the edge.',
            'dock-copy',
          ],
          [
            'Conceptual three-row schematic showing Fighting, Move and Fire Twin-stick, and gated Racing wheel and pedal configurations on one shared receiver, eight pre-apply swap clearance and access checks separating blocking conflicts from unknown measurements, and lossless Fight to Twin-stick to Fight changeover with shared-once purchase reconciliation.',
            'modular-changeover-flow',
          ],
        ],
      ],
      [
        docs + 'reference/arcade-button-hole-sizes/',
        [
          [
            'Section of a KS 30 example showing 28.3 mm from the seat to the tab tips, including 3 mm of panel and 25.3 mm below it',
            'button-terminal-depth',
          ],
        ],
      ],
      [
        docs + 'reference/joystick-mounting-plates/',
        [
          [
            'A 2 mm plate changes the distance to the same lower reference line from 57.7 mm below the plate to 59.7 mm from its top',
            'joystick-plate-depth',
          ],
        ],
      ],
      [
        docs + 'cabinet/display-and-ventilation/',
        [
          [
            'A display tilted 10 degrees toward the rear with a mounting datum behind its face and an arrow showing the bezel pulling toward the player',
            'display-tilt',
          ],
          [
            'Side and rear schematic of an open pedestal with a rear floor stand on the room floor datum, setback, posts, VESA bracket and cable cover.',
            'open-pedestal-floor-stand',
          ],
          [
            'Side and rear schematic of an open pedestal with a rear upright bolted at Z >= 0, lifting once with casters, with VESA bracket and cover.',
            'open-pedestal-attached-upright',
          ],
        ],
      ],
      [
        docs + 'reference/suzo-happ/',
        [
          [
            'Joystick with plate width measured edge to edge and overall height measured from the grip to the bottom of the assembly',
            'suzo-happ-joystick',
          ],
          [
            'Mounted pushbutton with the bezel overlapping the panel opening, a retaining nut below the panel and a switch underneath',
            'suzo-happ-button',
          ],
          [
            'Trackball in section with a ball projecting through a separate mounting plate and a wider housing under the panel',
            'suzo-happ-trackball',
          ],
        ],
      ],
    ]);
    const seen = new Set<string>();
    const anchors = new Set<string>();
    const sectionLinks = new Map<string, string>();
    for (const route of routes) {
      const response = await page.goto(origin + route);
      await waitForHandbookSearchReady(page);
      assert.equal(required(response).status(), 200, route);
      if (route === docs + 'studio/components/') {
        const save = page
          .locator('main tr')
          .filter({ hasText: 'Save design JSON (desktop)' })
          .locator('kbd');
        assert.deepEqual(await save.allTextContents(), ['Ctrl', '⌘ Command', 'S']);
        assert.equal(
          await save.first().evaluate((e) => getComputedStyle(e).borderBottomWidth),
          '2px',
        );
      }
      const h1 = page.locator('main h1');
      assert.equal(await h1.count(), 1, route);
      const icon = required(await page.locator('link[rel~="icon"]').getAttribute('href'));
      const iconResponse = await page.request.get(new URL(icon, page.url()).href);
      assert.equal(iconResponse.status(), 200, route + ' favicon');
      assert.match(iconResponse.headers()['content-type'] ?? '', /image\/png/);
      assert.equal(
        await page.locator('link[rel=canonical]').getAttribute('href'),
        'https://' + (mount ? 'zevarix.github.io' : 'arcade.builders') + route,
      );
      assert.ok(
        required(await page.locator('meta[name=description]').getAttribute('content')).trim(),
      );
      assert.equal(
        await page.locator('meta[property="og:image"]').getAttribute('content'),
        publicRoot + 'brand/social-preview.jpg',
      );
      assert.equal(
        await page.locator('ins.adsbygoogle, script[src*="googlesyndication"]').count(),
        0,
      );
      const eligible = /\/docs\/(build|cabinet)\//.test(route);
      assert.equal(
        await page.locator('.article-sponsor').count(),
        eligible && monetization.sponsor ? 1 : 0,
        route,
      );
      if (eligible && monetization.sponsor) {
        const placement = page.locator('.article-sponsor');
        assert.equal(await placement.getAttribute('aria-label'), 'Advertisement');
        assert.equal(
          await placement.locator('a').getAttribute('rel'),
          'sponsored noopener noreferrer',
        );
        assert.equal(await placement.locator('a').getAttribute('href'), monetization.sponsor.url);
        assert.equal(
          await placement.evaluate((e) =>
            e.previousElementSibling?.classList.contains('sl-markdown-content'),
          ),
          true,
        );
        await page.emulateMedia({ media: 'print' });
        assert.equal(await placement.isVisible(), false);
        await page.emulateMedia({ media: 'screen' });
      }

      for (const id of await page
        .locator('[id]')
        .evaluateAll((nodes) => nodes.map((node) => node.id)))
        anchors.add(route + '#' + id);
      const refs = await page
        .locator('main a[href], nav a[href], header a[href]')
        .evaluateAll((els) => els.filter((e) => e instanceof HTMLAnchorElement).map((e) => e.href));
      for (const href of refs) {
        const target = new URL(href);
        if (target.origin !== origin) continue;
        if (target.pathname.startsWith(mount + '/')) seen.add(target.pathname);
        if (target.pathname.startsWith(docs) && target.hash)
          sectionLinks.set(target.pathname + decodeURIComponent(target.hash), route);
      }
      // Below-fold figures use native lazy loading. Bring each into view before
      // checking its actual decoded image, without changing its loading policy.
      for (const image of await page.locator('main img').all()) {
        await image.scrollIntoViewIfNeeded();
        const src = required(await image.getAttribute('src'));
        const url = new URL(src, page.url()).href;
        await page.waitForFunction(
          (url) =>
            Array.from(document.images).some(
              (img) => img.src === url && img.complete && img.naturalWidth > 0,
            ),
          url,
          { timeout: 15000 },
        );
        await image.evaluate(async (img) => {
          if (!(img instanceof HTMLImageElement)) throw Error('Expected handbook image.');
          await img.decode();
        });
      }
      const figures = figuresByRoute.get(route) ?? [];
      if (route === docs + 'reference/suzo-happ/') {
        const catalog = 'https://archive.org/details/suzo-happ-2007-2008-amusement-catalog';
        for (const scan of [143, 144, 150, 151, 152, 155, 156])
          assert.equal(
            await page.locator(`main a[href="${catalog}/page/n${scan}/mode/1up"]`).count(),
            1,
          );
        for (const [number, part] of [
          ['56-5600-10', '2¼ in assembly'],
          ['55-0203-00', '2¼ in black kit'],
          ['56-0300-10', '3 in assembly'],
          ['55-1101-00', '3 in black kit'],
        ] as const) {
          const row = page.locator('main tr').filter({ hasText: number });
          assert.deepEqual(await row.locator('td').allTextContents(), [number, part]);
        }
      }
      for (const [name, asset] of figures) {
        const figure = page.getByRole('img', { name, exact: true });
        assert.equal(await figure.count(), 1, route + ' illustrated reference');
        const src = required(await figure.getAttribute('src'));
        const url = new URL(src, page.url());
        assert.equal(url.origin, origin);
        assert.ok(
          url.pathname.startsWith(docs + '_astro/') && url.pathname.includes(required(asset)),
        );
        const svg = await page.request.get(url.href);
        assert.equal(svg.status(), 200);
        assert.match(svg.headers()['content-type'] ?? '', /image\/svg\+xml/);
        assert.ok(
          await figure.evaluate(
            (image) => image instanceof HTMLImageElement && image.naturalWidth > 0,
          ),
        );
      }
      const fitGuide = [
        'arcade-button-hole-sizes',
        'joystick-mounting-plates',
        'arcade-kits',
        'suzo-happ',
        'sources',
      ].some((slug) => route === docs + 'reference/' + slug + '/');
      const budgetGuide = route === docs + 'studio/budget/';
      if (figures.length || fitGuide || budgetGuide || requiredText.has(route)) {
        const viewport = required(page.viewportSize());
        await page.setViewportSize({ width: 320, height: 844 });
        if (budgetGuide) {
          const guide = await page.locator('main').innerText();
          for (const detail of [
            '$36 build value',
            '$24 to buy',
            '$2 of filament',
            'one $20 spool',
            'Include budget prices and notes',
            'Hookup wire · estimate',
            'Wire terminations · allowance',
            'Harness connectors · allowance',
            'Arcade kits',
            'display:stand-floor',
            'display:stand-upright',
            'shop:part:V2*',
            'Compare shopping plans and reconcile baskets',
            'Zero remaining packs to buy',
            '$12.45 delivered',
            '$17.50 delivered',
            'Shared design export (default)',
            'Private order list (explicit opt-in)',
          ])
            assert.ok(guide.includes(detail), detail + ' missing from the budget guide');
          await checkAccessibility(page, 'Build budget mobile');
        }
        if (route === docs + 'cabinet/display-and-ventilation/') {
          await checkAccessibility(page, 'Display and rear TV stand mobile');
        }
        if (fitGuide) {
          const overflow = await page
            .locator('main table')
            .evaluateAll((tables) =>
              tables
                .filter((table) => table.scrollWidth > table.clientWidth + 1)
                .map((table) => table.querySelector('thead')?.textContent),
            );
          assert.deepEqual(overflow, [], route + ' should show all columns at 320px');
        }
        if (route === docs + 'reference/suzo-happ/') {
          const wrapped = await page
            .locator('main td code')
            .evaluateAll((codes) =>
              codes
                .filter((code) => code.getClientRects().length > 1)
                .map((code) => code.textContent),
            );
          assert.deepEqual(wrapped, [], 'Keep each catalog number readable on one line');
          await checkAccessibility(page, 'Suzo-Happ parts guide mobile');
        }
        for (const [name] of figures) {
          const figure = page.getByRole('img', { name, exact: true });
          const box = required(await figure.boundingBox());
          assert.ok(
            box.width > 0 && box.x >= 0 && box.x + box.width <= 321,
            route + ' narrow figure',
          );
        }
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        const artworkGuide = route === docs + 'studio/artwork/';
        const guideNotes = requiredText.get(route);
        if (guideNotes || artworkGuide || route === planningRoute || route === accessoriesRoute) {
          const hidden = await page.addStyleTag({
            content: 'main img { display: none !important }',
          });
          const text = await page.locator('main').innerText();
          const details =
            guideNotes ??
            (artworkGuide
              ? [
                  '37.75 × 8.75 inches',
                  '36.5 × 7.5 inches',
                  'Download print ZIP',
                  'Download shareable ZIP',
                  'safe inset',
                  'visible picture',
                ]
              : route === accessoriesRoute
                ? [
                    '12 × 15 inch faceplate',
                    '10 × 13 inch opening',
                    '12 inches inside',
                    '2 inches for the cable',
                    '16 inches straight',
                    '1.5708 inches',
                    'two 10 inch pieces',
                    'Request measured slot',
                    '0.34375 inch',
                    'cabinet-parts.html',
                    'Locking casters',
                    'Wheel and swivel lock',
                    '15.8157 inches',
                    '3.75 inches',
                    '2.062 inches',
                    '3.623 inches',
                    '0.375 inch',
                    '1.25 inches',
                  ]
                : [
                    '51 editable designs',
                    'Cabinet Legends II',
                    'Include current controller',
                    'Twin dock',
                    'Add to comparison',
                    '4.5 inches short',
                    '6 inches left across',
                    'Carry doorway to Review',
                    'Dock compact 32',
                    'Dock wide 43',
                    'Home fighter 42',
                    'Home solo 17',
                    '0.25 inch per side',
                    'Arena duo',
                    '8 inches apart',
                    'Triple apex',
                    '18.5 inches',
                    '8.5 inches',
                    'Rim diameter',
                    '27.89 inches',
                    '37.48 inches',
                    '0.48 inches',
                    'Test cooling with the door closed',
                    'entire 90-degree swing',
                    'front edge of the front foot',
                    '32-inch deck from the 36-inch clear opening',
                    'Reserve 1 inch on each side',
                    '2 inches left in total',
                  ]);
          for (const detail of details)
            assert.ok(text.includes(detail), detail + ' should be readable without images');
          await hidden.evaluate((style) => {
            if (style instanceof HTMLElement) style.remove();
          });
        }
        await page.setViewportSize(viewport);
      }
    }
    for (const [target, from] of sectionLinks)
      assert.ok(anchors.has(target), 'Missing handbook section ' + target + ' linked from ' + from);
    for (const path of seen) {
      const response = await page.request.get(origin + path);
      assert.equal(response.status(), 200, path);
    }

    await page.goto(origin + docs);

    await waitForHandbookSearchReady(page);
    const header = page.locator('header.header');
    const desktopBuilder = header.locator('.social-icons .builder-return');
    const github = header.locator('.repository-link');
    assert.equal(await desktopBuilder.getAttribute('href'), mount + '/');
    assert.equal(await github.getAttribute('href'), 'https://github.com/zevarix/arcade-builders');
    assert.ok(required(await github.locator('svg').boundingBox()).width >= 26);
    for (const width of [320, 390, 800, 1024, 1201, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const fits = await header.locator('.site-title span').evaluate((title) => {
        const bounds = title.getBoundingClientRect();
        const bar = title.closest('header')?.getBoundingClientRect();
        return (
          bar !== undefined &&
          title.clientWidth > 0 &&
          title.scrollWidth <= title.clientWidth + 1 &&
          bounds.top >= bar.top - 1 &&
          bounds.bottom <= bar.bottom + 1
        );
      });
      assert.ok(fits, 'Clipped handbook name at ' + width);
    }
    for (const width of [1440, 1024, 800]) {
      await page.setViewportSize({ width, height: 900 });
      for (const action of [
        desktopBuilder,
        github,
        header.locator('[data-handbook-mode-control]'),
      ]) {
        const b = required(await action.boundingBox());
        assert.ok(
          b.x >= 0 && b.x + b.width <= width + 1,
          'Header action outside viewport at ' + width,
        );
      }
      assert.ok(required(await desktopBuilder.boundingBox()).height >= 44);
    }
    await desktopBuilder.click();
    await page.waitForURL(origin + mount + '/');
    await page.locator('.component').first().waitFor();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(origin + docs);
    await waitForHandbookSearchReady(page);
    const appearance = page.locator('header [data-handbook-mode-control]');
    const buttons = appearance.locator('button[data-mode]');
    const choose = (mode: 'light' | 'dark') =>
      appearance.locator('button[data-mode="' + mode + '"]');
    async function assertTheme(mode: 'light' | 'dark'): Promise<void> {
      await page.waitForFunction((expected) => {
        const controls = Array.from(document.querySelectorAll('[data-handbook-mode-control]'));
        return (
          document.documentElement.dataset['theme'] === expected &&
          controls.length > 0 &&
          controls.every(
            (control) =>
              control.getAttribute('data-ready') === 'true' &&
              control.querySelectorAll('button[aria-pressed="true"]').length === 1 &&
              control.querySelector('button[aria-pressed="true"]')?.getAttribute('data-mode') ===
                expected,
          )
        );
      }, mode);
    }
    assert.equal(await buttons.count(), 2);
    assert.deepEqual(
      await buttons.allTextContents().then((labels) => labels.map((label) => label.trim())),
      ['Light', 'Dark'],
    );
    await page.emulateMedia({ colorScheme: 'light' });
    await page.evaluate(() => localStorage.removeItem('starlight-theme'));
    await page.reload();
    await waitForHandbookSearchReady(page);
    await assertTheme('light');
    assert.equal(await page.evaluate(() => localStorage.getItem('starlight-theme')), null);
    await page.emulateMedia({ colorScheme: 'dark' });
    await assertTheme('dark');
    await page.reload();
    await waitForHandbookSearchReady(page);
    await assertTheme('dark');
    await page.evaluate(() => localStorage.setItem('starlight-theme', 'auto'));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    await waitForHandbookSearchReady(page);
    await assertTheme('light');

    const colors = () =>
      page.evaluate(() => {
        const style = (s: string) => {
          const e = document.querySelector(s);
          if (!e) throw Error('Missing ' + s);
          return getComputedStyle(e);
        };
        return {
          mode: document.documentElement.dataset['theme'],
          header: style('header.header').backgroundColor,
          headerScheme: style('header.header').colorScheme,
          logo: style('header .site-title img').backgroundColor,
          title: style('header .site-title').color,
          search: style('header button[data-open-modal]').color,
          github: style('header .social-icons a').color,
          body: style('body').backgroundColor,
          sidebar: style('.sidebar-pane').backgroundColor,
          accent: style('html').getPropertyValue('--sl-color-text-accent').trim(),
          active: style('header [data-handbook-mode-control] button[aria-pressed="true"]').color,
        };
      });
    const indicator = () =>
      appearance.evaluate((e) => ({
        transform: getComputedStyle(e, '::before').transform,
        duration: getComputedStyle(e, '::before').transitionDuration,
        selected: getComputedStyle(e, '::before').backgroundColor,
      }));
    await choose('light').click();
    await assertTheme('light');
    const light = await colors();
    const lightIndicator = await indicator();
    await checkAccessibility(page, 'handbook home light');
    assert.equal(light.mode, 'light');
    assert.equal(light.header, 'rgb(11, 16, 32)');
    assert.match(light.headerScheme, /dark/);
    assert.equal(light.logo, 'rgba(0, 0, 0, 0)');
    assert.equal(light.body, 'rgb(245, 247, 250)');
    assert.equal(light.sidebar, 'rgb(232, 237, 245)');
    assert.equal(light.accent, '#176b91');
    assert.equal(lightIndicator.selected, 'rgb(24, 36, 56)');
    assert.ok(lightIndicator.duration.split(',').some((d) => parseFloat(d) > 0));
    assert.equal(await page.evaluate(() => localStorage.getItem('starlight-theme')), 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await assertTheme('light');
    await choose('dark').focus();
    await page.keyboard.press('Space');
    await assertTheme('dark');
    await appearance.evaluate((e) =>
      Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
    );
    const dark = await colors();
    const darkIndicator = await indicator();
    await checkAccessibility(page, 'handbook home dark');
    assert.equal(dark.mode, 'dark');
    for (const key of ['header', 'headerScheme', 'logo', 'title', 'search', 'github'] as const)
      assert.equal(dark[key], light[key], key);
    assert.equal(dark.body, 'rgb(20, 27, 43)');
    assert.equal(dark.sidebar, 'rgb(11, 16, 32)');
    assert.equal(dark.accent, '#7dd3fc');
    assert.notEqual(darkIndicator.transform, lightIndicator.transform);
    assert.equal(darkIndicator.selected, 'rgb(242, 246, 252)');
    assert.equal(await page.evaluate(() => localStorage.getItem('starlight-theme')), 'dark');
    await page.goto(origin + docs + 'start/first-project/');
    await waitForHandbookSearchReady(page);
    await assertTheme('dark');
    await page.reload();
    await waitForHandbookSearchReady(page);
    await assertTheme('dark');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await assertTheme('dark');
    assert.equal((await indicator()).duration, '0s');
    await page.goto(origin + docs + 'studio/artwork/');
    await waitForHandbookSearchReady(page);
    await assertTheme('dark');
    assert.equal(await page.locator('main h1').innerText(), 'Artwork Studio');
    const wraparound = page.getByRole('img', { name: artworkDiagram, exact: true });
    await wraparound.scrollIntoViewIfNeeded();
    assert.ok(await wraparound.isVisible());
    await choose('light').click();
    await assertTheme('light');
    assert.ok(await wraparound.isVisible());
    for (const [route, names] of [
      [electronicsRoute, [electronicsImage]],
      [wiringRoute, [lengthImage, disconnectImage]],
      [buildWiringRoute, [boardOrientationImage]],
      [budgetRoute, [procurementImage]],
      [docs + 'build/hardware/', [catalogImage]],
      [boardRoute, [picoImage]],
      [geometryRoute, [geometryImage, cornerConstructionImage]],
      [workshopRoute, [statesImage, sampleImage]],
      [jointRoute, [engagementImage, cornersImage, penetrationImage]],
      [templatesRoute, [tileImage]],
      [sequenceRoute, [sequenceImage]],
      [assemblyRoute, [guideImage, harnessImage]],
      [constructionRoute, [braceImage, surroundImage, railImage, panelImage]],
      [accessoriesRoute, accessoryFigures.map(([name]) => name)],
      [planningRoute, [legendDoorway, legendControls, legendScreen]],
      [legendsRoute, legendsFigures.map(([name]) => name)],
    ] as const) {
      await page.goto(origin + route);
      await waitForHandbookSearchReady(page);
      for (const mode of ['dark', 'light'] as const) {
        await choose(mode).click();
        await assertTheme(mode);
        for (const width of [1440, 320]) {
          await page.setViewportSize({ width, height: 900 });
          for (const name of names) {
            const image = page.getByRole('img', { name, exact: true });
            await image.scrollIntoViewIfNeeded();
            assert.ok(await image.isVisible());
            const bounds = required(await image.boundingBox());
            assert.ok(bounds.width > 240 && bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
            if (
              [catalogImage, boardOrientationImage, disconnectImage, procurementImage].includes(
                name,
              )
            ) {
              const trigger = page.getByRole('button', {
                name: 'Enlarge diagram — ' + name,
                exact: true,
              });
              await trigger.press('Enter');
              const viewer = page.getByRole('dialog', { name: 'Enlarged diagram' });
              const detail = viewer.getByRole('img', { name, exact: true });
              await detail.evaluate(async (el) => {
                if (el instanceof HTMLImageElement) await el.decode();
              });
              assert.ok(required(await detail.boundingBox()).width > bounds.width);
              if (width === 320) {
                const region = viewer.getByRole('region');
                assert.ok(await region.evaluate((el) => el.scrollWidth > el.clientWidth));
                await region.focus();
                await page.keyboard.press('Escape');
              } else await viewer.getByRole('button', { name: 'Close diagram' }).click();
              await viewer.waitFor({ state: 'hidden' });
              assert.ok(await trigger.evaluate((el) => document.activeElement === el));
            }
          }
          if (width === 320 && route === legendsRoute)
            await checkAccessibility(page, 'Cabinet Legends II mobile ' + mode);
          if (width === 320 && route === budgetRoute)
            await checkAccessibility(page, 'Build budget procurement mobile ' + mode);
          if (width === 320 && route === electronicsRoute)
            await checkAccessibility(page, 'Electronics Studio guide mobile ' + mode);
          if (width === 320 && route === boardRoute) {
            const sockets = page.getByRole('region', {
              name: 'USB socket positions in millimeters',
            });
            assert.equal(await sockets.getByRole('columnheader').count(), 5);
            assert.ok(await sockets.evaluate((e) => e.scrollWidth > e.clientWidth));
            await sockets.evaluate((e) => {
              e.scrollLeft = 0;
            });
            await sockets.focus();
            for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight', { delay: 150 });
            await page.waitForFunction(
              () =>
                (document.querySelector('[aria-label="USB socket positions in millimeters"]')
                  ?.scrollLeft ?? 0) > 0,
            );
            await checkAccessibility(page, 'Pico mounting guide mobile ' + mode);
          }
          if (width === 320 && route === wiringRoute)
            await checkAccessibility(page, 'Auto-wire guide mobile ' + mode);
          if (width === 320 && route === buildWiringRoute)
            await checkAccessibility(page, 'Build wiring guide mobile ' + mode);
          if (width === 320 && route === geometryRoute)
            await checkAccessibility(page, 'Geometry Studio guide mobile ' + mode);
          if (width === 320 && route === workshopRoute)
            await checkAccessibility(page, 'Workshop Ready guide mobile ' + mode);
          if (width === 320 && route === accessoriesRoute)
            await checkAccessibility(page, 'Cabinet accessories mobile ' + mode);
        }
        await page.setViewportSize({ width: 1440, height: 1000 });
      }
    }
    await page.goto(origin + docs);
    await waitForHandbookSearchReady(page);
    await assertTheme('light');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log(
      'Verified two-state theme control, system initialization, legacy auto, keyboard selection, sliding indicator, persistence and reduced motion.',
    );
    const search = page.getByRole('button', { name: 'Search', exact: true });
    await search.click();
    const box = page.getByPlaceholder('Search');
    await box.fill('retaining nut');
    await page
      .locator('a[href*="panel-and-mounting"]')
      .filter({ hasText: /mounting/i })
      .last()
      .waitFor({ timeout: 15000 });
    // Verify the actual Pagefind index and results, not merely the navigation link.
    const result = page
      .locator('[data-pagefind-ui] a, .pagefind-ui__result-link, site-search dialog a')
      .filter({ hasText: /mounting|hardware|clearance/i })
      .first();
    await result.waitFor({ timeout: 15000 });
    for (const [part, guide] of [
      ['55-0321-00', 'suzo-happ'],
      ['HBFS-30-G3-BUCKLE', 'arcade-button-hole-sizes'],
      ['10111200', 'joystick-mounting-plates'],
      ['50-6084-100', 'suzo-happ'],
    ] as const) {
      await box.fill(part);
      await page
        .locator(`site-search dialog a[href*="reference/${guide}/"]`)
        .first()
        .waitFor({ timeout: 15000 });
    }
    await box.fill('Pico H');
    await page
      .locator('site-search dialog a[href*="build/board-mounting/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('Arcade kit inventories');
    await page
      .locator('site-search dialog a[href*="reference/arcade-kits/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('filament purchases');
    await page
      .locator('site-search dialog a[href*="studio/budget/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('wraparound graphic');
    await page
      .locator('site-search dialog a[href*="studio/artwork/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('coin doors');
    await page
      .locator('site-search dialog a[href*="cabinet/accessories/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('detachable controller');
    await page
      .locator('site-search dialog a[href*="studio/project/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('Crosscurrents');
    await page
      .locator('site-search dialog a[href*="cabinet/legends-ii/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('Geometry Studio');
    await page
      .locator('site-search dialog a[href*="cabinet/geometry/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('steering wheels');
    await page
      .locator('site-search dialog a[href*="cabinet/planning/"]')
      .first()
      .waitFor({ timeout: 15000 });
    await box.fill('test-cut coupon');
    const workshopResult = page
      .locator('[data-pagefind-ui] a, .pagefind-ui__result-link, site-search dialog a')
      .filter({ hasText: /CNC and laser preparation/i })
      .first();
    await workshopResult.waitFor({ timeout: 15000 });
    await box.fill('Why is a control or Apply disabled');
    const helpResult = page
      .locator('[data-pagefind-ui] a, .pagefind-ui__result-link, site-search dialog a')
      .filter({ hasText: /Studio help and troubleshooting/i })
      .first();
    await helpResult.waitFor({ timeout: 15000 });
    await box.fill('test-cut coupon');
    await workshopResult.waitFor({ timeout: 15000 });
    await workshopResult.click();
    await page.waitForURL(origin + docs + 'build/cnc-and-laser-preparation/');
    await waitForHandbookSearchReady(page);
    assert.equal(await page.locator('main h1').innerText(), 'CNC and laser preparation');
    assert.match(
      await page.locator('main').innerText(),
      /Do not laser unknown stock or prohibited materials/,
    );
    assert.match(
      await page.locator('main').innerText(),
      /finished geometry separate from cutter compensation/i,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await checkAccessibility(page, 'CNC and laser preparation mobile');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + docs + 'reference/hardware-profiles/');
    await waitForHandbookSearchReady(page);
    assert.equal(await page.locator('main h1').innerText(), 'Manufacturer hardware profiles');
    const referenceText = await page.locator('main').innerText();
    for (const model of ['CWL-309FJ-DX', 'CWL-303FJ', 'CWL-303FJ-DX', 'CWL-309FJ-Plus Ver. Helpme'])
      assert.ok(referenceText.includes(model), model);
    assert.match(referenceText, /threaded or snap-in/);
    const notes = await page.request.get(origin + docs + 'reference/sources/');
    assert.equal(notes.status(), 200);
    const sourceText = await notes.text();
    assert.match(sourceText, /id="crown-303-lever-drawings"/);
    assert.match(sourceText, /id="crown-309-lever-drawings"/);
    assert.match(sourceText, /id="crown-203-drawings"/);
    for (const file of ['410', '409', '540', '541', '483', '477', '470'])
      assert.ok(sourceText.includes('PD_1_' + file + '.jpg'));
    const profiles: readonly HardwareProfile[] = hardwareCatalog.profiles;
    for (const p of profiles) {
      if (p.kind !== 'lever' || !p.alphaSpecification) continue;
      const entry = page.locator('main li').filter({ hasText: p.model });
      assert.equal(await entry.locator('a').getAttribute('href'), p.source.url);
      assert.ok((await entry.innerText()).includes(p.alphaSpecification.switchDescription));
    }
    const baolian = profiles.filter((p) => p.manufacturer === 'Baolian');
    for (const p of baolian) {
      for (const variant of p.ordering?.variants ?? [])
        assert.ok(referenceText.includes(variant.sku), variant.sku);
    }
    const dimensionRegion = page.getByRole('region', { name: 'Additional dimensional callouts' });
    const dimensionTable = dimensionRegion.getByRole('table');
    assert.equal(await dimensionTable.count(), 1);
    assert.deepEqual(await dimensionTable.getByRole('columnheader').allTextContents(), [
      'Model',
      'Cap',
      'Body / thread',
      'Rim above seat',
      'Cap above seat',
      'Seat to bare terminal',
      'Seat to body end',
      'Overall length',
      'Nut radius',
      'Nut thickness',
    ]);
    const buttonProfiles: readonly ButtonProfile[] = hardwareCatalog.profiles.filter(
      (p) => p.kind === 'button',
    );
    const dimensionRows = dimensionTable.locator('tbody tr');
    assert.equal(await dimensionRows.count(), buttonProfiles.length);
    const missing = (value: number | null | undefined): string => String(value ?? 'Unknown');
    for (const [index, p] of buttonProfiles.entries()) {
      const row = dimensionRows.nth(index);
      assert.deepEqual(await row.getByRole('cell').allTextContents(), [
        p.manufacturer + ' ' + p.model,
        missing(p.capDiameterMm),
        p.bodyThread ?? missing(p.bodyCalloutDiameterMm),
        missing(p.flangeSeatToRimTopMm),
        missing(p.aboveFlangeSeatMm),
        missing(p.flangeSeatToTerminalTipMm),
        missing(p.flangeSeatToBodyEndMm),
        missing(p.overallLengthMm),
        p.retainerOutsideRadiusMm === null ? 'Unknown' : 'R' + p.retainerOutsideRadiusMm,
        missing(p.retainerThicknessMm),
      ]);
      assert.equal(await row.getByRole('link').getAttribute('href'), p.source.url);
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    assert.equal(
      await dimensionRegion.evaluate((region) => region.scrollWidth > region.clientWidth),
      true,
    );
    await dimensionRegion.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight', { delay: 150 });
    await page.waitForFunction(() => {
      const region = document.querySelector('.hardware-dimension-table');
      return region !== null && region.scrollLeft > 0;
    });
    const baolianRegion = page.getByRole('region', {
      name: 'Baolian joystick ordering and reference planes',
    });
    const baolianTable = baolianRegion.getByRole('table');
    assert.equal(await baolianTable.count(), 1);
    assert.deepEqual(await baolianTable.getByRole('columnheader').allTextContents(), [
      'Model',
      'Ball Ø (mm)',
      'Plate top to ball underside (mm)',
      'Plate underside to illustrated bottom (mm)',
      'Plate top to same bottom (mm)',
    ]);
    const baolianLeverRows = baolianTable.locator('tbody tr');
    const baolianLevers = baolian.filter((p) => p.kind === 'lever');
    assert.equal(await baolianLeverRows.count(), baolianLevers.length);
    for (const [index, p] of baolianLevers.entries()) {
      assert.deepEqual(await baolianLeverRows.nth(index).getByRole('cell').allTextContents(), [
        p.manufacturer + ' ' + p.model,
        missing(p.ballDiameterMm),
        missing(p.ballUndersideAbovePlateMm),
        missing(p.plateUndersideToBottomMm),
        missing(p.plateTopToBottomMm),
      ]);
      assert.equal(
        await baolianLeverRows.nth(index).getByRole('link').getAttribute('href'),
        p.source.url,
      );
    }
    assert.ok(await baolianRegion.evaluate((r) => r.scrollWidth > r.clientWidth));
    await baolianRegion.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight', { delay: 150 });
    await page.waitForFunction(() => {
      const region = document.querySelector(
        '[aria-labelledby="baolian-joystick-ordering-and-reference-planes"]',
      );
      return region !== null && region.scrollLeft > 0;
    });
    await checkAccessibility(page, 'manufacturer hardware profiles mobile');
    await page.goto(origin + docs + 'build/panel-and-mounting/');
    await waitForHandbookSearchReady(page);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await checkAccessibility(page, 'handbook guide mobile');
    const mobileBuilder = header.locator('.mobile-builder .builder-return');
    assert.equal(await mobileBuilder.getAttribute('href'), mount + '/');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const b = required(await mobileBuilder.boundingBox());
      assert.ok(b.width >= 44 && b.height >= 44 && b.x + b.width <= width);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await mobileBuilder.click();
    await page.waitForURL(origin + mount + '/');
    await page.locator('.component').first().waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + docs + 'build/panel-and-mounting/');
    await waitForHandbookSearchReady(page);

    const mobileMenu = page.locator('.sl-menu-button');
    assert.equal(await mobileMenu.isVisible(), true);
    assert.equal(
      await mobileMenu.evaluate((e) => getComputedStyle(e).backgroundColor),
      'rgb(11, 16, 32)',
    );
    assert.equal(await mobileMenu.evaluate((e) => getComputedStyle(e).color), 'rgb(231, 239, 249)');
    await mobileMenu.click();
    const mobileAppearance = page.locator('.sidebar-pane [data-handbook-mode-control]');
    assert.equal(await mobileAppearance.locator('button').count(), 2);
    await mobileAppearance.getByRole('button', { name: 'Dark', exact: true }).click();
    await assertTheme('dark');
    assert.equal(
      await page.locator('header.header').evaluate((e) => getComputedStyle(e).backgroundColor),
      'rgb(11, 16, 32)',
    );
    assert.ok(
      required(
        await mobileAppearance.getByRole('button', { name: 'Dark', exact: true }).boundingBox(),
      ).height >= 44,
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await mobileAppearance.getByRole('button', { name: 'Light', exact: true }).click();
    await assertTheme('light');
    await mobileMenu.click();
    await page.goto(origin + docs);
    await waitForHandbookSearchReady(page);
    await page.getByRole('link', { name: 'Open the controller studio', exact: true }).click();
    await page.waitForURL(origin + mount + '/');
    await page.locator('.component').first().waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(badAssets, []);
    assert.deepEqual(unexpectedRequests, []);
    console.log(
      'Verified ' +
        routes.length +
        ' handbook pages, ' +
        seen.size +
        ' unique internal paths, images, search, mobile and editor return at ' +
        mount +
        '/',
    );
  } catch (error) {
    await captureFailure(browser.contexts().flatMap((c) => c.pages()));
    throw error;
  } finally {
    await browser.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(temp, { recursive: true, force: true });
  }
});
