import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

async function dock(page: Page) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await studioChoice(page, 'Millimeters');
  return (id: string) => page.locator('#' + id);
}

void test('Geometry keeps an in-progress dimension focused across the compact breakpoint', () =>
  inStudio('desktop', async (p) => {
    const field = await dock(p);
    await field('cab-outline-side').press('Enter');
    const depth = field('outline-width');
    assert.equal(await depth.inputValue(), '711.2');
    await depth.fill('713');
    await p.setViewportSize({ width: 380, height: 690 });
    await field('outline-inspect').waitFor();
    await p.locator('#outline-inspect[aria-expanded=true]').waitFor();
    assert.ok(await depth.evaluate((e) => e === document.activeElement));
    assert.equal(await depth.inputValue(), '713');
    assert.ok(await field('outline-apply').isDisabled());
    await depth.press('Tab');
    assert.ok(await field('outline-apply').isEnabled());
    await p.keyboard.press('Escape');
    await p.locator('#outline-stage:focus').waitFor();
    assert.ok(await depth.isHidden());
    await field('outline-undo').press('Enter');
    await field('outline-inspect').click();
    assert.equal(await depth.inputValue(), '711.2');
  }));

void test('Both dock panels expose the selected hardware checks while editing a bore', () =>
  inStudio('phone', async (p) => {
    const field = await dock(p);
    await field('cab-machining').tap();
    for (const index of [0, 1]) {
      await field('mc-panel-' + index).tap();
      await field('machining-part').selectOption({ index: 1 });
      await field('machining-operation').selectOption('opening');
      await field('machining-reference').selectOption('sanwa-obsf-30');
      await field('machining-diameter').fill('25');
      const checks = field('machining-checks');
      assert.equal(await checks.count(), 1);
      assert.equal(await checks.innerText(), '2 checks');
      await checks.tap();
      const evidence = p.locator('.mc-spec details[open]');
      assert.ok(await evidence.locator('summary').evaluate((e) => e === document.activeElement));
      assert.match(await evidence.innerText(), /Saved opening or outer diameter differs/);
      assert.match(await evidence.innerText(), /Outside the documented panel thickness range/);
      await field('machining-unit').selectOption('in');
      assert.ok(
        Math.abs(Number(await field('machining-diameter').inputValue()) * 25.4 - 25) < 0.001,
      );
      await field('machining-reference').selectOption('');
      assert.equal(await checks.innerText(), '1 check');
      assert.doesNotMatch(await evidence.innerText(), /Outside the documented/);
      await field('machining-cancel').tap();
      await field('machining-discard').tap();
      await field('machining-dialog').waitFor({ state: 'detached' });
    }
  }));

void test('Pre-cut exclusions lead to the held stock and the updated bench report', () =>
  inStudio('phone', async (p) => {
    const field = await dock(p);
    await field('cab-ready').tap();
    await field('ready-check-0').waitFor();
    const warning = p.locator('#ready-dialog .wr-before');
    assert.match(await warning.innerText(), /10 of 12 blanks placed · 2 excluded/);
    const stock = field('ready-review-stock');
    assert.equal(await stock.count(), 1);
    await stock.tap();
    await p.getByRole('button', { name: /^P07 · Control deck · Held/ }).tap();
    const decision = field('ready-decision-6');
    assert.ok(await decision.evaluate((e) => e === document.activeElement));
    await decision.selectOption('Include');
    const thickness = field('ready-thickness-6');
    await p.locator('details.wr-spec').filter({ has: thickness }).locator('summary').tap();
    await thickness.fill('19.05');
    await field('ready-review').tap();
    assert.match(await warning.innerText(), /11 of 12 blanks placed · 1 excluded/);
    assert.match(await field('ready-machining').innerText(), /0 of 23 measured/);
    const [download] = await Promise.all([p.waitForEvent('download'), field('ready-report').tap()]);
    const report = await readFile(required(await download.path()), 'utf8');
    assert.match(report, /Dimensions in mm/);
    assert.match(report, /11 of 12 blanks placed · 1 excluded/);
    assert.match(report, /P08 · Display panel/);
  }));
