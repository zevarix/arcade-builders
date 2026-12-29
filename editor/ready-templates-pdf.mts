import type { PDFPage } from 'pdf-lib';
import type { buildActualSizePdf } from './print-pdf.mjs';
import {
  planTiles,
  FOOTER,
  GUTTER,
  POINTS_PER_INCH as pt,
  type PrintOptions,
} from './print-model.mjs';
import { dockNotes, strokes, type Template } from './ready-templates-model.mjs';
import { measurements } from './plan-document.mjs';

type Library = Parameters<typeof buildActualSizePdf>[1];
const ascii = (s: string) => s.replaceAll('·', '-').replace(/[^ -~]/gu, '?');

export async function templatePdf(
  view: Template,
  digest: string,
  opts: PrintOptions,
  lib: Library,
  proof = false,
) {
  const plan = planTiles(view.width, view.depth, opts);
  const doc = await lib.PDFDocument.create();
  doc.setTitle('Arcade Builders - ' + ascii(view.title) + ' - paper mockup');
  doc.setSubject(digest);
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(lib.PrintScaling.None);
  const font = await doc.embedFont(lib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const ink = lib.rgb(0.07, 0.12, 0.18);
  const gray = lib.rgb(0.35, 0.35, 0.35);
  const measure = measurements(opts.units).length;
  const W = plan.paperWidth * pt,
    H = plan.paperHeight * pt;
  const m = opts.margin * pt,
    g = GUTTER * pt,
    o = (opts.overlap * pt) / 2;
  const left = m + g,
    bottom = m + FOOTER * pt,
    cw = plan.contentWidth * pt,
    ch = plan.contentHeight * pt,
    right = left + cw,
    top = bottom + ch;
  function text(page: PDFPage, value: string, x: number, y: number, size = 8, strong = false) {
    const face = strong ? bold : font;
    let title = ascii(value);
    if (face.widthOfTextAtSize(title, size) > W - m - x) {
      while (title && face.widthOfTextAtSize(title + '...', size) > W - m - x)
        title = title.slice(0, -1);
      title += '...';
    }
    page.drawText(title, { x, y, size, font: face, color: ink });
  }
  // Pick a single label location per mark across all sheets. Dock travel
  // and installed envelopes often start at exactly the same corner.
  const labels: { x: number; y: number }[] = [];
  function marker(x: number, y: number, r: number, b: number) {
    const corners = [
      [x + 2 / pt, y + 8 / pt],
      [r - 14 / pt, b - 3 / pt],
      [r - 14 / pt, y + 8 / pt],
      [x + 2 / pt, b - 3 / pt],
    ] as const;
    for (const [u, v] of corners) {
      if (labels.some((l) => Math.abs(l.x - u) < 15 / pt && Math.abs(l.y - v) < 10 / pt)) continue;
      labels.push({ x: u, y: v });
      return { u, v };
    }
    return undefined;
  }
  const lines = view.traces.map((a, index) => {
    const xs = a.points.map(([x]) => x),
      ys = a.points.map(([, y]) => y);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      r = Math.max(...xs),
      b = Math.max(...ys);
    const style = strokes[a.role];
    const color = lib.rgb(
      parseInt(style.color.slice(1, 3), 16) / 255,
      parseInt(style.color.slice(3, 5), 16) / 255,
      parseInt(style.color.slice(5), 16) / 255,
    );
    const note = a.depth ? '  depth ' + measure(a.depth) : '';
    const description =
      index +
      1 +
      '  ' +
      style.name +
      '  ' +
      measure(r - x) +
      ' x ' +
      measure(b - y) +
      note +
      '  ' +
      a.label;
    return {
      a,
      index,
      x,
      y,
      r,
      b,
      color,
      dash: style.dash,
      description,
      // Keep the printed number clear of a drill center, even for tiny pilots.
      label: a.round ? marker(r, y, x, b) : marker(x, y, r, b),
    };
  });
  for (const tile of proof ? plan.tiles.slice(0, 1) : plan.tiles) {
    const page = doc.addPage([W, H]);
    const startX = view.x + tile.x,
      startY = view.y + tile.y;
    const X = (u: number) => left + (u - startX) * pt;
    const Y = (v: number) => top - (v - startY) * pt;
    page.pushOperators(
      lib.pushGraphicsState(),
      lib.rectangle(left, bottom, cw, ch),
      lib.clip(),
      lib.endPath(),
    );
    for (const { a, index, x, y, r, b, color, dash, label } of lines) {
      if (
        r < startX ||
        b < startY ||
        x > startX + plan.contentWidth ||
        y > startY + plan.contentHeight
      )
        continue;
      if (a.round) {
        const cx = X((x + r) / 2),
          cy = Y((y + b) / 2),
          radius = ((r - x) * pt) / 2;
        page.drawCircle({
          x: cx,
          y: cy,
          size: radius,
          borderColor: color,
          borderWidth: 0.75,
          borderDashArray: dash,
        });
        const tick = Math.min(radius / 2, 5);
        for (const [dx, dy] of [
          [tick, 0],
          [0, tick],
        ] as const)
          page.drawLine({
            start: { x: cx - dx, y: cy - dy },
            end: { x: cx + dx, y: cy + dy },
            thickness: 0.5,
            color,
          });
      } else
        for (const [i, p] of a.points.entries()) {
          const q = a.points.at(i - 1);
          if (q)
            page.drawLine({
              start: { x: X(q[0]), y: Y(q[1]) },
              end: { x: X(p[0]), y: Y(p[1]) },
              thickness: a.role === 'border' ? 1 : 0.75,
              color,
              dashArray: dash,
            });
        }
      if (label) {
        const tx = X(label.u),
          ty = Y(label.v);
        if (tx >= left && tx + 14 <= right && ty >= bottom && ty + 8 <= top)
          page.drawText(String(index + 1), { x: tx, y: ty, size: 7, color, font: bold });
      }
    }
    page.pushOperators(lib.popGraphicsState());
    page.drawRectangle({
      x: left,
      y: bottom,
      width: cw,
      height: ch,
      borderWidth: 0.35,
      borderColor: gray,
      borderDashArray: [1, 3],
    });
    function cross(x: number, y: number, id: string) {
      page.drawLine({ start: { x: x - 3, y }, end: { x: x + 3, y }, thickness: 0.55, color: ink });
      page.drawLine({ start: { x, y: y - 3 }, end: { x, y: y + 3 }, thickness: 0.55, color: ink });
      if (id.startsWith('X')) text(page, id, x + 4, y - 2, 6);
      else
        page.drawText(id, {
          x: x + 2,
          y: y + 4,
          size: 6,
          font,
          color: ink,
          rotate: lib.degrees(90),
        });
    }
    for (const y of [top + g / 2, bottom - g / 2]) {
      if (tile.col > 0) cross(left + o, y, 'X' + tile.col);
      if (tile.col + 1 < plan.columns) cross(right - o, y, 'X' + (tile.col + 1));
    }
    for (const x of [left - g / 2, right + g / 2]) {
      if (tile.row > 0) cross(x, top - o, 'Y' + tile.row);
      if (tile.row + 1 < plan.rows) cross(x, bottom + o, 'Y' + (tile.row + 1));
    }
    text(
      page,
      (proof ? 'PROOF / ' : '') +
        view.title +
        '  |  R' +
        (tile.row + 1) +
        ' C' +
        (tile.col + 1) +
        '  |  ' +
        plan.rows +
        ' rows x ' +
        plan.columns +
        ' columns',
      left,
      H - m - 10,
      10,
      true,
    );
    text(page, view.origin, left, H - m - 22, 8);
    text(page, 'Revision ' + digest, left, H - m - 32, 7);
    const sy = m + 8;
    page.drawRectangle({
      x: left,
      y: sy,
      width: pt,
      height: pt,
      borderWidth: 0.6,
      borderColor: ink,
    });
    text(page, '1 in / 25.4 mm', left + 9, sy + 33, 7, true);
    const notes = [
      'PAPER MOCKUP ONLY   |   Verify hardware and stock before cutting.',
      'Print at 100%. Measure both sides of the square. Disable fit and shrink.',
      'Match seam crosses in pairs. Overlap ' + measure(opts.overlap) + '.',
      'Dashed border and numbers are guides. Solid outline is nominal.',
      'Full sets include a numbered key. Check projections and both faces.',
      'Allow separately for joint engagement, edge treatment and stock loss.',
      view.issues.length + ' review notes. Verify scale across assembled sheets.',
    ];
    for (const [i, note] of notes.entries())
      text(page, note, left + pt + 10, sy + 64 - i * 10, 8, i === 0);
  }
  if (!proof) {
    const rows = Math.floor((H - 2 * m - 65) / 14);
    // Wrap the key before pagination so a long slot name can't hide travel or cable data.
    const wrap = (value: string) => {
      let rest = ascii(value);
      const result: string[] = [];
      const fits = (s: string) => font.widthOfTextAtSize(s, 8) <= W - m - left;
      while (!fits(rest)) {
        let end = 1,
          high = rest.length;
        while (high - end > 1) {
          const middle = Math.floor((high + end) / 2);
          if (fits(rest.slice(0, middle))) end = middle;
          else high = middle;
        }
        const gap = rest.lastIndexOf(' ', end);
        if (gap > 0) end = gap;
        result.push(rest.slice(0, end));
        rest = rest.slice(end).trimStart();
      }
      return [...result, rest];
    };
    const entries = [
      ...dockNotes(view, opts.units),
      ...lines.map((t) => t.description),
      ...view.issues.map((t) => 'Review - ' + t),
    ].flatMap(wrap);
    for (let j = 0; j < entries.length; j += rows) {
      const page = doc.addPage([W, H]);
      text(page, view.title + '  |  Drawing key  |  ' + (j / rows + 1), left, H - m - 12, 11, true);
      text(page, 'Revision ' + digest, left, H - m - 25, 7);
      text(
        page,
        'Bounding dimensions. Read full names and review notes on screen. Verify parts on scrap.',
        left,
        H - m - 40,
      );
      for (const [i, row] of entries.slice(j, j + rows).entries())
        text(page, row, left, H - m - 57 - i * 14);
    }
  }
  return doc.save();
}
