import type { ArtFace } from '../.build/editor/editor/art-masks.mjs';
import type { ArtLayer, ArtProject } from '../.build/editor/editor/art-model.mjs';
import type { PrintSettings } from '../.build/editor/editor/art-print.mjs';
import { printLayout } from '../.build/editor/editor/art-print-layout.mjs';
import type { ArtHeldFace } from '../.build/editor/editor/artwork-develop.mjs';
import { faceProofSnapshot, markProofsReviewed } from '../.build/editor/editor/artwork-proof.mjs';
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import { solveCorners } from '../.build/editor/editor/corner-solver.mjs';
import { costItems } from '../.build/editor/editor/cost-items.mjs';
import type { CostItem } from '../.build/editor/editor/cost-model.mjs';

const n = (v: number) => String(Number(v.toFixed(6)));

export interface TileOrderEntry {
  file: string;
  faceId: string;
  partId: string;
  tileRow: number;
  tileCol: number;
  tileRows: number;
  tileCols: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  rotated: boolean;
}

export interface ArtworkPrintReconciliation {
  mode: 'roll' | 'sheet' | 'tile';
  hasInk: boolean;
  panelFiles: string[];
  stockFiles: string[];
  tileOrder: TileOrderEntry[];
  previewQuantity: number | null;
  budgetQuantity: number | null;
  purchasedSqIn: number;
  wastePercent: number;
  quantitiesMatch: boolean;
  heldExcludedIds: string[];
  budgetRows: CostItem[];
  error?: string;
}

// Compare two face proof snapshots directly (for tests, audits and live radius/stock diffs).
export function affectedProofFaces(
  beforeFaces: readonly ArtFace[],
  afterFaces: readonly ArtFace[],
  print: PrintSettings,
  beforeCabinet?: Cabinet,
  afterCabinet?: Cabinet,
  layers?: readonly ArtLayer[],
): string[] {
  const marks = markProofsReviewed(beforeFaces, print, beforeCabinet, layers);
  const afterSolution = afterCabinet ? solveCorners(afterCabinet, 'in') : undefined;
  const changed: string[] = [];
  for (const face of afterFaces) {
    const prev = marks[face.id]?.digest;
    const next = faceProofSnapshot(
      face,
      print,
      afterCabinet,
      afterSolution,
      afterFaces,
      layers,
    ).digest;
    if (!prev || prev !== next) changed.push(face.id);
  }
  return changed;
}

// Original, procedural calibration stripe SVG for 500% zoom seam inspection and
// print verification. Contains zero third-party artwork.
export function calibrationStripeSvg(widthIn: number, heightIn: number): string {
  const w = Math.max(1, widthIn);
  const h = Math.max(1, heightIn);
  const bandY = h * 0.42;
  const bandH = Math.max(0.5, Math.min(3, h * 0.16));
  const ticks: string[] = [];
  for (let x = 1; x < w; x += 1) {
    const major = x % 4 === 0;
    const len = major ? bandH * 0.45 : bandH * 0.22;
    ticks.push(`M${n(x)} ${n(bandY)}v${n(len)} M${n(x)} ${n(bandY + bandH)}v${n(-len)}`);
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}in" height="${n(h)}in" viewBox="0 0 ${n(w)} ${n(h)}">` +
    `<title>Arcade Builders original seam calibration graphic</title>` +
    `<rect width="${n(w)}" height="${n(h)}" fill="#162138"/>` +
    `<rect y="${n(bandY)}" width="${n(w)}" height="${n(bandH)}" fill="#f59e0b"/>` +
    `<rect y="${n(bandY + bandH * 0.35)}" width="${n(w)}" height="${n(bandH * 0.3)}" fill="#0f766e"/>` +
    `<path d="M0 ${n(bandY)}L${n(w)} ${n(bandY + bandH)}" stroke="#f8fafc" stroke-width="${n(Math.max(0.04, bandH * 0.06))}"/>` +
    `<path d="${ticks.join(' ')}" stroke="#0f172a" stroke-width="0.03"/>` +
    `<text x="${n(w * 0.12)}" y="${n(bandY + bandH * 0.65)}" font-family="Arial, sans-serif" font-weight="900" font-size="${n(bandH * 0.45)}" fill="#ffffff">L-CAL</text>` +
    `<text x="${n(w * 0.88)}" y="${n(bandY + bandH * 0.65)}" text-anchor="end" font-family="Arial, sans-serif" font-weight="900" font-size="${n(bandH * 0.45)}" fill="#ffffff">R-CAL</text>` +
    `</svg>`
  );
}

export function reconcileArtworkPrint(
  project: ArtProject,
  faces: ArtFace[],
  held: readonly ArtHeldFace[] = [],
  standalone = false,
): ArtworkPrintReconciliation {
  const print = project.artwork.print;
  const scope = standalone || !project.cabinet ? 'controller' : 'combined';
  const budgetRows = costItems(project, scope).filter((r) => r.category === 'artwork');
  const hasInk = budgetRows.length > 0;
  const seq = (i: number) => String(i + 1).padStart(3, '0');
  const panelFiles: string[] = [];
  for (const [index, face] of faces.entries()) {
    const stem =
      String(index + 1).padStart(2, '0') + '-' + face.id.toLowerCase().replaceAll('_', '-');
    panelFiles.push(stem + '-print.svg', stem + '-guides.svg');
    const stored = Object.hasOwn(print.faces, face.id) ? print.faces[face.id] : undefined;
    if (stored?.cuts ?? true) panelFiles.push(stem + '-cuts.svg');
  }
  let layout: ReturnType<typeof printLayout>;
  try {
    layout = printLayout(faces, print);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Check the Artwork print settings.';
    const budgetQuantity = budgetRows[0]?.quantity ?? null;
    return {
      mode: print.mode,
      hasInk,
      panelFiles,
      stockFiles: [],
      tileOrder: [],
      previewQuantity: null,
      budgetQuantity,
      purchasedSqIn: 0,
      wastePercent: 0,
      quantitiesMatch: budgetQuantity === null,
      heldExcludedIds: held.map((h) => h.partId),
      budgetRows,
      error: message,
    };
  }
  const stockFiles = print.panelsOnly
    ? []
    : layout.pages.map((_, i) => print.mode + '-' + seq(i) + '.svg');
  const tileOrder: TileOrderEntry[] = [];
  if (print.mode === 'tile') {
    const byId = new Map(faces.map((f) => [f.id, f]));
    for (const [index, page] of layout.pages.entries()) {
      for (const piece of page.pieces) {
        const f = byId.get(piece.id);
        tileOrder.push({
          file: 'tile-' + seq(index) + '.svg',
          faceId: piece.id,
          partId: f?.partId ?? piece.id,
          tileRow: piece.tileRow ?? 1,
          tileCol: piece.tileCol ?? 1,
          tileRows: piece.tileRows ?? 1,
          tileCols: piece.tileCols ?? 1,
          offsetX: piece.offsetX,
          offsetY: piece.offsetY,
          width: piece.width,
          height: piece.height,
          rotated: piece.rotated,
        });
      }
    }
  }
  const previewQuantity = layout.quantities.rollLengthIn ?? layout.quantities.sheetCount;
  const budgetQuantity = budgetRows[0]?.quantity ?? null;
  const quantitiesMatch =
    !hasInk ||
    (previewQuantity !== null &&
      budgetQuantity !== null &&
      Math.abs(previewQuantity - budgetQuantity) < 1e-6);
  return {
    mode: print.mode,
    hasInk,
    panelFiles,
    stockFiles,
    tileOrder,
    previewQuantity,
    budgetQuantity,
    purchasedSqIn: layout.quantities.purchasedSqIn,
    wastePercent: layout.quantities.wastePercent,
    quantitiesMatch,
    heldExcludedIds: held.map((h) => h.partId),
    budgetRows,
  };
}
