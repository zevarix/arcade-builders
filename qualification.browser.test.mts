import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function start(page: Page, id: string) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + id + '"]').click();
  await gallery.locator('.primary:enabled').click();
  await gallery.waitFor({ state: 'hidden' });
  const el = (id: string) => page.locator('#' + id);
  const press = (id: string) => el(id).press('Enter');
  const desk = el('qualification-dialog');
  const open = async (id?: string) => {
    await press('ready-qualify');
    await desk.waitFor();
    if (id) await press('bq-' + id);
  };
  const done = async () => {
    await desk.waitFor({ state: 'detached' });
    await page.locator('#ready-dialog .dialog-body:not([inert])').waitFor();
  };
  const save = async (id: string) => {
    const [f] = await Promise.all([page.waitForEvent('download'), press(id)]);
    return readFile(required(await f.path()), 'utf8');
  };
  await press('cab-ready');
  await el('ready-qualify').waitFor();
  return { el, press, desk, open, done, save };
}

void test('Dock compact 32 supports a reversible two-panel plan and an independent, printable dry fit', () =>
  inStudio('phone', async (page) => {
    const { el, press, desk, open, done, save } = await start(page, 'dock-32');
    const initial = await save('ready-save');
    const fit = async () => {
      assert.ok(
        await desk.evaluate((d) =>
          [d, ...d.querySelectorAll('.dialog-body,.bq-grid')].every(
            (e) => e.scrollWidth <= e.clientWidth + 1,
          ),
        ),
      );
    };
    await el('ready-qualify').tap();
    await el('bq-stock').waitFor();
    await fit();
    await checkAccessibility(page, 'Build qualification at 320 px');
    assert.match(await desk.innerText(), /10 of 12/);
    const html = await save('bq-sheet');
    assert.match(html, /Position 1/);
    assert.match(html, /Position 2/);
    assert.doesNotMatch(html, /<script|NaN/);
    await press('bq-stock');
    assert.match(await desk.innerText(), /cabinet ledge/);
    const make = async () => {
      await el('bq-decision').selectOption('Include');
      await el('bq-material').fill('Plywood');
      await el('bq-thickness').fill('0.75');
      await el('bq-basis').selectOption('Example');
    };
    await make();
    await fit();
    await checkAccessibility(page, 'Panel preview at 320 px');
    await page.keyboard.press('Escape');
    await press('ready-cancel');
    await el('ready-confirmation').waitFor({ state: 'detached' });
    assert.equal(await el('bq-material').inputValue(), 'Plywood');
    await press('bq-cancel');
    await page.keyboard.press('Escape');
    await done();
    assert.equal(await save('ready-save'), initial);
    await el('ready-check-0').press('Space');
    await open('stock');
    await make();
    await press('bq-next');
    assert.match(await desk.innerText(), /surround/);
    await make();
    assert.match(await el('bq-preview').innerText(), /12 of 12/);
    await press('bq-apply');
    await press('ready-confirm');
    await done();
    assert.equal(await el('ready-check-0').isChecked(), false);
    assert.match(await el('ready-dialog').innerText(), /12 of 12/);
    await open('evidence');
    await done();
    await el('ready-width').waitFor();
    await open('checks');
    await done();
    assert.match(await save('ready-report'), /12 of 12/);
  }));

void test('A failed check stays open through autosave and a retest requires a separate confirmation', () =>
  inStudio('desktop', async (page) => {
    const { el, press, desk, open, done, save } = await start(page, 'dock-32');
    await el('ready-autosave').check();
    await el('ready-clear').waitFor();
    await el('ready-check-0').check();
    await open('trials');
    await checkAccessibility(page, 'Private observation form');
    const check = el('trial-check');
    await check.selectOption('0');
    await el('trial-observation').fill('Retain this observation');
    assert.ok(await check.isDisabled());
    await press('trial-reset');
    assert.ok(await check.isEnabled());
    assert.equal(await el('trial-observation').inputValue(), '');
    const date = el('trial-date');
    const today = await date.inputValue();
    await date.fill('9999-12-31');
    await press('trial-save');
    assert.match(await el('trial-error').innerText(), /future/);
    await date.fill(today);
    await el('trial-outcome').selectOption('Blocked');
    await el('trial-observation').fill('Left case catches on <trim>');
    await press('trial-save');
    await done();
    assert.ok(await el('ready-check-0').isDisabled());
    assert.equal(await el('ready-check-0').isChecked(), false);
    await press('ready-close');
    await el('ready-dialog').waitFor({ state: 'detached' });
    await press('cab-ready');
    await open('trials');
    assert.ok((await el('trial-history').textContent())?.includes('Left case catches'));
    await el('trial-outcome').selectOption('Passed');
    await el('trial-observation').fill('Repeated after refit');
    await press('trial-save');
    await done();
    assert.equal(await el('ready-check-0').isChecked(), false);
    await el('ready-check-0').check();
    await press('ready-stock');
    await el('ready-kerf').fill('0.1');
    await press('ready-review');
    await el('ready-check-0').waitFor();
    assert.ok(await el('ready-check-0').isDisabled());
    await open('trials');
    assert.match(await desk.innerText(), /Retest/);
    await page.keyboard.press('Escape');
    await done();
    const report = await save('ready-report');
    assert.match(report, /Previous revision/);
    assert.match(report, /Left case catches on &lt;trim&gt;/);
  }));

void test('A whole sheet suggestion leaves the wide pinball sides intact at low height', () =>
  inStudio('phone', async (page) => {
    const { el, press, open, done } = await start(page, 'pinball');
    await page.setViewportSize({ width: 844, height: 390 });
    await open('stock');
    assert.match(await el('bq-best').innerText(), /60 in × 96 in/);
    await el('bq-best').tap();
    assert.match(await el('bq-preview').innerText(), /2 excluded/);
    await el('bq-apply').tap();
    await done();
    await press('ready-stock');
    assert.equal(await el('ready-alternate').inputValue(), '60x96');
  }));

void test('An order code never counts as a description of an opening in either stock editor', () =>
  inStudio('desktop', async (page) => {
    const { el, press, open, done } = await start(page, 'dock-32');
    await open('stock');
    await el('bq-part').selectOption('7');
    await el('bq-decision').selectOption('Buy');
    await el('bq-material').fill('Acrylic');
    await el('bq-thickness').fill('0.25');
    await el('bq-source').fill('Order 42');
    await el('bq-basis').selectOption('Measured');
    await el('bq-decision').selectOption('Opening');
    assert.equal(await el('bq-source').inputValue(), '');
    assert.ok(await el('bq-apply').isDisabled());
    await el('bq-decision').selectOption('Buy');
    assert.equal(await el('bq-source').inputValue(), 'Order 42');
    assert.equal(await el('bq-basis').inputValue(), 'Unknown');
    await el('bq-basis').selectOption('Measured');
    await press('bq-apply');
    await done();
    await press('ready-stock');
    await el('ready-decision-7').selectOption('Opening');
    assert.equal(await el('ready-source-7').inputValue(), '');
    assert.match(await el('ready-size-7').innerText(), /Record the opening/);
    await el('ready-decision-7').selectOption('Buy');
    assert.equal(await el('ready-source-7').inputValue(), 'Order 42');
    await page.locator('.wr-spec').nth(7).locator('summary').click();
    await el('ready-basis-7').selectOption('Measured');
    await el('ready-source-7').fill('Revised order');
    assert.equal(await el('ready-basis-7').inputValue(), 'Unknown');
  }));
