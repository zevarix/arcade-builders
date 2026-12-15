import { tab } from './tests/workspace.mts';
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
  await tab(page, 'panel');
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
    const original = await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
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
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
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

void test('the enclosure title-bar close respects the unsaved draft prompt on touch screens', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 680 },
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const prompts: string[] = [];
  page.on('dialog', (confirmation) => {
    prompts.push(confirmation.message());
    return prompts.length === 1 ? confirmation.dismiss() : confirmation.accept();
  });
  try {
    await page.goto(origin);
    await open(page);
    const dialog = field(page, 'planner');
    const close = dialog.getByRole('button', { name: 'Close dialog', exact: true });
    await field(page, 'label').fill('Draft enclosure');
    await dialog.locator('.enclosure-scroll').evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    await close.tap();
    assert.equal(prompts.length, 1);
    assert.match(required(prompts[0]), /Discard unsaved enclosure edits/);
    assert.equal(await field(page, 'label').inputValue(), 'Draft enclosure');
    await close.tap();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(prompts.length, 2);
    await open(page);
    assert.equal(await field(page, 'label').inputValue(), 'New enclosure');
    await field(page, 'close').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(prompts.length, 2);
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

void test('planner actions remain visible while editing and inspecting a long mobile draft', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  try {
    await page.goto(origin);
    await open(page);
    const dialog = page.getByRole('dialog', { name: 'Enclosure planner' });
    const assertActions = async () => {
      const visible = await dialog.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return ['preview', 'save', 'close'].every((id) => {
          const action = document.getElementById('enclosure-' + id);
          if (!(action instanceof HTMLButtonElement)) return false;
          const rect = action.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.top >= bounds.top &&
            rect.bottom <= bounds.bottom + 1 &&
            rect.left >= bounds.left &&
            rect.right <= bounds.right + 1 &&
            action.contains(
              document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
            )
          );
        });
      });
      assert.ok(visible, 'Preview, Save and Close must remain on-screen inside the modal');
    };
    await assertActions();
    await dimensions(page);
    await assertActions();
    await field(page, 'preview').click();
    await page.waitForFunction(() =>
      document
        .getElementById('enclosure-status')
        ?.textContent?.includes('Measurement preview updated'),
    );
    await page.locator('[data-enclosure-view="side"]').scrollIntoViewIfNeeded();
    await assertActions();
    await page.locator('#enclosure-recovery').scrollIntoViewIfNeeded();
    await assertActions();
    await field(page, 'close').click();
    await dialog.waitFor({ state: 'hidden' });
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('planner recovery and stale-tab warnings preserve saved and unsaved documents', async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  });
  const first = await context.newPage(),
    second = await context.newPage();
  const errors: string[] = [];
  let confirmSecond = true;
  first.on('dialog', (dialog) => dialog.accept());
  second.on('dialog', (dialog) => (confirmSecond ? dialog.accept() : dialog.dismiss()));
  for (const page of [first, second]) page.on('pageerror', (error) => errors.push(error.message));
  async function status(page: Page, message: string): Promise<void> {
    await page.waitForFunction(
      (message) => document.getElementById('enclosure-status')?.textContent?.includes(message),
      message,
    );
  }
  async function previewName(page: Page, name: string): Promise<void> {
    await field(page, 'label').fill(name);
    await field(page, 'preview').click();
    await status(page, 'Measurement preview updated');
  }
  async function save(page: Page): Promise<void> {
    await field(page, 'save').click();
    await status(page, 'Saved enclosure on this device');
  }
  try {
    await first.goto(origin);
    await open(first);
    await previewName(first, 'Saved A');
    await save(first);
    const a = await download(first);
    await second.goto(origin);
    await open(second);
    assert.equal(await field(second, 'label').inputValue(), 'Saved A');
    await previewName(first, 'Saved B');
    await save(first);
    const b = await download(first);
    await previewName(second, 'Unsaved C');
    await field(second, 'save').click();
    await status(second, 'changed in another tab');
    const c = await download(second);
    assert.equal(c.label, 'Unsaved C');
    assert.equal((await download(first)).label, 'Saved B');
    confirmSecond = false;
    await field(second, 'reload').click();
    await pageReady(second);
    assert.deepEqual(await download(second), c);
    confirmSecond = true;
    await field(second, 'reload').click();
    await status(second, 'Reloaded the saved enclosure');
    assert.deepEqual(await download(second), b);
    await field(second, 'recovery').selectOption('1');
    await field(second, 'restore').click();
    assert.deepEqual(await download(second), a);
    await save(second);
    await field(second, 'recovery').selectOption('2');
    confirmSecond = false;
    await field(second, 'discard').click();
    await pageReady(second);
    assert.equal(await field(second, 'recovery').locator('option').count(), 3);
    confirmSecond = true;
    await field(second, 'discard').click();
    await status(second, 'Selected recovery snapshot discarded');
    assert.equal(await field(second, 'recovery').locator('option').count(), 2);
    await field(second, 'import').setInputFiles({
      name: 'corrupt.enclosure.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{broken'),
    });
    await second.waitForFunction(() =>
      document.getElementById('enclosure-status')?.classList.contains('problem'),
    );
    assert.deepEqual(await download(second), a);
    await field(second, 'label').fill('Do not save');
    confirmSecond = false;
    await field(second, 'close').click();
    assert.ok(await second.getByRole('dialog', { name: 'Enclosure planner' }).isVisible());
    confirmSecond = true;
    await field(second, 'close').click();
    await second.getByRole('dialog', { name: 'Enclosure planner' }).waitFor({ state: 'hidden' });
    await open(second);
    assert.deepEqual(await download(second), a);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([first, second]);
    throw error;
  } finally {
    await context.close();
  }
});

async function pageReady(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const close = document.getElementById('enclosure-close');
    return close instanceof HTMLButtonElement && !close.disabled;
  });
}
