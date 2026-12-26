import { hasPanelArtwork, decalDefinition, decalSvg } from './decal-model.mjs';
import {
  normalizeDesign,
  inspectDesign,
  deckPlanningWarnings,
  planningDiameter,
  legendDescription,
  undersideProjection,
  undersideCoverage,
  machiningProjection,
  projectedMounts,
  mountingCapsule,
  mountingPath,
  recessCenter,
  plateProjection,
} from './model.mjs';
import { svgDocument, panelPatternDefinition, panelImageSvg } from './svg-model.mjs';
import { getButtonProfile, hardwareReferenceWarnings } from './hardware/button-profiles.mjs';
import { fabricationReview } from './hardware/fabrication-review.mjs';
import { clearanceReport } from './hardware/planning-clearances.mjs';
import { deckReferenceWarnings } from './hardware/deck-profiles.mjs';
import { recessAdvisories } from './hardware/recess-advice.mjs';
import type { Design, DrawingMode, MeasurementUnits } from './model.mjs';
import type { PDFPage, PDFFont, RGB } from 'pdf-lib';
type PdfLibrary = Pick<typeof import('pdf-lib'), 'PDFDocument' | 'StandardFonts' | 'rgb'>;

export interface HardwarePartsSummary {
  readonly buttons: number;
  readonly printed: readonly { readonly name: string; readonly qty: number }[];
  readonly purchased: readonly {
    readonly name: string;
    readonly qty: number;
    readonly optional: boolean;
  }[];
}

export function hardwarePartsSummary(design: Design): HardwarePartsSummary {
  let buttons = 0;
  const printed = new Map<string, number>();
  const purchased = new Map<string, { name: string; qty: number; optional: boolean }>();
  for (const part of design.parts) {
    const bom = getButtonProfile(part.hardwareProfileId)?.billOfMaterials;
    if (!bom) continue;
    buttons++;
    for (const item of bom.printedParts)
      printed.set(item.name, (printed.get(item.name) ?? 0) + item.qty);
    for (const item of bom.purchasedParts) {
      const optional = Boolean(item.optional);
      const key = item.name + '\0' + String(optional);
      const prev = purchased.get(key);
      if (prev) prev.qty += item.qty;
      else purchased.set(key, { name: item.name, qty: item.qty, optional });
    }
  }
  return {
    buttons,
    printed: Array.from(printed, ([name, qty]) => ({ name, qty })),
    purchased: Array.from(purchased.values()),
  };
}

export function pngDimensions(raw: unknown): { width: number; height: number } {
  const { width, depth } = normalizeDesign(raw).panel;
  const scale = 3000 / Math.max(width, depth);
  return { width: Math.round(width * scale), height: Math.round(depth * scale) };
}

export function exportSvg(raw: unknown, mode: DrawingMode = 'layout', imageData?: string): string {
  const d = normalizeDesign(raw);
  if (mode === 'layout' && d.panelImage && !imageData)
    throw Error('Local artwork image missing. Relink before exporting appearance.');
  return svgDocument(d, mode, mode === 'clearance' ? recessAdvisories(d) : [], imageData);
}

// This output contains only the decorative surface at measured physical scale.
export function artworkSvg(raw: unknown, imageData?: string, bleed = 0): string {
  const d = normalizeDesign(raw);
  if (!hasPanelArtwork(d)) throw Error('No panel artwork to export.');
  if (d.panelImage && !imageData)
    throw Error('Local artwork image missing. Relink before exporting artwork.');
  if (!Number.isFinite(bleed) || bleed < 0 || bleed > 2)
    throw Error('Bleed must be between 0 and 2 inches.');
  const p = d.panel,
    width = p.width + 2 * bleed,
    depth = p.depth + 2 * bleed;
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    'in" height="' +
    depth +
    'in" viewBox="' +
    -bleed +
    ' ' +
    -bleed +
    ' ' +
    width +
    ' ' +
    depth +
    '">\n' +
    '<title>Panel artwork (not a cutting template)</title>\n' +
    panelPatternDefinition(d) +
    decalDefinition(d, bleed) +
    '<rect ' +
    (bleed ? 'x="' + -bleed + '" y="' + -bleed + '" ' : '') +
    'width="' +
    width +
    '" height="' +
    depth +
    '" rx="' +
    (p.radius + bleed) +
    '" fill="' +
    (d.panelPattern ? 'url(#panel-art-pattern)' : p.color) +
    '"/>\n' +
    panelImageSvg(d, imageData, bleed) +
    decalSvg(d) +
    '</svg>\n'
  );
}

export async function pngImage(
  raw: unknown,
  mode: DrawingMode = 'layout',
  imageData?: string,
): Promise<Blob> {
  const d = normalizeDesign(raw),
    size = pngDimensions(d);
  const data =
    mode === 'layout' && d.panelImage && !imageData
      ? await (await import('./editor/image-assets.mjs')).requireImage(d.panelImage)
      : imageData;
  const url = URL.createObjectURL(new Blob([exportSvg(d, mode, data)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('PNG rendering is unavailable.');
    ctx.drawImage(image, 0, 0, size.width, size.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error('PNG encoding failed.'))),
        'image/png',
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function buildPlan(
  raw: unknown,
  lib: PdfLibrary,
  units: MeasurementUnits = 'in',
  appearancePng?: Uint8Array,
): Promise<Uint8Array> {
  const d = normalizeDesign(raw),
    p = d.panel;
  if (!['in', 'mm'].includes(units)) throw Error('Unsupported measurement units');
  const { PDFDocument, StandardFonts, rgb } = lib;
  const doc = await PDFDocument.create();
  doc.setTitle(
    d.title
      ? d.title + ' - Arcade Builders build plan'
      : 'Arcade Builders - Controller top panel build plan',
  );
  doc.setCreator('Arcade Builders');
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 612,
    H = 792,
    M = 42,
    CONTENT = W - 2 * M;
  const ink = rgb(0.12, 0.14, 0.17),
    muted = rgb(0.31, 0.35, 0.4),
    line = rgb(0.78, 0.81, 0.84),
    pale = rgb(0.95, 0.96, 0.97);
  const factor = units === 'mm' ? 25.4 : 1;
  const n = (v: number): string => String(Math.round(v * factor * 10000) / 10000),
    measure = (v: number): string => n(v) + ' ' + units;
  let lostGlyphs = false;
  function printable(text: unknown, f: PDFFont = font): string {
    return Array.from(String(text), (c) => {
      try {
        f.encodeText(c);
        return c;
      } catch {
        lostGlyphs = true;
        return '?';
      }
    }).join('');
  }
  function wrap(text: unknown, width: number, size = 10, f: PDFFont = font): string[] {
    const words = printable(text, f).split(/\s+/),
      out = [];
    let row = '';
    for (const word of words) {
      const candidate = row ? row + ' ' + word : word;
      if (f.widthOfTextAtSize(candidate, size) <= width) {
        row = candidate;
        continue;
      }
      if (row) out.push(row);
      row = '';
      for (const c of word) {
        if (row && f.widthOfTextAtSize(row + c, size) > width) {
          out.push(row);
          row = '';
        }
        row += c;
      }
    }
    if (row) out.push(row);
    return out.length ? out : [''];
  }
  const text = (
    page: PDFPage,
    value: unknown,
    x: number,
    y: number,
    size = 10,
    f: PDFFont = font,
    color: RGB = ink,
  ) => page.drawText(printable(value, f), { x, y, size, font: f, color });
  function paragraph(
    page: PDFPage,
    value: unknown,
    x: number,
    y: number,
    width = CONTENT,
    size = 10,
    f: PDFFont = font,
    color: RGB = muted,
  ): number {
    for (const row of wrap(value, width, size, f)) {
      text(page, row, x, y, size, f, color);
      y -= size + 4;
    }
    return y;
  }
  function rule(page: PDFPage, y: number) {
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: line });
  }
  function pageWith(title: string, subtitle: string) {
    const page = doc.addPage([W, H]);
    text(page, 'ARCADE BUILDERS  /  CONTROLLER STUDIO', M, H - 43, 9, bold, muted);
    text(page, title, M, H - 76, 22, bold);
    const subtitleY = d.title
      ? paragraph(page, 'Layout: ' + d.title, M, H - 98, CONTENT, 11, bold, ink) - 3
      : H - 98;
    const y = paragraph(page, subtitle, M, subtitleY, CONTENT, 10);
    rule(page, y - 4);
    return { page, y: y - 24 };
  }

  const overview = pageWith(
    'Controller top panel build plan',
    'Preliminary design reference. All dimensions are in ' +
      (units === 'mm' ? 'millimeters' : 'inches') +
      '. Verify actual hardware before cutting.',
  );
  const page = overview.page;
  let y = overview.y;
  text(page, 'PANEL SPECIFICATION', M, y, 10, bold, muted);
  y -= 26;
  text(page, measure(p.width) + ' x ' + measure(p.depth), M, y, 21, bold);
  text(page, 'Thickness: ' + measure(p.thickness), M + 316, y + 5, 11);
  y -= 22;
  text(page, 'Corner radius: ' + measure(p.radius), M, y, 10);
  text(page, 'Components: ' + d.parts.length, M + 316, y, 10);
  y -= 28;
  // Draw a bounded, proportionally scaled panel from the same model as the SVG.
  const s = Math.min((CONTENT - 30) / p.width, 250 / p.depth);
  const pw = p.width * s,
    ph = p.depth * s,
    x = M + (CONTENT - pw) / 2,
    top = y - 10,
    r = p.radius * s;
  const panelPath =
    'M ' +
    r +
    ' 0 H ' +
    (pw - r) +
    ' Q ' +
    pw +
    ' 0 ' +
    pw +
    ' ' +
    r +
    ' V ' +
    (ph - r) +
    ' Q ' +
    pw +
    ' ' +
    ph +
    ' ' +
    (pw - r) +
    ' ' +
    ph +
    ' H ' +
    r +
    ' Q 0 ' +
    ph +
    ' 0 ' +
    (ph - r) +
    ' V ' +
    r +
    ' Q 0 0 ' +
    r +
    ' 0 Z';
  page.drawSvgPath(panelPath, { x, y: top, color: pale, borderColor: ink, borderWidth: 1 });
  const plotted = d.parts.filter((b) => b.x >= 0 && b.x <= p.width && b.y >= 0 && b.y <= p.depth);
  for (const b of plotted) {
    if (b.hole === null) continue;
    const envelope = planningDiameter(b) / 2;
    const cx = x + b.x * s,
      cy = top - b.y * s,
      outer = (b.diameter * s) / 2,
      hole = (b.hole * s) / 2;
    // Clip invalid visible envelopes to a bounded drawing: their exact positions remain in the schedule.
    if (
      b.x - envelope < 0 ||
      b.x + envelope > p.width ||
      b.y - envelope < 0 ||
      b.y + envelope > p.depth
    )
      continue;
    page.drawCircle({ x: cx, y: cy, size: outer, borderColor: line, borderWidth: 0.5 });
    page.drawCircle({ x: cx, y: cy, size: hole, borderColor: ink, borderWidth: 0.8 });
    const a = Math.min(4, hole * 0.6);
    page.drawLine({
      start: { x: cx - a, y: cy },
      end: { x: cx + a, y: cy },
      color: ink,
      thickness: 0.6,
    });
    page.drawLine({
      start: { x: cx, y: cy - a },
      end: { x: cx, y: cy + a },
      color: ink,
      thickness: 0.6,
    });
    const number = String(d.parts.indexOf(b) + 1),
      size = 8;
    const labelX = Math.min(x + pw - 10, Math.max(x + 2, cx + hole + 2));
    const labelY = Math.min(top - 9, Math.max(top - ph + 2, cy + 1));
    text(page, number, labelX, labelY, size, bold);
  }
  for (const m of projectedMounts(d)) {
    const { a, b, radius } = mountingCapsule(m);
    if (
      m.hole.kind !== 'through' ||
      [a, b].some(
        ([cx, cy]) =>
          cx - radius < 0 || cx + radius > p.width || cy - radius < 0 || cy + radius > p.depth,
      )
    )
      continue;
    const path = mountingPath(m);
    if (path !== undefined) {
      page.drawSvgPath(path, { x, y: top, scale: s, borderColor: ink, borderWidth: 0.8 / s });
      continue;
    }
    page.drawCircle({
      x: x + m.x * s,
      y: top - m.y * s,
      size: radius * s,
      borderColor: ink,
      borderWidth: 0.8,
    });
  }
  text(page, 'REAR / ORIGIN (0, 0)', x, top + 6, 8, bold, muted);
  text(page, 'FRONT / PLAYER', x, top - ph - 14, 8, bold, muted);
  y = top - ph - 30;
  y = paragraph(
    page,
    d.version !== 1
      ? 'Provisional overview. Unknown openings and out-of-bounds components are omitted from the drawing but retained in the schedule. Only entered circular and round-ended slot operations are checked in projection; no physical fit qualification.'
      : 'Scaled overview - not a full-size drilling template. Numbered holes correspond to the schedule. Out-of-bounds components are omitted from this drawing but retained in the schedule.',
    M,
    y,
    CONTENT,
    9,
  );
  y -= 12;
  rule(page, y);
  y -= 20;
  text(page, 'PARTS AND MATERIALS', M, y, 10, bold, muted);
  y -= 18;
  const quantities = { stick: 0, button: 0, auxiliary: 0, trackball: 0, spinner: 0 };
  for (const b of d.parts) quantities[b.kind]++;
  y = paragraph(
    page,
    '1 top wood panel: ' +
      measure(p.width) +
      ' x ' +
      measure(p.depth) +
      ' x ' +
      measure(p.thickness) +
      '.',
    M,
    y,
    CONTENT,
    10,
    font,
    ink,
  );
  y = paragraph(
    page,
    quantities.stick +
      ' joystick(s)  /  ' +
      quantities.button +
      ' action button(s)  /  ' +
      quantities.auxiliary +
      ' auxiliary button(s).' +
      (d.version !== 1
        ? ' / ' + quantities.trackball + ' trackball(s) / ' + quantities.spinner + ' spinner(s).'
        : ''),
    M,
    y,
    CONTENT,
    10,
    font,
    ink,
  );
  y = paragraph(page, 'Wood finish ' + p.color + '  /  Edge trim ' + p.trim, M, y, CONTENT, 10);
  y -= 8;
  text(page, 'BEFORE BUILDING', M, y, 10, bold, muted);
  y -= 18;
  paragraph(
    page,
    'Confirm the actual component datasheets, mounting plates, shaft height, underside clearance, wiring, joinery, and print scale. Enclosure side walls, bottom, fasteners and docking hardware are not designed by this plan.',
    M,
    y,
    CONTENT,
    9,
  );

  const cols = [M, M + 27, M + 245, M + 325, M + 405, M + 477];
  const labels = ['#', 'Component', 'X', 'Y', 'Hole dia.', 'Outer dia.'];
  const column = (index: number): number => {
    const x = cols[index];
    if (x === undefined) throw Error('Unknown schedule column');
    return x;
  };
  function schedulePage() {
    const result = pageWith(
      d.version !== 1 ? 'Component center schedule' : 'Hole center schedule',
      'Origin: rear-left corner. X increases rightward; Y increases toward the player. Values are ' +
        units +
        '.',
    );
    const yy = result.y;
    result.page.drawRectangle({ x: M, y: yy - 10, width: CONTENT, height: 24, color: pale });
    for (const [i, label] of labels.entries())
      text(result.page, label, column(i) + 2, yy - 2, 9, bold);
    return { page: result.page, y: yy - 25 };
  }
  let schedule = schedulePage();
  for (const [i, b] of d.parts.entries()) {
    const face = legendDescription(b);
    const rows = [
        ...wrap(b.label, 212, 10),
        ...(face === undefined ? [] : wrap('Face legend: ' + face, 212, 10)),
      ],
      height = Math.max(24, rows.length * 14 + 9);
    if (schedule.y - height < 78) schedule = schedulePage();
    const yy = schedule.y;
    if (i % 2 === 1)
      schedule.page.drawRectangle({
        x: M,
        y: yy - height + 5,
        width: CONTENT,
        height,
        color: pale,
      });
    text(schedule.page, i + 1, column(0) + 2, yy - 8, 10, bold);
    for (const [j, label] of rows.entries())
      text(schedule.page, label, column(1) + 2, yy - 8 - j * 14, 10);
    for (const [j, v] of [b.x, b.y, b.hole, b.diameter].entries())
      text(schedule.page, v === null ? 'Unknown' : n(v), column(j + 2) + 2, yy - 8, 9);
    schedule.y -= height;
  }
  const warnings = inspectDesign(d);
  const messages = warnings.slice(0, 40);
  if (warnings.length > 40)
    messages.push(
      warnings.length -
        40 +
        ' additional warnings. Review the complete warning list in the editor.',
    );
  // Preserve every component-specific reference notice, even when the visible
  // conflict list is capped. These are planning limitations, not fit approval.
  messages.push(
    ...hardwareReferenceWarnings(d),
    ...deckPlanningWarnings(d),
    ...deckReferenceWarnings(d),
  );
  const bom = hardwarePartsSummary(d);
  if (bom.buttons > 0)
    messages.push(
      'Printable button parts summary (planning counts for ' +
        bom.buttons +
        ' button(s)): Printed: ' +
        bom.printed.map((item) => item.qty + 'x ' + item.name).join(', ') +
        '. Purchased: ' +
        bom.purchased
          .map((item) => item.qty + 'x ' + item.name + (item.optional ? ' (optional)' : ''))
          .join(', ') +
        '.',
    );
  messages.push(...recessAdvisories(d).map((a) => 'Recess advisory (not a cut): ' + a.message));
  const recess = machiningProjection(d);
  for (const b of d.parts)
    if (b.recess)
      messages.push(
        b.label +
          ': planned blind recess, center X ' +
          measure(recessCenter(b).x) +
          ', Y ' +
          measure(recessCenter(b).y) +
          ', diameter ' +
          measure(b.recess.diameter) +
          ', depth below underside ' +
          measure(b.recess.depth) +
          ', remaining material ' +
          measure(p.thickness - b.recess.depth) +
          '. ' +
          (recess.affected.has(b.id)
            ? 'Conflicting geometry: local thickness assessment withheld. '
            : '') +
          'Verify actual seating, tool clearance and structural strength; not a qualified machining plan.',
      );
  messages.push(...recess.warnings.slice(0, 40));
  if (recess.warnings.length > 40)
    messages.push(recess.warnings.length - 40 + ' additional recess conflicts; review the editor.');
  for (const m of projectedMounts(d))
    messages.push(
      m.label +
        ': ' +
        (m.hole.kind === 'blind'
          ? 'blind from underside, depth ' + measure(m.hole.depth)
          : m.hole.slot
            ? 'through mounting slot'
            : 'through mounting hole') +
        ', center X ' +
        measure(m.x) +
        ', Y ' +
        measure(m.y) +
        (m.hole.slot ? ', width ' : ', diameter ') +
        measure(m.hole.diameter) +
        (m.hole.slot
          ? ', overall length ' +
            measure(m.hole.slot.length) +
            ', angle ' +
            m.hole.slot.angle +
            ' deg clockwise'
          : '') +
        '. Verify before machining.',
    );
  for (const pocket of d.pockets ?? [])
    messages.push(
      pocket.label +
        ': planned blind panel pocket, center X ' +
        measure(pocket.x) +
        ', Y ' +
        measure(pocket.y) +
        ', width ' +
        measure(pocket.width) +
        ', height ' +
        measure(pocket.height) +
        ', corner radius ' +
        measure(pocket.radius) +
        ', depth below underside ' +
        measure(pocket.depth) +
        ', remaining material ' +
        measure(p.thickness - pocket.depth) +
        '. ' +
        (pocket.groupId
          ? 'Attached to group ' +
            (d.groups.find((g) => g.id === pocket.groupId)?.label ?? 'Unknown') +
            '. '
          : 'Independent manual pocket. ') +
        'Verify actual seating, tool access and structural strength.',
    );
  const plateReport = plateProjection(d);
  for (const b of d.parts)
    if (b.plate)
      messages.push(
        b.label +
          ': mounting plate (hardware, not a cut), ' +
          measure(b.plate.width) +
          ' x ' +
          measure(b.plate.depth) +
          ', offsets X ' +
          measure(b.plate.offsetX) +
          ', Y ' +
          measure(b.plate.offsetY) +
          ', angle ' +
          b.plate.angle +
          ' deg clockwise, thickness ' +
          (b.plate.thickness === null ? 'Unknown' : measure(b.plate.thickness)) +
          '. Verify installed plane, seating and service clearance.',
      );
  messages.push(...plateReport.warnings.slice(0, 40));
  if (plateReport.warnings.length > 40)
    messages.push(
      plateReport.warnings.length - 40 + ' additional plate conflicts; review the editor.',
    );
  const underside = undersideProjection(d);
  if (underside.rectangles.length) {
    messages.push('Underside projection - not cuts. ' + undersideCoverage(d));
    for (const b of d.parts) {
      const u = b.underside;
      if (u)
        messages.push(
          b.label +
            ': underside footprint ' +
            measure(u.width) +
            ' x ' +
            measure(u.depth) +
            ', center offsets X ' +
            measure(u.offsetX) +
            ', Y ' +
            measure(u.offsetY) +
            ', height below panel ' +
            (u.height === null ? 'Unknown' : measure(u.height)) +
            '.',
        );
    }
    messages.push(...underside.warnings.slice(0, 40));
    if (underside.warnings.length > 40)
      messages.push(
        underside.warnings.length - 40 + ' additional projected conflicts; review the editor.',
      );
  }
  if (lostGlyphs)
    messages.push(
      'Some characters could not be represented in this PDF font and appear as question marks. The JSON and SVG retain the original labels.',
    );
  const planning = clearanceReport(d, units);
  messages.unshift(
    ...(planning.summary ? [planning.summary, ...planning.warnings] : []),
    fabricationReview(d),
    warnings.length
      ? warnings.length + ' visible layout warning(s). Correct these before machining.'
      : 'No visible overlap or edge conflicts detected. Full installed hardware clearance is not verified.',
  );
  let needsWarningHeader = true;
  for (const message of messages) {
    const rows = wrap(message, CONTENT - 14, 10),
      height = rows.length * 14 + 16 + (needsWarningHeader ? 18 : 0);
    if (schedule.y - height < 85) {
      const next = pageWith(
        'Build checks and warnings',
        'Verify these checks before machining the panel.',
      );
      schedule = { page: next.page, y: next.y };
      needsWarningHeader = true;
    }
    if (needsWarningHeader) {
      text(schedule.page, 'BUILD CHECKS', M, schedule.y, 10, bold, muted);
      schedule.y -= 18;
      needsWarningHeader = false;
    }
    schedule.y =
      paragraph(schedule.page, message, M + 7, schedule.y - 8, CONTENT - 14, 10, font, ink) - 8;
  }
  if (hasPanelArtwork(d)) {
    const bytes = appearancePng ?? new Uint8Array(await (await pngImage(d)).arrayBuffer());
    const image = await doc.embedPng(bytes);
    const preview = pageWith(
      'Panel appearance',
      'Decorative preview only. Not a full-size artwork print or machining template.',
    );
    const scale = Math.min(CONTENT / image.width, Math.max(1, preview.y - 100) / image.height);
    preview.page.drawImage(image, {
      x: M,
      y: preview.y - image.height * scale,
      width: image.width * scale,
      height: image.height * scale,
    });
  }
  const pages = doc.getPages();
  for (const [i, pg] of pages.entries()) {
    rule(pg, 58);
    text(
      pg,
      'Arcade Builders | Preliminary top panel plan | Not a drilling template',
      M,
      42,
      8,
      font,
      muted,
    );
    text(pg, i + 1 + ' / ' + pages.length, W - M - 35, 42, 8, bold, muted);
  }
  return doc.save();
}
