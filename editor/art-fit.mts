import type { ArtFace } from './art-masks.mjs';
import { groupBounds, placement, targets, validateLayer, type ArtLayer } from './art-model.mjs';
import { facePrint, type PrintSettings } from './art-print.mjs';
import type { ArtSource } from './art-sources.mjs';

// Use the original, uncropped dimensions. Rotation and clipping do not
// change pixel density, and a stretched image is limited by its weaker axis.
export function imagePpi(source: ArtSource, layer: ArtLayer) {
  const ppi = Math.min(source.pixelWidth / layer.width, source.pixelHeight / layer.height);
  // Rotation and rescaling can leave an exact integer a few machine steps low.
  const nearest = Math.round(ppi);
  return Math.abs(ppi - nearest) <= 4 * Number.EPSILON * ppi ? nearest : ppi;
}

// Project each face onto the image axes, using exactly the same center and
// reflection as the SVG renderer. The rectangular envelope is conservative
// for openings, rounded corners and shaped sides. No pixel alpha is sampled.
export function layerBounds(layer: ArtLayer, face: ArtFace, faces: ArtFace[]) {
  const { x, y, flip } = placement(layer, face, faces);
  const angle = ((flip ? -1 : 1) * layer.angle * Math.PI) / 180;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const a = Math.abs(c),
    b = Math.abs(s);
  const dx = face.width / 2 - x,
    dy = face.height / 2 - y;
  const u = Math.abs(c * dx + s * dy),
    v = Math.abs(c * dy - s * dx);
  const w = (a * face.width + b * face.height) / 2,
    h = (b * face.width + a * face.height) / 2;
  const halfWidth = layer.width * (0.5 - layer.crop / 100),
    halfHeight = layer.height * (0.5 - layer.crop / 100);
  function required(extra: number) {
    const extension = (a + b) * extra;
    return { width: 2 * (u + w + extension), height: 2 * (v + h + extension) };
  }
  function covers(extra: number) {
    const size = required(extra);
    return size.width / 2 <= halfWidth + 1e-8 && size.height / 2 <= halfHeight + 1e-8;
  }
  // A separating axis in either rectangle means even their boxes do not overlap.
  const outside =
    u >= w + halfWidth ||
    v >= h + halfHeight ||
    Math.abs(dx) >= face.width / 2 + a * halfWidth + b * halfHeight ||
    Math.abs(dy) >= face.height / 2 + b * halfWidth + a * halfHeight;
  return { x, y, c, s, required, covers, outside };
}

function extension(print: PrintSettings, face: ArtFace) {
  const edge = facePrint(print, face.id);
  return edge.bleed + edge.wrap;
}

export function imageCoverage(layer: ArtLayer, faces: ArtFace[], print: PrintSettings) {
  return layer.faces.map((id) => {
    const face = faces.find((f) => f.id === id);
    if (!face) return { name: id, state: 'unavailable' } as const;
    const area = layerBounds(layer, face, faces);
    const extra = extension(print, face);
    const state = area.outside
      ? 'outside'
      : !area.covers(0)
        ? 'partial'
        : !extra
          ? 'trim'
          : area.covers(extra)
            ? 'extended'
            : 'short';
    return { name: face.name, state } as const;
  });
}

export type ImageFit = 'fit' | 'fill' | 'bleed';
export function sizeImage(layer: ArtLayer, faces: ArtFace[], print: PrintSettings, mode: ImageFit) {
  const source = layer.source;
  if (!source || layer.kind !== 'image') throw Error('Choose an image layer.');
  if (layer.locked) throw Error('Unlock the image first.');
  if (layer.hidden || !layer.opacity) throw Error('Show the image and increase its opacity first.');
  const selected = faces.filter((f) => layer.faces.includes(f.id));
  if (selected.length !== layer.faces.length)
    throw Error('Restore or unlink unavailable surfaces before sizing the image.');
  const centered = { ...layer, x: 0, y: 0 };
  const visible = 1 - layer.crop / 50;
  const w = source.pixelWidth * visible,
    h = source.pixelHeight * visible;
  function scale() {
    if (mode === 'fit') {
      const box = groupBounds(targets(layer, selected), faces);
      const angle = (layer.angle * Math.PI) / 180;
      const a = Math.abs(Math.cos(angle)),
        b = Math.abs(Math.sin(angle));
      return Math.min(box.width / (a * w + b * h), box.height / (b * w + a * h));
    }
    // All linked panels share one image and a common origin. Keep that
    // origin even if different faces need different bleed or wrap margins.
    return Math.max(
      ...selected.map((face) => {
        const size = layerBounds(centered, face, selected).required(
          mode === 'bleed' ? extension(print, face) : 0,
        );
        return Math.max(size.width / w, size.height / h);
      }),
    );
  }
  const ratio = scale();
  return validateLayer({
    ...centered,
    width: source.pixelWidth * ratio,
    height: source.pixelHeight * ratio,
  });
}
