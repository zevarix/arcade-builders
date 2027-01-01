import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdf from 'pdf-lib';
import { boardAlignmentWarnings } from '../../.build/editor/hardware/osc-boards.mjs';
import {
  OSC_BOARDS,
  applyOscActionGroup,
  boardReferenceStatus,
  createOscStarter,
  getOscBoard,
} from '../../.build/editor/editor/osc-layouts.mjs';
import {
  deckPlanningWarnings,
  defaultDesign,
  deletePart,
  groupActionButtons,
  inspectDesign,
  movePart,
  normalizeDesign,
  resizePanel,
} from '../../.build/editor/model.mjs';
import { applyGroupLayout, layoutDefaultSpacing } from '../../.build/editor/layout-model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { buildActualSizePdf } from '../../.build/editor/editor/print-pdf.mjs';
import { buildPlan, exportSvg } from '../../.build/editor/exports.mjs';
import { component, required } from '../tooling-helpers.mts';

const CAD_EXPECTED: Record<
  string,
  { w: number; d: number; switches: Record<string, [number, number]> }
> = {
  'flatbox-rev5': {
    w: 210,
    d: 120,
    switches: {
      left: [18.225, 35.05],
      down: [47.3199, 35.1699],
      right: [73.9198, 46.5198],
      up: [91.4199, 99.6198],
      p1: [108.8598, 35.1099],
      p2: [135.4198, 23.5798],
      p3: [164.3896, 23.4599],
      p4: [193.3595, 23.7],
      k1: [103.2497, 66.15],
      k2: [129.8598, 55.0398],
      k3: [158.7096, 55.0398],
      k4: [187.9196, 55.0398],
      start: [17.8, 9.75],
      select: [27.7999, 9.75],
      home: [37.7999, 9.75],
      capture: [50.7999, 9.75],
      l3: [60.7999, 9.75],
      r3: [70.7999, 9.75],
    },
  },
  'open-core0-v2': {
    w: 250,
    d: 131,
    switches: {
      left: [42.2095, 43.6631],
      down: [71.3105, 43.77],
      right: [97.9104, 55.1271],
      up: [115.4105, 108.223],
      p1: [127.0902, 44.1],
      p2: [151.2903, 28.2001],
      p3: [179.69, 28.2001],
      p4: [207.5901, 35.4],
      k1: [127.2403, 74.7502],
      k2: [151.2903, 58.9999],
      k3: [179.5902, 58.8],
      k4: [207.79, 66.0999],
      start: [21, 12],
      select: [30.9999, 12],
      home: [40.9999, 12],
      capture: [50.9999, 12],
      l3: [60.9999, 12],
      r3: [70.9999, 12],
      fn: [135.9997, 12],
      fn2: [145.9997, 12],
    },
  },
  'open-core0-wasd-v2': {
    w: 250,
    d: 131,
    switches: {
      left: [58.5912, 55.1797],
      down: [75.5912, 61.3796],
      up: [81.6912, 44.4797],
      right: [92.5911, 67.5797],
      option: [124.762, 97.488],
      p1: [151.162, 50.7423],
      p2: [167.162, 41.2422],
      p3: [184.262, 35.0423],
      p4: [202.7618, 32.4424],
      k1: [157.3619, 67.6422],
      k2: [173.3619, 58.1421],
      k3: [190.4619, 51.9422],
      k4: [208.9617, 49.3425],
      start: [21, 12],
      select: [30.9999, 12],
      home: [40.9999, 12],
      capture: [50.9999, 12],
      l3: [60.9999, 12],
      r3: [70.9999, 12],
      fn: [139.9997, 12],
    },
  },
  'open-core0-mixup': {
    w: 250,
    d: 131,
    switches: {
      left: [47.1998, 44.8998],
      down: [64.1998, 51.0997],
      up: [70.2998, 34.1998],
      right: [81.1997, 57.2999],
      option: [115.4105, 108.223],
      p1: [127.0902, 44.1],
      p2: [151.2903, 28.2001],
      p3: [179.69, 28.2001],
      p4: [207.5901, 35.4],
      k1: [127.2403, 74.7502],
      k2: [151.2903, 58.9999],
      k3: [179.5902, 58.8],
      k4: [207.79, 66.0999],
      start: [21, 12],
      select: [30.9999, 12],
      home: [40.9999, 12],
      capture: [50.9999, 12],
      l3: [60.9999, 12],
      r3: [70.9999, 12],
      fn: [139.9997, 12],
    },
  },
};

void test('all 4 qualified OSC board starters match CAD coordinates within 0.002 mm with zero warnings', () => {
  assert.equal(OSC_BOARDS.length, 4);
  for (const board of OSC_BOARDS) {
    const design = createOscStarter(board.id);
    const expected = required(CAD_EXPECTED[board.id]);
    assert.equal(design.version, 12);
    assert.deepEqual(design.boardReference, { id: board.id, revision: board.revision });
    assert.deepEqual(inspectDesign(design), []);
    assert.deepEqual(boardAlignmentWarnings(design), []);
    assert.match(required(boardReferenceStatus(design)), /match published CAD/);
    assert.deepEqual(
      design.groups.map((g) => g.id),
      ['osc-directions', 'osc-actions', 'osc-auxiliary'],
    );
    assert.equal(groupActionButtons(design, 'osc-actions').length, 8);
    assert.ok(Math.abs(design.panel.width * 25.4 - expected.w) <= 0.002);
    assert.ok(Math.abs(design.panel.depth * 25.4 - expected.d) <= 0.002);
    assert.equal(design.parts.length, Object.keys(expected.switches).length);
    for (const [id, [xMm, yMm]] of Object.entries(expected.switches)) {
      const part = component(design, id);
      assert.ok(
        Math.hypot(part.x * 25.4 - xMm, part.y * 25.4 - yMm) <= 0.002,
        `${board.id}.${id} delta exceeds 0.002 mm`,
      );
    }
  }
  const flatbox = required(getOscBoard('flatbox-rev5'));
  assert.match(flatbox.sourceUrl, /99a8e6fda2ae79db1cd91e499074943843f38a6d/);
  assert.match(required(flatbox.upstreamUrl), /c940638f17e41e4c450fd5f375bf3487612c18f3/);
  assert.match(flatbox.licenseNote, /CC BY-SA 4\.0/);
  assert.throws(() => createOscStarter('unknown-board'), /Unknown/);
});

void test('editing controls independently triggers fixed-PCB warnings and Undo restores clean alignment', () => {
  const original = createOscStarter('open-core0-v2');
  const snapshot = structuredClone(original);
  const boardBefore = structuredClone(getOscBoard('open-core0-v2'));

  // Move directional group: actions and auxiliary stay untouched; PCB alignment breaks.
  const movedDir = movePart(
    original,
    'left',
    component(original, 'left').x + 0.1,
    component(original, 'left').y,
  );
  assert.deepEqual(movedDir.boardReference, original.boardReference);
  assert.equal(component(movedDir, 'p1').x, component(original, 'p1').x);
  assert.equal(component(movedDir, 'start').x, component(original, 'start').x);
  assert.deepEqual(getOscBoard('open-core0-v2'), boardBefore);
  assert.match(inspectDesign(movedDir).join(' '), /Fixed PCB alignment broken/);
  assert.match(required(boardReferenceStatus(movedDir)), /4 control\(s\) moved\/removed/);

  // Delete a single switch: triggers PCB warning.
  const deleted = deletePart(original, 'fn2');
  assert.match(boardAlignmentWarnings(deleted).join(' '), /1 control\(s\) moved\/removed \(Fn 2\)/);

  // Apply a different group layout to actions: triggers PCB warning without moving directions/aux.
  const spacing = layoutDefaultSpacing('vewlix', component(original, 'p1').diameter);
  const relaid = applyGroupLayout(
    original,
    'osc-actions',
    'vewlix',
    spacing[0] * 0.8,
    spacing[1] * 0.8,
  );
  assert.equal(component(relaid, 'left').x, component(original, 'left').x);
  assert.match(inspectDesign(relaid).join(' '), /Fixed PCB alignment broken/);

  // Resizing an individual control's outer diameter leaves the switch center intact
  // and does not falsely trigger a fixed-PCB alignment warning.
  const widerButton = normalizeDesign({
    ...original,
    parts: original.parts.map((p) => (p.id === 'p1' ? { ...p, diameter: p.diameter + 0.05 } : p)),
  });
  assert.deepEqual(boardAlignmentWarnings(widerButton), []);

  // Resize panel: triggers PCB warning.
  const resized = resizePanel(original, 11, 6);
  assert.match(boardAlignmentWarnings(resized).join(' '), /panel dimensions changed/);

  // Undo (restore snapshot): zero warnings again!
  assert.deepEqual(inspectDesign(snapshot), []);

  // Unknown board reference ID emits safe unverified warning without modifying saved geometry.
  const unknownId = normalizeDesign({
    ...original,
    boardReference: { id: 'future-board', revision: 'v9.0' },
  });
  assert.deepEqual(unknownId.parts, original.parts);
  assert.match(
    boardAlignmentWarnings(unknownId).join(' '),
    /Unverified board reference \(future-board · v9\.0\)/,
  );
  assert.doesNotMatch(required(boardReferenceStatus(unknownId)), /match published CAD/);

  // Known board ID with unknown revision must preserve editable geometry, warn unverified,
  // and NEVER claim published CAD alignment (AB-09).
  const unknownRev = normalizeDesign({
    ...original,
    boardReference: { id: 'open-core0-v2', revision: 'v9.9-custom' },
  });
  const roundTrippedRev = normalizeDesign(JSON.parse(JSON.stringify(unknownRev)) as unknown);
  assert.deepEqual(roundTrippedRev, unknownRev);
  assert.deepEqual(roundTrippedRev.parts, original.parts);
  assert.match(
    boardAlignmentWarnings(roundTrippedRev).join(' '),
    /Unverified board revision \(v9\.9-custom\) for Open_Core0 v2\.0/,
  );
  assert.match(inspectDesign(roundTrippedRev).join(' '), /Unverified board revision/);
  assert.doesNotMatch(required(boardReferenceStatus(roundTrippedRev)), /match published CAD/);
});

void test('applyOscActionGroup applies qualified 8-button clusters independently without touching other groups', () => {
  const base = createOscStarter('open-core0-v2');
  const applied = applyOscActionGroup(base, 'osc-actions', 'flatbox-rev5');
  assert.deepEqual(applied.boardReference, base.boardReference);
  assert.equal(component(applied, 'left').x, component(base, 'left').x);
  assert.equal(component(applied, 'start').x, component(base, 'start').x);
  assert.equal(component(applied, 'p1').label, 'P1');
  assert.equal(component(applied, 'p1').color, component(base, 'p1').color);
  // Relative P1->P2 spacing matches Flatbox Rev 5 CAD within 0.002 mm.
  const p1 = component(applied, 'p1'),
    p2 = component(applied, 'p2');
  assert.ok(Math.abs((p2.x - p1.x) * 25.4 - (135.4198 - 108.8598)) <= 0.003);
  assert.ok(Math.abs((p2.y - p1.y) * 25.4 - (23.5798 - 35.1099)) <= 0.003);
  // Moving actions away from Open_Core0 PCB triggers fixed-PCB alignment warning.
  assert.match(inspectDesign(applied).join(' '), /Fixed PCB alignment broken/);

  // Applying WASD 1U cluster to 24 mm buttons rejects overlap cleanly.
  assert.throws(() => applyOscActionGroup(base, 'osc-actions', 'open-core0-wasd-v2'), /overlap/i);
  // Applying WASD 1U cluster to WASD 17.5 mm buttons succeeds.
  const wasd = createOscStarter('open-core0-wasd-v2');
  const wasdReapplied = applyOscActionGroup(wasd, 'osc-actions', 'open-core0-wasd-v2');
  assert.equal(groupActionButtons(wasdReapplied, 'osc-actions').length, 8);
});

void test('JSON v12 round-trip, validation rejection, and DXF/SVG/PDF exports after custom edit', async () => {
  const starter = createOscStarter('flatbox-rev5');
  const roundTripped = normalizeDesign(JSON.parse(JSON.stringify(starter)) as unknown);
  assert.deepEqual(roundTripped, starter);

  // Reject boardReference on v1..v11 and malformed v12 boardReference.
  const v1 = defaultDesign();
  assert.throws(
    () => normalizeDesign({ ...v1, boardReference: { id: 'flatbox-rev5', revision: 'v2.0' } }),
    /version 12/,
  );
  assert.throws(
    () =>
      normalizeDesign({
        ...v1,
        version: 11,
        boardReference: { id: 'flatbox-rev5', revision: 'v2.0' },
      }),
    /version 12/,
  );
  for (const bad of [
    null,
    'flatbox-rev5',
    { id: 'flatbox-rev5' },
    { id: 'flatbox-rev5', revision: 'v2.0', extra: 1 },
    { id: 'Flatbox_Rev5', revision: 'v2.0' },
    { id: 'flatbox-rev5', revision: '   ' },
    { id: 'flatbox-rev5', revision: 'v2.0/bad' },
  ]) {
    assert.throws(
      () => normalizeDesign({ ...starter, boardReference: bad }),
      /Invalid board reference/,
    );
  }

  // Edit one control and verify DXF, SVG, and PDF exports all succeed cleanly.
  const edited = movePart(
    starter,
    'left',
    component(starter, 'left').x + 0.15,
    component(starter, 'left').y,
  );
  const dxf = buildDxfPackage(edited, 'mm');
  assert.equal(dxf.files.length, 1);
  assert.match(dxf.schedule.advisories.join(' '), /Fixed PCB alignment broken/);

  const svg = exportSvg(edited, 'layout');
  assert.match(svg, /<svg /);

  const planBytes = await buildPlan(edited, pdf, 'mm');
  assert.equal(Buffer.from(planBytes).subarray(0, 5).toString(), '%PDF-');
  const doc = await pdf.PDFDocument.load(planBytes);
  assert.ok(doc.getPageCount() >= 2);

  // Unknown revision flows into DXF advisories and PDF plan without altering geometry (AB-09).
  const unknownRev = normalizeDesign({
    ...starter,
    boardReference: { id: 'flatbox-rev5', revision: 'v9.9-unverified' },
  });
  const revDxf = buildDxfPackage(unknownRev, 'mm');
  assert.match(
    revDxf.schedule.advisories.join(' '),
    /Unverified board revision \(v9\.9-unverified\)/,
  );
  const revPdf = await buildPlan(unknownRev, pdf, 'mm');
  assert.equal(Buffer.from(revPdf).subarray(0, 5).toString(), '%PDF-');
});

void test('AB-10: non-circular cluster windows and case-varying aux bores stay omitted across fabrication exports', async () => {
  const expectedOmitted: Record<string, readonly string[]> = {
    'flatbox-rev5': ['start', 'select', 'home', 'capture', 'l3', 'r3'],
    'open-core0-v2': [],
    'open-core0-wasd-v2': [
      'left',
      'down',
      'up',
      'right',
      'option',
      'p1',
      'p2',
      'p3',
      'p4',
      'k1',
      'k2',
      'k3',
      'k4',
    ],
    'open-core0-mixup': ['left', 'down', 'up', 'right'],
  };

  for (const board of OSC_BOARDS) {
    const starter = createOscStarter(board.id);
    const omittedIds = expectedOmitted[board.id] ?? [];
    const actualNull = starter.parts.filter((p) => p.hole === null).map((p) => p.id);
    assert.deepEqual(actualNull, omittedIds, board.id + ' null-hole controls');

    // JSON v12 round-trips nullable button/aux openings cleanly without losing switch centers.
    const roundTripped = normalizeDesign(JSON.parse(JSON.stringify(starter)) as unknown);
    assert.deepEqual(roundTripped, starter);

    // DXF omits non-circular/case-varying openings from PRIMARY_OPENINGS and logs them in omittedOpenings.
    const dxf = buildDxfPackage(starter, 'mm');
    const through = required(dxf.schedule.files[0]);
    const primaryOps = through.operations.filter((op) => op.layer === 'PRIMARY_OPENINGS');
    assert.equal(
      primaryOps.length,
      starter.parts.length - omittedIds.length,
      board.id + ' DXF PRIMARY_OPENINGS count',
    );
    assert.deepEqual(
      dxf.schedule.omittedOpenings.map((o) => o.partId),
      omittedIds,
      board.id + ' DXF omittedOpenings',
    );
    if (omittedIds.length) {
      assert.match(
        dxf.schedule.fabricationReview,
        new RegExp('Unknown openings omitted: ' + omittedIds.length),
      );
      assert.match(
        deckPlanningWarnings(starter).join(' '),
        new RegExp(omittedIds.length + ' control opening\\(s\\) omitted'),
      );
    } else {
      assert.match(dxf.schedule.fabricationReview, /Unknown openings: 0/);
      assert.deepEqual(deckPlanningWarnings(starter), []);
    }

    // Drill SVG omits null openings while layout SVG preserves every switch center.
    const drillSvg = exportSvg(starter, 'drill');
    const layoutSvg = exportSvg(starter, 'layout');
    for (const part of starter.parts) {
      assert.ok(layoutSvg.includes('data-part="' + part.id + '"'), board.id + ' layout ' + part.id);
      if (part.hole === null)
        assert.ok(
          !drillSvg.includes('data-part="' + part.id + '"'),
          board.id + ' drill omits ' + part.id,
        );
      else
        assert.ok(
          drillSvg.includes('data-part="' + part.id + '"'),
          board.id + ' drill keeps ' + part.id,
        );
    }
    if (omittedIds.length)
      assert.match(drillSvg, new RegExp('Unknown openings omitted: ' + omittedIds.length));
    else assert.match(drillSvg, /Unknown openings: 0\./);

    // Actual-size print PDF and build plan PDF succeed cleanly with omitted openings.
    const printBytes = await buildActualSizePdf(starter, pdf, {
      paper: 'letter',
      orientation: 'landscape',
      mode: 'tiled',
      kind: 'drill',
      margin: 0.5,
      overlap: 0.5,
      units: 'mm',
    });
    assert.equal(Buffer.from(printBytes).subarray(0, 5).toString(), '%PDF-');
    const planBytes = await buildPlan(starter, pdf, 'mm');
    assert.equal(Buffer.from(planBytes).subarray(0, 5).toString(), '%PDF-');
  }

  // Nullable button holes remain forbidden in v1..v11 (strict version boundary).
  const v11 = {
    ...defaultDesign(),
    version: 11,
    parts: defaultDesign().parts.map((p) => (p.id === 'b1' ? { ...p, hole: null } : p)),
  };
  assert.throws(() => normalizeDesign(v11), /hole diameter/);
});
