import { floorLevel } from './accessory-geometry.mjs';
import { installationGeometry, pedals } from './series-geometry.mjs';
import { wallMounted } from './series-model.mjs';
import { knownDeckSides } from './station-geometry.mjs';
import { installedHardware } from './form-transport.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { standGeometry } from './display-stand-geometry.mjs';
import { boxPoints, geometry as equipmentGeometry, physical } from './equipment-geometry.mjs';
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
  minWidth?: number;
  minDepth?: number;
  minHeight?: number;
  minX: number | null;
  maxX: number | null;
  minY: number | null;
  maxY: number | null;
  minZ: number | null;
  maxZ: number | null;
  overhangLeft: number;
  overhangRight: number;
  overhangFront: number;
  overhangRear: number;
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

export function assembledLabels(e: Envelope, format: (n: number) => string) {
  function dimension(n: number | null, minimum?: number) {
    return n !== null ? format(n) : minimum === undefined ? 'Unknown' : '≥ ' + format(minimum);
  }
  return {
    width: dimension(e.width, e.minWidth),
    depth: dimension(e.depth, e.minDepth),
    height: dimension(e.height, e.minHeight),
  };
}

// Use the same dimension order and minimum notation in the inspector and plan.
export function cabinetDimensions(
  c: Cabinet,
  e: Envelope,
  m: (n: number | null) => string,
  unit = '',
): [string, string][] {
  const shell = inspectShell(c.shell);
  const load = assembledLabels(e, m);
  const suffix = unit ? ' ' + unit : '';
  const dimensions = unit ? '' : ' W × D × H';
  const datum = !unit
    ? ''
    : wallMounted(c)
      ? 'Base above floor'
      : c.form?.kind === 'bartop' && c.installation?.kind !== 'pedestal'
        ? 'Surface height'
        : '';
  const lift = supportLift(c);
  const rows: [string, string][] = [];
  if (datum) {
    const h = c.form?.supportHeight ?? null;
    rows.push([datum, m(h) + (h === null ? '' : suffix)]);
  }
  if (!datum || lift !== 0) rows.push(['Support lift', m(lift) + (lift === null ? '' : suffix)]);
  return [
    ['Shell' + dimensions, [shell.width, shell.depth, shell.height].map(m).join(' × ') + suffix],
    ...rows,
    ['Assembled' + dimensions, [load.width, load.depth, load.height].join(' × ') + suffix],
  ];
}
export function cabinetReadout(
  c: Cabinet,
  e: Envelope,
  unit: string,
  scale: number,
  format: (value: number) => string,
) {
  const text = (render: (value: number) => string) =>
    cabinetDimensions(c, e, (n) => (n === null ? 'Unknown' : render(n * scale)), unit)
      .map((row) => row.join(' ').replaceAll('≥ ', '≥\u00a0'))
      .join(' · ');
  const short = text(format);
  const exact = text(String);
  return {
    short: short + (c.shell.left === null || c.shell.right === null ? ' · Stock unknown' : ''),
    detail: short === exact ? '' : 'Unrounded · ' + exact,
  };
}
export function reviewGeometry(doc: Cabinet, fit: Fit | null) {
  const parts: ReviewPart[] = [],
    missing: string[] = [],
    rv = doc.review,
    info = inspectShell(doc.shell),
    hardware = installedHardware(doc);
  let minCX = Infinity,
    maxCX = -Infinity,
    minCY = Infinity,
    maxCY = -Infinity,
    cMinX = Infinity,
    cMaxX = -Infinity,
    cMinY = Infinity,
    cMaxY = -Infinity,
    cMinW = 0,
    cMinD = 0,
    lift = hardware.lift,
    unkX = false,
    unkY = false,
    unkZ = false;

  if (rv) {
    for (const v of rv.vents) {
      const pts = boxPoints(v.body);
      if (!pts) {
        missing.push(v.label);
        if (v.kind !== 'exclusion') unkX = unkY = unkZ = true;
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
        unkX = unkY = unkZ = true;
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
      else unkZ = true;
      if (c.width !== null) cMinW = Math.max(cMinW, c.width);
      if (c.depth !== null) cMinD = Math.max(cMinD, c.depth);
      const loX = c.x !== null && c.width !== null ? c.x - c.width / 2 : null,
        hiX = c.x !== null && c.width !== null ? c.x + c.width / 2 : null,
        loY = c.y !== null && c.depth !== null ? c.y - c.depth / 2 : null,
        hiY = c.y !== null && c.depth !== null ? c.y + c.depth / 2 : null;
      if (loX !== null && hiX !== null) {
        cMinX = Math.min(cMinX, loX);
        cMaxX = Math.max(cMaxX, hiX);
      } else unkX = true;
      if (loY !== null && hiY !== null) {
        cMinY = Math.min(cMinY, loY);
        cMaxY = Math.max(cMaxY, hiY);
      } else unkY = true;
      if (loX === null || hiX === null || loY === null || hiY === null || c.height === null) {
        missing.push(c.label);
        continue;
      }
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
  const stand = standGeometry(doc);
  let extents: Bounds3 | null = null;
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
    overhangRear: 0,
    lift,
  };
  if (info.width !== null && info.height !== null && info.depth !== null) {
    let loadMinX = 0,
      loadMaxX = info.width,
      loadMinY = 0,
      loadMaxY = info.depth,
      loadMinZ = 0,
      loadMaxZ = info.height;
    const expand = (b: Bounds3) => {
      loadMinX = Math.min(loadMinX, b.min.x);
      loadMaxX = Math.max(loadMaxX, b.max.x);
      loadMinY = Math.min(loadMinY, b.min.y);
      loadMaxY = Math.max(loadMaxY, b.max.y);
      loadMinZ = Math.min(loadMinZ, b.min.z);
      loadMaxZ = Math.max(loadMaxZ, b.max.z);
    };
    if (fit) {
      for (const b of fit.blocks) if (b.points.length) expand(bounds(b.points));
      for (const it of fit.items) {
        if (it.envelope.length) expand(bounds(it.envelope));
        for (const s of it.solids)
          if (s.kind !== 'footprint' && s.kind !== 'required-empty' && s.points.length)
            expand(bounds(s.points));
      }
    } else if (
      doc.surfaces?.preview &&
      doc.source &&
      doc.shell.left !== null &&
      doc.shell.right !== null
    ) {
      const pw = doc.source.design.panel.width,
        ox = previewOffset(doc, info.width, doc.shell.left, doc.shell.right, pw);
      loadMinX = Math.min(loadMinX, ox);
      loadMaxX = Math.max(loadMaxX, ox + pw);
      if (
        info.length !== null &&
        doc.shell.rearY !== null &&
        doc.shell.run !== null &&
        info.pitch !== null
      ) {
        const extra = doc.source.design.panel.depth - info.length;
        if (extra > 0)
          loadMaxY = Math.max(
            loadMaxY,
            doc.shell.rearY + doc.shell.run + extra * Math.cos((info.pitch * Math.PI) / 180),
          );
      }
    }
    if (doc.equipment) {
      const eq = doc.equipment,
        eg = equipmentGeometry(eq);
      for (const p of eg.parts) {
        if (eq.display?.external && (p.owner === 'display' || p.owner === 'cover')) continue;
        if (physical(p) && p.role !== 'space') expand(bounds(p.points));
      }
      if (
        (eq.display &&
          !eq.display.external &&
          (!boxPoints(eq.display.body) ||
            (eq.display.cover && eg.missing.includes('Bezel geometry')))) ||
        (eq.marquee &&
          (!boxPoints(eq.marquee.body) ||
            eg.missing.includes(
              eq.marquee.mode === 'printed' ? 'Printed insert' : 'Digital insert',
            ))) ||
        eg.boardBodyUnknown ||
        eq.modules.some((m) => !boxPoints(m.body))
      )
        unkX = unkY = unkZ = true;
    }
    if (stand.active && stand.arrangement === 'attached') {
      if (stand.cabinetTransportBox) expand(stand.cabinetTransportBox);
      if (stand.incomplete) unkX = unkY = unkZ = true;
    }
    if (hardware.outlines.side) expand(hardware.outlines.side);
    for (const x of knownDeckSides(doc)) {
      loadMinX = Math.min(loadMinX, x);
      loadMaxX = Math.max(loadMaxX, x);
    }
    if (doc.installation) {
      const assembly = installationGeometry(doc);
      if (assembly.incomplete) unkX = unkY = unkZ = true;
      if (assembly.points.length) expand(bounds(assembly.points));
      if (doc.installation.kind === 'driver')
        for (const p of pedals(doc)) {
          if (p.box) expand(p.box);
          else unkX = unkY = unkZ = true;
        }
    }
    for (const part of hardware.bodies) expand(part.box);
    if (hardware.incomplete) unkX = unkY = unkZ = true;
    const nonSolid = new Set<ReviewRole>(['exclusion', 'airpath', 'removal', 'contact', 'passage']);
    for (const p of parts) if (!nonSolid.has(p.role)) expand(bounds(p.points));
    const minX = Math.min(loadMinX, cMinX),
      maxX = Math.max(loadMaxX, cMaxX),
      minY = Math.min(loadMinY, cMinY),
      maxY = Math.max(loadMaxY, cMaxY),
      minW = Math.max(maxX - minX, cMinW),
      minD = Math.max(maxY - minY, cMinD),
      minH = loadMaxZ - Math.min(-lift, loadMinZ);
    // Transport Z is measured up from the lowest point. The drawing origin
    // stays at the shell base, including when a pedestal extends below it.
    extents = {
      min: { x: minX, y: minY, z: Math.min(-lift, loadMinZ) },
      max: { x: maxX, y: maxY, z: loadMaxZ },
    };
    assembled = {
      width: unkX ? null : minW,
      depth: unkY ? null : minD,
      height: unkZ ? null : minH,
      minWidth: minW,
      minDepth: minD,
      minHeight: minH,
      minX,
      maxX,
      minY,
      maxY,
      minZ: 0,
      maxZ: unkZ ? null : minH,
      overhangLeft: Math.max(0, -loadMinX),
      overhangRight: Math.max(0, loadMaxX - info.width),
      overhangFront: Math.max(0, loadMaxY - info.depth),
      overhangRear: Math.max(0, -loadMinY),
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
  return {
    parts,
    missing,
    assembled,
    footprint,
    hardware,
    extents,
    separateTransport: stand.separateTransportBox,
  };
}

// A detachable pedestal travels with the assembly. A countertop or the
// height of a wall mounting is only a room datum, never transport height.
export function supportLift(c: Cabinet) {
  const floor = floorLevel(c);
  if (floor.incomplete) return null;
  if (c.installation?.kind !== 'pedestal') return floor.lift;
  const h = c.form?.supportHeight;
  return h == null ? null : floor.lift + h;
}
