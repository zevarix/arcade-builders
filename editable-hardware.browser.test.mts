import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { applyButtonProfile } from './.build/editor/hardware/button-profiles.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { component, parseDesign, required } from './tests/tooling-helpers.mts';
import {
  chooseControl,
  menu,
  resizeBeforeMenu,
  studioChoice,
  tab,
  view,
} from './tests/workspace.mts';

type Fresh = (width?: number) => Promise<Page>;
async function session(run: (page: Page, fresh: Fresh) => Promise<void>) {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  try {
    const errors: string[] = [];
    const fresh = async (width = 1360) => {
      const context = await browser.newContext({
        hasTouch: true,
        reducedMotion: 'reduce',
        viewport: { width, height: 880 },
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (err) => errors.push(err.message));
      await page.goto(origin);
      await page.locator('#studio-subject').waitFor();
      return page;
    };
    await run(await fresh(), fresh);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

async function snapshot(page: Page, command = 'Save JSON') {
  const download = page.waitForEvent('download');
  await menu(page, 'File', command);
  return readFile(required(await (await download).path()), 'utf8');
}
const cabinetCopy = (page: Page) => snapshot(page, 'Export cabinet JSON');
const file = (json: string) => ({
  name: 'copy.json',
  mimeType: 'application/json',
  buffer: Buffer.from(json),
});
async function change(page: Page, id: string, value: string) {
  const field = page.locator('#' + id);
  await field.fill(value);
  await field.press('Tab');
}

void test('both Monster sizes keep published dimensions apart from edited shells after replacement and import', () =>
  session(async (page, fresh) => {
    const cab = (id: string) => page.locator('#cab-' + id);
    const ref = (id: string) => page.locator('#heritage-' + id);
    await studioChoice(page, 'Cabinet');
    await cab('example').press('Enter');
    await cab('width').waitFor();
    for (const [id, form, width, depth, height] of [
      ['monster-four', 'wide', 48, 41, 71],
      ['monster-bartop', 'bartop', 22, 22, 24.25],
    ] as const) {
      const before = await cabinetCopy(page);
      await cab('references').click();
      await ref('choice').selectOption(id);
      await resizeBeforeMenu(page, 390, 844);
      await ref('preview').tap();
      assert.equal(await ref('width').inputValue(), String(width));
      assert.equal(await ref('height').inputValue(), String(height));
      await ref('width').fill(String(width - 1.25));
      await ref('height').fill(String(height - 0.5));
      assert.ok(await ref('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth));
      await ref('apply').tap();
      await ref('dialog').waitFor({ state: 'detached' });
      await resizeBeforeMenu(page, 1360, 880);
      const applied = await cabinetCopy(page);
      const c = await cabinetCodec.parse(applied);
      assert.equal(c.form?.kind, form);
      assert.equal(c.shell.width, width - 1.25);
      assert.equal(c.shell.height, height - 0.5);
      assert.equal(c.shell.base, null);
      const evidence = required(c.review).source;
      assert.ok(evidence.includes([width, depth, height].join(' × ') + ' in outside'));
      assert.match(evidence, /Monster Arcades · unverified/);
      await cab('undo').click();
      assert.equal(await cabinetCopy(page), before);
      await cab('redo').click();
      assert.equal(await cabinetCopy(page), applied);
      await change(page, 'cab-base', '18');
      const edited = await cabinetCopy(page);
      const draft = await cabinetCodec.parse(edited);
      assert.equal(draft.shell.base, 18);
      assert.equal(draft.review?.source, evidence);
      await cab('references').click();
      await ref('choice').selectOption(id);
      await ref('preview').press('Enter');
      assert.equal(await ref('width').inputValue(), String(width));
      assert.match(await ref('impact').innerText(), /Unsaved changes/);
      await ref('cancel').click();
      assert.equal(await cabinetCopy(page), edited);
      await cab('save').click();
      await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
      await page.reload();
      await studioChoice(page, 'Cabinet');
      await cab('base').waitFor();
      assert.equal(await cabinetCopy(page), edited);
      const other = await fresh();
      await studioChoice(other, 'Cabinet');
      await other.locator('#cab-blank').click();
      await other.locator('#cab-base').waitFor();
      await other.context().setOffline(true);
      await other.locator('#cab-file').setInputFiles(file(edited));
      await other.locator('#cab-confirm').press('Enter');
      assert.equal(await cabinetCopy(other), edited);
      await other.context().close();
    }
  }));

async function board(page: Page, id: string) {
  await menu(page, 'Arrange', 'Console presets');
  const dialog = page.locator('#console-preset-dialog');
  await page.locator('#console-mode').selectOption('osc');
  await page.locator('#osc-board').selectOption(id);
  await dialog.locator('[data-preset-impact]').filter({ hasText: 'Replaces' }).waitFor();
  return dialog;
}
async function restore(fresh: Fresh, text: string) {
  const page = await fresh(390);
  await view(page, '2d');
  await page.locator('.component').first().waitFor();
  await page.context().setOffline(true);
  await page.locator('#file').setInputFiles(file(text));
  await page.locator('#undo:enabled').waitFor({ state: 'attached' });
  return page;
}

void test('MIXUP keeps edited membership, moved controls, omitted openings and PCB drift after fresh import', () =>
  session(async (page, fresh) => {
    await view(page, '2d');
    const apply = async () => {
      await page.locator('#console-apply').press('Enter');
      await page.locator('#console-preset-dialog').waitFor({ state: 'detached' });
    };
    await board(page, 'open-core0-mixup');
    await apply();
    const source = parseDesign(await snapshot(page));
    assert.equal(source.boardReference?.id, 'open-core0-mixup');
    assert.deepEqual(
      source.parts.filter((p) => p.hole === null).map((p) => p.id),
      ['left', 'down', 'up', 'right'],
    );
    await tab(page, 'groups');
    await page.locator('#group-list').selectOption('osc-actions');
    await change(page, 'group-name', 'Custom actions');
    await page.locator('#group-members input[data-part-id="k4"]').uncheck();
    await chooseControl(page, 'p1');
    await tab(page, 'selected');
    await change(page, 'part-x', '5.2');
    const text = await snapshot(page);
    const edited = parseDesign(text);
    assert.deepEqual(edited.boardReference, source.boardReference);
    assert.deepEqual(
      edited.groups,
      source.groups.map((g) =>
        g.id === 'osc-actions'
          ? { ...g, label: 'Custom actions', members: g.members.filter((id) => id !== 'k4') }
          : g,
      ),
    );
    const moved = required(edited.groups.find((g) => g.id === 'osc-actions')).members;
    const dx = 5.2 - component(source, 'p1').x;
    for (const p of source.parts) {
      const after = component(edited, p.id);
      assert.deepEqual({ ...after, x: p.x }, p);
      assert.ok(Math.abs(after.x - p.x - (moved.includes(p.id) ? dx : 0)) < 1e-8, p.id);
    }
    const drift = /Fixed PCB alignment broken for Open_Core0 MIXUP/;
    assert.match(await page.locator('#warnings').innerText(), drift);
    const preview = await board(page, 'flatbox-rev5');
    assert.match(await preview.locator('[data-preset-impact]').innerText(), /Open_Core0 MIXUP/);
    await preview.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(parseDesign(await snapshot(page)), edited);
    await board(page, 'flatbox-rev5');
    await apply();
    const replacement = parseDesign(await snapshot(page));
    assert.equal(replacement.boardReference?.id, 'flatbox-rev5');
    await page.locator('#undo').click();
    assert.deepEqual(parseDesign(await snapshot(page)), edited);
    await page.locator('#redo').click();
    assert.deepEqual(parseDesign(await snapshot(page)), replacement);
    await page.locator('#undo').click();
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(parseDesign(await snapshot(page)), edited);
    const copy = await restore(fresh, text);
    await copy.locator('#warnings').filter({ hasText: drift }).waitFor({ state: 'attached' });
    assert.deepEqual(parseDesign(await snapshot(copy)), edited);
    await chooseControl(copy, 'left');
    await tab(copy, 'selected');
    assert.equal(await copy.locator('#part-hole').inputValue(), '');
    assert.equal(await copy.locator('#part-hole').getAttribute('placeholder'), 'Unknown');
  }));

const printed = [
  ['b1', 'osc-osbmx-v2-30'],
  ['b2', 'osc-osblp-v2-24'],
  ['b3', 'osc-osblp-v2-30'],
  ['b4', 'osc-osbhe-v2-24'],
  ['b5', 'osc-osbhe-v2-30'],
  ['b6', 'osc-osblp-v2-sitong-30'],
  ['coin', 'osc-osbmx-v2-24'],
  ['start', 'osc-osblp-v2-sitong-24'],
] as const;
async function selectButton(page: Page, part: string) {
  await chooseControl(page, part);
  await tab(page, 'selected');
}
async function buttonPreview(page: Page, id: string) {
  await page.locator('#hardware-choose').click();
  await page.locator('#hardware-profile').selectOption(id);
  assert.match(await page.locator('#hardware-hole-preview').innerText(), /retained/);
  assert.match(
    await page.locator('#hardware-evidence').innerText(),
    /printed .* purchased parts per button/,
  );
  assert.ok(
    await page.locator('#hardware-dialog').evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
  );
}
async function applyButton(page: Page) {
  await page.locator('#hardware-apply').press('Enter');
  await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });
}

void test('printable buttons keep test bores and evidence through custom edits and thin nut swaps after import', () =>
  session(async (page, fresh) => {
    await view(page, '2d');
    for (const [part, id] of printed) {
      await selectButton(page, part);
      if (id.endsWith('-24')) await change(page, 'part-hole', '0.9');
      await buttonPreview(page, id);
      await applyButton(page);
    }
    const standard = parseDesign(await snapshot(page));
    for (const [part, id] of printed) {
      const p = component(standard, part);
      assert.equal(p.hardwareProfileId, id);
      assert.equal(p.hole, id.endsWith('-24') ? 0.9 : 1.125);
    }
    await selectButton(page, 'b3');
    await change(page, 'part-diameter', '1.42');
    assert.match(await page.locator('#hardware-current').innerText(), /Custom dimensions/);
    const text = await snapshot(page);
    const edited = parseDesign(text);
    assert.deepEqual(
      edited.parts,
      standard.parts.map((p) => (p.id === 'b3' ? { ...p, diameter: 1.42 } : p)),
    );
    await page.reload();
    await page.locator('.component').first().waitFor();
    assert.deepEqual(parseDesign(await snapshot(page)), edited);
    const copy = await restore(fresh, text);
    await selectButton(copy, 'b3');
    assert.match(await copy.locator('#hardware-notes').innerText(), /Saved dimensions differ/);
    assert.deepEqual(parseDesign(await snapshot(copy)), edited);
    // The chooser loads a local module on first use. Reconnect after proving offline import.
    await copy.context().setOffline(false);
    await buttonPreview(copy, 'osc-osblp-v2-30-thin');
    await copy
      .locator('#hardware-dialog')
      .getByRole('button', { name: 'Cancel', exact: true })
      .tap();
    assert.deepEqual(parseDesign(await snapshot(copy)), edited);
    let expected = edited;
    for (const [part, id] of printed) {
      if (id.includes('sitong')) continue;
      const thin = id + '-thin';
      await selectButton(copy, part);
      await buttonPreview(copy, thin);
      await applyButton(copy);
      const before = expected;
      expected = applyButtonProfile(before, part, thin);
      assert.equal(component(expected, part).hole, component(edited, part).hole);
      assert.deepEqual(parseDesign(await snapshot(copy)), expected);
      if (part === 'b3') {
        assert.doesNotMatch(
          await copy.locator('#hardware-current').innerText(),
          /Custom dimensions/,
        );
        await copy.locator('#undo').click();
        assert.deepEqual(parseDesign(await snapshot(copy)), before);
        await copy.locator('#redo').click();
        assert.deepEqual(parseDesign(await snapshot(copy)), expected);
      }
    }
    const finalCopy = await restore(fresh, await snapshot(copy));
    assert.deepEqual(parseDesign(await snapshot(finalCopy)), expected);
  }));
