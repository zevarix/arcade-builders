import assert from 'node:assert/strict';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { inStudio, openGallery, exportCabinet } from '../tests/legend-browser.mts';

async function walkthrough(size: 'desktop' | 'phone') {
  await inStudio(size, async (p) => {
    const live = process.env['ASSEMBLY_LIVE'];
    if (live) {
      assert.match(live, /^[a-f0-9]{40}$/);
      await p.goto('https://arcade.builders/', { timeout: 60000 });
      assert.equal(await p.locator('#build-id').textContent(), 'Build ' + live.slice(0, 8));
    }
    const dialog = p.locator('#assembly-guide[open]');
    const open = async (name: string) => {
      const handle = dialog.locator('#assembly-tab-' + name);
      if (size === 'phone') await handle.tap();
      else await handle.press('Enter');
      assert.equal(await handle.getAttribute('aria-pressed'), 'true');
    };
    const layout = async (label: string) => {
      const overflow = await dialog
        .locator('.dialog-body')
        .evaluate((e) => e.scrollWidth - e.clientWidth);
      assert.ok(overflow <= 1, label + ' overflow ' + overflow);
      assert.equal(await dialog.getByRole('alert').count(), 0, label);
    };
    let docks = 0;
    assert.equal(legends.length, 51);
    for (const l of legends) {
      const label = size + ' · ' + l.id;
      const gallery = await openGallery(p);
      await gallery.locator('[data-preset="' + l.id + '"]').click();
      await gallery.getByRole('button', { name: 'Use cabinet' }).click();
      await gallery.waitFor({ state: 'hidden' });
      const original = await exportCabinet(p);
      await p.press('#cab-assembly', 'Enter');
      const separation = dialog.getByRole('slider', { name: 'Separation' });
      for (const key of ['Home', 'End']) {
        await separation.press(key);
        assert.equal(await separation.inputValue(), key === 'Home' ? '0' : '100');
        assert.ok(await dialog.locator('#assembly-view [data-piece]').count(), label);
      }
      await layout(label + ' exploded');
      await open('steps');
      const step = dialog.getByRole('slider', { name: 'Step position' });
      await step.press('End');
      assert.equal(await step.inputValue(), await step.getAttribute('max'));
      await layout(label + ' steps');
      await open('wiring');
      const harness = dialog.locator('.tr-studio');
      await harness.waitFor();
      await layout(label + ' wiring');
      const dock = original.mount?.source.kind === 'arcade-builders-dock';
      if (dock) {
        docks++;
        const tools = harness.locator('.tr-tools');
        for (const i of [1, 2]) {
          const picker = tools.locator('select');
          if (await picker.count()) await picker.selectOption({ label: 'Dock · Player ' + i });
          else await tools.getByText('Player ' + i, { exact: true }).click();
          await tools.getByText('Signals', { exact: true }).click();
          const wire = harness.getByRole('slider', { name: 'Trace wire' });
          await wire.press('End');
          assert.equal(await wire.inputValue(), '12');
          await tools.getByText('Ground chain', { exact: true }).click();
          await wire.press('End');
          assert.equal(await wire.inputValue(), '9');
          assert.equal(await harness.locator('.tr-chain button').count(), 9);
          assert.match(
            await harness.locator('.tr-summary').innerText(),
            new RegExp('P' + i + ' · Start.*Pin 3'),
          );
          await harness.getByText('Case in 3D', { exact: true }).click();
          assert.equal(await p.inputValue('#assembly-part'), 'M' + 2 * i);
          await open('wiring');
        }
        await tools.getByText('Both', { exact: true }).click();
        assert.equal(await harness.locator('figure').count(), 2);
        await layout(label + ' both');
      }
      await open('usb');
      await dialog.locator('#assembly-usb h2').waitFor();
      if (dock)
        assert.match(await dialog.locator('#assembly-usb').innerText(), /Removable cases · 2/);
      await layout(label + ' usb');
      await open('stock');
      if (dock) assert.equal(await dialog.locator('[data-stock-id^=C]').count(), 12);
      await layout(label + ' stock');
      await dialog.getByText('Show bill of materials', { exact: true }).click();
      await layout(label + ' purchases');
      await dialog.locator('.dialog-close').click();
      await dialog.waitFor({ state: 'detached' });
      assert.deepEqual(await exportCabinet(p), original, label);
      console.log(label + ' passed');
    }
    assert.equal(docks, 3);
    console.log(size + ' · ' + legends.length + ' presets · ' + docks * 2 + ' independent sticks');
  });
}
for (const size of ['desktop', 'phone'] as const) await walkthrough(size);
