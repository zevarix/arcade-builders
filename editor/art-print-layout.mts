import { artArea, type ArtFace } from './art-masks.mjs';
import { facePrint, type PrintSettings } from './art-print.mjs';

// x/y are on the material. The tile offset is measured from the top left
// of the rotated, extended rectangle. All quantities are in physical inches.
export interface PrintPlacement {
  id: string;
  rotated: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  tileRow?: number;
  tileCol?: number;
  tileRows?: number;
  tileCols?: number;
}
export interface PrintPage {
  width: number;
  height: number;
  pieces: PrintPlacement[];
}
export function printExtent(face: ArtFace, settings: PrintSettings) {
  const edges = facePrint(settings, face.id);
  const extra = edges.wrap + edges.bleed;
  return {
    width: face.width + 2 * extra,
    height: face.height + 2 * extra,
    extra,
    edges,
  };
}

// Printable registration bands reserved strictly inside [margin, page - margin]
// for tiled sheets so corner ticks, overlap marks, tile ID and 1-in scale bar
// stay printable even when a printer enforces its documented non-printable margin.
export const TILE_REG_SIDE = 0.12;
export const TILE_REG_BOTTOM = 0.24;
export const TILE_MIN_PRINTABLE_WIDTH = 2.2;

export function printLayout(faces: ArtFace[], settings: PrintSettings) {
  if (!faces.length) throw Error('Measure at least one face to prepare print files.');
  const { mode, width, height, margin, gap } = settings;
  const regSide = mode === 'tile' ? TILE_REG_SIDE : 0;
  const regBottom = mode === 'tile' ? TILE_REG_BOTTOM : 0;
  const printableW = width - 2 * margin;
  const across = printableW - 2 * regSide;
  const down = mode === 'roll' ? Infinity : height - 2 * margin - regSide - regBottom;
  if (across <= 0 || down <= 0 || (mode === 'tile' && printableW < TILE_MIN_PRINTABLE_WIDTH))
    throw Error(
      mode === 'tile'
        ? 'Reduce the margin or increase the paper size to fit tile registration marks.'
        : 'Reduce the margin or increase the stock size.',
    );
  if (mode === 'tile' && gap >= Math.min(across, down))
    throw Error('Use an overlap smaller than the printable tile area.');
  const pages: PrintPage[] = [],
    over256 = '. Increase the page size or reduce overlap.';
  function page() {
    if (pages.length >= 256) throw Error('More than 256 pages' + over256);
    const next: PrintPage = { width, height, pieces: [] };
    pages.push(next);
    return next;
  }
  interface Row {
    stock: PrintPage;
    top: number;
    used: number;
    height: number;
  }
  const rows: Row[] = [],
    pieces = faces.map((face) => ({ face, ...printExtent(face, settings) }));
  // Largest first, with a fixed row height. Try empty space in existing rows
  // before opening a new row. Never reorder the creative overview.
  pieces.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height));
  for (const item of pieces) {
    const id = item.face.id,
      choices = [{ width: item.width, height: item.height, rotated: false }];
    if (settings.rotate && item.edges.rotate && item.width !== item.height)
      choices.push({ width: item.height, height: item.width, rotated: true });
    if (mode === 'tile') {
      const count = (size: number, span: number) =>
          Math.max(1, Math.ceil((size - gap) / (span - gap))),
        best = choices
          .map((o) => ({ ...o, cols: count(o.width, across), rows: count(o.height, down) }))
          .sort((a, b) => a.cols * a.rows - b.cols * b.rows)[0];
      if (!best || best.rows * best.cols + pages.length > 256)
        throw Error('More than 256 tiles' + over256);
      for (let r = 0; r < best.rows; r++) {
        const offsetY = r * (down - gap);
        for (let c = 0; c < best.cols; c++) {
          const offsetX = c * (across - gap);
          page().pieces.push({
            id,
            rotated: best.rotated,
            x: margin + regSide,
            y: margin + regSide,
            offsetX,
            offsetY,
            width: Math.min(across, best.width - offsetX),
            height: Math.min(down, best.height - offsetY),
            tileRow: r + 1,
            tileCol: c + 1,
            tileRows: best.rows,
            tileCols: best.cols,
          });
        }
      }
      continue;
    }
    const fits = choices.filter((a) => a.width <= across && a.height <= down);
    if (!fits.length)
      throw Error(
        item.face.name + ' does not fit. Increase the stock size, allow rotation or choose tiles.',
      );
    const space = rows.find((r) =>
      fits.some((a) => a.height <= r.height && r.used + gap + a.width <= across),
    );
    const orientation = space
      ? fits
          .filter((a) => a.height <= space.height && space.used + gap + a.width <= across)
          .sort((a, b) => b.height - a.height)[0]
      : fits.sort((a, b) => a.height - b.height)[0];
    if (!orientation) throw Error('Unable to place ' + item.face.name + '.');
    let row = space;
    if (!row) {
      const last = rows.at(-1);
      const top = last ? last.top + last.height + gap : 0;
      row =
        last && top + orientation.height <= down
          ? { stock: last.stock, top, used: 0, height: orientation.height }
          : { stock: page(), top: 0, used: 0, height: orientation.height };
      rows.push(row);
      if (mode === 'roll') row.stock.height = row.top + row.height + 2 * margin;
    }
    const left = row.used ? row.used + gap : 0;
    row.stock.pieces.push({
      id,
      ...orientation,
      x: margin + left,
      y: margin + row.top,
      offsetX: 0,
      offsetY: 0,
    });
    row.used = left + orientation.width;
  }
  const purchasedSqIn = pages.reduce((total, p) => total + p.width * p.height, 0);
  const trimSqIn = faces.reduce((total, f) => total + artArea(f), 0);
  const wasteSqIn = Math.max(0, purchasedSqIn - trimSqIn);
  return {
    pages,
    quantities: {
      faceIds: faces.map((f) => f.id),
      stockWidthIn: width,
      purchasedSqIn,
      trimSqIn,
      wasteSqIn,
      wastePercent: (wasteSqIn / purchasedSqIn) * 100,
      rollLengthIn: mode === 'roll' ? pages[0]?.height : null,
      sheetCount: mode === 'roll' ? null : pages.length,
    },
  };
}
