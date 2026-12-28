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
  verticalFirst: boolean;
}
export interface Sheet {
  thickness: number;
  parts: Part[];
  free: Rect[];
  remaining: number;
}
// Allow conversion roundoff at shared thicknesses and exact saw boundaries.
const same = (a: number, b: number) =>
  Math.abs(a - b) <= 16 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
interface Sized {
  w: number;
  h: number;
  name: string;
  index: number;
}
const splits = ['larger', 'vertical', 'horizontal', 'smaller'] as const;
const area = (v: { w: number; h: number }) => v.w * v.h;
const fits = (p: { w: number; h: number }, r: Rect) =>
  (p.w <= r.w || same(p.w, r.w)) && (p.h <= r.h || same(p.h, r.h));

function arrange(
  parts: Sized[],
  thickness: number,
  usable: Rect,
  stock: Stock,
  split: (typeof splits)[number],
  turnFirst: boolean,
) {
  const { rotate, kerf } = stock;
  const sheets: Sheet[] = [];
  for (const { w, h, index, name } of parts) {
    const choices = [{ w, h, turned: false }];
    if (rotate && w !== h) choices.push({ w: h, h: w, turned: true });
    if (turnFirst) choices.reverse();
    const fresh: Sheet = { thickness, parts: [], free: [usable], remaining: area(usable) };
    const candidate = [...sheets, fresh]
      .flatMap((sheet) =>
        sheet.free.flatMap((rect) =>
          choices.filter((p) => fits(p, rect)).map((part) => ({ sheet, rect, part })),
        ),
      )
      .sort(
        (a, b) =>
          area(a.rect) - area(b.rect) ||
          Math.min(a.rect.w - a.part.w, a.rect.h - a.part.h) -
            Math.min(b.rect.w - b.part.w, b.rect.h - b.part.h),
      )[0];
    if (!candidate) throw Error('The blank no longer fits a fresh sheet.');
    const { sheet, rect, part } = candidate;
    if (sheet === fresh) sheets.push(sheet);
    const { x, y } = rect;
    const right = rect.w - part.w - kerf,
      below = rect.h - part.h - kerf;
    // Every split leaves two disjoint rectangles. In the baseline the larger
    // leftover dimension gets the uninterrupted strip.
    const vertical =
      split === 'vertical' ||
      (split === 'larger' && right > below) ||
      (split === 'smaller' && right <= below);
    sheet.parts.push({ ...part, x, y, name, index, verticalFirst: vertical });
    const rest = [
      { x: x + part.w + kerf, y, w: right, h: vertical ? rect.h : part.h },
      { x, y: y + part.h + kerf, w: vertical ? part.w : rect.w, h: below },
    ];
    sheet.free.splice(
      sheet.free.indexOf(rect),
      1,
      ...rest.filter((r) => r.w > 0 && r.h > 0 && !same(r.x + r.w, r.x) && !same(r.y + r.h, r.y)),
    );
    sheet.remaining = sheet.free.reduce((sum, r) => sum + area(r), 0);
  }
  const largest = Math.max(0, ...sheets.flatMap((sheet) => sheet.free.map(area)));
  const remaining = sheets.reduce((sum, s) => sum + s.remaining, 0);
  return { sheets, largest, remaining };
}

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
  const groups: { thickness: number; parts: Sized[] }[] = [];
  const sorted = rows
    .map((r, i) => ({ ...r, index: i + 1 }))
    .sort((a, b) => (b.width ?? 0) * (b.span ?? 0) - (a.width ?? 0) * (a.span ?? 0));
  // Decide eligibility once. Every packing trial must include exactly the same parts.
  for (const { label: name, width: w, span: h, thickness: known, index, key } of sorted) {
    const thickness = key === 'left' || key === 'right' ? known : (known ?? cross);
    if (!w || !h || !thickness || ![w, h, thickness].every((n) => Number.isFinite(n) && n > 0)) {
      excluded.push({ name, reason: !w || !h ? 'Check span and width' : 'Supply stock thickness' });
      continue;
    }
    const turnedFits = fits({ w: h, h: w }, usable);
    if (!fits({ w, h }, usable) && !(rotate && turnedFits)) {
      excluded.push({
        name,
        reason: turnedFits ? 'Too large with grain locked' : 'Too large in either orientation',
      });
      continue;
    }
    let group = groups.find((g) => same(g.thickness, thickness));
    if (!group) {
      group = { thickness, parts: [] };
      groups.push(group);
    }
    group.parts.push({ name, w, h, index });
  }
  let baseline = 0;
  for (const { parts, thickness } of groups) {
    let best = arrange(parts, thickness, usable, stock, 'larger', false);
    baseline += best.sheets.length;
    const scores: ((p: Sized) => number)[] = [
      area,
      (p) => Math.max(p.w, p.h),
      (p) => p.w,
      (p) => p.h,
    ];
    for (const score of scores) {
      const order = [...parts].sort((a, b) => score(b) - score(a));
      for (const split of splits)
        for (const turn of rotate ? [false, true] : [false]) {
          if (score === area && split === 'larger' && !turn) continue;
          const plan = arrange(order, thickness, usable, stock, split, turn);
          if (
            plan.sheets.length < best.sheets.length ||
            (plan.sheets.length === best.sheets.length &&
              (plan.largest > best.largest ||
                (plan.largest === best.largest && plan.remaining > best.remaining)))
          )
            best = plan;
        }
    }
    sheets.push(...best.sheets);
  }
  return { sheets, excluded, stock, baseline };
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
    sheet.free
      .map(
        (r, i) =>
          rect(r.x, r.y, r.w, r.h, '#eff3f4') +
          '<text fill="#28465a" font-family="sans-serif" text-anchor="middle" dominant-baseline="central" x="' +
          (r.x + r.w / 2) +
          '" y="' +
          (r.y + r.h / 2) +
          '" font-size="' +
          Math.min(side / 30, r.w / 3, r.h / 2) +
          '">R' +
          (i + 1) +
          '</text>',
      )
      .join('') +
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
    (sheet.parts.length === 1 ? ' blank · ' : ' blanks · ') +
    m.area(sheet.remaining) +
    ' unallocated'
  );
}
export function layoutSummary({ sheets, excluded }: Layout) {
  const placed = sheets.reduce((n, sheet) => n + sheet.parts.length, 0);
  const total = placed + excluded.length;
  const scope = !placed ? 'No layout' : excluded.length ? 'Partial layout' : 'All blanks placed';
  return (
    scope +
    ' · ' +
    placed +
    ' of ' +
    total +
    (total === 1 ? ' blank placed' : ' blanks placed') +
    ' · ' +
    excluded.length +
    ' excluded · ' +
    sheets.length +
    (sheets.length === 1 ? ' sheet' : ' sheets')
  );
}
export function comparison(layout: Layout) {
  const saved = layout.baseline - layout.sheets.length;
  if (!layout.baseline) return 'No blanks could be placed.';
  return (
    'Area-first layout · ' +
    layout.baseline +
    (layout.baseline === 1 ? ' sheet. ' : ' sheets. ') +
    (saved
      ? saved + (saved === 1 ? ' sheet saved' : ' sheets saved') + ' across all thickness groups.'
      : 'No layout tried used fewer sheets.')
  );
}
export function yieldNote(sheet: Sheet, s: Stock, unit: Unit) {
  const m = measurements(unit);
  const gross = s.width * s.length;
  const usable = (s.width - 2 * s.edge) * (s.length - 2 * s.edge);
  const used = sheet.parts.reduce((sum, p) => sum + area(p), 0);
  const accounted = used + sheet.remaining;
  return (
    'Blank yield ' +
    Math.min(100, (100 * used) / gross).toFixed(1) +
    '% of the full sheet · blanks ' +
    m.area(used) +
    ' · margins ' +
    m.area(gross - usable) +
    ' · kerf ' +
    m.area(same(usable, accounted) ? 0 : Math.max(0, usable - accounted))
  );
}
export function offcuts(sheet: Sheet, unit: Unit) {
  const m = measurements(unit).length;
  return sheet.free.map((r, i) => [
    'R' + (i + 1),
    m(r.w) + ' × ' + m(r.h),
    m(r.x) + ' / ' + m(r.y),
  ]);
}
export function layoutPage(layout: Layout, unit: Unit, name: string, digest: string) {
  const { sheets, stock: s, excluded } = layout;
  const m = measurements(unit).length;
  return documentHtml(
    'cabinet',
    name + ' · Sheet layout',
    digest,
    unit,
    paragraph(layoutSummary(layout)) +
      paragraph(caution) +
      paragraph(comparison(layout)) +
      paragraph(
        sheets.length +
          (sheets.length === 1 ? ' sheet · ' : ' sheets · ') +
          m(s.width) +
          ' × ' +
          m(s.length) +
          ' · margin each edge ' +
          m(s.edge) +
          ' · kerf ' +
          m(s.kerf) +
          ' · ' +
          (s.rotate ? '90° turns allowed' : 'Grain locked') +
          ' · fallback cross-panel stock ' +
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
            paragraph(yieldNote(sheet, s, unit)) +
            diagram(sheet, s, i + 1) +
            table(
              'Blank schedule',
              ['One each', 'Width × length', 'Left / top'],
              parts(sheet, unit),
            ) +
            table(
              'Possible offcuts',
              ['ID', 'Width × length', 'Left / top'],
              offcuts(sheet, unit),
            ) +
            '</article>',
        )
        .join(''),
    false,
    'article svg{width:100%;height:18rem} @media print{article{break-before:page}article svg{height:32vh}tr{break-inside:avoid}}',
  );
}
