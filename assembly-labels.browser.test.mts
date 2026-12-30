import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const)
  void test(
    'Assembly labels separate both sticks, skip preview pins and print calibrated pairs · ' + size,
    () =>
      inStudio(size, async (p) => {
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const labels = p.locator('#assembly-labels');
        const open = async () => {
          await p.press('#cab-assembly', 'Enter');
          await p.press('#assembly-tab-labels', 'Enter');
          await labels.locator('#al-group').selectOption('');
        };
        await open();
        assert.equal(await labels.locator('.al-pair').count(), 2);
        await labels.locator('#al-holds summary').press('Enter');
        assert.match(await labels.innerText(), /Unconnected/);
        assert.doesNotMatch(await labels.innerText(), /GP2|Raspberry Pi Pico/);
        await p.keyboard.press('Escape');
        await studioChoice(p, 'Wiring');
        await p.press('#wire-auto', 'Enter');
        const groups = p.locator('.aw-group[data-panel^="dock:"]');
        await groups.first().waitFor();
        assert.equal(await groups.count(), 2);
        for (const [index, g] of (await groups.all()).entries()) {
          await g.locator('.aw-board').selectOption('+pico');
          await g.locator('.aw-prefix').fill('STICK' + (index + 1));
          await g.locator('.aw-chain').check();
        }
        await p.click('#auto-wire-apply');
        await p.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
        await studioChoice(p, 'Cabinet');
        await open();
        assert.match(await labels.innerText(), /46 pairs · 92 labels · 0 unresolved/);
        for (const i of [1, 2]) {
          await p.selectOption('#al-group', { index: i });
          assert.equal(await labels.locator('[data-kind=signal]').count(), 12);
          assert.equal(await labels.locator('[data-kind=return]').count(), 9);
          assert.equal(await labels.locator('[data-kind=plug]').count(), 1);
          const content = await labels.innerText();
          assert.ok(content.includes('Junction STICK' + i + '-G'));
          assert.ok(!content.includes('STICK' + (3 - i)));
          assert.ok(
            await p
              .locator('#assembly-guide .dialog-body')
              .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          );
        }
        await checkAccessibility(p, 'Wire label preview · ' + size);
        const downloading = p.waitForEvent('download');
        await p.press('#al-save', 'Enter');
        const html = await readFile(required(await (await downloading).path()), 'utf8');
        assert.match(html, /STICK2-S/);
        assert.doesNotMatch(html, /STICK1/);
        const sheet = await p.context().newPage();
        await sheet.setContent(html);
        assert.equal(await sheet.locator('article.pair div').count(), 46);
        assert.ok(
          await sheet.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        );
        await sheet.emulateMedia({ colorScheme: 'dark' });
        assert.equal(
          await sheet.evaluate(() => getComputedStyle(document.body).color),
          'rgb(241, 244, 250)',
        );
        await sheet.emulateMedia({ media: 'print' });
        assert.equal(
          await sheet.evaluate(() => getComputedStyle(document.body).backgroundColor),
          'rgb(255, 255, 255)',
        );
        const calibration = sheet.locator('.cal');
        assert.deepEqual(
          await calibration.evaluate((el) => {
            const style = getComputedStyle(el);
            return [style.width, style.height, style.boxSizing];
          }),
          ['192px', '192px', 'border-box'],
        );
        // Firefox can return a fractional pixel in the transformed viewport rectangle.
        const square = required(await calibration.boundingBox());
        for (const side of [square.width, square.height]) {
          assert.ok(Math.abs(side - 192) < 0.001, 'Expected a 2-inch side, got ' + side + 'px');
        }
        await sheet.close();
        await labels.getByRole('button', { name: 'Inspect part M3' }).press('Enter');
        assert.equal(await p.inputValue('#assembly-part'), 'M3');
        await p.press('#assembly-tab-labels', 'Enter');
        assert.equal(
          await p.locator('#al-group').evaluate((el: HTMLSelectElement) => el.selectedIndex),
          2,
        );
        await p.keyboard.press('Escape');
        await studioChoice(p, 'Wiring');
        assert.match(await p.innerText('#art-status'), /42 wires/);
      }),
  );
