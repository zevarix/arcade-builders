import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { Page, Browser } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { tab, menu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { parseDock } from './.build/editor/editor/dock-model.mjs';
import { parseEnclosureFile } from './.build/editor/editor/enclosure-measurements.mjs';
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

async function file(page: Page, id: string) {
  const waiting = page.waitForEvent('download');
  await page.locator('#' + id).click();
  const download = await waiting;
  return readFile(required(await download.path()), 'utf8');
}
async function savedStick(page: Page) {
  await tab(page, 'panel');
  await page.getByRole('button', { name: 'Plan enclosure', exact: true }).click();
  const f = (id: string) => page.locator('#enclosure-' + id);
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
  await page.waitForFunction(() =>
    document.querySelector('#enclosure-status')?.textContent?.includes('Saved enclosure'),
  );
  const original = await file(page, 'enclosure-export');
  await f('close').click();
  await f('planner').waitFor({ state: 'hidden' });
  return original;
}
async function openDock(page: Page) {
  await tab(page, 'panel');
  await page.getByRole('button', { name: 'Plan dock', exact: true }).click();
  await page.getByRole('dialog', { name: 'Dock planner' }).waitFor();
}
async function status(page: Page, words: string) {
  await page.waitForFunction(
    (t) => document.querySelector('#dock-status')?.textContent?.includes(t),
    words,
    { timeout: 6500 },
  );
}
const dock = (page: Page) => (id: string) => page.locator('#dock-' + id);
const jsonFile = (text: string) => ({
  name: 'measured.json',
  mimeType: 'application/json',
  buffer: Buffer.from(text),
});
async function plan(page: Page) {
  const f = dock(page);
  await f('add-saved').click();
  await status(page, 'Enclosure placed');
  for (const [k, n] of Object.entries({ width: 36.625, depth: 14, height: 6, x: 0.125, y: 1 }))
    await f(k).fill(String(n));
  await f('exit').selectOption('front');
  await f('distance').fill('13');
  for (const [key, title] of [
    ['gap', 'Required gaps'],
    ['loss', 'Receiver tolerances'],
    ['growth', 'Stick tolerances'],
  ] as const) {
    await f('planner').locator('summary').filter({ hasText: title }).click();
    await f(key + '-zero').click();
  }
  for (const [k, n] of Object.entries({
    'gap-left': 0.125,
    'gap-right': 0.125,
    between: 0.25,
    'growth-right': 0.0625,
  }))
    await f(k).fill(String(n));
  assert.ok(await f('save').isDisabled());
  await f('preview').click();
  await status(page, 'Dock preview updated');
  await f('duplicate').click();
  await status(page, 'Same enclosure');
  assert.match(await f('seated').innerText(), /Conflict/);
  await f('x').fill('18.4375');
  await f('exit').selectOption('left');
  await f('distance').fill('37');
  await f('preview').click();
  await status(page, 'Dock preview updated');
  assert.doesNotMatch(await f('seated').innerText(), /Conflict/);
  assert.match(await f('path').innerText(), /Conflict/);
  const moving = page.locator('[data-dock-view="top"] [data-dock-shape="selected"]');
  const x = await moving.getAttribute('x');
  await f('travel').press('End');
  assert.notEqual(await moving.getAttribute('x'), x);
  await f('exit').selectOption('front');
  await f('distance').fill('13');
  await f('preview').click();
  await status(page, 'Dock preview updated');
  assert.doesNotMatch((await f('path').textContent()) ?? '', /Conflict/);
  await f('save').click();
  await status(page, 'Saved dock');
}

void test('two sticks move independently, keep their source, export, rebind one and recover', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    f = dock(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    const original = await savedStick(page);
    const design = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    const before = await design();
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.includes('/editor/dock-')),
      ),
      false,
    );
    await openDock(page);
    await plan(page);
    await checkAccessibility(page, 'two seated sticks');
    const raw = await file(page, 'dock-export'),
      result = await parseDock(raw);
    assert.equal(result.slots.length, 2);
    assert.equal(result.sources.length, 1);
    assert.equal(result.slots[1]?.at.x, 18.4375);
    assert.match(await file(page, 'dock-report-file'), /seated/);
    await f('close').click();
    await f('planner').waitFor({ state: 'hidden' });
    await menu(page, 'File', 'Plan dock');
    await f('slot').waitFor();
    assert.equal(await f('slot').locator('option').count(), 2);
    await f('source-action').selectOption('replace');
    const other = { ...(await parseEnclosureFile(original)), label: 'Later revision' };
    await f('source-file').setInputFiles(jsonFile(JSON.stringify(other)));
    await status(page, 'Replacement preview');
    const rebound = await parseDock(await file(page, 'dock-export'));
    assert.equal(rebound.sources.length, 2);
    assert.equal(rebound.slots[0]?.path, null);
    assert.deepEqual(rebound.slots[1], result.slots[1]);
    await f('undo').click();
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), result);
    await f('redo').click();
    await f('save').click();
    await status(page, 'Saved dock');
    await f('recovery').selectOption({ index: 1 });
    await f('restore').click();
    await status(page, 'Recovery preview');
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), result);
    await f('reload').click();
    await status(page, 'Reloaded');
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), rebound);
    await f('close').click();
    await f('planner').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Plan enclosure', exact: true }).click();
    assert.deepEqual(
      await parseEnclosureFile(await file(page, 'enclosure-export')),
      await parseEnclosureFile(original),
    );
    assert.equal(await design(), before);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
void test('narrow metric dock accepts a portable document, rejects bad files and fits the viewport', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 760 },
    hasTouch: true,
  });
  const page = await context.newPage(),
    f = dock(page);
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    await savedStick(page);
    await page.locator('#units').selectOption('mm');
    await openDock(page);
    await f('add-saved').click();
    await status(page, 'Enclosure placed');
    await f('width').fill('914.4');
    await f('preview').click();
    await status(page, 'Dock preview updated');
    const raw = await file(page, 'dock-export');
    const doc = await parseDock(raw);
    assert.equal(doc.receiver.width, 36);
    await f('new').click();
    await status(page, 'Empty dock');
    await f('import').setInputFiles(jsonFile(raw));
    await status(page, 'Imported dock');
    await f('import').setInputFiles(jsonFile('{}'));
    await page.waitForFunction(
      () => !document.querySelector('#dock-status')?.textContent?.includes('Imported dock'),
    );
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), doc);
    for (const item of await f('planner').locator('details').all())
      await item.evaluate((e) => e.setAttribute('open', ''));
    await f('connector').check();
    await f('support').check();
    await f('add-obstacle').click();
    const overflow = () =>
      f('planner')
        .locator('.enclosure-scroll')
        .evaluate((e) => e.scrollWidth - e.clientWidth);
    assert.ok((await overflow()) <= 1, 'measurement fields fit');
    await f('revert').click();
    assert.ok((await overflow()) <= 1, 'drawings fit');
    await checkAccessibility(page, 'dock on a narrow screen');
  } finally {
    await context.close();
  }
});
