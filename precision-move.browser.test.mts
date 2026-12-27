import assert from 'node:assert/strict';
import { test } from 'node:test';
import { starterFightStick, normalizeDesign } from './.build/editor/model.mjs';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { cameraChoice, menu, resizeBeforeMenu, studioChoice, view } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

void test('3D Move locks panel axes during preview, snapping and keyboard nudges', async () => {
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Seed a position more precise than the inspector can display.
    const design = starterFightStick();
    const measured = design.parts.find((p) => p.id === 'b1');
    assert.ok(measured);
    measured.y = 5.45000189;
    await page.addInitScript(
      (value) => localStorage.setItem('arcade-planner/design-v7', value),
      JSON.stringify(design),
    );
    await page.goto('http://127.0.0.1:' + address.port);
    const stage = page.locator('#model-stage');
    const axis = page.locator('#model-axis');
    const readout = page.locator('#model-position');
    const cap = stage.locator('[data-raised="b1"]');
    const undo = page.locator('#undo');
    const saved = () => page.evaluate(() => localStorage.getItem('arcade-planner/design-v7'));
    async function stored(id: string) {
      const data = await saved();
      assert.ok(data);
      const p = normalizeDesign(JSON.parse(data)).parts.find((p) => p.id === id);
      assert.ok(p);
      return { x: p.x, y: p.y };
    }
    async function choose(label: string) {
      await axis.click();
      await page
        .locator('#flyout')
        .getByRole('menuitemradio', { name: label, exact: true })
        .click();
      assert.equal(await axis.innerText(), 'Axis · ' + label);
    }
    async function drag(dx: number, dy: number) {
      // Firefox can expose the detached dialog's replacement scene before
      // its SVG has a painted box. Require a stable, hit-testable cap first.
      await cap.hover();
      const box = await cap.boundingBox();
      assert.ok(box && box.width > 0 && box.height > 0);
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 5 });
    }
    const point = (id = 'b1') =>
      stage.locator('[data-control="' + id + '"]').evaluate((el) => {
        if (!(el instanceof SVGGElement)) throw Error('Missing control');
        const { e: x, f: y } = el.transform.baseVal.getItem(0).matrix;
        return { x, y };
      });
    await page.locator('#model-details').filter({ hasText: 'Panel only' }).waitFor();
    assert.ok(await axis.isHidden());
    await studioChoice(page, 'Inches');
    await page.locator('#model-move').click();
    await cameraChoice(page, 'Top');
    await page.locator('#snap').selectOption('.25');
    await choose('X only');
    await cap.click();
    const keys = page.locator('#model-keys');
    assert.match((await stage.getAttribute('aria-describedby')) ?? '', /model-keys/);
    assert.match((await keys.textContent()) ?? '', /Move · X only · Button 1\. Arrow keys nudge/);
    const initial = await point();
    const before = await saved();
    assert.equal(await readout.innerText(), 'X 9.4 · Y 5.45 in');
    await drag(-38, 27);
    const preview = await point();
    assert.equal(preview.y, initial.y, 'an off-grid row stays fixed');
    assert.ok(preview.x < initial.x && Number.isInteger(preview.x * 4));
    assert.match(await readout.innerText(), /Y 5\.45 in · ΔX -[\d.]+ · ΔY 0$/);
    assert.equal(await saved(), before);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(await point(), initial);
    assert.equal(await readout.innerText(), 'X 9.4 · Y 5.45 in');
    assert.ok(await undo.isDisabled());
    await drag(-38, 27);
    await page.mouse.up();
    assert.deepEqual(await point(), preview);
    assert.deepEqual(await stored('b1'), { x: preview.x, y: measured.y });
    assert.equal(await readout.innerText(), 'X ' + preview.x + ' · Y 5.45 in');
    await undo.click();
    assert.deepEqual(await point(), initial);
    assert.ok(await undo.isDisabled());
    await cap.click();
    await stage.press('ArrowDown');
    assert.deepEqual(await point(), initial);
    assert.ok(await undo.isDisabled());
    await stage.press('Shift+ArrowLeft');
    assert.equal(await readout.innerText(), 'X 8.4 · Y 5.45 in');
    assert.equal((await stored('b1')).y, measured.y);
    await choose('Y only');
    assert.match((await keys.textContent()) ?? '', /Move · Y only · Button 1/);
    await cameraChoice(page, 'Orbit');
    const start = await point();
    await drag(25, -42);
    await page.mouse.up();
    const end = await point();
    assert.equal(end.x, start.x);
    assert.ok(end.y !== start.y && Number.isInteger(end.y * 4));
    await stage.press('ArrowRight');
    assert.deepEqual(await point(), end);
    await stage.press('ArrowDown');
    const nudged = await point();
    assert.deepEqual(nudged, { x: end.x, y: end.y + 0.25 });
    await page.locator('#model-navigate').click();
    assert.match((await keys.textContent()) ?? '', /Navigate\. Arrow keys rotate/);
    assert.ok((await axis.isHidden()) && (await readout.isHidden()));
    const camera = await stage.getAttribute('viewBox');
    await stage.press('Shift+ArrowLeft');
    assert.notEqual(await stage.getAttribute('viewBox'), camera);
    assert.deepEqual(await point(), nudged);
    await page.locator('#model-move').click();
    await choose('Free');
    await stage.press('ArrowRight');
    assert.ok((await point()).x > nudged.x);
    await cameraChoice(page, 'Top');
    await choose('X only');
    const first = await stored('b1');
    const second = await stored('b2');
    await stage.locator('[data-raised="b2"]').click();
    await cap.click({ modifiers: ['Shift'] });
    assert.match((await keys.textContent()) ?? '', /2 selected, anchor Button 2/);
    assert.match(await readout.innerText(), /^Button 2 · X /);
    await drag(-27, 18);
    assert.match(await readout.innerText(), /^Button 1 · X .*ΔY 0$/);
    await page.mouse.up();
    const shifted = await stored('b1');
    const mate = await stored('b2');
    assert.ok(shifted.x < first.x);
    assert.equal(shifted.y, first.y);
    assert.equal(mate.y, second.y);
    assert.ok(Math.abs(shifted.x - first.x - (mate.x - second.x)) < 1e-9);
    await menu(page, 'Arrange', 'Group selection');
    await page.locator('#selection-group-name').fill('Action pair');
    await page.locator('#selection-group-apply').click();
    await page.locator('#selection-group-dialog').waitFor({ state: 'detached' });
    const grouped = await saved();
    assert.ok(grouped);
    const group = normalizeDesign(JSON.parse(grouped)).groups[0];
    assert.equal(group?.label, 'Action pair');
    assert.deepEqual(group.members, ['b1', 'b2']);
    // Drag the left button past the right edge. The right button sets the limit.
    await drag(560, -40);
    assert.equal(await saved(), grouped);
    await page.mouse.up();
    const left = await stored('b1');
    const right = await stored('b2');
    assert.equal(left.y, shifted.y);
    assert.equal(right.y, mate.y);
    assert.ok(Math.abs(left.x - shifted.x - (right.x - mate.x)) < 1e-9);
    const rim = design.parts.find((p) => p.id === 'b2');
    assert.ok(rim);
    assert.ok(Math.abs(right.x + rim.diameter / 2 - design.panel.width) < 1e-9);
    const clamped = await saved();
    await stage.press('ArrowRight');
    assert.equal(await saved(), clamped);
    await view(page, '2d');
    assert.ok(await axis.isHidden());
    assert.equal(await page.locator('#snapbox #snap').inputValue(), '.25');
    for (const [id, at] of [
      ['b1', left],
      ['b2', right],
    ] as const)
      assert.equal(
        await page.locator('#layout .component[data-id="' + id + '"]').getAttribute('transform'),
        'translate(' + at.x + ' ' + at.y + ')',
      );
    await undo.click();
    assert.equal(await saved(), grouped);
    await view(page, '3d');
    await page.locator('#model-move').click();
    await studioChoice(page, 'Millimeters');
    await resizeBeforeMenu(page, 390, 844);
    await choose('Y only');
    assert.match(await readout.innerText(), / mm$/);
    assert.ok(
      await page.locator('#studio-model').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await checkAccessibility(page, '3D constrained movement on a narrow screen');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
