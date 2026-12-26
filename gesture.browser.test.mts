import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { view, tab, menu } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('Pan keeps touch targets, cancel, capture loss and Fit independent of measured controls', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({ ...touchContext });
    const page = await context.newPage(),
      errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);
    await view(page, '2d');
    await tab(page, 'groups');
    await page.locator('#new-group').tap();
    await page.locator('#group-members input[data-part-id="b2"]').check();
    await tab(page, 'panel');
    await page.fill('#width', '20');
    await page.locator('#width').press('Tab');
    const layout = page.locator('#layout'),
      zoom = page.locator('#zoom-in'),
      fit = page.locator('#fit-view'),
      pan = page.locator('#d-pan');
    const box = () => layout.getAttribute('viewBox');
    const design = () =>
      page.evaluate(() =>
        Object.entries(localStorage).filter(([k]) => k.startsWith('arcade-planner/design-v')),
      );
    const initial = await box(),
      before = await design();
    assert.ok(before.length);
    const control = layout.locator('[data-id="b1"]');
    const touchPolicy = () => layout.evaluate((e) => getComputedStyle(e).touchAction);
    const ordinary = await touchPolicy();
    const start = async () => {
      await zoom.tap();
      await pan.tap();
      assert.equal(await pan.getAttribute('aria-pressed'), 'true');
      assert.equal(await touchPolicy(), 'pinch-zoom');
      assert.equal(await control.evaluate((el) => getComputedStyle(el).touchAction), 'pinch-zoom');
    };
    const finish = async () => {
      await fit.tap();
      await page.locator('#d-pan[aria-pressed="false"]').waitFor();
      assert.equal(await box(), initial);
      assert.equal(await touchPolicy(), ordinary);
      assert.deepEqual(await design(), before);
    };
    const center = async () => {
      const b = required(await control.boundingBox());
      const x = Math.round(b.x + b.width / 2),
        y = Math.round(b.y + b.height / 2);
      assert.ok(
        await page.evaluate(
          ({ x, y }) =>
            document.elementFromPoint(x, y)?.closest('[data-id]')?.getAttribute('data-id') === 'b1',
          { x, y },
        ),
      );
      return { x, y };
    };
    await start();
    await checkAccessibility(page, 'Touch pan on the controller');
    const prior = await box();
    // Exercise a real captured pointer in every engine. Check both paths for
    // aborting a gesture before the next native toolbar activation.
    for (const loss of ['pointercancel', 'lostpointercapture']) {
      const { x, y } = await center();
      await layout.evaluate((svg) =>
        svg.addEventListener(
          'gotpointercapture',
          (e) =>
            svg.setAttribute(
              'data-test-capture',
              String(e instanceof PointerEvent ? e.pointerId : -1),
            ),
          { once: true },
        ),
      );
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 34, y + 9, { steps: 3 });
      assert.notEqual(await box(), prior);
      await layout.evaluate((svg, reason) => {
        const id = Number(svg.getAttribute('data-test-capture'));
        svg.removeAttribute('data-test-capture');
        if (!svg.hasPointerCapture(id)) throw Error('Expected an active pointer capture');
        if (reason === 'pointercancel')
          svg.dispatchEvent(
            new PointerEvent('pointercancel', {
              bubbles: true,
              pointerId: id,
              pointerType: 'mouse',
            }),
          );
        else svg.releasePointerCapture(id);
      }, loss);
      await page.mouse.move(x + 42, y + 15);
      await page.mouse.up();
      assert.equal(await box(), prior);
    }
    await menu(page, 'View', 'Pan right');
    assert.notEqual(await box(), prior);
    await finish();
    const cdp = browserEngine.name() === 'chromium' ? await context.newCDPSession(page) : null;
    if (cdp) {
      const send = (
        type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
        ...touchPoints: { id: number; x: number; y: number }[]
      ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      for (const cancel of [false, true, false]) {
        await start();
        const { x, y } = await center();
        const startBox = await box();
        await send('touchStart', { id: 1, x, y });
        for (let i = 1; i <= 4; i++)
          await send('touchMove', { id: 1, x: x + 12 * i, y: y - 5 * i });
        assert.notEqual(await box(), startBox);
        await send(cancel ? 'touchCancel' : 'touchEnd');
        if (cancel) assert.equal(await box(), startBox);
        // Keep this tap immediately after the swipe. Chromium previously delivered
        // pointerup here but omitted the button's native click.
        await finish();
      }
    }
    await page.locator('#undo').tap();
    assert.equal(await page.locator('#width').inputValue(), '18');
    if (cdp) {
      await start();
      const startBox = await box();
      const { x, y } = await center();
      const pair = (d: number) => [
        { id: 1, x: x - d, y },
        { id: 2, x: x + d, y },
      ];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pair(30) });
      for (let i = 1; i <= 6; i++)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: pair(30 + i * 10),
        });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction(() => (window.visualViewport?.scale ?? 1) > 1);
      assert.equal(await box(), startBox);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
