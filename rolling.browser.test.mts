import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function copy(page: Page) {
  const download = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return readFile(required(await (await download).path()), 'utf8');
}
void test('rolling cabinet from a phone through two views, linked edits, local save, shop sheet and portable reopen', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  const errors: string[] = [];
  try {
    const open = async (width: number) => {
      const ctx = await browser.newContext({
        viewport: { width, height: 880 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(origin);
      await studioChoice(page, 'Cabinet');
      return page;
    };
    const page = await open(375);
    const cab = (id: string) => page.locator('#cab-' + id);
    const starter = page.getByRole('combobox', { name: 'Cabinet form' });
    assert.equal(await starter.inputValue(), 'upright');
    await starter.selectOption({ label: 'Rolling two-player upright' });
    assert.match(await cab('starter-note').innerText(), /6 in overhang/);
    assert.equal(await starter.getAttribute('aria-describedby'), 'cab-starter-note');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await checkAccessibility(page, 'Rolling example chooser on a phone');
    await cab('example').tap();
    await resizeBeforeMenu(page, 1360, 880);
    for (const view of ['3D', 'Side']) {
      await cab('views').getByText(view, { exact: true }).click();
      const svg = cab(view === '3D' ? 'stage' : 'drawing');
      assert.equal(await svg.locator('[data-player-control]').count(), 14);
      // Read the body and hardware from the same frame, as resizing redraws the SVG.
      const result = await svg.evaluate((root, side) => {
        const wheels = [...root.querySelectorAll('[data-kind="caster"][data-accessory]')];
        if (wheels.length !== 4) throw Error('Expected four caster models');
        if (side) {
          const captions = [...root.querySelectorAll('text.caption')].filter((el) =>
            ['Rear', 'Player'].includes(el.textContent ?? ''),
          );
          const floor = Math.max(...wheels.map((el) => el.getBoundingClientRect().bottom));
          return (
            captions.length === 2 && captions.every((el) => el.getBoundingClientRect().top > floor)
          );
        }
        const base = root.querySelector('[data-cab-face="base"]'),
          door = root.querySelector('[data-kind="coin"]');
        if (!base || !door) return false;
        return (
          wheels.every(
            (el) => el.compareDocumentPosition(base) & Node.DOCUMENT_POSITION_FOLLOWING,
          ) && Boolean(base.compareDocumentPosition(door) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
      }, view === 'Side');
      assert.ok(result, view + ' supports must clear labels and sit behind the closed base');
    }
    await cab('base').fill('20');
    await cab('base').press('Tab');
    await cab('undo').click();
    assert.equal(await cab('base').inputValue(), '22');
    await cab('redo').click();
    assert.equal(await cab('base').inputValue(), '20');
    await cab('show-players').click();
    const player = page.locator('#st-player'),
      assignment = page.locator('#st-control-assignment');
    await player.selectOption({ label: 'Player 1' });
    const original = await assignment.inputValue();
    assert.ok(original);
    await player.selectOption({ label: 'Player 2' });
    await assignment.fill('Aim');
    await assignment.press('Tab');
    await player.selectOption({ label: 'Player 1' });
    assert.equal(await assignment.inputValue(), original);
    await cab('show-size').click();
    const expected = await copy(page);
    const c = await cabinetCodec.parse(expected);
    assert.equal(required(c.shell.returns)[0]?.y, 20);
    assert.equal(c.players?.stations[1]?.controls[0]?.assignment, 'Aim');
    assert.equal(c.players?.stations[0]?.controls[0]?.assignment, original);
    assert.deepEqual(
      c.accessories?.filter((q) => q.kind === 'caster').map((q) => q.up),
      [3, 3, 17, 17],
    );
    await cab('save').click();
    await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await cab('base').waitFor();
    assert.equal(await copy(page), expected);
    const download = page.waitForEvent('download');
    await cab('sheet').press('Enter');
    const sheet = await readFile(required(await (await download).path()), 'utf8');
    assert.match(sheet, /Shop sequence/);
    assert.match(sheet, /2 stations/);
    assert.match(sheet, /Working coin door/);
    assert.match(sheet, /Wheel and swivel lock/);
    await page.close();
    const other = await open(1360);
    await other.locator('#cab-blank').click();
    await other.locator('#cab-front').waitFor();
    await other.context().setOffline(true);
    await other.locator('#cab-file').setInputFiles({
      name: 'example.json',
      mimeType: 'application/json',
      buffer: Buffer.from(expected),
    });
    await other.locator('#cab-confirm').press('Enter');
    assert.equal(await copy(other), expected);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
