import { imageHeader } from './image-assets.mjs';

export const names = {
  left: 'Left side',
  right: 'Right side',
  front: 'Front',
  back: 'Back',
  deck: 'Control deck',
  display: 'Display panel',
  marquee: 'Marquee',
  underside: 'Overhang',
  top: 'Top',
  base: 'Base',
};
export type Face = keyof typeof names;
export const textures = {
  plain: 'Plain',
  walnut: 'Walnut',
  birch: 'Birch',
  carbon: 'Carbon fiber',
  steel: 'Brushed steel',
};
export type Texture = keyof typeof textures;
export const isFace = (key: string): key is Face => Object.hasOwn(names, key);
export const faces = Object.keys(names).filter(isFace);
export const isTexture = (key: string): key is Texture => Object.hasOwn(textures, key);
export const side = (key: Face) => key === 'left' || key === 'right';
export interface Finish {
  visible: boolean;
  texture: Texture;
  color: string | null;
  art: string | null;
}
export interface Surfaces {
  preview: boolean;
  faces: Record<Face, Finish>;
}
// Normalized data URLs are ASCII. Count the encoded bytes embedded in the file.
export const ART_LIMIT = 16 * 1024 * 1024;
export function artworkBytes(s: Surfaces) {
  return faces.reduce((total, k) => total + (s.faces[k].art?.length ?? 0), 0);
}

export function initialSurfaces(): Surfaces {
  const plain = (visible = false): Finish => ({
    visible,
    texture: 'plain',
    color: null,
    art: null,
  });
  return {
    preview: false,
    faces: {
      left: plain(true),
      right: plain(true),
      front: plain(),
      back: plain(),
      base: plain(),
      top: plain(),
      deck: plain(),
      display: plain(),
      marquee: plain(),
      underside: plain(),
    },
  };
}

function fields(raw: unknown, keys: string[]): Record<string, unknown> {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(raw, k))
  )
    throw Error('Unexpected surface fields.');
  return Object.fromEntries(Object.entries(raw));
}
export function validateSurfaces(raw: unknown, canPreview: boolean): Surfaces {
  const { preview, faces: input } = fields(raw, ['preview', 'faces']);
  if (typeof preview !== 'boolean' || (preview && !canPreview))
    throw Error('Check the controller preview.');
  const rows = fields(input, faces),
    result = initialSurfaces();
  result.preview = preview;
  for (const key of faces) {
    const { visible, texture, color, art } = fields(rows[key], [
      'visible',
      'texture',
      'color',
      'art',
    ]);
    if (
      typeof visible !== 'boolean' ||
      (!visible && side(key)) ||
      typeof texture !== 'string' ||
      !isTexture(texture) ||
      (color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) ||
      (art !== null &&
        (typeof art !== 'string' || !/^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(art)))
    )
      throw Error('Invalid finish on ' + names[key] + '.');
    if (art) {
      const decoded = atob(art.slice('data:image/png;base64,'.length));
      const bytes = new Uint8Array(decoded.length);
      for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
      const { width, height } = imageHeader(bytes, true);
      if (Math.max(width, height) > 1024) throw Error('Surface artwork exceeds 1024 pixels.');
    }
    result.faces[key] = { visible, texture, color, art };
  }
  return result;
}
