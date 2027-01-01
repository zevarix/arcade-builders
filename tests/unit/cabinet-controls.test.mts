import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  applyControls,
  changedTargets,
  controlDelta,
  controlTargets,
  editControl,
  targetControls,
  type ControlTarget,
} from '../../.build/editor/editor/cabinet-controls.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { required } from '../tooling-helpers.mts';

const legend = (id: string) => required(legends.find((l) => l.id === id));
function rename(t: ControlTarget, label: string) {
  const q = required(targetControls(t)[0]);
  return editControl(t, q.id, {
    label,
    color: '#feda03',
    x: q.x,
    y: 'up' in q ? q.up : q.y,
    diameter: q.diameter,
    assignment: 'up' in q ? 'P2 fire' : '',
    hole: 'hole' in q ? q.hole : null,
  });
}

void test('every Legend edits its own controls, keeping all other players and the shell', async () => {
  for (const l of legends) {
    const c = await buildLegend(l);
    const targets = controlTargets(c);
    assert.equal(targets.length, l.players, l.id);
    assert.equal(await applyControls(c, targets), c);
    const i = targets.length - 1;
    const before = required(targets[i]);
    targets[i] = rename(before, 'Cabinet edit');
    const result = await applyControls(c, targets);
    const restored = await cabinetCodec.parse(await cabinetCodec.serialize(result));
    const controls = controlTargets(restored);
    assert.deepEqual(restored.shell, c.shell);
    assert.deepEqual(restored.equipment, c.equipment);
    const after = required(controls[i]);
    assert.equal(targetControls(after)[0]?.label, 'Cabinet edit', l.id);
    assert.equal(targetControls(after)[0]?.color, '#feda03');
    assert.notEqual(targetControls(before)[0]?.label, 'Cabinet edit');
    assert.deepEqual(controls.slice(0, i), controlTargets(c).slice(0, i));
    if (after.kind === 'player') assert.equal(after.station.controls[0]?.assignment, 'P2 fire');
  }
});

void test('controller snapshot edits keep the standalone design and regenerate the pin', async () => {
  const design = defaultDesign();
  const original = structuredClone(design);
  const c = await buildLegend(legend('mk2'), design);
  const target = required(controlTargets(c)[0]);
  assert.equal(target.kind, 'snapshot');
  assert.throws(() => rename(target, ' '));
  const next = await applyControls(c, [rename(target, 'Pinned lever')]);
  assert.deepEqual(design, original);
  assert.deepEqual(c.source?.design, original);
  assert.notEqual(next.source?.sha256, c.source?.sha256);
  assert.equal(next.source?.design.parts[0]?.label, 'Pinned lever');
  assert.equal(next.surfaces?.preview, true);
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(next)), next);
});

void test('editing just one docked stick with duplicate part IDs preserves its neighbor and invalidates only affected fit evidence', async () => {
  const c = await buildLegend(legend('dock-43'));
  const m = required(c.mount);
  const dock = m.source;
  assert.equal(dock.kind, 'arcade-builders-dock');
  const targets = controlTargets(c);
  const [one, two] = targets;
  assert.ok(one && two);
  assert.equal(targetControls(one)[0]?.id, targetControls(two)[0]?.id);
  const slot = required(dock.slots[1]);
  const original = sourceOf(dock, slot);
  targets[1] = rename(two, 'Right joystick');
  assert.equal(changedTargets(c, targets).length, 1);
  const result = await applyControls(
    { ...c, mount: { ...m, support: 'measured', restraint: 'secured' } },
    targets,
  );
  const next = required(result.mount);
  const revised = next.source;
  assert.equal(revised.kind, 'arcade-builders-dock');
  assert.equal(next.support, 'unknown');
  assert.equal(next.restraint, 'unknown');
  assert.deepEqual(next.at, m.at);
  assert.deepEqual(revised.slots[0], dock.slots[0]);
  const second = required(revised.slots[1]);
  assert.deepEqual(second.at, slot.at);
  assert.equal(second.id, slot.id);
  assert.notEqual(second.digest, slot.digest);
  assert.ok(slot.path);
  assert.equal(second.path, null);
  const updated = sourceOf(revised, second);
  assert.notEqual(updated.measurements.contextSha256, original.measurements.contextSha256);
  assert.deepEqual(updated.body, original.body);
  assert.equal(updated.source.design.parts[0]?.label, 'Right joystick');
});

void test('dragging in the deck plane respects the angle of the shared player station', async () => {
  const c = await buildLegend(legend('tmnt'));
  const target = required(controlTargets(c)[0]);
  assert.equal(target.kind, 'player');
  assert.equal(target.station.angle, 12);
  const { x, y } = controlDelta(target, 1, 0);
  assert.ok(Math.abs(x - Math.cos(Math.PI / 15)) < 1e-9);
  assert.ok(Math.abs(y + Math.sin(Math.PI / 15)) < 1e-9);
});
