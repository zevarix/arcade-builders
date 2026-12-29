import type { Blank } from './construction-stock.mjs';
import { close as same, replay, shortKerfs } from './blank-replay.mjs';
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
  material?: string;
  thickness: number;
  parts: Part[];
  free: Rect[];
  remaining: number;
}
interface Sized {
  rotate: boolean;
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
  avoidShort = false,
) {
  const { kerf } = stock;
  function narrow(a: number, b: number) {
    return !same(a, b) && a < b + kerf && !same(a, b + kerf);
  }
  const sheets: Sheet[] = [];
  for (const { w, h, index, name, rotate } of parts) {
    const choices = [{ w, h, turned: false }];
    if (rotate && w !== h) choices.push({ w: h, h: w, turned: true });
    if (turnFirst) choices.reverse();
    const fresh: Sheet = { thickness, parts: [], free: [usable], remaining: area(usable) };
    const candidate = [...sheets, fresh]
      .flatMap((sheet) =>
        sheet.free.flatMap((rect) =>
          choices
            .filter((p) => fits(p, rect))
            .map((part) => ({
              sheet,
              rect,
              part,
              penalty: avoidShort && (narrow(rect.w, part.w) || narrow(rect.h, part.h)) ? 1 : 0,
            })),
        ),
      )
      .sort(
        (a, b) =>
          a.penalty - b.penalty ||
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
  const short = sheets.reduce(
    (n, s, i) => n + shortKerfs(replay(s, i + 1, stock).cuts, kerf).length,
    0,
  );
  return { sheets, largest, remaining, short };
}

export interface Finding {
  name: string;
  reason: string;
}
type Trial = ReturnType<typeof arrange>;
interface Group {
  material: string;
  thickness: number;
  parts: Sized[];
}
function compare(a: Trial, b: Trial) {
  return (
    a.short - b.short ||
    a.sheets.length - b.sheets.length ||
    b.largest - a.largest ||
    b.remaining - a.remaining
  );
}
function optimize(parts: Sized[], thickness: number, usable: Rect, stock: Stock) {
  const trials: Trial[] = [];
  const scores: ((p: Sized) => number)[] = [
    area,
    (p) => Math.max(p.w, p.h),
    (p) => p.w,
    (p) => p.h,
  ];
  const turns = parts.some((p) => p.rotate) ? [false, true] : [false];
  // Evaluate the area-first baseline and every split with the same replay as
  // the printed saw instructions. If necessary try leaving a too-narrow
  // remnant unused and taking the part from a different section or sheet,
  // even when another valid trial uses more sheets than the minimum.
  for (const avoidShort of [false, true]) {
    for (const score of scores) {
      const order = [...parts].sort((a, b) => score(b) - score(a));
      for (const split of splits)
        for (const turn of turns)
          trials.push(arrange(order, thickness, usable, stock, split, turn, avoidShort));
    }
    const minimum = Math.min(...trials.map((t) => t.sheets.length));
    if (
      trials.some((t) => !t.short && t.sheets.length === minimum) ||
      (stock.edge > 0 && stock.edge < stock.kerf)
    )
      break;
  }
  const [first] = trials;
  const [winner] = trials.sort(compare);
  if (!first || !winner) throw Error('Missing layout trial.');
  return { first, winner };
}

export function layOutBlanks(rows: Blank[], stock: Stock) {
  const { width, length, edge, kerf, cross } = stock;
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
  const excluded: Finding[] = [],
    resolved: Finding[] = [];
  const usable = { x: edge, y: edge, w: width - 2 * edge, h: length - 2 * edge };
  const groups: Group[] = [];
  const sorted = rows
    .map((r, i) => ({ ...r, index: i + 1 }))
    .sort((a, b) => (b.width ?? 0) * (b.span ?? 0) - (a.width ?? 0) * (a.span ?? 0));
  // Keep all blockers visible, even when stock thickness or a joint is unknown.
  for (const {
    label: name,
    width: w,
    span: h,
    thickness: known,
    index,
    key,
    material = '',
    external,
    grain,
    disposition,
    explanation,
  } of sorted) {
    if (disposition === 'resolved') {
      resolved.push({ name, reason: explanation ?? 'Separate part' });
      continue;
    }
    if (external) {
      excluded.push({ name, reason: explanation ?? 'Specify the separate part' });
      continue;
    }
    const reasons = [];
    if (disposition === 'unresolved') reasons.push(explanation ?? 'Unresolved part');
    const thickness = key === 'left' || key === 'right' ? known : (known ?? cross);
    const rotate = grain === undefined ? stock.rotate : grain === 'free';
    if (!thickness || !(Number.isFinite(thickness) && thickness > 0))
      reasons.push('Supply stock thickness');
    if (!w || !h || ![w, h].every((n) => Number.isFinite(n) && n > 0))
      reasons.push('Check span and width');
    else if (!fits({ w, h }, usable)) {
      if (!fits({ w: h, h: w }, usable)) reasons.push('Too large in either orientation');
      else if (!rotate) reasons.push('Too large with grain locked');
    }
    if (reasons.length || !w || !h || !thickness) {
      excluded.push({ name, reason: reasons.join(' · ') });
      continue;
    }
    let group = groups.find((g) => g.material === material && same(g.thickness, thickness));
    if (!group) {
      group = { material, thickness, parts: [] };
      groups.push(group);
    }
    group.parts.push({ name, w, h, index, rotate });
  }
  let baseline = 0,
    shortCuts = 0,
    baselineShort = 0;
  for (const { parts, thickness, material } of groups) {
    const { first, winner } = optimize(parts, thickness, usable, stock);
    baseline += first.sheets.length;
    baselineShort += first.short;
    shortCuts += winner.short;
    if (material) for (const sheet of winner.sheets) sheet.material = material;
    sheets.push(...winner.sheets);
  }
  return { sheets, excluded, resolved, stock, baseline, shortCuts, baselineShort, rows };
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
  'Only placed blanks count toward sheets. Check excluded panels, separate items, framing, grain and joints before buying. Unallocated area excludes margins and modeled kerf. Separate offcuts may be too small to use.';
export function parts(sheet: Sheet, unit: Unit) {
  const m = measurements(unit).length;
  return sheet.parts.map((p) => [
    p.index + ' · ' + p.name + (p.turned ? ' (90°)' : ' (0°)'),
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
    (sheet.material ? sheet.material + ' · ' : '') +
    sheet.parts.length +
    (sheet.parts.length === 1 ? ' blank · ' : ' blanks · ') +
    m.area(sheet.remaining) +
    ' unallocated'
  );
}
export function layoutSummary({ sheets, excluded, resolved }: Layout) {
  const placed = sheets.reduce((n, sheet) => n + sheet.parts.length, 0);
  const total = placed + excluded.length;
  if (!total) return 'No sheet blanks required · ' + resolved.length + ' accounted for separately';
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
    (sheets.length === 1 ? ' sheet' : ' sheets') +
    (resolved.length ? ' · ' + resolved.length + ' accounted for separately' : '')
  );
}
export function comparison(layout: Layout) {
  const saved = layout.baseline - layout.sheets.length;
  if (!layout.baseline)
    return layout.excluded.length
      ? 'No blanks could be placed.'
      : 'No sheet stock in this selection.';
  const sheetChange =
    saved > 0
      ? saved + (saved === 1 ? ' sheet saved.' : ' sheets saved.')
      : saved < 0
        ? -saved +
          (saved === -1 ? ' extra sheet' : ' extra sheets') +
          ' to reduce cuts with insufficient kerf.'
        : 'Same sheet count.';
  return (
    'Area-first layout · ' +
    layout.baseline +
    (layout.baseline === 1 ? ' sheet. ' : ' sheets. ') +
    sheetChange +
    (layout.baselineShort || layout.shortCuts
      ? ' Cuts with less than a full kerf · ' +
        layout.baselineShort +
        ' → ' +
        layout.shortCuts +
        '.'
      : '')
  );
}
export function grainNote({ stock, rows }: Layout) {
  const policy = stock.rotate ? '90° turns allowed' : 'Grain locked';
  return rows.some((r) => r.grain !== undefined)
    ? 'Default · ' + policy + '. Individual grain settings take priority.'
    : policy;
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
export function layoutPage(
  layout: Layout,
  unit: Unit,
  name: string,
  digest: string,
  provenance = '',
) {
  const { sheets, stock: s, excluded } = layout;
  const m = measurements(unit).length;
  return documentHtml(
    'cabinet',
    name + ' · Sheet layout',
    digest,
    unit,
    (provenance ? paragraph(provenance) : '') +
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
          grainNote(layout) +
          ' · fallback cross-panel stock ' +
          m(s.cross) +
          '. Each row is one blank. Read width across and length down from the upper left of the full sheet. Positions are layout coordinates.',
      ) +
      table(
        'Excluded from the count',
        ['Blank', 'Reason'],
        excluded.map((v) => [v.name, v.reason]),
      ) +
      table(
        'Accounted for separately',
        ['Item', 'Decision'],
        // Freeform supplier and opening notes belong in private records.
        layout.resolved.map((v) => [v.name, v.reason.split(' · ')[0] ?? 'Separate']),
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
