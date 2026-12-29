import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { required } from './tests/tooling-helpers.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('On a narrow screen, print and record an isolated profile for each detachable stick, then retest after stock changes', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    await p.locator('#cab-ready').press('Enter');
    const push = (id: string) => p.locator('#ready-' + id).press('Enter');
    await push('samples');
    const choose = p.locator('#ready-sample-choice');
    await choose.waitFor();
    const dialog = p.locator('#ready-dialog');
    await checkAccessibility(p, 'Workshop scrap samples');
    for (const id of ['T1C1B', 'T2C1B']) {
      await choose.selectOption(id);
      assert.ok(
        await dialog.evaluate((d) =>
          [d, ...d.querySelectorAll('.dialog-body,.wr-content')].every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
        ),
      );
      const [file] = await Promise.all([p.waitForEvent('download'), push('sample-pdf')]);
      assert.ok(file.suggestedFilename().includes(id));
      const pdf = await PDFDocument.load(await readFile(required(await file.path())));
      assert.equal(pdf.getPageCount(), 1);
      await p.locator('#ready-sample-note').fill(id + ' <scrap>');
      await p.locator('#ready-sample-outcome').selectOption('Fits sample');
      await push('sample-record');
      await dialog.getByText(/Measure both axes of the printed square/).waitFor();
      await p.locator('#ready-sample-scale').press('Space');
      await push('sample-record');
      await dialog.getByText(id + ' <scrap>').waitFor();
      assert.equal(await dialog.locator('scrap').count(), 0);
    }
    await push('review');
    assert.equal(await p.locator('#ready-check-0').isChecked(), false);
    await push('stock');
    await p.locator('#ready-kerf').fill('0.1');
    await push('samples');
    await choose.selectOption('T1C1B');
    assert.match(await dialog.innerText(), /Retest · Earlier revision/);
    assert.doesNotMatch(await dialog.innerText(), /T2C1B <scrap>/);
  }));
