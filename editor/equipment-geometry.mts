import { boardLimits, boardVolumes, type BoardProfile } from './pcb-profile.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { Station } from './cabinet-model.mjs';
import type { Body, Equipment, Rectangle, Zone, Datum, Measurement } from './equipment-model.mjs';
import type { Motion } from './mount-fit.mjs';

export const zoneLabels = {
  bracket: 'Bracket',
  plug: 'Connector',
  tool: 'Tool',
  button: 'Controls',
  vent: 'Vent',
};
export const zoneKeys = ['bracket', 'plug', 'tool', 'button', 'vent'] as const;
export type Role =
  | 'body'
  | 'image'
  | 'bracket'
  | 'cover'
  | 'bay'
  | 'printed'
  | 'screen'
  | 'space'
  | 'module'
  | 'stand';
export interface Part {
  owner: string;
  board?: BoardProfile;
  minimum?: boolean;
  label: string;
  role: Role;
  points: Point3[];
  tilt: number;
  travel: Motion | null;
}
export function frame(b: Body) {
  const { x, y, z, tilt } = b;
  if (x === null || y === null || z === null || tilt === null) return null;
  const a = (tilt * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return (right: number, up: number, behind: number): Point3 => ({
    x: x + right,
    y: y - up * s - behind * c,
    z: z + up * c - behind * s,
  });
}
function rectangle(b: Body, r: Rectangle, d: number) {
  const p = frame(b),
    { width: w, height: h, x, up } = r;
  if (!p || w === null || h === null || x === null || up === null) return null;
  return [
    p(x - w / 2, up + h / 2, d),
    p(x + w / 2, up + h / 2, d),
    p(x + w / 2, up - h / 2, d),
    p(x - w / 2, up - h / 2, d),
  ];
}
function box(b: Body, r: Rectangle, behind: Measurement, depth: Measurement) {
  if (behind === null || depth === null) return null;
  const front = rectangle(b, r, behind),
    back = rectangle(b, r, behind + depth);
  return front && back ? [...front, ...back] : null;
}
export function boxPoints(b: Body) {
  return box(b, { width: b.width, height: b.height, x: 0, up: 0 }, 0, b.depth);
}
function local(b: Body, d: Datum) {
  const p = frame(b);
  return p && d.x !== null && d.up !== null && d.behind !== null ? p(d.x, d.up, d.behind) : null;
}
function pull(b: Body, length: Measurement): Motion | null {
  if (length === null || b.tilt === null) return null;
  const angle = (b.tilt * Math.PI) / 180;
  return { kind: 'translation', dx: 0, dy: length * Math.cos(angle), dz: length * Math.sin(angle) };
}
export function edges(r: Rectangle) {
  const { width: w, height: h, x, up } = r;
  return x !== null && up !== null && w !== null && h !== null
    ? { left: x - w / 2, right: x + w / 2, low: up - h / 2, high: up + h / 2 }
    : null;
}
export function margins(outer: Rectangle, inner: Rectangle) {
  const a = edges(outer),
    b = edges(inner);
  return a && b ? [b.left - a.left, a.right - b.right, b.low - a.low, a.high - b.high] : null;
}
export function geometry(e: Equipment) {
  const parts: Part[] = [],
    missing: string[] = [];
  function add(
    owner: string,
    b: Body,
    role: Role,
    label: string,
    points: Point3[] | null,
    travel: Motion | null = null,
  ) {
    if (!points || b.tilt === null) {
      missing.push(label);
      return;
    }
    parts.push({ owner, role, label, points, tilt: b.tilt, travel });
  }
  function zone(owner: string, b: Body, label: string, r: Zone, role: Role = 'space') {
    add(owner, b, role, label, box(b, r, r.behind, r.depth));
  }
  const d = e.display;
  const datum = d ? local(d.body, d.datum) : null;
  if (d) {
    const b = d.body;
    add('display', b, 'body', 'Display housing', boxPoints(b));
    add('display', b, 'image', 'Active image', rectangle(b, d.active, 0));
    if (!datum) missing.push('Mount datum');
    for (const key of zoneKeys)
      zone('display', b, zoneLabels[key], d[key], key === 'bracket' ? 'bracket' : 'space');
    const c = d.cover;
    if (c) {
      const a = edges(c.size),
        o = edges(c.opening),
        gap = margins(c.size, c.opening);
      if (!a || !o || c.thickness === null || c.gap === null || !gap || Math.min(...gap) < 0)
        missing.push('Bezel geometry');
      else {
        const depth = c.thickness,
          start = -c.gap - depth;
        const rail = (name: string, l: number, r: number, lo: number, hi: number) => {
          if (r <= l || hi <= lo) return;
          const shape = { x: (l + r) / 2, up: (lo + hi) / 2, width: r - l, height: hi - lo };
          add('cover', b, 'cover', 'Bezel ' + name, box(b, shape, start, depth), pull(b, c.pull));
        };
        rail('left', a.left, o.left, a.low, a.high);
        rail('right', o.right, a.right, a.low, a.high);
        rail('top', o.left, o.right, o.high, a.high);
        rail('bottom', o.left, o.right, a.low, o.low);
      }
    }
  }
  const m = e.marquee;
  if (m) {
    const b = m.body,
      i = m[m.mode];
    add('marquee', b, 'bay', 'Marquee bay', boxPoints(b));
    add(
      'marquee',
      b,
      m.mode,
      m.mode === 'printed' ? 'Printed insert' : 'Digital insert',
      boxPoints({ ...b, width: i.width, height: i.height, depth: i.depth }),
      pull(b, i.pull),
    );
    if (i.depth !== null && i.power !== null && i.air !== null) {
      const depth = Math.max(i.power, i.air);
      if (depth > 0)
        zone('marquee', b, 'Marquee power and air', {
          width: i.width,
          height: i.height,
          x: 0,
          up: 0,
          behind: i.depth,
          depth,
        });
    } else missing.push('Marquee power or air space');
  }
  for (const item of e.modules) {
    add(item.id, item.body, 'module', item.label, boxPoints(item.body));
    zone(item.id, item.body, item.label + ' service', item.service);
  }
  let boardBodyUnknown = false,
    boardIncomplete = false;
  for (const board of e.boards ?? []) {
    const limits = boardLimits(board);
    for (const v of boardVolumes(board)) {
      const minimum = v.state === 'unknown';
      const solid = v.purpose === 'occupied';
      if (minimum) {
        boardIncomplete = true;
        if (solid) boardBodyUnknown = true;
        missing.push(v.label);
      }
      // A partial solid still has known lower bounds, possibly a plane or
      // line. A partial cable has only a far edge, never a located box.
      const limit = limits.get(v.id);
      let box;
      if (v.state === 'measured' && v.geometry.kind === 'assembly-box') box = v.geometry;
      else if (solid && limit) {
        const { left, right, front, rear, bottom, top } = limit;
        if (
          left !== undefined &&
          right !== undefined &&
          front !== undefined &&
          rear !== undefined &&
          bottom !== undefined &&
          top !== undefined
        )
          box = {
            x: left,
            y: rear,
            z: bottom,
            width: right - left,
            depth: front - rear,
            height: top - bottom,
          };
      }
      if (!box) continue;
      const { x, y, z, width, height, depth } = box;
      const points = boxPoints({
        x: x + width / 2,
        y: y + depth,
        z: z + height / 2,
        width,
        height,
        depth,
        tilt: 0,
      });
      if (points)
        parts.push({
          owner: board.id,
          label: v.label + (minimum ? ' · minimum' : ''),
          role: solid ? 'module' : 'space',
          board: board.profile,
          minimum,
          points,
          tilt: 0,
          travel: null,
        });
    }
  }
  return { parts, missing, datum, boardBodyUnknown, boardIncomplete };
}
export const physical = (p: Part) => p.role !== 'image' && p.role !== 'bay';

const epsilon = 1e-8;
const cross = (a: Station, b: Station) => a.y * b.z - a.z * b.y;
const sub = (a: Station, b: Station) => ({ y: a.y - b.y, z: a.z - b.z });
function inside(profile: Station[], p: Station) {
  let odd = false;
  for (const [i, a] of profile.entries()) {
    const b = profile.at(i - 1);
    if (!b) continue;
    if (
      Math.abs(cross(sub(p, a), sub(b, a))) < epsilon &&
      p.y >= Math.min(a.y, b.y) - epsilon &&
      p.y <= Math.max(a.y, b.y) + epsilon &&
      p.z >= Math.min(a.z, b.z) - epsilon &&
      p.z <= Math.max(a.z, b.z) + epsilon
    )
      return true;
    if (a.z > p.z !== b.z > p.z && p.y < a.y + ((b.y - a.y) * (p.z - a.z)) / (b.z - a.z))
      odd = !odd;
  }
  return odd;
}
// A concave profile can cut a segment more than once. Test every open interval.
export function profileContains(profile: Station[], loop: Station[]) {
  if (!loop.length || !loop.every((p) => inside(profile, p))) return false;
  for (const [j, a] of loop.entries()) {
    const b = loop.at(j - 1);
    if (!b) continue;
    const v = sub(b, a),
      cuts = [0, 1];
    for (const [i, p] of profile.entries()) {
      const q = profile.at(i - 1);
      if (!q) continue;
      const w = sub(q, p),
        den = cross(v, w);
      if (Math.abs(den) < epsilon) continue;
      const t = cross(sub(p, a), w) / den,
        u = cross(sub(p, a), v) / den;
      if (t > 0 && t < 1 && u >= -epsilon && u <= 1 + epsilon) cuts.push(t);
    }
    cuts.sort((x, y) => x - y);
    for (const [i, t] of cuts.entries()) {
      const prev = cuts[i - 1];
      if (prev === undefined) continue;
      const at = (t + prev) / 2;
      if (!inside(profile, { y: a.y + at * v.y, z: a.z + at * v.z })) return false;
    }
  }
  return true;
}
export function section(points: Point3[]) {
  return [0, 3, 7, 4].flatMap((i) => points[i] ?? []);
}
// Separating axes for prisms rotated about X. Positive values are projected gaps.
type Prism = Pick<Part, 'points' | 'tilt'>;
export function separation(a: Prism, b: Prism) {
  const axes = [(p: Point3) => p.x];
  for (const angle of [a.tilt, b.tilt]) {
    const t = (angle * Math.PI) / 180,
      c = Math.cos(t),
      s = Math.sin(t);
    axes.push(
      (p) => p.y * c + p.z * s,
      (p) => -p.y * s + p.z * c,
    );
  }
  return Math.max(
    ...axes.map((axis) => {
      const l = a.points.map(axis),
        r = b.points.map(axis);
      return Math.max(Math.min(...l) - Math.max(...r), Math.min(...r) - Math.max(...l));
    }),
  );
}
