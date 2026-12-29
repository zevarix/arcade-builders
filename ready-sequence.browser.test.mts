import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice } from './tests/workspace.mts';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';

void test('Workshop Ready steps change the cut line and print matching offline labels for one cabinet revision', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const ctx = await browser.newContext({
      hasTouch: true,
      viewport: { width: 1360, height: 880 },
      reducedMotion: 'reduce',
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(16000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Cabinet');
    await page.selectOption('#cab-starter', 'wide');
    await page.click('#cab-example');
    await page.locator('#cab-ready').press('Enter');
    await page.locator('#ready-sequence').press('Enter');
    const view = page.locator('#ready-cut-view');
    const input = view.locator('#ready-cut-1');
    assert.match(await view.locator('.wr-cut-key').first().innerText(), /^\d+ \S+/);
    await input.waitFor();
    await page.setViewportSize({ width: 360, height: 812 });
    await ctx.setOffline(true);
    const line = view.locator('svg path').first();
    const initial = await line.getAttribute('d');
    assert.ok(initial);
    const previous = view.getByRole('button', { name: 'Previous cut' }).first();
    assert.ok(await previous.isDisabled());
    await view.getByRole('button', { name: 'Next cut' }).first().tap();
    assert.notEqual(await line.getAttribute('d'), initial);
    assert.match(await input.inputValue(), /Cut 2/);
    const second = await line.getAttribute('d');
    const active = view.locator('.wr-current');
    async function checkCut(number: number) {
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );
      const instruction = await active.locator('[aria-live]').innerText();
      assert.ok(instruction.includes('Cut ' + number) && instruction.includes('Retain · From'));
      assert.ok(
        await active.evaluate((el) => {
          const body = el.closest('.dialog-body')?.getBoundingClientRect();
          return (
            !!body &&
            [...el.querySelectorAll('svg path, select, button, [aria-live]')].every((item) => {
              const r = item.getBoundingClientRect();
              return (
                r.top >= body.top - 1 &&
                r.bottom <= body.bottom + 1 &&
                r.left >= body.left - 1 &&
                r.right <= body.right + 1
              );
            })
          );
        }),
      );
    }
    await checkCut(2);
    await page.setViewportSize({ width: 844, height: 390 });
    await checkCut(2);
    assert.equal(await line.getAttribute('d'), second);
    const next = view.getByRole('button', { name: 'Next cut' }).first();
    await next.tap();
    await checkCut(3);
    const third = await line.getAttribute('d');
    assert.notEqual(third, second);
    await previous.press('Enter');
    await checkCut(2);
    assert.equal(await line.getAttribute('d'), second);
    await next.press('Enter');
    await checkCut(3);
    assert.equal(await line.getAttribute('d'), third);
    await previous.press('Enter');
    await page.setViewportSize({ width: 360, height: 812 });
    await previous.press('Enter');
    assert.equal(await line.getAttribute('d'), initial);
    await input.selectOption({ index: 3 });
    assert.match(await input.inputValue(), /Cut 4/);
    assert.ok(await view.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await checkAccessibility(page, 'Workshop Ready cut sequence on a phone');
    async function get(id: string) {
      const pending = page.waitForEvent('download');
      await page.locator('#ready-save-' + id).tap();
      const file = await pending;
      const html = await readFile(required(await file.path()), 'utf8');
      assert.doesNotMatch(html, /<script|<img/);
      assert.match(html, /P01/);
      const revision = required(/Workshop revision · ([a-f0-9]{64})/.exec(html)?.[1]);
      assert.ok(file.suggestedFilename().includes(revision.slice(0, 12)));
      return { revision, html };
    }
    const cuts = await get('sequence');
    const labels = await get('labels');
    assert.equal(cuts.revision, labels.revision);
    assert.match(cuts.html, /S1 · Cut 1/);
    assert.match(cuts.html, /Blank key/);
    assert.match(labels.html, /Mark inside/);
    assert.match(labels.html, /Part labels/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('A wider stock study stays temporary until saved from Workshop Ready', () =>
  inStudio('phone', async (page) => {
    const gallery = await openGallery(page);
    await gallery.getByRole('searchbox').fill('off-road');
    await gallery.locator('[data-preset="off-road"]').press('Enter');
    await gallery.getByRole('button', { name: 'Use cabinet' }).press('Enter');
    await gallery.waitFor({ state: 'hidden' });
    const before = await exportCabinet(page);
    const sheet = page.locator('#blank-editor[open]');
    const ready = page.locator('#ready-dialog[open]');
    async function compare(width: number) {
      const open = page.locator('dialog[open]').last();
      await open
        .locator('summary')
        .filter({ hasText: 'Compare sheet sizes and grain' })
        .press('Enter');
      const setting = width + ' in × 96 in · Lock grain';
      await open.locator('summary').filter({ hasText: setting }).press('Enter');
      const use = open.getByRole('button', { name: 'Use sheet and grain settings · ' + setting });
      await use.waitFor();
      assert.ok(await open.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      await use.press('Enter');
    }
    await page.locator('#cab-blanks').press('Enter');
    await sheet.waitFor();
    assert.match(await sheet.innerText(), /Workshop defaults/);
    await compare(60);
    assert.equal(await sheet.locator('#blank-width').inputValue(), '60');
    assert.equal(await sheet.locator('#blank-kerf').inputValue(), '0.125');
    assert.equal(await sheet.locator('#blank-rotate').isChecked(), false);
    assert.match(await sheet.getByRole('status').innerText(), /Temporary preview/);
    assert.match(await sheet.innerText(), /Back[^\n]*Too large in either orientation/i);
    await checkAccessibility(page, 'Temporary 60 inch sheet on a phone');
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    await page.locator('#cab-ready').press('Enter');
    await page.locator('#ready-stock').press('Enter');
    assert.equal(await ready.locator('#ready-width').inputValue(), '48');
    await ready.locator('#ready-kerf').fill('0.15');
    await compare(72);
    assert.equal(await ready.locator('#ready-width').inputValue(), '72');
    assert.equal(await ready.locator('#ready-kerf').inputValue(), '0.15');
    await ready.locator('.wr-tools > summary').press('Enter');
    await ready.locator('#ready-local').press('Enter');
    const saved = ready.locator('#ready-status').filter({ hasText: 'saved on device' });
    await saved.waitFor();
    const revision = required(/Workshop ([a-f0-9]{12})/.exec(await saved.innerText())?.[1]);
    await page.locator('#ready-close').press('Enter');
    await ready.waitFor({ state: 'hidden' });
    await page.locator('#cab-blanks').press('Enter');
    await sheet.waitFor();
    assert.ok((await sheet.innerText()).includes('Saved Workshop revision ' + revision));
    assert.equal(await sheet.locator('#blank-width').inputValue(), '72');
    assert.equal(await sheet.locator('#blank-kerf').inputValue(), '0.15');
    assert.doesNotMatch(await sheet.innerText(), /Temporary preview|Back[^\n]*Too large/i);
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    assert.deepEqual(await exportCabinet(page), before);
  }));
