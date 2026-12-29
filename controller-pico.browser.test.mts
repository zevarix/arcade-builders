import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAccessibility } from './tests/accessibility.mts';
import { exportCabinet, inStudio } from './tests/legend-browser.mts';
import { studioChoice, tab } from './tests/workspace.mts';

void test('A phone can place a Pico H inside a removable stick, check its pins and replace it without carrying fitted measurements', () =>
  inStudio('phone', async (page) => {
    await studioChoice(page, 'Millimeters');
    await tab(page, 'panel');
    await page.locator('#plan-enclosure').click();
    const field = (key: string) => page.locator('#enclosure-' + key);
    const pcb = (key: string) => field('install-pcb-' + key);
    const measure = async (values: Record<string, number>) => {
      for (const [key, n] of Object.entries(values)) await field(key).fill(String(n));
      await field('preview').click();
      await field('status').filter({ hasText: 'Measurement preview updated' }).waitFor();
      await page.locator('#enclosure-close:enabled').waitFor();
    };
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
    await pcb('profile').selectOption('pico-h');
    assert.equal(await pcb('pass-plug').isVisible(), false);
    assert.equal(await pcb('rise').inputValue(), '');
    for (const [id, value] of Object.entries({
      x: 40,
      y: 50,
      z: 25,
      drop: 8,
      'post-height': 7,
      'post-width': 3.5,
      plug: 20,
      bend: 12,
    }))
      await pcb(id).fill(String(value));
    await pcb('sockets').locator('summary').click();
    for (const [turn, side] of [
      ['0', 'rear'],
      ['90', 'right'],
      ['180', 'front'],
      ['270', 'left'],
    ] as const) {
      await pcb('turn').selectOption(turn);
      assert.ok((await pcb('sockets').innerText()).includes('USB Micro-B · ' + side));
      assert.ok(
        await pcb('sockets')
          .locator('svg')
          .evaluate((svg) => {
            const frame = svg.getBoundingClientRect();
            return Array.from(svg.querySelectorAll('text')).every((t) => {
              const rect = t.getBoundingClientRect();
              return (
                rect.left >= frame.left &&
                rect.right <= frame.right &&
                rect.top >= frame.top &&
                rect.bottom <= frame.bottom
              );
            });
          }),
      );
    }
    await pcb('turn').selectOption('90');
    assert.match(await pcb('sockets').innerText(), /right · X 91 mm · Y 60.5 mm/);
    await pcb('bench').locator('summary').click();
    const bench = () => pcb('bench').innerText();
    assert.match(await bench(), /1–20 at Y 51.61 mm · 40–21 at Y 69.39 mm/);
    assert.match(await bench(), /SWD connector · left/);
    assert.doesNotMatch(await bench(), /H1|XFCN/);
    await pcb('bench-underside').fill('9');
    assert.match(await bench(), /Entered drop short by 1 mm.*Post height short by 2 mm/);
    await field('install-allowance').fill('0');
    await field('preview').click();
    await field('status').filter({ hasText: 'Installation preview updated' }).waitFor();
    await page.locator('#enclosure-close:enabled').waitFor();
    assert.match(await field('install-detail').innerText(), /drop exceeds standoff height/);
    await pcb('profile').selectOption('pico-r3');
    assert.equal(await pcb('turn').inputValue(), '90');
    assert.equal(await pcb('x').inputValue(), '40');
    for (const id of ['bench-underside', 'drop', 'post-height', 'plug', 'bend'])
      assert.equal(await pcb(id).inputValue(), '');
    assert.match(await bench(), /SWD pads · left/);
    await pcb('profile').selectOption('mini-70');
    assert.match(await bench(), /H1 center/);
    assert.equal(await pcb('bench-underside').isVisible(), false);
  }));

void test('Cabinet Pico placement rejects impossible fitted measurements, then saves an unmeasured reference', () =>
  inStudio('desktop', async (page) => {
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-example').click();
    await page.locator('#cab-tab-cab-equipment').click();
    const equipment = page.locator('#cab-equipment');
    await equipment.getByRole('button', { name: 'Devices', exact: true }).click();
    await equipment.getByRole('button', { name: 'Add RP2040 board' }).click();
    const field = (id: string) => page.locator('#cab-pcb-' + id);
    const dialog = page.locator('#cab-board-dialog');
    const apply = dialog.getByRole('button', { name: 'Place board' });
    await field('profile').selectOption('pico-r3');
    await field('label').fill('P1');
    for (const id of ['x', 'y', 'z']) await field(id).fill('4');
    await field('rear').fill('0');
    assert.ok(await apply.isDisabled());
    assert.match(await dialog.innerText(), /Micro-B socket projects/);
    await field('rear').clear();
    await field('sockets').locator('summary').click();
    assert.match(await field('sockets').innerText(), /USB Micro-B · rear · X 4.4134 in · Y 4 in/);
    assert.ok(await apply.isEnabled());
    await checkAccessibility(page, 'Pico R3 placement');
    await apply.click();
    await dialog.waitFor({ state: 'detached' });
    const saved = await exportCabinet(page);
    const board = saved.equipment?.boards?.[0];
    assert.equal(board?.profile, 'pico-r3');
    assert.equal(board.drop, null);
    assert.equal(board.rear, null);
  }));
