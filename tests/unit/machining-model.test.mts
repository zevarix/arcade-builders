import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPart,
  defaultDesign,
  normalizeDesign,
  type Component,
  type Design,
  type PanelPocket,
  type MountingHole,
} from '../../.build/editor/model.mjs';
import {
  applyButtonProfile,
  buttonProfiles,
} from '../../.build/editor/hardware/button-profiles.mjs';
import { hardwareCatalog } from '../../.build/editor/hardware/catalog.mjs';
import { deckOptions } from '../../.build/editor/hardware/deck-profiles.mjs';
import {
  machiningPlan,
  machiningButtons,
  machiningDeck,
  machiningLevers,
} from '../../.build/editor/editor/machining-model.mjs';
import { dxfExample } from '../dxf-fixture.mts';
import { required } from '../tooling-helpers.mts';

function job(kind: Component['kind'] = 'stick') {
  const design = defaultDesign();
  design.version = 12;
  design.panel.thickness = 0.75;
  const p = createPart(kind, 'test', 6, 6, 'Left control');
  design.parts = [p];
  return { design, p };
}
function first(design: Design, id?: string) {
  return required(machiningPlan(design, 'in', id ? new Map([['test', id]]) : undefined).parts[0]);
}
function seat(change: Partial<PanelPocket> = {}): PanelPocket {
  return {
    id: 'seat',
    label: 'New seat',
    x: 6,
    y: 6,
    width: 4,
    height: 4,
    radius: 0.25,
    depth: 0.25,
    ...change,
  };
}
void test('Hardware comparisons cover the catalog without filling a missing opening, pocket or pattern', () => {
  const cases = [
    ['stick', machiningLevers],
    ['auxiliary', machiningButtons],
    ['button', machiningButtons],
    ['spinner', machiningDeck('spinner')],
    ['trackball', machiningDeck('trackball')],
  ] as const;
  assert.deepEqual(
    machiningLevers.map((r) => r.id),
    hardwareCatalog.profiles.filter((r) => r.kind === 'lever').map((r) => r.id),
  );
  assert.equal(machiningButtons.length, buttonProfiles.length);
  for (const [kind, choices] of cases) {
    if (kind === 'spinner' || kind === 'trackball')
      assert.equal(choices.length, deckOptions(kind).length);
    assert.equal(new Set(choices.map((o) => o.id)).size, choices.length);
    const { design, p } = job(kind);
    if (kind !== 'stick') p.hole = null;
    const original = structuredClone(design);
    for (const choice of choices) {
      const result = first(design, choice.id);
      assert.equal(result.reference, choice.label);
      assert.ok(result.limits && !/undefined|NaN/.test(JSON.stringify(result)));
      assert.equal(result.opening, p.hole);
      assert.equal(result.operations.length, p.hole === null ? 0 : 1);
      if (p.hole === null) assert.match(result.warnings.join(' '), /Opening unknown/);
    }
    assert.match(first(design, 'missing-variant').reference, /unavailable/);
    assert.deepEqual(design, original);
  }
});
void test('Compare the selected opening and local web against a saved button or a temporary variant', () => {
  const d = applyButtonProfile(job('button').design, 'test', 'seimitsu-ps-14-g');
  const p = required(d.parts[0]);
  assert.match(first(d).warnings.join(' '), /Outside the documented/);
  p.recess = { diameter: 1.55, depth: 0.75 - 2 / 25.4 };
  const before = structuredClone(d);
  const row = first(d);
  assert.match(row.limits, /local material thickness 2 mm.*within the documented/);
  assert.ok(row.thickness !== null && Math.abs(row.thickness - 2 / 25.4) < 1e-9);
  assert.match(first(d, 'seimitsu-ps-14-d').warnings.join(' '), /differs/);
  assert.deepEqual(d, before);
  assert.deepEqual(first(d), row);
  assert.equal(first(d).operations.filter((op) => op.includes('opening')).length, 1);
  p.recess.offset = { x: 0.12, y: 0 };
  const retainer = first(d, 'seimitsu-ps-14-gn');
  assert.match(retainer.warnings.join(' '), /retainer diameter/);
  assert.match(retainer.limits, /Check retainer/);
  p.recess.depth = 0.75;
  assert.throws(() => first(d), /less than panel thickness/);
});
void test('Lever checks separate a plate bore from a panel minimum and never infer signed locations', () => {
  const { design, p } = job();
  p.hole = 25 / 25.4;
  const alpha = first(design, 'ist-alpha-45r');
  assert.match(alpha.limits, /minimum 35 mm.*plate bore/);
  assert.match(alpha.warnings.join(' '), /below panel minimum/);
  p.hole = 35 / 25.4;
  assert.doesNotMatch(first(design, 'ist-alpha-45r').warnings.join(' '), /below panel minimum/);
  const il = first(design, 'il-a03442');
  assert.match(il.limits, /Shaft opening Ø 35 mm/);
  assert.equal(il.operations.length, 1);
  p.plate = {
    width: 97 / 25.4,
    depth: 65 / 25.4,
    thickness: 1.6 / 25.4,
    angle: 90,
    offsetX: 0,
    offsetY: 0,
  };
  const same = first(design, 'seimitsu-ls-32-se');
  assert.doesNotMatch(same.warnings.join(' '), /dimensions differ/);
  const other = first(design, 'seimitsu-ls-32-01-ss');
  assert.match(other.warnings.join(' '), /dimensions differ/);
  assert.match(other.warnings.join(' '), /Panel bore unknown/);
  assert.ok(!p.mounts);
});
void test('Plate wall clearance uses rotated corners, radiused walls and edge crossings', () => {
  const { design, p } = job();
  p.plate = { width: 3, depth: 2, angle: 0, thickness: 0.125, offsetX: 0, offsetY: 0 };
  design.pockets = [seat({ width: 3.2, height: 2.2, radius: 0.1 })];
  const row = first(design);
  assert.match(row.operations.join(' '), /corner to wall 0.1 in/);
  assert.equal(row.thickness, 0.5);
  p.plate.angle = 45;
  assert.match(first(design).warnings.join(' '), /crosses a pocket wall/);
  p.plate.angle = 0;
  design.pockets = [seat({ width: 3.2, height: 2.2, radius: 0.7 })];
  assert.match(first(design).warnings.join(' '), /crosses a pocket wall/);
  design.pockets = [seat({ x: 7.4, y: 5, width: 1, height: 0.5, radius: 0.25 })];
  p.plate.width = 5;
  assert.match(first(design).warnings.join(' '), /crosses a pocket wall/);
  design.pockets = [seat({ x: 11 })];
  assert.doesNotMatch(first(design).warnings.join(' '), /crosses a pocket wall/);
});
void test('A plate keeps its center and thickness and checks other controls’ fasteners in both rows', () => {
  const { design, p } = job();
  p.plate = { width: 3, depth: 2, angle: 15, thickness: 0.125, offsetX: 0.25, offsetY: -0.1 };
  const other = createPart('stick', 'right', 10, 6, 'Right control');
  design.parts.push(other);
  const plate = first(design);
  assert.match(
    plate.operations.join(' '),
    /15° clockwise · X 6.25 in \/ Y 5.9 in · Thickness 0.125 in/,
  );
  const conflict = (expected: boolean) => {
    const report = machiningPlan(design);
    for (const row of report.parts) {
      assert.equal(
        row.warnings.some((s) => s.includes('overlaps the projected plate')),
        expected,
      );
    }
    assert.doesNotMatch(required(report.parts[0]).operations.join(' '), /Mount 1/);
    assert.match(required(report.parts[1]).operations.join(' '), /Mount 1/);
  };
  other.mounts = [{ kind: 'through', offsetX: -3, offsetY: 0, diameter: 0.125 }];
  conflict(true);
  other.mounts = [{ kind: 'blind', offsetX: -3, offsetY: 0, diameter: 0.125, depth: 0.25 }];
  conflict(true);
  // A rotated plate’s long edge and this diagonal slot are parallel. Its
  // end caps clear the plate. Only the middle of the sweep reaches it.
  const t = Math.PI / 12;
  const slot = (distance: number) => {
    other.mounts = [
      {
        kind: 'through',
        offsetX: 6.25 - other.x - distance * Math.sin(t),
        offsetY: 5.9 - other.y + distance * Math.cos(t),
        diameter: 0.125,
        slot: { length: 4, angle: 15 },
      },
    ];
  };
  slot(1.0625);
  conflict(true);
  slot(1.0635);
  conflict(false);
  p.mounts = [{ kind: 'through', offsetX: 1, offsetY: 0, diameter: 0.125 }];
  assert.doesNotMatch(first(design).warnings.join(' '), /projected plate/);
  required(p.mounts[0]).offsetX = 2;
  assert.match(first(design).warnings.join(' '), /crosses the projected plate edge/);
});
void test('A blind slot uses its complete sweep and original underside datum even at a stepped pocket', () => {
  const { design, p } = job();
  design.pockets = [seat()];
  const slot: MountingHole = {
    kind: 'blind',
    offsetX: 1.5,
    offsetY: 0,
    diameter: 0.125,
    depth: 0.375,
    slot: { length: 1.5, angle: 90 },
  };
  p.mounts = [slot];
  const deep = first(design);
  assert.equal(deep.thickness, null);
  assert.match(deep.operations.join(' '), /Blind slot.*1.5 in overall at 90°.*0.375 in/);
  assert.match(deep.warnings.join(' '), /0.125 in beyond that floor/);
  slot.depth = 0.25;
  assert.match(first(design).warnings.join(' '), /No distinct pilot/);
  required(slot.slot).angle = 0;
  assert.match(first(design).warnings.join(' '), /Local depth withheld/);
  required(slot.slot).angle = 45;
  assert.match(first(design).warnings.join(' '), /Local depth withheld/);
  p.mounts = [
    {
      kind: 'through',
      offsetX: 1.5,
      offsetY: 0,
      diameter: 0.125,
      slot: { length: 1.5, angle: 45 },
    },
  ];
  const through = first(design);
  assert.match(through.operations.join(' '), /Through slot/);
  assert.doesNotMatch(through.operations.join(' '), /Blind slot/);
});
void test('Blind operations withhold web at a primary bore, crossing slot or panel edge', () => {
  const { design, p } = job();
  const slot: MountingHole = {
    kind: 'blind',
    offsetX: 1.5,
    offsetY: 0,
    diameter: 0.125,
    depth: 0.375,
    slot: { length: 1.5, angle: 90 },
  };
  p.mounts = [slot];
  assert.match(first(design).operations.join(' '), /Nominal stock above tip 0.375 in/);
  const check = () => {
    const row = first(design);
    assert.equal(row.thickness, null);
    assert.match(row.warnings.join(' '), /Local depth withheld/);
    assert.doesNotMatch(row.operations.join(' '), /Nominal stock/);
  };
  p.mounts.push({
    kind: 'through',
    offsetX: 1.75,
    offsetY: 0.3,
    diameter: 0.125,
    slot: { length: 1, angle: 0 },
  });
  check();
  p.mounts = [slot];
  slot.offsetX = 0.1;
  check();
  slot.offsetX = -6;
  check();
});
void test('Operation units and blind depths remain distinct, with one shared cut for two openings', () => {
  const d = dxfExample();
  const original = structuredClone(d);
  const plan = machiningPlan(d, 'mm');
  const a = required(plan.parts[0]),
    b = required(plan.parts[1]);
  assert.match(
    a.operations.join(' '),
    /Through opening Ø 28.575 mm.*Blind recess Ø 50.8 mm.*Depth from underside 6.35 mm/,
  );
  assert.match(a.operations.join(' '), /Through slot.*Blind hole.*Depth from underside 3.175 mm/);
  assert.equal(a.thickness, 0.5);
  assert.match(b.operations.join(' '), /shared pocket 1/);
  assert.deepEqual(d, original);
  const { design, p } = job('button');
  design.pockets = [seat(), seat({ id: 'other', label: 'Separate pocket', x: 12, radius: 0 })];
  p.x = 5.1;
  design.parts.push(createPart('button', 'second', 6.9, 6, 'Right control'));
  const shared = machiningPlan(normalizeDesign(design));
  assert.equal(shared.pockets.length, 2);
  assert.match(shared.warnings.join(' '), /square inside corners/);
  assert.deepEqual(
    shared.parts.map((r) => r.thickness),
    [0.5, 0.5],
  );
  for (const row of shared.parts) assert.match(row.operations.join(' '), /shared pocket 1/);
});
