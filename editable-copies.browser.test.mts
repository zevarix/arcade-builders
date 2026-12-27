import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import sharp from 'sharp';
import { validateProject } from './.build/editor/editor/art-model.mjs';
import { parseEnclosureFile } from './.build/editor/editor/enclosure-measurements.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice, tab, resizeBeforeMenu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

const options = {
  hasTouch: true,
  reducedMotion: 'reduce',
  acceptDownloads: true,
} as const;
const artwork = (page: Page) => (id: string) => page.locator('#art-' + id);
async function image(name: string, background: string) {
  return {
    name,
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 320, height: 600, channels: 3, background } })
      .png()
      .toBuffer(),
  };
}
async function choose(page: Page, action: string, file: Awaited<ReturnType<typeof image>>) {
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    artwork(page)(action).click(),
  ]);
  await picker.setFiles(file);
}
async function download(page: Page, id: string, mimeType: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), artwork(page)(id).click()]);
  return {
    name: file.suggestedFilename(),
    mimeType,
    buffer: await readFile(required(await file.path())),
  };
}
async function project(page: Page) {
  const a = artwork(page);
  await a('tab-project').click();
  const file = await download(page, 'json', 'application/json');
  await a('tab-layers').click();
  return validateProject(JSON.parse(file.buffer.toString()));
}
async function transforms(page: Page) {
  return artwork(page)('page')
    .locator('[data-face] [data-layer]')
    .evaluateAll((rows) =>
      Object.fromEntries(
        rows.map(
          (el) =>
            [
              el.closest('[data-face]')?.getAttribute('data-face') ?? '',
              el.getAttribute('transform'),
            ] as const,
        ),
      ),
    );
}

type FreshPage = (width?: number) => Promise<Page>;
async function run(check: (page: Page, fresh: FreshPage) => Promise<void>) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const errors: string[] = [];
    const start = async (width = 1360) => {
      const context = await browser.newContext({ ...options, viewport: { width, height: 880 } });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('http://127.0.0.1:' + address.port);
      await page.locator('#studio-subject').waitFor();
      return page;
    };
    await check(await start(), start);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
void test('separate a mirrored wrap, edit only the right side, and reopen all three copies offline', () =>
  run(async (page, start) => {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-width').waitFor();
    await studioChoice(page, 'Artwork');
    const a = artwork(page),
      original = await image('night.png', '#212954'),
      replacement = await image('sun.png', '#f68225');
    await a('face').selectOption('left');
    await choose(page, 'image', original);
    await a('replace').waitFor();
    await a('link-front').check();
    await a('mirror').check();
    await a('reset').click();
    await a('angle').fill('15');
    await a('angle').press('Enter');
    await a('face').selectOption('right');
    const linked = await project(page),
      before = await transforms(page);
    assert.deepEqual(Object.keys(before).sort(), ['front', 'left', 'right']);
    assert.match(required(before['right']), /scale\(-1 1\) rotate\(15\)/);
    await a('separate').click();
    await a('cancel').click();
    assert.deepEqual(await project(page), linked);
    await a('separate').click();
    await a('confirm').click();
    assert.deepEqual(await transforms(page), before);
    assert.equal(await a('face').inputValue(), 'right');
    assert.ok(await a('flip').isChecked());
    const separated = await project(page);
    assert.equal(separated.artwork.layers.length, 3);
    await a('undo').click();
    assert.deepEqual(await project(page), linked);
    await a('redo').click();
    assert.deepEqual(await project(page), separated);
    await a('flip').uncheck();
    await a('x').fill('3.5');
    await a('x').press('Enter');
    await choose(page, 'replace', replacement);
    await page.locator('.art-stack').getByText('sun.png').waitFor();
    const edited = await project(page),
      after = await transforms(page);
    const right = required(edited.artwork.layers.find((l) => l.faces[0] === 'right'));
    assert.deepEqual(edited, {
      ...separated,
      artwork: {
        ...separated.artwork,
        layers: separated.artwork.layers.map((l) =>
          l.faces[0] === 'right' ? { ...l, x: 3.5, flipped: false, source: right.source } : l,
        ),
      },
    });
    assert.equal(right.source?.name, 'sun.png');
    assert.equal(after['left'], before['left']);
    assert.equal(after['front'], before['front']);
    assert.match(required(after['right']), /scale\(1 1\) rotate\(15\)/);

    await a('tab-project').click();
    await a('local').click();
    await a('message').filter({ hasText: 'Saved artwork revision 1' }).waitFor();
    const zip = await download(page, 'zip', 'application/zip');
    assert.ok(zip.buffer.includes(original.buffer));
    assert.ok(zip.buffer.includes(replacement.buffer));

    const fresh = await start();
    await studioChoice(fresh, 'Artwork');
    const b = artwork(fresh);
    await b('tab-project').click();
    assert.ok(await b('load').isDisabled());
    await fresh.context().setOffline(true);
    await choose(fresh, 'open', zip);
    await b('confirm').click();
    await b('face').selectOption('right');
    assert.equal(await b('page').locator('image[href^="blob:"]').count(), 3);
    assert.deepEqual(await project(fresh), edited);
    assert.deepEqual(await transforms(fresh), after);
    assert.equal(await b('x').inputValue(), '3.5');
    assert.ok(!(await b('flip').isChecked()));
    await resizeBeforeMenu(fresh, 375, 820);
    await b('flip').tap();
    assert.ok(await b('flip').isChecked());
    await b('undo').tap();
    assert.deepEqual(await transforms(fresh), after);
    await checkAccessibility(fresh, 'Separated artwork · narrow');
  }));

void test('independent board measurements and conflicts survive a sibling profile change and enclosure import', () =>
  run(async (page, start) => {
    async function open(p: Page) {
      await studioChoice(p, 'Millimeters');
      await tab(p, 'panel');
      await p.locator('#plan-enclosure').click();
      const f = (id: string) => p.locator('#enclosure-' + id);
      const pcb = (key: string) => f('install-pcb-' + key);
      await f('expand').click();
      async function status(message: string) {
        await f('status').filter({ hasText: message }).waitFor();
        await p.locator('#enclosure-close:enabled').waitFor();
      }
      async function snapshot() {
        const [file] = await Promise.all([p.waitForEvent('download'), f('export').click()]);
        const buffer = await readFile(required(await file.path()));
        const saved = await parseEnclosureFile(buffer.toString('utf8'));
        assert.equal(saved.schemaVersion, 2);
        return { buffer, saved, boards: required(saved.measurements.installation?.boards) };
      }
      return { f, pcb, status, snapshot };
    }
    const { f, pcb, status, snapshot } = await open(page);
    await f('modular').click();
    await page.locator('#modular-variant').selectOption('osm');
    await page.locator('#modular-width').fill('408');
    await page.locator('#modular-apply').click();
    await status('Custom modular plan');
    const picker = f('install-item');
    async function measure(profile: string, x: number, plug: number) {
      await pcb('profile').selectOption(profile);
      for (const [field, n] of Object.entries({
        x,
        y: 50,
        z: 10,
        rise: 8,
        drop: 2,
        left: 1,
        right: 2,
        rear: 1,
        front: 1,
        plug,
      }))
        await pcb(field).fill(String(n));
      await f('preview').click();
      await status('Installation preview updated');
    }
    await picker.selectOption('+pcb');
    await pcb('label').fill('West');
    await measure('advanced-53-c', 40, 7);
    const first = await picker.inputValue();
    await picker.selectOption('+pcb');
    await pcb('label').fill('East');
    await measure('basic-54-pt', 220, 12);
    const second = await picker.inputValue();
    assert.notEqual(first, second);
    const collision = /Conflict.*West.*USB-C \/ East.*USB-B/;
    assert.doesNotMatch(await f('install-detail').innerText(), /Conflict.*West.*East/);
    const pair = await snapshot();
    assert.equal(pair.boards.length, 2);
    assert.equal(pair.saved.source.design.panel.width, 408 / 25.4);
    await pcb('profile').selectOption('advanced-53-b');
    assert.equal(await pcb('plug').inputValue(), '');
    assert.equal(await pcb('rise').inputValue(), '');
    await f('revert').press('Enter');
    assert.equal(await pcb('plug').inputValue(), '12');
    assert.deepEqual((await snapshot()).saved, pair.saved);
    await measure('advanced-53-b', 43, 14);
    const changed = await snapshot();
    const expected = structuredClone(pair.saved);
    const installation = required(expected.measurements.installation);
    const east = required(installation.boards?.[1]);
    Object.assign(east, { profile: 'advanced-53-b', x: 43 / 25.4, plug: 14 / 25.4 });
    const prefix = 'pcb-' + east.id + '-';
    const adjusted = required(
      changed.saved.measurements.installation?.volumes.filter((v) => v.id.startsWith(prefix)),
    );
    assert.equal(
      adjusted.some((v) => v.id === prefix + 'leftplug'),
      false,
    );
    const plug = required(adjusted.find((v) => v.id === prefix + 'rightplug'));
    assert.ok(plug.state === 'measured' && plug.geometry.kind === 'assembly-box');
    assert.equal(plug.geometry.width, 14 / 25.4);
    installation.volumes = [
      ...installation.volumes.filter((v) => !v.id.startsWith(prefix)),
      ...adjusted,
    ];
    assert.deepEqual(changed.saved, expected);
    assert.match(await f('install-detail').innerText(), collision);
    await f('undo').click();
    assert.deepEqual((await snapshot()).saved, pair.saved);
    await f('redo').click();
    assert.deepEqual((await snapshot()).saved, changed.saved);
    await f('save').click();
    await status('Saved enclosure');
    await f('close').click();
    await page.reload();
    const local = await open(page);
    assert.deepEqual((await local.snapshot()).saved, changed.saved);

    const fresh = await start(390);
    const restored = await open(fresh);
    await restored.f('import').setInputFiles({
      name: 'two-boards.enclosure.json',
      mimeType: 'application/json',
      buffer: changed.buffer,
    });
    await restored.status('Imported enclosure preview');
    assert.deepEqual((await restored.snapshot()).saved, changed.saved);
    for (const [id, profile, plug] of [
      [first, 'advanced-53-c', '7'],
      [second, 'advanced-53-b', '14'],
    ] as const) {
      await restored.f('install-item').selectOption(id);
      assert.equal(await restored.pcb('profile').inputValue(), profile);
      assert.equal(await restored.pcb('plug').inputValue(), plug);
    }
    assert.match(await restored.f('install-detail').innerText(), collision);
  }));

void test('keyboard separation and flipping invalidate a held artwork drag before release', () =>
  run(async (page) => {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-width').waitFor();
    await studioChoice(page, 'Artwork');
    const a = artwork(page);
    await a('face').selectOption('left');
    await a('pattern').click();
    await a('link-front').check();
    await a('mirror').check();
    await a('reset').click();
    const wrap = await project(page),
      before = await transforms(page);
    const start = async () => {
      const box = required(await a('page').locator('[data-face="left"] .art-trim').boundingBox());
      const x = box.x + box.width * 0.4,
        y = box.y + box.height * 0.65;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 27, y + 12, { steps: 3 });
      assert.notEqual((await transforms(page))['left'], before['left']);
    };
    await start();
    await a('separate').press('Enter');
    await a('confirm').press('Enter');
    const preview = await transforms(page);
    await page.mouse.up();
    const split = await project(page);
    assert.deepEqual(preview, before);
    assert.deepEqual(await transforms(page), before);
    assert.deepEqual(
      split.artwork.layers.map((l) => l.faces),
      [['left'], ['front'], ['right']],
    );
    assert.equal(split.artwork.layers[0]?.id, wrap.artwork.layers[0]?.id);
    await a('undo').click();
    assert.deepEqual(await project(page), wrap);
    await a('redo').click();
    assert.deepEqual(await project(page), split);
    await start();
    await a('flip').press('Space');
    await page.mouse.up();
    assert.ok(await a('flip').isChecked());
    assert.match(required((await transforms(page))['left']), /scale\(-1 1\)/);
    assert.ok(await a('flip').evaluate((el) => el === document.activeElement));
    await page.keyboard.press('ControlOrMeta+z');
    assert.deepEqual(await transforms(page), before);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    assert.ok(await a('flip').isChecked());
    await a('text').click();
    const input = a('lettering'),
      original = await input.inputValue();
    await input.press('End');
    await input.press('a');
    assert.notEqual(await input.inputValue(), original);
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await input.inputValue(), original);
    assert.ok(await input.evaluate((el) => el === document.activeElement));
  }));
