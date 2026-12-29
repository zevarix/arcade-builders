import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import { exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { readStoredZip } from './tests/archive-reader.mts';
import { required } from './tests/tooling-helpers.mts';
import { cabinetCodec, newCabinet } from './.build/editor/editor/cabinet-model.mjs';
async function enter(phone: boolean, check: (p: Page) => Promise<void>) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...touchContext,
      viewport: phone ? { width: 320, height: 790 } : { width: 1360, height: 860 },
      colorScheme: phone ? 'dark' : 'light',
      reducedMotion: 'reduce',
    });
    const p = await context.newPage();
    p.setDefaultTimeout(13000);
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:' + address.port);
    await studioChoice(p, 'Cabinet');
    // Keep the original panel and downgrade checks on a pre-framing save.
    await p.locator('#cab-blank').press('Enter');
    await p.locator('#cab-front').waitFor();
    await p.locator('#cab-file').setInputFiles({
      name: 'unframed.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(await newCabinet(true))),
    });
    await p.locator('#cab-confirm').press('Enter');
    await p.locator('#cab-construction').press('Enter');
    await p.locator('#cut-dialog[open]').waitFor();
    await check(p);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
async function get(p: Page, id: string) {
  const pending = p.waitForEvent('download');
  await p.click(id);
  return readFile(required(await (await pending).path()));
}
void test('Joinery checks block unresolved DXF and restore operations, individual stock and history', () =>
  enter(false, async (p) => {
    await p.selectOption('#cut-panel', 'back');
    assert.ok(await p.isDisabled('#cut-cad'));
    await p.fill('#cut-stock', '0.625');
    await p.click('#cut-save-stock');
    await p.click('#cut-undo');
    assert.notEqual(await p.inputValue('#cut-stock'), '0.625');
    assert.ok(await p.isDisabled('#cut-undo'));
    await p.fill('#cut-stock', '0.625');
    await p.click('#cut-save-stock');
    await p.keyboard.press('Escape');
    await p.locator('#cab-construction').press('Enter');
    await p.selectOption('#cut-panel', 'back');
    await p.click('#cut-save-stock');
    assert.ok(await p.isDisabled('#cut-undo'));
    await p.click('#cut-new');
    assert.ok(await p.isDisabled('#cut-undo'));
    assert.match(await p.innerText('#cut-hint'), /flat-bottomed slot/);
    await p.fill('#cut-name', 'Speaker dado');
    await p.fill('#cut-depth', '0.625');
    await p.click('#cut-apply');
    assert.match(await p.innerText('#cut-status'), /through the stock/);
    assert.ok(await p.isDisabled('#cut-cad'));
    await p.click('#cut-edit-0');
    await p.fill('#cut-depth', '0.25');
    await p.click('#cut-apply');
    assert.ok(await p.isEnabled('#cut-cad'));
    const archive = readStoredZip(await get(p, '#cut-cad'));
    assert.match(required(archive.get('back-in.dxf')).toString(), /BLIND_0_25/);
    assert.match((await get(p, '#cut-plan')).toString(), /Speaker dado/);
    await p.keyboard.press('Escape');
    await p.locator('#cab-construction:focus').waitFor();
    const doc = await exportCabinet(p);
    assert.equal(doc.schemaVersion, 8);
    assert.equal(doc.construction?.operations[0]?.depth, 0.25);
    await menu(p, 'Edit', 'Undo');
    assert.equal((await exportCabinet(p)).construction?.operations[0]?.depth, 0.625);
    await p.locator('#cab-file').setInputFiles({
      name: 'build.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(doc)),
    });
    await p.locator('#cab-confirm').click();
    assert.deepEqual(await exportCabinet(p), doc);
    await p.click('#cab-blanks');
    await p
      .locator('#blank-editor')
      .getByText(/0\.625 in stock/)
      .first()
      .waitFor();
  }));
void test('Touch and keyboard panel setup previews a bracket and removes only the selected operation', () =>
  enter(true, async (p) => {
    await p.tap('#cut-new');
    await p.selectOption('#cut-kind', 'bracket');
    await p.fill('#cut-count', '3');
    await p.fill('#cut-pitch', '1');
    await p.selectOption('#cut-direction', 'along');
    assert.equal(await p.locator('#cut-preview circle').count(), 3);
    await checkAccessibility(p, 'Joinery · narrow bracket preview');
    await p.locator('#cut-positions').scrollIntoViewIfNeeded();
    await checkAccessibility(p, 'Joinery · positions and edge treatment');
    for (const id of ['cut-positions', 'cut-trim']) {
      const section = p.locator('#' + id);
      const summary = section.locator('summary');
      assert.ok((await summary.evaluate((node) => node.getBoundingClientRect().height)) >= 44);
      await summary.tap();
      assert.ok(await section.locator('p').first().isVisible());
      await summary.tap();
      assert.ok(await section.locator('p').first().isHidden());
    }
    assert.ok(await p.locator('#cut-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await p.tap('#cut-apply');
    await p.tap('#cut-new');
    await p.selectOption('#cut-kind', 'cleat');
    await p.fill('#cut-y', '10');
    await p.tap('#cut-apply');
    await p.tap('#cut-edit-0');
    await p.tap('#cut-remove');
    assert.equal(await p.locator('#cut-operations button').count(), 1);
    assert.match(await p.innerText('#cut-operations'), /Cleat/);
    await p.tap('#cut-new');
    await p.tap('#cut-cancel');
    await p.keyboard.press('Escape');
    assert.equal((await exportCabinet(p)).construction?.operations.length, 1);
  }));

void test('cross rail preview checks the other side and a saved member survives cutaway, undo and JSON', () =>
  enter(false, async (p) => {
    await p.selectOption('#cut-panel', 'right');
    await p.click('#cut-new');
    await p.selectOption('#cut-kind', 'cleat');
    await p.fill('#cut-name', 'Right ledger');
    await p.fill('#cut-y', '9');
    await p.click('#cut-apply');
    await p.selectOption('#cut-panel', 'left');
    await p.locator('#cut-rail-new').press('Enter');
    await p.fill('#cut-rail-name', 'Test <tie>');
    await p.fill('#cut-rail-y', '6');
    await p.fill('#cut-rail-z', '8');
    await p.fill('#cut-rail-depth', '1.5');
    await p.fill('#cut-rail-height', '3.5');
    assert.match(
      await p.innerText('#cut-rail-result'),
      /Right side · Check overlap with Right ledger/,
    );
    assert.ok(await p.isHidden('#cut-plan'));
    await p.fill('#cut-rail-z', '16');
    assert.doesNotMatch(await p.innerText('#cut-rail-result'), /overlap/);
    await p.locator('#cut-rail-z').press('Enter');
    await p.locator('#cut-rail-edit-0:focus').waitFor();
    assert.equal(await p.locator('#cut-preview rect').count(), 1);
    const html = (await get(p, '#cut-plan')).toString();
    assert.match(html, /37 in × 1.5 in × 3.5 in/);
    assert.match(html, /Test &lt;tie&gt;/);
    await p.keyboard.press('Escape');
    // Wait for the dialog's queued close handler to return keyboard focus.
    await p.locator('#cab-construction:focus').waitFor();
    await p.locator('#cab-cutaway').press('Enter');
    const supports = p.locator('#cab-stage [data-structural-member]');
    await supports.nth(1).waitFor({ state: 'attached' });
    assert.equal(await supports.count(), 2);
    const doc = await exportCabinet(p);
    assert.equal(doc.schemaVersion, 10);
    assert.equal(doc.rails?.[0]?.z, 16);
    await menu(p, 'Edit', 'Undo');
    const before = await exportCabinet(p);
    assert.equal(before.schemaVersion, 8);
    assert.deepEqual(before.construction, doc.construction);
    assert.equal(before.rails, undefined);
    await menu(p, 'Edit', 'Redo');
    assert.deepEqual(await exportCabinet(p), doc);
    await p.locator('#cab-file').setInputFiles({
      name: 'rails.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(doc)),
    });
    await p.locator('#cab-confirm').click();
    assert.deepEqual(await exportCabinet(p), doc);
  }));

void test('metric cross rail entry on touch preserves precision, focus and narrow layout', () =>
  enter(true, async (p) => {
    await p.keyboard.press('Escape');
    await studioChoice(p, 'Millimeters');
    await p.tap('#cab-construction');
    await p.tap('#cut-rail-new');
    await p.fill('#cut-rail-name', 'R'.repeat(64));
    await p.fill('#cut-rail-y', '152.4');
    await p.fill('#cut-rail-z', '203.2');
    await p.fill('#cut-rail-depth', '38.1');
    await p.fill('#cut-rail-height', '88.9');
    assert.match(await p.innerText('#cut-rail-result'), /939.8 mm/);
    await checkAccessibility(p, 'Structural members · narrow metric preview');
    await p.tap('#cut-rail-apply');
    assert.ok(await p.locator('#cut-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await p.tap('#cut-rail-edit-0');
    await p.fill('#cut-rail-depth', '9');
    await p.keyboard.press('Escape');
    await p.locator('#cut-rail-edit-0:focus').waitFor();
    assert.match(await p.innerText('#cut-rails'), /38.1 mm/);
    await p.setViewportSize({ width: 568, height: 320 });
    await p.tap('#cut-rail-edit-0');
    await p.fill('#cut-rail-name', 'Edited rail');
    await p.tap('#cut-rail-apply');
    assert.ok(await p.locator('#cut-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await p.keyboard.press('Escape');
    const doc = await exportCabinet(p);
    assert.equal(doc.rails?.[0]?.label, 'Edited rail');
    assert.ok(Math.abs(required(doc.rails?.[0]).depth - 1.5) < 1e-10);
    await p.tap('#cab-construction');
    await p.tap('#cut-rail-edit-0');
    await p.tap('#cut-rail-remove');
    await p.keyboard.press('Escape');
    assert.equal((await exportCabinet(p)).schemaVersion, 1);
  }));
