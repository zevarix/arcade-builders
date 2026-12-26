import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, tab, resizeBeforeMenu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function run(check: (p: Page) => Promise<void>) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      acceptDownloads: true,
      reducedMotion: 'reduce',
    });
    const p = await context.newPage(),
      errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    context.setDefaultTimeout(15000);
    await p.goto('http://127.0.0.1:' + address.port);
    await p.locator('#studio-subject').waitFor();
    await check(p);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

const library = (p: Page) => p.locator('#project-library-dialog');
async function projects(p: Page) {
  await menu(p, 'File', 'Projects');
  await library(p).waitFor();
}
async function change(p: Page, n: number) {
  await tab(p, 'panel');
  await p.fill('#width', String(n));
  await p.locator('#width').press('Tab');
}
async function start(p: Page) {
  p.once('dialog', (d) => void d.accept());
  await p.locator('#library-work').press('Enter');
  await library(p).waitFor({ state: 'detached' });
}
void test('Controller working copies protect named snapshots, competing writes and the regular draft across reload', () =>
  run(async (p) => {
    await change(p, 20);
    await projects(p);
    await p.fill('#library-project-name', 'Travel stick');
    await p.click('#library-create');
    await p.locator('#library-status').filter({ hasText: 'Project saved' }).waitFor();
    await p.locator('#library-close').click();
    await change(p, 23);
    await projects(p);
    await start(p);
    assert.equal(await p.locator('#width').inputValue(), '20');
    assert.ok(await p.locator('#undo').isDisabled());
    await change(p, 21);
    await p
      .locator('#save-state')
      .filter({ hasText: 'Project draft' })
      .waitFor({ state: 'attached' });
    await p.reload();
    await p.locator('#studio-subject').waitFor();
    assert.equal(await p.locator('#width').inputValue(), '21');
    const other = await p.context().newPage();
    await other.goto(p.url());
    await projects(other);
    await start(other);
    await change(p, 22);
    await p
      .locator('#save-state')
      .filter({ hasText: 'Project draft' })
      .waitFor({ state: 'attached' });
    await change(other, 25);
    await other
      .locator('#save-state')
      .filter({ hasText: 'Project not saved' })
      .waitFor({ state: 'attached' });
    await other.close();
    await projects(p);
    assert.ok(await p.locator('#library-delete-project').isDisabled());
    assert.equal(await p.locator('#library-revision option').count(), 1);
    p.once('dialog', (d) => void d.accept());
    await p.click('#library-leave');
    await library(p).waitFor({ state: 'detached' });
    assert.equal(await p.locator('#width').inputValue(), '23');
    await resizeBeforeMenu(p, 390, 820);
    await projects(p);
    await checkAccessibility(p, 'Working copies and saved slots');
    await p.locator('#project-library-dialog summary').tap();
    p.once('dialog', (d) => void d.accept());
    await p.locator('#library-recover-slot').tap();
    await p.locator('#library-status').filter({ hasText: 'Saved slot copied' }).waitFor();
    assert.equal(await p.locator('#library-project option').count(), 2);
    await p.locator('#library-project').selectOption({ index: 0 });
    await start(p);
    assert.equal(await p.locator('#width').inputValue(), '22');
  }));

void test('An unreadable regular slot and a malformed project autosave can be recovered independently', () =>
  run(async (p) => {
    await change(p, 21);
    await p.evaluate(() => localStorage.setItem('arcade-planner/design-v12', 'broken'));
    await p.reload();
    await projects(p);
    await p.click('#project-library-dialog summary');
    const accept = (d: import('playwright').Dialog) => void d.accept();
    p.on('dialog', accept);
    await p.click('#library-recover-slot');
    await p.locator('#library-status').filter({ hasText: 'Saved slot copied' }).waitFor();
    await p.click('#library-work');
    await library(p).waitFor({ state: 'detached' });
    assert.equal(await p.locator('#width').inputValue(), '21');
    const id = await p.evaluate(() => sessionStorage.getItem('arcade-planner/project-tab-v1'));
    assert.ok(id);
    await projects(p);
    await p.click('#library-leave');
    await library(p).waitFor({ state: 'detached' });
    p.off('dialog', accept);
    const damage = () =>
      p.evaluate(
        async (key) =>
          new Promise<void>((resolve, reject) => {
            const request = indexedDB.open('arcade-planner-project-library');
            request.onsuccess = () => {
              const db = request.result,
                tx = db.transaction('snapshots-v1', 'readwrite');
              tx.objectStore('snapshots-v1').put({ id: 'damaged' }, 'draft:' + key);
              tx.oncomplete = () => {
                db.close();
                resolve();
              };
              tx.onabort = () => reject(Error('write failed'));
            };
            request.onerror = () => reject(Error('open failed'));
          }),
        id,
      );
    await damage();
    await projects(p);
    p.once('dialog', (d) => void d.dismiss());
    await p.click('#library-work');
    await p.locator('#library-status').filter({ hasText: 'damaged' }).waitFor();
    p.on('dialog', accept);
    await p.click('#library-work');
    await library(p).waitFor({ state: 'detached' });
    assert.equal(await p.locator('#width').inputValue(), '21');
    await projects(p);
    await p.click('#library-leave');
    await library(p).waitFor({ state: 'detached' });
    await damage();
    await projects(p);
    await p.click('#library-delete-project');
    await p.locator('#library-status').filter({ hasText: 'Project deleted' }).waitFor();
    assert.equal(
      await p.evaluate(() => localStorage.getItem('arcade-planner/design-v12')),
      'broken',
    );
  }));

async function download(p: Page, selector: string) {
  const ready = p.waitForEvent('download');
  await p.click(selector);
  const path = await (await ready).path();
  assert.ok(path);
  return readFile(path, 'utf8');
}

void test('Project eviction leaves the regular controller intact and warns on reload', () =>
  run(async (p) => {
    await change(p, 20);
    await projects(p);
    await p.fill('#library-project-name', 'Temporary');
    await p.click('#library-create');
    await p.locator('#library-status').filter({ hasText: 'Project saved' }).waitFor();
    await start(p);
    await change(p, 24);
    await p
      .locator('#save-state')
      .filter({ hasText: 'Project draft' })
      .waitFor({ state: 'attached' });
    await p.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.deleteDatabase('arcade-planner-project-library');
          request.onsuccess = () => resolve();
          request.onerror = request.onblocked = () => reject(Error('Database open'));
        }),
    );
    await change(p, 22);
    await p
      .locator('#save-state')
      .filter({ hasText: 'Project not saved' })
      .waitFor({ state: 'attached' });
    p.once('dialog', (d) => void d.accept());
    await p.reload();
    await p.locator('#studio-subject').waitFor();
    assert.equal(await p.locator('#width').inputValue(), '20');
    assert.match(await p.locator('#save-state').innerText(), /draft unavailable/);
  }));

void test('Editable textures and pointer crop with explicit bleed survive image storage', () =>
  run(async (p) => {
    await tab(p, 'artwork');
    await p.click('#panel-artwork');
    const pattern = p.locator('#panel-pattern-dialog');
    for (const name of ['Brushed', 'Pinstripe'])
      await pattern.getByRole('button', { name, exact: true }).click();
    await p.click('#artwork-apply');
    await p.click('#panel-image');
    const { default: sharp } = await import('sharp');
    const bytes = await sharp({
      create: { width: 80, height: 40, channels: 4, background: '#228833' },
    })
      .png()
      .toBuffer();
    await p
      .locator('#image-file')
      .setInputFiles({ name: 'local.png', mimeType: 'image/png', buffer: bytes });
    await p.locator('#image-apply:enabled').waitFor();
    await p.fill('#image-bleed', '-1');
    assert.ok(await p.locator('#image-apply').isDisabled());
    await p.fill('#image-bleed', '0.25');
    await p.getByRole('button', { name: 'Cover with bleed' }).click();
    const box = p.locator('#panel-image-dialog img');
    await box.scrollIntoViewIfNeeded();
    const rect = await box.boundingBox();
    assert.ok(rect);
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 20, y - 5);
    await p.mouse.up();
    const center = Number(await p.locator('#image-x').inputValue());
    assert.ok(center > 9);
    const output = await download(p, '#panel-image-dialog a[download]');
    assert.match(output, /viewBox="-0.25 -0.25 18.5 12.5"/);
    assert.match(output, /panel-image-clip"><rect x="-0.25" y="-0.25"/);
    await p.click('#image-apply');
    await p.locator('#panel-image-dialog').waitFor({ state: 'detached' });
    await p.reload();
    await tab(p, 'artwork');
    await p.click('#panel-image');
    await p.locator('#panel-image-dialog a[download]').waitFor();
    assert.equal(Number(await p.locator('#image-x').inputValue()), center);
    assert.equal(await p.locator('#image-bleed').inputValue(), '0');
    await p.setViewportSize({ width: 390, height: 820 });
    await checkAccessibility(p, 'Print bleed and crop controls');
  }));

void test('Private trial records reject mismatched plans and preserve unsaved work', () =>
  run(async (p) => {
    await tab(p, 'panel');
    await p.locator('#plan-enclosure').click();
    await p.locator('#enclosure-expand').click();
    const f = (id: string) => p.locator('#enclosure-' + id);
    await f('body-kind').selectOption('rectangular');
    await f('pose-kind').selectOption('measured');
    for (const [k, n] of Object.entries({
      width: 18,
      depth: 12,
      rearTop: 3,
      frontTop: 3,
      wallThickness: 0.5,
      baseThickness: 0.5,
      x: 0,
      y: 0,
      zRear: 3.75,
      zFront: 3.75,
    }))
      await f(k).fill(String(n));
    await f('preview').click();
    await f('save').click();
    await p.waitForFunction(() =>
      document.querySelector('#enclosure-status')?.textContent?.includes('Saved enclosure'),
    );

    await f('plan').click();
    await p.click('#plan-trial');
    await p.fill('#trial-operator', '<manual>');
    await p.fill('#trial-approval', 'Review');
    await p.click('#trial-json');
    await p
      .locator('#trial-editor [role="status"]')
      .filter({ hasText: 'clear approval' })
      .waitFor();
    await p.fill('#trial-0-observed', 'Observation');
    assert.equal(await p.locator('#trial-approval').inputValue(), '');
    const record = await download(p, '#trial-json');
    p.once('dialog', (d) => void d.dismiss());
    await p.click('#trial-close');
    assert.ok(await p.locator('#trial-editor').isVisible());
    const print = await download(p, '#trial-html');
    assert.match(print, /&lt;manual&gt;/);
    const upload = (source: string) =>
      p.locator('#trial-file').setInputFiles({
        name: 'trial.json',
        mimeType: 'application/json',
        buffer: Buffer.from(source),
      });
    await upload(record.replace('"enclosure"', '"dock"'));
    await p.locator('#trial-editor [role="status"]').filter({ hasText: 'matching plan' }).waitFor();
    await p.fill('#trial-operator', 'Changed');
    p.once('dialog', (d) => void d.dismiss());
    await upload(record);
    await p.locator('#trial-file:enabled').waitFor();
    assert.equal(await p.locator('#trial-operator').inputValue(), 'Changed');
    p.once('dialog', (d) => void d.accept());
    await upload(record);
    await p
      .locator('#trial-editor [role="status"]')
      .filter({ hasText: 'Loaded matching' })
      .waitFor();
    assert.equal(await p.locator('#trial-operator').inputValue(), '<manual>');
    await p.setViewportSize({ width: 390, height: 820 });
    await checkAccessibility(p, 'Private trial');
    assert.ok(
      await p.locator('#trial-editor').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.locator('#trial-close').press('Enter');
    // WebKit may focus the parent dialog until the queued close handler runs.
    await p.locator('#trial-editor').waitFor({ state: 'detached' });
    await p.locator('#plan-trial:focus').waitFor();
  }));
