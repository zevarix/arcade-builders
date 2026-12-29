import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { openGallery } from './tests/legend-browser.mts';
import { studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('Full-size Cabinet tiles can be proofed and the twin-stick shelf exported on a phone', async () => {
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
    const p = await context.newPage();
    p.setDefaultTimeout(18000);
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:' + address.port);
    await p.locator('#studio-subject').waitFor();
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-templates').press('Enter');
    const summary = p.locator('#ready-paper-summary');
    await summary.filter({ hasText: 'tiles plus key' }).waitFor();
    async function download(id: string) {
      const [file] = await Promise.all([
        p.waitForEvent('download'),
        p.locator('#ready-paper-' + id).press('Enter'),
      ]);
      return PDFDocument.load(await readFile(required(await file.path())));
    }
    const proof = await download('proof');
    assert.equal(proof.getPageCount(), 1);
    await p.setViewportSize({ width: 360, height: 780 });
    await p.locator('#ready-paper-view').selectOption({ label: 'Dock · shelf plan' });
    await p.locator('#ready-paper-size').selectOption({ index: 10 });
    await p.fill('#ready-paper-overlap', '0');
    assert.ok(await p.isDisabled('#ready-paper-pdf'));
    assert.ok(await p.isDisabled('#ready-paper-proof'));
    await p.locator('#ready-stock').press('Enter');
    assert.ok(
      await p.locator('#ready-paper-overlap').evaluate((e) => e === document.activeElement),
    );
    assert.match(await summary.innerText(), /Overlap must be between 0\.25 and 1\.5 in/);
    const errorColor = await summary.evaluate((e) => {
      const swatch = document.createElement('span');
      swatch.style.color = 'var(--red)';
      e.append(swatch);
      const color = getComputedStyle(swatch).color;
      swatch.remove();
      return color;
    });
    assert.equal(await summary.evaluate((e) => getComputedStyle(e).color), errorColor);
    await p.fill('#ready-paper-overlap', '0.5');
    assert.notEqual(await summary.evaluate((e) => getComputedStyle(e).color), errorColor);
    assert.equal(await p.locator('#ready-paper-overlap').getAttribute('aria-invalid'), 'false');
    await p.locator('#ready-paper-orientation').selectOption('Landscape');
    await checkAccessibility(p, 'Workshop Ready template controls');
    const body = p.locator('#ready-dialog');
    assert.ok(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    assert.ok(await body.getByText('Drawing key and review notes', { exact: true }).isVisible());
    const full = await download('pdf');
    assert.equal(full.getSubject(), proof.getSubject());
    assert.match(full.getSubject() ?? '', /^[a-f0-9]{64}$/);
    assert.deepEqual(full.getPage(0).getSize(), { width: 3456, height: 2592 });
    assert.ok(full.getPageCount() >= 2);
    await p.locator('#ready-close').press('Enter');
    await p.locator('#ready-dialog').waitFor({ state: 'detached' });
    await p.setViewportSize({ width: 1360, height: 880 });
    await studioChoice(p, 'Millimeters');
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-templates').press('Enter');
    assert.equal(await p.inputValue('#ready-paper-margin'), '9.525');
    await p.fill('#ready-paper-overlap', '38.2');
    assert.match(await summary.innerText(), /between 6\.35 and 38\.1 mm/);
    await p.fill('#ready-paper-overlap', '38.1');
    assert.ok(await p.isEnabled('#ready-paper-pdf'));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
