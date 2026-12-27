import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { cabinetCodec } from '../.build/editor/editor/cabinet-model.mjs';
import { serve } from '../scripts/serve.mts';
import { browserEngine, touchContext } from './browser-engine.mts';
import { required } from './tooling-helpers.mts';
import { menu } from './workspace.mts';

export async function inStudio(size: 'desktop' | 'phone', check: (page: Page) => Promise<void>) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...(size === 'phone'
        ? { ...touchContext, viewport: { width: 320, height: 690 }, colorScheme: 'dark' as const }
        : { viewport: { width: 1360, height: 900 } }),
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

export async function openGallery(page: Page) {
  await menu(page, 'File', 'New cabinet');
  await page.locator('#cab-legends').press('Enter');
  const gallery = page.locator('#legends[open]');
  await gallery.getByRole('searchbox').waitFor();
  return gallery;
}

export async function exportCabinet(page: Page) {
  const download = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return cabinetCodec.parse(await readFile(required(await (await download).path()), 'utf8'));
}
