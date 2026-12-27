import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { readFile } from 'node:fs/promises';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice, menu } from './tests/workspace.mts';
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

void test('measured caster turn and cover withdrawal have temporary previews and saved plan dimensions', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 320, height: 800 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const at = (id: string) => page.locator('#acc-' + id);
    const set = async (id: string, value: string) => {
      await at(id).fill(value);
      await at(id).press('Tab');
    };
    const read = async (plan = false) => {
      const save = page.waitForEvent('download');
      if (plan) await at('report').tap();
      else await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await save).path()), 'utf8');
    };
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').tap();
    await page.locator('#cab-tab-cab-parts').tap();
    await at('kind').selectOption('caster');
    await at('add').tap();
    await at('brake').selectOption('total');
    await set('pivotX', '-0.25');
    await set('pivotY', '0');
    await set('wheelDiameter', '3');
    await set('wheelWidth', '1');
    await set('trail', '0.5');
    await set('pedalTip', '3');
    await set('pedalWidth', '0.75');
    await set('lockSpace', '0.6');
    const graph = at('detail').locator('svg');
    await graph.waitFor();
    const json = await read();
    await at('motion').press('End');
    await graph.locator('[transform="rotate(360)"]').waitFor({ state: 'attached' });
    const ring = page.locator('#cab-viewport [data-kind="caster"] [data-part-space="brake"]');
    assert.equal(await ring.count(), 1);
    assert.equal(await read(), json);
    await checkAccessibility(page, 'Caster wheel and pedal sweep');
    await at('brake').selectOption('none');
    assert.equal(await ring.count(), 0);
    await at('kind').selectOption('panel');
    await at('add').tap();
    await set('seatMin', '0.75');
    await set('webMin', '0.4');
    await set('fastener', '0.25');
    await set('pitchX', '17');
    await at('detail').filter({ hasText: '0.375 in' }).waitFor();
    assert.match((await at('checks').textContent()) ?? '', /Insufficient fastener web/);
    await set('webMin', '0.25');
    await set('pull', '0.5');
    assert.match((await at('checks').textContent()) ?? '', /withdrawal/);
    await set('pull', '3');
    assert.doesNotMatch(
      (await at('checks').textContent()) ?? '',
      /withdrawal|Insufficient fastener web/,
    );
    await graph.waitFor();
    const before = await read();
    const initial = await graph.innerHTML();
    await at('motion').press('End');
    assert.notEqual(await graph.innerHTML(), initial);
    assert.equal(await read(), before);
    const plan = await read(true);
    assert.match(plan, /Access covers · centered openings/);
    assert.match(plan, /Wheel sweep radius/);
    assert.match(plan, /Cover, opening, fasteners and side section/);
    assert.ok(
      await page.locator('#cab-inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await checkAccessibility(page, 'Cover withdrawal on a phone');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
