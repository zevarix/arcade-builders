import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page, Browser } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';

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
    assert.ok(!requests.some((s) => s.includes('/editor/wire-') || s.endsWith('/wiring.css')));
    await check(p, browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
async function download(p: Page, selector: string) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator(selector).click()]);
  return await readFile(required(await dl.path()));
}

async function enter(p: Page) {
  await studioChoice(p, 'Wiring');
  await p.locator('#wire-stage').waitFor();
}
const wire = (p: Page) => (id: string) => p.locator('#wire-' + id);
async function field(p: Page, id: string, value: string) {
  const input = wire(p)(id);
  await input.fill(value);
  await input.blur();
}
void test('Trace, route, repair and archive an underside connection offline', () =>
  run(async (p, browser) => {
    await enter(p);
    const w = wire(p);
    await w('setup').click();
    await w('pico').click();
    await w('tab-connect').click();
    assert.equal(await p.locator('.wire-map').getAttribute('data-side'), 'bottom');
    const up = p.locator('[data-target$=":up"]').first(),
      pin = p.locator('[data-pin]').nth(3);
    await up.press('Enter');
    await pin.click();
    assert.match(await w('pin').locator('option:checked').innerText(), /GP2/);
    await w('action').fill('North');
    await w('connect').press('Enter');
    await field(p, 'tag', 'PLAYER-ONE');
    await w('action').fill('Jump');
    await field(p, 'plug', 'J1');
    assert.equal(await w('action').inputValue(), 'Jump');
    await w('action').fill('North');
    await field(p, 'length', '10');
    await field(p, 'slack', '1.5');
    assert.match(await w('pane-connect').innerText(), /11.5 in/);
    await w('bend').click();
    const xy = await p.locator('.wire-map').evaluate((svg) => {
      if (!(svg instanceof SVGSVGElement)) throw Error('Missing SVG');
      const scale = Number(svg.dataset['scale']);
      const x = Number(svg.dataset['left']) + scale * (Number(svg.dataset['width']) - 2);
      const y = Number(svg.dataset['top']) + scale * 2;
      return new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() ?? undefined).toJSON() as {
        x: number;
        y: number;
      };
    });
    await p.mouse.click(xy.x, xy.y);
    assert.ok(Math.abs(Number(await w('x0').inputValue()) - 2) < 0.12);
    await field(p, 'y0', '3');
    await w('side').click();
    assert.equal(await p.locator('.wire-map').getAttribute('data-side'), 'front');
    assert.equal(await w('y0').inputValue(), '3');
    await w('list').click();
    await w('row-0').press('Space');
    assert.match(await w('stage').innerText(), /North/);
    await w('pin').selectOption({ index: 5 });
    await w('connect').click();
    await p.click('#art-cancel');
    assert.match(await w('stage').innerText(), /GP2/);
    await w('connect').click();
    await p.click('#art-confirm');
    assert.equal(await w('length').inputValue(), '');
    await w('undo').click();
    assert.equal(await w('length').inputValue(), '10');
    await w('redo').click();
    assert.equal(await w('length').inputValue(), '');
    await w('undo').click();
    await w('tab-encoders').click();
    await w('reset').click();
    await p.click('#art-confirm');
    await w('tab-checks').click();
    assert.match(await w('pane-checks').innerText(), /Pin missing/);
    await w('undo').click();
    await w('tab-project').click();
    const csv = (await download(p, '#wire-csv')).toString(),
      print = (await download(p, '#wire-html')).toString();
    for (const output of [csv, print])
      for (const part of ['GP2', 'PLAYER-ONE', 'J1', '11.5', 'North'])
        assert.ok(output.includes(part), part);
    assert.match(print, /<svg/);
    const zip = await download(p, '#art-zip');
    await p.click('#art-local');
    await p.locator('#art-message').filter({ hasText: 'Saved project revision 1' }).waitFor();
    await studioChoice(p, 'Budget');
    await p.locator('[data-item="wiring:wire"]').waitFor();
    await studioChoice(p, 'Controller');
    await enter(p);
    await w('tab-connect').click();
    assert.equal(await w('tag').inputValue(), 'PLAYER-ONE');
    await p.reload();
    await enter(p);
    await w('tab-project').click();
    await p.click('#art-load');
    await p.click('#art-confirm');
    await w('tab-connect').click();
    await w('tag').waitFor();
    assert.equal(await w('tag').inputValue(), 'PLAYER-ONE');
    const other = await (await browser.newContext(options)).newPage();
    other.setDefaultTimeout(10000);
    await other.goto(p.url());
    await enter(other);
    await wire(other)('tab-project').click();
    await other.context().setOffline(true);
    const [chooser] = await Promise.all([
      other.waitForEvent('filechooser'),
      other.locator('#art-open').click(),
    ]);
    await chooser.setFiles({ name: 'project.zip', mimeType: 'application/zip', buffer: zip });
    await other.click('#art-confirm');
    await wire(other)('tab-connect').click();
    assert.equal(await wire(other)('tag').inputValue(), 'PLAYER-ONE');
    assert.equal(await wire(other)('y0').inputValue(), '3');
  }));
void test('Narrow touch and keyboard assignments, duplicate pin, shared returns and disconnect', () =>
  run(async (p) => {
    await enter(p);
    const w = wire(p);
    await w('tab-encoders').click();
    await w('manual').click();
    await field(p, 'name', 'Player 1');
    await w('common').check();
    await w('tab-connect').click();
    await w('pin').selectOption({ index: 1 });
    await w('action').fill('Up');
    await w('connect').click();
    await checkAccessibility(p, 'Connected signal and manual board');
    await w('target').selectOption({ index: 1 });
    await w('pin').selectOption({ index: 1 });
    await w('connect').click();
    await w('tab-checks').click();
    assert.match(await w('pane-checks').innerText(), /Duplicate pin/);
    await w('tab-connect').click();
    await w('disconnect').click();
    await p.setViewportSize({ width: 320, height: 800 });
    await w('target').selectOption({ index: 4 });
    await w('pin').selectOption({ index: 2 });
    await w('connect').tap();
    await field(p, 'tag', 'Return-A');
    const second = required(
      (
        await w('target')
          .locator('option')
          .evaluateAll((options) =>
            options.map((o) => o.getAttribute('value') ?? '').filter((x) => x.endsWith(':ground')),
          )
      )[1],
    );
    await w('target').selectOption(second);
    await w('via').selectOption({ index: 1 });
    await w('connect').tap();
    await w('tab-encoders').tap();
    await w('add-pin').tap();
    await w('tab-connect').tap();
    await w('connect').tap();
    assert.equal(await p.locator('#art-confirm').isVisible(), false);
    await w('list').tap();
    assert.match(await w('stage').innerText(), /Via Return-A/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await checkAccessibility(p, 'Narrow wiring worksheet');
    await w('target').selectOption({ index: 4 });
    await w('disconnect').tap();
    await p.locator('#art-cancel').tap();
    assert.equal(await w('tag').inputValue(), 'Return-A');
    await w('disconnect').tap();
    await p.locator('#art-confirm').tap();
    await w('target').selectOption(second);
    const retained = await w('tag').inputValue();
    await w('pin').selectOption({ index: 2 });
    await w('connect').tap();
    await p.locator('#art-confirm').tap();
    assert.equal(await w('tag').inputValue(), retained);
    assert.doesNotMatch(await w('stage').innerText(), /Via missing/);
  }));
