import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { cabinetSnapshot } from './.build/editor/editor/sheet-plan.mjs';
import { newWorkshop } from './.build/editor/editor/ready-record.mjs';
import { workshopKey } from './.build/editor/editor/ready-presence.mjs';
import { required } from './tests/tooling-helpers.mts';

void test('Stock inspection and the current bill of materials stay linked across views on a phone', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    const before = await exportCabinet(p);
    const { doc, digest } = await cabinetSnapshot(before);
    const w = newWorkshop(doc, digest);
    required(w.parts[0]).source = 'Sheet <img src=bad>';
    const key = workshopKey(digest),
      json = JSON.stringify(w);
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [key, json] as const);
    const open = async () => {
      await p.press('#cab-assembly', 'Enter');
      await p.locator('#assembly-tab-exploded').press('End');
      await p.keyboard.press('Enter');
    };
    await open();
    const stock = p.locator('#assembly-stock');
    await stock.waitFor();
    assert.match(await stock.innerText(), /10 of 12 blanks placed/);
    assert.match(await stock.innerText(), /Sheet <img src=bad>/);
    assert.equal(await stock.locator('img').count(), 0);
    assert.equal(await stock.locator('[data-stock-id^=C]').count(), 12);
    await stock.getByRole('searchbox').fill('C2-B');
    await stock.getByText('Inspect part M4').tap();
    assert.equal(await p.inputValue('#assembly-part'), 'M4');
    await p.getByText('Show stock row', { exact: true }).tap();
    assert.equal(await stock.locator('[data-selected]').count(), 5);
    assert.equal(
      await stock.locator('li[data-stock-id]').first().getAttribute('data-stock-id'),
      'C2-L',
    );
    await p.locator('#assembly-tab-wiring').tap();
    const tools = p.locator('#assembly-wiring .tr-tools');
    await tools.getByText('Player 1', { exact: true }).tap();
    await p.locator('#assembly-tab-usb').tap();
    await p
      .locator('#assembly-usb [aria-current="true"]')
      .getByText('Dock · Player 1', { exact: true })
      .waitFor();
    await p.locator('#assembly-tab-stock').tap();
    assert.equal(await stock.locator('[data-selected]').getAttribute('data-stock-id'), 'C1-T');
    await stock.getByText('Show bill of materials').tap();
    assert.match(await stock.innerText(), /Budget scope · combined/);
    const order = stock.locator('.stock-list li').first();
    const id = required(await order.getAttribute('data-stock-id'));
    assert.ok(id);
    await stock.getByRole('searchbox').fill(id);
    assert.equal(await order.getAttribute('data-stock-id'), id);
    await stock.getByRole('searchbox').clear();
    assert.ok(
      await p
        .locator('#assembly-guide .dialog-body')
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await checkAccessibility(p, 'Assembly Studio · purchases');
    await p.keyboard.press('Escape');
    await p.locator('#assembly-guide').waitFor({ state: 'detached' });
    assert.equal(await p.locator('#cab-assembly:focus').count(), 1);
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), json);
    await p.evaluate((k) => localStorage.setItem(k, '{'), key);
    await open();
    await stock.getByText(/Could not read the matching workshop/).waitFor();
    assert.equal(await stock.locator('.stock-list').count(), 0);
    await p.locator('#assembly-tab-exploded').tap();
    await p.locator('#assembly-view svg').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('#assembly-guide').waitFor({ state: 'detached' });
    assert.deepEqual(await exportCabinet(p), before);
    await p.evaluate(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('Device records blocked', 'SecurityError');
        },
      });
    });
    await open();
    await stock.getByText(/Could not read the matching workshop/).waitFor();
    assert.equal(await stock.locator('.stock-list').count(), 0);
    await p.keyboard.press('Escape');
  }));
