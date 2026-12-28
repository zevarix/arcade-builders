import { panelPatternTile, type Design } from '../model.mjs';
import { decalDefinition, decalSvg } from '../decal-model.mjs';
import { escapeText } from './plan-document.mjs';
import { placement, type ArtDocument, type ArtLayer } from './art-model.mjs';
import type { ArtFace } from './art-masks.mjs';
import { isFace } from './surface-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';

export function label(layer: ArtLayer) {
  if (layer.kind === 'image') return layer.source?.name ?? 'Image';
  if (layer.kind === 'text') return layer.text || 'Lettering';
  return layer.kind === 'color' ? 'Solid color' : 'Stripes';
}
export function layerTransform(layer: ArtLayer, face: ArtFace, faces: ArtFace[]) {
  const { x, y, flip } = placement(layer, face, faces);
  return `translate(${x} ${y}) scale(${flip ? -1 : 1} 1) rotate(${layer.angle})`;
}

function renderLayer(
  layer: ArtLayer,
  face: ArtFace,
  faces: ArtFace[],
  urls: Map<string, string>,
  prefix: string,
  extension: number,
) {
  const id = prefix + '-' + layer.id;
  const { width: w, height: h, kind, color } = layer;
  const half = w / 2,
    top = h / 2,
    crop = layer.crop / 100;
  const origin = placement(layer, face, faces);
  const pad =
    !layer.angle &&
    !crop &&
    origin.x <= half &&
    origin.y <= top &&
    origin.x + half >= face.width &&
    origin.y + top >= face.height
      ? extension
      : 0;
  const rect = `x="${-half - pad}" y="${-top - pad}" width="${w + 2 * pad}" height="${h + 2 * pad}"`;
  let content: string;
  if (kind === 'image' && layer.source) {
    const href = urls.get(layer.source.id);
    if (href) {
      if (!/^(?:data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+|blob:[^"'<>&]+)$/.test(href))
        throw Error('Invalid image source.');
      content = `<image href="${href}" x="${-half}" y="${-top}" width="${w}" height="${h}" preserveAspectRatio="none"/>`;
    } else
      content = `<rect ${rect} fill="#744855"/><path d="M${-half} ${-top}L${half} ${top} M${-half} ${top}L${half} ${-top}" stroke="#fff" stroke-width=".08"/>`;
  } else if (kind === 'text') {
    const text = escapeText(layer.text);
    content = `<text text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="${h}" y="${h * 0.34}" textLength="${w}" lengthAdjust="spacingAndGlyphs" fill="${color}">${text}</text>`;
  } else if (kind === 'pattern') {
    const size = layer.spacing;
    content = `<defs><pattern id="${id}-stripes" patternUnits="userSpaceOnUse" width="${size}" height="${size}" patternTransform="rotate(35)"><rect width="${size}" height="${size}" fill="${color}"/><rect width="${size * 0.34}" height="${size}" fill="${layer.accent}"/></pattern></defs><rect ${rect} fill="url(#${id}-stripes)"/>`;
  } else content = `<rect ${rect} fill="${color}"/>`;
  if (crop) {
    const ratio = 1 - 2 * crop;
    content = `<defs><clipPath id="${id}-crop"><rect x="${-half * ratio}" y="${-top * ratio}" width="${w * ratio}" height="${h * ratio}"/></clipPath></defs><g clip-path="url(#${id}-crop)">${content}</g>`;
  }
  return `<g data-layer="${layer.id}" transform="${layerTransform(layer, face, faces)}" opacity="${layer.opacity}">${content}</g>`;
}

function controllerBase(design: Design, id: string) {
  const tile = panelPatternTile(design);
  if (!tile) return '';
  const bands = tile.rects
    .map(
      (r) =>
        `<rect x="${r.x}" width="${r.width}" height="1" fill="${r.color}" opacity="${r.opacity}"/>`,
    )
    .join('');
  return `<defs><pattern id="${id}-base" patternUnits="userSpaceOnUse" width="${tile.width}" height="1" patternTransform="${tile.transform}">${bands}</pattern></defs><rect width="${design.panel.width}" height="${design.panel.depth}" fill="url(#${id}-base)"/>`;
}

// The unmasked artwork is shared with the print packager. Preview controls
// and physical materials are deliberately outside the ink group.
export function renderArtwork(
  art: ArtDocument,
  faces: ArtFace[],
  design: Design,
  cabinet?: Cabinet,
) {
  return (face: ArtFace, urls: Map<string, string>, prefix: string, extension = 0) => {
    const controller =
      face.controller ??
      (face.id === 'controller' ? (cabinet?.source?.design ?? design) : undefined);
    let body = controller ? controllerBase(controller, prefix) : '';
    const legacy = controller?.panelImage?.id;
    const rows = art.layers.filter((l) => l.faces.includes(face.id) && !l.hidden && l.opacity > 0);
    const migrated = legacy && rows[0]?.source?.id === legacy ? rows[0] : undefined;
    const layer = (l: ArtLayer) => renderLayer(l, face, faces, urls, prefix, extension);
    if (migrated) body += layer(migrated);
    if (controller?.decals)
      body += (decalDefinition(controller) + decalSvg(controller)).replaceAll(
        'panel-decal-clip',
        prefix + '-decals',
      );
    return (
      body +
      rows
        .filter((row) => row !== migrated)
        .map(layer)
        .join('')
    );
  };
}
export function previewBody(
  face: ArtFace,
  body: string,
  id: string,
  design: Design,
  cabinet: Cabinet | undefined,
  openings: boolean,
  guides: boolean,
) {
  const fill = face.controller
    ? face.controller.panel.color
    : face.id === 'controller'
      ? (cabinet?.source?.design ?? design).panel.color
      : isFace(face.id)
        ? (cabinet?.surfaces?.faces[face.id].color ?? '#43485b')
        : '#43485b';
  const holes = openings ? face.openings.filter((x) => x.verified) : [];
  const cuts = holes.map((x) => `<path d="${x.path}" fill="black"/>`).join('');
  // Screen-space double stroke keeps the boundary visible against both
  // a dark face and a pale work area. The print path uses renderArtwork.
  const edges = holes
    .map(
      ({ path }) =>
        `<g class="art-cutout" fill="none" pointer-events="none"><path d="${path}" stroke="#101820" stroke-width="3" vector-effect="non-scaling-stroke"/><path d="${path}" stroke="#fff" stroke-width="1.25" vector-effect="non-scaling-stroke"/></g>`,
    )
    .join('');
  const guidesSvg = guides
    ? face.openings
        .filter((x) => !x.verified)
        .map(
          (o) =>
            `<path d="${o.path}" fill="#ffbc4b" fill-opacity=".12" stroke="#ffbc4b" stroke-dasharray=".22 .13" stroke-width=".07"><title>${escapeText(o.name)}</title></path>`,
        )
        .join('')
    : '';
  return `<defs><clipPath id="${id}-outline"><path d="${face.path}"/></clipPath>${cuts ? `<mask id="${id}-holes" maskUnits="userSpaceOnUse" x="0" y="0" width="${face.width}" height="${face.height}"><rect width="${face.width}" height="${face.height}" fill="white"/>${cuts}</mask>` : ''}</defs><g clip-path="url(#${id}-outline)"><g${cuts ? ` mask="url(#${id}-holes)"` : ''}><path fill="${fill}" d="${face.path}"/>${body}</g>${edges}${guidesSvg}</g>`;
}
