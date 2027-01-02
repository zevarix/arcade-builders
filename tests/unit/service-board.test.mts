import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  boardKeys,
  isBrookProfile,
  isPico,
  boardSockets,
  boardVolumes,
  boardDraft,
  profiles,
  turns,
  type BoardProfile,
  type BrookBoardProfile,
} from '../../.build/editor/editor/pcb-profile.mjs';

// Source shell retention pad pairs in EasyEDA canvas units. Reference
// each pair to its layer 10 outline minimum and compare in millimeters.
const pads: Record<
  Exclude<BoardProfile, 'pico-r3' | 'pico-h' | BrookBoardProfile>,
  readonly (readonly [string, string, number, number, number])[]
> = {
  'advanced-56-pt': [
    ['A', 'left', 3429.826, 3469.024, 3519.417],
    ['B', 'right', 3429.826, 3470.107, 3517.548],
    ['C', 'right', 3429.826, 3531.918, 3565.973],
  ],
  'advanced-53-b': [['B', 'right', 3429.826, 3496.483, 3543.924]],
  'advanced-53-c': [['C', 'right', 3429.826, 3502.788, 3536.843]],
  'basic-54-pt': [
    ['A', 'left', 3429.826, 3519.024, 3569.417],
    ['C', 'right', 3429.826, 3502.788, 3536.843],
  ],
  'basic-54': [['C', 'right', 3429.826, 3502.788, 3536.843]],
  'mini-75-pt': [
    ['A', 'left', 3477.0109, 3499.059, 3549.452],
    ['C', 'rear', 4070.0011, 4114.784, 4148.839],
  ],
  'mini-70': [['C', 'rear', 4070.0011, 4102.579, 4136.634]],
};
void test('Each OpenStickCommunity breakout socket matches its own paired shell pads at the bare board edge', () => {
  for (const profile of boardKeys) {
    if (isPico(profile) || isBrookProfile(profile)) continue;
    const observed = boardSockets({ profile, x: 0, y: 0, turn: '0' });
    assert.equal(observed.length, pads[profile].length);
    for (const [type, side, origin, a, b] of pads[profile]) {
      const point = observed.find((p) => p.type === type);
      assert.ok(point);
      assert.equal(point.side, side);
      const axis = side === 'rear' ? point.x : point.y;
      assert.ok(Math.abs(axis * 25.4 - ((a + b) / 2 - origin) * 0.254) < 0.0005);
      if (side === 'rear') assert.equal(point.y, 0);
      else assert.ok(Math.abs(point.x * 25.4 - (side === 'left' ? 0 : 96.3)) < 1e-8);
    }
  }
});
void test('Turning or translating a board preserves separate USB axes without claiming plug space or component heights', () => {
  const socket = (profile: BoardProfile, turn: (typeof turns)[number]) =>
    boardSockets({ profile, turn, x: 10 / 25.4, y: 20 / 25.4 }).map(({ type, side, x, y }) => [
      type,
      side,
      Number((x * 25.4).toFixed(3)),
      Number((y * 25.4).toFixed(3)),
    ]);
  assert.deepEqual(socket('advanced-56-pt', '90'), [
    ['A', 'rear', 38.954, 20],
    ['B', 'front', 39.054, 116.3],
    ['C', 'front', 25.054, 116.3],
  ]);
  assert.deepEqual(socket('mini-75-pt', '180'), [
    ['A', 'right', 65, 32],
    ['C', 'front', 49.3, 44],
  ]);
  assert.deepEqual(socket('mini-75-pt', '270'), [
    ['A', 'front', 22, 75],
    ['C', 'left', 10, 59.3],
  ]);
  assert.deepEqual(socket('mini-70', '0'), [['C', 'rear', 22.6, 20]]);
  assert.deepEqual(socket('mini-70', '90'), [['C', 'right', 34, 32.6]]);
  assert.deepEqual(socket('mini-70', '180'), [['C', 'front', 52.4, 44]]);
  assert.deepEqual(socket('mini-70', '270'), [['C', 'left', 10, 62.4]]);
  for (const profile of boardKeys) {
    const volumes = boardVolumes({
      ...boardDraft(profile),
      id: 'dev',
      label: 'Encoder',
      profile,
      x: 0,
      y: 0,
      z: 1,
      turn: '0',
    });
    const plugs = volumes.filter((v) => v.role === 'connector-access');
    assert.equal(plugs.length, Object.keys(profiles[profile].ports).length);
    assert.ok(plugs.every((v) => v.state === 'unknown'));
    if (!['advanced-56-pt', 'mini-75-pt'].includes(profile))
      assert.equal(volumes.find((v) => v.id === 'pcb-dev-body')?.state, 'unknown');
  }
});
