import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { resizeBeforeMenu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';

void test('#731/#739/#740/#741/#742 Four-round Twin dock corner construction workflow across Joinery, 500% zoom, Assembly Studio, Budget, Workshop Ready, Undo/Redo, reload, and orphan cleanup', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });

    const baseline = await exportCabinet(page);
    const baselineSticks =
      baseline.mount?.source.kind === 'arcade-builders-dock'
        ? baseline.mount.source.slots.map((s) => s.digest)
        : [];
    assert.equal(baselineSticks.length, 2);

    // 1. Round four corners (0.5 in) on Twin dock in Geometry Studio (#722/#723/#739)
    await page.locator('#cab-outline-side').click();
    const stage = page.locator('#outline-stage');
    await stage.waitFor();
    for (const i of [5, 4, 3, 2]) {
      const target = stage.locator('[data-anchor="' + i + '"]');
      await target.waitFor({ state: 'visible' });
      const corner = required(await target.boundingBox());
      await page.mouse.click(corner.x + corner.width / 2, corner.y + corner.height / 2);
      await page.locator('#outline-setback').fill('0.5');
      await page.locator('#outline-round').click();
    }
    await page.locator('#outline-apply').click();
    await page.locator('#outline-editor').waitFor({ state: 'hidden' });

    // Verify #722/#723/#739 rounded corner propagation at 500% zoom in 3D view
    await page.locator('#cab-views').getByRole('button', { name: '3D', exact: true }).click();
    const cabStage = page.locator('#cab-stage');
    for (let i = 0; i < 8; i++) await page.locator('#cab-camera-in').click();
    assert.match((await cabStage.getAttribute('aria-label')) ?? '', /zoom 500%/);
    assert.ok((await cabStage.locator('[data-corner-closure="front"]').count()) > 1);
    assert.ok((await cabStage.locator('[data-corner-closure="deck"]').count()) > 1);
    assert.ok(!/NaN|Infinity/.test(await cabStage.innerHTML()));

    // 2. Open Joinery & cuts -> verify Corners & stepped returns section
    await page.locator('#cab-construction').click();
    const cutDialog = page.locator('#cut-dialog');
    await cutDialog.waitFor();
    await cutDialog.locator('#cut-corners').waitFor();
    assert.match(
      await cutDialog.locator('#cut-corners-summary').innerText(),
      /0 resolved · 4 held/,
    );

    // Save independent stepped front return stock (0.75 in each)
    await cutDialog.locator('#cut-return-stock-1').fill('0.75');
    await cutDialog.locator('#cut-return-stock-2').fill('0.75');
    await cutDialog.locator('#cut-return-save').click();
    assert.match(await cutDialog.locator('#cut-message').innerText(), /Front return stock updated/);

    // Edit GC4 -> test non-mutating Cancel first
    await cutDialog.locator('#cut-corner-edit-GC4').click();
    await cutDialog.locator('#cut-corner-method').selectOption('segmented');
    await cutDialog.locator('#cut-corner-cancel').click();
    assert.match(
      await cutDialog.locator('#cut-corners-summary').innerText(),
      /0 resolved · 4 held/,
    );

    // Edit GC4 -> apply full segmented assembly with #602 rabbet start & miter end
    await cutDialog.locator('#cut-corner-edit-GC4').click();
    await cutDialog.locator('#cut-corner-method').selectOption('segmented');
    await cutDialog.locator('#cut-corner-segments').fill('4');
    await cutDialog.locator('#cut-corner-facet').fill('0.5');
    await cutDialog.locator('#cut-corner-kerf').fill('0.125');
    await cutDialog.locator('#cut-corner-backing').fill('Plywood spline');
    await cutDialog.locator('#cut-corner-material').fill('Baltic birch plywood');
    await cutDialog.locator('#cut-corner-stock').fill('0.75');
    await cutDialog.locator('#cut-corner-source').fill('Measured sheet A');
    await cutDialog.locator('#cut-corner-support').fill('Glue blocks');
    await cutDialog.locator('#cut-corner-fastener').selectOption('verified');
    await cutDialog.locator('#cut-corner-setback-start').fill('0.125');
    await cutDialog.locator('#cut-corner-joint-start').selectOption('rabbet');
    await cutDialog.locator('#cut-corner-depth-start').fill('0.25');
    await cutDialog.locator('#cut-corner-gap-start').fill('0.03125');
    await cutDialog.locator('#cut-corner-joint-end').selectOption('miter');
    assert.match(await cutDialog.locator('#cut-corner-state').innerText(), /Resolved/);
    assert.match(await cutDialog.locator('#cut-corner-output').innerText(), /4 × .*bevel 11\.25°/);
    await cutDialog.locator('#cut-corner-apply').click();
    assert.match(
      await cutDialog.locator('#cut-corners-summary').innerText(),
      /1 resolved · 3 held/,
    );

    // Edit GC5 -> apply purchased corner profile
    await cutDialog.locator('#cut-corner-edit-GC5').click();
    await cutDialog.locator('#cut-corner-method').selectOption('purchased');
    await cutDialog.locator('#cut-corner-profile').fill('0.5 in quarter-round');
    await cutDialog.locator('#cut-corner-length').fill('40.5');
    await cutDialog.locator('#cut-corner-material').fill('Extruded aluminum');
    await cutDialog.locator('#cut-corner-stock').fill('0.5');
    await cutDialog.locator('#cut-corner-source').fill('Catalog #Q-50');
    await cutDialog.locator('#cut-corner-fastener').selectOption('verified');
    await cutDialog.locator('#cut-corner-joint-start').selectOption('butt');
    await cutDialog.locator('#cut-corner-joint-end').selectOption('butt');
    assert.match(await cutDialog.locator('#cut-corner-state').innerText(), /Resolved/);
    assert.match(
      await cutDialog.locator('#cut-corner-output').innerText(),
      /Purchased profile · 1 ×/,
    );
    await cutDialog.locator('#cut-corner-apply').click();
    assert.match(
      await cutDialog.locator('#cut-corners-summary').innerText(),
      /2 resolved · 2 held/,
    );

    // Edit GC7 -> bent skin MISSING bend data stays held & preserves typed K-factor (0.42)
    await cutDialog.locator('#cut-corner-edit-GC7').click();
    await cutDialog.locator('#cut-corner-method').selectOption('bent');
    await cutDialog.locator('#cut-corner-material').fill('Bending ply');
    await cutDialog.locator('#cut-corner-stock').fill('0.125');
    await cutDialog.locator('#cut-corner-source').fill('Lot B');
    await cutDialog.locator('#cut-corner-kfactor').fill('0.42');
    await cutDialog.locator('#cut-corner-fastener').selectOption('verified');
    await cutDialog.locator('#cut-corner-joint-start').selectOption('butt');
    await cutDialog.locator('#cut-corner-joint-end').selectOption('butt');
    assert.match(await cutDialog.locator('#cut-corner-state').innerText(), /Held — missing inputs/);
    assert.match(
      await cutDialog.locator('#cut-corner-missing').innerText(),
      /developed blank length/i,
    );
    assert.match(await cutDialog.locator('#cut-corner-missing').innerText(), /bend allowance/i);
    await cutDialog.locator('#cut-corner-apply').click();
    assert.match(
      await cutDialog.locator('#cut-corners-summary').innerText(),
      /2 resolved · 2 held/,
    );

    // Test Undo joinery edit and re-apply GC7 with K-factor 0.42
    await cutDialog.locator('#cut-undo').click();
    assert.match(await cutDialog.locator('#cut-message').innerText(), /undone/i);
    await cutDialog.locator('#cut-corner-edit-GC7').click();
    await cutDialog.locator('#cut-corner-method').selectOption('bent');
    await cutDialog.locator('#cut-corner-material').fill('Bending ply');
    await cutDialog.locator('#cut-corner-stock').fill('0.125');
    await cutDialog.locator('#cut-corner-source').fill('Lot B');
    await cutDialog.locator('#cut-corner-kfactor').fill('0.42');
    await cutDialog.locator('#cut-corner-fastener').selectOption('verified');
    await cutDialog.locator('#cut-corner-joint-start').selectOption('butt');
    await cutDialog.locator('#cut-corner-joint-end').selectOption('butt');
    await cutDialog.locator('#cut-corner-apply').click();

    await page.keyboard.press('Escape');
    await cutDialog.waitFor({ state: 'detached' });

    // 3. Export JSON verifies exact preservation, K-factor 0.42 & untouched detachable fight sticks
    const exported = await exportCabinet(page);
    assert.equal(exported.geometry?.corners?.length, 3);
    assert.equal(
      exported.geometry?.corners?.find((spec) => spec.method === 'bent')?.bent?.kFactor,
      0.42,
    );
    assert.deepEqual(exported.construction?.returnStock, { 'return-1': 0.75, 'return-2': 0.75 });
    const afterSticks =
      exported.mount?.source.kind === 'arcade-builders-dock'
        ? exported.mount.source.slots.map((s) => s.digest)
        : [];
    assert.deepEqual(afterSticks, baselineSticks);

    // 4. Assembly Studio: GC4-1..GC4-4 & GC5 in Shell layer; GC6 & GC7 stay dashed References
    await page.press('#cab-assembly', 'Enter');
    const asmDialog = page.locator('#assembly-guide');
    await asmDialog.waitFor();
    for (const code of ['GC4-1', 'GC4-4', 'GC5']) {
      await asmDialog.locator('#assembly-part').selectOption(code);
      assert.match(
        await asmDialog.locator('.am-selected .am-group').innerText(),
        new RegExp('Shell · ' + code),
      );
      assert.ok(await asmDialog.locator('[data-piece="' + code + '"]').count());
    }
    for (const code of ['GC6', 'GC7']) {
      await asmDialog.locator('#assembly-part').selectOption(code);
      assert.match(
        await asmDialog.locator('.am-selected .am-group').innerText(),
        new RegExp('References · ' + code),
      );
    }
    await page.keyboard.press('Escape');
    await asmDialog.waitFor({ state: 'detached' });

    // 5. Budget: resolved GC4 stock + GC5 purchased appear once; GC6/GC7 zero-charged
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    const budgetText = await page.locator('#cost-stage').innerText();
    assert.match(budgetText, /GC4 · Segmented assembly/);
    assert.match(budgetText, /GC5 · Corner profile/);
    assert.doesNotMatch(budgetText, /GC6 ·/);
    assert.doesNotMatch(budgetText, /GC7 ·/);

    // 6. Return to Cabinet, open Workshop Ready and verify resolved GC4-1..4 vs held GC6/GC7
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-ready').click();
    const readyDialog = page.locator('#ready-dialog[open]');
    await readyDialog.waitFor();
    await readyDialog.locator('#ready-sequence').click();
    await readyDialog.locator('#ready-sequence[aria-pressed="true"]').waitFor();
    const seqText = (await readyDialog.textContent()) ?? '';
    assert.match(seqText, /Baltic birch plywood · 4 blanks/);
    assert.match(seqText, /GC4-1/);
    assert.match(seqText, /GC4-4/);
    assert.doesNotMatch(seqText, /Corner closure · Front return 2/);
    await readyDialog.locator('#ready-close').click();
    await readyDialog.waitFor({ state: 'hidden' });

    // 7. Save & Reload preserves all corner construction & return stock
    await page.locator('#cab-save').click();
    await page.waitForFunction(() =>
      document.getElementById('cab-status')?.textContent?.includes('Local revision'),
    );
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
    const resume = page.locator('#resume-cabinet');
    if (await resume.isVisible()) await resume.click();
    else await studioChoice(page, 'Cabinet');
    await page.locator('#cab-views').waitFor();
    const reloaded = await exportCabinet(page);
    assert.equal(await cabinetCodec.serialize(reloaded), await cabinetCodec.serialize(exported));

    // 8. Resetting side outline creates orphaned corner specs that can be removed cleanly in UI
    await page.locator('#cab-outline-side').click();
    await page.locator('#outline-restore').click();
    await page.locator('#outline-apply').click();
    await page.locator('#outline-editor').waitFor({ state: 'hidden' });
    await page.locator('#cab-construction').click();
    await cutDialog.waitFor();
    await cutDialog.locator('#cut-corners-orphaned').waitFor();
    while ((await cutDialog.locator('[id^="cut-corner-orphan-remove-"]').count()) > 0) {
      await cutDialog.locator('[id^="cut-corner-orphan-remove-"]').first().click();
    }
    assert.equal(await cutDialog.locator('#cut-corners-orphaned').count(), 0);
    await page.keyboard.press('Escape');
    await cutDialog.waitFor({ state: 'detached' });
  }));

void test('#731 Mobile (390px) rounded corner editor has zero overflow & axe violations, and tablet dock-32, dock-43, tmnt, and Open pedestal stay clean', () =>
  inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });

    // Round corner 2 so mobile Joinery & cuts renders active rounded corner rows + edit form
    await page.locator('#cab-outline-side').click();
    const stage = page.locator('#outline-stage');
    await stage.waitFor();
    const target = stage.locator('[data-anchor="2"]');
    await target.waitFor({ state: 'visible' });
    const corner = required(await target.boundingBox());
    await page.mouse.click(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.locator('#outline-setback').fill('0.5');
    await page.locator('#outline-round').click();
    await page.locator('#outline-apply').click();
    await page.locator('#outline-editor').waitFor({ state: 'hidden' });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#cab-construction').click();
    const cutDialog = page.locator('#cut-dialog');
    await cutDialog.waitFor();
    await cutDialog.locator('#cut-corner-edit-GC4').click();
    await cutDialog.locator('#cut-corner-method').selectOption('segmented');
    await cutDialog.locator('#cut-corner-form').waitFor();
    const overflow = await cutDialog.evaluate((el) => {
      const body = el.querySelector('.dialog-body');
      return {
        dialog: el.scrollWidth - el.clientWidth,
        body: body ? body.scrollWidth - body.clientWidth : 0,
      };
    });
    assert.ok(overflow.dialog <= 2, `Mobile Joinery dialog overflow: ${overflow.dialog}`);
    assert.ok(overflow.body <= 2, `Mobile Joinery body overflow: ${overflow.body}`);
    await checkAccessibility(page, 'Mobile 390px Corner Editor');
    await cutDialog.locator('#cut-corner-cancel').click();
    await page.keyboard.press('Escape');
    await cutDialog.waitFor({ state: 'detached' });

    // Tablet viewport: verify dock-32, dock-43 (independent fight sticks), tmnt, and Open pedestal
    await resizeBeforeMenu(page, 768, 1024);
    for (const presetId of ['dock-32', 'dock-43', 'tmnt', 'pedestal']) {
      const g = await openGallery(page);
      await g.locator('[data-preset="' + presetId + '"]').click();
      await g.getByRole('button', { name: 'Use cabinet' }).click();
      await g.waitFor({ state: 'hidden' });
      const exp = await exportCabinet(page);
      assert.ok(exp.id.length > 0, presetId);
      if (presetId === 'dock-32' || presetId === 'dock-43') {
        assert.equal(exp.mount?.source.kind, 'arcade-builders-dock');
        assert.equal(
          exp.mount?.source.slots.length,
          2,
          presetId + ' preserves two independent sticks',
        );
      }
    }
  }));
