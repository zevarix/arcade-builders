import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { studioChoice } from './tests/workspace.mts';

async function open(p: Page) {
  await p.evaluate(() => {
    document.documentElement.dataset['padReads'] = '0';
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        document.documentElement.dataset['padReads'] = '1';
        return [];
      },
    });
  });
  const gallery = await openGallery(p);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await studioChoice(p, 'Wiring');
  await p.press('#wire-controller-studio', 'Enter');
  await p.press('#controller-tab-live', 'Enter');
  const box = p.locator('#cl-batocera');
  await box.locator(':scope > summary').press('Enter');
  await box.locator('.cl-host-tests').waitFor();
  return box;
}

for (const size of ['desktop', 'phone'] as const) {
  void test(
    'Batocera · ' + size + ' · private two-stick reports, restore and retest without polling',
    () =>
      inStudio(size, async (p) => {
        const box = await open(p);
        const action = (name: string) => box.getByRole('button', { name, exact: true }).click();
        const status = box.locator('p[role=status]');
        const selectors = box.locator('.cl-host-tests select');
        const reboot = box.getByLabel(/Restart Batocera/);
        const p1 = box.getByLabel(/P1 · Reconnect/);
        const p2 = box.getByLabel(/P2 · Reconnect/);
        const blue = box.getByLabel(/P2 · Dock · Player 2/);
        const red = box.getByLabel(/P1 · Dock · Player 1/);
        const notes = box.getByLabel(/Date, observations/);
        const host = box.getByLabel(/Batocera host, version and game/);
        const saved = () =>
          p.evaluate(() =>
            Object.keys(localStorage).filter((k) => k.startsWith('arcade-builders:batocera:')),
          );
        assert.equal(await selectors.count(), 14);
        assert.ok(await p1.isDisabled());
        assert.equal(await p2.inputValue(), 'Untested');
        assert.equal(await box.locator('li').count(), 24);
        await host.fill('Bench · Batocera test game');
        await red.fill('Red USB');
        await blue.fill('red usb ');
        assert.ok(await p2.isDisabled());
        await blue.fill('Blue USB');
        await p1.selectOption('Passed');
        await p2.selectOption('Failed');
        await reboot.selectOption('Skipped');
        await notes.fill('Reconnect <twins> & recheck.\nNew observation.');
        await box.getByText('Planned inputs', { exact: true }).click();
        const overflow = await box.evaluate((e) => e.scrollWidth - e.clientWidth);
        assert.ok(overflow < 2, 'Host panel overflow ' + overflow);
        await checkAccessibility(p, 'Batocera controls · ' + size);
        assert.deepEqual(await saved(), []);
        p.once('dialog', (d) => void d.dismiss());
        await p.press('#controller-tab-firmware', 'Enter');
        assert.equal(await p2.inputValue(), 'Failed');
        await action('Save on device');
        assert.match(await status.innerText(), /Saved on this device/);
        assert.equal((await saved()).length, 1);
        await p.press('#controller-tab-firmware', 'Enter');
        await p.press('#controller-tab-live', 'Enter');
        await box.locator(':scope > summary').press('Enter');
        assert.equal(await p2.inputValue(), 'Untested');
        assert.equal(await blue.inputValue(), '');
        await action('Restore check');
        assert.equal(await p1.inputValue(), 'Passed');
        assert.equal(await p2.inputValue(), 'Failed');
        assert.equal(await reboot.inputValue(), 'Skipped');
        assert.equal(await blue.inputValue(), 'Blue USB');
        assert.equal(await notes.inputValue(), 'Reconnect <twins> & recheck.\nNew observation.');
        async function download(name: string) {
          const event = p.waitForEvent('download');
          await action(name);
          return readFile(required(await (await event).path()), 'utf8');
        }
        const text = await download('Download JSON');
        assert.match(text, /Blue USB/);
        const html = await download('Printable HTML');
        assert.match(html, /Reconnect &lt;twins&gt; &amp; recheck/);
        assert.match(html, /P2 · Reconnect/);
        assert.match(html, /Failed/);
        p.once('dialog', (d) => void d.accept());
        await action('Forget check');
        assert.equal((await saved()).length, 0);
        await blue.fill('Rear hub');
        assert.equal(await p2.inputValue(), 'Untested');
        assert.equal(await reboot.inputValue(), 'Untested');
        const file = box.locator('input[type=file]');
        const load = (contents: string) =>
          file.setInputFiles({
            name: 'report.json',
            mimeType: 'application/json',
            buffer: Buffer.from(contents),
          });
        await load('{}');
        await status.filter({ hasText: 'Invalid Batocera' }).waitFor();
        assert.equal(await blue.inputValue(), 'Rear hub');
        p.once('dialog', (d) => void d.accept());
        await load(text);
        await status.filter({ hasText: 'Loaded manual observations' }).waitFor();
        assert.equal(await p2.inputValue(), 'Failed');
        assert.equal((await saved()).length, 0);
        await p.locator('.cl-selectors select').nth(1).selectOption({ label: 'One player' });
        await box.locator('.cl-host-tests').waitFor();
        assert.equal(await selectors.count(), 7);
        await load(text);
        await status.filter({ hasText: 'Different panel order' }).waitFor();
        assert.equal(await host.inputValue(), '');
        assert.equal(await p.evaluate(() => document.documentElement.dataset['padReads']), '0');
      }),
  );
}
void test('Batocera · a blocked storage write keeps the open form and private JSON usable', () =>
  inStudio('desktop', async (p) => {
    const box = await open(p);
    const host = box.getByLabel(/Batocera host, version and game/);
    await host.fill('Temporary host');
    await p.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Storage full', 'QuotaExceededError');
      };
    });
    await box.getByRole('button', { name: 'Save on device' }).click();
    await box.getByText(/Storage unavailable/).waitFor();
    p.once('dialog', (d) => void d.dismiss());
    await p.locator('#controller-studio .dialog-close').click();
    assert.ok(await box.isVisible());
    const download = p.waitForEvent('download');
    await box.getByRole('button', { name: 'Download JSON' }).click();
    const text = await readFile(required(await (await download).path()), 'utf8');
    assert.match(text, /Temporary host/);
    assert.equal(await host.inputValue(), 'Temporary host');
  }));
