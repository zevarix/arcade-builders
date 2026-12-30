import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import { controlTargets, targetControls } from '../.build/editor/editor/cabinet-controls.mjs';
import { ENCLOSURE_RECOVERY_LIMIT } from '../.build/editor/editor/enclosure-storage.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { inStudio, openGallery, exportCabinet } from '../tests/legend-browser.mts';
import { required } from '../tests/tooling-helpers.mts';
import { menu, studioChoice } from '../tests/workspace.mts';

const live = process.env['UX_LIVE'];
if (live) assert.match(live, /^[a-f0-9]{40}$/);

async function checkBuild(page: Page) {
  if (live)
    assert.equal(await page.locator('#build-id').textContent(), 'Build ' + live.slice(0, 8));
}

async function standalone(page: Page) {
  const pending = page.waitForEvent('download');
  await menu(page, 'Export', 'Save JSON');
  return readFile(required(await (await pending).path()), 'utf8');
}

// Control IDs may repeat between dock slots. Change each in its own transaction
// and compare the complete neighbouring design, including the first edit.
async function edit(page: Page, before: Cabinet, index: number, label: string) {
  const targets = controlTargets(before);
  const selected = required(targets[index]);
  const first = required(targetControls(selected)[0]);
  await menu(page, 'Edit', 'Edit cabinet controls');
  await page.selectOption('#cc-player', String(index));
  assert.equal(await page.inputValue('#cc-part'), first.id, label);
  assert.equal(await page.inputValue('#cc-name'), first.label, label);
  const name = 'Review P' + (index + 1);
  await page.fill('#cc-name', name);
  if (selected.kind === 'mounted') {
    assert.ok(await page.isDisabled('#cc-apply'), label);
    await page.check('#cc-reset');
  }
  await page.click('#cc-apply');
  await page.locator('#cc-dialog').waitFor({ state: 'detached' });
  const after = await exportCabinet(page);
  const changed = controlTargets(after);
  assert.deepEqual(after.shell, before.shell, label);
  assert.equal(after.label, before.label, label);
  assert.equal(after.id, before.id, label);
  assert.equal(changed.length, targets.length, label);
  for (const [i, target] of targets.entries()) {
    const next = required(changed[i]);
    if (i !== index) {
      assert.deepEqual(next, target, label);
      assert.deepEqual(after.mount?.slots[i], before.mount?.slots[i], label);
    } else {
      assert.equal(next.label, target.label, label);
      assert.deepEqual(
        targetControls(next),
        targetControls(target).map((part, j) => (j === 0 ? { ...part, label: name } : part)),
        label,
      );
    }
  }
  return after;
}

async function walkthrough(size: 'desktop' | 'phone') {
  // A device retains its current draft and up to 12 previous revisions.
  // Start a fresh browser profile before filling recovery. Never discard saves.
  const batch = ENCLOSURE_RECOVERY_LIMIT + 1;
  let sticks = 0;
  for (let start = 0; start < legends.length; start += batch) {
    await inStudio(size, async (page) => {
      if (live) await page.goto('https://arcade.builders/', { timeout: 60000 });
      await checkBuild(page);
      const external = await standalone(page);
      for (const preset of legends.slice(start, start + batch)) {
        const label = size + ' · ' + preset.id;
        const gallery = await openGallery(page);
        const tile = gallery.locator('[data-preset="' + preset.id + '"]');
        if (size === 'phone') await tile.tap();
        else await tile.press('Enter');
        assert.equal(await gallery.locator('h2').textContent(), preset.title, label);
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const original = await exportCabinet(page);
        assert.equal(original.label, preset.title, label);
        assert.equal(controlTargets(original).length, preset.players, label);
        const dock = original.mount?.source.kind === 'arcade-builders-dock';
        assert.equal(dock, preset.controls === 'dock', label);
        const views = page.locator('#cab-views');
        await views.locator('[data-view=Plan]').click();
        await page.locator('#cab-drawing').waitFor();
        assert.equal(
          await views.locator('[data-view="2d"]').getAttribute('aria-pressed'),
          'true',
          label,
        );
        const before = dock ? await edit(page, original, 0, label) : original;
        const after = await edit(page, before, preset.players - 1, label);
        if (dock) sticks += 2;
        await views.locator('[data-view="3d"]').click();
        await page.locator('#cab-stage').waitFor();
        assert.equal(
          await views.locator('[data-view="3d"]').getAttribute('aria-pressed'),
          'true',
          label,
        );
        await menu(page, 'Edit', 'Undo');
        assert.deepEqual(await exportCabinet(page), before, label);
        await menu(page, 'Edit', 'Redo');
        await menu(page, 'File', 'Save cabinet');
        await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
        await page.reload({ timeout: 60000 });
        await checkBuild(page);
        assert.equal(await standalone(page), external, label);
        await studioChoice(page, 'Cabinet');
        await page.locator('#cab-stage').waitFor();
        assert.deepEqual(await exportCabinet(page), after, label);
        console.log(label + (dock ? ' · P1 + P2' : '') + ' passed');
      }
    });
  }
  assert.equal(sticks, 6);
}

assert.equal(legends.length, 51);
assert.equal(new Set(legends.map((l) => l.id)).size, 51);
await Promise.all([walkthrough('desktop'), walkthrough('phone')]);
