import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function change(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Tab');
}

void test('moving display edits survive history and local saves across measured views', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  const errors: string[] = [];
  try {
    for (const [starter, initial] of [
      ['hideaway', 'lift'],
      ['rotating', 'rotation'],
      ['case', 'case'],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1360, height: 880 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (err) => errors.push(err.message));
      const cab = (id: string) => page.locator('#cab-' + id);
      const motion = (id: string) => page.locator('#motion-' + id);
      const kind = motion('kind');
      const conflicts = motion('checks').locator('[data-check=conflict]');
      const slider = motion('fraction');
      const exportCopy = async () => {
        const download = page.waitForEvent('download');
        await menu(page, 'File', 'Export cabinet JSON');
        return readFile(required(await (await download).path()), 'utf8');
      };
      async function compareViews(mode: string) {
        // Inspect projected frame coordinates as well as labels. The sweep stays drawn at every pose.
        for (const view of [mode === 'rotation' ? 'Front' : 'Side', '3D']) {
          await cab('views').getByText(view, { exact: true }).click();
          const screen = cab(view === '3D' ? 'stage' : 'drawing').locator(
            '[data-motion="' + mode + '"]',
          );
          const positions = new Set<string>();
          for (const [button, percent] of [
            ['stowed', '0'],
            ['middle', '50'],
            ['playing', '100'],
          ] as const) {
            await motion(button).click();
            assert.equal(await motion(button).getAttribute('aria-pressed'), 'true');
            assert.equal(await slider.inputValue(), percent);
            assert.equal(await screen.getAttribute('data-motion-position'), percent);
            assert.equal(await screen.locator('[data-motion-sweep] .motion-curve').count(), 4);
            const frame = await screen
              .locator('[data-motion-solid=frame] > polygon')
              .evaluateAll((faces) => faces.map((p) => p.getAttribute('points')));
            assert.equal(frame.length, 6);
            positions.add(JSON.stringify(frame));
          }
          assert.equal(
            positions.size,
            3,
            mode + ' ' + view + ' must show three distinct frame positions',
          );
        }
      }
      await page.goto(origin);
      await studioChoice(page, 'Cabinet');
      await cab('starter').selectOption(starter);
      await cab('example').click();
      await cab('show-motion').click();
      assert.equal(await kind.inputValue(), initial);
      await compareViews(initial);
      await slider.press('Home');
      await slider.press('ArrowRight');
      assert.equal(await slider.inputValue(), '1');
      assert.equal(
        await cab('stage').locator('[data-motion]').getAttribute('data-motion-position'),
        '1',
      );
      await slider.press('End');
      await motion('findings').locator('summary').click();
      if (starter === 'hideaway') {
        assert.equal(await motion('travel').inputValue(), '20');
        await cab('motion').getByText('Space and cabling', { exact: true }).click();
        await change(motion('shelf'), '57');
        const blocked = conflicts.filter({ hasText: /shelf clearance/i });
        assert.equal(await blocked.count(), 0);
        await cab('tab-cab-equipment').click();
        const height = cab('equipment').getByLabel('Height', { exact: true }).first();
        assert.equal(await height.inputValue(), '14');
        await change(height, '18');
        await cab('tab-cab-shape').click();
        await cab('show-motion').click();
        assert.equal(await blocked.count(), 1);
        await cab('undo').click();
        assert.equal(await blocked.count(), 0);
        await cab('redo').click();
        assert.equal(await blocked.count(), 1);
        await kind.selectOption('hinge');
        await cab('cancel').press('Enter');
        assert.equal(await kind.inputValue(), 'lift');
        assert.equal(await motion('shelf').inputValue(), '57');
        await kind.selectOption('hinge');
        await cab('confirm').press('Enter');
        assert.equal(await kind.inputValue(), 'hinge');
        assert.equal(await motion('travel').inputValue(), '90');
        await compareViews('hinge');
        await cab('undo').click();
        assert.equal(await kind.inputValue(), 'lift');
        assert.equal(await blocked.count(), 1);
      } else if (starter === 'rotating') {
        await change(motion('pivotX'), '2');
        await change(motion('stop'), '89');
        assert.equal(await conflicts.filter({ hasText: /stop limit/i }).count(), 1);
        await cab('motion').getByText('Mechanism', { exact: true }).click();
        await motion('powered').check();
        await kind.selectOption('fixed');
        await cab('confirm').click();
        assert.equal(await kind.inputValue(), 'fixed');
        assert.equal(await cab('stage').locator('[data-motion]').count(), 0);
        await cab('undo').click();
        assert.equal(await kind.inputValue(), 'rotation');
        assert.equal(await motion('pivotX').inputValue(), '2');
        assert.ok(await motion('powered').isChecked());
        await resizeBeforeMenu(page, 320, 840);
        await motion('stowed').tap();
        assert.equal(await slider.inputValue(), '0');
        assert.match(await motion('pose').innerText(), /Rotated/);
        await motion('middle').tap();
        assert.equal(await slider.inputValue(), '50');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.ok(await cab('inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
        await checkAccessibility(page, 'Rotating display controls and checks');
        await resizeBeforeMenu(page, 1360, 880);
      } else {
        await cab('show-players').click();
        const height = page.locator('#st-control-height');
        const lever = await page.locator('#st-control-label').inputValue();
        assert.equal(await height.inputValue(), '2.6');
        await change(height, '4');
        await cab('show-motion').click();
        await motion('stowed').click();
        assert.match(await motion('pose').innerText(), /Packed/);
        const closure = conflicts.filter({ hasText: lever });
        assert.equal(await closure.count(), 1);
        await cab('undo').click();
        assert.equal(await closure.count(), 0);
        await cab('motion').getByText('Space and cabling', { exact: true }).click();
        await change(motion('bundle'), '4');
        assert.equal(await conflicts.filter({ hasText: 'Stored cable' }).count(), 1);
      }
      const before = await exportCopy();
      await cab('save').click();
      await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
      await page.reload();
      await studioChoice(page, 'Cabinet');
      await cab('show-motion').click();
      assert.equal(await kind.inputValue(), initial);
      assert.equal(await slider.inputValue(), '100');
      assert.equal(await exportCopy(), before);
      await compareViews(initial);
      await context.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
