import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { defaultDesign, starterFightStick } from '../../.build/editor/model.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  newLink,
  gpEncoder,
  validateWiring,
  wiringChecks,
  traceWire,
  type Encoder,
  type Wiring,
  type WirePanel,
} from '../../.build/editor/editor/wire-model.mjs';
import { wirePanels, cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import {
  wireGroups,
  proposeWiring,
  isLocked,
  type WireChoice,
} from '../../.build/editor/editor/auto-wire-model.mjs';

function bench(design = starterFightStick()) {
  return wirePanels({ version: 1, design, artwork: emptyArtwork() });
}

function buttons(...labels: string[]) {
  const design = defaultDesign();
  design.parts = design.parts.filter((p) => p.kind === 'button').slice(0, labels.length);
  for (const [i, p] of design.parts.entries()) p.label = required(labels[i]);
  return bench(design);
}

function select(panels: WirePanel[], boards: Encoder[], chain = true): WireChoice[] {
  return wireGroups(panels).map((group, i) => ({
    group: group.id,
    board: required(boards[i]).id,
    chain,
    prefix: 'P' + (i + 1),
  }));
}

function preview(panels: WirePanel[], board = gpEncoder(), chain = true) {
  const original: Wiring = { boards: [board], links: [] };
  const choices = select(panels, original.boards, chain);
  return { original, choices, ...proposeWiring(original, panels, choices) };
}

const cabinet = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

void test('Fight-stick suggestions separate physical pins, logical actions and return chains', () => {
  const panels = bench();
  const board = gpEncoder();
  const { original, choices, added, updated, planned, holds, wiring } = preview(panels, board);
  assert.deepEqual(original.links, []);
  assert.deepEqual(holds, []);
  assert.deepEqual(updated, []);
  assert.deepEqual(planned, added);
  assert.equal(added.length, 21);
  assert.deepEqual(wiringChecks(wiring, panels), []);
  assert.deepEqual(validateWiring(wiring), wiring);
  const pins = added
    .filter((l) => l.action)
    .map((l) => [l.action, required(board.terminals.find((t) => t.id === l.pin)).label]);
  assert.deepEqual(pins, [
    ['Up', '4 · Up'],
    ['Down', '5 · Down'],
    ['Right', '6 · Right'],
    ['Left', '7 · Left'],
    ['LP', '14 · B3'],
    ['MP', '15 · B4'],
    ['HP', '16 · R1'],
    ['LK', '9 · B1'],
    ['MK', '10 · B2'],
    ['HK', '11 · R2'],
    ['Coin', '21 · S1 · Coin'],
    ['Start', '22 · S2 · Start'],
  ]);
  assert.equal(added.filter((l) => l.via).length, 8);
  assert.equal(traceWire(wiring, required(added.find((l) => l.action === 'Start'))).length, 10);
  assert.ok(added.every((l) => l.auto && l.length === null && l.slack === null && !l.route.length));
  assert.deepEqual(proposeWiring(original, panels, choices).wiring, wiring);
  const again = proposeWiring(wiring, panels, choices);
  assert.deepEqual(again.wiring, wiring);
  assert.equal(again.planned.length, 21);
  assert.deepEqual([...again.added, ...again.updated], []);
});

void test('Two detachable sticks keep independent boards, labels and returns even with identical controls', async () => {
  const panels = cabinetPanels(await cabinet('dock-32')).filter((p) => p.id.startsWith('dock:'));
  assert.equal(panels.length, 2);
  const original = { boards: [gpEncoder(), gpEncoder()], links: [] };
  const choices = select(panels, original.boards);
  const { wiring, holds } = proposeWiring(original, panels, choices);
  assert.deepEqual(holds, []);
  assert.equal(wiring.links.length, 42);
  assert.equal(new Set(wiring.links.map((l) => l.target)).size, 42);
  assert.equal(new Set(wiring.links.map((l) => l.tag)).size, 42);
  for (const choice of choices) {
    const leads = wiring.links.filter((l) => l.board === choice.board);
    assert.equal(leads.length, 21);
    assert.ok(
      leads.every((l) => l.target.startsWith(choice.group + ':') && l.plug === choice.prefix),
    );
    assert.ok(leads.every((l) => !l.via || leads.some((other) => other.id === l.via)));
  }
  const reversed = proposeWiring(wiring, [...panels].reverse(), choices);
  assert.deepEqual(reversed.wiring, wiring);
  const conflict = { ...required(choices[1]), board: required(choices[0]).board };
  const shared = proposeWiring(original, panels, [required(choices[0]), conflict]);
  assert.deepEqual(shared.added, []);
  assert.equal(shared.holds.length, 2);
  assert.deepEqual(proposeWiring(wiring, panels, [conflict]).wiring, wiring);
  const samePlug = choices.map((c, i) => ({ ...c, prefix: i ? 'p1 ' : 'P1' }));
  assert.deepEqual(proposeWiring(original, panels, samePlug).added, []);
  assert.deepEqual(proposeWiring(wiring, panels, [required(samePlug[1])]).wiring, wiring);
  const crossed = structuredClone(wiring);
  const returns = crossed.links.filter((l) => l.via);
  const locked = required(returns[0]);
  delete locked.auto;
  locked.via = required(returns.at(-1)).id;
  const review = proposeWiring(crossed, panels, choices);
  assert.ok(review.holds.length);
  assert.deepEqual(
    review.wiring.links.find((l) => l.id === locked.id),
    locked,
  );
});

void test('Direct returns require distinct terminals and never leave a signal without a return', () => {
  const result = preview(bench(defaultDesign()), gpEncoder(), false);
  assert.ok(result.holds.length > 0);
  const grounds = result.added.filter((l) => l.target.endsWith(':ground'));
  assert.equal(grounds.length, 7);
  assert.equal(new Set(grounds.map((l) => l.pin)).size, grounds.length);
  assert.ok(result.added.every((l) => !l.via));
  for (const l of result.added)
    assert.ok(
      grounds.some((g) => g.target === l.target.slice(0, l.target.lastIndexOf(':')) + ':ground'),
    );
});

void test('Unknown, reserved, ambiguous and unavailable inputs never use the next free pin', () => {
  for (const status of ['reserved', 'unknown', 'unavailable'] as const) {
    const board = gpEncoder();
    required(board.terminals.find((t) => t.gpio === 'GP6')).status = status;
    const result = preview(buttons('B1', 'B2', 'button 2', '??', 'Start'), board);
    assert.deepEqual(
      result.added.map((l) => l.action),
      ['Start', ''],
    );
    assert.equal(result.holds.length, 4);
  }
  const board = gpEncoder();
  required(board.terminals.find((t) => t.gpio === 'GP0')).status = 'available';
  assert.deepEqual(preview(buttons('B1'), board).added, []);
  const sensors = defaultDesign();
  required(sensors.parts[0]).kind = 'spinner';
  required(sensors.parts[0]).label = 'Start';
  sensors.parts = sensors.parts.slice(0, 1);
  assert.deepEqual(preview(bench(sensors)).added, []);
});

void test('Manual boards require complete provenance and an exact available signal, never common ground by default', () => {
  const panels = buttons('Jump');
  const board: Encoder = {
    id: 'arcade',
    name: 'Arcade',
    source: 'Pinout',
    revision: 'A',
    firmware: '1',
    order: 'Front',
    common: false,
    terminals: [
      { id: 'jump', label: 'Jump', gpio: 'GP3', kind: 'signal', status: 'available' },
      { id: 'return', label: 'Return', gpio: '', kind: 'ground', status: 'available' },
    ],
  };
  assert.deepEqual(preview(panels, board).added, []);
  assert.deepEqual(
    preview(panels, board, false).added.map((l) => l.pin),
    ['jump', 'return'],
  );
  assert.deepEqual(preview(panels, { ...board, source: '' }, false).added, []);
  const signal = required(board.terminals[0]);
  board.terminals.push({ ...signal, id: 'second', label: 'Other', gpio: 'GPIO03' });
  assert.deepEqual(preview(panels, board, false).added, []);
  board.terminals.pop();
  signal.kind = 'power';
  assert.deepEqual(preview(panels, board, false).added, []);
  signal.kind = 'signal';
  signal.label = 'Jump 2';
  assert.deepEqual(preview(panels, board, false).added, []);
  signal.label = 'Jump';
  board.terminals.push({
    id: 'other',
    label: 'Other return',
    kind: 'ground',
    status: 'available',
    gpio: '',
  });
  assert.deepEqual(preview(panels, board, false).added, []);
});

void test('Manual leads, measurements and route bends survive reruns, unclaimed terminals fill gaps', () => {
  const panels = buttons('B1', 'B2');
  const board = gpEncoder();
  const target = required(panels[0]?.targets[0]);
  const manual = {
    ...newLink(target),
    board: board.id,
    action: 'Custom',
    tag: 'P1-S',
    pin: required(board.terminals.find((t) => t.gpio === 'GP10')).id,
  };
  const original = { boards: [board], links: [manual] };
  const choices = select(panels, original.boards);
  const first = proposeWiring(original, panels, choices);
  assert.equal(first.added.length, 3);
  assert.deepEqual(first.wiring.links[0], manual);
  assert.deepEqual(wiringChecks(first.wiring, panels), []);
  assert.equal(first.planned.some(isLocked), false);
  const signal = required(first.added.find((l) => l.action));
  const second = gpEncoder();
  for (const details of [
    { length: 0 },
    { slack: 0 },
    { route: [{ x: 0, y: 0 }] },
    { estimate: { x: 0, y: 0, loop: 0 } },
  ]) {
    const before = {
      boards: [board, second],
      links: first.wiring.links.map((l) => (l.id === signal.id ? { ...l, ...details } : l)),
    };
    const moved = proposeWiring(before, panels, select(panels, [second]));
    assert.equal(moved.holds.length, 2);
    assert.deepEqual(moved.wiring, before);
  }
});

void test('Explicit reruns report updates, preserve IDs and retain stale links for repair', () => {
  const panels = buttons('B1', 'B2');
  const { wiring, choices } = preview(panels);
  const snapshot = structuredClone(wiring);
  const swap = { ...wiring, boards: [gpEncoder()] };
  const moved = proposeWiring(swap, panels, select(panels, swap.boards));
  assert.equal(moved.updated.length, 4);
  assert.deepEqual(
    moved.updated.map((l) => l.id),
    wiring.links.map((l) => l.id),
  );
  assert.deepEqual(wiring, snapshot);
  const reduced = proposeWiring(wiring, buttons('B1'), choices);
  assert.equal(reduced.holds.length, 2);
  assert.deepEqual(reduced.wiring, snapshot);
  assert.deepEqual(proposeWiring(wiring, panels, []).wiring, snapshot);
  assert.deepEqual(proposeWiring(wiring, panels, [...choices, ...choices]).wiring, snapshot);
  assert.deepEqual(
    proposeWiring(wiring, panels, [{ ...required(choices[0]), board: 'gone' }]).wiring,
    snapshot,
  );
});

void test('Station IDs isolate players despite identical names, action roles follow station assignment', async () => {
  const c = await cabinet('sf2');
  const stations = required(c.players).stations;
  for (const station of stations) station.label = 'Player';
  const button = required(stations[0]?.controls.find((q) => q.kind === 'button'));
  button.assignment = 'R3';
  const panels = cabinetPanels(c).filter((p) => p.id.startsWith('players:'));
  const groups = wireGroups(panels);
  assert.equal(groups.length, stations.length);
  const original = { boards: groups.map(() => gpEncoder()), links: [] };
  const result = proposeWiring(original, panels, select(panels, original.boards));
  const link = required(result.added.find((l) => l.target.endsWith(':' + button.id + ':input')));
  assert.equal(link.action, 'R3');
  assert.equal(required(original.boards[0]).terminals.find((t) => t.id === link.pin)?.gpio, 'GP19');
  assert.deepEqual(wiringChecks(result.wiring, panels), []);
});

void test('Coin mechanisms can use separate players, unknown counts and power stay open for review', async () => {
  const c = await cabinet('sf2');
  const coin = examplePart(c, 'coin');
  coin.mechanisms = 2;
  coin.lighting = 'solid';
  c.accessories = [coin];
  const accessory = () => cabinetPanels(c).filter((p) => p.id.startsWith('parts:'));
  const panels = accessory();
  const original = { boards: [gpEncoder(), gpEncoder()], links: [] };
  const groups = wireGroups(panels);
  assert.equal(groups.length, 2);
  const plan = proposeWiring(original, panels, select(panels, original.boards));
  assert.equal(plan.added.length, 4);
  assert.equal(plan.holds.length, 1);
  assert.match(required(plan.holds[0]), /Power/);
  assert.equal(
    plan.added.filter(
      (l) => l.target.includes(':mechanism-2:') && l.board === original.boards[1]?.id,
    ).length,
    2,
  );
  coin.mechanisms = null;
  const unknown = preview(accessory());
  assert.deepEqual(unknown.added, []);
  assert.ok(unknown.holds.length);
});

void test('An occupied terminal remains claimed even when the competing target was removed', () => {
  const panels = buttons('B1');
  const { wiring, choices } = preview(panels);
  const replacement = structuredClone(panels);
  for (const t of required(replacement[0]).targets) t.id = t.id.replace(':b1:', ':other:');
  const result = proposeWiring(wiring, replacement, choices);
  assert.equal(result.holds.length, 3);
  assert.deepEqual(result.wiring, wiring);
});

void test('A detachable harness changes board, plug and return mode together or keeps its complete previous wiring', async () => {
  const panels = cabinetPanels(await cabinet('dock-32')).filter((p) => p.id.startsWith('dock:'));
  const boards = [gpEncoder(), gpEncoder(), gpEncoder()];
  const picks = select(panels, boards);
  const first = required(picks[0]);
  const second = required(picks[1]);
  const initial = proposeWiring({ boards, links: [] }, panels, [first]).wiring;
  const change = { ...first, board: required(boards[2]).id, prefix: 'Moved' };
  const attempt = (before: Wiring, choice: WireChoice) => {
    const result = proposeWiring(before, panels, [choice, second]);
    assert.deepEqual(
      result.wiring.links.filter((l) => l.target.startsWith(first.group + ':')),
      before.links,
    );
    assert.equal(result.added.length, 21);
    assert.equal(result.updated.length, 0);
    assert.ok(result.planned.every((l) => l.board === second.board));
    assert.match(result.holds.join(' '), /whole detachable harness/);
    assert.deepEqual(
      wiringChecks(result.wiring, panels).filter((c) => c.level === 'conflict'),
      [],
    );
  };
  const locked = structuredClone(initial);
  delete required(locked.links.find((l) => l.action === 'Up')).auto;
  attempt(locked, change);
  attempt(locked, { ...first, prefix: 'Moved' });
  const anchored = structuredClone(initial);
  required(anchored.links[0]).estimate = { x: 0, y: 0, loop: 1 };
  attempt(anchored, change);
  // Seven independent ground terminals cannot replace nine chained returns.
  attempt(initial, { ...change, chain: false });
  attempt(initial, { ...first, chain: false });
  const unavailable = structuredClone(initial);
  required(unavailable.boards[2]?.terminals.find((t) => t.gpio === 'GP6')).status = 'reserved';
  attempt(unavailable, change);
  const moved = proposeWiring(initial, panels, [change]);
  assert.equal(moved.updated.length, 21);
  assert.ok(moved.wiring.links.every((l) => l.board === change.board && l.plug === change.prefix));
});
