import type { stockSchedule } from './sheet-plan.mjs';
import {
  documentHtml,
  measurements,
  paragraph,
  section,
  table,
  type Unit,
} from './plan-document.mjs';

export interface Stock {
  width: number;
  length: number;
  edge: number;
  kerf: number;
  cross: number | null;
  rotate: boolean;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Part extends Rect {
  name: string;
  index: number;
  turned: boolean;
}
interface Sheet {
  thickness: number;
  parts: Part[];
  free: Rect[];
  remaining: number;
}
// Allow conversion roundoff at shared thicknesses and exact saw boundaries.
const same = (a: number, b: number) =>
  Math.abs(a - b) <= 16 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
export function layOutBlanks(rows: ReturnType<typeof stockSchedule>, stock: Stock) {
  const { width, length, edge, kerf, cross, rotate } = stock;
  const valid = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1000;
  if (
    ![width, length, edge, kerf].every(valid) ||
    2 * edge >= Math.min(width, length) ||
    (cross !== null && (!valid(cross) || !cross))
  )
    throw Error(
      'Check dimensions. Use up to 1000 inches per field and leave usable stock inside the margins.',
    );
  const sheets: Sheet[] = [];
  const excluded: { name: string; reason: string }[] = [];
  const usable = { x: edge, y: edge, w: width - 2 * edge, h: length - 2 * edge };
  const area = (v: Rect) => v.w * v.h;
  const sorted = rows
    .map((r, i) => ({ ...r, index: i + 1 }))
    .sort((a, b) => (b.width ?? 0) * (b.span ?? 0) - (a.width ?? 0) * (a.span ?? 0));
  for (const { label: name, width: w, span: h, thickness: known, index, key } of sorted) {
    const thickness = key === 'left' || key === 'right' ? known : (known ?? cross);
    if (!w || !h || !thickness || ![w, h, thickness].every((n) => Number.isFinite(n) && n > 0)) {
      excluded.push({ name, reason: !w || !h ? 'Check span and width' : 'Supply stock thickness' });
      continue;
    }
    // Split the tightest free rectangle into two nonoverlapping offcuts.
    // Keep the longer remnant intact. Only interior cuts consume kerf.
    const choices = [{ w, h, turned: false }];
    if (rotate && w !== h) choices.push({ w: h, h: w, turned: true });
    const fresh: Sheet = { thickness, parts: [], free: [usable], remaining: area(usable) };
    const candidate = [...sheets.filter((s) => same(s.thickness, thickness)), fresh]
      .flatMap((sheet) =>
        sheet.free.flatMap((rect) =>
          choices
            .filter(
              (p) => (p.w <= rect.w || same(p.w, rect.w)) && (p.h <= rect.h || same(p.h, rect.h)),
            )
            .map((part) => ({ sheet, rect, part })),
        ),
      )
      .sort(
        (a, b) =>
          area(a.rect) - area(b.rect) ||
          Math.min(a.rect.w - a.part.w, a.rect.h - a.part.h) -
            Math.min(b.rect.w - b.part.w, b.rect.h - b.part.h),
      )[0];
    if (!candidate) {
      excluded.push({
        name,
        reason: rotate ? 'Too large in either orientation' : 'Too large with grain locked',
      });
      continue;
    }
    const { rect, sheet, part } = candidate;
    if (sheet === fresh) sheets.push(sheet);
    const { x, y } = rect;
    sheet.parts.push({ ...part, x, y, name, index });
    const right = rect.w - part.w - kerf,
      below = rect.h - part.h - kerf;
    const rest = [
      { x: x + part.w + kerf, y, w: right, h: right > below ? rect.h : part.h },
      { x, y: y + part.h + kerf, w: right > below ? part.w : rect.w, h: below },
    ];
    sheet.free.splice(sheet.free.indexOf(rect), 1, ...rest.filter((r) => r.w > 0 && r.h > 0));
    sheet.remaining = sheet.free.reduce((sum, r) => sum + area(r), 0);
  }
  return { sheets, excluded, stock };
}
export type Layout = ReturnType<typeof layOutBlanks>;
export function diagram(sheet: Sheet, s: Stock, num: number) {
  const side = Math.max(s.width, s.length);
  const stroke = side / 430;
  const rect = (x: number, y: number, w: number, h: number, fill: string) =>
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" stroke="#245460" stroke-width="' +
    Math.min(stroke, w / 10, h / 10) +
    '" fill="' +
    fill +
    '"/>';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    s.width +
    ' ' +
    s.length +
    '" role="img" aria-label="Sheet ' +
    num +
    ' numbered blanks. Positions and sizes follow.">' +
    rect(0, 0, s.width, s.length, '#d6dce0') +
    rect(s.edge, s.edge, s.width - 2 * s.edge, s.length - 2 * s.edge, 'white') +
    sheet.parts
      .map(
        (p) =>
          rect(p.x, p.y, p.w, p.h, p.turned ? '#ffdcae' : '#b4e4dc') +
          '<text x="' +
          (p.x + p.w / 2) +
          '" y="' +
          (p.y + p.h / 2) +
          '" fill="#133c49" font-family="sans-serif" text-anchor="middle" dominant-baseline="central" font-size="' +
          Math.min(side / 23, p.w / 2, p.h / 2) +
          '">' +
          p.index +
          '</text>',
      )
      .join('') +
    '</svg>'
  );
}
export const caution =
  'Shell bounding blanks only. Plan controllers, covers and signs separately. Check grain, material, joints, openings and actual cuts before buying. Unallocated area excludes margins and modeled kerf. Separate offcuts may be too small to use.';
export function parts(sheet: Sheet, unit: Unit) {
  const m = measurements(unit).length;
  return sheet.parts.map((p) => [
    p.index + ' · ' + p.name + (p.turned ? ' (90°)' : ''),
    m(p.w) + ' × ' + m(p.h),
    m(p.x) + ' / ' + m(p.y),
  ]);
}
export function heading(sheet: Sheet, unit: Unit, i: number) {
  const m = measurements(unit);
  return (
    'Sheet ' +
    (i + 1) +
    ' · ' +
    m.length(sheet.thickness) +
    ' stock · ' +
    sheet.parts.length +
    ' blanks · ' +
    m.area(sheet.remaining) +
    ' unallocated'
  );
}
export function layoutPage(layout: Layout, unit: Unit, name: string, digest: string) {
  const { sheets, stock: s, excluded } = layout;
  const m = measurements(unit).length;
  return documentHtml(
    'cabinet',
    name + ' · Sheet layout',
    digest,
    unit,
    paragraph(caution) +
      paragraph(
        sheets.length +
          ' sheets · ' +
          m(s.width) +
          ' × ' +
          m(s.length) +
          ' · margin each edge ' +
          m(s.edge) +
          ' · kerf ' +
          m(s.kerf) +
          ' · ' +
          (s.rotate ? '90° turns allowed' : 'Grain locked') +
          ' · cross panels ' +
          m(s.cross) +
          '. Each row is one blank. Read width across and length down from the upper left of the full sheet. Positions are layout coordinates.',
      ) +
      table(
        'Excluded from the count',
        ['Blank', 'Reason'],
        excluded.map((v) => [v.name, v.reason]),
      ) +
      sheets
        .map(
          (sheet, i) =>
            '<article>' +
            section(heading(sheet, unit, i)) +
            diagram(sheet, s, i + 1) +
            table(
              'Blank schedule',
              ['One each', 'Width × length', 'Left / top'],
              parts(sheet, unit),
            ) +
            '</article>',
        )
        .join(''),
    false,
    'article svg{width:100%;height:18rem} @media print{article{break-before:page}article svg{height:32vh}tr{break-inside:avoid}}',
  );
}
