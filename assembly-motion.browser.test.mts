import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function openDock(page: Page, preset: string) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + preset + '"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await page.locator('#cab-assembly').press('Enter');
  const motion = page.locator('#assembly-motion');
  await motion.waitFor();
  return motion;
}

void test('Exploded inspection keeps both stick tops and cases independent across search, cameras, layer changes, orbit and guided steps', () =>
  inStudio('desktop', async (page) => {
    const motion = await openDock(page, 'dock-32');
    const pick = motion.locator('#assembly-part'),
      view = motion.locator('#assembly-view');
    const search = motion.getByRole('searchbox', { name: 'Filter components' });
    const action = (name: string) => motion.getByRole('button', { name, exact: true });
    const slider = (name: string) => motion.getByRole('slider', { name, exact: true });
    const current = motion.getByRole('status');
    await search.fill('player 2');
    assert.equal(await motion.locator('[data-part]:visible').count(), 2);
    await motion.locator('[data-part="M4"]').click();
    assert.match(await current.innerText(), /Player 2 · Case/);
    await search.fill('not a component');
    assert.ok(await motion.getByText('No matching parts.').isVisible());
    assert.equal(await pick.inputValue(), 'M4');
    await search.fill('');
    await pick.selectOption('M1');
    for (const [code, n] of [
      ['M1', 1],
      ['M3', 2],
    ] as const) {
      await view.locator('[data-callout="' + code + '"]').click();
      assert.equal(await pick.inputValue(), code);
      assert.match(await current.innerText(), new RegExp('Player ' + n + ' · Reference slab'));
      assert.equal(await view.locator('[data-state="selected"][data-symbol="control"]').count(), 9);
    }
    await action('Controllers').click();
    assert.equal(await pick.inputValue(), 'M3');
    assert.equal(await view.locator('[data-piece^="M"]').count(), 0);
    assert.ok(await motion.getByText(/Selected part hidden/).isVisible());
    await action('Controllers').click();
    await action('Callouts').click();
    assert.equal(await view.locator('[data-callout]').count(), 0);
    await motion.getByRole('checkbox', { name: 'Show selected part only' }).check();
    assert.equal(await view.locator('[data-piece]:not([data-piece="M3"])').count(), 0);
    for (const camera of ['Front', 'Side', 'Rear', 'Isometric', 'Top']) {
      const b = action(camera);
      await b.click();
      assert.equal(await b.getAttribute('aria-pressed'), 'true');
      assert.equal(await pick.inputValue(), 'M3');
    }
    await slider('Zoom').press('ArrowRight');
    assert.equal(await slider('Zoom').inputValue(), '101');
    await action('Assembled').click();
    assert.equal(await slider('Separation').inputValue(), '0');
    await action('Explode').click();
    assert.equal(await slider('Separation').inputValue(), '100');
    await action('Reset view').click();
    await view.scrollIntoViewIfNeeded();
    const box = required(await view.boundingBox());
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 3 });
    await page.mouse.up();
    assert.equal(await slider('Orbit').inputValue(), '62');
    assert.equal(await slider('Tilt').inputValue(), '29');
    assert.equal(await pick.inputValue(), 'M3');
    await action('Go to assembly step').click();
    assert.equal(await pick.inputValue(), 'M3');
    assert.equal(await slider('Step position').inputValue(), '6');
    assert.equal(await view.locator('[data-piece="12"]').count(), 0);
    assert.ok(await view.locator('[data-piece="1"][data-state="seated"]').count());
    await action('Previous').click();
    assert.equal(await view.locator('[data-piece^="M"]').count(), 0);
    await slider('Step position').press('End');
    assert.ok(await action('Next').isDisabled());
    assert.equal(await pick.inputValue(), '12');
    await slider('Step position').press('Home');
    assert.ok(await action('Previous').isDisabled());
    assert.equal(await view.locator('[data-state="seated"]').count(), 0);
    await page.locator('#assembly-tab-exploded').click();
    assert.equal(await slider('Orbit').inputValue(), '62');
    assert.equal(await view.locator('[data-symbol="control"]').count(), 18);
    await checkAccessibility(page, 'Assembly · exploded dock');
    await page.keyboard.press('Escape');
    await motion.waitFor({ state: 'detached' });
    assert.equal((await exportCabinet(page)).label, 'Dock compact 32');
  }));

void test('A handheld guided assembly selects the opposite stick, displays both held faces and stays within the viewport', () =>
  inStudio('phone', async (page) => {
    const motion = await openDock(page, 'dock-43');
    const pick = motion.locator('#assembly-part');
    for (const code of ['7', '8']) {
      await pick.selectOption(code);
      assert.match(await motion.getByRole('status').innerText(), /Reference only/);
      assert.ok(await motion.locator('.am-notice').isVisible());
    }
    await pick.selectOption('M1');
    await page.locator('#assembly-tab-steps').tap();
    const camera = motion.getByRole('combobox', { name: 'Camera preset' });
    await camera.selectOption('Top');
    assert.equal(await motion.getByRole('slider', { name: 'Tilt' }).inputValue(), '90');
    assert.equal(await pick.inputValue(), 'M1');
    await camera.selectOption('Isometric');
    await motion.locator('[data-callout="M3"]').tap();
    assert.equal(await pick.inputValue(), 'M3');
    assert.equal(await motion.locator('#assembly-step').inputValue(), '5');
    const body = page.locator('#assembly-guide .dialog-body');
    assert.ok(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await motion.getByRole('button', { name: 'Next', exact: true }).tap();
    assert.equal(await pick.inputValue(), '12');
    await checkAccessibility(page, 'Assembly · guided phone');
  }));
