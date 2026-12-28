import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

void test('Home arcade phone filters show both rolling docks and the two fixed decks', () =>
  inStudio('phone', async (page) => {
    const gallery = await openGallery(page);
    const tiles = gallery.locator('[data-preset]:visible');
    assert.equal(await tiles.count(), 51);
    await gallery.getByRole('button', { name: 'Filters' }).tap();
    const collection = gallery.getByRole('combobox', { name: 'Collection' });
    assert.equal(await collection.locator('option[value]:not([value=""])').count(), 10);
    await collection.selectOption({ label: 'Home arcade' });
    assert.equal(await tiles.count(), 10);
    await gallery.getByRole('button', { name: /Filters/ }).tap();
    const preview = gallery.locator('.lg-object');
    for (const id of ['dock-32', 'dock-43', 'home-17', 'home-42']) {
      await gallery.locator('[data-preset="' + id + '"]').tap();
      await preview.locator('[data-brake="total"]').nth(3).waitFor({ state: 'attached' });
      assert.equal(await preview.locator('[data-brake="total"]').count(), 4);
      assert.equal(
        await preview.locator('[data-legend-panel]').count(),
        id.startsWith('dock-') ? 2 : 0,
      );
      if (id !== 'home-42') await gallery.locator('.lg-back').tap();
    }
    await gallery.getByRole('button', { name: 'Use cabinet' }).tap();
    await page.locator('#cab-show-players').tap();
    await page.locator('#st-player').selectOption({ label: 'Player 2' });
    const assignment = page.locator('#st-control-assignment');
    await assignment.fill('Steer');
    await assignment.press('Tab');
    const cabinet = await exportCabinet(page);
    const stations = required(cabinet.players).stations;
    assert.equal(stations.length, 2);
    assert.equal(stations[0]?.controls[0]?.assignment, 'Direction');
    assert.equal(stations[1]?.controls[0]?.assignment, 'Steer');
    for (const player of stations) {
      const actions = player.controls.filter((c) => c.kind === 'button').map((c) => c.assignment);
      assert.equal(actions.length, 6);
      assert.ok(actions.includes('Block') && actions.includes('Run'));
    }
    assert.equal(
      cabinet.accessories?.filter((a) => a.kind === 'caster' && a.brake === 'total').length,
      4,
    );
  }));

void test('A docked home cabinet retains the other stick when editing and reopening Player 2', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await page.locator('#cab-tab-cab-mount').click();
    await page.locator('#mount-station').selectOption('1');
    const before = await exportCabinet(page);
    const dock = required(before.mount).source;
    assert.equal(dock.kind, 'arcade-builders-dock');
    assert.equal(dock.slots.length, 2);
    const [first, second] = dock.slots;
    assert.notEqual(first?.digest, second?.digest);
    await page.locator('#mount-edit-copy').click();
    await page.locator('#enclosure-expand').click();
    const width = page.locator('#enclosure-width');
    assert.equal(await width.inputValue(), '18');
    await width.fill('18.25');
    await page.locator('#enclosure-preview').click();
    let message = '';
    page.once('dialog', async (confirmation) => {
      message = confirmation.message();
      await confirmation.accept();
    });
    await page.locator('#enclosure-save').click();
    await page.locator('#enclosure-planner').waitFor({ state: 'detached' });
    assert.match(message, /Edit Player 2 in this cabinet only/);

    const after = await exportCabinet(page);
    const changed = required(after.mount).source;
    assert.equal(changed.kind, 'arcade-builders-dock');
    assert.deepEqual(changed.slots[0], first);
    assert.notEqual(changed.slots[1]?.digest, second?.digest);
    const copy = required(
      changed.sources.find((s) => s.digest === changed.slots[1]?.digest),
    ).enclosure;
    assert.equal(copy.body.kind, 'rectangular');
    assert.equal(copy.body.width, 18.25);
    assert.deepEqual(before.accessories, after.accessories);
    await page.locator('#cab-save').click();
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-base').waitFor();
    assert.deepEqual(await exportCabinet(page), after);
  }));
