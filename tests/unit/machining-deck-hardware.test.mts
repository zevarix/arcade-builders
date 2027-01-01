import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cabinetGeometry,
  customLayer,
  geometryChange,
} from '../../.build/editor/editor/cabinet-geometry.mjs';
import { CabinetHistory } from '../../.build/editor/editor/cabinet-history.mjs';
import {
  cabinetCodec,
  inspectShell,
  validateCabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { exampleFloorStand } from '../../.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  applyDeckMachining,
  deckMachiningTarget,
  machiningTargets,
} from '../../.build/editor/editor/machining-cabinet.mjs';
import {
  controlHardwareOptions,
  deckControlKey,
  deckMachiningPlan,
  extractDeckMachiningDraft,
  machiningFromHardware,
  resolveControlHardware,
  stationLocalToDeck,
  type ControlMachining,
  type DeckConflict,
  type DeckPocket,
} from '../../.build/editor/editor/machining-deck-model.mjs';
import { stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import { required } from '../tooling-helpers.mts';

const preset = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

void test('Variant comparison previews two exact button and two exact lever variants without mutating cabinet or siblings', async () => {
  const tmnt = await preset('tmnt');
  const baselineJson = await cabinetCodec.serialize(tmnt);
  const p1 = required(tmnt.players?.stations[0]);
  const p2 = required(tmnt.players?.stations[1]);
  const btn = required(p1.controls.find((q) => q.kind === 'button'));
  const stick = required(p1.controls.find((q) => q.kind === 'stick'));
  const btnKey = deckControlKey(p1.id, btn.id);
  const stickKey = deckControlKey(p1.id, stick.id);

  // Compare two exact button variants: Seimitsu PS-14-G (30 mm) vs PS-14-D (24 mm)
  const ps14g = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');
  const ps14d = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-d' }, 'button');
  const previewG = required(
    deckMachiningPlan(tmnt, 'mm', { previewControl: { key: btnKey, machining: ps14g.machining } }),
  );
  const previewD = required(
    deckMachiningPlan(tmnt, 'mm', { previewControl: { key: btnKey, machining: ps14d.machining } }),
  );

  // Preview must NEVER mutate the original cabinet
  assert.equal(await cabinetCodec.serialize(tmnt), baselineJson);

  const rowG = required(previewG.controls.find((r) => r.key === btnKey));
  const rowD = required(previewD.controls.find((r) => r.key === btnKey));
  assert.equal(rowG.state, 'measured');
  assert.equal(rowD.state, 'measured');
  assert.equal(rowG.provenance, 'variant');
  assert.equal(rowD.provenance, 'variant');
  assert.ok(rowG.hole !== null && rowD.hole !== null);
  assert.ok(Math.abs(rowG.hole * 25.4 - 30) < 1e-6);
  assert.ok(Math.abs(rowD.hole * 25.4 - 24) < 1e-6);
  assert.notEqual(rowG.hole, rowD.hole);
  assert.ok(rowG.operations.some((op) => op.includes('30 mm')));
  assert.ok(rowD.operations.some((op) => op.includes('24 mm')));
  // Sibling Player 2 controls stay unmeasured during Player 1 preview
  for (const r of previewG.controls.filter((item) => item.stationId === p2.id)) {
    assert.equal(r.state, 'unmeasured');
    assert.equal(r.hole, null);
  }

  // Compare two exact lever variants: Seimitsu LS-32 SE (97x65 mm) vs LS-32-01 SS (91.6x59 mm)
  const ls32se = machiningFromHardware({ catalog: 'lever', id: 'seimitsu-ls-32-se' }, 'stick');
  const ls32ss = machiningFromHardware({ catalog: 'lever', id: 'seimitsu-ls-32-01-ss' }, 'stick');
  const previewSe = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: ls32se.machining },
    }),
  );
  const previewSs = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: ls32ss.machining },
    }),
  );
  assert.equal(await cabinetCodec.serialize(tmnt), baselineJson);

  const rowSe = required(previewSe.controls.find((r) => r.key === stickKey));
  const rowSs = required(previewSs.controls.find((r) => r.key === stickKey));
  assert.equal(rowSe.state, 'incomplete');
  assert.equal(rowSs.state, 'incomplete');
  assert.equal(rowSe.hole, null);
  assert.equal(rowSs.hole, null);
  assert.ok(rowSe.plate && rowSs.plate);
  assert.ok(Math.abs(rowSe.plate.width * 25.4 - 97) < 1e-6);
  assert.ok(Math.abs(rowSe.plate.depth * 25.4 - 65) < 1e-6);
  assert.ok(Math.abs(rowSs.plate.width * 25.4 - 91.6) < 1e-6);
  assert.ok(Math.abs(rowSs.plate.depth * 25.4 - 59) < 1e-6);
  assert.ok(rowSe.unresolved.some((u) => /opening|bore/i.test(u)));
  assert.ok(rowSe.unresolved.some((u) => /mount/i.test(u)));
  assert.ok(rowSe.unresolved.some((u) => /underside/i.test(u)));
  assert.equal(rowSe.operations.length, 0, 'incomplete lever without bore schedules no cuts');

  // Entering a measured shaft bore upgrades LS-32 SE from incomplete -> measured (variant+manual)
  const completedLever: ControlMachining = { ...ls32se.machining, hole: 24 / 25.4 };
  const previewDone = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: completedLever },
    }),
  );
  const rowDone = required(previewDone.controls.find((r) => r.key === stickKey));
  assert.equal(rowDone.state, 'measured');
  assert.equal(rowDone.provenance, 'variant+manual');
  assert.ok(!rowDone.unresolved.some((u) => /through-opening/i.test(u)));
  assert.ok(rowDone.unresolved.some((u) => /mount/i.test(u)));
});

void test('Manual unlinked measurements, incomplete entries, and visible-diameter isolation for wheel, spinner, and trackball', async () => {
  // 1. Steering wheel (solo-wheel): no catalog options, 10 in visible rim never becomes bore
  const wheelCab = await preset('solo-wheel');
  assert.deepEqual(controlHardwareOptions('wheel'), []);
  const wStation = required(wheelCab.players?.stations[0]);
  const wheel = required(wStation.controls.find((q) => q.kind === 'wheel'));
  assert.equal(wheel.diameter, 10);
  const wheelKey = deckControlKey(wStation.id, wheel.id);

  const initialWheelPlan = required(deckMachiningPlan(wheelCab, 'in'));
  const initialWheelRow = required(initialWheelPlan.controls.find((r) => r.key === wheelKey));
  assert.equal(initialWheelRow.state, 'unmeasured');
  assert.equal(initialWheelRow.hole, null);
  assert.equal(initialWheelRow.visibleDiameter, 10);

  // Incomplete manual entry on wheel (plate only, no bore) stays incomplete with hole === null
  const incompleteWheel: ControlMachining = {
    hole: null,
    plate: { width: 4.5, depth: 4.5, offsetX: 0, offsetY: 0, angle: 0, thickness: 0.125 },
  };
  const incPlan = required(
    deckMachiningPlan(wheelCab, 'in', {
      previewControl: { key: wheelKey, machining: incompleteWheel },
    }),
  );
  const incRow = required(incPlan.controls.find((r) => r.key === wheelKey));
  assert.equal(incRow.state, 'incomplete');
  assert.equal(incRow.provenance, 'manual');
  assert.equal(incRow.hole, null);
  assert.ok(incRow.unresolved.some((u) => /opening.*required/i.test(u)));

  // Complete unlinked manual wheel machining with bore, mounts, recess, and underside
  const manualWheel: ControlMachining = {
    hole: 1.5,
    recess: { diameter: 2.25, depth: 0.1875, offsetX: 0, offsetY: 0 },
    plate: { width: 4.5, depth: 4.5, offsetX: 0, offsetY: 0, angle: 0, thickness: 0.125 },
    mounts: {
      pattern: '4-bolt wheel housing',
      holes: [
        { dx: -1.75, dy: -1.75, diameter: 0.25, kind: 'through', depth: null },
        { dx: 1.75, dy: -1.75, diameter: 0.25, kind: 'through', depth: null },
        { dx: -1.75, dy: 1.75, diameter: 0.25, kind: 'blind', depth: 0.35 },
        {
          dx: 1.75,
          dy: 1.75,
          diameter: 0.25,
          kind: 'through',
          depth: null,
          slot: { length: 0.5, angle: 90 },
        },
      ],
    },
    underside: { width: 5.5, depth: 5.5, height: 3.5, offsetX: 0, offsetY: 0.25, angle: 0 },
  };
  const wheelDraft = extractDeckMachiningDraft(wheelCab);
  wheelDraft.controls[wheelKey] = manualWheel;
  const savedWheel = applyDeckMachining(wheelCab, wheelDraft);
  const savedWheelPlan = required(deckMachiningPlan(savedWheel, 'in'));
  const savedWheelRow = required(savedWheelPlan.controls.find((r) => r.key === wheelKey));
  assert.equal(savedWheelRow.state, 'measured');
  assert.equal(savedWheelRow.provenance, 'manual');
  assert.equal(savedWheelRow.hole, 1.5);
  assert.equal(savedWheelRow.visibleDiameter, 10);
  assert.equal(savedWheelRow.mounts?.holes.length, 4);
  assert.equal(savedWheelRow.underside?.height, 3.5);
  assert.equal(savedWheelRow.localThickness, (wheelCab.players?.thickness ?? 0.75) - 0.1875);

  // 2. Spinner (tempest): accessory size (38 mm / 160 mm) NEVER becomes bore
  const tempest = await preset('tempest');
  const spStation = required(tempest.players?.stations[0]);
  const spinner = required(spStation.controls.find((q) => q.kind === 'spinner'));
  const spKey = deckControlKey(spStation.id, spinner.id);
  const spOpt = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-spintrak/mini-wheel' },
    'spinner',
  );
  assert.equal(spOpt.machining.hole, null);
  const spPlan = required(
    deckMachiningPlan(tempest, 'mm', {
      previewControl: { key: spKey, machining: spOpt.machining },
    }),
  );
  const spRow = required(spPlan.controls.find((r) => r.key === spKey));
  assert.equal(spRow.state, 'incomplete');
  assert.equal(spRow.hole, null);
  assert.ok(spRow.unresolved.some((u) => /visible size is not a bore/i.test(u)));

  // 3. Trackball (tee): U-Trak trim vs no-trim never derives bore from 3 in ball diameter
  const tee = await preset('tee');
  const tbStation = required(tee.players?.stations[0]);
  const tb = required(tbStation.controls.find((q) => q.kind === 'trackball'));
  const tbKey = deckControlKey(tbStation.id, tb.id);
  const uTrakNoTrim = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' },
    'trackball',
  );
  const uTrakTrim = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-u-trak/with-trim-mm' },
    'trackball',
  );
  assert.notEqual(uTrakNoTrim.machining.hole, tb.diameter);
  assert.notEqual(uTrakTrim.machining.hole, tb.diameter);
  assert.ok(
    uTrakNoTrim.machining.hole !== null && Math.abs(uTrakNoTrim.machining.hole * 25.4 - 82) < 1e-6,
  );
  assert.ok(
    uTrakTrim.machining.hole !== null && Math.abs(uTrakTrim.machining.hole * 25.4 - 86) < 1e-6,
  );
  const tbPlan = required(
    deckMachiningPlan(tee, 'mm', {
      previewControl: { key: tbKey, machining: uTrakTrim.machining },
    }),
  );
  const tbRow = required(tbPlan.controls.find((r) => r.key === tbKey));
  assert.equal(tbRow.state, 'measured');
  assert.ok(tbRow.unresolved.some((u) => /approximate/i.test(u)));
  assert.ok(tbRow.unresolved.some((u) => /blind inserts/i.test(u)));
  // Cross-kind resolution stays rejected
  assert.equal(
    resolveControlHardware({ catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' }, 'spinner'),
    null,
  );
});

void test('Single-player edit preserves sibling stations, custom top outline, pitch, floor stand, artwork, and supports undo/redo/reopen', async () => {
  const baseTmnt = await preset('tmnt');
  // Custom top geometry.thickness (0.5 in) overrides players.thickness (0.75 in) for depth checks
  const thinTop = geometryChange(structuredClone(baseTmnt), {
    ...required(cabinetGeometry(baseTmnt)),
    thickness: 0.5,
    custom: ['top'],
  });
  const ts0 = required(thinTop.players?.stations[0]);
  const tb0 = required(ts0.controls.find((q) => q.kind === 'button'));
  const thinPlan = required(
    deckMachiningPlan(thinTop, 'in', {
      draft: {
        controls: {
          [deckControlKey(ts0.id, tb0.id)]: {
            hole: 1.18,
            recess: { diameter: 1.5, depth: 0.6, offsetX: 0, offsetY: 0 },
          },
        },
      },
    }),
  );
  assert.equal(thinPlan.target.thickness, 0.5);
  const thinRow = required(thinPlan.controls.find((r) => r.controlId === tb0.id));
  assert.equal(thinRow.state, 'conflict');
  assert.equal(thinRow.localThickness, null);
  assert.ok(thinRow.conflicts.some((cf) => cf.kind === 'thickness'));

  const baseGeo = required(cabinetGeometry(baseTmnt));
  const customTop = baseGeo.top.map((pt, idx) =>
    idx === 2 || idx === 3 ? { ...pt, x: pt.x * 1.08, y: pt.y + 1.25 } : pt,
  );
  const tmnt = geometryChange(baseTmnt, { ...baseGeo, top: customTop });
  assert.equal(customLayer(tmnt, 'top'), true);

  const p1 = required(tmnt.players?.stations[0]);
  const p2 = required(tmnt.players?.stations[1]);
  const p3 = required(tmnt.players?.stations[2]);
  const p4 = required(tmnt.players?.stations[3]);
  const b1 = required(p1.controls.find((q) => q.kind === 'button'));
  const b2 = required(p1.controls.filter((q) => q.kind === 'button')[1]);
  const key1 = deckControlKey(p1.id, b1.id);

  const ps14g = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');
  const draft = extractDeckMachiningDraft(tmnt);
  draft.controls[key1] = {
    ...ps14g.machining,
    recess: { diameter: 1.5, depth: 0.2, offsetX: 0.05, offsetY: -0.05 },
  };
  const pocket: DeckPocket = {
    id: 'p1-wiring-relief',
    label: 'Player 1 relief',
    x: 8,
    y: 6,
    width: 4,
    height: 3,
    radius: 0.25,
    depth: 0.2,
  };
  draft.pockets = [pocket];

  const beforeJson = await cabinetCodec.serialize(tmnt);
  const history = new CabinetHistory();
  history.record(tmnt);

  // Cancel / no-op draft returns original reference & byte-identical JSON
  assert.equal(applyDeckMachining(tmnt, extractDeckMachiningDraft(tmnt)), tmnt);
  assert.equal(await cabinetCodec.serialize(tmnt), beforeJson);

  // Apply edit to Player 1 only
  const edited = applyDeckMachining(tmnt, draft);
  history.record(edited, 'Machining · Player deck');

  // Verify no second controller created and all layout/artwork/shape/pitch preserved
  assert.equal(edited.source, null);
  assert.equal(edited.mount, undefined);
  assert.equal(customLayer(edited, 'top'), true);
  assert.deepEqual(edited.geometry, tmnt.geometry);
  assert.equal(inspectShell(edited.shell).pitch, inspectShell(tmnt.shell).pitch);
  assert.deepEqual(edited.surfaces, tmnt.surfaces);
  assert.equal(edited.players?.mode, tmnt.players?.mode);
  assert.equal(edited.players?.stations[0]?.id, p1.id);
  assert.equal(edited.players?.stations[0]?.artwork, p1.artwork);
  assert.equal(edited.players?.stations[0]?.angle, p1.angle);
  assert.deepEqual(
    edited.players?.stations[0]?.controls.find((q) => q.id === b2.id),
    b2,
  );
  assert.deepEqual(edited.players?.stations[1], p2);
  assert.deepEqual(edited.players?.stations[2], p3);
  assert.deepEqual(edited.players?.stations[3], p4);

  // Undo / Redo via CabinetHistory
  assert.equal(history.canUndo, true);
  const undone = required(history.entries[history.index - 1]?.doc);
  assert.equal(await cabinetCodec.serialize(undone), beforeJson);
  const redone = required(history.entries[history.index]?.doc);
  const editedJson = await cabinetCodec.serialize(redone);

  // Reopen via JSON parse preserves exact IDs, pitch, geometry, artwork, machining & pockets
  const reopened = await cabinetCodec.parse(editedJson);
  assert.equal(await cabinetCodec.serialize(reopened), editedJson);
  assert.deepEqual(extractDeckMachiningDraft(reopened), draft);

  // Integrated Open pedestal with #709 floor stand & removable bartop/opposed preserve mode & stand
  const pedestalBase = await preset('pedestal');
  const pedDraft = structuredClone(pedestalBase);
  required(pedDraft.equipment?.display).stand = exampleFloorStand(pedestalBase);
  const pedStand = await validateCabinet(pedDraft);
  const pedP1 = required(pedStand.players?.stations[0]);
  const pedBtn = required(pedP1.controls.find((q) => q.kind === 'button'));
  const pedEdit = extractDeckMachiningDraft(pedStand);
  pedEdit.controls[deckControlKey(pedP1.id, pedBtn.id)] = ps14g.machining;
  const pedApplied = applyDeckMachining(pedStand, pedEdit);
  assert.equal(pedApplied.players?.mode, 'integrated');
  assert.deepEqual(pedApplied.equipment?.display?.stand, pedStand.equipment?.display?.stand);
  assert.equal(pedApplied.source, null);
  assert.equal(pedApplied.mount, undefined);

  for (const removableId of ['bartop', 'opposed'] as const) {
    const cab = await preset(removableId);
    const target = required(deckMachiningTarget(cab));
    assert.equal(target.mode, 'removable');
    const st = required(cab.players?.stations[0]);
    const ctl = required(st.controls.find((q) => q.kind === 'button'));
    const d = extractDeckMachiningDraft(cab);
    d.controls[deckControlKey(st.id, ctl.id)] = { hole: 28 / 25.4 };
    const next = applyDeckMachining(cab, d);
    assert.equal(next.players?.mode, 'removable');
    assert.equal(next.source, null);
    assert.equal(next.mount, undefined);
  }

  // Twin dock & Dock 32/43 stay completely independent pinned Design panels
  for (const dockId of ['dock', 'dock-32', 'dock-43'] as const) {
    const dockCab = await preset(dockId);
    assert.equal(deckMachiningTarget(dockCab), null);
    assert.equal(deckMachiningPlan(dockCab, 'in'), null);
    assert.equal(machiningTargets(dockCab).length, 2);
  }
});

void test('Rotating a player station preserves control IDs and machining while rigidly transforming deck coordinates', async () => {
  const tmnt = await preset('tmnt');
  const p1 = required(tmnt.players?.stations[0]);
  const stick = required(p1.controls.find((q) => q.kind === 'stick'));
  const key = deckControlKey(p1.id, stick.id);
  const machining: ControlMachining = {
    hardware: { catalog: 'lever', id: 'seimitsu-ls-32-se' },
    hole: 24 / 25.4,
    recess: { diameter: 2.0, depth: 0.25, offsetX: 0.1, offsetY: -0.05 },
    plate: { width: 97 / 25.4, depth: 65 / 25.4, offsetX: 0.05, offsetY: 0.1, angle: 10 },
    mounts: {
      pattern: '4-slot',
      holes: [
        {
          dx: 1.25,
          dy: -0.75,
          diameter: 0.2,
          kind: 'blind',
          depth: 0.35,
          slot: { length: 0.45, angle: 25 },
        },
      ],
    },
    underside: { width: 4.0, depth: 3.0, height: 1.75, offsetX: -0.1, offsetY: 0.2, angle: -15 },
  };
  const draft = extractDeckMachiningDraft(tmnt);
  draft.controls[key] = machining;
  const before = applyDeckMachining(tmnt, draft);
  const beforePlan = required(deckMachiningPlan(before, 'in'));
  const beforeRow = required(beforePlan.controls.find((r) => r.key === key));

  // Rotate Player 1 from 12° -> 35°
  const rotatedDraft = structuredClone(before);
  const rotStation = required(rotatedDraft.players?.stations[0]);
  assert.equal(rotStation.angle, 12);
  rotStation.angle = 35;
  const after = await validateCabinet(rotatedDraft);

  // Control ID and stored station-local machining are preserved unchanged
  const afterStation = required(after.players?.stations[0]);
  const afterStick = required(afterStation.controls.find((q) => q.id === stick.id));
  assert.equal(afterStation.id, p1.id);
  assert.deepEqual(afterStick.machining, machining);

  // Resolved deck coordinates track stationScene(after) and rigid rotation within 1e-9 in
  const afterScene = required(stationScene(after));
  const afterPlan = required(deckMachiningPlan(after, 'in'));
  const afterRow = required(afterPlan.controls.find((r) => r.key === key));
  const placed = required(afterScene.controls.find((c) => c.control.id === stick.id));

  assert.ok(afterRow.x !== null && afterRow.u !== null);
  assert.ok(Math.abs(afterRow.x - placed.x) < 1e-9);
  assert.ok(Math.abs(afterRow.u - placed.u) < 1e-9);
  assert.notEqual(beforeRow.x, afterRow.x);
  assert.notEqual(beforeRow.u, afterRow.u);
  assert.equal(afterRow.angle, 35);
  assert.equal(afterRow.plate?.angle, 45);
  assert.equal(afterRow.mounts?.holes[0]?.slot?.angle, 60);
  assert.equal(afterRow.underside?.angle, 20);

  const expectedMount = required(
    stationLocalToDeck(afterStation, required(stick.x) + 1.25, required(stick.up) - 0.75, 25),
  );
  assert.ok(Math.abs(required(afterRow.mounts?.holes[0]).x - expectedMount.x) < 1e-9);
  assert.ok(Math.abs(required(afterRow.mounts?.holes[0]).u - expectedMount.u) < 1e-9);

  // External conflict hook injection marks affected control as conflict without mutating cabinet
  const externalConflicts: DeckConflict[] = [
    { kind: 'underside', stationId: p1.id, controlId: stick.id, message: 'Underside clears rail.' },
  ];
  const withConflicts = required(deckMachiningPlan(after, 'in', { conflicts: externalConflicts }));
  const conflictRow = required(withConflicts.controls.find((r) => r.key === key));
  assert.equal(conflictRow.state, 'conflict');
  assert.equal(conflictRow.conflicts.length, 1);
});
