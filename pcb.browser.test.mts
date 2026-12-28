import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { tab } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { captureFailure } from './tests/browser-diagnostics.mts';

for (const small of [false, true])
  void test(
    'RP2040 placement, substitution and saved plug conflict on ' + (small ? 'touch' : 'desktop'),
    async () => {
      const server = await serve();
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const browser = await browserEngine.launch({ headless: true });
      const context = await browser.newContext({
        ...(small ? touchContext : { viewport: { width: 1360, height: 960 } }),
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const f = (id: string) => page.locator('#enclosure-' + id);
      const pcb = (id: string) => f('install-pcb-' + id);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      async function open() {
        await tab(page, 'panel');
        await page.locator('#plan-enclosure').click();
        await f('expand').click();
      }
      async function status(s: string) {
        await page.waitForFunction(
          (text) =>
            document.querySelector('#enclosure-status')?.textContent?.includes(text) &&
            document.querySelector('#enclosure-close:enabled'),
          s,
        );
      }
      async function preview(kind: string) {
        await f('preview').click();
        await status(kind + ' preview updated');
      }
      try {
        await page.goto('http://127.0.0.1:' + address.port);
        await open();
        await f('body-kind').selectOption('rectangular');
        await f('pose-kind').selectOption('measured');
        for (const [key, n] of Object.entries({
          width: 20,
          depth: 14,
          rearTop: 3,
          frontTop: 3,
          wallThickness: 0.5,
          baseThickness: 0.5,
          x: 1,
          y: 1,
          zRear: 3.75,
          zFront: 3.75,
        }))
          await f(key).fill(String(n));
        await preview('Measurement');
        await f('interior-kind').selectOption('measured');
        for (const [key, n] of Object.entries({
          interiorX: 0.5,
          interiorY: 0.5,
          interiorZ: 0.5,
          interiorWidth: 19,
          interiorDepth: 13,
          interiorHeight: 2.5,
        }))
          await f(key).fill(String(n));
        await preview('Measurement');
        const picker = f('install-item');
        await picker.selectOption('+pcb');
        await pcb('label').fill('Player one');
        await pcb('turn').selectOption('90');
        for (const [key, n] of Object.entries({
          x: 2,
          y: 9.2,
          z: 1,
          plug: 1,
          'post-height': 0.4,
          'post-width': 0.2,
        }))
          await pcb(key).fill(String(n));
        await pcb('bench').locator('summary').click();
        const bench = () => pcb('bench-result').innerText();
        await pcb('bench-thickness').fill(String(1.6 / 25.4));
        assert.match(await bench(), /H1 projection unknown/);
        await pcb('bench-gap').fill('0');
        assert.match(await bench(), /nominal rise 0.4016 in/);
        await pcb('bench-b').fill('0.3');
        await pcb('bench-c').fill('0.3');
        assert.match(await bench(), /overlap by 0.0488 in/);
        await pcb('bench-bore').fill('0.15');
        await pcb('bench-seat').fill('0.14');
        assert.match(await bench(), /seat does not extend beyond/);
        await f('install-allowance').fill('0');
        assert.ok(await picker.isDisabled());
        assert.ok(await f('save').isDisabled());
        assert.match(await pcb('plug').locator('..').innerText(), /front plug/);
        await preview('Installation');
        const chosen = await picker.inputValue();
        assert.match(await f('install-detail').innerText(), /Conflict.*plug/);
        assert.match(await f('install-detail').innerText(), /Unknown.*cable/);
        assert.equal(
          await page.locator('[data-installed="required-empty"][data-conflict="true"]').count(),
          4,
        );
        await pcb('profile').selectOption('basic-54');
        assert.equal(await pcb('plug').inputValue(), '');
        assert.equal(await pcb('bench-thickness').inputValue(), '');
        assert.equal(await pcb('bench-b').isVisible(), false);
        assert.equal(await pcb('rise').inputValue(), '');
        assert.equal(await pcb('turn').inputValue(), '90');
        assert.equal(await pcb('y').inputValue(), '9.2');
        assert.ok(await page.getByText(/Remeasure the posts/).isVisible());
        await f('revert').click();
        assert.equal(await pcb('plug').inputValue(), '1');
        await pcb('profile').selectOption('basic-54');
        await pcb('drop').fill('0');
        await pcb('plug').fill('0.3');
        await pcb('bend').fill('0.4');
        await preview('Installation');
        const partial = await f('install-detail').innerText();
        assert.match(partial, /Conflict.*USB-C cable.*front.*Known dimensions.*front/);
        assert.match(partial, /Unknown.*rise, left overhang/);
        assert.match(partial, /standoff diameter, standoff height/);
        assert.doesNotMatch(partial, /USB-A|Unknown.*drop|Unknown.*USB-C/);
        await f('undo').click();
        assert.equal(await pcb('profile').inputValue(), 'advanced-56-pt');
        await pcb('profile').selectOption('mini-75-pt');
        assert.ok(await page.getByText(/H1 header drawing and STEP disagree/).isVisible());
        await preview('Installation');
        assert.equal(await picker.inputValue(), chosen);
        assert.equal(await pcb('post-height').inputValue(), '');
        assert.match(await pcb('plug').locator('..').innerText(), /right plug/);
        await f('undo').click();
        assert.equal(await pcb('profile').inputValue(), 'advanced-56-pt');
        await f('redo').click();
        assert.equal(await pcb('profile').inputValue(), 'mini-75-pt');
        await f('undo').click();
        await checkAccessibility(page, 'RP2040 ' + (small ? 'touch' : 'desktop'));
        await f('save').click();
        await status('Saved enclosure');
        await f('close').click();
        await page.locator('[data-view="3d"]').click();
        await page
          .locator('.model-conflicts')
          .filter({ hasText: /Player one.*plug/ })
          .waitFor();
        await page.reload();
        await open();
        await picker.selectOption(chosen);
        assert.equal(await pcb('plug').inputValue(), '1');
        assert.equal(await pcb('turn').inputValue(), '90');
        await f('install-remove').click();
        await status('Installation item removed');
        assert.equal(await page.locator('[data-installed]').count(), 0);
        assert.deepEqual(errors, []);
      } catch (e) {
        await captureFailure([page]);
        throw e;
      } finally {
        await browser.close();
        server.close();
      }
    },
  );
