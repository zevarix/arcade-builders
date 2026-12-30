import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';

for (const size of ['desktop', 'phone'] as const) {
  void test(
    'Full-screen workshop follows both cases, service, checks and BOM without changing the cabinet · ' +
      size,
    () =>
      inStudio(size, async (p) => {
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const before = await exportCabinet(p);
        await p.press('#cab-assembly', 'Enter');
        const dialog = p.locator('#assembly-guide[open]'),
          wide = dialog.locator('#assembly-fullscreen');
        const activate = async (id: string) => {
          const b = dialog.locator('#assembly-' + id);
          if (size === 'phone') await b.tap();
          else await b.press('Enter');
        };
        const layout = async () => {
          const box = required(await dialog.boundingBox()),
            viewport = required(p.viewportSize());
          assert.ok(
            Math.abs(box.width - viewport.width) <= 1 &&
              Math.abs(box.height - viewport.height) <= 1,
            JSON.stringify(box),
          );
          assert.ok(
            await dialog
              .locator('.dialog-body')
              .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
          );
        };
        await activate('fullscreen');
        await layout();
        await activate('tab-steps');
        await dialog.locator('#assembly-part').selectOption('M4');
        await activate('tab-kit');
        const kit = dialog.locator('#assembly-kit');
        assert.equal(await kit.locator('#assembly-kit-step').inputValue(), '5');
        assert.equal(await kit.locator('[data-kit-stock^="C"]').count(), 12);
        assert.equal(await kit.locator('[data-kit-stock^="RX"]').count(), 3);
        assert.equal(await kit.locator('[data-kit-order="control:button"]').count(), 1);
        assert.match(await kit.locator('[data-kit-order="control:button"]').innerText(), /12 each/);
        await kit.locator('[data-kit-order="control:button"] button').click();
        const stock = dialog.locator('#assembly-stock');
        assert.equal(await stock.getByRole('searchbox').inputValue(), 'control:button');
        assert.equal(await stock.locator('[data-stock-id="control:button"]').count(), 1);
        await activate('tab-kit');
        await kit.getByRole('button', { name: 'Inspect M2', exact: true }).click();
        assert.equal(await dialog.locator('#assembly-part').inputValue(), 'M2');
        await activate('tab-kit');
        await kit.getByText('Previous step', { exact: true }).click();
        await kit.getByText('Previous step', { exact: true }).click();
        assert.match(await kit.locator('[data-kit-stock="P07"]').innerText(), /Held/);
        await kit.locator('summary').filter({ hasText: 'Workshop checks' }).click();
        assert.match(await kit.locator('.ak-review details[open]').innerText(), /P08/);
        await layout();
        await checkAccessibility(p, 'Assembly · tools and open checks · ' + size);
        await kit.getByText('View guided step', { exact: true }).click();
        assert.equal(await dialog.locator('#assembly-step').inputValue(), '3');
        await dialog.locator('#assembly-motion > details summary').click();
        await dialog.getByText('Review service tools', { exact: true }).click();
        assert.match(await kit.getByRole('status').innerText(), /Service 1/);
        await kit.getByText('Next step', { exact: true }).click();
        await kit.getByText('Next step', { exact: true }).click();
        assert.equal(await kit.locator('[data-kit-stock^="C"]').count(), 12);
        await activate('tab-stock');
        await activate('tab-kit');
        assert.match(await kit.getByRole('status').innerText(), /Service 3/);
        if (size === 'phone') {
          for (const viewport of [
            { width: 820, height: 1024 },
            { width: 1024, height: 768 },
            { width: 690, height: 320 },
          ]) {
            await p.setViewportSize(viewport);
            await layout();
            assert.match(await kit.getByRole('status').innerText(), /Service 3/);
          }
          await kit.locator('[data-kit-order] button').last().focus();
          await p.keyboard.press('Escape');
          assert.equal(await wide.getAttribute('aria-pressed'), 'false');
          const box = required(await wide.boundingBox());
          assert.ok(box.y >= 0 && box.y + box.height <= 320);
          await wide.press('Enter');
          await p.setViewportSize({ width: 320, height: 690 });
        }
        await activate('tab-steps');
        const download = p.waitForEvent('download');
        await dialog.getByText('Save printable guide', { exact: true }).click();
        const html = await readFile(required(await (await download).path()), 'utf8');
        assert.match(html, /Suggested tools/);
        assert.match(html, /Player 1/);
        assert.match(html, /Player 2/);
        assert.match(html, /Record each controller slot/);
        if (size === 'phone') await wide.tap();
        else await p.keyboard.press('Escape');
        assert.equal(await wide.getAttribute('aria-pressed'), 'false');
        assert.equal(await wide.evaluate((e) => document.activeElement === e), true);
        await p.keyboard.press('Escape');
        // The open attribute clears before the close handler restores focus.
        await p.locator('#assembly-guide').waitFor({ state: 'detached' });
        assert.equal(await p.locator('#cab-assembly:focus').count(), 1);
        assert.deepEqual(await exportCabinet(p), before);
      }),
  );
}
