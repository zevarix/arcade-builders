import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { browserEngine } from './tests/browser-engine.mts';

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
    const beforeDraft = await save('save');
    await p.locator('#ready-date-0').fill('2026-12-28');
    await p.locator('#ready-reason-0').fill('Edge <split> & chipped');
    assert.match(await dialog.locator('#ready-drafts').innerText(), /1 unrecorded draft/);
    const native: string[] = [];
    p.on('dialog', (d) => {
      native.push(d.message());
      void d.dismiss();
    });
    const pendingSave = save('save');
    await push('confirm');
    assert.equal(await pendingSave, beforeDraft);
    await push('stock');
    await dialog.locator('#ready-width').waitFor();
    assert.match(await dialog.locator('#ready-count').innerText(), /1 unrecorded draft/);
    await push('progress');
    assert.equal(await p.locator('#ready-date-0').inputValue(), '2026-12-28');
    assert.equal(await p.locator('#ready-reason-0').inputValue(), 'Edge <split> & chipped');
    await p.keyboard.press('Escape');
    await p.locator('#ready-cancel:focus').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('#ready-confirmation').waitFor({ state: 'detached' });
    assert.ok(await dialog.isVisible());
    await push('discard-0');
    await push('cancel');
    assert.equal(await p.locator('#ready-date-0').inputValue(), '2026-12-28');
    await push('replace-0');
    await push('confirm');
    assert.deepEqual(native, []);
    await part.getByText(/Replacement recorded/).waitFor();
    const cleared = p.locator('#ready-date-0');
    assert.equal(await cleared.inputValue(), '');
    assert.ok(await cleared.evaluate((e) => e instanceof HTMLInputElement && e.validity.valid));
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
    assert.ok(data.includes('arcade-workshop-v2'));
    assert.equal(data.split('Edge <split> & chipped').length, 2);
    assert.ok(await dialog.locator('#ready-drafts').isHidden());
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

void test('A hidden invalid replacement date reopens its part and takes focus before leaving Progress', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-progress').press('Enter');
    const part = p.locator('#ready-dialog .wr-list > details').first();
    const date = p.locator('#ready-date-0');
    const search = p.locator('#ready-search');
    await part.locator('summary').first().press('Enter');
    await part.locator('details summary').press('Enter');
    if (browserEngine.name() === 'chromium') {
      await date.pressSequentially('12');
      assert.ok(await date.evaluate((e) => e instanceof HTMLInputElement && e.validity.badInput));
    } else {
      // Native date segments differ by engine. Exercise the same invalid event.
      await date.evaluate((e) => {
        if (e instanceof HTMLInputElement) e.setCustomValidity('Incomplete date');
      });
    }
    await part.locator('details summary').press('Enter');
    await part.locator('summary').first().press('Enter');
    await search.fill('no matching parts');
    assert.ok(await part.isHidden());
    await p.locator('#ready-stock').press('Enter');
    assert.equal(await search.inputValue(), '');
    assert.ok(await date.isVisible());
    assert.ok(await date.evaluate((e) => e === document.activeElement));
    assert.match(await p.locator('#ready-status').innerText(), /Replacement date/);
    await date.evaluate((e) => {
      if (e instanceof HTMLInputElement) e.setCustomValidity('');
    });
    await date.fill('2026-12-28');
    await p.locator('#ready-stock').press('Enter');
    await p.locator('#ready-width').waitFor();
    await p.locator('#ready-progress').press('Enter');
    assert.equal(await date.inputValue(), '2026-12-28');
  }));

void test('Short Workshop Ready windows expose file actions, retain the missing part and focus an invalid margin', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-43"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    const push = (id: string) => p.locator('#ready-' + id).press('Enter');
    await p.locator('#cab-ready').press('Enter');
    await p.setViewportSize({ width: 640, height: 450 });
    await push('find-missing');
    const filter = p.locator('#ready-missing-part');
    assert.ok(await filter.evaluate((e) => e === document.activeElement));
    assert.match(await filter.locator('option').first().innerText(), /All parts · 134/);
    const rows = filter.locator('..').locator('..').locator('li');
    assert.equal(await rows.count(), 134);
    await filter.selectOption('Display housing / left stock');
    const current = p.locator('#ready-dialog h3:visible');
    assert.equal(await current.innerText(), 'Display housing / left stock');
    assert.match(await current.locator('..').locator('li').first().innerText(), /≈2\.886 in/);
    await p.locator('#ready-precision').check();
    assert.match(await current.locator('..').locator('li').first().innerText(), /2\.886125952 in/);
    await push('stock');
    const margin = p.locator('#ready-edge');
    for (const n of ['24', '25']) {
      await margin.fill(n);
      await push('review');
      assert.ok(await margin.evaluate((e) => e === document.activeElement));
      assert.equal(await margin.getAttribute('aria-invalid'), 'true');
      assert.match(await p.locator('#ready-status').innerText(), /less than 24 in/);
    }
    await margin.fill('0.25');
    assert.equal(await margin.getAttribute('aria-invalid'), 'false');
    await push('review');
    assert.equal(await filter.inputValue(), 'Display housing / left stock');
    await filter.selectOption('');
    for (const size of [
      { width: 479, height: 450 },
      { width: 520, height: 450 },
      { width: 640, height: 450 },
      { width: 844, height: 390 },
    ]) {
      await p.setViewportSize(size);
      await rows.nth(90).scrollIntoViewIfNeeded();
      const visible = await p.locator('#ready-dialog').evaluate((dialog) => {
        const tabs = dialog.querySelector('.wr-tabs')?.getBoundingClientRect();
        const body = dialog.querySelector('.dialog-body')?.getBoundingClientRect();
        return (
          !!tabs &&
          !!body &&
          tabs.bottom <= body.top + 1 &&
          [...dialog.querySelectorAll('.wr-actions button')].every((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.top >= body.bottom &&
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth
            );
          })
        );
      });
      assert.ok(visible);
    }
    await p.locator('#ready-close').tap();
    await p.locator('#ready-confirm').tap();
    await p.locator('#ready-dialog').waitFor({ state: 'detached' });
  }));
