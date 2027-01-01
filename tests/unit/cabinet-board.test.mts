import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  cabinetCodec,
  newCabinet,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  boardDraft,
  boardKeys,
  boardVolumes,
  turns,
  type BoardPlacement,
} from '../../.build/editor/editor/pcb-profile.mjs';
import {
  emptyEquipment,
  newModule,
  reviewKey,
  validateEquipment,
} from '../../.build/editor/editor/equipment-model.mjs';
import { geometry } from '../../.build/editor/editor/equipment-geometry.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { reviewGeometry } from '../../.build/editor/editor/review-geometry.mjs';
import { bounds } from '../../.build/editor/editor/enclosure-installed.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { cabinetPlan } from '../../.build/editor/editor/sheet-plan.mjs';
import { required } from '../tooling-helpers.mts';

function placed(): BoardPlacement {
  return {
    ...boardDraft('advanced-56-pt'),
    id: 'b1',
    label: 'Left',
    profile: 'advanced-56-pt',
    x: 3,
    y: 4,
    z: 6,
    turn: '90',
    postWidth: 0.18,
    postHeight: 0.5,
    plug: 1,
    bend: 1,
    passPlug: 1,
    passBend: 1,
    lift: 2,
  };
}
async function cabinet(...boards: BoardPlacement[]) {
  return {
    ...(await newCabinet(true)),
    schemaVersion: 4 as const,
    equipment: { ...emptyEquipment(), boards, gap: 0, tolerance: 0 },
  } satisfies Cabinet;
}
void test('cabinet board placements use the same rotated solids, standoffs and reserved bands as enclosures', async () => {
  const b = placed();
  const c = await cabinet(b);
  for (const profile of boardKeys) {
    for (const turn of turns) {
      const board = { ...b, profile, turn, passPlug: null, passBend: null };
      const { parts } = geometry({ ...c.equipment, boards: [board] });
      for (const v of boardVolumes(board)) {
        const part = parts.find((p) => p.label === v.label);
        if (v.state !== 'measured') {
          assert.equal(part, undefined);
          continue;
        }
        assert.equal(v.geometry.kind, 'assembly-box');
        const box = v.geometry;
        const p = required(part);
        assert.equal(p.role, v.purpose === 'occupied' ? 'module' : 'space');
        const { min, max } = bounds(p.points);
        for (const [u, w] of [
          [min.x, box.x],
          [min.y, box.y],
          [min.z, box.z],
          [max.x, box.x + box.width],
          [max.y, box.y + box.depth],
          [max.z, box.z + box.height],
        ] as const)
          assert.ok(Math.abs(u - w) < 1e-8);
      }
    }
  }
  const checks = inspectEquipment(c.shell, c.equipment);
  assert.equal(
    checks.some((r) => r.status === 'conflict'),
    false,
  );
  const device = newModule('fan');
  device.body = { width: 0.3, height: 0.4, depth: 0.2, x: 4, y: 8.5, z: 6.1, tilt: 0 };
  c.equipment.modules.push(device);
  assert.ok(
    inspectEquipment(c.shell, c.equipment).some(
      (r) =>
        r.status === 'conflict' &&
        r.label.includes('Fan') &&
        r.label.includes('plug · front') &&
        r.boards?.includes('b1'),
    ),
  );
  b.drop = 0.6;
  assert.ok(
    inspectEquipment(c.shell, c.equipment).some(
      (r) => r.status === 'conflict' && r.label.includes('drop exceeds'),
    ),
  );
});
void test('Mini post overlap uses the circular hole spacing even without a measured height', async () => {
  const b = {
    ...placed(),
    ...boardDraft('mini-75-pt'),
    profile: 'mini-75-pt' as const,
    turn: '0' as const,
    x: 5,
    y: 5,
    z: 4,
    postWidth: 0.9,
    plug: 1,
    bend: 1,
    passPlug: 1,
    passBend: 1,
    lift: 1,
  };
  for (const turn of turns) {
    for (const postHeight of [0.5, null]) {
      const c = await cabinet({ ...b, turn, postHeight });
      const clashes = inspectEquipment(c.shell, c.equipment).filter(
        (row) => row.status === 'conflict',
      );
      assert.deepEqual(
        clashes.map((row) => row.label),
        ['Left · Standoffs 1 / 4', 'Left · Standoffs 2 / 3'],
      );
      for (const row of clashes) {
        assert.ok(Math.abs(required(row.gap) - (20 / 25.4 - 0.9)) < 1e-8);
        assert.deepEqual(row.boards, ['b1']);
      }
      required(c.equipment.boards[0]).postWidth = 20 / 25.4;
      assert.equal(
        inspectEquipment(c.shell, c.equipment).some((row) => row.status === 'conflict'),
        false,
      );
    }
  }
});

void test('a partial shell still rules out boards, posts and cables beyond its known outer limits', async () => {
  const b = {
    ...placed(),
    ...boardDraft('mini-75-pt'),
    profile: 'mini-75-pt' as const,
    turn: '0' as const,
    x: -8,
    y: -9,
    z: -4,
    postHeight: 0.5,
    postWidth: 0.2,
    plug: 1,
    bend: 1,
    passPlug: 1,
    passBend: 1,
    lift: 1,
  };
  const shell = { ...(await newCabinet(false)).shell, width: 24, height: 72 };
  const checks = () => inspectEquipment(shell, { ...emptyEquipment(), boards: [b] });
  const conflicts = () =>
    checks()
      .filter((r) => r.status === 'conflict')
      .map((r) => r.label);
  const labels = conflicts();
  for (const part of ['Mini 7.5E', 'Standoff 1', 'USB-A plug', 'Vertical removal']) {
    for (const reason of ['outside left boundary', 'behind shell rear', 'below shell floor'])
      assert.ok(
        labels.some((label) => label.includes(part) && label.includes(reason)),
        part + ' ' + reason,
      );
  }
  Object.assign(b, { x: 23, y: 8, z: 71.8 });
  assert.ok(conflicts().some((label) => label.includes('outside right boundary')));
  assert.ok(conflicts().some((label) => label.includes('above shell height')));
  Object.assign(b, { x: 4, y: 8, z: 5 });
  assert.equal(conflicts().length, 0);
  assert.ok(checks().every((row) => row.status === 'unknown'));
  Object.assign(b, { x: 0.5, y: 0.5, rise: null });
  for (const reason of ['outside left boundary', 'behind shell rear'])
    assert.ok(
      conflicts().some((label) => label.includes('minimum reach') && label.includes(reason)),
    );
  const partial = { ...(await newCabinet(true)).shell, rakeZ: null };
  Object.assign(b, { y: 35 });
  assert.ok(
    inspectEquipment(partial, { ...emptyEquipment(), boards: [b] }).some(
      (row) => row.status === 'conflict' && row.label.includes('beyond shell depth'),
    ),
  );
});

void test('unknown sizes retain measured minimum conflicts and never certify fit or transport dimensions', async () => {
  const b = {
    ...placed(),
    ...boardDraft('basic-54-pt'),
    profile: 'basic-54-pt' as const,
    turn: '0' as const,
    x: 1,
    passPlug: 0.5,
  };
  const c = await cabinet(b);
  const g = geometry(c.equipment);
  assert.equal(g.parts.length, 1);
  assert.equal(g.parts[0]?.minimum, true);
  assert.equal(reviewGeometry(c, null).assembled.width, null);
  const checks = inspectEquipment(c.shell, c.equipment);
  assert.ok(checks.some((r) => r.status === 'unknown' && r.label.includes('USB-A plug')));
  assert.ok(
    checks.some(
      (r) =>
        r.status === 'conflict' && r.label.includes('USB-A plug') && r.label.includes('left stock'),
    ),
  );
  assert.ok(!checks.some((r) => r.status === 'within entered limits' && r.label.includes('Left')));
  const nearBase = { ...b, x: 2, postHeight: 7, passPlug: null };
  const post = inspectEquipment(c.shell, { ...c.equipment, boards: [nearBase] });
  assert.ok(post.some((r) => r.status === 'conflict' && r.label.includes('Standoff')));
});
void test('cabinet import rejects extra fields and collisions, keeps old files exact and independently restores eight placements', async () => {
  const old = emptyEquipment();
  assert.deepEqual(validateEquipment(old), old);
  const boards = Array.from({ length: 8 }, (_, i) => ({
    ...placed(),
    label: 'Assembly ' + i,
    id: 'board-' + i,
    x: 3 + 4 * i,
  }));
  const c = await cabinet(...boards);
  const first = required(boards[0]);
  for (const malformed of [
    null,
    {},
    [...boards, placed()],
    [first, first],
    [first, { ...first, id: 'other' }],
    [{ ...first, turn: '45' }],
    [{ ...first, id: 'display' }],
    [{ ...first, source: 'extra' }],
    [{ ...first, z: Infinity }],
    [{ ...first, profile: 'mini-70' }],
  ]) {
    await assert.rejects(
      validateCabinet({ ...c, equipment: { ...c.equipment, boards: malformed } }),
    );
  }
  const module = { ...newModule('fan'), id: first.id };
  await assert.rejects(validateCabinet({ ...c, equipment: { ...c.equipment, modules: [module] } }));
  const json = await cabinetCodec.serialize(c);
  assert.deepEqual(await cabinetCodec.parse(json), c);
  const digest = await reviewKey(c);
  first.x = 7;
  assert.notEqual(await reviewKey(c), digest);
  assert.ok(
    inspectEquipment(c.shell, c.equipment).some(
      (r) => r.status === 'conflict' && r.boards?.length === 2,
    ),
  );
});
void test('inspection sheet, cost rows and geometry fingerprint track cabinet boards independently of the loose controller', async () => {
  const b = { ...placed(), label: 'A & <B>' };
  const c = await cabinet(b);
  const p: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: c,
  };
  const revision = costRevision(p);
  const row = (scope: 'cabinet' | 'combined' | 'controller') =>
    costItems(p, scope).filter((r) => r.id === 'pcb:cabinet:b1');
  assert.equal(row('controller').length, 0);
  assert.equal(row('cabinet').length, 1);
  assert.equal(row('combined')[0]?.quantity, 1);
  assert.match(required(row('cabinet')[0]).source, /Advanced 5\.6E/);
  const html = await cabinetPlan(c, 'mm');
  assert.match(html, /A &amp; &lt;B&gt; · Advanced 5\.6E · passthrough · 90°/);
  assert.match(html, /USB-C front/);
  assert.match(html, /76\.2 mm \/ 101\.6 mm \/ 152\.4 mm/);
  b.label = 'Renamed';
  assert.equal(costRevision(p), revision);
  Object.assign(b, boardDraft('mini-70'), { profile: 'mini-70' });
  assert.notEqual(costRevision(p), revision);
  assert.match(required(row('combined')[0]).source, /Mini 7\.0E/);
  const plan = await cabinetPlan(c, 'in');
  assert.match(plan, /Unknown \/ Unknown/);
  assert.match(plan, /USB-C right/);
});
