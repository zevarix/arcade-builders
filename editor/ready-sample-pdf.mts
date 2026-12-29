import type { PDFPage } from 'pdf-lib';
import type { Cabinet } from './cabinet-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { PRINT_PAPERS, POINTS_PER_INCH as pt } from './print-model.mjs';
import type { buildActualSizePdf } from './print-pdf.mjs';
import { samplePlans, sampleMeasures, type SamplePlan } from './ready-sample-model.mjs';
import type { Workshop } from './ready-record.mjs';

function profilePath(p: SamplePlan) {
  const w = p.width * pt,
    h = p.height * pt,
    r = p.radius * pt;
  if (!r) return 'M 0 0 H ' + w + ' V ' + h + ' H 0 Z';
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

// Actual-size geometry is independent of paper size and the section sketch.
// Nothing is tiled, scaled to fit or silently clipped.
export async function samplePdf(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  revision: string,
  lib: Parameters<typeof buildActualSizePdf>[1],
  id?: string,
) {
  const doc = await lib.PDFDocument.create();
  doc.setTitle('Scrap samples - private workshop');
  doc.setSubject(revision);
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(lib.PrintScaling.None);
  const regular = await doc.embedFont(lib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const paper = PRINT_PAPERS.find((p) => p.id === (unit === 'in' ? 'letter' : 'a4'));
  if (!paper) throw Error('Check paper size.');
  const width = paper.width * pt,
    height = paper.height * pt,
    right = width - 38,
    center = width / 2;
  const ink = lib.rgb(0.1, 0.1, 0.1),
    gray = lib.rgb(0.38, 0.38, 0.38);
  const m = measurements(unit).length;
  const plans = samplePlans(c, w, unit).filter((p) => id === undefined || p.id === id);
  if (id && !plans.length) throw Error('Select a sample from this revision.');
  // Bound packet generation for large custom projects. Every operation stays
  // downloadable individually, including those beyond the first batch.
  const batch = plans.slice(0, 64);
  let page: PDFPage;
  function text(value: string, x: number, y: number, size = 9, strong = false, max = right - x) {
    const font = strong ? bold : regular;
    let s = value.replaceAll('·', '-').replace(/[^ -~]/gu, '?');
    if (font.widthOfTextAtSize(s, size) > max) {
      while (s && font.widthOfTextAtSize(s + '...', size) > max) s = s.slice(0, -1);
      s += '...';
    }
    page.drawText(s, { x, y, font, size, color: ink });
  }
  function line(x: number, y: number, u: number, v: number, weight = 0.6, dashed = false) {
    page.drawLine({
      start: { x, y },
      end: { x: u, y: v },
      color: gray,
      thickness: weight,
      ...(dashed ? { dashArray: [6, 3, 1, 3] } : {}),
    });
  }
  function frame(x: number, y: number, w: number, h: number) {
    page.drawRectangle({ x, y, width: w, height: h, borderColor: ink, borderWidth: 0.8 });
  }
  function hatch(x: number, y: number, w: number, h: number) {
    if (h <= 0) return;
    for (let i = 0; i < w + h; i += 5) {
      line(
        x + Math.max(i - h, 0),
        y + Math.max(h - i, 0),
        x + Math.min(i, w),
        y + Math.min(h, w + h - i),
        0.35,
      );
    }
    frame(x, y, w, h);
  }
  function section(p: SamplePlan) {
    text('B    SECTION THROUGH CENTER    /    SCHEMATIC', 38, 256, 8, true);
    if (p.thickness === null || !p.printable) {
      text('Section withheld. Check stock and feature dimensions.', 38, 220);
      return;
    }
    const stock = 34,
      x = 40,
      y = 195;
    if (p.profile === 'surface') {
      hatch(x, y, 174, stock);
      frame(x + 53, y + stock, 68, 15);
    } else {
      if (p.profile !== 'edge') hatch(x, y, 53, stock);
      const web = p.depth === null ? 0 : stock * (1 - p.depth / p.thickness);
      hatch(x + 53, y, 68, web);
      hatch(x + 121, y, 53, stock);
    }
    text('Working face up   /   Hatch = stock', x, 181, 8);
  }
  function plan(p: SamplePlan) {
    const u = p.width * pt,
      v = p.height * pt,
      x = center - u / 2,
      y = height - 336 + v / 2;
    const top = y + 17,
      left = x - 19;
    page.drawSvgPath(profilePath(p), { x, y, borderColor: ink, borderWidth: 1 });
    line(x - 10, y - v / 2, x + u + 10, y - v / 2, 0.45, true);
    line(center, y + 8, center, y - v - 8, 0.45, true);
    line(x, top, x + u, top);
    for (const a of [x, x + u]) {
      line(a, y + 3, a, top + 4);
      line(a - 3, top - 3, a + 3, top + 3, 1);
    }
    line(left, y, left, y - v);
    for (const b of [y, y - v]) {
      line(left - 4, b, x - 3, b);
      line(left - 3, b - 3, left + 3, b + 3, 1);
    }
    const caption = 'W   ' + m(p.width);
    text(caption, center - bold.widthOfTextAtSize(caption, 9) / 2, top + 8, 9, true);
    const h = 'H   ' + m(p.height);
    page.drawText(h, {
      x: left - 8,
      y: y - v / 2 - bold.widthOfTextAtSize(h, 9) / 2,
      rotate: lib.degrees(90),
      size: 9,
      font: bold,
      color: ink,
    });
  }
  for (let i = 0; i < Math.max(batch.length, 1); i++) {
    const p = batch[i];
    page = doc.addPage([width, height]);
    frame(38, height - 112, right - 126, 72);
    line(38, height - 87, right - 88, height - 87);
    text(
      'SCRAP TEST    /    ' + (p?.kind.toUpperCase() ?? 'CALIBRATION'),
      48,
      height - 58,
      13,
      true,
      250,
    );
    text(
      'SHEET   ' + (i + 1) + ' / ' + Math.max(batch.length, 1),
      right - 179,
      height - 58,
      9,
      true,
    );
    text((p?.id ?? '00') + '    ' + (p?.label ?? c.label), 48, height - 76, 10, true, right - 145);
    text(
      'REV   ' +
        revision.slice(0, 12) +
        '     /     ' +
        (unit === 'in' ? 'US LETTER' : 'A4') +
        '     /     ' +
        unit.toUpperCase() +
        '     /     ' +
        (p?.printable ? 'PLAN  1:1' : 'NO PATTERN'),
      48,
      height - 103,
      9,
      true,
    );
    frame(right - pt, height - 112, pt, pt);
    text('1 in', right - 45, height - 68, 10, true);
    text('25.4 mm', right - 54, height - 82, 9, true);
    text('CHECK X + Y', right - 60, height - 98, 7, true);
    text(
      'Print at 100% with scaling off. Measure both sides of the square. Stop if either axis differs.',
      38,
      height - 132,
      10,
      true,
    );
    if (!p) {
      text(
        'No sample geometry. Plan a joint, pocket or a measured opening first.',
        38,
        height - 180,
        12,
      );
      text('Layout symbols and unknown bores are omitted. Check Machining.', 38, height - 200, 10);
      continue;
    }
    text(
      'A    ISOLATED PROFILE    /    ' +
        (p.printable ? 'ACTUAL SIZE' : 'WITHHELD') +
        (p.holds.length ? '    /    HOLD - PAPER ONLY' : ''),
      38,
      height - 151,
      9,
      true,
    );
    if (p.printable) plan(p);
    else
      text('Check dimensions below. No reduction or clipping applied.', 55, height - 336, 12, true);
    line(38, 272, right, 272);
    section(p);
    text('C    DIMENSIONS    /    ' + unit.toUpperCase(), 270, 256, 8, true);
    for (const [j, value] of sampleMeasures(p, unit).entries()) {
      // Never abbreviate dimensions when multiple converted values share a row.
      const length = bold.widthOfTextAtSize(value.replaceAll('·', '-'), 1);
      text(value, 270, 237 - 14 * j, Math.min(9, (right - 271) / length), true);
    }
    text('Material    ' + p.stock, 270, 194);
    text('Part    ' + (p.hardware || 'See stock schedule'), 270, 181);
    line(38, 169, right, 169);
    text(p.instruction, 38, 152, 9, true);
    const issues = p.holds.length
      ? p.holds
      : ['Check actual hardware, tool access and clearance before testing.'];
    for (const [j, msg] of issues.slice(0, 4).entries())
      text((p.holds.length ? 'HOLD    ' : '') + msg, 38, 136 - j * 12);
    if (issues.length > 4)
      text('Review all ' + issues.length + ' holds in Workshop Ready.', 38, 88, 8, true);
    const last = w.samples?.filter((s) => s.id === p.id).at(-1);
    text(
      'Sample result    ' +
        (last
          ? last.revision === revision
            ? last.date + '   ' + last.outcome
            : 'Retest on this revision'
          : 'Unrecorded') +
        '    /    Full assembly unverified',
      38,
      70,
      9,
      true,
    );
    line(38, 58, right, 58);
    text(
      batch.length < plans.length
        ? 'First ' +
            batch.length +
            ' of ' +
            plans.length +
            ' profiles. Export remaining sheets individually in Scrap samples.'
        : 'Use matching scrap only. Verify locations separately. This sheet cannot qualify a full build or a drilling pattern.',
      38,
      43,
      8,
    );
  }
  return new Uint8Array(await doc.save());
}
