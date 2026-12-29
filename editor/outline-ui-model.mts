import type { CabinetGeometry } from './cabinet-geometry.mjs';
import { cutCorner, Geo, outlineLimit, type Anchor } from './outline-math.mjs';
import type { OutlineBoolean } from './outline-ops.mjs';

export const layers = { side: 'Cabinet side', box: 'Box footprint', top: 'Top panel' } as const;
export type Layer = keyof typeof layers;
export type Arm = 'i' | 'o';
export type Vec = [number, number];
export type Point = Pick<Anchor, 'x' | 'y'>;
export type Operation = 'replace' | OutlineBoolean;
export interface Draft {
  points: Anchor[];
  operation: Operation;
}
export interface Snapshot {
  geometry: CabinetGeometry;
  layer: Layer;
  draft: Draft | null;
  selected: number[];
}
export const active = (s: Snapshot) => s.geometry[s.layer];
export const primary = (s: Snapshot) => s.selected.at(-1) ?? 0;
export function point<T>(ps: readonly T[], i: number): T {
  const p = ps[i];
  if (p === undefined) throw Error('Select an anchor.');
  return p;
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function tip(p: Anchor, h: Arm): Point {
  const [x, y] = p[h] ?? [0, 0];
  return { x: p.x + x, y: p.y + y };
}
export function vec(a: Point, b: Point): Vec {
  return [a.x - b.x, a.y - b.y];
}
const flip = ([x, y]: Vec): Vec => [-x, y];
const near = (a: Point, b: Point) => distance(a, b) < 1e-7;
function reflected(p: Anchor): Anchor {
  return { x: -p.x, y: p.y, ...(p.o ? { i: flip(p.o) } : {}), ...(p.i ? { o: flip(p.i) } : {}) };
}
function mate(ps: Anchor[], k: number) {
  const q = reflected(point(ps, k));
  return ps.findIndex((p) => near(q, p));
}
export function symmetric(ps: Anchor[]) {
  if (!ps.length) return false;
  const j = mate(ps, 0);
  return (
    j >= 0 &&
    ps.every((p, i) => {
      const a = reflected(p),
        b = ps[(j - i + ps.length) % ps.length];
      return b && near(a, b) && near(tip(a, 'i'), tip(b, 'i')) && near(tip(a, 'o'), tip(b, 'o'));
    })
  );
}
export function anchorSet(ps: Anchor[], ids: number[], mirror: boolean) {
  if (!mirror) return ids;
  const set = new Set<number>();
  for (const k of [...ids].reverse()) {
    const j = mate(ps, k);
    if (j < 0) throw Error('Turn off mirror or restore matching left and right points.');
    if (!set.has(j)) set.add(k);
  }
  return [...set].reverse();
}
// Compute partners against the original list before moving either point.
// Opposite handles swap direction because mirroring reverses winding order.
export function editAnchors(
  ps: Anchor[],
  ids: number[],
  mirror: boolean,
  change: (p: Anchor, i: number) => void,
  arm?: Arm,
) {
  const refs = anchorSet(ps, ids, mirror).map((i) => [i, mirror ? mate(ps, i) : -1] as const);
  for (const [i, j] of refs) {
    const p = point(ps, i);
    change(p, i);
    if (j < 0) continue;
    if (j !== i) {
      ps[j] = reflected(p);
      continue;
    }
    p.x = 0;
    if (arm) {
      const a = p[arm];
      if (a) p[arm === 'o' ? 'i' : 'o'] = flip(a);
    }
  }
}
export function translate(ps: Anchor[], ids: number[], mirror: boolean, delta: Point) {
  editAnchors(ps, ids, mirror, (p) => {
    p.x += delta.x;
    p.y += delta.y;
  });
}
export function adjustArm(p: Anchor, arm: Arm, value: Vec, independent: boolean) {
  const other = arm === 'o' ? 'i' : 'o';
  if (Math.hypot(...value) < 1e-8) {
    delete p[arm];
    return;
  }
  p[arm] = value;
  if (!independent) p[other] = [-value[0], -value[1]];
}
export function cornerMode(ps: Anchor[], ids: number[], mirror: boolean, smooth: boolean) {
  editAnchors(ps, ids, mirror, (p, i) => {
    delete p.i;
    delete p.o;
    if (!smooth) return;
    const prev = point(ps, (i + ps.length - 1) % ps.length),
      next = point(ps, (i + 1) % ps.length);
    const k = Math.min(distance(prev, p), distance(next, p)) / (3 * distance(prev, next));
    adjustArm(p, 'o', [(next.x - prev.x) * k, (next.y - prev.y) * k], false);
  });
}
function pairSelection(ps: Anchor[], ids: number[], mirror: boolean) {
  const all = new Set(ids);
  if (mirror) for (const k of ids) all.add(mate(ps, k));
  return [...all].sort((a, b) => b - a);
}
export function removeAnchors(s: Snapshot, mirror: boolean) {
  const ps = active(s),
    indices = pairSelection(ps, s.selected, mirror);
  if (ps.length - indices.length < 3) throw Error('Keep at least three anchors.');
  const k = primary(s);
  for (const j of indices) ps.splice(j, 1);
  s.selected = [Math.min(k - indices.filter((i) => i < k).length, ps.length - 1)];
}
export function shapeCorners(
  s: Snapshot,
  mirror: boolean,
  kind: 'round' | 'chamfer',
  amount: number,
) {
  let ps = active(s);
  const indices = pairSelection(ps, s.selected, mirror);
  const k = primary(s);
  for (const i of indices) ps = cutCorner(ps, i, kind, amount);
  s.geometry[s.layer] = ps;
  s.selected = [k + indices.filter((i) => i < k).length];
}
export function splitEdge(s: Snapshot, mirror: boolean, index: number, t: number) {
  if (!(t > 1e-7 && t < 1 - 1e-7)) throw Error('Choose a point between the two anchors.');
  let ps = Geo.split(active(s), index, t),
    k = index + 1;
  const p = point(ps, k);
  if (mirror && Math.abs(p.x) > 1e-7) {
    const at = Geo.nearest(ps, reflected(p));
    if (at.d > 1e-6) throw Error('Turn off mirror to add one point.');
    ps = Geo.split(ps, at.index, at.t);
    if (at.index < k) k++;
  }
  s.selected = [k];
  s.geometry[s.layer] = ps;
}
// Scale both tangent vectors with the anchors so a curve's bounds scale too.
export function resizeOutline(ps: Anchor[], layer: Layer, axis: 'x' | 'y', size: number) {
  const b = Geo.bounds(ps),
    r = size / (axis === 'x' ? b.w : b.h);
  if (!(r > 0 && Number.isFinite(r))) throw Error('Use a positive dimension.');
  const center = axis === 'x' && layer !== 'side' ? b.x + b.w / 2 : b[axis];
  for (const p of ps) {
    p[axis] = center + (p[axis] - center) * r;
    for (const arm of [p.i, p.o]) if (arm) arm[axis === 'x' ? 0 : 1] *= r;
  }
}
export interface Locks {
  width: boolean;
  height: boolean;
}
export function validateEdit(before: Snapshot, next: Snapshot, locks: Locks, mirror: boolean) {
  const ps = active(next);
  const { height, thickness } = next.geometry;
  if (![height, thickness].every((n) => n > 0 && n <= 120) || thickness > height)
    throw Error('Enter a positive thickness within the box height. Maximum height is 120 in.');
  if (next.draft) {
    if (next.draft.points.length > outlineLimit)
      throw Error('Close this path before adding more points.');
  }
  const err = Geo.valid(ps);
  if (err) throw Error(err);
  if (mirror && !symmetric(ps)) throw Error('Turn off mirror for asymmetric changes.');
  const a = Geo.bounds(active(before)),
    b = Geo.bounds(ps);
  if ((locks.width && Math.abs(a.w - b.w) > 1e-7) || (locks.height && Math.abs(a.h - b.h) > 1e-7))
    throw Error('That change would resize a locked dimension. Unlock it to continue.');
}

interface Entry {
  name: string;
  state: Snapshot;
}
// A state includes the unclosed Pen stroke. Stepping back through a replacement
// can recover every control handle and the previous closed perimeter.
export class OutlineHistory {
  readonly entries: Entry[] = [];
  index = 0;
  constructor(initial: Snapshot) {
    this.entries.push({ name: 'Opened cabinet', state: structuredClone(initial) });
  }
  record(before: Snapshot, next: Snapshot, name: string) {
    const current = point(this.entries, this.index);
    if (current.state.layer === before.layer) current.state.selected = [...before.selected];
    this.entries.splice(this.index + 1);
    this.entries.push({ name, state: structuredClone(next) });
    // Always retain the original cabinet and the most recent gestures.
    if (this.entries.length > 201) this.entries.splice(1, 1);
    this.index = this.entries.length - 1;
  }
  jump(index: number) {
    const entry = point(this.entries, index);
    this.index = index;
    return structuredClone(entry.state);
  }
}
