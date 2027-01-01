import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { resizeBeforeMenu, studioChoice } from './tests/workspace.mts';

async function loadPresetInWiring(page: Page, presetId: string, initial = false) {
  if (!initial) {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-views').waitFor();
  }
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + presetId + '"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await studioChoice(page, 'Wiring');
  await page.locator('#wire-auto').waitFor();
}

void test('#732/#743/#744/#746 Arena duo twin-stick Auto-wire resolves Move & Fire distinctly, repeats with zero delta, and explains specialty interfaces', () =>
  inStudio('desktop', async (page) => {
    // 1. Arena duo (smash-tv): 2 players, each with Move stick + Fire stick + Start
    await loadPresetInWiring(page, 'smash-tv', true);
    await page.press('#wire-auto', 'Enter');
    const dialog = page.locator('#auto-wire-dialog[open]');
    await dialog.waitFor();
    const playerGroups = dialog.locator('.aw-group[data-panel^="players:"]');
    assert.equal(await playerGroups.count(), 2);
    for (const [i, group] of (await playerGroups.all()).entries()) {
      await group.locator('.aw-board').selectOption('+pico');
      await group.locator('.aw-prefix').fill('TWIN-' + (i + 1));
      await group.locator('.aw-chain').check();
    }
    // Each twin-stick player has 4 Move + 4 Fire + 1 Start signals + 3 returns = 12 wires -> 24 total, 0 held!
    assert.match(await page.innerText('#auto-wire-status'), /24 changes · 0 held/);
    const previewText = await page.innerText('#auto-wire-preview');
    assert.match(previewText, /Move Up/);
    assert.match(previewText, /Fire Up/);
    await page.click('#auto-wire-apply');
    await page.locator('#art-status').filter({ hasText: '24 wires' }).waitFor();

    // Undo / Redo verifies clean atomic batch rollback and restore
    await page.click('#wire-undo');
    await page.locator('#art-status').filter({ hasText: '0 wires' }).waitFor();
    await page.click('#wire-redo');
    await page.locator('#art-status').filter({ hasText: '24 wires' }).waitFor();

    // Reopening Auto-wire with identical choices yields zero additional changes
    await page.click('#wire-auto');
    await dialog.waitFor();
    for (const [i, group] of (await playerGroups.all()).entries()) {
      await group.locator('.aw-board').selectOption({ index: i + 1 });
    }
    assert.match(await page.innerText('#auto-wire-status'), /No changes · 0 held/);
    assert.equal(await page.isDisabled('#auto-wire-apply'), true);
    await page.click('#auto-wire-cancel');

    // Save locally, reload, and confirm zero drift
    await page.click('#wire-tab-project');
    await page.click('#art-local');
    await page.locator('#art-message').filter({ hasText: 'Saved project revision 1' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Wiring');
    await page.click('#wire-tab-project');
    await page.click('#art-load');
    await page.click('#art-confirm');
    await page.locator('#art-status').filter({ hasText: '24 wires' }).waitFor();

    // 2. Specialty interfaces: Vector dial (tempest spinner) & Slipstream seat (wheel + pedals)
    await loadPresetInWiring(page, 'tempest');
    await page.click('#wire-auto');
    await dialog.waitFor();
    const tempestGroup = dialog.locator('.aw-group[data-panel^="players:"]').first();
    await tempestGroup.locator('.aw-board').selectOption('+pico');
    await tempestGroup.locator('.aw-chain').check();
    const holdsText = await page.innerText('#auto-wire-holds');
    assert.match(holdsText, /\[Unsupported interface/);
    assert.match(holdsText, /spinner.*quadrature/i);
    assert.match(holdsText, /Next:/);
    await page.click('#auto-wire-cancel');

    await loadPresetInWiring(page, 'driver-seat');
    await page.click('#wire-auto');
    await dialog.waitFor();
    for (const group of await dialog
      .locator('.aw-group[data-panel^="players:"], .aw-group[data-panel^="parts:"]')
      .all()) {
      await group.locator('.aw-board').selectOption('+pico');
      await group.locator('.aw-chain').check();
    }
    const racingHolds = await page.innerText('#auto-wire-holds');
    assert.match(racingHolds, /\[Unsupported interface/);
    assert.match(racingHolds, /Steering wheel|Pedal/i);
    assert.match(racingHolds, /\[Ambiguous action/);
    await page.click('#auto-wire-cancel');
  }));

void test('#732/#745/#746 Detachable boundaries, encoder replacement preview, Open pedestal (#709), 4P tmnt, and narrow 390px mobile accessibility', () =>
  inStudio('desktop', async (page) => {
    // 1. Twin dock: wire both sticks, inspect detachable boundaries + encoder replacement impact + Cancel
    await loadPresetInWiring(page, 'dock', true);
    await page.click('#wire-auto');
    const dialog = page.locator('#auto-wire-dialog[open]');
    await dialog.waitFor();
    const sticks = dialog.locator('.aw-group[data-panel^="dock:"]');
    assert.equal(await sticks.count(), 2);
    for (const [i, stick] of (await sticks.all()).entries()) {
      await stick.locator('.aw-board').selectOption('+pico');
      await stick.locator('.aw-prefix').fill('DOCK-' + (i + 1));
      await stick.locator('.aw-chain').check();
    }
    assert.match(await page.innerText('#auto-wire-status'), /42 changes · 0 held/);
    // Verify detachable harness boundaries section appears with Incomplete (not Mismatched) before lengths measured
    assert.equal(await dialog.locator('#auto-wire-boundaries').isVisible(), true);
    const boundText = (await dialog.locator('#auto-wire-boundaries').textContent()) ?? '';
    assert.match(boundText, /Incomplete/);
    assert.match(boundText, /DOCK-1/);
    assert.match(boundText, /DOCK-2/);
    assert.match(boundText, /pinouts never invented/i);
    await page.click('#auto-wire-apply');
    await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();

    // Lock one lead on Stick 1 (via manual tag edit), then preview replacing Stick 1 encoder
    await page.selectOption('#wire-panel', { index: 1 });
    await page.locator('#wire-lock').waitFor();
    await page.fill('#wire-tag', 'P1-LOCKED');
    await page.locator('#wire-tag').blur();

    await page.click('#wire-auto');
    await dialog.waitFor();
    await sticks.first().locator('.aw-board').selectOption('+pico');
    await sticks.first().locator('.aw-chain').check();
    assert.equal(await dialog.locator('#auto-wire-replacement').isVisible(), true);
    const replaceText = await dialog.locator('#auto-wire-replacement').innerText();
    assert.match(replaceText, /1 locked lead preserved/);
    assert.match(replaceText, /21 sibling leads untouched/);
    assert.match(replaceText, /Live firmware is never modified/);
    assert.doesNotMatch(
      replaceText,
      /[0-9a-f]{8}-[0-9a-f]{4}-/i,
      'Replacement preview must show encoder names, never raw UUIDs',
    );
    // Cancel leaves Stick 1 locked wire and Stick 2 completely intact
    await page.click('#auto-wire-cancel');
    assert.equal(await page.inputValue('#wire-tag'), 'P1-LOCKED');

    // Editable full-project JSON export/import round-trip preserves both detachable sticks and locked lead
    await page.click('#wire-tab-project');
    const [exported] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#art-json').click(),
    ]);
    const savedJson = await readFile(required(await exported.path()), 'utf8');
    // Undo prior dock wiring back to 0 wires before re-importing the exported JSON
    await page.click('#wire-undo');
    await page.click('#wire-undo');
    await page.locator('#art-status').filter({ hasText: '0 wires' }).waitFor();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('#art-open').click(),
    ]);
    await chooser.setFiles({
      name: 'dock-wired.json',
      mimeType: 'application/json',
      buffer: Buffer.from(savedJson),
    });
    await page.click('#art-confirm');
    await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
    await page.click('#wire-tab-connect');
    await page.selectOption('#wire-panel', { index: 1 });
    assert.equal(await page.inputValue('#wire-tag'), 'P1-LOCKED');

    // 2. Narrow 390px mobile check on Auto-wire dialog with classified holds + zero overflow + zero axe violations
    await loadPresetInWiring(page, 'tempest');
    await resizeBeforeMenu(page, 390, 844);
    await page.click('#wire-auto');
    await dialog.waitFor();
    const mGroup = dialog.locator('.aw-group[data-panel^="players:"]').first();
    await mGroup.locator('.aw-board').selectOption('+pico');
    await mGroup.locator('.aw-chain').check();
    const overflow = await dialog.evaluate((el) => {
      const body = el.querySelector('.dialog-body');
      return {
        dialog: el.scrollWidth - el.clientWidth,
        body: body ? body.scrollWidth - body.clientWidth : 0,
      };
    });
    assert.ok(overflow.dialog <= 2, 'Mobile Auto-wire dialog overflow: ' + overflow.dialog);
    assert.ok(overflow.body <= 2, 'Mobile Auto-wire body overflow: ' + overflow.body);
    await checkAccessibility(page, 'Mobile 390px Auto-wire II');
    await page.click('#auto-wire-cancel');
  }));

void test('#732 Open pedestal (#709), Dock compact 32, Dock wide 43, and 4-player tmnt preview cleanly with 0 holds', () =>
  inStudio('desktop', async (page) => {
    const dialog = page.locator('#auto-wire-dialog[open]');
    for (const [idx, [presetId, expected]] of (
      [
        ['pedestal', /38 changes · 0 held/],
        ['dock-32', /42 changes · 0 held/],
        ['dock-43', /42 changes · 0 held/],
        ['tmnt', /44 changes · 0 held/],
      ] as const
    ).entries()) {
      await loadPresetInWiring(page, presetId, idx === 0);
      await page.click('#wire-auto');
      await dialog.waitFor();
      const targetGroups = dialog.locator(
        presetId === 'dock-32' || presetId === 'dock-43'
          ? '.aw-group[data-panel^="dock:"]'
          : '.aw-group[data-panel^="players:"]',
      );
      for (const [i, g] of (await targetGroups.all()).entries()) {
        await g.locator('.aw-board').selectOption('+pico');
        await g.locator('.aw-prefix').fill('P' + (i + 1));
        await g.locator('.aw-chain').check();
      }
      assert.match(await page.innerText('#auto-wire-status'), expected, presetId);
      await page.click('#auto-wire-cancel');
    }
  }));
