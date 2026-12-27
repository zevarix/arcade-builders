import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { defaultDesign, setButtonLegend } from './.build/editor/model.mjs';
import { serve } from './scripts/serve.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { readStoredZip } from './tests/archive-reader.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { chooseControl, menu, tab, view } from './tests/workspace.mts';
import { component, parseDesign, required } from './tests/tooling-helpers.mts';

void test('compact service switch previews, bench checks, history and measured exports', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const source = setButtonLegend(defaultDesign(), 'coin', {
      kind: 'icon',
      id: 'guide',
      ink: 'auto',
    });
    await page.goto(origin);
    await view(page, '2d');
    await page.locator('.component').first().waitFor();
    await page.locator('#file').setInputFiles({
      name: 'service.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(source)),
    });
    await page.waitForFunction(
      () => document.getElementById('status')?.textContent === 'Design imported.',
    );
    const saved = async (version = 1) =>
      parseDesign(
        required(
          await page.evaluate((n) => localStorage.getItem('arcade-planner/design-v' + n), version),
        ),
      );
    await chooseControl(page, 'coin');
    await tab(page, 'selected');
    const choose = page.locator('#hardware-choose');
    const select = page.locator('#hardware-profile');
    const measured = page.getByLabel('Measured opening (mm, optional)');
    const apply = page.locator('#hardware-apply');
    await choose.click();
    await select.selectOption('e-switch-pv0h240ss');
    assert.ok(await apply.isDisabled());
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /12–12.2 mm/);
    await measured.fill('11.9');
    assert.ok(await apply.isDisabled());
    await measured.fill('12.1');
    assert.ok(await apply.isEnabled());
    assert.match(await page.locator('#hardware-outer-preview').innerText(), /14 mm flange/);
    assert.match(
      await page.locator('#hardware-thickness-preview').innerText(),
      /outside.*1 mm to 6 mm/,
    );
    await select.selectOption('e-switch-pv4f2b0ss');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /19–19.2 mm/);
    assert.match(await page.locator('#hardware-thickness-preview').innerText(), /1 mm to 11 mm/);
    await measured.fill('19.1');
    assert.ok(await apply.isEnabled());
    await select.selectOption('e-switch-pv2s640ss');
    assert.equal(await measured.inputValue(), '');
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /16–16.2 mm/);
    await select.selectOption('e-switch-pv2f240ss');
    assert.equal(await measured.inputValue(), '');
    assert.ok(await apply.isDisabled());
    await measured.fill('16.2');
    assert.ok(await apply.isEnabled());
    await page.keyboard.press('Escape');
    assert.deepEqual(await saved(), source);
    await choose.click();
    await select.selectOption('e-switch-pv0h240ss');
    assert.equal(await measured.inputValue(), '');
    await measured.fill('12.1');
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page, 'compact service reference');
    assert.ok(
      await page
        .locator('#hardware-dialog .dialog-body')
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await apply.press('Enter');
    const applied = await saved();
    assert.deepEqual(component(applied, 'coin'), {
      ...component(source, 'coin'),
      hole: 12.1 / 25.4,
      diameter: 14 / 25.4,
      hardwareProfileId: 'e-switch-pv0h240ss',
    });
    await page.locator('#undo').click();
    assert.deepEqual(await saved(), source);
    await page.locator('#redo').click();
    assert.deepEqual(await saved(), applied);
    await chooseControl(page, 'coin');
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.locator('#recess-dialog').waitFor();
    await page.locator('#recess-diameter').fill('1');
    await page.locator('#recess-depth').fill('0.625');
    await page.locator('#recess-x').fill('-0.125');
    const feedback = page.locator('#recess-feedback');
    assert.match(await feedback.innerText(), /nearest wall 0.75 in/);
    await page.getByText('Check a retainer and cutter', { exact: false }).click();
    const nut = page.getByLabel('Retainer diameter (in)');
    const tool = page.getByLabel('Cutter diameter (in)');
    await nut.fill('0.75');
    await tool.fill('1.1');
    assert.match(await feedback.innerText(), /Retainer touches.*Cutter exceeds/);
    await nut.fill('0.4');
    assert.match(await feedback.innerText(), /does not span/);
    await nut.fill('0.625');
    await tool.fill('0');
    assert.ok(await page.locator('#recess-apply').isDisabled());
    await tool.fill('0.5');
    assert.match(await feedback.innerText(), /radial gap 0.0625 in/);
    assert.match(await feedback.innerText(), /Pocket radius difference 0.25 in.*reach unknown/);
    const reach = page.getByLabel('Usable reach (in)'),
      tip = page.getByLabel('Tip projection (in)');
    await reach.fill('0.5');
    await tip.fill('0.125');
    assert.match(await feedback.innerText(), /short by 0.125 in.*reaches or passes/);
    await tip.fill('-1');
    assert.ok(await page.locator('#recess-apply').isDisabled());
    await reach.fill('0.75');
    await tip.fill('0');
    assert.match(await feedback.innerText(), /Spare reach 0.125 in.*planned depth 0.125 in/);
    await checkAccessibility(page, 'temporary retainer and tool checks');
    assert.deepEqual(await saved(), applied);
    await page.locator('#recess-apply').click();
    const recessed = await saved(5);
    assert.deepEqual(component(recessed, 'coin'), {
      ...component(applied, 'coin'),
      recess: { diameter: 1, depth: 0.625, offset: { x: -0.125, y: 0 } },
    });
    await tab(page, 'selected');
    await page.locator('#recess-edit').click();
    await page.getByText('Check a retainer and cutter', { exact: false }).click();
    assert.equal(await nut.inputValue(), '');
    assert.equal(await tool.inputValue(), '');
    assert.equal(await tip.inputValue(), '');
    assert.equal(await reach.inputValue(), '');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1360, height: 880 });
    const download = page.waitForEvent('download');
    await menu(page, 'Export', 'Project archive');
    const archive = readStoredZip(await readFile(await (await download).path()));
    assert.match(
      required(archive.get('arcade-controller-clearance.svg')).toString(),
      /data-recess-pocket="coin"/,
    );
    assert.doesNotMatch(
      required(archive.get('arcade-controller-drill.svg')).toString(),
      /data-recess-pocket/,
    );
    assert.match(
      required(archive.get('arcade-controller-drill.svg')).toString(),
      /data-part="coin"/,
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
