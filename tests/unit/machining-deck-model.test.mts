import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec, validateCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { exampleFloorStand } from '../../.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  applyDeckMachining,
  deckMachiningTarget,
  machiningTargets,
} from '../../.build/editor/editor/machining-cabinet.mjs';
import {
  applyDeckMachiningDraft,
  controlHardwareOptions,
  deckControlKey,
  deckMachiningPlan,
  extractDeckMachiningDraft,
  machiningFromHardware,
  resolveControlHardware,
  stationLocalToDeck,
  validateControlMachining,
  validateDeckPockets,
  type ControlMachining,
  type DeckConflict,
  type DeckPocket,
} from '../../.build/editor/editor/machining-deck-model.mjs';
import { stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import { validatePlayers } from '../../.build/editor/editor/station-model.mjs';
import { required } from '../tooling-helpers.mts';

const preset = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

void test('All 51 presets stay byte-identical with 48 deck targets, 3 dock presets null, and 6 unchanged dock panels', async () => {
  assert.equal(legends.length, 51);
  let deckPresetCount = 0;
  let dockPresetCount = 0;
  let totalStationControls = 0;
  let totalDockPanels = 0;

  for (const legend of legends) {
    const built = await preset(legend.id);
    const serialized = await cabinetCodec.serialize(built);
    const reopened = await cabinetCodec.parse(serialized);
    assert.equal(await cabinetCodec.serialize(reopened), serialized, legend.id);
    assert.ok(!serialized.includes('"machining"'), legend.id + ' must omit empty machining');
    assert.ok(!serialized.includes('"pockets"'), legend.id + ' must omit empty pockets');

    const pinned = machiningTargets(built);
    const deck = deckMachiningTarget(built);
    const plan = deckMachiningPlan(built, 'in');

    if (built.players) {
      deckPresetCount++;
      assert.ok(deck, legend.id + ' should expose a deck target');
      assert.equal(deck.kind, 'deck');
      assert.equal(deck.id, 'players');
      assert.equal(deck.mode, built.players.mode);
      assert.equal(deck.width, built.players.width);
      assert.equal(deck.depth, built.players.depth);
      assert.equal(deck.thickness, built.players.thickness);
      assert.equal(deck.stationCount, built.players.stations.length);
      const count = built.players.stations.reduce((n, s) => n + s.controls.length, 0);
      assert.equal(deck.controlCount, count);
      assert.equal(pinned.length, 0, legend.id + ' station preset should have no pinned targets');
      assert.ok(plan, legend.id + ' should build a deck machining plan');
      assert.equal(plan.summary.total, count);
      assert.equal(plan.summary.unmeasured, count);
      assert.equal(plan.summary.measured, 0);
      assert.equal(plan.summary.incomplete, 0);
      assert.equal(plan.summary.conflict, 0);
      for (const item of plan.controls) {
        assert.equal(item.state, 'unmeasured');
        assert.equal(item.provenance, 'none');
        assert.equal(item.hole, null);
        assert.ok(item.unresolved.length > 0);
      }
      totalStationControls += count;
    } else {
      dockPresetCount++;
      assert.equal(deck, null, legend.id + ' dock preset should have null deck target');
      assert.equal(plan, null, legend.id + ' dock preset should have null deck plan');
      assert.equal(pinned.length, 2, legend.id + ' dock preset should keep 2 independent panels');
      totalDockPanels += pinned.length;
    }
  }

  assert.equal(deckPresetCount, 48);
  assert.equal(dockPresetCount, 3);
  assert.equal(totalStationControls, 550);
  assert.equal(totalDockPanels, 6);
});

void test('Rotated deck coordinates match stationScene(c) within 1e-9 in across 4P, 6P wide, pedestal+#709, removable, wheel, trackball, and spinner presets', async () => {
  const pedestalBase = await preset('pedestal');
  const pedestalDraft = structuredClone(pedestalBase);
  const pedestalDisplay = required(pedestalDraft.equipment?.display);
  pedestalDisplay.stand = exampleFloorStand(pedestalBase);
  const pedestalWithStand = await validateCabinet(pedestalDraft);
  assert.equal(pedestalWithStand.equipment?.display?.stand?.arrangement, 'floor');

  const cases = [
    { id: 'tmnt', doc: await preset('tmnt'), mode: 'integrated' as const },
    { id: 'xmen', doc: await preset('xmen'), mode: 'integrated' as const },
    { id: 'pedestal-stand', doc: pedestalWithStand, mode: 'integrated' as const },
    { id: 'bartop', doc: await preset('bartop'), mode: 'removable' as const },
    { id: 'opposed', doc: await preset('opposed'), mode: 'removable' as const },
    { id: 'solo-wheel', doc: await preset('solo-wheel'), mode: 'integrated' as const },
    { id: 'tee', doc: await preset('tee'), mode: 'integrated' as const },
    { id: 'tempest', doc: await preset('tempest'), mode: 'integrated' as const },
  ];

  for (const entry of cases) {
    const target = required(deckMachiningTarget(entry.doc));
    assert.equal(target.mode, entry.mode, entry.id);
    if (entry.id === 'xmen') assert.ok((target.width ?? 0) > 80, 'xmen wide deck > 80 in');
    const scene = required(stationScene(entry.doc));
    const plan = required(deckMachiningPlan(entry.doc, 'in'));
    const byId = new Map(scene.controls.map((item) => [item.control.id, item]));
    for (const row of plan.controls) {
      const placed = required(byId.get(row.controlId));
      assert.ok(row.x !== null && row.u !== null, entry.id + ' center resolved');
      assert.ok(Math.abs(row.x - placed.x) < 1e-9, entry.id + ' x parity');
      assert.ok(Math.abs(row.u - placed.u) < 1e-9, entry.id + ' u parity');
    }
  }

  // Verify rigid-body rotation of bore, recess, plate, mount hole/slot, and underside before & after rotating Player 1 on tmnt.
  const tmnt = await preset('tmnt');
  const p1 = required(tmnt.players?.stations[0]);
  const stick = required(p1.controls[0]);
  const key = deckControlKey(p1.id, stick.id);
  const measured: ControlMachining = {
    hole: 0.945,
    recess: { diameter: 2.25, depth: 0.2, offsetX: 0.125, offsetY: -0.0625 },
    plate: { width: 3.82, depth: 2.56, offsetX: 0.05, offsetY: -0.1, angle: 15 },
    mounts: {
      pattern: 'manual-4',
      holes: [
        { dx: -1.5, dy: -0.75, diameter: 0.2, kind: 'through', depth: null },
        {
          dx: 1.5,
          dy: 0.75,
          diameter: 0.2,
          kind: 'blind',
          depth: 0.35,
          slot: { length: 0.45, angle: 30 },
        },
      ],
    },
    underside: { width: 4.1, depth: 3.1, height: 1.8, offsetX: -0.2, offsetY: 0.15, angle: -20 },
  };
  const draft = extractDeckMachiningDraft(tmnt);
  draft.controls[key] = measured;
  const beforeRot = applyDeckMachining(tmnt, draft);

  const checkRigid = (doc: typeof beforeRot, expectedStationAngle: number) => {
    const scene = required(stationScene(doc));
    const plan = required(deckMachiningPlan(doc, 'in'));
    const row = required(plan.controls.find((item) => item.key === key));
    const placed = required(scene.controls.find((item) => item.control.id === stick.id));
    const station = required(doc.players?.stations[0]);
    assert.equal(station.angle, expectedStationAngle);
    assert.ok(row.x !== null && row.u !== null);
    assert.ok(Math.abs(row.x - placed.x) < 1e-9);
    assert.ok(Math.abs(row.u - placed.u) < 1e-9);
    assert.equal(row.angle, expectedStationAngle);

    // Check exact rotated feature transforms via stationLocalToDeck
    const cx = required(stick.x);
    const cu = required(stick.up);
    const expRecess = required(stationLocalToDeck(station, cx + 0.125, cu - 0.0625, 0));
    assert.ok(row.recess);
    assert.ok(Math.abs(row.recess.x - expRecess.x) < 1e-9);
    assert.ok(Math.abs(row.recess.u - expRecess.u) < 1e-9);
    assert.ok(
      Math.abs(
        Math.hypot(row.recess.x - row.x, row.recess.u - row.u) - Math.hypot(0.125, -0.0625),
      ) < 1e-9,
    );

    const expPlate = required(stationLocalToDeck(station, cx + 0.05, cu - 0.1, 15));
    assert.ok(row.plate);
    assert.ok(Math.abs(row.plate.x - expPlate.x) < 1e-9);
    assert.ok(Math.abs(row.plate.u - expPlate.u) < 1e-9);
    assert.ok(Math.abs(row.plate.angle - expPlate.angle) < 1e-9);

    const mounts = required(row.mounts);
    assert.equal(mounts.holes.length, 2);
    const expHole0 = required(stationLocalToDeck(station, cx - 1.5, cu - 0.75, 0));
    const expHole1 = required(stationLocalToDeck(station, cx + 1.5, cu + 0.75, 30));
    const h0 = required(mounts.holes[0]);
    const h1 = required(mounts.holes[1]);
    assert.ok(Math.abs(h0.x - expHole0.x) < 1e-9);
    assert.ok(Math.abs(h0.u - expHole0.u) < 1e-9);
    assert.ok(Math.abs(h1.x - expHole1.x) < 1e-9);
    assert.ok(Math.abs(h1.u - expHole1.u) < 1e-9);
    assert.ok(Math.abs(required(h1.slot).angle - expHole1.angle) < 1e-9);

    const expUnder = required(stationLocalToDeck(station, cx - 0.2, cu + 0.15, -20));
    assert.ok(row.underside);
    assert.ok(Math.abs(row.underside.x - expUnder.x) < 1e-9);
    assert.ok(Math.abs(row.underside.u - expUnder.u) < 1e-9);
    assert.ok(Math.abs(row.underside.angle - expUnder.angle) < 1e-9);
    return row;
  };

  const rowAt12 = checkRigid(beforeRot, 12);
  const rotatedDraft = structuredClone(beforeRot);
  required(rotatedDraft.players?.stations[0]).angle = 37;
  const afterRot = await validateCabinet(rotatedDraft);
  const rowAt37 = checkRigid(afterRot, 37);
  assert.notEqual(rowAt12.x, rowAt37.x);
  assert.notEqual(rowAt12.plate?.angle, rowAt37.plate?.angle);
  assert.notEqual(rowAt12.mounts?.holes[1]?.slot?.angle, rowAt37.mounts?.holes[1]?.slot?.angle);
});

void test('Hardware variant resolution preserves exact catalog evidence and never derives bores from visible diameters', async () => {
  // Exact button variants: Seimitsu PS-14-G (30 mm) vs PS-14-D (24 mm)
  const ps14g = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');
  const ps14d = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-d' }, 'button');
  assert.ok(ps14g.machining.hole !== null && ps14d.machining.hole !== null);
  assert.ok(Math.abs(ps14g.machining.hole - 30 / 25.4) < 1e-9);
  assert.ok(Math.abs(ps14d.machining.hole - 24 / 25.4) < 1e-9);
  assert.notEqual(ps14g.machining.hole, ps14d.machining.hole);
  assert.equal(ps14g.machining.underside, undefined);
  assert.ok(ps14g.unresolved.some((note) => /underside/i.test(note)));

  // Exact lever variants: Seimitsu LS-32 SE (97x65 mm) vs LS-32-01 SS (91.6x59 mm)
  const ls32se = machiningFromHardware({ catalog: 'lever', id: 'seimitsu-ls-32-se' }, 'stick');
  const ls32ss = machiningFromHardware({ catalog: 'lever', id: 'seimitsu-ls-32-01-ss' }, 'stick');
  assert.equal(ls32se.machining.hole, null);
  assert.equal(ls32ss.machining.hole, null);
  assert.ok(ls32se.machining.plate && ls32ss.machining.plate);
  assert.ok(Math.abs(ls32se.machining.plate.width - 97 / 25.4) < 1e-9);
  assert.ok(Math.abs(ls32se.machining.plate.depth - 65 / 25.4) < 1e-9);
  assert.ok(Math.abs(ls32ss.machining.plate.width - 91.6 / 25.4) < 1e-9);
  assert.ok(Math.abs(ls32ss.machining.plate.depth - 59 / 25.4) < 1e-9);
  assert.equal(ls32se.machining.mounts, undefined);
  assert.ok(ls32se.unresolved.some((note) => /opening|bore/i.test(note)));
  assert.ok(ls32se.unresolved.some((note) => /mount/i.test(note)));

  // Incomplete button variant (range-only or undocumented opening) keeps hole === null
  const qanbaKs = machiningFromHardware({ catalog: 'button', id: 'qanba-gravity-ks-30' }, 'button');
  assert.equal(qanbaKs.machining.hole, null);
  assert.ok(qanbaKs.unresolved.some((note) => /30.*30\.5|range|opening/i.test(note)));

  const crown203a = machiningFromHardware({ catalog: 'button', id: 'crown-cwb-203-a' }, 'button');
  assert.equal(crown203a.machining.hole, null);
  assert.ok(crown203a.unresolved.some((note) => /opening|bore/i.test(note)));

  // Ultimarc U-Trak trim vs no-trim: distinct openings, never 3 in ball diameter, blind inserts unresolved
  const noTrim = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' },
    'trackball',
  );
  const withTrim = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-u-trak/with-trim-mm' },
    'trackball',
  );
  assert.ok(noTrim.machining.hole !== null && withTrim.machining.hole !== null);
  assert.ok(Math.abs(noTrim.machining.hole - 82 / 25.4) < 1e-9);
  assert.ok(Math.abs(withTrim.machining.hole - 86 / 25.4) < 1e-9);
  assert.notEqual(noTrim.machining.hole, 3);
  assert.equal(noTrim.machining.mounts, undefined);
  assert.ok(noTrim.unresolved.some((note) => /blind|insert|mount/i.test(note)));
  // Cross-deck-kind (trackball ref on spinner) must not resolve
  assert.equal(
    resolveControlHardware({ catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' }, 'spinner'),
    null,
  );

  // Ultimarc SpinTrak spinner: visible accessory diameter (38 mm / 160 mm) must NEVER become hole
  const spintrak = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-spintrak/medium-sculptured' },
    'spinner',
  );
  const miniWheel = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-spintrak/mini-wheel' },
    'spinner',
  );
  assert.equal(spintrak.machining.hole, null);
  assert.equal(miniWheel.machining.hole, null);
  assert.ok(spintrak.unresolved.some((note) => /bore|opening/i.test(note)));

  // Steering wheel: no catalog options; visible 10 in rim diameter never becomes hole
  assert.deepEqual(controlHardwareOptions('wheel'), []);
  assert.equal(
    resolveControlHardware({ catalog: 'lever', id: 'seimitsu-ls-32-se' }, 'wheel'),
    null,
  );
  assert.throws(() =>
    machiningFromHardware({ catalog: 'lever', id: 'seimitsu-ls-32-se' }, 'wheel'),
  );
  const racer = await preset('solo-wheel');
  const wheelStation = required(racer.players?.stations[0]);
  const wheelControl = required(wheelStation.controls.find((q) => q.kind === 'wheel'));
  assert.equal(wheelControl.diameter, 10);
  const racerPlan = required(deckMachiningPlan(racer, 'in'));
  const wheelRow = required(racerPlan.controls.find((item) => item.controlId === wheelControl.id));
  assert.equal(wheelRow.hole, null);
  assert.equal(wheelRow.state, 'unmeasured');
  assert.equal(wheelRow.visibleDiameter, 10);

  // Plan states: variant measured, variant incomplete, unlinked manual, variant+manual, conflict
  const tmnt = await preset('tmnt');
  const p1 = required(tmnt.players?.stations[0]);
  const stick1 = required(p1.controls.find((q) => q.kind === 'stick'));
  const btn1 = required(p1.controls.find((q) => q.kind === 'button'));
  const btn2 = required(p1.controls.filter((q) => q.kind === 'button')[1]);
  const aux1 = required(p1.controls.find((q) => q.kind === 'aux'));
  const draft = extractDeckMachiningDraft(tmnt);
  draft.controls[deckControlKey(p1.id, stick1.id)] = ls32se.machining; // incomplete (no bore)
  draft.controls[deckControlKey(p1.id, btn1.id)] = ps14g.machining; // variant measured
  draft.controls[deckControlKey(p1.id, btn2.id)] = { hole: 1.125 }; // unlinked manual measured
  draft.controls[deckControlKey(p1.id, aux1.id)] = {
    ...ps14d.machining,
    recess: { diameter: 1.4, depth: 0.25, offsetX: 0, offsetY: 0 },
  }; // variant+manual

  const conflicts: DeckConflict[] = [
    {
      kind: 'edge',
      stationId: p1.id,
      controlId: btn2.id,
      message: 'Test edge conflict.',
    },
  ];
  const evaluated = required(deckMachiningPlan(tmnt, 'mm', { draft, conflicts }));
  const rowOf = (id: string) => required(evaluated.controls.find((r) => r.controlId === id));
  assert.equal(rowOf(stick1.id).state, 'incomplete');
  assert.equal(rowOf(stick1.id).provenance, 'variant');
  assert.equal(rowOf(btn1.id).state, 'measured');
  assert.equal(rowOf(btn1.id).provenance, 'variant');
  assert.equal(rowOf(btn2.id).state, 'conflict');
  assert.equal(rowOf(btn2.id).provenance, 'manual');
  assert.equal(rowOf(btn2.id).conflicts.length, 1);
  assert.equal(rowOf(aux1.id).state, 'measured');
  assert.equal(rowOf(aux1.id).provenance, 'variant+manual');
  assert.equal(rowOf(aux1.id).localThickness, 0.5);
  assert.equal(evaluated.summary.incomplete, 1);
  assert.equal(evaluated.summary.conflict, 1);
  assert.equal(evaluated.summary.measured, 2);
  assert.equal(evaluated.summary.unmeasured, evaluated.summary.total - 4);
});

void test('Preview leaves cabinet unmutated; applying Player 1 edit preserves Player 2, IDs, artwork, pitch, no source/mount, wide pockets, and JSON round-trip', async () => {
  const xmen = await preset('xmen');
  const originalJson = await cabinetCodec.serialize(xmen);
  const p1 = required(xmen.players?.stations[0]);
  const p2 = required(xmen.players?.stations[1]);
  const c1 = required(p1.controls.find((q) => q.kind === 'button'));
  const key1 = deckControlKey(p1.id, c1.id);
  const ps14g = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');

  // Preview must not mutate original cabinet or sibling controls
  const preview = required(
    deckMachiningPlan(xmen, 'mm', {
      previewControl: { key: key1, machining: ps14g.machining },
    }),
  );
  assert.equal(await cabinetCodec.serialize(xmen), originalJson);
  assert.equal(required(preview.controls.find((r) => r.key === key1)).state, 'measured');
  assert.equal(preview.summary.measured, 1);
  assert.equal(preview.summary.unmeasured, preview.summary.total - 1);

  // No-op apply returns identical cabinet reference
  const noop = applyDeckMachining(xmen, extractDeckMachiningDraft(xmen));
  assert.equal(noop, xmen);

  // Apply edit to Player 1 + wide deck pocket (beyond 60 in!) on 86.5 in xmen deck
  const draft = extractDeckMachiningDraft(xmen);
  draft.controls[key1] = ps14g.machining;
  const widePocket: DeckPocket = {
    id: 'p6-relief',
    label: 'Player 6 relief pocket',
    x: 76,
    y: 7.5,
    width: 10,
    height: 5,
    radius: 0.25,
    depth: 0.25,
  };
  draft.pockets = [widePocket];
  const updated = applyDeckMachiningDraft(xmen, draft);
  assert.equal(await cabinetCodec.serialize(xmen), originalJson);
  assert.equal(updated.source, null);
  assert.equal(updated.mount, undefined);
  assert.deepEqual(updated.surfaces, xmen.surfaces);
  assert.deepEqual(updated.shell, xmen.shell);
  assert.equal(updated.players?.mode, xmen.players?.mode);
  assert.deepEqual(updated.players?.stations[1], p2);
  assert.equal(updated.players?.stations[0]?.id, p1.id);
  assert.equal(updated.players?.stations[0]?.artwork, p1.artwork);
  assert.equal(updated.players?.stations[0]?.x, p1.x);
  assert.equal(updated.players?.stations[0]?.up, p1.up);
  assert.equal(updated.players?.stations[0]?.angle, p1.angle);
  assert.equal(updated.players?.stations[0]?.controls[1]?.id, p1.controls[1]?.id);
  assert.deepEqual(updated.players?.pockets, [widePocket]);

  // JSON serialize / parse round-trip preserves exact data
  const savedJson = await cabinetCodec.serialize(updated);
  const reopened = await cabinetCodec.parse(savedJson);
  assert.equal(await cabinetCodec.serialize(reopened), savedJson);
  assert.deepEqual(extractDeckMachiningDraft(reopened), draft);

  // Clearing machining and pockets restores byte-identical original cabinet JSON
  const cleared = applyDeckMachining(reopened, { controls: {}, pockets: [] });
  assert.equal(await cabinetCodec.serialize(cleared), originalJson);

  // Applying machining to Open pedestal with active #709 floor stand preserves stand intact
  const pedestalBase = await preset('pedestal');
  const pedestalDraft = structuredClone(pedestalBase);
  required(pedestalDraft.equipment?.display).stand = exampleFloorStand(pedestalBase);
  const pedestalStand = await validateCabinet(pedestalDraft);
  const pedP1 = required(pedestalStand.players?.stations[0]);
  const pedBtn = required(pedP1.controls.find((q) => q.kind === 'button'));
  const pedEdit = extractDeckMachiningDraft(pedestalStand);
  pedEdit.controls[deckControlKey(pedP1.id, pedBtn.id)] = ps14g.machining;
  const pedUpdated = applyDeckMachining(pedestalStand, pedEdit);
  assert.deepEqual(pedUpdated.equipment?.display?.stand, pedestalStand.equipment?.display?.stand);
  assert.equal(pedUpdated.source, null);
  assert.equal(pedUpdated.mount, undefined);
  const pedReopened = await cabinetCodec.parse(await cabinetCodec.serialize(pedUpdated));
  assert.deepEqual(pedReopened.equipment?.display?.stand, pedestalStand.equipment?.display?.stand);
});

void test('Runtime validators reject malformed, out-of-range, cross-kind, and untrusted imported JSON cleanly', async () => {
  // Empty machining normalizes to undefined
  assert.equal(validateControlMachining(undefined, 'button'), undefined);
  assert.equal(validateControlMachining({ hole: null }, 'button'), undefined);
  assert.equal(validateControlMachining({ hardware: null, hole: null }, 'button'), undefined);
  assert.equal(validateDeckPockets(undefined), undefined);
  assert.equal(validateDeckPockets([]), undefined);

  // Cross-kind hardware refs rejected
  assert.throws(() =>
    validateControlMachining(
      { hardware: { catalog: 'lever', id: 'seimitsu-ls-32-se' }, hole: null },
      'button',
    ),
  );
  assert.throws(() =>
    validateControlMachining(
      { hardware: { catalog: 'button', id: 'seimitsu-ps-14-g' }, hole: null },
      'stick',
    ),
  );
  assert.throws(() =>
    validateControlMachining(
      { hardware: { catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' }, hole: null },
      'button',
    ),
  );
  assert.throws(() =>
    validateControlMachining(
      { hardware: { catalog: 'lever', id: 'seimitsu-ls-32-se' }, hole: null },
      'wheel',
    ),
  );

  // Malformed / injection / non-finite / out-of-range / getter inputs rejected
  const withGetter = Object.defineProperty({}, 'hole', {
    enumerable: true,
    get() {
      return 1;
    },
  });
  for (const bad of [
    null,
    '1.125',
    [],
    {},
    withGetter,
    { hole: NaN },
    { hole: Infinity },
    { hole: 0 },
    { hole: -1 },
    { hole: 100 },
    { hole: 1, extra: true },
    { hole: null, hardware: { catalog: 'button', id: '<svg onload=1>' } },
    { hole: null, hardware: { catalog: 'deck', id: 'missing-slash' } },
    { hole: 1, recess: { diameter: 0, depth: 0.1, offsetX: 0, offsetY: 0 } },
    { hole: 1, recess: { diameter: 2, depth: -0.1, offsetX: 0, offsetY: 0 } },
    { hole: 1, plate: { width: 2, depth: 2, offsetX: 0, offsetY: 0, angle: 999 } },
    { hole: 1, mounts: { pattern: 'empty', holes: [] } },
    {
      hole: 1,
      mounts: {
        pattern: 'bad-blind',
        holes: [{ dx: 1, dy: 0, diameter: 0.2, kind: 'blind', depth: null }],
      },
    },
    {
      hole: 1,
      mounts: {
        pattern: 'bad-through',
        holes: [{ dx: 1, dy: 0, diameter: 0.2, kind: 'through', depth: 0.25 }],
      },
    },
    {
      hole: 1,
      mounts: {
        pattern: 'bad-slot',
        holes: [
          {
            dx: 1,
            dy: 0,
            diameter: 0.25,
            kind: 'through',
            depth: null,
            slot: { length: 0.25, angle: 0 },
          },
        ],
      },
    },
    {
      hole: 1,
      underside: { width: 2, depth: 2, height: 0, offsetX: 0, offsetY: 0, angle: 0 },
    },
  ]) {
    assert.throws(() => validateControlMachining(bad, 'stick'), 'must reject invalid machining');
  }

  // Invalid pockets rejected
  const validPocket: DeckPocket = {
    id: 'p1',
    label: 'Relief',
    x: 10,
    y: 5,
    width: 4,
    height: 3,
    radius: 0.25,
    depth: 0.25,
  };
  assert.deepEqual(validateDeckPockets([validPocket], 30, 12), [validPocket]);
  for (const badPockets of [
    'not-array',
    [validPocket, validPocket], // duplicate id
    [{ ...validPocket, id: 'bad id!' }],
    [{ ...validPocket, label: 'Line\nBreak' }],
    [{ ...validPocket, radius: 2 }], // exceeds min(width, height)/2 = 1.5
    [{ ...validPocket, width: 600 }],
    [{ ...validPocket, depth: 0 }],
    [{ ...validPocket, x: NaN }],
    [{ ...validPocket, extra: 1 }],
  ]) {
    assert.throws(() => validateDeckPockets(badPockets, 30, 12), 'must reject invalid pockets');
  }

  // validatePlayers rejects cross-kind machining (e.g. if control kind changed without clearing machining)
  const tmnt = await preset('tmnt');
  const badPlayers = structuredClone(required(tmnt.players));
  const stick = required(badPlayers.stations[0]?.controls[0]);
  assert.equal(stick.kind, 'stick');
  stick.machining = { hardware: { catalog: 'button', id: 'seimitsu-ps-14-g' }, hole: 30 / 25.4 };
  assert.throws(() => validatePlayers(badPlayers));

  // Matching-kind malformed / injection IDs rejected directly by regex validation
  assert.throws(() =>
    validateControlMachining(
      { hole: null, hardware: { catalog: 'button', id: '<svg onload=1>' } },
      'button',
    ),
  );
  assert.throws(() =>
    validateControlMachining(
      { hole: null, hardware: { catalog: 'deck', id: 'missing-slash' } },
      'trackball',
    ),
  );

  // Unknown-but-syntactically-valid catalog ID, missing station angle, and blind op on unknown thickness remain incomplete
  const missingCoordDraft = structuredClone(tmnt);
  const s0 = required(missingCoordDraft.players?.stations[0]);
  const btn0 = required(s0.controls.find((q) => q.kind === 'button'));
  s0.angle = null;
  const unknownRefKey = deckControlKey(s0.id, btn0.id);
  const edgePlan = required(
    deckMachiningPlan(missingCoordDraft, 'in', {
      previewControl: {
        key: unknownRefKey,
        machining: {
          hardware: { catalog: 'button', id: 'retired-future-button-99' },
          hole: 1.1811,
          recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
        },
      },
    }),
  );
  const edgeRow = required(edgePlan.controls.find((r) => r.key === unknownRefKey));
  assert.equal(edgeRow.state, 'incomplete');
  assert.equal(edgeRow.x, null);
  assert.equal(edgeRow.u, null);
  assert.equal(edgeRow.recess, null);
  assert.ok(edgeRow.unresolved.some((u) => /unavailable/i.test(u)));
  assert.ok(edgeRow.unresolved.some((u) => /coordinates/i.test(u)));

  const noThickDraft = structuredClone(tmnt);
  required(noThickDraft.players).thickness = null;
  const blindPlan = required(
    deckMachiningPlan(noThickDraft, 'in', {
      previewControl: {
        key: unknownRefKey,
        machining: {
          hole: 1.1811,
          recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
        },
      },
    }),
  );
  const blindRow = required(blindPlan.controls.find((r) => r.key === unknownRefKey));
  assert.equal(blindRow.state, 'incomplete');
  assert.equal(blindRow.localThickness, null);
  assert.ok(blindRow.unresolved.some((u) => /thickness/i.test(u)));

  // applyDeckMachining rejects unknown/stale control keys
  assert.throws(() => applyDeckMachining(tmnt, { controls: { 'missing:control': { hole: 1 } } }));
});

void test('Invalid blind depths and non-containing recesses are rejected or marked conflict without scheduling impossible cuts', async () => {
  // Recess must strictly exceed and fully contain a known through-opening
  for (const bad of [
    { hole: 1.5, recess: { diameter: 1.5, depth: 0.2, offsetX: 0, offsetY: 0 } },
    { hole: 1.5, recess: { diameter: 1.25, depth: 0.2, offsetX: 0, offsetY: 0 } },
    { hole: 1.0, recess: { diameter: 1.5, depth: 0.2, offsetX: 0.25, offsetY: 0 } },
    { hole: 1.0, recess: { diameter: 1.5, depth: 0.2, offsetX: 0.2, offsetY: 0.2 } },
  ]) {
    assert.throws(() => validateControlMachining(bad, 'button'));
  }

  // Off-center recess that fully contains the opening with positive margin is valid
  const contained = validateControlMachining(
    { hole: 1.0, recess: { diameter: 1.5, depth: 0.2, offsetX: 0.2, offsetY: 0 } },
    'button',
  );
  assert.equal(contained?.recess?.offsetX, 0.2);

  // Recess entered while hole === null is accepted by schema, but withholds localThickness in plan
  const recessOnly = validateControlMachining(
    { hole: null, recess: { diameter: 1.5, depth: 0.2, offsetX: 0, offsetY: 0 } },
    'button',
  );
  assert.ok(recessOnly?.recess);

  const tmnt = await preset('tmnt'); // 0.75 in deck stock
  assert.equal(tmnt.players?.thickness, 0.75);
  const p1 = required(tmnt.players?.stations[0]);
  const p2 = required(tmnt.players?.stations[1]);
  const p1Buttons = p1.controls.filter((q) => q.kind === 'button');
  const p2Buttons = p2.controls.filter((q) => q.kind === 'button');
  const b0 = required(p1Buttons[0]);
  const b1 = required(p1Buttons[1]);
  const b2 = required(p2Buttons[0]);
  const b3 = required(p2Buttons[1]);

  const draft = extractDeckMachiningDraft(tmnt);
  draft.controls[deckControlKey(p1.id, b0.id)] = recessOnly;
  draft.controls[deckControlKey(p1.id, b1.id)] = {
    hole: 1.1811,
    recess: { diameter: 1.6, depth: 0.75, offsetX: 0, offsetY: 0 }, // equals 0.75 in stock
  };
  draft.controls[deckControlKey(p2.id, b2.id)] = {
    hole: 1.1811,
    recess: { diameter: 1.6, depth: 0.9, offsetX: 0, offsetY: 0 }, // exceeds 0.75 in stock
  };
  draft.controls[deckControlKey(p2.id, b3.id)] = {
    hole: 1.1811,
    mounts: {
      pattern: 'mixed',
      holes: [
        { dx: -1, dy: 0, diameter: 0.2, kind: 'through', depth: null },
        { dx: 0, dy: 1, diameter: 0.2, kind: 'blind', depth: 0.35 },
        { dx: 1, dy: 0, diameter: 0.2, kind: 'blind', depth: 0.75 }, // impossible blind depth
      ],
    },
  };

  // Evaluate WITHOUT any external Stream B conflicts
  const plan = required(deckMachiningPlan(tmnt, 'in', { draft }));
  const rowOf = (id: string) => required(plan.controls.find((r) => r.controlId === id));

  const r0 = rowOf(b0.id);
  assert.equal(r0.state, 'incomplete');
  assert.equal(r0.localThickness, null);

  for (const id of [b1.id, b2.id]) {
    const r = rowOf(id);
    assert.equal(r.state, 'conflict');
    assert.equal(r.localThickness, null);
    assert.ok(r.conflicts.some((c) => c.kind === 'thickness'));
    assert.ok(r.operations.some((op) => op.startsWith('Through opening')));
    assert.ok(!r.operations.some((op) => op.startsWith('Blind recess')));
  }

  const r3 = rowOf(b3.id);
  assert.equal(r3.state, 'conflict');
  assert.equal(r3.localThickness, null);
  assert.ok(
    r3.conflicts.some((c) => c.kind === 'thickness' && c.message.includes('Blind mount 3')),
  );
  assert.ok(r3.operations.some((op) => op.startsWith('Through mount')));
  assert.equal(
    r3.operations.filter((op) => op.startsWith('Blind mount')).length,
    1,
    'only the valid 0.35 in blind mount should be scheduled',
  );

  // Too-deep shared DeckPocket covering two buttons emits one pocket-level conflict and marks both conflict
  const basePlan = required(deckMachiningPlan(tmnt, 'in'));
  const baseB0 = required(basePlan.controls.find((r) => r.controlId === b0.id));
  const baseB1 = required(basePlan.controls.find((r) => r.controlId === b1.id));
  const deepPocket: DeckPocket = {
    id: 'deep-shared',
    label: 'Too-deep pocket',
    x: (required(baseB0.x) + required(baseB1.x)) / 2,
    y: (required(baseB0.u) + required(baseB1.u)) / 2,
    width: Math.abs(required(baseB0.x) - required(baseB1.x)) + 4,
    height: Math.abs(required(baseB0.u) - required(baseB1.u)) + 4,
    radius: 0.25,
    depth: 0.75,
  };
  const pocketPlan = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: {
        controls: {
          [deckControlKey(p1.id, b0.id)]: { hole: 30 / 25.4 },
          [deckControlKey(p1.id, b1.id)]: { hole: 30 / 25.4 },
        },
        pockets: [deepPocket],
      },
    }),
  );
  assert.equal(
    pocketPlan.conflicts.filter((c) => c.kind === 'thickness' && c.pocketId === deepPocket.id)
      .length,
    1,
  );
  for (const id of [b0.id, b1.id]) {
    const row = required(pocketPlan.controls.find((r) => r.controlId === id));
    assert.equal(row.state, 'conflict');
    assert.equal(row.localThickness, null);
    assert.ok(row.conflicts.some((c) => c.kind === 'thickness' && c.pocketId === deepPocket.id));
    assert.ok(!row.operations.some((op) => op.startsWith('Uses pocket')));
  }
});

void test('wrapAngle preserves exact fractional angles, rounds slot angles in operations, and transforms rigidly across negative/right/180/fractional angles', async () => {
  // Zero floating-point drift for in-range fractional angles and canonical (-180, 180] wrapping
  assert.equal(required(stationLocalToDeck({ x: 10, up: 5, angle: 12.1 }, 1, -0.5, 0)).angle, 12.1);
  assert.equal(
    required(stationLocalToDeck({ x: 10, up: 5, angle: -37.3 }, 1, -0.5, 0)).angle,
    -37.3,
  );
  assert.equal(required(stationLocalToDeck({ x: 10, up: 5, angle: -180 }, 0, 0, 0)).angle, 180);
  assert.equal(required(stationLocalToDeck({ x: 10, up: 5, angle: 180 }, 0, 0, 0)).angle, 180);
  assert.equal(required(stationLocalToDeck({ x: 10, up: 5, angle: 170 }, 0, 0, 30)).angle, -160);
  assert.equal(required(stationLocalToDeck({ x: 10, up: 5, angle: -170 }, 0, 0, -30)).angle, 160);
  assert.ok(Object.is(required(stationLocalToDeck({ x: 10, up: 5, angle: -0 }, 0, 0, 0)).angle, 0));

  const featurePack: ControlMachining = {
    hole: 0.945,
    recess: { diameter: 2.0, depth: 0.2, offsetX: 0.15, offsetY: -0.1 },
    plate: { width: 3.8, depth: 2.5, offsetX: -0.1, offsetY: 0.12, angle: 17.5 },
    mounts: {
      pattern: 'slot-pair',
      holes: [
        {
          dx: 1.25,
          dy: -0.5,
          diameter: 0.2,
          kind: 'through',
          depth: null,
          slot: { length: 0.4, angle: 0.2 },
        },
      ],
    },
    underside: { width: 4.0, depth: 3.0, height: 1.5, offsetX: 0.2, offsetY: 0.25, angle: -22.5 },
  };

  const verifyStationTransform = async (
    baseDoc: Awaited<ReturnType<typeof preset>>,
    stationIndex: number,
    forcedAngle?: number,
  ) => {
    const docDraft = structuredClone(baseDoc);
    const station = required(docDraft.players?.stations[stationIndex]);
    if (forcedAngle !== undefined) station.angle = forcedAngle;
    const ctrl = required(station.controls[0]);
    const key = deckControlKey(station.id, ctrl.id);
    const doc = await validateCabinet(docDraft);
    const liveStation = required(doc.players?.stations[stationIndex]);
    const plan = required(
      deckMachiningPlan(doc, 'in', {
        previewControl: { key, machining: featurePack },
      }),
    );
    const row = required(plan.controls.find((r) => r.key === key));
    const scene = required(stationScene(doc));
    const placed = required(scene.controls.find((item) => item.control.id === ctrl.id));
    assert.ok(row.x !== null && row.u !== null);
    assert.ok(Math.abs(row.x - placed.x) < 1e-9);
    assert.ok(Math.abs(row.u - placed.u) < 1e-9);

    const cx = required(ctrl.x);
    const cu = required(ctrl.up);
    const expOrigin = required(stationLocalToDeck(liveStation, cx, cu, 0));
    assert.equal(row.angle, expOrigin.angle);

    const expRecess = required(stationLocalToDeck(liveStation, cx + 0.15, cu - 0.1, 0));
    assert.ok(row.recess);
    assert.ok(Math.abs(row.recess.x - expRecess.x) < 1e-9);
    assert.ok(Math.abs(row.recess.u - expRecess.u) < 1e-9);
    assert.ok(
      Math.abs(Math.hypot(row.recess.x - row.x, row.recess.u - row.u) - Math.hypot(0.15, -0.1)) <
        1e-9,
    );

    const expPlate = required(stationLocalToDeck(liveStation, cx - 0.1, cu + 0.12, 17.5));
    assert.ok(row.plate);
    assert.ok(Math.abs(row.plate.x - expPlate.x) < 1e-9);
    assert.ok(Math.abs(row.plate.u - expPlate.u) < 1e-9);
    assert.equal(row.plate.angle, expPlate.angle);

    const expHole = required(stationLocalToDeck(liveStation, cx + 1.25, cu - 0.5, 0.2));
    const h0 = required(row.mounts?.holes[0]);
    assert.ok(Math.abs(h0.x - expHole.x) < 1e-9);
    assert.ok(Math.abs(h0.u - expHole.u) < 1e-9);
    assert.equal(required(h0.slot).angle, expHole.angle);

    const expUnder = required(stationLocalToDeck(liveStation, cx + 0.2, cu + 0.25, -22.5));
    assert.ok(row.underside);
    assert.ok(Math.abs(row.underside.x - expUnder.x) < 1e-9);
    assert.ok(Math.abs(row.underside.u - expUnder.u) < 1e-9);
    assert.equal(row.underside.angle, expUnder.angle);
    return row;
  };

  // Negative angle (-12° on tmnt P4), right angles (+90°/-90° on opposed), 180°, and fractional angles (12.1°, -37.3°)
  const tmnt = await preset('tmnt');
  assert.equal(tmnt.players?.stations[3]?.angle, -12);
  await verifyStationTransform(tmnt, 3);

  const opposed = await preset('opposed');
  await verifyStationTransform(opposed, 0, 90);
  await verifyStationTransform(opposed, 1, -90);
  await verifyStationTransform(tmnt, 0, 180);

  const rowFracPos = await verifyStationTransform(tmnt, 0, 12.1);
  assert.equal(rowFracPos.angle, 12.1);
  assert.ok(
    rowFracPos.operations.some((op) => op.includes('@ 12.3°')),
    'slot angle 12.1 + 0.2 should be cleanly formatted as 12.3° without float noise',
  );
  const rowFracNeg = await verifyStationTransform(tmnt, 0, -37.3);
  assert.equal(rowFracNeg.angle, -37.3);

  // Fallback angle when control coordinates are null still wraps -180 to 180
  const nullCoordDraft = structuredClone(tmnt);
  const st0 = required(nullCoordDraft.players?.stations[0]);
  st0.angle = -180;
  required(st0.controls[0]).x = null;
  const nullCoordDoc = await validateCabinet(nullCoordDraft);
  const nullPlan = required(deckMachiningPlan(nullCoordDoc, 'in'));
  const nullRow = required(nullPlan.controls.find((r) => r.controlId === st0.controls[0]?.id));
  assert.equal(nullRow.x, null);
  assert.equal(nullRow.angle, 180);
});

void test('Lever, trackball, and OSC disclosures plus inch-basis option labels follow published hardware evidence', async () => {
  // Inch-basis trackball options display inches instead of converting to mm
  const tbOpts = controlHardwareOptions('trackball');
  const byRef = (id: string) => required(tbOpts.find((o) => o.ref.id === id));
  assert.equal(byRef('ultimarc-u-trak/without-trim-in').summary, 'Ø 3.25 in bore');
  assert.equal(byRef('ultimarc-u-trak/with-trim-in').summary, 'Ø 3.375 in bore');
  assert.equal(byRef('ultimarc-u-trak/with-trim-alternate-in').summary, 'Ø 3.5 in bore');
  assert.equal(byRef('ultimarc-u-trak/without-trim-mm').summary, 'Ø 82 mm bore');

  const tmnt = await preset('tmnt'); // 0.75 in deck
  const p1 = required(tmnt.players?.stations[0]);
  const stick = required(p1.controls.find((q) => q.kind === 'stick'));
  const btn = required(p1.controls.find((q) => q.kind === 'button'));
  const stickKey = deckControlKey(p1.id, stick.id);
  const btnKey = deckControlKey(p1.id, btn.id);

  // IST Alpha lever: manual hole below 35 mm minimum emits panel minimum disclosure; at 35 mm clears it
  const alphaBase = machiningFromHardware({ catalog: 'lever', id: 'ist-alpha-45r' }, 'stick');
  assert.equal(alphaBase.machining.hole, null);
  const alphaSmall = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: { ...alphaBase.machining, hole: 30 / 25.4 } },
    }),
  );
  const alphaSmallRow = required(alphaSmall.controls.find((r) => r.key === stickKey));
  assert.ok(alphaSmallRow.disclosures.some((d) => /35 mm panel minimum/i.test(d)));

  const alphaOk = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: { ...alphaBase.machining, hole: 35 / 25.4 } },
    }),
  );
  const alphaOkRow = required(alphaOk.controls.find((r) => r.key === stickKey));
  assert.ok(!alphaOkRow.disclosures.some((d) => /35 mm panel minimum/i.test(d)));
  assert.ok(!alphaOkRow.unresolved.some((u) => /^Through-opening/i.test(u)));

  // iL lever: baseline 35 mm has no divergence; manual override emits 35 mm callout divergence
  const ilBase = machiningFromHardware({ catalog: 'lever', id: 'il-a03442' }, 'stick');
  assert.ok(ilBase.machining.hole !== null && Math.abs(ilBase.machining.hole - 35 / 25.4) < 1e-9);
  const ilMatch = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: ilBase.machining },
    }),
  );
  const ilMatchRow = required(ilMatch.controls.find((r) => r.key === stickKey));
  assert.equal(ilMatchRow.state, 'measured');
  assert.ok(!ilMatchRow.disclosures.some((d) => /differs/i.test(d)));

  const ilOverride = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: { ...ilBase.machining, hole: 32 / 25.4 } },
    }),
  );
  const ilOverrideRow = required(ilOverride.controls.find((r) => r.key === stickKey));
  assert.ok(ilOverrideRow.disclosures.some((d) => /differs.*35 mm callout/i.test(d)));

  // Ultimarc U-Trak: dual mm/in thickness limits preserved; 0.75 in does NOT falsely exceed max; divergence disclosed
  const utrakHw = required(
    resolveControlHardware({ catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' }, 'trackball'),
  );
  assert.equal(utrakHw.panelThicknessMm, null);
  assert.deepEqual(utrakHw.maxPanelThickness, { mm: 19, inches: 0.75, approximate: false });

  const tee = await preset('tee');
  const teeStation = required(tee.players?.stations[0]);
  const tb = required(teeStation.controls.find((q) => q.kind === 'trackball'));
  const tbKey = deckControlKey(teeStation.id, tb.id);
  const utrakBase = machiningFromHardware(
    { catalog: 'deck', id: 'ultimarc-u-trak/without-trim-mm' },
    'trackball',
  );

  // 0.75 in deck: unit limits disagree (19.05 mm vs 19 mm / 0.75 in), does NOT falsely say exceeds max
  const tee075Draft = structuredClone(tee);
  required(tee075Draft.players).thickness = 0.75;
  const tee075 = await validateCabinet(tee075Draft);
  const tbAt075 = required(
    deckMachiningPlan(tee075, 'in', {
      previewControl: { key: tbKey, machining: { ...utrakBase.machining, hole: 84 / 25.4 } },
    }),
  );
  const tbRow075 = required(tbAt075.controls.find((r) => r.key === tbKey));
  assert.ok(tbRow075.disclosures.some((d) => /differs.*selected option/i.test(d)));
  assert.ok(tbRow075.disclosures.some((d) => /19 mm \/ 0\.75 in.*disagree/i.test(d)));
  assert.ok(!tbRow075.disclosures.some((d) => /exceeds 19 mm \/ 0\.75 in max/i.test(d)));

  // 1.0 in deck: exceeds both mm and in limits
  const tee100Draft = structuredClone(tee);
  required(tee100Draft.players).thickness = 1.0;
  const tee100 = await validateCabinet(tee100Draft);
  const tbAt100 = required(
    deckMachiningPlan(tee100, 'in', {
      previewControl: { key: tbKey, machining: utrakBase.machining },
    }),
  );
  const tbRow100 = required(tbAt100.controls.find((r) => r.key === tbKey));
  assert.ok(tbRow100.disclosures.some((d) => /exceeds 19 mm \/ 0\.75 in max/i.test(d)));

  // 0.5 in deck: within both limits (no thickness disclosure)
  const tee050Draft = structuredClone(tee);
  required(tee050Draft.players).thickness = 0.5;
  const tee050 = await validateCabinet(tee050Draft);
  const tbAt050 = required(
    deckMachiningPlan(tee050, 'in', {
      previewControl: { key: tbKey, machining: utrakBase.machining },
    }),
  );
  const tbRow050 = required(tbAt050.controls.find((r) => r.key === tbKey));
  assert.ok(!tbRow050.disclosures.some((d) => /exceeds|disagree/i.test(d)));

  // OSC button (holeDiameterMm: null, geometricMaxPanelMm: 6): disclosed at 0.75 in;
  // pocket withholds localThickness while hole is null, and clears ceiling once measured hole is contained
  const osc = machiningFromHardware({ catalog: 'button', id: 'osc-osbmx-v2-30' }, 'button');
  assert.equal(osc.machining.hole, null);
  const oscFull = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: btnKey, machining: osc.machining },
    }),
  );
  const oscFullRow = required(oscFull.controls.find((r) => r.key === btnKey));
  assert.ok(oscFullRow.disclosures.some((d) => /6 mm CAD thread ceiling/i.test(d)));

  const reliefPocket: DeckPocket = {
    id: 'osc-relief',
    label: 'OSC relief',
    x: required(oscFullRow.x),
    y: required(oscFullRow.u),
    width: 3,
    height: 3,
    radius: 0.25,
    depth: 0.55, // leaves 0.20 in = 5.08 mm <= 6 mm
  };
  const oscUnknownHole = required(
    deckMachiningPlan(tmnt, 'mm', {
      draft: { controls: { [btnKey]: osc.machining }, pockets: [reliefPocket] },
    }),
  );
  assert.equal(
    required(oscUnknownHole.controls.find((r) => r.key === btnKey)).localThickness,
    null,
    'pocket cannot compute localThickness while opening diameter is unknown',
  );

  const oscRelieved = required(
    deckMachiningPlan(tmnt, 'mm', {
      draft: {
        controls: { [btnKey]: { ...osc.machining, hole: 30 / 25.4 } },
        pockets: [reliefPocket],
      },
    }),
  );
  const oscRelievedRow = required(oscRelieved.controls.find((r) => r.key === btnKey));
  assert.ok(Math.abs(required(oscRelievedRow.localThickness) - 0.2) < 1e-9);
  assert.ok(!oscRelievedRow.disclosures.some((d) => /CAD thread ceiling/i.test(d)));
});

void test('ControlPlate.thickness, covering DeckPocket localThickness, and prototype/ID/measure guards behave cleanly', async () => {
  const tmnt = await preset('tmnt'); // 0.75 in deck
  const p1 = required(tmnt.players?.stations[0]);
  const stick = required(p1.controls.find((q) => q.kind === 'stick'));
  const btn = required(p1.controls.find((q) => q.kind === 'button'));
  const stickKey = deckControlKey(p1.id, stick.id);
  const btnKey = deckControlKey(p1.id, btn.id);

  // ControlPlate.thickness: populated from Seimitsu LS-32 SE (1.6 mm) and manual entry clears unresolved note on IST Alpha
  const ls32se = machiningFromHardware({ catalog: 'lever', id: 'seimitsu-ls-32-se' }, 'stick');
  assert.ok(
    ls32se.machining.plate?.thickness != null &&
      Math.abs(ls32se.machining.plate.thickness - 1.6 / 25.4) < 1e-9,
  );
  const lsPlan = required(
    deckMachiningPlan(tmnt, 'mm', {
      previewControl: { key: stickKey, machining: ls32se.machining },
    }),
  );
  const lsRow = required(lsPlan.controls.find((r) => r.key === stickKey));
  assert.equal(lsRow.provenance, 'variant');
  assert.ok(lsRow.plate?.thickness != null && Math.abs(lsRow.plate.thickness - 1.6 / 25.4) < 1e-9);
  assert.ok(!lsRow.unresolved.some((u) => /plate thickness/i.test(u)));

  const alpha = machiningFromHardware({ catalog: 'lever', id: 'ist-alpha-45r' }, 'stick');
  assert.equal(alpha.machining.plate?.thickness, undefined);
  assert.ok(alpha.unresolved.some((u) => /plate thickness/i.test(u)));
  const alphaWithThick: ControlMachining = {
    ...alpha.machining,
    hole: 35 / 25.4,
    plate: { ...required(alpha.machining.plate), thickness: 0.063 },
  };
  const alphaApplied = applyDeckMachining(tmnt, { controls: { [stickKey]: alphaWithThick } });
  const alphaReopened = await cabinetCodec.parse(await cabinetCodec.serialize(alphaApplied));
  const alphaPlan = required(deckMachiningPlan(alphaReopened, 'in'));
  const alphaRow = required(alphaPlan.controls.find((r) => r.key === stickKey));
  assert.equal(alphaRow.plate?.thickness, 0.063);
  assert.equal(alphaRow.provenance, 'variant+manual');
  assert.ok(!alphaRow.unresolved.some((u) => /plate thickness/i.test(u)));

  // plate.thickness null normalizes to omitted; invalid values rejected
  const nullThick = validateControlMachining(
    { hole: 1, plate: { width: 3, depth: 2, offsetX: 0, offsetY: 0, angle: 0, thickness: null } },
    'stick',
  );
  assert.equal(nullThick?.plate?.thickness, undefined);
  for (const badThick of [0, -0.05, 2.5, NaN]) {
    assert.throws(() =>
      validateControlMachining(
        {
          hole: 1,
          plate: { width: 3, depth: 2, offsetX: 0, offsetY: 0, angle: 0, thickness: badThick },
        },
        'stick',
      ),
    );
  }

  // Covering DeckPocket reduces localThickness to 0.25 in (6.35 mm, inside GamerFinger 1–10 mm range)
  const screwBtn = machiningFromHardware(
    { catalog: 'button', id: 'gamerfinger-hbfs-24-g3-screw-black' },
    'button',
  );
  const barePlan = required(
    deckMachiningPlan(tmnt, 'in', {
      previewControl: { key: btnKey, machining: screwBtn.machining },
    }),
  );
  const bareRow = required(barePlan.controls.find((r) => r.key === btnKey));
  assert.equal(bareRow.localThickness, 0.75);
  assert.equal(bareRow.coveringPocketId, null);
  assert.ok(bareRow.disclosures.some((d) => /outside documented range/i.test(d)));

  const sharedPocket: DeckPocket = {
    id: 'p1-shared-relief',
    label: 'P1 shared relief',
    x: required(bareRow.x),
    y: required(bareRow.u),
    width: 3,
    height: 3,
    radius: 0.25,
    depth: 0.5,
  };
  const coveredPlan = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: { controls: { [btnKey]: screwBtn.machining }, pockets: [sharedPocket] },
    }),
  );
  const coveredRow = required(coveredPlan.controls.find((r) => r.key === btnKey));
  assert.equal(coveredRow.coveringPocketId, sharedPocket.id);
  assert.ok(Math.abs(required(coveredRow.localThickness) - 0.25) < 1e-9);
  assert.ok(coveredRow.operations.some((op) => op.startsWith('Uses pocket P1 shared relief')));
  assert.ok(!coveredRow.disclosures.some((d) => /outside documented range/i.test(d)));

  const ps14g = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');

  // External pocket-only conflict withholds localThickness and omits Uses pocket without falsely attaching to row.conflicts
  const pocketOnlyConflict = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: { controls: { [btnKey]: ps14g.machining }, pockets: [sharedPocket] },
      conflicts: [{ kind: 'pocket', pocketId: sharedPocket.id, message: 'Pocket crosses edge.' }],
    }),
  );
  const pocketOnlyRow = required(pocketOnlyConflict.controls.find((r) => r.key === btnKey));
  assert.equal(pocketOnlyRow.localThickness, null);
  assert.equal(pocketOnlyRow.conflicts.length, 0);
  assert.ok(!pocketOnlyRow.operations.some((op) => op.startsWith('Uses pocket')));

  // External pocket conflict targeting controlId marks conflict, withholds localThickness, and omits Uses pocket
  const controlPocketConflict = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: { controls: { [btnKey]: ps14g.machining }, pockets: [sharedPocket] },
      conflicts: [{ kind: 'pocket', controlId: btn.id, message: 'Pocket touches mount.' }],
    }),
  );
  const controlPocketRow = required(controlPocketConflict.controls.find((r) => r.key === btnKey));
  assert.equal(controlPocketRow.state, 'conflict');
  assert.equal(controlPocketRow.localThickness, null);
  assert.ok(!controlPocketRow.operations.some((op) => op.startsWith('Uses pocket')));

  // Partial pocket, two overlapping pockets, or individual recess overlapping pocket all withhold localThickness
  const partialPocket: DeckPocket = { ...sharedPocket, x: required(bareRow.x) + 1.5 };
  const partialPlan = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: { controls: { [btnKey]: ps14g.machining }, pockets: [partialPocket] },
    }),
  );
  assert.equal(required(partialPlan.controls.find((r) => r.key === btnKey)).localThickness, null);

  const overlapPlan = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: {
        controls: { [btnKey]: ps14g.machining },
        pockets: [sharedPocket, { ...sharedPocket, id: 'p1-shared-relief-2', label: 'Overlap' }],
      },
    }),
  );
  assert.equal(required(overlapPlan.controls.find((r) => r.key === btnKey)).localThickness, null);

  const recessOverlapPlan = required(
    deckMachiningPlan(tmnt, 'in', {
      draft: {
        controls: {
          [btnKey]: {
            ...ps14g.machining,
            recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
          },
        },
        pockets: [sharedPocket],
      },
    }),
  );
  assert.equal(
    required(recessOverlapPlan.controls.find((r) => r.key === btnKey)).localThickness,
    null,
  );

  // Covering pocket when deck thickness is unknown stays incomplete
  const noThickDraft = structuredClone(tmnt);
  required(noThickDraft.players).thickness = null;
  const unknownThickPocket = required(
    deckMachiningPlan(noThickDraft, 'in', {
      draft: { controls: { [btnKey]: ps14g.machining }, pockets: [sharedPocket] },
    }),
  );
  const unknownThickRow = required(unknownThickPocket.controls.find((r) => r.key === btnKey));
  assert.equal(unknownThickRow.state, 'incomplete');
  assert.equal(unknownThickRow.localThickness, null);
  assert.ok(unknownThickRow.unresolved.some((u) => /Deck thickness required/i.test(u)));

  // Object.hasOwn guard ignores prototype-inherited control entries in draft.controls
  const protoControls = Object.create({ [btnKey]: ps14g.machining }) as Record<
    string,
    ControlMachining | undefined
  >;
  const protoPlan = required(deckMachiningPlan(tmnt, 'in', { draft: { controls: protoControls } }));
  assert.equal(required(protoPlan.controls.find((r) => r.key === btnKey)).state, 'unmeasured');
  assert.equal(applyDeckMachiningDraft(tmnt, { controls: protoControls }), tmnt);

  // validatePlayers enforces pocket IDs are disjoint from station & control IDs
  const collideStation = structuredClone(required(tmnt.players));
  collideStation.pockets = [{ ...sharedPocket, id: p1.id }];
  assert.throws(() => validatePlayers(collideStation));

  const collideControl = structuredClone(required(tmnt.players));
  collideControl.pockets = [{ ...sharedPocket, id: btn.id }];
  assert.throws(() => validatePlayers(collideControl));

  // validatePlayers allows negative offset/distance and rejects negative eye/shoulder
  const signedOk = structuredClone(required(tmnt.players));
  required(signedOk.stations[0]).standing.offset = -4;
  required(signedOk.stations[0]).standing.distance = -2;
  const validatedSigned = validatePlayers(signedOk);
  assert.equal(validatedSigned.stations[0]?.standing.offset, -4);
  assert.equal(validatedSigned.stations[0]?.standing.distance, -2);

  const negEye = structuredClone(required(tmnt.players));
  required(negEye.stations[0]).standing.eye = -1;
  assert.throws(() => validatePlayers(negEye));

  const negShoulder = structuredClone(required(tmnt.players));
  required(negShoulder.stations[0]).standing.shoulder = -1;
  assert.throws(() => validatePlayers(negShoulder));
});
