import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page, Browser, Locator } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice, tab, resizeBeforeMenu, menu, chooseControl } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { readArtZip } from './.build/editor/editor/art-archive.mjs';

const options = {
  viewport: { width: 1360, height: 880 },
  locale: 'en-US',
  hasTouch: true,
  reducedMotion: 'reduce',
  acceptDownloads: true,
} as const;
async function run(check: (page: Page, browser: Browser) => Promise<void>) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext(options);
    const p = await context.newPage();
    const errors: string[] = [],
      requests: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (req) => requests.push(req.url()));
    p.setDefaultTimeout(10000);
    await p.goto('http://127.0.0.1:' + address.port);
    await p.locator('#studio-subject').waitFor();
    assert.ok(!requests.some((s) => s.includes('/editor/cost-') || s.endsWith('/budget.css')));
    await check(p, browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
const cost = (p: Page) => (key: string) => p.locator('#cost-' + key);
async function enter(p: Page) {
  await studioChoice(p, 'Budget');
  await p.locator('#cost-stage').waitFor();
}
async function revise(p: Page, fields: Record<string, string>) {
  const c = cost(p);
  for (const [id, value] of Object.entries(fields)) await c(id).fill(value);
  await c('apply').click();
  await c('dialog').waitFor({ state: 'detached' });
}
const buttonRow = (p: Page) => p.locator('[data-item="control:button"]');
async function buttons(p: Page) {
  if ((await buttonRow(p).getAttribute('aria-pressed')) !== 'true') await buttonRow(p).click();
  await cost(p)('edit').click();
  await revise(p, {
    quantity: '12',
    price: '3',
    owned: '4',
    vendor: 'Private seller',
    notes: 'Quarterly quote',
  });
}
async function download(p: Page, selector: string) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator(selector).click()]);
  return await readFile(required(await dl.path()));
}

void test('Budget separates owned parts and costs, rejects silent currency conversion and supports keyboard and touch', () =>
  run(async (p) => {
    const c = cost(p);
    await enter(p);
    assert.equal(await c('value').innerText(), 'Unknown');
    await checkAccessibility(p, 'Unpriced controller budget');
    await c('tab-totals').click();
    const totals = await c('pane-totals').innerText();
    assert.match(totals, /Partial/);
    assert.match(totals, /Unknown/);
    assert.doesNotMatch(totals, /\$0\.00/);
    await c('tab-item').click();
    const trim = p.locator('[data-item="trim:controller"]');
    assert.match(await trim.innerText(), /4\.964 ft/);
    await trim.click();
    await c('pane-item').locator('.cost-source summary').click();
    const exact = String((60 - (8 - 2 * Math.PI) * 0.25) / 12);
    assert.ok((await c('pane-item').innerText()).includes(exact));
    await c('edit').click();
    await c('quantity').focus();
    await c('quantity').blur();
    assert.equal(await c('quantity').inputValue(), exact);
    await c('cancel').click();
    await buttonRow(p).click();
    assert.match(await c('pane-item').innerText(), /Button 1/);
    assert.doesNotMatch(await c('pane-item').innerText(), /geom-|\/ b1/u);
    await c('pane-item').locator('.cost-source summary').click();
    assert.match(await c('pane-item').innerText(), /geom-/);
    await c('pane-item').locator('.cost-source summary').click();
    await buttons(p);
    assert.equal(await c('line-value').innerText(), '$36.00');
    assert.equal(await c('line-cash').innerText(), '$24.00');
    await c('edit').click();
    await c('price').fill('6');
    await c('cancel').click();
    assert.equal(await c('line-cash').innerText(), '$24.00');
    await c('tab-item').press('ArrowRight');
    assert.equal(await c('tab-costs').getAttribute('aria-selected'), 'true');
    await c('settings').click();
    await revise(p, { tax: '10', shipping: '5', contingency: '10' });
    assert.equal(await c('total').innerText(), '$34.54');
    await c('settings').click();
    await c('currency').fill('EUR');
    await c('apply').click();
    assert.ok(await c('dialog').isVisible());
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'cost-clear');
    assert.match(await c('clear-error').innerText(), /Confirm clearing prices/);
    const warning = required(await c('clear-error').boundingBox()),
      tax = required(await c('tax').boundingBox());
    assert.ok(warning.y + warning.height <= tax.y);
    await c('cancel').click();
    assert.equal(await c('total').innerText(), '$34.54');
    await c('settings').click();
    await c('currency').fill('EUR');
    await c('clear').check();
    await revise(p, {});
    assert.equal(await c('total').innerText(), 'Unknown');
    await c('undo').click();
    assert.equal(await c('total').innerText(), '$34.54');
    await c('redo').click();
    await c('undo').click();
    await p.locator('#d-mode').click();
    await resizeBeforeMenu(p, 320, 820);
    await c('tab-totals').tap();
    assert.match(await c('pane-totals').innerText(), /\$36\.00/);
    await checkAccessibility(p, 'Budget category totals · narrow');
    await c('tab-item').tap();
    await c('reset').tap();
    await p.locator('#art-cancel').tap();
    assert.equal(await c('line-value').innerText(), '$36.00');
    await c('remove').tap();
    await p.locator('#art-confirm').tap();
    assert.equal(await buttonRow(p).count(), 0);
    await c('filter-2').tap();
    await c('restore').tap();
    assert.equal(await c('line-cash').innerText(), '$24.00');
    await resizeBeforeMenu(p, 568, 320);
    await c('tab-project').tap();
    await c('csv').scrollIntoViewIfNeeded();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }));

void test('Budget splits a resized catalog button and restores each quote through controller history', () =>
  run(async (p) => {
    const c = cost(p);
    const standard = p.locator('[data-item="control:button:il-a0201"]');
    const custom = p.locator('[data-item^="control:button:il-a0201:size:"]');
    // A second click on the selected row opens its edit dialog.
    const inspect = async (row: Locator) => {
      if ((await row.getAttribute('aria-pressed')) !== 'true') await row.click();
    };
    const select = async (id: string) => {
      await chooseControl(p, id);
      await tab(p, 'selected');
    };
    for (const id of ['b1', 'b2']) {
      await select(id);
      await p.locator('#hardware-choose').click();
      await p.locator('#hardware-profile').selectOption('il-a0201');
      await p.locator('#hardware-apply').press('Enter');
      await p.locator('#hardware-dialog').waitFor({ state: 'hidden' });
    }
    await enter(p);
    await inspect(standard);
    await c('edit').click();
    await revise(p, { price: '4' });
    assert.equal(await c('line-value').innerText(), '$8.00');
    await studioChoice(p, 'Controller');
    await select('b1');
    await p.locator('#part-diameter').fill('1.4');
    await p.locator('#part-diameter').press('Tab');
    assert.match(await p.locator('#hardware-current').innerText(), /Custom dimensions/);
    await enter(p);
    await inspect(standard);
    assert.match(await standard.innerText(), /Review changes/);
    assert.equal(await c('line-value').innerText(), '$4.00');
    assert.match(await custom.innerText(), /Custom dimensions.*Ø1\.4 in/);
    assert.match(await custom.innerText(), /Set price/);
    await inspect(custom);
    await c('edit').click();
    await revise(p, { price: '7' });
    assert.equal(await c('line-value').innerText(), '$7.00');
    await studioChoice(p, 'Controller');
    await p.locator('#undo').click();
    await enter(p);
    assert.equal(await custom.count(), 0);
    await inspect(standard);
    assert.doesNotMatch(await standard.innerText(), /Review changes/);
    assert.equal(await c('line-value').innerText(), '$8.00');
    await c('filter-2').click();
    assert.match(await custom.innerText(), /Outside build/);
    await c('filter-0').click();
    await studioChoice(p, 'Controller');
    await p.locator('#redo').click();
    await enter(p);
    await inspect(custom);
    assert.equal(await c('line-value').innerText(), '$7.00');
    await inspect(standard);
    assert.equal(await c('line-value').innerText(), '$4.00');
  }));

void test('Budget recalculates printed parts after geometry changes and distinguishes a quote from spool stock', () =>
  run(async (p) => {
    const c = cost(p);
    await studioChoice(p, 'Cabinet');
    await p.locator('#cab-example').click();
    await p.locator('#cab-width').waitFor();
    await enter(p);
    assert.equal(await c('scope').inputValue(), 'combined');
    await c('scope').selectOption('cabinet');
    assert.equal(await buttonRow(p).count(), 0);
    await c('scope').selectOption('controller');
    assert.ok(await buttonRow(p).isVisible());
    await c('print').click();
    await checkAccessibility(p, 'Filament estimate dialog');
    await revise(p, {
      name: 'Corner bracket',
      quantity: '4',
      grams: '25',
      pack: '1000',
      owned: '60',
      price: '20',
      material: 'PLA',
      slicer: 'Prototype V1',
    });
    assert.equal(await c('needed').innerText(), '100 g');
    assert.equal(await c('packs').innerText(), '1');
    assert.equal(await c('line-value').innerText(), '$2.00');
    assert.equal(await c('line-cash').innerText(), '$20.00');
    await studioChoice(p, 'Controller');
    await tab(p, 'panel');
    await p.locator('#width').fill('20');
    await p.locator('#width').press('Enter');
    await enter(p);
    await c('accept').click();
    assert.equal(await c('accept').count(), 0);
    await c('edit').click();
    await c('grams').fill('-1');
    await c('method').selectOption('quote');
    await revise(p, { pack: '4', price: '9' });
    assert.equal(await c('line-cash').innerText(), '$9.00');
    await c('undo').click();
    assert.equal(await c('line-cash').innerText(), '$20.00');
    await c('add').click();
    await revise(p, { name: 'Threaded insert', quantity: '4', pack: '8', price: '6' });
    assert.equal(await c('line-value').innerText(), '$3.00');
    assert.equal(await c('line-cash').innerText(), '$6.00');
    await c('tab-project').click();
    await p.locator('#project-private').check();
    const sheet = (await download(p, '#cost-html')).toString();
    assert.match(sheet, /100 g/);
    assert.match(sheet, /Corner bracket/);
    assert.match(sheet, /Threaded insert/);
    const print = await p.context().newPage();
    await print.setContent(sheet);
    await print.emulateMedia({ media: 'print' });
    assert.ok((await print.locator('table').count()) >= 2);
    await print.close();
  }));

void test('Budget privacy covers artwork and file menu exports, local recovery and fresh profile offline ZIP', () =>
  run(async (p, browser) => {
    const c = cost(p);
    await enter(p);
    await buttons(p);
    await c('tab-project').click();
    await p.locator('#art-local').click();
    await p.locator('#art-message').filter({ hasText: 'Saved project revision 1' }).waitFor();
    const privacy = p.locator('#project-private');
    assert.ok(!(await privacy.isChecked()));
    for (const id of ['#art-json', '#cost-csv', '#cost-html']) {
      const data = (await download(p, id)).toString();
      assert.doesNotMatch(data, /Private seller|Quarterly quote|Pack price/);
    }
    await privacy.check();
    const csv = (await download(p, '#cost-csv')).toString();
    assert.match(csv, /Private seller/);
    assert.match(csv, /Quarterly quote/);
    assert.equal(await p.locator('#art-zip').innerText(), 'Download ZIP with budget details');
    const privateZip = await download(p, '#art-zip');
    const json = (data: Buffer) =>
      new TextDecoder().decode(required(readArtZip(data).get('project.json')));
    assert.match(json(privateZip), /Private seller/);
    const [publicZip] = await Promise.all([
      p.waitForEvent('download'),
      menu(p, 'File', 'Download shareable ZIP'),
    ]);
    assert.doesNotMatch(
      json(await readFile(required(await publicZip.path()))),
      /Private seller|Quarterly quote/,
    );
    await studioChoice(p, 'Artwork');
    await p.locator('#art-tab-project').click();
    assert.equal(await privacy.count(), 1);
    assert.ok(!(await privacy.isChecked()));
    assert.doesNotMatch((await download(p, '#art-json')).toString(), /Private seller/);
    await enter(p);
    await c('tab-project').click();
    assert.equal(await privacy.count(), 1);
    await p.reload();
    await enter(p);
    await c('tab-project').click();
    await p.locator('#art-load').click();
    await p.locator('#art-confirm').click();
    await c('tab-item').click();
    await c('cash').filter({ hasText: '$24.00' }).waitFor();
    const other = await (await browser.newContext(options)).newPage();
    other.setDefaultTimeout(10000);
    await other.goto(p.url());
    await enter(other);
    await cost(other)('tab-project').click();
    assert.ok(await other.locator('#art-load').isDisabled());
    await other.context().setOffline(true);
    const [chooser] = await Promise.all([
      other.waitForEvent('filechooser'),
      other.locator('#art-open').click(),
    ]);
    await chooser.setFiles({ name: 'budget.zip', buffer: privateZip, mimeType: 'application/zip' });
    await other.locator('#art-confirm').click();
    await cost(other)('value').filter({ hasText: '$36.00' }).waitFor();
    await buttonRow(other).click();
    assert.equal(await cost(other)('line-cash').innerText(), '$24.00');
    assert.match(await cost(other)('pane-item').innerText(), /Private seller/);
    await cost(other)('tab-project').click();
    assert.ok(!(await other.locator('#project-private').isChecked()));
    assert.doesNotMatch((await download(other, '#cost-csv')).toString(), /Private seller/);
  }));

void test('Budget row shortcuts target the named item without a selection step', () =>
  run(async (p) => {
    const c = cost(p);
    await enter(p);
    await c('tab-costs').click();
    const row = buttonRow(p);
    const name = await row.locator('strong').innerText();
    const edit = p.getByRole('button', { name: 'Edit ' + name, exact: true });
    const remove = p.getByRole('button', { name: 'Remove ' + name, exact: true });
    assert.equal(await row.getAttribute('aria-pressed'), 'false');
    await edit.press('Enter');
    assert.equal(await c('name').inputValue(), name);
    await p.keyboard.press('Escape');
    await c('dialog').waitFor({ state: 'detached' });
    assert.ok(await edit.evaluate((el) => document.activeElement === el));
    assert.equal(await c('tab-costs').getAttribute('aria-selected'), 'true');
    await resizeBeforeMenu(p, 320, 820);
    await edit.tap();
    await revise(p, { quantity: '12', price: '3' });
    assert.equal(await c('cash').innerText(), '$36.00');
    assert.ok(await p.locator('.cost-list').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await remove.tap();
    await p.locator('#art-cancel').tap();
    assert.equal(await c('cash').innerText(), '$36.00');
    await remove.tap();
    await p.locator('#art-confirm').tap();
    assert.equal(await row.count(), 0);
    await c('undo').tap();
    assert.equal(await c('cash').innerText(), '$36.00');
    await c('redo').tap();
    await c('filter-2').tap();
    assert.ok(await row.isVisible());
    assert.equal(await edit.count(), 0);
    assert.equal(await remove.count(), 0);
    await c('restore').tap();
    assert.ok(await edit.isVisible());
  }));

const kitRow = (p: Page, id: string) => p.locator('[data-item="kit:' + id + '"]');
async function kitEdit(p: Page, id: string) {
  await kitRow(p, id)
    .locator('..')
    .getByRole('button', { name: /^Edit / })
    .click();
}
void test('Arcade kits preview four to two players, named copies, optional parts and door replacements without losing quotes', () =>
  run(async (p) => {
    const c = cost(p);
    await enter(p);
    await c('kits').click();
    await c('preset').selectOption('custom-four');
    await checkAccessibility(p, 'Kit preview');
    await revise(p, {});
    assert.match(await kitRow(p, 'button').innerText(), /24 each/);
    await kitEdit(p, 'button');
    await revise(p, { price: '3', date: '2026-12-12' });
    assert.equal(await c('cash').innerText(), '$72.00');
    await c('kits').click();
    await c('players').fill('2');
    assert.match(await c('impact').innerText(), /72\.00.*36\.00/);
    await c('cancel').click();
    assert.equal(await c('cash').innerText(), '$72.00');
    await c('kits').click();
    await c('detach').check();
    await revise(p, { players: '2', 'kit-name': 'Two player build' });
    assert.match(await kitRow(p, 'button').innerText(), /12 each/);
    assert.match(await kitRow(p, 'encoder').innerText(), /1 each/);
    assert.equal(await c('cash').innerText(), '$36.00');
    await kitEdit(p, 'button');
    assert.equal(await c('date').inputValue(), '2026-12-12');
    await c('cancel').click();
    await kitRow(p, 'spare')
      .locator('..')
      .getByRole('button', { name: /^Remove / })
      .click();
    await p.locator('#art-confirm').click();
    assert.equal(await kitRow(p, 'spare').count(), 0);
    await kitRow(p, 'door').click();
    await c('swap-door').click();
    await p.locator('#art-cancel').click();
    assert.match(await kitRow(p, 'door').innerText(), /working coin door/);
    await c('swap-door').click();
    await p.locator('#art-confirm').click();
    assert.match(await kitRow(p, 'door').innerText(), /false coin door/);
    assert.match(await c('pane-item').innerText(), /Decorative only/);
    await c('undo').click();
    assert.match(await kitRow(p, 'door').innerText(), /working coin door/);
    await c('redo').click();
    await c('kits').click();
    assert.ok(!(await c('option-spare').isChecked()));
    await c('preset').selectOption('happ');
    assert.match(await c('impact').innerText(), /Two player build.*saved row edit/);
    await c('apply').click();
    assert.ok(await c('dialog').isVisible());
    await c('replace-kit').check();
    await revise(p, {});
    assert.equal(await kitRow(p, 'bundle').count(), 1);
    assert.equal(await c('cash').innerText(), 'Unknown');
    await c('undo').click();
    assert.equal(await c('cash').innerText(), '$36.00');
    assert.match(await kitRow(p, 'door').innerText(), /false coin door/);
    assert.equal(await kitRow(p, 'spare').count(), 0);
    await c('tab-project').click();
    const buffer = await download(p, '#art-json');
    await c('kits').click();
    await c('preset').selectOption('remove');
    await c('replace-kit').check();
    await revise(p, {});
    assert.equal(await kitRow(p, 'door').count(), 0);
    await c('tab-project').click();
    const [chooser] = await Promise.all([
      p.waitForEvent('filechooser'),
      p.locator('#art-open').click(),
    ]);
    await chooser.setFiles({ name: 'kit.json', mimeType: 'application/json', buffer });
    await p.locator('#art-confirm').click();
    await kitRow(p, 'door').filter({ hasText: 'false coin door' }).waitFor();
    assert.match(await kitRow(p, 'button').innerText(), /12 each/);
    assert.equal(await kitRow(p, 'spare').count(), 0);
    assert.equal(await c('cash').innerText(), 'Unknown');
    await c('kits').click();
    assert.equal(await c('kit-name').inputValue(), 'Two player build');
    assert.equal(await c('players').inputValue(), '2');
    await c('cancel').click();
  }));

void test('Arcade kits cap bundle credit, preserve private quotes and reopen a portable copy offline', () =>
  run(async (p, browser) => {
    const c = cost(p);
    await enter(p);
    await buttons(p);
    await c('kits').click();
    await c('match').uncheck();
    assert.match(await c('impact').innerText(), /24\.00.*24\.00/);
    await c('match').check();
    await revise(p, {});
    assert.match(await buttonRow(p).innerText(), /Covered/);
    await kitEdit(p, 'bundle');
    await revise(p, { price: '149', vendor: 'Private source', date: '2026-12-24' });
    assert.equal(await c('cash').innerText(), '$149.00');
    await kitEdit(p, 'button');
    await revise(p, { quantity: '14', price: '3' });
    assert.equal(await c('cash').innerText(), '$155.00');
    await kitEdit(p, 'cord');
    await revise(p, { price: '5', owned: '0' });
    await kitEdit(p, 'cord');
    await c('supply').selectOption('owned');
    await revise(p, {});
    assert.equal(await c('cash').innerText(), '$155.00');
    await kitEdit(p, 'cord');
    await c('supply').selectOption('separate');
    assert.equal(await c('owned').inputValue(), '0');
    await revise(p, {});
    assert.equal(await c('cash').innerText(), '$160.00');
    await c('add').click();
    await c('add-part').check();
    await revise(p, { name: 'Bracket', price: '2', quantity: '3' });
    assert.equal(await c('cash').innerText(), '$166.00');
    await c('tab-project').click();
    const shared = (await download(p, '#art-json')).toString();
    assert.doesNotMatch(shared, /Private source|Private seller|2026-12-24/);
    assert.match(shared, /Bracket/);
    for (const id of ['#cost-csv', '#cost-html']) {
      const exportText = (await download(p, id)).toString();
      assert.doesNotMatch(exportText, /Private source|Private seller/);
      assert.match(exportText, /12 in bundle/);
    }
    await p.locator('#project-private').check();
    const zip = await download(p, '#art-zip');
    const other = await (await browser.newContext(options)).newPage();
    other.setDefaultTimeout(10000);
    await other.goto(p.url());
    await enter(other);
    await cost(other)('tab-project').click();
    await other.context().setOffline(true);
    const [chooser] = await Promise.all([
      other.waitForEvent('filechooser'),
      other.locator('#art-open').click(),
    ]);
    await chooser.setFiles({ name: 'kit.zip', buffer: zip, mimeType: 'application/zip' });
    await other.locator('#art-confirm').click();
    await cost(other)('cash').filter({ hasText: '$166.00' }).waitFor();
    await kitEdit(other, 'bundle');
    assert.equal(await cost(other)('vendor').inputValue(), 'Private source');
    assert.equal(await cost(other)('date').inputValue(), '2026-12-24');
    await cost(other)('cancel').click();
    await resizeBeforeMenu(other, 320, 820);
    await cost(other)('kits').tap();
    await checkAccessibility(other, 'Offline kit on phone');
    assert.ok(await cost(other)('form').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await cost(other)('option-door').uncheck();
    await revise(other, {});
    assert.equal(await kitRow(other, 'door').count(), 0);
    assert.equal(await cost(other)('cash').innerText(), '$166.00');
  }));

void test('Project ZIP preview compares shared and full prices before Cancel, restore and Undo', () =>
  run(async (p) => {
    const c = cost(p);
    await enter(p);
    await buttons(p);
    const studio = async () => {
      await c('tab-project').click();
      await p.locator('#art-studio').click();
      await p.locator('#build-export').waitFor();
    };
    await studio();
    const privacy = p.locator('#build-export-scope');
    assert.match(
      await privacy.innerText(),
      /Shareable copy.*Service history.*Prices.*Measurements/,
    );
    const shared = await download(p, '#build-export');
    for (const field of ['costs', 'notes', 'measurements'])
      await p.locator('#build-' + field).check();
    assert.match(await privacy.innerText(), /Full project backup/);
    const full = await download(p, '#build-export');
    const open = async (buffer: Buffer) => {
      const [chooser] = await Promise.all([
        p.waitForEvent('filechooser'),
        p.locator('#build-open').click(),
      ]);
      await chooser.setFiles({ name: 'build.zip', mimeType: 'application/zip', buffer });
      await p.locator('#art-cancel').waitFor();
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'art-cancel');
      return p.locator('.build-preview').innerText();
    };
    const complete = await open(full);
    assert.doesNotMatch(complete, /Opening removes/);
    assert.match(complete, /Incoming · \$36\.00 value · \$24\.00 purchases/);
    await p.locator('#art-cancel').click();
    assert.equal(await c('cash').innerText(), '$24.00');
    await studio();
    const preview = await open(shared);
    assert.match(preview, /Opening removes 1 saved price/);
    assert.match(preview, /Incoming · Unknown value · Unknown purchases/);
    await p.locator('#art-cancel').click();
    assert.equal(await c('value').innerText(), '$36.00');
    await studio();
    await open(shared);
    await p.locator('#art-confirm').click();
    await c('cash').filter({ hasText: 'Unknown' }).waitFor();
    await c('tab-project').click();
    await p.locator('#art-undo-project').click();
    assert.equal(await c('value').innerText(), '$36.00');
    assert.equal(await c('cash').innerText(), '$24.00');
  }));

void test('Budget keeps mixed, unpriced purchases unknown when one line is fully owned or free', () =>
  run(async (p) => {
    const c = cost(p);
    await enter(p);
    await c('tab-costs').click();
    await c('settings').click();
    await revise(p, { tax: '5', shipping: '15', contingency: '10' });
    await c('tab-item').click();
    await buttonRow(p).click();
    for (const changes of [
      { owned: '6', price: '' },
      { owned: '0', price: '0' },
    ]) {
      await c('edit').click();
      await revise(p, { quantity: '6', ...changes });
      assert.equal(await c('line-cash').innerText(), '$0.00');
      assert.equal(await c('cash').innerText(), 'Unknown');
      assert.equal(await c('total').innerText(), 'Unknown');
      assert.equal(await c('value').innerText(), 'Unknown');
      await c('tab-costs').click();
      const charges = await c('pane-costs').innerText();
      assert.match(charges, /\$15\.00/);
      assert.doesNotMatch(charges, /\$0\.00|\$16\.50|\$1\.50/);
      await c('tab-item').click();
    }
  }));
