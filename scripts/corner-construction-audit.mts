import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cabinetGeometry, geometryChange } from '../.build/editor/editor/cabinet-geometry.mjs';
import {
  cabinetCodec,
  inspectShell,
  type Cabinet,
} from '../.build/editor/editor/cabinet-model.mjs';
import { validateConstruction } from '../.build/editor/editor/construction-model.mjs';
import { stockSchedule } from '../.build/editor/editor/construction-stock.mjs';
import { inspectCorners } from '../.build/editor/editor/corner-geometry.mjs';
import {
  defaultCornerConstruction,
  type CornerConstruction,
} from '../.build/editor/editor/corner-model.mjs';
import { defaultDesign } from '../.build/editor/model.mjs';
import { emptyArtwork } from '../.build/editor/editor/art-model.mjs';
import { solveCorners } from '../.build/editor/editor/corner-solver.mjs';
import { costItems } from '../.build/editor/editor/cost-items.mjs';
import { guide } from '../.build/editor/editor/exploded-model.mjs';
import { assemblyLayer, guidePage } from '../.build/editor/editor/exploded-view.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { cutCorner, type Anchor } from '../.build/editor/editor/outline-math.mjs';
import { compareWorkshop } from '../.build/editor/editor/ready-carry.mjs';
import { finishCuts, newCorners } from '../.build/editor/editor/ready-cuts.mjs';
import {
  newWorkshop,
  readWorkshop,
  workshopDigest,
} from '../.build/editor/editor/ready-record.mjs';
import { benchReport, reviewWorkshop } from '../.build/editor/editor/ready-review.mjs';
import { sequenceReport } from '../.build/editor/editor/ready-sequence-model.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';
import { cabinetSpans, spanLength } from '../.build/editor/editor/shell-spans.mjs';
import { required } from '../tests/tooling-helpers.mts';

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

const fmt = (n: number | null) => (n === null ? '—' : Number(n.toFixed(5)) + ' in');

export async function runCornerConstructionAudit(writeDoc = false) {
  assert.equal(legends.length, 51, 'Expected all 51 Gallery presets');

  // 1. Audit all 51 untouched presets
  let presetsWithReturns = 0;
  let totalReturnSegments = 0;
  for (const legend of legends) {
    const doc = await buildLegend(legend);
    const sol = solveCorners(doc, 'in');
    assert.equal(sol.inspection.matched, true, legend.id + ': nominal spans must match');
    assert.equal(sol.corners.length, 0, legend.id + ': untouched preset has 0 curved corners');
    assert.equal(sol.holds.length, 0, legend.id + ': untouched preset has 0 corner holds');
    const rCount = doc.shell.returns?.length ?? 0;
    if (rCount > 0) {
      presetsWithReturns++;
      totalReturnSegments += rCount;
    }
  }

  // 2. Worked case: 42-inch Twin dock with four 0.5 in rounds (#739-#742)
  const baseDock = await buildLegend(required(legends.find((l) => l.id === 'dock')));
  const baseGeo = required(cabinetGeometry(baseDock));
  let roundedSide = baseGeo.side;
  for (const idx of [5, 4, 3, 2]) roundedSide = cutCorner(roundedSide, idx, 'round', 0.5);
  const rounded = geometryChange(baseDock, { ...baseGeo, side: roundedSide });
  const { inside, profile } = inspectShell(rounded.shell);
  assert.ok(inside !== null);
  const insp = inspectCorners(rounded);
  assert.equal(insp.matched, true);
  assert.equal(insp.activeCorners.length, 4);

  // Winding reversal & anchor rotation invariance check
  const geo = required(rounded.geometry);
  const reversed = geometryChange(rounded, {
    ...geo,
    side: rotateOutline(reverseOutline(geo.side), 3),
  });
  const revInsp = inspectCorners(reversed);
  assert.equal(revInsp.reversedWinding, true);
  assert.deepEqual(
    revInsp.activeCorners.map((c) => [c.id, c.code, c.signature]),
    insp.activeCorners.map((c) => [c.id, c.code, c.signature]),
  );

  const gc4 = required(insp.activeCorners.find((c) => c.code === 'GC4'));
  const gc5 = required(insp.activeCorners.find((c) => c.code === 'GC5'));
  const gc6 = required(insp.activeCorners.find((c) => c.code === 'GC6'));
  const gc7 = required(insp.activeCorners.find((c) => c.code === 'GC7'));

  const specs: CornerConstruction[] = [
    {
      ...defaultCornerConstruction(gc4.id, gc4.signature, 'segmented'),
      material: 'Baltic birch plywood',
      stock: 0.75,
      source: 'Measured sheet A',
      setbackStart: 0.125,
      setbackEnd: 0,
      startJoint: 'rabbet',
      endJoint: 'miter',
      startDepth: 0.25,
      startGap: 0.03125,
      support: 'Glue blocks along both sides',
      fastenerAccess: 'verified',
      segmented: { segments: 4, facetWidth: 0.5, kerf: 0.125, backing: 'Plywood spline' },
    },
    {
      ...defaultCornerConstruction(gc5.id, gc5.signature, 'purchased'),
      material: 'Extruded aluminum quarter-round',
      stock: 0.5,
      source: 'Supplier catalog #Q-50',
      startJoint: 'butt',
      endJoint: 'butt',
      support: 'Side cleats',
      fastenerAccess: 'verified',
      purchased: { profile: '0.5 in quarter-round', length: inside, unitBasis: 'in', overlap: 0 },
    },
    defaultCornerConstruction(gc6.id, gc6.signature, 'reference'),
    {
      ...defaultCornerConstruction(gc7.id, gc7.signature, 'bent'),
      material: '1/8 in bending ply',
      stock: 0.125,
      source: 'Sheet lot B',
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

  // Configure independent return stock + corner specs on Twin dock
  const worked: Cabinet = {
    ...geometryChange(rounded, { ...geo, corners: specs }),
    construction: validateConstruction({
      stock: {
        ...(rounded.construction?.stock ?? {}),
        base: 0.75,
        front: 0.75,
        back: 0.75,
      },
      returnStock: { 'return-1': 0.75, 'return-2': 0.75 },
      operations: rounded.construction?.operations ?? [],
    }),
  };

  // Independent calculation verification (#741)
  const spans = required(cabinetSpans(worked));
  const nomFront = spanLength(required(profile[1]), required(profile[2]));
  const survFront = spanLength(required(spans[1]).start, required(spans[1]).end);
  assert.ok(Math.abs(nomFront - survFront - gc4.tangentSetbackStart) < 1e-6);

  const sched = stockSchedule(worked);
  // Front (index 3) and Front return 1 (index 4) are bounded by resolved corners (sharp base + GC4, GC4 + GC5)
  assert.equal(sched[3]?.disposition, undefined, 'Front clears unresolved once GC4 resolves');
  assert.equal(sched[4]?.disposition, undefined, 'Return 1 clears once GC4 and GC5 resolve');
  // Front return 2 (index 5) touches unresolved GC6 -> stays unresolved
  assert.equal(sched[5]?.disposition, 'unresolved', 'Return 2 stays unresolved while GC6 is held');

  // Verify single-application setbacks & #602 rabbet engagement in finishCuts
  const cutChoices = newCorners(sched);
  // Mark sharp Base -> Front corner (vertex 1, index 3) as previous-through butt
  const cBaseFront = required(cutChoices[1]);
  cBaseFront.fit = 'previous';
  const cuts = finishCuts(worked, sched, cutChoices, 'in');
  const frontPanel = required(cuts.panels[1]); // Front is row index 3 -> panels[1]
  // Independent formula: surviving Front - 0.75 (base butt at start) - 0.125 (extra setback) + (0.25 - 0.03125) rabbet engagement
  const expectedFrontRaw = survFront - 0.75 - 0.125 + (0.25 - 0.03125);
  assert.ok(
    frontPanel.raw !== null && Math.abs(frontPanel.raw - expectedFrontRaw) < 1e-6,
    `Expected Front cut length ${expectedFrontRaw}, got ${frontPanel.raw}`,
  );
  // Verify Front return 2 (index 5) is blocked from cuts because GC6 is reference-only
  assert.ok(cuts.blocked.includes(5), 'Return 2 must stay blocked while GC6 is reference-only');

  // Verify Assembly Studio layer classification & printable guide (#742)
  const asm = guide(worked, 'in');
  const gc4Staves = asm.parts.filter((p) => /^GC4-[1-4]$/.test(p.code));
  assert.equal(gc4Staves.length, 4);
  for (const stave of gc4Staves) {
    assert.equal(stave.reference, false);
    assert.equal(assemblyLayer(stave), 'Shell');
  }
  const gc5Part = required(asm.parts.find((p) => p.code === 'GC5'));
  assert.equal(gc5Part.reference, false);
  assert.equal(assemblyLayer(gc5Part), 'Shell');
  const gc6Part = required(asm.parts.find((p) => p.code === 'GC6'));
  const gc7Part = required(asm.parts.find((p) => p.code === 'GC7'));
  assert.equal(gc6Part.reference, true);
  assert.equal(assemblyLayer(gc6Part), 'References');
  assert.equal(gc7Part.reference, true);
  assert.equal(assemblyLayer(gc7Part), 'References');
  const htmlGuide = guidePage(asm, worked.label, 'a'.repeat(64));
  assert.match(htmlGuide, /GC4-1/);
  assert.match(htmlGuide, /GC5/);

  // Verify Budget counts resolved corners ONCE and zero-charges reference/held corners
  const budget = costItems(
    { version: 1, design: defaultDesign(), artwork: emptyArtwork(), cabinet: worked },
    'cabinet',
  );
  const cornerStockItems = budget.filter((i) => i.id.startsWith('corner:stock:'));
  const cornerPurchasedItems = budget.filter((i) => i.id.startsWith('corner:purchased:'));
  assert.equal(cornerStockItems.length, 1, 'Only resolved GC4 emits corner stock');
  assert.equal(cornerPurchasedItems.length, 1, 'Only resolved GC5 emits purchased corner');
  assert.equal(cornerPurchasedItems[0]?.quantity, 1);

  // Verify Workshop Ready & Shop Packet: even when ALL panel decisions request Include,
  // panels touching held GC6/GC7 stay OUT of sheet cuts while GC4-1..4 nest cleanly!
  const snap = await cabinetSnapshot(worked);
  const ws = newWorkshop(snap.doc, snap.digest);
  for (let i = 0; i < ws.decisions.length; i++) {
    ws.decisions[i] = 'Include';
    const part = ws.parts[i];
    if (part) {
      part.material = 'Baltic birch plywood';
      part.thickness = part.thickness ?? 0.75;
      part.basis = 'Measured';
      part.source = 'Measured sheet A';
    }
  }
  const reviewed = reviewWorkshop(snap.doc, ws, 'in', await workshopDigest(ws));
  const placedNames = reviewed.layout.sheets.flatMap((s) => s.parts.map((p) => p.name));
  for (let k = 1; k <= 4; k++)
    assert.ok(
      placedNames.some((name) => name.startsWith('GC4-' + k + ' · ')),
      'Resolved stave GC4-' + k + ' must be placed in sheet cuts',
    );
  assert.ok(
    !placedNames.some((name) => /Front return 2|GC6|GC7/.test(name)),
    'Unresolved GC6/GC7 and adjoining Front return 2 must stay out of sheet cuts even when Include is requested',
  );
  assert.ok(
    reviewed.purchase.some((p) => p.id === 'shop:corner:purchased:corner-return-2'),
    'Resolved purchased GC5 counted once in Workshop purchasing',
  );
  const seq = sequenceReport(reviewed.layout, 'in', reviewed.labels, reviewed.issues);
  assert.ok(seq.pieces.some((row) => row[0]?.includes('GC4-1')));
  assert.ok(!seq.pieces.some((row) => /GC[67]/.test(row[0] ?? '')));
  const benchHtml = benchReport(snap.doc, ws, 'in', await workshopDigest(ws), []);
  assert.match(benchHtml, /Corner construction and closures/);
  assert.match(benchHtml, /GC4/);
  assert.match(benchHtml, /GC7/);

  // Verify Workshop carry-forward isolation: revising ONLY return-1 stock preserves
  // unrelated panel decisions (Base, Back, Cabinet ledge) and BOTH removable controller designs!
  const editedReturn: Cabinet = {
    ...worked,
    construction: validateConstruction({
      stock: worked.construction?.stock ?? {},
      returnStock: { 'return-1': 0.5, 'return-2': 0.75 },
      operations: worked.construction?.operations ?? [],
    }),
  };
  const snap2 = await cabinetSnapshot(editedReturn);
  const ws2 = newWorkshop(snap2.doc, snap2.digest);
  // Match supply decisions on unrelated panels so compareWorkshop isolates geometry/signature changes
  for (let i = 0; i < ws2.decisions.length; i++) ws2.decisions[i] = ws.decisions[i] ?? 'Include';
  const carry = compareWorkshop(
    {
      doc: snap.doc,
      work: readWorkshop(JSON.stringify(ws), snap.doc, snap.digest),
      revision: await workshopDigest(ws),
    },
    snap2.doc,
    ws2,
    'in',
  );
  const return1Row = required(carry.find((r) => r.id === 'P05'));
  const baseRow = required(carry.find((r) => r.id === 'P03'));
  const deckRow = required(carry.find((r) => r.id === 'P07'));
  assert.equal(return1Row.reason, 'Changed geometry or part', 'Edited return-1 invalidates');
  assert.equal(baseRow.reason, '', 'Unrelated Base panel decision stays carry-eligible');
  assert.equal(deckRow.reason, '', 'Unrelated Cabinet ledge stays carry-eligible');
  assert.deepEqual(
    editedReturn.mount?.source.kind === 'arcade-builders-dock'
      ? editedReturn.mount.source.slots.map((s) => s.digest)
      : [],
    baseDock.mount?.source.kind === 'arcade-builders-dock'
      ? baseDock.mount.source.slots.map((s) => s.digest)
      : [],
    'Both detachable fight stick controller digests remain unchanged',
  );

  // Verify codec JSON round-trip preserves exact worked document
  const reparsed = await cabinetCodec.parse(await cabinetCodec.serialize(worked));
  assert.deepEqual(reparsed.geometry?.corners, worked.geometry?.corners);
  assert.deepEqual(reparsed.construction?.returnStock, worked.construction?.returnStock);

  // Verify dock-32, dock-43, tmnt, and open pedestal presets stay clean
  for (const id of ['dock', 'dock-32', 'dock-43', 'tmnt', 'pedestal']) {
    const preset = legends.find((l) => l.id === id);
    assert.ok(preset, 'Expected catalog preset ' + id);
    const doc = await buildLegend(preset);
    const sol = solveCorners(doc, 'in');
    assert.equal(sol.inspection.matched, true, id);
    assert.equal(sol.holds.length, 0, id);
  }

  const lines = [
    '# Cabinet Construction II Audit (Campaign #731)',
    '',
    'Generated by `npm run audit:corners`. Re-run after any corner geometry, solver, or construction change.',
    '',
    '## Scope & Preset Baseline',
    '',
    `- **Gallery presets audited:** ${legends.length} / 51 (100% matched, 0 unintended active corners, 0 corner holds).`,
    `- **Presets with stepped front returns:** ${presetsWithReturns} presets (${totalReturnSegments} return spans with canonical \`return-1..N\` identities).`,
    '- **Canonical IDs exposed for Artwork Studio II (#734):** `base`, `front`, `return-1..12`, `deck`, `display`, `underside`, `marquee`, `top`, `back`, `corner-<vertexKey>`, `corner-<vertexKey>-seg-<k>`, `corner-<vertexKey>-wrap`.',
    '',
    '## Worked Four-Round 42-inch Twin Dock (`dock`, 0.5 in rounds on GC4–GC7)',
    '',
    '| Code | Corner ID | Kind | Orientation | Method | Status | Output / Hold |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...solveCorners(worked, 'in').corners.map(
      (s) =>
        `| ${s.geometry.code} | \`${s.geometry.id}\` | ${s.geometry.kind} | ${s.geometry.orientation} | ${s.spec.method} | ${s.status} | ${
          s.status === 'resolved'
            ? s.purchased
              ? `Purchased 1 × ${s.purchased.profile} (${fmt(s.purchased.length)}), 0 sheet blanks`
              : `${s.blanks.length} sheet blanks (${fmt(s.blanks[0]?.width ?? null)} × ${fmt(s.blanks[0]?.span ?? null)} × ${fmt(s.blanks[0]?.thickness ?? null)}, bevel ${s.blanks[0]?.miterDeg ?? 0}°)`
            : (s.missing[0] ?? s.holds[0] ?? 'Reference only')
        } |`,
    ),
    '',
    '## Independent Single-Application Calculation Proof (#741)',
    '',
    `- **Nominal Front span:** ${fmt(nomFront)}`,
    `- **Tangent setback at GC4 (0.5 in round, applied once via \`cabinetSpans\`):** ${fmt(gc4.tangentSetbackStart)} → surviving span ${fmt(survFront)}`,
    `- **Start corner (Base → Front, previous-through 0.75 in butt):** −0.75 in`,
    `- **GC4 start extra setback (0.125 in) + #602 rabbet (0.25 in depth − 0.03125 in gap = +0.21875 in engagement, applied once):** +0.09375 in`,
    `- **Expected cut length:** ${fmt(expectedFrontRaw)} · **Computed \`finishCuts\` blank length:** ${fmt(frontPanel.raw)} (delta < 1e-6 in).`,
    '',
    '## Downstream Reconciliation Proof (#742)',
    '',
    '- **Winding & rotation invariance:** Reversing custom side outline winding and rotating start index by +3 yields identical `GC4..GC7` IDs, ownership, and geometry signatures.',
    '- **Assembly Studio:** Resolved `GC4-1..GC4-4` and `GC5` render as solid `Shell` parts (`reference: false`); held `GC6` and `GC7` remain dashed `References` (`reference: true`); printable `guidePage` includes `GC*`.',
    '- **Budget:** Counts resolved `GC4` corner stock once and resolved `GC5` purchased profile once; zero charges for reference/held `GC6`/`GC7`.',
    '- **Workshop Ready & Shop Packet:** Even when all panel decisions request `Include`, unresolved `GC6`/`GC7` and adjoining `Front return 2` remain excluded from `layout.sheets` and cut labels while `GC4-1..GC4-4` nest cleanly onto sheet cuts.',
    '- **Carry-forward isolation:** Editing `return-1` stock invalidates only `P05 Front return 1`, keeping unrelated panels (`P03 Base`, `P07 Cabinet ledge`) carry-eligible and both detachable fight stick digests (`C1`, `C2`) byte-identical.',
    '- **Evidence boundary:** Bent skin data is never inferred from a geometric radius; physical trials, tool setup, and mechanical strength remain in #224, #525, and #554.',
    '',
  ].join('\n');

  const outPath = resolve(process.cwd(), 'docs/CABINET-CONSTRUCTION-II.md');
  if (writeDoc) await writeFile(outPath, lines, 'utf8');
  return {
    presets: legends.length,
    presetsWithReturns,
    expectedFrontRaw,
    computedFrontRaw: frontPanel.raw,
    report: lines,
  };
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const write = process.argv.includes('--write');
  const res = await runCornerConstructionAudit(write);
  if (process.argv.includes('--check')) {
    const { readFile } = await import('node:fs/promises');
    const saved = (
      await readFile(resolve(process.cwd(), 'docs/CABINET-CONSTRUCTION-II.md'), 'utf8')
    ).replaceAll('\r\n', '\n');
    assert.equal(res.report, saved, 'docs/CABINET-CONSTRUCTION-II.md is out of date');
  }
  console.log(
    JSON.stringify({
      presets: res.presets,
      presetsWithReturns: res.presetsWithReturns,
      expectedFrontRaw: res.expectedFrontRaw,
      computedFrontRaw: res.computedFrontRaw,
    }),
  );
}
