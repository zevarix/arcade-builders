import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { cabinetCodec, newCabinet, type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import { newAccessory } from './.build/editor/editor/accessory-model.mjs';
import { menu, studioChoice } from './tests/workspace.mts';
import { inStudio, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';

async function load(p: Page, doc: Cabinet) {
  await studioChoice(p, 'Cabinet');
  await p.locator('#cab-blank').press('Enter');
  await p.locator('#cab-front').waitFor();
  await p.locator('#cab-file').setInputFiles({
    name: 'project.json',
    mimeType: 'application/json',
    buffer: Buffer.from(await cabinetCodec.serialize(doc)),
  });
  await p.locator('#cab-confirm').press('Enter');
}

async function close(p: Page) {
  await p.keyboard.press('Escape');
  await p.locator('#cab-construction:focus').waitFor();
}

void test('preview framing on a legacy shell, apply once, undo the set and edit the restored rail and cleat', () =>
  inStudio('desktop', async (p) => {
    const original = await newCabinet(true);
    await load(p, original);
    const open = () => p.locator('#cab-construction').press('Enter');
    await open();
    await p.locator('#cut-wood-suggest').press('Enter');
    await p.selectOption('#cut-wood-panel', 'right');
    assert.match(await p.innerText('#cut-dimensions'), /Right side/);
    assert.ok(await p.isHidden('#cut-plan'));
    await p.keyboard.press('Escape');
    await p.locator('#cut-wood-suggest:focus').waitFor();
    await close(p);
    assert.deepEqual(await exportCabinet(p), original);
    await open();
    await p.click('#cut-wood-suggest');
    await p.locator('#cut-wood-adopt').press('Enter');
    await close(p);
    const framed = await exportCabinet(p);
    assert.ok(framed.woodworking?.length);
    assert.ok(framed.rails?.length);
    assert.ok(framed.construction?.operations.length);
    await menu(p, 'Edit', 'Undo');
    assert.deepEqual(await exportCabinet(p), original);
    await menu(p, 'Edit', 'Redo');
    assert.deepEqual(await exportCabinet(p), framed);
    await open();
    await p.click('#cut-rail-edit-0');
    await p.selectOption('#cut-rail-method', 'bolts');
    await p.fill('#cut-rail-quantity', '3');
    await p.fill('#cut-rail-note', 'Dry fit');
    await p.click('#cut-rail-apply');
    await p.click('#cut-edit-0');
    await p.selectOption('#cut-cleat-method', '');
    await p.click('#cut-apply');
    await p.click('#cut-wood-suggest');
    assert.equal(await p.locator('#cut-wood-adopt').count(), 0);
    await p.click('#cut-wood-cancel');
    await close(p);
    const edited = await exportCabinet(p);
    assert.deepEqual(edited.rails?.[0]?.attachment, {
      method: 'bolts',
      quantity: 3,
      note: 'Dry fit',
    });
    assert.equal(edited.construction?.operations[0]?.attachment, undefined);
    assert.deepEqual(edited.woodworking, framed.woodworking);
  }));

void test('touch and metric woodworking preview distinct endpoints, retain precision and reverse individual edits', () =>
  inStudio('phone', async (p) => {
    await load(p, await newCabinet(true));
    await studioChoice(p, 'Millimeters');
    await p.tap('#cab-construction');
    assert.ok(await p.isDisabled('#cut-wood-frame'));
    await p.tap('#cut-wood-suggest');
    await p.locator('#cut-wood-adopt').scrollIntoViewIfNeeded();
    assert.ok(await p.locator('#cut-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await p.tap('#cut-wood-cancel');
    await p.tap('#cut-wood-brace');
    await p.selectOption('#cut-wood-side', 'right');
    await p.fill('#cut-wood-y', '76.2');
    await p.fill('#cut-wood-z', '177.8');
    await p.fill('#cut-wood-endY', '76.2');
    await p.fill('#cut-wood-endZ', '177.8');
    await p.fill('#cut-wood-width', '25.4');
    await p.fill('#cut-wood-depth', '19.05');
    assert.match(await p.innerText('#cut-wood-result'), /distinct endpoints/);
    await p.fill('#cut-wood-endY', '152.4');
    await p.fill('#cut-wood-endZ', '279.4');
    await p.selectOption('#cut-wood-method', 'glue-screws');
    await p.fill('#cut-wood-quantity', '2');
    await p.fill('#cut-wood-note', 'N'.repeat(160));
    assert.match(await p.innerText('#cut-wood-result'), /127 mm/);
    assert.match(await p.innerText('#cut-dimensions'), /Right side/);
    await checkAccessibility(p, 'Woodworking · metric brace');
    await p.tap('#cut-wood-apply');
    assert.equal(await p.inputValue('#cut-panel'), 'right');
    assert.ok(await p.locator('#cut-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await p.tap('#cut-wood-edit-0');
    await p.fill('#cut-wood-width', '50.8');
    await p.keyboard.press('Escape');
    await p.locator('#cut-wood-edit-0:focus').waitFor();
    await p.tap('#cut-wood-block');
    for (const [key, value] of Object.entries({
      y: 38.1,
      z: 50.8,
      endY: 38.1,
      endZ: 127,
      width: 38.1,
      depth: 38.1,
    }))
      await p.fill('#cut-wood-' + key, String(value));
    await p.selectOption('#cut-wood-method', 'glue');
    await p.tap('#cut-wood-apply');
    await p.tap('#cut-wood-edit-1');
    await p.tap('#cut-wood-remove');
    await close(p);
    const doc = await exportCabinet(p);
    assert.equal(doc.woodworking?.length, 1);
    const brace = required(doc.woodworking?.[0]);
    assert.ok(brace.kind === 'brace' && brace.side === 'right');
    assert.equal(brace.width, 1);
    assert.ok(Math.abs(brace.depth - 0.75) < 1e-10);
    assert.equal(brace.attachment?.quantity, 2);
    await menu(p, 'Edit', 'Undo');
    const block = (await exportCabinet(p)).woodworking?.[1];
    assert.equal(block?.kind, 'block');
    assert.equal(block?.attachment?.quantity, 0);
  }));

void test('link a four-piece surround to a measured opening, edit the gap and save its escaped schedule', () =>
  inStudio('desktop', async (p) => {
    const panel = newAccessory('panel');
    panel.face = 'back';
    panel.mount = 'opening';
    panel.openingWidth = 8;
    panel.openingHeight = 12;
    panel.x = 19;
    panel.up = 16;
    await load(p, {
      ...(await newCabinet(true)),
      schemaVersion: 8,
      accessories: [panel],
      construction: { stock: { back: 0.75 }, operations: [] },
    });
    await p.click('#cab-construction');
    await p.click('#cut-wood-frame');
    assert.equal(await p.inputValue('#cut-wood-opening'), panel.id);
    assert.equal(await p.inputValue('#cut-wood-gap'), '0.25');
    await p.fill('#cut-wood-name', 'Service <trim>');
    await p.fill('#cut-wood-gap', '0.5');
    await p.fill('#cut-wood-width', '1.5');
    await p.fill('#cut-wood-depth', '0.75');
    await p.selectOption('#cut-wood-method', 'brackets');
    await p.fill('#cut-wood-quantity', '2');
    await p.fill('#cut-wood-note', 'Check <fit>');
    assert.match(await p.innerText('#cut-dimensions'), /Back/);
    assert.match(await p.innerText('#cut-wood-result'), /W1-H · 12 in/);
    await p.locator('#cut-wood-gap').press('Enter');
    assert.ok(await p.isDisabled('#cut-wood-frame'));
    await p.click('#cut-wood-edit-0');
    await p.fill('#cut-wood-gap', '1');
    await p.click('#cut-wood-apply');
    const download = p.waitForEvent('download');
    await p.click('#cut-plan');
    const html = await readFile(required(await (await download).path()), 'utf8');
    assert.match(html, /Service &lt;trim&gt;/);
    assert.match(html, /Check &lt;fit&gt;/);
    assert.match(html, /13 in × 1\.5 in × 0\.75 in/);
    for (const suffix of ['H', 'S', 'L', 'R']) assert.ok(html.includes('W1-' + suffix));
    await close(p);
    await p.locator('#cab-cutaway').press('Enter');
    await p.locator('#cab-stage [data-structural-member="W1-R"]').waitFor({ state: 'attached' });
    const frame = required((await exportCabinet(p)).woodworking?.[0]);
    assert.ok(frame.kind === 'frame' && frame.gap === 1 && frame.opening === panel.id);
  }));

void test('the worked example opens with editable framing and restores a preset member after undo', () =>
  inStudio('desktop', async (p) => {
    await studioChoice(p, 'Cabinet');
    await p.locator('#cab-example').press('Enter');
    const original = await exportCabinet(p);
    assert.ok(original.woodworking?.length);
    await p.click('#cab-construction');
    await p.click('#cut-wood-edit-0');
    await p.fill('#cut-wood-name', 'Edited preset piece');
    await p.click('#cut-wood-apply');
    await close(p);
    const edited = await exportCabinet(p);
    assert.deepEqual(edited.woodworking?.[0], {
      ...original.woodworking[0],
      label: 'Edited preset piece',
    });
    await menu(p, 'Edit', 'Undo');
    assert.deepEqual(await exportCabinet(p), original);
  }));
