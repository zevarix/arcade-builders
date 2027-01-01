import { customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import { cornerCode, cornerPartId, perimeterPartIds, shellVertexKeys } from './corner-model.mjs';
import { signedArea } from './outline-math.mjs';
import { cabinetSpans, spanLength, type ShellSpan } from './shell-spans.mjs';
import { names, isFace } from './surface-model.mjs';

export type CornerKind = 'sharp' | 'round' | 'chamfer' | 'stepped' | 'ambiguous';
export type CornerOrientation = 'outside' | 'inside' | 'collinear';

export interface CornerSheetView {
  xOutside: number;
  xInside: number | null;
  start: Station;
  end: Station;
  transition: Station[];
}

export interface CornerGeometry {
  id: string;
  vertexKey: string;
  code: string;
  vertexIndex: number;
  prevSpanIndex: number;
  nextSpanIndex: number;
  prevPartId: string;
  nextPartId: string;
  prevLabel: string;
  nextLabel: string;
  steppedReturn: boolean;
  kind: CornerKind;
  orientation: CornerOrientation;
  turn: number | null;
  nominalVertex: Station;
  start: Station;
  end: Station;
  tangentSetbackStart: number;
  tangentSetbackEnd: number;
  transition: Station[];
  chordLength: number;
  arcLength: number;
  // Strictly geometric curvature for rounds; NEVER implies bend allowance or tool reach.
  geometricRadius: number | null;
  leftSheet: CornerSheetView | null;
  rightSheet: CornerSheetView | null;
  ambiguous: boolean;
  signature: string;
}

export interface CornerInspection {
  matched: boolean;
  customSide: boolean;
  reversedWinding: boolean;
  spans: ShellSpan[] | null;
  corners: CornerGeometry[];
  activeCorners: CornerGeometry[];
  ambiguousMessage: string | null;
}

const EPS = 1e-7;
const q4 = (n: number) => Math.round(n * 1e4) / 1e4;

function partLabel(partId: string): string {
  if (partId.startsWith('return-')) return 'Front return ' + partId.slice(7);
  return isFace(partId) ? names[partId] : partId;
}

function polylineLength(pts: readonly Station[]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    if (a && b) sum += spanLength(a, b);
  }
  return sum;
}

function midpoint(pts: readonly Station[]): Station | null {
  if (pts.length < 2) return pts[0] ?? null;
  const half = polylineLength(pts) / 2;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    if (!a || !b) continue;
    const seg = spanLength(a, b);
    if (acc + seg >= half - EPS && seg > EPS) {
      const t = Math.max(0, Math.min(1, (half - acc) / seg));
      return { y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) };
    }
    acc += seg;
  }
  return pts[pts.length - 1] ?? null;
}

function classifyTransition(
  transition: readonly Station[],
  turn: number | null,
  setbackStart: number,
  setbackEnd: number,
  nominalVertex: Station,
): { kind: CornerKind; geometricRadius: number | null } {
  if (transition.length < 2) return { kind: 'sharp', geometricRadius: null };
  const start = transition[0],
    end = transition[transition.length - 1];
  if (!start || !end) return { kind: 'sharp', geometricRadius: null };
  if (transition.length === 2) return { kind: 'chamfer', geometricRadius: null };

  // Distinguish smooth circular/curved rounds from multi-segment stepped jogs.
  let maxDeviation = 0;
  const dy = end.y - start.y,
    dz = end.z - start.z,
    chord = Math.hypot(dy, dz);
  if (chord <= EPS) return { kind: 'stepped', geometricRadius: null };
  let sign = 0;
  let monotonic = true;
  for (let i = 1; i < transition.length - 1; i++) {
    const pt = transition[i];
    if (!pt) continue;
    const cross = (pt.y - start.y) * dz - (pt.z - start.z) * dy;
    const dist = Math.abs(cross) / chord;
    if (dist > maxDeviation) maxDeviation = dist;
    if (Math.abs(cross) > 1e-6) {
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) monotonic = false;
    }
  }
  if (maxDeviation <= 1e-4) return { kind: 'chamfer', geometricRadius: null };
  if (!monotonic) return { kind: 'stepped', geometricRadius: null };

  // Check whether intermediate angles turn smoothly (round) vs sharp 90° stepped jogs.
  let maxStepTurn = 0;
  for (let i = 1; i < transition.length - 1; i++) {
    const p = transition[i - 1],
      q = transition[i],
      r = transition[i + 1];
    if (!p || !q || !r) continue;
    const ay = q.y - p.y,
      az = q.z - p.z,
      by = r.y - q.y,
      bz = r.z - q.z;
    const la = Math.hypot(ay, az),
      lb = Math.hypot(by, bz);
    if (la <= EPS || lb <= EPS) continue;
    const ang = Math.abs(Math.atan2(ay * bz - az * by, ay * by + az * bz));
    if (ang > maxStepTurn) maxStepTurn = ang;
  }
  if (maxStepTurn > Math.PI / 4) return { kind: 'stepped', geometricRadius: null };

  // Estimate geometric radius only when tangent setbacks match symmetrically.
  let geometricRadius: number | null = null;
  if (
    turn !== null &&
    Math.abs(turn) > 1e-4 &&
    Math.abs(turn) < Math.PI - 1e-4 &&
    Math.abs(setbackStart - setbackEnd) <= 0.01 &&
    setbackStart > EPS
  ) {
    const half = Math.abs(turn) / 2;
    const r = setbackStart / Math.tan(half);
    // Verify arc midpoint matches expected circular offset from vertex.
    const mid = midpoint(transition);
    if (mid && Number.isFinite(r) && r > 0) {
      const expectedDist = r * (1 / Math.cos(half) - 1);
      const actualDist = spanLength(nominalVertex, mid);
      if (Math.abs(actualDist - expectedDist) <= Math.max(0.02, r * 0.06))
        geometricRadius = Math.round(r * 1e4) / 1e4;
    }
  }
  return { kind: 'round', geometricRadius };
}

function buildSignature(
  id: string,
  kind: CornerKind,
  orientation: CornerOrientation,
  nominalVertex: Station,
  start: Station,
  end: Station,
  setbackStart: number,
  setbackEnd: number,
  chordLength: number,
  arcLength: number,
  mid: Station | null,
): string {
  return [
    id,
    kind,
    orientation,
    q4(nominalVertex.y) + ',' + q4(nominalVertex.z),
    q4(start.y) + ',' + q4(start.z),
    q4(end.y) + ',' + q4(end.z),
    q4(setbackStart),
    q4(setbackEnd),
    q4(chordLength),
    q4(arcLength),
    mid ? q4(mid.y) + ',' + q4(mid.z) : '-',
  ].join('|');
}

export function inspectCorners(c: Cabinet): CornerInspection {
  const { profile, width } = inspectShell(c.shell);
  const { left, right } = c.shell;
  const customSide = customLayer(c, 'side');
  const reversedWinding = customSide && c.geometry?.side ? signedArea(c.geometry.side) < 0 : false;
  if (!profile.length)
    return {
      matched: false,
      customSide,
      reversedWinding,
      spans: null,
      corners: [],
      activeCorners: [],
      ambiguousMessage: null,
    };

  const spans = cabinetSpans(c);
  const matched = spans !== null;
  const partIds = perimeterPartIds(c);
  const vKeys = shellVertexKeys(c);
  const n = profile.length;
  const corners: CornerGeometry[] = [];

  for (let v = 0; v < n; v++) {
    const prevSpanIndex = (v + n - 1) % n;
    const nextSpanIndex = v;
    const prevPartId = partIds[prevSpanIndex] ?? 'front';
    const nextPartId = partIds[nextSpanIndex] ?? 'front';
    const vertexKey = vKeys[v] ?? 'vertex-' + v;
    const id = cornerPartId(vertexKey);
    const code = cornerCode(prevSpanIndex);
    const steppedReturn =
      vertexKey.startsWith('return-') ||
      prevPartId.startsWith('return-') ||
      nextPartId.startsWith('return-');

    const p = profile[prevSpanIndex];
    const q = profile[v];
    const r = profile[(v + 1) % n];
    if (!p || !q || !r) continue;
    const ay = q.y - p.y,
      az = q.z - p.z;
    const by = r.y - q.y,
      bz = r.z - q.z;
    const turn =
      Math.hypot(ay, az) > EPS && Math.hypot(by, bz) > EPS
        ? Math.atan2(ay * bz - az * by, ay * by + az * bz)
        : null;
    const orientation: CornerOrientation =
      turn === null || Math.abs(turn) <= 1e-6 ? 'collinear' : turn > 0 ? 'outside' : 'inside';

    const prevSpan = spans?.[prevSpanIndex];
    const nextSpan = spans?.[nextSpanIndex];
    const transition = matched && prevSpan ? prevSpan.transition : [];
    const start = matched && prevSpan ? prevSpan.end : q;
    const end = matched && nextSpan ? nextSpan.start : q;
    const tangentSetbackStart = matched ? spanLength(q, start) : 0;
    const tangentSetbackEnd = matched ? spanLength(q, end) : 0;
    const chordLength = matched ? spanLength(start, end) : 0;
    const arcLength = matched ? polylineLength(transition) : 0;

    let kind: CornerKind;
    let geometricRadius: number | null = null;
    if (!matched && customSide) {
      kind = 'ambiguous';
    } else {
      const cls = classifyTransition(transition, turn, tangentSetbackStart, tangentSetbackEnd, q);
      kind = cls.kind;
      geometricRadius = cls.geometricRadius;
    }

    const leftSheet: CornerSheetView | null =
      width !== null
        ? { xOutside: 0, xInside: left, start, end, transition: [...transition] }
        : null;
    const rightSheet: CornerSheetView | null =
      width !== null
        ? {
            xOutside: width,
            xInside: right !== null ? width - right : null,
            start,
            end,
            transition: [...transition],
          }
        : null;

    const mid = matched ? midpoint(transition) : null;
    const signature = buildSignature(
      id,
      kind,
      orientation,
      q,
      start,
      end,
      tangentSetbackStart,
      tangentSetbackEnd,
      chordLength,
      arcLength,
      mid,
    );

    corners.push({
      id,
      vertexKey,
      code,
      vertexIndex: v,
      prevSpanIndex,
      nextSpanIndex,
      prevPartId,
      nextPartId,
      prevLabel: partLabel(prevPartId),
      nextLabel: partLabel(nextPartId),
      steppedReturn,
      kind,
      orientation,
      turn,
      nominalVertex: q,
      start,
      end,
      tangentSetbackStart,
      tangentSetbackEnd,
      transition: [...transition],
      chordLength,
      arcLength,
      geometricRadius,
      leftSheet,
      rightSheet,
      ambiguous: kind === 'ambiguous',
      signature,
    });
  }

  const activeCorners = corners.filter((corner) => corner.kind !== 'sharp');
  const ambiguousMessage =
    customSide && !matched
      ? 'Custom side outline has no unique correspondence with the shell spans. Affected ends and closures stay unresolved until restored to traceable spans.'
      : null;

  return {
    matched,
    customSide,
    reversedWinding,
    spans,
    corners,
    activeCorners,
    ambiguousMessage,
  };
}
