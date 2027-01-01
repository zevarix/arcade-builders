import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { serve } from '../../scripts/serve.mts';
import { browserEngine } from '../browser-engine.mts';
import { checkAccessibility } from '../accessibility.mts';
import { studioChoice } from '../workspace.mts';
import { required } from '../tooling-helpers.mts';
import { cabinetCodec, newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { newAccessory } from '../../.build/editor/editor/accessory-model.mjs';
import { lockingCasters } from '../../.build/editor/editor/caster-set.mjs';
import { reviewExample } from '../../.build/editor/editor/review-model.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { workshopKey } from '../../.build/editor/editor/ready-presence.mjs';
import { examplePlayers } from '../../.build/editor/editor/station-model.mjs';

void test('exported shop sequence follows the current cabinet and stays readable offline', async () => {
  const c = await newCabinet(true);
  const coin = newAccessory('coin');
  coin.mount = 'opening';
  coin.openingWidth = 9;
  coin.openingHeight = 13;
  coin.swing = 85;
  coin.lockSpace = 1.5;
  const { next } = lockingCasters({
    ...c,
    schemaVersion: 7,
    review: reviewExample(),
    players: examplePlayers(c, 2),
    accessories: [coin],
  });
  const file = await cabinetCodec.serialize(next);
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    page.setDefaultTimeout(10000);
    await page.goto(origin);
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').click();
    await page.locator('#cab-front').waitFor();
    await page.locator('#cab-file').setInputFiles({
      name: 'shop.json',
      mimeType: 'application/json',
      buffer: Buffer.from(file),
    });
    await page.locator('#cab-confirm').press('Enter');
    const base = page.locator('#cab-base');
    await base.fill('30');
    await base.press('Tab');
    const download = page.waitForEvent('download');
    await page.locator('#cab-sheet').press('Enter');
    const html = await readFile(required(await (await download).path()), 'utf8');
    // With just the cabinet export path loaded, a matching local workshop
    // must suppress nominal groups offline without loading the Workshop UI.
    const raw = required(/href="data:application\/json;charset=utf-8,([^"]+)"/.exec(html)?.[1]);
    const { doc, digest } = await cabinetSnapshot(
      await cabinetCodec.parse(decodeURIComponent(raw)),
    );
    const record = newWorkshop(doc, digest);
    required(record.parts[2]).source = 'Private panel supplier';
    await page.evaluate(({ key, json }) => localStorage.setItem(key, json), {
      key: workshopKey(digest),
      json: JSON.stringify(record),
    });
    await page.context().setOffline(true);
    const again = page.waitForEvent('download');
    await page.locator('#cab-sheet').press('Enter');
    const saved = await readFile(required(await (await again).path()), 'utf8');
    assert.match(saved, /Cabinet → Workshop Ready → Shop packet ZIP/);
    assert.doesNotMatch(saved, /Private panel supplier|Blank groups|Held faces/);
    await page.close();

    const context = await browser.newContext({ viewport: { width: 320, height: 812 } });
    const proof = await context.newPage();
    proof.setDefaultTimeout(10000);
    await proof.context().setOffline(true);
    await proof.setContent(html);
    const blanks = proof.getByRole('table', { name: 'Blank groups' });
    assert.deepEqual(await blanks.locator('tbody tr').first().locator('th,td').allTextContents(), [
      'Side · 30 in × 0.75 in',
      '2',
      'Left side 72 in · Right side 72 in',
      '144 in',
      '4320 in²',
    ]);
    assert.equal(
      await proof.getByRole('table', { name: 'Held faces' }).getByRole('rowheader').innerText(),
      'Control deck',
    );
    const checks = proof.getByRole('table', { name: 'Assembly checks' });
    assert.equal(await checks.getByText(/Wheel and swivel lock/).count(), 4);
    assert.equal(await checks.getByText(/Opening 9 in × 13 in/).count(), 1);
    assert.equal(await checks.getByText(/Sweep 85° · lock access 1\.5 in/).count(), 1);
    assert.equal(await checks.getByText(/2 stations · integrated/).count(), 1);
    assert.equal(await checks.getByText(/left hinge · sweep 95°/).count(), 1);
    assert.ok(await proof.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await checkAccessibility(proof, 'Cabinet shop sequence');
    await proof.emulateMedia({ media: 'print' });
    assert.ok((await checks.isVisible()) && (await blanks.isVisible()));
  } finally {
    await browser.close();
    server.close();
  }
});
