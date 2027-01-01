import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defaultDesign } from '../.build/editor/model.mjs';
import { artDevelopment, type ArtFace } from '../.build/editor/editor/art-masks.mjs';
import { emptyArtwork, newLayer, type ArtProject } from '../.build/editor/editor/art-model.mjs';
import { printSettings } from '../.build/editor/editor/art-print.mjs';
import { evaluateArtProofs, markProofsReviewed } from '../.build/editor/editor/artwork-proof.mjs';
import {
  affectedProofFaces,
  calibrationStripeSvg,
  reconcileArtworkPrint,
} from '../tests/artwork-audit-helpers.mts';
import { cabinetGeometry, geometryChange } from '../.build/editor/editor/cabinet-geometry.mjs';
import { defaultCornerConstruction } from '../.build/editor/editor/corner-model.mjs';
import { inspectCorners } from '../.build/editor/editor/corner-geometry.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { cutCorner } from '../.build/editor/editor/outline-math.mjs';
import { required } from '../tests/tooling-helpers.mts';

const reportPath = resolve('docs/ARTWORK-STUDIO-II.md');

function assertNonOverlapping(faces: readonly ArtFace[], label: string) {
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i];
    if (!a) continue;
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j];
      if (!b) continue;
      assert.ok(
        a.x + a.width <= b.x + 1e-6 ||
          b.x + b.width <= a.x + 1e-6 ||
          a.y + a.height <= b.y + 1e-6 ||
          b.y + b.height <= a.y + 1e-6,
        `${label}: ${a.id} overlaps ${b.id}`,
      );
    }
  }
}

export async function renderArtworkIIReport(): Promise<string> {
  const design = defaultDesign();
  let totalSteppedPresets = 0;
  let totalReturnFaces = 0;
  const rows: string[][] = [];
  const featured = new Set(['dock', 'dock-32', 'dock-43', 'pedestal', 'tmnt']);

  for (const legend of legends) {
    const cab = await buildLegend(legend);
    const dev = artDevelopment(design, cab);
    assertNonOverlapping(dev.faces, legend.id);
    const returns = dev.faces.filter((f) => f.id.startsWith('return-'));
    const controllers = dev.faces.filter((f) => f.id.startsWith('controller'));
    if (returns.length) {
      totalSteppedPresets++;
      totalReturnFaces += returns.length;
    }

    const artwork = emptyArtwork();
    const front = dev.faces.find((f) => f.id === 'front');
    if (front) artwork.layers.push(newLayer('pattern', [front, ...returns]));
    const project: ArtProject = { version: 1, design, cabinet: cab, artwork };
    const rec = reconcileArtworkPrint(project, dev.faces, dev.held);
    assert.equal(
      rec.quantitiesMatch,
      true,
      legend.id + ' preview and Budget quantities must match',
    );

    if (featured.has(legend.id)) {
      let proofNote = 'All current';
      let closureNote = '0 curved corners';
      if (legend.id === 'dock') {
        // #752 selective invalidation: edit return-1 stock and confirm ONLY return-1 invalidates.
        const marks = markProofsReviewed(dev.faces, artwork.print, cab, artwork.layers);
        const stockEdited = {
          ...cab,
          construction: {
            stock: cab.construction?.stock ?? {},
            operations: cab.construction?.operations ?? [],
            returnStock: { ...(cab.construction?.returnStock ?? {}), 'return-1': 0.5 },
          },
        };
        const afterStock = artDevelopment(design, stockEdited);
        const stale = evaluateArtProofs(
          afterStock.faces,
          { ...artwork, proofs: marks },
          stockEdited,
        ).stale.map((s) => s.faceId);
        assert.deepEqual(stale, ['return-1']);
        // Confirm calibration stripe helper produces valid SVG.
        assert.match(calibrationStripeSvg(42, 30.25), /L-CAL/);

        // #753 3-way corner closure check on Twin dock return-2 vertex (index 3: y=30, z=26.5).
        const g = required(cabinetGeometry(cab));
        const roundedSide = cutCorner(g.side, 3, 'round', 0.5);
        const roundedCab = geometryChange(cab, { ...g, side: roundedSide });
        const insp = inspectCorners(roundedCab);
        const activeCorner = required(insp.activeCorners[0]);

        // (a) Missing-data / reference-only corner -> held!
        const missingDev = artDevelopment(design, roundedCab);
        assert.equal(missingDev.held.length, 1);

        // (b) Segmented 3-stave confirmed closure -> emits 3 canonical flat masks!
        const segSpec = {
          ...defaultCornerConstruction(activeCorner.id, activeCorner.signature, 'segmented'),
          material: 'Baltic birch',
          stock: 0.25,
          source: 'Shop stock',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          segmented: { segments: 3, facetWidth: 0.3, kerf: 0.125, backing: 'Internal cleat' },
        };
        const segCab = {
          ...roundedCab,
          geometry: { ...required(roundedCab.geometry), corners: [segSpec] },
        };
        const segDev = artDevelopment(design, segCab);
        const segIds = segDev.faces.filter((f) => f.development === 'segmented').map((f) => f.id);
        assert.equal(segIds.length, 3);
        assert.equal(segDev.held.length, 0);

        // (c) Bent wrap with supplied developed length & allowance -> emits 1 canonical wrap mask!
        const bentSpec = {
          ...defaultCornerConstruction(activeCorner.id, activeCorner.signature, 'bent'),
          material: 'Bending ply',
          stock: 0.125,
          source: 'Supplier sheet',
          startJoint: 'butt' as const,
          endJoint: 'butt' as const,
          fastenerAccess: 'verified' as const,
          bent: {
            developedLength: 0.85,
            bendAllowance: 0.06,
            kFactor: 0.4,
            minRadius: 0.5,
            basis: 'measured' as const,
            note: 'Test coupon verified',
          },
        };
        const bentCab = {
          ...roundedCab,
          geometry: { ...required(roundedCab.geometry), corners: [bentSpec] },
        };
        const bentDev = artDevelopment(design, bentCab);
        const wrapFace = required(bentDev.faces.find((f) => f.development === 'bent-wrap'));
        assert.equal(wrapFace.height, 0.85);
        assert.equal(bentDev.held.length, 0);

        // Verify radius edit flags ONLY affected proofs, preserving controllers.
        const affected = affectedProofFaces(dev.faces, bentDev.faces, artwork.print, cab, bentCab);
        assert.ok(!affected.some((id) => id.startsWith('controller-')));

        proofNote = `return-1 only on stock edit; 0 controllers affected`;
        closureNote = `1 held (ref) / 3 seg / 1 wrap (0.85 in)`;
      }

      // Also verify tiled mode reconciliation matches Budget using default print rotation.
      const tiledProject: ArtProject = {
        ...project,
        artwork: {
          ...artwork,
          print: { ...printSettings(), mode: 'tile', width: 8.5, height: 11 },
        },
      };
      const tiledRec = reconcileArtworkPrint(tiledProject, dev.faces, dev.held);
      assert.equal(tiledRec.quantitiesMatch, true);

      const rollLabel = rec.error ? 'roll (exceeds stock)' : `${rec.budgetQuantity ?? 0} in roll`;
      const tileLabel = tiledRec.error
        ? '>256 tiles (limit)'
        : `${tiledRec.budgetQuantity ?? 0} tiles`;

      rows.push([
        `\`${legend.id}\``,
        legend.title,
        String(dev.faces.length),
        String(returns.length),
        String(controllers.length),
        `${rollLabel} / ${tileLabel}`,
        proofNote,
        closureNote,
      ]);
    }
  }

  const headers = [
    'Preset ID',
    'Name',
    'Faces',
    'Returns',
    'Controllers',
    'Reconciled Media',
    'Proof Invalidation',
    'Corner Closure Modes',
  ];
  const rightAlign = new Set([2, 3, 4]);
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const fmtRow = (cells: string[]) =>
    '| ' +
    cells
      .map((cell, i) => {
        const w = widths[i] ?? cell.length;
        return rightAlign.has(i) ? cell.padStart(w, ' ') : cell.padEnd(w, ' ');
      })
      .join(' | ') +
    ' |';
  const sep =
    '| ' +
    widths
      .map((w, i) =>
        rightAlign.has(i) ? '-'.repeat(Math.max(2, w - 1)) + ':' : '-'.repeat(Math.max(3, w)),
      )
      .join(' | ') +
    ' |';

  return [
    '# Artwork Studio II · 51-Preset Surface, Seam & Print Proof Audit',
    '',
    'Generated by `scripts/artwork-studio-ii-audit.mts`. Audits all 51 Gallery presets for non-overlapping developed return faces (`return-1..N`), canonical `#731` corner closure masks vs withheld curved wraps, selective proof invalidation, and exact preview-to-Budget reconciliation across roll and tiled layouts.',
    '',
    `- **Presets audited:** ${legends.length} (${totalSteppedPresets} presets with stepped front returns, ${totalReturnFaces} planar return faces developed)`,
    '- **Canonical IDs:** `return-1..N`, `corner-<vk>-seg-<k>`, `corner-<vk>-wrap` and `controller-*` match Assembly Studio, Workshop and Budget.',
    '- **Curved wrap honesty:** Curved wraps without supplied `developedLength`, `bendAllowance` and confirmed `basis` are withheld with explicit reasons and excluded from print, cuts and Budget totals.',
    '- **Evidence boundary:** Printed proofs, tile registration marks and cut contours verify digital graphic layout only; physical hardware fit, wrap stretch and material trials remain in `#224`, `#525` and `#554`.',
    '',
    fmtRow(headers),
    sep,
    ...rows.map(fmtRow),
    '',
  ].join('\n');
}

export async function checkArtworkIIAudit() {
  const actual = await renderArtworkIIReport();
  const expected = await readFile(reportPath, 'utf8');
  assert.equal(
    actual,
    expected,
    'docs/ARTWORK-STUDIO-II.md is out of date. Run node scripts/artwork-studio-ii-audit.mts',
  );
}

if (import.meta.url === new URL(process.argv[1] ?? '', 'file://').href) {
  if (process.argv.includes('--check')) {
    await checkArtworkIIAudit();
    console.log('Artwork Studio II audit matches docs/ARTWORK-STUDIO-II.md');
  } else {
    await writeFile(reportPath, await renderArtworkIIReport());
    console.log('Wrote docs/ARTWORK-STUDIO-II.md');
  }
}
