import {
  cameraChoice,
  studioChoice,
  menu,
  resizeBeforeMenu,
  tab,
  chooseControl,
  view,
} from '../workspace.mts';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { browserEngine, touchContext } from '../browser-engine.mts';
import { checkAccessibility } from '../accessibility.mts';
import { captureFailure } from '../browser-diagnostics.mts';
import { traceLayout, captureLayoutFailure } from '../pointer-diagnostics.mts';
import type { Browser, Locator, Page } from 'playwright';
import type { Server } from 'node:http';
import type { Design, Point } from '../../.build/editor/model.mjs';
import { required, component, parseDesign, record, array } from '../tooling-helpers.mts';
import {
  defaultDesign,
  starterFightStick,
  setDesignTitle,
  setUndersideEnvelope,
  inspectDesign,
  normalizeDesign,
  createPart,
} from '../../.build/editor/model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import { readStoredZip } from '../archive-reader.mts';
import { applyButtonProfile } from '../../.build/editor/hardware/button-profiles.mjs';
import { readFile } from 'node:fs/promises';
import { palettes } from '../../vendor/themes.mjs';
import { PDFDocument } from 'pdf-lib';
import { serve } from '../../scripts/serve.mts';
let browser: Browser, server: Server | undefined, url: string;
before(async () => {
  server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  url = 'http://127.0.0.1:' + address.port;
  browser = await browserEngine.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  if (server)
    await new Promise<void>((resolve, reject) =>
      server?.close((error) => (error ? reject(error) : resolve())),
    );
});
async function choosePalette(page: Page, id: string) {
  await tab(page, 'panel');
  const label = required(
    await page.locator('#theme-palette option[value="' + id + '"]').textContent(),
  );
  await tab(page, 'panel');
  await page.locator('#palette-button').click();
  await page.locator('#palette-list').getByRole('option', { name: label, exact: true }).click();
}
async function assertDialogFits(dialog: Locator): Promise<void> {
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  assert.ok(
    await dialog.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  );
  assert.equal(await dialog.getByRole('button', { name: 'Close dialog', exact: true }).count(), 1);
}

async function open(
  viewport = { width: 1440, height: 1000 },
  setup?: (page: Page) => Promise<void>,
) {
  const page = await browser.newPage({ viewport, acceptDownloads: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (setup) await setup(page);
  await page.goto(url);
  await view(page, '2d');
  await page.locator('.component').first().waitFor();
  return { page, errors };
}
const change = async (page: Page, id: string, value: number | string) => {
  if (['width', 'depth', 'thickness', 'radius', 'wood', 'trim'].includes(id))
    await tab(page, 'panel');
  if (id.startsWith('part-')) await tab(page, 'selected');
  const input = page.locator('#' + id);
  await input.fill(String(value));
  await input.press('Tab');
};
// Start compatibility tests from an existing undecorated v1 draft.
async function openLegacyLayout(page: Page): Promise<void> {
  await page.goto(url);
  await page.evaluate(
    (draft) => localStorage.setItem('arcade-planner/design-v1', JSON.stringify(draft)),
    defaultDesign(),
  );
  await page.reload();
  await view(page, '2d');
}
// These tests edit either the new starter or a legacy layout. Migration tests
// also inspect the specific versioned slots before and after each operation.
const stored = async (page: Page): Promise<Design> =>
  parseDesign(
    required(
      await page.evaluate(
        () =>
          localStorage.getItem('arcade-planner/design-v7') ??
          localStorage.getItem('arcade-planner/design-v1'),
      ),
    ),
  );
void test('controller editor: color, dimensions, theme, units, keyboard, drag, undo and persistence', async () => {
  const { page, errors } = await open(undefined, traceLayout);
  try {
    assert.equal(await page.locator('.component').count(), 9);
    assert.equal(await page.locator('#theme-palette option').count(), 128);
    await chooseControl(page, 'b1');
    await page.getByRole('button', { name: 'Set face color Blue' }).click();
    assert.equal(component(await stored(page), 'b1').color, '#287cc6');
    await change(page, 'width', 20);
    await change(page, 'depth', 14);
    let d = await stored(page);
    assert.equal(d.panel.width, 20);
    assert.equal(d.panel.depth, 14);
    assert.equal(component(d, 'b1').x, 9.4);
    await choosePalette(page, 'cps2');
    await page.locator('#theme-mode button[data-mode=light]').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    assert.equal(await page.locator('html').getAttribute('data-palette'), 'cps2');
    assert.equal(component(await stored(page), 'b1').color, '#287cc6');
    await studioChoice(page, 'Millimeters');
    assert.equal(await page.locator('#width').inputValue(), '508');
    await studioChoice(page, 'Inches');
    await page.locator('[data-id="stick"]').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(component(await stored(page), 'stick').x, 4.375);
    // Focus can leave the SVG scrolled off screen. A bounding box alone can
    // still yield a negative pointer position. Let Playwright hit-test b2 first.
    const button = page.locator('#layout .component[data-id="b2"]');
    await button.hover();
    const b = await button.boundingBox();
    assert.ok(b && b.width > 0 && b.height > 0);
    await page.mouse.down();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    await page.mouse.move(b.x + b.width / 2 + 32, b.y + b.height / 2 + 20, { steps: 5 });
    await page.mouse.up();
    d = await stored(page);
    assert.ok(component(d, 'b2').x > 11.1);
    await page.locator('#undo').click();
    assert.equal(component(await stored(page), 'b2').x, 11.1);
    await page.locator('#redo').click();
    assert.ok(component(await stored(page), 'b2').x > 11.1);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('#width').inputValue(), '20');
    assert.equal(await page.locator('html').getAttribute('data-palette'), 'cps2');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureLayoutFailure(page, 'controller-drag');
    throw error;
  } finally {
    await page.close();
  }
});
void test('component edits, JSON round trip and actual-scale SVG export', async () => {
  const { page, errors } = await open();
  try {
    await tab(page, 'controls');
    await page.locator('#add-button').click();
    assert.equal(await page.locator('#tab-controls').getAttribute('aria-selected'), 'true');
    const placed = component(await stored(page), await page.locator('#part-list').inputValue());
    assert.ok(Number.isInteger(placed.x * 8) && Number.isInteger(placed.y * 8));
    assert.equal(await page.locator('.component').count(), 10);
    await tab(page, 'selected');
    await page.locator('#duplicate').click();
    assert.equal(await page.locator('.component').count(), 11);
    await tab(page, 'selected');
    await page.locator('#remove').click();
    assert.equal(await page.locator('.component').count(), 10);
    const savePromise = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const download = await savePromise;
    const data = await readFile(await download.path(), 'utf8');
    assert.equal(parseDesign(data).parts.length, 10);
    await view(page, 'drill');
    const svgPromise = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svgDownload = await svgPromise;
    const svg = await readFile(await svgDownload.path(), 'utf8');
    assert.match(svg, /width="18in" height="12in"/);
    assert.match(svg, /provisional drilling layout/);
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    });
    assert.equal(await page.locator('.component').count(), 10);
    await page.locator('#file').setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":5}'),
    });
    await page
      .locator('#status')
      .filter({ hasText: /Could not open design:/ })
      .waitFor();
    assert.equal(await page.locator('.component').count(), 10);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});
void test('mobile canvas and inspector stay inside viewport', async () => {
  const { page, errors } = await open({ width: 390, height: 844 });
  try {
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    assert.equal(await page.locator('.component').count(), 9);
    await chooseControl(page, 'b3');
    await page.getByRole('button', { name: 'Set face color Yellow' }).click();
    assert.equal(component(await stored(page), 'b3').color, '#f6c744');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('PNG and PDF downloads use the edited dimensions and local PDF library', async () => {
  const { page, errors } = await open();
  try {
    await change(page, 'width', 24);
    await change(page, 'depth', 12);
    assert.match(await page.locator('#save-state').innerText(), /Saved locally/);
    const pngReady = page.waitForEvent('download');
    await menu(page, 'Export', 'PNG');
    const png = await readFile(await (await pngReady).path());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 3000);
    assert.equal(png.readUInt32BE(20), 1500);
    const pdfReady = page.waitForEvent('download');
    await menu(page, 'Export', 'PDF build plan');
    const pdfBytes = await readFile(await (await pdfReady).path());
    const plan = await PDFDocument.load(pdfBytes);
    // The decorated starter also exports a separate panel appearance preview.
    assert.equal(plan.getPageCount(), 3);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});
void test('automatically saves across tabs, with explicit failure and recovery feedback', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    assert.match(await page.locator('#save-state').innerText(), /New design/);
    await change(page, 'width', 22);
    assert.match(await page.locator('#save-state').innerText(), /Saved locally/);
    await page.close();
    const reopened = await ctx.newPage();
    await reopened.goto(url);
    await reopened.locator('.component').first().waitFor();
    assert.equal(await reopened.locator('#width').inputValue(), '22');
    assert.match(
      await reopened.locator('#save-state').innerText(),
      /Saved version-seven design locally/,
    );
    await reopened.evaluate(() => {
      Storage.prototype.setItem = function () {
        throw Error('Storage blocked');
      };
    });
    await change(reopened, 'width', 23);
    assert.match(await reopened.locator('#save-state').innerText(), /Not saved/);
    assert.equal((await stored(reopened)).panel.width, 22);
    assert.equal(await reopened.locator('#width').inputValue(), '23');
    await reopened.evaluate(() => localStorage.removeItem('arcade-planner/design-v7'));
  } catch (error) {
    await captureFailure(ctx.pages());
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('Arcade Builders branding preserves existing local design storage', async () => {
  const { page, errors } = await open();
  try {
    assert.match(await page.title(), /Arcade Builders/);
    assert.equal(await page.getByRole('img', { name: 'Arcade Builders', exact: true }).count(), 1);
    const logo = page.locator('.wordmark img');
    await logo.evaluate((img) => {
      if (!(img instanceof HTMLImageElement)) throw Error('Logo is not an image');
      return img.decode();
    });
    assert.equal(
      await logo.evaluate((img) => (img instanceof HTMLImageElement ? img.naturalWidth : 0)),
      540,
    );
    assert.ok(
      await logo.evaluate(
        (img) =>
          img instanceof HTMLImageElement &&
          img.naturalWidth >= 3 * img.getBoundingClientRect().width,
      ),
    );
    assert.equal(await logo.getAttribute('alt'), 'Arcade Builders');
    await tab(page, 'panel');
    const barColor = await page
      .locator('.topline')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const mode of ['light', 'dark']) {
      await page.locator('#theme-mode button[data-mode=' + mode + ']').click();
      assert.equal(
        await page.locator('.topline').evaluate((el) => getComputedStyle(el).backgroundColor),
        barColor,
      );
      assert.equal(await logo.isVisible(), true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    assert.equal(
      await page.locator('a[href="https://github.com/zevarix/arcade-builders"]').count(),
      1,
    );
    assert.equal(errors.length, 0);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('canvas remove targets the selected component and is undoable and autosaved', async () => {
  const { page, errors } = await open();
  try {
    await page.locator('[data-id="b3"] circle').first().click();
    const remove = page.locator('#canvas-remove');
    assert.equal(await remove.count(), 1);
    assert.equal(await remove.getAttribute('aria-label'), 'Remove Button 3');
    assert.equal(await remove.isVisible(), true);
    await remove.click();
    assert.equal(await page.locator('.component').count(), 8);
    assert.equal(await page.locator('[data-id="b3"]').count(), 0);
    assert.equal(
      (await stored(page)).parts.some((p) => p.id === 'b3'),
      false,
    );
    assert.equal(await page.locator('[data-id="b2"]').count(), 1);
    await page.locator('#undo').click();
    assert.equal(await page.locator('[data-id="b3"]').count(), 1);
    await page.locator('#redo').click();
    assert.equal(await page.locator('[data-id="b3"]').count(), 0);
    await page.reload();
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('[data-id="b3"]').count(), 0);
    await chooseControl(page, 'stick');
    assert.equal(await remove.getAttribute('aria-label'), 'Remove Joystick');
    await remove.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-id="stick"]').count(), 0);
    await page.locator('#undo').click();
    assert.equal(await page.locator('[data-id="stick"]').count(), 1);
    const ready = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svg = await readFile(await (await ready).path(), 'utf8');
    assert.doesNotMatch(svg, /canvas-remove|Remove Joystick/);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('canvas remove has a touch-sized target and supports removing the last part', async () => {
  const ctx = await browser.newContext({
    ...touchContext,
  });
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    const remove = page.locator('#canvas-remove');
    assert.equal(await remove.count(), 1);
    await page.locator('[data-id="b6"] circle').first().tap();
    assert.equal(await remove.getAttribute('aria-label'), 'Remove Button 6');
    const box = await remove.boundingBox();
    assert.ok(box, 'Expected visible bounding box');
    assert.ok(box.width >= 44 && box.height >= 44);
    const canvas = await page.locator('.canvas').boundingBox();
    assert.ok(canvas, 'Expected visible bounding box');
    assert.ok(
      box.x >= canvas.x &&
        box.y >= canvas.y &&
        box.x + box.width <= canvas.x + canvas.width &&
        box.y + box.height <= canvas.y + canvas.height,
    );
    await remove.tap();
    assert.equal(await page.locator('[data-id="b6"]').count(), 0);
    const data = await stored(page);
    data.parts = data.parts.filter((p) => p.id === 'b5');
    await page.locator('#file').setInputFiles({
      name: 'single.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.component').length === 1 &&
        !!document.querySelector('[data-id="b5"]'),
    );
    assert.equal(await page.locator('.component').count(), 1);
    await remove.tap();
    assert.equal(await page.locator('.component').count(), 0);
    assert.equal(await remove.isVisible(), false);
    await page.locator('#undo').click();
    assert.equal(await page.locator('.component').count(), 1);
    assert.equal(await remove.isVisible(), true);
  } catch (error) {
    await captureFailure(ctx.pages());
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('named groups move together, preserve membership through saves, and ungroup without moving parts', async () => {
  const { page, errors } = await open();
  const byId = component;
  const delta = (d: Design, a: string, b: string): Point => [
    byId(d, b).x - byId(d, a).x,
    byId(d, b).y - byId(d, a).y,
  ];
  const sameDelta = (a: Point, b: Point) =>
    a.forEach((v, i) => assert.ok(Math.abs(v - required(b[i])) < 1e-8));
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    const name = page.locator('#group-name');
    await name.fill('Action buttons');
    await name.press('Tab');
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    let before = await stored(page);
    assert.equal(required(before.groups[0]).label, 'Action buttons');
    assert.deepEqual(required(before.groups[0]).members, ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']);
    assert.equal(await page.locator('.group-outline').count(), 1);
    assert.equal(byId(before, 'b1').x, 9.4);
    await tab(page, 'selected');
    await page.getByRole('button', { name: 'Set face color Blue' }).click();
    const colored = await stored(page);
    assert.equal(byId(colored, 'b1').color, '#287cc6');
    assert.deepEqual(
      colored.parts.filter((p) => p.id !== 'b1'),
      before.parts.filter((p) => p.id !== 'b1'),
    );
    before = colored;
    await page.locator('[data-id="b3"] circle').first().scrollIntoViewIfNeeded();
    const b = await page.locator('[data-id="b3"] circle').first().boundingBox();
    assert.ok(b, 'Expected visible bounding box');
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 - 36, b.y + b.height / 2 + 25, { steps: 5 });
    await page.mouse.up();
    const moved = await stored(page);
    assert.ok(byId(moved, 'b3').x < byId(before, 'b3').x);
    for (const id of required(before.groups[0]).members)
      sameDelta(delta(before, 'b1', id), delta(moved, 'b1', id));
    assert.deepEqual(byId(moved, 'stick'), byId(before, 'stick'));
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), moved);
    await chooseControl(page, 'b2');
    await change(page, 'part-x', byId(moved, 'b2').x + 0.5);
    const precise = await stored(page);
    for (const id of required(before.groups[0]).members)
      sameDelta(delta(moved, 'b1', id), delta(precise, 'b1', id));
    assert.ok(Math.abs(byId(precise, 'b1').x - byId(moved, 'b1').x - 0.5) < 1e-8);
    await tab(page, 'groups');
    await page.locator('#group-members input[data-part-id="b6"]').uncheck();
    const detached = await stored(page);
    assert.deepEqual(detached.parts, precise.parts);
    assert.equal(required(detached.groups[0]).members.includes('b6'), false);
    await page.locator('[data-id="b1"]').focus();
    await page.keyboard.press('ArrowDown');
    const nudged = await stored(page);
    assert.deepEqual(byId(nudged, 'b6'), byId(detached, 'b6'));
    for (const id of required(detached.groups[0]).members)
      sameDelta(delta(detached, 'b1', id), delta(nudged, 'b1', id));
    const downloadReady = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const json = parseDesign(await readFile(await (await downloadReady).path(), 'utf8'));
    assert.deepEqual(json, nudged);
    await page.reload();
    await view(page, '2d');
    await tab(page, 'groups');
    await page.locator('#group-name').waitFor();
    assert.equal(await page.locator('#group-name').inputValue(), 'Action buttons');
    assert.equal(await page.locator('#group-members input[data-part-id="b6"]').isChecked(), false);
    await chooseControl(page, 'b2');
    await page.locator('#canvas-remove').click();
    const removed = await stored(page);
    assert.equal(required(removed.groups[0]).members.includes('b2'), false);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), nudged);
    await tab(page, 'groups');
    await page.locator('#ungroup').click();
    const ungrouped = await stored(page);
    assert.deepEqual(ungrouped.groups, []);
    assert.deepEqual(ungrouped.parts, nudged.parts);
    await page.locator('#file').setInputFiles({
      name: 'grouped.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(json)),
    });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.group-outline').length === 1 &&
        document.querySelector<HTMLInputElement>('#group-name')?.value === 'Action buttons',
    );
    assert.deepEqual(await stored(page), nudged);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('group membership controls support touch and explicit transfer between named groups', async () => {
  const ctx = await browser.newContext({
    ...touchContext,
  });
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await tab(page, 'groups');
    await page.locator('#new-group').tap();
    let d = await stored(page);
    const first = required(d.groups[0]).id;
    await page.locator('#group-members input[data-part-id="b2"]').check();
    await chooseControl(page, 'coin');
    await tab(page, 'groups');
    await page.locator('#new-group').tap();
    d = await stored(page);
    const second = required(d.groups[1]).id;
    assert.deepEqual(required(d.groups[1]).members, ['coin']);
    await page.locator('#group-members input[data-part-id="b2"]').locator('..').tap();
    d = await stored(page);
    assert.deepEqual(required(d.groups[0]).members, ['b1']);
    assert.deepEqual(required(d.groups[1]).members, ['coin', 'b2']);
    await tab(page, 'groups');
    await page.locator('#group-list').selectOption(first);
    assert.equal(await page.locator('#group-members input[data-part-id="b2"]').isChecked(), false);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    const row = await page
      .locator('#group-members input[data-part-id="b1"]')
      .locator('..')
      .boundingBox();
    assert.ok(row, 'Expected visible bounding box');
    assert.ok(row.height >= 44);
    await tab(page, 'groups');
    await page.locator('#group-list').selectOption(second);
    assert.equal(await page.locator('#group-members input[data-part-id="b2"]').isChecked(), true);
  } catch (error) {
    await captureFailure(ctx.pages());
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('layout calculations load only when the group Layout dialog is opened', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    await page.locator('#group-members input[data-part-id="b2"]').check();
    assert.ok(
      !requests.includes('/layout-model.mjs'),
      'Layout engine must not load with the studio',
    );
    const before = await stored(page);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-dialog').waitFor();
    assert.ok(requests.includes('/layout-model.mjs'), 'Explicit Layout loads the measured engine');
    await page.locator('#layout-preset').selectOption('straight');
    assert.match(await page.locator('#layout-feedback').innerText(), /2 buttons move/);
    assert.ok(await page.locator('#layout-apply').isEnabled());
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await stored(page), before);
  } finally {
    await context.close();
  }
});

void test('layout dialog previews six-button Mortal Kombat without modifying the saved design until Apply', async () => {
  const { page, errors } = await open();
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6', 'stick', 'coin'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    const before = await stored(page);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    const dialog = page.locator('#layout-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.isVisible(), true);
    await page.locator('#layout-preset').selectOption('mortal-kombat');
    assert.equal(await page.locator('#layout-vertical').isDisabled(), true);
    assert.equal(
      await page.locator('#layout-preview').getByText('RUN', { exact: true }).count(),
      1,
    );
    assert.equal(await page.locator('#layout-preview').getByText('BL', { exact: true }).count(), 1);
    assert.deepEqual(await stored(page), before);
    await page.locator('#layout-horizontal').fill('0.5');
    assert.equal(await page.locator('#layout-apply').isDisabled(), true);
    assert.match(await page.locator('#layout-feedback').innerText(), /overlap/);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await dialog.isVisible(), false);
    assert.deepEqual(await stored(page), before);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-preset').selectOption('mortal-kombat');
    await page.locator('#layout-horizontal').fill('2.5');
    await page.locator('#layout-apply').click();
    assert.equal(await dialog.isVisible(), false);
    const after = await stored(page),
      b = (id: string) => component(after, id),
      near = (a: number, v: number) => assert.ok(Math.abs(a - v) < 1e-8);
    near(b('b2').x - b('b1').x, 2.5);
    near(b('b4').y - b('b1').y, 2.5);
    near(b('b3').x, (b('b1').x + b('b2').x) / 2);
    near(b('b3').y, (b('b1').y + b('b4').y) / 2);
    assert.ok(b('b6').x < b('b4').x && b('b6').y > b('b4').y);
    for (const id of ['stick', 'coin', 'start']) assert.deepEqual(b(id), component(before, id));
    assert.deepEqual(after.groups, before.groups);
    assert.equal(after.parts.length, before.parts.length);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), after);
    await page.reload();
    await tab(page, 'groups');
    await page.locator('#group-layout').waitFor();
    assert.deepEqual(await stored(page), after);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});
void test('five-button Mortal Kombat preview has no Run; spacing uses millimeters and unsupported presets are disabled', async () => {
  const ctx = await browser.newContext({
    ...touchContext,
  });
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').tap();
    for (const id of ['b2', 'b3', 'b4', 'b5'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    await studioChoice(page, 'Millimeters');
    await tab(page, 'groups');
    await page.locator('#group-layout').tap();
    assert.equal(
      await page
        .locator('#layout-preset option[value="street-fighter"]')
        .evaluate((option) => option instanceof HTMLOptionElement && option.disabled),
      true,
    );
    await page.locator('#layout-preset').selectOption('rectangular-x');
    assert.equal(await page.locator('#layout-run').isVisible(), false);
    await page.locator('#layout-horizontal').fill('76.2');
    await page.locator('#layout-vertical').fill('63.5');
    assert.equal(await page.locator('#layout-apply').isEnabled(), true);
    assert.match(await page.locator('#layout-vertical-caption').innerText(), /mm/);
    await page.locator('#layout-preset').selectOption('mortal-kombat');
    assert.equal(
      await page.locator('#layout-preview').getByText('RUN', { exact: true }).count(),
      0,
    );
    await page.locator('#layout-horizontal').fill('50.8');
    assert.equal(await page.locator('#layout-vertical').inputValue(), '50.8');
    const size = await page.locator('#layout-dialog').boundingBox();
    assert.ok(size, 'Expected visible bounding box');
    assert.ok(size.width <= 390 && size.height <= 844);
    await page.locator('#layout-apply').tap();
    const d = await stored(page),
      b = (id: string) => component(d, id);
    assert.ok(Math.abs(b('b2').x - b('b1').x - 2) < 1e-8);
    assert.ok(Math.abs(b('b4').y - b('b1').y - 2) < 1e-8);
    assert.equal(required(d.groups[0]).members.length, 5);
    assert.equal(b('b6').x, 12.8); // ungrouped sixth button has not been repositioned
  } catch (error) {
    await captureFailure(ctx.pages());
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('Slagcoin layouts expose measured defaults, source links and preserve six-button group geometry', async () => {
  const { page, errors } = await open();
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6', 'stick', 'coin'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    const before = await stored(page);
    await studioChoice(page, 'Millimeters');
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    const select = page.locator('#layout-preset'),
      h = page.locator('#layout-horizontal'),
      v = page.locator('#layout-vertical');
    await select.selectOption('street-fighter');
    assert.equal(await h.inputValue(), '38.1');
    assert.equal(await v.inputValue(), '34.925');
    assert.equal(
      await page.locator('#layout-reference-link').getAttribute('href'),
      'https://www.slagcoin.com/joystick/layout/american_m.png',
    );
    assert.equal(await page.locator('#layout-apply').isEnabled(), true);
    await select.selectOption('sega-p1');
    assert.equal(await h.inputValue(), '36');
    assert.equal(await v.inputValue(), '38.5');
    assert.equal(
      await page.locator('#layout-reference-link').getAttribute('href'),
      'https://www.slagcoin.com/joystick/layout/sega1_m.png',
    );
    await select.selectOption('sega-p2');
    assert.equal(await h.inputValue(), '36');
    assert.equal(await v.inputValue(), '39');
    await select.selectOption('hori-transition');
    assert.equal(await v.inputValue(), '36');
    await select.selectOption('noir');
    assert.equal(await h.inputValue(), '36');
    assert.equal(await v.inputValue(), '36');
    assert.equal(
      await page.locator('#layout-reference-link').getAttribute('href'),
      'https://www.slagcoin.com/joystick/layout/slant36_m.png',
    );
    await select.selectOption('vewlix');
    assert.equal(await v.inputValue(), '39');
    assert.deepEqual(await stored(page), before);
    await select.selectOption('street-fighter');
    await page.locator('#layout-apply').click();
    const applied = await stored(page),
      b = (id: string) => component(applied, id);
    assert.ok(Math.abs(b('b2').x - b('b1').x - 1.5) < 1e-8);
    assert.ok(Math.abs(b('b4').y - b('b1').y - 1.375) < 1e-8);
    assert.equal(b('b1').y, b('b2').y);
    assert.deepEqual(b('stick'), component(before, 'stick'));
    assert.deepEqual(b('coin'), component(before, 'coin'));
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('default editor light and dark accessibility, including the layout dialog', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.locator('.component').first().waitFor();
  try {
    await tab(page, 'panel');
    for (const mode of ['light', 'dark']) {
      await page.locator('#theme-mode button[data-mode=' + mode + ']').click();
      await checkAccessibility(page, 'editor ' + mode);
    }
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    await page.locator('#group-members input[data-part-id="b2"]').check();
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-dialog').waitFor();
    await checkAccessibility(page, 'layout dialog');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#layout-dialog').isVisible(), false);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure(context.pages());
    throw error;
  } finally {
    await context.close();
  }
});

void test('imported Unicode labels produce parseable SVG and preserve original JSON', async () => {
  const { page, errors } = await open();
  try {
    const label = 'Emoji 🙂 & <script> \uD800 \uFFFE';
    await chooseControl(page, 'b1');
    const initial = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const design = parseDesign(await readFile(await (await initial).path(), 'utf8'));
    component(design, 'b1').label = label;
    await page.locator('#file').setInputFiles({
      name: 'unicode.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(design)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await chooseControl(page, 'b1');
    assert.equal(component(await stored(page), 'b1').label, label);
    for (const mode of ['layout', 'drill']) {
      await view(page, mode);
      const ready = page.waitForEvent('download');
      await menu(page, 'Export', 'SVG');
      const svg = await readFile(await (await ready).path(), 'utf8');
      const parsed = await page.evaluate((source) => {
        const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
        return {
          errors: doc.querySelectorAll('parsererror').length,
          scripts: doc.querySelectorAll('script').length,
          label: doc.querySelector('[data-part="b1"] title')?.textContent,
        };
      }, svg);
      assert.deepEqual(parsed, {
        errors: 0,
        scripts: 0,
        label: 'Emoji 🙂 & <script> \uFFFD \uFFFD',
      });
    }
    assert.equal(component(await stored(page), 'b1').label, label);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('documented opening intervals preserve the opening through preview, apply and history', async () => {
  const { page, errors } = await open();
  page.setDefaultTimeout(5000);
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    const dialog = page.locator('#hardware-dialog'),
      choose = page.locator('#hardware-choose');
    const select = page.locator('#hardware-profile');
    await change(page, 'part-x', 9.5);
    const before = await stored(page);
    await choose.click();
    await select.selectOption('qanba-gravity-ks-30');
    assert.match(
      await page.locator('#hardware-hole-preview').innerText(),
      /1.125 in.*retained.*30–30.5 mm/,
    );
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /outside the documented 30–30.5 mm opening range/,
    );
    assert.deepEqual(await stored(page), before);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await stored(page), before);
    await studioChoice(page, 'Millimeters');
    await choose.click();
    await select.selectOption('qanba-gravity-ks-30');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /28.575 mm.*retained/);
    await page.locator('#hardware-apply').click();
    const applied = await stored(page);
    assert.equal(component(applied, 'b1').hole, component(before, 'b1').hole);
    assert.equal(component(applied, 'b1').diameter, 33.6 / 25.4);
    assert.equal(component(applied, 'b1').hardwareProfileId, 'qanba-gravity-ks-30');
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), applied);
    await change(page, 'part-hole', 30);
    assert.match(
      await page.locator('#hardware-notes').innerText(),
      /within the documented 30–30.5 mm opening range/,
    );
    await change(page, 'part-hole', 30.5);
    assert.match(
      await page.locator('#hardware-notes').innerText(),
      /within the documented 30–30.5 mm opening range/,
    );
    const final = await stored(page);
    await page.reload();
    await chooseControl(page, 'b1');
    assert.deepEqual(await stored(page), final);
    assert.match(await page.locator('#hardware-current').innerText(), /Gravity KS 30/);
    const pending = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    assert.deepEqual(parseDesign(await readFile(await (await pending).path(), 'utf8')), final);
    await tab(page, 'selected');
    await choose.click();
    await select.selectOption('qanba-gravity-ks-24');
    assert.equal(await page.locator('#hardware-apply').isDisabled(), true);
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /saved hole is larger than the documented flange/i,
    );
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await stored(page), final);
    await studioChoice(page, 'Millimeters');
    await change(page, 'part-hole', 24.25);
    await choose.click();
    await select.selectOption('qanba-gravity-ks-24');
    assert.equal(
      await page.locator('#hardware-apply').isDisabled(),
      false,
      await page.locator('#hardware-feedback').innerText(),
    );
    await page.locator('#hardware-apply').click();
    const small = component(await stored(page), 'b1');
    assert.equal(small.hole, 24.25 / 25.4);
    assert.equal(small.diameter, 27.2 / 25.4);
    assert.match(
      await page.locator('#hardware-notes').innerText(),
      /within the documented 24–24.5 mm opening range/,
    );
    await page.locator('#file').setInputFiles({
      name: 'range.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(final)),
    });
    await page.getByText('Design imported.', { exact: true }).waitFor({ state: 'attached' });
    assert.deepEqual(await stored(page), final);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('Qanba and GamerFinger variants show independent evidence and preserve saved geometry', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await view(page, '2d');
  await page.locator('.component').first().waitFor();
  const dialog = page.locator('#hardware-dialog');
  const select = page.locator('#hardware-profile');
  const choose = async () => {
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
  };
  const thickness = page.locator('#hardware-thickness-preview');
  const hole = page.locator('#hardware-hole-preview');
  const cancel = () => dialog.getByRole('button', { name: 'Cancel' }).click();
  try {
    await studioChoice(page, 'Millimeters');
    await chooseControl(page, 'b1');
    await change(page, 'thickness', 6);
    await change(page, 'part-hole', 32);
    const original = await stored(page);
    await choose();
    await select.selectOption('qanba-gravity-ks-30');
    assert.match(await thickness.innerText(), /outside the documented 1 mm to 5 mm/);
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /outside the documented 30–30.5 mm opening range/,
    );
    for (const id of ['qanba-gravity-lx-clear-30', 'qanba-gravity-clear-30']) {
      await select.selectOption(id);
      assert.match(await thickness.innerText(), /within the documented range \(1 mm to 13 mm\)/);
      assert.match(await hole.innerText(), /32 mm.*retained.*30–32 mm/);
      assert.match(
        await page.locator('#hardware-feedback').innerText(),
        /within the documented 30–32 mm opening range/,
      );
    }
    assert.match(
      (await page.locator('#hardware-source').getAttribute('href')) ?? '',
      /pushbutton$/,
    );
    await select.selectOption('qanba-gravity-kt-30');
    assert.match(await hole.innerText(), /32 mm.*retained.*Opening unknown/);
    assert.match(await thickness.innerText(), /allowable mounting thickness is not documented/);
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /no measured opening comparison available/,
    );
    assert.deepEqual(await stored(page), original);
    await page.locator('#hardware-apply').click();
    const kt = await stored(page);
    assert.deepEqual(component(kt, 'b1'), {
      ...component(original, 'b1'),
      diameter: 33.6 / 25.4,
      hardwareProfileId: 'qanba-gravity-kt-30',
    });
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), original);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), kt);
    await change(page, 'thickness', 4);
    await choose();
    await select.selectOption('gamerfinger-hbfs-30-g3-buckle-black');
    assert.match(await thickness.innerText(), /within the documented range \(2 mm to 4 mm\)/);
    assert.match(await hole.innerText(), /30 mm nominal hole/);
    assert.match(
      await page.locator('#hardware-outer-preview').innerText(),
      /retained; flange unknown/,
    );
    await select.selectOption('gamerfinger-hbfs-30-g3-screw-black');
    assert.match(await thickness.innerText(), /allowable mounting thickness is not documented/);
    await select.selectOption('gamerfinger-hbfs-24-g3-buckle-black');
    assert.match(await hole.innerText(), /24 mm nominal hole/);
    assert.match(await thickness.innerText(), /allowable mounting thickness is not documented/);
    await select.selectOption('gamerfinger-hbfs-24-g3-screw-black');
    assert.match(await thickness.innerText(), /within the documented range \(1 mm to 10 mm\)/);
    await cancel();
    await change(page, 'thickness', 4.1);
    await choose();
    await select.selectOption('gamerfinger-hbfs-30-g3-buckle-black');
    assert.match(await thickness.innerText(), /outside the documented 2 mm to 4 mm/);
    const before = await stored(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'GamerFinger button reference mobile');
    await page.locator('#hardware-apply').click();
    const applied = await stored(page);
    assert.deepEqual(component(applied, 'b1'), {
      ...component(before, 'b1'),
      hole: 30 / 25.4,
      hardwareProfileId: 'gamerfinger-hbfs-30-g3-buckle-black',
    });
    assert.deepEqual(
      applied.parts.filter((p) => p.id !== 'b1'),
      before.parts.filter((p) => p.id !== 'b1'),
    );
    await page.reload();
    await chooseControl(page, 'b1');
    assert.match(await page.locator('#hardware-current').innerText(), /HBFS-30-G3-BUCKLE Black/);
    assert.deepEqual(await stored(page), applied);
    const pending = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    assert.deepEqual(parseDesign(await readFile(await (await pending).path(), 'utf8')), applied);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('Ultimarc button selection retains unsized and interval openings', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await view(page, '2d');
  await page.locator('.component').first().waitFor();
  const dialog = page.locator('#hardware-dialog');
  const select = page.locator('#hardware-profile');
  const hole = page.locator('#hardware-hole-preview');
  const thickness = page.locator('#hardware-thickness-preview');
  const choose = async () => {
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
  };
  try {
    await studioChoice(page, 'Millimeters');
    await chooseControl(page, 'b1');
    await change(page, 'part-hole', 29);
    await change(page, 'thickness', 20);
    const original = await stored(page);
    await choose();
    await select.selectOption('ultimarc-classic');
    assert.match(await hole.innerText(), /29 mm.*retained.*Opening unknown/);
    assert.match(await thickness.innerText(), /within the documented range/);
    assert.deepEqual(await stored(page), original);
    await select.selectOption('ultimarc-ultralux');
    assert.match(
      await page.locator('#hardware-evidence-note').innerText(),
      /^Manufacturer drawing ·/,
    );
    assert.match(await hole.innerText(), /29 mm.*retained.*28–30 mm/);
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /within the documented 28–30 mm opening range/,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'Ultimarc button reference mobile');
    await page.locator('#hardware-apply').click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    const applied = await stored(page);
    assert.deepEqual(component(applied, 'b1'), {
      ...component(original, 'b1'),
      diameter: 34 / 25.4,
      hardwareProfileId: 'ultimarc-ultralux',
    });
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), original);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), applied);
    await choose();
    await select.selectOption('ultimarc-goldleaf');
    assert.match(
      await page.locator('#hardware-evidence-note').innerText(),
      /^Official product specification ·/,
    );
    assert.match(await hole.innerText(), /29 mm.*retained.*Opening unknown/);
    assert.match(await thickness.innerText(), /outside the documented maximum 19 mm/);
    assert.match(
      await page.locator('#hardware-outer-preview').innerText(),
      /retained; flange unknown/,
    );
    await page.locator('#hardware-apply').click();
    const goldleaf = await stored(page);
    assert.deepEqual(component(goldleaf, 'b1'), {
      ...component(applied, 'b1'),
      hardwareProfileId: 'ultimarc-goldleaf',
    });
    await page.reload();
    await view(page, '2d');
    await chooseControl(page, 'b1');
    assert.match(await page.locator('#hardware-current').innerText(), /GoldLeaf/);
    assert.deepEqual(await stored(page), goldleaf);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('Baolian order groups retain unknown openings, evidence and history', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await view(page, '2d');
  await page.locator('.component').first().waitFor();
  const dialog = page.locator('#hardware-dialog');
  const select = page.locator('#hardware-profile');
  const choose = async () => {
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
    await dialog.waitFor();
  };
  try {
    await studioChoice(page, 'Millimeters');
    await chooseControl(page, 'b1');
    await change(page, 'part-hole', 29);
    const original = await stored(page);
    await choose();
    assert.equal(await select.locator('optgroup[label="Baolian"] option').count(), 5);
    await select.selectOption('baolian-round-locking-iii-click');
    assert.match(
      await page.locator('#hardware-evidence-note').innerText(),
      /document revision 1.1.*10113900.*10113906/,
    );
    assert.match(
      await page.locator('#hardware-hole-preview').innerText(),
      /29 mm.*retained.*Opening unknown/,
    );
    assert.match(
      await page.locator('#hardware-thickness-preview').innerText(),
      /allowable mounting thickness is not documented/,
    );
    assert.deepEqual(await stored(page), original);
    await select.selectOption('baolian-strengthened-round-24-click');
    assert.equal(await page.locator('#hardware-apply').isDisabled(), true);
    await select.selectOption('baolian-round-locking-iii-no-click');
    assert.match(await page.locator('#hardware-evidence-note').innerText(), /10113907.*10113913/);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await stored(page), original);
    await choose();
    await select.selectOption('baolian-round-locking-short-travel');
    assert.match(
      await page.locator('#hardware-evidence-note').innerText(),
      /Listed SKUs: 10123030,.*10123035\./,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'Baolian button reference mobile');
    await page.locator('#hardware-apply').click();
    const applied = await stored(page);
    assert.deepEqual(component(applied, 'b1'), {
      ...component(original, 'b1'),
      diameter: 32.8 / 25.4,
      hardwareProfileId: 'baolian-round-locking-short-travel',
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), original);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), applied);
    await page.reload();
    await view(page, '2d');
    await chooseControl(page, 'b1');
    assert.match(
      await page.locator('#hardware-current').innerText(),
      /Round-Locking 30 \(short travel\)/,
    );
    assert.deepEqual(await stored(page), applied);
    await view(page, '3d');
    await cameraChoice(page, 'Front');
    const geometry = await page.locator('#model-stage').evaluate((svg) => {
      const rim = svg.querySelector<SVGGraphicsElement>('[data-rim="b1"]')?.getBBox();
      const cap = svg.querySelector<SVGGraphicsElement>('[data-cap="b1"]')?.getBBox();
      if (!rim || !cap) throw Error('Missing raised geometry');
      const scale = rim.width / 32.8;
      return {
        evidence: svg.querySelector('[data-raised="b1"]')?.getAttribute('data-raised-evidence'),
        rim: rim.height / scale,
        cap: cap.width / scale,
        rise: (rim.height + cap.height) / scale,
      };
    });
    assert.equal(geometry.evidence, 'documented');
    assert.ok(Math.abs(geometry.rim - 3.5) < 0.05);
    assert.ok(Math.abs(geometry.cap - 24.7) < 0.05);
    assert.ok(Math.abs(geometry.rise - 7.2) < 0.05);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('documented button reference preview, cancel, apply, history, import and manual override', async () => {
  const { page, errors } = await open();
  const dialog = page.locator('#hardware-dialog');
  const choose = page.locator('#hardware-choose');
  const select = page.locator('#hardware-profile');
  const apply = page.locator('#hardware-apply');
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    await page.locator('#group-members input[data-part-id="b2"]').check();
    const before = await stored(page);
    await tab(page, 'selected');
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    assert.deepEqual(
      await select
        .locator('optgroup')
        .evaluateAll((groups) => groups.map((g) => g.getAttribute('label'))),
      [
        'Seimitsu',
        'Sanwa Denshi',
        'Industrias Lorenzo',
        'Qanba',
        'GamerFinger',
        'E-Switch',
        'Ultimarc',
        'Baolian',
        'Crown (Samducksa)',
        'OpenStickCommunity',
      ],
    );
    assert.equal(await select.locator('option').count(), 63);
    for (const [profile, flange] of [
      ['il-a0212', '33.4 mm flange'],
      ['il-a0201c4tt000', '33.5 mm flange'],
    ] as const) {
      await select.selectOption(profile);
      assert.match(await page.locator('#hardware-hole-preview').innerText(), /28.5 mm/);
      assert.ok((await page.locator('#hardware-outer-preview').innerText()).includes(flange));
    }
    assert.equal(await select.locator('optgroup[label="E-Switch"] option').count(), 8);
    assert.equal(await select.locator('optgroup[label="Crown (Samducksa)"] option').count(), 4);
    assert.equal(await select.locator('optgroup[label="OpenStickCommunity"] option').count(), 14);
    await select.selectOption('sanwa-obsf-30rg');
    assert.match(await page.locator('#hardware-thickness-preview').innerText(), /maximum 3.7 mm/);
    await select.selectOption('il-a0204');
    assert.match(await page.locator('#hardware-outer-preview').innerText(), /34 mm flange/);
    await select.selectOption('il-a0201');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /28.5 mm/);
    assert.match(await page.locator('#hardware-outer-preview').innerText(), /33.5 mm flange/);
    assert.match(
      await page.locator('#hardware-thickness-preview').innerText(),
      /within the documented range/,
    );
    assert.match(
      (await page.locator('#hardware-source').getAttribute('href')) ?? '',
      /^https:\/\/www\.industrias-lorenzo\.com\//,
    );
    assert.deepEqual(await stored(page), before);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await dialog.isVisible(), false);
    assert.deepEqual(await stored(page), before);
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    await select.selectOption('il-a0201');
    await apply.click();
    const chosen = await stored(page);
    assert.deepEqual(component(chosen, 'b1'), {
      ...component(before, 'b1'),
      diameter: 33.5 / 25.4,
      hole: 28.5 / 25.4,
      hardwareProfileId: 'il-a0201',
    });
    assert.deepEqual(chosen.groups, before.groups);
    assert.deepEqual(
      chosen.parts.filter((p) => p.id !== 'b1'),
      before.parts.filter((p) => p.id !== 'b1'),
    );
    assert.match(await page.locator('#warnings').innerText(), /Physical fit is not tested/);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), chosen);
    await page.reload();
    await page.locator('.component').first().waitFor();
    await chooseControl(page, 'b1');
    assert.match(await page.locator('#hardware-current').innerText(), /Industrias Lorenzo PSL/);
    await change(page, 'part-hole', 1);
    assert.match(await page.locator('#hardware-notes').innerText(), /Saved dimensions differ/);
    assert.match(
      await page.locator('#hardware-current').innerText(),
      /Custom dimensions.*Industrias Lorenzo PSL/,
    );
    await page.locator('#undo').click();
    assert.doesNotMatch(await page.locator('#hardware-current').innerText(), /Custom dimensions/);
    await page.locator('#redo').click();
    assert.match(await page.locator('#hardware-current').innerText(), /Custom dimensions/);
    const edited = await stored(page);
    await tab(page, 'selected');
    await page.locator('#hardware-clear').click();
    assert.equal(component(await stored(page), 'b1').hardwareProfileId, undefined);
    assert.equal(component(await stored(page), 'b1').hole, 1);
    const save = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const bytes = await readFile(await (await save).path());
    assert.equal(component(parseDesign(bytes.toString()), 'b1').hole, 1);
    const future = {
      ...edited,
      parts: edited.parts.map((p) =>
        p.id === 'b1' ? { ...p, hardwareProfileId: 'future-model' } : p,
      ),
    };
    await page.locator('#file').setInputFiles({
      name: 'future.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(future)),
    });
    await page.getByText('Design imported.', { exact: true }).waitFor({ state: 'attached' });
    await chooseControl(page, 'b1');
    assert.match(await page.locator('#hardware-current').innerText(), /Unknown reference/);
    assert.match(await page.locator('#warnings').innerText(), /Saved dimensions are unchanged/);
    assert.deepEqual(await stored(page), future);
    await chooseControl(page, 'stick');
    assert.equal(await choose.isVisible(), false);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('mobile button reference handles unknown flange and incompatible geometry without inventing dimensions', async () => {
  const context = await browser.newContext(touchContext);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await page.locator('.component').first().waitFor();
  try {
    await chooseControl(page, 'coin');
    await change(page, 'part-hole', 1);
    await change(page, 'part-diameter', 1.1);
    const before = await stored(page);
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
    await page.locator('#hardware-profile').selectOption('sanwa-obsf-30');
    assert.equal(await page.locator('#hardware-apply').isDisabled(), true);
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /larger than the current outer diameter/,
    );
    assert.match(await page.locator('#hardware-outer-preview').innerText(), /flange unknown/);
    assert.match(
      await page.locator('#hardware-thickness-preview').innerText(),
      /outside the documented maximum/,
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    const dimensions = await page.locator('#hardware-dialog').boundingBox();
    assert.ok(dimensions && dimensions.width <= 390 && dimensions.height <= 844);
    await checkAccessibility(page, 'hardware reference mobile');
    await page.keyboard.press('Escape');
    assert.deepEqual(await stored(page), before);
    await change(page, 'part-diameter', 1.32);
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
    await page.locator('#hardware-profile').selectOption('sanwa-obsf-30');
    assert.equal(await page.locator('#hardware-apply').isDisabled(), false);
    await page.locator('#hardware-apply').click();
    assert.equal(component(await stored(page), 'coin').diameter, 1.32);
    assert.equal(component(await stored(page), 'coin').hole, 30 / 25.4);
    assert.match(await page.locator('#hardware-notes').innerText(), /flange diameter is unknown/);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('studio uses the shared two-option mode control with system defaults and saved preferences', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    colorScheme: 'light',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const root = page.locator('html');
  const control = page.getByRole('group', { name: 'Interface mode' });
  const light = control.getByRole('button', { name: 'Light' });
  const dark = control.getByRole('button', { name: 'Dark' });
  const assertMode = async (mode: 'light' | 'dark') => {
    await page.waitForFunction(
      (expected) =>
        document.documentElement.dataset['theme'] === expected &&
        document
          .querySelector('#theme-mode button[aria-pressed=true]')
          ?.getAttribute('data-mode') === expected,
      mode,
    );
    await tab(page, 'panel');
    assert.equal(await control.locator('button[aria-pressed=true]').count(), 1);
  };
  const selection = () =>
    control.evaluate((el) => ({
      transform: getComputedStyle(el, '::before').transform,
      duration: getComputedStyle(el, '::before').transitionDuration,
    }));
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await assertMode('light');
    assert.deepEqual(
      await control
        .getByRole('button')
        .allTextContents()
        .then((t) => t.map((x) => x.trim())),
      ['Light', 'Dark'],
    );
    assert.equal(await root.getAttribute('data-palette'), 'studio-slate');
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/appearance-v1')),
      null,
    );
    await choosePalette(page, 'cps2');
    await page.emulateMedia({ colorScheme: 'dark' });
    await assertMode('dark');
    const darkStyle = await selection();
    await light.focus();
    await page.keyboard.press('Space');
    await assertMode('light');
    await control.evaluate((e) =>
      Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
    );
    const lightStyle = await selection();
    assert.notEqual(lightStyle.transform, darkStyle.transform);
    assert.ok(lightStyle.duration.split(',').some((d) => parseFloat(d) > 0));
    await page.reload();
    await assertMode('light');
    assert.equal(await root.getAttribute('data-palette'), 'cps2');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await dark.click();
    await assertMode('dark');
    assert.equal((await selection()).duration, '0s');
    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      const bounds = required(await control.boundingBox());
      for (const button of [light, dark]) {
        const b = required(await button.boundingBox());
        assert.ok(b.x >= bounds.x && b.x + b.width <= bounds.x + bounds.width + 1);
        // Firefox can lose a fraction of a pixel when Playwright subtracts distant
        // page coordinates. Read the rendered height directly at the mobile breakpoint.
        if (width <= 850)
          assert.ok((await button.evaluate((el) => el.getBoundingClientRect().height)) >= 44);
      }
    }
    await light.click();
    await assertMode('light');
    await checkAccessibility(page, 'studio mobile light mode selector');
    await page.reload();
    await assertMode('light');
    // Preserve the old storage format and saved dark choice even on a light OS.
    await page.evaluate(() => {
      localStorage.setItem(
        'arcade-planner/appearance-v1',
        JSON.stringify({ palette: 'gaming/arcade/cps2', mode: 'dark' }),
      );
    });
    await page.reload();
    await assertMode('dark');
    assert.equal(await root.getAttribute('data-palette'), 'cps2');
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/appearance-v1')),
      JSON.stringify({ palette: 'gaming/arcade/cps2', mode: 'dark' }),
    );
    await light.click();
    await assertMode('light');
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/appearance-v1')),
      JSON.stringify({ palette: 'cps2', mode: 'light' }),
    );
    await page.reload();
    await assertMode('light');
    assert.equal(await root.getAttribute('data-palette'), 'cps2');
    await choosePalette(page, 'phosphor');
    assert.equal(await root.getAttribute('data-palette'), 'phosphor');
    await page.reload();
    await assertMode('light');
    assert.equal(await root.getAttribute('data-palette'), 'phosphor');
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure(context.pages());
    throw error;
  } finally {
    await context.close();
  }
});

void test('trackball and spinner placement preserves legacy autosaves and exports only known openings', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v2 = async (): Promise<Design> =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2'))),
    );
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 24);
    const legacy = await stored(page);
    assert.equal(legacy.version, 1);
    await tab(page, 'controls');
    await page.locator('#add-trackball').click();
    assert.equal(await page.locator('#tab-controls').getAttribute('aria-selected'), 'true');
    await tab(page, 'selected');
    const ballId = await page.locator('#part-list').inputValue();
    assert.equal((await v2()).version, 2);
    assert.equal(component(await v2(), ballId).kind, 'trackball');
    assert.equal(component(await v2(), ballId).hole, null);
    assert.deepEqual(await stored(page), legacy);
    assert.equal(await page.locator('#part-hole').inputValue(), '');
    assert.equal(await page.locator('#hardware-controls').isVisible(), true);
    assert.equal(await page.locator('#deck-notice').isVisible(), true);
    // Undo the opt-in version change, then redo it without touching the legacy save.
    await page.locator('#undo').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2')), null);
    assert.deepEqual(await stored(page), legacy);
    await page.locator('#redo').click();
    assert.equal(component(await v2(), ballId).hole, null);
    await chooseControl(page, ballId);
    await change(page, 'part-x', 19);
    await change(page, 'part-y', 6);
    await change(page, 'part-hole', 3.25);
    assert.equal(component(await v2(), ballId).hole, 3.25);
    assert.equal(component(await v2(), ballId).diameter, 3);
    await tab(page, 'controls');
    await page.locator('#add-spinner').click();
    assert.equal(await page.locator('#tab-controls').getAttribute('aria-selected'), 'true');
    await tab(page, 'selected');
    const spinnerId = await page.locator('#part-list').inputValue();
    await change(page, 'part-x', 19);
    await change(page, 'part-y', 2.5);
    assert.equal(component(await v2(), spinnerId).kind, 'spinner');
    assert.equal(component(await v2(), spinnerId).hole, null);
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    await page.locator('#group-members input[data-part-id="' + ballId + '"]').check();
    const before = await v2();
    await page.locator('[data-id="' + spinnerId + '"]').focus();
    await page.keyboard.press('ArrowRight');
    const moved = await v2();
    assert.ok(component(moved, spinnerId).x > component(before, spinnerId).x);
    assert.equal(
      component(moved, ballId).x - component(before, ballId).x,
      component(moved, spinnerId).x - component(before, spinnerId).x,
    );
    await page.locator('#undo').click();
    assert.deepEqual(await v2(), before);
    await page.locator('#redo').click();
    assert.deepEqual(await v2(), moved);
    await view(page, 'drill');
    assert.equal(
      await page.locator('[data-id="' + ballId + '"] [data-opening=known]').getAttribute('r'),
      '1.625',
    );
    assert.equal(
      await page.locator('[data-id="' + spinnerId + '"] [data-opening=known]').count(),
      0,
    );
    assert.match(await page.locator('#warnings').innerText(), /opening unknown; omitted/);
    const svgDownload = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svgText = await readFile(await (await svgDownload).path(), 'utf8');
    assert.ok(svgText.includes('data-part="' + ballId + '"'));
    assert.ok(!svgText.includes('data-part="' + spinnerId + '"'));
    assert.match(svgText, /Unknown openings omitted/);
    const pngDownload = page.waitForEvent('download');
    await menu(page, 'Export', 'PNG');
    const png = await readFile(await (await pngDownload).path());
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    const pdfDownload = page.waitForEvent('download');
    await menu(page, 'Export', 'PDF build plan');
    const pdfData = await readFile(await (await pdfDownload).path());
    assert.ok((await PDFDocument.load(pdfData)).getPageCount() >= 2);
    const jsonDownload = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const json = await readFile(await (await jsonDownload).path());
    assert.deepEqual(parseDesign(json.toString()), moved);
    await page.reload();
    await page.locator('[data-id="' + spinnerId + '"]').waitFor();
    assert.deepEqual(await v2(), moved);
    assert.deepEqual(await stored(page), legacy);
    await chooseControl(page, ballId);
    await tab(page, 'selected');
    await page.locator('#part-hole').fill('');

    await page.locator('#part-hole').press('Tab');
    assert.equal(component(await v2(), ballId).hole, null);
    await page.locator('#undo').click();
    assert.equal(component(await v2(), ballId).hole, 3.25);
    // Reopening a portable v2 file restores the exact snapshot.
    await page
      .locator('#file')
      .setInputFiles({ name: 'deck.json', mimeType: 'application/json', buffer: json });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    assert.deepEqual(await v2(), moved);
    // Reject a file that mislabels extended geometry as a legacy design.
    const invalid = { ...moved, version: 1 };
    await page.locator('#file').setInputFiles({
      name: 'wrong-version.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(invalid)),
    });
    await page.waitForFunction(() =>
      document.getElementById('status')?.textContent?.includes('Could not open design'),
    );
    assert.deepEqual(await v2(), moved);
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseControl(page, spinnerId);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await checkAccessibility(page, 'extended control editor mobile');
    await tab(page, 'selected');
    await page.locator('#duplicate').click();
    const copy = component(await v2(), await page.locator('#part-list').inputValue());
    assert.equal(copy.kind, 'spinner');
    assert.equal(copy.hole, null);
    await tab(page, 'selected');
    await page.locator('#remove').click();
    assert.equal(
      (await v2()).parts.some((p) => p.id === copy.id),
      false,
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure(context.pages());
    throw error;
  } finally {
    await context.close();
  }
});

void test('button legend picker previews and persists decorative icons and text without changing drilling geometry', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    await chooseControl(page, 'b1');
    const before = await stored(page);
    const face = page.locator('#layout [data-id="b1"]');
    assert.equal(await page.locator('#legend-choice option').count(), 34);
    await tab(page, 'selected');
    await page.locator('#legend-choice').selectOption('icon:play');
    assert.equal(await face.locator('[data-legend] path').count(), 1);
    assert.equal(await page.locator('#legend-preview [data-legend] path').count(), 1);
    assert.deepEqual(component(await stored(page), 'b1').legend, {
      kind: 'icon',
      id: 'play',
      ink: 'auto',
    });
    const compare = component(await stored(page), 'b1');
    const { legend: ignored, ...geometry } = compare;
    assert.ok(ignored);
    assert.deepEqual(geometry, component(before, 'b1'));
    await page.locator('#legend-ink').selectOption('white');
    assert.equal(await face.locator('[data-legend] path').getAttribute('stroke'), '#ffffff');
    const silhouettes: string[] = [];
    for (const id of ['player-one', 'player-two', 'player-three', 'player-four']) {
      await tab(page, 'selected');
      await page.locator('#legend-choice').selectOption('icon:' + id);
      const path = face.locator('[data-legend] path');
      assert.equal(await path.getAttribute('fill'), '#ffffff');
      assert.equal(await path.getAttribute('stroke'), 'none');
      const geometry = required(await path.getAttribute('d'));
      assert.equal(
        await page.locator('#legend-preview [data-legend] path').getAttribute('d'),
        geometry,
      );
      const bounds = await path.evaluate((element) => {
        if (!(element instanceof SVGGraphicsElement)) throw Error('Expected SVG legend');
        const { x, y, width, height } = element.getBBox();
        return { x, y, width, height };
      });
      assert.ok(Math.abs(bounds.x + bounds.width / 2) < 0.01, 'Horizontally centered');
      assert.ok(Math.abs(bounds.y + bounds.height / 2) < 0.01, 'Vertically centered');
      assert.ok(Math.abs(bounds.width - (5 + silhouettes.length * 6)) < 0.01);
      assert.ok(Math.abs(bounds.height - 9) < 0.01, 'Identical height for all counts');
      assert.ok(bounds.x >= -12 && bounds.x + bounds.width <= 12);
      silhouettes.push(geometry);
      const pending = page.waitForEvent('download');
      await menu(page, 'Export', 'SVG');
      assert.ok(
        (await readFile(await (await pending).path(), 'utf8')).includes(
          'd="' + geometry + '" fill="#ffffff"',
        ),
      );
    }
    assert.equal(new Set(silhouettes).size, 4);
    for (const [i, path] of silhouettes.entries()) assert.equal(path.split('M').length - 1, i + 1);
    for (const id of [
      'square',
      'triangle',
      'circle',
      'cross',
      'capture',
      'touchpad',
      'create',
      'mute',
    ]) {
      await tab(page, 'selected');
      await page.locator('#legend-choice').selectOption('icon:' + id);
      const path = face.locator('[data-legend] path');
      const geometry = required(await path.getAttribute('d'));
      assert.equal(await path.getAttribute('fill'), 'none');
      assert.equal(await path.getAttribute('stroke'), '#ffffff');
      assert.equal(
        await page.locator('#legend-preview [data-legend] path').getAttribute('d'),
        geometry,
      );
      const fits = await path.evaluate((element) => {
        if (!(element instanceof SVGGraphicsElement)) throw Error('Expected SVG path');
        const { x, y, width, height } = element.getBBox();
        return x >= -10 && x + width <= 10 && y >= -10 && y + height <= 10;
      });
      assert.ok(fits, 'Console symbol fits normalized face');
      // Exercise all eight interactive choices and an actual downloaded export.
      // The model test verifies every canonical path in an SVG; avoid the
      // browser's rapid-download limit when cycling through the picker.
      if (id === 'mute') {
        const pending = page.waitForEvent('download');
        await menu(page, 'Export', 'SVG');
        assert.ok(
          (await readFile(await (await pending).path(), 'utf8')).includes(
            'd="' + geometry + '" fill="none" stroke="#ffffff"',
          ),
        );
      }
      assert.deepEqual(component(await stored(page), 'b1').legend, {
        kind: 'icon',
        id,
        ink: 'white',
      });
    }
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('#legend-choice').inputValue(), 'icon:mute');
    await tab(page, 'selected');
    await page.locator('#legend-choice').selectOption('text');
    await page.locator('#legend-text').fill('2');
    await page.locator('#legend-text').press('Tab');
    assert.equal(await face.locator('[data-legend] text').textContent(), '2');
    await page.locator('#legend-text').fill('<&>!');
    await page.locator('#legend-text').press('Tab');
    assert.equal(await face.locator('[data-legend] text').textContent(), '<&>!');
    const download = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.match(await readFile(await (await download).path(), 'utf8'), /&lt;&amp;&gt;!/);
    const pngDownload = page.waitForEvent('download');
    await menu(page, 'Export', 'PNG');
    assert.equal(
      (await readFile(await (await pngDownload).path())).subarray(1, 4).toString(),
      'PNG',
    );
    await view(page, 'drill');
    assert.equal(await face.locator('[data-legend]').count(), 0);
    const drillDownload = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.doesNotMatch(await readFile(await (await drillDownload).path(), 'utf8'), /data-legend/);
    await view(page, 'layout');
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('#legend-text').inputValue(), '<&>!');
    await tab(page, 'selected');
    await page.locator('#legend-choice').selectOption('none');
    assert.equal(component(await stored(page), 'b1').legend, undefined);
    await page.locator('#undo').click();
    assert.equal(await face.locator('[data-legend] text').textContent(), '<&>!');
    await tab(page, 'selected');
    await page.locator('#duplicate').click();
    const copy = component(await stored(page), await page.locator('#part-list').inputValue());
    assert.deepEqual(copy.legend, { kind: 'text', text: '<&>!', ink: 'white' });
    await chooseControl(page, 'stick');
    assert.equal(await page.locator('#legend-controls').isVisible(), false);
    await chooseControl(page, 'coin');
    await page.setViewportSize({ width: 390, height: 844 });
    await tab(page, 'selected');
    await page.locator('#legend-choice').selectOption('icon:coin');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await checkAccessibility(page, 'button legend picker mobile');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure(context.pages());
    throw error;
  } finally {
    await context.close();
  }
});

void test('trackball and spinner reference picker previews variants and preserves unknown bores', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v2 = async (): Promise<Design> =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2'))),
    );
  const choose = page.locator('#hardware-choose'),
    select = page.locator('#hardware-profile');
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await tab(page, 'controls');
    await page.locator('#add-trackball').click();
    assert.equal(await page.locator('#tab-controls').getAttribute('aria-selected'), 'true');
    await tab(page, 'selected');
    const ball = await page.locator('#part-list').inputValue();
    const before = await v2();
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    assert.equal(await select.locator('option').count(), 7);
    await select.selectOption('ultimarc-u-trak/with-trim-alternate-in');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /3.5 in/);
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /metric alternate is a different diameter/,
    );
    assert.deepEqual(await v2(), before);
    await select.selectOption('ultimarc-u-trak/without-trim-in');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /3.25 in/);
    assert.match(
      await page.locator('#hardware-thickness-preview').innerText(),
      /Published unit limits disagree/,
    );
    assert.match(
      await page.locator('#hardware-feedback').innerText(),
      /No fastener holes generated/,
    );
    assert.deepEqual(await v2(), before);
    await page.locator('#hardware-dialog').getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await v2(), before);
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    await select.selectOption('ultimarc-u-trak/with-trim-mm');
    await page.locator('#hardware-apply').click();
    const applied = await v2();
    assert.equal(component(applied, ball).hole, 86 / 25.4);
    assert.deepEqual(component(applied, ball).deckReference, {
      profileId: 'ultimarc-u-trak',
      optionId: 'with-trim-mm',
    });
    assert.match(await page.locator('#hardware-current').innerText(), /With trim/);
    await page.locator('#undo').click();
    assert.deepEqual(await v2(), before);
    await page.locator('#redo').click();
    assert.deepEqual(await v2(), applied);
    await chooseControl(page, ball);
    await change(page, 'part-hole', 3.5);
    assert.match(await page.locator('#hardware-notes').innerText(), /Saved dimensions differ/);
    assert.match(
      await page.locator('#hardware-current').innerText(),
      /Custom dimensions.*With trim/,
    );
    await page.locator('#undo').click();
    assert.doesNotMatch(await page.locator('#hardware-current').innerText(), /Custom dimensions/);
    await page.locator('#redo').click();
    assert.match(await page.locator('#hardware-current').innerText(), /Custom dimensions/);
    await tab(page, 'selected');
    await page.locator('#hardware-clear').click();
    assert.equal(component(await v2(), ball).hole, 3.5);
    assert.equal(component(await v2(), ball).deckReference, undefined);
    await tab(page, 'controls');
    await page.locator('#add-spinner').click();
    assert.equal(await page.locator('#tab-controls').getAttribute('aria-selected'), 'true');
    await tab(page, 'selected');
    const spinner = await page.locator('#part-list').inputValue();
    await page.setViewportSize({ width: 390, height: 844 });
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    assert.equal(await select.locator('option').count(), 4);
    await select.selectOption('ultimarc-spintrak/large');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /Unknown.*retained/);
    await checkAccessibility(page, 'control-deck hardware reference mobile');
    await page.locator('#hardware-apply').click();
    assert.equal(component(await v2(), spinner).hole, null);
    assert.equal(component(await v2(), spinner).diameter, 42 / 25.4);
    await change(page, 'part-hole', 1.125);
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    await select.selectOption('ultimarc-spintrak/medium-sculptured');
    await page.locator('#hardware-apply').click();
    assert.equal(component(await v2(), spinner).hole, 1.125);
    assert.equal(component(await v2(), spinner).diameter, 38 / 25.4);
    const final = await v2();
    await page.reload();
    await page.locator('[data-id="' + spinner + '"]').waitFor();
    assert.deepEqual(await v2(), final);
    await chooseControl(page, spinner);
    await choose.click();
    await page.locator('#hardware-dialog').waitFor();
    assert.equal(await select.inputValue(), 'ultimarc-spintrak/medium-sculptured');
    await page.keyboard.press('Escape');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure(context.pages());
    throw error;
  } finally {
    await context.close();
  }
});

void test('measured underside dialog preserves geometry and exports a separate clearance projection', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v2 = async (): Promise<Design> =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2'))),
    );
  const dialog = page.locator('#underside-dialog');
  const enter = async (width: string, depth: string, x: string, y: string, height: string) => {
    await page.locator('#underside-width').fill(width);
    await page.locator('#underside-depth').fill(depth);
    await page.locator('#underside-x').fill(x);
    await page.locator('#underside-y').fill(y);
    await page.locator('#underside-height').fill(height);
  };
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const legacy = await stored(page);
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.locator('#underside-edit').click();
    await dialog.waitFor();
    assert.equal(await page.locator('#underside-apply').isEnabled(), false);
    await enter('3', '2.5', '.25', '-.25', '2');
    assert.match(await page.locator('#underside-feedback').innerText(), /1 of 9/);
    await dialog.getByRole('button', { name: 'Close dialog', exact: true }).press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2')), null);
    assert.deepEqual(await stored(page), legacy);
    await tab(page, 'selected');
    await page.locator('#underside-edit').click();
    await dialog.waitFor();
    await assertDialogFits(dialog);
    assert.equal(await page.locator('#underside-width').inputValue(), '');
    await enter('3', '2.5', '.25', '-.25', '2');
    await page.locator('#underside-apply').click();
    const first = await v2();
    assert.deepEqual(component(first, 'b1').underside, {
      width: 3,
      depth: 2.5,
      offsetX: 0.25,
      offsetY: -0.25,
      height: 2,
    });
    assert.deepEqual(await stored(page), legacy);
    await chooseControl(page, 'b2');
    await tab(page, 'selected');
    await page.locator('#underside-edit').click();
    await dialog.waitFor();
    await enter('3', '2.5', '0', '0', '');
    assert.match(await page.locator('#underside-feedback').innerText(), /overlap or touch/);
    await page.locator('#underside-apply').click();
    const both = await v2();
    assert.equal(component(both, 'b2').underside?.height, null);
    await view(page, 'clearance');
    assert.equal(await page.locator('#layout [data-underside]').count(), 2);
    assert.equal(await page.locator('#layout [data-conflict=true]').count(), 2);
    assert.match(await page.locator('#warnings').innerText(), /7 footprint\(s\) unknown/);
    assert.equal(await page.locator('#layout [data-opening]').count(), 0);
    await page.locator('#undo').click();
    assert.deepEqual(await v2(), first);
    await page.locator('#redo').click();
    assert.deepEqual(await v2(), both);
    const svg = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svgText = await readFile(await (await svg).path(), 'utf8');
    assert.match(svgText, /UNDERSIDE PROJECTION/);
    assert.match(svgText, /data-underside="b1"/);
    assert.match(svgText, /7 unknown footprints/);
    const png = page.waitForEvent('download');
    await menu(page, 'Export', 'PNG');
    assert.equal((await readFile(await (await png).path())).subarray(1, 4).toString(), 'PNG');
    await view(page, 'drill');
    assert.equal(await page.locator('#layout [data-underside]').count(), 0);
    const drill = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.doesNotMatch(await readFile(await (await drill).path(), 'utf8'), /data-underside/);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(await v2(), both);
    await chooseControl(page, 'b2');
    await page.setViewportSize({ width: 390, height: 844 });
    await studioChoice(page, 'Millimeters');
    await tab(page, 'selected');
    await page.locator('#underside-edit').click();
    await dialog.waitFor();
    assert.equal(await page.locator('#underside-width').inputValue(), '76.2');
    assert.equal(await page.locator('#underside-height').inputValue(), '');
    await checkAccessibility(page, 'measured underside dialog mobile');
    await page.locator('#underside-apply').click();
    assert.deepEqual(await v2(), both);
    await page.locator('#underside-clear').click();
    assert.equal(component(await v2(), 'b2').underside, undefined);
    await page.locator('#undo').click();
    assert.deepEqual(await v2(), both);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure(context.pages());
    throw error;
  } finally {
    await context.close();
  }
});

void test('Four-button row uses metric pitch, first gap and drop with reversible edits', async () => {
  const { page, errors } = await open();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    for (const id of ['b2', 'b3', 'b4', 'stick', 'coin', 'start'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    await studioChoice(page, 'Millimeters');
    const before = await stored(page);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-dialog').waitFor();
    const select = page.locator('#layout-preset');
    await select.selectOption('four-row');
    assert.match(await page.locator('#layout-feedback').innerText(), /Preview ready/);
    const gap = page.locator('#layout-gap'),
      drop = page.locator('#layout-vertical'),
      apply = page.locator('#layout-apply');
    await assertDialogFits(page.locator('#layout-dialog'));
    assert.match(await page.locator('#layout-gap-caption').innerText(), /mm/);
    await page.locator('#layout-horizontal').fill('38.1');
    await gap.fill('38.1');
    await drop.fill('0');
    assert.equal(await apply.isEnabled(), true);
    await gap.fill('28.575');
    assert.equal(await apply.isDisabled(), true);
    assert.match(await page.locator('#layout-feedback').innerText(), /overlap/);
    await select.selectOption('straight');
    assert.equal(await gap.isVisible(), false);
    await select.selectOption('four-row');
    await page.locator('#layout-horizontal').fill('38.1');
    await gap.fill('28.575');
    await drop.fill('25.4');
    assert.deepEqual(await stored(page), before);
    await apply.click();
    const after = await stored(page),
      first = component(after, 'b1'),
      second = component(after, 'b2');
    assert.ok(Math.abs(second.x - first.x - 1.125) < 1e-8);
    assert.ok(Math.abs(first.y - second.y - 1) < 1e-8);
    assert.ok(Math.abs(component(after, 'b4').x - second.x - 3) < 1e-8);
    for (const id of ['coin', 'start', 'stick'])
      assert.deepEqual(component(after, id), component(before, id));
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('Rectangular X previews independent Run offsets and undoes the entire edit', async () => {
  const { page, errors } = await open();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6', 'stick', 'coin'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    const before = await stored(page);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-dialog').waitFor();
    const select = page.locator('#layout-preset');
    const run = page.locator('#layout-run'),
      apply = page.locator('#layout-apply');
    await select.selectOption('rectangular-x');
    assert.equal(await run.isVisible(), true);
    await page.locator('#layout-horizontal').fill('3');
    await page.locator('#layout-vertical').fill('2.5');
    await page.locator('#layout-run-x').fill('0');
    await page.locator('#layout-run-y').fill('0');
    assert.equal(await apply.isDisabled(), true);
    assert.match(await page.locator('#layout-feedback').innerText(), /overlap/);
    await select.selectOption('mortal-kombat');
    assert.equal(await run.isVisible(), false);
    await select.selectOption('rectangular-x');
    await page.locator('#layout-run-x').fill('-2');
    await page.locator('#layout-run-y').fill('4');
    assert.deepEqual(await stored(page), before);
    await apply.click();
    const after = await stored(page),
      first = component(after, 'b1');
    assert.ok(Math.abs(component(after, 'b6').x - first.x + 2) < 1e-8);
    assert.ok(Math.abs(component(after, 'b6').y - first.y - 4) < 1e-8);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('Mortal Kombat row and hybrid layouts expose distinct choices and preserve existing controls', async () => {
  const { page, errors } = await open();
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6', 'stick', 'coin'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    const before = await stored(page);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-dialog').waitFor();
    const select = page.locator('#layout-preset');
    assert.equal(
      await select
        .locator('option[value="mortal-kombat-seven-hybrid"]')
        .evaluate((option) => option instanceof HTMLOptionElement && option.disabled),
      true,
    );
    await select.selectOption('mortal-kombat-six-row');
    assert.equal(await page.locator('#layout-vertical').isEnabled(), true);
    assert.match(await page.locator('#layout-reference-note').innerText(), /lower middle is Block/);
    assert.equal(
      await page.locator('#layout-preview').getByText('RUN', { exact: true }).count(),
      1,
    );
    assert.equal(await page.locator('#layout-preview').getByText('BL', { exact: true }).count(), 1);
    assert.deepEqual(await stored(page), before);
    await page.locator('#layout-apply').click();
    const rows = await stored(page);
    assert.equal(component(rows, 'b1').y, component(rows, 'b3').y);
    assert.equal(component(rows, 'b2').x, component(rows, 'b5').x);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await tab(page, 'controls');
    await page.locator('#add-button').click();
    const seventh = await page.locator('#part-list').inputValue();
    await tab(page, 'groups');
    await page.locator('#group-members input[data-part-id="' + seventh + '"]').check();
    const sevenBefore = await stored(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    assert.equal(
      await select
        .locator('option[value="mortal-kombat-six-row"]')
        .evaluate((option) => option instanceof HTMLOptionElement && option.disabled),
      true,
    );
    await select.selectOption('mortal-kombat-seven-hybrid');
    assert.equal(await page.locator('#layout-preview').getByText('BL', { exact: true }).count(), 2);
    assert.equal(
      await page.locator('#layout-preview').getByText('RUN', { exact: true }).count(),
      1,
    );
    assert.match(await page.locator('#layout-reference-link').innerText(), /XL Arcade/);
    assert.deepEqual(await stored(page), sevenBefore);
    await page.locator('#layout-apply').click();
    const after = await stored(page);
    assert.ok(component(after, seventh).x < component(after, 'b4').x);
    assert.ok(component(after, seventh).y > component(after, 'b4').y);
    for (const id of ['stick', 'coin', 'start'])
      assert.deepEqual(component(after, id), component(sevenBefore, id));
    assert.deepEqual(after.groups, sevenBefore.groups);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), sevenBefore);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), after);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('inspector tabs keep edits while switching between controls and panel settings', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(url);
  try {
    await tab(page, 'panel');
    await change(page, 'width', 20);
    const before = await stored(page);
    await chooseControl(page, 'b2');
    assert.equal(await page.locator('#tab-selected').getAttribute('aria-selected'), 'true');
    assert.deepEqual(await stored(page), before);
    await page.getByRole('button', { name: 'Set face color Blue' }).click();
    assert.equal(component(await stored(page), 'b2').color, '#287cc6');
    await tab(page, 'panel');
    assert.equal(await page.locator('#width').inputValue(), '20');
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'inspector tabs mobile');
  } finally {
    await context.close();
  }
});

void test('layout titles persist through edits, history, import and actual downloads', async () => {
  const { page, errors } = await open();
  const title = page.locator('#design-title');
  try {
    assert.equal(await title.inputValue(), '');
    assert.equal(await title.getAttribute('aria-label'), 'Design title');
    assert.doesNotMatch(await page.locator('.topline').innerText(), /\\n/);
    await title.fill('Arcade / Test & <name>');
    await title.press('Enter');
    const first = await stored(page);
    assert.equal(first.title, 'Arcade / Test & <name>');
    await page.locator('#undo').click();
    assert.equal(await title.inputValue(), '');
    await page.locator('#redo').click();
    assert.equal(await title.inputValue(), first.title);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.equal(await title.inputValue(), first.title);
    await chooseControl(page, 'b2');
    await page.getByRole('button', { name: 'Set face color Blue' }).click();
    const edited = await stored(page);
    assert.equal(edited.title, first.title);
    const json = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const jsonFile = await json;
    assert.equal(jsonFile.suggestedFilename(), 'arcade-arcade-test-name.json');
    const bytes = await readFile(await jsonFile.path());
    assert.deepEqual(parseDesign(bytes.toString()), edited);
    for (const mode of ['layout', 'drill', 'clearance']) {
      await view(page, mode);
      const pending = page.waitForEvent('download');
      await menu(page, 'Export', 'SVG');
      const file = await pending;
      assert.equal(file.suggestedFilename(), 'arcade-arcade-test-name-' + mode + '.svg');
      assert.match(
        await readFile(await file.path(), 'utf8'),
        /<title>Arcade \/ Test &amp; &lt;name&gt; \| Arcade Builders/,
      );
    }
    const png = page.waitForEvent('download');
    await menu(page, 'Export', 'PNG');
    assert.equal((await png).suggestedFilename(), 'arcade-arcade-test-name-clearance.png');
    const pdf = page.waitForEvent('download');
    await menu(page, 'Export', 'PDF build plan');
    const pdfFile = await pdf;
    assert.equal(pdfFile.suggestedFilename(), 'arcade-arcade-test-name-build-plan.pdf');
    assert.equal(
      (await PDFDocument.load(await readFile(await pdfFile.path()))).getTitle(),
      'Arcade / Test & <name> - Arcade Builders build plan',
    );
    await title.fill('');
    await title.press('Tab');
    assert.equal((await stored(page)).title, undefined);
    await page
      .locator('#file')
      .setInputFiles({ name: 'named.json', mimeType: 'application/json', buffer: bytes });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    assert.deepEqual(await stored(page), edited);
    assert.equal(await title.inputValue(), edited.title);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await title.fill('New name');
    await title.press('Enter');
    assert.equal((await stored(page)).title, 'New name');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('shareable design link requires explicit acceptance and retains the previous workspace', async () => {
  const { page, errors } = await open();
  const receiverContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const receiver = await receiverContext.newPage();
  try {
    const d = setUndersideEnvelope(setDesignTitle(defaultDesign(), 'Shared design'), 'b1', {
      width: 2,
      depth: 2,
      offsetX: 0.25,
      offsetY: 0,
      height: null,
    });
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(d)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await menu(page, 'File', 'Share design');
    await page.locator('#share-link').waitFor();
    const shared = await page.locator('#share-link').inputValue();
    assert.ok(shared.startsWith(url + '/#design=v1.'));
    assert.ok(shared.length <= 8192);
    assert.equal(new URL(page.url()).hash, '');
    await page.locator('#share-close').click();
    await receiver.goto(url);
    await receiver.locator('.component').first().waitFor();
    await change(receiver, 'width', 24);
    const previous = await stored(receiver);
    await receiver.goto(shared);
    await receiver.locator('#share-accept').waitFor();
    assert.match(await receiver.locator('#share-info').innerText(), /Shared design/);
    assert.deepEqual(await stored(receiver), previous);
    assert.equal(
      await receiver.evaluate(() => localStorage.getItem('arcade-planner/design-v2')),
      null,
    );
    await checkAccessibility(receiver, 'shared design confirmation mobile');
    await receiver.locator('#share-close').click();
    await receiver.waitForFunction(() => location.hash === '');
    assert.deepEqual(await stored(receiver), previous);
    await receiver.goto(shared);
    await receiver.locator('#share-accept').click();
    await receiver.waitForFunction(() => location.hash === '');
    const current = await receiver.evaluate(() => localStorage.getItem('arcade-planner/design-v2'));
    assert.deepEqual(parseDesign(required(current)), d);
    assert.equal(await receiver.locator('#design-title').inputValue(), d.title);
    await receiver.locator('#undo').click();
    assert.deepEqual(await stored(receiver), previous);
    await receiver.goto(url + '/#design=v1.bad');
    await receiver.waitForFunction(() =>
      document.getElementById('share-message')?.textContent?.includes('Could not open'),
    );
    assert.equal(await receiver.locator('#share-accept').isVisible(), false);
    await receiver.locator('#share-close').click();
    await receiver.waitForFunction(() => location.hash === '');
    assert.deepEqual(await stored(receiver), previous);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page, receiver]);
    throw error;
  } finally {
    await page.close();
    await receiverContext.close();
  }
});

void test('archive download is a consistent design snapshot with all relevant files', async () => {
  const { page, errors } = await open();
  try {
    const d = setUndersideEnvelope(setDesignTitle(defaultDesign(), 'Workshop package'), 'b1', {
      width: 2,
      depth: 2,
      offsetX: 0,
      offsetY: 0,
      height: 1,
    });
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(d)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await studioChoice(page, 'Millimeters');
    await view(page, 'drill');
    const pending = page.waitForEvent('download', { timeout: 20000 });
    await menu(page, 'Export', 'Project archive');
    await page.locator('#design-title').fill('Changed after export');
    await page.locator('#design-title').press('Enter');
    const zip = await pending;
    assert.equal(zip.suggestedFilename(), 'arcade-workshop-package-archive.zip');
    const entries = readStoredZip(await readFile(await zip.path()));
    const stem = 'arcade-workshop-package';
    assert.deepEqual(
      [...entries.keys()].sort(),
      [
        'manifest.json',
        stem + '.json',
        stem + '-layout.svg',
        stem + '-layout.png',
        stem + '-drill.svg',
        stem + '-drill.png',
        stem + '-clearance.svg',
        stem + '-clearance.png',
        stem + '-build-plan.pdf',
      ].sort(),
    );
    assert.deepEqual(parseDesign(required(entries.get(stem + '.json')).toString()), d);
    for (const mode of ['layout', 'drill', 'clearance'] as const) {
      assert.equal(
        required(entries.get(stem + '-' + mode + '.svg')).toString(),
        svgDocument(d, mode),
      );
      assert.equal(
        required(entries.get(stem + '-' + mode + '.png'))
          .subarray(1, 4)
          .toString(),
        'PNG',
      );
    }
    const plan = await PDFDocument.load(required(entries.get(stem + '-build-plan.pdf')));
    assert.equal(plan.getTitle(), 'Workshop package - Arcade Builders build plan');
    const manifest = record(
      JSON.parse(required(entries.get('manifest.json')).toString()) as unknown,
    );
    assert.equal(manifest['title'], 'Workshop package');
    assert.equal(manifest['units'], 'mm');
    assert.equal(manifest['archiveVersion'], 1);
    assert.equal(array(manifest['files']).length, 8);
    // Ordinary designs omit the clearance drawings, rather than imply measurements.
    await page.locator('#file').setInputFiles({
      name: 'simple.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(defaultDesign())),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const simple = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const simpleFile = await simple;
    const simpleEntries = readStoredZip(await readFile(await simpleFile.path()));
    assert.equal(simpleEntries.size, 7);
    assert.ok(![...simpleEntries.keys()].some((name) => name.includes('clearance')));
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('compact auxiliary creation and system symbols preserve ordinary controls', async () => {
  const { page, errors } = await open();
  try {
    const before = starterFightStick();
    await tab(page, 'controls');
    await page.locator('#add-compact-aux').click();
    const saved = await stored(page);
    const id = await page.locator('#part-list').inputValue();
    const small = component(saved, id);
    assert.equal(small.kind, 'auxiliary');
    assert.equal(small.hole, 24 / 25.4);
    assert.equal(small.diameter, 26.7 / 25.4);
    assert.deepEqual(saved.parts.slice(0, before.parts.length), before.parts);
    assert.match(await page.locator('#hardware-current').innerText(), /PS-14-DN/);
    assert.match(
      await page.locator('#hardware-notes').innerText(),
      /allowable mounting thickness is not documented/,
    );
    for (const symbol of ['guide', 'share', 'view', 'select', 'menu']) {
      await tab(page, 'selected');
      await page.locator('#legend-choice').selectOption('icon:' + symbol);
      assert.equal(
        await page.locator('#layout [data-id="' + id + '"] [data-legend] path').count(),
        1,
      );
      assert.deepEqual(component(await stored(page), id).legend, {
        kind: 'icon',
        id: symbol,
        ink: 'auto',
      });
    }
    await page.locator('#undo').click();
    assert.deepEqual(component(await stored(page), id).legend, {
      kind: 'icon',
      id: 'select',
      ink: 'auto',
    });
    await tab(page, 'controls');
    await page.locator('#add-aux').click();
    assert.equal(
      component(await stored(page), await page.locator('#part-list').inputValue()).diameter,
      1.32,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await page.close();
  }
});

void test('duplicate player group previews placement and saves one independent copy', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors: string[] = [],
    requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.locator('.component').first().waitFor();
  try {
    await change(page, 'width', 36);
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();

    await page.locator('#group-name').fill('Player 1');
    await tab(page, 'groups');
    await page.locator('#group-name').press('Tab');
    for (const id of ['stick', 'b2', 'coin'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    const before = await stored(page);
    const source = required(before.groups[0]);
    assert.ok(!requests.includes('/group-copy-model.mjs'));
    await tab(page, 'groups');
    await page.locator('#duplicate-group').click();
    await page.locator('#group-duplicate-dialog').waitFor();
    assert.ok(requests.includes('/group-copy-model.mjs'));
    assert.equal(await page.locator('#duplicate-group-name').inputValue(), 'Player 2');
    await page.locator('#duplicate-group-x').fill('50');
    assert.equal(await page.locator('#duplicate-group-apply').isEnabled(), false);
    assert.match(await page.locator('#duplicate-group-feedback').innerText(), /does not fit/);
    await page.locator('#group-duplicate-dialog').getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await stored(page), before);
    await tab(page, 'groups');
    await page.locator('#duplicate-group').click();
    await page.locator('#duplicate-group-x').fill('18');
    await page.locator('#duplicate-group-y').fill('0');
    assert.equal(await page.locator('#duplicate-group-apply').isEnabled(), true);
    assert.deepEqual(await stored(page), before);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'duplicate group mobile');
    await page.locator('#duplicate-group-apply').click();
    const after = await stored(page);
    const copied = required(after.groups[1]);
    assert.equal(copied.label, 'Player 2');
    assert.equal(after.parts.length, before.parts.length + source.members.length);
    assert.deepEqual(after.parts.slice(0, before.parts.length), before.parts);
    for (const [i, id] of copied.members.entries()) {
      const original = component(before, required(source.members[i]));
      assert.deepEqual(component(after, id), {
        ...original,
        id,
        x: original.x + 18,
        y: original.y,
      });
    }
    assert.equal(await page.locator('#group-list').inputValue(), copied.id);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), after);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(await stored(page), after);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('underside view exposes thickness advisory and archive without creating cut geometry', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const design = applyButtonProfile(defaultDesign(), 'b1', 'sanwa-obsf-30');
    await page.locator('#file').setInputFiles({
      name: 'reference.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(design)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await view(page, 'clearance');
    assert.equal(await page.locator('[data-recess-advice="b1"]').textContent(), 'R 15.15 mm');
    assert.match(await page.locator('#warnings').innerText(), /Forstner bit/);
    assert.match(await page.locator('#warnings').innerText(), /no cut generated/);
    assert.deepEqual(await stored(page), design);
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.match(await readFile(await (await pending).path(), 'utf8'), /R 15\.15 mm/);
    await view(page, 'drill');
    assert.equal(await page.locator('[data-recess-advice]').count(), 0);
    const drill = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.equal(await readFile(await (await drill).path(), 'utf8'), svgDocument(design, 'drill'));
    const archive = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await archive).path()));
    assert.match(
      required(entries.get('arcade-controller-clearance.svg')).toString(),
      /R 15\.15 mm/,
    );
    assert.equal(
      required(entries.get('arcade-controller-clearance.png')).subarray(1, 4).toString(),
      'PNG',
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      design,
    );
    await change(page, 'thickness', 0.125);
    await view(page, 'clearance');
    assert.equal(await page.locator('[data-recess-advice]').count(), 0);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('smart player renaming previews destination labels and supports opt-out', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const base = defaultDesign();
    const original: Design = {
      ...base,
      panel: { ...base.panel, width: 36 },
      parts: base.parts.map((p) =>
        p.id === 'b1'
          ? { ...p, label: 'p1: a', legend: { kind: 'text', text: 'A', ink: 'auto' } }
          : p.id === 'b2'
            ? { ...p, label: 'Player 1: B' }
            : p,
      ),
      groups: [{ id: 'p1', label: 'player 1', members: ['b1', 'b2', 'coin'] }],
    };
    await page.locator('#file').setInputFiles({
      name: 'player.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(original)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await tab(page, 'groups');
    await page.locator('#group-list').selectOption('p1');

    await page.locator('#duplicate-group').click();
    await page.locator('#group-duplicate-dialog').waitFor();
    assert.equal(
      await page.locator('#group-duplicate-dialog').evaluate((e) => e.matches(':modal')),
      true,
    );
    await page.locator('#duplicate-group-x').fill('18');
    const rename = page.locator('#duplicate-group-rename'),
      list = page.locator('#duplicate-group-labels');
    assert.equal(await rename.isChecked(), true);
    assert.equal(await page.locator('#duplicate-group-name').inputValue(), 'Player 2');
    assert.deepEqual(await list.locator('li').allTextContents(), [
      'p1: a → p2: a',
      'Player 1: B → Player 2: B',
    ]);
    await page.locator('#duplicate-group-name').fill('Player 3');
    assert.deepEqual(await list.locator('li').allTextContents(), [
      'p1: a → p3: a',
      'Player 1: B → Player 3: B',
    ]);
    await rename.uncheck();
    assert.equal(await list.isVisible(), false);
    assert.match(
      await page.locator('#duplicate-group-label-summary').innerText(),
      /Original component labels will be kept/,
    );
    await rename.check();
    await page.locator('#duplicate-group-name').fill('Player 2');
    await checkAccessibility(page, 'smart rename preview mobile');
    assert.deepEqual(await stored(page), original);
    await page.locator('#duplicate-group-apply').click();
    const saved = await stored(page);
    assert.deepEqual(saved.parts.slice(0, original.parts.length), original.parts);
    const copy = saved.parts.slice(original.parts.length);
    assert.deepEqual(
      copy.map((p) => p.label),
      ['p2: a', 'Player 2: B', component(original, 'coin').label],
    );
    assert.deepEqual(required(copy[0]).legend, component(original, 'b1').legend);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), original);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), saved);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('measured recess dialog previews remaining material and preserves distinct blind geometry', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v2 = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2'))),
    );
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    const source = applyButtonProfile(defaultDesign(), 'b1', 'sanwa-obsf-30');
    await page.locator('#file').setInputFiles({
      name: 'reference.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(source)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.locator('#recess-dialog').waitFor();
    assert.equal(await page.locator('#recess-apply').isEnabled(), false);
    await page.locator('#recess-diameter').fill('1.5');
    await page.locator('#recess-depth').fill('.75');
    assert.equal(await page.locator('#recess-apply').isEnabled(), false);
    await page.locator('#recess-depth').fill('.625');
    assert.equal(await page.locator('#recess-apply').isEnabled(), true);
    assert.match(
      await page.locator('#recess-feedback').innerText(),
      /Remaining material by arithmetic: 0.125 in/,
    );
    assert.deepEqual(await stored(page), source);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'measured recess dialog mobile');
    await page.locator('#recess-dialog').getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await stored(page), source);
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.locator('#recess-diameter').fill('1.5');
    await page.locator('#recess-depth').fill('.625');
    await page.locator('#recess-apply').click();
    const saved = await v2();
    assert.deepEqual(component(saved, 'b1').recess, { diameter: 1.5, depth: 0.625 });
    assert.equal(component(saved, 'b1').hole, component(source, 'b1').hole);
    assert.equal(saved.panel.thickness, 0.75);
    assert.match(
      await page.locator('#hardware-notes').innerText(),
      /Planned local material thickness 3.175 mm/,
    );
    await view(page, 'clearance');
    assert.equal(await page.locator('[data-recess-pocket="b1"]').count(), 1);
    assert.equal(await page.locator('[data-recess-advice="b1"]').count(), 0);
    await view(page, 'drill');
    assert.equal(await page.locator('[data-recess-pocket]').count(), 0);
    const dl = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await dl).path()));
    assert.match(
      required(entries.get('arcade-controller-clearance.svg')).toString(),
      /data-recess-pocket="b1"/,
    );
    assert.doesNotMatch(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data-recess-pocket/,
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      saved,
    );
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), source);
    await page.locator('#redo').click();
    assert.deepEqual(await v2(), saved);
    await page.reload();
    await page.locator('.component').first().waitFor();
    await chooseControl(page, 'b1');
    await page.locator('#recess-clear').click();
    assert.equal(component(await v2(), 'b1').recess, undefined);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('measured mounting dialog saves v3 and separates through and blind downloads', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v3 = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v3'))),
    );
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    await chooseControl(page, 'stick');
    await tab(page, 'selected');
    await page.locator('#mount-edit').click();
    const dialog = page.locator('#mount-dialog');
    await dialog.waitFor();
    await page.locator('#mount-add-through').click();
    const rows = dialog.locator('.mount-row');
    assert.equal(await page.locator('#mount-apply').isEnabled(), false);
    const enter = async (i: number, key: string, value: string) =>
      rows
        .nth(i)
        .locator('[data-field="' + key + '"]')
        .fill(value);
    await enter(0, 'x', '-1.5');
    await enter(0, 'y', '-1.5');
    await enter(0, 'diameter', '.125');
    await page.locator('#mount-add-blind').click();
    await enter(1, 'x', '1.5');
    await enter(1, 'y', '1.5');
    await enter(1, 'diameter', '.2');
    await enter(1, 'depth', '.75');
    assert.equal(await page.locator('#mount-apply').isEnabled(), false);
    await enter(1, 'depth', '.25');
    assert.equal(await page.locator('#mount-apply').isEnabled(), true);
    assert.deepEqual(await stored(page), before);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'measured mounting holes mobile');
    await page.locator('#mount-apply').click();
    const saved = await v3();
    assert.equal(saved.version, 3);
    assert.equal(component(saved, 'stick').mounts?.length, 2);
    assert.deepEqual(await stored(page), before);
    await view(page, 'drill');
    assert.equal(await page.locator('#layout [data-mount="stick:0"]').count(), 1);
    assert.equal(await page.locator('#layout [data-mount="stick:1"]').count(), 0);
    await view(page, 'clearance');
    assert.equal(await page.locator('#layout [data-mount="stick:1"]').count(), 1);
    assert.equal(await page.locator('#layout [data-mount="stick:0"]').count(), 0);
    const dl = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await dl).path()));
    assert.match(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data-mount="stick:0"/,
    );
    assert.doesNotMatch(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data-mount="stick:1"/,
    );
    assert.match(
      required(entries.get('arcade-controller-clearance.svg')).toString(),
      /data-mount="stick:1"/,
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      saved,
    );
    await page.locator('#undo').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v3')), null);
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await v3(), saved);
    await page.reload();
    await page.locator('.component').first().waitFor();
    await chooseControl(page, 'stick');
    await tab(page, 'selected');
    await page.locator('#mount-edit').click();
    await dialog.waitFor();
    assert.equal(await rows.count(), 2);
    await rows.nth(1).getByRole('button', { name: 'Remove hole' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await v3(), saved);
    await tab(page, 'selected');
    await page.locator('#mount-edit').click();
    await dialog.waitFor();
    await rows.nth(1).getByRole('button', { name: 'Remove hole' }).click();
    await page.locator('#mount-apply').click();
    assert.equal(component(await v3(), 'stick').mounts?.length, 1);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('measured slots preview angles in millimeters and export exact separate contours', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v3 = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v3'))),
    );
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    await chooseControl(page, 'stick');
    await studioChoice(page, 'Millimeters');
    await tab(page, 'selected');
    await page.locator('#mount-edit').click();
    const dialog = page.locator('#mount-dialog');
    await dialog.waitFor();
    await page.locator('#mount-add-through-slot').click();
    const rows = dialog.locator('.mount-row');
    const enter = async (i: number, key: string, value: string) =>
      rows
        .nth(i)
        .locator('[data-field="' + key + '"]')
        .fill(value);
    await enter(0, 'x', '-38.1');
    await enter(0, 'y', '-38.1');
    await enter(0, 'diameter', '5.08');
    await enter(0, 'length', '5.08');
    assert.equal(await page.locator('#mount-apply').isEnabled(), false);
    await enter(0, 'length', '20.32');
    await enter(0, 'angle', '45');
    await page.locator('#mount-add-blind-slot').click();
    await enter(1, 'x', '38.1');
    await enter(1, 'y', '38.1');
    await enter(1, 'diameter', '6.35');
    await enter(1, 'length', '25.4');
    await enter(1, 'angle', '90');
    await enter(1, 'depth', '6.35');
    assert.equal(await page.locator('#mount-apply').isEnabled(), true);
    const paths = await page
      .locator('#mount-preview path')
      .evaluateAll((es) => es.map((e) => e.getAttribute('d')));
    assert.equal(paths.length, 2);
    assert.deepEqual(await stored(page), before);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'round-ended slot preview mobile');
    await page.locator('#mount-apply').click();
    const saved = await v3(),
      mounts = component(saved, 'stick').mounts;
    assert.equal(mounts?.length, 2);
    assert.ok(Math.abs((mounts?.[0]?.slot?.length ?? 0) - 0.8) < 1e-9);
    assert.equal(mounts?.[0]?.slot?.angle, 45);
    assert.equal(mounts?.[1]?.slot?.angle, 90);
    await view(page, 'drill');
    assert.equal(await page.locator('[data-mount="stick:0"] path').getAttribute('d'), paths[0]);
    assert.equal(await page.locator('[data-mount="stick:1"]').count(), 0);
    const bbox = await page.locator('[data-mount="stick:0"] path').evaluate((e) => {
      if (!(e instanceof SVGPathElement)) throw Error('Expected path');
      const r = e.getBBox();
      return { width: r.width, height: r.height };
    });
    const expected = 0.6 * Math.SQRT1_2 + 0.2;
    // Browser SVG bounds approximate curved path segments. Exact dimensions
    // and capsule endpoints are independently tested in the measured model.
    assert.ok(
      Math.abs(bbox.width - expected) < 0.0003 && Math.abs(bbox.height - expected) < 0.0003,
      JSON.stringify({ bbox, expected }),
    );
    await view(page, 'clearance');
    assert.equal(await page.locator('[data-mount="stick:1"] path').getAttribute('d'), paths[1]);
    assert.equal(await page.locator('[data-mount="stick:0"]').count(), 0);
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const zip = readStoredZip(await readFile(await (await pending).path()));
    assert.equal(
      required(zip.get('arcade-controller-drill.svg')).toString(),
      svgDocument(saved, 'drill'),
    );
    assert.match(
      required(zip.get('arcade-controller-clearance.svg')).toString(),
      /data-mount="stick:1"/,
    );
    assert.deepEqual(parseDesign(required(zip.get('arcade-controller.json')).toString()), saved);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await v3(), saved);
    await page.reload();
    await page.locator('.component').first().waitFor();
    await chooseControl(page, 'stick');
    await tab(page, 'selected');
    await page.locator('#mount-edit').click();
    await dialog.waitFor();
    assert.equal(await rows.nth(0).locator('[data-field=angle]').inputValue(), '45');
    assert.equal(await rows.nth(1).locator('[data-field=angle]').inputValue(), '90');
    await page.locator('#mount-apply').click();
    assert.deepEqual(await v3(), saved);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('independent panel pocket and group-linked pocket save, duplicate, and export separately', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v4 = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v4'))),
    );
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const base = defaultDesign();
    const initial = {
      ...base,
      panel: { ...base.panel, width: 36 },
      parts: base.parts.filter((p) => ['b1', 'b2', 'stick'].includes(p.id)),
      groups: [{ id: 'p1', label: 'Player 1', members: ['b1', 'b2', 'stick'] }],
    };
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(initial)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const before = await stored(page);
    await view(page, 'clearance');
    await tab(page, 'panel');
    await page.locator('#panel-pockets').click();
    const dialog = page.locator('#panel-pocket-dialog');
    await dialog.waitFor();
    assert.equal(await page.locator('#panel-pocket-owner').inputValue(), '');
    const enter = async (k: string, v: string) => page.locator('#panel-pocket-' + k).fill(v);
    for (const [key, value] of Object.entries({
      x: '30',
      y: '9',
      width: '2',
      height: '2',
      radius: '1',
      depth: '.75',
    }))
      await enter(key, value);
    assert.equal(await page.locator('#panel-pocket-apply').isEnabled(), false);
    await enter('depth', '.25');
    assert.equal(await page.locator('#panel-pocket-apply').isEnabled(), true);
    assert.deepEqual(await stored(page), before);
    await page.locator('#panel-pocket-apply').click();
    const independent = await v4();
    assert.equal(independent.pockets?.[0]?.groupId, undefined);
    await tab(page, 'groups');
    await page.locator('#group-list').selectOption('p1');

    await page.locator('#group-pocket').click();
    await dialog.waitFor();
    assert.equal(await page.locator('#panel-pocket-owner').inputValue(), 'p1');
    const a = component(before, 'b1'),
      b = component(before, 'b2');
    await enter('x', String((a.x + b.x) / 2));
    await enter('y', String((a.y + b.y) / 2));
    await enter('width', String(Math.abs(a.x - b.x) + 1.5));
    await enter('height', String(Math.abs(a.y - b.y) + 1.5));
    await enter('radius', '.25');
    await enter('depth', '.5');
    assert.equal(await page.locator('#panel-pocket-apply').isEnabled(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'manual and group pocket dialog mobile');
    await page.locator('#panel-pocket-apply').click();
    const shared = await v4();
    assert.equal(shared.pockets?.length, 2);
    assert.equal(shared.pockets?.[1]?.groupId, 'p1');
    assert.equal(await page.locator('[data-panel-pocket]').count(), 2);
    await tab(page, 'groups');
    await page.locator('#duplicate-group').click();
    await page.locator('#group-duplicate-dialog').waitFor();
    await page.locator('#duplicate-group-x').fill('15');
    await page.locator('#duplicate-group-y').fill('0');
    await page.locator('#duplicate-group-apply').click();
    const copied = await v4();
    assert.equal(copied.pockets?.length, 3);
    assert.equal(copied.pockets?.[2]?.groupId, copied.groups[1]?.id);
    assert.deepEqual(copied.pockets?.[0], independent.pockets?.[0]);
    await view(page, 'drill');
    assert.equal(await page.locator('[data-panel-pocket]').count(), 0);
    const dl = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await dl).path()));
    assert.match(
      required(entries.get('arcade-controller-clearance.svg')).toString(),
      /data-panel-pocket/,
    );
    assert.doesNotMatch(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data-panel-pocket/,
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      copied,
    );
    await page.locator('#undo').click();
    assert.deepEqual(await v4(), shared);
    await page.locator('#redo').click();
    assert.deepEqual(await v4(), copied);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(await v4(), copied);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('connect selected measured recesses only after preview and explicit acceptance', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await traceLayout(page, [4, 2]);
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const base = defaultDesign(),
      initial: Design = {
        ...base,
        version: 2,
        panel: { ...base.panel, width: 36 },
        parts: [
          { ...component(base, 'b1'), x: 6, y: 4, recess: { diameter: 2, depth: 0.5 } },
          { ...component(base, 'b2'), x: 12, y: 4, recess: { diameter: 2, depth: 0.5 } },
          { ...component(base, 'b3'), x: 25, y: 8, recess: { diameter: 2, depth: 0.25 } },
        ],
        groups: [{ id: 'p1', label: 'Player 1', members: ['b1', 'b2'] }],
      };
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(initial)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await view(page, 'clearance');
    await tab(page, 'panel');
    await page.locator('#connect-pockets').click();
    const dialog = page.locator('#connect-dialog');
    await dialog.waitFor();
    const pick = (id: string) => page.locator('#connect-list input[value="part:' + id + '"]');
    await pick('b1').check();
    await pick('b3').check();
    assert.equal(await page.locator('#connect-apply').isEnabled(), false);
    assert.match(await page.locator('#connect-feedback').innerText(), /matching measured depths/);
    await pick('b3').uncheck();
    await pick('b2').check();
    assert.equal(await page.locator('#connect-apply').isEnabled(), true);
    assert.equal(await page.locator('[data-connection="selected"]').count(), 2);
    assert.equal(await page.locator('[data-connection="proposed"]').count(), 1);
    assert.match(
      await page.locator('#connect-feedback').innerText(),
      /Gross additional pocket area 8\.858 in²; nominal volume 4\.429 in³/,
    );
    const v2 = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v2'))),
      );
    const v4 = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v4'))),
      );
    assert.deepEqual(await v2(), initial);
    await page.locator('#connect-radius').fill('1.1');
    assert.equal(await page.locator('#connect-apply').isEnabled(), false);
    await page.locator('#connect-radius').fill('');
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'connect measured pockets mobile');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await v2(), initial);
    await tab(page, 'panel');
    await page.locator('#connect-pockets').click();
    await dialog.waitFor();
    await pick('b1').check();
    await pick('b2').check();
    await page.locator('#connect-apply').click();
    const saved = await v4();
    assert.equal(saved.pockets?.length, 1);
    assert.equal(saved.pockets?.[0]?.groupId, 'p1');
    assert.equal(component(saved, 'b1').recess, undefined);
    assert.deepEqual(component(saved, 'b3'), component(initial, 'b3'));
    assert.equal(await page.locator('[data-panel-pocket]').count(), 1);
    assert.equal(await page.locator('[data-recess-pocket="b3"]').count(), 1);
    const dl = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const zip = readStoredZip(await readFile(await (await dl).path()));
    assert.deepEqual(parseDesign(required(zip.get('arcade-controller.json')).toString()), saved);
    assert.match(
      required(zip.get('arcade-controller-clearance.svg')).toString(),
      /data-panel-pocket/,
    );
    assert.doesNotMatch(
      required(zip.get('arcade-controller-drill.svg')).toString(),
      /data-panel-pocket/,
    );
    await page.locator('#undo').click();
    assert.deepEqual(await v2(), initial);
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v4')), null);
    await page.locator('#redo').click();
    assert.deepEqual(await v4(), saved);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(await v4(), saved);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureLayoutFailure(page, 'connect-recesses');
    throw e;
  } finally {
    await context.close();
  }
});

void test('offset recess preview validates containment and saves shifted coordinates', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const base = defaultDesign(),
      initial: Design = { ...base, parts: [{ ...component(base, 'b1'), x: 6, y: 4 }], groups: [] };
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(initial)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.locator('#recess-dialog').waitFor();
    await page.locator('#recess-diameter').fill('2.5');
    await page.locator('#recess-depth').fill('.5');
    await page.locator('#recess-x').fill('1');
    assert.equal(await page.locator('#recess-apply').isEnabled(), false);
    assert.match(await page.locator('#recess-feedback').innerText(), /fully contain/);
    await page.locator('#recess-x').fill('.375');
    await page.locator('#recess-y').fill('-.125');
    assert.equal(await page.locator('#recess-apply').isEnabled(), true);
    assert.deepEqual(await stored(page), initial);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'offset recess mobile');
    await page.locator('#recess-apply').click();
    const v5 = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v5'))),
      );
    const saved = await v5();
    assert.deepEqual(component(saved, 'b1').recess, {
      diameter: 2.5,
      depth: 0.5,
      offset: { x: 0.375, y: -0.125 },
    });
    assert.equal(component(saved, 'b1').hole, component(initial, 'b1').hole);
    await view(page, 'clearance');
    const circle = page.locator('[data-recess-pocket="b1"] circle');
    assert.equal(await circle.getAttribute('cx'), '6.375');
    assert.equal(await circle.getAttribute('cy'), '3.875');
    const dl = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const zip = readStoredZip(await readFile(await (await dl).path()));
    assert.match(
      required(zip.get('arcade-controller-clearance.svg')).toString(),
      /data-recess-pocket="b1".*?<circle cx="6\.375" cy="3\.875"/,
    );
    assert.doesNotMatch(
      required(zip.get('arcade-controller-drill.svg')).toString(),
      /data-recess-pocket/,
    );
    assert.deepEqual(parseDesign(required(zip.get('arcade-controller.json')).toString()), saved);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), initial);
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v5')), null);
    await page.locator('#redo').click();
    assert.deepEqual(await v5(), saved);
    await page.reload();
    await page.locator('.component').first().waitFor();
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.locator('#recess-dialog').waitFor();
    assert.equal(await page.locator('#recess-x').inputValue(), '0.375');
    assert.equal(await page.locator('#recess-y').inputValue(), '-0.125');
    await page.locator('#recess-apply').click();
    assert.deepEqual(await v5(), saved);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('measured plate dialog retains orientation, unknown thickness and non-cut archive geometry', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const v6 = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v6'))),
    );
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    await chooseControl(page, 'stick');
    await tab(page, 'selected');
    await page.locator('#plate-edit').click();
    await page.locator('#plate-dialog').waitFor();
    assert.equal(await page.locator('#plate-apply').isEnabled(), false);
    await page.locator('#plate-width').fill('3');
    await page.locator('#plate-depth').fill('2');
    await page.locator('#plate-offsetX').fill('.25');
    await page.locator('#plate-angle').fill('180');
    assert.equal(await page.locator('#plate-apply').isEnabled(), false);
    await page.locator('#plate-angle').fill('45');
    assert.equal(await page.locator('#plate-apply').isEnabled(), true);
    const points = await page.locator('[data-preview-plate="stick"]').getAttribute('points');
    assert.match(await page.locator('#plate-feedback').innerText(), /not a cut/);
    assert.deepEqual(await stored(page), before);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'measured mounting plate mobile');
    await page.locator('#plate-dialog').getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await stored(page), before);
    await tab(page, 'selected');
    await page.locator('#plate-edit').click();
    await page.locator('#plate-dialog').waitFor();
    await page.locator('#plate-width').fill('3');
    await page.locator('#plate-depth').fill('2');
    await page.locator('#plate-offsetX').fill('.25');
    await page.locator('#plate-angle').fill('45');
    await page.locator('#plate-apply').click();
    const saved = await v6();
    assert.deepEqual(component(saved, 'stick').plate, {
      width: 3,
      depth: 2,
      offsetX: 0.25,
      offsetY: 0,
      angle: 45,
      thickness: null,
    });
    await view(page, 'clearance');
    assert.equal(await page.locator('[data-plate="stick"] polygon').getAttribute('points'), points);
    await view(page, 'drill');
    assert.equal(await page.locator('[data-plate]').count(), 0);
    const dl = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const zip = readStoredZip(await readFile(await (await dl).path()));
    assert.match(
      required(zip.get('arcade-controller-clearance.svg')).toString(),
      /data-plate="stick"/,
    );
    assert.doesNotMatch(required(zip.get('arcade-controller-drill.svg')).toString(), /data-plate/);
    assert.deepEqual(parseDesign(required(zip.get('arcade-controller.json')).toString()), saved);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v6')), null);
    await page.locator('#redo').click();
    assert.deepEqual(await v6(), saved);
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(await v6(), saved);
    await chooseControl(page, 'stick');
    await page.locator('#plate-clear').click();
    assert.equal(component(await v6(), 'stick').plate, undefined);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('keyboard focus handoff reaches selected canvas and inspector without geometry changes', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const key = (k: string) => page.keyboard.press(k);
  const reach = async (selector: string, direction = 'Tab') => {
    for (let i = 0; i < 180; i++) {
      if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector))
        return i;
      await key(direction);
    }
    throw Error('Could not reach ' + selector + ' with ' + direction);
  };
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await reach('#tab-selected');
    await key('Home');
    await key('ArrowRight');
    await reach('#pane-controls input[type=search]');
    await page.keyboard.type('Button 1');
    await key('Enter');
    assert.equal(await page.locator('#part-list').inputValue(), 'b1');
    assert.equal(await reach('#part-name'), 0);
    await reach('#inspector-focus-canvas');
    await key('Enter');
    assert.equal(await reach('[data-id="b1"]'), 0);
    const selected = page.locator('[data-id="b1"] .selection');
    assert.notEqual(await selected.evaluate((e) => getComputedStyle(e).strokeDasharray), 'none');
    assert.notEqual(
      await page
        .locator('[data-id="b1"] .focus-corners')
        .evaluate((e) => getComputedStyle(e).stroke),
      'none',
    );
    assert.equal(
      await page.locator('[data-id="b1"]').getAttribute('aria-keyshortcuts'),
      'F2 D Delete Backspace Shift+Space',
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    assert.equal(await page.locator('#undo').isEnabled(), false);
    await key('ArrowRight');
    const before = await stored(page);
    assert.equal(component(before, 'b1').x, 9.525);
    await key('F2');
    assert.equal(await reach('#part-name'), 0);
    assert.deepEqual(await stored(page), before);
    await key('F2');
    assert.equal(await reach('#part-name'), 0);
    await reach('#menu-Edit', 'Shift+Tab');
    await key('Enter');
    await page.locator('#flyout').getByText('Edit selected').press('Enter');
    assert.equal(await reach('#part-name'), 0);
    await reach('#inspector-focus-canvas');
    await key('Space');
    assert.equal(await reach('[data-id="b1"]'), 0);
    await key('ArrowDown');
    const moved = await stored(page);
    assert.equal(component(moved, 'b1').y, component(before, 'b1').y + 0.125);
    await reach('#undo', 'Shift+Tab');
    await key('Enter');
    assert.deepEqual(await stored(page), before);
    await reach('#redo');
    await key('Enter');
    assert.deepEqual(await stored(page), moved);
    await page.setViewportSize({ width: 390, height: 844 });
    await menu(page, 'Edit', 'Edit selected');
    assert.equal(await reach('#part-name'), 0);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await checkAccessibility(page, 'focus handoff mobile');
    assert.deepEqual(await stored(page), moved);
    await page.locator('#file').setInputFiles({
      name: 'empty.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...defaultDesign(), parts: [], groups: [] })),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    assert.equal(await page.locator('#edit-selected').isEnabled(), false);
    assert.equal(await page.locator('#list-focus-canvas').isEnabled(), false);
    assert.equal(await page.locator('#part-inspector').isVisible(), false);
    assert.deepEqual(errors, []);
  } catch (e) {
    await captureFailure([page]);
    throw e;
  } finally {
    await context.close();
  }
});

void test('archive encoding failure offers no partial download and allows a safe retry', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let downloads = 0;
  page.on('download', () => downloads++);
  try {
    await page.addInitScript(() => {
      const original: unknown = Object.getOwnPropertyDescriptor(
        HTMLCanvasElement.prototype,
        'toBlob',
      )?.value;
      if (typeof original !== 'function') throw Error('PNG encoder unavailable in test.');
      let encodes = 0;
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        if (type === 'image/png' && ++encodes === 2) {
          callback(null);
          return;
        }
        Reflect.apply(original, this, [callback, type, quality]);
      };
    });
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const source = setDesignTitle(defaultDesign(), 'Retry workshop');
    await page.locator('#file').setInputFiles({
      name: 'design.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(source)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await menu(page, 'Export', 'Project archive');
    await page.waitForFunction(
      () =>
        document.getElementById('export-state')?.textContent ===
        'Export failed: PNG encoding failed.',
    );
    assert.equal(downloads, 0);
    assert.equal(await page.locator('#export-archive').isEnabled(), true);
    assert.equal(
      await page.locator('#export-state').evaluate((e) => e.classList.contains('problem')),
      true,
    );
    assert.deepEqual(await stored(page), source);
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const download = await pending;
    assert.equal(download.suggestedFilename(), 'arcade-retry-workshop-archive.zip');
    const entries = readStoredZip(await readFile(await download.path()));
    assert.equal(entries.size, 7);
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-retry-workshop.json')).toString()),
      source,
    );
    const manifest = record(
      JSON.parse(required(entries.get('manifest.json')).toString()) as unknown,
    );
    assert.equal(manifest['archiveVersion'], 1);
    assert.equal(array(manifest['files']).length, 6);
    assert.match(
      JSON.stringify(manifest['files']),
      /Provisional through openings and mounting features/,
    );
    assert.match(
      await page.locator('#export-state').innerText(),
      /^Download ready\. Unreferenced controls: 9/,
    );
    assert.match(String(manifest['fabricationReview']), /Physical fit is not qualified/);
    assert.equal(downloads, 1);
    assert.deepEqual(await stored(page), source);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('panel artwork previews, edits, persists, shares and exports measured bands without changing cuts', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    errors: string[] = [],
    requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => requests.push(r.url()));
  const current = async (p = page) =>
    parseDesign(required(await p.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))));
  const dialog = page.locator('#panel-pattern-dialog');
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    assert.ok(
      !requests.some(
        (r) =>
          r.endsWith('/editor/panel-pattern-dialog.mjs') ||
          r.endsWith('/editor/footprint-dialog.mjs') ||
          r.endsWith('/editor/panel-pattern-presets.mjs'),
      ),
    );
    await tab(page, 'artwork');
    await page.locator('#panel-artwork').click();
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Choose Diagonal Bands', exact: true }).click();
    const image = dialog.locator('img');
    await image.evaluate(async (e) => {
      if (e instanceof HTMLImageElement) await e.decode();
    });
    const colors = await image.evaluate((e) => {
      if (!(e instanceof HTMLImageElement)) throw Error('Missing preview');
      const c = document.createElement('canvas');
      c.width = 180;
      c.height = 120;
      const ctx = c.getContext('2d');
      if (!ctx) throw Error('Missing canvas');
      ctx.drawImage(e, 0, 0, 180, 120);
      const data = ctx.getImageData(10, 3, 160, 1).data,
        samples = new Set<string>();
      for (let i = 0; i < data.length; i += 4)
        samples.add(Array.from(data.slice(i, i + 3)).join(','));
      return samples.size;
    });
    assert.ok(colors > 2, 'Preview must visibly contain distinct decorative bands.');
    assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    await dialog.locator('#artwork-angle').fill('180');
    assert.equal(await dialog.locator('#artwork-apply').isEnabled(), false);
    await dialog.locator('#artwork-angle').fill('48');
    await dialog.getByRole('button', { name: 'Add band', exact: true }).click();
    assert.equal(await dialog.locator('fieldset').count(), 4);
    await dialog.getByRole('button', { name: 'Remove band 4', exact: true }).click();
    assert.equal(await dialog.locator('fieldset').count(), 3);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    await studioChoice(page, 'Millimeters');
    await tab(page, 'artwork');
    await page.locator('#panel-artwork').click();
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Choose Diagonal Bands', exact: true }).click();
    assert.equal(await dialog.locator('#artwork-width-0').inputValue(), '45.72');
    assert.equal(await dialog.locator('#artwork-angle').inputValue(), '41');
    assert.equal(await dialog.locator('#artwork-background').inputValue(), '#2cba4f');
    await dialog.locator('#artwork-use-background').uncheck();
    assert.equal(await dialog.locator('#artwork-background').isEnabled(), false);
    await dialog.locator('#artwork-use-background').check();
    assert.equal(await dialog.locator('#artwork-background').isEnabled(), true);
    await dialog.locator('#artwork-background').fill('#335577');
    await dialog.locator('#artwork-width-0').fill('50.8');
    await dialog.locator('#artwork-angle').fill('45');
    await dialog.locator('#artwork-offset').fill('-25.4');
    await dialog.locator('#artwork-gap-0').fill('25.4');
    await dialog.locator('#artwork-opacity-0').fill('50');
    await dialog.locator('#artwork-color-0').fill('#112233');
    const pendingPrint = page.waitForEvent('download');
    await dialog.getByRole('link', { name: 'Download actual-size artwork SVG' }).click();
    const print = await pendingPrint;
    assert.match(await readFile(await print.path(), 'utf8'), /width="18in" height="12in"/);
    assert.doesNotMatch(await readFile(await print.path(), 'utf8'), /data-part=/);
    assert.match(await readFile(await print.path(), 'utf8'), /fill="#335577"/);
    await dialog.locator('#artwork-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const d = await current(),
      pattern = required(d.panelPattern);
    assert.equal(d.version, 7);
    assert.equal(pattern.angle, 45);
    assert.equal(pattern.offset, -1);
    assert.equal(pattern.background, '#335577');
    assert.deepEqual(pattern.bands[0], { color: '#112233', width: 2, gap: 1, opacity: 0.5 });
    assert.deepEqual(d.panel, defaultDesign().panel);
    assert.deepEqual(d.parts, defaultDesign().parts);
    assert.deepEqual(d.groups, defaultDesign().groups);
    assert.equal(
      await page.locator('#layout [data-panel-artwork]').getAttribute('patternTransform'),
      'rotate(45) translate(-1 0)',
    );
    await view(page, 'drill');
    assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 0);
    await view(page, 'clearance');
    assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 0);
    await view(page, 'layout');
    const pendingSvg = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.equal(await readFile(await (await pendingSvg).path(), 'utf8'), svgDocument(d));
    const pendingZip = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await pendingZip).path()));
    assert.equal(
      required(entries.get('arcade-controller-artwork.svg')).toString(),
      await readFile(await print.path(), 'utf8'),
    );
    assert.doesNotMatch(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data-panel-artwork/,
    );
    assert.deepEqual(parseDesign(required(entries.get('arcade-controller.json')).toString()), d);
    const layoutPng = required(entries.get('arcade-controller-layout.png'));
    assert.equal(layoutPng.subarray(1, 4).toString(), 'PNG');
    const archivePdf = await PDFDocument.load(
      required(entries.get('arcade-controller-build-plan.pdf')),
    );
    assert.equal(archivePdf.getPageCount(), 3);
    const standalonePdf = page.waitForEvent('download');
    await menu(page, 'Export', 'PDF build plan');
    const plan = await PDFDocument.load(await readFile(await (await standalonePdf).path()));
    assert.equal(plan.getPageCount(), archivePdf.getPageCount());

    await page.locator('#undo').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 0);
    await page.locator('#redo').click();
    assert.deepEqual(await current(), d);
    await page.reload();
    await page.locator('#layout [data-panel-artwork]').waitFor({ state: 'attached' });
    assert.deepEqual(await current(), d);
    await menu(page, 'File', 'Share design');
    await page.locator('#share-link').waitFor();
    const shared = await page.locator('#share-link').inputValue();
    assert.ok(shared.length <= 8192);
    await page.locator('#share-close').click();
    const receiver = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const other = await receiver.newPage();
      await other.goto(shared);
      await other.locator('#share-accept').click();
      await other.waitForFunction(() => location.hash === '');
      assert.deepEqual(await current(other), d);
    } finally {
      await receiver.close();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await tab(page, 'artwork');
    await page.locator('#panel-artwork').click();
    await dialog.waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await checkAccessibility(page, 'panel artwork mobile');
    await dialog.getByRole('button', { name: 'Remove band pattern', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal((await current()).panelPattern, undefined);
    assert.equal((await current()).version, 7);
    await page.locator('#undo').click();
    assert.deepEqual(await current(), d);
    assert.deepEqual(errors, []);
    assert.ok(requests.every((r) => r.startsWith(url) || r.startsWith('blob:')));
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('artwork pop swatches copy palette colors and keep physical artwork independent of themes', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openLegacyLayout(page);
  await page.locator('.component').first().waitFor();
  const dialog = page.locator('#panel-pattern-dialog');
  const current = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))),
    );
  const pop = () =>
    page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      return [1, 2, 3, 4].map((n) =>
        css
          .getPropertyValue('--pop-' + n)
          .trim()
          .toLowerCase(),
      );
    });
  const swatches = (id: string) => dialog.locator('[data-artwork-swatches="' + id + '"] button');
  const openArtwork = async () => {
    await tab(page, 'artwork');
    await page.locator('#panel-artwork').click();
    await dialog.waitFor();
  };
  const svgDownload = async () => {
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    return readFile(await (await pending).path(), 'utf8');
  };
  try {
    await choosePalette(page, 'xboxseries');
    await page.locator('#theme-mode button[data-mode=dark]').click();
    const colors = await pop();
    await openArtwork();
    await dialog.getByRole('button', { name: 'Choose Diagonal Bands', exact: true }).click();
    for (const id of [
      'artwork-background',
      'artwork-color-0',
      'artwork-color-1',
      'artwork-color-2',
    ]) {
      const choices = swatches(id);
      assert.equal(await choices.count(), 4);
      for (const [i, color] of colors.entries())
        assert.equal(
          await choices.nth(i).getAttribute('aria-label'),
          'Pop ' + (i + 1) + ' (' + color + ')',
        );
    }
    const first = swatches('artwork-background');
    await dialog.locator('#artwork-use-background').uncheck();
    assert.equal(await first.locator(':scope:disabled').count(), 4);
    await dialog.locator('#artwork-use-background').check();
    const a = required(colors[0]),
      b = required(colors[1]);
    await first.nth(0).focus();
    await first.nth(0).press('Space');
    assert.equal(await dialog.locator('#artwork-background').inputValue(), a);
    assert.equal(await first.nth(0).getAttribute('aria-pressed'), 'true');
    await swatches('artwork-color-0').nth(1).click();
    assert.equal(await dialog.locator('#artwork-color-0').inputValue(), b);
    assert.equal(await swatches('artwork-color-0').nth(1).getAttribute('aria-pressed'), 'true');
    await dialog.locator('#artwork-color-1').fill('#123abc');
    assert.ok(
      (
        await swatches('artwork-color-1').evaluateAll((buttons) =>
          buttons.map((button) => button.getAttribute('aria-pressed')),
        )
      ).every((pressed) => pressed === 'false'),
    );
    await dialog.locator('#artwork-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const design = await current();
    assert.equal(design.panelPattern?.background, a);
    assert.equal(design.panelPattern?.bands[0]?.color, b);
    assert.equal(design.panelPattern?.bands[1]?.color, '#123abc');
    assert.deepEqual(design.panel, defaultDesign().panel);
    assert.deepEqual(design.parts, defaultDesign().parts);
    assert.equal(
      svgDocument(design, 'drill'),
      svgDocument({ ...defaultDesign(), version: 7 }, 'drill'),
    );
    const exported = await svgDownload();
    assert.equal(exported, svgDocument(design));
    await choosePalette(page, 'switch2');
    await page.locator('#theme-mode button[data-mode=light]').click();
    const changed = await pop();
    assert.notDeepEqual(colors, changed);
    assert.deepEqual(await current(), design);
    assert.equal(await svgDownload(), exported);
    await page.reload();
    await page.locator('#layout [data-panel-artwork]').waitFor({ state: 'attached' });
    assert.deepEqual(await current(), design);
    await page.setViewportSize({ width: 390, height: 844 });
    await openArtwork();
    assert.equal(await dialog.locator('#artwork-background').inputValue(), a);
    assert.equal(await dialog.locator('#artwork-color-0').inputValue(), b);
    assert.equal(await dialog.locator('#artwork-color-1').inputValue(), '#123abc');
    assert.equal(
      await swatches('artwork-color-0').first().getAttribute('aria-label'),
      'Pop 1 (' + required(changed[0]) + ')',
    );
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'artwork theme pop colors mobile');
    await swatches('artwork-color-0').first().click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await current(), design);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('artwork dialog opens on saved state and requires an explicit pattern choice', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const dialog = page.locator('#panel-pattern-dialog');
  const openArtwork = async () => {
    await tab(page, 'artwork');
    await page.locator('#panel-artwork').click();
    await dialog.waitFor();
  };
  const preview = () =>
    dialog.locator('img').evaluate(async (element) => {
      if (!(element instanceof HTMLImageElement)) throw Error('Expected artwork preview');
      return (await fetch(element.src)).text();
    });
  const current = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))),
    );
  try {
    await openLegacyLayout(page);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const plain = await stored(page);
    await openArtwork();
    assert.equal(
      await dialog.locator('#artwork-apply').isEnabled(),
      false,
      'Unchanged plain artwork cannot apply a preset',
    );
    assert.doesNotMatch(await preview(), /data-panel-artwork=/);
    assert.match(await dialog.locator('[role=status]').innerText(), /No (panel )?artwork/i);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), plain);
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);

    await openArtwork();
    await dialog.getByRole('button', { name: 'Choose Diagonal Bands', exact: true }).click();
    assert.equal(await dialog.locator('#artwork-apply').isEnabled(), true);
    assert.match(await preview(), /data-panel-artwork=/);
    await dialog.locator('#artwork-background').fill('#445566');
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    await dialog.locator('#artwork-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const decorated = await current();
    assert.equal(decorated.panelPattern?.background, '#445566');
    assert.deepEqual(decorated.panel, plain.panel);
    assert.deepEqual(decorated.parts, plain.parts);
    await openArtwork();
    assert.equal(await dialog.locator('#artwork-background').inputValue(), '#445566');
    assert.equal(await preview(), svgDocument(decorated));
    await dialog.locator('#artwork-apply').click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await current(), decorated);

    await openArtwork();
    await dialog.getByRole('button', { name: 'Remove band pattern', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal((await current()).panelPattern, undefined);
    await openArtwork();
    assert.equal(await dialog.locator('#artwork-apply').isEnabled(), false);
    assert.doesNotMatch(await preview(), /data-panel-artwork=/);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.locator('#undo').click();
    assert.deepEqual(await current(), decorated);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('panel text and shapes are editable vector decals with isolated preview, history and portable artwork', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => requests.push(request.url()));
  const dialog = page.locator('#panel-decal-dialog');
  const current = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v8'))),
    );
  const openDecals = async () => {
    await tab(page, 'artwork');
    await page.locator('#panel-decals').click();
    await dialog.waitFor();
  };
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('#panel-decals').count(), 1);
    assert.ok(!requests.some((r) => r.endsWith('/editor/panel-decal-dialog.mjs')));
    await openDecals();
    assert.ok(requests.some((r) => r.endsWith('/editor/panel-decal-dialog.mjs')));
    assert.equal(await dialog.locator('#decal-apply').isEnabled(), false);
    await dialog.getByRole('button', { name: 'Add text', exact: true }).click();
    await dialog.locator('#decal-text').fill('😀');
    assert.equal(await dialog.locator('#decal-apply').isEnabled(), false);
    assert.match(await dialog.locator('[role=status]').innerText(), /supported retro lettering/);
    await dialog.locator('#decal-text').fill('Player One');
    await dialog.locator('#decal-x').fill('9');
    await dialog.locator('#decal-y').fill('10.5');
    await dialog.locator('#decal-size').fill('0.7');
    await dialog.locator('#decal-color').fill('#f2f0e9');
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v8')), null);
    await dialog.getByRole('button', { name: 'Add shape', exact: true }).click();
    await dialog.locator('#decal-shape').selectOption('heart');
    await dialog.locator('#decal-angle').fill('30');
    await dialog.locator('#decal-opacity').fill('50');
    await dialog.getByRole('button', { name: 'Send backward', exact: true }).click();
    await dialog.locator('#decal-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const design = await current();
    assert.equal(design.version, 8);
    const decals = required(design.decals);
    assert.equal(decals.length, 2);
    assert.equal(decals[0]?.kind, 'shape');
    assert.equal(decals[1]?.kind, 'text');
    assert.deepEqual(design.parts, starterFightStick().parts);
    assert.deepEqual(design.panel, starterFightStick().panel);
    assert.equal(await page.locator('#layout [data-panel-decals] [data-decal]').count(), 2);
    assert.equal(
      await page.locator('#layout [data-decal]').last().locator('title').textContent(),
      'Player One',
    );
    assert.equal(
      await page.locator('#layout [data-decal]').first().locator('path').getAttribute('opacity'),
      '0.5',
    );
    const paths = await page
      .locator('#layout [data-decal] path')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d')));
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const exported = await readFile(await (await pending).path(), 'utf8');
    assert.equal(exported, svgDocument(design));
    for (const path of paths) assert.ok(exported.includes('d="' + required(path) + '"'));
    await view(page, 'drill');
    assert.equal(await page.locator('#layout [data-panel-decals]').count(), 0);
    await view(page, 'clearance');
    assert.equal(await page.locator('#layout [data-panel-decals]').count(), 0);
    await view(page, 'layout');
    await page.locator('#undo').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v8')), null);
    await page.locator('#redo').click();
    assert.deepEqual(await current(), design);
    await page.reload();
    await page.locator('#layout [data-panel-decals]').waitFor({ state: 'attached' });
    assert.deepEqual(await current(), design);
    const zip = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await zip).path()));
    assert.match(
      required(entries.get('arcade-controller-artwork.svg')).toString(),
      /data-panel-decals/,
    );
    assert.equal(required(entries.get('arcade-controller-layout.svg')).toString(), exported);
    assert.doesNotMatch(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data-panel-decals/,
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      design,
    );
    const pdf = await PDFDocument.load(required(entries.get('arcade-controller-build-plan.pdf')));
    assert.ok(pdf.getPageCount() >= 3);
    await menu(page, 'File', 'Share design');
    await page.locator('#share-link').waitFor();
    const shared = await page.locator('#share-link').inputValue();
    await page.locator('#share-close').click();
    const receiver = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const other = await receiver.newPage();
      await other.goto(shared);
      await other.locator('#share-accept').click();
      await other.waitForFunction(() => location.hash === '');
      assert.deepEqual(
        parseDesign(
          required(await other.evaluate(() => localStorage.getItem('arcade-planner/design-v8'))),
        ),
        design,
      );
    } finally {
      await receiver.close();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await openDecals();
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'panel decals mobile');
    await dialog.getByRole('button', { name: 'Remove selected decal', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await current(), design);
    assert.deepEqual(errors, []);
    assert.ok(requests.every((r) => r.startsWith(url) || r.startsWith('blob:')));
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('emoji picker chooses actual Unicode sequences, preserves native input and exports artwork', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const requests: string[] = [],
    errors: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = page.locator('#panel-decal-dialog');
  const current = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v9'))),
    );
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    assert.ok(!requests.some((r) => r.includes('emoji-17.0.json')));
    await tab(page, 'artwork');
    await page.locator('#panel-decals').click();
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Add emoji', exact: true }).click();
    assert.match(await dialog.locator('#emoji-info').innerText(), /device/i);
    assert.equal(await dialog.locator('#decal-color').count(), 0);
    await dialog.getByText('Browse emoji list', { exact: true }).click();
    await dialog.locator('#emoji-search').fill('video game');
    await dialog.getByRole('button', { name: '🎮 video game', exact: true }).click();
    assert.equal(await dialog.locator('#decal-emoji').inputValue(), '🎮');
    assert.ok(requests.some((r) => r.endsWith('/vendor/emoji-17.0.json')));
    await dialog.locator('#decal-emoji').fill('👩🏽‍💻');
    await dialog.locator('#decal-x').fill('7');
    await dialog.locator('#decal-y').fill('10');
    await dialog.locator('#decal-size').fill('1.2');
    await dialog.locator('#decal-angle').fill('45');
    await dialog.locator('#decal-opacity').fill('70');
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v9')), null);
    await dialog.locator('#decal-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const design = await current(),
      decal = required(design.decals?.[0]);
    assert.deepEqual(decal, {
      id: decal.id,
      kind: 'emoji',
      emoji: '👩🏽‍💻',
      x: 7,
      y: 10,
      size: 1.2,
      angle: 45,
      opacity: 0.7,
    });
    assert.equal(await page.locator('#layout [data-decal] text').textContent(), '👩🏽‍💻');
    const svg = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const exported = await readFile(await (await svg).path(), 'utf8');
    assert.match(exported, />👩🏽‍💻<\/text>/);
    await view(page, 'drill');
    assert.equal(await page.locator('#layout [data-decal]').count(), 0);
    await view(page, 'layout');
    await page.locator('#undo').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v9')), null);
    await page.locator('#redo').click();
    assert.deepEqual(await current(), design);
    await page.reload();
    await page.locator('#layout [data-decal] text').waitFor();
    assert.deepEqual(await current(), design);
    const zip = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await zip).path()));
    assert.match(required(entries.get('arcade-controller-artwork.svg')).toString(), />👩🏽‍💻<\/text>/);
    assert.equal(
      required(entries.get('arcade-controller-layout.png')).subarray(1, 4).toString(),
      'PNG',
    );
    const plan = await PDFDocument.load(required(entries.get('arcade-controller-build-plan.pdf')));
    assert.ok(plan.getPageCount() >= 3);
    await page.setViewportSize({ width: 390, height: 844 });
    await tab(page, 'artwork');
    await page.locator('#panel-decals').click();
    await dialog.waitFor();
    assert.equal(await dialog.locator('#decal-emoji').inputValue(), '👩🏽‍💻');
    await dialog.getByText('Browse emoji list', { exact: true }).click();
    await dialog.locator('#emoji-search').fill('red heart');
    await dialog.getByRole('button', { name: '❤️ red heart', exact: true }).waitFor();
    await checkAccessibility(page, 'emoji picker mobile');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await current(), design);
    assert.deepEqual(errors, []);
    assert.ok(requests.every((r) => r.startsWith(url) || r.startsWith('blob:')));
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('local artwork stays local, survives reload and supports complete portable backup', async () => {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const current = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
    );
  const dialog = page.locator('#panel-image-dialog');
  // Original generated green raster fixture; no personal artwork.
  const bytes = Buffer.from(
    await (
      await import('sharp')
    )
      .default({
        create: {
          width: 80,
          height: 40,
          channels: 4,
          background: { r: 0, g: 180, b: 70, alpha: 1 },
        },
      })
      .png()
      .toBuffer(),
  );
  const choose = async () => {
    await tab(page, 'artwork');
    await page.locator('#panel-image').click();
    await dialog.waitFor();
  };
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('#panel-image').count(), 1);
    assert.ok(!requests.some((r) => r.endsWith('/editor/image-assets.mjs')));
    await choose();
    await dialog.locator('#image-file').setInputFiles({
      name: 'unsafe.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    });
    await dialog
      .locator('[role=status]')
      .getByText(/Unsupported|PNG, JPEG or WebP/i)
      .waitFor();
    assert.equal(await dialog.locator('#image-apply').isEnabled(), false);
    await dialog
      .locator('#image-file')
      .setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: bytes });
    await dialog.locator('#image-apply:enabled').waitFor();
    await dialog.locator('#image-width').fill('12');
    await dialog.locator('#image-x').fill('9');
    await dialog.locator('#image-y').fill('6');
    await dialog.locator('#image-opacity').fill('80');
    await dialog.locator('#image-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const design = await current(),
      ref = required(design.panelImage);
    assert.equal(ref.width, 12);
    assert.equal(ref.opacity, 0.8);
    assert.equal(ref.pixelWidth, 80);
    assert.equal(ref.pixelHeight, 40);
    assert.deepEqual(design.parts, starterFightStick().parts);
    assert.ok(!JSON.stringify(design).includes('base64'));
    const storedBytes = await page.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('arcade-planner-image-assets', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(Error(request.error?.message ?? 'IndexedDB request failed'));
      });
      try {
        const value: unknown = await new Promise((resolve, reject) => {
          const request = db.transaction('png-v1', 'readonly').objectStore('png-v1').get(id);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () =>
            reject(Error(request.error?.message ?? 'IndexedDB request failed'));
        });
        if (!(value instanceof ArrayBuffer))
          throw Error('Normalized PNG must persist as portable binary bytes, not a Blob');
        return value.byteLength;
      } finally {
        db.close();
      }
    }, ref.id);
    assert.ok(storedBytes > 0);
    await page.locator('#layout [data-panel-image] image').waitFor();
    await page.locator('#undo').click();
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v10')),
      null,
    );
    await page.locator('#redo').click();
    await page.locator('#layout [data-panel-image] image').waitFor();
    assert.deepEqual(await current(), design);
    await page.reload();
    await page.locator('#layout [data-panel-image] image').waitFor();
    assert.deepEqual(await current(), design);
    const exportPromise = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svg = await readFile(await (await exportPromise).path(), 'utf8');
    assert.match(svg, /data:image\/png;base64,/);
    await view(page, 'drill');
    assert.equal(await page.locator('#layout [data-panel-image]').count(), 0);
    await view(page, 'layout');
    const zip = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const archive = await readFile(await (await zip).path());
    const entries = readStoredZip(archive);
    assert.ok(entries.has('image-' + ref.id + '.png'));
    const { createHash } = await import('node:crypto');
    const normalized = required(entries.get('image-' + ref.id + '.png'));
    assert.equal(createHash('sha256').update(normalized).digest('hex'), ref.id);
    const { default: sharp } = await import('sharp');
    const raster = await sharp(required(entries.get('arcade-controller-layout.png')))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const px = Math.floor((7 / 18) * raster.info.width),
      py = Math.floor((4 / 12) * raster.info.height);
    const at = (py * raster.info.width + px) * 4;
    const [r, g, b] = raster.data.subarray(at, at + 3);
    assert.ok(
      required(g) > required(r) + 40 && required(g) > required(b) + 40,
      'Export includes locally chosen green artwork',
    );
    const plan = await PDFDocument.load(required(entries.get('arcade-controller-build-plan.pdf')));
    assert.ok(plan.getPageCount() >= 3);
    await menu(page, 'File', 'Share design');
    await page.locator('#share-link').waitFor();
    assert.match(await page.locator('#share-info').innerText(), /Reference-only/);
    await page.locator('#share-close').click();

    assert.match(
      required(entries.get('arcade-controller-artwork.svg')).toString(),
      /data:image\/png;base64,/,
    );
    assert.doesNotMatch(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /data:image/,
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      design,
    );
    const receiver = await browser.newContext({
      viewport: { width: 390, height: 844 },
      acceptDownloads: true,
    });
    try {
      const other = await receiver.newPage();
      await other.goto(url);
      await other.locator('.component').first().waitFor();
      await other.locator('#file').setInputFiles({
        name: 'reference.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(design)),
      });
      await other
        .locator('#image-state')
        .getByText(/missing/i)
        .waitFor();
      await menu(other, 'Export', 'SVG');
      await other
        .locator('#export-state')
        .getByText(/missing/i)
        .waitFor();
      const corrupt = Buffer.from(archive);
      corrupt[40] = required(corrupt[40]) ^ 1;
      await other
        .locator('#file')
        .setInputFiles({ name: 'corrupt.zip', mimeType: 'application/zip', buffer: corrupt });
      await other
        .locator('#status')
        .filter({ hasText: /Could not open design/ })
        .waitFor();
      assert.deepEqual(
        parseDesign(
          required(await other.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
        ),
        design,
      );
      await other
        .locator('#file')
        .setInputFiles({ name: 'portable.zip', mimeType: 'application/zip', buffer: archive });
      await other.locator('#layout [data-panel-image] image').waitFor();
      assert.deepEqual(
        parseDesign(
          required(await other.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
        ),
        design,
      );
    } finally {
      await receiver.close();
    }
    const relinkContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const other = await relinkContext.newPage();
      await other.goto(url);
      await other.locator('.component').first().waitFor();
      await other.locator('#file').setInputFiles({
        name: 'reference.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(design)),
      });
      await other
        .locator('#image-state')
        .getByText(/missing/i)
        .waitFor();
      await tab(other, 'artwork');
      await other.locator('#panel-image').click();
      const relink = other.locator('#panel-image-dialog');
      await relink.waitFor();
      await relink
        .getByRole('button', { name: 'Relink exact image', exact: true, disabled: false })
        .waitFor();
      const wrong = await sharp({
        create: { width: 80, height: 40, channels: 4, background: '#990000' },
      })
        .png()
        .toBuffer();
      await relink
        .locator('#image-relink-file')
        .setInputFiles({ name: 'different.png', mimeType: 'image/png', buffer: wrong });
      await relink
        .locator('[role=status]')
        .getByText(/does not match/)
        .waitFor();
      assert.equal(await relink.locator('#image-apply').isEnabled(), false);
      await relink
        .locator('#image-relink-file')
        .setInputFiles({ name: 'exact.png', mimeType: 'image/png', buffer: normalized });
      await relink.locator('#image-apply:enabled').waitFor();
      await relink.locator('#image-apply').click();
      await relink.waitFor({ state: 'detached' });
      await other.locator('#layout [data-panel-image] image').waitFor();
      assert.deepEqual(
        parseDesign(
          required(await other.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
        ),
        design,
      );
    } finally {
      await relinkContext.close();
    }
    assert.ok(
      requests.every((r) => r.startsWith(url) || r.startsWith('blob:') || r.startsWith('data:')),
    );
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('local artwork normalizes JPEG and WebP and fails closed when browser storage fails', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(),
    dialog = page.locator('#panel-image-dialog');
  const { default: sharp } = await import('sharp');
  const fixture = () =>
    sharp({ create: { width: 60, height: 30, channels: 3, background: '#995511' } });
  const jpeg = await fixture().jpeg().toBuffer(),
    webp = await fixture().webp().toBuffer();
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await tab(page, 'artwork');
    await page.locator('#panel-image').click();
    await dialog.waitFor();
    for (const [name, mimeType, buffer] of [
      ['sample.jpg', 'image/jpeg', jpeg],
      ['sample.webp', 'image/webp', webp],
    ] as const) {
      await dialog.locator('#image-file').setInputFiles({ name, mimeType, buffer });
      await dialog.locator('#image-apply:enabled').waitFor();
      assert.match(await dialog.locator('[role=status]').innerText(), /60 × 30 pixels/);
    }
    await checkAccessibility(page, 'local image artwork mobile');
    await page.evaluate(() => {
      Object.defineProperty(IDBObjectStore.prototype, 'put', {
        configurable: true,
        value: () => {
          throw new DOMException('Test quota failure', 'QuotaExceededError');
        },
      });
    });
    await dialog.locator('#image-apply').click();
    await dialog.locator('[role=status]').getByText(/quota/i).waitFor();
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v10')),
      null,
    );
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#layout [data-panel-image]').count(), 0);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('console preset preview offers independently editable arrangement, legends, colors and one/two-player starters', async () => {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await ctx.newPage(),
    dialog = page.locator('#console-preset-dialog');
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await page.locator('#design-title').fill('Keep my design');
    await page.locator('#design-title').press('Tab');
    const before = await stored(page);
    assert.equal(await page.locator('#console-presets').count(), 1);
    assert.ok(!requests.some((r) => r.endsWith('/editor/console-presets.mjs')));
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    assert.ok(requests.some((r) => r.endsWith('/editor/console-presets.mjs')));
    await dialog.locator('#console-platform').selectOption('ps5');
    await dialog.locator('#console-players').selectOption('2');
    assert.match(await dialog.locator('[data-console-summary]').innerText(), /32 controls/);
    const impact = dialog.locator('[data-preset-impact]');
    assert.match(await impact.innerText(), /Keep my design.*9 controls.*band pattern/);
    await dialog.locator('#console-mode').selectOption('leverless');
    assert.match(await impact.innerText(), /Keep my design.*9 controls.*band pattern/);
    assert.deepEqual(await stored(page), before);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), before);
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await dialog.locator('#console-platform').selectOption('switch2');
    await dialog.locator('#console-players').selectOption('1');
    await dialog.locator('#console-artwork').uncheck();
    await dialog.locator('#console-colors').uncheck();
    await dialog.locator('#console-arrangement').selectOption('straight');
    assert.equal(await dialog.locator('#console-apply').isEnabled(), true);
    await dialog.locator('#console-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const starter = await stored(page);
    assert.equal(starter.version, 1);
    assert.equal(starter.parts.length, 18);
    assert.equal(starter.groups.length, 1);
    assert.equal(starter.panel.width, 17.5);
    assert.equal(starter.panelPattern, undefined);
    assert.equal(component(starter, 'p1-y').color, '#bd252b');
    assert.deepEqual(component(starter, 'p1-y').legend, { kind: 'text', text: 'Y', ink: 'auto' });
    assert.equal(component(starter, 'p1-y').y, component(starter, 'p1-x').y);
    assert.deepEqual(
      starter.groups[0]?.members,
      starter.parts.map((p) => p.id),
    );
    assert.deepEqual(await page.locator('.component').count(), 18);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), starter);
    await page.setViewportSize({ width: 390, height: 844 });
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await dialog.locator('#console-mode').selectOption('group');
    assert.ok(
      await dialog
        .locator('#console-mode')
        .evaluate((el) => (el.parentElement?.clientWidth ?? 0) > 240),
    );
    await dialog.locator('#console-platform').selectOption('ps5');
    assert.match(await impact.innerText(), /Positions 0 · Legends 8 · Colors 0/);
    await dialog.locator('#console-legends').uncheck();
    assert.match(await impact.innerText(), /Positions 0 · Legends 0 · Colors 0/);
    assert.equal(await dialog.locator('#console-apply').isDisabled(), true);
    await dialog.locator('#console-legends').check();
    assert.equal(await dialog.locator('.copy-color').count(), 0);
    await dialog.locator('#console-colors').check();
    assert.equal(await dialog.locator('.copy-color').count(), 8);
    assert.match(await impact.innerText(), /Colors [1-8]/);
    await dialog.locator('#console-colors').uncheck();
    assert.equal(await dialog.locator('#console-arrangement').inputValue(), 'current');
    assert.match(await dialog.locator('[data-console-mapping]').innerText(), /P1: Y.*Square/s);
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'console presets mobile');
    await dialog.locator('#console-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const mapped = await stored(page);
    assert.deepEqual(component(mapped, 'p1-y').legend, { kind: 'icon', id: 'square', ink: 'auto' });
    assert.deepEqual(mapped.panel, starter.panel);
    assert.deepEqual(mapped.groups, starter.groups);
    for (const p of starter.parts) {
      const after = component(mapped, p.id);
      assert.deepEqual(
        { ...after, legend: p.legend },
        p.legend === undefined ? { ...p, legend: undefined } : p,
      );
    }
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), starter);

    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), mapped);
    await chooseControl(page, 'p1-y');
    await page.getByRole('button', { name: 'Set face color Blue' }).click();
    const custom = await stored(page);
    assert.notEqual(component(custom, 'p1-y').color, component(mapped, 'p1-y').color);
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(await stored(page), custom);
    const download = page.waitForEvent('download');
    await menu(page, 'File', 'Save JSON');
    const bytes = await readFile(await (await download).path());
    assert.deepEqual(parseDesign(bytes.toString()), custom);
    await page.locator('#design-title').fill('Temporary edit');
    await page.locator('#design-title').press('Tab');
    await page
      .locator('#file')
      .setInputFiles({ name: 'custom.json', mimeType: 'application/json', buffer: bytes });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    assert.deepEqual(await stored(page), custom);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await ctx.close();
  }
});

void test('precise measurements remain valid and numeric clamping is explained without drift', async () => {
  const { page } = await open();
  try {
    await chooseControl(page, 'coin');
    assert.ok(
      await page
        .locator('#part-diameter')
        .evaluate((e) => e instanceof HTMLInputElement && e.validity.valid),
    );
    assert.ok(
      await page
        .locator('#part-hole')
        .evaluate((e) => e instanceof HTMLInputElement && e.validity.valid),
    );
    await change(page, 'part-x', 0.2);
    assert.equal(component(await stored(page), 'coin').x, 0.66);
    assert.match(await page.locator('#status').innerText(), /constrain|limit/i);
    await change(page, 'part-diameter', 1.321234);
    assert.equal(component(await stored(page), 'coin').diameter, 1.321234);
    await studioChoice(page, 'Millimeters');
    const prior = await stored(page);
    const input = page.locator('#part-diameter');
    await input.evaluate((e) => e.dispatchEvent(new Event('change', { bubbles: true })));
    assert.deepEqual(await stored(page), prior);
    assert.ok(await input.evaluate((e) => e instanceof HTMLInputElement && e.validity.valid));
    await change(page, 'part-hole', 1000);
    assert.deepEqual(await stored(page), prior);
    assert.match(await page.locator('#status').innerText(), /hole|measurement/i);
    await studioChoice(page, 'Inches');
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    await page.locator('#group-members input[data-part-id="b2"]').check();
    const grouped = await stored(page);
    await change(page, 'part-x', -5);
    const after = await stored(page);
    assert.ok(
      Math.abs(
        component(after, 'b2').x -
          component(after, 'b1').x -
          (component(grouped, 'b2').x - component(grouped, 'b1').x),
      ) < 1e-8,
    );
    assert.match(await page.locator('#status').innerText(), /group.*(constrain|limit)/i);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('new and duplicated components use free positions and unique names without moving existing controls', async () => {
  const { page } = await open();
  try {
    await tab(page, 'controls');
    await page.locator('#add-stick').click();
    let d = await stored(page);
    assert.deepEqual(inspectDesign(d), []);
    assert.deepEqual(d.parts.slice(0, 9), starterFightStick().parts);
    await tab(page, 'controls');
    await page.locator('#add-stick').click();
    d = await stored(page);
    assert.deepEqual(inspectDesign(d), []);
    assert.equal(new Set(d.parts.map((p) => p.label)).size, d.parts.length);
    const first = component(d, await page.locator('#part-list').inputValue());
    await tab(page, 'selected');
    await page.locator('#duplicate').click();
    const copied = await stored(page),
      copy = component(copied, await page.locator('#part-list').inputValue());
    assert.deepEqual(inspectDesign(copied), []);
    assert.deepEqual(copied.parts.slice(0, -1), d.parts);
    assert.deepEqual({ ...copy, id: first.id, label: first.label, x: first.x, y: first.y }, first);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), d);
    const full = normalizeDesign({
      ...defaultDesign(),
      panel: { ...defaultDesign().panel, width: 4, depth: 4 },
      parts: [{ ...createPart('stick', 'full', 2, 2), diameter: 4 }],
      groups: [],
    });
    await page.locator('#file').setInputFiles({
      name: 'full.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(full)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await tab(page, 'controls');
    await page.locator('#add-button').click();
    await page
      .locator('#status')
      .getByText(/no.*(position|space)/i)
      .waitFor();
    assert.deepEqual(await stored(page), full);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('layout opens on saved custom arrangement and cannot apply an unchosen preset', async () => {
  const { page } = await open();
  try {
    await chooseControl(page, 'b1');
    await tab(page, 'groups');
    await page.locator('#new-group').click();
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6'])
      await page.locator('#group-members input[data-part-id="' + id + '"]').check();
    const before = await stored(page);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    await page.locator('#layout-dialog').waitFor();
    assert.equal(await page.locator('#layout-preset').inputValue(), 'current');
    assert.equal(await page.locator('#layout-apply').isEnabled(), false);
    assert.equal(await page.locator('#layout-horizontal').isEnabled(), false);
    const current = await page.locator('#layout-preview').innerHTML();
    await page.locator('#layout-preset').selectOption('vewlix');
    assert.notEqual(await page.locator('#layout-preview').innerHTML(), current);
    await page.locator('#layout-preset').selectOption('current');
    assert.equal(await page.locator('#layout-preview').innerHTML(), current);
    assert.equal(await page.locator('#layout-apply').isEnabled(), false);
    await page.locator('#layout-preset').selectOption('vewlix');
    await page.locator('#layout-apply').click();
    const applied = await stored(page);
    assert.notDeepEqual(applied, before);
    await tab(page, 'groups');
    await page.locator('#group-layout').click();
    assert.equal(await page.locator('#layout-preset').inputValue(), 'current');
    assert.equal(await page.locator('#layout-apply').isEnabled(), false);
    await page
      .locator('#layout-dialog')
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
    assert.deepEqual(await stored(page), applied);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('reset previews explicit choices and restores decorated workspace with one undo', async () => {
  const { page } = await open();
  try {
    const { setPanelPattern } = await import('../../.build/editor/edit-model.mjs');
    const { diagonalBands } = await import('../../.build/editor/editor/panel-pattern-presets.mjs');
    const initial = setPanelPattern(
      normalizeDesign({
        ...defaultDesign(),
        title: 'Keep this design',
        panel: { ...defaultDesign().panel, width: 22 },
      }),
      diagonalBands(),
    );
    const saved = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))),
      );
    await page.locator('#file').setInputFiles({
      name: 'decorated.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(initial)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await studioChoice(page, 'Millimeters');
    const dialog = page.locator('#reset-dialog');
    await page.locator('#menu-File').press('Enter');
    await page.locator('#flyout').getByText('Reset design').press('Enter');
    await dialog.waitFor({ timeout: 4000 });
    assert.equal(await dialog.locator('#reset-kind').inputValue(), '');
    assert.equal(await dialog.locator('#reset-apply').isEnabled(), false);
    assert.equal(
      await dialog
        .getByRole('button', { name: 'Cancel', exact: true })
        .evaluate((e) => e === document.activeElement),
      true,
    );
    assert.match(await dialog.innerText(), /backup|export archive/i);
    assert.deepEqual(await saved(), initial);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await saved(), initial);
    await menu(page, 'File', 'Reset design');
    await dialog.waitFor();
    await dialog.locator('#reset-kind').selectOption('default');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await saved(), initial);
    await menu(page, 'File', 'Reset design');
    await dialog.waitFor();
    await dialog.locator('#reset-kind').selectOption('default');
    await dialog.locator('#reset-apply').click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), starterFightStick());
    assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 1);
    assert.equal(await page.locator('#units').innerText(), 'Millimeters');
    await page.locator('#undo').click();
    assert.deepEqual(await saved(), initial);
    assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 1);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), starterFightStick());
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('.component').count(), 9);
    assert.equal(await page.locator('#empty-workspace').isVisible(), false);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('blank workspace retains measured panel, image bytes for undo, and usable mobile starter actions', async () => {
  const context = await browser.newContext({ ...touchContext, acceptDownloads: true });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 22);
    await page.locator('#design-title').fill('Image workspace');
    await page.locator('#design-title').press('Tab');
    await tab(page, 'artwork');
    await page.locator('#panel-image').tap();
    const image = page.locator('#panel-image-dialog');
    await image.waitFor();
    const { default: sharp } = await import('sharp');
    const fixture = await sharp({
      create: { width: 64, height: 32, channels: 4, background: '#228833' },
    })
      .png()
      .toBuffer();
    await image
      .locator('#image-file')
      .setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: fixture });
    await image.locator('#image-apply:enabled').waitFor();
    await image.locator('#image-apply').tap();
    await image.waitFor({ state: 'detached' });
    await page.locator('#layout [data-panel-image] image').waitFor();
    const saved = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
      );
    const before = await saved();
    const dialog = page.locator('#reset-dialog');
    await menu(page, 'File', 'Reset design');
    await dialog.waitFor({ timeout: 4000 });
    await dialog.locator('#reset-kind').selectOption('blank');
    await checkAccessibility(page, 'reset workspace mobile');
    await assertDialogFits(dialog);
    await dialog.locator('#reset-apply').tap();
    await dialog.waitFor({ state: 'detached' });
    const blank = await stored(page);
    assert.deepEqual(blank, { ...defaultDesign(), panel: before.panel, parts: [], groups: [] });
    assert.equal(await page.locator('.component').count(), 0);
    assert.ok(await page.locator('#empty-workspace').isVisible());
    assert.ok(await page.locator('#part-inspector').isHidden());
    assert.ok(await page.locator('#part-list').isDisabled());
    assert.ok(await page.locator('#empty-open').isEnabled());
    assert.ok(
      await page
        .locator('#empty-workspace')
        .getByRole('link', { name: 'Browse examples' })
        .isVisible(),
    );
    await page.locator('#undo').tap();
    await page.locator('#layout [data-panel-image] image').waitFor();
    assert.deepEqual(await saved(), before);
    await page.locator('#redo').tap();
    assert.deepEqual(await stored(page), blank);
    await page.reload();
    await view(page, '2d');
    await page.locator('#empty-workspace').waitFor();
    assert.deepEqual(await stored(page), blank);
    assert.equal(await page.locator('.component').count(), 0);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    // Reference-only import after reload verifies the bytes in IndexedDB,
    // not merely the previous session's in-memory image cache.
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#empty-open').tap();
    await (
      await chooser
    ).setFiles({
      name: 'image-reference.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(before)),
    });
    await page.locator('#layout [data-panel-image] image').waitFor();
    assert.deepEqual(await saved(), before);
    await menu(page, 'File', 'Reset design');
    await dialog.waitFor();
    await dialog.locator('#reset-kind').selectOption('blank');
    await dialog.locator('#reset-apply').tap();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), blank);
    await page.locator('#empty-add-button').tap();
    assert.equal((await stored(page)).parts.length, 1);
    assert.equal(
      await page.locator('.component').evaluate((e) => e === document.activeElement),
      true,
    );
    assert.deepEqual((await stored(page)).panel, before.panel);
    assert.ok(await page.locator('#empty-workspace').isHidden());
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('removing the final control keeps an intentional empty group and its pocket editable', async () => {
  const { page } = await open();
  try {
    const base = defaultDesign();
    const initial = normalizeDesign({
      ...base,
      version: 4,
      parts: [component(base, 'b1')],
      groups: [{ id: 'g', label: 'My group', members: ['b1'] }],
      pockets: [
        {
          id: 'pocket',
          label: 'My pocket',
          groupId: 'g',
          x: 9.4,
          y: 5.45,
          width: 2,
          height: 2,
          radius: 0.25,
          depth: 0.25,
        },
      ],
    });
    await page.locator('#file').setInputFiles({
      name: 'one.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(initial)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const v4 = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v4'))),
      );
    await tab(page, 'selected');
    await page.locator('#remove').click();
    assert.deepEqual((await v4()).groups, [{ id: 'g', label: 'My group', members: [] }]);
    assert.deepEqual((await v4()).pockets, initial.pockets);
    assert.ok(await page.locator('#empty-workspace').isVisible());
    assert.equal(
      await page.locator('#empty-add-button').evaluate((e) => e === document.activeElement),
      true,
    );
    assert.equal(await page.locator('#group-pocket').isEnabled(), true);
    assert.match(await page.locator('#group-layout-hint').innerText(), /pocket.*retained/i);
    await view(page, 'clearance');
    assert.equal(await page.locator('[data-panel-pocket]').count(), 1);
    await tab(page, 'groups');
    await page.locator('#group-pocket').click();
    await page.locator('#panel-pocket-dialog').waitFor();
    assert.equal(await page.locator('#panel-pocket-owner').inputValue(), 'g');
    await page
      .locator('#panel-pocket-dialog')
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
    await page.locator('#undo').click();
    assert.deepEqual(await v4(), initial);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('generic and referenced controls explain actual dimensions and fabrication downloads retain a review notice', async () => {
  const { page } = await open();
  try {
    await tab(page, 'controls');
    await page.locator('#add-button').click();
    const added = await stored(page),
      id = await page.locator('#part-list').inputValue();
    assert.match(await page.locator('#add-button').innerText(), /generic/i);
    assert.match(await page.locator('#hardware-current').innerText(), /no documented reference/i);
    assert.match(await page.locator('#hardware-notes').innerText(), /1.125 in.*1.32 in/);
    await studioChoice(page, 'Millimeters');
    assert.match(await page.locator('#hardware-notes').innerText(), /28.575 mm.*33.528 mm/);
    assert.equal(component(await stored(page), id).hole, 1.125);
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
    await page.locator('#hardware-dialog').waitFor();
    await page.locator('#hardware-profile').selectOption('sanwa-obsf-30');
    assert.match(
      await page.locator('#hardware-thickness-preview').innerText(),
      /outside the documented maximum/,
    );
    await page.locator('#hardware-apply').click();
    assert.equal(component(await stored(page), id).hole, 30 / 25.4);
    assert.match(await page.locator('#hardware-current').innerText(), /OBSF-30/);
    await tab(page, 'controls');
    await page.locator('#add-compact-aux').click();
    const compact = component(await stored(page), await page.locator('#part-list').inputValue());
    assert.equal(compact.hole, 24 / 25.4);
    assert.equal(compact.hardwareProfileId, 'seimitsu-ps-14-dn');
    assert.match(await page.locator('#hardware-current').innerText(), /PS-14-DN/);
    await chooseControl(page, id);
    await change(page, 'part-hole', 29);
    assert.match(await page.locator('#hardware-notes').innerText(), /Saved dimensions differ/);
    const current = await stored(page);
    await view(page, 'drill');
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svg = await readFile(await (await pending).path(), 'utf8');
    assert.match(svg, /Modified reference dimensions: 1/);
    await page.waitForFunction(() =>
      document.getElementById('export-state')?.textContent?.includes('Download ready.'),
    );
    assert.match(await page.locator('#export-state').innerText(), /Unreferenced controls: 9/);
    assert.match(await page.locator('#export-state').innerText(), /Physical fit is not qualified/);
    assert.deepEqual(await stored(page), current);
    await view(page, 'layout');
    const appearance = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.doesNotMatch(
      await readFile(await (await appearance).path(), 'utf8'),
      /Unreferenced controls:/,
    );
    assert.equal(await page.locator('#export-state').innerText(), 'Download ready.');
    assert.deepEqual(await stored(page), current);
    assert.deepEqual(current.parts.slice(0, 9), added.parts.slice(0, 9));
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('planning clearances preview independently, persist with designs and report without moving controls', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    await page.locator('#d-clearance').click();
    const dialog = page.locator('#clearance-dialog');
    await dialog.waitFor({ timeout: 4000 });
    assert.equal(await dialog.locator('#clearance-apply').isEnabled(), false);
    assert.equal(await dialog.locator('#clearance-surface-gap').inputValue(), '');
    await dialog.locator('#clearance-surface-gap').fill('0.5');
    assert.match(await dialog.locator('[role=status]').innerText(), /surface gap/i);
    assert.deepEqual(await stored(page), before);
    await dialog.locator('#clearance-surface-gap').fill('-1');
    assert.equal(await dialog.locator('#clearance-apply').isEnabled(), false);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await stored(page), before);
    await studioChoice(page, 'Millimeters');
    await page.locator('#d-clearance').click();
    await dialog.waitFor();
    await dialog.locator('#clearance-surface-gap').fill('304.8');
    assert.equal(await dialog.locator('#clearance-apply').isEnabled(), true);
    await dialog.locator('#clearance-surface-gap').fill('12.7');
    await dialog.locator('#clearance-underside-gap').fill('0');
    await dialog.locator('#clearance-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const saved = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v11'))),
      );
    const d = await saved();
    assert.deepEqual(d.clearances, {
      surfaceGap: 0.5,
      surfaceEdge: null,
      undersideGap: 0,
      undersideEdge: null,
    });
    assert.deepEqual(d.parts, before.parts);
    assert.deepEqual(d.panel, before.panel);
    await page.click('#d-notices');
    await page
      .locator('#warnings [data-clearance-review]')
      .getByText(/footprint unknown/)
      .waitFor();
    await page.locator('#undo').click();
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v11')),
      null,
    );
    assert.equal(await page.locator('#warnings [data-clearance-review]').count(), 0);
    await page.locator('#redo').click();
    assert.deepEqual(await saved(), d);
    await page.reload();
    await page.click('#d-notices');
    await page
      .locator('#warnings [data-clearance-review] p')
      .filter({ hasText: /surface gap/i })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await studioChoice(page, 'Millimeters');
    await page.locator('#d-clearance').click();
    await dialog.waitFor();
    assert.equal(await dialog.locator('#clearance-surface-gap').inputValue(), '12.7');
    await checkAccessibility(page, 'planning clearance dialog mobile');
    await assertDialogFits(dialog);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await view(page, 'drill');
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    const svg = await readFile(await (await pending).path(), 'utf8');
    assert.match(svg, /Planning clearance checks/);
    assert.match(svg, /footprint unknown/);
    assert.deepEqual(await saved(), d);
    const zip = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const entries = readStoredZip(await readFile(await (await zip).path()));
    const manifest = record(
      JSON.parse(required(entries.get('manifest.json')).toString()) as unknown,
    );
    const review = record(manifest['planningClearanceReview']);
    assert.match(String(review['summary']), /surface gap 12.7 mm/);
    assert.deepEqual(parseDesign(required(entries.get('arcade-controller.json')).toString()), d);
    assert.match(
      required(entries.get('arcade-controller-drill.svg')).toString(),
      /Planning clearance checks/,
    );
    await page.locator('#d-clearance').click();
    await dialog.waitFor();
    await dialog.locator('#clearance-surface-gap').fill('');
    await dialog.locator('#clearance-underside-gap').fill('');
    await dialog.locator('#clearance-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const cleared = await saved();
    assert.equal(cleared.clearances, undefined);
    assert.deepEqual({ ...cleared, clearances: d.clearances }, d);
    assert.equal(await page.locator('#warnings [data-clearance-review]').count(), 0);
    await page.locator('#undo').click();
    assert.deepEqual(await saved(), d);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('scoped keyboard editing uses history and the focused canvas component', async () => {
  const { page } = await open();
  try {
    await change(page, 'width', 20);
    const before = await stored(page);
    const focus = (id: string) => page.locator('[data-id="' + id + '"]').focus();
    await focus('b1');
    await page.keyboard.press('ArrowRight');
    const moved = await stored(page);
    assert.notDeepEqual(moved, before);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await stored(page), before);
    assert.equal(
      await page.locator('[data-id="b1"]').evaluate((e) => e === document.activeElement),
      true,
    );
    await page.keyboard.press('Control+Shift+z');
    assert.deepEqual(await stored(page), moved);
    await page.keyboard.press('Meta+z');
    assert.deepEqual(await stored(page), before);
    await page.keyboard.press('Meta+Shift+z');
    assert.deepEqual(await stored(page), moved);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+y');
    assert.deepEqual(await stored(page), moved);
    // A tab-focused control is not necessarily the selected inspector row.
    await focus('b2');
    await page.keyboard.press('d');
    const duplicated = await stored(page);
    const copy = required(duplicated.parts.at(-1));
    assert.equal(duplicated.parts.length, moved.parts.length + 1);
    assert.match(copy.label, /Button 2 copy/);
    assert.deepEqual(
      {
        ...copy,
        id: 'b2',
        label: component(moved, 'b2').label,
        x: component(moved, 'b2').x,
        y: component(moved, 'b2').y,
      },
      component(moved, 'b2'),
    );
    assert.deepEqual(duplicated.parts.slice(0, -1), moved.parts);
    assert.equal(
      await page
        .locator('[data-id="' + copy.id + '"]')
        .evaluate((e) => e === document.activeElement),
      true,
    );
    await page.keyboard.press('Delete');
    assert.deepEqual(await stored(page), moved);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await stored(page), duplicated);
    await focus(copy.id);
    await page.keyboard.press('Backspace');
    assert.deepEqual(await stored(page), moved);
    await focus('b1');
    const unchanged = await stored(page);
    await page.keyboard.press('Control+ArrowRight');
    assert.deepEqual(await stored(page), unchanged);
    // Verify that reserved browser combinations are not canceled.
    for (const [key, mod] of [
      ['d', { ctrlKey: true }],
      ['d', { metaKey: true }],
      ['d', { ctrlKey: true, shiftKey: true }],
      ['y', { metaKey: true }],
    ] as const) {
      const canceled = await page
        .locator('[data-id="b1"]')
        .evaluate(
          (e, { key, mod }) =>
            !e.dispatchEvent(
              new KeyboardEvent('keydown', { key, ...mod, bubbles: true, cancelable: true }),
            ),
          { key, mod },
        );
      assert.equal(canceled, false);
    }
    assert.deepEqual(await stored(page), unchanged);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('keyboard shortcuts preserve native editors, modal drafts and repeat or composition events', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    await tab(page, 'selected');
    await page.locator('#part-name').focus();

    await page.locator('#part-name').fill('Native name');
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace');
    assert.equal(await page.locator('#part-name').inputValue(), 'Native nam');
    assert.deepEqual(await stored(page), before);
    for (const key of ['z', 'y', 'd', 'Delete', 'Backspace']) {
      const canceled = await page.locator('#part-name').evaluate(
        (e, key) =>
          !e.dispatchEvent(
            new KeyboardEvent('keydown', {
              key,
              ctrlKey: key === 'z' || key === 'y',
              bubbles: true,
              cancelable: true,
            }),
          ),
        key,
      );
      assert.equal(canceled, false);
    }
    await tab(page, 'selected');
    await page.locator('#part-name').fill(component(before, 'b1').label);
    await page.locator('#snap').focus();
    assert.deepEqual(await stored(page), before);
    for (const event of [
      { key: 'd', repeat: true },
      { key: 'Delete', repeat: true },
      { key: 'z', ctrlKey: true, isComposing: true },
    ]) {
      const canceled = await page.locator('[data-id="b1"]').evaluate((e, event) => {
        if (e instanceof SVGElement) e.focus();
        return !e.dispatchEvent(
          new KeyboardEvent('keydown', { ...event, bubbles: true, cancelable: true }),
        );
      }, event);
      assert.equal(canceled, false);
    }
    await page.locator('#d-clearance').click();
    const dialog = page.locator('#clearance-dialog');
    await dialog.waitFor();
    await dialog.locator('#clearance-surface-gap').fill('0.5');
    const canceled = await dialog.locator('#clearance-apply').evaluate(
      (e) =>
        !e.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'z',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          }),
        ),
    );
    assert.equal(canceled, false);
    assert.deepEqual(await stored(page), before);
    assert.equal(await dialog.locator('#clearance-surface-gap').inputValue(), '0.5');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#d-help').click();
    const help = page.locator('#shortcuts-dialog');
    await help.waitFor();
    assert.deepEqual(
      await help.locator('dl > div').filter({ hasText: 'Undo' }).locator('kbd').allTextContents(),
      ['Ctrl', '⌘ Command', 'Z'],
    );
    assert.deepEqual(
      await help.locator('dd').filter({ hasText: 'Backspace' }).locator('kbd').allTextContents(),
      ['Delete', 'Backspace'],
    );
    assert.deepEqual(
      await help
        .locator('dl > div')
        .filter({ hasText: 'Nudge selection' })
        .locator('kbd')
        .allTextContents(),
      ['←', '↑', '↓', '→'],
    );
    await assertDialogFits(help);
    await checkAccessibility(page, 'keyboard shortcut reference mobile');
    await page.keyboard.press('Escape');
    await help.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#d-help').evaluate((e) => e === document.activeElement), true);
    assert.deepEqual(await stored(page), before);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('leverless starter preview supports separate directions, six and eight actions, and Noir geometry', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    const dialog = page.locator('#console-preset-dialog');
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await dialog.locator('#console-mode').selectOption('leverless');
    assert.equal(await dialog.locator('.copy-color').count(), 0);
    await dialog.locator('#leverless-count').selectOption('6');
    assert.equal(await dialog.locator('#console-platform').isVisible(), false);
    assert.match(
      await dialog.locator('[data-console-summary]').innerText(),
      /12 controls.*2 groups/,
    );
    assert.match(
      await dialog.locator('[data-console-mapping]').innerText(),
      /Left.*Down.*Right.*Up.*Jump/s,
    );
    await dialog.locator('#console-arrangement').selectOption('noir');
    assert.equal(await dialog.locator('#console-apply').isEnabled(), true);
    assert.deepEqual(await stored(page), before);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await stored(page), before);
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await dialog.locator('#console-mode').selectOption('leverless');
    await dialog.locator('#leverless-count').selectOption('8');
    await dialog.locator('#console-players').selectOption('2');
    await dialog.locator('#console-arrangement').selectOption('noir');
    assert.match(
      await dialog.locator('[data-console-summary]').innerText(),
      /28 controls.*4 groups/,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'leverless preset mobile');
    await dialog.locator('#console-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const d = await stored(page);
    assert.equal(d.parts.length, 28);
    assert.equal(d.panel.width, 32);
    assert.deepEqual(inspectDesign(d), []);
    assert.deepEqual(component(d, 'p1-up').legend, { kind: 'icon', id: 'up', ink: 'auto' });
    assert.deepEqual(await page.locator('#layout .component').count(), 28);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), d);
    await page.reload();
    await page.locator('#layout .component').first().waitFor();
    assert.deepEqual(await stored(page), d);
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await dialog.locator('#console-mode').selectOption('group');
    assert.deepEqual(
      await dialog
        .locator('#console-group option')
        .evaluateAll((options) =>
          options.map((o) => (o instanceof HTMLOptionElement ? o.value : '')),
        ),
      ['p1-actions', 'p2-actions'],
    );
    await dialog.locator('#console-platform').selectOption('ps5');
    await dialog.locator('#console-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const mapped = await stored(page);
    assert.deepEqual(component(mapped, 'p1-up'), component(d, 'p1-up'));
    assert.deepEqual(component(mapped, 'p1-action-1').legend, {
      kind: 'icon',
      id: 'square',
      ink: 'auto',
    });
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('temporary mouse and keyboard selection is transient and creates an explicit named group', async () => {
  const { page } = await open();
  try {
    await change(page, 'width', 20);
    const before = await stored(page);
    const b = (id: string) => page.locator('[data-id="' + id + '"]');
    await b('b1').click();
    await b('b2').click({ modifiers: ['Shift'] });
    assert.equal(await b('b1').getAttribute('aria-pressed'), 'true');
    assert.equal(await b('b2').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#picked-count').innerText(), /2 selected/);
    await b('b3').focus();
    await page.keyboard.press('Shift+Space');
    assert.equal(await b('b3').getAttribute('aria-pressed'), 'true');
    await b('b2').click({ modifiers: ['Shift'] });
    assert.equal(await b('b2').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await stored(page), before);
    await menu(page, 'Arrange', 'Group selection');
    const dialog = page.locator('#selection-group-dialog');
    await dialog.waitFor();
    await dialog.locator('#selection-group-name').fill('Action pair');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await stored(page), before);
    await menu(page, 'Arrange', 'Group selection');
    await dialog.waitFor();
    await dialog.locator('#selection-group-name').fill('Action pair');
    await dialog.locator('#selection-group-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const grouped = await stored(page);
    assert.equal(grouped.groups.length, 1);
    assert.equal(grouped.groups[0]?.label, 'Action pair');
    assert.deepEqual(grouped.groups[0]?.members, ['b1', 'b3']);
    assert.deepEqual(grouped.parts, before.parts);
    assert.equal(await page.locator('#d-multi').getAttribute('aria-pressed'), 'false');
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await b('b1').click();
    await b('b2').click({ modifiers: ['Shift'] });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#d-multi').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await stored(page), before);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('temporary selection moves rigidly and transfers named memberships only with explicit approval', async () => {
  const { page } = await open();
  try {
    const base = defaultDesign();
    const initial = normalizeDesign({
      ...base,
      version: 4,
      groups: [
        { id: 'a', label: 'First', members: ['b1', 'b2'] },
        { id: 'b', label: 'Second', members: ['coin'] },
      ],
      pockets: [
        {
          id: 'p',
          label: 'Pocket',
          groupId: 'a',
          x: 10.2,
          y: 5.3,
          width: 3.3,
          height: 1.8,
          radius: 0.1,
          depth: 0.2,
        },
      ],
    });
    await page.locator('#file').setInputFiles({
      name: 'grouped.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(initial)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const saved = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v4'))),
      );
    const b = (id: string) => page.locator('[data-id="' + id + '"]');
    await b('b1').click();
    await b('coin').click({ modifiers: ['Shift'] });
    await b('b1').focus();
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await saved(), initial);
    assert.match(await page.locator('#status').innerText(), /whole.*group|complete.*group/i);
    await b('b2').click({ modifiers: ['Shift'] });
    const bounds = required(await b('b1').locator('circle').first().boundingBox());
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width / 2 + 24, bounds.y + bounds.height / 2, {
      steps: 4,
    });
    await page.mouse.up();
    const moved = await saved();
    const dx = component(moved, 'b1').x - component(initial, 'b1').x;
    assert.ok(dx > 0);
    for (const id of ['b2', 'coin'])
      assert.ok(Math.abs(component(moved, id).x - component(initial, id).x - dx) < 1e-8);
    assert.ok(
      Math.abs(required(moved.pockets?.[0]).x - required(initial.pockets?.[0]).x - dx) < 1e-8,
    );
    assert.deepEqual(component(moved, 'b3'), component(initial, 'b3'));
    assert.deepEqual(moved.groups, initial.groups);
    await page.locator('#undo').click();
    assert.deepEqual(await saved(), initial);
    assert.equal(await page.locator('#d-multi').getAttribute('aria-pressed'), 'false');
    await b('b1').click();
    await b('b2').click({ modifiers: ['Shift'] });
    await menu(page, 'Arrange', 'Group selection');
    const dialog = page.locator('#selection-group-dialog');
    await dialog.waitFor();
    await dialog.locator('#selection-group-target').selectOption('b');
    assert.match(await dialog.innerText(), /First.*Pocket|First.*pocket/s);
    assert.equal(await dialog.locator('#selection-group-apply').isEnabled(), false);
    await dialog.locator('#selection-transfer').check();
    await dialog.locator('#selection-group-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const transferred = await saved();
    assert.deepEqual(transferred.groups, [
      { id: 'a', label: 'First', members: [] },
      { id: 'b', label: 'Second', members: ['coin', 'b1', 'b2'] },
    ]);
    assert.deepEqual(transferred.pockets, initial.pockets);
    assert.deepEqual(transferred.parts, initial.parts);
    await page.locator('#undo').click();
    assert.deepEqual(await saved(), initial);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('multi-select mode supports touch, preserves temporary picks on cancellation and clears on reset', async () => {
  const context = await browser.newContext({ ...touchContext });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const before = await stored(page);
    const b = (id: string) => page.locator('[data-id="' + id + '"]');
    await page.locator('#d-multi').tap();
    await b('b2').tap();
    await b('b3').tap();
    assert.match(await page.locator('#picked-count').innerText(), /3 selected/);
    assert.deepEqual(await stored(page), before);
    assert.equal(await page.locator('#canvas-remove').isHidden(), true);
    assert.equal(await page.locator('#part-inspector').isHidden(), true);
    await menu(page, 'Arrange', 'Group selection');
    const dialog = page.locator('#selection-group-dialog');
    await dialog.waitFor();
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'temporary selection grouping mobile');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).tap();
    assert.match(await page.locator('#picked-count').innerText(), /3 selected/);
    assert.deepEqual(await stored(page), before);
    await menu(page, 'File', 'Reset design');
    await page.locator('#reset-dialog').waitFor();
    await page.locator('#reset-kind').selectOption('default');
    await page.locator('#reset-apply').tap();
    await page.locator('#reset-dialog').waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), starterFightStick());
    assert.equal(await page.locator('#d-multi').getAttribute('aria-pressed'), 'false');
    await page.locator('#undo').tap();
    assert.deepEqual(await stored(page), before);
    assert.equal(await page.locator('#d-multi').getAttribute('aria-pressed'), 'false');
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('viewport navigation is reversible and independent of stored geometry and exports', async () => {
  const { page } = await open({ width: 3840, height: 2160 });
  try {
    await change(page, 'width', 35);
    const before = await stored(page);
    const svg = page.locator('#layout');
    const fit = required(await svg.getAttribute('viewBox'));
    const readBox = async () =>
      required(await svg.getAttribute('viewBox'))
        .split(/\s+/)
        .map(Number);
    await page.locator('#zoom-in').click();
    assert.equal(await page.locator('#zoom-level').innerText(), '200%');
    assert.ok(required((await readBox())[2]) < required(fit.split(/\s+/).map(Number)[2]));
    await menu(page, 'View', 'Pan left');
    const left = await readBox();
    await menu(page, 'View', 'Pan right');
    assert.ok(required((await readBox())[0]) > required(left[0]));
    await page.locator('#d-guides').click();
    assert.equal(await svg.locator('[data-viewport-guides]').count(), 1);
    await studioChoice(page, 'Millimeters');
    assert.match((await svg.locator('[data-viewport-guides]').textContent()) ?? '', /mm/);
    assert.equal(await page.locator('#zoom-level').innerText(), '200%');
    assert.deepEqual(await stored(page), before);
    const download = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.equal(await readFile(await (await download).path(), 'utf8'), svgDocument(before));
    await page.locator('[data-id="stick"]').focus();
    const visible = await page.locator('[data-id="stick"]').evaluate((e) => {
      const a = e.getBoundingClientRect(),
        b = document.getElementById('layout')?.getBoundingClientRect();
      return !!b && a.x + a.width / 2 >= b.left && a.x + a.width / 2 <= b.right;
    });
    assert.equal(visible, true);
    await page.locator('#fit-view').click();
    assert.equal(await svg.getAttribute('viewBox'), fit);
    assert.equal(await page.locator('#zoom-level').innerText(), '100%');
    assert.deepEqual(await stored(page), before);
    await page.locator('#undo').click();
    assert.equal((await stored(page)).panel.width, 18);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('zoomed mouse pan and control movement do not interfere with each other', async () => {
  const { page } = await open();
  try {
    await change(page, 'width', 20);
    const before = await stored(page),
      svg = page.locator('#layout');

    await page.locator('#zoom-in').click();
    await page.locator('#d-pan').click();
    const box = required(await svg.boundingBox());
    const initial = await svg.getAttribute('viewBox');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    assert.notEqual(await svg.getAttribute('viewBox'), initial);
    assert.deepEqual(await stored(page), before);
    await page.locator('#d-pan').click();
    await page.locator('[data-id="b1"]').focus();
    const start = required(await page.locator('[data-id="b1"] circle').first().boundingBox());
    const scale = await svg.evaluate((e) => {
      if (!(e instanceof SVGSVGElement)) throw Error('No drawing');
      const matrix = e.getScreenCTM();
      if (!matrix) throw Error('No matrix');
      return matrix.a;
    });
    const priorBox = await svg.getAttribute('viewBox');
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2 + scale * 0.5, start.y + start.height / 2, {
      steps: 4,
    });
    await page.mouse.up();
    const moved = await stored(page);
    assert.ok(Math.abs(component(moved, 'b1').x - component(before, 'b1').x - 0.5) < 0.13);
    assert.equal(await svg.getAttribute('viewBox'), priorBox);
    assert.deepEqual(
      moved.parts.filter((p) => p.id !== 'b1'),
      before.parts.filter((p) => p.id !== 'b1'),
    );
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    const b1 = page.locator('[data-id="b1"]'),
      b2 = page.locator('[data-id="b2"]');
    await b1.focus();
    await page.keyboard.press('Space');
    await b2.focus();
    await page.keyboard.press('Shift+Space');
    await b1.focus();
    const first = required(await b1.locator('circle').first().boundingBox());
    const camera = await svg.getAttribute('viewBox');
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width / 2 + scale * 0.25, first.y + first.height / 2, {
      steps: 4,
    });
    await page.mouse.up();
    const together = await stored(page),
      dx = component(together, 'b1').x - component(before, 'b1').x;
    assert.ok(Math.abs(dx - 0.25) < 0.13);
    assert.ok(Math.abs(component(together, 'b2').x - component(before, 'b2').x - dx) < 1e-8);
    assert.deepEqual(together.groups, before.groups);
    assert.equal(await svg.getAttribute('viewBox'), camera);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    for (const ctrlKey of [false, true])
      assert.equal(
        await svg.evaluate(
          (e, ctrlKey) =>
            e.dispatchEvent(
              new WheelEvent('wheel', { ctrlKey, deltaY: 100, bubbles: true, cancelable: true }),
            ),
          ctrlKey,
        ),
        ctrlKey,
      );
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('viewport keeps the drag coordinate system stable when a control is near the clipped edge', async () => {
  const { page } = await open();
  try {
    await change(page, 'width', 20);
    const before = await stored(page),
      svg = page.locator('#layout');

    await page.locator('#zoom-in').click();
    await menu(page, 'View', 'Pan left');
    const oldBox = await svg.getAttribute('viewBox');
    const target = page.locator('[data-id="b3"] circle').first();
    const rect = required(await target.boundingBox());
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const clip = required(await svg.boundingBox());
    assert.ok(center.x < clip.x + clip.width && rect.x + rect.width > clip.x + clip.width);
    const scale = await svg.evaluate((e) => {
      if (!(e instanceof SVGSVGElement)) throw Error('Missing SVG');
      return e.getScreenCTM()?.a ?? 0;
    });
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    assert.equal(await svg.getAttribute('viewBox'), oldBox);
    await page.mouse.move(center.x - scale * 0.25, center.y, { steps: 4 });
    await page.mouse.up();
    assert.ok(
      Math.abs(component(await stored(page), 'b3').x - component(before, 'b3').x + 0.25) < 0.13,
    );
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('viewport navigation remains accessible with touch controls on narrow screens', async () => {
  const context = await browser.newContext({ ...touchContext });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 35);
    const before = await stored(page);

    await page.locator('#zoom-in').tap();
    await page.locator('#zoom-in').tap();
    assert.equal(await page.locator('#zoom-level').innerText(), '400%');
    assert.equal(await page.locator('#zoom-in').isDisabled(), true);
    const initial = await page.locator('#layout').getAttribute('viewBox');
    await menu(page, 'View', 'Pan left');
    await menu(page, 'View', 'Pan up');
    assert.notEqual(await page.locator('#layout').getAttribute('viewBox'), initial);
    await page.locator('#d-pan').tap();
    assert.equal(await page.locator('#d-pan').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#canvas-remove').isHidden(), true);
    const prior = await page.locator('#layout').getAttribute('viewBox');
    await menu(page, 'View', 'Pan right');
    assert.notEqual(await page.locator('#layout').getAttribute('viewBox'), prior);
    await page.locator('#d-guides').click();
    assert.equal(await page.locator('#d-guides').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#layout [data-viewport-guides]').count(), 1);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.locator('#fit-view').tap();
    await page.waitForFunction(
      () => document.getElementById('zoom-level')?.textContent === '100%',
      undefined,
      { timeout: 4000 },
    );
    assert.equal(await page.locator('#d-pan').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#zoom-level').innerText(), '100%');
    assert.deepEqual(await stored(page), before);
    await page.locator('#zoom-in').tap();
    await page.locator('#zoom-in').tap();
    assert.equal(await page.locator('#zoom-level').innerText(), '400%');
    await checkAccessibility(page, 'zoomed viewport mobile');
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('transform dialog previews reversible measured rotations and never commits a blocked proposal', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const before = normalizeDesign({
      ...defaultDesign(),
      panel: { ...defaultDesign().panel, width: 24, depth: 18 },
      parts: [
        createPart('button', 'a', 5, 5, 'Alpha'),
        createPart('button', 'b', 9, 7, 'Beta'),
        createPart('button', 'c', 19, 3, 'Other'),
      ],
      groups: [{ id: 'g', label: 'Pair', members: ['a', 'b'] }],
    });
    await page.locator('#file').setInputFiles({
      name: 'transform.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(before)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await menu(page, 'Arrange', 'Transform');
    const dialog = page.locator('#transform-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.locator('#transform-apply').isDisabled(), true);
    await dialog.locator('#transform-operation').selectOption('rotate90');
    assert.equal(await dialog.locator('#transform-apply').isEnabled(), true);
    assert.match(await dialog.locator('#transform-feedback').innerText(), /review/i);
    await dialog.locator('#transform-view').selectOption('clearance');
    assert.ok(await dialog.locator('#transform-preview').getAttribute('src'));
    assert.deepEqual(await stored(page), before);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await stored(page), before);
    await menu(page, 'Arrange', 'Transform');
    await dialog.waitFor();
    await dialog.locator('#transform-operation').selectOption('rotate90');
    await dialog.locator('#transform-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const rotated = await stored(page);
    assert.deepEqual(component(rotated, 'a'), { ...component(before, 'a'), x: 8, y: 4 });
    assert.deepEqual(component(rotated, 'b'), { ...component(before, 'b'), x: 6, y: 8 });
    assert.deepEqual(component(rotated, 'c'), component(before, 'c'));
    assert.deepEqual(rotated.groups, before.groups);
    await view(page, 'drill');
    const pending = page.waitForEvent('download');
    await menu(page, 'Export', 'SVG');
    assert.equal(
      await readFile(await (await pending).path(), 'utf8'),
      svgDocument(rotated, 'drill'),
    );
    await view(page, 'layout');

    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    await page.locator('#redo').click();
    assert.deepEqual(await stored(page), rotated);
    await page.locator('[data-id="a"]').click();
    await page.locator('[data-id="c"]').click({ modifiers: ['Shift'] });
    await menu(page, 'Arrange', 'Transform');
    await dialog.waitFor();
    await dialog.locator('#transform-operation').selectOption('alignY');
    assert.equal(await dialog.locator('#transform-apply').isDisabled(), true);
    assert.match(await dialog.locator('#transform-feedback').innerText(), /whole named group/);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await stored(page), rotated);
    assert.match(await page.locator('#picked-count').innerText(), /2 selected/);
    await page.locator('[data-id="b"]').click({ modifiers: ['Shift'] });
    await menu(page, 'Arrange', 'Transform');
    await dialog.waitFor();
    await dialog.locator('#transform-operation').selectOption('alignY');
    assert.equal(await dialog.locator('#transform-apply').isEnabled(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'transform selection mobile');
    await dialog.locator('#transform-apply').click();
    await dialog.waitFor({ state: 'detached' });
    const aligned = await stored(page);
    assert.equal(component(aligned, 'a').y, 2.5);
    assert.equal(component(aligned, 'b').y, 6.5);
    assert.equal(component(aligned, 'c').y, 4.5);
    assert.deepEqual(aligned.groups, rotated.groups);
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), rotated);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('actual-size print dialog previews home tiles and larger print-shop sheets without editing design', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 18.5);
    const before = await stored(page);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await menu(page, 'Export', 'Actual-size PDF');
    const dialog = page.locator('#actual-print-dialog');
    await dialog.waitFor({ timeout: 4000 });
    assert.ok(requests.some((r) => r.endsWith('/editor/print-dialog.mjs')));
    assert.ok(!requests.some((r) => r.endsWith('/vendor/pdf-lib.min.js')));
    assert.match(await dialog.locator('#print-summary').innerText(), /6 sheets/);
    await dialog.locator('#print-mode').selectOption('single');
    assert.equal(await dialog.locator('#print-download').isDisabled(), true);
    await dialog.locator('#print-paper').selectOption('18x24');
    await dialog.locator('#print-orientation').selectOption('landscape');
    assert.match(await dialog.locator('#print-summary').innerText(), /1 sheet/);
    const pending = page.waitForEvent('download');
    await dialog.locator('#print-download').click();
    const result = await pending;
    assert.match(result.suggestedFilename(), /actual-size-drill.pdf$/);
    const pdf = await PDFDocument.load(await readFile(await result.path()));
    assert.deepEqual(pdf.getPage(0).getSize(), { width: 1728, height: 1296 });
    assert.equal(pdf.getPageCount(), 1);
    assert.deepEqual(await stored(page), before);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.setViewportSize({ width: 390, height: 844 });
    await menu(page, 'Export', 'Actual-size PDF');
    await dialog.waitFor();
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'actual-size print dialog mobile');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    assert.deepEqual(await stored(page), before);
    const { setPanelPattern } = await import('../../.build/editor/edit-model.mjs');
    const { diagonalBands } = await import('../../.build/editor/editor/panel-pattern-presets.mjs');
    const decorated = setPanelPattern(before, diagonalBands());
    await page.locator('#file').setInputFiles({
      name: 'decorated.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(decorated)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await menu(page, 'Export', 'Actual-size PDF');
    await dialog.waitFor();
    await dialog.locator('#print-kind').selectOption('artwork');
    await dialog.locator('#print-mode').selectOption('single');
    await dialog.locator('#print-paper').selectOption('18x24');
    await dialog.locator('#print-orientation').selectOption('landscape');
    assert.match(await dialog.locator('#print-summary').innerText(), /150 ppi output/);
    const art = page.waitForEvent('download');
    await dialog.locator('#print-download').click();
    const artwork = await art;
    assert.match(artwork.suggestedFilename(), /actual-size-artwork.pdf$/);
    const artDoc = await PDFDocument.load(await readFile(await artwork.path()));
    assert.equal(artDoc.getPageCount(), 1);
    assert.deepEqual(artDoc.getPage(0).getSize(), { width: 1728, height: 1296 });
    assert.match(artDoc.getTitle() ?? '', /actual-size artwork/);
    assert.deepEqual(
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'))),
      ),
      decorated,
    );
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('local project library saves immutable revisions and recovers the outgoing draft before opening', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    await change(page, 'width', 20);
    const original = await stored(page);
    const dialog = page.locator('#project-library-dialog');
    await menu(page, 'File', 'Projects');
    await dialog.waitFor({ timeout: 4000 });
    assert.ok(await dialog.locator('#library-open').isHidden());
    await dialog.locator('#library-project-name').fill('Controller A');
    await dialog.locator('#library-revision-name').fill('Baseline');
    await dialog.locator('#library-create').click();
    await dialog.locator('#library-status').getByText(/saved/i).waitFor();
    const project = await dialog.locator('#library-project').inputValue();
    const revision = await dialog.locator('#library-revision').inputValue();
    assert.ok(project && revision);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await change(page, 'width', 26);
    const revised = await stored(page);
    await menu(page, 'File', 'Projects');
    await dialog.waitFor();
    await dialog.locator('#library-project').selectOption(project);
    await dialog.locator('#library-revision-name').fill('Wider');
    await dialog.locator('#library-save-revision').click();
    await dialog.locator('#library-status').getByText(/saved/i).waitFor();
    assert.equal(await dialog.locator('#library-revision option').count(), 2);
    await dialog.locator('#library-revision').selectOption(revision);
    const json = page.waitForEvent('download');
    await dialog.locator('#library-json').click();
    assert.deepEqual(parseDesign(await readFile(await (await json).path(), 'utf8')), original);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await change(page, 'width', 29);
    const unsaved = await stored(page);
    await menu(page, 'File', 'Projects');
    await dialog.waitFor();
    await dialog.locator('#library-project').selectOption(project);
    await dialog.locator('#library-revision').selectOption(revision);
    await dialog.locator('#library-open').click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), original);
    await page.reload();
    await page.locator('.component').first().waitFor();
    await menu(page, 'File', 'Projects');
    await dialog.waitFor();
    await dialog.locator('#library-project').selectOption('recovery');
    assert.ok(await dialog.locator('#library-open').isVisible());
    assert.equal(await dialog.locator('#library-revision option').count(), 1);
    await dialog.locator('#library-open').click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), unsaved);
    await menu(page, 'File', 'Projects');
    await dialog.waitFor();
    await dialog.locator('#library-project').selectOption(project);
    const wider = await dialog
      .locator('#library-revision option')
      .filter({ hasText: 'Wider' })
      .getAttribute('value');
    assert.ok(wider);
    await dialog.locator('#library-revision').selectOption(wider);
    await dialog.locator('#library-project-name').fill('Copy');
    await dialog.locator('#library-duplicate').click();
    await dialog
      .locator('#library-status')
      .getByText(/duplicated/i)
      .waitFor();
    const copied = await dialog.locator('#library-project').inputValue();
    assert.notEqual(copied, project);
    await dialog.locator('#library-open').click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await stored(page), revised);
    await menu(page, 'File', 'Projects');
    await dialog.waitFor();
    await dialog.locator('#library-project').selectOption(copied);
    page.once('dialog', (d) => d.dismiss());
    await dialog.locator('#library-delete-project').click();
    // Reading the autosave token before confirmation is asynchronous.
    await dialog.locator('#library-delete-project:enabled').waitFor();
    assert.equal(
      await dialog.locator('#library-project option[value="' + copied + '"]').count(),
      1,
    );
    page.once('dialog', (d) => d.accept());
    await dialog.locator('#library-delete-project').click();
    await dialog
      .locator('#library-status')
      .getByText(/deleted/i)
      .waitFor();
    assert.equal(
      await dialog.locator('#library-project option[value="' + copied + '"]').count(),
      0,
    );
    assert.deepEqual(await stored(page), revised);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'project library mobile');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('library serializes competing tabs and refuses switching when recovery or draft writes fail', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const a = await context.newPage(),
    b = await context.newPage();
  const library = (p: Page) => p.locator('#project-library-dialog');
  const openLibrary = async (p: Page) => {
    await menu(p, 'File', 'Projects');
    await library(p).waitFor();
  };
  try {
    await a.goto(url);
    await a.locator('.component').first().waitFor();
    await change(a, 'width', 20);
    const baseline = await stored(a);
    await b.goto(url);
    await b.locator('.component').first().waitFor();
    await openLibrary(a);
    await openLibrary(b);
    await library(a).locator('#library-project-name').fill('Original');
    await library(a).locator('#library-create').click();
    await library(a)
      .locator('#library-status')
      .getByText(/Project saved/)
      .waitFor();
    await library(b).locator('#library-project-name').fill('Competing tab');
    await library(b).locator('#library-create').click();
    await library(b)
      .locator('#library-status')
      .getByText(/another tab/i)
      .waitFor();
    assert.equal(await library(b).locator('#library-create').isDisabled(), true);
    await library(b).locator('#library-refresh').click();
    await library(b)
      .locator('#library-status')
      .getByText(/refreshed/i)
      .waitFor();
    assert.equal(await library(b).locator('#library-project option').count(), 1);
    assert.match(await library(b).locator('#library-project option').innerText(), /Original/);
    await library(b).getByRole('button', { name: 'Close', exact: true }).click();
    await library(a).getByRole('button', { name: 'Close', exact: true }).click();
    await change(a, 'width', 28);
    const draft = await stored(a);
    await openLibrary(a);
    await a.evaluate(() => {
      Object.defineProperty(IDBObjectStore.prototype, 'put', {
        configurable: true,
        value: () => {
          throw new DOMException('Test quota failure', 'QuotaExceededError');
        },
      });
    });
    await library(a).locator('#library-open').click();
    await library(a).locator('#library-status').getByText(/quota/i).waitFor();
    assert.deepEqual(await stored(a), draft);
    await library(a).getByRole('button', { name: 'Close', exact: true }).click();
    await a.reload();
    await a.locator('.component').first().waitFor();
    await openLibrary(a);
    assert.equal(await library(a).locator('#library-project option').count(), 1);
    await a.evaluate(() => {
      Object.defineProperty(Storage.prototype, 'setItem', {
        configurable: true,
        value: () => {
          throw new DOMException('Test write failure', 'QuotaExceededError');
        },
      });
    });
    await library(a).locator('#library-open').click();
    await library(a)
      .locator('#library-status')
      .getByText(/Could not save the opened revision/)
      .waitFor();
    assert.deepEqual(await stored(a), draft);
    await library(a).getByRole('button', { name: 'Close', exact: true }).click();
    await a.reload();
    await a.locator('.component').first().waitFor();
    await openLibrary(a);
    assert.equal(await library(a).locator('#library-project option[value="recovery"]').count(), 1);
    await library(a).locator('#library-open').click();
    await library(a).waitFor({ state: 'detached' });
    assert.deepEqual(await stored(a), baseline);
    // The older tab cannot overwrite the active draft by opening a revision
    // against its stale in-memory design.
    await b.reload();
    await b.locator('.component').first().waitFor();
    await openLibrary(b);
    await change(a, 'width', 24);
    const newest = await stored(a);
    await library(b).locator('#library-open').click();
    await library(b)
      .locator('#library-status')
      .getByText(/draft changed/i)
      .waitFor();
    assert.deepEqual(await stored(a), newest);
  } catch (error) {
    await captureFailure([a, b]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('saved image-backed revisions reopen and export verified portable artwork without deleting assets', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const library = page.locator('#project-library-dialog');
  const current = async () =>
    parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
    );
  try {
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    const { default: sharp } = await import('sharp');
    const bytes = await sharp({
      create: { width: 80, height: 40, channels: 4, background: '#228833' },
    })
      .png()
      .toBuffer();
    await tab(page, 'artwork');
    await page.locator('#panel-image').click();
    const image = page.locator('#panel-image-dialog');
    await image.waitFor();
    await image
      .locator('#image-file')
      .setInputFiles({ name: 'local-fixture.png', mimeType: 'image/png', buffer: bytes });
    await image.locator('#image-apply:enabled').waitFor();
    await image.locator('#image-apply').click();
    await image.waitFor({ state: 'detached' });
    const design = await current(),
      ref = required(design.panelImage);
    await menu(page, 'File', 'Projects');
    await library.waitFor();
    await library.locator('#library-project-name').fill('Artwork project');
    await library.locator('#library-create').click();
    await library
      .locator('#library-assets')
      .getByText(/artwork verified/i)
      .waitFor();
    await library.getByRole('button', { name: 'Close', exact: true }).click();
    await menu(page, 'File', 'Reset design');
    const reset = page.locator('#reset-dialog');
    await reset.waitFor();
    await reset.locator('#reset-kind').selectOption('default');
    await reset.locator('#reset-apply').click();
    await reset.waitFor({ state: 'detached' });
    await page.reload();
    await page.locator('.component').first().waitFor();
    await menu(page, 'File', 'Projects');
    await library.waitFor();
    await library
      .locator('#library-assets')
      .getByText(/artwork verified/i)
      .waitFor();
    const pending = page.waitForEvent('download');
    await library.locator('#library-zip').click();
    const archive = await readFile(await (await pending).path());
    const entries = readStoredZip(archive);
    const { createHash } = await import('node:crypto');
    assert.equal(
      createHash('sha256')
        .update(required(entries.get('image-' + ref.id + '.png')))
        .digest('hex'),
      ref.id,
    );
    assert.deepEqual(
      parseDesign(required(entries.get('arcade-controller.json')).toString()),
      design,
    );
    await library.locator('#library-open').click();
    await library.waitFor({ state: 'detached' });
    await page.locator('#layout [data-panel-image] image').waitFor();
    assert.deepEqual(await current(), design);
    await menu(page, 'File', 'Projects');
    await library.waitFor();
    page.once('dialog', (d) => d.accept());
    await library.locator('#library-delete-project').click();
    await library
      .locator('#library-status')
      .getByText(/Project deleted/)
      .waitFor();
    await library.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await page.locator('#layout [data-panel-image] image').waitFor();
    assert.deepEqual(await current(), design);
    const recipient = await browser.newContext();
    try {
      const other = await recipient.newPage();
      await other.goto(url);
      await other.locator('.component').first().waitFor();
      await other.locator('#file').setInputFiles({
        name: 'saved-revision.zip',
        mimeType: 'application/zip',
        buffer: archive,
      });
      await other.locator('#layout [data-panel-image] image').waitFor();
      assert.deepEqual(
        parseDesign(
          required(await other.evaluate(() => localStorage.getItem('arcade-planner/design-v10'))),
        ),
        design,
      );
    } finally {
      await recipient.close();
    }
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('CAD DXF review previews exact contours by depth and downloads a separate measured package', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const { dxfExample } = await import('../dxf-fixture.mts');
  const { buildDxfPackage } = await import('../../.build/editor/editor/dxf-model.mjs');
  const design = dxfExample();
  const dialog = page.locator('#dxf-dialog');
  try {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(new URL(r.url()).pathname));
    await page.goto(url);
    await page.locator('.component').first().waitFor();
    assert.ok(!requests.some((p) => p.includes('dxf-model.mjs') || p.includes('dxf-dialog.mjs')));
    await page.locator('#file').setInputFiles({
      name: 'asymmetric.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(design)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const saved = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v11'))),
      );
    assert.deepEqual(await saved(), design);
    await menu(page, 'Export', 'CAD DXF');
    await dialog.waitFor();
    assert.ok(requests.includes('/editor/dxf-model.mjs'));
    assert.equal(await dialog.locator('#dxf-download').isDisabled(), true);
    await dialog.locator('#dxf-units').selectOption('mm');
    assert.match(await dialog.locator('#dxf-summary').innerText(), /3 DXF files/);
    assert.match(await dialog.locator('#dxf-evidence').innerText(), /Unknown bore/);
    assert.equal(await dialog.locator('#dxf-preview [data-layer]').count(), 5);
    assert.equal(await dialog.locator('#dxf-preview [data-layer="BLIND_POCKETS"]').count(), 0);
    assert.equal(await dialog.locator('#dxf-preview [data-layer="PRIMARY_OPENINGS"]').count(), 2);
    await dialog.locator('#dxf-file').selectOption('blind-02-mm.dxf');
    assert.match(await dialog.locator('#dxf-detail').innerText(), /6.35 mm.*12.7 mm/);
    assert.equal(await dialog.locator('#dxf-preview [data-layer]').count(), 2);
    assert.equal(await dialog.locator('#dxf-preview [data-layer="BLIND_POCKETS"]').count(), 1);
    assert.equal(await dialog.locator('#dxf-preview [data-layer="PANEL_OUTLINE"]').count(), 0);
    assert.equal(await dialog.locator('#dxf-download').isDisabled(), true);
    await dialog.locator('#dxf-reviewed').check();
    assert.equal(await dialog.locator('#dxf-download').isEnabled(), true);
    await dialog.locator('#dxf-units').selectOption('in');
    assert.equal(await dialog.locator('#dxf-reviewed').isChecked(), false);
    assert.equal(await dialog.locator('#dxf-download').isDisabled(), true);
    await dialog.locator('#dxf-units').selectOption('mm');
    await dialog.locator('#dxf-reviewed').check();
    const pending = page.waitForEvent('download');
    await dialog.locator('#dxf-download').click();
    const download = await pending;
    assert.match(download.suggestedFilename(), /-cad-mm.zip$/);
    const entries = readStoredZip(await readFile(await download.path()));
    const expected = buildDxfPackage(design, 'mm');
    assert.deepEqual(
      [...entries.keys()].sort(),
      ['design.json', 'operations.json', ...expected.files.map((f) => f.name)].sort(),
    );
    assert.deepEqual(parseDesign(required(entries.get('design.json')).toString()), design);
    assert.deepEqual(
      JSON.parse(required(entries.get('operations.json')).toString()),
      expected.schedule,
    );
    for (const f of expected.files)
      assert.equal(required(entries.get(f.name)).toString(), f.content);
    assert.deepEqual(await saved(), design);
    assert.ok(!requests.includes('/vendor/pdf-lib.min.js'));
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.setViewportSize({ width: 390, height: 844 });
    await menu(page, 'Export', 'CAD DXF');
    await dialog.waitFor();
    await assertDialogFits(dialog);
    await checkAccessibility(page, 'CAD DXF preview mobile');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const bad = normalizeDesign({
      ...design,
      parts: [{ ...required(design.parts[0]), x: 0.1 }],
      groups: [],
      pockets: [],
    });
    await page.locator('#file').setInputFiles({
      name: 'conflict.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(bad)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await menu(page, 'Export', 'CAD DXF');
    await dialog.waitFor();
    assert.match(await dialog.locator('#dxf-summary').innerText(), /outline/);
    assert.equal(await dialog.locator('#dxf-download').isDisabled(), true);
    assert.equal(await dialog.locator('#dxf-reviewed').isDisabled(), true);
    assert.deepEqual(await saved(), bad);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const many = normalizeDesign({
      ...design,
      panel: { ...design.panel, width: 40, depth: 30 },
      parts: [],
      groups: [],
      pockets: Array.from({ length: 30 }, (_, i) => ({
        id: 'p-' + i,
        label: 'Pocket ' + i,
        x: 3 + Math.floor(i / 6) * 6,
        y: 3 + (i % 6) * 4,
        width: 1,
        height: 1,
        radius: 0.1,
        depth: 0.01 * (i + 1),
      })),
    });
    assert.equal(buildDxfPackage(many, 'in').files.length, 31);
    await page.locator('#file').setInputFiles({
      name: 'many-depths.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(many)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    await menu(page, 'Export', 'CAD DXF');
    await dialog.waitFor();
    assert.match(
      await dialog.locator('#dxf-summary').innerText(),
      /Too many distinct blind depths/,
    );
    assert.equal(await dialog.locator('#dxf-download').isDisabled(), true);
    assert.deepEqual(await saved(), many);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

async function desktopPage(width = 1440) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.locator('#desk').waitFor();
  await view(page, '2d');
  return page;
}
void test('desktop picker shows each signature palette, supports typing and leaves the design alone', async () => {
  const page = await desktopPage();
  try {
    await page.click('#tab-panel');
    const trigger = page.locator('#palette-button');
    const list = page.locator('#palette-list');
    const rows = list.getByRole('option');
    const current = page.locator('html');
    const initial = await current.getAttribute('data-palette');
    await trigger.click();
    await rows.first().waitFor();
    await checkAccessibility(page, 'open palette list');
    assert.equal(await list.getByRole('group', { name: 'Nintendo', exact: true }).count(), 1);
    assert.deepEqual(
      await rows.evaluateAll((options) =>
        options.map((option) => [
          option.textContent,
          Array.from(
            option.querySelectorAll('i'),
            (square) => getComputedStyle(square).backgroundColor,
          ),
        ]),
      ),
      palettes.map((p) => [
        p.name,
        p.pop.map(({ hex }) => {
          const rgb = Buffer.from(hex.slice(1), 'hex');
          return 'rgb(' + rgb.join(', ') + ')';
        }),
      ]),
    );
    assert.equal(await list.locator('[aria-selected=true]').innerText(), await trigger.innerText());
    await page.keyboard.press('Home');
    assert.equal(await list.locator(':focus').innerText(), 'NES');
    await page.keyboard.press('ArrowDown');
    assert.equal(await list.locator(':focus').innerText(), 'SNES');
    await page.keyboard.press('Escape');
    assert.equal(await current.getAttribute('data-palette'), initial);
    assert.ok(await trigger.evaluate((e) => e === document.activeElement));
    await trigger.press('Enter');
    await rows.first().waitFor();
    await page.keyboard.type('game boy a');
    assert.equal(await list.locator(':focus').innerText(), 'Game Boy Advance');
    await page.keyboard.press('Enter');
    assert.equal(await trigger.innerText(), 'Game Boy Advance');
    assert.equal(await trigger.locator('i').count(), 4);
    await trigger.click();
    await rows.first().waitFor();
    await list.getByRole('option', { name: 'NES', exact: true }).locator('i').first().click();
    assert.equal(await current.getAttribute('data-palette'), 'nessy');
    assert.deepEqual(
      await trigger
        .locator('i')
        .evaluateAll((squares) => squares.map((s) => getComputedStyle(s).backgroundColor)),
      ['rgb(230, 0, 18)', 'rgb(17, 17, 17)', 'rgb(118, 118, 118)', 'rgb(200, 200, 194)'],
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
    await page.reload();
    await page.click('#tab-panel');
    assert.equal(await trigger.innerText(), 'NES');
  } finally {
    await page.context().close();
  }
});

void test('palette list fits touch screens and the native selector survives an unavailable picker', async () => {
  const context = await browser.newContext({
    ...touchContext,
    viewport: { width: 320, height: 640 },
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(url + '/?workspace=desktop');
    await page.tap('#tab-panel');
    await page.tap('#palette-button');
    const list = page.locator('#palette-list');
    const nes = list.getByRole('option', { name: 'NES', exact: true });
    await nes.waitFor();
    const box = required(await list.boundingBox());
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 640);
    assert.ok(await list.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await nes.tap();
    assert.equal(await page.locator('#palette-button').innerText(), 'NES');
    const build = required(await page.locator('#build-id').boundingBox());
    assert.ok(build.x >= 0 && build.x + build.width <= 320 && build.y + build.height <= 640);
    await page.route('**/palette-picker.mjs', (route) => route.abort());
    await page.goto(url);
    await page.tap('#tab-panel');
    await page.tap('#palette-button');
    await tab(page, 'panel');
    await page.locator('#theme-palette').selectOption('cps2');
    assert.equal(await page.locator('html').getAttribute('data-palette'), 'cps2');
  } finally {
    await context.close();
  }
});

void test('desktop console preset squares copy the displayed color and offer manual copy when blocked', async () => {
  const page = await desktopPage();
  try {
    await page.click('#menu-Arrange');
    await page.getByRole('button', { name: 'Console presets…', exact: true }).click();
    const dialog = page.locator('#console-preset-dialog');
    await dialog.locator('#console-platform').selectOption('switch2');
    const mapping = dialog.locator('[data-console-mapping]');
    const squares = mapping.getByRole('button');
    const codes = await mapping.locator('code').allTextContents();
    assert.equal(
      await dialog.locator('summary').textContent(),
      'Review action-button color assignments',
    );
    assert.deepEqual(codes, [
      '#303840',
      '#303840',
      '#17191c',
      '#17191c',
      '#303840',
      '#303840',
      '#303d51',
      '#303d51',
    ]);
    assert.deepEqual(
      await squares.evaluateAll((els) =>
        els.map((e) => getComputedStyle(e).getPropertyValue('--swatch').trim()),
      ),
      codes,
    );
    await page.setViewportSize({ width: 320, height: 660 });
    await assertDialogFits(dialog);
    // Keep automated runs off the developer's system clipboard.
    await page.evaluate(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (value: string) => {
            copied = value;
            return Promise.resolve();
          },
          readText: () => Promise.resolve(copied),
        },
      });
    });
    await mapping.getByRole('button', { name: 'Copy #303840 for Slot 1: Y' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '#303840');
    assert.match(await dialog.locator('details [role=status]').innerText(), /Copied #303840/);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
    });
    await squares.last().press('Enter');
    assert.match(
      await dialog.locator('details [role=status]').innerText(),
      /Clipboard unavailable/,
    );
    assert.equal(await page.evaluate(() => window.getSelection()?.toString()), '#303d51');
    await dialog.locator('#console-colors').uncheck();
    assert.equal(await dialog.locator('summary').textContent(), 'Review action-button assignments');
    assert.equal(await mapping.locator('button, code').count(), 0);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')), null);
  } finally {
    await page.context().close();
  }
});

void test('desktop title bar stays visible above long dialogs and both close controls work', async () => {
  const page = await desktopPage(320);
  try {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const id of ['shortcuts-dialog', 'aboutdesk']) {
      const dialog = page.locator('#' + id);
      const body = dialog.locator('.dialog-body');
      const dismiss = dialog.getByRole('button', { name: 'Close dialog', exact: true });
      const close = dialog.getByRole('button', { name: 'Close', exact: true });
      for (const action of [dismiss, close]) {
        if (id === 'shortcuts-dialog') await page.click('#d-help');
        else {
          await page.click('#menu-Help');
          await page.locator('#flyout').getByText('About Arcade Builders').click();
        }
        await dialog.waitFor();
        await assertDialogFits(dialog);
        assert.equal(await body.evaluate((e) => e.scrollTop), 0);
        if (id === 'aboutdesk')
          await body
            .locator('details')
            .last()
            .evaluate((e) => e.setAttribute('open', ''));
        const before = required(await dismiss.boundingBox());
        const frame = required(await dialog.boundingBox());
        assert.ok(before.x + before.width > frame.x + frame.width - 26 && before.y < frame.y + 36);
        assert.ok(
          await body.evaluate((e) => {
            e.scrollTop = e.scrollHeight;
            return e.scrollTop > 0;
          }),
        );
        assert.deepEqual(await dismiss.boundingBox(), before);
        assert.ok(await dialog.evaluate((e) => e.scrollHeight <= e.clientHeight + 1));
        await action.click();
        await dialog.waitFor({ state: 'hidden' });
      }
    }
  } finally {
    await page.context().close();
  }
});

void test('desktop shows individual keys in command menus, tooltips, hints and shortcut help', async () => {
  const page = await desktopPage();
  try {
    const caps = (selector: string) => page.locator(selector).locator('kbd').allTextContents();
    const save = ['Ctrl', '⌘ Command', 'S'];
    assert.deepEqual(await caps('#hint'), ['Shift', '←', '↑', '↓', '→']);
    await page.hover('#d-multi');
    const tip = page.locator('#tool-shortcut');
    await tip.waitFor();
    assert.deepEqual(await caps('#tool-shortcut'), ['Shift']);
    assert.equal(await tip.locator('.key-combo').textContent(), 'Shift + click');
    await page.keyboard.press('Escape');
    assert.ok(await tip.isHidden());
    await page.click('#d-measure');
    assert.deepEqual(await caps('#hint'), ['Esc']);
    await page.keyboard.press('Escape');
    await page.locator('[data-id="b1"]').click();
    await page.locator('[data-id="b2"]').click({ modifiers: ['Shift'] });
    assert.deepEqual(await caps('#pick-help'), ['Shift']);
    await page.keyboard.press('Escape');

    for (const menu of ['File', 'Export']) {
      await page.click('#menu-' + menu);
      const item = page.locator('#flyout button').filter({ hasText: 'Save JSON' });
      assert.deepEqual(await item.locator('kbd').allTextContents(), save);
      assert.equal(await item.locator('.key-combo').textContent(), 'Ctrl / ⌘ Command + S');
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 320, height: 660 });
    await page.click('#menu-Edit');
    assert.deepEqual(
      await page
        .locator('#flyout button')
        .filter({ hasText: 'Redo' })
        .locator('kbd')
        .allTextContents(),
      ['Ctrl', '⌘ Command', 'Shift', 'Z'],
    );
    assert.ok(await page.locator('#flyout').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await page.keyboard.press('Escape');
    await page.click('#d-mode');
    await page.click('#d-help');
    const dialog = page.locator('#shortcuts-dialog');
    await dialog.waitFor();
    assert.deepEqual(await caps('#shortcuts-dialog dl > div:first-child dd'), save);
    await assertDialogFits(dialog);
    assert.equal(
      await dialog
        .locator('kbd')
        .first()
        .evaluate((e) => getComputedStyle(e).borderBottomWidth),
      '2px',
    );
    await checkAccessibility(page, 'Desktop keyboard help');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.ok(await page.locator('#d-help').evaluate((e) => e === document.activeElement));
  } finally {
    await page.context().close();
  }
});

void test('desktop workspace keeps the loaded panel, ruler order, measured edits and exports', async () => {
  const page = await desktopPage();
  try {
    const data = await readFile('examples/ps5-two-player.json', 'utf8');
    const example = parseDesign(data);
    await page.locator('#file').setInputFiles('examples/ps5-two-player.json');
    await page.locator('[data-id="p1-square"]').waitFor();
    const saved = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    const original = await saved();
    assert.deepEqual(parseDesign(required(original)), example);
    await page.click('#d-guides');
    async function checkDimensions(width: string, depth: string) {
      // ResizeObserver replaces the ticks. Read every bound in one frame after
      // layout so a resize cannot detach a label or mix two viewport sizes.
      const { panel, w, h, horizontal, vertical } = await page.locator('#layout').evaluate(
        async (svg, labels) => {
          await document.fonts.ready;
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          function bounds(node: Element | null | undefined) {
            if (!node) throw Error('Missing dimension, ruler or panel');
            const { top, right, bottom, left } = node.getBoundingClientRect();
            if (right <= left || bottom <= top) throw Error('Empty bounds for ' + node.textContent);
            return { top, right, bottom, left };
          }
          const dimensions = Array.from(svg.querySelectorAll('[data-dimensions] text'));
          return {
            panel: bounds(svg.querySelector('[data-panel-edge]')),
            w: bounds(dimensions.find((e) => e.textContent === labels.width)),
            h: bounds(dimensions.find((e) => e.textContent === labels.depth)),
            horizontal: Array.from(svg.querySelectorAll('[data-axis=x] text'), bounds),
            vertical: Array.from(svg.querySelectorAll('[data-axis=y] text'), bounds),
          };
        },
        { width, depth },
      );
      assert.ok(horizontal.length > 1 && vertical.length > 1);
      for (const tick of horizontal)
        assert.ok(
          w.bottom <= tick.top && tick.bottom <= panel.top,
          JSON.stringify({ w, tick, panel }),
        );
      for (const tick of vertical)
        assert.ok(
          h.right <= tick.left && tick.right <= panel.left,
          JSON.stringify({ h, tick, panel }),
        );
    }
    await checkDimensions('35 in', '11 in');
    await studioChoice(page, 'Millimeters');
    await checkDimensions('889 mm', '279.4 mm');
    await page.click('#d-measure');
    for (const id of ['p1-stick', 'p2-stick']) await page.locator('[data-id="' + id + '"]').click();
    assert.match(await page.innerText('#readout'), /444\.5 mm/);
    await page.keyboard.press('Escape');
    await page.click('#zoom-in');
    await page.click('#fit-view');
    await studioChoice(page, 'Inches');
    await page.setViewportSize({ width: 1080, height: 768 });
    await checkDimensions('35 in', '11 in');
    assert.equal(await saved(), original);
    await page.click('#tab-panel');
    await page.locator('[data-id="p1-square"]').click();
    assert.equal(await page.locator('#tab-selected').getAttribute('aria-selected'), 'true');
    await change(page, 'part-x', 10.1);
    assert.equal(component(parseDesign(required(await saved())), 'p1-square').x, 10.1);
    await page.click('#undo');
    assert.equal(await saved(), original);
    await page.click('#menu-File');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#flyout').getByText('Save JSON').click(),
    ]);
    assert.deepEqual(parseDesign(await readFile(await download.path(), 'utf8')), example);
    await page.reload();
    await page.locator('#desk').waitFor();
    assert.equal(await page.locator('#layout .component').count(), 32);
    assert.equal(await saved(), original);
  } finally {
    await page.context().close();
  }
});
void test('desktop rulers follow both panel edges through fractional zoom, maximum zoom and pan', async () => {
  const page = await desktopPage();
  try {
    await page.locator('#file').setInputFiles('examples/ps5-two-player.json');
    await page.locator('[data-id="p1-square"]').waitFor();
    await page.click('#d-guides');
    const svg = page.locator('#layout');
    async function checkRulers(level: string) {
      assert.equal(await page.innerText('#zoom-level'), level);
      const bounds = await svg.evaluate((drawing) => {
        // Screen rectangles can round SVG positions before magnification. Project
        // the SVG geometry directly, accounting for the panel's painted outline.
        function box(selector: string) {
          const node = drawing.querySelector<SVGGraphicsElement>(selector);
          const matrix = node?.getScreenCTM();
          if (!node || !matrix) throw Error('Missing ' + selector);
          const { x, y, width, height } = node.getBBox();
          const start = new DOMPoint(x, y).matrixTransform(matrix);
          const end = new DOMPoint(x + width, y + height).matrixTransform(matrix);
          const border = (Number(node.getAttribute('stroke-width')) * matrix.a) / 2;
          return { top: start.y, left: start.x, right: end.x, bottom: end.y, border };
        }
        return {
          panel: box('[data-panel-edge]'),
          horizontal: box('[data-axis=x]'),
          vertical: box('[data-axis=y]'),
        };
      });
      const { panel, horizontal, vertical } = bounds;
      assert.ok(
        horizontal.bottom < panel.top - panel.border && vertical.right < panel.left - panel.border,
        JSON.stringify(bounds),
      );
      // The complete scales should move with the drawing, including clipped ticks.
      assert.ok(horizontal.left <= panel.left && horizontal.right >= panel.right);
      assert.ok(vertical.top <= panel.top && vertical.bottom >= panel.bottom);
      return panel;
    }
    await checkRulers('100%');
    const area = required(await svg.boundingBox());
    await svg.dispatchEvent('wheel', {
      deltaY: -100,
      clientX: area.x + area.width / 2,
      clientY: area.y + area.height / 2,
    });
    await checkRulers('124%');
    await page.click('#zoom-in');
    await page.click('#zoom-in');
    const before = await checkRulers('400%');
    for (const direction of ['Pan left', 'Pan up']) {
      await page.click('#menu-View');
      await page.locator('#flyout').getByText(direction, { exact: true }).click();
    }
    const after = await checkRulers('400%');
    assert.ok(after.left > before.left && after.top > before.top);
    await page.click('#fit-view');
    await checkRulers('100%');
  } finally {
    await page.context().close();
  }
});
void test('desktop workspace supports keyboard menus, narrow screens and fixed brand contrast', async () => {
  const page = await desktopPage(390);
  try {
    const logo = page.locator('.topline img');
    assert.ok(await logo.isVisible());
    const bar = page.locator('.topline');
    const color = () => bar.evaluate((e) => getComputedStyle(e).backgroundColor);
    const dark = await color();
    await page.click('#d-mode');
    assert.equal(await color(), dark);
    const github = page.locator('#github-link');
    assert.equal(await github.getAttribute('href'), 'https://github.com/zevarix/arcade-builders');
    assert.equal(await github.getAttribute('target'), '_blank');
    assert.ok(await github.isVisible());
    await page.focus('#menu-Help');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.equal(
      await page.locator('.about-header').evaluate((e) => getComputedStyle(e).backgroundColor),
      dark,
    );
    assert.deepEqual(await page.locator('#aboutdesk kbd').allTextContents(), [
      'V',
      'M',
      'F2',
      '←',
      '→',
    ]);
    await page.keyboard.press('Escape');
    await page.click('#tab-panel');
    await page.keyboard.press('ArrowRight');
    assert.ok(await page.locator('#part-list').isVisible());
    await page.click('#d-inspector');
    assert.ok(await page.locator('#dock').isHidden());
    await page.click('#d-inspector');
    assert.ok(
      await page.evaluate(
        () =>
          document.body.scrollWidth === innerWidth && document.body.scrollHeight === innerHeight,
      ),
    );
    await checkAccessibility(page, 'Desktop workspace narrow');
  } finally {
    await page.context().close();
  }
});

void test('desktop workspace keeps drafts across reloads and temporary picks out of saved designs', async () => {
  const { page, errors } = await open();
  try {
    page.setDefaultTimeout(5000);
    await change(page, 'width', 20);
    const draft = await stored(page);
    await page.reload();
    await page.locator('#desk').waitFor();
    await page.locator('#model-stage').waitFor();
    await view(page, '2d');
    assert.deepEqual(await stored(page), draft);
    const rings = page.locator('#layout .component[data-selected="true"] .selection');
    const checkRings = async (count: number) => {
      assert.equal(await rings.count(), count);
      assert.ok(
        await rings.evaluateAll((elements) =>
          elements.every((ring) => {
            const style = getComputedStyle(ring);
            return style.strokeDasharray !== 'none' && style.vectorEffect === 'non-scaling-stroke';
          }),
        ),
      );
    };
    await page.locator('[data-id="b1"]').click();
    await checkRings(1);
    await page.click('#d-multi');
    await page.locator('[data-id="b2"]').click();
    assert.equal(await page.innerText('#picked-count'), '2 selected');
    assert.equal(await page.locator('#d-group').isEnabled(), true);
    await checkRings(2);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#d-select').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await stored(page), draft);
    await page.locator('[data-id="b2"]').click();
    await change(page, 'part-name', 'Second action');
    const edited = await stored(page);
    assert.equal(component(edited, 'b2').label, 'Second action');
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.ok(await page.locator('#desk').isVisible());
    assert.deepEqual(await stored(page), edited);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
void test('the canonical address and previous workspace links all load the same editor', async () => {
  const page = await browser.newPage();
  try {
    for (const suffix of ['/', '/?workspace=desktop', '/?workspace=classic']) {
      await page.goto(url + suffix);
      await page.locator('#desk').waitFor();
      assert.equal(await page.locator('#layout .component').count(), 9);
      assert.equal(await page.locator('#layout [data-panel-artwork]').count(), 1);
      assert.match((await page.locator('[data-id=b1]').getAttribute('aria-label')) ?? '', /LP/);
      await page.locator('#menus').getByText('View', { exact: true }).click();
      assert.doesNotMatch(await page.locator('#flyout').innerText(), /Classic workspace/);
    }
  } finally {
    await page.close();
  }
});
void test('Crown 203 variants preserve unknown holes and warn before applying Cherry dimensions', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await studioChoice(page, 'Millimeters');
    await chooseControl(page, 'b1');
    await change(page, 'part-hole', 29);
    const original = await stored(page);
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
    const select = page.locator('#hardware-profile');
    await select.selectOption('crown-cwb-203-a');
    const hole = page.locator('#hardware-hole-preview');
    assert.match(await hole.innerText(), /29 mm.*retained.*Opening unknown/);
    await select.selectOption('crown-cwb-203-c');
    assert.match(await hole.innerText(), /27\.5 mm nominal hole/);
    for (const id of ['crown-sdb-203-30', 'crown-sdb-203c-30']) {
      await select.selectOption(id);
      assert.match(await hole.innerText(), /30 mm nominal hole/);
      assert.match(
        await page.locator('#hardware-evidence-note').innerText(),
        /threaded or snap-in/,
      );
      assert.match(await page.locator('#hardware-unresolved').innerText(), /10 mm.*16 mm/);
      assert.equal(
        await page.locator('#hardware-source').getAttribute('href'),
        'https://arcade.builders/docs/reference/sources/#crown-203-drawings',
      );
    }
    assert.deepEqual(await stored(page), original);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertDialogFits(page.locator('#hardware-dialog'));
    await page.locator('#hardware-apply').click();
    assert.deepEqual(component(await stored(page), 'b1'), {
      ...component(original, 'b1'),
      hole: 30 / 25.4,
      diameter: 33 / 25.4,
      hardwareProfileId: 'crown-sdb-203c-30',
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), original);
  } finally {
    await context.close();
  }
});
void test('2D drag interrupts roll back cleanly, recover from lost release, and ignore non-primary pointers', async () => {
  const { page, errors } = await open();
  try {
    const svg = page.locator('#layout');
    const saved = () =>
      page.evaluate(
        () =>
          localStorage.getItem('arcade-planner/design-v7') ??
          localStorage.getItem('arcade-planner/design-v1'),
      );
    const b2X = () =>
      page.evaluate(() => {
        const transform = document.querySelector('[data-id="b2"]')?.getAttribute('transform') ?? '';
        return Number(/translate\(([\d.-]+)/.exec(transform)?.[1] ?? NaN);
      });
    const startX = await b2X();
    assert.equal(await saved(), null);
    const dragB2 = async () => {
      const box = await page.locator('[data-id="b2"] circle').first().boundingBox();
      assert.ok(box);
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await svg.evaluate((el) =>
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
      await page.mouse.move(x + 48, y + 20, { steps: 5 });
      return Number(await svg.getAttribute('data-test-pointer'));
    };
    for (const interrupt of ['Escape', 'pointercancel', 'blur'] as const) {
      await dragB2();
      assert.notEqual(await b2X(), startX);
      assert.equal(await saved(), null);
      if (interrupt === 'Escape') await page.keyboard.press('Escape');
      else if (interrupt === 'blur')
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      else
        await svg.dispatchEvent('pointercancel', {
          pointerId: Number(await svg.getAttribute('data-test-pointer')),
        });
      await page.mouse.up();
      assert.equal(await b2X(), startX, interrupt + ' should restore position');
      assert.equal(await saved(), null, interrupt + ' should not save');
      assert.equal(await page.locator('#undo').isDisabled(), true, interrupt + ' has no history');
    }
    // Lost mouseup: moving with buttons === 0 must end drag so the next click selects stick.
    const lostId = await dragB2();
    assert.notEqual(await b2X(), startX);
    await svg.dispatchEvent('pointermove', {
      pointerId: lostId,
      pointerType: 'mouse',
      buttons: 0,
    });
    await page.mouse.up();
    await page.locator('[data-id="stick"]').click();
    assert.equal(await page.locator('[data-id="stick"]').getAttribute('data-selected'), 'true');
    await page.locator('#undo').click();
    assert.equal(await b2X(), startX);
    // Non-primary touch pointer must not start a 2D component drag.
    const b2Box = await page.locator('[data-id="b2"] circle').first().boundingBox();
    assert.ok(b2Box);
    const nx = b2Box.x + b2Box.width / 2,
      ny = b2Box.y + b2Box.height / 2;
    await page.locator('[data-id="b2"] circle').first().dispatchEvent('pointerdown', {
      pointerId: 99,
      pointerType: 'touch',
      isPrimary: false,
      button: 0,
      buttons: 1,
      clientX: nx,
      clientY: ny,
    });
    await svg.dispatchEvent('pointermove', {
      pointerId: 99,
      pointerType: 'touch',
      isPrimary: false,
      buttons: 1,
      clientX: nx + 60,
      clientY: ny + 20,
    });
    await svg.dispatchEvent('pointerup', {
      pointerId: 99,
      pointerType: 'touch',
      isPrimary: false,
      button: 0,
      buttons: 0,
      clientX: nx + 60,
      clientY: ny + 20,
    });
    assert.equal(await b2X(), startX);
    // Coalesced ResizeObserver sweep across responsive breakpoints with guides enabled.
    await page.click('#d-guides');
    for (const [width, height] of [
      [850, 900],
      [780, 900],
      [500, 844],
      [390, 844],
      [1440, 1000],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () =>
          new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});
void test('viewport pan interrupts roll back and touch pan mode preserves native button activation', async () => {
  const { page, errors } = await open();
  try {
    const svg = page.locator('#layout');
    await page.locator('#zoom-in').click();
    await page.locator('#d-pan').click();
    const origin = await svg.getAttribute('viewBox');
    const dragPan = async () => {
      const box = await svg.boundingBox();
      assert.ok(box);
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await svg.evaluate(() =>
        document.addEventListener(
          'pointerdown',
          (e) =>
            document
              .getElementById('layout')
              ?.setAttribute(
                'data-test-pan-pointer',
                String(e instanceof PointerEvent ? e.pointerId : -1),
              ),
          { once: true, capture: true },
        ),
      );
      await page.mouse.down();
      await page.mouse.move(x - 60, y - 30, { steps: 4 });
      return Number(await svg.getAttribute('data-test-pan-pointer'));
    };
    for (const interrupt of ['Escape', 'pointercancel'] as const) {
      await dragPan();
      assert.notEqual(await svg.getAttribute('viewBox'), origin);
      if (interrupt === 'Escape') await page.keyboard.press('Escape');
      else
        await svg.dispatchEvent('pointercancel', {
          pointerId: Number(await svg.getAttribute('data-test-pan-pointer')),
        });
      await page.mouse.up();
      assert.equal(await svg.getAttribute('viewBox'), origin, interrupt + ' restores pan viewBox');
    }
    // Lost mouseup during pan must end the gesture cleanly.
    const lostId = await dragPan();
    const panned = await svg.getAttribute('viewBox');
    assert.notEqual(panned, origin);
    await svg.dispatchEvent('pointermove', {
      pointerId: lostId,
      pointerType: 'mouse',
      buttons: 0,
    });
    await page.mouse.up();
    await page.mouse.move(400, 400);
    assert.equal(await svg.getAttribute('viewBox'), panned);
    await page.locator('#fit-view').click();
    assert.equal(await page.locator('#d-pan').isDisabled(), true);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
  // Touch context: verify existing direction-button path, native scrolling preservation,
  // and repeated native button activation without reload.
  const context = await browser.newContext(touchContext);
  const touchPage = await context.newPage();
  const touchErrors: string[] = [];
  touchPage.on('pageerror', (e) => touchErrors.push(e.message));
  try {
    await touchPage.goto(url);
    await view(touchPage, '2d');
    await touchPage.locator('.component').first().waitFor();
    const saved = () =>
      touchPage.evaluate(
        () =>
          localStorage.getItem('arcade-planner/design-v7') ??
          localStorage.getItem('arcade-planner/design-v1'),
      );
    for (let round = 0; round < 3; round++) {
      await touchPage.locator('#zoom-in').tap();
      // Outside Pan, the canvas must still allow the browser to scroll.
      // gesture.browser.test.mts exercises real touch capture in Pan.
      assert.equal(await touchPage.locator('#d-pan').getAttribute('aria-pressed'), 'false');
      const prevented = await touchPage.evaluate(() => {
        const target = document.querySelector('#layout');
        if (!target) return true;
        const r = target.getBoundingClientRect();
        const ev = new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 50,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        });
        target.dispatchEvent(ev);
        return ev.defaultPrevented;
      });
      assert.equal(prevented, false, 'the canvas must allow native scrolling outside Pan');
      await touchPage.locator('#d-pan').tap();
      assert.equal(await touchPage.locator('#d-pan').getAttribute('aria-pressed'), 'true');
      const zoomed = await touchPage.locator('#layout').getAttribute('viewBox');
      await menu(touchPage, 'View', 'Pan right');
      assert.notEqual(await touchPage.locator('#layout').getAttribute('viewBox'), zoomed);
      await touchPage.locator('#fit-view').tap();
      assert.equal(await touchPage.locator('#d-pan').isDisabled(), true);
      assert.equal(await saved(), null, 'panning never mutates design storage');
    }
    assert.deepEqual(touchErrors, []);
  } catch (error) {
    await captureFailure([touchPage]);
    throw error;
  } finally {
    await context.close();
  }
});
void test('rapid consecutive 3D drags commit every step without losing updates', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(url);
    await page.locator('#model-stage').waitFor();
    await page.locator('#model-move').click();
    await page.locator('#snap').selectOption('0');
    const control = page.locator('[data-control="b4"]');
    const cap = page.locator('#model-stage [data-raised="b4"]');
    await cap.click();
    const start = await control.getAttribute('transform');
    const drags = 12;
    for (let i = 0; i < drags; i++) {
      const box = await page.evaluate(() => {
        const el = document.querySelector('#model-stage [data-raised="b4"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      assert.ok(box && box.width > 0 && box.height > 0, 'expected b4 cap box on drag ' + i);
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      const dx = i % 2 === 0 ? 18 : -18;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y, { steps: 3 });
      await page.mouse.up();
    }
    let undos = 0;
    while (!(await page.locator('#undo').isDisabled()) && undos <= drags + 2) {
      await page.locator('#undo').click();
      undos++;
    }
    assert.equal(undos, drags, 'every rapid drag should commit one undoable edit');
    assert.equal(await control.getAttribute('transform'), start);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await page.close();
  }
});

void test('studio dropdowns share Orbit styling across Snap, views and dialog choices', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(url);
    await page.locator('#model-move').click();
    const snap = page.locator('#snap'),
      list = page.locator('#studio-options');
    const surface = (locator: Locator) =>
      locator.evaluate((el) => {
        const css = getComputedStyle(el);
        return [css.backgroundColor, css.borderColor, css.borderRadius, css.padding, css.boxShadow];
      });
    await page.locator('#model-face').click();
    const expected = await surface(page.locator('#flyout'));
    await page.keyboard.press('Escape');
    await snap.click();
    assert.deepEqual(await surface(list), expected);
    assert.equal(await list.getByRole('option').count(), 4);
    assert.match(await list.locator('[aria-selected=true]').innerText(), /3.175/);
    await checkAccessibility(page, 'open Snap dropdown');
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.equal(await snap.inputValue(), '.125');
    assert.ok(await snap.evaluate((el) => el === document.activeElement));
    await snap.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await snap.inputValue(), '.25');
    await view(page, '2d');
    await snap.click();
    assert.match(await list.locator('[aria-selected=true]').innerText(), /6.35/);
    await list.getByRole('option', { name: 'Off' }).click();
    assert.equal(await snap.inputValue(), '0');
    await chooseControl(page, 'b1');
    await tab(page, 'selected');
    await page.locator('#hardware-choose').click();
    const select = page.locator('#hardware-profile');
    await select.click();
    assert.deepEqual(await surface(list), expected);
    assert.ok((await list.getByRole('group').count()) > 1);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#hardware-dialog').isVisible());
    await select.click();
    await list
      .getByRole('option', { name: /OBSF-30 ·/ })
      .first()
      .click();
    assert.equal(await select.inputValue(), 'sanwa-obsf-30');
    assert.ok(await page.locator('#hardware-evidence').isVisible());
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('studio dropdowns open within a narrow touch viewport and dismiss outside', async () => {
  const page = await browser.newPage(touchContext);
  page.setDefaultTimeout(5000);
  try {
    await page.goto(url);
    await page.locator('#model-move').tap();
    const snap = page.locator('#snap'),
      list = page.locator('#studio-options');
    await snap.tap();
    await list.waitFor();
    const box = await list.boundingBox();
    assert.ok(
      box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844,
    );
    await list.getByRole('option', { name: 'Off' }).tap();
    assert.equal(await snap.inputValue(), '0');
    await snap.tap();
    await list.waitFor();
    await page.touchscreen.tap(3, 3);
    assert.equal(await list.count(), 0);
  } finally {
    await page.close();
  }
});

void test('Six plus two supports metric offsets, mixed diameters, reversible edits and a narrow preview', async () => {
  const { page, errors } = await open({ width: 390, height: 844 });
  try {
    await menu(page, 'Arrange', 'Console presets');
    await page.locator('#console-mode').selectOption('leverless');
    await page.locator('#leverless-count').selectOption('8');
    await page.locator('#console-arrangement').selectOption('six-plus-two');
    await page.locator('#console-apply').click();
    await page.locator('#console-preset-dialog').waitFor({ state: 'detached' });
    for (const [n, size] of [
      [7, 1.45],
      [8, 1.55],
    ] as const) {
      await chooseControl(page, 'p1-action-' + n);
      await change(page, 'part-diameter', size);
    }
    await studioChoice(page, 'Millimeters');
    const before = await stored(page);
    assert.equal(component(before, 'p1-action-7').diameter, 1.45);
    assert.equal(component(before, 'p1-action-8').diameter, 1.55);
    await tab(page, 'groups');
    await page.locator('#group-list').selectOption('p1-actions');
    await page.locator('#group-layout').click();
    const dialog = page.locator('#layout-dialog'),
      select = page.locator('#layout-preset');
    await select.selectOption('six-plus-two');
    await assertDialogFits(dialog);
    await dialog.getByLabel('Outer X (mm)').fill('0');
    await dialog.getByLabel('Outer Y (mm)').fill('0');
    const apply = page.locator('#layout-apply');
    assert.equal(await apply.isDisabled(), true);
    await select.selectOption('straight');
    assert.equal(await page.locator('#layout-extras').isVisible(), false);
    await select.selectOption('six-plus-two');
    for (const [key, value] of Object.entries({
      horizontal: 38.1,
      vertical: 38.1,
      'outer-x': 114.3,
      'outer-y': 19.05,
      'thumb-x': -12.7,
      'thumb-y': 76.2,
    }))
      await page.locator('#layout-' + key).fill(String(value));
    assert.deepEqual(await stored(page), before);
    await apply.click();
    const d = await stored(page),
      first = component(d, 'p1-action-1');
    for (const [n, x, y] of [
      [7, 4.5, 0.75],
      [8, -0.5, 3],
    ] as const) {
      const b = component(d, 'p1-action-' + n);
      assert.ok(Math.abs(b.x - first.x - x) < 1e-7 && Math.abs(b.y - first.y - y) < 1e-7);
    }
    for (const k of ['left', 'down', 'right', 'up'])
      assert.deepEqual(component(d, 'p1-' + k), component(before, 'p1-' + k));
    await page.locator('#undo').click();
    assert.deepEqual(await stored(page), before);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

void test('OpenStickCommunity board layouts load lazily, preserve independent groups, warn on PCB drift and survive reload', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const requested: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => requested.push(new URL(r.url()).pathname));
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    assert.ok(!requested.some((p) => p.endsWith('/editor/osc-layouts.mjs')));

    await menu(page, 'Arrange', 'Console presets');
    const dialog = page.locator('#console-preset-dialog');
    await dialog.waitFor();
    await page.locator('#console-mode').selectOption('osc');
    await page.locator('#osc-board option[value="open-core0-v2"]').waitFor({ state: 'attached' });
    assert.ok(requested.some((p) => p.endsWith('/editor/osc-layouts.mjs')));
    assert.equal(await page.locator('#osc-board option').count(), 4);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.component').count(), 9);
    assert.equal(
      await page.evaluate(() => localStorage.getItem('arcade-planner/design-v12')),
      null,
    );

    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await page.locator('#console-mode').selectOption('osc');
    await page.locator('#osc-board option[value="open-core0-v2"]').waitFor({ state: 'attached' });
    await page.locator('#osc-board').selectOption('open-core0-v2');
    assert.equal(await dialog.locator('details').getAttribute('open'), null);
    await checkAccessibility(page, 'OSC console preset dialog');
    await page.locator('#console-apply').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.component').count(), 20);
    const savedV12 = parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v12'))),
    );
    assert.equal(savedV12.version, 12);
    assert.equal(savedV12.boardReference?.id, 'open-core0-v2');
    assert.deepEqual(
      savedV12.groups.map((g) => g.id),
      ['osc-directions', 'osc-actions', 'osc-auxiliary'],
    );
    assert.doesNotMatch(await page.locator('#warnings').innerText(), /Fixed PCB alignment broken/);

    await view(page, '3d');
    await page.locator('#model-stage [data-control="p1"]').waitFor();
    await view(page, '2d');

    await chooseControl(page, 'p1');
    const origX = component(savedV12, 'p1').x;
    await change(page, 'part-x', (origX + 0.5).toFixed(3));
    assert.match(
      await page.locator('#warnings').innerText(),
      /Fixed PCB alignment broken for Open_Core0 v2\.0/,
    );
    const drifted = parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v12'))),
    );
    assert.equal(drifted.boardReference?.id, 'open-core0-v2');

    await page.locator('#undo').click();
    assert.doesNotMatch(await page.locator('#warnings').innerText(), /Fixed PCB alignment broken/);

    await page.reload();
    await page.locator('.component').first().waitFor();
    await view(page, '2d');
    assert.equal(await page.locator('.component').count(), 20);
    const reloaded = parseDesign(
      required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v12'))),
    );
    assert.equal(reloaded.boardReference?.id, 'open-core0-v2');

    // AB-09: importing a v12 design with an unknown board revision preserves geometry and warns unverified.
    await page.locator('#file').setInputFiles({
      name: 'osc-unknown-rev.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          ...reloaded,
          boardReference: { id: 'open-core0-v2', revision: 'v9.9-custom' },
        }),
      ),
    });
    await page
      .locator('#warnings')
      .filter({ hasText: /Unverified board revision \(v9\.9-custom\) for Open_Core0 v2\.0/ })
      .waitFor({ state: 'attached' });
    assert.equal(await page.locator('.component').count(), 20);

    // AB-10: Open_Core0 WASD keeps 13 rectangular-window switches omitted (hole: null) while editable.
    await menu(page, 'Arrange', 'Console presets');
    await dialog.waitFor();
    await page.locator('#console-mode').selectOption('osc');
    await page.locator('#osc-board option[value="open-core0-wasd-v2"]').waitFor({
      state: 'attached',
    });
    await page.locator('#osc-board').selectOption('open-core0-wasd-v2');
    assert.match(
      required(await dialog.locator('[data-console-mapping]').textContent()),
      /opening omitted/,
    );
    await page.locator('#console-apply').click();
    await dialog.waitFor({ state: 'detached' });
    assert.match(await page.locator('#warnings').innerText(), /13 control opening\(s\) omitted/);
    await chooseControl(page, 'left');
    await tab(page, 'selected');
    assert.equal(await page.locator('#part-hole').inputValue(), '');
    assert.equal(await page.locator('#part-hole').getAttribute('placeholder'), 'Unknown');
    await change(page, 'part-hole', '0.5');
    assert.equal(
      component(
        parseDesign(
          required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v12'))),
        ),
        'left',
      ).hole,
      0.5,
    );
    await page.locator('#part-hole').fill('');
    await page.locator('#part-hole').press('Tab');
    assert.equal(
      component(
        parseDesign(
          required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v12'))),
        ),
        'left',
      ).hole,
      null,
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('OpenStickCommunity OSB v2 printable buttons show BOM, flag retainer conflicts and fit narrow screens', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(url);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await menu(page, 'Arrange', 'Console presets');
    const presetDialog = page.locator('#console-preset-dialog');
    await presetDialog.waitFor();
    await page.locator('#console-mode').selectOption('osc');
    await page.locator('#osc-board option[value="flatbox-rev5"]').waitFor({ state: 'attached' });
    await page.locator('#osc-board').selectOption('flatbox-rev5');
    await assertDialogFits(presetDialog);
    await page.locator('#console-apply').click();
    await presetDialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.component').count(), 18);

    const applyOsb = async (partId: string, profileId: string, expectConflict: boolean) => {
      await chooseControl(page, partId);
      await tab(page, 'selected');
      await page.locator('#hardware-choose').click();
      const dialog = page.locator('#hardware-dialog');
      await dialog.waitFor();
      await page.locator('#hardware-profile').selectOption(profileId);
      await assertDialogFits(dialog);
      if (expectConflict)
        assert.match(await page.locator('#hardware-feedback').innerText(), /retainer nut conflict/);
      return dialog;
    };

    const firstDialog = await applyOsb('p2', 'osc-osbmx-v2-24', false);
    const evidenceText = await page.locator('#hardware-evidence').innerText();
    assert.match(evidenceText, /4 printed \/ 6 purchased parts per button/);
    assert.doesNotMatch(evidenceText, /\.\s*·/);
    await checkAccessibility(page, 'OSB printable button hardware chooser mobile');
    await page.locator('#hardware-apply').click();
    await firstDialog.waitFor({ state: 'hidden' });

    const secondDialog = await applyOsb('p3', 'osc-osbmx-v2-24', true);
    await page.locator('#hardware-apply').click();
    await secondDialog.waitFor({ state: 'hidden' });
    assert.match(await page.locator('#warnings').innerText(), /retainer nut conflict/);
    assert.match(await page.locator('#warnings').innerText(), /Thin Nut/);

    for (const partId of ['p2', 'p3']) {
      const thinDialog = await applyOsb(partId, 'osc-osbmx-v2-24-thin', false);
      await page.locator('#hardware-apply').click();
      await thinDialog.waitFor({ state: 'hidden' });
    }
    assert.doesNotMatch(await page.locator('#warnings').innerText(), /retainer nut conflict/);

    const sitongDialog = await applyOsb('p4', 'osc-osblp-v2-sitong-24', false);
    assert.match(await page.locator('#hardware-unresolved').innerText(), /SiTong non-art cap/);
    await page.locator('#hardware-apply').click();
    await sitongDialog.waitFor({ state: 'hidden' });
    await change(page, 'part-diameter', 1.25);
    assert.match(await page.locator('#hardware-notes').innerText(), /Saved dimensions differ/);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('shared confirmation returns Reset to File and preserves redo on dismissal', async () => {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 880 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    page.setDefaultTimeout(6000);
    await page.goto(url);
    await change(page, 'width', 22);
    const before = await stored(page);
    await change(page, 'depth', 13);
    await page.locator('#undo').click();
    const file = page.locator('#menu-File');
    const dialog = page.getByRole('dialog', { name: 'Reset workspace' });
    const choice = dialog.locator('#reset-kind');
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
    const openReset = async () => {
      await file.press('Enter');
      await page.locator('#flyout').getByText('Reset design').press('Enter');
      await dialog.waitFor();
      assert.ok(await cancel.evaluate((el) => el === document.activeElement));
      assert.ok(await dialog.locator('#reset-apply').isDisabled());
      await assertDialogFits(dialog);
    };
    const dismissed = async () => {
      await page.locator('#reset-dialog').waitFor({ state: 'detached' });
      assert.ok(await file.evaluate((el) => el === document.activeElement));
      assert.deepEqual(await stored(page), before);
      assert.ok(await page.locator('#redo').isEnabled());
    };
    await openReset();
    await choice.press('Space');
    await page.locator('#studio-options').waitFor();
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.ok(await dialog.isVisible());
    assert.equal(await choice.inputValue(), '');
    await page.keyboard.press('Escape');
    await dismissed();

    await resizeBeforeMenu(page, 568, 320);
    await openReset();
    assert.ok(
      await cancel.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        const body = el.closest('.dialog-body')?.getBoundingClientRect();
        return body && bounds.top >= body.top - 1 && bounds.bottom <= body.bottom + 1;
      }),
    );
    await choice.selectOption('default');
    await cancel.press('Enter');
    await dismissed();

    await page.setViewportSize({ width: 320, height: 820 });
    await page.locator('#d-mode').tap();
    await openReset();
    await choice.selectOption('blank');
    await dialog.getByRole('button', { name: 'Close dialog' }).tap();
    await dismissed();
    await menu(page, 'Edit', 'Redo');
    assert.equal((await stored(page)).panel.depth, 13);
  } finally {
    await page.close();
  }
});

void test('shared status keeps a failed Controller autosave visible at 320px until recovery', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 820 },
    colorScheme: 'light',
  });
  const page = await context.newPage();
  try {
    page.setDefaultTimeout(6000);
    await page.goto(url);
    await view(page, '2d');
    const state = page.locator('#save-state');
    await change(page, 'width', 22);
    await page.evaluate(() => {
      const original = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem');
      if (!original) throw Error('Storage API missing');
      Storage.prototype.setItem = () => {
        Object.defineProperty(Storage.prototype, 'setItem', original);
        throw new DOMException('Storage blocked', 'QuotaExceededError');
      };
    });
    await change(page, 'width', 23);
    const warning = async () => {
      assert.ok(await state.isVisible());
      assert.match(await state.innerText(), /Not saved.*Save JSON/i);
      const box = required(await state.boundingBox());
      assert.ok(box.x >= 0 && box.x + box.width <= 321 && box.y >= 0 && box.y + box.height <= 821);
      assert.equal((await stored(page)).panel.width, 22);
      assert.equal(await page.locator('#width').inputValue(), '23');
    };
    await warning();
    await checkAccessibility(page, 'Controller save warning at 320px');
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-width').waitFor();
    assert.ok(await state.isHidden());
    await studioChoice(page, 'Controller');
    await warning();
    await page.setViewportSize({ width: 1360, height: 880 });
    await page.locator('#saved #save-state').waitFor();
    // The header has a fixed dark palette. The generic amber background
    // fails contrast with its light red problem text in light mode.
    assert.equal(
      await state.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgba(0, 0, 0, 0)',
    );
    await checkAccessibility(page, 'Controller save warning in dark header');
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator('#compact-save #save-state').waitFor();
    for (const mode of ['2d', '3d']) {
      await view(page, mode);
      if (mode === '3d') await page.locator('#model-stage [data-raised]').first().waitFor();
      await tab(page, 'panel');
      const width = page.locator('#width');
      await width.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const field = required(await width.boundingBox());
      const dock = required(await page.locator('#dock').boundingBox());
      assert.ok(field.y >= dock.y - 1 && field.y + field.height <= dock.y + dock.height + 1);
      await width.click();
      assert.ok(await state.isVisible());
    }
    await change(page, 'width', 24);
    assert.equal((await stored(page)).panel.width, 24);
    assert.match((await state.textContent()) ?? '', /Saved locally/);
    assert.equal(
      await page
        .getByText(/Not saved/i)
        .filter({ visible: true })
        .count(),
      0,
    );
  } finally {
    await context.close();
  }
});

void test('studio showcase exercises shared controls without starting the editor or touching saved data', async () => {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 880 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/app.mjs')) errors.push(request.url());
    });
    // Record even transient storage access, including a write followed by a clear.
    await page.addInitScript(() => {
      for (const key of ['localStorage', 'sessionStorage', 'indexedDB'] as const) {
        const storage = window[key];
        Object.defineProperty(window, key, {
          get() {
            document.documentElement.dataset['storageAccess'] = key;
            return storage;
          },
        });
      }
    });
    await page.goto(url + '/dev/studio.html');
    const root = page.locator('html');
    const width = page.getByLabel('Width', { exact: true });
    const depth = page.getByLabel('Depth', { exact: true });
    const reset = page.locator('#reset-sample');
    const dialog = page.locator('dialog');
    await page.getByRole('tab', { name: 'Panel' }).waitFor();
    await checkAccessibility(page, 'Studio showcase desktop');
    await page.getByRole('tab', { name: 'Panel' }).press('ArrowRight');
    assert.equal(await root.getAttribute('data-theme'), 'light');
    assert.ok(await page.getByRole('tabpanel', { name: 'Controls' }).isVisible());
    assert.ok(await page.locator('#part-diameter').isDisabled());
    await page.locator('#focus-width').press('Enter');
    assert.ok(await width.evaluate((el) => el === document.activeElement));
    assert.equal(await width.getAttribute('aria-invalid'), 'true');
    assert.ok(await page.locator('#warnings.problem').isVisible());
    await width.fill('24');
    assert.equal(await depth.getAttribute('aria-describedby'), 'warnings');
    await depth.fill('0');
    assert.equal(await depth.getAttribute('aria-invalid'), 'true');
    assert.match(await page.locator('#warnings').innerText(), /positive depth/);
    await depth.fill('12');
    assert.equal(await depth.getAttribute('aria-invalid'), 'false');
    await depth.press('Enter');
    assert.equal(await width.getAttribute('aria-invalid'), 'false');
    assert.equal(await page.locator('#warnings.problem').count(), 0);
    await reset.press('Enter');
    await assertDialogFits(dialog);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.ok(await reset.evaluate((el) => el === document.activeElement));
    assert.equal(await width.inputValue(), '24');

    await page.setViewportSize({ width: 320, height: 820 });
    await page.locator('#theme-mode [data-mode="dark"]').tap();
    assert.equal(await root.getAttribute('data-theme'), 'dark');
    const layout = page.locator('#sample-layout');
    await layout.tap();
    await page.locator('#studio-options').getByRole('option', { name: 'Eight buttons' }).tap();
    assert.equal(await layout.inputValue(), 'eight');
    await reset.tap();
    await assertDialogFits(dialog);
    await dialog.getByRole('button', { name: 'Reset fields' }).tap();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await layout.inputValue(), 'six');
    assert.equal(await width.getAttribute('aria-invalid'), 'true');
    assert.equal(await depth.inputValue(), '');
    assert.equal(await root.getAttribute('data-storage-access'), null);
    assert.deepEqual(errors, []);
    await checkAccessibility(page, 'Studio showcase at 320px');
  } finally {
    await context.close();
  }
});
