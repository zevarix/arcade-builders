import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import {
  cabinetGeometry,
  customLayer,
  geometryChange,
} from '../../.build/editor/editor/cabinet-geometry.mjs';
import { cabinetCodec, inspectShell } from '../../.build/editor/editor/cabinet-model.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import {
  deckControlKey,
  deckMachiningPlan,
} from '../../.build/editor/editor/machining-deck-model.mjs';
import { stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import { serve } from '../../scripts/serve.mts';
import { checkAccessibility } from '../accessibility.mts';
import { browserEngine, touchContext } from '../browser-engine.mts';
import { exportCabinet, inStudio, openGallery } from '../legend-browser.mts';
import { required } from '../tooling-helpers.mts';
import { menu, resizeBeforeMenu, studioChoice } from '../workspace.mts';

async function loadPreset(page: Page, id: string) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + id + '"]').click();
  await gallery.locator('.primary:enabled').click();
  await gallery.waitFor({ state: 'hidden' });
}

async function exportJson(page: Page) {
  const download = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return readFile(required(await (await download).path()), 'utf8');
}

async function openDeckDialog(page: Page) {
  await page.locator('#cab-machining').click();
  await page.locator('#mc-dialog').waitFor();
  await page.locator('#mc-deck-edit').click();
  const dlg = page.locator('#deck-machining-dialog');
  await dlg.waitFor();
  return dlg;
}

async function assertNoHorizontalOverflow(page: Page, selector: string, label: string) {
  const offenders = await page.locator(selector).evaluate((root) => {
    const bad: string[] = [];
    const check = (el: Element) => {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        bad.push(
          (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className)) +
            '(' +
            el.scrollWidth +
            '>' +
            el.clientWidth +
            ')',
        );
      }
    };
    check(root);
    for (const el of root.querySelectorAll(
      '.dialog-body, .dm-head, .dm-pick, .dm-work, .dm-hw-card, .dm-preview-panel, .dm-ctrl-head, .mc-foot, button, summary, select, input',
    )) {
      check(el);
    }
    return bad;
  });
  assert.deepEqual(offenders, [], label + ' horizontal overflow');
}

void test('Rotated 4-player deck supports non-mutating variant preview, single-player apply, undo/redo, save/reload, JSON round-trip, and station rotation', () =>
  inStudio('desktop', async (page) => {
    await loadPreset(page, 'tmnt');
    const baselineJson = await exportJson(page);
    const baseline = await cabinetCodec.parse(baselineJson);
    const p1 = required(baseline.players?.stations[0]);
    const p2 = required(baseline.players?.stations[1]);
    const p1Stick = required(p1.controls.find((q) => q.kind === 'stick'));
    const p1Btn = required(p1.controls.find((q) => q.kind === 'button'));
    const stickKey = deckControlKey(p1.id, p1Stick.id);
    const btnKey = deckControlKey(p1.id, p1Btn.id);

    // 1. Open Player Deck Machining -> preview 2 exact variants -> Cancel leaves JSON byte-identical
    const dlg = await openDeckDialog(page);
    assert.match(await dlg.locator('#dm-target').innerText(), /Integrated deck/);
    assert.match(await dlg.locator('#dm-meta').innerText(), /4 stations · 16 controls/);
    assert.match(await dlg.locator('#dm-ctrl-head').innerText(), /Visual Ø \(not a bore\)/);
    await checkAccessibility(page, 'Deck machining desktop initial');

    // Select Player 1 Action 1 by clicking its SVG control target directly
    await dlg.locator('#dm-plan-svg [data-control-key="' + btnKey + '"]').click();
    assert.equal(await dlg.locator('#dm-control').inputValue(), btnKey);

    // Preview Seimitsu PS-14-G (30 mm snap-in: exceeds 0.75 in deck range -> Conflict)
    // then PS-14-DN (24 mm screw-in -> Measured) without mutating draft or cabinet
    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-g');
    await dlg.locator('#dm-preview-panel').waitFor();
    assert.match(await dlg.locator('#dm-preview-diff').innerText(), /Unmeasured → Conflict/);
    assert.match(await dlg.locator('#dm-preview-diff').innerText(), /1\.1811 in/);
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), true);

    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-dn');
    assert.match(await dlg.locator('#dm-preview-diff').innerText(), /Unmeasured → Measured/);
    assert.match(await dlg.locator('#dm-preview-diff').innerText(), /0\.9449 in/);
    assert.match(
      await dlg.locator('#dm-preview-unresolved').innerText(),
      /Underside and connector envelope not documented/,
    );
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), true);

    // Cancel via Escape while a preview is active prompts before discarding, leaving cabinet byte-for-byte unchanged
    await page.keyboard.press('Escape');
    await page.locator('#dm-discard').waitFor();
    await page.locator('#dm-discard').click();
    await dlg.waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });
    assert.equal(await exportJson(page), baselineJson);

    // 2. Reopen, apply Seimitsu PS-14-DN + blind recess to Player 1 Action 1, and incomplete LS-32 SE + shaft bore + blind slot + underside to Player 1 Joystick
    const dlg2 = await openDeckDialog(page);
    await dlg2.locator('#dm-control').selectOption(btnKey);
    await dlg2.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-dn');
    await dlg2.locator('#dm-use-hardware').click();
    await dlg2.locator('#dm-preview-panel').waitFor({ state: 'hidden' });
    assert.match(await dlg2.locator('#dm-ctrl-head').innerText(), /Measured/);

    // Switch to mm -> verify exact 24 mm display without drift, then back to in
    await dlg2.locator('#dm-unit').selectOption('mm');
    assert.equal(await dlg2.locator('#dm-hole').inputValue(), '24');
    await dlg2.locator('#dm-unit').selectOption('in');

    // Add blind recess on Player 1 Action 1
    await dlg2.locator('#dm-sec-recess > summary').click();
    await dlg2.locator('#dm-recess-dia').fill('1.4');
    await dlg2.locator('#dm-recess-depth').fill('0.25');
    assert.match(await dlg2.locator('#dm-ctrl-head').innerText(), /Local remaining web: 0\.5 in/);

    // Switch to Player 1 Joystick, compare LS-32 SE vs LS-32-01 SS, use LS-32 SE (incomplete until bore entered)
    await dlg2.locator('#dm-control').selectOption(stickKey);
    await dlg2.locator('#dm-hardware').selectOption('lever:seimitsu-ls-32-01-ss');
    assert.match(await dlg2.locator('#dm-preview-diff').innerText(), /Unmeasured → Incomplete/);
    await dlg2.locator('#dm-hardware').selectOption('lever:seimitsu-ls-32-se');
    await dlg2.locator('#dm-use-hardware').click();
    assert.match(await dlg2.locator('#dm-ctrl-head').innerText(), /Incomplete/);
    assert.match(await dlg2.locator('#dm-unresolved').innerText(), /Through-opening/);

    // Enter confirmed measured shaft bore + blind slotted mount + underside envelope
    await dlg2.locator('#dm-hole').fill('0.945');
    assert.match(await dlg2.locator('#dm-ctrl-head').innerText(), /Measured/);
    await dlg2.locator('#dm-sec-mounts > summary').click();
    await dlg2.locator('#dm-mount-pattern').fill('SE-4');
    await dlg2.locator('#dm-mount-kind').selectOption('blind');
    await dlg2.locator('#dm-mount-shape').selectOption('slot');
    await dlg2.locator('#dm-mount-dia').fill('0.2');
    await dlg2.locator('#dm-mount-depth').fill('0.35');
    await dlg2.locator('#dm-mount-dx').fill('1.5');
    await dlg2.locator('#dm-mount-dy').fill('-0.75');
    await dlg2.locator('#dm-mount-len').fill('0.45');
    await dlg2.locator('#dm-mount-angle').fill('15');
    await dlg2.locator('#dm-mount-save').click();

    await dlg2.locator('#dm-sec-underside > summary').click();
    await dlg2.locator('#dm-under-w').fill('4');
    await dlg2.locator('#dm-under-d').fill('3');
    await dlg2.locator('#dm-under-h').fill('1.8');

    // Verify finite SVG dimensions & accessibility with populated features
    const svgValid = await dlg2.evaluate((root) => {
      const svgs = [...root.querySelectorAll('svg')];
      return (
        svgs.length >= 2 &&
        svgs.every((s) => {
          const vb = s.getAttribute('viewBox') ?? '';
          return vb.length > 0 && !/NaN|Infinity/.test(vb);
        })
      );
    });
    assert.equal(svgValid, true);
    await checkAccessibility(page, 'Deck machining desktop with hardware and features');

    // Apply edits to cabinet
    await dlg2.locator('#dm-apply').click();
    await dlg2.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const editedJson = await exportJson(page);
    const edited = await cabinetCodec.parse(editedJson);
    assert.notEqual(editedJson, baselineJson);
    assert.equal(edited.source, null);
    assert.equal(edited.mount, undefined);
    assert.deepEqual(edited.surfaces, baseline.surfaces);
    assert.equal(inspectShell(edited.shell).pitch, inspectShell(baseline.shell).pitch);
    assert.deepEqual(edited.players?.stations[1], p2, 'Player 2 must stay completely untouched');
    assert.equal(edited.players?.stations[0]?.id, p1.id);
    assert.equal(edited.players?.stations[0]?.artwork, p1.artwork);
    assert.equal(edited.players?.stations[0]?.angle, p1.angle);
    const savedBtn = required(edited.players?.stations[0]?.controls.find((q) => q.id === p1Btn.id));
    assert.equal(savedBtn.machining?.hardware?.id, 'seimitsu-ps-14-dn');
    assert.equal(savedBtn.machining?.recess?.depth, 0.25);
    const savedStick = required(
      edited.players?.stations[0]?.controls.find((q) => q.id === p1Stick.id),
    );
    assert.equal(savedStick.machining?.hardware?.id, 'seimitsu-ls-32-se');
    assert.equal(savedStick.machining?.hole, 0.945);
    assert.equal(savedStick.machining?.mounts?.holes.length, 1);
    assert.equal(savedStick.machining?.underside?.height, 1.8);

    // 3. Undo / Redo restores exact baseline and edited JSON
    await page.locator('#cab-undo').click();
    assert.equal(await exportJson(page), baselineJson);
    await page.locator('#cab-redo').click();
    assert.equal(await exportJson(page), editedJson);

    // 4. Save on device -> reload -> Cabinet reopens with exact IDs, machining, pitch, artwork
    await page.locator('#cab-save').click();
    await page
      .locator('#cab-status')
      .filter({ hasText: /Local revision/ })
      .waitFor();
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
    const resume = page.locator('#resume-cabinet');
    if (await resume.isVisible()) await resume.click();
    else await studioChoice(page, 'Cabinet');
    await page.locator('#cab-machining').waitFor();
    assert.equal(await exportJson(page), editedJson);

    // 5. Rotate Player 1 from 12° -> 35° under Shell -> Players and verify coordinates update while control IDs & machining persist
    const beforePlan = required(deckMachiningPlan(edited, 'in'));
    const beforeStickRow = required(beforePlan.controls.find((r) => r.key === stickKey));
    await page.locator('#cab-show-players').click();
    const angleInput = page.locator('#st-angle');
    await angleInput.waitFor();
    assert.equal(await angleInput.inputValue(), '12');
    await angleInput.fill('35');
    await angleInput.press('Tab');

    const rotated = await exportCabinet(page);
    const rotStation = required(rotated.players?.stations[0]);
    const rotStick = required(rotStation.controls.find((q) => q.id === p1Stick.id));
    assert.equal(rotStation.id, p1.id);
    assert.equal(rotStation.angle, 35);
    assert.deepEqual(rotStick.machining, savedStick.machining);

    const rotScene = required(stationScene(rotated));
    const rotPlan = required(deckMachiningPlan(rotated, 'in'));
    const rotStickRow = required(rotPlan.controls.find((r) => r.key === stickKey));
    const rotPlaced = required(rotScene.controls.find((c) => c.control.id === p1Stick.id));
    assert.ok(rotStickRow.x !== null && rotStickRow.u !== null);
    assert.ok(Math.abs(rotStickRow.x - rotPlaced.x) < 1e-9);
    assert.ok(Math.abs(rotStickRow.u - rotPlaced.u) < 1e-9);
    assert.notEqual(rotStickRow.x, beforeStickRow.x);
    assert.equal(rotStickRow.angle, 35);

    // Reopen Player Deck Machining and verify updated 35° angle and preserved hardware
    await page.locator('#cab-show-size').click();
    const dlg3 = await openDeckDialog(page);
    assert.match(await dlg3.locator('#dm-ctrl-head').innerText(), /Station 35°/);
    assert.equal(await dlg3.locator('#dm-hardware').inputValue(), 'lever:seimitsu-ls-32-se');
    await dlg3.locator('#dm-cancel').click();
    await dlg3.waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    // 6. JSON import round-trip with custom top outline renders custom SVG outline and preserves it
    const baseGeo = required(cabinetGeometry(rotated));
    const customTop = baseGeo.top.map((pt, idx) =>
      idx === 2 || idx === 3 ? { ...pt, x: pt.x * 1.05, y: pt.y + 1 } : pt,
    );
    const customCab = geometryChange(rotated, { ...baseGeo, top: customTop });
    const customJson = await cabinetCodec.serialize(customCab);
    await page.locator('#cab-tab-cab-revisions').click();
    await page.locator('#cab-file').setInputFiles({
      name: 'custom-deck.json',
      mimeType: 'application/json',
      buffer: Buffer.from(customJson),
    });
    await page.locator('#cab-confirm').click();
    await page.locator('#cab-confirm').waitFor({ state: 'detached' });

    const dlgCustom = await openDeckDialog(page);
    assert.match(await dlgCustom.locator('#dm-meta').innerText(), /Custom top outline/);
    assert.equal(await dlgCustom.locator('#dm-plan-svg [data-deck-outline="custom"]').count(), 1);
    await dlgCustom.locator('#dm-cancel').click();
    await dlgCustom.waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const reExported = await exportCabinet(page);
    assert.equal(customLayer(reExported, 'top'), true);
    assert.deepEqual(reExported.geometry, customCab.geometry);
  }));

void test('Integrated Open pedestal with #709 floor stand, removable bartop, wheel manual entry, and Twin dock panels work independently', () =>
  inStudio('desktop', async (page) => {
    // 1. Open pedestal with active #709 floor stand
    await loadPreset(page, 'pedestal');
    await page.locator('#cab-tab-cab-equipment').click();
    await page.locator('#eq-display-support').selectOption('floor');
    await page.locator('#eq-stand-dialog').waitFor();
    await page.locator('#eq-stand-blank').click();
    await page.locator('#eq-stand-dialog').waitFor({ state: 'detached' });
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Load floor example', exact: true })
      .click();
    await page.locator('#cab-tab-cab-shape').click();
    const pedBefore = await exportCabinet(page);
    assert.equal(pedBefore.equipment?.display?.stand?.arrangement, 'floor');

    const pedDlg = await openDeckDialog(page);
    assert.match(await pedDlg.locator('#dm-target').innerText(), /Integrated deck/);
    const pedP1 = required(pedBefore.players?.stations[0]);
    const pedBtn = required(pedP1.controls.find((q) => q.kind === 'button'));
    await pedDlg.locator('#dm-control').selectOption(deckControlKey(pedP1.id, pedBtn.id));
    await pedDlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-g');
    await pedDlg.locator('#dm-use-hardware').click();
    await pedDlg.locator('#dm-apply').click();
    await pedDlg.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const pedAfter = await exportCabinet(page);
    assert.equal(pedAfter.source, null);
    assert.equal(pedAfter.mount, undefined);
    assert.deepEqual(pedAfter.equipment?.display?.stand, pedBefore.equipment?.display?.stand);
    assert.equal(
      pedAfter.players?.stations[0]?.controls.find((q) => q.id === pedBtn.id)?.machining?.hardware
        ?.id,
      'seimitsu-ps-14-g',
    );

    // 2. Removable deck (bartop)
    await loadPreset(page, 'bartop');
    const barBefore = await exportCabinet(page);
    const barDlg = await openDeckDialog(page);
    assert.match(await barDlg.locator('#dm-target').innerText(), /Removable deck/);
    const barP1 = required(barBefore.players?.stations[0]);
    const barBtn = required(barP1.controls.find((q) => q.kind === 'button'));
    await barDlg.locator('#dm-control').selectOption(deckControlKey(barP1.id, barBtn.id));
    await barDlg.locator('#dm-hole').fill('1.125');
    await barDlg.locator('#dm-apply').click();
    await barDlg.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const barAfter = await exportCabinet(page);
    assert.equal(barAfter.players?.mode, 'removable');
    assert.equal(barAfter.source, null);
    assert.equal(barAfter.mount, undefined);
    assert.equal(
      barAfter.players?.stations[0]?.controls.find((q) => q.id === barBtn.id)?.machining?.hole,
      1.125,
    );

    // 3. Steering wheel (solo-wheel): explicit no-catalog notice, manual bore entry never copies 10 in rim
    await loadPreset(page, 'solo-wheel');
    const wheelBefore = await exportCabinet(page);
    const wheelSt = required(wheelBefore.players?.stations[0]);
    const wheelCtrl = required(wheelSt.controls.find((q) => q.kind === 'wheel'));
    const wheelDlg = await openDeckDialog(page);
    await wheelDlg.locator('#dm-control').selectOption(deckControlKey(wheelSt.id, wheelCtrl.id));
    assert.equal(await wheelDlg.locator('#dm-wheel-note').isVisible(), true);
    assert.equal(await wheelDlg.locator('#dm-hole').inputValue(), '');
    await wheelDlg.locator('#dm-hole').fill('1.5');
    await wheelDlg.locator('#dm-apply').click();
    await wheelDlg.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });
    const wheelAfter = await exportCabinet(page);
    assert.equal(
      wheelAfter.players?.stations[0]?.controls.find((q) => q.id === wheelCtrl.id)?.machining?.hole,
      1.5,
    );

    // 4. Twin dock (dock) detachable panels stay completely independent Design workpieces
    await loadPreset(page, 'dock');
    const dockBefore = await exportCabinet(page);
    const targetsBefore = machiningTargets(dockBefore);
    assert.equal(targetsBefore.length, 2);
    await page.locator('#cab-machining').click();
    await page.locator('#mc-dialog').waitFor();
    assert.equal(await page.locator('#mc-deck-edit').count(), 0);
    assert.equal(await page.locator('[id^=mc-panel-]').count(), 2);
    await page.locator('#mc-panel-0').click();
    await page.locator('#machining-dialog').waitFor();
    await page.locator('#machining-diameter').fill('1.5');
    await page.locator('#machining-depth').fill('0.125');
    await page.locator('#machining-apply').click();
    await page.locator('#mc-confirm').click();
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const dockAfter = await exportCabinet(page);
    const targetsAfter = machiningTargets(dockAfter);
    assert.deepEqual(targetsAfter[1], targetsBefore[1], 'Dock 2 panel must stay unchanged');
    assert.notEqual(targetsAfter[0]?.revision, targetsBefore[0]?.revision);
  }));

void test('Narrow mobile touch (390x844 and 320px) opens player deck machining with zero horizontal overflow and zero axe violations', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...touchContext,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);

    await loadPreset(page, 'tmnt');
    const before = await exportCabinet(page);
    const p1 = required(before.players?.stations[0]);
    const p2 = required(before.players?.stations[1]);
    const btn = required(p1.controls.find((q) => q.kind === 'button'));

    await page.locator('#cab-machining').tap();
    await page.locator('#mc-dialog').waitFor();
    await page.locator('#mc-deck-edit').tap();
    const dlg = page.locator('#deck-machining-dialog');
    await dlg.waitFor();

    await assertNoHorizontalOverflow(page, '#deck-machining-dialog', 'Mobile 390px dark');
    await checkAccessibility(page, 'Deck machining mobile 390px dark');

    // Select Player 1 button, preview & apply hardware variant on touch viewport
    await dlg.locator('#dm-control').selectOption(deckControlKey(p1.id, btn.id));
    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-g');
    await dlg.locator('#dm-preview-panel').waitFor();
    await assertNoHorizontalOverflow(page, '#deck-machining-dialog', 'Mobile 390px preview');

    // Verify 320px ultra-narrow viewport also has zero horizontal overflow
    await resizeBeforeMenu(page, 320, 690);
    await assertNoHorizontalOverflow(page, '#deck-machining-dialog', 'Mobile 320px preview');

    // Apply hardware values and save back to cabinet
    await resizeBeforeMenu(page, 390, 844);
    await dlg.locator('#dm-use-hardware').tap();
    await dlg.locator('#dm-apply').tap();
    await dlg.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const after = await exportCabinet(page);
    assert.equal(
      after.players?.stations[0]?.controls.find((q) => q.id === btn.id)?.machining?.hardware?.id,
      'seimitsu-ps-14-g',
    );
    assert.deepEqual(after.players?.stations[1], p2);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('Desktop 2-column layout, active preview apply guard, pocket & cross-field error recovery, and keyboard control-list focus retention', () =>
  inStudio('desktop', async (page) => {
    await loadPreset(page, 'pedestal');
    const before = await exportCabinet(page);
    const p1 = required(before.players?.stations[0]);
    const b1 = required(p1.controls.find((q) => q.kind === 'button'));
    const b2 = required(p1.controls.filter((q) => q.kind === 'button')[1]);

    await page.locator('#cab-machining').click();
    await page.locator('#mc-dialog').waitFor();
    await page.locator('#mc-deck-edit').click();
    const dlg = page.locator('#deck-machining-dialog');
    await dlg.waitFor();

    // 1. Desktop 2-column side-by-side workspace (.dm-stage strictly right of .dm-inputs)
    const inputsBox = required(await dlg.locator('.dm-inputs').boundingBox());
    const stageBox = required(await dlg.locator('.dm-stage').boundingBox());
    assert.ok(
      stageBox.x >= inputsBox.x + inputsBox.width - 2,
      'Desktop .dm-stage must render side-by-side to the right of .dm-inputs',
    );
    assert.ok(
      Math.abs(stageBox.y - inputsBox.y) < 40,
      'Desktop .dm-stage must align at the top of .dm-work',
    );

    // 2. Keyboard Enter inside #dm-control-list preserves focus on the selected .dm-ctrl-btn
    const targetBtn = dlg.locator(
      '#dm-control-list .dm-ctrl-btn[data-key="' + deckControlKey(p1.id, b1.id) + '"]',
    );
    await targetBtn.focus();
    await page.keyboard.press('Enter');
    const focusedKey = await page.evaluate(() => {
      const a = document.activeElement;
      return a instanceof HTMLElement ? (a.dataset['key'] ?? '') : '';
    });
    assert.equal(focusedKey, deckControlKey(p1.id, b1.id));

    // 3. Cross-field hole <-> recess validation and auto-expanding review sections
    await dlg.locator('#dm-hole').fill('1');
    await dlg.locator('#dm-sec-recess > summary').click();
    await dlg.locator('#dm-recess-dia').fill('1.5');
    await dlg.locator('#dm-recess-depth').fill('1');
    assert.equal(
      await dlg.locator('#dm-operations').evaluate((e: HTMLDetailsElement) => e.open),
      true,
    );
    assert.equal(
      await dlg.locator('#dm-conflicts').evaluate((e: HTMLDetailsElement) => e.open),
      true,
    );
    await dlg.locator('#dm-recess-depth').fill('0.2');
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), false);

    await dlg.locator('#dm-hole').fill('1.6');
    assert.equal(await dlg.locator('#dm-hole-err').isVisible(), true);
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), true);

    // Switching controls while an inline error is active is blocked (no silent revert)
    await dlg.locator('#dm-control').selectOption(deckControlKey(p1.id, b2.id));
    assert.equal(await dlg.locator('#dm-control').inputValue(), deckControlKey(p1.id, b1.id));

    await dlg.locator('#dm-recess-remove').click();
    assert.equal(await dlg.locator('#dm-hole-err').isVisible(), false);
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), false);

    // 4. Pocket validation error clears on edit; pending unsaved pocket keeps Apply disabled until discarded or saved
    await dlg.locator('#dm-sec-pockets > summary').click();
    await dlg.locator('#dm-pocket-save').click();
    assert.equal(await dlg.locator('#dm-pocket-err').isVisible(), true);
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), true);

    await dlg.locator('#dm-pocket-w').fill('3');
    assert.equal(await dlg.locator('#dm-pocket-err').isVisible(), false);
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), true);
    await dlg.locator('#dm-pocket-discard').click();
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), false);

    // Off-deck pocket flags outline/edge conflict immediately in preview
    await dlg.locator('#dm-pocket-x').fill('100');
    await dlg.locator('#dm-pocket-w').fill('3');
    await dlg.locator('#dm-pocket-h').fill('2');
    await dlg.locator('#dm-pocket-depth').fill('0.2');
    await dlg.locator('#dm-pocket-save').click();
    assert.match(await dlg.locator('#dm-conflicts').innerText(), /touches or extends beyond/i);
    await dlg.locator('#dm-pocket-remove').click();

    // 5. Active unapplied variant preview on sibling control disables Apply until resolved
    await dlg.locator('#dm-control').selectOption(deckControlKey(p1.id, b2.id));
    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-g');
    await dlg.locator('#dm-preview-panel').waitFor();
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), true);

    await dlg.locator('#dm-discard-preview').click();
    assert.equal(await dlg.locator('#dm-apply').isDisabled(), false);

    // 6. Dirty Cancel asks Keep vs Discard before closing; Keep preserves draft, Discard closes cleanly
    await dlg.locator('#dm-cancel').click();
    await page.locator('#dm-keep').waitFor();
    await page.locator('#dm-keep').click();
    assert.equal(await dlg.isVisible(), true);

    await dlg.locator('#dm-cancel').click();
    await page.locator('#dm-discard').waitFor();
    await page.locator('#dm-discard').click();
    await dlg.waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });
    assert.deepEqual(await exportCabinet(page), before);
  }));
