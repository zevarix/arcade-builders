import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { checkAccessibility } from './tests/accessibility.mts';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';

const storageKey = 'arcade-builders:legend-shortlist:v1';
const compare = (gallery: Locator, count: number) =>
  gallery.getByRole('button', { name: 'Compare (' + count + ')', exact: true });
const add = (gallery: Locator) => gallery.getByRole('button', { name: 'Add to comparison' });
const ids = (comparison: Locator) =>
  comparison
    .locator('[data-compare]')
    .evaluateAll((cards) => cards.map((e) => e.getAttribute('data-compare')));

void test('Keyboard shortlist survives filters and reload without replacing a cabinet on cancel', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="mk2"]').press('Enter');
    await gallery.getByRole('button', { name: 'Use cabinet' }).press('Enter');
    await page.locator('#cab-base').fill('23');
    await page.locator('#cab-base').press('Tab');
    const old = await exportCabinet(page);
    assert.equal(old.shell.base, 23);

    await openGallery(page);
    const list = ['modern-32', 'dock-43', 'super-sprint'];
    const search = gallery.getByRole('searchbox');
    for (const id of list) {
      await search.fill(id);
      await gallery.locator('[data-preset="' + id + '"]').press('Enter');
      await add(gallery).press('Enter');
    }
    await search.fill('smash-tv');
    assert.ok(await add(gallery).isDisabled());
    await search.fill('nothing matches this');
    await compare(gallery, 3).press('Enter');
    const comparison = page.locator('#legend-compare');
    assert.ok(await comparison.evaluate((e) => e.contains(document.activeElement)));
    assert.deepEqual(await ids(comparison), list);
    await checkAccessibility(page, 'Compare three shortlisted cabinets');
    await comparison.getByRole('button', { name: /Back to gallery/ }).press('Enter');
    assert.ok(await compare(gallery, 3).evaluate((e) => e === document.activeElement));
    await compare(gallery, 3).press('Enter');
    await page.keyboard.press('Escape');
    assert.ok(await compare(gallery, 3).evaluate((e) => e === document.activeElement));
    await search.fill('dock-43');
    await gallery.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
    await page.locator('#cab-cancel').press('Enter');
    assert.deepEqual(await exportCabinet(page), old);
    assert.deepEqual(
      await page.evaluate((key) => localStorage.getItem(key), storageKey),
      JSON.stringify(list),
    );
    await page.reload();
    await openGallery(page);
    await compare(gallery, 3).press('Enter');
    assert.deepEqual(await ids(comparison), list);
    await comparison
      .locator('[data-compare="dock-43"]')
      .getByRole('button', { name: /Remove/ })
      .press('Enter');
    assert.deepEqual(await ids(comparison), ['modern-32', 'super-sprint']);
    await comparison.getByRole('button', { name: 'Clear comparison' }).press('Enter');
    assert.ok(await search.evaluate((e) => e === document.activeElement));
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), storageKey), null);
  }));

void test('Phone comparison carries a metric doorway into Review and keeps history independent', () =>
  inStudio('phone', async (page) => {
    await studioChoice(page, 'Millimeters');
    await menu(page, 'File', 'New cabinet');
    await page.locator('#cab-example').tap();
    await page.locator('#cab-base').waitFor();
    const old = await exportCabinet(page);
    const gallery = await openGallery(page);
    for (const id of ['modern-32', 'home-17']) {
      await gallery.locator('[data-preset="' + id + '"]').tap();
      await add(gallery).tap();
      await gallery.locator('.lg-back').tap();
    }
    await compare(gallery, 2).tap();
    const view = page.locator('#legend-compare');
    const rolling = view.locator('[data-compare="modern-32"]');
    const carry = view.getByLabel('Carry doorway to Review');
    await view.getByLabel('Door height').fill('2032');
    await view.getByLabel('Allowance per side').fill('12.7');
    const width = view.getByLabel('Door width');
    await width.fill('0');
    assert.equal(await width.getAttribute('aria-invalid'), 'true');
    assert.ok(await carry.isDisabled());
    await width.fill('914.4');
    // 36 inches minus two half-inch allowances leaves 35 for a 38.5-inch body.
    assert.match(await rolling.innerText(), /88\.9 mm short/);
    await view.getByLabel('Orientation').selectOption('rotated');
    assert.doesNotMatch(await rolling.innerText(), /88\.9 mm short/);
    assert.ok(!(await carry.isChecked()));
    await carry.check();
    assert.ok(
      await view.evaluate((e) =>
        [e, ...e.querySelectorAll('[data-compare]')].every(
          (node) => node.scrollWidth <= node.clientWidth + 1,
        ),
      ),
    );
    await rolling.getByRole('button', { name: /Use cabinet/ }).tap();
    await page.locator('#cab-tab-cab-review').tap();
    const review = page.locator('#cab-review');
    await review.getByRole('button', { name: 'Transport', exact: true }).tap();
    await review.locator('details summary').first().tap();
    assert.equal(await review.getByLabel('Opening width').inputValue(), '914.4');
    assert.equal(await review.getByLabel('Orientation').inputValue(), 'rotated');
    const applied = await exportCabinet(page);
    assert.equal(applied.label, 'Rolling 32');
    const passages = required(applied.review).passages;
    assert.equal(passages.length, 1);
    const p = required(passages[0]);
    assert.deepEqual(
      [p.width, p.height, p.allowance, p.orientation, p.stripped],
      [36, 80, 0.5, 'rotated', false],
    );
    await menu(page, 'Edit', 'Undo');
    assert.deepEqual(await exportCabinet(page), old);
    await menu(page, 'Edit', 'Redo');
    assert.deepEqual(await exportCabinet(page), applied);
  }));

void test('A shortlist ignores stale IDs and remains usable when browser storage is blocked', () =>
  inStudio('desktop', async (page) => {
    await page.evaluate((key) => {
      localStorage.setItem(
        key,
        JSON.stringify(['unknown', 'mk2', 'mk2', null, 'modern-32', 'dock', 'smash-tv']),
      );
    }, storageKey);
    const gallery = await openGallery(page);
    await compare(gallery, 3).click();
    const comparison = page.locator('#legend-compare');
    assert.deepEqual(await ids(comparison), ['mk2', 'modern-32', 'dock']);
    await page.reload();
    await page.evaluate(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Storage unavailable', 'SecurityError');
        },
      });
    });
    await openGallery(page);
    for (const id of ['dock', 'mk2']) {
      await gallery.locator('[data-preset="' + id + '"]').click();
      await add(gallery).click();
    }
    await compare(gallery, 2).click();
    assert.deepEqual(await ids(comparison), ['dock', 'mk2']);
    await gallery.getByRole('button', { name: 'Close dialog' }).click();
    await gallery.waitFor({ state: 'detached' });
    assert.ok(await page.locator('#cab-legends').isVisible());
  }));

void test('Browse from Controller, compare dock widths and depths and resume a local revision', () =>
  inStudio('desktop', async (page) => {
    const browse = page.locator('#browse-cabinets');
    assert.ok(await browse.isVisible());
    await browse.press('Enter');
    const gallery = page.locator('#legends[open]');
    const search = gallery.getByRole('searchbox');
    await search.fill('nothing matches this');
    await gallery.getByRole('button', { name: 'Show all cabinets' }).press('Enter');
    assert.ok(await search.evaluate((e) => document.activeElement === e));
    assert.equal(await gallery.locator('.lg-tile:visible').count(), 51);
    for (const id of ['dock-32', 'dock-43']) {
      await gallery.locator('[data-preset="' + id + '"]').press('Enter');
      await add(gallery).press('Enter');
    }
    await compare(gallery, 2).press('Enter');
    const comparison = page.locator('#legend-compare');
    await comparison.getByLabel('Door width').fill('36');
    await comparison.getByLabel('Door height').fill('80');
    const gaps = comparison.locator('.lg-gaps');
    assert.equal(await comparison.locator('.lg-short').count(), 2);
    for (const [i, short] of [4, 9.5].entries())
      assert.ok((await gaps.nth(i).innerText()).includes('Width across · ' + short + ' in short'));
    await comparison.getByLabel('Orientation').selectOption('rotated');
    for (const [i, left] of [8, 4].entries())
      assert.ok((await gaps.nth(i).innerText()).includes('Depth across · ' + left + ' in left'));
    await comparison.locator('[data-compare="dock-32"] .lg-pick').press('Enter');
    const base = page.locator('#cab-base');
    await base.fill('23');
    await base.press('Tab');
    const name = await page.locator('#cab-name').inputValue();
    await menu(page, 'File', 'Save cabinet');
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    const resume = page.locator('#resume-cabinet');
    await resume.waitFor();
    const label = await resume.innerText();
    assert.ok(label.includes(name + ' · Local revision 1'));
    for (const mode of ['Artwork', 'Budget', 'Wiring'] as const) {
      await studioChoice(page, mode);
      await studioChoice(page, 'Controller');
      await resume.waitFor();
      assert.equal(await resume.innerText(), label);
    }
    await resume.press('Enter');
    await page.locator('#cab-stage').waitFor();
    assert.equal(await base.inputValue(), '23');
    await page.locator('#cab-tab-cab-review').press('Enter');
    await page.locator('#cab-precut').press('Enter');
    await page.locator('#ready-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#ready-dialog[open]').waitFor({ state: 'hidden' });
    assert.ok(await page.locator('#cab-precut').evaluate((e) => e === document.activeElement));
  }));

void test('Touch and keyboard reach compact Cabinet, Artwork and Budget commands', () =>
  inStudio('phone', async (page) => {
    const browse = page.locator('#browse-cabinets');
    const edge = await browse.boundingBox();
    assert.ok(edge && edge.x >= 0 && edge.x + edge.width <= 320);
    await browse.tap();
    await page.locator('#legends [data-preset="dock-32"]').tap();
    await page.locator('#legends .lg-detail .primary').tap();
    await page.locator('#cab-stage').waitFor();
    const more = page.locator('#studio-tools');
    const list = page.locator('#flyout');
    for (const width of [320, 360, 390, 520, 521, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await more.tap();
      for (const action of ['Save cabinet', 'Undo', 'Redo'])
        assert.ok(await list.locator('button').filter({ hasText: action }).isVisible());
      await page.keyboard.press('Escape');
      assert.ok(await more.evaluate((e) => e === document.activeElement));
    }
    await page.setViewportSize({ width: 640, height: 450 });
    const stage = required(await page.locator('#cab-viewport').boundingBox());
    const dock = required(await page.locator('#dock').boundingBox());
    assert.ok(stage.x + stage.width <= dock.x && stage.height >= 100);
    await page.setViewportSize({ width: 360, height: 800 });
    await studioChoice(page, 'Artwork');
    await page.locator('#art-canvas').waitFor();
    await more.tap();
    await list.locator('button').filter({ hasText: 'Move' }).tap();
    await studioChoice(page, 'Budget');
    await page.locator('#cost-scope').waitFor();
    await more.press('Enter');
    assert.ok(await list.locator('button').filter({ hasText: 'Save project' }).isVisible());
    await list.locator('button').filter({ hasText: 'Scope · Controller' }).press('Enter');
    assert.equal(await page.locator('#cost-scope').inputValue(), 'controller');
  }));
