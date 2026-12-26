import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { browserEngine } from './tests/browser-engine.mts';
import { serve } from './scripts/serve.mts';
import { studioChoice, menu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';

void test('upright front corners can be added, dragged, removed and restored under a fixed ledge', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1400, height: 940 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const at = (id: string) => page.locator('#cab-' + id);
    const edit = async (id: string, value: string) => {
      await at(id).fill(value);
      await at(id).press('Tab');
    };
    const save = async () => {
      const output = page.waitForEvent('download');
      await menu(page, 'File', 'Export cabinet JSON');
      return readFile(required(await (await output).path()), 'utf8');
    };
    await page.goto(origin);
    await studioChoice(page, 'Cabinet');
    await at('bind').check();
    await at('example').click();
    await edit('base', '18.8157');
    await at('step').locator('summary').click();
    assert.match(await at('step').innerText(), /9.1843 in overhang/);
    await at('step-square').press('Enter');
    const grips = at('drawing').locator('[data-station]');
    assert.equal(await grips.count(), 9);
    assert.equal(await at('step-depth').inputValue(), '18.8157');
    assert.equal(await at('step-height').inputValue(), '30.5');
    await at('step-add').tap();
    assert.equal(await grips.count(), 10);
    await at('step-remove').click();
    assert.equal(await grips.count(), 9);
    const handle = required(await at('drawing').locator('[data-station="8"] .knob').boundingBox());
    const x = handle.x + handle.width / 2,
      y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y + 15, { steps: 4 });
    await page.mouse.up();
    assert.ok(Number(await at('step-depth').inputValue()) > 18.8157);
    assert.ok(Number(await at('step-height').inputValue()) < 30.5);
    await at('undo').click();
    assert.equal(await at('step-depth').inputValue(), '18.8157');
    await edit('base', '20');
    assert.equal(await at('step-depth').inputValue(), '20');
    await at('undo').click();
    await edit('step-height', '35');
    assert.equal(await at('step-height').inputValue(), '30.5');
    await checkAccessibility(page, 'Editable front profile');
    await at('views').getByText('3D', { exact: true }).click();
    await at('tab-cab-surfaces').click();
    await page.locator('#surface-all').click();
    await at('stage').locator('[data-front-return]').first().waitFor({ state: 'attached' });
    const json = await save(),
      c = await cabinetCodec.parse(json);
    assert.deepEqual(c.shell.returns, [
      { y: 18.8157, z: 30.5 },
      { y: 28, z: 30.5 },
    ]);
    assert.equal(c.shell.run, 12);
    await at('save').click();
    await at('message').filter({ hasText: 'Saved' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await at('stage').locator('[data-front-return]').first().waitFor({ state: 'attached' });
    assert.equal(await save(), json);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
