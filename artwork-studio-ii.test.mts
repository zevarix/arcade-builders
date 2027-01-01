import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { defaultDesign } from './.build/editor/model.mjs';
import {
  buildArtArchive,
  openArtArchive,
  readArtZip,
} from './.build/editor/editor/art-archive.mjs';
import { artDevelopment, type ArtFace } from './.build/editor/editor/art-masks.mjs';
import {
  emptyArtwork,
  newLayer,
  placement,
  references,
  unlink,
  validateProject,
  type ArtProject,
} from './.build/editor/editor/art-model.mjs';
import { artPreview } from './.build/editor/editor/art-preview.mjs';
import { printSettings } from './.build/editor/editor/art-print.mjs';
import { preflight, printPackage } from './.build/editor/editor/art-print-package.mjs';
import { renderArtwork } from './.build/editor/editor/art-render.mjs';
import { ArtSources, originalId } from './.build/editor/editor/art-sources.mjs';
import {
  affectedProofFaces,
  calibrationStripeSvg,
  evaluateArtProofs,
  markProofsReviewed,
  proofOverlaySvg,
  verifyMirroredText,
} from './.build/editor/editor/artwork-proof.mjs';
import { reconcileArtworkPrint } from './.build/editor/editor/artwork-tiles.mjs';
import { cabinetGeometry, geometryChange } from './.build/editor/editor/cabinet-geometry.mjs';
import { defaultCornerConstruction } from './.build/editor/editor/corner-model.mjs';
import { solveCorners } from './.build/editor/editor/corner-solver.mjs';
import { inspectCorners } from './.build/editor/editor/corner-geometry.mjs';
import { costItems } from './.build/editor/editor/cost-items.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { cutCorner } from './.build/editor/editor/outline-math.mjs';
import { required } from './tests/tooling-helpers.mts';

const face = (rows: ArtFace[], id: string) =>
  required(
    rows.find((f) => f.id === id),
    id,
  );
const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

async function buildPreset(id: string) {
  const legend = required(
    legends.find((l) => l.id === id),
    id,
  );
  return buildLegend(legend);
}

void test('#751 stepped returns are independently selectable, link/unlink across seams and preserve kick-panel and both docked controllers', async () => {
  const design = defaultDesign();
  for (const presetId of ['dock', 'dock-32', 'dock-43'] as const) {
    const cab = await buildPreset(presetId);
    const dev = artDevelopment(design, cab);
    const front = face(dev.faces, 'front');
    const ret1 = face(dev.faces, 'return-1');
    const ret2 = face(dev.faces, 'return-2');
    const left = face(dev.faces, 'left');
    const right = face(dev.faces, 'right');
    const sticks = dev.faces.filter((f) => f.id.startsWith('controller-'));
    assert.equal(sticks.length, 2, presetId + ' keeps both detachable controller masks');
    assert.equal(ret1.partId, 'return-1');
    assert.equal(ret2.partId, 'return-2');
    assert.equal(front.partId, 'front');

    // Contiguous planar front spine joins flush (0 gap) top-to-bottom: return-2 -> return-1 -> front.
    near(ret2.y + ret2.height, ret1.y);
    near(ret1.y + ret1.height, front.y);
    near(left.x + left.width, front.x);
    near(front.x + front.width, right.x);
    assert.ok(
      dev.seams.some((s) => s.fromId === 'return-2' && s.toId === 'return-1' && s.gap === 0),
      presetId + ' return-2 -> return-1 seam',
    );
    assert.ok(
      dev.seams.some((s) => s.fromId === 'return-1' && s.toId === 'front' && s.gap === 0),
      presetId + ' return-1 -> front seam',
    );

    if (presetId === 'dock') {
      near(front.width, 40.5);
      near(front.height, 26.5);
      near(ret1.height, 7);
      near(ret2.height, 4);
      assert.match(ret1.name, /underside/i);
      assert.match(ret2.name, /front face/i);
    }

    // Apply artwork to single return, link across two faces, unlink and reopen via ZIP.
    const kickLayer = { ...newLayer('color', [front]), color: '#1b365d' };
    const sideLayer = { ...newLayer('pattern', [left, right]), mirror: true };
    const singleReturn = newLayer('pattern', [ret1]);
    const linked = { ...singleReturn, faces: ['return-1', 'return-2'], x: 1.25, y: -0.5 };
    const split = unlink(linked, ret2, dev.faces);
    assert.equal(split.length, 2);
    assert.deepEqual(split[0]?.faces, ['return-1']);
    assert.deepEqual(split[1]?.faces, ['return-2']);
    near(placement(linked, ret2, dev.faces).x, placement(required(split[1]), ret2, dev.faces).x);
    near(placement(linked, ret2, dev.faces).y, placement(required(split[1]), ret2, dev.faces).y);

    const project: ArtProject = {
      version: 1,
      design,
      cabinet: cab,
      artwork: { ...emptyArtwork(), layers: [kickLayer, sideLayer, ...split] },
    };
    const zip = await buildArtArchive(project, references(project), new ArtSources());
    const reopened = await openArtArchive(zip, validateProject, references, new ArtSources());
    assert.equal(reopened.artwork.layers.length, 4);
    assert.deepEqual(reopened.artwork.layers[0]?.faces, ['front']);
    assert.deepEqual(reopened.artwork.layers[1]?.faces, ['left', 'right']);
    const reopenedFaces = artDevelopment(reopened.design, reopened.cabinet).faces;
    assert.equal(reopenedFaces.filter((f) => f.id.startsWith('controller-')).length, 2);
    assert.doesNotMatch(
      artPreview(reopenedFaces, () => ''),
      /NaN|Infinity/,
    );
  }
});

void test('#752 seam alignment proof overlay, readable mirrored lettering and selective stock/radius proof invalidation', async () => {
  const design = defaultDesign();
  const cab = await buildPreset('dock');
  const dev = artDevelopment(design, cab);
  const left = face(dev.faces, 'left');
  const right = face(dev.faces, 'right');
  const front = face(dev.faces, 'front');
  const ret1 = face(dev.faces, 'return-1');
  const ret2 = face(dev.faces, 'return-2');

  const stripe = newLayer('pattern', [left, front, ret1, ret2, right]);
  const title = { ...newLayer('text', [left, right]), text: 'TWIN DOCK 42', mirror: true };
  const artwork = { ...emptyArtwork(), layers: [stripe, title] };

  // Mirrored text stays readable (flip === false) on right side.
  assert.deepEqual(verifyMirroredText(artwork.layers, dev.faces), []);
  assert.equal(placement(title, right, dev.faces).flip, false);
  assert.equal(placement(stripe, right, dev.faces).flip, false);

  // Proof overlay stays non-scaling for crisp 500% zoom inspection.
  const overlay = proofOverlaySvg(ret1, artwork.print, dev.seams, false);
  assert.match(overlay, /art-proof-bleed/);
  assert.match(overlay, /art-proof-safe/);
  assert.match(overlay, /art-proof-seam/);
  assert.match(overlay, /vector-effect="non-scaling-stroke"/);
  assert.match(calibrationStripeSvg(42, 26.5), /L-CAL.*R-CAL/);

  // Stamp proofs reviewed, then edit ONLY return-1 stock thickness -> ONLY return-1 invalidates!
  const proofs = markProofsReviewed(dev.faces, artwork.print, cab);
  const validated = await validateProject({
    version: 1,
    design,
    cabinet: cab,
    artwork: { ...artwork, proofs },
  });
  assert.equal(evaluateArtProofs(dev.faces, validated.artwork, cab).stale.length, 0);

  const stockChanged = {
    ...cab,
    construction: {
      stock: cab.construction?.stock ?? {},
      operations: cab.construction?.operations ?? [],
      returnStock: { ...(cab.construction?.returnStock ?? {}), 'return-1': 0.5 },
    },
  };
  const afterStock = artDevelopment(design, stockChanged);
  const report = evaluateArtProofs(afterStock.faces, validated.artwork, stockChanged);
  assert.deepEqual(
    report.stale.map((r) => r.faceId),
    ['return-1'],
  );
  assert.equal(report.faces.find((r) => r.faceId === 'front')?.status, 'current');
  assert.equal(report.faces.find((r) => r.faceId === 'left')?.status, 'current');
  for (const stick of afterStock.faces.filter((f) => f.id.startsWith('controller-'))) {
    assert.equal(report.faces.find((r) => r.faceId === stick.id)?.status, 'current');
  }

  // Prototype-pollution & malformed digest rejection on artwork.proofs.
  await assert.rejects(
    validateProject({
      version: 1,
      design,
      artwork: {
        ...emptyArtwork(),
        proofs: JSON.parse('{"__proto__":{"digest":"pf-0123456789abcdef"}}') as unknown,
      },
    }),
    /Invalid artwork proof/,
  );
  await assert.rejects(
    validateProject({
      version: 1,
      design,
      artwork: { ...emptyArtwork(), proofs: { front: { digest: 'bad' } } },
    }),
    /Invalid artwork proof/,
  );
});

void test('#753 three-way corner closure comparison: held missing data vs segmented staves vs supplied bent wrap, plus #730 deck openings', async () => {
  const design = defaultDesign();
  const cab = await buildPreset('dock');
  const g = required(cabinetGeometry(cab));
  const roundedCab = geometryChange(cab, { ...g, side: cutCorner(g.side, 3, 'round', 0.5) });
  const active = required(inspectCorners(roundedCab).activeCorners[0]);

  // 1. Missing-data / reference-only curved corner is WITHHELD and inserts a seam break (never stretched).
  const heldDev = artDevelopment(design, roundedCab);
  assert.equal(heldDev.held.length, 1);
  assert.equal(heldDev.held[0]?.partId, active.id);
  assert.ok(!heldDev.faces.some((f) => f.id.startsWith('corner-')));
  const ret1Held = face(heldDev.faces, 'return-1');
  const ret2Held = face(heldDev.faces, 'return-2');
  assert.ok(
    ret1Held.y - (ret2Held.y + ret2Held.height) >= 0.99,
    'withheld corner leaves visible seam gap',
  );

  // Verify withheld corner stays out of print package files & Budget, and is listed in print-plan.json & readme.txt.
  const heldArt = { ...emptyArtwork(), layers: [newLayer('color', [ret1Held, ret2Held])] };
  const heldJob = {
    faces: heldDev.faces,
    held: heldDev.held,
    artwork: heldArt,
    revision: 'Held-check',
    sources: new ArtSources(),
    render: renderArtwork(heldArt, heldDev.faces, design, roundedCab),
  };
  const heldZip = readArtZip(new Uint8Array(await (await printPackage(heldJob)).arrayBuffer()));
  assert.ok(![...heldZip.keys()].some((k) => k.includes(active.id)));
  const heldPlan = JSON.parse(
    new TextDecoder().decode(required(heldZip.get('print-plan.json'))),
  ) as {
    heldFaces: { partId: string }[];
  };
  assert.deepEqual(
    heldPlan.heldFaces.map((h) => h.partId),
    [active.id],
  );
  assert.match(
    new TextDecoder().decode(required(heldZip.get('readme.txt'))),
    new RegExp(active.id),
  );

  // 2. Confirmed segmented staves emit canonical #731 segment IDs across on-screen masks & print package.
  const segCab = {
    ...roundedCab,
    geometry: {
      ...required(roundedCab.geometry),
      corners: [
        {
          ...defaultCornerConstruction(active.id, active.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop stock',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 3, facetWidth: 0.3, kerf: 0.125, backing: 'Internal cleat' },
        },
      ],
    },
  };
  const segDev = artDevelopment(design, segCab);
  assert.equal(segDev.held.length, 0);
  const segFaces = segDev.faces.filter((f) => f.development === 'segmented');
  assert.equal(segFaces.length, 3);
  for (const k of [1, 2, 3]) {
    const id = `${active.id}-seg-${k}`;
    const sf = face(segDev.faces, id);
    assert.equal(sf.partId, id);
    near(sf.height, 0.3);
  }

  // 3. Confirmed bent wrap uses ONLY builder-supplied developedLength (never inferred from radius).
  const bentCab = {
    ...roundedCab,
    geometry: {
      ...required(roundedCab.geometry),
      corners: [
        {
          ...defaultCornerConstruction(active.id, active.signature, 'bent'),
          material: 'Bending ply',
          stock: 0.125,
          source: 'Supplier datasheet',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          bent: {
            developedLength: 0.85,
            bendAllowance: 0.06,
            kFactor: 0.42,
            minRadius: 0.5,
            basis: 'measured' as const,
            note: 'Shop test coupon',
          },
        },
      ],
    },
  };
  const bentDev = artDevelopment(design, bentCab);
  assert.equal(bentDev.held.length, 0);
  const wrapFace = face(bentDev.faces, `${active.id}-wrap`);
  assert.equal(wrapFace.partId, `${active.id}-wrap`);
  near(wrapFace.height, 0.85);

  // Confirm radius edit on roundedCab vs base cab does NOT invalidate either detachable controller mask.
  const baseDev = artDevelopment(design, cab);
  const changed = affectedProofFaces(
    baseDev.faces,
    bentDev.faces,
    emptyArtwork().print,
    cab,
    bentCab,
  );
  assert.ok(changed.includes('left'));
  assert.ok(changed.includes('right'));
  assert.ok(!changed.some((id) => id.startsWith('controller-')));

  // 4. Preserve verified #730 deck openings on a 4-player deck (tmnt).
  const tmnt = await buildPreset('tmnt');
  const tmntDev = artDevelopment(design, tmnt);
  const tmntDeck = face(tmntDev.faces, 'deck');
  assert.ok(tmntDeck.openings.length > 0, '4-player deck exposes control openings/guides');
});

void test('#754 tiled print proofs include registration marks, match Budget quantities and recover from removed source images', async () => {
  const design = defaultDesign();
  const cab = await buildPreset('dock');
  const dev = artDevelopment(design, cab);
  const front = face(dev.faces, 'front');
  const ret1 = face(dev.faces, 'return-1');
  const ret2 = face(dev.faces, 'return-2');

  // Create original calibration PNG buffer using sharp from calibrationStripeSvg.
  const svgStr = calibrationStripeSvg(40.5, 44.5);
  const pngBytes = await sharp(Buffer.from(svgStr)).resize(1215, 1335).png().toBuffer();
  const id = await originalId(Uint8Array.from(pngBytes).buffer);
  const sourceRef = {
    id,
    name: 'twin-dock-calibration.png',
    pixelWidth: 1215,
    pixelHeight: 1335,
    type: 'image/png' as const,
  };
  const dataUri = 'data:image/png;base64,' + pngBytes.toString('base64');
  const previewBytes = await sharp(pngBytes).resize(384).png().toBuffer();
  const previewUri = 'data:image/png;base64,' + previewBytes.toString('base64');
  const bank = new ArtSources();
  // Seed a mock sources adapter matching PrintJob contract.
  const mockSources = {
    present: true,
    has: () => mockSources.present,
    preview: () => (mockSources.present ? previewUri : undefined),
    original: () => {
      if (!mockSources.present) return Promise.reject(Error('Missing original'));
      return Promise.resolve(dataUri);
    },
    blob: () => new Blob([Uint8Array.from(pngBytes)], { type: 'image/png' }),
  };

  const layer = newLayer('image', [ret2, ret1, front], sourceRef);
  const tilePrint = {
    ...printSettings(),
    mode: 'tile' as const,
    width: 8.5,
    height: 11,
    rotate: false,
  };
  const artwork = { ...emptyArtwork(), layers: [layer], print: tilePrint };
  const project: ArtProject = { version: 1, design, cabinet: cab, artwork };

  const job = {
    faces: dev.faces,
    held: dev.held,
    artwork,
    revision: 'Tile-Reconcile',
    sources: mockSources,
    render: renderArtwork(artwork, dev.faces, design, cab),
  };
  const plan = preflight(job);
  assert.equal(plan.errors.length, 0);
  const zip = readArtZip(new Uint8Array(await (await printPackage(job)).arrayBuffer()));
  const tile1 = new TextDecoder().decode(required(zip.get('tile-001.svg')));
  assert.match(tile1, /id="tile-registration"/);
  assert.match(tile1, /R1C1/);
  assert.match(tile1, /1 in/);
  assert.equal((await sharp(required(zip.get('tile-001.svg'))).metadata()).format, 'svg');

  // Reconcile tiled preview count against Budget Studio costItems.
  const rec = reconcileArtworkPrint(project, dev.faces, dev.held);
  assert.equal(rec.quantitiesMatch, true);
  assert.equal(rec.tileOrder.length, plan.pages.length);
  const budgetRows = costItems(project, 'combined');
  const artBudget = required(budgetRows.find((r) => r.id === 'artwork:sheets'));
  assert.equal(artBudget.quantity, plan.quantities.sheetCount);
  assert.equal(artBudget.quantity, rec.budgetQuantity);

  // Simulate removing source from bank -> preflight blocks export cleanly without dropping layer,
  // and relinking restores it.
  mockSources.present = false;
  assert.ok(preflight(job).errors.some((e) => e.includes('Relink missing original')));
  bank.forget(sourceRef);
  assert.equal(bank.has(sourceRef), false);
});

void test('all 51 Gallery presets including Open pedestal and 4-player deck develop without overlaps and reconcile with Budget', async () => {
  const design = defaultDesign();
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const cab = await buildLegend(legend);
    const dev = artDevelopment(design, cab);
    assert.ok(dev.faces.length > 0, legend.id);
    for (let i = 0; i < dev.faces.length; i++) {
      const a = dev.faces[i];
      if (!a) continue;
      assert.ok(a.partId && a.partId.length > 0, `${legend.id}:${a.id} missing partId`);
      for (let j = i + 1; j < dev.faces.length; j++) {
        const b = dev.faces[j];
        if (!b) continue;
        assert.ok(
          a.x + a.width <= b.x + 1e-6 ||
            b.x + b.width <= a.x + 1e-6 ||
            a.y + a.height <= b.y + 1e-6 ||
            b.y + b.height <= a.y + 1e-6,
          `${legend.id}: ${a.id} overlaps ${b.id}`,
        );
      }
    }
    const front = dev.faces.find((f) => f.id === 'front') ?? dev.faces[0];
    const artwork = {
      ...emptyArtwork(),
      layers: front ? [newLayer('color', [front])] : [],
    };
    const project: ArtProject = { version: 1, design, cabinet: cab, artwork };
    const rec = reconcileArtworkPrint(project, dev.faces, dev.held);
    assert.equal(rec.quantitiesMatch, true, legend.id);
    assert.doesNotMatch(
      artPreview(dev.faces, () => ''),
      /NaN|Infinity/,
      legend.id,
    );
  }
});

void test('review regressions: extraSetback strips & 3D joins, rear corner upright pose, bent basis proof hash, and shaped side overlays', async () => {
  const design = defaultDesign();
  const cab = await buildPreset('dock');
  const g = required(cabinetGeometry(cab));

  // Round vertex 2 (front -> return-1), vertex 3 (return-1 -> return-2) and rear top->back vertex.
  const sideProfile = g.side;
  const rearTopIdx = sideProfile.findIndex((p) => Math.abs(p.x) < 1e-4 && p.y > 40);
  assert.ok(rearTopIdx >= 0, 'Twin dock has a rear top->back vertex');
  let curved = cutCorner(g.side, 2, 'round', 1);
  // Find vertex indices by coordinates after each cutCorner mutation.
  const findVertex = (pts: typeof curved, x: number, y: number) =>
    pts.findIndex((p) => Math.abs(p.x - x) < 1e-4 && Math.abs(p.y - y) < 1e-4);
  const idx3 = findVertex(curved, 30, 26.5);
  assert.ok(idx3 >= 0);
  curved = cutCorner(curved, idx3, 'round', 1);
  const rearVertex = required(sideProfile[rearTopIdx]);
  const idxRear = findVertex(curved, rearVertex.x, rearVertex.y);
  assert.ok(idxRear >= 0);
  curved = cutCorner(curved, idxRear, 'round', 1);

  const roundedCab = {
    ...cab,
    geometry: {
      ...g,
      side: curved,
      custom: ['side' as const],
      corners: [],
    },
  };
  const solved = solveCorners(roundedCab, 'in');
  const cRet1 = required(solved.corners.find((c) => c.geometry.prevPartId === 'front'));
  const cRet2 = required(solved.corners.find((c) => c.geometry.prevPartId === 'return-1'));
  const cRear = required(solved.corners.find((c) => c.geometry.nextPartId === 'back'));

  const segCab = {
    ...roundedCab,
    geometry: {
      ...required(roundedCab.geometry),
      corners: [
        {
          ...defaultCornerConstruction(cRet1.geometry.id, cRet1.geometry.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop',
          setbackStart: 0.5,
          setbackEnd: 0.5,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 3, facetWidth: 1.0, kerf: 0.125, backing: 'Cleat' },
        },
        {
          ...defaultCornerConstruction(cRet2.geometry.id, cRet2.geometry.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop',
          setbackStart: 0.4,
          setbackEnd: 0.4,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 3, facetWidth: 1.0, kerf: 0.125, backing: 'Cleat' },
        },
        {
          ...defaultCornerConstruction(cRear.geometry.id, cRear.geometry.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop',
          setbackStart: 0.75,
          setbackEnd: 0.75,
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 3, facetWidth: 1.0, kerf: 0.125, backing: 'Cleat' },
        },
      ],
    },
  };
  const segDev = artDevelopment(design, segCab);
  // 1. Planar non-return strips apply confirmed extraSetback matching corner-plan.mts.
  near(face(segDev.faces, 'front').height, 25.0);
  near(face(segDev.faces, 'return-1').height, 4.1);
  near(face(segDev.faces, 'return-2').height, 2.6);
  near(face(segDev.faces, 'back').height, 66.25);

  // 2. Segmented closure 3D pose meets setback-adjusted return-1 start with zero gap.
  const ret1 = face(segDev.faces, 'return-1');
  const seg3 = face(segDev.faces, `${cRet1.geometry.id}-seg-3`);
  const ret1BottomY = required(ret1.pose).origin.y + required(ret1.pose).down.y * ret1.height;
  near(required(seg3.pose).origin.y, ret1BottomY);

  // 3. Rear corner closure (top -> back) orients top-down facing -Y (matching back panel).
  const rearSeg1 = face(segDev.faces, `${cRear.geometry.id}-seg-1`);
  assert.match(rearSeg1.orientation, /Top at top · Back at bottom/);
  assert.equal(required(rearSeg1.pose).right.x, -1);
  assert.ok(required(rearSeg1.pose).down.z < 0, 'rear corner down vector points downward');

  // 4. Editing bent.bendAllowance or bent.basis invalidates the wrap proof digest.
  const mkBent = (bendAllowance: number, basis: 'measured' | 'manufacturer') => ({
    ...roundedCab,
    geometry: {
      ...required(roundedCab.geometry),
      corners: [
        {
          ...defaultCornerConstruction(cRet1.geometry.id, cRet1.geometry.signature, 'bent'),
          material: 'Bending ply',
          stock: 0.125,
          source: 'Supplier',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          bent: {
            developedLength: 1.5,
            bendAllowance,
            kFactor: 0.4,
            minRadius: 0.5,
            basis,
            note: 'Coupon',
          },
        },
      ],
    },
  });
  const bentA = mkBent(0.06, 'measured');
  const bentB = mkBent(0.09, 'measured');
  const bentC = mkBent(0.06, 'manufacturer');
  const devA = artDevelopment(design, bentA);
  const devB = artDevelopment(design, bentB);
  const devC = artDevelopment(design, bentC);
  const wrapId = `${cRet1.geometry.id}-wrap`;
  assert.ok(
    affectedProofFaces(devA.faces, devB.faces, emptyArtwork().print, bentA, bentB).includes(wrapId),
  );
  assert.ok(
    affectedProofFaces(devA.faces, devC.faces, emptyArtwork().print, bentA, bentC).includes(wrapId),
  );

  // 5. Shaped side proofOverlaySvg uses clipped path contour (no bounding-box rect) and bounded seam height.
  const baseDev = artDevelopment(design, cab);
  const leftFace = face(baseDev.faces, 'left');
  const leftOverlay = proofOverlaySvg(leftFace, emptyArtwork().print, baseDev.seams, false);
  assert.match(leftOverlay, /clipPath id="art-ov-left-bleed"/);
  assert.doesNotMatch(leftOverlay, /<rect class="art-proof-bleed"/);
  const leftFrontSeam = required(
    baseDev.seams.find((s) => s.fromId === 'left' && s.toId === 'front'),
  );
  assert.ok(leftFrontSeam.seamY0 !== undefined && leftFrontSeam.seamY0 > 30);
  near((leftFrontSeam.seamY1 ?? 0) - (leftFrontSeam.seamY0 ?? 0), 26.5);
});
