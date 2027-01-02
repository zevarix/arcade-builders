import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork, validateProject } from '../../.build/editor/editor/art-model.mjs';
import {
  createCatalogEncoder,
  inspectEncoderTerminals,
} from '../../.build/editor/editor/encoder-profiles.mjs';
import { proposeCatalogWiring } from '../../.build/editor/editor/harness-reconcile.mjs';
import { harnessPlan, wireHarness } from '../../.build/editor/editor/wire-harness.mjs';
import {
  validateWiring,
  wirePanels,
  wiringChecks,
  type Encoder,
  type Link,
} from '../../.build/editor/editor/wire-model.mjs';
import { wireCsv } from '../../.build/editor/editor/wire-output.mjs';
import { required } from '../tooling-helpers.mts';

// Minimal saved v1 board from before the J9 and J4 correction. The old
// auxiliary GPIO text also looks valid under the new, incompatible pinout.
function legacyBoard(): Encoder {
  return {
    ...createCatalogEncoder('brook-gen5-full', { id: 'p1' }),
    order: 'J20 odd pins on left, even pins on right',
    terminals: [
      {
        id: 'j-20pin-20',
        gpio: 'J20-20',
        label: 'J20-20 · Up',
        kind: 'signal',
        status: 'available',
      },
      { id: 'j-20pin-3', gpio: 'J20-3', label: 'J20-3 · GND', kind: 'ground', status: 'available' },
      { id: 'j-4pin-aux-4', gpio: 'J4-4', label: 'J4-4 · L3', kind: 'signal', status: 'available' },
    ],
  };
}

function lead(id: string, target: string, pin: string, action: string): Link {
  return {
    id,
    target: 'controller:' + target,
    board: 'p1',
    pin,
    via: '',
    action,
    auto: true,
    tag: id,
    color: '#2467bb',
    plug: 'P1',
    route: [],
    length: 8,
    slack: 1,
  };
}

void test('saved Brook headers stay on hold through import, printing and a new harness preview', async () => {
  const old = legacyBoard();
  const sibling = createCatalogEncoder('brook-gen5-full', { id: 'p2' });
  const links = [
    { ...lead('up', 'stick:up', 'j-20pin-20', 'Up'), installed: 'abcdef12' },
    lead('aux', 'b1:input', 'j-4pin-aux-4', 'L3'),
    lead('return', 'stick:ground', 'j-20pin-3', ''),
    { ...lead('chain', 'b1:ground', '', ''), via: 'return' },
  ];
  const project = await validateProject({
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    wiring: { boards: [old, sibling], links },
  });
  const wiring = required(project.wiring);
  const board = required(wiring.boards[0]);
  const panels = wirePanels(project);
  assert.deepEqual(wiring.links, links);
  assert.deepEqual(wiring.boards[1], sibling);
  assert.deepEqual(validateWiring(wiring), wiring);
  assert.match(board.order, /HOLD/);
  assert.ok(board.terminals.every((p) => p.status === 'unavailable' && p.gpio === ''));
  assert.equal(required(old.terminals[0]).status, 'available');
  const inspection = inspectEncoderTerminals(board, 'front', links);
  assert.equal(inspection.hasVerifiedPinout, false);
  assert.ok(inspection.rows.every((row) => !row.autoAssignable));
  const checks = wiringChecks(wiring, panels);
  for (const id of ['up', 'aux', 'return']) {
    assert.ok(
      checks.some((c) => c.link === id && c.level === 'conflict' && c.message.includes('HOLD')),
    );
  }
  const plan = harnessPlan(wiring, panels);
  assert.equal(plan.pairs.length, links.length);
  assert.ok(plan.pairs.every((pair) => pair.holds.length > 0));
  assert.equal(plan.count, 0);
  const labels = wireHarness(wiring, panels);
  assert.match(labels, /HOLD · Connection/);
  const csv = wireCsv(wiring, panels);
  assert.match(csv, /HOLD/);
  assert.doesNotMatch(labels + csv, /J20-20|J4-4 · L3/);

  const before = structuredClone(wiring);
  const proposal = proposeCatalogWiring(project, [
    {
      groupId: 'controller',
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.deepEqual(new Set(proposal.preservedLocked), new Set(links));
  assert.ok(proposal.nextWiring.boards[0]?.terminals.some((t) => t.id === 'j9-1'));
  assert.ok(proposal.holds.some((message) => message.includes('Locked lead up')));
  assert.deepEqual(proposal.nextWiring.boards[1], sibling);
  assert.deepEqual(project.wiring, before);
});

void test('legacy detection works without metadata and leaves manual encoders and current profiles intact', () => {
  const old = legacyBoard();
  delete old.meta;
  const manual = { ...old, id: 'manual', revision: 'custom', source: 'user drawing' };
  const corrected = createCatalogEncoder('brook-gen5-full', { id: 'corrected' });
  const { boards } = validateWiring({ boards: [old, manual, corrected], links: [] });
  assert.match(required(boards[0]).order, /HOLD/);
  assert.deepEqual(boards[1], manual);
  assert.deepEqual(boards[2], corrected);
});

void test('saved and edited Brook pin records cannot turn a rail into a return or a switch', async () => {
  const board = createCatalogEncoder('brook-gen5-full', { id: 'p1' });
  const at = (id: string) => required(board.terminals.find((t) => t.id === id));
  for (const t of board.terminals) {
    if (t.kind === 'ground') t.status = 'unavailable';
  }
  Object.assign(at('j9-19'), { label: 'GND', kind: 'ground', status: 'available' });
  Object.assign(at('j9-20'), { label: 'Up', kind: 'signal', status: 'available' });
  Object.assign(at('j4-4'), { label: 'L3', kind: 'signal', status: 'available' });
  at('j9-2').gpio = 'J9-20';
  at('j9-3').label = 'Right · J9-19';
  board.terminals.push({
    id: 'alias',
    gpio: 'J9-19',
    label: 'Return',
    kind: 'ground',
    status: 'available',
  });
  const links = [
    lead('up', 'stick:up', 'j9-20', 'Up'),
    lead('down', 'stick:down', 'j9-2', 'Down'),
    lead('right', 'stick:right', 'j9-3', 'Right'),
    lead('return', 'stick:ground', 'j9-19', ''),
    lead('aux', 'b1:input', 'j4-4', 'L3'),
    lead('alias', 'b1:ground', 'alias', ''),
  ];
  const project = await validateProject({
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    wiring: { boards: [board], links },
  });
  const wiring = required(project.wiring);
  const saved = required(wiring.boards[0]);
  const panels = wirePanels(project);
  assert.deepEqual(wiring.links, links);
  assert.deepEqual(validateWiring(wiring), wiring);
  for (const id of ['j9-19', 'j9-20']) {
    const pin = required(saved.terminals.find((t) => t.id === id));
    assert.equal(pin.kind, 'power');
    assert.equal(pin.status, 'reserved');
    assert.match(pin.label, /VCC/);
  }
  const problems = wiringChecks(wiring, panels);
  for (const link of links) {
    assert.ok(problems.some((c) => c.link === link.id && c.level === 'conflict'));
  }
  assert.equal(harnessPlan(wiring, panels).count, 0);
  const preview = proposeCatalogWiring({ ...project, wiring: { boards: [saved], links: [] } }, [
    {
      groupId: 'controller',
      profileId: 'brook-gen5-full',
      boardId: 'p1',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.ok(!preview.nextWiring.links.some((l) => links.some((old) => old.pin === l.pin)));
});
