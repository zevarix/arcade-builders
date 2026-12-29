import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { studioChoice } from './tests/workspace.mts';

async function openSticks(page: Page) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await studioChoice(page, 'Wiring');
  await page.locator('#wire-auto').waitFor();
}

function sticks(page: Page) {
  return page.locator('#auto-wire-dialog[open] .aw-group[data-panel^="dock:"]');
}
async function preview(page: Page) {
  const groups = sticks(page);
  await groups.first().waitFor();
  assert.equal(await groups.count(), 2);
  assert.equal(await page.locator('.aw-group[data-panel="controller"] .aw-board').inputValue(), '');
  assert.ok(await page.isDisabled('#auto-wire-apply'));
  for (const [i, g] of (await groups.all()).entries()) {
    await g.locator('.aw-board').selectOption('+pico');
    await g.locator('.aw-prefix').fill('Stick-' + (i + 1));
    const chain = g.locator('.aw-chain');
    assert.equal(await chain.isChecked(), false);
    await chain.check();
    await g.locator('summary').click();
    await g.locator('.aw-x').fill('1');
    assert.ok(await page.isDisabled('#auto-wire-apply'));
    await g.locator('.aw-y').fill('2');
    await g.locator('.aw-loop').fill('3');
  }
  assert.match(await page.innerText('#auto-wire-status'), /42 changes · 0 held/);
  assert.equal(await page.locator('.aw-add').count(), 42);
  assert.match(await page.innerText('.aw-estimate'), /42/);
  assert.equal(await page.isDisabled('#auto-wire-apply'), false);
}
void test('Two removable sticks · preview, apply, undo, reload and protect a manual change', () =>
  inStudio('desktop', async (p) => {
    await openSticks(p);
    await p.press('#wire-auto', 'Enter');
    await preview(p);
    await checkAccessibility(p, 'Two automatic harnesses');
    await p.click('#auto-wire-apply');
    const status = p.locator('#art-status');
    await status.filter({ hasText: '42 wires' }).waitFor();
    await p.click('#wire-undo');
    assert.match(await status.innerText(), /0 wires/);
    await p.click('#wire-redo');
    assert.match(await status.innerText(), /42 wires/);
    await p.click('#wire-auto');
    await sticks(p).first().waitFor();
    for (const [i, g] of (await sticks(p).all()).entries()) {
      await g.locator('.aw-board').selectOption({ index: i + 1 });
      assert.ok(await g.locator('.aw-chain').isChecked());
    }
    assert.match(await p.innerText('#auto-wire-status'), /No changes/);
    assert.ok(await p.isDisabled('#auto-wire-apply'));
    await p.click('#auto-wire-cancel');
    await p.selectOption('#wire-panel', { index: 1 });
    await p.locator('#wire-lock').waitFor();
    await p.fill('#wire-tag', 'Keep-this-wire');
    await p.locator('#wire-tag').blur();
    await p.click('#wire-auto');
    await sticks(p).first().locator('.aw-board').selectOption({ index: 1 });
    await sticks(p).first().locator('.aw-prefix').fill('Changed');
    assert.match(await p.innerText('#auto-wire-preview'), /1 locked/);
    assert.ok(await p.isDisabled('#auto-wire-apply'));
    await p.click('#auto-wire-cancel');
    assert.equal(await p.inputValue('#wire-tag'), 'Keep-this-wire');
    await p.click('#wire-tab-project');
    await p.click('#art-local');
    await p.locator('#art-message').filter({ hasText: 'Saved project revision 1' }).waitFor();
    await p.reload();
    await studioChoice(p, 'Wiring');
    await p.click('#wire-tab-project');
    await p.click('#art-load');
    await p.click('#art-confirm');
    await status.filter({ hasText: '42 wires' }).waitFor();
    await p.click('#wire-tab-connect');
    await p.selectOption('#wire-panel', { index: 1 });
    assert.equal(await p.inputValue('#wire-tag'), 'Keep-this-wire');
    await p.selectOption('#wire-panel', { index: 2 });
    assert.equal(await p.inputValue('#wire-plug'), 'Stick-2');
  }));
void test('320 px Auto-wire · review with touch and cancel without creating encoders', () =>
  inStudio('phone', async (p) => {
    await openSticks(p);
    await p.tap('#wire-auto');
    await preview(p);
    await p.tap('.aw-jump');
    await checkAccessibility(p, 'Compact Auto-wire');
    assert.ok(
      await p
        .locator('#auto-wire-dialog')
        .evaluate(
          (d) =>
            d.scrollWidth <= d.clientWidth + 1 &&
            d.getBoundingClientRect().bottom <= window.innerHeight + 1,
        ),
    );
    await p.keyboard.press('Escape');
    await p.locator('#auto-wire-dialog[open]').waitFor({ state: 'hidden' });
    await p.tap('#wire-auto');
    await sticks(p).first().waitFor();
    assert.equal(await sticks(p).first().locator('.aw-board option').count(), 2);
    await p.tap('#auto-wire-cancel');
  }));
