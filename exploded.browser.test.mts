import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { menu, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';

void test('assembly separation, inspection and offline print keep the unsaved cabinet intact', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
    });
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    await p.goto('http://127.0.0.1:' + address.port);
    await studioChoice(p, 'Cabinet');
    await p.selectOption('#cab-starter', 'wide');
    await p.click('#cab-example');
    const exportCabinet = async () => {
      const file = p.waitForEvent('download');
      await menu(p, 'File', 'Export cabinet JSON');
      return readFile(required(await (await file).path()), 'utf8');
    };
    const original = await exportCabinet();
    await p.press('#cab-assembly', 'Enter');
    const dialog = p.locator('#assembly-guide');
    const view = dialog.locator('#assembly-view');
    const inspect = dialog.locator('#assembly-part');
    const gap = dialog.getByRole('slider', { name: 'Separation' });
    const first = view.locator('[data-piece="1"]').first();
    const before = await first.getAttribute('d');
    await gap.press('Home');
    assert.equal(await gap.inputValue(), '0');
    assert.notEqual(await first.getAttribute('d'), before);
    await dialog.getByRole('button', { name: 'Next', exact: true }).click();
    assert.equal(await inspect.inputValue(), '3');
    await inspect.selectOption('2');
    assert.match(await dialog.getByRole('status').innerText(), /Right side/);
    assert.equal(await dialog.locator('#assembly-step').inputValue(), '0');
    await dialog.getByRole('checkbox').check();
    assert.equal(await first.count(), 0);
    await dialog.getByRole('button', { name: 'Reset view' }).click();
    assert.equal(await first.getAttribute('d'), before);
    const orbit = dialog.getByRole('slider', { name: 'Orbit' });
    await orbit.press('ArrowRight');
    assert.equal(await orbit.inputValue(), '33');
    await resizeBeforeMenu(p, 320, 812);
    await dialog.locator('summary').tap();
    assert.ok(await dialog.getByText(/Restore fasteners/).isVisible());
    assert.ok(
      await dialog.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await checkAccessibility(p, 'Assembly guide · narrow');
    const print = p.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Save printable guide' }).tap();
    const html = await readFile(required(await (await print).path()), 'utf8');
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await resizeBeforeMenu(p, 1360, 880);
    assert.equal(await exportCabinet(), original);
    const printContext = await browser.newContext({ viewport: { width: 320, height: 812 } });
    const offline = await printContext.newPage();
    await offline.context().setOffline(true);
    await offline.setContent(html);
    assert.ok(await offline.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await offline.emulateMedia({ media: 'print' });
    assert.ok(await offline.getByRole('heading', { name: 'Service and reassembly' }).isVisible());
    assert.ok((await offline.locator('article svg').count()) >= 4);
    assert.ok(
      await offline.getByRole('table', { name: 'Parts for step 1', exact: true }).isVisible(),
    );
  } finally {
    await browser.close();
    server.close();
  }
});
