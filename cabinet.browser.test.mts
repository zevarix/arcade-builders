import sharp from 'sharp';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import {
  cameraChoice,
  studioChoice,
  menu,
  resizeBeforeMenu,
  chooseButtonReference,
} from './tests/workspace.mts';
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
    await page.locator('#views [data-view="2d"]').click();
    const part = page.locator('#layout .component[data-id="b1"]');
    await part.focus();
    const before = await part.getAttribute('transform');
    await part.press('ArrowRight');
    await studioChoice(page, 'Cabinet');
    await item('source-status')
      .filter({ hasText: 'Source changed' })
      .waitFor({ state: 'attached' });
    assert.equal(await download(), text);
    await item('tab-cab-source').click();
    await page.setViewportSize({ width: 320, height: 820 });
    await item('replace').press('Enter');
    const replacement = page.getByRole('dialog', { name: 'Replace controller snapshot?' });
    await replacement.waitFor();
    assert.match(await replacement.innerText(), /1 changed, 0 added, 0 removed/);
    assert.ok(await replacement.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await item('cancel').press('Enter');
    assert.equal(await download(), text);
    await item('edit-surfaces').click();
    await page.locator('#surface-place').click();
    await item('confirm').click();
    const replaced = await download();
    const updated = await cabinetCodec.parse(replaced);
    assert.notEqual(updated.source?.sha256, doc.source.sha256);
    assert.deepEqual(updated.shell, doc.shell);
    await menu(page, 'Edit', 'Undo');
    assert.equal(await download(), text);
    await menu(page, 'Edit', 'Redo');
    assert.equal(await download(), replaced);
    await menu(page, 'Edit', 'Undo');
    await page.setViewportSize({ width: 1360, height: 880 });
    await studioChoice(page, 'Controller');
    await page.locator('#undo').click();
    assert.equal(await part.getAttribute('transform'), before);
    await page.locator('#design-title').fill('Alternate title');
    await page.locator('#design-title').press('Enter');
    await studioChoice(page, 'Cabinet');
    await item('tab-cab-source').click();
    await item('replace').click();
    await replacement.waitFor();
    assert.match(await replacement.innerText(), /0 changed, 0 added, 0 removed.*include title/s);
    await replacement.press('Escape');
    assert.equal(await download(), text);
    await studioChoice(page, 'Controller');
    await page.locator('#undo').click();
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
    // The open menu can cover the center of the drawing on a narrow screen.
    const stage = page.locator('#cab-stage');
    const bounds = required(await stage.boundingBox());
    const menu = required(await flyout.boundingBox());
    const top = Math.max(0, menu.y + menu.height - bounds.y);
    assert.ok(bounds.height > top);
    await stage.tap({ position: { x: bounds.width / 2, y: (top + bounds.height) / 2 } });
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
    await chooseButtonReference(page, 'b1', 'qanba-gravity-ks-30');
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
    const referenced = placed.locator('[data-raised="b1"]');
    assert.equal(await referenced.getAttribute('data-raised-evidence'), 'documented');
    const rx = async (type: string) =>
      Number(
        await referenced
          .locator('[data-' + type + '] ellipse')
          .first()
          .getAttribute('rx'),
      );
    assert.ok(Math.abs((await rx('cap')) / (await rx('rim')) - 25.5 / 33.6) < 1e-6);
    assert.equal(await referenced.locator('[data-legend]').textContent(), 'LP');

    await item('width').fill('17');
    await item('width').press('Tab');
    assert.match(await item('guide').innerText(), /Overhang/);
    await item('undo').click();
    await item('edit-surfaces').click();
    assert.equal(await surface('plain').getAttribute('aria-pressed'), 'true');
    await surface('all').click();
    await surface('walnut').click();
    await surface('copy').click();
    await cameraChoice(page, 'Front', true);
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
    await cameraChoice(page, 'Front', true);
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

void test('both ends of a wide deck stay above the side sheets on orbit and presets use the studio menu', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
    page.setDefaultTimeout(7000);
    const item = (id: string) => page.locator('#cab-' + id),
      flyout = page.locator('#flyout');
    await page.goto('http://127.0.0.1:' + address.port);
    const face = page.locator('#model-face');
    await face.tap();
    assert.equal(await flyout.getByRole('menuitemradio').count(), 7);
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.equal(await face.innerText(), 'Bottom');
    await page.locator('#model-reset').click();
    await page.locator('#file').setInputFiles('examples/xbox-series-two-player.json');
    await page.locator('[data-id="p1-x"]').first().waitFor({ state: 'attached' });
    await studioChoice(page, 'Cabinet');
    await item('bind').check();
    await item('example').click();
    for (const [id, n] of [
      ['width', '31'],
      ['height', '73'],
    ] as const) {
      await item(id).fill(n);
      await item(id).press('Tab');
    }
    assert.match(await item('guide').innerText(), /left 2 in · right 2 in/);
    assert.match(await page.locator('#eq-stock').innerText(), /5\.5 in/);
    await item('edit-surfaces').click();
    await page.locator('#surface-walnut').click();
    await page.locator('#surface-copy').click();
    const stage = item('stage'),
      box = required(await stage.boundingBox()),
      x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -100);
    await item('camera-zoom').filter({ hasText: '121%' }).waitFor();
    await page.mouse.wheel(0, -100);
    await item('camera-zoom').filter({ hasText: '147%' }).waitFor();
    for (const yaw of [24, -24]) {
      if (yaw < 0) {
        await page.mouse.down();
        await page.mouse.move(x + 80, y, { steps: 5 });
        await page.mouse.up();
      }
      assert.match(
        required(await stage.getAttribute('aria-label')),
        new RegExp('rotation ' + yaw + '°'),
      );
      // Probe the visible surface over each wall and both outside wings, in panel inches.
      const hits = await page.locator('#surface-panel-finish [data-panel-edge]').evaluate((e) => {
        if (!(e instanceof SVGGraphicsElement)) throw Error('Panel is missing');
        const matrix = e.getScreenCTM();
        if (!matrix) throw Error('No screen transform');
        return [0.35, 1.3, 2.35, 32.65, 33.7, 34.65].map((x) => {
          const p = new DOMPoint(x, 5.5).matrixTransform(matrix);
          return document
            .elementFromPoint(p.x, p.y)
            ?.closest('[data-cab-face]')
            ?.getAttribute('data-cab-face');
        });
      });
      assert.deepEqual(hits, ['deck', 'deck', 'deck', 'deck', 'deck', 'deck']);
    }
    await item('camera-face').press('ArrowDown');
    assert.equal(await flyout.locator('[aria-checked=true]').innerText(), 'Orbit');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator(':focus').getAttribute('id'), 'cab-camera-face');
    await item('tab-cab-shape').click();
    await item('right').fill('1.75');
    await item('right').press('Tab');
    assert.match(await item('guide').innerText(), /left 2\.5 in · right 1\.5 in/);
    await item('tab-cab-source').click();
    await page.getByText('Center on cabinet', { exact: true }).click();
    assert.match(await item('guide').innerText(), /left 2 in · right 2 in/);
    await item('undo').click();
    assert.match(await item('guide').innerText(), /left 2\.5 in/);
  } finally {
    await browser.close();
    server.close();
  }
});
void test('cabinet equipment keeps dimensions, removable parts and review evidence through edits and reload', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
    });
    const page = await context.newPage();
    const item = (id: string) => page.locator('#cab-' + id),
      panel = item('equipment'),
      stage = item('stage');
    const act = (name: string) => panel.getByRole('button', { name, exact: true }).click();
    page.setDefaultTimeout(7000);
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await item('example').click();
    await item('tab-cab-equipment').click();
    await act('Add display');
    assert.equal(await panel.getByLabel('Width', { exact: true }).first().inputValue(), '');
    assert.equal(await stage.locator('[data-gear]').count(), 0);
    await item('undo').click();
    await act('Try worked example');
    assert.equal(await stage.locator('[data-role=image]').count(), 1);
    const bezel = stage.locator('[data-gear=cover] polygon').first();
    await act('Bezel');
    const start = await bezel.getAttribute('points');
    await panel.getByRole('slider').press('End');
    assert.notEqual(await bezel.getAttribute('points'), start);
    await panel.getByRole('slider').press('Home');
    await act('Marquee');
    await act('Screen');
    assert.equal(await stage.locator('[data-role=screen]').count(), 1);
    await act('Hide in view');
    assert.equal(await stage.locator('[data-role=screen]').count(), 0);
    await act('Show in view');
    await act('Show spaces');
    assert.equal(await stage.locator('[data-mount-datum]').count(), 1);
    await act('Review');
    await act('Record dimensions');
    await panel.getByText('Recorded dimensions are current.').waitFor();
    await act('Display');
    const tilt = panel.getByLabel('Tilt (°)');
    await tilt.fill('11');
    await tilt.press('Tab');
    await panel.getByText(/Dimensions changed/).waitFor();
    await act('Review');
    await act('Display');
    assert.equal(await tilt.inputValue(), '11');
    await item('views').getByText('Side', { exact: true }).click();
    assert.equal(await item('drawing').locator('[data-role=body]').count(), 1);
    await item('views').getByText('3D', { exact: true }).click();
    await studioChoice(page, 'Millimeters');
    assert.equal(await panel.getByLabel('Width', { exact: true }).first().inputValue(), '863.6');
    await page.setViewportSize({ width: 320, height: 820 });
    for (const id of ['pane', 'scene', 'inspector'])
      assert.ok(await item(id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), id);
    await checkAccessibility(page, 'Equipment on a narrow screen');
    const exportCabinet = async () => {
      const download = page.waitForEvent('download');
      await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await download).path()), 'utf8');
    };
    const original = await exportCabinet();
    const snapshot = await cabinetCodec.parse(original);
    assert.ok(snapshot.equipment?.review && snapshot.equipment.marquee);
    await act('Marquee');
    await panel.getByRole('button', { name: 'Remove marquee' }).press('Enter');
    const removed = await exportCabinet();
    assert.deepEqual(await cabinetCodec.parse(removed), {
      ...snapshot,
      equipment: { ...snapshot.equipment, marquee: null },
    });
    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportCabinet(), original);
    await menu(page, 'Edit', 'Redo');
    assert.equal(await exportCabinet(), removed);
    await menu(page, 'File', 'Save cabinet');
    await item('message').filter({ hasText: 'Saved' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await item('tab-cab-equipment').click();
    assert.equal(await exportCabinet(), removed);
    await act('Marquee');
    await act('Add marquee');
    const replacement = await cabinetCodec.parse(await exportCabinet());
    assert.ok(replacement.equipment?.marquee);
    assert.notDeepEqual(replacement.equipment.marquee, snapshot.equipment.marquee);
    assert.deepEqual(replacement.equipment.display, snapshot.equipment.display);
    await item('file').setInputFiles({
      name: 'display-only.json',
      mimeType: 'application/json',
      buffer: Buffer.from(removed),
    });
    await item('confirm').click();
    assert.equal(await exportCabinet(), removed);
    await item('file').setInputFiles({
      name: 'with-marquee.json',
      mimeType: 'application/json',
      buffer: Buffer.from(original),
    });
    await item('confirm').click();
    assert.equal(await exportCabinet(), original);
    await item('tab-cab-equipment').click();
    await act('Display');
    await panel.getByText(/Dimensions changed/).waitFor();
    assert.equal(await tilt.inputValue(), '11');
    assert.equal(await stage.locator('[data-role=screen]').count(), 1);
    assert.equal(await stage.locator('[data-mount-datum]').count(), 0);
    await act('Remove display and bezel');
    assert.deepEqual(await cabinetCodec.parse(await exportCabinet()), {
      ...snapshot,
      equipment: { ...snapshot.equipment, display: null },
    });
    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportCabinet(), original);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('Escape cancels cabinet 3D orbit drag cleanly and subsequent drags still work', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(7000);
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    const stage = page.locator('#cab-stage');
    await stage.waitFor();
    await stage.locator('polygon').first().waitFor();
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
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy + 30, { steps: 4 });
    assert.notEqual((await pose()).label, start.label);
    await page.keyboard.press('Escape');
    const afterEsc = await pose();
    assert.equal(afterEsc.label, start.label);
    assert.equal(afterEsc.viewBox, start.viewBox);
    assert.equal(afterEsc.captured, false);
    await page.mouse.move(cx + 160, cy + 70, { steps: 4 });
    assert.deepEqual(await pose(), afterEsc);
    await page.mouse.up();
    // Subsequent drag works normally.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 50, cy + 20, { steps: 4 });
    await page.mouse.up();
    assert.notEqual((await pose()).label, start.label);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('cabinet review lazy-loads, toggles overlays, inspects travel, tracks stale evidence and passes a11y', async () => {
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
    page.setDefaultTimeout(7000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const item = (id: string) => page.locator('#cab-' + id);
    const panel = item('review');
    const overlay = page.locator('#cab-viewport [data-review-overlay="true"]');
    const act = (name: string) => panel.getByRole('button', { name, exact: true }).click();
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#studio-subject').waitFor();
    // Review modules and styles must stay lazy on the default Controller workspace.
    const lazyBefore = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .some((o) => o.name.includes('/review-') || o.name.includes('/review.css')),
    );
    assert.equal(lazyBefore, false, 'Review bundle must not load in Controller workspace');

    await studioChoice(page, 'Cabinet');
    await item('example').click();
    await page.locator('#cab-stage [data-ledge]').waitFor();
    await item('tab-cab-equipment').click();
    await item('equipment')
      .getByRole('button', { name: 'Try worked example', exact: true })
      .click();
    await item('tab-cab-review').click();
    await panel.getByRole('button', { name: 'Try worked example', exact: true }).waitFor();
    // Worked example is opt-in; empty review shows unknown/notice honestly.
    assert.match(await panel.innerText(), /Never treat cleared items as structural, thermal/i);
    await act('Try worked example');
    await overlay.waitFor();
    assert.equal(
      await overlay.evaluate((el) => getComputedStyle(el).pointerEvents),
      'none',
      'Review SVG overlay must not intercept pointer gestures',
    );
    // Ventilation overlay toggle works independently.
    const airCount = await overlay.locator('[data-rev-role="airpath"]').count();
    assert.ok(airCount > 0, 'Expected airpath overlay in worked example');
    await panel.getByLabel('Show vents & air paths').uncheck();
    assert.equal(await overlay.locator('[data-rev-role="airpath"]').count(), 0);
    await panel.getByLabel('Show vents & air paths').check();
    assert.equal(await overlay.locator('[data-rev-role="airpath"]').count(), airCount);

    // Clear a vent depth measurement -> stays unknown without hiding known items, then restore.
    await panel.locator('details summary').first().click();
    const depthInput = panel.locator('details input[type="number"]').nth(2);
    await depthInput.fill('');
    await depthInput.press('Tab');
    await panel.locator('.rev-badge[data-status="unknown"]').first().waitFor();
    await depthInput.fill('0.75');
    await depthInput.press('Tab');

    // Access sub-tab: door travel slider moves door panel, draws swept arc, and passes a11y (F-001).
    await act('Access');
    const slider = panel.locator('#rev-travel');
    await slider.waitFor();
    await checkAccessibility(page, 'Cabinet review Access');
    const doorPoly = overlay.locator('[data-rev-role="door"] polygon').first();
    const closedPts = await doorPoly.getAttribute('points');
    await slider.press('End');
    assert.notEqual(await doorPoly.getAttribute('points'), closedPts);
    assert.ok((await overlay.locator('[data-rev-arc]').count()) > 0, 'Expected door swing arc');
    await panel.getByLabel('Show doors').uncheck();
    assert.equal(await overlay.locator('[data-rev-role="door"]').count(), 0);
    await panel.getByLabel('Show doors').check();

    // Equipment removal path preview toggle & travel slider motion (F-003).
    const remSummary = panel
      .locator('details summary')
      .filter({ hasText: /removal/i })
      .first();
    await remSummary.click();
    await panel
      .locator('details')
      .filter({ hasText: /removal/i })
      .first()
      .getByRole('button', { name: 'Preview motion', exact: true })
      .click();
    const remPoly = overlay.locator('[data-rev-role="removal"] polygon').first();
    await remPoly.waitFor();
    await slider.press('Home');
    const remStart = await remPoly.getAttribute('points');
    await slider.press('End');
    assert.notEqual(
      await remPoly.getAttribute('points'),
      remStart,
      'Removal slider must move part',
    );
    await panel.getByLabel('Show removals').uncheck();
    assert.equal(await overlay.locator('[data-rev-role="removal"]').count(), 0);
    await panel.getByLabel('Show removals').check();

    // Support sub-tab: contact pads toggle, mass/overhang stats, and AB-08 projecting rear feet.
    await act('Support');
    assert.ok((await overlay.locator('[data-rev-role="contact"]').count()) > 0);
    await panel.getByLabel('Show support pads').uncheck();
    assert.equal(await overlay.locator('[data-rev-role="contact"]').count(), 0);
    await panel.getByLabel('Show support pads').check();
    assert.match(await panel.locator('.rev-stats').innerText(), /Measured mass/);
    for (const footName of ['Rear left foot', 'Rear right foot']) {
      const foot = panel.locator('details').filter({ hasText: footName }).first();
      await foot.locator('summary').click();
      const widthInput = foot.getByLabel('Width');
      await widthInput.fill('8');
      await widthInput.press('Tab');
    }

    // Transport sub-tab: passage frame renders, toggles independently, AB-08 projecting feet conflict (-2.5 in),
    // stripped envelope stays independent, and shared native select works (F-002).
    await act('Transport');
    assert.ok(
      (await overlay.locator('[data-rev-role="passage"]').count()) > 0,
      'Expected passage frame overlay',
    );
    await panel.getByLabel('Show passage frame').uncheck();
    assert.equal(await overlay.locator('[data-rev-role="passage"]').count(), 0);
    await panel.getByLabel('Show passage frame').check();
    assert.ok((await overlay.locator('[data-rev-role="passage"]').count()) > 0);
    const passageSummary = panel.locator('details summary').first();
    await passageSummary.click();
    await panel.getByLabel('Opening width').first().fill('41');
    await panel.getByLabel('Opening width').first().press('Tab');
    const ab8Card = panel.locator('.rev-card[data-status="conflict"]').first();
    await ab8Card.waitFor();
    assert.match(await ab8Card.innerText(), /Gap -2\.5 in/);
    const strippedBox = panel.getByLabel('Compare stripped envelope').first();
    await strippedBox.check();
    const stripCard = panel.locator('.rev-card[data-status="within entered limits"]').first();
    await stripCard.waitFor();
    assert.match(await stripCard.innerText(), /Gap 0\.5 in/);
    await strippedBox.uncheck();
    const orientSelect = panel.locator('details select').first();
    await orientSelect.selectOption('tilted');
    assert.equal(await orientSelect.inputValue(), 'tilted');
    await panel.locator('.rev-badge[data-status="unknown"]').first().waitFor();
    await orientSelect.selectOption('rotated');
    assert.equal(await orientSelect.inputValue(), 'rotated');
    await panel.getByLabel('Opening width').first().fill('20');
    await panel.getByLabel('Opening width').first().press('Tab');
    await panel.locator('.rev-badge[data-status="conflict"]').first().waitFor();

    // Evidence sub-tab: record observation -> edit shell -> flagged stale -> Undo restores current.
    await act('Evidence');
    await panel.getByLabel('Observed finding').fill('Rear intake stayed clear in 45 min test');
    await panel.getByLabel('Instrument / manual / date').fill('IR thermometer 2026-12-21');
    await act('Record observation');
    await panel.locator('.rev-evidence[data-current="true"]').waitFor();
    await item('tab-cab-shape').click();
    await item('width').fill('40');
    await item('width').press('Tab');
    await item('tab-cab-review').click();
    await panel.locator('.rev-stale').waitFor();
    assert.equal(await panel.locator('.rev-evidence[data-current="false"]').count(), 1);
    await item('undo').click();
    await panel.locator('.rev-evidence[data-current="true"]').waitFor();

    // Accessibility on desktop & narrow 320/390 px viewports without horizontal overflow.
    await checkAccessibility(page, 'Cabinet review desktop');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const id of ['pane', 'scene', 'inspector'])
        assert.ok(await item(id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), id);
    }
    await checkAccessibility(page, 'Cabinet review 320px');

    // JSON export/re-import round-trip preserves v5 review data & evidence.
    await page.setViewportSize({ width: 1360, height: 880 });
    const dl = page.waitForEvent('download');
    await menu(page, 'File', 'Export cabinet JSON');
    const exported = await readFile(required(await (await dl).path()), 'utf8');
    const parsed = await cabinetCodec.parse(exported);
    assert.equal(parsed.schemaVersion, 11);
    assert.ok(parsed.review);
    assert.equal(parsed.review.evidence.length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('cabinet keeps two independent artwork faces beyond the old shared 2 MiB limit', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    const cab = (id: string) => page.locator('#cab-' + id);
    const face = (id: string) => page.locator('#surface-' + id);
    const read = async () => {
      const dl = page.waitForEvent('download');
      await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await dl).path()), 'utf8');
    };
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await cab('tab-cab-review').click();
    await cab('review').getByRole('button', { name: 'Try worked example', exact: true }).click();
    await cab('tab-cab-equipment').click();
    await cab('equipment').getByRole('button', { name: 'Try worked example', exact: true }).click();
    await cab('edit-surfaces').click();
    for (const [side, source] of [
      ['right', 'brand/social-preview.jpg'],
      ['left', 'brand/banner-original.png'],
    ] as const) {
      await face('face-' + side).click();
      // Leave headroom above 2 MiB even with the smaller PNGs produced by Linux WebKit.
      const sideLength = side === 'right' ? 680 : 1024;
      const buffer = await sharp(source).resize(sideLength, sideLength).png().toBuffer();
      await face('file').setInputFiles({ name: side + '.png', mimeType: 'image/png', buffer });
      await page.waitForFunction(
        () =>
          document.querySelector('#surface-remove:not(:disabled)') ??
          document.querySelector('#cab-message')?.textContent?.includes('MiB'),
      );
      assert.equal(await face('remove').isEnabled(), true, await cab('message').innerText());
    }
    const json = await read();
    assert.ok(
      Buffer.byteLength(json) > 2 * 1024 * 1024,
      'Exported bytes ' + Buffer.byteLength(json),
    );
    const parsed = await cabinetCodec.parse(json);
    assert.ok(parsed.review && parsed.equipment && parsed.schemaVersion === 11);
    assert.match(await face('usage').innerText(), /of 16 MiB used/);
    const images = required(parsed.surfaces).faces;
    assert.ok(images.left.art && images.right.art && images.left.art !== images.right.art);
    await cab('edit-history').click();
    assert.match(await cab('timeline').locator('[aria-current]').innerText(), /Edit surfaces/);
    await page.keyboard.press('Escape');
    await cab('undo').click();
    assert.ok(await face('remove').isDisabled());
    await cab('redo').click();
    assert.ok(await face('remove').isEnabled());
    await menu(page, 'File', 'New cabinet');
    const dialog = page.getByRole('dialog', { name: 'New cabinet' });
    assert.match(await dialog.innerText(), /Unsaved changes.*2 artwork images.*review records/s);
    await cab('cancel').click();
    assert.ok((await read()) === json);
    await menu(page, 'File', 'New cabinet');
    await cab('blank').click();
    await cab('run').waitFor();
    await cab('undo').click();
    assert.ok((await read()) === json);
    await cab('redo').click();
    assert.equal(await cab('run').inputValue(), '');
    await cab('undo').click();
    await cab('save').click();
    await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await cab('edit-surfaces').click();
    assert.ok((await read()) === json);
    await face('face-left').click();
    await face('remove').click();
    await cab('file').setInputFiles({
      name: 'faces.json',
      mimeType: 'application/json',
      buffer: Buffer.from(json),
    });
    await cab('confirm').click();
    assert.ok((await read()) === json);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

for (const area of ['review', 'equipment'] as const) {
  void test(
    'cabinet ' + area + ' example previews replacement and preserves recorded evidence',
    async () => {
      const server = await serve(),
        address = server.address();
      assert.ok(address && typeof address !== 'string');
      const browser = await browserEngine.launch();
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        page.setDefaultTimeout(5000);
        const cab = (id: string) => page.locator('#cab-' + id);
        const panel = cab(area);
        const act = (name: string) => panel.getByRole('button', { name, exact: true }).click();
        const read = async () => {
          const dl = page.waitForEvent('download');
          await menu(page, 'File', 'Export cabinet JSON');
          return cabinetCodec.parse(await readFile(required(await (await dl).path()), 'utf8'));
        };
        await page.goto('http://127.0.0.1:' + address.port);
        await studioChoice(page, 'Cabinet');
        await cab('example').click();
        await cab('tab-cab-' + area).click();
        if (area === 'equipment') await act('Review');
        const source = panel.getByLabel('Measurement source');
        await source.fill('Measured on bench');
        await source.press('Tab');
        if (area === 'review') {
          await act('Evidence');
          await panel.getByLabel('Observed finding').fill('Rear clearance checked');
          await act('Record observation');
          await panel.locator('.rev-evidence[data-current="true"]').waitFor();
        } else {
          await act('Record dimensions');
          await panel.getByText('Recorded dimensions are current.').waitFor();
          await act('Display');
        }
        const before = await read();
        assert.equal(before[area]?.source, 'Measured on bench');
        await act('Try worked example');
        await cab('cancel').press('Enter');
        assert.deepEqual(await read(), before);
        await act('Try worked example');
        await cab('confirm').click();
        const after = await read();
        assert.notEqual(after[area]?.source, before[area]?.source);
        if (area === 'review') {
          assert.deepEqual(after.review?.evidence, before.review?.evidence);
          await panel.locator('.rev-evidence[data-current="false"]').waitFor();
        } else {
          assert.equal(after.equipment?.review, before.equipment?.review);
          await panel.getByText(/Dimensions changed/).waitFor();
        }
        await menu(page, 'Edit', 'Undo');
        assert.deepEqual(await read(), before);
        await menu(page, 'Edit', 'Redo');
        assert.deepEqual(await read(), after);
      } finally {
        await browser.close();
        server.close();
      }
    },
  );
}

void test('shared inspector tabs keep focus, selection and visible panels together', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:' + address.port);
    async function verify(id: string, count: number) {
      const list = page.locator(id);
      const tabs = list.getByRole('tab');
      await tabs.first().click();
      assert.equal(await tabs.count(), count);
      for (const [key, index] of [
        ['End', count - 1],
        ['ArrowRight', 0],
        ['ArrowLeft', count - 1],
        ['Home', 0],
        ['ArrowRight', 1],
      ] as const) {
        await page.keyboard.press(key);
        const active = tabs.nth(index);
        assert.equal(await active.evaluate((t) => document.activeElement === t), true);
        assert.equal(await list.locator('[aria-selected="true"]').count(), 1);
        assert.equal(await list.locator('[tabindex="0"]').count(), 1);
        assert.equal(await active.getAttribute('aria-selected'), 'true');
        assert.equal(await active.getAttribute('tabindex'), '0');
        const panel = page.locator('#' + required(await active.getAttribute('aria-controls')));
        assert.equal(await panel.getAttribute('role'), 'tabpanel');
        assert.equal(await panel.getAttribute('aria-labelledby'), await active.getAttribute('id'));
        assert.ok(await panel.isVisible());
        assert.equal(
          await panel.locator('..').locator(':scope > [role="tabpanel"]:visible').count(),
          1,
        );
      }
      for (const width of [1360, 320]) {
        await page.setViewportSize({ width, height: 840 });
        assert.ok(
          await list.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              [...el.children].every((tab) => tab.scrollWidth <= tab.clientWidth),
          ),
        );
      }
      await page.setViewportSize({ width: 1360, height: 880 });
    }
    await verify('#tabs', 5);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await verify('#cab-sections', 8);
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator('#cab-tab-cab-shape').click();
    const dock = required(await page.locator('#cab-inspector').boundingBox());
    const tabs = required(await page.locator('#cab-sections').boundingBox());
    assert.ok(tabs.height < dock.height);
    const run = page.locator('#cab-run');
    await run.scrollIntoViewIfNeeded();
    const field = required(await run.boundingBox());
    assert.ok(field.y >= dock.y && field.y + field.height <= dock.y + dock.height);
    await run.click();
    assert.ok(await run.evaluate((el) => el === document.activeElement));
    const size = page.locator('#cab-show-size:focus');
    for (let i = 0; i < 10 && !(await size.count()); i++) await page.keyboard.press('Shift+Tab');
    assert.ok(await size.isVisible());
    // The plan bar is between the selected shell tool and the inspector tabs.
    for (const stop of [
      'cab-machining',
      'cab-ready',
      'cab-trial',
      'cab-assembly',
      'cab-blanks',
      'cab-construction',
      'cab-sheet',
      'cab-tab-cab-shape',
    ]) {
      await page.keyboard.press('Shift+Tab');
      assert.ok(await page.locator('#' + stop + ':focus').isVisible(), stop);
    }
    await page.keyboard.press('End');
    assert.ok(await page.locator('#cab-revisions').isVisible());
    await page.setViewportSize({ width: 1360, height: 880 });
    await studioChoice(page, 'Controller');
    assert.equal(await page.locator('#tab-controls').getAttribute('aria-selected'), 'true');
  } finally {
    await browser.close();
    server.close();
  }
});

void test('shared view switches remember each workspace drawing without adding undo steps', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:' + address.port);
    const group = page.locator('.studio-views:visible');
    const choice = (name: string) => group.getByRole('button', { name, exact: true });
    async function verify(name: string, ...pressed: string[]) {
      assert.equal(await group.count(), 1);
      assert.ok(await group.and(page.getByRole('group', { name, exact: true })).isVisible());
      assert.deepEqual(
        await group.getByRole('button', { pressed: true }).allTextContents(),
        pressed,
      );
      assert.equal(await group.locator('button:not([aria-pressed])').count(), 0);
      assert.ok(
        await group.getByRole('button').evaluateAll((buttons) =>
          buttons.every((button) => {
            const { width, height } = button.getBoundingClientRect();
            return width >= 24 && height >= 24;
          }),
        ),
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    await page.locator('#model-stage [data-raised="b2"]').click();
    await verify('Panel view', '3D');
    await choice('Hole centers').press('Enter');
    await verify('Panel view', 'Hole centers', '2D');
    await choice('3D').press('Space');
    await page.locator('#model-stage').waitFor();
    await verify('Panel view', '3D');
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-stage').waitFor();
    await verify('Cabinet view', '3D');
    await choice('Plan').press('Space');
    await verify('Cabinet view', 'Plan', '2D');
    await choice('3D').press('Enter');
    await verify('Cabinet view', '3D');

    await page.setViewportSize({ width: 320, height: 840 });
    await page.locator('#d-mode').tap();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await choice('2D').tap();
    await verify('Cabinet view', 'Plan', '2D');
    assert.match(required(await page.locator('#cab-drawing').getAttribute('aria-label')), /^Plan /);
    await studioChoice(page, 'Controller');
    await verify('Panel view', '3D');
    await choice('2D').tap();
    await verify('Panel view', 'Hole centers', '2D');
    assert.equal(await page.locator('#view').inputValue(), 'drill');
    assert.equal(await page.locator('#part-list').inputValue(), 'b2');
    for (const id of ['undo', 'redo', 'cab-undo', 'cab-redo'])
      assert.ok(await page.locator('#' + id).isDisabled(), id);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('shared fields preserve mount precision, support and undo on equivalent measurements', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:' + address.port);
    const cab = (id: string) => page.locator('#cab-' + id),
      mount = (id: string) => page.locator('#mount-' + id);
    const edit = async (id: string, value: string) => {
      await mount(id).fill(value);
      await mount(id).press('Tab');
    };
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await cab('tab-cab-mount').click();
    await mount('plan-deck').click();
    await page.locator('#enclosure-box-height').fill('3');
    await page.locator('#enclosure-status').filter({ hasText: 'Box preview ready' }).waitFor();
    await page.locator('#enclosure-save').click();
    await page.locator('#enclosure-use-deck').click();
    await cab('confirm').click();

    // Opening the menu commits X and replaces the select in the same click.
    await mount('x').fill('9.12345678');
    await mount('support').click();
    await page.locator('#studio-options').getByRole('option', { name: 'Measured' }).click();
    assert.ok(await mount('support').evaluate((el) => el === document.activeElement));
    await studioChoice(page, 'Millimeters');
    await edit('x', (await mount('x').inputValue()) + '0');
    await edit('leftRail', '-1');
    assert.equal(await mount('leftRail').inputValue(), '0');
    assert.equal(await mount('support').inputValue(), 'measured');
    const download = page.waitForEvent('download');
    await menu(page, 'File', 'Export cabinet JSON');
    const saved = await cabinetCodec.parse(
      await readFile(required(await (await download).path()), 'utf8'),
    );
    assert.equal(saved.mount?.at.x, 9.12345678);

    await edit('leftRail', '');
    assert.equal(await mount('leftRail').inputValue(), '');
    assert.equal(await mount('support').inputValue(), 'unknown');
    await cab('undo').click();
    assert.equal(await mount('leftRail').inputValue(), '0');
    assert.equal(await mount('support').inputValue(), 'measured');
    await cab('undo').click();
    assert.equal(await mount('support').inputValue(), 'unknown');
  } finally {
    await browser.close();
    server.close();
  }
});

void test('shared dropdown keeps keyboard focus across conditional fields and closes on undo', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#tab-panel').click();
    const width = page.locator('#width');
    await width.fill('18.1234567');
    await width.press('Enter');
    assert.equal(await width.inputValue(), '18.1235');
    await width.fill('18.12350');
    await width.press('Tab');
    await page.locator('#undo').click();
    assert.equal(await width.inputValue(), '18');
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-tab-cab-review').click();
    const panel = page.locator('#cab-review');
    await panel.getByRole('button', { name: 'Try worked example' }).click();
    await panel.getByRole('button', { name: 'Access', exact: true }).click();
    await panel.locator('details summary').first().click();
    const opening = panel.getByRole('combobox', { name: 'Opening', exact: true });
    const hinge = panel.getByRole('combobox', { name: 'Hinge edge' });
    const list = page.getByRole('listbox', { name: 'Opening' });
    const focused = () => opening.evaluate((el) => el === document.activeElement);
    await opening.scrollIntoViewIfNeeded();
    await opening.press('Enter');
    await list.waitFor();
    // A delayed scroll event from revealing a field must not dismiss its menu.
    await page.locator('#cab-pane').dispatchEvent('scroll');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await opening.inputValue(), 'removable');
    assert.equal(await focused(), true);
    assert.equal(await hinge.count(), 0);
    await page.keyboard.press('Space');
    await list.waitFor();
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.equal(await focused(), true);
    assert.equal(await opening.inputValue(), 'removable');
    await page.keyboard.press('Enter');
    await list.waitFor();
    await page.keyboard.press('Control+z');
    assert.equal(await list.count(), 0);
    assert.equal(await opening.inputValue(), 'hinged');
    assert.equal(await focused(), true);
    await page.keyboard.press('Tab');
    assert.ok(await hinge.evaluate((el) => el === document.activeElement));

    await page.setViewportSize({ width: 320, height: 820 });
    await page.locator('#d-mode').tap();
    await opening.tap();
    await list.getByRole('option', { name: 'Sliding panel' }).tap();
    assert.equal(await opening.inputValue(), 'sliding');
    assert.equal(await hinge.count(), 0);
    assert.equal(
      await page.locator('#cab-pane').evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
  } finally {
    await browser.close();
    server.close();
  }
});

void test('shared confirmation restores Cabinet focus even when accepting removes the trigger', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6000);
    const cab = (id: string) => page.locator('#cab-' + id);
    const tab = cab('tab-cab-equipment');
    const panel = cab('equipment');
    const action = (name: string) => panel.getByRole('button', { name, exact: true });
    const example = action('Try worked example');
    const dialog = page.getByRole('dialog', { name: 'Load worked example?' });
    const source = panel.getByLabel('Measurement source');
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await tab.click();
    await action('Review').click();
    await source.fill('Measured on bench');
    await source.press('Tab');
    await action('Display').click();

    for (const close of ['Escape', 'Cancel', 'Close dialog']) {
      if (close === 'Close dialog') {
        await page.setViewportSize({ width: 320, height: 820 });
        await page.locator('#d-mode').tap();
        await example.tap();
      } else await example.press('Enter');
      await dialog.waitFor();
      assert.ok(await cab('cancel').evaluate((el) => el === document.activeElement));
      assert.ok(
        await dialog.locator('.dialog-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (close === 'Escape') await page.keyboard.press('Escape');
      else if (close === 'Cancel') await page.keyboard.press('Enter');
      else await dialog.getByRole('button', { name: close }).tap();
      await page.locator('dialog.cab-dialog').waitFor({ state: 'detached' });
      assert.ok(await example.evaluate((el) => el === document.activeElement));
    }

    await example.tap();
    await dialog.getByRole('button', { name: 'Load example' }).tap();
    await page.locator('dialog.cab-dialog').waitFor({ state: 'detached' });
    assert.equal(await example.count(), 0);
    assert.ok(await tab.evaluate((el) => el === document.activeElement));
    await menu(page, 'Edit', 'Undo');
    await action('Review').click();
    assert.equal(await source.inputValue(), 'Measured on bench');
    // The next undo must remove our original source entry, skipping every dismissal.
    await menu(page, 'Edit', 'Undo');
    assert.equal(await source.inputValue(), '');
  } finally {
    await browser.close();
    server.close();
  }
});

void test('shared toolbar and menus keep Cabinet history and storage availability in sync', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:' + address.port);
    await page.evaluate(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Storage blocked', 'SecurityError');
      };
    });
    await studioChoice(page, 'Cabinet');
    const cab = (id: string) => page.locator('#cab-' + id);
    const item = (label: string) => page.locator('#flyout button').filter({ hasText: label });
    await cab('example').click();
    await cab('width').waitFor();
    assert.ok(await cab('save').isVisible());
    assert.ok(await cab('save').isDisabled());
    // The fresh history has no enabled items. Navigation must still work.
    await page.locator('#menu-File').press('Enter');
    await page.keyboard.press('ArrowRight');
    assert.ok(await item('Undo').isDisabled());
    await page.keyboard.press('ArrowRight');
    assert.ok(await item('Cabinet guide').isVisible());
    await page.keyboard.press('Escape');
    await cab('width').fill('41');
    await cab('width').press('Tab');

    for (const [name, width] of [
      ['Undo', '38.5'],
      ['Redo', '41'],
    ] as const) {
      // Only one of the two history commands is enabled at either end of this edit.
      await page.locator('#studio-subject').press('Tab');
      const button = cab(name.toLowerCase());
      assert.ok(await button.evaluate((el) => el === document.activeElement));
      const tip = page.locator('#tool-shortcut');
      await tip.waitFor();
      const keys = await tip.locator('kbd').allTextContents();
      assert.deepEqual(
        keys,
        name === 'Undo' ? ['Ctrl', '⌘ Command', 'Z'] : ['Ctrl', '⌘ Command', 'Shift', 'Z'],
      );
      await page.locator('#menu-Edit').press('Enter');
      assert.deepEqual(await item(name).locator('kbd').allTextContents(), keys);
      await page.keyboard.press('ArrowRight');
      assert.ok(await item('Cabinet guide').isVisible());
      await page.keyboard.press('ArrowLeft');
      assert.ok(await item(name).evaluate((el) => el === document.activeElement));
      await page.keyboard.press('Enter');
      assert.equal(await cab('width').inputValue(), width);
    }

    await resizeBeforeMenu(page, 320, 820);
    await page.locator('#menu-File').press('Enter');
    assert.ok(await item('Save cabinet').isVisible());
    assert.ok(await item('Save cabinet').isDisabled());
    assert.ok(await item('Export cabinet JSON').isEnabled());
  } finally {
    await browser.close();
    server.close();
  }
});

void test('shared view buttons paint the same active and inactive states in both studios', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#model-stage [data-raised]').first().waitFor();

    // Compare the center of the same label within one browser. Narrow toolbars
    // have different padding, and rasterization can shift by a fraction of a pixel.
    async function sample(bar: string, theme: string, width: number) {
      const model = page.locator(bar + ' [data-view="3d"]');
      const frames = [];
      for (const mode of ['2d', '3d']) {
        const label = [bar, theme, width, mode].join(' ');
        await page.locator(bar + ' [data-view="' + mode + '"]').click();
        if (bar === '#views' && mode === '3d')
          await page.locator('#model-stage [data-raised]').first().waitFor();
        await page.mouse.move(0, 0);
        assert.equal(await model.getAttribute('aria-pressed'), String(mode === '3d'), label);
        await model.scrollIntoViewIfNeeded();
        assert.ok(
          await model.evaluate((button) => {
            const { left, right, top, bottom } = button.getBoundingClientRect();
            return [left + 3, right - 3].every((x) =>
              [top + 3, bottom - 3].every((y) => document.elementFromPoint(x, y) === button),
            );
          }),
          label + ' clipped or obscured',
        );
        const image = sharp(
          await model.screenshot({ animations: 'disabled', scale: 'css' }),
        ).removeAlpha();
        const size = await image.metadata();
        const center = image.extract({
          left: Math.floor((size.width - 22) / 2),
          top: Math.floor((size.height - 18) / 2),
          width: 22,
          height: 18,
        });
        const tones = await center.clone().greyscale().raw().toBuffer();
        const fill = required(tones.sort().at(tones.length / 2));
        assert.equal(fill > 128, theme === 'light', label);
        assert.ok(
          tones.filter((v) => Math.abs(v - fill) > 70).length >= 12,
          label + ' missing text',
        );
        const pixels = await center.resize(5, 4, { fit: 'fill' }).raw().toBuffer();
        frames.push({ fill, pixels });
      }
      assert.ok(required(frames[1]).fill > required(frames[0]).fill, bar + ' missing active fill');
      return frames;
    }

    let started = false;
    for (const width of [1360, 320]) {
      await page.setViewportSize({ width, height: 840 });
      for (const theme of ['light', 'dark']) {
        const root = page.locator('html');
        if ((await root.getAttribute('data-theme')) !== theme)
          await page.locator('#d-mode').click();
        assert.equal(await root.getAttribute('data-theme'), theme);
        const reference = await sample('#views', theme, width);
        await studioChoice(page, 'Cabinet');
        if (!started) {
          await page.locator('#cab-example').click();
          started = true;
        }
        await page.locator('#cab-stage').waitFor();
        const cabinet = await sample('#cab-views', theme, width);
        for (const [index, { pixels, fill }] of cabinet.entries()) {
          const expected = required(reference[index]);
          const label = [theme, width, index === 0 ? '2D' : '3D'].join(' ');
          assert.equal(fill, expected.fill, label);
          const error = pixels.reduce(
            (sum, v, i) => sum + Math.abs(v - required(expected.pixels[i])),
            0,
          );
          assert.ok(error / pixels.length < 20, label + ' mismatched view button');
        }
        await studioChoice(page, 'Controller');
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});
