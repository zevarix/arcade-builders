import { choice, invalid, list, record } from './enclosure-input.mjs';

export const woodLimit = 64;
export const woodCode = (i: number) => 'W' + (i + 1);
export const attachmentMethods = {
  glue: 'Glue',
  screws: 'Screws',
  'glue-screws': 'Glue and screws',
  bolts: 'Bolts',
  brackets: 'Brackets',
  joinery: 'Fitted joint',
};
export interface Attachment {
  method: keyof typeof attachmentMethods;
  quantity: number;
  note: string;
}
export type WoodPiece = {
  label: string;
  width: number;
  depth: number;
  attachment?: Attachment;
} & (
  | {
      kind: 'brace' | 'block';
      side: 'left' | 'right';
      y: number;
      z: number;
      endY: number;
      endZ: number;
    }
  | { kind: 'frame'; opening: string; gap: number }
);

function plain(value: unknown, limit: number) {
  return typeof value === 'string' && value.length <= limit && !/[\p{Cc}]/u.test(value)
    ? value
    : invalid();
}
function methodKey(key: unknown): key is Attachment['method'] {
  return typeof key === 'string' && Object.hasOwn(attachmentMethods, key);
}
export function validateAttachment(input: unknown): Attachment {
  const { method, quantity, note } = record(input, ['method', 'quantity', 'note']);
  if (
    !methodKey(method) ||
    typeof quantity !== 'number' ||
    !Number.isInteger(quantity) ||
    (method === 'glue' || method === 'joinery' ? quantity !== 0 : quantity < 1 || quantity > 999)
  )
    return invalid();
  return { method, quantity, note: plain(note, 160) };
}
export function attachmentText(a?: Attachment): string {
  if (!a) return 'Plan attachment.';
  return [attachmentMethods[a.method], a.quantity ? a.quantity + ' per piece' : '', a.note]
    .filter(Boolean)
    .join(' · ');
}

function own(value: unknown, key: string) {
  return !!value && typeof value === 'object' && Object.hasOwn(value, key);
}
export function attachmentKeys(input: unknown) {
  return own(input, 'attachment') ? ['attachment'] : [];
}
export function readAttachment(r: Record<string, unknown>) {
  return Object.hasOwn(r, 'attachment') ? { attachment: validateAttachment(r['attachment']) } : {};
}
// cabinetVersion is also called on unvalidated parsed JSON. Ignore malformed
// containers here so the strict reader can report them without traversing them.
export function usesWoodworking(d: {
  woodworking?: WoodPiece[];
  rails?: { attachment?: Attachment }[];
  construction?: { operations: { attachment?: Attachment }[] };
}) {
  const attached = (rows: unknown) =>
    Array.isArray(rows) && rows.some((r: unknown) => own(r, 'attachment'));
  return own(d, 'woodworking') || attached(d.rails) || attached(d.construction?.operations);
}
function distance(value: unknown, min = 0) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= 1000
    ? value
    : invalid();
}
export function validateWoodworking(input: unknown): WoodPiece[] {
  const rows = list(input, woodLimit);
  if (!rows.length) return invalid();
  const openings = new Set<string>();
  return rows.map((row): WoodPiece => {
    const frame = own(row, 'opening');
    const r = record(row, [
      'kind',
      'label',
      'width',
      'depth',
      ...attachmentKeys(row),
      ...(frame ? ['opening', 'gap'] : ['side', 'y', 'z', 'endY', 'endZ']),
    ]);
    const label = plain(r['label'], 64);
    if (!label.trim()) return invalid();
    const common = {
      label,
      width: distance(r['width'], 0.00001),
      depth: distance(r['depth'], 0.00001),
      ...readAttachment(r),
    };
    if (frame) {
      const opening = plain(r['opening'], 80);
      if (r['kind'] !== 'frame' || !/^[\w-]+$/.test(opening) || openings.has(opening))
        return invalid();
      openings.add(opening);
      return { ...common, kind: 'frame', opening, gap: distance(r['gap']) };
    }
    const y = distance(r['y']),
      z = distance(r['z']),
      endY = distance(r['endY']),
      endZ = distance(r['endZ']);
    if (Math.hypot(endY - y, endZ - z) < 0.00001) return invalid();
    return {
      ...common,
      kind: choice(r['kind'], ['brace', 'block'] as const),
      side: choice(r['side'], ['left', 'right'] as const),
      y,
      z,
      endY,
      endZ,
    };
  });
}
