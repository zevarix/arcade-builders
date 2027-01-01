import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  emptyArtwork,
  validateProject,
  references,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import {
  newDevice,
  newLead,
  emptyElectronics,
} from '../../.build/editor/editor/electronics-model.mjs';
import {
  newLink,
  wirePanels,
  newEncoder,
  gpEncoder,
} from '../../.build/editor/editor/wire-model.mjs';
import { serve } from '../../scripts/serve.mts';
import { browserEngine, touchContext } from '../browser-engine.mts';
import { studioChoice } from '../workspace.mts';
import { required } from '../tooling-helpers.mts';
import { checkAccessibility } from '../accessibility.mts';

async function dockProject() {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    cabinet,
    artwork: emptyArtwork(),
  };
  const panels = wirePanels(project).filter((p) => p.id.startsWith('dock:'));
  assert.equal(panels.length, 2);
  const electronics = emptyElectronics();
  const boards = [gpEncoder(), newEncoder()];
  const links = boards.map((board, i) => {
    const target = required(panels[i]?.targets.find((t) => t.name === 'LP' && t.kind === 'signal'));
    const link = {
      ...newLink(target),
      board: board.id,
      pin: required(board.terminals[i === 0 ? 8 : 0]).id,
      tag: 'P' + (i + 1) + '-LP',
      action: 'LP',
      length: 8,
      slack: 4,
    };
    const button = { ...newDevice('button'), part: 'control:' + target.id, label: 'LP ' + (i + 1) };
    const encoder = {
      ...newDevice('encoder'),
      part: 'encoder:' + board.id,
      label: 'Encoder ' + (i + 1),
    };
    electronics.devices.push(button, encoder);
    electronics.leads.push({
      ...newLead('signal', button.id, encoder.id),
      label: link.tag,
      link: link.id,
      connector: 'Player plug',
      harness: 'Player ' + (i + 1),
    });
    return link;
  });
  const orphan = { ...newDevice('encoder'), part: 'encoder:removed-board' };
  electronics.devices.push(orphan);
  const firstBoard = required(boards[0]);
  const standalone = {
    ...newLink(required(wirePanels(project)[0]?.targets.find((t) => t.kind === 'signal'))),
    board: firstBoard.id,
    pin: required(firstBoard.terminals[9]).id,
    action: 'Standalone',
  };
  project.wiring = { boards, links: [standalone, ...links] };
  project.cabinet = { ...cabinet, electronics };
  const zip = await buildArtArchive(project, references(project), new ArtSources());
  return {
    zip: Buffer.from(await zip.arrayBuffer()),
    links,
    boards,
    standalone,
    orphan,
    electronics,
    panel: required(panels[0]).id,
    otherPanel: required(panels[1]).id,
    unwired: required(
      panels[1]?.targets.find((t) => t.kind === 'signal' && t.id !== links[1]?.target),
    ).id,
  };
}

void test('Trace both removable players between Wiring and Cabinet, preserving edited lead assignments, the ZIP and shared costs', async () => {
  const { zip, links, boards, electronics, panel, otherPanel, unwired, standalone, orphan } =
    await dockProject();
  const first = required(links[0]),
    second = required(links[1]);
  const server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const context = await browser.newContext({
      ...touchContext,
      viewport: { width: 390, height: 844 },
      acceptDownloads: true,
      reducedMotion: 'reduce',
    });
    const p = await context.newPage();
    async function fromCabinet(record: 'device' | 'lead', id: string) {
      await studioChoice(p, 'Cabinet');
      await p.tap('#cab-tab-cab-equipment');
      await p.tap('#cab-electronics');
      await p.selectOption('#el-' + record, id);
      await p.tap('#el-wiring');
      await p.locator('#desk.wiring').waitFor();
    }
    p.setDefaultTimeout(12000);
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:' + address.port);
    await studioChoice(p, 'Wiring');
    await p.tap('#wire-tab-project');
    const [file] = await Promise.all([p.waitForEvent('filechooser'), p.tap('#art-open')]);
    await file.setFiles({ name: 'two-players.zip', mimeType: 'application/zip', buffer: zip });
    await p.click('#art-confirm');
    await p.locator('#wire-trace').waitFor();
    await p.selectOption('#wire-panel', panel);
    await p.selectOption('#wire-target', first.target);
    await p.fill('#wire-action', 'Left punch');
    await p.press('#wire-connect', 'Enter');
    await p.press('#wire-trace', 'Enter');
    await p.locator('#el-dialog').waitFor();
    const selected = p.locator('#el-map [data-lead].selected');
    assert.equal(await selected.getAttribute('data-lead'), electronics.leads[0]?.id);
    const ends = p.locator('#el-map [data-device].linked');
    assert.deepEqual(
      await ends.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-device'))),
      electronics.devices.slice(0, 2).map((d) => d.id),
    );
    await checkAccessibility(p, 'Cabinet trace from Wiring on a phone');
    await p.tap('#el-map [data-lead="' + required(electronics.leads[1]).id + '"]');
    assert.equal(await selected.getAttribute('data-lead'), electronics.leads[1]?.id);
    await p.tap('#el-wiring');
    await p.locator('#el-dialog').waitFor({ state: 'detached' });
    assert.equal(await p.inputValue('#wire-target'), second.target);
    assert.equal(await p.inputValue('#wire-board'), second.board);
    assert.equal(await p.inputValue('#wire-pin'), second.pin);
    assert.equal(await p.inputValue('#wire-action'), 'LP');
    assert.equal(await p.getAttribute('[data-link="' + second.id + '"]', 'data-trace'), 'true');
    await p.tap('#wire-tab-encoders');
    await p.selectOption('#wire-edit-board', first.board);
    await p.tap('#wire-encoder-trace');
    await p.locator('#el-dialog').waitFor();
    assert.equal(
      await p.getAttribute('#el-map [data-device].selected', 'data-device'),
      electronics.devices[1]?.id,
    );
    await p.press('#el-wiring', 'Enter');
    await p.locator('#el-dialog').waitFor({ state: 'detached' });
    assert.equal(await p.inputValue('#wire-target'), first.target);
    assert.equal(await p.inputValue('#wire-action'), 'Left punch');
    assert.equal(await p.inputValue('#wire-pin'), first.pin);
    await fromCabinet('device', required(electronics.devices[3]).id);
    assert.equal(await p.inputValue('#wire-target'), second.target);
    assert.equal(await p.inputValue('#wire-board'), second.board);
    await fromCabinet('lead', required(electronics.leads[0]).id);
    assert.equal(await p.inputValue('#wire-panel'), panel);
    assert.equal(await p.inputValue('#wire-target'), first.target);
    assert.equal(await p.inputValue('#wire-action'), 'Left punch');
    assert.equal(await p.inputValue('#wire-pin'), first.pin);
    assert.equal(await p.getAttribute('[data-link="' + first.id + '"]', 'data-trace'), 'true');
    // A suggested encoder in the form is not a saved assignment for another player.
    await p.selectOption('#wire-panel', otherPanel);
    await p.selectOption('#wire-target', unwired);
    await p.tap('#wire-trace');
    await p.locator('#el-dialog').waitFor();
    assert.match(await p.innerText('#el-message'), /No matching path/);
    assert.equal(await p.locator('#el-map .selected').count(), 0);
    await p.keyboard.press('Escape');
    await p.locator('#el-dialog').waitFor({ state: 'detached' });
    await p.tap('#wire-tab-project');
    const print = p.waitForEvent('download');
    await p.tap('#wire-html');
    const guide = await readFile(required(await (await print).path()), 'utf8');
    for (const text of ['P1-LP', 'P2-LP', 'Left punch', '<svg'])
      assert.ok(guide.includes(text), text);
    const download = p.waitForEvent('download');
    await p.tap('#art-zip');
    const bytes = await readFile(required(await (await download).path()));
    const saved = await openArtArchive(
      new Blob([bytes]),
      validateProject,
      references,
      new ArtSources(),
    );
    assert.deepEqual(saved.wiring, {
      boards,
      links: [standalone, { ...first, action: 'Left punch' }, second],
    });
    assert.deepEqual(saved.cabinet?.electronics, electronics);
    await studioChoice(p, 'Budget');
    await p.locator('[data-item="wiring:wire"]').waitFor();
    assert.equal(await p.locator('[data-item^="wiring:board:"]').count(), 2);
    assert.equal(await p.locator('[data-item^="electronics:cable:"]').count(), 0);
    const connector = p.locator('[data-item="electronics:connector:Player plug"]');
    assert.match(await connector.locator('.cost-amount span').first().innerText(), /^2 each/);
    await fromCabinet('device', orphan.id);
    assert.equal(await p.getAttribute('#wire-tab-checks', 'aria-selected'), 'true');
    assert.match(await p.innerText('#art-message'), /encoder is missing/);
    await p.tap('#wire-tab-project');
    await p.selectOption('#art-build', 'controller');
    await fromCabinet('device', required(electronics.devices[1]).id);
    assert.equal(await p.inputValue('#art-build'), 'controller');
    assert.match(await p.innerText('#art-message'), /standalone controller/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
