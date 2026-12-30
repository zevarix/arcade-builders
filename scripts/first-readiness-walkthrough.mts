import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { ENCLOSURE_RECOVERY_LIMIT } from '../.build/editor/editor/enclosure-storage.mjs';
import { inStudio, openGallery, exportCabinet } from '../tests/legend-browser.mts';
import { required } from '../tests/tooling-helpers.mts';
import { menu, studioChoice } from '../tests/workspace.mts';

const live = process.env['READINESS_LIVE'];
if (live) assert.match(live, /^[a-f0-9]{40}$/);
assert.equal(legends.length, 51);
assert.equal(new Set(legends.map((l) => l.id)).size, 51);

async function standalone(p: Page) {
  const wait = p.waitForEvent('download');
  await menu(p, 'Export', 'Save JSON');
  return readFile(required(await (await wait).path()), 'utf8');
}

async function dock(p: Page) {
  await p.press('#ready-dock', 'Enter');
  for (const n of [1, 2]) {
    const prefix = '#ready-C' + n;
    await p.press(prefix + '-prototype > summary', 'Enter');
    await p.fill(prefix + '-trial-depth', String(10 + n));
    await p.selectOption(prefix + '-trial-mount', 'Portable base');
    assert.match(await p.innerText(prefix + '-trial-result'), /Undocked/);
    assert.equal(await p.inputValue('#ready-C1-trial-depth'), '11');
  }
  assert.doesNotMatch(await p.innerText('#ready-count'), /Unsaved/);
  await p.press('#ready-first', 'Enter');
  await p.press('#ready-wiring', 'Enter');
  await p.press('#wire-auto', 'Enter');
  const sticks = p.locator('.aw-group[data-panel^="dock:"]');
  await sticks.first().waitFor();
  assert.equal(await sticks.count(), 2);
  for (const i of [0, 1]) {
    const stick = sticks.nth(i);
    await stick.locator('.aw-board').selectOption('+pico');
    await stick.locator('.aw-chain').check();
    await stick.locator('.aw-prefix').fill('P' + (i + 1));
  }
  await p.click('#auto-wire-apply');
  await p.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
  await p.press('#wire-controller-studio', 'Enter');
  await p.press('#controller-tab-live', 'Enter');
  await p.press('#cl-batocera > summary', 'Enter');
  await p.locator('.cl-host-tests').waitFor();
  const host = p.locator('#cl-batocera');
  assert.equal(await host.locator('li').count(), 24);
  for (const n of [1, 2]) {
    const reconnect = host.getByLabel(new RegExp('P' + n + ' · Reconnect'));
    assert.equal(await reconnect.inputValue(), 'Untested');
    assert.ok(await reconnect.isDisabled());
  }
  await p.keyboard.press('Escape');
  await p.locator('#controller-studio[open]').waitFor({ state: 'detached' });
  await studioChoice(p, 'Cabinet');
  await p.press('#cab-ready', 'Enter');
  await p.press('#ready-first', 'Enter');
  await p.press('#ready-fit > summary', 'Enter');
  for (const n of [1, 2]) {
    const group = p.locator('#ready-fit-C' + n);
    await group.locator(':scope > summary').press('Enter');
    const parts = group.locator('.wr-fit-part');
    assert.equal(await parts.count(), 9);
    const detail = (await group.textContent()) ?? '';
    assert.equal(detail.split('Wire · ').length - 1, 21);
    assert.ok(detail.includes('P' + n + '-S'));
    assert.ok(!detail.includes('P' + (3 - n) + '-S'));
    await parts.first().locator('summary').press('Enter');
    assert.match(await parts.first().innerText(), /Check connectors/);
    assert.match(await group.innerText(), /USB/);
  }
}

async function walkthrough(size: 'desktop' | 'phone') {
  const batch = ENCLOSURE_RECOVERY_LIMIT + 1;
  const docks: string[] = [];
  // Start a new project after wiring each dock. Reusing P1/P2 labels on
  // the next dock in that same project must trigger the plug collision guard.
  for (let start = 0; start < legends.length;) {
    const chunk = legends.slice(start, start + batch);
    const last = chunk.findIndex((l) => l.controls === 'dock');
    const presets = last < 0 ? chunk : chunk.slice(0, last + 1);
    start += presets.length;
    await inStudio(size, async (p) => {
      if (live) {
        await p.goto('https://arcade.builders/', { timeout: 60000 });
        assert.equal(await p.textContent('#build-id'), 'Build ' + live.slice(0, 8));
      }
      const saved = await standalone(p);
      for (const l of presets) {
        const name = size + ' · ' + l.id;
        const gallery = await openGallery(p);
        const tile = gallery.locator('[data-preset="' + l.id + '"]');
        if (size === 'phone') await tile.tap();
        else await tile.press('Enter');
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const before = await exportCabinet(p);
        assert.equal(before.label, l.title, name);
        const detachable = before.mount?.source.kind === 'arcade-builders-dock';
        assert.equal(detachable, l.controls === 'dock', name);
        await p.press('#cab-ready', 'Enter');
        await p.press('#ready-first', 'Enter');
        await p.locator('#ready-log').waitFor();
        assert.equal(await p.locator('.wr-first ol input:checked').count(), 0, name);
        assert.match(await p.innerText('#ready-log'), /0 open of 0/);
        await p.press('#ready-fit > summary', 'Enter');
        await p.locator('#ready-fit-print').waitFor();
        assert.equal(await p.locator('[id^=ready-fit-C]').count(), detachable ? 2 : 0, name);
        if (detachable) {
          await dock(p);
          docks.push(l.id);
        }
        const fit = p.locator('#ready-dialog .dialog-body');
        assert.ok(await fit.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), name);
        await p.press('#ready-shopping', 'Enter');
        const list = p.locator('#first-shopping[open]');
        await list.waitFor();
        assert.ok(await list.locator('[data-shopping-item]').count(), name);
        if (detachable) {
          const sticks = list.locator('[data-shopping-item="control:stick"]');
          assert.match(await sticks.innerText(), /Player 1[\s\S]*Player 2/);
          assert.equal(await list.locator('[data-shopping-item="dock:receiver"]').count(), 1);
        }
        assert.ok(
          await list.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
          name,
        );
        await p.keyboard.press('Escape');
        await list.waitFor({ state: 'detached' });
        await studioChoice(p, 'Cabinet');
        assert.deepEqual(await exportCabinet(p), before, name);
        await studioChoice(p, 'Controller');
        assert.equal(await standalone(p), saved, name);
        console.log(name + ' passed' + (detachable ? ' · C1 + C2' : ''));
      }
    });
  }
  assert.deepEqual(docks.sort(), ['dock', 'dock-32', 'dock-43']);
  console.log(size + ' · 51 presets · 6 independently checked sticks');
}
await Promise.all([walkthrough('desktop'), walkthrough('phone')]);
