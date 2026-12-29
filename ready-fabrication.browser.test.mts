import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';

for (const size of ['desktop', 'phone'] as const)
  void test(
    'Dock stock survives a workshop save for both sticks and the shared receiver · ' + size,
    () =>
      inStudio(size, async (p) => {
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const ready = (id: string) => p.locator('#ready-' + id);
        const groups = ready('fabrication').locator('summary');
        const enter = async () => {
          await p.locator('#cab-ready').press('Enter');
          await ready('dock').click();
          await groups.nth(0).waitFor();
        };
        await enter();
        await groups.nth(0).click();
        await ready('C1-joint').selectOption('Sides through');
        await ready('C1-floor').selectOption('Inset');
        await ready('C1-walls-thickness').fill('0.5');
        await ready('C1-base-thickness').fill('0.25');
        await ready('C1-top-material').fill('Birch');
        assert.match(await ready('fabrication').innerText(), /17 in × 11 in/);
        await groups.nth(1).click();
        assert.equal(await ready('C2-top-material').inputValue(), '');
        await ready('C2-top-material').fill('Maple');
        await groups.nth(2).click();
        await ready('RX-mode').selectOption('Separate base');
        await ready('RX-width').fill('38');
        await ready('RX-2-mode').selectOption('Buy set');
        await ready('RX-2-hardware').fill('Right supports');
        await ready('C1-T-progress').selectOption('Prepared');
        assert.equal(await ready('C2-T-progress').inputValue(), 'Pending');
        assert.ok(
          await ready('C2-B-progress').evaluate((e) => e.clientWidth >= 120),
          'Show the full progress label',
        );
        assert.ok(await ready('fabrication').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
        if (size === 'desktop') await checkAccessibility(p, 'Dock fabrication');
        if (size === 'phone')
          await ready('dialog').locator('summary').filter({ hasText: 'Save options' }).click();
        await ready('local').click();
        await ready('status').filter({ hasText: 'saved on device' }).waitFor();
        await ready('close').click();
        await ready('dialog').waitFor({ state: 'detached' });
        await enter();
        assert.equal(await ready('C1-top-material').inputValue(), 'Birch');
        assert.equal(await ready('C2-top-material').inputValue(), 'Maple');
        assert.equal(await ready('C1-T-progress').inputValue(), 'Prepared');
        assert.equal(await ready('RX-width').inputValue(), '38');
        assert.equal(await ready('RX-2-hardware').inputValue(), 'Right supports');
        await groups.nth(0).click();
        await ready('C1-top-thickness').fill('0.75');
        assert.equal(await ready('C1-T-progress').inputValue(), 'Recheck');
      }),
  );
