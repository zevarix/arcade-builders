import sharp from 'sharp';
import { openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { enclosureChecks } from './.build/editor/editor/trial-workshop.mjs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTrial, type TrialPlan } from './.build/editor/editor/trial-model.mjs';
import type { Page } from 'playwright';
import { serve } from './scripts/serve.mts';
import { browserEngine } from './tests/browser-engine.mts';
import { tab, studioChoice } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

async function run(check: (p: Page) => Promise<void>) {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 880 },
      hasTouch: true,
      acceptDownloads: true,
      reducedMotion: 'reduce',
    });
    const p = await context.newPage(),
      errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    context.setDefaultTimeout(15000);
    await p.goto('http://127.0.0.1:' + address.port);
    await p.locator('#studio-subject').waitFor();
    await check(p);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

async function download(p: Page, selector: string) {
  const ready = p.waitForEvent('download');
  await p.click(selector);
  const path = await (await ready).path();
  assert.ok(path);
  return readFile(path, 'utf8');
}

void test('Compare private trial checks offline without replacing a retest or copying previous operator data', () =>
  run(async (p) => {
    await tab(p, 'panel');
    await p.locator('#plan-enclosure').click();
    await p.locator('#enclosure-expand').click();
    const f = (id: string) => p.locator('#enclosure-' + id);
    await f('body-kind').selectOption('rectangular');
    await f('pose-kind').selectOption('measured');
    for (const [k, n] of Object.entries({
      width: 18,
      depth: 12,
      rearTop: 3,
      frontTop: 3,
      wallThickness: 0.5,
      baseThickness: 0.5,
      x: 0,
      y: 0,
      zRear: 3.75,
      zFront: 3.75,
    }))
      await f(k).fill(String(n));
    await f('preview').click();
    await f('save').click();
    await p.waitForFunction(() =>
      document.querySelector('#enclosure-status')?.textContent?.includes('Saved enclosure'),
    );

    await f('plan').click();
    await p.click('#plan-trial');

    await p.setViewportSize({ width: 375, height: 812 });
    const context = p.context();
    await p.locator('#trial-operator').waitFor();
    await context.setOffline(true);
    await p.fill('#trial-operator', 'Current operator');
    await p.fill('#trial-0-observed', 'Current reading');
    await p.selectOption('#trial-0-result', 'Pass');
    await p.fill('#trial-date', '2026-06-02');
    const saved = await download(p, '#trial-json');
    const plan: TrialPlan = await p.locator('#trial-editor').evaluate((el) => ({
      digest: /[0-9a-f]{64}/.exec(el.textContent)?.[0] ?? '',
      kind: 'enclosure',
      unit: 'in' as const,
      positions: [],
    }));
    plan.steps = enclosureChecks();
    const earlier = readTrial(saved, plan);
    earlier.details.operator = 'old-private';
    earlier.details.date = '2026-06-03';
    earlier.details.conditions = 'old-private';
    const row = earlier.checks.at(0);
    assert.ok(row);
    row.result = 'Fail';
    row.observed = '<old-private>';
    row.retest = 'old-private';
    const previous = p.getByLabel('Compare with earlier trial JSON');
    const upload = (source: string) =>
      previous.setInputFiles({
        name: 'prior.json',
        mimeType: 'application/json',
        buffer: Buffer.from(source),
      });
    const status = p.locator('#trial-editor [role="status"]');
    const review = p.locator('#trial-review');
    await p.fill('#trial-approval', 'Current draft approval');
    await upload(JSON.stringify(earlier));
    await status.filter({ hasText: 'Comparing checks' }).waitFor();
    assert.equal(await p.locator('#trial-approval').inputValue(), 'Current draft approval');
    assert.equal(await p.locator('#trial-operator').inputValue(), 'Current operator');
    assert.equal(await p.locator('#trial-0-observed').inputValue(), 'Current reading');
    assert.match(await review.innerText(), /Fail → Pass/);
    assert.match(await review.innerText(), /1 changed/);
    assert.match(await review.innerText(), /conditions and setup/);
    assert.match(await review.innerText(), /predates/);
    await upload(JSON.stringify({ ...earlier, digest: 'bad' }));
    await status.filter({ hasText: 'matching plan' }).waitFor();
    assert.match(await review.innerText(), /Fail → Pass/);
    assert.doesNotMatch(await p.locator('#trial-editor').innerText(), /old-private/);
    await checkAccessibility(p, 'Private retest comparison');
    assert.ok(
      await p
        .locator('#trial-editor .dialog-body')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await review.getByRole('button', { name: 'Stock, layers and envelope' }).press('Enter');
    await p.locator('#trial-0-result:focus').waitFor();
    await p.fill('#trial-approval', '');
    assert.equal(await download(p, '#trial-json'), saved);
    assert.doesNotMatch(await download(p, '#trial-html'), /old-private/);
    await p.selectOption('#trial-1-result', 'Excluded');
    assert.match(await review.innerText(), /2 changed/);
    await p.getByRole('button', { name: 'Remove comparison' }).tap();
    await status.filter({ hasText: 'Comparison removed' }).waitFor();
    assert.doesNotMatch(await review.innerText(), /changed|Fail →/);
    assert.equal(await p.locator('#trial-1-result').inputValue(), 'Excluded');
    p.once('dialog', (d) => void d.dismiss());
    await p.locator('#trial-close').press('Enter');
    assert.ok(await p.locator('#trial-editor').isVisible());
    assert.ok(await p.evaluate(() => !JSON.stringify(localStorage).includes('old-private')));
  }));

void test('A rolling two-player cabinet can resume a private trial only against the matching fixed deck', () =>
  run(async (p) => {
    await studioChoice(p, 'Cabinet');
    await p.selectOption('#cab-starter', 'rolling');
    await p.click('#cab-example');
    const sheet = await download(p, '#cab-sheet');
    await p.locator('#cab-trial').press('Enter');
    const dialog = p.locator('#trial-editor');
    await dialog.waitFor();
    const digest = /[0-9a-f]{64}/.exec(await dialog.innerText())?.[0];
    assert.ok(digest && sheet.includes(digest));
    assert.equal(await dialog.locator('legend').filter({ hasText: 'Player reach' }).count(), 2);
    assert.match(await dialog.innerText(), /Feet or casters/);
    await p.setViewportSize({ width: 375, height: 812 });
    await p.fill('#trial-operator', 'private workshop');
    await p.selectOption('#trial-2-result', 'Pass');
    await p.click('#trial-json');
    await dialog.getByRole('status').filter({ hasText: 'Check 3 needs' }).waitFor();
    await p.selectOption('#trial-2-result', 'Fail');
    await p.fill('#trial-2-observed', 'brake review');
    await checkAccessibility(p, 'Cabinet trial controls on a narrow screen');
    assert.ok(
      await dialog.locator('.dialog-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    const saved = await download(p, '#trial-json');
    const report = await download(p, '#trial-html');
    assert.match(report, /brake review/);
    assert.match(report, /Fail · incomplete/);
    assert.match(report, /draft/);
    const restore = () =>
      p.locator('#trial-file').setInputFiles({
        name: 'trial.json',
        mimeType: 'application/json',
        buffer: Buffer.from(saved),
      });
    p.once('dialog', (d) => void d.accept());
    await p.locator('#trial-close').tap();
    await dialog.waitFor({ state: 'detached' });
    await p.setViewportSize({ width: 1360, height: 880 });
    assert.equal(await download(p, '#cab-sheet'), sheet);
    await p.click('#cab-trial');
    await restore();
    const status = dialog.getByRole('status');
    await status.filter({ hasText: 'Loaded matching' }).waitFor();
    assert.equal(await p.inputValue('#trial-2-observed'), 'brake review');
    await p.click('#trial-close');
    await p.locator('#cab-trial:focus').waitFor();
    await p.fill('#cab-width', '44');
    await p.press('#cab-width', 'Tab');
    await p.click('#cab-trial');
    await restore();
    await status.filter({ hasText: 'matching plan revision' }).waitFor();
    assert.equal(await p.inputValue('#trial-operator'), '');
    assert.ok(await p.evaluate(() => !JSON.stringify(localStorage).includes('private workshop')));
  }));

void test('Private workshop photos stay with one check through offline handoff and a failed import', () =>
  run(async (p) => {
    const gallery = await openGallery(p);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await p.locator('#cab-trial').press('Enter');
    await p.locator('#trial-editor').waitFor();
    await p.setViewportSize({ width: 360, height: 785 });
    await p.context().setOffline(true);
    await p.fill('#trial-operator', 'Workshop record');
    await p.fill('#trial-search', 'full withdrawal');
    const visible = p.locator('#trial-editor fieldset:visible');
    assert.equal(await visible.count(), 2);
    const group = visible.first();
    assert.match(await group.innerText(), /Keep the other controller/);
    const png = await sharp({
      create: { width: 74, height: 53, channels: 3, background: '#924155' },
    })
      .png()
      .toBuffer();
    await group
      .locator('input[type=file]')
      .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
    await group.getByRole('button', { name: 'View photo' }).waitFor();
    await group.getByRole('button', { name: 'View photo' }).click();
    await p.locator('dialog[open] img[alt^="Photo for"]').waitFor();
    await p.keyboard.press('Escape');
    const filename = await group.locator('input[id$="-evidence"]').inputValue();
    assert.match(filename, /check-\d+-[0-9a-f]{12}\.png/);
    const [downloaded] = await Promise.all([p.waitForEvent('download'), p.click('#trial-zip')]);
    const archive = await readFile(required(await downloaded.path()));
    assert.ok(archive.includes(png));
    assert.ok(!(await download(p, '#trial-json')).includes(png.toString('base64')));
    p.once('dialog', (d) => void d.accept());
    await p.click('#trial-close');
    await p.locator('#trial-editor').waitFor({ state: 'detached' });
    await p.locator('#cab-trial').press('Enter');
    const upload = (buffer: Buffer) =>
      p
        .locator('#trial-file')
        .setInputFiles({ name: 'work.zip', mimeType: 'application/zip', buffer });
    await upload(archive);
    await p.locator('#trial-editor [role=status]').filter({ hasText: 'Loaded matching' }).waitFor();
    assert.equal(await p.inputValue('#trial-operator'), 'Workshop record');
    await upload(archive.subarray(0, -16));
    await p
      .locator('#trial-editor [role=status]')
      .filter({ hasText: 'Invalid or unsupported' })
      .waitFor();
    await p.fill('#trial-search', 'full withdrawal');
    assert.equal(await group.locator('input[id$="-evidence"]').inputValue(), filename);
    await group.getByRole('button', { name: 'Remove photo' }).click();
    assert.equal(await group.locator('input[id$="-evidence"]').inputValue(), '');
    assert.equal(await p.inputValue('#trial-operator'), 'Workshop record');
    await p.fill('#trial-search', '');
    await p.check('#trial-open-only');
    await p.selectOption('#trial-0-result', 'Pass');
    await p.fill('#trial-0-limit', 'Target');
    await p.fill('#trial-0-evidence', 'Log 1');
    const observed = p.locator('#trial-0-observed');
    await observed.pressSequentially('25 mm');
    assert.equal(await observed.inputValue(), '25 mm');
    await p.locator('#trial-search').focus();
    await observed.waitFor({ state: 'hidden' });
    await p.uncheck('#trial-open-only');
    await p.setInputFiles('#trial-photo-0', {
      name: 'first.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await p.locator('#trial-remove-photo-0').waitFor();
    const [first] = await Promise.all([p.waitForEvent('download'), p.click('#trial-zip')]);
    await p.setInputFiles('#trial-previous', {
      name: 'first.zip',
      mimeType: 'application/zip',
      buffer: await readFile(required(await first.path())),
    });
    await p.locator('#trial-review summary').filter({ hasText: '0 changed' }).waitFor();
    await p.setInputFiles('#trial-photo-0', {
      name: 'next.png',
      mimeType: 'image/png',
      buffer: await sharp(png).negate().png().toBuffer(),
    });
    await p.locator('#trial-review li').filter({ hasText: 'changed photo' }).waitFor();
    assert.equal(await p.inputValue('#trial-0-evidence'), 'Log 1');
    await p.check('#trial-open-only');
    assert.ok(await observed.isVisible());
    await p.click('#trial-clear');
    await observed.waitFor({ state: 'hidden' });
    assert.ok(
      await p
        .locator('#trial-editor .dialog-body')
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    assert.ok(await p.evaluate(() => !JSON.stringify(localStorage).includes('Workshop record')));
  }));
