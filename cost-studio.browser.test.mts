import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page, Browser } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice, tab, resizeBeforeMenu, menu } from './tests/workspace.mts';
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
  await buttonRow(p).click();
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
    const privateZip = await download(p, '#art-zip');
    const json = (data: Buffer) =>
      new TextDecoder().decode(required(readArtZip(data).get('project.json')));
    assert.match(json(privateZip), /Private seller/);
    const [publicZip] = await Promise.all([
      p.waitForEvent('download'),
      menu(p, 'File', 'Download project ZIP'),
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
