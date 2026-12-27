import {
  panelImageGeometry,
  normalizeDesign,
  legendArtwork,
  faceScale,
  mountingProjection,
  projectedMounts,
  mountingPath,
  mountingCapsule,
  panelPocketProjection,
  undersideProjection,
  plateProjection,
  machiningProjection,
  recessCenter,
  undersideCoverage,
  round,
  panelPatternTile,
  isDeckControl,
} from './model.mjs';
import type { Design, Component, DrawingMode } from './model.mjs';
import { decalDefinition, decalSvg } from './decal-model.mjs';
import { fabricationReview } from './hardware/fabrication-review.mjs';
import { clearanceReviewText } from './hardware/planning-clearances.mjs';

const xmlEntities: Readonly<Record<string, string>> = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
});
// JSON permits lone surrogate code units and noncharacters that XML 1.0
// cannot represent. Preserve the saved label, but replace those code points in
// the exported drawing before escaping markup. The Unicode flag keeps valid
// supplementary characters (including emoji) intact.
const esc = (s: unknown): string =>
  String(s)
    .replace(/[\uD800-\uDFFF\uFFFE\uFFFF]/gu, '\uFFFD')
    .replace(/[&<>"']/g, (c) => xmlEntities[c] ?? c);
function svgLegend(part: Component): string {
  const art = legendArtwork(part);
  if (!art) return '';
  const scale = ((part.diameter / 2) * faceScale(part.kind)) / 12;
  const drawing =
    art.kind === 'path'
      ? '<path d="' +
        art.path +
        (art.filled
          ? '" fill="' + art.color + '"/>'
          : '" fill="none" stroke="' +
            art.color +
            '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>')
      : '<text x="0" y="' +
        art.size * 0.34 +
        '" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="' +
        art.size +
        '" fill="' +
        art.color +
        '">' +
        esc(art.text) +
        '</text>';
  return (
    '<g data-legend="true" transform="translate(' +
    part.x +
    ' ' +
    part.y +
    ') scale(' +
    scale +
    ')">' +
    drawing +
    '</g>'
  );
}

function mountingSvg(d: Design, blind: boolean): string {
  const { affected } = mountingProjection(d);
  return projectedMounts(d)
    .filter((m) => (m.hole.kind === 'blind') === blind)
    .map((m) => {
      const stroke = affected.has(m.partId) ? '#b91c1c' : blind ? '#92400e' : '#111';
      const label =
        m.hole.kind === 'blind'
          ? 'Blind depth ' + m.hole.depth + ' in'
          : m.hole.slot
            ? 'Through mounting slot'
            : 'Through mounting hole';
      const path = mountingPath(m);
      const shape =
        path === undefined
          ? '<circle cx="' + m.x + '" cy="' + m.y + '" r="' + m.hole.diameter / 2 + '"'
          : '<path d="' + path + '"';
      return (
        '<g data-mount="' +
        esc(m.partId) +
        ':' +
        m.index +
        '"><title>' +
        esc(m.label + '; ' + label) +
        '</title>' +
        shape +
        ' fill="none" stroke="' +
        stroke +
        '" stroke-width=".025"' +
        (blind ? ' stroke-dasharray=".08 .04"' : '') +
        '/>' +
        (m.hole.kind === 'blind'
          ? '<text x="' +
            m.x +
            '" y="' +
            (m.y - 0.12) +
            '" text-anchor="middle" font-size=".12" fill="' +
            stroke +
            '">B ' +
            round(m.hole.depth * 25.4) +
            ' mm</text>'
          : '') +
        '</g>'
      );
    })
    .join('');
}
function panelPocketSvg(d: Design): string {
  const result = panelPocketProjection(d);
  return (d.pockets ?? [])
    .map(
      (p) =>
        '<g data-panel-pocket="' +
        esc(p.id) +
        '"><title>' +
        esc(
          p.label +
            '; blind panel pocket; depth ' +
            p.depth +
            ' in; remaining ' +
            (d.panel.thickness - p.depth) +
            ' in',
        ) +
        '</title><rect x="' +
        (p.x - p.width / 2) +
        '" y="' +
        (p.y - p.height / 2) +
        '" width="' +
        p.width +
        '" height="' +
        p.height +
        '" rx="' +
        p.radius +
        '" fill="none" stroke="' +
        (result.conflicts.has(p.id) ? '#b91c1c' : '#92400e') +
        '" stroke-width=".04" stroke-dasharray=".14 .06"/><text x="' +
        p.x +
        '" y="' +
        (p.y + p.height / 2 - 0.12) +
        '" text-anchor="middle" font-size=".15" fill="#92400e">P ' +
        round(p.depth * 25.4) +
        ' mm</text></g>',
    )
    .join('');
}
function clearanceSvg(d: Design, advisories: readonly ClearanceAnnotation[]): string {
  const p = d.panel;
  const u = undersideProjection(d),
    plateReport = plateProjection(d);
  const footprints = u.rectangles
    .map(
      (r) =>
        '<g data-underside="' +
        esc(r.partId) +
        '"><title>' +
        esc(r.label) +
        '</title><rect x="' +
        r.x +
        '" y="' +
        r.y +
        '" width="' +
        r.width +
        '" height="' +
        r.depth +
        '" fill="' +
        (r.conflict ? '#fecaca' : '#bfdbfe') +
        '" fill-opacity=".55" stroke="' +
        (r.conflict ? '#b91c1c' : '#1d4ed8') +
        '" stroke-width=".035" stroke-dasharray=".12 .07"/></g>',
    )
    .join('\n');
  const recess = machiningProjection(d);
  const pockets = d.parts
    .flatMap((b) =>
      b.recess
        ? [
            '<g data-recess-pocket="' +
              esc(b.id) +
              '"><title>' +
              esc(
                b.label +
                  ' blind recess; diameter ' +
                  b.recess.diameter +
                  ' in; depth ' +
                  b.recess.depth +
                  ' in; remaining ' +
                  (p.thickness - b.recess.depth) +
                  ' in',
              ) +
              '</title><circle cx="' +
              recessCenter(b).x +
              '" cy="' +
              recessCenter(b).y +
              '" r="' +
              b.recess.diameter / 2 +
              '" fill="none" stroke="' +
              (recess.affected.has(b.id) ? '#b91c1c' : '#92400e') +
              '" stroke-width=".04" stroke-dasharray=".14 .06"/><text x="' +
              recessCenter(b).x +
              '" y="' +
              (recessCenter(b).y + 0.23) +
              '" text-anchor="middle" font-size=".15" fill="#92400e">P ' +
              Math.round(b.recess.depth * 25.4 * 10000) / 10000 +
              ' mm</text></g>',
          ]
        : [],
    )
    .join('');
  const markers = advisories
    .flatMap((a) => {
      const b = d.parts.find((p) => p.id === a.partId);
      if (!b) return [];
      return [
        '<g data-recess-advice="' +
          esc(b.id) +
          '"><title>' +
          esc(a.message) +
          '</title><text x="' +
          b.x +
          '" y="' +
          (b.y - 0.12) +
          '" text-anchor="middle" font-size="' +
          Math.min(0.35, b.diameter * 0.25) +
          '" font-weight="bold" fill="#92400e" stroke="#fff" stroke-width=".03" paint-order="stroke">' +
          esc(a.marker) +
          '</text></g>',
      ];
    })
    .join('');
  const centers = d.parts
    .map(
      (b) =>
        '<g><title>' +
        esc(b.label) +
        '</title><circle cx="' +
        b.x +
        '" cy="' +
        b.y +
        '" r=".06" fill="#334155"/></g>',
    )
    .join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' +
    p.width +
    'in" height="' +
    p.depth +
    'in" viewBox="0 0 ' +
    p.width +
    ' ' +
    p.depth +
    '">\n' +
    '<title>' +
    (d.title === undefined ? 'Arcade Builders' : esc(d.title) + ' | Arcade Builders') +
    ' — underside projection, not cuts</title><desc>' +
    esc(
      [
        fabricationReview(d),
        ...(d.clearances ? [clearanceReviewText(d)] : []),
        undersideCoverage(d),
        ...u.warnings,
        ...plateReport.warnings,
        ...recess.warnings,
        ...advisories.map((a) => a.message),
      ].join(' '),
    ) +
    '</desc>' +
    '<rect width="' +
    p.width +
    '" height="' +
    p.depth +
    '" rx="' +
    p.radius +
    '" fill="#fff" stroke="#334155" stroke-width=".035"/>' +
    footprints +
    '\n' +
    centers +
    pockets +
    panelPocketSvg(d) +
    plateReport.plates
      .map(
        (p) =>
          '<g data-plate="' +
          esc(p.partId) +
          '"><title>' +
          esc(
            p.label +
              ' mounting plate, hardware only; ' +
              p.width +
              ' × ' +
              p.depth +
              ' in; angle ' +
              p.angle +
              ' degrees; thickness ' +
              (p.thickness === null ? 'unknown' : p.thickness + ' in'),
          ) +
          '</title><polygon points="' +
          p.points.map((point) => point.join(',')).join(' ') +
          '" fill="none" stroke="' +
          (p.conflict ? '#b91c1c' : '#475569') +
          '" stroke-width=".045" stroke-dasharray=".22 .08"/><text x="' +
          p.x +
          '" y="' +
          p.y +
          '" font-size=".16" text-anchor="middle" fill="#475569">PLATE</text></g>',
      )
      .join('') +
    mountingSvg(d, true) +
    markers +
    '<text x=".12" y=".2" font-size=".13" fill="#111">UNDERSIDE PROJECTION — NOT CUTS</text>' +
    '<text x=".12" y=".4" font-size=".12" fill="#111">' +
    u.rectangles.length +
    ' known / ' +
    u.missing +
    ' unknown footprints</text>' +
    (advisories.length
      ? '<text x=".12" y=".6" font-size=".12" fill="#92400e">R: reduction (mm); ?: verify; !: too thin</text>'
      : '') +
    (d.version >= 3 && projectedMounts(d).some((m) => m.hole.kind === 'blind')
      ? '<text x=".12" y="1" font-size=".12" fill="#92400e">B: blind mounting hole depth from underside (mm)</text>'
      : '') +
    (plateReport.plates.length
      ? '<text x=".12" y="1.2" font-size=".12" fill="#475569">PLATE: hardware outline only, not a cut</text>'
      : '') +
    (pockets || d.pockets?.length
      ? '<text x=".12" y=".8" font-size=".12" fill="#92400e">P: planned blind pocket depth (mm); verify before machining</text>'
      : '') +
    '\n</svg>\n'
  );
}

export interface ClearanceAnnotation {
  partId: string;
  marker: string;
  message: string;
}

export function panelPatternDefinition(design: Design): string {
  const tile = panelPatternTile(design);
  if (!tile) return '';
  return `<defs><pattern id="panel-art-pattern" data-panel-artwork="bands" patternUnits="userSpaceOnUse" width="${tile.width}" height="1" patternTransform="${tile.transform}">${tile.rects
    .map(
      (r) =>
        `<rect x="${r.x}" width="${r.width}" height="1" fill="${r.color}" fill-opacity="${r.opacity}"/>`,
    )
    .join('')}</pattern></defs>\n`;
}

export function panelImageSvg(d: Design, data?: string, bleed = 0): string {
  if (!d.panelImage) return '';
  if (!data)
    return '<desc data-panel-image-missing="true">Local artwork image missing. Relink the original image or open a complete archive.</desc>';
  if (data.length > 24 * 1024 * 1024 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data))
    throw Error('Invalid image rendition.');
  const p = d.panel,
    g = panelImageGeometry(d.panelImage);
  return `<defs><clipPath id="panel-image-clip"><rect ${bleed ? `x="${-bleed}" y="${-bleed}" ` : ''}width="${p.width + bleed * 2}" height="${p.depth + bleed * 2}" rx="${p.radius + bleed}"/></clipPath></defs><g data-panel-image="${d.panelImage.id}" clip-path="url(#panel-image-clip)"><image href="${data}" x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" transform="${g.transform}" opacity="${g.opacity}"/></g>\n`;
}
// Reserve space around the complete mark, including the center cross or
// the swept ends of a slot. Never move, resize or hide a measured cut.
function captionSpace(d: Design) {
  const { width, depth, radius } = d.panel;
  const marks = d.parts.flatMap(({ x, y, hole }) => {
    if (hole === null) return [];
    const r = Math.max(0.18, hole / 2);
    return [{ left: x - r, right: x + r, top: y - r, bottom: y + r }];
  });
  for (const m of projectedMounts(d)) {
    if (m.hole.kind === 'blind') continue;
    const { a, b, radius: r } = mountingCapsule(m);
    marks.push({
      left: Math.min(a[0], b[0]) - r,
      right: Math.max(a[0], b[0]) + r,
      top: Math.min(a[1], b[1]) - r,
      bottom: Math.max(a[1], b[1]) + r,
    });
  }
  marks.sort((a, b) => a.left - b.left);
  const w = 3.3,
    h = 0.5,
    gap = 0.1;
  for (let y = gap; y + h <= depth - gap; y += 0.25) {
    const dy = Math.max(0, radius - Math.min(y, depth - y - h));
    const edge = gap + radius - Math.sqrt(Math.max(0, radius * radius - dy * dy));
    let x = edge;
    for (const box of marks) {
      if (x + w + gap <= box.left) break;
      if (y + h + gap > box.top && y < box.bottom + gap) x = Math.max(x, box.right + gap);
    }
    if (x + w <= width - edge) return { x, y };
  }
  return null;
}

function drillCaption(d: Design) {
  const unknown = d.parts.filter((p) => p.hole === null).length;
  const blind =
    (d.pockets?.length ?? 0) +
    d.parts.filter((p) => p.recess).length +
    projectedMounts(d).filter((m) => m.hole.kind === 'blind').length;
  // Keep marks in the same inch coordinates, including on a four-inch panel.
  const omitted =
    'Omitted ' +
    unknown +
    ' unknown opening' +
    (unknown === 1 ? '' : 's') +
    ', ' +
    blind +
    ' blind cut' +
    (blind === 1 ? '' : 's');
  const spot = captionSpace(d);
  if (!spot) return '<desc>PROVISIONAL - through cuts only. ' + omitted + '</desc>';
  return (
    `\n<g transform="translate(${spot.x} ${spot.y})" font-family="sans-serif" fill="#000">` +
    '<text x=".05" y=".2" textLength="2.65" lengthAdjust="spacingAndGlyphs" font-size=".14">PROVISIONAL - through cuts only</text>' +
    '<text x=".05" y=".39" textLength="3.15" lengthAdjust="spacingAndGlyphs" font-size=".12">' +
    omitted +
    '</text></g>'
  );
}

export function svgDocument(
  raw: unknown,
  mode: DrawingMode = 'layout',
  advisories: readonly ClearanceAnnotation[] = [],
  imageData?: string,
): string {
  const d = normalizeDesign(raw);
  if (mode === 'clearance') return clearanceSvg(d, advisories);
  const p = d.panel,
    drill = mode === 'drill';
  const artwork = !drill && d.panelPattern;
  const parts = d.parts
    .map((b) => {
      if (drill && b.hole === null) return '';
      const r = (drill ? (b.hole ?? 0) : b.diameter) / 2;
      const common = '<g data-part="' + esc(b.id) + '"><title>' + esc(b.label) + '</title>';
      if (drill)
        return (
          common +
          '<circle cx="' +
          b.x +
          '" cy="' +
          b.y +
          '" r="' +
          r +
          '" fill="none" stroke="#000" stroke-width=".025"/><path d="M' +
          (b.x - 0.18) +
          ' ' +
          b.y +
          'h.36M' +
          b.x +
          ' ' +
          (b.y - 0.18) +
          'v.36" fill="none" stroke="#000" stroke-width=".018"/></g>'
        );
      if (isDeckControl(b.kind)) {
        return (
          common +
          '<g transform="translate(' +
          b.x +
          ' ' +
          b.y +
          ')">' +
          '<circle r="' +
          r +
          '" fill="' +
          b.color +
          '" stroke="' +
          b.rim +
          '" stroke-width=".035"/>' +
          (b.kind === 'trackball'
            ? '<ellipse cx="' +
              -r * 0.15 +
              '" cy="' +
              -r * 0.17 +
              '" rx="' +
              r * 0.22 +
              '" ry="' +
              r * 0.13 +
              '" fill="#fff" fill-opacity=".25"/>'
            : '<path d="M0 ' +
              -r * 0.7 +
              'V' +
              -r * 0.25 +
              '" stroke="' +
              b.rim +
              '" stroke-width=".055" stroke-linecap="round"/>') +
          '</g></g>'
        );
      }
      return (
        common +
        '<circle cx="' +
        b.x +
        '" cy="' +
        b.y +
        '" r="' +
        r +
        '" fill="' +
        b.rim +
        '"/><circle cx="' +
        b.x +
        '" cy="' +
        b.y +
        '" r="' +
        r * faceScale(b.kind) +
        '" fill="' +
        b.color +
        '"/>' +
        svgLegend(b) +
        '</g>'
      );
    })
    .join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' +
    p.width +
    'in" height="' +
    p.depth +
    'in" viewBox="0 0 ' +
    p.width +
    ' ' +
    p.depth +
    '">\n<title>' +
    (d.title === undefined ? 'Arcade Builders' : esc(d.title) + ' | Arcade Builders') +
    ' — ' +
    (drill ? 'provisional drilling layout' : 'controller layout') +
    '</title>\n' +
    (artwork ? panelPatternDefinition(d) : '') +
    (drill ? '' : decalDefinition(d)) +
    '<rect x=".025" y=".025" width="' +
    (p.width - 0.05) +
    '" height="' +
    (p.depth - 0.05) +
    '" rx="' +
    p.radius +
    '" fill="' +
    (drill ? 'white' : artwork ? 'url(#panel-art-pattern)' : p.color) +
    '" stroke="' +
    (drill ? 'black' : p.trim) +
    '" stroke-width=".05"/>\n' +
    (drill ? '' : panelImageSvg(d, imageData) + decalSvg(d)) +
    parts +
    (drill && d.version >= 3 ? mountingSvg(d, false) : '') +
    (drill
      ? '<desc>' +
        esc(
          [
            fabricationReview(d),
            ...(d.clearances ? [clearanceReviewText(d)] : []),
            ...(d.version >= 3 ? machiningProjection(d).warnings : []),
          ].join(' '),
        ) +
        '</desc>'
      : '') +
    (drill && d.version !== 1 ? drillCaption(d) : '') +
    '\n</svg>\n'
  );
}
