import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { structuralMembers } from './.build/editor/editor/structure-geometry.mjs';
import { stockSchedule } from './.build/editor/editor/construction-stock.mjs';

void test('Each of the 51 Gallery starts opens Workshop Ready with the matching mockup check and part count', () =>
  inStudio('desktop', async (page) => {
    assert.equal(legends.length, 51);
    assert.equal(new Set(legends.map((l) => l.workshop)).size, 51);
    const dialog = page.locator('#ready-dialog[open]');
    for (const legend of legends) {
      const cabinet = await buildLegend(legend);
      const expected = stockSchedule(cabinet).length + structuralMembers(cabinet).length;
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + legend.id + '"]').click();
      await gallery.locator('.lg-detail').getByText(legend.workshop).first().waitFor();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await gallery.waitFor({ state: 'hidden' });
      await page.locator('#cab-ready').click();
      await dialog.waitFor();
      await dialog.getByText(legend.workshop).first().waitFor();
      assert.ok((await dialog.innerText()).includes(legend.workshop), legend.id);
      const count = await dialog.locator('#ready-count').innerText();
      assert.ok(count.includes(' · ' + expected + ' parts · '), legend.id + ' · ' + count);
      await dialog.locator('#ready-stock').click();
      const summary = await dialog.locator('#ready-placement').innerText();
      assert.ok(
        summary.includes(' of ' + stockSchedule(cabinet).length + ' blanks placed'),
        legend.id,
      );
      assert.doesNotMatch(summary, /\b1 sheets\b/);
      if (legend.id === 'super-sprint') {
        assert.match(summary, /2 of 12 blanks placed · 10 excluded/);
        await dialog.getByText('Review excluded panels · 10').click();
        const link = dialog.locator('details[open] button').first();
        const name = (await link.innerText()).split(' · ')[0] ?? '';
        await link.click();
        assert.ok(
          await page
            .locator('select:focus')
            .evaluate(
              (e, name) =>
                e instanceof HTMLSelectElement && e.labels?.[0]?.textContent?.startsWith(name),
              name,
            ),
        );
      }
      await dialog.locator('#ready-close').click();
      await dialog.waitFor({ state: 'hidden' });
    }
  }));
