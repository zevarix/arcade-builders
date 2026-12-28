import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { chooseControl, tab, studioChoice, resizeBeforeMenu, view } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { dxfExample } from './tests/dxf-fixture.mts';

async function run(check: (p: Page) => Promise<void>) {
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
    const design = JSON.stringify(dxfExample());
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

async function action(p: Page, name: string, message: RegExp) {
  await p.click('#pocket-record-' + name);
  await p.locator('#pocket-record-status').filter({ hasText: message }).waitFor();
}

async function openCheck(p: Page, json: string, message: RegExp) {
  const chooser = p.waitForEvent('filechooser');
  await p.click('#pocket-record-open');
  await (
    await chooser
  ).setFiles({
    name: 'check.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  });
  await p.locator('#pocket-record-status').filter({ hasText: message }).waitFor();
}

async function openRecess(p: Page) {
  await chooseControl(p, 'a');
  await tab(p, 'selected');
  await p.click('#recess-edit');
  await p.click('#recess-dialog summary');
}

void test('A saved retainer check survives a reload, stays opt-in and refuses a changed offset', () =>
  run(async (p) => {
    await openRecess(p);
    const box = p.locator('#recess-dialog'),
      feedback = () => box.locator('#recess-feedback').innerText(),
      face = box.getByLabel('Flat face inner diameter'),
      diameter = box.getByLabel('Cutter diameter'),
      span = box.locator('#retainer-span'),
      x = box.locator('#recess-x');
    await p.selectOption('#retainer-kind', 'rectangle');
    await p.fill('#retainer-width', '1.22');
    await p.fill('#retainer-height', '1.22');
    await p.fill('#retainer-angle', '45');
    await face.fill('1.15');
    await p.fill('#retainer-layers', '0.1875');
    await span.check();
    const depth = await p.inputValue('#recess-depth');
    await p.fill('#recess-depth', '0.35');
    assert.ok(!(await span.isChecked()));
    assert.match(await feedback(), /Layer comparison withheld/);
    await p.fill('#recess-depth', depth);
    await span.check();
    await diameter.fill('0.375');
    assert.match(await feedback(), /0.4497 in².*Local stack 0.6875 in/);
    await action(p, 'save', /Saved this check/);
    await p.keyboard.press('Escape');
    await box.locator('details').waitFor({ state: 'detached' });
    await p.reload();
    await p.locator('#studio-subject').waitFor();
    await openRecess(p);
    assert.equal(await diameter.inputValue(), '');
    assert.equal(await p.inputValue('#retainer-kind'), 'round');
    assert.ok(!(await span.isChecked()));
    await x.fill('0.1');
    await action(p, 'restore', /matching control/);
    assert.equal(await x.inputValue(), '0.1');
    assert.equal(await diameter.inputValue(), '');
    await x.fill('0.125');
    await action(p, 'restore', /Loaded matching/);
    assert.equal(await p.inputValue('#retainer-kind'), 'rectangle');
    assert.equal(await p.inputValue('#retainer-angle'), '45');
    assert.equal(await face.inputValue(), '1.15');
    assert.equal(await diameter.inputValue(), '0.375');
    assert.ok(await span.isChecked());
    assert.match(await feedback(), /0.4497 in².*Local stack 0.6875 in/);
    await diameter.fill('0.25');
    assert.ok(await span.isChecked());
    await p.fill('#retainer-spacer-thickness', '0.05');
    assert.ok(!(await span.isChecked()));
    assert.match(await feedback(), /Layer comparison withheld/);
    p.once('dialog', (d) => void d.dismiss());
    await p.click('#pocket-record-restore');
    await p.locator('#pocket-record-restore:enabled').waitFor();
    assert.equal(await diameter.inputValue(), '0.25');
    p.once('dialog', (d) => void d.accept());
    await action(p, 'clear', /Cleared comparison/);
    assert.equal(await p.inputValue('#retainer-width'), '');
    assert.equal(await face.inputValue(), '');
    assert.equal(await diameter.inputValue(), '');
    assert.ok(!(await span.isChecked()));
    assert.equal(await x.inputValue(), '0.125');
    assert.doesNotMatch(await feedback(), /Projected area|Local stack/);
    await action(p, 'restore', /Loaded matching/);
    await resizeBeforeMenu(p, 360, 820);
    assert.ok(
      await box.locator('.dialog-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await checkAccessibility(p, 'Saved pocket checks on a phone');
    await p.keyboard.press('Escape');
    await box.locator('details').waitFor({ state: 'detached' });
  }));

void test('An underside spacer changes only the private local stack and must cover the entire bearing ring', () =>
  run(async (p) => {
    await openRecess(p);
    const box = p.locator('#recess-dialog'),
      feedback = () => p.locator('#recess-feedback').innerText();
    await p.selectOption('#retainer-kind', 'ring');
    await box.getByLabel('Retainer diameter').fill('1.5');
    await box.getByLabel('Ring inner diameter').fill('1.2');
    await box.getByLabel('Ring outer diameter').fill('1.4');
    await p.fill('#retainer-spacer-bore', '1.15');
    await p.fill('#retainer-spacer-outside', '1.55');
    await p.check('#retainer-span');
    assert.match(await feedback(), /Layer comparison withheld/);
    await p.fill('#retainer-spacer-thickness', '0.0625');
    await p.check('#retainer-span');
    assert.match(
      await feedback(),
      /Remaining material by arithmetic: 0.5 in.*Local stack 0.5625 in including spacer/,
    );
    await p.fill('#retainer-layers', '0.1875');
    assert.ok(!(await p.isChecked('#retainer-span')));
    await p.check('#retainer-span');
    assert.match(await feedback(), /Local stack 0.75 in including top layers and spacer/);
    await action(p, 'save', /Saved this check/);
    await p.fill('#retainer-spacer-outside', '1.35');
    assert.match(await feedback(), /does not cover.*Layer comparison withheld/);
    await p.fill('#retainer-spacer-outside', '1.7');
    assert.match(await feedback(), /Spacer touches.*Layer comparison withheld/);
    await p.keyboard.press('Escape');
    await box.locator('details').waitFor({ state: 'detached' });
    await openRecess(p);
    await action(p, 'restore', /Loaded matching/);
    assert.equal(await p.inputValue('#retainer-spacer-outside'), '1.55');
    assert.match(await feedback(), /Local stack 0.75 in/);
    await p.keyboard.press('Escape');
  }));
void test('A shared pocket accepts portable partial cutter measurements, keeps unknowns and protects against bad files', () =>
  run(async (p) => {
    await studioChoice(p, 'Millimeters');
    await view(p, 'clearance');
    await tab(p, 'panel');
    await p.click('#panel-pockets');
    const box = p.locator('#panel-pocket-dialog'),
      choose = box.locator('#panel-pocket-select'),
      diameter = box.getByLabel('Cutter diameter (mm)'),
      reach = box.getByLabel('Usable reach (mm)'),
      tip = box.getByLabel('Tip projection (mm)');
    await box.locator('summary').press('Enter');
    await p.fill('#panel-pocket-width', '50');
    await p.fill('#panel-pocket-height', '50');
    await p.fill('#panel-pocket-radius', '5');
    await p.fill('#panel-pocket-depth', '6');
    await diameter.fill('9.525');
    assert.ok(await box.locator('#panel-pocket-apply').isEnabled());
    assert.match(await box.locator('#pocket-record-note').innerText(), /Apply the new pocket/);
    for (const id of ['save', 'restore', 'forget'])
      assert.ok(await box.locator('#pocket-record-' + id).isDisabled());
    assert.ok(await box.locator('#pocket-record-download').isEnabled());
    await choose.selectOption('pocket-b');
    assert.ok(await box.locator('#pocket-record-save').isEnabled());
    await diameter.fill('9.525');
    await tip.fill('0');
    await action(p, 'save', /Saved this check/);
    const ready = p.waitForEvent('download');
    await p.click('#pocket-record-download');
    const path = await (await ready).path();
    assert.ok(path);
    const json = await readFile(path, 'utf8');
    assert.doesNotMatch(json, /Measured A|Blind group pocket/);
    await choose.selectOption('');
    assert.ok(await box.locator('#pocket-record-save').isDisabled());
    await choose.selectOption('pocket-b');
    assert.equal(await diameter.inputValue(), '');
    await action(p, 'restore', /Loaded matching/);
    assert.equal(await diameter.inputValue(), '9.525');
    p.once('dialog', (d) => void d.accept());
    await action(p, 'forget', /Device check deleted/);
    assert.equal(await diameter.inputValue(), '9.525');
    await action(p, 'restore', /No check saved/);
    await choose.selectOption('');
    await choose.selectOption('pocket-b');
    await openCheck(p, json, /Loaded matching/);
    assert.equal(await diameter.inputValue(), '9.525');
    assert.equal(await reach.inputValue(), '');
    assert.equal(await tip.inputValue(), '0');
    assert.match(
      await box.locator('#panel-pocket-feedback').innerText(),
      /radius difference 1.5875 mm.*Usable reach unknown.*planned depth 12.7 mm/,
    );
    await reach.fill('8');
    await openCheck(p, '{', /valid pocket check JSON/);
    await openCheck(p, ' '.repeat(16 * 1024 + 1), /exceeds 16 KiB/);
    await openCheck(p, json.replace('"mm"', '"in"'), /original studio units/);
    await openCheck(p, json.replace('9.525', '-1'), /positive measurements/);
    await p.fill('#panel-pocket-depth', '7');
    await openCheck(p, json, /matching control/);
    assert.equal(await reach.inputValue(), '8');
    assert.equal(await p.inputValue('#panel-pocket-depth'), '7');
    await p.keyboard.press('Escape');
    await box.locator('details').waitFor({ state: 'detached' });
  }));
