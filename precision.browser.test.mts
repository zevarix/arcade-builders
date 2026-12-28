import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import {
  chooseControl,
  menu,
  tab,
  studioChoice,
  resizeBeforeMenu,
  view,
} from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { applyButtonProfile } from './.build/editor/hardware/button-profiles.mjs';
import { dxfExample } from './tests/dxf-fixture.mts';

async function run(check: (p: Page) => Promise<void>, example = dxfExample()) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      acceptDownloads: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage(),
      errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    context.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#studio-subject').waitFor();
    const design = JSON.stringify(example);
    await page.locator('#file').setInputFiles({
      name: 'asymmetric.json',
      mimeType: 'application/json',
      buffer: Buffer.from(design),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const stored = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v11'));
    const before = await stored();
    assert.ok(before);
    await check(page);
    assert.deepEqual(errors, []);
    assert.equal(await stored(), before);
  } finally {
    await browser.close();
    server.close();
  }
}

void test('An offset pocket distinguishes flat and rotated outlines, rejects crossing edges and cancels cleanly', () =>
  run(async (p) => {
    await chooseControl(p, 'a');
    await tab(p, 'selected');
    await p.click('#recess-edit');
    await p.click('#recess-dialog summary');
    const feedback = () => p.locator('#recess-feedback').innerText();
    await p.selectOption('#retainer-kind', 'rectangle');
    const angle = p.getByRole('spinbutton', { name: 'Clockwise angle (°)', exact: true });
    await angle.waitFor();
    await p.fill('#retainer-width', '1.22');
    await p.fill('#retainer-height', '1.22');
    assert.match(await feedback(), /crosses the pocket wall/);
    const layers = p.locator('#retainer-layers'),
      span = p.locator('#retainer-span');
    await layers.fill('0.1875');
    await span.check();
    assert.match(await feedback(), /Layer comparison withheld/);
    await p.fill('#retainer-angle', '45');
    assert.ok(!(await span.isChecked()));
    await span.check();
    assert.match(await feedback(), /Local stack 0.6875 in/);
    assert.match(await feedback(), /Allowable stack unverified/);
    assert.doesNotMatch(await feedback(), /Projected area/);
    const face = p.locator('#recess-dialog').getByLabel('Flat face inner diameter');
    await face.fill('1.15');
    await span.check();
    assert.match(
      await feedback(),
      /Minimum bearing width 0.035 in.*0.4497 in².*Actual contact is unverified.*Local stack/,
    );
    await p.locator('#retainer-plan circle[r="0.575"][stroke-dasharray]').waitFor();
    await face.fill('1.12498');
    assert.match(
      await feedback(),
      /Face overhangs the opening by <0.0001 in.*Layer comparison withheld/,
    );
    await face.fill('1');
    assert.match(
      await feedback(),
      /bearing width 0.0475 in.*0.4944 in².*overhangs the opening by 0.0625 in.*Layer comparison withheld/,
    );
    await face.fill('1.22');
    assert.match(await feedback(), /Face area withheld.*Layer comparison withheld/);
    assert.doesNotMatch(await feedback(), /Projected area|Local stack/);
    await face.fill('1.15');
    await angle.fill('0');
    assert.match(await feedback(), /Face area withheld.*Layer comparison withheld/);
    await angle.fill('45');
    await p.selectOption('#retainer-kind', 'round');
    assert.ok(await face.isHidden());
    assert.doesNotMatch(await feedback(), /Projected area/);
    await p.selectOption('#retainer-kind', 'rectangle');
    await face.fill('');
    await span.uncheck();
    assert.match(await feedback(), /Layer comparison withheld/);
    assert.doesNotMatch(await feedback(), /Local stack/);
    await layers.fill('-1');
    assert.ok(await p.locator('#recess-apply').isDisabled());
    await layers.fill('');
    assert.match(await feedback(), /Minimum wall gap/);
    await p.selectOption('#retainer-kind', 'hex');
    await p.fill('#retainer-flats', '1.2');
    await p.setViewportSize({ width: 360, height: 820 });
    await p.selectOption('#retainer-kind', 'custom');
    await p.fill('#retainer-corners', '0 0\n1 1\n0 1\n1 0');
    assert.match(await feedback(), /cross/);
    assert.ok(await p.locator('#recess-apply').isDisabled());
    await p.fill('#retainer-corners', '-.61 -.61\n.61 -.61\n.61 .61\n-.61 .61');
    await face.fill('1.15');
    assert.match(await feedback(), /0.4497 in²/);
    await p.locator('#retainer-plan polygon').waitFor();
    assert.ok(await p.locator('#recess-apply').isEnabled());
    await checkAccessibility(p, 'Measured contact on mobile');
    await p.locator('#recess-dialog').getByRole('button', { name: 'Cancel' }).tap();
    await p.locator('#recess-dialog details').waitFor({ state: 'detached' });
    await resizeBeforeMenu(p, 1360, 880);
    await studioChoice(p, 'Millimeters');
    await tab(p, 'selected');
    await p.click('#recess-edit');
    await p.click('#recess-dialog summary');
    await p.selectOption('#retainer-kind', 'rectangle');
    await angle.waitFor();
    await p.getByRole('spinbutton', { name: 'Contact width (mm)', exact: true }).fill('30.988');
    await p.fill('#retainer-height', '30.988');
    await angle.fill('45');
    assert.equal(await face.inputValue(), '');
    await face.fill('29.21');
    assert.match(await feedback(), /bearing width 0.889 mm.*290.1355 mm²/);
    assert.equal(await layers.inputValue(), '');
    assert.ok(!(await span.isChecked()));
    await layers.fill('4.7625');
    await span.check();
    assert.match(await feedback(), /Local stack 17.46[23]\d* mm/);
    assert.match(await feedback(), /Minimum wall gap/);
    await p.keyboard.press('Escape');
    await p.locator('#recess-dialog details').waitFor({ state: 'detached' });
  }));

void test('A measured ring withholds the stack for incomplete, overhanging and wall-conflicting faces', () =>
  run(async (p) => {
    await chooseControl(p, 'a');
    await tab(p, 'selected');
    const box = p.locator('#recess-dialog'),
      feedback = () => p.locator('#recess-feedback').innerText();
    for (const metric of [false, true]) {
      if (metric) {
        await studioChoice(p, 'Millimeters');
        await tab(p, 'selected');
      }
      await p.click('#recess-edit');
      await box.locator('summary').press('Enter');
      await p.selectOption('#retainer-kind', 'ring');
      const size = box.getByLabel('Retainer diameter'),
        inner = box.getByLabel('Ring inner diameter'),
        outer = box.getByLabel('Ring outer diameter');
      assert.equal(await size.inputValue(), '');
      await size.fill(metric ? '38.1' : '1.5');
      await outer.fill(metric ? '35.56' : '1.4');
      await box.locator('#retainer-layers').fill(metric ? '4.7625' : '0.1875');
      await box.locator('#retainer-span').check();
      assert.match(await feedback(), /Ring area withheld.*Layer comparison withheld/);
      await inner.fill(metric ? '30.48' : '1.2');
      await box.locator('#retainer-span').check();
      assert.match(
        await feedback(),
        metric
          ? /bearing width 2.54 mm.*263.4879 mm².*Local stack/
          : /bearing width 0.1 in.*0.4084 in².*Local stack/,
      );
      if (metric) await resizeBeforeMenu(p, 360, 800);
      await inner.fill(metric ? '28.57498' : '1.12498');
      assert.match(
        await feedback(),
        /Ring overhangs the opening by <0.0001.*Layer comparison withheld/,
      );
      await inner.fill(metric ? '25.4' : '1');
      assert.match(await feedback(), /Ring overhangs.*Layer comparison withheld/);
      await outer.fill(metric ? '27.94' : '1.1');
      assert.match(await feedback(), /no measurable overlap/);
      await size.fill(metric ? '50.8' : '2');
      assert.match(await feedback(), /touches or crosses.*Ring area withheld/);
      assert.doesNotMatch(await feedback(), /Projected area on the floor/);
      await checkAccessibility(p, 'Measured contact ring');
      await p.keyboard.press('Escape');
      await box.locator('details').waitFor({ state: 'detached' });
    }
  }));

void test('Panel pockets compare cutter reach, tip and corner in metric without changing the saved plan', () =>
  run(async (p) => {
    await studioChoice(p, 'Millimeters');
    await view(p, 'clearance');
    await tab(p, 'panel');
    await p.click('#panel-pockets');
    const box = p.locator('#panel-pocket-dialog');
    const choose = box.locator('#panel-pocket-select');
    await choose.selectOption('pocket-b');
    await box.locator('summary').press('Enter');
    const diameter = box.getByLabel('Cutter diameter (mm)'),
      reach = box.getByLabel('Usable reach (mm)'),
      tip = box.getByLabel('Tip projection (mm)'),
      feedback = () => box.locator('#panel-pocket-feedback').innerText();
    await diameter.fill('19.05');
    await reach.fill('5.08');
    await tip.fill('12.7');
    assert.match(
      await feedback(),
      /Panel edge gap 76.2 mm.*corner radius by 3.175 mm.*short by 1.27 mm.*reaches or passes/,
    );
    await resizeBeforeMenu(p, 360, 800);
    await diameter.fill('12.70002');
    assert.match(await feedback(), /corner radius by <0.0001 mm/);
    await diameter.fill('9.525');
    await reach.fill('9.525');
    await tip.fill('3.175');
    assert.match(
      await feedback(),
      /radius difference 1.5875 mm.*Spare reach 3.175 mm.*planned depth 9.525 mm/,
    );
    await p.fill('#panel-pocket-x', '0');
    assert.match(await feedback(), /No clear panel edge gap.*withheld/);
    assert.doesNotMatch(await feedback(), /Spare reach/);
    await p.fill('#panel-pocket-x', '257.175');
    assert.match(await feedback(), /Spare reach/);
    assert.ok(
      await box.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await checkAccessibility(p, 'Panel cutter check on a phone');
    await tip.fill('-1');
    assert.ok(await box.locator('#panel-pocket-apply').isDisabled());
    await choose.selectOption('');
    await choose.selectOption('pocket-b');
    assert.ok(await box.locator('#panel-pocket-apply').isEnabled());
    assert.equal(await diameter.inputValue(), '');
    assert.equal(await reach.inputValue(), '');
    assert.equal(await tip.inputValue(), '');
    await p.keyboard.press('Escape');
    await box.locator('details').waitFor({ state: 'detached' });
  }));

void test('the documented button limit applies to the confirmed local stack without changing the portable design', () =>
  run(
    async (p) => {
      await chooseControl(p, 'a');
      await tab(p, 'selected');
      await p.click('#recess-edit');
      await p.click('#recess-dialog summary');
      await p.fill('#recess-depth', '0.6');
      await p.getByRole('spinbutton', { name: 'Retainer diameter (in)', exact: true }).fill('1.4');
      await p.fill('#retainer-layers', '0.025');
      await p.locator('#retainer-span').check();
      const feedback = p.locator('#recess-feedback');
      assert.match(await feedback.innerText(), /4.445 mm is within the documented range/);
      await p.fill('#retainer-layers', '0.1');
      await p.locator('#retainer-span').check();
      assert.match(await feedback.innerText(), /6.35 mm is outside the documented/);
      await p.keyboard.press('Escape');
      await p.locator('#recess-dialog details').waitFor({ state: 'detached' });
    },
    applyButtonProfile(dxfExample(), 'a', 'qanba-gravity-ks-30'),
  ));

async function download(p: Page, selector: string) {
  const ready = p.waitForEvent('download');
  await p.click(selector);
  const path = await (await ready).path();
  assert.ok(path);
  return readFile(path, 'utf8');
}
void test('Private CAD inspection compares actual coordinates, protects edits and restores a matching record offline', () =>
  run(async (p) => {
    await menu(p, 'Export', 'CAD DXF');
    await p.selectOption('#dxf-units', 'mm');
    await p.locator('#dxf-inspect').press('Enter');
    const rec = p.locator('#cad-inspection'),
      status = rec.locator('[role="status"]');
    await rec.waitFor();
    await p.fill('#inspection-consumer', 'Workshop <sample>');
    await p.fill('#inspection-tolerance', '0.1000000000001');
    assert.match(
      await rec.locator('.layout-feedback[role="status"]').innerText(),
      /12 decimal places/,
    );
    await p.fill('#inspection-tolerance', '0.1');
    await p.selectOption('#inspection-contour', '1');
    await p.fill('#inspection-value-0', '76.2');
    await p.fill('#inspection-value-1', '101.6');
    assert.match(await p.locator('#inspection-result-0').innerText(), /Within tolerance/);
    assert.match(await p.locator('#inspection-result-1').innerText(), /Outside tolerance/);
    await p.selectOption('#inspection-contour', '6');
    assert.match(await rec.innerText(), /Scheduled blind depth/);
    await p.setViewportSize({ width: 375, height: 820 });
    await checkAccessibility(p, 'CAD inspection narrow');
    assert.ok(
      await rec.locator('.dialog-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.context().setOffline(true);
    const json = await download(p, '#inspection-save'),
      html = await download(p, '#inspection-print');
    assert.match(html, /Workshop &lt;sample&gt;/);
    assert.match(html, /Outside tolerance/);
    assert.match(html, /Unchecked/);
    const file = (s: string) =>
      p
        .locator('#inspection-file')
        .setInputFiles({ name: 'cad.json', mimeType: 'application/json', buffer: Buffer.from(s) });
    await file(json.replace('"units":"mm"', '"units":"in"'));
    await status.filter({ hasText: 'matching CAD' }).waitFor();
    p.once('dialog', (d) => void d.dismiss());
    await p.keyboard.press('Escape');
    assert.ok(await rec.isVisible());
    await p.fill('#inspection-notes', 'new notes');
    p.once('dialog', (d) => void d.accept());
    await file(json);
    await status.filter({ hasText: 'Loaded matching' }).waitFor();
    await p.selectOption('#inspection-contour', '1');
    assert.equal(await p.locator('#inspection-value-1').inputValue(), '101.6');
    await p.locator('#inspection-back').tap();
    await rec.waitFor({ state: 'detached' });
    await p.locator('#dxf-inspect:focus').waitFor();
    assert.ok(await p.locator('#dxf-download').isDisabled());
  }));
