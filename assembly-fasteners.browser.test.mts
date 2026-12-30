import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';
import { cabinetCodec } from './.build/editor/editor/cabinet-model.mjs';
import { applyControls, controlTargets } from './.build/editor/editor/cabinet-controls.mjs';
import { template } from './.build/editor/editor/construction-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';

async function open(page: Page) {
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="dock-32"]').click();
  await gallery.getByRole('button', { name: 'Use cabinet' }).click();
  await gallery.waitFor({ state: 'hidden' });
  const before = await exportCabinet(page);
  await page.locator('#cab-assembly').press('Enter');
  await page.locator('#assembly-tab-steps').press('Enter');
  const root = page.locator('#assembly-fasteners');
  return {
    before,
    root,
    part: page.locator('#assembly-part'),
    group: root.locator('#fastener-group'),
    action: (name: string) => root.getByRole('button', { name, exact: true }),
    slider: root.getByRole('slider', { name: 'Fastener sequence' }),
  };
}

void test('Guided hardware moves, pauses, reverses original fastener IDs and stops on view or motion changes', () =>
  inStudio('desktop', async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const { before, root, part, group, action, slider } = await open(page);
    await group.selectOption('A1');
    assert.equal(await part.inputValue(), 'A1');
    assert.equal(await root.locator('circle').count(), 4);
    assert.match(await root.innerText(), /Rear left caster/);
    assert.match(await root.innerText(), /Top view · X right, Y down toward player/);
    const screw = root.locator('.af-moving');
    const start = await screw.getAttribute('transform');
    await action('Play').press('Enter');
    await root.locator('.af-action').filter({ hasText: 'inserting' }).waitFor();
    await action('Pause').press('Enter');
    const paused = await screw.getAttribute('transform');
    assert.notEqual(paused, start);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    assert.equal(await screw.getAttribute('transform'), paused);
    await slider.press('End');
    assert.match(await root.innerText(), /Fastener 4 of 4 · seated/);
    assert.ok(await action('Advance one').isDisabled());
    await action('Remove').click();
    assert.match(await root.innerText(), /Fastener 4 of 4 · ready/);
    await action('Advance one').press('Enter');
    assert.equal(await slider.inputValue(), '1');
    assert.equal(await screw.getAttribute('transform'), start);
    assert.match(await root.innerText(), /Fastener 4 of 4 · out/);
    await action('Play').press('Enter');
    await page.locator('#assembly-tab-wiring').press('Enter');
    await page.locator('#assembly-tab-steps').press('Enter');
    await action('Play').press('Enter');
    await action('Pause').waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await root.getByText(/Reduced motion is on/).waitFor();
    assert.equal(await action('Pause').count(), 0);
    await checkAccessibility(page, 'Assembly · fastener rehearsal');
    await page.keyboard.press('Escape');
    await root.waitFor({ state: 'detached' });
    assert.deepEqual(await exportCabinet(page), before);
  }));

void test('Asymmetric patterns on both detachable tops stay in machining orientation and side pilots rise', () =>
  inStudio('desktop', async (page) => {
    const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
    const targets = structuredClone(controlTargets(c));
    const ids: string[] = [];
    for (const [i, target] of targets.entries()) {
      assert.equal(target.kind, 'mounted');
      const part = required(target.design.parts[0]);
      part.mounts = [
        { kind: 'through', offsetX: -1, offsetY: -1, diameter: 0.125 },
        { kind: 'through', offsetX: 1, offsetY: i, diameter: 0.125 },
      ];
      ids.push('M' + (2 * i + 1) + ':' + part.id);
    }
    const edited = structuredClone(await applyControls(c, targets));
    edited.construction = {
      stock: {},
      operations: [{ ...template('left', 'screw'), direction: 'along' }],
    };
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').press('Enter');
    await page.locator('#cab-front').waitFor();
    await page.locator('#cab-file').setInputFiles({
      name: 'patterns.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(edited)),
    });
    await page.locator('#cab-confirm').press('Enter');
    await page.locator('#cab-assembly').press('Enter');
    await page.locator('#assembly-tab-steps').press('Enter');
    const root = page.locator('#assembly-fasteners');
    const pattern = async (id: string) => {
      await root.locator('#fastener-group').selectOption(id);
      return root
        .locator('circle')
        .evaluateAll((dots) => dots.map((d) => Number(d.getAttribute('cy'))));
    };
    assert.equal(ids.length, 2);
    for (const id of ids) {
      const [rear, front] = await pattern(id);
      assert.ok(required(front) > required(rear), id);
      assert.match(await root.innerText(), /Y down toward player/);
    }
    const [bottom, top] = await pattern('Pilot 1');
    assert.ok(required(top) < required(bottom));
    assert.match(await root.innerText(), /X right, Y up/);
    assert.match(await root.innerText(), /Screw head side unknown/);
  }));

void test('Reduced-motion phone can step through count-only attachments and both sticks retain unknown hardware separately', () =>
  inStudio('phone', async (page) => {
    const { root, part, group, action, slider } = await open(page);
    await group.selectOption('R1');
    assert.equal(await part.inputValue(), 'R1');
    assert.equal(await action('Play').count(), 0);
    assert.match(await root.innerText(), /Count only.*head side unknown/);
    assert.equal(await root.locator('circle').count(), 0);
    await action('Remove').tap();
    await slider.press('End');
    assert.match(await root.innerText(), /Fastener 1 of 4 · out/);
    await action('Back one').tap();
    assert.equal(await slider.inputValue(), '3');
    assert.match(await root.innerText(), /Fastener 2 of 4 · out/);
    assert.ok(
      await page
        .locator('#assembly-guide .dialog-body')
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await checkAccessibility(page, 'Assembly · manual fastener steps on phone');
    for (const [index, code] of ['M1', 'M2', 'M3', 'M4'].entries()) {
      await part.selectOption(code);
      assert.equal(await group.inputValue(), '');
      assert.match(
        await root.innerText(),
        new RegExp(
          code + ' · Player ' + (index < 2 ? 1 : 2) + '.*Fastener positions and access unknown',
        ),
      );
      assert.equal(await slider.count(), 0);
    }
  }));
