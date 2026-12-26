import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function change(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Tab');
}

void test('editable wide, bartop and seated cabinet layouts survive history and local reload', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  const errors: string[] = [];
  try {
    for (const starter of ['wide', 'bartop', 'accessible'] as const) {
      const context = await browser.newContext({
        viewport: { width: 1360, height: 880 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (err) => errors.push(err.message));
      const cab = (id: string) => page.locator('#cab-' + id);
      const st = (id: string) => page.locator('#st-' + id);
      const player = st('player');
      const labels = () => player.locator('option').allTextContents();
      const exportCopy = async () => {
        const download = page.waitForEvent('download');
        await menu(page, 'File', 'Export cabinet JSON');
        return readFile(required(await (await download).path()), 'utf8');
      };
      async function view(name: 'Side' | '3D' | 'Plan') {
        await cab('views').getByText(name, { exact: true }).click();
        return cab(name === '3D' ? 'stage' : 'drawing');
      }
      async function inspectPair() {
        assert.deepEqual(await labels(), ['River', 'Player 3']);
        await player.selectOption({ label: 'River' });
        assert.equal(await st('artwork').inputValue(), 'Wave');
        assert.equal(await st('control-assignment').inputValue(), 'Aim');
        assert.equal(await st('x').inputValue(), '20');
        assert.equal(await st('up').inputValue(), '9');
        assert.equal(await st('angle').inputValue(), '8');
        const id = await player.inputValue();
        for (const v of ['Side', '3D'] as const) {
          const svg = await view(v);
          assert.equal(await svg.locator('[data-player]').count(), 2);
          assert.equal(await svg.locator('[data-player-control]').count(), 14);
          assert.equal(
            await svg
              .locator('[data-player-control] > title')
              .filter({ hasText: /River.*Aim/ })
              .count(),
            1,
          );
          const station = svg.locator('[data-player="' + id + '"]');
          assert.equal(await station.locator('title').textContent(), 'River');
          const points = required(await station.locator('polygon').getAttribute('points'))
            .split(/[ ,]/)
            .map(Number);
          assert.equal(points.length, 8);
          assert.ok(points.every(Number.isFinite));
          if (v === '3D') assert.equal(await station.locator('[data-badge]').textContent(), 'Wave');
        }
      }
      await page.goto(origin);
      await studioChoice(page, 'Cabinet');
      await cab('starter').selectOption(starter);
      await cab('example').press('Enter');
      await cab('show-size').press('ArrowRight');
      assert.equal(await cab('show-players').getAttribute('aria-pressed'), 'true');
      await cab('show-players').press('End');
      assert.equal(await cab('show-motion').getAttribute('aria-pressed'), 'true');
      await cab('show-motion').press('ArrowLeft');
      assert.ok(await cab('show-players').evaluate((el) => el === document.activeElement));
      if (starter === 'wide') {
        assert.deepEqual(await labels(), ['Player 1', 'Player 2', 'Player 3', 'Player 4']);
        await player.selectOption({ label: 'Player 2' });
        for (const [key, value] of [
          ['label', 'River'],
          ['artwork', 'Wave'],
          ['control-assignment', 'Aim'],
          ['x', '20'],
          ['up', '9'],
          ['angle', '8'],
        ] as const)
          await change(st(key), value);
        const before = await cabinetCodec.parse(await exportCopy());
        const center = required(before.players).stations.slice(1, 3);
        for (const label of ['Player 4', 'Player 1']) {
          await player.selectOption({ label });
          await st('remove').press('Enter');
          await cab('confirm').press('Enter');
        }
        await cab('undo').click();
        assert.deepEqual(await labels(), ['Player 1', 'River', 'Player 3']);
        await cab('redo').click();
        await inspectPair();
        const after = await cabinetCodec.parse(await exportCopy());
        assert.deepEqual(required(after.players).stations, center);
      } else if (starter === 'bartop') {
        assert.equal(await st('mode').inputValue(), 'removable');
        assert.deepEqual(await labels(), ['Player 1', 'Player 2']);
        assert.equal(await st('control').locator('option').count(), 7);
        await cab('show-size').press('Enter');
        const summary = cab('form-summary');
        assert.match(await summary.innerText(), /37 in above floor/);
        await change(cab('form-supportHeight'), '34');
        assert.match(await summary.innerText(), /39 in above floor/);
        assert.equal(await cab('front').inputValue(), '5');
        const counter = (await view('Plan')).locator('[data-support]');
        const aligned = required(await counter.getAttribute('points'));
        await change(cab('form-overhang'), '1');
        assert.match(await cab('form-checks').innerText(), /Front edge overhangs by 1 in/);
        assert.notEqual(await counter.getAttribute('points'), aligned);
        await cab('show-players').click();
        await st('preset').selectOption('solo');
        await st('apply').press('Enter');
        await cab('confirm').press('Enter');
        assert.deepEqual(await labels(), ['Player 1']);
        assert.equal(await st('control').locator('option').count(), 9);
        assert.equal(await cab('drawing').locator('[data-player-control]').count(), 9);
        await cab('undo').click();
        assert.equal(await st('mode').inputValue(), 'removable');
        assert.equal(await cab('drawing').locator('[data-player-control]').count(), 14);
        await cab('redo').click();
        assert.match(await summary.innerText(), /39 in above floor/);
      } else {
        const posture = st('posture');
        assert.equal(await posture.inputValue(), 'wheelchair');
        const id = await player.inputValue();
        const side = await view('Side');
        const ray = side.locator('[data-player-sightline="' + id + '"]');
        const oldY = required(await ray.getAttribute('y1'));
        await posture.selectOption('seated');
        await change(st('eye'), '49');
        assert.notEqual(await ray.getAttribute('y1'), oldY);
        await posture.selectOption('standing');
        assert.equal(await st('eye').inputValue(), '62');
        await posture.selectOption('seated');
        assert.equal(await st('eye').inputValue(), '49');
        await resizeBeforeMenu(page, 320, 840);
        await cab('show-size').tap();
        await cab('show-players').tap();
        await change(st('lift'), '3');
        assert.match(await st('checks').innerText(), /Playing edge 32 in above floor/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.ok(await cab('inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
        await checkAccessibility(page, 'Narrow cabinet player editor');
        await resizeBeforeMenu(page, 1360, 880);
      }
      const saved = await exportCopy();
      await cab('save').click();
      await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
      await page.reload();
      await studioChoice(page, 'Cabinet');
      await cab('show-players').click();
      assert.equal(await exportCopy(), saved);
      if (starter === 'wide') await inspectPair();
      if (starter === 'bartop') {
        assert.deepEqual(await labels(), ['Player 1']);
        assert.equal(await cab('form-overhang').inputValue(), '1');
        assert.match(await cab('form-summary').innerText(), /39 in above floor/);
      }
      if (starter === 'accessible') {
        assert.equal(await st('posture').inputValue(), 'seated');
        assert.equal(await st('eye').inputValue(), '49');
        assert.equal(await st('lift').inputValue(), '3');
      }
      await context.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
