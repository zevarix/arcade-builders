import type { Design } from './model.mjs';

export const MAX_DECALS = 12;
export const MAX_DECAL_TEXT = 32;
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,-+!?&':_/()";
const pixels =
  'ehjlphe4c4444eeh1248vu11e11u26aiv22vggu11uegguhhev124888ehhehheehhf11eehhvhhhuhhuhhuehgggheuhhhhhuvgguggvvggugggehgnhhfhhhvhhhe44444e7222iichikokihggggggvhrllhhhhpljhhhehhhhheuhhugggehhhliduhhukihfgge11uv444444hhhhhhehhhhha4hhhllrhhha4ahhhha4444v1248gv00e1fhfggmphhu00ehghe11djhhf00ehvge698s88800fhf1eggmphhh40c444e20622icggikokic44444e00qllhh00mphhh00ehhhe00uhugg00fhf1100mpggg00fge1u88s889600hhhjd00hhha400hhlla00ha4ah00hhf1e00v248v000000000000cc0000c48000v000044v4404444404eh12404cik8lid44800000cc0cc0000000v11248gg24888428422248';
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
export const DECAL_TEXT_CHARACTERS = Array.from(alphabet).sort().join('');
interface Placement {
  id: string;
  x: number;
  y: number;
  size: number;
  angle: number;
  opacity: number;
}
export type PanelDecal = Placement &
  (
    | { kind: 'text'; text: string; align: 'left' | 'center' | 'right'; color: string }
    | { kind: 'shape'; shape: DecalShape; color: string }
    | { kind: 'emoji'; emoji: string }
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
// Accept one bounded emoji sequence, including presentation selectors, joined
// pictographs, skin tones, flags and keycaps. The device supplies its glyphs.
export function isEmoji(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Array.from(value).length <= 16 &&
    /^(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\u{1F3F4}[\u{E0061}-\u{E007A}]{1,8}\u{E007F}|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\s\S])/u.test(
      value,
    )
  );
}
export const EMOJI_FONT = 'Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif';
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
    const allowed = ['id', 'kind', 'x', 'y', 'size', 'angle', 'opacity'];
    if (kind === 'emoji') allowed.push('emoji');
    else if (kind === 'text') allowed.push('text', 'align', 'color');
    else if (kind === 'shape') allowed.push('shape', 'color');
    else throw Error('Invalid decal kind.');
    if (Object.keys(v).some((key) => !allowed.includes(key))) throw Error('Unknown decal field.');
    const placement = {
      id,
      x: measured(v['x'], -100, 100, 'X'),
      y: measured(v['y'], -100, 100, 'Y'),
      size: measured(v['size'], 0.125, 12, 'size'),
      angle: measured(v['angle'], -180, 180, 'angle'),
    };
    const opacity = measured(v['opacity'], 0, 1, 'opacity');
    if (kind === 'emoji') {
      if (!isEmoji(v['emoji'])) throw Error('Choose or paste one supported emoji sequence.');
      return { kind, emoji: v['emoji'], ...placement, opacity };
    }
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))
      throw Error('Invalid decal color.');
    if (kind === 'text') {
      const text = v['text'],
        align = v['align'];
      if (
        typeof text !== 'string' ||
        !text.trim() ||
        text.length > MAX_DECAL_TEXT ||
        Array.from(text).some((character) => !alphabet.includes(character))
      )
        throw Error(
          'Use 1–32 supported retro lettering characters (letters, numbers and common punctuation).',
        );
      if (align !== 'left' && align !== 'center' && align !== 'right')
        throw Error('Invalid decal alignment.');
      return { kind, text, align, ...placement, color: color.toLowerCase(), opacity };
    }
    const shape = v['shape'];
    if (!isShape(shape)) throw Error('Unknown decal shape.');
    return { kind, shape, ...placement, color: color.toLowerCase(), opacity };
  });
}
export function hasPanelArtwork(design: Design): boolean {
  return Boolean(design.panelImage ?? design.panelPattern ?? design.decals?.length);
}
export function decalLabel(decal: PanelDecal): string {
  return decal.kind === 'emoji' ? decal.emoji : decal.kind === 'text' ? decal.text : decal.shape;
}
type DecalPrimitive = { id: string; label: string; transform: string; opacity: number } & (
  { path: string; color: string } | { emoji: string; size: number }
);
export function decalPrimitive(decal: PanelDecal): DecalPrimitive {
  const prefix = `translate(${decal.x} ${decal.y}) rotate(${decal.angle})`;
  const base = {
    id: decal.id,
    label: decalLabel(decal),
    opacity: decal.opacity,
  };
  if (decal.kind === 'emoji')
    return { ...base, emoji: decal.emoji, size: decal.size, transform: prefix };
  if (decal.kind === 'shape')
    return {
      ...base,
      color: decal.color,
      path: shapes[decal.shape],
      transform: `${prefix} scale(${decal.size / 10}) translate(-5 -5)`,
    };
  let path = '';
  Array.from(decal.text).forEach((character, i) => {
    const index = alphabet.indexOf(character);
    if (index < 0) throw Error('Unsupported decal glyph.');
    const glyph = pixels.slice(index * 7, index * 7 + 7);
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
    color: decal.color,
    transform: `${prefix} scale(${decal.size / 7}) translate(${anchor} -3.5)`,
  };
}
export function decalDefinition(design: Design, bleed = 0): string {
  if (!design.decals?.length) return '';
  const { width, depth, radius } = design.panel;
  return `<defs><clipPath id="panel-decal-clip"><rect ${bleed ? `x="${-bleed}" y="${-bleed}" ` : ''}width="${width + 2 * bleed}" height="${depth + 2 * bleed}" rx="${radius + bleed}"/></clipPath></defs>\n`;
}
export function decalSvg(design: Design): string {
  if (!design.decals?.length) return '';
  const layers = design.decals
    .map((decal) => {
      const p = decalPrimitive(decal);
      const art =
        'emoji' in p
          ? `<text font-family="${EMOJI_FONT}" font-size="${p.size}" text-anchor="middle" dominant-baseline="central" opacity="${p.opacity}">${p.emoji}</text>`
          : `<path d="${p.path}" fill="${p.color}" opacity="${p.opacity}" fill-rule="evenodd"/>`;
      return `<g data-decal="${p.id}" transform="${p.transform}"><title>${p.label.replaceAll('&', '&amp;')}</title>${art}</g>`;
    })
    .join('');
  return `<g data-panel-decals="true" clip-path="url(#panel-decal-clip)" pointer-events="none">${layers}</g>\n`;
}
