import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function copy(page: Page) {
  const pending = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return readFile(required(await (await pending).path()), 'utf8');
}
async function open(mobile: boolean, check: (page: Page) => Promise<void>) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext(
      mobile
        ? { ...touchContext, viewport: { width: 320, height: 690 }, colorScheme: 'dark' }
        : { viewport: { width: 1320, height: 860 }, colorScheme: 'light' },
    );
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-legends').press('Enter');
    await page.locator('#legends[open] .lg-tile').first().waitFor();
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
async function gridFits(page: Page) {
  const tiles = page.locator('#legends .lg-tile:visible');
  assert.equal(await tiles.count(), legends.length);
  assert.ok(
    await tiles.evaluateAll((items) =>
      items.every((el) => {
        const rect = el.getBoundingClientRect();
        return (
          el.scrollHeight <= el.clientHeight + 1 &&
          Array.from(el.children).every((child) => {
            const r = child.getBoundingClientRect();
            return (
              r.top >= rect.top &&
              r.bottom <= rect.bottom &&
              r.left >= rect.left &&
              r.right <= rect.right
            );
          })
        );
      }),
    ),
  );
  const ids = await page.locator('#legends svg [id]').evaluateAll((els) => els.map((e) => e.id));
  assert.equal(new Set(ids).size, ids.length);
}
void test('Cabinet Legends combines all five filters, recovers empty results and rotates the selected example', async () => {
  await open(false, async (page) => {
    const dialog = page.locator('#legends');
    await gridFits(page);
    const tiles = dialog.locator('.lg-tile:visible');
    const search = dialog.getByRole('searchbox');
    await search.fill('Mortal Kombat');
    assert.equal(await tiles.count(), 2);
    await dialog.getByRole('button', { name: 'Filters' }).click();
    for (const [name, label] of [
      ['Manufacturer', 'Midway'],
      ['Players', '2 players'],
      ['Collection', 'Fighting'],
      ['Era', '1990s'],
      ['Screen', '27″'],
    ] as const)
      await dialog.getByRole('combobox', { name }).selectOption({ label });
    assert.equal(await tiles.count(), 1);
    assert.equal(await tiles.first().getAttribute('data-preset'), 'umk3');
    await tiles.first().press('Enter');
    assert.equal(await dialog.locator('h2').textContent(), 'Run circuit');
    assert.ok(await dialog.locator('h2').evaluate((e) => e === document.activeElement));
    await page.keyboard.press('Tab');
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
      'Rotate left',
    );
    await page.keyboard.press('Enter');
    const svg = dialog.locator('.lg-object > svg');
    assert.equal(await svg.getAttribute('data-yaw'), '2');
    await dialog.getByRole('slider').press('ArrowRight');
    assert.equal(await svg.getAttribute('data-yaw'), '3');
    const box = required(await svg.boundingBox());
    await page.mouse.move(box.x + 50, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 60, { steps: 4 });
    await page.mouse.up();
    assert.ok(Number(await svg.getAttribute('data-yaw')) > 3);
    await dialog.getByRole('button', { name: 'Reset view' }).click();
    assert.equal(await svg.getAttribute('data-yaw'), '32');
    await checkAccessibility(page, 'Cabinet Legends filter and rotation');
    await search.fill('no such machine');
    assert.equal(await tiles.count(), 0);
    assert.equal(await dialog.locator('.primary').isEnabled(), false);
    await dialog.getByRole('button', { name: 'Clear all' }).click();
    await gridFits(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await page.locator('#cab-starter').inputValue(), 'upright');
    await page.locator('#cab-example').click();
    await page.locator('#cab-base').waitFor();
  });
});

void test('Cabinet Legends on a phone preserves edits through cancel, undo, redo, reload and offline import', async () => {
  await open(true, async (page) => {
    const gallery = page.locator('#legends');
    const preset = (id: string) => gallery.locator('[data-preset="' + id + '"]');
    const checkWidth = async () =>
      assert.ok(
        await gallery.evaluate((e) =>
          [e, ...e.querySelectorAll('.lg-grid,.lg-detail,.lg-browse,.lg-options')].every(
            (child) => child.scrollWidth <= child.clientWidth + 1,
          ),
        ),
      );
    await gridFits(page);
    await gallery.locator('.lg-search button').tap();
    await checkWidth();
    await preset('dock').tap();
    assert.equal(await gallery.locator('.lg-object [data-legend-panel]').count(), 2);
    await gallery.getByRole('button', { name: 'Rotate right' }).tap();
    assert.equal(await gallery.locator('.lg-object > svg').getAttribute('data-yaw'), '62');
    await gallery.locator('.lg-back').tap();
    await preset('mk2').tap();
    await checkWidth();
    await checkAccessibility(page, 'Phone cabinet preview');
    await gallery.locator('.primary').tap();
    const base = page.locator('#cab-base');
    await base.fill('23');
    await base.press('Tab');
    const edited = await copy(page);
    const first = await cabinetCodec.parse(edited);
    assert.equal(first.shell.base, 23);
    assert.equal(
      first.players?.stations[1]?.controls.filter((c) => c.assignment === 'Block').length,
      1,
    );
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-legends').tap();
    await preset('xmen').tap();
    assert.match(await gallery.locator('.lg-notice').innerText(), /Midnight fighter/);
    await gallery.getByRole('button', { name: 'Cancel' }).tap();
    await page.locator('#cab-cancel').tap();
    assert.equal(await copy(page), edited);
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-legends').tap();
    await preset('xmen').tap();
    await gallery.locator('.primary').tap();
    assert.equal((await cabinetCodec.parse(await copy(page))).players?.stations.length, 6);
    await menu(page, 'Edit', 'Undo');
    assert.equal(await copy(page), edited);
    await menu(page, 'Edit', 'Redo');
    assert.equal(await base.inputValue(), '28');
    await menu(page, 'Edit', 'Undo');
    await menu(page, 'File', 'Save cabinet');
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await base.waitFor();
    assert.equal(await copy(page), edited);
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-legends').tap();
    await preset('dock').tap();
    await gallery.getByLabel('Include current controller').check();
    await gallery.locator('.primary:enabled').waitFor();
    assert.equal(await gallery.locator('.lg-object [data-legend-panel]').count(), 1);
    await gallery.locator('.primary').tap();
    const linked = await cabinetCodec.parse(await copy(page));
    assert.ok(linked.source);
    assert.ok(!linked.players && !linked.mount);
    await page.context().setOffline(true);
    await page.locator('#cab-file').setInputFiles({
      name: 'fighter.json',
      mimeType: 'application/json',
      buffer: Buffer.from(edited),
    });
    await page.locator('#cab-confirm').press('Enter');
    assert.equal(await copy(page), edited);
  });
});

void test('A phone workspace menu stays aligned while the deferred 3D model loads', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    const page = await browser.newPage({ ...touchContext, viewport: { width: 320, height: 690 } });
    page.setDefaultTimeout(12000);
    await page.route('**/studio-model.mjs', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('http://127.0.0.1:' + address.port, { waitUntil: 'domcontentloaded' });
    const anchor = page.locator('#studio-subject');
    const flyout = page.locator('#flyout');
    await anchor.tap();
    const cabinet = flyout.getByRole('menuitemradio', { name: 'Cabinet', exact: true });
    await cabinet.waitFor();
    const start = required(await anchor.boundingBox());
    const menuStart = required(await flyout.boundingBox());
    assert.equal(await page.locator('#model-stage').count(), 0);
    release();
    await page.locator('#model-stage').waitFor();
    assert.deepEqual(await anchor.boundingBox(), start);
    assert.deepEqual(await flyout.boundingBox(), menuStart);
    assert.ok(await cabinet.isVisible());
    await cabinet.tap();
    await page.locator('#cab-example').waitFor();
  } finally {
    release();
    await browser.close();
    server.close();
  }
});
