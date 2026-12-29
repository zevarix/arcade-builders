import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import sharp from 'sharp';
import { readStoredArchive } from './.build/editor/editor/archive-import.mjs';
import { validateProject } from './.build/editor/editor/art-model.mjs';
import { sourceOf } from './.build/editor/editor/dock-model.mjs';
import { inStudio, openGallery } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { menu, studioChoice } from './tests/workspace.mts';
import { checkAccessibility } from './tests/accessibility.mts';

const build = (page: Page) => (id: string) => page.locator('#build-' + id);
async function studio(page: Page) {
  await page.locator('#art-tab-project').click();
  await page.locator('#art-studio').click();
  await build(page)('export').waitFor();
}
async function download(page: Page, id = 'export') {
  const [file] = await Promise.all([page.waitForEvent('download'), build(page)(id).click()]);
  return readFile(required(await file.path()));
}
async function fullBackup(page: Page) {
  const b = build(page);
  await b('tab-backup').click();
  for (const id of ['notes', 'costs', 'measurements']) await b(id).check();
  return download(page);
}
async function handoff(page: Page, data: Buffer) {
  await studio(page);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    build(page)('open').click(),
  ]);
  await chooser.setFiles({ name: 'arcade-build.zip', mimeType: 'application/zip', buffer: data });
}
async function project(bytes: Buffer) {
  const entries = readStoredArchive(bytes, 'artwork');
  const read = (name: string) => new TextDecoder().decode(required(entries.get(name)));
  assert.match(read('manifest.json'), /"kind":"arcade-builders-project"/);
  return validateProject(JSON.parse(read('project.json')));
}
async function fits(page: Page) {
  assert.ok(
    await page
      .locator('#build-studio')
      .evaluate((dialog) =>
        [dialog, ...dialog.querySelectorAll('.dialog-body,.build-pane')].every(
          (e) => e.scrollWidth <= e.clientWidth + 1,
        ),
      ),
  );
}

async function create(page: Page) {
  const b = build(page);
  const gallery = await openGallery(page);
  await gallery.locator('[data-preset="dock-43"]').click();
  await gallery.locator('.primary:enabled').click();
  await page.locator('#cab-base').waitFor();
  await studioChoice(page, 'Artwork');
  await page.locator('#art-face').selectOption('left');
  const png = await sharp({
    create: { width: 80, height: 160, channels: 3, background: '#703498' },
  })
    .png()
    .toBuffer();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#art-image').click(),
  ]);
  await chooser.setFiles({ name: 'iris.png', mimeType: 'image/png', buffer: png });
  await page.locator('#art-replace').waitFor();
  const alternate = await sharp(png).negate().png().toBuffer();
  const [change] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.click('#art-replace'),
  ]);
  await change.setFiles({ name: 'alternate.png', mimeType: 'image/png', buffer: alternate });
  await page.locator('.art-stack button').filter({ hasText: 'alternate.png' }).waitFor();

  await studio(page);
  await checkAccessibility(page, 'Project Studio backup');
  await b('tab-parts').click();
  await b('part-drawing').locator('[data-piece]').first().waitFor({ state: 'attached' });
  await b('part-note').fill('Cut spare rail');
  await b('part-save').click();
  await b('undo').click();
  await b('redo').click();
  await b('close').click();
  await page.click('#art-tab-layers');
  await page.click('#art-undo');
  await page.locator('.art-stack button').filter({ hasText: 'iris.png' }).waitFor();
  await page.locator('#art-page image[href^="blob:"]').first().waitFor();
  await studio(page);
  await b('tab-purchases').click();
  await b('purchase-supplier').fill('North test shop');
  await b('purchase-status').selectOption('ordered');
  await b('purchase-save').click();
  await b('tab-service').click();
  await b('service-symptoms').fill('Check joystick return');
  await b('service-add').click();
  await b('service-list')
    .getByText(/Check joystick return/)
    .first()
    .waitFor();
  await b('tab-backup').click();

  const shared = await download(page);
  assert.ok(shared.includes(png));
  assert.deepEqual((await project(shared)).records, { parts: [], purchases: [], service: [] });
  const docs = readStoredArchive(await downloadDocuments(page), 'print');
  for (const name of ['assembly-manual.html', 'manifest.json', 'index.html', 'labels.html'])
    assert.ok(docs.has(name), name);
  await b('doc-labels').uncheck();
  assert.ok(!readStoredArchive(await download(page, 'docs'), 'print').has('labels.html'));
  await b('notes').check();
  await b('doc-evidence').uncheck();
  await b('tab-documents').click();
  await b('undo').click();
  await b('redo').click();
  assert.equal(await b('doc-evidence').isChecked(), false);
  const restricted = await download(page, 'docs');
  assert.ok(!readStoredArchive(restricted, 'print').has('evidence.html'));
  assert.doesNotMatch(restricted.toString(), /Cut spare rail|Check joystick return/);

  const archive = await fullBackup(page);
  const full = await project(archive);
  assert.equal(full.records?.parts[0]?.note, 'Cut spare rail');
  assert.equal(full.records?.purchases[0]?.supplier, 'North test shop');
  assert.equal(full.records?.service[0]?.symptoms, 'Check joystick return');
  assert.ok(archive.includes(png));
  return archive;
}
async function downloadDocuments(page: Page) {
  await build(page)('tab-documents').click();
  const docs = await download(page, 'docs');
  assert.doesNotMatch(docs.toString(), /Cut spare rail|North test shop|Check joystick return/);
  return docs;
}

async function restore(page: Page, archive: Buffer) {
  await studioChoice(page, 'Artwork');
  await page.locator('#art-text').click();
  await page.locator('#art-lettering').fill('Keep my edits');
  await page.locator('#art-lettering').press('Enter');
  await handoff(page, archive.subarray(0, -10));
  await page
    .locator('#art-message')
    .filter({ hasText: /Invalid or unsupported project ZIP/ })
    .waitFor();
  const retained = async () => {
    await page.locator('#art-tab-layers').click();
    await page.locator('.art-stack button').filter({ hasText: 'Keep my edits' }).waitFor();
  };
  await retained();
  await handoff(page, archive);
  await page.locator('dialog[open]').filter({ hasText: '1 service record' }).waitFor();
  await page.locator('#art-cancel').click();
  await retained();
  await handoff(page, archive);
  await page.locator('#art-confirm').click();
  await page.locator('#art-face').selectOption('left');
  await page.locator('#art-page image[href^="blob:"]').first().waitFor();

  await studio(page);
  const b = build(page);
  await fits(page);
  await b('tab-service').tap();
  await b('service-list')
    .getByText(/Check joystick return/)
    .first()
    .waitFor();
  await fits(page);
  const original = await project(archive);
  assert.deepEqual(await project(await fullBackup(page)), original);
  const dock = required(original.cabinet?.mount?.source);
  assert.equal(dock.kind, 'arcade-builders-dock');
  const first = required(dock.slots[0]);
  const source = sourceOf(dock, first).source;
  const panel = structuredClone(source.design);
  required(panel.parts[0]).label = 'Workshop lever';
  await b('tab-revisions').tap();
  const previous = b('revision-summary').filter({ hasText: source.sha256.slice(0, 12) });
  await previous.waitFor();
  const compare = async () => {
    await b('revision-file').setInputFiles({
      name: 'player.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(panel)),
    });
    await b('apply-revision').waitFor();
    const impact = await b('compare-result').innerText();
    for (const term of ['Workshop lever', 'Wiring', 'Artwork', 'Budget'])
      assert.ok(impact.includes(term), term);
  };
  await compare();
  await fits(page);
  await b('cancel-revision').tap();
  await previous.waitFor();
  await compare();
  await b('apply-revision').tap();
  await b('status').filter({ hasText: 'Revision applied' }).waitFor();
  await b('undo').tap();
  await previous.waitFor();
  await b('redo').tap();
  await b('status').filter({ hasText: 'Change reapplied' }).waitFor();
  const revised = await project(await fullBackup(page));
  const next = required(revised.cabinet?.mount?.source);
  assert.equal(next.kind, 'arcade-builders-dock');
  assert.deepEqual(sourceOf(next, required(next.slots[0])).source.design, panel);
  assert.deepEqual(next.slots[1], dock.slots[1]);
  assert.deepEqual(revised.artwork, original.artwork);
  assert.deepEqual(revised.records, original.records);
  await b('close').tap();

  await studioChoice(page, 'Cabinet');
  const base = page.locator('#cab-base');
  const changed = Number(await base.inputValue()) + 1;
  await base.fill(String(changed));
  await base.press('Tab');
  await studioChoice(page, 'Artwork');
  await page.locator('#art-tab-layers').tap();
  await page.locator('#art-face').selectOption('left');
  await page.locator('#art-text').tap();
  await page.locator('#art-lettering').fill('Second device');
  await page.locator('#art-lettering').press('Enter');
  await studio(page);
  const edited = await project(await fullBackup(page));
  assert.equal(edited.cabinet?.shell.base, changed);
  assert.equal(edited.artwork.layers.length, 2);
  assert.deepEqual(edited.records, original.records);
}

void test('Desktop workshop to phone via ZIP, with private exports, recovery, revision rollback and continued editing', async () => {
  let archive: Buffer | undefined;
  await inStudio('desktop', async (page) => {
    archive = await create(page);
  });
  await inStudio('phone', (page) => restore(page, required(archive)));
});

void test('File menu, device saves and Studio rollback retain independent histories', async () => {
  await inStudio('desktop', async (page) => {
    const b = build(page);
    const open = async () => {
      await menu(page, 'File', 'Project Studio');
      await b('export').waitFor();
    };
    const status = async (text: string) =>
      page.locator('#art-status').filter({ hasText: text }).waitFor({ state: 'attached' });
    await open();
    await b('save').click();
    await status('Saved · 1');
    await open();
    await b('tab-parts').click();
    await b('part-note').fill('Second revision only');
    await b('part-save').click();
    await b('tab-backup').click();
    await b('save').click();
    await page.locator('#art-confirm').click();
    await status('Saved · 2');
    await studioChoice(page, 'Budget');
    await studioChoice(page, 'Artwork');
    await open();
    await b('undo').click();
    await status('Not saved');
    assert.equal((await project(await fullBackup(page))).records, undefined);
    await b('redo').click();
    await status('Saved · 2');
    assert.equal(
      (await project(await fullBackup(page))).records?.parts[0]?.note,
      'Second revision only',
    );
    await b('previous').click();
    await page.locator('#art-confirm').click();
    await status('Not saved');
    await open();
    await b('undo').click();
    await status('Saved · 2');
    await b('costs').check();
    await b('tab-documents').click();
    assert.equal(await b('costs').isChecked(), false);
  });
});

void test('Undo restores the separate cabinet when a standalone controller was open', async () => {
  await inStudio('desktop', async (page) => {
    const g = await openGallery(page);
    await g.locator('[data-preset="dock-32"]').click();
    await g.locator('.primary:enabled').click();
    const base = page.locator('#cab-base');
    const initial = await base.inputValue();
    await studioChoice(page, 'Artwork');
    await studio(page);
    const data = await download(page);
    const b = build(page);
    await b('close').click();
    await studioChoice(page, 'Cabinet');
    const next = Number(initial) + 1;
    await base.fill(String(next));
    await base.press('Tab');
    await studioChoice(page, 'Artwork');
    await page.locator('#art-tab-project').click();
    await page.locator('#art-build').selectOption('controller');
    await handoff(page, data);
    await page.locator('#art-confirm').click();
    await page.locator('#cab-stage').waitFor();
    await studioChoice(page, 'Artwork');
    await studio(page);
    await b('undo').click();
    await b('close').click();
    assert.equal(await page.locator('#art-build').inputValue(), 'controller');
    await studioChoice(page, 'Cabinet');
    assert.equal(Number(await base.inputValue()), next);
    await studioChoice(page, 'Artwork');
    await page.click('#art-tab-layers');
    await page.click('#art-text');
    await studio(page);
    await b('tab-parts').click();
    await b('part-note').fill('Separate controller');
    await b('part-save').click();
    await b('undo').click();
    await b('close').click();
    assert.ok(await page.locator('#art-undo').isEnabled());
    await studio(page);
    await b('redo').click();
    await b('close').click();
    await studioChoice(page, 'Cabinet');
    await base.fill(String(next + 1));
    await base.press('Tab');
    await studioChoice(page, 'Artwork');
    await studio(page);
    assert.ok(await b('undo').isDisabled());
    await b('close').click();
    await studioChoice(page, 'Cabinet');
    assert.equal(Number(await base.inputValue()), next + 1);
  });
});

void test('Reattaching the cabinet in Artwork restores its private workshop for a full backup only', async () => {
  await inStudio('desktop', async (page) => {
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.locator('.primary:enabled').click();
    await gallery.waitFor({ state: 'hidden' });
    await page.locator('#cab-ready').press('Enter');
    await page.locator('#ready-stock').click();
    await page.locator('#ready-width').fill('60');
    await page.locator('#ready-local').click();
    await page.locator('#ready-status').filter({ hasText: 'saved on device' }).waitFor();
    await page.locator('#ready-close').click();
    await studioChoice(page, 'Artwork');
    await page.locator('#art-tab-project').click();
    const control = page.locator('#art-build');
    await control.selectOption('controller');
    await studio(page);
    const detached = await project(await fullBackup(page));
    assert.equal(detached.cabinet, undefined);
    assert.equal(detached.workshop, undefined);
    await build(page)('close').click();
    await control.selectOption('cabinet');
    await studio(page);
    const shared = await project(await download(page));
    assert.ok(shared.cabinet);
    assert.equal(shared.workshop, undefined);
    const restored = await project(await fullBackup(page));
    assert.equal(required(restored.workshop).record.stock.width, 60);
  });
});

void test('Opt-in workshop autosave, private ZIP handoff and clear stay scoped to one cabinet', async () => {
  let backup: Buffer | undefined;
  let name = '';
  const part = (page: Page) => page.locator('#ready-dialog .wr-list > details').first();
  const ready = (page: Page) => (id: string) => page.locator('#ready-' + id);
  const records = (page: Page) =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('arcade-planner/workshop')),
    );
  await inStudio('desktop', async (page) => {
    const r = ready(page);
    const gallery = await openGallery(page);
    await gallery.locator('[data-preset="dock-32"]').click();
    await gallery.getByRole('button', { name: 'Use cabinet' }).click();
    await page.locator('#cab-save').click();
    await page.locator('#cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    name = await page.locator('#cab-name').inputValue();
    await page.locator('#cab-ready').press('Enter');
    assert.equal(await r('autosave').isChecked(), false);
    assert.deepEqual(await records(page), []);
    await r('autosave').click();
    await r('status').filter({ hasText: 'saved on device' }).waitFor();
    assert.ok(await r('autosave').isChecked());
    await r('progress').click();
    await part(page).locator('summary').first().click();
    await r('stage-0-0').selectOption('Done');
    await part(page).locator('details summary').click();
    await r('date-0').fill('2026-12-28');
    await r('reason-0').fill('Split veneer');
    await r('replace-0').click();
    await r('confirm').click();
    await part(page)
      .getByText(/Replacement recorded/)
      .waitFor();
    await r('review').click();
    await r('check-0').check();
    await r('qualify').click();
    await page.locator('#bq-trials').click();
    await page.locator('#trial-check').selectOption('1');
    await page.locator('#trial-outcome').selectOption('Blocked');
    await page.locator('#trial-observation').fill('Waiting for a replacement panel');
    await page.locator('#trial-evidence').fill('private-panel.jpg');
    await page.locator('#trial-save').click();
    await page.locator('#ready-check-1:disabled').waitFor();
    await r('close').click();
    await page.reload();
    await page.locator('#resume-cabinet').click();
    await page.locator('#cab-stage').waitFor();
    await page.locator('#cab-ready').press('Enter');
    assert.ok(await r('autosave').isChecked());
    assert.ok(await r('check-0').isChecked());
    await r('progress').click();
    await part(page).filter({ hasText: 'P01-R1' }).waitFor();
    await r('close').click();
    await studioChoice(page, 'Budget');
    await page.locator('#cost-tab-costs').click();
    await page.locator('#cost-settings').click();
    await page.locator('#cost-shipping').fill('15');
    await page.locator('#cost-apply').click();
    await menu(page, 'File', 'Project Studio');
    const b = build(page);
    await b('export').waitFor();
    assert.equal(await b('export').innerText(), 'Download shareable ZIP');
    const shared = await project(await download(page));
    assert.equal(shared.workshop, undefined);
    assert.equal(shared.budget?.shipping, 0);
    backup = await fullBackup(page);
    assert.equal(await b('export').innerText(), 'Download full backup ZIP');
    const full = await project(backup);
    const trial = required(full.workshop?.record.trials?.[0]);
    assert.equal(trial.observation, 'Waiting for a replacement panel');
    assert.equal(trial.evidence, 'private-panel.jpg');
    const attempt = required(full.workshop?.record.pieces[0]?.previous[0]);
    assert.equal(attempt.reason, 'Split veneer');
    assert.equal(attempt.marks[0], 'Done');
    assert.equal(full.budget?.shipping, 15);
    await b('close').click();
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-ready').press('Enter');
    await r('clear').click();
    await r('cancel').click();
    assert.ok(await r('autosave').isChecked());
    await r('clear').click();
    await r('confirm').click();
    await r('status').filter({ hasText: 'Device copy cleared' }).waitFor();
    assert.deepEqual(await records(page), []);
  });
  await inStudio('desktop', async (page) => {
    const r = ready(page);
    await menu(page, 'File', 'Project Studio');
    await build(page)('file').setInputFiles({
      name: 'arcade-build.zip',
      mimeType: 'application/zip',
      buffer: required(backup),
    });
    await page.locator('#art-confirm').click();
    await page.locator('#cab-stage').waitFor();
    assert.equal(await page.locator('#cab-name').inputValue(), name);
    await page.locator('#cab-ready').press('Enter');
    assert.equal(await r('autosave').isChecked(), false);
    assert.ok(await r('check-0').isChecked());
    assert.ok(await r('check-1').isDisabled());
    await r('progress').click();
    await part(page).filter({ hasText: 'P01-R1' }).waitFor();
    await part(page).locator('summary').first().click();
    assert.match(await part(page).innerText(), /Split veneer/);
    await r('close').click();
    assert.deepEqual(await records(page), []);
    await studioChoice(page, 'Budget');
    await page.locator('#cost-tab-costs').click();
    await page.locator('#cost-settings').click();
    assert.equal(await page.locator('#cost-shipping').inputValue(), '15');
  });
});
