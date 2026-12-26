import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { tab, studioChoice, resizeBeforeMenu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { captureFailure } from './tests/browser-diagnostics.mts';

void test('Board socket locator tracks millimeter placement, rotation and swaps on desktop and narrow screens', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  const context = await browser.newContext({
    ...touchContext,
    viewport: { width: 1360, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const field = (key: string) => page.locator('#enclosure-' + key);
  const pcb = (key: string) => field('install-pcb-' + key);
  async function measure(values: Record<string, number>) {
    for (const [key, value] of Object.entries(values)) await field(key).fill(String(value));
    await field('preview').click();
    await field('status').filter({ hasText: 'Measurement preview updated' }).waitFor();
    await page.locator('#enclosure-close:enabled').waitFor();
  }
  try {
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Millimeters');
    await tab(page, 'panel');
    await page.locator('#plan-enclosure').click();
    await field('expand').click();
    await field('body-kind').selectOption('rectangular');
    await field('pose-kind').selectOption('measured');
    await measure({
      width: 508,
      depth: 355.6,
      rearTop: 76.2,
      frontTop: 76.2,
      wallThickness: 12.7,
      baseThickness: 12.7,
      x: 25.4,
      y: 25.4,
      zRear: 95.25,
      zFront: 95.25,
    });
    await field('interior-kind').selectOption('measured');
    await measure({
      interiorX: 12.7,
      interiorY: 12.7,
      interiorZ: 12.7,
      interiorWidth: 482.6,
      interiorDepth: 330.2,
      interiorHeight: 63.5,
    });
    await field('install-item').selectOption('+pcb');
    const detail = pcb('sockets'),
      toggle = detail.locator('summary');
    await toggle.press('Enter');
    assert.match(await detail.innerText(), /Enter X and Y/);
    await pcb('x').fill('40');
    await pcb('y').fill('50');
    assert.match(await detail.innerText(), /USB-B · right · X 136.3 mm · Y 66.256 mm/);
    assert.match(await detail.innerText(), /USB-C · right · X 136.3 mm · Y 80.256 mm/);
    assert.deepEqual(await detail.locator('svg text').allTextContents(), ['A', 'B', 'C']);
    assert.equal(await detail.locator('svg circle').count(), 4);
    await pcb('turn').selectOption('90');
    assert.match(await detail.innerText(), /USB-B · front · X 69.054 mm · Y 146.3 mm/);
    await resizeBeforeMenu(page, 390, 844);
    assert.ok(
      await detail.locator('svg').evaluate((svg) => {
        const frame = svg.getBoundingClientRect();
        return Array.from(svg.querySelectorAll('text')).every((letter) => {
          const glyph = letter.getBoundingClientRect();
          return (
            glyph.top >= frame.top &&
            glyph.bottom <= frame.bottom &&
            glyph.left >= frame.left &&
            glyph.right <= frame.right
          );
        });
      }),
      'Turned socket labels must stay within the top view.',
    );
    await pcb('profile').selectOption('mini-75-pt');
    assert.match(await detail.innerText(), /USB-C · right · X 64 mm · Y 65.7 mm/);
    assert.doesNotMatch(await detail.innerText(), /USB-B/);
    assert.deepEqual(await detail.locator('svg text').allTextContents(), ['A', 'C']);
    assert.ok(await detail.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
    await toggle.tap();
    assert.equal(await detail.locator('svg').isVisible(), false);
    await toggle.tap();
    await pcb('profile').selectOption('basic-54');
    assert.equal(await pcb('rise').inputValue(), '');
    assert.equal(await pcb('plug').inputValue(), '');
    await pcb('x').fill('');
    assert.doesNotMatch(await detail.innerText(), /NaN|Infinity| · X [0-9]/);
    await checkAccessibility(page, 'Board socket alignment');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
});
