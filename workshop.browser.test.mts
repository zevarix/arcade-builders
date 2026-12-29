import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import {
  menu,
  studioChoice,
  chooseControl,
  tab,
  view,
  resizeBeforeMenu,
} from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { defaultDesign } from './.build/editor/model.mjs';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { costItems } from './.build/editor/editor/cost-items.mjs';
import { emptyArtwork, type ArtProject } from './.build/editor/editor/art-model.mjs';
import { wirePanels } from './.build/editor/editor/wire-model.mjs';
async function workshop(check: (p: Page) => Promise<void>) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const p = await (
      await browser.newContext({
        hasTouch: true,
        viewport: { width: 1360, height: 880 },
        reducedMotion: 'reduce',
      })
    ).newPage();
    p.setDefaultTimeout(10000);
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:' + address.port);
    await check(p);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
async function saveCabinet(p: Page) {
  const pending = p.waitForEvent('download');
  await menu(p, 'File', 'Export cabinet JSON');
  return cabinetCodec.parse(await readFile(required(await (await pending).path()), 'utf8'));
}
void test('Workshop sheet preview, kerf changes, mobile print and specialty deck round trip', () =>
  workshop(async (p) => {
    await studioChoice(p, 'Cabinet');
    await p.selectOption('#cab-starter', 'wide');
    await p.click('#cab-example');
    const original = await saveCabinet(p);
    await p.press('#cab-blanks', 'Enter');
    const dialog = p.locator('#blank-editor');
    await dialog.waitFor();
    await p.fill('#blank-cross', '0.75');
    await p.fill('#blank-kerf', '-1');
    assert.ok(await p.isDisabled('#blank-print'));
    await p.fill('#blank-kerf', '0.1');
    await resizeBeforeMenu(p, 390, 844);
    await p.tap('#blank-rotate');
    assert.ok((await dialog.locator('svg[role="img"]').count()) >= 2);
    const body = dialog.locator('.dialog-body');
    assert.ok(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await resizeBeforeMenu(p, 320, 690);
    assert.ok(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await resizeBeforeMenu(p, 390, 844);
    assert.match(await dialog.getByRole('status').innerText(), /Area-first layout/);
    assert.ok(
      await dialog
        .getByText(/Blank yield/)
        .first()
        .isVisible(),
    );
    const saved = dialog.locator('details').filter({ hasText: 'Possible offcuts' }).first();
    await saved.locator('summary').tap();
    assert.match(
      await saved.locator('li').first().innerText(),
      /R1 · .* in × .* in · .* in \/ .* in/,
    );
    await checkAccessibility(p, 'Sheet layout');
    const file = p.waitForEvent('download');
    await p.tap('#blank-print');
    const html = await readFile(required(await (await file).path()), 'utf8');
    assert.match(html, /Blank schedule/);
    assert.match(html, /Possible offcuts/);
    assert.match(html, /Blank yield/);
    assert.match(html, /Area-first layout/);
    assert.match(html, /kerf 0.1 in/);
    assert.match(html, /90° turns allowed/);
    assert.doesNotMatch(html, /<script/);
    await p.keyboard.press('Escape');
    await resizeBeforeMenu(p, 1360, 880);
    assert.deepEqual(await saveCabinet(p), original);
    await p.click('#cab-show-players');
    for (const [key, count] of [
      ['twin2', 2],
      ['race3', 3],
    ] as const) {
      await p.selectOption('#st-preset', key);
      await p.press('#st-apply', 'Enter');
      await p.click('#cab-confirm');
      const c = await saveCabinet(p);
      assert.equal(c.players?.stations.length, count);
      assert.deepEqual(c.shell, original.shell);
      assert.deepEqual(c.equipment, original.equipment);
      assert.deepEqual(c.mount, original.mount);
      const project: ArtProject = {
        version: 1,
        cabinet: c,
        design: defaultDesign(),
        artwork: emptyArtwork(),
      };
      const cost = costItems(project, 'cabinet').filter((x) => x.id.startsWith('station:'));
      assert.equal(cost.length, count * (key === 'race3' ? 4 : 3));
      const targets = required(wirePanels(project).find((t) => t.id === 'players:' + c.id)).targets;
      assert.equal(
        targets.filter((t) => t.kind === 'signal').length,
        count * (key === 'race3' ? 3 : 9),
      );
      if (key === 'race3') assert.equal(targets.filter((t) => t.kind === 'external').length, count);
      await menu(p, 'Edit', 'Undo');
      assert.deepEqual(await saveCabinet(p), original);
    }
  }));
void test('Private sample JSON round trip rejects foreign files and preserves the reference dialog', () =>
  workshop(async (p) => {
    await view(p, '2d');
    await p.locator('.component').first().waitFor();
    await chooseControl(p, 'coin');
    await tab(p, 'selected');
    await p.click('#hardware-choose');
    await p.press('#hardware-compare', 'Enter');
    const d = p.locator('#sample-editor');
    await d.waitFor();
    await p.fill('#sample-id', 'R1');
    await p.fill('#sample-instrument', 'Caliper');
    await p.fill('#sample-resolution', '0.01');
    await p.fill('#sample-reading', '28.575');
    assert.match(await d.innerText(), /0.575 mm above/);
    await d.getByText('Installation record', { exact: true }).click();
    await p.selectOption('#sample-outcome', 'Interference');
    assert.ok(await p.isDisabled('#sample-save'));
    const setup = {
      date: '2026-12-28',
      revision: 'fixture only',
      planes: 'test opening',
      retainer: 'test washer',
      stack: '19 mm test coupon',
      connector: 'mock plug',
      bend: 'blocked at rail',
      motion: 'plug cannot clear rail',
    };
    for (const [key, value] of Object.entries(setup)) await p.fill('#sample-' + key, value);
    await p.selectOption('#sample-outcome', 'Interference');
    assert.ok(await p.isEnabled('#sample-save'));
    await resizeBeforeMenu(p, 320, 812);
    await checkAccessibility(p, 'Sample comparison');
    assert.ok(await d.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    const file = p.waitForEvent('download');
    await p.tap('#sample-save');
    const good = await readFile(required(await (await file).path()));
    await p.selectOption('#sample-part', 'baolian');
    assert.equal(await p.inputValue('#sample-reading'), '');
    const load = async (buffer: Buffer) =>
      p.setInputFiles('#sample-file', {
        name: 'sample.json',
        mimeType: 'application/json',
        buffer,
      });
    await load(good);
    await d.getByText('Ready', { exact: true }).waitFor();
    assert.equal(await p.inputValue('#sample-reading'), '28.575');
    assert.equal(await p.inputValue('#sample-outcome'), 'Interference');
    for (const [key, value] of Object.entries(setup))
      assert.equal(await p.inputValue('#sample-' + key), value);
    await load(Buffer.from('{"version":2}'));
    await d.getByText(/Could not open/).waitFor();
    assert.equal(await p.inputValue('#sample-id'), 'R1');
    assert.equal(await p.inputValue('#sample-bend'), setup.bend);
    await p.fill('#sample-stack', 'New stock');
    assert.equal(await p.inputValue('#sample-outcome'), 'Pending');
    p.once('dialog', (d) => void d.accept());
    await load(
      Buffer.from(
        JSON.stringify({
          kind: 'arcade-builders-sample',
          version: 1,
          part: 'spintrak',
          sample: 'Knob',
          instrument: 'Caliper',
          resolution: 0.01,
          measured: 42,
          notes: '',
        }),
      ),
    );
    await d.getByText('Ready', { exact: true }).waitFor();
    assert.equal(await p.inputValue('#sample-outcome'), 'Pending');
    for (const key of Object.keys(setup)) assert.equal(await p.inputValue('#sample-' + key), '');
    assert.match(await d.innerText(), /No direct comparison/);
    await p.keyboard.press('Escape');
    await d.waitFor({ state: 'detached' });
    assert.ok(await p.isVisible('#hardware-dialog'));
  }));
