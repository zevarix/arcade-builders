import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { cabinetGeometry, geometryChange } from './.build/editor/editor/cabinet-geometry.mjs';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { cameraChoice, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';

void test('Project curved side, wide box and independent top in every cabinet projection', () =>
  inStudio('desktop', async (page) => {
    const doc = await buildLegend(required(legends.find((l) => l.id === 'modern-32')));
    const g = required(cabinetGeometry(doc));
    g.side = structuredClone(g.side);
    required(g.side.at(-1)).o = [-2, -4];
    required(g.side[0]).i = [-2, 4];
    g.top = [
      { x: -29, y: 0 },
      { x: 24, y: 0, o: [4, 0] },
      { x: 24, y: 12, i: [4, 0] },
      { x: -29, y: 12 },
    ];
    g.box = [
      { x: -25, y: 0 },
      { x: 24, y: 0 },
      { x: 20, y: 11 },
      { x: -25, y: 11 },
    ];
    g.height = 6;
    const changed = geometryChange(doc, g);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').press('Enter');
    await page.locator('#cab-front').waitFor();
    await page.locator('#cab-file').setInputFiles({
      name: 'outlined.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(changed)),
    });
    await page.locator('#cab-confirm').press('Enter');
    for (const view of ['3D', 'Side', 'Front', 'Plan']) {
      await page.locator('#cab-views').getByText(view, { exact: true }).click();
      const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
      await root.locator('[data-cab-outline="top"]').waitFor({ state: 'attached' });
      assert.deepEqual(
        await root.evaluate((svg) => {
          const count = (key: string) =>
            svg.querySelectorAll('[data-cab-outline="' + key + '"]').length;
          return {
            box: count('box'),
            top: count('top'),
            side: count('side'),
            finite: !/NaN|Infinity/.test(svg.innerHTML),
          };
        }),
        { box: 1, top: 1, side: view === 'Side' ? 1 : 2, finite: true },
        view,
      );
      if (view === 'Front' || view === 'Plan')
        assert.match((await root.getAttribute('aria-label')) ?? '', /56 in/);
      if (view === 'Side')
        assert.ok(
          (await root
            .locator('#cab-profile')
            .evaluate((n) => (n.getAttribute('points') ?? '').split(' ').length)) > g.side.length,
        );
    }
    assert.deepEqual(await exportCabinet(page), changed);
  }));

void test('Opaque backs occlude controls at both rear angles, and roofs cover pedals and light bars', () =>
  inStudio('desktop', async (page) => {
    for (const id of ['modern-32', 'driver-seat', 'light-aim', 'pinball']) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await page.locator('#cab-views').getByText('3D', { exact: true }).click();
      const svg = page.locator('#cab-stage');
      await cameraChoice(page, 'Back', true);
      for (const yaw of [180, 140]) {
        if (yaw === 140) {
          for (let i = 0; i < 4; i++) await svg.press('ArrowRight');
          for (let i = 0; i < 3; i++) await svg.press('ArrowDown');
        }
        assert.ok((await svg.getAttribute('aria-label'))?.includes('rotation ' + yaw + '°'));
        assert.ok(
          await svg.evaluate((root) => {
            const back = root.querySelector('[data-cab-face="back"]');
            const deck = root.querySelector('[data-station-deck]');
            return !!(
              back &&
              deck &&
              deck.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING
            );
          }),
          id + ' at ' + yaw + '°',
        );
      }
      await cameraChoice(page, 'Top', true);
      if (id === 'driver-seat' || id === 'light-aim') {
        assert.ok(
          await svg.evaluate((root) => {
            const roof = root.querySelector('[data-cab-face="top"]');
            const parts = [
              ...root.querySelectorAll(
                '[data-accessory][data-kind="pedal"], [data-accessory][data-kind="bar"]',
              ),
            ];
            return !!(
              roof &&
              parts.length &&
              parts.every((p) => p.compareDocumentPosition(roof) & Node.DOCUMENT_POSITION_FOLLOWING)
            );
          }),
          id,
        );
      }
      // The amber ledge follows the two ledge stations after any front returns.
      assert.ok(
        await svg.evaluate((root) => {
          const edges = [...root.querySelectorAll('line.ledge')];
          return (
            edges.length === 2 &&
            edges.every((n) => Number(n.getAttribute('y1')) > Number(n.getAttribute('y2')))
          );
        }),
        id,
      );
    }
  }));

void test('Shared deck texture follows the wider removable player panel', () =>
  inStudio('desktop', async (page) => {
    const cabinet = structuredClone(
      await buildLegend(required(legends.find((l) => l.id === 'opposed'))),
    );
    const finish = required(cabinet.surfaces).faces.deck;
    finish.texture = 'walnut';
    finish.visible = true;
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').press('Enter');
    await page.locator('#cab-front').waitFor();
    await page.locator('#cab-file').setInputFiles({
      name: 'wide.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(cabinet)),
    });
    await page.locator('#cab-confirm').press('Enter');
    await page.locator('#cab-views').getByText('Plan', { exact: true }).click();
    const root = page.locator('#cab-drawing');
    const panel = required(
      await root.locator('[data-station-deck] polygon.surface-deck').boundingBox(),
    );
    const ledge = required(await root.locator('[data-cab-ledge="support"]').boundingBox());
    assert.equal(await root.locator('#cab-finish-deck').count(), 1);
    assert.ok(panel.width > 2 * ledge.width);
  }));
