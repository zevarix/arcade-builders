import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';

async function gallery(check: (page: Page) => Promise<void>, phone = false) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      ...(phone ? touchContext : { viewport: { width: 1360, height: 880 } }),
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('http://127.0.0.1:' + address.port);
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-legends').click();
    await page.locator('#legends[open]').waitFor();
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

async function playerWiring(page: Page) {
  await studioChoice(page, 'Wiring');
  await page.locator('#wire-panel').selectOption({ label: 'Cabinet · Player deck' });
  return page.locator('#wire-target');
}

void test('Twin-stick search leads to four separate sticks with independently assigned direction inputs', () =>
  gallery(async (page) => {
    const dialog = page.locator('#legends');
    const search = dialog.getByRole('searchbox');
    await search.fill('twin-stick');
    const tiles = dialog.locator('[data-preset]:visible');
    assert.equal(await tiles.count(), 2);
    await search.fill('Smash TV');
    assert.equal(await tiles.count(), 1);
    await tiles.press('Enter');
    assert.equal(await dialog.locator('.lg-object [data-legend-control="stick"]').count(), 4);
    await dialog.locator('.primary').click();

    const target = await playerWiring(page);
    const labels = await target.locator('option').allTextContents();
    for (const player of [1, 2]) {
      for (const role of ['Move', 'Fire']) {
        for (const direction of ['Up', 'Down', 'Left', 'Right']) {
          const label = 'Player ' + player + ' · ' + role + ' stick · ' + direction;
          assert.equal(labels.filter((v) => v === label).length, 1, label);
        }
      }
    }
    await page.locator('#wire-setup').click();
    await page.locator('#wire-pico').click();
    await page.locator('#wire-tab-connect').click();
    const pins = new Map<string, string>();
    for (const [role, index] of [
      ['Move', 9],
      ['Fire', 10],
    ] as const) {
      const label = 'Player 1 · ' + role + ' stick · Up';
      await target.selectOption({ label });
      const [pin] = await page.locator('#wire-pin').selectOption({ index });
      pins.set(label, required(pin));
      await page.locator('#wire-action').fill(role + ' up');
      await page.locator('#wire-connect').click();
    }
    assert.equal(new Set(pins.values()).size, 2);
    for (const [label, pin] of pins) {
      await target.selectOption({ label });
      assert.equal(await page.locator('#wire-pin').inputValue(), pin);
      assert.equal(
        await page.locator('#wire-action').inputValue(),
        label.includes('Move') ? 'Move up' : 'Fire up',
      );
    }
    await target.selectOption({ label: 'Player 2 · Move stick · Up' });
    assert.equal(await page.locator('#wire-pin').inputValue(), '');
  }));

void test('A phone can find three-player racers and rotate all three wheels', () =>
  gallery(async (page) => {
    const dialog = page.locator('#legends');
    await dialog.getByRole('searchbox').fill('steering wheel');
    await dialog.getByRole('button', { name: 'Filters' }).tap();
    await dialog.getByRole('combobox', { name: 'Players' }).selectOption({ label: '3 players' });
    assert.deepEqual(
      (await dialog.locator('[data-preset]:visible strong').allTextContents()).sort(),
      ['Dust rally', 'Triple apex'],
    );
    await dialog.locator('[data-preset="off-road"]').tap();
    const rims = dialog.locator('.lg-object [data-wheel-rim]');
    assert.equal(await rims.locator('[data-wheel-spokes]').count(), 3);
    const before = await rims.first().getAttribute('transform');
    await dialog.getByRole('button', { name: 'Rotate right' }).tap();
    assert.notEqual(await rims.first().getAttribute('transform'), before);
    await dialog.locator('.primary').tap();
    await page.locator('#cab-width').waitFor();
    const pending = page.waitForEvent('download');
    await menu(page, 'File', 'Export cabinet JSON');
    const cabinet = await cabinetCodec.parse(
      await readFile(required(await (await pending).path()), 'utf8'),
    );
    assert.equal(cabinet.players?.stations.length, 3);
    for (const station of required(cabinet.players).stations) {
      assert.deepEqual(
        station.controls.map((q) => q.assignment),
        ['Steer', 'Gas', 'Nitro', 'Start'],
      );
    }
  }, true));

void test('Edited rim size survives save and reload, with separate budget rows and external interfaces', () =>
  gallery(async (page) => {
    await page.locator('#legends [data-preset="super-sprint"]').click();
    await page.locator('#legends .primary').click();
    await page.locator('#cab-show-players').click();
    const player = page.locator('#st-player');
    await player.selectOption({ label: 'Player 2' });
    assert.equal(await page.locator('#st-control-kind').inputValue(), 'wheel');
    const wheel = await page.locator('#st-control').inputValue();
    for (const [key, value] of [
      ['diameter', '12'],
      ['height', '2'],
      ['depth', '1'],
    ] as const) {
      const input = page.locator('#st-control-' + key);
      assert.equal(await input.inputValue(), key === 'diameter' ? '10' : '');
      await input.fill(value);
      await input.press('Tab');
    }
    for (const view of ['Plan', '3D']) {
      await page.locator('#cab-views').getByText(view, { exact: true }).click();
      const stage = page.locator(view === 'Plan' ? '#cab-drawing' : '#cab-stage');
      const rims = stage.locator('[data-control-kind="wheel"] [data-wheel-rim]');
      await rims.nth(2).waitFor();
      if (view === 'Plan') {
        const paintOrder = await stage.evaluate((svg) => {
          const door = svg.querySelector('[data-accessory][data-kind="coin"]');
          const plate = svg.querySelector('[data-station-deck]');
          const rim = svg.querySelector('[data-wheel-rim]');
          const earlier = (a: Element | null, b: Element | null) =>
            !!(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
          return earlier(door, plate) && earlier(plate, rim);
        });
        assert.ok(paintOrder, 'Paint the coin door below the station deck and its wheels');
      }
      // Compare radii in one projection so zoom, camera angle and redraws cancel out.
      const sizes = await rims.evaluateAll((nodes) =>
        nodes.map((node) => {
          if (!(node instanceof SVGGElement)) throw Error('Expected a projected wheel group.');
          const m = node.transform.baseVal.getItem(0).matrix;
          return {
            id: node.closest('[data-player-control]')?.getAttribute('data-player-control'),
            radius: Math.hypot(m.a, m.b),
          };
        }),
      );
      const edited = required(sizes.find((s) => s.id === wheel));
      const others = sizes.filter((s) => s.id !== wheel);
      assert.equal(others.length, 2);
      assert.ok(others.every((s) => Math.abs(edited.radius / s.radius - 1.2) < 1e-5));
    }
    await page.locator('#cab-save').click();
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-show-players').click();
    await player.selectOption({ label: 'Player 2' });
    assert.equal(await page.locator('#st-control').inputValue(), wheel);
    assert.equal(await page.locator('#st-control-diameter').inputValue(), '12');
    const pending = page.waitForEvent('download');
    await page.locator('#cab-sheet').press('Enter');
    assert.match(await readFile(required(await (await pending).path()), 'utf8'), /12 in \(rim\)/);

    await studioChoice(page, 'Budget');
    await page.locator('#cost-scope').selectOption('cabinet');
    const rows = page.locator('#cost-stage [data-item^="station:"]');
    assert.equal(await rows.filter({ hasText: 'Steering wheel' }).count(), 3);
    assert.equal(await page.locator('#cost-stage [data-item="station:' + wheel + '"]').count(), 1);

    const target = await playerWiring(page);
    assert.equal(await target.locator('option[value$=":external"]').count(), 3);
    await target.selectOption({ label: 'Player 2 · Gas · Signal' });
    await page.locator('#wire-setup').click();
    await page.locator('#wire-pico').click();
    await page.locator('#wire-tab-connect').click();
    await page.locator('#wire-pin').waitFor();
    await target.selectOption({ label: 'Player 2 · Steering wheel · External interface' });
    await page.getByRole('heading', { name: 'Steering interface' }).waitFor();
    assert.equal(await page.locator('#wire-pin,#wire-connect').count(), 0);
    await page.locator('#wire-list').click();
    assert.equal(
      await page.locator('#wire-stage tr').filter({ hasText: 'Verify separately' }).count(),
      3,
    );
  }));
