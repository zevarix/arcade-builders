import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyButtonProfile } from '../../.build/editor/hardware/button-profiles.mjs';
import { applyDeckReference } from '../../.build/editor/hardware/deck-profiles.mjs';
import { createPart, defaultDesign } from '../../.build/editor/model.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  emptyBudget,
  estimate,
  removeLine,
  updateLine,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import {
  emptyArtwork,
  newLayer,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { printLayout } from '../../.build/editor/editor/art-print-layout.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { Geo } from '../../.build/editor/editor/outline-math.mjs';
import { inspectShell, newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { newDock, newSlot, pinEnclosure } from '../../.build/editor/editor/dock-model.mjs';
import { equipmentExample, newModule } from '../../.build/editor/editor/equipment-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { createOscStarter } from '../../.build/editor/editor/osc-layouts.mjs';
import { gpEncoder, newLink, wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import {
  boardDraft,
  boardVolumes,
  type BoardPlacement,
  type BoardProfile,
} from '../../.build/editor/editor/pcb-profile.mjs';
import { component, required } from '../tooling-helpers.mts';

const project = (): ArtProject => ({
  version: 1,
  design: defaultDesign(),
  artwork: emptyArtwork(),
});
const row = (items: CostItem[], id: string) =>
  required(
    items.find((i) => i.id === id),
    id,
  );
const close = (actual: number | null, n: number) =>
  assert.ok(actual !== null && Math.abs(actual - n) < 1e-7);

void test('controller costs use stable part counts, rounded trim and measured stock without promoting assumptions', () => {
  const p = project();
  const original = structuredClone(p);
  const items = costItems(p, 'controller');
  assert.deepEqual(p, original);
  assert.equal(row(items, 'control:button').quantity, 6);
  assert.equal(row(items, 'control:auxiliary').quantity, 2);
  assert.equal(row(items, 'control:stick').quantity, 1);
  assert.match(row(items, 'control:button').source, /b6/);
  assert.equal(row(items, 'stock:controller').unit, 'ft²');
  assert.equal(row(items, 'stock:controller').quantity, 1.5);
  close(row(items, 'trim:controller').quantity, (60 - (8 - 2 * Math.PI) * 0.25) / 12);
  assert.equal(row(items, 'mounts:controller').quantity, null);
  assert.equal(row(items, 'electronics:controller').quantity, null);
  assert.equal(
    items.some((i) => i.category === 'artwork'),
    false,
  );
  assert.deepEqual(costItems(p, 'combined'), items);
  assert.deepEqual(costItems(p, 'cabinet'), []);
  p.design.parts = p.design.parts.filter((part) => part.id !== 'b6');
  required(p.design.parts[0]).mounts = [
    { kind: 'through', diameter: 0.25, offsetX: 0, offsetY: 0 },
  ];
  const changed = costItems(p, 'controller');
  assert.equal(row(changed, 'control:button').quantity, 5);
  assert.equal(row(changed, 'mounts:controller').quantity, 1);
});

void test('unprofiled controls group by both physical dimensions while preserving starter quotes', () => {
  const p = project();
  const budget = emptyBudget();
  const original = estimate(budget, costItems(p, 'controller'), costRevision(p));
  const buttons = required(original.lines.find((line) => line.id === 'control:button'));
  const priced = updateLine(budget, buttons, { price: 3 });
  const custom = required(p.design.parts.find((part) => part.id === 'b1'));
  custom.diameter = 1.2;
  custom.hole = 1;
  Object.assign(required(p.design.parts.find((part) => part.id === 'b2')), {
    diameter: 1.2,
    hole: 1,
  });
  required(p.design.parts.find((part) => part.id === 'b3')).hole = 1;
  const items = costItems(p, 'controller');
  const rows = items.filter((item) => item.id.startsWith('control:button'));
  assert.equal(rows.length, 3);
  assert.equal(row(rows, 'control:button').quantity, 3);
  const small = required(rows.find((item) => item.source.includes('b1')));
  assert.equal(small.quantity, 2);
  assert.match(small.name, /Ø1\.2 in · 1 in bore/);
  const alternate = required(rows.find((item) => item.source.includes('b3')));
  assert.equal(alternate.quantity, 1);
  assert.match(alternate.name, /Ø1\.32 in · 1 in bore/);
  const result = estimate(priced, items, costRevision(p));
  const updated = required(result.lines.find((line) => line.id === 'control:button'));
  assert.deepEqual([updated.price, updated.value, updated.stale], [3, 9, true]);
  assert.equal(required(result.lines.find((line) => line.id === small.id)).price, null);
  p.design.parts.reverse();
  assert.deepEqual(row(costItems(p, 'controller'), small.id), small);
  p.design.version = 12;
  custom.hole = null;
  const separate = required(costItems(p, 'controller').find((item) => item.source.includes('b1')));
  assert.notEqual(separate.id, small.id);
  assert.match(separate.name, /bore unspecified/);
});

void test('custom profiled controls keep exact sizes and their own recoverable quotes', () => {
  const p = project();
  const id = 'control:button:il-a0201';
  for (const key of ['b1', 'b2', 'b3']) p.design = applyButtonProfile(p.design, key, 'il-a0201');
  const lines = (budget: ReturnType<typeof emptyBudget>) =>
    estimate(budget, costItems(p, 'controller'), costRevision(p)).lines;
  const budget = emptyBudget();
  const original = required(lines(budget).find((l) => l.id === id));
  assert.equal(original.quantity, 3);
  const quoted = updateLine(budget, original, { price: 4 });
  const first = component(p.design, 'b1');
  const second = component(p.design, 'b2');
  const stock = structuredClone(p.design);
  const diameter = first.diameter;
  first.diameter = Number(diameter.toFixed(4));
  assert.equal(required(lines(quoted).find((l) => l.id === id)).stale, false);
  first.diameter = second.diameter = 1.4;
  const split = lines(quoted);
  const standard = required(split.find((l) => l.id === id));
  assert.deepEqual(
    [standard.quantity, standard.price, standard.value, standard.stale],
    [1, 4, 4, true],
  );
  const custom = required(
    split.find((l) => l.category === 'controls' && l.source.includes('/ b1')),
  );
  assert.match(custom.name, /Custom dimensions.*Ø1\.4 in/);
  assert.deepEqual([custom.quantity, custom.price, custom.value], [2, null, null]);
  const priced = updateLine(quoted, custom, { price: 6 });
  second.diameter = 1.400001;
  const precise = lines(priced);
  assert.equal(required(precise.find((l) => l.id === custom.id)).value, 6);
  assert.equal(
    required(precise.find((l) => l.category === 'controls' && l.source.includes('/ b2'))).price,
    null,
  );
  second.diameter = first.diameter;
  second.hole = 1;
  const measured = lines(priced);
  assert.match(
    required(measured.find((l) => l.category === 'controls' && l.source.includes('/ b2'))).name,
    /1 in bore/,
  );
  component(p.design, 'b3').diameter = 1.4;
  assert.equal(required(lines(priced).find((l) => l.id === id)).orphan, true);
  p.design = stock;
  const reset = lines(priced);
  const restored = required(reset.find((l) => l.id === id));
  assert.deepEqual([restored.price, restored.value, restored.stale], [4, 12, false]);
  assert.equal(required(reset.find((l) => l.id === custom.id)).orphan, true);
});

void test('deck options use documented dimensions while undocumented openings retain their profile', () => {
  const p = project();
  p.design = applyDeckReference(
    {
      ...p.design,
      version: 2,
      parts: [createPart('trackball', 'ball', 5, 6), createPart('spinner', 'dial', 13, 6)],
    },
    'ball',
    'ultimarc-u-trak',
    'without-trim-mm',
  );
  p.design = applyDeckReference(p.design, 'dial', 'ultimarc-spintrak', 'large');
  const items = () => costItems(p, 'controller').filter((i) => i.category === 'controls');
  const ball = 'control:trackball:ultimarc-u-trak:without-trim-mm';
  const dial = 'control:spinner:ultimarc-spintrak:large';
  assert.equal(row(items(), ball).quantity, 1);
  component(p.design, 'ball').hole = 2;
  assert.equal(
    items().some((i) => i.id === ball),
    false,
  );
  assert.match(
    required(items().find((i) => i.source.includes('/ ball'))).name,
    /Custom dimensions.*2 in bore/,
  );
  component(p.design, 'dial').hole = 0.35;
  assert.equal(row(items(), dial).quantity, 1);
  component(p.design, 'dial').diameter = 2;
  assert.equal(
    items().some((i) => i.id === dial),
    false,
  );
});

void test('substituting a part outside a long source excerpt marks a saved price stale', () => {
  const p = project();
  const button = required(p.design.parts.find((part) => part.id === 'b1'));
  p.design.parts = Array.from({ length: 60 }, (_, i) => ({
    ...button,
    id: 'button-' + String(i).padStart(2, '0') + '-x'.repeat(23),
  }));
  const budget = emptyBudget();
  const original = estimate(budget, costItems(p, 'controller'), costRevision(p));
  const line = required(original.lines.find((i) => i.id === 'control:button'));
  assert.ok(line.source.length <= 2048);
  const priced = updateLine(budget, line, { price: 3 });
  required(p.design.parts.at(-1)).id = 'replacement';
  const result = estimate(priced, costItems(p, 'controller'), costRevision(p));
  const next = required(result.lines.find((i) => i.id === line.id));
  assert.equal(next.quantity, line.quantity);
  assert.notEqual(next.source, line.source);
  assert.equal(next.stale, true);
});

void test('including board switches in a kit quote excludes the separate switch purchases', () => {
  const p = project();
  p.design = createOscStarter('flatbox-rev5');
  const items = costItems(p, 'controller');
  const revision = costRevision(p);
  let budget = emptyBudget();
  const original = estimate(budget, items, revision);
  const board = required(original.lines.find((line) => line.category === 'electronics'));
  budget = updateLine(budget, board, { price: 40 });
  const switches = original.lines.filter((line) => line.category === 'controls');
  assert.equal(
    switches.reduce((n, line) => n + (line.quantity ?? 0), 0),
    p.design.parts.length,
  );
  for (const line of switches) budget = updateLine(budget, line, { price: 1 });
  const separate = estimate(budget, items, revision);
  assert.equal(separate.cash, 40 + p.design.parts.length);
  for (const line of separate.lines.filter((l) => l.category === 'controls'))
    budget = removeLine(budget, line);
  const kit = estimate(budget, items, revision);
  assert.equal(kit.cash, 40);
  assert.equal(kit.value, 40);
  assert.equal(kit.lines.filter((l) => l.category === 'electronics').length, 1);
});

void test('geometry revisions survive replay, ignore appearance and quotes and track drilling or shell changes', async () => {
  const p = project();
  p.cabinet = await newCabinet(true);
  const revision = costRevision(p);
  p.design.title = 'New name';
  p.design.panel.color = '#334455';
  p.budget = { ...emptyBudget(), shipping: 20 };
  p.artwork.layers.push(newLayer('color', artFaces(p.design, p.cabinet)));
  assert.equal(costRevision(p), revision);
  assert.equal(costRevision(await validateProject(JSON.parse(JSON.stringify(p)))), revision);
  required(p.design.parts[0]).x += 1;
  const moved = costRevision(p);
  assert.notEqual(moved, revision);
  p.cabinet = { ...p.cabinet, shell: { ...p.cabinet.shell, width: 42 } };
  const resized = costRevision(p);
  assert.notEqual(resized, moved);
  p.design.parts.pop();
  assert.notEqual(costRevision(p), resized);
});

void test('upright estimates use pitched lengths, equipment and explicit unknowns for missing measurements', async () => {
  const p = project();
  p.cabinet = await newCabinet(false);
  const blank = costItems(p, 'cabinet');
  assert.equal(row(blank, 'stock:left').quantity, null);
  assert.equal(row(blank, 'stock:deck').quantity, null);
  assert.equal(row(blank, 'finish:shell').quantity, null);
  assert.equal(row(blank, 'trim:sides').quantity, null);
  const equipment = equipmentExample();
  const fan = newModule('fan'),
    filter = newModule('filter');
  equipment.modules.push(fan, filter);
  p.cabinet = { ...(await newCabinet(true)), schemaVersion: 4, equipment };
  const shell = costItems(p, 'cabinet');
  assert.ok(!shell.some((i) => i.category === 'controls'));
  assert.equal(row(shell, 'stock:display').quantity, (36 * 23) / 144);
  assert.equal(row(shell, 'stock:marquee').quantity, (35 * 6.5) / 144);
  close(row(shell, 'stock:deck').quantity, (37 * Math.hypot(12, 1.5)) / 144);
  close(row(shell, 'stock:left').quantity, (28 * 72) / 144);
  assert.equal(row(shell, 'display:main').quantity, 1);
  assert.equal(row(shell, 'module:' + fan.id).category, 'electronics');
  assert.equal(row(shell, 'module:' + filter.id).category, 'accessories');
  assert.equal(row(costItems(p, 'combined'), 'control:button').quantity, 6);
  required(equipment.marquee).mode = 'screen';
  const screen = costItems(p, 'cabinet');
  assert.equal(row(screen, 'display:marquee').quantity, 1);
  assert.equal(
    screen.some((i) => i.id === 'stock:marquee'),
    false,
  );
});

void test('a cabinet snapshot or fixed deck replaces the loose assembly in Combined', async () => {
  const p = project();
  const pinned = defaultDesign();
  pinned.panel.width = 21;
  p.cabinet = await newCabinet(true, pinned);
  assert.equal(row(costItems(p, 'combined'), 'stock:controller').quantity, (21 * 12) / 144);
  assert.equal(row(costItems(p, 'controller'), 'stock:controller').quantity, (18 * 12) / 144);
  const board = createOscStarter('flatbox-rev5');
  const enclosure = await current(
    await createEnclosure(
      {
        id: 'fixed',
        label: 'Board',
        datumLabel: 'Rear corner',
        mountingMode: 'cabinet-mounted',
        accessStrategy: 'hinged-top',
        body: { kind: 'cabinet-provided' },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3 },
      },
      board,
    ),
  );
  const c = await newCabinet(true);
  p.cabinet = { ...c, schemaVersion: 2, mount: await mountSource(enclosure, c.shell) };
  const mounted = costItems(p, 'combined');
  assert.equal(mounted.filter((i) => i.category === 'electronics').length, 1);
  assert.equal(required(mounted.find((i) => i.category === 'electronics')).quantity, 1);
  assert.equal(
    mounted.filter((i) => i.category === 'controls').reduce((n, i) => n + (i.quantity ?? 0), 0),
    board.parts.length,
  );
  assert.equal(
    mounted.some((i) => i.id === 'control:stick'),
    false,
  );
});

async function portable(design: ArtProject['design'], id: string) {
  const enclosure = await current(
    await createEnclosure(
      {
        id,
        label: 'Stick',
        datumLabel: 'Rear corner',
        mountingMode: 'dockable',
        accessStrategy: 'removable-top',
        body: {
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
  return pinEnclosure(enclosure);
}

void test('a two-slot dock using one pin counts two stations and only one receiver', async () => {
  const p = project(),
    c = await newCabinet(true);
  const source = await portable(p.design, 'portable');
  const a = newSlot('One', source.digest),
    b = newSlot('Two', source.digest);
  b.at.x = 18.5;
  const dock = { ...newDock(), sources: [source], slots: [a, b] };
  p.cabinet = { ...c, schemaVersion: 2, mount: await mountSource(dock, c.shell) };
  const rows = costItems(p, 'combined');
  assert.equal(new Set(rows.map((i) => i.id)).size, rows.length);
  assert.equal(row(rows, 'control:button').quantity, 12);
  assert.equal(row(rows, 'control:stick').quantity, 2);
  assert.equal(row(rows, 'dock:receiver').quantity, 1);
  assert.equal(row(rows, 'walls:controller-' + a.id).quantity, 180 / 144);
  assert.equal(row(rows, 'base:controller-' + b.id).quantity, 216 / 144);
  assert.equal(
    rows.some((i) => i.id === 'stock:controller'),
    false,
  );
  const shell = costItems(p, 'cabinet');
  assert.equal(
    shell.some((i) => i.category === 'controls'),
    false,
  );
  assert.equal(row(shell, 'dock:receiver').quantity, 1);
});

void test('wiring replaces only mapped station allowances and keeps distinct physical references', async () => {
  const p = project(),
    c = await newCabinet(true);
  const source = await portable(p.design, 'portable'),
    pcb = await portable(createOscStarter('flatbox-rev5'), 'board');
  const a = newSlot('One', source.digest),
    b = newSlot('Two', source.digest),
    d = newSlot('Three', pcb.digest);
  const dock = { ...newDock(), sources: [source, pcb], slots: [a, b, d] };
  p.cabinet = { ...c, mount: await mountSource(dock, c.shell) };
  const panels = wirePanels(p);
  const board = gpEncoder(),
    other = gpEncoder();
  const lead = (index: number, encoder = board, pin = 8) => ({
    ...newLink(required(panels[index]?.targets[0])),
    board: encoder.id,
    pin: required(encoder.terminals[pin]).id,
    length: 12,
    slack: 0,
  });
  p.wiring = { boards: [board, other], links: [lead(1), lead(3, other)] };
  const first = costItems(p, 'combined');
  assert.equal(row(first, 'wiring:wire').quantity, 2);
  assert.equal(row(first, 'wiring:board:' + board.id).quantity, 1);
  assert.ok(!first.some((r) => r.id === 'wiring:board:' + other.id));
  assert.ok(!first.some((r) => r.id === 'electronics:controller-' + a.id));
  assert.equal(row(first, 'electronics:controller-' + b.id).quantity, null);
  assert.equal(required(first.find((r) => r.id.startsWith('board:'))).quantity, 1);
  for (const scope of ['cabinet', 'controller'] as const)
    assert.ok(!costItems(p, scope).some((r) => r.id.startsWith('wiring:')));
  p.wiring.links.push(lead(2, board, 9));
  const shared = costItems(p, 'combined');
  assert.equal(shared.filter((r) => r.id.startsWith('wiring:board:')).length, 1);
  assert.ok(!shared.some((r) => r.id.startsWith('electronics:controller-')));
  assert.equal(row(shared, 'wiring:wire').quantity, 3);
});

void test('installed PCB instances keep distinct quotes across wiring and profile changes', async () => {
  const p = project(),
    c = await newCabinet(true);
  const { enclosure } = await portable(p.design, 'installed');
  const slot = newSlot('One', '');
  const dock = newDock();
  async function mount(profile: BoardProfile, label = 'Player') {
    const boards: BoardPlacement[] = [
      { id: 'first', label, profile, x: 2, y: 2, z: 1, turn: '0', ...boardDraft(profile) },
      {
        id: 'second',
        label: 'Aux',
        profile: 'basic-54',
        x: 8,
        y: 2,
        z: 1,
        turn: '0',
        ...boardDraft('basic-54'),
      },
    ];
    const source = await pinEnclosure({
      ...enclosure,
      measurements: {
        ...enclosure.measurements,
        installation: {
          enclosureId: enclosure.id,
          sourceSha256: enclosure.source.sha256,
          datumLabel: enclosure.datumLabel,
          allowance: null,
          boards,
          volumes: boards.flatMap(boardVolumes),
          supports: [],
        },
      },
    });
    p.cabinet = {
      ...c,
      schemaVersion: 2,
      mount: await mountSource(
        { ...dock, sources: [source], slots: [{ ...slot, digest: source.digest }] },
        c.shell,
      ),
    };
  }
  await mount('advanced-53-c');
  const prefix = 'pcb:controller-' + slot.id + ':';
  const initial = costItems(p, 'combined');
  assert.ok(!initial.some((r) => r.id === 'electronics:controller-' + slot.id));
  assert.equal(row(initial, prefix + 'first').quantity, 1);
  const encoder = gpEncoder(),
    target = required(wirePanels(p)[1]?.targets[0]);
  p.wiring = {
    boards: [encoder],
    links: [{ ...newLink(target), board: encoder.id, pin: required(encoder.terminals[8]).id }],
  };
  const wired = costItems(p, 'combined');
  assert.equal(row(wired, 'wiring:board:' + encoder.id).quantity, 1);
  const first = row(wired, prefix + 'first');
  assert.equal(first.quantity, 1);
  assert.equal(row(wired, prefix + 'second').quantity, 1);
  assert.match(first.source, /Player.*Advanced 5\.3E.*USB-C/);
  assert.match(required(first.hint), /remove any duplicate/);
  const budget = emptyBudget();
  const quote = required(
    estimate(budget, wired, costRevision(p)).lines.find((line) => line.id === first.id),
  );
  const priced = updateLine(budget, quote, { price: 12 });
  await mount('advanced-53-b');
  const swapped = costItems(p, 'combined');
  assert.match(row(swapped, first.id).source, /Player.*USB-B/);
  assert.notEqual(row(swapped, first.id).source, first.source);
  assert.ok(
    required(estimate(priced, swapped, costRevision(p)).lines.find((line) => line.id === first.id))
      .stale,
  );
  await mount('advanced-53-c', 'Replacement');
  assert.notEqual(row(costItems(p, 'combined'), first.id).source, first.source);
});

void test('cabinet accessory wiring keeps the loose controller allowance', async () => {
  const p = project(),
    c = await newCabinet(true);
  p.cabinet = { ...c, accessories: [examplePart(c, 'coin')] };
  const target = required(wirePanels(p).find((panel) => panel.id.startsWith('parts:'))?.targets[0]);
  const board = gpEncoder();
  p.wiring = {
    boards: [board],
    links: [{ ...newLink(target), board: board.id, pin: required(board.terminals[8]).id }],
  };
  const combined = costItems(p, 'combined');
  assert.equal(row(combined, 'electronics:controller').quantity, null);
  assert.equal(row(combined, 'wiring:board:' + board.id).quantity, 1);
  assert.equal(row(costItems(p, 'cabinet'), 'wiring:wire').quantity, null);
  assert.ok(!costItems(p, 'controller').some((r) => r.id.startsWith('wiring:')));
});

void test('Combined keeps loose controller printing separate until the panel joins the cabinet', async () => {
  const p = project();
  const panel = artFaces(p.design);
  p.artwork.layers.push(newLayer('pattern', panel));
  const controller = row(costItems(p, 'controller'), 'artwork:controller:roll');
  assert.equal(controller.quantity, printLayout(panel, p.artwork.print).quantities.rollLengthIn);
  p.cabinet = await newCabinet(true);
  const loose = costItems(p, 'combined').filter((i) => i.category === 'artwork');
  assert.deepEqual(loose, [controller]);
  assert.ok(!costItems(p, 'cabinet').some((i) => i.category === 'artwork'));
  const shell = artFaces(p.design, p.cabinet);
  p.artwork.layers.push(newLayer('color', shell));
  const both = costItems(p, 'combined').filter((i) => i.category === 'artwork');
  assert.equal(both.length, 2);
  assert.deepEqual(row(both, controller.id), controller);
  assert.equal(
    row(both, 'artwork:roll').quantity,
    printLayout(shell, p.artwork.print).quantities.rollLengthIn,
  );
  p.cabinet = await newCabinet(true, p.design);
  const joined = costItems(p, 'combined').filter((i) => i.category === 'artwork');
  assert.equal(joined.length, 1);
  assert.equal(
    row(joined, 'artwork:roll').quantity,
    printLayout(artFaces(p.design, p.cabinet), p.artwork.print).quantities.rollLengthIn,
  );
});

void test('print lines use the complete Artwork stock layout once and keep undersized stock unresolved', async () => {
  const p = project();
  p.cabinet = await newCabinet(true);
  const faces = artFaces(p.design, p.cabinet);
  p.artwork.layers.push(newLayer('pattern', faces), newLayer('text', [required(faces[0])]));
  const settings = p.artwork.print;
  const roll = printLayout(faces, settings).quantities;
  const items = costItems(p, 'combined');
  assert.equal(row(items, 'artwork:roll').quantity, roll.rollLengthIn);
  assert.equal(items.filter((i) => i.category === 'artwork').length, 1);
  settings.mode = 'sheet';
  assert.equal(
    row(costItems(p, 'combined'), 'artwork:sheets').quantity,
    printLayout(faces, settings).quantities.sheetCount,
  );
  settings.width = 1;
  const broken = row(costItems(p, 'combined'), 'artwork:sheets');
  assert.equal(broken.quantity, null);
  assert.ok(broken.hint);
});

void test('Custom player blanks, shaped finish and independent ledges are counted once', async () => {
  for (const id of ['modern-32', 'opposed', 'dock-32', 'bare']) {
    const c =
      id === 'bare'
        ? await newCabinet(true)
        : await buildLegend(required(legends.find((l) => l.id === id)));
    const p = project();
    p.cabinet = c;
    const rev = costRevision(p);
    const g = required(cabinetGeometry(c));
    g.top = [
      { x: -27, y: 0 },
      { x: 26, y: 0, o: [4, 0] },
      { x: 26, y: 13, i: [4, 0] },
      { x: -25, y: 13 },
    ];
    g.thickness = 0.625;
    g.box = [
      { x: -24, y: 0 },
      { x: 22, y: 0 },
      { x: 19, y: 10 },
      { x: -20, y: 10 },
    ];
    p.cabinet = geometryChange(c, g);
    assert.notEqual(costRevision(p), rev);
    const items = costItems(p, 'cabinet');
    const station = row(items, c.players ? 'stock:station' : 'stock:controller-top');
    close(station.quantity, (56 * 13) / 144);
    assert.match(station.source, /56 × 13 × 0.625 in/);
    const bottom = row(items, 'stock:controller-bottom');
    close(bottom.quantity, (46 * 10) / 144);
    assert.match(bottom.source, /46 × 10 × \? in/);
    assert.equal(
      items.filter((r) => r.id === 'stock:station' || r.id === 'stock:controller-top').length,
      1,
    );
    if (c.mount || c.players?.mode === 'removable') {
      const { inside, length } = inspectShell(c.shell);
      close(row(items, 'stock:deck').quantity, (required(inside) * required(length)) / 144);
    } else assert.ok(!items.some((r) => r.id === 'stock:deck'));
    const net = required(row(items, 'finish:shell').quantity);
    const rect = structuredClone(g);
    rect.top = [
      { x: -27, y: 0 },
      { x: 29, y: 0 },
      { x: 29, y: 13 },
      { x: -27, y: 13 },
    ];
    rect.box = [
      { x: -24, y: 0 },
      { x: 22, y: 0 },
      { x: 22, y: 10 },
      { x: -24, y: 10 },
    ];
    p.cabinet = geometryChange(c, rect);
    const full = costItems(p, 'cabinet');
    close(
      required(row(full, 'finish:shell').quantity) - net,
      (56 * 13 + 46 * 10 - Geo.area(g.box) - Geo.area(g.top)) / 144,
    );
  }
});

void test('Custom side masks use paired rectangular stock, shaped coverage and actual edge length', async () => {
  const p = project();
  const c = await newCabinet(true);
  const g = required(cabinetGeometry(c));
  g.side = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 66 },
    { x: 27, y: 70 },
    { x: 0, y: 70 },
  ];
  p.cabinet = geometryChange(c, g);
  const items = costItems(p, 'cabinet');
  for (const side of ['left', 'right'])
    close(row(items, 'stock:' + side).quantity, (30 * 70) / 144);
  close(row(items, 'trim:sides').quantity, (2 * (30 + 66 + 5 + 27 + 70)) / 12);
  g.side = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 70 },
    { x: 0, y: 70 },
  ];
  p.cabinet = geometryChange(c, g);
  const full = costItems(p, 'cabinet');
  close(
    required(row(full, 'finish:shell').quantity) - required(row(items, 'finish:shell').quantity),
    (2 * 6) / 144,
  );
});
