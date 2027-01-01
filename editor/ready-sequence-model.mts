import { availableSizes, sizeText } from './blank-sizes.mjs';
import { replay, shortKerfs, type Rect, type Piece } from './blank-replay.mjs';
import {
  grainNote,
  diagram,
  heading,
  yieldNote,
  layoutSummary,
  type Layout,
} from './blank-layout.mjs';
import {
  escapeText,
  measurements,
  paragraph,
  section,
  table,
  type Unit,
} from './plan-document.mjs';

export interface ReadyLabel {
  id: string;
  name: string;
  width: number | null;
  span: number | null;
  thickness: number | null;
  face: string;
  step: string;
  status: string;
  sheet?: boolean;
}

export const cutSequence = (layout: Layout) =>
  layout.sheets.map((s, i) => replay(s, i + 1, layout.stock));

export function sequenceHolds(layout: Layout): string[] {
  const holds: string[] = [];
  if (!layout.sheets.length && layout.excluded.length)
    holds.push('No sheet blanks placed. Check panel sizes and stock.');
  if (layout.sheets.length && !layout.stock.kerf)
    holds.push('Zero kerf is a layout study. Enter the measured saw kerf before cutting.');
  for (const sheet of cutSequence(layout)) {
    const short = shortKerfs(sheet.cuts, layout.stock.kerf);
    if (short.length)
      holds.push(
        sheet.id +
          ' · Less than one full kerf beyond the line on cut ' +
          short.map((c) => c.number).join(', ') +
          '. Review the edge and trimming method.',
      );
  }
  return holds;
}

const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;
export const sequenceNote =
  'Read the sheet from its upper left. Keep each section in the same orientation. Measure from the named edge of that section. The kerf falls beyond the retained dimension. K marks a retained section, B a second section for later cuts and R a possible offcut. Review the bench report and verify stock, grain, tool access and work support before cutting.';
export const labelNote =
  'Mark the inside face and reference edges before shaping. Dimensions follow the part in its design orientation. A 90° turn applies only to the sheet. Keep each label with its matching workshop revision.';

export function sequenceReport(
  layout: Layout,
  unit: Unit,
  labels: ReadyLabel[],
  review: string[] = [],
) {
  const m = measurements(unit).length;
  const dimensions = (r: Rect) => m(r.w) + ' × ' + m(r.h);
  const pieces: string[][] = [];
  const remnants: string[][] = [];
  const sheets = cutSequence(layout).map(({ cuts, blanks, remainders, id }, i) => {
    const sheet = layout.sheets[i];
    if (!sheet) throw Error('Missing stock sheet.');
    const stock =
      (sheet.size ? sizeText(sheet.size, unit) + ' · ' : '') +
      m(sheet.thickness) +
      ' thick' +
      (sheet.material ? ' · ' + sheet.material : '');
    const release = (r: Piece) => id + (r.cut ? ' · Cut ' + r.cut : ' · Whole sheet');
    for (const p of sheet.parts) {
      const label = labels[p.index - 1],
        piece = blanks.get(p.index);
      if (!label || !piece) throw Error('Missing blank label.');
      piece.id = p.index + ' · ' + label.id;
      pieces.push([
        piece.id + ' · ' + label.name,
        dimensions(p.turned ? { ...p, w: p.h, h: p.w } : p) + ' · ' + stock,
        release(piece) + (p.turned ? ' · 90° on sheet' : ' · 0° on sheet'),
        label.face + ' · Mark inside',
        label.step + ' · ' + label.status,
      ]);
    }
    for (const r of remainders)
      remnants.push([
        r.id + ' · Offcut',
        dimensions(r) + ' · ' + stock,
        release(r),
        'Left ' + m(r.x) + ' · Top ' + m(r.y),
        'Check dimensions and grain before reuse',
      ]);
    const identify = (piece: Piece) => piece.id + ' · ' + dimensions(piece);
    const steps = cuts.map((c) => {
      const target = labels[c.index - 1];
      const mark = c.trim ? 'Margin trim' : target?.id + ' · ' + target?.name;
      const from = 'From ' + c.from + ' ' + m(c.size) + ' · kerf to ' + opposite[c.from];
      const other = c.other
        ? c.trim
          ? 'Margin scrap · ' + dimensions(c.other)
          : identify(c.other)
        : 'No remainder';
      return {
        cut: c,
        title: id + ' · Cut ' + c.number + ' · ' + mark,
        row: [identify(c.source), from, identify(c.keep), other],
      };
    });
    return {
      title: id + ' · ' + heading(sheet, unit, i),
      yield: yieldNote(sheet, layout.stock, unit),
      svg: diagram(sheet, layout.stock, i + 1),
      steps,
      blanks: sheet.parts.map((p) => [
        String(p.index),
        labels[p.index - 1]?.id ?? '',
        (labels[p.index - 1]?.name ?? p.name) + (p.turned ? ' · 90°' : ' · 0°'),
        dimensions(p),
      ]),
      remainders: remainders.map((r) => [
        r.id,
        dimensions(r),
        'Left ' + m(r.x) + ' · Top ' + m(r.y),
      ]),
    };
  });
  for (const label of labels) {
    if (
      label.sheet !== false ||
      !label.width ||
      !label.span ||
      (!label.thickness && !label.status.startsWith('Purchased')) ||
      /\b(?:hold|held|replaced)\b/i.test(label.status)
    )
      continue;
    pieces.push([
      label.id + ' · ' + label.name,
      m(label.width) +
        ' × ' +
        m(label.span) +
        (label.thickness ? ' · ' + m(label.thickness) + ' thick' : ''),
      'Separate stock',
      label.face + ' · Mark inside',
      label.step + ' · ' + label.status,
    ]);
  }
  const s = layout.stock;
  return {
    pieces,
    remnants,
    sheets,
    planning:
      review.length > 0 || layout.excluded.length > 0 || !!layout.shortCuts || !layout.stock.kerf,
    holds: [
      ...new Set([
        ...review,
        ...sequenceHolds(layout),
        ...layout.excluded.map((e) => e.name + ' · ' + e.reason),
      ]),
    ],
    settings:
      layoutSummary(layout) +
      ' · ' +
      availableSizes(s, unit) +
      ' stock · ' +
      m(s.edge) +
      ' margin per edge · kerf ' +
      m(s.kerf) +
      ' · ' +
      grainNote(layout),
  };
}
export type Report = ReturnType<typeof sequenceReport>;

export const sequenceStyle = `
*{box-sizing:border-box}
body{color:#162c38;background:white;margin:auto;padding:1rem;max-width:58rem;font:15px/1.4 system-ui,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
h1{font-size:1.45rem;border-top:4px solid #006659;padding-top:.4rem}h2{font-size:1.14rem}
svg{display:block;width:100%;max-height:17rem}
table{border-collapse:collapse;width:100%;table-layout:fixed;margin:1rem 0;font-size:.9em}
th,td,caption{text-align:left;vertical-align:top;padding:.25rem;border-bottom:1px solid #78939b}
caption{font-weight:bold;color:#0c554d}
aside{border-left:4px solid #955000;padding:.4rem;margin:.6rem 0}
article{break-inside:avoid;display:inline-block;width:49%;vertical-align:top;padding:.7rem;border:1px dashed #49616c}
article strong,article span{display:block}
article strong{font-size:1.08em;color:#0c554d}
@media screen and (max-width:500px){article{width:100%}table{font-size:.8em}}
@media print{@page{margin:12mm}body{font-size:10pt;padding:0}section+section{break-before:page}h1,h2,caption{break-after:avoid}tr{break-inside:avoid}svg{max-height:66mm}}
`;

export function sequenceBody(report: Report, digest: string, tags = false) {
  const title = tags ? 'Part labels' : 'Cut sequence';
  const revision = escapeText(digest.slice(0, 12));
  const flag = report.planning ? 'Planning copy · ' : '';
  const cards = (items: string[][]) =>
    items
      .map(
        ([first, ...rest]) =>
          '<article><strong>' +
          escapeText(first ?? '') +
          '</strong>' +
          rest.map((v) => '<span>' + escapeText(v) + '</span>').join('') +
          '<small>' +
          flag +
          'Workshop · ' +
          revision +
          '</small></article>',
      )
      .join('');
  const body = tags
    ? section('Parts · ' + report.pieces.length) +
      cards(report.pieces) +
      (report.remnants.length ? section('Possible offcuts') + cards(report.remnants) : '')
    : report.sheets
        .map(
          (s) =>
            '<section>' +
            section(flag + s.title + ' · ' + revision) +
            paragraph(s.yield) +
            s.svg +
            table('Blank key', ['No.', 'ID', 'Part', 'On sheet'], s.blanks) +
            (s.steps.length
              ? table(
                  'Cut in order',
                  ['Cut', 'Source', 'Retain', 'Keep', 'Other'],
                  s.steps.map((step) => [step.title, ...step.row]),
                )
              : paragraph('No split. Use the full blank.')) +
            table('Possible offcuts', ['ID', 'Width × length', 'Sheet origin'], s.remainders) +
            '</section>',
        )
        .join('');
  return (
    '<h1>' +
    title +
    ' · ' +
    revision +
    '</h1>' +
    paragraph(report.settings) +
    paragraph(tags ? labelNote : sequenceNote) +
    (report.holds.length
      ? '<aside><strong>' +
        flag +
        'Review before cutting</strong>' +
        report.holds.map(paragraph).join('') +
        '</aside>'
      : '') +
    body +
    paragraph('Workshop revision · ' + digest)
  );
}
export function sequencePage(report: Report, digest: string, tags = false) {
  const title = tags ? 'Part labels' : 'Cut sequence';
  const revision = escapeText(digest.slice(0, 12));
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    title +
    ' · ' +
    revision +
    '</title><style>' +
    sequenceStyle +
    '</style></head><body><main>' +
    sequenceBody(report, digest, tags) +
    '</main></body></html>'
  );
}
