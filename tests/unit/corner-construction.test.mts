import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { cabinetCodec, inspectShell } from '../../.build/editor/editor/cabinet-model.mjs';
import { inspectCorners } from '../../.build/editor/editor/corner-geometry.mjs';
import {
  defaultCornerConstruction,
  validateCornerConstructions,
  validateReturnStock,
  type CornerConstruction,
} from '../../.build/editor/editor/corner-model.mjs';
import { solveCorners } from '../../.build/editor/editor/corner-solver.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cutCorner, type Anchor } from '../../.build/editor/editor/outline-math.mjs';
import { cabinetSpans, spanLength } from '../../.build/editor/editor/shell-spans.mjs';
import { required } from '../tooling-helpers.mts';

function reverseOutline(ps: readonly Anchor[]): Anchor[] {
  return [...ps].reverse().map((p) => {
    const out: Anchor = { x: p.x, y: p.y };
    if (p.o) out.i = [p.o[0], p.o[1]];
    if (p.i) out.o = [p.i[0], p.i[1]];
    return out;
  });
}

function rotateOutline(ps: readonly Anchor[], shift: number): Anchor[] {
  const n = ps.length;
  const k = ((shift % n) + n) % n;
  return [...ps.slice(k), ...ps.slice(0, k)].map((p) => structuredClone(p));
}

async function fourRoundTwinDock(radius = 0.5) {
  const base = await buildLegend(required(legends.find((l) => l.id === 'dock')));
  const geo = required(cabinetGeometry(base));
  let side = geo.side;
  for (const idx of [5, 4, 3, 2]) side = cutCorner(side, idx, 'round', radius);
  return geometryChange(base, { ...geo, side });
}

void test('#739 Twin dock four 0.5 in rounds identify GC4..GC7, inside/outside orientation, mirrored sheets, and exact winding invariance', async () => {
  const rounded = await fourRoundTwinDock(0.5);
  const res = inspectCorners(rounded);
  assert.equal(res.matched, true);
  assert.equal(res.customSide, true);
  assert.equal(res.reversedWinding, false);
  assert.equal(res.activeCorners.length, 4);
  assert.deepEqual(
    res.activeCorners.map((c) => [c.code, c.id, c.kind, c.steppedReturn]),
    [
      ['GC4', 'corner-return-1', 'round', true],
      ['GC5', 'corner-return-2', 'round', true],
      ['GC6', 'corner-player-edge', 'round', true],
      ['GC7', 'corner-rear-ledge', 'round', false],
    ],
  );
  // Verify inside (re-entrant) and outside (convex) corners are both identified
  const orientations = new Set(res.activeCorners.map((c) => c.orientation));
  assert.equal(orientations.has('outside'), true);
  assert.equal(orientations.has('inside'), true);

  // Verify tangent endpoints match cabinetSpans(c) and mirrored left/right sheets match exactly
  const spans = required(cabinetSpans(rounded));
  const { width, left, right } = rounded.shell;
  assert.ok(width !== null && left !== null && right !== null);
  for (const corner of res.activeCorners) {
    const prevSpan = required(spans[corner.prevSpanIndex]);
    const nextSpan = required(spans[corner.nextSpanIndex]);
    assert.ok(spanLength(corner.start, prevSpan.end) < 1e-9);
    assert.ok(spanLength(corner.end, nextSpan.start) < 1e-9);
    assert.ok(corner.tangentSetbackStart > 0.1);
    assert.ok(corner.tangentSetbackEnd > 0.1);
    assert.ok(corner.geometricRadius !== null && Math.abs(corner.geometricRadius - 0.5) < 0.02);
    assert.equal(corner.leftSheet?.xOutside, 0);
    assert.equal(corner.leftSheet?.xInside, left);
    assert.equal(corner.rightSheet?.xOutside, width);
    assert.equal(corner.rightSheet?.xInside, width - right);
    assert.deepEqual(corner.leftSheet?.start, corner.rightSheet?.start);
    assert.deepEqual(corner.leftSheet?.end, corner.rightSheet?.end);
  }

  // Reversing winding AND rotating anchor start index preserves every corner ID, ownership, and signature
  const geo = required(rounded.geometry);
  const reversed = geometryChange(rounded, {
    ...geo,
    side: rotateOutline(reverseOutline(geo.side), 3),
  });
  const revRes = inspectCorners(reversed);
  assert.equal(revRes.matched, true);
  assert.equal(revRes.reversedWinding, true);
  assert.deepEqual(
    revRes.activeCorners.map((c) => ({
      id: c.id,
      code: c.code,
      prevPartId: c.prevPartId,
      nextPartId: c.nextPartId,
      kind: c.kind,
      orientation: c.orientation,
      signature: c.signature,
    })),
    res.activeCorners.map((c) => ({
      id: c.id,
      code: c.code,
      prevPartId: c.prevPartId,
      nextPartId: c.nextPartId,
      kind: c.kind,
      orientation: c.orientation,
      signature: c.signature,
    })),
  );
});

void test('#739 Chamfers classify cleanly and ambiguous free-form side edits stay unresolved', async () => {
  const base = await buildLegend(required(legends.find((l) => l.id === 'dock')));
  const geo = required(cabinetGeometry(base));

  // Chamfer player-edge vertex (index 4 on Twin dock with 2 returns)
  const chamfered = geometryChange(base, {
    ...geo,
    side: cutCorner(geo.side, 4, 'chamfer', 0.75),
  });
  const chamRes = inspectCorners(chamfered);
  assert.equal(chamRes.matched, true);
  assert.equal(chamRes.activeCorners.length, 1);
  const c0 = required(chamRes.activeCorners[0]);
  assert.equal(c0.id, 'corner-player-edge');
  assert.equal(c0.kind, 'chamfer');
  assert.equal(c0.geometricRadius, null);
  assert.ok(Math.abs(c0.tangentSetbackStart - 0.75) < 1e-6);
  assert.ok(Math.abs(c0.tangentSetbackEnd - 0.75) < 1e-6);

  // Ambiguous free-form edit: shift player-edge and rear-ledge off their shell lines
  const freeformSide = geo.side.map((p, idx) =>
    idx === 4 || idx === 5 ? { x: p.x + 2, y: p.y + 1.5 } : p,
  );
  const ambiguous = geometryChange(base, { ...geo, side: freeformSide });
  const ambRes = inspectCorners(ambiguous);
  assert.equal(ambRes.matched, false);
  assert.ok(ambRes.ambiguousMessage !== null);
  assert.ok(ambRes.activeCorners.every((c) => c.ambiguous && c.kind === 'ambiguous'));
  const solved = solveCorners(ambiguous, 'in');
  assert.equal(solved.resolvedCount, 0);
  assert.equal(solved.allBlanks.length, 0);
  assert.ok(solved.holds.length > 0);
});

void test('#740 & #741 Segmented, purchased, reference, and bent corner construction, single-application setbacks/joints, and radius invalidation', async () => {
  const rounded = await fourRoundTwinDock(0.5);
  const { inside } = inspectShell(rounded.shell);
  assert.ok(inside !== null);
  const insp = inspectCorners(rounded);
  const gc4 = required(insp.activeCorners.find((c) => c.code === 'GC4'));
  const gc5 = required(insp.activeCorners.find((c) => c.code === 'GC5'));
  const gc6 = required(insp.activeCorners.find((c) => c.code === 'GC6'));
  const gc7 = required(insp.activeCorners.find((c) => c.code === 'GC7'));

  const specs: CornerConstruction[] = [
    // GC4: Fully specified segmented assembly with rabbet start & miter end
    {
      ...defaultCornerConstruction(gc4.id, gc4.signature, 'segmented'),
      material: '1/2 in Baltic birch',
      stock: 0.5,
      source: 'Measured sheet',
      setbackStart: 0.125,
      setbackEnd: 0,
      startJoint: 'rabbet',
      endJoint: 'miter',
      startDepth: 0.25,
      startGap: 0.03125,
      support: 'Internal glue blocks along both sides',
      fastenerAccess: 'verified',
      segmented: { segments: 4, facetWidth: 0.5, kerf: 0.125, backing: 'Kerf spline' },
    },
    // GC5: Purchased corner profile (counted once in purchasing, zero sheet blanks)
    {
      ...defaultCornerConstruction(gc5.id, gc5.signature, 'purchased'),
      material: 'Aluminum quarter-round',
      stock: 0.5,
      source: 'Extrusion catalog #Q-50',
      startJoint: 'butt',
      endJoint: 'butt',
      support: 'Side cleats',
      fastenerAccess: 'verified',
      purchased: {
        profile: '0.5 in radius extrusion',
        length: inside,
        unitBasis: 'in',
        overlap: 0,
      },
    },
    // GC6: Reference-only closure (always withheld from cut output)
    defaultCornerConstruction(gc6.id, gc6.signature, 'reference'),
    // GC7: Bent skin MISSING bend data -> stays held with explicit missing inputs (never inferred!)
    {
      ...defaultCornerConstruction(gc7.id, gc7.signature, 'bent'),
      material: '1/8 in bending ply',
      stock: 0.125,
      source: 'Supplier lot A',
      startJoint: 'butt',
      endJoint: 'butt',
      fastenerAccess: 'verified',
      bent: {
        developedLength: null,
        bendAllowance: null,
        kFactor: null,
        minRadius: null,
        basis: 'unknown',
        note: '',
      },
    },
  ];

  const withSpecs = geometryChange(
    {
      ...rounded,
      construction: {
        stock: { ...(rounded.construction?.stock ?? {}), front: 0.75 },
        returnStock: { 'return-1': 0.75 },
        operations: rounded.construction?.operations ?? [],
      },
    },
    {
      ...required(rounded.geometry),
      corners: specs,
    },
  );

  // Codec JSON round-trip preserves corners without bumping schemaVersion
  const roundTripped = await cabinetCodec.parse(await cabinetCodec.serialize(withSpecs));
  assert.equal(roundTripped.schemaVersion, rounded.schemaVersion);
  assert.deepEqual(roundTripped.geometry?.corners, specs);

  const solved = solveCorners(roundTripped, 'in');
  assert.equal(solved.resolvedCount, 2);
  assert.equal(solved.heldCount, 2);

  // GC4 segmented: 4 staves, single-application setback + #602 rabbet engagement (-0.125 + (0.25 - 0.03125) = +0.09375)
  const s4 = required(solved.byId.get(gc4.id));
  assert.equal(s4.status, 'resolved');
  assert.equal(s4.blanks.length, 4);
  assert.deepEqual(
    s4.blanks.map((b) => b.partId),
    [
      'corner-return-1-seg-1',
      'corner-return-1-seg-2',
      'corner-return-1-seg-3',
      'corner-return-1-seg-4',
    ],
  );
  assert.ok(Math.abs(s4.startAdjustment.engagement - 0.21875) < 1e-9);
  assert.ok(Math.abs(s4.startAdjustment.spanDelta - (0.21875 - 0.125)) < 1e-9);
  assert.equal(s4.endAdjustment.spanDelta, 0);
  assert.ok(Math.abs(s4.trimLengthEachSide - 2) < 1e-9);
  assert.ok(Math.abs(s4.trimLengthTotal - 4) < 1e-9);

  // GC5 purchased: 0 sheet blanks, 1 purchased item (no duplicate stock/purchase)
  const s5 = required(solved.byId.get(gc5.id));
  assert.equal(s5.status, 'resolved');
  assert.equal(s5.blanks.length, 0);
  assert.equal(s5.purchased?.quantity, 1);
  assert.equal(s5.purchased?.length, inside);

  // GC6 reference-only: held out of cut output
  const s6 = required(solved.byId.get(gc6.id));
  assert.equal(s6.status, 'reference');
  assert.equal(s6.blanks.length, 0);
  assert.equal(s6.purchased, null);

  // GC7 bent missing bend data: held with explicit bend prompts
  const s7 = required(solved.byId.get(gc7.id));
  assert.equal(s7.status, 'held');
  assert.equal(s7.blanks.length, 0);
  assert.ok(s7.missing.some((m) => /developed blank length/i.test(m)));
  assert.ok(s7.missing.some((m) => /bend allowance/i.test(m)));
  assert.ok(s7.missing.some((m) => /bend data basis/i.test(m)));

  // Supplying bent coupon data with minRadius tighter than 0.5 in still holds explicitly;
  // valid minRadius <= 0.5 in resolves to corner-rear-ledge-wrap!
  const bentTight = specs.map((s) =>
    s.id === gc7.id
      ? {
          ...s,
          bent: {
            developedLength: 1.15,
            bendAllowance: 0.06,
            kFactor: 0.4,
            minRadius: 0.75,
            basis: 'measured' as const,
            note: 'Shop coupon #1',
          },
        }
      : s,
  );
  const tightRes = solveCorners(roundTripped, 'in', bentTight);
  assert.equal(required(tightRes.byId.get(gc7.id)).status, 'held');
  assert.ok(required(tightRes.byId.get(gc7.id)).holds.some((h) => /minimum bend radius/i.test(h)));

  const bentValid = bentTight.map((s) =>
    s.id === gc7.id && s.bent ? { ...s, bent: { ...s.bent, minRadius: 0.4 } } : s,
  );
  const validRes = solveCorners(roundTripped, 'in', bentValid);
  const s7Valid = required(validRes.byId.get(gc7.id));
  assert.equal(s7Valid.status, 'resolved');
  assert.equal(s7Valid.blanks.length, 1);
  assert.equal(s7Valid.blanks[0]?.partId, 'corner-rear-ledge-wrap');
  assert.equal(s7Valid.blanks[0]?.span, 1.15);

  // Editing ONLY GC4's radius from 0.5 -> 0.75 in invalidates ONLY GC4 (GC5 stays resolved!)
  const baseDock = await buildLegend(required(legends.find((l) => l.id === 'dock')));
  const baseGeo = required(cabinetGeometry(baseDock));
  let changedSide = baseGeo.side;
  changedSide = cutCorner(changedSide, 5, 'round', 0.5);
  changedSide = cutCorner(changedSide, 4, 'round', 0.5);
  changedSide = cutCorner(changedSide, 3, 'round', 0.5);
  changedSide = cutCorner(changedSide, 2, 'round', 0.75);
  const editedRadius = geometryChange(roundTripped, {
    ...required(roundTripped.geometry),
    side: changedSide,
    corners: specs,
  });
  const afterEdit = solveCorners(editedRadius, 'in');
  assert.equal(required(afterEdit.byId.get(gc4.id)).status, 'stale');
  assert.equal(required(afterEdit.byId.get(gc4.id)).blanks.length, 0);
  assert.equal(required(afterEdit.byId.get(gc5.id)).status, 'resolved');
});

void test('Runtime validators fail closed on untrusted corner JSON and all 51 presets stay untouched', async () => {
  assert.throws(() => validateCornerConstructions([{ id: 'bad-id' }]));
  assert.throws(() =>
    validateCornerConstructions([
      defaultCornerConstruction('corner-player-edge', 'sig', 'reference'),
      defaultCornerConstruction('corner-player-edge', 'sig', 'reference'),
    ]),
  );
  assert.throws(() =>
    validateCornerConstructions([
      {
        ...defaultCornerConstruction('corner-player-edge', 'sig', 'segmented'),
        segmented: { segments: 1, facetWidth: 0.5, kerf: 0.125, backing: '' },
      },
    ]),
  );
  assert.throws(() =>
    validateCornerConstructions([
      {
        ...defaultCornerConstruction('corner-player-edge', 'sig', 'segmented'),
        startJoint: 'butt',
        startDepth: 0.25,
      },
    ]),
  );
  assert.throws(() => validateReturnStock({ 'return-13': 0.5 }));
  assert.deepEqual(validateReturnStock({ 'return-1': 0.75, 'return-2': 0.5 }), {
    'return-1': 0.75,
    'return-2': 0.5,
  });

  // All 51 untouched presets report zero active curved corners and zero holds
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const doc = await buildLegend(l);
    const sol = solveCorners(doc, 'in');
    assert.equal(sol.inspection.matched, true, l.id);
    assert.equal(sol.corners.length, 0, l.id);
    assert.equal(sol.holds.length, 0, l.id);
  }
});

void test('#741/#742 Downstream single-application reconciliation, overlapping setback guard, section views, and Workshop corner evidence', async () => {
  const { readFile } = await import('node:fs/promises');
  const { runCornerConstructionAudit } =
    await import('../../scripts/corner-construction-audit.mts');
  const summary = await runCornerConstructionAudit(false);
  const committed = (
    await readFile(new URL('../../docs/CABINET-CONSTRUCTION-II.md', import.meta.url), 'utf8')
  ).replaceAll('\r\n', '\n');
  assert.equal(summary.report, committed);
  assert.equal(summary.presets, 51);
  assert.ok(summary.computedFrontRaw !== null);
  assert.ok(Math.abs(summary.computedFrontRaw - summary.expectedFrontRaw) < 1e-6);

  // Verify overlapping corner extra setbacks across a short return span trigger an explicit hold
  const rounded = await fourRoundTwinDock(0.5);
  const insp = inspectCorners(rounded);
  const gc4 = required(insp.activeCorners.find((c) => c.code === 'GC4'));
  const gc5 = required(insp.activeCorners.find((c) => c.code === 'GC5'));
  const overlapSpecs: CornerConstruction[] = [
    {
      ...defaultCornerConstruction(gc4.id, gc4.signature, 'segmented'),
      material: 'Plywood',
      stock: 0.75,
      source: 'Sheet A',
      setbackEnd: 20,
      startJoint: 'butt',
      endJoint: 'butt',
      fastenerAccess: 'verified',
      segmented: { segments: 4, facetWidth: 6, kerf: 0.125, backing: 'Spline' },
    },
    {
      ...defaultCornerConstruction(gc5.id, gc5.signature, 'segmented'),
      material: 'Plywood',
      stock: 0.75,
      source: 'Sheet A',
      setbackStart: 20,
      startJoint: 'butt',
      endJoint: 'butt',
      fastenerAccess: 'verified',
      segmented: { segments: 4, facetWidth: 6, kerf: 0.125, backing: 'Spline' },
    },
  ];
  const overlapSol = solveCorners(rounded, 'in', overlapSpecs);
  assert.equal(required(overlapSol.byId.get(gc4.id)).status, 'held');
  assert.equal(required(overlapSol.byId.get(gc5.id)).status, 'held');
  assert.equal(overlapSol.allBlanks.length, 0);
  assert.ok(overlapSol.holds.some((h) => /combined corner setbacks exceed/i.test(h)));

  // Verify section views render propagated endpoints without NaN/Infinity
  const { shellViews } = await import('../../.build/editor/editor/sheet-views.mjs');
  const html = shellViews(rounded, 'in');
  assert.ok(html.includes('data-view="front"'));
  assert.ok(html.includes('data-view="plan"'));
  assert.ok(html.includes('data-view="side"'));
  assert.doesNotMatch(html, /NaN|Infinity/);

  // Verify Workshop.corners validation rejects malformed & duplicate entries
  const { readWorkshopCorners } = await import('../../.build/editor/editor/corner-plan.mjs');
  assert.deepEqual(
    readWorkshopCorners([
      { id: 'corner-return-1', signature: gc4.signature, verified: true, note: 'Dry-fit ok' },
    ]),
    [{ id: 'corner-return-1', signature: gc4.signature, verified: true, note: 'Dry-fit ok' }],
  );
  assert.throws(() =>
    readWorkshopCorners([
      { id: 'corner-return-1', signature: gc4.signature, verified: true, note: 'a' },
      { id: 'corner-return-1', signature: gc4.signature, verified: false, note: 'b' },
    ]),
  );
  assert.throws(() =>
    readWorkshopCorners([{ id: 'bad', signature: 'sig', verified: true, note: '' }]),
  );
  assert.throws(() =>
    readWorkshopCorners([
      { id: 'corner-return-1', signature: 'bad\u0007sig', verified: true, note: '' },
    ]),
  );
});

void test('#731 Review regressions: non-sheet-before-blank label alignment, inside vs outside miter bevel sign, stock/tangent/stave guards, separate-face guard, returnStock preset retention, privacy scrub, and purchased labels', async () => {
  const { finishCuts } = await import('../../.build/editor/editor/ready-cuts.mjs');
  const { effective, newWorkshop } = await import('../../.build/editor/editor/ready-record.mjs');
  const { reviewWorkshop } = await import('../../.build/editor/editor/ready-review.mjs');
  const { sequenceReport } = await import('../../.build/editor/editor/ready-sequence-model.mjs');
  const { panelCornerSignature } = await import('../../.build/editor/editor/corner-plan.mjs');
  const { suggestFraming } = await import('../../.build/editor/editor/woodworking-presets.mjs');
  const { sharedProject } = await import('../../.build/editor/editor/build-privacy.mjs');
  const { emptyArtwork } = await import('../../.build/editor/editor/art-model.mjs');
  const { defaultDesign } = await import('../../.build/editor/model.mjs');

  const rounded = await fourRoundTwinDock(0.5);
  const inspected = inspectCorners(rounded);
  const gc4 = required(inspected.corners.find((x) => x.code === 'GC4')); // inside 90° round
  const gc5 = required(inspected.corners.find((x) => x.code === 'GC5')); // outside 90° round
  const gc7 = required(inspected.corners.find((x) => x.code === 'GC7')); // inside -75.1° round

  // 1. Non-sheet corners (GC4 purchased with omitted optional stock, GC5 & GC6 reference) BEFORE
  //    segmented corner (GC7 inside -75.1° on 0.75 in primary sheet stock) must align
  //    labels[p.index - 1] exactly to GC7-1..4 and include GC4 in 03-labels.html!
  const withStavesOnGc7 = {
    ...rounded,
    construction: {
      stock: { ...(rounded.construction?.stock ?? {}), front: 0.75, deck: 0.75, display: 0.75 },
      returnStock: { 'return-1': 0.75, 'return-2': 0.75 },
      operations: rounded.construction?.operations ?? [],
    },
    geometry: {
      ...required(rounded.geometry),
      corners: [
        {
          ...defaultCornerConstruction(gc4.id, gc4.signature, 'purchased'),
          source: 'Catalog #Q-50',
          fastenerAccess: 'verified' as const,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          purchased: {
            profile: '0.5 in quarter-round',
            length: 40.5,
            unitBasis: 'in' as const,
            overlap: null,
          },
        },
        {
          ...defaultCornerConstruction(gc7.id, gc7.signature, 'segmented'),
          material: 'Baltic birch plywood',
          stock: 0.75,
          source: 'Sheet A',
          fastenerAccess: 'verified' as const,
          startJoint: 'miter' as const,
          endJoint: 'miter' as const,
          segmented: { segments: 4, facetWidth: 0.5, kerf: 0.125, backing: 'Spline' },
        },
      ] satisfies CornerConstruction[],
    },
  };
  const ws = newWorkshop(withStavesOnGc7, 'b'.repeat(64));
  const rev = reviewWorkshop(withStavesOnGc7, ws, 'in');
  const seq = sequenceReport(rev.layout, 'in', rev.labels, rev.issues);
  const stavePieces = seq.pieces.filter((row) => row[0]?.includes('GC7-'));
  assert.equal(stavePieces.length, 4, 'All 4 GC7 staves must map to GC7-1..GC7-4 without shift');
  assert.ok(stavePieces.some((r) => r[0]?.includes('GC7-1')));
  assert.ok(stavePieces.some((r) => r[0]?.includes('GC7-4')));
  assert.ok(
    !seq.pieces.some((row) => row[0]?.includes('GC4 ·') && row[2] !== 'Separate stock'),
    'Non-sheet GC4 must never receive a GC7 sheet placement label',
  );
  assert.ok(
    !seq.pieces.some((row) => /\bGC[56]\b/.test(row[0] ?? '')),
    'Reference GC5/GC6 must never receive a sheet placement label',
  );
  assert.ok(
    seq.pieces.some((row) => row[0]?.startsWith('GC4 ·') && row[2] === 'Separate stock'),
    'Resolved purchased GC4 with omitted optional stock must still appear in 03-labels.html',
  );

  // 2. Inside (re-entrant) vs outside (convex) miter bevel sign and blank length
  // GC4 is inside 90° round (Front -> Front return 1); GC5 is outside 90° round (Front return 1 -> Front return 2).
  const bothMiter = {
    ...withStavesOnGc7,
    geometry: {
      ...required(withStavesOnGc7.geometry),
      corners: [
        {
          ...defaultCornerConstruction(gc4.id, gc4.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.75,
          source: 'Sheet A',
          fastenerAccess: 'verified' as const,
          startJoint: 'miter' as const,
          endJoint: 'butt' as const,
          segmented: { segments: 4, facetWidth: 0.5, kerf: 0.125, backing: 'Spline' },
        },
        {
          ...defaultCornerConstruction(gc5.id, gc5.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.375,
          source: 'Sheet B',
          fastenerAccess: 'verified' as const,
          startJoint: 'miter' as const,
          endJoint: 'butt' as const,
          segmented: { segments: 4, facetWidth: 0.35, kerf: 0.125, backing: 'Spline' },
        },
      ] satisfies CornerConstruction[],
    },
  };
  const wsMiter = newWorkshop(bothMiter, 'c'.repeat(64));
  const cutsMiter = finishCuts(bothMiter, effective(bothMiter, wsMiter), wsMiter.joints.ends, 'in');
  const frontCut = required(cutsMiter.panels.find((p) => p.index === 3)); // Front (ends at GC4 inside)
  const ret1Cut = required(cutsMiter.panels.find((p) => p.index === 4)); // Front return 1 (GC4 -> GC5 outside)
  const ret2Cut = required(cutsMiter.panels.find((p) => p.index === 5)); // Front return 2 (ends at held GC6)
  const delta = 0.75 * Math.tan((5.625 * Math.PI) / 180);
  // Inside miter on Front end: inside face is LONGER than outside face by delta!
  assert.ok(frontCut.inner !== null && frontCut.outer !== null);
  assert.ok(
    Math.abs(frontCut.inner - frontCut.outer - delta) < 1e-4,
    'Inside miter lengthens inner face',
  );
  assert.ok(frontCut.raw !== null && Math.abs(frontCut.raw - frontCut.inner) < 1e-4);
  // Outside miter on Front return 1 end: inside face is SHORTER than outside face by delta!
  assert.ok(ret1Cut.inner !== null && ret1Cut.outer !== null);
  assert.ok(
    Math.abs(ret1Cut.outer - ret1Cut.inner - delta) < 1e-4,
    'Outside miter shortens inner face',
  );
  assert.ok(ret1Cut.raw !== null && Math.abs(ret1Cut.raw - ret1Cut.outer) < 1e-4);
  // Front return 2 still touches held GC6 so its blank stays blocked (raw === null)
  assert.equal(ret2Cut.raw, null);

  // 3. Separate-face guard: marking Front as 'Opening' at resolved GC4 must still hold
  const wsSep = newWorkshop(bothMiter, 'd'.repeat(64));
  wsSep.decisions[3] = 'Opening'; // Front
  required(wsSep.parts[3]).source = 'Open service bay';
  const sepCuts = finishCuts(bothMiter, effective(bothMiter, wsSep), wsSep.joints.ends, 'in');
  assert.ok(sepCuts.holds.some((h) => /separate insert or opening/i.test(h)));

  // 4. Guards: rabbet without corner stock, miter on tangent round, outside stock >= R, inside narrow stave
  const guardCab = {
    ...rounded,
    construction: {
      stock: { ...(rounded.construction?.stock ?? {}), front: 0.75, deck: 0.75, display: 0.75 },
      returnStock: { 'return-1': 0.75, 'return-2': 0.75 },
      operations: [],
    },
    geometry: {
      ...required(rounded.geometry),
      corners: [
        {
          ...defaultCornerConstruction(gc4.id, gc4.signature, 'purchased'),
          source: 'Cat',
          fastenerAccess: 'verified' as const,
          startJoint: 'rabbet' as const,
          startDepth: 0.25,
          startGap: 0.03125,
          endJoint: 'miter' as const, // invalid miter on tangent round!
          purchased: {
            profile: 'Round',
            length: 40.5,
            unitBasis: 'in' as const,
            overlap: null,
          },
        },
        {
          ...defaultCornerConstruction(gc5.id, gc5.signature, 'segmented'),
          material: 'Ply',
          stock: 0.75, // >= 0.5 in outside radius -> self-intersects!
          source: 'Sheet',
          fastenerAccess: 'verified' as const,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          segmented: { segments: 4, facetWidth: 0.5, kerf: 0.125, backing: '' },
        },
        {
          ...defaultCornerConstruction(gc7.id, gc7.signature, 'segmented'),
          material: 'Ply',
          stock: 0.75,
          source: 'Sheet',
          fastenerAccess: 'verified' as const,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          segmented: { segments: 4, facetWidth: 0.3, kerf: 0.125, backing: '' }, // < inside back-face width!
        },
      ] satisfies CornerConstruction[],
    },
  };
  const guardSol = solveCorners(guardCab, 'in');
  const s4 = required(guardSol.byId.get(gc4.id));
  const s5 = required(guardSol.byId.get(gc5.id));
  const s7 = required(guardSol.byId.get(gc7.id));
  assert.ok(s4.missing.some((x) => /corner stock thickness/i.test(x)));
  assert.ok(s4.holds.some((x) => /tangent round/i.test(x)));
  assert.ok(s5.holds.some((x) => /self-intersect/i.test(x)));
  assert.ok(s7.holds.some((x) => /back-face width/i.test(x)));

  // 5. Woodworking preset preserves returnStock; privacy scrub clears bent.note; panelCornerSignature is order-invariant
  const framingRes = suggestFraming(withStavesOnGc7);
  if (framingRes.next) {
    assert.deepEqual(framingRes.next.construction?.returnStock, {
      'return-1': 0.75,
      'return-2': 0.75,
    });
  }
  const withNote = {
    ...withStavesOnGc7,
    geometry: {
      ...required(withStavesOnGc7.geometry),
      corners: [
        ...(withStavesOnGc7.geometry.corners ?? []).filter((x) => x.id !== gc7.id),
        {
          ...defaultCornerConstruction(gc7.id, gc7.signature, 'bent'),
          material: 'Ply',
          stock: 0.125,
          source: 'Lot',
          fastenerAccess: 'verified' as const,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          bent: {
            developedLength: 1,
            bendAllowance: 0.78,
            kFactor: 0.42,
            minRadius: 0.5,
            basis: 'measured' as const,
            note: 'Private shop coupon 2027-01-01',
          },
        },
      ] satisfies CornerConstruction[],
    },
  };
  const scrubbed = await sharedProject(
    { version: 1, design: defaultDesign(), artwork: emptyArtwork(), cabinet: withNote },
    { notes: false, costs: true, measurements: true },
  );
  assert.equal(
    scrubbed.cabinet?.geometry?.corners?.find((x: CornerConstruction) => x.id === gc7.id)?.bent
      ?.note,
    '',
  );

  const reversedCorners = {
    ...withStavesOnGc7,
    geometry: {
      ...required(withStavesOnGc7.geometry),
      corners: [...(withStavesOnGc7.geometry.corners ?? [])].reverse(),
    },
  };
  assert.deepEqual(
    panelCornerSignature(withStavesOnGc7, 2),
    panelCornerSignature(reversedCorners, 2),
  );
});
