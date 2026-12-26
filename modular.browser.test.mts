import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { captureFailure } from './tests/browser-diagnostics.mts';
import { tab, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { parseEnclosureFile } from './.build/editor/editor/enclosure-measurements.mjs';

for (const phone of [false, true]) {
  const device = phone ? 'phone' : 'desktop';
  void test(
    'modular case · resize, relocate, cancel, undo, save and reopen on ' + device,
    async () => {
      const browser = await browserEngine.launch({ headless: true });
      const server = await serve();
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const origin = 'http://127.0.0.1:' + address.port;
      const context = await browser.newContext(
        phone ? touchContext : { viewport: { width: 1320, height: 960 } },
      );
      const page = await context.newPage();
      page.setDefaultTimeout(9000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const f = (name: string) => page.locator('#enclosure-' + name);
      const modal = page.locator('#modular-dialog');
      const variant = page.locator('#modular-variant');
      async function open() {
        await tab(page, 'panel');
        await page.locator('#plan-enclosure').click();
        await f('expand').click();
      }
      async function waitFor(text: string) {
        await page.waitForFunction(
          (message) => document.getElementById('enclosure-status')?.textContent?.includes(message),
          text,
        );
      }
      async function connector() {
        await f('install-item').selectOption('osm-mini-port');
        assert.equal(await f('install-x').inputValue(), '3');
        assert.equal(await f('install-y').inputValue(), '11');
      }
      try {
        await page.goto(origin);
        await studioChoice(page, 'Millimeters');
        const source = await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
        await open();
        await f('modular').click();
        await variant.selectOption('mini');
        const width = page.locator('#modular-width');
        assert.equal(await width.inputValue(), '250');
        await width.fill('0');
        assert.ok(await page.locator('#modular-apply').isDisabled());
        await width.fill('256');
        assert.match(await page.locator('#modular-feedback').innerText(), /overhang/);
        assert.ok(
          await modal
            .locator('.dialog-body')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await checkAccessibility(page, 'modular case picker ' + device);
        await page.locator('#modular-apply').click();
        await waitFor('Custom modular plan');
        assert.match(await f('checks').innerText(), /Review conflict/);
        const port = f('lid-model').locator('[data-lid-solid="osm-mini-port"]');
        await port.first().waitFor({ state: 'attached' });
        await f('add-post').click();
        await waitFor('Added a post');
        assert.match(
          await f('hardware-counts').innerText(),
          /M4 standoffs × 5.*M4 face bolts × 10/,
        );
        assert.equal(await f('install-item').inputValue(), 'osm-mini-post-5');
        assert.equal(await f('install-state').inputValue(), 'unknown');
        await f('install-remove').click();
        await waitFor('Installation item removed');
        assert.match(await f('hardware-counts').innerText(), /M4 standoffs × 4.*M4 face bolts × 8/);
        assert.equal(await f('install-item').locator('[value="osm-mini-post-5"]').count(), 0);
        const before = await port.first().getAttribute('d');
        assert.equal(await page.locator('[data-installed="required-empty"]').count(), 4);
        await f('install-item').selectOption('osm-mini-port');
        await f('install-x').fill('3');
        await f('install-y').fill('11');
        await f('preview').click();
        await waitFor('Installation preview updated');
        assert.match(await f('install-detail').innerText(), /Conflict.*M4 axis/);
        assert.notEqual(await port.first().getAttribute('d'), before);
        await f('modular').press('Enter');
        await variant.selectOption('slim');
        await page.keyboard.press('Escape');
        await modal.waitFor({ state: 'detached' });
        await connector();
        await f('modular').click();
        await variant.selectOption('slim');
        await page.locator('#modular-apply').click();
        await waitFor('Custom modular plan');
        await f('undo').click();
        await connector();
        await f('redo').click();
        await f('install-item').selectOption('osm-slim-port');
        await f('undo').click();
        await connector();
        const download = page.waitForEvent('download');
        await f('export').click();
        const bytes = await readFile(required(await (await download).path()));
        const saved = await parseEnclosureFile(bytes.toString('utf8'));
        assert.equal(saved.source.design.panel.width, 256 / 25.4);
        await f('save').click();
        await waitFor('Saved enclosure');
        await f('close').click();
        await page.reload();
        await studioChoice(page, 'Millimeters');
        await open();
        await connector();
        assert.equal(
          await page.evaluate(() => localStorage.getItem('arcade-planner/design-v7')),
          source,
        );
        await f('new').click();
        await f('import').setInputFiles({
          name: 'custom.enclosure.json',
          mimeType: 'application/json',
          buffer: bytes,
        });
        await waitFor('Imported enclosure preview');
        await connector();
        assert.deepEqual(errors, []);
      } catch (error) {
        await captureFailure([page]);
        throw error;
      } finally {
        await context.close();
        await browser.close();
        server.close();
      }
    },
  );
}
