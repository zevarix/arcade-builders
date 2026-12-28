import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('Private cabinet reference checks keep entered units and separate shared-plan readings across switches and imports', async () => {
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
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('request', (req) => {
      if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin)
        errors.push(req.url());
    });
    const ref = (id: string) => page.locator('#heritage-' + id);
    const open = async () => {
      await page.locator('#cab-references').press('Enter');
      await ref('dialog').getByText('Check print scale, stock and door').press('Enter');
    };
    const close = async () => {
      await page.keyboard.press('Escape');
      await ref('dialog').waitFor({ state: 'detached' });
    };
    const snapshot = async () => {
      const download = page.waitForEvent('download');
      await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await download).path()), 'utf8');
    };
    const load = async (contents: Buffer) => {
      const chooser = page.waitForEvent('filechooser');
      await ref('open-check').press('Enter');
      await (
        await chooser
      ).setFiles({ name: 'check.json', mimeType: 'application/json', buffer: contents });
    };
    const status = (pattern: RegExp) => ref('record-status').filter({ hasText: pattern }).waitFor();
    await page.goto(origin);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    const before = await snapshot();
    await studioChoice(page, 'Millimeters');
    await open();
    assert.equal(await ref('result-width').innerText(), 'Width unknown');
    await ref('dialog').getByText('Sources and evidence').press('Enter');
    const choose = page.waitForEvent('filechooser');
    await ref('match').press('Enter');
    await (
      await choose
    ).setFiles({
      name: 'lunarlander.dxf',
      mimeType: 'application/dxf',
      buffer: Buffer.from('different'),
    });
    await ref('drawing-status')
      .filter({ hasText: /Different file/ })
      .waitFor();
    assert.equal(await ref('expected-X').inputValue(), '');
    assert.equal(await ref('measured-width').inputValue(), '');
    await ref('dialog').getByText('Sources and evidence').press('Enter');
    await ref('use-spans').press('Enter');
    assert.equal(await ref('expected-X').inputValue(), '812.842333');
    assert.equal(await ref('expected-Y').inputValue(), '1831.890333');
    assert.equal(await ref('measured-X').inputValue(), '');
    await ref('measured-Y').fill('200');
    page.once('dialog', (d) => void d.dismiss());
    await ref('use-spans').click();
    assert.equal(await ref('measured-Y').inputValue(), '200');
    page.once('dialog', (d) => void d.accept());
    await ref('use-spans').click();
    assert.equal(await ref('measured-Y').inputValue(), '');
    for (const axis of ['X', 'Y']) {
      await ref('expected-' + axis).fill('100');
      await ref('measured-' + axis).fill(axis === 'X' ? '98' : '100');
    }
    assert.match(await ref('transfer').innerText(), /Stop/);
    await ref('expected-stock').fill('18');
    await ref('measured-stock').fill('18.2');
    assert.equal(await ref('result-stock').innerText(), 'Stock 0.2 mm thicker');
    await ref('expected-width').fill('250');
    await ref('measured-width').fill('251');
    await ref('expected-height').fill('300');
    await ref('measured-height').fill('299.5');
    assert.equal(await ref('result-width').innerText(), 'Width 1 mm total clearance');
    assert.equal(await ref('result-height').innerText(), 'Height 0.5 mm short');
    assert.match(await ref('drawing-comparison').innerText(), /61\.15 mm above required/);
    assert.match(await ref('drawing-comparison').innerText(), /34\.9 mm below required/);
    await ref('variant').fill('Build A <sample>');
    await ref('instrument').fill('Caliper');
    await ref('resolution').fill('0.1');
    const paper = page.waitForEvent('download');
    await ref('print-check').click();
    const sheet = await readFile(required(await (await paper).path()), 'utf8');
    assert.match(sheet, /Build A &lt;sample&gt;/);
    assert.match(sheet, /Height 0.5 mm short/);
    assert.match(sheet, /X 98% differs · Y 100% matches/);
    await ref('choice').selectOption('monster-four');
    assert.equal(await ref('use-spans').count(), 0);
    assert.equal(await ref('match').count(), 0);
    assert.equal(await ref('drawing-comparison').count(), 0);
    await ref('choice').selectOption('lunar-lander');
    await ref('dialog').getByText('Check print scale, stock and door').press('Enter');
    assert.equal(await ref('measured-width').inputValue(), '');
    page.once('dialog', (d) => void d.dismiss());
    await page.keyboard.press('Escape');
    assert.ok(await ref('dialog').isVisible());
    page.once('dialog', (d) => void d.dismiss());
    await ref('dialog').getByRole('button', { name: 'Close dialog' }).click();
    assert.ok(await ref('dialog').isVisible());
    await ref('choice').selectOption('asteroids');
    assert.equal(await ref('measured-width').inputValue(), '251');
    await resizeBeforeMenu(page, 375, 812);
    await checkAccessibility(page, 'Cabinet scale, stock and door · narrow');
    assert.ok(await ref('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth));
    const download = page.waitForEvent('download');
    await ref('save-check').tap();
    const contents = await readFile(required(await (await download).path()));
    await close();
    await open();
    assert.equal(await ref('measured-width').inputValue(), '');
    await load(contents);
    await status(/Loaded matching/);
    assert.equal(await ref('variant').inputValue(), 'Build A <sample>');
    assert.equal(await ref('result-height').innerText(), 'Height 0.5 mm short');
    assert.match(await ref('transfer').innerText(), /Stop/);
    await ref('measured-height').fill('0');
    await status(/measurement/);
    assert.equal(await ref('drawing-comparison').textContent(), '');
    assert.match(await ref('result-height').innerText(), /measurement/);
    assert.equal(await ref('result-width').innerText(), 'Width 1 mm total clearance');
    await ref('save-check').press('Enter');
    assert.equal(
      await ref('measured-height').evaluate((input) => input === document.activeElement),
      true,
    );
    await ref('measured-height').fill('300');
    await load(Buffer.from('private-caliper-notes'));
    await status(/valid reference check JSON/);
    assert.doesNotMatch(await ref('record-status').innerText(), /private/);
    await load(Buffer.from([0xff, 0xde]));
    await status(/UTF-8/);
    await load(Buffer.from('{}'));
    await status(/reference check JSON/);
    assert.equal(await ref('measured-height').inputValue(), '300');
    page.once('dialog', (d) => void d.accept());
    await close();
    await resizeBeforeMenu(page, 1360, 880);
    await studioChoice(page, 'Inches');
    await open();
    await load(contents);
    await status(/same studio units/);
    await ref('use-spans').click();
    assert.equal(await ref('expected-X').inputValue(), '32.001667');
    await ref('expected-stock').fill('0.75');
    await ref('measured-stock').fill('0.715');
    assert.equal(await ref('result-stock').innerText(), 'Stock 0.035 in thinner');
    await ref('resolution').fill('0.05');
    assert.match(await ref('precision').innerText(), /below one tool increment · Stock/);
    page.once('dialog', (d) => void d.accept());
    await close();
    assert.equal(await snapshot(), before);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
