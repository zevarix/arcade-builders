import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu } from './tests/workspace.mts';

const studies = legends.filter((l) => l.collection === 'Cabinet Legends II');
const details = new Map([
  ['opposed', /Side overhang/],
  ['pinball', /Digital backbox/],
  ['candy-low', /seated approaches/],
  ['wall-slim', /mount centers/],
  ['split-pedestal', /Detached upper/],
  ['driver-seat', /Wheel housing to seat front/],
  ['light-aim', /Non-projectile/],
  ['ball-deck', /Hand edge margin/],
  ['dial-deck', /Hand edge margin/],
]);
const changes = new Map<string, readonly [string, number]>([
  ['wall-slim', ['spacing', 15]],
  ['split-pedestal', ['fasteners', 6]],
  ['driver-seat', ['seatGap', 24]],
  ['ball-deck', ['travel', 7]],
  ['dial-deck', ['handRadius', 2]],
] as const);
const fits = (el: Locator) => el.evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
type Size = 'desktop' | 'phone';
const activate = (el: Locator, size: Size) => (size === 'phone' ? el.tap() : el.click());

async function compare(page: Page, size: Size) {
  const gallery = await openGallery(page);
  await activate(gallery.getByRole('button', { name: 'Filters' }), size);
  await gallery
    .getByRole('combobox', { name: 'Collection' })
    .selectOption({ label: 'Cabinet Legends II' });
  await gallery.getByRole('combobox', { name: 'Era' }).selectOption({ label: 'Modern' });
  const tiles = gallery.locator('.lg-tile:visible');
  const search = gallery.getByRole('searchbox');
  await search.fill('steering wheel');
  assert.equal(await tiles.count(), 1);
  assert.equal(await tiles.first().getAttribute('data-preset'), 'driver-seat');
  await search.fill('');
  assert.deepEqual(
    (await tiles.evaluateAll((items) => items.map((e) => e.getAttribute('data-preset')))).sort(),
    [...details.keys()].sort(),
  );
  for (let i = 0; i < studies.length; i += 3) {
    const group = studies.slice(i, i + 3);
    for (const l of group) {
      await activate(gallery.locator('[data-preset="' + l.id + '"]'), size);
      const detail = gallery.locator('.lg-detail');
      assert.equal(await detail.locator('h2').textContent(), l.title);
      assert.ok((await detail.innerText()).includes(l.inspiration));
      assert.ok(await fits(detail), l.id);
      const drawing = detail.locator('.lg-object > svg');
      assert.ok(await drawing.isVisible(), l.id);
      assert.ok(await drawing.locator('[data-legend-face]').count(), l.id);
      assert.doesNotMatch(await drawing.innerHTML(), /NaN|Infinity/);
      if (l.id === 'light-aim')
        assert.equal(await drawing.locator('[data-legend-part="bar"]').count(), 1);
      if (l.id === 'driver-seat')
        assert.equal(await drawing.locator('[data-legend-part="pedal"]').count(), 2);
      if (l.id === 'pinball')
        assert.equal(await drawing.locator('[data-legend-part="backbox"]').count(), 1);
      await activate(detail.getByRole('button', { name: 'Add to shortlist' }), size);
      if (size === 'phone') await gallery.locator('.lg-back').tap();
    }
    await activate(gallery.getByRole('button', { name: 'Compare (3)', exact: true }), size);
    const comparison = page.locator('#legend-compare');
    assert.equal(await comparison.locator('[data-compare]').count(), group.length);
    for (const l of group) {
      const card = comparison.locator('[data-compare="' + l.id + '"]');
      assert.equal(await card.locator('h3').textContent(), l.title);
      assert.ok((await card.innerText()).includes(l.screen + '″'));
      assert.ok(await fits(card), l.id);
    }
    await activate(comparison.getByRole('button', { name: 'Clear shortlist' }), size);
  }
}

async function editExample(page: Page, size: Size, l: (typeof studies)[number]) {
  const gallery = await openGallery(page);
  await activate(gallery.locator('[data-preset="' + l.id + '"]'), size);
  await activate(gallery.getByRole('button', { name: 'Use cabinet' }), size);
  const family = page.locator('#cab-family');
  await family.waitFor();
  if (await family.evaluate((e) => e instanceof HTMLDetailsElement && !e.open))
    await activate(family.locator('summary'), size);
  assert.match(await family.innerText(), required(details.get(l.id)), l.id);
  assert.ok(await fits(family), l.id);
  const change = changes.get(l.id);
  if (change) {
    const [key, value] = change;
    const field = page.locator('#cab-family-' + key);
    await field.fill(String(value));
    await field.press('Tab');
    if (l.id === 'ball-deck') assert.match(await family.innerText(), /Hand path extends/);
  }
  const before = await exportCabinet(page);
  assert.equal(before.label, l.title);
  assert.match(required(before.review).source, /illustrative, unverified/);
  if (change)
    assert.ok(
      Object.entries(required(before.installation)).some(
        ([k, v]) => k === change[0] && v === change[1],
      ),
      l.id,
    );
  const stations = required(before.players).stations;
  const control = required(stations[0]?.controls[0]);
  assert.equal(stations.length, l.players);
  await menu(page, 'Edit', 'Edit cabinet controls');
  await page.selectOption('#cc-player', '0');
  await page.selectOption('#cc-part', control.id);
  assert.equal(
    await page.locator('#cc-preview [data-control]').count(),
    stations.flatMap((p) => p.controls).length,
  );
  assert.equal(await page.inputValue('#cc-assignment'), control.assignment);
  const assignment = 'Custom ' + l.title;
  await page.fill('#cc-assignment', assignment);
  await activate(page.locator('#cc-apply'), size);
  await page.locator('#cc-dialog').waitFor({ state: 'detached' });
  const edited = await exportCabinet(page);
  const expected = structuredClone(before);
  required(expected.players?.stations[0]?.controls[0]).assignment = assignment;
  assert.deepEqual(edited, expected, l.id);

  // Undo first so a failed import cannot pass as an unchanged draft.
  await menu(page, 'Edit', 'Undo');
  await page.locator('#cab-file').setInputFiles({
    name: l.id + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(await cabinetCodec.serialize(edited)),
  });
  await page.locator('#cab-confirm').press('Enter');
  assert.deepEqual(await exportCabinet(page), edited, l.id);
}

for (const size of ['desktop', 'phone'] as const) {
  void test(
    'Cabinet Legends II · ' + size + ' · Filter, preview and compare all nine studies',
    () => inStudio(size, (page) => compare(page, size)),
  );
  void test(
    'Cabinet Legends II · ' + size + ' · Check family measurements and edit and reimport each deck',
    () =>
      inStudio(size, async (page) => {
        for (const l of studies) await editExample(page, size, l);
      }),
  );
}
