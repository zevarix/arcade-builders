import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { resizeBeforeMenu, studioChoice } from './tests/workspace.mts';

async function theme(page: Page, desired: 'light' | 'dark') {
  if ((await page.locator('html').getAttribute('data-theme')) !== desired)
    await page.locator('#d-mode').click();
  await page.locator('html[data-theme="' + desired + '"]').waitFor();
}

async function targets(scope: Locator) {
  const report = await scope.evaluate((root) => {
    const min = matchMedia('(pointer: coarse)').matches ? 44 : 24;
    const results: string[] = [];
    let count = 0;
    for (const e of root.querySelectorAll('button,a[href],summary,input,select')) {
      if (
        !e.getClientRects().length ||
        e.matches(':disabled') ||
        getComputedStyle(e).visibility !== 'visible'
      )
        continue;
      const target = e.matches('[type="checkbox"],[type="radio"]') ? (e.closest('label') ?? e) : e;
      const { width, height } = target.getBoundingClientRect();
      count++;
      if (height < min || width < 24)
        results.push((e.id || e.textContent.slice(0, 30)) + ' ' + width + ' × ' + height);
    }
    return { count, results };
  });
  assert.ok(report.count > 3);
  assert.deepEqual(report.results, []);
}

async function clearCenters(controls: Locator, count: number) {
  const hits = await controls.evaluateAll((items) =>
    items.map((e) => {
      const r = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }),
  );
  assert.equal(hits.length, count);
  assert.ok(hits.every(Boolean), JSON.stringify(hits));
}

void test('Control, disclosure and link targets in both themes and dark mode axe across studios and Workshop tabs', () =>
  inStudio('desktop', async (page) => {
    const desk = page.locator('#desk');
    await page.locator('#model-notice').waitFor();
    for (const [subject, selector] of [
      ['Controller', '#model-stage'],
      ['Artwork', '#art-canvas'],
      ['Budget', '.cost-actions button'],
      ['Wiring', '#wire-stage'],
    ] as const) {
      if (subject !== 'Controller') await studioChoice(page, subject);
      await page.locator(selector).first().waitFor();
      for (const color of ['light', 'dark'] as const) {
        await theme(page, color);
        await targets(desk);
      }
      await checkAccessibility(page, 'Dark ' + subject);
    }
    await studioChoice(page, 'Controller');
    const gallery = await openGallery(page);
    await gallery.locator('.lg-turn').waitFor();
    await targets(gallery);
    await checkAccessibility(page, 'Dark gallery');
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await page.locator('#cab-ready').waitFor();
    await targets(desk);
    await checkAccessibility(page, 'Dark cabinet');
    await page.locator('#cab-ready').press('Enter');
    const ready = page.locator('#ready-dialog[open]');
    await ready.locator('#ready-check-0').waitFor();
    for (const name of ['review', 'stock', 'joints', 'templates', 'sequence', 'progress']) {
      const tab = ready.locator('#ready-' + name);
      if (name !== 'review') await tab.click();
      await ready.locator('#ready-' + name + '[aria-pressed=true]').waitFor();
      await targets(ready);
      await checkAccessibility(page, 'Dark workshop ' + name);
    }
  }));

void test('Narrow toolbars expose Wiring options, keep both unit labels visible and retain complete 3D notes', () =>
  inStudio('phone', async (page) => {
    const desk = page.locator('#desk');
    await page
      .locator('#model-notice')
      .filter({ hasText: /Panel only/ })
      .waitFor();
    for (const [w, h] of [
      [320, 690],
      [390, 844],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      for (const color of ['light', 'dark'] as const) {
        await theme(page, color);
        await targets(desk);
        assert.ok(
          await page
            .locator('#model-notice')
            .evaluate(
              (e) =>
                e.clientHeight + 1 >= e.scrollHeight &&
                e.getBoundingClientRect().bottom <=
                  (document.querySelector('#studio-model')?.getBoundingClientRect().bottom ?? 0) +
                    1,
            ),
        );
      }
    }
    for (const [subject, selector] of [
      ['Artwork', '#art-canvas'],
      ['Budget', '.cost-actions button'],
      ['Wiring', '#wire-stage'],
    ] as const) {
      await studioChoice(page, subject);
      await page.locator(selector).first().waitFor();
      for (const [w, h] of [
        [320, 690],
        [390, 844],
      ] as const) {
        await resizeBeforeMenu(page, w, h);
        for (const color of ['light', 'dark'] as const) {
          await theme(page, color);
          await targets(desk);
        }
      }
    }
    for (const [w, h] of [
      [320, 690],
      [360, 800],
      [390, 844],
      [640, 450],
      [844, 390],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      for (const unit of ['Millimeters', 'Inches'] as const) {
        await studioChoice(page, unit);
        assert.ok(
          await page
            .locator('#units')
            .evaluate(
              (e) =>
                e.getBoundingClientRect().right <= innerWidth && e.scrollWidth <= e.clientWidth + 1,
            ),
        );
      }
    }
    await resizeBeforeMenu(page, 320, 690);
    const more = page.locator('#quick-next');
    await more.click();
    assert.ok(await page.locator('#quick').evaluate((e) => e.scrollLeft > 0));
    const tools = page.locator('#studio-tools');
    await tools.click();
    const commands = page.locator('#flyout button');
    for (const label of ['Worksheet', 'Underside', 'Panel ·', 'Zoom ·'])
      await commands.filter({ hasText: label }).first().waitFor();
    await commands.filter({ hasText: 'Zoom · 150%' }).click();
    assert.equal(await page.locator('#wire-zoom').inputValue(), '150%');
    await tools.click();
    await commands.filter({ hasText: 'Worksheet' }).click();
    assert.equal(await page.locator('#wire-list').innerText(), 'Diagram');
  }));

void test('Gallery actions stay separate from turntable and controller, and Cabinet dimensions and checks remain reachable', () =>
  inStudio('phone', async (page) => {
    await resizeBeforeMenu(page, 844, 390);
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.lg-turn').waitFor();
    await clearCenters(gallery.locator('.lg-turn > *'), 4);
    const search = gallery.getByRole('searchbox');
    await search.fill('no matching cabinets anywhere');
    await clearCenters(gallery.getByRole('button', { name: 'Cancel' }), 1);
    await search.fill('');
    await resizeBeforeMenu(page, 390, 844);
    await gallery.locator('[data-preset="dock-32"]').click();
    const linked = gallery.locator('.lg-linked');
    await linked.scrollIntoViewIfNeeded();
    await clearCenters(linked, 1);
    await targets(gallery);
    await gallery.locator('.primary:enabled').click();
    await page.locator('#mount-position').waitFor();
    for (const [w, h] of [
      [320, 690],
      [360, 800],
      [640, 450],
      [844, 390],
      [390, 844],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      await targets(page.locator('#desk'));
      assert.ok(
        await page.locator('#cab-scene').evaluate((scene) => {
          const guide = scene.querySelector('#cab-guide')?.getBoundingClientRect();
          const slider = scene.querySelector('#mount-travel')?.getBoundingClientRect();
          const position = scene.querySelector('#mount-position')?.getBoundingClientRect();
          const view = scene.querySelector('#cab-viewport')?.getBoundingClientRect();
          return (
            guide &&
            slider &&
            position &&
            view &&
            guide.bottom <= scene.getBoundingClientRect().bottom + 1 &&
            position.top >= slider.top &&
            position.bottom <= slider.bottom &&
            (innerWidth !== 844 || view.height >= 160)
          );
        }),
        String(w),
      );
    }
    await page.locator('#cab-ready').press('Enter');
    const ready = page.locator('#ready-dialog[open]');
    await ready.locator('#ready-check-0').waitFor();
    await targets(ready);
    assert.match(
      await ready.locator('.wr-findings').innerText(),
      /conflicts?[\s\S]+missing measurements?/,
    );
    const checks = ready.locator('fieldset.wr-list label');
    await clearCenters(ready.locator('fieldset.wr-list label:nth-of-type(-n+3)'), 3);
    await checks.first().evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await clearCenters(ready.locator('fieldset.wr-list label:nth-of-type(-n+4)'), 4);
    for (const [w, h] of [
      [320, 390],
      [520, 450],
      [640, 450],
      [844, 390],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      await clearCenters(ready.locator('.wr-actions button'), 4);
    }
  }));
