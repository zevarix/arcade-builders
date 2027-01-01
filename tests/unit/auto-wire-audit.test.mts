import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { checkWiringAudit } from '../../scripts/auto-wire-audit.mts';
import { starterFightStick } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import {
  gpEncoder,
  validateWiring,
  wirePanels,
  wireLength,
} from '../../.build/editor/editor/wire-model.mjs';
import { proposeWiring } from '../../.build/editor/editor/auto-wire-model.mjs';
import { estimateHarness } from '../../.build/editor/editor/auto-wire-estimates.mjs';
import { harnessPlan } from '../../.build/editor/editor/wire-harness.mjs';
import { wireCsv, wireReport } from '../../.build/editor/editor/wire-output.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';

void test('Auto Wiring I · all presets, six independent dock panels and portable restores', () =>
  checkWiringAudit());

function fixture() {
  const project: ArtProject = { version: 1, design: starterFightStick(), artwork: emptyArtwork() };
  const panels = wirePanels(project);
  const board = gpEncoder();
  const { wiring } = proposeWiring({ boards: [board], links: [] }, panels, [
    { group: 'controller', board: board.id, chain: true, prefix: 'J-1' },
  ]);
  for (const l of wiring.links) l.estimate = { x: 1, y: 2, loop: 3 };
  project.wiring = wiring;
  const link = required(wiring.links.find((l) => !l.via));
  const panel = required(panels[0]);
  return { project, panels, panel, board, wiring, link };
}

void test('Estimate from the live anchor, bends, local chain and per-lead loop. Keep cuts on hold', async () => {
  const { project, panels, panel, wiring, link } = fixture();
  assert.equal(wiring.links.length, 21);
  assert.deepEqual((await validateProject(project)).wiring, wiring);
  const est = () => estimateHarness(link, wiring, panels);
  const target = required(panel.targets.find((t) => t.id === link.target));
  target.x = 4;
  target.y = 6;
  assert.equal(est(), 8);
  target.x = 1;
  assert.equal(est(), 7);
  link.route = [{ x: 4, y: 6 }];
  assert.equal(est(), 11);
  link.route = [{ x: -1, y: 6 }];
  assert.equal(est(), null);
  link.route = [];
  const via = required(wiring.links.find((l) => l.via));
  const parent = required(wiring.links.find((l) => l.id === via.via));
  const from = required(panel.targets.find((t) => t.id === via.target));
  const to = required(panel.targets.find((t) => t.id === parent.target));
  from.x = 1;
  from.y = 1;
  to.x = 4;
  to.y = 5;
  assert.equal(estimateHarness(via, wiring, panels), 8);
  assert.equal(wireLength(via), null);
  assert.deepEqual(harnessPlan(wiring, panels).cuts, []);
  assert.match(wireReport(wiring, panels), /Estimate incl. loop/);
  assert.match(wireCsv(wiring, panels, 'mm'), /Estimate incl. loop \(mm\)/);
  parent.via = via.id;
  assert.equal(estimateHarness(via, wiring, panels), null);
  wiring.boards = [];
  assert.equal(est(), null);
});
void test('Wiring quote counts distinct plugs and terminations, reprices on anchor changes and defers partial measurements', () => {
  const { project, panels, wiring, link } = fixture();
  const row = (id: string) =>
    required(costItems(project, 'controller').find((r) => r.id === 'wiring:' + id));
  const total = () =>
    wiring.links.reduce((n, l) => n + required(estimateHarness(l, wiring, panels)), 0);
  assert.equal(row('wire').quantity, total() / 12);
  assert.match(row('wire').name, /estimate/);
  assert.equal(row('ends').quantity, 42);
  assert.equal(row('plugs').quantity, 1);
  const revision = costRevision(project);
  required(link.estimate).loop += 2;
  assert.notEqual(costRevision(project), revision);
  const others = total() - required(estimateHarness(link, wiring, panels));
  link.length = 12;
  assert.equal(row('wire').quantity, null);
  link.slack = 2;
  assert.ok(Math.abs(required(row('wire').quantity) - (others + 14) / 12) < 1e-8);
  for (const l of wiring.links) {
    l.length = 11;
    l.slack = 1;
  }
  assert.equal(row('wire').quantity, 21);
  assert.doesNotMatch(row('wire').name, /estimate/);
});
void test('Imported estimates enforce exact finite fields and keep legacy records unchanged', () => {
  const { wiring, link } = fixture();
  for (const estimate of [
    null,
    {},
    { x: -1, y: 0, loop: 1 },
    { x: 0, y: 10001, loop: 1 },
    { x: 1, y: 1, loop: NaN },
    { x: 0, y: 0, loop: null },
    { x: 0, y: 0, loop: 1, extra: 0 },
  ]) {
    assert.throws(() => validateWiring({ ...wiring, links: [{ ...link, estimate }] }));
  }
  assert.throws(() => validateWiring({ ...wiring, links: [{ ...link, auto: false }] }));
  delete link.auto;
  delete link.estimate;
  assert.deepEqual(validateWiring(wiring), wiring);
});
