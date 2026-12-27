import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

for (const small of [false, true])
  void test(
    'place, inspect and swap a cabinet RP2040 board on ' + (small ? 'touch' : 'desktop'),
    async () => {
      const server = await serve(),
        address = server.address();
      assert.ok(address && typeof address !== 'string');
      const browser = await browserEngine.launch();
      try {
        const page = await (
          await browser.newContext({
            ...(small ? touchContext : { viewport: { width: 1360, height: 880 } }),
            reducedMotion: 'reduce',
          })
        ).newPage();
        page.setDefaultTimeout(8000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const cab = (id: string) => page.locator('#cab-' + id);
        const input = (id: string) => cab('pcb-' + id);
        const action = (name: string) =>
          cab('equipment').getByRole('button', { name, exact: true }).click();
        const dialog = cab('board-dialog');
        const apply = async (name: string) => {
          await dialog.getByRole('button', { name, exact: true }).click();
          await dialog.waitFor({ state: 'detached' });
        };
        await page.goto('http://127.0.0.1:' + address.port);
        await studioChoice(page, 'Cabinet');
        await cab('example').click();
        await cab('tab-cab-equipment').click();
        await action('Devices');
        await action('Add RP2040 board');
        assert.ok(await dialog.getByRole('button', { name: 'Place board' }).isDisabled());
        await input('label').fill('Left PCB');
        await input('turn').selectOption('90');
        for (const [id, n] of Object.entries({
          x: 5,
          y: 0.5,
          z: 7,
          'post-height': 0.5,
          'post-width': 0.125,
          plug: 1,
          bend: 1,
          'pass-plug': 1,
          'pass-bend': 1,
          lift: 2,
        }))
          await input(id).fill(String(n));
        await input('sockets').locator('summary').click();
        assert.match(await input('sockets').innerText(), /USB-A · rear/);
        assert.match(await dialog.getByRole('status').innerText(), /outside side profile/);
        assert.ok(
          await dialog
            .locator('.dialog-body')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await checkAccessibility(page, 'RP2040 cabinet placement');
        await apply('Place board');
        const stage = cab('stage');
        assert.equal(await stage.locator('[data-board-alert]').count(), 5);
        await action('Show spaces');
        assert.equal(await stage.locator('[data-board][data-role="space"]').count(), 5);
        await cab('views').getByText('Plan', { exact: true }).click();
        assert.equal(await cab('drawing').locator('[data-board-alert]').count(), 10);
        await action('Hide in view');
        assert.equal(await cab('drawing').locator('[data-board]').count(), 0);
        await action('Review');
        await cab('equipment')
          .getByText(/Left PCB · USB-A plug · rear outside side profile/)
          .waitFor();
        await action('Devices');
        await action('Edit board');
        await input('profile').selectOption('mini-70');
        await apply('Cancel');
        await action('Edit board');
        assert.equal(await input('profile').inputValue(), 'advanced-56-pt');
        await input('profile').selectOption('mini-70');
        assert.equal(await input('turn').inputValue(), '90');
        assert.equal(await input('x').inputValue(), '5');
        assert.equal(await input('rise').inputValue(), '');
        assert.equal(await input('plug').inputValue(), '');
        await apply('Apply board changes');
        const board = cab('drawing').locator('[data-board="mini-70"]');
        assert.equal(await board.count(), 1);
        await action('Remove board');
        assert.equal(await board.count(), 0);
        await menu(page, 'Edit', 'Undo');
        assert.equal(await board.count(), 1);
        await menu(page, 'File', 'Save cabinet');
        await cab('message').filter({ hasText: 'Saved' }).waitFor();
        await page.reload();
        await studioChoice(page, 'Cabinet');
        await cab('tab-cab-equipment').click();
        await action('Devices');
        await action('Edit board');
        assert.equal(await input('profile').inputValue(), 'mini-70');
        assert.equal(await input('label').inputValue(), 'Left PCB');
        await apply('Cancel');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
        server.close();
      }
    },
  );
