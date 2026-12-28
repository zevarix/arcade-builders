import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import type { Page } from 'playwright';

async function session(phone: boolean, run: (p: Page) => Promise<void>) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...(phone
        ? { ...touchContext, viewport: { width: 320, height: 780 }, colorScheme: 'dark' as const }
        : { viewport: { width: 1360, height: 900 } }),
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const p = await context.newPage();
    const errors: string[] = [];
    p.on('pageerror', (err) => errors.push(err.message));
    p.setDefaultTimeout(12000);
    await p.goto('http://127.0.0.1:' + address.port);
    await p.locator('#studio-subject').waitFor();
    await run(p);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
async function fields(p: Page, values: Record<string, string>) {
  for (const [key, v] of Object.entries(values)) await p.fill('#el-' + key, v);
}
void test('Cabinet electronics compares strip loads, locates a short cable and prints the measured route offline', () =>
  session(false, async (p) => {
    await studioChoice(p, 'Cabinet');
    await p.click('#cab-example');
    await p.click('#cab-tab-cab-equipment');
    await p.press('#cab-electronics', 'Enter');
    await p.click('#el-add-device');
    await p.selectOption('#el-kind', 'supply');
    await fields(p, {
      name: 'Test output',
      outputV: '12',
      limitA: '0.6',
      source: 'Recorded test limits',
      x: '2',
      y: '4',
      z: '6',
    });
    await p.selectOption('#el-evidence', 'published');
    await p.press('#el-apply', 'Enter');
    await p.click('#el-add-device');
    await p.selectOption('#el-kind', 'strip');
    await fields(p, {
      name: 'Canopy',
      inputV: '12',
      amps: '0.4',
      source: 'Measured test current',
      quantity: '2',
      length: '12',
      channels: '3',
      x: '5',
      y: '8',
      z: '6',
    });
    await p.selectOption('#el-evidence', 'measured');
    await checkAccessibility(p, 'Electronics device measurements');
    await p.click('#el-apply');
    assert.match(await p.innerText('#el-detail'), /Total 24 in/);
    await p.click('#el-add-lead');
    await p.selectOption('#el-from', { label: 'Test output' });
    await p.selectOption('#el-to', { label: 'Canopy' });
    await fields(p, { name: 'Canopy power', connector: 'Service plug', slack: '2', cut: '8' });
    await p.click('#el-waypoint');
    await fields(p, { 'point-0': 'Corner', 'p0-x': '5', 'p0-y': '4', 'p0-z': '6' });
    await p.click('#el-apply');
    assert.match(await p.innerText('#el-detail'), /Estimate 9 in/);
    assert.match(await p.innerText('#el-detail'), /shorter than the route/);
    await p.click('#el-tab-checks');
    assert.match(await p.innerText('#el-content'), /0.8 A exceeds the recorded limit of 0.6 A/);
    await p.click('#el-tab-trace');
    await p.selectOption('#el-filter', 'power');
    await p.locator('#el-map [data-lead]').press('Enter');
    assert.equal(await p.locator('#el-map .linked').count(), 2);
    assert.match(await p.innerText('#el-content'), /2 devices · 1 connection ·/);
    assert.ok(await p.locator('#el-map').evaluate((el) => el.clientWidth >= 360));
    await checkAccessibility(p, 'Electronics trace and route');
    const download = p.waitForEvent('download');
    await p.click('#el-guide');
    const html = await readFile(required(await (await download).path()), 'utf8');
    const offline = await p.context().newPage();
    await offline.context().setOffline(true);
    await offline.setContent(html);
    await offline.emulateMedia({ media: 'print' });
    assert.equal(await offline.locator('svg').count(), 1);
    assert.match(await offline.innerText('body'), /Corner/);
    assert.match(await offline.innerText('body'), /Difference -1 in/);
    await offline.context().setOffline(false);
    await offline.close();
    await p.keyboard.press('Escape');
    const saved = await exportCabinet(p);
    assert.equal(saved.schemaVersion, 11);
    assert.equal(saved.electronics?.leads[0]?.cut, 8);
    await p.click('#cab-undo');
    assert.equal((await exportCabinet(p)).electronics?.leads.length, 0);
    await p.click('#cab-redo');
    assert.deepEqual(await exportCabinet(p), saved);
    await menu(p, 'Edit', 'Electronics Studio');
    await p.click('#el-tab-leads');
    await p.click('#el-edit');
    await fields(p, { 'p0-x': '3' });
    await p.click('#el-apply');
    await p.keyboard.press('Escape');
    assert.equal((await exportCabinet(p)).electronics?.leads[0]?.cut, 8);
  }));
void test('Phone draft keeps dock slots distinct, supports cancellation and survives a cabinet save and reload', () =>
  session(true, async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').tap();
    await gallery.getByRole('button', { name: 'Use cabinet' }).tap();
    const before = await exportCabinet(p);
    await menu(p, 'Edit', 'Electronics Studio');
    await p.tap('#el-draft');
    await p.selectOption('#el-filter', 'usb');
    assert.ok((await p.locator('#el-map [data-lead]').count()) >= 3);
    await p.tap('#el-tab-devices');
    await p.tap('#el-edit');
    await p.fill('#el-name', 'Discard this');
    await p.keyboard.press('Escape');
    await p.locator('#el-form').waitFor({ state: 'detached' });
    await p.tap('#el-add-lead');
    await p.selectOption('#el-kind', 'air');
    await p.tap('#el-waypoint');
    assert.ok(await p.locator('#el-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await checkAccessibility(p, 'Air waypoints on a phone');
    await p.tap('#el-cancel');
    await p.tap('#el-tab-checks');
    await checkAccessibility(p, 'Electronics checks on a phone');
    await p.keyboard.press('Escape');
    const after = await exportCabinet(p);
    assert.deepEqual(after.mount, before.mount);
    const plan = required(after.electronics);
    assert.equal(
      new Set(plan.devices.filter((d) => d.part.startsWith('panel:dock:')).map((d) => d.part)).size,
      2,
    );
    assert.ok(!plan.devices.some((d) => d.label === 'Discard this'));
    assert.ok(!plan.leads.some((l) => l.kind === 'air'));
    await menu(p, 'File', 'Save cabinet');
    await p.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await p.reload();
    await studioChoice(p, 'Cabinet');
    await p.locator('#cab-stage').waitFor();
    assert.deepEqual(await exportCabinet(p), after);
  }));
