import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { parseEnclosureFile } from './.build/editor/editor/enclosure-measurements.mjs';
import { required } from './tests/tooling-helpers.mts';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { tab, studioChoice, resizeBeforeMenu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { captureFailure } from './tests/browser-diagnostics.mts';

void test('Board socket locator tracks millimeter placement, rotation and swaps on desktop and narrow screens', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  const context = await browser.newContext({
    ...touchContext,
    viewport: { width: 1360, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const field = (key: string) => page.locator('#enclosure-' + key);
  const pcb = (key: string) => field('install-pcb-' + key);
  async function measure(values: Record<string, number>) {
    for (const [key, value] of Object.entries(values)) await field(key).fill(String(value));
    await field('preview').click();
    await field('status').filter({ hasText: 'Measurement preview updated' }).waitFor();
    await page.locator('#enclosure-close:enabled').waitFor();
  }
  try {
    await page.goto('http://127.0.0.1:' + address.port);
    await studioChoice(page, 'Millimeters');
    await tab(page, 'panel');
    await page.locator('#plan-enclosure').click();
    await field('expand').click();
    await field('body-kind').selectOption('rectangular');
    await field('pose-kind').selectOption('measured');
    await measure({
      width: 508,
      depth: 355.6,
      rearTop: 76.2,
      frontTop: 76.2,
      wallThickness: 12.7,
      baseThickness: 12.7,
      x: 25.4,
      y: 25.4,
      zRear: 95.25,
      zFront: 95.25,
    });
    await field('interior-kind').selectOption('measured');
    await measure({
      interiorX: 12.7,
      interiorY: 12.7,
      interiorZ: 12.7,
      interiorWidth: 482.6,
      interiorDepth: 330.2,
      interiorHeight: 63.5,
    });
    await field('install-item').selectOption('+pcb');
    const detail = pcb('sockets'),
      toggle = detail.locator('summary');
    await toggle.press('Enter');
    assert.match(await detail.innerText(), /Enter X and Y/);
    await pcb('x').fill('40');
    await pcb('y').fill('50');
    assert.match(await detail.innerText(), /USB-B · right · X 136.3 mm · Y 66.256 mm/);
    assert.match(await detail.innerText(), /USB-C · right · X 136.3 mm · Y 80.256 mm/);
    assert.deepEqual(await detail.locator('svg text').allTextContents(), ['A', 'B', 'C']);
    assert.equal(await detail.locator('svg circle').count(), 4);
    await pcb('turn').selectOption('90');
    assert.match(await detail.innerText(), /USB-B · front · X 69.054 mm · Y 146.3 mm/);
    await resizeBeforeMenu(page, 390, 844);
    assert.ok(
      await detail.locator('svg').evaluate((svg) => {
        const frame = svg.getBoundingClientRect();
        return Array.from(svg.querySelectorAll('text')).every((letter) => {
          const glyph = letter.getBoundingClientRect();
          return (
            glyph.top >= frame.top &&
            glyph.bottom <= frame.bottom &&
            glyph.left >= frame.left &&
            glyph.right <= frame.right
          );
        });
      }),
      'Turned socket labels must stay within the top view.',
    );
    await pcb('profile').selectOption('mini-75-pt');
    assert.match(await detail.innerText(), /USB-C · right · X 64 mm · Y 65.7 mm/);
    assert.doesNotMatch(await detail.innerText(), /USB-B/);
    assert.deepEqual(await detail.locator('svg text').allTextContents(), ['A', 'C']);
    assert.ok(await detail.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
    await pcb('pass-plug').fill('10');
    await pcb('profile').selectOption('mini-70');
    assert.match(await detail.innerText(), /USB-C · right · X 64 mm · Y 62.6 mm/);
    assert.deepEqual(await detail.locator('svg text').allTextContents(), ['C']);
    assert.equal(await detail.locator('svg circle').count(), 4);
    assert.ok(await pcb('pass-plug').isHidden());
    assert.equal(await pcb('pass-plug').inputValue(), '');
    assert.equal(await pcb('rise').inputValue(), '');
    assert.ok(await detail.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
    await toggle.tap();
    assert.equal(await detail.locator('svg').isVisible(), false);
    await toggle.tap();
    await pcb('profile').selectOption('basic-54');
    assert.equal(await pcb('rise').inputValue(), '');
    assert.equal(await pcb('plug').inputValue(), '');
    await pcb('x').fill('');
    assert.doesNotMatch(await detail.innerText(), /NaN|Infinity| · X [0-9]/);
    await checkAccessibility(page, 'Board socket alignment');
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
});

void test('Paired PCB variants retain distinct rotations, fitted envelopes and plug clearances on reopen', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  const errors: string[] = [];
  const url = 'http://127.0.0.1:' + address.port;
  async function open(page: Page) {
    await studioChoice(page, 'Millimeters');
    await tab(page, 'panel');
    await page.locator('#plan-enclosure').click();
    const field = (key: string) => page.locator('#enclosure-' + key);
    const pcb = (key: string) => field('install-pcb-' + key);
    await field('expand').click();
    async function status(text: string) {
      await field('status').filter({ hasText: text }).waitFor();
      await page.locator('#enclosure-close:enabled').waitFor();
    }
    async function snapshot() {
      const [file] = await Promise.all([page.waitForEvent('download'), field('export').click()]);
      const buffer = await readFile(required(await file.path()));
      const saved = await parseEnclosureFile(buffer.toString('utf8'));
      assert.equal(saved.schemaVersion, 2);
      const plan = required(saved.measurements.installation);
      return { saved, buffer, boards: required(plan.boards), volumes: plan.volumes };
    }
    return { field, pcb, status, snapshot, picker: field('install-item') };
  }
  async function start(narrow = false) {
    const context = await browser.newContext({
      ...touchContext,
      viewport: narrow ? touchContext.viewport : { width: 1360, height: 900 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    return page;
  }
  // Expected USB-C edge locations in millimeters use each bare outline, independent
  // of the measured overhangs or the size of either installed plug.
  const placements = [
    ['advanced-56-pt', 30, 28, '90', 'front', 45.054, 124.3],
    ['basic-54', 120, 28, '180', 'left', 120, 50.453],
    ['basic-54-pt', 235, 28, '270', 'rear', 257.857, 28],
    ['mini-75-pt', 322, 28, '180', 'front', 361.3, 52],
    ['advanced-56-pt', 30, 161, '270', 'rear', 60.256, 161],
    ['basic-54', 120, 161, '0', 'right', 216.3, 183.857],
    ['basic-54-pt', 235, 161, '90', 'front', 257.453, 257.3],
    ['mini-75-pt', 322, 161, '270', 'left', 322, 200.3],
  ] as const;
  try {
    const page = await start();
    const { field, pcb, picker, status, snapshot } = await open(page);
    await field('modular').click();
    await page.locator('#modular-variant').selectOption('osm');
    await page.locator('#modular-width').fill('408');
    await page.locator('#modular-apply').click();
    await status('Custom modular plan');
    const ids: string[] = [];
    async function preview() {
      await field('preview').click();
      await status('Installation preview updated');
    }
    for (const [i, [profile, x, y, turn]] of placements.entries()) {
      await picker.selectOption('+pcb');
      await pcb('profile').selectOption(profile);
      await pcb('turn').selectOption(turn);
      await pcb('label').fill('Test ' + (i + 1));
      for (const [key, n] of Object.entries({
        x,
        y,
        z: 12,
        left: 1,
        right: 2,
        front: 3,
        rear: 4,
        rise: 10 + i,
        drop: 2,
        plug: 6 + i,
        bend: 3,
      }))
        await pcb(key).fill(String(n));
      if (profile.endsWith('-pt')) await pcb('pass-plug').fill(String(4 + i));
      await preview();
      ids.push(await picker.inputValue());
    }
    const original = await snapshot();
    assert.equal(new Set(ids).size, placements.length);
    assert.deepEqual(
      original.boards.map((b) => b.id),
      ids,
    );
    for (const [i, [profile, x, y, turn, side]] of placements.entries()) {
      const b = required(original.boards[i]);
      assert.deepEqual(
        [b.profile, b.x, b.y, b.turn, b.rise, b.plug, b.passPlug],
        [
          profile,
          x / 25.4,
          y / 25.4,
          turn,
          (10 + i) / 25.4,
          (6 + i) / 25.4,
          profile.endsWith('-pt') ? (4 + i) / 25.4 : null,
        ],
      );
      const volume = (key: string) => {
        const v = required(original.volumes.find((v) => v.id === 'pcb-' + b.id + '-' + key));
        assert.ok(v.state === 'measured' && v.geometry.kind === 'assembly-box');
        return v.geometry;
      };
      const axis = side === 'left' || side === 'right' ? 'width' : 'depth';
      const plug = volume(profile === 'mini-75-pt' ? 'rearplug' : 'rightplug');
      assert.equal(plug[axis], b.plug);
      const body = volume('body');
      assert.ok(Math.abs(body.height * 25.4 - (12 + i)) < 1e-8);
      const width = profile === 'mini-75-pt' ? 55 : 96.3;
      const depth = profile === 'mini-75-pt' ? 24 : 45.31;
      const across = turn === '0' || turn === '180';
      assert.ok(Math.abs(body.width * 25.4 - (across ? width + 3 : depth + 7)) < 1e-8);
      assert.ok(Math.abs(body.depth * 25.4 - (across ? depth + 7 : width + 3)) < 1e-8);
      if (b.passPlug !== null)
        assert.equal(volume('leftplug')[across ? 'width' : 'depth'], b.passPlug);
    }
    const conflict = /Conflict.*Test 1 .*Test 2 .*USB-C/;
    await picker.selectOption(required(ids[1]));
    assert.doesNotMatch(await field('install-detail').innerText(), conflict);
    await pcb('profile').selectOption('mini-75-pt');
    assert.equal(await pcb('plug').inputValue(), '');
    await field('revert').click();
    assert.deepEqual((await snapshot()).saved, original.saved);
    await pcb('plug').fill('85');
    await preview();
    const changed = await snapshot();
    const expected = structuredClone(original.boards);
    required(expected[1]).plug = 85 / 25.4;
    assert.deepEqual(changed.boards, expected);
    const siblings = (s: typeof original) =>
      s.volumes.filter((v) => !v.id.startsWith('pcb-' + required(ids[1]) + '-'));
    assert.deepEqual(siblings(changed), siblings(original));
    assert.match(await field('install-detail').innerText(), conflict);
    await field('undo').click();
    assert.deepEqual((await snapshot()).saved, original.saved);
    await field('redo').click();
    assert.deepEqual((await snapshot()).saved, changed.saved);
    await field('save').click();
    await status('Saved enclosure');
    await field('close').click();
    await page.reload();
    const local = await open(page);
    assert.deepEqual((await local.snapshot()).saved, changed.saved);
    const restored = await open(await start(true));
    await restored.field('import').setInputFiles({
      name: 'paired-boards.enclosure.json',
      mimeType: 'application/json',
      buffer: changed.buffer,
    });
    await restored.status('Imported enclosure preview');
    assert.deepEqual((await restored.snapshot()).saved, changed.saved);
    const details = restored.pcb('sockets');
    for (const [i, [profile, , , turn, side, x, y]] of placements.entries()) {
      await restored.picker.selectOption(required(ids[i]));
      assert.equal(await restored.pcb('profile').inputValue(), profile);
      assert.equal(await restored.pcb('turn').inputValue(), turn);
      assert.equal(await restored.pcb('rise').inputValue(), String(10 + i));
      assert.equal(await restored.pcb('plug').inputValue(), String(i === 1 ? 85 : 6 + i));
      if (i === 1) assert.match(await restored.field('install-detail').innerText(), conflict);
      if (i === 0) await details.locator('summary').click();
      assert.ok(
        (await details.innerText()).includes(
          'USB-C · ' + side + ' · X ' + x + ' mm · Y ' + y + ' mm',
        ),
        profile + ' ' + turn,
      );
    }
    // Shorten just the conflicting plug after import to prove this is still an editable plan.
    await restored.picker.selectOption(required(ids[1]));
    await restored.pcb('plug').fill('7');
    await restored.field('preview').click();
    await restored.status('Installation preview updated');
    assert.doesNotMatch(await restored.field('install-detail').innerText(), conflict);
    const corrected = await restored.snapshot();
    assert.deepEqual(corrected.boards, original.boards);
    assert.deepEqual(siblings(corrected), siblings(original));
    // Replace just one of the two Minis. The other keeps its passthrough,
    // STEP overrides and port axis. Reopening must preserve both revisions.
    const mini = required(ids[3]);
    await restored.picker.selectOption(mini);
    await restored.pcb('profile').selectOption('mini-70');
    await restored.field('revert').click();
    assert.deepEqual((await restored.snapshot()).saved, corrected.saved);
    await restored.pcb('profile').selectOption('mini-70');
    for (const key of ['rise', 'drop', 'left', 'right', 'rear', 'front', 'plug', 'pass-plug'])
      assert.equal(await restored.pcb(key).inputValue(), '', key);
    await restored.pcb('plug').fill('9');
    await restored.field('preview').click();
    await restored.status('Installation preview updated');
    const swapped = await restored.snapshot();
    const changedMini = required(swapped.boards[3]);
    assert.deepEqual(
      [
        changedMini.id,
        changedMini.profile,
        changedMini.turn,
        changedMini.passPlug,
        changedMini.plug,
      ],
      [mini, 'mini-70', '180', null, 9 / 25.4],
    );
    assert.deepEqual(swapped.boards[7], original.boards[7]);
    assert.ok(!swapped.volumes.some((v) => v.id === 'pcb-' + mini + '-leftplug'));
    await restored.field('undo').click();
    assert.deepEqual((await restored.snapshot()).saved, corrected.saved);
    await restored.field('redo').click();
    assert.deepEqual((await restored.snapshot()).saved, swapped.saved);
    const reopened = await open(await start());
    await reopened.field('import').setInputFiles({
      name: 'mini-revisions.enclosure.json',
      mimeType: 'application/json',
      buffer: swapped.buffer,
    });
    await reopened.status('Imported enclosure preview');
    assert.deepEqual((await reopened.snapshot()).saved, swapped.saved);
    await reopened.picker.selectOption(mini);
    await reopened.pcb('sockets').locator('summary').click();
    assert.match(await reopened.pcb('sockets').innerText(), /USB-C · front · X 364.4 mm · Y 52 mm/);
    assert.ok(await reopened.pcb('pass-plug').isHidden());
    assert.equal(await reopened.pcb('plug').inputValue(), '9');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
