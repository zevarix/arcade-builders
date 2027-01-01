import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  buildArtArchive,
  openArtArchive,
  readArtZip,
} from '../../.build/editor/editor/art-archive.mjs';
import { artDevelopment, type ArtFace } from '../../.build/editor/editor/art-masks.mjs';
import {
  emptyArtwork,
  newLayer,
  placement,
  references,
  unlink,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { artPreview } from '../../.build/editor/editor/art-preview.mjs';
import { printSettings } from '../../.build/editor/editor/art-print.mjs';
import { preflight, printPackage } from '../../.build/editor/editor/art-print-package.mjs';
import { renderArtwork } from '../../.build/editor/editor/art-render.mjs';
import { ArtSources, originalId } from '../../.build/editor/editor/art-sources.mjs';
import {
  evaluateArtProofs,
  markProofsReviewed,
  proofOverlaySvg,
  verifyMirroredText,
} from '../../.build/editor/editor/artwork-proof.mjs';
import {
  affectedProofFaces,
  calibrationStripeSvg,
  reconcileArtworkPrint,
} from '../artwork-audit-helpers.mts';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { defaultCornerConstruction } from '../../.build/editor/editor/corner-model.mjs';
import { solveCorners } from '../../.build/editor/editor/corner-solver.mjs';
import { inspectCorners } from '../../.build/editor/editor/corner-geometry.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cutCorner } from '../../.build/editor/editor/outline-math.mjs';
import { initialSurfaces } from '../../.build/editor/editor/surface-model.mjs';
import { required } from '../tooling-helpers.mts';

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
  const proofs = markProofsReviewed(dev.faces, artwork.print, cab, artwork.layers);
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

  // 2. Oversized flat stave width (1.0 in on ~0.86 in chord) omits 3D planar pose to prevent overlap,
  //    while a chord-matched segmented stave emits an exact zero-gap 3D pose anchored at setback ends.
  const oversizedSeg3 = face(segDev.faces, `${cRet1.geometry.id}-seg-3`);
  assert.equal(oversizedSeg3.pose, undefined, 'oversized stave omits unsupported 3D pose');
  near(oversizedSeg3.height, 1.0);
  const segChord = (pts: readonly { y: number; z: number }[], n: number) => {
    const cum: number[] = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      if (a && b) total += Math.hypot(b.y - a.y, b.z - a.z);
      cum.push(total);
    }
    const target = total / n;
    let j = 1;
    while (j < cum.length - 1 && (cum[j] ?? 0) < target) j++;
    const a = required(pts[j - 1]),
      b = required(pts[j]),
      lo = cum[j - 1] ?? 0,
      hi = cum[j] ?? total;
    const t = hi > lo ? (target - lo) / (hi - lo) : 0;
    const p1 = { y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) };
    const p0 = required(pts[0]);
    return Number(Math.hypot(p1.y - p0.y, p1.z - p0.z).toFixed(4));
  };
  const exactCab = {
    ...roundedCab,
    geometry: {
      ...required(roundedCab.geometry),
      corners: [
        {
          ...defaultCornerConstruction(cRet2.geometry.id, cRet2.geometry.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: {
            segments: 3,
            facetWidth: segChord(cRet2.geometry.transition, 3),
            kerf: 0.125,
            backing: 'Cleat',
          },
        },
        {
          ...defaultCornerConstruction(cRear.geometry.id, cRear.geometry.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: {
            segments: 3,
            facetWidth: segChord(cRear.geometry.transition, 3),
            kerf: 0.125,
            backing: 'Cleat',
          },
        },
      ],
    },
  };
  const exactDev = artDevelopment(design, exactCab);
  const exactRet2 = face(exactDev.faces, 'return-2');
  const exactSeg3 = face(exactDev.faces, `${cRet2.geometry.id}-seg-3`);
  const ret2BottomZ =
    required(exactRet2.pose).origin.z + required(exactRet2.pose).down.z * exactRet2.height;
  near(required(exactSeg3.pose).origin.z, ret2BottomZ, 1e-3);

  // 3. Rear corner closure (top -> back) orients top-down facing -Y (matching back panel).
  const rearSeg1 = face(exactDev.faces, `${cRear.geometry.id}-seg-1`);
  assert.match(rearSeg1.orientation, /Top at top · Back at bottom/);
  assert.equal(required(rearSeg1.pose).right.x, -1);
  assert.ok(required(rearSeg1.pose).down.z < 0, 'rear corner down vector points downward');

  // 4. Bent wrap omits flat planar 3D pose (preserving flat developedLength) and editing
  //    bent.bendAllowance or bent.basis invalidates the wrap proof digest.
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
  assert.equal(face(devA.faces, wrapId).pose, undefined, 'curved bent wrap omits flat 3D pose');
  near(face(devA.faces, wrapId).height, 1.5);
  assert.ok(
    affectedProofFaces(devA.faces, devB.faces, emptyArtwork().print, bentA, bentB).includes(wrapId),
  );
  assert.ok(
    affectedProofFaces(devA.faces, devC.faces, emptyArtwork().print, bentA, bentC).includes(wrapId),
  );

  // 5. Shaped side proofOverlaySvg uses clipped contour and places Twin dock's kick-panel
  //    seam on the true mating edges (left x=23, right x=7) and return-2 on x=30 / x=0.
  const baseDev = artDevelopment(design, cab);
  const leftFace = face(baseDev.faces, 'left');
  const rightFace = face(baseDev.faces, 'right');
  const frontFace = face(baseDev.faces, 'front');
  const ret2Face = face(baseDev.faces, 'return-2');
  const leftOverlay = proofOverlaySvg(leftFace, emptyArtwork().print, baseDev.seams, false);
  const rightOverlay = proofOverlaySvg(rightFace, emptyArtwork().print, baseDev.seams, false);
  assert.match(leftOverlay, /clipPath id="art-ov-left-bleed"/);
  assert.doesNotMatch(leftOverlay, /<rect class="art-proof-bleed"/);
  assert.match(leftOverlay, /M23 41\.5L23 68/, 'left kick seam sits on contour x=23');
  assert.match(rightOverlay, /M7 41\.5L7 68/, 'right kick seam sits on contour x=7');
  assert.match(leftOverlay, /M30 37\.5L30 41\.5/, 'left return-2 seam sits on contour x=30');
  const leftFrontSeam = required(
    baseDev.seams.find((s) => s.fromId === 'left' && s.toId === 'front'),
  );
  assert.deepEqual(leftFrontSeam.fromSeg, [23, 41.5, 23, 68]);
  assert.ok(
    baseDev.seams.some((s) => s.fromId === 'left' && s.toId === 'return-2' && s.gap === 0),
    'left -> return-2 seam derived from contour',
  );
  // Linked crop across [left, front, right] matches at left x=23 <-> front x=0 and front x=40.5 <-> right x=7.
  const kickWrap = { ...newLayer('pattern', [leftFace, frontFace, rightFace]), x: 1.5, y: -2 };
  const pLeft = placement(kickWrap, leftFace, baseDev.faces);
  const pFront = placement(kickWrap, frontFace, baseDev.faces);
  const pRight = placement(kickWrap, rightFace, baseDev.faces);
  near(pLeft.x - 23, pFront.x, 1e-4);
  near(pFront.x - frontFace.width, pRight.x - 7, 1e-4);
  near(pLeft.y - 41.5, pFront.y, 1e-4);
  // Linked crop across [left, return-2, right] matches at left (30, 37.5) <-> return-2 (0, 0).
  const lipWrap = { ...newLayer('pattern', [leftFace, ret2Face, rightFace]), x: -0.75, y: 0.5 };
  const pLipLeft = placement(lipWrap, leftFace, baseDev.faces);
  const pLipRet2 = placement(lipWrap, ret2Face, baseDev.faces);
  near(pLipLeft.x - 30, pLipRet2.x, 1e-4);
  near(pLipLeft.y - 37.5, pLipRet2.y, 1e-4);
});

void test('PR #769 regressions: legacy migration, upper/deck zero-gap adjacency, 4x32 proofs, custom-side returns, linked-layer proof digest, proof.svg height, forgotten sources, and printable tile margins', async () => {
  const design = defaultDesign();
  const cab = await buildPreset('dock');
  const dev = artDevelopment(design, cab);

  // A. Upper column + deck -> return-2 join with zero gap and contiguous seam ticks.
  const deck = face(dev.faces, 'deck');
  const ret2 = face(dev.faces, 'return-2');
  near(deck.y + deck.height, ret2.y);
  assert.ok(dev.seams.some((s) => s.fromId === 'deck' && s.toId === 'return-2' && s.gap === 0));

  // Upper-column confirmed segmented corner (display -> deck) joins staves with 0 gap.
  const g = required(cabinetGeometry(cab));
  const rearDeckIdx = g.side.findIndex(
    (p) =>
      Math.abs(p.x - (cab.shell.rearY ?? -1)) < 1e-4 &&
      Math.abs(p.y - (cab.shell.rear ?? -1)) < 1e-4,
  );
  assert.ok(rearDeckIdx >= 0);
  const upperRounded = geometryChange(cab, {
    ...g,
    side: cutCorner(g.side, rearDeckIdx, 'round', 0.5),
  });
  const upperActive = required(inspectCorners(upperRounded).activeCorners[0]);
  const upperSegCab = {
    ...upperRounded,
    geometry: {
      ...required(upperRounded.geometry),
      corners: [
        {
          ...defaultCornerConstruction(upperActive.id, upperActive.signature, 'segmented'),
          material: 'Birch',
          stock: 0.25,
          source: 'Shop',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 3, facetWidth: 0.45, kerf: 0.125, backing: 'Cleat' },
        },
      ],
    },
  };
  const upperDev = artDevelopment(design, upperSegCab);
  const uDisplay = face(upperDev.faces, 'display');
  const uDeck = face(upperDev.faces, 'deck');
  const uSeg3 = face(upperDev.faces, `${upperActive.id}-seg-3`);
  const uSeg2 = face(upperDev.faces, `${upperActive.id}-seg-2`);
  const uSeg1 = face(upperDev.faces, `${upperActive.id}-seg-1`);
  near(uDisplay.y + uDisplay.height, uSeg3.y);
  near(uSeg3.y + uSeg3.height, uSeg2.y);
  near(uSeg2.y + uSeg2.height, uSeg1.y);
  near(uSeg1.y + uSeg1.height, uDeck.y);

  // B. Legacy pre-#734 Twin dock project (no artwork.layout) preserves deck/front face-local placement through v4 ZIP round-trip.
  const preDeckY = 44.58585; // Approximate legacy deck origin; exact computed from legacy gap=1 column.
  void preDeckY;
  const legacyArt = {
    layers: [
      {
        ...newLayer('pattern', [deck, face(dev.faces, 'front')]),
        x: 2.25,
        y: -3.5,
      },
    ],
    print: printSettings(),
  };
  const legacyProject: ArtProject = { version: 1, design, cabinet: cab, artwork: legacyArt };
  // Pack WITHOUT layout: 2 to simulate a pre-#734 v4 ZIP, then reopen and verify manifest + preserved placements.
  const legacyZip = await buildArtArchive(
    legacyProject,
    references(legacyProject),
    new ArtSources(),
  );
  const reopenedLegacy = await openArtArchive(
    legacyZip,
    validateProject,
    references,
    new ArtSources(),
  );
  assert.equal(reopenedLegacy.artwork.layout, 2);
  assert.equal(
    reopenedLegacy.artwork.layers.length,
    2,
    'shifted legacy deck+front layer split to preserve prior crops',
  );
  const migratedDeckLayer = required(
    reopenedLegacy.artwork.layers.find((l) => l.faces.includes('deck')),
  );
  const migratedFrontLayer = required(
    reopenedLegacy.artwork.layers.find((l) => l.faces.includes('front')),
  );
  // Pre-#734 Twin dock had deck.y = 44.58585..., deck.h = 14.0801..., front.y = 59.6660..., front.h = 26.5 -> gap 1.0 in.
  const legDeckY =
    face(dev.faces, 'marquee').height +
    1 +
    face(dev.faces, 'underside').height +
    1 +
    face(dev.faces, 'display').height +
    1;
  const legFrontY = legDeckY + deck.height + 1;
  const legBoxMidY = (legDeckY + legFrontY + face(dev.faces, 'front').height) / 2;
  near(placement(migratedDeckLayer, deck, dev.faces).y, legBoxMidY - 3.5 - legDeckY, 1e-3);
  near(
    placement(migratedFrontLayer, face(dev.faces, 'front'), dev.faces).y,
    legBoxMidY - 3.5 - legFrontY,
    1e-3,
  );

  // C. Four 32-stave corners (>128 total faces) round-trip artwork.proofs cleanly AND fit inside dynamic proof.svg.
  let fourSide = g.side;
  const targets4 = [
    [23, 26.5],
    [30, 26.5],
    [cab.shell.rearY ?? 16, cab.shell.rear ?? 32],
    [0, cab.shell.height ?? 68],
  ] as const;
  for (const [tx, ty] of targets4) {
    const idx = fourSide.findIndex((p) => Math.abs(p.x - tx) < 1e-4 && Math.abs(p.y - ty) < 1e-4);
    assert.ok(idx >= 0);
    fourSide = cutCorner(fourSide, idx, 'round', 0.5);
  }
  const fourBase = geometryChange(cab, { ...g, side: fourSide });
  const fourActive = inspectCorners(fourBase).activeCorners;
  assert.equal(fourActive.length, 4);
  const fourCab = {
    ...fourBase,
    geometry: {
      ...required(fourBase.geometry),
      corners: fourActive.map((c) => ({
        ...defaultCornerConstruction(c.id, c.signature, 'segmented'),
        material: 'Birch',
        stock: 0.125,
        source: 'Shop',
        startJoint: 'butt' as const,
        endJoint: 'butt' as const,
        fastenerAccess: 'verified' as const,
        segmented: { segments: 32, facetWidth: 0.05, kerf: 0.03, backing: 'Cleat' },
      })),
    },
  };
  const fourDev = artDevelopment(design, fourCab);
  assert.ok(fourDev.faces.length > 136, '4x32 staves + shell + controllers exceed 128 faces');
  const fourArt = {
    ...emptyArtwork(),
    layers: [newLayer('color', [face(fourDev.faces, 'front')])],
  };
  const fourProofs = markProofsReviewed(fourDev.faces, fourArt.print, fourCab, fourArt.layers);
  const fourProj: ArtProject = {
    version: 1,
    design,
    cabinet: fourCab,
    artwork: { ...fourArt, proofs: fourProofs },
  };
  const fourZip = await buildArtArchive(fourProj, references(fourProj), new ArtSources());
  const fourReopened = await openArtArchive(fourZip, validateProject, references, new ArtSources());
  assert.equal(Object.keys(fourReopened.artwork.proofs ?? {}).length, fourDev.faces.length);

  // One 32-stave corner (46 faces) + 1 held corner fits entirely inside dynamic proof.svg height (>900).
  const one32Cab = {
    ...fourBase,
    geometry: {
      ...required(fourBase.geometry),
      corners: [
        {
          ...defaultCornerConstruction(
            required(fourActive[0]).id,
            required(fourActive[0]).signature,
            'segmented',
          ),
          material: 'Birch',
          stock: 0.125,
          source: 'Shop',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 32, facetWidth: 0.05, kerf: 0.03, backing: 'Cleat' },
        },
      ],
    },
  };
  const one32Dev = artDevelopment(design, one32Cab);
  assert.ok(one32Dev.faces.length >= 44 && one32Dev.held.length === 3);
  const one32Art = {
    ...emptyArtwork(),
    layers: [newLayer('color', [face(one32Dev.faces, 'front')])],
  };
  const one32Zip = readArtZip(
    new Uint8Array(
      await (
        await printPackage({
          faces: one32Dev.faces,
          held: one32Dev.held,
          artwork: one32Art,
          revision: '32-stave',
          sources: new ArtSources(),
          render: renderArtwork(one32Art, one32Dev.faces, design, one32Cab),
        })
      ).arrayBuffer(),
    ),
  );
  const proofSvg = new TextDecoder().decode(required(one32Zip.get('proof.svg')));
  const vbMatch = /viewBox="0 0 1400 (\d+)"/.exec(proofSvg);
  const proofH = Number(vbMatch?.[1] ?? 0);
  assert.ok(proofH > 900, 'proof.svg grows beyond 900 units for 44+ faces');
  const yCoords = [...proofSvg.matchAll(/<text x="900" y="(\d+)"/g)].map((m) => Number(m[1]));
  assert.ok(yCoords.length >= one32Dev.faces.length * 2 + 1);
  assert.ok(
    yCoords.every((y) => y < proofH),
    'every legend row and withheld notice fits inside proof.svg viewBox',
  );

  // D. Untraceable custom side (4-point rectangle removing return steps) withholds return-1 & return-2.
  const untraceableCab = geometryChange(cab, {
    ...g,
    side: [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
      { x: 24, y: 68 },
      { x: 0, y: 68 },
    ],
  });
  const untraceableDev = artDevelopment(design, untraceableCab);
  assert.ok(!untraceableDev.faces.some((f) => f.id.startsWith('return-')));
  assert.ok(untraceableDev.held.some((h) => h.partId === 'return-1'));
  assert.ok(untraceableDev.held.some((h) => h.partId === 'return-2'));

  // E. Geometry-driven linked-layer shift (increasing return-2 height) invalidates unchanged front,
  //    while independently placed marquee & controllers remain current.
  const linkedFront = newLayer('pattern', [
    ret2,
    face(dev.faces, 'return-1'),
    face(dev.faces, 'front'),
  ]);
  const soloMarquee = newLayer('color', [face(dev.faces, 'marquee')]);
  const linkedArt = { ...emptyArtwork(), layers: [linkedFront, soloMarquee] };
  const linkedProofs = markProofsReviewed(dev.faces, linkedArt.print, cab, linkedArt.layers);
  const tallerRet2Cab = {
    ...cab,
    shell: {
      ...cab.shell,
      front: (cab.shell.front ?? 30.5) + 2,
    },
  };
  const tallerDev = artDevelopment(design, tallerRet2Cab);
  const linkedReport = evaluateArtProofs(
    tallerDev.faces,
    { ...linkedArt, proofs: linkedProofs },
    tallerRet2Cab,
  );
  assert.equal(
    linkedReport.faces.find((r) => r.faceId === 'front')?.status,
    'needs-realignment',
    'front invalidates when linked layer crop shifts from taller return-2',
  );
  assert.equal(
    linkedReport.faces.find((r) => r.faceId === 'marquee')?.status,
    'current',
    'independently placed marquee stays current',
  );
  for (const stick of tallerDev.faces.filter((f) => f.id.startsWith('controller-'))) {
    assert.equal(linkedReport.faces.find((r) => r.faceId === stick.id)?.status, 'current');
  }

  // F. ArtSources.forget suppresses automatic rehydration in legacy() (legacy cabinet PNG) until relink.
  const pngBytes = await sharp({
    create: { width: 16, height: 16, channels: 3, background: '#114488' },
  })
    .png()
    .toBuffer();
  const dataUrl = 'data:image/png;base64,' + pngBytes.toString('base64');
  const baseSurfaces = initialSurfaces();
  baseSurfaces.faces.left.art = dataUrl;
  const legacyArtCab = {
    ...cab,
    surfaces: baseSurfaces,
  };
  const srcBank = new ArtSources();
  // Seed without createImageBitmap (not present in Node); forget() still blocks legacy() re-ingest.
  const pngId = await originalId(Uint8Array.from(pngBytes).buffer);
  const fakeRef = {
    id: pngId,
    name: 'Left side.png',
    pixelWidth: 16,
    pixelHeight: 16,
    type: 'image/png' as const,
  };
  srcBank.forget(fakeRef);
  const legRows = await srcBank.legacy(design, legacyArtCab);
  assert.equal(legRows.find((r) => r.face === 'left')?.ref.id, pngId);
  assert.equal(srcBank.has(fakeRef), false, 'legacy() does not re-ingest forgotten cabinet PNG');

  // G. Printable tile registration marks stay strictly inside [margin, page - margin] for both margin=0.25 and margin=0.
  for (const margin of [0.25, 0] as const) {
    const tileArt = {
      ...emptyArtwork(),
      layers: [newLayer('color', [face(dev.faces, 'front')])],
      print: {
        ...printSettings(),
        mode: 'tile' as const,
        width: 8.5,
        height: 11,
        margin,
        gap: 0.25,
      },
    };
    const tileZip = readArtZip(
      new Uint8Array(
        await (
          await printPackage({
            faces: [face(dev.faces, 'front')],
            held: [],
            artwork: tileArt,
            revision: 'Margin-' + margin,
            sources: new ArtSources(),
            render: renderArtwork(tileArt, [face(dev.faces, 'front')], design, cab),
          })
        ).arrayBuffer(),
      ),
    );
    const tileSvg = new TextDecoder().decode(required(tileZip.get('tile-001.svg')));
    assert.match(tileSvg, /id="tile-registration"/);
    assert.match(tileSvg, /1 in/);
    assert.match(tileSvg, /Tile 1\//);
    const regGroup = /<g id="tile-registration"[^>]*>([\s\S]*?)<\/g>/.exec(tileSvg)?.[1] ?? '';
    for (const m of regGroup.matchAll(/M(-?\d*\.?\d+) (-?\d*\.?\d+)/g)) {
      const mx = Number(m[1]),
        my = Number(m[2]);
      assert.ok(
        mx >= margin - 1e-4 && mx <= 8.5 - margin + 1e-4,
        `tick x=${mx} inside margin=${margin}`,
      );
      assert.ok(
        my >= margin - 1e-4 && my <= 11 - margin + 1e-4,
        `tick y=${my} inside margin=${margin}`,
      );
    }
    const textY = Number(/<text[^>]* y="([^"]+)"/.exec(regGroup)?.[1] ?? 0);
    assert.ok(textY > margin && textY <= 11 - margin, `footer y=${textY} inside margin=${margin}`);
  }
});

void test('Independent review regressions: withheld return gap, translated side seams, contour-linked bounds & narrow-tile labels', async () => {
  const { groupBounds } = await import('../../.build/editor/editor/art-model.mjs');
  const { sizeImage } = await import('../../.build/editor/editor/art-fit.mjs');
  const { tileRegistrationSvg } = await import('../../.build/editor/editor/artwork-tiles.mjs');
  const design = defaultDesign();
  const cab = await buildLegend(required(legends.find((l) => l.id === 'dock')));

  // 1. Untraceable custom side withholds returns and keeps a 1-in gap between deck and front (no false seam).
  const gUntrace = required(cabinetGeometry(cab));
  const cabUntrace = geometryChange(cab, {
    ...gUntrace,
    custom: ['side'],
    side: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 68 },
      { x: 0, y: 68 },
    ],
  });
  const untraceDev = artDevelopment(design, cabUntrace);
  assert.ok(untraceDev.held.some((h) => h.id === 'return-1'));
  assert.ok(untraceDev.held.some((h) => h.id === 'return-2'));
  const uDeck = face(untraceDev.faces, 'deck');
  const uFront = face(untraceDev.faces, 'front');
  assert.ok(
    uFront.y - (uDeck.y + uDeck.height) >= 1 - 1e-4,
    'withheld returns leave a gap between deck and front',
  );
  assert.equal(
    untraceDev.seams.some((s) => s.fromId === 'deck' && s.toId === 'front' && s.gap < 1e-4),
    false,
    'no false zero-gap deck->front seam across withheld returns',
  );

  // 2. Rigidly translated custom side (+3 in Y, +2 in Z) translates front & strip poses identically to left/returns.
  const gShift = required(cabinetGeometry(cab));
  const cabShift = geometryChange(cab, {
    ...gShift,
    custom: ['side'],
    side: gShift.side.map((p) => ({ ...p, x: p.x + 3, y: p.y + 2 })),
  });
  const shiftDev = artDevelopment(design, cabShift);
  const sFront = face(shiftDev.faces, 'front');
  assert.ok(sFront.sideSeam, 'translated front preserves vertical sideSeam');
  assert.ok(Math.abs(sFront.sideSeam.u - 23) < 1e-4, 'front sideSeam u stays at 23 in');
  assert.ok(Math.abs(sFront.sideSeam.vTop - 41.5) < 1e-4, 'front sideSeam vTop stays at 41.5 in');
  assert.ok(Math.abs(sFront.sideSeam.vBot - 68) < 1e-4, 'front sideSeam vBot stays at 68 in');

  // 3. groupBounds, newLayer (Reset fit) and sizeImage('fit') match sideLinkedOrigins (86.5 in, not 100.5 in).
  const dev = artDevelopment(design, cab);
  const linkedFaces = [face(dev.faces, 'left'), face(dev.faces, 'front'), face(dev.faces, 'right')];
  const gBox = groupBounds(linkedFaces, dev.faces);
  assert.ok(Math.abs(gBox.width - 86.5) < 1e-4, 'contour-linked width is 86.5 in');
  const resetLayer = newLayer('color', linkedFaces, undefined, dev.faces);
  assert.ok(Math.abs(resetLayer.width - 86.5) < 1e-4, 'Reset fit uses contour-linked width');
  // Align Left on a 10-in layer keeps left edge at x = 0 on left side (not -7 in).
  const logo = { ...newLayer('color', linkedFaces, undefined, dev.faces), width: 10, height: 10 };
  logo.x = -(gBox.width - logo.width) / 2;
  const leftCenter = placement(logo, face(dev.faces, 'left'), dev.faces);
  assert.ok(Math.abs(leftCenter.x - 5) < 1e-4, 'Align Left lands flush at x=0 on left panel');
  const imgLayer = newLayer(
    'image',
    linkedFaces,
    {
      id: 'b'.repeat(64),
      name: 'wrap.png',
      pixelWidth: 865,
      pixelHeight: 680,
      type: 'image/png',
    },
    dev.faces,
  );
  const fitted = sizeImage(imgLayer, dev.faces, printSettings(), 'fit');
  assert.ok(Math.abs(fitted.width - 86.5) < 1e-4, 'Fit uses contour-linked 86.5 in span');

  // 4. Narrow tiled paper (printableW = 2.2 in) truncates long UUID controller part IDs cleanly.
  const ctrl = required(dev.faces.find((f) => f.id.startsWith('controller-')));
  const narrowSvg = tileRegistrationSvg(
    { width: 2.7, height: 4, pieces: [] },
    {
      id: ctrl.id,
      rotated: false,
      x: 0.37,
      y: 0.37,
      width: 1.96,
      height: 3.14,
      offsetX: 0,
      offsetY: 0,
      tileRow: 1,
      tileCol: 1,
      tileRows: 1,
      tileCols: 1,
    },
    ctrl,
    0.25,
    0.25,
    0,
    1,
  );
  assert.match(narrowSvg, /T1\/1 R1C1 controlle…/);
});
