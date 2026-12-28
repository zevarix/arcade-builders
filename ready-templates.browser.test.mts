import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { openGallery } from './tests/legend-browser.mts';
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
    await p.fill('#ready-paper-overlap', '0.5');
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
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
