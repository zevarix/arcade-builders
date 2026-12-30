import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAccessibility } from './tests/accessibility.mts';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { menu } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const) {
  void test(
    'Inspect and restore both independent removable cases through the seated shell · ' + size,
    () =>
      inStudio(size, async (p) => {
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        const before = await exportCabinet(p);
        await p.press('#cab-assembly', 'Enter');
        const pane = p.locator('#assembly-inspect'),
          canvas = pane.locator('#inspect-stage');
        const press = async (id: string) => (size === 'phone' ? p.tap(id) : p.press(id, 'Enter'));
        await p.selectOption('#assembly-part', 'M2');
        await press('#assembly-tab-inspect');
        await canvas.locator('svg').waitFor();
        assert.equal(await p.inputValue('#inspect-part'), 'M2');
        const left = await p.inputValue('#inspect-route');
        assert.match(left, /^chain:dock:/);
        assert.match(await pane.locator('.ai-detail').innerText(), /M1 \/ M2 · Dock · Player 1/);
        const geometry = () =>
          canvas.locator('[data-run]').evaluateAll((lines) => lines.map((n) => n.outerHTML));
        const original = await geometry();
        assert.equal(original.length, 8);
        assert.equal(await canvas.locator('[data-stop]').count(), 9);
        await press('#inspect-clear');
        assert.equal(await canvas.locator('[data-piece="M2"][data-clear]').count(), 6);
        assert.equal(await canvas.locator('[data-piece="M4"][data-clear]').count(), 0);
        await p.selectOption('#inspect-part', 'M4');
        const right = await p.inputValue('#inspect-route');
        assert.notEqual(left, right);
        assert.match(await pane.locator('.ai-detail').innerText(), /M3 \/ M4 · Dock · Player 2/);
        const next = await geometry();
        assert.equal(next.length, 8);
        assert.notDeepEqual(next, original);
        await press('#inspect-cut');
        assert.equal(await canvas.locator('[data-piece="M4"]').count(), 0);
        assert.deepEqual(await geometry(), next);
        await pane.getByRole('button', { name: 'Fit route' }).click();
        assert.notDeepEqual(await geometry(), next);
        await pane.getByRole('slider', { name: 'Orbit' }).press('ArrowRight');
        await checkAccessibility(p, 'Routes and cutaways · ' + size);
        await press('#inspect-reset');
        assert.equal(await p.inputValue('#inspect-route'), right);
        assert.equal(await canvas.locator('[data-piece="M4"]').count(), 6);
        assert.equal(await canvas.locator('[data-clear]').count(), 0);
        assert.deepEqual(await geometry(), next);
        await p.selectOption('#inspect-route', left);
        assert.equal(await p.inputValue('#inspect-part'), 'M1');
        await pane.getByRole('button', { name: 'Open shell' }).click();
        assert.ok(await canvas.locator('[data-piece="1"][data-clear]').count());
        assert.equal(await canvas.locator('[data-piece="M1"][data-clear]').count(), 0);
        assert.ok(
          await p
            .locator('#assembly-guide .dialog-body')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await press('#inspect-locate');
        assert.equal(await p.inputValue('#assembly-part'), 'M1');
        assert.equal(await p.locator('#assembly-view [data-piece="M4"]').count(), 6);
        await p.keyboard.press('Escape');
        assert.deepEqual(await exportCabinet(p), before);
      }),
  );
}

void test('Electronic route follows cabinet coordinates and breaks at an incomplete waypoint', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await menu(p, 'Edit', 'Electronics Studio');
    for (const [name, x, z] of [
      ['Supply', '2', '6'],
      ['Light', '5', '10'],
    ] as const) {
      await p.click('#el-add-device');
      await p.selectOption('#el-kind', name === 'Supply' ? 'supply' : 'load');
      await p.fill('#el-name', name);
      await p.fill('#el-x', x);
      await p.fill('#el-y', '4');
      await p.fill('#el-z', z);
      await p.click('#el-apply');
    }
    for (const complete of [true, false]) {
      await p.click('#el-add-lead');
      await p.selectOption('#el-from', { label: 'Supply' });
      await p.selectOption('#el-to', { label: 'Light' });
      await p.fill('#el-name', complete ? 'Corners' : 'Partial');
      await p.fill('#el-slack', '2');
      await p.fill('#el-cut', '8');
      await p.click('#el-waypoint');
      await p.fill('#el-point-0', 'Anchor <A> & B');
      await p.fill('#el-p0-x', '5');
      if (complete) await p.fill('#el-p0-y', '4');
      await p.fill('#el-p0-z', '6');
      await p.click('#el-apply');
    }
    await p.keyboard.press('Escape');
    const before = await exportCabinet(p);
    await p.press('#cab-assembly', 'Enter');
    await p.press('#assembly-tab-inspect', 'Enter');
    const pane = p.locator('#assembly-inspect');
    await pane.locator('svg').waitFor();
    const values = () => pane.locator('dd').allTextContents();
    assert.deepEqual(await values(), ['7 in', '2 in', '9 in', '8 in']);
    assert.match(await pane.locator('.ai-detail').innerText(), /shorter than the route/);
    assert.match(await pane.locator('.ai-stops').innerText(), /Anchor <A> & B/);
    assert.equal(await pane.locator('[data-run]').count(), 2);
    assert.equal(await pane.locator('[data-run][stroke-dasharray]').count(), 0);
    await p.selectOption('#inspect-route', { index: 1 });
    assert.equal(await pane.locator('[data-run]').count(), 0);
    assert.equal(await pane.locator('[data-stop]').count(), 2);
    assert.deepEqual(await values(), ['Unknown', '2 in', 'Unknown', '8 in']);
    assert.match(await pane.locator('.ai-stops').innerText(), /Position unknown/);
    await p.keyboard.press('Escape');
    assert.deepEqual(await exportCabinet(p), before);
  }));
