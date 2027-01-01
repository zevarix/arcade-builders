import { assessPanelThickness } from '../hardware/button-catalog.mjs';
import { getButtonProfile, profileName } from '../hardware/button-profiles.mjs';
import { deckOptions } from '../hardware/deck-profiles.mjs';
import {
  outlineCore,
  outlineDistance,
  platesTouch,
  rectangleCorners,
  roundedTouch,
  segmentDistance,
  type Point,
} from '../model.mjs';
import { accessoryGeometry } from './accessory-geometry.mjs';
import { virtualPart } from './accessory-model.mjs';
import { blankOrigin, customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { cabinetEquipment } from './display-stand-geometry.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { boxPoints, physical } from './equipment-geometry.mjs';
import type {
  ControlMachiningState,
  DeckConflict,
  DeckConflictKind,
  DeckMachiningControlPlan,
  DeckMachiningPlan,
  DeckMachiningPlanOptions,
  DeckPocket,
  DeckResolvedMountHole,
  DeckResolvedPlate,
  ResolvedControlHardware,
} from './machining-deck-model.mjs';
import {
  deckControlKey,
  validateControlMachining,
  validateDeckPockets,
  type ControlHardwareRef,
} from './machining-deck-schema.mjs';
import { Geo } from './outline-math.mjs';
import { outlinesTouch } from './outline-math-intersections.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { stationScene } from './station-geometry.mjs';
import { controlKinds, type PlayerStation } from './station-model.mjs';
import { aperture } from './series-window.mjs';
import { cleatCode, railCode } from './structure-model.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import { perimeterCleat, woodMembers } from './woodworking-geometry.mjs';

const MM = 25.4;
const RAD = Math.PI / 180;
const EPS = 1e-9;
export const TOL = 1e-7;
const MIN_WEB = 0.125;
export const FLUSH_PROBE = 0.01;
export const DEFAULT_PLATE_T = 0.0625;

interface Rect2 {
  x: number;
  y: number;
  width: number;
  depth: number;
  angle: number;
}
export interface Capsule2 {
  a: Point;
  b: Point;
  radius: number;
}
interface Obstacle3 {
  label: string;
  points: Point3[];
  tilt: number;
  display?: boolean;
}
interface FramingMember3 {
  code: string;
  label: string;
  points: Point3[];
  tilt: number;
  opIndex?: number;
}

export const toRect = (r: {
  x: number;
  u: number;
  width: number;
  depth: number;
  angle: number;
}): Rect2 => ({
  x: r.x,
  y: r.u,
  width: r.width,
  depth: r.depth,
  angle: r.angle,
});
export const mountCapsule = (h: DeckResolvedMountHole, ox = 0, oy = 0): Capsule2 => {
  const half = h.slot ? (h.slot.length - h.diameter) / 2 : 0;
  const a = (h.slot?.angle ?? 0) * RAD;
  const dx = half * Math.cos(a);
  const dy = half * Math.sin(a);
  const x = h.x - ox;
  const y = h.u - oy;
  return { a: [x - dx, y - dy], b: [x + dx, y + dy], radius: h.diameter / 2 };
};
const obbLocal = (r: Rect2, x: number, y: number): Point => {
  const a = r.angle * RAD;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const dx = x - r.x;
  const dy = y - r.y;
  return [dx * c + dy * s, -dx * s + dy * c];
};
const obbTouchesCircle = (r: Rect2, x: number, y: number, rad: number): boolean => {
  const [lx, ly] = obbLocal(r, x, y);
  return (
    Math.hypot(Math.max(0, Math.abs(lx) - r.width / 2), Math.max(0, Math.abs(ly) - r.depth / 2)) <=
    rad + TOL
  );
};
const capsuleTouchesObb = (cap: Capsule2, r: Rect2): boolean => {
  const la = obbLocal(r, cap.a[0], cap.a[1]);
  const lb = obbLocal(r, cap.b[0], cap.b[1]);
  const hw = r.width / 2;
  const hd = r.depth / 2;
  if (
    (Math.abs(la[0]) <= hw + TOL && Math.abs(la[1]) <= hd + TOL) ||
    (Math.abs(lb[0]) <= hw + TOL && Math.abs(lb[1]) <= hd + TOL)
  )
    return true;
  const box: Point[] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  const seg: Capsule2 = { a: la, b: lb, radius: cap.radius };
  return box.some((p, i) => {
    const q = box[(i + 1) % 4];
    return q !== undefined && segmentDistance(seg, { a: p, b: q, radius: 0 }) <= cap.radius + TOL;
  });
};
const capsuleTouchesPocket = (cap: Capsule2, p: DeckPocket): boolean => {
  const dx = p.width / 2 - p.radius;
  const dy = p.height / 2 - p.radius;
  if (
    [cap.a, cap.b].some(([x, y]) => Math.abs(x - p.x) <= dx + TOL && Math.abs(y - p.y) <= dy + TOL)
  )
    return true;
  const pts = outlineCore(p);
  return pts.some((a, i) => {
    const b = pts[(i + 1) % 4];
    return (
      b !== undefined && segmentDistance(cap, { a, b, radius: 0 }) <= cap.radius + p.radius + TOL
    );
  });
};
const obbTouchesPocket = (r: Rect2, p: DeckPocket): boolean => {
  const pts = rectangleCorners(r);
  if (pts.some((pt) => outlineDistance(p, pt) <= TOL)) return true;
  if (outlineCore(p).some(([x, y]) => obbTouchesCircle(r, x, y, p.radius))) return true;
  return pts.some((a, i) => {
    const b = pts[(i + 1) % 4];
    return b !== undefined && capsuleTouchesPocket({ a, b, radius: 0 }, p);
  });
};

const dot3 = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross3 = (a: Point3, b: Point3): Point3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const tiltAxes = (tilt: number): [Point3, Point3, Point3] => {
  const t = tilt * RAD;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: c, z: s },
    { x: 0, y: -s, z: c },
  ];
};
function boxesOverlap3D(
  aPts: readonly Point3[],
  aAxes: readonly [Point3, Point3, Point3],
  bPts: readonly Point3[],
  bAxes: readonly [Point3, Point3, Point3],
): boolean {
  if (!aPts.length || !bPts.length) return false;
  const axes: Point3[] = [...aAxes, ...bAxes];
  for (const a of aAxes) for (const b of bAxes) axes.push(cross3(a, b));
  for (const ax of axes) {
    const len = Math.hypot(ax.x, ax.y, ax.z);
    if (len < EPS) continue;
    let minA = Infinity;
    let maxA = -Infinity;
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of aPts) {
      const v = dot3(p, ax);
      if (v < minA) minA = v;
      if (v > maxA) maxA = v;
    }
    for (const p of bPts) {
      const v = dot3(p, ax);
      if (v < minB) minB = v;
      if (v > maxB) maxB = v;
    }
    if (Math.max(minA - maxB, minB - maxA) / len >= -TOL) return false;
  }
  return true;
}

// Exact pitched deck projection matching stationFrame(c) in station-geometry.mts.
export function deckProjector(c: Cabinet) {
  const l = c.players;
  const { rearY, rear, width: shellW } = c.shell;
  const { pitch } = inspectShell(c.shell);
  if (
    !l?.width ||
    !l.depth ||
    pitch === null ||
    shellW === null ||
    rearY === null ||
    rear === null ||
    l.lift === null ||
    l.rise === null
  )
    return null;
  const offset = l.mode === 'integrated' ? 0 : l.thickness;
  if (offset === null) return null;
  const center = (shellW - l.width) / 2;
  const z0 = rear + l.lift + l.rise;
  const s = Math.sin(pitch * RAD);
  const v = Math.cos(pitch * RAD);
  const panel = (x: number, u: number, h = 0): Point3 => ({
    x: center + x,
    y: rearY + u * v + (offset + h) * s,
    z: z0 - u * s + (offset + h) * v,
  });
  const axesFor = (angleDeg: number): [Point3, Point3, Point3] => {
    const a = angleDeg * RAD;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return [
      { x: ca, y: sa * v, z: -sa * s },
      { x: -sa, y: ca * v, z: -ca * s },
      { x: 0, y: s, z: v },
    ];
  };
  const prismFromRect = (r: Rect2, hTop: number, hBot: number) => {
    const pts = rectangleCorners(r);
    return {
      points: [hTop, hBot].flatMap((h) => pts.map(([x, u]) => panel(x, u, h))),
      axes: axesFor(r.angle),
    };
  };
  return { panel, axesFor, prismFromRect, center, rearY, rear, s, v };
}

function prism3(
  x: number | null,
  y: number,
  z: number,
  width: number | null,
  depth: number,
  height: number,
): Point3[] {
  if (x === null || width === null) return [];
  return [z, z + height].flatMap((level) => [
    { x, y, z: level },
    { x: x + width, y, z: level },
    { x: x + width, y: y + depth, z: level },
    { x, y: y + depth, z: level },
  ]);
}

// Structural member geometry without calling structuralMembers()/inspectPanel() to prevent recursion.
function deckFramingMembers(c: Cabinet): FramingMember3[] {
  const operations = c.construction?.operations ?? [];
  const cleats = operations.flatMap((op, i) =>
    op.kind === 'cleat' ? [{ op, i, code: cleatCode(i) }] : [],
  );
  const wood = woodMembers(c);
  if (!c.rails?.length && !cleats.length && !wood.length) return [];
  const { inside, width } = inspectShell(c.shell);
  const { left, right } = c.shell;
  const out: FramingMember3[] = [];
  for (const [i, rail] of (c.rails ?? []).entries()) {
    const points = prism3(left, rail.y, rail.z, inside, rail.depth, rail.height);
    if (points.length) out.push({ code: railCode(i), label: rail.label, points, tilt: 0 });
  }
  for (const { op, i, code } of cleats) {
    if (op.panel !== 'left' && op.panel !== 'right') {
      const m = perimeterCleat(c, op, code);
      if (m.points.length)
        out.push({ code, label: op.label, points: m.points, tilt: m.tilt, opIndex: i });
      continue;
    }
    const x =
      op.panel === 'left'
        ? left
        : width === null || right === null
          ? null
          : width - right - op.depth;
    const origin = blankOrigin(c, op.panel);
    const along = op.direction === 'along';
    const depth = along ? op.width : op.length;
    const height = along ? op.length : op.width;
    const points = prism3(x, op.x + origin.x, op.y + origin.y, op.depth, depth, height);
    if (points.length) out.push({ code, label: op.label, points, tilt: 0, opIndex: i });
  }
  for (const w of wood)
    if (w.points.length) out.push({ code: w.code, label: w.label, points: w.points, tilt: w.tilt });
  return out;
}

function cabinetObstacles(c: Cabinet): Obstacle3[] {
  const out: Obstacle3[] = [];
  const eq = cabinetEquipment(c);
  for (const p of eq.allParts) {
    if (!physical(p) || p.role === 'space' || !p.points.length) continue;
    out.push({
      label: p.label,
      points: p.points,
      tilt: p.tilt,
      display: p.owner === 'display' || p.owner === 'cover',
    });
  }
  for (const a of c.accessories ?? []) {
    if (virtualPart(a.kind) || a.face === 'floor') continue;
    const g = accessoryGeometry(c, a);
    if (!g) continue;
    if (g.inside.length) out.push({ label: a.label, points: g.inside, tilt: g.tilt });
    if (a.face === 'deck' && g.outside.length)
      out.push({ label: a.label, points: g.outside, tilt: g.tilt });
    for (const s of g.spaces)
      if (s.role === 'box' && s.points.length)
        out.push({ label: a.label + ' box', points: s.points, tilt: g.tilt });
  }
  for (const d of c.review?.doors ?? []) {
    const pt = boxPoints(d.body);
    if (pt) out.push({ label: d.label, points: pt, tilt: d.body.tilt ?? 0 });
  }
  for (const p of c.review?.contacts ?? []) {
    if (p.x === null || p.y === null || !p.width || !p.depth || !p.height) continue;
    const pt = prism3(p.x - p.width / 2, p.y - p.depth / 2, -p.height, p.width, p.depth, p.height);
    if (pt.length) out.push({ label: p.label + ' support', points: pt, tilt: 0 });
  }
  return out;
}

export function deckBlankOffset(c: Cabinet): { ox: number; oy: number } | null {
  const l = c.players;
  if (!l || l.width === null) return null;
  if (customLayer(c, 'top') && !c.mount && l.mode !== 'removable' && c.geometry) {
    const b = Geo.bounds(c.geometry.top);
    return { ox: l.width / 2 + b.x, oy: b.y };
  }
  const { width: shellW, left } = c.shell;
  if (shellW === null || left === null) return { ox: 0, oy: 0 };
  return { ox: left - (shellW - l.width) / 2, oy: 0 };
}

function deckOperationRects(c: Cabinet, skipOpIndices: ReadonlySet<number>) {
  const l = c.players;
  if (l?.mode !== 'integrated') return [];
  const ops = c.construction?.operations ?? [];
  if (!ops.some((op) => op.panel === 'deck')) return [];
  const row = stockSchedule(c).find((r) => r.key === 'deck');
  const off = deckBlankOffset(c);
  if (!row?.width || !row.span || !off) return [];
  const w = row.width;
  const h = row.span;
  const out: { label: string; rects: Rect2[]; circles: { x: number; y: number; r: number }[] }[] =
    [];
  for (const [i, op] of ops.entries()) {
    if (op.panel !== 'deck' || skipOpIndices.has(i)) continue;
    const vertical =
      op.direction === 'along' || op.direction === 'left' || op.direction === 'right';
    const x = (op.direction === 'right' ? w - op.width : op.x) + off.ox;
    const y = (op.direction === 'top' ? h - op.width : op.y) + off.oy;
    const mw = vertical ? op.width : op.length;
    const mh = vertical ? op.length : op.width;
    const rects: Rect2[] = [];
    const circles: { x: number; y: number; r: number }[] = [];
    if (op.kind !== 'screw')
      rects.push({ x: x + mw / 2, y: y + mh / 2, width: mw, depth: mh, angle: 0 });
    if (op.count) {
      const span = (op.count - 1) * op.pitch;
      const plate = op.kind === 'bracket';
      for (let k = 0; k < op.count; k++) {
        const u = k * op.pitch + (plate ? (op.length - span) / 2 : 0);
        const v = plate ? op.width / 2 : 0;
        circles.push({ x: x + (vertical ? v : u), y: y + (vertical ? u : v), r: op.diameter / 2 });
      }
    }
    out.push({ label: 'deck ' + op.kind + ' ' + op.label, rects, circles });
  }
  return out;
}

const wrapDeg = (deg: number) => {
  let w = deg;
  while (w <= -180) w += 360;
  while (w > 180) w -= 360;
  return w === 0 ? 0 : w;
};
const localToDeck = (s: PlayerStation, lx: number, lu: number, la = 0) => {
  if (s.x === null || s.up === null || s.angle === null) return null;
  const r = s.angle * RAD;
  const c = Math.cos(r);
  const sn = Math.sin(r);
  return { x: s.x + lx * c + lu * sn, u: s.up - lx * sn + lu * c, angle: wrapDeg(s.angle + la) };
};
const lightHardware = (
  ref: ControlHardwareRef,
  kind: 'stick' | 'button' | 'aux' | 'trackball' | 'spinner' | 'wheel',
): ResolvedControlHardware | null => {
  if (ref.catalog === 'button') {
    const bp = getButtonProfile(ref.id);
    if (!bp) return null;
    const h = bp.holeDiameterMm;
    return {
      ref,
      label: profileName(bp),
      manufacturer: bp.manufacturer,
      model: bp.model,
      hole: h !== null ? h / MM : null,
      plateThicknessIn: null,
      retainerOutsideRadiusIn: null,
      panelThicknessMm: bp.panelThicknessMm
        ? { min: bp.panelThicknessMm.min, max: bp.panelThicknessMm.max }
        : null,
      buttonProfile: bp,
      unresolved: [],
      disclosures: [],
    };
  }
  if (ref.catalog === 'deck') {
    if (kind !== 'trackball' && kind !== 'spinner') return null;
    const opt = deckOptions(kind).find((o) => o.profile.id + '/' + o.id === ref.id);
    if (!opt) return null;
    const mx = 'maxPanelThickness' in opt.profile ? opt.profile.maxPanelThickness : undefined;
    return {
      ref,
      label:
        opt.profile.manufacturer + ' ' + opt.profile.model + (opt.label ? ' · ' + opt.label : ''),
      manufacturer: opt.profile.manufacturer,
      model: opt.profile.model,
      hole: opt.hole ?? null,
      plateThicknessIn: null,
      retainerOutsideRadiusIn: null,
      panelThicknessMm: null,
      ...(mx ? { maxPanelThickness: mx } : {}),
      deckOption: opt,
      unresolved: [],
      disclosures: [],
    };
  }
  return {
    ref,
    label: ref.id,
    manufacturer: '',
    model: ref.id,
    hole: null,
    plateThicknessIn: null,
    retainerOutsideRadiusIn: null,
    panelThicknessMm: null,
    unresolved: [],
    disclosures: [],
  };
};
const cfApplies = (cf: DeckConflict, sId: string, cId: string, key: string) =>
  (cf.controlId === cId && (!cf.stationId || cf.stationId === sId)) ||
  cf.controlId === key ||
  (!cf.pocketId && (cf.otherId === cId || cf.otherId === key));

export function coreDeckPlan(
  c: Cabinet,
  unit: Unit = 'in',
  options?: DeckMachiningPlanOptions,
): DeckMachiningPlan | null {
  const l = c.players;
  if (!l) return null;
  const fmt = measurements(unit).length;
  const pockets =
    options?.draft && Object.hasOwn(options.draft, 'pockets')
      ? (validateDeckPockets(options.draft.pockets) ?? [])
      : (l.pockets ?? []);
  const allConflicts: DeckConflict[] = [...(options?.conflicts ?? [])];
  const badPocketIds = new Set(allConflicts.flatMap((cf) => (cf.pocketId ? [cf.pocketId] : [])));
  const tooDeep = (d: number) => l.thickness !== null && d >= l.thickness - EPS;
  const pocketDepthCf = new Map<string, DeckConflict>();
  for (const p of pockets) {
    if (!tooDeep(p.depth)) continue;
    const cf: DeckConflict = {
      kind: 'thickness',
      pocketId: p.id,
      message: 'Deck pocket ' + p.label + ' depth reaches or exceeds deck thickness.',
    };
    pocketDepthCf.set(p.id, cf);
    allConflicts.push(cf);
    badPocketIds.add(p.id);
  }
  const placed = new Map((stationScene(c)?.controls ?? []).map((item) => [item.control.id, item]));
  const controls: DeckMachiningControlPlan[] = [];
  const summary = { measured: 0, incomplete: 0, conflict: 0, unmeasured: 0, total: 0 };
  for (const s of l.stations) {
    for (const q of s.controls) {
      const key = deckControlKey(s.id, q.id);
      const raw =
        options?.previewControl?.key === key
          ? options.previewControl.machining
          : options?.draft && Object.hasOwn(options.draft.controls, key)
            ? options.draft.controls[key]
            : q.machining;
      const m = validateControlMachining(raw, q.kind);
      const { recess: mr, plate: mp, mounts: mm, underside: mu } = m ?? {};
      const hw = m?.hardware ? lightHardware(m.hardware, q.kind) : null;
      const at = (dx: number, dy: number, a = 0) =>
        q.x !== null && q.up !== null ? localToDeck(s, q.x + dx, q.up + dy, a) : null;
      const rectAt = (
        src:
          | { width: number; depth: number; offsetX: number; offsetY: number; angle: number }
          | undefined,
      ) => {
        const pt = src ? at(src.offsetX, src.offsetY, src.angle) : null;
        return src && pt
          ? { x: pt.x, u: pt.u, width: src.width, depth: src.depth, angle: pt.angle }
          : null;
      };
      const origin = at(0, 0);
      const sc = placed.get(q.id);
      const x = sc?.x ?? origin?.x ?? null;
      const u = sc?.u ?? origin?.u ?? null;
      const rPt = mr ? at(mr.offsetX, mr.offsetY) : null;
      const recess =
        mr && rPt ? { x: rPt.x, u: rPt.u, diameter: mr.diameter, depth: mr.depth } : null;
      const pRect = rectAt(mp);
      const plate: DeckResolvedPlate | null =
        pRect && mp
          ? { ...pRect, ...(mp.thickness != null ? { thickness: mp.thickness } : {}) }
          : null;
      const mHoles: DeckResolvedMountHole[] = [];
      for (const [index, h] of (mm?.holes ?? []).entries()) {
        const pt = at(h.dx, h.dy, h.slot?.angle ?? 0);
        if (pt)
          mHoles.push({
            index,
            x: pt.x,
            u: pt.u,
            diameter: h.diameter,
            kind: h.kind,
            depth: h.depth,
            ...(h.slot ? { slot: { length: h.slot.length, angle: pt.angle } } : {}),
          });
      }
      const mounts = mm && mHoles.length ? { pattern: mm.pattern, holes: mHoles } : null;
      const uRect = rectAt(mu);
      const underside = uRect && mu ? { ...uRect, height: mu.height } : null;
      const itemConflicts = allConflicts.filter((cf) => cfApplies(cf, s.id, q.id, key));
      const addThick = (message: string) => {
        const cf: DeckConflict = { kind: 'thickness', stationId: s.id, controlId: q.id, message };
        itemConflicts.push(cf);
        allConflicts.push(cf);
      };
      const badRecess = mr !== undefined && tooDeep(mr.depth);
      if (badRecess) addThick('Blind recess depth reaches or exceeds deck thickness.');
      const badMount = new Set<number>();
      for (const [index, h] of (mm?.holes ?? []).entries()) {
        if (h.kind === 'blind' && h.depth !== null && tooDeep(h.depth)) {
          badMount.add(index);
          addThick('Blind mount ' + (index + 1) + ' depth reaches or exceeds deck thickness.');
        }
      }
      let coveringPocket: DeckPocket | null = null;
      let pocketIssue = false;
      if (x !== null && u !== null && pockets.length) {
        if (recess) {
          pocketIssue = pockets.some(
            (p) => outlineDistance(p, [recess.x, recess.u]) <= recess.diameter / 2 + TOL,
          );
        } else {
          const r = (m?.hole ?? q.diameter ?? 0) / 2;
          const hit: [DeckPocket, number][] = [];
          for (const p of pockets) {
            const d = outlineDistance(p, [x, u]);
            if (d <= r + TOL) hit.push([p, d]);
          }
          if (hit.length === 1 && hit[0]) {
            const [p, d] = hit[0];
            if (m?.hole != null && d + m.hole / 2 < -TOL) {
              coveringPocket = p;
              const pcf = pocketDepthCf.get(p.id);
              if (pcf) itemConflicts.push({ ...pcf, stationId: s.id, controlId: q.id });
              if (badPocketIds.has(p.id)) pocketIssue = true;
            } else pocketIssue = true;
          } else if (hit.length > 1) pocketIssue = true;
        }
      }
      const hasPocketCf = pocketIssue || itemConflicts.some((cf) => cf.kind === 'pocket');
      const localThickness =
        l.thickness === null ||
        hasPocketCf ||
        badRecess ||
        (mr !== undefined && m?.hole === null) ||
        itemConflicts.some((cf) => cf.kind === 'thickness')
          ? null
          : mr
            ? l.thickness - mr.depth
            : coveringPocket
              ? l.thickness - coveringPocket.depth
              : l.thickness;
      const unresolved: string[] = [];
      let blocking = badRecess || badMount.size > 0;
      if (x === null || u === null) {
        unresolved.push('Deck center coordinates incomplete.');
        if (m) blocking = true;
      }
      if (!m) unresolved.push('No hardware or measured opening assigned.');
      else {
        if (m.hardware && !hw) {
          unresolved.push('Reference unavailable (' + m.hardware.id + ').');
          blocking = true;
        }
        if (m.hole === null) {
          unresolved.push('Through-opening diameter required.');
          blocking = true;
        }
        if (
          (mr || coveringPocket || mm?.holes.some((h) => h.kind === 'blind')) &&
          l.thickness === null
        ) {
          unresolved.push('Deck thickness required for blind cuts.');
          blocking = true;
        }
      }
      const state: ControlMachiningState = itemConflicts.length
        ? 'conflict'
        : !m
          ? 'unmeasured'
          : blocking
            ? 'incomplete'
            : 'measured';
      const operations: string[] = [];
      if (m?.hole != null && x !== null && u !== null)
        operations.push('Through opening Ø ' + fmt(m.hole) + ' @ X ' + fmt(x) + ', Y ' + fmt(u));
      if (recess && !badRecess)
        operations.push('Underside recess Ø ' + fmt(recess.diameter) + ' × ' + fmt(recess.depth));
      if (coveringPocket && !hasPocketCf && !badPocketIds.has(coveringPocket.id))
        operations.push(
          'Uses pocket ' + coveringPocket.label + ' · Depth ' + fmt(coveringPocket.depth),
        );
      summary[state]++;
      summary.total++;
      controls.push({
        key,
        stationId: s.id,
        stationLabel: s.label,
        stationAngle: s.angle,
        controlId: q.id,
        label: q.label,
        kind: q.kind,
        kindLabel: controlKinds[q.kind],
        assignment: q.assignment,
        visibleDiameter: q.diameter,
        x,
        u,
        angle: origin?.angle ?? (s.angle === null ? null : wrapDeg(s.angle)),
        machining: m,
        hardware: hw,
        provenance: !m ? 'none' : m.hardware ? 'variant' : 'manual',
        state,
        hole: m?.hole ?? null,
        recess,
        plate,
        mounts,
        underside,
        localThickness,
        coveringPocketId: hasPocketCf ? null : (coveringPocket?.id ?? null),
        unresolved,
        disclosures: [],
        conflicts: itemConflicts,
        operations,
      });
    }
  }
  const sShell = inspectShell(c.shell);
  const target = {
    kind: 'deck' as const,
    id: 'players' as const,
    label: l.mode === 'removable' ? 'Removable player deck' : 'Integrated player deck',
    mode: l.mode,
    width: l.width,
    depth: l.depth,
    thickness: l.thickness,
    stationCount: l.stations.length,
    controlCount: summary.total,
    pitch: sShell.pitch,
  };
  const warnings: string[] = [];
  if (l.width === null || l.depth === null) warnings.push('Measure deck width and depth.');
  if (l.thickness === null) warnings.push('Deck thickness unknown.');
  warnings.push('Verify hardware revisions, stack, wiring and fit on scrap.');
  return { target, unit, controls, pockets, conflicts: allConflicts, summary, warnings };
}

export const ctrlTag = (ctrl: DeckMachiningControlPlan) => ctrl.stationLabel + ' · ' + ctrl.label;

export function deckMachiningConflicts(
  c: Cabinet,
  options?: DeckMachiningPlanOptions,
): DeckConflict[] {
  const l = c.players;
  if (!l) return [];
  const base = coreDeckPlan(c, 'in', {
    ...(options?.draft ? { draft: options.draft } : {}),
    ...(options?.previewControl ? { previewControl: options.previewControl } : {}),
  });
  if (!base) return [];
  const machined = base.controls.filter((ctrl) => ctrl.machining !== undefined);
  if (!machined.length && !base.pockets.length) return [];

  const conflicts: DeckConflict[] = [];
  const seen = new Set<string>();
  const push = (cf: DeckConflict) => {
    const sig = [
      cf.kind,
      cf.stationId ?? '',
      cf.controlId ?? '',
      cf.otherId ?? '',
      cf.pocketId ?? '',
      cf.message,
    ].join('|');
    if (seen.has(sig)) return;
    seen.add(sig);
    conflicts.push(cf);
  };
  const badPockets = new Map<string, string>();
  const markPocket = (p: DeckPocket, kind: DeckConflictKind, message: string, otherId?: string) => {
    if (!badPockets.has(p.id)) badPockets.set(p.id, message);
    push({ kind, pocketId: p.id, ...(otherId ? { otherId } : {}), message });
  };

  const width = l.width;
  const depth = l.depth;
  const thickness = l.thickness;
  const customTop = !c.mount && customLayer(c, 'top') ? c.geometry?.top : undefined;
  const edgeKind: DeckConflictKind = customTop ? 'outline' : 'edge';

  const signedClearance = (pt: Point): number | null => {
    if (width === null || depth === null) return null;
    if (customTop) {
      const p = { x: pt[0] - width / 2, y: pt[1] };
      const d = Geo.nearest(customTop, p).d;
      return Geo.inside(customTop, p) ? d : -d;
    }
    return Math.min(pt[0], width - pt[0], pt[1], depth - pt[1]);
  };
  const circleBreaksOutline = (cx: number, cy: number, r: number): boolean => {
    const cl = signedClearance([cx, cy]);
    return cl !== null && cl - r <= TOL;
  };
  const rectBreaksOutline = (r: Rect2, strict: boolean): boolean => {
    if (width === null || depth === null) return false;
    const pts = rectangleCorners(r);
    const lim = strict ? TOL : -TOL;
    if (pts.some((pt) => (signedClearance(pt) ?? Infinity) <= lim)) return true;
    if (customTop) {
      const shifted = pts.map(([x, y]) => ({ x: x - width / 2, y }));
      if (outlinesTouch(customTop, shifted)) return true;
    }
    return false;
  };
  const capsuleBreaksOutline = (cap: Capsule2): boolean => {
    if (width === null || depth === null) return false;
    if (
      circleBreaksOutline(cap.a[0], cap.a[1], cap.radius) ||
      circleBreaksOutline(cap.b[0], cap.b[1], cap.radius)
    )
      return true;
    if (customTop) {
      const len = Math.hypot(cap.b[0] - cap.a[0], cap.b[1] - cap.a[1]);
      if (len > EPS) {
        const steps = Math.max(4, Math.ceil(len / 0.125));
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          if (
            circleBreaksOutline(
              cap.a[0] + (cap.b[0] - cap.a[0]) * t,
              cap.a[1] + (cap.b[1] - cap.a[1]) * t,
              cap.radius,
            )
          )
            return true;
        }
      }
    }
    return false;
  };
  const pocketBreaksOutline = (p: DeckPocket): boolean => {
    if (width === null || depth === null) return false;
    if (outlineCore(p).some((pt) => (signedClearance(pt) ?? Infinity) - p.radius <= TOL))
      return true;
    if (customTop) {
      const box = rectangleCorners({ x: p.x, y: p.y, width: p.width, depth: p.height, angle: 0 });
      if (
        outlinesTouch(
          customTop,
          box.map(([x, y]) => ({ x: x - width / 2, y })),
        )
      )
        return true;
    }
    return false;
  };

  // Display window rectangle in deck coordinates (for horizontal/angled windows in deck).
  const win = aperture(c);
  const winRect: Rect2 | null =
    win && width !== null && c.shell.width !== null
      ? (() => {
          const left = (c.shell.width - width) / 2;
          const x0 = win.a.x - left;
          const x1 = win.b.x - left;
          return {
            x: (x0 + x1) / 2,
            y: (win.first + win.last) / 2,
            width: x1 - x0,
            depth: win.last - win.first,
            angle: 0,
          };
        })()
      : null;

  // Deck T-molding grooves projected into deck (x, u) segments.
  const proj = deckProjector(c);
  const trimRuns: {
    name: string;
    slotDepth: number;
    offset: number;
    slotWidth: number;
    segments: [Point, Point][];
  }[] = [];
  if (proj) {
    for (const t of trimSchedule(c)) {
      if (!t.run.edge.startsWith('deck:') || !t.run.groove || !t.groove) continue;
      const { slotDepth, offset, slotWidth } = t.run;
      const edgePoint = t.edge?.point;
      if (!slotDepth || !offset || !slotWidth || !edgePoint) continue;
      const toDeck = (p: Point3): Point => [
        p.x - proj.center,
        (p.y - proj.rearY) * proj.v - (p.z - proj.rear) * proj.s,
      ];
      const segments: [Point, Point][] = t.spans.map((sp) => [
        toDeck(edgePoint(sp.from)),
        toDeck(edgePoint(sp.to)),
      ]);
      if (segments.length) trimRuns.push({ name: t.name, slotDepth, offset, slotWidth, segments });
    }
  }
  const reachesTrimDepth = (cutDepth: number | null, offset: number, slotWidth: number) =>
    cutDepth === null || thickness === null || thickness - cutDepth <= offset + slotWidth / 2 + TOL;

  // 3D framing members, cabinet obstacles, and deck construction operations.
  const framing = deckFramingMembers(c);
  const framingOpIndices = new Set(
    framing.flatMap((m) => (m.opIndex !== undefined ? [m.opIndex] : [])),
  );
  const deckOps = deckOperationRects(c, framingOpIndices);
  const obstacles = cabinetObstacles(c);

  const check3DPrism = (
    ctrl: DeckMachiningControlPlan,
    featureName: string,
    rect: Rect2,
    hTop: number,
    hBot: number,
    checkObstacles: boolean,
  ) => {
    if (!proj) return;
    const { points, axes } = proj.prismFromRect(rect, hTop, hBot);
    for (const member of framing) {
      if (boxesOverlap3D(points, axes, member.points, tiltAxes(member.tilt)))
        push({
          kind: 'framing',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message:
            ctrlTag(ctrl) +
            ' ' +
            featureName +
            ' collides with ' +
            member.code +
            ' · ' +
            member.label +
            '.',
        });
    }
    if (!checkObstacles) return;
    for (const obs of obstacles) {
      if (boxesOverlap3D(points, axes, obs.points, tiltAxes(obs.tilt)))
        push({
          kind: obs.display && featureName !== 'underside' ? 'display' : 'underside',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: ctrlTag(ctrl) + ' ' + featureName + ' collides with ' + obs.label + '.',
        });
    }
  };

  // 1. Per-control edge, outline, trim, display, thickness, self-mount, framing, and 3D checks.
  for (const ctrl of machined) {
    if (ctrl.x === null || ctrl.u === null) continue;
    const tag = ctrlTag(ctrl);
    const hole = ctrl.hole;
    const recess = ctrl.recess;
    const plate = ctrl.plate ? toRect(ctrl.plate) : null;
    const under = ctrl.underside ? toRect(ctrl.underside) : null;
    const caps = (ctrl.mounts?.holes ?? []).map((h) => ({ h, cap: mountCapsule(h) }));

    // Edge / custom outline
    if (hole !== null && circleBreaksOutline(ctrl.x, ctrl.u, hole / 2))
      push({
        kind: edgeKind,
        stationId: ctrl.stationId,
        controlId: ctrl.controlId,
        message: tag + ' opening touches or extends beyond the deck ' + edgeKind + '.',
      });
    if (recess && circleBreaksOutline(recess.x, recess.u, recess.diameter / 2))
      push({
        kind: edgeKind,
        stationId: ctrl.stationId,
        controlId: ctrl.controlId,
        message: tag + ' recess touches or extends beyond the deck ' + edgeKind + '.',
      });
    if (plate && rectBreaksOutline(plate, true))
      push({
        kind: edgeKind,
        stationId: ctrl.stationId,
        controlId: ctrl.controlId,
        message: tag + ' mounting plate touches or extends beyond the deck ' + edgeKind + '.',
      });
    if (under && rectBreaksOutline(under, false))
      push({
        kind: edgeKind,
        stationId: ctrl.stationId,
        controlId: ctrl.controlId,
        message: tag + ' underside envelope extends beyond the deck ' + edgeKind + '.',
      });
    for (const { h, cap } of caps) {
      if (capsuleBreaksOutline(cap))
        push({
          kind: edgeKind,
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message:
            tag +
            ' mount ' +
            (h.index + 1) +
            ' touches or extends beyond the deck ' +
            edgeKind +
            '.',
        });
    }

    // T-molding edge groove conflicts
    for (const tr of trimRuns) {
      const hitsTrim = (pt: Point, r: number, cutDepth: number | null) =>
        reachesTrimDepth(cutDepth, tr.offset, tr.slotWidth) &&
        tr.segments.some(
          ([a, b]) =>
            segmentDistance({ a: pt, b: pt, radius: 0 }, { a, b, radius: 0 }) <=
            r + tr.slotDepth + TOL,
        );
      if (hole !== null && hitsTrim([ctrl.x, ctrl.u], hole / 2, null))
        push({
          kind: 'trim',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' opening intersects T-molding slot at ' + tr.name + '.',
        });
      if (recess && hitsTrim([recess.x, recess.u], recess.diameter / 2, recess.depth))
        push({
          kind: 'trim',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' recess intersects T-molding slot at ' + tr.name + '.',
        });
      for (const { h, cap } of caps) {
        if (
          reachesTrimDepth(h.depth, tr.offset, tr.slotWidth) &&
          tr.segments.some(
            ([a, b]) =>
              segmentDistance(cap, { a, b, radius: 0 }) <= cap.radius + tr.slotDepth + TOL,
          )
        )
          push({
            kind: 'trim',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            message:
              tag + ' mount ' + (h.index + 1) + ' intersects T-molding slot at ' + tr.name + '.',
          });
      }
    }

    // Display window aperture in deck
    if (winRect) {
      if (hole !== null && obbTouchesCircle(winRect, ctrl.x, ctrl.u, hole / 2))
        push({
          kind: 'display',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' opening overlaps the display window.',
        });
      if (recess && obbTouchesCircle(winRect, recess.x, recess.u, recess.diameter / 2))
        push({
          kind: 'display',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' recess overlaps the display window.',
        });
      if (plate && platesTouch(plate, winRect))
        push({
          kind: 'display',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' mounting plate overlaps the display window.',
        });
      if (under && platesTouch(under, winRect))
        push({
          kind: 'display',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' underside envelope overlaps the display window.',
        });
      for (const { h, cap } of caps) {
        if (capsuleTouchesObb(cap, winRect))
          push({
            kind: 'display',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            message: tag + ' mount ' + (h.index + 1) + ' overlaps the display window.',
          });
      }
    }

    // Same-control mounts vs self opening/recess/other mounts
    for (const [k, { h, cap }] of caps.entries()) {
      if (
        hole !== null &&
        segmentDistance(cap, { a: [ctrl.x, ctrl.u], b: [ctrl.x, ctrl.u], radius: 0 }) <=
          cap.radius + hole / 2 + TOL
      )
        push({
          kind: 'neighbor',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' mount ' + (h.index + 1) + ' overlaps its own opening.',
        });
      if (
        recess &&
        segmentDistance(cap, { a: [recess.x, recess.u], b: [recess.x, recess.u], radius: 0 }) <=
          cap.radius + recess.diameter / 2 + TOL
      )
        push({
          kind: 'neighbor',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' mount ' + (h.index + 1) + ' overlaps its own recess.',
        });
      for (let m = k + 1; m < caps.length; m++) {
        const other = caps[m];
        if (other && segmentDistance(cap, other.cap) <= cap.radius + other.cap.radius + TOL)
          push({
            kind: 'neighbor',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            message:
              tag + ' mount ' + (h.index + 1) + ' / mount ' + (other.h.index + 1) + ' overlap.',
          });
      }
    }

    // Thin web and documented hardware thickness checks (complementing deckMachiningPlan)
    if (thickness !== null) {
      if (recess && recess.depth < thickness - EPS && thickness - recess.depth < MIN_WEB - TOL)
        push({
          kind: 'thickness',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' recess leaves thin remaining web (< 0.125 in).',
        });
      for (const { h } of caps) {
        if (
          h.kind === 'blind' &&
          h.depth !== null &&
          h.depth < thickness - EPS &&
          thickness - h.depth < MIN_WEB - TOL
        )
          push({
            kind: 'thickness',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            message:
              tag + ' blind mount ' + (h.index + 1) + ' leaves thin remaining web (< 0.125 in).',
          });
      }
    }
    if (ctrl.localThickness !== null && ctrl.hardware) {
      const bp = ctrl.hardware.buttonProfile;
      if (bp && assessPanelThickness(bp, ctrl.localThickness * MM) === 'outside-documented-range')
        push({
          kind: 'thickness',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message:
            tag +
            ' local thickness is outside ' +
            ctrl.hardware.label +
            ' documented mounting range.',
        });
      const opt = ctrl.hardware.deckOption;
      if (opt?.profile.kind === 'trackball') {
        const mx = opt.profile.maxPanelThickness;
        if (ctrl.localThickness > mx.inches + EPS && ctrl.localThickness * MM > mx.mm + EPS)
          push({
            kind: 'thickness',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            message:
              tag + ' local thickness exceeds ' + ctrl.hardware.label + ' documented maximum.',
          });
      }
    }

    // 2D deck construction operations (dadoes, grooves, rabbets, brackets, pilots)
    const ctrlX = ctrl.x;
    const ctrlU = ctrl.u;
    for (const op of deckOps) {
      const hitsOp = (
        fn: (r: Rect2) => boolean,
        cf: (x: number, y: number, r: number) => boolean,
      ) => op.rects.some(fn) || op.circles.some((cc) => cf(cc.x, cc.y, cc.r));
      if (
        hole !== null &&
        hitsOp(
          (r) => obbTouchesCircle(r, ctrlX, ctrlU, hole / 2),
          (cx, cy, cr) => Math.hypot(ctrlX - cx, ctrlU - cy) <= hole / 2 + cr + TOL,
        )
      )
        push({
          kind: 'framing',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' opening collides with ' + op.label + '.',
        });
      if (
        recess &&
        hitsOp(
          (r) => obbTouchesCircle(r, recess.x, recess.u, recess.diameter / 2),
          (cx, cy, cr) =>
            Math.hypot(recess.x - cx, recess.u - cy) <= recess.diameter / 2 + cr + TOL,
        )
      )
        push({
          kind: 'framing',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' recess collides with ' + op.label + '.',
        });
      if (
        plate &&
        hitsOp(
          (r) => platesTouch(plate, r),
          (cx, cy, cr) => obbTouchesCircle(plate, cx, cy, cr),
        )
      )
        push({
          kind: 'framing',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' mounting plate collides with ' + op.label + '.',
        });
      if (
        under &&
        hitsOp(
          (r) => platesTouch(under, r),
          (cx, cy, cr) => obbTouchesCircle(under, cx, cy, cr),
        )
      )
        push({
          kind: 'framing',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          message: tag + ' underside collides with ' + op.label + '.',
        });
      for (const { h, cap } of caps) {
        if (
          hitsOp(
            (r) => capsuleTouchesObb(cap, r),
            (cx, cy, cr) =>
              segmentDistance(cap, { a: [cx, cy], b: [cx, cy], radius: 0 }) <=
              cap.radius + cr + TOL,
          )
        )
          push({
            kind: 'framing',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            message: tag + ' mount ' + (h.index + 1) + ' collides with ' + op.label + '.',
          });
      }
    }

    // 3D pitched checks against structural members and cabinet obstacles
    if (proj && thickness !== null) {
      if (hole !== null)
        check3DPrism(
          ctrl,
          'opening',
          { x: ctrl.x, y: ctrl.u, width: hole, depth: hole, angle: ctrl.angle ?? 0 },
          0,
          -thickness - FLUSH_PROBE,
          true,
        );
      if (recess)
        check3DPrism(
          ctrl,
          'recess',
          {
            x: recess.x,
            y: recess.u,
            width: recess.diameter,
            depth: recess.diameter,
            angle: ctrl.angle ?? 0,
          },
          -thickness + Math.min(recess.depth, thickness),
          -thickness - FLUSH_PROBE,
          true,
        );
      if (plate)
        check3DPrism(
          ctrl,
          'mounting plate',
          plate,
          -thickness,
          -thickness - (ctrl.plate?.thickness ?? DEFAULT_PLATE_T),
          true,
        );
      if (under && ctrl.underside)
        check3DPrism(
          ctrl,
          'underside',
          under,
          -thickness,
          -(thickness + ctrl.underside.height),
          true,
        );
      for (const { h } of caps) {
        const w = h.slot ? h.slot.length : h.diameter;
        const a = h.slot ? h.slot.angle : (ctrl.angle ?? 0);
        const hTop =
          h.kind === 'blind' && h.depth !== null ? -thickness + Math.min(h.depth, thickness) : 0;
        check3DPrism(
          ctrl,
          'mount ' + (h.index + 1),
          { x: h.x, y: h.u, width: w, depth: h.diameter, angle: a },
          hTop,
          -thickness - FLUSH_PROBE,
          false,
        );
      }
    }
  }

  // 2. Pairwise neighbor & underside conflicts across all controls (including rotated stations).
  const all = base.controls;
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (!a || a.x === null || a.u === null) continue;
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      if (!b || b.x === null || b.u === null) continue;
      if (!a.machining && !b.machining) continue;
      const both = a.machining !== undefined && b.machining !== undefined;
      const emit = (kind: DeckConflictKind, message: string) => {
        if (both)
          push({ kind, stationId: a.stationId, controlId: a.controlId, otherId: b.key, message });
        else if (a.machining)
          push({ kind, stationId: a.stationId, controlId: a.controlId, message });
        else push({ kind, stationId: b.stationId, controlId: b.controlId, message });
      };
      const pairName = ctrlTag(a) + ' / ' + ctrlTag(b);

      // Primary hole vs hole (overlap or thin bridge web) or vs unmeasured visible envelope
      if (a.hole !== null && b.hole !== null) {
        const web = Math.hypot(a.x - b.x, a.u - b.u) - (a.hole + b.hole) / 2;
        if (web <= TOL) emit('neighbor', pairName + ' openings overlap or touch.');
        else if (web < MIN_WEB - TOL)
          emit('neighbor', pairName + ' openings leave thin bridge web (< 0.125 in).');
      } else if (a.hole !== null && b.visibleDiameter !== null) {
        if (Math.hypot(a.x - b.x, a.u - b.u) <= (a.hole + b.visibleDiameter) / 2 + TOL)
          emit('neighbor', pairName + ' opening encroaches on neighbor control.');
      } else if (b.hole !== null && a.visibleDiameter !== null) {
        if (Math.hypot(a.x - b.x, a.u - b.u) <= (b.hole + a.visibleDiameter) / 2 + TOL)
          emit('neighbor', pairName + ' opening encroaches on neighbor control.');
      }

      // Recess vs recess / hole
      if (a.recess && b.recess) {
        if (
          Math.hypot(a.recess.x - b.recess.x, a.recess.u - b.recess.u) <=
          (a.recess.diameter + b.recess.diameter) / 2 + TOL
        )
          emit('neighbor', pairName + ' recesses overlap or touch.');
      }
      if (a.recess) {
        const bd = b.hole ?? b.visibleDiameter;
        if (
          bd !== null &&
          Math.hypot(a.recess.x - b.x, a.recess.u - b.u) <= (a.recess.diameter + bd) / 2 + TOL
        )
          emit('neighbor', ctrlTag(a) + ' recess overlaps ' + ctrlTag(b) + '.');
      }
      if (b.recess) {
        const ad = a.hole ?? a.visibleDiameter;
        if (
          ad !== null &&
          Math.hypot(b.recess.x - a.x, b.recess.u - a.u) <= (b.recess.diameter + ad) / 2 + TOL
        )
          emit('neighbor', ctrlTag(b) + ' recess overlaps ' + ctrlTag(a) + '.');
      }

      const aPlate = a.plate ? toRect(a.plate) : null;
      const bPlate = b.plate ? toRect(b.plate) : null;
      const aUnder = a.underside ? toRect(a.underside) : null;
      const bUnder = b.underside ? toRect(b.underside) : null;
      const aCaps = (a.mounts?.holes ?? []).map((h) => mountCapsule(h));
      const bCaps = (b.mounts?.holes ?? []).map((h) => mountCapsule(h));

      // Plate pairwise checks (exact SAT for rotated rectangles)
      if (aPlate && bPlate && platesTouch(aPlate, bPlate))
        emit('neighbor', pairName + ' mounting plates overlap or touch.');
      const checkPlateVs = (
        pl: Rect2,
        owner: DeckMachiningControlPlan,
        other: DeckMachiningControlPlan,
        otherCaps: Capsule2[],
        otherUnder: Rect2 | null,
      ) => {
        const od = other.hole ?? other.visibleDiameter;
        if (
          od !== null &&
          other.x !== null &&
          other.u !== null &&
          obbTouchesCircle(pl, other.x, other.u, od / 2)
        )
          emit(
            'neighbor',
            ctrlTag(owner) + ' mounting plate overlaps ' + ctrlTag(other) + ' opening.',
          );
        if (
          other.recess &&
          obbTouchesCircle(pl, other.recess.x, other.recess.u, other.recess.diameter / 2)
        )
          emit(
            'neighbor',
            ctrlTag(owner) + ' mounting plate overlaps ' + ctrlTag(other) + ' recess.',
          );
        if (otherCaps.some((cap) => capsuleTouchesObb(cap, pl)))
          emit(
            'neighbor',
            ctrlTag(owner) + ' mounting plate overlaps ' + ctrlTag(other) + ' mounts.',
          );
        if (otherUnder && platesTouch(pl, otherUnder))
          emit(
            'underside',
            ctrlTag(owner) + ' mounting plate overlaps ' + ctrlTag(other) + ' underside.',
          );
      };
      if (aPlate) checkPlateVs(aPlate, a, b, bCaps, bUnder);
      if (bPlate) checkPlateVs(bPlate, b, a, aCaps, aUnder);

      // Mounts pairwise checks
      if (
        aCaps.some((ca) =>
          bCaps.some((cb) => segmentDistance(ca, cb) <= ca.radius + cb.radius + TOL),
        )
      )
        emit('neighbor', pairName + ' mounting holes overlap or touch.');
      const checkMountsVs = (
        owner: DeckMachiningControlPlan,
        caps: Capsule2[],
        other: DeckMachiningControlPlan,
      ) => {
        const ox = other.x;
        const ou = other.u;
        if (!caps.length || ox === null || ou === null) return;
        const od = other.hole ?? other.visibleDiameter;
        if (
          od !== null &&
          caps.some(
            (cap) =>
              segmentDistance(cap, { a: [ox, ou], b: [ox, ou], radius: 0 }) <=
              cap.radius + od / 2 + TOL,
          )
        )
          emit('neighbor', ctrlTag(owner) + ' mounts overlap ' + ctrlTag(other) + ' opening.');
        const oRecess = other.recess;
        if (
          oRecess &&
          caps.some(
            (cap) =>
              segmentDistance(cap, {
                a: [oRecess.x, oRecess.u],
                b: [oRecess.x, oRecess.u],
                radius: 0,
              }) <=
              cap.radius + oRecess.diameter / 2 + TOL,
          )
        )
          emit('neighbor', ctrlTag(owner) + ' mounts overlap ' + ctrlTag(other) + ' recess.');
      };
      checkMountsVs(a, aCaps, b);
      checkMountsVs(b, bCaps, a);

      // Control-to-control underside collision (exact rotated OBB SAT)
      if (aUnder && bUnder && platesTouch(aUnder, bUnder))
        emit('underside', pairName + ' underside envelopes overlap or touch.');
      if (aUnder && b.hole !== null && obbTouchesCircle(aUnder, b.x, b.u, b.hole / 2))
        emit('underside', ctrlTag(a) + ' underside overlaps ' + ctrlTag(b) + ' opening.');
      if (bUnder && a.hole !== null && obbTouchesCircle(bUnder, a.x, a.u, a.hole / 2))
        emit('underside', ctrlTag(b) + ' underside overlaps ' + ctrlTag(a) + ' opening.');
      if (aUnder && bCaps.some((cap) => capsuleTouchesObb(cap, aUnder)))
        emit('underside', ctrlTag(a) + ' underside overlaps ' + ctrlTag(b) + ' mounts.');
      if (bUnder && aCaps.some((cap) => capsuleTouchesObb(cap, bUnder)))
        emit('underside', ctrlTag(b) + ' underside overlaps ' + ctrlTag(a) + ' mounts.');
    }
  }

  // 3. DeckPocket checks: outline, trim, display, thickness, framing, pairwise pockets, and control clipping.
  const pocketCovers = new Map<string, DeckMachiningControlPlan[]>();
  const controlPockets = new Map<string, DeckPocket[]>();
  for (const [i, p] of base.pockets.entries()) {
    const pRect: Rect2 = { x: p.x, y: p.y, width: p.width, depth: p.height, angle: 0 };
    if (pocketBreaksOutline(p))
      markPocket(
        p,
        edgeKind,
        p.label + ' pocket touches or extends beyond the deck ' + edgeKind + '.',
      );
    if (thickness !== null && p.depth < thickness - EPS && thickness - p.depth < MIN_WEB - TOL)
      markPocket(p, 'thickness', p.label + ' pocket leaves thin remaining web (< 0.125 in).');
    for (const tr of trimRuns) {
      if (
        reachesTrimDepth(p.depth, tr.offset, tr.slotWidth) &&
        tr.segments.some(([a, b]) => capsuleTouchesPocket({ a, b, radius: tr.slotDepth }, p))
      )
        markPocket(p, 'trim', p.label + ' pocket intersects T-molding slot at ' + tr.name + '.');
    }
    if (winRect && obbTouchesPocket(winRect, p))
      markPocket(p, 'display', p.label + ' pocket overlaps the display window.');
    for (const op of deckOps) {
      if (
        op.rects.some((r) => obbTouchesPocket(r, p)) ||
        op.circles.some((cc) => outlineDistance(p, [cc.x, cc.y]) <= cc.r + TOL)
      )
        markPocket(p, 'framing', p.label + ' pocket collides with ' + op.label + '.');
    }
    if (proj && thickness !== null) {
      const { points, axes } = proj.prismFromRect(
        pRect,
        -thickness + Math.min(p.depth, thickness),
        -thickness - FLUSH_PROBE,
      );
      for (const member of framing)
        if (boxesOverlap3D(points, axes, member.points, tiltAxes(member.tilt)))
          markPocket(
            p,
            'framing',
            p.label + ' pocket collides with ' + member.code + ' · ' + member.label + '.',
          );
    }
    for (let j = i + 1; j < base.pockets.length; j++) {
      const other = base.pockets[j];
      if (!other || !roundedTouch(p, other)) continue;
      const msg = p.label + ' / ' + other.label + ' pockets overlap or touch.';
      markPocket(p, 'pocket', msg, other.id);
      markPocket(other, 'pocket', msg, p.id);
    }
    for (const ctrl of all) {
      if (ctrl.x === null || ctrl.u === null) continue;
      if (
        ctrl.recess &&
        outlineDistance(p, [ctrl.recess.x, ctrl.recess.u]) <= ctrl.recess.diameter / 2 + TOL
      ) {
        const msg = p.label + ' pocket overlaps ' + ctrlTag(ctrl) + ' recess.';
        badPockets.set(p.id, msg);
        push({
          kind: 'pocket',
          stationId: ctrl.stationId,
          controlId: ctrl.controlId,
          pocketId: p.id,
          message: msg,
        });
      }
      for (const h of ctrl.mounts?.holes ?? []) {
        if (capsuleTouchesPocket(mountCapsule(h), p)) {
          const msg =
            p.label + ' pocket overlaps ' + ctrlTag(ctrl) + ' mount ' + (h.index + 1) + '.';
          badPockets.set(p.id, msg);
          push({
            kind: 'pocket',
            stationId: ctrl.stationId,
            controlId: ctrl.controlId,
            pocketId: p.id,
            message: msg,
          });
        }
      }
      const d = outlineDistance(p, [ctrl.x, ctrl.u]);
      const r = (ctrl.hole ?? ctrl.visibleDiameter ?? 0) / 2;
      if (d <= r + TOL) {
        if (ctrl.hole !== null && d + ctrl.hole / 2 < -TOL) {
          const list = pocketCovers.get(p.id) ?? [];
          list.push(ctrl);
          pocketCovers.set(p.id, list);
          const cp = controlPockets.get(ctrl.key) ?? [];
          cp.push(p);
          controlPockets.set(ctrl.key, cp);
        } else {
          const msg =
            p.label +
            ' pocket ' +
            (ctrl.hole === null ? 'touches unmeasured ' : 'partially clips ') +
            ctrlTag(ctrl) +
            '.';
          badPockets.set(p.id, msg);
          push({
            kind: 'pocket',
            ...(ctrl.machining ? { stationId: ctrl.stationId, controlId: ctrl.controlId } : {}),
            pocketId: p.id,
            message: msg,
          });
        }
      }
    }
  }
  for (const [, list] of controlPockets) {
    if (list.length < 2) continue;
    for (const p of list) {
      const msg = 'Overlapping pocket coverage on ' + p.label + '.';
      badPockets.set(p.id, msg);
    }
  }
  for (const [pocketId, ctrls] of pocketCovers) {
    const reason = badPockets.get(pocketId);
    if (!reason) continue;
    for (const ctrl of ctrls)
      push({
        kind: 'pocket',
        stationId: ctrl.stationId,
        controlId: ctrl.controlId,
        pocketId,
        message: reason,
      });
  }

  return conflicts;
}

export function inspectDeckMachining(
  c: Cabinet,
  unit: Unit = 'in',
  options?: DeckMachiningPlanOptions,
): DeckMachiningPlan | null {
  if (!c.players) return null;
  const computed = deckMachiningConflicts(c, options);
  const conflicts = [...(options?.conflicts ?? []), ...computed];
  return coreDeckPlan(c, unit, { ...options, conflicts });
}
