import {
  normalizeDesign,
  projectedMounts,
  mountingCapsule,
  mountingPath,
  outlineDistance,
  inspectDesign,
  machiningProjection,
  undersideProjection,
  plateProjection,
} from '../model.mjs';
import type { Design } from '../model.mjs';
import { hasPanelArtwork } from '../decal-model.mjs';
import { fabricationReview } from '../hardware/fabrication-review.mjs';
import { clearanceReport } from '../hardware/planning-clearances.mjs';
import {
  planPrint,
  POINTS_PER_INCH as PT,
  GUTTER,
  HEADER,
  FOOTER,
  artworkRasterSize,
} from './print-model.mjs';
import type { PrintOptions } from './print-model.mjs';
import type { PDFPage } from 'pdf-lib';

type PdfLibrary = Pick<
  typeof import('pdf-lib'),
  | 'PDFDocument'
  | 'StandardFonts'
  | 'rgb'
  | 'degrees'
  | 'PrintScaling'
  | 'pushGraphicsState'
  | 'popGraphicsState'
  | 'rectangle'
  | 'clip'
  | 'endPath'
>;
export function checkPrintGeometry(d: Design, kind: PrintOptions['kind']): void {
  if (kind === 'artwork') {
    if (!hasPanelArtwork(d)) throw Error('No panel artwork to print.');
    return;
  }
  const p = d.panel,
    outline = { x: p.width / 2, y: p.depth / 2, width: p.width, height: p.depth, radius: p.radius };
  const outside = (x: number, y: number, r: number) => outlineDistance(outline, [x, y]) + r > 1e-7;
  for (const part of d.parts)
    if (part.hole !== null && outside(part.x, part.y, part.hole / 2))
      throw Error(
        part.label + ' opening is outside the panel. Resolve before printing a drilling template.',
      );
  for (const m of projectedMounts(d)) {
    if (m.hole.kind !== 'through') continue;
    const { a, b, radius } = mountingCapsule(m);
    if ([a, b].some(([x, y]) => outside(x, y, radius)))
      throw Error(m.label + ' is outside the panel. Resolve before printing a drilling template.');
  }
}
function outlinePath(d: Design): string {
  const { width: w, depth: h, radius: r } = d.panel;
  if (r === 0) return 'M 0 0 H ' + w + ' V ' + h + ' H 0 Z';
  const arc = ' A ' + r + ' ' + r + ' 0 0 1 ';
  return (
    'M ' +
    r +
    ' 0 H ' +
    (w - r) +
    arc +
    w +
    ' ' +
    r +
    ' V ' +
    (h - r) +
    arc +
    (w - r) +
    ' ' +
    h +
    ' H ' +
    r +
    arc +
    '0 ' +
    (h - r) +
    ' V ' +
    r +
    arc +
    r +
    ' 0 Z'
  );
}
export async function buildActualSizePdf(
  raw: unknown,
  lib: PdfLibrary,
  options: PrintOptions,
  artwork?: Uint8Array,
): Promise<Uint8Array> {
  const d = normalizeDesign(raw),
    p = d.panel,
    plan = planPrint(p, options);
  checkPrintGeometry(d, options.kind);
  const doc = await lib.PDFDocument.create();
  doc.setTitle(
    'Arcade Builders - actual-size ' + (options.kind === 'drill' ? 'drilling template' : 'artwork'),
  );
  doc.setCreator('Arcade Builders');
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(lib.PrintScaling.None);
  const font = await doc.embedFont(lib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const black = lib.rgb(0, 0, 0),
    gray = lib.rgb(0.35, 0.35, 0.35);
  let image: Awaited<ReturnType<typeof doc.embedPng>> | undefined;
  if (options.kind === 'artwork') {
    if (!artwork) throw Error('Rendered artwork is required.');
    image = await doc.embedPng(artwork);
    const expected = artworkRasterSize(p);
    if (image.width !== expected.width || image.height !== expected.height)
      throw Error('Artwork resolution does not match the print plan.');
  }
  const unknown = d.parts.filter((b) => b.hole === null).length;
  const issues =
    options.kind === 'drill'
      ? [
          ...inspectDesign(d),
          ...machiningProjection(d).warnings,
          ...undersideProjection(d).warnings,
          ...plateProjection(d).warnings,
        ].length
      : 0;
  if (options.kind === 'drill')
    doc.setSubject(fabricationReview(d) + ' ' + clearanceReport(d, options.units).summary);
  const W = plan.paperWidth * PT,
    H = plan.paperHeight * PT,
    M = options.margin * PT;
  const left = M + GUTTER * PT,
    top = H - M - HEADER * PT,
    bottom = M + FOOTER * PT;
  const cw = plan.contentWidth * PT,
    ch = plan.contentHeight * PT;
  const right = left + cw;
  function line(
    page: PDFPage,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = black,
    width = 0.6,
  ) {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: width, color });
  }
  function text(page: PDFPage, value: string, x: number, y: number, size = 9, strong = false) {
    page.drawText(value, { x, y, size, font: strong ? bold : font, color: black });
  }
  const measure = (n: number) =>
    String(Math.round(n * (options.units === 'mm' ? 25.4 : 1) * 1000) / 1000);
  for (const [index, tile] of plan.tiles.entries()) {
    const page = doc.addPage([W, H]);
    const ox = left - tile.x * PT,
      oy = top + tile.y * PT;
    // Draw all geometry at canonical scale, clipped only to the sheet tile.
    page.pushOperators(
      lib.pushGraphicsState(),
      lib.rectangle(left, bottom, cw, ch),
      lib.clip(),
      lib.endPath(),
    );
    if (image)
      page.drawImage(image, {
        x: ox,
        y: oy - p.depth * PT,
        width: p.width * PT,
        height: p.depth * PT,
      });
    else {
      page.drawSvgPath(outlinePath(d), {
        x: ox,
        y: oy,
        scale: PT,
        borderColor: black,
        borderWidth: 0.7 / PT,
      });
      for (const part of d.parts) {
        if (part.hole === null) continue;
        const x = ox + part.x * PT,
          y = oy - part.y * PT,
          r = (part.hole * PT) / 2;
        page.drawCircle({ x, y, size: r, borderColor: black, borderWidth: 0.7 });
        const tick = Math.min(5, r * 0.5);
        line(page, x - tick, y, x + tick, y, black, 0.5);
        line(page, x, y - tick, x, y + tick, black, 0.5);
      }
      for (const m of projectedMounts(d)) {
        if (m.hole.kind !== 'through') continue;
        const path = mountingPath(m);
        if (path)
          page.drawSvgPath(path, {
            x: ox,
            y: oy,
            scale: PT,
            borderColor: black,
            borderWidth: 0.7 / PT,
          });
        else
          page.drawCircle({
            x: ox + m.x * PT,
            y: oy - m.y * PT,
            size: (m.hole.diameter * PT) / 2,
            borderColor: black,
            borderWidth: 0.7,
          });
      }
    }
    page.pushOperators(lib.popGraphicsState());
    // Registration marks stay outside the cut/artwork region. Matching
    // seam numbers sit at the identical global coordinate on both sheets.
    const g = GUTTER * PT,
      o = options.overlap * PT;
    const vertical = (x: number, label: string) => {
      line(page, x, top, x, top + g, gray);
      line(page, x, bottom - g, x, bottom, gray);
      text(page, label, x + 2, top + 2, 6);
      text(page, label, x + 2, bottom - g + 1, 6);
    };
    const horizontal = (y: number, label: string) => {
      line(page, left - g, y, left, y, gray);
      line(page, right, y, right + g, y, gray);
      for (const x of [left - 2, right + 7])
        page.drawText(label, { x, y: y + 2, size: 6, font, color: gray, rotate: lib.degrees(90) });
    };
    if (tile.col > 0) vertical(left + o / 2, 'X' + tile.col);
    if (tile.col + 1 < plan.columns) vertical(right - o / 2, 'X' + (tile.col + 1));
    if (tile.row > 0) horizontal(top - o / 2, 'Y' + tile.row);
    if (tile.row + 1 < plan.rows) horizontal(bottom + o / 2, 'Y' + (tile.row + 1));
    page.drawRectangle({
      x: left,
      y: bottom,
      width: cw,
      height: ch,
      borderColor: gray,
      borderWidth: 0.3,
      borderDashArray: [2, 3],
    });
    text(
      page,
      options.kind === 'drill'
        ? 'ACTUAL-SIZE DRILLING - NOT QUALIFIED'
        : 'ACTUAL-SIZE ARTWORK - NOT A CUTTING TEMPLATE',
      left,
      H - M - 11,
      10,
      true,
    );
    text(
      page,
      'R' +
        (tile.row + 1) +
        ' C' +
        (tile.col + 1) +
        ' | ' +
        (index + 1) +
        ' / ' +
        plan.tiles.length +
        ' | Tile origin X ' +
        measure(tile.x) +
        ', Y ' +
        measure(tile.y) +
        ' ' +
        options.units,
      left,
      H - M - 24,
      8,
    );
    // The independent horizontal and vertical one-inch sides permit checking
    // nonuniform printer scaling. The square is outside the drawing.
    const sy = M + 0.12 * PT;
    page.drawRectangle({
      x: left,
      y: sy,
      width: PT,
      height: PT,
      borderColor: black,
      borderWidth: 0.6,
    });
    text(page, '1 in / 25.4 mm', left + 4, sy + 31, 7, true);
    const tx = left + PT + 11;
    const rows = [
      'Print at actual size (100%). Disable fit / shrink.',
      'Measure BOTH square sides: 1 in / 25.4 mm.',
      'Match numbered seam marks; trim/tape the overlap.',
      options.kind === 'drill'
        ? 'Unknown openings omitted: ' + unknown + '. Blind cuts omitted.'
        : 'Artwork raster: ' +
          artworkRasterSize(p).ppi +
          ' ppi output (source detail may be lower).',
      options.kind === 'drill'
        ? 'Modeled geometry warnings: ' + issues + '. Verify actual parts.'
        : 'Decorative surface only. No drilling marks.',
      'Dashed frame and seam marks are not cuts.',
      'Physical fit and printer accuracy are not qualified.',
    ];
    for (const [i, row] of rows.entries()) text(page, row, tx, sy + 65 - i * 9.5, 8);
  }
  return doc.save();
}
