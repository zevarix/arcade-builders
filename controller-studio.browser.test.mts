import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { studioChoice } from './tests/workspace.mts';
void test('Guided wiring respects separate plugs, keyboard, history, firmware worksheet and offline records', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await studioChoice(p, 'Wiring');
    const open = async () => {
      await p.press('#wire-controller-studio', 'Enter');
      await p.press('#controller-tab-hardware', 'ArrowRight');
      await p.selectOption('#cs-group', { label: 'Dock · Player 1' });
    };
    await open();
    assert.ok(await p.isDisabled('#cs-mark'));
    await p.locator('#controller-install').getByRole('button', { name: 'Auto-wire' }).click();
    const groups = p.locator('.aw-group[data-panel^="dock:"]');
    for (const i of [0, 1]) {
      const g = groups.nth(i);
      await g.locator('.aw-board').selectOption('+pico');
      await g.locator('.aw-chain').check();
      await g.locator('.aw-prefix').fill('Stick' + (i + 1));
    }
    await p.click('#auto-wire-apply');
    await p.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
    await open();
    assert.match(await p.innerText('.cs-info'), /Pin 4.*GP2[\s\S]*STICK1-S/);
    await p.press('#cs-mark', 'Enter');
    assert.match(await p.innerText('.cs-info'), /Recorded/);
    await p.press('#cs-next', 'Enter');
    assert.match(await p.innerText('.cs-info'), /Open.*Down/);
    await p.locator('#controller-install [data-pin="14"]').press('Enter');
    assert.match(await p.innerText('.cs-info'), /LP.*GP10/);
    await p.selectOption('#cs-group', { label: 'Dock · Player 2' });
    assert.match(await p.innerText('.cs-info'), /Open[\s\S]*STICK2-S/);
    await p.selectOption('#cs-contact', { index: 20 });
    assert.equal(await p.locator('#controller-install [data-trace-path]').count(), 9);
    await checkAccessibility(p, 'Controller wiring');
    await p.press('#controller-tab-install', 'ArrowRight');
    const firmware = p.locator('#controller-firmware');
    assert.equal(await firmware.locator('article').count(), 21);
    assert.equal(
      await firmware.locator('article').filter({ hasText: 'matches default' }).count(),
      12,
    );
    const file = p.waitForEvent('download');
    await firmware.getByText('Save checklist').click();
    const html = await readFile(required(await (await file).path()), 'utf8');
    assert.match(html, /STICK1-S[\s\S]*Recorded[\s\S]*STICK2-S/);
    await p.keyboard.press('Escape');
    await p.locator('#wire-controller-studio:focus').waitFor();
    await p.press('#wire-undo', 'Enter');
    await open();
    assert.match(await p.innerText('.cs-info'), /Open/);
    await p.keyboard.press('Escape');
    await p.press('#wire-redo', 'Enter');
    await open();
    assert.match(await p.innerText('.cs-info'), /Recorded/);
  }));
void test('Narrow touch layout keeps the standalone controller accessible with no wiring saved', () =>
  inStudio('phone', async (p) => {
    await studioChoice(p, 'Wiring');
    await p.tap('#wire-controller-studio');
    await p.tap('#controller-tab-install');
    assert.ok(await p.isDisabled('#cs-mark'));
    await p.tap('#cs-next');
    assert.match(await p.innerText('.cs-info'), /Unassigned/);
    await p.tap('#controller-tab-firmware');
    assert.equal(
      await p.locator('#controller-firmware').evaluate((e) => e.scrollWidth - e.clientWidth),
      0,
    );
    await checkAccessibility(p, 'Unwired controller worksheet');
  }));
