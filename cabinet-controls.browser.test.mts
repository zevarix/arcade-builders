import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import { exportCabinet, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { sourceOf } from './.build/editor/editor/dock-model.mjs';

async function inCabinet(phone: boolean, check: (page: Page) => Promise<void>) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...(phone
        ? { ...touchContext, viewport: { width: 320, height: 780 }, colorScheme: 'dark' as const }
        : { viewport: { width: 1360, height: 900 } }),
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#studio-subject').waitFor();
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
async function standalone(page: Page) {
  const file = page.waitForEvent('download');
  await menu(page, 'Export', 'Save JSON');
  return readFile(required(await (await file).path()), 'utf8');
}
void test('Legend Controller edits the installed player deck and keeps the separate controller and its undo history', () =>
  inCabinet(false, async (page) => {
    const title = page.locator('#design-title');
    const initial = await title.inputValue();
    await title.fill('My separate controller');
    await title.press('Enter');
    const external = await standalone(page);
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="mk2"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    const before = await exportCabinet(page);
    assert.equal(before.source, null);
    const player = required(before.players?.stations[1]);
    const block = required(player.controls.find((p) => p.assignment === 'Block'));
    await page.locator('#cab-tab-cab-source').click();
    await page.locator('#cab-back').press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Edit cabinet controls' });
    await dialog.waitFor();
    assert.equal(await page.locator('#studio-subject').textContent(), 'Cabinet');
    const deck = dialog.locator('#cc-preview rect');
    assert.equal(await deck.getAttribute('width'), String(before.players?.width));
    assert.equal(await deck.getAttribute('height'), String(before.players?.depth));
    await page.selectOption('#cc-player', { label: 'Player 2' });
    await page.selectOption('#cc-part', block.id);
    assert.equal(await page.inputValue('#cc-assignment'), 'Block');
    await page.fill('#cc-name', 'Cancelled');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await exportCabinet(page), before);
    await menu(page, 'Edit', 'Edit cabinet controls');
    const spot = dialog.locator('[data-control="' + block.id + '"]');
    const box = required(await spot.boundingBox());
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    assert.equal(await page.inputValue('#cc-part'), block.id);
    assert.equal(await page.inputValue('#cc-name'), 'Block');
    await page.fill('#cc-name', '');
    assert.ok(await page.isDisabled('#cc-apply'));
    await page.fill('#cc-name', 'P2 shield');
    await page.fill('#cc-assignment', 'Guard');
    await page.click('#cc-apply');
    await dialog.waitFor({ state: 'detached' });
    const after = await exportCabinet(page);
    const updated = required(after.players?.stations[1]?.controls.find((q) => q.id === block.id));
    assert.equal(updated.label, 'P2 shield');
    assert.equal(updated.assignment, 'Guard');
    assert.ok(required(updated.x) > required(block.x));
    assert.deepEqual(after.players?.stations[0], before.players?.stations[0]);
    assert.deepEqual(after.shell, before.shell);
    await page.click('#cab-undo');
    assert.deepEqual(await exportCabinet(page), before);
    await page.click('#cab-redo');
    assert.deepEqual(await exportCabinet(page), after);
    await page.click('#cab-standalone');
    assert.equal(await standalone(page), external);
    await page.click('#undo');
    assert.equal(await title.inputValue(), initial);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-stage').waitFor();
    assert.deepEqual(await exportCabinet(page), after);
  }));

void test('A narrow dock edit changes only the selected player after acknowledgement and survives reload', () =>
  inCabinet(true, async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').tap();
    await gallery.getByRole('button', { name: 'Use cabinet' }).tap();
    const c = await exportCabinet(page);
    const dock = required(c.mount).source;
    assert.equal(dock.kind, 'arcade-builders-dock');
    await page.tap('#cab-tab-cab-mount');
    for (const index of [0, 1]) {
      await page.selectOption('#mount-station', String(index));
      assert.equal(await page.innerText('#mount-case'), 'Player ' + (index + 1) + ' · Preview');
      await page.tap('#mount-remove');
      assert.equal(await page.inputValue('#mount-travel'), '100');
      await page.tap('#mount-seated');
      assert.equal(await page.inputValue('#mount-travel'), '0');
    }
    assert.deepEqual(await exportCabinet(page), c);
    await page.tap('#cab-tab-cab-source');
    await page.tap('#cab-back');
    const dialog = page.locator('#cc-dialog');
    await dialog.waitFor();
    assert.equal(await page.inputValue('#cc-player'), '1');
    // The closed picker must identify which docked copy is being edited.
    assert.ok(
      await dialog.locator('#cc-player').evaluate((select: HTMLSelectElement) => {
        const style = getComputedStyle(select);
        const context = document.createElement('canvas').getContext('2d');
        if (!context) return false;
        context.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
        const width =
          select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return Array.from(select.options).every(
          (option) => context.measureText(option.text).width <= width,
        );
      }),
    );
    await page.selectOption('#cc-player', '0');
    await page.tap('#cc-cancel');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.inputValue('#mount-station'), '0');
    await page.tap('#cab-back');
    assert.equal(await page.inputValue('#cc-player'), '0');
    await page.selectOption('#cc-player', '1');
    await page.fill('#cc-name', 'Player 2 stick');
    await page.fill('#cc-x', '4');
    assert.ok(await page.isDisabled('#cc-apply'));
    assert.ok(await page.locator('#cc-body').evaluate((b) => b.scrollWidth <= b.clientWidth + 1));
    await checkAccessibility(page, 'Docked controls on a phone');
    await page.tap('#cc-reset');
    await page.tap('#cc-apply');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.inputValue('#mount-station'), '1');
    const after = await exportCabinet(page);
    const next = required(after.mount).source;
    assert.equal(next.kind, 'arcade-builders-dock');
    assert.deepEqual(next.slots[0], dock.slots[0]);
    const right = sourceOf(next, required(next.slots[1])).source.design;
    assert.equal(right.parts[0]?.label, 'Player 2 stick');
    assert.equal(right.parts[0]?.x, 4);
    await menu(page, 'File', 'Save cabinet');
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-stage').waitFor();
    assert.deepEqual(await exportCabinet(page), after);
  }));

void test('Editing a pinned panel updates the current cabinet snapshot in place', () =>
  inCabinet(false, async (page) => {
    await page.fill('#design-title', 'Separate controller');
    await page.press('#design-title', 'Enter');
    const external = await standalone(page);
    await studioChoice(page, 'Cabinet');
    await page.check('#cab-bind');
    await page.click('#cab-legends');
    const gallery = page.locator('#legends[open]');
    await gallery.locator('[data-preset="mk2"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    const before = await exportCabinet(page);
    assert.ok(before.source);
    assert.equal(before.source.design.title, 'Separate controller');
    await page.click('#cab-tab-cab-source');
    await page.click('#cab-back');
    await page.fill('#cc-name', 'Pinned copy');
    await page.click('#cc-apply');
    await page.locator('#cc-dialog').waitFor({ state: 'detached' });
    const after = await exportCabinet(page);
    assert.equal(after.source?.design.parts[0]?.label, 'Pinned copy');
    assert.notEqual(after.source?.sha256, before.source.sha256);
    assert.equal(after.players, undefined);
    await page.click('#cab-undo');
    assert.deepEqual(await exportCabinet(page), before);
    await studioChoice(page, 'Controller');
    assert.equal(await standalone(page), external);
  }));

void test('Cabinet readouts preserve exact tilt, measurement source and deck finish across themes and units', () =>
  inCabinet(false, async (page) => {
    async function study(id: string) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      return exportCabinet(page);
    }
    const dock = await study('dock-32');
    await page.click('#cab-tab-cab-equipment');
    const tilt = page.locator('#cab-equipment').getByLabel('Tilt (°)');
    assert.equal(await tilt.inputValue(), '9.386');
    await tilt.focus();
    await tilt.press('Tab');
    await page.locator('#cab-equipment summary').filter({ hasText: 'Exact tilt' }).click();
    assert.ok(
      (await page.innerText('#cab-equipment')).includes(String(dock.equipment?.display?.body.tilt)),
    );
    await studioChoice(page, 'Millimeters');
    await studioChoice(page, 'Inches');
    await page.click('#cab-tab-cab-review');
    const source = page.locator('#cab-review').getByLabel('Measurement source');
    assert.equal(await source.inputValue(), dock.review?.source);
    assert.ok(
      await source.evaluate(
        (e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1,
      ),
    );
    const review = page.locator('#cab-review');
    const workshop = review.locator('#cab-precut');
    for (const section of ['Support', 'Access', 'Transport', 'Evidence', 'Ventilation']) {
      await review.getByRole('button', { name: section, exact: true }).click();
      assert.ok(await workshop.isVisible(), section);
    }
    await review.getByRole('button', { name: 'Show review overlay' }).click();
    assert.ok(await workshop.isVisible());
    await workshop.click();
    await page.locator('#ready-close').click();
    await page.locator('#ready-dialog').waitFor({ state: 'detached' });
    assert.ok(await workshop.evaluate((el) => el === document.activeElement));
    assert.deepEqual(await exportCabinet(page), dock);
    const maze = await study('pac');
    const top = page.locator('#cab-stage [data-station-deck] polygon').last();
    const finish = maze.surfaces?.faces.deck.color;
    assert.equal(await top.getAttribute('fill'), finish);
    await page.click('#d-mode');
    assert.equal(await top.getAttribute('fill'), finish);
    assert.deepEqual(await exportCabinet(page), maze);
  }));
