import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const)
  void test(
    'First build · private discrepancy, report, restore, player isolation and Budget shortcut · ' +
      size,
    () =>
      inStudio(size, async (p) => {
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const original = await exportCabinet(p);
        const open = async () => {
          await p.press('#cab-ready', 'Enter');
          await p.click('#ready-first');
          await p.click('#ready-log > summary');
        };
        const report = async (id: string) => {
          const wait = p.waitForEvent('download');
          await p.click('#ready-' + id);
          return readFile(required(await (await wait).path()), 'utf8');
        };
        await open();
        await p.click('#ready-fit > summary');
        for (const i of [1, 2]) {
          const stick = p.locator('#ready-fit-C' + i);
          await stick.locator(':scope > summary').click();
          assert.match(await stick.innerText(), /USB · Trace/);
          await stick.locator('.wr-fit-part > summary').first().click();
          assert.match(await stick.innerText(), /No project wire/);
        }
        const html = await report('fit-print');
        assert.match(html, /Dock 1 · Player 1.*Dock 2 · Player 2/s);
        await p.click('#ready-fit > summary');
        await p.selectOption('#ready-affected', 'C2 · Player 2');
        const steps = p.locator('.wr-first ol > li > .group-hint');
        const before = await steps.allTextContents();
        await p.click('#ready-add-issue');
        const after = await steps.allTextContents();
        for (const i of [2, 5]) assert.notEqual(after[i], before[i]);
        const log = p.locator('#ready-log');
        const pass = log.getByRole('button', { name: 'Passed · close' });
        await log.getByLabel('Expected').fill('Flush');
        await log.getByLabel('Observed').fill('Private <gap>');
        assert.ok(await pass.isDisabled());
        assert.ok(
          await p
            .locator('#ready-dialog .dialog-body')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await checkAccessibility(p, 'First build log ' + size);
        await p.click('#ready-review');
        await p
          .locator('.wr-content')
          .getByText(/open discrepancies/)
          .first()
          .waitFor();
        if (size === 'phone') await p.click('.wr-tools > summary');
        await p.click('#ready-local');
        await p.locator('#ready-status').filter({ hasText: 'saved on device' }).waitFor();
        await p.click('#ready-close');
        await p.locator('#ready-dialog').waitFor({ state: 'detached' });
        await open();
        await log.getByText(/C2 · Player 2 · Open/).click();
        assert.equal(await log.getByLabel('Observed').inputValue(), 'Private <gap>');
        for (const result of ['Failed · keep open', 'Passed · close']) {
          await log.getByLabel('Corrective work').fill('Reseat');
          await log
            .getByLabel('Retest evidence')
            .fill(result.startsWith('Failed') ? 'Gap remains' : 'Fits after correction');
          await log.getByRole('button', { name: result }).click();
        }
        assert.match(await log.innerText(), /0 open of 1/);
        assert.deepEqual(await steps.allTextContents(), before);
        const bench = await report('report');
        assert.match(bench, /Private &lt;gap&gt;.*Gap remains.*Fits after correction/s);
        await log.getByRole('button', { name: 'Reopen' }).click();
        assert.deepEqual(await steps.allTextContents(), after);
        assert.ok(await pass.isDisabled());
        await report('save');
        await p.click('#ready-shopping');
        await p.locator('#first-shopping[open]').waitFor();
        await p.keyboard.press('Escape');
        await studioChoice(p, 'Cabinet');
        assert.deepEqual(await exportCabinet(p), original);
      }),
  );
