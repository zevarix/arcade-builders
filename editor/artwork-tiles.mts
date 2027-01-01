import type { ArtFace } from './art-masks.mjs';
import { TILE_REG_SIDE, type PrintPage, type PrintPlacement } from './art-print-layout.mjs';
import { escapeText } from './plan-document.mjs';

const n = (v: number) => String(Number(v.toFixed(6)));
const dim = (v: number) => String(Number(v.toFixed(4)));

// Render corner alignment ticks, overlap ticks, tile ID and a 1-in scale bar
// strictly inside the printer's printable area [margin, page - margin].
export function tileRegistrationSvg(
  page: PrintPage,
  place: PrintPlacement,
  face: ArtFace,
  margin: number,
  overlap: number,
  tileIndex: number,
  tileTotal: number,
): string {
  const x0 = place.x,
    y0 = place.y,
    x1 = x0 + place.width,
    y1 = y0 + place.height;
  const pad = 0.025,
    tick = Math.min(0.075, TILE_REG_SIDE - pad - 0.02),
    off = pad + tick;
  const h = (x: number, y: number) => `M${n(x)} ${n(y)}h${n(tick)}`;
  const v = (x: number, y: number) => `M${n(x)} ${n(y)}v${n(tick)}`;
  const marks = [
    h(x0 - off, y0),
    v(x0, y0 - off),
    h(x1 + pad, y0),
    v(x1, y0 - off),
    h(x0 - off, y1),
    v(x0, y1 + pad),
    h(x1 + pad, y1),
    v(x1, y1 + pad),
  ];
  const row = place.tileRow ?? 1,
    col = place.tileCol ?? 1,
    rows = place.tileRows ?? 1,
    cols = place.tileCols ?? 1;
  const seams: string[] = [];
  if (overlap > 0) {
    for (const ox of [col < cols ? x1 - overlap : -1, col > 1 ? x0 + overlap : -1])
      if (ox > x0 && ox < x1) seams.push(v(ox, y0 - off), v(ox, y1 + pad));
    for (const oy of [row < rows ? y1 - overlap : -1, row > 1 ? y0 + overlap : -1])
      if (oy > y0 && oy < y1) seams.push(h(x0 - off, oy), h(x1 + pad, oy));
  }
  const fy = page.height - margin - 0.03;
  const sx = page.width - margin - 1.05;
  const id = face.partId ?? face.id;
  const label =
    page.width - 2 * margin < 4.5
      ? `T${tileIndex + 1}/${tileTotal} R${row}C${col} ${id.length > 10 ? id.slice(0, 9) + '…' : id}`
      : `Tile ${tileIndex + 1}/${tileTotal} · R${row}C${col} (${rows}×${cols}) · ${id} · Offset ${dim(place.offsetX)},${dim(place.offsetY)} in`;
  const txt = (x: number, extra: string, body: string) =>
    `<text x="${n(x)}" y="${n(fy)}"${extra} font-family="sans-serif" font-size=".062" fill="#101820">${body}</text>`;
  return (
    `<g id="tile-registration" fill="none">` +
    `<path d="${marks.join(' ')}" stroke="#101820" stroke-width=".012"/>` +
    (seams.length ? `<path d="${seams.join(' ')}" stroke="#006459" stroke-width=".012"/>` : '') +
    txt(margin + 0.04, '', escapeText(label)) +
    `<path d="M${n(sx)} ${n(fy - 0.024)}h1 M${n(sx)} ${n(fy - 0.054)}v.06 M${n(sx + 1)} ${n(fy - 0.054)}v.06" stroke="#101820" stroke-width=".012"/>` +
    txt(sx - 0.06, ' text-anchor="end"', '1 in') +
    '</g>'
  );
}
