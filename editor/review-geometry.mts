import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { boxPoints } from './equipment-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';
import type { Fit, Motion } from './mount-fit.mjs';
import type { DoorFace, ExtractDir, FaceSide, Orientation, ServiceDoor } from './review-model.mjs';

export type ReviewRole =
  | 'intake'
  | 'exhaust'
  | 'fan'
  | 'grille'
  | 'exclusion'
  | 'airpath'
  | 'door'
  | 'removal'
  | 'contact'
  | 'passage';
export interface ReviewPart {
  id: string;
  owner: string;
  label: string;
  role: ReviewRole;
  points: Point3[];
  tilt: number;
  travel: Motion | null;
  direction?: Point3;
}
export interface Envelope {
  width: number | null;
  depth: number | null;
  height: number | null;
  minX: number | null;
  maxX: number | null;
  minY: number | null;
  maxY: number | null;
  minZ: number | null;
  maxZ: number | null;
  overhangLeft: number;
  overhangRight: number;
  overhangFront: number;
  lift: number;
}

const p3 = (x: number, y: number, z: number): Point3 => ({ x, y, z });
const X = p3(1, 0, 0),
  Y = p3(0, 1, 0),
  Z = p3(0, 0, 1);
const neg = (v: Point3) => p3(-v.x, -v.y, -v.z);
const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sc = (v: Point3, s: number) => p3(v.x * s, v.y * s, v.z * s);
const ad = (a: Point3, b: Point3) => p3(a.x + b.x, a.y + b.y, a.z + b.z);
const sb = (a: Point3, b: Point3) => p3(a.x - b.x, a.y - b.y, a.z - b.z);
const outN: Record<FaceSide, Point3> = {
  rear: neg(Y),
  front: Y,
  left: neg(X),
  right: X,
  top: Z,
  bottom: neg(Z),
  interior: p3(0, 0, 0),
};
const exV: Record<ExtractDir, Point3> = {
  front: Y,
  rear: neg(Y),
  left: neg(X),
  right: X,
  top: Z,
};
const slV: Record<DoorFace, Point3> = { rear: X, front: X, left: Y, right: Y, top: neg(Y) };

export const boxCorners = ({ min: a, max: b }: Bounds3): Point3[] => [
  p3(a.x, b.y, b.z),
  p3(b.x, b.y, b.z),
  p3(b.x, b.y, a.z),
  p3(a.x, b.y, a.z),
  p3(a.x, a.y, b.z),
  p3(b.x, a.y, b.z),
  p3(b.x, a.y, a.z),
  p3(a.x, a.y, a.z),
];

function hingeFrame({ face, hinge }: ServiceDoor, { min: lo, max: hi }: Bounds3) {
  const out = outN[face],
    lr = hinge === 'left' || hinge === 'right',
    hiE = hinge === 'right' || hinge === 'top';
  if (face === 'top') {
    const pv = lr ? p3(hiE ? hi.x : lo.x, lo.y, hi.z) : p3(lo.x, hiE ? lo.y : hi.y, hi.z);
    const d0 = lr ? (hiE ? neg(X) : X) : hiE ? Y : neg(Y);
    return { pivot: pv, d0, axis: lr ? Y : X, out };
  }
  const x = face === 'right' ? hi.x : lo.x,
    y = face === 'front' ? hi.y : lo.y,
    z = hiE ? hi.z : lo.z;
  const side = face === 'left' || face === 'right';
  if (!lr) return { pivot: p3(lo.x, y, z), d0: hiE ? neg(Z) : Z, axis: side ? Y : X, out };
  const pv = side ? p3(x, hiE ? hi.y : lo.y, lo.z) : p3(hiE ? hi.x : lo.x, y, lo.z);
  const d0 = side ? (hiE ? neg(Y) : Y) : hiE ? neg(X) : X;
  return { pivot: pv, d0, axis: Z, out };
}

function rot(p: Point3, f: ReturnType<typeof hingeFrame>, rad: number): Point3 {
  const v = sb(p, f.pivot),
    vd = dot(v, f.d0),
    vo = dot(v, f.out),
    c = Math.cos(rad),
    s = Math.sin(rad);
  return ad(
    ad(f.pivot, sc(f.axis, dot(v, f.axis))),
    ad(sc(f.d0, vd * c - vo * s), sc(f.out, vd * s + vo * c)),
  );
}

export function doorPoint(p: Point3, door: ServiceDoor, t: number): Point3 {
  if (door.opening !== 'hinged')
    return ad(p, sc((door.opening === 'removable' ? outN : slV)[door.face], (door.pull ?? 0) * t));
  const pts = boxPoints(door.body);
  return pts ? rot(p, hingeFrame(door, bounds(pts)), (((door.swing ?? 0) * Math.PI) / 180) * t) : p;
}

export function doorSegmentBounds(pts: Point3[], door: ServiceDoor, a: number, b: number): Bounds3 {
  const cs = pts.flatMap((p) => [doorPoint(p, door, a), doorPoint(p, door, b)]);
  if (door.opening === 'hinged') {
    const bp = boxPoints(door.body),
      ang = ((door.swing ?? 0) * Math.PI) / 180;
    if (bp && ang > 0) {
      const f = hingeFrame(door, bounds(bp)),
        q = Math.PI / 2;
      for (const p of pts) {
        const v = sb(p, f.pivot),
          ph = Math.atan2(dot(v, f.out), dot(v, f.d0)),
          lo = Math.ceil(Math.min(ph + ang * a, ph + ang * b) / q),
          hi = Math.floor(Math.max(ph + ang * a, ph + ang * b) / q);
        for (let k = lo; k <= hi; k++) cs.push(rot(p, f, k * q - ph));
      }
    }
  }
  return bounds(cs);
}

export const doorSweepBounds = (pts: Point3[], door: ServiceDoor) =>
  doorSegmentBounds(pts, door, 0, 1);

function airBox({ min, max }: Bounds3, face: FaceSide, d: number): Bounds3 | null {
  if (face === 'interior') return null;
  const k =
    face === 'left' || face === 'right' ? 'x' : face === 'top' || face === 'bottom' ? 'z' : 'y';
  const up = face === 'rear' || face === 'left' || face === 'bottom';
  return up
    ? { min: { ...min, [k]: max[k] }, max: { ...max, [k]: max[k] + d } }
    : { min: { ...min, [k]: min[k] - d }, max: { ...max, [k]: min[k] } };
}

function doorTravel(door: ServiceDoor): Motion | null {
  if (door.opening !== 'hinged' && door.pull !== null) {
    const v = sc((door.opening === 'removable' ? outN : slV)[door.face], door.pull);
    return { kind: 'translation', dx: v.x, dy: v.y, dz: v.z };
  }
  if (
    door.opening === 'hinged' &&
    door.swing !== null &&
    (door.face === 'rear' || door.face === 'front') &&
    (door.hinge === 'top' || door.hinge === 'bottom')
  ) {
    const pts = boxPoints(door.body);
    if (!pts) return null;
    const f = hingeFrame(door, bounds(pts)),
      sign = f.d0.z * f.out.y - f.d0.y * f.out.z < 0 ? 1 : -1;
    return {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: f.pivot.y,
      pivotZ: f.pivot.z,
      openDegrees: sign * door.swing,
      stopDegrees: null,
    };
  }
  return null;
}

export const passageDimensions = (e: Envelope, o: Orientation): [number | null, number | null] =>
  o === 'upright'
    ? [e.width, e.height]
    : o === 'rotated'
      ? [e.depth, e.height]
      : o === 'flat'
        ? [e.width, e.depth]
        : [null, null];

export function reviewGeometry(doc: Cabinet, fit: Fit | null) {
  const parts: ReviewPart[] = [],
    missing: string[] = [],
    rv = doc.review,
    info = inspectShell(doc.shell);
  let minCX = Infinity,
    maxCX = -Infinity,
    minCY = Infinity,
    maxCY = -Infinity,
    lift = 0,
    liftUnknown = false;

  if (rv) {
    for (const v of rv.vents) {
      const pts = boxPoints(v.body);
      if (!pts) {
        missing.push(v.label);
        continue;
      }
      const out = outN[v.face],
        d =
          v.kind === 'exclusion'
            ? {}
            : { direction: v.kind === 'exhaust' || v.kind === 'fan' ? out : neg(out) };
      parts.push({
        id: v.id,
        owner: v.id,
        label: v.label,
        role: v.kind,
        points: pts,
        tilt: v.body.tilt ?? 0,
        travel: null,
        ...d,
      });
      const ab =
        v.kind !== 'exclusion' && v.path !== null && v.path > 0
          ? airBox(bounds(pts), v.face, v.path)
          : null;
      if (ab)
        parts.push({
          id: v.id + ':path',
          owner: v.id,
          label: v.label + ' air path',
          role: 'airpath',
          points: boxCorners(ab),
          tilt: 0,
          travel: null,
          ...d,
        });
    }
    for (const d of rv.doors) {
      const pts = boxPoints(d.body);
      if (!pts) {
        missing.push(d.label);
        continue;
      }
      parts.push({
        id: d.id,
        owner: d.id,
        label: d.label,
        role: 'door',
        points: pts,
        tilt: d.body.tilt ?? 0,
        travel: doorTravel(d),
        direction: outN[d.face],
      });
    }
    for (const r of rv.removals) {
      const b =
        r.target === 'display'
          ? doc.equipment?.display?.body
          : r.target === 'marquee'
            ? doc.equipment?.marquee?.body
            : doc.equipment?.modules.find((m) => m.id === r.target)?.body;
      const pts = b ? boxPoints(b) : null;
      if (!pts || !b || r.distance === null) {
        missing.push(r.label);
        continue;
      }
      const dir = exV[r.direction],
        v = sc(dir, r.distance);
      parts.push({
        id: r.id,
        owner: r.id,
        label: r.label,
        role: 'removal',
        points: pts,
        tilt: b.tilt ?? 0,
        travel: { kind: 'translation', dx: v.x, dy: v.y, dz: v.z },
        direction: dir,
      });
    }
    for (const c of rv.contacts) {
      if (c.height !== null) lift = Math.max(lift, c.height);
      else liftUnknown = true;
      if (
        c.x === null ||
        c.y === null ||
        c.width === null ||
        c.depth === null ||
        c.height === null
      ) {
        missing.push(c.label);
        continue;
      }
      const loX = c.x - c.width / 2,
        hiX = c.x + c.width / 2,
        loY = c.y - c.depth / 2,
        hiY = c.y + c.depth / 2;
      minCX = Math.min(minCX, loX);
      maxCX = Math.max(maxCX, hiX);
      minCY = Math.min(minCY, loY);
      maxCY = Math.max(maxCY, hiY);
      parts.push({
        id: c.id,
        owner: c.id,
        label: c.label,
        role: 'contact',
        points: boxCorners({ min: p3(loX, loY, 0), max: p3(hiX, hiY, c.height) }),
        tilt: 0,
        travel: null,
      });
    }
  }

  const footprint =
    minCX < Infinity ? { minX: minCX, maxX: maxCX, minY: minCY, maxY: maxCY } : null;
  let assembled: Envelope = {
    width: null,
    depth: null,
    height: null,
    minX: null,
    maxX: null,
    minY: null,
    maxY: null,
    minZ: null,
    maxZ: null,
    overhangLeft: 0,
    overhangRight: 0,
    overhangFront: 0,
    lift,
  };
  if (info.width !== null && info.height !== null && info.depth !== null) {
    let minX = 0,
      maxX = info.width,
      minY = 0,
      maxY = info.depth;
    if (fit) {
      const pts = fit.items.flatMap((it) =>
        it.solids
          .filter((s) => s.kind !== 'footprint' && s.kind !== 'required-empty')
          .flatMap((s) => s.points),
      );
      if (pts.length) {
        const fb = bounds(pts);
        minX = Math.min(minX, fb.min.x);
        maxX = Math.max(maxX, fb.max.x);
        minY = Math.min(minY, fb.min.y);
        maxY = Math.max(maxY, fb.max.y);
      }
    } else if (
      doc.surfaces?.preview &&
      doc.source &&
      doc.shell.left !== null &&
      doc.shell.right !== null
    ) {
      const pw = doc.source.design.panel.width,
        ox = previewOffset(doc, info.width, doc.shell.left, doc.shell.right, pw);
      minX = Math.min(minX, ox);
      maxX = Math.max(maxX, ox + pw);
      if (
        info.length !== null &&
        doc.shell.rearY !== null &&
        doc.shell.run !== null &&
        info.pitch !== null
      ) {
        const extra = doc.source.design.panel.depth - info.length;
        if (extra > 0)
          maxY = Math.max(
            maxY,
            doc.shell.rearY + doc.shell.run + extra * Math.cos((info.pitch * Math.PI) / 180),
          );
      }
    }
    const minH = info.height + lift;
    assembled = {
      width: maxX - minX,
      depth: maxY - minY,
      height: liftUnknown ? null : minH,
      minX,
      maxX,
      minY,
      maxY,
      minZ: 0,
      maxZ: liftUnknown ? null : minH,
      overhangLeft: Math.max(0, -minX),
      overhangRight: Math.max(0, maxX - info.width),
      overhangFront: Math.max(0, maxY - info.depth),
      lift,
    };
  }
  const e = assembled;
  for (const p of rv?.passages ?? []) {
    if (p.width === null || p.height === null || p.width <= 0 || p.height <= 0) continue;
    const cx =
        e.minX !== null && e.maxX !== null ? (e.minX + e.maxX) / 2 : (info.width ?? p.width) / 2,
      cy = e.minY !== null && e.maxY !== null ? (e.minY + e.maxY) / 2 : (doc.shell.base ?? 0) / 2,
      hw = p.width / 2,
      rot = p.orientation === 'rotated';
    parts.push({
      id: 'passage-' + p.id,
      owner: p.id,
      label: p.label,
      role: 'passage',
      points: boxCorners({
        min: p3(rot ? cx - 0.125 : cx - hw, rot ? cy - hw : cy - 0.125, 0),
        max: p3(rot ? cx + 0.125 : cx + hw, rot ? cy + hw : cy + 0.125, p.height),
      }),
      tilt: 0,
      travel: null,
    });
  }
  return { parts, missing, assembled, footprint };
}
