import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const) {
  void test('Shopping list follows both sticks through Budget and Purchases · ' + size, () =>
    inStudio(size, async (page) => {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="dock-32"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await gallery.waitFor({ state: 'hidden' });
      await studioChoice(page, 'Budget');
      const list = page.locator('#first-shopping[open]');
      const open = async () => {
        await page.click('#cost-shopping');
        await list.waitFor();
      };
      const sticks = list.locator('[data-shopping-item="control:stick"]');
      const buttons = list.locator('[data-shopping-item="control:button"]');
      await open();
      assert.match(await sticks.innerText(), /Player 1[\s\S]+Player 2[\s\S]+Need 2/);
      assert.equal(await list.locator('[data-shopping-item="dock:receiver"]').count(), 1);
      await list.locator('summary').click();
      for (const n of [1, 2])
        assert.match(await list.locator('details').innerText(), new RegExp('Player ' + n));
      assert.ok(
        await list
          .locator('.dialog-body')
          .evaluate((body) => body.scrollWidth <= body.clientWidth + 1),
      );
      await checkAccessibility(page, 'Shopping list ' + size);
      await list.locator('summary').click();
      await page.click('[data-shopping-filter="select"]');
      assert.equal(await sticks.count(), 0);
      await page.click('[data-shopping-filter=""]');
      await page.fill('#shopping-search', 'Player 2');
      assert.match(await buttons.innerText(), /Need 12/);
      await buttons.getByRole('button', { name: /^Budget item/ }).click();
      assert.equal(await page.getAttribute('[data-item="control:button"]', 'aria-pressed'), 'true');
      await page.click('#cost-edit');
      await page.fill('#cost-pack', '4');
      await page.fill('#cost-owned', '3');
      await page.fill('#cost-vendor', 'Private seller');
      await page.fill('#cost-notes', 'Local note');
      await page.click('#cost-apply');
      await page.locator('#cost-dialog').waitFor({ state: 'detached' });
      await open();
      assert.match(await buttons.innerText(), /3 packs left/);
      await buttons.getByRole('button', { name: /^Purchases/ }).click();
      assert.equal(await page.inputValue('#build-purchase-item'), 'control:button');
      await page.selectOption('#build-purchase-status', 'ordered');
      await page.fill('#build-purchase-packs', '2');
      await page.fill('#build-purchase-supplier', 'Local supplier');
      await page.click('#build-purchase-save');
      assert.match(await page.innerText('#build-status'), /Record updated/);
      await page.click('#build-studio .dialog-close');
      await open();
      assert.match(await buttons.innerText(), /Ordered · 2 packs[\s\S]+1 pack left/);
      assert.equal(await buttons.getAttribute('data-shopping-state'), 'buy');
      await page.fill('#shopping-search', 'no matching item');
      assert.match(await list.locator('[role=status]').innerText(), /No matching/);
      const downloaded = page.waitForEvent('download');
      await page.click('#shopping-print');
      const html = await readFile(required(await (await downloaded).path()), 'utf8');
      assert.match(html, /Player 1/);
      assert.match(html, /Player 2/);
      assert.match(html, /1 pack left/);
      assert.doesNotMatch(html, /Private seller|Local supplier|Local note/);
      await page.keyboard.press('Escape');
      await list.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'cost-shopping');
    }),
  );
}

void test('Shopping and Purchases both show whole spool demand including an unweighed contributor', () =>
  inStudio('desktop', async (page) => {
    await studioChoice(page, 'Budget');
    for (const name of ['Lid', 'Tray']) {
      await page.click('#cost-print');
      await page.fill('#cost-name', name);
      await page.fill('#cost-quantity', '2');
      await page.fill('#cost-spool-group', 'blue');
      await page.fill('#cost-grams', name === 'Lid' ? '110' : '160');
      await page.fill('#cost-pack', '500');
      await page.fill('#cost-owned', '35');
      await page.click('#cost-apply');
      await page.locator('#cost-dialog').waitFor({ state: 'detached' });
    }
    async function compare(known: boolean) {
      await page.click('#cost-shopping');
      const spool = page.locator('[data-shopping-item]').filter({ hasText: 'Lid, Tray' });
      assert.match(await spool.innerText(), known ? /Need 540 g/ : /Quantity unknown/);
      await spool.getByRole('button', { name: /^Purchases/ }).click();
      const result = await page.innerText('#build-studio');
      assert.match(
        result,
        known ? /Required 540 g.*Budget packs 2/ : /Required Unknown g.*Budget packs Unknown/,
      );
      await page.click('#build-studio .dialog-close');
    }
    await compare(true);
    await page.getByRole('button', { name: 'Edit Tray', exact: true }).click();
    await page.fill('#cost-grams', '');
    await page.click('#cost-apply');
    await page.locator('#cost-dialog').waitFor({ state: 'detached' });
    await compare(false);
  }));
