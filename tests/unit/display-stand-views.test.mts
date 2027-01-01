import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { catalog } from '../../.build/editor/editor/build-parts.mjs';
import type { Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { lockingCasters } from '../../.build/editor/editor/caster-set.mjs';
import {
  cabinetEquipment,
  standGeometry,
} from '../../.build/editor/editor/display-stand-geometry.mjs';
import {
  blankDisplayStand,
  exampleAttachedStand,
  exampleFloorStand,
  type DisplayStand,
} from '../../.build/editor/editor/display-stand-model.mjs';
import { bounds } from '../../.build/editor/editor/enclosure-installed.mjs';
import { boxPoints } from '../../.build/editor/editor/equipment-geometry.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { assemblyLayer, diagram, guidePage } from '../../.build/editor/editor/exploded-view.mjs';
import { formReview, setupEnvelope } from '../../.build/editor/editor/form-geometry.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { reviewGeometry } from '../../.build/editor/editor/review-geometry.mjs';
import { examplePlayers } from '../../.build/editor/editor/station-model.mjs';
import { required } from '../tooling-helpers.mts';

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

function projectFor(cabinet: Cabinet): ArtProject {
  return {
    version: 1,
    cabinet,
    design: defaultDesign(),
    artwork: emptyArtwork(),
  };
}

function addExternalStand(base: Cabinet, arrangement: 'floor' | 'attached', measured = false) {
  const copy = structuredClone(base);
  const display = required(copy.equipment?.display);
  display.external = true;
  display.body.y = 1;
  display.body.z = Math.max(display.body.z ?? 53, (copy.shell.height ?? 38.5) + 14.5);
  const example = arrangement === 'floor' ? exampleFloorStand(copy) : exampleAttachedStand(copy);
  display.stand = measured ? measuredEvidence(example) : example;
  return copy;
}

void test('setupEnvelope includes full stand and TV bounds for both floor and attached stands', async () => {
  const pedestal = await legendById('pedestal');
  const baseline = setupEnvelope(pedestal);
  const basePlay = required(baseline.playing);

  for (const [arrangement, build] of [
    ['floor', exampleFloorStand],
    ['attached', exampleAttachedStand],
  ] as const) {
    const stand = measuredEvidence(build(pedestal));
    const doc = withStand(pedestal, stand);
    const sg = standGeometry(doc);
    const setupBox = required(sg.setupBox);
    const env = setupEnvelope(doc);
    const play = required(env.playing);

    // Setup envelope agrees bit-for-bit with standGeometry(c).setupBox.
    near(play.min.x, Math.min(basePlay.min.x, setupBox.min.x));
    near(play.max.x, Math.max(basePlay.max.x, setupBox.max.x));
    near(play.min.y, Math.min(basePlay.min.y, setupBox.min.y));
    near(play.max.y, Math.max(basePlay.max.y, setupBox.max.y));
    near(play.min.z, Math.min(basePlay.min.z, setupBox.min.z));
    near(play.max.z, Math.max(basePlay.max.z, setupBox.max.z));
    assert.ok(play.min.y < basePlay.min.y, arrangement + ' must extend behind shell rear');

    // Rear service clearance is a space zone and must stay outside physical setup solids.
    const service = required(sg.parts.find((p) => p.standRole === 'service'));
    const serviceMinY = bounds(service.points).min.y;
    assert.ok(serviceMinY < play.min.y - 1, arrangement + ' service zone stays outside setupBox');

    // formReview requiredRear reflects full stand rear projection.
    const review = formReview(doc);
    assert.ok(review.requiredRear >= -setupBox.min.y - 1e-6, arrangement);
  }

  // Rolling caster lift (4 in) flows once into setupEnvelope without double-lifting.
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
  const rollingFloor = withStand(rolling, measuredEvidence(exampleFloorStand(rolling)));
  const rsg = standGeometry(rollingFloor);
  const rPlay = required(setupEnvelope(rollingFloor).playing);
  near(rPlay.min.z, required(rsg.floorZ));
  near(rPlay.min.z, -4);
  near(rPlay.min.y, required(rsg.setupBox).min.y);

  // Incomplete stand explicitly reports 'display stand' in setupEnvelope.incomplete.
  for (const arrangement of ['floor', 'attached'] as const) {
    const incompleteDoc = withStand(pedestal, blankDisplayStand(arrangement));
    assert.ok(setupEnvelope(incompleteDoc).incomplete.includes('display stand'), arrangement);
  }
});

void test('reviewGeometry separates floor stand from cabinet transport while including attached upright', async () => {
  const pedestal = await legendById('pedestal');
  const baseReview = reviewGeometry(pedestal, null);
  assert.equal(baseReview.separateTransport, null);
  assert.equal(baseReview.assembled.overhangRear, 0);

  // Floor stand: excluded from cabinet transport assembled & extents; exposed via separateTransport.
  const floorStand = measuredEvidence(exampleFloorStand(pedestal));
  const floorDoc = withStand(pedestal, floorStand);
  const floorSg = standGeometry(floorDoc);
  const floorRev = reviewGeometry(floorDoc, null);
  assert.deepEqual(floorRev.assembled, baseReview.assembled);
  assert.deepEqual(floorRev.extents, baseReview.extents);
  assert.equal(floorRev.assembled.overhangRear, 0);
  assert.deepEqual(floorRev.separateTransport, floorSg.setupBox);

  // Incomplete floor stand does NOT invalidate cabinet transport bounds.
  const blankFloorRev = reviewGeometry(withStand(pedestal, blankDisplayStand('floor')), null);
  assert.equal(blankFloorRev.assembled.width, baseReview.assembled.width);
  assert.equal(blankFloorRev.assembled.depth, baseReview.assembled.depth);
  assert.equal(blankFloorRev.assembled.height, baseReview.assembled.height);

  // Attached upright: included in cabinet transport assembled & extents with exact overhangRear.
  const attachedStand = measuredEvidence(exampleAttachedStand(pedestal));
  const attachedDoc = withStand(pedestal, attachedStand);
  const attachedSg = standGeometry(attachedDoc);
  const cabBox = required(attachedSg.cabinetTransportBox);
  const attachedRev = reviewGeometry(attachedDoc, null);
  const attachedExt = required(attachedRev.extents);

  near(attachedExt.min.y, cabBox.min.y);
  near(attachedExt.max.z, Math.max(required(pedestal.shell.height), cabBox.max.z));
  near(attachedRev.assembled.overhangRear, Math.max(0, -cabBox.min.y));
  assert.ok(attachedRev.assembled.overhangRear > 0);
  near(
    required(attachedRev.assembled.depth),
    required(baseReview.assembled.depth) + attachedRev.assembled.overhangRear,
  );
  near(
    required(attachedRev.assembled.height),
    Math.max(required(pedestal.shell.height), cabBox.max.z),
  );
  // Separate transport for attached upright holds only the detachable external TV housing.
  assert.deepEqual(attachedRev.separateTransport, attachedSg.separateTransportBox);
  assert.deepEqual(
    attachedRev.separateTransport,
    bounds(required(boxPoints(required(attachedDoc.equipment?.display).body))),
  );

  // Incomplete attached upright marks assembled width/depth/height unknown while retaining known minimums.
  const partialAttached = withStand(pedestal, { ...attachedStand, postHeight: null });
  const partialRev = reviewGeometry(partialAttached, null);
  assert.equal(partialRev.assembled.width, null);
  assert.equal(partialRev.assembled.depth, null);
  assert.equal(partialRev.assembled.height, null);
  assert.ok(
    (partialRev.assembled.minDepth ?? 0) > required(pedestal.shell.base),
    'Known shell attachment still contributes to minDepth',
  );
  assert.ok(partialRev.assembled.overhangRear > 0);

  // Split pedestal installation remains 100% separate and unchanged.
  const split = await legendById('split-pedestal');
  const splitRev = reviewGeometry(split, null);
  assert.equal(splitRev.separateTransport, null);
  near(splitRev.assembled.overhangRear, Math.max(0, -required(splitRev.extents).min.y));
  assert.equal(splitRev.assembled.height, 56.5);
});

void test('Assembly Studio guide and catalog emit exact stand solids, explosion vectors, references and stable IDs', async () => {
  const pedestal = await legendById('pedestal');

  for (const [arrangement, build] of [
    ['floor', exampleFloorStand],
    ['attached', exampleAttachedStand],
  ] as const) {
    const exampleDoc = withStand(pedestal, build(pedestal));
    const measuredDoc = withStand(pedestal, measuredEvidence(build(pedestal)));

    for (const [mode, doc, expectRef] of [
      ['example', exampleDoc, true],
      ['measured', measuredDoc, false],
    ] as const) {
      const sg = standGeometry(doc);
      const physicalParts = sg.parts.filter((p) => p.role !== 'space');
      const g = guide(doc, 'in');
      const eqStep = required(g.steps.find((s) => s.stage === 'equipment'));
      const standPieces = eqStep.parts.filter((p) => p.code.startsWith('T'));
      assert.equal(standPieces.length, physicalParts.length, arrangement + ' ' + mode);

      // Every piece matches standGeometry vertices exactly and separates cleanly rearward.
      const seenDirections = new Set<string>();
      for (const [i, piece] of standPieces.entries()) {
        const part = required(physicalParts[i]);
        assert.equal(piece.code, 'T' + (i + 1));
        assert.equal(piece.name, part.label);
        assert.equal(piece.reference, expectRef);
        assert.equal(assemblyLayer(piece), expectRef ? 'References' : 'Hardware');
        assert.deepEqual(bounds(piece.faces.flat()), bounds(part.points));
        assert.ok(piece.direction[1] < 0, piece.name + ' must explode rearward');
        seenDirections.add(piece.direction.join(','));
      }
      assert.equal(seenDirections.size, standPieces.length, 'Every stand piece separates uniquely');

      // Diagram renders dashed paths on T1 for example references and solid paths for measured stand pieces.
      const rearSvg = diagram(g, 100, 180, ['T1'], false, {});
      assert.doesNotMatch(rearSvg, /NaN|Infinity/);
      const t1Paths = rearSvg.match(/<path data-piece="T1"[^>]*>/g) ?? [];
      assert.equal(t1Paths.length, 6);
      assert.ok(
        t1Paths.every((tag) => tag.includes('stroke-dasharray="6 4"') === expectRef),
        arrangement + ' ' + mode,
      );

      const assembledSvg = diagram(g, 0, 180, ['T1'], false, {});
      assert.doesNotMatch(assembledSvg, /NaN|Infinity/);
      assert.notEqual(assembledSvg, rearSvg);

      // Printable guide includes every stand piece without invalid SVG tokens.
      const html = guidePage(g, doc.label, 'deadbeef');
      assert.doesNotMatch(html, /NaN|Infinity|<script\b/);
      for (const piece of standPieces) assert.ok(html.includes(piece.code + ' · ' + piece.name));

      // Catalog produces deterministic unique IDs invariant across in/mm units.
      const catIn = catalog(projectFor(doc), 'in');
      const catMm = catalog(projectFor(doc), 'mm');
      assert.deepEqual(
        catIn.parts.map((p) => p.part),
        catMm.parts.map((p) => p.part),
      );
      assert.deepEqual(
        catIn.parts.map((p) => p.revision),
        catMm.parts.map((p) => p.revision),
      );
      const standRows = catIn.parts.filter((p) => p.code.startsWith('T'));
      assert.equal(standRows.length, physicalParts.length);
      assert.equal(new Set(standRows.map((p) => p.part)).size, standRows.length);
      for (const row of standRows) {
        assert.ok(row.part.includes(':stand:' + arrangement + ':'), row.part);
        assert.equal(row.reference, expectRef);
      }
    }
  }

  // Changing stand fasteners or VESA dimensions updates catalog revisions deterministically.
  const m1 = withStand(pedestal, measuredEvidence(exampleAttachedStand(pedestal)));
  const m2 = structuredClone(m1);
  required(m2.equipment?.display?.stand).attachFasteners = '6 × 3/8-16 hex bolts with lock nuts';
  const r1 = required(catalog(projectFor(m1)).parts.find((p) => p.part.includes(':attachment:')));
  const r2 = required(catalog(projectFor(m2)).parts.find((p) => p.part.includes(':attachment:')));
  assert.equal(r1.part, r2.part);
  assert.notEqual(r1.revision, r2.revision);

  const m3 = structuredClone(m1);
  required(m3.equipment?.display?.stand).vesaWidth = 11.81;
  required(m3.equipment?.display?.stand).vesaHeight = 7.87;
  const b1 = required(catalog(projectFor(m1)).parts.find((p) => p.part.includes(':bracket:')));
  const b3 = required(catalog(projectFor(m3)).parts.find((p) => p.part.includes(':bracket:')));
  assert.equal(b1.part, b3.part);
  assert.notEqual(b1.revision, b3.revision);

  // All 51 existing Gallery presets emit zero stand pieces and remain unchanged.
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    const g = guide(c, 'in');
    assert.equal(
      g.parts.some((p) => p.code.startsWith('T')),
      false,
      l.id,
    );
  }
});

void test('4-player deck and 2-removable-stick docks agree across standGeometry, setupEnvelope, reviewGeometry and Assembly Studio', async () => {
  // 1. 4-player deck starter ('wide') + external TV + floor & attached stands.
  const wide = await startCabinet('wide', true);
  assert.equal(wide.players?.stations.length, 4);

  // Also test Open pedestal upgraded to 4 player stations.
  const ped4 = structuredClone(await legendById('pedestal'));
  ped4.players = examplePlayers(ped4, 4);
  assert.equal(ped4.players.stations.length, 4);

  for (const [label, base] of [
    ['wide-4p', wide],
    ['pedestal-4p', ped4],
  ] as const) {
    for (const arrangement of ['floor', 'attached'] as const) {
      const doc = addExternalStand(base, arrangement, true);
      const eq = cabinetEquipment(doc);
      const sg = eq.stand;
      assert.equal(sg.active, true, label + ' ' + arrangement);
      assert.equal(sg.incomplete, false, JSON.stringify(sg.missing));
      const setup = required(setupEnvelope(doc).playing);
      const setupBox = required(sg.setupBox);
      assert.ok(setup.min.y <= setupBox.min.y + 1e-6);
      assert.ok(setup.max.z >= setupBox.max.z - 1e-6);

      const rev = reviewGeometry(doc, null);
      if (arrangement === 'floor') {
        assert.equal(rev.assembled.overhangRear, 0);
        assert.deepEqual(rev.separateTransport, sg.setupBox);
      } else {
        const cabBox = required(sg.cabinetTransportBox);
        near(rev.assembled.overhangRear, Math.max(0, -cabBox.min.y));
        assert.ok(required(rev.extents).min.y <= cabBox.min.y + 1e-6);
      }

      const { drawing, parts } = catalog(projectFor(doc));
      const codes = new Set(parts.map((p) => p.code));
      assert.equal(codes.size, parts.length, label + ' unique codes');
      assert.ok(
        drawing.parts.some((p) => p.code.startsWith('P')),
        label + ' keeps player deck',
      );
      assert.equal(
        drawing.parts.filter((p) => p.code.startsWith('T')).length,
        sg.parts.filter((p) => p.role !== 'space').length,
      );
    }
  }

  // 2. 2 removable sticks (dock, dock-32, dock-43) + external TV + floor & attached stands.
  for (const id of ['dock', 'dock-32', 'dock-43'] as const) {
    const dock = await legendById(id);
    for (const arrangement of ['floor', 'attached'] as const) {
      const doc = addExternalStand(dock, arrangement, true);
      const fit = fitMount(doc.shell, required(doc.mount), doc.equipment);
      assert.equal(fit?.items.length, 2, id + ' keeps both removable sticks');
      const sg = standGeometry(doc);
      assert.equal(sg.active, true, id + ' ' + arrangement);
      assert.equal(sg.incomplete, false, JSON.stringify(sg.missing));

      const setup = required(setupEnvelope(doc).playing);
      assert.ok(setup.min.y <= required(sg.setupBox).min.y + 1e-6);
      const rev = reviewGeometry(doc, fit);
      if (arrangement === 'floor') {
        assert.equal(rev.assembled.overhangRear, 0);
        assert.deepEqual(rev.separateTransport, sg.setupBox);
      } else {
        const cabBox = required(sg.cabinetTransportBox);
        near(rev.assembled.overhangRear, Math.max(0, -cabBox.min.y));
        near(required(rev.extents).min.y, cabBox.min.y);
      }

      const { drawing, parts } = catalog(projectFor(doc));
      assert.equal(new Set(parts.map((p) => p.code)).size, parts.length, id + ' unique codes');
      assert.ok(
        drawing.parts.some((p) => p.code.startsWith('M')),
        id + ' keeps mounted stick pieces',
      );
      assert.equal(
        drawing.parts.filter((p) => p.code.startsWith('T')).length,
        sg.parts.filter((p) => p.role !== 'space').length,
      );
    }
  }
});
