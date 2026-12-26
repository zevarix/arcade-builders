import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { dxfExample } from './tests/dxf-fixture.mts';

async function run(check: (p: Page) => Promise<void>) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      acceptDownloads: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage(),
      errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    context.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#studio-subject').waitFor();
    const fixture = dxfExample();
    const first = fixture.parts[0];
    assert.ok(first);
    first.label = 'A <sample>';
    const design = JSON.stringify(fixture);
    await page.locator('#file').setInputFiles({
      name: 'asymmetric.json',
      mimeType: 'application/json',
      buffer: Buffer.from(design),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const stored = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v11'));
    const before = await stored();
    assert.ok(before);
    await check(page);
    assert.deepEqual(errors, []);
    assert.equal(await stored(), before);
  } finally {
    await browser.close();
    server.close();
  }
}
async function download(p: Page, selector: string) {
  const ready = p.waitForEvent('download');
  await p.click(selector);
  const path = await (await ready).path();
  assert.ok(path);
  return readFile(path, 'utf8');
}
void test('Panel sections follow the CAD origin, show blind material and save a standalone report offline', () =>
  run(async (p) => {
    await menu(p, 'Export', 'CAD DXF');
    await p.selectOption('#dxf-units', 'in');
    const trigger = p.locator('#dxf-section'),
      dialog = p.locator('#panel-section');
    await trigger.press('Enter');
    await dialog.waitFor();
    const spans = p.locator('#section-spans'),
      offset = p.locator('#section-offset');
    assert.equal(Number(await offset.inputValue()), 8);
    assert.match(await spans.innerText(), /0.5 in remaining/);
    assert.match(await spans.innerText(), /Through opening/);
    await p.selectOption('#section-axis', 'y');
    assert.equal(Number(await offset.inputValue()), 3);
    assert.match(await spans.innerText(), /0.625 in remaining/);
    await offset.fill('18');
    assert.ok(await p.locator('#section-save').isDisabled());
    assert.equal(await spans.count(), 0);
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await p.waitForFunction(() => document.activeElement?.id === 'dxf-section');
    await p.selectOption('#dxf-units', 'mm');
    await trigger.click();
    await dialog.waitFor();
    await p.setViewportSize({ width: 375, height: 820 });
    await offset.fill('101.6');
    assert.match(await spans.innerText(), /12.7 mm remaining/);
    assert.match(await dialog.innerText(), /Blind group pocket/);
    await checkAccessibility(p, 'Panel cross section narrow');
    assert.ok(
      await dialog.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await p.context().setOffline(true);
    await offset.fill('203.2');
    const html = await download(p, '#section-save');
    assert.match(html, /A &lt;sample&gt;/);
    assert.match(html, /Unknown bore/);
    assert.match(html, /12.7 mm remaining/);
    assert.doesNotMatch(html, /<script|<button|<sample>/i);
    const copy = await p.context().newPage();
    await copy.setContent(html);
    assert.equal(await copy.locator('svg').count(), 2);
    assert.equal(await copy.locator('#section-spans').innerText(), await spans.innerText());
    await copy.close();
    await p.getByRole('button', { name: 'Back to DXF' }).tap();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await p.isChecked('#dxf-reviewed'), false);
  }));
