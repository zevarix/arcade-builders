import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { resizeBeforeMenu } from './tests/workspace.mts';

async function launch(p: Page) {
  const gallery = await openGallery(p);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.locator('.primary:enabled').click();
  await gallery.waitFor({ state: 'hidden' });
  await p.locator('#cab-outline-box').click();
  await p.locator('#outline-stage').waitFor();
  return (id: string) => p.locator('#outline-' + id);
}
async function respond(p: Page, accept: boolean, run: () => Promise<void>) {
  const wait = p.waitForEvent('dialog').then(async (d) => {
    const text = d.message();
    if (accept) await d.accept();
    else await d.dismiss();
    return text;
  });
  const [text] = await Promise.all([wait, run()]);
  return text;
}

void test('Pen points, rejected replacements and history jumps are recoverable before one Cabinet change', () =>
  inStudio('desktop', async (p) => {
    const el = await launch(p);
    const stage = el('stage'),
      points = stage.locator('[data-anchor]');
    const count = () => points.count();
    assert.equal(await count(), 4);
    await checkAccessibility(p, 'Geometry Studio outline tools');
    const r = required(await stage.boundingBox());
    const mark = (x: number, y: number) => p.mouse.click(r.x + r.width * x, r.y + r.height * y);
    await el('pen').click();
    await mark(0.2, 0.25);
    assert.ok(await el('mirror').isDisabled());
    assert.ok(!(await el('mirror').isChecked()));
    await mark(0.8, 0.75);
    await mark(0.8, 0.25);
    await mark(0.2, 0.75);
    await el('close-path').click();
    assert.match(await el('status').innerText(), /crossing/);
    assert.ok(await el('apply').isHidden());
    await el('abandon').click();
    assert.ok(await el('mirror').isChecked());
    assert.ok(await el('apply').isDisabled());
    await p.keyboard.press('Control+z');
    assert.ok(await el('abandon').isVisible());
    await el('history').click();
    await el('step-1').click();
    assert.equal(await count(), 1);
    await el('redo').click();
    assert.equal(await count(), 2);
    await el('undo').click();
    await el('history').click();
    await mark(0.8, 0.25);
    assert.ok(await el('redo').isDisabled());
    await mark(0.8, 0.75);
    await mark(0.2, 0.75);
    assert.match(await respond(p, false, () => el('close-path').click()), /Replace/);
    assert.ok(await el('close-path').isVisible());
    await respond(p, true, () => el('close-path').click());
    assert.ok(await el('apply').isEnabled());
    await el('undo').click();
    assert.ok(await el('close-path').isVisible());
    assert.equal(await count(), 4);
    await el('redo').click();
    await el('layer-top').click();
    assert.ok(await el('mirror').isChecked());
    await el('width').fill('48');
    await el('width').press('Enter');
    await el('smooth').click();
    assert.equal(await stage.locator('[data-arm]').count(), 2);
    const [download] = await Promise.all([p.waitForEvent('download'), el('svg').click()]);
    const svg = await readFile(required(await download.path()), 'utf8');
    assert.match(svg, /width="[\d.]+in"/);
    assert.match(svg, /<path[^>]+C/);
    await el('apply').click();
    await el('editor').waitFor({ state: 'hidden' });
    const saved = required((await exportCabinet(p)).geometry);
    assert.deepEqual(saved.custom, ['box', 'top']);
    assert.ok(saved.top.some((a) => a.o));
    await p.locator('#cab-undo').click();
    assert.deepEqual((await exportCabinet(p)).geometry?.custom ?? [], []);
    await p.locator('#cab-redo').click();
    assert.deepEqual((await exportCabinet(p)).geometry, saved);
  }));

void test('Touch tools, precision locks and the history panel stay usable on narrow and short screens', () =>
  inStudio('phone', async (p) => {
    const el = await launch(p);
    await el('inspect').tap();
    await el('lock-width').check();
    assert.ok(await el('width').isDisabled());
    await el('x').fill('-22');
    await el('x').press('Enter');
    assert.match(await el('status').innerText(), /locked/);
    assert.equal(await el('x').inputValue(), '-19');
    await el('lock-width').uncheck();
    assert.ok(await el('mirror').isChecked());
    await el('x').fill('-23');
    await el('x').press('Enter');
    assert.equal(await el('width').inputValue(), '46');
    await el('history').tap();
    await checkAccessibility(p, 'Outline history on a phone');
    await el('step-0').tap();
    assert.ok(await el('apply').isDisabled());
    await el('redo').tap();
    assert.ok(await el('apply').isEnabled());
    for (const [width, height] of [
      [320, 690],
      [390, 844],
      [520, 450],
      [844, 390],
    ] as const) {
      await resizeBeforeMenu(p, width, height);
      const elements = await el('editor').evaluate((root) =>
        [
          ...root.querySelectorAll(
            'button:not(.ol-panel button), .ol-row, .ol-head, .ol-body, #outline-stage',
          ),
        ]
          .filter((b) => !b.closest('.ol-panel') && b.getBoundingClientRect().width > 0)
          .map((b) => {
            const { left, right, top, bottom, height } = b.getBoundingClientRect();
            return {
              id: b.id,
              ok:
                left >= -1 &&
                right <= window.innerWidth + 1 &&
                top >= -1 &&
                bottom <= window.innerHeight + 1 &&
                (!(b instanceof HTMLButtonElement) || height >= 43),
            };
          }),
      );
      assert.deepEqual(
        elements.filter((e) => !e.ok),
        [],
        width + ' px',
      );
      await el('pan').tap();
      await el('pen').tap();
      await el('history').tap();
      await el('step-0').tap();
      if (width > 820) await el('history').tap();
      await el('redo').tap();
    }
    await respond(p, true, () => el('cancel').tap());
    await el('editor').waitFor({ state: 'hidden' });
    assert.deepEqual((await exportCabinet(p)).geometry?.custom ?? [], []);
  }));

void test('Outline gestures can split, trim and move anchors, measure, notch and recover', () =>
  inStudio('desktop', async (p) => {
    const el = await launch(p);
    const stage = el('stage');
    const count = () => stage.locator('[data-anchor]').count();
    const anchor = async (i: number) => {
      const b = required(await stage.locator('[data-anchor="' + i + '"]').boundingBox());
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const a = await anchor(0),
      b = await anchor(1);
    await el('measure').click();
    await p.mouse.click(a.x, a.y);
    await p.mouse.click(b.x, b.y);
    assert.match(await el('status').innerText(), /Distance 38 in/);
    await el('add').click();
    await p.mouse.click((a.x + b.x) / 2, a.y);
    assert.equal(await count(), 5);
    await el('remove').click();
    const added = await anchor(1);
    await p.mouse.click(added.x, added.y);
    assert.equal(await count(), 4);
    await el('select').click();
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(a.x - 25, a.y + 15, { steps: 4 });
    await p.keyboard.press('Escape');
    await p.mouse.up();
    assert.equal(await el('width').inputValue(), '38');
    assert.ok(await el('mirror').isChecked());
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(a.x - 25, a.y, { steps: 4 });
    await p.mouse.up();
    assert.ok(Number(await el('width').inputValue()) > 40);
    assert.ok(await el('mirror').isChecked());
    await el('round').click();
    assert.equal(await count(), 6);
    await el('undo').click();
    await el('chamfer').click();
    assert.equal(await count(), 6);
    await el('restore').click();
    assert.equal(await el('width').inputValue(), '38');
    await el('offset').click();
    assert.equal(await el('width').inputValue(), '38.5');
    await el('undo').click();
    await el('operation').selectOption('subtract');
    const r = required(await stage.boundingBox());
    const center = r.x + r.width / 2;
    for (const [x, y] of [
      [-70, -55],
      [70, -55],
      [70, 55],
      [-70, 55],
    ] as const)
      await p.mouse.click(center + x, a.y + y);
    await el('close-path').click();
    assert.equal(await count(), 8, await el('status').innerText());
    await el('layer-side').click();
    assert.ok(await el('mirror').isDisabled());
    assert.ok(!(await el('mirror').isChecked()));
    const initial = await count();
    await el('insert').click();
    assert.equal(await count(), initial + 1);
    await el('delete').click();
    assert.equal(await count(), initial);
    await el('history').click();
    await el('step-0').click();
    assert.ok(await el('mirror').isChecked());
    assert.equal(await count(), 4);
    assert.ok(await el('apply').isDisabled());
    await el('cancel').click();
  }));

void test('Mirror edits remembers a manual opt-out and preserves asymmetric outlines on reopening', () =>
  inStudio('desktop', async (p) => {
    const el = await launch(p);
    const mirror = el('mirror');
    assert.ok(await mirror.isChecked());
    await mirror.uncheck();
    await el('measure').click();
    await el('select').click();
    await el('layer-top').click();
    await el('layer-box').click();
    assert.ok(!(await mirror.isChecked()));
    await el('x').fill('-23');
    await el('x').press('Enter');
    assert.equal(await el('width').inputValue(), '42');
    await el('undo').click();
    assert.ok(!(await mirror.isChecked()));
    await el('redo').click();
    await mirror.click();
    assert.match(await el('status').innerText(), /matching points/);
    assert.ok(!(await mirror.isChecked()));
    await el('apply').click();
    await el('editor').waitFor({ state: 'detached' });
    const saved = required((await exportCabinet(p)).geometry);
    assert.deepEqual(
      saved.box.map((a) => a.x),
      [-23, 19, 19, -19],
    );
    await p.locator('#cab-outline-box').click();
    await el('stage').waitFor();
    assert.ok(!(await mirror.isChecked()));
    assert.ok(await el('apply').isDisabled());
    await el('layer-top').click();
    assert.ok(await mirror.isChecked());
    await el('layer-box').click();
    await el('restore').click();
    assert.ok(await mirror.isChecked());
    await el('undo').click();
    assert.ok(!(await mirror.isChecked()));
    await el('cancel').click();
    await el('editor').waitFor({ state: 'detached' });
    assert.deepEqual((await exportCabinet(p)).geometry, saved);
  }));
