import assert from 'node:assert/strict';
import { test } from 'node:test';
import { studioChoice } from '../workspace.mts';
import { inStudio, openGallery, exportCabinet } from '../legend-browser.mts';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';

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
      if (legend.id === 'dock-32')
        assert.match(await gallery.locator('.lg-detail').innerText(), /Assembled 69 in high/);
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await gallery.waitFor({ state: 'hidden' });
      const summaryText = await page.locator('#cab-summary').innerText();
      assert.doesNotMatch(summaryText, /Deck -?\d+\.\d{3}/, legend.id);
      assert.doesNotMatch(await page.locator('#cab-guide').innerText(), /\d+\.\d{4,}/, legend.id);
      if (legend.id === 'dock-32') {
        const before = await exportCabinet(page);
        await page.locator('#cab-tab-cab-equipment').click();
        for (const label of ['Millimeters', 'Inches'] as const) {
          await studioChoice(page, label);
          for (const field of await page
            .locator('#cab-equipment input[type=number]:visible')
            .all()) {
            await field.focus();
            await field.blur();
          }
        }
        assert.deepEqual(await exportCabinet(page), before);
        await page.locator('#cab-tab-cab-shape').click();
      }
      await page.locator('#cab-ready').click();
      await dialog.waitFor();
      await dialog.getByText(legend.workshop).first().waitFor();
      assert.ok((await dialog.innerText()).includes(legend.workshop), legend.id);
      const count = await dialog.locator('#ready-count').innerText();
      assert.ok(count.includes(' · ' + expected + ' parts · '), legend.id + ' · ' + count);
      await dialog.locator('#ready-stock').click();
      const summary = await dialog.locator('#ready-placement').innerText();
      assert.ok(summary.includes(' of ' + stockSchedule(cabinet).length + ' blanks '), legend.id);
      assert.doesNotMatch(summary, /\b1 sheets\b/);
      if (await dialog.locator('#ready-placement.wr-alert').count()) {
        assert.match(summary, /At least [1-9]\d* sheets? · \d+ of \d+ blanks unplaced/);
        assert.ok(await dialog.locator('#ready-placement.wr-alert').isVisible(), legend.id);
        assert.ok(
          await dialog
            .locator('details[open] summary')
            .filter({ hasText: 'Review excluded panels' })
            .isVisible(),
          legend.id,
        );
      } else assert.match(summary, /All blanks placed/);
      if (legend.id === 'super-sprint') {
        assert.match(summary, /10 of 12 blanks unplaced/);
        await dialog.getByText('Review excluded panels · 10').waitFor();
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
