import type { ArtFace } from './art-masks.mjs';
import type { ArtProject } from './art-model.mjs';
import { printLayout, type PrintPage, type PrintPlacement } from './art-print-layout.mjs';
import type { ArtHeldFace } from './artwork-develop.mjs';
import type { CostItem } from './cost-model.mjs';
import { escapeText } from './plan-document.mjs';

const n = (v: number) => String(Number(v.toFixed(6)));
const squareFeet = (area: number) => area / 144;
const dimension = (value: number) => String(Number(value.toFixed(4)));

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

// Single authoritative media calculation shared by Budget Studio and Artwork Print
// reconciliation so preview counts, roll lengths and Budget quantities never drift.
export function printStock(
  project: ArtProject,
  faces: ArtFace[],
  standalone = false,
  held: readonly ArtHeldFace[] = [],
): CostItem[] {
  const { layers, print } = project.artwork;
  const hasInk = faces.some(
    ({ id, controller }) =>
      !!controller?.panelImage ||
      !!controller?.panelPattern ||
      !!controller?.decals?.length ||
      layers.some((l) => !l.hidden && l.opacity > 0 && l.faces.includes(id)),
  );
  if (!hasInk) return [];
  const roll = print.mode === 'roll';
  const row: CostItem = {
    id: (standalone ? 'artwork:controller:' : 'artwork:') + (roll ? 'roll' : 'sheets'),
    name: (roll ? 'Artwork roll' : 'Artwork sheets') + (standalone ? ' · controller' : ''),
    category: 'artwork',
    unit: roll ? 'in' : 'sheets',
    quantity: null,
    source:
      (standalone ? 'Standalone controller · ' : 'Cabinet artwork · ') +
      (roll
        ? dimension(print.width) + ' in wide'
        : dimension(print.width) + ' × ' + dimension(print.height) + ' in'),
  };
  try {
    // Match the complete print package, including blank faces in the layout.
    // Withheld corner closures are intentionally excluded from both print and media cost.
    const { quantities } = printLayout(faces, print);
    row.quantity = quantities.rollLengthIn ?? quantities.sheetCount;
    const heldNote = held.length
      ? ` ${held.length} held corner closure${held.length === 1 ? '' : 's'} excluded.`
      : '';
    row.hint = `${faces.length} faces including blanks · ${dimension(squareFeet(quantities.purchasedSqIn))} ft². Layout waste and margins already included.${heldNote}`;
  } catch (error) {
    row.hint = error instanceof Error ? error.message : 'Check the Artwork print settings.';
  }
  return [row];
}

// Render registration crop ticks, overlap alignment guides, tile order label and
// an inline 1-inch reference bar strictly outside the printable artwork clip and
// clear of the page outer corners.
export function tileRegistrationSvg(
  page: PrintPage,
  place: PrintPlacement,
  face: ArtFace,
  margin: number,
  overlap: number,
  tileIndex: number,
  tileTotal: number,
): string {
  const x0 = place.x;
  const y0 = place.y;
  const x1 = place.x + place.width;
  const y1 = place.y + place.height;
  const pad = Math.min(0.03, margin * 0.12);
  const tick = Math.min(0.07, Math.max(0.03, margin * 0.28));
  const marks: string[] = [];

  if (tick >= 0.03) {
    // Four corner alignment ticks around the exact piece trim window.
    marks.push(
      `M${n(x0 - pad - tick)} ${n(y0)}H${n(x0 - pad)} M${n(x0)} ${n(y0 - pad - tick)}V${n(y0 - pad)}`,
      `M${n(x1 + pad)} ${n(y0)}H${n(x1 + pad + tick)} M${n(x1)} ${n(y0 - pad - tick)}V${n(y0 - pad)}`,
      `M${n(x0 - pad - tick)} ${n(y1)}H${n(x0 - pad)} M${n(x0)} ${n(y1 + pad)}V${n(y1 + pad + tick)}`,
      `M${n(x1 + pad)} ${n(y1)}H${n(x1 + pad + tick)} M${n(x1)} ${n(y1 + pad)}V${n(y1 + pad + tick)}`,
    );
  }

  // Overlap registration ticks along interior seam edges when adjoining tiles exist.
  const row = place.tileRow ?? 1;
  const col = place.tileCol ?? 1;
  const rows = place.tileRows ?? 1;
  const cols = place.tileCols ?? 1;
  const seamLines: string[] = [];
  if (overlap > 0 && tick >= 0.03) {
    if (col < cols && x1 - overlap > x0) {
      const ox = x1 - overlap;
      seamLines.push(
        `M${n(ox)} ${n(y0 - pad - tick)}V${n(y0 - pad)} M${n(ox)} ${n(y1 + pad)}V${n(y1 + pad + tick)}`,
      );
    }
    if (col > 1 && x0 + overlap < x1) {
      const ox = x0 + overlap;
      seamLines.push(
        `M${n(ox)} ${n(y0 - pad - tick)}V${n(y0 - pad)} M${n(ox)} ${n(y1 + pad)}V${n(y1 + pad + tick)}`,
      );
    }
    if (row < rows && y1 - overlap > y0) {
      const oy = y1 - overlap;
      seamLines.push(
        `M${n(x0 - pad - tick)} ${n(oy)}H${n(x0 - pad)} M${n(x1 + pad)} ${n(oy)}H${n(x1 + pad + tick)}`,
      );
    }
    if (row > 1 && y0 + overlap < y1) {
      const oy = y0 + overlap;
      seamLines.push(
        `M${n(x0 - pad - tick)} ${n(oy)}H${n(x0 - pad)} M${n(x1 + pad)} ${n(oy)}H${n(x1 + pad + tick)}`,
      );
    }
  }

  // Place footer text and 1-inch reference bar below the tick band (y1 + pad + tick).
  const footerY = page.height - Math.min(0.035, margin * 0.14);
  const scaleX = Math.max(margin + 0.1, page.width - margin - 1.15);
  const scaleBar =
    margin >= 0.18 && page.width >= 3.5
      ? `<path d="M${n(scaleX)} ${n(footerY - 0.024)}h1 M${n(scaleX)} ${n(footerY - 0.054)}v.06 M${n(scaleX + 1)} ${n(footerY - 0.054)}v.06" stroke="#101820" stroke-width=".012"/><text x="${n(scaleX - 0.08)}" y="${n(footerY)}" text-anchor="end" font-family="sans-serif" font-size=".065" fill="#101820">1 in</text>`
      : '';
  const partId = face.partId ?? face.id;
  const labelText =
    margin >= 0.18
      ? `<text x="${n(margin + 0.05)}" y="${n(footerY)}" font-family="sans-serif" font-size=".065" fill="#101820">${escapeText(
          `Tile ${tileIndex + 1}/${tileTotal} · R${row}C${col} (${rows}×${cols}) · ${partId} · Offset ${dimension(place.offsetX)},${dimension(place.offsetY)} in`,
        )}</text>`
      : '';

  return (
    '<g id="tile-registration" fill="none">' +
    (marks.length ? `<path d="${marks.join(' ')}" stroke="#101820" stroke-width=".012"/>` : '') +
    (seamLines.length
      ? `<path d="${seamLines.join(' ')}" stroke="#006459" stroke-width=".012"/>`
      : '') +
    labelText +
    scaleBar +
    '</g>'
  );
}

export function reconcileArtworkPrint(
  project: ArtProject,
  faces: ArtFace[],
  held: readonly ArtHeldFace[] = [],
  standalone = false,
): ArtworkPrintReconciliation {
  const print = project.artwork.print;
  const budgetRows = printStock(project, faces, standalone, held);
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
