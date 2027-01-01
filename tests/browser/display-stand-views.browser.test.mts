import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  exampleAttachedStand,
  exampleFloorStand,
  type DisplayStand,
} from '../../.build/editor/editor/display-stand-model.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { checkAccessibility } from '../accessibility.mts';
import { inStudio, openGallery } from '../legend-browser.mts';
import { required } from '../tooling-helpers.mts';
import { cameraChoice, resizeBeforeMenu, studioChoice } from '../workspace.mts';

async function legendById(id: string): Promise<Cabinet> {
  return buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
}

function measuredEvidence(stand: DisplayStand): DisplayStand {
  return {
    ...stand,
    kind: stand.arrangement === 'floor' ? 'purchased' : 'custom',
    source: 'Shop measurements · verified 2026-12',
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts with washers',
    loadRatingKg: 50,
    standMassKg: 14.5,
    stabilityNote: 'Tip test passed with 10° tilt check on level floor.',
    ...(stand.arrangement === 'attached'
      ? { attachFasteners: '4 × 5/16-18 carriage bolts through backing plate' }
      : {}),
  };
}

function withStand(base: Cabinet, arrangement: 'floor' | 'attached', measured = false): Cabinet {
  const copy = structuredClone(base);
  const display = required(copy.equipment?.display);
  display.external = true;
  display.body.y = 1;
  display.body.z = Math.max(display.body.z ?? 53, (copy.shell.height ?? 38.5) + 14.5);
  const example = arrangement === 'floor' ? exampleFloorStand(copy) : exampleAttachedStand(copy);
  display.stand = measured ? measuredEvidence(example) : example;
  return copy;
}

async function importCabinet(page: Page, doc: Cabinet, first = false) {
  if (first) {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').press('Enter');
    await page.locator('#cab-front').waitFor();
  }
  await page.locator('#cab-file').setInputFiles({
    name: doc.id + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(await cabinetCodec.serialize(doc)),
  });
  await page.locator('#cab-confirm').press('Enter');
  await page.locator('#cab-confirm').waitFor({ state: 'detached' });
}

async function chooseView(page: Page, label: 'Side' | 'Front' | 'Rear' | 'Plan' | '3D') {
  const button = page.locator('#cab-views').getByText(label, { exact: true });
  await button.scrollIntoViewIfNeeded();
  await button.click();
}

void test('Cabinet 2D and 3D views show full rear stand and TV with correct occlusion, framing, spaces and picking on desktop and phone', () =>
  inStudio('desktop', async (page) => {
    const pedestal = await legendById('pedestal');
    const exampleFloor = withStand(pedestal, 'floor', false);
    const measuredFloor = withStand(pedestal, 'floor', true);
    const exampleAttached = withStand(pedestal, 'attached', false);
    const measuredAttached = withStand(pedestal, 'attached', true);

    await importCabinet(page, exampleFloor, true);

    // Side must remain the first plane button in #cab-views so 2D defaults stay intact.
    assert.deepEqual(
      await page
        .locator('#cab-views button')
        .evaluateAll((buttons) => buttons.map((b) => b.textContent)),
      ['Side', 'Front', 'Rear', 'Plan', '2D', '3D'],
    );

    for (const [label, doc, expectRef, expectedRoles] of [
      ['example-floor', exampleFloor, true, ['post', 'base', 'bracket', 'cover']],
      ['measured-floor', measuredFloor, false, ['post', 'base', 'bracket', 'cover']],
      ['example-attached', exampleAttached, true, ['post', 'attachment', 'bracket', 'cover']],
      ['measured-attached', measuredAttached, false, ['post', 'attachment', 'bracket', 'cover']],
    ] as const) {
      if (label !== 'example-floor') await importCabinet(page, doc, false);

      // Verify all 5 views: Side, Front, Rear, Plan, 3D.
      for (const view of ['Side', 'Front', 'Rear', 'Plan', '3D'] as const) {
        await chooseView(page, view);
        const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
        await root.locator('[data-gear="stand"]').first().waitFor({ state: 'attached' });
        const stats = await root.evaluate((svg) => {
          const box = svg.getBoundingClientRect();
          const stands = [...svg.querySelectorAll('[data-gear="stand"]')];
          const roles = [...new Set(stands.map((n) => n.getAttribute('data-stand-role')))];
          const refCount = stands.filter(
            (n) => n.getAttribute('data-stand-reference') === 'true',
          ).length;
          const dashedPolys = stands.filter((n) =>
            [...n.querySelectorAll('polygon')].every((p) => p.hasAttribute('stroke-dasharray')),
          ).length;
          const display = svg.querySelector('[data-gear="display"]');
          const route = svg.querySelector('[data-stand-route="true"]');
          const placeholder = svg.querySelectorAll('[data-fit-guide="Independent display stand"]');
          const insideView = [display, ...stands].every((el) => {
            if (!el) return false;
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.height > 0 &&
              r.left >= box.left - 2 &&
              r.right <= box.right + 2 &&
              r.top >= box.top - 2 &&
              r.bottom <= box.bottom + 2
            );
          });
          return {
            roles,
            standCount: stands.length,
            refCount,
            dashedPolys,
            hasDisplay: !!display,
            hasRoute: !!route,
            placeholderCount: placeholder.length,
            insideView,
            finite: !/NaN|Infinity/.test(svg.innerHTML),
          };
        });
        assert.equal(stats.finite, true, label + ' ' + view);
        assert.equal(stats.hasDisplay, true, label + ' ' + view);
        assert.equal(stats.hasRoute, true, label + ' ' + view);
        assert.equal(stats.placeholderCount, 0, label + ' ' + view + ' suppresses placeholder');
        assert.equal(stats.insideView, true, label + ' ' + view + ' fits in viewport');
        for (const role of expectedRoles)
          assert.ok(stats.roles.includes(role), label + ' ' + view + ' missing ' + role);
        assert.equal(
          stats.refCount,
          expectRef ? stats.standCount : 0,
          label + ' ' + view + ' reference attr',
        );
        assert.equal(
          stats.dashedPolys,
          expectRef ? stats.standCount : 0,
          label + ' ' + view + ' dashed styling',
        );

        // Rear 2D occlusion: stand, TV back and cable route draw AFTER shell back wall and post is hit-testable.
        if (view === 'Rear') {
          assert.match((await root.getAttribute('aria-label')) ?? '', /^Rear /);
          const rearOk = await root.evaluate((svg) => {
            const back = svg.querySelector('[data-cab-face="back"]');
            const stands = [...svg.querySelectorAll('[data-gear="stand"]')];
            const display = svg.querySelector('[data-gear="display"]');
            const route = svg.querySelector('[data-stand-route="true"]');
            const post = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
            const postBox = post?.getBoundingClientRect();
            const hit =
              postBox &&
              document
                .elementFromPoint(postBox.x + postBox.width / 2, postBox.y + postBox.height / 2)
                ?.closest('[data-gear]');
            return {
              afterBack: !!(
                back &&
                display &&
                stands.length &&
                [display, ...stands].every(
                  (el) => back.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
                )
              ),
              routeAfterDisplay: !!(
                display &&
                route &&
                display.compareDocumentPosition(route) & Node.DOCUMENT_POSITION_FOLLOWING
              ),
              hitOwner: hit?.getAttribute('data-gear') ?? null,
            };
          });
          assert.equal(rearOk.afterBack, true, label + ' Rear draws stand after shell back');
          assert.equal(
            rearOk.routeAfterDisplay,
            true,
            label + ' Rear draws cable route after display',
          );
          assert.equal(rearOk.hitOwner, 'stand', label + ' Rear post unobstructed');
        }

        // Front 2D occlusion: rear stand behind shell draws BEFORE shell front wall,
        // cable route precedes display housing, and exposed TV above is unobstructed.
        if (view === 'Front') {
          const frontOk = await root.evaluate((svg) => {
            const front = svg.querySelector('[data-cab-face="front"]');
            const stands = [...svg.querySelectorAll('[data-gear="stand"]')];
            const display = svg.querySelector('[data-gear="display"]');
            const route = svg.querySelector('[data-stand-route="true"]');
            const glass = svg.querySelector('[data-gear="display"][data-role="image"]');
            const gBox = glass?.getBoundingClientRect();
            const hit =
              gBox &&
              document
                .elementFromPoint(gBox.x + gBox.width / 2, gBox.y + gBox.height / 2)
                ?.closest('[data-gear]');
            return {
              standBeforeFront: !!(
                front &&
                stands.length &&
                stands.every(
                  (el) => el.compareDocumentPosition(front) & Node.DOCUMENT_POSITION_FOLLOWING,
                )
              ),
              routeBeforeDisplay: !!(
                display &&
                route &&
                route.compareDocumentPosition(display) & Node.DOCUMENT_POSITION_FOLLOWING
              ),
              displayHit: hit?.getAttribute('data-gear') ?? null,
            };
          });
          assert.equal(frontOk.standBeforeFront, true, label + ' Front occludes lower rear stand');
          assert.equal(
            frontOk.routeBeforeDisplay,
            true,
            label + ' Front keeps cable route behind display',
          );
          assert.equal(frontOk.displayHit, 'display', label + ' Front exposed TV unobstructed');
        }

        // Plan 2D occlusion: external TV draws AFTER shell top and rear stand sits cleanly behind shell.
        if (view === 'Plan') {
          const planOk = await root.evaluate((svg) => {
            const deck = svg.querySelector('[data-station-deck]');
            const display = svg.querySelector('[data-gear="display"][data-role="body"]');
            const post = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
            const deckBox = deck?.getBoundingClientRect();
            const postBox = post?.getBoundingClientRect();
            return {
              tvAfterDeck: !!(
                deck &&
                display &&
                deck.compareDocumentPosition(display) & Node.DOCUMENT_POSITION_FOLLOWING
              ),
              postBehindDeck: !!(deckBox && postBox && postBox.bottom <= deckBox.top + 2),
            };
          });
          assert.equal(planOk.tvAfterDeck, true, label + ' Plan draws TV above shell');
          assert.equal(planOk.postBehindDeck, true, label + ' Plan places stand behind shell');
        }

        // Side 2D geometry: rear stand post sits to the left (rear) of the shell profile.
        if (view === 'Side') {
          const sideOk = await root.evaluate((svg) => {
            const profile = svg.querySelector('#cab-profile')?.getBoundingClientRect();
            const post = svg
              .querySelector('[data-gear="stand"][data-stand-role="post"]')
              ?.getBoundingClientRect();
            return !!(profile && post && post.right <= profile.left + 2);
          });
          assert.equal(sideOk, true, label + ' Side places stand behind shell rear');
        }
      }

      // 3D Back camera + oblique rear orbit + Cutaway + Show spaces + click inspection.
      await chooseView(page, '3D');
      const stage = page.locator('#cab-stage');
      await cameraChoice(page, 'Back', true);
      for (const oblique of [false, true]) {
        if (oblique) {
          for (let i = 0; i < 3; i++) await stage.press('ArrowRight');
          for (let i = 0; i < 2; i++) await stage.press('ArrowDown');
        }
        const ok = await stage.evaluate((svg) => {
          const back = svg.querySelector('[data-cab-face="back"]');
          const stands = [...svg.querySelectorAll('[data-gear="stand"]')];
          const post = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
          const housing = svg.querySelector('[data-gear="display"][data-role="body"]');
          return !!(
            back &&
            post &&
            housing &&
            stands.every(
              (el) => back.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
            ) &&
            housing.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING
          );
        });
        assert.equal(ok, true, label + ' 3D rear occlusion oblique=' + String(oblique));
      }

      // Click stand part in 3D Back view -> opens Equipment -> Display sub-tab.
      await cameraChoice(page, 'Back', true);
      await page.locator('#cab-tab-cab-equipment').click();
      await page
        .locator('#cab-equipment')
        .getByRole('button', { name: 'Devices', exact: true })
        .click();
      await page.locator('#cab-tab-cab-shape').click();
      await stage.locator('[data-gear="stand"][data-stand-role="post"]').first().waitFor();
      const post3d = await stage.evaluate((svg) => {
        const el = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
        if (!el) throw Error('Missing 3D stand post');
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
      await page.mouse.click(post3d.x, post3d.y);
      assert.equal(
        await page.locator('#cab-tab-cab-equipment').getAttribute('aria-selected'),
        'true',
      );
      assert.equal(
        await page
          .locator('#cab-equipment')
          .getByRole('button', { name: 'Display', exact: true })
          .getAttribute('aria-pressed'),
        'true',
        label + ' 3D stand click routes to Equipment -> Display',
      );

      // Show spaces toggles rear service clearance zone.
      const spacesBtn = page.locator('#cab-equipment').getByRole('button', { name: 'Show spaces' });
      if ((await spacesBtn.getAttribute('aria-pressed')) !== 'true') await spacesBtn.click();
      assert.equal(
        await stage
          .locator('[data-gear="stand"][data-stand-role="service"][data-role="space"]')
          .count(),
        1,
        label + ' Show spaces renders rear service clearance',
      );
      await spacesBtn.click();
      assert.equal(
        await stage.locator('[data-gear="stand"][data-stand-role="service"]').count(),
        0,
        label + ' Show spaces off hides rear service clearance',
      );

      // Cutaway key mentions dashed references on example stands.
      await page.locator('#cab-camera-reset').click();
      await page.locator('#cab-cutaway').click();
      if (expectRef)
        assert.match(await page.locator('#cab-overlay-key').innerText(), /Dashed supports/);
      await page.locator('#cab-cutaway').click();

      // Click stand part in 2D Rear view -> opens Equipment -> Display sub-tab.
      await page.locator('#cab-tab-cab-equipment').click();
      await page
        .locator('#cab-equipment')
        .getByRole('button', { name: 'Devices', exact: true })
        .click();
      await page.locator('#cab-tab-cab-shape').click();
      await chooseView(page, 'Rear');
      const drawing = page.locator('#cab-drawing');
      await drawing.locator('[data-gear="stand"][data-stand-role="post"]').first().waitFor();
      const post2d = await drawing.evaluate((svg) => {
        const el = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
        if (!el) throw Error('Missing 2D Rear stand post');
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
      await page.mouse.click(post2d.x, post2d.y);
      assert.equal(
        await page.locator('#cab-tab-cab-equipment').getAttribute('aria-selected'),
        'true',
      );
      assert.equal(
        await page
          .locator('#cab-equipment')
          .getByRole('button', { name: 'Display', exact: true })
          .getAttribute('aria-pressed'),
        'true',
        label + ' 2D Rear stand click routes to Equipment -> Display',
      );
    }

    // Station grip dragging in Side view must remain unobstructed by 2D gear picking,
    // and clicking the stand in 2D Side view also opens Equipment -> Display.
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Devices', exact: true })
      .click();
    await page.locator('#cab-tab-cab-shape').click();
    await chooseView(page, 'Side');
    const drawing = page.locator('#cab-drawing');
    await drawing.locator('[data-station="2"]').waitFor();
    const sidePost = await drawing.evaluate((svg) => {
      const el = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
      if (!el) throw Error('Missing 2D Side stand post');
      const box = el.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.click(sidePost.x, sidePost.y);
    assert.equal(
      await page.locator('#cab-tab-cab-equipment').getAttribute('aria-selected'),
      'true',
    );
    assert.equal(
      await page
        .locator('#cab-equipment')
        .getByRole('button', { name: 'Display', exact: true })
        .getAttribute('aria-pressed'),
      'true',
      '2D Side stand click routes to Equipment -> Display',
    );
    await page.locator('#cab-tab-cab-shape').click();
    const beforeFront = Number(await page.locator('#cab-front').inputValue());
    const handle = required(await page.locator('#cab-drawing [data-station="2"]').boundingBox());
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 16, {
      steps: 3,
    });
    await page.mouse.up();
    assert.ok(Number(await page.locator('#cab-front').inputValue()) < beforeFront);
    await page.locator('#cab-undo').click();

    // Phone layout (390x844 and 320x690): 4 plane buttons remain usable with zero page overflow.
    for (const [w, h] of [
      [390, 844],
      [320, 690],
    ] as const) {
      await resizeBeforeMenu(page, w, h);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const view of ['Rear', 'Side', 'Front', 'Plan', '3D'] as const) {
        await chooseView(page, view);
        const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
        assert.ok((await root.locator('[data-gear="stand"]').count()) >= 4);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await checkAccessibility(page, 'Rear display stand phone view');
  }));

void test('Assembly Studio renders stand pieces in Assembled and Exploded views with Rear camera, References layer and selection', () =>
  inStudio('desktop', async (page) => {
    const pedestal = await legendById('pedestal');
    const exampleFloor = withStand(pedestal, 'floor', false);
    const measuredAttached = withStand(pedestal, 'attached', true);

    await importCabinet(page, exampleFloor, true);
    for (const [label, doc, expectRef, expectedCount] of [
      ['example-floor', exampleFloor, true, 5],
      ['measured-attached', measuredAttached, false, 6],
    ] as const) {
      if (label !== 'example-floor') await importCabinet(page, doc, false);

      await page.press('#cab-assembly', 'Enter');
      const dialog = page.locator('#assembly-guide');
      const view = dialog.locator('#assembly-view');
      await view.locator('[data-piece="T1"]').first().waitFor();

      // Switch to Rear camera preset.
      await dialog.getByRole('button', { name: 'Rear', exact: true }).click();
      assert.equal(await dialog.getByRole('slider', { name: 'Orbit' }).inputValue(), '180');

      // Select T1 and compare Exploded (100%) vs Assembled (0%).
      await dialog.locator('#assembly-part').selectOption('T1');
      assert.match(await dialog.getByRole('status').innerText(), /Stand post/);
      await dialog.getByRole('button', { name: 'Explode', exact: true }).click();
      assert.equal(await dialog.getByRole('slider', { name: 'Separation' }).inputValue(), '100');
      const explodedD = await view.locator('[data-piece="T1"]').first().getAttribute('d');

      await dialog.getByRole('button', { name: 'Assembled', exact: true }).click();
      assert.equal(await dialog.getByRole('slider', { name: 'Separation' }).inputValue(), '0');
      const assembledD = await view.locator('[data-piece="T1"]').first().getAttribute('d');
      assert.ok(explodedD && assembledD && explodedD !== assembledD, label + ' moves on explode');

      // Every physical stand piece T1..Tn is present with correct dashed vs solid styling.
      const standInfo = await view.evaluate((root) => {
        const nodes = [...root.querySelectorAll('[data-piece^="T"]')];
        const codes = [...new Set(nodes.map((n) => n.getAttribute('data-piece')))];
        const dashed = nodes.every((n) => n.getAttribute('stroke-dasharray') === '6 4');
        const solid = nodes.every((n) => !n.hasAttribute('stroke-dasharray'));
        return {
          codes,
          dashed,
          solid,
          finite: !/NaN|Infinity/.test(root.innerHTML),
        };
      });
      assert.equal(standInfo.finite, true, label);
      assert.equal(standInfo.codes.length, expectedCount, label);
      assert.equal(expectRef ? standInfo.dashed : standInfo.solid, true, label);

      // Layer toggle: example stand hides under References, measured stand hides under Hardware.
      const targetLayer = expectRef ? 'References' : 'Hardware';
      const layerToggle = dialog.locator('[data-layer="' + targetLayer + '"]');
      await layerToggle.click();
      assert.equal(await view.locator('[data-piece^="T"]').count(), 0, label + ' hides layer');
      await layerToggle.click();
      assert.ok((await view.locator('[data-piece^="T"]').count()) > 0, label + ' restores layer');

      // Phone layout check in Assembly Studio.
      await resizeBeforeMenu(page, 390, 844);
      assert.ok(
        await dialog.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      );
      await checkAccessibility(page, 'Assembly Studio stand · ' + label);

      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await resizeBeforeMenu(page, 1360, 900);
    }
  }));

void test('4-player deck and 2 removable sticks render with external TV and rear stands on desktop and phone', () =>
  inStudio('desktop', async (page) => {
    const wide = withStand(await startCabinet('wide', true), 'floor', true);
    const dock32 = withStand(await legendById('dock-32'), 'attached', true);

    for (const [index, label, doc, controlSelector] of [
      [0, 'wide-4p-floor', wide, '[data-station-deck]'],
      [1, 'dock-32-attached', dock32, '[data-mounted]'],
    ] as const) {
      await importCabinet(page, doc, index === 0);

      for (const [w, h] of [
        [1360, 900],
        [390, 844],
      ] as const) {
        await resizeBeforeMenu(page, w, h);
        for (const view of ['3D', 'Side', 'Front', 'Rear', 'Plan'] as const) {
          await chooseView(page, view);
          const root = page.locator(view === '3D' ? '#cab-stage' : '#cab-drawing');
          assert.ok((await root.locator('[data-gear="stand"]').count()) >= 4, label + ' ' + view);
          assert.ok((await root.locator('[data-gear="display"]').count()) >= 1, label + ' ' + view);
          assert.ok((await root.locator(controlSelector).count()) >= 1, label + ' ' + view);
          assert.ok(
            await root.evaluate((svg) => !/NaN|Infinity/.test(svg.innerHTML)),
            label + ' ' + view + ' finite',
          );
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }

      // Confirm Assembly Studio includes both player/dock pieces AND stand pieces.
      await resizeBeforeMenu(page, 1360, 900);
      await page.press('#cab-assembly', 'Enter');
      const dialog = page.locator('#assembly-guide');
      await dialog.locator('#assembly-view [data-piece="T1"]').first().waitFor();
      const codes = await dialog
        .locator('#assembly-view [data-piece]')
        .evaluateAll((nodes) => [...new Set(nodes.map((n) => n.getAttribute('data-piece')))]);
      assert.ok(
        codes.some((c) => c?.startsWith('T')),
        label + ' stand in Assembly Studio',
      );
      assert.ok(
        codes.some((c) => c?.startsWith(index === 0 ? 'P' : 'M')),
        label + ' controls/sticks in Assembly Studio',
      );
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
    }
  }));

void test('Split pedestal and legacy freestanding display without stand remain intact', () =>
  inStudio('desktop', async (page) => {
    for (const id of ['pedestal', 'split-pedestal'] as const) {
      const gallery = await openGallery(page);
      await gallery.locator('[data-preset="' + id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      const stage = page.locator('#cab-stage');
      assert.equal(await stage.locator('[data-gear="stand"]').count(), 0, id);
      if (id === 'pedestal') {
        assert.equal(
          await stage.locator('[data-fit-guide="Independent display stand"]').count(),
          1,
          'Legacy freestanding pedestal retains placeholder stand guide',
        );
        assert.match(await page.locator('#cab-guide').innerText(), /42 × 22 × 38\.5 in/);
      } else {
        assert.equal(await stage.locator('[data-installation="pedestal"]').count(), 2);
        await page.locator('#cab-cutaway').click();
        assert.equal(await stage.locator('[data-fit-guide="Pedestal frame"]').count(), 4);
        await page.locator('#cab-cutaway').click();
      }
    }
  }));

void test('Tilted external TV with removable bezel keeps correct occlusion at high-pitch front and rear-3/4 orbits', () =>
  inStudio('desktop', async (page) => {
    const base = structuredClone(await legendById('pedestal'));
    const display = required(base.equipment?.display);
    display.external = true;
    display.body.y = 1;
    display.body.z = 54;
    display.body.tilt = 15;
    display.cover = {
      size: { width: 40, height: 24, x: 0, up: 0 },
      opening: { width: 36, height: 20, x: 0, up: 0 },
      thickness: 0.25,
      gap: 0.25,
      pull: 4,
      retention: 'Clip-on front bezel',
    };
    display.stand = measuredEvidence(exampleFloorStand(base));

    await importCabinet(page, base, true);
    await chooseView(page, '3D');
    const stage = page.locator('#cab-stage');

    // High-pitch front 3D orbit (yaw 0°, pitch 80°): shell top must NOT occlude elevated TV glass,
    // and rear cable route must stay behind the TV.
    await cameraChoice(page, 'Front', true);
    for (let i = 0; i < 8; i++) await stage.press('ArrowDown');
    assert.match((await stage.getAttribute('aria-label')) ?? '', /rotation 0°, tilt 80°/);
    const highFront = await stage.evaluate((svg) => {
      const topFace =
        svg.querySelector('[data-cab-face="top"]') ??
        svg.querySelector('[data-station-deck]') ??
        svg.querySelector('[data-cab-face="front"]');
      const glass = svg.querySelector('[data-gear="display"][data-role="image"]');
      const housing = svg.querySelector('[data-gear="display"][data-role="body"]');
      const route = svg.querySelector('[data-stand-route="true"]');
      const covers = svg.querySelectorAll('[data-gear="cover"]');
      const gBox = glass?.getBoundingClientRect();
      const hit =
        gBox &&
        document
          .elementFromPoint(gBox.x + gBox.width / 2, gBox.y + gBox.height / 2)
          ?.closest('[data-gear]');
      return {
        glassAfterShell: !!(
          topFace &&
          glass &&
          topFace.compareDocumentPosition(glass) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
        routeBeforeHousing: !!(
          route &&
          housing &&
          route.compareDocumentPosition(housing) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
        glassHit: hit?.getAttribute('data-gear') ?? null,
        coverCount: covers.length,
        finite: !/NaN|Infinity/.test(svg.innerHTML),
      };
    });
    assert.equal(highFront.finite, true);
    assert.equal(highFront.coverCount, 4);
    assert.equal(highFront.glassAfterShell, true, 'Elevated TV glass draws after shell top at 80°');
    assert.equal(
      highFront.routeBeforeHousing,
      true,
      'Cable route stays behind TV at high-pitch front orbit',
    );
    assert.equal(highFront.glassHit, 'display', 'TV glass unobstructed at 80° pitch');

    // Rear-3/4 orbit (yaw 150°, pitch 30°) with tilted TV + removable bezel:
    // Stand post and cable route must draw AFTER Display housing.
    await cameraChoice(page, 'Back', true);
    for (let i = 0; i < 3; i++) await stage.press('ArrowRight');
    for (let i = 0; i < 3; i++) await stage.press('ArrowDown');
    assert.match((await stage.getAttribute('aria-label')) ?? '', /rotation 150°, tilt 30°/);
    const rearThreeQuarter = await stage.evaluate((svg) => {
      const back = svg.querySelector('[data-cab-face="back"]');
      const housing = svg.querySelector('[data-gear="display"][data-role="body"]');
      const post = svg.querySelector('[data-gear="stand"][data-stand-role="post"]');
      const route = svg.querySelector('[data-stand-route="true"]');
      const covers = svg.querySelectorAll('[data-gear="cover"]');
      return {
        postAfterBack: !!(
          back &&
          post &&
          back.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
        postAfterHousing: !!(
          housing &&
          post &&
          housing.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
        routeAfterHousing: !!(
          housing &&
          route &&
          housing.compareDocumentPosition(route) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
        coverCount: covers.length,
        finite: !/NaN|Infinity/.test(svg.innerHTML),
      };
    });
    assert.equal(rearThreeQuarter.finite, true);
    assert.equal(rearThreeQuarter.coverCount, 4);
    assert.equal(rearThreeQuarter.postAfterBack, true);
    assert.equal(
      rearThreeQuarter.postAfterHousing,
      true,
      'Stand post draws after tilted Display housing with bezel at yaw 150° pitch 30°',
    );
    assert.equal(rearThreeQuarter.routeAfterHousing, true);

    // Side view with 15° tilt shows tilted bracket and bezel cleanly without NaN/Infinity.
    await chooseView(page, 'Side');
    const sideFinite = await page.locator('#cab-drawing').evaluate((svg) => {
      return (
        svg.querySelectorAll('[data-gear="cover"]').length === 4 &&
        svg.querySelectorAll('[data-gear="stand"][data-stand-role="bracket"]').length === 2 &&
        !/NaN|Infinity/.test(svg.innerHTML)
      );
    });
    assert.equal(sideFinite, true);
  }));
