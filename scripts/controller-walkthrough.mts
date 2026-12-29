import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { inStudio, openGallery, exportCabinet } from '../tests/legend-browser.mts';
import { studioChoice } from '../tests/workspace.mts';

async function wireSticks(page: Page) {
  await page.press('#wire-auto', 'Enter');
  const sticks = page.locator('.aw-group[data-panel^="dock:"]');
  await sticks.first().waitFor();
  assert.equal(await sticks.count(), 2);
  for (const i of [0, 1]) {
    const stick = sticks.nth(i);
    await stick.locator('.aw-board').selectOption('+pico');
    await stick.locator('.aw-chain').check();
    await stick.locator('.aw-prefix').fill('P' + (i + 1));
  }
  await page.click('#auto-wire-apply');
  await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
}

async function walkthrough(size: 'desktop' | 'phone') {
  await inStudio(size, async (p) => {
    const live = process.env['CONTROLLER_LIVE'];
    if (live) assert.match(live, /^[a-f0-9]{40}$/);
    // Fail if any view begins polling. Never read a physical gamepad.
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => {
          document.documentElement.dataset['gamepadRead'] = 'yes';
          return [];
        },
      });
    });
    const url = live ? 'https://arcade.builders/' : p.url();
    const fresh = async () => {
      await p.goto(url, { timeout: 60000 });
      if (size === 'phone') {
        assert.equal(p.viewportSize()?.width, 320);
        await p.locator('html[data-theme="dark"]').waitFor();
      }
      if (live)
        assert.equal(await p.locator('#build-id').textContent(), 'Build ' + live.slice(0, 8));
    };
    await fresh();
    const dialog = p.locator('#controller-studio[open]');
    async function layout(label: string) {
      const overflow = await dialog.evaluate((el: Element) =>
        [
          el,
          ...el.querySelectorAll('.cs-nav,.dialog-body,.dialog-body > div,.cl-banner,.cl-player'),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.id || e.className, e.scrollWidth, e.clientWidth]),
      );
      assert.deepEqual(overflow, [], label);
      assert.equal(await dialog.getByRole('alert').count(), 0, label);
    }
    assert.equal(legends.length, 51);
    let docks = 0;
    for (const l of legends) {
      const label = size + ' · ' + l.id;
      const gallery = await openGallery(p);
      await gallery.locator('[data-preset="' + l.id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await gallery.waitFor({ state: 'hidden' });
      const original = await exportCabinet(p);
      const dock = original.mount?.source.kind === 'arcade-builders-dock';
      await studioChoice(p, 'Wiring');
      if (dock) {
        await wireSticks(p);
        docks++;
      }
      await p.press('#wire-controller-studio', 'Enter');
      for (const name of ['hardware', 'install', 'firmware', 'live']) {
        const handle = dialog.locator('#controller-tab-' + name);
        if (size === 'phone') await handle.tap();
        else await handle.press('Enter');
        assert.equal(await handle.getAttribute('aria-pressed'), 'true', label);
        assert.equal(await dialog.locator('.cs-nav [aria-pressed=true]').count(), 1, label);
        const view = dialog.locator('#controller-' + name);
        await view.waitFor();
        assert.ok((await view.innerText()).trim(), label);
        await layout(label + ' · ' + name);
        if (dock && name === 'install') {
          const group = view.locator('#cs-group'),
            contact = view.locator('#cs-contact');
          const ids = new Set<string>();
          for (const i of [1, 2]) {
            await group.selectOption({ label: 'Dock · Player ' + i });
            ids.add(await group.inputValue());
            assert.equal(await contact.locator('option').count(), 21, label);
            await contact.selectOption({ index: 20 });
            assert.ok((await view.locator('.cs-info').innerText()).includes('P' + i + '-G'), label);
            await layout(label + ' · P' + i);
          }
          assert.equal(ids.size, 2, label);
        }
        if (name === 'live') {
          assert.ok(await view.getByRole('button', { name: 'Start live test' }).isVisible(), label);
          assert.equal(await view.locator('.cl-devices').isVisible(), false, label);
          if (dock) {
            assert.equal(await view.locator('.cl-player').count(), 2, label);
            assert.equal(await view.locator('.cl-contact').count(), 24, label);
          }
          assert.equal(await p.locator('html').getAttribute('data-gamepad-read'), null, label);
        }
      }
      await p.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await studioChoice(p, 'Cabinet');
      assert.deepEqual(await exportCabinet(p), original, label);
      console.log(label + ' passed');
      if (dock) await fresh();
    }
    assert.equal(docks, 3);
    console.log(size + ' · ' + legends.length + ' presets · ' + docks * 2 + ' independent sticks');
  });
}
for (const size of ['desktop', 'phone'] as const) await walkthrough(size);
