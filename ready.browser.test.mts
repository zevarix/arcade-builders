import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('An offline twin-dock bench record survives rework, failed imports and recovery without changing the cabinet', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    const original = await exportCabinet(p);
    const push = (id: string) => p.locator('#ready-' + id).press('Enter');
    async function save(id: string) {
      const [file] = await Promise.all([p.waitForEvent('download'), push(id)]);
      return readFile(required(await file.path()), 'utf8');
    }
    const dialog = p.locator('#ready-dialog[open]');
    async function launch() {
      await p.locator('#cab-ready').press('Enter');
      await dialog.waitFor();
    }
    await launch();
    await checkAccessibility(p, 'Workshop pre-cut review on a phone');
    await p.context().setOffline(true);
    await p.locator('#ready-check-0').press('Space');
    await push('stock');
    await p.locator('#ready-cross').fill('0.75');
    await push('review');
    assert.equal(await p.locator('#ready-check-0').isChecked(), false);
    await push('progress');
    const part = dialog.locator('.wr-list > details').first();
    await part.locator('summary').first().press('Enter');
    const stage = p.locator('#ready-stage-0-0');
    await stage.selectOption('Done');
    await push('stock');
    await p.locator('#ready-kerf').fill('0.1');
    await push('progress');
    await part.locator('summary').first().press('Enter');
    await push('verify-0');
    assert.equal(await stage.inputValue(), 'Done');
    await part.locator('details summary').press('Enter');
    await p.locator('#ready-date-0').fill('2026-12-28');
    await p.locator('#ready-reason-0').fill('Edge <split> & chipped');
    p.once('dialog', (d) => void d.accept());
    await push('replace-0');
    await part.getByText(/Replacement recorded/).waitFor();
    assert.equal(await stage.inputValue(), 'Pending');
    await stage.selectOption('Skipped');
    assert.equal(
      await dialog.evaluate((d) =>
        [d, ...d.querySelectorAll('.dialog-body,.wr-content')].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
      true,
    );
    const data = await save('save');
    assert.ok(data.includes('arcade-workshop-v1'));
    const report = await save('report');
    assert.ok(report.includes('P01-R1') && report.includes('Edge &lt;split&gt; &amp; chipped'));
    await push('close');
    await dialog.waitFor({ state: 'detached' });
    await launch();
    const restore = (body: string) =>
      p.locator('#ready-file').setInputFiles({
        name: 'workshop.json',
        mimeType: 'application/json',
        buffer: Buffer.from(body),
      });
    await restore(data);
    await p.locator('#ready-status').filter({ hasText: 'Loaded matching' }).waitFor();
    await restore(data.replace(/"cabinet":"[a-f0-9]+"/, '"cabinet":"other"'));
    await p.locator('#ready-status').filter({ hasText: 'matching cabinet revision' }).waitFor();
    await restore(data.slice(1));
    await p.locator('#ready-status').filter({ hasText: 'Invalid workshop' }).waitFor();
    assert.equal(await save('save'), data);
    await push('progress');
    await part.locator('summary').first().press('Enter');
    assert.equal(await stage.inputValue(), 'Skipped');
    await push('close');
    await dialog.waitFor({ state: 'detached' });
    await p.context().setOffline(false);
    assert.deepEqual(await exportCabinet(p), original);
  }));
