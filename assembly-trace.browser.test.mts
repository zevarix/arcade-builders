import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { resizeBeforeMenu, studioChoice } from './tests/workspace.mts';

async function dock(page: Page) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
}
async function wiring(page: Page) {
  await page.press('#cab-assembly', 'Enter');
  await page.click('#assembly-tab-wiring');
  const studio = page.locator('#assembly-wiring .tr-studio');
  await studio.locator('.tr-rows button').first().waitFor();
  return studio;
}
void test('Assembly trace keeps player, highlighted lead, keyboard focus and 3D part synchronized', () =>
  inStudio('desktop', async (p) => {
    await dock(p);
    const root = await wiring(p);
    const tools = root.locator('.tr-tools');
    const readout = root.locator('.tr-summary');
    const slider = root.getByRole('slider', { name: 'Trace wire' });
    assert.match(await root.innerText(), /Auto-wire preview/);
    await p.emulateMedia({ media: 'print' });
    assert.ok(await root.getByText('Auto-wire preview · unsaved', { exact: true }).isVisible());
    assert.equal(await root.locator('.tr-tools button:visible').count(), 0);
    await p.emulateMedia({ media: 'screen' });
    const terminal = async (n: number) =>
      root.locator('[data-pin="' + n + '"] .tr-rim').getAttribute('cy');
    assert.equal(await terminal(1), await terminal(40));
    assert.equal(await terminal(20), await terminal(21));
    assert.ok(Number(await terminal(21)) > Number(await terminal(22)));
    await tools.getByText('Player 2').click();
    await root.locator('[data-contact=dir]').last().press('Enter');
    assert.match(await readout.innerText(), /P2 · Joystick Left.*Pin 7.*GP5/);
    assert.equal(await root.locator('[data-contact=dir]:focus').count(), 1);
    await root.locator('[data-pin="14"]').press('Space');
    assert.match(await readout.innerText(), /P2 · LP.*Pin 14.*GP10/);
    const search = root.getByRole('searchbox');
    await search.fill('GP17');
    const hit = root.locator('.tr-rows button');
    assert.equal(await hit.count(), 1);
    await hit.press('Enter');
    assert.ok(await hit.evaluate((e) => e === document.activeElement));
    assert.match(await readout.innerText(), /P2 · Start.*Pin 22/);
    await tools.getByText('Ground chain').click();
    assert.equal(await root.locator('.tr-chain button').count(), 9);
    assert.equal(await root.locator('[data-trace-path]').count(), 9);
    await tools.getByText('Both').click();
    assert.equal(await root.locator('figure').count(), 2);
    assert.match(await readout.innerText(), /P2 · Start.*Pin 3.*GND/);
    await tools.getByText('Signals').click();
    assert.match(await readout.innerText(), /P2 · Start.*Pin 22/);
    await slider.press('ArrowLeft');
    assert.match(await readout.innerText(), /P2 · Coin.*Pin 21/);
    await checkAccessibility(p, 'Two independent harnesses');
    await readout.getByText('Case in 3D').click();
    assert.equal(await p.inputValue('#assembly-part'), 'M4');
    await p.click('#assembly-tab-wiring');
    assert.equal(await root.locator('figure').count(), 2);
    assert.match(await readout.innerText(), /P2 · Coin.*Pin 21/);
    await root.getByText('Inspect Player 1').click();
    await readout.getByText('Panel in 3D').click();
    assert.equal(await p.inputValue('#assembly-part'), 'M1');
    await p.keyboard.press('Escape');
    await studioChoice(p, 'Wiring');
    await p.locator('#wire-auto').waitFor();
    assert.match(await p.innerText('#art-status'), /0 wires/);
  }));
void test('320 px assembly harness stays inside the phone and uses edited project assignments', () =>
  inStudio('phone', async (p) => {
    await dock(p);
    await studioChoice(p, 'Wiring');
    await p.press('#wire-auto', 'Enter');
    const first = p.locator('.aw-group[data-panel^="dock:"]').first();
    await first.locator('.aw-board').selectOption('+pico');
    await first.locator('.aw-chain').check();
    await first.locator('.aw-prefix').fill('Saved');
    await p.click('#auto-wire-apply');
    await p.locator('#art-status').filter({ hasText: '21 wires' }).waitFor();
    await studioChoice(p, 'Cabinet');
    const root = await wiring(p);
    assert.match(await root.innerText(), /Current project wiring/);
    await p.emulateMedia({ media: 'print' });
    assert.ok(await root.getByText('Current project wiring', { exact: true }).isVisible());
    assert.equal(await root.locator('.tr-tools button:visible').count(), 0);
    await p.emulateMedia({ media: 'screen' });
    assert.match(await root.locator('.tr-summary').innerText(), /SAVED-S/);
    await root.locator('.tr-tools').getByText('Both').tap();
    await root.getByText('Inspect Player 2').tap();
    assert.match(await root.locator('.tr-summary').innerText(), /Unassigned/);
    await root.getByRole('slider').press('End');
    await root.locator('.tr-tools').getByText('Ground chain').tap();
    assert.equal(await root.locator('.tr-summary .tr-chain').count(), 0);
    await checkAccessibility(p, 'Compact wiring trace');
    for (const [width, height] of [
      [320, 690],
      [390, 844],
      [844, 390],
      [1200, 820],
    ] as const) {
      await resizeBeforeMenu(p, width, height);
      assert.deepEqual(
        await root.evaluate((e: Element) =>
          [e, ...e.querySelectorAll('.tr-main,.tr-track,.tr-list,figure')]
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.className),
        ),
        [],
        String(width),
      );
    }
  }));
