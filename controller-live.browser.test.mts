import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { studioChoice } from './tests/workspace.mts';

// Explicit browser fixtures, never evidence about a physical controller.
async function simulated(p: Page, mode: 'available' | 'blocked' | 'missing') {
  await p.evaluate((mode) => {
    const state = document.documentElement.dataset;
    state['calls'] = '0';
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value:
        mode === 'missing'
          ? undefined
          : () => {
              state['calls'] = String(Number(state['calls']) + 1);
              if (mode === 'blocked') throw new DOMException('Blocked by policy', 'SecurityError');
              const pad = (index: number) => {
                const code = state['pad' + index];
                if (code === 'gone') return null;
                return {
                  index,
                  id: 'Simulated twin USB pads',
                  mapping: 'standard',
                  connected: true,
                  axes: [0, code?.includes('up') ? -1 : 0],
                  buttons: Array.from({ length: 4 }, (_, i) => ({
                    pressed: code?.includes(String(i)),
                  })),
                };
              };
              return [pad(0), null, pad(2)];
            },
    });
  }, mode);
}
async function inputs(p: Page, a = '', b = '') {
  await p.evaluate(
    ([first, second]) => {
      const state = document.documentElement.dataset;
      state['pad0'] = first;
      state['pad2'] = second;
    },
    [a, b],
  );
}
const reads = (p: Page) => p.evaluate(() => document.documentElement.dataset['calls']);
async function open(p: Page, wired: boolean) {
  const gallery = await openGallery(p);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await studioChoice(p, 'Wiring');
  if (wired) {
    await p.press('#wire-auto', 'Enter');
    const docks = p.locator('.aw-group[data-panel^="dock:"]');
    await docks.first().waitFor();
    for (const [i, g] of (await docks.all()).entries()) {
      await g.locator('.aw-board').selectOption('+pico');
      await g.locator('.aw-prefix').fill('Player-' + (i + 1));
      await g.locator('.aw-chain').check();
    }
    await p.click('#auto-wire-apply');
    await p.locator('#auto-wire-dialog').waitFor({ state: 'hidden' });
  }
  await p.press('#wire-controller-studio', 'Enter');
  await p.press('#controller-tab-live', 'Enter');
  await p.locator('.cl-tester').waitFor();
  assert.equal(await p.locator('.cl-player').count(), 2);
}
const view = (p: Page) => p.locator('#controller-live');
const player = (p: Page, index: number) => p.locator('.cl-player').nth(index);
const status = (p: Page, match: RegExp) =>
  p.locator('.cl-status').filter({ hasText: match }).waitFor();
async function pressAndRelease(p: Page, i: number, button: string, match: RegExp) {
  await status(p, /^Press /);
  await inputs(p, ...(i === 0 ? [button, ''] : ['', button]));
  await status(p, /^Release P/);
  await inputs(p);
  await status(p, match);
}
void test('Live tester · simulated identical pads on two actual Dock project harnesses, press, release, swap, reconnect and stop', () => {
  return inStudio('desktop', async (p) => {
    await simulated(p, 'available');
    await open(p, true);
    assert.equal(await reads(p), '0');
    assert.equal(await view(p).locator('[data-trace-path]').count(), 2);
    await p.locator('.cl-start').press('Enter');
    for (const i of [0, 1]) {
      const box = player(p, i);
      await box.locator('.cl-pair').click();
      await pressAndRelease(p, i, '1', /paired with/);
      await box.locator('.cl-contact').filter({ hasText: / Up/ }).click();
      await box.getByText('Learn selected').click();
      await pressAndRelease(p, i, 'up', /^Learned/);
      assert.match(await box.innerText(), /Axis 1−/);
    }
    await view(p).getByText('Check both players').click();
    await status(p, /^Press .*together/);
    await inputs(p, 'up', 'up');
    await status(p, /^Release P1.*P2/);
    assert.equal(await view(p).locator('[data-contact="dir"].cl-down').count(), 2);
    assert.equal(await view(p).locator('[data-contact="pin"].cl-down').count(), 2);
    assert.equal(await view(p).locator('.cl-contact.cl-down').count(), 2);
    assert.ok(!(await view(p).innerText()).includes('Simulated twin'));
    await inputs(p);
    await status(p, /^Released.*P1.*P2/);
    const first = player(p, 0);
    await first.locator('.cl-contact').filter({ hasText: 'LP' }).click();
    await first.getByText('Learn selected').click();
    await pressAndRelease(p, 0, '2', /^Learned/);
    await first.getByLabel(/second control/).selectOption({ label: 'Joystick Up' });
    await first.getByText('Check combination').click();
    await status(p, /^Press .*LP.*Up/);
    await inputs(p, 'up2');
    await status(p, /^Release P1/);
    assert.equal(await first.locator('[data-contact="pin"].cl-down').count(), 2);
    await inputs(p);
    await status(p, /^Released.*LP.*Up/);
    await checkAccessibility(p, 'Live tester with simulated gamepads');
    await view(p).getByText('Swap players', { exact: true }).click();
    assert.match(await player(p, 0).innerText(), /Pad 3/);
    assert.equal(await view(p).locator('.cl-contact').filter({ hasText: 'Axis' }).count(), 0);
    await inputs(p, 'gone');
    await status(p, /P2.*disconnected/);
    await inputs(p);
    await p
      .locator('.cl-devices')
      .filter({ hasText: /Pad 1 · unpaired/ })
      .waitFor();
    await player(p, 1).locator('.cl-pair').click();
    await pressAndRelease(p, 0, '0', /P2 paired with Pad 1/);
    await p.press('#controller-tab-hardware', 'Enter');
    const count = await reads(p);
    await p.press('#controller-tab-live', 'Enter');
    assert.equal(await reads(p), count);
    assert.match(await player(p, 1).innerText(), /Unpaired/);
  });
});

void test('Live tester · 320px, simulated missing API, manual observations and no invented routes', () => {
  return inStudio('phone', async (p) => {
    await simulated(p, 'missing');
    await open(p, false);
    await status(p, /API unavailable/);
    assert.ok(await p.locator('.cl-start').isDisabled());
    assert.equal(await view(p).locator('[data-trace-path]').count(), 0);
    await view(p).getByText('Manual check', { exact: true }).click();
    const first = player(p, 0);
    await first.locator('.cl-contact').first().press('Enter');
    await first.locator('.cl-manual select').selectOption('Manual · wrong input');
    assert.match(await first.locator('.cl-contact').first().innerText(), /Manual · wrong input/);
    assert.match(await player(p, 1).locator('.cl-contact').first().innerText(), /Unknown/);
    await first.locator('.cl-contact').nth(1).press('Enter');
    const secondPanel = view(p).getByLabel('P2 panel');
    const previous = await secondPanel.inputValue();
    await secondPanel.selectOption({ label: 'One player' });
    assert.equal(await view(p).locator('.cl-player').count(), 1);
    assert.match(await first.locator('.cl-contact').first().innerText(), /Manual · wrong input/);
    assert.equal(await first.locator('.cl-contact').nth(1).getAttribute('aria-pressed'), 'true');
    assert.match(await first.locator('.cl-progress').innerText(), /1 \/ 12 manual observations/);
    assert.doesNotMatch(await view(p).locator('.cl-status').innerText(), /pair/i);
    await secondPanel.selectOption(previous);
    assert.match(await first.locator('.cl-contact').first().innerText(), /Manual · wrong input/);
    assert.doesNotMatch(await view(p).locator('.cl-status').innerText(), /pair/i);
    for (const selector of ['.cl-tester', '.cl-player', '#controller-studio .dialog-body']) {
      assert.ok(
        await p
          .locator(selector)
          .first()
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        selector,
      );
    }
    await view(p).getByText('Stop and clear', { exact: true }).click();
    assert.match(await first.locator('.cl-contact').first().innerText(), /Unknown/);
    assert.equal(await reads(p), '0');
  });
});

void test('Live tester · simulated permission failure, manual fallback and skipped unassigned controls', () => {
  return inStudio('desktop', async (p) => {
    await simulated(p, 'blocked');
    await open(p, false);
    await p.locator('.cl-start').click();
    await status(p, /blocked/);
    assert.equal(await reads(p), '1');
    await simulated(p, 'available');
    await p.locator('.cl-start').click();
    const box = player(p, 0);
    await box.locator('.cl-pair').click();
    await pressAndRelease(p, 0, '1', /paired/);
    await box.getByText('Skip unassigned').click();
    const picker = view(p).getByLabel('P2 panel');
    const previous = await picker.inputValue();
    await picker.selectOption({ label: 'One player' });
    await picker.selectOption(previous);
    assert.ok(await box.getByRole('checkbox', { name: 'Skip unassigned' }).isChecked());
    assert.ok(await box.getByText('Learn panel').isDisabled());
    await box.getByText('Learn selected').click();
    await status(p, /^Press /);
    await inputs(p, '', '1');
    await status(p, /Wrong player/);
    await inputs(p);
    await view(p).getByText('Manual check', { exact: true }).click();
    assert.equal(await p.locator('.cl-manual:visible').count(), 2);
    assert.equal(await p.locator('.cl-devices:visible').count(), 0);
  });
});
