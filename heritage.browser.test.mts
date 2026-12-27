import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('cabinet references retain distinct evidence and preview an undoable custom shell', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('request', (req) => {
      if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin)
        errors.push(req.url());
    });
    page.setDefaultTimeout(10000);
    const cab = (id: string) => page.locator('#cab-' + id);
    const ref = (id: string) => page.locator('#heritage-' + id);
    const exportCopy = async () => {
      const download = page.waitForEvent('download');
      await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await download).path()), 'utf8');
    };
    await page.goto(origin);
    await studioChoice(page, 'Cabinet');
    await cab('example').press('Enter');
    await cab('width').fill('39');
    await cab('width').press('Tab');
    const before = await exportCopy();
    await cab('references').press('Enter');
    await ref('choice').waitFor();
    assert.equal(await ref('choice').inputValue(), 'asteroids');
    assert.match(await ref('caution').innerText(), /front door/);
    await ref('choice').selectOption('lunar-lander');
    await ref('dialog').getByText('Sources and evidence').click();
    assert.match(await ref('dialog').innerText(), /no cut/);
    assert.match(await ref('dialog').innerText(), /94%/);
    assert.deepEqual(await ref('side').locator('td').allTextContents(), [
      '32.0028',
      '32.0017',
      '72.125',
      '72.1217',
    ]);
    assert.match(await ref('sizes').innerText(), /71\.87/);
    assert.equal(
      await ref('dialog').getByText('Drawing notes').getAttribute('href'),
      'https://www.classicarcadecabinets.com/lunar-lander.html',
    );
    await ref('dialog').getByText('Check print scale').click();
    for (const axis of ['X', 'Y']) {
      await ref('expected-' + axis).fill('100');
      await ref('measured-' + axis).fill(axis === 'X' ? '98' : '100');
    }
    assert.equal(await ref('scale').innerText(), 'X 98% differs · Y 100% matches');
    await ref('preview').click();
    assert.match(await ref('impact').innerText(), /Unsaved changes/);
    await ref('width').fill('26');
    const prompt = page.waitForEvent('dialog');
    const applying = ref('apply').click();
    const discard = await prompt;
    assert.match(discard.message(), /unsaved measurements/);
    await discard.dismiss();
    await applying;
    assert.equal(await ref('width').inputValue(), '26');
    assert.equal(await ref('apply').isEnabled(), true);
    page.once('dialog', (d) => void d.accept());
    await ref('cancel').click();
    assert.equal(await exportCopy(), before);
    await cab('references').click();
    await ref('choice').selectOption('monster-four');
    assert.equal(await ref('side').count(), 0);
    await ref('choice').selectOption('centipede');
    assert.match(await ref('caution').innerText(), /Tempest/);
    await resizeBeforeMenu(page, 390, 844);
    await ref('dialog').getByText('Sources and evidence').tap();
    assert.ok(await ref('side').isVisible());
    await checkAccessibility(page, 'Cabinet references · narrow');
    assert.ok(await ref('dialog').evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth));
    await ref('preview').tap();
    await ref('width').fill('0');
    await ref('apply').tap();
    assert.match(await ref('error').innerText(), /positive/);
    await ref('back').tap();
    await ref('preview').tap();
    assert.equal(await ref('width').inputValue(), '20.44');
    await ref('width').fill('21');
    await ref('apply').tap();
    await ref('dialog').waitFor({ state: 'hidden' });
    await resizeBeforeMenu(page, 1360, 880);
    const after = await exportCopy();
    const copy = await cabinetCodec.parse(after);
    assert.equal(copy.shell.width, 21);
    assert.equal(copy.shell.height, 60);
    assert.equal(copy.shell.base, null);
    assert.match(required(copy.review).source, /20.44 × 30.75 × 60/);
    await cab('undo').click();
    assert.equal(await exportCopy(), before);
    await cab('redo').click();
    assert.equal(await exportCopy(), after);
    await cab('save').click();
    await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await cab('references').waitFor();
    assert.equal(await exportCopy(), after);
    await studioChoice(page, 'Millimeters');
    await cab('references').click();
    assert.equal(await ref('choice').inputValue(), 'centipede');
    await ref('dialog').getByText('Sources and evidence').click();
    assert.match(await ref('side').innerText(), /Side outline only \(mm\)/);
    assert.deepEqual(await ref('side').locator('td').allTextContents(), [
      '784.7537',
      '784.479',
      '1524.2747',
      '1523.7037',
    ]);
    await ref('preview').click();
    assert.equal(await ref('height').inputValue(), '1524');
    await page.keyboard.press('Escape');
    await ref('dialog').waitFor({ state: 'hidden' });
    await context.close();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
