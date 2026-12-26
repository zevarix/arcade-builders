import type { Cabinet, Shell } from './cabinet-model.mjs';
import type { ContactPoint } from './review-model.mjs';
import type { Accessory } from './accessory-model.mjs';
import { choice, record, invalid } from './enclosure-input.mjs';

export const supportCorners = {
  fixed: 'Fixed coordinates',
  rearLeft: 'Follow rear left',
  rearRight: 'Follow rear right',
  frontLeft: 'Follow front left',
  frontRight: 'Follow front right',
} as const;
export type Corner = keyof typeof supportCorners;
type N = number | null;
type Footprint = Pick<Shell, 'width' | 'base'>;
const right = (c: Corner) => c === 'rearRight' || c === 'frontRight';
const front = (c: Corner) => c === 'frontLeft' || c === 'frontRight';

// Ordinary centers remain the single source for rendering, checks and export.
// Only remember an inset while the corresponding shell dimension is blank.
export interface SupportFollow {
  corner: Corner;
  pendingX: N;
  pendingY: N;
}
export function anchor(corner: Corner): SupportFollow {
  return { corner, pendingX: null, pendingY: null };
}
export function supportRecord(value: unknown, keys: readonly string[]) {
  const present = !!value && typeof value === 'object' && Object.hasOwn(value, 'follow');
  const row = record(value, present ? [...keys, 'follow'] : keys);
  if (!present) return { row, follow: undefined };
  const v = record(row['follow'], ['corner', 'pendingX', 'pendingY']);
  const corner = choice(v['corner'], ['fixed', 'rearLeft', 'rearRight', 'frontLeft', 'frontRight']);
  const inset = (n: unknown, allowed: boolean) =>
    n === null
      ? null
      : allowed && typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 2000
        ? n
        : invalid();
  const follow: SupportFollow = {
    corner,
    pendingX: inset(v['pendingX'], right(corner)),
    pendingY: inset(v['pendingY'], front(corner)),
  };
  return { row, follow };
}

export function cornerSupport(shell: Footprint, corner: Exclude<Corner, 'fixed'>, inset: number) {
  const follow = anchor(corner);
  const { width, base } = shell;
  if (right(corner) && width === null) follow.pendingX = inset;
  if (front(corner) && base === null) follow.pendingY = inset;
  return {
    x: right(corner) ? (width === null ? null : width - inset) : inset,
    y: front(corner) ? (base === null ? null : base - inset) : inset,
    follow,
  };
}

export const workedBase = { width: 38.5, base: 28 };
export const workedFeet = [
  ['ex-fl', 'Rear left foot', 'rearLeft'],
  ['ex-fr', 'Rear right foot', 'rearRight'],
  ['ex-rl', 'Front left foot', 'frontLeft'],
  ['ex-rr', 'Front right foot', 'frontRight'],
] as const;

// Recognize the old starter only from its original identity and exact centers.
// Never turn arbitrary user coordinates into edge constraints by proximity.
export function contactFollow(c: ContactPoint) {
  if (c.follow || c.kind !== 'foot') return c.follow;
  for (const [id, label, corner] of workedFeet) {
    if (c.id !== id || c.label !== label) continue;
    const original = cornerSupport(workedBase, corner, 2.5);
    if (c.x === original.x && c.y === original.y) return original.follow;
  }
  return undefined;
}
export const baseSupport = (p: Accessory) =>
  p.face === 'base' && (p.kind === 'foot' || p.kind === 'caster');

const casterSet = [
  ['Rear left caster', 'rearLeft'],
  ['Rear right caster', 'rearRight'],
  ['Front left caster', 'frontLeft'],
  ['Front right caster', 'frontRight'],
] as const;
export function partFollow(doc: Cabinet, p: Accessory) {
  if (!baseSupport(p)) return undefined;
  if (p.follow) return p.follow;
  if (
    p.kind !== 'caster' ||
    !doc.accessories ||
    doc.shell.width === null ||
    doc.shell.base === null
  )
    return undefined;
  // The old transport kit had random IDs. Require all four uniquely named
  // casters at their measured three-inch insets before linking any of them.
  let match: SupportFollow | undefined;
  for (const [label, corner] of casterSet) {
    const group = doc.accessories.filter(
      (a) => a.kind === 'caster' && a.face === 'base' && a.label === label,
    );
    const item = group[0];
    if (!item || group.length !== 1) return undefined;
    const original = cornerSupport(doc.shell, corner, 3);
    if (!item.follow && (item.x !== original.x || item.up !== original.y)) return undefined;
    if (item.id === p.id) match = original.follow;
  }
  return match;
}

function shift(center: N, oldSize: N, size: N, pending: N): [N, N] {
  if (oldSize === size) return [center, pending];
  if (oldSize === null && center !== null) return [center, null];
  const inset = oldSize === null ? pending : center === null ? null : oldSize - center;
  if (size === null || inset === null) return [null, inset];
  const shifted = size - inset;
  if (!Number.isFinite(shifted) || Math.abs(shifted) > 1000)
    throw Error(
      'Resizing would move a support center outside −1000 to 1000 inches. Adjust its inset or choose Fixed coordinates.',
    );
  return [shifted, null];
}
function relocate(x: N, y: N, a: SupportFollow, before: Footprint, after: Footprint) {
  const follow = { ...a };
  if (right(a.corner)) [x, follow.pendingX] = shift(x, before.width, after.width, a.pendingX);
  if (front(a.corner)) [y, follow.pendingY] = shift(y, before.base, after.base, a.pendingY);
  return { x, y, follow };
}

export function followSupports(doc: Cabinet, shell: Shell): Cabinet {
  const next = { ...doc, shell };
  if (doc.shell.width === shell.width && doc.shell.base === shell.base) return next;
  if (doc.review) {
    const contacts = doc.review.contacts.map((c) => {
      const mode = contactFollow(c);
      if (!mode || mode.corner === 'fixed') return c;
      return { ...c, ...relocate(c.x, c.y, mode, c.follow ? doc.shell : workedBase, shell) };
    });
    next.review = { ...doc.review, contacts };
  }
  if (doc.accessories)
    next.accessories = doc.accessories.map((p) => {
      const mode = partFollow(doc, p);
      if (!mode || mode.corner === 'fixed') return p;
      const { x, y, follow } = relocate(p.x, p.up, mode, doc.shell, shell);
      return { ...p, x, up: y, follow };
    });
  return next;
}
