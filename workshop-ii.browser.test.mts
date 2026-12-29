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
    await open();
    await status.filter({ hasText: 'Cannot read the saved workshop' }).waitFor();
    p.once('dialog', (d) => void d.dismiss());
    await local.click();
    await close.click();
    await p.locator('#cab-blanks').press('Enter');
    await p
      .locator('#blank-editor')
      .filter({ hasText: 'Cannot read the saved workshop' })
      .waitFor();
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), 'damaged');
  }));
