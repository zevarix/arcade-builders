import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAccessibility } from './tests/accessibility.mts';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { studioChoice } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const) {
  void test(
    'Follow each stick from Wiring through connector conflicts, installation and 3D routes · ' +
      size,
    () =>
      inStudio(size, async (p) => {
        const activate = async (selector: string) =>
          size === 'phone' ? p.tap(selector) : p.press(selector, 'Enter');
        const selected = (selector: string) => p.innerText(selector + ' option:checked');
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        await studioChoice(p, 'Wiring');
        await activate('#wire-auto');
        const docks = p.locator('.aw-group[data-panel^="dock:"]');
        for (const i of [0, 1]) {
          const g = docks.nth(i);
          await g.locator('.aw-board').selectOption('+pico');
          await g.locator('.aw-prefix').fill('P' + (i + 1));
          await g.locator('.aw-chain').check();
        }
        await activate('#auto-wire-apply');
        await p.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
        await p.selectOption('#wire-panel', { label: 'Dock · Player 2' });
        await p.selectOption('#wire-target', { label: 'Joystick · Ground' });
        await activate('#wire-controller-studio');
        assert.match(await selected('#ch-lead'), /P2-G .*Joystick · Ground/);
        await p.selectOption('#ch-lead', { label: 'P2-S-5 · LP · Signal' });
        await p.selectOption('#ch-blade', '2.8 mm');
        await p.selectOption('#ch-socket', '4.8 mm');
        await p.selectOption('#ch-adapter', 'Direct');
        await activate('#ch-save');
        await activate('#controller-tab-install');
        assert.match(await p.innerText('.cs-info'), /On hold · LP[\s\S]*P2-S-5/);
        assert.ok(await p.isDisabled('#cs-mark'));
        await p.selectOption('#cs-group', { label: 'Dock · Player 1' });
        await p.locator('#controller-install [data-pin="14"]').press('Space');
        assert.match(await p.innerText('.cs-info'), /Open · LP[\s\S]*P1-S-5/);
        await activate('#controller-install .tr-pins summary');
        const pins = p.locator('#controller-install .tr-bank');
        assert.equal(await pins.locator(':scope > *').count(), 10);
        assert.match(await pins.locator('[aria-pressed=true]').innerText(), /14 · GP10[\s\S]*LP/);
        assert.match(await pins.locator(':scope > :nth-child(6)').innerText(), /27 · GP21/);
        assert.ok(
          await pins.evaluate(
            (bank) =>
              bank.scrollWidth <= bank.clientWidth + 1 &&
              [...bank.querySelectorAll('button')].every(
                (b) => b.getBoundingClientRect().height >= 44,
              ),
          ),
        );
        await checkAccessibility(p, 'Expanded Pico pin detail · ' + size);
        await activate('#controller-install .tr-bank > :nth-child(7)');
        assert.match(await p.innerText('.cs-info'), /Open · MP[\s\S]*Pin 15/);
        assert.ok(await pins.isVisible());
        await activate('#controller-tab-firmware');
        assert.equal(await selected('#cs-group'), 'Dock · Player 1');
        await activate('#controller-tab-hardware');
        assert.equal(await selected('#ch-lead'), 'P1-S-6 · MP · Signal');
        assert.equal(await p.inputValue('#ch-socket'), 'unknown');
        await p.selectOption('#ch-panel', { label: 'Dock · Player 2' });
        await p.selectOption('#ch-lead', { label: 'P2-S-5 · LP · Signal' });
        assert.equal(await p.inputValue('#ch-socket'), '4.8 mm');
        await p.selectOption('#ch-socket', '2.8 mm');
        await activate('#ch-save');
        await activate('#controller-tab-install');
        await activate('#cs-mark');
        assert.match(await p.innerText('.cs-info'), /Recorded · LP[\s\S]*P2-S-5/);
        await activate('#controller-tab-hardware');
        await activate('#ch-save');
        await activate('#controller-tab-install');
        assert.match(await p.innerText('.cs-info'), /Recorded · LP[\s\S]*P2-S-5/);
        await activate('#controller-tab-hardware');
        await p.selectOption('#ch-socket', '4.8 mm');
        await activate('#ch-save');
        await activate('#controller-tab-install');
        assert.match(await p.innerText('.cs-info'), /On hold · LP[\s\S]*P2-S-5/);
        await p.selectOption('#cs-group', { label: 'Controller' });
        await activate('#controller-tab-hardware');
        assert.equal(await selected('#ch-panel'), 'Controller');
        assert.equal(await p.locator('#ch-save').count(), 0);
        await p.keyboard.press('Escape');
        await p.locator('#controller-studio').waitFor({ state: 'detached' });

        await p.selectOption('#wire-target', { label: 'Joystick · Lighting' });
        await activate('#wire-controller-studio');
        assert.equal(await selected('#ch-lead'), 'Joystick · Lighting');
        assert.equal(await p.locator('#ch-save').count(), 0);
        await activate('#controller-tab-install');
        assert.match(await p.innerText('#controller-install'), /Joystick · Lighting is unassigned/);
        assert.equal(await p.locator('#cs-mark').count(), 0);
        await p.selectOption('#cs-contact', { index: 0 });
        assert.match(await p.innerText('.cs-info'), /Joystick Up[\s\S]*P2-S/);
        await p.keyboard.press('Escape');
        await p.locator('#controller-studio').waitFor({ state: 'detached' });

        await studioChoice(p, 'Cabinet');
        await activate('#cab-assembly');
        for (const player of [2, 1]) {
          await activate('#assembly-tab-wiring');
          await p
            .locator('.tr-tools')
            .getByText('Player ' + player)
            .click();
          await p.locator('#assembly-wiring [data-pin="14"]').press('Space');
          await activate('#assembly-tab-inspect');
          assert.equal(
            await selected('#inspect-route'),
            'P' + player + '-S-5 · LP · signal · P' + player,
          );
          assert.equal(await p.inputValue('#inspect-part'), player === 2 ? 'M3' : 'M1');
          await p.selectOption('#inspect-route', {
            label: 'P' + player + '-S-6 · MP · signal · P' + player,
          });
          await activate('#assembly-tab-wiring');
          assert.match(
            await p.innerText('.tr-summary'),
            new RegExp('P' + player + ' · MP.*Pin 15'),
          );
        }
      }),
  );
}

void test('An explicit integrated control overrides the previous wire on the same station', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="tmnt"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await p.press('#cab-assembly', 'Enter');
    for (const [code, expected] of [
      ['P3', 'P1 · Action 1'],
      ['P4', 'P1 · Action 2'],
      ['P7', 'P2 · Action 1'],
      ['P8', 'P2 · Action 2'],
    ] as const) {
      await p.selectOption('#assembly-part', code);
      await p.click('#assembly-tab-wiring');
      const wire = await p.innerText('#assembly-wiring .tr-summary');
      assert.ok(wire.startsWith(expected), code + ' selected ' + wire);
      await p.click('#assembly-tab-exploded');
      assert.equal(await p.inputValue('#assembly-part'), code);
    }
  }));

void test('A case jump shows the full return while direct routes keep the individual ground lead', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').tap();
    await gallery.getByRole('button', { name: 'Use cabinet' }).tap();
    await gallery.waitFor({ state: 'hidden' });
    await p.press('#cab-assembly', 'Enter');
    const harness = p.locator('#assembly-wiring');
    const route = p.locator('#inspect-route');
    const stops = p.locator('#inspect-stage [data-stop]');
    await p.tap('#assembly-tab-wiring');
    await harness.getByText('Player 2', { exact: true }).tap();
    await harness.getByText('Ground chain', { exact: true }).tap();
    await harness.getByRole('slider', { name: 'Trace wire' }).press('End');
    assert.match(await harness.locator('.tr-summary').innerText(), /P2 · Start.*Pin 3/);
    await p.tap('#assembly-tab-inspect');
    await route.waitFor();
    const single = await route.inputValue();
    assert.match(single, /^contact:dock:/);
    assert.equal(await stops.count(), 2);
    await p.tap('#assembly-tab-wiring');
    await harness.getByText('Case in 3D', { exact: true }).tap();
    await p.tap('#assembly-tab-kit');
    await p.tap('#assembly-tab-inspect');
    assert.equal(await p.inputValue('#inspect-part'), 'M4');
    const chain = await route.inputValue();
    assert.match(chain, /^chain:dock:/);
    assert.equal(await stops.count(), 9);
    await route.selectOption(single);
    await p.tap('#assembly-tab-wiring');
    assert.match(await harness.locator('.tr-summary').innerText(), /P2 · Start.*Pin 3/);
    await p.tap('#assembly-tab-inspect');
    assert.equal(await route.inputValue(), single);
    assert.equal(await stops.count(), 2);
    await p.tap('#assembly-tab-wiring');
    await harness.getByText('Signals', { exact: true }).tap();
    await harness.locator('[data-pin="14"]').press('Space');
    await p.tap('#assembly-tab-inspect');
    await route.selectOption(chain);
    await p.tap('#assembly-tab-kit');
    await p.tap('#assembly-tab-inspect');
    assert.equal(await route.inputValue(), chain);
    await p.tap('#assembly-tab-wiring');
    assert.match(await harness.locator('.tr-summary').innerText(), /P2 · Start.*Pin 3/);
    assert.equal(await harness.locator('.tr-chain button').count(), 9);
  }));
