import type { Sheet, Stock } from './blank-layout.mjs';
export type Rect = Sheet['free'][number];
export type Edge = 'left' | 'right' | 'top' | 'bottom';
export interface Piece extends Rect {
  id: string;
  cut: number;
}
export interface Cut {
  number: number;
  from: Edge;
  size: number;
  source: Piece;
  keep: Piece;
  other: Piece | null;
  loss: number;
  trim: boolean;
  index: number;
}
export function close(a: number, b: number) {
  return Math.abs(a - b) <= 16 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
}
function match(a: Rect, b: Rect) {
  return close(a.x, b.x) && close(a.y, b.y) && close(a.w, b.w) && close(a.h, b.h);
}

// Replay the winning guillotine splits, in placement order. A piece can be
// consumed only once. Its final ID also names it on the cut that released it.
export function replay(sheet: Sheet, n: number, stock: Stock) {
  const { width, length } = sheet.size ?? stock;
  const { edge, kerf } = stock;
  const id = 'S' + n;
  const cuts: Cut[] = [];
  const available: Piece[] = [];
  const blanks = new Map<number, Piece>();
  const start: Piece = { id, x: 0, y: 0, w: width, h: length, cut: 0 };
  function separate(source: Piece, from: Edge, size: number, index: number) {
    const vertical = from === 'left' || from === 'right';
    const span = vertical ? source.w : source.h;
    // A margin equal to the kerf must not create a floating-point sliver.
    const excess = index === 0 ? edge : span - size;
    if (index > 0 && close(size, span)) return source;
    if (!(size > 0 && excess > 0)) throw Error('Invalid split on ' + id);
    const trim = index === 0;
    const number = cuts.length + 1;
    const keep = { ...source, cut: number, id: id + '-K' + number };
    if (vertical) keep.w = size;
    else keep.h = size;
    if (from === 'right') keep.x = edge;
    if (from === 'bottom') keep.y = edge;
    const rest = { ...source, cut: number, id: id + '-B' + number };
    if (vertical) rest.w = excess - kerf;
    else rest.h = excess - kerf;
    if (from === 'left') rest.x += size + kerf;
    if (from === 'top') rest.y += size + kerf;
    const other =
      rest.w > 0 && rest.h > 0 && !close(rest.x + rest.w, rest.x) && !close(rest.y + rest.h, rest.y)
        ? rest
        : null;
    if (other && !trim) available.push(other);
    cuts.push({
      number,
      from,
      size,
      index,
      source,
      keep,
      other,
      trim,
      loss: other ? kerf : excess,
    });
    return keep;
  }
  let body = start;
  if (edge > 0) {
    body = separate(body, 'right', width - edge, 0);
    body = separate(body, 'left', width - 2 * edge, 0);
    body = separate(body, 'bottom', length - edge, 0);
    body = separate(body, 'top', length - 2 * edge, 0);
  }
  available.push(body);
  for (const p of sheet.parts) {
    const i = available.findIndex((r) => close(r.x, p.x) && close(r.y, p.y));
    const current = available[i];
    if (!current || blanks.has(p.index)) throw Error('Missing source piece on ' + id);
    available.splice(i, 1);
    const result = p.verticalFirst
      ? separate(separate(current, 'left', p.w, p.index), 'top', p.h, p.index)
      : separate(separate(current, 'top', p.h, p.index), 'left', p.w, p.index);
    if (!match(result, p)) throw Error('Blank changed during replay on ' + id);
    result.id = 'Blank ' + p.index;

    blanks.set(p.index, result);
  }
  const remainders = sheet.free.map((r, i) => {
    const j = available.findIndex((other) => match(r, other));
    const piece = available[j];
    if (!piece) throw Error('Missing offcut on ' + id);
    available.splice(j, 1);
    piece.id = id + '-R' + (i + 1);
    return piece;
  });
  if (available.length) throw Error('Unexpected leftover on ' + id);
  return { id, blanks, cuts, remainders };
}

export function shortKerfs(cuts: Cut[], kerf: number) {
  return cuts.filter((c) => {
    if (c.loss >= kerf) return false;
    if (c.trim) return !close(c.loss, kerf);
    // Compare at source precision. Subtracting nearly equal spans first
    // loses precision when the remaining strip is exactly the blade width.
    const span = c.from === 'left' || c.from === 'right' ? c.source.w : c.source.h;
    return !close(span, c.size + kerf);
  });
}
