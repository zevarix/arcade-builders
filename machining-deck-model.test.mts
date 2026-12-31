import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec, validateCabinet } from './.build/editor/editor/cabinet-model.mjs';
import { exampleFloorStand } from './.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import {
  applyDeckMachining,
  deckMachiningTarget,
  machiningTargets,
} from './.build/editor/editor/machining-cabinet.mjs';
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
} from './.build/editor/editor/machining-deck-model.mjs';
import { stationScene } from './.build/editor/editor/station-geometry.mjs';
import { validatePlayers } from './.build/editor/editor/station-model.mjs';
import { required } from './tests/tooling-helpers.mts';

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
