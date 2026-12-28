import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice } from './tests/workspace.mts';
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
