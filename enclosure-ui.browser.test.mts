import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright';
import { browserEngine } from './tests/browser-engine.mts';
import { captureFailure } from './tests/browser-diagnostics.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { serve } from './scripts/serve.mts';
import { parseEnclosure } from './.build/editor/editor/enclosure-model.mjs';
import { required } from './tests/tooling-helpers.mts';

let browser: Browser, server: Server, origin: string;
before(async () => {
  server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await browserEngine.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
});
async function open(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Plan enclosure', exact: true }).click({ timeout: 5000 });
  await page.getByRole('dialog', { name: 'Enclosure planner' }).waitFor();
}
const field = (page: Page, id: string) => page.locator('#enclosure-' + id);
async function dimensions(page: Page, mm = false): Promise<void> {
  const scale = mm ? 25.4 : 1;
  await field(page, 'body-kind').selectOption('rectangular');
  await field(page, 'pose-kind').selectOption('measured');
  for (const [id, value] of Object.entries({
    width: 20,
    depth: 14,
    rearTop: 3,
    frontTop: 3,
    wallThickness: 0.5,
    baseThickness: 0.5,
    x: 1,
    y: 1,
    zRear: 3.75,
    zFront: 3.75,
  })) {
    await field(page, id).fill(String(value * scale));
  }
}
async function download(page: Page) {
  const pending = page.waitForEvent('download');
  await field(page, 'export').click();
  const file = await pending;
  assert.match(file.suggestedFilename(), /\.enclosure\.json$/);
  return parseEnclosure(await readFile(required(await file.path()), 'utf8'));
}

void test('lazy enclosure planner previews measured views, preserves source, saves and reopens separately', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const loaded: string[] = [],
    errors: string[] = [];
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    const original = await page.evaluate(() => localStorage.getItem('arcade-planner/design-v1'));
    assert.ok(!loaded.some((path) => /\/editor\/enclosure-.*\.mjs$/.test(path)));
    await open(page);
    assert.ok(loaded.includes('/editor/enclosure-dialog.mjs'));
    assert.match(await field(page, 'source').innerText(), /18.*12/);
    assert.equal(await field(page, 'body-kind').inputValue(), 'unknown');
    assert.equal(await field(page, 'pose-kind').inputValue(), 'unknown');
    await dimensions(page);
    assert.ok(await field(page, 'save').isDisabled());
    await field(page, 'preview').click();
    await field(page, 'save').waitFor({ state: 'visible' });
    await page.waitForFunction(() => {
      const save = document.querySelector('#enclosure-save');
      return save instanceof HTMLButtonElement && !save.disabled;
    });
    for (const view of ['top', 'front', 'side', 'underside']) {
      assert.equal(
        await page
          .locator('[data-enclosure-view="' + view + '"] polygon[data-outline="body"]')
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator('[data-enclosure-view="' + view + '"] polygon[data-outline="panel"]')
          .count(),
        1,
      );
    }
    assert.match(await field(page, 'summary').innerText(), /Horizontal run: 12 in/);
    assert.match(await field(page, 'checks').innerText(), /Not qualified/);
    const measured = await download(page);
    assert.equal(measured.body.kind, 'rectangular');
    assert.deepEqual(measured.pose, { x: 1, y: 1, zRear: 3.75, zFront: 3.75 });
    await field(page, 'zFront').fill('20');
    await field(page, 'preview').click();
    await page.waitForFunction(() =>
      document.querySelector('#enclosure-status')?.textContent?.includes('slope'),
    );
    assert.ok(await field(page, 'save').isDisabled());
    await field(page, 'revert').click();
    assert.equal(await field(page, 'zFront').inputValue(), '3.75');
    await field(page, 'save').click();
    await page.waitForFunction(() =>
      document.querySelector('#enclosure-status')?.textContent?.includes('Saved enclosure'),
    );
    await field(page, 'close').click();
    await page.getByRole('dialog', { name: 'Enclosure planner' }).waitFor({ state: 'hidden' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v1')),
      original,
    );
    await page.reload();
    await open(page);
    assert.equal(await field(page, 'width').inputValue(), '20');
    assert.deepEqual(await download(page), measured);
    await checkAccessibility(page, 'enclosure planner desktop');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('mobile enclosure planner keeps millimeter edits, undo and import/rebind explicit', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  try {
    await page.goto(origin);
    await page.locator('#units').selectOption('mm');
    await open(page);
    await dimensions(page, true);
    await field(page, 'mounting-mode').selectOption('dockable');
    await field(page, 'preview').click();
    await page.waitForFunction(
      () => !(document.getElementById('enclosure-save') as HTMLButtonElement).disabled,
    );
    const a = await download(page);
    assert.deepEqual(a.pose, { x: 1, y: 1, zRear: 3.75, zFront: 3.75 });
    assert.equal(a.mountingMode, 'dockable');
    await field(page, 'undo').click();
    assert.equal(await field(page, 'body-kind').inputValue(), 'unknown');
    await field(page, 'redo').click();
    assert.equal(await field(page, 'body-kind').inputValue(), 'rectangular');
    assert.equal(await field(page, 'width').inputValue(), '508');
    await field(page, 'save').click();
    await page.waitForFunction(() =>
      document.querySelector('#enclosure-status')?.textContent?.includes('Saved enclosure'),
    );
    await field(page, 'close').click();
    await page.locator('#design-title').fill('Changed panel');
    await page.locator('#design-title').press('Tab');
    await open(page);
    assert.ok(!(await field(page, 'source').innerText()).includes('Changed panel'));
    await field(page, 'rebind').click();
    await page.waitForFunction(() =>
      document.querySelector('#enclosure-source')?.textContent?.includes('Changed panel'),
    );
    const rebound = await download(page);
    assert.notEqual(rebound.source.sha256, a.source.sha256);
    assert.deepEqual(rebound.body, a.body);
    await field(page, 'import').setInputFiles({
      name: 'original.enclosure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(a)),
    });
    await page.waitForFunction(
      () => !document.querySelector('#enclosure-source')?.textContent?.includes('Changed panel'),
    );
    assert.deepEqual(await download(page), a);
    await checkAccessibility(page, 'enclosure planner mobile');
    assert.ok(
      await page
        .locator('#enclosure-planner')
        .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    );
    await field(page, 'close').click();
    await open(page);
    assert.deepEqual(await download(page), a);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});
