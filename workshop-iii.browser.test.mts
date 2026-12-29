import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { checkAccessibility } from './tests/accessibility.mts';
import { required } from './tests/tooling-helpers.mts';
import { cabinetSnapshot } from './.build/editor/editor/sheet-plan.mjs';
import { newWorkshop, readWorkshop } from './.build/editor/editor/ready-record.mjs';

void test('First build previews an earlier job, cancels without mutation, carries one measurement and privately restores progress', () =>
  inStudio('phone', async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await gallery.waitFor({ state: 'hidden' });
    const original = await exportCabinet(p);
    const current = await cabinetSnapshot(original);
    const old = await cabinetSnapshot({ ...original, label: 'Prior job' });
    const previous = newWorkshop(old.doc, old.digest);
    Object.assign(required(previous.parts[0]), {
      material: 'Maple',
      basis: 'Measured',
      source: 'Offcut A',
    });
    previous.checks.fill(true);
    const ready = (id: string) => p.locator('#ready-' + id);
    const press = (id: string) => ready(id).press('Enter');
    const download = async (id: string) => {
      const [file] = await Promise.all([p.waitForEvent('download'), press(id)]);
      return readFile(required(await file.path()), 'utf8');
    };
    await p.locator('#cab-ready').press('Enter');
    await ready('machining').locator('summary').first().tap();
    for (const label of ['Dock 1', 'Dock 2'])
      await ready('machining')
        .getByText(new RegExp(label + ' .*9 parts'))
        .first()
        .waitFor();
    await press('first');
    await ready('carry').locator('summary').click();
    await ready('previous').setInputFiles(
      [old.json, JSON.stringify(previous)].map((s, i) => ({
        name: i + '.json',
        mimeType: 'application/json',
        buffer: Buffer.from(s),
      })),
    );
    await ready('carry').locator('input[value=P01]').check();
    await checkAccessibility(p, 'First build revision comparison on a phone');
    await press('carry-apply');
    await press('cancel');
    await ready('confirmation').waitFor({ state: 'detached' });
    assert.doesNotMatch(await download('save'), /Offcut A/);
    await press('carry-apply');
    await press('confirm');
    await ready('status').filter({ hasText: 'Measurements carried' }).waitFor();
    await press('first');
    await ready('step-0').check();
    await ready('handoff').fill('Recheck left <plate>');
    const data = await download('save');
    const restored = readWorkshop(data, current.doc, current.digest);
    assert.equal(restored.parts[0]?.source, 'Offcut A');
    assert.ok(restored.checks.every((x) => !x));
    assert.equal(restored.journey?.reviewed[0], true);
    const report = await download('report');
    assert.match(report, /Recheck left &lt;plate&gt;/);
    assert.match(report, /Final inspection/);
    await press('close');
    await ready('dialog').waitFor({ state: 'detached' });
    assert.deepEqual(await exportCabinet(p), original);
    await p.locator('#cab-ready').press('Enter');
    await ready('file').setInputFiles({
      name: 'workshop.json',
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    });
    await ready('status').filter({ hasText: 'Loaded matching' }).waitFor();
    await press('first');
    await ready('step-0').waitFor();
    assert.ok(await ready('step-0').isChecked());
    assert.equal(await ready('handoff').inputValue(), 'Recheck left <plate>');
    await p.setViewportSize({ width: 640, height: 400 });
    assert.ok(await ready('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await p.locator('.wr-first').getByRole('button', { name: 'Hardware', exact: true }).click();
    await ready('hardware-count').waitFor();
  }));
