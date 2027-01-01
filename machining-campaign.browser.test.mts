import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { readArtZip } from './.build/editor/editor/art-archive.mjs';
import { machiningTargets } from './.build/editor/editor/machining-cabinet.mjs';
import { deckControlKey } from './.build/editor/editor/machining-deck-model.mjs';
import { checkAccessibility } from './tests/accessibility.mts';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { cameraChoice, resizeBeforeMenu, studioChoice } from './tests/workspace.mts';

async function chooseView(page: Page, label: 'Side' | 'Front' | 'Rear' | 'Plan' | '3D') {
  const btn = page.locator('#cab-views').getByText(label, { exact: true });
  await btn.click();
}

async function loadPreset(page: Page, id: string) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + id + '"]').click();
  await gallery.locator('.primary:enabled').click();
  await gallery.waitFor({ state: 'hidden' });
}

async function openDeckDialog(page: Page) {
  await page.locator('#cab-machining').click();
  await page.locator('#mc-dialog').waitFor();
  await page.locator('#mc-deck-edit').click();
  const dlg = page.locator('#deck-machining-dialog');
  await dlg.waitFor();
  return dlg;
}

interface ManifestShape {
  version: number;
  preview?: boolean;
  units: string;
  exported: { controlId: string; operationType: string; file: string }[];
  withheld: { controlId: string; reasonCode: string }[];
}

async function downloadDeckZip(page: Page, triggerSelector: string) {
  const dlPromise = page.waitForEvent('download');
  await page.locator(triggerSelector).click();
  const dl = await dlPromise;
  const bytes = new Uint8Array(await readFile(required(await dl.path())));
  const files = readArtZip(bytes);
  const manifest = JSON.parse(
    new TextDecoder().decode(required(files.get('operations.json'))),
  ) as ManifestShape;
  return { filename: dl.suggestedFilename(), files, manifest };
}

async function assertNoDialogOverflow(page: Page, selector: string, label: string) {
  const offenders = await page.locator(selector).evaluate((root) => {
    const bad: string[] = [];
    const check = (el: Element) => {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
        bad.push(
          (el.id ? '#' + el.id : el.tagName.toLowerCase()) +
            '(' +
            el.scrollWidth +
            '>' +
            el.clientWidth +
            ')',
        );
    };
    check(root);
    for (const el of root.querySelectorAll(
      '.dialog-body, .dm-head, .dm-pick, .dm-work, .dm-hw-card, .dm-preview-panel, .dm-ctrl-head, .mc-foot, button, summary, select, input',
    ))
      check(el);
    return bad;
  });
  assert.deepEqual(offenders, [], label + ' horizontal overflow');
}

void test('Rotated 4-player deck live in-dialog & launcher DXF/HTML exports, active-preview guards, conflict holds, and downstream Artwork/Assembly/Workshop/Budget propagation', () =>
  inStudio('desktop', async (page) => {
    await loadPreset(page, 'tmnt');
    const base = await exportCabinet(page);
    const p1 = required(base.players?.stations[0]);
    const p2 = required(base.players?.stations[1]);
    const buttons = p1.controls.filter((q) => q.kind === 'button');
    const b1 = required(buttons[0]);
    const b2 = required(buttons[1]);
    const b1Key = deckControlKey(p1.id, b1.id);
    const b2Key = deckControlKey(p1.id, b2.id);

    const dlg = await openDeckDialog(page);
    // fullChecks: true removes the temporary partial-checks notice and exposes export hooks
    assert.doesNotMatch(
      (await dlg.locator('#dm-warnings').textContent()) ?? '',
      /Visible station and deck-edge pocket checks only/i,
    );
    assert.equal(await dlg.locator('#dm-export-dxf').isVisible(), true);
    assert.equal(await dlg.locator('#dm-print-schedule').isVisible(), true);

    // Measure P1 Action 1 with screw-in 24 mm PS-14-DN; verify active preview disables export hooks
    await dlg.locator('#dm-control').selectOption(b1Key);
    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-dn');
    await dlg.locator('#dm-preview-panel').waitFor();
    assert.equal(await dlg.locator('#dm-export-dxf').isDisabled(), true);
    assert.equal(await dlg.locator('#dm-print-schedule').isDisabled(), true);
    await dlg.locator('#dm-use-hardware').click();
    assert.equal(await dlg.locator('#dm-export-dxf').isDisabled(), false);
    assert.equal(await dlg.locator('#dm-print-schedule').isDisabled(), false);

    await dlg.locator('#dm-sec-recess > summary').click();
    await dlg.locator('#dm-recess-dia').fill('1.4');
    await dlg.locator('#dm-recess-depth').fill('0.25');

    // Switch dialog units to mm and export live unapplied-draft DXF ZIP directly from the editor
    await dlg.locator('#dm-unit').selectOption('mm');
    const mmZip = await downloadDeckZip(page, '#dm-export-dxf');
    const digestMatch = /^deck-dxf-([a-f0-9]{12})-preview-mm\.zip$/.exec(mmZip.filename);
    assert.ok(digestMatch, 'Unexpected draft preview DXF filename: ' + mmZip.filename);
    const draftDigest = required(digestMatch[1]);
    assert.equal(mmZip.manifest.version, 1);
    assert.equal(mmZip.manifest.preview, true);
    assert.equal(mmZip.manifest.units, 'mm');
    assert.ok(mmZip.files.has('through-mm.dxf'));
    assert.ok([...mmZip.files.keys()].some((k) => /^blind-.*-mm\.dxf$/.test(k)));
    assert.ok(
      mmZip.manifest.exported.some(
        (op) => op.controlId === b1.id && op.operationType === 'primary-opening',
      ),
    );
    assert.ok(
      mmZip.manifest.exported.some(
        (op) => op.controlId === b1.id && op.operationType === 'blind-recess',
      ),
    );
    assert.ok(mmZip.manifest.withheld.some((op) => op.controlId === b2.id));

    // Download unapplied-draft HTML schedule and confirm preview badge, unit, digest, and control-ID parity
    const schedPromise = page.waitForEvent('download');
    await dlg.locator('#dm-print-schedule').click();
    const schedDl = await schedPromise;
    assert.equal(schedDl.suggestedFilename(), 'machining-' + draftDigest + '-preview.html');
    const schedHtml = await readFile(required(await schedDl.path()), 'utf8');
    assert.ok(schedHtml.includes('UNAPPLIED PREVIEW'));
    assert.ok(schedHtml.includes('through-mm.dxf'));
    assert.ok(schedHtml.includes(b1.id) && schedHtml.includes(b2.id));
    assert.ok(schedHtml.includes('CAD origin:'));
    assert.ok(schedHtml.includes('Exported') && schedHtml.includes('Withheld'));

    // Trigger live thickness conflict on P1 Action 2 (snap-in PS-14-G on 0.75 in wood), verify DXF hold,
    // save to cabinet, and also verify the launcher #mc-deck-dxf button enforces the exact same hold
    await dlg.locator('#dm-control').selectOption(b2Key);
    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-g');
    await dlg.locator('#dm-use-hardware').click();
    assert.match(await dlg.locator('#dm-conflicts').innerText(), /mounting range/i);
    const heldZip = await downloadDeckZip(page, '#dm-export-dxf');
    assert.ok(
      heldZip.manifest.withheld.some(
        (op) => op.controlId === b2.id && op.reasonCode === 'conflict',
      ),
    );
    assert.ok(!heldZip.manifest.exported.some((op) => op.controlId === b2.id));
    await dlg.locator('#dm-apply').click();
    await dlg.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    await page.locator('#cab-machining').click();
    await page.locator('#mc-dialog').waitFor();
    const launcherHeld = await downloadDeckZip(page, '#mc-deck-dxf');
    assert.ok(
      launcherHeld.manifest.withheld.some(
        (op) => op.controlId === b2.id && op.reasonCode === 'conflict',
      ),
    );
    assert.ok(!launcherHeld.manifest.exported.some((op) => op.controlId === b2.id));

    // Reopen dialog from launcher, clear P1 Action 2 conflict so P1 Action 1 applies cleanly
    await page.locator('#mc-deck-edit').click();
    const dlgClean = page.locator('#deck-machining-dialog');
    await dlgClean.waitFor();
    await dlgClean.locator('#dm-control').selectOption(b2Key);
    await dlgClean.locator('#dm-hardware').selectOption('');
    await dlgClean.locator('#dm-use-hardware').click();
    await dlgClean.locator('#dm-apply').click();
    await dlgClean.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    const saved = await exportCabinet(page);
    assert.deepEqual(saved.players?.stations[1], p2, 'Sibling station P2 must stay untouched');
    assert.equal(saved.source, null);
    assert.equal(saved.mount, undefined);

    // Downstream: Artwork shows 1 verified cutout on deck
    await studioChoice(page, 'Artwork');
    await page.locator('#art-face').selectOption('deck');
    assert.equal(await page.locator('#art-page .art-cutout').count(), 1);

    // Downstream: Budget reconciles measured control hardware
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('#cost-scope').selectOption('cabinet');
    await page.locator('#cost-stage [data-item="station:' + b1.id + '"]').click();
    assert.match(await page.locator('#cost-panels').innerText(), /PS-14-DN/);

    // Downstream: Assembly Studio (exploded view + Stock & BOM verified opening) + Workshop Ready
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-assembly').click();
    const assembly = page.locator('#assembly-guide');
    await assembly.waitFor();
    await assembly.getByRole('button', { name: 'Explode', exact: true }).click();
    assert.equal(await assembly.getByRole('slider', { name: 'Separation' }).inputValue(), '100');
    await assembly.locator('#assembly-tab-stock').click();
    assert.match(await assembly.innerText(), /1\/16 verified/i);
    await page.keyboard.press('Escape');
    await assembly.waitFor({ state: 'detached' });

    await page.locator('#cab-ready').click();
    const ready = page.locator('#ready-dialog[open]');
    await ready.waitFor();
    await ready.getByRole('button', { name: 'Hardware', exact: true }).click();
    await ready.locator('#ready-hardware-count').waitFor();
    assert.match(await ready.innerText(), /Seimitsu PS-14-DN/);
    await page.locator('#ready-close').click();
    await ready.waitFor({ state: 'hidden' });

    // Two Undo steps restore baseline cabinet cleanly
    await page.locator('#cab-undo').click();
    await page.locator('#cab-undo').click();
    assert.deepEqual(await exportCabinet(page), base);
  }));

void test('All 3 detachable dock presets isolate Dock 1 and Dock 2 edits independently and preserve #722/#723 rounded corners at 500% zoom', () =>
  inStudio('desktop', async (page) => {
    for (const presetId of ['dock', 'dock-32', 'dock-43'] as const) {
      await loadPreset(page, presetId);
      const before = await exportCabinet(page);
      const beforeTargets = machiningTargets(before);
      assert.equal(beforeTargets.length, 2, presetId);

      // Edit Dock 1 (left stick) -> Dock 2 must remain byte-identical
      await page.locator('#cab-machining').click();
      await page.locator('#mc-dialog').waitFor();
      assert.equal(await page.locator('#mc-deck-edit').count(), 0, presetId + ' has no deck edit');
      await page.locator('#mc-panel-0').click();
      await page.locator('#machining-dialog').waitFor();
      await page.locator('#machining-diameter').fill('1.5');
      await page.locator('#machining-depth').fill('0.125');
      await page.locator('#machining-apply').click();
      await page.locator('#mc-confirm').click();
      await page.locator('#mc-dialog').waitFor({ state: 'detached' });

      const afterFirst = await exportCabinet(page);
      const firstTargets = machiningTargets(afterFirst);
      assert.notEqual(firstTargets[0]?.revision, beforeTargets[0]?.revision, presetId + ' dock 1');
      assert.deepEqual(firstTargets[1], beforeTargets[1], presetId + ' dock 2 untouched');

      // Edit Dock 2 (right stick) -> Dock 1 must remain byte-identical
      await page.locator('#cab-machining').click();
      await page.locator('#mc-dialog').waitFor();
      await page.locator('#mc-panel-1').click();
      await page.locator('#machining-dialog').waitFor();
      await page.locator('#machining-diameter').fill('1.6');
      await page.locator('#machining-depth').fill('0.1875');
      await page.locator('#machining-apply').click();
      await page.locator('#mc-confirm').click();
      await page.locator('#mc-dialog').waitFor({ state: 'detached' });

      const afterSecond = await exportCabinet(page);
      const secondTargets = machiningTargets(afterSecond);
      assert.deepEqual(secondTargets[0], firstTargets[0], presetId + ' dock 1 untouched');
      assert.notEqual(secondTargets[1]?.revision, firstTargets[1]?.revision, presetId + ' dock 2');
    }

    // Verify #722/#723 rounded corner propagation on Twin dock at 500% zoom
    await loadPreset(page, 'dock');
    await page.locator('#cab-outline-side').click();
    const outlineStage = page.locator('#outline-stage');
    await outlineStage.waitFor();
    for (const i of [5, 4, 3, 2]) {
      const corner = required(
        await outlineStage.locator('[data-anchor="' + i + '"]').boundingBox(),
      );
      await page.mouse.click(corner.x + corner.width / 2, corner.y + corner.height / 2);
      await page.locator('#outline-setback').fill('0.5');
      await page.locator('#outline-round').click();
    }
    await page.locator('#outline-apply').click();
    await page.locator('#outline-editor').waitFor({ state: 'hidden' });

    await chooseView(page, '3D');
    await cameraChoice(page, 'Left', true);
    const svg = page.locator('#cab-stage');
    await svg.press('ArrowRight');
    await svg.press('ArrowRight');
    await svg.press('ArrowDown');
    for (let i = 0; i < 8; i++) await page.locator('#cab-camera-in').click();
    assert.match((await svg.getAttribute('aria-label')) ?? '', /zoom 500%/);
    assert.ok((await svg.locator('[data-corner-closure="front"]').count()) > 1);
    assert.ok((await svg.locator('[data-corner-closure="deck"]').count()) > 1);
    assert.equal(await svg.locator('[data-mounted]').count(), 1);
    assert.ok(!/NaN|Infinity/.test(await svg.innerHTML()));
  }));

void test('Open pedestal with #709 floor stand & attached upright keeps deck machining and tablet (768x1024) layout clean', () =>
  inStudio('desktop', async (page) => {
    await resizeBeforeMenu(page, 768, 1024);
    await loadPreset(page, 'pedestal');

    // Activate #709 separate floor stand
    await page.locator('#cab-tab-cab-equipment').click();
    await page.locator('#eq-display-support').selectOption('floor');
    await page.locator('#eq-stand-dialog').waitFor();
    await page.locator('#eq-stand-example').click();
    await page.locator('#eq-stand-dialog').waitFor({ state: 'detached' });
    await page.locator('#cab-tab-cab-shape').click();

    const before = await exportCabinet(page);
    const p1 = required(before.players?.stations[0]);
    const btn = required(p1.controls.find((q) => q.kind === 'button'));

    const dlg = await openDeckDialog(page);
    await assertNoDialogOverflow(page, '#deck-machining-dialog', 'Tablet 768px');
    await checkAccessibility(page, 'Deck machining tablet 768px');

    await dlg.locator('#dm-control').selectOption(deckControlKey(p1.id, btn.id));
    await dlg.locator('#dm-hardware').selectOption('button:seimitsu-ps-14-gn');
    await dlg.locator('#dm-use-hardware').click();
    const zip = await downloadDeckZip(page, '#dm-export-dxf');
    assert.ok(zip.manifest.exported.some((op) => op.controlId === btn.id));
    await dlg.locator('#dm-apply').click();
    await dlg.waitFor({ state: 'detached' });
    await page.locator('#mc-dialog').waitFor({ state: 'detached' });

    // Switch to 3D and confirm stand + cabinet render cleanly
    await chooseView(page, '3D');
    assert.ok((await page.locator('#cab-stage [data-gear="stand"]').count()) >= 4);
    assert.ok(!/NaN|Infinity/.test(await page.locator('#cab-stage').innerHTML()));

    // Switch to attached upright and confirm player-deck machining stays preserved
    await page.locator('#cab-tab-cab-equipment').click();
    await page.locator('#eq-display-support').selectOption('attached');
    await page.locator('#eq-stand-dialog').waitFor();
    await page.locator('#eq-stand-confirm').click();
    await page.locator('#eq-stand-dialog').waitFor({ state: 'detached' });
    const afterAttached = await exportCabinet(page);
    assert.equal(afterAttached.equipment?.display?.stand?.arrangement, 'attached');
    assert.equal(
      afterAttached.players?.stations[0]?.controls.find((q) => q.id === btn.id)?.machining?.hardware
        ?.id,
      'seimitsu-ps-14-gn',
    );
  }));
