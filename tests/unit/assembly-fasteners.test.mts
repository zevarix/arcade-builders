import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fastenerGroups,
  fastenerFrame,
} from '../../.build/editor/editor/assembly-fasteners-model.mjs';
import { applyControls, controlTargets } from '../../.build/editor/editor/cabinet-controls.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newJoints } from '../../.build/editor/editor/ready-joints.mjs';
import { required } from '../tooling-helpers.mts';

void test('Reversing the dry run withdraws fasteners in reverse ID order, with distinct start, travel and stop positions', () => {
  for (const count of [1, 4, 32, 999]) {
    for (let index = 0; index < count; index++) {
      for (const fraction of [0.25, 0.5, 0.75, 1]) {
        const position = index + fraction;
        assert.deepEqual(fastenerFrame(count, position, false), {
          number: index + 1,
          seated: fraction,
          completed: Math.floor(position),
        });
        assert.deepEqual(fastenerFrame(count, position, true), {
          number: count - index,
          seated: 1 - fraction,
          completed: Math.floor(position),
        });
      }
    }
    assert.deepEqual(fastenerFrame(count, 0, false), { number: 1, seated: 0, completed: 0 });
    assert.deepEqual(fastenerFrame(count, 0, true), { number: count, seated: 1, completed: 0 });
  }
});

void test('Repeated names and interleaved operations preserve each panel datum, actual pilot marks and workshop conflicts', async () => {
  const c = structuredClone(await newCabinet(true));
  c.construction = {
    stock: {},
    operations: [
      { ...template('right', 'screw'), label: 'Bracket' },
      template('left', 'dado'),
      { ...template('left', 'bracket'), direction: 'along', x: 2, y: 5 },
      { ...template('right', 'screw'), label: 'Bracket', x: 4, y: 7 },
    ],
  };
  const g = guide(c, 'mm');
  const { screws } = newJoints(c);
  Object.assign(required(screws[0]), { length: 2, entry: 0, diameter: 0.2, stock: 0.75 });
  const before = structuredClone({ c, screws });
  const groups = fastenerGroups(c, g, screws);
  assert.deepEqual(
    groups.slice(0, 3).map((q) => [q.id, q.code, q.centers.map((a) => [a.x, a.y])]),
    [
      [
        'Pilot 1',
        '2',
        [
          [1, 1],
          [3, 1],
        ],
      ],
      [
        'Pilot 3',
        '1',
        [
          [2.375, 5.5],
          [2.375, 7.5],
        ],
      ],
      [
        'Pilot 4',
        '2',
        [
          [4, 7],
          [6, 7],
        ],
      ],
    ],
  );
  assert.match(required(groups[0]).review.join(' '), /Projecting tip.*50.8 mm/);
  assert.match(required(groups[1]?.centers[0]).note, /inside face.*3.175 mm.*6.35 mm/);
  assert.match(required(groups[1]?.centers[0]).note, /head side unknown/);
  assert.match(
    required(fastenerGroups(c, g)[0]).review.join(' '),
    /Workshop measurements unavailable/,
  );
  assert.deepEqual({ c, screws }, before);
});

void test('Panel and accessory patterns face the player on horizontal planes and keep elevations upright', async () => {
  const c = structuredClone(await buildLegend(required(legends.find((l) => l.id === 'dock-32'))));
  const panels = [
    'left',
    'right',
    'base',
    'front',
    'deck',
    'display',
    'underside',
    'marquee',
    'top',
    'back',
  ] as const;
  c.construction = { stock: {}, operations: panels.map((p) => template(p, 'screw')) };
  const caster = required(c.accessories?.[0]);
  c.accessories = [caster, { ...caster, face: 'front', id: crypto.randomUUID() }];
  const groups = fastenerGroups(c, guide(c, 'in'));
  for (const [i, face] of panels.entries()) {
    const group = required(groups.find((q) => q.id === 'Pilot ' + (i + 1)));
    assert.equal(group.fromAbove, ['base', 'deck', 'top'].includes(face), face);
  }
  assert.equal(required(groups.find((q) => q.code === 'A1')).fromAbove, true);
  assert.equal(required(groups.find((q) => q.code === 'A2')).fromAbove, false);
});

void test('All 51 presets preserve member counts and placed identities without inventing pilot centers or fasteners for bare controls', async () => {
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    const before = structuredClone(c);
    const g = guide(c, 'in');
    const groups = fastenerGroups(c, g, newJoints(c).screws);
    const rail = required(groups.find((q) => q.id === 'R1'));
    assert.equal(rail.count, c.rails?.[0]?.attachment?.quantity);
    assert.deepEqual(rail.centers, []);
    assert.match(rail.datum, /head side unknown/);
    assert.equal(new Set(groups.map((q) => q.id)).size, groups.length, l.id);
    for (const q of groups) {
      assert.ok(
        g.parts.some((p) => p.code === q.code),
        l.id,
      );
      assert.ok(q.count > 0 && (!q.centers.length || q.centers.length === q.count), l.id);
    }
    if (c.installation?.kind === 'pedestal')
      assert.equal(groups.find((q) => q.code === 'I1')?.count, c.installation.fasteners);
    if (c.mount?.source.kind === 'arcade-builders-dock')
      assert.ok(groups.every((q) => !q.code.startsWith('M')));
    assert.deepEqual(c, before, l.id);
  }
});

void test('Attachment brackets stay brackets, accessory patterns use local offsets and both detachable tops keep independent mounting holes', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  required(c.rails?.[0]).attachment = { method: 'brackets', quantity: 2, note: '' };
  const targets = structuredClone(controlTargets(c));
  for (const [i, target] of targets.entries()) {
    assert.equal(target.kind, 'mounted');
    const p = required(target.design.parts[0]);
    p.label = 'Stick';
    p.mounts =
      i === 0
        ? [{ kind: 'blind', offsetX: 2, offsetY: 0, diameter: 0.125, depth: 0.2 }]
        : [
            {
              kind: 'through',
              offsetX: -2,
              offsetY: 1,
              diameter: 0.25,
              slot: { length: 0.5, angle: 30 },
            },
            { kind: 'through', offsetX: 2, offsetY: 1, diameter: 0.25 },
          ];
  }
  const edited = await applyControls(c, targets);
  const groups = fastenerGroups(edited, guide(edited, 'in'));
  assert.equal(groups.find((q) => q.id === 'R1')?.bracket, true);
  assert.deepEqual(
    required(groups.find((q) => q.id === 'A1')).centers.map((q) => [q.x, q.y]),
    [
      [-1, -1.5],
      [-1, 1.5],
      [1, -1.5],
      [1, 1.5],
    ],
  );
  const tops = groups.filter((q) => q.code.startsWith('M'));
  assert.ok(tops.every((q) => q.fromAbove));
  assert.deepEqual(
    tops.map((q) => [q.code, q.count]),
    [
      ['M1', 1],
      ['M3', 2],
    ],
  );
  assert.match(required(tops[0]?.centers[0]).note, /underside.*0.2 in/);
  assert.match(required(tops[1]?.centers[0]).note, /Slot center.*30°.*head side unknown/);
});
