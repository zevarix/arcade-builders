import {
  at,
  isDeckControl,
  normalizeDesign,
  outlineCore,
  outlineDistance,
  projectedMounts,
  recessCenter,
  roundedTouch,
  segmentDistance,
  type Design,
  type MeasurementUnits,
  type Point,
} from '../model.mjs';
import { customLayer } from './cabinet-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  buildDxfPackage,
  capsule,
  decimal,
  mapGeometry,
  omittedOpeningReason,
  rounded,
  writeDxf,
  type DxfPackage,
  type Geometry,
  type Layer,
  type Vertex,
} from './dxf-model.mjs';
import {
  deckMachiningPlan,
  type DeckMachiningControlPlan,
  type DeckMachiningPlan,
  type DeckMachiningPlanOptions,
  type DeckPocket,
} from './machining-deck-model.mjs';
import { machiningMeasure } from './machining-model.mjs';
import { panelMargin } from './outline-clearance.mjs';
import { Geo } from './outline-math.mjs';
import type { ControlKind } from './station-model.mjs';

const MM = 25.4;
const EPS = 1e-7;
const RAD = Math.PI / 180;
const CAD_ORIGIN = 'front-left; X right; Y toward rear; top-view XY';
const DECK_ID = 'deck';
const DECK_LABEL = 'Player deck';
const PANEL_ID = 'panel';
const PANEL_LABEL = 'Panel';
const POCKET_KIND = 'pocket';
const OP_PRIMARY = 'primary-opening';
const OP_POCKET = 'blind-pocket';
const OP_CTRL = 'control-machining';
const OP_MOUNT_PAT = 'mount-pattern';
const OUT_OF_BOUNDS = ' touches or extends past the deck outline.';
const NO_DECK_DIMS = 'Deck width and depth not measured; no CAD operations exported.';
const SPECIALTY_KINDS = new Set<ControlKind>(['wheel', 'spinner', 'trackball']);

export type WithheldReasonCode =
  | 'visible-diameter-not-bore'
  | 'unmeasured'
  | 'missing-bore'
  | 'missing-coordinates'
  | 'missing-deck-dimensions'
  | 'missing-thickness'
  | 'reference-unavailable'
  | 'conflict';

export type DeckOperationType =
  | 'deck-outline'
  | 'primary-opening'
  | 'blind-recess'
  | 'through-mount'
  | 'through-slot'
  | 'blind-mount'
  | 'blind-slot'
  | 'blind-pocket';

export type DeckWithheldOperationType =
  | 'primary-opening'
  | 'blind-recess'
  | 'through-mount'
  | 'through-slot'
  | 'blind-mount'
  | 'blind-slot'
  | 'mount-pattern'
  | 'control-machining'
  | 'blind-pocket';

export interface DeckDxfOptions extends DeckMachiningPlanOptions {
  preview?: boolean;
  plan?: DeckMachiningPlan;
}

export interface DeckExportedOperation {
  id: string;
  stationId: string;
  stationLabel: string;
  controlId: string;
  controlLabel: string;
  controlKind: ControlKind | 'deck' | 'pocket';
  operationType: DeckOperationType;
  file: string;
  layer: Layer;
  handle: string;
  centerTopView: Point;
  centerCad: Point;
  diameter?: number;
  width?: number;
  height?: number;
  length?: number;
  radius?: number;
  angle?: number;
  depthFromUnderside?: number;
  remainingThickness?: number;
}

export interface DeckWithheldOperation {
  stationId: string;
  stationLabel: string;
  controlId: string;
  controlLabel: string;
  controlKind: ControlKind | 'pocket';
  operationType: DeckWithheldOperationType;
  reasonCode: WithheldReasonCode;
  reason: string;
  geometrySummary?: string;
  visibleDiameter?: number;
  centerTopView?: Point;
}

export interface DeckDxfFileRecord {
  name: string;
  depthFromUnderside: number | null;
  remainingThickness: number | null;
  operationCount: number;
}

export interface DeckOperationsManifest {
  version: 1;
  preview?: true;
  units: MeasurementUnits;
  scale: 1 | 25.4;
  origin: string;
  deck: {
    width: number;
    depth: number;
    thickness: number | null;
    mode: 'integrated' | 'removable';
    pitch: number | null;
    customOutline: boolean;
  };
  files: DeckDxfFileRecord[];
  exported: DeckExportedOperation[];
  withheld: DeckWithheldOperation[];
  warnings: string[];
  limitations: string[];
}

export interface DeckDxfPackage {
  files: { name: string; content: string }[];
  dxfFiles: { name: string; content: string }[];
  manifest: DeckOperationsManifest;
}

export interface ReconciledOperationRow {
  stationId: string;
  stationLabel: string;
  controlId: string;
  controlLabel: string;
  controlKind: string;
  operationType: string;
  status: 'exported' | 'withheld';
  centerDisplay: Point | null;
  centerInches: Point | null;
  centerCad: Point | null;
  geometrySummary: string;
  file: string | null;
  layer: string | null;
  handle: string | null;
  reasonCode: WithheldReasonCode | null;
  detail: string;
}

export interface OperationReconciliation {
  kind: 'deck' | 'design';
  units: MeasurementUnits;
  scale: 1 | 25.4;
  origin: string;
  exportedCount: number;
  withheldCount: number;
  controlCount: number;
  controlIds: string[];
  rows: ReconciledOperationRow[];
  deckPackage: DeckDxfPackage | null;
  designPackage: DxfPackage | null;
  exportBlockedReason: string | null;
}

type PendingMeta = Omit<
  DeckExportedOperation,
  'file' | 'handle' | 'depthFromUnderside' | 'remainingThickness'
>;
interface PendingDeckOp {
  layer: Layer;
  geometry: Geometry;
  meta: PendingMeta;
}

const LIMITATIONS = [
  'Review-only finished contours, not a qualified machine toolpath. No cutter or kerf compensation.',
  'Blind files are separate by depth from the underside; coordinates are top-view XY, not a flipped machining setup.',
  'Never merge all files into a single cutting operation. Match each filename, layer and handle to operations.json.',
  'Unmeasured, incomplete, conflicting and specialty visible-diameter controls are withheld from DXF contours.',
  'Physical fit, structural strength, material and installed clearances are not qualified.',
];

const isSpecialty = (kind: ControlKind): boolean => SPECIALTY_KINDS.has(kind);
const specialtyNoun = (kind: ControlKind): string => (kind === 'wheel' ? 'steering wheel' : kind);
const sep = (...items: string[]) => items.filter(Boolean).join(' · ');

function unitFactor(units: MeasurementUnits): 1 | 25.4 {
  if (units !== 'in' && units !== 'mm') throw Error('Unsupported DXF units.');
  return units === 'mm' ? MM : 1;
}

function pocketDesc(
  m: (v: number | null) => string,
  pk: { width: number; height: number; radius: number; depth: number },
): string {
  return sep(
    m(pk.width) + ' × ' + m(pk.height),
    pk.radius > 0 ? 'R ' + m(pk.radius) : '',
    'Depth ' + m(pk.depth),
  );
}

function makeRow(
  stationId: string,
  stationLabel: string,
  controlId: string,
  controlLabel: string,
  controlKind: string,
  operationType: string,
  status: 'exported' | 'withheld',
  centerDisplay: Point | null,
  centerInches: Point | null,
  centerCad: Point | null,
  geometrySummary: string,
  file: string | null,
  layer: string | null,
  handle: string | null,
  reasonCode: WithheldReasonCode | null,
  detail: string,
): ReconciledOperationRow {
  return {
    stationId,
    stationLabel,
    controlId,
    controlLabel,
    controlKind,
    operationType,
    status,
    centerDisplay,
    centerInches,
    centerCad,
    geometrySummary,
    file,
    layer,
    handle,
    reasonCode,
    detail,
  };
}

function makeRec(
  kind: 'deck' | 'design',
  units: MeasurementUnits,
  scale: 1 | 25.4,
  origin: string,
  controlIds: string[],
  rows: ReconciledOperationRow[],
  deckPackage: DeckDxfPackage | null,
  designPackage: DxfPackage | null,
  exportBlockedReason: string | null,
): OperationReconciliation {
  const exportedCount = rows.filter((r) => r.status === 'exported').length;
  return {
    kind,
    units,
    scale,
    origin,
    exportedCount,
    withheldCount: rows.length - exportedCount,
    controlCount: controlIds.length,
    controlIds,
    rows,
    deckPackage,
    designPackage,
    exportBlockedReason,
  };
}

function cadSlotAngle(angle: number): number {
  const v = ((-angle % 180) + 180) % 180;
  return Math.abs(v - 180) < 1e-9 || Math.abs(v) < 1e-9 ? 0 : decimal(v);
}

function slotEndpoints(x: number, u: number, diameter: number, length: number, angle: number) {
  const half = (length - diameter) / 2;
  const r = angle * RAD;
  const dx = half * Math.cos(r);
  const du = half * Math.sin(r);
  return { a: [x - dx, u - du] as Point, b: [x + dx, u + du] as Point, half };
}

function deckOutlineGeometry(c: Cabinet, width: number, depth: number) {
  const custom = !c.mount && customLayer(c, 'top') ? c.geometry : undefined;
  if (!custom)
    return {
      custom: false,
      geometry: rounded(width / 2, depth / 2, width, depth, 0),
      centerTopViewIn: [width / 2, depth / 2] as Point,
      centerCadIn: [width / 2, depth / 2] as Point,
      minCadXIn: 0,
      minCadYIn: 0,
      widthIn: width,
      heightIn: depth,
    };
  const pts: Point[] = [];
  for (const a of Geo.flatten(custom.top, 0.002)) {
    const p: Point = [decimal(width / 2 + a.x), decimal(depth - a.y)];
    const prev = pts.at(-1);
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > EPS) pts.push(p);
  }
  if (pts.length > 1) {
    const first = at(pts, 0);
    const last = at(pts, pts.length - 1);
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= EPS) pts.pop();
  }
  if (pts.length < 3) throw Error('Custom deck outline requires at least three distinct points.');
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = at(pts, i);
    const b = at(pts, (i + 1) % pts.length);
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  if (area2 < 0) pts.reverse();
  const vertices: Vertex[] = pts.map(([x, y]) => [x, y, 0]);
  const b = Geo.bounds(custom.top);
  const cx = width / 2 + b.x + b.w / 2;
  const cu = b.y + b.h / 2;
  return {
    custom: true,
    geometry: { kind: 'LWPOLYLINE' as const, vertices },
    centerTopViewIn: [cx, cu] as Point,
    centerCadIn: [cx, depth - cu] as Point,
    minCadXIn: decimal(width / 2 + b.x),
    minCadYIn: decimal(depth - (b.y + b.h)),
    widthIn: b.w,
    heightIn: b.h,
  };
}

function classifyWithheld(
  row: DeckMachiningControlPlan,
  plan: DeckMachiningPlan,
  fmt: (v: number | null) => string,
  extraConflicts: readonly string[],
) {
  const hit = (
    operationType: DeckWithheldOperationType,
    reasonCode: WithheldReasonCode,
    reason: string,
  ) => ({ operationType, reasonCode, reason });
  const allConflicts = [...row.conflicts.map((cf) => cf.message), ...extraConflicts];
  if (allConflicts.length) return hit(OP_CTRL, 'conflict', allConflicts.join(' '));
  const notes = row.unresolved.join(' ');
  if (row.x === null || row.u === null)
    return hit(
      OP_PRIMARY,
      'missing-coordinates',
      row.state === 'unmeasured'
        ? 'Deck center coordinates incomplete; no hardware or measured opening assigned.'
        : notes || 'Deck center coordinates incomplete.',
    );
  if (row.hole === null && isSpecialty(row.kind)) {
    const vis = row.visibleDiameter !== null ? ' (' + fmt(row.visibleDiameter) + ')' : '';
    return hit(
      OP_PRIMARY,
      'visible-diameter-not-bore',
      'Visible ' +
        specialtyNoun(row.kind) +
        ' diameter' +
        vis +
        ' is not a bore; ' +
        (row.state === 'unmeasured'
          ? 'no measured opening assigned.'
          : notes || 'opening diameter not measured.'),
    );
  }
  if (row.state === 'unmeasured')
    return hit(
      OP_PRIMARY,
      'unmeasured',
      'No hardware or measured opening assigned' +
        (row.visibleDiameter !== null
          ? ' (visible outside Ø ' + fmt(row.visibleDiameter) + ' is not a bore)'
          : '') +
        '.',
    );
  if (row.machining?.hardware && !row.hardware)
    return hit(OP_CTRL, 'reference-unavailable', notes || 'Hardware reference unavailable.');
  if (row.hole === null)
    return hit(OP_PRIMARY, 'missing-bore', notes || 'Through-opening diameter required.');
  if (
    plan.target.thickness === null &&
    (row.recess !== null ||
      row.coveringPocketId !== null ||
      (row.mounts?.holes.some((h) => h.kind === 'blind') ?? false))
  )
    return hit(OP_CTRL, 'missing-thickness', notes || 'Deck thickness required for blind cuts.');
  return hit(OP_CTRL, 'missing-bore', notes || 'Incomplete machining measurements.');
}

interface CutSeg {
  key: string;
  label: string;
  a: Point;
  b: Point;
  radius: number;
}

function capsuleTouchesPocket(a: Point, b: Point, radius: number, p: DeckPocket): boolean {
  const dx = p.width / 2 - p.radius;
  const dy = p.height / 2 - p.radius;
  if ([a, b].some((pt) => Math.abs(pt[0] - p.x) <= dx && Math.abs(pt[1] - p.y) <= dy)) return true;
  const pts = outlineCore(p);
  return pts.some(
    (pt, i) =>
      segmentDistance({ a, b, radius }, { a: pt, b: at(pts, (i + 1) % 4), radius: 0 }) <=
      radius + p.radius + EPS,
  );
}

function topOutlineEdges(c: Cabinet, width: number): [Point, Point][] | null {
  const custom = !c.mount && customLayer(c, 'top') ? c.geometry : undefined;
  if (!custom) return null;
  const pts: Point[] = [];
  for (const a of Geo.flatten(custom.top, 0.002)) {
    const p: Point = [width / 2 + a.x, a.y];
    const prev = pts.at(-1);
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > EPS) pts.push(p);
  }
  if (pts.length > 1) {
    const first = at(pts, 0);
    const last = at(pts, pts.length - 1);
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= EPS) pts.pop();
  }
  if (pts.length < 3) return null;
  return pts.map((pt, i) => [pt, at(pts, (i + 1) % pts.length)]);
}

function segClearOfEdges(
  a: Point,
  b: Point,
  radius: number,
  edges: readonly [Point, Point][] | null,
): boolean {
  if (!edges) return true;
  return edges.every(
    ([ea, eb]) => segmentDistance({ a, b, radius }, { a: ea, b: eb, radius: 0 }) > radius + EPS,
  );
}

function circleFitsOutline(
  c: Cabinet,
  width: number,
  depth: number,
  x: number,
  u: number,
  diameter: number,
  edges: readonly [Point, Point][] | null,
): boolean {
  const pt: Point = [x, u];
  return (
    panelMargin(c, width, depth, x, u, diameter) > EPS &&
    segClearOfEdges(pt, pt, diameter / 2, edges)
  );
}

function pocketFitsOutline(
  c: Cabinet,
  width: number,
  depth: number,
  p: DeckPocket,
  edges: readonly [Point, Point][] | null,
): boolean {
  const core = outlineCore(p);
  return (
    core.every(([x, u]) => panelMargin(c, width, depth, x, u, p.radius * 2) > EPS) &&
    (!edges || core.every((pt, i) => segClearOfEdges(pt, at(core, (i + 1) % 4), p.radius, edges)))
  );
}

function mountOpType(
  kind: 'through' | 'blind' | undefined,
  slotted: boolean,
): 'through-mount' | 'through-slot' | 'blind-mount' | 'blind-slot' {
  return kind === 'blind'
    ? slotted
      ? 'blind-slot'
      : 'blind-mount'
    : slotted
      ? 'through-slot'
      : 'through-mount';
}

function mountSummary(
  m: (v: number | null) => string,
  diameter: number,
  slot: { length: number; angle: number } | undefined,
  depth: number | null | undefined,
): string {
  return sep(
    slot
      ? m(diameter) + ' × ' + m(slot.length) + ' @ ' + Number(slot.angle.toFixed(4)) + '°'
      : 'Ø ' + m(diameter),
    depth != null ? 'Depth ' + m(depth) : '',
  );
}

function emitWithheldControl(
  row: DeckMachiningControlPlan,
  fmt: (v: number | null) => string,
  defaultOpType: DeckWithheldOperationType,
  emit: (
    controlLabel: string,
    operationType: DeckWithheldOperationType,
    centerIn: Point | null,
    geometrySummary: string | undefined,
    visibleDiameterIn?: number | null,
  ) => void,
) {
  const centerIn: Point | null = row.x !== null && row.u !== null ? [row.x, row.u] : null;
  const hasKnownCuts =
    row.hole !== null || row.recess !== null || (row.mounts?.holes.length ?? 0) > 0;
  if (!hasKnownCuts) {
    emit(row.label, defaultOpType, centerIn, undefined, row.visibleDiameter);
    return;
  }
  if (row.hole !== null) emit(row.label, OP_PRIMARY, centerIn, 'Ø ' + fmt(row.hole));
  else emit(row.label, OP_PRIMARY, centerIn, undefined, row.visibleDiameter);
  if (row.recess)
    emit(
      row.label + ' recess',
      'blind-recess',
      [row.recess.x, row.recess.u],
      sep('Ø ' + fmt(row.recess.diameter), 'Depth ' + fmt(row.recess.depth)),
    );
  for (const h of row.mounts?.holes ?? [])
    emit(
      row.label + ' mount ' + (h.index + 1),
      mountOpType(h.kind, Boolean(h.slot)),
      [h.x, h.u],
      mountSummary(
        fmt,
        h.diameter,
        h.slot ? { length: h.slot.length, angle: cadSlotAngle(h.slot.angle) } : undefined,
        h.kind === 'blind' ? h.depth : null,
      ),
    );
}

function buildDeckDxfFromPlan(
  c: Cabinet,
  plan: DeckMachiningPlan,
  units: MeasurementUnits,
  preview = false,
): DeckDxfPackage {
  const factor = unitFactor(units);
  const { width, depth, thickness, mode, pitch } = plan.target;
  if (width === null || depth === null || width <= 0 || depth <= 0)
    throw Error('Measure deck width and depth before DXF export.');
  const out = (v: number) => decimal(v * factor);
  const outPt = (p: Point): Point => [out(p[0]), out(p[1])];
  const cadPt = (x: number, u: number): Point => [x, depth - u];
  const fmt = machiningMeasure(units);
  const topEdges = topOutlineEdges(c, width);

  const localConflicts = new Map<string, string[]>();
  const addConflict = (key: string, msg: string) => {
    const list = localConflicts.get(key) ?? [];
    if (!list.includes(msg)) list.push(msg);
    localConflicts.set(key, list);
  };
  const pocketErrors = new Map<string, { code: WithheldReasonCode; msgs: string[] }>();
  const addPocketErr = (id: string, code: WithheldReasonCode, msg: string) => {
    const cur = pocketErrors.get(id);
    if (!cur) {
      pocketErrors.set(id, { code, msgs: [msg] });
      return;
    }
    if (code === 'conflict') cur.code = 'conflict';
    if (!cur.msgs.includes(msg)) cur.msgs.push(msg);
  };

  const openings: CutSeg[] = [];
  const recesses: CutSeg[] = [];
  const mounts: CutSeg[] = [];
  const neighborEnvelopes: CutSeg[] = [];

  for (const row of plan.controls) {
    if (row.state !== 'measured' || row.hole === null || row.x === null || row.u === null) {
      if (row.x !== null && row.u !== null) {
        const envDia = row.hole ?? row.visibleDiameter;
        if (envDia !== null && envDia > 0)
          neighborEnvelopes.push({
            key: row.key,
            label: row.label + (row.hole === null ? ' visible envelope' : ''),
            a: [row.x, row.u],
            b: [row.x, row.u],
            radius: envDia / 2,
          });
        if (row.recess)
          neighborEnvelopes.push({
            key: row.key,
            label: row.label + ' recess',
            a: [row.recess.x, row.recess.u],
            b: [row.recess.x, row.recess.u],
            radius: row.recess.diameter / 2,
          });
      }
      continue;
    }
    if (!circleFitsOutline(c, width, depth, row.x, row.u, row.hole, topEdges))
      addConflict(row.key, row.label + ' opening' + OUT_OF_BOUNDS);
    openings.push({
      key: row.key,
      label: row.label,
      a: [row.x, row.u],
      b: [row.x, row.u],
      radius: row.hole / 2,
    });
    if (row.recess) {
      if (thickness === null) addConflict(row.key, 'Deck thickness required for blind recess.');
      else if (thickness - row.recess.depth < EPS)
        addConflict(row.key, row.label + ' blind recess remaining material below DXF limit.');
      else if (row.localThickness === null)
        addConflict(row.key, row.label + ' recess conflicts with a shared deck pocket.');
      if (
        !circleFitsOutline(
          c,
          width,
          depth,
          row.recess.x,
          row.recess.u,
          row.recess.diameter,
          topEdges,
        )
      )
        addConflict(row.key, row.label + ' recess' + OUT_OF_BOUNDS);
      recesses.push({
        key: row.key,
        label: row.label + ' recess',
        a: [row.recess.x, row.recess.u],
        b: [row.recess.x, row.recess.u],
        radius: row.recess.diameter / 2,
      });
    }
    for (const h of row.mounts?.holes ?? []) {
      const mLabel = row.label + ' mount ' + (h.index + 1);
      if (h.kind === 'blind') {
        if (thickness === null || h.depth === null)
          addConflict(row.key, mLabel + ' requires deck thickness and blind depth.');
        else if (thickness - h.depth < EPS)
          addConflict(row.key, mLabel + ' remaining material below DXF precision limit.');
      }
      let a: Point = [h.x, h.u];
      let b: Point = [h.x, h.u];
      if (h.slot) {
        const ends = slotEndpoints(h.x, h.u, h.diameter, h.slot.length, h.slot.angle);
        const cadA = cadPt(...ends.a);
        const cadB = cadPt(...ends.b);
        if (ends.half * 2 < EPS || Math.hypot(cadB[0] - cadA[0], cadB[1] - cadA[1]) < EPS) {
          addConflict(row.key, mLabel + ' slot straight segment is below DXF precision limit.');
          continue;
        }
        a = ends.a;
        b = ends.b;
      }
      if (
        panelMargin(c, width, depth, a[0], a[1], h.diameter) <= EPS ||
        panelMargin(c, width, depth, b[0], b[1], h.diameter) <= EPS ||
        !segClearOfEdges(a, b, h.diameter / 2, topEdges)
      )
        addConflict(row.key, mLabel + OUT_OF_BOUNDS);
      mounts.push({ key: row.key, label: mLabel, a, b, radius: h.diameter / 2 });
    }
  }

  const checkSegPair = (a: CutSeg, b: CutSeg, suffix: string) => {
    if (segmentDistance(a, b) <= a.radius + b.radius + EPS) {
      const msg = a.label + ' / ' + b.label + ' ' + suffix;
      addConflict(a.key, msg);
      addConflict(b.key, msg);
    }
  };
  for (let i = 0; i < openings.length; i++)
    for (let j = i + 1; j < openings.length; j++)
      checkSegPair(at(openings, i), at(openings, j), 'openings overlap or touch.');
  for (let i = 0; i < mounts.length; i++)
    for (let j = i + 1; j < mounts.length; j++)
      checkSegPair(at(mounts, i), at(mounts, j), 'mounts overlap or touch.');
  for (const mt of mounts) {
    for (const op of openings) checkSegPair(mt, op, 'overlap or touch.');
    for (const rc of recesses) checkSegPair(mt, rc, 'overlap or touch.');
  }
  for (let i = 0; i < recesses.length; i++)
    for (let j = i + 1; j < recesses.length; j++)
      checkSegPair(at(recesses, i), at(recesses, j), 'overlap or touch.');
  for (const rc of recesses)
    for (const op of openings) if (op.key !== rc.key) checkSegPair(rc, op, 'overlap or touch.');
  const checkNeighbor = (seg: CutSeg) => {
    for (const env of neighborEnvelopes) {
      if (env.key === seg.key) continue;
      if (segmentDistance(seg, env) <= seg.radius + env.radius + EPS)
        addConflict(seg.key, seg.label + ' / ' + env.label + ' overlap or touch.');
    }
  };
  for (const op of openings) checkNeighbor(op);
  for (const rc of recesses) checkNeighbor(rc);
  for (const mt of mounts) checkNeighbor(mt);

  const pocketGeoms = new Map<string, Geometry>();
  for (let i = 0; i < plan.pockets.length; i++) {
    const p = at(plan.pockets, i);
    for (const cf of plan.conflicts)
      if (cf.pocketId === p.id) addPocketErr(p.id, 'conflict', cf.message);
    if (thickness === null)
      addPocketErr(p.id, 'missing-thickness', 'Deck thickness required for blind pocket.');
    else if (thickness - p.depth < EPS)
      addPocketErr(p.id, 'conflict', p.label + ' depth meets or exceeds deck stock.');
    if (!pocketFitsOutline(c, width, depth, p, topEdges))
      addPocketErr(p.id, 'conflict', p.label + OUT_OF_BOUNDS);
    try {
      pocketGeoms.set(p.id, rounded(p.x, depth - p.y, p.width, p.height, p.radius));
    } catch (error) {
      addPocketErr(
        p.id,
        'conflict',
        error instanceof Error ? error.message : 'Pocket geometry below DXF precision.',
      );
    }
    for (let j = i + 1; j < plan.pockets.length; j++) {
      const other = at(plan.pockets, j);
      if (roundedTouch(p, other)) {
        const msg = p.label + ' / ' + other.label + ' pockets overlap or touch.';
        addPocketErr(p.id, 'conflict', msg);
        addPocketErr(other.id, 'conflict', msg);
      }
    }
    for (const row of plan.controls) {
      if (row.x === null || row.u === null) continue;
      if (
        row.recess &&
        outlineDistance(p, [row.recess.x, row.recess.u]) <= row.recess.diameter / 2 + EPS
      ) {
        const msg = p.label + ' pocket / ' + row.label + ' recess overlap or touch.';
        addPocketErr(p.id, 'conflict', msg);
        addConflict(row.key, msg);
      }
      const rad = (row.hole ?? row.visibleDiameter ?? 0) / 2;
      if (rad > 0) {
        const dist = outlineDistance(p, [row.x, row.u]);
        if (dist <= rad + EPS && (row.hole === null || dist + rad >= -EPS)) {
          const msg =
            p.label +
            ' pocket / ' +
            row.label +
            (row.hole === null ? ' opening unknown.' : ' opening not fully contained.');
          addPocketErr(p.id, 'conflict', msg);
          addConflict(row.key, msg);
        }
      }
    }
    for (const mt of mounts)
      if (capsuleTouchesPocket(mt.a, mt.b, mt.radius, p)) {
        const msg = p.label + ' pocket / ' + mt.label + ' overlap or touch.';
        addPocketErr(p.id, 'conflict', msg);
        addConflict(mt.key, msg);
      }
  }
  for (const row of plan.controls) {
    const pe = row.coveringPocketId ? pocketErrors.get(row.coveringPocketId) : undefined;
    if (pe?.code === 'conflict')
      addConflict(row.key, row.label + ' covering pocket withheld: ' + pe.msgs.join(' '));
  }

  const pending = (
    id: string,
    stationId: string,
    stationLabel: string,
    controlId: string,
    controlLabel: string,
    controlKind: ControlKind | 'deck' | 'pocket',
    operationType: DeckOperationType,
    layer: Layer,
    geometry: Geometry,
    centerIn: Point,
    cadIn: Point,
    extra: Partial<PendingMeta>,
  ): PendingDeckOp => ({
    layer,
    geometry,
    meta: {
      id,
      stationId,
      stationLabel,
      controlId,
      controlLabel,
      controlKind,
      operationType,
      layer,
      centerTopView: outPt(centerIn),
      centerCad: outPt(cadIn),
      ...extra,
    },
  });

  const outline = deckOutlineGeometry(c, width, depth);
  const through: PendingDeckOp[] = [
    pending(
      'deck:outline',
      DECK_ID,
      DECK_LABEL,
      'deck-outline',
      outline.custom ? 'Custom player deck outline' : 'Player deck outline',
      DECK_ID,
      'deck-outline',
      'PANEL_OUTLINE',
      outline.geometry,
      outline.centerTopViewIn,
      outline.centerCadIn,
      { width: out(outline.widthIn), height: out(outline.heightIn) },
    ),
  ];
  const blind = new Map<number, PendingDeckOp[]>();
  const appendBlind = (d: number, op: PendingDeckOp) => {
    const list = blind.get(d) ?? [];
    list.push(op);
    blind.set(d, list);
  };
  const withheld: DeckWithheldOperation[] = [];
  const pushWithheld = (
    stationId: string,
    stationLabel: string,
    controlId: string,
    controlLabel: string,
    controlKind: ControlKind | 'pocket',
    operationType: DeckWithheldOperationType,
    reasonCode: WithheldReasonCode,
    reason: string,
    centerIn: Point | null,
    geometrySummary?: string,
    visibleDiameterIn?: number | null,
  ) => {
    withheld.push({
      stationId,
      stationLabel,
      controlId,
      controlLabel,
      controlKind,
      operationType,
      reasonCode,
      reason,
      ...(geometrySummary ? { geometrySummary } : {}),
      ...(visibleDiameterIn != null ? { visibleDiameter: out(visibleDiameterIn) } : {}),
      ...(centerIn ? { centerTopView: outPt(centerIn) } : {}),
    });
  };

  for (const row of plan.controls) {
    const extra = localConflicts.get(row.key) ?? [];
    const centerIn: Point | null = row.x !== null && row.u !== null ? [row.x, row.u] : null;
    if (row.state !== 'measured' || extra.length > 0 || row.hole === null || !centerIn) {
      const info = classifyWithheld(row, plan, fmt, extra);
      emitWithheldControl(
        row,
        fmt,
        info.operationType,
        (controlLabel, opType, pt, geomSummary, visDia) =>
          pushWithheld(
            row.stationId,
            row.stationLabel,
            row.controlId,
            controlLabel,
            row.kind,
            opType,
            info.reasonCode,
            info.reason,
            pt,
            geomSummary,
            visDia,
          ),
      );
      continue;
    }

    const baseCad = cadPt(centerIn[0], centerIn[1]);
    through.push(
      pending(
        row.key + ':opening',
        row.stationId,
        row.stationLabel,
        row.controlId,
        row.label,
        row.kind,
        OP_PRIMARY,
        'PRIMARY_OPENINGS',
        { kind: 'CIRCLE', center: baseCad, radius: row.hole / 2 },
        centerIn,
        baseCad,
        { diameter: out(row.hole) },
      ),
    );

    if (row.recess) {
      const rCad = cadPt(row.recess.x, row.recess.u);
      appendBlind(
        row.recess.depth,
        pending(
          row.key + ':recess',
          row.stationId,
          row.stationLabel,
          row.controlId,
          row.label + ' recess',
          row.kind,
          'blind-recess',
          'BLIND_RECESSES',
          { kind: 'CIRCLE', center: rCad, radius: row.recess.diameter / 2 },
          [row.recess.x, row.recess.u],
          rCad,
          { diameter: out(row.recess.diameter) },
        ),
      );
    }

    for (const h of row.mounts?.holes ?? []) {
      const hCad = cadPt(h.x, h.u);
      const geom: Geometry = h.slot
        ? (() => {
            const ends = slotEndpoints(h.x, h.u, h.diameter, h.slot.length, h.slot.angle);
            return capsule(cadPt(...ends.a), cadPt(...ends.b), h.diameter / 2, true);
          })()
        : { kind: 'CIRCLE', center: hCad, radius: h.diameter / 2 };
      const op = pending(
        row.key + ':mount:' + (h.index + 1),
        row.stationId,
        row.stationLabel,
        row.controlId,
        row.label + ' mount ' + (h.index + 1),
        row.kind,
        mountOpType(h.kind, Boolean(h.slot)),
        h.kind === 'blind' ? 'BLIND_MOUNTS' : 'THROUGH_MOUNTS',
        geom,
        [h.x, h.u],
        hCad,
        {
          diameter: out(h.diameter),
          ...(h.slot ? { length: out(h.slot.length), angle: cadSlotAngle(h.slot.angle) } : {}),
        },
      );
      if (h.kind === 'blind') {
        if (h.depth !== null) appendBlind(h.depth, op);
      } else through.push(op);
    }

    if (!row.mounts && row.hardware) {
      const mountNote = row.unresolved.find((u) => /^Mounting hole pattern/i.test(u));
      if (mountNote)
        pushWithheld(
          row.stationId,
          row.stationLabel,
          row.controlId,
          row.label,
          row.kind,
          OP_MOUNT_PAT,
          'unmeasured',
          mountNote,
          centerIn,
        );
    }
  }

  for (const pocket of plan.pockets) {
    const pCenter: Point = [pocket.x, pocket.y];
    const err = pocketErrors.get(pocket.id);
    const geom = pocketGeoms.get(pocket.id);
    if (err || !geom) {
      pushWithheld(
        DECK_ID,
        DECK_LABEL,
        pocket.id,
        pocket.label,
        POCKET_KIND,
        OP_POCKET,
        err?.code ?? 'conflict',
        err?.msgs.join(' ') ?? 'Pocket geometry unavailable.',
        pCenter,
        pocketDesc(fmt, pocket),
      );
      continue;
    }
    appendBlind(
      pocket.depth,
      pending(
        'deck:pocket:' + pocket.id,
        DECK_ID,
        DECK_LABEL,
        pocket.id,
        pocket.label,
        POCKET_KIND,
        OP_POCKET,
        'BLIND_POCKETS',
        geom,
        pCenter,
        [pocket.x, depth - pocket.y],
        { width: out(pocket.width), height: out(pocket.height), radius: out(pocket.radius) },
      ),
    );
  }

  const blindDepths = [...blind.keys()].map(out);
  if (new Set(blindDepths).size !== blindDepths.length)
    throw Error('Blind depth separation is below DXF precision limit.');

  const dxfFiles: { name: string; content: string }[] = [];
  const fileRecords: DeckDxfFileRecord[] = [];
  const exported: DeckExportedOperation[] = [];

  const emitFile = (name: string, ops: PendingDeckOp[], fileDepthIn: number | null) => {
    const written = writeDxf(
      ops.map((op) => ({ ...op, geometry: mapGeometry(op.geometry, factor) })),
      units,
    );
    dxfFiles.push({ name, content: written.content });
    const depthOut = fileDepthIn === null ? null : out(fileDepthIn);
    const remOut = fileDepthIn === null || thickness === null ? null : out(thickness - fileDepthIn);
    fileRecords.push({
      name,
      depthFromUnderside: depthOut,
      remainingThickness: remOut,
      operationCount: written.operations.length,
    });
    for (const op of written.operations)
      exported.push({
        ...op.meta,
        file: name,
        handle: op.handle,
        ...(depthOut !== null ? { depthFromUnderside: depthOut } : {}),
        ...(remOut !== null ? { remainingThickness: remOut } : {}),
      });
  };

  emitFile('through-' + units + '.dxf', through, null);
  [...blind.entries()]
    .sort(([a], [b]) => a - b)
    .forEach(([d, ops], index) =>
      emitFile('blind-' + String(index + 1).padStart(2, '0') + '-' + units + '.dxf', ops, d),
    );

  const origin =
    outline.custom && (Math.abs(outline.minCadXIn) > EPS || Math.abs(outline.minCadYIn) > EPS)
      ? CAD_ORIGIN +
        ' (nominal deck datum; custom outline min CAD ' +
        fmt(outline.minCadXIn) +
        ' / ' +
        fmt(outline.minCadYIn) +
        ')'
      : CAD_ORIGIN;

  const manifest: DeckOperationsManifest = {
    version: 1,
    ...(preview ? { preview: true as const } : {}),
    units,
    scale: factor,
    origin,
    deck: {
      width: out(width),
      depth: out(depth),
      thickness: thickness === null ? null : out(thickness),
      mode,
      pitch,
      customOutline: outline.custom,
    },
    files: fileRecords,
    exported,
    withheld,
    warnings: preview
      ? [
          'UNAPPLIED PREVIEW: exported from an unsaved player-deck machining draft.',
          ...plan.warnings,
        ]
      : plan.warnings,
    limitations: LIMITATIONS,
  };
  return {
    files: [
      ...dxfFiles,
      { name: 'operations.json', content: JSON.stringify(manifest, null, 2) + '\n' },
    ],
    dxfFiles,
    manifest,
  };
}

export function buildDeckDxfPackage(
  c: Cabinet,
  units: MeasurementUnits,
  options?: DeckDxfOptions,
): DeckDxfPackage {
  unitFactor(units);
  const plan = options?.plan ?? deckMachiningPlan(c, units, options);
  if (!plan) throw Error('Cabinet has no player deck.');
  return buildDeckDxfFromPlan(c, plan, units, options?.preview ?? false);
}

function summarizeExportedGeometry(op: DeckExportedOperation, units: MeasurementUnits): string {
  const m = machiningMeasure(units);
  const scale = units === 'mm' ? MM : 1;
  const val = (v: number) => m(v / scale);
  return sep(
    op.diameter !== undefined && op.length !== undefined
      ? val(op.diameter) +
          ' × ' +
          val(op.length) +
          (op.angle !== undefined ? ' @ ' + Number(op.angle.toFixed(4)) + '°' : '')
      : op.diameter !== undefined
        ? 'Ø ' + val(op.diameter)
        : op.width !== undefined && op.height !== undefined
          ? sep(
              val(op.width) + ' × ' + val(op.height),
              op.radius !== undefined && op.radius > 0 ? 'R ' + val(op.radius) : '',
            )
          : '',
    op.depthFromUnderside !== undefined ? 'Depth ' + val(op.depthFromUnderside) : '',
  );
}

function blockedDeckRows(
  plan: DeckMachiningPlan,
  units: MeasurementUnits,
  scale: 1 | 25.4,
  code: WithheldReasonCode,
  detail: string,
): ReconciledOperationRow[] {
  const m = machiningMeasure(units);
  const rows: ReconciledOperationRow[] = [];
  for (const r of plan.controls) {
    const info =
      code === 'missing-deck-dimensions' || r.state === 'measured'
        ? {
            operationType: OP_PRIMARY as DeckWithheldOperationType,
            reasonCode: code,
            reason: detail,
          }
        : classifyWithheld(r, plan, m, []);
    emitWithheldControl(
      r,
      m,
      info.operationType,
      (controlLabel, opType, centerIn, geomSummary, visDia) => {
        rows.push(
          makeRow(
            r.stationId,
            r.stationLabel,
            r.controlId,
            controlLabel,
            r.kind,
            opType,
            'withheld',
            centerIn ? [decimal(centerIn[0] * scale), decimal(centerIn[1] * scale)] : null,
            centerIn,
            null,
            geomSummary ?? (visDia != null ? 'Outside Ø ' + m(visDia) : '—'),
            null,
            null,
            null,
            info.reasonCode,
            info.reason,
          ),
        );
      },
    );
  }
  for (const p of plan.pockets)
    rows.push(
      makeRow(
        DECK_ID,
        DECK_LABEL,
        p.id,
        p.label,
        POCKET_KIND,
        OP_POCKET,
        'withheld',
        [decimal(p.x * scale), decimal(p.y * scale)],
        [p.x, p.y],
        null,
        pocketDesc(m, p),
        null,
        null,
        null,
        code,
        detail,
      ),
    );
  return rows;
}

export function reconcileDeckFromPlan(
  c: Cabinet,
  plan: DeckMachiningPlan,
  units: MeasurementUnits,
): OperationReconciliation {
  const scale = unitFactor(units);
  const controlIds = plan.controls.map((r) => r.controlId);
  const m = machiningMeasure(units);
  const { width, depth } = plan.target;
  if (width === null || depth === null || width <= 0 || depth <= 0)
    return makeRec(
      DECK_ID,
      units,
      scale,
      CAD_ORIGIN,
      controlIds,
      blockedDeckRows(plan, units, scale, 'missing-deck-dimensions', NO_DECK_DIMS),
      null,
      null,
      'Measure deck width and depth before DXF export.',
    );

  let pkg: DeckDxfPackage;
  try {
    pkg = buildDeckDxfFromPlan(c, plan, units);
  } catch (error) {
    const blocked = error instanceof Error ? error.message : 'DXF export blocked.';
    return makeRec(
      DECK_ID,
      units,
      scale,
      CAD_ORIGIN,
      controlIds,
      blockedDeckRows(plan, units, scale, 'conflict', blocked),
      null,
      null,
      blocked,
    );
  }

  const rows: ReconciledOperationRow[] = [
    ...pkg.manifest.exported.map((op) =>
      makeRow(
        op.stationId,
        op.stationLabel,
        op.controlId,
        op.controlLabel,
        op.controlKind,
        op.operationType,
        'exported',
        op.centerTopView,
        [decimal(op.centerTopView[0] / scale), decimal(op.centerTopView[1] / scale)],
        op.centerCad,
        summarizeExportedGeometry(op, units),
        op.file,
        op.layer,
        op.handle,
        null,
        sep(op.file, op.layer, '#' + op.handle),
      ),
    ),
    ...pkg.manifest.withheld.map((w) =>
      makeRow(
        w.stationId,
        w.stationLabel,
        w.controlId,
        w.controlLabel,
        w.controlKind,
        w.operationType,
        'withheld',
        w.centerTopView ?? null,
        w.centerTopView
          ? [decimal(w.centerTopView[0] / scale), decimal(w.centerTopView[1] / scale)]
          : null,
        null,
        w.geometrySummary ??
          (w.visibleDiameter !== undefined ? 'Outside Ø ' + m(w.visibleDiameter / scale) : '—'),
        null,
        null,
        null,
        w.reasonCode,
        w.reason,
      ),
    ),
  ];
  return makeRec(DECK_ID, units, scale, pkg.manifest.origin, controlIds, rows, pkg, null, null);
}

export function reconcileDeckOperations(
  c: Cabinet,
  units: MeasurementUnits,
  options?: DeckDxfOptions,
): OperationReconciliation {
  const scale = unitFactor(units);
  const plan = options?.plan ?? deckMachiningPlan(c, units, options);
  if (!plan)
    return makeRec(
      DECK_ID,
      units,
      scale,
      CAD_ORIGIN,
      [],
      [],
      null,
      null,
      'Cabinet has no player deck.',
    );
  return reconcileDeckFromPlan(c, plan, units);
}

export function reconcileDesignOperations(
  input: Design,
  units: MeasurementUnits,
): OperationReconciliation {
  const scale = unitFactor(units);
  const d = normalizeDesign(input);
  const p = d.panel;
  const m = machiningMeasure(units);
  const out = (v: number) => decimal(v * scale);
  const controlIds = d.parts.map((part) => part.id);
  const partById = new Map(d.parts.map((part) => [part.id, part]));
  const pocketById = new Map((d.pockets ?? []).map((pk) => [pk.id, pk]));
  const allMounts = projectedMounts(d);
  const mountByKey = new Map(allMounts.map((mt) => [mt.partId + ':' + mt.index, mt]));

  let pkg: DxfPackage | null = null;
  let blocked: string | null = null;
  try {
    pkg = buildDxfPackage(d, units, { includeOmissionDetails: true });
  } catch (error) {
    blocked = error instanceof Error ? error.message : 'DXF export blocked.';
  }

  const rows: ReconciledOperationRow[] = [];
  if (pkg) {
    for (const f of pkg.schedule.files) {
      for (const op of f.operations) {
        let id = PANEL_ID;
        let label = op.label;
        let kind = PANEL_ID;
        let opType = 'panel-outline';
        let cIn: Point = [p.width / 2, p.depth / 2];
        let summary = sep(m(p.width) + ' × ' + m(p.depth), p.radius > 0 ? 'R ' + m(p.radius) : '');
        if (op.source.kind === 'opening' || op.source.kind === 'recess') {
          const part = partById.get(op.source.partId);
          id = op.source.partId;
          label = op.source.kind === 'recess' ? op.label : (part?.label ?? op.label);
          kind = part?.kind ?? 'part';
          if (op.source.kind === 'opening') {
            opType = OP_PRIMARY;
            if (part) {
              cIn = [part.x, part.y];
              summary = 'Ø ' + m(part.hole);
            }
          } else {
            opType = 'blind-recess';
            if (part?.recess) {
              const rc = recessCenter(part);
              cIn = [rc.x, rc.y];
              summary = sep('Ø ' + m(part.recess.diameter), 'Depth ' + m(part.recess.depth));
            }
          }
        } else if (op.source.kind === 'mount') {
          const mt = mountByKey.get(op.source.partId + ':' + op.source.index);
          const part = partById.get(op.source.partId);
          id = op.source.partId;
          kind = part?.kind ?? 'part';
          opType = mountOpType(mt?.hole.kind, Boolean(mt?.hole.slot));
          if (mt) {
            cIn = [mt.x, mt.y];
            summary = mountSummary(
              m,
              mt.hole.diameter,
              mt.hole.slot,
              mt.hole.kind === 'blind' ? mt.hole.depth : null,
            );
          }
        } else if (op.source.kind === 'pocket') {
          const pk = pocketById.get(op.source.pocketId);
          id = op.source.pocketId;
          label = pk?.label ?? op.label;
          kind = POCKET_KIND;
          opType = OP_POCKET;
          if (pk) {
            cIn = [pk.x, pk.y];
            summary = pocketDesc(m, pk);
          }
        }
        rows.push(
          makeRow(
            PANEL_ID,
            PANEL_LABEL,
            id,
            label,
            kind,
            opType,
            'exported',
            [out(cIn[0]), out(cIn[1])],
            cIn,
            [out(cIn[0]), out(p.depth - cIn[1])],
            summary,
            f.name,
            op.layer,
            op.handle,
            null,
            sep(f.name, op.layer, '#' + op.handle),
          ),
        );
      }
    }
    for (const omitted of pkg.schedule.omittedOpenings) {
      const part = partById.get(omitted.partId);
      rows.push(
        makeRow(
          PANEL_ID,
          PANEL_LABEL,
          omitted.partId,
          omitted.label,
          part?.kind ?? 'part',
          omitted.operationType ?? OP_PRIMARY,
          'withheld',
          part ? [out(part.x), out(part.y)] : null,
          part ? [part.x, part.y] : null,
          null,
          part ? 'Outside Ø ' + m(part.diameter) : '—',
          null,
          null,
          null,
          part && isDeckControl(part.kind) ? 'visible-diameter-not-bore' : 'missing-bore',
          omitted.reason ??
            (part ? omittedOpeningReason(part, units) : 'Opening diameter unknown; withheld.'),
        ),
      );
    }
  } else {
    const why = blocked ?? 'DXF export blocked.';
    for (const part of d.parts) {
      const unknown = part.hole === null;
      rows.push(
        makeRow(
          PANEL_ID,
          PANEL_LABEL,
          part.id,
          part.label,
          part.kind,
          OP_PRIMARY,
          'withheld',
          [out(part.x), out(part.y)],
          [part.x, part.y],
          null,
          unknown ? 'Outside Ø ' + m(part.diameter) : 'Ø ' + m(part.hole),
          null,
          null,
          null,
          unknown
            ? isDeckControl(part.kind)
              ? 'visible-diameter-not-bore'
              : 'missing-bore'
            : 'conflict',
          unknown ? omittedOpeningReason(part, units) : why,
        ),
      );
      if (part.recess) {
        const rc = recessCenter(part);
        rows.push(
          makeRow(
            PANEL_ID,
            PANEL_LABEL,
            part.id,
            part.label + ' recess',
            part.kind,
            'blind-recess',
            'withheld',
            [out(rc.x), out(rc.y)],
            [rc.x, rc.y],
            null,
            sep('Ø ' + m(part.recess.diameter), 'Depth ' + m(part.recess.depth)),
            null,
            null,
            null,
            'conflict',
            why,
          ),
        );
      }
    }
    for (const mt of allMounts) {
      const part = partById.get(mt.partId);
      rows.push(
        makeRow(
          PANEL_ID,
          PANEL_LABEL,
          mt.partId,
          mt.label,
          part?.kind ?? 'part',
          mountOpType(mt.hole.kind, Boolean(mt.hole.slot)),
          'withheld',
          [out(mt.x), out(mt.y)],
          [mt.x, mt.y],
          null,
          mountSummary(
            m,
            mt.hole.diameter,
            mt.hole.slot,
            mt.hole.kind === 'blind' ? mt.hole.depth : null,
          ),
          null,
          null,
          null,
          'conflict',
          why,
        ),
      );
    }
    for (const pk of d.pockets ?? [])
      rows.push(
        makeRow(
          PANEL_ID,
          PANEL_LABEL,
          pk.id,
          pk.label,
          POCKET_KIND,
          OP_POCKET,
          'withheld',
          [out(pk.x), out(pk.y)],
          [pk.x, pk.y],
          null,
          pocketDesc(m, pk),
          null,
          null,
          null,
          'conflict',
          why,
        ),
      );
  }
  return makeRec(
    'design',
    units,
    scale,
    pkg?.schedule.origin ?? CAD_ORIGIN,
    controlIds,
    rows,
    null,
    pkg,
    blocked,
  );
}
