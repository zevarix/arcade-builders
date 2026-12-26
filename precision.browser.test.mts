import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { chooseControl, menu, tab, studioChoice, resizeBeforeMenu } from './tests/workspace.mts';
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
    const design = JSON.stringify(dxfExample());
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

void test('An offset pocket distinguishes flat and rotated outlines, rejects crossing edges and cancels cleanly', () =>
  run(async (p) => {
    await chooseControl(p, 'a');
    await tab(p, 'selected');
    await p.click('#recess-edit');
    await p.click('#recess-dialog summary');
    const feedback = () => p.locator('#recess-feedback').innerText();
    await p.selectOption('#retainer-kind', 'rectangle');
    const angle = p.getByRole('spinbutton', { name: 'Clockwise angle (°)', exact: true });
    await angle.waitFor();
    await p.fill('#retainer-width', '1.22');
    await p.fill('#retainer-height', '1.22');
    assert.match(await feedback(), /crosses the pocket wall/);
    await p.fill('#retainer-angle', '45');
    assert.match(await feedback(), /Minimum wall gap/);
    await p.selectOption('#retainer-kind', 'hex');
    await p.fill('#retainer-flats', '1.2');
    await p.setViewportSize({ width: 360, height: 820 });
    await p.selectOption('#retainer-kind', 'custom');
    await p.fill('#retainer-corners', '0 0\n1 1\n0 1\n1 0');
    assert.match(await feedback(), /cross/);
    assert.ok(await p.locator('#recess-apply').isDisabled());
    await p.fill('#retainer-corners', '-.61 -.61\n.61 -.61\n.61 .61\n-.61 .61');
    await p.locator('#retainer-plan polygon').waitFor();
    assert.ok(await p.locator('#recess-apply').isEnabled());
    await checkAccessibility(p, 'Measured contact on mobile');
    await p.locator('#recess-dialog').getByRole('button', { name: 'Cancel' }).tap();
    await p.locator('#recess-dialog details').waitFor({ state: 'detached' });
    await resizeBeforeMenu(p, 1360, 880);
    await studioChoice(p, 'Millimeters');
    await tab(p, 'selected');
    await p.click('#recess-edit');
    await p.click('#recess-dialog summary');
    await p.selectOption('#retainer-kind', 'rectangle');
    await angle.waitFor();
    await p.getByRole('spinbutton', { name: 'Contact width (mm)', exact: true }).fill('30.988');
    await p.fill('#retainer-height', '30.988');
    await angle.fill('45');
    assert.match(await feedback(), /Minimum wall gap/);
    await p.keyboard.press('Escape');
    await p.locator('#recess-dialog details').waitFor({ state: 'detached' });
  }));

async function download(p: Page, selector: string) {
  const ready = p.waitForEvent('download');
  await p.click(selector);
  const path = await (await ready).path();
  assert.ok(path);
  return readFile(path, 'utf8');
}
void test('Private CAD inspection compares actual coordinates, protects edits and restores a matching record offline', () =>
  run(async (p) => {
    await menu(p, 'Export', 'CAD DXF');
    await p.selectOption('#dxf-units', 'mm');
    await p.locator('#dxf-inspect').press('Enter');
    const rec = p.locator('#cad-inspection'),
      status = rec.locator('[role="status"]');
    await rec.waitFor();
    await p.fill('#inspection-consumer', 'Workshop <sample>');
    await p.fill('#inspection-tolerance', '0.1000000000001');
    assert.match(
      await rec.locator('.layout-feedback[role="status"]').innerText(),
      /12 decimal places/,
    );
    await p.fill('#inspection-tolerance', '0.1');
    await p.selectOption('#inspection-contour', '1');
    await p.fill('#inspection-value-0', '76.2');
    await p.fill('#inspection-value-1', '101.6');
    assert.match(await p.locator('#inspection-result-0').innerText(), /Within tolerance/);
    assert.match(await p.locator('#inspection-result-1').innerText(), /Outside tolerance/);
    await p.selectOption('#inspection-contour', '6');
    assert.match(await rec.innerText(), /Scheduled blind depth/);
    await p.setViewportSize({ width: 375, height: 820 });
    await checkAccessibility(p, 'CAD inspection narrow');
    assert.ok(
      await rec.locator('.dialog-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.context().setOffline(true);
    const json = await download(p, '#inspection-save'),
      html = await download(p, '#inspection-print');
    assert.match(html, /Workshop &lt;sample&gt;/);
    assert.match(html, /Outside tolerance/);
    assert.match(html, /Unchecked/);
    const file = (s: string) =>
      p
        .locator('#inspection-file')
        .setInputFiles({ name: 'cad.json', mimeType: 'application/json', buffer: Buffer.from(s) });
    await file(json.replace('"units":"mm"', '"units":"in"'));
    await status.filter({ hasText: 'matching CAD' }).waitFor();
    p.once('dialog', (d) => void d.dismiss());
    await p.keyboard.press('Escape');
    assert.ok(await rec.isVisible());
    await p.fill('#inspection-notes', 'new notes');
    p.once('dialog', (d) => void d.accept());
    await file(json);
    await status.filter({ hasText: 'Loaded matching' }).waitFor();
    await p.selectOption('#inspection-contour', '1');
    assert.equal(await p.locator('#inspection-value-1').inputValue(), '101.6');
    await p.locator('#inspection-back').tap();
    await rec.waitFor({ state: 'detached' });
    await p.locator('#dxf-inspect:focus').waitFor();
    assert.ok(await p.locator('#dxf-download').isDisabled());
  }));
