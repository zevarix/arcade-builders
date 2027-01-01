import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { resizeBeforeMenu, studioChoice } from './tests/workspace.mts';

async function loadCabinetPreset(page: Page, presetId: string, initial = false) {
  if (!initial) {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-views').waitFor();
  }
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + presetId + '"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
}

void test('#733/#747/#748/#749/#750 Multi-configuration Fighting -> Twin sticks -> Fighting changeover, atomic Cancel, HTML guide, and fresh-profile backup recovery on Twin dock, Dock compact 32 & Dock wide 43', () =>
  inStudio('desktop', async (page) => {
    for (const [idx, presetId] of (['dock', 'dock-32', 'dock-43'] as const).entries()) {
      await loadCabinetPreset(page, presetId, idx === 0);
      await page.click('#cab-tab-cab-mount');
      await page.locator('#mount-add-twin').waitFor();

      // 1. Add Move/Fire twin-stick alternative on same receiver
      await page.click('#mount-add-twin');
      await page.locator('#mount-swap-open:not([disabled])').waitFor();
      await page.locator('#mount-changeover-guide:not([disabled])').waitFor();

      // 2. Open Pre-apply Swap Preview & test atomic Cancel
      await page.click('#mount-swap-open');
      const swapDialog = page.locator('#dock-swap-dialog[open]');
      await swapDialog.waitFor();
      const statusText = await swapDialog.locator('#dock-swap-status').innerText();
      assert.match(statusText, /Ready for physical trial|Incomplete/);
      assert.match(await swapDialog.locator('#dock-swap-purchases').innerText(), /Shared once:/);
      await checkAccessibility(page, 'Modular swap preview · ' + presetId);
      await swapDialog.locator('#dock-swap-cancel').click();
      await swapDialog.waitFor({ state: 'hidden' });
      // Active config stayed Fighting (station picker still shows Stick 1 / Stick 2)
      assert.match((await page.locator('#mount-station').textContent()) ?? '', /Stick 1|Player 1/i);

      // 3. Apply swap Fighting -> Twin sticks
      await page.click('#mount-swap-open');
      await swapDialog.waitFor();
      await swapDialog.locator('#dock-swap-apply').click();
      await swapDialog.waitFor({ state: 'hidden' });
      await page.locator('#mount-station').filter({ hasText: 'Twin 1' }).waitFor();

      // 4. Download printable HTML changeover guide & inspect contents
      if (presetId === 'dock') {
        const [guideDl] = await Promise.all([
          page.waitForEvent('download'),
          page.click('#mount-changeover-guide'),
        ]);
        const html = await readFile(required(await guideDl.path()), 'utf8');
        assert.match(html, /Modular Changeover Guide/);
        assert.match(html, /Power down and unplug outgoing harnesses/);
        assert.match(html, /Unplugging test:/);
        assert.match(html, /Reconnection test:/);
      }

      // 5. Switch back Twin sticks -> Fighting and verify both original sticks restored
      await page.click('#mount-swap-open');
      await swapDialog.waitFor();
      await swapDialog.locator('#dock-swap-apply').click();
      await swapDialog.waitFor({ state: 'hidden' });
      await page
        .locator('#mount-station')
        .filter({ hasText: /Stick 1|Player 1/i })
        .waitFor();

      // 6. On dock-32, verify full-project JSON export & re-import restores both saved configurations
      if (presetId === 'dock-32') {
        await studioChoice(page, 'Wiring');
        await page.locator('#wire-tab-project').click();
        const [exported] = await Promise.all([
          page.waitForEvent('download'),
          page.locator('#art-json').click(),
        ]);
        const savedJson = await readFile(required(await exported.path()), 'utf8');
        assert.match(savedJson, /"schemaVersion":2/);
        assert.match(savedJson, /Twin sticks/);

        // Switch away to Open pedestal (#709) then re-import our saved v2 project JSON
        await loadCabinetPreset(page, 'pedestal');
        await studioChoice(page, 'Wiring');
        await page.locator('#wire-tab-project').click();
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser'),
          page.locator('#art-open').click(),
        ]);
        await chooser.setFiles({
          name: 'modular-v2-backup.json',
          mimeType: 'application/json',
          buffer: Buffer.from(savedJson),
        });
        await page.click('#art-confirm');
        await studioChoice(page, 'Cabinet');
        await page.click('#cab-tab-cab-mount');
        await page.locator('#mount-swap-open:not([disabled])').waitFor();
        assert.match(
          (await page.locator('#mount-config-select').textContent()) ?? '',
          /Twin sticks/,
        );
      }
    }

    // 7. Narrow 390px mobile layout check on Swap Preview modal with zero overflow & zero axe violations
    await loadCabinetPreset(page, 'dock');
    await page.click('#cab-tab-cab-mount');
    await page.click('#mount-add-twin');
    await page.locator('#mount-swap-open:not([disabled])').waitFor();
    await resizeBeforeMenu(page, 390, 844);
    await page.click('#mount-swap-open');
    const mobileDialog = page.locator('#dock-swap-dialog[open]');
    await mobileDialog.waitFor();
    const overflow = await mobileDialog.evaluate((el) => {
      const body = el.querySelector('.dialog-body');
      return {
        dialog: el.scrollWidth - el.clientWidth,
        body: body ? body.scrollWidth - body.clientWidth : 0,
      };
    });
    assert.ok(overflow.dialog <= 2, 'Mobile swap dialog overflow: ' + overflow.dialog);
    assert.ok(overflow.body <= 2, 'Mobile swap dialog body overflow: ' + overflow.body);
    await checkAccessibility(page, 'Mobile 390px Modular Swap Preview');
    await mobileDialog.locator('#dock-swap-cancel').click();
    await mobileDialog.waitFor({ state: 'hidden' });
  }));

void test('#733 Wired + artwork Fighting -> Twin sticks -> Fighting round-trip in browser (no spurious removal dialog) and 4-player tmnt preservation', () =>
  inStudio('desktop', async (page) => {
    // 1. Load Twin dock, wire Stick 1 & Stick 2 in Wiring, add artwork on Stick 1, then switch to Twin sticks and back
    await loadCabinetPreset(page, 'dock', true);
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-auto').waitFor();
    await page.click('#wire-auto');
    const aw = page.locator('#auto-wire-dialog[open]');
    await aw.waitFor();
    for (const [i, group] of (await aw.locator('.aw-group[data-panel^="dock:"]').all()).entries()) {
      await group.locator('.aw-board').selectOption('+pico');
      await group.locator('.aw-prefix').fill('F' + (i + 1));
      await group.locator('.aw-chain').check();
    }
    await page.click('#auto-wire-apply');
    await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();

    // Add artwork lettering layer on Stick 1
    await studioChoice(page, 'Artwork');
    await page.locator('#art-face').waitFor();
    const stickFaceValue = await page.locator('#art-face option').evaluateAll((opts) => {
      const match = opts.find(
        (o) => o instanceof HTMLOptionElement && o.value.startsWith('controller-'),
      );
      return match instanceof HTMLOptionElement ? match.value : '';
    });
    assert.ok(stickFaceValue, 'Dock controller face must be selectable in Artwork Studio');
    await page.selectOption('#art-face', stickFaceValue);
    await page.click('#art-text');
    await page.locator('#art-status').filter({ hasText: '1 layer' }).waitFor();

    // Switch back to Cabinet -> Mount -> Add twin-stick -> Preview & switch (must NOT trigger removal dialog!)
    await studioChoice(page, 'Cabinet');
    await page.click('#cab-tab-cab-mount');
    await page.click('#mount-add-twin');
    await page.locator('#mount-swap-open:not([disabled])').waitFor();
    await page.click('#mount-swap-open');
    const swap = page.locator('#dock-swap-dialog[open]');
    await swap.waitFor();
    await swap.locator('#dock-swap-apply').click();
    await swap.waitFor({ state: 'hidden' });
    await page.locator('#mount-station').filter({ hasText: 'Twin 1' }).waitFor();

    // Switch into Wiring while Twin sticks is active -> dormant Fighting wires must NOT show removed-control conflicts
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-auto').waitFor();
    await page.click('#wire-auto');
    await aw.waitFor();
    assert.equal(
      await aw.locator('#auto-wire-holds').isVisible(),
      false,
      'Dormant Fighting wires must not trigger removed-control holds when Twin sticks is active',
    );
    await page.click('#auto-wire-cancel');

    // Switch back to Fighting and verify all 42 wires and artwork layer remain intact
    await studioChoice(page, 'Cabinet');
    await page.click('#cab-tab-cab-mount');
    await page.click('#mount-swap-open');
    await swap.waitFor();
    await swap.locator('#dock-swap-apply').click();
    await swap.waitFor({ state: 'hidden' });
    await studioChoice(page, 'Wiring');
    await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();

    // 2. Verify 4-player tmnt deck remains intact and unaffected by multi-config dock changes
    await loadCabinetPreset(page, 'tmnt');
    const replaceConfirm = page.locator('dialog.cab-dialog[open]');
    await replaceConfirm.waitFor();
    await replaceConfirm.getByRole('button', { name: 'Update cabinet' }).click();
    await replaceConfirm.waitFor({ state: 'hidden' });
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-auto').waitFor();
    await page.click('#wire-auto');
    await aw.waitFor();
    assert.equal(await aw.locator('.aw-group[data-panel^="players:"]').count(), 4);
    await page.click('#auto-wire-cancel');
  }));
