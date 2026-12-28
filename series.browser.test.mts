import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { cabinetCodec, newCabinet } from './.build/editor/editor/cabinet-model.mjs';
import { emptyReview, newContact } from './.build/editor/editor/review-model.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';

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
      await activate(detail.getByRole('button', { name: 'Add to comparison' }), size);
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
    await activate(comparison.getByRole('button', { name: 'Clear comparison' }), size);
  }
}

async function editExample(page: Page, size: Size, l: (typeof studies)[number]) {
  const gallery = await openGallery(page);
  await activate(gallery.locator('[data-preset="' + l.id + '"]'), size);
  await activate(gallery.getByRole('button', { name: 'Use cabinet' }), size);
  const family = page.locator('#cab-family');
  await family.waitFor();
  if (await family.evaluate((e) => e instanceof HTMLDetailsElement && !e.open))
    await activate(family.locator(':scope > summary'), size);
  assert.match(await family.innerText(), required(details.get(l.id)), l.id);
  if (l.id === 'split-pedestal') {
    const sizeCheck = page
      .locator('#cab-form-checks details')
      .filter({ hasText: 'Playing minimum' });
    assert.match(await sizeCheck.innerText(), /≈22\.3179 in/);
    assert.doesNotMatch(await sizeCheck.innerText(), /22\.31790181/);
    await activate(sizeCheck.locator('summary'), size);
    assert.match(await sizeCheck.innerText(), /22\.31790181 in/);
  }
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

void test('An unplaced plinth keeps its minimum size without drawing false dimension lines', () =>
  inStudio('desktop', async (page) => {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').press('Enter');
    await page.locator('#cab-front').waitFor();
    const shell = await newCabinet(true);
    for (const placed of [false, true]) {
      const review = emptyReview();
      review.contacts.push({
        ...newContact('base'),
        x: placed ? 19 : null,
        y: placed ? 14 : null,
        width: 48,
        depth: 36,
        height: 1,
      });
      await page.locator('#cab-file').setInputFiles({
        name: 'plinth.json',
        mimeType: 'application/json',
        buffer: Buffer.from(await cabinetCodec.serialize({ ...shell, schemaVersion: 5, review })),
      });
      await page.locator('#cab-confirm').press('Enter');
      const drawing = page.locator('#cab-drawing');
      const prefix = placed ? '' : '≥ ';
      for (const [view, width, height] of [
        ['Front', prefix + '48 in', '73 in'],
        ['Side', prefix + '36 in', '73 in'],
        ['Plan', prefix + '48 in', prefix + '36 in'],
      ] as const) {
        await page.locator('#cab-views').getByText(view, { exact: true }).click();
        assert.deepEqual(await drawing.locator('text.dimension').allTextContents(), [
          height,
          width,
        ]);
        assert.equal(
          await drawing.locator('line.measure').count(),
          placed ? 6 : view === 'Plan' ? 0 : 3,
        );
      }
    }
  }));

void test('Solid cabinets occlude hidden hardware while Parts and Cutaway identify inspection overlays', () =>
  inStudio('desktop', async (page) => {
    for (const id of [
      'candy-low',
      'new-astro',
      'astro',
      'blast',
      'vewlix',
      'driver-seat',
      'split-pedestal',
      'wall-slim',
      'opposed',
      'pedestal',
      'dock-43',
    ]) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      const views = page.locator('#cab-views');
      const rearPanel = '[data-accessory][data-face="back"][data-kind="panel"]';
      const key = page.locator('#cab-overlay-key');
      for (const view of ['3D', 'Front']) {
        await views.getByText(view, { exact: true }).click();
        const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
        assert.equal(await root.locator(rearPanel).count(), 0, id);
        assert.equal(await root.locator('[data-alignment]').count(), 0, id);
        assert.ok(await key.isHidden(), id);
        if (id === 'wall-slim' && view === '3D') {
          for (let step = 0; step < 5; step++) await root.press('ArrowRight');
          assert.match((await root.getAttribute('aria-label')) ?? '', /rotation -26°/);
          const computer = root.locator('[aria-label="Shallow computer"]');
          assert.equal(
            await computer.evaluate((el) => {
              const box = el.getBoundingClientRect();
              return document
                .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
                ?.closest('[data-gear]')
                ?.getAttribute('data-role');
            }),
            'image',
            'The computer behind the screen must stay behind the glass during orbit.',
          );
          await page.locator('#cab-camera-reset').click();
        }
        if (id === 'dock-43' && view === 'Front') {
          const grips = root.locator('[data-equipment] ~ [data-mounted] [data-grip="stick"]');
          assert.equal(await grips.count(), 2, 'The display must not cover either ball top.');
        }
        if (['candy-low', 'new-astro', 'astro', 'blast', 'vewlix'].includes(id)) {
          assert.ok(
            await root.evaluate((svg) => {
              const door = svg.querySelector('[data-accessory][data-face="front"]');
              const deck = svg.querySelector('[data-station-deck]');
              const fascia = svg.querySelector('[data-front-return="2"]');
              return !!(
                door &&
                deck &&
                door.compareDocumentPosition(deck) & Node.DOCUMENT_POSITION_FOLLOWING &&
                (!fascia || door.compareDocumentPosition(fascia) & Node.DOCUMENT_POSITION_FOLLOWING)
              );
            }),
            id + ' · ' + view,
          );
        }
        if (id === 'driver-seat') {
          assert.ok(
            await root.evaluate((svg) => {
              const seat = svg.querySelector('[data-solid="base-0"]');
              const pedals = [...svg.querySelectorAll('[data-accessory][data-kind="pedal"]')];
              return (
                seat &&
                pedals.length === 2 &&
                pedals.every(
                  (p) => p.compareDocumentPosition(seat) & Node.DOCUMENT_POSITION_FOLLOWING,
                )
              );
            }),
            view,
          );
        }
        if (
          view === '3D' &&
          ['driver-seat', 'split-pedestal', 'wall-slim', 'candy-low'].includes(id)
        ) {
          await page.locator('#cab-cutaway').click();
          assert.match(await key.innerText(), /Cutaway/);
          assert.equal(
            await root.locator(id === 'wall-slim' ? '[data-alignment]' : rearPanel).count(),
            id === 'wall-slim' ? 4 : 1,
          );
          await page.locator('#cab-cutaway').click();
        }
        if (view === 'Front' && (id === 'opposed' || id === 'pedestal')) {
          const drawing = await root.evaluate((svg) => {
            const labels = [...svg.querySelectorAll('text.dimension')];
            const deck = svg.querySelector('[data-station-deck]')?.getBoundingClientRect();
            const display = svg.querySelector('[data-gear="display"]')?.getBoundingClientRect();
            return {
              width: labels[1]?.textContent,
              beyondDeck:
                deck && (labels[0]?.getBoundingClientRect().right ?? Infinity) < deck.left,
              aboveDisplay:
                display && (labels[1]?.getBoundingClientRect().bottom ?? Infinity) < display.top,
            };
          });
          assert.equal(drawing.width, id === 'opposed' ? '52 in' : '42 in');
          assert.ok(id === 'opposed' ? drawing.beyondDeck : drawing.aboveDisplay, id);
        }
      }
      await page.locator('#cab-tab-cab-parts').click();
      assert.match(await key.innerText(), /Parts overlay/);
      if (id === 'wall-slim')
        assert.equal(await page.locator('#cab-drawing [data-alignment]').count(), 4);
      if (id === 'split-pedestal')
        assert.equal(await page.locator('#cab-drawing ' + rearPanel).count(), 1);
      await page.locator('#cab-tab-cab-shape').click();
      assert.ok(await key.isHidden());
    }
  }));
