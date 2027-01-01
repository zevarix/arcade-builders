import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import {
  bindSlot,
  pinEnclosure,
  sourceOf,
  serializeDock,
  parseDock,
} from '../../.build/editor/editor/dock-model.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { headerCenter, plugSpace } from '../../.build/editor/editor/pcb-bench.mjs';
import {
  boardDraft,
  boardLimits,
  boardRoutes,
  boardSockets,
  boardVolumes,
  mountingCenters,
  profiles,
  picoRows,
  readBoards,
  turns,
  type BoardPlacement,
} from '../../.build/editor/editor/pcb-profile.mjs';
import { cabinetCodec, newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { emptyEquipment } from '../../.build/editor/editor/equipment-model.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { cabinetPlan } from '../../.build/editor/editor/sheet-plan.mjs';

const variants = ['pico-r3', 'pico-h'] as const;
const inch = (mm: number) => mm / 25.4;
const mm = (inches: number) => Number((inches * 25.4).toFixed(4));
function placement(
  profile: (typeof variants)[number],
  turn: BoardPlacement['turn'] = '0',
): BoardPlacement {
  return {
    ...boardDraft(profile),
    profile,
    turn,
    id: profile,
    label: profile === 'pico-h' ? 'P2' : 'P1',
    x: inch(40),
    y: inch(50),
    z: inch(20),
  };
}

void test('Rev3 and Pico H use the four mounting holes, both pin rows and a single rear Micro-B axis at all four turns', () => {
  // Raspberry Pi Pico datasheet RP-008307-DS-3, Figures 3 and 4.
  const expected = {
    '0': {
      holes: [
        [44.8, 52],
        [56.2, 52],
        [56.2, 99],
        [44.8, 99],
      ],
      port: ['rear', 50.5, 50],
      pins: ['x', 41.61, 59.39, 'front'],
    },
    '90': {
      holes: [
        [89, 54.8],
        [89, 66.2],
        [42, 66.2],
        [42, 54.8],
      ],
      port: ['right', 91, 60.5],
      pins: ['y', 51.61, 69.39, 'left'],
    },
    '180': {
      holes: [
        [56.2, 99],
        [44.8, 99],
        [44.8, 52],
        [56.2, 52],
      ],
      port: ['front', 50.5, 101],
      pins: ['x', 59.39, 41.61, 'rear'],
    },
    '270': {
      holes: [
        [42, 66.2],
        [42, 54.8],
        [89, 54.8],
        [89, 66.2],
      ],
      port: ['left', 40, 60.5],
      pins: ['y', 69.39, 51.61, 'right'],
    },
  };
  for (const profile of variants) {
    const { width, depth, bore } = profiles[profile];
    assert.deepEqual([mm(width), mm(depth), mm(bore)], [21, 51, 2.1]);
    for (const turn of turns) {
      const board = placement(profile, turn);
      const e = expected[turn];
      assert.deepEqual(
        mountingCenters(board).map(({ x, y }) => [mm(x), mm(y)]),
        e.holes,
      );
      assert.deepEqual(
        boardSockets(board).map(({ type, side, x, y }) => [type, side, mm(x), mm(y)]),
        [['Micro-B', ...e.port]],
      );
      const rows = required(picoRows(board));
      assert.deepEqual([rows.axis, mm(rows.first), mm(rows.last), rows.debug], e.pins);
      assert.equal(headerCenter(board), null);
      assert.equal(plugSpace(board, 1, 1), null);
      assert.deepEqual(boardRoutes(board), [
        { edge: 'rear', port: 'USB Micro-B', face: e.port[0], plug: null, bend: null },
      ]);
      assert.ok(boardVolumes(board).every((v) => v.state === 'unknown'));
    }
  }
  assert.equal(picoRows({ ...placement('pico-h'), profile: 'mini-70' }), null);
});

void test('A bare reference leaves fitted heights, overhangs and service paths unknown and rejects contradictory imported measurements', () => {
  for (const profile of variants) {
    const board = placement(profile, '90');
    assert.ok(Object.values(boardDraft(profile)).every((v) => v === null));
    assert.deepEqual(readBoards([board]), [board]);
    assert.equal(mm(required(boardLimits(board).get('pcb-' + board.id + '-body')?.top)), 21);
    for (const change of [
      { passPlug: inch(1) },
      { passBend: inch(1) },
      { rise: inch(0.8) },
      { rear: 0 },
      { profile: 'pico-w' },
      { profile: 'pico-2' },
      { header: 1 },
    ])
      assert.throws(() => readBoards([{ ...board, ...change }]));
    const partial = { ...board, plug: inch(17), bend: inch(15) };
    assert.equal(
      mm(required(boardLimits(partial).get('pcb-' + board.id + '-rearbend')?.right)),
      123,
    );
    assert.ok(boardVolumes(partial).every((v) => v.state === 'unknown'));
  }
  assert.throws(() => readBoards([{ ...placement('pico-h'), drop: 0 }]), /pins project/);
  const flush = { ...placement('pico-r3'), drop: 0 };
  assert.deepEqual(readBoards([flush]), [flush]);
});

void test('Measured Pico H reserves four posts, a plug, bend and lift. A short standoff flags only its own board', async () => {
  const p1 = placement('pico-r3');
  const p2 = {
    ...placement('pico-h', '90'),
    x: inch(120),
    rise: inch(6),
    drop: inch(9),
    left: 0,
    right: 0,
    front: inch(1),
    rear: inch(1.5),
    postHeight: inch(8),
    postWidth: inch(3.5),
    plug: inch(17),
    bend: inch(15),
    lift: inch(12),
  };
  const boxes = boardVolumes(p2).map((v) => {
    assert.equal(v.state, 'measured');
    assert.equal(v.geometry.kind, 'assembly-box');
    const g = v.geometry;
    return [v.role, ...[g.x, g.y, g.z, g.width, g.depth, g.height].map(mm)];
  });
  assert.deepEqual(boxes, [
    ['installed-part', 119, 50, 11, 53.5, 21, 15],
    ['installed-part', 167.25, 53.05, 12, 3.5, 3.5, 8],
    ['installed-part', 167.25, 64.45, 12, 3.5, 3.5, 8],
    ['installed-part', 120.25, 64.45, 12, 3.5, 3.5, 8],
    ['installed-part', 120.25, 53.05, 12, 3.5, 3.5, 8],
    ['connector-access', 172.5, 50, 11, 17, 21, 15],
    ['cable-bend', 189.5, 50, 11, 15, 21, 15],
    ['service', 119, 50, 26, 53.5, 21, 12],
  ]);
  const cabinet = {
    ...(await newCabinet(true)),
    schemaVersion: 4 as const,
    equipment: { ...emptyEquipment(), boards: [p1, p2] },
  };
  const restored = await cabinetCodec.parse(await cabinetCodec.serialize(cabinet));
  assert.deepEqual(restored.equipment?.boards, [p1, p2]);
  const warnings = inspectEquipment(cabinet.shell, cabinet.equipment).filter((r) =>
    r.label.includes('underside drop'),
  );
  assert.deepEqual(
    warnings.map((w) => [w.status, w.boards]),
    [['conflict', [p2.id]]],
  );
  const sheet = await cabinetPlan(cabinet, 'mm');
  assert.match(sheet, /P1 · Raspberry Pi Pico R3 · 0°/);
  assert.match(sheet, /P2 · Raspberry Pi Pico H · 90°/);
  assert.match(sheet, /USB Micro-B rear/);
  assert.match(sheet, /USB Micro-B right/);
  assert.match(sheet, /Unknown \/ Unknown/);
});

void test('Dock Compact 32 keeps one physically distinct Pico placement per removable stick across a dock export', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const mount = required(c.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  const original = mount.source;
  let dock = original;
  const boards = [
    { ...placement('pico-r3', '90'), plug: inch(15) },
    { ...placement('pico-h', '270'), drop: inch(8), plug: inch(20) },
  ];
  for (const [i, b] of boards.entries()) {
    const slot = required(dock.slots[i]);
    const enclosure = sourceOf(dock, slot);
    const installation = {
      enclosureId: enclosure.id,
      sourceSha256: enclosure.source.sha256,
      datumLabel: enclosure.datumLabel,
      allowance: null,
      boards: [b],
      supports: [],
      volumes: boardVolumes(b),
    };
    const withBoard = { ...enclosure, measurements: { ...enclosure.measurements, installation } };
    dock = await bindSlot(dock, await pinEnclosure(withBoard), slot.id);
    await assert.rejects(
      pinEnclosure({
        ...enclosure,
        measurements: {
          ...enclosure.measurements,
          installation: {
            ...installation,
            boards: [{ ...b, profile: b.profile === 'pico-h' ? 'pico-r3' : 'pico-h' }],
          },
        },
      }),
      /Stale board/,
    );
  }
  const saved = await parseDock(await serializeDock(dock));
  assert.deepEqual(
    saved.slots.map((slot) => sourceOf(saved, slot).measurements.installation?.boards?.[0]),
    boards,
  );
  assert.ok(original.slots.every((slot) => !sourceOf(original, slot).measurements.installation));
});
