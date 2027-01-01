import { parseEnclosureFile } from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  cameraChoice,
  studioChoice,
  chooseControl,
  chooseButtonReference,
  menu,
  tab,
  view,
} from '../workspace.mts';
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright';
import { browserEngine } from '../browser-engine.mts';
import { captureFailure } from '../browser-diagnostics.mts';
import { checkAccessibility } from '../accessibility.mts';
import { serve } from '../../scripts/serve.mts';
import { validateEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { required } from '../tooling-helpers.mts';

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
  await page.locator('#plan-enclosure').click({ timeout: 5000 });
  await page.getByRole('dialog', { name: 'Enclosure planner' }).waitFor();
  await page.locator('#enclosure-expand').click();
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
  const doc = await parseEnclosureFile(await readFile(required(await file.path()), 'utf8'));
  assert.equal(doc.schemaVersion, 2);
  return doc;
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
    assert.ok(
      !loaded.some((path) => /\/editor\/enclosure-.*(?:dialog|editor|fields)\.mjs$/.test(path)),
    );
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
    await studioChoice(page, 'Millimeters');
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

async function readyStatus(page: Page, text: string) {
  await page.waitForFunction(
    (value) => document.querySelector('#enclosure-status')?.textContent?.includes(value),
    text,
  );
  await pageReady(page);
}
async function exportVersion(page: Page) {
  const event = page.waitForEvent('download');
  await field(page, 'export').click();
  const file = await event;
  const data = await readFile(required(await file.path()));
  const doc = await parseEnclosureFile(data.toString('utf8'));
  return { doc, data };
}

void test('one planner opens older drafts, preserves originals and always saves the current format', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);

  const errors: string[] = [];

  page.on('pageerror', (e) => errors.push(e.message));
  let accept = true;
  const prompts: string[] = [];
  page.on('dialog', (d) => {
    prompts.push(d.message());
    return accept ? d.accept() : d.dismiss();
  });
  try {
    await page.goto(origin);
    await open(page);
    assert.equal(await field(page, 'upgrade').count(), 0);
    assert.equal(await field(page, 'open-other').count(), 0);
    assert.ok(await field(page, 'add-above').isVisible());
    assert.equal(await field(page, 'save').innerText(), 'Save enclosure');
    const current = await download(page);
    await field(page, 'close').click();
    const { measurements, ...base } = current;
    assert.equal(measurements.layers, null);
    const original = await validateEnclosure({
      ...base,
      schemaVersion: 1,
      label: 'Portable stick',
    });
    // Populate the prior format using its real store, including an outgoing snapshot.
    const prior = await page.evaluate(async (doc) => {
      const { enclosureDraftStore } = (await import(
        new URL('/editor/enclosure-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-storage.mjs');
      const previous = await enclosureDraftStore.save(0, { ...doc, label: 'Earlier case' });
      return enclosureDraftStore.save(previous.generation, doc);
    }, original);
    await page.reload();
    await open(page);
    assert.equal(await field(page, 'label').inputValue(), original.label);
    assert.match(await field(page, 'stack-total').innerText(), /Unknown/);
    assert.ok(await field(page, 'save').isEnabled());
    assert.match(await field(page, 'status').innerText(), /original/i);
    await field(page, 'recovery').selectOption('original-1');
    assert.ok(await field(page, 'discard').isDisabled());
    await field(page, 'restore').click();
    await readyStatus(page, 'Recovery preview loaded');
    assert.equal(await field(page, 'label').inputValue(), 'Earlier case');
    await field(page, 'undo').click();
    assert.equal(await field(page, 'label').inputValue(), original.label);
    assert.equal(await field(page, 'recovery').locator('option').count(), 2);
    await field(page, 'add-above').click();
    await field(page, 'layer-role-1').selectOption('clear-cover');
    await field(page, 'layer-thickness-1').fill('0');
    await field(page, 'preview').click();
    await pageReady(page);
    assert.ok(await field(page, 'save').isDisabled());
    await field(page, 'layer-thickness-1').fill('0.0625');
    await field(page, 'preview').click();
    await readyStatus(page, 'Layer preview updated');
    assert.ok(
      (await field(page, 'stack-total').innerText()).includes(
        String(original.source.design.panel.thickness + 0.0625) + ' in',
      ),
    );
    const first = await exportVersion(page);
    assert.equal(first.doc.schemaVersion, 2);
    assert.deepEqual(first.doc.source, original.source);
    assert.equal(first.doc.measurements.layers?.above[0]?.role, 'clear-cover');
    await field(page, 'save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    await field(page, 'label').fill('Portable stick B');
    await field(page, 'preview').click();
    await readyStatus(page, 'Measurement preview updated');
    const second = await exportVersion(page);
    assert.equal(second.doc.schemaVersion, 2);
    assert.deepEqual(second.doc.measurements, first.doc.measurements);
    await field(page, 'save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    accept = false;
    await field(page, 'access').selectOption('hinged-top');
    await field(page, 'preview').click();
    await pageReady(page);
    assert.match(required(prompts.at(-1)), /layers/i);
    assert.ok(await field(page, 'save').isDisabled());
    await field(page, 'revert').click();
    assert.deepEqual((await exportVersion(page)).doc, second.doc);
    accept = true;
    await field(page, 'access').selectOption('hinged-top');
    await field(page, 'preview').click();
    await readyStatus(page, 'Measurement preview updated');
    const changed = (await exportVersion(page)).doc;
    assert.equal(changed.schemaVersion, 2);
    assert.equal(changed.measurements.layers, null);
    await field(page, 'undo').click();
    await field(page, 'recovery').selectOption('1');
    await field(page, 'restore').click();
    assert.deepEqual((await exportVersion(page)).doc, first.doc);
    await field(page, 'import').setInputFiles({
      name: 'old.enclosure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(original)),
    });
    await readyStatus(page, 'Imported enclosure preview');
    const converted = await download(page);
    assert.deepEqual(converted.source, original.source);
    assert.equal(converted.measurements.layers, null);
    await field(page, 'import').setInputFiles({
      name: 'example.enclosure.json',
      mimeType: 'application/json',
      buffer: first.data,
    });
    await readyStatus(page, 'Imported enclosure preview');
    assert.deepEqual((await exportVersion(page)).doc, first.doc);
    await field(page, 'close').click();
    await page.reload();
    await open(page);
    assert.deepEqual(await download(page), second.doc);
    const preserved = await page.evaluate(async () => {
      const { enclosureDraftStore } = (await import(
        new URL('/editor/enclosure-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-storage.mjs');
      return enclosureDraftStore.read();
    });
    assert.deepEqual(preserved, prior);
    assert.equal(await field(page, 'recovery').locator('option').count(), 4);
    await checkAccessibility(page, 'measured enclosure layers');
    assert.ok(await field(page, 'planner').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('v2 layers in millimeters preserve unknowns, undo removal and detect stale saves', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 680 },
    hasTouch: true,
    acceptDownloads: true,
  });
  try {
    const a = await context.newPage(),
      b = await context.newPage();
    for (const page of [a, b]) {
      page.setDefaultTimeout(7000);
      page.on('dialog', (d) => d.accept());
      await page.goto(origin);
      await studioChoice(page, 'Millimeters');
      await open(page);
      await field(page, 'add-above').waitFor();
    }
    await field(a, 'add-below').click();
    await field(a, 'layer-role-1').selectOption('finish-adhesive');
    await field(a, 'preview').click();
    await readyStatus(a, 'Layer preview updated');
    assert.match(await field(a, 'stack-total').innerText(), /Unknown/);
    await field(a, 'layer-thickness-1').fill('1.27');
    assert.match(await field(a, 'stack-total').innerText(), /Preview changes/);
    await field(a, 'add-above').click();
    await field(a, 'layer-role-2').selectOption('artwork');
    await field(a, 'layer-thickness-2').fill('0.254');
    await field(a, 'preview').click();
    await readyStatus(a, 'Layer preview updated');
    const { doc } = await exportVersion(a);
    assert.equal(doc.schemaVersion, 2);
    assert.ok(Math.abs(required(doc.measurements.layers?.below[0]?.thickness) - 0.05) < 1e-9);
    assert.ok(Math.abs(required(doc.measurements.layers?.above[0]?.thickness) - 0.01) < 1e-9);
    assert.match(await field(a, 'stack-total').innerText(), /20\.574 mm/);
    assert.ok(await field(a, 'planner').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await field(a, 'remove-layer-1').click();
    await field(a, 'preview').click();
    await readyStatus(a, 'Layer preview updated');
    assert.match(await field(a, 'stack-total').innerText(), /20\.32 mm/);
    await field(a, 'undo').click();
    assert.deepEqual((await exportVersion(a)).doc, doc);
    await field(a, 'save').click();
    await readyStatus(a, 'Saved enclosure on this device');
    await field(b, 'save').click();
    await readyStatus(b, 'changed in another tab');
    await field(b, 'reload').click();
    await readyStatus(b, 'Reloaded the saved enclosure');
    assert.deepEqual((await exportVersion(b)).doc, doc);
  } finally {
    await context.close();
  }
});

void test('importing a v2 stack preserves slab evidence and refuses stale context', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.goto(origin);
    await open(page);
    await field(page, 'add-above').click();
    await field(page, 'layer-role-1').selectOption('clear-cover');
    await field(page, 'layer-thickness-1').fill('0.0625');
    await field(page, 'preview').click();
    await readyStatus(page, 'Layer preview updated');
    const original = (await exportVersion(page)).doc;
    assert.equal(original.schemaVersion, 2);
    const stack = structuredClone(original);
    const plan = required(stack.measurements.layers);
    plan.slabMaterial = 'wood';
    const load = async () =>
      field(page, 'import').setInputFiles({
        name: 'stack.enclosure.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(stack)),
      });
    await load();
    await readyStatus(page, 'Imported enclosure preview');
    await field(page, 'remove-layer-1').click();
    await field(page, 'preview').click();
    await readyStatus(page, 'Layer preview updated');
    const stripped = (await exportVersion(page)).doc;
    assert.equal(stripped.schemaVersion, 2);
    assert.equal(stripped.measurements.layers?.slabMaterial, 'wood');
    assert.deepEqual(stripped.measurements.layers?.above, []);
    required(plan.above[0]).coverage = { kind: 'unknown' };
    await load();
    await readyStatus(page, 'Imported enclosure preview');
    assert.ok(await field(page, 'add-above').isHidden());
    assert.match(await field(page, 'stack-total').innerText(), /Unknown/);
    assert.deepEqual((await exportVersion(page)).doc, stack);
    const before = structuredClone(stack);
    stack.datumLabel += ' changed';
    await load();
    await readyStatus(page, 'measurement context has changed');
    assert.deepEqual((await exportVersion(page)).doc, before);
  } finally {
    await context.close();
  }
});

void test('mounting thickness follows the selected contact faces and the entire recess footprint', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const f = (id: string) => field(page, id);
  const preview = async (text = 'Mounting preview updated') => {
    await f('preview').click();
    await readyStatus(page, text);
  };
  try {
    await page.goto(origin);
    await chooseControl(page, 'stick');
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.locator('#recess-diameter').fill('3');
    await page.locator('#recess-depth').fill('0.25');
    await page.locator('#recess-apply').click();
    await open(page);
    assert.ok(await f('clamp-control').isVisible());
    const initial = await download(page);
    for (const [row, role, thickness] of [
      ['1', 'metal', '0.0625'],
      ['2', 'clear-cover', '0.125'],
    ] as const) {
      await f('add-above').click();
      await f('layer-role-' + row).selectOption(role);
      await f('layer-thickness-' + row).fill(thickness);
    }
    await preview('Layer preview updated');
    assert.match(await f('stack-total').innerText(), /0\.9375 in/);
    await f('clamp-control').selectOption('stick');
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    await f('clamp-state').selectOption('measured');
    assert.ok(await f('clamp-control').isDisabled());
    await f('preview').click();
    await pageReady(page);
    assert.ok(await f('save').isDisabled());
    await f('clamp-width').fill('1.5');
    await f('clamp-depth').fill('1.5');
    await f('clamp-center').click();
    await f('clamp-top').selectOption({ label: '2 · Clear cover' });
    await f('clamp-bottom').selectOption('recess-floor');
    await preview();
    assert.match(await f('clamp-result').innerText(), /0\.6875 in/);
    assert.match(await f('clamp-detail').innerText(), /0\.5 in/);
    assert.ok(await f('remove-layer-2').isDisabled());
    assert.match(await page.locator('.enclosure-layer').nth(1).innerText(), /Joystick/);
    const plan = await download(page);
    assert.deepEqual(plan.source, initial.source);
    const clamp = plan.measurements.layers?.clamps[0];
    assert.equal(clamp?.state, 'measured');
    assert.equal(clamp.bottom.kind, 'recess-floor');
    assert.equal(clamp.region.width, 1.5);
    await f('clamp-width').fill('2.8');
    assert.doesNotMatch(await f('clamp-result').innerText(), /0\.6875/);
    await f('clamp-center').click();
    await preview();
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    assert.match(await f('clamp-detail').innerText(), /recess floor/);
    await f('undo').click();
    assert.deepEqual(await download(page), plan);
    await page.setViewportSize({ width: 320, height: 720 });
    await f('clamp-control').selectOption('b1');
    await f('clamp-state').selectOption('measured');
    await f('clamp-width').fill('1.3');
    await f('clamp-depth').fill('1.3');
    await f('clamp-center').tap();
    await f('clamp-top').selectOption('slab-top');
    await f('clamp-bottom').selectOption('slab-underside');
    await preview();
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    await f('clamp-top').selectOption({ label: '2 · Clear cover' });
    await preview();
    assert.match(await f('clamp-result').innerText(), /0\.9375 in/);
    assert.ok(await f('planner').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await checkAccessibility(page, 'mounting thickness on a narrow screen');
    await f('save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    const saved = await download(page);
    assert.equal(saved.measurements.layers?.clamps.length, 2);
    await f('close').click();
    await page.reload();
    await open(page);
    assert.equal(await f('clamp-control').inputValue(), 'stick');
    assert.match(await f('clamp-result').innerText(), /0\.6875 in/);
    assert.deepEqual(await download(page), saved);
    await f('layer-thickness-2').fill('');
    assert.doesNotMatch(await f('clamp-result').innerText(), /0\.6875/);
    await preview('Layer preview updated');
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    assert.deepEqual(
      (await download(page)).measurements.layers?.clamps,
      saved.measurements.layers?.clamps,
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('bare slab confirmation, millimeter contacts, and a control without a clamp stay distinct', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  const f = (id: string) => field(page, id);
  const apply = async () => {
    await f('preview').click();
    await readyStatus(page, 'Mounting preview updated');
  };
  try {
    await page.goto(origin);
    await studioChoice(page, 'Millimeters');
    await open(page);
    await f('clamp-control').selectOption('stick');
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    assert.ok(await f('clamp-state').isHidden());
    await f('bare').check();
    await f('preview').click();
    await readyStatus(page, 'Layer preview updated');
    assert.match(await f('stack-total').innerText(), /19\.05 mm/);
    await f('clamp-state').selectOption('measured');
    await f('clamp-top').selectOption('slab-top');
    await f('clamp-bottom').selectOption('slab-underside');
    await f('clamp-width').fill('38.1');
    await f('clamp-depth').fill('38.1');
    await f('clamp-left').fill('444');
    await f('clamp-rear').fill('0');
    await f('preview').click();
    await readyStatus(page, 'exceeds the panel');
    assert.ok(await f('save').isDisabled());
    await f('clamp-center').click();
    await apply();
    assert.match(await f('status').innerText(), /19\.05 mm/);
    const measured = await download(page);
    const contact = measured.measurements.layers?.clamps[0];
    assert.equal(contact?.state, 'measured');
    assert.ok(Math.abs(contact.region.width - 1.5) < 1e-9);
    assert.ok(await f('bare').isDisabled());
    await f('clamp-control').selectOption('b2');
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    await f('clamp-state').selectOption('absent');
    await apply();
    assert.match(await f('clamp-result').innerText(), /No clamp/);
    const both = await download(page);
    assert.deepEqual(both.measurements.layers?.clamps, [
      contact,
      { partId: 'b2', state: 'absent' },
    ]);
    await f('clamp-state').selectOption('unknown');
    await apply();
    assert.deepEqual(await download(page), measured);
    await f('undo').click();
    assert.deepEqual(await download(page), both);
    await f('clamp-control').selectOption('stick');
    await f('clamp-width').fill('');
    await f('revert').click();
    assert.deepEqual(await download(page), both);
    const partial = structuredClone(both);
    const plan = required(partial.measurements.layers);
    plan.above.push({
      id: 'partial',
      role: 'artwork',
      label: 'Artwork',
      thickness: 0.02,
      coverage: { kind: 'unknown' },
    });
    await f('import').setInputFiles({
      name: 'artwork.enclosure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(partial)),
    });
    await readyStatus(page, 'Imported enclosure preview');
    assert.ok(await f('add-above').isHidden());
    assert.match(await f('clamp-result').innerText(), /Unknown/);
    assert.match(await f('clamp-detail').innerText(), /coverage/);
    await f('clamp-control').selectOption('b2');
    await f('clamp-state').selectOption('unknown');
    await apply();
    assert.deepEqual((await download(page)).measurements.layers?.above, plan.above);
  } finally {
    await context.close();
  }
});

void test('installation previews hardware, connector space and explicit separation in one enclosure', async () => {
  const page = await browser.newPage({
    acceptDownloads: true,
    viewport: { width: 1280, height: 940 },
  });
  page.setDefaultTimeout(6000);
  const f = (id: string) => field(page, 'install-' + id);
  async function preview() {
    await field(page, 'preview').click();
    await readyStatus(page, 'Installation preview updated');
  }
  try {
    await page.goto(origin);
    await open(page);
    await dimensions(page);
    await field(page, 'preview').click();
    await readyStatus(page, 'Measurement preview updated');
    await field(page, 'interior-kind').selectOption('measured');
    for (const [key, n] of Object.entries({
      interiorX: 0.5,
      interiorY: 0.5,
      interiorZ: 0.5,
      interiorWidth: 19,
      interiorDepth: 13,
      interiorHeight: 2.5,
    }))
      await field(page, key).fill(String(n));
    await field(page, 'preview').click();
    await readyStatus(page, 'Measurement preview updated');
    const base = await download(page);
    for (const [role, name, x] of [
      ['installed-part', 'Encoder', 1],
      ['connector-access', 'USB access', 2.5],
      ['cable-bend', 'Cable bend', 2.5],
    ] as const) {
      await f('item').selectOption('+volume');
      await f('name').fill(name);
      await f('role').selectOption(role);
      await f('state').selectOption('measured');
      for (const [key, n] of Object.entries({ x, y: 1, z: 1, width: 1, depth: 1, height: 1 }))
        await f(key).fill(String(n));
      assert.ok(await f('item').isDisabled());
      assert.ok(await field(page, 'save').isDisabled());
      await preview();
    }
    assert.match(await f('detail').innerText(), /Unknown.*Encoder.*X gap 0.5 in/);
    await f('allowance').fill('0.25');
    await preview();
    assert.match(await f('detail').innerText(), /Interior · Meets/);
    assert.match(await f('detail').innerText(), /Meets.*Encoder/);
    await f('allowance').fill('0.6');
    await preview();
    assert.match(await f('detail').innerText(), /Interior · Conflict/);
    assert.match(await f('detail').innerText(), /Conflict.*Encoder.*X gap 0.5 in/);
    await field(page, 'undo').click();
    assert.match(await f('summary').innerText(), /2 pairs/);
    assert.equal(await page.locator('[data-installed="occupied"]').count(), 4);
    assert.equal(await page.locator('[data-installed="required-empty"]').count(), 8);
    const before = await download(page);
    assert.deepEqual(before.source, base.source);
    assert.equal(before.measurements.installation?.volumes[1]?.purpose, 'required-empty');
    await f('x').fill('1.875');
    await preview();
    assert.match(await f('detail').innerText(), /Conflict.*Encoder.*X gap -0.125 in/);
    await field(page, 'undo').click();
    assert.deepEqual(await download(page), before);
    await f('x').fill('2');
    await f('allowance').fill('0');
    await preview();
    assert.match(await f('detail').innerText(), /X gap 0 in.*touch/);
    await f('x').fill('');
    await field(page, 'revert').click();
    assert.equal(await f('x').inputValue(), '2');
    await f('remove').click();
    await readyStatus(page, 'Installation item removed');
    assert.equal((await download(page)).measurements.installation?.volumes.length, 2);
    await field(page, 'undo').click();
    const saved = await download(page);
    await field(page, 'save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    await page.reload();
    await open(page);
    assert.deepEqual(await download(page), saved);
  } finally {
    await page.close();
  }
});

void test('installation compares rigid locator faces and keeps pads separate on a phone', async () => {
  const context = await browser.newContext({
    acceptDownloads: true,
    hasTouch: true,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const f = (id: string) => field(page, 'install-' + id);
  async function preview() {
    await field(page, 'preview').click();
    await readyStatus(page, 'Installation preview updated');
  }
  try {
    await page.goto(origin);
    await studioChoice(page, 'Millimeters');
    await open(page);
    await f('item').selectOption('+support');
    await f('name').fill('Side stop');
    await f('state').selectOption('measured');
    await f('function').selectOption('locator');
    await f('axis').selectOption('x');
    for (const face of ['datum', 'mating']) {
      for (const [key, n] of Object.entries({ plane: 0, u: 2, v: 3, width: 20, depth: 10 }))
        await f(face + '-' + key).fill(String(n));
    }
    await preview();
    assert.match(await f('detail').innerText(), /Meets.*200 mm²/);
    await f('mating-plane').fill('1');
    await preview();
    assert.match(await f('detail').innerText(), /Conflict.*1 mm/);
    await checkAccessibility(page, 'installation contact measurements');
    await f('item').selectOption('+support');
    await f('name').fill('Feet');
    await f('kind').selectOption('pad');
    await f('state').selectOption('measured');
    await f('presence').selectOption('installed');
    await f('thickness').fill('4');
    await f('compression').fill('5');
    await field(page, 'preview').click();
    await readyStatus(page, 'compression');
    assert.ok(await field(page, 'save').isDisabled());
    await f('compression').fill('1');
    await preview();
    assert.match(await f('detail').innerText(), /cannot establish a rigid support/);
    const doc = await download(page);
    const pad = doc.measurements.installation?.supports[1];
    assert.ok(pad?.kind === 'pad' && pad.state === 'measured');
    assert.equal(pad.thickness, 4 / 25.4);
    assert.equal(pad.compression, 1 / 25.4);
    assert.equal(
      await field(page, 'planner').evaluate((e) => e.scrollWidth <= e.clientWidth),
      true,
    );
  } finally {
    await context.close();
  }
});

void test('installation projects panel parts only with a measured pose and preserves service bindings', async () => {
  const page = await browser.newPage({
    acceptDownloads: true,
    viewport: { width: 1200, height: 940 },
  });
  page.setDefaultTimeout(8000);
  page.on('dialog', (dialog) => dialog.accept());
  const f = (id: string) => field(page, 'install-' + id);
  async function preview() {
    await field(page, 'preview').click();
    await readyStatus(page, 'Installation preview updated');
  }
  try {
    await page.goto(origin);
    await open(page);
    for (const positioned of [false, true]) {
      if (positioned) {
        await dimensions(page);
        await field(page, 'zFront').fill('3');
        await field(page, 'preview').click();
        await readyStatus(page, 'Measurement preview updated');
      }
      await f('item').selectOption('+volume');
      await f('name').fill('Under-panel body');
      await preview();
      assert.match(await f('detail').innerText(), /Unknown/);
      await f('state').selectOption('absent');
      await preview();
      assert.match(await f('detail').innerText(), /explicitly absent/);
      await f('state').selectOption('measured');
      await f('frame').selectOption('panel-prism');
      for (const [key, n] of Object.entries({ x: 1, y: 2, z: 0.75, width: 2, depth: 2, height: 1 }))
        await f(key).fill(String(n));
      await preview();
      assert.equal(await page.locator('[data-installed]').count(), positioned ? 4 : 0);
      if (!positioned) {
        assert.match(await f('detail').innerText(), /placement first/);
        await f('remove').click();
        await readyStatus(page, 'Installation item removed');
        assert.equal((await download(page)).measurements.installation, null);
        assert.ok(await field(page, 'bare').isEnabled());
      }
    }
    const doc = structuredClone(await download(page));
    const part = required(doc.measurements.installation?.volumes[0]);
    assert.ok(part.state === 'measured' && part.geometry.kind === 'panel-prism');
    assert.equal(part.geometry.belowTop, 0.75);
    assert.match(await f('detail').innerText(), /Assembly bounds/);
    doc.measurements.service = {
      bindings: [{ id: part.id, role: 'attached' }],
      closedSupportIds: [],
      motion: null,
      latchEngaged: 'unknown',
      holdOpen: 'unknown',
      pinchReview: 'unknown',
      cable: { state: 'unknown' },
    };
    await field(page, 'import').setInputFiles({
      name: 'bound.enclosure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(doc)),
    });
    await readyStatus(page, 'Imported enclosure preview');
    await f('item').selectOption(part.id);
    assert.ok(await f('name').isDisabled());
    assert.ok(await f('allowance').isDisabled());
    assert.ok(await f('remove').isHidden());
    assert.deepEqual(await download(page), doc);
  } finally {
    await page.close();
  }
});

async function servicePreview(page: Page, message = 'Lid preview updated') {
  await field(page, 'preview').click();
  await readyStatus(page, message);
}
void test('lid travel catches a mid-swing conflict, moves only assigned parts and saves measurements', async () => {
  const context = await browser.newContext({
    viewport: { width: 1320, height: 930 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('dialog', (d) => d.accept());
  const f = (id: string) => field(page, id);
  const s = (id: string) => f('service-' + id);
  const v = (id: string) => f('install-' + id);
  const points = async (id: string) =>
    page
      .locator('[data-lid-solid="' + id + '"]')
      .first()
      .getAttribute('d');
  try {
    await page.goto(origin);
    await page.locator('[data-view="2d"]').click();
    await chooseButtonReference(page, 'b1', 'qanba-gravity-ks-30');
    await open(page);
    await f('access').selectOption('hinged-top');
    await dimensions(page);
    await servicePreview(page, 'Measurement preview updated');
    await f('add-above').click();
    await f('layer-role-1').selectOption('clear-cover');
    await f('layer-thickness-1').fill('0.0625');
    await servicePreview(page, 'Layer preview updated');
    const base = await download(page);
    for (const [name, role, x, y, z] of [
      ['Cabinet lip', 'fixed-obstruction', 4, 9, 11.75],
      ['Latch', 'installed-part', 8, 8, 2],
    ] as const) {
      await v('item').selectOption('+volume');
      await v('name').fill(name);
      await v('role').selectOption(role);
      await v('state').selectOption('measured');
      await v('location').selectOption('unrestricted');
      for (const [k, n] of Object.entries({ x, y, z, width: 0.2, depth: 0.2, height: 0.2 }))
        await v(k).fill(String(n));
      await v('allowance').fill('0');
      await servicePreview(page, 'Installation preview updated');
    }
    const recorded = await download(page);
    const [fixed, attached] = required(recorded.measurements.installation).volumes;
    assert.ok(fixed && attached);
    await s('motion').selectOption('continuous');
    await s('pivotY').fill('1');
    await s('pivotZ').fill('3.75');
    await s('openDegrees').fill('90');
    assert.ok(await f('save').isDisabled());
    await servicePreview(page, 'Assign');
    assert.equal(await s('role-0').locator('option[value="attached"]').count(), 0);
    await s('role-0').selectOption('fixed');
    await s('role-1').selectOption('moving-latch');
    await servicePreview(page);
    assert.ok(await f('lid-position').isDisabled());
    assert.match(await s('checks').innerText(), /stop/i);
    await s('stopDegrees').fill('80');
    await servicePreview(page);
    assert.match(await s('checks').innerText(), /Travel.*Conflict/);
    assert.ok(await f('lid-position').isDisabled());
    await s('stopDegrees').fill('90');
    await s('holdOpen').selectOption('stay');
    await s('cable').selectOption('connected');
    await s('availableSlack').fill('1');
    await s('requiredSlack').fill('2');
    await servicePreview(page);
    assert.match(await s('checks').innerText(), /Cable.*Conflict/);
    assert.match(await s('closed').innerText(), /0 conflicts/);
    assert.match(await s('opened').innerText(), /0 conflicts/);
    assert.match(await s('sweep').innerText(), /1 conflict/);
    assert.match(await s('pairs').innerText(), /Panel.*Cabinet lip.*°/);
    const panel = await points('@panel'),
      lip = await points(fixed.id),
      latch = await points(attached.id);
    assert.ok(panel && lip && latch);
    const original = await download(page);
    await s('pairs').getByRole('button', { name: 'Inspect motion' }).click();
    const inspected = Number(await f('lid-position').inputValue());
    assert.ok(inspected > 40 && inspected < 65);
    assert.equal(await page.locator('[data-lid-highlight]').count(), 12);
    assert.equal(await points(fixed.id), lip);
    assert.deepEqual(original.source, base.source);
    assert.deepEqual(original.measurements.installation, recorded.measurements.installation);
    await f('lid-open').click();
    assert.match(await f('lid-readout').innerText(), /90°/);
    assert.equal(await page.locator('[data-lid-highlight]').count(), 0);
    assert.equal(await points(fixed.id), lip);
    assert.notEqual(await points('@panel'), panel);
    assert.notEqual(await points(attached.id), latch);
    await f('lid-close').click();
    assert.equal(await points('@panel'), panel);
    await f('lid-position').fill('50');
    assert.match(await f('lid-readout').innerText(), /45°/);
    assert.equal(await points(fixed.id), lip);
    assert.deepEqual(await download(page), original);
    await checkAccessibility(page, 'hinge travel review');
    await f('save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    await f('close').click();
    await f('planner').waitFor({ state: 'hidden' });
    await view3d(page);
    const modelView = page.locator(model);
    await modelView.getByRole('button', { name: 'Open lid' }).waitFor();
    const referenced = page.locator('#model-stage [data-raised="b1"]');
    assert.equal(await referenced.getAttribute('data-raised-evidence'), 'documented');
    const capAtRest = await referenced.locator('[data-cap="b1"]').getAttribute('transform');

    assert.match(await modelView.innerText(), /Matching enclosure/);
    assert.match(await modelView.innerText(), /In motion.*Panel.*Cabinet lip/);
    const checkViewport = async () => {
      const stage = required(await page.locator('#model-stage').boundingBox());
      const issues = required(await modelView.locator('.model-conflicts').boundingBox());
      assert.ok(stage.y + stage.height <= issues.y + 1);
    };
    await checkViewport();
    const stationary = await points(fixed.id);
    const moving = await points(attached.id);
    await modelView.getByRole('button', { name: 'Inspect', exact: true }).click();
    assert.equal(await modelView.locator('[data-lid-highlight]').count(), 12);
    assert.ok(Math.abs(Number(await page.locator('#model-travel').inputValue()) - 50) < 15);
    await modelView.getByRole('button', { name: 'Open lid' }).click();
    assert.equal(await referenced.getAttribute('data-raised-evidence'), 'documented');
    assert.notEqual(
      await referenced.locator('[data-cap="b1"]').getAttribute('transform'),
      capAtRest,
    );

    assert.equal(await points(fixed.id), stationary);
    assert.notEqual(await points(attached.id), moving);
    await modelView.getByRole('button', { name: 'Close lid' }).click();
    assert.equal(await points(attached.id), moving);
    await cameraChoice(page, 'Right');
    const body = await projectedFace(page, '@case');
    const grip = page.locator('[data-grip="stick"]');
    const gripAtRest = await grip.getAttribute('cy');
    const closed = await projectedFace(page, '@panel');
    // In the right view, Y toward the player runs left on screen.
    const scale = (required(closed[0]) - required(closed[4])) / 12;
    const under = await projectedFace(page, '@panel', 'bottom');
    near(required(under[1]) - required(closed[1]), 0.75 * scale);
    const layer = required(
      await modelView.locator('[data-kind="layer"]').first().getAttribute('data-lid-solid'),
    );
    const surface = await projectedFace(page, layer);
    near(required(closed[1]) - required(surface[1]), 0.0625 * scale);
    await page.locator('#model-travel').fill('50');
    const half = await projectedFace(page, '@panel');
    assert.notEqual(await grip.getAttribute('cy'), gripAtRest);
    const handle = required(await grip.boundingBox());
    await page.mouse.click(handle.x + handle.width / 2, handle.y + handle.height / 2);
    assert.equal(await page.locator('#part-list').inputValue(), 'stick');
    assert.equal(await page.locator('#model-travel').inputValue(), '50');
    await page.locator('#model-raised').uncheck();
    assert.equal(await grip.count(), 0);
    assert.deepEqual(await projectedFace(page, '@panel'), half);
    assert.equal(await page.locator('#model-travel').inputValue(), '50');
    await page.locator('#model-raised').check();
    // The hinge runs through the rear edge. At 45° the 12 inch face has equal rise and run.
    near(required(half[0]) - required(half[4]), 12 * Math.SQRT1_2 * scale);
    near(required(half[1]) - required(half[5]), 12 * Math.SQRT1_2 * scale);
    assert.deepEqual(await projectedFace(page, '@case'), body);
    await modelView.getByRole('button', { name: 'Plan enclosure' }).click();
    await f('planner').waitFor();
    await f('expand').click();
    await pageReady(page);
    assert.deepEqual(await download(page), original);
    await f('close').click();
    await page.locator('[data-view="layout"]').click();
    await page.locator('#layout .component[data-id="b1"]').press('ArrowRight');
    await view3d(page);
    await modelView.getByText(/different controller revision/).waitFor();
    assert.equal(await modelView.locator('[data-kind="case"]').count(), 0);
    assert.ok(await page.locator('#model-travel').isHidden());
    await page.locator('#undo').click();
    await modelView.getByRole('button', { name: 'Open lid' }).waitFor();
    const viewport = required(page.viewportSize());
    const travel = page.locator('#model-travel');
    await travel.fill('50');
    await page.setViewportSize({ width: 320, height: 740 });
    await page.waitForFunction(() => {
      const stage = document.querySelector('#model-stage');
      return (
        stage instanceof SVGSVGElement &&
        stage.clientWidth <= 320 &&
        stage.viewBox.baseVal.width === stage.clientWidth
      );
    });
    assert.equal(await travel.inputValue(), '50');
    assert.equal(await travel.getAttribute('aria-valuetext'), '45°');
    assert.ok(await modelView.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    assert.ok(required(await travel.boundingBox()).width >= 60);
    await checkViewport();
    await page.setViewportSize(viewport);
    await page.reload();
    await open(page);
    assert.deepEqual(await download(page), original);
    assert.ok(await v('allowance').isDisabled());
    await s('clear').click();
    await readyStatus(page, 'Lid measurements cleared');
    assert.deepEqual(await download(page), recorded);
    await f('undo').click();
    assert.deepEqual(await download(page), original);
  } finally {
    await context.close();
  }
});

void test('lid preview rotates on a narrow screen and a removable top translates in millimeters', async () => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 812 },
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const f = (id: string) => field(page, id);
  const s = (id: string) => f('service-' + id);
  try {
    await page.goto(origin);
    await studioChoice(page, 'Millimeters');
    await open(page);
    const slab = f('planner').locator('[data-lid-solid="@panel"]').first();
    const initial = await slab.getAttribute('d');
    await f('lid-orbit').press('ArrowRight');
    assert.notEqual(await slab.getAttribute('d'), initial);
    await f('lid-reset').click();
    assert.equal(await slab.getAttribute('d'), initial);
    assert.ok(await f('lid-position').isDisabled());
    await f('access').selectOption('removable-top');
    await dimensions(page, true);
    await servicePreview(page, 'Measurement preview updated');
    await s('motion').selectOption('translation');
    await s('dx').fill('0');
    await s('dy').fill('0');
    await s('dz').fill('0');
    await servicePreview(page, 'nonzero');
    await s('dz').fill('50.8');
    await s('cable').selectOption('connected');
    for (const [k, n] of Object.entries({
      availableSlack: 70,
      requiredSlack: 60,
      minimumBend: 12,
      routedBend: 15,
    }))
      await s(k).fill(String(n));
    await s('strainRelief').selectOption('yes');
    await servicePreview(page);
    const saved = await download(page);
    assert.deepEqual(saved.measurements.service?.motion, {
      kind: 'translation',
      dx: 0,
      dy: 0,
      dz: 2,
    });
    assert.match(await s('checks').innerText(), /Cable.*Meets/);
    assert.match(await s('sweep').innerText(), /Unknown/);
    const closed = await slab.getAttribute('d');
    await f('lid-open').click();
    assert.notEqual(await slab.getAttribute('d'), closed);
    assert.match(await f('lid-readout').innerText(), /50.8 mm/);
    assert.ok(
      await f('planner')
        .locator('.enclosure-scroll')
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await checkAccessibility(page, 'removable top on a phone');
    await s('routedBend').fill('2');
    await f('revert').click();
    assert.deepEqual(await download(page), saved);
    await s('routedBend').fill('2');
    await servicePreview(page);
    assert.match(await s('checks').innerText(), /Cable.*Conflict/);
    await f('undo').click();
    assert.deepEqual(await download(page), saved);
  } finally {
    await context.close();
  }
});

function inModel(el: Element) {
  if (!(el instanceof SVGGraphicsElement)) throw Error('Missing projected control');
  const box = el.ownerSVGElement?.getScreenCTM(),
    control = el.getScreenCTM();
  if (!box || !control) throw Error('No SVG projection');
  const { a, e, f } = box.inverse().multiply(control);
  return [a, e, f];
}
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 0.025, a + ' versus ' + b);
}
async function projectedFace(page: Page, id: string, face = 'top') {
  const path = await page
    .locator('#model-stage [data-lid-solid="' + id + '"][data-face="' + face + '"]')
    .getAttribute('d');
  return (
    required(path)
      .match(/-?\d+\.\d+/g)
      ?.map(Number) ?? []
  );
}
const model = '#studio-model';
// A redraw replaces the grip. Read its bounds in the same frame as the lookup.
async function stickGripBox(page: Page) {
  return page.locator('#model-stage').evaluate((stage) => {
    const grip = stage.querySelector('[data-grip="stick"]');
    if (!grip) throw Error('Missing projected grip');
    const { x, y, width, height } = grip.getBoundingClientRect();
    return { x, y, width, height };
  });
}

void test('Move in 3D preserves the grip offset and commits just one edit', async () => {
  const viewport = { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  try {
    await page.goto(origin);
    const stage = page.locator('#model-stage');
    const move = page.locator('#model-move');
    const position = () => stage.locator('[data-control="stick"]').getAttribute('transform');
    const saved = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    const target = await stickGripBox(page);
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
    assert.match(await page.locator('#model-keys').innerText(), /Arrow keys.*pan.*zoom/);
    await move.press('Space');
    assert.equal(await move.getAttribute('aria-pressed'), 'true');
    assert.ok(await page.locator('#snap').isVisible());
    assert.match((await stage.getAttribute('aria-describedby')) ?? '', /model-keys/);
    assert.match(
      await page.locator('#model-keys').innerText(),
      /Move · Free · Joystick\. Arrow keys nudge/,
    );
    const start = await position();
    const startX = await page.locator('#part-x').inputValue();
    const initial = await saved();
    const drag = async () => {
      const box = await stickGripBox(page);
      const x = box.x + box.width * 0.6;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await stage.evaluate((el) =>
        el.addEventListener(
          'pointerdown',
          (e) =>
            el.setAttribute(
              'data-test-pointer',
              String(e instanceof PointerEvent ? e.pointerId : -1),
            ),
          { once: true },
        ),
      );
      await page.mouse.down();
      await page.mouse.move(x + 34, y + 12, { steps: 5 });
      return box;
    };
    for (const interrupt of ['Escape', 'pointercancel', 'lostpointercapture', 'blur']) {
      const pose = await stage.getAttribute('aria-label');
      const box = await drag();
      const shifted = await stickGripBox(page);
      assert.ok(Math.abs(shifted.x - box.x - 34) < 5);
      assert.ok(Math.abs(shifted.y - box.y - 12) < 5);
      assert.notEqual(await position(), start);
      assert.equal(await saved(), initial);
      if (interrupt === 'Escape') await page.keyboard.press('Escape');
      else if (interrupt === 'blur')
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      else
        await stage.dispatchEvent(interrupt, {
          pointerId: Number(await stage.getAttribute('data-test-pointer')),
        });
      await page.mouse.up();
      assert.equal(await position(), start);
      assert.equal(await saved(), initial);
      assert.equal(await stage.getAttribute('aria-label'), pose);
    }
    await cameraChoice(page, 'Front');
    await drag();
    await page.mouse.up();
    assert.match(await page.locator('#model-help').innerText(), /Top/);
    assert.equal(await position(), start);
    await cameraChoice(page, 'Top');
    await page.locator('#model-navigate').click();
    await stage.press('ArrowRight');
    await stage.press('+');
    await stage.press('Shift+ArrowRight');
    await move.click();
    const pose = await stage.getAttribute('aria-label');
    const pan = await stage.getAttribute('viewBox');
    // Sample each status change, including a check that finishes before the next paint.
    const rematch = await page.locator('#model-details').evaluateHandle((details) => {
      const notice = details.parentElement;
      const progress = notice?.querySelector('#model-progress');
      if (
        notice?.tabIndex !== 0 ||
        details.getAttribute('role') !== 'status' ||
        progress?.getAttribute('aria-hidden') !== 'true'
      )
        throw Error('Expected one accessible copy of the completed enclosure check');
      const announcements: string[] = [];
      const listener = new MutationObserver(() => announcements.push(details.textContent));
      listener.observe(details, { childList: true, characterData: true, subtree: true });
      const svg = document.querySelector<SVGSVGElement>('#model-stage');
      if (!svg) throw Error('Missing 3D stage');
      const measure = () => {
        const { x, y, width, height } = svg.getBoundingClientRect();
        return { x, y, width, height };
      };
      const before = measure();
      const samples: { checking: boolean; bounds: typeof before }[] = [];
      const observer = new MutationObserver(() => {
        samples.push({
          checking: progress.textContent.startsWith('Checking saved enclosure'),
          bounds: measure(),
        });
      });
      observer.observe(progress, { childList: true });
      return { before, samples, observer, announcements, listener };
    });
    const originBox = await drag();
    await page.mouse.up();
    await page.waitForFunction(
      () => document.querySelector('#status')?.textContent === 'Component moved.',
    );
    const placed = await stickGripBox(page);
    await page.waitForFunction(({ samples }) => samples.some((sample) => sample.checking), rematch);
    await page.locator('#model-progress').waitFor({ state: 'hidden' });
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    const { before, samples, announcements } = await rematch.evaluate(
      ({ observer, before, samples, announcements, listener }) => {
        observer.disconnect();
        listener.disconnect();
        return { before, samples, announcements };
      },
    );
    await rematch.dispose();
    assert.deepEqual(announcements, [], 'unchanged match must not interrupt movement feedback');
    assert.equal(samples.at(-1)?.checking, false);
    for (const sample of samples) assert.deepEqual(sample.bounds, before);
    assert.ok(Math.abs(placed.x - originBox.x - 34) < 5);
    assert.ok(Math.abs(placed.y - originBox.y - 12) < 5);
    const final = await position();
    assert.notEqual(final, start);
    assert.equal(await stage.getAttribute('aria-label'), pose);
    assert.equal(await stage.getAttribute('viewBox'), pan);
    await page.locator('#model-navigate').click();
    await drag();
    await page.mouse.up();
    await page.waitForFunction(
      (before) => document.querySelector('#model-stage')?.getAttribute('aria-label') !== before,
      pose,
    );
    const expectPosition = async (expected: string | null) => {
      await page.waitForFunction(
        (value) =>
          document
            .querySelector('#model-stage [data-control="stick"]')
            ?.getAttribute('transform') === value,
        expected,
      );
    };
    await page.keyboard.press('Control+z');
    await expectPosition(start);
    await page.keyboard.press('Control+Shift+z');
    await expectPosition(final);
    await move.click();
    await drag();
    await page.keyboard.press('Control+z');
    await page.mouse.up();
    await expectPosition(start);
    assert.equal(await page.locator('#part-x').inputValue(), startX);
    await page.keyboard.press('Control+Shift+z');
    await expectPosition(final);
    await page.reload();
    await expectPosition(final);
  } finally {
    await context.close();
  }
});

void test('Move in 3D previews clearance and cancels before splitting a selection', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  try {
    await page.goto(origin);
    await cameraChoice(page, 'Top');
    await page.locator('#model-move').click();
    await page.locator('#snap').selectOption('0');
    const stage = page.locator('#model-stage');
    const first = stage.locator('[data-raised="b1"]');
    const second = stage.locator('[data-raised="b2"]');
    await first.click();
    await tab(page, 'selected');
    await page.locator('#underside-edit').click();
    for (const [key, value] of Object.entries({ width: 1, depth: 1, x: 0, y: 0, height: 2 }))
      await page.locator('#underside-' + key).fill(String(value));
    await page.locator('#underside-apply').click();
    await page.locator('#underside-dialog').waitFor({ state: 'hidden' });
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    // The previous frame can already say "Panel only" before the new footprint is drawn.
    await stage.locator('[data-lid-solid="@under-b1"][data-face="top"]').waitFor({
      state: 'attached',
    });
    // The viewport can refit when the browser settles font/notice layout.
    // Compare geometry in panel inches, not pixels from two fitted projections.
    // Top view projects the underside parallel to the panel, with no Z offset.
    const foot = () =>
      stage.evaluate((svg) => {
        const plane = svg.querySelector('[data-surface="top"]');
        const path = svg.querySelector('[data-lid-solid="@under-b1"][data-face="top"]');
        if (!(plane instanceof SVGGraphicsElement) || !path)
          throw Error('Missing projected footprint or panel');
        const inverse = plane.transform.baseVal.getItem(0).matrix.inverse();
        const points = (path.getAttribute('d') ?? '').match(/-?\d+\.\d+/g)?.map(Number);
        if (points?.length !== 8) throw Error('Expected rectangular footprint');
        return [0, 2, 4, 6].flatMap((i) => {
          const px = points[i],
            py = points[i + 1];
          if (px === undefined || py === undefined) throw Error('Incomplete footprint vertex');
          const { x, y } = new DOMPoint(px, py).matrixTransform(inverse);
          if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Invalid panel projection');
          return [Number(x.toFixed(3)), Number(y.toFixed(3))];
        });
      });
    const saved = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    const original = await saved();
    const x = await page.locator('#part-x').inputValue();
    const y = await page.locator('#part-y').inputValue();
    const before = await foot();
    const xs = before.filter((_, i) => i % 2 === 0);
    const ys = before.filter((_, i) => i % 2 === 1);
    near(Math.min(...xs), Number(x) - 0.5);
    near(Math.max(...xs), Number(x) + 0.5);
    near(Math.min(...ys), Number(y) - 0.5);
    near(Math.max(...ys), Number(y) + 0.5);
    const warnings = () => page.locator('#warnings').getAttribute('data-layout');
    const initial = await warnings();
    const drag = async () => {
      // Read both painted targets in a single frame: a redraw replaces the SVG nodes.
      const [a, b] = await stage.evaluate((el) => {
        const center = (id: string) => {
          const target = el.querySelector('[data-raised="' + id + '"]');
          if (!target) throw Error('Missing projected control ' + id);
          const { x, y, width, height } = target.getBoundingClientRect();
          if (width <= 0 || height <= 0) throw Error('Empty projected control ' + id);
          return { x: x + width / 2, y: y + height / 2 };
        };
        return [center('b1'), center('b2')] as const;
      });
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 5 });
      assert.notDeepEqual(await foot(), before);
    };
    await drag();
    assert.ok(Number(await warnings()) > Number(initial));
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(await foot(), before);
    assert.equal(await warnings(), initial);
    assert.equal(await saved(), original);
    assert.equal(await page.locator('#part-x').inputValue(), x);
    assert.equal(await page.locator('#part-y').inputValue(), y);
    // Resize is a real gesture interruption. Wait for the refit to occur and
    // prove the same geometry is restored even though screen pixels change.
    await drag();
    const fitted = await stage.getAttribute('viewBox');
    await page.setViewportSize({ width: 1440, height: 830 });
    await page.waitForFunction(
      (previous) => document.querySelector('#model-stage')?.getAttribute('viewBox') !== previous,
      fitted,
    );
    await page.mouse.up();
    assert.deepEqual(await foot(), before);
    assert.equal(await warnings(), initial);
    assert.equal(await saved(), original);
    await second.click({ modifiers: ['Shift'] });
    const positions = () =>
      stage
        .locator('[data-control]')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('transform')));
    const pair = await positions();
    await drag();
    await page.keyboard.press('v');
    await page.mouse.up();
    assert.deepEqual(await positions(), pair);
    assert.deepEqual(await foot(), before);
    assert.equal(await saved(), original);
    // None of the cancelled previews records a separate undo entry.
    await page.locator('#undo').click();
    await stage.locator('[data-lid-solid="@under-b1"]').first().waitFor({ state: 'detached' });
    await page.locator('#redo').click();
    await stage.locator('[data-lid-solid="@under-b1"]').first().waitFor();
    assert.deepEqual(await foot(), before);
    assert.equal(await saved(), original);
  } finally {
    await context.close();
  }
});

void test('Move in 3D drags unselected controls, nudges with arrows, moves groups and recovers from errors', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  try {
    await page.goto(origin);
    const stage = page.locator('#model-stage');
    const saved = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    const selected = () => page.locator('#part-list').inputValue();
    const tx = (id: string) =>
      stage.locator('[data-control="' + id + '"]').getAttribute('transform');
    const center = (sel: string) =>
      stage.evaluate((el, q) => {
        const node = el.querySelector(q);
        if (!node) throw Error('Missing 3D target ' + q);
        const r = node.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, sel);
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    const initialSaved = await saved();
    // Selecting alone never changes geometry or storage.
    const stick0 = await center('[data-grip="stick"]');
    await page.mouse.click(stick0.x, stick0.y);
    assert.equal(await selected(), 'stick');
    assert.equal(await saved(), initialSaved);
    // Edge-on drag on an unselected control leaves selection and geometry untouched.
    await page.locator('#model-move').click();
    await cameraChoice(page, 'Front');
    const b1Start = await tx('b1');
    const b1Front = await center('[data-raised="b1"]');
    await page.mouse.move(b1Front.x, b1Front.y);
    await page.mouse.down();
    await page.mouse.move(b1Front.x + 24, b1Front.y + 8, { steps: 4 });
    await page.mouse.up();
    assert.equal(await selected(), 'stick');
    assert.equal(await tx('b1'), b1Start);
    assert.match(await page.locator('#model-help').innerText(), /Top/);
    // Press-drag an unselected control in Top view selects and moves it in one undoable edit.
    await cameraChoice(page, 'Top');
    await page.locator('#snap').selectOption('0');
    const b1 = await center('[data-raised="b1"]');
    const poseTop = await stage.getAttribute('aria-label');
    const vbTop = await stage.getAttribute('viewBox');
    await page.mouse.move(b1.x, b1.y);
    await page.mouse.down();
    await page.mouse.move(b1.x + 30, b1.y + 15, { steps: 5 });
    const b1Mid = await center('[data-raised="b1"]');
    assert.ok(Math.abs(b1Mid.x - b1.x - 30) < 2, 'drag tracks pointer without initial jump');
    assert.ok(Math.abs(b1Mid.y - b1.y - 15) < 2);
    await page.mouse.up();
    await page.waitForFunction(
      () => document.querySelector('#status')?.textContent === 'Component moved.',
    );
    assert.equal(await selected(), 'b1');
    assert.equal(await stage.getAttribute('aria-label'), poseTop);
    assert.equal(await stage.getAttribute('viewBox'), vbTop);
    assert.notEqual(await tx('b1'), b1Start);
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#model-stage [data-control="b1"]')?.getAttribute('transform') ===
        expected,
      b1Start,
    );
    // Arrow nudging in Move mode uses exact steps (snap || 0.05, Shift = 4x) without moving camera.
    await page.locator('#snap').selectOption('.25');
    await stage.focus();
    await stage.press('ArrowRight');
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('#part-x')?.value === '9.65',
    );
    assert.equal(await stage.getAttribute('aria-label'), poseTop);
    assert.equal(await stage.getAttribute('viewBox'), vbTop);
    await stage.press('Shift+ArrowDown');
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('#part-y')?.value === '6.45',
    );
    assert.equal(await stage.getAttribute('aria-label'), poseTop);
    await page.locator('#undo').click();
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('#part-y')?.value === '5.45',
    );
    await page.locator('#undo').click();
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('#part-x')?.value === '9.4',
    );
    await page.locator('#snap').selectOption('0');
    await stage.focus();
    await stage.press('ArrowLeft');
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('#part-x')?.value === '9.35',
    );
    await stage.press('Shift+ArrowUp');
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('#part-y')?.value === '5.25',
    );
    await page.locator('#undo').click();
    await page.locator('#undo').click();
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#model-stage [data-control="b1"]')?.getAttribute('transform') ===
        expected,
      b1Start,
    );
    // Navigate mode restores arrow-key camera rotation without modifying the design.
    const savedBeforeNav = await saved();
    await page.locator('#model-navigate').click();
    await stage.focus();
    await stage.press('ArrowRight');
    assert.notEqual(await stage.getAttribute('aria-label'), poseTop);
    assert.equal(await tx('b1'), b1Start);
    assert.equal(await saved(), savedBeforeNav);
    // Dragging beyond the stage edge clamps cleanly and commits.
    await cameraChoice(page, 'Top');
    await page.locator('#model-move').click();
    const b1Edge = await center('[data-raised="b1"]');
    await page.mouse.move(b1Edge.x, b1Edge.y);
    await page.mouse.down();
    await page.mouse.move(1435, b1Edge.y, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(
      () => document.querySelector('#status')?.textContent === 'Component moved.',
    );
    const clampedX = Number(await page.locator('#part-x').inputValue());
    assert.ok(clampedX > 16 && clampedX <= 18, 'clamped inside panel right edge: ' + clampedX);
    await page.locator('#undo').click();
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#model-stage [data-control="b1"]')?.getAttribute('transform') ===
        expected,
      b1Start,
    );
    // Named group drag moves members together as one undo step; partial-group selection reports error
    // and clears the stale hint after a valid nudge.
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    await page.locator('#group-members input[data-part-id="b2"]').check();
    const b2Start = await tx('b2');
    const b1Grp = await center('[data-raised="b1"]');
    await page.mouse.move(b1Grp.x, b1Grp.y);
    await page.mouse.down();
    await page.mouse.move(b1Grp.x + 28, b1Grp.y + 14, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(
      () => document.querySelector('#status')?.textContent === 'Group moved.',
    );
    assert.notEqual(await tx('b1'), b1Start);
    assert.notEqual(await tx('b2'), b2Start);
    await page.locator('#undo').click();
    await page.waitForFunction(
      ([a, b]) =>
        document.querySelector('#model-stage [data-control="b1"]')?.getAttribute('transform') ===
          a &&
        document.querySelector('#model-stage [data-control="b2"]')?.getAttribute('transform') === b,
      [b1Start, b2Start],
    );
    const b3 = await center('[data-raised="b3"]');
    await page.keyboard.down('Shift');
    await page.mouse.click(b3.x, b3.y);
    await page.keyboard.up('Shift');
    const savedBeforeErr = await saved();
    await stage.focus();
    await stage.press('ArrowRight');
    assert.match(await page.locator('#model-help').innerText(), /whole named group/i);
    assert.equal(await saved(), savedBeforeErr);
    // Complete the group selection: selecting preserves the error until a valid nudge clears it.
    const b2Pt = await center('[data-raised="b2"]');
    await page.keyboard.down('Shift');
    await page.mouse.click(b2Pt.x, b2Pt.y);
    await page.keyboard.up('Shift');
    assert.match(await page.locator('#model-help').innerText(), /whole named group/i);
    await stage.focus();
    await stage.press('ArrowRight');
    await page.waitForFunction(
      () => document.querySelector('#status')?.textContent === 'Selection moved.',
    );
    assert.doesNotMatch(await page.locator('#model-help').innerText(), /whole named group/i);
    // Rapid consecutive 3D drags without waits all commit and undo one-for-one (F-001).
    await page.locator('#snap').selectOption('0');
    const rapidStart = await tx('b4');
    for (let k = 0; k < 6; k++) {
      const p = await center('[data-raised="b4"]');
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(p.x + 12, p.y + (k % 2 ? -6 : 6), { steps: 3 });
      await page.mouse.up();
    }
    let undos = 0;
    while ((await tx('b4')) !== rapidStart && undos < 10) {
      await page.keyboard.press('Control+z');
      undos++;
    }
    assert.equal(undos, 6, 'all 6 rapid consecutive 3D drags commit as 6 undoable edits');
    // Move-mode arrows with no selection must not rotate/pan the camera (AB-01),
    // while zoom (+) and reset (Home) remain available, and selecting clears the warning (AB-04).
    await cameraChoice(page, 'Orbit');
    const b1Clear = await center('[data-raised="b1"]');
    await page.mouse.click(b1Clear.x, b1Clear.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(b1Clear.x, b1Clear.y);
    await page.keyboard.up('Shift');
    assert.equal(await selected(), '');
    const savedNoSel = await saved();
    const orbitPose = await stage.getAttribute('aria-label');
    const orbitViewBox = await stage.getAttribute('viewBox');
    await stage.focus();
    await stage.press('ArrowRight');
    await stage.press('Shift+ArrowUp');
    assert.equal(await stage.getAttribute('aria-label'), orbitPose);
    assert.equal(await stage.getAttribute('viewBox'), orbitViewBox);
    assert.equal(await saved(), savedNoSel);
    assert.match(await page.locator('#model-help').innerText(), /select a control/i);
    await stage.press('+');
    assert.notEqual(await stage.getAttribute('aria-label'), orbitPose);
    await stage.press('Home');
    assert.equal(await stage.getAttribute('aria-label'), orbitPose);
    assert.equal(await stage.getAttribute('viewBox'), orbitViewBox);
    // Re-trigger empty-selection warning, then select a control and confirm #model-help refreshes.
    await stage.focus();
    await stage.press('ArrowRight');
    assert.match(await page.locator('#model-help').innerText(), /select a control/i);
    const b1Pick = await center('[data-raised="b1"]');
    await page.mouse.click(b1Pick.x, b1Pick.y);
    assert.equal(await selected(), 'b1');
    assert.doesNotMatch(await page.locator('#model-help').innerText(), /select a control/i);
    assert.match(await page.locator('#model-help').innerText(), /drag\/arrows move/i);
  } finally {
    await context.close();
  }
});

const view3d = (page: Page) => page.locator('[data-view="3d"]').click({ timeout: 3500 });
void test('3D opens first, selects the visible controls and keeps rotation separate from picking', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  try {
    await page.goto(origin);
    const stage = page.locator('#model-stage');
    const actual = () => page.locator('#view').inputValue();
    const selected = () => page.locator('#part-list').inputValue();
    const two = page.locator('[data-view="2d"]');
    assert.equal(await actual(), '3d');
    await stage.waitFor();
    const additions: string[] = [];
    for (const kind of ['trackball', 'spinner']) {
      await tab(page, 'controls');
      await page.locator('#add-' + kind).click();
      additions.push(await selected());
    }
    await page.locator('#d-select').click();
    assert.equal(await actual(), '3d');
    assert.equal(await page.locator('#d-select').getAttribute('aria-pressed'), 'true');
    await stage.press('v');
    await stage.press('ArrowLeft');
    const pose = await stage.getAttribute('aria-label');
    const grip = async (touch = false) => {
      // A resize refits the camera and cancels any active gesture. Wait for
      // the painted grip to settle before measuring the single tap or click.
      await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
      await page.waitForFunction(async () => {
        const center = () => {
          const svg = document.querySelector<SVGSVGElement>('#model-stage');
          const box = svg?.querySelector('[data-grip="stick"]')?.getBoundingClientRect();
          if (
            !svg ||
            !box ||
            svg.viewBox.baseVal.height !== svg.clientHeight ||
            svg.viewBox.baseVal.width !== svg.clientWidth
          )
            return;
          const x = box.x + box.width / 2,
            y = box.y + box.height / 2;
          return document.elementFromPoint(x, y)?.closest('[data-raised="stick"]')
            ? { x, y }
            : undefined;
        };
        const first = center();
        if (!first) return false;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const second = center();
        return !!second && first.x === second.x && first.y === second.y;
      });
      const r = await stickGripBox(page);
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    };
    await grip();
    assert.equal(await selected(), 'stick');
    assert.equal(await page.locator('#tab-selected').getAttribute('aria-selected'), 'true');
    assert.equal(await stage.getAttribute('aria-label'), pose);
    await page.locator('#inspector-focus-canvas').click();
    assert.ok(await stage.evaluate((el) => el === document.activeElement));
    const raised = (id: string) => stage.locator('[data-raised="' + id + '"]');
    const b = required(await raised('b1').boundingBox());
    for (const modifier of [false, true]) {
      if (modifier) await page.keyboard.down('Shift');
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 32, b.y + b.height / 2 + 10, { steps: 6 });
      await page.mouse.up();
      if (modifier) await page.keyboard.up('Shift');
      assert.equal(await selected(), 'stick');
    }
    assert.notEqual(await stage.getAttribute('aria-label'), pose);
    await cameraChoice(page, 'Top');
    for (const id of [...additions, 'start', 'b1']) {
      await raised(id).tap();
      assert.equal(await selected(), id);
      assert.ok(await raised(id).evaluate((e) => e.hasAttribute('data-picked')));
    }
    await raised('b2').click({ modifiers: ['Shift'] });
    assert.equal(await stage.locator('[data-raised][data-picked]').count(), 2);
    await page.locator('#d-select').click();
    await page.locator('#model-raised').uncheck();
    await stage.locator('[data-control="b3"]').click();
    assert.equal(await selected(), 'b3');
    await two.click();
    assert.equal(await actual(), 'layout');
    await page.locator('[data-view="drill"]').click();
    await view3d(page);
    await two.click();
    assert.equal(await actual(), 'drill');
    assert.equal(await selected(), 'b3');
    await page.setViewportSize({ width: 320, height: 740 });
    await view3d(page);
    await grip(true);
    assert.equal(await selected(), 'stick');
    assert.equal(await actual(), '3d');
    assert.ok(
      await page
        .locator('#studio-subject')
        .evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
    );
    await two.tap();
    assert.equal(await actual(), 'drill');
    await page.locator('[data-view="clearance"]').tap();
    assert.equal(await actual(), 'clearance');
  } finally {
    await context.close();
  }
});
void test('studio 3D follows the edited panel, keeping camera, selection, exports and undo independent', async () => {
  const context = await browser.newContext({
    viewport: { width: 1320, height: 900 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  try {
    await page.goto(origin);
    await page.locator('[data-view="2d"]').click();
    const part = page.locator('#layout .component[data-id="b1"]');
    await part.focus();
    const prior = await part.getAttribute('transform');
    await part.press('ArrowRight');
    const moved = await part.getAttribute('transform');
    assert.notEqual(prior, moved);
    const design = async () => {
      const waiting = page.waitForEvent('download');
      await page.keyboard.press('Control+s');
      return readFile(required(await (await waiting).path()), 'utf8');
    };
    const edited = await design();
    assert.equal(await page.locator(model).count(), 0);
    await view3d(page);
    const svg = page.locator(model + ' svg').first();
    await svg.waitFor();
    const face = page.locator(model + ' [data-control="b1"]');
    assert.equal(await face.getAttribute('transform'), moved);
    const top = page.locator(model + ' [data-lid-solid="@panel"][data-face="top"]');
    const projection = () => top.getAttribute('d');
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    const original = await projection();
    await svg.press('ArrowRight');
    assert.notEqual(await projection(), original);
    await page.locator('#model-reset').click();
    assert.equal(await projection(), original);
    const box = required(await svg.boundingBox());
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 64, box.y + box.height / 2 + 12, { steps: 4 });
    await page.mouse.up();
    assert.notEqual(await projection(), original);
    await page.mouse.wheel(0, -125);
    await page.waitForFunction(() => document.querySelector('#model-zoom')?.textContent !== '100%');
    await cameraChoice(page, 'Top');
    const corners = await projectedFace(page, '@panel');
    const scale = (required(corners[2]) - required(corners[0])) / 18;
    const center = (await face.evaluate(inModel))[1];
    const originalX = Number(required(moved).split('(')[1]?.split(' ')[0]);
    near(required(center) - required(corners[0]), originalX * scale);
    assert.equal(await design(), edited);
    await checkAccessibility(page, '3D current panel');
    await page.locator('[data-view="layout"]').click();
    assert.equal(await part.getAttribute('aria-pressed'), 'true');
    assert.equal(await part.getAttribute('transform'), moved);
    await page.locator('#undo').click();
    assert.equal(await part.getAttribute('transform'), prior);
  } finally {
    await context.close();
  }
});

void test('3D on a narrow touchscreen, measured underside offsets and recovery from a missing renderer', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    await page.goto(origin);
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.locator('#underside-edit').click();
    for (const [key, value] of Object.entries({ width: 1, depth: 1, x: 0.25, y: -0.25, height: 2 }))
      await page.locator('#underside-' + key).fill(String(value));
    await page.locator('#underside-apply').click();
    await page.locator('#underside-dialog').waitFor({ state: 'hidden' });
    const btn = page.locator('[data-view="3d"]');
    const rect = required(await btn.boundingBox());
    assert.ok(rect.x >= 0 && rect.x + rect.width <= 320);
    await btn.tap();
    const root = page.locator(model);
    await root.getByText(/Panel only/).waitFor();
    assert.ok(await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await cameraChoice(page, 'Top');
    const control = page.locator('[data-control="b1"]');
    const matrix = await control.evaluate(inModel);
    const foot = await projectedFace(page, '@under-b1');
    near(required(foot[0]), required(matrix[1]) - 0.25 * required(matrix[0]));
    near(required(foot[1]), required(matrix[2]) - 0.75 * required(matrix[0]));
    await cameraChoice(page, 'Front');
    const side = await projectedFace(page, '@panel');
    const footBottom = await projectedFace(page, '@under-b1', 'bottom');
    near(
      required(footBottom[1]) - required(side[1]),
      ((required(side[2]) - required(side[0])) / 18) * 2.75,
    );
    await root.getByRole('button', { name: 'Zoom in 3D' }).tap();
    assert.equal(await page.locator('#model-zoom').innerText(), '125%');
    await root.getByRole('button', { name: 'Reset 3D view' }).tap();
    await checkAccessibility(page, '3D touch view');
    await page.route('**/studio-model.mjs', (r) => r.abort());
    await page.reload();
    await page
      .locator('#status')
      .filter({ hasText: '3D unavailable' })
      .waitFor({ state: 'attached' });
    await page.locator('[data-view="drill"]').tap();
    assert.equal(await page.locator('#view').inputValue(), 'drill');
    assert.ok(await page.locator('#layout').isVisible());
  } finally {
    await context.close();
  }
});

void test('raised controls project above the panel in profile and stay out of the underside', async () => {
  const context = await browser.newContext({ viewport: { width: 1340, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  try {
    await page.goto(origin);
    await view3d(page);
    const raised = page.getByRole('checkbox', { name: 'Raised controls' });
    assert.ok(await raised.isChecked());
    const stage = page.locator('#model-stage');
    const grip = stage.locator('[data-grip="stick"]');
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    await grip.waitFor();
    await cameraChoice(page, 'Front');
    const slab = await projectedFace(page, '@panel');
    const top = required(slab[1]);
    const gripY = Number(await grip.getAttribute('cy'));
    const gripR = Number(await grip.getAttribute('r'));
    assert.ok(gripR > 0 && gripY > gripR && gripY + gripR < top);
    // Read in the same frame as the lookup. A resize replaces the projected walls.
    const rect = (selector: string) =>
      stage.evaluate((svg, query) => {
        const node = svg.querySelector(query);
        if (!node) throw Error('Missing 3D part ' + query);
        const { height, width, y } = node.getBoundingClientRect();
        return { height, width, y };
      }, selector);
    const shaft = await rect('[data-shaft="stick"]');
    assert.ok(shaft.height > shaft.width);
    for (const id of ['b1', 'start']) {
      const wall = await rect('[data-cap="' + id + '"]');
      assert.ok(wall.height > 1);
      assert.ok(wall.y + wall.height <= required(await stage.boundingBox()).y + top + 1);
    }
    await stage.press('ArrowDown');
    const ball = await rect('[data-grip="stick"]');
    assert.ok(ball.width > 0);
    near(ball.width, ball.height);
    await cameraChoice(page, 'Top');
    const center = await stage.locator('[data-control="stick"]').evaluate(inModel);
    near(Number(await grip.getAttribute('cx')), required(center[1]));
    near(Number(await grip.getAttribute('cy')), required(center[2]));
    assert.equal(await stage.locator('[data-raised="b1"] [data-legend]').textContent(), 'LP');
    await cameraChoice(page, 'Bottom');
    assert.equal(await stage.locator('[data-grip]').count(), 0);
    assert.equal(await stage.locator('[data-under="stick"]').count(), 1);
    await cameraChoice(page, 'Orbit');
    await raised.uncheck();
    assert.equal(await stage.locator('[data-raised]').count(), 0);
    assert.equal(await stage.locator('[data-control="b1"] [data-legend]').textContent(), 'LP');
    await raised.check();
    await grip.waitFor();
    await checkAccessibility(page, 'raised controls in orbit');
    await page.locator('[data-view="layout"]').click();
    await tab(page, 'controls');
    await page.locator('#add-trackball').click();
    const trackball = await page.locator('#part-list').inputValue();
    await tab(page, 'controls');
    await page.locator('#add-spinner').click();
    const spinner = await page.locator('#part-list').inputValue();
    await view3d(page);
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    await cameraChoice(page, 'Front');
    await stage.locator('[data-raised="' + trackball + '"] [clip-path] [data-grip]').waitFor();
    assert.ok(
      (await rect('[data-cap="' + spinner + '"]')).height > (await rect('[data-cap="b1"]')).height,
    );
  } finally {
    await context.close();
  }
});

void test('referenced raised caps preserve measured ratios, selection and design exports across cameras', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  try {
    await page.goto(origin);
    await chooseButtonReference(page, 'b1', 'qanba-gravity-ks-30');
    await chooseButtonReference(page, 'b2', 'qanba-gravity-lx-clear-30');
    await chooseButtonReference(page, 'b3', 'gamerfinger-hbfs-30-g3-buckle-black');
    await chooseButtonReference(page, 'b4', 'seimitsu-ps-14-g');
    const stage = page.locator('#model-stage');
    const saved = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    const exportFile = async (section: string, name: string) => {
      const pending = page.waitForEvent('download');
      await menu(page, section, name);
      return readFile(required(await (await pending).path()), 'utf8');
    };
    await view(page, 'drill');
    const drill = await exportFile('Export', 'SVG');
    const before = await saved();
    await view3d(page);
    const undo = await page.locator('#undo').isDisabled();
    const redo = await page.locator('#redo').isDisabled();
    await cameraChoice(page, 'Front');
    const read = (id: string, field: 'cap' | 'rim') =>
      stage.evaluate(
        (svg, selector) => {
          const shape = svg.querySelector(selector);
          if (!(shape instanceof SVGGraphicsElement)) throw Error('Missing referenced geometry');
          const { width, height } = shape.getBBox();
          return { width, height };
        },
        '[data-' + field + '="' + id + '"]',
      );
    for (const [id, cap, rim, rise] of [
      ['b1', 25.5, 2.8, 5.6],
      ['b2', 24.48, 3, 6.5],
    ] as const) {
      const flange = await read(id, 'rim');
      const face = await read(id, 'cap');
      const scale = flange.width / 33.6;
      near(face.width / scale, cap);
      near(flange.height / scale, rim);
      near((flange.height + face.height) / scale, rise);
    }
    for (const [id, evidence] of [
      ['b1', 'documented'],
      ['b2', 'documented'],
      ['b3', 'illustrative'],
      ['b4', 'partial'],
    ] as const)
      assert.equal(
        await stage.locator('[data-raised="' + id + '"]').getAttribute('data-raised-evidence'),
        evidence,
      );
    await cameraChoice(page, 'Top');
    const button = stage.locator('[data-raised="b1"]');
    assert.equal(await button.locator('[data-legend]').textContent(), 'LP');
    const target = required(await button.locator('[data-cap] ellipse').first().boundingBox());
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
    assert.equal(await page.locator('#part-list').inputValue(), 'b1');
    assert.match(
      (await page.locator('#hardware-notes').textContent()) ?? '',
      /documented dimensions/,
    );
    await cameraChoice(page, 'Bottom');
    assert.equal(await stage.locator('[data-raised]').count(), 0);
    assert.equal(await stage.locator('[data-under="b1"]').count(), 1);
    await cameraChoice(page, 'Orbit');
    await page.setViewportSize({ width: 390, height: 844 });
    await stage.locator('[data-raised="b1"]').waitFor();
    assert.equal(
      await stage.locator('[data-raised="b1"]').getAttribute('data-raised-evidence'),
      'documented',
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await saved(), before);
    assert.equal(await page.locator('#undo').isDisabled(), undo);
    assert.equal(await page.locator('#redo').isDisabled(), redo);
    await view(page, 'drill');
    assert.equal(await exportFile('Export', 'SVG'), drill);
  } finally {
    await context.close();
  }
});

void test('the right view labels the actual sloping case top above its level base', async () => {
  const context = await browser.newContext({ viewport: { width: 1260, height: 870 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8500);
  try {
    await page.goto(origin);
    await open(page);
    await dimensions(page);
    const f = (id: string) => field(page, id);
    await f('rearTop').fill('3.219');
    await f('frontTop').fill('1.469');
    await f('zFront').fill('2.26158');
    await servicePreview(page, 'Measurement preview updated');
    await f('save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    await f('close').click();
    await page
      .locator('#model-details')
      .filter({ hasText: /Matching enclosure/ })
      .waitFor();
    await cameraChoice(page, 'Right');
    const base = await projectedFace(page, '@case', 'bottom'),
      top = await projectedFace(page, '@case');
    const px = (required(base[0]) - required(base[4])) / 14;
    assert.ok(px > 0);
    near(required(base[1]), required(base[5]));
    near(required(base[1]) - required(top[1]), px * 3.219);
    near(required(base[5]) - required(top[5]), px * 1.469);
    await cameraChoice(page, 'Top');
    await page.locator('#model-move').click();
    // Move adds the snap selector. Wait for the camera to fit the wrapped toolbar
    // before pressing the grip, since a real resize cancels an active gesture.
    await page.waitForFunction(() => {
      const svg = document.querySelector<SVGSVGElement>('#model-stage');
      return (
        svg &&
        svg.viewBox.baseVal.height === svg.clientHeight &&
        svg.viewBox.baseVal.width === svg.clientWidth
      );
    });
    const box = await stickGripBox(page);
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await page
      .locator('#model-stage [data-control="stick"][data-picked]')
      .waitFor({ state: 'attached' });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y, { steps: 4 });
    assert.match(await page.locator('#model-details').innerText(), /Matching enclosure/);
    await page.mouse.up();
    await page
      .locator('#model-details')
      .filter({ hasText: 'different controller revision' })
      .waitFor();
    assert.match(
      (await page.locator('#model-notice [role="status"]').textContent()) ?? '',
      /different controller revision/,
    );
    await page.keyboard.press('Control+z');
    await page.locator('#model-details').filter({ hasText: 'Matching enclosure' }).waitFor();
    assert.match(
      (await page.locator('#model-notice [role="status"]').textContent()) ?? '',
      /Matching enclosure/,
    );
  } finally {
    await context.close();
  }
});
void test('a fixed deck keeps the cabinet stationary through a mid-swing obstruction', async () => {
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(7200);
  const cab = (id: string) => page.locator('#cab-' + id),
    m = (id: string) => page.locator('#mount-' + id);
  const f = (id: string) => field(page, id);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(origin);
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await cab('tab-cab-mount').click();
    await m('plan-deck').click();
    await f('expand').click();
    await f('mounting-mode').selectOption('cabinet-mounted');
    await f('access').selectOption('hinged-top');
    await dimensions(page);
    await servicePreview(page, 'Measurement preview updated');
    await f('add-above').click();
    await f('layer-role-1').selectOption('clear-cover');
    await f('layer-thickness-1').fill('0.0625');
    await servicePreview(page, 'Layer preview updated');
    await f('service-motion').selectOption('continuous');
    for (const [k, v] of Object.entries({
      pivotY: 1,
      pivotZ: 3.75,
      openDegrees: 90,
      stopDegrees: 90,
    }))
      await f('service-' + k).fill(String(v));
    await servicePreview(page);
    await f('save').click();
    await readyStatus(page, 'Saved enclosure on this device');
    await f('close').click();
    await m('bind-deck').click();
    await cab('confirm').click();
    await m('angles').filter({ hasText: 'Finished' }).waitFor();
    await m('edit-copy').click();
    await f('expand').click();
    await f('width').fill('22');
    page.once('dialog', (d) => d.accept());
    await f('preview').click();
    await readyStatus(page, 'Review your changes');
    page.once('dialog', (d) => d.accept());
    await f('save').click();
    await f('planner').waitFor({ state: 'detached' });
    await m('status').filter({ hasText: 'cabinet copy edited' }).waitFor();
    await m('edit-copy').click();
    await f('expand').click();
    assert.equal(await f('width').inputValue(), '22');
    await f('close').click();
    await m('plan-deck').click();
    await f('expand').click();
    assert.equal(await f('width').inputValue(), '20');
    await f('close').click();
    await cab('undo').click();
    await m('status').filter({ hasText: 'Matches saved' }).waitFor();
    await m('target').fill('7.125');
    await m('target').press('Tab');
    await m('solve').click();
    await m('label').fill('Bracket');
    for (const [k, v] of Object.entries({
      x: 16,
      y: 25.86,
      z: 48,
      width: 0.2,
      depth: 0.2,
      height: 0.2,
    }))
      await m('block-' + k).fill(String(v));
    await m('add').click();
    const points = (kind: string) =>
      page
        .locator('#cab-stage [data-kind="' + kind + '"] [data-face="0"]')
        .first()
        .getAttribute('points');
    const panel = await points('panel'),
      body = await points('case'),
      block = await points('obstacle');
    const hit = m('review')
      .locator('button')
      .filter({ hasText: /lid .*Reference slab.*Bracket/ });
    await hit.click();
    const at = Number(await m('travel').inputValue());
    assert.ok(at > 20 && at < 90);
    assert.notEqual(await points('panel'), panel);
    assert.equal(await points('case'), body);
    assert.equal(await points('obstacle'), block);
    await m('lid').click();
    assert.equal(await m('position').innerText(), '90°');
    await m('travel').fill('50');
    assert.equal(await m('position').innerText(), '45°');
    await m('seated').click();
    assert.equal(await points('panel'), panel);
    await m('support').selectOption('measured');
    await cab('tab-cab-shape').click();
    await cab('pitch').fill('3');
    await cab('pitch').press('Tab');
    await cab('tab-cab-mount').click();
    assert.equal(await m('support').inputValue(), 'unknown');
    await cab('undo').click();
    assert.equal(await m('support').inputValue(), 'measured');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
void test('a flush box follows a real controller in metric units and stays a preview until saved', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 700 },
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const f = (id: string) => field(page, id);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(origin);
    await studioChoice(page, 'Millimeters');
    await tab(page, 'panel');
    await page.locator('#plan-enclosure').click();
    const height = f('box-height');
    await height.waitFor();
    assert.equal(await height.inputValue(), '');
    assert.ok(await f('body-kind').isHidden());
    assert.ok(await f('source').isHidden());
    assert.ok(
      await height.evaluate((input) => {
        const r = input.getBoundingClientRect();
        return (
          r.left >= 0 &&
          r.right <= innerWidth &&
          document.elementFromPoint(r.x + 10, r.y + r.height / 2) === input
        );
      }),
      'Height is accessible without scrolling',
    );
    const solids = f('lid-model').locator('[data-kind="case"]');
    assert.equal(await solids.count(), 0);
    await height.fill('0');
    assert.ok(await f('save').isDisabled());
    await height.fill('10000');
    await page.waitForFunction(() =>
      document.getElementById('enclosure-status')?.classList.contains('problem'),
    );
    assert.ok(await f('save').isDisabled());
    await height.fill('');
    await height.pressSequentially('63.5');
    await readyStatus(page, 'Box preview ready');
    await solids.first().waitFor({ state: 'attached' });
    assert.equal(await f('box-total').innerText(), 'Box + panel · 82.55 mm tall');
    assert.equal(await f('mounting-mode').inputValue(), 'portable');
    await f('undo').click();
    assert.equal(await solids.count(), 0);
    assert.equal(await height.inputValue(), '');
    await f('redo').click();
    assert.equal(await height.inputValue(), '63.5');
    await f('internals').check();
    assert.ok((await f('lid-model').locator('.lid-ring').count()) > 0);
    await f('internals').uncheck();
    await checkAccessibility(page, 'Compact box inspector');
    await f('save').click();
    await readyStatus(page, 'Saved enclosure');
    await f('close').click();
    await f('planner').waitFor({ state: 'detached' });
    const stage = page.locator('#model-stage');
    await stage.locator('[data-kind="case"]').first().waitFor({ state: 'attached' });
    // Resizing after the inspector closes can replace every projected face.
    const opacity = () =>
      stage.evaluate((svg) => {
        const face = svg.querySelector('[data-kind="case"]');
        if (!face) throw Error('Missing enclosure after preview');
        return Number.parseFloat(getComputedStyle(face).fillOpacity);
      });
    assert.equal(await opacity(), 1);
    await page.locator('#model-internals').check();
    assert.ok((await opacity()) < 1);
    await page.reload();
    await studioChoice(page, 'Millimeters');
    await open(page);
    const doc = await download(page);
    assert.deepEqual(doc.body, {
      kind: 'rectangular',
      width: doc.source.design.panel.width,
      depth: doc.source.design.panel.depth,
      rearTop: 2.5,
      frontTop: 2.5,
      wallThickness: null,
      baseThickness: null,
      usableInterior: null,
    });
    assert.deepEqual(doc.pose, { x: 0, y: 0, zRear: 3.25, zFront: 3.25 });
    assert.equal(doc.accessStrategy, 'unknown');
    assert.deepEqual(
      [doc.measurements.installation, doc.measurements.layers, doc.measurements.service],
      [null, null, null],
    );
    await f('wallThickness').fill('6.35');
    await f('preview').click();
    await readyStatus(page, 'Measurement preview updated');
    assert.ok(await height.isHidden());
    await f('undo').click();
    assert.ok(await height.isVisible());
    await height.fill('50.8');
    await readyStatus(page, 'Box preview ready');
    page.once('dialog', (d) => d.accept());
    await f('close').click();
    await f('planner').waitFor({ state: 'detached' });
    await open(page);
    assert.deepEqual(await download(page), doc);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('the cabinet adds the box under its displayed panel and applies the ledge pitch once', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const f = (id: string) => field(page, id);
  try {
    await page.goto(origin);
    await page.locator('#file').setInputFiles('examples/xbox-series-two-player.json');
    await page.locator('[data-id="p1-x"]').first().waitFor({ state: 'attached' });
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-bind').check();
    await page.locator('#cab-example').click();
    await page.locator('#cab-width').fill('25');
    await page.locator('#cab-width').press('Tab');
    await page.locator('#cab-edit-surfaces').click();
    await page.locator('#surface-place').click();
    await page.locator('#cab-stage [data-raised]').first().waitFor({ state: 'attached' });
    await studioChoice(page, 'Controller');
    await page.locator('#design-title').fill('Separate controller edit');
    await page.locator('#design-title').press('Tab');
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-edit-surfaces').click();
    await page.locator('#surface-enclosure').click();
    await f('box-height').waitFor();
    assert.match(await f('planner').innerText(), /Xbox Series/);
    assert.equal(await f('mounting-mode').inputValue(), 'cabinet-mounted');
    assert.ok(await f('use-deck').isHidden());
    await f('box-height').fill('3.625');
    await readyStatus(page, 'Box preview ready');
    assert.match(await f('box-total').innerText(), /4\.375 in/);
    assert.equal(await f('lid-model').locator('[data-raised]').count(), 30);
    assert.equal(await f('lid-model').locator('[data-panel-artwork]').count(), 1);
    await f('save').click();
    await f('use-deck').click();
    await page.locator('#cab-confirm').click();
    await page.locator('#cab-stage [data-kind="case"]').first().waitFor({ state: 'attached' });
    const mount = await page.locator('#cab-mount').innerText();
    assert.match(mount, /Mount 7\.125° \+ source 0°/);
    assert.match(mount, /Outside overhang · left 5 in · right 5 in/);
    await studioChoice(page, 'Controller');
    assert.equal(await page.locator('#design-title').inputValue(), 'Separate controller edit');
  } finally {
    await context.close();
  }
});

void test('Escape cancels 3D orbit and pan drags cleanly without changing design or history', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    await page.goto(origin);
    const stage = page.locator('#model-stage');
    await stage.waitFor();
    await page
      .locator('#model-details')
      .filter({ hasText: /Panel only|Matching/ })
      .waitFor();
    const box = required(await stage.boundingBox());
    const cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    const pose = () =>
      stage.evaluate((el) => ({
        label: el.getAttribute('aria-label'),
        viewBox: el.getAttribute('viewBox'),
        captured: el.hasPointerCapture(1),
      }));
    const start = await pose();
    assert.equal(await page.locator('#undo').isDisabled(), true);
    // Orbit drag cancelled by Escape restores pose, releases capture and ignores continued motion.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy + 30, { steps: 4 });
    assert.notEqual((await pose()).label, start.label);
    await page.keyboard.press('Escape');
    const afterOrbitEsc = await pose();
    assert.equal(afterOrbitEsc.label, start.label);
    assert.equal(afterOrbitEsc.viewBox, start.viewBox);
    assert.equal(afterOrbitEsc.captured, false);
    await page.mouse.move(cx + 160, cy + 70, { steps: 4 });
    assert.deepEqual(await pose(), afterOrbitEsc);
    await page.mouse.up();
    // Shift-pan drag cancelled by Escape restores viewBox and ignores continued motion.
    await page.keyboard.down('Shift');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy + 40, { steps: 4 });
    assert.notEqual((await pose()).viewBox, start.viewBox);
    await page.keyboard.press('Escape');
    const afterPanEsc = await pose();
    assert.equal(afterPanEsc.label, start.label);
    assert.equal(afterPanEsc.viewBox, start.viewBox);
    assert.equal(afterPanEsc.captured, false);
    await page.mouse.move(cx + 160, cy + 80, { steps: 4 });
    assert.deepEqual(await pose(), afterPanEsc);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    // Subsequent drag works normally, and no history entry was created.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 50, cy + 20, { steps: 4 });
    await page.mouse.up();
    assert.notEqual((await pose()).label, start.label);
    assert.equal(await page.locator('#undo').isDisabled(), true);
  } finally {
    await context.close();
  }
});
