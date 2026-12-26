import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { studioChoice, menu } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';

async function scenario() {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  const context = await browser.newContext({
    viewport: { width: 1360, height: 880 },
    reducedMotion: 'reduce',
    hasTouch: true,
  });
  const p = await context.newPage();
  p.setDefaultTimeout(10000);
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const at = (key: string) => p.locator('#' + key);
  const click = (key: string) => at(key).click();
  const select = async (key: string, v: string) => {
    await at(key).selectOption(v);
  };
  const edit = async (key: string, v: string) => {
    await at(key).fill(v);
    await at(key).press('Tab');
  };
  const view = (label: string) => at('cab-views').getByText(label, { exact: true }).click();
  const part = (kind: string) =>
    p.locator('#cab-viewport [data-kind="' + kind + '"][data-accessory]');
  const example = async (key: string) => {
    await select('acc-example', key);
    await click('acc-apply');
    await click('cab-confirm');
  };
  const add = async (key: string) => {
    await select('acc-kind', key);
    await click('acc-add');
  };
  const swap = async (key: string) => {
    await select('acc-kind', key);
    await click('acc-replace');
    await click('cab-confirm');
  };
  const output = async (plan = false) => {
    const pending = p.waitForEvent('download');
    if (plan) await click('acc-report');
    else await menu(p, 'File', 'Export cabinet JSON');
    return readFile(required(await (await pending).path()), 'utf8');
  };
  const reopen = async () => {
    const before = await output();
    await click('cab-save');
    await at('cab-message').filter({ hasText: 'Saved' }).waitFor();
    await p.reload();
    await studioChoice(p, 'Cabinet');
    await p.locator('#cab-stage [data-ledge]').first().waitFor({ state: 'attached' });
    await click('cab-tab-cab-parts');
    assert.equal(await output(), before);
    return cabinetCodec.parse(before);
  };
  const start = async () => {
    await p.goto('http://127.0.0.1:' + address.port);
    await studioChoice(p, 'Cabinet');
    await at('cab-bind').check();
    await click('cab-example');
    await click('cab-tab-cab-parts');
  };
  async function close() {
    await browser.close();
    server.close();
    assert.deepEqual(errors, []);
  }
  return {
    p,
    at,
    click,
    select,
    edit,
    view,
    part,
    example,
    add,
    swap,
    output,
    reopen,
    start,
    close,
  };
}
void test('working, blank and hinged coin faces have separate cuts, service space and undoable plans', async () => {
  const { p, at, click, edit, view, part, add, swap, output, reopen, start, close } =
    await scenario();
  try {
    await start();
    await add('coin');
    assert.equal(await part('coin').locator('[data-part-cut=fastener]').count(), 4);
    assert.equal(await part('coin').locator('[data-part-cut=opening]').count(), 1);
    assert.ok(await part('coin').locator('[data-part-space=box]').count());
    await edit('acc-mechanisms', '1');
    await edit('acc-x', '16');
    await edit('acc-label', 'Token door');
    const doorId = await part('coin').getAttribute('data-accessory');
    await swap('replica');
    assert.notEqual(await part('replica').getAttribute('data-accessory'), doorId);
    assert.equal(await part('replica').locator('[data-part-cut]').count(), 0);
    assert.equal(await at('acc-x').inputValue(), '16');
    await swap('hatch');
    assert.equal(await part('hatch').locator('[data-part-cut=opening]').count(), 1);
    await click('cab-undo');
    await click('cab-undo');
    assert.equal(await at('acc-label').inputValue(), 'Token door');
    await view('Front');
    assert.equal(await part('coin').locator('[data-part-cut=fastener]').count(), 4);
    await click('acc-duplicate');
    await edit('acc-label', 'Other door');
    await edit('acc-x', '30');
    await part('coin')
      .filter({ has: p.locator('[data-part-role=hit]') })
      .first()
      .locator('[data-part-role=hit]')
      .tap();
    assert.equal(await at('acc-label').inputValue(), 'Token door');
    await click('acc-remove');
    await click('cab-confirm');
    assert.equal(await part('coin').count(), 1);
    await click('cab-undo');
    await checkAccessibility(p, 'Coin door placement');
    const doc = await reopen();
    assert.equal(doc.accessories?.[0]?.mechanisms, 1);
    assert.equal(doc.accessories?.length, 2);
    const html = await output(true);
    assert.match(html, /Token door/);
    assert.match(html, /Panel operations/);
    assert.match(html, /fastener/);
  } finally {
    await close();
  }
});
void test('measured edge trim follows the controller and restores interrupted grooves in both views', async () => {
  const { p, at, click, edit, view, select, output, reopen, start, close } = await scenario();
  try {
    await start();
    await at('cab-show-edge').press('Enter');
    await select('trim-edge', 'controller:2');
    await select('trim-finish', 'molding');
    for (const [field, v] of Object.entries({
      width: '0.75',
      stock: '0.75',
      gapStart: '3',
      gapLength: '2',
      slotWidth: '0.0625',
      slotDepth: '0.5',
      offset: '0.375',
      piece: '48',
    })) {
      await edit('trim-' + field, v);
    }
    assert.equal(await p.locator('#cab-stage [data-edge="controller:2"]').count(), 2);
    assert.equal(await at('trim-groove').isChecked(), false);
    await at('trim-groove').check();
    await view('Plan');
    assert.equal(await p.locator('#cab-drawing [data-edge="controller:2"]').count(), 2);
    await click('trim-remove');
    assert.equal(await p.locator('[data-edge]').count(), 0);
    await click('cab-undo');
    await studioChoice(p, 'Millimeters');
    assert.equal(Number(await at('trim-gapLength').inputValue()), 50.8);
    await p.setViewportSize({ width: 320, height: 820 });
    await click('d-mode');
    assert.ok(await at('cab-inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await checkAccessibility(p, 'Edge trim in compact studio');
    await p.setViewportSize({ width: 1360, height: 880 });
    const doc = await reopen();
    assert.equal(doc.trim?.[0]?.groove, true);
    assert.equal(doc.trim?.[0]?.gapLength, 2);
    assert.match(await output(true), /Requested slots|Unresolved/);
  } finally {
    await close();
  }
});
void test('lighting links keep the controller intact, and accessory sets survive edits, views, Budget and reopen', async () => {
  const {
    p,
    at,
    click,
    select,
    edit,
    view,
    part,
    example,
    add,
    swap,
    output,
    reopen,
    start,
    close,
  } = await scenario();
  try {
    await start();
    const original = await cabinetCodec.parse(await output());
    for (const [exampleId, mode] of [
      ['unlit', 'off'],
      ['solid', 'solid'],
      ['addressed', 'addressed'],
    ] as const) {
      await example(exampleId);
      assert.equal(await part('led').getAttribute('data-lighting'), mode);
      if (mode !== 'addressed') await click('cab-undo');
    }
    await select('acc-control', 'b1');
    assert.ok(await at('acc-x').isDisabled());
    await edit('acc-profile', 'Tokens');
    await click('acc-remove');
    await click('cab-confirm');
    assert.deepEqual((await cabinetCodec.parse(await output())).source, original.source);
    await click('cab-undo');
    await example('sensorFree');
    assert.equal(await part('bar').count(), 0);
    await click('cab-undo');
    const groups = [
      ['twin', 'holster'],
      ['pinball', 'flipper'],
      ['fourWay', 'fourWay'],
      ['stand', 'stand'],
      ['graphic', 'graphic'],
      ['stereo', 'speaker'],
      ['pc', 'tray'],
      ['transport', 'handle'],
      ['utilities', 'usb'],
    ] as const;
    for (const [key, kind] of groups) {
      await example(key);
      assert.ok(await part(kind).count(), kind);
      if (key === 'graphic') {
        await swap('lightbox');
        await swap('kick');
      }
      const label = 'Custom ' + key;
      await edit('acc-label', label);
      await click('cab-undo');
      assert.notEqual(await at('acc-label').inputValue(), label);
      await click('cab-redo');
      assert.equal(await at('acc-label').inputValue(), label);
      if (key === 'pc') await at('acc-owned').check();
    }
    await add('sub');
    await edit('acc-width', '11');
    await add('cup');
    await select('acc-mount', 'surface');
    assert.equal(await part('cup').locator('[data-part-cut=opening]').count(), 0);
    for (const name of ['2D', 'Front', 'Plan', '3D']) {
      await view(name);
      for (const kind of [
        'led',
        'holster',
        'flipper',
        'fourWay',
        'stand',
        'kick',
        'speaker',
        'sub',
        'gpu',
        'handle',
        'usb',
        'cup',
      ]) {
        assert.ok(await part(kind).count(), name + ' ' + kind);
      }
    }
    await p.setViewportSize({ width: 320, height: 820 });
    assert.ok(await at('cab-inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await p.setViewportSize({ width: 1360, height: 880 });
    const doc = await reopen();
    assert.deepEqual(doc.source, original.source);
    assert.equal(
      doc.accessories?.filter((a) => a.label.startsWith('Custom ')).length,
      groups.length,
    );
    assert.equal(doc.accessories?.find((a) => a.kind === 'led')?.control, 'b1');
    const display = required(doc.accessories?.find((a) => a.kind === 'kick'));
    await studioChoice(p, 'Budget');
    await at('cost-stage').waitFor();
    await p.locator('[data-item="accessory:' + display.id + '"]').waitFor({ state: 'attached' });
  } finally {
    await close();
  }
});
