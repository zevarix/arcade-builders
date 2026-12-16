import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { required } from './tests/tooling-helpers.mts';

void test('cabinet pitch, revisions and responsive 3D stay independent of controller edits', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const item = (id: string) => page.locator('#cab-' + id);
    const scope = page.locator('#studio-subject');
    const start = async () => {
      await page.goto('http://127.0.0.1:' + address.port);
      await scope.waitFor();
    };
    await start();
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((o) => o.name.includes('/cabinet-')),
      ),
      false,
    );
    await page.locator('#d-multi').click();
    await page.locator('#model-stage [data-raised="b2"]').click();
    assert.equal(await page.locator('#model-stage [data-raised][data-picked]').count(), 2);
    await menu(page, 'File', 'New cabinet');
    await item('bind').check();
    await item('example').click();
    await page.locator('#cab-stage [data-ledge]').waitFor();
    await item('views').getByText('2D', { exact: true }).click();
    await item('profile').waitFor();
    const edit = async (id: string, value: string) => {
      await item(id).fill(value);
      await item(id).press('Tab');
    };
    assert.equal(await item('front').inputValue(), '34.5');
    assert.match(await item('summary').innerText(), /37 in/);
    const points = () => item('profile').getAttribute('points');
    const original = await points();
    const handle = required(await page.locator('#cab-drawing [data-station="2"]').boundingBox());
    const x = handle.x + handle.width / 2,
      y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 14, { steps: 3 });
    await page.mouse.up();
    assert.ok(Number(await item('front').inputValue()) < 34.5);
    await item('undo').click();
    assert.equal(await points(), original);
    await edit('pitch', '0');
    assert.equal(await item('front').inputValue(), '36');
    assert.notEqual(await points(), original);
    await item('undo').click();
    assert.equal(await points(), original);
    await edit('run', '0');
    assert.match(await item('message').innerText(), /positive/);
    assert.equal(await points(), original);
    await page.locator('#units').selectOption('mm');
    assert.equal(await item('run').inputValue(), '304.8');
    await page.locator('#units').selectOption('in');
    await item('save').click();
    await item('message').filter({ hasText: 'Saved' }).waitFor();
    await checkAccessibility(page, 'Cabinet shell');
    for (const view of ['Front', 'Plan', '3D']) {
      await item('views').getByText(view, { exact: true }).click();
      await page.locator('#cab-viewport [data-ledge]').first().waitFor({ state: 'attached' });
    }
    const stage = item('stage');
    const initial = await stage.getAttribute('aria-label');
    await stage.press('ArrowLeft');
    assert.notEqual(await stage.getAttribute('aria-label'), initial);
    await stage.press('Home');
    await stage.press('Escape');
    assert.equal(await stage.getAttribute('aria-label'), initial);
    for (const width of [960, 781, 780, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await item('inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    }
    await checkAccessibility(page, 'Cabinet narrow orbit');
    await page.setViewportSize({ width: 1360, height: 880 });
    const download = async () => {
      const file = page.waitForEvent('download');
      await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await file).path()), 'utf8');
    };
    const text = await download();
    const doc = await cabinetCodec.parse(text);
    assert.ok(doc.source);
    await scope.selectOption('controller');
    await page.locator('#model-stage').waitFor();
    assert.equal(await page.locator('#model-stage [data-raised][data-picked]').count(), 2);
    await page.locator('#d-select').click();
    await page.locator('[data-view="2d"]').click();
    const part = page.locator('#layout .component[data-id="b1"]');
    await part.focus();
    const before = await part.getAttribute('transform');
    await part.press('ArrowRight');
    await scope.selectOption('cabinet');
    await item('source-status')
      .filter({ hasText: 'Source changed' })
      .waitFor({ state: 'attached' });
    assert.equal(await download(), text);
    await scope.selectOption('controller');
    await page.locator('#undo').click();
    assert.equal(await part.getAttribute('transform'), before);
    await page.reload();
    await scope.selectOption('cabinet');
    await page.locator('#cab-stage [data-ledge]').waitFor();
    assert.equal(await download(), text);
    await item('file').setInputFiles({
      name: 'wrong.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{}'),
    });
    await item('message')
      .filter({ hasText: /Unexpected cabinet/ })
      .waitFor();
    assert.equal(await download(), text);
    await menu(page, 'File', 'New cabinet');
    await item('blank').click();
    await item('run').waitFor();
    assert.equal(await item('run').inputValue(), '');
    await context.setOffline(true);
    await item('file').setInputFiles({
      name: 'saved.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
    await item('confirm').click();
    assert.equal(await download(), text);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
