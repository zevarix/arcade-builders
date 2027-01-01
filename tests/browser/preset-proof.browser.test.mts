import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { serve } from '../../scripts/serve.mts';
import { browserEngine } from '../browser-engine.mts';
import { menu, resizeBeforeMenu, studioChoice } from '../workspace.mts';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { cabinetCodec, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import {
  gpEncoder,
  newLink,
  wirePanels,
  wiringChecks,
} from '../../.build/editor/editor/wire-model.mjs';

async function exportCabinet(page: Page) {
  const pending = page.waitForEvent('download');
  await menu(page, 'File', 'Export cabinet JSON');
  return readFile(required(await (await pending).path()), 'utf8');
}

function outputs(cabinet: Cabinet) {
  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
  const rows = costItems(project, 'cabinet');
  const panels = wirePanels(project);
  const signals = panels
    .flatMap((p) => p.targets)
    .filter((t) => t.kind === 'signal' && /^(players|parts):/.test(t.id));
  return {
    stations: rows.filter((r) => r.id.startsWith('station:')),
    deck: required(rows.find((r) => r.id === 'stock:station')),
    parts: rows.filter((r) => r.id.startsWith('accessory:')),
    signals,
    panels,
  };
}

// Cabinet JSON carries the geometry and stable identities. Wiring and private prices
// are separate, so compare newly derived targets and costs on both sides of import.
function compareOutputs(before: Cabinet, after: Cabinet) {
  const source = outputs(before),
    next = outputs(after);
  const players = required(before.players);
  const retained = players.stations.slice(1, 3);
  const kept = required(before.accessories).filter((a) => a.kind !== 'launch');
  const removed = required(before.accessories?.find((a) => a.kind === 'launch'));
  assert.deepEqual(after.players, { ...players, stations: retained });
  assert.deepEqual(after.accessories, kept);
  assert.equal(source.stations.length, 28);
  assert.equal(next.stations.length, 14);
  assert.deepEqual(next.deck, source.deck);
  assert.equal(next.deck.quantity, (58 * 14) / 144);
  const costs = new Set(retained.flatMap((p) => p.controls.map((c) => 'station:' + c.id)));
  assert.deepEqual(
    next.stations,
    source.stations.filter((row) => costs.has(row.id)),
  );
  for (const assignment of ['Aim left', 'Aim right'])
    assert.ok(next.stations.some((row) => row.source.includes(assignment)));
  assert.equal(source.parts.length, 5);
  assert.equal(next.parts.length, 4);
  assert.deepEqual(
    next.parts,
    source.parts.filter((row) => row.id !== 'accessory:' + removed.id),
  );
  assert.ok(next.parts.every((row) => row.quantity === 1));
  const retainedIds = new Set([
    ...kept.map((a) => a.id),
    ...retained.flatMap((p) => p.controls.map((c) => c.id)),
  ]);
  assert.equal(source.signals.length, 45);
  assert.equal(next.signals.length, 24);
  assert.deepEqual(
    next.signals,
    source.signals.filter((t) => retainedIds.has(t.part)),
  );
  const board = gpEncoder(),
    pins = board.terminals.filter((t) => t.kind === 'signal' && t.status === 'available');
  const leads = [
    removed.id,
    required(kept[0]).id,
    required(required(retained[0]).controls[0]).id,
  ].map((id, i) => {
    const lead = newLink(required(source.signals.find((t) => t.part === id)));
    return { ...lead, board: board.id, pin: required(pins[i]).id, tag: 'input-' + i };
  });
  const missing = (panels: typeof next.panels) =>
    wiringChecks({ boards: [board], links: leads }, panels)
      .filter((c) => c.level === 'conflict' && c.message.includes('Control or panel removed'))
      .map((c) => c.link);
  assert.deepEqual(missing(source.panels), []);
  assert.deepEqual(missing(next.panels), [required(leads[0]).id]);
}

void test('Edited middle pair and side buttons retain identities, quantities and wiring targets in a fresh profile', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await browserEngine.launch();
  const errors: string[] = [];
  async function open(width: number) {
    const context = await browser.newContext({
      viewport: { width, height: 880 },
      hasTouch: true,
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(origin);
    await studioChoice(page, 'Cabinet');
    return page;
  }
  try {
    const p = await open(1360);
    const field = (id: string) => p.locator('#' + id);
    const edit = async (id: string, value: string) => {
      await field(id).fill(value);
      await field(id).press('Tab');
    };
    const enter = (id: string) => field(id).press('Enter');
    await field('cab-starter').selectOption('wide');
    await enter('cab-example');
    await field('cab-show-size').press('ArrowRight');
    await field('st-mode').selectOption('removable');
    await edit('st-width', '58');
    await edit('st-depth', '14');
    for (const [label, assignment] of [
      ['Player 2', 'Aim left'],
      ['Player 3', 'Aim right'],
    ] as const) {
      await field('st-player').selectOption({ label });
      await edit('st-control-assignment', assignment);
    }
    await field('cab-tab-cab-parts').click();
    await field('acc-example').selectOption('pinball');
    await enter('acc-apply');
    await enter('cab-confirm');
    const first = await cabinetCodec.parse(await exportCabinet(p));
    const pick = (kind: string) =>
      field('acc-list')
        .getByText(required(first.accessories?.find((a) => a.kind === kind)).label, { exact: true })
        .click();
    await pick('flipper');
    await edit('acc-up', '33');
    await edit('acc-label', 'Left side action');
    const original = await exportCabinet(p);
    const before = await cabinetCodec.parse(original);
    assert.equal(required(before.players).width, 58);
    assert.equal(required(before.players).depth, 14);
    assert.equal(required(before.accessories?.find((a) => a.label === 'Left side action')).up, 33);
    await field('cab-tab-cab-shape').click();
    await field('cab-show-players').click();
    for (const label of ['Player 4', 'Player 1']) {
      await field('st-player').selectOption({ label });
      await enter('st-remove');
      await enter('cab-confirm');
    }
    const pair = await exportCabinet(p);
    await field('st-preset').selectOption('four');
    await enter('st-apply');
    await enter('cab-cancel');
    assert.equal(await exportCabinet(p), pair);
    await field('cab-tab-cab-parts').click();
    await pick('launch');
    await enter('acc-remove');
    await enter('cab-confirm');
    const saved = await exportCabinet(p);
    compareOutputs(before, await cabinetCodec.parse(saved));
    await resizeBeforeMenu(p, 390, 844);
    await field('acc-example').selectOption('pinball');
    await field('acc-apply').tap();
    await field('cab-cancel').tap();
    assert.equal(await exportCabinet(p), saved);
    await p.keyboard.press('Control+z');
    assert.equal(await exportCabinet(p), pair);
    await p.keyboard.press('Control+z');
    await p.keyboard.press('Control+z');
    assert.equal(await exportCabinet(p), original);
    for (let i = 0; i < 3; i++) await p.keyboard.press('Control+y');
    assert.equal(await exportCabinet(p), saved);
    await p.keyboard.press('Control+s');
    await field('cab-message').filter({ hasText: 'Saved cabinet' }).waitFor();
    await p.reload();
    await studioChoice(p, 'Cabinet');
    await field('cab-show-players').waitFor();
    assert.equal(await exportCabinet(p), saved);
    await p.context().close();

    const fresh = await open(390);
    await fresh.locator('#cab-blank').tap();
    await fresh.locator('#cab-show-size').waitFor();
    const chooser = fresh.waitForEvent('filechooser');
    await menu(fresh, 'File', 'Open cabinet JSON');
    await (
      await chooser
    ).setFiles({ name: 'custom.json', mimeType: 'application/json', buffer: Buffer.from(saved) });
    await fresh.locator('#cab-confirm').tap();
    await fresh.locator('#cab-show-players').tap();
    assert.deepEqual(await fresh.locator('#st-player option').allTextContents(), [
      'Player 2',
      'Player 3',
    ]);
    const reopened = await exportCabinet(fresh);
    assert.equal(reopened, saved);
    compareOutputs(before, await cabinetCodec.parse(reopened));
    await fresh.locator('#cab-tab-cab-parts').tap();
    await fresh.locator('#acc-list').getByText('Left side action', { exact: true }).tap();
    assert.equal(await fresh.locator('#acc-up').inputValue(), '33');
    const result = outputs(await cabinetCodec.parse(reopened));
    await studioChoice(fresh, 'Budget');
    await fresh.locator('#cost-stage').waitFor();
    const rowIds = await fresh
      .locator('[data-item^="station:"],[data-item^="accessory:"]')
      .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-item')).sort());
    assert.deepEqual(rowIds, [...result.parts, ...result.stations].map((r) => r.id).sort());
    await studioChoice(fresh, 'Wiring');
    await fresh.locator('#wire-stage').waitFor();
    const drawing = fresh.locator('#wire-panel');
    for (const panel of result.panels.filter((v) => /^(players|parts):/.test(v.id))) {
      await drawing.selectOption(panel.id);
      for (const signal of panel.targets.filter((t) => t.kind === 'signal')) {
        assert.ok(await fresh.locator('[data-target="' + signal.id + '"]').count(), signal.id);
      }
    }
    await fresh.context().close();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
