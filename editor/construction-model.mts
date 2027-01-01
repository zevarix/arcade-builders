import { validateReturnStock } from './corner-model.mjs';
import { attachmentKeys, readAttachment, type Attachment } from './woodworking-model.mjs';
import { choice, invalid, list, record } from './enclosure-input.mjs';
import { faces, isFace, side, type Face } from './surface-model.mjs';

export const types = {
  dado: 'Dado',
  groove: 'Groove',
  rabbet: 'Rabbet',
  screw: 'Screw row',
  bracket: 'Bracket',
  cleat: 'Cleat',
};
export type Kind = keyof typeof types;
export const directions = {
  across: 'Horizontal',
  along: 'Vertical',
  left: 'Left',
  right: 'Right',
  bottom: 'Bottom',
  top: 'Top',
};
export type Direction = keyof typeof directions;
export const isKind = (key: string): key is Kind => Object.hasOwn(types, key);
export function directionsFor(kind: Kind): Direction[] {
  return kind === 'rabbet' ? ['left', 'right', 'bottom', 'top'] : ['across', 'along'];
}
export interface Operation {
  panel: Face;
  label: string;
  attachment?: Attachment;
  kind: Kind;
  direction: Direction;
  x: number;
  y: number;
  length: number;
  width: number;
  depth: number;
  count: number;
  pitch: number;
  diameter: number;
}
export interface Construction {
  stock: Partial<Record<Face, number>>;
  returnStock?: Record<string, number>;
  operations: Operation[];
}
export function template(panel: Face, kind: Kind): Operation {
  const mount = kind === 'screw' || kind === 'bracket';
  return {
    panel,
    label: types[kind],
    kind,
    direction: kind === 'rabbet' ? 'bottom' : 'across',
    x: kind === 'rabbet' ? 0 : 1,
    y: kind === 'rabbet' ? 0 : 1,
    length: kind === 'screw' ? 0 : kind === 'bracket' ? 3 : 8,
    width: kind === 'screw' ? 0 : kind === 'groove' ? 0.25 : kind === 'cleat' ? 1.5 : 0.75,
    depth: kind === 'cleat' ? 0.75 : 0.25,
    count: mount ? 2 : 0,
    pitch: mount ? 2 : 0,
    diameter: mount ? 0.125 : 0,
  };
}
function measure(n: unknown, min = 0.00001) {
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= 1000 ? n : invalid();
}
export function validateConstruction(input: unknown): Construction {
  const hasReturnStock =
    !!input && typeof input === 'object' && Object.hasOwn(input, 'returnStock');
  const raw = record(input, ['stock', 'operations', ...(hasReturnStock ? ['returnStock'] : [])]);
  const rows = raw['stock'];
  if (!rows || typeof rows !== 'object') return invalid();
  const stock: Construction['stock'] = {};
  for (const [face, value] of Object.entries(record(rows, Object.keys(rows)))) {
    if (!isFace(face) || side(face)) return invalid();
    stock[face] = measure(value);
  }
  const returnStock = hasReturnStock ? validateReturnStock(raw['returnStock']) : undefined;
  const operations = list(raw['operations'], 96).map((item) => {
    const r = record(item, [...Object.keys(template('left', 'dado')), ...attachmentKeys(item)]);
    const k = r['kind'],
      label = r['label'];
    if (
      typeof k !== 'string' ||
      !isKind(k) ||
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 64 ||
      /[\p{Cc}]/u.test(label)
    )
      return invalid();
    const direction = choice(r['direction'], directionsFor(k));
    const op = template(choice(r['panel'], faces), k);
    if (k !== 'cleat' && Object.hasOwn(r, 'attachment')) return invalid();
    Object.assign(op, readAttachment(r));
    op.label = label;
    op.direction = direction;
    for (const key of [
      'x',
      'y',
      'length',
      'width',
      'depth',
      'count',
      'pitch',
      'diameter',
    ] as const) {
      const value = measure(r[key], 0);
      if (key !== 'x' && key !== 'y' && (op[key] === 0 ? value !== 0 : value < 0.00001))
        return invalid();
      op[key] = value;
    }
    if (!Number.isInteger(op.count) || op.count > 32 || (k === 'rabbet' && (op.x || op.y)))
      return invalid();
    return op;
  });
  return {
    stock,
    ...(returnStock && Object.keys(returnStock).length ? { returnStock } : {}),
    operations,
  };
}
