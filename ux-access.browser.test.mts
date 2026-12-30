import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio } from './tests/legend-browser.mts';
import { resizeBeforeMenu, studioChoice, tab, view } from './tests/workspace.mts';

async function clearView(page: Page, selector: string) {
  const canvas = page.locator(selector);
  await canvas.waitFor();
  const visible = await canvas.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const dock = document.querySelector('#dock')?.getBoundingClientRect();
    const stage = e.closest('#stage')?.getBoundingClientRect();
    if (
      !dock ||
      !stage ||
      r.height < 70 ||
      r.width < 160 ||
      (r.right > dock.left + 1 && r.bottom > dock.top + 1) ||
      r.top < stage.top - 1 ||
      r.bottom > stage.bottom + 1 ||
      dock.right > innerWidth + 1
    )
      return false;
    return [0.1, 0.5, 0.9].every((position) =>
      e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * position)),
    );
  });
  assert.ok(
    visible,
    selector + ' visible alongside inspector at ' + String(page.viewportSize()?.width),
  );
}

void test('Short screens keep the controller in view while using camera and inspector controls', () =>
  inStudio('phone', async (page) => {
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    for (const [w, h] of [
      [568, 320],
      [568, 450],
      [568, 501],
      [320, 450],
      [690, 320],
      [640, 450],
      [844, 390],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      await clearView(page, '#model-stage');
      await page.locator('#model-in').tap();
      assert.equal(await page.locator('#model-zoom').innerText(), '125%');
      await page.locator('#model-reset').tap();
      await page.locator('#model-move').tap();
      await clearView(page, '#model-stage');
      await page.locator('#model-axis').press('Enter');
      await page.locator('#flyout').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#model-axis:focus').waitFor();
      await page.locator('#model-navigate').tap();
      await clearView(page, '#model-stage');
      await view(page, '2d');
      await clearView(page, '#layout');
      await page.locator('#tab-selected').press('Home');
      await page.locator('#tab-panel:focus').waitFor();
      await page.locator('#width').tap();
      await view(page, '3d');
      await page.locator('#model-stage').waitFor();
    }
  }));

void test('Keyboard focus and metric enclosure preview survive narrow, landscape and tablet reflow', () =>
  inStudio('desktop', async (page) => {
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
    await resizeBeforeMenu(page, 640, 450);
    await page.locator('#model-stage').press('=');
    assert.equal(await page.locator('#model-zoom').innerText(), '125%');
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.locator('#d-mode').press('Enter');
      await page.locator('html[data-theme="' + theme + '"]').waitFor();
      await checkAccessibility(page, theme + ' landscape controller');
    }
    await resizeBeforeMenu(page, 320, 700);
    await studioChoice(page, 'Millimeters');
    await tab(page, 'panel');
    const trigger = page.locator('#plan-enclosure');
    await trigger.press('Enter');
    const height = page.locator('#enclosure-box-height');
    await height.fill('63.5');
    await page.locator('#enclosure-box-total').filter({ hasText: '82.55 mm' }).waitFor();
    for (const [w, h] of [
      [568, 320],
      [640, 450],
      [820, 1024],
      [1360, 900],
      [320, 450],
      [320, 700],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      assert.equal(await height.inputValue(), '63.5');
      assert.ok(await height.evaluate((e) => e === document.activeElement));
      assert.equal(
        await page.locator('#enclosure-box-total').innerText(),
        'Box + panel · 82.55 mm tall',
      );
    }
    await page.locator('#enclosure-internals').check();
    await page.locator('#enclosure-lid-model .lid-ring').first().waitFor({ state: 'attached' });
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#enclosure-close').press('Enter');
    await page.locator('#enclosure-planner').waitFor({ state: 'detached' });
    await page.locator('#plan-enclosure:focus').waitFor();
    assert.equal(await page.locator('#model-stage [data-kind="case"]').count(), 0);
  }));
