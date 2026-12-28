import type { Panel, MeasurementUnits } from '../model.mjs';

export const PRINT_PAPERS = [
  { id: 'letter', label: 'US Letter (8.5 x 11 in)', width: 8.5, height: 11 },
  { id: 'legal', label: 'US Legal (8.5 x 14 in)', width: 8.5, height: 14 },
  { id: 'tabloid', label: 'Tabloid (11 x 17 in)', width: 11, height: 17 },
  { id: 'a4', label: 'A4 (210 x 297 mm)', width: 210 / 25.4, height: 297 / 25.4 },
  { id: 'a3', label: 'A3 (297 x 420 mm)', width: 297 / 25.4, height: 420 / 25.4 },
  { id: '12x18', label: '12 x 18 in poster', width: 12, height: 18 },
  { id: '16x20', label: '16 x 20 in poster', width: 16, height: 20 },
  { id: '18x24', label: '18 x 24 in engineering / poster', width: 18, height: 24 },
  { id: '24x36', label: '24 x 36 in engineering / poster', width: 24, height: 36 },
  { id: '30x42', label: '30 x 42 in engineering', width: 30, height: 42 },
  { id: '36x48', label: '36 x 48 in engineering / poster', width: 36, height: 48 },
] as const;
export type PrintPaper = (typeof PRINT_PAPERS)[number]['id'];
export interface PrintOptions {
  paper: PrintPaper;
  orientation: 'portrait' | 'landscape';
  mode: 'tiled' | 'single';
  kind: 'drill' | 'artwork';
  margin: number;
  overlap: number;
  units: MeasurementUnits;
}
export const POINTS_PER_INCH = 72;
export const GUTTER = 0.125;
export const HEADER = 0.65;
export const FOOTER = 1.35;
const PAD = 0.125;
const MAX_TILES = 200;
export interface PrintTile {
  row: number;
  col: number;
  x: number;
  y: number;
}
export interface PrintPlan {
  paperWidth: number;
  paperHeight: number;
  contentWidth: number;
  contentHeight: number;
  columns: number;
  rows: number;
  tiles: PrintTile[];
}
export function planPrint(panel: Pick<Panel, 'width' | 'depth'>, options: PrintOptions): PrintPlan {
  const { width, depth } = panel;
  if (width < 4 || width > 60 || depth < 4 || depth > 60) throw Error('Invalid panel dimensions.');
  return planTiles(width, depth, options);
}

// Cabinet drawings can exceed the 60 inch control-panel limit.
export function planTiles(width: number, depth: number, options: PrintOptions): PrintPlan {
  const { margin, overlap } = options;
  const paper = PRINT_PAPERS.find((p) => p.id === options.paper);
  if (
    !paper ||
    !['portrait', 'landscape'].includes(options.orientation) ||
    !['tiled', 'single'].includes(options.mode) ||
    !['drill', 'artwork'].includes(options.kind) ||
    !['in', 'mm'].includes(options.units)
  )
    throw Error('Unsupported print option.');
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0)
    throw Error('Invalid panel dimensions.');
  if (!Number.isFinite(margin) || margin < 0.25 || margin > 1)
    throw Error('Margin must be 0.25 to 1 inch.');
  if (!Number.isFinite(overlap) || overlap < 0.25 || overlap > 1.5)
    throw Error('Overlap must be 0.25 to 1.5 inches.');
  const landscape = options.orientation === 'landscape';
  const paperWidth = landscape ? paper.height : paper.width;
  const paperHeight = landscape ? paper.width : paper.height;
  const contentWidth = paperWidth - 2 * (margin + GUTTER);
  const contentHeight = paperHeight - 2 * margin - HEADER - FOOTER;
  if (contentWidth <= overlap || contentHeight <= overlap)
    throw Error('Insufficient printable area.');
  const count = (extent: number, span: number) =>
    Math.max(1, 1 + Math.ceil((extent + 2 * PAD - span) / (span - overlap) - 1e-10));
  const columns = count(width, contentWidth),
    rows = count(depth, contentHeight);
  if (options.mode === 'single' && (columns !== 1 || rows !== 1))
    throw Error(
      'The panel does not fit this sheet at actual size. Choose larger paper, another orientation or tiled printing.',
    );
  if (columns * rows > MAX_TILES)
    throw Error('Too many sheets. Choose larger paper or smaller margins/overlap.');
  const originX = columns === 1 ? (width - contentWidth) / 2 : -PAD;
  const originY = rows === 1 ? (depth - contentHeight) / 2 : -PAD;
  const tiles: PrintTile[] = [];
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < columns; col++)
      tiles.push({
        row,
        col,
        x: originX + col * (contentWidth - overlap),
        y: originY + row * (contentHeight - overlap),
      });
  return { paperWidth, paperHeight, contentWidth, contentHeight, columns, rows, tiles };
}

export function artworkRasterSize(panel: Pick<Panel, 'width' | 'depth'>): {
  width: number;
  height: number;
  ppi: number;
} {
  const scale = Math.min(
    150,
    6000 / Math.max(panel.width, panel.depth),
    Math.sqrt(12_000_000 / (panel.width * panel.depth)),
  );
  const width = Math.floor(panel.width * scale),
    height = Math.floor(panel.depth * scale);
  return { width, height, ppi: Math.floor(Math.min(width / panel.width, height / panel.depth)) };
}
