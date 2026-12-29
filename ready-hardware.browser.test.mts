import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('A phone can record one detachable lever, verify it explicitly, then reopen its checks on substitution', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    const before = await exportCabinet(p);
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-hardware').press('Enter');
    const count = p.locator('#ready-hardware-count');
    await count.filter({ hasText: '0 measured' }).waitFor();
    const item = p.locator('.wr-hardware').first();
    await item.locator('summary').press('Enter');
    await item.getByRole('combobox').selectOption('As planned');
    const measure = item.getByRole('checkbox', { name: /I compared/ });
    const install = item.getByRole('checkbox', { name: /I checked installation/ });
    assert.ok(await install.isDisabled());
    assert.ok(await measure.isDisabled());
    await item.getByLabel(/Actual model/).fill('Bench lever');
    await item.getByLabel(/Measured opening/).fill('1');
    await item.getByLabel(/Recess depth/).fill('0');
    await item.getByLabel(/Measured clearance/).fill('0.5');
    await item.getByLabel(/Fastener size/).fill('Clip');
    await item.getByLabel(/Fit evidence/).fill('Bench assembly');
    await measure.check();
    assert.ok(!(await install.isChecked()));
    await install.check();
    assert.match(await count.innerText(), /1 measured · 1 installation checked/);
    await checkAccessibility(p, 'Workshop hardware and machining on a phone');
    assert.ok(
      await p
        .locator('#ready-dialog .wr-content')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.locator('#ready-dialog .wr-tools summary').press('Enter');
    await p.locator('#ready-local').press('Enter');
    await p.locator('#ready-status').filter({ hasText: 'saved on device' }).waitFor();
    await p.locator('#ready-close').press('Enter');
    await p.locator('#ready-dialog').waitFor({ state: 'detached' });
    assert.deepEqual(await exportCabinet(p), before);
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-hardware').press('Enter');
    await item.locator('summary').press('Enter');
    await install.waitFor();
    assert.ok(await install.isChecked());
    await item.getByRole('combobox').selectOption('Substitute');
    assert.ok(!(await install.isChecked()));
    assert.ok(!(await measure.isChecked()));
    assert.match(await item.innerText(), /Reconcile the model/);
    assert.match(await count.innerText(), /0 measured · 0 installations checked/);
  }));
