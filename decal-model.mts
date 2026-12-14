import type { Design } from './model.mjs';

export const MAX_DECALS = 12;
export const MAX_DECAL_TEXT = 32;
const glyphs: Readonly<Record<string, string>> = Object.freeze({
  '0': 'ehjlphe',
  '1': '4c4444e',
  '2': 'eh1248v',
  '3': 'u11e11u',
  '4': '26aiv22',
  '5': 'vggu11u',
  '6': 'egguhhe',
  '7': 'v124888',
  '8': 'ehhehhe',
  '9': 'ehhf11e',
  A: 'ehhvhhh',
  B: 'uhhuhhu',
  C: 'ehggghe',
  D: 'uhhhhhu',
  E: 'vgguggv',
  F: 'vgguggg',
  G: 'ehgnhhf',
  H: 'hhhvhhh',
  I: 'e44444e',
  J: '7222iic',
  K: 'hikokih',
  L: 'ggggggv',
  M: 'hrllhhh',
  N: 'hpljhhh',
  O: 'ehhhhhe',
  P: 'uhhuggg',
  Q: 'ehhhlid',
  R: 'uhhukih',
  S: 'fgge11u',
  T: 'v444444',
  U: 'hhhhhhe',
  V: 'hhhhha4',
  W: 'hhhllrh',
  X: 'hha4ahh',
  Y: 'hha4444',
  Z: 'v1248gv',
  a: '00e1fhf',
  b: 'ggmphhu',
  c: '00ehghe',
  d: '11djhhf',
  e: '00ehvge',
  f: '698s888',
  g: '00fhf1e',
  h: 'ggmphhh',
  i: '40c444e',
  j: '20622ic',
  k: 'ggikoki',
  l: 'c44444e',
  m: '00qllhh',
  n: '00mphhh',
  o: '00ehhhe',
  p: '00uhugg',
  q: '00fhf11',
  r: '00mpggg',
  s: '00fge1u',
  t: '88s8896',
  u: '00hhhjd',
  v: '00hhha4',
  w: '00hhlla',
  x: '00ha4ah',
  y: '00hhf1e',
  z: '00v248v',
  ' ': '0000000',
  '.': '00000cc',
  ',': '0000c48',
  '-': '000v000',
  '+': '044v440',
  '!': '4444404',
  '?': 'eh12404',
  '&': 'cik8lid',
  "'": '4480000',
  ':': '0cc0cc0',
  _: '000000v',
  '/': '11248gg',
  '(': '2488842',
  ')': '8422248',
});
const shapes = Object.freeze({
  circle: 'M5 0A5 5 0 1 0 5 10A5 5 0 1 0 5 0Z',
  square: 'M0 0H10V10H0Z',
  heart: 'M5 10C3 7 0 5 0 3C0 0 3 -1 5 2C7 -1 10 0 10 3C10 5 7 7 5 10Z',
  star: 'M5 0L6.5 3.5L10 3.8L7.3 6.2L8.2 10L5 7.9L1.8 10L2.7 6.2L0 3.8L3.5 3.5Z',
  smile:
    'M5 0A5 5 0 1 0 5 10A5 5 0 1 0 5 0ZM3 2A.7 .7 0 1 0 3 3.4A.7 .7 0 1 0 3 2ZM7 2A.7 .7 0 1 0 7 3.4A.7 .7 0 1 0 7 2ZM2 5.5Q5 8.8 8 5.5Q7.5 8.6 5 8.6Q2.5 8.6 2 5.5Z',
});
export type DecalShape = keyof typeof shapes;
export const DECAL_SHAPES = Object.keys(shapes);
export const DECAL_TEXT_CHARACTERS = Object.keys(glyphs).sort().join('');
interface Placement {
  id: string;
  x: number;
  y: number;
  size: number;
  angle: number;
  color: string;
  opacity: number;
}
export type PanelDecal = Placement &
  (
    | { kind: 'text'; text: string; align: 'left' | 'center' | 'right' }
    | { kind: 'shape'; shape: DecalShape }
  );
function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw Error('Invalid panel decal.');
  return value as Record<string, unknown>;
}
function measured(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw Error('Invalid decal ' + label + '.');
  return value;
}
function isShape(value: unknown): value is DecalShape {
  return typeof value === 'string' && Object.hasOwn(shapes, value);
}
export function normalizeDecals(raw: unknown): PanelDecal[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_DECALS) throw Error('Invalid decal list.');
  const entries: unknown[] = raw,
    ids = new Set<string>();
  return entries.map((entry): PanelDecal => {
    const v = object(entry),
      kind = v['kind'],
      id = v['id'],
      color = v['color'];
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id))
      throw Error('Invalid or duplicate decal ID.');
    ids.add(id);
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))
      throw Error('Invalid decal color.');
    const allowed = ['id', 'kind', 'x', 'y', 'size', 'angle', 'color', 'opacity'];
    if (kind === 'text') allowed.push('text', 'align');
    else if (kind === 'shape') allowed.push('shape');
    else throw Error('Invalid decal kind.');
    if (Object.keys(v).some((key) => !allowed.includes(key))) throw Error('Unknown decal field.');
    const placement = {
      id,
      x: measured(v['x'], -100, 100, 'X'),
      y: measured(v['y'], -100, 100, 'Y'),
      size: measured(v['size'], 0.125, 12, 'size'),
      angle: measured(v['angle'], -180, 180, 'angle'),
      color: color.toLowerCase(),
      opacity: measured(v['opacity'], 0, 1, 'opacity'),
    };
    if (kind === 'text') {
      const text = v['text'],
        align = v['align'];
      if (
        typeof text !== 'string' ||
        !text.trim() ||
        text.length > MAX_DECAL_TEXT ||
        Array.from(text).some((character) => !Object.hasOwn(glyphs, character))
      )
        throw Error(
          'Use 1–32 supported retro lettering characters (letters, numbers and common punctuation).',
        );
      if (align !== 'left' && align !== 'center' && align !== 'right')
        throw Error('Invalid decal alignment.');
      return { kind, text, align, ...placement };
    }
    const shape = v['shape'];
    if (!isShape(shape)) throw Error('Unknown decal shape.');
    return { kind, shape, ...placement };
  });
}
export function hasPanelArtwork(design: Design): boolean {
  return Boolean(design.panelPattern ?? design.decals?.length);
}
export function decalLabel(decal: PanelDecal): string {
  return decal.kind === 'text' ? decal.text : decal.shape;
}
interface DecalPrimitive {
  id: string;
  label: string;
  path: string;
  transform: string;
  color: string;
  opacity: number;
}
export function decalPrimitive(decal: PanelDecal): DecalPrimitive {
  const prefix = 'translate(' + decal.x + ' ' + decal.y + ') rotate(' + decal.angle + ') ';
  const base = {
    id: decal.id,
    label: decalLabel(decal),
    color: decal.color,
    opacity: decal.opacity,
  };
  if (decal.kind === 'shape')
    return {
      ...base,
      path: shapes[decal.shape],
      transform: prefix + 'scale(' + decal.size / 10 + ') translate(-5 -5)',
    };
  let path = '';
  Array.from(decal.text).forEach((character, i) => {
    const glyph = glyphs[character];
    if (glyph === undefined) throw Error('Unsupported decal glyph.');
    Array.from(glyph).forEach((row, y) => {
      const mask = parseInt(row, 32);
      for (let x = 0; x < 5; x++)
        if ((mask & (16 >> x)) !== 0) path += 'M' + (6 * i + x) + ' ' + y + 'h1v1h-1Z';
    });
  });
  const width = decal.text.length * 6 - 1;
  const anchor = decal.align === 'left' ? 0 : decal.align === 'right' ? -width : -width / 2;
  return {
    ...base,
    path,
    transform: prefix + 'scale(' + decal.size / 7 + ') translate(' + anchor + ' -3.5)',
  };
}
export function decalDefinition(design: Design): string {
  if (!design.decals?.length) return '';
  const p = design.panel;
  return (
    '<defs><clipPath id="panel-decal-clip"><rect width="' +
    p.width +
    '" height="' +
    p.depth +
    '" rx="' +
    p.radius +
    '"/></clipPath></defs>\n'
  );
}
export function decalSvg(design: Design): string {
  if (!design.decals?.length) return '';
  return (
    '<g data-panel-decals="true" clip-path="url(#panel-decal-clip)" pointer-events="none">' +
    design.decals
      .map((decal) => {
        const p = decalPrimitive(decal);
        return (
          '<g data-decal="' +
          p.id +
          '" transform="' +
          p.transform +
          '"><title>' +
          p.label.replaceAll('&', '&amp;') +
          '</title><path d="' +
          p.path +
          '" fill="' +
          p.color +
          '" opacity="' +
          p.opacity +
          '" fill-rule="evenodd"/></g>'
        );
      })
      .join('') +
    '</g>\n'
  );
}
