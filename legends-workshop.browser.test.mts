import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';

void test('Rolling 32 keeps its deck, coin door, caster set and panel sizes across the workshop', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.goto('http://127.0.0.1:' + address.port);
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-legends').click();
    const gallery = page.locator('#legends');
    await gallery.locator('[data-preset="modern-32"]').click();
    await gallery.locator('.primary:enabled').waitFor();
    assert.equal(await gallery.locator('.lg-object [data-brake="total"]').count(), 4);
    await gallery.locator('.primary').click();
    await page.locator('#cab-save').click();
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    const rims = page.locator(
      '#cab-stage [data-kind="caster"] [data-part-role="outside"] circle[stroke]',
    );
    assert.equal(await rims.count(), 4);

    const download = page.waitForEvent('download');
    await page.locator('#cab-sheet').press('Enter');
    const plan = await readFile(required(await (await download).path()), 'utf8');
    assert.match(plan, /Rolling 32/);
    assert.match(plan, /2 stations/);
    assert.match(plan, /Wheel and swivel lock/);
    assert.match(plan, /Tolerance \/ source/);

    await studioChoice(page, 'Artwork');
    const face = page.locator('#art-face');
    await face.selectOption('left');
    // The side reaches the nose of the overhang and stops above the wheels.
    assert.match(await page.locator('#art-caption').innerText(), /28 × 68 in/);
    await face.selectOption('marquee');
    assert.match(await page.locator('#art-caption').innerText(), /37 × 8 in/);

    await studioChoice(page, 'Budget');
    await page.locator('#cost-scope').selectOption('cabinet');
    const rows = page.locator('#cost-stage [data-item^="station:"]');
    const ids = await rows.evaluateAll((items) =>
      items.map((row) => row.getAttribute('data-item')?.slice('station:'.length)),
    );
    // A stick, six actions and Start for each of the two players.
    assert.equal(ids.length, 16);
    assert.equal(
      await page
        .locator('#cost-stage [data-item^="accessory:"]')
        .filter({ hasText: 'caster' })
        .count(),
      4,
    );
    await studioChoice(page, 'Wiring');
    const panel = page.locator('#wire-panel');
    await panel.selectOption({ label: 'Cabinet · Player deck' });
    const map = page.locator('#wire-stage .wire-map');
    const wired = await map
      .locator('[data-component]')
      .evaluateAll((items) => items.map((item) => item.getAttribute('data-component')));
    assert.deepEqual(wired.sort(), ids.sort());
    await panel.selectOption({ label: 'Cabinet · Front' });
    const targets = map.locator('[data-target] title');
    assert.equal(await targets.count(), 4);
    for (const label of ['Coin switch 1', 'Coin switch 2', 'Ground 1', 'Ground 2'])
      assert.equal(await targets.filter({ hasText: label }).count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
