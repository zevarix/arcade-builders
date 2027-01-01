import { at, segmentDistance, type Point } from '../model.mjs';
import { zipLimits, type ZipEntry } from './archive.mjs';
import { storeArtZip } from './art-archive.mjs';
import { artContains, type ArtFace } from './art-masks.mjs';
import { outlinesTouch } from './outline-math-intersections.mjs';
import { imagePpi, layerBounds } from './art-fit.mjs';
import { bounds, type ArtDocument, type ArtLayer } from './art-model.mjs';
import { printExtent, printLayout, type PrintPage } from './art-print-layout.mjs';
import type { ArtSource, ArtSources } from './art-sources.mjs';
import type { ArtHeldFace } from './artwork-develop.mjs';
import { bandSvg } from './artwork-proof.mjs';
import { tileRegistrationSvg } from './artwork-tiles.mjs';
import { escapeText } from './plan-document.mjs';

export interface PrintJob {
  faces: ArtFace[];
  artwork: ArtDocument;
  revision: string;
  sources: Pick<ArtSources, 'has' | 'original' | 'preview' | 'blob'>;
  warnings?: string[];
  held?: ArtHeldFace[];
  // Same local, unmasked layer renderer as the editor. Every repeated
  // rendering in a document needs a distinct namespace for its SVG ids.
  render: (face: ArtFace, urls: Map<string, string>, prefix: string, extra: number) => string;
}

const printLimit = zipLimits.print.bytes;
const large =
  'Print package exceeds 256 MiB. Choose panel files only, reduce the page count or hide unneeded images.';
const n = (value: number) => String(Number(value.toFixed(8)));
const sequence = (i: number) => String(i + 1).padStart(3, '0');
function visible(job: PrintJob, face: ArtFace) {
  return job.artwork.layers.filter(
    (layer) => !layer.hidden && layer.opacity > 0 && layer.faces.includes(face.id),
  );
}

function checkLayer(job: PrintJob, face: ArtFace, layer: ArtLayer) {
  const { x, y, c, s, covers } = layerBounds(layer, face, job.faces);
  const { edges, extra } = printExtent(face, job.artwork.print);
  const solid = layer.kind === 'color' || layer.kind === 'pattern';
  const extendsFill = solid && layer.angle === 0 && !layer.crop && covers(0);
  const full = layer.kind !== 'text' && layer.opacity === 1 && (extendsFill || covers(extra));
  const issues: string[] = [];
  if (layer.kind === 'text') {
    // Check the rotated lettering box and its safety perimeter against the
    // developed contour, including verified openings. Lettering can be cropped
    // intentionally across a seam, so this is advisory.
    const hits = (inset: number) => {
      const w = layer.width / 2 + inset,
        h = layer.height / 2 + inset;
      function point(u: number, v: number): Point {
        return [x + c * u - s * v, y + s * u + c * v];
      }
      const corners = [point(-w, -h), point(w, -h), point(w, h), point(-w, h)];
      if (corners.some(([px, py]) => !artContains(face, px, py))) return true;
      // All corners can clear the trim while a narrow through hole or
      // re-entrant edge intersects the middle of the lettering.
      const edges = corners.map((a, i) => ({ a, b: at(corners, (i + 1) % 4), radius: 0 }));
      const inside = ([px, py]: Point) =>
        Math.abs(c * (px - x) + s * (py - y)) <= w && Math.abs(c * (py - y) - s * (px - x)) <= h;
      const crosses = (shape: Point[]) =>
        shape.some((a, i) => {
          const b = at(shape, (i + 1) % shape.length);
          return (
            inside(a) || edges.some((edge) => segmentDistance(edge, { a, b, radius: 0 }) === 0)
          );
        });
      if (face.outline) {
        if (
          outlinesTouch(
            face.outline,
            corners.map(([x, y]) => ({ x, y })),
          )
        )
          return true;
      } else if (face.profile && crosses(face.profile)) return true;
      return face.openings.some(({ verified, bore, window: opening }) => {
        if (!verified) return false;
        if (bore)
          return inside(bore.a) || edges.some((edge) => segmentDistance(edge, bore) <= bore.radius);
        if (!opening) return false;
        const { x: left, y: top, width, height } = opening;
        return crosses([
          [left, top],
          [left + width, top],
          [left + width, top + height],
          [left, top + height],
        ]);
      });
    };
    const name = '“' + layer.text + '”';
    if (layer.crop || hits(0)) issues.push(name + ' may be clipped at trim or an opening.');
    else if (edges.safe && hits(edges.safe)) issues.push(name + ' may enter the safe inset.');
  }
  return { issues, full, opaque: full && (solid || layer.source?.type === 'image/jpeg') };
}

export function preflight(job: PrintJob) {
  const print = job.artwork.print;
  const layout = printLayout(job.faces, print);
  const warnings = [...(job.warnings ?? [])],
    errors: string[] = [];
  const heldFaces = job.held ?? [];
  for (const held of heldFaces) {
    const note = 'Withheld closure · ' + held.partId + ' · ' + held.reason;
    if (!warnings.includes(note)) warnings.push(note);
  }
  let embeddedBytes = 0;
  const panels = job.faces.map((face, index) => {
    const { edges, extra, width, height } = printExtent(face, print);
    const issues = [...face.warnings];
    const images: { id: string; name: string; ppi: number }[] = [];
    const layers = visible(job, face);
    const copies =
      1 +
      (print.panelsOnly
        ? 0
        : layout.pages.filter((p) => p.pieces.some((piece) => piece.id === face.id)).length);
    let covered = false,
      opaque = false;
    for (const layer of layers) {
      const check = checkLayer(job, face, layer);
      issues.push(...check.issues);
      covered ||= check.full;
      opaque ||= check.opaque;
      const image = layer.source;
      if (!image) continue;
      const ppi = imagePpi(image, layer);
      images.push({ id: image.id, name: image.name, ppi });
      if (ppi < print.ppi)
        issues.push(image.name + ' is ' + Math.floor(ppi) + ' ppi, below ' + print.ppi + ' ppi.');
      if (!job.sources.has(image))
        errors.push(face.name + ' · Relink missing original ' + image.name + ' or hide its layer.');
      else
        embeddedBytes +=
          copies * 4 * Math.ceil(job.sources.blob(image).size / 3) +
          (job.sources.preview(image)?.length ?? 0);
    }
    if (!layers.length && !face.controller?.panelPattern && !face.controller?.decals?.length)
      issues.push('No visible Artwork layers. Check the proof.');
    else if (!covered)
      issues.push(
        extra
          ? 'Bleed or wrap may be uncovered. Extend background beyond trim.'
          : 'Check for unprinted areas near trim.',
      );
    else if (!opaque) issues.push('Check image transparency for coverage gaps.');
    if (edges.safe * 2 >= Math.min(face.width, face.height))
      issues.push('Safe inset leaves no clear center.');
    const verified = face.openings.filter((o) => o.verified).map((o) => o.name),
      omitted = face.openings.filter((o) => !o.verified).map((o) => o.name);
    if (omitted.length) issues.push('Unverified cuts omitted · ' + omitted.join(', ') + '.');
    if (!edges.cuts) issues.push('Cut file disabled for this face.');
    warnings.push(...issues.map((issue) => face.name + ' · ' + issue));
    const stem =
      String(index + 1).padStart(2, '0') + '-' + face.id.toLowerCase().replaceAll('_', '-');
    return {
      id: face.id,
      partId: face.partId ?? face.id,
      ...(face.code ? { code: face.code } : {}),
      development: face.development ?? 'planar',
      name: face.name,
      orientation: face.orientation,
      revision: job.revision,
      stem,
      finishedWidth: face.width,
      finishedHeight: face.height,
      width,
      height,
      extra,
      edges,
      images,
      verified,
      omitted,
      warnings: issues,
    };
  });
  if (embeddedBytes > printLimit) errors.push(large);
  return { ...layout, panels, heldFaces, warnings, errors };
}

type Panel = ReturnType<typeof preflight>['panels'][number];
function svg(title: string, width: number, height: number, body: string, scale = 1) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(width)}in" height="${n(height)}in" viewBox="0 0 ${n(width * scale)} ${n(height * scale)}"><title>${escapeText(title)}</title>${body}</svg>`;
}
function label(p: Panel) {
  return `${p.name} (${p.partId}) · ${p.orientation} · ${n(p.finishedWidth)} × ${n(p.finishedHeight)} in · ${p.revision}`;
}
function panelSvg(p: Panel, role: string, body: string) {
  return svg(
    `${label(p)} · ${role} · 1:1`,
    p.width,
    p.height,
    `<g transform="translate(${n(p.extra)} ${n(p.extra)})">${body}</g>`,
  );
}
const trim = (f: ArtFace) => `<path id="trim" d="${f.path}"/>`;
function cuts(face: ArtFace) {
  return (
    '<g id="verified-cuts" fill="none" stroke="#101010" stroke-width=".01">' +
    trim(face) +
    face.openings
      .filter((o) => o.verified)
      .map((o) => `<path d="${o.path}"><title>${escapeText(o.name)}</title></path>`)
      .join('') +
    '</g>'
  );
}
function guides(face: ArtFace, panel: Panel) {
  const contour = [face.path, ...face.openings.filter((o) => o.verified).map((o) => o.path)].join(
      ' ',
    ),
    outside = `M-${n(panel.extra)} -${n(panel.extra)}h${n(panel.width)}v${n(panel.height)}h-${n(panel.width)}Z ${face.path}`,
    band = (name: string, inside: boolean, ext: number, color: string) =>
      bandSvg(
        name + '-mask',
        inside ? contour : outside,
        inside ? contour : face.path,
        ext,
        color,
        '.36',
        `id="${name}"`,
      );
  return (
    '<g fill="none" stroke-width=".015">' +
    band('bleed', false, panel.extra, '#d38607') +
    band('wrap', false, panel.edges.wrap, '#3943ce') +
    band('safe', true, panel.edges.safe, '#d6375a') +
    '<g stroke="#081e51">' +
    trim(face) +
    '</g>' +
    face.openings
      .map(
        (o) =>
          `<path stroke="${o.verified ? '#006459' : '#a04110'}" ${o.verified ? '' : 'stroke-dasharray=".1 .07" '}d="${o.path}"><title>${escapeText(o.name)}</title></path>`,
      )
      .join('') +
    '</g>'
  );
}

function proof(
  job: PrintJob,
  panels: Panel[],
  heldFaces: readonly ArtHeldFace[],
  urls: Map<string, string>,
) {
  const box = bounds(job.faces),
    scale = Math.min(836 / box.width, 744 / box.height),
    rowStep = job.faces.length <= 18 ? 40 : 28,
    ts = rowStep >= 34 ? 16 : 13,
    ss = rowStep >= 34 ? 14 : 11,
    canvasH = Math.max(
      900,
      Math.ceil((122 + job.faces.length * rowStep + (heldFaces.length ? 48 : 24)) / 100) * 100,
    ),
    t = (x: number, y: number, sz: number, body: string, extra = '') =>
      `<text x="${n(x)}" y="${n(y)}" font-size="${sz}"${extra}>${body}</text>`,
    content = [
      `<rect width="1400" height="${canvasH}" fill="white"/><g font-family="Arial, sans-serif" fill="#172237">`,
      t(32, 44, 28, 'Artwork proof · scaled preview', ' font-weight="bold"'),
      t(
        32,
        76,
        17,
        `Do not cut or print to scale · Previews only · Inches · ${escapeText(job.revision)}`,
      ),
    ];
  for (const [index, face] of job.faces.entries()) {
    const panel = at(panels, index),
      key = 'proof-' + index,
      x = 32 + (face.x - box.x) * scale,
      y = 112 + (face.y - box.y) * scale,
      holes = face.openings
        .filter((o) => o.verified)
        .map((o) => o.path)
        .join(' '),
      row = 122 + index * rowStep;
    content.push(
      `<g transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})"><defs><clipPath id="${key}"><path clip-rule="evenodd" d="${face.path} ${holes}"/></clipPath></defs>` +
        `<g clip-path="url(#${key})"><path fill="#e6eaf0" d="${face.path}"/>${job.render(face, urls, key, 0)}</g>` +
        `<path d="${face.path} ${holes}" stroke="#354865" fill="none" stroke-width="${n(1 / scale)}"/></g>` +
        `<circle cx="${n(x + 13)}" cy="${n(y + 13)}" r="11" fill="#172237"/>` +
        t(x + 13, y + 18, 14, String(index + 1), ' text-anchor="middle" fill="white"') +
        t(
          900,
          row,
          ts,
          `${index + 1} · ${escapeText(face.name)} [${escapeText(panel.partId)}] · ${n(panel.finishedWidth)} × ${n(panel.finishedHeight)}`,
          ' font-weight="bold"',
        ) +
        t(900, row + Math.round(rowStep * 0.42), ss, escapeText(face.orientation)),
    );
  }
  if (heldFaces.length)
    content.push(
      t(
        900,
        142 + job.faces.length * rowStep,
        13,
        `Withheld closures (${heldFaces.length}): ${escapeText(heldFaces.map((h) => h.partId).join(', '))}`,
        ' font-weight="bold" fill="#9a3412"',
      ),
    );
  return svg('Scaled artwork proof', 14, canvasH / 100, content.join('') + '</g>', 100);
}

function stockSheet(
  job: PrintJob,
  page: PrintPage,
  urls: Map<string, string>,
  index: number,
  total: number,
) {
  const tile = job.artwork.print.mode === 'tile';
  const pieces = page.pieces.map((place, i) => {
    const face = job.faces.find((f) => f.id === place.id);
    if (!face) throw Error('Print layout changed. Prepare it again.');
    const { extra, height } = printExtent(face, job.artwork.print),
      prefix = 'piece-' + i;
    return (
      `<defs><clipPath id="${prefix}"><rect x="${n(place.x)}" y="${n(place.y)}" width="${n(place.width)}" height="${n(place.height)}"/></clipPath></defs>` +
      `<g clip-path="url(#${prefix})"><title>${escapeText(face.name)}</title>` +
      `<g transform="translate(${n(place.x - place.offsetX)} ${n(place.y - place.offsetY)}) ${place.rotated ? `translate(${n(height)} 0) rotate(90) ` : ''}translate(${n(extra)} ${n(extra)})">${job.render(face, urls, prefix, extra)}</g></g>` +
      (tile
        ? tileRegistrationSvg(
            page,
            place,
            face,
            job.artwork.print.margin,
            job.artwork.print.gap,
            index,
            total,
          )
        : '')
    );
  });
  return svg(
    `${job.artwork.print.mode} ${index + 1} · ${job.revision} · 1:1`,
    page.width,
    page.height,
    pieces.join(''),
  );
}
const check = svg(
  'Scale check · 1:1',
  5,
  2,
  '<g stroke="black" fill="none" stroke-width=".01">' +
    '<path d="M.25 .4h1 M.25 .3v.2 M1.25 .3v.2 M4.65 .4v1 M4.55 .4h.2 M4.55 1.4h.2"/>' +
    '<path d="M.25 1.2h' +
    n(100 / 25.4) +
    ' M.25 1.1v.2 M' +
    n(0.25 + 100 / 25.4) +
    ' 1.1v.2"/></g>' +
    '<g font-family="sans-serif" font-size=".17"><text x=".25" y=".79">1 in · horizontal and vertical</text><text x=".25" y="1.6">100 mm · measure center to center</text></g>',
);

export async function printPackage(job: PrintJob): Promise<Blob> {
  const plan = preflight(job);
  if (plan.errors.length) throw Error(plan.errors.join(' '));
  const print = job.artwork.print;
  const entries: ZipEntry[] = [];
  const utf8 = new TextEncoder();
  let bytes = 22;
  function add(name: string, value: string) {
    if (value.length + bytes > printLimit) throw Error(large);
    const data = utf8.encode(value);
    bytes += data.byteLength + 76 + name.length * 2;
    if (bytes > printLimit) throw Error(large);
    entries.push({ name, data });
  }
  const refs = new Map<string, ArtSource>();
  for (const face of job.faces)
    for (const { source } of visible(job, face)) if (source) refs.set(source.id, source);
  const urls = new Map<string, string>();
  for (const ref of refs.values()) {
    const preview = job.sources.preview(ref);
    if (!preview) throw Error('Relink missing preview for ' + ref.name + '.');
    urls.set(ref.id, preview);
  }
  add('proof.svg', proof(job, plan.panels, plan.heldFaces, urls));
  add('scale-check.svg', check);
  // Only the scaled proof uses the preview cache.
  for (const ref of refs.values()) urls.set(ref.id, await job.sources.original(ref));
  for (const [index, face] of job.faces.entries()) {
    const panel = at(plan.panels, index);
    add(
      panel.stem + '-print.svg',
      panelSvg(panel, 'Artwork', job.render(face, urls, 'panel', panel.extra)),
    );
    add(panel.stem + '-guides.svg', panelSvg(panel, 'Editable guides', guides(face, panel)));
    if (panel.edges.cuts)
      add(
        panel.stem + '-cuts.svg',
        panelSvg(panel, 'Artwork trim and measured openings', cuts(face)),
      );
  }
  if (!print.panelsOnly)
    for (const [index, page] of plan.pages.entries()) {
      add(
        print.mode + '-' + sequence(index) + '.svg',
        stockSheet(job, page, urls, index, plan.pages.length),
      );
    }
  add(
    'print-plan.json',
    JSON.stringify(
      { version: 1, units: 'in', revision: job.revision, settings: print, ...plan },
      null,
      2,
    ) + '\n',
  );
  const readme = [
    'Arcade Builders · Artwork · ' + job.revision,
    'Print scale-check.svg at 100% (no fit, shrink or borderless scaling) and measure both axes first.',
    'Print SVGs embed original images and any metadata; review before sharing. proof.svg uses previews (gray = unprinted stock); verify fonts on the destination computer.',
    'Print -print.svg at 1:1. Align -guides.svg to check trim, red safe inset, violet wrap and gold bleed (dashed = guides only).',
    'Optional -cuts.svg contains graphic trim and modeled through openings only — verify against the build; never use for drilling or machining.',
    'Confirm non-printable margins, stock, color profile, wrap, resolution and cutting with your print shop. print-plan.json lists inches from top-left; rotated pieces turn 90° clockwise.',
    ...(print.panelsOnly
      ? ['Panels only requested; layout estimates stock.']
      : ['Print either the numbered stock sheets or individual panel files, not both.']),
    ...(print.mode === 'tile'
      ? [
          'Trim along corner ticks and align tiles left-to-right, top-to-bottom. Tile offsets, grid positions and overlap are in print-plan.json.',
        ]
      : []),
    ...(plan.heldFaces.length
      ? [
          '',
          'Withheld corner closures (excluded from print, cut and media totals):',
          ...plan.heldFaces.map((h) => h.partId + ' · ' + h.reason),
        ]
      : []),
    '',
    ...plan.panels.map((p) => p.stem + ' · ' + label(p)),
    '',
    ...plan.warnings,
  ];
  add('readme.txt', readme.join('\n') + '\n');
  return storeArtZip(entries);
}
