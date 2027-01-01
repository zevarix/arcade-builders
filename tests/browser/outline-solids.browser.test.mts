import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { inStudio, openGallery, exportCabinet } from '../legend-browser.mts';
import { cameraChoice, studioChoice } from '../workspace.mts';
import { required } from '../tooling-helpers.mts';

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
    for (const id of [
      'mk2',
      'modern-32',
      'candy-low',
      'dock-32',
      'driver-seat',
      'light-aim',
      'pinball',
    ]) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await page.locator('#cab-views').getByText('3D', { exact: true }).click();
      const svg = page.locator('#cab-stage');
      assert.match(
        (await svg.getAttribute('aria-label')) ?? '',
        /rotation 24°, tilt 36°, zoom 100%/,
      );
      if (id === 'light-aim') assert.equal(await svg.locator('[data-panel-seat=usb]').count(), 2);
      if (id === 'pinball') assert.equal(await svg.locator('[data-panel-seat]').count(), 5);
      await cameraChoice(page, 'Back', true);
      for (const yaw of [180, -140, 140]) {
        if (yaw !== 180) {
          if (yaw === 140) await cameraChoice(page, 'Back', true);
          for (let i = 0; i < 4; i++) await svg.press(yaw < 0 ? 'ArrowLeft' : 'ArrowRight');
          for (let i = 0; i < 3; i++) await svg.press('ArrowDown');
        }
        assert.ok((await svg.getAttribute('aria-label'))?.includes('rotation ' + yaw + '°'));
        assert.ok(
          await svg.evaluate((root) => {
            const back = root.querySelector('[data-cab-face="back"]');
            const deck = root.querySelector('[data-station-deck], [data-mounted]');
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
      if (id === 'driver-seat' || id === 'light-aim' || id === 'pinball') {
        assert.ok(
          await svg.evaluate((root) => {
            const roof = root.querySelector('[data-cab-face="top"]');
            const parts = [
              ...root.querySelectorAll(
                '[data-accessory]:is([data-kind="pedal"], [data-kind="bar"], [data-kind="holster"], [data-kind="flipper"], [data-kind="nudge"])',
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
          const sheets = [
            ...root.querySelectorAll(
              '[data-cab-face="left"] > polygon.sheet, [data-cab-face="right"] > polygon.sheet',
            ),
          ];
          return (
            edges.length === 2 &&
            edges.every((line, i) => {
              const points = sheets[i]?.getAttribute('points')?.split(' ');
              if (!points) return false;
              // Exactly six points from the player edge through the rear cap.
              return (
                points.at(-6) === line.getAttribute('x1') + ',' + line.getAttribute('y1') &&
                points.at(-5) === line.getAttribute('x2') + ',' + line.getAttribute('y2')
              );
            })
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
    // Switching projections replaces the SVG children. Read both widths
    // from the same rendered frame instead of holding a detached polygon.
    const dimensions = await page.waitForFunction(() => {
      const panel = document
        .querySelector('#cab-drawing [data-station-deck] polygon.surface-deck')
        ?.getBoundingClientRect();
      const ledge = document
        .querySelector('#cab-drawing [data-cab-ledge="support"]')
        ?.getBoundingClientRect();
      return panel?.width && ledge?.width ? { panel: panel.width, ledge: ledge.width } : null;
    });
    const widths = required(await dimensions.jsonValue());
    assert.equal(await root.locator('#cab-finish-deck').count(), 1);
    assert.ok(widths.panel > 2 * widths.ledge);
  }));

void test('Parts identifies occluded wheels and installed furniture keeps physical finishes', () =>
  inStudio('desktop', async (page) => {
    for (const id of ['modern-32', 'driver-seat', 'split-pedestal', 'wall-slim']) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      const views = page.locator('#cab-views');
      await views.getByText('3D', { exact: true }).click();
      const svg = page.locator('#cab-stage');
      if (id === 'modern-32') {
        await page.locator('#cab-tab-cab-parts').click();
        const wheels = svg.locator('[data-kind="caster"][data-reverse="true"]');
        assert.equal(await wheels.count(), 4);
        assert.ok(
          await wheels.evaluateAll((rows) =>
            rows.every((p) => Number(getComputedStyle(p).opacity) <= 0.45),
          ),
        );
      } else if (id === 'wall-slim') {
        await cameraChoice(page, 'Top', true);
        const lines = svg.locator('[data-installation=wall] line');
        assert.equal(await lines.count(), 4);
        assert.ok(
          await lines.evaluateAll((lines) =>
            lines.every((n) => {
              const a = n.closest('svg')?.getBoundingClientRect(),
                b = n.getBoundingClientRect();
              return a && b.top >= a.top && b.bottom <= a.bottom;
            }),
          ),
        );
      } else {
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme });
          const fill = await page.waitForFunction(() => {
            const side = document.querySelector('#cab-stage [data-solid="base-0"] [data-face="3"]');
            return side && getComputedStyle(side).fill;
          });
          assert.equal(
            await fill.jsonValue(),
            id === 'driver-seat' ? 'rgb(35, 57, 66)' : 'rgb(45, 39, 82)',
          );
        }
        if (id === 'driver-seat') {
          await views.getByText('Front', { exact: true }).click();
          const seat = page.locator('#cab-drawing [data-solid="base-0"]');
          assert.ok(await seat.evaluate((n) => Number(getComputedStyle(n).opacity) <= 0.45));
        } else {
          await page.locator('#cab-cutaway').click();
          assert.equal(await svg.locator('[data-fit-guide="Pedestal frame"]').count(), 4);
          await page.locator('#cab-cutaway').click();
        }
      }
    }
  }));

void test('Table glass follows the aperture and Cutaway distinguishes guides, control depths and unknowns', () =>
  inStudio('desktop', async (page) => {
    for (const [id, selector, count] of [
      ['opposed', '[data-fit-guide="Wing bracket"]', 4],
      ['pinball', '[data-fit-guide="Backbox mount"]', 2],
      ['wall', '[data-fit-guide="Wall cleat"]', 1],
      ['pedestal', '[data-fit-guide="Independent display stand"]', 1],
      ['candy-low', '[data-fit-guide="Ledge brace"]', 2],
      ['driver-seat', '[data-mechanism="wheel"][data-depth="3.25"]', 1],
      ['ball-deck', '[data-mechanism="trackball"][data-depth="3"]', 1],
      ['dial-deck', '[data-mechanism="spinner"][data-depth="2"]', 2],
      ['super-sprint', '[data-mechanism="wheel"][data-depth="unknown"]', 3],
    ] as const) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      const svg = page.locator('#cab-stage');
      if (id === 'opposed' || id === 'pinball')
        assert.equal(await svg.locator('[data-glass=recessed][clip-path]').count(), 1);
      if (id === 'opposed') {
        await cameraChoice(page, 'Back', true);
        for (let j = 0; j < 4; j++) await svg.press('ArrowLeft');
        for (let j = 0; j < 3; j++) await svg.press('ArrowDown');
        assert.ok(
          await svg.evaluate((root) => {
            const deck = root.querySelector('[data-station-deck]');
            const sheets = [
              ...root.querySelectorAll(
                '[data-cab-face="left"], [data-cab-face="right"], [data-equipment]',
              ),
            ];
            return (
              deck &&
              sheets.length === 3 &&
              sheets.every(
                (p) => p.compareDocumentPosition(deck) & Node.DOCUMENT_POSITION_FOLLOWING,
              )
            );
          }),
          'A flush tabletop covers the shell edges and recessed display housing',
        );
        await page.locator('#cab-camera-reset').click();
      }
      if (id === 'dial-deck') assert.equal(await svg.locator('[data-spinner-grip]').count(), 2);
      assert.equal(await svg.locator('[data-mechanism]').count(), 0);
      await page.locator('#cab-cutaway').click();
      assert.equal(await svg.locator(selector).count(), count, id);
      if (id === 'super-sprint')
        assert.match(await page.locator('#cab-overlay-key').innerText(), /Measure control depth/);
      await page.locator('#cab-cutaway').click();
    }
  }));

void test('Twin dock stepped receiver renders matching corner closure in 3D and survives reload', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await page.locator('#cab-outline-side').click();
    const stage = page.locator('#outline-stage');
    await stage.waitFor();
    assert.ok(await page.locator('#outline-mirror').isDisabled());
    // Work backwards so inserted tangent points do not renumber the next corner.
    for (const i of [5, 4, 3, 2]) {
      const corner = required(await stage.locator('[data-anchor="' + i + '"]').boundingBox());
      await page.mouse.click(corner.x + corner.width / 2, corner.y + corner.height / 2);
      await page.locator('#outline-setback').fill('0.5');
      await page.locator('#outline-round').click();
    }
    await page.locator('#outline-apply').click();
    await page.locator('#outline-editor').waitFor({ state: 'hidden' });
    const changed = await exportCabinet(page);
    assert.ok(changed.geometry?.custom.includes('side'));
    await page.locator('#cab-views').getByText('3D', { exact: true }).click();
    const svg = page.locator('#cab-stage');
    assert.ok((await svg.locator('[data-corner-closure="front"]').count()) > 1);
    assert.equal(await svg.locator('[data-cab-outline="side"]').count(), 2);
    const closure = svg.locator('[data-corner-closure="deck"]');
    assert.ok((await closure.count()) > 1);
    assert.ok(
      await closure.evaluateAll((nodes) =>
        nodes.every((n) => getComputedStyle(n).stroke === 'none'),
      ),
    );
    assert.ok(!/NaN|Infinity/.test(await svg.innerHTML()));
    await page.press('#cab-assembly', 'Enter');
    const dialog = page.locator('#assembly-guide');
    for (const code of ['GC4', 'GC5', 'GC6', 'GC7']) {
      await dialog.locator('#assembly-part').selectOption(code);
      assert.match(await dialog.getByRole('status').innerText(), /Corner closure/);
      assert.ok(await dialog.locator('[data-piece="' + code + '"]').count());
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.locator('#cab-undo').click();
    assert.equal(await svg.locator('[data-corner-closure="front"]').count(), 0);
    await page.locator('#cab-redo').click();
    assert.ok((await svg.locator('[data-corner-closure="front"]').count()) > 1);
    assert.equal(
      await cabinetCodec.serialize(await exportCabinet(page)),
      await cabinetCodec.serialize(changed),
    );
    await page.locator('#cab-save').click();
    await page.waitForFunction(() =>
      document.getElementById('cab-status')?.textContent?.includes('Local revision'),
    );
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
    const resume = page.locator('#resume-cabinet');
    if (await resume.isVisible()) await resume.click();
    else await studioChoice(page, 'Cabinet');
    await page.locator('#cab-views').getByText('3D', { exact: true }).click();
    assert.ok((await page.locator('#cab-stage [data-corner-closure="front"]').count()) > 1);
  }));
