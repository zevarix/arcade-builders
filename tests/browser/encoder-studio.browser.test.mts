import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Browser, Page } from 'playwright';
import { buildArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { draftPlan, withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import {
  previewMeasurementChange,
  reference,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../../.build/editor/editor/enclosure-model.mjs';
import { getEncoderCatalogMeta } from '../../.build/editor/editor/encoder-profiles.mjs';
import { japaneseFightStick } from '../../.build/editor/editor/fightstick-references.mjs';
import { proposeCatalogWiring } from '../../.build/editor/editor/harness-reconcile.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { serve } from '../../scripts/serve.mts';
import { checkAccessibility } from '../accessibility.mts';
import { browserEngine } from '../browser-engine.mts';
import { required } from '../tooling-helpers.mts';
import { studioChoice } from '../workspace.mts';

let browser: Browser;
let server: Server;
let origin: string;

const screenshotDir = process.env['ENCODER_STUDIO_SCREENSHOT_DIR'] ?? '';

before(async () => {
  server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await browserEngine.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  if (server) {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

async function withSession(
  run: (
    page: Page,
    info: {
      readonly requests: string[];
      readonly openFresh: (width?: number, height?: number) => Promise<Page>;
    },
  ) => Promise<void>,
  width = 1440,
  height = 900,
): Promise<void> {
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  const requests: string[] = [];
  const externalRequests: string[] = [];
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];

  const openFresh = async (w = width, h = height): Promise<Page> => {
    const context = await browser.newContext({
      viewport: { width: w, height: h },
      locale: 'en-US',
      hasTouch: true,
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', (req) => {
      const url = req.url();
      requests.push(url);
      if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });
    await page.goto(origin);
    await page.locator('#studio-subject').waitFor();
    return page;
  };

  try {
    const page = await openFresh();
    await run(page, { requests, openFresh });
    assert.deepEqual(errors, [], 'Unexpected page errors');
    assert.deepEqual(consoleErrors, [], 'Unexpected console errors');
    assert.deepEqual(externalRequests, [], 'Unexpected external network fetches');
  } finally {
    for (const ctx of contexts) await ctx.close();
  }
}

async function downloadText(page: Page, selector: string): Promise<string> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  return readFile(required(await dl.path()), 'utf8');
}

async function readCurrentProject(page: Page): Promise<ArtProject> {
  await page.click('#wire-tab-project');
  const raw = await downloadText(page, '#art-json');
  return validateProject(JSON.parse(raw));
}

async function buildDockedJapaneseProject(): Promise<ArtProject> {
  const baseCabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const mount = required(baseCabinet.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  let dock = mount.source;
  const jp = japaneseFightStick();
  for (const slot of dock.slots) {
    const enc = sourceOf(dock, slot);
    const updated = (
      await previewMeasurementChange(enc, {
        ...reference(enc),
        source: await enclosureSnapshot(jp),
      })
    ).after;
    dock = await bindSlot(dock, await pinEnclosure(updated), slot.id);
  }
  const digest = await enclosureDigest(canonicalJson(dock));
  const refreshedMount = await mountSource(dock, baseCabinet.shell);
  return validateProject({
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: { ...baseCabinet, mount: { ...refreshedMount, digest } },
  });
}

void test('opens from Wiring Studio and Controller Hardware, verifies preview/cancel/apply/undo/redo/reload/JSON round-trip, and passes desktop & mobile accessibility in light and dark themes', () =>
  withSession(async (page, { requests, openFresh }) => {
    // 1. Lazy-loading guarantee: Encoder & Harness Studio assets are NOT loaded on initial startup.
    assert.ok(
      !requests.some(
        (u) =>
          u.includes('encoder-studio') ||
          u.includes('encoder-trace') ||
          u.endsWith('/encoder-studio.css'),
      ),
      'Encoder & Harness Studio must remain lazy until opened',
    );

    // Enter Wiring Studio and open via #wire-encoder-studio.
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-encoder-studio').waitFor();
    await page.click('#wire-encoder-studio');
    const dialog = page.locator('#encoder-studio');
    await dialog.waitFor();

    // Verify front vs underside (reversed) orientation toggle, platform matrix, and analog non-equivalence warning.
    const headerCodes = () =>
      page
        .locator('#es-pinout-table tbody tr')
        .evaluateAll((rows) =>
          rows
            .map((r) => r.querySelectorAll('td')[1]?.textContent?.split(' ')[0])
            .filter((c) => c?.startsWith('J9-')),
        );
    assert.deepEqual((await headerCodes()).slice(0, 10), [
      'J9-19',
      'J9-17',
      'J9-15',
      'J9-13',
      'J9-11',
      'J9-9',
      'J9-7',
      'J9-5',
      'J9-3',
      'J9-1',
    ]);
    await page.click('#es-orient-underside');
    await page.locator('#es-underside-notice').waitFor();
    assert.deepEqual((await headerCodes()).slice(0, 10), [
      'J9-1',
      'J9-3',
      'J9-5',
      'J9-7',
      'J9-9',
      'J9-11',
      'J9-13',
      'J9-15',
      'J9-17',
      'J9-19',
    ]);
    await page.click('#es-orient-front');

    await page.selectOption('#es-platform', 'xbox-series-xs');
    assert.match(await page.locator('#es-preview-holds').innerText(), /Xbox/i);
    await page.selectOption('#es-platform', 'ps5');

    await page.selectOption('#es-role', 'twin-stick');
    await page.locator('#es-analog-warning').waitFor();
    await page.selectOption('#es-role', 'single-stick');

    // Verify desktop layout has zero horizontal overflow and zero axe-core violations (light theme).
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Encoder Studio overflowed horizontally at 1440x900 (light)',
    );
    await checkAccessibility(page, 'Encoder Studio desktop light');

    // Save desktop screenshot if requested for visual inspection.
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'encoder_studio_desktop.png') });
    }

    // Preview -> Cancel MUST leave project wiring completely untouched!
    await page.fill('#es-plug-prefix', 'CANCEL-CHECK');
    assert.match(await page.locator('#es-preview-status').innerText(), /added|board change/i);
    await page.click('#es-cancel');
    await dialog.waitFor({ state: 'detached' });
    const afterCancel = await readCurrentProject(page);
    assert.equal(afterCancel.wiring?.boards.length ?? 0, 0, 'Cancel must make zero changes');
    assert.equal(afterCancel.wiring?.links.length ?? 0, 0, 'Cancel must make zero changes');

    // Open from Controller Hardware inside Controller Studio (#hw-encoder-studio) and apply wiring!
    await page.click('#wire-controller-studio');
    await page.locator('#controller-hardware').waitFor();
    await page.click('#hw-encoder-studio');
    await dialog.waitFor();
    await page.selectOption('#es-profile', 'brook-gen5-full');
    await page.check('#es-opt-brook-fighting-board-cable');
    // Selecting two 20-pin harnesses triggers DUPLICATE_HEADER_CONFLICT and disables Apply.
    await page.check('#es-opt-fa-ufb20pin-harness');
    assert.equal(
      await page.locator('#es-apply').isDisabled(),
      true,
      'Apply must be disabled while DUPLICATE_HEADER_CONFLICT blocker is active',
    );
    assert.match(await page.locator('#es-preview-status').innerText(), /DUPLICATE_HEADER_CONFLICT/);
    await page.uncheck('#es-opt-fa-ufb20pin-harness');
    await page.check('#es-opt-neutrik-nausb-w-ab');
    const preview = await page.locator('#es-preview-diff').innerText();
    assert.match(preview, /Joystick · Up\s+J9-1 · Up/);
    assert.match(preview, /Joystick · Down\s+J9-2 · Down/);
    assert.doesNotMatch(preview, /J9-(?:19|20)\b/);
    await page.fill('#es-plug-prefix', 'CTRL-J9');
    await page.locator('#es-preview-diff').waitFor();
    assert.equal(await page.locator('#es-apply').isDisabled(), false);
    await page.click('#es-apply');
    await dialog.waitFor({ state: 'detached' });

    // Close Controller Hardware dialog via Escape so Wiring toolbar is active.
    await page.keyboard.press('Escape');
    await page.locator('#controller-hardware').waitFor({ state: 'detached' });

    const afterApply = await readCurrentProject(page);
    assert.equal(afterApply.wiring?.boards.length, 1);
    const appliedBoard = required(afterApply.wiring?.boards[0]);
    assert.equal(getEncoderCatalogMeta(appliedBoard)?.variantId, 'brook-gen5-full');
    assert.equal(getEncoderCatalogMeta(appliedBoard)?.usbPassThroughId, 'neutrik-nausb-w-ab');
    assert.ok((afterApply.wiring?.links.length ?? 0) > 0);
    assert.ok(afterApply.wiring?.links.every((l) => l.plug === 'CTRL-J9'));

    // Second open with same settings -> Apply disabled (idempotent: 0 changes)!
    await page.click('#wire-encoder-studio');
    await dialog.waitFor();
    assert.match(await page.locator('#es-preview-status').innerText(), /No wiring changes/);
    assert.equal(await page.locator('#es-apply').isDisabled(), true);

    // Stale-project protection on Apply: if project changes while modal is open, Apply refuses to overwrite!
    await page.fill('#es-plug-prefix', 'STALE-CHECK');
    assert.equal(await page.locator('#es-apply').isDisabled(), false);
    await page.evaluate(() => {
      (document.getElementById('wire-undo') as HTMLButtonElement | null)?.click();
    });
    await page.click('#es-apply');
    await dialog.waitFor({ state: 'detached' });
    await page
      .locator('#art-message')
      .filter({
        hasText: 'Project changed while Encoder & Harness Studio was open; reopen to apply.',
      })
      .waitFor();
    const afterStaleApply = await readCurrentProject(page);
    assert.equal(
      afterStaleApply.wiring?.boards.length ?? 0,
      0,
      'Stale Apply must never overwrite a newer project revision',
    );
    assert.equal(afterStaleApply.wiring?.links.length ?? 0, 0);

    // Restore the applied wiring via Redo so Undo/Redo parity and persistence checks continue cleanly.
    await page.click('#wire-redo');
    const restoredAfterStale = await readCurrentProject(page);
    assert.equal(restoredAfterStale.wiring?.boards.length, 1);

    // Stale-project protection on async load: changing project while encoder-studio.css loads aborts opening.
    const stalePage = await openFresh(1440, 900);
    await studioChoice(stalePage, 'Wiring');
    await stalePage.locator('#wire-tab-encoders').waitFor();
    await stalePage.click('#wire-tab-encoders');
    await stalePage.locator('#wire-pico').waitFor();
    let signalCssRequested: (() => void) | undefined;
    let releaseCss: (() => void) | undefined;
    let signalCssContinued: (() => void) | undefined;
    const cssRequested = new Promise<void>((resolve) => {
      signalCssRequested = resolve;
    });
    const cssGate = new Promise<void>((resolve) => {
      releaseCss = resolve;
    });
    const cssContinued = new Promise<void>((resolve) => {
      signalCssContinued = resolve;
    });
    await stalePage.route('**/encoder-studio.css', async (route) => {
      signalCssRequested?.();
      await cssGate;
      await route.continue();
      signalCssContinued?.();
    });
    await stalePage.click('#wire-encoder-studio');
    await cssRequested;
    await stalePage.click('#wire-pico');
    releaseCss?.();
    await cssContinued;
    await stalePage.unroute('**/encoder-studio.css');
    await stalePage.waitForFunction(() =>
      [...document.querySelectorAll('link[rel="stylesheet"]')].some((el) =>
        (el.getAttribute('href') ?? '').includes('encoder-studio.css'),
      ),
    );
    await stalePage.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)));
    assert.equal(
      await stalePage.locator('#encoder-studio').count(),
      0,
      'Stale modal must not open if project changed during async style load',
    );

    // Undo -> reverts applied wiring; Redo -> restores applied wiring!
    await page.click('#wire-undo');
    const afterUndo = await readCurrentProject(page);
    assert.equal(afterUndo.wiring?.boards.length ?? 0, 0, 'Undo must revert Encoder Studio commit');

    await page.click('#wire-redo');
    const afterRedo = await readCurrentProject(page);
    assert.equal(afterRedo.wiring?.boards.length, 1, 'Redo must restore Encoder Studio commit');
    assert.equal(
      getEncoderCatalogMeta(required(afterRedo.wiring?.boards[0]))?.variantId,
      'brook-gen5-full',
    );

    // Reload persistence via browser-local save + reload + load!
    await page.click('#wire-tab-project');
    await page.click('#art-local');
    await page.locator('#art-message').filter({ hasText: 'Saved project revision 1' }).waitFor();
    await page.reload();
    await page.locator('#studio-subject').waitFor();
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-tab-project').waitFor();
    await page.click('#wire-tab-project');
    await page.click('#art-load');
    await page.click('#art-confirm');
    const afterReload = await readCurrentProject(page);
    assert.equal(afterReload.wiring?.boards.length, 1);
    assert.equal(
      getEncoderCatalogMeta(required(afterReload.wiring?.boards[0]))?.variantId,
      'brook-gen5-full',
    );

    // Portable JSON export -> import in a fresh browser context!
    await page.click('#wire-tab-project');
    const exportedJson = await downloadText(page, '#art-json');
    const fresh = await openFresh(1440, 900);
    await studioChoice(fresh, 'Wiring');
    await fresh.locator('#wire-tab-project').waitFor();
    await fresh.click('#wire-tab-project');
    const [chooser] = await Promise.all([
      fresh.waitForEvent('filechooser'),
      fresh.click('#art-open'),
    ]);
    await chooser.setFiles({
      name: 'encoder-studio-roundtrip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedJson, 'utf8'),
    });
    await fresh.click('#art-confirm');
    const importedProject = await readCurrentProject(fresh);
    assert.deepEqual(importedProject.wiring, afterRedo.wiring);

    // Desktop dark theme accessibility check!
    await fresh.click('#d-mode');
    assert.equal(await fresh.evaluate(() => document.documentElement.dataset['theme']), 'dark');
    await fresh.click('#wire-encoder-studio');
    const freshDialog = fresh.locator('#encoder-studio');
    await freshDialog.waitFor();
    await checkAccessibility(fresh, 'Encoder Studio desktop dark');
    await fresh.keyboard.press('Escape');
    await freshDialog.waitFor({ state: 'detached' });

    // Mobile 390x844 layout & accessibility in BOTH light and dark themes + screenshot!
    const mobile = await openFresh(390, 844);
    await studioChoice(mobile, 'Wiring');
    await mobile.locator('#wire-encoder-studio').waitFor();
    await mobile.click('#wire-encoder-studio');
    const mobileDialog = mobile.locator('#encoder-studio');
    await mobileDialog.waitFor();
    assert.ok(
      await mobileDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Encoder Studio overflowed horizontally at 390x844 (light)',
    );
    await checkAccessibility(mobile, 'Encoder Studio mobile light');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await mobile.screenshot({ path: join(screenshotDir, 'encoder_studio_mobile.png') });
    }
    await mobile.keyboard.press('Escape');
    await mobileDialog.waitFor({ state: 'detached' });

    // Toggle mobile to dark theme, reopen, verify zero overflow & 0 axe-core violations!
    await mobile.click('#d-mode');
    assert.equal(await mobile.evaluate(() => document.documentElement.dataset['theme']), 'dark');
    await mobile.click('#wire-encoder-studio');
    await mobileDialog.waitFor();
    assert.ok(
      await mobileDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Encoder Studio overflowed horizontally at 390x844 (dark)',
    );
    await checkAccessibility(mobile, 'Encoder Studio mobile dark');
    await mobile.keyboard.press('Escape');
    await mobileDialog.waitFor({ state: 'detached' });
  }));

void test('configures matched Brook and mixed Brook/Pico twin-stick dock, single-counts harnesses in Budget, and renders cleanly in 3D Assembly', () =>
  withSession(async (page) => {
    const dockProject = await buildDockedJapaneseProject();
    const archive = await buildArtArchive(dockProject, references(dockProject), new ArtSources());

    await studioChoice(page, 'Wiring');
    await page.locator('#wire-tab-project').waitFor();
    await page.click('#wire-tab-project');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('#art-open'),
    ]);
    await chooser.setFiles({
      name: 'dock-32-jp.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(await archive.arrayBuffer()),
    });
    await page.click('#art-confirm');

    // Open Encoder & Harness Studio on Player 1 (Left) -> Brook Gen-5 + 20-pin cable + Neutrik NAUSB-W.
    await page.click('#wire-encoder-studio');
    const dialog = page.locator('#encoder-studio');
    await dialog.waitFor();
    const stationValues = await page
      .locator('#es-station option')
      .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
    const dockStations = stationValues.filter((v) => v.startsWith('dock:'));
    assert.equal(dockStations.length, 2, 'Expected two independent dock stations');

    await page.selectOption('#es-station', required(dockStations[0]));
    await page.selectOption('#es-profile', 'brook-gen5-full');
    await page.check('#es-opt-brook-fighting-board-cable');
    await page.check('#es-opt-neutrik-nausb-w-ab');
    await page.fill('#es-plug-prefix', 'P1-BROOK');
    await page.locator('#es-usb-disconnect').waitFor();
    await page.locator('#es-usb-checks').waitFor();
    assert.match(
      await page.locator('#es-usb-checks').innerText(),
      /not yet recorded in Electronics/i,
    );
    await page.locator('#es-trace-table').waitFor();
    await page.click('#es-apply');
    await dialog.waitFor({ state: 'detached' });

    // Open Encoder & Harness Studio on Player 2 (Right):
    // First preview matched Brook Gen-5, then switch to GP2040-CE Pico R3 (mixed dock) and apply via recommendation!
    await page.click('#wire-encoder-studio');
    await dialog.waitFor();
    await page.selectOption('#es-station', required(dockStations[1]));
    await page.selectOption('#es-profile', 'brook-gen5-full');
    await page.check('#es-opt-brook-fighting-board-cable');
    assert.match(await page.locator('#es-preview-status').innerText(), /added/i);

    // Switch P2 to Pico R3: Brook 20-pin cable immediately triggers ENCODER_HEADER_MISSING blocker and disables Apply!
    await page.selectOption('#es-profile', 'gp2040-pico-r3');
    await page.locator('#es-harness-blockers').waitFor();
    assert.match(await page.locator('#es-harness-blockers').innerText(), /ENCODER_HEADER_MISSING/);
    assert.equal(
      await page.locator('#es-apply').isDisabled(),
      true,
      'Apply must be disabled while ENCODER_HEADER_MISSING blocker is active',
    );
    assert.match(await page.locator('#es-preview-status').innerText(), /ENCODER_HEADER_MISSING/);
    assert.match(await page.locator('#es-apply-note').innerText(), /ENCODER_HEADER_MISSING/);
    // Click "Apply top recommendation" -> switches cleanly to discrete leads with zero blockers and re-enables Apply!
    await page.click('#es-recommend-btn');
    assert.equal(await page.locator('#es-harness-blockers').count(), 0);
    assert.equal(await page.locator('#es-apply').isDisabled(), false);
    await page.check('#es-opt-neutrik-nausb-w-ab');
    // Duplicate dock plug prefix matching P1 disables Apply until a distinct prefix is entered!
    await page.fill('#es-plug-prefix', 'P1-BROOK');
    assert.equal(
      await page.locator('#es-apply').isDisabled(),
      true,
      'Apply must be disabled when dock plug prefix duplicates a sibling station',
    );
    assert.match(await page.locator('#es-preview-status').innerText(), /distinct plug prefix/i);
    await page.fill('#es-plug-prefix', 'P2-PICO');
    assert.equal(await page.locator('#es-apply').isDisabled(), false);
    await page.click('#es-apply');
    await dialog.waitFor({ state: 'detached' });

    // Verify independent boards, plugs, and metadata in exported project JSON.
    const mixed = await readCurrentProject(page);
    assert.equal(mixed.wiring?.boards.length, 2);
    const metaIds = (mixed.wiring?.boards ?? []).map((b) => getEncoderCatalogMeta(b)?.variantId);
    assert.deepEqual(metaIds.sort(), ['brook-gen5-full', 'gp2040-pico-r3']);

    // Budget Studio: single-counted Brook harness + discrete Pico leads + distinct USB-B vs Micro-B internal cables!
    await studioChoice(page, 'Budget');
    await page.locator('#cost-stage').waitFor();
    await page.locator('[data-item="catalog:harness:brook-fighting-board-cable"]').waitFor();
    await page.locator('[data-item="catalog:usb:internal-cable:usb-b"]').waitFor();
    await page.locator('[data-item="catalog:usb:internal-cable:usb-micro-b"]').waitFor();
    await page.locator('[data-item="wiring:ends"]').waitFor();

    // Cabinet -> 3D Assembly & Wiring trace renders cleanly with zero errors!
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-assembly').waitFor();
    await page.press('#cab-assembly', 'Enter');
    await page.locator('#assembly-tab-wiring').waitFor();
    await page.click('#assembly-tab-wiring');
    await page.locator('#assembly-wiring .tr-studio').waitFor();
    await page.keyboard.press('Escape');
  }));

void test('renders power-only USB check warnings, marks only the upstream external cable UNPLUG HERE, and preserves custom board name & metadata with 0 spurious changes on reopen', () =>
  withSession(async (page) => {
    const base = await buildDockedJapaneseProject();
    const dockGroups = wireGroups(wirePanels(base)).filter((g) => g.panel.id.startsWith('dock:'));
    const p1 = required(dockGroups[0]);
    const p2 = required(dockGroups[1]);

    const proposed = proposeCatalogWiring(base, [
      {
        groupId: p1.id,
        profileId: 'brook-gen5-full',
        harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
        plugPrefix: 'P1-J9',
      },
      {
        groupId: p2.id,
        profileId: 'gp2040-pico-r3',
        harnessIds: ['discrete-leads', 'neutrik-nausb-w-ab'],
        plugPrefix: 'P2-PICO',
      },
    ]);
    assert.equal(proposed.holds.length, 0, proposed.holds.join('; '));

    const wiring = structuredClone(proposed.nextWiring);
    const p1Board = required(wiring.boards[0]);
    const p2Board = required(wiring.boards[1]);
    p1Board.name = 'Custom Left Fightstick PCB';
    p1Board.meta = {
      ...required(p1Board.meta),
      observedPlatforms: ['ps5', 'pc'],
      breakoutNote: 'Bench verified on PS5',
    };

    const baseCabinet = required(base.cabinet);
    const { plan } = autoElectronics(baseCabinet, draftPlan(baseCabinet, wiring), wiring);
    const p2PlugDev = plan.devices.find(
      (d) => d.kind === 'plug' && d.part === 'panel:' + p2.panel.id,
    );
    for (const [idx, lead] of plan.leads.entries()) {
      if (lead.kind !== 'usb') continue;
      const to = plan.devices.find((d) => d.id === lead.to);
      const isP2Enc = to?.kind === 'encoder' && to.part === 'encoder:' + p2Board.id;
      const isP2External = p2PlugDev?.id === lead.to;
      lead.usb = {
        path: to?.kind === 'hub' ? 'hub' : to?.kind === 'encoder' ? 'detachable' : 'panel',
        fromEnd: 'aPlug',
        toEnd: isP2Enc ? 'microPlug' : 'bPlug',
        data: isP2External ? 'power' : 'data',
        relief: 'both',
      };
      lead.fromPort = 'Port ' + (idx + 1);
      lead.toPort = 'Input';
      lead.connector = to?.kind === 'plug' ? 'Neutrik NAUSB-W' : 'USB cable ' + (idx + 1);
      lead.slack = 4;
      lead.cut = 14;
    }

    const wiredProject = await validateProject({
      ...base,
      wiring,
      cabinet: withElectronics(baseCabinet, plan),
    });
    const archive = await buildArtArchive(wiredProject, references(wiredProject), new ArtSources());

    await studioChoice(page, 'Wiring');
    await page.locator('#wire-tab-project').waitFor();
    await page.click('#wire-tab-project');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('#art-open'),
    ]);
    await chooser.setFiles({
      name: 'dock-usb-checks.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(await archive.arrayBuffer()),
    });
    await page.click('#art-confirm');

    // Open Encoder Studio on P1: verify 0 spurious changes, custom board name, single UNPLUG HERE, 0 USB warnings.
    await page.click('#wire-encoder-studio');
    const dialog = page.locator('#encoder-studio');
    await dialog.waitFor();
    await page.selectOption('#es-station', p1.id);
    assert.match(await dialog.innerText(), /Current board: Custom Left Fightstick PCB/);
    assert.match(await page.locator('#es-preview-status').innerText(), /No wiring changes/);
    assert.equal(
      await page.locator('#es-apply').isDisabled(),
      true,
      'Reopening a saved board with custom name & metadata must produce 0 spurious changes',
    );
    assert.equal(
      await page.locator('#es-usb-checks').count(),
      0,
      'Clean P1 USB data path must emit 0 USB check warnings',
    );

    const p1UsbText = await page.locator('#es-usb-disconnect').innerText();
    assert.match(p1UsbText, /USB path:/);
    assert.equal(
      p1UsbText.match(/\[UNPLUG HERE\]/g)?.length ?? 0,
      1,
      'Only the single upstream external cable entering the panel plug may be marked [UNPLUG HERE]',
    );
    const p1TraceRows = await page.locator('#es-trace-table tbody tr').allInnerTexts();
    assert.ok(p1TraceRows.length > 0);
    for (const rowText of p1TraceRows) {
      assert.equal(
        rowText.match(/\[UNPLUG HERE\]/g)?.length ?? 0,
        1,
        'Each sample trace row must show exactly one [UNPLUG HERE] external disconnect point',
      );
    }

    // Apply a harness edit on P1 and verify custom name, observedPlatforms, and breakoutNote survive intact.
    await page.uncheck('#es-opt-neutrik-nausb-w-ab');
    assert.equal(await page.locator('#es-apply').isDisabled(), false);
    await page.click('#es-apply');
    await dialog.waitFor({ state: 'detached' });

    const afterEdit = await readCurrentProject(page);
    const editedP1 = required(afterEdit.wiring?.boards.find((b) => b.id === p1Board.id));
    assert.equal(editedP1.name, 'Custom Left Fightstick PCB');
    assert.deepEqual(getEncoderCatalogMeta(editedP1)?.observedPlatforms, ['ps5', 'pc']);
    assert.equal(getEncoderCatalogMeta(editedP1)?.breakoutNote, 'Bench verified on PS5');

    // Reopen Studio and switch to P2: power-only USB cable warning MUST render in #es-usb-checks!
    await page.click('#wire-encoder-studio');
    await dialog.waitFor();
    await page.selectOption('#es-station', p2.id);
    await page.locator('#es-usb-checks').waitFor();
    assert.match(
      await page.locator('#es-usb-checks').innerText(),
      /Power only cannot carry USB data/i,
    );
    const p2UsbText = await page.locator('#es-usb-disconnect').innerText();
    assert.equal(
      p2UsbText.match(/\[UNPLUG HERE\]/g)?.length ?? 0,
      1,
      'P2 USB path must also mark only the single external cable entering the panel plug [UNPLUG HERE]',
    );
    await checkAccessibility(page, 'Encoder Studio USB checks warning');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  }));
