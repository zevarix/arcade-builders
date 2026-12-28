import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { Page, Browser } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice, tab, menu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { parseDock } from './.build/editor/editor/dock-model.mjs';
import { parseEnclosureFile } from './.build/editor/editor/enclosure-measurements.mjs';
import { required } from './tests/tooling-helpers.mts';

let browser: Browser, server: Server, origin: string;
before(async () => {
  server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await browserEngine.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
});

async function file(page: Page, id: string) {
  const waiting = page.waitForEvent('download');
  await page.locator('#' + id).click();
  const download = await waiting;
  return readFile(required(await download.path()), 'utf8');
}
async function savedStick(page: Page) {
  await tab(page, 'panel');
  await page.locator('#plan-enclosure').click();
  await page.locator('#enclosure-expand').click();
  const f = (id: string) => page.locator('#enclosure-' + id);
  await f('body-kind').selectOption('rectangular');
  await f('pose-kind').selectOption('measured');
  for (const [k, n] of Object.entries({
    width: 18,
    depth: 12,
    rearTop: 3,
    frontTop: 3,
    wallThickness: 0.5,
    baseThickness: 0.5,
    x: 0,
    y: 0,
    zRear: 3.75,
    zFront: 3.75,
  }))
    await f(k).fill(String(n));
  await f('preview').click();
  await f('save').click();
  await page.waitForFunction(() =>
    document.querySelector('#enclosure-status')?.textContent?.includes('Saved enclosure'),
  );
  const original = await file(page, 'enclosure-export');
  await f('close').click();
  await f('planner').waitFor({ state: 'hidden' });
  return original;
}
async function openDock(page: Page) {
  await tab(page, 'panel');
  await page.getByRole('button', { name: 'Plan dock', exact: true }).click();
  await page.getByRole('dialog', { name: 'Dock planner' }).waitFor();
}
async function status(page: Page, words: string) {
  await page.waitForFunction(
    (t) => document.querySelector('#dock-status')?.textContent?.includes(t),
    words,
    { timeout: 6500 },
  );
}
const dock = (page: Page) => (id: string) => page.locator('#dock-' + id);
const jsonFile = (text: string) => ({
  name: 'measured.json',
  mimeType: 'application/json',
  buffer: Buffer.from(text),
});
async function plan(page: Page) {
  const f = dock(page);
  await f('add-saved').click();
  await status(page, 'Enclosure placed');
  for (const [k, n] of Object.entries({ width: 36.625, depth: 14, height: 6, x: 0.125, y: 1 }))
    await f(k).fill(String(n));
  await f('exit').selectOption('front');
  await f('distance').fill('13');
  for (const [key, title] of [
    ['gap', 'Required gaps'],
    ['loss', 'Receiver tolerances'],
    ['growth', 'Stick tolerances'],
  ] as const) {
    await f('planner').locator('summary').filter({ hasText: title }).click();
    await f(key + '-zero').click();
  }
  for (const [k, n] of Object.entries({
    'gap-left': 0.125,
    'gap-right': 0.125,
    between: 0.25,
    'growth-right': 0.0625,
  }))
    await f(k).fill(String(n));
  assert.ok(await f('save').isDisabled());
  await f('preview').click();
  await status(page, 'Dock preview updated');
  await f('duplicate').click();
  await status(page, 'Same enclosure');
  assert.match(await f('seated').innerText(), /Conflict/);
  await f('x').fill('18.4375');
  await f('exit').selectOption('left');
  await f('distance').fill('37');
  await f('preview').click();
  await status(page, 'Dock preview updated');
  assert.doesNotMatch(await f('seated').innerText(), /Conflict/);
  assert.match(await f('path').innerText(), /Conflict/);
  const moving = page.locator('[data-dock-view="top"] [data-dock-shape="selected"]');
  const x = await moving.getAttribute('x');
  await f('travel').press('End');
  assert.notEqual(await moving.getAttribute('x'), x);
  await f('exit').selectOption('front');
  await f('distance').fill('13');
  await f('preview').click();
  await status(page, 'Dock preview updated');
  assert.doesNotMatch((await f('path').textContent()) ?? '', /Conflict/);
  await f('save').click();
  await status(page, 'Saved dock');
}

void test('two sticks move independently, keep their source, export, rebind one and recover', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    f = dock(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    const original = await savedStick(page);
    const design = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    const before = await design();
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.includes('/editor/dock-')),
      ),
      false,
    );
    await openDock(page);
    await plan(page);
    await checkAccessibility(page, 'two seated sticks');
    const raw = await file(page, 'dock-export'),
      result = await parseDock(raw);
    assert.equal(result.slots.length, 2);
    assert.equal(result.sources.length, 1);
    assert.equal(result.slots[1]?.at.x, 18.4375);
    assert.match(await file(page, 'dock-report-file'), /seated/);
    await f('close').click();
    await f('planner').waitFor({ state: 'hidden' });
    await menu(page, 'File', 'Plan dock');
    await f('slot').waitFor();
    assert.equal(await f('slot').locator('option').count(), 2);
    await f('source-action').selectOption('replace');
    const other = { ...(await parseEnclosureFile(original)), label: 'Later revision' };
    await f('source-file').setInputFiles(jsonFile(JSON.stringify(other)));
    await status(page, 'Replacement preview');
    const rebound = await parseDock(await file(page, 'dock-export'));
    assert.equal(rebound.sources.length, 2);
    assert.equal(rebound.slots[0]?.path, null);
    assert.deepEqual(rebound.slots[1], result.slots[1]);
    await f('undo').click();
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), result);
    await f('redo').click();
    await f('save').click();
    await status(page, 'Saved dock');
    await f('recovery').selectOption({ index: 1 });
    await f('restore').click();
    await status(page, 'Recovery preview');
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), result);
    await f('reload').click();
    await status(page, 'Reloaded');
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), rebound);
    await f('close').click();
    await f('planner').waitFor({ state: 'hidden' });
    await page.locator('#plan-enclosure').click();
    await page.locator('#enclosure-expand').click();
    assert.deepEqual(
      await parseEnclosureFile(await file(page, 'enclosure-export')),
      await parseEnclosureFile(original),
    );
    assert.equal(await design(), before);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
void test('narrow metric dock accepts a portable document, rejects bad files and fits the viewport', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 760 },
    hasTouch: true,
  });
  const page = await context.newPage(),
    f = dock(page);
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    await savedStick(page);
    await studioChoice(page, 'Millimeters');
    await openDock(page);
    await f('add-saved').click();
    await status(page, 'Enclosure placed');
    await f('width').fill('914.4');
    await f('preview').click();
    await status(page, 'Dock preview updated');
    const raw = await file(page, 'dock-export');
    const doc = await parseDock(raw);
    assert.equal(doc.receiver.width, 36);
    await f('new').click();
    await status(page, 'Empty dock');
    await f('import').setInputFiles(jsonFile(raw));
    await status(page, 'Imported dock');
    await f('import').setInputFiles(jsonFile('{}'));
    await page.waitForFunction(
      () => !document.querySelector('#dock-status')?.textContent?.includes('Imported dock'),
    );
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), doc);
    for (const item of await f('planner').locator('details').all())
      await item.evaluate((e) => e.setAttribute('open', ''));
    await f('connector').check();
    await f('support').check();
    await f('add-obstacle').click();
    const overflow = () =>
      f('planner')
        .locator('.enclosure-scroll')
        .evaluate((e) => e.scrollWidth - e.clientWidth);
    assert.ok((await overflow()) <= 1, 'measurement fields fit');
    await f('revert').click();
    assert.ok((await overflow()) <= 1, 'drawings fit');
    await checkAccessibility(page, 'dock on a narrow screen');
  } finally {
    await context.close();
  }
});

async function readPlan(page: Page, kind: 'enclosure' | 'dock', raw: string) {
  const trigger = page.locator('#' + kind + '-plan');
  await trigger.press('Enter');
  const modal = page.getByRole('dialog', {
    name: kind === 'dock' ? 'Dock plan' : 'Enclosure plan',
    exact: true,
  });
  await modal.waitFor({ timeout: 6500 });
  const embedded = modal.frameLocator('iframe');
  await embedded.getByRole('heading', { name: 'Physical inspection' }).waitFor();
  const html = await file(page, 'plan-html');
  assert.equal(html, await modal.locator('iframe').getAttribute('srcdoc'));
  const json = await file(page, 'plan-json');
  assert.equal(json, raw);
  assert.ok(html.includes(createHash('sha256').update(json.trimEnd()).digest('hex')));
  assert.ok(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  assert.ok(await embedded.locator('html').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await checkAccessibility(page, kind + ' inspection preview');
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', (req) => requests.push(req.url()));
  await offline.setContent(html);
  assert.equal(
    await offline.locator('main').innerText(),
    await embedded.locator('main').innerText(),
  );
  assert.deepEqual(requests, []);
  await checkAccessibility(offline, kind + ' standalone inspection plan');
  await offline.close();
  await page.locator('#plan-back').press('Enter');
  await modal.waitFor({ state: 'hidden' });
  await page.waitForFunction((id) => document.activeElement?.id === id, kind + '-plan');
  return { html, json };
}
void test('inspection plans export the reviewed assembly, recover a prior dock and preserve stale-tab work', async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage(),
    f = dock(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    const source = await savedStick(page);
    await page.locator('#plan-enclosure').click();
    await page.locator('#enclosure-expand').click();
    const enclosure = (id: string) => page.locator('#enclosure-' + id);
    await enclosure('width').fill('21');
    assert.ok(await enclosure('plan').isDisabled());
    await enclosure('revert').click();
    assert.equal(
      await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .some((e) => e.name.includes('/editor/assembly-plan.')),
      ),
      false,
    );
    const saved = await readPlan(page, 'enclosure', source);
    assert.match(saved.html, /Horizontal run/);
    await enclosure('new').click();
    await enclosure('import').setInputFiles(jsonFile(saved.json));
    await page.waitForFunction(() =>
      document.querySelector('#enclosure-status')?.textContent?.includes('Imported enclosure'),
    );
    assert.equal(await file(page, 'enclosure-export'), source);
    await enclosure('close').click();
    await enclosure('planner').waitFor({ state: 'hidden' });
    await openDock(page);
    await plan(page);
    const first = await file(page, 'dock-export');
    const second = await context.newPage();
    second.on('dialog', (d) => d.accept());
    await second.goto(origin);
    await second.locator('.component').first().waitFor();
    await openDock(second);
    await f('name').fill('Second revision');
    assert.ok(await f('plan').isDisabled());
    await f('preview').click();
    await status(page, 'Dock preview updated');
    await f('save').click();
    await status(page, 'Saved dock');
    const other = dock(second);
    await other('name').fill('Separate measurements');
    await other('preview').click();
    await status(second, 'Dock preview updated');
    await other('save').click();
    await status(second, 'changed in another tab');
    await other('plan').click();
    const pending = await parseDock(await file(second, 'plan-json'));
    assert.equal(pending.label, 'Separate measurements');
    await second.close();
    await f('recovery').selectOption({ index: 1 });
    await f('restore').click();
    await status(page, 'Recovery preview');
    await page.setViewportSize({ width: 320, height: 760 });
    const restored = await readPlan(page, 'dock', first);
    assert.match(restored.html, /36.625 in/);
    await f('reload').click();
    await status(page, 'Reloaded');
    assert.equal(await f('name').inputValue(), 'Second revision');
    await f('import').setInputFiles(jsonFile(restored.json));
    await status(page, 'Imported dock');
    assert.equal(await file(page, 'dock-export'), first);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('mounted dock keeps its revision, separates the two lift axes and moves just one stick', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(6500);
  try {
    await page.goto(origin);
    await savedStick(page);
    await openDock(page);
    await plan(page);
    const f = dock(page);
    await f('close').click();
    const cab = (id: string) => page.locator('#cab-' + id),
      m = (id: string) => page.locator('#mount-' + id);
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await cab('edit-surfaces').click();
    await page.locator('#surface-walnut').click();
    await page.locator('#surface-place').click();
    await page.locator('#cab-stage [data-preview-pitch]').waitFor();
    await cab('tab-cab-mount').click();
    await m('bind-dock').click();
    await cab('confirm').click();
    await m('status').filter({ hasText: 'Matches saved' }).waitFor();
    assert.match(await m('angles').innerText(), /7\.125/);
    assert.match(await m('review').innerText(), /Joystick/);
    const body = (i: number) =>
      page
        .locator('#cab-stage [data-installed="' + i + '"] [data-kind="case"] [data-face="0"]')
        .getAttribute('points');
    assert.equal(await page.locator('#cab-stage [data-raised]').count(), 18);
    assert.equal(await page.locator('#cab-stage [data-preview-pitch]').count(), 0);
    assert.ok(await page.locator('#surface-place').isDisabled());
    await page.locator('#cab-stage #cab-finish-right').waitFor({ state: 'attached' });
    assert.equal(
      (await page
        .locator('#cab-stage [data-panel-decals],#cab-stage [data-panel-artwork]')
        .count()) >= 2,
      true,
    );
    const initial = await body(0),
      other = await body(1);
    await m('remove').click();
    assert.notEqual(await body(0), initial);
    assert.equal(await body(1), other);
    await m('travel').press('Home');
    assert.equal(await body(0), initial);
    await m('lift').selectOption('vertical');
    await m('distance').fill('8');
    await m('distance').press('Tab');
    await m('remove').click();
    const up = await body(0);
    await m('lift').selectOption('normal');
    const parked = await body(1);
    await m('remove').click();
    assert.notEqual(await body(0), up);
    assert.equal(await body(1), parked);
    await m('seated').click();
    await m('rightRail').fill('0.5');
    await m('rightRail').press('Tab');
    assert.match(await m('width').innerText(), /short/);
    await m('station').selectOption('1');
    const seated = await body(0);
    await m('remove').click();
    assert.equal(await body(0), seated);
    assert.notEqual(await body(1), parked);
    await m('seated').click();
    await checkAccessibility(page, 'Mounted receiver');
    await cab('save').click();
    await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await m('plan-dock').click();
    await f('name').fill('Adjusted dock');
    await f('preview').click();
    await status(page, 'Dock preview updated');
    await f('save').click();
    await status(page, 'Saved dock');
    await f('close').click();
    await m('status').filter({ hasText: 'Saved source changed' }).waitFor();
    assert.equal(await m('rightRail').inputValue(), '0.5');
    await m('bind-dock').click();
    await cab('confirm').click();
    await m('status').filter({ hasText: 'Matches saved' }).waitFor();
    assert.equal(await m('rightRail').inputValue(), '0');
    await cab('undo').click();
    await m('status').filter({ hasText: 'Saved source changed' }).waitFor();
    assert.equal(await m('rightRail').inputValue(), '0.5');
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await cab('tab-cab-mount').click();
    await m('status').filter({ hasText: 'Saved source changed' }).waitFor();
    await page.context().setOffline(true);
    await m('focus').click();
    await m('remove').click();
    for (const width of [781, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const id of ['scene', 'pane', 'inspector'])
        assert.ok(await cab(id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), id);
    }
    // Wait for ResizeObserver to finish replacing the SVG before axe walks its nodes.
    await page.waitForFunction(() => {
      const svg = document.querySelector('#cab-stage');
      return (
        svg instanceof SVGSVGElement &&
        svg.viewBox.baseVal.width === svg.parentElement?.clientWidth &&
        svg.viewBox.baseVal.height === svg.parentElement.clientHeight &&
        svg.querySelectorAll('[data-installed]').length === 2
      );
    });
    await checkAccessibility(page, 'Mounted cabinet at 320');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('editing one dock enclosure copy preserves its sibling, source and undo history', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const f = dock(page),
    e = (id: string) => page.locator('#enclosure-' + id);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const prompts: string[] = [];
  let accept = false;
  page.on('dialog', async (d) => {
    prompts.push(d.message());
    if (accept) await d.accept();
    else await d.dismiss();
  });
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    const original = await savedStick(page);
    await openDock(page);
    await plan(page);
    const before = await parseDock(await file(page, 'dock-export'));
    assert.equal(await f('edit-copy').count(), 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await f('edit-copy').press('Enter');
    await e('planner').waitFor();
    assert.ok(await e('save').isDisabled());
    assert.ok(await e('recovery').isHidden());
    assert.ok(await e('new').isHidden());
    await checkAccessibility(page, 'Edit a dock enclosure copy');
    assert.ok(await e('planner').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await page.keyboard.press('Escape');
    await e('planner').waitFor({ state: 'detached' });
    assert.ok(await f('edit-copy').evaluate((el) => document.activeElement === el));
    await f('edit-copy').click();
    await e('expand').click();
    await e('width').fill('20');
    assert.ok(await e('save').isDisabled());
    await e('preview').click();
    await e('save').click();
    await page.waitForFunction(
      () => !document.querySelector<HTMLButtonElement>('#enclosure-save')?.disabled,
    );
    assert.match(prompts.at(-1) ?? '', /18 .*20 .*Seated conflict.*Reset/s);
    assert.ok(await e('planner').isVisible());
    accept = true;
    await e('save').click();
    await e('planner').waitFor({ state: 'detached' });
    await status(page, 'Replacement preview');
    const edited = await parseDock(await file(page, 'dock-export'));
    assert.equal(edited.sources.length, 2);
    assert.match(await f('seated').innerText(), /Conflict/);
    assert.deepEqual(edited.slots[0], before.slots[0]);
    assert.deepEqual(edited.slots[1]?.at, before.slots[1]?.at);
    assert.equal(edited.slots[1]?.path, null);
    const custom = required(
      edited.sources.find((s) => s.digest === edited.slots[1]?.digest),
    ).enclosure;
    assert.equal(custom.body.kind === 'rectangular' && custom.body.width, 20);
    assert.deepEqual(custom.source, before.sources[0]?.enclosure.source);
    assert.deepEqual(
      edited.sources.find((s) => s.digest === before.slots[0]?.digest),
      before.sources[0],
    );
    await f('undo').click();
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), before);
    await f('redo').click();
    await f('save').click();
    await status(page, 'Saved dock');
    await f('close').click();
    await f('planner').waitFor({ state: 'detached' });
    await page.reload();
    await page.locator('.component').first().waitFor();
    await openDock(page);
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), edited);
    assert.ok(await f('undo').isDisabled());
    await f('new').click();
    await f('import').setInputFiles(jsonFile(JSON.stringify(edited)));
    await status(page, 'Imported dock');
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), edited);
    await f('close').click();
    await f('planner').waitFor({ state: 'detached' });
    await menu(page, 'File', 'Plan enclosure');
    await e('expand').click();
    assert.deepEqual(
      await parseEnclosureFile(await file(page, 'enclosure-export')),
      await parseEnclosureFile(original),
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

void test('a cabinet can customize its second mounted stick independently of the saved dock', async () => {
  const page = await browser.newPage({ viewport: { width: 1320, height: 880 } });
  page.setDefaultTimeout(8000);
  const cab = (id: string) => page.locator('#cab-' + id),
    m = (id: string) => page.locator('#mount-' + id),
    e = (id: string) => page.locator('#enclosure-' + id);
  const read = async () => {
    const dl = page.waitForEvent('download');
    await menu(page, 'File', 'Export cabinet JSON');
    return cabinetCodec.parse(await readFile(required(await (await dl).path()), 'utf8'));
  };
  const prompts: string[] = [];
  let accept = false;
  page.on('dialog', async (d) => {
    prompts.push(d.message());
    if (accept) await d.accept();
    else await d.dismiss();
  });
  try {
    await page.goto(origin);
    await page.locator('.component').first().waitFor();
    await savedStick(page);
    await openDock(page);
    await plan(page);
    const saved = await parseDock(await file(page, 'dock-export'));
    await dock(page)('close').click();
    await studioChoice(page, 'Cabinet');
    await cab('example').click();
    await cab('tab-cab-review').click();
    await cab('review').getByRole('button', { name: 'Try worked example', exact: true }).click();
    await cab('tab-cab-mount').click();
    await m('bind-dock').click();
    await cab('confirm').click();
    await m('rightRail').fill('0.5');
    await m('rightRail').press('Tab');
    await m('station').selectOption('1');
    const before = await read();
    assert.equal(before.schemaVersion, 11);
    assert.deepEqual(before.mount?.source, saved);
    await page.setViewportSize({ width: 390, height: 844 });
    await m('edit-copy').press('Enter');
    await e('expand').click();
    assert.equal(await e('width').inputValue(), '18');
    await e('width').fill('20');
    await e('preview').click();
    await e('save').click();
    await page.locator('#enclosure-save:enabled').waitFor();
    assert.match(prompts.at(-1) ?? '', /18 .*20 .*Fit warnings: .*right/is);
    assert.ok(await e('planner').isVisible());
    accept = true;
    await e('save').click();
    await e('planner').waitFor({ state: 'detached' });
    assert.equal(await m('station').inputValue(), '1');
    await page.setViewportSize({ width: 1320, height: 880 });
    const edited = await read();
    const mount = required(edited.mount);
    assert.deepEqual(edited.review, before.review);
    assert.equal(mount.rightRail, 0.5);
    assert.deepEqual(mount.at, before.mount?.at);
    assert.equal(mount.source.kind, 'arcade-builders-dock');
    assert.deepEqual(mount.source.slots[0], saved.slots[0]);
    assert.notEqual(mount.source.slots[1]?.digest, saved.slots[1]?.digest);
    assert.equal(mount.source.slots[1]?.path, null);
    await cab('undo').click();
    assert.deepEqual(await read(), before);
    await cab('redo').click();
    assert.deepEqual(await read(), edited);
    await cab('save').click();
    await cab('message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await page.reload();
    await studioChoice(page, 'Cabinet');
    await cab('tab-cab-mount').click();
    await m('station').waitFor();
    assert.deepEqual(await read(), edited);
    await m('plan-dock').click();
    assert.deepEqual(await parseDock(await file(page, 'dock-export')), saved);
    await dock(page)('close').click();
    await m('detach').click();
    await cab('confirm').click();
    assert.equal((await read()).schemaVersion, 11);
    await cab('file').setInputFiles({
      name: 'custom.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(edited)),
    });
    await cab('confirm').click();
    assert.deepEqual(await read(), edited);
  } finally {
    await page.context().close();
  }
});
