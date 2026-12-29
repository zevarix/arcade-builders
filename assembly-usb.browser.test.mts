import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { checkAccessibility } from './tests/accessibility.mts';
import { exportCabinet, inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const)
  void test(
    'USB cable and switch harness stay separate across the read-only assembly view · ' + size,
    () =>
      inStudio(size, async (p) => {
        const gallery = await openGallery(p);
        await gallery.locator('[data-preset="dock-32"]').click();
        await gallery.getByRole('button', { name: 'Use cabinet' }).click();
        await gallery.waitFor({ state: 'hidden' });
        await menu(p, 'Edit', 'Electronics Studio');
        await p.click('#el-draft');
        await p.click('#el-tab-leads');
        await p.selectOption('#el-lead', { label: 'Hub upstream' });
        await p.click('#el-edit');
        assert.ok(await p.isHidden('#el-link'));
        await p.fill('#el-fromPort', 'Host 1');
        await p.fill('#el-toPort', 'Hub in');
        await p.fill('#el-harness', 'Data cable');
        await p.fill('#el-connector', 'Stock <A> & B');
        await p.fill('#el-slack', '2');
        await p.selectOption('#el-usb-path', 'hub');
        await p.selectOption('#el-usb-from', 'aPlug');
        await p.selectOption('#el-usb-to', 'bPlug');
        await p.selectOption('#el-usb-data', 'power');
        await p.selectOption('#el-usb-relief', 'from');
        if (size === 'phone') {
          assert.ok(
            await p.locator('#el-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          );
          await checkAccessibility(p, 'USB cable details on a phone');
        }
        await p.click('#el-apply');
        assert.match(await p.innerText('#el-detail'), /Power only cannot carry USB data/);
        await p.click('#el-edit');
        assert.equal(await p.inputValue('#el-usb-from'), 'aPlug');
        await p.selectOption('#el-usb-data', 'data');
        await p.selectOption('#el-usb-relief', 'both');
        await p.click('#el-apply');
        await p.click('#el-add-lead');
        await p.selectOption('#el-kind', 'usb');
        await p.selectOption('#el-usb-path', 'adapter');
        await p.selectOption('#el-kind', 'signal');
        assert.equal(await p.locator('#el-usb-path').count(), 0);
        assert.ok(await p.isVisible('#el-link'));
        await p.fill('#el-name', 'Joystick lead');
        await p.fill('#el-connector', 'Harness plug');
        await p.selectOption('#el-switch-style', 'joystick');
        await p.selectOption('#el-switch-returns', 'common');
        await p.click('#el-apply');
        const saved = p.waitForEvent('download');
        await p.click('#el-guide');
        const html = await readFile(required(await (await saved).path()), 'utf8');
        assert.match(html, /USB-A plug → USB-B plug/);
        assert.match(html, /5-pin joystick plug/);
        assert.match(html, /Stock &lt;A&gt; &amp; B/);
        await p.keyboard.press('Escape');
        const before = await exportCabinet(p);
        const signal = required(before.electronics?.leads.find((l) => l.kind === 'signal'));
        assert.deepEqual(signal.switchHarness, { style: 'joystick', returns: 'common' });
        assert.equal(signal.usb, undefined);
        assert.equal(before.electronics?.leads.filter((l) => l.usb).length, 1);
        await p.press('#cab-assembly', 'Enter');
        await p.press('#assembly-tab-usb', 'Enter');
        const pane = p.locator('#assembly-usb');
        await pane.locator('h2').waitFor();
        const text = await pane.innerText();
        for (const expected of [
          'Removable cases · 2',
          'USB cables · 3',
          'Hub upstream',
          'Host 1',
          'Hub in',
          'Data cable',
          'Stock <A> & B',
          'Strain relief · Both ends',
          '5-pin joystick plug',
          'Shared return',
          'Position unknown',
        ])
          assert.ok(text.includes(expected), expected);
        assert.ok(
          await p
            .locator('#assembly-guide .dialog-body')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await pane.locator('summary').first().press('Enter');
        await checkAccessibility(p, 'Read-only USB and devices · ' + size);
        await p.keyboard.press('Escape');
        assert.deepEqual(await exportCabinet(p), before);
      }),
  );

void test('Both removable sticks retain the actual Wiring assignments when returning to Cabinet', () =>
  inStudio('desktop', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    await studioChoice(p, 'Wiring');
    await p.click('#wire-auto');
    const groups = p.locator('#auto-wire-dialog .aw-group[data-panel^="dock:"]');
    await groups.first().waitFor();
    assert.equal(await groups.count(), 2);
    for (const [i, group] of (await groups.all()).entries()) {
      await group.locator('.aw-board').selectOption('+pico');
      await group.locator('.aw-prefix').fill('Harness-' + (i + 1));
      await group.locator('.aw-chain').check();
    }
    await p.click('#auto-wire-apply');
    await p.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
    await studioChoice(p, 'Cabinet');
    await menu(p, 'Edit', 'Electronics Studio');
    await p.click('#el-draft');
    await p.click('#el-auto');
    await p.click('#el-auto-apply');
    await p.keyboard.press('Escape');
    const saved = await exportCabinet(p);
    assert.equal(saved.electronics?.leads.filter((l) => l.kind === 'usb').length, 5);
    await studioChoice(p, 'Wiring');
    await p.selectOption('#wire-panel', { index: 2 });
    assert.equal(await p.inputValue('#wire-plug'), 'Harness-2');
    await p.fill('#wire-plug', 'Second joystick');
    await p.locator('#wire-plug').blur();
    await studioChoice(p, 'Cabinet');
    await p.press('#cab-assembly', 'Enter');
    await p.click('#assembly-tab-usb');
    const pane = p.locator('#assembly-usb');
    await pane.locator('h2').waitFor();
    const entries = pane.locator('.au-grid').first().getByRole('article');
    assert.equal(await entries.count(), 2);
    const a = await entries.nth(0).innerText(),
      b = await entries.nth(1).innerText();
    assert.match(a, /Harness-1/);
    assert.doesNotMatch(a, /Second joystick|Harness-2/);
    assert.match(b, /Second joystick/);
    assert.doesNotMatch(b, /Harness-1/);
    assert.doesNotMatch(a + b, /independent encoder signal|Encoder · Unconfirmed/);
    assert.match(await pane.innerText(), /USB cables · 5/);
    await p.keyboard.press('Escape');
    assert.deepEqual(await exportCabinet(p), saved);
  }));
