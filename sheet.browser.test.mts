import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import { serve } from './scripts/serve.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';

void test('printed views retain scale and their editable copy restores offline in a fresh cabinet workspace', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  const dir = await mkdtemp(join(tmpdir(), 'arcade-sheet-'));
  const errors: string[] = [];
  try {
    const first = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      reducedMotion: 'reduce',
    });
    first.setDefaultTimeout(10000);
    first.on('pageerror', (err) => errors.push(err.message));
    await first.goto(origin);
    await studioChoice(first, 'Cabinet');
    await first.locator('#cab-bind').check();
    await first.locator('#cab-example').click();
    const front = first.locator('#cab-front');
    await front.fill('34');
    await front.press('Tab');
    const exported = first.waitForEvent('download');
    await menu(first, 'File', 'Export cabinet JSON');
    const expected = await readFile(required(await (await exported).path()), 'utf8');
    const sheet = first.waitForEvent('download');
    await first.locator('#cab-sheet').press('Enter');
    const filename = join(dir, 'plan.html');
    await (await sheet).saveAs(filename);
    await first.close();

    const printContext = await browser.newContext({
      hasTouch: true,
      viewport: { width: 320, height: 840 },
    });
    const print = await printContext.newPage();
    print.setDefaultTimeout(10000);
    print.on('pageerror', (err) => errors.push(err.message));
    const external: string[] = [];
    print.on('request', (r) => {
      if (/^https?:/.test(r.url())) external.push(r.url());
    });
    await print.goto(pathToFileURL(filename).href);
    assert.ok(await print.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await print.locator('svg[data-view]').count(), 3);
    await checkAccessibility(print, 'Cabinet reference sheets');
    await print.emulateMedia({ media: 'print' });
    for (const name of ['front', 'side', 'plan']) {
      const scale = await print
        .locator('svg[data-view="' + name + '"] [data-scale]')
        .evaluate((n) => {
          if (!(n instanceof SVGGElement)) throw Error('Expected an SVG group');
          const m = n.getScreenCTM();
          if (!m) throw Error('No sheet geometry');
          return [Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)];
        });
      assert.ok(required(scale[0]) > 0 && Math.abs(required(scale[0]) - required(scale[1])) < 1e-6);
    }
    await print.emulateMedia({ media: 'screen' });
    const paired = print.waitForEvent('download');
    await print.getByRole('link', { name: 'Save editable cabinet JSON' }).tap();
    const bytes = await readFile(required(await (await paired).path()));
    assert.equal(bytes.toString('utf8'), expected);
    assert.equal((await cabinetCodec.parse(expected)).shell.front, 34);
    assert.deepEqual(external, []);
    await print.close();

    const other = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    other.setDefaultTimeout(10000);
    other.on('pageerror', (err) => errors.push(err.message));
    await other.goto(origin);
    await studioChoice(other, 'Cabinet');
    await other.locator('#cab-blank').click();
    await other.locator('#cab-front').waitFor();
    await other.context().setOffline(true);
    await other
      .locator('#cab-file')
      .setInputFiles({ name: 'saved.json', mimeType: 'application/json', buffer: bytes });
    await other.locator('#cab-confirm').press('Enter');
    assert.equal(await other.locator('#cab-front').inputValue(), '34');
    const again = other.waitForEvent('download');
    await menu(other, 'File', 'Export cabinet JSON');
    assert.equal(await readFile(required(await (await again).path()), 'utf8'), expected);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
