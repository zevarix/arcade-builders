import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign } from './.build/editor/model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { tab, view, chooseControl, resizeBeforeMenu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';

void test('Trackball insert preview and mobile spinner measurements require explicit signed inputs', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
        viewport: { width: 1360, height: 870 },
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:' + address.port);
    const legacy = normalizeDesign({ ...defaultDesign(), parts: [], groups: [] });
    await page.evaluate(
      (d) => localStorage.setItem('arcade-planner/design-v1', JSON.stringify(d)),
      legacy,
    );
    await page.reload();
    await view(page, '2d');
    const get = async (v: number) =>
      page.evaluate((n) => localStorage.getItem('arcade-planner/design-v' + n), v);
    const read = async () => normalizeDesign(JSON.parse(required(await get(3))) as unknown);
    const apply = page.locator('#hardware-apply'),
      choice = page.locator('#hardware-profile'),
      dialog = page.locator('#hardware-dialog');
    const field = (id: string) => page.locator('#deck-' + id);
    await tab(page, 'controls');
    await page.click('#add-trackball');
    const ball = await page.locator('#part-list').inputValue();
    const before = await get(2);
    assert.ok(before);
    await page.click('#hardware-choose');
    await choice.selectOption('ultimarc-u-trak/without-trim-mm');
    await field('inserts').press('Space');
    assert.ok(await apply.isDisabled());
    await field('bore').fill('6.35');
    await field('blind').fill('8');
    for (const [i, [x, y]] of (
      [
        [-2, -58],
        [57, 1],
        [1, 59],
        [-58, 2],
      ] as const
    ).entries()) {
      await field('x' + (i + 1)).fill(String(x));
      await field('y' + (i + 1)).fill(String(y));
    }
    assert.match(await page.locator('#hardware-feedback').innerText(), /Adjacent distances/);
    assert.equal(await get(3), null);
    assert.equal(await get(2), before);
    await field('blind').fill('25');
    assert.ok(await apply.isDisabled());
    await field('blind').fill('8');
    await apply.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    const saved = await read();
    assert.equal(saved.parts.find((p) => p.id === ball)?.mounts?.length, 4);
    await page.click('#undo');
    assert.equal(await get(2), before);
    assert.equal(await get(3), null);
    await page.click('#redo');
    assert.deepEqual(await read(), saved);
    await chooseControl(page, ball);
    await page.click('#hardware-choose');
    assert.ok(await field('inserts').isVisible());
    assert.equal(await field('inserts').isChecked(), false);
    await field('inserts').check();
    await field('bore').fill('5');
    await page.keyboard.press('Escape');
    assert.deepEqual(await read(), saved);
    await tab(page, 'controls');
    await page.click('#add-spinner');
    const spinner = await page.locator('#part-list').inputValue();
    await resizeBeforeMenu(page, 390, 844);
    await page.locator('#hardware-choose').tap();
    await choice.selectOption('ultimarc-spintrak/large');
    await field('opening').tap();
    await field('hole').fill('28');
    await field('envelope').tap();
    assert.ok(await apply.isDisabled());
    for (const [key, n] of Object.entries({
      width: 55,
      depth: 66,
      height: 70,
      'offset-x': -3,
      'offset-y': 0,
    }))
      await field(key).fill(String(n));
    assert.match(await page.locator('#hardware-hole-preview').innerText(), /measured/);
    await checkAccessibility(page, 'Measured spinner hardware on phone');
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await apply.tap();
    await dialog.waitFor({ state: 'hidden' });
    const edited = await read(),
      dial = required(edited.parts.find((p) => p.id === spinner));
    assert.equal(dial.hole, 28 / 25.4);
    assert.equal(dial.underside?.offsetX, -3 / 25.4);
    await page.reload();
    await page.locator('#studio-subject').waitFor();
    assert.deepEqual(await read(), edited);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
