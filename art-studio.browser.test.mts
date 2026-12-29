import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page, Browser } from 'playwright';
import sharp from 'sharp';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice, tab, resizeBeforeMenu } from './tests/workspace.mts';
import { openGallery } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';

const options = {
  viewport: { width: 1360, height: 880 },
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
    const page = await (await browser.newContext(options)).newPage();
    page.setDefaultTimeout(10000);
    const errors: string[] = [],
      requests: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (req) => requests.push(req.url()));
    await page.goto('http://127.0.0.1:' + address.port);
    await page.locator('#studio-subject').waitFor();
    assert.ok(!requests.some((u) => u.includes('/editor/art-') || u.endsWith('/artwork.css')));
    await check(page, browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
const artwork = (page: Page) => (id: string) => page.locator('#art-' + id);
async function example(page: Page, linked = false) {
  await studioChoice(page, 'Cabinet');
  if (linked) await page.locator('#cab-bind').check();
  await page.locator('#cab-example').click();
  await page.locator('#cab-width').waitFor();
  await studioChoice(page, 'Artwork');
  await page.locator('#art-face').waitFor();
}
async function resizePanel(page: Page) {
  await studioChoice(page, 'Controller');
  await tab(page, 'panel');
  await page.locator('#width').fill('20');
  await page.locator('#width').press('Enter');
  await studioChoice(page, 'Artwork');
}
void test('standalone artwork follows the controller, with direct editing, cancel and history across workspaces', () =>
  run(async (page) => {
    const a = artwork(page),
      stage = a('canvas');
    await studioChoice(page, 'Artwork');
    assert.equal(await a('face').inputValue(), 'controller');
    await checkAccessibility(page, 'Standalone Artwork Studio');
    await a('text').click();
    assert.match(await a('status').innerText(), /1 layer$/);
    await a('lettering').fill('Orbit <1> & 2');
    await a('lettering').press('Enter');
    const stack = page.locator('.art-stack button');
    assert.match(await stack.first().innerText(), /Orbit <1> & 2/);
    assert.equal(await a('page').locator('[data-layer] text').textContent(), 'Orbit <1> & 2');
    const tool = (name: string) => a('tools').getByRole('button', { name, exact: true }).click();
    const drag = async (cancel: boolean) => {
      const box = required(await a('page').locator('[data-layer] text').boundingBox());
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 27, y + 14, { steps: 4 });
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
    };
    await drag(true);
    assert.equal(await a('x').inputValue(), '0');
    await drag(false);
    assert.ok(Number(await a('x').inputValue()) > 0);
    await a('undo').click();
    assert.equal(await a('x').inputValue(), '0');
    await a('redo').click();
    await a('reset').click();
    for (const [name, key] of [
      ['Scale', 'width'],
      ['Rotate', 'angle'],
      ['Crop', 'crop'],
    ] as const) {
      const before = Number(await a(key).inputValue());
      await tool(name);
      await stage.press('Shift+ArrowRight');
      assert.ok(Number(await a(key).inputValue()) > before);
    }
    await a('crop').fill('25');
    await a('crop').press('Enter');
    await a('angle').fill('90');
    await a('angle').press('Enter');
    await a('right').click();
    const visible = Number(await a('height').inputValue()) / 2;
    assert.ok(Math.abs(Number(await a('x').inputValue()) - (18 - visible) / 2) < 0.001);
    await a('zoom-in').click();
    await tool('Pan');
    await stage.press('ArrowRight');
    assert.ok(await stage.evaluate((el) => el.scrollLeft > 0));
    await stage.press('Home');
    await tool('Move');
    await a('reset').click();
    await a('lock').click();
    await stage.press('ArrowRight');
    assert.equal(await a('x').count(), 0);
    await a('lock').click();
    assert.equal(await a('x').inputValue(), '0');
    await a('duplicate').click();
    await a('down').click();
    assert.equal(await stack.last().getAttribute('aria-pressed'), 'true');
    await a('visibility').click();
    assert.equal(await a('page').locator('[data-layer]').count(), 1);
    await a('remove').click();
    await a('cancel').click();
    assert.equal(await stack.count(), 2);
    await a('remove').click();
    await a('confirm').click();
    assert.equal(await stack.count(), 1);
    await resizePanel(page);
    await a('undo').click();
    assert.equal(await stack.count(), 2);
    assert.match(await a('caption').innerText(), /20 ×/);
    await a('redo').click();
    assert.equal(await stack.count(), 1);
  }));
void test('mirrored span and marquee stay editable through resizing, snapshot changes, orbit and touch', () =>
  run(async (page) => {
    const a = artwork(page);
    await example(page, true);
    await a('face').selectOption('marquee');
    await a('text').click();
    await a('lettering').fill('SUNSET');
    await a('lettering').press('Enter');
    await a('face').selectOption('left');
    await a('pattern').click();
    await a('link-front').check();
    await a('mirror').check();
    await a('reset').click();
    const ink = a('page').locator('[data-layer]');
    assert.equal(await ink.count(), 4);
    const width = await a('width').inputValue();
    await studioChoice(page, 'Cabinet');
    const shell = page.locator('#cab-width');
    assert.equal(await shell.inputValue(), '38.5');
    await shell.fill('41');
    await shell.press('Enter');
    assert.equal(await shell.inputValue(), '41');
    await studioChoice(page, 'Artwork');
    assert.equal(await a('width').inputValue(), width);
    await a('views').locator('[data-view="3d"]').click();
    assert.equal(await ink.locator('text').first().textContent(), 'SUNSET');
    const before = await a('page').innerHTML();
    await a('canvas').press('ArrowLeft');
    assert.notEqual(await a('page').innerHTML(), before);
    await a('canvas').press('Home');
    await resizePanel(page);
    await a('tab-faces').click();
    assert.match(await a('pane-faces').innerText(), /Controller changed/);
    await page.locator('#d-mode').click();
    await resizeBeforeMenu(page, 320, 820);
    await a('face-right').tap();
    await a('tab-layers').tap();
    assert.equal(await a('face').inputValue(), 'right');
    await a('unlink').tap();
    assert.equal(await page.locator('.art-stack button').count(), 3);
    await a('views').locator('[data-view="2d"]').tap();
    const origin = Number(await a('x').inputValue());
    await a('canvas').press('ArrowRight');
    assert.equal(Number(await a('x').inputValue()), origin + 0.0625);
    await a('face').selectOption('left');
    assert.equal(await a('x').inputValue(), '0');
    await checkAccessibility(page, 'Artwork layers · narrow');
    await resizeBeforeMenu(page, 568, 320);
    await a('tab-faces').tap();
    await a('face-marquee').tap();
    assert.match(await a('caption').innerText(), /Marquee/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }));
void test('removing a decorated face requires confirmation and preserves the layer until measurements return', () =>
  run(async (page) => {
    const a = artwork(page);
    await example(page);
    await a('face').selectOption('marquee');
    await a('color').click();
    await studioChoice(page, 'Cabinet');
    const width = page.locator('#cab-width');
    const clear = async () => {
      await width.fill('');
      await width.press('Enter');
    };
    await clear();
    await page.locator('#cab-cancel').click();
    assert.equal(await width.inputValue(), '38.5');
    await clear();
    await page.locator('#cab-confirm').click();
    await studioChoice(page, 'Artwork');
    await a('tab-faces').click();
    assert.match(await a('pane-faces').innerText(), /Retained off sheet/);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-undo').click();
    await page.locator('#cab-redo').click();
    await page.locator('#cab-cancel').click();
    assert.equal(await width.inputValue(), '38.5');
    await studioChoice(page, 'Artwork');
    await a('face-marquee').click();
    const restored = a('page').locator('[data-face="marquee"] [data-layer]');
    assert.equal(await restored.count(), 1);
    // Reopen the loaded studio with the same selection and existing cabinet.
    for (let i = 0; i < 3; i++) {
      await studioChoice(page, 'Cabinet');
      await width.waitFor();
      await studioChoice(page, 'Artwork');
      await a('tab-faces').waitFor();
      assert.equal(await restored.count(), 1);
    }
  }));

void test('offline Artwork ZIP restores the whole build in a fresh profile, JSON supports relinking', () =>
  run(async (page, browser) => {
    await example(page);
    const a = artwork(page);
    await a('face').selectOption('left');
    const image = async (name: string, background: string) => ({
      name,
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 320, height: 600, channels: 3, background } })
        .png()
        .toBuffer(),
    });
    const original = await image('violet.png', '#741269');
    const replacement = await image('copper.png', '#ba6519');
    const choose = async (p: Page, action: string, file: typeof original) => {
      const [picker] = await Promise.all([
        p.waitForEvent('filechooser'),
        artwork(p)(action).click(),
      ]);
      await picker.setFiles(file);
    };
    await choose(page, 'image', original);
    await a('replace').waitFor();
    await a('link-front').check();
    await a('reset').click();
    await choose(page, 'replace', replacement);
    await page.locator('.art-stack').getByText('copper.png').waitFor();
    await a('undo').click();
    assert.match(await page.locator('.art-stack').innerText(), /violet.png/);
    await a('redo').click();
    await a('tab-project').click();
    await a('local').click();
    await a('message').filter({ hasText: 'Saved artwork revision 1' }).waitFor();
    const download = async (id: string, mimeType: string) => {
      const [file] = await Promise.all([page.waitForEvent('download'), a(id).click()]);
      return {
        name: file.suggestedFilename(),
        mimeType,
        buffer: await readFile(required(await file.path())),
      };
    };
    const json = await download('json', 'application/json');
    assert.doesNotMatch(json.buffer.toString(), /data:image/);
    const zip = await download('zip', 'application/zip');
    assert.ok(zip.buffer.includes(replacement.buffer));
    assert.ok(!zip.buffer.includes(original.buffer));
    await a('tab-layers').click();
    await a('text').click();
    await a('tab-project').click();
    await a('local').click();
    await a('confirm').click();
    await a('message').filter({ hasText: 'Saved artwork revision 2' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Artwork');
    await a('tab-project').click();
    await a('previous').click();
    await a('confirm').click();
    await a('face').waitFor();
    assert.equal(await page.locator('.art-stack button').count(), 1);

    // A new profile has no shared origin data. Only the Artwork modules are warm.
    const fresh = await browser.newPage(options);
    fresh.setDefaultTimeout(10000);
    const errors: string[] = [];
    fresh.on('pageerror', (e) => errors.push(e.message));
    await fresh.goto(page.url());
    await studioChoice(fresh, 'Artwork');
    const b = artwork(fresh);
    await b('tab-project').click();
    assert.ok(await b('load').isDisabled());
    await fresh.context().setOffline(true);
    await choose(fresh, 'open', json);
    await b('confirm').click();
    await b('face').selectOption('left');
    await b('relink').waitFor();
    assert.match(await b('message').innerText(), /Missing copper.png/);
    assert.match(await b('coverage').innerText(), /Original missing/);
    assert.ok(await b('image-fit').isDisabled());
    assert.doesNotMatch(await b('coverage').innerText(), /Spans trim/);
    await choose(fresh, 'relink', original);
    await b('message')
      .filter({ hasText: /match|different|original file/i })
      .waitFor();
    assert.ok(await b('relink').isVisible());
    await choose(fresh, 'relink', replacement);
    await b('relink').waitFor({ state: 'detached' });
    await b('tab-project').click();
    await b('build').selectOption('controller');
    await b('cancel').click();
    await b('cancel').waitFor({ state: 'detached' });
    assert.equal(await b('build').inputValue(), 'cabinet');
    await b('build').selectOption('controller');
    await b('confirm').click();
    await b('tab-layers').click();
    assert.equal(await b('face').inputValue(), 'controller');
    await fresh.locator('.art-stack button').first().click();
    assert.match(await b('coverage').innerText(), /Surface unavailable/);
    assert.ok(await b('image-fill').isDisabled());
    await b('tab-project').click();
    await choose(fresh, 'open', zip);
    await b('confirm').click();
    await b('face').waitFor();
    await b('face').selectOption('left');
    assert.equal(await b('page').locator('image[href^="blob:"]').count(), 2);
    assert.ok(await b('link-front').isChecked());
    assert.equal(await b('relink').count(), 0);
    await b('views').locator('[data-view="3d"]').click();
    assert.ok((await b('page').locator('image[href^="blob:"]').count()) > 0);
    await fresh.context().setOffline(false);
    await studioChoice(fresh, 'Cabinet');
    await fresh.locator('#cab-width').waitFor();
    assert.equal(await fresh.locator('#cab-width').inputValue(), '38.5');
    assert.deepEqual(errors, []);
  }));

void test('Image fit, fill and bleed report live bounds and ppi, respect locks and undo without changing the panel', () =>
  run(async (page) => {
    const a = artwork(page);
    await studioChoice(page, 'Artwork');
    // The workspace switch can resolve before the first face draw in WebKit and Firefox.
    const face = a('caption').filter({ hasText: '18 × 12 in' });
    await face.waitFor();
    const before = await face.textContent();
    assert.match(before ?? '', /Controller panel/);
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), a('image').click()]);
    await picker.setFiles({
      name: 'sky.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: {
          width: 1800,
          height: 600,
          channels: 4,
          background: { r: 55, g: 102, b: 157, alpha: 0.8 },
        },
      })
        .png()
        .toBuffer(),
    });
    const status = () => a('coverage').innerText();
    await a('image-fit').click();
    assert.equal(await a('width').inputValue(), '18');
    assert.equal(await a('height').inputValue(), '6');
    assert.match(await status(), /100 ppi · below 150 ppi target/);
    assert.match(await status(), /Trim gaps possible/);
    assert.match(await status(), /transparent pixels/);
    await a('width').fill('12');
    assert.match(await status(), /150 ppi · meets 150 ppi target/);
    await a('width').press('Enter');
    await a('x').fill('40');
    assert.match(await status(), /Outside trim/);
    await a('x').press('Enter');
    await a('crop').fill('25');
    await a('crop').press('Enter');
    await a('angle').fill('90');
    await a('angle').press('Enter');
    await a('flip').check();
    await a('image-fit').click();
    assert.equal(await a('x').inputValue(), '0');
    assert.equal(await a('width').inputValue(), '24');
    assert.equal(await a('height').inputValue(), '8');
    await a('image-fill').click();
    assert.match(await status(), /Extend for bleed or wrap/);
    assert.equal(await a('width').inputValue(), '108');
    assert.equal(await a('crop').inputValue(), '25');
    assert.equal(await a('angle').inputValue(), '90');
    assert.ok(await a('flip').isChecked());
    await a('image-bleed').click();
    assert.equal(await a('width').inputValue(), '109.5');
    assert.match(await status(), /Spans trim, bleed and wrap/);
    await a('undo').click();
    assert.equal(await a('width').inputValue(), '108');
    await a('redo').click();
    assert.equal(await a('width').inputValue(), '109.5');
    const committed = await status();
    await a('tools').getByRole('button', { name: 'Scale', exact: true }).click();
    const box = required(await a('page').locator('[data-layer] image').boundingBox());
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 42, y, { steps: 4 });
    assert.notEqual(await status(), committed);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await status(), committed);
    await a('opacity').fill('0');
    await a('opacity').press('Tab');
    assert.match(await status(), /Excluded from print/);
    for (const mode of ['fit', 'fill', 'bleed']) assert.ok(await a('image-' + mode).isDisabled());
    await a('tab-faces').click();
    await a('tab-layers').click();
    await a('opacity').fill('1');
    await a('opacity').press('Tab');
    assert.equal(await status(), committed);
    for (const mode of ['fit', 'fill', 'bleed']) assert.ok(await a('image-' + mode).isEnabled());
    await a('lock').click();
    assert.ok(await a('image-fit').isDisabled());
    assert.ok(await a('image-fill').isDisabled());
    await a('lock').click();
    await a('visibility').click();
    assert.match(await status(), /Excluded from print/);
    assert.doesNotMatch(await status(), /Spans trim/);
    await a('visibility').click();
    await resizeBeforeMenu(page, 360, 820);
    await a('tab-layers').tap();
    await a('image-fit').tap();
    assert.equal(await a('caption').textContent(), before);
    assert.ok(await a('pane-layers').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await checkAccessibility(page, 'Image sizing on a phone');
  }));

void test('Verified cutout edges follow the opening toggle at phone width in both themes', () =>
  run(async (page) => {
    await studioChoice(page, 'Artwork');
    const a = artwork(page);
    await a('face').waitFor();
    await resizeBeforeMenu(page, 360, 800);
    await a('tab-faces').tap();
    const edges = a('page').locator('.art-cutout');
    for (const theme of [0, 1]) {
      if (theme) await page.locator('#d-mode').click();
      assert.equal(await edges.count(), 9);
      const strokes = await edges
        .first()
        .locator('path')
        .evaluateAll((paths) =>
          paths.map((path) => [path.getAttribute('stroke'), path.getAttribute('vector-effect')]),
        );
      assert.deepEqual(strokes, [
        ['#101820', 'non-scaling-stroke'],
        ['#fff', 'non-scaling-stroke'],
      ]);
      await a('holes').uncheck();
      assert.equal(await edges.count(), 0);
      await a('holes').check();
    }
  }));

void test('Player names identify the artwork layer and its removal target', () =>
  run(async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await page.locator('#cab-width').waitFor();
    await studioChoice(page, 'Artwork');
    const a = artwork(page);
    const first = a('face').getByRole('option', { name: /Controller · Player 1/ });
    await a('face').selectOption(required(await first.getAttribute('value')));
    assert.doesNotMatch(await a('hint').innerText(), /arrow keys|Shift|Escape/);
    await a('color').click();
    const text = await page.locator('.art-stack button small').innerText();
    assert.equal(text, 'Controller · Player 1');
    await a('remove').click();
    const prompt = await page.locator('dialog[open]').innerText();
    assert.match(prompt, /Controller · Player 1/);
    assert.doesNotMatch(prompt, /controller-/);
    await a('cancel').click();
  }));
