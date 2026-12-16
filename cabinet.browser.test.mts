import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice, menu } from './tests/workspace.mts';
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
    // Inspect the very first frame before any ResizeObserver callback can correct the scale.
    const firstFrames = await item('views').evaluate((bar) =>
      ['3D', '2D'].map((view) => {
        const button = Array.from(bar.querySelectorAll('button')).find(
          (b) => b.textContent === view,
        );
        if (!button) throw Error('Missing view button');
        button.click();
        const svg = document.querySelector(view === '3D' ? '#cab-stage' : '#cab-drawing');
        if (!(svg instanceof SVGSVGElement) || !svg.parentElement) throw Error('Missing drawing');
        return [svg.viewBox.baseVal.height, svg.parentElement.clientHeight];
      }),
    );
    for (const [height, available] of firstFrames) assert.equal(height, available);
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
    await studioChoice(page, 'Millimeters');
    assert.equal(await item('run').inputValue(), '304.8');
    await studioChoice(page, 'Inches');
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
    await studioChoice(page, 'Controller');
    await page.locator('#model-stage').waitFor();
    assert.equal(await page.locator('#model-stage [data-raised][data-picked]').count(), 2);
    await page.locator('#d-select').click();
    await page.locator('[data-view="2d"]').click();
    const part = page.locator('#layout .component[data-id="b1"]');
    await part.focus();
    const before = await part.getAttribute('transform');
    await part.press('ArrowRight');
    await studioChoice(page, 'Cabinet');
    await item('source-status')
      .filter({ hasText: 'Source changed' })
      .waitFor({ state: 'attached' });
    assert.equal(await download(), text);
    await studioChoice(page, 'Controller');
    await page.locator('#undo').click();
    assert.equal(await part.getAttribute('transform'), before);
    await page.reload();
    await studioChoice(page, 'Cabinet');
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

void test('workspace and units use the studio flyout with keyboard, touch and focus return', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 860 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(4800);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);
    const scope = page.locator('#studio-subject'),
      units = page.locator('#units'),
      flyout = page.locator('#flyout'),
      checked = flyout.locator('[aria-checked=true]');
    await scope.waitFor();
    assert.equal(await scope.getAttribute('aria-controls'), 'flyout');
    await scope.press('ArrowDown');
    assert.equal(await checked.innerText(), 'Controller');
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.ok(await scope.evaluate((b) => document.activeElement === b));
    await scope.click();
    await scope.click();
    assert.ok(await flyout.isHidden());
    await page.locator('#menu-View').click();
    assert.ok(await flyout.isVisible());
    await units.click();
    assert.equal(await checked.innerText(), 'Inches');
    assert.equal(await page.locator('#menu-View').getAttribute('aria-expanded'), 'false');
    await checkAccessibility(page, 'Units menu');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await units.innerText(), 'Millimeters');
    assert.match(await page.locator('#dimensions').innerText(), /457.2/);
    await scope.tap();
    await flyout.getByText('Cabinet').tap();
    await page.locator('#cab-example').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await scope.innerText(), 'Controller');
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-stage [data-ledge]').waitFor();
    assert.equal(await scope.innerText(), 'Cabinet');
    for (const width of [780, 390, 320]) {
      await page.setViewportSize({ width, height: 760 });
      for (const anchor of [units, scope]) {
        await anchor.tap();
        await flyout.waitFor();
        const button = required(await anchor.boundingBox()),
          menu = required(await flyout.boundingBox());
        assert.ok(
          menu.x >= 0 && menu.x + menu.width <= width && menu.y >= 0 && menu.y + menu.height <= 760,
        );
        assert.ok(
          anchor === units ? menu.y + menu.height <= button.y : menu.y >= button.y + button.height,
        );
        assert.equal(await checked.innerText(), anchor === units ? 'Millimeters' : 'Cabinet');
        await page.keyboard.press('Escape');
      }
    }
    await units.tap();
    await flyout.getByText('Inches').tap();
    assert.equal(await page.locator('#cab-width').inputValue(), '38.5');
    await scope.tap();
    await page.locator('#cab-stage').tap();
    assert.ok(await flyout.isHidden());
    await studioChoice(page, 'Controller');
    await page.locator('#model-stage').waitFor();
    assert.equal(await units.innerText(), 'Inches');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('cabinet surfaces, artwork and a snapped controller survive orbit, pitch, history and offline reload', async () => {
  const server = await serve(),
    address = server.address();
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
    const surface = (id: string) => page.locator('#surface-' + id);
    const placed = page.locator('#cab-stage [data-preview-pitch]');
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await item('example').click();
    await item('tab-cab-source').click();
    await item('replace').click();
    await placed.waitFor();
    assert.equal(await placed.locator('[data-raised]').count(), 9);
    assert.equal(await placed.locator('[data-panel-artwork]').count(), 1);
    assert.ok(
      Math.abs(
        Number(await placed.getAttribute('data-preview-pitch')) -
          (Math.atan(1.5 / 12) * 180) / Math.PI,
      ) < 1e-7,
    );
    await item('undo').click();
    await placed.waitFor({ state: 'detached' });
    await item('redo').click();
    await item('tab-cab-shape').click();
    await item('pitch').fill('12');
    await item('pitch').press('Tab');
    assert.ok(Math.abs(Number(await placed.getAttribute('data-preview-pitch')) - 12) < 0.01);
    await item('width').fill('17');
    await item('width').press('Tab');
    assert.match(await item('guide').innerText(), /Overhang/);
    await item('undo').click();
    await item('edit-surfaces').click();
    assert.equal(await surface('plain').getAttribute('aria-pressed'), 'true');
    await surface('all').click();
    await surface('walnut').click();
    await surface('copy').click();
    await item('camera-face').selectOption('front');
    const panel = page.locator('#cab-stage [data-cab-face="front"] polygon').first();
    const bounds = required(await panel.boundingBox());
    // Browser hit boxes may include the stroke. Measure the projected SVG geometry.
    function geometry(e: Element) {
      if (!(e instanceof SVGPolygonElement)) throw Error('Expected a panel polygon.');
      const { x, width } = e.getBBox();
      return { center: x + width / 2, width };
    }
    const front = await panel.evaluate(geometry);
    const slab = await placed.locator('[data-face="0"]').evaluate(geometry);
    assert.ok(Math.abs(front.center - slab.center) < 0.001);
    assert.ok(Math.abs(slab.width / front.width - 18 / 37) < 0.00001);
    const x = bounds.x + bounds.width / 2,
      y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 44, y);
    await page.mouse.up();
    assert.equal(await surface('face-right').getAttribute('aria-pressed'), 'true');
    await item('camera-face').selectOption('front');
    await panel.tap();
    assert.equal(await surface('face-front').getAttribute('aria-pressed'), 'true');
    await surface('steel').click();
    await surface('tint').fill('#aa4422');
    await surface('file').setInputFiles('brand/web/logo-studio.webp');
    const art = page.locator('#cab-stage [data-cab-art="front"]');
    await art.waitFor();
    assert.ok((await art.getAttribute('href'))?.startsWith('data:image/png;base64,'));
    await surface('remove').click();
    await art.waitFor({ state: 'detached' });
    await item('undo').click();
    await art.waitFor();
    await surface('toggle').click();
    await art.waitFor({ state: 'detached' });
    await surface('toggle').click();
    await art.waitFor();
    await item('camera-reset').click();
    for (const view of ['Side', 'Plan', 'Front', '3D']) {
      await item('views').getByText(view, { exact: true }).click();
      await page
        .locator(
          '#cab-viewport [data-cab-face="' +
            (view === 'Side' ? 'left' : view === 'Plan' ? 'top' : 'front') +
            '"]',
        )
        .first()
        .waitFor();
    }
    const pending = page.waitForEvent('download');
    await menu(page, 'File', 'Export cabinet JSON');
    const json = await readFile(required(await (await pending).path()), 'utf8');
    const saved = await cabinetCodec.parse(json);
    assert.equal(saved.surfaces?.faces.front.texture, 'steel');
    assert.equal(saved.surfaces?.faces.front.color, '#aa4422');
    assert.equal(saved.surfaces?.faces.left.texture, 'walnut');
    assert.equal(saved.surfaces?.preview, true);
    await item('save').click();
    await item('message').filter({ hasText: 'Saved' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await art.waitFor();
    await placed.waitFor();
    await item('edit-surfaces').click();
    await checkAccessibility(page, 'Cabinet surface finishes');
    await context.setOffline(true);
    await page.setViewportSize({ width: 320, height: 810 });
    assert.ok(
      await item('pane').evaluate((e) => e.clientHeight >= 190),
      'Room to pick a face and texture on a phone',
    );
    await surface('face-front').tap();
    await surface('remove').tap();
    await surface('plain').tap();
    assert.equal(await page.locator('#cab-finish-front').count(), 0);
    await surface('open').tap();
    await surface('hide').tap();
    await placed.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#cab-stage [data-cab-face="front"]').count(), 0);
    for (const id of ['scene', 'inspector', 'pane'])
      assert.ok(await item(id).evaluate((e) => e.scrollWidth <= e.clientWidth + 1), id);
    await item('file').setInputFiles({
      name: 'cabinet.json',
      mimeType: 'application/json',
      buffer: Buffer.from(json),
    });
    await item('confirm').click();
    await art.waitFor();
    await placed.waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
