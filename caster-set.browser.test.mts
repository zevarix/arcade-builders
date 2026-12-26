import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('locking casters preview, cancel, fit, copy and reopen on a narrow cabinet', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      hasTouch: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const at = (id: string) => page.locator('#' + id);
    const enter = (id: string) => at(id).press('Enter');
    const edit = async (id: string, value: string) => {
      await at('acc-' + id).fill(value);
      await at('acc-' + id).press('Tab');
    };
    const casters = page.locator('#cab-viewport [data-kind="caster"][data-accessory]');
    const list = at('acc-list');
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await at('cab-example').tap();
    await at('cab-tab-cab-parts').tap();
    await at('acc-kind').selectOption('handle');
    await at('acc-add').tap();
    await at('acc-kind').selectOption('foot');
    await at('acc-add').tap();
    await edit('label', 'Old foot');
    await enter('acc-casters');
    await page.getByText(/Parts · Old foot/).waitFor();
    await enter('cab-cancel');
    assert.equal(await casters.count(), 0);
    assert.match(await list.innerText(), /Old foot/);
    await at('acc-casters').tap();
    await at('cab-confirm').tap();
    assert.equal(await casters.count(), 4);
    assert.doesNotMatch(await list.innerText(), /Old foot/);
    assert.match(await list.innerText(), /Handle/i);
    await page.keyboard.press('Control+z');
    assert.equal(await casters.count(), 0);
    assert.match(await list.innerText(), /Old foot/);
    await page.keyboard.press('Control+y');
    assert.equal(await casters.count(), 4);
    await list.getByText('Rear left caster', { exact: true }).tap();
    assert.equal(await at('acc-brake').inputValue(), 'total');
    await at('acc-brake').selectOption('wheel');
    await edit('projection', '4');
    await edit('inset', '0.25');
    await edit('loadNote', 'Left only');
    await enter('acc-match');
    await enter('cab-confirm');
    await list.getByText('Front right caster', { exact: true }).tap();
    assert.equal(await at('acc-projection').inputValue(), '4');
    assert.equal(await at('acc-loadNote').inputValue(), '');
    assert.equal(await at('acc-brake').inputValue(), 'wheel');
    await at('acc-brake').selectOption('none');
    await page.setViewportSize({ width: 320, height: 820 });
    assert.ok(await at('cab-inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await checkAccessibility(page, 'Caster dimensions');
    await page.keyboard.press('Control+s');
    await at('cab-message').filter({ hasText: 'Saved' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-stage [data-ledge]').first().waitFor({ state: 'attached' });
    await at('cab-tab-cab-parts').tap();
    await list.getByText('Front right caster', { exact: true }).tap();
    assert.equal(await at('acc-brake').inputValue(), 'none');
    assert.equal(await at('acc-corner').inputValue(), 'frontRight');
    assert.equal(await at('acc-inset').inputValue(), '0.25');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
