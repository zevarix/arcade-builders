import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { newDock, newSlot, pinEnclosure } from '../../.build/editor/editor/dock-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import {
  newLink,
  newEncoder,
  newTerminal,
  gpEncoder,
  validateWiring,
  wireLength,
  wiringChecks,
  traceWire,
  wirePanels,
  type WirePanel,
  type Encoder,
  type Link,
} from '../../.build/editor/editor/wire-model.mjs';

function bench(buttons = 1): ArtProject {
  const design = defaultDesign();
  design.parts = design.parts.filter((p) => p.kind === 'button').slice(0, buttons);
  return { version: 1, design, artwork: emptyArtwork() };
}
function wire(panel: WirePanel, board: Encoder, position: number, tag: string, index = 0): Link {
  const terminal = required(board.terminals[position - 1]);
  const t = required(panel.targets.filter((t) => t.kind === terminal.kind)[index]);
  return {
    ...newLink(t),
    board: board.id,
    pin: terminal.id,
    action: terminal.kind === 'signal' ? 'Jump' : '',
    tag,
  };
}
void test('Quote an assigned board once and require every lead and allowance before costing wire', async () => {
  const { project, wiring, signal, ground } = mapped();
  project.wiring = wiring;
  const lines = () => costItems(project, 'controller');
  const stock = () => required(lines().find((row) => row.id === 'wiring:wire'));
  assert.equal(stock().quantity, null);
  assert.equal(lines().filter((row) => row.id.startsWith('wiring:board:')).length, 1);
  assert.ok(!lines().some((row) => row.id === 'electronics:controller'));
  signal.length = 9;
  signal.slack = 3;
  ground.length = 12;
  const prev = costRevision(project);
  assert.equal(stock().quantity, null);
  ground.slack = 0;
  assert.equal(stock().quantity, 2);
  assert.notEqual(costRevision(project), prev);
  project.cabinet = await newCabinet(true);
  assert.ok(!costItems(project, 'cabinet').some((row) => row.id.startsWith('wiring:')));
});
function mapped() {
  const project = bench(),
    panel = required(wirePanels(project)[0]),
    board = gpEncoder();
  const signal = wire(panel, board, 9, 'S1'),
    ground = wire(panel, board, 3, 'G1');
  const wiring = { boards: [board], links: [signal, ground] };
  const messages = () =>
    wiringChecks(wiring, wirePanels(project))
      .map((m) => m.message)
      .join('\n');
  return { project, board, signal, ground, wiring, messages };
}

void test('Pico R3 separates physical numbering and firmware GPIOs with a pinned default source', () => {
  const { board, wiring, messages } = mapped();
  assert.equal(messages(), '');
  assert.deepEqual(validateWiring(wiring), wiring);
  assert.match(board.revision, /R3/);
  assert.match(board.firmware, /9b20e3059fbb/);
  assert.match(
    board.source,
    /\/9b20e3059fbb6e792ffac7ae1678c29fde9b32b7\/configs\/Pico\/BoardConfig.h$/,
  );
  assert.equal(board.terminals.length, 40);
  for (const [i, label, gpio, kind, status] of [
    [1, 'I2C SDA', 'GP0', 'signal', 'reserved'],
    [3, 'GND', '', 'ground', 'available'],
    [4, 'Up', 'GP2', 'signal', 'available'],
    [9, 'B1', 'GP6', 'signal', 'available'],
    [20, 'Turbo LED', 'GP15', 'lighting', 'reserved'],
    [21, 'S1 · Coin', 'GP16', 'signal', 'available'],
    [22, 'S2 · Start', 'GP17', 'signal', 'available'],
    [34, 'LED data', 'GP28', 'lighting', 'available'],
    [40, 'VBUS', '', 'power', 'unavailable'],
  ] as const) {
    const pin = required(board.terminals[i - 1]);
    assert.deepEqual(
      [pin.label, pin.gpio, pin.kind, pin.status],
      [String(i) + ' · ' + label, gpio, kind, status],
    );
  }
});

void test('moves and legends preserve assignments, copies start blank, removals and swaps leave repairable leads', () => {
  const { project, wiring, board, signal, messages } = mapped();
  const part = required(project.design.parts[0]);
  part.x += 1;
  part.label = 'Start';
  const t = required(wirePanels(project)[0]?.targets.find((t) => t.id === signal.target));
  assert.equal(t.x, part.x);
  assert.equal(t.name, 'Start');
  assert.equal(signal.action, 'Jump');
  assert.equal(messages(), '');
  project.design.parts.push({ ...part, id: 'duplicate' });
  assert.match(messages(), /Unconnected/);
  project.design.parts.shift();
  assert.match(messages(), /Control or panel removed/);
  wiring.boards[0] = { ...gpEncoder(), id: board.id };
  assert.match(messages(), /Pin missing/);
  assert.deepEqual(validateWiring(wiring), wiring);
  wiring.boards = [];
  assert.match(messages(), /Encoder removed/);
  assert.deepEqual(validateWiring(wiring), wiring);
});

void test('manual maps retain unknowns, pin conflicts and measured lengths independent of schematic bends', () => {
  const { wiring, board, signal, ground, messages } = mapped();
  const manual = newEncoder();
  assert.deepEqual(validateWiring({ boards: [manual], links: [] }).boards, [manual]);
  wiring.boards.push(manual);
  assert.match(messages(), /board revision/);
  wiring.boards.pop();
  signal.route = [
    { x: 1, y: 8 },
    { x: -1, y: 2 },
  ];
  assert.equal(wireLength(signal), null);
  signal.length = 22;
  assert.equal(wireLength(signal), null);
  signal.slack = 0;
  assert.equal(wireLength(signal), 22);
  signal.slack = 1.5;
  assert.equal(wireLength(signal), 23.5);
  signal.action = '';
  assert.match(messages(), /logical action/);
  ground.pin = signal.pin;
  assert.match(messages(), /Incompatible terminal/);
  assert.match(messages(), /Duplicate pin/);
  for (const status of ['reserved', 'unknown', 'unavailable'] as const) {
    signal.pin = required(board.terminals.find((t) => t.status === status)).id;
    assert.ok(messages().includes('is ' + status));
  }
  board.terminals.push({ ...newTerminal('signal'), label: 'Alternate', gpio: 'GPIO 006' });
  assert.match(messages(), /Duplicate GPIO/);
});

void test('board and lead imports reject malformed data before editing', () => {
  const { wiring, signal, board } = mapped();
  for (const bad of [
    { color: '#000000;border:none' },
    { length: -1 },
    { slack: Infinity },
    { target: 'a b' },
    { route: [{ x: NaN, y: 0 }] },
    { route: Array.from({ length: 49 }, () => ({ x: 0, y: 0 })) },
    { tag: '\n' },
    { plug: 'a'.repeat(121) },
    { extra: true },
  ])
    assert.throws(() => validateWiring({ ...wiring, links: [{ ...signal, ...bad }] }));
  const pin = required(board.terminals[0]);
  for (const bad of [
    { terminals: [pin, pin] },
    { source: 'a'.repeat(513) },
    { terminals: [{ ...pin, status: 'inferred' }] },
    { terminals: Array.from({ length: 129 }, () => newTerminal('signal')) },
  ])
    assert.throws(() => validateWiring({ ...wiring, boards: [{ ...board, ...bad }] }));
  assert.throws(() => validateWiring({ ...wiring, links: [signal, signal] }));
  assert.throws(() => validateWiring({ ...wiring, boards: [board, board] }));
  assert.throws(() =>
    validateWiring({ ...wiring, boards: Array.from({ length: 17 }, () => newEncoder()) }),
  );
  let called = false;
  assert.throws(() =>
    validateWiring({
      boards: [],
      get links() {
        called = true;
        return [];
      },
    }),
  );
  assert.equal(called, false);
});

async function enclosure(fixed: boolean) {
  const design = bench(2).design;
  return current(
    await createEnclosure(
      {
        id: 'test-case',
        label: 'Case',
        datumLabel: 'Rear left',
        mountingMode: fixed ? 'cabinet-mounted' : 'dockable',
        accessStrategy: 'hinged-top',
        body: fixed
          ? { kind: 'cabinet-provided' }
          : {
              kind: 'rectangular',
              width: 18,
              depth: 12,
              rearTop: 3,
              frontTop: 3,
              wallThickness: null,
              baseThickness: null,
              usableInterior: null,
            },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
      },
      design,
    ),
  );
}

void test('detachable copies have independent returns, local ground chains and stable slot identities', async () => {
  const project = bench(),
    cabinet = await newCabinet(true),
    dock = newDock();
  const pin = await pinEnclosure(await enclosure(false));
  dock.sources.push(pin);
  dock.slots.push(newSlot('P1', pin.digest), newSlot('P2', pin.digest));
  const mount = async () => {
    project.cabinet = { ...cabinet, mount: await mountSource(dock, cabinet.shell) };
  };
  await mount();
  const docks = () => wirePanels(project).filter((p) => p.id.startsWith('dock:'));
  const p1 = required(docks()[0]),
    p2 = required(docks()[1]);
  assert.notEqual(p1.id, p2.id);
  assert.equal(p1.targets[0]?.part, p2.targets[0]?.part);
  const left = gpEncoder(),
    right = gpEncoder();
  const s1 = wire(p1, left, 9, '1'),
    g1 = wire(p1, left, 3, '2');
  const s2 = wire(p1, left, 10, '3', 1),
    g2 = { ...wire(p1, left, 3, '4', 1), pin: '', via: g1.id };
  const s3 = wire(p2, right, 9, '5'),
    g3 = wire(p2, right, 3, '6');
  const s4 = wire(p2, right, 10, '7', 1),
    g4 = wire(p2, right, 3, '8', 1);
  const wiring = { boards: [left, right], links: [s1, g1, s2, g2, s3, g3, s4, g4] };
  const messages = () =>
    wiringChecks(wiring, docks())
      .map((m) => m.message)
      .join('\n');
  assert.deepEqual(validateWiring(wiring), wiring);
  assert.equal(messages(), '');
  assert.deepEqual(traceWire(wiring, s2), [s2.id, g2.id, g1.id]);
  assert.deepEqual(traceWire(wiring, s3), [s3.id, g3.id]);
  g2.via = g3.id;
  assert.match(messages(), /crosses encoders/);
  assert.ok(!traceWire(wiring, s2).includes(g3.id));
  g2.via = g1.id;
  left.common = false;
  assert.match(messages(), /common-ground/);
  left.common = true;
  g1.via = g2.id;
  assert.match(messages(), /cycle/);
  assert.deepEqual(traceWire(wiring, s2), [s2.id, g2.id, g1.id]);
  g1.via = '';
  dock.slots.reverse();
  await mount();
  assert.equal(docks()[0]?.id, p2.id);
  assert.equal(messages(), '');
  required(dock.slots[1]).cable = 'disconnected';
  await mount();
  assert.match(messages(), /Unplug before removal/);
  const otherReturn = { ...g1, board: right.id, pin: required(right.terminals[2]).id };
  const crossing = {
    boards: wiring.boards,
    links: [otherReturn, { ...g3, pin: '', via: otherReturn.id }],
  };
  assert.ok(
    wiringChecks(crossing, docks()).some(
      (c) => c.link === g3.id && c.message.includes('Unplugging'),
    ),
  );
  dock.slots.pop();
  await mount();
  assert.match(messages(), /Control or panel removed/);
  assert.ok(!wiringChecks(wiring, docks()).some((c) => c.board === right.id));
});

void test('cabinet wires follow a coin door across faces and stay orphaned after replacement', async () => {
  const project = bench(0);
  const c = await newCabinet(true);
  const coin = examplePart(c, 'coin');
  project.cabinet = { ...c, accessories: [coin] };
  const face = () =>
    required(wirePanels(project).find((p) => p.targets.some((t) => t.part === coin.id)));
  const front = face();
  const board = gpEncoder();
  const secondBoard = gpEncoder();
  const signal = wire(front, board, 9, 'Coin');
  const ground = wire(front, board, 3, 'Return');
  const otherSignal = wire(front, secondBoard, 9, 'Coin B', 1);
  const otherGround = wire(front, secondBoard, 3, 'Return B', 1);
  assert.equal(signal.target, 'parts:' + c.id + ':' + coin.id + ':input');
  assert.equal(ground.target, 'parts:' + c.id + ':' + coin.id + ':ground');
  assert.deepEqual(
    front.targets.map((t) => t.label),
    ['Coin switch 1', 'Coin switch 2', 'Ground 1', 'Ground 2', 'Lighting', 'Power'],
  );
  assert.ok(front.targets.every((t) => t.x === coin.x && t.y === front.targets[0]?.y));
  const previous = validateWiring({ boards: [board], links: [signal, ground] });
  assert.deepEqual(
    wiringChecks(previous, wirePanels(project)).map((i) => i.target),
    [otherSignal.target, otherGround.target],
  );
  const wiring = validateWiring({
    boards: [board, secondBoard],
    links: [signal, ground, otherSignal, otherGround],
  });
  assert.deepEqual(wiringChecks(wiring, wirePanels(project)), []);
  assert.deepEqual(traceWire(wiring, otherSignal), [otherSignal.id, otherGround.id]);
  assert.deepEqual(traceWire(wiring, ground), [ground.id, signal.id]);
  const crossed = {
    ...wiring,
    links: [signal, ground, otherSignal, { ...otherGround, board: board.id, pin: ground.pin }],
  };
  assert.ok(
    wiringChecks(crossed, wirePanels(project)).some(
      (i) => i.link === otherSignal.id && i.message.includes('different encoders'),
    ),
  );
  project.cabinet = { ...c, accessories: [{ ...coin, face: 'right', label: 'P2 coin' }] };
  const side = face();
  assert.notEqual(side.id, front.id);
  assert.deepEqual(
    side.targets.map((t) => t.id),
    front.targets.map((t) => t.id),
  );
  assert.ok(side.targets.every((t) => t.panel === side.id && t.name === 'P2 coin'));
  assert.deepEqual(wiringChecks(wiring, wirePanels(project)), []);
  project.cabinet = { ...c, accessories: [{ ...coin, mechanisms: 1 }] };
  assert.deepEqual(wiringChecks(previous, wirePanels(project)), []);
  assert.deepEqual(
    wiringChecks(wiring, wirePanels(project))
      .filter((i) => i.message.includes('removed'))
      .map((i) => i.link),
    [otherSignal.id, otherGround.id],
  );
  project.cabinet = { ...c, accessories: [{ ...coin, mechanisms: null }] };
  assert.equal(face().targets.filter((t) => t.kind === 'signal').length, 1);
  const unknown = wiringChecks(previous, wirePanels(project));
  assert.equal(unknown.length, 1);
  assert.equal(unknown[0]?.target, signal.target);
  assert.match(unknown[0]?.message ?? '', /mechanism count/);
  project.cabinet = { ...c, accessories: [{ ...coin, mechanisms: 0 }] };
  assert.ok(!wirePanels(project).some((p) => p.targets.some((t) => t.part === coin.id)));
  assert.equal(
    wiringChecks(wiring, wirePanels(project)).filter((i) => i.message.includes('removed')).length,
    4,
  );
  project.cabinet = { ...c, accessories: [{ ...coin, mechanisms: 0, lighting: 'solid' }] };
  assert.deepEqual(
    face()
      .targets.filter((t) => !t.optional)
      .map((t) => t.kind),
    ['ground', 'power'],
  );
  project.cabinet = { ...c, accessories: [examplePart(c, 'coin')] };
  const issues = wiringChecks(wiring, wirePanels(project));
  for (const l of [signal, ground, otherSignal, otherGround])
    assert.ok(issues.some((i) => i.link === l.id && i.message.includes('removed')));
});

void test('fixed decks, snapshots, cabinet faces and light channels retain separate identities', async () => {
  const project = bench();
  const c = await newCabinet(true, project.design);
  const coin = examplePart(c, 'coin'),
    led = examplePart(c, 'led');
  coin.mechanisms = 1;
  led.control = required(project.design.parts[0]).id;
  led.lighting = 'addressed';
  project.cabinet = { ...c, accessories: [coin, led] };
  const panels = wirePanels(project);
  assert.ok(
    panels.some((p) => p.targets.some((t) => t.part === coin.id && t.label === 'Coin switch')),
  );
  const copy = required(panels.find((p) => p.id.startsWith('snapshot:')));
  assert.deepEqual(
    copy.targets.filter((t) => !t.optional).map((t) => t.kind),
    ['signal', 'ground', 'lighting', 'power'],
  );
  assert.notEqual(panels[0]?.targets[0]?.id, copy.targets[0]?.id);
  project.cabinet = {
    ...c,
    source: null,
    mount: await mountSource(await enclosure(true), c.shell),
  };
  const fixed = required(wirePanels(project).find((p) => p.id.startsWith('mount:')));
  assert.equal(fixed.targets.filter((t) => t.kind === 'signal').length, 2);
});
void test('station controls use measured rotation, four direction leads and explicit unknown positions', async () => {
  const project = bench();
  const c = await startCabinet('wide', true);
  project.cabinet = c;
  const station = required(c.players?.stations[0]);
  const q = required(station.controls.find((q) => q.kind === 'stick'));
  station.x = 12;
  station.up = 7;
  station.angle = 90;
  q.x = 2;
  q.up = 1;
  const directions = () =>
    wirePanels(project)
      .flatMap((p) => p.targets)
      .filter((t) => t.part === q.id && t.kind === 'signal');
  assert.deepEqual(
    directions().map((t) => t.label),
    ['Up', 'Down', 'Right', 'Left'],
  );
  assert.equal(directions()[0]?.x, 11);
  assert.equal(directions()[0]?.y, 9);
  q.x = null;
  assert.equal(directions()[0]?.x, null);
  assert.equal(directions()[0]?.y, null);
});
