import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';

void test('dragging the upright base moves both front feet in the side preview, undo, and saved cabinet', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const cab = (id: string) => page.locator('#cab-' + id);
    const review = (title: string) =>
      cab('review').getByRole('button', { name: title, exact: true }).click();
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#studio-subject').waitFor();
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await cab('tab-cab-review').click();
    await review('Try worked example');
    await cab('tab-cab-shape').click();
    await cab('views').getByText('2D', { exact: true }).click();
    const grip = cab('drawing').locator('[data-station="1"]');
    await grip.waitFor();
    const geometry = async () => {
      const edge = await cab('profile').evaluate((el) => {
        if (!(el instanceof SVGPolygonElement)) throw Error('Missing profile');
        return { rear: el.points.getItem(0).x, front: el.points.getItem(1).x };
      });
      const front = required(await grip.boundingBox());
      const x = front.x + front.width / 2;
      const foot = async (id: string) =>
        cab('drawing')
          .locator('[data-rev-owner="' + id + '"]')
          .evaluate((el) => {
            if (!(el instanceof SVGGElement)) throw Error('Missing contact');
            const b = el.getBBox();
            return { x: b.x, width: b.width };
          });
      const scale = (edge.front - edge.rear) / Number(await cab('base').inputValue());
      for (const [id, end] of [
        ['ex-fl', false],
        ['ex-fr', false],
        ['ex-rl', true],
        ['ex-rr', true],
      ] as const) {
        const box = await foot(id);
        const center = box.x + box.width / 2;
        // During preview the form may still hold the prior base, so measure
        // each contact's two-inch footprint independently in the live SVG.
        const inset = (end ? edge.front - center : center - edge.rear) / (box.width / 2);
        assert.ok(Math.abs(inset - 2.5) < 0.12, id + ' inset ' + inset);
      }
      return { x, y: front.y + front.height / 2, scale };
    };
    const start = await geometry();
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - (28 - 18.8157) * start.scale, start.y, { steps: 4 });
    assert.ok((await geometry()).x < start.x - 10);
    await page.mouse.up();
    await geometry();
    const dragged = Number(await cab('base').inputValue());
    assert.ok(Math.abs(dragged - 18.8157) < 0.35, 'base after drag ' + dragged);
    await cab('undo').click();
    assert.equal(await cab('base').inputValue(), '28');
    await geometry();
    await cab('redo').click();
    await geometry();
    await cab('save').click();
    await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await cab('stage').locator('[data-ledge]').first().waitFor({ state: 'attached' });
    assert.equal(Number(await cab('base').inputValue()), dragged);
    const openSupport = async () => {
      await cab('tab-cab-review').click();
      await review('Support');
    };
    await openSupport();
    const support = (which: string) =>
      cab('review')
        .locator('details')
        .filter({ hasText: 'Front ' + which + ' foot' });
    const left = support('left'),
      right = support('right');
    await left.locator('summary').click();
    const mode = left.getByLabel('Position on resize');
    const y = left.getByLabel('Center Y');
    assert.equal(await mode.inputValue(), 'frontLeft');
    assert.ok(Math.abs(Number(await y.inputValue()) - (dragged - 2.5)) < 0.002);
    await mode.selectOption('fixed');
    await cab('tab-cab-shape').click();
    await cab('base').fill('24');
    await cab('base').press('Tab');
    await openSupport();
    assert.ok(Math.abs(Number(await y.inputValue()) - (dragged - 2.5)) < 0.002);
    await right.locator('summary').click();
    assert.equal(await right.getByLabel('Center Y').inputValue(), '21.5');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
