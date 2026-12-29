import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { readArtZip } from './.build/editor/editor/art-archive.mjs';

void test('Device save, reload, Sheet layout, Budget and packet agree on a private Dock compact 32 job', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await p.locator('#cab-save').click();
    await p.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    const name = await p.locator('#cab-name').inputValue();
    const ready = (key: string) => p.locator('#ready-' + key);
    const open = async () => {
      await p.locator('#cab-ready').press('Enter');
      await ready('stock').click();
    };
    await open();
    await ready('width').fill('60');
    await ready('decision-7').selectOption('Replaced');
    const spec = p.locator('.wr-spec');
    await spec.nth(7).locator('summary').click();
    await ready('material-7').fill('Clear acrylic');
    await ready('thickness-7').fill('0.125');
    await ready('basis-7').selectOption('Measured');
    await ready('source-7').fill('Private glazing order');
    await spec.nth(4).locator('summary').click();
    await ready('thickness-4').fill('0.47');
    assert.equal(await ready('thickness-5').inputValue(), '0.75');
    await checkAccessibility(p, 'Workshop per-piece stock and sourcing');
    const summary = await ready('placement').innerText();
    assert.match(summary, /1 accounted for separately/);
    await ready('local').click();
    await ready('status').filter({ hasText: 'saved on device' }).waitFor();
    const id = required(/[0-9a-f]{12}/.exec(await ready('status').innerText())?.[0]);
    await ready('close').click();
    await p.reload();
    await p.locator('#resume-cabinet').click();
    // The inspector is attached before the asynchronous cabinet read finishes.
    // Wait for the stage and verify the saved selection before sending Enter.
    await p.locator('#cab-stage').waitFor();
    assert.equal(await p.locator('#cab-name').inputValue(), name);
    await open();
    assert.equal(await ready('placement').innerText(), summary);
    assert.equal(await ready('thickness-4').inputValue(), '0.47');
    assert.equal(await ready('source-7').inputValue(), 'Private glazing order');
    const download = p.waitForEvent('download', { timeout: 45000 });
    await ready('packet').click();
    const packet = await download;
    assert.equal(packet.suggestedFilename(), 'shop-' + id + '.zip');
    const files = readArtZip(await readFile(required(await packet.path())));
    const read = (key: string) => new TextDecoder().decode(required(files.get(key)));
    assert.ok(read('read-first.txt').includes(id));
    assert.match(read('workshop.json'), /Private glazing order/);
    assert.ok(files.has('proof.pdf'));
    await ready('close').click();
    await p.locator('#cab-blanks').press('Enter');
    await p
      .locator('#blank-editor')
      .filter({ hasText: 'Saved Workshop revision ' + id })
      .waitFor();
    assert.equal(await p.locator('#blank-width').inputValue(), '60');
    await p.keyboard.press('Escape');
    await studioChoice(p, 'Budget');
    await p.locator('#cost-scope').selectOption('cabinet');
    await p.locator('.cost-row').filter({ hasText: 'Placed only' }).first().waitFor();
    assert.equal(await p.locator('.cost-row').filter({ hasText: 'P08' }).count(), 1);
    await p.locator('#cost-tab-project').click();
    const csv = p.waitForEvent('download');
    await p.locator('#cost-csv').click();
    assert.doesNotMatch(
      await readFile(required(await (await csv).path()), 'utf8'),
      /Private glazing order/,
    );
  }));

void test('Unreadable records and competing saves are reported before any device copy can be lost', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-43"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    const open = () => p.locator('#cab-ready').press('Enter');
    const local = p.locator('#ready-local');
    const close = p.locator('#ready-close');
    const status = p.locator('#ready-status');
    await open();
    await local.click();
    await status.filter({ hasText: 'saved on device' }).waitFor();
    const key = required(
      await p.evaluate(() =>
        Object.keys(localStorage).find((k) => k.startsWith('arcade-planner/workshop/')),
      ),
    );
    await p.evaluate((k) => localStorage.setItem(k, 'damaged'), key);
    await local.click();
    await status.filter({ hasText: 'changed in another tab' }).waitFor();
    await close.click();
    await p.locator('#ready-dialog').waitFor({ state: 'detached' });
    await open();
    await status.filter({ hasText: 'Cannot read the saved workshop' }).waitFor();
    await local.click();
    await p.locator('#ready-cancel').click();
    await close.click();
    await p.locator('#cab-blanks').press('Enter');
    await p
      .locator('#blank-editor')
      .filter({ hasText: 'Cannot read the saved workshop' })
      .waitFor();
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), 'damaged');
  }));

void test('Mixed sheet sizes follow Gravity lane through cuts, save, temporary previews, print and Budget', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="pinball"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-stock').click();
    const extra = p.locator('#ready-alternate');
    assert.equal(await extra.inputValue(), '');
    await extra.selectOption('60x96');
    assert.match(
      await p.locator('#ready-placement').innerText(),
      /At least 4 sheets · 2 of 12 blanks unplaced. Review exclusions before buying./,
    );
    await p.locator('#ready-local').click();
    await p.locator('#ready-status').filter({ hasText: 'saved on device' }).waitFor();
    await p.locator('#ready-sequence').press('Enter');
    for (const width of [48, 60]) {
      await p
        .locator('#ready-cut-view summary')
        .filter({ hasText: width + ' in × 96 in' })
        .first()
        .waitFor();
    }
    // Move to Sheet layout as soon as the dialog closes, before its queued close event.
    await p.locator('#ready-dialog').evaluate((dialog) => {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        document.getElementById('cab-blanks')?.focus();
      });
      observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    });
    await p.locator('#ready-close').click();
    await p.locator('#ready-dialog').waitFor({ state: 'detached' });
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'cab-blanks');
    await p.keyboard.press('Enter');
    const preview = p.locator('#blank-alternate');
    assert.equal(await preview.inputValue(), '60x96');
    const diagrams = (width: number) =>
      p.locator('#blank-editor svg[viewBox="0 0 ' + width + ' 96"]');
    assert.equal(await diagrams(60).count(), 3);
    assert.equal(await diagrams(48).count(), 1);
    const download = p.waitForEvent('download');
    await p.locator('#blank-print').click();
    const layout = await readFile(required(await (await download).path()), 'utf8');
    assert.equal(layout.match(/viewBox="0 0 60 96"/g)?.length, 3);
    assert.equal(layout.match(/viewBox="0 0 48 96"/g)?.length, 1);
    await preview.selectOption('');
    assert.equal(await diagrams(60).count(), 0);
    assert.match(await p.locator('#blank-editor').innerText(), /Temporary preview/);
    await p.keyboard.press('Escape');
    await studioChoice(p, 'Budget');
    await p.locator('#cost-scope').selectOption('cabinet');
    for (const width of [48, 60]) {
      await p
        .locator('.cost-row')
        .filter({ hasText: width + ' in × 96 in' })
        .first()
        .waitFor();
    }
  }));

void test('Autosave preserves the previous workshop through a partial measurement and a second edit', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    const r = (key: string) => page.locator('#ready-' + key);
    const saved = () =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith('arcade-planner/workshop/'))
          .map((k) => localStorage.getItem(k))
          .join(''),
      );
    await page.locator('#cab-ready').press('Enter');
    await r('stock').click();
    const cross = r('cross');
    await cross.fill('0.75');
    await r('autosave').click();
    await r('status').filter({ hasText: 'saved on device' }).waitFor();
    const before = await saved();
    assert.match(before, /"cross":0.75/);
    await cross.selectText();
    await cross.press('-');
    // Engines that reject the partial number outright still exercise the
    // invalid-state guard on an optional input with an empty underlying value.
    if (await cross.evaluate((e) => e instanceof HTMLInputElement && e.validity.valid)) {
      await cross.evaluate((e) => {
        if (!(e instanceof HTMLInputElement)) throw Error('Missing measurement');
        e.value = '';
        e.setCustomValidity('Incomplete measurement');
        e.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    assert.equal(await saved(), before);
    await r('kerf').fill('0.15');
    assert.equal(await saved(), before);
    await r('close').click();
    await r('cancel').click();
    await cross.evaluate((e) => {
      if (e instanceof HTMLInputElement) e.setCustomValidity('');
    });
    await cross.fill('0.5');
    assert.match(await saved(), /"cross":0.5/);
    await cross.fill('');
    assert.match(await saved(), /"cross":null/);
  }));
