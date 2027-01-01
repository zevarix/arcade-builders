import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import { machiningTargets } from './.build/editor/editor/machining-cabinet.mjs';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { resizeBeforeMenu } from './tests/workspace.mts';

async function start(page: Page, id: string) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="' + id + '"]').click();
  await gallery.locator('.primary:enabled').click();
  await gallery.waitFor({ state: 'hidden' });
  const el = (key: string) => page.locator('#' + key);
  const press = (key: string) => el(key).press('Enter');
  const save = async (key: string) => {
    const [file] = await Promise.all([page.waitForEvent('download'), press(key)]);
    return readFile(required(await file.path()), 'utf8');
  };
  return { el, press, save };
}

void test('Dock compact 32 keeps both machining edits and their history independent', () =>
  inStudio('desktop', async (page) => {
    const { el, press, save } = await start(page, 'dock-32');
    const history = [await exportCabinet(page)];
    const input = (key: string) => el('machining-' + key);
    for (const i of [0, 1]) {
      const before = required(history[i]);
      const targets = machiningTargets(before);
      await press('cab-machining');
      await press('mc-panel-' + i);
      if (i === 0) {
        await input('reference').selectOption('seimitsu-ls-32-se');
        await input('diameter').fill('1.5');
        await input('depth').fill('0.125');
        await input('x').fill('0.0625');
        await input('unit').selectOption('mm');
        assert.equal(Number(await input('depth').inputValue()), 3.175);
        await input('unit').selectOption('in');
      } else {
        await input('operation').selectOption('new-panel');
        await input('coordinates').selectOption('relative');
        for (const [field, value] of Object.entries({
          x: 0,
          y: 0,
          width: 2,
          height: 2,
          radius: 0.125,
          depth: 0.25,
        }))
          await input(field).fill(String(value));
      }
      assert.match(await input('web').innerText(), i === 0 ? /0.625 in/ : /0.5 in/);
      const draft = await save('machining-print');
      assert.match(draft, /UNAPPLIED PREVIEW/);
      if (i === 0) assert.match(draft, /Temporary comparison/);
      await press('machining-apply');
      assert.match(
        await el('mc-confirmation').innerText(),
        /clears the selected case.*slot fit.*shared mount support and restraint/,
      );
      await press('mc-back');
      await input('status').filter({ hasText: 'unchanged' }).waitFor();
      await press('machining-apply');
      await press('mc-confirm');
      await el('mc-dialog').waitFor({ state: 'detached' });
      const after = await exportCabinet(page);
      const current = machiningTargets(after);
      assert.deepEqual(current[1 - i], targets[1 - i]);
      assert.notEqual(current[i]?.revision, targets[i]?.revision);
      assert.deepEqual(after.shell, before.shell);
      assert.equal(current[0]?.design.parts[0]?.recess?.offset?.x, 0.0625);
      assert.equal(current[0]?.design.parts[0]?.recess?.depth, 0.125);
      if (i === 1) assert.equal(current[1]?.design.pockets?.[0]?.depth, 0.25);
      history.push(after);
    }
    await press('cab-machining');
    const report = await save('mc-print');
    assert.doesNotMatch(report, /Temporary comparison|UNAPPLIED/);
    assert.match(report, /Blind recess/);
    assert.match(report, /Panel pocket 1/);
    await page.keyboard.press('Escape');
    await el('mc-dialog').waitFor({ state: 'detached' });
    for (const [action, state] of [
      ['undo', 1],
      ['undo', 0],
      ['redo', 1],
      ['redo', 2],
    ] as const) {
      await press('cab-' + action);
      assert.deepEqual(await exportCabinet(page), history[state]);
    }
  }));

void test('Compact station layout and report keep the actual bore open for measurement', () =>
  inStudio('phone', async (page) => {
    const { el, save } = await start(page, 'tmnt');
    await el('cab-machining').tap();
    const dialog = el('mc-dialog');
    assert.equal(await dialog.locator('[id^=mc-panel-]').count(), 0);
    await dialog.locator('summary').first().tap();
    assert.match(await dialog.innerText(), /Outside Ø/);
    assert.doesNotMatch(await dialog.innerText(), /\d+\.\d{5,} in/);
    await checkAccessibility(page, 'Station machining on a narrow screen');
    const fit = async () =>
      assert.ok(
        await dialog.evaluate((d) =>
          [d, ...d.querySelectorAll('.dialog-body,summary,button')].every(
            (e) => e.scrollWidth <= e.clientWidth + 1,
          ),
        ),
      );
    await fit();
    await resizeBeforeMenu(page, 520, 320);
    await fit();
    const html = await save('mc-print');
    assert.doesNotMatch(html, /Through opening|NaN|undefined/);
    assert.match(html, /Outside diameters are not bore sizes/);
    assert.match(html, /DXF &amp; print operation reconciliation/);
    assert.match(html, /Withheld \(unmeasured\)/);
    assert.match(html, /Bench record · leave untested items blank/);
  }));
