import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { serve } from './scripts/serve.mts';
import { browserEngine, touchContext } from './tests/browser-engine.mts';
import { cameraChoice, menu, studioChoice } from './tests/workspace.mts';
import { required } from './tests/tooling-helpers.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { cabinetCodec, newCabinet } from './.build/editor/editor/cabinet-model.mjs';
import { newModule, equipmentExample } from './.build/editor/editor/equipment-model.mjs';
import { boardDraft } from './.build/editor/editor/pcb-profile.mjs';
import { initialSurfaces } from './.build/editor/editor/surface-model.mjs';

async function example() {
  const surfaces = initialSurfaces();
  for (const face of Object.values(surfaces.faces)) face.visible = true;
  surfaces.faces.front.color = '#ffcc66';
  const equipment = equipmentExample();
  for (const x of [8, 28]) {
    const fan = newModule('fan');
    fan.id = 'fan-' + x;
    fan.body = { x, y: 8, z: 10, width: 8, depth: 4, height: 8, tilt: x === 8 ? 0.123456 : 0 };
    fan.service = { x: 7, up: 0, behind: 0, width: 4, depth: 4, height: 6 };
    equipment.modules.push(fan);
  }
  equipment.boards = [
    {
      ...boardDraft('advanced-56-pt'),
      profile: 'advanced-56-pt',
      id: 'encoder',
      label: 'Coin input',
      x: 17,
      y: 8,
      z: 22,
      turn: '0',
      rise: 2,
    },
  ];
  return cabinetCodec.serialize({
    ...(await newCabinet(true)),
    schemaVersion: 4,
    surfaces,
    equipment,
  });
}

for (const small of [false, true])
  void test(
    '3D cutaway restores the saved shell, picks exact devices and ignores orbit on ' +
      (small ? 'touch' : 'desktop'),
    async () => {
      const server = await serve(),
        address = server.address();
      assert.ok(address && typeof address !== 'string');
      const browser = await browserEngine.launch();
      try {
        const page = await (
          await browser.newContext({
            ...(small ? touchContext : { viewport: { width: 1360, height: 880 } }),
            reducedMotion: 'reduce',
          })
        ).newPage();
        page.setDefaultTimeout(8000);
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        const item = (id: string) => page.locator('#cab-' + id);
        const stage = item('stage');
        const cutaway = item('cutaway');
        const panel = item('equipment');
        const shape = item('tab-cab-shape');
        async function point(id: string, role = 'module') {
          const selector = '[data-gear="' + id + '"][data-role="' + role + '"]';
          await stage.locator(selector).waitFor();
          // Cutaway can redraw the SVG between browser calls. Resolve and hit-test the
          // current part together so a discarded node cannot report a zero-sized box.
          return stage.evaluate((svg, target) => {
            const parts = svg.querySelectorAll(target);
            const el = parts[0];
            if (!el || parts.length !== 1) throw Error('Expected one visible part ' + target);
            const box = el.getBoundingClientRect();
            const x = box.x + box.width / 2,
              y = box.y + box.height / 2;
            const hit = document.elementFromPoint(x, y)?.closest('[data-gear]');
            if (hit !== el)
              throw Error('Unexpected equipment hit ' + hit?.getAttribute('aria-label'));
            return { x, y };
          }, selector);
        }
        async function pick(id: string, role = 'module') {
          const { x, y } = await point(id, role);
          if (small) await page.touchscreen.tap(x, y);
          else await page.mouse.click(x, y);
        }
        const original = await example();
        await page.goto('http://127.0.0.1:' + address.port);
        await studioChoice(page, 'Cabinet');
        await item('blank').click();
        await item('file').setInputFiles({
          name: 'closed.json',
          mimeType: 'application/json',
          buffer: Buffer.from(original),
        });
        await item('confirm').press('Enter');
        await cameraChoice(page, 'Front', true);
        const front = stage.locator('[data-cab-face="front"]');
        await front.waitFor();
        await cutaway.press('Enter');
        await front.waitFor({ state: 'detached' });
        assert.equal(await cutaway.getAttribute('aria-pressed'), 'true');
        const { x, y } = await point('fan-8');
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 35, y - 8, { steps: 4 });
        await page.mouse.up();
        assert.equal(await shape.getAttribute('aria-selected'), 'true');
        await cameraChoice(page, 'Front', true);
        await pick('fan-28');
        const right = panel.locator('[data-device="fan-28"]');
        await right.locator('input:focus').waitFor();
        assert.equal(await right.getByLabel('From left').inputValue(), '28');
        await panel.getByRole('button', { name: 'Show spaces' }).click();
        await pick('fan-8', 'space');
        const left = panel.locator('[data-device="fan-8"]');
        const service = left.locator('details').filter({ hasText: 'Service space' });
        await service.locator('input:focus').waitFor();
        assert.ok(await left.getByText('Exact tilt').isVisible());
        assert.equal(await left.locator('details[open]').count(), 1);
        assert.equal(await service.getByLabel('Width').inputValue(), '4');
        await pick('encoder');
        assert.equal(await item('pcb-label').inputValue(), 'Coin input');
        await item('board-dialog').getByRole('button', { name: 'Cancel' }).click();
        await item('board-dialog').waitFor({ state: 'detached' });
        await pick('display', 'image');
        await panel.locator('details input:focus').waitFor();
        assert.equal(await panel.locator('details input:focus').inputValue(), '31');
        await checkAccessibility(page, 'Cutaway equipment inspection');
        await cutaway.click();
        await front.waitFor();
        assert.equal(await cutaway.getAttribute('aria-pressed'), 'false');
        const exported = page.waitForEvent('download');
        await menu(page, 'File', 'Export cabinet JSON');
        assert.equal(await readFile(required(await (await exported).path()), 'utf8'), original);
        await menu(page, 'Edit', 'Undo');
        assert.equal(await stage.locator('[data-gear]').count(), 0);
        // After undo the blank cabinet has no equipment. A cutaway
        // started from 3D must remain reversible with the camera bar hidden.
        await cutaway.click();
        await item('views').getByText('Front', { exact: true }).click();
        await item('tab-cab-equipment').click();
        const inside = panel.getByRole('button', { name: 'Look inside', exact: true });
        assert.equal(await inside.getAttribute('aria-pressed'), 'true');
        await inside.click();
        assert.equal(await inside.getAttribute('aria-pressed'), 'false');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
        server.close();
      }
    },
  );
