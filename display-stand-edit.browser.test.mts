import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { blankDisplayStand } from './.build/editor/editor/display-stand-model.mjs';
import { serve } from './scripts/serve.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';

async function exportJson(page: Page) {
  const pending = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return readFile(required(await (await pending).path()), 'utf8');
}

async function openPedestal(page: Page) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="pedestal"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  await page.locator('#cab-tab-cab-equipment').click();
}

async function fillField(page: Page, label: string, value: string) {
  const input = page.locator('#cab-equipment').getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press('Tab');
}

async function toggleSection(page: Page, title: string, shouldOpen = true) {
  const detail = page.locator('#cab-equipment details').filter({
    has: page.locator(':scope > summary', { hasText: title }),
  });
  const isOpen = await detail.evaluate((el) => el instanceof HTMLDetailsElement && el.open);
  if (isOpen !== shouldOpen) await detail.locator(':scope > summary').click();
  return detail;
}

void test('Open pedestal stand workflow edits in/mm, switches arrangements, confirms/cancels, undoes, saves and round-trips offline JSON', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      colorScheme: 'light',
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('http://127.0.0.1:' + address.port);
    await openPedestal(page);

    // 1. Fresh Open pedestal starts unchanged as room target only (external: true, stand: undefined).
    const freshJson = await exportJson(page);
    const fresh = await cabinetCodec.parse(freshJson);
    assert.equal(fresh.equipment?.display?.external, true);
    assert.equal(fresh.equipment?.display?.stand, undefined);

    const panel = page.locator('#cab-equipment');
    const support = page.locator('#eq-display-support');
    assert.equal(await support.inputValue(), 'freestanding');
    assert.equal(await panel.locator('summary', { hasText: 'Position & posts' }).count(), 0);
    assert.equal(
      await panel.getByRole('button', { name: 'Remove display and bezel', exact: true }).count(),
      1,
    );

    // Direct support select switch without stand keeps focus on #eq-display-support.
    await support.focus();
    await support.selectOption('cabinet');
    assert.equal(await support.inputValue(), 'cabinet');
    assert.ok(await support.evaluate((el) => el === document.activeElement));
    await support.selectOption('freestanding');
    assert.equal(await support.inputValue(), 'freestanding');
    assert.ok(await support.evaluate((el) => el === document.activeElement));

    // 2. Selecting floor stand opens choice dialog; Cancel leaves cabinet byte-for-byte unchanged.
    await support.selectOption('floor');
    const dialog = page.locator('#eq-stand-dialog[open]');
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Illustrative floor stand.*in/);
    assert.ok(
      await page.locator('#eq-stand-cancel').evaluate((el) => el === document.activeElement),
    );
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'freestanding');
    assert.ok(await support.evaluate((el) => el === document.activeElement));
    assert.equal(await exportJson(page), freshJson);

    // 3. Start blank creates blankDisplayStand('floor') with Unknown placeholders and named missing geometry blockers.
    await support.selectOption('floor');
    await dialog.waitFor();
    await page.locator('#eq-stand-blank').click();
    await dialog.waitFor({ state: 'detached' });
    const blankDoc = await cabinetCodec.parse(await exportJson(page));
    assert.deepEqual(blankDoc.equipment?.display?.stand, blankDisplayStand('floor'));
    assert.equal(
      await panel
        .getByRole('button', { name: 'Remove display, bezel and stand', exact: true })
        .count(),
      1,
    );
    assert.match(
      await panel.locator('#eq-stand-summary').innerText(),
      /Missing geometry \(\d+\): Stand setback/,
    );
    assert.equal(await panel.getByLabel('Setback behind shell rear').inputValue(), '');
    assert.equal(
      await panel.getByLabel('Setback behind shell rear').getAttribute('placeholder'),
      'Unknown',
    );
    assert.match(
      await panel.locator('#eq-stand-post-origin').innerText(),
      /Positive horizontal offset shifts right.*Above room floor/,
    );
    assert.equal(await panel.locator('summary', { hasText: 'Floor base footprint' }).count(), 1);
    assert.equal(await panel.locator('summary', { hasText: 'Pedestal attachment' }).count(), 0);

    // 4. Load floor example over blank stand populates illustrative geometry and leaves evidence blank.
    await panel.getByRole('button', { name: 'Load floor example', exact: true }).click();
    const exampleDoc = await cabinetCodec.parse(await exportJson(page));
    const exStand = required(exampleDoc.equipment?.display?.stand);
    assert.equal(exStand.arrangement, 'floor');
    assert.equal(exStand.kind, 'example');
    assert.ok(
      exStand.setback !== null && exStand.postHeight !== null && exStand.baseWidth !== null,
    );
    assert.equal(exStand.vesaWidth, null);
    assert.equal(exStand.vesaHeight, null);
    assert.equal(exStand.fasteners, '');
    assert.equal(exStand.loadRatingKg, null);
    assert.equal(exStand.standMassKg, null);
    assert.equal(exStand.stabilityNote, '');

    // 5. Edit display housing + stand fields in inches, verify validation focus rollback, then edit in mm.
    await fillField(page, 'Tilt (°)', '8');
    const kindSelect = page.locator('#eq-stand-kind');
    await kindSelect.focus();
    await kindSelect.selectOption('purchased');
    assert.ok(await kindSelect.evaluate((el) => el === document.activeElement));
    await fillField(page, 'Source note', 'Measured Kanto floor stand');
    const postsSelect = page.locator('#eq-stand-posts');
    await postsSelect.focus();
    await postsSelect.selectOption('2');
    assert.ok(await postsSelect.evaluate((el) => el === document.activeElement));
    await panel.getByLabel('Post spacing', { exact: true }).waitFor();

    // Validation check: postSpacing <= postWidth must be rejected AND restore focus on both Tab and Enter.
    await fillField(page, 'Post width', '4');
    const spacingInput = panel.getByLabel('Post spacing', { exact: true });
    await spacingInput.fill('4');
    await spacingInput.press('Tab');
    await page
      .locator('#cab-message')
      .filter({ hasText: /Post spacing must exceed post width/ })
      .waitFor();
    assert.equal(await spacingInput.inputValue(), '');
    assert.ok(
      await spacingInput.evaluate((el) => el === document.activeElement),
      'Tab validation rollback must keep focus on Post spacing',
    );
    await spacingInput.fill('3');
    await spacingInput.press('Enter');
    await page
      .locator('#cab-message')
      .filter({ hasText: /Post spacing must exceed post width/ })
      .waitFor();
    assert.equal(await spacingInput.inputValue(), '');
    assert.ok(
      await spacingInput.evaluate((el) => el === document.activeElement),
      'Enter validation rollback must keep focus on Post spacing',
    );

    await fillField(page, 'Post width', '2');
    await fillField(page, 'Post spacing', '14');
    await fillField(page, 'Setback behind shell rear', '7.5');
    await fillField(page, 'Horizontal offset from screen', '1.25');
    await fillField(page, 'Post depth', '2.5');
    await fillField(page, 'Post height', '64');

    await toggleSection(page, 'Floor base footprint', true);
    await fillField(page, 'Base width', '28');
    await fillField(page, 'Base depth', '19');
    await fillField(page, 'Base height', '1');
    await fillField(page, 'Front foot reach forward of post', '2.5');

    await toggleSection(page, 'Bracket & crossbar', true);
    await fillField(page, 'Bracket width', '20');
    await fillField(page, 'Bracket height', '12');
    await fillField(page, 'Bracket depth', '2');

    const coverSection = await toggleSection(page, 'Cable cover & rear service', true);
    assert.match(
      await coverSection.innerText(),
      /Non-structural cable cover — not a load-bearing connection/,
    );
    await fillField(page, 'Cable cover width', '4.5');
    await fillField(page, 'Cable cover height', '22');
    await fillField(page, 'Cable cover depth', '7.5');
    await fillField(page, 'Post cable channel width', '2');
    await fillField(page, 'Post cable channel depth', '1.5');
    await fillField(page, 'Minimum cable bend', '2.5');
    await fillField(page, 'Rear service depth', '8');

    // Switch to Millimeters: lengths convert, kg loads stay raw.
    await studioChoice(page, 'Millimeters');
    assert.equal(
      await panel.getByLabel('Setback behind shell rear', { exact: true }).inputValue(),
      '190.5',
    );
    assert.match(await panel.locator('#eq-stand-post-origin').innerText(), /\(mm\)/);

    const evidenceSection = await toggleSection(page, 'Measured mounting evidence', true);
    await fillField(page, 'VESA width', '400');
    await fillField(page, 'VESA height', '300');
    await fillField(page, 'Rated display load (kg)', '45');
    await fillField(page, 'Stand mass (kg)', '16.5');
    await fillField(page, 'Display fasteners', '4 x M8 x 25 mm steel bolts');
    await fillField(page, 'Stability & anchorage note', 'Level floor tip test passed');
    assert.match(await evidenceSection.innerText(), /All stand mounting evidence entered/);

    // Switch back to Inches and verify canonical precision + raw kg preservation.
    await studioChoice(page, 'Inches');
    assert.equal(
      await panel.getByLabel('Setback behind shell rear', { exact: true }).inputValue(),
      '7.5',
    );
    assert.equal(
      await panel.getByLabel('Rated display load (kg)', { exact: true }).inputValue(),
      '45',
    );
    assert.equal(await panel.getByLabel('Stand mass (kg)', { exact: true }).inputValue(), '16.5');

    // Live standSummary sync when Display housing fields are cleared and restored.
    const standSummary = panel.locator('#eq-stand-summary');
    assert.match(
      await standSummary.innerText(),
      /Stand geometry complete · Stand evidence entered/,
    );
    assert.equal(
      await standSummary.evaluate((el) => el.classList.contains('eq-stand-warn')),
      false,
    );
    const origFromLeft = await panel.getByLabel('From left', { exact: true }).inputValue();
    await fillField(page, 'From left', '');
    assert.match(await standSummary.innerText(), /Missing geometry: Display X position/);
    assert.equal(await standSummary.evaluate((el) => el.classList.contains('eq-stand-warn')), true);
    await fillField(page, 'From left', origFromLeft);
    assert.match(
      await standSummary.innerText(),
      /Stand geometry complete · Stand evidence entered/,
    );
    assert.equal(
      await standSummary.evaluate((el) => el.classList.contains('eq-stand-warn')),
      false,
    );
    const depthInput = panel.getByLabel('Depth', { exact: true }).first();
    const origDepth = await depthInput.inputValue();
    await depthInput.fill('');
    await depthInput.press('Tab');
    assert.match(await standSummary.innerText(), /Missing geometry: Display housing position/);
    assert.equal(await standSummary.evaluate((el) => el.classList.contains('eq-stand-warn')), true);
    await depthInput.fill(origDepth);
    await depthInput.press('Tab');
    assert.match(
      await standSummary.innerText(),
      /Stand geometry complete · Stand evidence entered/,
    );
    assert.equal(
      await standSummary.evaluate((el) => el.classList.contains('eq-stand-warn')),
      false,
    );

    const editedFloorJson = await exportJson(page);
    const editedFloor = await cabinetCodec.parse(editedFloorJson);
    const efStand = required(editedFloor.equipment?.display?.stand);
    assert.equal(editedFloor.units, 'in');
    assert.equal(editedFloor.equipment?.display?.body.tilt, 8);
    assert.ok(Math.abs(required(efStand.vesaWidth) - 400 / 25.4) < 1e-9);
    assert.ok(Math.abs(required(efStand.vesaHeight) - 300 / 25.4) < 1e-9);
    assert.equal(efStand.loadRatingKg, 45);
    assert.equal(efStand.standMassKg, 16.5);

    // 6. Loading a worked example over an edited stand asks confirmation; Cancel keeps byte-for-byte state.
    await panel.getByRole('button', { name: 'Load floor example', exact: true }).click();
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /replaces the current stand dimensions/i);
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await exportJson(page), editedFloorJson);

    // 7. Switching floor -> attached confirms cleared base* fields and origin shift; Cancel restores select & JSON.
    await support.selectOption('attached');
    await dialog.waitFor();
    assert.match(
      await dialog.innerText(),
      /Clears floor base footprint.*Above room floor to Above attachment bottom.*Preserves display housing/i,
    );
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'floor');
    assert.ok(await support.evaluate((el) => el === document.activeElement));
    assert.equal(await exportJson(page), editedFloorJson);

    await support.selectOption('attached');
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'attached');
    assert.ok(await support.evaluate((el) => el === document.activeElement));
    assert.equal(await panel.locator('summary', { hasText: 'Floor base footprint' }).count(), 0);
    assert.equal(await panel.locator('summary', { hasText: 'Pedestal attachment' }).count(), 1);
    assert.match(
      await panel.locator('#eq-stand-post-origin').innerText(),
      /Above shell base Z = 0.*Above attachment bottom/,
    );

    const switched = await cabinetCodec.parse(await exportJson(page));
    assert.deepEqual(switched.equipment?.display?.body, editedFloor.equipment?.display?.body);
    assert.deepEqual(switched.equipment?.display?.active, editedFloor.equipment?.display?.active);
    assert.deepEqual(switched.equipment?.display?.cover, editedFloor.equipment?.display?.cover);
    assert.deepEqual(switched.players, fresh.players);
    const swStand = required(switched.equipment?.display?.stand);
    assert.equal(swStand.arrangement, 'attached');
    assert.equal(swStand.baseWidth, null);
    assert.equal(swStand.baseDepth, null);
    assert.equal(swStand.baseHeight, null);
    assert.equal(swStand.baseFrontOffset, null);
    assert.equal(swStand.setback, 7.5);
    assert.equal(swStand.offsetX, 1.25);
    assert.equal(swStand.postCount, 2);
    assert.equal(swStand.postSpacing, 14);
    assert.equal(swStand.vesaWidth, efStand.vesaWidth);
    assert.equal(swStand.vesaHeight, efStand.vesaHeight);
    assert.equal(swStand.fasteners, '4 x M8 x 25 mm steel bolts');
    assert.equal(swStand.loadRatingKg, 45);
    assert.equal(swStand.standMassKg, 16.5);
    assert.equal(swStand.stabilityNote, 'Level floor tip test passed');

    // Fill Pedestal attachment fields.
    await fillField(page, 'Attachment plate width', '20');
    await fillField(page, 'Attachment height', '16');
    await fillField(page, 'Attachment depth', '7.5');
    await fillField(page, 'Bottom above shell base', '10');
    await fillField(page, 'Attachment fasteners', '4 x 5/16-18 bolts with backing plate');

    const editedAttachedJson = await exportJson(page);
    const editedAttached = await cabinetCodec.parse(editedAttachedJson);
    assert.equal(editedAttached.equipment?.display?.stand?.attachWidth, 20);
    assert.equal(
      editedAttached.equipment?.display?.stand?.attachFasteners,
      '4 x 5/16-18 bolts with backing plate',
    );

    // Switching attached -> floor confirms cleared attachment fields & fasteners and origin shift; Cancel & Confirm + Undo work.
    await support.selectOption('floor');
    await dialog.waitFor();
    assert.match(
      await dialog.innerText(),
      /Clears pedestal attachment measurements and attachment fasteners.*Above attachment bottom to Above room floor/i,
    );
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'attached');
    assert.equal(await exportJson(page), editedAttachedJson);

    await support.selectOption('floor');
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'floor');
    const backToFloor = await cabinetCodec.parse(await exportJson(page));
    assert.equal(backToFloor.equipment?.display?.stand?.arrangement, 'floor');
    assert.equal(backToFloor.equipment?.display?.stand?.attachWidth, null);
    assert.equal(backToFloor.equipment?.display?.stand?.attachFasteners, '');
    assert.equal(backToFloor.equipment?.display?.stand?.fasteners, '4 x M8 x 25 mm steel bolts');
    await page.locator('#cab-undo').click();
    assert.equal(await exportJson(page), editedAttachedJson);

    // Cross-arrangement Load floor example mentions switching arrangement & clearing attachment; Cancel preserves.
    await panel.getByRole('button', { name: 'Load floor example', exact: true }).click();
    await dialog.waitFor();
    assert.match(
      await dialog.innerText(),
      /switches from pedestal-attached upright to separate floor stand.*clears pedestal attachment/i,
    );
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await exportJson(page), editedAttachedJson);

    // Switching Post count 2 -> 1 -> 2 via <select> retains focus and clears/re-exposes postSpacing; Undo restores paired spacing.
    await postsSelect.focus();
    await postsSelect.selectOption('1');
    assert.ok(await postsSelect.evaluate((el) => el === document.activeElement));
    assert.equal(await panel.getByLabel('Post spacing', { exact: true }).count(), 0);
    const singlePostDoc = await cabinetCodec.parse(await exportJson(page));
    assert.equal(singlePostDoc.equipment?.display?.stand?.postCount, 1);
    assert.equal(singlePostDoc.equipment?.display?.stand?.postSpacing, null);
    await postsSelect.focus();
    await postsSelect.selectOption('2');
    assert.ok(await postsSelect.evaluate((el) => el === document.activeElement));
    assert.equal(await panel.getByLabel('Post spacing', { exact: true }).inputValue(), '');
    await page.locator('#cab-undo').click();
    await page.locator('#cab-undo').click();
    assert.equal(await exportJson(page), editedAttachedJson);

    // Switching to Freestanding target via #eq-display-support <select>: Cancel restores select; Confirm removes stand keeping display & controls.
    await support.selectOption('freestanding');
    await dialog.waitFor();
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'attached');
    assert.equal(await exportJson(page), editedAttachedJson);

    await support.selectOption('freestanding');
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'freestanding');
    const viaSelectRemoved = await cabinetCodec.parse(await exportJson(page));
    assert.equal(viaSelectRemoved.equipment?.display?.external, true);
    assert.equal(viaSelectRemoved.equipment?.display?.stand, undefined);
    assert.deepEqual(
      viaSelectRemoved.equipment?.display?.body,
      editedAttached.equipment?.display?.body,
    );
    assert.deepEqual(viaSelectRemoved.players, fresh.players);
    await page.locator('#cab-undo').click();
    assert.equal(await exportJson(page), editedAttachedJson);

    // 8. Cancel on Cabinet-mounted, Reset stand fields, Load attached example, and Remove stand; Confirm + Undo/Redo work.
    await support.selectOption('cabinet');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'attached');
    assert.equal(await exportJson(page), editedAttachedJson);

    // Focusing and blurring every visible stand number input in mm and in must not alter canonical precision.
    for (const unitLabel of ['Millimeters', 'Inches'] as const) {
      await studioChoice(page, unitLabel);
      for (const field of await panel.locator('input[type="number"]:visible').all()) {
        await field.focus();
        await field.blur();
      }
    }
    assert.equal(await exportJson(page), editedAttachedJson);

    // Load attached example over edited stand: Cancel preserves, Confirm replaces stand & clears evidence, Undo restores.
    await panel.getByRole('button', { name: 'Load attached example', exact: true }).click();
    await dialog.waitFor();
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await exportJson(page), editedAttachedJson);

    await panel.getByRole('button', { name: 'Load attached example', exact: true }).click();
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    const attachedExDoc = await cabinetCodec.parse(await exportJson(page));
    assert.equal(attachedExDoc.equipment?.display?.stand?.kind, 'example');
    assert.equal(attachedExDoc.equipment?.display?.stand?.arrangement, 'attached');
    assert.equal(attachedExDoc.equipment?.display?.stand?.vesaWidth, null);
    assert.equal(attachedExDoc.equipment?.display?.stand?.attachFasteners, '');
    assert.deepEqual(
      attachedExDoc.equipment?.display?.body,
      editedAttached.equipment?.display?.body,
    );
    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportJson(page), editedAttachedJson);

    await panel.getByRole('button', { name: 'Reset stand fields', exact: true }).click();
    await dialog.waitFor();
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await exportJson(page), editedAttachedJson);

    await panel.getByRole('button', { name: 'Reset stand fields', exact: true }).click();
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    const resetDoc = await cabinetCodec.parse(await exportJson(page));
    assert.deepEqual(resetDoc.equipment?.display?.stand, blankDisplayStand('attached'));
    assert.deepEqual(resetDoc.equipment?.display?.body, editedAttached.equipment?.display?.body);
    assert.deepEqual(resetDoc.players, fresh.players);

    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportJson(page), editedAttachedJson);
    await menu(page, 'Edit', 'Redo');
    assert.deepEqual(
      (await cabinetCodec.parse(await exportJson(page))).equipment?.display?.stand,
      blankDisplayStand('attached'),
    );
    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportJson(page), editedAttachedJson);

    // Switching attached -> cabinet-mounted removes external & stand while keeping display & controls; Undo restores.
    await support.selectOption('cabinet');
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'cabinet');
    const mountedDoc = await cabinetCodec.parse(await exportJson(page));
    assert.equal(mountedDoc.equipment?.display?.external, undefined);
    assert.equal(mountedDoc.equipment?.display?.stand, undefined);
    assert.deepEqual(mountedDoc.equipment?.display?.body, editedAttached.equipment?.display?.body);
    assert.deepEqual(mountedDoc.players, fresh.players);
    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportJson(page), editedAttachedJson);

    // Remove stand (keep room target): Cancel preserves stand; Confirm returns to room target keeping display & controls.
    await panel
      .getByRole('button', { name: 'Remove stand (keep room target)', exact: true })
      .click();
    await dialog.waitFor();
    await page.locator('#eq-stand-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await exportJson(page), editedAttachedJson);

    await panel
      .getByRole('button', { name: 'Remove stand (keep room target)', exact: true })
      .click();
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'freestanding');
    const removedDoc = await cabinetCodec.parse(await exportJson(page));
    assert.equal(removedDoc.equipment?.display?.external, true);
    assert.equal(removedDoc.equipment?.display?.stand, undefined);
    assert.deepEqual(removedDoc.equipment?.display?.body, editedAttached.equipment?.display?.body);
    assert.deepEqual(
      removedDoc.equipment?.display?.active,
      editedAttached.equipment?.display?.active,
    );
    assert.deepEqual(
      removedDoc.equipment?.display?.cover,
      editedAttached.equipment?.display?.cover,
    );
    assert.deepEqual(removedDoc.players, fresh.players);

    await menu(page, 'Edit', 'Undo');
    assert.equal(await exportJson(page), editedAttachedJson);

    // 9. Local save & reload, fresh second Open pedestal unchanged, and offline JSON import round-trip.
    await page.locator('#cab-save').click();
    await page.locator('#cab-message').filter({ hasText: 'Saved' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-tab-cab-equipment').click();
    assert.equal(await support.inputValue(), 'attached');
    assert.equal(await exportJson(page), editedAttachedJson);

    // Fresh second Open pedestal from Gallery remains unchanged (external: true, stand: undefined).
    await openPedestal(page);
    const secondFresh = await cabinetCodec.parse(await exportJson(page));
    assert.equal(secondFresh.equipment?.display?.external, true);
    assert.equal(secondFresh.equipment?.display?.stand, undefined);
    assert.deepEqual(secondFresh.equipment?.display?.body, fresh.equipment?.display?.body);
    const stripIds = (p: typeof fresh.players) =>
      p
        ? {
            ...p,
            stations: p.stations.map((s) => ({
              ...s,
              id: '',
              controls: s.controls.map((c) => ({ ...c, id: '' })),
            })),
          }
        : p;
    assert.deepEqual(stripIds(secondFresh.players), stripIds(fresh.players));
    assert.equal(await support.inputValue(), 'freestanding');

    // Offline portable JSON import restores exact stand fields and evidence.
    await context.setOffline(true);
    await page.locator('#cab-file').setInputFiles({
      name: 'pedestal-stand.json',
      mimeType: 'application/json',
      buffer: Buffer.from(editedAttachedJson),
    });
    await page.locator('#cab-confirm').click();
    assert.equal(await exportJson(page), editedAttachedJson);
    await page.locator('#cab-tab-cab-equipment').click();
    assert.equal(await support.inputValue(), 'attached');
    await toggleSection(page, 'Pedestal attachment', true);
    assert.equal(
      await panel.getByLabel('Attachment fasteners', { exact: true }).inputValue(),
      '4 x 5/16-18 bolts with backing plate',
    );
    await toggleSection(page, 'Measured mounting evidence', true);
    assert.equal(
      await panel.getByLabel('Display fasteners', { exact: true }).inputValue(),
      '4 x M8 x 25 mm steel bolts',
    );

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('Stand dropdowns, inspect() routing, keyboard/touch input, light/dark themes and narrow viewports pass accessibility', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    // Part A: Desktop keyboard interaction with studio select popup + inspect('stand', ...) routing + light/dark a11y.
    const desktop = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await desktop.newPage();
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('http://127.0.0.1:' + address.port);
    await openPedestal(page);

    // Keyboard open studio dropdown popup on Display support and choose Separate floor stand.
    const support = page.locator('#eq-display-support');
    await support.focus();
    await page.keyboard.press('Enter');
    const listbox = page.locator('#studio-options[role="listbox"]');
    await listbox.waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    const dialog = page.locator('#eq-stand-dialog[open]');
    await dialog.waitFor();
    await checkAccessibility(page, 'Add stand dialog light theme');
    // Keyboard navigate from Cancel -> Start blank -> Use worked example.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await support.inputValue(), 'floor');

    // Keyboard change Source kind via studio dropdown popup and verify focus stays on #eq-stand-kind.
    const kind = page.locator('#eq-stand-kind');
    await kind.focus();
    await page.keyboard.press('Space');
    await listbox.waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await kind.inputValue(), 'purchased');
    assert.ok(
      await kind.evaluate((el) => el === document.activeElement),
      'Focus must remain on #eq-stand-kind after keyboard dropdown choice',
    );

    // Keyboard change Post count via studio dropdown popup and verify focus stays on #eq-stand-posts.
    const posts = page.locator('#eq-stand-posts');
    await posts.focus();
    await page.keyboard.press('Space');
    await listbox.waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await posts.inputValue(), '2');
    assert.ok(
      await posts.evaluate((el) => el === document.activeElement),
      'Focus must remain on #eq-stand-posts after keyboard dropdown choice',
    );

    // Verify facePicker -> cabinet-studio -> equipmentEditor.inspect('stand', role, name) routes every stand part.
    const inspectViaStage = async (
      owner: string,
      role: string,
      label: string,
      expectedInputLabel: string,
    ) => {
      await page.locator('#cab-tab-cab-shape').click();
      const box = await page.locator('#cab-stage').evaluate(
        (svg, part) => {
          if (!(svg instanceof SVGSVGElement)) throw Error('Expected SVG stage');
          svg.querySelector('[data-test-stand-hit]')?.remove();
          const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.setAttribute('data-test-stand-hit', 'true');
          g.setAttribute('data-gear', part.owner);
          g.setAttribute('data-role', part.role);
          g.setAttribute('aria-label', part.label);
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          const vb = svg.viewBox.baseVal;
          rect.setAttribute('x', String(vb.x + 20));
          rect.setAttribute('y', String(vb.y + 20));
          rect.setAttribute('width', '60');
          rect.setAttribute('height', '60');
          rect.setAttribute('fill', '#4c596b');
          g.append(rect);
          svg.append(g);
          const r = rect.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        },
        { owner, role, label },
      );
      await page.mouse.click(box.x, box.y);
      const focused = page
        .locator('#cab-equipment')
        .getByLabel(expectedInputLabel, { exact: true });
      await focused.waitFor();
      assert.ok(
        await focused.evaluate((el) => el === document.activeElement),
        label + ' should focus ' + expectedInputLabel,
      );
      await page.locator('#cab-stage').evaluate((svg) => {
        svg.querySelector('[data-test-stand-hit]')?.remove();
      });
    };

    await inspectViaStage('stand', 'stand', 'Stand floor base', 'Base width');
    await inspectViaStage('stand', 'stand', 'Stand post', 'Setback behind shell rear');
    await inspectViaStage('stand', 'bracket', 'Display mounting bracket', 'Bracket width');
    await inspectViaStage('stand', 'stand', 'Cable cover (non-structural)', 'Cable cover width');
    await inspectViaStage('stand', 'space', 'Rear service clearance', 'Cable cover width');
    await inspectViaStage('display', 'body', 'Display housing', 'Model');

    // Switch to attached upright (confirming switch dialog) and inspect Pedestal attachment.
    await support.selectOption('attached');
    await dialog.waitFor();
    await page.locator('#eq-stand-confirm').click();
    await dialog.waitFor({ state: 'detached' });
    await inspectViaStage('stand', 'stand', 'Shell rear attachment', 'Attachment plate width');

    // Check accessibility on desktop in both light and dark themes.
    await toggleSection(page, 'Measured mounting evidence', true);
    await checkAccessibility(page, 'Display stand editor light desktop');
    await page.emulateMedia({ colorScheme: 'dark' });
    await checkAccessibility(page, 'Display stand editor dark desktop');
    await desktop.close();

    // Part B: Narrow touch viewports (390x844 light and 320x690 dark) with studio dropdown tap & zero horizontal overflow.
    for (const cfg of [
      { width: 390, height: 844, colorScheme: 'light' as const, name: '390x844 light' },
      { width: 320, height: 690, colorScheme: 'dark' as const, name: '320x690 dark' },
    ]) {
      const mobile = await browser.newContext({
        ...touchContext,
        viewport: { width: cfg.width, height: cfg.height },
        colorScheme: cfg.colorScheme,
        reducedMotion: 'reduce',
      });
      const mp = await mobile.newPage();
      mp.setDefaultTimeout(12000);
      mp.on('pageerror', (e) => errors.push(e.message));
      await mp.goto('http://127.0.0.1:' + address.port);
      await openPedestal(mp);

      const mSupport = mp.locator('#eq-display-support');
      await mSupport.tap();
      const mList = mp.locator('#studio-options[role="listbox"]');
      await mList.waitFor();
      assert.ok(
        await mList.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
        }),
        'Dropdown popup fits inside ' + cfg.name,
      );
      await mList.getByRole('option', { name: 'Separate floor stand (rear stand)' }).tap();
      const mDialog = mp.locator('#eq-stand-dialog[open]');
      await mDialog.waitFor();
      assert.ok(
        await mDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        'Dialog fits inside ' + cfg.name,
      );
      await checkAccessibility(mp, 'Stand add dialog ' + cfg.name);
      await mp.locator('#eq-stand-example').tap();
      await mDialog.waitFor({ state: 'detached' });

      // Expand sections and verify zero horizontal overflow across document, pane, inspector and scene.
      for (const title of [
        'Support type & source',
        'Position & posts',
        'Floor base footprint',
        'Bracket & crossbar',
        'Cable cover & rear service',
        'Measured mounting evidence',
      ])
        await toggleSection(mp, title, true);
      assert.ok(
        await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Document no horizontal overflow at ' + cfg.name,
      );
      for (const id of ['cab-pane', 'cab-inspector', 'cab-scene'])
        assert.ok(
          await mp.locator('#' + id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          id + ' no horizontal overflow at ' + cfg.name,
        );
      await checkAccessibility(mp, 'Floor stand ' + cfg.name);

      // Switch to attached upright (confirming switch dialog) and check overflow & accessibility too.
      await mSupport.tap();
      await mList.waitFor();
      await mList.getByRole('option', { name: 'Pedestal-attached upright (bolted to rear)' }).tap();
      await mDialog.waitFor();
      await mp.locator('#eq-stand-confirm').tap();
      await mDialog.waitFor({ state: 'detached' });
      await toggleSection(mp, 'Pedestal attachment', true);
      assert.ok(
        await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Document attached no horizontal overflow at ' + cfg.name,
      );
      for (const id of ['cab-pane', 'cab-inspector'])
        assert.ok(
          await mp.locator('#' + id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          id + ' attached no horizontal overflow at ' + cfg.name,
        );
      await checkAccessibility(mp, 'Attached upright ' + cfg.name);
      await mobile.close();
    }

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
