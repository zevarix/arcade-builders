import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import sharp from 'sharp';
import { createPart, defaultDesign, normalizeDesign } from './.build/editor/model.mjs';
import { applyDeckReference } from './.build/editor/hardware/deck-profiles.mjs';
import { measureDeck } from './.build/editor/editor/deck-measurements.mjs';
import { buildDxfPackage } from './.build/editor/editor/dxf-model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { menu, tab, view, chooseControl, resizeBeforeMenu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { component, parseDesign, required } from './tests/tooling-helpers.mts';

async function run(check: (page: Page) => Promise<void>) {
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
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
void test('drill PNG keeps an edge mount clear of both caption lines', () =>
  run(async (page) => {
    const design = normalizeDesign({
      ...defaultDesign(),
      version: 3,
      groups: [],
      panel: { ...defaultDesign().panel, width: 4, depth: 4, radius: 0 },
      parts: [
        {
          ...createPart('button', 'center', 2, 2, 'Center'),
          mounts: [{ kind: 'through', diameter: 0.125, offsetX: 0.04, offsetY: -1.6 }],
        },
      ],
    });
    await page.locator('#file').setInputFiles({
      name: 'edge.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(design)),
    });
    await page.locator('#status').filter({ hasText: 'Design imported.' }).waitFor();
    await view(page, 'drill');
    const [file] = await Promise.all([page.waitForEvent('download'), menu(page, 'Export', 'PNG')]);
    const png = await readFile(required(await file.path()));
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, info.height);
    const scale = info.width / 4;
    let edge = 0,
      interior = 0;
    for (let row = Math.floor(0.32 * scale); row < 0.48 * scale; row++)
      for (let col = Math.floor(1.96 * scale); col < 2.12 * scale; col++) {
        if (required(data[row * info.width + col]) >= 128) continue;
        const r = Math.hypot((col + 0.5) / scale - 2.04, (row + 0.5) / scale - 0.4);
        if (r < 0.044) interior++;
        if (Math.abs(r - 0.0625) < 0.01) edge++;
      }
    assert.ok(edge > 0, 'the mount outline must remain');
    assert.equal(interior, 0, 'caption ink must stay out of the bore');
  }));

void test('Trackball insert preview and mobile spinner measurements require explicit signed inputs', () =>
  run(async (page) => {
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
    await tab(page, 'selected');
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
    await tab(page, 'selected');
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
  }));

void test('a grouped U-Trak and SpinTrak keep the chosen bore, blind inserts and omissions across drawings and JSON', () =>
  run(async (page) => {
    const base = defaultDesign();
    const pair = normalizeDesign({
      ...base,
      version: 2,
      panel: { ...base.panel, width: 20, depth: 12 },
      parts: [createPart('trackball', 'ball', 5, 6), createPart('spinner', 'dial', 14, 6)],
      groups: [{ id: 'pair', label: 'Pair', members: ['ball', 'dial'] }],
    });
    const dial = applyDeckReference(pair, 'dial', 'ultimarc-spintrak', 'large');
    const metric = applyDeckReference(dial, 'ball', 'ultimarc-u-trak', 'with-trim-alternate-mm');
    // Independent fixture readings, not a manufacturer's hole pattern.
    const { design } = measureDeck(metric, 'ball', {
      inserts: {
        diameter: 6.35,
        depth: 8,
        centers: [
          { x: -2, y: -58 },
          { x: 57, y: 1 },
          { x: 1, y: 59 },
          { x: -58, y: 2 },
        ],
      },
    });
    const read = async () =>
      parseDesign(
        required(await page.evaluate(() => localStorage.getItem('arcade-planner/design-v3'))),
      );
    async function open(buffer: Buffer) {
      await page
        .locator('#file')
        .setInputFiles({ name: 'mixed.json', mimeType: 'application/json', buffer });
      await page.locator('#status').filter({ hasText: 'Design imported.' }).waitFor();
    }
    async function download(section: string, action: string) {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        menu(page, section, action),
      ]);
      return readFile(required(await file.path()));
    }
    await open(Buffer.from(JSON.stringify(design)));
    await view(page, '2d');
    await chooseControl(page, 'ball');
    await page.locator('#hardware-choose').click();
    await page.locator('#hardware-dialog').waitFor();
    const choice = page.locator('#hardware-profile');
    assert.equal(await choice.inputValue(), 'ultimarc-u-trak/with-trim-alternate-mm');
    await choice.selectOption('ultimarc-u-trak/with-trim-alternate-in');
    assert.equal(component(await read(), 'ball').hole, 90 / 25.4);
    await page.locator('#hardware-apply').press('Enter');
    await page.locator('#hardware-dialog').waitFor({ state: 'hidden' });
    const applied = await read();
    assert.equal(component(applied, 'ball').hole, 3.5);
    assert.deepEqual(component(applied, 'ball').mounts, component(design, 'ball').mounts);
    assert.deepEqual(component(applied, 'dial'), component(design, 'dial'));
    await page.locator('[data-id="dial"]').press('ArrowRight');
    const moved = await read(),
      ball = component(moved, 'ball'),
      spinner = component(moved, 'dial');
    assert.ok(ball.x > 5);
    assert.equal(ball.x - 5, spinner.x - 14);
    assert.equal(spinner.hole, null);
    assert.deepEqual(moved.groups, design.groups);
    await page.locator('#undo').click();
    assert.deepEqual(await read(), applied);
    await page.locator('#undo').click();
    assert.deepEqual(await read(), design);
    await page.locator('#redo').click();
    await page.locator('#redo').click();
    assert.deepEqual(await read(), moved);
    await view(page, '3d');
    await page.locator('#model-stage [data-raised="ball"] [data-grip="ball"]').waitFor();
    const knob = page.locator('#model-stage [data-raised="dial"]');
    assert.equal(await knob.getAttribute('data-raised-evidence'), 'illustrative');
    assert.equal(await knob.locator('[data-grip]').count(), 0);
    assert.ok((await knob.locator('ellipse').count()) > 0);
    await view(page, 'drill');
    const svg = (await download('Export', 'SVG')).toString();
    assert.match(svg, /data-part="ball"[^]*?<circle[^>]*r="1\.75"/);
    assert.doesNotMatch(svg, /data-part="dial"|data-mount=/);
    assert.match(svg, /Omitted 1 unknown opening, 4 blind cuts<\/text>/);
    const png = await download('Export', 'PNG');
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, 3000);
    assert.equal(info.height, 1800);
    const ink = (x: number, y: number, r: number) => {
      for (let row = Math.round(150 * y) - r; row <= Math.round(150 * y) + r; row++) {
        const start = row * info.width + Math.round(150 * x) - r;
        if (data.subarray(start, start + 2 * r + 1).some((pixel) => pixel < 128)) return true;
      }
      return false;
    };
    assert.ok(ink(ball.x + 1.75, ball.y, 2));
    assert.ok(!ink(ball.x + 1.5, ball.y, 2));
    assert.ok(!ink(spinner.x, spinner.y, 145));
    const json = await download('File', 'Save JSON');
    assert.deepEqual(parseDesign(json.toString()), moved);
    const schedule = buildDxfPackage(moved, 'in').schedule;
    assert.deepEqual(schedule.omittedOpenings, [{ partId: 'dial', label: spinner.label }]);
    const operations = schedule.files.flatMap((f) => f.operations);
    assert.deepEqual(
      operations.filter((op) => op.layer === 'PRIMARY_OPENINGS').map((op) => op.source),
      [{ kind: 'opening', partId: 'ball' }],
    );
    assert.equal(operations.filter((op) => op.layer === 'BLIND_MOUNTS').length, 4);
    await page.locator('#undo').click();
    await resizeBeforeMenu(page, 390, 844);
    await open(json);
    assert.deepEqual(await read(), moved);
  }));
