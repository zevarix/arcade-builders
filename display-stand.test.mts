import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examplePart } from './.build/editor/editor/accessory-catalog.mjs';
import { floorLevel } from './.build/editor/editor/accessory-geometry.mjs';
import {
  cabinetCodec,
  newCabinet,
  validateCabinet,
  type Cabinet,
} from './.build/editor/editor/cabinet-model.mjs';
import { lockingCasters } from './.build/editor/editor/caster-set.mjs';
import {
  cabinetEquipment,
  standFloorZ,
  standGeometry,
} from './.build/editor/editor/display-stand-geometry.mjs';
import {
  blankDisplayStand,
  exampleAttachedStand,
  exampleFloorStand,
  standEvidenceMissing,
  switchStandArrangement,
  validateDisplayStand,
  type DisplayStand,
} from './.build/editor/editor/display-stand-model.mjs';
import { bounds } from './.build/editor/editor/enclosure-installed.mjs';
import { createDraftStore, type DraftBackend } from './.build/editor/editor/enclosure-storage.mjs';
import {
  boxPoints,
  frame,
  geometry,
  separation,
} from './.build/editor/editor/equipment-geometry.mjs';
import { emptyEquipment, newDisplay, reviewKey } from './.build/editor/editor/equipment-model.mjs';
import { blankForm } from './.build/editor/editor/form-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { supportLift } from './.build/editor/editor/review-geometry.mjs';
import { cabinetPlan } from './.build/editor/editor/sheet-plan.mjs';
import { required } from './tests/tooling-helpers.mts';

const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, String(a) + ' vs ' + String(b));

async function legendById(id: string): Promise<Cabinet> {
  return buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
}

function withStand(c: Cabinet, stand: DisplayStand): Cabinet {
  const copy = structuredClone(c);
  const display = required(copy.equipment?.display);
  display.external = true;
  display.stand = stand;
  return copy;
}

function measuredEvidence(stand: DisplayStand): DisplayStand {
  return {
    ...stand,
    kind: stand.arrangement === 'floor' ? 'purchased' : 'custom',
    source: 'Shop measurements · verified 2026-12',
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts with washers',
    loadRatingKg: 50,
    standMassKg: 14.5,
    stabilityNote: 'Tip test passed with 10° tilt check on level floor.',
    ...(stand.arrangement === 'attached'
      ? { attachFasteners: '4 × 5/16-18 carriage bolts through backing plate' }
      : {}),
  };
}

function memoryBackend(): DraftBackend {
  let stored: string | undefined;
  return {
    read: () => Promise.resolve(stored),
    commit(expected, next) {
      if (stored !== expected) return Promise.reject(Error('Conflict'));
      stored = next;
      return Promise.resolve();
    },
  };
}

void test('validateDisplayStand enforces exact schema, bounds, arrangement isolation and strings', async () => {
  const pedestal = await legendById('pedestal');
  const floor = exampleFloorStand(pedestal);
  const attached = exampleAttachedStand(pedestal);

  assert.deepEqual(validateDisplayStand(blankDisplayStand('floor')), blankDisplayStand('floor'));
  assert.deepEqual(
    validateDisplayStand(blankDisplayStand('attached')),
    blankDisplayStand('attached'),
  );
  assert.deepEqual(validateDisplayStand(floor), floor);
  assert.deepEqual(validateDisplayStand(attached), attached);

  // Zero allowed on non-negative fields and signed fields; negative allowed on signed fields.
  const zeroAndSigned: DisplayStand = {
    ...floor,
    setback: 0,
    offsetX: -3.5,
    baseFrontOffset: -2,
    cableBend: 0,
    rearService: 0,
    source: 'a'.repeat(120),
  };
  assert.deepEqual(validateDisplayStand(zeroAndSigned), zeroAndSigned);
  const zeroAttachBottom: DisplayStand = { ...attached, attachBottom: 0 };
  assert.deepEqual(validateDisplayStand(zeroAttachBottom), zeroAttachBottom);

  // Paired post spacing strictly exceeding postWidth is accepted; null spacing/width also accepted.
  const pairedValid: DisplayStand = {
    ...floor,
    postCount: 2,
    postWidth: 2,
    postSpacing: 10,
  };
  assert.deepEqual(validateDisplayStand(pairedValid), pairedValid);
  assert.deepEqual(
    validateDisplayStand({ ...floor, postCount: 2, postWidth: 2, postSpacing: null }).postSpacing,
    null,
  );

  // Invalid inputs rejected.
  const invalidStands: unknown[] = [
    null,
    undefined,
    [],
    'floor',
    { ...floor, extraKey: 1 },
    (() => {
      const { setback: _removed, ...rest } = floor;
      void _removed;
      return rest;
    })(),
    { ...floor, arrangement: 'wall' },
    { ...floor, kind: 'certified' },
    { ...floor, postCount: 0 },
    { ...floor, postCount: 3 },
    { ...floor, postCount: 1.5 },
    { ...floor, postCount: 1, postSpacing: 12 },
    { ...floor, postCount: 2, postWidth: 4, postSpacing: 4 },
    { ...floor, postCount: 2, postWidth: 4, postSpacing: 3.5 },
    // Floor base fields must be null on 'attached'.
    { ...attached, baseWidth: 24 },
    { ...attached, baseDepth: 16 },
    { ...attached, baseHeight: 0.75 },
    { ...attached, baseFrontOffset: 0 },
    // Attachment fields must be null / '' on 'floor'.
    { ...floor, attachWidth: 16 },
    { ...floor, attachHeight: 14 },
    { ...floor, attachDepth: 3 },
    { ...floor, attachBottom: 0 },
    { ...floor, attachFasteners: 'M8 bolts' },
    // Bounds & sign checks.
    { ...floor, setback: -0.1 },
    { ...floor, setback: 1001 },
    { ...floor, offsetX: 1001 },
    { ...floor, offsetX: -1001 },
    { ...floor, postWidth: 0 },
    { ...floor, postDepth: 0 },
    { ...floor, postHeight: 0 },
    { ...floor, baseWidth: 0 },
    { ...floor, baseDepth: 0 },
    { ...floor, baseHeight: 0 },
    { ...floor, bracketWidth: 0 },
    { ...floor, bracketHeight: 0 },
    { ...floor, bracketDepth: 0 },
    { ...attached, attachWidth: 0 },
    { ...attached, attachHeight: 0 },
    { ...attached, attachDepth: 0 },
    { ...attached, attachBottom: -0.5 },
    { ...floor, coverWidth: 0 },
    { ...floor, coverHeight: 0 },
    { ...floor, coverDepth: 0 },
    { ...floor, channelWidth: 0 },
    { ...floor, channelDepth: 0 },
    { ...floor, cableBend: -0.5 },
    { ...floor, rearService: -0.5 },
    { ...floor, vesaWidth: 0 },
    { ...floor, vesaHeight: 0 },
    { ...floor, loadRatingKg: 0 },
    { ...floor, standMassKg: 0 },
    { ...floor, postHeight: Number.NaN },
    { ...floor, postHeight: Number.POSITIVE_INFINITY },
    { ...floor, postHeight: '58' },
    // Control chars and strings > 120 chars.
    { ...floor, source: 'line1\nline2' },
    { ...floor, fasteners: 'M8\u0000bolt' },
    { ...floor, stabilityNote: 'x'.repeat(121) },
    { ...attached, attachFasteners: 'bad\u007fchar' },
  ];
  for (const bad of invalidStands) assert.throws(() => validateDisplayStand(bad));

  // Stand requires external: true on Display.
  const upright = await newCabinet(true);
  const eq = emptyEquipment();
  eq.display = newDisplay();
  eq.display.stand = floor;
  await assert.rejects(
    validateCabinet({ ...upright, schemaVersion: 4 as const, equipment: eq }),
    /Display stand requires an external display\./,
  );
  // Explicit stand: null or external: false also rejected.
  const externalBad = structuredClone(pedestal);
  Object.assign(required(externalBad.equipment?.display), { stand: null });
  await assert.rejects(validateCabinet(externalBad));
  const externalFalse = structuredClone(pedestal);
  Object.assign(required(externalFalse.equipment?.display), { external: false, stand: floor });
  await assert.rejects(validateCabinet(externalFalse));
});

void test('all 51 presets stay unchanged without stand and keep inactive standGeometry', async () => {
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    assert.equal(c.equipment?.display?.stand, undefined, l.id);
    const sg = standGeometry(c);
    assert.equal(sg.active, false, l.id);
    assert.equal(sg.arrangement, null, l.id);
    assert.deepEqual(sg.parts, [], l.id);
    assert.deepEqual(sg.missing, [], l.id);
    assert.deepEqual(sg.route, [], l.id);
    assert.equal(sg.setupBox, null, l.id);
    assert.equal(sg.cabinetTransportBox, null, l.id);
    assert.equal(sg.separateTransportBox, null, l.id);
    assert.equal(sg.incomplete, false, l.id);

    const combined = cabinetEquipment(c);
    assert.deepEqual(combined.allParts, geometry(required(c.equipment)).parts, l.id);
    const serialized = await cabinetCodec.serialize(c);
    assert.deepEqual(await cabinetCodec.parse(serialized), c, l.id);
  }
});

void test('JSON, reviewKey, canonical inches and draft storage round-trip stand configurations', async () => {
  const pedestal = await legendById('pedestal');
  const baseKey = await reviewKey(pedestal);
  const floorDoc = withStand(pedestal, exampleFloorStand(pedestal));
  const attachedDoc = withStand(pedestal, measuredEvidence(exampleAttachedStand(pedestal)));

  assert.equal(floorDoc.schemaVersion, pedestal.schemaVersion);
  assert.notEqual(await reviewKey(floorDoc), baseKey);
  assert.notEqual(await reviewKey(attachedDoc), await reviewKey(floorDoc));

  // Codec round-trip preserves exact inches and all fields.
  for (const doc of [floorDoc, attachedDoc]) {
    const json = await cabinetCodec.serialize(doc);
    const parsed = await cabinetCodec.parse(json);
    assert.deepEqual(parsed, doc);
    assert.equal(parsed.units, 'in');
    assert.equal(await reviewKey(parsed), await reviewKey(doc));
  }

  // Draft storage save + read + restore round-trip.
  const store = createDraftStore(memoryBackend(), cabinetCodec);
  const s0 = await store.read();
  const s1 = await store.save(s0.generation, floorDoc);
  assert.deepEqual(s1.active, floorDoc);
  const s2 = await store.save(s1.generation, attachedDoc);
  assert.deepEqual(s2.active, attachedDoc);
  assert.equal(s2.recovery.length, 1);
  const restored = await store.restore(s2.generation, required(s2.recovery[0]).id);
  assert.deepEqual(restored.active, floorDoc);
});

void test('example stands avoid shell and display overlaps, keep controls untouched and leave evidence empty', async () => {
  const pedestal = await legendById('pedestal');
  const beforeDisplay = structuredClone(required(pedestal.equipment?.display));
  const beforePlayers = structuredClone(pedestal.players);
  const beforeShell = structuredClone(pedestal.shell);
  const beforeLift = floorLevel(pedestal);

  const shellBox = {
    points: [
      { x: 0, y: required(pedestal.shell.base), z: required(pedestal.shell.height) },
      {
        x: required(pedestal.shell.width),
        y: required(pedestal.shell.base),
        z: required(pedestal.shell.height),
      },
      { x: required(pedestal.shell.width), y: required(pedestal.shell.base), z: 0 },
      { x: 0, y: required(pedestal.shell.base), z: 0 },
      { x: 0, y: 0, z: required(pedestal.shell.height) },
      { x: required(pedestal.shell.width), y: 0, z: required(pedestal.shell.height) },
      { x: required(pedestal.shell.width), y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    ],
    tilt: 0,
  };
  const displayHousing = {
    points: required(boxPoints(beforeDisplay.body)),
    tilt: required(beforeDisplay.body.tilt),
  };

  for (const [arrangement, build] of [
    ['floor', exampleFloorStand],
    ['attached', exampleAttachedStand],
  ] as const) {
    const stand = build(pedestal);
    assert.equal(stand.arrangement, arrangement);
    assert.equal(stand.kind, 'example');
    assert.equal(stand.vesaWidth, null);
    assert.equal(stand.vesaHeight, null);
    assert.equal(stand.fasteners, '');
    assert.equal(stand.loadRatingKg, null);
    assert.equal(stand.standMassKg, null);
    assert.equal(stand.stabilityNote, '');
    assert.equal(stand.attachFasteners, '');

    // Evidence must report missing items on examples, and zero when measured evidence is supplied.
    const missingEvidence = standEvidenceMissing(stand);
    assert.ok(missingEvidence.length >= (arrangement === 'attached' ? 7 : 6));
    assert.deepEqual(standEvidenceMissing(measuredEvidence(stand)), []);

    // Original cabinet objects remain untouched.
    assert.deepEqual(pedestal.equipment?.display, beforeDisplay);
    assert.deepEqual(pedestal.players, beforePlayers);
    assert.deepEqual(pedestal.shell, beforeShell);

    const doc = withStand(pedestal, stand);
    assert.deepEqual(floorLevel(doc), beforeLift);
    assert.equal(supportLift(doc), supportLift(pedestal));

    const sg = standGeometry(doc);
    assert.equal(sg.active, true);
    assert.equal(sg.arrangement, arrangement);
    assert.equal(sg.incomplete, false, JSON.stringify(sg.missing));
    assert.deepEqual(sg.missing, []);
    assert.ok(sg.parts.length >= 4);
    assert.ok(sg.parts.every((p) => p.reference && p.minimum === true));

    // Zero overlap with display housing and shell for every physical stand part.
    for (const part of sg.parts) {
      if (part.role === 'space') continue;
      assert.ok(
        separation(part, displayHousing) >= -1e-6,
        arrangement + ' · ' + part.label + ' overlaps display housing',
      );
      assert.ok(
        separation(part, shellBox) >= -1e-6,
        arrangement + ' · ' + part.label + ' overlaps shell',
      );
    }

    // Measured version clears reference / minimum flags.
    const measuredDoc = withStand(pedestal, measuredEvidence(stand));
    const mg = standGeometry(measuredDoc);
    assert.ok(mg.parts.every((p) => !p.reference && p.minimum === undefined));
  }
});

void test('switchStandArrangement preserves display, controls, shared geometry and measured evidence', async () => {
  const pedestal = await legendById('pedestal');
  const floorMeasured = measuredEvidence(exampleFloorStand(pedestal));
  const originalCopy = structuredClone(floorMeasured);

  const switched = switchStandArrangement(floorMeasured, 'attached');
  assert.deepEqual(floorMeasured, originalCopy);
  assert.equal(switched.arrangement, 'attached');
  assert.equal(switched.baseWidth, null);
  assert.equal(switched.baseDepth, null);
  assert.equal(switched.baseHeight, null);
  assert.equal(switched.baseFrontOffset, null);
  assert.equal(switched.setback, floorMeasured.setback);
  assert.equal(switched.postHeight, floorMeasured.postHeight);
  assert.equal(switched.vesaWidth, floorMeasured.vesaWidth);
  assert.equal(switched.vesaHeight, floorMeasured.vesaHeight);
  assert.equal(switched.fasteners, floorMeasured.fasteners);
  assert.equal(switched.loadRatingKg, floorMeasured.loadRatingKg);
  assert.equal(switched.standMassKg, floorMeasured.standMassKg);
  assert.equal(switched.stabilityNote, floorMeasured.stabilityNote);
  assert.deepEqual(validateDisplayStand(switched), switched);

  const withAttach: DisplayStand = {
    ...switched,
    attachWidth: 20,
    attachHeight: 16,
    attachDepth: 3,
    attachBottom: 12,
    attachFasteners: '4 × M8 bolts',
  };
  const backToFloor = switchStandArrangement(withAttach, 'floor');
  assert.equal(backToFloor.arrangement, 'floor');
  assert.equal(backToFloor.attachWidth, null);
  assert.equal(backToFloor.attachHeight, null);
  assert.equal(backToFloor.attachDepth, null);
  assert.equal(backToFloor.attachBottom, null);
  assert.equal(backToFloor.attachFasteners, '');
  assert.equal(backToFloor.vesaWidth, floorMeasured.vesaWidth);
  assert.equal(backToFloor.stabilityNote, floorMeasured.stabilityNote);
  assert.deepEqual(validateDisplayStand(backToFloor), backToFloor);
});

void test('single and paired posts, crossbar, tilted bracket, cable cover, service zone and route compute exact canonical geometry', async () => {
  const pedestal = await legendById('pedestal');
  const display = required(pedestal.equipment?.display);
  display.body.tilt = 15;
  display.datum = { x: 0, up: 1, behind: 2 };
  display.plug = { width: 4, height: 2, depth: 2, x: -3, up: -2, behind: 2 };

  const singleStand: DisplayStand = {
    ...measuredEvidence(exampleFloorStand(pedestal)),
    postCount: 1,
    postSpacing: null,
    postWidth: 4,
    postDepth: 2.5,
    offsetX: 1.5,
  };
  const singleDoc = withStand(pedestal, singleStand);
  const sg1 = standGeometry(singleDoc);
  const posts1 = sg1.parts.filter((p) => p.standRole === 'post');
  assert.equal(posts1.length, 1);
  const p1Box = bounds(required(posts1[0]).points);
  const cx = required(display.body.x) + 1.5;
  near(p1Box.min.x, cx - 2);
  near(p1Box.max.x, cx + 2);
  near(p1Box.max.y, -required(singleStand.setback));
  near(p1Box.min.y, -required(singleStand.setback) - 2.5);
  near(required(sg1.postFrontY), -required(singleStand.setback));
  near(required(sg1.postRearY), -required(singleStand.setback) - 2.5);

  // Tilted TV mounting bracket follows display frame behind display depth.
  const brackets = sg1.parts.filter((p) => p.standRole === 'bracket');
  assert.equal(brackets.length, 2);
  const tiltedBracket = required(brackets.find((p) => p.tilt === 15));
  const crossbar = required(brackets.find((p) => p.tilt === 0));
  assert.equal(tiltedBracket.role, 'bracket');
  assert.equal(crossbar.role, 'bracket');
  const map = required(frame(display.body));
  const expectedFrontCenter = map(0, 1, required(display.body.depth));
  const expectedBackCenter = map(
    0,
    1,
    required(display.body.depth) + required(singleStand.bracketDepth),
  );
  const frontAvg = tiltedBracket.points
    .slice(0, 4)
    .reduce((acc, p) => ({ x: acc.x + p.x / 4, y: acc.y + p.y / 4, z: acc.z + p.z / 4 }), {
      x: 0,
      y: 0,
      z: 0,
    });
  const backAvg = tiltedBracket.points
    .slice(4, 8)
    .reduce((acc, p) => ({ x: acc.x + p.x / 4, y: acc.y + p.y / 4, z: acc.z + p.z / 4 }), {
      x: 0,
      y: 0,
      z: 0,
    });
  near(frontAvg.x, expectedFrontCenter.x);
  near(frontAvg.y, expectedFrontCenter.y);
  near(frontAvg.z, expectedFrontCenter.z);
  near(backAvg.x, expectedBackCenter.x);
  near(backAvg.y, expectedBackCenter.y);
  near(backAvg.z, expectedBackCenter.z);

  // Vertical posts do not overlap tilted display housing or tilted bracket.
  const displayHousing = { points: required(boxPoints(display.body)), tilt: 15 };
  assert.ok(separation(required(posts1[0]), displayHousing) >= -1e-6);
  assert.ok(separation(required(posts1[0]), tiltedBracket) >= -1e-6);

  // Cable cover is non-structural and spans Y ∈ [-coverDepth, 0].
  const cover = required(sg1.parts.find((p) => p.standRole === 'cover'));
  assert.equal(cover.role, 'stand');
  assert.equal(cover.structural, false);
  assert.equal(cover.travelsWithCabinet, false);
  const coverBox = bounds(cover.points);
  near(coverBox.max.y, 0);
  near(coverBox.min.y, -required(singleStand.coverDepth));

  // Rear service clearance extends -rearService behind rearmost stand/display Y plane.
  const service = required(sg1.parts.find((p) => p.standRole === 'service'));
  assert.equal(service.role, 'space');
  assert.equal(service.structural, false);
  const serviceBox = bounds(service.points);
  const setupBox = required(sg1.setupBox);
  near(serviceBox.max.y, setupBox.min.y);
  near(serviceBox.min.y, setupBox.min.y - required(singleStand.rearService));

  // Canonical 3D cable route starts at plug connector and ends at pedestal rear Y = 0.
  assert.ok(sg1.route.length >= 4);
  const plugStart = map(-3, -2, 2);
  const routeFirst = required(sg1.route[0]);
  const routeLast = required(sg1.route.at(-1));
  near(routeFirst.x, plugStart.x);
  near(routeFirst.y, plugStart.y);
  near(routeFirst.z, plugStart.z);
  near(routeLast.y, 0);

  // Paired posts with exact spacing and separate transport envelopes on attached stand.
  const pairedStand: DisplayStand = {
    ...measuredEvidence(exampleAttachedStand(pedestal)),
    postCount: 2,
    postSpacing: 16,
    postWidth: 2,
    postDepth: 2,
    offsetX: 0,
  };
  const attachedDoc = withStand(pedestal, pairedStand);
  const sg2 = standGeometry(attachedDoc);
  const posts2 = sg2.parts.filter((p) => p.standRole === 'post');
  assert.equal(posts2.length, 2);
  const leftBox = bounds(required(posts2[0]).points);
  const rightBox = bounds(required(posts2[1]).points);
  const baseX = required(display.body.x);
  near((leftBox.min.x + leftBox.max.x) / 2, baseX - 8);
  near((rightBox.min.x + rightBox.max.x) / 2, baseX + 8);
  near(rightBox.min.x - leftBox.max.x, 14);

  // Transport boxes: floor vs attached.
  assert.equal(sg1.cabinetTransportBox, null);
  assert.deepEqual(sg1.separateTransportBox, sg1.setupBox);

  const attachedCabBox = required(sg2.cabinetTransportBox);
  const attachedSepBox = required(sg2.separateTransportBox);
  const displayBox = bounds(required(boxPoints(display.body)));
  assert.deepEqual(attachedSepBox, displayBox);
  // Attached cabinetTransportBox excludes non-structural cover extending down to Z = 0.
  const attachedCover = required(sg2.parts.find((p) => p.standRole === 'cover'));
  assert.equal(attachedCover.structural, false);
  assert.equal(attachedCover.travelsWithCabinet, false);
  near(bounds(attachedCover.points).min.z, 0);
  assert.ok(attachedCabBox.min.z >= required(pairedStand.attachBottom) - 1e-6);
});

void test('double-lift invariant holds with 4 in casters, 28.5 in supportHeight, and combined lift', async () => {
  const pedestal = await legendById('pedestal');

  // Case 1: 4 in locking casters on Open pedestal.
  const rolling = structuredClone(pedestal);
  rolling.accessories = lockingCasters(rolling).added.map(({ id, label, x, up, follow }) => ({
    ...examplePart(rolling, 'caster'),
    id,
    label,
    x,
    up,
    ...(follow ? { follow } : {}),
    brake: 'total' as const,
    inset: 0,
  }));
  assert.equal(floorLevel(rolling).lift, 4);
  const sfRolling = standFloorZ(rolling);
  assert.deepEqual(sfRolling, { z: -4, lift: 4, supportHeight: 0, incomplete: false });

  const floorRolling = exampleFloorStand(rolling);
  const rollingFloorDoc = withStand(rolling, floorRolling);
  assert.equal(floorLevel(rollingFloorDoc).lift, 4);
  assert.equal(supportLift(rollingFloorDoc), 4);
  const sgRF = standGeometry(rollingFloorDoc);
  assert.equal(sgRF.floorZ, -4);
  const baseRF = bounds(required(sgRF.parts.find((p) => p.standRole === 'base')).points);
  const postRF = bounds(required(sgRF.parts.find((p) => p.standRole === 'post')).points);
  near(baseRF.min.z, -4);
  near(baseRF.max.z, -4 + required(floorRolling.baseHeight));
  near(postRF.min.z, -4 + required(floorRolling.baseHeight));
  near(postRF.max.z, -4 + required(floorRolling.postHeight));

  // Attached upright on lifted cabinet sits in shell Z (never subtracting lift).
  const attachedRolling = exampleAttachedStand(rolling);
  const rollingAttachedDoc = withStand(rolling, attachedRolling);
  assert.equal(floorLevel(rollingAttachedDoc).lift, 4);
  const sgRA = standGeometry(rollingAttachedDoc);
  const attachRA = bounds(required(sgRA.parts.find((p) => p.standRole === 'attachment')).points);
  const postRA = bounds(required(sgRA.parts.find((p) => p.standRole === 'post')).points);
  near(attachRA.min.z, required(attachedRolling.attachBottom));
  near(
    attachRA.max.z,
    required(attachedRolling.attachBottom) + required(attachedRolling.attachHeight),
  );
  near(postRA.min.z, required(attachedRolling.attachBottom));
  near(postRA.max.z, required(attachedRolling.attachBottom) + required(attachedRolling.postHeight));

  // Case 2: supportHeight = 28.5 (no casters).
  const elevated = structuredClone(pedestal);
  elevated.form = { ...blankForm('upright'), supportHeight: 28.5 };
  assert.deepEqual(standFloorZ(elevated), {
    z: -28.5,
    lift: 0,
    supportHeight: 28.5,
    incomplete: false,
  });
  const floorElevated = exampleFloorStand(elevated);
  const sgEF = standGeometry(withStand(elevated, floorElevated));
  const baseEF = bounds(required(sgEF.parts.find((p) => p.standRole === 'base')).points);
  const postEF = bounds(required(sgEF.parts.find((p) => p.standRole === 'post')).points);
  near(baseEF.min.z, -28.5);
  near(postEF.max.z, -28.5 + required(floorElevated.postHeight));

  // Case 3: both 4 in casters AND 28.5 in supportHeight applied ONCE.
  const both = structuredClone(rolling);
  both.form = { ...blankForm('upright'), supportHeight: 28.5 };
  assert.deepEqual(standFloorZ(both), {
    z: -32.5,
    lift: 4,
    supportHeight: 28.5,
    incomplete: false,
  });

  // Case 4: split pedestal installation remains completely separate.
  const split = await legendById('split-pedestal');
  assert.equal(split.installation?.kind, 'pedestal');
  assert.equal(standGeometry(split).active, false);
  assert.equal(supportLift(split), 28.5);
});

void test('incomplete and unknown stand geometry stays explicit without fabricating solids', async () => {
  const pedestal = await legendById('pedestal');

  // Blank floor stand reports missing measurements and emits no fake parts or route.
  const blankFloor = withStand(pedestal, blankDisplayStand('floor'));
  const gBlank = standGeometry(blankFloor);
  assert.equal(gBlank.active, true);
  assert.equal(gBlank.incomplete, true);
  assert.ok(gBlank.missing.length >= 8);
  assert.deepEqual(gBlank.parts, []);
  assert.deepEqual(gBlank.route, []);

  // Optional cover omitted completely produces no missing cover entries.
  const noCover: DisplayStand = {
    ...measuredEvidence(exampleFloorStand(pedestal)),
    coverWidth: null,
    coverHeight: null,
    coverDepth: null,
  };
  const gNoCover = standGeometry(withStand(pedestal, noCover));
  assert.equal(gNoCover.incomplete, false);
  assert.equal(
    gNoCover.parts.some((p) => p.standRole === 'cover'),
    false,
  );

  // Partial cover reports missing cover fields.
  const partialCover: DisplayStand = { ...noCover, coverWidth: 4 };
  const gPartialCover = standGeometry(withStand(pedestal, partialCover));
  assert.equal(gPartialCover.incomplete, true);
  assert.ok(gPartialCover.missing.some((m) => m.includes('Cable cover')));

  // Unknown supportHeight leaves floorZ unresolved for floor stands, but attached stands still resolve in shell Z.
  const unknownFloor = structuredClone(pedestal);
  unknownFloor.form = { ...blankForm('upright'), supportHeight: null };
  assert.equal(standFloorZ(unknownFloor).z, null);
  assert.equal(standFloorZ(unknownFloor).incomplete, true);
  const gUnkFloor = standGeometry(
    withStand(unknownFloor, measuredEvidence(exampleFloorStand(pedestal))),
  );
  assert.equal(gUnkFloor.incomplete, true);
  assert.equal(gUnkFloor.floorZ, null);
  assert.equal(
    gUnkFloor.parts.some((p) => p.standRole === 'base' || p.standRole === 'post'),
    false,
  );

  const gUnkAttached = standGeometry(
    withStand(unknownFloor, measuredEvidence(exampleAttachedStand(pedestal))),
  );
  assert.equal(gUnkAttached.incomplete, false);
  assert.ok(gUnkAttached.parts.some((p) => p.standRole === 'post'));

  // cabinetEquipment combines equipment + stand parts and handles cabinets without equipment.
  const combined = cabinetEquipment(withStand(pedestal, exampleFloorStand(pedestal)));
  assert.equal(combined.allParts.length, combined.parts.length + combined.stand.parts.length);
  const bare = await newCabinet(true);
  const bareCombined = cabinetEquipment(bare);
  assert.equal(bareCombined.stand.active, false);
  assert.deepEqual(bareCombined.allParts, []);
});

void test('unit invariance, accessor rejection, distant setback, narrow shell and route fallbacks hold', async () => {
  const pedestal = await legendById('pedestal');

  // Accessor property and custom prototype rejected by strict record().
  const withGetter = { ...exampleFloorStand(pedestal) };
  Object.defineProperty(withGetter, 'setback', {
    enumerable: true,
    get: () => 3,
  });
  assert.throws(() => validateDisplayStand(withGetter));
  class CustomStand {}
  const customProto = Object.assign(new CustomStand(), exampleFloorStand(pedestal));
  assert.throws(() => validateDisplayStand(customProto));

  // Distant display setback keeps floor stand post fully seated on floor base and behind Y = 0.
  const distant = structuredClone(pedestal);
  required(distant.equipment?.display).body.y = -20;
  const distStand = exampleFloorStand(distant);
  const distGeo = standGeometry(withStand(distant, distStand));
  const distBase = bounds(required(distGeo.parts.find((p) => p.standRole === 'base')).points);
  const distPost = bounds(required(distGeo.parts.find((p) => p.standRole === 'post')).points);
  assert.ok(distBase.max.y <= 0);
  assert.ok(distBase.min.y <= distPost.min.y + 1e-6);
  assert.ok(distBase.max.y >= distPost.max.y - 1e-6);

  // Narrow, short shell yields valid single-post attached example inside shell width/height.
  const narrow = structuredClone(pedestal);
  narrow.shell.width = 12;
  narrow.shell.height = 10;
  const narrowStand = exampleAttachedStand(narrow);
  assert.deepEqual(validateDisplayStand(narrowStand), narrowStand);
  assert.equal(narrowStand.postCount, 1);
  assert.equal(narrowStand.postSpacing, null);
  assert.ok(required(narrowStand.attachWidth) <= 12);
  assert.ok(required(narrowStand.attachBottom) + required(narrowStand.attachHeight) <= 10);

  // Route fallbacks: datum-only (no plug), then default display rear center (no plug/datum).
  const datumOnly = structuredClone(pedestal);
  const dDatum = required(datumOnly.equipment?.display);
  dDatum.datum = { x: 2, up: -1, behind: 2 };
  const gDatum = standGeometry(withStand(datumOnly, exampleFloorStand(datumOnly)));
  const expectedDatum = required(frame(dDatum.body))(2, -1, 2);
  near(required(gDatum.route[0]).x, expectedDatum.x);
  near(required(gDatum.route[0]).y, expectedDatum.y);
  near(required(gDatum.route[0]).z, expectedDatum.z);

  const gCenter = standGeometry(withStand(pedestal, exampleFloorStand(pedestal)));
  const dCenter = required(pedestal.equipment?.display);
  const expectedCenter = required(frame(dCenter.body))(0, 0, required(dCenter.body.depth));
  near(required(gCenter.route[0]).x, expectedCenter.x);
  near(required(gCenter.route[0]).y, expectedCenter.y);
  near(required(gCenter.route[0]).z, expectedCenter.z);

  // Canonical inches invariant across 'in' and 'mm' plan outputs.
  const doc = withStand(pedestal, measuredEvidence(exampleFloorStand(pedestal)));
  const beforeGeo = standGeometry(doc);
  const htmlIn = await cabinetPlan(doc, 'in');
  const htmlMm = await cabinetPlan(doc, 'mm');
  const jsonIn = required(/href="data:application\/json;charset=utf-8,([^"]+)"/.exec(htmlIn)?.[1]);
  const jsonMm = required(/href="data:application\/json;charset=utf-8,([^"]+)"/.exec(htmlMm)?.[1]);
  assert.equal(jsonIn, jsonMm);
  const recovered = await cabinetCodec.parse(decodeURIComponent(jsonMm));
  assert.deepEqual(recovered, doc);
  assert.deepEqual(standGeometry(recovered), beforeGeo);
});
