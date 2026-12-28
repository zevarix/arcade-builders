import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { readArtZip } from './.build/editor/editor/art-archive.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

void test('art print delivers offline roll and tiled SVG handoffs from a cabinet', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-width').waitFor();
    await studioChoice(page, 'Artwork');
    await page.locator('#art-tab-faces').click();
    await page.locator('#art-face-marquee').click();
    await page.locator('#art-tab-layers').click();
    await page.locator('#art-pattern').click();
    await page.locator('#art-tab-print').press('Enter');
    const field = (id: string) => page.locator('#art-print-' + id);
    const output = field('export');
    await output.waitFor();
    // All remaining controls, layout changes and exports must work offline.
    await page.context().setOffline(true);
    await field('bleed').fill('0.25');
    await field('bleed').press('Enter');
    await page.locator('#art-undo').click();
    assert.equal(await field('bleed').inputValue(), '0.125');
    await page.locator('#art-redo').click();
    assert.equal(await field('bleed').inputValue(), '0.25');
    await field('width').fill('6');
    await field('width').press('Enter');
    assert.ok(await output.isDisabled());
    assert.match(await page.locator('#art-pane-print').innerText(), /does not fit/);
    await page.locator('#art-undo').click();
    assert.equal(await field('width').inputValue(), '54');
    assert.ok(await output.isEnabled());

    async function reopen(touch = false) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        touch ? output.tap() : output.click(),
      ]);
      assert.equal(download.suggestedFilename(), 'artwork-print.zip');
      const entries = readArtZip(await readFile(required(await download.path())));
      const file = (suffix: string) =>
        new TextDecoder().decode(
          required(
            entries.get(
              required(
                [...entries.keys()].find((key) => key.endsWith(suffix)),
                suffix,
              ),
            ),
          ),
        );
      const inspect = (suffix: string) =>
        page.evaluate((source) => {
          const svg = new DOMParser().parseFromString(source, 'image/svg+xml');
          if (svg.querySelector('.art-cutout')) throw Error('Preview guides in print output');
          const root = svg.documentElement;
          if (root.localName !== 'svg' || svg.querySelector('parsererror'))
            throw Error('Invalid print SVG');
          return {
            width: root.getAttribute('width'),
            height: root.getAttribute('height'),
            title: svg.querySelector('title')?.textContent,
            trim: svg.querySelector('#trim')?.getAttribute('d'),
            layers: svg.querySelectorAll('[data-layer]').length,
          };
        }, file(suffix));
      return { file, inspect, entries };
    }
    const roll = await reopen();
    const proof = await roll.inspect('proof.svg');
    assert.match(proof.title ?? '', /scaled/i);
    assert.ok(proof.layers > 0);
    const ink = await roll.inspect('-marquee-print.svg');
    assert.deepEqual([ink.width, ink.height], ['37.5in', '8.5in']);
    assert.ok(ink.layers > 0);
    assert.equal(ink.trim, undefined);
    const cuts = await roll.inspect('-marquee-cuts.svg'),
      guides = await roll.inspect('-marquee-guides.svg');
    assert.equal(cuts.trim, 'M0 0h37v8H0Z');
    assert.equal(guides.trim, cuts.trim);
    assert.equal(cuts.layers, 0);
    assert.equal((await roll.inspect('roll-001.svg')).width, '54in');
    assert.match(roll.file('readme.txt'), /100%/);

    await page.setViewportSize({ width: 320, height: 820 });
    await field('mode').selectOption('tile');
    await field('letter').tap();
    assert.equal(await field('width').inputValue(), '8.5');
    await field('next').tap();
    assert.match(await page.locator('#art-pane-print').innerText(), /Page 2 of/);
    const tiled = await reopen(true);
    const tile = await tiled.inspect('tile-001.svg');
    assert.deepEqual([tile.width, tile.height], ['8.5in', '11in']);
    assert.ok(tiled.entries.has('tile-002.svg'));
    assert.ok(!tiled.entries.has('roll-001.svg'));
    assert.equal((await tiled.inspect('-marquee-cuts.svg')).trim, cuts.trim);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
