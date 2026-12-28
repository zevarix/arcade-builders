import { attachmentKeys, readAttachment, type Attachment } from './woodworking-model.mjs';
import { invalid, list, record } from './enclosure-input.mjs';

export const railLimit = 32;
export const railCode = (i: number) => 'R' + (i + 1);
export const cleatCode = (i: number) => 'K' + (i + 1);

// The rear, lower corner in the side profile. Span always follows the shell.
export interface CrossRail {
  label: string;
  attachment?: Attachment;
  y: number;
  z: number;
  depth: number;
  height: number;
}
function distance(value: unknown, min = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > 1000)
    return invalid();
  return value;
}
export function validateRails(input: unknown): CrossRail[] {
  const rows = list(input, railLimit);
  if (!rows.length) return invalid();
  return rows.map((row) => {
    const r = record(row, ['label', 'y', 'z', 'depth', 'height', ...attachmentKeys(row)]);
    const label = r['label'];
    if (typeof label !== 'string' || !label.trim() || label.length > 64 || /[\p{Cc}]/u.test(label))
      return invalid();
    return {
      label,
      ...readAttachment(r),
      y: distance(r['y']),
      z: distance(r['z']),
      depth: distance(r['depth'], 0.00001),
      height: distance(r['height'], 0.00001),
    };
  });
}
