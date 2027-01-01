import { assessPanelThickness } from '../hardware/button-catalog.mjs';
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
import { shellSchedule, stockSchedule } from './construction-stock.mjs';
import { cabinetEquipment } from './display-stand-geometry.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { boxPoints, physical } from './equipment-geometry.mjs';
import {
  coreDeckPlan,
  ctrlTag,
  deckBlankOffset,
  deckProjector,
  deckThickness,
  DEFAULT_PLATE_T,
  FLUSH_PROBE,
  LEVER_LABELS,
  LEVER_LIMITS,
  mountCapsule,
  TOL,
  toRect,
  type Capsule2,
  type Rect2,
} from './machining-deck-core.mjs';
import type {
  DeckConflict,
  DeckConflictKind,
  DeckMachiningControlPlan,
  DeckMachiningPlan,
  DeckMachiningPlanOptions,
  DeckPocket,
} from './machining-deck-model.mjs';
import { Geo, type Anchor } from './outline-math.mjs';
import { outlinesTouch } from './outline-math-intersections.mjs';
import type { Unit } from './plan-document.mjs';
import { aperture } from './series-window.mjs';
import { cleatCode, railCode } from './structure-model.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import { perimeterCleat, woodMembers } from './woodworking-geometry.mjs';

export { ctrlTag, deckBlankOffset, LEVER_LABELS, LEVER_LIMITS, mountCapsule, TOL, type Capsule2 };

const MM = 25.4;
const RAD = Math.PI / 180;
const EPS = 1e-9;
const SHRINK = 1e-4;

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

const pocketTag = (p: DeckPocket) => (/\bpocket\b/i.test(p.label) ? p.label : p.label + ' pocket');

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

export function roundedLoop(
  cx: number,
  cy: number,
  width: number,
  height: number,
  radius: number,
  segs = 4,
): Point[] {
  const r = Math.min(radius, width / 2, height / 2);
  if (r <= TOL) return rectangleCorners({ x: cx, y: cy, width, depth: height, angle: 0 });
  const dx = width / 2 - r;
  const dy = height / 2 - r;
  const centers: [number, number, number][] = [
    [cx + dx, cy - dy, -Math.PI / 2],
    [cx + dx, cy + dy, 0],
    [cx - dx, cy + dy, Math.PI / 2],
    [cx - dx, cy - dy, Math.PI],
  ];
  const pts: Point[] = [];
  for (const [ox, oy, start] of centers)
    for (let k = 0; k <= segs; k++) {
      const a = start + ((Math.PI / 2) * k) / segs;
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  return pts;
}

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

// Non-deck cabinet perimeter panels (stepped returns, front lip, display, back, base).
function shellPerimeterMembers(c: Cabinet): FramingMember3[] {
  const { profile, inside } = inspectShell(c.shell);
  const { left } = c.shell;
  if (left === null || inside === null || profile.length < 3) return [];
  const out: FramingMember3[] = [];
  for (const [i, s] of shellSchedule(c).slice(2).entries()) {
    if (s.key === 'deck') continue;
    const a = profile[i];
    const b = profile[(i + 1) % profile.length];
    if (!a || !b || !s.span) continue;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const k = (s.thickness ?? FLUSH_PROBE) / s.span;
    const points = [a, b].flatMap((p) =>
      [left, left + inside].flatMap((x) => [
        { x, ...p },
        { x, y: p.y - k * dz, z: p.z + k * dy },
      ]),
    );
    out.push({
      code: 'Shell',
      label: s.label,
      points,
      tilt: (Math.atan2(dz, dy) * 180) / Math.PI,
    });
  }
  return out;
}

const PRISM_EDGES: readonly [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function yzHull(raw: readonly { x: number; y: number }[]) {
  const s = [...raw].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (
    o: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: typeof s) => {
    const h: typeof s = [];
    for (const p of list) {
      while (h.length >= 2) {
        const a = h[h.length - 2];
        const b = h[h.length - 1];
        if (!a || !b || cross(a, b, p) > EPS) break;
        h.pop();
      }
      h.push(p);
    }
    return h;
  };
  const lo = half(s);
  const hi = half([...s].reverse());
  lo.pop();
  hi.pop();
  return [...lo, ...hi];
}

function slabOverlapsProfile(
  pts: readonly Point3[],
  x0: number,
  x1: number,
  profAnchors: readonly Anchor[],
): boolean {
  if (pts.length < 8 || profAnchors.length < 3) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }
  if (maxX <= x0 + TOL || minX >= x1 - TOL) return false;
  const raw: { x: number; y: number }[] = [];
  for (const p of pts) if (p.x >= x0 - TOL && p.x <= x1 + TOL) raw.push({ x: p.y, y: p.z });
  for (const [i, j] of PRISM_EDGES) {
    const a = pts[i];
    const b = pts[j];
    if (!a || !b || Math.abs(b.x - a.x) <= EPS) continue;
    for (const xc of [x0, x1]) {
      const t = (xc - a.x) / (b.x - a.x);
      if (t > 0 && t < 1) raw.push({ x: a.y + (b.y - a.y) * t, y: a.z + (b.z - a.z) * t });
    }
  }
  const poly = yzHull(raw);
  if (poly.length < 3) return false;
  let cy = 0;
  let cz = 0;
  for (const p of poly) {
    cy += p.x;
    cz += p.y;
  }
  cy /= poly.length;
  cz /= poly.length;
  const shrunk = poly.map((p) => {
    const dy = p.x - cy;
    const dz = p.y - cz;
    const d = Math.hypot(dy, dz);
    const sc = d > SHRINK * 2 ? (d - SHRINK) / d : 0.5;
    return { x: cy + dy * sc, y: cz + dz * sc };
  });
  return (
    Geo.inside([...profAnchors], { x: cy, y: cz }) ||
    shrunk.some((p) => Geo.inside([...profAnchors], p)) ||
    outlinesTouch([...profAnchors], shrunk)
  );
}

// Structural member geometry without calling structuralMembers()/inspectPanel() to prevent recursion.
function deckFramingMembers(c: Cabinet): FramingMember3[] {
  const operations = c.construction?.operations ?? [];
  const cleats = operations.flatMap((op, i) =>
    op.kind === 'cleat' ? [{ op, i, code: cleatCode(i) }] : [],
  );
  const wood = woodMembers(c);
  const out: FramingMember3[] = shellPerimeterMembers(c);
  if (!c.rails?.length && !cleats.length && !wood.length) return out;
  const { inside, width } = inspectShell(c.shell);
  const { left, right } = c.shell;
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
  const thickness = deckThickness(c);
  const customTop = !c.mount && customLayer(c, 'top') ? c.geometry?.top : undefined;
  const edgeKind: DeckConflictKind = customTop ? 'outline' : 'edge';
  const blankBounds =
    !customTop && l.mode === 'integrated'
      ? (() => {
          const b = stockSchedule(c).find((r) => r.key === 'deck' && !r.separate);
          const off = deckBlankOffset(c);
          return b && b.width !== null && b.span !== null && off
            ? { x0: off.ox, x1: off.ox + b.width, y0: off.oy, y1: off.oy + b.span }
            : null;
        })()
      : null;
  const topPoly =
    customTop && width !== null
      ? Geo.flatten(customTop, 0.002).map((p): Point => [p.x + width / 2, p.y])
      : null;

  const signedClearance = (pt: Point): number | null => {
    if (width === null || depth === null) return null;
    if (customTop) {
      const p = { x: pt[0] - width / 2, y: pt[1] };
      const d = Geo.nearest(customTop, p).d;
      return Geo.inside(customTop, p) ? d : -d;
    }
    const base = Math.min(pt[0], width - pt[0], pt[1], depth - pt[1]);
    return blankBounds
      ? Math.min(
          base,
          pt[0] - blankBounds.x0,
          blankBounds.x1 - pt[0],
          pt[1] - blankBounds.y0,
          blankBounds.y1 - pt[1],
        )
      : base;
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
    if (topPoly && topPoly.length >= 2) {
      for (let k = 0; k < topPoly.length; k++) {
        const p = topPoly[k];
        const q = topPoly[(k + 1) % topPoly.length];
        if (p && q && segmentDistance(cap, { a: p, b: q, radius: 0 }) <= cap.radius + TOL)
          return true;
      }
    }
    return false;
  };
  const pocketBreaksOutline = (p: DeckPocket): boolean => {
    if (width === null || depth === null) return false;
    if (outlineCore(p).some((pt) => (signedClearance(pt) ?? Infinity) - p.radius <= TOL))
      return true;
    if (customTop) {
      const loop = roundedLoop(p.x, p.y, p.width, p.height, p.radius);
      if (
        outlinesTouch(
          customTop,
          loop.map(([x, y]) => ({ x: x - width / 2, y })),
        )
      )
        return true;
    }
    return false;
  };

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

  // Deck T-molding grooves apply only to flush integrated decks (not raised/removable tops).
  const proj = deckProjector(c);
  const trimRuns: {
    name: string;
    slotDepth: number;
    offset: number;
    slotWidth: number;
    segments: [Point, Point][];
  }[] = [];
  if (proj && l.mode === 'integrated' && (l.lift ?? 0) === 0 && (l.rise ?? 0) === 0) {
    for (const t of trimSchedule(c)) {
      if (!t.run.edge.startsWith('deck:') || !t.run.groove || !t.groove) continue;
      const { slotDepth, offset, slotWidth } = t.run;
      const edgePoint = t.edge?.point;
      if (!slotDepth || !offset || !slotWidth || !edgePoint) continue;
      const toDeck = (p: Point3): Point => [
        p.x - proj.center,
        (p.y - proj.rearY) * proj.v - (p.z - proj.z0) * proj.s,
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

  // 3D framing, shell perimeter panels, side walls, cabinet obstacles, and deck operations.
  const framing = deckFramingMembers(c);
  const framingOpIndices = new Set(
    framing.flatMap((m) => (m.opIndex !== undefined ? [m.opIndex] : [])),
  );
  const deckOps = deckOperationRects(c, framingOpIndices);
  const obstacles = cabinetObstacles(c);
  const shellInfo = inspectShell(c.shell);
  const profAnchors: readonly Anchor[] =
    customLayer(c, 'side') && c.geometry
      ? c.geometry.side
      : shellInfo.profile.map((p) => ({ x: p.y, y: p.z }));
  const shellLeft = c.shell.left;
  const shellRight = c.shell.right;
  const shellWidth = shellInfo.width;

  const checkSideWalls = (points: readonly Point3[], onHit: (side: string) => void) => {
    if (profAnchors.length < 3 || shellWidth === null) return;
    if (
      shellLeft !== null &&
      shellLeft > 0 &&
      slabOverlapsProfile(points, 0, shellLeft, profAnchors)
    )
      onHit('Left side wall');
    if (
      shellRight !== null &&
      shellRight > 0 &&
      slabOverlapsProfile(points, shellWidth - shellRight, shellWidth, profAnchors)
    )
      onHit('Right side wall');
  };

  const hit = (ctrl: DeckMachiningControlPlan, kind: DeckConflictKind, message: string) =>
    push({ kind, stationId: ctrl.stationId, controlId: ctrl.controlId, message });

  const check3DPrism = (
    ctrl: DeckMachiningControlPlan,
    featureName: string,
    rect: Rect2,
    hTop: number,
    hBot: number,
  ) => {
    if (!proj) return;
    const { points, axes } = proj.prismFromRect(rect, hTop, hBot);
    const pre = ctrlTag(ctrl) + ' ' + featureName + ' collides with ';
    for (const member of framing)
      if (boxesOverlap3D(points, axes, member.points, tiltAxes(member.tilt)))
        hit(ctrl, 'framing', pre + member.code + ' · ' + member.label + '.');
    checkSideWalls(points, (side) => hit(ctrl, 'framing', pre + side + '.'));
    for (const obs of obstacles)
      if (boxesOverlap3D(points, axes, obs.points, tiltAxes(obs.tilt)))
        hit(
          ctrl,
          obs.display && featureName !== 'underside' ? 'display' : 'underside',
          pre + obs.label + '.',
        );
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
    const edgeTail = ' touches or extends beyond the deck ' + edgeKind + '.';

    if (hole !== null && circleBreaksOutline(ctrl.x, ctrl.u, hole / 2))
      hit(ctrl, edgeKind, tag + ' opening' + edgeTail);
    if (recess && circleBreaksOutline(recess.x, recess.u, recess.diameter / 2))
      hit(ctrl, edgeKind, tag + ' recess' + edgeTail);
    if (plate && rectBreaksOutline(plate, true))
      hit(ctrl, edgeKind, tag + ' mounting plate' + edgeTail);
    if (under && rectBreaksOutline(under, false))
      hit(ctrl, edgeKind, tag + ' underside envelope extends beyond the deck ' + edgeKind + '.');
    for (const { h, cap } of caps)
      if (capsuleBreaksOutline(cap))
        hit(ctrl, edgeKind, tag + ' mount ' + (h.index + 1) + edgeTail);

    for (const tr of trimRuns) {
      const hitsTrim = (pt: Point, r: number, cutDepth: number | null) =>
        reachesTrimDepth(cutDepth, tr.offset, tr.slotWidth) &&
        tr.segments.some(
          ([a, b]) =>
            segmentDistance({ a: pt, b: pt, radius: 0 }, { a, b, radius: 0 }) <=
            r + tr.slotDepth + TOL,
        );
      const tTail = ' intersects T-molding slot at ' + tr.name + '.';
      if (hole !== null && hitsTrim([ctrl.x, ctrl.u], hole / 2, null))
        hit(ctrl, 'trim', tag + ' opening' + tTail);
      if (recess && hitsTrim([recess.x, recess.u], recess.diameter / 2, recess.depth))
        hit(ctrl, 'trim', tag + ' recess' + tTail);
      for (const { h, cap } of caps)
        if (
          reachesTrimDepth(h.depth, tr.offset, tr.slotWidth) &&
          tr.segments.some(
            ([a, b]) =>
              segmentDistance(cap, { a, b, radius: 0 }) <= cap.radius + tr.slotDepth + TOL,
          )
        )
          hit(ctrl, 'trim', tag + ' mount ' + (h.index + 1) + tTail);
    }

    if (winRect) {
      const wTail = ' overlaps the display window.';
      if (hole !== null && obbTouchesCircle(winRect, ctrl.x, ctrl.u, hole / 2))
        hit(ctrl, 'display', tag + ' opening' + wTail);
      if (recess && obbTouchesCircle(winRect, recess.x, recess.u, recess.diameter / 2))
        hit(ctrl, 'display', tag + ' recess' + wTail);
      if (plate && platesTouch(plate, winRect))
        hit(ctrl, 'display', tag + ' mounting plate' + wTail);
      if (under && platesTouch(under, winRect))
        hit(ctrl, 'display', tag + ' underside envelope' + wTail);
      for (const { h, cap } of caps)
        if (capsuleTouchesObb(cap, winRect))
          hit(ctrl, 'display', tag + ' mount ' + (h.index + 1) + wTail);
    }

    for (const [k, { h, cap }] of caps.entries()) {
      if (
        hole !== null &&
        segmentDistance(cap, { a: [ctrl.x, ctrl.u], b: [ctrl.x, ctrl.u], radius: 0 }) <=
          cap.radius + hole / 2 + TOL
      )
        hit(ctrl, 'neighbor', tag + ' mount ' + (h.index + 1) + ' overlaps its own opening.');
      if (
        recess &&
        segmentDistance(cap, { a: [recess.x, recess.u], b: [recess.x, recess.u], radius: 0 }) <=
          cap.radius + recess.diameter / 2 + TOL
      )
        hit(ctrl, 'neighbor', tag + ' mount ' + (h.index + 1) + ' overlaps its own recess.');
      for (let m = k + 1; m < caps.length; m++) {
        const other = caps[m];
        if (other && segmentDistance(cap, other.cap) <= cap.radius + other.cap.radius + TOL)
          hit(
            ctrl,
            'neighbor',
            tag + ' mount ' + (h.index + 1) + ' / mount ' + (other.h.index + 1) + ' overlap.',
          );
      }
    }

    // Documented hardware mounting thickness checks (thin remaining web is advisory in coreDeckPlan).
    if (ctrl.localThickness !== null && ctrl.hardware) {
      const bp = ctrl.hardware.buttonProfile;
      if (bp && assessPanelThickness(bp, ctrl.localThickness * MM) === 'outside-documented-range')
        hit(
          ctrl,
          'thickness',
          tag +
            ' local thickness is outside ' +
            ctrl.hardware.label +
            ' documented mounting range.',
        );
      const opt = ctrl.hardware.deckOption;
      if (opt?.profile.kind === 'trackball') {
        const mx = opt.profile.maxPanelThickness;
        if (ctrl.localThickness > mx.inches + EPS && ctrl.localThickness * MM > mx.mm + EPS)
          hit(
            ctrl,
            'thickness',
            tag + ' local thickness exceeds ' + ctrl.hardware.label + ' documented maximum.',
          );
      }
    }

    const ctrlX = ctrl.x;
    const ctrlU = ctrl.u;
    for (const op of deckOps) {
      const hitsOp = (
        fn: (r: Rect2) => boolean,
        cf: (x: number, y: number, r: number) => boolean,
      ) => op.rects.some(fn) || op.circles.some((cc) => cf(cc.x, cc.y, cc.r));
      const oTail = ' collides with ' + op.label + '.';
      if (
        hole !== null &&
        hitsOp(
          (r) => obbTouchesCircle(r, ctrlX, ctrlU, hole / 2),
          (cx, cy, cr) => Math.hypot(ctrlX - cx, ctrlU - cy) <= hole / 2 + cr + TOL,
        )
      )
        hit(ctrl, 'framing', tag + ' opening' + oTail);
      if (
        recess &&
        hitsOp(
          (r) => obbTouchesCircle(r, recess.x, recess.u, recess.diameter / 2),
          (cx, cy, cr) =>
            Math.hypot(recess.x - cx, recess.u - cy) <= recess.diameter / 2 + cr + TOL,
        )
      )
        hit(ctrl, 'framing', tag + ' recess' + oTail);
      if (
        plate &&
        hitsOp(
          (r) => platesTouch(plate, r),
          (cx, cy, cr) => obbTouchesCircle(plate, cx, cy, cr),
        )
      )
        hit(ctrl, 'framing', tag + ' mounting plate' + oTail);
      if (
        under &&
        hitsOp(
          (r) => platesTouch(under, r),
          (cx, cy, cr) => obbTouchesCircle(under, cx, cy, cr),
        )
      )
        hit(ctrl, 'framing', tag + ' underside' + oTail);
      for (const { h, cap } of caps)
        if (
          hitsOp(
            (r) => capsuleTouchesObb(cap, r),
            (cx, cy, cr) =>
              segmentDistance(cap, { a: [cx, cy], b: [cx, cy], radius: 0 }) <=
              cap.radius + cr + TOL,
          )
        )
          hit(ctrl, 'framing', tag + ' mount ' + (h.index + 1) + oTail);
    }

    if (proj && thickness !== null) {
      if (hole !== null)
        check3DPrism(
          ctrl,
          'opening',
          { x: ctrl.x, y: ctrl.u, width: hole, depth: hole, angle: ctrl.angle ?? 0 },
          FLUSH_PROBE,
          -thickness - FLUSH_PROBE,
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
        );
      if (plate)
        check3DPrism(
          ctrl,
          'mounting plate',
          plate,
          -thickness,
          -thickness - (ctrl.plate?.thickness ?? DEFAULT_PLATE_T),
        );
      if (under && ctrl.underside)
        check3DPrism(ctrl, 'underside', under, -thickness, -(thickness + ctrl.underside.height));
      for (const { h } of caps) {
        const w = h.slot ? h.slot.length : h.diameter;
        const a = h.slot ? h.slot.angle : (ctrl.angle ?? 0);
        const hTop =
          h.kind === 'blind' && h.depth !== null
            ? -thickness + Math.min(h.depth, thickness)
            : FLUSH_PROBE;
        check3DPrism(
          ctrl,
          'mount ' + (h.index + 1),
          { x: h.x, y: h.u, width: w, depth: h.diameter, angle: a },
          hTop,
          -thickness - FLUSH_PROBE,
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

      if (a.hole !== null && b.hole !== null) {
        if (Math.hypot(a.x - b.x, a.u - b.u) <= (a.hole + b.hole) / 2 + TOL)
          emit('neighbor', pairName + ' openings overlap or touch.');
      } else if (a.hole !== null && b.visibleDiameter !== null) {
        if (Math.hypot(a.x - b.x, a.u - b.u) <= (a.hole + b.visibleDiameter) / 2 + TOL)
          emit('neighbor', pairName + ' opening encroaches on neighbor control.');
      } else if (b.hole !== null && a.visibleDiameter !== null) {
        if (Math.hypot(a.x - b.x, a.u - b.u) <= (b.hole + a.visibleDiameter) / 2 + TOL)
          emit('neighbor', pairName + ' opening encroaches on neighbor control.');
      }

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

      // Control-to-control underside collisions (including recesses and unmeasured neighbor footprints).
      if (aUnder && bUnder && platesTouch(aUnder, bUnder))
        emit('underside', pairName + ' underside envelopes overlap or touch.');
      const checkUnderVs = (
        under: Rect2,
        owner: DeckMachiningControlPlan,
        other: DeckMachiningControlPlan,
        otherCaps: Capsule2[],
      ) => {
        const od = other.hole ?? other.visibleDiameter;
        if (
          od !== null &&
          other.x !== null &&
          other.u !== null &&
          obbTouchesCircle(under, other.x, other.u, od / 2)
        )
          emit('underside', ctrlTag(owner) + ' underside overlaps ' + ctrlTag(other) + ' opening.');
        if (
          other.recess &&
          obbTouchesCircle(under, other.recess.x, other.recess.u, other.recess.diameter / 2)
        )
          emit('underside', ctrlTag(owner) + ' underside overlaps ' + ctrlTag(other) + ' recess.');
        if (otherCaps.some((cap) => capsuleTouchesObb(cap, under)))
          emit('underside', ctrlTag(owner) + ' underside overlaps ' + ctrlTag(other) + ' mounts.');
      };
      if (aUnder) checkUnderVs(aUnder, a, b, bCaps);
      if (bUnder) checkUnderVs(bUnder, b, a, aCaps);
    }
  }

  // 3. DeckPocket checks: outline, trim, display, framing, shell, obstacles, pairwise pockets, and controls.
  const pocketCovers = new Map<string, DeckMachiningControlPlan[]>();
  const controlPockets = new Map<string, DeckPocket[]>();
  for (const [i, p] of base.pockets.entries()) {
    const pName = pocketTag(p);
    const pRect: Rect2 = { x: p.x, y: p.y, width: p.width, depth: p.height, angle: 0 };
    if (pocketBreaksOutline(p))
      markPocket(p, edgeKind, pName + ' touches or extends beyond the deck ' + edgeKind + '.');
    for (const tr of trimRuns) {
      if (
        reachesTrimDepth(p.depth, tr.offset, tr.slotWidth) &&
        tr.segments.some(([a, b]) => capsuleTouchesPocket({ a, b, radius: tr.slotDepth }, p))
      )
        markPocket(p, 'trim', pName + ' intersects T-molding slot at ' + tr.name + '.');
    }
    if (winRect && obbTouchesPocket(winRect, p))
      markPocket(p, 'display', pName + ' overlaps the display window.');
    for (const op of deckOps) {
      if (
        op.rects.some((r) => obbTouchesPocket(r, p)) ||
        op.circles.some((cc) => outlineDistance(p, [cc.x, cc.y]) <= cc.r + TOL)
      )
        markPocket(p, 'framing', pName + ' collides with ' + op.label + '.');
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
            pName + ' collides with ' + member.code + ' · ' + member.label + '.',
          );
      checkSideWalls(points, (side) =>
        markPocket(p, 'framing', pName + ' collides with ' + side + '.'),
      );
      for (const obs of obstacles)
        if (boxesOverlap3D(points, axes, obs.points, tiltAxes(obs.tilt)))
          markPocket(
            p,
            obs.display ? 'display' : 'underside',
            pName + ' collides with ' + obs.label + '.',
          );
    }
    for (let j = i + 1; j < base.pockets.length; j++) {
      const other = base.pockets[j];
      if (!other || !roundedTouch(p, other)) continue;
      const msg = p.label + ' / ' + other.label + ' pockets overlap or touch.';
      markPocket(p, 'pocket', msg, other.id);
      markPocket(other, 'pocket', msg, p.id);
    }
    const hitPocketCtrl = (ctrl: DeckMachiningControlPlan, msg: string) => {
      badPockets.set(p.id, msg);
      push({
        kind: 'pocket',
        stationId: ctrl.stationId,
        controlId: ctrl.controlId,
        pocketId: p.id,
        message: msg,
      });
    };
    for (const ctrl of all) {
      if (ctrl.x === null || ctrl.u === null) continue;
      if (
        ctrl.recess &&
        outlineDistance(p, [ctrl.recess.x, ctrl.recess.u]) <= ctrl.recess.diameter / 2 + TOL
      )
        hitPocketCtrl(ctrl, pName + ' overlaps ' + ctrlTag(ctrl) + ' recess.');
      for (const h of ctrl.mounts?.holes ?? [])
        if (capsuleTouchesPocket(mountCapsule(h), p))
          hitPocketCtrl(
            ctrl,
            pName + ' overlaps ' + ctrlTag(ctrl) + ' mount ' + (h.index + 1) + '.',
          );
      const d = outlineDistance(p, [ctrl.x, ctrl.u]);
      const r = (ctrl.hole ?? ctrl.visibleDiameter ?? 0) / 2;
      let covered = false;
      if (d <= r + TOL) {
        if (ctrl.hole !== null && d + ctrl.hole / 2 < -TOL) {
          covered = true;
          const list = pocketCovers.get(p.id) ?? [];
          list.push(ctrl);
          pocketCovers.set(p.id, list);
          const cp = controlPockets.get(ctrl.key) ?? [];
          cp.push(p);
          controlPockets.set(ctrl.key, cp);
        } else {
          const msg =
            pName +
            (ctrl.hole === null ? ' touches unmeasured ' : ' partially clips ') +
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
      if (!covered && ctrl.plate && obbTouchesPocket(toRect(ctrl.plate), p))
        hitPocketCtrl(ctrl, pName + ' overlaps ' + ctrlTag(ctrl) + ' mounting plate.');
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
